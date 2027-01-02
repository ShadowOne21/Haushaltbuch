import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AccountList } from '@/bookkeeping/account-list';
import { useLedger } from '@/bookkeeping/use-ledger';
import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';
import { today } from '@/domain/date';
import { balanceOf } from '@/domain/transactions';
import { spacing } from '@/theme/tokens';

export default function AccountsScreen() {
  const router = useRouter();
  const { ledger, failed } = useLedger();
  const accounts = (ledger?.accounts ?? []).map((account) => ({
    account,
    balance: balanceOf(account, ledger?.transactions ?? [], today()),
  }));
  const active = accounts.filter(({ account }) => !account.archived);
  const archived = accounts.filter(({ account }) => account.archived);

  return (
    <TabScreen title="Konten">
      {failed && <AppText color="expense">Die Konten konnten nicht geladen werden.</AppText>}
      {ledger && accounts.length === 0 && (
        <EmptyState
          icon={{ ios: 'creditcard', android: 'account_balance_wallet' }}
          title="Noch keine Konten"
          description="Lege dein Girokonto, Sparkonto, deine Kreditkarte oder dein Bargeld an. Danach kannst du Umsätze deiner Bank als CSV-Datei importieren."
        />
      )}
      {accounts.length > 0 && (
        <Card>
          <AppText color="textMuted">Vermögen insgesamt</AppText>
          <Amount cents={accounts.reduce((sum, { balance }) => sum + balance, 0)} variant="title" />
        </Card>
      )}
      {active.length > 0 && <AccountList accounts={active} />}
      <Button label="Konto anlegen" onPress={() => router.push('/konto-bearbeiten')} />
      {archived.length > 0 && (
        <View style={styles.section}>
          <AppText variant="heading">Archiviert</AppText>
          <AccountList accounts={archived} />
        </View>
      )}
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
});
