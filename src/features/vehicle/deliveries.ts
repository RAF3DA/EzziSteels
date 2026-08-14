// src/features/vehicle/deliveries.ts
//
// The rules behind the Vehicle screen's delivery list, kept out of the screen so
// they can be tested without a database or a rendered component.
//
// `listDeliveries` in vehicleRepo does the filtering in SQL, because that is
// where a month's worth of bills should be narrowed down. These functions are
// the same rules written as plain TypeScript: `hasFreight` states in one line
// what the SQL's `freight > 0` clause means, and the tests pin it. If the rule
// ever changes it has to change in both places — the repo carries a note saying so.

import { addMoney, ZERO, type Paise } from '../../core/models/money';
import type { Delivery, FleetMonth } from '../../core/repositories/vehicleRepo';

/**
 * Whether a run belongs in the delivery list.
 *
 * A bill can be marked "own vehicle" and still carry no freight: the goods went
 * on the truck, but nothing was charged for carrying them. Those are not
 * deliveries as far as this screen is concerned — a row reading "₹0" tells the
 * shop nothing it did not already know, and a list full of them buries the runs
 * that actually earned money.
 *
 * Negative freight cannot occur through the UI, but is excluded rather than
 * trusted: `> 0` is the rule, not `!== 0`.
 */
export function hasFreight(delivery: Pick<Delivery, 'freight'>): boolean {
  return delivery.freight > 0;
}

export type DeliverySummary = {
  count: number;
  totalFreight: Paise;
};

/**
 * Count and total for a list of deliveries.
 *
 * Applies `hasFreight` itself rather than assuming the caller already filtered.
 * The summary and the rows the shop can see must never disagree — a total that
 * includes a run the list does not show is the kind of discrepancy that makes a
 * shopkeeper stop trusting the whole screen.
 */
export function summariseDeliveries(deliveries: readonly Delivery[]): DeliverySummary {
  const counted = deliveries.filter(hasFreight);
  return {
    count: counted.length,
    totalFreight: counted.reduce<Paise>((sum, delivery) => addMoney(sum, delivery.freight), ZERO),
  };
}

/**
 * What to show where the location would go.
 *
 * Every bill written before schema v4 has no location, and the field stays
 * optional afterwards, so this is the normal case rather than an edge one. It
 * says "No location" rather than leaving a blank, because a blank line reads as
 * a rendering fault.
 */
export function locationLabel(location: string | null): string {
  const trimmed = (location ?? '').trim();
  return trimmed === '' ? 'No location' : trimmed;
}

/** Whether a real location was recorded, for styling it as present or absent. */
export function hasLocation(location: string | null): boolean {
  return (location ?? '').trim() !== '';
}

// ── The own-vs-hired chart ───────────────────────────────────────────────────

/** Short month label for a 'YYYY-MM' key: '2026-08' → 'Aug'. */
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function shortMonthLabel(month: string): string {
  const index = Number(month.split('-')[1]) - 1;
  return MONTH_LABELS[index] ?? month;
}

export type FleetSeriesPoint = {
  label: string;
  ownTrips: number;
  hiredTrips: number;
  ownMoney: Paise;
  hiredMoney: Paise;
};

/**
 * The combo chart's points: trips and money per month, for both fleets.
 *
 * A straight shape change, no aggregation — the SQL already grouped by month.
 * It exists as a function so the month labelling and the field mapping are
 * tested, and so the screen never has to know the repository's row shape.
 */
export function buildFleetSeries(months: readonly FleetMonth[]): FleetSeriesPoint[] {
  return months.map(row => ({
    label: shortMonthLabel(row.month),
    ownTrips: row.ownCount,
    hiredTrips: row.hiredCount,
    ownMoney: row.ownFreight,
    hiredMoney: row.hiredFreight,
  }));
}

export type FleetTotals = {
  ownTrips: number;
  hiredTrips: number;
  ownMoney: Paise;
  hiredMoney: Paise;
};

/**
 * Totals across the charted months, for the summary under the chart.
 *
 * Trips and money are summed separately and shown side by side rather than
 * combined into one "performance" figure: they are different questions, and the
 * gap between them (many cheap own trips versus few expensive hired ones) is
 * the thing worth noticing.
 */
export function fleetTotals(months: readonly FleetMonth[]): FleetTotals {
  return months.reduce<FleetTotals>(
    (sum, row) => ({
      ownTrips: sum.ownTrips + row.ownCount,
      hiredTrips: sum.hiredTrips + row.hiredCount,
      ownMoney: addMoney(sum.ownMoney, row.ownFreight),
      hiredMoney: addMoney(sum.hiredMoney, row.hiredFreight),
    }),
    { ownTrips: 0, hiredTrips: 0, ownMoney: ZERO, hiredMoney: ZERO },
  );
}

/**
 * Whole-number percentage shares of the total, for the legend.
 *
 * Returns 0 for both when nothing was delivered, rather than dividing by zero
 * and rendering NaN%.
 */
export function fleetShares(totals: FleetTotals): { own: number; hired: number } {
  const all = totals.ownTrips + totals.hiredTrips;
  if (all === 0) return { own: 0, hired: 0 };
  return {
    own: Math.round((totals.ownTrips / all) * 100),
    hired: Math.round((totals.hiredTrips / all) * 100),
  };
}
