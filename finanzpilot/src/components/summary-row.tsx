import { StyleSheet, View } from 'react-native';

import type { Cents } from '@/domain/money';
import { spacing } from '@/theme/tokens';

import { Amount } from './amount';
import { AppText } from './app-text';

type SummaryRowProps = { label: string; cents: Cents; signed?: boolean };

export function SummaryRow({ label, cents, signed }: SummaryRowProps) {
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
});
