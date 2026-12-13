"""Build dict.json for reading your own text: HSK 3.0 words (all levels) + single characters
from Make Me a Hanzi. {word: [pinyin, short gloss, level]}. Usage: build_dict.py tools mm/dictionary.txt out"""
import json, re, sys
def fix_readings(out, stories_min):
    """HSK/MMAH list several readings and the first is often the rare one (吗 má, 听 yǐn, 说 shuì).
    Use the reading the stories use most (they are context-checked), keeping 一/不 unsandhied."""
    import collections
    t = open(stories_min, encoding='utf8').read()
    W, end = json.JSONDecoder().raw_decode(t, t.index('})([') + 3)
    S, _ = json.JSONDecoder().raw_decode(t, end + 1)
    C = collections.defaultdict(collections.Counter)
    for s in S:
        for x in s['s']:
            for i in x['t']:
                if isinstance(i, int): C[W[i][0]][' '.join(W[i][1])] += 1
    G = {}
    for t in W:
        if len(t) > 2 and t[2] and re.fullmatch(r'[一-鿿]{2,4}', t[0]): G.setdefault(t[0], t[2])
    add = [w for w in C if w in G and w not in out]  # story words the HSK list lacks (你好, 米米, 一下…)
    for w in add: out[w] = ['', G[w][:40], 0]
    n = 0
    for w, e in out.items():
        if w in ('一', '不') or w not in C: continue
        r = C[w].most_common(1)[0][0]
        if r and r != e[0]: e[0] = r; n += 1
    print('readings fixed from stories:', n, 'words added:', len(add), file=sys.stderr)
if __name__ == '__main__' and sys.argv[1] == '--fix':  # build_dict.py --fix dict.json stories.min.js
    D = json.load(open(sys.argv[2], encoding='utf8')); fix_readings(D, sys.argv[3])
    json.dump(D, open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); sys.exit()
H = json.load(open(sys.argv[1] + '/hsk.json', encoding='utf8'))
GL = dict(l.rstrip('\n').split(' ', 1) for l in open(sys.argv[1] + '/gloss.txt', encoding='utf8') if l.strip())
bad = re.compile(r'(\(bound form\)|abbr\.|erhua|variant of|surname|old variant|\(Tw\))', re.I)
def short(m):
    g = next((x for x in m.split('; ') if not bad.search(x)), m.split('; ')[0])
    g = re.sub(r'\s*\((abbr|also|lit)\.?[^)]*\)', '', g).strip()
    return g[:40]
out = {}
for w, (lv, py, m) in H.items():
    if not re.fullmatch(r'[一-鿿]+', w): continue
    out[w] = [' '.join(py[0].lower().split()), GL.get(w) or short(m), lv]
for l in open(sys.argv[2], encoding='utf8'):
    d = json.loads(l); c = d['character']
    if c in out or not re.fullmatch(r'[一-鿿]', c) or not d.get('pinyin'): continue
    out[c] = [d['pinyin'][0], (d.get('definition') or '').split(';')[0][:40], 0]
fix_readings(out, sys.argv[1] + '/../stories.min.js')
json.dump(out, open(sys.argv[3], 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(out))
