import type { Account } from './accounts';
import { addMonths, monthOf, type IsoDate } from './date';
import type { Cents } from './money';
import { balanceOf, type Transaction } from './transactions';

export type NewGoal = {
  name: string;
  targetCents: Cents;
  /** Gilt nur ohne Konto. Sonst zählt der Kontostand. */
  savedCents: Cents;
  accountId: number | null;
  targetDate: IsoDate | null;
};
export type Goal = NewGoal & { id: number };

export function savedFor(
  goal: NewGoal,
  { accounts, transactions }: { accounts: Account[]; transactions: Transaction[] },
  day: IsoDate,
): Cents {
  const account = accounts.find(({ id }) => id === goal.accountId);
  return account ? Math.max(0, balanceOf(account, transactions, day)) : goal.savedCents;
}

export type GoalPlan = {
  missing: Cents;
  /** So viel müsste jeden Monat dazukommen, um den Zieltermin zu halten. */
  neededMonthly: Cents | null;
  /** Schätzung: In diesem Monat wäre das Ziel mit dem bisherigen Überschuss erreicht. */
  expectedMonth: string | null;
};

const MAX_MONTHS = 600;

/** monthlySurplus ist der durchschnittliche Überschuss, null ohne genug Daten. */
export function planGoal(goal: NewGoal, saved: Cents, day: IsoDate, monthlySurplus: Cents | null): GoalPlan {
  const missing = Math.max(0, goal.targetCents - saved);
  if (missing === 0) return { missing, neededMonthly: null, expectedMonth: null };
  const months = monthlySurplus && monthlySurplus > 0 ? Math.ceil(missing / monthlySurplus) : Infinity;
  return {
    missing,
    neededMonthly: goal.targetDate ? Math.ceil(missing / monthsUntil(day, goal.targetDate)) : null,
    expectedMonth: months <= MAX_MONTHS ? monthOf(addMonths(day, months)) : null,
  };
}

/** Mindestens einer, auch wenn der Termin schon vorbei ist. */
function monthsUntil(from: IsoDate, to: IsoDate): number {
  let months = 0;
  while (months < MAX_MONTHS && addMonths(from, months + 1) <= to) months++;
  return Math.max(1, months);
}
