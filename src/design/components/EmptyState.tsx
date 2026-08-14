// src/design/components/EmptyState.tsx

import React from 'react';
import { StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, spacing } from '../tokens/spacing';
import { AppText } from './AppText';
import { Appear } from './Appear';
import { Button } from './Button';

export type EmptyStateProps = {
  icon: string;
  title: string;
  /** One line saying what to do next, not just that there is nothing here. */
  message?: string;
  actionLabel?: string;
  actionIcon?: string;
  onAction?: () => void;
};

/** Every list in the app has one of these. A blank screen reads as a broken screen. */
export function EmptyState({ icon, title, message, actionLabel, actionIcon, onAction }: EmptyStateProps) {
  return (
    // Scales in rather than sliding: there is nothing above or below for it to
    // have come from, so a small settle in place is the honest movement. It also
    // separates "there is nothing here" from "this has not loaded yet" — the
    // empty state visibly ARRIVES.
    <Appear from="scale" style={styles.wrap}>
      <View style={styles.iconCircle}>
        <Icon name={icon} size={36} color={palette.textMuted} />
      </View>
      <AppText variant="h2" center>
        {title}
      </AppText>
      {message ? (
        <AppText variant="body" tone="secondary" center>
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} icon={actionIcon} onPress={onAction} fullWidth={false} style={styles.action} />
      ) : null}
    </Appear>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  iconCircle: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    backgroundColor: palette.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  action: { marginTop: spacing.sm, alignSelf: 'center' },
});
