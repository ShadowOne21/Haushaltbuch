import { NativeTabs } from 'expo-router/native-tabs';

import { useTheme } from '@/theme/use-theme';

import { tabs } from './tabs';

export function AppTabs() {
  const { colors } = useTheme();
  return (
    <NativeTabs
      backgroundColor={colors.surface}
      indicatorColor={colors.primarySoft}
      tintColor={colors.primary}
      iconColor={{ default: colors.textMuted, selected: colors.primary }}
      labelStyle={{ default: { color: colors.textMuted }, selected: { color: colors.primary } }}
      labelVisibilityMode="labeled">
      {tabs.map(({ name, label, icon }) => (
        <NativeTabs.Trigger key={name} name={name} contentStyle={{ backgroundColor: colors.background }}>
          <NativeTabs.Trigger.Icon sf={icon.ios} md={icon.android} />
          <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
