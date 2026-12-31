import { Pressable, StyleSheet, View } from 'react-native';

import { minTouchSize, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { AppText } from './app-text';
import { Icon, type IconName } from './icon';

type ActionRowProps = { icon: IconName; title: string; description?: string; onPress: () => void };

/** Antippbare Karte mit Symbol, die irgendwohin führt. */
export function ActionRow({ icon, title, description, onPress }: ActionRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
      ]}>
      <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
        <Icon name={icon} size={22} color="primary" />
      </View>
      <View style={styles.text}>
        <AppText variant="bodyStrong">{title}</AppText>
        {description && (
          <AppText variant="caption" color="textMuted">
            {description}
          </AppText>
        )}
      </View>
      <Icon name={{ ios: 'chevron.right', android: 'chevron_right' }} size={20} color="textMuted" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  badge: {
    width: minTouchSize,
    height: minTouchSize,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
});
