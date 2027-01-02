import { useState } from 'react';

/** Führt Speichern und Löschen aus, sperrt dabei die Schaltflächen und meldet Fehler. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(action: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch {
      setError(message);
    }
    setBusy(false);
  }

  return { busy, error, setError, run };
}
