import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import type { IsoDate } from '@/domain/date';
import { intervalKeys, type NewRecurringRule, type RecurringRule } from '@/domain/recurring';

const ruleSchema = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.enum(['expense', 'income']),
  cents: z.number().int(),
  interval: z.enum(intervalKeys),
  startDate: z.string(),
  endDate: z.string().nullable(),
  pattern: z.string(),
  accountId: z.number().nullable(),
  categoryId: z.string().nullable(),
});
const skipSchema = z.object({ ruleId: z.number(), dueDate: z.string() });
const ignoredSchema = z.object({ kind: z.enum(['expense', 'income']), pattern: z.string() });
export type IgnoredPattern = z.infer<typeof ignoredSchema>;

export function createRecurringRepository(db: Pick<SQLiteDatabase, 'getAllAsync' | 'runAsync'>) {
  const valuesOf = (rule: NewRecurringRule) => [
    rule.name,
    rule.kind,
    rule.cents,
    rule.interval,
    rule.startDate,
    rule.endDate,
    rule.pattern,
    rule.accountId,
    rule.categoryId,
  ];

  return {
    async list(): Promise<RecurringRule[]> {
      const rows = await db.getAllAsync(
        `SELECT id, name, kind, amount_cents AS cents, interval, start_date AS startDate, end_date AS endDate,
           pattern, account_id AS accountId, category_id AS categoryId
         FROM recurring_rules ORDER BY name COLLATE NOCASE, id`,
      );
      const skips = (
        await db.getAllAsync('SELECT rule_id AS ruleId, due_date AS dueDate FROM recurring_skips')
      ).map((row) => skipSchema.parse(row));
      return rows.map((row) => {
        const rule = ruleSchema.parse(row);
        return { ...rule, skipped: skips.filter(({ ruleId }) => ruleId === rule.id).map(({ dueDate }) => dueDate) };
      });
    },

    async add(rule: NewRecurringRule): Promise<void> {
      await db.runAsync(
        `INSERT INTO recurring_rules (name, kind, amount_cents, interval, start_date, end_date, pattern,
           account_id, category_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ...valuesOf(rule),
      );
    },

    async update(rule: NewRecurringRule & { id: number }): Promise<void> {
      await db.runAsync(
        `UPDATE recurring_rules SET name = ?, kind = ?, amount_cents = ?, interval = ?, start_date = ?,
           end_date = ?, pattern = ?, account_id = ?, category_id = ? WHERE id = ?`,
        ...valuesOf(rule),
        rule.id,
      );
    },

    /** Die Buchungen bleiben erhalten. */
    async remove(id: number): Promise<void> {
      await db.runAsync('DELETE FROM recurring_rules WHERE id = ?', id);
    },

    async setSkipped(ruleId: number, dueDate: IsoDate, skipped: boolean): Promise<void> {
      await db.runAsync(
        skipped
          ? 'INSERT OR IGNORE INTO recurring_skips (rule_id, due_date) VALUES (?, ?)'
          : 'DELETE FROM recurring_skips WHERE rule_id = ? AND due_date = ?',
        ruleId,
        dueDate,
      );
    },

    async listIgnored(): Promise<IgnoredPattern[]> {
      const rows = await db.getAllAsync('SELECT kind, pattern FROM recurring_ignored');
      return rows.map((row) => ignoredSchema.parse(row));
    },

    /** Diesen Vorschlag nicht mehr machen. */
    async ignore({ kind, pattern }: IgnoredPattern): Promise<void> {
      await db.runAsync('INSERT OR IGNORE INTO recurring_ignored (kind, pattern) VALUES (?, ?)', kind, pattern);
    },
  };
}
