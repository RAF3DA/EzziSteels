// src/core/db/db.ts
//
// The SQLite connection and the migration runner.
//
// WHY SQLITE AT ALL
// -----------------
// Every bill, including its full entries[] array, used to live in a SINGLE
// AsyncStorage JSON string under `savedBills`. Android's AsyncStorage database
// defaults to a 6 MB ceiling; a shop billing daily reaches it, and past that the
// writes fail SILENTLY. Data loss was a matter of time, not chance. SQLite also
// makes a payment and the balance it changes a single atomic transaction, which
// a read-modify-write of one big JSON blob can never be.
//
// The database file is local to the tablet — the same privacy profile as
// AsyncStorage. Nothing leaves the device.

import { open, type DB } from '@op-engineering/op-sqlite';

import { ADDED_COLUMNS, CREATE_TABLES, SCHEMA_VERSION } from './schema';

export const DATABASE_NAME = 'billing.db';

let connection: DB | null = null;

/** The open database. Opens on first use. */
export function getDb(): DB {
  if (connection === null) {
    connection = open({ name: DATABASE_NAME });
    // Off by default in SQLite; without it the REFERENCES clauses are decorative.
    connection.executeSync('PRAGMA foreign_keys = ON');
    // The shop's tablet is a single writer, and WAL survives an app kill mid-write
    // far better than the default rollback journal.
    connection.executeSync('PRAGMA journal_mode = WAL');
  }
  return connection;
}

/** Close the connection. Only for tests and for a deliberate teardown. */
export function closeDb(): void {
  if (connection !== null) {
    connection.close();
    connection = null;
  }
}

/**
 * Whether a column already exists.
 *
 * PRAGMA table_info is the honest check. Deciding from a migration number would
 * mean trusting that the recorded history matches the actual shape of the file,
 * which is exactly the assumption that breaks when a backup is restored onto a
 * different version.
 */
function columnExists(db: DB, table: string, column: string): boolean {
  const result = db.executeSync(`PRAGMA table_info(${table})`);
  return result.rows.some(row => String((row as { name?: unknown }).name) === column);
}

/**
 * Add any column introduced after the original schema.
 *
 * ALTER TABLE ADD COLUMN is additive and cannot lose data: existing rows get
 * NULL. Nothing here ever drops or rewrites a column — the shop's billing
 * history is the one thing this app cannot afford to damage.
 */
function addMissingColumns(db: DB): string[] {
  const added: string[] = [];
  for (const { table, column, definition } of ADDED_COLUMNS) {
    if (columnExists(db, table, column)) continue;
    db.executeSync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    added.push(`${table}.${column}`);
  }
  return added;
}

function appliedVersions(db: DB): Set<number> {
  const result = db.executeSync('SELECT version FROM schema_migrations');
  return new Set(result.rows.map(row => Number(row.version)));
}

export type MigrationResult = {
  /** Versions applied by this call. Empty when the database was already current. */
  applied: number[];
  /** Columns added to already-existing tables, e.g. 'bills.location'. */
  addedColumns: string[];
  schemaVersion: number;
};

/**
 * Bring the database up to SCHEMA_VERSION.
 *
 * Safe to call on every launch: each migration records its version and is
 * skipped afterwards. Migrations are additive — none of them drops a column or
 * deletes a row, and none of them touches AsyncStorage's copy of the data.
 */
export async function migrate(db: DB = getDb()): Promise<MigrationResult> {
  // ⚠️ SYNCHRONOUS ON PURPOSE — this is the single biggest cost in startup.
  //
  // Every statement here is idempotent and, on an existing database, does no
  // work at all. Run through `await db.execute` they still cost a full async
  // round trip to the native thread and back EACH, and measured on the emulator
  // that was ~35ms apiece: 788ms of a 793ms database init, for statements whose
  // actual SQL is a no-op. The queries that do real work — both imports — ran in
  // 4ms and 1ms by comparison, which is what proved the cost was the round trips
  // and not the SQL.
  //
  // executeSync blocks the JS thread, which is exactly right here: this happens
  // once, before the first screen exists, behind the launch animation (which is
  // native-driven and cannot be stalled by it). Do NOT copy this pattern into
  // screen code, where blocking the JS thread is blocking the UI.
  for (const statement of CREATE_TABLES) {
    db.executeSync(statement);
  }

  // Runs after CREATE, so a fresh database already has the column and this is a
  // no-op; an upgraded one gets it added here.
  const addedColumns = addMissingColumns(db);

  const done = appliedVersions(db);
  const applied: number[] = [];

  // 001 is the schema above; recording it makes the version history explicit.
  if (!done.has(1)) {
    db.executeSync('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)', [1, Date.now()]);
    applied.push(1);
  }

  // 002 — the one-time AsyncStorage import — is run separately by the app during
  // startup rather than here, because it needs to report progress and because a
  // failure to read legacy data must never stop the app from opening. See
  // migrations/002_import_asyncstorage.ts.

  return { applied, addedColumns, schemaVersion: SCHEMA_VERSION };
}

/** Mark a migration version as applied. Used by the import migration. */
export async function recordMigration(db: DB, version: number): Promise<void> {
  await db.execute('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)', [
    version,
    Date.now(),
  ]);
}

/** Whether a migration version has already run. */
export async function hasMigration(db: DB, version: number): Promise<boolean> {
  const result = await db.execute('SELECT 1 FROM schema_migrations WHERE version = ? LIMIT 1', [version]);
  return result.rows.length > 0;
}
