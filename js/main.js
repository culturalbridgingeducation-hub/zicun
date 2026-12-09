// Screens and navigation: who is playing, the village, a district, the museum, settings and the grown-ups' area.
import { h, C, $, ui, icon, line, textOf, gbox, scene, radicalPicture, file, hush, say, sfx, popup, hasVoice, loadContent, profiles, me, choose, save, log,
  exportData, importData, deleteProfile, mastered, mem, dueItems, familyOf, districtOf, districtOrder, nextNew, villageColour, villagePicture, setBar, applyTheme, updateBar,
  guide, FACETS, FACET_ZH, ACCENTS } from './core.js';
import { lesson, review, decodeRadical } from './lesson.js';
import { exam } from './exam.js';
import { opening } from './story.js';
import { sayIt, canSpeak } from './speech.js';
import { frame } from './activities.js';
import { tonesOf } from './pitch.js';

const app = () => $('#app');
const button = (label, onclick, cls = '') => h(`button.btn${cls}`, { onclick: () => { sfx('tap'); onclick(); } }, label);
function screen(...nodes) {
  hush();
  app().replaceChildren(h('div.enter', ...nodes.flat().filter(Boolean)));
  window.scrollTo(0, 0);
}
window.addEventListener('zc-home', () => (me() ? village() : welcome()));
window.addEventListener('zc-settings', () => settings());

// ---------------------------------------------------------------- who is playing
function welcome() {
  setBar({ hidden: true });
  applyTheme();
  const list = profiles();
  if (!list.length) return firstArrival();
  screen(
    h('div.village-hero', h('img', { src: 'img/village.png', alt: '字村 Character Village' })),
    h('h1.center', { style: 'font-size:3rem;margin-top:1rem' }, '字村'),
    h('div.card.center', h('div', { style: 'font-family:var(--kai);font-size:1.4rem;margin-bottom:.8rem' }, '谁来挖字？ ', h('small.muted', 'Who is digging today?')),
      h('div.row', list.map((p) => button(p.nickname, () => { choose(p.id); start(); }, '.ghost.big')),
        button(ui('新|xīn 队员|duì_yuán', 'New explorer'), () => firstArrival(), '.ghost'))));
}

async function firstArrival() {
  await opening({ story: true });
  village();
}

async function start() {
  applyTheme();
  if (!me().placement) { await exam(); }
  village();
}

// ---------------------------------------------------------------- the village
async function session() {
  if (dueItems().length) await review();
  const fresh = nextNew(me().support.newPerSession);
  for (const c of fresh) await lesson(c);
  village(fresh.length ? null : '今天的牌子都检查好了！');
}

function village(message) {
  applyTheme();
  const p = me();
  setBar({ title: '字村', sub: `${p.nickname} · Character Village`, home: false });
  const due = dueItems().length;
  const next = nextNew(1)[0];
  const met = Object.keys(p.met).length;
  const say1 = message
    ? { zh: message, en: '' }
    : due ? { zh: `村里有 ${Math.min(8, due)} 块牌子要检查，然后我们去挖新字！`, en: `First check ${Math.min(8, due)} signs, then we dig for new characters!` }
      : next ? { zh: `下一个字埋在${districtOf(C.chars[next].radicalId)[0]}。我们去挖吧！`, en: `The next character is buried at ${districtOf(C.chars[next].radicalId)[2]}. Let's dig!` }
        : { zh: '三十个字都回家了！', en: 'All thirty characters are home!' };
  const bubble = guide(h('div', h('div.zh.small', say1.zh), say1.en ? h('div.en', say1.en) : null));
  screen(
    h('div.village-hero', villagePicture(),
      h('div.over', bubble, button(h('span', '开始挖 ', h('small', due ? 'Check, then dig' : 'Start digging')), session, '.big'))),
    h('div.stats', h('span', '回家的字 ', h('b', `${met} / ${C.order.length}`)), h('span', '印章 ', h('b', String(Object.keys(p.met).filter(mastered).length))),
      h('span', '来村子的天数 ', h('b', String(p.days.length))), h('span', '墨滴 ', h('b', String(p.drops)))),
    h('div.village', districtOrder().map((id) => {
      const [zh] = districtOf(id);
      const fam = familyOf(id);
      return h(`button.district${p.radicals[id] ? '' : '.sketch'}${next && C.chars[next].radicalId === id ? '.next' : ''}`, { onclick: () => { sfx('tap'); district(id); } },
        h('div.pic', radicalPicture(id)),
        h('b', `${zh} ${C.radicals[id].form}`),
        h('div.signs', fam.map((c) => h(`span${mastered(c) ? '.seal' : p.met[c] ? '.met' : ''}`, p.met[c] ? c : '?'))));
    })),
    h('div.row', { style: 'margin-top:1.4rem' },
      button(h('span', icon('museum'), ' 博物馆 ', h('small', 'Museum')), museum, '.ghost'),
      button(h('span', '大人区 ', h('small', 'Grown-ups')), gate, '.ghost')));
}
window.addEventListener('zc-village', () => village());

function district(id) {
  const [zh, , en] = districtOf(id);
  setBar({ title: zh, sub: `${en} · ${C.radicals[id].form}` });
  const p = me();
  screen(
    h('div.dig', { style: 'min-height:0' },
      h('section.stage', h('div.pic', { style: 'min-height:16rem' }, h('div', { style: 'width:min(100%,24rem);aspect-ratio:1' }, radicalPicture(id))),
        button(ui('看|kàn 它|tā 的|de 来历|lái_lì', 'Watch where it comes from'), async () => { await decodeRadical(id, { inLesson: false }); district(id); }, '.ghost')),
      h('section.talk', h('h2', `${zh}发掘点`),
        h('div.shelf', familyOf(id).map((c) => h('button.exhibit', { onclick: async () => { sfx('tap'); await lesson(c); district(id); } },
          gbox(c, { colored: Boolean(p.met[c]) }), h('div', p.met[c] ? '再挖一次 dig again' : '挖这个字 dig this one')))))));
}

// ---------------------------------------------------------------- the museum: every character that has come home
function museum() {
  setBar({ title: '博物馆', sub: 'museum' });
  const met = C.order.filter((c) => me().met[c]);
  screen(
    h('h2', '我的博物馆 ', h('small.muted', 'My museum')),
    met.length ? h('div.shelf', met.map((c) => h('button.exhibit', { onclick: () => { sfx('tap'); exhibit(c); } },
      h('img', { src: `data/scenes/${file(c)}.svg`, alt: C.chars[c].meaningEn, loading: 'lazy' }),
      h('b', `${c} `, h('small.muted', C.chars[c].pinyin)))))
      : h('div.card.center', '博物馆还是空的。去挖第一个字吧！', h('div.en', { style: 'display:block' }, 'The museum is empty. Go and dig up your first character!')));
}

function exhibit(c) {
  const data = C.chars[c];
  setBar({ title: '博物馆', sub: `${c} ${data.pinyin}` });
  const picture = scene(c);
  let n = picture.beats;
  screen(h('div.dig', { style: 'min-height:0' },
    h('section.stage', h('div.pic', picture),
      picture.beats ? h('div.row', h('button.btn.ghost.round', { 'aria-label': 'Back', onclick: () => { n = Math.max(0, n - 1); picture.beat(n); } }, icon('back')),
        h('button.btn.ghost.round', { 'aria-label': 'Next', onclick: () => { n = Math.min(picture.beats, n + 1); picture.beat(n); } }, icon('next'))) : null),
    h('section.talk',
      h('div.row', { style: 'justify-content:flex-start;gap:1rem' }, gbox(c, { colored: true }), h('div', h('div', { style: 'font-size:1.8rem' }, data.pinyin), h('div.en', data.meaningEn))),
      data.story.lines.map((l, i) => h('div.row', { style: 'flex-wrap:nowrap;justify-content:flex-start;align-items:flex-end' },
        h('button.btn.ghost.round', { 'aria-label': '听 Listen', onclick: () => { say(textOf(l)); picture.beat(Math.min(i + 1, picture.beats)); } }, icon('sound')), line(l, { size: 'small' }))),
      h('div.actions', canSpeak() ? button(h('span', icon('mic'), ui('说|shuō 一|yi 说|shuō', 'Say it')), async () => {
        setBar({ title: '博物馆', sub: `${c} ${data.pinyin} · 说一说 say it` });
        await sayIt(frame(), c, { maxTries: 5 });
        exhibit(c);
      }) : null, button(ui('回|huí 博物馆|bó_wù_guǎn', 'Back to the museum'), museum, '.ghost')))));
}

// ---------------------------------------------------------------- settings
function settings() {
  const p = me();
  if (!p) return;
  const seg = (label, key, options) => h('div.field', h('span.label', label),
    h('div.seg', options.map(([v, text]) => h(`button${p.support[key] === v ? '.on' : ''}`, { onclick: () => { p.support[key] = v; save(); applyTheme(); updateBar(); sfx('tap'); settings(); } }, text))));
  const back = h('div.sheet-back', { onclick: (e) => { if (e.target === back) back.remove(); } },
    h('div.sheet', { role: 'dialog', 'aria-label': '设置 Settings' },
      h('h2', '设置 ', h('small.muted', 'Settings')),
      seg('拼音 Pinyin', 'pinyin', [['all', '全部 all'], ['new', '只标生字 new words'], ['off', '关 off']]),
      seg('English', 'english', [[true, '开 on'], [false, '关 off']]),
      seg('声音 Sound', 'sound', [[true, '开 on'], [false, '关 off']]),
      seg('白天 / 夜晚 Day / night', 'mode', [['auto', '自动 auto'], ['day', '白天 day'], ['night', '夜晚 night']]),
      seg('说话练习 Speaking practice', 'speak', [[true, '开 on'], [false, '关 off']]),
      seg('字的大小 Text size', 'size', [['normal', '标准 normal'], ['big', '大 big']]),
      h('div.field', h('span.label', '笔记本的颜色 Notebook colour'), h('div.swatches', Object.entries(ACCENTS).map(([k, a]) => h(`button.swatch${p.explorer.accent === k ? '.on' : ''}`, {
        'aria-label': a.en, style: `background:${a[document.body.dataset.mode]}`, onclick: () => { p.explorer.accent = k; save(); applyTheme(); settings(); },
      })))),
      button('好了 Done', () => back.remove())));
  $('.sheet-back')?.remove();
  document.body.appendChild(back);
}

// ---------------------------------------------------------------- grown-ups
function gate() {
  const a = 12 + Math.floor(Math.random() * 20), b = 13 + Math.floor(Math.random() * 20);
  const input = h('input', { type: 'number', inputmode: 'numeric', 'aria-label': 'answer' });
  setBar({ title: '大人区', sub: 'grown-ups' });
  screen(h('div.card.center', { style: 'max-width:28rem;margin:2rem auto' }, h('h2', '大人区 · Grown-ups'), h('p', `${a} + ${b} = ?`), input,
    h('div.row', { style: 'margin-top:1rem' }, button('OK', () => (Number(input.value) === a + b ? grownups() : popup('Not quite'))), button('Back', () => village(), '.ghost'))));
}

/** The tone check: stars for each character said (first try and best), and how each of the four tones is going. */
function speaking(p) {
  const tried = Object.entries(p.speech || {}).filter(([t]) => C.chars[t]);
  if (!tried.length) return h('div.card', h('h3', 'Speaking (tone check)'), h('p', p.support.speak === false ? 'Speaking practice is switched off in settings.' : 'No speaking yet. The 说 step comes after writing in each lesson; it needs the microphone and an https address.'));
  const byTone = {};
  for (const [t, s] of tried) { const tone = tonesOf(C.chars[t].pinyin)[0]; (byTone[tone] ||= []).push(s.first); }
  const avg = (v) => (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1);
  return h('div.card', h('h3', 'Speaking (tone check)'),
    h('p', `First try, average stars out of 3, by tone: ` + [1, 2, 3, 4].map((t) => `tone ${t}: ${byTone[t] ? `${avg(byTone[t])} (${byTone[t].length})` : '–'}`).join(' · ')),
    h('p.muted', 'Stars say which of the four tones the pitch of the voice sounded like (copying the model recording also counts as right). Tones only: consonants and vowels are not checked. Everything is worked out on this device; the sound is never saved or sent anywhere, only the stars are kept.'),
    h('div', { style: 'overflow-x:auto' }, h('table', h('tr', h('th', '字'), h('th', 'first'), h('th', 'best'), h('th', 'tries')),
      tried.map(([t, s]) => h('tr', h('td', t), h(`td.b${s.first}`, '★'.repeat(s.first)), h(`td.b${s.best}`, '★'.repeat(s.best)), h('td', String(s.tries)))))));
}

function grownups() {
  const p = me();
  const met = C.order.filter((c) => p.met[c] || FACETS.some((f) => mem(c, f)));
  const pct = (v) => `${Math.round(v * 100)}%`;
  const accuracy = (picture) => {
    const list = p.log.filter((e) => e.type === 'answered' && e.picture === picture && e.source !== 'exam');
    return list.length ? `${pct(list.filter((e) => e.correct).length / list.length)} of ${list.length} answers` : 'no answers yet';
  };
  const confusions = Object.entries(p.confusions).flatMap(([c, m]) => Object.entries(m).map(([other, n]) => ({ c, other, n }))).sort((x, y) => y.n - x.n);
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportData()], { type: 'application/json' }));
    const link = h('a', { href: url, download: `zicun-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const upload = h('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
    try { importData(await e.target.files[0].text()); popup('Restored'); welcome(); } catch (err) { popup(`Could not read that file: ${err.message}`); }
  } });
  const select = h('select', { onchange: (e) => { p.support.newPerSession = Number(e.target.value); save(); } },
    [1, 2, 3, 4].map((n) => h('option', { value: n, selected: n === p.support.newPerSession }, String(n))));
  setBar({ title: '大人区', sub: 'grown-ups' });
  screen(
    h('h2', '大人区 · Grown-ups'),
    h('div.card',
      h('p', `${p.nickname} · ${p.days.length} day(s) · ${Math.round(p.seconds / 60)} minutes of lessons and review · ${Object.keys(p.met).length} of ${C.order.length} characters home`),
      p.placement ? h('p', 'Entry test (the gate signs): ' + FACETS.map((f) => `${FACET_ZH[f]} ${pct(p.placement.facetStrength[f])}`).join(' · ') +
        ` · radicals recognised ${p.placement.radicalsKnown.length} of 6 asked · picture hint made a difference of ${pct(p.placement.pictureGain)} (a handful of questions: a rough sign)`) : h('p', 'Entry test not taken.'),
      h('p', `Right answers, new story pictures: ${accuracy('story')}`),
      h('p', `Right answers, first-draft pictures: ${accuracy('draft')}`),
      h('p.muted', 'The two groups hold different characters, so treat this as a hint, not proof.'),
      h('p', 'New characters per session: ', select)),
    h('div.card', h('h3', 'Each character (0 = new, 3 or more = solid)'),
      h('div', { style: 'overflow-x:auto' }, h('table', h('tr', h('th', '字'), FACETS.map((f) => h('th', FACET_ZH[f]))),
        met.map((c) => h('tr', h('td', c), FACETS.map((f) => { const m = mem(c, f); return h(`td${m ? '.b' + m.box : ''}`, m ? String(m.box) : '–'); })))))),
    speaking(p),
    confusions.length ? h('div.card', h('h3', 'Mixed up'), h('p', confusions.slice(0, 12).map((x) => `${x.c}→${x.other} ×${x.n}`).join('   '))) : null,
    h('div.card', h('h3', 'Test notes'), h('p', 'After a try-out, save the record and put the file in the project folder. It lists every answer and how long it took.'),
      h('div.row', button('Save the record (backup)', download), h('label', 'Restore: ', upload)),
      h('div.row', { style: 'margin-top:1rem' },
        button('Take the entry test again', async () => { p.placement = null; save(); await exam(); village(); }, '.ghost'),
        button('Play the opening story again', async () => { await opening({ story: true, again: true }); village(); }, '.ghost'),
        button('Test the voice', () => { popup(hasVoice() ? 'Playing…' : 'No Chinese voice found on this device'); say('你好，欢迎来到字村。'); }, '.ghost'),
        button(`Delete ${p.nickname}`, () => { if (confirm(`Delete ${p.nickname} and all their progress?`)) { deleteProfile(p.id); welcome(); } }, '.ghost'))),
    h('p.muted.center', 'Stroke data: Make Me a Hanzi / Hanzi Writer, derived from Arphic fonts (Arphic Public License). Ancient forms are simplified teaching drawings. Stories are drafts until a teacher has checked them.'),
    h('div.row', button('Back', () => village(), '.ghost')));
}

// ---------------------------------------------------------------- start
applyTheme();
setInterval(() => { if (me()?.support.mode === 'auto') { applyTheme(); updateBar(); } }, 60000);
window.zicunStarted = true;
loadContent().then(() => (me() ? start() : welcome())).catch((e) => {
  console.error(e);
  window.zicunTrouble?.(e);      // index.html: shows what went wrong and a way on
});
