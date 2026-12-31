import { Text, type TextProps } from 'react-native';

import { typography, type ThemeColors } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

type AppTextProps = TextProps & {
  variant?: keyof typeof typography;
  color?: keyof ThemeColors;
};

export function AppText({ variant = 'body', color = 'text', style, ...rest }: AppTextProps) {
  const { colors } = useTheme();
  const isHeading = variant === 'title' || variant === 'heading';
  return (
    <Text
      accessibilityRole={isHeading ? 'header' : undefined}
      style={[typography[variant], { color: colors[color] }, style]}
      {...rest}
    />
  );
}
