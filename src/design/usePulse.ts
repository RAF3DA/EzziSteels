// src/design/usePulse.ts
//
// A single bump when a value changes. The alternative to counting up, for
// figures that move WHILE THE SHOP IS TYPING.
//
// The billing screen's grand total recalculates on every keystroke of a weight
// or a rate. Counting up to a target that moves again 200ms later reads as lag —
// the number is always behind the finger. A bump says the same thing ("this just
// changed") in 260ms, cannot fall behind, and is native-driven so it costs the
// JS thread nothing while that thread is busy recalculating.
//
// Never on first mount: the figure appearing IS the event. Bumping it as well
// would say something changed when nothing did.

import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

import { duration, easing, useReduceMotion } from './motion';

/** How far it swells. Any more and a large figure visibly reflows its row. */
const PEAK = 1.05;

export function usePulse(value: number | string): Animated.Value {
  const reduceMotion = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduceMotion) return;

    const animation = Animated.sequence([
      Animated.timing(scale, {
        toValue: PEAK,
        duration: duration.press,
        easing: easing.enter,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: duration.quick,
        easing: easing.move,
        useNativeDriver: true,
      }),
    ]);

    animation.start();
    return () => {
      animation.stop();
      // Never leave a figure stranded mid-swell if it changes again first.
      scale.setValue(1);
    };
  }, [value, scale, reduceMotion]);

  return scale;
}
