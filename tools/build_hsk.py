"""Write hsk.json for the app: the HSK 3.0 word list per level (1-6), space-separated.
Used by the HSK progress card. Source: tools/hsk.json (drkameleon/complete-hsk-vocabulary, MIT)."""
import json, os
root = os.path.dirname(os.path.abspath(__file__))
H = json.load(open(f'{root}/hsk.json', encoding='utf8'))
out = {str(lv): ' '.join(sorted(w for w, v in H.items() if v[0] == lv)) for lv in range(1, 7)}
json.dump(out, open(f'{root}/../hsk.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
