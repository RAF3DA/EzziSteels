// src/design/components/Section.tsx
//
// A flat group of content, sitting directly on the page.
//
// Cards are for things you TAP AS OBJECTS — a bill in History, a customer row.
// A form is not an object; wrapping every group of fields in a card produced box
// inside box inside box, and each one cost a border, a shadow and 16dp of padding
// on a screen the shop uses at speed. Sections group with a heading and whitespace
// instead, so more of the bill fits on one screen.
//
// Use `sheet` when rows genuinely need to read as one continuous block (a totals
// table) — it gives a white surface and hairline rules, but no shadow and no
// nesting.

import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { palette } from '../tokens/colors';
import { radius, spacing } from '../tokens/spacing';
import { staggerDelay } from '../motion';
import { AppText } from './AppText';
import { Appear } from './Appear';

export type SectionProps = {
  children: React.ReactNode;
  /** Small caps heading above the group. Omit for an unlabelled block. */
  title?: string;
  /** Sits to the right of the title, e.g. a running count. */
  trailing?: React.ReactNode;
  /** Render on a white sheet with a hairline outline instead of bare on the page. */
  sheet?: boolean;
  /** Vertical gap between children. Defaults to the standard 12dp rhythm. */
  gap?: keyof typeof spacing;
  /**
   * Position in the screen's entrance stagger. Set it and the section rises into
   * place after the ones above it; leave it off and the section is simply there.
   *
   * It lives here rather than being an <Appear> wrapper at every call site so a
   * screen reads as a list of sections and their order, not as a list of
   * animations. The margin stays on the inner view, so layout is unchanged.
   */
  appearIndex?: number;
  style?: StyleProp<ViewStyle>;
};

export function Section({
  children,
  title,
  trailing,
  sheet = false,
  gap = 'md',
  appearIndex,
  style,
}: SectionProps) {
  const body = (
    <View style={[styles.section, style]}>
      {title !== undefined || trailing !== undefined ? (
        <View style={styles.header}>
          {title !== undefined ? (
            <AppText variant="overline" tone="muted">
              {title}
            </AppText>
          ) : (
            <View />
          )}
          {trailing}
        </View>
      ) : null}

      <View style={[sheet && styles.sheet, { gap: spacing[gap] }]}>{children}</View>
    </View>
  );

  if (appearIndex === undefined) return body;

  return (
    <Appear from="below" delay={staggerDelay(appearIndex)}>
      {body}
    </Appear>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.lg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.sm,
  },
  sheet: {
    backgroundColor: palette.surface,
    borderRadius: radius.lg,
    padding: spacing.base,
  },
});
