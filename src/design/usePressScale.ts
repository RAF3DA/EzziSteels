// src/design/usePressScale.ts
//
// The squash under a finger. Every button in the app has it.
//
// This app already answers a press with sound and vibration (core/services/
// feedback.ts), but both of those can be switched off in Settings, and the shop
// works in a room with a lot of noise in it. Scale is the one channel that
// always arrives, costs nothing, and needs no explanation.
//
// Deliberately small. At 0.97 it reads as the button taking the press; at 0.90
// it reads as the layout jumping.

import { useCallback, useRef } from 'react';
import { Animated } from 'react-native';

import { duration, easing, useReduceMotion } from './motion';

export type PressScale = {
  scale: Animated.Value;
  onPressIn: () => void;
  onPressOut: () => void;
};

export function usePressScale(depth: number = 0.97): PressScale {
  const reduceMotion = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;

  const run = useCallback(
    (toValue: number, ms: number, curve: (t: number) => number) => {
      if (reduceMotion) return;
      Animated.timing(scale, {
        toValue,
        duration: ms,
        easing: curve,
        useNativeDriver: true,
      }).start();
    },
    [scale, reduceMotion],
  );

  return {
    scale,
    // Down fast, so the button is already moving while the finger is landing.
    onPressIn: useCallback(() => run(depth, duration.press, easing.enter), [run, depth]),
    // Back up with an overshoot: that tiny rebound is what separates a physical
    // button from a rectangle changing size.
    onPressOut: useCallback(() => run(1, duration.base, easing.overshoot), [run]),
  };
}
