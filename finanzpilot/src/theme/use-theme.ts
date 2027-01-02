import { useColorScheme } from 'react-native';

import { colors } from './tokens';

export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return { isDark, colors: isDark ? colors.dark : colors.light };
}
