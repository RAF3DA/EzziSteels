// src/core/repositories/vehicleRepo.ts
//
// The truck EMI tracker's data: freight read from real bills marked "own
// vehicle", less the driver's per-trip pay and the month's running costs.
//
// The figures come from the bills table rather than a parallel copy, so a bill
// archived in History stops counting here too — the old screen filtered
// `status !== 'archived' && ownVehicle !== false` over the AsyncStorage array.
//
// The old "demo" mode (hand-logged trips, measured straight against the EMI) is
// gone at the user's request — it existed to model the truck before buying it.
// `vehicle_trips` and its imported rows are deliberately LEFT IN THE DATABASE so
// nothing is destroyed; only the code that reads them was removed.

import type { DB } from '@op-engineering/op-sqlite';

import { getDb } from '../db/db';
import { newId } from '../models/ids';
import { ZERO, type Paise } from '../models/money';
import { int, money, str, strOrNull, type Row } from './mappers';

export type ExpenseCategory = 'fuel' | 'repair' | 'toll' | 'other';

export type VehicleExpense = {
  id: string;
  spentOn: string;
  category: ExpenseCategory;
  amount: Paise;
  note: string | null;
  createdAt: number;
};

/** 'YYYY-MM' for a month key, matching the old screen's `toKey`. */
export function monthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// ── Running costs ────────────────────────────────────────────────────────────

export async function listExpenses(month: string, db: DB = getDb()): Promise<VehicleExpense[]> {
  const result = await db.execute(
    'SELECT * FROM vehicle_expenses WHERE substr(spent_on, 1, 7) = ? ORDER BY spent_on DESC, created_at DESC',
    [month],
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    return {
      id: str(row.id),
      spentOn: str(row.spent_on),
      category: str(row.category) as ExpenseCategory,
      amount: money(row.amount),
      note: strOrNull(row.note),
      createdAt: int(row.created_at),
    };
  });
}

export async function addExpense(
  input: { spentOn: string; category: ExpenseCategory; amount: Paise; note?: string | null },
  db: DB = getDb(),
): Promise<void> {
  await db.execute(
    'INSERT INTO vehicle_expenses (id, spent_on, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [newId(), input.spentOn, input.category, input.amount, input.note ?? null, Date.now()],
  );
}

export async function deleteExpense(id: string, db: DB = getDb()): Promise<void> {
  await db.execute('DELETE FROM vehicle_expenses WHERE id = ?', [id]);
}

// ── Month figures ────────────────────────────────────────────────────────────

export type MonthFigures = {
  /** Freight collected: from own-vehicle bills in live mode, from trips in demo. */
  freight: Paise;
  /** Deliveries, which is what the driver is paid per. */
  trips: number;
  expenses: Paise;
};

/**
 * Own-vehicle freight billed in a month, and the trips the driver is paid for.
 *
 * `own_vehicle = 1` — a hired tempo never counted towards the truck.
 *
 * ⚠️ ARCHIVED BILLS COUNT HERE. This screen is analytics: the truck either made
 * the run or it did not, and archiving the invoice afterwards does not un-drive
 * it. The old filter also included `status = 'active'`, which meant tidying the
 * Bills list retrospectively cut the freight the truck had earned and could push
 * a month that covered its EMI back into shortfall. Same rule as billRepo's
 * analytics block — see the note there.
 *
 * `freight > 0` is a DELIBERATE change to what the driver is paid, made at the
 * user's instruction: a run with no bhada on the bill is not a paid trip, so it
 * no longer draws the per-trip rate. Before this, every own-vehicle bill counted
 * whether or not any carriage was charged, and the trip count sat above the
 * number of deliveries the screen could actually show. The two now agree.
 *
 * The same clause appears in `listDeliveries` and as `hasFreight` in
 * features/vehicle/deliveries.ts, which is where it is tested. Change all three
 * together.
 */
export async function liveMonthFigures(month: string, db: DB = getDb()): Promise<MonthFigures> {
  const result = await db.execute(
    `SELECT COALESCE(SUM(freight), 0) AS freight, COUNT(*) AS trips
     FROM bills
     WHERE own_vehicle = 1 AND freight > 0
       AND substr(bill_date, 1, 7) = ?`,
    [month],
  );

  const expenses = await db.execute(
    'SELECT COALESCE(SUM(amount), 0) AS spent FROM vehicle_expenses WHERE substr(spent_on, 1, 7) = ?',
    [month],
  );

  const row = result.rows[0] as Row | undefined;
  const spentRow = expenses.rows[0] as Row | undefined;

  return {
    freight: row ? money(row.freight) : ZERO,
    trips: row ? int(row.trips) : 0,
    expenses: spentRow ? money(spentRow.spent) : ZERO,
  };
}

// ── Deliveries ───────────────────────────────────────────────────────────────

export type Delivery = {
  billId: string;
  billDate: string;
  customerName: string;
  /** Null when the bill was written without one, including every pre-v4 bill. */
  location: string | null;
  freight: Paise;
};

/**
 * The individual runs made in a month, for one side of the Own / Hired split.
 *
 * `freight > 0` is the filter that decides what counts as a delivery here. A
 * bill can be marked "own vehicle" and still carry no freight — the goods went
 * on the truck but nothing was charged for carrying them — and listing those as
 * deliveries with a ₹0 beside them tells the shop nothing. This mirrors
 * `hasFreight` in features/vehicle/deliveries.ts, which is the tested statement
 * of the same rule; change them together.
 *
 * `liveMonthFigures` applies the SAME clause, so the trip count above the list
 * and the rows in it always agree. (It once did not: the driver was paid per own-
 * vehicle bill whether or not bhada was charged, and the count sat above the
 * number of runs the screen could show. Changed at the user's instruction — it is
 * a business rule about what the driver is owed, not a display tweak.)
 */
export async function listDeliveries(
  month: string,
  ownVehicle: boolean,
  db: DB = getDb(),
): Promise<Delivery[]> {
  const result = await db.execute(
    `SELECT b.id AS bill_id, b.bill_date, b.location, b.freight, c.name AS customer_name
     FROM bills b
     JOIN customers c ON c.id = b.customer_id
     WHERE b.own_vehicle = ?
       AND b.freight > 0
       AND substr(b.bill_date, 1, 7) = ?
     ORDER BY b.bill_date DESC, b.created_at DESC`,
    [ownVehicle ? 1 : 0, month],
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    return {
      billId: str(row.bill_id),
      billDate: str(row.bill_date),
      customerName: str(row.customer_name),
      location: strOrNull(row.location),
      freight: money(row.freight),
    };
  });
}

export type FleetMonth = {
  month: string;
  ownCount: number;
  hiredCount: number;
  ownFreight: Paise;
  hiredFreight: Paise;
};

/**
 * Deliveries per month, split own versus hired — the chart's data.
 *
 * Returns BOTH the run count and the freight, because the chart plots both: the
 * bars are trips and the lines are money. They answer different questions and
 * routinely disagree — a month can be mostly own-vehicle by trip count while
 * most of the money came from a couple of large hired loads — which is exactly
 * why the shop wants to see them together.
 *
 * Same `freight > 0` rule as everywhere else on this screen, so a bar can never
 * be taller than the list underneath it.
 */
export async function deliveriesByMonth(
  limit = 6,
  db: DB = getDb(),
): Promise<FleetMonth[]> {
  const result = await db.execute(
    `SELECT substr(bill_date, 1, 7) AS month,
            SUM(CASE WHEN own_vehicle = 1 THEN 1 ELSE 0 END)             AS own_count,
            SUM(CASE WHEN own_vehicle = 0 THEN 1 ELSE 0 END)             AS hired_count,
            COALESCE(SUM(CASE WHEN own_vehicle = 1 THEN freight END), 0) AS own_freight,
            COALESCE(SUM(CASE WHEN own_vehicle = 0 THEN freight END), 0) AS hired_freight
     FROM bills
     WHERE freight > 0
     GROUP BY month
     ORDER BY month DESC
     LIMIT ?`,
    [limit],
  );

  // Newest-first from SQL so LIMIT takes the RECENT months; reversed here so the
  // chart reads left to right in time, the way every other chart in the app does.
  return result.rows
    .map(raw => {
      const row = raw as Row;
      return {
        month: str(row.month),
        ownCount: int(row.own_count),
        hiredCount: int(row.hired_count),
        ownFreight: money(row.own_freight),
        hiredFreight: money(row.hired_freight),
      };
    })
    .reverse();
}

/** Months that have any data, newest first — for the month switcher. */
export async function monthsWithData(db: DB = getDb()): Promise<string[]> {
  // Any bill with freight counts towards the switcher, not just own-vehicle ones:
  // the Hired tab would otherwise have no month to sit in during a month when
  // every run was on a hired tempo. Archived included, or a month whose bills had
  // all been tidied away would lose its chip and the runs it lists with it.
  const result = await db.execute(
    `SELECT DISTINCT substr(bill_date, 1, 7) AS m FROM bills
       WHERE own_vehicle = 1 OR freight > 0
     UNION SELECT DISTINCT substr(spent_on, 1, 7) FROM vehicle_expenses
     ORDER BY m DESC`,
  );
  return result.rows.map(raw => str((raw as Row).m)).filter(month => month !== '');
}
