import type { Account } from './accounts';
import { compareCategories, monthsOfYear, movedToSavings } from './analytics';
import { budgetStatus } from './budgets';
import type { Category } from './categories';
import { addDays } from './date';
import { averageSurplus, completeMonths, forecastMonth, unusualExpenses } from './forecast';
import { planGoal, savedFor } from './goals';
import { findActivity, reminderDays } from './activity';
import { resolveOccurrences, type RecurringRule } from './recurring';
import { availableSurplus, checkTransfer, proposeTransfers, type SavingsRule, type TransferIntent } from './savings';
import type { Transaction } from './transactions';

const DAY = '2027-01-15';
let nextId = 1;
const booking = (values: Partial<Transaction>): Transaction => ({
  id: nextId++,
  kind: 'expense',
  accountId: 1,
  toAccountId: null,
  cents: 1000,
  date: '2027-01-10',
  valueDate: null,
  description: 'Test',
  categoryId: 'groceries',
  note: null,
  source: 'manual',
  ...values,
});
const account = (values: Partial<Account>): Account => ({
  id: 1,
  name: 'Giro',
  kind: 'checking',
  openingCents: 200_000,
  balanceDate: '2026-01-01',
  iban: null,
  bankName: null,
  archived: false,
  ...values,
});
const giro = account({});
const tagesgeld = account({ id: 2, name: 'Tagesgeld', kind: 'call_money', openingCents: 50_000 });
const categories: Category[] = [
  { id: 'groceries', parentId: null, kind: 'expense', name: 'Lebensmittel', builtIn: true },
  { id: 'baker', parentId: 'groceries', kind: 'expense', name: 'Bäcker', builtIn: false },
  { id: 'housing', parentId: null, kind: 'expense', name: 'Wohnen', builtIn: true },
  { id: 'salary', parentId: null, kind: 'income', name: 'Gehalt', builtIn: true },
];
const rent: RecurringRule = {
  id: 1,
  name: 'Miete',
  kind: 'expense',
  cents: 75_000,
  interval: 'monthly',
  startDate: '2026-12-20',
  endDate: null,
  pattern: 'miete',
  accountId: null,
  categoryId: 'housing',
  skipped: [],
};

describe('Budgets', () => {
  const status = (items: Transaction[], cents = 10_000, period: 'monthly' | 'yearly' = 'monthly') =>
    budgetStatus([{ categoryId: 'groceries', period, cents }], { transactions: items, categories }, DAY)[0];

  it('zählt Unterkategorien mit und zieht Erstattungen ab', () => {
    const items = [
      booking({ cents: 6000 }),
      booking({ cents: 3000, categoryId: 'baker' }),
      booking({ cents: 1000, kind: 'refund' }),
      booking({ cents: 9000, categoryId: 'housing' }),
      booking({ cents: 5000, date: '2026-12-31' }),
      booking({ cents: 5000, date: '2027-01-20' }),
    ];
    expect(status(items)).toMatchObject({ spent: 8000, state: 'near' });
    expect(status(items, 10_001)).toMatchObject({ state: 'ok' });
    expect(status(items, 7999)).toMatchObject({ state: 'over' });
    expect(status(items, 8000)).toMatchObject({ state: 'near' });
  });

  it('rechnet ein Jahresbudget über das ganze Jahr', () => {
    expect(status([booking({ date: '2027-01-01' }), booking({ date: '2026-12-31' })], 5000, 'yearly').spent).toBe(1000);
  });
});

describe('Sparziele', () => {
  const goal = { name: 'Urlaub', targetCents: 100_000, savedCents: 40_000, accountId: null, targetDate: '2027-07-15' };

  it('nennt die nötige Rate und den geschätzten Monat', () => {
    expect(planGoal(goal, 40_000, DAY, 20_000)).toEqual({
      missing: 60_000,
      neededMonthly: 10_000,
      expectedMonth: '2027-04',
    });
    expect(planGoal(goal, 40_000, DAY, -5)).toMatchObject({ expectedMonth: null });
    expect(planGoal(goal, 100_000, DAY, 1)).toEqual({ missing: 0, neededMonthly: null, expectedMonth: null });
  });

  it('nimmt bei einem Konto dessen Stand, aber nie weniger als null', () => {
    const ledger = { accounts: [tagesgeld], transactions: [] as Transaction[] };
    expect(savedFor({ ...goal, accountId: 2 }, ledger, DAY)).toBe(50_000);
    expect(savedFor(goal, ledger, DAY)).toBe(40_000);
    const empty = { accounts: [account({ id: 2, openingCents: -100 })], transactions: [] };
    expect(savedFor({ ...goal, accountId: 2 }, empty, DAY)).toBe(0);
  });
});

describe('Prognose', () => {
  it('nutzt nur vollständige Monate', () => {
    expect(completeMonths([booking({ date: '2026-11-20' })], DAY)).toEqual(['2026-12']);
    expect(completeMonths([booking({ date: '2026-11-02' })], DAY)).toEqual(['2026-12', '2026-11']);
    expect(completeMonths([booking({})], DAY)).toEqual([]);
    expect(averageSurplus([booking({})], DAY)).toBeNull();
  });

  it('zählt feste Zahlungen einmal und rechnet den Alltag hoch', () => {
    const items = [
      booking({ date: '2026-12-01', cents: 31_000 }),
      booking({ date: '2026-12-20', cents: 75_000, description: 'Miete' }),
      booking({ date: '2027-01-05', cents: 5000 }),
      booking({ date: '2027-01-28', cents: 2000, description: 'Zahnarzt' }),
      booking({ date: '2027-01-03', cents: 250_000, kind: 'income', categoryId: 'salary' }),
      booking({ date: '2027-01-04', cents: 99_000, kind: 'transfer', toAccountId: 2, categoryId: null }),
    ];
    const forecast = forecastMonth({ accounts: [giro, tagesgeld], transactions: items, recurring: [rent] }, DAY);
    // 31 € am Tag 310,00 / 31 Tage, 16 Tage übrig
    expect(forecast).toMatchObject({
      openExpenses: 77_000,
      everydayExpenses: 16_000,
      expenses: 98_000,
      income: 250_000,
      surplus: 152_000,
      hasHistory: true,
    });
    expect(forecast.endBalance).toBe(200_000 - 31_000 - 75_000 - 5000 + 250_000 - 99_000 - 77_000 - 16_000);
  });

  it('zählt eine schon eingetragene künftige Zahlung nicht doppelt', () => {
    const items = [booking({ date: '2027-01-20', cents: 76_000, description: 'Miete' })];
    expect(forecastMonth({ accounts: [giro], transactions: items, recurring: [rent] }, DAY).openExpenses).toBe(76_000);
  });

  it('findet ungewöhnlich hohe Ausgaben, aber nicht bei wenig Daten', () => {
    const usual = Array.from({ length: 6 }, (_, index) => booking({ date: addDays(DAY, -index * 9), cents: 3000 }));
    const high = booking({ cents: 25_000 });
    expect(unusualExpenses([...usual, high], [], DAY)).toEqual([{ transaction: high, usual: 3000 }]);
    expect(unusualExpenses([usual[0], high], [], DAY)).toEqual([]);
  });
});

describe('Auswertung', () => {
  it('vergleicht Kategorien auch, wenn eine weggefallen ist', () => {
    const now = [booking({ cents: 500 }), booking({ cents: 300, categoryId: 'baker' })];
    const before = [booking({ cents: 100 }), booking({ cents: 900, categoryId: 'housing' })];
    expect(compareCategories(now, before, categories)).toEqual([
      { categoryId: 'groceries', cents: 800, previous: 100 },
      { categoryId: 'housing', cents: 0, previous: 900 },
    ]);
  });

  it('zeigt zwölf Monate und was auf Sparkonten ging', () => {
    const months = monthsOfYear([booking({})], '2027');
    expect(months).toHaveLength(12);
    expect(months[0]).toEqual({ month: '2027-01', income: 0, expenses: 1000 });
    const transfer = (from: number, to: number, cents: number) =>
      booking({ kind: 'transfer', accountId: from, toAccountId: to, cents, categoryId: null });
    expect(movedToSavings([transfer(1, 2, 500), transfer(2, 1, 200), booking({})], [giro, tagesgeld])).toBe(300);
  });
});

describe('Neuigkeiten', () => {
  const input = { accounts: [giro], categories, recurring: [rent], goals: [], budgets: [] };

  it('meldet fehlende Zahlungen und Preisänderungen mit eindeutigem Schlüssel', () => {
    const missing = findActivity({ ...input, transactions: [] }, '2026-12-30');
    expect(missing.map(({ kind }) => kind)).toEqual(['payment']);
    const paid = [booking({ date: '2026-12-20', cents: 80_000, description: 'Miete' })];
    const changed = findActivity({ ...input, transactions: paid }, '2026-12-30');
    expect(changed).toEqual([{ key: 'price|1|80000', kind: 'price', text: expect.stringContaining('800,00') }]);
    expect(findActivity({ ...input, transactions: paid }, '2026-12-30')).toEqual(changed);
  });

  it('plant Erinnerungen nur für künftige Ausgaben', () => {
    expect(reminderDays([rent, { ...rent, id: 2, kind: 'income' }], [], DAY, 40)).toEqual(['2027-01-20', '2027-02-20']);
  });
});

describe('Sparautomatik', () => {
  const rule = (values: Partial<SavingsRule>): SavingsRule => ({
    id: 1,
    kind: 'fixed',
    sourceAccountId: 1,
    targetAccountId: 2,
    cents: 15_000,
    percent: null,
    interval: 'monthly',
    startDate: '2026-10-10',
    reserveCents: 50_000,
    active: true,
    ...values,
  });
  const input = { accounts: [giro, tagesgeld], categories, transactions: [] as Transaction[], recurring: [], intents: [] };
  const intent = (values: Partial<TransferIntent>): TransferIntent => ({
    id: 1,
    ruleId: 1,
    occasion: '2027-01-10',
    sourceAccountId: 1,
    targetAccountId: 2,
    cents: 15_000,
    reserveCents: 50_000,
    createdOn: DAY,
    status: 'draft',
    transactionId: null,
    ...values,
  });

  it('macht ausgeschaltet nichts und je Termin nur einen Entwurf', () => {
    expect(proposeTransfers({ ...input, rules: [rule({ active: false })] }, DAY)).toEqual([]);
    expect(proposeTransfers({ ...input, rules: [rule({})] }, DAY)).toEqual([
      expect.objectContaining({ occasion: '2027-01-10', cents: 15_000 }),
    ]);
    for (const status of ['draft', 'done', 'cancelled'] as const) {
      expect(proposeTransfers({ ...input, rules: [rule({})], intents: [intent({ status })] }, DAY)).toEqual([]);
    }
    expect(proposeTransfers({ ...input, rules: [rule({ startDate: '2027-02-01' })] }, DAY)).toEqual([]);
  });

  it('rechnet den Überschuss vorsichtig', () => {
    const transactions = [
      booking({ cents: 10_000, pending: true }),
      booking({ cents: 4000, date: '2027-01-25', description: 'Geplant' }),
      booking({ cents: 300_000, kind: 'income', date: '2027-01-28' }),
    ];
    const ledger = { ...input, transactions, recurring: [rent] };
    expect(availableSurplus(ledger, 1, 50_000, DAY)).toBe(200_000 - 10_000 - 4000 - 75_000 - 50_000);
    const half = rule({ kind: 'surplus', cents: null, percent: 50 });
    expect(proposeTransfers({ ...ledger, rules: [half] }, DAY)[0].cents).toBe(30_500);
    expect(proposeTransfers({ ...ledger, rules: [{ ...half, reserveCents: 200_000 }] }, DAY)).toEqual([]);
  });

  it('legt nach dem Gehalt den Anteil zurück, einmal je Eingang', () => {
    const salary = booking({ kind: 'income', categoryId: 'salary', cents: 240_055, date: '2027-01-14' });
    const rules = [rule({ kind: 'salary', cents: null, percent: 10 })];
    const ledger = { ...input, rules, transactions: [salary, booking({ kind: 'income', categoryId: null })] };
    const [draft, ...others] = proposeTransfers(ledger, DAY);
    expect(others).toEqual([]);
    expect(draft).toMatchObject({ cents: 24_005, occasion: `salary:${salary.id}` });
    expect(proposeTransfers({ ...ledger, intents: [intent({ occasion: draft.occasion })] }, DAY)).toEqual([]);
  });

  it('prüft Kontostand, Reserve und doppelte Überweisung', () => {
    const failed = (item: TransferIntent, ledger = { ...input, intents: [item] }) =>
      checkTransfer(item, ledger, DAY)
        .filter(({ ok }) => !ok)
        .map(({ label }) => label);
    expect(failed(intent({}))).toEqual([]);
    expect(failed(intent({ cents: 160_000 }))).toEqual(['Mindestbestand']);
    expect(failed(intent({ cents: 210_000 }))).toEqual(['Kontostand', 'Mindestbestand']);
    expect(failed(intent({ status: 'done' }))).toEqual(['Status']);
    const twin = booking({ kind: 'transfer', toAccountId: 2, cents: 15_000, date: DAY, categoryId: null });
    expect(failed(intent({}), { ...input, transactions: [twin], intents: [intent({})] })).toEqual(['Status']);
    const other = intent({ id: 2, status: 'confirmed', cents: 140_000 });
    expect(failed(intent({}), { ...input, intents: [intent({}), other] })).toEqual(['Mindestbestand']);
  });
});

it('bleibt mit 20.000 Buchungen schnell', () => {
  const many = Array.from({ length: 20_000 }, (_, index) =>
    booking({ date: addDays(DAY, -Math.floor(index / 15)), description: `Laden ${index % 300}`, cents: 500 + (index % 900) }),
  );
  const rules = Array.from({ length: 30 }, (_, index) => ({ ...rent, id: index + 1, pattern: `laden ${index}` }));
  const started = performance.now();
  forecastMonth({ accounts: [giro], transactions: many, recurring: rules }, DAY);
  budgetStatus([{ categoryId: 'groceries', period: 'yearly', cents: 1 }], { transactions: many, categories }, DAY);
  resolveOccurrences(rules, many, DAY, addDays(DAY, 31));
  unusualExpenses(many, rules, DAY);
  console.info(`20.000 Buchungen: ${Math.round(performance.now() - started)} ms`);
  expect(performance.now() - started).toBeLessThan(4000);
});
