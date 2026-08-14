// src/design/components/TabBar.tsx
//
// The bottom navigation, with the primary action raised out of it.
//
// The default React Navigation bar puts five equal items in a flat strip, which
// makes "write a bill" — the thing this app is for, and the thing the shop does
// fifty times a day — exactly as prominent as "Settings". Lifting it into a
// circle above the bar says which one matters without a word of explanation.
//
// The raised button is `palette.primary` — the app's indigo. It was ink under
// the old split (ink for things you act on, indigo for things you read), and
// making THIS button indigo is what retired that split: see the note at the top
// of tokens/colors.ts. It stays a token reference, so if the split is ever
// restored this button follows without an edit here.

import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';

import { glass, palette } from '../tokens/colors';
import { radius, spacing, touch } from '../tokens/spacing';
import { duration, easing, useReduceMotion } from '../motion';
import { usePressScale } from '../usePressScale';
import { setTabBarHeight } from '../tabBarSpace';
import { AppText } from './AppText';

const FAB_SIZE = 58;

/** Icon per route, and which one is the raised action. */
export type TabBarConfig = Record<string, { icon: string; label: string; raised?: boolean }>;

/**
 * A button in the bar that is NOT a route.
 *
 * More is the only case: it opens a floating menu over the current screen
 * instead of navigating anywhere, and its three dots become an X while that menu
 * is up — so the same button that opened it is visibly the one that closes it.
 * Passed in rather than baked in, because the design layer has no business
 * knowing a thing called "More" exists.
 */
export type TabBarButton = {
  icon: string;
  /** Shown in place of `icon` while `open`. */
  openIcon: string;
  label: string;
  open: boolean;
  /** Highlighted even when closed — e.g. a screen it leads to is showing. */
  active: boolean;
  onPress: () => void;
};

/**
 * Replaces what the raised button does while its own screen is showing.
 *
 * On the billing screen "+ New bill" means nothing — you are already on it — so
 * the app's most prominent control would otherwise be the one that does the
 * least. The screen lends it Save instead.
 */
export type RaisedOverride = {
  icon: string;
  label: string;
  busy?: boolean;
  onPress: () => void;
};

export type AppTabBarProps = BottomTabBarProps & {
  config: TabBarConfig;
  /** Drawn after the routes. */
  trailing?: TabBarButton;
  /** Applied to the raised item, only when its route is the focused one. */
  raisedOverride?: RaisedOverride;
  /** Measured height of the whole bar, for anything that floats above it. */
  onHeightChange?: (height: number) => void;
};

export function AppTabBar({
  state,
  navigation,
  config,
  trailing,
  raisedOverride,
  onHeightChange,
}: AppTabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}
      // box-none so the transparent gap the FAB overhangs into does not swallow
      // taps meant for the screen behind it.
      pointerEvents="box-none"
      onLayout={event => {
        const measured = event.nativeEvent.layout.height;
        // Screens read this to leave room; the caller uses it to float things
        // directly above the bar.
        setTabBarHeight(measured);
        onHeightChange?.(measured);
      }}>
      <View style={styles.bar}>
        {/* The light along the top edge. A real 1px child rather than a border,
            because a border would be clipped by the bar's own radius at the
            corners and stop short of them. */}
        <View style={styles.highlight} pointerEvents="none" />
        {state.routes.map((route, index) => {
          // Routes missing from the config are real screens that simply are not
          // drawn here — Vehicle and Settings, reached through the More button.
          if (!config[route.name]) return null;

          const meta = config[route.name] ?? { icon: 'circle-outline', label: route.name };
          const focused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          if (meta.raised) {
            // Only while its own screen is showing: from anywhere else the
            // button still has to mean "start a bill".
            const override = focused ? raisedOverride : undefined;

            return (
              <RaisedButton
                key={route.key}
                meta={meta}
                override={override}
                focused={focused}
                onPress={onPress}
              />
            );
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={meta.label}
              style={styles.item}>
              <TabIcon name={meta.icon} focused={focused} />
              <AppText variant="caption" tone={focused ? 'accent' : 'muted'} center>
                {meta.label}
              </AppText>
            </Pressable>
          );
        })}

        {trailing ? (
          <Pressable
            onPress={trailing.onPress}
            accessibilityRole="button"
            accessibilityState={{ expanded: trailing.open }}
            accessibilityLabel={trailing.label}
            style={styles.item}>
            <MorphIcon
              from={trailing.icon}
              to={trailing.openIcon}
              showTo={trailing.open}
              color={
                trailing.open
                  ? palette.accent
                  : trailing.active
                    ? palette.accent
                    : palette.textSecondary
              }
            />
            <AppText
              variant="caption"
              tone={trailing.active ? 'accent' : 'muted'}
              center
              style={trailing.open ? { color: palette.accent } : undefined}>
              {trailing.label}
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The raised action, which squashes under the finger.
 *
 * A 58dp circle sitting above the bar is the app's biggest target and gets
 * pressed hardest, so it is the one control where a press with no reaction feels
 * broken. Scale on the native driver, and it springs back past 1 on release —
 * that overshoot is what makes it feel like a physical button rather than a
 * rectangle changing colour.
 */
function RaisedButton({
  meta,
  override,
  focused,
  onPress,
}: {
  meta: { icon: string; label: string };
  override?: RaisedOverride;
  focused: boolean;
  onPress: () => void;
}) {
  // Deeper than a normal button's 0.97: this one is a large circle, and the same
  // proportional squash on a bigger shape reads as less movement, not more.
  const press = usePressScale(0.92);
  const icon = override?.icon ?? meta.icon;
  const label = override?.label ?? meta.label;

  return (
    <Pressable
      onPress={override ? override.onPress : onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      disabled={override?.busy === true}
      accessibilityRole="button"
      accessibilityLabel={label}
      // No android_ripple: the ripple drawable would own the circle's native
      // background and stop the pressed colour repainting. See Button.tsx.
      style={[styles.item, styles.raisedItem]}>
      {({ pressed }) => (
        <>
          <Animated.View
            style={[styles.fab, pressed && styles.fabPressed, { transform: [{ scale: press.scale }] }]}>
            {override?.busy === true ? (
              <ActivityIndicator color={palette.onPrimary} />
            ) : (
              <MorphIcon
                from={meta.icon}
                to={icon}
                showTo={override !== undefined}
                color={palette.onPrimary}
                size={30}
              />
            )}
          </Animated.View>
          <AppText variant="caption" tone={focused ? 'accent' : 'muted'} center>
            {label}
          </AppText>
        </>
      )}
    </Pressable>
  );
}

/**
 * A tab's icon, which hops once when that tab becomes the focused one.
 *
 * The colour already says which tab you are on. The hop says the tap LANDED —
 * on a tablet where a screen can take a moment to draw its first figures, that
 * is the difference between "it's loading" and "did I miss the button?".
 * One-shot, and only on the tab being entered.
 */
function TabIcon({ name, focused }: { name: string; focused: boolean }) {
  const reduceMotion = useReduceMotion();
  const hop = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!focused || reduceMotion) return;

    const animation = Animated.sequence([
      Animated.timing(hop, {
        toValue: 1,
        duration: duration.press,
        easing: easing.enter,
        useNativeDriver: true,
      }),
      Animated.timing(hop, {
        toValue: 0,
        duration: duration.base,
        easing: easing.overshoot,
        useNativeDriver: true,
      }),
    ]);

    animation.start();
    return () => animation.stop();
  }, [focused, hop, reduceMotion]);

  return (
    <Animated.View
      style={{
        transform: [
          { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) },
          { scale: hop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
        ],
      }}>
      <Icon name={name} size={24} color={focused ? palette.accent : palette.textSecondary} />
    </Animated.View>
  );
}

/**
 * Two icons in one slot, cross-faded with a quarter turn.
 *
 * Dots and an X share no strokes, so nothing can genuinely morph between them —
 * but rotating through the swap gives the eye a continuous thing to follow, and
 * the button reads as changing state rather than being replaced.
 */
function MorphIcon({
  from,
  to,
  showTo,
  color,
  size = 24,
}: {
  from: string;
  to: string;
  showTo: boolean;
  color: string;
  size?: number;
}) {
  const progress = useRef(new Animated.Value(showTo ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: showTo ? 1 : 0,
      duration: duration.quick,
      easing: easing.enter,
      useNativeDriver: true,
    }).start();
  }, [progress, showTo]);

  const spinIn = progress.interpolate({ inputRange: [0, 1], outputRange: ['-90deg', '0deg'] });
  const spinOut = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] });
  const fadeOut = progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  return (
    <View style={[styles.morph, { width: size, height: size }]}>
      <Animated.View
        style={[styles.morphLayer, { opacity: fadeOut, transform: [{ rotate: spinOut }] }]}>
        <Icon name={from} size={size} color={color} />
      </Animated.View>
      <Animated.View
        style={[styles.morphLayer, { opacity: progress, transform: [{ rotate: spinIn }] }]}>
        <Icon name={to} size={size - 2} color={color} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  morph: { alignItems: 'center', justifyContent: 'center' },
  morphLayer: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  // ABSOLUTE, and therefore out of the navigator's flex column: screens get the
  // full height and their content passes UNDER the glass, which is the only
  // reason a translucent bar is worth having. Screens make room with
  // `useTabBarSpace()` instead of the navigator reserving it.
  //
  // The top padding is what the raised circle overhangs INTO. Without it the
  // measured height excludes the button, and the last row of every list ends up
  // half-covered by it.
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    paddingHorizontal: spacing.sm,
    paddingTop: FAB_SIZE / 2 + 4,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: glass.fill,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glass.edge,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    // NO `overflow: hidden` here, however tempting for the highlight: the raised
    // FAB is a child of this bar and hangs above it, so clipping turns it into a
    // half circle. The highlight rounds its own corners instead.
    // The lift that proves the pane is above the page. Kept shallow — this sits
    // under every screen, so a heavy shadow would read as a seam.
    ...Platform.select({
      android: { elevation: 3 },
      default: {
        shadowColor: '#000',
        shadowOpacity: 0.07,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: -2 },
      },
    }),
  },
  highlight: {
    position: 'absolute',
    top: 0,
    // Inset to where the bar's rounded corners begin, so the line stops with the
    // curve instead of crossing the empty corner.
    left: radius.lg / 2,
    right: radius.lg / 2,
    height: 1,
    backgroundColor: glass.highlight,
  },
  item: {
    flex: 1,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
    paddingVertical: spacing.xs,
  },
  // Pulls the circle up out of the bar. The label stays on the baseline with the
  // others so the row of words still reads as one line.
  raisedItem: { marginTop: -(FAB_SIZE / 2) - 2 },
  fab: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.accent,
    marginBottom: 2,
    ...Platform.select({
      android: { elevation: 6 },
      default: {
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
    }),
  },
  fabPressed: { backgroundColor: palette.accentPressed },
});
