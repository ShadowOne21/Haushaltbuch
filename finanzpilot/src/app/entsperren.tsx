import { useEffect, useRef, useState } from 'react';

import { AppText } from '@/components/app-text';
import { BrandMark } from '@/components/brand-mark';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { PasswordField } from '@/components/password-field';
import { ResetCard } from '@/components/reset-card';
import { useSession } from '@/session/session-provider';
import { formatWait, useWait } from '@/session/use-wait';

export default function UnlockScreen() {
  const { session, state } = useSession();
  const biometricsEnabled = state.status === 'locked' && state.biometricsEnabled;
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [forgotten, setForgotten] = useState(false);
  const wait = useWait(session);

  async function unlock() {
    if (busy || password === '') return;
    setBusy(true);
    setError(undefined);
    try {
      const failure = await session.unlock(password);
      if (failure?.status === 'wrong-password') setError('Das Passwort ist falsch.');
      if (failure) setPassword('');
    } catch {
      setError('Das Entsperren hat nicht geklappt. Versuche es erneut.');
    }
    await wait.refresh();
    setBusy(false);
  }

  async function unlockWithBiometrics() {
    setError(undefined);
    try {
      const unlocked = await session.unlockWithBiometrics();
      if (!unlocked) setError('Die Biometrie wurde geändert. Gib bitte dein Passwort ein.');
    } catch {
      // Abgebrochen oder nicht erkannt. Das Passwort bleibt als Weg offen.
    }
  }

  const prompted = useRef(false);
  useEffect(() => {
    if (!biometricsEnabled || prompted.current) return;
    prompted.current = true;
    void unlockWithBiometrics();
  });

  return (
    <FormScreen fullScreen>
      <BrandMark />
      <AppText variant="title">FinanzPilot ist gesperrt</AppText>
      <PasswordField
        label="Master-Passwort"
        kind="current"
        value={password}
        onChangeText={setPassword}
        editable={!busy && wait.ms === 0}
        onSubmitEditing={unlock}
        returnKeyType="done"
        error={
          wait.ms > 0
            ? `Zu viele Fehlversuche. Nächster Versuch in ${formatWait(wait.ms)}.`
            : error
        }
      />
      <Button
        label={busy ? 'Wird entsperrt …' : 'Entsperren'}
        disabled={busy || wait.ms > 0 || password === ''}
        onPress={unlock}
      />
      {biometricsEnabled && (
        <Button label="Mit Biometrie entsperren" variant="secondary" onPress={unlockWithBiometrics} />
      )}
      {forgotten ? (
        <ResetCard onCancel={() => setForgotten(false)} />
      ) : (
        <Button label="Passwort vergessen?" variant="ghost" onPress={() => setForgotten(true)} />
      )}
    </FormScreen>
  );
}
