// src/core/db/index.ts
//
// One call the app makes at startup. Opens the database, brings the schema up to
// date, then runs the one-time AsyncStorage import.
//
// Nothing here deletes legacy data. If this whole layer were removed tomorrow,
// the old screens would still find every bill and every payment exactly where
// they left them.

import { getDb, migrate } from './db';
import { importFromAsyncStorage, type ImportSummary } from './migrations/002_import_asyncstorage';
import { importVehicleData, type VehicleImportSummary } from './migrations/003_import_vehicle';

export { getDb, closeDb, migrate, DATABASE_NAME } from './db';
export { SCHEMA_VERSION } from './schema';
export { importFromAsyncStorage } from './migrations/002_import_asyncstorage';
export type { ImportSummary } from './migrations/002_import_asyncstorage';
export { importVehicleData } from './migrations/003_import_vehicle';
export type { VehicleImportSummary } from './migrations/003_import_vehicle';

export type InitResult = {
  migrationsApplied: number[];
  import: ImportSummary;
  vehicle: VehicleImportSummary;
};

/**
 * Prepare the database. Safe to call on every launch.
 *
 * Throws only on a genuine database failure — unreadable legacy rows are
 * reported in `import.skipped` rather than aborting startup, because one corrupt
 * bill from 2024 must not stop the shop billing today.
 */
export async function initDatabase(): Promise<InitResult> {
  // Phase timings, logged once. This is nearly the whole of startup — the app's
  // [boot] line showed 663ms of a 686ms boot inside this function — and on the
  // shop's tablet there is never going to be a profiler attached, so the only
  // way to know WHICH phase is slow is to have it say so.
  const t0 = Date.now();
  const db = getDb();

  const t1 = Date.now();
  const { applied, addedColumns } = await migrate(db);
  if (addedColumns.length > 0) {
    console.log(`[db] added column(s): ${addedColumns.join(', ')}`);
  }

  const t2 = Date.now();
  const summary = await importFromAsyncStorage(db);

  const t3 = Date.now();
  const vehicle = await importVehicleData(db);

  const t4 = Date.now();
  console.log(
    `[db] init ${t4 - t0}ms — open ${t1 - t0}ms, migrate ${t2 - t1}ms, ` +
      `bills import ${t3 - t2}ms, vehicle import ${t4 - t3}ms`,
  );

  return { migrationsApplied: applied, import: summary, vehicle };
}
