import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useLedger, type Ledger } from '@/bookkeeping/use-ledger';
import { AppText } from '@/components/app-text';
import { Card } from '@/components/card';
import { ChipPicker } from '@/components/chip-picker';
import { FormScreen } from '@/components/form-screen';
import { PeriodPicker } from '@/components/period-picker';
import { ProgressBar } from '@/components/progress-bar';
import { SummaryRow } from '@/components/summary-row';
import { compareCategories, incomeByCategory, inPeriod, monthsOfYear, movedToSavings } from '@/domain/analytics';
import { categoryLabel } from '@/domain/categories';
import { formatMonth, monthOf, shiftMonth, shortMonthName, today } from '@/domain/date';
import { formatEuro, type Cents } from '@/domain/money';
import { totalsOf } from '@/domain/transactions';
import { radius, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/use-theme';

const CHART_HEIGHT = 140;

export default function AnalyticsScreen() {
  const { ledger, failed } = useLedger();
  const [unit, setUnit] = useState<'Monat' | 'Jahr'>('Monat');
  const [month, setMonth] = useState(() => monthOf(today()));
  const year = month.slice(0, 4);
  return (
    <FormScreen>
      <ChipPicker
        label="Zeitraum"
        options={[
          { value: 'Monat', label: 'Monat' },
          { value: 'Jahr', label: 'Jahr' },
        ]}
        selected={unit}
        onSelect={setUnit}
      />
      <PeriodPicker
        label={unit === 'Monat' ? formatMonth(month) : year}
        unit={unit}
        onShift={(by) => setMonth(shiftMonth(month, unit === 'Monat' ? by : by * 12))}
      />
      {failed && <AppText color="expense">Die Auswertung konnte nicht geladen werden.</AppText>}
      {ledger && (
        <Report
          ledger={ledger}
          period={unit === 'Monat' ? month : year}
          previous={unit === 'Monat' ? shiftMonth(month, -1) : String(Number(year) - 1)}
          onMonth={(next) => {
            setMonth(next);
            setUnit('Monat');
          }}
        />
      )}
    </FormScreen>
  );
}

type ReportProps = { ledger: Ledger; period: string; previous: string; onMonth: (month: string) => void };

function Report({ ledger: { accounts, categories, transactions }, period, previous, onMonth }: ReportProps) {
  const isYear = period.length === 4;
  const booked = transactions.filter(({ date }) => date <= today());
  const current = inPeriod(booked, period);
  const before = inPeriod(booked, previous);
  const { income, expenses } = totalsOf(current);
  const previousLabel = isYear ? previous : formatMonth(previous);
  const totals = compareCategories(current, before, categories);
  const highest = Math.max(1, ...totals.map(({ cents }) => cents));

  if (current.length === 0) {
    return <AppText color="textMuted">In diesem Zeitraum gibt es noch keine Buchungen.</AppText>;
  }
  return (
    <>
      <Card>
        <SummaryRow label="Einnahmen" cents={income} />
        <SummaryRow label="Ausgaben" cents={expenses} />
        <SummaryRow label={income >= expenses ? 'Überschuss' : 'Fehlbetrag'} cents={income - expenses} signed />
        <SummaryRow label="Auf Sparkonten umgebucht" cents={movedToSavings(current, accounts)} />
        {before.length > 0 && (
          <AppText variant="caption" color="textMuted">
            {previousLabel}: Einnahmen {formatEuro(totalsOf(before).income)}, Ausgaben{' '}
            {formatEuro(totalsOf(before).expenses)}
          </AppText>
        )}
      </Card>
      {isYear && <YearChart months={monthsOfYear(booked, period)} onMonth={onMonth} />}
      {totals.length > 0 && (
        <Card>
          <AppText variant="heading">Ausgaben nach Kategorie</AppText>
          {totals.map(({ categoryId, cents, previous: earlier }) => (
            <View key={categoryId ?? 'unknown'} style={styles.category}>
              <SummaryRow label={categoryLabel(categories, categoryId)} cents={cents} />
              <ProgressBar share={cents / highest} />
              {before.length > 0 && (
                <AppText variant="caption" color="textMuted">
                  {compare(cents, earlier, previousLabel)}
                </AppText>
              )}
            </View>
          ))}
        </Card>
      )}
      {income > 0 && (
        <Card>
          <AppText variant="heading">Einnahmen nach Kategorie</AppText>
          {incomeByCategory(current).map(({ categoryId, cents }) => (
            <SummaryRow key={categoryId ?? 'unknown'} label={categoryLabel(categories, categoryId)} cents={cents} />
          ))}
        </Card>
      )}
    </>
  );
}

function compare(cents: Cents, earlier: Cents, label: string): string {
  const change = cents - earlier;
  if (change === 0) return `Gleich viel wie ${label}`;
  return `${formatEuro(Math.abs(change))} ${change > 0 ? 'mehr' : 'weniger'} als ${label}`;
}

type YearChartProps = { months: ReturnType<typeof monthsOfYear>; onMonth: (month: string) => void };

/** Tippen auf einen Monat zeigt seine Zahlen, die Tabelle darunter nennt alle. */
function YearChart({ months, onMonth }: YearChartProps) {
  const { colors } = useTheme();
  const highest = Math.max(1, ...months.flatMap(({ income, expenses }) => [income, expenses]));
  const height = (cents: Cents) => Math.max(cents > 0 ? 2 : 0, (Math.max(0, cents) / highest) * CHART_HEIGHT);
  const filled = months.filter(({ income, expenses }) => income !== 0 || expenses !== 0);
  return (
    <Card>
      <AppText variant="heading">Verlauf im Jahr</AppText>
      <View style={styles.legend}>
        <LegendItem label="Einnahmen" color={colors.chartIncome} />
        <LegendItem label="Ausgaben" color={colors.chartExpense} />
      </View>
      <View style={[styles.chart, { borderColor: colors.border }]}>
        {months.map(({ month, income, expenses }) => (
          <Pressable
            key={month}
            accessibilityRole="button"
            accessibilityLabel={`${formatMonth(month)}: Einnahmen ${formatEuro(income)}, Ausgaben ${formatEuro(expenses)}`}
            onPress={() => onMonth(month)}
            style={({ pressed }) => [styles.month, pressed && styles.pressed]}>
            <View style={[styles.bar, { height: height(income), backgroundColor: colors.chartIncome }]} />
            <View style={[styles.bar, { height: height(expenses), backgroundColor: colors.chartExpense }]} />
          </Pressable>
        ))}
      </View>
      <View style={styles.axis} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {months.map(({ month }) => (
          <AppText key={month} variant="caption" color="textMuted" style={styles.tick}>
            {shortMonthName(month).slice(0, 1)}
          </AppText>
        ))}
      </View>
      {filled.map(({ month, income, expenses }) => (
        <View key={month} style={styles.tableRow}>
          <AppText variant="caption" style={styles.tableMonth}>
            {shortMonthName(month)}
          </AppText>
          <AppText variant="caption" style={styles.tableValue}>
            {formatEuro(income)}
          </AppText>
          <AppText variant="caption" style={styles.tableValue}>
            {formatEuro(expenses)}
          </AppText>
        </View>
      ))}
    </Card>
  );
}

function LegendItem({ label, color }: { label: string; color: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <AppText variant="caption">{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  category: { gap: spacing.xs, paddingVertical: spacing.xs },
  legend: { flexDirection: 'row', gap: spacing.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  chart: { flexDirection: 'row', height: CHART_HEIGHT, borderBottomWidth: 1 },
  month: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
  bar: { width: 8, borderTopLeftRadius: spacing.xs, borderTopRightRadius: spacing.xs },
  axis: { flexDirection: 'row' },
  tick: { flex: 1, textAlign: 'center' },
  tableRow: { flexDirection: 'row', borderRadius: radius.md },
  tableMonth: { flex: 1 },
  tableValue: { flex: 2, textAlign: 'right', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.6 },
});
