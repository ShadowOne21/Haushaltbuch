import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { TransactionList } from '@/bookkeeping/transaction-list';
import { useLedger } from '@/bookkeeping/use-ledger';
import { ActionRow } from '@/components/action-row';
import { AppText } from '@/components/app-text';
import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';
import { WealthCard } from '@/components/wealth-card';
import { monthOf, today } from '@/domain/date';
import { balanceOf, inMonth, totalsOf } from '@/domain/transactions';
import { spacing } from '@/theme/tokens';

const RECENT = 5;

export default function OverviewScreen() {
  const router = useRouter();
  const { ledger, failed } = useLedger();
  const { accounts = [], transactions = [] } = ledger ?? {};
  const booked = transactions.filter(({ date }) => date <= today());
  const { income, expenses } = totalsOf(inMonth(booked, monthOf(today())));
  const total = accounts.reduce((sum, account) => sum + balanceOf(account, booked, today()), 0);

  return (
    <TabScreen title="Übersicht">
      <WealthCard total={total} income={income} expenses={expenses} />
      {failed && <AppText color="expense">Deine Daten konnten nicht geladen werden.</AppText>}
      {ledger && accounts.length === 0 && (
        <ActionRow
          icon={{ ios: 'building.columns', android: 'account_balance' }}
          title="Erstes Konto anlegen"
          description="Damit FinanzPilot dein Vermögen berechnen kann"
          onPress={() => router.push('/konto-bearbeiten')}
        />
      )}
      <ActionRow
        icon={{ ios: 'plus', android: 'add' }}
        title="Neue Buchung"
        description="Einnahme, Ausgabe oder Umbuchung"
        onPress={() => router.push('/buchung')}
      />
      <ActionRow
        icon={{ ios: 'camera', android: 'photo_camera' }}
        title="Quittung fotografieren"
        description="Wird auf deinem Gerät ausgelesen"
        onPress={() => router.push('/quittung-scannen')}
      />
      <ActionRow
        icon={{ ios: 'sparkles', android: 'auto_awesome' }}
        title="Frag den Assistenten"
        description="Zu deinem Geld und allen anderen Themen"
        onPress={() => router.push('/chat')}
      />
      {ledger && booked.length > 0 && (
        <View style={styles.list}>
          <AppText variant="heading">Letzte Buchungen</AppText>
          <TransactionList transactions={booked.slice(0, RECENT)} ledger={ledger} />
        </View>
      )}
      {ledger && booked.length === 0 && (
        <EmptyState
          icon={{ ios: 'chart.bar', android: 'bar_chart' }}
          title="Noch keine Buchungen"
          description="Sobald du etwas buchst, siehst du hier, wie dein Monat läuft."
        />
      )}
    </TabScreen>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });
