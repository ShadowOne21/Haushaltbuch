import type { Account } from '@/domain/accounts';
import type { Category } from '@/domain/categories';
import { formatDate } from '@/domain/date';
import { toAmountText } from '@/domain/money';
import { transactionKinds, transactionSources, type Transaction } from '@/domain/transactions';

/** Excel führt Zellen aus, die so beginnen. Der Apostroph macht daraus Text. */
function escapeCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Alle Buchungen für Excel, LibreOffice oder Numbers, älteste zuerst. */
export function exportCsv(transactions: Transaction[], accounts: Account[], categories: Category[]): string {
  const accountName = (id: number | null) => accounts.find((account) => account.id === id)?.name ?? '';
  const header = [
    'Datum', 'Wertstellung', 'Typ', 'Kategorie', 'Unterkategorie', 'Beschreibung',
    'Betrag', 'Währung', 'Konto', 'Nach', 'Notiz', 'Quelle',
  ];
  const rows = [...transactions].reverse().map((transaction) => {
    const category = categories.find(({ id }) => id === transaction.categoryId);
    const parent = categories.find(({ id }) => id === category?.parentId);
    const outgoing = transaction.kind === 'expense' || transaction.kind === 'transfer';
    const text = [
      formatDate(transaction.date),
      transaction.valueDate ? formatDate(transaction.valueDate) : '',
      transactionKinds[transaction.kind],
      (parent ?? category)?.name ?? '',
      parent ? (category?.name ?? '') : '',
      transaction.description,
    ].map(escapeCell);
    const rest = [
      'EUR',
      accountName(transaction.accountId),
      accountName(transaction.toAccountId),
      transaction.note ?? '',
      transactionSources[transaction.source],
    ].map(escapeCell);
    return [...text, toAmountText(outgoing ? -transaction.cents : transaction.cents), ...rest].join(';');
  });
  // Ohne die Kennung am Anfang zeigt Excel Umlaute falsch an.
  return `\uFEFF${[header.join(';'), ...rows].join('\r\n')}\r\n`;
}
