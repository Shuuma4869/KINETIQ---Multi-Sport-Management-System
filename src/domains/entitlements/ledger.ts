import { KinetiqBusinessError } from '../shared/errors';
import {
  CreditBucket,
  CreditReservation,
  EntitlementTransaction,
  LedgerTxType,
} from '../shared/types';

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

export function assertBucketInvariants(
  bucket: CreditBucket,
  transactions?: EntitlementTransaction[],
): void {
  if (bucket.model === 'UNLIMITED') {
    if (
      bucket.availableCredits !== null ||
      bucket.initialCredits !== null ||
      bucket.reservedCredits !== 0 ||
      bucket.consumedCredits !== 0 ||
      bucket.forfeitedCredits !== 0 ||
      bucket.expiredCredits !== 0
    ) {
      throw new Error(`Unlimited bucket ${bucket.id} must not carry finite credit counts`);
    }
    return;
  }
  const avail = bucket.availableCredits ?? 0;
  const init = bucket.initialCredits ?? 0;
  if (
    !Number.isInteger(avail) ||
    !Number.isInteger(init) ||
    !Number.isInteger(bucket.reservedCredits) ||
    !Number.isInteger(bucket.consumedCredits) ||
    !Number.isInteger(bucket.forfeitedCredits) ||
    !Number.isInteger(bucket.expiredCredits) ||
    avail < 0 ||
    bucket.reservedCredits < 0 ||
    bucket.consumedCredits < 0 ||
    bucket.forfeitedCredits < 0 ||
    bucket.expiredCredits < 0
  ) {
    throw new KinetiqBusinessError('INSUFFICIENT_CREDITS', undefined, {
      overrideVi: 'Số dư lượt tập không hợp lệ hoặc bị âm.',
      overrideEn: 'Entitlement balance must be a non-negative integer.',
    });
  }
  if (init < 0) {
    throw new Error(`Negative initialCredits on bucket ${bucket.id}`);
  }
  if (transactions) {
    const netAdjust = transactions
      .filter((t) => t.bucketId === bucket.id && t.type === 'ADJUST')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalAccounted =
      avail +
      bucket.reservedCredits +
      bucket.consumedCredits +
      bucket.forfeitedCredits +
      bucket.expiredCredits;
    if (totalAccounted !== init + netAdjust) {
      throw new Error(
        `Conservation invariant violated on bucket ${bucket.id}: ${totalAccounted} !== ${init} + ${netAdjust}`,
      );
    }
  }
}

export function appendLedgerTx(
  transactions: EntitlementTransaction[],
  params: {
    bucket: CreditBucket;
    type: LedgerTxType;
    amount: number;
    actorId: string;
    reason: string;
    bookingId?: string;
    idempotencyKey?: string;
    nowIso: string;
  },
): EntitlementTransaction {
  if (params.idempotencyKey) {
    const existing = transactions.find((t) => t.idempotencyKey === params.idempotencyKey);
    if (existing) return existing;
  }
  const tx: EntitlementTransaction = {
    id: makeId('etx'),
    bucketId: params.bucket.id,
    membershipId: params.bucket.membershipId,
    memberId: params.bucket.memberId,
    type: params.type,
    amount: params.amount,
    bookingId: params.bookingId,
    actorId: params.actorId,
    reason: params.reason,
    idempotencyKey: params.idempotencyKey,
    createdAt: params.nowIso,
  };
  transactions.unshift(tx);
  return tx;
}

export function reserveEntitlementCredit(params: {
  bucket: CreditBucket;
  bookingId: string;
  actorId: string;
  nowIso: string;
  reservations: CreditReservation[];
  transactions: EntitlementTransaction[];
}): CreditReservation | undefined {
  const { bucket, bookingId, actorId, nowIso, reservations, transactions } = params;

  if (bucket.model === 'UNLIMITED') {
    // Unlimited entitlement grants access without deducting or creating artificial finite balances
    return undefined;
  }

  const existingActive = reservations.find(
    (r) => r.bookingId === bookingId && r.status === 'RESERVED',
  );
  if (existingActive) {
    return existingActive;
  }

  const avail = bucket.availableCredits ?? 0;
  if (avail < 1) {
    throw new KinetiqBusinessError('INSUFFICIENT_CREDITS');
  }

  bucket.availableCredits = avail - 1;
  bucket.reservedCredits += 1;

  const reservation: CreditReservation = {
    id: makeId('cres'),
    bucketId: bucket.id,
    bookingId,
    memberId: bucket.memberId,
    amount: 1,
    status: 'RESERVED',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  reservations.push(reservation);

  appendLedgerTx(transactions, {
    bucket,
    type: 'RESERVE',
    amount: 1,
    bookingId,
    actorId,
    reason: `Reserve credit for booking ${bookingId}`,
    idempotencyKey: `reserve:${bookingId}`,
    nowIso,
  });
  assertBucketInvariants(bucket, transactions);

  return reservation;
}

function assertValidReservationOwnership(
  bucket: CreditBucket,
  reservation: CreditReservation | undefined,
  bookingId: string,
): CreditReservation {
  if (!reservation) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: `Thiếu bản ghi giữ chỗ credit (CreditReservation) cho đặt chỗ ${bookingId}.`,
      overrideEn: `Missing CreditReservation record for finite-credit booking ${bookingId}.`,
    });
  }
  if (
    reservation.bookingId !== bookingId ||
    reservation.bucketId !== bucket.id ||
    reservation.memberId !== bucket.memberId ||
    !Number.isInteger(reservation.amount) ||
    reservation.amount <= 0
  ) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Thông tin sở hữu giữ chỗ credit không khớp với đặt chỗ hoặc ví lượt.',
      overrideEn: 'CreditReservation ownership or amount mismatch.',
    });
  }
  return reservation;
}

export function releaseReservedCredit(params: {
  bucket: CreditBucket;
  reservation: CreditReservation | undefined;
  bookingId: string;
  actorId: string;
  reason: string;
  nowIso: string;
  transactions: EntitlementTransaction[];
}): void {
  const { bucket, reservation, bookingId, actorId, reason, nowIso, transactions } = params;
  if (bucket.model === 'UNLIMITED') return;
  const validRes = assertValidReservationOwnership(bucket, reservation, bookingId);
  if (validRes.status === 'RELEASED') return; // Idempotent guard for same settlement
  if (validRes.status !== 'RESERVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể giải phóng giữ chỗ credit đã chốt tiêu thụ hoặc khấu trừ.',
      overrideEn: `Cannot release credit reservation from terminal state ${validRes.status}.`,
    });
  }

  if (bucket.reservedCredits < validRes.amount) {
    throw new Error(`Invalid reserved balance on bucket ${bucket.id}`);
  }
  bucket.reservedCredits -= validRes.amount;
  bucket.availableCredits = (bucket.availableCredits ?? 0) + validRes.amount;
  validRes.status = 'RELEASED';
  validRes.updatedAt = nowIso;

  appendLedgerTx(transactions, {
    bucket,
    type: 'RELEASE',
    amount: validRes.amount,
    bookingId,
    actorId,
    reason,
    idempotencyKey: `release:${bookingId}`,
    nowIso,
  });
  assertBucketInvariants(bucket, transactions);
}

export function consumeReservedCredit(params: {
  bucket: CreditBucket;
  reservation: CreditReservation | undefined;
  bookingId: string;
  actorId: string;
  reason: string;
  nowIso: string;
  transactions: EntitlementTransaction[];
}): void {
  const { bucket, reservation, bookingId, actorId, reason, nowIso, transactions } = params;
  if (bucket.model === 'UNLIMITED') return;
  const validRes = assertValidReservationOwnership(bucket, reservation, bookingId);
  if (validRes.status === 'CONSUMED') return; // Idempotent guard
  if (validRes.status !== 'RESERVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể tiêu thụ giữ chỗ credit đã bị hủy hoặc khấu trừ trước đó.',
      overrideEn: `Cannot consume credit reservation in state ${validRes.status}.`,
    });
  }

  if (bucket.reservedCredits < validRes.amount) {
    throw new Error(`Invalid reserved balance on bucket ${bucket.id}`);
  }
  bucket.reservedCredits -= validRes.amount;
  bucket.consumedCredits += validRes.amount;
  validRes.status = 'CONSUMED';
  validRes.updatedAt = nowIso;

  appendLedgerTx(transactions, {
    bucket,
    type: 'CONSUME',
    amount: validRes.amount,
    bookingId,
    actorId,
    reason,
    idempotencyKey: `consume:${bookingId}`,
    nowIso,
  });
  assertBucketInvariants(bucket, transactions);
}

export function forfeitReservedCredit(params: {
  bucket: CreditBucket;
  reservation: CreditReservation | undefined;
  bookingId: string;
  actorId: string;
  reason: string;
  nowIso: string;
  transactions: EntitlementTransaction[];
}): void {
  const { bucket, reservation, bookingId, actorId, reason, nowIso, transactions } = params;
  if (bucket.model === 'UNLIMITED') return;
  const validRes = assertValidReservationOwnership(bucket, reservation, bookingId);
  if (validRes.status === 'FORFEITED') return; // Idempotent guard
  if (validRes.status !== 'RESERVED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể khấu trừ giữ chỗ credit không còn ở trạng thái RESERVED.',
      overrideEn: `Cannot forfeit credit reservation in state ${validRes.status}.`,
    });
  }

  if (bucket.reservedCredits < validRes.amount) {
    throw new Error(`Invalid reserved balance on bucket ${bucket.id}`);
  }
  bucket.reservedCredits -= validRes.amount;
  bucket.forfeitedCredits += validRes.amount;
  validRes.status = 'FORFEITED';
  validRes.updatedAt = nowIso;

  appendLedgerTx(transactions, {
    bucket,
    type: 'FORFEIT',
    amount: validRes.amount,
    bookingId,
    actorId,
    reason,
    idempotencyKey: `forfeit:${bookingId}`,
    nowIso,
  });
  assertBucketInvariants(bucket, transactions);
}

export function adjustBucketCredits(params: {
  bucket: CreditBucket;
  delta: number;
  actorId: string;
  reason: string;
  nowIso: string;
  transactions: EntitlementTransaction[];
}): void {
  const { bucket, delta, actorId, reason, nowIso, transactions } = params;
  if (bucket.model === 'UNLIMITED') {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Không thể điều chỉnh số lượt cho gói không giới hạn.',
      overrideEn: 'Cannot adjust finite credits on an unlimited entitlement bucket.',
    });
  }
  if (!reason.trim()) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Vui lòng nhập lý do điều chỉnh lượt tập.',
      overrideEn: 'Adjustment reason is required.',
    });
  }
  const current = bucket.availableCredits ?? 0;
  if (current + delta < 0) {
    throw new KinetiqBusinessError('INSUFFICIENT_CREDITS', undefined, {
      overrideVi: 'Điều chỉnh khiến số lượt khả dụng bị âm.',
      overrideEn: 'Adjustment would result in a negative credit balance.',
    });
  }
  bucket.availableCredits = current + delta;

  appendLedgerTx(transactions, {
    bucket,
    type: 'ADJUST',
    amount: delta,
    actorId,
    reason,
    nowIso,
  });
  assertBucketInvariants(bucket, transactions);
}

export function expireBucketCredits(params: {
  bucket: CreditBucket;
  actorId: string;
  nowIso: string;
  transactions: EntitlementTransaction[];
}): void {
  const { bucket, actorId, nowIso, transactions } = params;
  if (bucket.model === 'UNLIMITED') return;
  const remaining = bucket.availableCredits ?? 0;
  if (remaining <= 0) return;

  bucket.availableCredits = 0;
  bucket.expiredCredits += remaining;

  appendLedgerTx(transactions, {
    bucket,
    type: 'EXPIRE',
    amount: remaining,
    actorId,
    reason: 'Membership validity period expired',
    idempotencyKey: `expire:${bucket.id}`,
    nowIso,
  });
  assertBucketInvariants(bucket, transactions);
}

export function reconcileBucketNetBalance(
  bucket: CreditBucket,
  transactions: EntitlementTransaction[],
): { valid: boolean; ledgerAvailable: number | null; storedAvailable: number | null } {
  if (bucket.model === 'UNLIMITED') {
    return { valid: true, ledgerAvailable: null, storedAvailable: null };
  }
  const bucketTxs = transactions.filter((t) => t.bucketId === bucket.id);
  let computed = 0;
  for (const tx of bucketTxs) {
    switch (tx.type) {
      case 'ISSUE':
      case 'RELEASE':
        computed += tx.amount;
        break;
      case 'RESERVE':
      case 'EXPIRE':
        computed -= tx.amount;
        break;
      case 'ADJUST':
        computed += tx.amount;
        break;
      case 'CONSUME':
      case 'FORFEIT':
        // Consumed and forfeited move from reserved -> consumed/forfeited, not available
        break;
    }
  }
  return {
    valid: computed === bucket.availableCredits && computed >= 0,
    ledgerAvailable: computed,
    storedAvailable: bucket.availableCredits,
  };
}
