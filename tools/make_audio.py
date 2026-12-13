"""Generate MP3s for every story line, every word and the tone drills with Kokoro-82M-v1.1-zh
(Apache-2.0). Runs in GitHub Actions (.github/workflows/audio.yml). Existing files are kept,
so a rerun only adds what is new. Writes audio/index.json for the app."""
import json, os, re, subprocess, sys, time
import numpy as np, soundfile as sf
from huggingface_hub import list_repo_files
from kokoro import KPipeline

REPO = 'hexgrad/Kokoro-82M-v1.1-zh'
# stop making new files after this many minutes so the job can commit; the workflow then starts another run
DEADLINE = time.time() + 60 * float(os.environ.get('AUDIO_MINUTES', '1e9'))
root = sys.argv[1] if len(sys.argv) > 1 else '.'
out = os.path.join(root, 'audio')
for d in 's', 'w', 't', 'c': os.makedirs(os.path.join(out, d), exist_ok=True)
S = json.loads(open(os.path.join(root, 'stories.js'), encoding='utf8').read().strip()[len('window.STORIES='):-1])
app = open(os.path.join(root, 'app.js'), encoding='utf8').read()
drills = re.findall(r"\['([一-鿿]+)', '[^']+'\]", app[app.index('const SINGLES'):app.index('const CHAO')])
voices = sorted(f[7:-3] for f in list_repo_files(REPO) if f.startswith('voices/z'))
fem, mal = [v for v in voices if v.startswith('zf')], [v for v in voices if v.startswith('zm')]
V = [fem[0], mal[0], fem[len(fem) // 2], mal[len(mal) // 2]]  # 2 women, 2 men
print('voices', V, flush=True)
pipe = KPipeline(lang_code='z', repo_id=REPO)
hexname = lambda w: '_'.join(f'{ord(c):x}' for c in w)
def make(text, voice, path, speed):
    if os.path.exists(path) or time.time() > DEADLINE: return
    audio = [r.audio.numpy() for r in pipe(text, voice=voice, speed=speed) if r.audio is not None]
    if not audio: print('no audio for', text); return
    a = np.concatenate([np.zeros(2400, dtype=np.float32)] + audio + [np.zeros(3600, dtype=np.float32)])
    sf.write('/tmp/x.wav', a, 24000)
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', '/tmp/x.wav', '-ac', '1', '-b:a', '48k', path], check=True)
idx = {'voices': V, 's': [], 'w': [], 't': [], 'c': []}
words = {}
# units are dialogues: each speaker gets their own voice and the "Name：" label isn't read out
FEMALE = {'米米', '小月', '女人', '服务员', '银行', '妈妈', '奶奶', '阿姨', '护士', '女孩儿'}
def speaker(x): return x['t'][0][0] if len(x['t']) > 1 and x['t'][1][0] == '：' else None
def spoken(x): return ''.join(t[0] for t in (x['t'][2:] if speaker(x) else x['t']) if t[0] not in '“”‘’')
for s in S:
    v = V[(s['id'] - 1) % 2]  # stories alternate a woman's and a man's voice
    cast, nf, nm = {}, 0, 0
    if s.get('kind') == 'unit':
        for x in s['s']:
            w = speaker(x)
            if w and w not in cast:
                if w in FEMALE: cast[w] = [V[0], V[2]][nf % 2]; nf += 1
                else: cast[w] = [V[1], V[3]][nm % 2]; nm += 1
    for i, x in enumerate(s['s']):
        w = speaker(x)
        if w in cast: make(spoken(x), cast[w], f'{out}/s/{s["id"]}-{i}.mp3', .9)
        else: make(''.join(t[0] for t in x['t']), v, f'{out}/s/{s["id"]}-{i}.mp3', .9)
        idx['s'].append(f'{s["id"]}-{i}')
        for t in x['t']:
            if len(t) > 1: words[t[0]] = 1
    print('story', s['id'], flush=True)
# spoken dialogues and daily prompts (convos.js from tools/build_convos.py): [key, text, voice index]
cp = os.path.join(root, 'convos.js')
C = json.loads(open(cp, encoding='utf8').read().strip()[len('window.CONVOS='):-1]) if os.path.exists(cp) else {'A': [], 'd': [], 'day': []}
for key, text, v in C['A']:
    make(text, V[v % len(V)], f'{out}/c/{key}.mp3', .9); idx['c'].append(key)
for d in C['d']:
    for n in d['n'].values():
        for x in n['l'] + n['o']:
            for t in x['t']:
                if len(t) > 1: words[t[0]] = 1
for p in C['day']:
    for x in [p['q'], {'t': p['k']}] + p['m']:
        for t in x['t']:
            if len(t) > 1: words[t[0]] = 1
print('convos', len(C['A']), flush=True)
for w in words:
    make(w + '。', V[0], f'{out}/w/{hexname(w)}.mp3', .85); idx['w'].append(w)
print('words', len(words), flush=True)
for hz in dict.fromkeys(drills):
    for k, v in enumerate(V): make(hz + '。', v, f'{out}/t/{hexname(hz)}-{k}.mp3', .85)
    idx['t'].append(hz)
have = lambda d, k: os.path.exists(f'{out}/{d}/{k}.mp3')
idx['s'] = [k for k in idx['s'] if have('s', k)]
idx['w'] = [w for w in idx['w'] if have('w', hexname(w))]
idx['t'] = [h for h in idx['t'] if have('t', hexname(h) + '-0')]
idx['c'] = [k for k in idx['c'] if have('c', k)]
if time.time() > DEADLINE: open('/tmp/audio_incomplete', 'w').write('1'); print('time budget used up, another run will continue')
json.dump(idx, open(f'{out}/index.json', 'w'), ensure_ascii=False)
print('done', len(idx['s']), 'lines', len(idx['w']), 'words', len(idx['t']), 'drills', len(idx['c']), 'convo lines')
