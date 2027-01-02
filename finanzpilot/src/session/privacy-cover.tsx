import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/use-theme';

/** Verdeckt den Inhalt, solange die App im Hintergrund ist, auch kurz beim Zurückkehren. */
export function PrivacyCover() {
  const { colors } = useTheme();
  const [covered, setCovered] = useState(false);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      setCovered(next === 'background');
    });
    return () => subscription.remove();
  }, []);

  if (!covered) return null;
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />;
}
