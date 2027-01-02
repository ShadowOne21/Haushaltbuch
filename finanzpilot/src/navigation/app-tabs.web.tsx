import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { AppText } from '@/components/app-text';
import { Icon, type IconName } from '@/components/icon';
import { minTouchSize, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { tabs } from './tabs';

/** Tableiste für die Browser-Vorschau. Auf dem Telefon gilt app-tabs.tsx. */
export function AppTabs() {
  const { colors } = useTheme();
  return (
    <Tabs>
      <TabSlot style={styles.slot} />
      <TabList style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {tabs.map(({ name, href, label, icon }) => (
          <TabTrigger key={name} name={name} href={href} asChild>
            <TabButton label={label} icon={icon} />
          </TabTrigger>
        ))}
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, 'children' | 'ref'> &
  Pick<ComponentProps<typeof Pressable>, 'ref'> & { label: string; icon: IconName };

function TabButton({ label, icon, isFocused, ...props }: TabButtonProps) {
  const color = isFocused ? 'primary' : 'textMuted';
  return (
    <Pressable {...props} style={styles.button}>
      <Icon name={icon} color={color} />
      <AppText variant="caption" color={color} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  slot: { flex: 1 },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
  button: { flex: 1, minHeight: minTouchSize, alignItems: 'center', justifyContent: 'center' },
});
