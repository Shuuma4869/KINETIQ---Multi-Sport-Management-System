import { create } from 'zustand';
import { KinetiqDatabaseState, Locale, UserAccount } from '../../domains/shared/types';
import { serviceGateway } from '../../mocks/handlers/serviceGateway';
import {
  loadAuthoritativeState,
  PersistenceDriver,
  resetAuthoritativeState,
} from '../../mocks/persistence/storage';

const AUTH_STORAGE_KEY = 'kinetiq_demo_actor_id';
const LOCALE_STORAGE_KEY = 'kinetiq_locale';

interface KinetiqAppStore {
  db: KinetiqDatabaseState;
  initialized: boolean;
  driver: PersistenceDriver;
  recoveredFromCorruption: boolean;
  currentAccountId: string | null;
  locale: Locale;
  init: () => Promise<void>;
  setLocale: (locale: Locale) => void;
  loginWithCredentials: (email: string, password: string) => UserAccount;
  loginAsDemoAccount: (accountId: string) => UserAccount;
  logout: () => void;
  resetAllDemoData: () => Promise<void>;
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

export const useKinetiqStore = create<KinetiqAppStore>((set, get) => {
  serviceGateway.subscribe((nextDb) => {
    set({ db: nextDb });
  });

  return {
    db: serviceGateway.getState(),
    initialized: false,
    driver: 'memory_only',
    recoveredFromCorruption: false,
    currentAccountId: getInitialActorId(),
    locale: getInitialLocale(),

    init: async () => {
      if (get().initialized) return;
      const loaded = await loadAuthoritativeState();
      serviceGateway.replaceState(loaded.state, false);
      set({
        db: loaded.state,
        initialized: true,
        driver: loaded.driver,
        recoveredFromCorruption: loaded.recoveredFromCorruption,
      });
    },

    setLocale: (locale) => {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCALE_STORAGE_KEY, locale);
      }
      set({ locale });
    },

    loginWithCredentials: (email, password) => {
      const acc = serviceGateway.authenticate(email, password);
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(AUTH_STORAGE_KEY, acc.id);
      }
      set({ currentAccountId: acc.id });
      return acc;
    },

    loginAsDemoAccount: (accountId) => {
      const acc = get().db.accounts.find((a) => a.id === accountId);
      if (!acc) throw new Error('Demo account not found');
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
      const fresh = await resetAuthoritativeState();
      serviceGateway.replaceState(fresh, false);
      set({ db: fresh });
    },
  };
});

export function useCurrentAccount(): UserAccount | null {
  const accounts = useKinetiqStore((s) => s.db.accounts);
  const currentId = useKinetiqStore((s) => s.currentAccountId);
  if (!currentId) return null;
  return accounts.find((a) => a.id === currentId) ?? null;
}

export function useLocale(): Locale {
  return useKinetiqStore((s) => s.locale);
}
