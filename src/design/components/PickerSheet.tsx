// src/design/components/PickerSheet.tsx
//
// Pick one row from a list — "merge into which customer?", "apply to which bill?".
// A bottom sheet rather than a centred dialog, because the list can be long and
// the thumb is at the bottom of an 800dp-wide tablet held in portrait.

import React from 'react';
import { FlatList, Modal, Pressable, StyleSheet, View } from 'react-native';

import { palette } from '../tokens/colors';
import { radius, shadow, spacing } from '../tokens/spacing';
import { AppText } from './AppText';
import { Button } from './Button';
import { Divider } from './Layout';

export type PickerOption = {
  id: string;
  title: string;
  subtitle?: string;
};

export type PickerSheetProps = {
  visible: boolean;
  title: string;
  message?: string;
  options: readonly PickerOption[];
  emptyMessage?: string;
  onSelect: (option: PickerOption) => void;
  onCancel: () => void;
};

export function PickerSheet({
  visible,
  title,
  message,
  options,
  emptyMessage = 'Nothing to choose from.',
  onSelect,
  onCancel,
}: PickerSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <View style={styles.grabber} />

        <AppText variant="h2">{title}</AppText>
        {message ? (
          <AppText variant="caption" tone="secondary">
            {message}
          </AppText>
        ) : null}

        {options.length === 0 ? (
          <AppText variant="body" tone="muted" style={styles.empty}>
            {emptyMessage}
          </AppText>
        ) : (
          <FlatList
            data={options}
            keyExtractor={option => option.id}
            style={styles.list}
            ItemSeparatorComponent={Divider}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => onSelect(item)}
                accessibilityRole="button"
                accessibilityLabel={item.title}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {item.title}
                </AppText>
                {item.subtitle ? (
                  <AppText variant="caption" tone="muted" numberOfLines={1}>
                    {item.subtitle}
                  </AppText>
                ) : null}
              </Pressable>
            )}
          />
        )}

        <Button label="Cancel" variant="secondary" onPress={onCancel} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: palette.overlay },
  sheet: {
    backgroundColor: palette.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.base,
    paddingBottom: spacing.xl,
    gap: spacing.md,
    maxHeight: '70%',
    ...shadow.sheet,
  },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: palette.borderStrong,
    marginBottom: spacing.sm,
  },
  list: { backgroundColor: palette.surface, borderRadius: radius.lg },
  row: { paddingVertical: spacing.md, paddingHorizontal: spacing.base, gap: 2, minHeight: 56 },
  rowPressed: { backgroundColor: palette.surfaceSunken },
  empty: { paddingVertical: spacing.lg, textAlign: 'center' },
});
