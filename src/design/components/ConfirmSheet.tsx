// src/design/components/ConfirmSheet.tsx

import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';
import { AppText } from './AppText';
import { Appear } from './Appear';
import { Button } from './Button';

export type ConfirmSheetProps = {
  visible: boolean;
  title: string;
  /** Say exactly what will happen, including what cannot be undone. */
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button. Use for delete / archive / merge. */
  destructive?: boolean;
  icon?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Replaces `Alert.alert` for anything that changes or destroys data. A system
 * alert gives two identical-looking buttons; this puts the consequence in words
 * and colours the dangerous one.
 */
export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  icon,
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Dismiss" />
      <View style={styles.wrap} pointerEvents="box-none">
        {/* Rises into place. The modal's own fade brings the backdrop; this is
            what makes the card arrive rather than simply exist. */}
        <Appear from="below" distance={16}>
        <View style={styles.card}>
          <View style={[styles.iconCircle, destructive && styles.iconCircleDanger]}>
            <Icon
              name={icon ?? (destructive ? 'alert-outline' : 'help-circle-outline')}
              size={28}
              color={destructive ? palette.danger : palette.primary}
            />
          </View>

          <AppText variant="h2" center>
            {title}
          </AppText>
          <AppText variant="body" tone="secondary" center>
            {message}
          </AppText>

          <View style={styles.actions}>
            <Button label={cancelLabel} variant="secondary" onPress={onCancel} style={styles.action} />
            <Button
              label={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              style={styles.action}
            />
          </View>
        </View>
        </Appear>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: palette.overlay },
  wrap: { flex: 1, justifyContent: 'center', padding: spacing.xl },
  card: {
    backgroundColor: palette.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'center',
    ...shadow.raised,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: palette.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleDanger: { backgroundColor: palette.dangerSoft },
  actions: { flexDirection: 'row', gap: spacing.md, alignSelf: 'stretch', marginTop: spacing.sm },
  action: { flex: 1 },
});
