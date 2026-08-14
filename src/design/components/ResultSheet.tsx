// src/design/components/ResultSheet.tsx
//
// The sheet shown after something succeeds — a bill saved, a payment recorded.
//
// This replaces a system `Alert.alert`, which the shop called boring and which
// was: a grey OS dialog with the app's most important number rendered as body
// text. A saved bill is the moment the app should feel like it did its job, so
// the amount is the largest thing on it and the next actions are real buttons.
//
// Also used for the "print first, save after?" question, where a plain alert made
// a routine decision look like an error.

import React, { useEffect, useRef } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import type { Paise } from '../../core/models/money';
import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';
import { duration, easing, useReduceMotion } from '../motion';
import { AppText } from './AppText';
import { Appear } from './Appear';
import { Button } from './Button';
import { MoneyText } from './MoneyText';

export type ResultSheetAction = {
  label: string;
  icon?: string;
  variant?: 'primary' | 'secondary' | 'success' | 'accent';
  onPress: () => void;
};

export type ResultSheetProps = {
  visible: boolean;
  title: string;
  /** Who/what it was — customer name, bill date. */
  subtitle?: string;
  /** The headline figure. Omit for a sheet that is not about an amount. */
  amount?: Paise;
  icon?: string;
  tone?: 'success' | 'accent';
  actions: ResultSheetAction[];
  onDismiss: () => void;
};

export function ResultSheet({
  visible,
  title,
  subtitle,
  amount,
  icon = 'check',
  tone = 'success',
  actions,
  onDismiss,
}: ResultSheetProps) {
  const accent = tone === 'success' ? palette.success : palette.accent;
  const softBg = tone === 'success' ? palette.successSoft : palette.accentSoft;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <Pressable style={styles.backdrop} onPress={onDismiss} accessibilityLabel="Dismiss" />
      <View style={styles.wrap} pointerEvents="box-none">
        {/* The sheet rises rather than appearing: a saved bill is the app's best
            moment, and the movement is what makes it land as one. */}
        <Appear from="below" distance={18} duration={duration.base}>
          <View style={styles.card}>
            <SuccessBadge icon={icon} color={accent} background={softBg} />

            <AppText variant="h2" center>
              {title}
            </AppText>

            {/* Counts up from zero — the amount is what the shop looks at, and
                the tick-up is what makes it look. */}
            {amount !== undefined ? <MoneyText value={amount} size="display" animate /> : null}

            {subtitle ? (
              <AppText variant="body" tone="secondary" center>
                {subtitle}
              </AppText>
            ) : null}

            <View style={styles.actions}>
              {actions.map(action => (
                <Button
                  key={action.label}
                  label={action.label}
                  icon={action.icon}
                  variant={action.variant ?? 'secondary'}
                  onPress={action.onPress}
                />
              ))}
            </View>
          </View>
        </Appear>
      </View>
    </Modal>
  );
}

/**
 * The tick, landing.
 *
 * Two movements, both native-driven: the badge itself springs in with a slight
 * overshoot, and a ring expands out of it once and fades — the visual echo of
 * something dropping into place. The ring is drawn BEHIND the badge and is
 * `pointerEvents="none"`, so it cannot eat a tap on the button below it.
 */
function SuccessBadge({
  icon,
  color,
  background,
}: {
  icon: string;
  color: string;
  background: string;
}) {
  const reduceMotion = useReduceMotion();
  const pop = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      pop.setValue(1);
      return;
    }

    const animation = Animated.parallel([
      Animated.timing(pop, {
        toValue: 1,
        duration: duration.slow,
        easing: easing.overshoot,
        useNativeDriver: true,
      }),
      Animated.timing(ring, {
        toValue: 1,
        duration: duration.slow,
        delay: duration.press,
        easing: easing.enter,
        useNativeDriver: true,
      }),
    ]);

    animation.start();
    return () => animation.stop();
  }, [pop, ring, reduceMotion]);

  return (
    <View style={styles.badgeWrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            borderColor: color,
            opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
            transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
          },
        ]}
      />
      <Animated.View
        style={[styles.badge, { backgroundColor: background, transform: [{ scale: pop }] }]}>
        <Icon name={icon} size={30} color={color} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: palette.overlay },
  wrap: { flex: 1, justifyContent: 'center', padding: spacing.xl },
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.sm,
    alignItems: 'center',
    ...shadow.raised,
  },
  badgeWrap: { marginBottom: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  badge: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    borderWidth: 2,
  },
  actions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.base },
});
