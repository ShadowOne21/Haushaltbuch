import { useRouter } from 'expo-router';

import { ActionRow } from '@/components/action-row';
import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';
import { WealthCard } from '@/components/wealth-card';
import { today } from '@/domain/date';
import { inMonthOf, sum } from '@/receipts/summary';
import { useReceipts } from '@/receipts/use-receipts';

export default function OverviewScreen() {
  const router = useRouter();
  const { receipts } = useReceipts();
  return (
    <TabScreen title="Übersicht">
      <WealthCard total={0} income={0} expenses={sum(inMonthOf(receipts, today()))} />
      <ActionRow
        icon={{ ios: 'camera', android: 'photo_camera' }}
        title="Quittung fotografieren"
        description="Wird auf deinem Gerät ausgelesen"
        onPress={() => router.push('/quittung-scannen')}
      />
      <ActionRow
        icon={{ ios: 'sparkles', android: 'auto_awesome' }}
        title="Frag den Assistenten"
        description="Sparziele berechnen, Budgets verstehen"
        onPress={() => router.push('/chat')}
      />
      {receipts.length === 0 && (
        <EmptyState
          icon={{ ios: 'chart.bar', android: 'bar_chart' }}
          title="Noch keine Daten"
          description="Sobald es Konten und Buchungen gibt, siehst du hier, wie dein Monat läuft."
        />
      )}
    </TabScreen>
  );
}
