import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import type { Account } from '@/domain/accounts';
import type { Category } from '@/domain/categories';
import type { Transaction } from '@/domain/transactions';
import type { Session } from '@/session/session';
import { useSession } from '@/session/session-provider';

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

/** Lädt Konten, Kategorien und Buchungen bei jedem Öffnen des Bildschirms neu. */
export function useLedger() {
  const { session } = useSession();
  const isFocused = useIsFocused();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => loadLedger(session), [session]);

  // useFocusEffect verpasst die Übersicht direkt nach dem Entsperren, weil sie da erst entsteht.
  useEffect(() => {
    if (!isFocused) return;
    let current = true;
    reload().then(
      (loaded) => {
        if (!current) return;
        setLedger(loaded);
        setFailed(false);
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [isFocused, reload]);

  return { ledger, failed, reload: async () => setLedger(await reload()) };
}
