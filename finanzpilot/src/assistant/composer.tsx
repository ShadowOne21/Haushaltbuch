import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/icon';
import { minTouchSize, radius, spacing, typography } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const MAX_LENGTH = 1000;

type ComposerProps = {
  answering: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
};

export function Composer({ answering, onSend, onStop }: ComposerProps) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const disabled = !answering && text.trim() === '';

  function send() {
    if (answering || disabled) return;
    onSend(text);
    setText('');
  }

  return (
    <View
      style={[
        styles.box,
        { backgroundColor: colors.surface, borderColor: focused ? colors.primary : colors.textMuted },
      ]}>
      <TextInput
        accessibilityLabel="Deine Frage"
        maxLength={MAX_LENGTH}
        multiline
        onBlur={() => setFocused(false)}
        onChangeText={setText}
        onFocus={() => setFocused(true)}
        onSubmitEditing={send}
        placeholder="Frag etwas …"
        placeholderTextColor={colors.textMuted}
        returnKeyType="send"
        style={[styles.input, { color: colors.text }]}
        submitBehavior="submit"
        value={text}
      />
      <Pressable
        accessibilityLabel={answering ? 'Antwort stoppen' : 'Senden'}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        hitSlop={spacing.xs}
        onPress={answering ? onStop : send}
        style={[styles.button, { backgroundColor: colors.primary, opacity: disabled ? 0.35 : 1 }]}>
        <Icon
          name={
            answering
              ? { ios: 'stop.fill', android: 'stop' }
              : { ios: 'arrow.up', android: 'arrow_upward' }
          }
          size={22}
          color="onPrimary"
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: spacing.xs,
    borderRadius: radius.xl,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    minHeight: minTouchSize - spacing.sm,
    maxHeight: 140,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    fontSize: typography.body.fontSize,
    outlineWidth: 0,
  },
  button: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
