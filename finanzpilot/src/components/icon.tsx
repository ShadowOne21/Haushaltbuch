import { SymbolView, type SymbolViewProps } from 'expo-symbols';

import type { ThemeColors } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type PlatformNames = Exclude<SymbolViewProps['name'], string>;

/** Ein Symbol je Plattform: SF Symbols auf iOS, Material Symbols auf Android. */
export type IconName = {
  ios: NonNullable<PlatformNames['ios']>;
  android: NonNullable<PlatformNames['android']>;
};

type IconProps = {
  name: IconName;
  size?: number;
  color?: keyof ThemeColors;
};

export function Icon({ name, size = 24, color = 'text' }: IconProps) {
  const { colors } = useTheme();
  return (
    <SymbolView
      name={{ ios: name.ios, android: name.android, web: name.android }}
      size={size}
      tintColor={colors[color]}
    />
  );
}
