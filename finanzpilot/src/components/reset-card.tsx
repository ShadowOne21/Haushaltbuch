import { useState } from 'react';

import { useSession } from '@/session/session-provider';

import { AppText } from './app-text';
import { Button } from './button';
import { Card } from './card';

/** Löscht nach einer zweiten Bestätigung alle Daten auf dem Gerät. */
export function ResetCard({ onCancel }: { onCancel?: () => void }) {
  const { session } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);

  async function reset() {
    try {
      await session.reset();
    } catch {
      setFailed(true);
      setConfirming(false);
    }
  }

  return (
    <Card>
      <AppText variant="heading">Neu beginnen</AppText>
      <AppText color="textMuted">
        Ohne Passwort lassen sich deine Daten nicht entschlüsseln, auch nicht von uns. Du kannst nur
        alle Daten auf diesem Gerät löschen und FinanzPilot neu einrichten.
      </AppText>
      {failed && <AppText color="expense">Das Löschen hat nicht geklappt. Versuche es erneut.</AppText>}
      {confirming ? (
        <Button label="Ja, alles unwiderruflich löschen" variant="danger" onPress={reset} />
      ) : (
        <Button label="Alle Daten löschen" variant="secondary" onPress={() => setConfirming(true)} />
      )}
      {onCancel && <Button label="Abbrechen" variant="secondary" onPress={onCancel} />}
    </Card>
  );
}
