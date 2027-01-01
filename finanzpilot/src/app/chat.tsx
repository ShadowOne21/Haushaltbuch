import { useRouter } from 'expo-router';
import { useRef, type ComponentRef } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useChat, useModelState } from '@/assistant/chat-provider';
import { Composer } from '@/assistant/composer';
import { Message } from '@/assistant/message';
import { AppText } from '@/components/app-text';
import { IconButton } from '@/components/icon-button';
import { maxContentWidth, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

/** Nah genug am Ende, um neuem Text zu folgen. Wer hochscrollt, bleibt stehen. */
const FOLLOW_DISTANCE = 80;

export default function ChatScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { chat, state } = useChat();
  const hasModel = useModelState().status === 'ready';
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const following = useRef(true);
  const { messages, answering } = state;

  function send(text: string) {
    following.current = true;
    void chat.send(text);
  }

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.fill, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <View style={[styles.header, { borderColor: colors.border }]}>
        <IconButton
          icon={{ ios: 'chevron.left', android: 'arrow_back' }}
          label="Zurück"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/assistent'))}
        />
        <AppText variant="heading" style={styles.title}>
          Chat
        </AppText>
        <IconButton
          icon={{ ios: 'square.and.pencil', android: 'edit_square' }}
          label="Neuer Chat"
          onPress={chat.startNew}
        />
      </View>
      <ScrollView
        ref={list}
        keyboardShouldPersistTaps="handled"
        style={styles.fill}
        contentContainerStyle={[styles.content, messages.length === 0 && styles.empty]}
        onContentSizeChange={() => {
          if (following.current) list.current?.scrollToEnd({ animated: false });
        }}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          following.current =
            contentSize.height - contentOffset.y - layoutMeasurement.height < FOLLOW_DISTANCE;
        }}
        scrollEventThrottle={32}>
        {messages.length === 0 && (
          <AppText variant="title" style={styles.centered}>
            Womit kann ich dir helfen?
          </AppText>
        )}
        {messages.map((message, index) => (
          <Message
            key={message.id}
            message={message}
            streaming={answering && index === messages.length - 1}
          />
        ))}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.sm }]}>
        <Composer answering={answering} onSend={send} onStop={chat.stop} />
        <AppText variant="caption" color="textMuted" style={styles.centered}>
          {hasModel
            ? 'Die KI läuft auf deinem Gerät.'
            : 'Antwortet nach festen Regeln. Das KI-Modell kannst du in den Einstellungen laden.'}{' '}
          Der Verlauf wird beim Sperren gelöscht.
        </AppText>
      </View>
    </KeyboardAvoidingView>
  );
}

const column = { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' } as const;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, textAlign: 'center' },
  content: { ...column, padding: spacing.lg, gap: spacing.xl },
  empty: { flexGrow: 1, justifyContent: 'center' },
  centered: { textAlign: 'center' },
  footer: { ...column, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
});
