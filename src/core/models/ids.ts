// src/core/models/ids.ts

/**
 * Stable row ids.
 *
 * Bills used to be identified by their `timestamp`, which meant two bills saved
 * in the same millisecond shared an identity and a delete could match the wrong
 * one. These ids are generated once, at insert, and never change — a customer
 * can be renamed without every bill needing to be rewritten.
 *
 * Not a cryptographic UUID: `Math.random` is fine here because ids only have to
 * be unique within one shop's tablet, never guessed and never merged with
 * another device's data.
 */
export function newId(): string {
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 6);
  return `${time}-${rand}${rand2}`;
}
