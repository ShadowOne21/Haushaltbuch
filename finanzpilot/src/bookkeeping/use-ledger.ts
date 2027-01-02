import type { Account } from '@/domain/accounts';
import type { Category } from '@/domain/categories';
import type { Transaction } from '@/domain/transactions';
import type { Session } from '@/session/session';

import { useLoaded } from './use-loaded';

export type Ledger = {
  accounts: Account[];
  categories: Category[];
  /** Neueste zuerst. */
  transactions: Transaction[];
};

export async function loadLedger(session: Session): Promise<Ledger> {
  // Nacheinander, weil sich gleichzeitige Abfragen in der Browser-Vorschau gegenseitig blockieren.
  const accounts = await session.accounts().list();
  const categories = await session.categories().list();
  const transactions = await session.transactions().list();
  return { accounts, categories, transactions };
}

export function useLedger() {
  const { data, ...rest } = useLoaded(loadLedger);
  return { ledger: data, ...rest };
}
