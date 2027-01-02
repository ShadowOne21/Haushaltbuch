import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AccountList } from '@/bookkeeping/account-list';
import { refreshActivity } from '@/bookkeeping/activity';
import { BudgetRow, GoalRow } from '@/bookkeeping/plan-rows';
import { TransactionList } from '@/bookkeeping/transaction-list';
import { useBankSync } from '@/bookkeeping/use-bank-sync';
import { useLoaded } from '@/bookkeeping/use-loaded';
import { loadPlan, type Plan } from '@/bookkeeping/use-plan';
import { ActionRow } from '@/components/action-row';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { EmptyState } from '@/components/empty-state';
import { SummaryRow } from '@/components/summary-row';
import { TabScreen } from '@/components/tab-screen';
import { WealthCard } from '@/components/wealth-card';
import { budgetStatus } from '@/domain/budgets';
import { endOfMonth, formatDate, monthOf, today } from '@/domain/date';
import { averageSurplus, forecastMonth } from '@/domain/forecast';
import { savedFor } from '@/domain/goals';
import { openThisMonth, resolveOccurrences } from '@/domain/recurring';
import { balanceOf, inMonth, totalsOf } from '@/domain/transactions';
import type { Session } from '@/session/session';
import { spacing } from '@/theme/tokens';

const RECENT = 5;
const UPCOMING = 3;

async function loadOverview(session: Session) {
  const plan = await loadPlan(session);
  const unseen = await refreshActivity(session, plan);
  return { plan, unseen };
}

export default function OverviewScreen() {
  const router = useRouter();
  const { data, failed, reload } = useLoaded(loadOverview);
  const syncProblem = useBankSync(reload);
  const { plan, unseen = 0 } = data ?? {};
  const { accounts = [], transactions = [] } = plan ?? {};
  const now = today();
  const booked = transactions.filter(({ date }) => date <= now);
  const { income, expenses } = totalsOf(inMonth(booked, monthOf(now)));
  const balances = accounts.map((account) => ({ account, balance: balanceOf(account, booked, now) }));
  const total = balances.reduce((sum, { balance }) => sum + balance, 0);
  const isEmpty = plan && accounts.length === 0 && transactions.length === 0;

  return (
    <TabScreen title="Übersicht">
      <WealthCard total={total} income={income} expenses={expenses} />
      {failed && <AppText color="expense">Deine Daten konnten nicht geladen werden.</AppText>}
      {syncProblem && (
        <ActionRow
          icon={{ ios: 'exclamationmark.triangle', android: 'warning' }}
          title="Bankabruf prüfen"
          description={syncProblem}
          onPress={() => router.push('/bank')}
        />
      )}
      {unseen > 0 && (
        <ActionRow
          icon={{ ios: 'bell', android: 'notifications' }}
          title={unseen === 1 ? 'Eine Neuigkeit' : `${unseen} Neuigkeiten`}
          description="Budgets, Zahlungen und Sparziele"
          onPress={() => router.push('/neuigkeiten')}
        />
      )}
      {plan && accounts.length === 0 && (
        <ActionRow
          icon={{ ios: 'building.columns', android: 'account_balance' }}
          title="Erstes Konto anlegen"
          description="Damit FinanzPilot dein Vermögen berechnen kann"
          onPress={() => router.push('/konto-bearbeiten')}
        />
      )}
      {isEmpty && (
        <ActionRow
          icon={{ ios: 'arrow.counterclockwise', android: 'settings_backup_restore' }}
          title="Backup wiederherstellen"
          description="Wenn du FinanzPilot schon auf einem anderen Handy nutzt"
          onPress={() => router.push('/backup')}
        />
      )}
      <ActionRow
        icon={{ ios: 'plus', android: 'add' }}
        title="Neue Buchung"
        description="Einnahme, Ausgabe oder Umbuchung"
        onPress={() => router.push('/buchung')}
      />
      <ActionRow
        icon={{ ios: 'camera', android: 'photo_camera' }}
        title="Quittung fotografieren"
        description="Wird auf deinem Gerät ausgelesen"
        onPress={() => router.push('/quittung-scannen')}
      />
      <ActionRow
        icon={{ ios: 'sparkles', android: 'auto_awesome' }}
        title="Frag den Assistenten"
        description="Sparziele berechnen, Budgets verstehen"
        onPress={() => router.push('/chat')}
      />
      {plan && booked.length > 0 && (
        <>
          <ForecastCard plan={plan} />
          <ActionRow
            icon={{ ios: 'chart.bar', android: 'bar_chart' }}
            title="Auswertung"
            description="Monate und Jahre vergleichen"
            onPress={() => router.push('/auswertung')}
          />
        </>
      )}
      {plan && <PlanCard plan={plan} />}
      {balances.some(({ account }) => !account.archived) && (
        <View style={styles.list}>
          <AppText variant="heading">Konten</AppText>
          <AccountList accounts={balances.filter(({ account }) => !account.archived)} />
        </View>
      )}
      {plan && booked.length > 0 && (
        <View style={styles.list}>
          <AppText variant="heading">Letzte Buchungen</AppText>
          <TransactionList transactions={booked.slice(0, RECENT)} ledger={plan} />
        </View>
      )}
      {plan && booked.length === 0 && (
        <EmptyState
          icon={{ ios: 'chart.bar', android: 'bar_chart' }}
          title="Noch keine Buchungen"
          description="Sobald du etwas buchst, siehst du hier, wie dein Monat läuft."
        />
      )}
    </TabScreen>
  );
}

function ForecastCard({ plan }: { plan: Plan }) {
  const now = today();
  const forecast = forecastMonth(plan, now);
  const upcoming = openThisMonth(
    resolveOccurrences(plan.recurring, plan.transactions, now, endOfMonth(monthOf(now))),
    now,
  ).filter(({ rule }) => rule.kind === 'expense');
  return (
    <Card>
      <AppText variant="heading">Bis zum Monatsende</AppText>
      <SummaryRow label="Erwartete Ausgaben im Monat" cents={forecast.expenses} />
      <SummaryRow label="Bleibt vom Monat übrig" cents={forecast.surplus} signed />
      <SummaryRow label="Geld am Monatsende" cents={forecast.endBalance} />
      <AppText variant="caption" color="textMuted">
        Das ist eine Schätzung, kein Kontostand. Sparkonten sind nicht eingerechnet.{' '}
        {forecast.hasHistory
          ? 'Alltagsausgaben sind aus den letzten Monaten hochgerechnet.'
          : 'Alltagsausgaben fehlen noch, bis ein ganzer Monat erfasst ist.'}
      </AppText>
      {upcoming.length > 0 && <AppText variant="bodyStrong">Noch zu zahlen</AppText>}
      {upcoming.slice(0, UPCOMING).map(({ rule, dueDate }) => (
        <SummaryRow
          key={`${rule.id}|${dueDate}`}
          label={`${rule.name}, ${formatDate(dueDate).slice(0, 6)}`}
          cents={rule.cents}
        />
      ))}
      {upcoming.length > UPCOMING && (
        <AppText variant="caption" color="textMuted">
          Und {upcoming.length - UPCOMING} weitere unter Planung
        </AppText>
      )}
    </Card>
  );
}

/** Sparziele immer, Budgets nur wenn es eng wird. */
function PlanCard({ plan }: { plan: Plan }) {
  const router = useRouter();
  const now = today();
  const budgets = budgetStatus(plan.budgets, plan, now).filter(({ state }) => state !== 'ok');
  if (budgets.length === 0 && plan.goals.length === 0) return null;
  return (
    <Card>
      <AppText variant="heading">{plan.goals.length > 0 ? 'Sparziele und Budgets' : 'Budgets'}</AppText>
      {budgets.map((status) => (
        <BudgetRow
          key={status.budget.categoryId}
          status={status}
          categories={plan.categories}
          onPress={() => router.push({ pathname: '/budget', params: { categoryId: status.budget.categoryId } })}
        />
      ))}
      {plan.goals.map((goal) => (
        <GoalRow
          key={goal.id}
          goal={goal}
          saved={savedFor(goal, plan, now)}
          monthlySurplus={averageSurplus(plan.transactions, now)}
          onPress={() => router.push({ pathname: '/sparziel', params: { id: String(goal.id) } })}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });
