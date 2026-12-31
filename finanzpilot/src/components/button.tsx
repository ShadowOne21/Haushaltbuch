import { Pressable, StyleSheet } from 'react-native';

import { minTouchSize, radius, spacing, type ThemeColors } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { AppText } from './app-text';

const variants = {
  primary: { background: 'primary', label: 'onPrimary' },
  secondary: { background: 'primarySoft', label: 'primary' },
  ghost: { background: 'background', label: 'primary' },
  danger: { background: 'expense', label: 'surface' },
} as const satisfies Record<string, Record<'background' | 'label', keyof ThemeColors>>;

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: keyof typeof variants;
  disabled?: boolean;
};

export function Button({ label, onPress, variant = 'primary', disabled = false }: ButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: colors[variants[variant].background],
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
      ]}>
      <AppText variant="bodyStrong" color={variants[variant].label}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: minTouchSize,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
