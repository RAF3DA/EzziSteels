// src/design/components/ProgressBar.tsx
//
// A bar that fills to a percentage, once, when the figure arrives or changes.
//
// ⚠️ It fills with scaleX, NOT with an animated width. A width animation is a
// layout pass per frame on the JS thread; scaleX is a transform, so it runs on
// the native driver and stays smooth while that thread is busy. `transformOrigin`
// is what makes it grow from the left edge rather than out of its own middle.
//
// The rounded cap is on the TRACK, not the fill: a fill that is itself a pill
// looks detached at low percentages, as though it were floating in the track.

import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { palette } from '../tokens/colors';
import { radius } from '../tokens/spacing';
import { duration, easing, useReduceMotion } from '../motion';

export type ProgressBarProps = {
  /** 0–100. Clamped, so a month that beat its target does not overflow the track. */
  percent: number;
  color?: string;
  height?: number;
  /** Announced to a screen reader, which cannot see the bar at all. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function ProgressBar({
  percent,
  color = palette.accent,
  height = 10,
  accessibilityLabel,
  style,
}: ProgressBarProps) {
  const reduceMotion = useReduceMotion();
  const clamped = Math.max(0, Math.min(100, percent)) / 100;
  const fill = useRef(new Animated.Value(reduceMotion ? clamped : 0)).current;

  useEffect(() => {
    if (reduceMotion) {
      fill.setValue(clamped);
      return;
    }

    const animation = Animated.timing(fill, {
      toValue: clamped,
      duration: duration.slow,
      easing: easing.enter,
      useNativeDriver: true,
    });

    animation.start();
    return () => animation.stop();
  }, [fill, clamped, reduceMotion]);

  return (
    <View
      style={[styles.track, { height }, style]}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}>
      <Animated.View
        style={[
          styles.fill,
          { backgroundColor: color, transformOrigin: 'left', transform: [{ scaleX: fill }] },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    borderRadius: radius.pill,
    backgroundColor: palette.surfaceSunken,
    overflow: 'hidden',
  },
  fill: { height: '100%', width: '100%' },
});
