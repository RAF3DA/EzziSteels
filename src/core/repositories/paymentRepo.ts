// src/core/repositories/paymentRepo.ts
//
// Payments are the money path that was broken. Recording one from History wrote
// to `ledger-raju kumar` while the Ledger screen read `ledger-Raju Kumar`, so
// customers appeared to still owe money they had already paid. Here a payment is
// a row keyed by customer id — there is no key to get wrong.

import type { DB } from '@op-engineering/op-sqlite';

import { getDb } from '../db/db';
import { newId } from '../models/ids';
import { ZERO, type Paise } from '../models/money';
import type { Payment, PaymentDirection } from '../models/types';
import { money, toPayment, type Row } from './mappers';

export type NewPaymentInput = {
  customerId: string;
  amount: Paise;
  /** 'received' = money in from the customer. 'given' = paid back out. */
  direction?: PaymentDirection;
  /** 'YYYY-MM-DD'. Defaults to today. */
  paidOn?: string;
  note?: string | null;
  /**
   * The bill this money was taken against, when the shop pointed at one — the
   * Paid swipe on a bill row does; the Ledger's amount sheet does not.
   *
   * ⚠️ It changes NOTHING about what anyone owes. Balances, Dashboard, Reports
   * and "Archive paid" all sum every payment regardless of this field. It only
   * lets a single bill say it has been settled, instead of the app having to
   * wait for the whole account to reach zero before it can show anything —
   * which is why swiping one bill appeared to pay six.
   */
  billId?: string | null;
};

function today(): string {
  const now = new Date();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${m}-${d}`;
}

export async function listPayments(customerId: string, db: DB = getDb()): Promise<Payment[]> {
  const result = await db.execute(
    'SELECT * FROM payments WHERE customer_id = ? ORDER BY paid_on DESC, created_at DESC',
    [customerId],
  );
  return result.rows.map(row => toPayment(row as Row));
}

export async function recordPayment(input: NewPaymentInput, db: DB = getDb()): Promise<Payment> {
  const payment: Payment = {
    id: newId(),
    customerId: input.customerId,
    amount: input.amount,
    direction: input.direction ?? 'received',
    paidOn: input.paidOn ?? today(),
    note: input.note ?? null,
    billId: input.billId ?? null,
    createdAt: Date.now(),
  };

  await db.execute(
    `INSERT INTO payments (id, customer_id, amount, direction, paid_on, note, bill_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      payment.id,
      payment.customerId,
      payment.amount,
      payment.direction,
      payment.paidOn,
      payment.note,
      payment.billId,
      payment.createdAt,
    ],
  );

  return payment;
}

/**
 * How much has been taken against each bill, for the bills passed in.
 *
 * ⚠️ Only counts payments TAGGED to a bill, so it says nothing about what a
 * customer owes — a cleared account with untagged cash payments returns nothing
 * here. Bills uses it alongside the account balance, never instead of it.
 */
export async function paidPerBill(
  billIds: readonly string[],
  db: DB = getDb(),
): Promise<Map<string, Paise>> {
  const paid = new Map<string, Paise>();
  if (billIds.length === 0) return paid;

  const placeholders = billIds.map(() => '?').join(', ');
  const result = await db.execute(
    `SELECT bill_id,
            COALESCE(SUM(CASE WHEN direction = 'received' THEN amount ELSE -amount END), 0) AS paid
     FROM payments
     WHERE bill_id IN (${placeholders})
     GROUP BY bill_id`,
    [...billIds],
  );

  for (const row of result.rows as Row[]) {
    paid.set(String(row.bill_id), money(row.paid));
  }
  return paid;
}

export async function deletePayment(id: string, db: DB = getDb()): Promise<void> {
  await db.execute('DELETE FROM payments WHERE id = ?', [id]);
}

/** Money actually collected in a date range — what Reports shows next to what was billed. */
export async function receivedBetween(
  fromDate: string,
  toDate: string,
  db: DB = getDb(),
): Promise<Paise> {
  const result = await db.execute(
    `SELECT COALESCE(SUM(CASE WHEN direction = 'received' THEN amount ELSE -amount END), 0) AS received
     FROM payments
     WHERE paid_on BETWEEN ? AND ?`,
    [fromDate, toDate],
  );

  const row = result.rows[0] as Row | undefined;
  return row ? money(row.received) : ZERO;
}
