#!/usr/bin/env python3
"""Music bed + SFX stems for the deep-sea short. Writes music.wav and sfx.wav; mix.py sets the levels (music and sfx at 50% of the voice)."""
import numpy as np, wave
SR = 48000; TOTAL = 1931; DUR = TOTAL / 30; N = int(DUR * SR)
rng = np.random.default_rng(23)
F = lambda f: f / 30
midi = lambda m: 440 * 2 ** ((m - 69) / 12)
def lp_fast(x, c):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 / (1 + (f / c) ** 4); return np.fft.irfft(X, len(x)).astype(np.float32)
def hp_fast(x, c):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X *= 1 - 1 / (1 + (f / c) ** 4); return np.fft.irfft(X, len(x)).astype(np.float32)
def place(buf, sig, t0, g=1.0):
    i = int(t0 * SR); j = min(N, i + len(sig))
    if 0 <= i < N and j > i: buf[i:j] += sig[: j - i] * g
def noise(d): return rng.standard_normal(int(d * SR)).astype(np.float32)
def echo(x, delay=0.42, fb=0.45, n=4):
    out = x.copy()
    for k in range(1, n + 1):
        s = int(delay * SR * k); 
        if s < len(x): out[s:] += x[:-s] * (fb ** k)
    return out

# ---------------- music: slow, dark pads + sparse glassy tones ----------------
music = np.zeros(N, np.float32); td = np.arange(N) / SR
def pad(m, dur, att=2.2):
    n = int(dur * SR); t = np.arange(n) / SR
    s = sum(a * np.sin(2 * np.pi * midi(m + o) * t * (1 + dt)) for o, a, dt in [(0, 1, 0), (0, 0.6, 0.002), (7, 0.45, 0), (12, 0.3, 0.001), (14, 0.18, 0)])
    return (s * np.minimum(1, t / att) * np.minimum(1, (dur - t) / 2.5)).astype(np.float32)
roots = [33, 31, 29, 28]
for k in range(int(DUR / 8) + 1): place(music, lp_fast(pad(roots[k % 4], 9.5), 900), k * 8.0, 0.35)
def glass(f, d=3.2):
    n = int(d * SR); t = np.arange(n) / SR
    return (sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * k) for m, a, k in [(1, 1, 1.6), (2.01, 0.35, 2.4), (3.02, 0.15, 3.5)]) * np.minimum(1, t / 0.01)).astype(np.float32)
scale = [69, 72, 74, 76, 79, 81]; tt = 2.0
while tt < 59.5:
    place(music, echo(glass(midi(scale[rng.integers(len(scale))] + (0 if tt > 12 else 12)))), tt, 0.16 if tt < 40 else 0.22); tt += rng.choice([1.9, 2.6, 3.4])
i0 = int(59.6 * SR); music[i0:] *= np.linspace(1, 0, N - i0) ** 3        # music falls away at "Artinya"
music += lp_fast(np.sin(2 * np.pi * 36 * td).astype(np.float32), 120) * 0.22 * np.minimum(1, td / 3)   # sub drone to the end

# ---------------- sfx ----------------
sfx = np.zeros(N, np.float32)
def bubble():
    d = rng.uniform(0.08, 0.2); n = int(d * SR); t = np.arange(n) / SR; f0 = rng.uniform(500, 1400)
    return (np.sin(2 * np.pi * np.cumsum(f0 * (1 + 2.2 * t / d)) / SR) * np.exp(-t * 22) * 0.5).astype(np.float32)
def whoosh(d=0.7):
    n = int(d * SR); t = np.arange(n) / SR; return (lp_fast(noise(d), 900) * np.sin(np.pi * t / d) ** 2 * 0.7).astype(np.float32)
def ping(f=1250):
    n = int(2.6 * SR); t = np.arange(n) / SR
    return echo((np.sin(2 * np.pi * f * t) * np.exp(-t * 3.2) * np.minimum(1, t / 0.004)).astype(np.float32), 0.55, 0.4, 3)[:n] * 0.6
def thump(f0=60, d=0.3, a=1.0):
    n = int(d * SR); t = np.arange(n) / SR; return (np.sin(2 * np.pi * f0 * t * (1 + 0.5 * np.exp(-t * 30))) * np.exp(-t * 14) * a).astype(np.float32)
def creak(d=0.9):
    n = int(d * SR); t = np.arange(n) / SR; f = 170 - 60 * t / d + 25 * np.sin(2 * np.pi * 13 * t)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.5 * np.sin(4 * np.pi * np.cumsum(f) / SR) + 0.25 * np.sin(6 * np.pi * np.cumsum(f) / SR)
    return (hp_fast(s.astype(np.float32), 120) * (0.5 + 0.5 * np.sin(2 * np.pi * 9 * t)) * np.sin(np.pi * t / d) * 0.5).astype(np.float32)
def twinkle():
    n = int(0.35 * SR); t = np.arange(n) / SR; f = rng.uniform(2400, 4200)
    return (np.sin(2 * np.pi * f * t) * np.exp(-t * 16) * 0.35).astype(np.float32)
def tick():
    n = int(0.06 * SR); t = np.arange(n) / SR; return (hp_fast(noise(0.06), 3000) * np.exp(-t * 90) * 0.6).astype(np.float32)
def rumble(d, c=140, g=3.0):
    n = int(d * SR); t = np.arange(n) / SR; return (lp_fast(noise(d), c) * g * np.minimum(1, t / 0.2) * np.exp(-t / (d * 0.6))).astype(np.float32)
def riser(d):
    n = int(d * SR); t = np.arange(n) / SR; x = lp_fast(noise(d), 500) * (t / d) ** 2 * 1.2
    return (x + np.sin(2 * np.pi * np.cumsum(40 + 50 * t / d) / SR) * (t / d) ** 2 * 0.6).astype(np.float32)

place(sfx, lp_fast(noise(DUR), 220) * 0.35, 0, 1.0)                                        # water body
hum = (np.sin(2 * np.pi * 92 * td) * 0.5 + lp_fast(noise(DUR), 300) * 0.8).astype(np.float32) * 0.16
gate = np.ones(N, np.float32); a, b = int(F(935) * SR), int(F(1319) * SR); gate[a:b] = 0; gate = np.convolve(gate, np.ones(2400) / 2400, "same").astype(np.float32)
sfx += hum * gate                                                                         # the sub's motor (absent in the trench diorama)
t = 0.2
while t < 15: place(sfx, bubble(), t, 0.5 * (1 - t / 18)); t += rng.uniform(0.15, 0.6)  # bubbles on the way down
place(sfx, whoosh(0.9), 0, 0.4)
for tf in (313, 935, 1097, 1290): place(sfx, ping(1250 if tf != 935 else 900), F(tf), 0.8)  # sonar pings
place(sfx, tick(), F(396), 1.2); place(sfx, thump(120, 0.4, 0.7), F(397), 0.6); place(sfx, rumble(0.8, 400, 1.0), F(398), 0.3)  # lamp on
for tf in rng.integers(520, 612, 22): place(sfx, twinkle(), F(int(tf)), 0.45)               # plankton lights up
place(sfx, rumble(2.2, 120, 1.2), F(616), 0.5); place(sfx, whoosh(1.2), F(660), 0.5)         # anglerfish
place(sfx, whoosh(1.0), F(727), 0.35)
t = 0.0
for k in range(12): place(sfx, ping(1700 + k * 150)[: int(0.8 * SR)], F(727) + t, 0.14); t += 0.16     # jelly shimmer
for k in range(8): place(sfx, thump(150, 0.18, 0.5), F(782 + k * 19.6), 0.4)                  # dumbo flaps
for tf in (935, 1012, 1097, 1179, 1319, 1423, 1583, 1822): place(sfx, whoosh(0.6), F(tf) - 0.1, 0.45)
place(sfx, riser(1.4), F(1186), 0.7); place(sfx, thump(40, 1.2, 0.8), F(1252), 0.6); place(sfx, rumble(2.0, 160, 1.6), F(1252), 0.5)   # Everest lands
for k in range(60):                                                                          # heartbeat, speeding up
    tf = 1319 + 100 * (k / 60) ** 0.8 * 1.0
    if tf > 1420: break
    place(sfx, thump(55, 0.22, 0.9), F(tf), 0.55); place(sfx, thump(48, 0.2, 0.6), F(tf) + 0.17, 0.4)
for tf, g in ((1338, 0.5), (1356, 0.6), (1374, 0.7), (1390, 0.9)): place(sfx, creak(), F(tf), g)   # hull creaks
place(sfx, hp_fast(noise(0.3), 800) * np.exp(-np.arange(int(0.3 * SR)) / SR * 18) * 0.9, F(1394), 0.5); place(sfx, thump(70, 0.5, 1.0), F(1394), 0.5)   # cup crunches
for tf in rng.integers(1440, 1570, 14): place(sfx, tick(), F(int(tf)), 0.5)                  # tiny clicks of life
place(sfx, riser(6.9), F(1583), 0.55)                                                        # vast dark: slow riser
place(sfx, thump(30, 3.0, 0.9), F(1895), 0.7); place(sfx, rumble(3.0, 90, 1.8), F(1895), 0.5)   # the eyes open
place(sfx, glass(midi(93), 2.4) * 0.5, F(1900), 0.5)

def save(name, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype(np.int16)
    with wave.open(name, "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
pk = lambda x: max(1e-6, float(np.abs(x).max()))
save("music.wav", music / pk(music) * 0.9); save("sfx.wav", sfx / pk(sfx) * 0.9)
print("stems ok", round(len(music) / SR, 2), "s")
