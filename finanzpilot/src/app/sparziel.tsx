import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { useAction } from '@/bookkeeping/use-action';
import { usePlan, type Plan } from '@/bookkeeping/use-plan';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import { accountKinds } from '@/domain/accounts';
import { formatDate, parseDate } from '@/domain/date';
import type { Goal } from '@/domain/goals';
import { parseEuro, toAmountText } from '@/domain/money';
import { useSession } from '@/session/session-provider';

export default function GoalScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { plan, failed } = usePlan();
  const saved = plan?.goals.find((goal) => goal.id === Number(id));
  if (failed || (plan && id && !saved)) {
    return (
      <FormScreen>
        <AppText color="expense">Das Sparziel konnte nicht geladen werden.</AppText>
      </FormScreen>
    );
  }
  return plan && <GoalForm plan={plan} saved={saved} />;
}

function GoalForm({ plan, saved }: { plan: Plan; saved?: Goal }) {
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [name, setName] = useState(saved?.name ?? '');
  const [target, setTarget] = useState(saved ? toAmountText(saved.targetCents) : '');
  const [accountId, setAccountId] = useState(saved?.accountId ?? null);
  const [savedText, setSavedText] = useState(saved ? toAmountText(saved.savedCents) : '');
  const [date, setDate] = useState(saved?.targetDate ? formatDate(saved.targetDate) : '');
  const [submitted, setSubmitted] = useState(false);

  const targetCents = parseEuro(target);
  const validTarget = targetCents !== null && targetCents > 0;
  const savedCents = savedText.trim() === '' ? 0 : parseEuro(savedText);
  const validSaved = savedCents !== null && savedCents >= 0;
  const targetDate = date.trim() === '' ? null : parseDate(date);
  const validDate = date.trim() === '' || targetDate !== null;

  function save() {
    setSubmitted(true);
    if (name.trim() === '' || !validTarget || !validSaved || !validDate) return;
    const goal = { name: name.trim(), targetCents, savedCents, accountId, targetDate };
    void run(async () => {
      if (saved) await session.goals().update({ ...goal, id: saved.id });
      else await session.goals().add(goal);
      router.back();
    }, 'Das Sparziel wurde nicht gespeichert. Versuche es erneut.');
  }

  return (
    <FormScreen>
      <Stack.Screen options={{ title: saved ? 'Sparziel bearbeiten' : 'Sparziel anlegen' }} />
      <TextField
        label="Wofür sparst du?"
        placeholder="Zum Beispiel Urlaub"
        maxLength={40}
        value={name}
        onChangeText={setName}
        error={submitted && name.trim() === '' ? 'Gib dem Ziel einen Namen.' : undefined}
      />
      <TextField
        label="Zielbetrag in Euro"
        keyboardType="decimal-pad"
        placeholder="3.000"
        value={target}
        onChangeText={setTarget}
        error={submitted && !validTarget ? 'Trage den Betrag ein, zum Beispiel 3000.' : undefined}
      />
      <TextField
        label="Zieltermin"
        keyboardType="numbers-and-punctuation"
        placeholder="Offen"
        value={date}
        onChangeText={setDate}
        error={submitted && !validDate ? 'Trage das Datum ein, zum Beispiel 31.12.2027, oder lass es leer.' : undefined}
      />
      <ChipPicker<number | null>
        label="Wo liegt das Geld?"
        options={[
          { value: null, label: 'Selbst eintragen' },
          ...plan.accounts
            .filter(({ id, archived }) => !archived || id === saved?.accountId)
            .map((account) => ({ value: account.id, label: account.name, icon: accountKinds[account.kind].icon })),
        ]}
        selected={accountId}
        onSelect={setAccountId}
      />
      {accountId === null ? (
        <TextField
          label="Schon gespart in Euro"
          keyboardType="decimal-pad"
          placeholder="0"
          value={savedText}
          onChangeText={setSavedText}
          error={submitted && !validSaved ? 'Trage den Betrag ein, zum Beispiel 250.' : undefined}
        />
      ) : (
        <AppText variant="caption" color="textMuted">
          Der ganze Stand dieses Kontos zählt als gespart.
        </AppText>
      )}
      {error && <AppText color="expense">{error}</AppText>}
      <Button label="Speichern" disabled={busy} onPress={save} />
      {saved && (
        <ConfirmButton
          label="Sparziel löschen"
          confirmLabel="Ja, Sparziel löschen"
          disabled={busy}
          onConfirm={() =>
            void run(async () => {
              await session.goals().remove(saved.id);
              router.back();
            }, 'Das Sparziel wurde nicht gelöscht.')
          }
        />
      )}
    </FormScreen>
  );
}
