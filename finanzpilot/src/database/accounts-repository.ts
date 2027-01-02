import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { accountKindKeys, type Account, type NewAccount } from '@/domain/accounts';

const accountSchema = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.enum(accountKindKeys),
  openingCents: z.number().int(),
  balanceDate: z.string(),
  iban: z.string().nullable(),
  bankName: z.string().nullable(),
  archived: z.number().transform(Boolean),
});

export function createAccountsRepository(db: Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync'>) {
  return {
    /** Archivierte stehen am Ende. */
    async list(): Promise<Account[]> {
      const rows = await db.getAllAsync(
        `SELECT id, name, kind, opening_balance_cents AS openingCents, balance_date AS balanceDate,
           iban, bank_name AS bankName, archived
         FROM accounts ORDER BY archived, id`,
      );
      return rows.map((row) => accountSchema.parse(row));
    },

    async add({ name, kind, openingCents, balanceDate, iban, bankName }: NewAccount): Promise<number> {
      const { lastInsertRowId } = await db.runAsync(
        `INSERT INTO accounts (name, kind, opening_balance_cents, balance_date, iban, bank_name)
         VALUES (?, ?, ?, ?, ?, ?)`,
        name,
        kind,
        openingCents,
        balanceDate,
        iban,
        bankName,
      );
      return lastInsertRowId;
    },

    async update(account: Account): Promise<void> {
      const { id, name, kind, openingCents, balanceDate, iban, bankName, archived } = account;
      await db.runAsync(
        `UPDATE accounts SET name = ?, kind = ?, opening_balance_cents = ?, balance_date = ?, iban = ?,
           bank_name = ?, archived = ? WHERE id = ?`,
        name,
        kind,
        openingCents,
        balanceDate,
        iban,
        bankName,
        archived ? 1 : 0,
        id,
      );
    },

    /** Scheitert, solange Buchungen am Konto hängen. Dann hilft Archivieren. */
    async remove(id: number): Promise<void> {
      await db.runAsync('DELETE FROM accounts WHERE id = ?', id);
    },
  };
}
