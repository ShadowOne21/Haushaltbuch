import type { Category } from './categories';
import type { IsoDate } from './date';
import type { Cents } from './money';

export const transactionKinds = {
  expense: 'Ausgabe',
  income: 'Einnahme',
  refund: 'Erstattung',
  transfer: 'Umbuchung',
} as const;

export type TransactionKind = keyof typeof transactionKinds;
export const transactionKindKeys = Object.keys(transactionKinds) as TransactionKind[];

export const transactionSources = {
  manual: 'Von Hand',
  receipt: 'Quittung',
  csv: 'CSV-Import',
} as const;

export type TransactionSource = keyof typeof transactionSources;

export type NewTransaction = {
  kind: TransactionKind;
  /** Bei Umbuchungen das Konto, von dem das Geld kommt. null heißt: ohne Konto erfasst. */
  accountId: number | null;
  /** Nur bei Umbuchungen gesetzt. */
  toAccountId: number | null;
  /** Immer größer als null. Die Richtung ergibt sich aus der Art. */
  cents: Cents;
  date: IsoDate;
  valueDate: IsoDate | null;
  description: string;
  /** null heißt: Die Kategorie ist noch zu prüfen. */
  categoryId: string | null;
  note: string | null;
  source: TransactionSource;
};

export type Transaction = NewTransaction & { id: number };

/** Erstattungen mindern Ausgaben und stehen deshalb in deren Kategorien. */
export function categoryKindOf(kind: TransactionKind): Category['kind'] | null {
  if (kind === 'transfer') return null;
  return kind === 'income' ? 'income' : 'expense';
}

/** Wie sich eine Buchung auf ein Konto auswirkt. */
export function effectOn(transaction: NewTransaction, accountId: number): Cents {
  if (transaction.kind === 'transfer' && transaction.toAccountId === accountId) return transaction.cents;
  if (transaction.accountId !== accountId) return 0;
  return transaction.kind === 'income' || transaction.kind === 'refund'
    ? transaction.cents
    : -transaction.cents;
}

/** Geplante Buchungen in der Zukunft zählen noch nicht zum Kontostand. */
export function balanceOf(
  account: { id: number; openingCents: Cents },
  transactions: NewTransaction[],
  until: IsoDate,
): Cents {
  return transactions.reduce(
    (balance, transaction) =>
      transaction.date > until ? balance : balance + effectOn(transaction, account.id),
    account.openingCents,
  );
}

/** Umbuchungen zählen nie mit, Erstattungen mindern die Ausgaben. */
export function totalsOf(transactions: NewTransaction[]): { income: Cents; expenses: Cents } {
  let income = 0;
  let expenses = 0;
  for (const { kind, cents } of transactions) {
    if (kind === 'income') income += cents;
    if (kind === 'expense') expenses += cents;
    if (kind === 'refund') expenses -= cents;
  }
  return { income, expenses };
}

/** Ausgaben je Hauptkategorie, die größte zuerst. Unterkategorien zählen zur Hauptkategorie. */
export function expensesByCategory(
  transactions: NewTransaction[],
  categories: Category[],
): { categoryId: string | null; cents: Cents }[] {
  const parents = new Map(categories.map(({ id, parentId }) => [id, parentId ?? id]));
  const totals = new Map<string | null, Cents>();
  for (const { kind, categoryId, cents } of transactions) {
    if (kind !== 'expense' && kind !== 'refund') continue;
    const id = (categoryId && parents.get(categoryId)) ?? null;
    totals.set(id, (totals.get(id) ?? 0) + (kind === 'refund' ? -cents : cents));
  }
  return [...totals]
    .map(([categoryId, cents]) => ({ categoryId, cents }))
    .sort((a, b) => b.cents - a.cents);
}

export function inMonth<T extends { date: IsoDate }>(items: T[], month: string): T[] {
  return items.filter(({ date }) => date.startsWith(month));
}

/**
 * So lernt die App: Was zuletzt für einen Namen galt, gilt wieder.
 * Erwartet die Buchungen neueste zuerst.
 */
export function learnCategories(transactions: NewTransaction[], categories: Category[]) {
  const kinds = new Map(categories.map(({ id, kind }) => [id, kind]));
  const learned = new Map<string, string>();
  for (const { kind, description, categoryId } of transactions) {
    const group = categoryKindOf(kind);
    const key = `${group}|${description.toLowerCase()}`;
    if (categoryId && kinds.get(categoryId) === group && !learned.has(key)) learned.set(key, categoryId);
  }
  return (kind: Category['kind'], description: string): string | null =>
    learned.get(`${kind}|${description.toLowerCase()}`) ?? null;
}
