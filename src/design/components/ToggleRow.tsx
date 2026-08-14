// src/design/components/ToggleRow.tsx
//
// A labelled on/off row, for a setting that takes effect the moment it changes.
//
// Uses the platform Switch rather than a custom control: a shopkeeper has seen
// an Android toggle a thousand times in their phone's own settings, and there
// is nothing to gain from teaching them a new shape for the same idea.
//
// The whole row is the target, not just the switch — a 36dp switch is a small
// thing to hit on a tablet held in one hand, and the label is the part people
// actually aim at.

import React from 'react';
import { Pressable, StyleSheet, Switch, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius, spacing, touch } from '../tokens/spacing';
import { AppText } from './AppText';

export type ToggleRowProps = {
  label: string;
  /** What turning it on actually does. Worth a sentence for anything non-obvious. */
  description?: string;
  icon?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  style?: StyleProp<ViewStyle>;
};

export function ToggleRow({ label, description, icon, value, onChange, style }: ToggleRowProps) {
  return (
    <Pressable
      // No android_ripple. On Android the ripple drawable takes ownership of the
      // view's native background, so a JS backgroundColor change stops
      // repainting — see the note in Button.tsx.
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, style]}>
      {icon ? (
        <View style={styles.iconWell}>
          <Icon name={icon} size={22} color={palette.textSecondary} />
        </View>
      ) : null}

      <View style={styles.text}>
        <AppText variant="body">{label}</AppText>
        {description ? (
          <AppText variant="caption" tone="muted">
            {description}
          </AppText>
        ) : null}
      </View>

      <Switch
        value={value}
        onValueChange={onChange}
        // Ink when on, matching every other "this is active" control in the app.
        trackColor={{ false: palette.borderStrong, true: palette.primary }}
        thumbColor={palette.surface}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: touch.min,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  pressed: { backgroundColor: palette.surfaceSunken },
  iconWell: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceSunken,
  },
  text: { flex: 1, gap: 2 },
});
