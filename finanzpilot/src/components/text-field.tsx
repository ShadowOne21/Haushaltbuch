import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { minTouchSize, radius, spacing, typography } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { AppText } from './app-text';

type TextFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  error?: string;
} & Pick<TextInputProps, 'keyboardType' | 'placeholder' | 'maxLength'>;

export function TextField({ label, error, ...inputProps }: TextFieldProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.field}>
      <AppText variant="bodyStrong">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: error ? colors.expense : colors.textMuted,
          },
        ]}
        {...inputProps}
      />
      {error && (
        <AppText accessibilityLiveRegion="polite" variant="caption" color="expense">
          {error}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  input: {
    minHeight: minTouchSize,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    fontSize: typography.body.fontSize,
  },
});
