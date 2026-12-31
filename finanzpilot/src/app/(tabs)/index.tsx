import { useRouter } from 'expo-router';

import { ActionRow } from '@/components/action-row';
import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';
import { WealthCard } from '@/components/wealth-card';

export default function OverviewScreen() {
  const router = useRouter();
  return (
    <TabScreen title="Übersicht">
      <WealthCard total={0} income={0} expenses={0} />
      <ActionRow
        icon={{ ios: 'sparkles', android: 'auto_awesome' }}
        title="Frag den Assistenten"
        description="Sparziele berechnen, Budgets verstehen"
        onPress={() => router.push('/chat')}
      />
      <EmptyState
        icon={{ ios: 'chart.bar', android: 'bar_chart' }}
        title="Noch keine Daten"
        description="Sobald es Konten und Buchungen gibt, siehst du hier, wie dein Monat läuft."
      />
    </TabScreen>
  );
}
