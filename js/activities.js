// The question types. Each one fills a two-panel frame from frame(): the picture side (pic) and the talk side (talk),
// and resolves when the child has answered: { correct, unknown, picked, ms }.
// mode 'practice' shows what was right and 小墨 reacts; mode 'exam' never says, and always offers 我还不会.
import { h, $, C, COLORS, icon, shuffle, sample, say, sfx, line, ui, guide, gbox, glyph, scene, radicalPicture, strokes, textOf } from './core.js';

/** A fresh two-panel frame inside #app. */
export function frame() {
  const pic = h('div.pic');
  const stage = h('section.stage', pic);
  const talk = h('section.talk');
  const el = h('div.dig.enter', stage, talk);
  $('#app').replaceChildren(el);
  window.scrollTo(0, 0);
  return { el, stage, pic, talk };
}

const nextButton = (label = ui('继续|jì_xù', 'Next')) => {
  let go;
  const done = new Promise((r) => { go = r; });
  return { el: h('button.btn', { onclick: () => { sfx('tap'); go(); } }, label), done };
};
const soundButton = (text) => h('button.btn.ghost.round', { 'aria-label': '再听一遍 Hear it again', onclick: () => say(text) }, icon('sound'));
const idk = () => ui('我|wǒ 还|hái 不|bú 会|huì', "I don't know yet");

/** Show choices; the base of most questions. */
function choose(d, { visual, ask, options, answer, mode = 'practice', three = options.length === 3, sound }) {
  const started = performance.now();
  if (visual) d.pic.replaceChildren(visual);
  return new Promise((resolve) => {
    const verdict = h('div.verdict');
    const actions = h('div.actions');
    const buttons = options.map((o) => h('button.opt', { onclick: () => pick(o) }, o.node));
    const finish = (res) => resolve({ ...res, ms: Math.round(performance.now() - started) });
    let done = false;
    async function pick(o) {
      if (done) return;
      done = true;
      const correct = o?.value === answer;
      const res = { correct, unknown: !o, picked: o?.value ?? null };
      if (mode === 'exam') {
        sfx('tap');
        if (o) buttons[options.indexOf(o)].classList.add('chosen');
        setTimeout(() => finish(res), 300);
        return;
      }
      buttons.forEach((b, i) => {
        b.disabled = true;
        if (options[i].value === answer) b.classList.add('right');
        else if (options[i] === o) b.classList.add('wrong');
      });
      ask.react?.(correct);
      sfx(correct ? 'right' : 'wrong');
      verdict.textContent = correct ? '对了！' : o ? '再看一看，绿色的是对的。' : '没关系，绿色的是对的。';
      if (correct) { setTimeout(() => finish(res), 950); return; }
      const n = nextButton();
      actions.replaceChildren(n.el);
      await n.done;
      finish(res);
    }
    actions.append(sound ? soundButton(sound) : null, h('button.btn.ghost', { onclick: () => pick(null) }, idk()));
    d.talk.replaceChildren(ask, h(`div.opts${three ? '.three' : ''}`, buttons), verdict, actions);
  });
}

const others = (char, n) => {
  const mine = C.chars[char].radicalId;
  return sample(C.order.filter((c) => C.chars[c].radicalId !== mine), n);
};
const lookalikesOf = (char) => (C.chars[char].lookalikes || []).map((l) => l.char);
/** The right character plus lookalikes, topped up with its family and then others. */
function nearChoices(char, n) {
  const pool = [...lookalikesOf(char)];
  for (const c of shuffle(C.order.filter((c) => C.chars[c].radicalId === C.chars[char].radicalId))) if (c !== char) pool.push(c);
  for (const c of others(char, 6)) pool.push(c);
  return shuffle([char, ...[...new Set(pool)].filter((c) => c !== char).slice(0, n - 1)]);
}
const charOption = (c) => ({ value: c, node: gbox(c) });
const ask = (zhUi, en, opts) => guide(ui(zhUi, en, { size: '' }), opts);

/** See the character, choose its story picture. */
export function pickPicture(d, char, mode) {
  const options = shuffle([char, ...others(char, 3)]).map((c) => ({ value: c, node: scene(c, { quiz: true, cls: 'thumb' }) }));
  return choose(d, { visual: gbox(char, { size: 'lg' }), ask: ask('这个|zhè_ge 字|zì 说|shuō 的|de 是|shì 哪|nǎ 一|yì 幅|fú 画|huà ？', 'Which picture is this character about?'), options, answer: char, mode });
}

/** Hear a word, tap the character. */
export function hearPick(d, char, mode) {
  const word = textOf({ tokens: C.chars[char].words[0].word });
  const text = `${word}。${word}的${char}。`;
  setTimeout(() => say(text), 250);
  const visual = h('div.center', h('button.btn.big', { onclick: () => say(text), 'aria-label': '听 Listen' }, icon('sound'), ' 听一听'));
  return choose(d, { visual, ask: ask('听|tīng 一|yì 听|tīng ， 是|shì 哪|nǎ 个|ge 字|zì ？', 'Listen. Which character is it?'), options: nearChoices(char, 4).map(charOption), answer: char, mode, sound: text });
}

const TONES = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' };
function toneVariants(p) {
  for (const marked of Object.values(TONES)) for (const m of marked) if (p.includes(m)) return [...marked].filter((x) => x !== m).map((x) => p.replace(m, x));
  return [];
}
/** See the character, choose how it is read. */
export function pickPinyin(d, char, mode) {
  const right = C.chars[char].pinyin;
  const wrong = [...sample(toneVariants(right), 2), ...others(char, 3).map((c) => C.chars[c].pinyin)];
  const options = shuffle([right, ...[...new Set(wrong)].filter((p) => p !== right).slice(0, 3)]).map((p) => ({ value: p, node: h('span', { style: 'font-family:var(--ui);font-size:1.4rem' }, p) }));
  return choose(d, { visual: gbox(char, { size: 'lg' }), ask: ask('这个|zhè_ge 字|zì 怎么|zěn_me 读|dú ？', 'How is it read?'), options, answer: right, mode });
}

/** A sentence with this character missing. */
export function fillGap(d, char, mode, { picture = true, which } = {}) {
  const list = C.chars[char].sentences;
  const s = list[which ?? Math.floor(Math.random() * list.length)];
  const tokens = s.line.tokens.map((t) => (t.t.includes(char) ? { t: t.t.replaceAll(char, '▢'), p: '' } : t));
  const visual = picture ? scene(char, { quiz: true }) : gbox('▢');
  const question = guide(h('div', line({ tokens, en: s.line.en }, { tap: false }), ui('▢ 里|lǐ 是|shì 哪|nǎ 个|ge 字|zì ？', 'Which character goes in the box?')));
  return choose(d, { visual, ask: question, options: nearChoices(char, 3).map(charOption), answer: char, mode });
}

/** Tell the character apart from a lookalike, using its picture. */
export function tellApart(d, char) {
  const options = nearChoices(char, Math.min(3, lookalikesOf(char).length + 1)).map(charOption);
  return choose(d, { visual: scene(char, { quiz: true }), ask: ask('画|huà 里|li 说|shuō 的|de 是|shì 哪|nǎ 个|ge 字|zì ？', 'Which character is this picture about?'), options, answer: char });
}

/** Radical and picture, both ways round (entry test). */
export function radicalMatch(d, id, direction, mode) {
  const ids = shuffle([id, ...sample(C.radicalOrder.filter((r) => r !== id), 3)]);
  const form = (r) => C.radicals[r].form;
  if (direction === 'toRadical') {
    return choose(d, {
      visual: h('div', { style: 'width:min(100%,24rem);aspect-ratio:1' }, radicalPicture(id)),
      ask: ask('这|zhè 幅|fú 画|huà 变成|biàn_chéng 了|le 哪|nǎ 个|ge 部首|bù_shǒu ？', 'Which radical did this picture become?'),
      options: ids.map((r) => ({ value: r, node: h('span', { style: 'font-size:2.8rem' }, form(r)) })), answer: id, mode,
    });
  }
  return choose(d, {
    visual: h('div', { style: 'font-family:var(--kai);font-size:clamp(6rem,18vw,12rem);line-height:1' }, form(id)),
    ask: ask('它|tā 是|shì 从|cóng 哪|nǎ 幅|fú 画|huà 来|lái 的|de ？', 'Which picture did it come from?'),
    options: ids.map((r) => ({ value: r, node: h('div', { style: 'width:100%;aspect-ratio:1;border-radius:.8rem;overflow:hidden' }, radicalPicture(r)) })), answer: id, mode,
  });
}

/** Put the shards of the character back in their places. */
export async function buildParts(d, char) {
  const started = performance.now();
  const data = await strokes(char);
  const rad = new Set(data.radStrokes || []);
  const box = (dd, pick) => {
    const pts = dd.medians.flatMap((m, i) => (pick(i) ? m : []));
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => 900 - p[1]);
    const pad = 40;
    return { x: Math.max(0, Math.min(...xs) - pad), y: Math.max(0, Math.min(...ys) - pad), x2: Math.min(1024, Math.max(...xs) + pad), y2: Math.min(1024, Math.max(...ys) + pad) };
  };
  const pieceOf = async (c, isRad) => {
    const dd = await strokes(c);
    const set = new Set(dd.radStrokes || []);
    const b = box(dd, (i) => set.has(i) === isRad);
    const size = Math.max(b.x2 - b.x, b.y2 - b.y);
    const el = glyph(c, { pick: (r) => r === isRad });
    el.setAttribute('viewBox', `${(b.x + b.x2 - size) / 2} ${(b.y + b.y2 - size) / 2} ${size} ${size}`);
    return el;
  };
  const [d1, d2] = sample(C.order.filter((c) => c !== char && C.chars[c].radicalId !== C.chars[char].radicalId), 2);
  const pieces = shuffle([
    { key: 'meaning', el: await pieceOf(char, true) }, { key: 'other', el: await pieceOf(char, false) },
    { key: 'x1', el: await pieceOf(d1, true) }, { key: 'x2', el: await pieceOf(d2, false) },
  ]);
  // the two places: each part's own area, split down the middle where they would overlap
  const places = [box(data, (i) => rad.has(i)), box(data, (i) => !rad.has(i))];
  const [A, B] = places;
  const sideways = C.chars[char].structure.startsWith('左');
  const [lo, hi] = (sideways ? A.x + A.x2 <= B.x + B.x2 : A.y + A.y2 <= B.y + B.y2) ? [A, B] : [B, A];
  const [start, end] = sideways ? ['x', 'x2'] : ['y', 'y2'];
  if (lo[end] > hi[start]) { const mid = (lo[end] + hi[start]) / 2; lo[end] = mid - 8; hi[start] = mid + 8; }

  return new Promise((resolve) => {
    let selected = null, misses = 0, filled = 0;
    const area = h('div.buildbox');
    const verdict = h('div.verdict');
    const actions = h('div.actions');
    const talkTo = guide(ui('字|zì 碎|suì 成|chéng 了|le 几|jǐ 块|kuài 。 先|xiān 点|diǎn 一|yí 块|kuài ， 再|zài 点|diǎn 它|tā 的|de 位置|wèi_zhi 。', 'The character broke into pieces. Tap a piece, then tap where it goes.', { size: '' }));
    const slots = [true, false].map((isRad) => {
      const b = places[isRad ? 0 : 1];
      const slot = h('button.slot', {
        style: `left:${b.x / 10.24}%;top:${b.y / 10.24}%;width:${(b.x2 - b.x) / 10.24}%;height:${(b.y2 - b.y) / 10.24}%`,
        'aria-label': isRad ? '部首的位置 Place for the radical' : '另一部分的位置 Place for the other part',
        onclick: () => place(isRad ? 'meaning' : 'other', slot, isRad),
      });
      area.appendChild(slot);
      return slot;
    });
    const buttons = pieces.map((p) => {
      const b = h('button.piece', {
        'aria-label': '碎片 piece',
        onclick: () => { sfx('tap'); selected = p; buttons.forEach((x) => x.classList.remove('sel', 'wrong')); b.classList.add('sel'); slots.forEach((s) => !s.classList.contains('filled') && s.classList.add('hot')); },
      }, p.el);
      p.button = b;
      return b;
    });
    function place(key, slot, isRad) {
      if (!selected || slot.classList.contains('filled')) return;
      if (selected.key !== key) {
        misses++;
        selected.button.classList.remove('wrong'); void selected.button.offsetWidth; selected.button.classList.add('wrong');
        talkTo.react(false);
        sfx('wrong');
        verdict.textContent = '这块不在这儿，再试试。';
        return;
      }
      sfx('right');
      selected.button.classList.add('used');
      slot.classList.add('filled');
      const full = glyph(char, { colored: true, pick: (r) => r === isRad });
      full.style.cssText = 'position:absolute;inset:0;pointer-events:none';
      area.appendChild(full);
      selected = null;
      slots.forEach((s) => s.classList.remove('hot'));
      verdict.textContent = '';
      if (++filled < 2) return;
      talkTo.react(true);
      sfx('reward');
      verdict.textContent = '拼好了！';
      say(char);
      setTimeout(() => resolve({ correct: misses === 0, unknown: false, picked: null, ms: Math.round(performance.now() - started) }), 1400);
    }
    d.pic.replaceChildren(area);
    d.talk.replaceChildren(talkTo, h('div.pieces', buttons), verdict, actions);
  });
}

/**
 * Write with a finger. level 1 = trace over a faint outline, 2 = hints after two misses, 3 = from memory.
 * Resolves { correct, mistakes, unknown }.
 */
export function writeChar(d, char, { level = 1, mode = 'practice', prompt } = {}) {
  const started = performance.now();
  return new Promise((resolve) => {
    const target = h('div.writer');
    const verdict = h('div.verdict');
    const actions = h('div.actions');
    const done = (res) => resolve({ ...res, ms: Math.round(performance.now() - started) });
    let writer = null;
    // Erase: take back the last stroke, or clear the character and start it again. Strokes already written stay
    // on the page when the quiz restarts from a later stroke.
    let written = 0, mistakes = 0, finished = false, ready = false;
    const eraseOne = h('button.btn.ghost.round', { 'aria-label': '擦掉一笔 Erase the last stroke', title: '擦掉一笔 Erase the last stroke', onclick: () => restart(written - 1) }, icon('undo'));
    const eraseAll = h('button.btn.ghost.round', { 'aria-label': '全部擦掉 Erase it all and start again', title: '全部擦掉 Erase it all', onclick: () => restart(0) }, icon('erase'));
    const sync = () => { eraseOne.disabled = eraseAll.disabled = finished || !ready || written === 0; };
    actions.append(eraseOne, eraseAll, h('button.btn.ghost', { onclick: () => { finished = true; writer?.cancelQuiz(); done({ correct: false, unknown: true, mistakes: 99, picked: null }); } },
      mode === 'exam' ? idk() : ui('先|xiān 跳过|tiào_guò', 'Skip for now')));
    sync();
    d.pic.replaceChildren(target);
    d.talk.replaceChildren(prompt || h('div'), verdict, actions);
    const size = Math.round(target.getBoundingClientRect().width) || 300;
    writer = window.HanziWriter.create(target, char, {
      width: size, height: size, padding: Math.round(size * 0.05),
      showCharacter: false, showOutline: level === 1,
      strokeColor: COLORS.ink, outlineColor: '#d8d0bc', highlightColor: COLORS.meaning, drawingColor: COLORS.ink, drawingWidth: Math.max(20, size / 12),
      charDataLoader: (c, ok, bad) => { strokes(c).then(ok, bad); },
    });
    let strokeCount = 0;
    const quiz = (from = 0) => { written = from; ready = true; sync(); writer.quiz({
      quizStartStrokeNum: from,
      showHintAfterMisses: mode === 'exam' ? false : level === 1 ? 1 : level === 2 ? 2 : 3,
      onMistake: () => { mistakes += 1; },
      onCorrectStroke: ({ strokeNum }) => { written = strokeNum + 1; sync(); sfx('tap'); },
      onComplete: () => {
        finished = true; sync();
        // mistakes are counted across erasing, so starting again does not wipe them out
        const allowed = Math.max(2, Math.round((strokeCount || 8) * 0.25));
        const correct = mistakes <= allowed;
        if (mode === 'exam') { setTimeout(() => done({ correct, unknown: false, mistakes }), 600); return; }
        sfx(correct ? 'right' : 'tap');
        prompt?.react?.(true);
        verdict.textContent = correct ? '写得真好！' : '写完了！多练几次就更好了。';
        setTimeout(() => done({ correct, unknown: false, mistakes }), 1200);
      },
    }); };
    function restart(from) {
      if (finished || !ready) return;
      writer.cancelQuiz();
      sfx('tap');
      quiz(Math.max(0, from));
    }
    strokes(char).then((dd) => {
      strokeCount = dd.strokes.length;
      if (level === 1 && mode !== 'exam') writer.animateCharacter({ onComplete: () => { writer.hideCharacter(); setTimeout(quiz, 300); } });
      else quiz();
    });
  });
}

/** Put the words of a sentence back in order. */
export function orderSentence(d, char) {
  const started = performance.now();
  const list = C.chars[char].sentences;
  const s = list[list.length > 1 ? 1 : 0];
  const chunks = [];
  for (const t of s.line.tokens) {
    if (/^[，。！？、；：“”‘’…]+$/.test(t.t) && chunks.length) chunks[chunks.length - 1].tail += t.t;
    else chunks.push({ tokens: [t], tail: '' });
  }
  while (chunks.length > 6) {
    let at = 0, best = Infinity;
    for (let i = 0; i < chunks.length - 1; i++) {
      const n = textOf(chunks[i]).length + textOf(chunks[i + 1]).length;
      if (n < best && !chunks[i].tail) { best = n; at = i; }
    }
    chunks.splice(at, 2, { tokens: [...chunks[at].tokens, ...chunks[at + 1].tokens], tail: chunks[at + 1].tail });
  }
  const words = chunks.map((c) => ({ text: textOf(c), tail: c.tail }));

  return new Promise((resolve) => {
    const tray = h('div.tray'), bank = h('div.row'), verdict = h('div.verdict');
    const talkTo = guide(ui('把|bǎ 词|cí 排|pái 成|chéng 一|yí 句|jù 话|huà 。', 'Put the words in order to make a sentence.', { size: '' }));
    let next = 0, misses = 0;
    for (const w of shuffle(words)) {
      const b = h('button.word', {
        onclick: () => {
          if (w.text !== words[next].text) { misses++; sfx('wrong'); talkTo.react(false); verdict.textContent = '再想想，哪个词在前面？'; return; }
          sfx('tap');
          verdict.textContent = '';
          tray.appendChild(h('span.word', words[next].text + words[next].tail));
          b.remove();
          if (++next < words.length) return;
          sfx('right');
          talkTo.react(true);
          say(textOf(s.line));
          verdict.replaceChildren(line(s.line, { size: 'small' }));
          setTimeout(() => resolve({ correct: misses === 0, unknown: false, picked: null, ms: Math.round(performance.now() - started) }), 2200);
        },
      }, w.text);
      bank.appendChild(b);
    }
    d.pic.replaceChildren(scene(char));
    d.talk.replaceChildren(talkTo, h('div.en', { style: 'display:block' }, s.line.en), tray, bank, verdict);
  });
}
