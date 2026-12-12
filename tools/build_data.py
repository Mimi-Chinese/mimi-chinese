import json, sys, re
from pypinyin import pinyin, Style
root = sys.argv[1]
OV = {'了':'le','只':'zhī','的':'de','吗':'ma','呢':'ne','吧':'ba','哪儿':'nǎr','睡觉':'shuì jiào','大白':'dà bái','一':'yī','东西':'dōng xi','妈妈':'mā ma','朋友':'péng you','谢谢':'xiè xie','什么':'shén me','他们':'tā men','我们':'wǒ men','你们':'nǐ men','喜欢':'xǐ huan','聪明':'cōng ming','早上':'zǎo shang','晚上':'wǎn shang','一起':'yì qǐ','个':'gè','和':'hé','好':'hǎo','会':'huì','号':'hào','几':'jǐ','两':'liǎng','米米':'mǐ mi'}
gl = {}
for l in open(f'{root}/gloss.txt', encoding='utf8'):
    w, g = l.rstrip('\n').split(' ', 1); gl[w] = g
P = set('，。！？：“”')
def py(w):
    return OV.get(w) or ' '.join(x[0] for x in pinyin(w, style=Style.TONE)) if len(w) > 1 and w not in OV else OV.get(w) or pinyin(w, style=Style.TONE)[0][0]
def tones(p):
    out = []
    for syl in p.split():
        t = 5
        for ch in syl:
            for i, s in enumerate(['āēīōūǖ','áéíóúǘ','ǎěǐǒǔǚ','àèìòùǜ']):
                if ch in s: t = i + 1
        out.append(t)
    return out
stories, cur, missing = [], None, set()
for l in open(f'{root}/stories.txt', encoding='utf8'):
    l = l.strip()
    if not l: continue
    if l.startswith('#'):
        zh, en = [x.strip() for x in l[1:].split('|')]
        cur = {'id': len(stories)+1, 'title': zh.replace(' ', ''), 'en': en, 's': []}; stories.append(cur); continue
    zh, en = [x.strip() for x in l.split('|')]
    toks = []
    for w in zh.split():
        if w in P: toks.append([w]); continue
        if w not in gl: missing.add(w)
        p = py(w)
        # split pinyin per char for ruby
        toks.append([w, p.split(), gl.get(w, '?')])
    cur['s'].append({'t': toks, 'en': en})
if missing: print('MISSING', missing); sys.exit(1)
print(json.dumps(stories, ensure_ascii=False))
