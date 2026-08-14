// src/features/vehicle/VehicleScreen.tsx
//
// Does the truck pay for itself this month?
//
// Freight comes from the real bills marked "own vehicle", less the driver's
// per-trip pay and the month's running costs, measured against the EMI.
//
// Two views behind a toggle, on top of the month chips:
//
//   · OWN   — the truck's own month: EMI progress, net, running costs, and the
//             individual runs it made.
//   · HIRED — the runs that went out on a hired tempo. No EMI here, because a
//             hired tempo has no instalment to cover; it is a list and a total,
//             which is all the shop can act on.
//
// A run appears in either list only when the bill charged freight. See
// deliveries.ts for that rule and the tests that pin it.
//
// The old screen had a second "demo" mode — trips typed in by hand and measured
// straight against the EMI — which existed so the shop could model the truck
// before buying it. The truck has arrived, so the mode is gone at the user's
// request. The `vehicle_trips` table and its imported rows are deliberately left
// in the database; only the code that read them was removed, so nothing the shop
// entered has been destroyed.
//
// All the arithmetic is `liveVehicleStats` in pricing.ts, which the tests pin.
// Rates come from Settings rather than constants.

import React, { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import { DEFAULT_RATES, type Rates } from '../../core/config/rates';
import { formatMoney, ZERO, type Paise } from '../../core/models/money';
import { feedback } from '../../core/services/feedback';
import { getRates } from '../../core/repositories/settingsRepo';
import {
  addExpense,
  deleteExpense,
  deliveriesByMonth,
  listDeliveries,
  listExpenses,
  liveMonthFigures,
  monthKey,
  monthsWithData,
  type Delivery,
  type ExpenseCategory,
  type FleetMonth,
  type MonthFigures,
  type VehicleExpense,
} from '../../core/repositories/vehicleRepo';
import {
  buildFleetSeries,
  fleetShares,
  fleetTotals,
  locationLabel,
  summariseDeliveries,
} from './deliveries';
import { CHART_RANGES, type ChartRange } from './chartRange';
import { liveVehicleStats, type VehicleStats } from '../../core/services/pricing';
import {
  AmountSheet,
  AppBar,
  AppText,
  Badge,
  Button,
  Card,
  ConfirmSheet,
  Divider,
  fleetColors,
  FleetChart,
  KeyValueRow,
  ListRow,
  MoneyText,
  ProgressBar,
  palette,
  Screen,
  Section,
  spacing,
  StatTile,
  SwipeRow,
} from '../../design';

/**
 * What the Deliveries section is showing.
 *
 * Own and Hired are two halves of the same list; Chart is the same data drawn.
 * They share one switcher because you can only be looking at one of the three,
 * and a separate show/hide control for the chart would have let you end up with
 * both or neither.
 */
type VehicleView = 'own' | 'hired' | 'chart';

const VIEW_FILTERS: ReadonlyArray<{ value: VehicleView; label: string; icon: string }> = [
  { value: 'own', label: 'Own', icon: 'truck' },
  { value: 'hired', label: 'Hired', icon: 'truck-outline' },
  { value: 'chart', label: 'Chart', icon: 'chart-bar' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const CATEGORIES: ReadonlyArray<{ value: ExpenseCategory; label: string; icon: string }> = [
  { value: 'fuel', label: 'Fuel', icon: 'fuel' },
  { value: 'repair', label: 'Repair', icon: 'wrench-outline' },
  { value: 'toll', label: 'Toll', icon: 'road-variant' },
  { value: 'other', label: 'Other', icon: 'dots-horizontal' },
];

function monthLabel(key: string): string {
  const [year, month] = key.split('-');
  return `${MONTHS[Number(month) - 1] ?? month} ${year}`;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

export default function VehicleScreen() {
  const [rates, setRates] = useState<Rates>(DEFAULT_RATES);
  const [month, setMonth] = useState(monthKey());
  const [months, setMonths] = useState<string[]>([]);
  const [figures, setFigures] = useState<MonthFigures>({ freight: ZERO, trips: 0, expenses: ZERO });
  const [expenses, setExpenses] = useState<VehicleExpense[]>([]);
  const [view, setView] = useState<VehicleView>('own');
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [fleetMonths, setFleetMonths] = useState<FleetMonth[]>([]);
  const [chartRange, setChartRange] = useState<ChartRange>(6);

  const [expenseSheet, setExpenseSheet] = useState<ExpenseCategory | null>(null);
  const [removingExpense, setRemovingExpense] = useState<VehicleExpense | null>(null);

  const load = useCallback(async () => {
    try {
      setRates(await getRates());

      const known = await monthsWithData();
      const current = monthKey();
      const list = known.includes(current) ? known : [current, ...known];
      setMonths(list);

      const active = list.includes(month) ? month : list[0] ?? current;
      if (active !== month) setMonth(active);

      const [nextFigures, nextExpenses, nextDeliveries, nextFleet] = await Promise.all([
        liveMonthFigures(active),
        listExpenses(active),
        // Both are loaded whichever view is showing: they are two small indexed
        // aggregates, and paying for them up front is what makes switching
        // between the three pills instant rather than showing an empty frame.
        listDeliveries(active, view !== 'hired'),
        deliveriesByMonth(chartRange),
      ]);

      setFigures(nextFigures);
      setExpenses(nextExpenses);
      setDeliveries(nextDeliveries);
      setFleetMonths(nextFleet);
    } catch (err) {
      console.warn('[vehicle] load failed:', err);
    }
  }, [month, view, chartRange]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const deliverySummary = useMemo(() => summariseDeliveries(deliveries), [deliveries]);
  const fleetSeries = useMemo(() => buildFleetSeries(fleetMonths), [fleetMonths]);
  const fleetTotalCounts = useMemo(() => fleetTotals(fleetMonths), [fleetMonths]);
  const fleetShareCounts = useMemo(() => fleetShares(fleetTotalCounts), [fleetTotalCounts]);

  const stats: VehicleStats = useMemo(
    () => liveVehicleStats({ freight: figures.freight, trips: figures.trips, expenses: figures.expenses }, rates),
    [figures, rates],
  );

  const handleAddExpense = useCallback(
    async (amount: Paise) => {
      const category = expenseSheet;
      setExpenseSheet(null);
      if (category === null || amount <= 0) return;
      try {
        await addExpense({ spentOn: todayIso(), category, amount });
        // A running cost is money leaving, not a bill won — it gets the plain
        // item-added tick rather than the celebratory save sound.
        feedback.itemAdded();
        await load();
      } catch (err) {
        console.warn('[vehicle] add expense failed:', err);
        feedback.rejected();
      }
    },
    [expenseSheet, load],
  );

  /**
   * Deliveries: either the runs themselves, or the chart of them.
   *
   * One switcher, three states. The chart REPLACES the list rather than sitting
   * above it, because they answer the same question at two zoom levels — "which
   * runs happened" and "how has the own/hired mix moved" — and stacking both
   * made the section long enough that neither was readable without scrolling.
   *
   * The range pills appear only in the chart view. A control that does nothing
   * in two of three states is worse than one that comes and goes with its subject.
   */
  const deliveriesSection = (
    <Section title="Deliveries" appearIndex={4}>
      <View style={styles.filterBar}>
        <View style={styles.fleetRow}>
          {VIEW_FILTERS.map(option => (
            <Button
              key={option.value}
              label={option.label}
              icon={option.icon}
              size="medium"
              fullWidth={false}
              variant={option.value === view ? 'primary' : 'secondary'}
              onPress={() => {
                if (option.value !== view) {
                  // The fleet pills sound like the vehicle toggle they mirror on
                  // the Billing page; the chart pill sounds like a chart.
                  if (option.value === 'chart') feedback.chartFiltered();
                  else feedback.vehicleToggled(option.value === 'own');
                }
                setView(option.value);
              }}
            />
          ))}
        </View>

        {view === 'chart' ? (
          <View style={styles.fleetRow}>
            {CHART_RANGES.map(option => (
              <Button
                key={option.value}
                label={option.label}
                size="medium"
                fullWidth={false}
                variant={option.value === chartRange ? 'primary' : 'secondary'}
                onPress={() => {
                  if (option.value !== chartRange) feedback.chartFiltered();
                  setChartRange(option.value);
                }}
              />
            ))}
          </View>
        ) : null}
      </View>

      {view === 'chart' ? (
        fleetSeries.length > 1 ? (
          <>
            {/*
              One chart, four series: trips as grouped bars on the left axis, the
              money those trips made as lines on the right. See FleetChart for why
              two axes are used here when the rest of the app refuses them.
            */}
            <FleetChart data={fleetSeries} height={250} />

            <View style={styles.summaryRow}>
              <FleetSummary
                color={fleetColors.own}
                title="Own"
                trips={fleetTotalCounts.ownTrips}
                money={fleetTotalCounts.ownMoney}
                share={fleetShareCounts.own}
              />
              <FleetSummary
                color={fleetColors.hired}
                title="Hired"
                trips={fleetTotalCounts.hiredTrips}
                money={fleetTotalCounts.hiredMoney}
                share={fleetShareCounts.hired}
              />
            </View>

            <AppText variant="caption" tone="muted">
              Bars are trips (left), lines are the freight they earned (right). Read each against its
              own axis — the two scales are independent.
            </AppText>
          </>
        ) : (
          <AppText variant="caption" tone="muted">
            Not enough months yet to chart. Two months of deliveries will draw one.
          </AppText>
        )
      ) : deliveries.length === 0 ? (
        <AppText variant="caption" tone="muted">
          {view === 'own'
            ? 'No own-vehicle deliveries with freight this month.'
            : 'No hired-tempo deliveries with freight this month.'}
        </AppText>
      ) : (
        <>
          <Card padded={false}>
            {deliveries.map((delivery, index) => (
              <React.Fragment key={delivery.billId}>
                {index > 0 ? <Divider inset /> : null}
                <ListRow
                  icon={view === 'own' ? 'truck' : 'truck-outline'}
                  title={delivery.customerName}
                  subtitle={locationLabel(delivery.location)}
                  meta={`${delivery.billDate.slice(8)}/${delivery.billDate.slice(5, 7)}`}
                  amount={delivery.freight}
                  showChevron={false}
                />
              </React.Fragment>
            ))}
          </Card>
          <AppText variant="caption" tone="muted">
            {`${deliverySummary.count} deliver${deliverySummary.count === 1 ? 'y' : 'ies'} · ` +
              `${formatMoney(deliverySummary.totalFreight)} freight. ` +
              'Bills with no freight amount are not listed.'}
          </AppText>
        </>
      )}
    </Section>
  );

  return (
    <Screen scroll>
      <AppBar title="Vehicle" subtitle="Freight from your own-vehicle bills" />

      {months.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.monthRow}>
          {months.map(key => (
            <Button
              key={key}
              label={monthLabel(key)}
              size="medium"
              fullWidth={false}
              variant={key === month ? 'primary' : 'secondary'}
              onPress={() => setMonth(key)}
            />
          ))}
        </ScrollView>
      ) : null}

      {/* The one number: did the month cover the instalment? */}
      <Section title={monthLabel(month)} sheet appearIndex={0}>
        <View>
          <MoneyText
            value={(stats.surplus >= 0 ? stats.surplus : -stats.surplus) as Paise}
            size="display"
            tone={stats.emiCovered ? 'paid' : 'due'}
            animate
          />
          <View style={styles.headlineRow}>
            <AppText variant="label" tone="muted">
              {stats.emiCovered ? 'Surplus above the EMI' : 'Short of the EMI'}
            </AppText>
            <Badge
              label={stats.emiCovered ? 'Covered' : 'Not covered'}
              tone={stats.emiCovered ? 'paid' : 'due'}
              icon={stats.emiCovered ? 'check' : 'alert-circle-outline'}
            />
          </View>
        </View>

        {/* Clamped at 100% — the surplus is what shows by how much a month won.
            It fills on arrival and refills when another month is picked, which is
            what makes two months comparable at a glance. */}
        <ProgressBar
          percent={stats.percentOfEmi}
          color={stats.emiCovered ? palette.success : palette.accent}
          accessibilityLabel="Share of the EMI covered this month"
        />
        <AppText variant="caption" tone="muted">
          {`${Math.round(stats.percentOfEmi)}% of the ${formatMoney(rates.vehicleEmiPerMonth)} EMI covered`}
        </AppText>
      </Section>

      <Section title="This month" appearIndex={1}>
        <View style={styles.tiles}>
          <StatTile
            animate
            label="Freight"
            value={stats.freight}
            icon="cash-multiple"
            caption={`${stats.trips} deliver${stats.trips === 1 ? 'y' : 'ies'}`}
          />
          <StatTile label="Net" value={stats.net} icon="calculator-variant-outline" tone="primary" animate />
        </View>
      </Section>

      <Section title="Breakdown" sheet gap="xs" appearIndex={2}>
        <KeyValueRow label="Freight from bills" value={stats.freight} />
        <KeyValueRow
          label={`Driver pay (${stats.trips} × ${formatMoney(rates.driverPerTrip)})`}
          value={stats.driverCost}
          tone="due"
        />
        <KeyValueRow label="Running costs" value={stats.expenses} tone="due" />
        <KeyValueRow label="EMI to cover" value={rates.vehicleEmiPerMonth} />
        <KeyValueRow
          label={stats.emiCovered ? 'Surplus' : 'Shortfall'}
          value={stats.surplus}
          emphasis
          tone={stats.emiCovered ? 'paid' : 'due'}
        />
      </Section>

      <Section title="Running costs" appearIndex={3}>
        <View style={styles.categoryRow}>
          {CATEGORIES.map(category => (
            <Button
              key={category.value}
              label={category.label}
              icon={category.icon}
              variant="secondary"
              size="medium"
              fullWidth={false}
              onPress={() => setExpenseSheet(category.value)}
            />
          ))}
        </View>

        {expenses.length === 0 ? (
          <AppText variant="caption" tone="muted">
            No fuel, repairs or tolls recorded this month.
          </AppText>
        ) : (
          <>
            <Card padded={false}>
              {expenses.map((expense, index) => {
                const meta = CATEGORIES.find(item => item.value === expense.category);
                return (
                  <React.Fragment key={expense.id}>
                    {index > 0 ? <Divider inset /> : null}
                    <SwipeRow
                      rightAction={{
                        label: 'Delete',
                        icon: 'delete-outline',
                        tone: 'danger',
                        onPress: () => setRemovingExpense(expense),
                      }}>
                      <ListRow
                        icon={meta?.icon ?? 'dots-horizontal'}
                        title={meta?.label ?? 'Other'}
                        subtitle={`${expense.spentOn.slice(8)}/${expense.spentOn.slice(5, 7)}${
                          expense.note === null ? '' : ` · ${expense.note}`
                        }`}
                        amount={expense.amount}
                        amountTone="due"
                        showChevron={false}
                        onPress={() => setRemovingExpense(expense)}
                      />
                    </SwipeRow>
                  </React.Fragment>
                );
              })}
            </Card>
            <AppText variant="caption" tone="muted">
              Swipe a cost left to delete it.
            </AppText>
          </>
        )}
      </Section>

      {deliveriesSection}

      <AmountSheet
        visible={expenseSheet !== null}
        title={CATEGORIES.find(item => item.value === expenseSheet)?.label ?? 'Cost'}
        hint="Deducted from this month's freight"
        confirmLabel="Add cost"
        onConfirm={handleAddExpense}
        onCancel={() => setExpenseSheet(null)}
      />

      <ConfirmSheet
        visible={removingExpense !== null}
        title="Remove this cost?"
        message={
          removingExpense === null
            ? ''
            : `${formatMoney(removingExpense.amount)} on ${removingExpense.spentOn}.`
        }
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          const expense = removingExpense;
          setRemovingExpense(null);
          if (expense === null) return;
          try {
            await deleteExpense(expense.id);
            feedback.deleted();
            await load();
          } catch (err) {
            console.warn('[vehicle] delete expense failed:', err);
            feedback.rejected();
            Alert.alert('Could not remove', 'Please try again.');
          }
        }}
        onCancel={() => setRemovingExpense(null)}
      />
    </Screen>
  );
}

/**
 * One fleet's totals for the charted window.
 *
 * Trips and money side by side rather than one headline figure: the gap between
 * them is the insight — many cheap own runs against a few expensive hired ones.
 */
function FleetSummary({
  color,
  title,
  trips,
  money,
  share,
}: {
  color: string;
  title: string;
  trips: number;
  money: Paise;
  share: number;
}) {
  return (
    <Card style={styles.summaryCard}>
      <View style={styles.summaryTitle}>
        <View style={[styles.summaryDot, { backgroundColor: color }]} />
        <AppText variant="label" tone="muted">
          {`${title} · ${share}% of trips`}
        </AppText>
      </View>
      <MoneyText value={money} size="large" />
      <AppText variant="caption" tone="muted">
        {`${trips} trip${trips === 1 ? '' : 's'}`}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  fleetRow: { flexDirection: 'row', gap: spacing.sm },
  filterBar: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm },
  summaryRow: { flexDirection: 'row', gap: spacing.md },
  summaryCard: { flex: 1, gap: 2 },
  summaryTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  summaryDot: { width: 10, height: 10, borderRadius: 5 },
  monthRow: { gap: spacing.sm, paddingVertical: spacing.sm, paddingRight: spacing.base },
  headlineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  tiles: { flexDirection: 'row', gap: spacing.md },
  categoryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
