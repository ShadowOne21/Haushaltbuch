import { useEffect, useEffectEvent, useState } from 'react';

import { syncIfDue } from '@/bank/sync';
import { useSession } from '@/session/session-provider';

/** Ruft nach dem Entsperren neue Umsätze ab, falls es wieder an der Zeit ist. Gibt das letzte Problem zurück. */
export function useBankSync(onChanged: () => Promise<void>): string | null {
  const { session } = useSession();
  const [problem, setProblem] = useState<string | null>(null);
  const changed = useEffectEvent(onChanged);

  useEffect(() => {
    let current = true;
    syncIfDue(session).then(
      async (result) => {
        if (!current || !result) return;
        setProblem(result.problem);
        if (result.added > 0) await changed();
      },
      () => {
        // Die App wurde währenddessen gesperrt. Beim nächsten Öffnen geht es weiter.
      },
    );
    return () => {
      current = false;
    };
  }, [session]);

  return problem;
}
