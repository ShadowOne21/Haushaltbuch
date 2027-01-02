import type { Account } from './accounts';
import { budgetStatus, periodOf, type Budget } from './budgets';
import { categoryLabel, type Category } from './categories';
import { addDays, formatDate, type IsoDate } from './date';
import { unusualExpenses } from './forecast';
import { savedFor, type Goal } from './goals';
import { formatEuro } from './money';
import { priceChange, resolveOccurrences, type RecurringRule } from './recurring';
import type { Transaction } from './transactions';

/** route ist der Bildschirm, auf dem man mehr dazu sieht. */
export const activityKinds = {
  budget: { route: '/planung', icon: { ios: 'chart.pie', android: 'pie_chart' } },
  goal: { route: '/planung', icon: { ios: 'flag', android: 'flag' } },
  payment: { route: '/planung', icon: { ios: 'calendar', android: 'event' } },
  price: { route: '/planung', icon: { ios: 'arrow.up.right', android: 'trending_up' } },
  unusual: { route: '/buchungen', icon: { ios: 'exclamationmark.circle', android: 'error' } },
  savings: { route: '/sparautomatik', icon: { ios: 'banknote', android: 'savings' } },
  bank: { route: '/buchungen', icon: { ios: 'building.columns', android: 'account_balance' } },
  bank_access: { route: '/bank', icon: { ios: 'key', android: 'key' } },
} as const;
export type ActivityKind = keyof typeof activityKinds;
export const activityKindKeys = Object.keys(activityKinds) as ActivityKind[];

/** key ist je Ereignis eindeutig. So meldet die App nichts doppelt. */
export type NewActivity = { key: string; kind: ActivityKind; text: string };

const RECENT_DAYS = 31;

type ActivityInput = {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  recurring: RecurringRule[];
  budgets: Budget[];
  goals: Goal[];
};

/** Alles, was gerade gemeldet werden könnte. Schon gemeldetes sortiert die Datenbank aus. */
export function findActivity(input: ActivityInput, day: IsoDate): NewActivity[] {
  const { categories, transactions, recurring, budgets, goals } = input;
  const found: NewActivity[] = [];

  for (const { budget, spent, state } of budgetStatus(budgets, input, day)) {
    if (state === 'ok') continue;
    const name = categoryLabel(categories, budget.categoryId);
    found.push({
      key: `budget|${state}|${budget.categoryId}|${periodOf(budget, day)}|${budget.cents}`,
      kind: 'budget',
      text:
        state === 'over'
          ? `Budget überschritten: ${name}, ${formatEuro(spent)} von ${formatEuro(budget.cents)}`
          : `Budget fast aufgebraucht: ${name}, ${formatEuro(spent)} von ${formatEuro(budget.cents)}`,
    });
  }

  for (const goal of goals) {
    if (savedFor(goal, input, day) < goal.targetCents) continue;
    found.push({
      key: `goal|${goal.id}|${goal.targetCents}`,
      kind: 'goal',
      text: `Sparziel erreicht: ${goal.name}, ${formatEuro(goal.targetCents)}`,
    });
  }

  const since = addDays(day, -RECENT_DAYS);
  const occurrences = resolveOccurrences(recurring, transactions, day, day);
  for (const { rule, dueDate, state } of occurrences) {
    if (state !== 'missing' || dueDate < since) continue;
    found.push({
      key: `missing|${rule.id}|${dueDate}`,
      kind: 'payment',
      text: `${rule.name} war am ${formatDate(dueDate)} erwartet, es gibt noch keine Buchung dazu`,
    });
  }
  for (const rule of recurring) {
    const change = priceChange(occurrences.filter((item) => item.rule.id === rule.id));
    if (!change || change.date < since) continue;
    found.push({
      key: `price|${rule.id}|${change.cents}`,
      kind: 'price',
      text: `${rule.name} kostet jetzt ${formatEuro(change.cents)} statt ${formatEuro(rule.cents)}`,
    });
  }

  for (const { transaction, usual } of unusualExpenses(transactions, recurring, day)) {
    found.push({
      key: `unusual|${transaction.id}`,
      kind: 'unusual',
      text: `Ungewöhnlich hoch für ${categoryLabel(categories, transaction.categoryId)}: ${transaction.description}, ${formatEuro(transaction.cents)}. Üblich sind etwa ${formatEuro(usual)}`,
    });
  }
  return found;
}

/** Tage, an denen eine feste Ausgabe ansteht. Die Erinnerung selbst nennt keine Einzelheiten. */
export function reminderDays(
  recurring: RecurringRule[],
  transactions: Transaction[],
  day: IsoDate,
  days: number,
): IsoDate[] {
  const upcoming = resolveOccurrences(recurring, transactions, day, addDays(day, days));
  return [
    ...new Set(
      upcoming
        .filter(({ rule, state, dueDate }) => rule.kind === 'expense' && state === 'planned' && dueDate > day)
        .map(({ dueDate }) => dueDate),
    ),
  ];
}
