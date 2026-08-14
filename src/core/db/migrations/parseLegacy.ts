// src/core/db/migrations/parseLegacy.ts
//
// Pure translation of the AsyncStorage blobs into rows for the SQLite schema.
//
// This file is deliberately free of AsyncStorage, SQLite and React so it can be
// unit tested against the real shapes the legacy screens wrote. It is the
// highest-risk code in the rewrite: it runs once, over a live shop's only copy
// of its billing history, on a tablet with no backup. Nothing here throws on bad
// input — every unusable row is returned in `skipped` with a reason, so the
// import can report exactly what it could not read instead of failing silently
// or dropping money on the floor.
//
// The AsyncStorage originals are never modified. See 002_import_asyncstorage.ts.

import { fromRupees, parseMoney, parseMoneyOr0, ZERO, type Paise } from '../../models/money';
import { normalizeCustomerName } from '../../models/customerName';
import type { BillMode, BillStatus, PaymentDirection } from '../../models/types';

/** Bill objects as home.tsx wrote them. Every field is optional — two different save paths wrote different subsets. */
export type LegacyBill = {
  name?: unknown;
  date?: unknown;
  /** Written as `grandTotal.toFixed(2)` — a STRING. */
  amount?: unknown;
  freight?: unknown;
  ownVehicle?: unknown;
  pdfUri?: unknown;
  timestamp?: unknown;
  entries?: unknown;
  mode?: unknown;
  status?: unknown;
};

/** Entries as `{ ...current, amount }` — inputs are strings, `amount` is a rounded-up NUMBER of rupees. */
export type LegacyEntry = {
  type?: unknown;
  bharis?: unknown;
  weight?: unknown;
  rate?: unknown;
  amount?: unknown;
};

/** Ledger rows. `type` is always the literal 'given', regardless of direction — see below. */
export type LegacyPayment = {
  id?: unknown;
  type?: unknown;
  date?: unknown;
  amount?: unknown;
  timestamp?: unknown;
};

export type CustomerDraft = {
  name: string;
  normalizedName: string;
};

export type BillItemDraft = {
  position: number;
  type: string;
  bharis: number | null;
  weightGrams: number | null;
  rate: Paise | null;
  amount: Paise;
};

export type BillDraft = {
  /** Which customer this belongs to, by normalized name. Resolved to an id at insert time. */
  normalizedName: string;
  billDate: string;
  mode: BillMode;
  itemsTotal: Paise;
  labourTotal: Paise;
  freight: Paise;
  oldBalance: Paise;
  grandTotal: Paise;
  ownVehicle: boolean;
  status: BillStatus;
  pdfUri: string | null;
  createdAt: number;
  items: BillItemDraft[];
};

export type PaymentDraft = {
  normalizedName: string;
  amount: Paise;
  direction: PaymentDirection;
  paidOn: string;
  createdAt: number;
};

export type SkippedRow = {
  source: string;
  reason: string;
  /** The offending row, JSON-stringified and truncated, so the import log can show it. */
  raw: string;
};

export type ParsedLegacyData = {
  customers: CustomerDraft[];
  bills: BillDraft[];
  skipped: SkippedRow[];
};

/** Bills with no readable customer name still hold real money — park them here rather than drop them. */
export const UNKNOWN_CUSTOMER = '(Unknown)';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function preview(value: unknown): string {
  try {
    return JSON.stringify(value).slice(0, 200);
  } catch {
    return String(value).slice(0, 200);
  }
}

function asString(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

/** Epoch ms from a legacy `timestamp`, falling back to the bill date, then to now. */
function toTimestamp(value: unknown, fallbackDate: string): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const parsed = Date.parse(fallbackDate);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

/**
 * A calendar date as 'YYYY-MM-DD'.
 *
 * home.tsx wrote ISO already, but bills from older builds and hand-edited data
 * carry other formats, so anything Date can read is accepted and re-formatted.
 * Returns null when there is nothing usable.
 */
export function toIsoDate(value: unknown, fallbackTimestamp?: unknown): string | null {
  const text = asString(value);
  if (text && ISO_DATE.test(text)) return text;

  if (text) {
    // 'DD-MM-YYYY' — what getDisplayDate() rendered, in case it was ever persisted.
    const dmy = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
    if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;

    const parsed = Date.parse(text);
    if (!Number.isNaN(parsed)) return formatIsoDate(new Date(parsed));
  }

  if (typeof fallbackTimestamp === 'number' && Number.isFinite(fallbackTimestamp) && fallbackTimestamp > 0) {
    return formatIsoDate(new Date(fallbackTimestamp));
  }

  return null;
}

/** Local-time ISO date. Never toISOString() — that shifts a late-evening bill to the next day. */
export function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toMode(value: unknown): BillMode {
  return value === 'cement' || value === 'hardware' ? value : 'tmt';
}

function toStatus(value: unknown): BillStatus {
  return value === 'archived' ? 'archived' : 'active';
}

/** Weight is entered in kg as free text. Grams keeps 1250.5 kg exact instead of drifting as a float. */
function toGrams(value: unknown): number | null {
  const text = asString(value);
  if (text === null || text.trim() === '') return null;
  const kg = Number(text.replace(/,/g, ''));
  return Number.isFinite(kg) ? Math.round(kg * 1000) : null;
}

function toCount(value: unknown): number | null {
  const text = asString(value);
  if (text === null || text.trim() === '') return null;
  const n = Number(text.replace(/,/g, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
}

function parseEntries(raw: unknown): BillItemDraft[] {
  if (!Array.isArray(raw)) return [];

  const items: BillItemDraft[] = [];
  raw.forEach((entry: LegacyEntry, index) => {
    if (entry === null || typeof entry !== 'object') return;

    const type = asString(entry.type) ?? '';
    // Entry amounts were stored as an already-rounded NUMBER of rupees, not a string.
    const amount = typeof entry.amount === 'number' ? fromRupees(entry.amount) : parseMoneyOr0(asString(entry.amount));

    items.push({
      position: index,
      type,
      bharis: toCount(entry.bharis),
      weightGrams: toGrams(entry.weight),
      rate: parseMoney(asString(entry.rate)),
      amount,
    });
  });

  return items;
}

/**
 * Translate the `savedBills` array.
 *
 * On the totals: only `grand_total` was ever persisted (as a string), and it is
 * authoritative — it is the number that was printed and that the customer was
 * asked to pay, so it is preserved exactly. `items_total` is recomputed from the
 * entries and `freight` is taken from the record. Whatever is left over is
 * assigned to `labour_total`, because labour (₹20/bhari) is the only other
 * component the old Billing screen could add — old balance was applied by typing
 * it into the same box. That keeps the invariant
 *   items + labour + freight + old_balance = grand_total
 * true for every imported row without inventing a split the source never stored.
 */
export function parseSavedBills(raw: unknown): ParsedLegacyData {
  const skipped: SkippedRow[] = [];
  const bills: BillDraft[] = [];
  const customersByKey = new Map<string, CustomerDraft>();

  if (!Array.isArray(raw)) {
    if (raw != null) {
      skipped.push({ source: 'savedBills', reason: 'not an array', raw: preview(raw) });
    }
    return { customers: [], bills: [], skipped };
  }

  raw.forEach((bill: LegacyBill, index) => {
    if (bill === null || typeof bill !== 'object') {
      skipped.push({ source: `savedBills[${index}]`, reason: 'not an object', raw: preview(bill) });
      return;
    }

    const grandTotal = parseMoney(asString(bill.amount));
    if (grandTotal === null) {
      skipped.push({
        source: `savedBills[${index}]`,
        reason: 'unreadable amount',
        raw: preview(bill),
      });
      return;
    }

    const billDate = toIsoDate(bill.date, bill.timestamp);
    if (billDate === null) {
      skipped.push({ source: `savedBills[${index}]`, reason: 'unreadable date', raw: preview(bill) });
      return;
    }

    const rawName = (asString(bill.name) ?? '').trim();
    const name = rawName === '' ? UNKNOWN_CUSTOMER : rawName;
    const normalizedName = normalizeCustomerName(name);
    if (!customersByKey.has(normalizedName)) {
      customersByKey.set(normalizedName, { name, normalizedName });
    }

    const items = parseEntries(bill.entries);
    const itemsTotal = items.reduce<number>((sum, item) => sum + item.amount, 0) as Paise;
    const freight = parseMoneyOr0(asString(bill.freight));

    // Everything grand_total does not explain. Never negative: if the entries add
    // up to more than the printed total (an edited bill), keep labour at zero
    // rather than inventing a credit.
    const remainder = grandTotal - itemsTotal - freight;
    const labourTotal = (remainder > 0 ? remainder : 0) as Paise;

    bills.push({
      normalizedName,
      billDate,
      mode: toMode(bill.mode),
      itemsTotal,
      labourTotal,
      freight,
      // The old screen folded any carried-forward balance into the same total and
      // never stored it separately, so there is nothing to recover here.
      oldBalance: ZERO,
      grandTotal,
      // MUST be `!== false`, not `=== true`.
      //
      // `ownVehicle` is absent entirely on bills saved through the old share path.
      // The old vehicle screen filtered `b.ownVehicle !== false`, so a bill with
      // the field missing COUNTED towards the truck. Reading it as `=== true`
      // turns every one of those into "hired tempo" and silently drops the shop's
      // freight figures the moment they upgrade.
      ownVehicle: bill.ownVehicle !== false,
      status: toStatus(bill.status),
      pdfUri: asString(bill.pdfUri),
      createdAt: toTimestamp(bill.timestamp, billDate),
      items,
    });
  });

  return { customers: [...customersByKey.values()], bills, skipped };
}

/**
 * Translate one `ledger-{name}` array.
 *
 * Every legacy row carries `type: 'given'`, including customer payments —
 * ledger.tsx computed "total paid" by summing exactly those rows (`ledger.tsx:111`).
 * So 'given' in the old data means money RECEIVED by the shop, and that is how it
 * is imported. Reading it the other way round would flip every balance in the app.
 */
export function parseLedger(customerName: string, raw: unknown): {
  payments: PaymentDraft[];
  skipped: SkippedRow[];
} {
  const skipped: SkippedRow[] = [];
  const payments: PaymentDraft[] = [];
  const normalizedName = normalizeCustomerName(customerName);
  const source = `ledger-${normalizedName}`;

  if (!Array.isArray(raw)) {
    if (raw != null) {
      skipped.push({ source, reason: 'not an array', raw: preview(raw) });
    }
    return { payments, skipped };
  }

  raw.forEach((payment: LegacyPayment, index) => {
    if (payment === null || typeof payment !== 'object') {
      skipped.push({ source: `${source}[${index}]`, reason: 'not an object', raw: preview(payment) });
      return;
    }

    const amount = typeof payment.amount === 'number' ? fromRupees(payment.amount) : parseMoney(asString(payment.amount));
    if (amount === null || amount === 0) {
      skipped.push({ source: `${source}[${index}]`, reason: 'unreadable amount', raw: preview(payment) });
      return;
    }

    const paidOn = toIsoDate(payment.date, payment.timestamp);
    if (paidOn === null) {
      skipped.push({ source: `${source}[${index}]`, reason: 'unreadable date', raw: preview(payment) });
      return;
    }

    payments.push({
      normalizedName,
      // A negative stored amount is the only way the old UI could express money
      // paid back out, so preserve that as a 'given' row of positive magnitude.
      amount: Math.abs(amount) as Paise,
      direction: amount < 0 ? 'given' : 'received',
      paidOn,
      createdAt: toTimestamp(payment.timestamp, paidOn),
    });
  });

  return { payments, skipped };
}
