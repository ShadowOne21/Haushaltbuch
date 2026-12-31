import { Redirect } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { radius, spacing, typography, type ThemeColors } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const variants = Object.keys(typography) as (keyof typeof typography)[];

/** Übersicht aller Bausteine, nur in Entwicklungsversionen erreichbar. */
export default function DesignSystemScreen() {
  const { colors } = useTheme();
  if (!__DEV__) return <Redirect href="/" />;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Card>
        <AppText variant="heading">Farben</AppText>
        {(Object.keys(colors) as (keyof ThemeColors)[]).map((name) => (
          <View key={name} style={styles.row}>
            <View
              style={[styles.swatch, { backgroundColor: colors[name], borderColor: colors.border }]}
            />
            <AppText>{name}</AppText>
          </View>
        ))}
      </Card>
      <Card>
        <AppText variant="heading">Schrift</AppText>
        {variants.map((variant) => (
          <AppText key={variant} variant={variant}>
            {variant}
          </AppText>
        ))}
      </Card>
      <Card>
        <AppText variant="heading">Beträge</AppText>
        <Amount cents={250000} signed />
        <Amount cents={-4280} signed />
        <Amount cents={123456} />
      </Card>
      <Card>
        <AppText variant="heading">Schaltflächen</AppText>
        <Button label="Primär" onPress={() => {}} />
        <Button label="Sekundär" variant="secondary" onPress={() => {}} />
        <Button label="Zurückhaltend" variant="ghost" onPress={() => {}} />
        <Button label="Deaktiviert" disabled onPress={() => {}} />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  swatch: { width: 32, height: 32, borderRadius: radius.md, borderWidth: 1 },
});
