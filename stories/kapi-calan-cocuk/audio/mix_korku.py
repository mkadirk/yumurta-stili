# mix_korku.py — the horror score and sound effects of "Her Gece Kapısı Çalan Çocuk", synthesized with numpy,
# mixed under the voice. (engine/audio/mix.py is the Ottoman score of the sample; this story needs its own.)
#   python mix_korku.py <story_dir>
# Reads <story>/voice/voice.wav and <story>/audio/cues.json (written by render.mjs), writes <story>/audio/mix.wav
# (+ music.wav / sfx.wav stems). No samples: a music-box lullaby, drones, knocks, a heartbeat, creaks, a clock.
import sys, json, subprocess, pathlib
import numpy as np

SR = 48000
story = pathlib.Path(sys.argv[1])
cues = json.load(open(story / 'audio' / 'cues.json', encoding='utf-8'))
DUR = cues['DUR']; N = int(DUR * SR)
rng = np.random.default_rng(13)
C = cues['cues']
def first(ty): return next(c for c in C if c['type'] == ty)
T_BLACK = first('cutblack')['t']

def load(p):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()
def save(p, x):
    x = np.clip(x, -1, 1); st = np.stack([x, x], 1)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', str(p)], input=st.astype(np.float32).tobytes(), check=True)
def band(x, lo, hi):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    m = 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4); return np.fft.irfft(X * m, len(x))
def env_ad(n, a, d):
    t = np.arange(n) / SR; return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / max(d, 1e-4))
def fit(x, n): return x[:n] if len(x) >= n else np.pad(x, (0, n - len(x)))
def put(buf, t, x, g=1.0):
    i = int(t * SR); j = min(len(buf), i + len(x))
    if 0 <= i < len(buf) and j > i: buf[i:j] += x[:j - i] * g
def noise(d): return rng.standard_normal(int(round(d * SR)))
def tt(n): return np.arange(n) / SR
def fades(n, a, b):
    t = tt(n); d = n / SR; return np.minimum(1, np.minimum(t / max(a, 1e-3), (d - t) / max(b, 1e-3))).clip(0, 1)
def reverb(x, dur=1.6, mix=.3, lo=200, hi=5000):          # a dark room: convolution with decaying filtered noise
    n = int(dur * SR); ir = band(rng.standard_normal(n), lo, hi) * np.exp(-tt(n) / (dur / 6.5)); ir /= np.sqrt(np.sum(ir ** 2))
    L = len(x) + n; F = 1 << (L - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, F) * np.fft.rfft(ir, F), F)[:len(x)]
    return x * (1 - mix) + y * mix * 3

HZ = lambda m: 440 * 2 ** ((m - 69) / 12)                 # midi -> Hz

# ------------------------------------------------------------------ instruments
def musicbox(f, d=2.4):
    n = int(d * SR); t = tt(n)
    x = sum(a * np.sin(2 * np.pi * f * k * t + k) * np.exp(-t * (1.6 + k * 1.3)) for k, a in [(1, 1), (2.76, .35), (5.4, .12), (8.9, .05)])
    return x * np.minimum(1, t / .002)
def bell(f, d=4.0):
    n = int(d * SR); t = tt(n)
    return sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * dk) for k, a, dk in [(1, 1, .7), (2.0, .5, 1.1), (2.4, .35, 1.4), (3.0, .3, 1.8), (4.2, .2, 2.6), (.5, .4, .45)]) * np.minimum(1, t / .003)
def saw(f, n, det=(1, 1.006, .995)):
    t = tt(n); return sum(((t * f * d) % 1) * 2 - 1 for d in det) / len(det)
def knock(dry=False):
    n = int(.5 * SR); t = tt(n)
    x = np.sin(2 * np.pi * (95 + 60 * np.exp(-t * 60)) * t) * env_ad(n, .0008, .06) * 1.0         # the thump
    x += sum(np.sin(2 * np.pi * f * t) * env_ad(n, .0005, dc) * a for f, dc, a in [(182, .07, .55), (263, .05, .4), (410, .035, .3), (690, .02, .2)])   # the wooden leaf
    x += band(rng.standard_normal(n), 300, 2500) * env_ad(n, .0003, .012) * .9                    # the knuckle
    return x
def heart(bpm, d):
    out = np.zeros(int(round(d * SR))); beat = 60 / bpm
    for k in range(int(d / beat)):
        for dt, f, a in [(0, 52, 1.0), (.17, 44, .7)]:
            n = int(.25 * SR); t = tt(n); put(out, k * beat + dt, np.sin(2 * np.pi * f * t) * env_ad(n, .004, .07) * a)
    return out
def creak(g=.5):
    n = int(rng.uniform(.25, .45) * SR); t = tt(n)
    f0 = rng.uniform(70, 110); f = f0 * (1 + .25 * np.sin(2 * np.pi * rng.uniform(2, 5) * t) + .1 * rng.standard_normal(n).cumsum() / np.sqrt(n) / 10)
    ph = np.cumsum(f) / SR; x = (ph % 1) * 2 - 1
    x = band(x, 300, 2400) * fades(n, .04, .12) * np.clip(np.sin(np.pi * t / t[-1]), 0, 1) ** .5
    return x * g
def sting(g=1.0):
    n = int(3.2 * SR); t = tt(n)
    x = sum(saw(HZ(m), n, (1, 1.004, .996)) for m in (69, 70, 75, 81)) / 4          # A, B♭, E♭, A: a cluster with a tritone
    x = band(x, 200, 5000) * (np.minimum(1, t / .04) * np.exp(-t / .9))
    sw = band(noise(.4), 400, 6000) * (tt(int(.4 * SR)) / .4) ** 2                      # a swell of air into it
    out = np.zeros(n + len(sw)); out[:len(sw)] += sw * .5; out[len(sw):] += x
    return out * g, .4                                                                    # (sound, lead-in seconds)

# ------------------------------------------------------------------ music
music = np.zeros(N)
lul = first('lullaby'); L0, LD = lul['t'], lul['dur']
# an original music-box lullaby in A minor (3/4); it slows and sinks at the end as the candle goes out
mel = [76, 74, 72, 74, 76, 76, 76, None, 74, 74, 74, None, 76, 79, 79, None, 76, 74, 72, 74, 76, 76, 76, 76, 74, 74, 76, 74, 72, None, None, None,
       69, 72, 76, 74, 72, 71, 72, 69, None, 71, 72, 74, 76, 74, 72, 71, 69, None, None]
beat = 60 / 76; t = L0 + .4; k = 0
while t < L0 + LD - .6:
    m = mel[k % len(mel)]
    slow = max(0, (t - (L0 + LD - 6)) / 6)                                                   # the last six seconds drag
    if m: put(music, t, musicbox(HZ(m) * (1 - .03 * slow)), .5 * (1 - .5 * slow))
    if k % 3 == 0: put(music, t, musicbox(HZ(45 + (0 if (k // 6) % 2 == 0 else 5))), .32)   # a low A / D under each bar
    t += beat * (1 + .5 * slow); k += 1
music_lul = reverb(music, 1.8, .35, 300, 7000)
music = music_lul.copy()
# the drone from 3 a.m. to the black frame: a low A with a tritone above it, beating, swelling; glassy highs later
dr = first('drone'); D0, DD = dr['t'], dr['dur']
n = int(round(DD * SR)); t = tt(n)
swell = (.45 + .55 * (t / DD) ** 1.5) * fades(n, 1.5, .02)
low = band(saw(HZ(33), n) + .6 * saw(HZ(39), n, (1, 1.003)) + .5 * saw(HZ(45), n, (1.002, .998)), 30, 420) * (.8 + .2 * np.sin(2 * np.pi * .13 * t))
glass = sum(np.sin(2 * np.pi * HZ(m) * t + m) for m in (93, 94, 99)) / 3 * (t / DD) ** 2.5 * .25
put(music, D0, (low * .6 + glass) * swell)

# ------------------------------------------------------------------ effects
sfx = np.zeros(N); wet = np.zeros(N)          # wet: things that ring in the room (knocks, creaks, chimes)
for c in C:
    t0, ty, d, g = c['t'], c['type'], c.get('dur', 1.0), c.get('g', 1.0)
    n = int(round(d * SR))
    if ty == 'night':                         # wind, crickets, an owl far away
        x = band(noise(d), 150, 900) * (.5 + .5 * np.sin(2 * np.pi * .23 * tt(n))) * .5
        for k in range(int(d * 3)):
            ts = rng.uniform(0, d - .3); m = int(.18 * SR); tm = tt(m)
            ch = np.sin(2 * np.pi * 4300 * tm) * (np.sin(2 * np.pi * 38 * tm) > 0) * np.sin(np.pi * tm / tm[-1]) * .25; put(x, ts, ch)
        for k, ts in enumerate([.9, 1.35]):
            m = int(.5 * SR); tm = tt(m); put(x, ts + 1.2, np.sin(2 * np.pi * (390 - 40 * tm) * tm) * np.sin(np.pi * tm / tm[-1]) ** 2 * .35)
        put(sfx, t0, x * fades(n, .3, .5), .5)
    elif ty == 'room':
        put(sfx, t0, band(noise(d), 60, 260) * fades(n, 1, .05), .12)
    elif ty == 'candle':
        x = band(noise(d), 1500, 6000) * .04
        for _ in range(int(d * 4)):
            j = int(rng.uniform(0, d - .05) * SR); x[j:j + 300] += rng.standard_normal(300) * .4 * np.exp(-np.arange(300) / 50)
        put(sfx, t0, x * fades(n, .4, .3), .25)
    elif ty == 'blow':
        m = int(.5 * SR); put(sfx, t0, band(noise(.5), 300, 3500) * np.sin(np.pi * tt(m) / .5) ** 1.5, .55)
    elif ty == 'whoosh':
        x = noise(.45); put(sfx, t0, band(x, 300, 3500) * np.sin(np.pi * tt(len(x)) / .45) ** 2, .3)
    elif ty == 'hit':                         # a low boom on a hard cut
        m = int(1.6 * SR); tm = tt(m)
        put(sfx, t0, np.sin(2 * np.pi * (42 + 30 * np.exp(-tm * 7)) * tm) * env_ad(m, .003, .5) + band(noise(1.6), 50, 300) * env_ad(m, .002, .15) * .4, .8)
    elif ty == 'clock':
        for k in range(int(d)):
            m = int(.06 * SR); x = band(noise(.06), 1800 if k % 2 else 2600, 7000) * env_ad(m, .0004, .006)
            put(wet, t0 + .15 + k, x, .45 * (1 - .5 * k / max(1, d)))
    elif ty == 'chime':
        put(wet, t0, bell(HZ(43), 4.5), .32)
    elif ty == 'knock':
        if c.get('dry'): put(sfx, t0, knock(True), 1.0 * g); put(wet, t0, knock(True), .5 * g)
        else: put(wet, t0, knock(), 1.0 * g)
    elif ty == 'heart':
        put(sfx, t0, fit(heart(c.get("bpm", 100), d), n) * fades(n, .8, .3), .9)
    elif ty == 'sting':
        x, lead = sting(); put(music, t0 - lead, x, .55 * g)
    elif ty == 'creep':                       # something drags closer: a rising filtered scrape and a sliding cluster
        tm = tt(n); x = band(noise(d)[:n], 200, 1800) * (tm / d) ** 2
        gl = sum(np.sin(2 * np.pi * np.cumsum(HZ(m) * (1 + .06 * tm / d)) / SR) for m in (57, 58, 63)) / 3
        put(music, t0, (x * .35 + gl * .3) * fades(n, 1.0, .05))
    elif ty == 'creak':
        put(wet, t0, creak(g), 1.0)

sfx += reverb(wet, 1.4, .45, 150, 4000)
# after the black frame: the music and the room stop dead; only the knocks remain
i0 = int(T_BLACK * SR); music[i0:] = 0
# ------------------------------------------------------------------ mix: the voice on top, the music ducked under it
voice = load(story / 'voice' / 'voice.wav'); voice = np.pad(voice, (0, max(0, N - len(voice))))[:N]
win = int(.05 * SR); ve = np.sqrt(np.convolve(voice ** 2, np.ones(win) / win, mode='same'))
active = np.convolve((ve > .02).astype(float), np.ones(int(.25 * SR)) / int(.25 * SR), mode='same')
duck = 1 - .4 * np.clip(active, 0, 1)
def rms(x): return np.sqrt(np.mean(x[np.abs(x) > 1e-5] ** 2)) if np.any(np.abs(x) > 1e-5) else 1
vr = rms(voice)
music *= (vr / rms(music)) * 10 ** (-14 / 20)          # a horror bed sits a little higher than the sample's score
sfx *= (vr / max(rms(sfx), 1e-6)) * 10 ** (-12 / 20)
mix = np.nan_to_num(voice + music * duck + sfx)
fade = np.ones(N); fl = int(.5 * SR); fade[-fl:] = np.linspace(1, 0, fl); mix *= fade
out = story / 'audio'
save(out / 'music.wav', music * duck); save(out / 'sfx.wav', sfx)
save(out / 'premix.wav', mix / max(1e-6, np.abs(mix).max()) * .7)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(out / 'premix.wav'), '-af', 'loudnorm=I=-14:TP=-2.3:LRA=11,aresample=48000', str(out / 'mix.wav')], check=True)
print('OK mix.wav', round(DUR, 2), 's')
