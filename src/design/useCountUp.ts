// src/design/useCountUp.ts
//
// Counts a figure up to its value instead of swapping to it — from zero when it
// first appears, and from the old figure whenever it changes.
//
// Why it earns its place on a billing app: the shop's eye is on ONE number on
// most of these screens, and when that number changes there is otherwise no way
// to tell whether it moved. A total that ticks from ₹51,054 to ₹71,054 says "up,
// and by a lot" before anybody has read a digit. A total that simply appears
// says nothing.
//
// ⚠️ THIS IS THE ONE ANIMATION THAT CANNOT USE THE NATIVE DRIVER. It changes
// TEXT, not a transform, so every frame is a React render. Three things keep
// that cheap, and all three matter:
//
//   · It rounds to whole rupees while in flight, so state only changes when a
//     visible digit does — at most ~60 renders of a single <Text>, usually far
//     fewer.
//   · It is opt-in (`animate` on MoneyText) and used ONLY on hero figures — the
//     Dashboard tiles, a customer's balance. Never on a list row: 100 rows each
//     re-rendering 40 times is exactly the jank this app avoids.
//   · It never runs on a value the shop is actively typing into. A figure that
//     recalculates on every keystroke uses a pulse instead (see usePulse),
//     because chasing a moving target reads as lag, not as motion.

import { useLayoutEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';

import { duration as durations, easing, useReduceMotion } from './motion';

/** One rupee, in paise. The smallest change worth a re-render. */
const RUPEE = 100;

export function useCountUp(target: number, ms: number = durations.slow): number {
  const reduceMotion = useReduceMotion();
  const driver = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);

  // The figure being counted FROM: zero on first appearance, the previous value
  // after that. A ref rather than state, so starting an animation is not itself
  // a render.
  const previous = useRef(0);

  // Layout effect, not effect: under "remove animations" this must land on the
  // final figure BEFORE the frame is drawn, or the shop sees ₹0 flash first.
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = target;

    if (reduceMotion || from === target) {
      setShown(target);
      driver.setValue(target);
      return;
    }

    driver.setValue(from);

    // Round to the rupee: the shop is reading ₹71,054, not ₹71,053.87, and a
    // render that does not change a visible digit is a wasted render.
    const id = driver.addListener(({ value }) => {
      setShown(Math.round(value / RUPEE) * RUPEE);
    });

    const animation = Animated.timing(driver, {
      toValue: target,
      duration: ms,
      easing: easing.move,
      useNativeDriver: false,
    });

    animation.start(({ finished }) => {
      // Land exactly on the target. Interpolation can stop a paise or two short,
      // and a balance that settles on the wrong number is worse than no
      // animation at all.
      if (finished) setShown(target);
    });

    return () => {
      animation.stop();
      driver.removeListener(id);
      // Whatever happens, the correct figure is what stays on screen.
      setShown(target);
    };
  }, [target, ms, driver, reduceMotion]);

  return shown;
}
