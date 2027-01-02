import { StyleSheet, View } from 'react-native';

import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { TabScreen } from '@/components/tab-screen';
import { spacing } from '@/theme/tokens';

export default function OverviewScreen() {
  return (
    <TabScreen title="Übersicht">
      <Card>
        <AppText color="textMuted">Verfügbares Vermögen</AppText>
        <Amount cents={0} variant="display" />
      </Card>
      <View style={styles.row}>
        <Card style={styles.tile}>
          <AppText variant="caption" color="textMuted">
            Einnahmen im Monat
          </AppText>
          <Amount cents={0} variant="heading" signed />
        </Card>
        <Card style={styles.tile}>
          <AppText variant="caption" color="textMuted">
            Ausgaben im Monat
          </AppText>
          <Amount cents={0} variant="heading" signed />
        </Card>
      </View>
      <EmptyState
        icon={{ ios: 'chart.bar', android: 'bar_chart' }}
        title="Noch keine Daten"
        description="Sobald es Konten und Buchungen gibt, siehst du hier, wie dein Monat läuft."
      />
    </TabScreen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  tile: { flex: 1 },
});
