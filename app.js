{
const S = window.STORIES, $ = s => document.querySelector(s), app = $('#app');
const BYID = new Map(S.map(s => [s.id, s])), byId = id => BYID.get(+id);
const COLORS = ['var(--t1)','var(--t2)','var(--t3)','var(--t4)'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- state (on device) ---------- */
const KEY = 'mimi-zh-v1';
let st = {cards:{}, done:{}, time:{}, py:'all', tint:false, rate:0.8, goal:10};
try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} if (typeof pushSoon === 'function' && user) pushSoon(); };
const revive = c => { c.due = new Date(c.due); if (c.last_review) c.last_review = new Date(c.last_review); return c; };
Object.values(st.cards).forEach(x => revive(x.card));

/* ---------- FSRS ---------- */
const F = FSRS.fsrs(), R = FSRS.Rating;
const known = w => Object.values(st.cards).some(x => x.w === w && x.card.state === 2);
const dueList = () => Object.values(st.cards).filter(x => x.card.due <= new Date()).sort((a, b) => a.card.due - b.card.due);
const ival = d => { const m = (d - Date.now()) / 6e4; return m < 60 ? Math.max(1, Math.round(m)) + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd'; };

/* ---------- speech (browser voices for the prototype) ---------- */
let voices = [];
// best-sounding device voices first (Natural / Premium / Enhanced ones are far less robotic)
const vScore = v => (/natural|neural|premium|enhanced|siri|online/i.test(v.name) ? 4 : 0) + (/google/i.test(v.name) ? 2 : 0) + (/CN|Hans/i.test(v.lang) ? 1 : 0);
const loadV = () => { voices = speechSynthesis.getVoices().filter(v => /^zh(-|_)(CN|TW|Hans)/i.test(v.lang) || v.lang === 'zh').sort((a, b) => vScore(b) - vScore(a)); };
if ('speechSynthesis' in window) { loadV(); speechSynthesis.onvoiceschanged = loadV; }
let speaking = false, warned = false;
const toast = m => { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); } t.textContent = m; t.classList.add('up'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('up'), 5000); };
function say(text, {rate = st.rate, voice = 0, pitch = 1} = {}) {
  return new Promise(res => {
    if (!('speechSynthesis' in window) || (!voices.length && speechSynthesis.getVoices().length)) { if (!warned) { warned = true; toast('No Chinese voice on this device yet. Recorded audio plays when online; or add a Chinese voice in your phone settings.'); } return setTimeout(res, 600); }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN'; u.rate = rate; u.pitch = pitch;
    if (voices.length) u.voice = voices[voice % voices.length];
    stopAll(); speaking = true; u.onend = u.onerror = () => { speaking = false; res(); };
    speechSynthesis.speak(u);
  });
}
let AUD = null, cur_a = null;
// a new sound always cuts the previous one, so the tail of the last word never overlaps the next
function stopAll() { if (cur_a) { const o = cur_a; cur_a = null; o.onpause = o.onended = o.onerror = null; o.pause(); o.removeAttribute('src'); o.load(); o._done?.(); } if ('speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel(); }
if (document.querySelector('script[src="app.js"]')) fetch('audio/index.json').then(r => r.ok ? r.json() : null).then(j => { if (j) AUD = {s: new Set(j.s), w: new Set(j.w), t: new Set(j.t), c: new Set(j.c || []), n: j.voices.length}; }).catch(() => {});
const hexn = w => [...w].map(c => c.codePointAt(0).toString(16)).join('_');
function playFile(src, text) {
  return new Promise(res => {
    stopAll(); const a = new Audio(navigator.onLine ? src : undefined); cur_a = a; a.playbackRate = .5 + st.rate * .5;
    speaking = true; const end = () => { speaking = false; if (cur_a === a) cur_a = null; res(); }; a._done = res;
    a.onended = a.onpause = end; const fb = () => { if (cur_a !== a) return res(); cur_a = null; speaking = false; text ? say(text).then(res) : res(); }; a.onerror = fb;
    const go = () => { if (cur_a !== a) return res(); a.defaultPlaybackRate = a.playbackRate = .5 + st.rate * .5; return a.play().catch(e => e.name === 'NotAllowedError' ? end() : fb()); };
    // offline: play the saved copy as a blob (Safari can't stream media from the service worker cache)
    if (!navigator.onLine && 'caches' in window) caches.match(src, {ignoreSearch: true}).then(r => r ? r.blob() : null).then(b => { if (b) a.src = URL.createObjectURL(b); go(); }, go); else go();
  });
}
// recorded audio when the app has it, device voice otherwise
const dev = () => st.vc === 'device' && voices.length > 0;
// trial of a more natural voice (audio-trial/ from tools/voice_trial.py), for the stories it covers
let TRIAL = null; fetch('audio-trial/index.json').then(r => r.ok ? r.json() : null).then(j => { if (j) TRIAL = new Set(j.s); }).catch(() => {});
const trialKey = (id, i) => st.vc === 'trial' && TRIAL?.has(`${id}-${i}`);
const sayLine = (id, i) => trialKey(id, i) ? playFile(`audio-trial/s/${id}-${i}.mp3`, sentText(byId(id).s[i])) : id === 'own' || dev() ? say(sentText(id === 'own' ? ownCur.s[i] : byId(id).s[i])) : AUD?.s.has(`${id}-${i}`) ? playFile(`audio/s/${id}-${i}.mp3`, sentText(byId(id).s[i])) : say(sentText(byId(id).s[i]));
const sayWord = w => !dev() && AUD?.w.has(w) ? playFile(`audio/w/${hexn(w)}.mp3`, w) : say(w);
const sayDrill = (hz, v, o) => AUD?.t.has(hz) ? playFile(`audio/t/${hexn(hz)}-${v % AUD.n}.mp3`, hz) : say(hz, o);
const hush = () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); if (cur_a) cur_a.pause(); speaking = false; };

/* ---------- study time (weekly hours, no streak) ---------- */
const dk = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let studying = false, lastAct = Date.now();
['pointerdown', 'keydown', 'scroll'].forEach(e => addEventListener(e, () => lastAct = Date.now(), {passive: true}));
setInterval(() => {
  if (!studying || document.hidden || (Date.now() - lastAct > 9e4 && !speaking)) return;
  const k = dk(new Date()); st.time[k] = (st.time[k] || 0) + 5; save();
}, 5000);
function week() {
  const now = new Date(), mon = new Date(now); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - (mon.getDay() + 6) % 7);
  const days = [...Array(7)].map((_, i) => { const d = new Date(mon); d.setDate(d.getDate() + i); return {k: dk(d), s: st.time[dk(d)] || 0, today: dk(d) === dk(now)}; });
  return {days, h: days.reduce((a, d) => a + d.s, 0) / 3600};
}

/* ---------- bits ---------- */
const tone = p => { const m = 'āēīōūǖ|áéíóúǘ|ǎěǐǒǔǚ|àèìòùǜ'.split('|'); for (let i = 0; i < 4; i++) if ([...p].some(c => m[i].includes(c))) return i + 1; return 5; };
const ico = {
  back: '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  play: '<svg width="20" height="20" viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z" fill="currentColor"/></svg>',
  stop: '<svg width="20" height="20" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>',
  mic: '<svg width="34" height="34" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  ear: '<svg width="40" height="40" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
};
/* traditional characters (trad.json from tools/build_trad.py, OpenCC data) */
let TRAD = null, tradP = null;
const tradLoad = () => tradP || (tradP = fetch('trad.json').then(r => r.json()).then(j => TRAD = j).catch(() => { tradP = null; }));
const hzOf = (w, py) => { if (!st.trad || !TRAD) return w; if (w === '只' && py && py[0] === 'zhī') return '隻'; return TRAD.p[w] || [...w].map(c => TRAD.c[c] || c).join(''); };
if (st.trad) tradLoad();
const word = (t, extra = '') => {
  if (t.length === 1) return `<span class="w punc"><span class="py"></span><span class="hz">${esc(t[0])}</span></span>`;
  const [w, py] = t, hide = st.py === 'off' || (st.py === 'new' && known(w));
  return `<button class="w ${extra}" data-w="${esc(w)}"><span class="py" ${hide ? 'style="visibility:hidden"' : ''}>${py.map(p => `<span class="c${tone(p)}">${esc(p)}</span>`).join('')}</span><span class="hz">${[...hzOf(w, py)].map((c, i) => `<span class="c${tone(py[i] || '')}">${esc(c)}</span>`).join('')}</span></button>`;
};
// keep punctuation on the same line as its word (a lone "。" must never wrap to a new line)
const CLOSE = /^[，。！？：；、”’）》…,.!?:;)\]]+$/, OPEN = /^[“‘（《(\[]+$/;
const words = (ts, f = t => word(t)) => { const g = []; let open = '';
  ts.forEach(t => { const h = f(t);
    if (t.length === 1 && CLOSE.test(t[0]) && g.length) g[g.length - 1] += h;
    else if (t.length === 1 && OPEN.test(t[0])) open += h;
    else { g.push(open + h); open = ''; } });
  if (open) g.push(open);
  return g.map(x => `<span class="wg">${x}</span>`).join(''); };
const sentText = s => s.t.map(t => t[0]).join('');

/* ---------- home ---------- */
function moon(f) {
  f = Math.min(1, f); const y = 100 - f * 100;
  return `<svg class="moon" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="mc"><circle cx="50" cy="50" r="46"/></clipPath></defs>
  <circle cx="50" cy="50" r="46" fill="#fff8f0" opacity=".18"/>
  <path clip-path="url(#mc)" fill="#fff8f0" d="M-5 ${y} Q 20 ${y - 7} 45 ${y} T 105 ${y} V 110 H -5 Z"><animate attributeName="d" dur="5s" repeatCount="indefinite"
   values="M-5 ${y} Q 20 ${y - 7} 45 ${y} T 105 ${y} V 110 H -5 Z;M-5 ${y} Q 20 ${y + 7} 45 ${y} T 105 ${y} V 110 H -5 Z;M-5 ${y} Q 20 ${y - 7} 45 ${y} T 105 ${y} V 110 H -5 Z"/></path>
  <circle cx="50" cy="50" r="46" fill="none" stroke="#fff8f0" stroke-width="3"/></svg>`;
}
const SPINE = ['#1f45c8', '#e9b949', '#1b1613', '#13a37c', '#c9c2b8', '#9cc0ee', '#6b4fd8', '#1f45c8', '#e9b949', '#13a37c'];
// three small things for today; each ticks itself off from what you actually did
function planBox(nx) {
  const today = dk(new Date()), due = dueList().length, readToday = Object.values(st.done).some(t => typeof t === 'number' && dk(new Date(t)) === today);
  const nc = Object.keys(st.cards).length;
  const items = [nc ? [due === 0, due ? `Review ${due} word${due > 1 ? 's' : ''}` : 'Reviews done', 'review', '~5 min'] : [false, 'Save a word while reading', `story-${nx.id}`, 'tap any word'],
    [readToday, readToday ? 'Read a story' : `Read “${nx.en}”`, `story-${nx.id}`, '~5 min'],
    [st.toneDay === today, 'One tone set', 'tones', '~2 min']];
  const n = items.filter(x => x[0]).length;
  return `<section class="plan"><div class="k">Today · ${n === 3 ? 'all done, nice work' : `${n} of 3 done`}</div>${items.map(([ok, l, g, t]) => `<button class="pl ${ok ? 'ok' : ''}" data-go="${g}"><i aria-hidden="true">${ok ? '✓' : ''}</i><b>${esc(l)}</b><small>${t}</small></button>`).join('')}</section>`;
}
function home() {
  const w = week(), hr = new Date().getHours();
  const greet = hr < 11 ? ['早上好', 'Good morning'] : hr < 18 ? ['下午好', 'Good afternoon'] : ['晚上好', 'Good evening'];
  const met = new Set(S.filter(s => st.done[s.id]).flatMap(wordsOf));
  const sm = smartNext(), nx = sm.s;
  app.innerHTML = `<header class="hero"><div class="big" aria-hidden="true">月</div><button class="help" data-guide="g-week" aria-label="How to use">?</button>
   <div class="hello"><b>${greet[0]}</b>${greet[1]}</div>
   <div class="moonrow">${moon(w.h / st.goal)}<div><h1>${w.h < 10 ? w.h.toFixed(1) : Math.round(w.h)} / ${st.goal} h</h1>
   <p>this week. The moon fills as you read and listen.</p>
   <div class="days">${w.days.map((d, i) => `<i class="${d.s >= 60 ? 'on' : ''} ${d.today ? 'today' : ''}" title="${'MTWTFSS'[i]}"><b>${'MTWTFSS'[i]}</b></i>`).join('')}</div></div></div></header>
   ${startCard()}
   ${testDue() ? `<a class="due" href="#test"><b>${lastTest() ? 'Monthly level check is due' : 'Find your level'}</b><span>10 minutes · reading and listening · start →</span></a>` : ''}${nudgeCard()}
   ${planBox(nx)}
   <section class="next"><div class="k">${st.done[nx.id] ? 'Read it again' : sm.p ? `Picked for you · you've met ${Math.round(sm.p * 100)}% of its words` : 'Up next'} · level ${nx.lv || 1}</div><h2>${esc(nx.title)}</h2><span class="en">${esc(nx.en)}</span>
    <p class="first">${esc(sentText(nx.s[0]))}</p><button class="btn red" data-story="${nx.id}">${ico.play}Start reading</button></section>
   <button class="libbtn" data-go="library"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>Find a story</span><small>${S.length.toLocaleString()} · search, topics, levels</small></button>
   ${[...new Set(S.filter(s => !s.kind).map(s => s.lv || 1))].sort().map(lv => { const L = S.filter(s => (s.lv || 1) === lv && !s.kind); return `<div class="shelfhead"><h3>Level ${lv}</h3><span>${L.filter(s => st.done[s.id]).length} of ${L.length} read</span></div>
   <div class="shelf" aria-label="Level ${lv} stories">${(() => { const f = Math.max(0, L.findIndex(s => !st.done[s.id])), a = Math.max(0, Math.min(f - 4, L.length - 30)); return L.slice(a, a + 30).map((s, k0) => { const k = a + k0, i = s.id - 1, c = SPINE[i % SPINE.length], h = 240 + (i * 53 % 6) * 14, t = s.title.replace(/[，？！]/g, '');
     return `<button class="spine ${st.done[s.id] ? 'read' : ''}" data-story="${s.id}" aria-label="Level ${lv} story ${k + 1}: ${esc(s.en)}"
     style="background:${c};color:${['#e9b949', '#c9c2b8', '#9cc0ee'].includes(c) ? '#1b1613' : '#fff'};width:${58 + (i * 37 % 5) * 7}px;height:${h}px"><b style="font-size:${Math.min(30, Math.floor((h - 80) / [...t].length))}px">${esc(t)}</b><small>${k + 1}</small></button>`; }).join('') + (L.length > 30 ? `<button class="spine more" data-libl="${lv}" aria-label="All ${L.length} level ${lv} stories"><b>全部</b><small>All ${L.length}</small></button>` : ''); })()}</div>`; }).join('')}
   <div class="shelfhead"><h3>Out in the world</h3><span>real-life units, each ends with your turn to speak</span></div>
   <div class="tickets">${S.filter(s => s.kind === 'unit').map(s => `<button class="ticket ${st.done[s.id] ? 'read' : ''}" data-story="${s.id}"><b>${esc(s.title)}</b><span>${esc(s.en)}</span><small>Level ${s.lv}${st.done[s.id] ? ' · done' : ''}</small></button>`).join('')}</div>
   <section class="next"><div class="row2 row3"><button class="btn ghost2" data-go="own">Read any text</button><button class="btn ghost2" data-go="translate">Translate</button><button class="btn ghost2" data-go="dict">Dictionary</button><button class="btn ghost2" data-go="listen">${ico.ear.replace('width="40" height="40"', 'width="22" height="22"')}Listen mode</button></div><p class="k" style="margin-top:8px">Paste or photograph any Chinese, translate anything, look words up in English or pinyin, or play stories hands free on walks.</p></section>
   <div class="stats"><div>${met.size}<small>words met</small></div><div>${Object.keys(st.cards).length}<small>saved</small></div><div>${Object.values(st.cards).filter(x => x.card.state === 2).length}<small>learned</small></div></div>
   <a class="due road" href="#me" id="road"><b>Road to HSK 5</b><span>see which HSK words you know →</span></a>`;
  hskWords().then(H => { const r = $('#road'); if (!r) return; const {k} = knownAt(), n = [1, 2, 3, 4, 5].reduce((s, l) => s + H[l].filter(w => k.has(w)).length, 0); r.querySelector('span').textContent = `${n.toLocaleString()} of ${CUM[5].toLocaleString()} HSK 1-5 words known →`; }).catch(() => {});
  // long shelves: open each one at its first unread story
  document.querySelectorAll('.shelf').forEach(sh => { const u = sh.querySelector('.spine:not(.read)'); if (u && u.offsetLeft > sh.clientWidth) sh.scrollLeft = u.offsetLeft - 22; });
  // the welcome slides + First steps card already introduce the app; the full guide stays one tap away (?)
  if (!st.seenGuide) { st.seenGuide = true; save(); }
}
function guide(id) { $('#guide').classList.add('up'); $('#guide').scrollTop = 0; if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({block: 'start'}), 350); }

/* ---------- reader ---------- */
let cur = null, playing = false;
// native-style texts: written the way Chinese people write them, shown in their usual form
const GENRE = {news: 'News report', opinion: 'Opinion', chat: 'Group chat', sign: 'Signs and notices', menu: 'Menu', notice: 'Notice', post: 'Social post', ad: 'Advert', review: 'Review', email: 'Email'};
function reader(id) {
  const s = id === 'own' ? ownCur : byId(id); if (!s) return go(id === 'own' ? 'own' : 'home'); cur = s;
  app.innerHTML = `<div class="bar"><button class="icon" data-go="${s.own ? 'own' : 'home'}" aria-label="Back">${ico.back}</button><h2>${esc(s.en)}</h2>
   <button class="qa" data-guide="g-read" aria-label="How to use">?</button><button class="btn red" id="all" style="height:44px">${ico.play}Listen</button></div>
   <div class="pills" role="group" aria-label="Pinyin">${[['all', 'Pinyin on'], ['new', 'Only new words'], ['off', 'Pinyin off']].map(([k, l]) => `<button class="pill ${st.py === k ? 'on' : ''}" data-py="${k}" aria-pressed="${st.py === k}">${l}</button>`).join('')}
   <button class="pill ${st.en ? 'on' : ''}" id="entog" aria-pressed="${!!st.en}">English</button>
   <button class="pill ${st.tint ? 'on' : ''}" id="tint" aria-pressed="${!!st.tint}">Colour characters</button>
   <button class="pill ${rsOpen ? 'on' : ''}" id="aa" aria-expanded="${rsOpen}" aria-label="Reading settings">Aa</button></div>
   ${rsOpen ? rsetBox() : ''}
   <div class="pills seg" role="group" aria-label="Speed">${[[.4, 'Very slow'], [.6, 'Slow'], [.8, 'Relaxed'], [1, 'Normal']].map(([r, l]) => `<button class="pill ${Math.abs(st.rate - r) < .05 ? 'on' : ''}" data-spd="${r}" aria-pressed="${Math.abs(st.rate - r) < .05}">${l}</button>`).join('')}</div>
   <article class="story ${st.tint ? 'tint' : ''} ${s.g ? `g-${s.g}` : ''}" style="--hzs:${st.fsz || 30}px">${s.own ? '' : cover(s)}<h1>${esc(hzOf(s.title))}</h1><p class="sub">${s.own ? 'Your text · tap any word for its meaning' : `${s.kind ? 'Real-life unit' : `Level ${s.lv || 1}`}${s.g ? ` · ${GENRE[s.g] || s.g}` : ''} · tap any word · EN shows the translation`}</p>${s.kind === 'unit' ? `<button class="btn red" data-go="talk-${s.id}" style="margin:0 0 10px">Role-play this dialogue</button>` : ''}
   ${s.s.map((x, i) => `${x.task && !s.s[i - 1]?.task ? '<h2 class="yt">Your turn</h2><p class="sub">Say each line, then check your tones in Speak.</p>' : ''}<div class="sent ${st.en ? 'open' : ''} ${x.task ? 'task' : ''} ${x.me ? 'me' : ''}" data-i="${i}"><button class="icon say" data-say="${i}" aria-label="Play sentence">${ico.play}</button>
     <div class="line">${words(x.t, t => word(t, t.length > 1 && st.cards[t[0]] ? 'saved' : ''))}</div>${x.en ? `<button class="tr" data-tr="${i}">EN</button>` : ''}${x.task ? `<button class="tr prac" data-prac="${i}">Practice in Speak</button>` : ''}<span class="en">${esc(x.en)}</span></div>`).join('')}
   ${gramBox(s)}
   ${s.own ? '' : '<button class="wlink srep" id="srep">Spotted a mistake? Report it</button>'}
   ${s.own ? '' : `<div class="done"><button class="stamp ${st.done[s.id] ? '' : 'pending'}" id="fin" style="${st.done[s.id] ? '' : 'opacity:.35'}">读<small>${st.done[s.id] ? 'Read' : 'Mark as read'}</small></button><div id="after">${st.done[s.id] ? afterRead() : ''}</div></div>`}</article>`;
  studying = true;
  if (st.trad && !TRAD) tradLoad().then(() => { if (cur === s && TRAD) reader(id); });
}
let rsOpen = false;
const rsetBox = () => { const row = (lbl, items) => `<div class="rrow"><span>${lbl}</span><div class="pills seg">${items.map(([on, attr, l]) => `<button class="pill ${on ? 'on' : ''}" ${attr} aria-pressed="${on}">${l}</button>`).join('')}</div></div>`;
  return `<div class="rset" role="group" aria-label="Reading settings">
   ${row('Text size', [[24, 'S'], [30, 'M'], [38, 'L'], [46, 'XL']].map(([v, l]) => [(st.fsz || 30) === v, `data-fsz="${v}"`, l]))}
   ${row('Characters', [[!st.trad, 'data-trad="0"', '简 Simplified'], [!!st.trad, 'data-trad="1"', '繁 Traditional']])}
   ${row('Voice', [[!dev() && st.vc !== 'trial', 'data-vc="mimi"', 'Mimi\'s recordings'], [dev(), 'data-vc="device"', 'This phone\'s voice'], ...(TRIAL ? [[st.vc === 'trial', 'data-vc="trial"', 'New voice (trial)']] : [])])}
   ${st.vc === 'trial' ? `<p class="k">The new voice is only on Level 1 stories 1 to 3 for now. Other stories keep Mimi's recordings.</p>` : ''}
   ${st.vc !== 'device' ? '' : !voices.length ? '<p class="k">No Chinese voice on this phone yet. On iPhone: Settings, Accessibility, Spoken Content, Voices, Chinese; pick one marked Enhanced or Premium.</p>' : `<p class="k">Phone voice: ${esc(voices[0].name)}. Enhanced or Premium voices from your phone's settings sound most natural.</p>`}</div>`; };
/* ---------- grammar patterns: found automatically in each story, so new stories get notes too ---------- */
// re runs on "|word|word|…|"; lv = highest story level that still shows it (basics stop showing once you are past them)
const GRAM = [
  ['了', /\|了\|/, 2, ['了'], 'After a verb: the action is done (我吃了 = I ate). At the end of a sentence: something has changed (下雨了 = it\'s raining now).'],
  ['过', /\|[一-鿿]+\|过\|/, 3, ['过'], 'Verb + 过 = you have done it at some time (我去过北京 = I have been to Beijing).'],
  ['着', /\|着\|/, 4, ['着'], 'Verb + 着 = a lasting state or something going on in the background (门开着 = the door is open).'],
  ['得', /\|得\|/, 4, ['得'], 'Verb + 得 + description = how well or how much (说得很好 = speaks very well).'],
  ['正在 / 在 + verb', /\|正在\|/, 3, ['正在'], '正在 before a verb = doing it right now (他正在吃饭).'],
  ['已经…了', /\|已经\|.*\|了\|/, 4, ['已经', '了'], 'Already (我已经吃了 = I already ate).'],
  ['要…了 / 快…了', /(\|要\||\|快要\||(?<!很)\|快\|)(?!就)[^。！？，]*\|了\|[。！？]/, 3, ['快', '要', '快要', '了'], 'About to happen (要下雨了 = it\'s about to rain).'],
  ['比', /\|比\|[^。！？，”|]/, 5, ['比'], 'A 比 B + adjective = A is more … than B (猫比狗小 = cats are smaller than dogs).'],
  ['跟…一样', /\|(跟|和)\|.*\|一样\|/, 5, ['跟', '一样'], 'A 跟 B 一样 = A is the same as B.'],
  ['把', /\|把\|/, 5, ['把'], '把 + thing + verb = do something to that thing (把门打开 = open the door). The thing comes before the verb.'],
  ['被', /\|被\|/, 5, ['被'], '被 = passive: the subject has something done to it (鱼被猫吃了 = the fish was eaten by the cat).'],
  ['因为…所以', /\|因为\|.*\|所以\|/, 5, ['因为', '所以'], 'Because … so … Chinese often uses both halves.'],
  ['虽然…但是', /\|虽然\|.*\|(但是|可是|但)\|/, 5, ['虽然', '但是', '可是', '但'], 'Although … (but) … Chinese keeps the "but".'],
  ['如果…就', /\|如果\|/, 5, ['如果', '就'], 'If … then … (如果下雨，我就不去).'],
  ['一…就', /\|一\|(?!(只|个|本|张|件|位|次|天|年|条|杯|碗|块|点|下|些|种|家|起|样|直|定|共|会儿|半|边|片)\|)[一-鿿]+\|[^，。！？]*\|就\|/, 5, ['一', '就'], 'As soon as … (他一回家就睡觉 = he sleeps as soon as he gets home).'],
  ['先…再 / 然后', /\|先\|.*\|(再|然后)\|/, 5, ['先', '再', '然后'], 'First … then …'],
  ['一边…一边', /\|一边\|.*\|一边\|/, 5, ['一边'], 'Doing two things at once (一边吃一边说).'],
  ['又…又', /\|又\|.*\|又\|/, 5, ['又'], 'Both … and … for two qualities (又便宜又好吃).'],
  ['越来越', /越\|?来\|?越/, 5, ['越来越', '越', '来'], 'More and more (天气越来越冷).'],
  ['越…越', /\|越\|[^来].*\|越\|/, 5, ['越'], 'The more … the more … (越学越喜欢).'],
  ['不但…而且', /\|不但\|.*\|而且\|/, 5, ['不但', '而且'], 'Not only … but also …'],
  ['只要…就', /\|只要\|.*\|(就|都|也|会)\|/, 5, ['只要', '就'], 'As long as … then …'],
  ['连…都 / 也', /\|连\|.*\|(都|也)\|/, 5, ['连', '都', '也'], 'Even … (连猫都知道 = even the cat knows).'],
  ['除了…以外', /\|除了\|/, 5, ['除了', '以外', '还', '都'], 'Except … / besides … (除了米米，大家都来了).'],
  ['是…的', /\|是\|[^。！？]*\|(坐|从|在|跟|和|昨天|去年)\|[^。！？]*\|的\|[。！？]/, 5, ['是', '的'], 'Stresses when, where or how something happened (我是坐火车来的 = I came by train).'],
  ['吗 questions', /\|吗\|[？?]/, 1, ['吗'], 'Add 吗 to the end of a statement to make a yes/no question (你好吗？).', 1],
  ['呢', /\|呢\|/, 2, ['呢'], 'What about …? (我很好，你呢？) or an ongoing action (他在看书呢).', 1],
  ['没 / 没有 (didn\'t)', /\|(没|没有)\|[一-鿿]/, 2, ['没', '没有'], '没 before a verb = did not / have not (我没去). 不 is for habits and the future.', 1],
  ['想 + verb', /\|想\|[一-鿿]/, 2, ['想'], 'Would like to / want to (我想喝茶).', 1],
  ['会 / 能 / 可以', /\|(会|能|可以)\|[一-鿿]/, 2, ['会', '能', '可以'], '会 = know how to or will; 能 = able to; 可以 = allowed to / may.', 1],
  ['太…了', /\|太\|[^。！？]*\|了\|/, 2, ['太', '了'], 'Too … / so … (太好了！ = great!).', 1],
  ['吧', /\|吧\|/, 2, ['吧'], 'Softens a suggestion (我们走吧 = let\'s go) or checks a guess (你是小月吧？).', 1],
  ['一点儿 / 有点儿', /\|(一点儿|有点儿|有一点儿)\|/, 3, ['一点儿', '有点儿', '有一点儿'], '有点儿 + adjective = a bit (usually negative: 有点儿累). adjective + 一点儿 = a bit more (快一点儿).', 2],
  ['还是 (or?)', /\|还是\|[^。！]*？/, 3, ['还是'], 'Or, in questions (你喝茶还是咖啡？). In statements use 或者.', 2],
  ['别', /\|别\|/, 3, ['别'], 'Don\'t … (别担心 = don\'t worry).', 2],
  ['应该', /\|应该\|/, 3, ['应该'], 'Should / ought to (你应该休息).', 2],
  ['最 / 更', /\|(最|更)\|/, 3, ['最', '更'], '最 = most (最好); 更 = even more (更快).', 2],
  ['…的时候', /\|时候\|/, 3, ['时候', '的'], 'When … (我小的时候 = when I was little). The time clause comes first.', 2],
  ['以前 / 以后', /\|(以前|以后|之前|之后)\|/, 3, ['以前', '以后', '之前', '之后'], 'Before / after. Comes after the event (吃饭以后 = after eating).', 2],
  ['verb + 一下', /\|一下\|/, 3, ['一下'], 'Do something briefly or politely (看一下 = take a look).', 2],
  ['给 + person', /\|给\|[一-鿿]/, 3, ['给'], 'To / for someone (给妈妈打电话 = call mum).', 2],
  ['可能', /\|可能\|/, 3, ['可能'], 'Maybe / possibly (他可能不来了).', 2],
  ['才', /\|才\|/, 4, ['才'], 'Only then / not until (他十点才起床 = he didn\'t get up until ten). Opposite feeling to 就.', 3],
  ['或者', /\|或者\|/, 4, ['或者'], 'Or, in statements (今天或者明天都可以).', 3],
  ['让 / 叫 (make someone)', /\|(让|叫)\|[一-鿿]+\|[一-鿿]/, 4, ['让', '叫'], 'Let / make someone do something (妈妈让我睡觉).', 3],
  ['好像', /\|好像\|/, 4, ['好像'], 'Seems like (好像要下雨了).', 3],
  ['为了', /\|为了\|/, 4, ['为了'], 'In order to / for the sake of (为了健康，他每天跑步).', 3],
  ['A 没有 B 那么…', /\|没有\|[一-鿿]+\|(这么|那么)\|/, 4, ['没有', '这么', '那么'], 'A is not as … as B (今天没有昨天那么冷).', 3],
  ['Result: 完 / 到 / 懂 / 见', /\|[一-鿿]+\|(完|到|懂|见)\|/, 4, ['完', '到', '懂', '见'], 'Verb + result: 吃完 (finish eating), 找到 (find), 听懂 (understand by hearing), 看见 (see).', 3],
  ['Direction: 进来 / 出去…', /\|(进|出|上|下|回|过|起)\|?(来|去)\|/, 4, ['来', '去', '进来', '出去', '回来', '上来', '下来', '起来', '过来', '回去'], 'Verb + 来 (toward the speaker) / 去 (away): 走进来, 跑出去, 拿回来.', 3],
  ['终于', /\|终于\|/, 4, ['终于'], 'Finally, after waiting (他终于来了).', 3],
  ['差不多', /\|差不多\|/, 4, ['差不多'], 'About the same / almost (我们差不多高).', 3],
  ['Can / can\'t: 看得懂 / 听不懂', /\|[一-鿿]+\|?(得|不)\|?(懂|到|完|见|动|下|了)\|/, 5, ['得', '不', '懂', '到', '完', '动'], 'Verb + 得/不 + result = can / can\'t manage it (听不懂 = can\'t understand; 吃得完 = can finish).', 4],
  ['只有…才', /\|只有\|.*\|才\|/, 5, ['只有', '才'], 'Only if … (只有多练习，才能说好).', 4],
  ['一…也不 / 都没', /\|一\|[一-鿿]*\|?[^。！？]*\|(也|都)\|(不|没)/, 5, ['一', '也', '都', '不', '没'], 'Not even one (一个人也没有 = not a single person).', 4],
  ['只好', /\|只好\|/, 5, ['只好'], 'Had no choice but to (下雨了，我们只好回家).', 4],
  ['本来', /\|本来\|/, 5, ['本来'], 'Originally / at first (我本来想去，后来没去).', 4],
  ['对…来说', /\|对\|.*\|来说\|/, 6, ['对', '来说'], 'For … / from …\'s point of view (对我来说，中文不难).', 5],
  ['不管 / 无论…都', /\|(不管|无论)\|/, 6, ['不管', '无论', '都'], 'No matter … (不管多累，他都去跑步).', 5],
  ['即使…也', /\|即使\|/, 6, ['即使', '也'], 'Even if … (即使下雨，我也去).', 5],
  ['既然…就', /\|既然\|/, 6, ['既然', '就'], 'Since (given that) … (既然来了，就多住几天).', 5],
  ['否则', /\|否则\|/, 6, ['否则'], 'Otherwise (快走，否则会迟到).', 5],
  ['于是', /\|于是\|/, 6, ['于是'], 'So / thereupon, in stories (天黑了，于是我们回家了).', 5],
  ['难道', /\|难道\|/, 6, ['难道'], 'Rhetorical: surely not …? (难道你不知道吗？).', 5],
  ['不是…而是', /\|不是\|.*\|而是\|/, 6, ['不是', '而是'], 'Not … but rather … (他不是不想去，而是没时间).', 5],
  ['竟然', /\|竟然\|/, 6, ['竟然'], 'Unexpectedly / to my surprise (他竟然忘了).', 5],
  ['甚至', /\|甚至\|/, 6, ['甚至'], 'Even (he even …) (他甚至不知道她的名字).', 5],
  ['由于 / 随着', /\|(由于|随着)\|/, 6, ['由于', '随着'], '由于 = due to (formal); 随着 = along with, as … changes.', 5],
  ['尽管', /\|尽管\|/, 6, ['尽管', '但是', '还是'], 'Although / despite (formal 虽然).', 5],
];
function grammarNotes(s) {
  const lv = s.kind ? 3 : s.lv || 1, out = [];
  for (const [name, re, max, keys, note] of GRAM) {
    if (lv > max) continue;
    const x = s.s.find(x => re.test('|' + x.t.map(t => t[0]).join('|') + '|'));
    if (x) out.push({name, keys, note, x});
  }
  return out.slice(0, 4);
}
const gramBox = s => { const g = grammarNotes(s); return g.length ? `<section class="gram"><h2>Patterns in this story</h2>${g.map(({name, keys, note, x}) => `<details><summary><b>${esc(name)}</b></summary><p>${esc(note)}</p><p class="gx">${x.t.map(t => keys.includes(t[0]) ? `<mark>${esc(t[0])}</mark>` : esc(t[0])).join('')}<br><small>${esc(x.en)}</small></p></details>`).join('')}</section>` : ''; };
function afterRead() {
  const nx = smartNext().s, d = dueList().length;
  return `${cur && !cur.own && cur.s.filter(x => !x.task).length >= 4 ? `<button class="btn ghost2" data-go="quiz-${cur.id}">${ico.ear.replace('width="40" height="40"', 'width="22" height="22"')}Listening check</button>` : ''}${nx ? `<button class="btn red" data-story="${nx.id}">Next story →</button>` : ''}${d ? `<button class="btn ghost2" data-go="review">Review ${d} word${d > 1 ? 's' : ''}</button>` : ''}`;
}
async function playFrom(i) {
  playing = true; $('#all').innerHTML = ico.stop + 'Stop';
  for (; i < cur.s.length && playing; i++) {
    document.querySelectorAll('.sent').forEach(e => e.classList.toggle('live', +e.dataset.i === i));
    document.querySelector(`.sent[data-i="${i}"]`)?.scrollIntoView({block: 'center', behavior: 'smooth'});
    await sayLine(cur.id, i);
  }
  stopPlay();
}
function stopPlay() { playing = false; hush(); document.querySelectorAll('.sent.live').forEach(e => e.classList.remove('live')); const a = $('#all'); if (a) a.innerHTML = ico.play + 'Listen'; }

/* ---------- character breakdown + stroke order ---------- */
let STK = null;
const strokes = () => STK || (STK = fetch('strokes.json').then(r => r.json()).catch(() => ({})));
let svgN = 0;
function strokeSvg(g) {
  const id = 'k' + (++svgN);
  return `<svg viewBox="0 0 1024 1024" class="stk" role="img" aria-label="Stroke order, tap to replay"><g transform="scale(1,-1) translate(0,-900)">${g[0].map((s, i) => `<clipPath id="${id}-${i}"><path d="${s}"/></clipPath><path d="${s}" class="ghost"/>
    <path d="M${g[1][i].map(p => p.join(' ')).join(' L')}" clip-path="url(#${id}-${i})" class="ink" pathLength="1" style="animation-delay:${i * .45}s"/>`).join('')}</g></svg>`;
}
function charBlocks(w) {
  const C = window.CHARS || {};
  return [...new Set(w)].filter(c => C[c]).map(c => { const x = C[c], auto = /hints at the meaning|gives the sound/.test(x.h || '');
    return `<div class="cb"><button class="cstk" data-ch="${esc(c)}" aria-label="Replay stroke order of ${esc(c)}"><span class="hzph">${esc(c)}</span></button>
     <div class="cinfo"><div class="cdef"><b>${esc(c)}</b> ${esc(x.d)}</div>
     <div class="parts">${x.p.map(p => { const hg = auto && (x.h.match(new RegExp(`${p[0]} \\(([^)]+)\\) hints at the meaning`)) || [])[1];
       return `<span class="part ${p[3]}"><b>${esc(p[0])}</b>${p[3] === 'sound' ? ' ' + esc(p[2]) : (hg || p[1]) ? ' ' + esc(hg || p[1]) : ''}${p[3] ? `<small> · ${p[3]}</small>` : ''}</span>`; }).join('<i>+</i>')}</div>
     ${x.h && !auto ? `<p class="hint">${esc(x.h)}</p>` : ''}</div></div>`; }).join('');
}
async function fillStrokes(root) {
  const G = await strokes();
  root.querySelectorAll('.cstk').forEach(b => { const g = G[b.dataset.ch]; if (g) b.innerHTML = strokeSvg(g); });
}

/* ---------- word drawer ---------- */
let pick = null;
function openWord(btn) {
  const sEl = btn.closest('.sent'), si = +sEl.dataset.i, tok = cur.s[si].t.find(t => t[0] === btn.dataset.w);
  pick = {w: tok[0], p: tok[1], g: tok[2], story: cur.own ? null : cur.id, si};
  $('#dhz').innerHTML = [...hzOf(tok[0], tok[1])].map((c, i) => `<span class="c${tone(tok[1][i] || '')}">${esc(c)}</span>`).join('');
  $('#dpy').textContent = tok[1].join(''); $('#dgl').textContent = tok[2];
  $('#dchars').innerHTML = charBlocks(tok[0]); fillStrokes($('#dchars'));
  const has = !!st.cards[tok[0]];
  $('#dsave').textContent = has ? 'Saved ✓ (tap to remove)' : 'Save to review';
  $('#chop').classList.toggle('hit', false); $('#chop').style.opacity = has ? 1 : 0;
  $('#drawer').classList.add('up');
  sayWord(tok[0]);
}
const closeWord = () => $('#drawer').classList.remove('up');
function saveWord() {
  if (!pick) return;
  if (st.cards[pick.w]) { delete st.cards[pick.w]; save(); $('#chop').style.opacity = 0; $('#dsave').textContent = 'Save to review';
    document.querySelectorAll(`.w[data-w="${CSS.escape(pick.w)}"]`).forEach(e => e.classList.remove('saved')); return badge(); }
  const sent = cur.s[pick.si];
  st.cards[pick.w] = {...pick, sent: sent.t, en: sent.en, card: FSRS.createEmptyCard(new Date()), at: Date.now()};
  save(); $('#chop').style.opacity = ''; $('#chop').classList.add('hit');
  $('#dsave').textContent = 'Saved ✓ (tap to remove)';
  document.querySelectorAll(`.w[data-w="${CSS.escape(pick.w)}"]`).forEach(e => e.classList.add('saved'));
  badge();
}

/* ---------- review (FSRS sentence cards) ---------- */
let rv = null;
function review() {
  studying = true;
  if (rmode !== 'cards') return game();
  const due = dueList(), total = Object.keys(st.cards).length;
  if (!due.length) {
    const next = Object.values(st.cards).sort((a, b) => a.card.due - b.card.due)[0];
    app.innerHTML = `<div class="deck">${modePills()}<div class="empty"><b>${total ? '空' : '记'}</b><p>${total ? `All caught up. Next card in ${ival(next.card.due)}.` : 'No cards yet. Tap a word in a story and press Save.'}</p><div class="row2 ebtns"><button class="btn red" data-go="home">Read a story</button>${total ? '' : `<button class="btn ghost2" data-go="words-${hskStart()}">Add common words</button>`}</div></div>
     <div class="count"><span><b>${total}</b> saved</span><span><b>${Object.values(st.cards).filter(x => x.card.state === 2).length}</b> learned</span></div></div>`;
    return;
  }
  rv = due[0]; const prev = F.repeat(rv.card, new Date());
  app.innerHTML = `<div class="deck">${modePills()}<div class="count"><span><b>${due.length}</b> due</span><button class="qa" data-guide="g-review" aria-label="How to use" style="margin:-8px 0">?</button><span><b>${total}</b> saved</span></div>
   <div class="slip nopy"><div class="line">${words(rv.sent, t => word(t, t[0] === rv.w ? 'target' : ''))}</div>
   <div class="ans hide" id="ans"><div class="pyb">${esc(rv.w)} · ${esc(rv.p.join(''))}</div><div class="gl">${esc(rv.g)}</div><span class="en">${esc(rv.en)}</span></div></div>
   <div id="act"><button class="reveal" id="show">Show meaning</button></div>
   <div class="grades hide" id="gr">${[[R.Again, 'Again', 't1'], [R.Hard, 'Hard', 't2'], [R.Good, 'Good', 't3'], [R.Easy, 'Easy', 't4']].map(([r, l, c]) => `<button data-rate="${r}" style="background:var(--${c})">${l}<small>${ival(prev[r].card.due)}</small></button>`).join('')}</div>
   <p class="note">Say the sentence out loud before you reveal it. Tap the blue word to hear it.</p></div>`;
  rv.story ? sayLine(rv.story, rv.si) : say(sentText({t: rv.sent}));
}
function grade(r) {
  st.cards[rv.w].card = F.repeat(rv.card, new Date())[r].card; save(); badge(); review();
}
function badge() { const n = dueList().length, b = $('#due'); b.textContent = n; b.classList.toggle('hide', !n); }

/* ---------- tone trainer: hear it, draw it ---------- */
const SINGLES = [['妈', 'mā'], ['麻', 'má'], ['马', 'mǎ'], ['骂', 'mà'], ['汤', 'tāng'], ['糖', 'táng'], ['躺', 'tǎng'], ['烫', 'tàng'], ['衣', 'yī'], ['姨', 'yí'], ['椅', 'yǐ'], ['意', 'yì'],
  ['诗', 'shī'], ['十', 'shí'], ['使', 'shǐ'], ['是', 'shì'], ['飞', 'fēi'], ['肥', 'féi'], ['匪', 'fěi'], ['费', 'fèi'], ['通', 'tōng'], ['同', 'tóng'], ['桶', 'tǒng'], ['痛', 'tòng']];
const PAIRS = [['北京', 'běi jīng'], ['中国', 'zhōng guó'], ['苹果', 'píng guǒ'], ['电视', 'diàn shì'], ['医院', 'yī yuàn'], ['明天', 'míng tiān'], ['米饭', 'mǐ fàn'], ['起床', 'qǐ chuáng'],
  ['高兴', 'gāo xìng'], ['司机', 'sī jī'], ['下午', 'xià wǔ'], ['银行', 'yín háng'], ['学校', 'xué xiào'], ['唱歌', 'chàng gē'], ['大学', 'dà xué'], ['开始', 'kāi shǐ'], ['牛奶', 'niú nǎi'], ['考试', 'kǎo shì'], ['欢迎', 'huān yíng'], ['足球', 'zú qiú']];
const CHAO = {1: [5, 5], 2: [3, 5], 3: [2, 1, 4], 4: [5, 1]};
let tg = null;
const glyph = t => { const p = CHAO[t].map((v, i, a) => [4 + 32 * i / (a.length - 1), 2 + (5 - v) * 6.5]);
  return `<svg viewBox="0 0 40 30"><path d="M${p[0].join(' ')} ${p.length > 2 ? 'Q' : 'L'}${p.slice(1).map(q => q.join(' ')).join(' ')}" fill="none" stroke="var(--t${t})" stroke-width="4" stroke-linecap="round"/></svg>`; };
function tones() {
  studying = true;
  if (!tg) tg = {mode: 'singles', round: 0, res: []};
  app.innerHTML = `<div class="tones"><h1>Hear it. Draw it. <button class="qa" data-guide="g-tones" aria-label="How to use" style="vertical-align:middle">?</button></h1><p class="sub">Listen, then swipe the pitch shape across the pad: flat, rising, dip, or falling.</p>
   <div class="pills" style="padding:0"><button class="pill ${tg.mode === 'singles' ? 'on' : ''}" data-mode="singles">Single tones</button><button class="pill ${tg.mode === 'pairs' ? 'on' : ''}" data-mode="pairs">Tone pairs</button></div>
   <div class="score">${[...Array(10)].map((_, i) => `<i class="${tg.res[i] === true ? 'ok' : tg.res[i] === false ? 'no' : ''}"></i>`).join('')}</div>
   <button class="listen" id="hear" aria-label="Play again">${ico.ear}</button>
   <div class="pad"><canvas id="cv"></canvas><div class="syl" id="syl"></div><div class="hint" id="hint">Swipe left to right</div></div>
   <div class="taps" aria-label="Or tap a tone">${[1, 2, 3, 4].map(t => `<button data-tone="${t}" aria-label="Tone ${t}">${glyph(t)}</button>`).join('')}</div>
   <div class="result" id="res"></div>
   <p class="note">${AUD ? `${AUD.n} recorded voices rotate.` : 'Using your device\'s voice until the recorded audio loads.'}</p></div>`;
  nextItem();
}
function nextItem() {
  if (tg.round >= 10) { const ok = tg.res.filter(Boolean).length;
    $('#res').innerHTML = `<div class="hzbig">${ok}/10</div><div class="verdict">${ok >= 8 ? 'Sharp ears.' : 'Tones take weeks. Do a set every day.'}</div><button class="btn red" id="again" style="margin-top:10px">New set</button>`; return; }
  const pool = (tg.mode === 'singles' ? SINGLES : PAIRS).filter(x => !(tg.seen || []).includes(x[0])), it = pool[Math.floor(Math.random() * pool.length)]; tg.seen = [...(tg.seen || []), it[0]];
  tg.item = {hz: it[0], py: it[1].split(' '), want: it[1].split(' ').map(tone), got: []}; tg.voice = (tg.voice || 0) + 1;
  $('#res').innerHTML = ''; padReset(); setTimeout(hear, 250);
}
const hear = () => { $('#hear')?.classList.remove('ping'); void $('#hear')?.offsetWidth; $('#hear')?.classList.add('ping'); sayDrill(tg.item.hz, tg.voice, {rate: .75, voice: tg.voice, pitch: .9 + (tg.voice % 3) * .1}); };
let cv, cx, pts = [];
const col = v => { const p = document.createElement('i'); p.style.color = `var(${v})`; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
function padReset() {
  cv = $('#cv'); const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  cv.width = r.width * dpr; cv.height = r.height * dpr; cx = cv.getContext('2d'); cx.scale(dpr, dpr);
  const n = tg.item.want.length, W = r.width, H = r.height;
  cx.clearRect(0, 0, W, H); cx.strokeStyle = col('--soft'); cx.globalAlpha = .25; cx.lineWidth = 1;
  for (let i = 1; i < 5; i++) { cx.beginPath(); cx.moveTo(18, H * i / 5); cx.lineTo(W - 18, H * i / 5); cx.stroke(); }
  for (let i = 1; i < n; i++) { cx.setLineDash([4, 8]); cx.beginPath(); cx.moveTo(W * i / n, 20); cx.lineTo(W * i / n, H - 20); cx.stroke(); cx.setLineDash([]); }
  cx.globalAlpha = 1; drawSyl();
}
const drawSyl = () => { $('#syl').innerHTML = tg.item.want.map((_, i) => `<span class="${i === tg.item.got.length ? 'now' : ''}"></span>`).join(''); };
function classify(p) {
  if (p.length < 4) return 0;
  if (p[p.length - 1][0] < p[0][0]) p = p.slice().reverse();
  const v = p.map(q => q[1]), s = v[0], e = v[v.length - 1], mi = Math.min(...v), mx = Math.max(...v), at = v.indexOf(mi) / (v.length - 1);
  if (mx - mi < .14) return 1;
  if (s - mi > .1 && e - mi > .1 && at > .15 && at < .85) return 3;
  return e > s ? 2 : 4;
}
function answer(t) {
  const it = tg.item; if (!it || it.got.length >= it.want.length) return;
  it.got.push(t); drawSyl();
  if (it.got.length < it.want.length) { $('#hint').textContent = 'Now the next syllable'; return; }
  const ok = it.got.every((g, i) => g === it.want[i]); tg.res[tg.round++] = ok; if (tg.round >= 10) { st.toneDay = dk(new Date()); save(); }
  // paint the right contour
  const r = cv.getBoundingClientRect(), n = it.want.length, W = r.width / n, H = r.height;
  it.want.forEach((t, i) => { const c = CHAO[t]; cx.strokeStyle = col('--t' + t); cx.lineWidth = 10; cx.lineCap = 'round'; cx.globalAlpha = .55;
    cx.beginPath(); c.forEach((v, j) => { const x = i * W + W * .15 + W * .7 * j / (c.length - 1), y = H * .12 + (5 - v) / 4 * H * .76; j ? cx.lineTo(x, y) : cx.moveTo(x, y); }); cx.stroke(); });
  cx.globalAlpha = 1;
  $('#res').innerHTML = `<div class="hzbig">${[...it.hz].map((c, i) => `<span class="c${it.want[i]}">${esc(c)}</span>`).join('')}</div>
   <div class="pyb">${it.py.map((p, i) => `<span class="c${it.want[i]}">${esc(p)}</span>`).join(' ')}</div>
   <div class="verdict">${ok ? 'Yes!' : `You chose tone ${it.got.join('-')}. It was tone ${it.want.join('-')}.`}</div>
   <button class="btn red" id="nxt" style="margin-top:10px">Next</button>`;
  document.querySelectorAll('.score i').forEach((e, i) => e.className = tg.res[i] === true ? 'ok' : tg.res[i] === false ? 'no' : '');
  $('#hint').textContent = '';
  $('#res').scrollIntoView({block: 'nearest', behavior: 'smooth'});
  sayDrill(it.hz, tg.voice, {rate: .75});
}
function padEvents() {
  app.addEventListener('pointerdown', e => { if (e.target.id !== 'cv' || !tg?.item || tg.item.got.length >= tg.item.want.length) return;
    cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(); pts = [[e.clientX - r.left, e.clientY - r.top]];
    cx.strokeStyle = col('--ink'); cx.lineWidth = 7; cx.lineCap = cx.lineJoin = 'round'; cx.beginPath(); cx.moveTo(...pts[0]); });
  app.addEventListener('pointermove', e => { if (!pts.length || e.target.id !== 'cv') return; const r = cv.getBoundingClientRect(), q = [e.clientX - r.left, e.clientY - r.top]; pts.push(q); cx.lineTo(...q); cx.stroke(); });
  app.addEventListener('pointerup', e => { if (!pts.length) return; const H = cv.getBoundingClientRect().height, p = pts.map(q => [q[0], 1 - q[1] / H]); pts = []; const t = classify(p); if (t) answer(t); else $('#hint').textContent = 'Draw a longer line'; });
}

/* ---------- listen mode ---------- */
let ls = null;
function listen() {
  studying = true;
  if (!ls) { const nx = S.find(s => !st.done[s.id]) || S[0]; ls = {id: nx.id, i: 0, on: false}; }
  const s = byId(ls.id), x = s.s[ls.i];
  app.innerHTML = `<div class="radio"><label class="k" for="rpick">Playing</label><select id="rlv" class="rpick" aria-label="Level">${[...new Set(S.map(y => y.kind ? 'u' : String(y.lv || 1)))].sort().map(v => `<option value="${v}" ${(s.kind ? 'u' : String(s.lv || 1)) === v ? 'selected' : ''}>${v === 'u' ? 'Real-life units' : `Level ${v}`}</option>`).join('')}</select><select id="rpick" class="rpick">${(() => { const L = S.filter(y => s.kind ? y.kind : !y.kind && (y.lv || 1) === (s.lv || 1)), j = L.indexOf(s), a = Math.max(0, Math.min(j - 50, L.length - 100)); return L.slice(a, a + 100); })().map(x => `<option value="${x.id}" ${x.id === s.id ? 'selected' : ''}>${x.kind ? 'Unit' : `L${x.lv || 1}`} · ${esc(x.title.replace(/ /g, ''))} · ${esc(x.en)}${st.done[x.id] ? ' ✓' : ''}</option>`).join('')}</select>
   <div class="k">Line ${ls.i + 1} of ${s.s.length}</div>
   <div class="rline">${words(x.t, t => word(t))}</div><p class="ren">${esc(x.en)}</p>
   <div class="rbar"><span style="width:${(ls.i + 1) / s.s.length * 100}%"></span></div>
   <div class="rctl"><button class="icon" id="rprev" aria-label="Previous story">${ico.back}</button>
   <button class="listen" id="rplay" aria-label="${ls.on ? 'Pause' : 'Play'}">${ls.on ? ico.stop : ico.play.replace('width="20" height="20"', 'width="40" height="40"')}</button>
   <button class="icon" id="rnext" aria-label="Next story" style="transform:scaleX(-1)">${ico.back}</button></div>
   <p class="note">Keep this screen open. Each line plays twice.</p>
   ${'caches' in window && AUD ? `<button class="btn ghost2" id="offl" data-lv="${s.kind ? 'u' : s.lv || 1}" style="margin-top:12px">${(st.off || {})[s.kind ? 'u' : s.lv || 1] ? '✓ Saved for offline · update' : `Save ${s.kind ? 'all units' : `Level ${s.lv || 1}`} for offline`}</button>` : ''}</div>`;
}
// store the app and one level's recorded lines so Listen mode works with no signal (subway, flights)
async function saveOffline(lv, btn) {
  const L = S.filter(x => lv === 'u' ? x.kind : !x.kind && String(x.lv || 1) === String(lv));
  const urls = ['./', 'index.html', 'app.js', 'style.css', 'stories.js', 'fsrs.js', 'chars.js', 'audio/index.json', 'manifest.webmanifest', 'icon-192.png', 'apple-touch-icon.png', 'firebase-config.js', 'convos.js', 'stories.min.js',
    ...L.flatMap(x => x.s.map((_, i) => `audio/s/${x.id}-${i}.mp3`)).filter(u => AUD.s.has(u.slice(8, -4)))];
  const c = await caches.open('mimi-audio'); let n = 0, fail = 0;
  for (let i = 0; i < urls.length; i += 6) await Promise.all(urls.slice(i, i + 6).map(u => c.add(u).then(() => n++, () => fail++)).concat([Promise.resolve(btn.textContent = `Saving… ${Math.round((i / urls.length) * 100)}%`)]));
  if (!fail) { st.off = {...(st.off || {}), [lv]: Date.now()}; save(); }
  btn.textContent = fail ? `${fail} files failed. Tap to try again.` : '✓ Saved for offline · update';
}
async function radio() {
  while (ls.on && location.hash === '#listen') {
    const s = byId(ls.id); listen();
    await sayLine(s.id, ls.i); if (!ls.on) break;
    await new Promise(r => setTimeout(r, 500)); await sayLine(s.id, ls.i); if (!ls.on) break;
    await new Promise(r => setTimeout(r, 900));
    if (++ls.i >= s.s.length) { st.done[s.id] ||= Date.now(); save(); ls.i = 0; ls.id = ls.id % S.length + 1; }
  }
  if (location.hash === '#listen') listen();
}

/* ---------- shadowing: record yourself, compare pitch with the tone targets ---------- */
const CH = {1: [5, 5], 2: [3, 5], 3: [2, 1, 4], 33: [2, 1, 1], 4: [5, 1], 51: [2, 2], 52: [3, 3], 53: [4, 4], 54: [1, 1]};
function surface(sent) {
  // syllables with tone changes: 3-3 -> 2-3, 不 before 4 -> 2, 一 before 4 -> 2 / before 1-3 -> 4, half third tone, neutral tone height
  const out = []; let phrase = [];
  const flush = () => { phrase.forEach((x, i) => {
    const nx = phrase[i + 1];
    if (x.t === 3 && nx && nx.t === 3) x.s = 2;
    if (x.c === '不' && nx && nx.t === 4) x.s = 2;
    if (x.c === '一' && x.t === 1 && nx && x.solo) x.s = nx.t === 4 ? 2 : nx.t < 5 ? 4 : 1;
  });
  phrase.forEach((x, i) => { const nx = phrase[i + 1], pv = phrase[i - 1]; x.s = x.s || x.t;
    if (x.s === 3 && nx) x.k = 33; else if (x.s === 5) x.k = 50 + (pv ? pv.s === 5 ? 2 : pv.s : 2); else x.k = x.s; });
  out.push(...phrase); phrase = []; };
  for (const t of sent) {
    if (t.length === 1) { flush(); continue; }
    [...t[0]].forEach((c, i) => phrase.push({c, p: t[1][i] || '', t: tone(t[1][i] || ''), solo: t[0] === '一'}));
  }
  flush(); return out;
}
function pitchTrack(x, sr) {
  const k = Math.max(1, Math.floor(sr / 16000)), r = sr / k, y = new Float32Array(Math.floor(x.length / k));
  for (let i = 0; i < y.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; y[i] = s / k; }
  const W = Math.round(r * .025), hop = Math.round(r * .01), tMin = Math.floor(r / 450), tMax = Math.ceil(r / 70), f = [], e = [];
  const d = new Float32Array(tMax + 1);
  for (let p = 0; p + W + tMax < y.length; p += hop) {
    let en = 0; for (let j = 0; j < W; j++) en += y[p + j] ** 2; e.push(Math.sqrt(en / W));
    d.fill(0); for (let t = 1; t <= tMax; t++) { let s = 0; for (let j = 0; j < W; j++) { const v = y[p + j] - y[p + j + t]; s += v * v; } d[t] = s; }
    let run = 0, best = 0;
    for (let t = 1; t <= tMax; t++) { run += d[t]; const c = run ? d[t] * t / run : 1;
      if (t >= tMin && c < .15) { while (t < tMax && d[t + 1] * (t + 1) / (run + d[t + 1]) < c && d[t + 1] < d[t]) { t++; run += d[t]; } best = t; break; } }
    if (best) { const a = d[best - 1], b = d[best], c2 = d[best + 1] ?? b, sh = (a - c2) / (2 * (a - 2 * b + c2) || 1); f.push(r / (best + (Math.abs(sh) < 1 ? sh : 0))); } else f.push(0);
  }
  const mx = Math.max(...e, 1e-9); f.forEach((v, i) => { if (e[i] < mx * .08) f[i] = 0; });
  const v = f.filter(Boolean).sort((a, b) => a - b), med = v[v.length >> 1] || 1;
  return f.map((x, i) => { if (!x || x > med * 1.8 || x < med * .55) return null; return 12 * Math.log2(x / med); })
    .map((x, i, a) => { if (x == null) return null; const w = a.slice(Math.max(0, i - 2), i + 3).filter(z => z != null).sort((p, q) => p - q); return w[w.length >> 1]; });
}
const resamp = (a, n) => [...Array(n)].map((_, i) => { const t = i * (a.length - 1) / (n - 1), lo = Math.floor(t), hi = Math.ceil(t); return a[lo] + (a[hi] - a[lo]) * (t - lo); });
const STEP = 2.2;
function compare(syl, st0) {
  const i0 = st0.findIndex(v => v != null), i1 = st0.length - 1 - [...st0].reverse().findIndex(v => v != null);
  if (i0 < 0 || i1 - i0 < 8) return null;
  const span = st0.slice(i0, i1 + 1), n = syl.length, tg = syl.map(s => CH[s.k].map(v => (v - 3) * STEP));
  const all = span.filter(v => v != null), sd = a => { const m = a.reduce((p, q) => p + q, 0) / a.length; return Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / a.length) || 1; };
  const scale = Math.min(2, Math.max(.5, sd(tg.flat()) / sd(all))), mu = all.reduce((p, q) => p + q, 0) / all.length;
  return syl.map((s, i) => {
    const seg = span.slice(Math.floor(i * span.length / n), Math.floor((i + 1) * span.length / n)).filter(v => v != null).map(v => (v - mu) * scale);
    const t5 = resamp(tg[i], 5);
    if (s.k > 50) return {u: seg, ok: true};
    if (seg.length < 3) return {u: seg, ok: false};
    const u5 = resamp(seg, 5), du = u5.map((v, j) => v - u5[0]), dt = t5.map(v => v - t5[0]);
    const shape = du.reduce((p, v, j) => p + Math.abs(v - dt[j]), 0) / 5, lvl = Math.abs(u5.reduce((p, q) => p + q, 0) / 5 - t5.reduce((p, q) => p + q, 0) / 5);
    return {u: seg, ok: shape + lvl * .4 < 2.6};
  });
}
let sp = null, rec = null;
function speak() {
  studying = true;
  if (!sp) { const nx = S.find(s => !st.done[s.id]) || S[0]; sp = {id: nx.id, i: 0}; }
  const s = byId(sp.id), x = s.s[sp.i], syl = surface(x.t);
  sp.syl = syl;
  const res = sp.res, ok = res ? res.filter(r => r.ok).length : 0;
  app.innerHTML = `<div class="tones">${spTabs('speak')}<h1>Say it back. <button class="qa" data-guide="g-speak" aria-label="How to use" style="vertical-align:middle">?</button></h1>
   <p class="sub">Listen, then record yourself saying the same line.</p>
   <div class="lnav"><button class="icon" id="sprev" aria-label="Previous line">${ico.back}</button><span>${s.kind ? `Unit: ${esc(s.en)}` : `Story: ${esc(s.en)}`} · line ${sp.i + 1} of ${s.s.length}</span><button class="icon" id="snext" aria-label="Next line" style="transform:scaleX(-1)">${ico.back}</button></div>
   <div class="rline" style="min-height:0;margin:18px 0 6px">${words(x.t, t => word(t))}</div><p class="ren" style="text-align:center">${esc(x.en)}</p>
   <div class="rctl"><button class="btn ghost2" id="slisten">${ico.play}Listen</button>
    <button class="listen ${rec ? 'ping' : ''}" id="srec" aria-label="${rec ? 'Stop' : 'Record'}" style="width:84px;height:84px;background:${rec ? 'var(--t1)' : 'var(--brand)'};color:#fff">${rec ? ico.stop : ico.mic}</button>
    <button class="btn ghost2" id="smine" ${sp.url ? '' : 'disabled style="opacity:.4"'}>${ico.play}Mine</button></div>
   <div class="chart" id="chart"></div>
   <div class="result">${res ? `<div class="pyb">${ok} of ${res.length} syllables close</div><div class="verdict">${ok === res.length ? 'Great match.' : 'The hollow marks show where your pitch went another way. Listen and try again.'}</div>` : sp.err ? `<div class="verdict">${esc(sp.err)}</div>` : '<div class="verdict">Your pitch will appear over the coloured target shapes.</div>'}</div>
   <p class="note">No microphone here? <label class="file">Use a recording<input type="file" accept="audio/*" id="sfile" hidden></label>. This is a rough guide: it finds your pitch and splits it evenly by syllable.</p></div>`;
  drawChart();
}
function drawChart() {
  const el = $('#chart'); if (!el) return; const syl = sp.syl, res = sp.res, W = el.clientWidth, H = 190, n = syl.length, cw = W / n, y = v => H / 2 - 22 - v * 9;
  let g = '';
  for (let k = -2; k <= 2; k++) g += `<line x1="0" x2="${W}" y1="${y(k * STEP * 1.0)}" y2="${y(k * STEP * 1.0)}" stroke="var(--wash)" stroke-width="1.5"/>`;
  syl.forEach((s, i) => {
    const c = CH[s.k], pts = c.map((v, j) => `${i * cw + cw * .18 + cw * .64 * j / (c.length - 1)},${y((v - 3) * STEP)}`).join(' ');
    g += `<polyline points="${pts}" fill="none" stroke="var(--t${s.s})" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity=".45"/>`;
    if (res && res[i].u.length > 1) g += `<polyline points="${res[i].u.map((v, j, a) => `${i * cw + cw * .18 + cw * .64 * j / (a.length - 1)},${y(Math.max(-8, Math.min(8, v)))}`).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linecap="round"/>`;
    g += `<text x="${i * cw + cw / 2}" y="${H - 12}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--t${s.s})" font-family="Nunito,sans-serif">${esc(s.p)}</text>`;
    if (res && s.k < 50) g += `<circle cx="${i * cw + cw / 2}" cy="${H - 38}" r="6" fill="${res[i].ok ? 'var(--brand)' : 'none'}" stroke="var(--brand)" stroke-width="2"/>`;
  });
  el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Your pitch compared with the target tones">${g}</svg>`;
}
async function analyse(blob) {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)(), buf = await ac.decodeAudioData(await blob.arrayBuffer());
    const tr = pitchTrack(buf.getChannelData(0), buf.sampleRate); ac.close?.();
    sp.res = compare(sp.syl, tr); sp.err = sp.res ? '' : 'I couldn\'t hear a voice. Try again a bit louder and closer.';
  } catch (e) { sp.res = null; sp.err = 'That recording couldn\'t be read.'; }
  if (sp.url) URL.revokeObjectURL(sp.url); sp.url = URL.createObjectURL(blob); speak();
}
async function toggleRec() {
  if (rec) { rec.stop(); return; }
  try {
    const ms = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: false, noiseSuppression: true}});
    const chunks = [], r = new MediaRecorder(ms); rec = r;
    r.ondataavailable = e => chunks.push(e.data);
    r.onstop = () => { ms.getTracks().forEach(t => t.stop()); rec = null; analyse(new Blob(chunks, {type: r.mimeType})); };
    r.start(); speak(); setTimeout(() => { if (rec === r) r.stop(); }, 9000);
  } catch (e) { rec = null; sp.res = null; sp.err = 'The microphone is blocked here. In this preview that\'s expected; it works in the installed app. You can also use a recording.'; speak(); }
}

/* ---------- profile, sign-in and sync (Firebase, free Spark plan) ---------- */
let fb = null, user = null, syncMsg = '';
const loadJs = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
let fbP = null;
const fbInit = () => fbP || (fbP = fbLoad().catch(e => { fbP = null; throw e; }));
async function fbLoad() {
  if (fb || !window.FB_CONFIG) return fb;
  const v = 'https://www.gstatic.com/firebasejs/13.4.0/';
  await loadJs(v + 'firebase-app-compat.js'); await Promise.all([loadJs(v + 'firebase-auth-compat.js'), loadJs(v + 'firebase-firestore-compat.js')]);
  firebase.initializeApp(window.FB_CONFIG); fb = {auth: firebase.auth(), db: firebase.firestore()};
  fb.auth.getRedirectResult().catch(err => wMsg(authErr(err)));
  fb.auth.onAuthStateChanged(async u => { user = u;
    if (u) { if (!st.authed) { st.authed = true; save(); } if (location.hash === '#welcome') { wMsg('Signing in…'); await pull(); return go('home'); } await pull(); }
    else if (st.authed) { st.authed = false; save(); wl = {i: SLIDES.length, mode: ''}; return go('welcome'); }
    if (location.hash === '#me') me(); });
  return fb;
}
function merge(r) {
  // keep the most progress from both devices
  Object.entries(r.cards || {}).forEach(([w, c]) => { const l = st.cards[w];
    if (!l || (c.card.reps || 0) > (l.card.reps || 0)) st.cards[w] = {...c, card: revive(c.card)}; });
  Object.entries(r.done || {}).forEach(([k, v]) => { if (!st.done[k] || (typeof v === 'number' && (st.done[k] === true || v < st.done[k]))) st.done[k] = v; });
  Object.entries(r.time || {}).forEach(([k, s]) => st.time[k] = Math.max(st.time[k] || 0, s));
  ['name', 'goal'].forEach(k => { if (r[k] && !st[k + 'Set']) st[k] = r[k]; });
  if (r.tests) { const at = new Set((st.tests || []).map(x => x.at)); st.tests = [...(st.tests || []), ...r.tests.filter(x => !at.has(x.at))].sort((p, q) => p.at - q.at); }
}
async function pull() {
  try { const d = await fb.db.collection('users').doc(user.uid).get(); if (d.exists) merge(JSON.parse(d.data().state)); if (!st.name) st.name = user.displayName || ''; save(); await push(); syncMsg = 'Synced'; }
  catch (e) { syncMsg = 'Sync failed: ' + e.message; }
}
let pushT;
async function push() {
  if (!user) return;
  try { const {cards, done, time, name, goal, tests} = st; await fb.db.collection('users').doc(user.uid).set({state: JSON.stringify({cards, done, time, name, goal, tests}), updated: Date.now()}); syncMsg = 'Synced'; }
  catch (e) { syncMsg = 'Sync failed: ' + e.message; }
}
// at most one cloud write a minute (study time saves every 5 s), plus one when the app is hidden
const pushSoon = () => { if (!pushT) pushT = setTimeout(() => { pushT = 0; push(); }, 60000); };
const pushNow = () => { if (pushT) { clearTimeout(pushT); pushT = 0; push(); } };
addEventListener('visibilitychange', () => { if (document.hidden) pushNow(); });
addEventListener('pagehide', pushNow);
let delArm = false;
async function deleteAcct() {
  if (!delArm) { delArm = true; me(); setTimeout(() => { if (delArm) { delArm = false; if (location.hash === '#me') me(); } }, 6000); return; }
  delArm = false; if (!user) return;
  syncMsg = 'Deleting…'; me();
  try { clearTimeout(pushT); pushT = 0; const u = user;
    await fb.db.collection('users').doc(u.uid).delete();
    await u.delete();
    syncMsg = ''; st.authed = false; save(); wl = {i: 0, mode: ''}; go('welcome');
  } catch (e) {
    syncMsg = /requires-recent-login/.test(e.code || '') ? 'For safety, sign out and sign in again, then delete your account.' : 'Couldn\'t delete: ' + e.message;
    push(); me();
  }
}
// this month vs last month, from day keys, finish dates and save dates (older data has no dates and is left out)
function monthCard() {
  const now = new Date(), m0 = new Date(now.getFullYear(), now.getMonth(), 1), m1 = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const mk = d => dk(d).slice(0, 7), cm = mk(m0), lm = mk(m1);
  const hrs = k => Object.entries(st.time).filter(([d]) => d.startsWith(k)).reduce((a, [, v]) => a + v, 0) / 3600;
  const inM = (t, a, b) => typeof t === 'number' && t >= +a && t < +b, next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const rows = [[hrs(cm), hrs(lm), 'hours', 1], [Object.values(st.done).filter(t => inM(t, m0, next)).length, Object.values(st.done).filter(t => inM(t, m1, m0)).length, 'stories finished', 0],
    [Object.values(st.cards).filter(c => inM(c.at, m0, next)).length, Object.values(st.cards).filter(c => inM(c.at, m1, m0)).length, 'words saved', 0]];
  const T = (st.tests || []), a = T[T.length - 1], b = T[T.length - 2];
  const test = a ? `<p class="k">Level check: about ${a.words} words${b ? ` (${a.words >= b.words ? '+' : ''}${a.words - b.words} since the one before)` : ''}.</p>` : '';
  return `<h3 class="ph">${now.toLocaleDateString(undefined, {month: 'long'})} so far</h3><div class="month">${rows.map(([c, l, n, dp]) => `<div><b>${c.toFixed(dp)}</b><small>${n}</small><em>${l ? `last month ${l.toFixed(dp)}` : '&nbsp;'}</em></div>`).join('')}</div>${test}`;
}
function me() {
  studying = false;
  const tot = Object.values(st.time).reduce((a, b) => a + b, 0) / 3600, w = week(), learned = Object.values(st.cards).filter(x => x.card.state === 2).length;
  const name = st.name || (user && user.displayName) || '';
  const box = !window.FB_CONFIG ? `<p class="k">Sign-in isn't switched on yet. Until it is, your progress stays on this device.</p>`
    : !st.authed ? `<p class="k">No account yet, so your progress is saved on this phone only. A free account keeps it safe and lets you use it on other phones.</p><div class="row2"><button class="btn ghost2" data-acct="new">Create account</button><button class="btn ghost2" data-acct="in">Sign in</button></div>`
    : `<p class="k">${user ? `Signed in as ${esc(user.email || user.displayName || '')}. ` : ''}${esc(syncMsg)}</p><div class="row2">${user ? '<button class="btn ghost2" id="psync">Sync now</button>' : ''}<button class="btn ghost2" id="pout">Sign out</button></div>${user ? `<button class="wlink pdel" id="pdel">${delArm ? 'Tap again to delete your account and online progress' : 'Delete account'}</button>` : ''}`;
  app.innerHTML = `<div class="tones"><div class="avatar" aria-hidden="true">${esc([...(name || '我')][0].toUpperCase())}</div>
   <label class="k" for="pname">Your name</label><input id="pname" class="pname" value="${esc(name)}" placeholder="Your name" maxlength="24" autocomplete="nickname">
   <div class="pstats">${[[tot.toFixed(1), 'hours in total'], [w.h.toFixed(1), 'hours this week'], [Object.keys(st.done).length, 'stories read'], [Object.keys(st.cards).length, 'words saved'], [learned, 'words learned']].map(([n, l]) => [n, +n === 1 ? l.replace('hours', 'hour').replace('stories', 'story').replace('words', 'word') : l]).map(([n, l]) => `<div><b>${n}</b><small>${l}</small></div>`).join('')}</div>
   ${monthCard()}
   <div id="hskc"></div>
   <h3 class="ph">Weekly goal</h3><div class="pills" style="padding:0">${[5, 7, 10, 14].map(g => `<button class="pill ${st.goal === g ? 'on' : ''}" data-goal="${g}">${g} h</button>`).join('')}</div>
   <h3 class="ph">Level checks</h3>${(st.tests || []).length ? `<div class="bars">${st.tests.slice(-6).map(x => `<div class="lbar"><span>${new Date(x.at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</span><div><i style="width:${Math.min(100, x.words / 53.6)}%"></i></div><b>HSK ${x.level} · ${x.words}</b></div>`).join('')}</div>` : '<p class="k">No checks yet.</p>'}
   <a class="btn ghost2" href="#test" style="margin-top:10px">Take a level check</a>
   <h3 class="ph">New to Chinese?</h3><a class="btn ghost2" href="#start">First steps: pinyin, tones, first 150 words</a>
   <h3 class="ph">Your saved words</h3><p class="k">Take your ${Object.keys(st.cards).length} saved words to Anki or Pleco.</p><div class="row2"><button class="btn ghost2" data-exp="anki">Export for Anki</button><button class="btn ghost2" data-exp="pleco">Export for Pleco</button></div>
   <h3 class="ph">Account</h3>${box}<a class="wlink" href="privacy.html">Privacy</a></div>`;
  hskCard($('#hskc')).catch(() => {});
  if (window.FB_CONFIG) fbInit().catch(() => { syncMsg = 'Sign-in couldn\'t load. Check your connection.'; });
}
/* ---------- welcome slides + sign in / create account (first open, and after signing out) ---------- */
const SLIDES = [
  ['', 'Hi, I\'m Mimi', 'Learn Chinese by reading short stories, from your very first words to real conversation.'],
  ['读', 'Tap any word', 'Hear it, see its tones in colour and how its characters are built, then save it to review.'],
  ['声', 'Hear and say the tones', 'Train your ear, shadow real sentences with pitch feedback, and talk through everyday situations.'],
  ['月', 'Learn at your pace', 'Your weekly hours fill the moon. No streaks, so a missed day costs nothing.']];
let wl = {i: 0, mode: ''}, wBusy = false, fbFail = false;
const needAuth = () => window.FB_CONFIG && !st.authed && !st.guest && !fbFail;
const wMsg = m => { const e = $('#obmsg'); if (e) e.textContent = m; };
function authErr(err) {
  const c = (err && err.code || '').replace('auth/', '');
  if (/invalid-credential|invalid-login-credentials|wrong-password|user-not-found/.test(c)) return 'That email and password don\'t match an account. Check them, or create an account.';
  if (c === 'email-already-in-use') { wl.mode = 'in'; return 'That email already has an account. Enter your password to sign in.'; }
  if (c === 'invalid-email' || c === 'missing-email') return 'That email doesn\'t look right.';
  if (c === 'weak-password' || c === 'missing-password') return 'Use a password of 6 or more characters.';
  if (c === 'too-many-requests') return 'Too many tries. Wait a minute and try again.';
  if (c === 'network-request-failed') return 'No connection. Check your internet and try again.';
  if (c === 'popup-closed-by-user' || c === 'cancelled-popup-request') return '';
  if (c === 'unauthorized-domain') return 'Google sign-in isn\'t allowed on this address yet. Use email for now.';
  if (!c) return 'Couldn\'t reach the sign-in service. Check your connection and try again, or keep learning without an account.'; // script didn't load / offline
  return ((err && err.message) || 'Sign-in failed.').replace(/^Firebase: /, '').replace(/ \(auth\/.*\)\.?$/, '.');
}
function welcome() {
  document.body.classList.add('onb'); studying = false;
  if (window.FB_CONFIG && !fbFail) fbInit().catch(() => { fbFail = true; wMsg('Sign-in couldn\'t load. Check your connection, or continue without an account.'); if (wl.mode) welcome(); });
  const n = SLIDES.length, i = Math.min(wl.i, n), dots = `<div class="wdots">${[...Array(n + 1)].map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>`;
  const mimi = '<img class="wmimi" src="icon-512.png" alt="">';
  let body;
  if (i < n) { const [hz, h, p] = SLIDES[i];
    body = `<button class="obskip" id="obskip">Skip</button><div class="wart">${hz ? `<b>${hz}</b>` : mimi}</div><h1>${h}</h1><p class="sub">${p}</p>${dots}
      <button class="btn red wgo" id="obnext">Next</button>`;
  } else if (!wl.mode) {
    body = `<div class="wart">${mimi}</div><h1>Ready when you are</h1><p class="sub">Start right away, no sign-up needed. Create a free account any time to keep your progress safe and use it on other phones.</p>${dots}
      <button class="btn red wgo" id="obguest">Start learning</button><button class="btn ghost2 wgo" id="obnew">Create account</button>
      <button class="wlink" id="obin">I already have an account</button><p class="k" id="obmsg" aria-live="polite"></p><a class="wlink wpriv" href="privacy.html">Privacy</a>`;
  } else { const nw = wl.mode === 'new';
    body = `<button class="obskip" id="obback">Back</button><h1>${nw ? 'Create account' : 'Sign in'}</h1>
      <button class="btn red gbtn" id="obgoogle"><svg width="20" height="20" viewBox="0 0 48 48"><path fill="#fff" d="M44.5 20H24v8.5h11.8C34.7 33.9 30.1 37 24 37c-7.2 0-13-5.8-13-13s5.8-13 13-13c3.1 0 5.9 1.1 8.1 2.9l6.4-6.4C34.6 4.1 29.6 2 24 2 11.8 2 2 11.8 2 24s9.8 22 22 22c11 0 21-8 21-22 0-1.3-.2-2.7-.5-4z"/></svg>Continue with Google</button>
      <p class="wor">or with email</p>
      <form id="obform" class="pform" novalidate>${nw ? `<input id="obname" type="text" autocomplete="nickname" placeholder="Your name (optional)" maxlength="24" value="${esc(st.name || '')}">` : ''}
       <input id="obemail" type="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="Email" value="${esc(wl.email || '')}">
       <input id="obpass" type="password" autocomplete="${nw ? 'new' : 'current'}-password" placeholder="${nw ? 'Choose a password (6+ characters)' : 'Password'}">
       <button class="btn red gbtn" type="submit" id="obsub">${nw ? 'Create account' : 'Sign in'}</button></form>
      <p class="k" id="obmsg" aria-live="polite">${esc(wl.msg || '')}</p>
      <button class="wlink" id="obswap">${nw ? 'Already have an account? Sign in' : 'New here? Create an account'}</button>${nw ? '' : '<button class="wlink" id="obforgot">Forgot your password?</button>'}
      ${fbFail || st.guest ? '<button class="wlink" id="obskipall">Not now, keep learning</button>' : ''}
      ${nw ? '<p class="k wpriv">Your account keeps your progress and nothing else. See <a href="privacy.html">Privacy</a>.</p>' : ''}`;
  }
  wl.msg = '';
  app.innerHTML = `<div class="tones welcome">${body}</div>`;
}
async function authDo(kind) {
  if (wBusy) return; const sub = $('#obsub'), lbl = sub && sub.textContent;
  try {
    if (kind === 'google') { wBusy = true; wMsg('Opening Google…'); await fbInit();
      try { await fb.auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); }
      catch (err) { if (/popup-blocked|operation-not-supported/.test(err.code || '')) await fb.auth.signInWithRedirect(new firebase.auth.GoogleAuthProvider()); else throw err; }
      return;
    }
    const e = $('#obemail').value.trim(), p = $('#obpass').value; wl.email = e;
    if (!/^\S+@\S+\.\S+$/.test(e)) return wMsg('Enter your email address.');
    if (kind === 'reset') { await fbInit(); await fb.auth.sendPasswordResetEmail(e); return wMsg('Check your email for a link to reset your password.'); }
    if (p.length < 6) return wMsg(kind === 'new' ? 'Choose a password of 6 or more characters.' : 'Enter your password (6 or more characters).');
    wBusy = true; if (sub) { sub.disabled = true; sub.textContent = kind === 'new' ? 'Creating account…' : 'Signing in…'; } wMsg('');
    await fbInit();
    if (kind === 'new') { const nm = ($('#obname') || {}).value; if (nm && nm.trim()) { st.name = nm.trim(); st.nameSet = true; save(); }
      const r = await fb.auth.createUserWithEmailAndPassword(e, p); if (st.name && r.user) r.user.updateProfile({displayName: st.name}).catch(() => {}); }
    else await fb.auth.signInWithEmailAndPassword(e, p);
  } catch (err) { const m0 = wl.mode, m = authErr(err); if (wl.mode !== m0) { wl.msg = m; welcome(); } else { wMsg(m); if (sub) { sub.disabled = false; sub.textContent = lbl; } } }
  finally { wBusy = false; }
}
function signOut() {
  st.authed = false; save(); syncMsg = ''; wl = {i: 0, mode: ''};
  const done = () => go('welcome');
  if (fb) fb.auth.signOut().finally(done); else done();
}

/* ---------- monthly level test (HSK 3.0 levels 1-6) ---------- */
const HSKN = [0, 506, 750, 953, 972, 1059, 1123], TOPL = 6;
let TB = null, lt = null;
const bank = () => TB || (TB = fetch('testbank.json').then(r => r.json()));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pickN = (a, n, not) => shuffle(a.filter(x => !not || x !== not)).slice(0, n);
// first HSK level the learner hasn't covered yet (for "Add common words" shortcuts)
const hskStart = () => { const lt0 = lastTest(); return lt0 ? Math.max(1, Math.min(6, lt0.level + 1)) : 1; };
const lastTest = () => (st.tests || [])[(st.tests || []).length - 1];
const testDue = () => !lastTest() || Date.now() - lastTest().at > 28 * 864e5;
async function startTest() {
  const B = await bank(), items = [];
  for (let lv = 1; lv <= TOPL; lv++) pickN(B[lv], 6).forEach(w => items.push({k: 'read', lv, w, opts: shuffle([w, ...pickN(B[lv], 3, w)])}));
  for (let lv = 1; lv <= TOPL; lv++) pickN(B[lv], 2).forEach(w => items.push({k: 'listen', lv, w, opts: shuffle([w, ...pickN(B[lv].filter(x => x[0].length === w[0].length), 3, w)])}));
  lt = {items, i: 0, ans: [], skipFrom: 9}; testView();
}
function testView() {
  studying = true;
  if (!lt) {
    const L = lastTest();
    app.innerHTML = `<div class="tones"><h1>Level check</h1><p class="sub">About 12 minutes. 36 words to read, then 12 to hear. Choose “I don't know” instead of guessing, so the result stays honest.</p>
     ${L ? `<p class="k">Last check: ${new Date(L.at).toLocaleDateString()} · HSK ${L.level || '0'} · about ${L.words} words.</p>` : ''}
     <button class="btn red" id="tstart">Start the check</button></div>`; return;
  }
  const it = lt.items[lt.i];
  if (!it) return testResult();
  const n = lt.items.length;
  app.innerHTML = `<div class="tones"><div class="rbar" style="margin:22px 0 6px"><span style="width:${lt.i / n * 100}%"></span></div>
   <p class="k">${it.k === 'read' ? 'What does this mean?' : 'Which word do you hear?'} · ${lt.i + 1} of ${n}</p>
   ${it.k === 'read' ? `<div class="qhz">${esc(it.w[0])}</div>` : `<button class="listen" id="tplay" aria-label="Play again" style="margin:30px auto">${ico.ear}</button>`}
   <div class="qopts">${it.opts.map((o, j) => `<button class="qo ${it.k === 'listen' ? 'hzo' : ''}" data-q="${j}">${esc(it.k === 'read' ? o[2] : o[0])}</button>`).join('')}
   <button class="qo idk" data-q="-1">I don't know</button></div></div>`;
  if (it.k === 'listen') setTimeout(() => sayWord(it.w[0]), 300);
}
function answerQ(j) {
  const it = lt.items[lt.i]; lt.ans[lt.i] = j >= 0 && it.opts[j] === it.w; lt.i++;
  // reading: once a whole level is mostly unknown, skip the harder reading levels
  if (it.k === 'read' && lt.items[lt.i]?.lv !== it.lv) {
    const r = lt.items.map((x, k) => [x, lt.ans[k]]).filter(([x]) => x.k === 'read' && x.lv === it.lv);
    if (r.filter(([, a]) => a).length <= 1) while (lt.items[lt.i]?.k === 'read') { lt.ans[lt.i] = false; lt.i++; }
  }
  testView();
}
function testResult() {
  const corr = (k, lv) => { const r = lt.items.map((x, i) => [x, lt.ans[i]]).filter(([x]) => x.k === k && (!lv || x.lv === lv)); const p = r.filter(([, a]) => a).length / (r.length || 1); return Math.max(0, (p - .25) / .75); };
  const per = [1, 2, 3, 4, 5, 6].map(lv => corr('read', lv));
  let level = 0; for (let i = 0; i < TOPL && per[i] >= .7; i++) level = i + 1;
  const words = Math.round(per.reduce((a, p, i) => a + p * HSKN[i + 1], 0) / 10) * 10, listen = Math.round(corr('listen') * 100);
  if (!lt.saved) { st.tests = [...(st.tests || []), {at: Date.now(), level, words, listen, per: per.map(p => Math.round(p * 100))}]; save(); lt.saved = true; }
  app.innerHTML = `<div class="tones"><h1>${level ? `You read at HSK ${level}` : 'You\'re just starting'}</h1>
   <p class="sub">About <b>${words}</b> words known · listening ${listen}%</p>
   <div class="bars">${per.map((p, i) => `<div class="lbar"><span>Level ${i + 1}</span><div><i style="width:${Math.round(p * 100)}%"></i></div><b>${Math.round(p * 100)}%</b></div>`).join('')}</div>
   <p class="note">Scores are corrected for lucky guesses. A level counts as passed at 70%. Take the check again in about a month.</p>
   ${(() => { const nx = S.find(x => !x.kind && (x.lv || 1) === Math.min(TOPL, level + 1) && !st.done[x.id]); return nx ? `<button class="btn red" data-story="${nx.id}">Start with Level ${nx.lv || 1}</button>` : ''; })()}
   <button class="btn ghost2" data-go="home" style="margin-top:10px">Done</button></div>`;
  lt = null;
}


/* ---------- smart next story: most familiar unread story at your level ---------- */
function knownWords() { return new Set([...S.filter(s => st.done[s.id]).flatMap(wordsOf), ...Object.keys(st.cards)]); }
let SN = null;
function smartNext() {
  const key = Object.keys(st.done).length + ':' + Object.keys(st.cards).length + ':' + JSON.stringify(lastTest() || 0);
  if (SN && SN.key === key && !st.done[SN.r.s.id]) return SN.r;
  const r = smartNext0(); SN = {key, r}; return r;
}
function smartNext0() {
  const kn = knownWords(), lt0 = lastTest(), maxDone = Math.max(0, ...S.filter(s => st.done[s.id]).map(s => s.lv || 1));
  const cap = Math.max(1, maxDone, lt0 ? Math.min(TOPL, lt0.level + 1) : 1);
  const cand = S.filter(s => !s.kind && !st.done[s.id] && (s.lv || 1) <= cap);
  if (!cand.length) return {s: S.find(s => !st.done[s.id] && !s.kind) || S[0], p: 0};
  const score = s => { const ws = wordsOf(s); return ws.filter(w => kn.has(w)).length / ws.length; };
  // first-timers start at the beginning of their level; afterwards pick the most familiar story
  if (!kn.size) { const lv = lt0 ? Math.max(1, Math.min(TOPL, lt0.level + 1)) : 1; return {s: cand.find(s => (s.lv || 1) === lv) || cand[0], p: 0}; }
  const best = cand.map(s => ({s, p: score(s)})).sort((a, b) => b.p - a.p || a.s.id - b.s.id)[0];
  return best;
}

/* ---------- read your own text (paste or photo) ---------- */
let DICT = null;
const dict = () => DICT || (DICT = fetch('dict.json').then(r => r.json()));
const toneMark = py => py; // dictionary already has tone marks
function segment(text, D) {
  const out = [], hz = /[一-鿿]/;
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (!hz.test(c)) { let j = i; while (j < text.length && !hz.test(text[j])) j++; const p = text.slice(i, j).trim(); if (p) out.push([p]); i = j; continue; }
    let w = c; for (let n = 4; n > 1; n--) { const t = text.substr(i, n); if (D[t]) { w = t; break; } }
    const e = D[w]; out.push(e ? [w, e[0].split(' '), e[1]] : [w, [''], '']); i += w.length;
  }
  return out;
}
async function ownStory(o) {
  const D = await dict();
  const parts = o.text.replace(/\r/g, '').split(/(?<=[。！？!?\n])/).map(x => x.trim()).filter(x => /[一-鿿]/.test(x));
  return {id: 'own', own: true, title: o.title, en: o.title, s: parts.map(p => ({t: segment(p, D), en: ''}))};
}
function own() {
  studying = false;
  const L = st.own || [];
  app.innerHTML = `<div class="tones"><h1>Read your own text</h1><p class="sub">Paste Chinese from anywhere (a menu, a message, a song, a news article) or take a photo. Tap any word for its meaning, like in the stories.</p>
   <textarea id="otext" class="otext" placeholder="粘贴中文… Paste Chinese here"></textarea>
   <div class="row2"><button class="btn red" id="oread">Read it</button><label class="btn ghost2 file">Photo of text<input type="file" accept="image/*" capture="environment" id="ophoto" hidden></label></div>
   <p class="k" id="omsg">Photos are read on your phone, so the first one takes a minute to set up.</p>
   ${L.length ? `<h3 class="ph">Your texts</h3><div class="olist">${L.map((o, i) => `<div class="orow"><button class="olink" data-own="${i}">${esc(o.title)}</button><button class="icon" data-odel="${i}" aria-label="Delete">✕</button></div>`).join('')}</div>` : ''}</div>`;
}
async function openOwn(o) { const s = await ownStory(o); if (!s.s.length) { $('#omsg').textContent = 'I couldn\'t find any Chinese characters in that.'; return; } location.hash = 'ownread'; ownCur = s; }
let ownCur = null;
/* ---------- translator: English/Spanish/any language <-> Chinese, result is tappable like a story ---------- */
// free online endpoints (no key); if both fail, Chinese input still gets word-by-word meanings from dict.json
async function trOnline(q, tl) {
  try { const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${tl}&dt=t&q=${encodeURIComponent(q)}`);
    if (r.ok) { const j = await r.json(); const t = j[0].map(x => x[0]).join(''); if (t) return t; } } catch (e) {}
  try { const zh = /[一-鿿]/.test(q), r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(q.slice(0, 480))}&langpair=${zh ? 'zh-CN' : 'en'}|${tl}`);
    const j = await r.json(); if (j.responseStatus == 200 && j.responseData?.translatedText) return j.responseData.translatedText; } catch (e) {}
  return null;
}
let trCur = null, trBusy = false;
function translator() {
  studying = false;
  const L = st.tr || [], c = trCur;
  const sents = c ? c.s.map((x, i) => `<div class="sent" data-i="${i}"><button class="icon say" data-say="${i}" aria-label="Play sentence">${ico.play}</button><div class="line">${words(x.t, t => word(t, t.length > 1 && st.cards[t[0]] ? 'saved' : ''))}</div></div>`).join('') : '';
  app.innerHTML = `<div class="tones"><h1>Translate</h1><p class="sub">Type or paste English, Spanish or Chinese. Chinese comes back with pinyin and sound; tap a word to save it for review.</p>
   <textarea id="trin" class="otext trin" placeholder="Hello, how are you? · ¿Dónde está el baño? · 你好">${esc(c?.q || '')}</textarea>
   <div class="row2"><button class="btn red" id="trgo">${trBusy ? 'Translating…' : 'Translate'}</button><button class="btn ghost2" id="trmic">${ico.mic.replace('width="34" height="34"', 'width="22" height="22"')}Say it</button></div>
   <p class="k" id="trmsg">${c?.msg || ''}</p>
   ${c ? `<article class="story trout"><div class="row2" style="margin-bottom:6px"><button class="btn ghost2" id="trall">${ico.play}Listen</button><button class="btn ghost2" id="trslow">Slow</button></div>${sents}${c.en ? `<p class="tren">${esc(c.en)}</p>` : ''}</article>` : ''}
   ${L.length ? `<h3 class="ph">Recent</h3><div class="olist">${L.map((o, i) => `<div class="orow"><button class="olink trh" data-trh="${i}">${esc(o.q.slice(0, 40))}</button><button class="icon" data-trdel="${i}" aria-label="Delete">✕</button></div>`).join('')}</div>` : ''}</div>`;
  if (c) cur = ownCur = c;
}
async function trRun(q, again) {
  q = q.trim(); if (!q || trBusy) return; trBusy = true; translator();
  const zh = /[一-鿿]/.test(q), D = await dict();
  const hit = !again && (st.tr || []).find(o => o.q === q);
  const out = hit ? hit.a : await trOnline(q, zh ? 'en' : 'zh-CN');
  trBusy = false;
  const cn = zh ? q : out, msg = out ? '' : zh ? 'No internet translation right now. Tap each word for its meaning.' : 'Couldn\'t reach the translator. Check your connection and try again.';
  const parts = cn ? cn.replace(/\r/g, '').split(/(?<=[。！？!?\n])/).map(x => x.trim()).filter(x => /[一-鿿]/.test(x)) : [];
  trCur = {id: 'own', own: true, q, s: parts.map(p => ({t: segment(p, D), en: zh ? (parts.length === 1 ? out || '' : '') : q})), en: zh ? out : '', msg};
  if (out) { st.tr = [{q, a: out}, ...(st.tr || []).filter(o => o.q !== q)].slice(0, 20); save(); }
  translator();
}
async function ocr(file) {
  const m = $('#omsg'); m.textContent = 'Loading the text reader…';
  try {
    if (!window.Tesseract) await loadJs('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
    const r = await Tesseract.recognize(file, 'chi_sim', {logger: x => { if (x.status === 'recognizing text') m.textContent = `Reading the photo… ${Math.round(x.progress * 100)}%`; }});
    const t = r.data.text.replace(/(?<=[一-鿿])\s+(?=[一-鿿])/g, '').trim();
    $('#otext').value = t; m.textContent = t ? 'Check the text, fix anything misread, then press Read it.' : 'No Chinese found in that photo. Try a sharper, closer one.';
  } catch (e) { m.textContent = 'The photo reader couldn\'t load. Check your connection.'; }
}

/* ---------- role-play: you take one part of a real-life dialogue ---------- */
let rp = null;
const who = x => x.t[1] && x.t[1][0] === '：' ? x.t[0][0] : null;
const enOf = y => y.en.replace(/^[^:"]{1,20}:\s*/, '');
const plain = t => t.filter(x => x.length > 1).map(x => x[0]).join('');
function talk(id) {
  const s = byId(id); if (!s) return go('home');
  const lines = s.s.filter(x => !x.task), roles = [...new Set(lines.map(who).filter(Boolean))];
  if (!rp || rp.id !== id) rp = {id, role: null, i: 0, res: {}};
  if (!rp.role) {
    app.innerHTML = `<div class="tones"><div class="lnav"><button class="icon" data-story="${id}" aria-label="Back">${ico.back}</button><span>${esc(s.en)}</span><span></span></div>
     <h1>Role-play</h1><p class="sub">Choose your part. The app says the other lines; you say yours out loud.</p>
     <div class="roles">${roles.map(r => `<button class="ticket" data-role="${esc(r)}"><b>${esc(r)}</b><span>${lines.filter(x => who(x) === r).length} lines</span></button>`).join('')}</div></div>`;
    return;
  }
  studying = true;
  const shown = lines.slice(0, rp.i + 1), x = lines[rp.i], mine = x && who(x) === rp.role, fin = rp.i >= lines.length;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  app.innerHTML = `<div class="tones talk"><div class="lnav"><button class="icon" data-story="${id}" aria-label="Back">${ico.back}</button><span>You are ${esc(rp.role)}</span><button class="pill" id="rpre">Restart</button></div>
   <div class="chat">${(fin ? lines : shown).map((y, j) => { const me = who(y) === rp.role, hide = me && j === rp.i && !rp.res[j] && !rp.peek;
     return `<div class="bub ${me ? 'me' : ''}"><small>${esc(who(y) || '')}${rp.res[j] ? ` · ${rp.res[j]}` : ''}</small><div class="line">${hide ? `<span class="en">Say: ${esc(enOf(y))}</span>` : words(y.t.slice(who(y) ? 2 : 0))}</div>${!hide ? `<span class="en">${esc(enOf(y))}</span>` : ''}</div>`; }).join('')}</div>
   ${fin ? `<div class="result"><div class="verdict">Done! ${Object.values(rp.res).filter(v => v === '✓').length} of ${lines.filter(y => who(y) === rp.role).length} lines matched.</div><button class="btn red" id="rpre">Play again</button></div>`
    : mine ? `<div class="result"><p class="k">Your line: say it in Chinese.${rp.peek ? '' : ' Stuck? Show it.'}</p>
      <div class="row2">${SR ? `<button class="btn red" id="rpmic">${ico.mic.replace(/34/g, '20')}Speak</button>` : ''}${rp.peek ? `<button class="btn ghost2" id="rphear">${ico.play}Hear it</button>` : `<button class="btn ghost2" id="rppeek">Show it</button>`}<button class="btn ghost2" id="rpnext">${SR ? 'Skip' : 'I said it'}</button></div>
      <p class="k" id="rpmsg">${SR ? '' : 'Speech checking isn\'t available in this browser, so say it and tap “I said it”.'}</p></div>`
    : `<div class="result"><button class="btn ghost2" id="rpnext">Next</button></div>`}</div>`;
  document.querySelector('.bub:last-child')?.scrollIntoView({block: 'nearest'});
  if (!fin && !mine && !rp.playing) { rp.playing = true; const k = s.s.indexOf(x); sayLine(id, k).then(() => { rp.playing = false; if (location.hash === '#talk-' + id && rp.i === lines.indexOf(x)) { rp.i++; rp.peek = false; talk(id); } }); }
}
function lcsRatio(a, b) { const m = a.length, n = b.length; if (!m || !n) return 0; const d = Array(n + 1).fill(0);
  for (let i = 1; i <= m; i++) { let p = 0; for (let j = 1; j <= n; j++) { const t = d[j]; d[j] = a[i - 1] === b[j - 1] ? p + 1 : Math.max(d[j], d[j - 1]); p = t; } } return d[n] / Math.max(m, n); }
function rpListen() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, s = byId(rp.id), lines = s.s.filter(x => !x.task), x = lines[rp.i];
  const r = new SR(); r.lang = 'zh-CN'; r.maxAlternatives = 3; r.interimResults = false; hush();
  $('#rpmsg').textContent = 'Listening…';
  r.onresult = e => { const want = plain(x.t.slice(2)), alts = [...e.results[0]].map(a => a.transcript.replace(/[^一-鿿]/g, ''));
    const best = Math.max(...alts.map(a => lcsRatio(a, want)));
    if (best >= .6) { rp.res[rp.i] = '✓'; rp.i++; rp.peek = false; talk(rp.id); }
    else $('#rpmsg').textContent = `I heard “${alts[0] || '…'}”. Try again, or tap Show it.`; };
  r.onerror = e => { $('#rpmsg').textContent = e.error === 'not-allowed' ? 'The microphone is blocked. Say it and tap Skip.' : 'I didn\'t catch that. Try again.'; };
  r.start();
}

/* ---------- voice conversations & daily speaking (data: convos.js from tools/build_convos.py) ---------- */
const CV = window.CONVOS || {d: [], day: []};
const sayC = x => AUD?.c?.has(x.a) ? playFile(`audio/c/${x.a}.mp3`, sentText(x)) : say(sentText(x));
const hzOnly = s => s.replace(/[^一-鿿]/g, '');
const spTabs = on => `<div class="pills gm sptabs" role="group" aria-label="Speaking practice">${[['speak', 'Shadow'], ['chat', 'Talk'], ['day', 'My day']].map(([k, l]) => `<button class="pill ${on === k ? 'on' : ''}" data-go="${k}" aria-pressed="${on === k}">${l}</button>`).join('')}</div>`;
const SRec = () => window.SpeechRecognition || window.webkitSpeechRecognition;
function chatList() {
  const ch = st.chat || {};
  app.innerHTML = `<div class="tones">${spTabs('chat')}<h1>Talk it through. <button class="qa" data-guide="g-talk" aria-label="How to use" style="vertical-align:middle">?</button></h1>
   <p class="sub">Real conversations that go where your answers take them. Answer out loud and the other person replies to what you said.</p>
   <div class="roles convos">${CV.d.map(d => { const ends = Object.values(d.n).filter(n => !n.o.length).length, got = (ch[d.id]?.ends || []).length;
     return `<button class="ticket ${got ? 'read' : ''}" data-go="chat-${d.id}"><b>${esc(d.title)}</b><span>${esc(d.en)}</span><small>Level ${d.lv} · ${got ? `${got} of ${ends} endings found` : `${ends} ending${ends > 1 ? 's' : ''}`}</small></button>`; }).join('')}</div></div>`;
}
let tk = null;
function cvEnter(key) {
  const d = CV.d.find(x => x.id === tk.id), n = d.n[key], me = tk;
  tk.node = key; n.l.forEach(x => tk.log.push({x})); tk.playing = true; tk.peek = false; tk.msg = ''; chatView(tk.id);
  (async () => { for (const x of n.l) { if (tk !== me || location.hash !== '#chat-' + me.id) return; await sayC(x); }
    if (tk !== me) return; tk.playing = false;
    if (!n.o.length) { st.chat ||= {}; const c = st.chat[d.id] ||= {ends: []}; if (!c.ends.includes(key)) c.ends.push(key); c.at = Date.now(); save(); }
    if (location.hash === '#chat-' + me.id) chatView(me.id); })();
}
function chatView(id) {
  const d = CV.d.find(x => x.id === id); if (!d) return go('chat');
  if (!tk || tk.id !== id) tk = {id, log: [], node: null, said: 0, turns: 0};
  studying = true;
  const back = `<button class="icon" data-go="chat" aria-label="Back">${ico.back}</button>`;
  if (!tk.node) {
    app.innerHTML = `<div class="tones talk"><div class="lnav">${back}<span>${esc(d.en)} · Level ${d.lv}</span><span></span></div>
     <h1>${esc(d.title)}</h1><p class="sub">${esc(d.set)}</p>
     <p class="k">${esc(d.who)} talks first. When it's your turn you'll see a few ideas in English: say one in Chinese. Stuck? Tap <strong>Show Chinese</strong> and pick a line. Different answers lead to different endings.</p>
     <div class="result"><button class="btn red" id="cvgo">Start</button></div></div>`; return;
  }
  const n = d.n[tk.node], SR = SRec(), fin = !n.o.length && !tk.playing, your = !tk.playing && n.o.length;
  app.innerHTML = `<div class="tones talk"><div class="lnav">${back}<span>${esc(d.title)} · ${esc(d.en)}</span><button class="pill ${st.cvEn ? 'on' : ''}" id="cven" aria-pressed="${!!st.cvEn}">EN</button></div>
   <div class="chat">${tk.log.map(e => `<div class="bub ${e.me ? 'me' : ''}"><small>${e.me ? `You${e.ok ? ' · said it ✓' : ''}` : esc(d.who)}</small><div class="line">${words(e.x.t, t => word(t))}</div>${st.cvEn || e.me ? `<span class="en">${esc(e.x.en)}</span>` : ''}</div>`).join('')}</div>
   ${fin ? `<div class="result"><div class="verdict">The end. You said ${tk.said} of ${tk.turns} answers out loud. Endings found: ${(st.chat?.[d.id]?.ends || []).length} of ${Object.values(d.n).filter(x => !x.o.length).length}.</div>
      <div class="row2"><button class="btn red" id="cvagain">Try another path</button><button class="btn ghost2" data-go="chat">Other conversations</button></div></div>`
    : your ? `<div class="result cvturn"><p class="k">Your turn. You could say:</p>
      ${tk.peek ? `<div class="cvopts">${n.o.map((o, i) => `<button class="opt cvo" data-cvo="${i}"><span class="line">${words(o.t, t => word(t).replace(/<(\/?)button/g, '<$1span'))}</span><span class="en">${esc(o.en)}</span></button>`).join('')}</div>`
        : `<ul class="ideas">${n.o.map(o => `<li>${esc(o.en)}</li>`).join('')}</ul>`}
      <div class="row2">${SR ? `<button class="btn red" id="cvmic">${ico.mic.replace(/34/g, '20')}Speak</button>` : ''}${tk.peek ? '' : `<button class="btn ghost2" id="cvpeek">Show Chinese</button>`}<button class="btn ghost2" id="cvrep">${ico.play}Again</button></div>
      <p class="k" id="cvmsg" aria-live="polite">${esc(tk.msg || (SR ? '' : 'Speech checking isn\'t available in this browser: say your answer out loud, then tap it under Show Chinese.'))}</p></div>`
    : `<div class="result"><button class="btn ghost2" id="cvskip">Skip</button></div>`}</div>`;
  document.querySelector('.chat .bub:last-child')?.scrollIntoView({block: 'nearest'});
  if (your || fin) $('.result')?.scrollIntoView({block: 'nearest'});
}
function cvPick(i, spoken) {
  const d = CV.d.find(x => x.id === tk.id), o = d.n[tk.node].o[i], me = tk;
  tk.log.push({x: o, me: 1, ok: spoken}); tk.turns++; if (spoken) tk.said++;
  if (spoken) return cvEnter(o.to);
  tk.playing = true; chatView(tk.id); sayC(o).then(() => { if (tk === me && location.hash === '#chat-' + me.id) cvEnter(o.to); });
}
function cvListen() {
  const SR = SRec(), d = CV.d.find(x => x.id === tk.id), n = d.n[tk.node], r = new SR(), me = tk;
  r.lang = 'zh-CN'; r.maxAlternatives = 5; r.interimResults = false; hush();
  const m = $('#cvmsg'); if (m) m.textContent = 'Listening…';
  r.onresult = e => { if (tk !== me) return;
    const alts = [...e.results[0]].map(a => hzOnly(a.transcript)).filter(Boolean);
    const sc = n.o.map((o, i) => [Math.max(0, ...alts.map(a => lcsRatio(a, hzOnly(sentText(o))))), i]).sort((a, b) => b[0] - a[0]);
    if (sc[0][0] >= .5 && (sc.length < 2 || sc[0][0] - sc[1][0] >= .08 || sentText(n.o[sc[0][1]]) === sentText(n.o[sc[1][1]]))) return cvPick(sc[0][1], true);
    tk.peek = true; tk.msg = alts[0] ? `I heard “${alts[0]}”. Which one did you mean? Tap it, or try again.` : 'I didn\'t catch that. Try again, or tap a line.'; chatView(tk.id); };
  r.onerror = e => { if (tk !== me) return; tk.msg = e.error === 'not-allowed' ? 'The microphone is blocked. Say it out loud and tap your line.' : 'I didn\'t catch that. Try again.'; if (e.error === 'not-allowed') tk.peek = true; chatView(tk.id); };
  r.start();
}
let dy = null;
// today's prompt comes from the prompts at or just above your level (a beginner shouldn't get a Level 3 question)
const dayIdx = () => { if (!CV.day.length) return 0;
  const lt0 = lastTest(), lv = Math.max(1, ...S.filter(s => st.done[s.id] && !s.kind).map(s => s.lv || 1), lt0 ? lt0.level : 1);
  const pool = CV.day.map((p, i) => (p.lv || 1) <= lv + 1 ? i : -1).filter(i => i >= 0), P = pool.length ? pool : CV.day.map((p, i) => i);
  return P[Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5) % P.length]; };
function dayView() {
  if (!CV.day.length) return go('speak');
  studying = true;
  if (!dy) dy = {i: dayIdx(), text: '', live: ''};
  const p = CV.day[dy.i], SR = SRec(), keys = p.k.filter(t => t.length > 1), said = hzOnly(dy.text + dy.live), used = keys.filter(t => said.includes(t[0]));
  const typing = dy.typing || !SR, chars = hzOnly(dy.text).length;
  app.innerHTML = `<div class="tones day">${spTabs('day')}
   <div class="lnav"><button class="icon" id="dyprev" aria-label="Previous prompt">${ico.back}</button><span>${dy.i === dayIdx() ? 'Today\'s prompt' : `Prompt ${dy.i + 1} of ${CV.day.length}`} · Level ${p.lv}</span><button class="icon" id="dynext" aria-label="Next prompt" style="transform:scaleX(-1)">${ico.back}</button></div>
   <div class="rline dyq">${words(p.q.t, t => word(t))}</div>
   <p class="ren" style="text-align:center">${esc(p.q.en)} <button class="icon" id="dyq" aria-label="Hear the question" style="vertical-align:middle">${ico.play}</button></p>
   <p class="k">Answer out loud for 30 seconds or more, about your real day. Try to use:</p>
   <div class="chips">${keys.map(t => word(t, used.includes(t) ? 'hit' : '')).join('')}</div>
   <p class="k">Ways to start:</p><div class="starts">${p.h.map(h => `<div class="line">${words(h, t => word(t))}</div>`).join('')}</div>
   ${typing ? '' : `<div class="rctl"><button class="listen ${dy.r ? 'ping' : ''}" id="dyrec" aria-label="${dy.r ? 'Stop' : 'Talk'}" style="width:84px;height:84px;background:${dy.r ? 'var(--t1)' : 'var(--brand)'};color:#fff">${dy.r ? ico.stop : ico.mic}</button></div>`}
   ${typing ? `<textarea id="dytext" class="said" rows="4" placeholder="Say it out loud, then type what you said (a Chinese keyboard works best).">${esc(dy.text)}</textarea><div class="result" style="min-height:0"><button class="btn red" id="dydone">Check</button></div>`
     : `<div class="said" id="dysaid">${esc(dy.text + dy.live) || (dy.r ? 'Listening… keep talking.' : 'Press the mic and talk. What you say appears here.')}</div>`}
   ${dy.err ? `<p class="k" style="text-align:center">${esc(dy.err)}</p>` : ''}
   ${dy.done ? `<div class="result" style="min-height:0"><div class="pyb">${chars} characters · ${used.length} of ${keys.length} key words</div><div class="verdict">${chars >= 40 ? 'Great, that\'s a real answer.' : chars >= 15 ? 'Good start. Next time add one more sentence.' : 'Short one. Read the model below, then try again.'}</div>${SR ? `<button class="btn ghost2" id="dyclear" style="margin-top:10px">Start over</button>` : ''}</div>` : ''}
   ${dy.done || dy.model ? `<h3 class="mh">A model answer <button class="icon" id="dyall" aria-label="Play the model answer" style="vertical-align:middle">${ico.play}</button></h3>
     <div class="chat">${p.m.map((x, i) => `<div class="bub"><button class="icon say" data-dym="${i}" aria-label="Play this line">${ico.play}</button><div class="line">${words(x.t, t => word(t))}</div><span class="en">${esc(x.en)}</span></div>`).join('')}</div>
     <p class="note">Read it aloud, then answer again in your own words.</p>` : `<div class="result" style="min-height:0"><button class="btn ghost2" id="dymodel">Show a model answer</button></div>`}
  </div>`;
}
function dyRec() {
  if (dy.r) { dy.r.stop(); return; }
  const SR = SRec(), r = new SR(); r.lang = 'zh-CN'; r.continuous = true; r.interimResults = true; hush();
  dy.r = r; dy.live = ''; dy.err = '';
  r.onresult = e => { let fin = '', live = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) fin += t; else live += t; }
    dy.text += fin; dy.live = live; lastAct = Date.now(); const el = $('#dysaid'); if (el) el.textContent = dy.text + dy.live; };
  r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { dy.err = 'The microphone is blocked here, so type what you said instead.'; dy.typing = true; } };
  r.onend = () => { if (dy.r !== r) return; dy.r = null; dy.text += dy.live; dy.live = ''; if (hzOnly(dy.text)) dyFinish(); else if (location.hash === '#day') dayView(); };
  try { r.start(); } catch (e) { dy.r = null; dy.typing = true; }
  dayView();
}
function dyFinish() {
  dy.done = true; const n = hzOnly(dy.text).length;
  if (n) { st.days ||= {}; const k = dk(new Date()), o = st.days[k]; st.days[k] = {i: dy.i, n: Math.max(n, o && o.i === dy.i ? o.n : 0)}; save(); }
  if (location.hash === '#day') dayView();
}

/* ---------- review games ---------- */
let rmode = 'cards', gm = null;
const MODES = [['cards', 'Cards'], ['choose', 'Meaning'], ['hear', 'Listen'], ['type', 'Pinyin'], ['gap', 'Gap'], ['build', 'Build'], ['write', 'Write']];
const modePills = () => `<div class="pills gm" role="group" aria-label="Review game">${MODES.map(([k, l]) => `<button class="pill ${rmode === k ? 'on' : ''}" data-rmode="${k}" aria-pressed="${rmode === k}">${l}</button>`).join('')}</div>`;
const allTok = () => { const m = new Map(); S.forEach(s => s.s.forEach(x => x.t.forEach(t => { if (t.length > 1 && t[2] && !m.has(t[0]) && !/^\(/.test(t[2])) m.set(t[0], {w: t[0], p: t[1], g: t[2], lv: s.lv || 1}); }))); return [...m.values()]; };
const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function newGame() {
  const due = dueList(), rest = shuf(Object.values(st.cards).filter(x => !due.includes(x)));
  let items = [...due, ...rest].filter(x => !/\bname\b/i.test(x.g)).slice(0, 10);
  if (rmode === 'build') items = items.filter(x => x.sent.filter(t => t.length > 1).length >= 3);
  if (rmode === 'gap') items = items.filter(x => x.sent.some(t => t[0] === x.w) && x.sent.filter(t => t.length > 1).length >= 3);
  if (rmode === 'write') items = items.filter(x => [...x.w].some(c => /[一-鿿]/.test(c))).slice(0, 6);
  gm = {mode: rmode, items, i: 0, ok: 0, picked: [], done: false};
}
function game() {
  studying = true;
  if (!gm || gm.mode !== rmode) newGame();
  const head = `<div class="deck">${modePills()}`;
  if (!gm.items.length) { app.innerHTML = `${head}<div class="empty"><b>记</b><p>${!Object.keys(st.cards).length ? 'Save words from stories to play with them here.' : rmode === 'build' || rmode === 'gap' ? 'This game needs saved words from longer sentences (3 words or more). Save a few more.' : 'Save a few more words to play this one (names don\'t count).'}</p><div class="row2 ebtns"><button class="btn red" data-go="home">Read a story</button><button class="btn ghost2" data-go="words-${hskStart()}">Add common words</button></div></div></div>`; return; }
  if (gm.i >= gm.items.length) { app.innerHTML = `${head}<div class="empty"><b>${gm.ok === gm.items.length ? '好' : '练'}</b>${gm.ok} of ${gm.items.length} right.<br><button class="btn red" id="gnew" style="margin-top:16px">Play again</button></div></div>`; return; }
  const it = gm.items[gm.i], pool = allTok(), A = gm.ans;
  const opts = gm.opts || (gm.opts = shuf([it, ...shuf(pool.filter(x => x.w !== it.w && x.g !== it.g && Math.abs(x.lv - (pool.find(y => y.w === it.w)?.lv || 1)) <= 1 && x.w.length === it.w.length)).slice(0, 3)]));
  const prog = `<div class="count"><span><b>${gm.i + 1}</b> of ${gm.items.length}</span><span><b>${gm.ok}</b> right</span></div>`;
  const fb = A ? `<div class="result"><div class="hzbig">${[...it.w].map((c, i) => `<span class="c${tone(it.p[i] || '')}">${esc(c)}</span>`).join('')}</div><div class="pyb">${esc(it.p.join(' '))} · ${esc(it.g)}</div><div class="verdict">${A.ok ? 'Yes!' : A.msg}</div><button class="btn red" id="gnext" style="margin-top:10px">Next</button></div>` : '';
  let body = '';
  if (rmode === 'choose') body = `<p class="gq">What does this mean?</p><div class="ghz">${esc(it.w)}</div><div class="opts">${opts.map((o, i) => `<button class="opt ${A ? (o.w === it.w ? 'right' : A.pick === i ? 'wrong' : '') : ''}" data-opt="${i}" ${A ? 'disabled' : ''}>${esc(o.g)}</button>`).join('')}</div>`;
  if (rmode === 'hear') body = `<p class="gq">Which word do you hear?</p><button class="listen" id="ghear" aria-label="Play again">${ico.ear}</button><div class="opts hzopts">${opts.map((o, i) => `<button class="opt ${A ? (o.w === it.w ? 'right' : A.pick === i ? 'wrong' : '') : ''}" data-opt="${i}" ${A ? 'disabled' : ''}>${esc(o.w)}</button>`).join('')}</div>`;
  if (rmode === 'type') body = `<p class="gq">Type the pinyin. Tone numbers are optional (ni3 hao3).</p><div class="ghz">${esc(it.w)}</div><p class="k" style="text-align:center">${esc(it.g)}</p>
    <form id="gform" class="gform"><input id="gin" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="pinyin" ${A ? 'disabled' : ''}><button class="btn red" ${A ? 'disabled' : ''}>Check</button></form>`;
  if (rmode === 'build') { const ws = gm.tiles || (gm.tiles = shuf(it.sent.map((t, i) => ({t, i})).filter(x => x.t.length > 1)));
    body = `<p class="gq">Put the words in order.</p><p class="k" style="text-align:center">${esc(it.en)}</p><div class="built">${gm.picked.map(k => `<span>${esc(ws[k].t[0])}</span>`).join('') || '<i>tap the words below</i>'}</div>
     <div class="tiles">${ws.map((x, k) => `<button class="tile" data-tile="${k}" ${gm.picked.includes(k) || A ? 'disabled' : ''}>${esc(x.t[0])}</button>`).join('')}</div>${A ? '' : `<button class="btn ghost2" id="gundo" style="margin:10px auto;display:flex">Undo</button>`}`; }
  if (rmode === 'gap') body = `<p class="gq">Which word fills the gap?</p><p class="gap">${it.sent.map(t => t[0] === it.w ? `<span class="hole">${A ? esc(it.w) : '＿'.repeat(it.w.length)}</span>` : esc(t[0])).join('')}</p><p class="k" style="text-align:center">${esc(it.en)}</p>
    <div class="opts hzopts">${opts.map((o, i) => `<button class="opt ${A ? (o.w === it.w ? 'right' : A.pick === i ? 'wrong' : '') : ''}" data-opt="${i}" ${A ? 'disabled' : ''}>${esc(o.w)}</button>`).join('')}</div>`;
  if (rmode === 'write') body = writeBody(it, A);
  app.innerHTML = `${head}${prog}${body}${fb}</div>`;
  if (rmode === 'write' && !A) bindWrite(it);
  if (rmode === 'hear' && !A) sayWord(it.w);
  if (rmode === 'type' && !A) $('#gin').focus();
}
function gAnswer(ok, msg, pick) {
  const it = gm.items[gm.i]; gm.ans = {ok, msg, pick}; if (ok) gm.ok++;
  const c = st.cards[it.w]; if (c && c.card.due <= new Date()) { c.card = F.repeat(c.card, new Date())[ok ? R.Good : R.Again].card; save(); badge(); }
  game(); sayWord(it.w);
}
const gNext = () => { gm.i++; gm.ans = null; gm.opts = null; gm.tiles = null; gm.picked = []; gm.wr = null; game(); };
const noTone = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ü/g, 'v').toLowerCase();
function checkType(v) {
  const it = gm.items[gm.i], want = it.p.map(p => noTone(p)), wantT = it.p.map(tone);
  const raw = v.toLowerCase().replace(/ü|u:/g, 'v').replace(/[^a-z1-5]/g, ''), letters = raw.replace(/\d/g, '');
  const okL = letters === want.join(''), nums = raw.match(/\d/g);
  const okT = !nums || nums.length !== want.length || nums.every((n, i) => +n === wantT[i] || (wantT[i] === 5 && n === '5'));
  gAnswer(okL && okT, !okL ? `It's ${it.p.join(' ')}.` : `Right sounds, check the tones: ${it.p.join(' ')}.`);
}

/* ---------- Write: draw each stroke in order; checked against Make Me a Hanzi stroke medians ---------- */
function writeBody(it, A) {
  if (A) return '';
  const chars = [...it.w].filter(c => /[一-鿿]/.test(c));
  if (!gm.wr) { gm.wr = {chars, ci: 0, si: 0, miss: 0, bad: 0, G: null}; strokes().then(G => { gm.wr.G = G; if (rmode === 'write' && !gm.ans) game(); }); }
  const w = gm.wr, G = w.G;
  if (!G) return `<p class="gq">Loading strokes…</p>`;
  const c = w.chars[w.ci], g = G[c];
  if (!g) { setTimeout(() => wrNextChar(), 0); return ''; }
  const mem = (st.wrn || {})[it.w] > 0, outline = w.show ?? !mem, hint = w.miss >= 2;
  return `<p class="gq">${outline ? 'Write it, one stroke at a time.' : 'From memory: write it without the outline.'}</p><p class="k" style="text-align:center">${esc(it.p.join(' '))} · ${esc(it.g)}${w.chars.length > 1 ? ` · character ${w.ci + 1} of ${w.chars.length}` : ''}</p>
   <div class="wbox" id="wbox"><svg viewBox="0 0 1024 1024" aria-hidden="true"><path d="M0 512H1024M512 0V1024M0 0L1024 1024M1024 0L0 1024" class="wgrid"/><g transform="scale(1,-1) translate(0,-900)">
    ${g[0].map((d, i) => `<path d="${d}" class="${i < w.si ? 'wdone' : i === w.si && hint ? 'whint' : outline ? 'wghost' : 'wnone'}"/>`).join('')}</g></svg><canvas id="wcv"></canvas></div>
   <p class="k" id="wmsg" style="text-align:center">${hint ? 'Follow the blue stroke.' : `Stroke ${w.si + 1} of ${g[0].length}`}</p>
   ${A ? '' : `<div class="row2"><button class="btn ghost2" id="wout">${outline ? 'Hide outline' : 'Show outline'}</button><button class="btn ghost2" id="wskip">Show me</button></div>`}`;
}
function wrNextChar() { const w = gm.wr; w.ci++; w.si = 0; w.miss = 0; if (w.ci >= w.chars.length) { const ww = gm.items[gm.i].w; if (!w.bad) { st.wrn = st.wrn || {}; st.wrn[ww] = (st.wrn[ww] || 0) + 1; save(); } return gAnswer(w.bad <= w.chars.length, w.bad ? `${w.bad} stroke${w.bad > 1 ? 's' : ''} needed help.` : ''); } game(); }
const resample = (P, n = 16) => { const d = [0]; for (let i = 1; i < P.length; i++) d.push(d[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = d[d.length - 1] || 1, out = []; let j = 0; for (let k = 0; k < n; k++) { const t = L * k / (n - 1); while (j < d.length - 2 && d[j + 1] < t) j++;
    const f = d[j + 1] > d[j] ? (t - d[j]) / (d[j + 1] - d[j]) : 0, a = P[j], b = P[j + 1] || a; out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } return {pts: out, len: L}; };
function strokeOk(user, median) {
  const m = resample(median.map(([x, y]) => [x, 900 - y])), u = resample(user);
  if (u.len < 40) return false;
  const avg = u.pts.reduce((a, p, i) => a + Math.hypot(p[0] - m.pts[i][0], p[1] - m.pts[i][1]), 0) / u.pts.length;
  const dir = (a, b) => [b[0] - a[0], b[1] - a[1]], du = dir(u.pts[0], u.pts[15]), dm = dir(m.pts[0], m.pts[15]);
  const cos = (du[0] * dm[0] + du[1] * dm[1]) / ((Math.hypot(...du) * Math.hypot(...dm)) || 1);
  return avg < 150 && (Math.hypot(...dm) < 120 || cos > .5) && u.len > m.len * .4 && u.len < m.len * 2.5;
}
function bindWrite(it) {
  const box = $('#wbox'), cv = $('#wcv'); if (!box || !cv) return;
  const r = box.getBoundingClientRect(), k = devicePixelRatio || 1; cv.width = r.width * k; cv.height = r.height * k;
  const cx = cv.getContext('2d'); cx.scale(k, k); cx.lineWidth = 10; cx.lineCap = cx.lineJoin = 'round'; cx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--ink') || '#222';
  let pts = null;
  const at = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * 1024, (e.clientY - b.top) / b.height * 1024, e.clientX - b.left, e.clientY - b.top]; };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const p = at(e); pts = [p]; cx.beginPath(); cx.moveTo(p[2], p[3]); };
  cv.onpointermove = e => { if (!pts) return; const p = at(e); pts.push(p); cx.lineTo(p[2], p[3]); cx.stroke(); };
  cv.onpointerup = () => { if (!pts) return; const w = gm.wr, g = w.G[w.chars[w.ci]], user = pts.map(p => [p[0], p[1]]); pts = null;
    if (strokeOk(user, g[1][w.si])) { w.si++; w.miss = 0; if (w.si >= g[0].length) return setTimeout(wrNextChar, 350); }
    else { w.miss++; if (w.miss === 2) w.bad++; }
    game(); };
}

/* ---------- listening check: hear a line from the story with no text, pick what it meant ---------- */
let qz = null;
function quiz(id) {
  studying = true;
  const s = S.find(x => x.id === id); if (!s) return go('home');
  const lines = s.s.map((x, i) => ({x, i})).filter(o => !o.x.task && o.x.en);
  if (!qz || qz.id !== id) qz = {id, items: shuf(lines).slice(0, Math.min(5, lines.length)).map(o => ({...o, opts: shuf([o, ...shuf(lines.filter(y => y.i !== o.i && y.x.en !== o.x.en)).slice(0, 3)])})), k: 0, ok: 0, pick: null};
  const it = qz.items[qz.k];
  if (!it) { const all = qz.ok === qz.items.length; if (all) { st.quiz = {...(st.quiz || {}), [id]: Date.now()}; save(); }
    app.innerHTML = `<div class="tones"><div class="lnav"><button class="icon" data-story="${id}" aria-label="Back">${ico.back}</button><span>Listening check</span><span></span></div>
     <div class="empty"><b>${all ? '好' : '听'}</b>${qz.ok} of ${qz.items.length} understood by ear.<br>${all ? 'You can follow this story without reading it.' : 'Listen to the story again with the text, then try once more.'}
     <div class="row2" style="margin-top:16px"><button class="btn ghost2" id="qagain">Try again</button>${(() => { const nx = smartNext().s; return nx ? `<button class="btn red" data-story="${nx.id}">Next story →</button>` : ''; })()}</div></div></div>`; return; }
  const P = qz.pick;
  app.innerHTML = `<div class="tones"><div class="lnav"><button class="icon" data-story="${id}" aria-label="Back">${ico.back}</button><span>${esc(s.en)} · ${qz.k + 1} of ${qz.items.length}</span><span></span></div>
   <p class="gq">Listen. What does it mean?</p><button class="listen" id="qplay" aria-label="Play again" style="margin:14px auto">${ico.ear}</button>
   ${P !== null ? `<div class="rline" style="min-height:0;margin:8px 0">${words(it.x.t, t => word(t))}</div>` : ''}
   <div class="opts one">${it.opts.map((o, j) => `<button class="opt ${P !== null ? (o.i === it.i ? 'right' : P === j ? 'wrong' : '') : ''}" data-qz="${j}" ${P !== null ? 'disabled' : ''}>${esc(o.x.en)}</button>`).join('')}</div>
   ${P !== null ? `<button class="btn red" id="qnext" style="margin-top:12px">Next</button>` : ''}</div>`;
  if (P === null) setTimeout(() => sayLine(id, it.i), 250);
}

/* ---------- library: find stories among thousands (search, topics, level, unread, best fit) ---------- */
const TOPICS = [
  ['food', '吃', 'Food', /food|\beat|\bate\b|cook|restaurant|noodle|dumpling|rice|\btea\b|breakfast|lunch|dinner|fruit|soup|menu|hungry|kitchen|cake|delicious/i],
  ['family', '家', 'Family', /mother|father|\bmom|\bdad|grandma|grandpa|grandmother|grandfather|family|brother|sister|parents|aunt|uncle|baby/i],
  ['animals', '猫', 'Animals', /\bcats?\b|\bdog|pupp|bird|\bfish\b|animal|Mimi|Dabai|Xiaohei|Xiaobai|Anan/i],
  ['school', '学', 'School', /school|teacher|class|lesson|exam|\btest\b|study|homework|student|university|library|learn/i],
  ['feelings', '心', 'Friends & feelings', /happy|\bsad\b|angry|\blove|worr|afraid|lonely|nervous|\bcr(y|ied)|laugh|sorry|\bmiss\b|friend/i],
  ['city', '城', 'City & home', /city|street|neighbo|\bpark\b|building|apartment|\brent|\bmov(e|ing)\b|village|countryside/i],
  ['health', '医', 'Health & sport', /doctor|hospital|sick|\bill\b|medicine|health|fever|cough|exercise|\brun\b|running|sport|\bgym|tired|sleep/i],
  ['weather', '天', 'Weather & seasons', /\brain|snow|weather|spring|summer|autumn|winter|sunny|\bwind|\bcold\b|\bhot\b/i],
  ['money', '钱', 'Money & shopping', /money|bank|\bpa(y|id)\b|price|cheap|expensive|yuan|\bb(uy|ought)\b|\bshop|market|store|\bsale|clothes/i],
  ['work', '工', 'Work', /\bwork|\bjob|office|boss|company|colleague|interview|salary|meeting|business|career/i],
  ['tech', '机', 'Phones & tech', /phone|computer|internet|\bapp\b|online|message|video|camera|wechat|screen/i],
  ['travel', '行', 'Travel', /travel|\btrip|train|\bbus\b|plane|airport|hotel|subway|taxi|\bmap\b|ticket|station|abroad|tourist|holiday|vacation/i],
  ['culture', '节', 'Festivals & culture', /festival|new year|mooncake|dragon|tradition|wedding|temple|calligraphy|history|poem/i],
];
const WS = new Map(); // story -> its distinct words, computed once
const wordsOf = s => { let w = WS.get(s); if (!w) WS.set(s, w = [...new Set(s.s.flatMap(x => x.t.filter(t => t.length > 1).map(t => t[0])))]); return w; };
let TOP = null;
const topicsOf = s => { if (!TOP) { TOP = new Map(); S.forEach(x => { const body = x.s.map(y => y.en || '').join(' ');
  TOP.set(x, TOPICS.filter(([, , , r]) => r.test(x.en) || (body.match(new RegExp(r.source, 'gi')) || []).length >= 2).map(t => t[0])); }); }
  return TOP.get(s) || []; };
let lib = {q: '', lv: 0, rd: 'unread', tp: '', sort: 'fit', n: 40};
function library() {
  studying = false;
  const lvs = [...new Set(S.map(s => s.lv || 1))].sort();
  app.innerHTML = `<div class="tones lib"><div class="lnav"><button class="icon" data-go="home" aria-label="Back">${ico.back}</button><span>Library · ${S.length.toLocaleString()} stories</span><span></span></div>
   <input id="libq" class="pname libq" type="search" placeholder="Search 猫, 医院 or “doctor”" value="${esc(lib.q)}" autocomplete="off" enterkeyhint="search">
   <div class="pills" role="group" aria-label="Level"><button class="pill ${!lib.lv ? 'on' : ''}" data-llv="0">All levels</button>${lvs.map(l => `<button class="pill ${lib.lv === l ? 'on' : ''}" data-llv="${l}" aria-label="Level ${l}">L${l}</button>`).join('')}</div>
   <div class="pills" role="group" aria-label="Show">${[['unread', 'Unread'], ['read', 'Read'], ['all', 'All']].map(([k, l]) => `<button class="pill ${lib.rd === k ? 'on' : ''}" data-lrd="${k}">${l}</button>`).join('')}
    <span class="sep"></span>${[['fit', 'Best for me'], ['order', 'In order']].map(([k, l]) => `<button class="pill ${lib.sort === k ? 'on' : ''}" data-lso="${k}">${l}</button>`).join('')}</div>
   <div class="topics" role="group" aria-label="Topic">${TOPICS.map(([k, hz, l]) => `<button class="topic ${lib.tp === k ? 'on' : ''}" data-ltp="${k}" aria-pressed="${lib.tp === k}"><b>${hz}</b>${l}</button>`).join('')}</div>
   <div id="libres"></div></div>`;
  libList();
}
function libList() {
  const q = lib.q.trim(), zh = /[一-鿿]/.test(q), ql = q.toLowerCase(), kn = knownWords();
  let L = S.filter(s => (!lib.lv || (s.lv || 1) === lib.lv) && (lib.rd === 'all' || !!st.done[s.id] === (lib.rd === 'read')) && (!lib.tp || topicsOf(s).includes(lib.tp)));
  if (q) L = L.filter(s => zh ? s.title.includes(q) || s.s.some(x => x.t.some(t => t[0].includes(q))) || s.s.map(x => x.t.map(t => t[0]).join('')).join('').includes(q)
    : s.en.toLowerCase().includes(ql) || s.s.some(x => (x.en || '').toLowerCase().includes(ql)) || s.s.some(x => x.t.some(t => t.length > 2 && (t[2] || '').toLowerCase().split(/[;,]\s*/).some(g => g.replace(/^to /, '') === ql.replace(/^to /, '')))));
  const fit = s => { const w = wordsOf(s); return w.length ? w.filter(x => kn.has(x)).length / w.length : 0; };
  let R = L.map(s => ({s, p: kn.size ? fit(s) : 0}));
  if (lib.sort === 'fit' && kn.size) R.sort((a, b) => b.p - a.p || a.s.id - b.s.id);
  const nums = new Map(); S.forEach(s => { const k = (s.kind || '') + (s.lv || 1); nums.set(k, (nums.get(k) || 0) + 1); s._n = nums.get(k); });
  const box = $('#libres'); if (!box) return;
  box.innerHTML = `<p class="k">${R.length.toLocaleString()} ${R.length === 1 ? 'story' : 'stories'}${lib.sort === 'fit' && kn.size ? ' · most familiar first, so they are easiest to read' : ''}</p>
   ${R.slice(0, lib.n).map(({s, p}) => { const hit = q && zh ? s.s.find(x => sentText(x).includes(q)) : null;
     return `<button class="lrow ${st.done[s.id] ? 'read' : ''}" data-story="${s.id}"><span class="lv">${s.kind ? '票' : s.lv || 1}</span><span class="lt"><b>${esc(s.title)}</b><small>${esc(s.en)} · ${s.kind ? 'real-life unit' : `Level ${s.lv || 1} · #${s._n}`}${st.done[s.id] ? ' · read ✓' : ''}</small>${hit ? `<small class="hit">${esc(sentText(hit))}</small>` : ''}</span>${kn.size ? `<span class="fit" title="Words you have met">${Math.round(p * 100)}%</span>` : ''}</button>`; }).join('')}
   ${R.length > lib.n ? `<button class="btn ghost2" id="lmore">Show more</button>` : ''}${!R.length ? '<div class="empty"><b>空</b>No stories match. Try fewer filters.</div>' : ''}`;
}

/* ---------- road to HSK: which HSK 3.0 words you know, level by level, and your pace ---------- */
let HSKW = null;
const hskWords = () => HSKW || (HSKW = fetch('hsk.json').then(r => r.json()).then(j => Object.fromEntries(Object.entries(j).map(([k, v]) => [k, v.split(' ')]))));
const CUM = [0, 506, 1256, 2209, 3181, 4240, 5363];
// a word counts as known once its review card is learned, or after you've read it in 3 different stories
function knownAt(t = Infinity) {
  const met = new Map(), k = new Set();
  S.forEach(s => { const d = st.done[s.id]; if (!d || (t < Infinity && !(typeof d === 'number' && d < t))) return; wordsOf(s).forEach(w => met.set(w, (met.get(w) || 0) + 1)); });
  met.forEach((n, w) => { if (n >= 3) k.add(w); });
  Object.values(st.cards).forEach(c => { if (c.card.state === 2 && (t === Infinity || (c.at || 0) < t)) k.add(c.w); });
  return {k, met};
}
async function hskCard(el) {
  const H = await hskWords(), now = Date.now(), {k, met} = knownAt(), was = knownAt(now - 30 * 864e5).k;
  const rows = [1, 2, 3, 4, 5, 6].map(lv => { const W = H[lv]; return {lv, n: W.length, k: W.filter(w => k.has(w)).length, m: W.filter(w => !k.has(w) && met.has(w)).length, was: W.filter(w => was.has(w)).length}; });
  const tot = rows.reduce((a, r) => a + r.k, 0), tot30 = rows.reduce((a, r) => a + r.was, 0);
  let lvl = 0; for (const r of rows) { const up = rows.filter(x => x.lv <= r.lv); if (up.reduce((a, x) => a + x.k, 0) >= .8 * up.reduce((a, x) => a + x.n, 0)) lvl = r.lv; else break; }
  const t0 = Math.min(now, ...Object.values(st.done).filter(x => typeof x === 'number'), ...Object.keys(st.time).map(d => +new Date(d)).filter(x => x), ...Object.values(st.cards).map(c => c.at || now));
  const days = (now - t0) / 864e5, perWk = (tot - tot30) / Math.min(30, Math.max(7, days)) * 7; // new learners: pace over the days they've actually used the app
  const goal = st.hskBy || t0 + 365 * 864e5, wksLeft = Math.max(1, (goal - now) / 6048e5), need5 = Math.max(0, CUM[5] - tot) / wksLeft;
  const eta = n => { if (tot >= n) return 'reached'; if (perWk < 1) return 'keep reading to see an estimate'; return 'about ' + new Date(now + (n - tot) / perWk * 6048e5).toLocaleDateString(undefined, {month: 'short', year: 'numeric'}); };
  el.innerHTML = `<h3 class="ph">Road to HSK 5</h3>
   <p class="k">${tot.toLocaleString()} HSK words known${lvl ? ` · you have the vocabulary of HSK ${lvl}` : ''}. A word counts once it's learned in Review or you've read it in 3 stories.</p>
   <div class="bars hsk">${rows.map(r => `<button class="lbar" data-go="words-${r.lv}" aria-label="HSK ${r.lv} words"><span>HSK ${r.lv}</span><div><i style="width:${r.k / r.n * 100}%"></i><i class="m" style="width:${r.m / r.n * 100}%"></i></div><b>${r.k} / ${r.n}</b></button>`).join('')}</div>
   <p class="k"><i class="sw"></i>known <i class="sw m"></i>seen, not yet known · tap a level to see its words</p>
   <a class="due road" href="#grammar"><b>Grammar map</b><span>HSK 1-5 patterns you have met, with real examples →</span></a>
   <div class="pstats">${[[Math.round(perWk), 'HSK words a week (last 30 days)'], [Math.ceil(need5), `a week needed for HSK 5 by ${new Date(goal).toLocaleDateString(undefined, {month: 'short', year: 'numeric'})}`]].map(([n, l]) => `<div><b>${n}</b><small>${l}</small></div>`).join('')}</div>
   <p class="k">${perWk < 1 && tot < CUM[5] ? 'Keep reading and reviewing to see when you\'ll reach HSK 4 and 5.' : `At this pace: HSK 4 words ${eta(CUM[4])}; HSK 5 words ${eta(CUM[5])}.`}</p>
   ${days < 14 ? `<p class="k">Your pace shows up properly after two weeks of reading and review.</p>` : perWk + 1 < need5 ? `<p class="k">To catch up, read about ${Math.min(7, Math.ceil(need5 / Math.max(5, perWk || 5)))} times as much, or save new words from Level ${Math.min(5, lvl + 1)} stories into Review.</p>` : ''}`;
}

/* ---------- HSK word bank: every word of a level, known / seen / new, add the missing ones to Review ---------- */
let WIX = null; // word -> {n: stories it appears in, tok, sid, si, len: shortest example sentence}
function wordIndex() {
  if (WIX) return WIX; WIX = new Map();
  S.forEach(s => { const seen = new Set(); s.s.forEach((x, si) => { if (x.task || !x.en) return; const L = x.t.length;
    x.t.forEach(t => { if (t.length < 2) return; let e = WIX.get(t[0]); if (!e) WIX.set(t[0], e = {n: 0, tok: t, sid: s.id, si, len: 1e9, lv: 9});
      if (!seen.has(t[0])) { seen.add(t[0]); e.n++; }
      const lv = s.kind ? 3 : s.lv || 1; if (L >= 4 && (lv < e.lv || (lv === e.lv && L < e.len))) Object.assign(e, {tok: t, sid: s.id, si, len: L, lv}); }); }); });
  return WIX;
}
let wb = {f: 'new'};
async function wordBank(lv) {
  studying = false;
  const H = await hskWords(), W = H[lv]; if (!W) return go('me');
  const {k, met} = knownAt(), ix = wordIndex();
  const stat = w => k.has(w) ? 'known' : met.has(w) || st.cards[w] ? 'seen' : 'new';
  const all = W.map(w => ({w, s: stat(w), e: ix.get(w)})).sort((a, b) => (b.e?.n || 0) - (a.e?.n || 0));
  const cnt = f => all.filter(x => x.s === f).length, L = all.filter(x => x.s === wb.f);
  const canAdd = all.filter(x => x.s !== 'known' && x.e && !st.cards[x.w]);
  app.innerHTML = `<div class="tones lib"><div class="lnav"><button class="icon" data-go="me" aria-label="Back">${ico.back}</button><span>HSK ${lv} words · ${W.length}</span><span></span></div>
   <div class="pills" role="group" aria-label="Level">${[1, 2, 3, 4, 5, 6].map(l => `<button class="pill ${l === lv ? 'on' : ''}" data-go="words-${l}">HSK ${l}</button>`).join('')}</div>
   <div class="pills seg" role="group" aria-label="Show">${[['new', 'New'], ['seen', 'Seen'], ['known', 'Known']].map(([f, l]) => `<button class="pill ${wb.f === f ? 'on' : ''}" data-wbf="${f}">${l} ${cnt(f)}</button>`).join('')}</div>
   <p class="k">${wb.f === 'known' ? 'Learned in Review, or read in 3+ stories.' : wb.f === 'seen' ? 'Met in a story or saved, not solid yet.' : 'Not met yet.'} Most common in the stories first.</p>
   ${canAdd.length ? `<button class="btn red" data-wbadd="${lv}">Add the 10 most common to Review</button>` : ''}
   <div class="wlist">${L.slice(0, 300).map(({w, e}) => `<div class="wrow"><button class="ww" data-sayw="${esc(w)}"><b>${esc(w)}</b><span>${e ? esc(e.tok[1].join(' ')) : ''}</span></button><small>${e ? esc(e.tok[2]) : 'not in the stories yet'}</small>
     ${e ? st.cards[w] ? '<i class="ok">✓</i>' : `<button class="plus" data-wbone="${esc(w)}" aria-label="Add ${esc(w)} to Review">+</button>` : ''}</div>`).join('')}</div>
   ${L.length > 300 ? `<p class="k">Showing the 300 most common of ${L.length}.</p>` : ''}${!L.length ? '<div class="empty"><b>空</b>Nothing here yet.</div>' : ''}</div>`;
}
function addFromBank(w) {
  const e = wordIndex().get(w), s = e && S.find(x => x.id === e.sid); if (!s || st.cards[w]) return false;
  const x = s.s[e.si]; st.cards[w] = {w, p: e.tok[1], g: e.tok[2], story: s.id, si: e.si, sent: x.t, en: x.en, card: FSRS.createEmptyCard(new Date()), at: Date.now()}; return true;
}

/* ---------- grammar map: HSK 1-5 patterns, which you have met in stories, examples, a story to practise ---------- */
// name -> HSK level for the map (patterns from GRAM)
const GLV = {'了': 1, '过': 2, '着': 2, '得': 2, '正在 / 在 + verb': 1, '已经…了': 2, '要…了 / 快…了': 2, '比': 2, '跟…一样': 2, '把': 3, '被': 3, '因为…所以': 2, '虽然…但是': 2, '如果…就': 3, '一…就': 3, '先…再 / 然后': 2, '一边…一边': 3, '又…又': 3, '越来越': 3, '越…越': 4, '不但…而且': 4, '只要…就': 4, '连…都 / 也': 4, '除了…以外': 3, '是…的': 2};
let GJ = null; // story -> "|word|word|…|" per sentence
const gjoin = s => { if (!GJ) GJ = new Map(); let j = GJ.get(s); if (!j) GJ.set(s, j = s.s.map(x => '|' + x.t.map(t => t[0]).join('|') + '|')); return j; };
const gHas = (s, re) => gjoin(s).some(j => re.test(j));
let gopen = null;
function grammarMap() {
  studying = false;
  const read = S.filter(s => st.done[s.id]), pts = GRAM.map(g => ({name: g[0], re: g[1], note: g[4], keys: g[3], lv: GLV[g[0]] || g[5] || 3}));
  pts.forEach(p => p.met = read.filter(s => gHas(s, p.re)).length);
  const seen = pts.filter(p => p.met >= 3).length;
  app.innerHTML = `<div class="tones gmap"><div class="lnav"><button class="icon" data-go="me" aria-label="Back">${ico.back}</button><span>Grammar map</span><span></span></div>
   <p class="k">${seen} of ${pts.length} patterns met in 3 or more of your stories. Tap one for the rule, real examples, and a story that uses it.</p>
   ${[1, 2, 3, 4, 5].map(lv => { const P = pts.filter(p => p.lv === lv); return P.length ? `<h3 class="ph">HSK ${lv}</h3><div class="gpts">${P.map(p => `<button class="gpt ${p.met >= 3 ? 'got' : p.met ? 'some' : ''} ${gopen === p.name ? 'on' : ''}" data-gpt="${esc(p.name)}"><b>${esc(p.name)}</b><small>${p.met ? `in ${p.met} read ${p.met === 1 ? 'story' : 'stories'}` : 'not met yet'}</small></button>${gopen === p.name ? gDetail(p) : ''}`).join('')}</div>` : ''; }).join('')}</div>`;
  if (gopen) document.querySelector('.gdet')?.scrollIntoView({block: 'nearest'});
}
function gDetail(p) {
  const ex = [];
  for (const s of [...S.filter(s => st.done[s.id]), ...S]) { const j = gjoin(s); j.forEach((t, i) => { if (ex.length < 3 && p.re.test(t) && s.s[i].en && !ex.some(e => e.x === s.s[i])) ex.push({s, i, x: s.s[i]}); }); if (ex.length >= 3) break; }
  const cap = Math.max(p.lv, Math.max(0, ...S.filter(s => st.done[s.id]).map(s => s.lv || 1)));
  const nx = S.find(s => !s.kind && !st.done[s.id] && (s.lv || 1) <= cap && gHas(s, p.re));
  return `<div class="gdet"><p>${esc(p.note)}</p>${ex.map(e => `<div class="gx"><button class="icon" data-gsay="${e.s.id}-${e.i}" aria-label="Play">${ico.play}</button><div><span class="hz">${e.x.t.map(t => p.keys.includes(t[0]) ? `<mark>${esc(t[0])}</mark>` : esc(t[0])).join('')}</span><small>${esc(e.x.en)}</small></div></div>`).join('')}
   ${nx ? `<button class="btn ghost2" data-story="${nx.id}">Read a story with it: ${esc(nx.en)}</button>` : ''}</div>`;
}

/* ---------- account nudge for people using Mimi without an account ---------- */
const nudgeCard = () => !window.FB_CONFIG || st.authed || !st.guest || Object.keys(st.done).length < 2 || (st.nudgeAt || 0) > Date.now() ? ''
  : `<section class="nudge"><b>Keep your progress safe</b><p>You've read ${Object.keys(st.done).length} stories. Right now they're saved on this phone only. A free account backs them up and lets you use any phone.</p><div class="row2"><button class="btn red" data-acct="new">Create account</button><button class="btn ghost2" id="nudgex">Later</button></div></section>`;

/* ---------- first steps: a short starter path for complete beginners (pinyin, tones, first 150 words) ---------- */
// kinds: i = read and hear, w = 15 words (n = batch), s = a story, g = go to another part of the app
const START = [
  {k: 'i', t: 'How Chinese works', d: 'Each character is one syllable. Pinyin spells its sound in Latin letters, and the mark on top is its tone. In Mimi, pinyin sits above every word and the colour shows the tone. Tap an example to hear it.',
   ex: [['你', 'nǐ', 'you'], ['好', 'hǎo', 'good'], ['你好', 'nǐ hǎo', 'hello'], ['我', 'wǒ', 'I, me'], ['是', 'shì', 'to be'], ['猫', 'māo', 'cat']]},
  {k: 'i', t: 'Sounds that surprise English speakers', d: 'Most pinyin reads the way you expect. These are the ones that don\'t. Tap each one and copy it out loud.',
   ex: [['七', 'qī', 'q is like "ch" in cheese'], ['西', 'xī', 'x is like "sh" in sheep, said with a smile'], ['吃', 'chī', 'ch with the tongue curled back'], ['是', 'shì', 'sh with the tongue curled back'], ['中', 'zhōng', 'zh is like "j" in jungle, tongue curled back'], ['菜', 'cài', 'c is like "ts" in cats'], ['在', 'zài', 'z is like "ds" in kids'], ['日', 'rì', 'r is a soft buzz, close to the "s" in pleasure'], ['绿', 'lǜ', 'ü: say "ee" with rounded lips'], ['去', 'qù', 'after j, q, x and y, u is really ü'], ['四', 'sì', 'after z, c and s, i is a buzz, not "ee"'], ['二', 'èr', 'er is like American "are"']]},
  {k: 'i', t: 'The four tones', tones: true, d: 'Tones change meaning, so learn every word with its tone. 1st: high and flat. 2nd: rising, like a question. 3rd: low, dipping. 4th: falling sharply, like a command. Some syllables are light and short, with no mark.',
   ex: [['妈', 'mā', 'mother · 1st tone'], ['麻', 'má', 'hemp · 2nd tone'], ['马', 'mǎ', 'horse · 3rd tone'], ['骂', 'mà', 'to scold · 4th tone'], ['吗', 'ma', 'question word · light']], go: ['tones', 'Train your ear with the tone game']},
  {k: 'w', n: 0}, {k: 'w', n: 1},
  {k: 's', t: 'Your first story', d: 'Press Listen, follow along, and tap any word you don\'t know. Getting the gist is enough. When you finish, tap Mark as read.'},
  {k: 'i', t: 'Tones that change', d: 'A few tones shift when words sit together. Pinyin usually shows the original tone, but people say the changed one. The Shadow page in Speak checks this for you.',
   ex: [['你好', 'ní hǎo', 'two 3rd tones: the first becomes 2nd'], ['很好', 'hén hǎo', 'same rule'], ['不是', 'bú shì', '不 becomes 2nd before a 4th tone'], ['不好', 'bù hǎo', '不 stays 4th otherwise'], ['一个', 'yí gè', '一 becomes 2nd before a 4th tone'], ['一天', 'yì tiān', '一 becomes 4th before other tones']]},
  {k: 'w', n: 2}, {k: 'w', n: 3},
  {k: 's', t: 'Read a second story', d: 'Mimi picks the story with the most words you already know. Try it with pinyin set to "Only new words".'},
  {k: 'g', t: 'Shadow a sentence', d: 'Listen to a line, then record yourself saying it. Mimi draws your pitch over the target, so you can see which tones need work.', go: ['speak', 'Open Shadow']},
  {k: 'w', n: 4}, {k: 'w', n: 5},
  {k: 's', t: 'Another story', d: 'Reading lots of easy stories is what makes words stick. Listen first, then read along.'},
  {k: 'g', t: 'Do your reviews', d: 'Saved words come back just before you\'d forget them. Try the Listen and Pinyin games for a change from cards.', go: ['review', 'Open Review']},
  {k: 'w', n: 6}, {k: 'w', n: 7},
  {k: 's', t: 'One more story', d: 'Try Listen mode on a walk too: Home, Listen mode, and stories play hands free.'},
  {k: 'w', n: 8}, {k: 'w', n: 9},
  {k: 'g', t: 'Check your level', d: 'Ten minutes of reading and listening. It shows how many words you know and moves your shelves to the right level.', go: ['test', 'Take the level check']}];
const stepTitle = x => x.k === 'w' ? `Words ${x.n * 15 + 1} to ${x.n * 15 + 15}` : x.t;
let FW = null;
// the 150 most useful HSK 1 words: the ones that appear in the most stories
const firstWords = () => FW || (FW = hskWords().then(H => { const ix = wordIndex(); return H[1].filter(w => ix.get(w)).sort((a, b) => ix.get(b).n - ix.get(a).n).slice(0, 150); }));
const markStep = i => { st.start = st.start || {}; if (!st.start[i]) { st.start[i] = Date.now(); save(); } };
const stepsDone = () => START.filter((_, i) => (st.start || {})[i]).length;
const startCard = () => { const n = stepsDone();
  if (st.startOff || n >= START.length || (Object.keys(st.done).length >= 10 && !n)) return '';
  const i = START.findIndex((_, k) => !(st.start || {})[k]);
  return `<section class="startc"><div class="k">${n ? `First steps · ${n} of ${START.length} done` : 'New to Chinese?'}</div><h2>${n ? esc(stepTitle(START[i])) : 'First steps'}</h2>
   <p>${n ? 'Your next step. One or two a day takes about two weeks.' : 'Pinyin, the four tones and your first 150 words, in short steps. About two weeks at one or two a day.'}</p>
   <div class="row2"><button class="btn red" data-go="start-${i}">${n ? 'Continue' : 'Start here'}</button><button class="btn ghost2" ${n ? 'data-go="start"' : 'id="startx"'}>${n ? 'All steps' : 'Skip'}</button></div></section>`; };
function startList() {
  studying = false; const n = stepsDone();
  app.innerHTML = `<div class="bar"><button class="icon" data-go="home" aria-label="Back">${ico.back}</button><h2>First steps</h2></div>
   <div class="tones stl"><p class="sub">${n} of ${START.length} done. Do them in order, one or two a day. Nothing is locked.</p>
   <ol class="steps">${START.map((x, i) => `<li><button class="${(st.start || {})[i] ? 'ok' : ''}" data-go="start-${i}"><i aria-hidden="true">${(st.start || {})[i] ? '✓' : i + 1}</i><b>${esc(stepTitle(x))}</b><small>${{i: 'Read and listen', w: '15 words', s: 'Story', g: 'Practice'}[x.k]}</small></button></li>`).join('')}</ol>
   ${n ? '' : '<button class="wlink" id="startx">I know some Chinese already, hide this</button>'}</div>`;
}
async function startStep(i) {
  const x = START[i]; if (!x) return go('start'); studying = true;
  const done = (st.start || {})[i], nextL = i + 1 < START.length ? 'Next step' : 'Finish';
  const exRow = e => `<button class="exw" data-sdrill="${esc(e[0])}"><span class="hz">${esc(e[0])}</span><span class="py">${e[1].split(' ').map(p => `<span class="c${tone(p)}">${esc(p)}</span>`).join(' ')}</span><small>${esc(e[2])}</small></button>`;
  let body = '';
  if (x.k === 'w') {
    const F = await firstWords().catch(() => []), ix = wordIndex(), L = F.slice(x.n * 15, x.n * 15 + 15);
    if (location.hash !== '#start-' + i) return;
    body = `<p class="sub">Tap each word to hear it and say it out loud. Then add them to Review, and they'll come back in example sentences from the stories.</p>
     <div class="exl">${L.map(w => { const e = ix.get(w); return exRow([w, e.tok[1].join(' '), e.tok[2]]).replace('data-sdrill', 'data-sayw'); }).join('')}</div>
     <button class="btn red" data-stwords="${i}">${done ? 'Added ✓ · add any missing' : 'Add these 15 to Review'}</button>
     ${done ? `<div class="row2"><button class="btn ghost2" data-go="review">Practise them now</button><button class="btn ghost2" data-go="${i + 1 < START.length ? 'start-' + (i + 1) : 'start'}">${nextL}</button></div>` : ''}`;
  } else if (x.k === 's') {
    const nx = smartNext().s;
    body = `<p class="sub">${esc(x.d)}</p><section class="next" style="padding:0"><div class="k">Level ${nx.lv || 1}</div><h2>${esc(nx.title)}</h2><span class="en">${esc(nx.en)}</span></section>
     <button class="btn red" data-stdone="${i}" data-then="story-${nx.id}">${ico.play}Read it</button>`;
  } else {
    body = `<p class="sub">${esc(x.d)}</p>${x.ex ? `<div class="exl">${x.ex.map(exRow).join('')}</div>` : ''}
     ${x.go ? `<button class="btn ${x.k === 'g' ? 'red' : 'ghost2'}" data-stdone="${i}" data-then="${x.go[0]}">${esc(x.go[1])}</button>` : ''}
     ${x.k === 'i' ? `<button class="btn red" data-stdone="${i}">${done ? nextL : 'Got it'}</button>` : ''}`;
  }
  app.innerHTML = `<div class="bar"><button class="icon" data-go="start" aria-label="All steps">${ico.back}</button><h2>Step ${i + 1} of ${START.length}</h2></div>
   <div class="tones stp"><h1>${esc(stepTitle(x))}</h1>${body}</div>`;
}

/* ---------- report a mistake (goes to Firestore "reports"; queued on the phone if offline) ---------- */
let rp0 = null;
function repOpen(c) {
  const s = c.sid ? byId(c.sid) : null; rp0 = {...c, kind: c.w ? 'Pinyin or tone' : ''};
  const kinds = ['Pinyin or tone', 'English meaning', 'Chinese sounds unnatural', 'Audio sounds wrong', 'Something else'];
  let el = $('#rep'); if (!el) { el = document.createElement('div'); el.id = 'rep'; el.className = 'rep'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Report a mistake'); document.body.append(el); }
  el.innerHTML = `<div class="in"><h2>Report a mistake</h2><p class="k">Thanks! Every report gets checked and fixed for everyone.</p>
   ${s ? `<label class="k" for="rsi">Which line?</label><select id="rsi">${s.s.map((x, i) => `<option value="${i}" ${i === c.si ? 'selected' : ''}>${i + 1}. ${esc(sentText(x).slice(0, 28))}${sentText(x).length > 28 ? '…' : ''}</option>`).join('')}</select>` : ''}
   ${c.w ? `<p class="k">Word: <b>${esc(c.w)}</b></p>` : ''}
   <div class="pills" role="group" aria-label="What's wrong" style="padding:6px 0">${kinds.map(k => `<button class="pill ${rp0.kind === k ? 'on' : ''}" data-rk="${k}" aria-pressed="${rp0.kind === k}">${k}</button>`).join('')}</div>
   <textarea id="rnote" maxlength="500" rows="3" placeholder="What should it be? (optional)"></textarea>
   <div class="row2"><button class="btn ghost2" id="repx">Cancel</button><button class="btn red" id="repgo">Send</button></div></div>`;
  el.classList.add('up');
}
const repClose = () => $('#rep')?.classList.remove('up');
async function repPost(r) { await fbInit(); if (!fb) throw new Error('off'); await fb.db.collection('reports').add(r); }
async function repSend() {
  if (!rp0.kind) return toast('Pick what\'s wrong first.');
  const si = $('#rsi') ? +$('#rsi').value : (rp0.si ?? -1), s = rp0.sid ? byId(rp0.sid) : null;
  const r = {sid: rp0.sid || 0, si, w: (rp0.w || '').slice(0, 40), kind: rp0.kind, note: $('#rnote').value.trim().slice(0, 500), text: s && s.s[si] ? sentText(s.s[si]).slice(0, 300) : '', at: Date.now()};
  repClose();
  try { await repPost(r); toast('Sent. Thank you!'); }
  catch (e) { st.rq = [...(st.rq || []), r].slice(-50); save(); toast('Saved. It will be sent next time you\'re online.'); }
}
// send reports that were saved while offline
setTimeout(async () => { if (!(st.rq || []).length || !navigator.onLine || !window.FB_CONFIG) return; const q = st.rq.slice(); for (const r of q) { try { await repPost(r); st.rq = st.rq.filter(x => x !== r); save(); } catch (e) { return; } } }, 8000);

/* ---------- dictionary: look words up in English, pinyin or Chinese (dict.json) ---------- */
let DICT0 = null, dq = '';
function dictView() {
  studying = false;
  app.innerHTML = `<div class="bar"><button class="icon" data-go="home" aria-label="Back">${ico.back}</button><h2>Dictionary</h2></div>
   <div class="tones dct"><input id="dq" class="pname" type="search" placeholder="English, pinyin or 中文" value="${esc(dq)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search the dictionary">
   <div id="dres"></div></div>`;
  dict().then(D => { DICT0 = D; dictList(); }).catch(() => { $('#dres').innerHTML = '<p class="k">The dictionary couldn\'t load. Check your connection.</p>'; });
  setTimeout(() => $('#dq')?.focus(), 50);
}
function dictSearch(q) {
  const D = DICT0, out = []; q = q.trim(); if (!q || !D) return out;
  const lvl = e => e[2] || 9, by = (a, b) => a[0] - b[0] || lvl(a[2]) - lvl(b[2]) || a[1].length - b[1].length;
  if (/[一-鿿]/.test(q)) { for (const w in D) if (w.includes(q)) out.push([w === q ? 0 : w.startsWith(q) ? 1 : 2, w, D[w]]); return out.sort(by).slice(0, 40); }
  const ql = q.toLowerCase(), qp = noTone(q).replace(/[\s']/g, '').replace(/[1-5]/g, ''), re = new RegExp(`(^|[^a-z])${ql.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'i');
  for (const w in D) { const e = D[w], p = noTone(e[0]).replace(/\s/g, '');
    if (qp.length > 1 && p === qp) out.push([0, w, e]);
    else if (re.test(e[1])) out.push([e[1].toLowerCase().replace(/^to /, '') === ql.replace(/^to /, '') ? 1 : 2, w, e]);
    else if (qp.length > 2 && p.startsWith(qp)) out.push([3, w, e]); }
  // rare single characters (old or variant forms) only when nothing better matches
  const main = out.filter(([, w, e]) => w.length > 1 || (e[2] || 9) <= 6);
  return (main.length ? main : out).sort(by).slice(0, 40);
}
function dictList() {
  const el = $('#dres'); if (!el) return;
  const R0 = dictSearch(dq);
  el.innerHTML = !dq.trim() ? '<p class="k">Type a word in English (cat, to eat), pinyin (mao, chi fan) or Chinese. Tap a word to hear it.</p>'
    : !R0.length ? '<p class="k">Nothing found. Try a shorter word, or use Translate for whole sentences.</p>'
    : R0.map(([, w, e]) => `<div class="dhit"><button class="exw" data-sayw="${esc(w)}"><span class="hz">${esc(hzOf(w))}</span><span class="py">${e[0].split(' ').map(p => `<span class="c${tone(p)}">${esc(p)}</span>`).join(' ')}</span><small>${esc(e[1])}${e[2] && e[2] <= 6 ? ` · HSK ${e[2]}` : ''}</small></button>
      <button class="pill ${st.cards[w] ? 'on' : ''}" data-dsave="${esc(w)}" aria-pressed="${!!st.cards[w]}">${st.cards[w] ? 'Saved' : 'Save'}</button></div>`).join('');
}

/* ---------- export saved words for Anki (tab-separated, with headers) and Pleco (flashcard text file) ---------- */
function exportWords(kind) {
  const C = Object.values(st.cards); if (!C.length) return toast('Save some words first.');
  const clean = x => String(x || '').replace(/[\t\r\n]+/g, ' ');
  const sent = c => c.sent ? c.sent.map(t => t[0]).join('') : '';
  const txt = kind === 'anki'
    ? '#separator:tab\n#html:false\n#columns:Chinese\tPinyin\tMeaning\tSentence\tTranslation\n' + C.map(c => [c.w, c.p.join(' '), c.g, sent(c), c.en === c.g ? '' : c.en].map(clean).join('\t')).join('\n')
    : '//Mimi\n' + C.map(c => [c.w, c.p.join(''), c.g].map(clean).join('\t')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + txt], {type: 'text/plain;charset=utf-8'}));
  a.download = `mimi-words-${kind}.txt`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(kind === 'anki' ? 'Saved. In Anki: File, Import, pick this file.' : 'Saved. In Pleco: Flashcards, Import/Export, Import Cards.');
}

/* ---------- story covers: a porcelain-blue picture from the story's topic and who is in it ---------- */
const CAST = [['米米', ''], ['大白', '白'], ['小白', '白'], ['小黑', '黑'], ['安安', '安'], ['小月', '月'], ['小星', '星'], ['王老师', '王'], ['汤姆', '汤'], ['安娜', '娜'], ['小东', '东']];
const COVERC = ['#1f45c8', '#13a37c', '#3d5ce0', '#0f2f8f', '#e9b949', '#6b4fd8'];
function cover(s) {
  const tp = topicsOf(s)[0], T = TOPICS.find(x => x[0] === tp), glyph = T ? T[1] : '书', c = COVERC[s.id % COVERC.length], light = c === '#e9b949';
  const text = s.s.map(sentText).join('') + s.title, who = CAST.filter(([n]) => text.includes(n)).slice(0, 4);
  const pid = 'wv' + s.id, fg = light ? '#1b1613' : '#fff';
  return `<figure class="cover" aria-hidden="true"><svg viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice"><defs><pattern id="${pid}" width="40" height="20" patternUnits="userSpaceOnUse">
    <path d="M0 20a20 20 0 0 1 40 0M8 20a12 12 0 0 1 24 0M16 20a4 4 0 0 1 8 0" fill="none" stroke="${fg}" stroke-opacity=".22" stroke-width="1.6"/></pattern></defs>
    <rect width="360" height="120" fill="${c}"/><rect width="360" height="120" fill="url(#${pid})"/>
    <circle cx="300" cy="60" r="54" fill="${fg}" fill-opacity=".12"/><text x="300" y="84" text-anchor="middle" font-family="Ma Shan Zheng,serif" font-size="72" fill="${fg}" fill-opacity=".9">${glyph}</text></svg>
   <div class="cast">${who.map(([n, ch]) => ch ? `<span title="${n}">${ch}</span>` : '<img src="icon-192.png" alt="">').join('')}</div>${T ? `<figcaption style="color:${fg}">${esc(T[2])}</figcaption>` : ''}</figure>`;
}

/* ---------- routing & events ---------- */
function go(v) { location.hash = v; }
function route() {
  stopPlay(); closeWord(); repClose(); studying = false; const h = location.hash.slice(1) || 'home';
  if (h !== 'welcome' && needAuth()) return go('welcome');
  document.body.classList.toggle('onb', h === 'welcome');
  if (h === 'welcome') { if (st.authed || (!needAuth() && !st.guest)) return go('home'); welcome(); return scrollTo(0, 0); }
  document.querySelectorAll('.dock button').forEach(b => b.classList.toggle('on', h.startsWith(b.dataset.go) || (b.dataset.go === 'speak' && (h.startsWith('chat') || h === 'day')) || (b.dataset.go === 'home' && (h.startsWith('story') || h === 'listen' || h.startsWith('own') || h === 'translate' || h.startsWith('talk') || h.startsWith('quiz') || h === 'library' || h === 'dict' || h.startsWith('start')))));
  if (ls) ls.on = false; if (rec) rec.stop(); if (dy?.r) { const r = dy.r; dy.r = null; r.abort?.(); dy.text += dy.live; dy.live = ''; } if (tk) tk.playing = false;
  if (h === 'start') startList(); else if (h.startsWith('start-')) startStep(+h.slice(6)); else if (h.startsWith('story-')) reader(+h.slice(6)); else if (h.startsWith('talk-')) talk(+h.slice(5)); else if (h.startsWith('quiz-')) { const q = +h.slice(5); if (!qz || qz.id !== q || qz.k >= qz.items.length) qz = null; quiz(q); } else if (h === 'own') own(); else if (h === 'translate') translator(); else if (h === 'dict') dictView(); else if (h === 'ownread') reader('own'); else if (h === 'listen') listen(); else if (h === 'library') library(); else if (h.startsWith('words-')) wordBank(+h.slice(6)); else if (h === 'grammar') grammarMap(); else if (h === 'speak') speak(); else if (h === 'chat') chatList(); else if (h.startsWith('chat-')) chatView(+h.slice(5)); else if (h === 'day') dayView(); else if (h === 'me') me(); else if (h === 'test') testView(); else if (h === 'review') review(); else if (h === 'tones') tones(); else home();
  scrollTo(0, 0); badge();
}
let libT = 0;
document.addEventListener('input', e => { if (e.target.id === 'dq') { dq = e.target.value; clearTimeout(libT); libT = setTimeout(dictList, 150); return; } if (e.target.id === 'libq') { lib.q = e.target.value; lib.n = 40; clearTimeout(libT); libT = setTimeout(libList, 200); } });
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.guide) return guide(t.dataset.guide);
  if (t.dataset.rmode) { rmode = t.dataset.rmode; gm = null; return review(); }
  if (t.dataset.opt) { const it = gm.items[gm.i], o = gm.opts[+t.dataset.opt]; return gAnswer(o.w === it.w, `That was ${o.w} (${o.g}).`, +t.dataset.opt); }
  if (t.id === 'ghear') return sayWord(gm.items[gm.i].w);
  if (t.dataset.tile) { gm.picked.push(+t.dataset.tile); if (gm.picked.length === gm.tiles.length) { const ok = gm.picked.map(k => gm.tiles[k].t[0]).join('') === gm.tiles.slice().sort((a, b) => a.i - b.i).map(x => x.t[0]).join(''); return gAnswer(ok, `It goes: ${sentText({t: gm.items[gm.i].sent})}`); } return game(); }
  if (t.id === 'gundo') { gm.picked.pop(); return game(); }
  if (t.id === 'gnext') return gNext();
  if (t.dataset.qz) { const it = qz.items[qz.k]; qz.pick = +t.dataset.qz; if (it.opts[qz.pick].i === it.i) qz.ok++; return quiz(qz.id); }
  if (t.dataset.libl) { lib = {...lib, lv: +t.dataset.libl, rd: 'all', tp: '', q: '', sort: 'order', n: 40}; return go('library'); }
  if (t.dataset.llv) { lib.lv = +t.dataset.llv; lib.n = 40; return library(); }
  if (t.dataset.lrd) { lib.rd = t.dataset.lrd; lib.n = 40; return library(); }
  if (t.dataset.lso) { lib.sort = t.dataset.lso; lib.n = 40; return library(); }
  if (t.dataset.ltp) { lib.tp = lib.tp === t.dataset.ltp ? '' : t.dataset.ltp; lib.n = 40; return library(); }
  if (t.dataset.wbf) { wb.f = t.dataset.wbf; return wordBank(+location.hash.slice(7)); }
  if (t.dataset.wbone) { addFromBank(t.dataset.wbone); save(); badge(); toast('Added to Review'); return wordBank(+location.hash.slice(7)); }
  if (t.dataset.wbadd) { (async () => { const H = await hskWords(), {k} = knownAt(), ix = wordIndex();
    const c = H[t.dataset.wbadd].filter(w => !k.has(w) && ix.get(w) && !st.cards[w]).sort((x, y) => ix.get(y).n - ix.get(x).n).slice(0, 10);
    c.forEach(addFromBank); save(); badge(); toast(`Added ${c.length} words to Review`); wordBank(+t.dataset.wbadd); })(); return; }
  if (t.dataset.sayw) return sayWord(t.dataset.sayw);
  if (t.dataset.gpt) { gopen = gopen === t.dataset.gpt ? null : t.dataset.gpt; return grammarMap(); }
  if (t.dataset.gsay) { const [a, b] = t.dataset.gsay.split('-'); return sayLine(+a, +b); }
  if (t.id === 'lmore') { lib.n += 60; return libList(); }
  if (t.id === 'qnext') { qz.k++; qz.pick = null; return quiz(qz.id); }
  if (t.id === 'qplay') return sayLine(qz.id, qz.items[qz.k].i);
  if (t.id === 'qagain') { qz = null; return quiz(+location.hash.slice(6)); }
  if (t.id === 'wout') { const it = gm.items[gm.i]; gm.wr.show = !(gm.wr.show ?? !((st.wrn || {})[it.w] > 0)); return game(); }
  if (t.id === 'wskip') { const w = gm.wr; if (w.miss < 2) { w.miss = 2; w.bad++; } return game(); }
  if (t.id === 'gnew') { gm = null; return game(); }
  if (t.id === 'trgo') return trRun($('#trin').value, trCur && trCur.q === $('#trin').value.trim());
  if (t.id === 'trall' || t.id === 'trslow') { stopPlay(); return say(trCur.s.map(sentText).join(''), t.id === 'trslow' ? {rate: .6} : {}); }
  if (t.closest('#trmic')) { const SR = SRec(); if (!SR) { $('#trmsg').textContent = 'Speech input isn\'t supported in this browser. Type instead.'; return; }
    const r = new SR(); r.lang = navigator.language || 'en-US'; $('#trmsg').textContent = 'Listening…'; r.onresult = e => { const v = e.results[0][0].transcript; $('#trin').value = v; trRun(v); }; r.onerror = () => { $('#trmsg').textContent = 'Didn\'t catch that. Try again or type.'; }; return r.start(); }
  if (t.dataset.trh) { const o = st.tr[+t.dataset.trh]; return trRun(o.q); }
  if (t.dataset.trdel) { st.tr.splice(+t.dataset.trdel, 1); save(); return translator(); }
  if (t.id === 'oread') { const v = $('#otext').value.trim(); if (!v) return; const o = {title: v.replace(/\s+/g, '').slice(0, 14) + (v.length > 14 ? '…' : ''), text: v}; st.own = [o, ...(st.own || []).filter(x => x.text !== v)].slice(0, 20); save(); return openOwn(o); }
  if (t.dataset.own) return openOwn(st.own[+t.dataset.own]);
  if (t.dataset.odel) { st.own.splice(+t.dataset.odel, 1); save(); return own(); }
  if (t.dataset.role) { rp.role = t.dataset.role; rp.i = 0; rp.res = {}; return talk(rp.id); }
  if (t.id === 'rpre') { hush(); rp.playing = false; rp.role = null; return talk(rp.id); }
  if (t.id === 'rpmic') return rpListen();
  if (t.id === 'rppeek') { rp.peek = true; return talk(rp.id); }
  if (t.id === 'rphear') { const L = byId(rp.id); return sayLine(rp.id, L.s.indexOf(L.s.filter(x => !x.task)[rp.i])); }
  if (t.id === 'rpnext') { if (rp.playing) { hush(); rp.playing = false; } rp.i++; rp.peek = false; return talk(rp.id); }
  if (t.id === 'cvgo' || t.id === 'cvagain') { tk = {id: tk.id, log: [], node: null, said: 0, turns: 0}; return cvEnter('start'); }
  if (t.id === 'cven') { st.cvEn = !st.cvEn; save(); return chatView(tk.id); }
  if (t.id === 'cvmic') return cvListen();
  if (t.id === 'cvpeek') { tk.peek = true; return chatView(tk.id); }
  if (t.dataset.cvo) return cvPick(+t.dataset.cvo, false);
  if (t.id === 'cvrep') { const n = CV.d.find(x => x.id === tk.id).n[tk.node]; return (async () => { for (const x of n.l) await sayC(x); })(); }
  if (t.id === 'cvskip') { hush(); return; }
  if (t.id === 'dyrec') return dyRec();
  if (t.id === 'dyprev' || t.id === 'dynext') { dy = {i: (dy.i + (t.id === 'dynext' ? 1 : CV.day.length - 1)) % CV.day.length, text: '', live: '', typing: dy.typing}; return dayView(); }
  if (t.id === 'dyq') return sayC(CV.day[dy.i].q);
  if (t.id === 'dymodel') { dy.model = true; return dayView(); }
  if (t.id === 'dydone') { dy.text = $('#dytext').value; return dyFinish(); }
  if (t.id === 'dyclear') { dy.text = ''; dy.done = false; return dayView(); }
  if (t.dataset.dym) return sayC(CV.day[dy.i].m[+t.dataset.dym]);
  if (t.id === 'dyall') return (async () => { for (const x of CV.day[dy.i].m) { if (location.hash !== '#day') return; await sayC(x); } })();
  if (t.id === 'gx' || t.id === 'gok') return $('#guide').classList.remove('up');
  if (t.dataset.go) return go(t.dataset.go);
  if (t.dataset.story) return go('story-' + t.dataset.story);
  if (t.dataset.py) { st.py = t.dataset.py; save(); return reader(cur.id); }
  if (t.id === 'entog') { st.en = !st.en; save(); return reader(cur.id); }
  if (t.dataset.prac) { sp = {id: cur.id, i: +t.dataset.prac}; return go('speak'); }
  if (t.dataset.tr) return t.closest('.sent').classList.toggle('open');
  if (t.id === 'tint') { st.tint = !st.tint; save(); return reader(cur.id); }
  if (t.dataset.spd) { st.rate = +t.dataset.spd; save(); return reader(cur.id); }
  if (t.id === 'all') return playing ? stopPlay() : playFrom(0);
  if (t.dataset.say) { stopPlay(); const i = +t.dataset.say; document.querySelector(`.sent[data-i="${i}"]`).classList.add('live'); return sayLine(cur.id, i).then(() => document.querySelector(`.sent[data-i="${i}"]`)?.classList.remove('live')); }
  if (t.classList.contains('w') && t.closest('.story')) return openWord(t);
  if (t.classList.contains('w') && t.closest('.slip')) return sayWord(t.dataset.w);
  if (t.id === 'fin') { st.done[cur.id] ||= Date.now(); save(); t.style.opacity = 1; t.classList.add('hit'); t.querySelector('small').textContent = 'Read'; $('#after').innerHTML = afterRead(); return; }
  if (t.id === 'dx') return closeWord();
  if (t.dataset.ch) { const s = t.querySelector('svg'); if (s) { const c = s.cloneNode(true); s.replaceWith(c); } return; }
  if (t.id === 'dplay') return sayWord(pick.w);
  if (t.id === 'dsave') return saveWord();
  if (t.id === 'show') { $('.note')?.classList.add('hide'); $('#ans').classList.remove('hide'); $('.slip').classList.remove('nopy'); $('#act').classList.add('hide'); $('#gr').classList.remove('hide'); return sayWord(rv.w); }
  if (t.dataset.rate) return grade(+t.dataset.rate);
  if (t.id === 'rplay') { ls.on = !ls.on; if (ls.on) radio(); else { hush(); listen(); } return; }
  if (t.id === 'rpick') return;
  if (t.id === 'offl') { if (!t.disabled) { t.disabled = true; saveOffline(t.dataset.lv, t).finally(() => t.disabled = false); } return; }
  if (t.id === 'rnext' || t.id === 'rprev') { const on = ls.on; ls.on = false; hush(); ls.i = 0; ls.id = t.id === 'rnext' ? ls.id % S.length + 1 : (ls.id + S.length - 2) % S.length + 1; listen(); if (on) { ls.on = true; setTimeout(radio, 300); } return; }
  if (t.classList.contains('w') && t.closest('.radio')) return sayWord(t.dataset.w);
  if (t.id === 'slisten') return sayLine(sp.id, sp.i);
  if (t.id === 'srec') return toggleRec();
  if (t.id === 'tstart') return startTest().catch(() => { app.querySelector('.sub').textContent = 'The word list couldn\'t load. Check your connection.'; });
  if (t.dataset.q) return answerQ(+t.dataset.q);
  if (t.id === 'tplay') return sayWord(lt.items[lt.i].w[0]);
  if (t.dataset.goal) { st.goal = +t.dataset.goal; st.goalSet = true; save(); return me(); }
  if (t.id === 'obnext') { wl.i++; return welcome(); }
  if (t.id === 'obskip') { wl.i = SLIDES.length; return welcome(); }
  if (t.id === 'obnew' || t.id === 'obin') { wl.mode = t.id === 'obnew' ? 'new' : 'in'; return welcome(); }
  if (t.id === 'obback') { wl.mode = ''; return welcome(); }
  if (t.id === 'obswap') { wl.email = $('#obemail').value.trim(); wl.mode = wl.mode === 'new' ? 'in' : 'new'; return welcome(); }
  if (t.id === 'obgoogle') return authDo('google');
  if (t.id === 'obforgot') return authDo('reset');
  if (t.id === 'obskipall' || t.id === 'obguest') { st.guest = true; save(); return go('home'); }
  if (t.dataset.acct) { wl = {i: SLIDES.length, mode: t.dataset.acct}; return go('welcome'); }
  if (t.id === 'nudgex') { st.nudgeAt = Date.now() + 7 * 864e5; save(); return home(); }
  if (t.id === 'startx') { st.startOff = true; save(); toast('First steps hidden. You can open them again from Me.'); return home(); }
  if (t.dataset.stdone) { const i = +t.dataset.stdone; markStep(i); if (t.dataset.then) return go(t.dataset.then); return go(i + 1 < START.length ? 'start-' + (i + 1) : 'start'); }
  if (t.dataset.stwords) { const i = +t.dataset.stwords; firstWords().then(F => { const n = F.slice(START[i].n * 15, START[i].n * 15 + 15).filter(addFromBank).length; markStep(i); save(); badge(); toast(n ? `Added ${n} words to Review` : 'These words are already in Review'); startStep(i); }); return; }
  if (t.dataset.sdrill) return AUD?.t.has(t.dataset.sdrill) ? sayDrill(t.dataset.sdrill, 0, {}) : sayWord(t.dataset.sdrill);
  if (t.dataset.exp) return exportWords(t.dataset.exp);
  if (t.dataset.dsave) { const w = t.dataset.dsave; if (st.cards[w]) { delete st.cards[w]; } else if (!addFromBank(w)) { const e = DICT0[w]; st.cards[w] = {w, p: e[0].split(' '), g: e[1], story: null, si: 0, sent: [[w, e[0].split(' '), e[1]]], en: e[1], card: FSRS.createEmptyCard(new Date()), at: Date.now()}; } save(); badge(); return dictList(); }
  if (t.id === 'aa') { rsOpen = !rsOpen; return reader(cur.id); }
  if (t.dataset.fsz) { st.fsz = +t.dataset.fsz; save(); return reader(cur.id); }
  if (t.dataset.trad) { st.trad = t.dataset.trad === '1'; save(); if (st.trad) return tradLoad().then(() => reader(cur.id)); return reader(cur.id); }
  if (t.dataset.vc) { st.vc = t.dataset.vc; save(); if (st.vc === 'device' && !voices.length) toast('No Chinese voice on this phone yet, so recordings will keep playing.'); return reader(cur.id); }
  if (t.id === 'srep') return repOpen({sid: cur.id, si: pick && pick.story === cur.id ? pick.si : 0});
  if (t.id === 'drep') { closeWord(); return repOpen({sid: pick.story || 0, si: pick.si, w: pick.w}); }
  if (t.dataset.rk) { rp0.kind = t.dataset.rk; document.querySelectorAll('[data-rk]').forEach(b => { b.classList.toggle('on', b === t); b.setAttribute('aria-pressed', b === t); }); return; }
  if (t.id === 'repx') return repClose();
  if (t.id === 'repgo') return repSend();
  if (t.id === 'pout') { delArm = false; return signOut(); }
  if (t.id === 'pdel') return deleteAcct();
  if (t.id === 'psync') { syncMsg = 'Syncing…'; me(); return pull().then(me); }
  if (t.id === 'smine') return sp.url && new Audio(sp.url).play().catch(() => {});
  if (t.id === 'snext' || t.id === 'sprev') { const s = byId(sp.id), d = t.id === 'snext' ? 1 : -1; sp.i += d;
    if (sp.i >= s.s.length) { sp.id = sp.id % S.length + 1; sp.i = 0; } else if (sp.i < 0) { sp.id = (sp.id + S.length - 2) % S.length + 1; sp.i = byId(sp.id).s.length - 1; }
    sp.res = null; sp.err = ''; return speak(); }
  if (t.classList.contains('w') && t.closest('.tones')) return sayWord(t.dataset.w);
  if (t.id === 'hear') return hear();
  if (t.dataset.tone) return answer(+t.dataset.tone);
  if (t.id === 'nxt') return nextItem();
  if (t.id === 'again') { tg = {mode: tg.mode, round: 0, res: []}; return tones(); }
  if (t.dataset.mode) { tg = {mode: t.dataset.mode, round: 0, res: []}; return tones(); }
});
// long-press a sentence for English
let wx = null; app.addEventListener('touchstart', e => { wx = e.target.closest('.welcome') && !e.target.closest('form') ? e.touches[0].clientX : null; }, {passive: true});
app.addEventListener('touchend', e => { if (wx === null) return; const d = e.changedTouches[0].clientX - wx; wx = null;
  if (Math.abs(d) > 50 && !wl.mode) { wl.i = Math.max(0, Math.min(SLIDES.length, wl.i + (d < 0 ? 1 : -1))); welcome(); } });
let lp; app.addEventListener('pointerdown', e => { const s = e.target.closest('.story .sent'); if (!s) return; lp = setTimeout(() => s.classList.toggle('open'), 450); });
['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach(ev => app.addEventListener(ev, () => clearTimeout(lp)));
app.addEventListener('contextmenu', e => { if (e.target.closest('.story .sent')) e.preventDefault(); });
padEvents();
addEventListener('keydown', e => { if (e.key === 'Escape') { closeWord(); $('#guide').classList.remove('up'); } });
document.addEventListener('pointerdown', e => { if ($('#drawer').classList.contains('up') && !e.target.closest('#drawer') && !e.target.closest('.w')) closeWord(); });
app.addEventListener('submit', e => { if (e.target.id === 'obform') { e.preventDefault(); authDo(wl.mode === 'new' ? 'new' : 'in'); } if (e.target.id === 'gform') { e.preventDefault(); checkType($('#gin').value); } });
app.addEventListener('change', e => { if (e.target.id === 'pname') { st.name = e.target.value.trim(); st.nameSet = true; save(); } if (e.target.id === 'sfile' && e.target.files[0]) analyse(e.target.files[0]); if (e.target.id === 'ophoto' && e.target.files[0]) ocr(e.target.files[0]); if (e.target.id === 'rlv') { const v = e.target.value, L = S.filter(y => v === 'u' ? y.kind : !y.kind && String(y.lv || 1) === v), nx = L.find(y => !st.done[y.id]) || L[0]; const on = ls.on; ls.on = false; hush(); ls = {id: nx.id, i: 0, on: false}; listen(); if (on) { ls.on = true; setTimeout(radio, 300); } }
  if (e.target.id === 'rpick') { const on = ls.on; ls.on = false; hush(); ls = {id: +e.target.value, i: 0, on: false}; listen(); if (on) { ls.on = true; setTimeout(radio, 300); } } });
addEventListener('resize', () => { if (location.hash === '#speak') drawChart(); });
addEventListener('hashchange', route); route();
if (window.FB_CONFIG) fbInit().catch(() => {});
}
