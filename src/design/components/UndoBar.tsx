// src/design/components/UndoBar.tsx
//
// "Removed — Undo", shown briefly after a destructive action.
//
// This is what lets the app drop confirm dialogs. A confirmation makes EVERY
// removal cost an extra tap to protect against the rare mistake; an undo makes
// the common case one gesture and still covers the mistake. For a shop billing
// at speed that is the better trade.
//
// Reserve ConfirmSheet for things undo cannot fix — deleting a saved bill,
// merging two customers, wiping data.

import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, shadow, spacing, touch } from '../tokens/spacing';
// Aliased: this component already has a `duration` PROP — how long the bar stays
// up — and importing the token under that name would silently shadow it.
import { duration as motion, easing as curves } from '../motion';
import { AppText } from './AppText';

export type UndoBarProps = {
  visible: boolean;
  message: string;
  actionLabel?: string;
  onUndo: () => void;
  /** Fires when the window closes without an undo — commit the change here if it was deferred. */
  onDismiss: () => void;
  /** Milliseconds the offer stays up. Default 5000. */
  duration?: number;
  /**
   * Change this to restart the countdown while the bar is already up.
   *
   * For a bar that ACCUMULATES — "2 payments recorded" — each new item has to
   * get the full window, or the last thing the shop did is the one they have
   * least time to take back. Changing it also replays the entrance, which is
   * what says another item joined rather than the message merely re-wording.
   */
  resetKey?: string | number;
};

export function UndoBar({
  visible,
  message,
  actionLabel = 'Undo',
  onUndo,
  onDismiss,
  duration = 5000,
  resetKey,
}: UndoBarProps) {
  // One driver for both fade and lift: the bar replaces the row that was just
  // removed, so it should rise into the gap rather than appear in it.
  const enter = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;

    Animated.timing(enter, {
      toValue: 1,
      duration: motion.base,
      easing: curves.enter,
      useNativeDriver: true,
    }).start();
    const timer = setTimeout(onDismiss, duration);

    return () => {
      clearTimeout(timer);
      enter.setValue(0);
    };
    // onDismiss is intentionally excluded: a caller that recreates it every
    // render would otherwise restart the countdown on each keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, duration, enter, resetKey]);

  if (!visible) return null;

  return (
    <Animated.View
      style={[
        styles.bar,
        {
          opacity: enter,
          transform: [
            { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
          ],
        },
      ]}>
      <Icon name="undo-variant" size={20} color={palette.textInverse} />
      <AppText variant="body" tone="inverse" style={styles.message} numberOfLines={1}>
        {message}
      </AppText>
      <Pressable
        onPress={onUndo}
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        hitSlop={12}
        style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}>
        <AppText variant="bodyStrong" tone="inverse">
          {actionLabel}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touch.compact,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    backgroundColor: palette.primary,
    borderRadius: radius.pill,
    ...shadow.raised,
  },
  message: { flex: 1 },
  action: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  actionPressed: { opacity: 0.7 },
});
