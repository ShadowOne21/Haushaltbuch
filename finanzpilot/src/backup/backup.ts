import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { migrations } from '@/database/migrations';
import { fromHex, toHex } from '@/security/bytes';
import { deriveKey, randomBytes, seal, unseal } from '@/security/crypto';
import { DecryptionError } from '@/security/crypto-types';
import { isLongEnough, normalizePassword } from '@/security/vault';

type BackupDatabase = Pick<
  SQLiteDatabase,
  'getAllAsync' | 'getFirstAsync' | 'runAsync' | 'execAsync' | 'withTransactionAsync'
>;

export class BackupError extends Error {}

/**
 * Eltern vor Kindern, damit beim Einspielen alle Verweise schon da sind.
 * Der Bankzugang fehlt mit Absicht: Er gehört zu genau einem Gerät.
 */
const TABLES = [
  'app_settings',
  'accounts',
  'categories',
  'transactions',
  'transaction_imports',
  'category_rules',
  'recurring_rules',
  'recurring_skips',
  'recurring_ignored',
  'budgets',
  'savings_goals',
  'savings_rules',
  'transfer_intents',
  'notification_events',
] as const;

export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
const MAGIC = 'FinanzPilot-Backup';
const KDF = { memoryKiB: 64 * 1024, passes: 3, parallelism: 4 };

const headerSchema = z.object({
  format: z.literal(MAGIC),
  version: z.literal(1),
  // Grenzen, damit eine veränderte Datei das Gerät nicht lahmlegt.
  memoryKiB: z.int().min(19 * 1024).max(256 * 1024),
  passes: z.int().min(2).max(10),
  parallelism: z.int().min(1).max(8),
  salt: z.string().regex(/^[0-9a-f]{32}$/),
  nonce: z.string().regex(/^[0-9a-f]{24}$/),
});

const row = z.record(z.string().regex(/^[a-z_]{1,40}$/), z.union([z.string(), z.number(), z.null()]));
const contentSchema = z.object({
  schemaVersion: z.int().min(8),
  createdOn: z.string(),
  tables: z.object(Object.fromEntries(TABLES.map((name) => [name, z.array(row)])) as Record<(typeof TABLES)[number], z.ZodArray<typeof row>>),
});
type Content = z.infer<typeof contentSchema>;

/** Bindet die lesbare Kopfzeile an den Inhalt, damit sie niemand unbemerkt ändert. */
const contextOf = (header: string) => new TextEncoder().encode(header);

/**
 * Eine lesbare Zeile mit den Werten für die Schlüsselableitung, dahinter alles
 * andere verschlüsselt mit AES-256-GCM. Der Schlüssel entsteht nur aus dem Backup-Passwort.
 */
export async function createBackup(db: BackupDatabase, password: string, createdOn: string): Promise<Uint8Array> {
  if (!isLongEnough(password)) throw new RangeError('Das Passwort ist zu kurz.');
  const tables: Record<string, unknown[]> = {};
  await db.withTransactionAsync(async () => {
    for (const name of TABLES) tables[name] = await db.getAllAsync(`SELECT * FROM ${name} ORDER BY rowid`);
  });
  const content = { schemaVersion: migrations.length, createdOn, tables };
  const plaintext = new TextEncoder().encode(JSON.stringify(content));

  const salt = randomBytes(16);
  const key = await deriveKey(normalizePassword(password), { ...KDF, salt });
  try {
    const base = { format: MAGIC, version: 1, ...KDF, salt: toHex(salt) };
    const { nonce, ciphertext } = await seal(key, plaintext, contextOf(JSON.stringify(base)));
    const header = new TextEncoder().encode(`${JSON.stringify({ ...base, nonce: toHex(nonce) })}\n`);
    const file = new Uint8Array(header.length + ciphertext.length);
    file.set(header);
    file.set(ciphertext, header.length);
    return file;
  } finally {
    key.fill(0);
    plaintext.fill(0);
  }
}

/** Öffnet und prüft die Datei, ohne etwas zu verändern. */
export async function readBackup(file: Uint8Array, password: string): Promise<Content> {
  const end = file.subarray(0, 1024).indexOf(10);
  let header: z.infer<typeof headerSchema>;
  try {
    header = headerSchema.parse(JSON.parse(new TextDecoder().decode(file.slice(0, Math.max(0, end)))));
  } catch {
    throw new BackupError('Das ist kein Backup von FinanzPilot.');
  }
  const { nonce, ...base } = header;
  const { salt, memoryKiB, passes, parallelism } = base;
  const key = await deriveKey(normalizePassword(password), { memoryKiB, passes, parallelism, salt: fromHex(salt) });
  let plaintext: Uint8Array;
  try {
    plaintext = await unseal(
      key,
      { nonce: fromHex(nonce), ciphertext: file.slice(end + 1) },
      contextOf(JSON.stringify(base)),
    );
  } catch (error) {
    if (error instanceof DecryptionError) {
      throw new BackupError('Das Passwort passt nicht zu diesem Backup, oder die Datei ist beschädigt.');
    }
    throw error;
  } finally {
    key.fill(0);
  }
  let parsed: ReturnType<typeof contentSchema.safeParse>;
  try {
    parsed = contentSchema.safeParse(JSON.parse(new TextDecoder().decode(plaintext)));
  } catch {
    throw new BackupError('Der Inhalt des Backups ist beschädigt.');
  } finally {
    plaintext.fill(0);
  }
  if (!parsed.success) throw new BackupError('Der Inhalt des Backups ist beschädigt.');
  if (parsed.data.schemaVersion > migrations.length) {
    throw new BackupError('Das Backup stammt aus einer neueren Version von FinanzPilot. Aktualisiere zuerst die App.');
  }
  return parsed.data;
}

/** Ersetzt alle Daten ganz oder gar nicht. */
export async function restoreBackup(db: BackupDatabase, { tables }: Content): Promise<void> {
  const columns = new Map<string, Set<string>>();
  for (const name of TABLES) {
    const info = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${name})`);
    columns.set(name, new Set(info.map((column) => column.name)));
  }
  await db.withTransactionAsync(async () => {
    // Verweise zwischen Kategorien prüft SQLite erst am Ende.
    await db.execAsync('PRAGMA defer_foreign_keys = ON');
    for (const name of [...TABLES].reverse()) await db.runAsync(`DELETE FROM ${name}`);
    for (const name of TABLES) {
      for (const entry of tables[name]) {
        const keys = Object.keys(entry);
        // Spaltennamen landen im SQL. Erlaubt ist nur, was die Tabelle wirklich hat.
        if (keys.length === 0 || keys.some((key) => !columns.get(name)?.has(key))) {
          throw new BackupError('Der Inhalt des Backups ist beschädigt.');
        }
        await db.runAsync(
          `INSERT INTO ${name} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          ...keys.map((key) => entry[key]),
        );
      }
    }
  });
}
