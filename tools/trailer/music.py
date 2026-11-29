#!/usr/bin/env python3
"""The trailer's music and sound effects, synthesised to fit the cue sheet.

    python3 tools/trailer/music.py <cues.json> <out.wav>

The cue sheet (written by build.mjs) says when each shot starts, which part
of the trailer it belongs to (its "act"), and when the effects fall. The
score follows the acts: a drone under the three warnings, a clock under the
hero, a pulse that grows through the tools and the montage, big slow chords
over the three missions, a stop for the gag, and a hit on the title.

120 beats a minute in D minor, so every cut (all multiples of half a second)
lands on a beat. Numpy only: every sound is built from sines and noise.
Nobody has listened to it. What can be checked without ears (levels, that
each part is there, that it does not clip) is printed at the end.
"""
import json
import sys
import wave

import numpy as np

SR = 48000
BEAT = 0.5
BAR = 4 * BEAT
rng = np.random.default_rng(2027)

cues = json.load(open(sys.argv[1]))
out_path = sys.argv[2]
TOTAL = cues['total']
N = int((TOTAL + 3) * SR)
mix = np.zeros((2, N))


def t_axis(dur):
    return np.arange(int(dur * SR)) / SR


def put(sig, at, gain=1.0, pan=0.0):
    """Lay a mono sound into the mix at a time (seconds), panned -1 (left) to 1 (right)."""
    i = int(round(at * SR))
    if i >= N or i < 0:
        return
    sig = sig[: N - i]
    a = (pan + 1) * np.pi / 4
    mix[0, i : i + len(sig)] += sig * gain * np.cos(a)
    mix[1, i : i + len(sig)] += sig * gain * np.sin(a)


def fade(sig, fin=0.005, fout=0.02):
    n = len(sig)
    a = min(n, int(fin * SR))
    b = min(n, int(fout * SR))
    env = np.ones(n)
    if a:
        env[:a] = np.linspace(0, 1, a)
    if b:
        env[-b:] *= np.linspace(1, 0, b)
    return sig * env


def saw(freq, dur, cutoff, cutoff_end=None, harmonics=28, detune=0.0):
    """A sawtooth built from its harmonics, each one faded out as it passes the cutoff (which may move)."""
    t = t_axis(dur)
    cut = np.linspace(cutoff, cutoff_end if cutoff_end else cutoff, len(t))
    y = np.zeros(len(t))
    for f0 in ([freq] if not detune else [freq * (1 - detune), freq * (1 + detune)]):
        for k in range(1, harmonics + 1):
            f = f0 * k
            if f > SR / 2.2:
                break
            y += np.sin(2 * np.pi * f * t + k) / k * (1 / (1 + (f / cut) ** 4))
    return y / (2 if detune else 1)


def noise(dur, lo, hi):
    """Noise between two frequencies."""
    n = int(dur * SR)
    spec = np.fft.rfft(rng.standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / SR)
    spec *= 1 / (1 + (lo / np.maximum(f, 1)) ** 6) / (1 + (f / hi) ** 6)
    y = np.fft.irfft(spec, n)
    return y / (np.abs(y).max() + 1e-9)


# ----------------------------------------------------------------- drums

def kick(weight=1.0):
    t = t_axis(0.32)
    f = 46 + 110 * np.exp(-t * 34)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 11) * weight


def snare():
    t = t_axis(0.22)
    return fade(noise(0.22, 900, 7000) * np.exp(-t * 22) * 0.7 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 30) * 0.5)


def hat(openness=0.0):
    d = 0.05 + 0.12 * openness
    t = t_axis(d)
    return fade(noise(d, 6500, 14000) * np.exp(-t * (70 - 45 * openness)), 0.001, 0.01)


def tick():
    t = t_axis(0.06)
    return np.sin(2 * np.pi * 1900 * t) * np.exp(-t * 90) + noise(0.06, 3000, 9000) * np.exp(-t * 140) * 0.4


# --------------------------------------------------------------- effects

def boom():
    """The hit on a cut: a falling sub, a thud of noise and a low brass-like stab."""
    t = t_axis(2.6)
    f = 34 + 46 * np.exp(-t * 5)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.7)
    thud = noise(2.6, 40, 900) * np.exp(-t * 9) * 0.8
    stab = saw(73.42, 2.6, 900, 160, detune=0.006) * np.exp(-t * 2.4) * 0.5
    return fade(sub + thud + stab, 0.002, 0.3)


def powerdown():
    """A machine switching off: a tone running down, as in the game."""
    t = t_axis(0.85)
    f = 60 + 520 * np.exp(-t * 4.2)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph)) * np.exp(-t * 2.2)
    return fade(y + noise(0.85, 200, 2500) * np.exp(-t * 7) * 0.2, 0.004, 0.2)


def clink():
    """A paperclip landing."""
    t = t_axis(0.3)
    y = sum(np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, d in ((3120, 26), (4710, 34), (6240, 44), (8350, 60)))
    return fade(y / 4 + noise(0.3, 5000, 12000) * np.exp(-t * 90) * 0.25, 0.001, 0.05)


def alarm():
    """Two notes, back and forth: the alarm going up."""
    y = np.zeros(int(0.8 * SR))
    for n in range(3):
        t = t_axis(0.2)
        f = 880 if n % 2 == 0 else 660
        y[int(n * 0.24 * SR) : int(n * 0.24 * SR) + len(t)] += fade(np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * 2 * f * t), 0.012, 0.05)
    return y


def riser(dur):
    """Noise and a tone climbing into the next cut."""
    t = t_axis(dur)
    k = t / dur
    f = 110 * 2 ** (k * 2.4)
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.35
    n = int(dur * SR)
    hiss = np.zeros(n)
    # Noise whose band climbs: overlapping slices, each brighter than the last, stopping short of the harsh top.
    for s in range(6):
        a = int(n * s / 6)
        b = int(n * min(1, (s + 1.6) / 6))
        seg = noise((b - a) / SR, 250 * 1.45 ** s, 750 * 1.45 ** s)
        hiss[a : a + len(seg)] += fade(seg, 0.2 * dur / 6, 0.2 * dur / 6)
    return fade((tone + hiss * 0.4) * k ** 2, 0.01, 0.01)


# ------------------------------------------------------------------ notes

D1, G1, A1, Bb1, C2, D2, F2, A2 = 36.71, 49.0, 55.0, 58.27, 65.41, 73.42, 87.31, 110.0
NOTE = {'D': 146.83, 'E': 164.81, 'F': 174.61, 'G': 196.0, 'A': 220.0, 'Bb': 233.08, 'C': 261.63}
# i - VI - III - VII: a bar each.
CHORDS = [(D2, ('D', 'F', 'A')), (Bb1, ('Bb', 'D', 'F')), (F2, ('F', 'A', 'C')), (C2, ('C', 'E', 'G'))]


def bass_note(freq, dur, bright):
    t = t_axis(dur)
    return fade(saw(freq, dur, 240 + 900 * bright, 120, harmonics=14) * np.exp(-t * (5 - 2 * bright)), 0.004, 0.03)


def pluck(freq, dur, bright):
    t = t_axis(dur)
    return fade(saw(freq, dur, 700 + 3200 * bright, 500, harmonics=18, detune=0.004) * np.exp(-t * 14), 0.002, 0.02)


def pad(freqs, dur, bright=0.5, swell=0.4):
    """A held chord."""
    t = t_axis(dur)
    y = sum(saw(f, dur, 500 + 1500 * bright, harmonics=10, detune=0.005) for f in freqs) / len(freqs)
    env = np.minimum(1, t / max(swell, 1e-3)) * np.minimum(1, (dur - t) / 0.5)
    return y * env * (0.85 + 0.15 * np.sin(2 * np.pi * 0.31 * t))


# ---------------------------------------------------------- the sections

acts = {}
for s in cues['shots']:
    a = acts.setdefault(s['act'], [s['start'], s['start'] + s['seconds']])
    a[1] = s['start'] + s['seconds']


def drone(start, end, level, bright=0.2):
    dur = end - start
    t = t_axis(dur)
    y = saw(D1, dur, 150 + 300 * bright, harmonics=8, detune=0.004) * 0.9 + saw(D2, dur, 220 + 500 * bright, harmonics=6, detune=0.006) * 0.5
    y *= 0.8 + 0.2 * np.sin(2 * np.pi * 0.11 * t)
    env = np.minimum(1, t / 2.5) * np.minimum(1, (dur - t) / 1.2)
    put(y * env, start, level)
    # Something thin and uneasy far above it.
    air = (np.sin(2 * np.pi * 587.33 * t) + np.sin(2 * np.pi * 880.0 * t + 1) * 0.6) * (0.5 + 0.5 * np.sin(2 * np.pi * 0.07 * t)) ** 2
    put(air * env, start, level * 0.06, pan=0.3)


def heartbeat(start, end, level):
    b = start
    while b < end - 0.2:
        put(kick(0.9), b, level)
        put(kick(0.6), b + 0.28, level * 0.7)
        b += BAR


def groove(start, end, energy0, energy1, snares=False, arp=True, half=False):
    """The pulse: kick, bass, hats, an arpeggio; `energy` (0..1) grows from one end to the other."""
    bars = int(round((end - start) / BAR))
    for bar in range(bars):
        e = energy0 + (energy1 - energy0) * (bar / max(1, bars - 1))
        root, tones = CHORDS[bar % 4]
        t0 = start + bar * BAR
        for beat in range(4):
            tb = t0 + beat * BEAT
            if tb >= end:
                break
            if not half or beat in (0,):
                put(kick(), tb, 0.55 + 0.25 * e)
            if snares and beat in ((2,) if half else (1, 3)):
                put(snare(), tb, 0.3 + 0.25 * e, pan=0.1)
            # Bass: eighths, or one long note when the time is halved.
            if half:
                if beat == 0:
                    put(bass_note(root, BAR * 0.95, 0.3), tb, 0.5)
            else:
                for n in range(2):
                    put(bass_note(root * (2 if (beat == 3 and n == 1) else 1), BEAT / 2 * 0.95, e), tb + n * BEAT / 2, 0.4 + 0.15 * e)
            # Hats on the off-beats, sixteenths once things get going.
            put(hat(0.3), tb + BEAT / 2, 0.1 + 0.12 * e, pan=-0.3)
            if e > 0.55:
                put(hat(), tb + BEAT / 4, 0.07 * e, pan=0.35)
                put(hat(), tb + 3 * BEAT / 4, 0.07 * e, pan=0.35)
        if arp:
            order = [0, 1, 2, 1, 0, 2, 1, 2] if e < 0.6 else [0, 1, 2, 0, 1, 2, 1, 0]
            for n in range(16 if e > 0.35 else 8):
                step = BAR / (16 if e > 0.35 else 8)
                f = NOTE[tones[order[n % 8]]] * (2 if (n // 8) % 2 == 0 else 4) * (1 if e < 0.75 else 1)
                put(pluck(f, step * 1.8, e), t0 + n * step, 0.07 + 0.12 * e, pan=0.5 * np.sin(n * 1.3))


if 'cold' in acts:
    a, b = acts['cold']
    drone(a, b + 1.0, 0.5)
    heartbeat(a + 1.0, b, 0.55)
    rain = noise(b - a + 2, 1500, 9000) * np.minimum(1, t_axis(b - a + 2) / 3) * np.minimum(1, (b - a + 2 - t_axis(b - a + 2)) / 2)
    put(rain, a, 0.035, pan=-0.2)
    put(noise(b - a + 2, 2500, 11000) * np.minimum(1, t_axis(b - a + 2) / 3) * np.minimum(1, (b - a + 2 - t_axis(b - a + 2)) / 2), a, 0.03, pan=0.3)

if 'hero' in acts:
    a, b = acts['hero']
    put(boom(), a, 0.8)
    drone(a, b, 0.3, bright=0.35)
    # A clock: one tick a beat, a little louder each time.
    n = 0
    while a + 1.0 + n * BEAT < b:
        put(tick(), a + 1.0 + n * BEAT, 0.12 + 0.012 * n, pan=0.25 if n % 2 else -0.25)
        n += 1

if 'tools' in acts:
    a, b = acts['tools']
    put(boom(), a, 0.7)
    groove(a, b, 0.15, 0.6)

if 'montage' in acts:
    a, b = acts['montage']
    groove(a, b, 0.7, 1.0, snares=True)

if 'world' in acts:
    a, b = acts['world']
    groove(a, b, 0.6, 0.8, snares=True, arp=False, half=True)
    bars = int(np.ceil((b - a) / BAR))
    for bar in range(bars):
        root, tones = CHORDS[bar % 4]
        d = min(BAR, b - (a + bar * BAR))
        if d > 0.3:
            put(pad([NOTE[x] for x in tones] + [NOTE[tones[0]] * 2], d, bright=0.6 + 0.08 * bar), a + bar * BAR, 0.34, pan=-0.15)
            put(pad([NOTE[x] * 2 for x in tones], d, bright=0.4), a + bar * BAR, 0.14, pan=0.25)

if 'spotted' in acts:
    a, b = acts['spotted']
    # Everything stops; a breath; then the alarm (laid in below) and a run.
    drone(a, b, 0.22, bright=0.1)
    spot = next((h['t'] for h in cues['hits'] if h['kind'] == 'alarm'), a + 1.5)
    tb = np.ceil(spot / BEAT) * BEAT + BEAT
    n = 0
    while tb + n * BEAT / 2 < b:
        put(kick(0.8), tb + n * BEAT / 2, 0.5)
        put(bass_note(D2 if n % 8 < 6 else F2, BEAT / 2 * 0.9, 0.8), tb + n * BEAT / 2, 0.42)
        if n % 2:
            put(hat(0.2), tb + n * BEAT / 2, 0.14)
        n += 1
    # (No sweep into the title here: it sat on his line. The title's own hit is entrance enough.)

if 'title' in acts:
    a, b = acts['title']
    hit = next((h['t'] for h in cues['hits'] if h['kind'] == 'boom' and h['t'] >= a), a + 0.6)
    dur = b - hit
    # D minor with the ninth, held under the logo and let go slowly.
    chord = pad([NOTE['D'], NOTE['F'], NOTE['A'], NOTE['E'] * 2, NOTE['D'] * 2], dur, bright=0.75, swell=0.05)
    t = t_axis(dur)
    put(chord * np.exp(-t * 0.16), hit, 0.42, pan=-0.1)
    put(pad([NOTE['D'] / 2, NOTE['A'] / 2], dur, bright=0.3, swell=0.05) * np.exp(-t * 0.12), hit, 0.4)
    put(saw(D1, dur, 160, harmonics=6) * np.exp(-t * 0.25), hit, 0.5)
    # A slow heartbeat to the end.
    k = hit + 2 * BAR
    while k < b - 2:
        put(kick(0.9), k, 0.4)
        put(kick(0.6), k + 0.28, 0.28)
        k += BAR

# Effects named in the cue sheet. The riser runs into the next shot.
starts = sorted(s['start'] for s in cues['shots']) + [TOTAL]
for h in cues['hits']:
    kind, at = h['kind'], h['t']
    if kind == 'boom':
        put(boom(), at, 0.75)
    elif kind == 'powerdown':
        put(powerdown(), at, 0.3, pan=0.1)
    elif kind == 'clink':
        put(clink(), at, 0.22, pan=-0.15)
    elif kind == 'alarm':
        put(alarm(), at, 0.15)
    elif kind == 'riser':
        end = next(x for x in starts if x > at + 0.3)
        put(riser(end - at), at, 0.26)

# ------------------------------------------------------------- write it

mix = mix[:, : int((TOTAL + 0.5) * SR)]
peak = np.abs(mix).max()
mix *= 0.72 / peak
# A gentle ceiling, so the hits do not own all the headroom.
mix = np.tanh(mix * 1.5) / np.tanh(1.5) * 0.8
with wave.open(out_path, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((np.clip(mix.T, -1, 1) * 32767).astype('<i2').tobytes())


def level(a, b):
    seg = mix[:, int(a * SR) : int(b * SR)]
    return 20 * np.log10(np.sqrt((seg ** 2).mean()) + 1e-9)


print(f'  music: {TOTAL:.1f}s, peak {20 * np.log10(np.abs(mix).max()):.1f} dBFS')
for name, (a, b) in acts.items():
    print(f'    {name:8s} {a:5.1f}-{b:5.1f}s   {level(a, b):6.1f} dB RMS')
