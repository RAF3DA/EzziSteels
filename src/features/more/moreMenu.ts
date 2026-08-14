// src/features/more/moreMenu.ts
//
// The state behind the More button, shared between three things that cannot see
// each other: the button (drawn by the tab bar), the floating menu (drawn above
// the navigator), and the screens.
//
// The tab bar is rendered by the navigator as a SIBLING of every screen, and the
// menu sits above the navigator entirely, so no context provider placed inside a
// screen can reach them all — and hanging one above NavigationContainer to carry
// two numbers is more plumbing than the fact deserves.
//
// `barHeight` is measured rather than assumed. The menu has to float a fixed
// 12dp above the navigation bar, and that bar's height depends on the safe-area
// inset, which differs per device.

import { useSyncExternalStore } from 'react';

type MoreMenuState = {
  open: boolean;
  barHeight: number;
};

let state: MoreMenuState = { open: false, barHeight: 0 };
const listeners = new Set<() => void>();

function set(next: Partial<MoreMenuState>) {
  const merged = { ...state, ...next };
  if (merged.open === state.open && merged.barHeight === state.barHeight) return;
  state = merged;
  listeners.forEach(listener => listener());
}

export const moreMenu = {
  get: () => state,
  open: () => set({ open: true }),
  close: () => set({ open: false }),
  toggle: () => set({ open: !state.open }),
  setBarHeight: (barHeight: number) => set({ barHeight }),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

/** Re-renders the caller whenever the More menu opens, closes, or the bar resizes. */
export function useMoreMenu(): MoreMenuState {
  return useSyncExternalStore(moreMenu.subscribe, moreMenu.get, moreMenu.get);
}
