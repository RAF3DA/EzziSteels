// src/design/components/MoneyText.tsx

import React from 'react';
import { Animated, type TextStyle, type StyleProp } from 'react-native';

import { formatMoney, formatMoneyCompact, type Paise } from '../../core/models/money';
import { AppText, type TextTone } from './AppText';
import { useCountUp } from '../useCountUp';
import { usePulse } from '../usePulse';
import type { TextVariant } from '../tokens/typography';

export type MoneySize = 'display' | 'large' | 'row' | 'body' | 'caption';

const sizeToVariant: Record<MoneySize, TextVariant> = {
  display: 'display',
  large: 'moneyLarge',
  row: 'money',
  body: 'bodyStrong',
  caption: 'caption',
};

export type MoneyTextProps = {
  value: Paise;
  size?: MoneySize;
  /**
   * 'auto' colours by sign — money owed to the shop reads red, money received
   * reads green. Use 'plain' for neutral figures like a bill's line total.
   */
  tone?: 'plain' | 'auto' | 'due' | 'paid' | 'muted' | 'inverse';
  /** Show a leading "+" on positive values. Off by default. */
  signed?: boolean;
  /** Always print the paise, even on a whole-rupee amount. */
  showPaise?: boolean;
  /** ₹1.2L instead of ₹1,20,000 — for tight stat tiles only, never on an invoice. */
  compact?: boolean;
  /**
   * Count up to the value instead of swapping to it.
   *
   * Hero figures only — a screen's headline total, a customer's balance. Each
   * one costs a render per visible digit change, so a list row must never use
   * it. Ignored under "remove animations".
   */
  animate?: boolean;
  /**
   * Bump once when the value changes. For figures that move while the shop is
   * TYPING, where counting up would always be chasing the last keystroke.
   */
  pulse?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
};

/** The only component that renders an amount. Formatting lives in money.ts. */
export function MoneyText({
  value,
  size = 'body',
  tone = 'plain',
  signed = false,
  showPaise = false,
  compact = false,
  animate = false,
  pulse = false,
  style,
  numberOfLines,
}: MoneyTextProps) {
  // Both hooks always run — they are cheap when idle, and calling them
  // conditionally would break the rules of hooks the first time a screen made
  // `animate` depend on state.
  const counted = useCountUp(animate ? value : 0);
  const shown = (animate ? counted : value) as Paise;
  const scale = usePulse(pulse ? value : 0);

  const text = compact ? formatMoneyCompact(shown) : formatMoney(shown, { signed, paise: showPaise });

  let textTone: TextTone;
  switch (tone) {
    case 'auto':
      textTone = value > 0 ? 'danger' : value < 0 ? 'success' : 'secondary';
      break;
    case 'due':
      textTone = 'danger';
      break;
    case 'paid':
      textTone = 'success';
      break;
    case 'muted':
      textTone = 'muted';
      break;
    case 'inverse':
      textTone = 'inverse';
      break;
    default:
      textTone = 'default';
  }

  const label = (
    <AppText variant={sizeToVariant[size]} tone={textTone} numeric numberOfLines={numberOfLines} style={style}>
      {text}
    </AppText>
  );

  if (!pulse) return label;

  // The wrapper only exists when it is asked for: an extra view around every
  // amount in the app would be hundreds of them on a long list.
  return <Animated.View style={{ transform: [{ scale }] }}>{label}</Animated.View>;
}
