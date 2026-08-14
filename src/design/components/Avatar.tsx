// src/design/components/Avatar.tsx

import React from 'react';
import { StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import { palette } from '../tokens/colors';
import { radius } from '../tokens/spacing';
import { AppText } from './AppText';

export type AvatarProps = {
  /** Customer name — initials are derived from it. Ignored when `icon` is given. */
  name?: string;
  icon?: string;
  size?: number;
  tone?: 'primary' | 'neutral' | 'success' | 'danger';
};

const tones = {
  primary: { bg: palette.primarySoft, fg: palette.onPrimarySoft },
  neutral: { bg: palette.surfaceSunken, fg: palette.textSecondary },
  success: { bg: palette.successSoft, fg: palette.success },
  danger: { bg: palette.dangerSoft, fg: palette.danger },
} as const;

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/** Round identity badge for customer rows. Cheap way to make a long list scannable. */
export function Avatar({ name, icon, size = 44, tone = 'primary' }: AvatarProps) {
  const t = tones[tone];
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: radius.pill, backgroundColor: t.bg },
      ]}>
      {icon ? (
        <Icon name={icon} size={size * 0.5} color={t.fg} />
      ) : (
        <AppText variant="label" style={{ color: t.fg, fontSize: size * 0.36 }}>
          {initials(name ?? '')}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
});
