import { useState } from 'react';

import { AppText } from '@/components/app-text';
import { BrandMark } from '@/components/brand-mark';
import { Card } from '@/components/card';
import { FormScreen } from '@/components/form-screen';
import { NewPasswordForm } from '@/components/new-password-form';
import { useSession } from '@/session/session-provider';

export default function SetupScreen() {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(password: string) {
    setBusy(true);
    setFailed(false);
    try {
      await session.setup(password);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <FormScreen fullScreen>
      <BrandMark />
      <AppText variant="title">Willkommen bei FinanzPilot</AppText>
      <AppText color="textMuted">
        Lege ein Master-Passwort fest. Damit werden deine Finanzdaten auf diesem Gerät verschlüsselt.
      </AppText>
      <Card>
        <AppText variant="bodyStrong">Merke dir das Passwort gut</AppText>
        <AppText color="textMuted">
          Es wird nirgends gespeichert und lässt sich nicht zurücksetzen. Ohne das Passwort sind
          deine Daten verloren.
        </AppText>
      </Card>
      <NewPasswordForm
        submitLabel="Passwort festlegen"
        busyLabel="Wird eingerichtet …"
        busy={busy}
        onSubmit={submit}
      />
      {failed && (
        <AppText color="expense">Das Einrichten hat nicht geklappt. Versuche es erneut.</AppText>
      )}
    </FormScreen>
  );
}
