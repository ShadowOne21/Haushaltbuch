import type { Account } from './accounts';
import type { Category } from './categories';
import type { Cents } from './money';
import { expensesByCategory, inMonth, totalsOf, type NewTransaction, type Transaction } from './transactions';

/** period ist ein Monat "JJJJ-MM" oder ein Jahr "JJJJ". */
export function inPeriod(transactions: Transaction[], period: string): Transaction[] {
  return transactions.filter(({ date }) => date.startsWith(period));
}

export function monthsOfYear(transactions: Transaction[], year: string) {
  return Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, '0')}`;
    return { month, ...totalsOf(inMonth(transactions, month)) };
  });
}

/** Was netto auf Spar- und Tagesgeldkonten umgebucht wurde. */
export function movedToSavings(transactions: NewTransaction[], accounts: Account[]): Cents {
  const savings = new Set(
    accounts.filter(({ kind }) => kind === 'savings' || kind === 'call_money').map(({ id }) => id),
  );
  return transactions.reduce((sum, { kind, accountId, toAccountId, cents }) => {
    if (kind !== 'transfer' || accountId === null || toAccountId === null) return sum;
    return sum + (savings.has(toAccountId) ? cents : 0) - (savings.has(accountId) ? cents : 0);
  }, 0);
}

export type CategoryTotal = { categoryId: string | null; cents: Cents; previous: Cents };

/** Ausgaben je Hauptkategorie, daneben dieselbe Kategorie im Zeitraum davor. */
export function compareCategories(
  current: NewTransaction[],
  previous: NewTransaction[],
  categories: Category[],
): CategoryTotal[] {
  const before = new Map(expensesByCategory(previous, categories).map(({ categoryId, cents }) => [categoryId, cents]));
  const totals = expensesByCategory(current, categories).map(({ categoryId, cents }) => {
    const earlier = before.get(categoryId) ?? 0;
    before.delete(categoryId);
    return { categoryId, cents, previous: earlier };
  });
  return [...totals, ...[...before].map(([categoryId, cents]) => ({ categoryId, cents: 0, previous: cents }))];
}

/** Einnahmen je Kategorie, die größte zuerst. */
export function incomeByCategory(transactions: NewTransaction[]): { categoryId: string | null; cents: Cents }[] {
  const totals = new Map<string | null, Cents>();
  for (const { kind, categoryId, cents } of transactions) {
    if (kind === 'income') totals.set(categoryId, (totals.get(categoryId) ?? 0) + cents);
  }
  return [...totals].map(([categoryId, cents]) => ({ categoryId, cents })).sort((a, b) => b.cents - a.cents);
}
