import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon } from '@/components/icon';
import { categoryKeys, expenseCategories, type CategoryKey } from '@/domain/categories';
import { minTouchSize, radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type CategoryPickerProps = { selected: CategoryKey | null; onSelect: (key: CategoryKey) => void };

export function CategoryPicker({ selected, onSelect }: CategoryPickerProps) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={styles.list}>
      {categoryKeys.map((key) => {
        const { label, icon } = expenseCategories[key];
        const checked = key === selected;
        const color = checked ? 'onPrimary' : 'text';
        return (
          <Pressable
            key={key}
            accessibilityLabel={label}
            accessibilityRole="radio"
            accessibilityState={{ checked }}
            onPress={() => onSelect(key)}
            style={[
              styles.chip,
              {
                backgroundColor: checked ? colors.primary : colors.surface,
                borderColor: checked ? colors.primary : colors.border,
              },
            ]}>
            <Icon name={icon} size={18} color={color} />
            <AppText variant="caption" color={color}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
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
