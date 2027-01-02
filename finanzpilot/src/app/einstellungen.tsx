import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { ExportCard } from '@/bookkeeping/export-card';
import { ActionRow } from '@/components/action-row';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { SecuritySettings } from '@/components/security-settings';
import { spacing } from '@/theme/tokens';

export default function SettingsScreen() {
  const router = useRouter();
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <SecuritySettings />
      <ActionRow
        icon={{ ios: 'tag', android: 'sell' }}
        title="Kategorien"
        description="Eigene Kategorien und Unterkategorien"
        onPress={() => router.push('/kategorien')}
      />
      <ActionRow
        icon={{ ios: 'wand.and.stars', android: 'auto_fix_high' }}
        title="Regeln"
        description="Bestimme, welche Buchung in welche Kategorie kommt"
        onPress={() => router.push('/regeln')}
      />
      <ActionRow
        icon={{ ios: 'bell', android: 'notifications' }}
        title="Mitteilungen"
        description="Ohne Beträge und Namen auf dem Sperrbildschirm"
        onPress={() => router.push('/benachrichtigungen')}
      />
      <ActionRow
        icon={{ ios: 'building.columns', android: 'account_balance' }}
        title="Bankverbindung"
        description="Umsätze automatisch abrufen"
        onPress={() => router.push('/bank')}
      />
      <ActionRow
        icon={{ ios: 'externaldrive', android: 'backup' }}
        title="Backup"
        description="Verschlüsselt sichern und wiederherstellen"
        onPress={() => router.push('/backup')}
      />
      <ExportCard />
      <Card>
        <AppText variant="heading">Darstellung</AppText>
        <AppText color="textMuted">
          FinanzPilot übernimmt den hellen oder dunklen Modus deines Geräts.
        </AppText>
      </Card>
      <Card>
        <AppText variant="heading">Quittungen und Datenschutz</AppText>
        <AppText color="textMuted">
          Die Texterkennung von Google (ML Kit) läuft auf deinem Gerät. Fotos und erkannter Text
          bleiben hier. ML Kit sendet aber technische Nutzungs- und Leistungsdaten an Google.
        </AppText>
      </Card>
      <Card>
        <AppText variant="heading">Über die App</AppText>
        <AppText color="textMuted">Version {Constants.expoConfig?.version}</AppText>
      </Card>
      {__DEV__ && (
        <Button
          label="Designsystem ansehen"
          variant="secondary"
          onPress={() => router.push('/designsystem')}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
});
