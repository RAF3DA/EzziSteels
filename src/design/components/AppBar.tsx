// src/design/components/AppBar.tsx

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { hitSlop, radius, spacing, touch } from '../tokens/spacing';
import { AppText } from './AppText';

export type AppBarAction = {
  icon: string;
  /** Always supplied — icon-only controls are not used in this app. */
  label: string;
  onPress: () => void;
  tone?: 'default' | 'danger';
};

export type AppBarProps = {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: AppBarAction[];
};

/** Screen header: title, optional back, and up to two labelled actions. */
export function AppBar({ title, subtitle, onBack, actions = [] }: AppBarProps) {
  return (
    <View style={styles.bar}>
      {onBack ? (
        <Pressable
          onPress={onBack}
          hitSlop={hitSlop}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Icon name="arrow-left" size={26} color={palette.text} />
        </Pressable>
      ) : null}

      <View style={styles.titles}>
        <AppText variant="h1" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="secondary" numberOfLines={1}>
            {subtitle}
          </AppText>
        ) : null}
      </View>

      {actions.map(action => (
        <Pressable
          key={action.label}
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <Icon
            name={action.icon}
            size={22}
            color={action.tone === 'danger' ? palette.danger : palette.primary}
          />
          <AppText variant="caption" tone={action.tone === 'danger' ? 'danger' : 'primary'}>
            {action.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touch.min,
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  titles: { flex: 1, justifyContent: 'center' },
  back: {
    width: touch.compact,
    height: touch.compact,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing.md,
    borderRadius: radius.pill,
  },
  action: {
    minHeight: touch.compact,
    minWidth: touch.compact,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    gap: 2,
  },
  pressed: { backgroundColor: palette.surfaceSunken },
});
