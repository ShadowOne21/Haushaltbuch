import { setStringAsync } from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAction } from '@/bookkeeping/use-action';
import { loadSavings, useSavings, type Savings } from '@/bookkeeping/use-savings';
import { Amount } from '@/components/amount';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { Icon } from '@/components/icon';
import { TextField } from '@/components/text-field';
import { formatIban } from '@/domain/accounts';
import { formatDate, today } from '@/domain/date';
import { parseEuro, toAmountText } from '@/domain/money';
import { checkTransfer, type TransferIntent } from '@/domain/savings';
import { useSession } from '@/session/session-provider';
import { spacing } from '@/theme/tokens';

const PURPOSE = 'Sparen';

export default function TransferScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { savings, failed, reload } = useSavings();
  const intent = savings?.intents.find((item) => item.id === Number(id));
  if (!savings || !intent) {
    return (
      <FormScreen>
        {(failed || savings) && <AppText color="expense">Der Vorschlag konnte nicht geladen werden.</AppText>}
      </FormScreen>
    );
  }
  return <Transfer key={intent.status} savings={savings} intent={intent} onChanged={reload} />;
}

type TransferProps = { savings: Savings; intent: TransferIntent; onChanged: () => Promise<void> };

function Transfer({ savings, intent, onChanged }: TransferProps) {
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, setError, run } = useAction();
  const [amount, setAmount] = useState(toAmountText(intent.cents));
  const cents = parseEuro(amount);
  const validAmount = cents !== null && cents > 0;
  const checks = checkTransfer(validAmount ? { ...intent, cents } : intent, savings, today());
  const passed = validAmount && checks.every(({ ok }) => ok);

  function confirm() {
    if (!validAmount) return;
    void run(async () => {
      // Noch einmal mit frischen Daten, falls inzwischen Umsätze dazugekommen sind.
      const fresh = await loadSavings(session);
      const current = fresh.intents.find((item) => item.id === intent.id);
      if (!current || !checkTransfer({ ...current, cents }, fresh, today()).every(({ ok }) => ok)) {
        await onChanged();
        return;
      }
      if (cents !== intent.cents) await session.savings().setAmount(intent.id, cents);
      await session.savings().confirm(intent.id);
      await onChanged();
    }, 'Der Vorschlag wurde nicht bestätigt.');
  }

  return (
    <FormScreen>
      {intent.status === 'draft' && (
        <>
          <TextField
            label="Betrag in Euro"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            error={validAmount ? undefined : 'Trage den Betrag ein, zum Beispiel 150.'}
          />
          <Card>
            <AppText variant="heading">Prüfung</AppText>
            {checks.map(({ label, ok, text }) => (
              <View key={label} style={styles.check}>
                <Icon
                  name={
                    ok
                      ? { ios: 'checkmark.circle', android: 'check_circle' }
                      : { ios: 'exclamationmark.triangle', android: 'warning' }
                  }
                  color={ok ? 'income' : 'expense'}
                />
                <View style={styles.text}>
                  <AppText variant="bodyStrong">{label}</AppText>
                  <AppText variant="caption" color={ok ? 'textMuted' : 'expense'}>
                    {text}
                  </AppText>
                </View>
              </View>
            ))}
          </Card>
          <AppText color="textMuted">
            Deine Bestätigung gilt nur für diese eine Überweisung. Danach zeigt dir FinanzPilot die Daten für deine
            Banking-App.
          </AppText>
          <Button label="Bestätigen" disabled={busy || !passed} onPress={confirm} />
        </>
      )}
      {intent.status === 'confirmed' && (
        <Instructions
          savings={savings}
          intent={intent}
          busy={busy}
          onCopyFailed={() => setError('Das Kopieren hat nicht geklappt.')}
          onDone={() =>
            void run(async () => {
              await session.savings().complete(intent.id, today(), PURPOSE);
              await onChanged();
            }, 'Die Umbuchung wurde nicht eingetragen.')
          }
        />
      )}
      {error && <AppText color="expense">{error}</AppText>}
      {(intent.status === 'draft' || intent.status === 'confirmed') && (
        <ConfirmButton
          label="Vorschlag verwerfen"
          confirmLabel="Ja, verwerfen"
          disabled={busy}
          onConfirm={() =>
            void run(async () => {
              await session.savings().cancel(intent.id);
              router.back();
            }, 'Der Vorschlag wurde nicht verworfen.')
          }
        />
      )}
      {(intent.status === 'done' || intent.status === 'cancelled') && (
        <Card>
          <AppText variant="heading">{intent.status === 'done' ? 'Umbuchung eingetragen' : 'Verworfen'}</AppText>
          <Amount cents={intent.cents} variant="title" />
          <AppText color="textMuted">Vorschlag vom {formatDate(intent.createdOn)}</AppText>
        </Card>
      )}
    </FormScreen>
  );
}

type InstructionsProps = {
  savings: Savings;
  intent: TransferIntent;
  busy: boolean;
  onCopyFailed: () => void;
  onDone: () => void;
};

function Instructions({ savings, intent, busy, onCopyFailed, onDone }: InstructionsProps) {
  const target = savings.accounts.find(({ id }) => id === intent.targetAccountId);
  const source = savings.accounts.find(({ id }) => id === intent.sourceAccountId);
  const fields = [
    { label: 'IBAN', shown: target?.iban ? formatIban(target.iban) : null, copied: target?.iban },
    { label: 'Betrag', shown: `${toAmountText(intent.cents)} €`, copied: toAmountText(intent.cents) },
    { label: 'Verwendungszweck', shown: PURPOSE, copied: PURPOSE },
  ];
  return (
    <>
      <Card>
        <AppText variant="heading">Jetzt in deiner Banking-App überweisen</AppText>
        <AppText color="textMuted">
          Von {source?.name} auf {target?.name}
        </AppText>
        {fields.map(({ label, shown, copied }) => (
          <View key={label} style={styles.check}>
            <View style={styles.text}>
              <AppText variant="caption" color="textMuted">
                {label}
              </AppText>
              <AppText variant="bodyStrong" selectable>
                {shown ?? 'Nicht hinterlegt, ergänze sie beim Konto'}
              </AppText>
            </View>
            {copied && (
              <Button
                label="Kopieren"
                variant="secondary"
                onPress={() => void setStringAsync(copied).catch(onCopyFailed)}
              />
            )}
          </View>
        ))}
      </Card>
      <AppText color="textMuted">
        Tippe erst danach auf den Knopf. FinanzPilot trägt die Umbuchung dann einmal ein und erkennt sie beim nächsten
        Import wieder.
      </AppText>
      <Button label="Ich habe überwiesen" disabled={busy} onPress={onDone} />
    </>
  );
}

const styles = StyleSheet.create({
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1 },
});
