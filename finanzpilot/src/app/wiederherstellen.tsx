import { AppText } from '@/components/app-text';
import { FormScreen } from '@/components/form-screen';
import { ResetCard } from '@/components/reset-card';

export default function UnrecoverableScreen() {
  return (
    <FormScreen fullScreen>
      <AppText variant="title">Schlüssel nicht gefunden</AppText>
      <AppText color="textMuted">
        Auf diesem Gerät liegen verschlüsselte Daten, aber der passende Schlüssel fehlt. Das passiert
        zum Beispiel, wenn ein neues Telefon aus einem Systembackup eingerichtet wurde.
      </AppText>
      <ResetCard />
    </FormScreen>
  );
}
