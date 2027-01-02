import { useState } from 'react';

import { BackupError } from '@/backup/backup';
import { useAction } from '@/bookkeeping/use-action';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { NewPasswordForm } from '@/components/new-password-form';
import { PasswordField } from '@/components/password-field';
import { pickBackupFile, saveFile } from '@/csv/files';
import { StatementError } from '@/csv/read-statement';
import { today } from '@/domain/date';
import { useSession } from '@/session/session-provider';

export default function BackupScreen() {
  const [mode, setMode] = useState<'create' | 'restore' | null>(null);
  return (
    <FormScreen>
      <AppText color="textMuted">
        Ein Backup enthält deine Konten, Buchungen, Kategorien, Regeln, Budgets, Sparziele und Einstellungen. Es ist mit
        einem eigenen Passwort verschlüsselt und lässt sich auf Android und iPhone wiederherstellen.
      </AppText>
      {mode !== 'restore' && <Create open={mode === 'create'} onOpen={() => setMode('create')} />}
      {mode !== 'create' && <Restore open={mode === 'restore'} onOpen={() => setMode('restore')} />}
      {mode && <Button label="Zurück zur Auswahl" variant="ghost" onPress={() => setMode(null)} />}
    </FormScreen>
  );
}

type SectionProps = { open: boolean; onOpen: () => void };

function Create({ open, onOpen }: SectionProps) {
  const { session } = useSession();
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  if (!open) return <Button label="Backup erstellen" onPress={onOpen} />;

  function create(password: string) {
    setSaved(false);
    void run(async () => {
      const file = await session.createBackup(password);
      setSaved(
        await session.duringSystemDialog(() =>
          saveFile(`FinanzPilot-${today()}.fpbackup`, 'application/octet-stream', file),
        ),
      );
    }, 'Das Backup wurde nicht gespeichert.');
  }

  return (
    <>
      <Card>
        <AppText variant="bodyStrong">Merke dir das Backup-Passwort</AppText>
        <AppText color="textMuted">
          Ohne das Passwort lässt sich das Backup nicht öffnen. Der Zugang zu deiner Bank ist nicht enthalten, den
          richtest du auf einem neuen Gerät wieder ein.
        </AppText>
      </Card>
      <NewPasswordForm submitLabel="Backup speichern" busyLabel="Wird erstellt …" busy={busy} onSubmit={create} />
      {error && <AppText color="expense">{error}</AppText>}
      {saved && <AppText color="income">Das Backup ist gespeichert.</AppText>}
    </>
  );
}

function Restore({ open, onOpen }: SectionProps) {
  const { session } = useSession();
  const { busy, error, setError, run } = useAction();
  const [file, setFile] = useState<Uint8Array | null>(null);
  const [password, setPassword] = useState('');
  const [restored, setRestored] = useState(false);
  if (!open) return <Button label="Backup wiederherstellen" variant="secondary" onPress={onOpen} />;

  const attempt = (task: () => Promise<void>, message: string) =>
    void run(async () => {
      try {
        await task();
      } catch (reason) {
        if (!(reason instanceof BackupError || reason instanceof StatementError)) throw reason;
        setError(reason.message);
      }
    }, message);

  if (restored) {
    return (
      <Card>
        <AppText variant="heading">Backup wiederhergestellt</AppText>
        <AppText>Deine Daten sind da. Auf diesem Gerät gilt weiter dein bisheriges Master-Passwort.</AppText>
      </Card>
    );
  }
  return (
    <>
      <AppText color="expense">Das Wiederherstellen ersetzt alle Daten, die jetzt in FinanzPilot stehen.</AppText>
      <Button
        label={file ? 'Andere Datei wählen' : 'Datei auswählen'}
        variant="secondary"
        disabled={busy}
        onPress={() =>
          attempt(async () => {
            const picked = await session.duringSystemDialog(pickBackupFile);
            if (picked) setFile(picked);
          }, 'Die Datei konnte nicht gelesen werden.')
        }
      />
      {file && (
        <>
          <PasswordField
            label="Backup-Passwort"
            kind="current"
            value={password}
            onChangeText={setPassword}
            editable={!busy}
          />
          <ConfirmButton
            label={busy ? 'Wird wiederhergestellt …' : 'Wiederherstellen'}
            confirmLabel="Ja, alle jetzigen Daten ersetzen"
            disabled={busy || password === ''}
            onConfirm={() =>
              attempt(async () => {
                await session.restoreBackup(file, password);
                setRestored(true);
              }, 'Das Backup wurde nicht wiederhergestellt. Es wurde nichts verändert.')
            }
          />
        </>
      )}
      {error && <AppText color="expense">{error}</AppText>}
    </>
  );
}
