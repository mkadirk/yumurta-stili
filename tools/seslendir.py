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
# A voice with "engine": "xtts" uses Coqui XTTS-v2 instead (natural, multilingual; pip install coqui-tts; the model,
# about 2 GB, comes from huggingface.co; its licence, the CPML, does NOT allow commercial use):
#   { "engine": "xtts", "speaker": "Ana Florence", "speed": 1.0, "temperature": .65, "pitch": 1.0, "fx": "..." }
# A voice with "engine": "ema" uses EMA Lightning (Turkish only, one female voice, Apache-2.0: commercial use is
# allowed; pip install ema-lightning; the model comes from huggingface.co). It reads the whole line and returns
# each word's time itself. Other characters are made from that one voice:
#   { "engine": "ema", "speed": 1.0, "seed": 7, "formant": .8, "pitch": .56, "fx": "..." }
# A voice with "engine": "elevenlabs" uses the ElevenLabs API (the key is sent in the xi-api-key header; set
# ELEVENLABS_API_KEY, or let a proxy inject it). It reads the whole line; word times come from its character timestamps.
# The free plan does NOT allow commercial use.
#   { "engine": "elevenlabs", "voice_id": "JBFqnCBsd6RMkjVDRZzb", "model": "eleven_multilingual_v2",
#     "stability": .45, "similarity": .8, "style": .3, "speed": 1.0, "formant": 1.0, "pitch": 1.0, "fx": "..." }
#   formant = how far the voice's timbre (and pitch with it) moves; pitch = the total pitch ratio (rubberband moves
#   the rest with the timbre kept). formant .8 / pitch .56 gives a deep narrator, 1.2 / 1.32 a child.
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

_xtts = None
def xtts(clause, punct, V, k):
    global _xtts
    if _xtts is None:
        import os, torch; os.environ.setdefault('COQUI_TOS_AGREED', '1'); torch.manual_seed(7)
        from TTS.api import TTS
        _xtts = TTS('tts_models/multilingual/multi-dataset/xtts_v2')
    raw = tmp / f'c{k}.wav'
    text = clause + (punct if punct and punct[0] in '?!' else '.')
    _xtts.tts_to_file(text=text, speaker=V['speaker'], language='tr', file_path=str(raw), split_sentences=False,
                      speed=V.get('speed', 1.0), temperature=V.get('temperature', .65))
    return raw

_ema = None
def ema_line(text, V, k):
    """(audio at SR, [[word, start, end], ...]) for one whole line read by EMA Lightning."""
    global _ema
    if _ema is None:
        from ema_lightning import EMA
        _ema = EMA()
    sp = _ema.say(text, speed=V.get('speed', 1.0), seed=V.get('seed', 7), sample_rate=SR)
    raw = tmp / f'm{k}.wav'; save(raw, sp.audio)
    f, r = V.get('formant', 1.0), V.get('pitch', 1.0)
    chain = [f'aresample={SR}']
    if f != 1.0: chain += [f'asetrate={int(SR * f)}', f'aresample={SR}', f'atempo={1 / f:.4f}']    # timbre and pitch together
    if abs(r / f - 1) > 1e-3: chain += [f'rubberband=pitch={r / f:.4f}:formant=preserved']          # the rest of the pitch, timbre kept
    proc = tmp / f'mp{k}.wav'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(raw), '-af', ','.join(chain), str(proc)], check=True)
    x = load(proc)                                             # the length is kept, so EMA's word times still hold
    tw = text.split(); ew = sp.words
    if len(ew) == len(tw): wl = [[w, e.start, e.end] for w, e in zip(tw, ew)]
    else:                                                      # normalization split or joined a word: share by letters
        d = len(x) / SR; n = sum(len(w) for w in tw); acc = 0; wl = []
        for w in tw: wl.append([w, acc, acc + d * len(w) / n]); acc += d * len(w) / n
    end = max(b for _, _, b in wl); x = x[:int((end + .12) * SR)]
    return x, wl

def eleven_line(text, V, k):
    """(audio at SR, [[word, start, end], ...]) for one line read by ElevenLabs, with its character timestamps."""
    import os, base64, urllib.request
    body = {'text': text, 'model_id': V.get('model', 'eleven_multilingual_v2'),
            'voice_settings': {'stability': V.get('stability', .45), 'similarity_boost': V.get('similarity', .8),
                               'style': V.get('style', .3), 'use_speaker_boost': True, 'speed': V.get('speed', 1.0)}}
    if V.get('seed') is not None: body['seed'] = V['seed']
    req = urllib.request.Request(f"https://api.elevenlabs.io/v1/text-to-speech/{V['voice_id']}/with-timestamps?output_format=mp3_44100_128",
                                 data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'xi-api-key': os.environ.get('ELEVENLABS_API_KEY', 'proxy-injected')})
    d = json.load(urllib.request.urlopen(req, timeout=120))
    raw = tmp / f'el{k}.mp3'; raw.write_bytes(base64.b64decode(d['audio_base64']))
    a = d.get('normalized_alignment') or d['alignment']
    words_t, cur, st = [], '', None
    for ch, cs, ce in zip(a['characters'], a['character_start_times_seconds'], a['character_end_times_seconds']):
        if ch.isspace():
            if cur: words_t.append((cur, st, last)); cur = ''
            continue
        if not cur: st = cs
        cur += ch; last = ce
    if cur: words_t.append((cur, st, last))
    f, r = V.get('formant', 1.0), V.get('pitch', 1.0)
    chain = [f'aresample={SR}']
    if f != 1.0: chain += [f'asetrate={int(SR * f)}', f'aresample={SR}', f'atempo={1 / f:.4f}']
    if abs(r / f - 1) > 1e-3: chain += [f'rubberband=pitch={r / f:.4f}:formant=preserved']
    proc = tmp / f'elp{k}.wav'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(raw), '-af', ','.join(chain), str(proc)], check=True)
    x = load(proc)
    tw = text.split()
    if len(words_t) == len(tw): wl = [[w, s0, e0] for w, (_, s0, e0) in zip(tw, words_t)]
    else:
        d_ = len(x) / SR; n = sum(len(w) for w in tw); acc = 0; wl = []
        for w in tw: wl.append([w, acc, acc + d_ * len(w) / n]); acc += d_ * len(w) / n
    end = max(b for _, _, b in wl); x = x[:int((end + .15) * SR)]
    return x, wl

def synth(clause, punct, V, k):
    if V.get('engine') == 'xtts':
        raw = xtts(clause, punct, V, k)
        r = V.get('pitch', 1.0)
        chain = [f'aresample={SR}']
        if r != 1.0: chain += [f'asetrate={int(SR * r)}', f'aresample={SR}', f'atempo={1 / r:.4f}']
        proc = tmp / f'p{k}.wav'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(raw), '-af', ','.join(chain), str(proc)], check=True)
        return trim(load(proc), .02), ' '.join(clause.split())       # words share the clause by their letters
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
    if V.get('engine') in ('ema', 'elevenlabs'):
        xl, wl = (ema_line if V['engine'] == 'ema' else eleven_line)(L['text'], V, k); k += 1
        n0 = len(xl); xl = effect(xl, V, f'L{li}'); xl = xl[:n0 + int(.35 * SR)]
        track.append(xl)
        for w, a, b in wl: words.append({'word': w, 'start': round(line_start + a, 3), 'end': round(line_start + b, 3), 'spk': L['spk'], 'line': li})
        t = line_start + len(xl) / SR
        continue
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
