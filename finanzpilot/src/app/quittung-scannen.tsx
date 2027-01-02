import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { FormScreen } from '@/components/form-screen';
import { scanReceipt } from '@/receipts/scan';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

export default function ScanReceiptScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Sperrt sich die App beim Auslesen, darf das Ergebnis nirgends mehr auftauchen.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function capture() {
    if (!camera.current || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const { uri } = await camera.current.takePictureAsync({ quality: 0.9, shutterSound: false });
      const { merchant, cents, date, category } = await scanReceipt(uri);
      if (!mounted.current) return;
      router.replace({
        pathname: '/quittung',
        params: {
          scanned: '1',
          ...(merchant && { merchant }),
          ...(cents && { cents: String(cents) }),
          ...(date && { date }),
          ...(category && { category }),
        },
      });
    } catch {
      if (!mounted.current) return;
      setFailed(true);
      setBusy(false);
    }
  }

  if (!permission) return null;
  if (!permission.granted) {
    return (
      <FormScreen fullScreen>
        <AppText variant="title">Kamera erlauben</AppText>
        <AppText color="textMuted">
          FinanzPilot liest die Quittung auf deinem Gerät aus und löscht das Foto danach.
        </AppText>
        <Button
          label={permission.canAskAgain ? 'Kamera erlauben' : 'Einstellungen öffnen'}
          onPress={() =>
            void (permission.canAskAgain ? requestPermission() : Linking.openSettings())
          }
        />
        <Button label="Von Hand eingeben" variant="secondary" onPress={() => router.replace('/quittung')} />
        <Button label="Abbrechen" variant="ghost" onPress={() => router.back()} />
      </FormScreen>
    );
  }

  return (
    <View style={styles.screen}>
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        onCameraReady={() => setReady(true)}
        onMountError={() => setFailed(true)}
      />
      <View style={[styles.panel, { backgroundColor: colors.background, paddingBottom: insets.bottom + spacing.lg }]}>
        <AppText accessibilityLiveRegion="polite" color={failed ? 'expense' : 'text'} style={styles.hint}>
          {failed
            ? 'Das hat nicht geklappt. Versuche es erneut.'
            : busy
              ? 'Quittung wird gelesen …'
              : 'Halte die ganze Quittung gerade ins Bild.'}
        </AppText>
        <Pressable
          accessibilityLabel="Quittung fotografieren"
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready || busy }}
          disabled={!ready || busy}
          onPress={capture}
          style={[styles.shutter, { borderColor: colors.primary, opacity: ready ? 1 : 0.4 }]}>
          {busy ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <View style={[styles.shutterInner, { backgroundColor: colors.primary }]} />
          )}
        </Pressable>
        <View style={styles.row}>
          <Button label="Abbrechen" variant="ghost" onPress={() => router.back()} />
          <Button label="Von Hand" variant="ghost" onPress={() => router.replace('/quittung')} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#000000' },
  panel: {
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  hint: { textAlign: 'center' },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: radius.full,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 58, height: 58, borderRadius: radius.full },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' },
});
