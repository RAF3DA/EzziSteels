#!/usr/bin/env python3
"""
Generates the app's UI sounds into android/app/src/main/res/raw/.

Why a generator rather than five checked-in binaries: these are *designed*
sounds, and a shop counter is a specific acoustic environment. Being able to
say "the delete is too harsh, soften the crumple" and re-run this beats hunting
for a replacement clip. Every sound here is synthesised from scratch, so there
is no third-party audio in the APK and nothing to licence.

Deliberately NOT a copy of macOS's trash sound, which is Apple's asset. This is
the same *idea* — paper crumpling as it drops into the bin — built from noise
and filters.

    python tools/make_sounds.py

Pure standard library. 44.1 kHz, mono, 16-bit PCM — SoundPool plays WAV with no
decode step, which is what keeps a UI click feeling instant.
"""

import math
import os
import random
import struct
import wave

SAMPLE_RATE = 44100
OUT_DIR = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "..", "android", "app", "src", "main", "res", "raw",
)

# Fixed seed: re-running must produce byte-identical files, or every build shows
# a spurious diff on five binaries.
random.seed(20260811)


# ---------------------------------------------------------------- primitives

def silence(duration):
    return [0.0] * int(SAMPLE_RATE * duration)


def noise(n):
    return [random.uniform(-1.0, 1.0) for _ in range(n)]


def low_pass(samples, cutoff_hz):
    """One-pole low-pass. Cutoff may be a number or a per-sample callable."""
    out = [0.0] * len(samples)
    prev = 0.0
    for i, x in enumerate(samples):
        fc = cutoff_hz(i / len(samples)) if callable(cutoff_hz) else cutoff_hz
        alpha = 1.0 - math.exp(-2.0 * math.pi * fc / SAMPLE_RATE)
        prev += alpha * (x - prev)
        out[i] = prev
    return out


def high_pass(samples, cutoff_hz):
    """One-pole high-pass — strips rumble so a click reads as a click."""
    rc = 1.0 / (2.0 * math.pi * cutoff_hz)
    dt = 1.0 / SAMPLE_RATE
    a = rc / (rc + dt)
    out = [0.0] * len(samples)
    prev_in = 0.0
    prev_out = 0.0
    for i, x in enumerate(samples):
        prev_out = a * (prev_out + x - prev_in)
        prev_in = x
        out[i] = prev_out
    return out


def tone(freq, duration, attack=0.005, release=None, harmonic=0.0):
    """
    A sine with a soft attack and an exponential tail.

    `harmonic` adds a quiet octave above. A pure sine on a small tablet speaker
    sounds thin and slightly cheap; a touch of second harmonic gives it a body
    that survives the speaker.
    """
    n = int(SAMPLE_RATE * duration)
    release = release if release is not None else duration * 0.6
    attack_n = max(1, int(SAMPLE_RATE * attack))
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        s = math.sin(2.0 * math.pi * freq * t)
        if harmonic > 0.0:
            s += harmonic * math.sin(4.0 * math.pi * freq * t)
            s /= 1.0 + harmonic
        env = i / attack_n if i < attack_n else math.exp(-(t - attack) / release)
        out[i] = s * env
    return out


def horn(freqs, duration, attack=0.018, release=None, partials=6, cutoff=2600.0):
    """
    A harmonically rich tone — the timbre of a small truck horn.

    A horn is not a sine: it is a reed driving a resonant tube, which produces a
    strong harmonic series. Summing partials at 1/n amplitude and rolling the top
    off with a low-pass gets close enough to read as "vehicle" in 160 ms.

    `attack` is deliberately slow for a horn. Air has to get moving; a horn that
    starts instantly sounds like a beep instead.
    """
    n = int(SAMPLE_RATE * duration)
    release = release if release is not None else duration * 0.5
    attack_n = max(1, int(SAMPLE_RATE * attack))
    out = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        s = 0.0
        for f in freqs:
            for k in range(1, partials + 1):
                s += math.sin(2.0 * math.pi * f * k * t) / k
        env = i / attack_n if i < attack_n else math.exp(-(t - attack) / release)
        out[i] = s * env
    return low_pass(out, cutoff)


def mix(*layers):
    """Sum layers of differing length, padding to the longest."""
    n = max(len(layer) for layer in layers)
    out = [0.0] * n
    for layer in layers:
        for i, v in enumerate(layer):
            out[i] += v
    return out


def sequence(*parts):
    out = []
    for part in parts:
        out.extend(part)
    return out


def fade_out(samples, duration=0.012):
    """
    Every sound ends on a fade.

    Without it the waveform stops mid-cycle and the speaker produces an audible
    click on the cut — which on a delete sound reads as a glitch in the app.
    """
    n = min(len(samples), int(SAMPLE_RATE * duration))
    for i in range(n):
        samples[len(samples) - n + i] *= 1.0 - (i / n)
    return samples


def normalise(samples, peak):
    """
    Scale to an absolute peak rather than a fixed gain.

    These are counter-side sounds competing with a shop, not headphone audio:
    loud enough to confirm, never loud enough to make anyone look up.
    """
    high = max(abs(s) for s in samples) or 1.0
    return [s * (peak / high) for s in samples]


def write_wav(name, samples):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.normpath(os.path.join(OUT_DIR, name + ".wav"))
    frames = b"".join(
        struct.pack("<h", max(-32768, min(32767, int(s * 32767)))) for s in samples
    )
    with wave.open(path, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(SAMPLE_RATE)
        f.writeframes(frames)
    print(f"  {name}.wav  {len(samples) / SAMPLE_RATE * 1000:5.0f} ms  {len(frames) // 1024:3d} KB")


# ------------------------------------------------------------------- sounds

def make_delete():
    """
    Paper crumpling into a bin.

    Two layers, because a crumple alone sounds like static and a whoosh alone
    sounds like wind:

      · GRAINS — a crumple is not one event, it is dozens of tiny snaps as
        fibres give way. Modelled as ~90 sharp exponential decays scattered
        over the first 180 ms, band-passed to the papery 900 Hz–7 kHz range.
        The scatter is weighted towards the start so it front-loads, the way
        a real crumple does.

      · WHOOSH — noise through a low-pass whose cutoff sweeps 4 kHz down to
        350 Hz. The falling cutoff is what makes it read as going *away* from
        you and downward, into the bin, rather than just being a hiss.
    """
    duration = 0.30
    n = int(SAMPLE_RATE * duration)

    env = [0.0] * n
    for _ in range(90):
        # Bias towards the start: cubing a uniform keeps most grains early.
        start = int(random.random() ** 3 * SAMPLE_RATE * 0.18)
        decay = random.uniform(0.003, 0.018)
        amp = random.uniform(0.25, 1.0)
        for i in range(start, min(n, start + int(SAMPLE_RATE * decay * 6))):
            env[i] += amp * math.exp(-((i - start) / SAMPLE_RATE) / decay)

    grains = [x * e for x, e in zip(noise(n), env)]
    grains = low_pass(high_pass(grains, 900.0), 7000.0)
    grains = normalise(grains, 1.0)

    swell = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        # Swell in over 60 ms, then decay — the sound of it leaving your hand.
        swell[i] = min(1.0, t / 0.06) * math.exp(-t / 0.10)
    whoosh = [x * e for x, e in zip(noise(n), swell)]
    whoosh = low_pass(whoosh, lambda p: 4000.0 * math.exp(-2.4 * p) + 350.0)
    whoosh = high_pass(whoosh, 200.0)
    whoosh = normalise(whoosh, 0.55)

    return fade_out(normalise(mix(grains, whoosh), 0.62), 0.03)


def make_save():
    """
    Two rising notes — D5 to A5, a perfect fifth.

    A fifth is the most unambiguously "resolved, fine, done" interval there is,
    and rising means completed rather than dismissed. Overlapped slightly so it
    lands as one gesture, not two beeps.
    """
    first = tone(587.33, 0.13, attack=0.004, release=0.055, harmonic=0.22)
    second = tone(880.00, 0.20, attack=0.004, release=0.085, harmonic=0.18)
    gap = silence(0.070)
    return fade_out(normalise(mix(first, sequence(gap, second)), 0.42))


def make_payment():
    """
    Three rising notes — E5, G5, C6.

    Money coming in is the best thing that happens in this app, so it gets the
    only three-note sound and the only one that lands on an octave-ish arrival.
    Distinct from `save` on purpose: the shop should be able to tell from the
    next room whether that was a bill written or a debt cleared.
    """
    a = tone(659.25, 0.11, attack=0.003, release=0.045, harmonic=0.25)
    b = tone(783.99, 0.11, attack=0.003, release=0.045, harmonic=0.25)
    c = tone(1046.50, 0.24, attack=0.003, release=0.105, harmonic=0.20)
    return fade_out(
        normalise(
            mix(a, sequence(silence(0.058), b), sequence(silence(0.116), c)),
            0.44,
        )
    )


def make_tick():
    """
    Adding a line item — the sound fired most often, so it is the quietest.

    A soft filtered click with a whisper of 1 kHz pitch. At 40 ms it registers
    as texture under the thumb rather than as a noise, which is what you want
    when a shopkeeper adds six items to one bill.
    """
    n = int(SAMPLE_RATE * 0.040)
    env = [math.exp(-(i / SAMPLE_RATE) / 0.008) for i in range(n)]
    click = [x * e for x, e in zip(noise(n), env)]
    click = low_pass(high_pass(click, 600.0), 4500.0)
    ping = [
        math.sin(2.0 * math.pi * 1000.0 * (i / SAMPLE_RATE)) * env[i] * 0.5
        for i in range(n)
    ]
    return fade_out(normalise(mix(click, ping), 0.22), 0.008)


def make_undo():
    """
    `save` played backwards in pitch — A5 down to D5.

    Falling is the universal "went back" gesture, and reusing the same two
    notes ties it to the action it reverses instead of introducing a new idea.
    """
    first = tone(880.00, 0.11, attack=0.004, release=0.045, harmonic=0.18)
    second = tone(587.33, 0.18, attack=0.004, release=0.075, harmonic=0.22)
    return fade_out(normalise(mix(first, sequence(silence(0.062), second)), 0.36))


def make_tempo():
    """
    The own-vehicle / hired-tempo switch. A brief two-tone truck horn.

    "Tempo" is the shop's own word for the small goods truck, and a horn is the
    one sound that means *vehicle* to everyone without explanation. Eb4 + G4 — a
    major third, which is the interval most real multi-tone horns use.

    Played at two pitches by the caller: normal for Own, lower for Hired. One
    asset covers both states, and the pitch drop is already how people read
    "turned off".

    Kept to 160 ms and a low peak. This fires on a toggle a shopkeeper may hit
    several times per bill, so it has to be a blip, not an announcement.
    """
    return fade_out(normalise(horn([311.13, 392.00], 0.16, release=0.055), 0.40))


def make_labour():
    """
    The unloading charged / not charged switch. A muted thud.

    Labour here is men lifting bars and cement bags off a truck bed, so the
    sound is a weight being set down: a low damped sine with a soft impact
    transient on top. No pitch, no melody — this is the only sound in the app
    that is a *thump*, which is what keeps it distinct from the toggle above it.
    """
    n = int(SAMPLE_RATE * 0.13)
    body = [
        math.sin(2.0 * math.pi * 104.0 * (i / SAMPLE_RATE))
        * math.exp(-(i / SAMPLE_RATE) / 0.030)
        for i in range(n)
    ]
    # The impact: a very short noise transient, low-passed so it reads as a
    # padded thud rather than a click on a hard surface.
    impact_n = int(SAMPLE_RATE * 0.020)
    impact = [
        x * math.exp(-(i / SAMPLE_RATE) / 0.005)
        for i, x in enumerate(noise(impact_n))
    ]
    impact = low_pass(impact, 1200.0)
    return fade_out(normalise(mix(body, normalise(impact, 0.5)), 0.42), 0.015)


def make_print():
    """
    Sending a bill to the printer. Stepper chatter over a motor hum.

    The shop prints to a small-format printer whose defining sound is the
    carriage stepping — a rapid train of tiny clicks. Eight of them at 38 ms,
    over a rough low hum for the motor. Recognisable as "printing" the moment it
    starts, which is the point: it confirms the bill went to the machine even if
    the shopkeeper has already looked away.
    """
    duration = 0.34
    n = int(SAMPLE_RATE * duration)

    steps = [0.0] * n
    for k in range(8):
        start = int(SAMPLE_RATE * (0.020 + k * 0.038))
        for i in range(start, min(n, start + int(SAMPLE_RATE * 0.010))):
            steps[i] += math.exp(-((i - start) / SAMPLE_RATE) / 0.0018)
    clicks = [x * e for x, e in zip(noise(n), steps)]
    clicks = low_pass(high_pass(clicks, 1500.0), 6500.0)
    clicks = normalise(clicks, 1.0)

    # Motor: a low buzz that fades in and out around the stepping.
    motor = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        env = min(1.0, t / 0.03) * min(1.0, max(0.0, (duration - t) / 0.09))
        # Two close low partials beat against each other, which is what gives a
        # small motor its rough, unsteady character.
        motor[i] = (math.sin(2.0 * math.pi * 82.0 * t) + 0.6 * math.sin(2.0 * math.pi * 121.0 * t)) * env
    motor = normalise(motor, 0.30)

    return fade_out(normalise(mix(clicks, motor), 0.50), 0.02)


def make_share():
    """
    Sharing the bill to WhatsApp. A rising "sent" whoosh.

    NOT WhatsApp's own sound, which is Meta's asset and cannot ship in a
    distributed APK. This is the idea rather than the recording: noise through a
    low-pass whose cutoff sweeps UP 400 Hz -> 5 kHz, so it reads as leaving and
    going away — the exact inverse of `delete`, whose cutoff falls. A short high
    tone at the tail lands it as delivered rather than merely departed.
    """
    n = int(SAMPLE_RATE * 0.24)
    swell = [0.0] * n
    for i in range(n):
        t = i / SAMPLE_RATE
        swell[i] = min(1.0, t / 0.05) * math.exp(-t / 0.075)
    whoosh = [x * e for x, e in zip(noise(n), swell)]
    whoosh = low_pass(whoosh, lambda p: 400.0 + 4600.0 * p)
    whoosh = high_pass(whoosh, 400.0)
    whoosh = normalise(whoosh, 0.55)

    arrival = sequence(silence(0.150), tone(1318.51, 0.14, attack=0.003, release=0.050, harmonic=0.18))
    return fade_out(normalise(mix(whoosh, normalise(arrival, 0.5)), 0.45))


def make_chart():
    """
    Changing what the chart covers. Three tiny ascending pips.

    Bars appearing left to right, in sound: 700 → 900 → 1150 Hz, ~30 ms each,
    overlapping just enough to read as one gesture rather than three beeps. It
    has to be distinct from `tick` (one click) and `share` (a whoosh), because
    all three are short and quiet — the ascending SHAPE is what separates it.

    Quiet and brief: this fires on a filter tap that the shop may hit repeatedly
    while comparing periods.
    """
    pips = [
        sequence(silence(0.000), tone(698.46, 0.09, attack=0.002, release=0.028, harmonic=0.2)),
        sequence(silence(0.038), tone(880.00, 0.09, attack=0.002, release=0.028, harmonic=0.2)),
        sequence(silence(0.076), tone(1174.66, 0.13, attack=0.002, release=0.045, harmonic=0.18)),
    ]
    return fade_out(normalise(mix(*pips), 0.34))


def make_kaching():
    """
    ⚠️ NO LONGER SHIPPED, and deliberately absent from SOUNDS below.

    The user supplied their own recording, which now lives at
    `res/raw/kaching.mp3`. Two files with the same stem in res/raw is a
    duplicate-resource build error, so this must NOT be regenerated while that
    file is there — delete `kaching.mp3` first if you ever want the synthesised
    one back. Kept because it is the only sound here that could be restored
    without a licensing question; see the note in CLAUDE.md.

    ---

    The cash register. A metallic strike, then a bell ringing over it.

    Fired only by the full swipe that settles a bill outright — the one gesture
    in the app that takes a debt to zero with no confirmation — so it is allowed
    to be the most theatrical sound here. `payment` stays a restrained three-note
    figure because it fires whenever ANY amount is recorded; this one marks a
    whole account being cleared, and the two must not be confusable.

    Synthesised rather than sampled, like every other sound in this file: a real
    cash-register recording is somebody's copyrighted asset and this APK is
    handed out over WhatsApp — the same reason the macOS trash sound and the
    WhatsApp chime were rebuilt rather than shipped (see make_delete and
    make_share).

    Two parts, because "ka-ching" is genuinely two events:

      ka    — a 45 ms filtered noise burst: the drawer mechanism letting go.
      ching — INHARMONIC partials over C6. This is the whole trick: a bell's
              overtones are not whole multiples of its fundamental, and that is
              what makes struck metal sound like metal instead of like a flute.
              The 1.19 (minor third) and 1.5 (fifth) ratios are what give it the
              shimmer; a harmonic stack at 2x/3x would just sound like an organ.
    """
    # "ka" — the strike. Band-passed to the wood-and-metal range so it reads as
    # a mechanism rather than as a hiss.
    n_hit = int(SAMPLE_RATE * 0.045)
    hit_env = [math.exp(-(i / SAMPLE_RATE) / 0.009) for i in range(n_hit)]
    hit = [x * e for x, e in zip(noise(n_hit), hit_env)]
    hit = low_pass(high_pass(hit, 900.0), 6500.0)

    # "ching" — (ratio, amplitude, decay seconds). Higher partials decay fastest,
    # which is what a real bell does and what stops the tail turning shrill.
    base = 1046.50
    partials = [
        (1.00, 1.00, 0.52),
        (1.19, 0.62, 0.40),
        (1.50, 0.45, 0.32),
        (2.00, 0.30, 0.24),
        (2.67, 0.18, 0.17),
        (3.42, 0.10, 0.12),
    ]
    n_bell = int(SAMPLE_RATE * 0.60)
    bell = [0.0] * n_bell
    for ratio, amp, decay in partials:
        freq = base * ratio
        step = 2.0 * math.pi * freq / SAMPLE_RATE
        for i in range(n_bell):
            bell[i] += amp * math.sin(step * i) * math.exp(-(i / SAMPLE_RATE) / decay)

    # 4 ms attack. Starting a bell at full amplitude puts a click in front of it,
    # and there is already a strike doing that job.
    attack = int(SAMPLE_RATE * 0.004)
    for i in range(attack):
        bell[i] *= i / attack

    # The bell enters 30 ms in — late enough to be a second event, early enough
    # that the two still read as one gesture.
    return fade_out(normalise(mix(hit, sequence(silence(0.030), bell)), 0.50))


SOUNDS = {
    "delete": make_delete,
    "save": make_save,
    "payment": make_payment,
    "tick": make_tick,
    "undo": make_undo,
    "tempo": make_tempo,
    "labour": make_labour,
    "print": make_print,
    "share": make_share,
    "chart": make_chart,
    # "kaching" is NOT here on purpose — it is a supplied `res/raw/kaching.mp3`,
    # not a generated wav. Re-adding it collides with that file. See make_kaching.
}


if __name__ == "__main__":
    print(f"writing to {os.path.normpath(OUT_DIR)}")
    for name, build in SOUNDS.items():
        write_wav(name, build())
    print("done")
