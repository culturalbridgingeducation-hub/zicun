// Shared pieces: DOM helper, content, saved memory, theme, Chinese text, voice, sounds and drawings.

export const $ = (sel, root = document) => root.querySelector(sel);

// let screens pass "nothing" (null, false) as a child, as h() already allows
for (const m of ['append', 'prepend', 'replaceChildren']) {
  const orig = Element.prototype[m];
  Element.prototype[m] = function (...kids) { return orig.apply(this, kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false)); };
}

/** h('div.card', {onclick}, child, child) */
export function h(spec, props, ...kids) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && (props instanceof Node || typeof props !== 'object' || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
/** a small stroke icon */
export function icon(name) {
  const P = {
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
    sound: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>',
    back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
    brush: '<path d="M14 4l6 6-8.5 8.5a3 3 0 0 1-2 .9L6 20l.6-3.5a3 3 0 0 1 .9-2z"/><path d="M12 6l6 6"/>',
    lens: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
    trowel: '<path d="M5 19l4.5-4.5"/><path d="M9 11l4 4 7-7-1-4-4-1z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
    play: '<path d="M7 4.5v15l12-7.5z"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    erase: '<path d="M8.5 20H20"/><path d="M4.6 15.4l9.8-9.8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L12 18H7.2z"/><path d="M9 11l5 5"/>',
    museum: '<path d="M3 9l9-5 9 5"/><path d="M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/>',
  };
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = P[name] || '';
  return svg;
}

export const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
export const sample = (list, n) => shuffle(list).slice(0, n);
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- content
export const C = { chars: {}, radicals: {}, order: [], radicalOrder: [], known: new Set(), beats: {}, audio: new Set() };
export const file = (ch) => ch.codePointAt(0).toString(16);

export async function loadContent() {
  const data = await (await fetch('data/content.json')).json();
  C.chars = data.characters;
  C.radicals = data.radicals;
  C.order = data.index.characters;
  C.radicalOrder = data.index.radicals;
  C.known = new Set(data.known);
  C.beats = data.beats;      // character -> number of story beats in its picture (0 = a single first-draft picture)
  try { C.audio = new Set(await (await fetch('data/audio/index.json')).json()); } catch { C.audio = new Set(); }
}
export const familyOf = (radicalId) => C.order.filter((c) => C.chars[c].radicalId === radicalId);

export const DISTRICTS = {
  riverside: ['河边', 'hé biān', 'the riverside'], fields: ['田地', 'tián dì', 'the fields'], workshop: ['工坊', 'gōng fāng', 'the workshop'],
  watchtower: ['望楼', 'wàng lóu', 'the watchtower'], woods: ['树林', 'shù lín', 'the woods'], garden: ['菜园', 'cài yuán', 'the garden'],
  home: ['家', 'jiā', 'home'], pond: ['池塘', 'chí táng', 'the pond'], teahouse: ['茶馆', 'chá guǎn', 'the teahouse'], path: ['小路', 'xiǎo lù', 'the path'],
};
export const districtOf = (radicalId) => DISTRICTS[C.radicals[radicalId].district] || [C.radicals[radicalId].district, '', ''];

// ---------------------------------------------------------------- saved memory
const KEY = 'zicun.v1';
export const FACETS = ['meaning', 'sound', 'writing', 'use'];
export const FACET_ZH = { meaning: '意思', sound: '读音', writing: '写字', use: '用字' };
const INTERVALS = [0, 1, 3, 7, 16, 35];

export const today = (offset = 0) => {
  const d = new Date(Date.now() + offset * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

let db = { profiles: {}, current: null };
try { db = JSON.parse(localStorage.getItem(KEY)) || db; } catch { /* a broken save starts fresh */ }
// older saves: fill in what the new version expects
for (const p of Object.values(db.profiles)) {
  p.support = { pinyin: 'new', english: false, sound: true, newPerSession: 2, mode: 'auto', size: 'normal', speak: true, ...p.support };
  p.explorer = { tool: 'brush', accent: 'seal', ...p.explorer };
  p.seen = p.seen || { opening: !!p.placement };
}

export const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('could not save', e); }
};
export const profiles = () => Object.values(db.profiles);
export const me = () => db.profiles[db.current] || null;
export const choose = (id) => { db.current = id; save(); };

export function newProfile(nickname, explorer = {}) {
  const id = 'p' + Date.now().toString(36);
  db.profiles[id] = {
    id, nickname, createdAt: today(), placement: null,
    explorer: { tool: 'brush', accent: 'seal', ...explorer },
    support: { pinyin: 'new', english: false, sound: true, newPerSession: 2, mode: 'auto', size: 'normal', speak: true },
    memory: {}, met: {}, radicals: {}, drops: 0, days: [], confusions: {}, habits: { pinyinPeeks: 0, englishPeeks: 0, audioReplays: 0 },
    seconds: 0, log: [], seen: { opening: true },
  };
  db.current = id;
  save();
  return db.profiles[id];
}
export function deleteProfile(id) { delete db.profiles[id]; if (db.current === id) db.current = null; save(); }
export const exportData = () => JSON.stringify(db, null, 1);
export function importData(text) {
  const next = JSON.parse(text);
  if (!next || typeof next.profiles !== 'object') throw new Error('not a 字村 backup');
  db = next;
  save();
}

export function log(type, info = {}) {
  const p = me();
  if (!p) return;
  p.log.push({ at: new Date().toISOString(), type, ...info });
  if (p.log.length > 4000) p.log.splice(0, p.log.length - 4000);
  save();
}

export const mem = (char, facet) => me().memory[`${char}:${facet}`] || null;

/** Record one answer: right moves up a box, a miss drops two. */
export function answer(char, facet, correct, { ms = 0, source = 'lesson', box } = {}) {
  const p = me();
  const key = `${char}:${facet}`;
  const m = p.memory[key] || { box: 0, due: today(), seen: 0, correct: 0, lapses: 0, lastMs: 0, source };
  m.seen++;
  if (correct) m.correct++; else if (m.box > 0) m.lapses++;
  m.box = box !== undefined ? box : correct ? Math.min(5, m.box + 1) : Math.max(0, m.box - 2);
  m.due = today(INTERVALS[m.box]);
  m.lastMs = ms;
  m.source = source;
  p.memory[key] = m;
  log('answered', { char, facet, correct, ms, source, picture: C.beats[char] ? 'story' : 'draft' });
}

export const mastered = (char) => FACETS.every((f) => (mem(char, f)?.box || 0) >= 3);
export function dueItems() {
  const p = me(), t = today(), out = [];
  for (const char of Object.keys(p.met)) {
    if (!C.chars[char]) continue;
    for (const facet of FACETS) {
      const m = mem(char, facet);
      if (!m || m.due <= t) out.push({ char, facet, box: m?.box || 0 });
    }
  }
  return out.sort((a, b) => a.box - b.box);
}
export function addDrops(n) { me().drops += n; save(); updateBar(); }
export function playedToday() { const p = me(); if (!p.days.includes(today())) { p.days.push(today()); save(); } }
export function confused(char, picked) {
  const p = me();
  p.confusions[char] = p.confusions[char] || {};
  p.confusions[char][picked] = (p.confusions[char][picked] || 0) + 1;
  save();
}
/** Radicals in the order this child should meet them: unknown ones (from the entry test) first. */
export function districtOrder() {
  const known = new Set(me()?.placement?.radicalsKnown || []);
  return [...C.radicalOrder].sort((a, b) => Number(known.has(a)) - Number(known.has(b)));
}
export const nextNew = (n) => districtOrder().flatMap(familyOf).filter((c) => !me().met[c]).slice(0, n);
export const villageColour = () => Object.keys(me()?.met || {}).length / Math.max(1, C.order.length);
/** The village picture: grey with its characters gone; the colour comes back as characters come home. */
export function villagePicture(amount = villageColour()) {
  const colour = h('img.colour', { src: 'img/village.png', alt: '', style: `opacity:${Math.min(1, amount > 0 ? 0.3 + amount * 0.7 : 0)}` });
  const el = [h('img', { src: 'img/village-blown.png', alt: '字村 Character Village' }), colour];
  el.set = (a) => { colour.style.opacity = String(Math.min(1, a > 0 ? 0.3 + a * 0.7 : 0)); };
  return el;
}

// ---------------------------------------------------------------- theme
export const ACCENTS = {
  seal: { zh: '印泥红', en: 'seal red', day: '#b8372b', night: '#ef8f7a' },
  jade: { zh: '玉绿', en: 'jade', day: '#3f7556', night: '#9fd3a8' },
  plum: { zh: '紫', en: 'plum', day: '#75598c', night: '#c9b2e0' },
  sky: { zh: '天蓝', en: 'sky blue', day: '#3d6fa6', night: '#a9c4f2' },
  gold: { zh: '金', en: 'lantern gold', day: '#9a6a12', night: '#f2b84b' },
};
export const modeNow = () => {
  const m = me()?.support.mode || 'auto';
  if (m !== 'auto') return m;
  const hr = new Date().getHours();
  return hr >= 7 && hr < 19 ? 'day' : 'night';
};
export function applyTheme() {
  const p = me();
  const s = p?.support || { pinyin: 'new', english: false, mode: 'auto', size: 'normal' };
  const mode = modeNow();
  const b = document.body;
  b.dataset.mode = mode;
  b.dataset.pinyin = s.pinyin;
  b.dataset.en = s.english ? '1' : '0';
  b.dataset.size = s.size;
  const a = ACCENTS[p?.explorer?.accent] || ACCENTS.seal;
  b.style.setProperty('--accent', a[mode]);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', mode === 'night' ? '#171d36' : '#f4ecdc');
}

// the top bar is redrawn by each screen through setBar()
let barState = { title: '字村', sub: '', mid: null, home: true };
export function setBar(opts) { barState = { title: '字村', sub: '', mid: null, home: true, ...opts }; updateBar(); }
export function updateBar() {
  const bar = $('#bar');
  if (!bar) return;
  const p = me();
  bar.hidden = !p || barState.hidden;
  if (bar.hidden) return;
  bar.replaceChildren(
    barState.home ? h('button.icon-btn', { 'aria-label': '回村子 Back to the village', onclick: () => window.dispatchEvent(new Event('zc-home')) }, icon('map')) : null,
    h('div.bar-title', h('b', barState.title), barState.sub ? h('small', barState.sub) : null),
    h('div.bar-mid', barState.mid),
    h('span.ink-count', { title: '墨滴 ink drops' }, h('img', { src: 'img/xiaomo.png', alt: '' }), String(p.drops)),
    h('button.switch', {
      'aria-label': modeNow() === 'night' ? '夜晚 Night. Switch to day' : '白天 Day. Switch to night',
      onclick: () => { p.support.mode = modeNow() === 'night' ? 'day' : 'night'; save(); applyTheme(); updateBar(); sfx('tap'); },
    }, h('span.sun', icon('sun')), h('span.moon', icon('moon')), h('span.knob', modeNow() === 'night' ? '夜' : '昼')),
    h('button.icon-btn', { 'aria-label': '设置 Settings', onclick: () => window.dispatchEvent(new Event('zc-settings')) }, icon('gear')),
  );
}

// ---------------------------------------------------------------- voice
// Recorded audio (data/audio/<hash>.m4a, made by tools/build_audio.mjs) when there is a recording; else the device's voice.
const SPOKEN = { '氵': '三点水', '扌': '提手旁', '忄': '竖心旁', '艹': '草字头', '⻊': '足字旁', '𢀖': '', '黾': '黾', '▢': '' };
export const NO_PINYIN = new Set(['氵', '扌', '忄', '艹', '⻊', '𢀖']);
export const speakable = (text) => [...text].map((c) => (c in SPOKEN ? SPOKEN[c] : c)).join('').trim();
/** FNV-1a, the same in tools/build_audio.mjs */
export function hashText(s) {
  let x = 0x811c9dc5;
  for (const ch of s) { x ^= ch.codePointAt(0); x = Math.imul(x, 0x01000193) >>> 0; }
  return x.toString(36);
}
let voice = null;
let ac = null;
const pickVoice = () => {
  const list = window.speechSynthesis?.getVoices() || [];
  const zh = list.filter((v) => /zh[-_]CN/i.test(v.lang));
  voice = zh.find((v) => /premium|enhanced/i.test(v.name)) || zh.find((v) => /tingting|lilian|yu-shu/i.test(v.name)) || zh.find((v) => v.localService) || zh[0] || list.find((v) => /^zh/i.test(v.lang)) || null;
};
if (window.speechSynthesis) { pickVoice(); window.speechSynthesis.onvoiceschanged = pickVoice; }
export const hasVoice = () => { pickVoice(); return Boolean(voice) || C.audio.size > 0; };
// One audio element for every recording: iPad Safari lets a page play sound only on an element that has already
// played once during a tap, so the first tap anywhere unlocks it.
const voiceEl = new Audio();
voiceEl.preload = 'auto';
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
const unlock = () => {
  if (!voiceEl.src) { voiceEl.src = SILENT; voiceEl.play().catch(() => {}); }
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { /* no sound is fine */ }
};
document.addEventListener('pointerdown', unlock, { once: true, capture: true });
let speaking = null;
/** The page's one AudioContext (iPad Safari allows only a few). */
export const audioCtx = () => { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); return ac; };
export function hush() {
  window.speechSynthesis?.cancel();
  voiceEl.pause();
  if (speaking) { speaking(); speaking = null; }
}
export function say(text) {
  const clean = speakable(text);
  if (me()?.support.sound === false || !clean) return Promise.resolve();
  hush();
  const id = hashText(clean);
  if (C.audio.has(id)) {
    return new Promise((resolve) => {
      speaking = resolve;
      const done = () => { clearTimeout(cap); if (speaking === resolve) speaking = null; resolve(); };
      // a device that cannot play the file, or never reports the end, must not hold the story up
      const cap = setTimeout(done, 4000 + clean.length * 450);
      voiceEl.onended = voiceEl.onerror = done;
      voiceEl.src = `data/audio/${id}.m4a`;
      voiceEl.play().catch(done);
    });
  }
  if (!window.speechSynthesis) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'zh-CN';
    if (voice) u.voice = voice;
    u.rate = 0.8;
    u.onend = u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
    setTimeout(resolve, 1500 + clean.length * 420);      // some browsers never report the end
  });
}
export const textOf = (line) => line.tokens.map((t) => t.t).join('');

// ---------------------------------------------------------------- little sounds, made on the spot (no files)
export function sfx(kind) {
  if (me()?.support.sound === false) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const notes = { right: [[660, 0], [880, 0.09]], wrong: [[260, 0], [220, 0.12]], tap: [[520, 0]], reward: [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.32]], dig: [[180, 0]] }[kind] || [];
    for (const [f, t] of notes) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = kind === 'dig' ? 'triangle' : 'sine';
      o.frequency.value = f;
      const at = ac.currentTime + t;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(kind === 'dig' ? 0.05 : 0.12, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
      o.connect(g).connect(ac.destination);
      o.start(at);
      o.stop(at + 0.25);
    }
  } catch { /* no sound is fine */ }
}

// ---------------------------------------------------------------- Chinese text with switchable pinyin and English
const CJK = /[㐀-鿿\u{20000}-\u{2ffff}]/u;
const isKnown = (word) => [...word].filter((c) => CJK.test(c)).every((c) => (C.chars[c] ? (me() ? mastered(c) : false) : C.known.has(c)));
let popTimer = 0;
export function popup(text) {
  const el = $('#pop');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(popTimer);
  popTimer = setTimeout(() => { el.hidden = true; }, 2400);
}

function token(t, { tap = true } = {}) {
  if (!CJK.test(t.t)) return document.createTextNode(t.t);
  const py = t.p && !NO_PINYIN.has(t.t) ? t.p : '';
  const el = h('ruby.tok', t.t, h('rt', py));
  if (isKnown(t.t)) el.classList.add('known');
  if (t.g) el.classList.add('gloss');
  if (tap) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      say(t.t);
      popup([t.t, py, t.g].filter(Boolean).join('  ·  '));
    });
  }
  return el;
}

/** A sentence from the content files: pinyin over each word, English below. */
export function line(l, { size = '', tap = true } = {}) {
  return h('div', h(`div.zh${size ? '.' + size : ''}`, l.tokens.map((t) => token(t, { tap }))), l.en ? h('div.en', l.en) : null);
}

/** Words of the app itself: ui('开始|kāi_shǐ 学习|xué_xí', 'Start learning') */
export function ui(zh, en, { size = 'small' } = {}) {
  const tokens = [];
  for (const w of zh.split(' ')) {
    if (tokens.length && /^[a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]+$/i.test(w)) { tokens.at(-1).p += ` ${w}`; continue; }
    const [t, ...p] = w.split('|');
    tokens.push({ t, p: p.join(' ').replace(/_/g, ' ') });
  }
  return line({ tokens, en }, { size, tap: false });
}

/** 小墨 (or another speaker) saying a line, with a replay button. */
export function guide(l, { who = '', mood = 'glad', face = 'img/xiaomo.png', size = '' } = {}) {
  const img = h('img', { src: mood === 'sad' ? 'img/xiaomo-sad.png' : face, alt: who || '小墨' });
  const box = h('div.guide', img, h('div.bubble', who ? h('div.who', who) : null, l.tokens ? line(l, { size }) : l));
  box.react = (ok) => { img.classList.remove('hop', 'shake'); void img.offsetWidth; img.classList.add(ok ? 'hop' : 'shake'); };
  return box;
}

// ---------------------------------------------------------------- drawings
export const COLORS = { ink: '#2b2a28', meaning: '#2a7f7b', sound: '#d9822b', both: '#d9822b', meaning2: '#3b6ea5' };
const cache = new Map();
const load = (url, as = 'json') => {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r[as](); }).catch((e) => { cache.delete(url); throw e; }));
  return cache.get(url);
};
export const strokes = (ch) => load(`data/strokes/${file(ch)}.json`);
export const originDef = (id) => load(`data/origins/${id}.json`);

export const partColor = (char) => {
  const other = C.chars[char]?.parts[1] || { role: 'sound' };
  return other.role === 'meaning' ? COLORS.meaning2 : COLORS[other.role] || COLORS.sound;
};

/** The character drawn from stroke data. colored: meaning part teal, the other part orange. pick: only some strokes. */
export function glyph(ch, { colored = false, pick } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1024 1024');
  svg.setAttribute('class', 'glyph');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', ch);
  strokes(ch).then((d) => {
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('transform', 'translate(0,900) scale(1,-1)');
    const rad = new Set(d.radStrokes || []);
    d.strokes.forEach((path, i) => {
      if (pick && !pick(rad.has(i))) return;
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', path);
      p.setAttribute('fill', colored ? (rad.has(i) ? COLORS.meaning : partColor(ch)) : COLORS.ink);
      g.appendChild(p);
    });
    svg.appendChild(g);
  }).catch(() => { svg.innerHTML = `<text x="512" y="800" font-size="900" text-anchor="middle">${ch}</text>`; });
  return svg;
}
export const gbox = (ch, opts = {}) => h(`div.gbox${opts.size ? '.' + opts.size : ''}`, glyph(ch, opts));

/**
 * A story picture, isolated in a shadow root so its styles cannot touch the app.
 * el.beat(n) shows the picture for sentence n; el.beats is how many there are (0 = one still picture).
 * quiz: true hides the character card (and any words) so the picture does not give the answer away.
 */
export function scene(char, { quiz = false, beat, cls = 'scene' } = {}) {
  const host = h('div', { class: cls, role: 'img', 'aria-label': C.chars[char]?.meaningEn || char });
  const root = host.attachShadow({ mode: 'open' });
  const B = C.beats[char] || 0;
  let want = beat !== undefined ? beat : quiz ? Math.max(0, B - 1) : B;
  host.beats = B;
  host.beat = (n) => { want = n; root.querySelector('svg')?.setAttribute('data-beat', String(n)); };
  load(`data/scenes/${file(char)}.svg`, 'text').then((text) => {
    const markup = B ? text.replace(/data-beat="\d+"/, `data-beat="${want}"`) : text;
    root.innerHTML = `<style>svg{display:block;width:100%;height:100%}${quiz ? (B ? '.zc-glyph{display:none}' : 'text{display:none}') : ''}</style>${markup}`;
  }).catch(() => {
    root.innerHTML = '<style>:host{display:grid!important;place-items:center}div{width:50%;aspect-ratio:1}</style>';
    root.appendChild(h('div', glyph(char, { colored: !quiz })));
  });
  return host;
}

/** The first colour picture of a radical's origin. */
export function radicalPicture(id) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 300 300');
  svg.style.cssText = 'display:block;width:100%;height:100%';
  const host = h('div', { style: 'width:100%;height:100%' });
  host.attachShadow({ mode: 'open' }).appendChild(svg);
  originDef(id).then((def) => { svg.innerHTML = `<g class="zco-pic">${def.picture}</g>`; }).catch(() => {});
  return host;
}
