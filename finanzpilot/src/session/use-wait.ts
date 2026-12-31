import { useCallback, useEffect, useState } from 'react';

import type { Session } from './session';

/** Zählt die Wartezeit nach Fehlversuchen herunter. */
export function useWait(session: Session) {
  const [ms, setMs] = useState(0);
  const refresh = useCallback(
    () => session.getWaitMs().then(setMs, () => setMs(0)),
    [session],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const waiting = ms > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, [waiting, refresh]);

  return { ms, refresh };
}

export function formatWait(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return `${seconds} Sekunden`;
  const minutes = Math.ceil(seconds / 60);
  return minutes === 1 ? '1 Minute' : `${minutes} Minuten`;
}
