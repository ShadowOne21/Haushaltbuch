import { StyleSheet, View } from 'react-native';

import { radius } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { Icon } from './icon';

/** Zeichen der App auf den Bildschirmen vor dem Entsperren. */
export function BrandMark() {
  const { colors } = useTheme();
  return (
    <View style={[styles.mark, { backgroundColor: colors.hero }]}>
      <Icon name={{ ios: 'chart.line.uptrend.xyaxis', android: 'trending_up' }} size={34} color="onHero" />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    width: 68,
    height: 68,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
