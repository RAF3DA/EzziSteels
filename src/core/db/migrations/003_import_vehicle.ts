// src/core/db/migrations/003_import_vehicle.ts
//
// One-time, NON-DESTRUCTIVE import of the vehicle tracker's AsyncStorage data.
//
// Same rule as the bills import: it reads `vehicleSimTrips`, `vehicleLiveExpenses`,
// `vehicleLive` and `vehicleGoLiveMonth`, writes them into SQLite in a single
// transaction, and NEVER deletes or rewrites the originals. Guarded by
// schema_migrations so it runs once.
//
// The legacy shapes are month-keyed maps:
//   vehicleSimTrips      { '2026-07': [{ id, day, tripNum, freight }] }
//   vehicleLiveExpenses  { '2026-07': [{ id, category, amount, note }] }
//
// `day` is a day-of-month number, so the month key supplies the year and month.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DB } from '@op-engineering/op-sqlite';

import { fromRupees } from '../../models/money';
import { newId } from '../../models/ids';
import type { ExpenseCategory } from '../../repositories/vehicleRepo';
import { hasMigration, recordMigration } from '../db';

export const VEHICLE_MIGRATION_VERSION = 3;

export type VehicleImportSummary = {
  ran: boolean;
  trips: number;
  expenses: number;
  live: boolean;
};

const EMPTY: VehicleImportSummary = { ran: false, trips: 0, expenses: 0, live: false };

const CATEGORIES: readonly ExpenseCategory[] = ['fuel', 'repair', 'toll', 'other'];

async function readJson(key: string): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function toAmount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return fromRupees(value);
  if (typeof value === 'string') {
    const n = Number(value.replace(/[₹,\s]/g, ''));
    return Number.isFinite(n) ? fromRupees(n) : null;
  }
  return null;
}

/** '2026-07' + day 5 → '2026-07-05'. Falls back to the 1st when the day is unusable. */
function dateFromMonthAndDay(month: string, day: unknown): string {
  const n = typeof day === 'number' && day >= 1 && day <= 31 ? Math.floor(day) : 1;
  return `${month}-${String(n).padStart(2, '0')}`;
}

function isMonthKey(value: string): boolean {
  return /^\d{4}-\d{2}$/.test(value);
}

export async function importVehicleData(db: DB): Promise<VehicleImportSummary> {
  if (await hasMigration(db, VEHICLE_MIGRATION_VERSION)) return EMPTY;

  const simTrips = await readJson('vehicleSimTrips');
  const liveExpenses = await readJson('vehicleLiveExpenses');
  const live = (await AsyncStorage.getItem('vehicleLive')) === 'true';
  const goLiveMonth = await AsyncStorage.getItem('vehicleGoLiveMonth');

  let tripCount = 0;
  let expenseCount = 0;

  await db.transaction(async tx => {
    const now = Date.now();

    if (simTrips !== null && typeof simTrips === 'object') {
      for (const [month, trips] of Object.entries(simTrips as Record<string, unknown>)) {
        if (!isMonthKey(month) || !Array.isArray(trips)) continue;

        for (const trip of trips as Array<Record<string, unknown>>) {
          if (trip === null || typeof trip !== 'object') continue;
          const freight = toAmount(trip.freight);
          if (freight === null) continue;

          await tx.execute(
            'INSERT INTO vehicle_trips (id, trip_date, freight, note, created_at) VALUES (?, ?, ?, NULL, ?)',
            [newId(), dateFromMonthAndDay(month, trip.day), freight, now],
          );
          tripCount++;
        }
      }
    }

    if (liveExpenses !== null && typeof liveExpenses === 'object') {
      for (const [month, expenses] of Object.entries(liveExpenses as Record<string, unknown>)) {
        if (!isMonthKey(month) || !Array.isArray(expenses)) continue;

        for (const expense of expenses as Array<Record<string, unknown>>) {
          if (expense === null || typeof expense !== 'object') continue;
          const amount = toAmount(expense.amount);
          if (amount === null) continue;

          const raw = String(expense.category ?? 'other') as ExpenseCategory;
          const category: ExpenseCategory = CATEGORIES.includes(raw) ? raw : 'other';
          const note = typeof expense.note === 'string' && expense.note !== '' ? expense.note : null;

          await tx.execute(
            'INSERT INTO vehicle_expenses (id, spent_on, category, amount, note, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            [newId(), `${month}-01`, category, amount, note, now],
          );
          expenseCount++;
        }
      }
    }

    // Live mode needs BOTH flags, exactly as the old screen required.
    const isLive = live && goLiveMonth !== null && isMonthKey(goLiveMonth);
    await tx.execute(
      `INSERT INTO settings (key, value, updated_at) VALUES ('vehicle.live', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [isLive ? 'true' : 'false', now],
    );
    await tx.execute(
      `INSERT INTO settings (key, value, updated_at) VALUES ('vehicle.goLiveMonth', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      [isLive ? (goLiveMonth as string) : '', now],
    );

    await tx.execute('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)', [
      VEHICLE_MIGRATION_VERSION,
      now,
    ]);
  });

  await recordMigration(db, VEHICLE_MIGRATION_VERSION);

  return {
    ran: true,
    trips: tripCount,
    expenses: expenseCount,
    live: live && goLiveMonth !== null,
  };
}
