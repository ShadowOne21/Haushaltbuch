import type { Account, AccountKind } from './accounts';
import { addDays, daysBetween, endOfMonth, monthOf, shiftMonth, type IsoDate } from './date';
import type { Cents } from './money';
import { matchesRule, openThisMonth, resolveOccurrences, type RecurringRule } from './recurring';
import { balanceOf, inMonth, totalsOf, type Transaction } from './transactions';

type ForecastInput = {
  accounts: Account[];
  transactions: Transaction[];
  recurring: RecurringRule[];
};

const HISTORY_MONTHS = 3;
/** Beginnen die Buchungen später im Monat, ist er unvollständig und verfälscht den Durchschnitt. */
const COMPLETE_MONTH_START_DAY = 5;

const spendableKinds: AccountKind[] = ['checking', 'cash', 'credit_card'];

/** Bis zu drei abgeschlossene Monate mit vollständigen Daten, neuester zuerst. */
export function completeMonths(transactions: Transaction[], day: IsoDate): string[] {
  const first = transactions.reduce<IsoDate>((earliest, { date }) => (date < earliest ? date : earliest), day);
  const firstMonth = Number(first.slice(8)) <= COMPLETE_MONTH_START_DAY ? monthOf(first) : shiftMonth(monthOf(first), 1);
  return Array.from({ length: HISTORY_MONTHS }, (_, index) => shiftMonth(monthOf(day), -index - 1)).filter(
    (month) => month >= firstMonth,
  );
}

function average(values: Cents[]): Cents {
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

/** Durchschnittlich übrig gebliebenes Geld je Monat, null ohne abgeschlossenen Monat. */
export function averageSurplus(transactions: Transaction[], day: IsoDate): Cents | null {
  const months = completeMonths(transactions, day);
  if (months.length === 0) return null;
  return average(
    months.map((month) => {
      const { income, expenses } = totalsOf(inMonth(transactions, month));
      return income - expenses;
    }),
  );
}

export type MonthForecast = {
  /** Gebucht plus erwartet, für den ganzen Monat. */
  income: Cents;
  expenses: Cents;
  surplus: Cents;
  /** Geschätzter Stand der Konten zum Ausgeben am Monatsende. */
  endBalance: Cents;
  /** Feste Zahlungen und geplante Buchungen, die noch kommen. */
  openExpenses: Cents;
  openIncome: Cents;
  /** Alltagsausgaben bis zum Monatsende, geschätzt aus den letzten Monaten. */
  everydayExpenses: Cents;
  /** Ohne abgeschlossenen Monat fehlen die Alltagsausgaben in der Schätzung. */
  hasHistory: boolean;
};

/** Eine Schätzung, kein Kontostand. */
export function forecastMonth({ accounts, transactions, recurring }: ForecastInput, day: IsoDate): MonthForecast {
  const month = monthOf(day);
  const lastDay = endOfMonth(month);
  const booked = totalsOf(inMonth(transactions, month).filter(({ date }) => date <= day));

  let openExpenses = 0;
  let openIncome = 0;
  const planned = openThisMonth(resolveOccurrences(recurring, transactions, day, lastDay), day);
  const counted = new Set<number>();
  for (const { rule, transaction } of planned) {
    if (transaction) counted.add(transaction.id);
    const cents = transaction?.cents ?? rule.cents;
    if (rule.kind === 'expense') openExpenses += cents;
    else openIncome += cents;
  }
  const future = totalsOf(
    inMonth(transactions, month).filter(({ id, date }) => date > day && !counted.has(id)),
  );
  openExpenses += future.expenses;
  openIncome += future.income;

  const months = completeMonths(transactions, day);
  let everydayExpenses = 0;
  if (months.length > 0) {
    const everyday = average(
      months.map(
        (item) =>
          totalsOf(
            inMonth(transactions, item).filter((entry) => !recurring.some((rule) => matchesRule(rule, entry))),
          ).expenses,
      ),
    );
    const daysInMonth = Number(lastDay.slice(8));
    everydayExpenses = Math.max(0, Math.round((everyday * daysBetween(lastDay, day)) / daysInMonth));
  }

  const income = booked.income + openIncome;
  const expenses = booked.expenses + openExpenses + everydayExpenses;
  const spendable = accounts
    .filter(({ kind, archived }) => !archived && spendableKinds.includes(kind))
    .reduce((sum, account) => sum + balanceOf(account, transactions, day), 0);
  return {
    income,
    expenses,
    surplus: income - expenses,
    endBalance: spendable + openIncome - openExpenses - everydayExpenses,
    openExpenses,
    openIncome,
    everydayExpenses,
    hasHistory: months.length > 0,
  };
}

const UNUSUAL_FACTOR = 3;
const UNUSUAL_MINIMUM: Cents = 5000;
const UNUSUAL_HISTORY = 5;
const UNUSUAL_HISTORY_DAYS = 180;
const UNUSUAL_DAYS = 31;

/** Ausgaben der letzten Wochen, die weit über dem Üblichen ihrer Kategorie liegen. */
export function unusualExpenses(
  transactions: Transaction[],
  recurring: RecurringRule[],
  day: IsoDate,
): { transaction: Transaction; usual: Cents }[] {
  const byCategory = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const { kind, categoryId, date } = transaction;
    if (kind !== 'expense' || !categoryId || date > day || date < addDays(day, -UNUSUAL_HISTORY_DAYS)) continue;
    if (recurring.some((rule) => matchesRule(rule, transaction))) continue;
    const group = byCategory.get(categoryId);
    if (group) group.push(transaction);
    else byCategory.set(categoryId, [transaction]);
  }
  return [...byCategory.values()].flatMap((group) => {
    if (group.length <= UNUSUAL_HISTORY) return [];
    const sorted = group.map(({ cents }) => cents).sort((a, b) => a - b);
    const usual = sorted[Math.floor(sorted.length / 2)];
    return group
      .filter(
        ({ cents, date }) =>
          date >= addDays(day, -UNUSUAL_DAYS) && cents >= UNUSUAL_MINIMUM && cents >= usual * UNUSUAL_FACTOR,
      )
      .map((transaction) => ({ transaction, usual }));
  });
}
