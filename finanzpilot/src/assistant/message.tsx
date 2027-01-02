import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import type { ChatMessage } from './chat';

type MessageProps = { message: ChatMessage; streaming: boolean };

export function Message({ message, streaming }: MessageProps) {
  const { colors } = useTheme();
  if (message.role === 'user') {
    return (
      <View style={[styles.question, { backgroundColor: colors.primarySoft }]}>
        <AppText selectable>{message.text}</AppText>
      </View>
    );
  }
  const text = message.text.trimEnd();
  return (
    <View style={styles.answer}>
      <View style={[styles.avatar, { backgroundColor: colors.hero }]}>
        <Icon name={{ ios: 'sparkles', android: 'auto_awesome' }} size={18} color="onHero" />
      </View>
      <View
        style={styles.answerText}
        accessibilityLiveRegion={streaming ? 'none' : 'polite'}>
        {streaming && text === '' && (
          <ActivityIndicator accessibilityLabel="Antwort wird erstellt" color={colors.primary} style={styles.waiting} />
        )}
        {text !== '' && <AppText selectable>{withBold(text)}</AppText>}
        {text !== '' && message.note && (
          <AppText variant="caption" color="textMuted">
            {message.note}
          </AppText>
        )}
        {message.failed && (
          <AppText color="expense">Die Antwort hat nicht geklappt. Versuche es erneut.</AppText>
        )}
        {!streaming && !message.failed && text === '' && (
          <AppText color="textMuted">Antwort gestoppt.</AppText>
        )}
      </View>
    </View>
  );
}

/** Zeigt **fett** markierte Stellen fett. Beim Schreiben fehlt das Ende noch. */
function withBold(text: string) {
  return text.split('**').map((part, index) =>
    index % 2 === 1 ? (
      <AppText key={index} variant="bodyStrong">
        {part}
      </AppText>
    ) : (
      part
    ),
  );
}

const styles = StyleSheet.create({
  question: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderBottomRightRadius: spacing.xs,
  },
  answer: { flexDirection: 'row', gap: spacing.md },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  answerText: { flex: 1, paddingTop: spacing.xs, gap: spacing.sm },
  waiting: { alignSelf: 'flex-start' },
});
