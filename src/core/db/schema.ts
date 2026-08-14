// src/core/db/schema.ts
//
// The whole point of this schema is the `customers` table.
//
// In the AsyncStorage model a customer was only ever a free-text `name` string
// copied onto every bill. That single gap is what forced history.tsx to carry
// ~130 lines of hand-written Jaro-Winkler and Levenshtein matching to guess
// whether "Raju" and "raju kumar" were the same person, plus a merge dialog, a
// "skipped groups" store, and rename-cascade logic that rewrote every bill.
// A stable id deletes all of it.
//
// Conventions
//   · Every money column is an INTEGER count of PAISE. Never a float, never a
//     formatted string. See core/models/money.ts.
//   · Every table has a TEXT uuid primary key. Bills used to be keyed by
//     `timestamp`, so two bills saved in the same millisecond collided and a
//     delete could match the wrong row.
//   · Timestamps are INTEGER epoch milliseconds. Calendar dates that the user
//     picked are TEXT 'YYYY-MM-DD' — a bill dated 5 July is that date in the
//     shop's local reckoning regardless of timezone.

export const SCHEMA_VERSION = 5;

/**
 * Columns added to existing tables after v1.
 *
 * `CREATE TABLE IF NOT EXISTS` does nothing to a table that already exists, so a
 * new column needs an explicit ALTER. Each entry is applied only when the column
 * is genuinely absent — checked with PRAGMA table_info rather than with a
 * migration number, so it is correct no matter how the database got to its
 * current shape (fresh install, restored backup, or a part-applied upgrade).
 */
export const ADDED_COLUMNS: ReadonlyArray<{ table: string; column: string; definition: string }> = [
  { table: 'bills', column: 'location', definition: 'TEXT' },
  /*
   * v5 — which bill this payment was taken against, when the shop said so.
   *
   * ⚠️ NULLABLE, and it must stay that way. Money still belongs to the ACCOUNT:
   * every balance, every total and every report is `sum(active bills) −
   * sum(ALL payments)` and none of them look at this column. It exists only so a
   * bill row can say "this one has been settled" instead of the app having to
   * wait until the whole account reaches zero before it can show anything.
   *
   * NULL means "against the account generally" — cash taken on the Ledger
   * screen, and every payment recorded before this column existed. Those are not
   * unallocated by accident; a shopkeeper taking ₹20,000 across the counter is
   * genuinely not paying invoice #4.
   *
   * No REFERENCES clause: ALTER TABLE ADD COLUMN cannot add a foreign key in
   * SQLite, and a dangling id here is harmless — the join simply finds nothing.
   */
  { table: 'payments', column: 'bill_id', definition: 'TEXT' },
];

/** Every statement here must be idempotent — migrations re-run on a partially applied DB. */
export const CREATE_TABLES: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS customers (
     id              TEXT PRIMARY KEY NOT NULL,
     name            TEXT NOT NULL,
     normalized_name TEXT NOT NULL,
     phone           TEXT,
     note            TEXT,
     created_at      INTEGER NOT NULL,
     updated_at      INTEGER NOT NULL
   )`,

  // Identity. normalizeCustomerName() lower-cases and collapses whitespace, so
  // "Raju Kumar", "raju kumar" and "Raju  Kumar" resolve to one row instead of three.
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_normalized
     ON customers (normalized_name)`,

  `CREATE TABLE IF NOT EXISTS bills (
     id           TEXT PRIMARY KEY NOT NULL,
     customer_id  TEXT NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
     bill_date    TEXT NOT NULL,
     mode         TEXT NOT NULL CHECK (mode IN ('tmt', 'cement', 'hardware')),
     header       TEXT,
     items_total  INTEGER NOT NULL DEFAULT 0,
     labour_total INTEGER NOT NULL DEFAULT 0,
     freight      INTEGER NOT NULL DEFAULT 0,
     old_balance  INTEGER NOT NULL DEFAULT 0,
     grand_total  INTEGER NOT NULL DEFAULT 0,
     own_vehicle  INTEGER NOT NULL DEFAULT 0,
     -- Where the goods went. Free text, nullable: it was added in schema v4, so
     -- every bill written before then has NULL, and it is never required.
     location     TEXT,
     status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
     pdf_uri      TEXT,
     created_at   INTEGER NOT NULL,
     updated_at   INTEGER NOT NULL
   )`,

  `CREATE INDEX IF NOT EXISTS idx_bills_customer ON bills (customer_id, bill_date DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_bills_date ON bills (bill_date DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_bills_status ON bills (status)`,

  `CREATE TABLE IF NOT EXISTS bill_items (
     id           TEXT PRIMARY KEY NOT NULL,
     bill_id      TEXT NOT NULL REFERENCES bills (id) ON DELETE CASCADE,
     position     INTEGER NOT NULL,
     type         TEXT NOT NULL,
     bharis       INTEGER,
     weight_grams INTEGER,
     rate         INTEGER,
     amount       INTEGER NOT NULL DEFAULT 0
   )`,

  `CREATE INDEX IF NOT EXISTS idx_bill_items_bill ON bill_items (bill_id, position)`,

  // 'received' = money in from the customer. 'given' = money the shop paid out
  // (a refund or an advance). The legacy ledger wrote type:'given' for every row
  // including customer payments, so direction is re-derived on import.
  `CREATE TABLE IF NOT EXISTS payments (
     id          TEXT PRIMARY KEY NOT NULL,
     customer_id TEXT NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
     amount      INTEGER NOT NULL,
     direction   TEXT NOT NULL CHECK (direction IN ('received', 'given')),
     paid_on     TEXT NOT NULL,
     note        TEXT,
     created_at  INTEGER NOT NULL
   )`,

  `CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments (customer_id, paid_on DESC)`,

  // Key/value settings: the rates that used to be hardcoded constants, plus the
  // vehicle tracker's live-mode flags. Values are TEXT so one table serves money,
  // flags and dates without a column per setting.
  `CREATE TABLE IF NOT EXISTS settings (
     key        TEXT PRIMARY KEY NOT NULL,
     value      TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   )`,

  // Trips logged by hand before the truck arrived, to model whether the freight
  // would cover the instalment.
  //
  // The demo mode that used them was removed at the user's request. The table and
  // its imported rows are KEPT ON PURPOSE: dropping a table destroys data the shop
  // once entered, and carrying an unused table costs nothing. Nothing reads it —
  // restoring the feature means restoring the code, not the data.
  `CREATE TABLE IF NOT EXISTS vehicle_trips (
     id         TEXT PRIMARY KEY NOT NULL,
     trip_date  TEXT NOT NULL,
     freight    INTEGER NOT NULL DEFAULT 0,
     note       TEXT,
     created_at INTEGER NOT NULL
   )`,

  `CREATE INDEX IF NOT EXISTS idx_vehicle_trips_date ON vehicle_trips (trip_date DESC)`,

  `CREATE TABLE IF NOT EXISTS vehicle_expenses (
     id         TEXT PRIMARY KEY NOT NULL,
     spent_on   TEXT NOT NULL,
     category   TEXT NOT NULL CHECK (category IN ('fuel', 'repair', 'toll', 'other')),
     amount     INTEGER NOT NULL DEFAULT 0,
     note       TEXT,
     created_at INTEGER NOT NULL
   )`,

  `CREATE INDEX IF NOT EXISTS idx_vehicle_expenses_date ON vehicle_expenses (spent_on DESC)`,

  `CREATE TABLE IF NOT EXISTS schema_migrations (
     version    INTEGER PRIMARY KEY NOT NULL,
     applied_at INTEGER NOT NULL
   )`,

  // Proof of what the one-time AsyncStorage import did, so it can be audited and
  // so it never runs twice. The AsyncStorage originals are NOT deleted.
  `CREATE TABLE IF NOT EXISTS import_log (
     source_key  TEXT PRIMARY KEY NOT NULL,
     imported_at INTEGER NOT NULL,
     row_count   INTEGER NOT NULL,
     skipped     INTEGER NOT NULL DEFAULT 0,
     detail      TEXT
   )`,
];
