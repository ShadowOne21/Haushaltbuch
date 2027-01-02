import type { Receipt } from '@/database/receipts-repository';
import type { CategoryKey } from '@/domain/categories';
import type { IsoDate } from '@/domain/date';
import type { Cents } from '@/domain/money';

export function inMonthOf(receipts: Receipt[], date: IsoDate): Receipt[] {
  return receipts.filter((receipt) => receipt.date.slice(0, 7) === date.slice(0, 7));
}

export function sum(receipts: Receipt[]): Cents {
  return receipts.reduce((total, { cents }) => total + cents, 0);
}

/** Summe je Kategorie, die größte zuerst. */
export function byCategory(receipts: Receipt[]): { category: CategoryKey; cents: Cents }[] {
  const totals = new Map<CategoryKey, Cents>();
  for (const { category, cents } of receipts) totals.set(category, (totals.get(category) ?? 0) + cents);
  return [...totals]
    .map(([category, cents]) => ({ category, cents }))
    .sort((a, b) => b.cents - a.cents);
}
