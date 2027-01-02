import { useState } from 'react';

import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { ConfirmButton } from '@/components/confirm-button';
import { exportCsv } from '@/csv/export-csv';
import { saveFile } from '@/csv/files';
import { today } from '@/domain/date';
import { useSession } from '@/session/session-provider';

import { useAction } from './use-action';

export function ExportCard() {
  const { session } = useSession();
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaved(false);
    const transactions = await session.transactions().list();
    const accounts = await session.accounts().list();
    const categories = await session.categories().list();
    const content = exportCsv(transactions, accounts, categories);
    setSaved(
      await session.duringSystemDialog(() => saveFile(`FinanzPilot-Buchungen-${today()}.csv`, 'text/csv', content)),
    );
  }

  return (
    <Card>
      <AppText variant="heading">Buchungen exportieren</AppText>
      <AppText color="textMuted">
        Speichert alle Buchungen als CSV-Datei für Excel und ähnliche Programme. Die Datei ist nicht verschlüsselt:
        Wer sie öffnen kann, sieht deine Buchungen.
      </AppText>
      {error && <AppText color="expense">{error}</AppText>}
      {saved && <AppText color="income">Die Datei ist gespeichert.</AppText>}
      <ConfirmButton
        label="CSV-Datei speichern"
        confirmLabel="Unverschlüsselt speichern"
        disabled={busy}
        onConfirm={() => void run(save, 'Die Datei wurde nicht gespeichert.')}
      />
    </Card>
  );
}
