import type { Category } from './categories';
import { monthOf, type IsoDate } from './date';
import type { Cents } from './money';
import type { Transaction } from './transactions';

export const budgetPeriods = { monthly: 'Im Monat', yearly: 'Im Jahr' } as const;
export type BudgetPeriod = keyof typeof budgetPeriods;
export const budgetPeriodKeys = Object.keys(budgetPeriods) as BudgetPeriod[];

/** Je Kategorie gibt es höchstens ein Budget. Unterkategorien zählen zur Hauptkategorie mit. */
export type Budget = { categoryId: string; period: BudgetPeriod; cents: Cents };

export type BudgetStatus = {
  budget: Budget;
  spent: Cents;
  state: 'ok' | 'near' | 'over';
};

/** Ab diesem Anteil in Prozent warnt die App. */
const NEAR_PERCENT = 80;

/** Monat "JJJJ-MM" oder Jahr "JJJJ", für das das Budget gerade gilt. */
export function periodOf({ period }: Budget, day: IsoDate): string {
  return period === 'monthly' ? monthOf(day) : day.slice(0, 4);
}

export function budgetStatus(
  budgets: Budget[],
  { transactions, categories }: { transactions: Transaction[]; categories: Category[] },
  day: IsoDate,
): BudgetStatus[] {
  const parents = new Map(categories.map(({ id, parentId }) => [id, parentId]));
  return budgets.map((budget) => {
    const period = periodOf(budget, day);
    let spent = 0;
    for (const { kind, categoryId, cents, date } of transactions) {
      if ((kind !== 'expense' && kind !== 'refund') || date > day || !date.startsWith(period) || !categoryId) continue;
      if (categoryId !== budget.categoryId && parents.get(categoryId) !== budget.categoryId) continue;
      spent += kind === 'refund' ? -cents : cents;
    }
    const state = spent > budget.cents ? 'over' : spent * 100 >= budget.cents * NEAR_PERCENT ? 'near' : 'ok';
    return { budget, spent, state };
  });
}
