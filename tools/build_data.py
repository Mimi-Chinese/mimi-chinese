"""Build stories.js from tools/stories.txt.
Pinyin and glosses come from tools/gloss.txt (context overrides), the HSK 3.0 list
(tools/hsk.json, from drkameleon/complete-hsk-vocabulary, MIT) and pypinyin.
Lines: "# 中文 | English" starts a story, "@ N" level (HSK 3.0, 1-6), "% unit" task unit,
"& genre" native-style text, "!" Your-turn line, ">" own chat message.
Checks each story: words above its level that weren't met in earlier stories
must stay at or under 5% of the words (95% comprehension), and every word needs a gloss."""
import json, sys, re
from pypinyin import pinyin, Style
root = sys.argv[1]
HSK = json.load(open(f'{root}/hsk.json', encoding='utf8'))
NAMES = {'老张', '老王', '小刘', '小张', '大黄','大明','小李','汤姆', '小雨', '雪儿', '小飞', '豆豆', '喵', '乐乐', '小红', '小明', '安娜', '米米', '大白', '小月', '小星', '小黑', '王老师', '上海', '外滩', '汪', '李', '小王', '西安', '长安', '兵马俑'}
OV = {'了':'le','只':'zhī','的':'de','吗':'ma','呢':'ne','吧':'ba','哪儿':'nǎr','大白':'dà bái','一':'yī','个':'gè','和':'hé','好':'hǎo','会':'huì','号':'hào','喂':'wéi','长安':'cháng ān','李':'lǐ','小王':'xiǎo wáng','西安':'xī ān','兵马俑':'bīng mǎ yǒng','啊':'a','几':'jǐ','两':'liǎng','米米':'mǐ mi','一起':'yì qǐ',
      '小月':'xiǎo yuè','小星':'xiǎo xīng','小黑':'xiǎo hēi','王老师':'wáng lǎo shī','得':'de','着':'zhe','地':'de','长':'cháng','还':'hái','都':'dōu','为什么':'wèi shén me','一点儿':'yì diǎnr','一下':'yí xià','一直':'yì zhí','一跳':'yí tiào','一整':'yì zhěng','差点儿':'chà diǎnr','画儿':'huàr','玩儿':'wánr','女孩儿':'nǚ háir','有点儿':'yǒu diǎnr','觉得':'jué de','东西':'dōng xi','早上':'zǎo shang','晚上':'wǎn shang','睡觉':'shuì jiào','漂亮':'piào liang','奶奶':'nǎi nai','爷爷':'yé ye','妹妹':'mèi mei','哥哥':'gē ge','爸爸':'bà ba','妈妈':'mā ma','事情':'shì qing','意思':'yì si','客气':'kè qi','认识':'rèn shi','休息':'xiū xi','告诉':'gào su','明白':'míng bai','商量':'shāng liang','阿姨':'ā yí','这么':'zhè me','什么':'shén me','怎么':'zěn me','他们':'tā men','我们':'wǒ men','你们':'nǐ men','她们':'tā men','同学们':'tóng xué men','朋友':'péng you','喜欢':'xǐ huan','聪明':'cōng ming','谢谢':'xiè xie','衣服':'yī fu','窗户':'chuāng hu','本子':'běn zi','桌子':'zhuō zi','饺子':'jiǎo zi','上面':'shàng mian','后面':'hòu mian','外面':'wài mian','下边':'xià bian','东边':'dōng bian','前边':'qián bian','外边':'wài bian','旁边':'páng biān','尾巴':'wěi ba','钥匙':'yào shi','那边':'nà bian','脑袋':'nǎo dai','下个':'xià ge','起来':'qǐ lai','出来':'chū lai','回来':'huí lai','过去':'guò qu','出去':'chū qu','进去':'jìn qu','学会':'xué huì','楼下':'lóu xià','大雨':'dà yǔ','大家':'dà jiā'}
gl = {}
for l in open(f'{root}/gloss.txt', encoding='utf8'):
    if l.strip(): w, g = l.rstrip('\n').split(' ', 1); gl[w] = g
P = set('，。！？：“”‘’、')
def py(w):
    if w in OV: return OV[w]
    cand = ' '.join(x[0] for x in pinyin(w, style=Style.TONE))
    forms = [f.lower().replace("'", ' ') for f in HSK.get(w, [0, []])[1]]
    if forms and cand not in forms and len(w) > 1: return forms[0]
    return cand
NUM = set('一二两三四五六七八九十几这那每哪半') 
def ctx(prev, w, nxt):
    """Readings that depend on the neighbouring words."""
    if w == '只': return 'zhī' if prev and (prev[-1] in NUM) else 'zhǐ'  # 一 只 猫 / 只 有
    if w == '得' and nxt == '了': return 'dé'  # 得 了 第一 名
    if w == '觉': return 'jiào'  # 睡 了 一 觉
    if w == '弹': return 'tán'
    if w == '教': return 'jiāo'
    if w == '种' and nxt in ('菜', '花', '树', '地', '了', '的', '着', '过'): return 'zhòng'
    if w == '还' and nxt in ('书', '钱', '给', '了'): return 'huán'
    if w == '着' and prev == '睡': return 'zháo'  # 睡 着 了 = fell asleep
    if w == '长' and (nxt in ('大', '高', '胖', '矮', '得', '出', '出来', '满', '苹果', '成') or prev in ('没有', '会', '能', '只', '树', '花', '草')): return 'zhǎng'  # to grow
    if w == '得' and prev in ('我', '你', '他', '她', '我们', '你们', '他们', '她们') and nxt not in P and nxt not in ('了', '很', '太', '非常', '特别', '真', '好', '不'): return 'děi'  # 你 得 学 = you have to
    if w == '舍不得': return 'shě bu de'
    return None
CG = {('只', 'zhǐ'): 'only', ('得', 'dé'): 'to get, win', ('觉', 'jiào'): 'a sleep, nap', ('还', 'huán'): 'to give back', ('种', 'zhòng'): 'to plant, grow', ('长', 'zhǎng'): 'to grow', ('着', 'zháo'): '(fall) asleep', ('得', 'děi'): 'must, have to'}
def gloss(w):
    if w in gl: return gl[w]
    if w in HSK:
        m = [x for x in HSK[w][2].split('; ') if not re.match(r'(\(bound form\)|abbr|erhua|variant|surname|old variant|used in)', x)] or HSK[w][2].split('; ')
        return '; '.join(m[:2]) if len('; '.join(m[:2])) <= 40 else m[0]
    return None
stories, cur, met, bad = [], None, set(), []
lines = [l.strip() for l in open(f'{root}/stories.txt', encoding='utf8') if l.strip()]
for l in lines:
    if l.startswith('#'):
        zh, en = [x.strip() for x in l[1:].split('|')]
        cur = {'id': len(stories) + 1, 'lv': 1, 'title': zh.replace(' ', ''), 'en': en, 's': []}; stories.append(cur); continue
    if l.startswith('@'): cur['lv'] = int(l[1:]); continue
    if l.startswith('%'): cur['kind'] = l[1:].strip(); continue
    # "& news" etc: native-style text (news, opinion, chat, sign, menu, notice, post); stays on its level shelf
    if l.startswith('&'): cur['g'] = l[1:].strip(); continue
    task = l.startswith('!')
    if task: l = l[1:].strip()
    me = l.startswith('>')  # chat genre: a message sent by "you" (right-hand bubble)
    if me: l = l[1:].strip()
    zh, en = [x.strip() for x in l.split('|')]
    toks = []
    ws = zh.split()
    for k, w in enumerate(ws):
        if w in P: toks.append([w]); continue
        g = gloss(w)
        if g is None: bad.append(f'no gloss: {w} (story {cur["id"]})'); g = '?'
        p = ctx(ws[k - 1] if k else '', w, ws[k + 1] if k + 1 < len(ws) else '') or py(w)
        g = CG.get((w, p), g)
        p = p.split()
        if len(p) != len([c for c in w]) and w not in ('一点儿','差点儿','有点儿','画儿','玩儿','女孩儿','哪儿'): bad.append(f'pinyin/char mismatch {w} {p}')
        toks.append([w, p, g])
    cur['s'].append({'t': toks, 'en': en, **({'task': 1} if task else {}), **({'me': 1} if me else {})})
report = []
for s in stories:
    words = [t[0] for x in s['s'] for t in x['t'] if len(t) > 1]
    ok = lambda w: w in NAMES or w in met or HSK.get(w, [9])[0] <= s['lv']
    # transparent compounds (十二, 第五, 大雨, 走走) count as known when every character is known
    oov = [w for w in words if not ok(w) and not (len(w) > 1 and all(ok(c) for c in w))]
    rate = len(oov) / len(words)
    s['new'] = sorted({w for w in words if w not in met and w not in NAMES})
    report.append(f"{s['id']:>2} L{s['lv']} {len(words):>3} words, {len(s['new']):>2} new, above level {rate:.0%} {' '.join(sorted(set(oov)))}")
    # task units and native-style texts (signs, news, chats) are stretch reads, so they may run denser
    if rate > (.15 if s.get('kind') == 'unit' else .10 if s.get('g') else .05) and s['id'] > 10: bad.append(f"story {s['id']} above-level {rate:.0%}: {set(oov)}")
    met |= set(words)
print('\n'.join(report), file=sys.stderr)
if bad: print('\n'.join(bad), file=sys.stderr); sys.exit(1)
print('window.STORIES=' + json.dumps(stories, ensure_ascii=False, separators=(',', ':')) + ';')
# stories.min.js: the same data for the app, with each distinct [word, pinyin, gloss] stored once
# (tokens become indexes into W). The tools keep reading stories.js.
W, wi = [], {}
def ix(t):
    if len(t) == 1: return t[0]
    k = json.dumps(t, ensure_ascii=False)
    if k not in wi: wi[k] = len(W); W.append(t)
    return wi[k]
mini = [{**st, 's': [{**x, 't': [ix(t) for t in x['t']]} for x in st['s']]} for st in stories]
J = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
open(f'{root}/../stories.min.js', 'w', encoding='utf8').write(
    'window.STORIES=(function(W,S){S.forEach(function(s){s.s.forEach(function(x){x.t=x.t.map(function(t){return typeof t==="number"?W[t]:[t];});});});return S;})(' + J(W) + ',' + J(mini) + ');\n')
