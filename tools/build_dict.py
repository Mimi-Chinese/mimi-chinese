"""Build dict.json for reading your own text: HSK 3.0 words (all levels) + single characters
from Make Me a Hanzi. {word: [pinyin, short gloss, level]}. Usage: build_dict.py tools mm/dictionary.txt out"""
import json, re, sys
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
json.dump(out, open(sys.argv[3], 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(out))
