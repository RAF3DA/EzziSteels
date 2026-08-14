// src/features/launch/prefetch.ts
//
// Loads the first screens' data WHILE the launch screen is playing, so the app
// opens on figures rather than on spinners.
//
// The launch screen was already covering real work — opening the database,
// running migrations, and on a first launch after upgrading, the whole
// AsyncStorage import. But the moment it left, every tab still started from
// nothing: Dashboard, Bills and Customers each ran their queries on first focus
// and showed a spinner while they did. The animation and the loading were
// happening one after the other instead of at the same time.
//
// So the queries run here, behind the animation, and each screen takes the
// result on its first load instead of asking again.
//
// ⚠️ A warm value is consumed ONCE and only for a first paint. `take()` deletes
// as it reads, so every later focus, pull-to-refresh, or reload after a save
// goes to the database as normal. A cache that answered twice would show a
// customer their balance from before the payment they just made.
//
// Nothing else can write to the database while this runs — the app is on the
// splash and no screen is mounted — so what is loaded here is what a screen
// would have loaded a moment later.

import type { CustomerBalance } from '../../core/models/types';
import { listBills, type BillWithCustomer } from '../../core/repositories/billRepo';
import { listCustomerBalances } from '../../core/repositories/customerRepo';
import { DEFAULT_RANGE, loadReportData, type ReportData } from '../reports/reportData';

/**
 * What each screen opens on. Only the DEFAULT view of each is worth warming —
 * a different range or a search term is a deliberate act, and by then the app is
 * running and a query costs ~10ms.
 */
export type WarmData = {
  reports: ReportData;
  bills: BillWithCustomer[];
  customers: CustomerBalance[];
};

const cache = new Map<keyof WarmData, unknown>();

/** Take a prefetched value if one is waiting, consuming it. */
export function takeWarm<K extends keyof WarmData>(key: K): WarmData[K] | undefined {
  const value = cache.get(key) as WarmData[K] | undefined;
  cache.delete(key);
  return value;
}

/** Throw away anything not taken. Used if startup fails partway. */
export function clearWarm() {
  cache.clear();
}

/**
 * Run the three screens' opening queries.
 *
 * Never rejects: a prefetch that fails must not hold the launch screen up or
 * stop the app starting. A missing warm value simply means that screen loads the
 * way it always did.
 */
export async function prefetch(): Promise<void> {
  await Promise.all([
    warm('reports', () => loadReportData(DEFAULT_RANGE)),
    // The same arguments BillsView opens with: active bills, no search.
    warm('bills', () => listBills({ includeArchived: false, search: '' })),
    warm('customers', () => listCustomerBalances()),
  ]);
}

async function warm<K extends keyof WarmData>(key: K, load: () => Promise<WarmData[K]>) {
  try {
    cache.set(key, await load());
  } catch (err) {
    console.warn(`[prefetch] ${key} failed:`, err);
  }
}
