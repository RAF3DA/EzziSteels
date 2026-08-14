// src/features/billing/saveBill.ts
//
// Saving a bill writes to SQLite, and only to SQLite.
//
// There used to be a second write here that mirrored every bill back into the
// legacy AsyncStorage `savedBills` array. That existed for one reason: while the
// screens were being rebuilt one at a time, History, Sales, Ledger and Vehicle
// still read AsyncStorage, so a SQLite-only save would have looked to the shop
// like the bill had vanished. Every screen is rebuilt now, nothing reads that
// array, and carrying two copies of the truth is how they drift apart.
//
// The AsyncStorage DATA is still on the device and is not deleted — the one-time
// import in migrations/002 copied it across without touching the originals, so
// the old records remain as a historical safety net. This only stops WRITING
// there.

import { getDb } from '../../core/db';
import type { Paise } from '../../core/models/money';
import type { BillMode, BillWithItems } from '../../core/models/types';
import { createBill, updateBill } from '../../core/repositories/billRepo';
import { findOrCreateCustomer, updateCustomerDetails } from '../../core/repositories/customerRepo';
import type { PricedLine } from '../../core/services/pricing';

export type SaveBillInput = {
  /** Set to update an existing bill instead of creating one. */
  billId?: string | null;
  customerName: string;
  /** The customer's mobile, for WhatsApp reminders. Saved onto the customer. */
  phone?: string | null;
  /** 'YYYY-MM-DD'. */
  billDate: string;
  mode: BillMode;
  header: string;
  lines: PricedLine[];
  labourTotal: Paise;
  freight: Paise;
  /** Where the goods are going. Blank when the shop did not record one. */
  location?: string | null;
  oldBalance: Paise;
  ownVehicle: boolean;
  pdfUri: string | null;
};

/**
 * Persist a bill, creating or updating in one transaction.
 *
 * The customer is resolved by name — whether that is someone new or an existing
 * account is the database's problem, not the screen's.
 */
export async function saveBill(input: SaveBillInput): Promise<BillWithItems> {
  const db = getDb();
  const customer = await findOrCreateCustomer(input.customerName, db);

  /*
   * The number belongs to the CUSTOMER, not to the bill — it is how the shop
   * reaches them about any of their bills, so it is stored once on the account
   * and every later bill for that customer prefills from it.
   *
   * Only written when the shop actually typed one, and only when it differs, so
   * saving a bill can never blank a number that is already on file.
   */
  const phone = (input.phone ?? '').trim();
  if (phone !== '' && phone !== customer.phone) {
    try {
      await updateCustomerDetails(customer.id, { phone, note: customer.note }, db);
    } catch (err) {
      // The bill is what matters. A number that failed to save can be retyped;
      // a bill that failed to save is a sale the shop has no record of.
      console.warn('[billing] could not save the customer phone:', err);
    }
  }

  const payload = {
    customerId: customer.id,
    billDate: input.billDate,
    mode: input.mode,
    header: input.header,
    labourTotal: input.labourTotal,
    freight: input.freight,
    location: input.location,
    oldBalance: input.oldBalance,
    ownVehicle: input.ownVehicle,
    pdfUri: input.pdfUri,
    items: input.lines.map((line, index) => ({
      position: index,
      type: line.type,
      bharis: line.bharis,
      weightGrams: line.weightGrams,
      rate: line.rate,
      amount: line.amount,
    })),
  };

  const editing = input.billId != null && input.billId !== '';
  return editing ? updateBill(input.billId as string, payload, db) : createBill(payload, db);
}
