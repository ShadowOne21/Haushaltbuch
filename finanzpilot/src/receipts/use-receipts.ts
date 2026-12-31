import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import type { Receipt } from '@/database/receipts-repository';
import { useSession } from '@/session/session-provider';

/** Lädt die Quittungen bei jedem Öffnen des Bildschirms neu. */
export function useReceipts() {
  const { session } = useSession();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let current = true;
      async function load() {
        try {
          const loaded = await session.receipts().list();
          if (current) {
            setReceipts(loaded);
            setFailed(false);
          }
        } catch {
          if (current) setFailed(true);
        }
      }
      void load();
      return () => {
        current = false;
      };
    }, [session]),
  );

  return { receipts, failed };
}
