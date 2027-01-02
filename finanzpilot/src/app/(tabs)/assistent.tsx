import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useChat, useModelState } from '@/assistant/chat-provider';
import { ActionRow } from '@/components/action-row';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import type { IconName } from '@/components/icon';
import { TabScreen } from '@/components/tab-screen';
import { spacing } from '@/theme/tokens';

const suggestions: { icon: IconName; question: string }[] = [
  {
    icon: { ios: 'chart.bar', android: 'bar_chart' },
    question: 'Wofür habe ich diesen Monat am meisten ausgegeben?',
  },
  {
    icon: { ios: 'target', android: 'savings' },
    question: 'Wann habe ich 3.000 €, wenn ich 150 € im Monat spare?',
  },
  {
    icon: { ios: 'chart.pie', android: 'pie_chart' },
    question: 'Wie teile ich 2.400 € nach der 50-30-20-Regel auf?',
  },
  {
    icon: { ios: 'arrow.triangle.2.circlepath', android: 'autorenew' },
    question: 'Was kostet ein Abo für 12,99 € im Monat pro Jahr?',
  },
  {
    icon: { ios: 'shield', android: 'shield' },
    question: 'Wie groß sollte mein Notgroschen sein?',
  },
];

export default function AssistantScreen() {
  const router = useRouter();
  const { chat, state } = useChat();
  const model = useModelState();

  function ask(question: string) {
    chat.startNew();
    void chat.send(question);
    router.push('/chat');
  }

  return (
    <TabScreen title="Assistent">
      <View style={styles.intro}>
        <AppText variant="heading">Womit kann ich dir helfen?</AppText>
        <AppText color="textMuted">
          Alles läuft auf deinem Gerät. Deine Fragen verlassen es nicht.
        </AppText>
      </View>
      <Button
        label={state.messages.length > 0 ? 'Chat fortsetzen' : 'Neuen Chat beginnen'}
        onPress={() => router.push('/chat')}
      />
      {(model.status === 'absent' || model.status === 'downloading' || model.status === 'checking') && (
        <ActionRow
          icon={{ ios: 'sparkles', android: 'auto_awesome' }}
          title={model.status === 'absent' ? 'KI-Modell laden' : 'KI-Modell wird geladen'}
          description="Für Fragen zu allen Themen, läuft danach ohne Internet"
          onPress={() => router.push('/ki-modell')}
        />
      )}
      <View style={styles.list}>
        {suggestions.map(({ icon, question }) => (
          <ActionRow key={question} icon={icon} title={question} onPress={() => ask(question)} />
        ))}
      </View>
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.xs },
  list: { gap: spacing.md },
});
