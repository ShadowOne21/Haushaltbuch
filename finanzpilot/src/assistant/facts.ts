import type { Ledger } from '@/bookkeeping/use-ledger';
import { categoryLabel, UNKNOWN_CATEGORY } from '@/domain/categories';
import { formatDate, formatMonth, monthOf, shiftMonth, type IsoDate } from '@/domain/date';
import { formatEuro, type Cents } from '@/domain/money';
import { intervals, monthlyCents, type RecurringRule } from '@/domain/recurring';
import { balanceOf, expensesByCategory, inMonth, totalsOf, type Transaction } from '@/domain/transactions';

const MONTHS = 3;
const LARGEST = 5;

export type AssistantData = Ledger & { recurring: RecurringRule[] };

/** Abos, Miete und andere wiederkehrende Ausgaben, die noch laufen. Die teuerste zuerst. */
export function runningCosts(recurring: RecurringRule[], day: IsoDate) {
  return recurring
    .filter(({ kind, endDate }) => kind === 'expense' && (endDate === null || endDate >= day))
    .map((rule) => ({
      name: rule.name,
      cents: rule.cents,
      interval: intervals[rule.interval].label.toLowerCase(),
      perMonth: monthlyCents(rule),
    }))
    .sort((a, b) => b.perMonth - a.perMonth);
}

/** Archivierte Konten zählen wie in der Übersicht mit, solange noch Geld darauf ist. */
export function balancesOf(accounts: Ledger['accounts'], booked: Transaction[], day: IsoDate) {
  return accounts
    .map((account) => ({ ...account, cents: balanceOf(account, booked, day) }))
    .filter(({ archived, cents }) => !archived || cents !== 0);
}

/**
 * Fasst Konten und Buchungen als Text für das KI-Modell zusammen. Alle Summen und
 * Unterschiede sind schon ausgerechnet, weil kleine Modelle sich leicht verrechnen.
 * IBANs und Notizen bleiben draußen.
 */
export function describeLedger({ accounts, categories, transactions, recurring }: AssistantData, day: IsoDate): string {
  const booked = transactions.filter(({ date }) => date <= day);
  const balances = balancesOf(accounts, booked, day);
  const lines = [`Heute: ${formatDate(day)}`];

  lines.push(
    balances.length === 0
      ? 'Konten: noch keine angelegt'
      : `Kontostände: ${balances.map(({ name, cents }) => `${name} ${formatEuro(cents)}`).join(', ')}. ` +
          `Zusammen ${formatEuro(balances.reduce((sum, { cents }) => sum + cents, 0))}.`,
  );
  const costs = runningCosts(recurring, day);
  if (costs.length > 0) {
    lines.push(
      `Wiederkehrende Ausgaben: ${costs.map(({ name, cents, interval }) => `${name} ${formatEuro(cents)} ${interval}`).join(', ')}. ` +
        `Umgerechnet zusammen ${formatEuro(costs.reduce((sum, { perMonth }) => sum + perMonth, 0))} im Monat.`,
    );
  }
  if (booked.length === 0) return [...lines, 'Buchungen: noch keine'].join('\n');

  const current = monthOf(day);
  const categoryTotals = (month: string) =>
    expensesByCategory(inMonth(booked, month), categories).filter(({ cents }) => cents !== 0);

  for (let back = 0; back < MONTHS; back++) {
    const month = shiftMonth(current, -back);
    const items = inMonth(booked, month);
    const name = formatMonth(month) + (back === 0 ? ' (läuft noch)' : '');
    if (items.length === 0) {
      lines.push(`\n${name}: keine Buchungen`);
      continue;
    }
    const { income, expenses } = totalsOf(items);
    lines.push(
      `\n${name}: Einnahmen ${formatEuro(income)}, Ausgaben ${formatEuro(expenses)}, ` +
        `${income >= expenses ? 'Überschuss' : 'Fehlbetrag'} ${formatEuro(Math.abs(income - expenses))}`,
    );
    const totals = categoryTotals(month);
    if (totals.length > 0) {
      lines.push(
        `Ausgaben nach Kategorie: ${totals
          .map(({ categoryId, cents }) => `${categoryLabel(categories, categoryId)} ${formatEuro(cents)}`)
          .join(', ')}`,
      );
    }
    const largest = items
      .filter(({ kind }) => kind === 'expense')
      .sort((a, b) => b.cents - a.cents)
      .slice(0, LARGEST);
    if (largest.length > 0) {
      lines.push(
        `Größte einzelne Ausgaben: ${largest
          .map(({ description, date, cents }) => `${description} am ${formatDate(date)} ${formatEuro(cents)}`)
          .join(', ')}`,
      );
    }
  }

  const last = shiftMonth(current, -1);
  const before = shiftMonth(current, -2);
  if (inMonth(booked, last).length > 0 && inMonth(booked, before).length > 0) {
    const earlier = new Map(categoryTotals(before).map(({ categoryId, cents }) => [categoryId, cents]));
    const later = new Map(categoryTotals(last).map(({ categoryId, cents }) => [categoryId, cents]));
    const changes = [...new Set([...later.keys(), ...earlier.keys()])]
      .map((id) => ({ id, change: (later.get(id) ?? 0) - (earlier.get(id) ?? 0) }))
      .filter(({ change }) => change !== 0)
      .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
    const total =
      totalsOf(inMonth(booked, last)).expenses - totalsOf(inMonth(booked, before)).expenses;
    lines.push(
      `\n${formatMonth(last)} gegenüber ${formatMonth(before)}: Ausgaben insgesamt ${difference(total)}` +
        changes.map(({ id, change }) => `, ${categoryLabel(categories, id)} ${difference(change)}`).join(''),
    );
  }
  if (booked.some(({ kind, categoryId }) => kind !== 'transfer' && categoryId === null)) {
    lines.push(`"${UNKNOWN_CATEGORY}" heißt: Diese Buchungen sind noch nicht eingeordnet.`);
  }
  return lines.join('\n');
}

function difference(cents: Cents): string {
  if (cents === 0) return 'gleich hoch';
  return `${formatEuro(Math.abs(cents))} ${cents > 0 ? 'mehr' : 'weniger'}`;
}
