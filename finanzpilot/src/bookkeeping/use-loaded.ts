import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import type { Session } from '@/session/session';
import { useSession } from '@/session/session-provider';

/** Lädt Daten bei jedem Öffnen des Bildschirms neu. load muss eine feste Funktion sein. */
export function useLoaded<T>(load: (session: Session) => Promise<T>) {
  const { session } = useSession();
  const isFocused = useIsFocused();
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(() => load(session), [load, session]);

  // useFocusEffect verpasst die Übersicht direkt nach dem Entsperren, weil sie da erst entsteht.
  useEffect(() => {
    if (!isFocused) return;
    let current = true;
    reload().then(
      (loaded) => {
        if (!current) return;
        setData(loaded);
        setFailed(false);
      },
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [isFocused, reload]);

  return { data, failed, reload: async () => setData(await reload()) };
}
