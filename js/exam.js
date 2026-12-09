// 入村小考, told as reading the half-faded signs at the village gate. No score is shown, nothing can be failed,
// every question has 我还不会, and each sign answered lights up again.
import { h, C, me, save, log, answer, familyOf, sample, shuffle, say, setBar, guide, ui, scene, icon } from './core.js';
import { frame, radicalMatch, pickPicture, hearPick, pickPinyin, writeChar, fillGap } from './activities.js';

const PLAQUES = 8;
function gateBar(done, total) {
  const lit = Math.round((done / total) * PLAQUES);
  setBar({
    title: '村口', sub: 'the village gate', home: false,
    mid: h('div.steps', { 'aria-label': `${done} / ${total}` }, Array.from({ length: PLAQUES }, (_, i) => h(`span${i < lit ? '.done' : i === lit ? '.on' : ''}`, '牌'))),
  });
}

/** One character per radical family first, so all ten families are sampled. */
function spread(n) {
  const rounds = C.radicalOrder.map((r) => shuffle(familyOf(r)));
  const out = [];
  for (let k = 0; out.length < n && k < 3; k++) for (const fam of shuffle(rounds)) if (fam[k] && out.length < n) out.push(fam[k]);
  return out;
}

export async function exam() {
  log('examStart');
  const chars = spread(22);
  const part = {
    radical: sample(C.radicalOrder, 6),
    meaning: chars.slice(0, 8),
    hear: chars.slice(8, 11),
    pinyin: chars.slice(11, 14),
    writing: chars.slice(14, 17),
    use: chars.slice(17, 22),
  };
  const total = Object.values(part).reduce((n, l) => n + l.length, 0);
  let n = 0;
  const results = [];
  const step = () => { gateBar(n++, total); return frame(); };
  const record = (kind, item, r, extra = {}) => { results.push({ kind, item, correct: r.correct, unknown: r.unknown, ms: r.ms, ...extra }); log('exam', { kind, item, correct: r.correct, unknown: r.unknown, ms: r.ms, ...extra }); };

  for (const [i, id] of part.radical.entries()) record('radical', id, await radicalMatch(step(), id, i % 2 ? 'toPicture' : 'toRadical', 'exam'));
  for (const c of part.meaning) record('meaning', c, await pickPicture(step(), c, 'exam'));
  for (const c of part.hear) record('sound', c, await hearPick(step(), c, 'exam'));
  for (const c of part.pinyin) record('sound', c, await pickPinyin(step(), c, 'exam'));
  for (const c of part.writing) {
    const word = C.chars[c].words[0].word.map((t) => t.t).join('');
    const text = `${word}的${c}`;
    setTimeout(() => say(text), 300);
    const prompt = guide(h('div', ui('你|nǐ 会|huì 写|xiě 这个|zhè_ge 字|zì 吗|ma ？', 'Can you write this character?', { size: '' }),
      h('div', { style: 'max-width:14rem;margin-top:.5rem' }, scene(c, { quiz: true, cls: 'thumb' })),
      h('div', { style: 'font-size:1.4rem' }, C.chars[c].pinyin), h('div.en', C.chars[c].meaningEn),
      h('button.btn.ghost', { onclick: () => say(text) }, icon('sound'), ' 听 Listen')));
    record('writing', c, await writeChar(step(), c, { level: 3, mode: 'exam', prompt }));
  }
  // half of these carry the story picture, to see how much the picture helps this child
  const withPicture = new Set(sample(part.use, Math.ceil(part.use.length / 2)));
  for (const c of part.use) {
    const picture = withPicture.has(c);
    record('use', c, await fillGap(step(), c, 'exam', { picture, which: 0 }), { hint: picture });
  }

  const share = (list) => (list.length ? list.filter((r) => r.correct).length / list.length : 0);
  const of = (kind) => results.filter((r) => r.kind === kind);
  const p = me();
  p.placement = {
    takenAt: new Date().toISOString(),
    facetStrength: { meaning: share(of('meaning')), sound: share(of('sound')), writing: share(of('writing')), use: share(of('use')) },
    pictureGain: share(of('use').filter((r) => r.hint)) - share(of('use').filter((r) => !r.hint)),
    radicalsKnown: of('radical').filter((r) => r.correct).map((r) => r.item),
  };
  // remember what was shown to be known; everything else starts new
  for (const r of results) if (r.kind !== 'radical') answer(r.item, r.kind, r.correct, { ms: r.ms, source: 'exam', box: r.correct ? 3 : 0 });
  if (p.placement.facetStrength.sound >= 0.85 && p.placement.facetStrength.meaning >= 0.85) p.support.newPerSession = 3;
  save();
  log('examDone', p.placement);
}
