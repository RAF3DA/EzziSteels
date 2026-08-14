// src/features/more/MoreMenu.tsx
//
// The two floating options behind the More button.
//
// There is no More SCREEN. Vehicle and Settings are ordinary tabs that simply
// are not drawn in the bar — More is a button that floats this menu over
// whatever you were already looking at, and picking one switches tab. So the
// content behind never goes blank, the tab bar never disappears, and nothing
// ever needs a back button to escape.
//
// ⚠️ NO DIM, DELIBERATELY. This is quick secondary navigation, not a modal. The
// sales figures, the chart and the customer you were reading all stay legible
// while you decide — dimming them would make a two-item switcher feel like a
// decision that costs something.
//
// It lives above the navigator rather than inside a screen, because a screen is
// clipped to the area above the tab bar and these pills are positioned against
// the bar itself.

import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { moreMenu, useMoreMenu } from './moreMenu';
import { glass } from '../../design';

export type MoreDestination = 'Vehicle' | 'Settings';

/** Bottom to top, so Vehicle sits nearest the button that opened it. */
export const MORE_ITEMS: ReadonlyArray<{
  route: MoreDestination;
  label: string;
  icon: string;
}> = [
  { route: 'Vehicle', label: 'Vehicle', icon: 'truck-outline' },
  { route: 'Settings', label: 'Settings', icon: 'cog-outline' },
];

export function MoreMenu({ onSelect }: { onSelect: (route: MoreDestination) => void }) {
  const { open, barHeight } = useMoreMenu();
  if (!open) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/*
        Fully transparent, not a scrim. It exists only so a tap anywhere else
        dismisses — what is behind stays completely visible.
      */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={moreMenu.close}
        accessibilityRole="button"
        accessibilityLabel="Close menu"
      />

      {/*
        column-reverse so the array order (Vehicle, Settings) stacks Vehicle at
        the BOTTOM, nearest the button, and staggers outward from it.
      */}
      <View style={[styles.menu, { bottom: barHeight + 12 }]} pointerEvents="box-none">
        {MORE_ITEMS.map((item, index) => (
          <OptionPill
            key={item.route}
            icon={item.icon}
            label={item.label}
            delay={50 + index * 50}
            onPress={() => {
              moreMenu.close();
              onSelect(item.route);
            }}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * They rise from the More button that opened them, bottom one first, ~50ms
 * apart. Appearing on the next frame instead reads as a redraw glitch — the eye
 * never sees where they came from, so they feel pasted on rather than summoned.
 * The movement is 8dp and the scale 0.96→1: enough to see, not enough to notice.
 */
function OptionPill({
  icon,
  label,
  delay,
  onPress,
}: {
  icon: string;
  label: string;
  delay: number;
  onPress: () => void;
}) {
  const enter = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(enter, {
      toValue: 1,
      duration: 200,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [enter, delay]);

  const animatePress = (to: number) =>
    Animated.timing(press, {
      toValue: to,
      duration: 90,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();

  const enterScale = enter.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });
  const pressScale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.98] });
  const translateY = enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });

  return (
    <Animated.View
      style={{
        opacity: enter,
        transform: [{ translateY }, { scale: enterScale }, { scale: pressScale }],
      }}>
      <Pressable
        onPress={onPress}
        onPressIn={() => animatePress(1)}
        onPressOut={() => animatePress(0)}
        accessibilityRole="button"
        accessibilityLabel={label}
        // No android_ripple: it would draw square outside the pill's radius, and
        // the drawable would own the native background so the pressed colour
        // below could never repaint. See the note in Button.tsx.
        style={({ pressed }) => [styles.pill, pressed && styles.pillPressed]}>
        {/* Light along the top edge, as a child rather than a border: a border
            is clipped by the pill's radius and stops short of the ends. */}
        <View style={styles.pillHighlight} pointerEvents="none" />
        <Icon name={icon} size={20} color={PILL_INK} />
        <Text style={styles.pillLabel}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

const PILL_INK = '#171717';

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    right: 16,
    flexDirection: 'column-reverse',
    alignItems: 'flex-end',
    gap: 8,
  },
  pill: {
    minWidth: 160,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    borderRadius: 25,
    // Frosted rather than solid white: these float over live figures, and being
    // able to half-see what is behind is what makes them read as glass instead
    // of as two buttons pasted on top.
    backgroundColor: glass.fill,
    borderWidth: 1,
    borderColor: glass.edge,
    // Subtle elevation, not drama. Heavy enough to lift off the page, light
    // enough that the page is still the thing you are looking at.
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
  },
  pillPressed: { backgroundColor: glass.pressed },
  pillHighlight: {
    position: 'absolute',
    top: 0,
    // Stops where the pill's curve begins, rather than crossing the empty corner.
    left: 24,
    right: 24,
    height: 1,
    backgroundColor: glass.highlight,
  },
  pillLabel: { fontSize: 14, fontWeight: '500', color: PILL_INK },
});
