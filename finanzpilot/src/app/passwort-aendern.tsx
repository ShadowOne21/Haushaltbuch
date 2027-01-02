import { useRouter } from 'expo-router';
import { useState } from 'react';

import { AppText } from '@/components/app-text';
import { FormScreen } from '@/components/form-screen';
import { NewPasswordForm } from '@/components/new-password-form';
import { PasswordField } from '@/components/password-field';
import { useSession } from '@/session/session-provider';
import { formatWait, useWait } from '@/session/use-wait';

export default function ChangePasswordScreen() {
  const { session } = useSession();
  const router = useRouter();
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const wait = useWait(session);

  async function submit(next: string) {
    setBusy(true);
    setError(undefined);
    try {
      const status = await session.changePassword(current, next);
      if (status === 'unlocked') {
        router.back();
        return;
      }
      if (status === 'wrong-password') setError('Das aktuelle Passwort ist falsch.');
    } catch {
      setError('Das Ändern hat nicht geklappt. Dein bisheriges Passwort gilt weiter.');
    }
    await wait.refresh();
    setBusy(false);
  }

  return (
    <FormScreen>
      <AppText color="textMuted">
        Danach gilt nur noch das neue Passwort. Es lässt sich nicht zurücksetzen.
      </AppText>
      <NewPasswordForm
        submitLabel="Passwort ändern"
        busyLabel="Wird geändert …"
        busy={busy || wait.ms > 0}
        onSubmit={submit}>
        <PasswordField
          label="Aktuelles Passwort"
          kind="current"
          value={current}
          onChangeText={setCurrent}
          editable={!busy}
          error={
            wait.ms > 0
              ? `Zu viele Fehlversuche. Nächster Versuch in ${formatWait(wait.ms)}.`
              : error
          }
        />
      </NewPasswordForm>
    </FormScreen>
  );
}
