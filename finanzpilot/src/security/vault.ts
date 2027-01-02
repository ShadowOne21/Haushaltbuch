import { z } from 'zod';

import { fromHex, toHex } from './bytes';
import { deriveKey, randomBytes, seal, unseal } from './crypto';
import { DecryptionError } from './crypto-types';
import type { SecureStorage } from './secure-storage';

export const MIN_PASSWORD_LENGTH = 10;

/** RFC 9106, zweite Empfehlung für Geräte mit wenig Speicher (64 MiB). */
const KDF_PARAMS = { memoryKiB: 64 * 1024, passes: 3, parallelism: 4 };

const FREE_ATTEMPTS = 5;
const MINUTE = 60_000;
/** Wartezeit nach dem 5., 6., 7. … Fehlversuch; der letzte Wert gilt für alle weiteren. */
const WAIT_TIMES = [MINUTE / 2, MINUTE, 5 * MINUTE, 15 * MINUTE, 60 * MINUTE];

const VAULT = 'vault';
/** Neuer Schlüssel, während die Datenbank gerade umgeschlüsselt wird. */
const NEXT_VAULT = 'vault-next';
const ATTEMPTS = 'attempts';
const BIOMETRIC_ENABLED = 'biometric-enabled';

const hex = z.string().regex(/^(?:[0-9a-f]{2})+$/);

const vaultSchema = z.object({
  version: z.literal(1),
  // Obergrenzen, damit ein veränderter Eintrag die App nicht lahmlegt.
  kdf: z.object({
    name: z.literal('argon2id'),
    memoryKiB: z.int().min(19 * 1024).max(1024 * 1024),
    passes: z.int().min(2).max(20),
    parallelism: z.int().min(1).max(16),
    salt: hex.length(32),
  }),
  nonce: hex.length(24),
  wrappedKey: hex.length(96),
});

const attemptsSchema = z.object({ failed: z.int().min(0), lastFailedAt: z.number() });

type VaultRecord = z.infer<typeof vaultSchema>;

export type UnlockResult =
  | { status: 'unlocked'; key: Uint8Array }
  | { status: 'wrong-password' }
  | { status: 'blocked'; waitMs: number };

/**
 * Verwahrt den zufälligen Datenbankschlüssel. Er liegt nur verschlüsselt vor:
 * Das Master-Passwort ergibt über Argon2id einen Schlüssel, der ihn mit
 * AES-256-GCM öffnet. Auf Wunsch liegt eine zweite Kopie hinter der Biometrie
 * des Geräts. Das Passwort selbst wird nie gespeichert.
 */
export function createVault(storage: SecureStorage, now: () => number = Date.now) {
  async function wrap(key: Uint8Array, password: string): Promise<VaultRecord> {
    const salt = randomBytes(16);
    const kdf = { name: 'argon2id' as const, ...KDF_PARAMS, salt: toHex(salt) };
    const passwordKey = await deriveKey(normalizePassword(password), { ...KDF_PARAMS, salt });
    try {
      const { nonce, ciphertext } = await seal(passwordKey, key, contextOf(kdf));
      return { version: 1, kdf, nonce: toHex(nonce), wrappedKey: toHex(ciphertext) };
    } finally {
      passwordKey.fill(0);
    }
  }

  async function readRecord(name = VAULT): Promise<VaultRecord> {
    const stored = await storage.get(name);
    if (stored === null) throw new Error('Es ist kein Schlüssel gespeichert.');
    return vaultSchema.parse(JSON.parse(stored));
  }

  async function readAttempts() {
    const stored = await storage.get(ATTEMPTS);
    return stored === null ? { failed: 0, lastFailedAt: 0 } : attemptsSchema.parse(JSON.parse(stored));
  }

  async function getWaitMs(): Promise<number> {
    const { failed, lastFailedAt } = await readAttempts();
    if (failed < FREE_ATTEMPTS) return 0;
    const wait = WAIT_TIMES[Math.min(failed - FREE_ATTEMPTS, WAIT_TIMES.length - 1)];
    // Eine zurückgestellte Uhr verlängert die Wartezeit nicht über das Maximum hinaus.
    const elapsed = Math.max(0, now() - lastFailedAt);
    return Math.max(0, wait - elapsed);
  }

  async function unlock(password: string): Promise<UnlockResult> {
    const waitMs = await getWaitMs();
    if (waitMs > 0) return { status: 'blocked', waitMs };

    const record = await readRecord();
    // Vor der Prüfung zählen, damit Beenden der App keinen Versuch erspart.
    const { failed } = await readAttempts();
    await storage.set(ATTEMPTS, JSON.stringify({ failed: failed + 1, lastFailedAt: now() }));

    const key = await unwrap(record, password);
    if (!key) return { status: 'wrong-password' };
    await storage.remove(ATTEMPTS);
    return { status: 'unlocked', key };
  }

  /** Gibt null zurück, wenn das Passwort nicht passt. */
  async function unwrap(record: VaultRecord, password: string): Promise<Uint8Array | null> {
    const { salt, ...params } = record.kdf;
    const passwordKey = await deriveKey(normalizePassword(password), { ...params, salt: fromHex(salt) });
    try {
      return await unseal(
        passwordKey,
        { nonce: fromHex(record.nonce), ciphertext: fromHex(record.wrappedKey) },
        contextOf(record.kdf),
      );
    } catch (error) {
      if (error instanceof DecryptionError) return null;
      throw error;
    } finally {
      passwordKey.fill(0);
    }
  }

  async function disableBiometrics() {
    await storage.remove(BIOMETRIC_ENABLED);
    await storage.biometric.remove();
  }

  return {
    exists: async () => (await storage.get(VAULT)) !== null,

    /** Erzeugt einen neuen Datenbankschlüssel und ersetzt einen vorhandenen Eintrag. */
    async create(password: string): Promise<Uint8Array> {
      assertLength(password);
      const key = randomBytes(32);
      const record = await wrap(key, password);
      await disableBiometrics();
      await storage.remove(ATTEMPTS);
      await storage.remove(NEXT_VAULT);
      await storage.set(VAULT, JSON.stringify(record));
      return key;
    },

    unlock,
    getWaitMs,

    /** Der Datenbankschlüssel bleibt gleich, nur seine Verpackung wird erneuert. */
    async changePassword(current: string, next: string): Promise<UnlockResult['status']> {
      assertLength(next);
      const result = await unlock(current);
      if (result.status !== 'unlocked') return result.status;
      try {
        await storage.set(VAULT, JSON.stringify(await wrap(result.key, next)));
      } finally {
        result.key.fill(0);
      }
      return 'unlocked';
    },

    /**
     * Der Wechsel des Datenbankschlüssels läuft in drei Schritten, damit ein Absturz nie
     * Daten kostet: neuen Schlüssel sichern, Datenbank umschlüsseln, alten ersetzen.
     * Dazwischen gibt es beide, und beim Entsperren zeigt sich, welcher passt.
     */
    async prepareRotation(password: string): Promise<UnlockResult> {
      const result = await unlock(password);
      if (result.status !== 'unlocked') return result;
      result.key.fill(0);
      const key = randomBytes(32);
      await storage.set(NEXT_VAULT, JSON.stringify(await wrap(key, password)));
      return { status: 'unlocked', key };
    },
    hasPendingRotation: async () => (await storage.get(NEXT_VAULT)) !== null,
    unlockNext: async (password: string) => unwrap(await readRecord(NEXT_VAULT), password),
    async commitRotation() {
      await storage.set(VAULT, JSON.stringify(await readRecord(NEXT_VAULT)));
      await storage.remove(NEXT_VAULT);
    },
    discardRotation: () => storage.remove(NEXT_VAULT),

    isBiometricAvailable: () => storage.biometric.isAvailable(),
    isBiometricEnabled: async () => (await storage.get(BIOMETRIC_ENABLED)) === 'true',

    async enableBiometrics(key: Uint8Array) {
      await storage.biometric.set(toHex(key));
      await storage.set(BIOMETRIC_ENABLED, 'true');
    },

    disableBiometrics,

    /** Gibt null zurück, wenn der Eintrag fehlt, etwa nach geänderter Biometrie. */
    async unlockWithBiometrics(): Promise<Uint8Array | null> {
      const stored = await storage.biometric.get();
      if (stored === null) {
        await disableBiometrics();
        return null;
      }
      return fromHex(hex.length(64).parse(stored));
    },

    async destroy() {
      await disableBiometrics();
      await storage.remove(ATTEMPTS);
      await storage.remove(NEXT_VAULT);
      await storage.remove(VAULT);
    },
  };
}

export type Vault = ReturnType<typeof createVault>;

/** Gleiche Zeichen ergeben auf jeder Tastatur dieselben Bytes. */
export function normalizePassword(password: string): string {
  return password.normalize('NFKC');
}

export function isLongEnough(password: string): boolean {
  return [...normalizePassword(password)].length >= MIN_PASSWORD_LENGTH;
}

function assertLength(password: string) {
  if (!isLongEnough(password)) throw new RangeError('Das Passwort ist zu kurz.');
}

/** Bindet die Ableitungswerte an den Geheimtext, damit sie niemand unbemerkt abschwächt. */
function contextOf(kdf: VaultRecord['kdf']): Uint8Array {
  const text = ['v1', kdf.name, kdf.memoryKiB, kdf.passes, kdf.parallelism, kdf.salt].join('|');
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}
