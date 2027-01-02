import { Pressable, StyleSheet } from 'react-native';

import { AppText } from '@/components/app-text';
import { ProgressBar } from '@/components/progress-bar';
import type { BudgetStatus } from '@/domain/budgets';
import { categoryLabel, type Category } from '@/domain/categories';
import { formatDate, formatMonth, today } from '@/domain/date';
import { planGoal, type Goal } from '@/domain/goals';
import { formatEuro, type Cents } from '@/domain/money';
import { spacing } from '@/theme/tokens';

type BudgetRowProps = { status: BudgetStatus; categories: Category[]; onPress: () => void };

export function BudgetRow({ status: { budget, spent, state }, categories, onPress }: BudgetRowProps) {
  const left = budget.cents - spent;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <AppText variant="bodyStrong">{categoryLabel(categories, budget.categoryId)}</AppText>
      <ProgressBar share={spent / budget.cents} color={state === 'over' ? 'expense' : 'primary'} />
      <AppText variant="caption" color="textMuted">
        {formatEuro(spent)} von {formatEuro(budget.cents)} {budget.period === 'monthly' ? 'im Monat' : 'im Jahr'}
      </AppText>
      <AppText variant="caption" color={state === 'over' ? 'expense' : 'text'}>
        {left < 0 ? `${formatEuro(-left)} über dem Budget` : `Noch ${formatEuro(left)}`}
        {state === 'near' && ', bald aufgebraucht'}
      </AppText>
    </Pressable>
  );
}

type GoalRowProps = { goal: Goal; saved: Cents; monthlySurplus: Cents | null; onPress: () => void };

export function GoalRow({ goal, saved, monthlySurplus, onPress }: GoalRowProps) {
  const { missing, neededMonthly, expectedMonth } = planGoal(goal, saved, today(), monthlySurplus);
  const late = goal.targetDate !== null && goal.targetDate < today();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <AppText variant="bodyStrong">{goal.name}</AppText>
      <ProgressBar share={saved / goal.targetCents} />
      <AppText variant="caption" color="textMuted">
        {formatEuro(saved)} von {formatEuro(goal.targetCents)}
      </AppText>
      {missing === 0 && (
        <AppText variant="caption" color="income">
          Ziel erreicht
        </AppText>
      )}
      {missing > 0 && goal.targetDate && (
        <AppText variant="caption" color={late ? 'expense' : 'text'}>
          {late
            ? `Der Termin am ${formatDate(goal.targetDate)} ist vorbei, es fehlen ${formatEuro(missing)}`
            : `Bis ${formatDate(goal.targetDate)} brauchst du ${formatEuro(neededMonthly ?? missing)} im Monat`}
        </AppText>
      )}
      {missing > 0 && expectedMonth && (
        <AppText variant="caption" color="textMuted">
          Geschätzt erreicht im {formatMonth(expectedMonth)}, wenn alles Übrige hierhin geht
        </AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.xs, paddingVertical: spacing.sm },
  pressed: { opacity: 0.6 },
});
