import type { SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';

import { budgetPeriodKeys, type Budget } from '@/domain/budgets';
import type { Goal, NewGoal } from '@/domain/goals';

const budgetSchema = z.object({
  categoryId: z.string(),
  period: z.enum(budgetPeriodKeys),
  cents: z.number().int(),
});
const goalSchema = z.object({
  id: z.number(),
  name: z.string(),
  targetCents: z.number().int(),
  savedCents: z.number().int(),
  accountId: z.number().nullable(),
  targetDate: z.string().nullable(),
});

type Database = Pick<SQLiteDatabase, 'getAllAsync' | 'runAsync'>;

export function createBudgetsRepository(db: Database) {
  return {
    async list(): Promise<Budget[]> {
      const rows = await db.getAllAsync(
        'SELECT category_id AS categoryId, period, amount_cents AS cents FROM budgets ORDER BY rowid',
      );
      return rows.map((row) => budgetSchema.parse(row));
    },

    /** Ersetzt das bisherige Budget der Kategorie. */
    async save({ categoryId, period, cents }: Budget): Promise<void> {
      await db.runAsync(
        `INSERT INTO budgets (category_id, period, amount_cents) VALUES (?, ?, ?)
         ON CONFLICT (category_id) DO UPDATE SET period = excluded.period, amount_cents = excluded.amount_cents`,
        categoryId,
        period,
        cents,
      );
    },

    async remove(categoryId: string): Promise<void> {
      await db.runAsync('DELETE FROM budgets WHERE category_id = ?', categoryId);
    },
  };
}

export function createGoalsRepository(db: Database) {
  const valuesOf = (goal: NewGoal) => [
    goal.name,
    goal.targetCents,
    goal.savedCents,
    goal.accountId,
    goal.targetDate,
  ];
  return {
    async list(): Promise<Goal[]> {
      const rows = await db.getAllAsync(
        `SELECT id, name, target_cents AS targetCents, saved_cents AS savedCents, account_id AS accountId,
           target_date AS targetDate FROM savings_goals ORDER BY id`,
      );
      return rows.map((row) => goalSchema.parse(row));
    },

    async add(goal: NewGoal): Promise<void> {
      await db.runAsync(
        'INSERT INTO savings_goals (name, target_cents, saved_cents, account_id, target_date) VALUES (?, ?, ?, ?, ?)',
        ...valuesOf(goal),
      );
    },

    async update(goal: Goal): Promise<void> {
      await db.runAsync(
        `UPDATE savings_goals SET name = ?, target_cents = ?, saved_cents = ?, account_id = ?, target_date = ?
         WHERE id = ?`,
        ...valuesOf(goal),
        goal.id,
      );
    },

    async remove(id: number): Promise<void> {
      await db.runAsync('DELETE FROM savings_goals WHERE id = ?', id);
    },
  };
}
