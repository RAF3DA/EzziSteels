// src/design/components/SwipeRow.tsx
//
// A row you can swipe to act on.
//
// The shop asked for this back: the earlier version of the app had swipe-to-edit
// and swipe-to-delete, and their hands still expect it. It is also the answer to
// two other complaints — removing a line item should not be a tap followed by a
// confirm dialog, and deleting a vehicle trip should be visible rather than
// hidden behind a tap on the row.
//
// Uses ReanimatedSwipeable (gesture-handler's current implementation; the old
// `Swipeable` is deprecated). GestureHandlerRootView is already at the app root.
//
// DISCOVERABILITY: a gesture nobody knows about is not a feature. Rows that
// support swiping show a faint grab affordance, and every swipe action is ALSO
// reachable another way — History keeps its action sheet, so nothing is
// gesture-only.
//
// TWO DEPTHS. A short swipe REVEALS a button to tap. A full swipe (past half the
// row, `onLeftFullSwipe`) COMMITS on release. The second is a shortcut for the
// action a shop repeats all day, and it skips the confirmation — so it is only
// safe where the caller can undo the result afterwards. Wire it to a payment,
// never to a delete.

import React, { useCallback, useRef } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { RectButton } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { palette } from '../tokens/colors';
import { spacing, touch } from '../tokens/spacing';
import { AppText } from './AppText';

export type SwipeAction = {
  label: string;
  icon: string;
  /**
   * 'danger' paints it red — for delete. 'primary' is the neutral ink action.
   * 'success' is green, and is reserved for money COMING IN — the same rule the
   * rest of the app follows, so a green swipe never means "done" in general.
   */
  tone?: 'primary' | 'danger' | 'accent' | 'success';
  onPress: () => void;
};

export type SwipeRowProps = {
  children: React.ReactNode;
  /** Revealed by swiping RIGHT (action sits on the left edge). Usually Edit. */
  leftAction?: SwipeAction;
  /** Revealed by swiping LEFT (action sits on the right edge). Usually Delete. */
  rightAction?: SwipeAction;
  /** Closes the row after the action fires. On by default. */
  closeOnPress?: boolean;
  /**
   * Dragged the whole way across and released — a shortcut that COMMITS instead
   * of revealing a button. Reserved for actions that are worth doing in one
   * gesture and that the caller can undo afterwards; a full swipe skips the
   * confirmation, so anything it fires must be reversible.
   *
   * Left-side, i.e. swiping RIGHT, matching `leftAction`.
   */
  onLeftFullSwipe?: () => void;
  style?: StyleProp<ViewStyle>;
};

/** How far across the row counts as "all the way". */
const FULL_SWIPE_FRACTION = 0.5;

/** The resting width of a revealed action — what a short swipe opens to. */
const ACTION_WIDTH = 88;

/**
 * The left action, when the row also supports a full swipe.
 *
 * A separate component because `renderLeftActions` is a render callback and
 * hooks cannot live inside one. Nothing here re-renders the row: the armed
 * state drives two `useAnimatedStyle`s on the UI thread, and reaches JS only
 * through a ref, on the two TRANSITIONS rather than per frame.
 */
function FullSwipeAction({
  action,
  rowWidth,
  translation,
  onArmedChange,
  onPress,
}: {
  action: SwipeAction;
  rowWidth: SharedValue<number>;
  translation: SharedValue<number>;
  onArmedChange: (armed: boolean) => void;
  onPress: () => void;
}) {
  const armed = useDerivedValue(
    () => rowWidth.value > 0 && translation.value >= rowWidth.value * FULL_SWIPE_FRACTION,
  );

  useAnimatedReaction(
    () => armed.value,
    (past, previous) => {
      if (previous !== null && past !== previous) runOnJS(onArmedChange)(past);
    },
  );

  // Cross-fade rather than a conditional render: swapping the label in JS would
  // re-render a list row on every crossing, mid-gesture.
  const restStyle = useAnimatedStyle(() => ({ opacity: armed.value ? 0 : 1 }));
  const armedStyle = useAnimatedStyle(() => ({ opacity: armed.value ? 1 : 0 }));

  const fill = toneColor[action.tone ?? 'primary'];

  return (
    <>
      {/*
       * Absolute, so it is outside the flex row that gesture-handler MEASURES to
       * decide how far the row rests open. The button below stays 88dp wide —
       * a short swipe still opens to a button — while the colour follows the
       * row however far it is dragged, instead of leaving bare canvas behind it.
       */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} pointerEvents="none" />
      <RectButton style={[styles.action, styles.actionLeft]} onPress={onPress}>
        <View style={styles.actionInner}>
          <Icon name={action.icon} size={22} color={palette.textInverse} />
          {/*
           * A fixed slot, so the wider armed word is not clipped to the width of
           * the resting one — and so neither label shifts as they swap.
           */}
          <View style={styles.labelSlot}>
            <Animated.View style={restStyle}>
              <AppText variant="caption" tone="inverse">
                {action.label}
              </AppText>
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, styles.armedLabel, armedStyle]}>
              <AppText variant="caption" tone="inverse">
                Release
              </AppText>
            </Animated.View>
          </View>
        </View>
      </RectButton>
    </>
  );
}

/** A revealed action you tap. Both edges, and both depths of the left one. */
function PlainAction({
  action,
  side,
  onPress,
}: {
  action: SwipeAction;
  side: 'left' | 'right';
  onPress: () => void;
}) {
  return (
    <RectButton
      style={[
        styles.action,
        { backgroundColor: toneColor[action.tone ?? 'primary'] },
        side === 'left' ? styles.actionLeft : styles.actionRight,
      ]}
      onPress={onPress}>
      <View style={styles.actionInner}>
        <Icon name={action.icon} size={22} color={palette.textInverse} />
        <AppText variant="caption" tone="inverse">
          {action.label}
        </AppText>
      </View>
    </RectButton>
  );
}

const toneColor: Record<NonNullable<SwipeAction['tone']>, string> = {
  primary: palette.primary,
  danger: palette.danger,
  accent: palette.accent,
  success: palette.success,
};

export function SwipeRow({
  children,
  leftAction,
  rightAction,
  closeOnPress = true,
  onLeftFullSwipe,
  style,
}: SwipeRowProps) {
  const ref = useRef<SwipeableMethods>(null);
  const fullSwipe = onLeftFullSwipe !== undefined;
  // A ref, not state: it is read at the moment the row is released and must not
  // cost a render of a list row mid-gesture.
  const pastFull = useRef(false);
  const rowWidth = useSharedValue(0);

  /**
   * ⚠️ EVERY function handed to ReanimatedSwipeable must keep the SAME identity
   * for the life of the row. This is not a performance nicety — a changed
   * identity silently CANCELS a swipe that is already under way.
   *
   * The chain inside gesture-handler is:
   *
   *   onSwipeableWillOpen / renderLeftActions change
   *     → dispatchImmediateEvents (useCallback) rebuilds
   *     → animateRow rebuilds → handleRelease rebuilds
   *     → panGesture (useMemo) rebuilds
   *     → GestureDetector is handed a NEW gesture mid-drag, and the old one's
   *       onEnd never arrives.
   *
   * A list row re-renders whenever the screen reloads, and every prop here
   * arrives as a fresh closure from `renderItem` — so settling one bill dropped
   * the swipe in progress on the next row, which is exactly the "swipe two
   * quickly and only the first is paid" the shop reported. Nothing warns about
   * it; the gesture simply does nothing.
   *
   * So the props are mirrored into a ref, read at call time, and every callback
   * below is built once with an empty dependency list. Reading through the ref
   * keeps them current without making them new.
   */
  const latest = useRef({ leftAction, rightAction, closeOnPress, onLeftFullSwipe });
  latest.current = { leftAction, rightAction, closeOnPress, onLeftFullSwipe };

  const run = useCallback((action: SwipeAction) => {
    if (latest.current.closeOnPress) ref.current?.close();
    action.onPress();
  }, []);

  const renderLeft = useCallback(
    (_progress: SharedValue<number>, translation: SharedValue<number>) => {
      const action = latest.current.leftAction;
      if (action === undefined) return null;

      // Read here rather than from the enclosing render, so this function never
      // has to be rebuilt when the caller's closures change.
      if (latest.current.onLeftFullSwipe === undefined) {
        return <PlainAction action={action} side="left" onPress={() => run(action)} />;
      }
      return (
        <FullSwipeAction
          action={action}
          rowWidth={rowWidth}
          translation={translation}
          onArmedChange={armedNow => {
            pastFull.current = armedNow;
          }}
          onPress={() => run(action)}
        />
      );
    },
    [run, rowWidth],
  );

  const renderRight = useCallback(() => {
    const action = latest.current.rightAction;
    if (action === undefined) return null;
    return <PlainAction action={action} side="right" onPress={() => run(action)} />;
  }, [run]);

  /**
   * Fires the instant the row is RELEASED, before it has finished springing
   * open. A drag past the commit point that is then pulled BACK and released
   * short of it leaves `pastFull` false, so changing your mind mid-swipe still
   * works — which is the whole reason a full swipe is allowed to skip the
   * confirm sheet.
   *
   * `direction` is the direction of the DRAG, not the edge the action sits on:
   * the left-hand action is revealed by swiping RIGHT, so that is what arrives
   * here. Reading it as 'left' makes the guard reject every gesture.
   */
  const handleWillOpen = useCallback((direction: 'left' | 'right') => {
    if (direction !== 'right' || !pastFull.current) return;
    pastFull.current = false;
    ref.current?.close();
    latest.current.onLeftFullSwipe?.();
  }, []);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      rowWidth.value = event.nativeEvent.layout.width;
    },
    [rowWidth],
  );

  return (
    <View onLayout={fullSwipe ? onLayout : undefined}>
      <ReanimatedSwipeable
        ref={ref}
        /*
         * A full-swipe row follows the finger 1:1. At friction 2 the row travels
         * half as far as the hand does, so "all the way to the right" would move
         * it only halfway — and reaching the commit point would need a drag
         * wider than the tablet. Rows without the shortcut keep the slower,
         * more deliberate feel.
         */
        friction={fullSwipe ? 1 : 2}
        leftThreshold={40}
        rightThreshold={40}
        // Must overshoot where a full swipe exists: `false` pins the drag to the
        // action's own width, which is short of the commit point by design.
        overshootLeft={fullSwipe}
        overshootRight={false}
        onSwipeableWillOpen={fullSwipe ? handleWillOpen : undefined}
        renderLeftActions={leftAction ? renderLeft : undefined}
        renderRightActions={rightAction ? renderRight : undefined}
        containerStyle={style}>
        {children}
      </ReanimatedSwipeable>
    </View>
  );
}

const styles = StyleSheet.create({
  action: {
    justifyContent: 'center',
    alignItems: 'center',
    width: ACTION_WIDTH,
    minHeight: touch.min,
  },
  actionLeft: { alignItems: 'flex-start', paddingLeft: spacing.lg },
  actionRight: { alignItems: 'flex-end', paddingRight: spacing.lg },
  actionInner: { alignItems: 'center', gap: 2 },
  labelSlot: { width: 64, alignItems: 'center' },
  armedLabel: { alignItems: 'center', justifyContent: 'center' },
});
