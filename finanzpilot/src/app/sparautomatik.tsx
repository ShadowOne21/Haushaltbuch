import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAction } from '@/bookkeeping/use-action';
import { loadSavings, useSavings } from '@/bookkeeping/use-savings';
import { ActionRow } from '@/components/action-row';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { FormScreen } from '@/components/form-screen';
import { SwitchRow } from '@/components/setting-row';
import { formatDate, today } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { intervals } from '@/domain/recurring';
import { proposeTransfers, type SavingsRule, type TransferIntent } from '@/domain/savings';
import { useSession } from '@/session/session-provider';
import { spacing } from '@/theme/tokens';

const CLOSED_SHOWN = 10;

const closedLabels: Partial<Record<TransferIntent['status'], string>> = {
  done: 'überwiesen',
  cancelled: 'verworfen',
};

export default function SavingsScreen() {
  const router = useRouter();
  const { session } = useSession();
  const { savings, failed, reload } = useSavings();
  const { busy, error, run } = useAction();
  const accountName = (id: number) => savings?.accounts.find((account) => account.id === id)?.name ?? '';
  const open = savings?.intents.filter(({ status }) => status === 'draft' || status === 'confirmed') ?? [];
  const closed = savings?.intents.filter(({ status }) => status in closedLabels).slice(0, CLOSED_SHOWN) ?? [];

  function setActive(rule: SavingsRule, active: boolean) {
    void run(async () => {
      await session.savings().updateRule({ ...rule, active });
      if (active) await session.savings().addIntents(proposeTransfers(await loadSavings(session), today()));
      await reload();
    }, 'Die Regel wurde nicht geändert.');
  }

  return (
    <FormScreen>
      <AppText color="textMuted">
        FinanzPilot schlägt vor, wann du wie viel zur Seite legst. Überwiesen wird nichts von selbst: Du prüfst jeden
        Vorschlag und überweist in deiner Banking-App.
      </AppText>
      {failed && <AppText color="expense">Die Sparautomatik konnte nicht geladen werden.</AppText>}
      {error && <AppText color="expense">{error}</AppText>}

      {open.length > 0 && <AppText variant="heading">Offene Vorschläge</AppText>}
      {open.map(({ id, cents, sourceAccountId, targetAccountId, status }) => (
        <ActionRow
          key={id}
          icon={{ ios: 'banknote', android: 'savings' }}
          title={`${formatEuro(cents)} zur Seite legen`}
          description={`${accountName(sourceAccountId)} nach ${accountName(targetAccountId)}${
            status === 'confirmed' ? ', wartet auf deine Überweisung' : ''
          }`}
          onPress={() => router.push({ pathname: '/ueberweisung', params: { id: String(id) } })}
        />
      ))}

      {savings && savings.rules.length > 0 && <AppText variant="heading">Sparregeln</AppText>}
      {savings?.rules.map((rule) => (
        <Card key={rule.id}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/sparregel', params: { id: String(rule.id) } })}
            style={({ pressed }) => pressed && styles.pressed}>
            <AppText variant="bodyStrong">{describeRule(rule)}</AppText>
            <AppText variant="caption" color="textMuted">
              {accountName(rule.sourceAccountId)} nach {accountName(rule.targetAccountId)}, mindestens{' '}
              {formatEuro(rule.reserveCents)} bleiben
            </AppText>
          </Pressable>
          <SwitchRow
            label="Eingeschaltet"
            value={rule.active}
            disabled={busy}
            onChange={(active) => setActive(rule, active)}
          />
        </Card>
      ))}

      {savings &&
        (savings.accounts.filter(({ archived }) => !archived).length < 2 ? (
          <AppText>Lege zuerst zwei Konten an, zum Beispiel dein Girokonto und ein Tagesgeldkonto.</AppText>
        ) : (
          <Button label="Sparregel anlegen" onPress={() => router.push('/sparregel')} />
        ))}

      {closed.length > 0 && (
        <View style={styles.closed}>
          <AppText variant="heading">Erledigt</AppText>
          {closed.map(({ id, cents, createdOn, status }) => (
            <AppText key={id} variant="caption" color="textMuted">
              {formatDate(createdOn)}: {formatEuro(cents)} {closedLabels[status]}
            </AppText>
          ))}
        </View>
      )}
    </FormScreen>
  );
}

function describeRule({ kind, cents, percent, interval }: SavingsRule): string {
  if (kind === 'fixed') return `${formatEuro(cents ?? 0)} ${intervals[interval].label.toLowerCase()}`;
  if (kind === 'salary') return `${percent} % nach jedem Gehaltseingang`;
  return `${percent} % vom Überschuss, ${intervals[interval].label.toLowerCase()}`;
}

const styles = StyleSheet.create({ pressed: { opacity: 0.6 }, closed: { gap: spacing.sm } });
