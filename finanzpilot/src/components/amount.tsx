import { StyleSheet } from 'react-native';

import { formatEuro, type Cents } from '@/domain/money';
import type { typography } from '@/theme/tokens';

import { AppText } from './app-text';

type AmountProps = {
  cents: Cents;
  variant?: keyof typeof typography;
  /** Färbt nach Vorzeichen und zeigt auch das Plus, für Zu- und Abgänge. */
  signed?: boolean;
};

export function Amount({ cents, variant = 'bodyStrong', signed = false }: AmountProps) {
  const color = !signed || cents === 0 ? 'text' : cents > 0 ? 'income' : 'expense';
  return (
    <AppText variant={variant} color={color} style={styles.amount}>
      {formatEuro(cents, { showPlus: signed })}
    </AppText>
  );
}

const styles = StyleSheet.create({
  amount: { fontVariant: ['tabular-nums'] },
});
