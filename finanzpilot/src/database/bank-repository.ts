import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import type { BankAccess } from '@/bank/api';
import type { IsoDate } from '@/domain/date';

const accessSchema = z.object({ appId: z.string(), privateKey: z.string() });
const connectionSchema = z.object({
  id: z.number(),
  bankName: z.string(),
  country: z.string(),
  sessionId: z.string().nullable(),
  validUntil: z.string(),
  /** Gesetzt, solange eine Freigabe läuft. Schützt davor, eine fremde Freigabe einzufügen. */
  authState: z.string().nullable(),
});
const accountSchema = z.object({
  hash: z.string(),
  connectionId: z.number(),
  uid: z.string(),
  name: z.string(),
  iban: z.string().nullable(),
  currency: z.string(),
  accountId: z.number().nullable(),
  syncedUntil: z.string().nullable(),
});
const runSchema = z.object({ startedAt: z.number(), added: z.number(), problem: z.string().nullable() });

export type BankConnection = z.infer<typeof connectionSchema>;
export type BankAccount = z.infer<typeof accountSchema>;
export type SyncRun = z.infer<typeof runSchema>;

const KEPT_RUNS = 50;

/** Liegt wie alles andere in der verschlüsselten Datenbank. In Backups fehlt der Zugang. */
export function createBankRepository(
  db: Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync' | 'withTransactionAsync'>,
) {
  return {
    async getAccess(): Promise<BankAccess | null> {
      const row = await db.getFirstAsync('SELECT app_id AS appId, private_key AS privateKey FROM bank_access');
      return row ? accessSchema.parse(row) : null;
    },

    async saveAccess({ appId, privateKey }: BankAccess): Promise<void> {
      await db.runAsync(
        'INSERT OR REPLACE INTO bank_access (id, app_id, private_key) VALUES (1, ?, ?)',
        appId,
        privateKey,
      );
    },

    /** Entfernt Zugang und Verbindungen. Konten und Buchungen bleiben. */
    async removeAll(): Promise<void> {
      await db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM bank_connections');
        await db.runAsync('DELETE FROM bank_access');
        await db.runAsync('DELETE FROM sync_runs');
      });
    },

    async listConnections(): Promise<BankConnection[]> {
      const rows = await db.getAllAsync(
        `SELECT id, bank_name AS bankName, country, session_id AS sessionId, valid_until AS validUntil,
           auth_state AS authState FROM bank_connections ORDER BY id`,
      );
      return rows.map((row) => connectionSchema.parse(row));
    },

    /** Dieselbe Bank wird erneuert statt doppelt angelegt. */
    async startConnection(bankName: string, country: string, authState: string, validUntil: IsoDate): Promise<void> {
      const { changes } = await db.runAsync(
        'UPDATE bank_connections SET auth_state = ? WHERE bank_name = ? AND country = ?',
        authState,
        bankName,
        country,
      );
      if (changes > 0) return;
      await db.runAsync(
        'INSERT INTO bank_connections (bank_name, country, valid_until, auth_state) VALUES (?, ?, ?, ?)',
        bankName,
        country,
        validUntil,
        authState,
      );
    },

    /** Bekannte Konten behalten ihre Zuordnung, auch wenn die Bank ihnen neue Kennungen gibt. */
    async finishConnection(
      id: number,
      sessionId: string,
      validUntil: IsoDate,
      accounts: Omit<BankAccount, 'connectionId' | 'accountId' | 'syncedUntil'>[],
    ): Promise<void> {
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          'UPDATE bank_connections SET session_id = ?, valid_until = ?, auth_state = NULL WHERE id = ?',
          sessionId,
          validUntil,
          id,
        );
        for (const { hash, uid, name, iban, currency } of accounts) {
          await db.runAsync(
            `INSERT INTO bank_accounts (identification_hash, connection_id, uid, name, iban, currency, account_id)
             VALUES (?, ?, ?, ?, ?, ?, (SELECT id FROM accounts WHERE iban = ?
               AND id NOT IN (SELECT account_id FROM bank_accounts WHERE account_id IS NOT NULL)))
             ON CONFLICT (identification_hash) DO UPDATE SET connection_id = excluded.connection_id,
               uid = excluded.uid, name = excluded.name, iban = excluded.iban, currency = excluded.currency`,
            hash,
            id,
            uid,
            name,
            iban,
            currency,
            iban,
          );
        }
      });
    },

    async removeConnection(id: number): Promise<void> {
      await db.runAsync('DELETE FROM bank_connections WHERE id = ?', id);
    },

    async listAccounts(): Promise<BankAccount[]> {
      const rows = await db.getAllAsync(
        `SELECT identification_hash AS hash, connection_id AS connectionId, uid, name, iban, currency,
           account_id AS accountId, synced_until AS syncedUntil FROM bank_accounts ORDER BY rowid`,
      );
      return rows.map((row) => accountSchema.parse(row));
    },

    async linkAccount(hash: string, accountId: number | null): Promise<void> {
      await db.runAsync(
        'UPDATE bank_accounts SET account_id = ?, synced_until = NULL WHERE identification_hash = ?',
        accountId,
        hash,
      );
    },

    async setSyncedUntil(hash: string, day: IsoDate): Promise<void> {
      await db.runAsync('UPDATE bank_accounts SET synced_until = ? WHERE identification_hash = ?', day, hash);
    },

    async addRun({ startedAt, added, problem }: SyncRun): Promise<number> {
      const { lastInsertRowId } = await db.runAsync(
        'INSERT INTO sync_runs (started_at, added, problem) VALUES (?, ?, ?)',
        startedAt,
        added,
        problem,
      );
      await db.runAsync('DELETE FROM sync_runs WHERE id <= ?', lastInsertRowId - KEPT_RUNS);
      return lastInsertRowId;
    },

    async lastRun(): Promise<SyncRun | null> {
      const row = await db.getFirstAsync(
        'SELECT started_at AS startedAt, added, problem FROM sync_runs ORDER BY id DESC LIMIT 1',
      );
      return row ? runSchema.parse(row) : null;
    },
  };
}
