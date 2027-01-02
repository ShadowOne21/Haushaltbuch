import { isValidIban, type Account } from './accounts';
import type { Category } from './categories';
import { addDays, endOfMonth, formatDate, monthOf, type IsoDate } from './date';
import { formatEuro, type Cents } from './money';
import { dueDates, resolveOccurrences, type Interval, type RecurringRule } from './recurring';
import { balanceOf, type Transaction } from './transactions';

export const savingsKinds = {
  fixed: 'Fester Betrag',
  surplus: 'Teil vom Überschuss',
  salary: 'Nach Gehaltseingang',
} as const;
export type SavingsKind = keyof typeof savingsKinds;
export const savingsKindKeys = Object.keys(savingsKinds) as SavingsKind[];

export type NewSavingsRule = {
  kind: SavingsKind;
  sourceAccountId: number;
  targetAccountId: number;
  /** Nur beim festen Betrag. */
  cents: Cents | null;
  /** Anteil in ganzen Prozent, bei Überschuss und Gehalt. */
  percent: number | null;
  /** Beim Gehalt ohne Bedeutung, dort zählt der Eingang. */
  interval: Interval;
  startDate: IsoDate;
  /** So viel bleibt mindestens auf dem Quellkonto. */
  reserveCents: Cents;
  active: boolean;
};
export type SavingsRule = NewSavingsRule & { id: number };

export type TransferStatus = 'draft' | 'confirmed' | 'done' | 'cancelled';

/** Ein Zahlungsentwurf. Die Überweisung selbst führt immer der Mensch bei seiner Bank aus. */
export type NewTransferIntent = {
  ruleId: number | null;
  /** Termin oder Gehaltsbuchung. Je Regel und Anlass entsteht nur ein Entwurf. */
  occasion: string;
  sourceAccountId: number;
  targetAccountId: number;
  cents: Cents;
  reserveCents: Cents;
  createdOn: IsoDate;
};
export type TransferIntent = NewTransferIntent & {
  id: number;
  status: TransferStatus;
  transactionId: number | null;
};

type SavingsInput = {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  recurring: RecurringRule[];
  rules: SavingsRule[];
  intents: TransferIntent[];
};

/** Länger zurückliegende Anlässe verfallen, damit sich nichts ansammelt. */
const OCCASION_DAYS = 14;

/** Bestätigte Entwürfe binden das Geld, auch wenn die Überweisung noch nicht gebucht ist. */
function reservedFor(intents: TransferIntent[], accountId: number, except?: number): Cents {
  return intents
    .filter(({ id, status, sourceAccountId }) => id !== except && status === 'confirmed' && sourceAccountId === accountId)
    .reduce((sum, { cents }) => sum + cents, 0);
}

/**
 * Was vom Quellkonto bis zum Monatsende übrig bleibt: Stand samt vorgemerkter Umsätze,
 * minus geplante Ausgaben, Mindestbestand und schon bestätigte Entwürfe. Erwartete
 * Einnahmen zählen nicht, weil das Geld noch nicht da ist.
 */
export function availableSurplus(
  { accounts, transactions, recurring, intents }: Omit<SavingsInput, 'rules' | 'categories'>,
  accountId: number,
  reserveCents: Cents,
  day: IsoDate,
): Cents {
  const account = accounts.find(({ id }) => id === accountId);
  if (!account) return 0;
  const lastDay = endOfMonth(monthOf(day));
  const planned = resolveOccurrences(recurring, transactions, day, lastDay).filter(
    ({ rule, state, dueDate }) =>
      rule.kind === 'expense' &&
      (rule.accountId === null || rule.accountId === accountId) &&
      (state === 'planned' || (state === 'missing' && monthOf(dueDate) === monthOf(day))),
  );
  const counted = new Set(planned.flatMap(({ transaction }) => transaction?.id ?? []));
  const fixed = planned.reduce((sum, { rule, transaction }) => sum + (transaction?.cents ?? rule.cents), 0);
  const booked = transactions
    .filter(
      ({ id, date, accountId: from, kind }) =>
        date > day && date <= lastDay && from === accountId && (kind === 'expense' || kind === 'transfer') && !counted.has(id),
    )
    .reduce((sum, { cents }) => sum + cents, 0);
  return balanceOf(account, transactions, day) - fixed - booked - reserveCents - reservedFor(intents, accountId);
}

/** Neue Entwürfe für alle fälligen Anlässe der eingeschalteten Regeln. */
export function proposeTransfers(input: SavingsInput, day: IsoDate): NewTransferIntent[] {
  const { accounts, categories, transactions, rules, intents } = input;
  const usable = new Set(accounts.filter(({ archived }) => !archived).map(({ id }) => id));
  const proposals: NewTransferIntent[] = [];
  for (const rule of rules) {
    if (!rule.active || !usable.has(rule.sourceAccountId) || !usable.has(rule.targetAccountId)) continue;
    const isKnown = (occasion: string) =>
      intents.some((intent) => intent.ruleId === rule.id && intent.occasion === occasion);
    const add = (occasion: string, cents: Cents) => {
      if (cents <= 0) return;
      const { id: ruleId, sourceAccountId, targetAccountId, reserveCents } = rule;
      proposals.push({ ruleId, occasion, sourceAccountId, targetAccountId, cents, reserveCents, createdOn: day });
    };
    const since = addDays(day, -OCCASION_DAYS);

    if (rule.kind === 'salary') {
      const salaries = new Set(
        categories.filter(({ id, parentId }) => id === 'salary' || parentId === 'salary').map(({ id }) => id),
      );
      for (const { id, kind, accountId, categoryId, cents, date, pending } of transactions) {
        const occasion = `salary:${id}`;
        if (kind !== 'income' || pending || accountId !== rule.sourceAccountId || !categoryId) continue;
        if (!salaries.has(categoryId) || date > day || date < since || date < rule.startDate || isKnown(occasion)) continue;
        add(occasion, Math.floor((cents * (rule.percent ?? 0)) / 100));
      }
      continue;
    }
    const due = dueDates({ ...rule, endDate: null }, day).at(-1);
    if (!due || due < since || isKnown(due)) continue;
    if (rule.kind === 'fixed') add(due, rule.cents ?? 0);
    else {
      const surplus = availableSurplus(input, rule.sourceAccountId, rule.reserveCents, day);
      add(due, Math.floor((surplus * (rule.percent ?? 0)) / 100));
    }
  }
  return proposals;
}

export type TransferCheck = { label: string; ok: boolean; text: string };

/** Prüft vor jeder Bestätigung alles neu, weil sich seit dem Entwurf viel geändert haben kann. */
export function checkTransfer(
  intent: TransferIntent,
  { accounts, transactions, intents }: Pick<SavingsInput, 'accounts' | 'transactions' | 'intents'>,
  day: IsoDate,
): TransferCheck[] {
  const source = accounts.find(({ id }) => id === intent.sourceAccountId);
  const target = accounts.find(({ id }) => id === intent.targetAccountId);
  const balance = source
    ? balanceOf(source, transactions, day) - reservedFor(intents, source.id, intent.id)
    : 0;
  const rest = balance - intent.cents;
  const twin = transactions.find(
    ({ kind, accountId, toAccountId, cents, date }) =>
      kind === 'transfer' &&
      accountId === intent.sourceAccountId &&
      toAccountId === intent.targetAccountId &&
      cents === intent.cents &&
      date >= addDays(intent.createdOn, -3),
  );
  const open = intent.status === 'draft' || intent.status === 'confirmed';
  return [
    {
      label: 'Quellkonto',
      ok: source !== undefined && !source.archived,
      text: !source || source.archived ? 'Das Konto ist nicht mehr in Gebrauch' : source.name,
    },
    {
      label: 'Zielkonto',
      ok: target !== undefined && !target.archived && (!target.iban || isValidIban(target.iban)),
      text: !target || target.archived ? 'Das Konto ist nicht mehr in Gebrauch' : target.name,
    },
    { label: 'Betrag', ok: intent.cents > 0, text: formatEuro(intent.cents) },
    {
      label: 'Kontostand',
      ok: rest >= 0,
      text: rest >= 0 ? `${formatEuro(balance)} reichen aus` : `${formatEuro(balance)} reichen nicht aus`,
    },
    {
      label: 'Mindestbestand',
      ok: rest >= intent.reserveCents,
      text:
        rest >= intent.reserveCents
          ? `Danach bleiben ${formatEuro(rest)}, mindestens ${formatEuro(intent.reserveCents)} sollen es sein`
          : `Danach blieben nur ${formatEuro(rest)} statt mindestens ${formatEuro(intent.reserveCents)}`,
    },
    {
      label: 'Status',
      ok: open && !twin,
      text: twin
        ? `Am ${formatDate(twin.date)} wurde schon derselbe Betrag umgebucht`
        : open
          ? 'Noch nicht überwiesen'
          : 'Schon abgeschlossen',
    },
  ];
}
