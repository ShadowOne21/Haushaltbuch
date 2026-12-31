import type { SQLiteDatabase } from 'expo-sqlite';

import { createReceiptsRepository } from '@/database/receipts-repository';
import {
  createSettingsRepository,
  type AutoLockSeconds,
} from '@/database/settings-repository';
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

type DatabaseDriver = {
  openDatabase: (key: Uint8Array) => Promise<SQLiteDatabase>;
  databaseExists: () => boolean;
  deleteDatabase: () => Promise<void>;
};

/** Steuert, wann Schlüssel und Datenbank offen sind. Kennt keine Oberfläche. */
export function createSession(vault: Vault, driver: DatabaseDriver, now = Date.now) {
  let state: SessionState = { status: 'loading' };
  let open: { key: Uint8Array; db: SQLiteDatabase } | null = null;
  let backgroundSince: number | null = null;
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
      backgroundSince = null;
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
    receipts: () => createReceiptsRepository(requireOpen().db),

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

    async enterBackground() {
      if (state.status !== 'unlocked') return;
      backgroundSince = now();
      if (state.autoLock === 0) await lock();
    },

    async enterForeground() {
      if (state.status !== 'unlocked' || backgroundSince === null) return;
      const elapsed = now() - backgroundSince;
      backgroundSince = null;
      // Negativ heißt: Die Uhr wurde zurückgestellt. Dann lieber sperren.
      if (elapsed < 0 || elapsed >= state.autoLock * 1000) await lock();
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
