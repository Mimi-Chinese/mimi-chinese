"""Build testbank.json for the level test: HSK 3.0 levels 1-5, one short gloss per word,
dropping words whose gloss would be ambiguous inside their level."""
import json, re, sys
H = json.load(open(sys.argv[1] + '/hsk.json', encoding='utf8'))
out = {}
GL = dict(l.rstrip('\n').split(' ', 1) for l in open(sys.argv[1] + '/gloss.txt', encoding='utf8') if l.strip())
bad = re.compile(r'(\(bound form\)|abbr|erhua|variant|surname|used in|classifier|particle|\(Tw\)|\(literary\)|\(dialect\))', re.I)
for w, (lv, py, m) in H.items():
    if lv > 5 or not re.fullmatch(r'[一-鿿]{1,4}', w): continue
    g = GL[w].split(';')[0].split(',')[0].strip() if w in GL and not GL[w].startswith('(') else next((x for x in m.split('; ') if not bad.search(x)), None)
    if not g or len(g) > 28: continue
    g = re.sub(r'\s*\(.*?\)\s*', ' ', g).strip()
    if len(g) < 2: continue
    if g[0].isupper() and w not in GL: continue  # proper nouns like 法 = France mislead
    out.setdefault(lv, {})
    if g.lower() in {v[1].lower() for v in out[lv].values()}: continue
    out[lv][w] = [py[0].lower(), g]
res = {lv: [[w, p, g] for w, (p, g) in sorted(d.items())] for lv, d in sorted(out.items())}
json.dump(res, open(sys.argv[2], 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print({k: len(v) for k, v in res.items()}, {k: sum(1 for x in H.values() if x[0] == k) for k in range(1, 6)})
