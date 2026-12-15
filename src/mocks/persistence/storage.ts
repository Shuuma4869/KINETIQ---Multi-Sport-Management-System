import { KinetiqDatabaseState } from '../../domains/shared/types';
import { CURRENT_SCHEMA_VERSION, createSeedDatabase } from '../fixtures/seedData';

const IDB_NAME = 'kinetiq_solar_db';
const IDB_VERSION = 1;
const IDB_STORE = 'snapshots';
const IDB_KEY = 'authoritative_state';
const LS_FALLBACK_KEY = 'kinetiq_solar_fallback_v1';

export type PersistenceDriver = 'indexeddb' | 'localstorage_fallback' | 'memory_only';

function isValidSnapshot(candidate: unknown): candidate is KinetiqDatabaseState {
  if (!candidate || typeof candidate !== 'object') return false;
  const s = candidate as Partial<KinetiqDatabaseState>;
  return (
    s.schemaVersion === CURRENT_SCHEMA_VERSION &&
    typeof s.demoClockIso === 'string' &&
    Array.isArray(s.members) &&
    Array.isArray(s.plans) &&
    Array.isArray(s.sessions) &&
    Array.isArray(s.bookings)
  );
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
}> {
  // Primary adapter: IndexedDB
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

      if (isValidSnapshot(loaded)) {
        return { state: loaded, driver: 'indexeddb', recoveredFromCorruption: false };
      }

      // Corrupted or incompatible schema version -> controlled recovery
      const recovered = createSeedDatabase();
      await saveAuthoritativeState(recovered);
      return { state: recovered, driver: 'indexeddb', recoveredFromCorruption: true };
    } catch {
      // Fall through to controlled localStorage fallback
    }
  }

  // Controlled fallback when IndexedDB is unavailable (e.g., unit tests / restricted browser)
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValidSnapshot(parsed)) {
          return { state: parsed, driver: 'localstorage_fallback', recoveredFromCorruption: false };
        }
      }
      const seeded = createSeedDatabase();
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(seeded));
      return {
        state: seeded,
        driver: 'localstorage_fallback',
        recoveredFromCorruption: Boolean(raw),
      };
    } catch {
      // Fall through to memory_only
    }
  }

  return {
    state: createSeedDatabase(),
    driver: 'memory_only',
    recoveredFromCorruption: false,
  };
}

export async function saveAuthoritativeState(state: KinetiqDatabaseState): Promise<void> {
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        const req = store.put(state, IDB_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
      db.close();
      return;
    } catch {
      // Fallback below
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues in memory-only environments
    }
  }
}

export async function resetAuthoritativeState(): Promise<KinetiqDatabaseState> {
  const seeded = createSeedDatabase();
  await saveAuthoritativeState(seeded);
  return seeded;
}
