import { ensureEnterpriseWorkflowsHydrated } from '../../domains/enterprise/hydration';
import { ensureMembershipIdentityHydrated } from '../../domains/membership/tierDomain';
import { isValidIso } from '../../domains/shared/time';
import { KinetiqDatabaseState, PersistenceStatus } from '../../domains/shared/types';
import { CURRENT_SCHEMA_VERSION, CURRENT_SEED_REVISION, createSeedDatabase } from '../fixtures/seedData';

const IDB_NAME = 'kinetiq_solar_db';
const IDB_VERSION = 1;
const IDB_STORE = 'snapshots';
const IDB_KEY = 'authoritative_state';
const LS_FALLBACK_KEY = 'kinetiq_solar_fallback_v1';
const LS_BACKUP_KEY = 'kinetiq_solar_backup_v1';

export type PersistenceDriver = 'indexeddb' | 'localstorage_fallback' | 'memory_only';

const REQUIRED_COLLECTION_KEYS: Array<keyof KinetiqDatabaseState> = [
  'accounts',
  'staff',
  'trainers',
  'trainerAvailabilities',
  'disciplines',
  'services',
  'areas',
  'equipment',
  'resourceAllocations',
  'maintenanceOrders',
  'maintenanceImpactCases',
  'closures',
  'plans',
  'members',
  'leads',
  'memberships',
  'creditBuckets',
  'creditReservations',
  'entitlementTransactions',
  'freezeRequests',
  'scheduleSeries',
  'sessions',
  'bookings',
  'trialAppointments',
  'bookingHolds',
  'waitlistEntries',
  'waitlistOffers',
  'visits',
  'zoneAccesses',
  'attendanceRecords',
  'orders',
  'invoices',
  'payments',
  'refundApprovals',
  'refunds',
  'notifications',
  'auditLogs',
  'commandRecords',
];

export function validateSnapshotState(candidate: unknown): {
  valid: boolean;
  reason?: string;
  state?: KinetiqDatabaseState;
} {
  if (!candidate || typeof candidate !== 'object') {
    return { valid: false, reason: 'Snapshot is not an object' };
  }
  const s = candidate as Partial<KinetiqDatabaseState>;
  if (s.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    return { valid: false, reason: `Unsupported schemaVersion: ${String(s.schemaVersion)}` };
  }
  if (!isValidIso(s.demoClockIso ?? '')) {
    return { valid: false, reason: 'Invalid or missing demoClockIso' };
  }
  if (!s.settings || typeof s.settings.centerName !== 'string') {
    return { valid: false, reason: 'Missing center settings' };
  }
  // Forward-compatible Phase 5/6 collection & policy hydration on valid v1 snapshots
  if (!Number.isInteger(s.settings.classArrivalOpenBeforeMinutes)) {
    s.settings.classArrivalOpenBeforeMinutes = 45;
  }
  if (!Array.isArray(s.trialAppointments)) {
    s.trialAppointments = [];
  }
  if (!Array.isArray(s.commandRecords)) {
    s.commandRecords = [];
  }
  for (const key of REQUIRED_COLLECTION_KEYS) {
    if (!Array.isArray(s[key])) {
      return { valid: false, reason: `Missing or invalid collection: ${String(key)}` };
    }
  }
  // Referential & critical integrity spot checks
  const memberIds = new Set((s.members ?? []).map((m) => m.id));
  const msIds = new Set((s.memberships ?? []).map((m) => m.id));
  const sessionIds = new Set((s.sessions ?? []).map((ses) => ses.id));
  for (const ms of s.memberships ?? []) {
    if (!memberIds.has(ms.memberId)) {
      return { valid: false, reason: `Orphaned membership ${ms.id} referencing unknown member ${ms.memberId}` };
    }
  }
  for (const bk of s.bookings ?? []) {
    if (!memberIds.has(bk.memberId) || !sessionIds.has(bk.sessionId)) {
      return { valid: false, reason: `Orphaned booking ${bk.id}` };
    }
  }
  for (const bkt of s.creditBuckets ?? []) {
    if (!msIds.has(bkt.membershipId) || !memberIds.has(bkt.memberId)) {
      return { valid: false, reason: `Orphaned creditBucket ${bkt.id}` };
    }
    if (bkt.model !== 'UNLIMITED' && (bkt.availableCredits ?? 0) < 0) {
      return { valid: false, reason: `Negative credit balance on bucket ${bkt.id}` };
    }
  }
  return {
    valid: true,
    state: ensureEnterpriseWorkflowsHydrated(
      ensureMembershipIdentityHydrated(candidate as KinetiqDatabaseState),
    ),
  };
}

export function isValidSnapshot(candidate: unknown): candidate is KinetiqDatabaseState {
  return validateSnapshotState(candidate).valid;
}

type StatusListener = (status: PersistenceStatus, errorMessage?: string) => void;
const statusListeners = new Set<StatusListener>();
let currentPersistenceStatus: PersistenceStatus = 'IDLE';
let saveQueue: Promise<PersistenceStatus> = Promise.resolve('IDLE');

export function subscribePersistenceStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

function emitPersistenceStatus(status: PersistenceStatus, errorMessage?: string): void {
  currentPersistenceStatus = status;
  for (const l of statusListeners) l(status, errorMessage);
}

export function getPersistenceStatus(): PersistenceStatus {
  return currentPersistenceStatus;
}

function savePreRecoveryBackup(raw: unknown): void {
  if (typeof localStorage === 'undefined' || raw === undefined || raw === null) return;
  try {
    const serialized = typeof raw === 'string' ? raw : JSON.stringify(raw);
    localStorage.setItem(LS_BACKUP_KEY, serialized);
  } catch {
    // Best-effort backup without overwriting IDB synchronously
  }
}

export function getPreRecoveryBackupRaw(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(LS_BACKUP_KEY);
  } catch {
    return null;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export async function loadAuthoritativeState(): Promise<{
  state: KinetiqDatabaseState;
  driver: PersistenceDriver;
  recoveredFromCorruption: boolean;
  recoveryReason?: string;
}> {
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openDb();
      const loaded = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(IDB_KEY);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      db.close();

      if (loaded === undefined) {
        const seeded = createSeedDatabase();
        await saveAuthoritativeState(seeded);
        return { state: seeded, driver: 'indexeddb', recoveredFromCorruption: false };
      }

      const check = validateSnapshotState(loaded);
      if (check.valid && check.state) {
        if ((check.state.seedRevision ?? 0) < CURRENT_SEED_REVISION) {
          savePreRecoveryBackup(loaded);
          const upgraded = createSeedDatabase();
          await saveAuthoritativeState(upgraded);
          emitPersistenceStatus('SAVED');
          return { state: upgraded, driver: 'indexeddb', recoveredFromCorruption: false };
        }
        emitPersistenceStatus('SAVED');
        return { state: check.state, driver: 'indexeddb', recoveredFromCorruption: false };
      }

      // Preserve pre-recovery backup before resetting corrupted/incomplete snapshot (AUD-34)
      savePreRecoveryBackup(loaded);
      emitPersistenceStatus('RECOVERY_REQUIRED', check.reason);
      const recovered = createSeedDatabase();
      await saveAuthoritativeState(recovered);
      return {
        state: recovered,
        driver: 'indexeddb',
        recoveredFromCorruption: true,
        recoveryReason: check.reason,
      };
    } catch {
      // Fall through to controlled localStorage fallback
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const check = validateSnapshotState(parsed);
        if (check.valid && check.state) {
          if ((check.state.seedRevision ?? 0) < CURRENT_SEED_REVISION) {
            savePreRecoveryBackup(raw);
            const upgraded = createSeedDatabase();
            localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(upgraded));
            emitPersistenceStatus('SAVED');
            return { state: upgraded, driver: 'localstorage_fallback', recoveredFromCorruption: false };
          }
          emitPersistenceStatus('SAVED');
          return { state: check.state, driver: 'localstorage_fallback', recoveredFromCorruption: false };
        }
        savePreRecoveryBackup(raw);
        emitPersistenceStatus('RECOVERY_REQUIRED', check.reason);
      }
      const seeded = createSeedDatabase();
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(seeded));
      emitPersistenceStatus('SAVED');
      return {
        state: seeded,
        driver: 'localstorage_fallback',
        recoveredFromCorruption: Boolean(raw),
      };
    } catch {
      // Fall through to memory_only
    }
  }

  emitPersistenceStatus('MEMORY_ONLY');
  return {
    state: createSeedDatabase(),
    driver: 'memory_only',
    recoveredFromCorruption: false,
  };
}

async function writeSnapshotNow(state: KinetiqDatabaseState): Promise<PersistenceStatus> {
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        const req = store.put(state, IDB_KEY);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB write failed'));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB tx error'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB tx aborted'));
      });
      db.close();
      emitPersistenceStatus('SAVED');
      return 'SAVED';
    } catch {
      // Try localStorage fallback below
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
      emitPersistenceStatus('SAVED');
      return 'SAVED';
    } catch (err) {
      emitPersistenceStatus('SAVE_FAILED', String(err));
      return 'SAVE_FAILED';
    }
  }

  emitPersistenceStatus('MEMORY_ONLY');
  return 'MEMORY_ONLY';
}

let pendingWriteState: KinetiqDatabaseState | null = null;
let flushPromise: Promise<PersistenceStatus> | null = null;

export function saveAuthoritativeState(state: KinetiqDatabaseState): Promise<PersistenceStatus> {
  emitPersistenceStatus('SAVING');
  pendingWriteState = state;
  if (!flushPromise) {
    flushPromise = saveQueue
      .catch(() => 'IDLE' as PersistenceStatus)
      .then(async () => {
        let lastStatus: PersistenceStatus = 'SAVED';
        while (pendingWriteState) {
          const next = pendingWriteState;
          pendingWriteState = null;
          lastStatus = await writeSnapshotNow(next);
        }
        flushPromise = null;
        return lastStatus;
      });
    saveQueue = flushPromise;
  }
  return flushPromise;
}

export async function resetAuthoritativeState(
  previousState?: KinetiqDatabaseState,
): Promise<KinetiqDatabaseState> {
  if (previousState) {
    savePreRecoveryBackup(previousState);
  }
  const seeded = createSeedDatabase();
  await saveAuthoritativeState(seeded);
  return seeded;
}

export async function importValidatedSnapshotJson(
  rawJson: string,
  previousState?: KinetiqDatabaseState,
): Promise<KinetiqDatabaseState> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON snapshot format');
  }
  const check = validateSnapshotState(parsed);
  if (!check.valid || !check.state) {
    throw new Error(check.reason ?? 'Snapshot validation failed');
  }
  if (previousState) {
    savePreRecoveryBackup(previousState);
  }
  await saveAuthoritativeState(check.state);
  return check.state;
}
