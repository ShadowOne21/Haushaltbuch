import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { spacing } from '@/theme/tokens';

export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <View style={styles.content}>
      <EmptyState
        icon={{ ios: 'questionmark.circle', android: 'help' }}
        title="Seite nicht gefunden"
        description="Diese Seite gibt es in FinanzPilot nicht."
      />
      <Button label="Zur Übersicht" onPress={() => router.replace('/')} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
});
