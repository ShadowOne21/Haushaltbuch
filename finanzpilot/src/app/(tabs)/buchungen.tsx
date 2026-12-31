import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ActionRow } from '@/components/action-row';
import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';
import { expenseCategories } from '@/domain/categories';
import { formatDate, today } from '@/domain/date';
import { formatEuro } from '@/domain/money';
import { byCategory, inMonthOf } from '@/receipts/summary';
import { useReceipts } from '@/receipts/use-receipts';
import { spacing } from '@/theme/tokens';

export default function TransactionsScreen() {
  const router = useRouter();
  const { receipts, failed } = useReceipts();
  const month = byCategory(inMonthOf(receipts, today()));

  return (
    <TabScreen title="Buchungen">
      <Button label="Quittung fotografieren" onPress={() => router.push('/quittung-scannen')} />
      {failed && <AppText color="expense">Die Quittungen konnten nicht geladen werden.</AppText>}
      {receipts.length === 0 && !failed && (
        <EmptyState
          icon={{ ios: 'list.bullet', android: 'receipt_long' }}
          title="Noch keine Buchungen"
          description="Fotografiere eine Quittung. FinanzPilot liest Händler, Datum und Betrag aus und schlägt eine Kategorie vor."
        />
      )}
      {month.length > 0 && (
        <Card>
          <AppText variant="heading">Dieser Monat</AppText>
          {month.map(({ category, cents }) => (
            <View key={category} style={styles.row}>
              <AppText style={styles.label}>{expenseCategories[category].label}</AppText>
              <Amount cents={cents} />
            </View>
          ))}
        </Card>
      )}
      {receipts.length > 0 && (
        <View style={styles.list}>
          <AppText variant="heading">Quittungen</AppText>
          {receipts.map(({ id, merchant, cents, date, category }) => (
            <ActionRow
              key={id}
              icon={expenseCategories[category].icon}
              title={`${merchant} · ${formatEuro(cents)}`}
              description={`${formatDate(date)} · ${expenseCategories[category].label}`}
              onPress={() => router.push({ pathname: '/quittung', params: { id: String(id) } })}
            />
          ))}
        </View>
      )}
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  label: { flex: 1 },
  list: { gap: spacing.md },
});
