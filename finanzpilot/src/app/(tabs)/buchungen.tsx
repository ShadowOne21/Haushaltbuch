import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';

export default function TransactionsScreen() {
  return (
    <TabScreen title="Buchungen">
      <EmptyState
        icon={{ ios: 'list.bullet', android: 'receipt_long' }}
        title="Noch keine Buchungen"
        description="Hier stehen später deine Einnahmen, Ausgaben und Umbuchungen, sortiert nach Datum."
      />
    </TabScreen>
  );
}
