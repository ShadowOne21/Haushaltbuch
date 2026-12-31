import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';

export default function PlanningScreen() {
  return (
    <TabScreen title="Planung">
      <EmptyState
        icon={{ ios: 'target', android: 'savings' }}
        title="Noch nichts geplant"
        description="Hier findest du später Budgets, Sparziele und wiederkehrende Zahlungen."
      />
    </TabScreen>
  );
}
