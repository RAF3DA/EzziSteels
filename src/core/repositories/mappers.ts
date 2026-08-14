// src/core/repositories/mappers.ts
//
// SQLite rows are `Record<string, Scalar>` — snake_case and untyped. Everything
// crossing out of a repository goes through here, so a column rename breaks the
// build in one place instead of silently returning undefined at a call site.

import type { Scalar } from '@op-engineering/op-sqlite';

import { paise, type Paise } from '../models/money';
import type { Bill, BillItem, BillMode, BillStatus, Customer, Payment, PaymentDirection } from '../models/types';

export type Row = Record<string, Scalar>;

export function str(value: Scalar): string {
  return value === null ? '' : String(value);
}

export function strOrNull(value: Scalar): string | null {
  return value === null || value === undefined ? null : String(value);
}

export function int(value: Scalar): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function intOrNull(value: Scalar): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** A money column. Rounded defensively — SQLite hands back a JS number. */
export function money(value: Scalar): Paise {
  return paise(Math.round(int(value)));
}

export function moneyOrNull(value: Scalar): Paise | null {
  const n = intOrNull(value);
  return n === null ? null : paise(Math.round(n));
}

export function bool(value: Scalar): boolean {
  return int(value) === 1;
}

export function toCustomer(row: Row): Customer {
  return {
    id: str(row.id),
    name: str(row.name),
    normalizedName: str(row.normalized_name),
    phone: strOrNull(row.phone),
    note: strOrNull(row.note),
    createdAt: int(row.created_at),
    updatedAt: int(row.updated_at),
  };
}

export function toBill(row: Row): Bill {
  return {
    id: str(row.id),
    customerId: str(row.customer_id),
    billDate: str(row.bill_date),
    mode: str(row.mode) as BillMode,
    header: strOrNull(row.header),
    itemsTotal: money(row.items_total),
    labourTotal: money(row.labour_total),
    freight: money(row.freight),
    location: strOrNull(row.location),
    oldBalance: money(row.old_balance),
    grandTotal: money(row.grand_total),
    ownVehicle: bool(row.own_vehicle),
    status: str(row.status) as BillStatus,
    pdfUri: strOrNull(row.pdf_uri),
    createdAt: int(row.created_at),
    updatedAt: int(row.updated_at),
  };
}

export function toBillItem(row: Row): BillItem {
  return {
    id: str(row.id),
    billId: str(row.bill_id),
    position: int(row.position),
    type: str(row.type),
    bharis: intOrNull(row.bharis),
    weightGrams: intOrNull(row.weight_grams),
    rate: moneyOrNull(row.rate),
    amount: money(row.amount),
  };
}

export function toPayment(row: Row): Payment {
  return {
    id: str(row.id),
    customerId: str(row.customer_id),
    amount: money(row.amount),
    direction: str(row.direction) as PaymentDirection,
    paidOn: str(row.paid_on),
    note: strOrNull(row.note),
    billId: strOrNull(row.bill_id),
    createdAt: int(row.created_at),
  };
}
