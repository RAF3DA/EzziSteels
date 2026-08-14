// src/core/config/rates.ts
//
// Every rate the shop charges, in one place.
//
// These were hardcoded inside JSX: ₹20/bhari appeared twice as the literal `20`
// in home.tsx's labour lines, ₹17,100 as `const EMI` in vehicle.tsx, ₹50/trip as
// `DRIVER_RATE_PER_TRIP`. Changing any of them meant finding the literal and
// shipping a new APK. They are values now so Settings can edit them (step 9) and
// so the pricing tests can pin them.

import { fromRupees, type Paise } from '../models/money';

export type Rates = {
  /** Charged per bhari for loading, and again for unloading when it applies. */
  labourPerBhari: Paise;
  /** The truck's monthly instalment. */
  vehicleEmiPerMonth: Paise;
  /** Paid to the driver for each delivery trip. */
  driverPerTrip: Paise;
};

export const DEFAULT_RATES: Rates = {
  labourPerBhari: fromRupees(20),
  vehicleEmiPerMonth: fromRupees(17100),
  driverPerTrip: fromRupees(50),
};

/**
 * TMT bar sizes. Only these attract labour — a bag of cement or a coil of binding
 * wire is not a "bhari", so the old screen filtered on exactly this list before
 * charging for loading.
 */
export const TMT_TYPES = ['6 mm', '8 mm', '10 mm', '12 mm', '16 mm', '20 mm', '25 mm'] as const;

export const CEMENT_TYPES = [
  'Wonder',
  'MyCem',
  'JK Super',
  'Ambuja',
  'Uttam',
  'Pioneer',
  'Shree',
  'UltraTech',
  'DuraGuard',
  'MPBirla',
] as const;

export const HARDWARE_TYPES = ['B/W', 'Keel', 'Tape', 'Block', 'WaterProof'] as const;

/** Letterheads the invoice can print under. */
export const BILL_HEADERS = ['Moira TMT', 'Z&H Steels', 'Quotations'] as const;

/** Whether an item type attracts loading/unloading labour. */
export function attractsLabour(type: string): boolean {
  return (TMT_TYPES as readonly string[]).includes(type);
}

export function typesForMode(mode: 'tmt' | 'cement' | 'hardware'): readonly string[] {
  switch (mode) {
    case 'cement':
      return CEMENT_TYPES;
    case 'hardware':
      return HARDWARE_TYPES;
    default:
      return TMT_TYPES;
  }
}

/** The type a fresh line starts on, per mode — matches what the old screen reset to. */
export function defaultTypeForMode(mode: 'tmt' | 'cement' | 'hardware'): string {
  return typesForMode(mode)[0];
}
