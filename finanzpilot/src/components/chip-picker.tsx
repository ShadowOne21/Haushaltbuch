import { Pressable, StyleSheet, View } from 'react-native';

import { minTouchSize, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { AppText } from './app-text';
import { Icon, type IconName } from './icon';

type ChipPickerProps<T> = {
  label: string;
  options: { value: T; label: string; icon?: IconName }[];
  selected: T;
  onSelect: (value: T) => void;
};

/** Auswahl aus wenigen Möglichkeiten, die alle sichtbar sind. */
export function ChipPicker<T extends string | number | null>({
  label,
  options,
  selected,
  onSelect,
}: ChipPickerProps<T>) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={label} accessibilityRole="radiogroup" style={styles.group}>
      <AppText variant="bodyStrong">{label}</AppText>
      <View style={styles.list}>
        {options.map((option) => {
          const checked = option.value === selected;
          const color = checked ? 'onPrimary' : 'text';
          return (
            <Pressable
              key={String(option.value)}
              accessibilityLabel={option.label}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              onPress={() => onSelect(option.value)}
              style={[
                styles.chip,
                {
                  backgroundColor: checked ? colors.primary : colors.surface,
                  borderColor: checked ? colors.primary : colors.border,
                },
              ]}>
              {option.icon && <Icon name={option.icon} size={18} color={color} />}
              <AppText variant="caption" color={color}>
                {option.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  list: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: minTouchSize,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1,
  },
});
