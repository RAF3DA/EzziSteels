// src/core/models/types.ts
//
// The shared domain types. Before this, no `Bill`, `Customer`, `Payment` or
// `LineItem` type existed anywhere — 6,000 lines moved money around with nothing
// checked across the boundaries.

import type { Paise } from './money';

export type BillMode = 'tmt' | 'cement' | 'hardware';
export type BillStatus = 'active' | 'archived';
export type PaymentDirection = 'received' | 'given';

/** The letterhead the invoice prints under. */
export type BillHeader = 'Moira TMT' | 'Z&H Steels' | 'Quotations';

export type Customer = {
  id: string;
  /** As the user typed it. This is what gets printed. */
  name: string;
  /** Lower-cased, whitespace-collapsed. Identity only — never display this. */
  normalizedName: string;
  phone: string | null;
  note: string | null;
  createdAt: number;
  updatedAt: number;
};

export type BillItem = {
  id: string;
  billId: string;
  /** Order the user entered them in; the invoice prints in this order. */
  position: number;
  /** '6 mm', '8 mm', 'Wonder', 'B/W' — depends on the bill's mode. */
  type: string;
  /** Count of bharis / bags / pieces. */
  bharis: number | null;
  /** Weight in grams. Integer, so 1250.5 kg round-trips exactly. */
  weightGrams: number | null;
  /** Rate per unit, in paise. */
  rate: Paise | null;
  amount: Paise;
};

export type Bill = {
  id: string;
  customerId: string;
  /** 'YYYY-MM-DD' in the shop's local reckoning. */
  billDate: string;
  mode: BillMode;
  header: string | null;
  itemsTotal: Paise;
  labourTotal: Paise;
  freight: Paise;
  /** Where the goods were delivered. Free text, null on every bill written before schema v4. */
  location: string | null;
  /** Balance carried forward onto this bill. */
  oldBalance: Paise;
  grandTotal: Paise;
  /** Delivered on the shop's own Mahindra — counts towards the EMI tracker. */
  ownVehicle: boolean;
  status: BillStatus;
  pdfUri: string | null;
  createdAt: number;
  updatedAt: number;
};

export type BillWithItems = Bill & { items: BillItem[] };

export type Payment = {
  id: string;
  customerId: string;
  amount: Paise;
  direction: PaymentDirection;
  /** 'YYYY-MM-DD'. */
  paidOn: string;
  note: string | null;
  /**
   * The bill this was taken against, or null for money paid against the account
   * generally. Never used to work out a balance — see paymentRepo.
   */
  billId: string | null;
  createdAt: number;
};

/** A customer plus the numbers the History and Ledger screens actually show. */
export type CustomerBalance = {
  customer: Customer;
  billed: Paise;
  received: Paise;
  /** billed − received. Positive means the customer owes the shop. */
  due: Paise;
  billCount: number;
  /** 'YYYY-MM-DD' of the most recent bill, or null if they have none. */
  lastBillDate: string | null;
};
