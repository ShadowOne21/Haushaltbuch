import { ScrollView, StyleSheet } from 'react-native';

import { useModelState } from '@/assistant/chat-provider';
import { languageModel } from '@/assistant/model/language-model';
import { modelInfo } from '@/assistant/model/model-info';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ConfirmButton } from '@/components/confirm-button';
import { spacing } from '@/theme/tokens';

const percent = (progress: number) => `${Math.floor(progress * 100)}\u00A0%`;

export default function ModelScreen() {
  const state = useModelState();
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Card>
        <AppText variant="heading">{modelInfo.name}</AppText>
        <AppText color="textMuted">
          Mit diesem KI-Modell von Google beantwortet der Assistent Fragen zu allen Themen und bezieht bei
          Geldfragen deine Buchungen ein. Es läuft auf deinem Gerät. Fragen und Finanzdaten verlassen es nicht.
        </AppText>
        {state.status === 'unsupported' && (
          <AppText>Die Browser-Vorschau kann kein KI-Modell ausführen. Das geht nur in der App.</AppText>
        )}
        {state.status === 'absent' && (
          <>
            {state.problem && <AppText color="expense">{state.problem}</AppText>}
            <Button label={`Laden (${modelInfo.sizeLabel})`} onPress={() => void languageModel.download()} />
            <AppText variant="caption" color="textMuted">
              Nutze am besten WLAN und lass die App währenddessen offen. Die Datei kommt von Hugging Face.
              Der Anbieter sieht dabei deine IP-Adresse, aber nichts aus der App. Nötig sind etwa 6 GB
              Arbeitsspeicher.
            </AppText>
          </>
        )}
        {(state.status === 'downloading' || state.status === 'checking') && (
          <>
            <AppText variant="bodyStrong" accessibilityLiveRegion="polite">
              {state.status === 'downloading' ? 'Wird geladen' : 'Wird geprüft'}: {percent(state.progress)}
            </AppText>
            <Button label="Abbrechen" variant="secondary" onPress={languageModel.cancelDownload} />
          </>
        )}
        {state.status === 'ready' && (
          <>
            <AppText variant="bodyStrong">Bereit. Die erste Antwort nach dem Entsperren dauert länger.</AppText>
            <ConfirmButton
              label={`Löschen und ${modelInfo.sizeLabel} freigeben`}
              confirmLabel="Wirklich löschen"
              onConfirm={() => void languageModel.remove()}
            />
          </>
        )}
      </Card>
      <Card>
        <AppText variant="heading">Gut zu wissen</AppText>
        <AppText color="textMuted">
          Summen und Kontostände rechnet immer die App selbst aus. Nur freie Antworten schreibt die KI. Sie
          kann sich irren und ersetzt keine Finanzberatung. Beträge, die nicht in deinen Daten stehen,
          kennzeichnet die App. Aktuelles wie Wetter oder Nachrichten kennt die KI nicht, weil sie ohne
          Internet arbeitet.
        </AppText>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
});
