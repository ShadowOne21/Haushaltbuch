import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { minTouchSize, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { AppText } from './app-text';
import { Icon } from './icon';

type SwitchRowProps = {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
};

export function SwitchRow({ label, value, disabled, onChange }: SwitchRowProps) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <AppText style={styles.label}>{label}</AppText>
      <Switch
        accessibilityLabel={label}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: colors.primary }}
        value={value}
      />
    </View>
  );
}

type ChoiceRowProps = { label: string; selected: boolean; onPress: () => void };

export function ChoiceRow({ label, selected, onPress }: ChoiceRowProps) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={styles.row}>
      <AppText style={styles.label}>{label}</AppText>
      {selected && <Icon name={{ ios: 'checkmark', android: 'check' }} color="primary" />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: minTouchSize, gap: spacing.md },
  label: { flex: 1 },
});
