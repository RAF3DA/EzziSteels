// src/design/components/Appear.tsx
//
// A one-shot entrance for anything: it fades in and moves a few dp into place,
// once, on mount.
//
// This exists so no screen ever writes `new Animated.Value(0)` again. There were
// four hand-rolled entrances in the app before it, with four different durations
// and three different easings, and they were visibly not the same movement.
//
// ⚠️ Opacity and transform only, both on the native driver — a list of these can
// animate while the JS thread is busy running the query that produced the list.

import React, { useEffect, useRef } from 'react';
import { Animated, type StyleProp, type ViewStyle } from 'react-native';

import { duration as durations, easing, useReduceMotion } from '../motion';

export type AppearFrom = 'below' | 'above' | 'scale' | 'fade';

export type AppearProps = {
  children: React.ReactNode;
  /** Where it comes from. 'below' for list rows, 'scale' for a figure. */
  from?: AppearFrom;
  /** ms to wait before starting. Use staggerDelay(index) for a list. */
  delay?: number;
  duration?: number;
  /** How far it travels, in dp. Small is the point. */
  distance?: number;
  /**
   * Set false to render the finished state with no movement.
   *
   * For long lists: only the first screenful is worth animating. A row that
   * animates when it is recycled into view mid-scroll arrives blank and fades in
   * BEHIND the finger, which reads as the list failing to keep up.
   */
  enabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Appear({
  children,
  from = 'below',
  delay = 0,
  duration = durations.base,
  distance = 10,
  enabled = true,
  style,
}: AppearProps) {
  const reduceMotion = useReduceMotion() || !enabled;
  // Starts finished when motion is reduced, so the content is simply THERE —
  // never invisible, which is what a naive early return would risk.
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }

    const animation = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: from === 'scale' ? easing.overshoot : easing.enter,
      useNativeDriver: true,
    });

    animation.start();
    // Stopping on unmount matters for lists: a fast scroll can unmount a row
    // mid-entrance, and a running animation on a detached view is a leak.
    return () => animation.stop();
  }, [progress, reduceMotion, delay, duration, from]);

  const transform =
    from === 'fade'
      ? []
      : from === 'scale'
        ? [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }]
        : [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [from === 'below' ? distance : -distance, 0],
              }),
            },
          ];

  return (
    <Animated.View style={[style, { opacity: progress, transform }]}>{children}</Animated.View>
  );
}
