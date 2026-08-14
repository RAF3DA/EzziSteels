// src/features/billing/billingAction.ts
//
// The Billing screen lends its Save action to the raised button in the tab bar.
//
// On every other tab that button means "start a new bill". On the billing screen
// you are already there, so + means nothing — it is the one place the app's most
// prominent control does nothing at all. While that screen is open it becomes
// Save instead, which is the action the screen exists to perform.
//
// The bar cannot reach into a screen to find the handler (it is the navigator's
// child, the screen is its sibling), so the screen publishes one here while it is
// focused and withdraws it when it leaves. Nothing registered → the button is a
// plain + again, which is what every other tab sees.

import { useSyncExternalStore } from 'react';

export type BillingAction = {
  label: string;
  icon: string;
  busy: boolean;
  onPress: () => void;
};

let action: BillingAction | null = null;
const listeners = new Set<() => void>();

export function setBillingAction(next: BillingAction | null) {
  action = next;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const get = () => action;

/** The action the raised tab-bar button should perform, or null for a plain +. */
export function useBillingAction(): BillingAction | null {
  return useSyncExternalStore(subscribe, get, get);
}
