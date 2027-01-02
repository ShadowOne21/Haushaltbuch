import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import type { Category } from '@/domain/categories';

const categorySchema = z.object({
  id: z.string(),
  parentId: z.string().nullable(),
  kind: z.enum(['expense', 'income']),
  name: z.string(),
  builtIn: z.number().transform(Boolean),
});

export function createCategoriesRepository(
  db: Pick<SQLiteDatabase, 'getAllAsync' | 'runAsync' | 'withTransactionAsync'>,
) {
  return {
    async list(): Promise<Category[]> {
      const rows = await db.getAllAsync(
        'SELECT id, parent_id AS parentId, kind, name, built_in AS builtIn FROM categories ORDER BY rowid',
      );
      return rows.map((row) => categorySchema.parse(row));
    },

    /** Eine Unterkategorie übernimmt die Art ihrer Hauptkategorie. Tiefer geht es nicht. */
    async add({ name, kind, parentId }: Pick<Category, 'name' | 'kind' | 'parentId'>): Promise<void> {
      const { changes } = await db.runAsync(
        `INSERT INTO categories (id, parent_id, kind, name)
         SELECT 'c-' || lower(hex(randomblob(8))), ?, COALESCE((SELECT kind FROM categories WHERE id = ?), ?), ?
         WHERE ? IS NULL OR EXISTS (SELECT 1 FROM categories WHERE id = ? AND parent_id IS NULL)`,
        parentId,
        parentId,
        kind,
        name,
        parentId,
        parentId,
      );
      if (changes === 0) throw new Error('Die Hauptkategorie gibt es nicht.');
    },

    async rename(id: string, name: string): Promise<void> {
      await db.runAsync('UPDATE categories SET name = ? WHERE id = ? AND built_in = 0', name, id);
    },

    /**
     * Buchungen einer Unterkategorie wandern in die Hauptkategorie. Wird eine
     * Hauptkategorie gelöscht, sind ihre Buchungen wieder zu prüfen und ihre Regeln entfallen.
     */
    async remove({ id, parentId, builtIn }: Category): Promise<void> {
      if (builtIn) throw new Error('Mitgelieferte Kategorien lassen sich nicht löschen.');
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE transactions SET category_id = ?
           WHERE category_id = ? OR category_id IN (SELECT id FROM categories WHERE parent_id = ?)`,
          parentId,
          id,
          id,
        );
        await db.runAsync(
          `UPDATE recurring_rules SET category_id = ?
           WHERE category_id = ? OR category_id IN (SELECT id FROM categories WHERE parent_id = ?)`,
          parentId,
          id,
          id,
        );
        if (parentId) {
          await db.runAsync('UPDATE category_rules SET category_id = ? WHERE category_id = ?', parentId, id);
        } else {
          await db.runAsync(
            `DELETE FROM category_rules
             WHERE category_id = ? OR category_id IN (SELECT id FROM categories WHERE parent_id = ?)`,
            id,
            id,
          );
        }
        await db.runAsync('DELETE FROM categories WHERE parent_id = ?', id);
        await db.runAsync('DELETE FROM categories WHERE id = ?', id);
      });
    },
  };
}
