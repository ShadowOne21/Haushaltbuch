import { StyleSheet, View } from 'react-native';

import { radius, type ThemeColors } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type ProgressBarProps = {
  /** 0 bis 1, größere Werte füllen den Balken ganz. */
  share: number;
  color?: keyof ThemeColors;
};

/** Der Balken ist nur Schmuck. Die Zahlen stehen immer als Text daneben. */
export function ProgressBar({ share, color = 'primary' }: ProgressBarProps) {
  const { colors } = useTheme();
  const percent = Math.round(Math.min(1, Math.max(0, share)) * 100);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.track, { backgroundColor: colors.primarySoft }]}>
      <View style={[styles.fill, { width: `${percent}%`, backgroundColor: colors[color] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: radius.full, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.full },
});
