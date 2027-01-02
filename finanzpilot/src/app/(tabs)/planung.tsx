import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAction } from '@/bookkeeping/use-action';
import { BudgetRow, GoalRow } from '@/bookkeeping/plan-rows';
import { usePlan } from '@/bookkeeping/use-plan';
import { Amount } from '@/components/amount';
import { ActionRow } from '@/components/action-row';
import { AppText } from '@/components/app-text';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { Icon } from '@/components/icon';
import { SummaryRow } from '@/components/summary-row';
import { TabScreen } from '@/components/tab-screen';
import { budgetStatus } from '@/domain/budgets';
import { categoryIcon, type Category } from '@/domain/categories';
import { addDays, endOfMonth, formatDate, monthOf, today } from '@/domain/date';
import { averageSurplus } from '@/domain/forecast';
import { savedFor } from '@/domain/goals';
import { formatEuro } from '@/domain/money';
import {
  detectRecurring,
  intervals,
  monthlyCents,
  openThisMonth,
  priceChange,
  resolveOccurrences,
  type NewRecurringRule,
  type Occurrence,
  type RecurringRule,
} from '@/domain/recurring';
import { useSession } from '@/session/session-provider';
import { minTouchSize, spacing } from '@/theme/tokens';

const UPCOMING_DAYS = 31;

const signed = ({ kind, cents }: NewRecurringRule) => (kind === 'income' ? cents : -cents);

export default function PlanningScreen() {
  const router = useRouter();
  const { session } = useSession();
  const { plan, failed, reload } = usePlan();
  const { busy, error, run } = useAction();

  const { recurring: rules = [], transactions = [], categories = [], ignored = [] } = plan ?? {};
  const now = today();
  const monthEnd = endOfMonth(monthOf(now));
  const upcomingUntil = addDays(now, UPCOMING_DAYS);
  const occurrences = resolveOccurrences(
    rules,
    transactions,
    now,
    upcomingUntil > monthEnd ? upcomingUntil : monthEnd,
  );
  const suggestions = detectRecurring({ transactions, rules, ignored, today: now });
  const active = rules.filter(({ endDate }) => !endDate || endDate >= now);
  const sumOf = (items: NewRecurringRule[], kind: 'expense' | 'income') =>
    items.filter((item) => item.kind === kind).reduce((sum, item) => sum + monthlyCents(item), 0);
  const openExpenses = openThisMonth(occurrences, now)
    .filter(({ rule }) => rule.kind === 'expense')
    .reduce((sum, { rule }) => sum + rule.cents, 0);
  const upcoming = occurrences.filter(
    ({ state, dueDate }) =>
      (state === 'planned' && dueDate <= upcomingUntil) ||
      (state === 'missing' && dueDate >= addDays(now, -UPCOMING_DAYS)),
  );
  const openRule = (id: number) => router.push({ pathname: '/dauerzahlung', params: { id: String(id) } });

  return (
    <TabScreen title="Planung">
      {failed && <AppText color="expense">Deine Planung konnte nicht geladen werden.</AppText>}
      {error && <AppText color="expense">{error}</AppText>}

      {plan && (
        <>
          <View style={styles.section}>
            <AppText variant="heading">Budgets</AppText>
            {plan.budgets.length > 0 ? (
              <Card>
                {budgetStatus(plan.budgets, plan, now).map((status) => (
                  <BudgetRow
                    key={status.budget.categoryId}
                    status={status}
                    categories={categories}
                    onPress={() =>
                      router.push({ pathname: '/budget', params: { categoryId: status.budget.categoryId } })
                    }
                  />
                ))}
              </Card>
            ) : (
              <AppText color="textMuted">Lege fest, wie viel du in einer Kategorie höchstens ausgeben willst.</AppText>
            )}
            <Button label="Budget anlegen" variant="secondary" onPress={() => router.push('/budget')} />
          </View>
          <View style={styles.section}>
            <AppText variant="heading">Sparziele</AppText>
            {plan.goals.length > 0 ? (
              <Card>
                {plan.goals.map((goal) => (
                  <GoalRow
                    key={goal.id}
                    goal={goal}
                    saved={savedFor(goal, plan, now)}
                    monthlySurplus={averageSurplus(transactions, now)}
                    onPress={() => router.push({ pathname: '/sparziel', params: { id: String(goal.id) } })}
                  />
                ))}
              </Card>
            ) : (
              <AppText color="textMuted">Spare auf etwas Bestimmtes, zum Beispiel Urlaub oder eine Reserve.</AppText>
            )}
            <Button label="Sparziel anlegen" variant="secondary" onPress={() => router.push('/sparziel')} />
            <ActionRow
              icon={{ ios: 'arrow.right.circle', android: 'savings' }}
              title="Sparautomatik"
              description="Vorschläge, wann du wie viel zur Seite legst"
              onPress={() => router.push('/sparautomatik')}
            />
          </View>
        </>
      )}

      {active.length > 0 && (
        <Card>
          <AppText variant="heading">Feste Beträge</AppText>
          <SummaryRow label="Ausgaben im Monat" cents={sumOf(active, 'expense')} />
          <SummaryRow label="Einnahmen im Monat" cents={sumOf(active, 'income')} />
          <SummaryRow label="Diesen Monat noch zu zahlen" cents={openExpenses} />
          <AppText variant="caption" color="textMuted">
            Das sind Schätzungen aus deinen wiederkehrenden Zahlungen. Jährliche Beträge sind auf den Monat umgelegt.
          </AppText>
        </Card>
      )}

      {suggestions.length > 0 && (
        <View style={styles.section}>
          <AppText variant="heading">Erkannt in deinen Buchungen</AppText>
          {suggestions.map((rule) => (
            <Card key={`${rule.kind}|${rule.pattern}`}>
              <RuleText rule={rule} categories={categories} />
              <View style={styles.actions}>
                <Button
                  label="Übernehmen"
                  variant="secondary"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await session.recurring().add(rule);
                      await reload();
                    }, 'Die Zahlung wurde nicht gespeichert.')
                  }
                />
                <Button
                  label="Nicht regelmäßig"
                  variant="ghost"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await session.recurring().ignore(rule);
                      await reload();
                    }, 'Das wurde nicht gespeichert.')
                  }
                />
              </View>
            </Card>
          ))}
        </View>
      )}

      {upcoming.length > 0 && (
        <View style={styles.section}>
          <AppText variant="heading">Nächste Termine</AppText>
          <Card>
            {upcoming.map((item) => (
              <OccurrenceRow
                key={`${item.rule.id}|${item.dueDate}`}
                item={item}
                onPress={() => openRule(item.rule.id)}
              />
            ))}
          </Card>
        </View>
      )}

      {plan && rules.length === 0 && suggestions.length === 0 && (
        <EmptyState
          icon={{ ios: 'arrow.triangle.2.circlepath', android: 'autorenew' }}
          title="Noch keine festen Zahlungen"
          description="FinanzPilot erkennt Miete, Gehalt und Abos, sobald sie mehrmals in deinen Buchungen stehen. Du kannst sie auch selbst anlegen."
        />
      )}

      {rules.length > 0 && (
        <View style={styles.section}>
          <AppText variant="heading">Wiederkehrende Zahlungen</AppText>
          <Card>
            {rules.map((rule) => {
              const change = priceChange(occurrences.filter((item) => item.rule.id === rule.id));
              return (
                <Pressable
                  key={rule.id}
                  accessibilityRole="button"
                  onPress={() => openRule(rule.id)}
                  style={({ pressed }) => pressed && styles.pressed}>
                  <RuleText rule={rule} categories={categories} />
                  {change && (
                    <AppText variant="caption" color="expense">
                      Neuer Betrag seit {formatDate(change.date)}: {formatEuro(change.cents)}
                    </AppText>
                  )}
                  {rule.endDate && rule.endDate < now && (
                    <AppText variant="caption" color="textMuted">
                      Beendet am {formatDate(rule.endDate)}
                    </AppText>
                  )}
                </Pressable>
              );
            })}
          </Card>
        </View>
      )}
      <Button label="Zahlung anlegen" onPress={() => router.push('/dauerzahlung')} />
    </TabScreen>
  );
}

function RuleText({ rule, categories }: { rule: NewRecurringRule | RecurringRule; categories: Category[] }) {
  const category = categories.find(({ id }) => id === rule.categoryId);
  return (
    <View style={styles.row}>
      <Icon name={categoryIcon(category)} color="primary" />
      <View style={styles.text}>
        <AppText variant="bodyStrong">{rule.name}</AppText>
        <AppText variant="caption" color="textMuted">
          {[intervals[rule.interval].label, category?.name].filter(Boolean).join(' · ')}
        </AppText>
      </View>
      <Amount cents={signed(rule)} signed />
    </View>
  );
}

function OccurrenceRow({ item: { rule, dueDate, state }, onPress }: { item: Occurrence; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.text}>
        <AppText variant="bodyStrong">{rule.name}</AppText>
        <AppText variant="caption" color={state === 'missing' ? 'expense' : 'textMuted'}>
          {state === 'missing'
            ? `Erwartet am ${formatDate(dueDate)}, noch keine Buchung gefunden`
            : `Geplant am ${formatDate(dueDate)}`}
        </AppText>
      </View>
      <Amount cents={signed(rule)} signed />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: minTouchSize + spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pressed: { opacity: 0.6 },
  text: { flex: 1 },
});
