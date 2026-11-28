#!/usr/bin/env python3
"""mix.py voice.mp3 music.wav sfx.wav  -> mix_raw.wav
Music = 50% of the voice's gated RMS (-6.0 dB). SFX = 50% (-6 dB, measured over its active blocks) with peaks capped at 0.7x the voice peak.
No ducking, no compression: one linear gain per stem plus a final peak limiter."""
import sys, subprocess, wave, numpy as np
SR = 48000
voice_f, music_f, sfx_f = sys.argv[1:4]
def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()
def gated_rms(x, rel_db=-35):
    """RMS over blocks within `rel_db` of the loudest 400 ms block (scale-invariant, so measuring before/after a gain is consistent)."""
    b = int(0.4 * SR); h = int(0.1 * SR); pw = [float(np.mean(x[i:i + b] ** 2)) for i in range(0, max(1, len(x) - b), h)]
    top = max(pw) if pw else 1e-12; keep = [p for p in pw if 10 * np.log10(p + 1e-14) > 10 * np.log10(top + 1e-14) + rel_db]
    return float(np.sqrt(np.mean(keep))) if keep else 1e-6
db = lambda r: 20 * np.log10(r + 1e-12)
voice, music, sfx = load(voice_f), load(music_f), load(sfx_f)
N = len(voice); music = np.pad(music, (0, max(0, N - len(music))))[:N]; sfx = np.pad(sfx, (0, max(0, N - len(sfx))))[:N]
vr = gated_rms(voice); vp = float(np.abs(voice).max())
g_m = 0.5 * vr / gated_rms(music, -45)
g_s = 0.5 * vr / gated_rms(sfx, -35)
if float(np.abs(sfx).max()) * g_s > 0.7 * vp: g_s = 0.7 * vp / float(np.abs(sfx).max())
mix = voice + music * g_m + sfx * g_s
peak = float(np.abs(mix).max())
if peak > 0.89: mix *= 0.89 / peak               # one linear gain acts as the peak limiter (keeps the ratios)
fade = int(0.04 * SR); mix[-fade:] *= np.linspace(1, 0, fade)
print(f"voice gated RMS {db(vr):.1f} dB | music {db(gated_rms(music * g_m, -45)):.1f} dB ({db(gated_rms(music*g_m,-45))-db(vr):+.1f} vs voice) | sfx {db(gated_rms(sfx * g_s, -35)):.1f} dB ({db(gated_rms(sfx*g_s,-35))-db(vr):+.1f} vs voice), sfx peak {np.abs(sfx*g_s).max()/vp:.2f}x voice peak")
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
with wave.open("mix_raw.wav", "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print("mix_raw.wav", round(N / SR, 2), "s")
