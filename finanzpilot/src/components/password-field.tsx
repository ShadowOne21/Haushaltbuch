import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { minTouchSize, radius, spacing, typography } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { AppText } from './app-text';
import { IconButton } from './icon-button';

type PasswordFieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  /** Neues Passwort oder vorhandenes, damit Passwortmanager richtig helfen. */
  kind: 'new' | 'current';
  hint?: string;
  error?: string;
} & Pick<TextInputProps, 'autoFocus' | 'onSubmitEditing' | 'returnKeyType' | 'editable'>;

export function PasswordField({ label, kind, hint, error, ...inputProps }: PasswordFieldProps) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.field}>
      <AppText variant="bodyStrong">{label}</AppText>
      <View
        style={[
          styles.inputRow,
          { backgroundColor: colors.surface, borderColor: error ? colors.expense : colors.textMuted },
        ]}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize="none"
          autoComplete={kind === 'new' ? 'new-password' : 'current-password'}
          autoCorrect={false}
          secureTextEntry={!visible}
          style={[styles.input, { color: colors.text }]}
          textContentType={kind === 'new' ? 'newPassword' : 'password'}
          {...inputProps}
        />
        <IconButton
          icon={
            visible
              ? { ios: 'eye.slash', android: 'visibility_off' }
              : { ios: 'eye', android: 'visibility' }
          }
          label={visible ? `${label} verbergen` : `${label} anzeigen`}
          onPress={() => setVisible(!visible)}
        />
      </View>
      {(error ?? hint) && (
        <AppText
          accessibilityLiveRegion="polite"
          variant="caption"
          color={error ? 'expense' : 'textMuted'}>
          {error ?? hint}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchSize,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  input: {
    flex: 1,
    alignSelf: 'stretch',
    paddingHorizontal: spacing.md,
    fontSize: typography.body.fontSize,
  },
});
