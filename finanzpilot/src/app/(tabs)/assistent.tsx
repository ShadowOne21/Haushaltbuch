import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';

export default function AssistantScreen() {
  return (
    <TabScreen title="Assistent">
      <EmptyState
        icon={{ ios: 'bubble.left.and.bubble.right', android: 'forum' }}
        title="Noch keine Auswertung möglich"
        description="Hier beantwortet der Assistent später Fragen zu deinen Finanzen, direkt auf deinem Gerät."
      />
    </TabScreen>
  );
}
