// src/core/db/migrations/002_import_asyncstorage.ts
//
// One-time, NON-DESTRUCTIVE import of the live AsyncStorage data into SQLite.
//
// THE RULE THIS FILE OBEYS
// ------------------------
// It never writes to AsyncStorage and never deletes a key. This is a working
// business's only copy of its billing history, on one tablet, with no backup. If
// the new build turns out to be wrong, the old data is still exactly where it
// was and the old screens still read it. AsyncStorage is only cleaned up later,
// by hand, once the user confirms the rebuilt app is correct.
//
// It is also idempotent: the whole import runs inside a single transaction and
// is guarded by schema_migrations, so a crash halfway through rolls back and a
// second launch either retries cleanly or skips.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DB } from '@op-engineering/op-sqlite';

import { newId } from '../../models/ids';
import { LEDGER_PREFIX } from '../../storage/ledgerKey';
import { hasMigration, recordMigration } from '../db';
import { parseLedger, parseSavedBills, type SkippedRow } from './parseLegacy';

export const IMPORT_MIGRATION_VERSION = 2;

export type ImportSummary = {
  /** False when the import had already run and nothing was done. */
  ran: boolean;
  customers: number;
  bills: number;
  billItems: number;
  payments: number;
  /** Rows the parser could not read. The originals remain in AsyncStorage. */
  skipped: SkippedRow[];
};

const EMPTY: ImportSummary = {
  ran: false,
  customers: 0,
  bills: 0,
  billItems: 0,
  payments: 0,
  skipped: [],
};

async function readJson(key: string): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    // A corrupt or unparseable key must not take down the whole import.
    return null;
  }
}

/**
 * Copy `savedBills` and every `ledger-*` key into SQLite.
 *
 * Returns a summary the caller can show or log. Never throws for bad legacy
 * data — unreadable rows come back in `skipped`. A genuine database failure does
 * throw, after the transaction has rolled back.
 */
export async function importFromAsyncStorage(db: DB): Promise<ImportSummary> {
  if (await hasMigration(db, IMPORT_MIGRATION_VERSION)) {
    return EMPTY;
  }

  const skipped: SkippedRow[] = [];

  // ── Read everything first, outside the transaction ─────────────────────────
  const parsedBills = parseSavedBills(await readJson('savedBills'));
  skipped.push(...parsedBills.skipped);

  const allKeys = await AsyncStorage.getAllKeys();
  const ledgerKeys = allKeys.filter(key => key.startsWith(LEDGER_PREFIX));

  const payments: Awaited<ReturnType<typeof parseLedger>>['payments'] = [];
  for (const key of ledgerKeys) {
    const customerName = key.slice(LEDGER_PREFIX.length);
    const parsed = parseLedger(customerName, await readJson(key));
    payments.push(...parsed.payments);
    skipped.push(...parsed.skipped);
  }

  // A customer can exist only in the ledger — someone who paid off an old
  // balance that was never billed through the app. Make sure they get a row.
  const customerNames = new Map(parsedBills.customers.map(c => [c.normalizedName, c.name]));
  for (const payment of payments) {
    if (!customerNames.has(payment.normalizedName)) {
      customerNames.set(payment.normalizedName, payment.normalizedName);
    }
  }

  // ── Write, all or nothing ─────────────────────────────────────────────────
  let customerCount = 0;
  let billCount = 0;
  let itemCount = 0;
  let paymentCount = 0;

  await db.transaction(async tx => {
    const now = Date.now();
    const idByNormalized = new Map<string, string>();

    for (const [normalizedName, name] of customerNames) {
      const existing = await tx.execute('SELECT id FROM customers WHERE normalized_name = ? LIMIT 1', [
        normalizedName,
      ]);

      if (existing.rows.length > 0) {
        idByNormalized.set(normalizedName, String(existing.rows[0].id));
        continue;
      }

      const id = newId();
      await tx.execute(
        `INSERT INTO customers (id, name, normalized_name, phone, note, created_at, updated_at)
         VALUES (?, ?, ?, NULL, NULL, ?, ?)`,
        [id, name, normalizedName, now, now],
      );
      idByNormalized.set(normalizedName, id);
      customerCount++;
    }

    for (const bill of parsedBills.bills) {
      const customerId = idByNormalized.get(bill.normalizedName);
      if (customerId === undefined) continue; // unreachable: every bill seeded a customer

      const billId = newId();
      await tx.execute(
        `INSERT INTO bills (
           id, customer_id, bill_date, mode, header,
           items_total, labour_total, freight, old_balance, grand_total,
           own_vehicle, status, pdf_uri, created_at, updated_at
         ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          billId,
          customerId,
          bill.billDate,
          bill.mode,
          bill.itemsTotal,
          bill.labourTotal,
          bill.freight,
          bill.oldBalance,
          bill.grandTotal,
          bill.ownVehicle ? 1 : 0,
          bill.status,
          bill.pdfUri,
          bill.createdAt,
          bill.createdAt,
        ],
      );
      billCount++;

      for (const item of bill.items) {
        await tx.execute(
          `INSERT INTO bill_items (id, bill_id, position, type, bharis, weight_grams, rate, amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId(), billId, item.position, item.type, item.bharis, item.weightGrams, item.rate, item.amount],
        );
        itemCount++;
      }
    }

    for (const payment of payments) {
      const customerId = idByNormalized.get(payment.normalizedName);
      if (customerId === undefined) continue;

      await tx.execute(
        `INSERT INTO payments (id, customer_id, amount, direction, paid_on, note, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        [newId(), customerId, payment.amount, payment.direction, payment.paidOn, payment.createdAt],
      );
      paymentCount++;
    }

    await tx.execute(
      `INSERT OR REPLACE INTO import_log (source_key, imported_at, row_count, skipped, detail)
       VALUES (?, ?, ?, ?, ?)`,
      [
        'savedBills',
        now,
        billCount,
        parsedBills.skipped.length,
        `customers=${customerCount} bills=${billCount} items=${itemCount}`,
      ],
    );

    await tx.execute(
      `INSERT OR REPLACE INTO import_log (source_key, imported_at, row_count, skipped, detail)
       VALUES (?, ?, ?, ?, ?)`,
      ['ledger-*', now, paymentCount, skipped.length - parsedBills.skipped.length, `keys=${ledgerKeys.length}`],
    );

    await tx.execute('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)', [
      IMPORT_MIGRATION_VERSION,
      now,
    ]);
  });

  // Belt and braces: if the transaction committed but the marker somehow did not.
  await recordMigration(db, IMPORT_MIGRATION_VERSION);

  return {
    ran: true,
    customers: customerCount,
    bills: billCount,
    billItems: itemCount,
    payments: paymentCount,
    skipped,
  };
}
