// src/features/launch/LaunchScreen.tsx
//
// The launch screen: three TMT rods rising, a cement sack dropping onto them
// from off the top of the screen, and a puff of dust where it lands.
//
// It covers the first moment of the app, which is not empty time — the database
// opens, migrations run, the first screens' queries are prefetched, and on the
// very first launch after upgrading, the whole AsyncStorage import happens
// behind this. Before, that was a blank screen with nothing to say whether the
// app was working.
//
// ⚠️ EVERYTHING HERE IS DRAWN, NOT DOWNLOADED. No stock photograph of rebar or a
// cement sack ships in this APK. Three reasons, in order of importance:
//   1. Licensing. This APK is handed to a shop over WhatsApp — that is
//      distribution, and someone else's photograph in it carries the same risk as
//      the copyrighted sounds we already refused (see tools/make_sounds.py).
//   2. A raster cannot animate at the joints. The rods rise independently, the
//      sack lands on top of them, and the dust comes off the point of impact.
//   3. Size. Five density buckets of two photographs against a few KB of paths.
//
// The rods are STEEL, not the app's indigo: TMT bar is blackish grey, and an
// indigo rod read as a chart. They are ribbed because those diagonal ribs are
// what make a steel merchant recognise the material instantly.
//
// ⚠️ Each piece is its own small <Svg> inside an Animated.View, NOT one <Svg>
// with animated <G>s. react-native-svg does not take `style` on a G, and
// animating SVG props at all rules out the native driver — which would put this
// whole animation on the JS thread during the one moment the JS thread is
// busiest (migrations, the import, the prefetch). Animating plain Views keeps it
// on the UI thread, where it stays smooth no matter how hard startup is working.

import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { BILL_HEADERS } from '../../core/config/rates';
import { AppText, easing, materials, palette, spacing, useReduceMotion } from '../../design';

export type LaunchScreenProps = {
  /** Startup work has finished. The screen still plays out its entrance first. */
  ready: boolean;
  /** Called once it has faded out and can be unmounted. */
  onFinished: () => void;
};

// ── Timing ───────────────────────────────────────────────────────────────────
//
// ⚠️ MIN_VISIBLE must stay LONGER than the entrance below, or the screen begins
// fading while the sack is still falling. The first build had 1,500ms against a
// ~1,100ms entrance and the shop reported not seeing it at all.

const ROD_DURATION = 620;
const ROD_STAGGER = 150;
const BAG_DURATION = 900;
/** Dust starts as the sack meets the rods, not when its bounce has finished. */
const DUST_DELAY = 380;
const DUST_DURATION = 700;
const WORD_DURATION = 520;

/** Rods (2 × stagger + duration) then the sack, plus a beat to read the name. */
const ENTRANCE = 2 * ROD_STAGGER + ROD_DURATION + BAG_DURATION;
const MIN_VISIBLE = ENTRANCE + 700;

// ── Stage ────────────────────────────────────────────────────────────────────

const STAGE_WIDTH = 280;
const STAGE_HEIGHT = 210;
const ROD_WIDTH = 28;
/** Every rod ends on the same floor; only the tops differ. */
const FLOOR = 176;

/** Left edge and top of each rod. Tallest in the middle. */
const RODS = [
  { left: 78, top: 66 },
  { left: 122, top: 38 },
  { left: 166, top: 72 },
];

const BAG = { left: 54, top: 100, width: 172, height: 78 };

/** Far enough above the stage that the sack enters from off-screen. */
const BAG_DROP_FROM = -(BAG.top + 260);

export function LaunchScreen({ ready, onFinished }: LaunchScreenProps) {
  const reduceMotion = useReduceMotion();

  // One driver per rod so they can be staggered, plus the sack, the dust, the
  // wordmark and the exit.
  const rods = useRef(RODS.map(() => new Animated.Value(0))).current;
  const bag = useRef(new Animated.Value(0)).current;
  const dust = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  const startedAt = useRef(Date.now()).current;

  useEffect(() => {
    // Under "remove animations" the scene is simply assembled. The screen still
    // shows — it is covering real work — it just does not move.
    if (reduceMotion) {
      rods.forEach(rod => rod.setValue(1));
      bag.setValue(1);
      word.setValue(1);
      return;
    }

    const animation = Animated.sequence([
      Animated.stagger(
        ROD_STAGGER,
        rods.map(rod =>
          Animated.timing(rod, {
            toValue: 1,
            duration: ROD_DURATION,
            // Overshoot and settle: steel dropped onto a stack rebounds.
            easing: easing.overshoot,
            useNativeDriver: true,
          }),
        ),
      ),
      Animated.parallel([
        Animated.timing(bag, {
          toValue: 1,
          duration: BAG_DURATION,
          easing: easing.drop,
          useNativeDriver: true,
        }),
        Animated.timing(dust, {
          toValue: 1,
          duration: DUST_DURATION,
          delay: DUST_DELAY,
          easing: easing.enter,
          useNativeDriver: true,
        }),
        Animated.timing(word, {
          toValue: 1,
          duration: WORD_DURATION,
          delay: DUST_DELAY,
          easing: easing.enter,
          useNativeDriver: true,
        }),
      ]),
    ]);

    animation.start();
    return () => animation.stop();
  }, [rods, bag, dust, word, reduceMotion]);

  // Leave only once BOTH the work is done and the entrance has played out.
  useEffect(() => {
    if (!ready) return;

    const remaining = Math.max(0, MIN_VISIBLE - (Date.now() - startedAt));
    const timer = setTimeout(() => {
      Animated.timing(fade, {
        toValue: 0,
        duration: 320,
        easing: easing.exit,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) onFinished();
      });
    }, remaining);

    return () => clearTimeout(timer);
  }, [ready, fade, onFinished, startedAt]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.fill, { opacity: fade }]}>
      <View style={styles.stage}>
        {RODS.map((rod, index) => (
          <Animated.View
            key={rod.left}
            style={[
              styles.piece,
              {
                left: rod.left,
                top: rod.top,
                opacity: rods[index],
                transform: [
                  {
                    translateY: rods[index].interpolate({
                      inputRange: [0, 1],
                      outputRange: [130, 0],
                    }),
                  },
                ],
              },
            ]}>
            <Rebar height={FLOOR - rod.top} />
          </Animated.View>
        ))}

        {/* Dust, under the sack so it reads as coming out from beneath it. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.piece,
            styles.dust,
            {
              opacity: dust.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0.5, 0] }),
              transform: [
                { scale: dust.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.35] }) },
              ],
            },
          ]}>
          <Dust />
        </Animated.View>

        {/* The sack falls in from off-screen and lands across the rods, the way
            one is thrown onto a stack. */}
        <Animated.View
          style={[
            styles.piece,
            {
              left: BAG.left,
              top: BAG.top,
              opacity: bag.interpolate({ inputRange: [0, 0.08, 1], outputRange: [0, 1, 1] }),
              transform: [
                {
                  translateY: bag.interpolate({
                    inputRange: [0, 1],
                    outputRange: [BAG_DROP_FROM, 0],
                  }),
                },
                // Settles the last couple of degrees as it lands, so it does not
                // come down perfectly square like a falling box.
                {
                  rotate: bag.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['-6deg', '0deg'],
                  }),
                },
              ],
            },
          ]}>
          <CementBag />
        </Animated.View>
      </View>

      <Animated.View
        style={{
          opacity: word,
          transform: [
            { translateY: word.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) },
          ],
        }}>
        <AppText variant="h1" center>
          {BILL_HEADERS[0]}
        </AppText>
        <AppText variant="body" tone="muted" center>
          Sariya · Cement · Hardware
        </AppText>
      </Animated.View>
    </Animated.View>
  );
}

/**
 * One length of TMT bar.
 *
 * A cylinder needs three values to stop reading as a flat rectangle: a body, a
 * highlight where the light runs down it, and a shadow along the far side. The
 * gradient does the first two; the ribs are the material's signature.
 */
function Rebar({ height }: { height: number }) {
  const ribs: number[] = [];
  // Inset top and bottom so no rib sits across a rounded cap.
  for (let y = 14; y < height - 12; y += 15) ribs.push(y);

  return (
    <Svg width={ROD_WIDTH} height={height}>
      <Defs>
        <LinearGradient id="steel" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={materials.steel.shadow} />
          <Stop offset="0.28" stopColor={materials.steel.body} />
          <Stop offset="0.44" stopColor={materials.steel.light} />
          <Stop offset="0.62" stopColor={materials.steel.body} />
          <Stop offset="1" stopColor={materials.steel.shadow} />
        </LinearGradient>
      </Defs>

      <Rect x={0} y={0} width={ROD_WIDTH} height={height} rx={ROD_WIDTH / 2} fill="url(#steel)" />

      {ribs.map(y => (
        <Line
          key={y}
          x1={3}
          y1={y + 6}
          x2={ROD_WIDTH - 3}
          y2={y}
          stroke={materials.steel.light}
          strokeOpacity={0.55}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
      ))}

      {/* The cut face at the top, which is what says "this is a length of bar
          standing on its end" rather than "this is a stripe". */}
      <Ellipse
        cx={ROD_WIDTH / 2}
        cy={7}
        rx={ROD_WIDTH / 2 - 2}
        ry={5}
        fill={materials.steel.light}
        opacity={0.9}
      />
    </Svg>
  );
}

/** A cement sack: kraft paper, a stitched top seam, and the printed band. */
function CementBag() {
  return (
    <Svg width={BAG.width} height={BAG.height}>
      <Defs>
        <LinearGradient id="kraft" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={materials.cement.light} />
          <Stop offset="0.55" stopColor={materials.cement.body} />
          <Stop offset="1" stopColor={materials.cement.shadow} />
        </LinearGradient>
      </Defs>

      {/* A filled sack is a pillow, not a rectangle: the corners are pulled in
          and the sides bulge. */}
      <Path
        d={`M2 18 Q2 5 18 3 L${BAG.width - 18} 3 Q${BAG.width - 2} 5 ${BAG.width - 2} 18
            L${BAG.width - 2} ${BAG.height - 16} Q${BAG.width - 2} ${BAG.height - 3} ${
              BAG.width - 18
            } ${BAG.height - 3}
            L18 ${BAG.height - 3} Q2 ${BAG.height - 3} 2 ${BAG.height - 16} Z`}
        fill="url(#kraft)"
        stroke={materials.cement.shadow}
        strokeWidth={1.5}
      />

      {/* The stitching across the top of a filled sack. */}
      <Line
        x1={20}
        y1={14}
        x2={BAG.width - 20}
        y2={14}
        stroke={materials.cement.shadow}
        strokeWidth={3}
        strokeDasharray="7 6"
        strokeLinecap="round"
      />

      {/* The printed band every cement bag carries, with the two rules that sit
          above and below the brand name on a real one. */}
      <Rect
        x={2}
        y={BAG.height / 2 - 8}
        width={BAG.width - 4}
        height={20}
        fill={materials.cement.print}
        opacity={0.92}
      />
      <Rect
        x={22}
        y={BAG.height / 2 + 17}
        width={BAG.width - 44}
        height={3}
        rx={1.5}
        fill={materials.cement.shadow}
      />
    </Svg>
  );
}

/** The puff thrown up where the sack meets the steel. */
function Dust() {
  return (
    <Svg width={STAGE_WIDTH} height={70}>
      <Ellipse cx={70} cy={44} rx={30} ry={13} fill={materials.cement.dust} />
      <Ellipse cx={140} cy={34} rx={44} ry={17} fill={materials.cement.dust} />
      <Ellipse cx={212} cy={45} rx={28} ry={12} fill={materials.cement.dust} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  fill: {
    backgroundColor: palette.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    // Above everything, including the navigator and its floating bar.
    zIndex: 10,
    elevation: 10,
  },
  stage: { width: STAGE_WIDTH, height: STAGE_HEIGHT },
  piece: { position: 'absolute' },
  dust: { left: 0, top: FLOOR - 34 },
});
