// src/core/services/deliveryLocations.ts
//
// The list of places the Billing screen offers.
//
// ⚠️ NO REPOSITORY IMPORT IN THIS FILE, on purpose — the same reason
// `settlementRule.ts`, `migrations/parseLegacy.ts` and `features/reports/periods.ts`
// have none. Importing a repository drags in op-sqlite's native module and the
// rule stops being unit testable.
//
// Two sources, and they are not equals:
//
//   1. DELIVERY_LOCATIONS — the shop's own curated list, one spelling per place.
//      This is the reason the field stopped being free text: "Mhow", "mhow" and
//      "MHOW" were three destinations on the Vehicle screen for three trips to
//      one village.
//   2. Places already written on a bill. Without these, a village the shop has
//      started covering must be retyped in full on every bill until someone
//      ships a new APK — which is exactly what the shop asked to stop doing.
//
// The curated spelling WINS on a collision. That is what stops (2) quietly
// undoing (1): typing "mhow" on one bill must not add a second "mhow" beside
// the list's "Mhow", or the whole dedup argument is lost the first time someone
// is in a hurry.

/**
 * Merge the curated list with the places already used, one entry per place.
 *
 * Case- and whitespace-insensitive on comparison, but the SPELLING kept is the
 * curated one where there is one, and otherwise the first used spelling seen.
 * Sorted alphabetically, case-insensitively, so two dozen entries read as one
 * list rather than as a curated block with strays appended.
 */
export function mergeLocations(
  curated: readonly string[],
  used: readonly string[],
): string[] {
  const byKey = new Map<string, string>();

  // Curated first, so a used spelling can never displace it.
  for (const place of curated) {
    const name = place.trim();
    if (name === '') continue;
    byKey.set(name.toLowerCase(), name);
  }

  for (const place of used) {
    const name = place.trim();
    if (name === '') continue;
    const key = name.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, name);
  }

  return [...byKey.values()].sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase()),
  );
}

/**
 * The places to offer for what has been typed so far.
 *
 * A CONTAINS match, unlike customer names — the list is a couple of dozen
 * entries, so there is nothing to bury, and typing "mhow" should reach "Naya
 * Mhow". Customer names stay a PREFIX match, where "v" matching every name with
 * a v anywhere would drown the intended one.
 *
 * Returns nothing for an empty query: offering every village the moment the
 * field is focused put a slab of names between Freight and the bill total on
 * every bill, including the counter sales that have no delivery at all.
 *
 * An exact hit is dropped — it is already in the box, so the row would do
 * nothing but take up space.
 */
export function matchLocations(
  places: readonly string[],
  query: string,
  limit: number,
): string[] {
  const typed = query.trim().toLowerCase();
  if (typed === '') return [];

  return places
    .filter(place => {
      const name = place.toLowerCase();
      return name.includes(typed) && name !== typed;
    })
    .slice(0, limit);
}
