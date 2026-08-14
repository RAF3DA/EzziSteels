// src/core/repositories/customerRepo.ts
//
// The table that deletes ~200 lines of fuzzy matching.
//
// history.tsx guessed at customer identity with hand-written Jaro-Winkler and
// Levenshtein scoring, a merge-suggestion dialog and a "skipped groups" store,
// because a customer was only a name string on a bill. Here identity is a row:
// `normalized_name` is UNIQUE, so "Raju Kumar" and "raju kumar" cannot become
// two customers in the first place, and a rename is one UPDATE instead of a
// cascade across every bill and a moved AsyncStorage key.

import type { DB } from '@op-engineering/op-sqlite';

import { getDb } from '../db/db';
import { normalizeCustomerName } from '../models/customerName';
import { newId } from '../models/ids';
import { paise, subtractMoney, ZERO, type Paise } from '../models/money';
import type { Customer, CustomerBalance } from '../models/types';
import { int, money, str, toCustomer, type Row } from './mappers';

export async function listCustomers(db: DB = getDb()): Promise<Customer[]> {
  const result = await db.execute('SELECT * FROM customers ORDER BY name COLLATE NOCASE ASC');
  return result.rows.map(row => toCustomer(row as Row));
}

export async function getCustomer(id: string, db: DB = getDb()): Promise<Customer | null> {
  const result = await db.execute('SELECT * FROM customers WHERE id = ? LIMIT 1', [id]);
  return result.rows.length > 0 ? toCustomer(result.rows[0] as Row) : null;
}

export async function findCustomerByName(name: string, db: DB = getDb()): Promise<Customer | null> {
  const result = await db.execute('SELECT * FROM customers WHERE normalized_name = ? LIMIT 1', [
    normalizeCustomerName(name),
  ]);
  return result.rows.length > 0 ? toCustomer(result.rows[0] as Row) : null;
}

/**
 * Customers whose name STARTS with what has been typed, best few first.
 *
 * This is the billing screen's autocomplete, and it exists to stop one customer
 * becoming several. `normalized_name` is UNIQUE, so casing alone can no longer
 * split an account — but "Vijay" and "Vijay Kumar" still can, and nothing warns
 * the shop at the moment they type the second one. Showing the existing names
 * while they type makes picking the one they already have the easiest option.
 *
 * A PREFIX match, deliberately, not a contains: the shop types the start of a
 * name, and "v" offering every customer with a v anywhere in their name would
 * bury the ones they meant. `LIKE 'x%'` is also the form SQLite can answer from
 * the index on normalized_name.
 */
export async function searchCustomersByPrefix(
  prefix: string,
  limit = 6,
  db: DB = getDb(),
): Promise<Customer[]> {
  const normalized = normalizeCustomerName(prefix);
  if (normalized === '') return [];

  // Escape the LIKE wildcards, or a customer named "100%" would match everything.
  const escaped = normalized.replace(/[\\%_]/g, ch => `\\${ch}`);
  const result = await db.execute(
    `SELECT * FROM customers
     WHERE normalized_name LIKE ? ESCAPE '\\'
     ORDER BY name COLLATE NOCASE ASC
     LIMIT ?`,
    [`${escaped}%`, limit],
  );
  return result.rows.map(row => toCustomer(row as Row));
}

/**
 * The customer with this name, creating them if they are new.
 *
 * This is what the Billing screen calls when a bill is saved — the shop types a
 * name, and whether that is a new customer or an existing one is the database's
 * problem, not the screen's.
 */
export async function findOrCreateCustomer(name: string, db: DB = getDb()): Promise<Customer> {
  const existing = await findCustomerByName(name, db);
  if (existing !== null) return existing;

  const now = Date.now();
  const customer: Customer = {
    id: newId(),
    name: name.trim(),
    normalizedName: normalizeCustomerName(name),
    phone: null,
    note: null,
    createdAt: now,
    updatedAt: now,
  };

  await db.execute(
    `INSERT INTO customers (id, name, normalized_name, phone, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [customer.id, customer.name, customer.normalizedName, null, null, now, now],
  );

  return customer;
}

/**
 * Rename a customer.
 *
 * Bills reference the customer by id, so nothing else has to change — the whole
 * class of "renaming raju to Raju deleted their ledger" bug is gone, because
 * there is no key to move. Returns false when the new name collides with a
 * different existing customer; use mergeCustomers for that.
 */
export async function renameCustomer(id: string, newName: string, db: DB = getDb()): Promise<boolean> {
  const normalized = normalizeCustomerName(newName);
  const clash = await db.execute('SELECT id FROM customers WHERE normalized_name = ? AND id != ? LIMIT 1', [
    normalized,
    id,
  ]);
  if (clash.rows.length > 0) return false;

  await db.execute('UPDATE customers SET name = ?, normalized_name = ?, updated_at = ? WHERE id = ?', [
    newName.trim(),
    normalized,
    Date.now(),
    id,
  ]);
  return true;
}

export async function updateCustomerDetails(
  id: string,
  fields: { phone?: string | null; note?: string | null },
  db: DB = getDb(),
): Promise<void> {
  await db.execute('UPDATE customers SET phone = ?, note = ?, updated_at = ? WHERE id = ?', [
    fields.phone ?? null,
    fields.note ?? null,
    Date.now(),
    id,
  ]);
}

/**
 * Fold `sourceId` into `targetId`: every bill and payment moves across, then the
 * source row is deleted. Atomic — a half-merged customer would leave money
 * attributed to nobody.
 */
export async function mergeCustomers(sourceId: string, targetId: string, db: DB = getDb()): Promise<void> {
  if (sourceId === targetId) return;

  await db.transaction(async tx => {
    await tx.execute('UPDATE bills SET customer_id = ?, updated_at = ? WHERE customer_id = ?', [
      targetId,
      Date.now(),
      sourceId,
    ]);
    await tx.execute('UPDATE payments SET customer_id = ? WHERE customer_id = ?', [targetId, sourceId]);
    await tx.execute('DELETE FROM customers WHERE id = ?', [sourceId]);
  });
}

/** Only allowed once a customer has no bills and no payments — money must never be orphaned. */
export async function deleteCustomer(id: string, db: DB = getDb()): Promise<boolean> {
  const used = await db.execute(
    `SELECT
       (SELECT COUNT(*) FROM bills WHERE customer_id = ?) AS bills,
       (SELECT COUNT(*) FROM payments WHERE customer_id = ?) AS payments`,
    [id, id],
  );
  const row = used.rows[0] as Row | undefined;
  if (row && (int(row.bills) > 0 || int(row.payments) > 0)) return false;

  await db.execute('DELETE FROM customers WHERE id = ?', [id]);
  return true;
}

/**
 * Every customer with what they owe — the query behind the History and Customers
 * screens. One statement instead of loading every bill and every ledger into JS
 * and reducing over them on each render.
 */
export async function listCustomerBalances(db: DB = getDb()): Promise<CustomerBalance[]> {
  const result = await db.execute(
    `SELECT
       c.*,
       COALESCE(b.billed, 0)    AS billed,
       COALESCE(b.bill_count, 0) AS bill_count,
       b.last_bill_date          AS last_bill_date,
       COALESCE(p.received, 0)   AS received
     FROM customers c
     LEFT JOIN (
       SELECT customer_id,
              SUM(grand_total) AS billed,
              COUNT(*)         AS bill_count,
              MAX(bill_date)   AS last_bill_date
       FROM bills
       WHERE status = 'active'
       GROUP BY customer_id
     ) b ON b.customer_id = c.id
     LEFT JOIN (
       SELECT customer_id,
              SUM(CASE WHEN direction = 'received' THEN amount ELSE -amount END) AS received
       FROM payments
       GROUP BY customer_id
     ) p ON p.customer_id = c.id
     ORDER BY c.name COLLATE NOCASE ASC`,
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    const billed = money(row.billed);
    const received = money(row.received);
    return {
      customer: toCustomer(row),
      billed,
      received,
      due: subtractMoney(billed, received),
      billCount: int(row.bill_count),
      lastBillDate: row.last_bill_date === null ? null : str(row.last_bill_date),
    };
  });
}

/** The same figures for one customer — the Ledger screen's header. */
export async function getCustomerBalance(id: string, db: DB = getDb()): Promise<CustomerBalance | null> {
  const customer = await getCustomer(id, db);
  if (customer === null) return null;

  const result = await db.execute(
    `SELECT
       (SELECT COALESCE(SUM(grand_total), 0) FROM bills WHERE customer_id = ? AND status = 'active') AS billed,
       (SELECT COUNT(*) FROM bills WHERE customer_id = ? AND status = 'active')                      AS bill_count,
       (SELECT MAX(bill_date) FROM bills WHERE customer_id = ? AND status = 'active')                AS last_bill_date,
       (SELECT COALESCE(SUM(CASE WHEN direction = 'received' THEN amount ELSE -amount END), 0)
          FROM payments WHERE customer_id = ?)                                                        AS received`,
    [id, id, id, id],
  );

  const row = result.rows[0] as Row | undefined;
  const billed: Paise = row ? money(row.billed) : ZERO;
  const received: Paise = row ? money(row.received) : ZERO;

  return {
    customer,
    billed,
    received,
    due: subtractMoney(billed, received),
    billCount: row ? int(row.bill_count) : 0,
    lastBillDate: row && row.last_bill_date !== null ? str(row.last_bill_date) : null,
  };
}

/**
 * Total owed to the shop, summed PER CUSTOMER with credit balances clamped to
 * zero — the same definition the Customers header applies to the rows it has
 * already loaded, so the two screens agree.
 *
 * ⚠️ It must clamp, and the clamp is the whole point. The earlier version was a
 * single global `SUM(bills) - SUM(payments)`, in which a customer who has
 * OVERPAID reduces what everybody else appears to owe. On the emulator's seeded
 * data that made the Dashboard read ₹42,95,764 while Customers — which already
 * clamped per row — read ₹43,17,062. The ₹21,298 difference was the credit
 * sitting on overpaid accounts, and the shop would have had no way to tell which
 * screen was lying.
 *
 * A credit balance is money the shop OWES BACK. It is not a deduction from its
 * receivables, so it must not quietly cancel out another customer's debt.
 */
export async function totalDue(db: DB = getDb()): Promise<Paise> {
  const result = await db.execute(
    `SELECT COALESCE(SUM(MAX(due, 0)), 0) AS due FROM (
       SELECT COALESCE(b.billed, 0) - COALESCE(p.received, 0) AS due
       FROM customers c
       LEFT JOIN (
         SELECT customer_id, SUM(grand_total) AS billed
         FROM bills WHERE status = 'active' GROUP BY customer_id
       ) b ON b.customer_id = c.id
       LEFT JOIN (
         SELECT customer_id,
                SUM(CASE WHEN direction = 'received' THEN amount ELSE -amount END) AS received
         FROM payments GROUP BY customer_id
       ) p ON p.customer_id = c.id
     )`,
  );
  const row = result.rows[0] as Row | undefined;
  return row ? paise(Math.round(int(row.due))) : ZERO;
}
