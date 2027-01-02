import type { ImportEntry, ImportRecord, OpeningChange } from '@/database/transactions-repository';
import type { Account } from '@/domain/accounts';
import type { Category } from '@/domain/categories';
import { daysBetween, type IsoDate } from '@/domain/date';
import { createCategorizer, type CategoryRule } from '@/domain/categorize';
import { findStatementMerchant } from '@/domain/merchants';
import {
  balanceOf,
  effectOn,
  type NewTransaction,
  type Transaction,
} from '@/domain/transactions';
import type { Cents } from '@/domain/money';

import type { Statement, StatementRow } from './read-statement';

export type PlannedEntry = ImportEntry & {
  /**
   * new: neue Buchung. transfer: gehört sicher zu einer vorhandenen Umbuchung.
   * maybe-known: Betrag und Tag passen zu einer vorhandenen Buchung, das entscheidet der Mensch.
   */
  status: 'new' | 'transfer' | 'maybe-known';
  /** Nur bei maybe-known: die Buchung, falls es doch eine neue ist. */
  asNew: NewTransaction | null;
};

export type ImportPlan = {
  entries: PlannedEntry[];
  /** Umsätze, die schon aus einer früheren Datei stammen. */
  alreadyImported: number;
  /** Die Datei gehört laut IBAN zu einem anderen Konto. */
  wrongAccount: boolean;
};

type PlanInput = {
  account: Account;
  statement: Statement;
  accounts: Account[];
  categories: Category[];
  rules: CategoryRule[];
  transactions: Transaction[];
  imports: ImportRecord[];
  source?: 'csv' | 'bank';
};

/** Zwischen zwei eigenen Konten kann ein Wochenende mit Feiertagen liegen. */
const TRANSFER_DAYS = 5;
const DUPLICATE_DAYS = 3;
/** So lange kann eine Kartenzahlung vorgemerkt bleiben. */
const PENDING_DAYS = 10;
const MAX_DESCRIPTION = 80;

const cardSettlement = /(kredit|visa|master)\s?-?(karten?|card)?.{0,20}abrechnung|abrechnung.{0,20}(kreditkarte|visa|mastercard)/i;
const cardPayment = /abrechnung|ausgleich|einzug|einzahlung|lastschrift/i;
const refund = /erstattung|r[üu]ckzahlung|r[üu]cklastschrift|retoure|refund|storno|r[üu]ckbuchung/i;
/** Hinter PayPal steckt der eigentliche Händler im Verwendungszweck. */
const paypalMerchant = /ihr einkauf bei\s+([^,;]+)/i;

function describe({ counterparty, purpose }: StatementRow): string {
  // Commerzbank schreibt "REWE SAGT DANKE//Berlin/DE 2026-12-30…" in ein einziges Feld.
  const viaPaypal = /paypal/i.test(counterparty) ? paypalMerchant.exec(purpose)?.[1] : undefined;
  const text = shorten(viaPaypal || counterparty || purpose.split('//')[0]);
  return findStatementMerchant([text])?.name ?? (text || 'Ohne Beschreibung');
}

/** Aus einer vorgemerkten Buchung wird eine endgültige, mit dem Buchungstag der Bank. */
function settle(transaction: Transaction, { date }: StatementRow): Transaction {
  return transaction.pending ? { ...transaction, date, pending: false } : transaction;
}

function shorten(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_DESCRIPTION).trim();
}

/** Gleiche Umsätze am selben Tag sind echt. Deshalb zählt mit, der wievielte es in der Datei ist. */
function createKeyMaker(accountId: number) {
  const seen = new Map<string, number>();
  return ({ date, cents, counterparty, purpose, externalId }: StatementRow): string => {
    if (externalId) return `${accountId}|id|${externalId}`;
    const text = `${counterparty}|${purpose}`.toLowerCase().replace(/\s+/g, ' ');
    const base = `${accountId}|${date}|${cents}|${text}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return `${base}|${count}`;
  };
}

/** Vorhandene Buchungen je Betrag, damit auch große Dateien schnell geprüft sind. */
function groupByAmount(transactions: Transaction[]) {
  const groups = new Map<Cents, Transaction[]>();
  for (const transaction of transactions) {
    const group = groups.get(transaction.cents);
    if (group) group.push(transaction);
    else groups.set(transaction.cents, [transaction]);
  }
  return groups;
}

export function planImport(input: PlanInput): ImportPlan {
  const { account, statement, accounts, transactions, imports } = input;
  const imported = new Map(
    imports.filter(({ accountId }) => accountId === account.id).map((item) => [item.key, item.transactionId]),
  );
  const importedIds = new Set(imported.values());
  const makeKey = createKeyMaker(account.id);
  const rows = statement.rows.map((row) => ({ row, key: makeKey(row) }));
  // Eine Buchung kann je Datei nur zu einer Zeile gehören.
  const taken = new Set(rows.flatMap(({ key }) => imported.get(key) ?? []));
  const byAmount = groupByAmount(transactions);
  const categorize = createCategorizer(input);

  function findMatch(row: StatementRow, days: number, accept: (transaction: Transaction) => boolean) {
    return (byAmount.get(Math.abs(row.cents)) ?? [])
      .filter(
        (transaction) =>
          !taken.has(transaction.id) &&
          // Schon importiert, aber mit anderem Text: Die Bank hat ihr Format geändert. Dann muss der Tag stimmen.
          daysBetween(transaction.date, row.date) <=
            (importedIds.has(transaction.id) ? 0 : transaction.pending ? PENDING_DAYS : days) &&
          accept(transaction),
      )
      .sort((a, b) => daysBetween(a.date, row.date) - daysBetween(b.date, row.date))[0];
  }

  function draft(row: StatementRow): NewTransaction {
    const text = `${row.counterparty} ${row.purpose}`;
    const kind =
      row.cents < 0 ? 'expense' : account.kind === 'credit_card' || refund.test(text) ? 'refund' : 'income';
    const description = describe(row);
    return {
      kind,
      accountId: account.id,
      toAccountId: null,
      cents: Math.abs(row.cents),
      date: row.date,
      valueDate: row.valueDate,
      description,
      categoryId:
        categorize(
          kind === 'income' ? 'income' : 'expense',
          description,
          `${row.counterparty} ${row.purpose}`,
        )?.categoryId ?? null,
      note: null,
      source: input.source ?? 'csv',
    };
  }

  /** Das andere eigene Konto, falls die Zeile Geld zwischen eigenen Konten bewegt. */
  function findOwnCounterpart(row: StatementRow): Account | null {
    const byIban = accounts.find(({ id, iban }) => id !== account.id && iban && iban === row.counterpartyIban);
    if (byIban) return byIban;
    const text = `${row.counterparty} ${row.purpose}`;
    const only = (kind: Account['kind']) => {
      const found = accounts.filter((item) => item.kind === kind && item.id !== account.id && !item.archived);
      return found.length === 1 ? found[0] : null;
    };
    if (row.cents < 0 && account.kind !== 'credit_card' && cardSettlement.test(text)) return only('credit_card');
    if (row.cents > 0 && account.kind === 'credit_card' && cardPayment.test(text) && !refund.test(text)) {
      return only('checking');
    }
    return null;
  }

  function plan(row: StatementRow): Omit<PlannedEntry, 'key' | 'original'> {
    const isTransferHere = (transaction: Transaction) =>
      transaction.kind === 'transfer' && effectOn(transaction, account.id) === row.cents;

    const transfer = findMatch(row, TRANSFER_DAYS, isTransferHere);
    if (transfer) return { status: 'transfer', transaction: settle(transfer, row), asNew: null };

    const counterpart = findOwnCounterpart(row);
    if (counterpart) {
      const between = {
        kind: 'transfer',
        accountId: row.cents < 0 ? account.id : counterpart.id,
        toAccountId: row.cents < 0 ? counterpart.id : account.id,
        categoryId: null,
      } as const;
      // Die andere Seite kann schon als Ausgabe oder Einnahme importiert sein.
      const otherSide = findMatch(
        row,
        TRANSFER_DAYS,
        (item) => item.kind !== 'transfer' && effectOn(item, counterpart.id) === -row.cents,
      );
      if (otherSide) return { status: 'transfer', transaction: { ...settle(otherSide, row), ...between }, asNew: null };
      const known = findKnown(row);
      const target = row.cents < 0 ? counterpart : account;
      const description =
        target.kind === 'credit_card' ? 'Kreditkartenabrechnung' : shorten(row.purpose) || 'Umbuchung';
      const asNew = { ...draft(row), ...between, description };
      if (known) return { status: 'maybe-known', transaction: { ...settle(known, row), ...between }, asNew };
      return { status: 'new', transaction: asNew, asNew: null };
    }

    const known = findKnown(row);
    if (known) {
      return {
        status: 'maybe-known',
        transaction: { ...settle(known, row), accountId: account.id, valueDate: known.valueDate ?? row.valueDate },
        asNew: draft(row),
      };
    }
    return { status: 'new', transaction: draft(row), asNew: null };
  }

  /** Meist von Hand oder per Quittung erfasst, vielleicht noch ohne Konto. */
  function findKnown(row: StatementRow) {
    return findMatch(
      row,
      DUPLICATE_DAYS,
      (item) =>
        item.kind !== 'transfer' &&
        (item.accountId === account.id || item.accountId === null) &&
        effectOn({ ...item, accountId: account.id }, account.id) === row.cents,
    );
  }

  const entries: PlannedEntry[] = [];
  let alreadyImported = 0;
  for (const { row, key } of rows) {
    if (imported.has(key)) {
      alreadyImported++;
      continue;
    }
    const planned = plan(row);
    if ('id' in planned.transaction) taken.add(planned.transaction.id);
    entries.push({ key, original: row.original, ...planned });
  }

  // Deutsche Exporte nennen das eigene Konto teils nur als Kontonummer.
  const { ownIban } = statement;
  const wrongAccount = Boolean(
    account.iban && ownIban && account.iban !== ownIban && !account.iban.endsWith(ownIban.padStart(10, '0')),
  );
  return { entries, alreadyImported, wrongAccount };
}

/** Setzt um, was der Mensch in der Vorschau entschieden hat. */
export function resolveEntries(
  entries: PlannedEntry[],
  choices: ReadonlyMap<string, boolean>,
): ImportEntry[] {
  return entries.flatMap((entry): ImportEntry[] => {
    const { key, original, status, transaction, asNew } = entry;
    const chosen = isChosen(entry, choices);
    if (status === 'maybe-known') return [{ key, original, transaction: chosen && asNew ? asNew : transaction }];
    return chosen ? [{ key, original, transaction }] : [];
  });
}

/** Neue Umsätze sind vorausgewählt, vielleicht schon erfasste nicht. */
export function isChosen({ key, status }: PlannedEntry, choices: ReadonlyMap<string, boolean>): boolean {
  return status === 'transfer' || (choices.get(key) ?? status === 'new');
}

export function balanceAfter(
  account: Account,
  transactions: Transaction[],
  entries: ImportEntry[],
  until: IsoDate,
): Cents {
  const changed = new Map(
    entries.flatMap(({ transaction }) => ('id' in transaction ? [[transaction.id, transaction] as const] : [])),
  );
  const result: NewTransaction[] = transactions.map((item) => changed.get(item.id) ?? item);
  for (const { transaction } of entries) if (!('id' in transaction)) result.push(transaction);
  return balanceOf(account, result, until);
}

/**
 * Alte Umbuchungen stecken im eingetragenen Stand des anderen Kontos schon drin.
 * Sein Anfangsstand gleicht das aus, damit das Geld nicht doppelt zählt.
 */
export function counterpartChanges(
  account: Account,
  { accounts, transactions }: { accounts: Account[]; transactions: Transaction[] },
  entries: ImportEntry[],
): OpeningChange[] {
  const before = new Map(transactions.map((item) => [item.id, item]));
  return accounts
    .filter(({ id }) => id !== account.id)
    .map(({ id: accountId, balanceDate }) => {
      let cents = 0;
      for (const { transaction } of entries) {
        if (transaction.date > balanceDate) continue;
        const previous = 'id' in transaction ? before.get(transaction.id) : undefined;
        cents += (previous ? effectOn(previous, accountId) : 0) - effectOn(transaction, accountId);
      }
      return { accountId, cents };
    })
    .filter(({ cents }) => cents !== 0);
}

/**
 * Was als Kontostand nach dem Import vorgeschlagen wird. Beim ersten Import
 * stecken die alten Umsätze schon im eingetragenen Stand.
 */
export function suggestBalance(input: {
  account: Account;
  statement: Statement;
  transactions: Transaction[];
  imports: ImportRecord[];
  computed: Cents;
  today: IsoDate;
}): Cents {
  const { account, statement, transactions, imports, computed, today } = input;
  const newest = statement.rows.reduce((latest, { date }) => (date > latest ? date : latest), '');
  const hasNewer = transactions.some(
    (item) => item.date > newest && item.date <= today && effectOn(item, account.id) !== 0,
  );
  if (statement.balance !== null && !hasNewer) return statement.balance;
  const isFirst = !imports.some(({ accountId }) => accountId === account.id);
  return isFirst ? balanceOf(account, transactions, today) : computed;
}
