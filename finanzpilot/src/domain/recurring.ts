import { addDays, addMonths, daysBetween, monthOf, type IsoDate } from './date';
import type { Cents } from './money';
import { containsPattern, merchantKey } from './text';
import type { Transaction } from './transactions';

export const intervals = {
  weekly: { label: 'Wöchentlich', perYear: 52, months: 0, gap: [6, 8], minimum: 4, tolerance: 2 },
  monthly: { label: 'Monatlich', perYear: 12, months: 1, gap: [25, 36], minimum: 3, tolerance: 7 },
  quarterly: { label: 'Vierteljährlich', perYear: 4, months: 3, gap: [84, 98], minimum: 3, tolerance: 10 },
  half_yearly: { label: 'Halbjährlich', perYear: 2, months: 6, gap: [174, 191], minimum: 2, tolerance: 14 },
  yearly: { label: 'Jährlich', perYear: 1, months: 12, gap: [351, 380], minimum: 2, tolerance: 14 },
} as const;

export type Interval = keyof typeof intervals;
export const intervalKeys = Object.keys(intervals) as Interval[];

export type NewRecurringRule = {
  name: string;
  kind: 'expense' | 'income';
  cents: Cents;
  interval: Interval;
  /** Der erste Termin. Alle weiteren ergeben sich daraus. */
  startDate: IsoDate;
  endDate: IsoDate | null;
  /** Daran erkennt die App die Buchung, siehe containsPattern. */
  pattern: string;
  accountId: number | null;
  categoryId: string | null;
};

export type RecurringRule = NewRecurringRule & { id: number; skipped: IsoDate[] };

export type Occurrence = {
  rule: RecurringRule;
  dueDate: IsoDate;
  /** missing: Der Termin ist vorbei, aber es gibt noch keine passende Buchung. */
  state: 'booked' | 'planned' | 'missing' | 'skipped';
  transaction: Transaction | null;
};

/** Wochenenden und der nächste Kontoauszug brauchen etwas Zeit. */
const GRACE_DAYS = 3;

/** So weit darf ein Betrag abweichen und trotzdem dieselbe Zahlung sein. */
const MAX_AMOUNT_FACTOR = 2;

/** Alle Termine vom ersten bis einschließlich until. */
export function dueDates(
  rule: Pick<NewRecurringRule, 'startDate' | 'endDate' | 'interval'>,
  until: IsoDate): IsoDate[] {
  const end = rule.endDate && rule.endDate < until ? rule.endDate : until;
  const { months } = intervals[rule.interval];
  const dates: IsoDate[] = [];
  for (let index = 0; ; index++) {
    // Immer vom ersten Termin aus, sonst bliebe der 31. nach dem Februar auf dem 28.
    const date = months ? addMonths(rule.startDate, index * months) : addDays(rule.startDate, index * 7);
    if (date > end) return dates;
    dates.push(date);
  }
}

function similarAmount(a: Cents, b: Cents): boolean {
  return Math.max(a, b) <= Math.min(a, b) * MAX_AMOUNT_FACTOR;
}

/** Gehört die Buchung dem Namen und Betrag nach zu dieser Zahlung? */
export function matchesRule(
  rule: NewRecurringRule,
  { kind, cents, description }: Pick<Transaction, 'kind' | 'cents' | 'description'>,
): boolean {
  return kind === rule.kind && similarAmount(cents, rule.cents) && containsPattern(description, rule.pattern);
}

/**
 * Ordnet jedem Termin höchstens eine Buchung zu und jeder Buchung höchstens
 * einen Termin. Das Ergebnis wird nie gespeichert, sondern immer neu berechnet.
 */
export function resolveOccurrences(
  rules: RecurringRule[],
  transactions: Transaction[],
  today: IsoDate,
  until: IsoDate,
): Occurrence[] {
  const pairs: { key: string; transaction: Transaction; distance: number; difference: number }[] = [];
  const open: { rule: RecurringRule; dueDate: IsoDate; key: string }[] = [];
  for (const rule of rules) {
    const { tolerance } = intervals[rule.interval];
    const earliest = addDays(rule.startDate, -tolerance);
    const candidates = transactions.filter(
      (transaction) => transaction.date >= earliest && matchesRule(rule, transaction),
    );
    for (const dueDate of dueDates(rule, until)) {
      const key = `${rule.id}|${dueDate}`;
      open.push({ rule, dueDate, key });
      if (rule.skipped.includes(dueDate)) continue;
      for (const transaction of candidates) {
        const distance = daysBetween(transaction.date, dueDate);
        if (distance > tolerance) continue;
        pairs.push({ key, transaction, distance, difference: Math.abs(transaction.cents - rule.cents) });
      }
    }
  }

  // Zwei Verträge beim selben Anbieter unterscheiden sich am Betrag.
  pairs.sort((a, b) => a.difference - b.difference || a.distance - b.distance);
  const booked = new Map<string, Transaction>();
  const used = new Set<number>();
  for (const { key, transaction } of pairs) {
    if (booked.has(key) || used.has(transaction.id)) continue;
    booked.set(key, transaction);
    used.add(transaction.id);
  }

  return open
    .map(({ rule, dueDate, key }): Occurrence => {
      const transaction = booked.get(key) ?? null;
      const state = rule.skipped.includes(dueDate)
        ? 'skipped'
        : transaction && transaction.date <= today
          ? 'booked'
          : addDays(dueDate, GRACE_DAYS) < today && !transaction
            ? 'missing'
            : 'planned';
      return { rule, dueDate, state, transaction };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/** Der neue Betrag, wenn die letzte Buchung vom vereinbarten abweicht. */
export function priceChange(occurrences: Occurrence[]): { cents: Cents; date: IsoDate } | null {
  const last = occurrences.findLast(({ state }) => state === 'booked');
  if (!last?.transaction || last.transaction.cents === last.rule.cents) return null;
  return { cents: last.transaction.cents, date: last.transaction.date };
}

export function monthlyCents({ cents, interval }: Pick<NewRecurringRule, 'cents' | 'interval'>): Cents {
  return Math.round((cents * intervals[interval].perYear) / 12);
}

/** Was in diesem Monat noch kommt, auch wenn der Termin schon vorbei ist. */
export function openThisMonth(occurrences: Occurrence[], today: IsoDate): Occurrence[] {
  return occurrences.filter(
    ({ state, dueDate }) =>
      (state === 'planned' || state === 'missing') && monthOf(dueDate) === monthOf(today),
  );
}

/**
 * Sucht in den Buchungen nach gleichmäßigen Abständen bei ähnlichem Betrag.
 * Das ist nur ein Vorschlag, den der Mensch bestätigt.
 */
export function detectRecurring(input: {
  transactions: Transaction[];
  rules: NewRecurringRule[];
  ignored: { kind: 'expense' | 'income'; pattern: string }[];
  today: IsoDate;
}): NewRecurringRule[] {
  const { transactions, rules, ignored, today } = input;
  const groups = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const { kind, description, date } = transaction;
    if ((kind !== 'expense' && kind !== 'income') || date > today) continue;
    const pattern = merchantKey(description);
    if (!pattern || ignored.some((item) => item.kind === kind && item.pattern === pattern)) continue;
    if (rules.some((rule) => matchesRule(rule, transaction))) continue;
    const key = `${kind}|${pattern}`;
    const group = groups.get(key);
    if (group) group.push(transaction);
    else groups.set(key, [transaction]);
  }

  const found: NewRecurringRule[] = [];
  for (const group of groups.values()) {
    const items = group.sort((a, b) => b.date.localeCompare(a.date));
    // Ein Abo kann zwischen Einkäufen beim selben Händler liegen, dann hilft der gleiche Betrag.
    const sameAmount = [...new Set(items.map(({ cents }) => cents))].map((cents) =>
      items.filter((item) => item.cents === cents),
    );
    const match =
      findRhythm(items, today) ?? sameAmount.map((series) => findRhythm(series, today)).find(Boolean);
    if (match) found.push(match);
  }
  return found.sort((a, b) => monthlyCents(b) - monthlyCents(a));
}

/** items ist neueste zuerst sortiert. */
function findRhythm(items: Transaction[], today: IsoDate): NewRecurringRule | null {
  const [latest] = items;
  for (const interval of intervalKeys) {
    const { gap, minimum, tolerance } = intervals[interval];
    let count = 1;
    let sameAmounts = 0;
    while (count < items.length) {
      const newer = items[count - 1];
      const older = items[count];
      const days = daysBetween(newer.date, older.date);
      const change = Math.max(newer.cents, older.cents) / Math.min(newer.cents, older.cents);
      if (days < gap[0] || days > gap[1] || change > 1.35) break;
      if (change <= 1.05) sameAmounts++;
      count++;
    }
    // Ein Preis darf sich ändern. Schwankt er jedes Mal, sind es eher Einkäufe als ein Vertrag.
    if (latest.kind === 'expense' && sameAmounts * 2 < count - 1) continue;
    if (count < minimum || daysBetween(latest.date, today) > gap[1] + tolerance) continue;
    return {
      name: latest.description,
      kind: latest.kind === 'income' ? 'income' : 'expense',
      cents: latest.cents,
      interval,
      startDate: latest.date,
      endDate: null,
      pattern: merchantKey(latest.description),
      accountId: latest.accountId,
      categoryId: latest.categoryId,
    };
  }
  return null;
}
