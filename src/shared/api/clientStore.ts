import { create } from 'zustand';
import {
  KinetiqDatabaseState,
  Locale,
  PersistenceStatus,
  UserAccount,
} from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import {
  getPreRecoveryBackupRaw,
  importValidatedSnapshotJson,
  loadAuthoritativeState,
  PersistenceDriver,
  resetAuthoritativeState,
  subscribePersistenceStatus,
} from '../../mocks/persistence/storage';

const AUTH_STORAGE_KEY = 'kinetiq_demo_actor_id';
const LOCALE_STORAGE_KEY = 'kinetiq_locale';

interface KinetiqAppStore {
  db: KinetiqDatabaseState;
  initialized: boolean;
  driver: PersistenceDriver;
  persistenceStatus: PersistenceStatus;
  persistenceError?: string;
  recoveredFromCorruption: boolean;
  recoveryReason?: string;
  hasBackupSnapshot: boolean;
  currentAccountId: string | null;
  locale: Locale;
  init: () => Promise<void>;
  setLocale: (locale: Locale) => void;
  loginWithCredentials: (email: string, password: string) => UserAccount;
  loginAsDemoAccount: (accountId: string) => UserAccount;
  logout: () => void;
  resetAllDemoData: () => Promise<void>;
  importSnapshot: (rawJson: string) => Promise<KinetiqDatabaseState>;
  restoreBackupSnapshot: () => Promise<KinetiqDatabaseState>;
}

function getInitialLocale(): Locale {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'en' || saved === 'vi') return saved;
  }
  return 'vi';
}

function getInitialActorId(): string | null {
  if (typeof sessionStorage !== 'undefined') {
    return sessionStorage.getItem(AUTH_STORAGE_KEY);
  }
  return null;
}

function syncDocumentLanguage(locale: Locale) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

export const useKinetiqStore = create<KinetiqAppStore>((set, get) => {
  const initialLocale = getInitialLocale();
  syncDocumentLanguage(initialLocale);

  serviceGateway.subscribe((nextDb) => {
    set({ db: nextDb });
  });

  subscribePersistenceStatus((status, errMsg) => {
    set({
      persistenceStatus: status,
      persistenceError: errMsg,
      hasBackupSnapshot: Boolean(getPreRecoveryBackupRaw()),
    });
  });

  return {
    db: serviceGateway.getState(),
    initialized: false,
    driver: 'memory_only',
    persistenceStatus: 'IDLE',
    recoveredFromCorruption: false,
    hasBackupSnapshot: Boolean(getPreRecoveryBackupRaw()),
    currentAccountId: getInitialActorId(),
    locale: initialLocale,

    init: async () => {
      if (get().initialized) return;
      const loaded = await loadAuthoritativeState();
      serviceGateway.replaceState(loaded.state, false);
      set({
        db: loaded.state,
        initialized: true,
        driver: loaded.driver,
        recoveredFromCorruption: loaded.recoveredFromCorruption,
        recoveryReason: loaded.recoveryReason,
        hasBackupSnapshot: Boolean(getPreRecoveryBackupRaw()),
      });
    },

    setLocale: (locale) => {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      }
      syncDocumentLanguage(locale);
      set({ locale });
    },

    loginWithCredentials: (email, password) => {
      const acc = serviceGateway.authenticateWithLogging(email, password);
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(AUTH_STORAGE_KEY, acc.id);
      }
      set({ currentAccountId: acc.id });
      return acc;
    },

    loginAsDemoAccount: (accountId) => {
      const acc = get().db.accounts.find((a) => a.id === accountId);
      if (!acc || acc.status !== 'ACTIVE') {
        throw new Error(
          !acc
            ? 'Demo account not found'
            : 'Tài khoản demo hiện đang bị khóa hoặc ngưng hoạt động.',
        );
      }
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(AUTH_STORAGE_KEY, acc.id);
      }
      set({ currentAccountId: acc.id });
      return acc;
    },

    logout: () => {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
      }
      set({ currentAccountId: null });
    },

    resetAllDemoData: async () => {
      const fresh = await resetAuthoritativeState(get().db);
      serviceGateway.replaceState(fresh, false);
      set({
        db: fresh,
        recoveredFromCorruption: false,
        hasBackupSnapshot: Boolean(getPreRecoveryBackupRaw()),
      });
    },

    importSnapshot: async (rawJson: string) => {
      const next = await importValidatedSnapshotJson(rawJson, get().db);
      serviceGateway.replaceState(next, false);
      set({
        db: next,
        recoveredFromCorruption: false,
        hasBackupSnapshot: Boolean(getPreRecoveryBackupRaw()),
      });
      return next;
    },

    restoreBackupSnapshot: async () => {
      const backupRaw = getPreRecoveryBackupRaw();
      if (!backupRaw) throw new Error('No backup snapshot available');
      const restored = await importValidatedSnapshotJson(backupRaw, get().db);
      serviceGateway.replaceState(restored, false);
      set({ db: restored, recoveredFromCorruption: false });
      return restored;
    },
  };
});

export function useCurrentAccount(): UserAccount | null {
  const accounts = useKinetiqStore((s) => s.db.accounts);
  const currentId = useKinetiqStore((s) => s.currentAccountId);
  if (!currentId) return null;
  const found = accounts.find((a) => a.id === currentId);
  // AUD-26: Inactive or suspended account in browser storage must never retain active session scope
  if (!found || found.status !== 'ACTIVE') return null;
  return found;
}

export function useLocale(): Locale {
  return useKinetiqStore((s) => s.locale);
}
