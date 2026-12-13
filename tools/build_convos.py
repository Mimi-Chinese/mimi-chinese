"""Build convos.js from tools/convos.txt: branching spoken dialogues and daily speaking prompts.
Pinyin and glosses come from the same rules as the stories (build_data.py).
Run: python3 tools/build_convos.py tools > convos.js
Each spoken line gets an audio key (audio/c/<key>.mp3, made by tools/make_audio.py)."""
import hashlib, json, re, sys
root = sys.argv[1]
src = open(f'{root}/build_data.py', encoding='utf8').read()
g = {'__name__': 'helpers', 'sys': sys}
exec(src[src.index('import json'):src.index('stories, cur, met, bad')], g)  # py(), gloss(), ctx(), HSK, NAMES
py, gloss, ctx, HSK, NAMES, P, CG = g['py'], g['gloss'], g['ctx'], g['HSK'], g['NAMES'], g['P'] | {'……', '…'}, g['CG']
EXTRA = {'小月': 'Xiaoyue (a name)', '小星': 'Xiaoxing (a name)', '安娜': 'Anna (a name)', '长城': 'the Great Wall', '宫保鸡丁': 'kung pao chicken',
         '支付宝': 'Alipay', '西红柿': 'tomato', '青菜': 'green vegetables', '素菜': 'vegetable dish', '二百五十': '250', '八十六': '86', '四十五': '45',
         '三十八': '38', '二百': '200', '三百': '300', '十四': 'fourteen', '十一': 'eleven', '三十': 'thirty', '五十': 'fifty', '二十': 'twenty',
         '一百': 'one hundred', '扫': 'to scan', '康复': 'to recover', '早日': 'soon', '一路顺风': 'have a good trip', '顺风': 'tailwind; good trip',
         '加拿大': 'Canada', '慢用': 'enjoy your meal', '光临': 'to visit (polite)', '路口': 'crossing, junction', '中号': 'medium size', '大号': 'large size',
         '试衣间': 'fitting room', '动画片': 'cartoon, animated film', '踏实': 'at ease, steady', '烧烤': 'barbecue', '量': 'to measure', '展览': 'exhibition',
         '火锅': 'hotpot', '买单': 'to pay the bill', '打车': 'to take a taxi', '热水': 'hot water', '红茶': 'black tea', '绿茶': 'green tea', '带走': 'to take away',
         '号': 'size; number', '包': 'pack; bag; to wrap', '联系': 'to contact', '不见不散': "see you there", '那个': 'that (one)', '最大': 'biggest'}
OVP = {'量': 'liáng', '点儿': 'diǎnr', '这儿': 'zhèr', '那儿': 'nàr', '一会儿': 'yí huìr', '一共': 'yí gòng', '一路': 'yí lù', '假': 'jià', '哦': 'ò', '谁': 'shéi'}
NAMES |= {'小月', '小星', '安娜', '长城'}
VF = {'小月', '店员', '服务员'}  # partners voiced by a woman
bad, audio = [], []
def line(zh, en, voice):
    ws, toks = zh.split(), []
    for k, w in enumerate(ws):
        if w in P: toks.append([w]); continue
        gl = EXTRA.get(w) or gloss(w)
        if gl is None: bad.append(f'no gloss: {w}'); gl = '?'
        p = OVP.get(w) or ('kòng' if w == '空' and k and ws[k - 1] in ('有', '没') else None) or ctx(ws[k - 1] if k else '', w, ws[k + 1] if k + 1 < len(ws) else '') or py(w)
        gl = CG.get((w, p), gl); p = p.split()
        if len(p) != len(w) and not w.endswith('儿'): bad.append(f'pinyin/char mismatch {w} {p}')
        toks.append([w, p, gl])
    text = ''.join(t[0] for t in toks if t[0] not in ('……', '…'))
    a = hashlib.sha1(f'{voice}|{text}'.encode()).hexdigest()[:10]
    audio.append([a, text, voice])
    return {'t': toks, 'en': en, 'a': a}
D, DAY, cur, node = [], [], None, None
for l in open(f'{root}/convos.txt', encoding='utf8'):
    l = l.strip()
    if not l or l.startswith('#'): continue
    if l.startswith('='):
        i, lv, who, zh, en, setting = [x.strip() for x in l[1:].split('|')]
        cur = {'id': int(i), 'lv': int(lv), 'who': who, 'title': zh, 'en': en, 'set': setting, 'n': {}, 'v': 2 if who in VF else 3}; D.append(cur); continue
    if l.startswith('@'):
        i, lv, q, en = [x.strip() for x in l[1:].split('|')]
        cur = {'id': int(i), 'lv': int(lv), 'q': line(q, en, 0), 'k': [], 'h': [], 'm': []}; DAY.append(cur); continue
    if l.startswith('['): node = cur['n'][l[1:-1]] = {'l': [], 'o': []}; continue
    if l.startswith('>'):
        body, to = l[1:].rsplit('->', 1); zh, en = [x.strip() for x in body.split('|')]
        node['o'].append({**line(zh, en, 0), 'to': to.strip()}); continue
    if l.startswith('+'): cur['k'] = line(l[1:].strip(), '', 0)['t']; audio.pop(); continue
    if l.startswith('~'): cur['h'] = [line(x.strip(), '', 0)['t'] for x in l[1:].split('|')]; del audio[-len(cur['h']):]; continue
    if l.startswith('m '): zh, en = [x.strip() for x in l[2:].split('|')]; cur['m'].append(line(zh, en, 0)); continue
    zh, en = [x.strip() for x in l.split('|')]; node['l'].append(line(zh, en, cur['v']))
for d in D:
    if 'start' not in d['n']: bad.append(f"dialogue {d['id']} has no [start]")
    for k, n in d['n'].items():
        if not n['l']: bad.append(f"dialogue {d['id']} node {k} has no partner line")
        for o in n['o']:
            if o['to'] not in d['n']: bad.append(f"dialogue {d['id']} node {k} goes to missing {o['to']}")
    words = {t[0] for n in d['n'].values() for x in n['l'] + n['o'] for t in x['t'] if len(t) > 1}
    hi = sorted(w for w in words if w not in NAMES and w not in EXTRA and HSK.get(w, [9])[0] > d['lv'] + 1)
    print(f"dialogue {d['id']} L{d['lv']} {len(d['n'])} nodes, {sum(1 for n in d['n'].values() if not n['o'])} endings; above L{d['lv'] + 1}: {' '.join(hi)}", file=sys.stderr)
ids = [d['id'] for d in D]; assert ids == sorted(set(ids)), 'dialogue ids must be unique and in order'
if bad: print('\n'.join(dict.fromkeys(bad)), file=sys.stderr); sys.exit(1)
A = list({a[0]: a for a in audio}.values())
print('window.CONVOS=' + json.dumps({'d': D, 'day': DAY, 'A': A}, ensure_ascii=False, separators=(',', ':')) + ';')
