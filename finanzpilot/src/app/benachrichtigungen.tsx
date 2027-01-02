import { useState } from 'react';

import { updateReminders } from '@/bookkeeping/activity';
import { useAction } from '@/bookkeeping/use-action';
import { useLoaded } from '@/bookkeeping/use-loaded';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { FormScreen } from '@/components/form-screen';
import { SwitchRow } from '@/components/setting-row';
import type { NotificationPreferences } from '@/database/settings-repository';
import { requestPermission } from '@/notifications/system';
import type { Session } from '@/session/session';
import { useSession } from '@/session/session-provider';

const loadPreferences = (session: Session) => session.settings().getNotifications();

export default function NotificationsScreen() {
  const { session } = useSession();
  const { data, failed, reload } = useLoaded(loadPreferences);
  const { busy, error, run } = useAction();
  const [denied, setDenied] = useState(false);

  function change(next: NotificationPreferences) {
    void run(async () => {
      setDenied(false);
      if (next.enabled && !data?.enabled && !(await session.duringSystemDialog(requestPermission))) {
        setDenied(true);
        return;
      }
      await session.settings().setNotifications(next);
      await updateReminders(session, {
        recurring: await session.recurring().list(),
        transactions: await session.transactions().list(),
      });
      await reload();
    }, 'Die Einstellung wurde nicht gespeichert.');
  }

  return (
    <FormScreen>
      {failed && <AppText color="expense">Die Einstellungen konnten nicht geladen werden.</AppText>}
      {data && (
        <Card>
          <SwitchRow
            label="Mitteilungen erlauben"
            value={data.enabled}
            disabled={busy}
            onChange={(enabled) => change({ ...data, enabled })}
          />
          <SwitchRow
            label="Morgens an feste Zahlungen erinnern"
            value={data.enabled && data.reminders}
            disabled={busy || !data.enabled}
            onChange={(reminders) => change({ ...data, reminders })}
          />
          {denied && (
            <AppText color="expense">
              Dein Gerät erlaubt FinanzPilot keine Mitteilungen. Du kannst das in den Einstellungen des Geräts ändern.
            </AppText>
          )}
          {error && <AppText color="expense">{error}</AppText>}
        </Card>
      )}
      <Card>
        <AppText variant="heading">So sieht eine Mitteilung aus</AppText>
        <AppText variant="bodyStrong">FinanzPilot</AppText>
        <AppText>Neue Aktivität vorhanden. Öffne FinanzPilot, um sie anzusehen.</AppText>
        <AppText variant="caption" color="textMuted">
          Beträge, Namen und Konten stehen nie in einer Mitteilung. Was los ist, siehst du erst nach dem Entsperren
          unter Neuigkeiten.
        </AppText>
      </Card>
      <AppText variant="caption" color="textMuted">
        Solange FinanzPilot gesperrt ist, kann die App deine Daten nicht lesen. Sie prüft Budgets, Zahlungen und
        Umsätze deshalb beim Öffnen und plant Erinnerungen für bis zu 60 Tage im Voraus.
      </AppText>
    </FormScreen>
  );
}
