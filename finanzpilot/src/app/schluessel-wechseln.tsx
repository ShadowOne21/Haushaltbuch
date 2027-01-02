import { useRouter } from 'expo-router';
import { useState } from 'react';

import { useAction } from '@/bookkeeping/use-action';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { PasswordField } from '@/components/password-field';
import { useSession } from '@/session/session-provider';
import { formatWait, useWait } from '@/session/use-wait';

export default function RotateKeyScreen() {
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, setError, run } = useAction();
  const [password, setPassword] = useState('');
  const wait = useWait(session);

  function rotate() {
    void run(async () => {
      const status = await session.rotateKey(password);
      if (status === 'unlocked') {
        router.back();
        return;
      }
      if (status === 'wrong-password') setError('Das Passwort ist falsch.');
      await wait.refresh();
    }, 'Das Erneuern hat nicht geklappt. Deine Daten sind noch da. Sperre die App und entsperre sie mit deinem Passwort.');
  }

  return (
    <FormScreen>
      <AppText color="textMuted">
        FinanzPilot erzeugt einen neuen Schlüssel und verschlüsselt deine ganze Datenbank damit neu. Das ist sinnvoll,
        wenn jemand anderes Zugriff auf dein Gerät hatte. Dein Master-Passwort bleibt gleich.
      </AppText>
      <PasswordField
        label="Master-Passwort"
        kind="current"
        value={password}
        onChangeText={setPassword}
        editable={!busy}
        error={
          wait.ms > 0 ? `Zu viele Fehlversuche. Nächster Versuch in ${formatWait(wait.ms)}.` : error
        }
      />
      <Button
        label={busy ? 'Wird erneuert …' : 'Schlüssel erneuern'}
        disabled={busy || password === '' || wait.ms > 0}
        onPress={rotate}
      />
    </FormScreen>
  );
}
