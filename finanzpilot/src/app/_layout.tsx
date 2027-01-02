import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';

import { ChatProvider } from '@/assistant/chat-provider';
import { PrivacyCover } from '@/session/privacy-cover';
import { SessionProvider, useSession } from '@/session/session-provider';
import { useScreenProtection } from '@/session/use-screen-protection';
import { useTheme } from '@/theme/use-theme';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { colors, isDark } = useTheme();
  const base = isDark ? DarkTheme : DefaultTheme;
  useScreenProtection();

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background);
  }, [colors.background]);

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: colors.primary,
          background: colors.background,
          card: colors.surface,
          text: colors.text,
          border: colors.border,
        },
      }}>
      <SessionProvider>
        <ChatProvider>
          <Navigation />
        </ChatProvider>
        <PrivacyCover />
      </SessionProvider>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}

/** Der Zustand der Sitzung bestimmt, welche Bildschirme überhaupt erreichbar sind. */
function Navigation() {
  const { status } = useSession().state;

  useEffect(() => {
    if (status !== 'loading') void SplashScreen.hideAsync();
  }, [status]);

  if (status === 'loading') return null;
  return (
    <Stack screenOptions={{ headerBackTitle: 'Zurück' }}>
      <Stack.Protected guard={status === 'unlocked'}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'FinanzPilot' }} />
        <Stack.Screen name="chat" options={{ headerShown: false, title: 'Chat' }} />
        <Stack.Screen
          name="quittung-scannen"
          options={{ headerShown: false, title: 'Quittung fotografieren' }}
        />
        <Stack.Screen name="buchung" options={{ title: 'Buchung' }} />
        <Stack.Screen name="konto" options={{ title: 'Konto' }} />
        <Stack.Screen name="konto-bearbeiten" options={{ title: 'Konto bearbeiten' }} />
        <Stack.Screen name="csv-import" options={{ title: 'Umsätze importieren' }} />
        <Stack.Screen name="kategorien" options={{ title: 'Kategorien' }} />
        <Stack.Screen name="regeln" options={{ title: 'Regeln' }} />
        <Stack.Screen name="dauerzahlung" options={{ title: 'Wiederkehrende Zahlung' }} />
        <Stack.Screen name="auswertung" options={{ title: 'Auswertung' }} />
        <Stack.Screen name="budget" options={{ title: 'Budget' }} />
        <Stack.Screen name="sparziel" options={{ title: 'Sparziel' }} />
        <Stack.Screen name="sparautomatik" options={{ title: 'Sparautomatik' }} />
        <Stack.Screen name="sparregel" options={{ title: 'Sparregel' }} />
        <Stack.Screen name="ueberweisung" options={{ title: 'Sparvorschlag' }} />
        <Stack.Screen name="neuigkeiten" options={{ title: 'Neuigkeiten' }} />
        <Stack.Screen name="benachrichtigungen" options={{ title: 'Mitteilungen' }} />
        <Stack.Screen name="bank" options={{ title: 'Bankverbindung' }} />
        <Stack.Screen name="backup" options={{ title: 'Backup' }} />
        <Stack.Screen name="schluessel-wechseln" options={{ title: 'Schlüssel erneuern' }} />
        <Stack.Screen name="einstellungen" options={{ title: 'Einstellungen' }} />
        <Stack.Screen name="passwort-aendern" options={{ title: 'Passwort ändern' }} />
        <Stack.Screen name="designsystem" options={{ title: 'Designsystem' }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'setup'}>
        <Stack.Screen name="einrichten" options={{ headerShown: false, title: 'Einrichten' }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'locked'}>
        <Stack.Screen name="entsperren" options={{ headerShown: false, title: 'Entsperren' }} />
      </Stack.Protected>
      <Stack.Protected guard={status === 'unrecoverable'}>
        <Stack.Screen
          name="wiederherstellen"
          options={{ headerShown: false, title: 'Schlüssel nicht gefunden' }}
        />
      </Stack.Protected>
      <Stack.Protected guard={status === 'error'}>
        <Stack.Screen name="startfehler" options={{ headerShown: false, title: 'Fehler' }} />
      </Stack.Protected>
      <Stack.Screen name="+not-found" options={{ title: 'Nicht gefunden' }} />
    </Stack>
  );
}
