import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Icon } from '@/components/icon';
import { categoryIcon, categoryLabel } from '@/domain/categories';
import { formatDate, today } from '@/domain/date';
import { effectOn, type Transaction } from '@/domain/transactions';
import { minTouchSize, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import type { Ledger } from './use-ledger';

const PAGE = 50;

type TransactionListProps = {
  transactions: Transaction[];
  ledger: Ledger;
  /** Zeigt Beträge aus Sicht dieses Kontos. */
  accountId?: number;
};

export function TransactionList({ transactions, ledger, accountId }: TransactionListProps) {
  const [limit, setLimit] = useState(PAGE);
  return (
    <Card style={styles.card}>
      {transactions.slice(0, limit).map((transaction) => (
        <TransactionRow key={transaction.id} transaction={transaction} ledger={ledger} accountId={accountId} />
      ))}
      {transactions.length > limit && (
        <Button label="Mehr anzeigen" variant="secondary" onPress={() => setLimit(limit + PAGE)} />
      )}
    </Card>
  );
}

function TransactionRow({
  transaction,
  ledger: { accounts, categories },
  accountId,
}: { transaction: Transaction } & Pick<TransactionListProps, 'ledger' | 'accountId'>) {
  const { colors } = useTheme();
  const router = useRouter();
  const { id, kind, cents, date, description, categoryId } = transaction;
  const isTransfer = kind === 'transfer';
  const accountName = (wanted: number | null) => accounts.find((item) => item.id === wanted)?.name;
  const details = [
    formatDate(date),
    transaction.pending && 'vorgemerkt',
    !transaction.pending && date > today() && 'geplant',
    isTransfer
      ? `${accountName(transaction.accountId)} nach ${accountName(transaction.toAccountId)}`
      : categoryLabel(categories, categoryId),
    !isTransfer && accountId === undefined && accountName(transaction.accountId),
  ].filter(Boolean);
  const neutral = isTransfer && accountId === undefined;
  const signed =
    accountId !== undefined ? effectOn(transaction, accountId) : kind === 'expense' ? -cents : cents;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/buchung', params: { id: String(id) } })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
        <Icon
          name={
            isTransfer
              ? { ios: 'arrow.left.arrow.right', android: 'swap_horiz' }
              : categoryIcon(categories.find((item) => item.id === categoryId))
          }
          size={20}
          color="primary"
        />
      </View>
      <View style={styles.text}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {description}
        </AppText>
        <AppText variant="caption" color="textMuted">
          {details.join(' · ')}
        </AppText>
      </View>
      <Amount cents={signed} signed={!neutral} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60 },
  pressed: { opacity: 0.6 },
  badge: {
    width: minTouchSize - spacing.sm,
    height: minTouchSize - spacing.sm,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
});
