import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import type { CategoryRule } from '@/domain/categorize';

const ruleSchema = z.object({ id: z.number(), pattern: z.string(), categoryId: z.string() });

export function createCategoryRulesRepository(
  db: Pick<SQLiteDatabase, 'getAllAsync' | 'runAsync' | 'withTransactionAsync'>,
) {
  return {
    async list(): Promise<CategoryRule[]> {
      const rows = await db.getAllAsync(
        'SELECT id, pattern, category_id AS categoryId FROM category_rules ORDER BY pattern, id',
      );
      return rows.map((row) => ruleSchema.parse(row));
    },

    /** Ersetzt eine Regel für denselben Text, getrennt nach Ausgaben und Einnahmen. */
    async save({ pattern, categoryId }: Omit<CategoryRule, 'id'>): Promise<void> {
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `DELETE FROM category_rules WHERE pattern = ? AND
             (SELECT kind FROM categories WHERE id = category_rules.category_id) =
             (SELECT kind FROM categories WHERE id = ?)`,
          pattern,
          categoryId,
        );
        await db.runAsync(
          'INSERT INTO category_rules (pattern, category_id) VALUES (?, ?)',
          pattern,
          categoryId,
        );
      });
    },

    async remove(id: number): Promise<void> {
      await db.runAsync('DELETE FROM category_rules WHERE id = ?', id);
    },
  };
}
