"""Build chars.js (parts, origin hints) and strokes.json (stroke order) for every character
used in the stories and tone drills, from Make Me a Hanzi (github.com/skishore/makemeahanzi):
dictionary.txt (LGPL) and graphics.txt (Arphic Public License)."""
import json, re, sys
src, root = sys.argv[1], sys.argv[2]
S = json.loads(open(f'{root}/stories.js', encoding='utf8').read().strip()[len('window.STORIES='):-1])
app = open(f'{root}/app.js', encoding='utf8').read()
used = {c for s in S for x in s['s'] for t in x['t'] if len(t) > 1 for c in t[0]} | set(''.join(re.findall(r"\['([一-鿿]+)', '[^']+'\]", app)))
D = {}
for l in open(f'{src}/dictionary.txt', encoding='utf8'):
    e = json.loads(l); D[e['character']] = e
short = lambda d: re.split(r'[;,]', d or '')[0].strip()
parts = lambda e: [c for c in re.sub(r'[⿰-⿿？]', '', e.get('decomposition', '')) if c != e['character']]
out = {}
for c in sorted(used):
    e = D.get(c)
    if not e: continue
    et = e.get('etymology') or {}
    ps = []
    for p in parts(e):
        pe = D.get(p, {})
        role = 'meaning' if p == et.get('semantic') else 'sound' if p == et.get('phonetic') else ''
        ps.append([p, short(pe.get('definition')), (pe.get('pinyin') or [''])[0], role])
    if et.get('type') == 'pictophonetic' and et.get('semantic') and et.get('phonetic'):
        sem, pho = D.get(et['semantic'], {}), D.get(et['phonetic'], {})
        hint = f"{et['semantic']} ({et.get('hint') or short(sem.get('definition'))}) hints at the meaning, {et['phonetic']} ({(pho.get('pinyin') or [''])[0]}) gives the sound."
    elif et.get('hint'):
        hint = et['hint'][0].upper() + et['hint'][1:] + ('.' if not et['hint'].endswith('.') else '')
    else: hint = ''
    out[c] = {'d': short(e.get('definition')), 'p': ps, 'h': hint, 'k': et.get('type', '')}
open(f'{root}/chars.js', 'w', encoding='utf8').write('window.CHARS=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
G = {}
for l in open(f'{src}/graphics.txt', encoding='utf8'):
    e = json.loads(l)
    if e['character'] in used:
        G[e['character']] = [e['strokes'], [[[round(a), round(b)] for a, b in m] for m in e['medians']]]
json.dump(G, open(f'{root}/strokes.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(used), 'chars,', len(out), 'with parts,', len(G), 'with strokes', file=sys.stderr)
