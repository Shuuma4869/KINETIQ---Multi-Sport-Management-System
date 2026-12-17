import { KinetiqBusinessError } from '../../domains/shared/errors';
import {
  BusinessErrorCode,
  CommandIdempotencyRecord,
  KinetiqDatabaseState,
  UserAccount,
} from '../../domains/shared/types';

function canonicalize(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  Object.keys(obj)
    .sort()
    .forEach((k) => {
      if (obj[k] !== undefined) {
        sorted[k] = canonicalize(obj[k]);
      }
    });
  return sorted;
}

export function buildPayloadDigest(payload: Record<string, unknown>): string {
  return JSON.stringify(canonicalize(payload));
}

export function findCommandIdempotencyRecord(
  state: KinetiqDatabaseState,
  key: string,
): CommandIdempotencyRecord | undefined {
  return (state.commandRecords ?? []).find((r) => r.key === key);
}

export function assertOrReplayIdempotency(
  state: KinetiqDatabaseState,
  actor: UserAccount | null,
  command: string,
  idempotencyKey: string | undefined,
  canonicalPayload: Record<string, unknown>,
): CommandIdempotencyRecord | null {
  if (!idempotencyKey) return null;
  const actorId = actor?.id ?? 'PUBLIC';
  const digest = buildPayloadDigest(canonicalPayload);
  const existing = findCommandIdempotencyRecord(state, idempotencyKey);
  if (!existing) return null;

  if (existing.command !== command || existing.actorId !== actorId || existing.payloadDigest !== digest) {
    throw new KinetiqBusinessError('VALIDATION_ERROR', undefined, {
      overrideVi: 'Idempotency key xung đột với thao tác, tài khoản hoặc tham số khác.',
      overrideEn: 'Idempotency key conflict with a different command, actor, or payload.',
    });
  }
  return existing;
}

export function recordCommandIdempotency(
  draft: KinetiqDatabaseState,
  params: {
    key?: string;
    command: string;
    actor: UserAccount | null;
    canonicalPayload: Record<string, unknown>;
    status: 'SUCCEEDED' | 'FAILED';
    entityId?: string;
    secondaryId?: string;
    tertiaryId?: string;
    errorCode?: BusinessErrorCode;
  },
): void {
  if (!params.key) return;
  if (!Array.isArray(draft.commandRecords)) {
    draft.commandRecords = [];
  }
  const actorId = params.actor?.id ?? 'PUBLIC';
  const digest = buildPayloadDigest(params.canonicalPayload);
  const existingIdx = draft.commandRecords.findIndex((r) => r.key === params.key);
  const entry: CommandIdempotencyRecord = {
    key: params.key,
    command: params.command,
    actorId,
    payloadDigest: digest,
    status: params.status,
    resultSummary: {
      entityId: params.entityId,
      secondaryId: params.secondaryId,
      tertiaryId: params.tertiaryId,
      errorCode: params.errorCode,
    },
    createdAt: draft.demoClockIso,
  };
  if (existingIdx >= 0) {
    draft.commandRecords[existingIdx] = entry;
  } else {
    draft.commandRecords.unshift(entry);
  }
}
