import type { Category } from './categories';
import { balanceOf, expensesByCategory, totalsOf, type NewTransaction } from './transactions';

const booking = (change: Partial<NewTransaction>): NewTransaction => ({
  kind: 'expense',
  accountId: 1,
  toAccountId: null,
  cents: 1000,
  date: '2026-12-10',
  valueDate: null,
  description: 'Test',
  categoryId: null,
  note: null,
  source: 'manual',
  ...change,
});

const month = [
  booking({ kind: 'income', cents: 250_000 }),
  booking({ cents: 5000, categoryId: 'fuel' }),
  booking({ cents: 3000, categoryId: 'mobility' }),
  booking({ kind: 'refund', cents: 1000, categoryId: 'fuel' }),
  booking({ kind: 'transfer', toAccountId: 2, cents: 40_000 }),
  booking({ date: '2027-01-01', cents: 99_900 }),
];

it('rechnet Kontostände mit Umbuchungen und ohne geplante Buchungen', () => {
  expect(balanceOf({ id: 1, openingCents: 10_000 }, month, '2026-12-31')).toBe(213_000);
  expect(balanceOf({ id: 2, openingCents: 0 }, month, '2026-12-31')).toBe(40_000);
});

it('zählt Umbuchungen nie als Ausgabe und zieht Erstattungen ab', () => {
  expect(totalsOf(month.slice(0, 5))).toEqual({ income: 250_000, expenses: 7000 });
});

it('rechnet Unterkategorien zur Hauptkategorie', () => {
  const categories: Category[] = [
    { id: 'mobility', parentId: null, kind: 'expense', name: 'Mobilität', builtIn: true },
    { id: 'fuel', parentId: 'mobility', kind: 'expense', name: 'Benzin', builtIn: false },
  ];
  expect(expensesByCategory([...month.slice(0, 5), booking({ cents: 100 })], categories)).toEqual([
    { categoryId: 'mobility', cents: 7000 },
    { categoryId: null, cents: 100 },
  ]);
});
