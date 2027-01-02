import type { Category } from './categories';
import { createCategorizer, findAssignable } from './categorize';
import { addMonths } from './date';
import {
  detectRecurring,
  dueDates,
  monthlyCents,
  openThisMonth,
  priceChange,
  resolveOccurrences,
  type RecurringRule,
} from './recurring';
import { containsPattern, merchantKey } from './text';
import type { Transaction } from './transactions';

let nextId = 1;
const booking = (change: Partial<Transaction>): Transaction => ({
  id: nextId++,
  kind: 'expense',
  accountId: 1,
  toAccountId: null,
  cents: 1299,
  date: '2026-12-05',
  valueDate: null,
  description: 'Netflix',
  categoryId: null,
  note: null,
  source: 'csv',
  ...change,
});
const category = (id: string, kind: Category['kind'] = 'expense'): Category => ({
  id, parentId: null, kind, name: id, builtIn: true,
});
const categories = ['groceries', 'shopping', 'subscriptions', 'housing', 'leisure']
  .map((id) => category(id))
  .concat(category('salary', 'income'));
const newestFirst = (items: Transaction[]) => items.sort((a, b) => b.date.localeCompare(a.date));

describe('Namen vergleichen', () => {
  it('lässt weg, was sich von Buchung zu Buchung ändert', () => {
    expect(merchantKey('REWE Markt GmbH 4711')).toBe('rewe markt');
    expect(merchantKey('PAYPAL *Bäckerei Süß')).toBe('baeckerei suess');
    expect(merchantKey('12345')).toBe('12345');
  });

  it('findet nur ganze Wörter, auch mit Nummern dazwischen', () => {
    expect(containsPattern('ARAL Station 12', 'aral')).toBe(true);
    expect(containsPattern('Admiral Direkt', 'aral')).toBe(false);
    expect(containsPattern('Kiosk 0815 Eck', 'kiosk eck')).toBe(true);
  });
});

describe('Kategorien vorschlagen', () => {
  const create = (rules: { pattern: string; categoryId: string }[] = [], transactions: Transaction[] = []) =>
    createCategorizer({ categories, transactions, rules: rules.map((rule, id) => ({ id, ...rule })) });

  it('stellt eigene Regeln vor Gelerntes und Gelerntes vor Bekanntes', () => {
    const learned = [booking({ description: 'REWE 12', categoryId: 'shopping' })];
    expect(create()('expense', 'REWE 99')).toEqual({ categoryId: 'groceries', source: 'known' });
    expect(create([], learned)('expense', 'REWE 99')).toEqual({ categoryId: 'shopping', source: 'learned' });
    expect(create([{ pattern: 'rewe', categoryId: 'leisure' }], learned)('expense', 'REWE 99')).toEqual({
      categoryId: 'leisure',
      source: 'rule',
    });
  });

  it('nimmt die genauere Regel und mischt Einnahmen nicht mit Ausgaben', () => {
    const suggest = create([
      { pattern: 'amazon', categoryId: 'shopping' },
      { pattern: 'amazon prime', categoryId: 'subscriptions' },
    ]);
    expect(suggest('expense', 'Amazon Prime')?.categoryId).toBe('subscriptions');
    expect(suggest('income', 'Amazon Prime')).toBeNull();
    expect(suggest('income', 'Firma', 'Gehalt 12/26')?.categoryId).toBe('salary');
  });

  it('rät nicht und überschreibt keine Entscheidung', () => {
    const list = [booking({ description: 'Unbekannt' }), booking({}), booking({ categoryId: 'leisure' })];
    expect(findAssignable(list, create())).toEqual([{ id: list[1].id, categoryId: 'subscriptions' }]);
  });
});

const rule = (change: Partial<RecurringRule> = {}): RecurringRule => ({
  id: 1,
  name: 'Netflix',
  kind: 'expense',
  cents: 1299,
  interval: 'monthly',
  startDate: '2026-10-05',
  endDate: null,
  pattern: 'netflix',
  accountId: null,
  categoryId: null,
  skipped: [],
  ...change,
});

describe('Termine', () => {
  it('bleibt am Monatsende und beachtet das Enddatum', () => {
    expect(addMonths('2027-12-31', 2)).toBe('2028-02-29');
    expect(dueDates(rule({ startDate: '2027-01-31' }), '2027-04-30')).toEqual([
      '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30',
    ]);
    expect(dueDates(rule({ interval: 'weekly', endDate: '2026-10-15' }), '2027-01-01')).toHaveLength(2);
    expect(monthlyCents({ cents: 12_000, interval: 'yearly' })).toBe(1000);
  });

  it('erkennt gebuchte, fehlende, ausgefallene und geplante Zahlungen', () => {
    const list = [booking({ date: '2026-10-07' }), booking({ date: '2026-10-08', description: 'REWE' })];
    const result = resolveOccurrences([rule({ skipped: ['2026-11-05'] })], list, '2026-12-10', '2027-01-10');
    expect(result.map(({ dueDate, state }) => [dueDate, state])).toEqual([
      ['2026-10-05', 'booked'],
      ['2026-11-05', 'skipped'],
      ['2026-12-05', 'missing'],
      ['2027-01-05', 'planned'],
    ]);
    expect(openThisMonth(result, '2026-12-10').map(({ dueDate }) => dueDate)).toEqual(['2026-12-05']);
  });

  it('unterscheidet zwei Verträge am Betrag und nutzt jede Buchung einmal', () => {
    const cheap = booking({ date: '2026-12-05', cents: 1000 });
    const expensive = booking({ date: '2026-12-06', cents: 1500 });
    const start = { startDate: '2026-12-05' };
    const result = resolveOccurrences(
      [rule({ id: 1, cents: 1500, ...start }), rule({ id: 2, cents: 1000, ...start })],
      [cheap, expensive],
      '2026-12-10',
      '2026-12-10',
    );
    expect(Object.fromEntries(result.map((item) => [item.rule.id, item.transaction?.id]))).toEqual({
      1: expensive.id,
      2: cheap.id,
    });
  });

  it('meldet eine Preisänderung', () => {
    const list = [booking({ date: '2026-10-05' }), booking({ date: '2026-11-05', cents: 1599 })];
    const result = resolveOccurrences([rule()], list, '2026-11-20', '2026-12-31');
    expect(priceChange(result)).toEqual({ cents: 1599, date: '2026-11-05' });
    expect(priceChange(result.slice(0, 1))).toBeNull();
  });
});

describe('Wiederkehrendes erkennen', () => {
  const detect = (transactions: Transaction[], change: Partial<Parameters<typeof detectRecurring>[0]> = {}) =>
    detectRecurring({ transactions: newestFirst(transactions), rules: [], ignored: [], today: '2026-12-20', ...change });
  const series = (dates: string[], change: Partial<Transaction> = {}) =>
    dates.map((date) => booking({ date, ...change }));
  const monthly = ['2026-10-05', '2026-11-06', '2026-12-05'];

  it('erkennt ein Abo trotz Preiserhöhung, aber nicht ein zweites Mal', () => {
    const list = [...series(monthly.slice(0, 2)), booking({ cents: 1599, date: '2026-12-05' })];
    const [found] = detect(list);
    expect(found).toMatchObject({ name: 'Netflix', cents: 1599, interval: 'monthly', startDate: '2026-12-05' });
    expect(detect(list, { rules: [found] })).toEqual([]);
    expect(detect(list, { ignored: [{ kind: 'expense', pattern: 'netflix' }] })).toEqual([]);
  });

  it('findet ein Abo zwischen Einkäufen beim selben Händler', () => {
    const shopping = [booking({ date: '2026-11-20', cents: 5400 }), booking({ date: '2026-12-01', cents: 2300 })];
    const list = [...series(monthly, { cents: 899 }), ...shopping].map((item) => ({ ...item, description: 'Amazon' }));
    expect(detect(list)).toMatchObject([{ cents: 899, interval: 'monthly' }]);
  });

  it('erkennt Gehalt und jährliche Beiträge', () => {
    const list = [
      ...series(['2026-09-30', '2026-10-30', '2026-11-30'], { kind: 'income', description: 'Firma', cents: 250_000 }),
      ...series(['2025-03-01', '2026-03-02'], { description: 'Allianz', cents: 30_000 }),
    ];
    expect(detect(list)).toMatchObject([
      { name: 'Firma', kind: 'income', interval: 'monthly' },
      { name: 'Allianz', kind: 'expense', interval: 'yearly' },
    ]);
  });

  it('schlägt nichts Unregelmäßiges, Gekündigtes oder Seltenes vor', () => {
    expect(detect(series(['2026-10-01', '2026-10-20', '2026-12-05'], { description: 'REWE' }))).toEqual([]);
    const varying = monthly.map((date, index) => booking({ date, description: 'REWE', cents: 4000 + index * 900 }));
    expect(detect(varying)).toEqual([]);
    expect(detect(series(['2026-05-05', '2026-06-05', '2026-07-05']))).toEqual([]);
    expect(detect(series(monthly.slice(1)))).toEqual([]);
  });
});
