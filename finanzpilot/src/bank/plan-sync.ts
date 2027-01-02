import type { ImportEntry, ImportRecord, OpeningChange, PendingChanges } from '@/database/transactions-repository';
import { planImport, resolveEntries, counterpartChanges } from '@/csv/plan-import';
import type { Statement, StatementRow } from '@/csv/read-statement';
import { normalizeIban, type Account } from '@/domain/accounts';
import type { Category } from '@/domain/categories';
import type { CategoryRule } from '@/domain/categorize';
import { parseIsoDate, type IsoDate } from '@/domain/date';
import type { Cents } from '@/domain/money';
import { balanceOf, effectOn, type NewTransaction, type Transaction } from '@/domain/transactions';

import type { ApiBalance, ApiTransaction } from './api';

/** Nur Salden gebuchter Umsätze. Verfügbare Beträge enthalten oft den Dispo. */
const BOOKED_BALANCES = ['ITBD', 'CLBD'];

/** Liest "-12.5" als ganze Cent. */
export function parseDecimal(amount: string): Cents | null {
  const match = /^([+-]?)(\d{1,12})(?:\.(\d{1,2})0*)?$/.exec(amount.trim());
  if (!match) return null;
  const cents = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  return match[1] === '-' && cents !== 0 ? -cents : cents;
}

function toRow(transaction: ApiTransaction): StatementRow | null {
  const { transaction_amount, credit_debit_indicator, entry_reference } = transaction;
  const amount = parseDecimal(transaction_amount.amount);
  const day = transaction.booking_date ?? transaction.transaction_date ?? transaction.value_date;
  const date = day ? parseIsoDate(day) : null;
  if (!amount || !date || transaction_amount.currency !== 'EUR') return null;
  const outgoing = credit_debit_indicator === 'DBIT';
  const party = (outgoing ? transaction.creditor : transaction.debtor)?.name ?? '';
  const iban = (outgoing ? transaction.creditor_account : transaction.debtor_account)?.iban;
  const purpose = (transaction.remittance_information ?? []).join(' ');
  const original: StatementRow['original'] = [
    ['Buchungstag', transaction.booking_date ?? ''],
    ['Wertstellung', transaction.value_date ?? ''],
    ['Name', party],
    ['IBAN', iban ?? ''],
    ['Verwendungszweck', purpose],
    ['Betrag', `${outgoing ? '-' : ''}${transaction_amount.amount.replace(/^-/, '')} ${transaction_amount.currency}`],
  ];
  return {
    date,
    valueDate: transaction.value_date ? parseIsoDate(transaction.value_date) : null,
    cents: outgoing ? -Math.abs(amount) : Math.abs(amount),
    counterparty: party,
    purpose,
    counterpartyIban: iban ? normalizeIban(iban) : null,
    original: original.filter(([, value]) => value !== ''),
    ...(entry_reference && { externalId: entry_reference }),
  };
}

function toStatement(rows: StatementRow[]): Statement {
  return { rows, pending: 0, unreadable: 0, ownIban: null, balance: null };
}

type SyncInput = {
  account: Account;
  accounts: Account[];
  categories: Category[];
  rules: CategoryRule[];
  transactions: Transaction[];
  imports: ImportRecord[];
};

export type SyncPlan = {
  entries: ImportEntry[];
  openingChanges: OpeningChange[];
  pending: PendingChanges;
  /** Buchungen, die vorher nicht in der App standen, auch nicht als vorgemerkt. */
  added: NewTransaction[];
};

/** Entscheidet ohne Rückfrage wie die CSV-Vorschau in ihrer Voreinstellung. */
export function planSync(
  input: SyncInput,
  fetched: { transactions: ApiTransaction[]; balances: ApiBalance[] },
  day: IsoDate,
): SyncPlan {
  const { account, transactions, imports } = input;
  const rowsOf = (wanted: (status: string) => boolean) =>
    fetched.transactions.flatMap((item) => (wanted(item.status ?? 'BOOK') ? (toRow(item) ?? []) : []));
  const bookedRows = rowsOf((status) => status === 'BOOK');
  const pendingRows = rowsOf((status) => status === 'PDNG');

  const entries = resolveEntries(
    planImport({ ...input, source: 'bank', statement: toStatement(bookedRows) }).entries,
    new Map(),
  );
  const changed = new Map(
    entries.flatMap(({ transaction }) => ('id' in transaction ? [[transaction.id, transaction] as const] : [])),
  );
  const created = entries.flatMap(({ transaction }) => ('id' in transaction ? [] : [transaction]));
  const settled = transactions.map((item) => changed.get(item.id) ?? item);

  // Was vorgemerkt war und weder gebucht noch weiter gemeldet ist, hat sich erledigt.
  const wanted = planImport({
    ...input,
    source: 'bank',
    transactions: settled.filter(({ pending }) => !pending),
    statement: toStatement(pendingRows.map(({ externalId: _, ...row }) => row)),
  })
    .entries.filter(({ status }) => status === 'new')
    .map(({ transaction }) => transaction as NewTransaction);
  const remove: number[] = [];
  for (const old of settled) {
    if (!old.pending || effectOn(old, account.id) === 0) continue;
    const index = wanted.findIndex((item) => item.cents === old.cents && effectOn(item, account.id) === effectOn(old, account.id));
    if (index < 0) remove.push(old.id);
    else wanted.splice(index, 1);
  }

  return {
    entries,
    pending: { add: wanted, remove },
    added: [...created, ...wanted],
    openingChanges: [
      { accountId: account.id, cents: openingChange() },
      ...counterpartChanges(account, input, entries),
    ].filter(({ cents }) => cents !== 0),
  };

  /** Gleicht den Anfangsstand so an, dass der gebuchte Stand dem der Bank entspricht. */
  function openingChange(): Cents {
    const linked = new Set(imports.filter(({ accountId }) => accountId === account.id).map((item) => item.transactionId));
    for (const id of changed.keys()) linked.add(id);
    const before = balanceOf(account, transactions, day);
    const after = balanceOf(account, [...settled, ...created], day);
    const balance = BOOKED_BALANCES.flatMap(
      (type) =>
        fetched.balances.find((item) => item.balance_type === type && item.balance_amount.currency === 'EUR') ?? [],
    )[0];
    const reported = balance ? parseDecimal(balance.balance_amount.amount) : null;
    if (reported === null) return linked.size === 0 ? before - after : 0;

    const newest = bookedRows.reduce((latest, { date }) => (date > latest ? date : latest), '');
    const notAtBank = settled
      // Von Hand erfasst und so neu, dass die Bank es vermutlich noch nicht gebucht hat.
      .filter(({ id, date, pending }) => date <= day && (pending || (!linked.has(id) && newest !== '' && date >= newest)))
      .reduce((sum, item) => sum + effectOn(item, account.id), 0);
    return reported - (after - notAtBank);
  }
}
