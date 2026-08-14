// src/core/repositories/settingsRepo.ts
//
// The rates the shop charges, and the vehicle tracker's mode.
//
// These used to be `const EMI = 17100` and `const DRIVER_RATE_PER_TRIP = 50` in
// vehicle.tsx and a literal `20` twice inside home.tsx's JSX — changing any of
// them meant finding the literal and shipping a new APK. They are rows now, so
// Settings can edit them, and `pricing.ts` already takes rates as a parameter.

import type { DB } from '@op-engineering/op-sqlite';

import { getDb } from '../db/db';
import { DEFAULT_RATES, type Rates } from '../config/rates';
import { paise, type Paise } from '../models/money';
import { int, str, type Row } from './mappers';

// `vehicle.live` and `vehicle.goLiveMonth` rows may still exist from migration
// 003. They are vestigial — the vehicle tracker no longer has a demo mode — and
// are left in place rather than deleted, since removing settings rows is not
// worth a migration.
const KEYS = {
  labourPerBhari: 'rate.labourPerBhari',
  vehicleEmiPerMonth: 'rate.vehicleEmiPerMonth',
  driverPerTrip: 'rate.driverPerTrip',
} as const;

async function readAll(db: DB): Promise<Map<string, string>> {
  const result = await db.execute('SELECT key, value FROM settings');
  return new Map(result.rows.map(raw => [str((raw as Row).key), str((raw as Row).value)]));
}

async function write(db: DB, key: string, value: string): Promise<void> {
  await db.execute(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value, Date.now()],
  );
}

function toPaise(raw: string | undefined, fallback: Paise): Paise {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? paise(Math.round(n)) : fallback;
}

/** The current rates, falling back to the defaults for anything never edited. */
export async function getRates(db: DB = getDb()): Promise<Rates> {
  const values = await readAll(db);
  return {
    labourPerBhari: toPaise(values.get(KEYS.labourPerBhari), DEFAULT_RATES.labourPerBhari),
    vehicleEmiPerMonth: toPaise(values.get(KEYS.vehicleEmiPerMonth), DEFAULT_RATES.vehicleEmiPerMonth),
    driverPerTrip: toPaise(values.get(KEYS.driverPerTrip), DEFAULT_RATES.driverPerTrip),
  };
}

export async function saveRates(rates: Rates, db: DB = getDb()): Promise<void> {
  await write(db, KEYS.labourPerBhari, String(rates.labourPerBhari));
  await write(db, KEYS.vehicleEmiPerMonth, String(rates.vehicleEmiPerMonth));
  await write(db, KEYS.driverPerTrip, String(rates.driverPerTrip));
}

/** Raw access, for settings the app grows later. */
export async function getSetting(key: string, db: DB = getDb()): Promise<string | null> {
  const result = await db.execute('SELECT value FROM settings WHERE key = ? LIMIT 1', [key]);
  const row = result.rows[0] as Row | undefined;
  return row ? str(row.value) : null;
}

export async function setSetting(key: string, value: string, db: DB = getDb()): Promise<void> {
  await write(db, key, value);
}

/** Number of settings rows — used by the import to decide whether it has run. */
export async function countSettings(db: DB = getDb()): Promise<number> {
  const result = await db.execute('SELECT COUNT(*) AS n FROM settings');
  const row = result.rows[0] as Row | undefined;
  return row ? int(row.n) : 0;
}
