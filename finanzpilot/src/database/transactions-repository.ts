import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import type { IsoDate } from '@/domain/date';
import type { Cents } from '@/domain/money';
import {
  transactionKindKeys,
  transactionSources,
  type NewTransaction,
  type Transaction,
  type TransactionSource,
} from '@/domain/transactions';

const transactionSchema = z.object({
  id: z.number(),
  kind: z.enum(transactionKindKeys),
  accountId: z.number().nullable(),
  toAccountId: z.number().nullable(),
  cents: z.number().int(),
  date: z.string(),
  valueDate: z.string().nullable(),
  description: z.string(),
  categoryId: z.string().nullable(),
  note: z.string().nullable(),
  source: z.enum(Object.keys(transactionSources) as TransactionSource[]),
  pending: z.number().transform(Boolean),
});

/** Alle Spalten der Bankdatei, wie sie dort standen. */
export type OriginalFields = [column: string, value: string][];
const originalSchema = z.array(z.tuple([z.string(), z.string()]));

export type ImportRecord = { key: string; transactionId: number; accountId: number };
const importSchema = z.object({ key: z.string(), transactionId: z.number(), accountId: z.number() });

/** Eine Zeile aus einer Bankdatei, nachdem feststeht, was mit ihr passiert. */
export type ImportEntry = {
  key: string;
  original: OriginalFields;
  /** Ohne id entsteht eine neue Buchung, sonst wird die vorhandene ergänzt. */
  transaction: NewTransaction | Transaction;
};

/** Verschiebt den Anfangsstand, damit der eingetragene Kontostand stimmt. */
export type OpeningChange = { accountId: number; cents: Cents };

/** Vorgemerkte Umsätze, die neu sind oder die die Bank nicht mehr meldet. */
export type PendingChanges = { add: NewTransaction[]; remove: number[] };

const SELECT = `SELECT id, kind, account_id AS accountId, to_account_id AS toAccountId, amount_cents AS cents,
  date, value_date AS valueDate, description, category_id AS categoryId, note, source, pending FROM transactions`;

export function createTransactionsRepository(
  db: Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync' | 'withTransactionAsync'>,
) {
  const valuesOf = (transaction: NewTransaction) => [
    transaction.kind,
    transaction.accountId,
    transaction.toAccountId,
    transaction.cents,
    transaction.date,
    transaction.valueDate,
    transaction.description,
    transaction.categoryId,
    transaction.note,
    transaction.source,
    transaction.pending ? 1 : 0,
  ];

  async function add(transaction: NewTransaction): Promise<number> {
    const { lastInsertRowId } = await db.runAsync(
      `INSERT INTO transactions (kind, account_id, to_account_id, amount_cents, date, value_date, description,
         category_id, note, source, pending) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...valuesOf(transaction),
    );
    return lastInsertRowId;
  }

  async function update(transaction: Transaction): Promise<void> {
    await db.runAsync(
      `UPDATE transactions SET kind = ?, account_id = ?, to_account_id = ?, amount_cents = ?, date = ?,
         value_date = ?, description = ?, category_id = ?, note = ?, source = ?, pending = ? WHERE id = ?`,
      ...valuesOf(transaction),
      transaction.id,
    );
  }

  return {
    add,
    update,

    /** Neueste zuerst. */
    async list(): Promise<Transaction[]> {
      const rows = await db.getAllAsync(`${SELECT} ORDER BY date DESC, id DESC`);
      return rows.map((row) => transactionSchema.parse(row));
    },

    async get(id: number): Promise<Transaction | null> {
      const row = await db.getFirstAsync(`${SELECT} WHERE id = ?`, id);
      return row ? transactionSchema.parse(row) : null;
    },

    async remove(id: number): Promise<void> {
      await db.runAsync('DELETE FROM transactions WHERE id = ?', id);
    },

    /** Ergänzt nur fehlende Kategorien und überschreibt keine Entscheidung. */
    async fillCategories(items: { id: number; categoryId: string }[]): Promise<void> {
      await db.withTransactionAsync(async () => {
        for (const { id, categoryId } of items) {
          await db.runAsync(
            'UPDATE transactions SET category_id = ? WHERE id = ? AND category_id IS NULL',
            categoryId,
            id,
          );
        }
      });
    },

    async listImports(): Promise<ImportRecord[]> {
      const rows = await db.getAllAsync(
        'SELECT import_key AS key, transaction_id AS transactionId, account_id AS accountId FROM transaction_imports',
      );
      return rows.map((row) => importSchema.parse(row));
    },

    /** Die Angaben der Bank bleiben erhalten, auch wenn die Buchung geändert wurde. */
    async originalsOf(id: number): Promise<OriginalFields[]> {
      const rows = await db.getAllAsync<{ original: string }>(
        'SELECT original FROM transaction_imports WHERE transaction_id = ? ORDER BY rowid',
        id,
      );
      return rows.map(({ original }) => originalSchema.parse(JSON.parse(original)));
    },

    /** Übernimmt eine Bankdatei ganz oder gar nicht. */
    async applyImport(
      accountId: number,
      entries: ImportEntry[],
      openingChanges: OpeningChange[],
      confirmedOn: IsoDate,
      pending: PendingChanges = { add: [], remove: [] },
    ): Promise<void> {
      await db.withTransactionAsync(async () => {
        for (const id of pending.remove) {
          await db.runAsync('DELETE FROM transactions WHERE id = ? AND pending = 1', id);
        }
        for (const transaction of pending.add) await add({ ...transaction, pending: true });
        for (const { key, original, transaction } of entries) {
          let id: number;
          if ('id' in transaction) {
            id = transaction.id;
            await update(transaction);
          } else {
            id = await add(transaction);
          }
          await db.runAsync(
            'INSERT INTO transaction_imports (import_key, transaction_id, account_id, original) VALUES (?, ?, ?, ?)',
            key,
            id,
            accountId,
            JSON.stringify(original),
          );
        }
        for (const change of openingChanges) {
          await db.runAsync(
            'UPDATE accounts SET opening_balance_cents = opening_balance_cents + ? WHERE id = ?',
            change.cents,
            change.accountId,
          );
        }
        await db.runAsync('UPDATE accounts SET balance_date = ? WHERE id = ?', confirmedOn, accountId);
      });
    },
  };
}
