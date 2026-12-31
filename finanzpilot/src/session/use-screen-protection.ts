import { enableAppSwitcherProtectionAsync, usePreventScreenCapture } from 'expo-screen-capture';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/** Keine Bildschirmfotos und keine lesbare Vorschau in der App-Übersicht. */
export function useScreenProtection() {
  usePreventScreenCapture();
  useEffect(() => {
    if (Platform.OS === 'ios') void enableAppSwitcherProtectionAsync(1);
  }, []);
}
