import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TransactionList } from '@/bookkeeping/transaction-list';
import { useLedger } from '@/bookkeeping/use-ledger';
import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { IconButton } from '@/components/icon-button';
import { SwitchRow } from '@/components/setting-row';
import { TabScreen } from '@/components/tab-screen';
import { TextField } from '@/components/text-field';
import { categoryLabel } from '@/domain/categories';
import { formatMonth, monthOf, shiftMonth, today } from '@/domain/date';
import { expensesByCategory, inMonth, totalsOf, type Transaction } from '@/domain/transactions';
import { spacing } from '@/theme/tokens';

export default function TransactionsScreen() {
  const router = useRouter();
  const { ledger, failed } = useLedger();
  const [month, setMonth] = useState(() => monthOf(today()));
  const [search, setSearch] = useState('');
  const [onlyUnknown, setOnlyUnknown] = useState(false);

  const { transactions = [], categories = [] } = ledger ?? {};
  const query = search.trim().toLowerCase();
  const isUnknown = ({ kind, categoryId }: Transaction) => kind !== 'transfer' && categoryId === null;
  const unknown = transactions.filter(isUnknown).length;
  const filtering = query !== '' || (onlyUnknown && unknown > 0);
  const inThisMonth = inMonth(transactions, month);
  const shown = filtering
    ? transactions.filter(
        (item) =>
          (!onlyUnknown || isUnknown(item)) &&
          [item.description, item.note ?? '', item.kind === 'transfer' ? '' : categoryLabel(categories, item.categoryId)].some(
            (text) => text.toLowerCase().includes(query),
          ),
      )
    : inThisMonth;
  const { income, expenses } = totalsOf(inThisMonth);

  return (
    <TabScreen title="Buchungen">
      <Button label="Neue Buchung" onPress={() => router.push('/buchung')} />
      <Button
        label="Quittung fotografieren"
        variant="secondary"
        onPress={() => router.push('/quittung-scannen')}
      />
      {failed && <AppText color="expense">Die Buchungen konnten nicht geladen werden.</AppText>}
      {ledger && transactions.length === 0 && (
        <EmptyState
          icon={{ ios: 'list.bullet', android: 'receipt_long' }}
          title="Noch keine Buchungen"
          description="Trage eine Buchung ein, fotografiere eine Quittung oder importiere Umsätze deiner Bank unter Konten."
        />
      )}
      {ledger && transactions.length > 0 && (
        <>
          <TextField label="Suche" placeholder="Name, Notiz oder Kategorie" value={search} onChangeText={setSearch} />
          {unknown > 0 && (
            <SwitchRow
              label={`Nur ohne Kategorie (${unknown})`}
              value={onlyUnknown}
              onChange={setOnlyUnknown}
            />
          )}
          {!filtering && (
            <Card>
              <View style={styles.month}>
                <IconButton
                  icon={{ ios: 'chevron.left', android: 'chevron_left' }}
                  label="Vorheriger Monat"
                  onPress={() => setMonth(shiftMonth(month, -1))}
                />
                <AppText variant="heading" style={styles.monthName}>
                  {formatMonth(month)}
                </AppText>
                <IconButton
                  icon={{ ios: 'chevron.right', android: 'chevron_right' }}
                  label="Nächster Monat"
                  onPress={() => setMonth(shiftMonth(month, 1))}
                />
              </View>
              <SummaryRow label="Einnahmen" cents={income} />
              <SummaryRow label="Ausgaben" cents={expenses} />
              <SummaryRow label="Übrig" cents={income - expenses} signed />
            </Card>
          )}
          {!filtering && inThisMonth.some(({ kind }) => kind === 'expense' || kind === 'refund') && (
            <Card>
              <AppText variant="heading">Ausgaben nach Kategorie</AppText>
              {expensesByCategory(inThisMonth, categories).map(({ categoryId, cents }) => (
                <SummaryRow
                  key={categoryId ?? 'unknown'}
                  label={categoryLabel(categories, categoryId)}
                  cents={cents}
                />
              ))}
            </Card>
          )}
          {shown.length > 0 ? (
            <TransactionList key={filtering ? 'search' : month} transactions={shown} ledger={ledger} />
          ) : (
            <AppText color="textMuted">
              {filtering ? 'Dazu gibt es keine Buchung.' : 'In diesem Monat gibt es keine Buchung.'}
            </AppText>
          )}
        </>
      )}
    </TabScreen>
  );
}

function SummaryRow({ label, cents, signed }: { label: string; cents: number; signed?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText style={styles.label}>{label}</AppText>
      <Amount cents={cents} signed={signed} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  label: { flex: 1 },
  month: { flexDirection: 'row', alignItems: 'center' },
  monthName: { flex: 1, textAlign: 'center' },
});
