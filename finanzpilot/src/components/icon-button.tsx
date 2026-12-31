import { Pressable, StyleSheet } from 'react-native';

import { minTouchSize } from '@/theme/tokens';

import { Icon, type IconName } from './icon';

type IconButtonProps = {
  icon: IconName;
  /** Wird vorgelesen, weil die Schaltfläche keinen sichtbaren Text hat. */
  label: string;
  onPress: () => void;
};

export function IconButton({ icon, label, onPress }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Icon name={icon} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: minTouchSize,
    height: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
