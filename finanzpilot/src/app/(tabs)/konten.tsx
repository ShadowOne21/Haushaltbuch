import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';

export default function AccountsScreen() {
  return (
    <TabScreen title="Konten">
      <EmptyState
        icon={{ ios: 'creditcard', android: 'account_balance_wallet' }}
        title="Noch keine Konten"
        description="Hier verwaltest du später Girokonten, Sparkonten, Kreditkarten und Bargeld."
      />
    </TabScreen>
  );
}
