import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { maxContentWidth, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

import { AppText } from './app-text';
import { IconButton } from './icon-button';

type TabScreenProps = {
  title: string;
  children: ReactNode;
};

/**
 * Grundgerüst der Hauptbereiche. Den Abstand zur Tableiste setzen die nativen
 * Tabs selbst; dafür muss die ScrollView ganz außen liegen. Den Abstand zur
 * Statusleiste setzen sie nur auf iOS, auf Android kommt er hier dazu.
 */
export function TabScreen({ title, children }: TabScreenProps) {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const statusBarSpace = Platform.OS === 'android' ? insets.top : 0;
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, { paddingTop: spacing.lg + statusBarSpace }]}>
      <View style={styles.header}>
        <AppText variant="title" style={styles.title}>
          {title}
        </AppText>
        <IconButton
          icon={{ ios: 'gearshape', android: 'settings' }}
          label="Einstellungen"
          onPress={() => router.push('/einstellungen')}
        />
      </View>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    padding: spacing.lg,
    gap: spacing.lg,
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
});
