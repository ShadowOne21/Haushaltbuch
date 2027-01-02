import { useRouter } from 'expo-router';
import { useState } from 'react';

import { autoLockOptions, type AutoLockSeconds } from '@/database/settings-repository';
import { useSession } from '@/session/session-provider';

import { AppText } from './app-text';
import { Button } from './button';
import { Card } from './card';
import { ChoiceRow, SwitchRow } from './setting-row';

const autoLockLabels: Record<AutoLockSeconds, string> = {
  0: 'Sofort',
  60: 'Nach 1 Minute',
  300: 'Nach 5 Minuten',
};

export function SecuritySettings() {
  const { session, state } = useSession();
  const router = useRouter();
  const [error, setError] = useState<string>();
  if (state.status !== 'unlocked') return null;

  async function run(action: Promise<void>, message: string) {
    setError(undefined);
    try {
      await action;
    } catch {
      setError(message);
    }
  }

  return (
    <>
      <Card>
        <AppText variant="heading">Entsperren</AppText>
        <SwitchRow
          label="Mit Biometrie entsperren"
          value={state.biometricsEnabled}
          disabled={!state.biometricsAvailable && !state.biometricsEnabled}
          onChange={(enabled) =>
            run(session.setBiometrics(enabled), 'Die Biometrie wurde nicht geändert.')
          }
        />
        <AppText variant="caption" color="textMuted">
          {state.biometricsAvailable
            ? 'Wer sein Gesicht oder seinen Finger auf diesem Gerät registriert hat, kann die App öffnen. Dein Passwort funktioniert weiterhin.'
            : 'Auf diesem Gerät ist keine ausreichend sichere Biometrie eingerichtet.'}
        </AppText>
        {error && <AppText color="expense">{error}</AppText>}
        <Button
          label="Passwort ändern"
          variant="secondary"
          onPress={() => router.push('/passwort-aendern')}
        />
        <Button
          label="Schlüssel erneuern"
          variant="ghost"
          onPress={() => router.push('/schluessel-wechseln')}
        />
      </Card>
      <Card accessibilityRole="radiogroup">
        <AppText variant="heading">Automatisch sperren</AppText>
        <AppText variant="caption" color="textMuted">
          Gilt, sobald du FinanzPilot verlässt. Nach einem Neustart der App ist immer gesperrt.
        </AppText>
        {autoLockOptions.map((seconds) => (
          <ChoiceRow
            key={seconds}
            label={autoLockLabels[seconds]}
            selected={state.autoLock === seconds}
            onPress={() =>
              run(session.setAutoLock(seconds), 'Die Einstellung wurde nicht gespeichert.')
            }
          />
        ))}
        <Button label="Jetzt sperren" variant="secondary" onPress={() => void session.lock()} />
      </Card>
    </>
  );
}
