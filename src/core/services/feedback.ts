// src/core/services/feedback.ts
//
// Sound and vibration for the moments that deserve them.
//
// Screens call `feedback.saved()`, not `play('save')` — they say what HAPPENED
// and this file decides how that feels. So the sound design lives in one place
// and can be retuned without touching a screen, and a moment can gain or lose
// its sound without a hunt through the features folder.
//
// Two rules shape everything here:
//
//   1. Confirmation only, never narration. A sound fires when something is now
//      TRUE that was not true before — a bill exists, money is recorded, a row
//      is gone. Not on navigation, not on typing, not on opening a sheet.
//
//   2. It must be ignorable. This runs at a shop counter in front of customers,
//      so both channels are off-switchable, the vibrations are short, and the
//      most frequent sound is the quietest one.

import { NativeModules, Platform, TurboModuleRegistry, type TurboModule } from 'react-native';

import { getSetting, setSetting } from '../repositories/settingsRepo';

/**
 * Extends TurboModule only to satisfy `TurboModuleRegistry.get`'s constraint.
 * The Kotlin side is a plain legacy module reached through the interop layer —
 * there is no codegen spec behind this, and it does not need one for two methods.
 */
type FeedbackNative = TurboModule & {
  play(name: SoundName, volume: number, rate: number): void;
  vibrate(kind: HapticKind): void;
  capabilities(): Promise<FeedbackCapabilities>;
};

/** What the device can actually do — see Settings → Sound & vibration. */
export type FeedbackCapabilities = {
  moduleLoaded: boolean;
  soundsLoaded: number;
  soundsExpected: number;
  hasVibrator: boolean;
};

type SoundName =
  | 'delete'
  | 'save'
  | 'payment'
  | 'tick'
  | 'undo'
  | 'tempo'
  | 'labour'
  | 'print'
  | 'share'
  | 'chart'
  | 'kaching';
type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'error';

/**
 * Absent on iOS and in Jest. Every call below no-ops rather than throwing:
 * feedback is a garnish, and a missing garnish must never be able to break
 * saving a bill.
 *
 * Looked up through TurboModuleRegistry FIRST. This app runs bridgeless
 * (`newArchEnabled=true`), where `NativeModules` is a compatibility shim over
 * the interop layer and does not reliably resolve a module registered by a
 * legacy ReactPackage. TurboModuleRegistry.get() goes to the real registry and
 * finds it either way; the NativeModules fallback covers the old architecture
 * if this app is ever built without the new one.
 */
function resolveNative(): FeedbackNative | undefined {
  if (Platform.OS !== 'android') return undefined;
  try {
    const turbo = TurboModuleRegistry.get<FeedbackNative>('AppFeedback');
    if (turbo) return turbo;
  } catch {
    // get() throws rather than returning null on some versions. Fall through.
  }
  return NativeModules.AppFeedback as FeedbackNative | undefined;
}

/**
 * Resolved on FIRST USE, not at import time.
 *
 * This module is imported by every screen, so at import time it can be evaluated
 * before the native registry is ready — and a lookup that runs too early caches
 * `undefined` for the life of the process, silencing the whole app with no error
 * anywhere. Deferring it to the first sound costs one map lookup and removes a
 * whole class of "works here, not there" failure.
 */
let resolved = false;
let cachedNative: FeedbackNative | undefined;

function getNative(): FeedbackNative | undefined {
  if (!resolved) {
    resolved = true;
    cachedNative = resolveNative();
    // A missing native module makes every sound and buzz a silent no-op, which
    // is indistinguishable from "the user turned it off" — exactly the kind of
    // failure that gets shipped. Say so once, loudly.
    if (Platform.OS === 'android' && cachedNative === undefined) {
      console.warn('[feedback] native module AppFeedback not found — sound and vibration are disabled');
    }
  }
  return cachedNative;
}

/**
 * Ask the device what it can actually do.
 *
 * Both channels fail silently by design, so "nothing happened" could mean the
 * module is missing, the sounds failed to decode, or the tablet has no vibration
 * motor — and from the counter those look identical. Settings shows the answer
 * so the tablet can diagnose itself.
 */
export async function feedbackCapabilities(): Promise<FeedbackCapabilities> {
  const native = getNative();
  const absent: FeedbackCapabilities = {
    moduleLoaded: false,
    soundsLoaded: 0,
    soundsExpected: 0,
    hasVibrator: false,
  };
  if (native === undefined) return absent;
  try {
    return await native.capabilities();
  } catch (err) {
    console.warn('[feedback] could not read capabilities:', err);
    return absent;
  }
}

export const SETTING_SOUND = 'feedback.sound';
export const SETTING_VIBRATION = 'feedback.vibration';

export type FeedbackPrefs = {
  sound: boolean;
  vibration: boolean;
};

/**
 * Held in memory because these are read on every confirmed action, and an
 * awaited SQLite round-trip before a 40 ms click would defeat the point of the
 * click. `loadFeedbackPrefs()` runs once at startup; Settings writes through.
 */
let prefs: FeedbackPrefs = { sound: true, vibration: true };

export function getFeedbackPrefs(): FeedbackPrefs {
  return prefs;
}

export async function loadFeedbackPrefs(): Promise<FeedbackPrefs> {
  try {
    const [sound, vibration] = await Promise.all([
      getSetting(SETTING_SOUND),
      getSetting(SETTING_VIBRATION),
    ]);
    // Absent means never chosen, which means on. Both default to enabled — a
    // shopkeeper who dislikes them will turn them off, but one who never opens
    // Settings should still get the confirmation.
    prefs = { sound: sound !== 'off', vibration: vibration !== 'off' };
  } catch (err) {
    console.warn('[feedback] could not load preferences:', err);
  }
  return prefs;
}

export async function setFeedbackPrefs(next: Partial<FeedbackPrefs>): Promise<FeedbackPrefs> {
  prefs = { ...prefs, ...next };
  try {
    await Promise.all([
      next.sound === undefined
        ? Promise.resolve()
        : setSetting(SETTING_SOUND, next.sound ? 'on' : 'off'),
      next.vibration === undefined
        ? Promise.resolve()
        : setSetting(SETTING_VIBRATION, next.vibration ? 'on' : 'off'),
    ]);
  } catch (err) {
    console.warn('[feedback] could not save preferences:', err);
  }
  return prefs;
}

/**
 * `rate` is a playback-speed multiplier, so it shifts pitch. The two-state
 * toggles use it to get an "on" and an "off" out of a single asset.
 */
function play(name: SoundName, volume: number, rate = 1.0): void {
  const native = getNative();
  if (!prefs.sound || native === undefined) return;
  try {
    native.play(name, volume, rate);
  } catch (err) {
    console.warn('[feedback] sound failed:', err);
  }
}

/**
 * The pitch a toggle's "off" state is played at.
 *
 * A falling pitch is the near-universal read for "switched off" — it is what a
 * device powering down does, and nobody has to be taught it. A minor-third drop
 * is far enough to be unmistakable and close enough to still be the same sound,
 * which is what keeps the pair feeling like one control rather than two.
 */
const OFF_PITCH = 0.84;

function buzz(kind: HapticKind): void {
  const native = getNative();
  if (!prefs.vibration || native === undefined) return;
  try {
    native.vibrate(kind);
  } catch (err) {
    console.warn('[feedback] vibration failed:', err);
  }
}

/**
 * Demonstrate ONE channel, for the Settings switches.
 *
 * Deliberately not `billSaved()`: firing both channels means turning vibration
 * on also plays a sound, which makes the two switches look wired together. Each
 * switch demonstrates only itself.
 */
export function demoFeedback(channel: 'sound' | 'vibration'): void {
  if (channel === 'sound') play('save', 0.85);
  else buzz('success');
}

/**
 * The moments.
 *
 * Volumes are per-call rather than baked into the files so the relative balance
 * is visible in one place: `itemAdded` is a third the loudness of `deleted`,
 * because it fires ten times as often.
 */
export const feedback = {
  /** A bill was written to the database. The main event of the app. */
  billSaved(): void {
    play('save', 0.85);
    buzz('success');
  },

  /** Money came in. The best thing that happens here, and the only 3-note sound. */
  paymentRecorded(): void {
    play('payment', 0.9);
    buzz('success');
  },

  /**
   * A bill was settled OUTRIGHT by the full swipe — the balance went to zero in
   * one gesture, with no confirmation in between.
   *
   * The register bell, and the loudest thing in the app. It is doing real work
   * here rather than decorating: this is the only money action that commits
   * without a confirm sheet, so the sound IS the confirmation, and it has to be
   * unmistakable from across a counter. It also has to be instantly separable
   * from `paymentRecorded` — that one means "some money came in", this one means
   * "that account is now clear".
   */
  paidInFull(): void {
    play('kaching', 0.95);
    buzz('success');
  },

  /**
   * A line item was added to the draft.
   *
   * The most frequent action in the app — six of these can precede one save —
   * so it gets the quietest sound and the lightest buzz. It is meant to feel
   * like the click of a mechanical key, not like an announcement.
   */
  itemAdded(): void {
    play('tick', 0.5);
    buzz('light');
  },

  /**
   * Something was deleted or archived: a bill, a draft line, a running cost.
   *
   * The one deliberately abrupt moment. Deleting should feel like it cost
   * something, because unlike everything else here it usually cannot be undone.
   */
  deleted(): void {
    play('delete', 1.0);
    buzz('heavy');
  },

  /** An undo bar was taken up — the deletion is reversed. */
  undone(): void {
    play('undo', 0.7);
    buzz('medium');
  },

  /**
   * A backup file was written and handed to the share sheet.
   *
   * Reuses the payment sound rather than inventing a sixth: both mean "the
   * thing that protects you is done", and a sound the shop cannot name is
   * worse than one they already know.
   */
  backupDone(): void {
    play('payment', 0.75);
    buzz('success');
  },

  /**
   * Validation refused — no customer name, no rate, an empty bill.
   *
   * Vibration only. An error tone at a counter is heard by the customer too,
   * and announces a mistake that is nobody's business but the shopkeeper's.
   * The buzz reaches only the hand holding the tablet.
   */
  rejected(): void {
    buzz('error');
  },

  /**
   * The own-vehicle / hired-tempo switch, and the unloading charged / not
   * charged switch.
   *
   * Both states sound, because on a two-state control silence for one state
   * reads as a missed tap rather than as an answer. Same asset either way, the
   * "off" state pitched down — see OFF_PITCH.
   *
   * These two are the only toggles on the bill that change what the CUSTOMER is
   * charged, which is why they earn a sound at all. The mode and letterhead
   * pills next to them do not: they change what is offered, not what is owed.
   */
  vehicleToggled(own: boolean): void {
    play('tempo', 0.55, own ? 1.0 : OFF_PITCH);
    buzz('light');
  },

  labourToggled(charged: boolean): void {
    play('labour', 0.6, charged ? 1.0 : OFF_PITCH);
    buzz('light');
  },

  /**
   * The bill went to the printer.
   *
   * Fires when the print dialog is handed the PDF, not when paper appears — the
   * app cannot know the latter. So it confirms "sent to the printer", which is
   * the step the shopkeeper is waiting on before they look away.
   */
  printed(): void {
    play('print', 0.7);
    buzz('medium');
  },

  /** The bill was handed to the share sheet, on its way to WhatsApp. */
  shared(): void {
    play('share', 0.7);
    buzz('medium');
  },

  /**
   * The chart was asked to cover a different period.
   *
   * Quieter and lighter than the toggles beside it: this changes what you are
   * LOOKING at, not what the shop is charging anybody. The rising three-pip
   * shape is the one sound in the app that means "the picture redrew".
   */
  chartFiltered(): void {
    play('chart', 0.55);
    buzz('light');
  },
};
