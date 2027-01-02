import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CategoryPicker } from '@/bookkeeping/category-picker';
import { useAction } from '@/bookkeeping/use-action';
import { useAutomation, type Automation } from '@/bookkeeping/use-automation';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import { accountKinds } from '@/domain/accounts';
import { addDays, formatDate, parseDate, today } from '@/domain/date';
import { formatEuro, parseEuro, toAmountText } from '@/domain/money';
import {
  intervalKeys,
  intervals,
  priceChange,
  resolveOccurrences,
  type Interval,
  type Occurrence,
  type RecurringRule,
} from '@/domain/recurring';
import { containsPattern, merchantKey, normalizeText } from '@/domain/text';
import { useSession } from '@/session/session-provider';
import { spacing } from '@/theme/tokens';

const PAST_SHOWN = 12;

export default function RecurringScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { automation, failed, reload } = useAutomation();
  const saved = id ? automation?.recurring.find((rule) => rule.id === Number(id)) : undefined;

  if (failed || (automation && id && !saved)) {
    return (
      <FormScreen>
        <AppText color="expense">Die Zahlung konnte nicht geladen werden.</AppText>
      </FormScreen>
    );
  }
  return automation && <RecurringForm automation={automation} saved={saved} onChanged={reload} />;
}

type RecurringFormProps = { automation: Automation; saved?: RecurringRule; onChanged: () => Promise<void> };

function RecurringForm({ automation, saved, onChanged }: RecurringFormProps) {
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [kind, setKind] = useState(saved?.kind ?? 'expense');
  const [name, setName] = useState(saved?.name ?? '');
  const [amount, setAmount] = useState(saved ? toAmountText(saved.cents) : '');
  const [interval, setInterval] = useState<Interval>(saved?.interval ?? 'monthly');
  const [start, setStart] = useState(formatDate(saved?.startDate ?? today()));
  const [end, setEnd] = useState(saved?.endDate ? formatDate(saved.endDate) : '');
  const [text, setText] = useState(saved?.pattern ?? '');
  const [accountId, setAccountId] = useState(saved?.accountId ?? null);
  const [categoryId, setCategoryId] = useState(saved?.categoryId ?? null);
  const [submitted, setSubmitted] = useState(false);

  const cents = parseEuro(amount);
  const validAmount = cents !== null && cents > 0;
  const startDate = parseDate(start);
  const endDate = end.trim() === '' ? null : parseDate(end);
  const validEnd = end.trim() === '' || (endDate !== null && (!startDate || endDate >= startDate));
  const pattern = normalizeText(text) || merchantKey(name);

  function save() {
    setSubmitted(true);
    if (pattern === '' || name.trim() === '' || !validAmount || !startDate || !validEnd) return;
    const rule = { name: name.trim(), kind, cents, interval, startDate, endDate, pattern, accountId, categoryId };
    void run(async () => {
      if (saved) await session.recurring().update({ ...rule, id: saved.id });
      else await session.recurring().add(rule);
      router.back();
    }, 'Die Zahlung wurde nicht gespeichert. Versuche es erneut.');
  }

  return (
    <FormScreen>
      <Stack.Screen options={{ title: saved ? saved.name : 'Zahlung anlegen' }} />
      {saved && (
        <Occurrences
          automation={automation}
          rule={saved}
          onChanged={onChanged}
          onNewAmount={(value) => setAmount(toAmountText(value))}
        />
      )}
      <ChipPicker<'expense' | 'income'>
        label="Art"
        options={[
          { value: 'expense', label: 'Ausgabe' },
          { value: 'income', label: 'Einnahme' },
        ]}
        selected={kind}
        onSelect={(next) => {
          setKind(next);
          setCategoryId(null);
        }}
      />
      <TextField
        label="Name"
        placeholder="Zum Beispiel Miete"
        maxLength={80}
        value={name}
        onChangeText={setName}
        error={submitted && (name.trim() === '' || pattern === '') ? 'Gib der Zahlung einen Namen.' : undefined}
      />
      <TextField
        label="Betrag in Euro"
        keyboardType="decimal-pad"
        placeholder="12,99"
        value={amount}
        onChangeText={setAmount}
        error={submitted && !validAmount ? 'Trage den Betrag ein, zum Beispiel 12,99.' : undefined}
      />
      <ChipPicker
        label="Wie oft"
        options={intervalKeys.map((key) => ({ value: key, label: intervals[key].label }))}
        selected={interval}
        onSelect={setInterval}
      />
      <TextField
        label="Erster Termin"
        keyboardType="numbers-and-punctuation"
        placeholder="TT.MM.JJJJ"
        value={start}
        onChangeText={setStart}
        error={submitted && !startDate ? 'Trage das Datum ein, zum Beispiel 31.12.2026.' : undefined}
      />
      <TextField
        label="Letzter Termin"
        keyboardType="numbers-and-punctuation"
        placeholder="Offen"
        value={end}
        onChangeText={setEnd}
        error={submitted && !validEnd ? 'Trage ein Datum nach dem ersten Termin ein oder lass das Feld leer.' : undefined}
      />
      <TextField
        label="Text in der Buchung"
        placeholder={merchantKey(name) || 'Wie der Name'}
        maxLength={80}
        value={text}
        onChangeText={setText}
      />
      <AppText variant="caption" color="textMuted">
        Daran erkennt FinanzPilot, dass eine Buchung zu dieser Zahlung gehört. Ohne Eingabe gilt der Name.
      </AppText>
      <ChipPicker<number | null>
        label="Konto"
        options={[
          ...automation.accounts
            .filter(({ id, archived }) => !archived || id === saved?.accountId)
            .map((account) => ({
              value: account.id,
              label: account.name,
              icon: accountKinds[account.kind].icon,
            })),
          { value: null, label: 'Offen' },
        ]}
        selected={accountId}
        onSelect={setAccountId}
      />
      <CategoryPicker
        categories={automation.categories}
        kind={kind}
        selected={categoryId}
        onSelect={setCategoryId}
      />
      {error && <AppText color="expense">{error}</AppText>}
      <Button label="Speichern" disabled={busy} onPress={save} />
      {saved && (
        <ConfirmButton
          label="Zahlung löschen"
          confirmLabel="Ja, löschen. Die Buchungen bleiben"
          disabled={busy}
          onConfirm={() =>
            void run(async () => {
              await session.recurring().remove(saved.id);
              router.back();
            }, 'Die Zahlung wurde nicht gelöscht.')
          }
        />
      )}
    </FormScreen>
  );
}

const stateLabels: Record<Occurrence['state'], string> = {
  booked: 'Gebucht',
  planned: 'Geplant',
  missing: 'Noch keine Buchung gefunden',
  skipped: 'Fällt aus',
};

type OccurrencesProps = {
  automation: Automation;
  rule: RecurringRule;
  onChanged: () => Promise<void>;
  onNewAmount: (cents: number) => void;
};

/** Die Termine der Zahlung und die Buchungen, die dazu gefunden wurden. */
function Occurrences({ automation, rule, onChanged, onNewAmount }: OccurrencesProps) {
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const now = today();
  // Alle Zahlungen zusammen, damit zwei Verträge nicht dieselbe Buchung beanspruchen.
  const all = resolveOccurrences(automation.recurring, automation.transactions, now, addDays(now, 380)).filter(
    (item) => item.rule.id === rule.id,
  );
  const change = priceChange(all);
  // Sonst fände die App die eingetragene Buchung nicht wieder.
  const bookingText = containsPattern(rule.name, rule.pattern) ? rule.name : `${rule.name} (${rule.pattern})`;
  const next = all.findIndex(({ dueDate }) => dueDate > now);
  const end = next < 0 ? all.length : next + 1;
  const shown = all.slice(Math.max(0, end - PAST_SHOWN), end).reverse();

  return (
    <>
      {change && (
        <Card>
          <AppText variant="heading">Betrag geändert</AppText>
          <AppText>
            Am {formatDate(change.date)} wurden {formatEuro(change.cents)} gebucht statt {formatEuro(rule.cents)}.
          </AppText>
          <Button
            label="Neuen Betrag übernehmen"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              void run(async () => {
                await session.recurring().update({ ...rule, cents: change.cents });
                onNewAmount(change.cents);
                await onChanged();
              }, 'Der Betrag wurde nicht gespeichert.')
            }
          />
        </Card>
      )}
      <Card>
        <AppText variant="heading">Termine</AppText>
        {error && <AppText color="expense">{error}</AppText>}
        {shown.map(({ dueDate, state, transaction }) => (
          <View key={dueDate} style={styles.occurrence}>
            <AppText variant="bodyStrong">{formatDate(dueDate)}</AppText>
            <AppText variant="caption" color={state === 'missing' ? 'expense' : 'textMuted'}>
              {stateLabels[state]}
              {transaction && `: ${formatEuro(transaction.cents)} am ${formatDate(transaction.date)}`}
            </AppText>
            {!transaction && (
              <View style={styles.actions}>
                {state !== 'skipped' && (
                  <Button
                    label="Buchung eintragen"
                    variant="secondary"
                    onPress={() =>
                      router.push({
                        pathname: '/buchung',
                        params: {
                          kind: rule.kind,
                          merchant: bookingText,
                          cents: String(rule.cents),
                          date: dueDate,
                          ...(rule.accountId && { accountId: String(rule.accountId) }),
                          ...(rule.categoryId && { category: rule.categoryId }),
                        },
                      })
                    }
                  />
                )}
                <Button
                  label={state === 'skipped' ? 'Doch wieder planen' : 'Fällt aus'}
                  variant="ghost"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await session.recurring().setSkipped(rule.id, dueDate, state !== 'skipped');
                      await onChanged();
                    }, 'Das wurde nicht gespeichert.')
                  }
                />
              </View>
            )}
          </View>
        ))}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  occurrence: { gap: spacing.xs, paddingVertical: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
