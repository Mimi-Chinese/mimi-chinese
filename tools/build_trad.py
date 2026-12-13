"""Build trad.json: simplified -> traditional characters for the words in the stories, so the reader
can show traditional characters. Data from OpenCC (Apache-2.0): STCharacters.txt and STPhrases.txt.
Usage: python3 tools/build_trad.py stories.js STCharacters.txt STPhrases.txt TWVariants.txt > trad.json
(get the three files from https://github.com/BYVoid/OpenCC/tree/master/data/dictionary).
Output uses Taiwan forms (TWVariants, plus 着 -> 著). Rerun when stories add new characters."""
import json, sys
S = json.loads(open(sys.argv[1], encoding='utf8').read().strip()[len('window.STORIES='):-1])
def load(p):
    d = {}
    for l in open(p, encoding='utf8'):
        if l.startswith('#') or '\t' not in l: continue
        k, v = l.rstrip('\n').split('\t'); d[k] = v.split(' ')[0]
    return d
C, P = load(sys.argv[2]), load(sys.argv[3])
TW = load(sys.argv[4])
tw = lambda w: ''.join(TW.get(ch, ch) for ch in w)
C = {k: tw(v) for k, v in C.items()}; P = {k: tw(v) for k, v in P.items()}
C.update({'着': '著', '么': '麼'})
words, chars = set(), set()
for s in S:
    for x in s['s']:
        for t in x['t']:
            if len(t) > 1: words.add(t[0]); chars.update(t[0])
    chars.update(s['title'])
c = {k: C[k] for k in sorted(chars) if k in C and C[k] != k}
conv = lambda w: ''.join(c.get(ch, ch) for ch in w)
p = {w: P[w] for w in sorted(words) if w in P and len(P[w]) == len(w) and P[w] != conv(w)}
print(json.dumps({'c': c, 'p': p}, ensure_ascii=False, separators=(',', ':')))
