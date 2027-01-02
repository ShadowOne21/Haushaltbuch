import { StyleSheet, View } from 'react-native';

import type { Cents } from '@/domain/money';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { Amount } from './amount';
import { AppText } from './app-text';
import { Icon, type IconName } from './icon';

type WealthCardProps = { total: Cents; income: Cents; expenses: Cents };

/** Blickfang der Übersicht: Vermögen und der laufende Monat. */
export function WealthCard({ total, income, expenses }: WealthCardProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.hero }]}>
      <View style={[styles.circle, { backgroundColor: colors.heroAccent }]} />
      <View>
        <AppText color="onHeroMuted">Verfügbares Vermögen</AppText>
        <Amount cents={total} variant="display" color="onHero" />
      </View>
      <View style={styles.row}>
        <MonthTile icon={{ ios: 'arrow.down.left', android: 'south_west' }} label="Einnahmen" cents={income} />
        <MonthTile icon={{ ios: 'arrow.up.right', android: 'north_east' }} label="Ausgaben" cents={expenses} />
      </View>
    </View>
  );
}

function MonthTile({ icon, label, cents }: { icon: IconName; label: string; cents: Cents }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.heroAccent }]}>
      <View style={styles.tileLabel}>
        <Icon name={icon} size={16} color="onHeroMuted" />
        <AppText variant="caption" color="onHeroMuted">
          {label}
        </AppText>
      </View>
      <Amount cents={cents} variant="heading" color="onHero" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.xl, borderRadius: radius.xl, gap: spacing.xl, overflow: 'hidden' },
  circle: { position: 'absolute', width: 220, height: 220, borderRadius: 110, top: -110, right: -70 },
  row: { flexDirection: 'row', gap: spacing.md },
  tile: { flex: 1, padding: spacing.md, borderRadius: radius.md, gap: spacing.xs },
  tileLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
