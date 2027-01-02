import type { SQLiteDatabase } from 'expo-sqlite';

import { createAccountsRepository } from '@/database/accounts-repository';
import { createCategoriesRepository } from '@/database/categories-repository';
import { createCategoryRulesRepository } from '@/database/category-rules-repository';
import { createRecurringRepository } from '@/database/recurring-repository';
import {
  createSettingsRepository,
  type AutoLockSeconds,
} from '@/database/settings-repository';
import { createTransactionsRepository } from '@/database/transactions-repository';
import type { UnlockResult, Vault } from '@/security/vault';

export type SessionState =
  | { status: 'loading' }
  /** Der Gerätespeicher war nicht lesbar. Die Daten sind davon nicht betroffen. */
  | { status: 'error' }
  /** Noch kein Master-Passwort vergeben. */
  | { status: 'setup' }
  | { status: 'locked'; biometricsEnabled: boolean }
  /** Daten vorhanden, aber der Schlüssel fehlt, etwa nach einem Gerätewechsel. */
  | { status: 'unrecoverable' }
  | {
      status: 'unlocked';
      biometricsEnabled: boolean;
      biometricsAvailable: boolean;
      autoLock: AutoLockSeconds;
    };

/** So lange darf die Dateiauswahl des Systems mindestens offen sein. */
const SYSTEM_DIALOG_SECONDS = 60;

type DatabaseDriver = {
  openDatabase: (key: Uint8Array) => Promise<SQLiteDatabase>;
  databaseExists: () => boolean;
  deleteDatabase: () => Promise<void>;
};

/** Steuert, wann Schlüssel und Datenbank offen sind. Kennt keine Oberfläche. */
export function createSession(vault: Vault, driver: DatabaseDriver, now = Date.now) {
  let state: SessionState = { status: 'loading' };
  let open: { key: Uint8Array; db: SQLiteDatabase } | null = null;
  let background: { since: number; lockAfterMs: number } | null = null;
  let systemDialogOpen = false;
  const listeners = new Set<() => void>();

  function setState(next: SessionState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  async function openWith(key: Uint8Array) {
    const db = await driver.openDatabase(key);
    try {
      const autoLock = await createSettingsRepository(db).getAutoLock();
      const biometricsEnabled = await vault.isBiometricEnabled();
      open = { key, db };
      background = null;
      setState({
        status: 'unlocked',
        biometricsEnabled,
        biometricsAvailable: vault.isBiometricAvailable(),
        autoLock,
      });
    } catch (error) {
      await db.closeAsync();
      throw error;
    }
  }

  function requireOpen() {
    if (!open || state.status !== 'unlocked') throw new Error('Die App ist gesperrt.');
    return { ...open, state };
  }

  async function lock() {
    if (!open || state.status !== 'unlocked') return;
    const { key, db } = open;
    open = null;
    key.fill(0);
    setState({ status: 'locked', biometricsEnabled: state.biometricsEnabled });
    await db.closeAsync();
  }

  async function refresh() {
    try {
      await readStoredState();
    } catch {
      setState({ status: 'error' });
    }
  }

  async function readStoredState() {
    const hasDatabase = driver.databaseExists();
    const hasVault = await vault.exists();
    if (!hasDatabase) {
      // Auf iOS überlebt der Schlüsselbund eine Neuinstallation. Ohne Datenbank ist er wertlos.
      setState({ status: 'setup' });
    } else if (hasVault) {
      setState({ status: 'locked', biometricsEnabled: await vault.isBiometricEnabled() });
    } else {
      setState({ status: 'unrecoverable' });
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    start: refresh,

    async setup(password: string) {
      if (state.status !== 'setup') throw new Error('Die App ist bereits eingerichtet.');
      await openWith(await vault.create(password));
    },

    getWaitMs: () => vault.getWaitMs(),

    async unlock(password: string): Promise<Exclude<UnlockResult, { key: Uint8Array }> | null> {
      const result = await vault.unlock(password);
      if (result.status !== 'unlocked') return result;
      await openWith(result.key);
      return null;
    },

    /** Gibt false zurück, wenn stattdessen das Passwort nötig ist. */
    async unlockWithBiometrics(): Promise<boolean> {
      const key = await vault.unlockWithBiometrics();
      if (!key) {
        setState({ status: 'locked', biometricsEnabled: false });
        return false;
      }
      await openWith(key);
      return true;
    },

    lock,

    /** Nur solange entsperrt ist. */
    accounts: () => createAccountsRepository(requireOpen().db),
    categories: () => createCategoriesRepository(requireOpen().db),
    categoryRules: () => createCategoryRulesRepository(requireOpen().db),
    recurring: () => createRecurringRepository(requireOpen().db),
    transactions: () => createTransactionsRepository(requireOpen().db),

    changePassword: (current: string, next: string) => {
      requireOpen();
      return vault.changePassword(current, next);
    },

    async setBiometrics(enabled: boolean) {
      const { key } = requireOpen();
      if (enabled) await vault.enableBiometrics(key);
      else await vault.disableBiometrics();
      if (state.status === 'unlocked') setState({ ...state, biometricsEnabled: enabled });
    },

    async setAutoLock(autoLock: AutoLockSeconds) {
      const { db } = requireOpen();
      await createSettingsRepository(db).setAutoLock(autoLock);
      if (state.status === 'unlocked') setState({ ...state, autoLock });
    },

    /**
     * Für die Dateiauswahl: Sie schickt die App in den Hintergrund, was bei
     * "Sofort" sonst mitten im Import sperren würde.
     */
    async duringSystemDialog<T>(task: () => Promise<T>): Promise<T> {
      systemDialogOpen = true;
      try {
        return await task();
      } finally {
        systemDialogOpen = false;
      }
    },

    async enterBackground() {
      if (state.status !== 'unlocked') return;
      const seconds = Math.max(state.autoLock, systemDialogOpen ? SYSTEM_DIALOG_SECONDS : 0);
      background = { since: now(), lockAfterMs: seconds * 1000 };
      if (seconds === 0) await lock();
    },

    async enterForeground() {
      if (state.status !== 'unlocked' || !background) return;
      const elapsed = now() - background.since;
      const { lockAfterMs } = background;
      background = null;
      // Negativ heißt: Die Uhr wurde zurückgestellt. Dann lieber sperren.
      if (elapsed < 0 || elapsed >= lockAfterMs) await lock();
    },

    /** Löscht alle Daten unwiderruflich. */
    async reset() {
      await lock();
      await driver.deleteDatabase();
      await vault.destroy();
      await refresh();
    },
  };
}

export type Session = ReturnType<typeof createSession>;
