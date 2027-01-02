import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { CategoryPicker } from '@/bookkeeping/category-picker';
import { useAction } from '@/bookkeeping/use-action';
import { usePlan, type Plan } from '@/bookkeeping/use-plan';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { ChipPicker } from '@/components/chip-picker';
import { ConfirmButton } from '@/components/confirm-button';
import { FormScreen } from '@/components/form-screen';
import { TextField } from '@/components/text-field';
import { budgetPeriodKeys, budgetPeriods, type Budget, type BudgetPeriod } from '@/domain/budgets';
import { categoryLabel } from '@/domain/categories';
import { parseEuro, toAmountText } from '@/domain/money';
import { useSession } from '@/session/session-provider';

export default function BudgetScreen() {
  const { categoryId } = useLocalSearchParams<{ categoryId?: string }>();
  const { plan, failed } = usePlan();
  const saved = plan?.budgets.find((budget) => budget.categoryId === categoryId);
  if (failed || (plan && categoryId && !saved)) {
    return (
      <FormScreen>
        <AppText color="expense">Das Budget konnte nicht geladen werden.</AppText>
      </FormScreen>
    );
  }
  return plan && <BudgetForm plan={plan} saved={saved} />;
}

function BudgetForm({ plan, saved }: { plan: Plan; saved?: Budget }) {
  const { session } = useSession();
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [categoryId, setCategoryId] = useState(saved?.categoryId ?? null);
  const [period, setPeriod] = useState<BudgetPeriod>(saved?.period ?? 'monthly');
  const [amount, setAmount] = useState(saved ? toAmountText(saved.cents) : '');
  const [submitted, setSubmitted] = useState(false);
  const cents = parseEuro(amount);
  const validAmount = cents !== null && cents > 0;
  const replaces = !saved && plan.budgets.some((budget) => budget.categoryId === categoryId);

  function save() {
    setSubmitted(true);
    if (!categoryId || !validAmount) return;
    void run(async () => {
      await session.budgets().save({ categoryId, period, cents });
      router.back();
    }, 'Das Budget wurde nicht gespeichert. Versuche es erneut.');
  }

  return (
    <FormScreen>
      <Stack.Screen options={{ title: saved ? 'Budget bearbeiten' : 'Budget anlegen' }} />
      {saved ? (
        <AppText variant="heading">{categoryLabel(plan.categories, saved.categoryId)}</AppText>
      ) : (
        <CategoryPicker
          categories={plan.categories}
          kind="expense"
          selected={categoryId}
          onSelect={setCategoryId}
        />
      )}
      {submitted && !categoryId && <AppText color="expense">Wähle eine Kategorie.</AppText>}
      <ChipPicker
        label="Zeitraum"
        options={budgetPeriodKeys.map((key) => ({ value: key, label: budgetPeriods[key] }))}
        selected={period}
        onSelect={setPeriod}
      />
      <TextField
        label="Höchstens in Euro"
        keyboardType="decimal-pad"
        placeholder="400"
        value={amount}
        onChangeText={setAmount}
        error={submitted && !validAmount ? 'Trage den Betrag ein, zum Beispiel 400.' : undefined}
      />
      {replaces && <AppText>Für diese Kategorie gibt es schon ein Budget. Speichern ersetzt es.</AppText>}
      {error && <AppText color="expense">{error}</AppText>}
      <Button label="Speichern" disabled={busy} onPress={save} />
      {saved && (
        <ConfirmButton
          label="Budget löschen"
          confirmLabel="Ja, Budget löschen"
          disabled={busy}
          onConfirm={() =>
            void run(async () => {
              await session.budgets().remove(saved.categoryId);
              router.back();
            }, 'Das Budget wurde nicht gelöscht.')
          }
        />
      )}
    </FormScreen>
  );
}
