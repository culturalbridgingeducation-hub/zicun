// A lesson is a dig: 发现 find → 解读 decode → 故事 story → 拼 rebuild → 写 write → 说 say → 用 use, then the character goes home.
// Also: the review round, and the radical's story on its own (from a district).
import { h, $, C, icon, say, sfx, hush, line, ui, guide, gbox, scene, textOf, originDef, answer, confused, addDrops, playedToday, me, save, log,
  dueItems, districtOf, setBar, villageColour, villagePicture, FACET_ZH, shuffle, COLORS, partColor, radicalPicture } from './core.js';
import { createOriginPlayer } from '../vendor/origin-player.js';
import { sayIt, canSpeak } from './speech.js';
import { frame, hearPick, pickPicture, pickPinyin, fillGap, buildParts, writeChar, orderSentence } from './activities.js';

const STEPS = [['发现', 'find'], ['解读', 'decode'], ['故事', 'story'], ['拼', 'rebuild'], ['写', 'write'], ['说', 'say'], ['用', 'use']];
const NS = 'http://www.w3.org/2000/svg';
const TOOL = { brush: '毛笔', lens: '放大镜', trowel: '小铲子' };

function steps(at) {
  return h('div.steps', { 'aria-label': `第 ${at + 1} 步，共 ${STEPS.length} 步` }, STEPS.map(([zh, en], i) => h(`span${i < at ? '.done' : i === at ? '.on' : ''}`, { title: en }, zh)));
}
function digBar(char, at) {
  const [zh, , en] = districtOf(C.chars[char].radicalId);
  setBar({ title: `${zh}发掘点`, sub: `${en} dig`, mid: steps(at) });
}
const button = (label, onclick, cls = '') => h(`button.btn${cls}`, { onclick: () => { sfx('tap'); onclick(); } }, label);
const roundBtn = (name, label, onclick) => h('button.btn.ghost.round', { 'aria-label': label, onclick }, icon(name));
const NEXT = () => ui('继续|jì_xù', 'Next');
const waitFor = (actions, label, cls = '') => new Promise((resolve) => actions.append(button(label, resolve, cls)));

// ---------------------------------------------------------------- 发现: brush the earth away
function earth(pic, under, onClear) {
  const wrap = h('div', { style: 'position:relative;width:100%;height:100%;display:grid;place-items:center' }, under);
  const cv = h('canvas.earth', { 'aria-label': '泥土 earth: rub it away' });
  const tip = h('div.hint-brush', '用手指擦一擦 · rub the earth away');
  wrap.append(cv, tip);
  pic.replaceChildren(wrap);
  const r = wrap.getBoundingClientRect();
  const W = Math.max(200, Math.round(r.width)), H = Math.max(200, Math.round(r.height));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  g.fillStyle = '#8a6038'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {          // speckles, pebbles and roots so it reads as earth
    g.fillStyle = ['#6f4b2b', '#a47548', '#5b3d24', '#b98a5a'][i % 4];
    g.globalAlpha = 0.5;
    g.beginPath(); g.arc(Math.random() * W, Math.random() * H, Math.random() * 3 + 1, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-out';
  const R = Math.max(26, Math.min(W, H) * 0.09);
  let cleared = false, last = null, strokesDone = 0;
  const grid = new Set(), N = 12;
  const rub = (x, y) => {
    g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
    if (last) { g.lineWidth = R * 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(x, y); g.stroke(); }
    last = [x, y];
    for (let dx = -R; dx <= R; dx += R / 2) for (let dy = -R; dy <= R; dy += R / 2) {
      const gx = Math.floor(((x + dx) / W) * N), gy = Math.floor(((y + dy) / H) * N);
      if (gx >= 0 && gy >= 0 && gx < N && gy < N) grid.add(gx + gy * N);
    }
    if (++strokesDone % 9 === 0) sfx('dig');
    if (!cleared && grid.size / (N * N) > 0.55) finish();
  };
  const finish = () => {
    if (cleared) return;
    cleared = true;
    cv.style.transition = 'opacity .8s ease'; cv.style.opacity = '0'; tip.remove();
    setTimeout(() => cv.remove(), 850);
    sfx('reward');
    onClear();
  };
  const at = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); last = null; rub(...at(e)); tip.style.opacity = '0'; });
  cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') rub(...at(e)); });
  cv.addEventListener('pointerup', () => { last = null; });
  return finish;
}

async function find(char, newRadical) {
  digBar(char, 0);
  const d = frame();
  const tool = TOOL[me().explorer.tool] || '毛笔';
  let under;
  if (newRadical) {
    // the first ancient stage of the radical, shown still: the "bone" with its carving
    const def = await originDef(C.chars[char].radicalId);
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 300 300');
    svg.setAttribute('class', 'origin');
    under = h('div', { style: 'width:min(100%,30rem);aspect-ratio:1' }, svg);
    d.pic.replaceChildren(under);
    const p = createOriginPlayer(svg, def, def.data, {});
    p.seek(2);
    under.player = p;
  } else {
    under = scene(char, { beat: 0 });
  }
  const talk = guide(newRadical
    ? ui(`看|kàn ！ 我们|wǒ_men 挖到|wā_dào 了|le 一|yí 块|kuài 老|lǎo 骨头|gǔ_tou 。 用|yòng 你|nǐ 的|de ${tool}|${{ 毛笔: 'máo_bǐ', 放大镜: 'fàng_dà_jìng', 小铲子: 'xiǎo_chǎn_zi' }[tool]} 把|bǎ 土|tǔ 扫开|sǎo_kāi 。`, 'Look! We found an old bone. Brush the earth away.', { size: '' })
    : ui('这里|zhè_lǐ 还|hái 埋|mái 着|zhe 一个|yí_ge 字|zì 的|de 故事|gù_shi 。 把|bǎ 土|tǔ 扫开|sǎo_kāi 看看|kàn_kan ！', 'A character\'s story is buried here. Brush the earth away!', { size: '' }));
  const actions = h('div.actions');
  d.talk.replaceChildren(talk, actions);
  await new Promise((resolve) => {
    let clearNow = null;
    const help = button(ui('帮|bāng 我|wǒ 挖|wā', 'Help me dig'), () => clearNow?.(), '.ghost');
    actions.append(help);
    requestAnimationFrame(() => {
      clearNow = earth(d.pic, under, () => {
        talk.react(true);
        help.remove();
        actions.append(button(newRadical ? ui('读懂|dú_dǒng 它|tā', 'Decode it') : ui('看看|kàn_kan 是|shì 什么|shén_me', 'See what it is'), resolve));
      });
    });
  });
  under.player?.destroy();
  addDrops(1);
}

// ---------------------------------------------------------------- 解读: the radical's story, picture → bone → today's character
export async function decodeRadical(id, { char, inLesson = true } = {}) {
  if (inLesson) digBar(char, 1);
  else { const [zh, , en] = districtOf(id); setBar({ title: zh, sub: `${en} · ${C.radicals[id].form}` }); }
  const d = frame();
  const def = await originDef(id);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 300 300');
  svg.setAttribute('class', 'origin');
  const timeline = h('div.timeline');
  d.pic.replaceChildren(h('div', { style: 'width:min(100%,30rem);aspect-ratio:1' }, svg));
  d.stage.append(timeline);
  const player = createOriginPlayer(svg, def, def.data, {
    onStage(index) { [...timeline.children].forEach((b, i) => b.classList.toggle('on', i === index)); },
  });
  timeline.replaceChildren(...player.labels.map((label, i) => h(`button${i === player.index ? '.on' : ''}`, { onclick: () => player.goTo(i) }, label)));
  const story = C.radicals[id].origin.story;
  const count = Math.min(story.length, player.script.length);
  const actions = h('div.actions');
  const talkBox = h('div');
  d.talk.replaceChildren(talkBox, actions);
  await new Promise((resolve) => {
    let n = 0;
    const show = async () => {
      const g = guide(story[n]);
      talkBox.replaceChildren(g, h('div.dots', { style: 'margin-top:.6rem' }, story.slice(0, count).map((_, i) => h(i === n ? 'i.on' : 'i'))));
      const last = n === count - 1;
      const back = roundBtn('back', '上一句 Back', () => { n--; show(); });
      back.disabled = n === 0;
      actions.replaceChildren(back, roundBtn('sound', '再听一遍 Hear it again', () => say(textOf(story[n]))),
        button(last ? (inLesson ? ui('看|kàn 故事|gù_shi', 'On to the story') : ui('好|hǎo 了|le', 'Done')) : NEXT(), () => {
          if (!last) { n++; show(); return; }
          hush(); player.destroy(); resolve();
        }));
      await player.line(n);
      if (svg.isConnected) say(textOf(story[n]));
    };
    show();
  });
  me().radicals[id] = me().radicals[id] || new Date().toISOString();
  save();
}

/** For a radical met before: a short reminder instead of the whole story. */
async function recallRadical(char) {
  digBar(char, 1);
  const d = frame();
  const id = C.chars[char].radicalId;
  const r = C.radicals[id];
  d.pic.replaceChildren(h('div.row', { style: 'gap:1.4rem' },
    h('div', { style: 'width:min(40vw,13rem);aspect-ratio:1;border-radius:1rem;overflow:hidden' }, radicalPicture(id)),
    h('div', { style: `font-family:var(--kai);font-size:clamp(5rem,14vw,9rem);color:${COLORS.meaning};line-height:1` }, r.form)));
  const hint = C.chars[char].parts[0].hint;
  const g = guide(h('div', ui(`还|hái 记得|jì_de ${r.form} 吗|ma ？`, `Remember ${r.form}?`, { size: '' }), line(hint)));
  const actions = h('div.actions');
  d.talk.replaceChildren(g, actions);
  setTimeout(() => say(textOf(hint)), 300);
  await waitFor(actions, ui('看|kàn 故事|gù_shi', 'On to the story'));
}

// ---------------------------------------------------------------- 故事: one picture change per sentence, then the parts
async function story(char) {
  digBar(char, 2);
  const data = C.chars[char];
  const d = frame();
  const picture = scene(char, { beat: 0 });
  d.pic.replaceChildren(picture);
  const lines = data.story.lines;
  const tag = h('div.muted', { style: 'font-size:.9rem' }, data.story.kind === 'memory' ? '记忆故事 · a memory story, not history' : '来历 · where it comes from');
  const talkBox = h('div');
  const actions = h('div.actions');
  d.talk.replaceChildren(tag, talkBox, actions);
  await new Promise((resolve) => {
    let n = 0;
    const show = () => {
      picture.beat(Math.min(n + 1, picture.beats));
      talkBox.replaceChildren(guide(lines[n], { size: '' }), h('div.dots', { style: 'margin-top:.6rem' }, lines.map((_, i) => h(i === n ? 'i.on' : 'i'))));
      const back = roundBtn('back', '上一句 Back', () => { n--; show(); });
      back.disabled = n === 0;
      const last = n === lines.length - 1;
      actions.replaceChildren(back, roundBtn('sound', '再听一遍 Hear it again', () => { me().habits.audioReplays++; save(); say(textOf(lines[n])); }),
        button(last ? NEXT() : ui('下|xià 一|yí 句|jù', 'Next sentence'), () => (last ? resolve() : (n++, show()))));
      say(textOf(lines[n]));
    };
    setTimeout(show, 300);
  });
  // the logic of the character: each part, in its colour
  const parts = h('div', { style: 'display:flex;flex-direction:column;gap:.8rem' },
    data.parts.map((p, i) => h('div', { style: `border-bottom:6px solid ${i === 0 ? COLORS.meaning : partColor(char)};padding:0 .3rem .2rem` }, line(p.hint, { size: 'small' }))));
  d.talk.replaceChildren(h('div.row', { style: 'justify-content:flex-start;gap:1.2rem;flex-wrap:nowrap' }, h('div', { style: 'flex:none' }, gbox(char, { colored: true })),
    h('div', h('div', { style: 'font-size:1.8rem' }, data.pinyin), h('div.en', data.meaningEn), roundBtn('sound', '听 Listen', () => say(char)))), parts, actions);
  actions.replaceChildren();
  say(char);
  await waitFor(actions, ui('把|bǎ 碎片|suì_piàn 拼|pīn 回去|huí_qù', 'Rebuild it'));
}

// ---------------------------------------------------------------- 拼 写 用
async function rebuild(char) {
  digBar(char, 3);
  const r = await buildParts(frame(), char);
  answer(char, 'meaning', r.correct, { ms: r.ms });
  addDrops(1);
}

async function write(char) {
  const rounds = [
    ui('第一|dì_yī 遍|biàn ： 跟着|gēn_zhe 写|xiě', 'Round 1: trace it', { size: '' }),
    ui('第二|dì_èr 遍|biàn ： 自己|zì_jǐ 写|xiě', 'Round 2: on your own', { size: '' }),
    ui('第三|dì_sān 遍|biàn ： 记住|jì_zhù 了|le 吗|ma ？', 'Round 3: from memory', { size: '' }),
  ];
  for (let level = 1; level <= 3; level++) {
    digBar(char, 4);
    const prompt = guide(h('div', rounds[level - 1],
      level < 3 ? h('div', { style: 'margin-top:.5rem' }, gbox(char, { size: 'sm', colored: true })) : h('div', { style: 'max-width:14rem;margin-top:.5rem' }, scene(char, { quiz: true, cls: 'thumb' }), h('div', { style: 'font-size:1.3rem' }, C.chars[char].pinyin))));
    const r = await writeChar(frame(), char, { level, prompt });
    if (level === 3) answer(char, 'writing', r.correct, { ms: r.ms });
    if (!r.unknown) addDrops(1);
  }
}

async function speak(char) {
  if (!canSpeak()) return;
  digBar(char, 5);
  const r = await sayIt(frame(), char);
  if (r.tries) addDrops(1);
}

async function use(char) {
  digBar(char, 6);
  const gap = await fillGap(frame(), char, 'practice', { which: 0 });
  answer(char, 'use', gap.correct, { ms: gap.ms });
  if (!gap.correct && gap.picked) confused(char, gap.picked);
  digBar(char, 6);
  const sound = await hearPick(frame(), char, 'practice');
  answer(char, 'sound', sound.correct, { ms: sound.ms });
  digBar(char, 6);
  await orderSentence(frame(), char);
  addDrops(2);
}

// ---------------------------------------------------------------- the character goes home and the village gets a little colour back
async function homecoming(char, before) {
  const data = C.chars[char];
  const [zh] = districtOf(data.radicalId);
  setBar({ title: '回家了', sub: 'home again' });
  const d = frame();
  const pic = villagePicture(before);
  d.pic.replaceChildren(h('div.village-hero', { style: 'width:100%' }, pic, h('div', { style: 'position:absolute;right:6%;top:8%' }, h('div.stamp', char))));
  setTimeout(() => pic.set(villageColour()), 400);
  sfx('reward');
  const g = guide(ui(`${char} 回到|huí_dào 了|le ${zh}|${districtOf(data.radicalId)[1].replace(/ /g, '_')} ！ 村子|cūn_zi 又|yòu 亮|liàng 了|le 一|yì 点|diǎn 。`, `${char} is back home! The village is a little brighter.`, { size: '' }));
  const actions = h('div.actions');
  d.talk.replaceChildren(g, h('div.card.center', h('div', { style: 'font-family:var(--kai);font-size:1.4rem' }, `村子里多了：${data.reward.nameZh}`), h('div.en', { style: 'display:block' }, `New in the village: ${data.reward.nameEn}`)), actions);
  g.react(true);
  await waitFor(actions, NEXT(), '.big');
}

/** One new character, start to finish. */
export async function lesson(char) {
  const radicalId = C.chars[char].radicalId;
  const newRadical = !me().radicals[radicalId];
  const before = villageColour();
  log('lessonStart', { char, picture: C.beats[char] ? 'story' : 'draft' });
  const started = Date.now();
  await find(char, newRadical);
  if (newRadical) { await decodeRadical(radicalId, { char }); addDrops(2); } else await recallRadical(char);
  await story(char);
  await rebuild(char);
  await write(char);
  await speak(char);
  await use(char);
  me().met[char] = me().met[char] || new Date().toISOString();
  me().seconds += Math.round((Date.now() - started) / 1000);
  playedToday();
  log('lessonDone', { char, seconds: Math.round((Date.now() - started) / 1000), picture: C.beats[char] ? 'story' : 'draft' });
  await homecoming(char, before);
}

// ---------------------------------------------------------------- review
async function remind(char) {
  setBar({ title: '再看一看', sub: 'one more look' });
  const d = frame();
  d.pic.replaceChildren(scene(char));
  const last = C.chars[char].story.lines.at(-1);
  const actions = h('div.actions');
  d.talk.replaceChildren(guide(last), h('div.row', gbox(char, { colored: true })), actions);
  say(textOf(last));
  await waitFor(actions, NEXT());
}

const ASK = {
  meaning: (d, c) => pickPicture(d, c, 'practice'),
  sound: (d, c) => (Math.random() < 0.5 ? hearPick(d, c, 'practice') : pickPinyin(d, c, 'practice')),
  writing: (d, c) => writeChar(d, c, { level: 2, prompt: guide(h('div', ui('写|xiě 一|yí 写|xiě', 'Write it', { size: '' }), h('div', { style: 'max-width:14rem;margin-top:.5rem' }, scene(c, { quiz: true, cls: 'thumb' })), h('div', { style: 'font-size:1.4rem' }, C.chars[c].pinyin), h('div.en', C.chars[c].meaningEn))) }),
  use: (d, c) => fillGap(d, c, 'practice'),
};

/** Whatever is due, mixed, at most eight questions. A miss shows the story again and asks once more. */
export async function review() {
  const queue = shuffle(dueItems().slice(0, 8));
  if (!queue.length) return;
  const started = Date.now();
  for (let i = 0; i < queue.length; i++) {
    const { char, facet, again } = queue[i];
    setBar({ title: '巡村', sub: `checking the signs · ${i + 1} / ${queue.length} · ${FACET_ZH[facet]}` });
    const r = await ASK[facet](frame(), char);
    if (!again) answer(char, facet, r.correct, { ms: r.ms, source: 'review' });
    if (!r.correct) {
      if (r.picked && facet !== 'sound') confused(char, r.picked);
      await remind(char);
      if (!again) queue.push({ char, facet, again: true });
    } else addDrops(1);
  }
  me().seconds += Math.round((Date.now() - started) / 1000);
  playedToday();
}
