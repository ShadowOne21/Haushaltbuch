import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { categoryKeys, type CategoryKey } from '@/domain/categories';
import type { IsoDate } from '@/domain/date';
import type { Cents } from '@/domain/money';

export type NewReceipt = { merchant: string; cents: Cents; date: IsoDate; category: CategoryKey };
export type Receipt = NewReceipt & { id: number };

const receiptSchema = z.object({
  id: z.number(),
  merchant: z.string(),
  cents: z.number().int(),
  date: z.string(),
  category: z.enum(categoryKeys).catch('other'),
});

const SELECT = 'SELECT id, merchant, amount_cents AS cents, date, category FROM receipts';

export function createReceiptsRepository(
  db: Pick<SQLiteDatabase, 'getAllAsync' | 'getFirstAsync' | 'runAsync'>,
) {
  return {
    /** Neueste zuerst. */
    async list(): Promise<Receipt[]> {
      const rows = await db.getAllAsync(`${SELECT} ORDER BY date DESC, id DESC`);
      return rows.map((row) => receiptSchema.parse(row));
    },

    async get(id: number): Promise<Receipt | null> {
      const row = await db.getFirstAsync(`${SELECT} WHERE id = ?`, id);
      return row ? receiptSchema.parse(row) : null;
    },

    async add({ merchant, cents, date, category }: NewReceipt): Promise<void> {
      await db.runAsync(
        'INSERT INTO receipts (merchant, amount_cents, date, category) VALUES (?, ?, ?, ?)',
        merchant,
        cents,
        date,
        category,
      );
    },

    async update({ id, merchant, cents, date, category }: Receipt): Promise<void> {
      await db.runAsync(
        'UPDATE receipts SET merchant = ?, amount_cents = ?, date = ?, category = ? WHERE id = ?',
        merchant,
        cents,
        date,
        category,
        id,
      );
    },

    async remove(id: number): Promise<void> {
      await db.runAsync('DELETE FROM receipts WHERE id = ?', id);
    },

    /** So lernt die App: Was zuletzt für diesen Händler galt, gilt wieder. */
    async lastCategoryFor(merchant: string): Promise<CategoryKey | null> {
      const row = await db.getFirstAsync(
        `${SELECT} WHERE merchant = ? COLLATE NOCASE ORDER BY id DESC LIMIT 1`,
        merchant,
      );
      return row ? receiptSchema.parse(row).category : null;
    },
  };
}
