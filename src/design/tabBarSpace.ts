// src/design/tabBarSpace.ts
//
// How much room the floating navigation bar needs at the bottom of a screen.
//
// The bar is absolutely positioned so screen content passes UNDER its glass —
// that is the whole reason the glass is worth having. But out of the flex column
// it no longer reserves any space, so every screen has to leave its own, or the
// last row of a list sits permanently behind the bar.
//
// Two facts are needed and they come from different places:
//
//   · HOW TALL — measured by the bar itself, since it depends on the safe-area
//     inset. Kept in a module store because the bar is the navigator's child and
//     the screens are its siblings.
//   · WHETHER THERE IS ONE AT ALL — `BottomTabBarHeightContext` is defined only
//     inside a tab navigator. Ledger is a stack screen pushed OVER the tabs, so
//     it must not leave a 100dp gap above its footer for a bar that is not there.

import { useContext, useSyncExternalStore } from 'react';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';

let height = 0;
const listeners = new Set<() => void>();

/** Called by AppTabBar as it measures itself. */
export function setTabBarHeight(next: number) {
  if (Math.abs(next - height) < 1) return;
  height = next;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getHeight = () => height;

/** Bottom padding a screen needs to clear the floating bar. 0 outside the tabs. */
export function useTabBarSpace(): number {
  const insideTabs = useContext(BottomTabBarHeightContext) !== undefined;
  const measured = useSyncExternalStore(subscribe, getHeight, getHeight);
  return insideTabs ? measured : 0;
}
