// src/design/motion.ts
//
// The app's motion, in one place — the same idea as the colour and spacing
// tokens. A screen should say what happened ("this row just arrived"), not pick
// a duration and an easing curve of its own.
//
// Three rules the whole app follows:
//
//  1. ⚠️ EVERY ANIMATION IS ONE-SHOT. Nothing here loops, pulses forever, or
//     spins while you wait. This tablet sits on a counter all day with a
//     shopkeeper billing on it fifty times a day — a thing that keeps moving in
//     the corner of the eye becomes an irritation by the second week, and it
//     also keeps a native animation driver awake for no reason.
//  2. Transform and opacity only, so everything runs on the native driver.
//     Animating a height or a colour hands the work back to the JS thread, which
//     on this app is also the thread running SQL. The one exception is CountUp,
//     which is text and cannot be anything else — see the note there.
//  3. Motion has to mean something. It either shows where a thing came FROM
//     (a row sliding up from the list it belongs to), or points at what CHANGED
//     (a total ticking up after an item is added). Decoration that says neither
//     is removed, however nice it looks.
//
// Everything respects the OS "remove animations" setting via useReduceMotion().

import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing } from 'react-native';

/**
 * Durations, in ms.
 *
 * The upper bound is deliberate: nothing that stands between the shop and a
 * figure they asked for is allowed past ~400ms. `deliberate` is only for the
 * launch screen, which is covering real work anyway.
 */
export const duration = {
  /** A press responding under the finger. Any slower and it feels laggy. */
  press: 90,
  /** An icon swapping, a chip filling. */
  quick: 160,
  /** The default: something arriving or leaving. */
  base: 240,
  /** A figure counting up, a sheet rising. */
  slow: 380,
  /** The launch screen only. */
  deliberate: 620,
} as const;

export const easing = {
  /** Arriving: fast at first, settling in. The workhorse. */
  enter: Easing.out(Easing.cubic),
  /** Leaving: slow to start, then gone. */
  exit: Easing.in(Easing.cubic),
  /** Arriving with a slight overshoot. For things with weight. */
  overshoot: Easing.out(Easing.back(1.5)),
  /** Landing. Use sparingly — it is loud. */
  drop: Easing.bounce,
  /** Neither arriving nor leaving: a value moving from one number to another. */
  move: Easing.inOut(Easing.cubic),
} as const;

/**
 * The gap between one list row's entrance and the next.
 *
 * Small on purpose. At 45ms a screenful reads as one wave; at 100ms the shop is
 * watching rows arrive one at a time, which is the difference between a list
 * that feels quick and a list that feels slow.
 */
export const STAGGER = 45;

/**
 * Rows past this index arrive with no extra delay.
 *
 * Without a cap, row 30 of a 100-bill list would wait 1.4 seconds — and it is
 * off-screen anyway, so the delay buys nothing and costs a visible pop when the
 * shop scrolls to it.
 */
export const MAX_STAGGER_INDEX = 8;

/** The delay for row `index` of a list, capped. */
export function staggerDelay(index: number, step: number = STAGGER): number {
  return Math.min(index, MAX_STAGGER_INDEX) * step;
}

/**
 * The OS "remove animations" setting.
 *
 * Honoured everywhere rather than only where it is convenient: someone who turns
 * this on is usually doing so because motion makes them ill, and a single screen
 * that ignores it is enough to ruin the app for them. Components read this and
 * jump to the finished state — they never simply skip rendering.
 */
export function useReduceMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (alive) setReduced(value);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  return reduced;
}
