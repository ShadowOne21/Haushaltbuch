import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { useSession } from '@/session/session-provider';

export default function StartErrorScreen() {
  const { session } = useSession();
  return (
    <FormScreen fullScreen>
      <AppText variant="title">Start fehlgeschlagen</AppText>
      <AppText color="textMuted">
        FinanzPilot konnte den geschützten Speicher des Geräts nicht lesen. Deine Daten sind
        unverändert.
      </AppText>
      <Button label="Erneut versuchen" onPress={() => void session.start()} />
    </FormScreen>
  );
}
