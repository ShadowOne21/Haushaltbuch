import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useLedger } from '@/bookkeeping/use-ledger';
import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { Icon } from '@/components/icon';
import { TabScreen } from '@/components/tab-screen';
import { accountKinds, type Account } from '@/domain/accounts';
import { today } from '@/domain/date';
import { balanceOf } from '@/domain/transactions';
import { minTouchSize, spacing } from '@/theme/tokens';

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

function AccountList({ accounts }: { accounts: { account: Account; balance: number }[] }) {
  const router = useRouter();
  return (
    <Card>
      {accounts.map(({ account: { id, name, kind, bankName }, balance }) => (
        <Pressable
          key={id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/konto', params: { id: String(id) } })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
          <Icon name={accountKinds[kind].icon} color="primary" />
          <View style={styles.text}>
            <AppText variant="bodyStrong">{name}</AppText>
            <AppText variant="caption" color="textMuted">
              {[accountKinds[kind].label, bankName].filter(Boolean).join(' · ')}
            </AppText>
          </View>
          <Amount cents={balance} color={balance < 0 ? 'expense' : 'text'} />
        </Pressable>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: minTouchSize + spacing.sm },
  pressed: { opacity: 0.6 },
  text: { flex: 1 },
});
