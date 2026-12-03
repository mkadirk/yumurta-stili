# seslendir.py — offline Turkish voice-over with espeak-ng + MBROLA (no network, no GPU), plus word times.
#   python seslendir.py <lines.json> <voice.wav> <words.json>
# lines.json: { "voices": { "<spk>": { "v": "mb-tr1", "s": 130, "p": 40, "pitch": 1.0, "fx": "<ffmpeg -af chain>",
#                                     "double": [ratio, gain] } },
#               "lines": [ { "spk": "N", "text": "...", "gap": .4, "mark": "knock1" }, ... ],
#               "tail": 2.0 }
#   gap  = silence BEFORE the line (s); mark = a named time at the START of that gap (for sound cues), written to words.json.
# Each clause (split at , . ? ! …) is synthesized on its own and joined with short pauses, so the word times are exact at
# every clause edge; inside a clause the words share its length by their phoneme counts.
# Needs: apt install espeak-ng mbrola mbrola-tr1 mbrola-tr2 ; ffmpeg ; numpy.
# Two diphones the Turkish MBROLA voices lack (& and L/) are swapped for E and l, or they come out as short silences.
import sys, json, re, subprocess, tempfile, pathlib
import numpy as np

SR = 48000
spec = json.load(open(sys.argv[1], encoding='utf-8'))
out_wav, out_words = sys.argv[2], sys.argv[3]
tmp = pathlib.Path(tempfile.mkdtemp())
PAUSE = {',': .16, '.': .30, '?': .30, '!': .30, '…': .42, ':': .2, ';': .2}

def phonemes(text, voice):
    lang = 'tr'
    p = subprocess.run(['espeak-ng', '-v', lang, '-x', '-q', text], capture_output=True, text=True, check=True).stdout
    p = ' '.join(p.split())
    return p.replace('&', 'E').replace('L/', 'l').replace('L', 'l')

def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()

def trim(x, th=.012):
    a = np.abs(x); idx = np.where(np.convolve(a, np.ones(240) / 240, mode='same') > th)[0]
    if not len(idx): return x[:0]
    return x[max(0, idx[0] - 120): idx[-1] + 480]

def synth(clause, punct, V, k):
    ph = phonemes(clause, V['v'])
    raw = tmp / f'c{k}.wav'
    subprocess.run(['espeak-ng', '-v', V['v'], '-s', str(V.get('s', 130)), '-p', str(V.get('p', 50)), '-a', str(V.get('a', 120)),
                    f'[[{ph}]]' + (punct if punct in '?!' else ''), '-w', str(raw)], check=True, capture_output=True)
    r = V.get('pitch', 1.0)
    chain = [f'aresample={SR}']
    if r != 1.0: chain += [f'asetrate={int(SR * r)}', f'aresample={SR}', f'atempo={1 / r:.4f}']
    proc = tmp / f'p{k}.wav'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(raw), '-af', ','.join(chain), str(proc)], check=True)
    x = trim(load(proc))
    return x, ph

def effect(x, V, k):                     # the speaker's colour (door muffle, room echo), and an optional detuned double
    if V.get('double'):
        ratio, g = V['double']
        src = tmp / f'd{k}.wav'; save(src, x)
        dbl = tmp / f'dd{k}.wav'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-af', f'asetrate={int(SR * ratio)},aresample={SR},atempo={1 / ratio:.4f}', str(dbl)], check=True)
        y = load(dbl); y = np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)]
        x = x + y * g
    if V.get('fx'):
        src = tmp / f'e{k}.wav'; save(src, x); dst = tmp / f'ee{k}.wav'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-af', V['fx'], '-ar', str(SR), '-ac', '1', str(dst)], check=True)
        y = load(dst); x = y
    return x

def save(path, x):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', str(path)],
                   input=np.asarray(x, np.float32).tobytes(), check=True)

def weight(ph_word):
    return max(1, len(re.sub(r"[',_:]", '', ph_word)))

track, words, marks, t = [], [], {}, 0.0
k = 0
for li, L in enumerate(spec['lines']):
    V = spec['voices'][L['spk']]
    gap = L.get('gap', .4)
    if L.get('mark'): marks[L['mark']] = round(t + .05, 3)
    track.append(np.zeros(int(gap * SR))); t += gap
    line_start = t
    parts = re.findall(r'([^,.?!…:;]+)([,.?!…:;]*)', L['text'])
    seg = []
    for clause, punct in parts:
        clause = clause.strip()
        if not clause: continue
        x, ph = synth(clause, punct[:1], V, k); k += 1
        tw = clause.split(); pw = ph.split()
        if len(pw) != len(tw): pw = tw                       # espeak joined/split a word: fall back to letters
        wts = np.array([weight(p) for p in pw], float); wts /= wts.sum()
        seg.append((x, tw, wts, punct))
    # the whole line gets the speaker's effect at once (the echo runs on across the clause pauses)
    raw_line, wl = [], []
    lt = 0.0
    for x, tw, wts, punct in seg:
        d = len(x) / SR; acc = lt
        for i, (w, f) in enumerate(zip(tw, wts)):
            wl.append([w + (punct if i == len(tw) - 1 else ''), acc, acc + f * d]); acc += f * d
        raw_line.append(x); lt += d
        p = PAUSE.get(punct[:1], 0) if punct else 0
        if punct.startswith('...') or punct.startswith('…'): p = PAUSE['…']
        raw_line.append(np.zeros(int(p * SR))); lt += p
    xl = np.concatenate(raw_line) if raw_line else np.zeros(1)
    n0 = len(xl)
    xl = effect(xl, V, f'L{li}')
    xl = xl[:n0 + int(.35 * SR)]                              # keep a short echo tail
    track.append(xl)
    for w, a, b in wl: words.append({'word': w, 'start': round(line_start + a, 3), 'end': round(line_start + b, 3), 'spk': L['spk'], 'line': li})
    t = line_start + len(xl) / SR
tail = spec.get('tail', 2.0)
if spec.get('tail_mark'): marks[spec['tail_mark']] = round(t + .05, 3)
track.append(np.zeros(int(tail * SR)))
y = np.concatenate(track)
y = y / max(1e-6, np.abs(y).max()) * .89
save(out_wav, y)
json.dump({'words': words, 'marks': marks, 'end': round(len(y) / SR, 3)}, open(out_words, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('OK', out_wav, round(len(y) / SR, 2), 's,', len(words), 'words,', 'marks', marks)
