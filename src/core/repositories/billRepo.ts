// src/core/repositories/billRepo.ts

import type { DB } from '@op-engineering/op-sqlite';

import { getDb } from '../db/db';
import { newId } from '../models/ids';
import { addMoney, ZERO, type Paise } from '../models/money';
import type { Bill, BillItem, BillMode, BillStatus, BillWithItems } from '../models/types';
import { int, money, str, toBill, toBillItem, type Row } from './mappers';

/** What the Billing screen hands over when the user saves. Ids and totals are the repository's job. */
export type NewBillInput = {
  customerId: string;
  billDate: string;
  mode: BillMode;
  header?: string | null;
  labourTotal?: Paise;
  freight?: Paise;
  /** Where the goods went. Optional — most quick bills will not have one. */
  location?: string | null;
  oldBalance?: Paise;
  ownVehicle?: boolean;
  pdfUri?: string | null;
  items: Array<Omit<BillItem, 'id' | 'billId'>>;
};

/**
 * Trim, and treat blank as absent.
 *
 * A location typed and then cleared should be NULL, not '' — otherwise the
 * deliveries list has to know about two different kinds of "no location".
 */
function normaliseLocation(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Every place this shop has actually delivered to.
 *
 * The fixed `DELIVERY_LOCATIONS` list cannot be the whole answer: the field
 * accepts anything typed, so a village the shop starts covering would have to be
 * retyped in full on every bill until someone shipped a new APK. Reading the
 * places off the bills means using one is what remembers it.
 *
 * ⚠️ NO `status` FILTER, and it is neither an analytics nor a balance query — it
 * is a vocabulary. Archiving the invoice does not un-deliver the goods, and a
 * place the shop has been to is still a place it can go.
 */
export async function listUsedLocations(db: DB = getDb()): Promise<string[]> {
  const result = await db.execute(
    `SELECT DISTINCT location FROM bills
      WHERE location IS NOT NULL AND TRIM(location) != ''
      ORDER BY location COLLATE NOCASE ASC`,
  );
  return result.rows.map(row => String(row.location).trim()).filter(place => place !== '');
}

export async function getBill(id: string, db: DB = getDb()): Promise<BillWithItems | null> {
  const billResult = await db.execute('SELECT * FROM bills WHERE id = ? LIMIT 1', [id]);
  if (billResult.rows.length === 0) return null;

  const itemsResult = await db.execute('SELECT * FROM bill_items WHERE bill_id = ? ORDER BY position ASC', [id]);

  return {
    ...toBill(billResult.rows[0] as Row),
    items: itemsResult.rows.map(row => toBillItem(row as Row)),
  };
}

export async function listBillsForCustomer(
  customerId: string,
  options: { includeArchived?: boolean } = {},
  db: DB = getDb(),
): Promise<Bill[]> {
  const sql = options.includeArchived
    ? 'SELECT * FROM bills WHERE customer_id = ? ORDER BY bill_date DESC, created_at DESC'
    : "SELECT * FROM bills WHERE customer_id = ? AND status = 'active' ORDER BY bill_date DESC, created_at DESC";

  const result = await db.execute(sql, [customerId]);
  return result.rows.map(row => toBill(row as Row));
}

/** Bills in a date range, inclusive. 'YYYY-MM-DD' sorts lexicographically, so BETWEEN is correct. */
export async function listBillsBetween(
  fromDate: string,
  toDate: string,
  db: DB = getDb(),
): Promise<Bill[]> {
  const result = await db.execute(
    `SELECT * FROM bills
     WHERE status = 'active' AND bill_date BETWEEN ? AND ?
     ORDER BY bill_date DESC, created_at DESC`,
    [fromDate, toDate],
  );
  return result.rows.map(row => toBill(row as Row));
}

/** A bill plus the customer's display name — what a bill list actually needs to render. */
export type BillWithCustomer = Bill & { customerName: string };

export type ListBillsOptions = {
  /** Archived bills are hidden unless asked for. */
  includeArchived?: boolean;
  /** Case-insensitive match on the customer's normalized name. */
  search?: string;
  limit?: number;
};

/**
 * Bills newest first, with the customer's name joined in.
 *
 * The old History screen loaded the entire `savedBills` array into JS on every
 * render, grouped it by customer with hand-rolled fuzzy matching, and re-derived
 * every total. This is one indexed query.
 */
export async function listBills(
  options: ListBillsOptions = {},
  db: DB = getDb(),
): Promise<BillWithCustomer[]> {
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (options.includeArchived !== true) {
    clauses.push("b.status = 'active'");
  }

  const search = (options.search ?? '').trim().toLowerCase();
  if (search !== '') {
    clauses.push('c.normalized_name LIKE ?');
    params.push(`%${search}%`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  params.push(options.limit ?? 500);

  const result = await db.execute(
    `SELECT b.*, c.name AS customer_name
     FROM bills b
     JOIN customers c ON c.id = b.customer_id
     ${where}
     ORDER BY b.bill_date DESC, b.created_at DESC
     LIMIT ?`,
    params,
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    return { ...toBill(row), customerName: str(row.customer_name) };
  });
}

export async function countBills(db: DB = getDb()): Promise<number> {
  const result = await db.execute("SELECT COUNT(*) AS n FROM bills WHERE status = 'active'");
  const row = result.rows[0] as Row | undefined;
  return row ? int(row.n) : 0;
}

/**
 * Save a bill and its line items atomically.
 *
 * `items_total` and `grand_total` are computed here from the items rather than
 * accepted from the caller, so the stored total can never disagree with the
 * lines that make it up — the old code passed a separately-computed
 * `grandTotal.toFixed(2)` string and nothing checked the two against each other.
 */
export async function createBill(input: NewBillInput, db: DB = getDb()): Promise<BillWithItems> {
  const now = Date.now();
  const billId = newId();

  const itemsTotal = input.items.reduce<Paise>((sum, item) => addMoney(sum, item.amount), ZERO);
  const labourTotal = input.labourTotal ?? ZERO;
  const freight = input.freight ?? ZERO;
  const oldBalance = input.oldBalance ?? ZERO;
  const grandTotal = addMoney(itemsTotal, labourTotal, freight, oldBalance);

  const items: BillItem[] = input.items.map((item, index) => ({
    ...item,
    id: newId(),
    billId,
    position: index,
  }));

  await db.transaction(async tx => {
    await tx.execute(
      `INSERT INTO bills (
         id, customer_id, bill_date, mode, header,
         items_total, labour_total, freight, old_balance, grand_total,
         own_vehicle, location, status, pdf_uri, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [
        billId,
        input.customerId,
        input.billDate,
        input.mode,
        input.header ?? null,
        itemsTotal,
        labourTotal,
        freight,
        oldBalance,
        grandTotal,
        input.ownVehicle ? 1 : 0,
        normaliseLocation(input.location),
        input.pdfUri ?? null,
        now,
        now,
      ],
    );

    for (const item of items) {
      await tx.execute(
        `INSERT INTO bill_items (id, bill_id, position, type, bharis, weight_grams, rate, amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [item.id, billId, item.position, item.type, item.bharis, item.weightGrams, item.rate, item.amount],
      );
    }
  });

  return {
    id: billId,
    customerId: input.customerId,
    billDate: input.billDate,
    mode: input.mode,
    header: input.header ?? null,
    itemsTotal,
    labourTotal,
    freight,
    location: normaliseLocation(input.location),
    oldBalance,
    grandTotal,
    ownVehicle: input.ownVehicle ?? false,
    status: 'active',
    pdfUri: input.pdfUri ?? null,
    createdAt: now,
    updatedAt: now,
    items,
  };
}

/**
 * Active bills belonging to customers who owe nothing.
 *
 * "Paid" is a property of the CUSTOMER, not of an individual bill — payments are
 * recorded against the account, not against a particular invoice. So a bill is
 * considered settled when its customer's active bills minus their payments come
 * to zero or less. That is exactly what the old `deletePaidBills` computed, in
 * JS, by looping every bill and re-reading every ledger key; here it is one query.
 */
export async function findFullyPaidBills(db: DB = getDb()): Promise<BillWithCustomer[]> {
  const result = await db.execute(
    `SELECT b.*, c.name AS customer_name
     FROM bills b
     JOIN customers c ON c.id = b.customer_id
     WHERE b.status = 'active'
       AND (
         (SELECT COALESCE(SUM(grand_total), 0) FROM bills
           WHERE customer_id = b.customer_id AND status = 'active')
         -
         (SELECT COALESCE(SUM(CASE WHEN direction = 'received' THEN amount ELSE -amount END), 0)
           FROM payments WHERE customer_id = b.customer_id)
       ) <= 0
     ORDER BY b.bill_date DESC`,
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    return { ...toBill(row), customerName: str(row.customer_name) };
  });
}

/**
 * Archive many bills at once, clearing their `pdf_uri`.
 *
 * The uri is cleared because the caller deletes the files to reclaim space — the
 * old "Delete Paid" did the same. Nothing is lost: History regenerates an invoice
 * from the stored bill and items rather than reopening a saved file.
 */
export async function archiveBills(ids: readonly string[], db: DB = getDb()): Promise<void> {
  if (ids.length === 0) return;
  const now = Date.now();

  await db.transaction(async tx => {
    for (const id of ids) {
      await tx.execute(
        "UPDATE bills SET status = 'archived', pdf_uri = NULL, updated_at = ? WHERE id = ?",
        [now, id],
      );
    }
  });
}

/**
 * Replace a saved bill's contents.
 *
 * Editing did not exist before: an accidental bill could only be deleted and
 * typed again, which for a 6-line steel bill is a real cost. The bill keeps its
 * id, so its payments, its place in History and any reference to it survive —
 * only the contents change.
 *
 * The items are replaced wholesale rather than diffed. Line items have no
 * meaning outside their bill and nothing references them, so a delete-and-insert
 * inside the transaction is simpler and cannot leave a half-updated bill.
 */
export async function updateBill(
  id: string,
  input: Omit<NewBillInput, 'customerId'> & { customerId: string },
  db: DB = getDb(),
): Promise<BillWithItems> {
  const now = Date.now();

  const itemsTotal = input.items.reduce<Paise>((sum, item) => addMoney(sum, item.amount), ZERO);
  const labourTotal = input.labourTotal ?? ZERO;
  const freight = input.freight ?? ZERO;
  const oldBalance = input.oldBalance ?? ZERO;
  const grandTotal = addMoney(itemsTotal, labourTotal, freight, oldBalance);

  const items: BillItem[] = input.items.map((item, index) => ({
    ...item,
    id: newId(),
    billId: id,
    position: index,
  }));

  await db.transaction(async tx => {
    await tx.execute(
      `UPDATE bills SET
         customer_id = ?, bill_date = ?, mode = ?, header = ?,
         items_total = ?, labour_total = ?, freight = ?, old_balance = ?, grand_total = ?,
         own_vehicle = ?, location = ?, pdf_uri = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.customerId,
        input.billDate,
        input.mode,
        input.header ?? null,
        itemsTotal,
        labourTotal,
        freight,
        oldBalance,
        grandTotal,
        input.ownVehicle ? 1 : 0,
        normaliseLocation(input.location),
        input.pdfUri ?? null,
        now,
        id,
      ],
    );

    await tx.execute('DELETE FROM bill_items WHERE bill_id = ?', [id]);

    for (const item of items) {
      await tx.execute(
        `INSERT INTO bill_items (id, bill_id, position, type, bharis, weight_grams, rate, amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [item.id, id, item.position, item.type, item.bharis, item.weightGrams, item.rate, item.amount],
      );
    }
  });

  const existing = await db.execute('SELECT created_at, status FROM bills WHERE id = ? LIMIT 1', [id]);
  const row = existing.rows[0] as Row | undefined;

  return {
    id,
    customerId: input.customerId,
    billDate: input.billDate,
    mode: input.mode,
    header: input.header ?? null,
    itemsTotal,
    labourTotal,
    freight,
    location: normaliseLocation(input.location),
    oldBalance,
    grandTotal,
    ownVehicle: input.ownVehicle ?? false,
    status: (row ? str(row.status) : 'active') as BillStatus,
    pdfUri: input.pdfUri ?? null,
    createdAt: row ? int(row.created_at) : now,
    updatedAt: now,
    items,
  };
}

export async function setBillStatus(id: string, status: BillStatus, db: DB = getDb()): Promise<void> {
  await db.execute('UPDATE bills SET status = ?, updated_at = ? WHERE id = ?', [status, Date.now(), id]);
}

export async function setBillPdfUri(id: string, pdfUri: string | null, db: DB = getDb()): Promise<void> {
  await db.execute('UPDATE bills SET pdf_uri = ?, updated_at = ? WHERE id = ?', [pdfUri, Date.now(), id]);
}

/** Hard delete, items included via ON DELETE CASCADE. Archiving is usually what the shop wants instead. */
export async function deleteBill(id: string, db: DB = getDb()): Promise<void> {
  await db.execute('DELETE FROM bills WHERE id = ?', [id]);
}

// ── Analytics ────────────────────────────────────────────────────────────────
//
// ⚠️ EVERYTHING BELOW COUNTS ARCHIVED BILLS. That is the rule, and it is the
// opposite of the rule for balances.
//
//   Analytics answer "what did this shop sell?" — history, and history does not
//   change. A bill that was issued was issued.
//
//   Balances answer "what is owed right now?" — and there, archiving is exactly
//   how the shop takes a bill out of the reckoning. `customerRepo` and
//   `findFullyPaidBills` therefore keep their `status = 'active'` filter.
//
// The two used to agree because both filtered on status, and the result was that
// tidying the Bills list silently rewrote the shop's sales figures: "Archive
// paid" is offered on every settled bill, so using it as intended made months of
// takings disappear from the Dashboard. Archiving is housekeeping — it frees a
// saved PDF and hides a row — and housekeeping must never restate the accounts.
//
// So a bill deleted outright vanishes from both, and a bill archived vanishes
// only from what is owed. That is the whole difference between the two actions,
// and it is why archive is offered freely and delete asks first.

export type SalesTotals = {
  billed: Paise;
  billCount: number;
};

export type SalesByMode = { mode: BillMode; billed: Paise; billCount: number };
export type SalesByType = { type: string; amount: Paise; quantity: number; weightGrams: number };
export type SalesPoint = { period: string; billed: Paise };

/** Split of takings across the three billing modes, for the Reports breakdown. */
export async function salesByMode(
  fromDate: string,
  toDate: string,
  db: DB = getDb(),
): Promise<SalesByMode[]> {
  const result = await db.execute(
    `SELECT mode, COALESCE(SUM(grand_total), 0) AS billed, COUNT(*) AS n
     FROM bills
     WHERE bill_date BETWEEN ? AND ?
     GROUP BY mode
     ORDER BY billed DESC`,
    [fromDate, toDate],
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    return { mode: str(row.mode) as BillMode, billed: money(row.billed), billCount: int(row.n) };
  });
}

/**
 * What actually sold, by item type — "8 mm", "Wonder", "B/W".
 *
 * Sums the LINE amounts, not the bill totals, so labour and freight are excluded.
 * The old screen could not do this: line items only existed inside a JSON blob on
 * each bill, so it re-derived them in JS on every render.
 */
export async function salesByItemType(
  fromDate: string,
  toDate: string,
  mode: BillMode | null = null,
  db: DB = getDb(),
): Promise<SalesByType[]> {
  const params: Array<string | number> = [fromDate, toDate];
  let modeClause = '';
  if (mode !== null) {
    modeClause = 'AND b.mode = ?';
    params.push(mode);
  }

  const result = await db.execute(
    `SELECT i.type,
            COALESCE(SUM(i.amount), 0)       AS amount,
            COALESCE(SUM(i.bharis), 0)       AS quantity,
            COALESCE(SUM(i.weight_grams), 0) AS weight_grams
     FROM bill_items i
     JOIN bills b ON b.id = i.bill_id
     WHERE b.bill_date BETWEEN ? AND ? ${modeClause}
     GROUP BY i.type
     ORDER BY amount DESC`,
    params,
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    return {
      type: str(row.type),
      amount: money(row.amount),
      quantity: int(row.quantity),
      weightGrams: int(row.weight_grams),
    };
  });
}

export type PeriodGrouping = 'day' | 'week' | 'month' | 'year';

/**
 * The SQL expression that buckets a bill date, for a given grouping.
 *
 * `alias` because half these queries join `bill_items` and need `b.bill_date`.
 * Week buckets are keyed by the MONDAY of the week rather than a week number, so
 * the chart can label them as a date the shop recognises: the modifier walks back
 * `(%w + 6) % 7` days, which maps Sunday(0)→6 and Monday(1)→0.
 */
function periodExpr(groupBy: PeriodGrouping, alias = ''): string {
  const column = `${alias}bill_date`;
  switch (groupBy) {
    case 'year':
      return `substr(${column}, 1, 4)`;
    case 'month':
      return `substr(${column}, 1, 7)`;
    case 'week':
      return `date(${column}, '-' || ((CAST(strftime('%w', ${column}) AS INTEGER) + 6) % 7) || ' days')`;
    default:
      return column;
  }
}

/** The date of the oldest bill on file, or null when there are none. */
export async function earliestBillDate(db: DB = getDb()): Promise<string | null> {
  const result = await db.execute('SELECT MIN(bill_date) AS d FROM bills');
  const row = result.rows[0] as Row | undefined;
  const value = row?.d;
  return typeof value === 'string' && value !== '' ? value : null;
}

export type ItemSalesPoint = { period: string; type: string; amount: Paise };

/**
 * Line-item sales per period, per item type — the data behind the stacked chart.
 *
 * It returns TYPES rather than categories because the type→category mapping
 * (`TMT_TYPES` / `CEMENT_TYPES` / `HARDWARE_TYPES`) lives in config/rates.ts and
 * must stay in one place. The caller rolls types up into the three categories.
 *
 * Line amounts, so labour and freight are excluded — the same basis as the
 * "By category" and "What sold" figures, which is what keeps them reconcilable.
 */
export async function itemSalesByPeriod(
  fromDate: string,
  toDate: string,
  groupBy: PeriodGrouping = 'day',
  db: DB = getDb(),
): Promise<ItemSalesPoint[]> {
  const result = await db.execute(
    `SELECT ${periodExpr(groupBy, 'b.')} AS period, i.type AS type, COALESCE(SUM(i.amount), 0) AS amount
     FROM bill_items i
     JOIN bills b ON b.id = i.bill_id
     WHERE b.bill_date BETWEEN ? AND ?
     GROUP BY period, i.type
     ORDER BY period ASC`,
    [fromDate, toDate],
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    return { period: str(row.period), type: str(row.type), amount: money(row.amount) };
  });
}

/**
 * Takings per period for the chart. Bucketing is `periodExpr` above.
 *
 * ⚠️ Returns only periods that HAVE bills — GROUP BY cannot invent an empty
 * month. The caller fills the gaps (`fillPeriods` in features/reports/reportData),
 * or a quiet March simply vanishes and the bars either side of it sit next to
 * each other as though nothing had happened.
 */
export async function salesByPeriod(
  fromDate: string,
  toDate: string,
  groupBy: PeriodGrouping = 'day',
  db: DB = getDb(),
): Promise<SalesPoint[]> {
  const result = await db.execute(
    `SELECT ${periodExpr(groupBy)} AS period, COALESCE(SUM(grand_total), 0) AS billed
     FROM bills
     WHERE bill_date BETWEEN ? AND ?
     GROUP BY period
     ORDER BY period ASC`,
    [fromDate, toDate],
  );

  return result.rows.map(raw => {
    const row = raw as Row;
    return { period: str(row.period), billed: money(row.billed) };
  });
}

/** Totals for the Reports screen, computed in SQL rather than by parsing every bill in JS. */
export async function salesBetween(fromDate: string, toDate: string, db: DB = getDb()): Promise<SalesTotals> {
  const result = await db.execute(
    `SELECT COALESCE(SUM(grand_total), 0) AS billed, COUNT(*) AS n
     FROM bills
     WHERE bill_date BETWEEN ? AND ?`,
    [fromDate, toDate],
  );
  const row = result.rows[0] as Row | undefined;
  return {
    billed: row ? money(row.billed) : ZERO,
    billCount: row ? int(row.n) : 0,
  };
}
