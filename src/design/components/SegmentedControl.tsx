// src/design/components/SegmentedControl.tsx

import React, { useEffect, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, spacing, touch } from '../tokens/spacing';
import { duration, easing, useReduceMotion } from '../motion';
import { AppText } from './AppText';

export type Segment<T extends string> = {
  value: T;
  label: string;
  icon?: string;
};

export type SegmentedControlProps<T extends string> = {
  segments: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
};

/** The track's inner padding and the gap between segments, in dp. */
const INSET = spacing.xs;

/**
 * Replaces the old billing-mode switch, which changed the whole app's accent
 * colour (#FF6B35 cement / #4ECDC4 hardware / #6C5CE7 TMT) and left the user to
 * infer the mode from the shade of the buttons. The mode is now written down.
 *
 * ⚠️ The selected pill is ONE view that slides, not a background that moves from
 * segment to segment. Sliding is what makes the control read as a switch with a
 * position rather than as a row of buttons that light up: the eye follows the
 * pill and knows where it came from, which is the whole point of a segmented
 * control over three separate chips.
 *
 * It needs a measured width because the travel is in dp, not a percentage —
 * translateX takes no percentages, and using one would put this on the layout
 * thread instead of the native driver.
 */
export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const reduceMotion = useReduceMotion();
  const [trackWidth, setTrackWidth] = useState(0);

  const index = Math.max(
    0,
    segments.findIndex(segment => segment.value === value),
  );

  // Every segment is flex: 1, so they are all the same width.
  const segmentWidth =
    trackWidth === 0
      ? 0
      : (trackWidth - INSET * 2 - INSET * (segments.length - 1)) / segments.length;

  const offset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const target = index * (segmentWidth + INSET);

    // Before the first measurement, and under "remove animations", jump. Sliding
    // in from 0 on mount would look like the control answering a tap nobody made.
    if (segmentWidth === 0 || reduceMotion) {
      offset.setValue(target);
      return;
    }

    const animation = Animated.timing(offset, {
      toValue: target,
      duration: duration.quick,
      easing: easing.enter,
      useNativeDriver: true,
    });

    animation.start();
    return () => animation.stop();
  }, [offset, index, segmentWidth, reduceMotion]);

  const onLayout = (event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width);

  return (
    <View
      style={styles.track}
      onLayout={onLayout}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}>
      {segmentWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            { width: segmentWidth, transform: [{ translateX: offset }] },
          ]}
        />
      ) : null}

      {segments.map(segment => {
        const selected = segment.value === value;
        return (
          <Pressable
            key={segment.value}
            onPress={() => onChange(segment.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={segment.label}
            style={({ pressed }) => [
              styles.segment,
              // Only until the track has been measured: without it the selected
              // segment would have no fill at all on the very first frame.
              selected && segmentWidth === 0 && styles.segmentSelected,
              pressed && !selected && styles.segmentPressed,
            ]}>
            {segment.icon ? (
              <Icon
                name={segment.icon}
                size={18}
                color={selected ? palette.textInverse : palette.textSecondary}
              />
            ) : null}
            <AppText variant="label" tone={selected ? 'inverse' : 'secondary'} numberOfLines={1}>
              {segment.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: palette.surfaceSunken,
    borderRadius: radius.pill,
    padding: INSET,
    gap: INSET,
  },
  /** The sliding pill. Behind the labels, which keep their own colours. */
  thumb: {
    position: 'absolute',
    left: INSET,
    top: INSET,
    bottom: INSET,
    borderRadius: radius.pill,
    backgroundColor: palette.primary,
  },
  segment: {
    flex: 1,
    minHeight: touch.compact,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
  },
  /** Selected reads as a solid pill on a light track, per the reference. */
  segmentSelected: { backgroundColor: palette.primary },
  segmentPressed: { backgroundColor: palette.primarySoft },
});
