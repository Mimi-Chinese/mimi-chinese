"""Scan stories.js for likely mistakes: missing English or glosses, pinyin that does not match the characters,
Latin letters in Chinese text, and context readings that are often wrong (长 zhǎng/cháng, 睡着 zháo, 得 děi, 还了 huán).
Usage: python3 tools/check_quality.py stories.js. Prints counts and up to 6 examples per issue."""
import json,re,sys,collections
S=json.loads(open(sys.argv[1],encoding='utf8').read().strip()[len('window.STORIES='):-1])
c=collections.Counter();ex=collections.defaultdict(list)
def flag(k,s,i,x):
    c[k]+=1
    if len(ex[k])<6: ex[k].append(f"{s['id']}-{i}: "+''.join(t[0] for t in x['t']))
PRON={'我','你','他','她','我们','你们','他们','她们','咱们','大家','就','也','都','还','可能','今天','明天','现在','真'}
for s in S:
  for i,x in enumerate(s['s']):
    T=x['t']
    if not x.get('en'): flag('no English',s,i,x)
    for k,t in enumerate(T):
      if len(t)==1: continue
      w,p,g=t
      if re.search('[A-Za-z]',w): flag('latin in Chinese',s,i,x)
      n=len(w)-(1 if w.endswith('儿') and len(w)>1 and len(p)==len(w)-1 else 0)
      if len(p)!=n: flag('pinyin count',s,i,x)
      if g in ('?',''): flag('no gloss',s,i,x)
      prev=T[k-1][0] if k else ''; nxt=T[k+1][0] if k+1<len(T) else ''
      if w=='得' and p==['de'] and prev in PRON: flag('得 should be děi?',s,i,x)
      if w=='着' and prev=='睡' and p!=['zháo']: flag('睡着 zháo',s,i,x)
      if w=='还' and nxt=='了' and p!=['huán']: flag('还了 huán?',s,i,x)
      if w=='长' and nxt in ('得','出','高','胖','大','满') and p!=['zhǎng']: flag('长 zhǎng?',s,i,x)
      if w=='长' and prev in ('很','太','真','非常','多','好','头发','比较','更','最') and p!=['cháng']: flag('长 cháng?',s,i,x)
      if w=='了' and p!=['le']: flag('了 not le',s,i,x)
      if w=='地' and p==['dì'] and nxt and len(T[k+1])>1 and prev.endswith(('地','慢','快','高兴','认真','小心','安静','轻轻','慢慢','开心','静静','好好')): flag('地 de?',s,i,x)
      if w=='要' and p!=['yào']: flag('要 odd',s,i,x)
for k,v in c.most_common(): print(v,k); [print('   ',e) for e in ex[k]]
