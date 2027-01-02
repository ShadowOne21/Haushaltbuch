import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { Icon } from '@/components/icon';
import { accountKinds, type Account } from '@/domain/accounts';
import { minTouchSize, spacing } from '@/theme/tokens';

export function AccountList({ accounts }: { accounts: { account: Account; balance: number }[] }) {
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
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: minTouchSize + spacing.sm },
  pressed: { opacity: 0.6 },
  text: { flex: 1 },
});
