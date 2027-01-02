import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { useAction } from '@/bookkeeping/use-action';
import { useSavings, type Savings } from '@/bookkeeping/use-savings';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import { accountKinds, type Account } from '@/domain/accounts';
import { formatDate, parseDate, today } from '@/domain/date';
import { formatEuro, parseEuro, toAmountText } from '@/domain/money';
import { intervalKeys, intervals, type Interval } from '@/domain/recurring';
import {
  availableSurplus,
  savingsKindKeys,
  savingsKinds,
  type SavingsKind,
  type SavingsRule,
} from '@/domain/savings';
import { useSession } from '@/session/session-provider';

export default function SavingsRuleScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { savings, failed } = useSavings();
  const saved = savings?.rules.find((rule) => rule.id === Number(id));
  if (failed || (savings && id && !saved)) {
    return (
      <FormScreen>
        <AppText color="expense">Die Sparregel konnte nicht geladen werden.</AppText>
      </FormScreen>
    );
  }
  return savings && <RuleForm savings={savings} saved={saved} />;
}

function RuleForm({ savings, saved }: { savings: Savings; saved?: SavingsRule }) {
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const usable = savings.accounts.filter(
    ({ id, archived }) => !archived || id === saved?.sourceAccountId || id === saved?.targetAccountId,
  );
  const first = (wanted: Account['kind'][]) => usable.find((account) => wanted.includes(account.kind))?.id ?? null;
  const [kind, setKind] = useState<SavingsKind>(saved?.kind ?? 'fixed');
  const [sourceId, setSourceId] = useState(saved?.sourceAccountId ?? first(['checking']));
  const [targetId, setTargetId] = useState(saved?.targetAccountId ?? first(['call_money', 'savings']));
  const [amount, setAmount] = useState(saved?.cents ? toAmountText(saved.cents) : '');
  const [percentText, setPercentText] = useState(String(saved?.percent ?? ''));
  const [interval, setInterval] = useState<Interval>(saved?.interval ?? 'monthly');
  const [start, setStart] = useState(formatDate(saved?.startDate ?? today()));
  const [reserve, setReserve] = useState(toAmountText(saved?.reserveCents ?? 50_000));
  const [submitted, setSubmitted] = useState(false);

  const fixed = kind === 'fixed';
  const cents = parseEuro(amount);
  const validAmount = !fixed || (cents !== null && cents > 0);
  const percent = /^\d{1,3}$/.test(percentText.trim()) ? Number(percentText) : 0;
  const validPercent = fixed || (percent >= 1 && percent <= 100);
  const startDate = parseDate(start);
  const reserveCents = parseEuro(reserve);
  const validReserve = reserveCents !== null && reserveCents >= 0;
  const validAccounts = sourceId !== null && targetId !== null && sourceId !== targetId;

  function save() {
    setSubmitted(true);
    if (!validAmount || !validPercent || !startDate || !validReserve || sourceId === null || targetId === null) return;
    if (!validAccounts) return;
    const rule = {
      kind,
      sourceAccountId: sourceId,
      targetAccountId: targetId,
      cents: fixed ? cents : null,
      percent: fixed ? null : percent,
      interval,
      startDate,
      reserveCents,
      active: saved?.active ?? false,
    };
    void run(async () => {
      if (saved) await session.savings().updateRule({ ...rule, id: saved.id });
      else await session.savings().addRule(rule);
      router.back();
    }, 'Die Sparregel wurde nicht gespeichert. Versuche es erneut.');
  }

  const accountOptions = usable.map((account) => ({
    value: account.id as number | null,
    label: account.name,
    icon: accountKinds[account.kind].icon,
  }));

  return (
    <FormScreen>
      <Stack.Screen options={{ title: saved ? 'Sparregel bearbeiten' : 'Sparregel anlegen' }} />
      <ChipPicker
        label="Wie möchtest du sparen?"
        options={savingsKindKeys.map((key) => ({ value: key, label: savingsKinds[key] }))}
        selected={kind}
        onSelect={setKind}
      />
      <ChipPicker label="Von" options={accountOptions} selected={sourceId} onSelect={setSourceId} />
      <ChipPicker label="Auf" options={accountOptions} selected={targetId} onSelect={setTargetId} />
      {submitted && !validAccounts && <AppText color="expense">Wähle zwei verschiedene Konten.</AppText>}
      {fixed ? (
        <TextField
          label="Betrag in Euro"
          keyboardType="decimal-pad"
          placeholder="150"
          value={amount}
          onChangeText={setAmount}
          error={submitted && !validAmount ? 'Trage den Betrag ein, zum Beispiel 150.' : undefined}
        />
      ) : (
        <TextField
          label={kind === 'salary' ? 'Anteil vom Gehalt in Prozent' : 'Anteil vom Überschuss in Prozent'}
          keyboardType="number-pad"
          placeholder={kind === 'salary' ? '10' : '50'}
          maxLength={3}
          value={percentText}
          onChangeText={setPercentText}
          error={submitted && !validPercent ? 'Trage eine ganze Zahl von 1 bis 100 ein.' : undefined}
        />
      )}
      {kind !== 'salary' && (
        <ChipPicker
          label="Wie oft"
          options={intervalKeys.map((key) => ({ value: key, label: intervals[key].label }))}
          selected={interval}
          onSelect={setInterval}
        />
      )}
      <TextField
        label={kind === 'salary' ? 'Gilt ab' : 'Erster Termin'}
        keyboardType="numbers-and-punctuation"
        placeholder="TT.MM.JJJJ"
        value={start}
        onChangeText={setStart}
        error={submitted && !startDate ? 'Trage das Datum ein, zum Beispiel 31.12.2027.' : undefined}
      />
      <TextField
        label="Mindestens auf dem Konto lassen"
        keyboardType="decimal-pad"
        placeholder="500"
        value={reserve}
        onChangeText={setReserve}
        error={submitted && !validReserve ? 'Trage den Betrag ein, zum Beispiel 500.' : undefined}
      />
      {kind === 'surplus' && sourceId !== null && validReserve && (
        <Card>
          <AppText>
            Überschuss bis zum Monatsende: {formatEuro(availableSurplus(savings, sourceId, reserveCents, today()))}
          </AppText>
          <AppText variant="caption" color="textMuted">
            Geschätzt aus Kontostand, geplanten Ausgaben und dem Mindestbestand. Erwartete Einnahmen zählen nicht mit.
          </AppText>
        </Card>
      )}
      {!saved && <AppText color="textMuted">Die Regel ist zuerst ausgeschaltet. Du schaltest sie danach selbst ein.</AppText>}
      {error && <AppText color="expense">{error}</AppText>}
      <Button label="Speichern" disabled={busy} onPress={save} />
      {saved && (
        <ConfirmButton
          label="Sparregel löschen"
          confirmLabel="Ja, Sparregel löschen"
          disabled={busy}
          onConfirm={() =>
            void run(async () => {
              await session.savings().removeRule(saved.id);
              router.back();
            }, 'Die Sparregel wurde nicht gelöscht.')
          }
        />
      )}
    </FormScreen>
  );
}
