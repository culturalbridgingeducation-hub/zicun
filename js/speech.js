// 说: the learner says the character, and sees the pitch of their voice drawn over the model's.
// Everything happens on the device: the microphone sound is turned into a pitch line here and thrown away.
import { h, C, icon, say, sfx, ui, guide, gbox, me, save, log, audioCtx, speakable, hashText, hush } from './core.js';
import { pitchTrack, shape, compare, tonesOf, judgeTone, starsFor } from './pitch.js';

const NS = 'http://www.w3.org/2000/svg';
export const canSpeak = () => Boolean(navigator.mediaDevices?.getUserMedia) && window.isSecureContext && me()?.support.speak !== false;

// ---------------------------------------------------------------- the model's pitch, from the app's own recording
const models = new Map();
async function decode(buf) {
  const ctx = audioCtx();
  return new Promise((resolve, reject) => {
    const p = ctx.decodeAudioData(buf, resolve, reject);   // the callback form also works on older Safari
    if (p?.then) p.then(resolve, reject);
  });
}
export function modelShape(text) {
  const id = hashText(speakable(text));
  if (!models.has(id)) {
    models.set(id, (async () => {
      if (!C.audio.has(id)) return null;
      const audio = await decode(await (await fetch(`data/audio/${id}.m4a`)).arrayBuffer());
      return shape(pitchTrack(audio.getChannelData(0), audio.sampleRate));
    })().catch(() => null));
  }
  return models.get(id);
}

// ---------------------------------------------------------------- the microphone
/**
 * Records until the learner has spoken and gone quiet again (or the time runs out, or stop() is called).
 * Resolves { samples, rate, heard } and lets go of the microphone straight away.
 */
export function record({ maxSeconds = 3, onLevel = () => {} } = {}) {
  let stopNow = () => {};
  const done = (async () => {
    const ctx = audioCtx();
    await ctx.resume();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } });
    const source = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    source.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
    const chunks = [];
    const chunkSec = 2048 / ctx.sampleRate;
    let t = 0, floor = Infinity, started = false, quiet = 0, loudRun = 0;
    return await new Promise((resolve) => {
      const finish = () => {
        proc.onaudioprocess = null;
        try { source.disconnect(); proc.disconnect(); mute.disconnect(); } catch { /* already gone */ }
        stream.getTracks().forEach((tr) => tr.stop());
        const n = chunks.reduce((s, c) => s + c.length, 0);
        const samples = new Float32Array(n);
        let at = 0;
        for (const c of chunks) { samples.set(c, at); at += c.length; }
        resolve({ samples, rate: ctx.sampleRate, heard: started });
      };
      stopNow = finish;
      proc.onaudioprocess = (e) => {
        const x = new Float32Array(e.inputBuffer.getChannelData(0));
        chunks.push(x);
        t += chunkSec;
        let s = 0;
        for (let i = 0; i < x.length; i++) s += x[i] * x[i];
        const rms = Math.sqrt(s / x.length);
        if (t < 0.25) floor = Math.min(floor, rms);
        const loud = Math.max(0.012, (floor === Infinity ? 0.004 : floor) * 3.5);
        onLevel(Math.min(1, rms / (loud * 4)));
        if (rms > loud) { loudRun++; quiet = 0; if (loudRun >= 2) started = true; } else { loudRun = 0; if (started) quiet += chunkSec; }
        if ((started && quiet > 0.6) || t > maxSeconds || (!started && t > 4)) finish();
      };
    });
  })();
  return { done, stop: () => stopNow() };
}

/** Play back what the learner said (from memory; it is never saved). */
function playBack(rec) {
  const ctx = audioCtx();
  const buf = ctx.createBuffer(1, rec.samples.length, rec.rate);
  buf.getChannelData(0).set(rec.samples);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start();
}

// ---------------------------------------------------------------- the picture: two pitch lines
const svgEl = (tag, attrs = {}) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
const W = 320, H = 180, TOP = 8;   // semitones shown above and below the speaker's middle
const yOf = (st) => H / 2 - (Math.max(-TOP, Math.min(TOP, st)) * (H / 2 - 12)) / TOP;
function pathOf(sh, lift = 0) {
  if (!sh) return '';
  const pts = sh.points.filter((p) => p.st != null);
  const x0 = pts[0].x, span = pts.at(-1).x - x0 || 1;
  let d = '', prev = null;
  for (const p of sh.points) {
    if (p.st == null) { prev = null; continue; }
    const x = 20 + ((p.x - x0) / span) * (W - 40), y = yOf(p.st + lift);
    d += `${prev ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    prev = p;
  }
  return d;
}
// Each voice is measured around its own middle, so for one syllable the picture lifts both lines to where the tone lives:
// first tone high, third tone low (the 5-level tone chart teachers use).
const LIFT = { 1: 3.5, 2: 0.5, 3: -2.5, 4: 1, 5: 0 };
export function pitchPicture(lift = 0) {
  // the lines stretch to fill the box (non-scaling strokes keep their width); the labels sit outside the drawing
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'pitch', role: 'img', 'aria-label': '声调线 tone lines' });
  for (const st of [TOP / 2, 0, -TOP / 2]) svg.append(svgEl('line', { x1: 12, x2: W - 12, y1: yOf(st), y2: yOf(st), class: 'grid', 'vector-effect': 'non-scaling-stroke' }));
  const model = svgEl('path', { class: 'model', 'vector-effect': 'non-scaling-stroke' });
  const clip = svgEl('clipPath', { id: 'reveal' });
  const wipe = svgEl('rect', { x: 0, y: 0, width: 0, height: H });
  clip.append(wipe);
  const you = svgEl('path', { class: 'you', 'vector-effect': 'non-scaling-stroke', 'clip-path': 'url(#reveal)' });
  svg.append(clip, model, you);
  const box = h('div.pitch-box', svg, h('span.axis.hi', '高 high'), h('span.axis.lo', '低 low'));
  box.setModel = (sh) => model.setAttribute('d', pathOf(sh, lift));
  box.setYou = (sh) => {
    you.setAttribute('d', pathOf(sh, lift));
    const t0 = performance.now(), quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = (t) => { const k = quick ? 1 : Math.min(1, (t - t0) / 1000); wipe.setAttribute('width', String(W * (1 - (1 - k) ** 2))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  return box;
}

// ---------------------------------------------------------------- what 小墨 says
const SAY = {
  start: () => ui('先|xiān 听|tīng ， 再|zài 说|shuō 。 让|ràng 你的|nǐ_de 线|xiàn 跟着|gēn_zhe 灰色的|huī_sè_de 线|xiàn 走|zǒu 。', 'Listen, then say it. Try to make your line follow the grey one.', { size: '' }),
  now: () => ui('说|shuō 吧|ba ！', 'Speak now!', { size: '' }),
  3: () => ui('声调|shēng_diào 很|hěn 准|zhǔn ！', 'Your tone matches!', { size: '' }),
  2: () => ui('很|hěn 接近|jiē_jìn 了|le ！', 'Very close!', { size: '' }),
  1: () => ui('再|zài 试|shì 一次|yí_cì 。', 'Try once more.', { size: '' }),
  none: () => ui('我|wǒ 没|méi 听见|tīng_jiàn 。 靠近|kào_jìn 一点|yì_diǎn ， 大声|dà_shēng 一点|yì_diǎn 。', "I didn't hear you. Come a little closer and say it a little louder.", { size: '' }),
  noMic: () => ui('麦克风|mài_kè_fēng 用不了|yòng_bu_liǎo 。', 'The microphone is not available here. You can skip this step.', { size: '' }),
};
const HINT = {
  flat: () => ui('声音|shēng_yīn 要|yào 高高的|gāo_gāo_de ， 平平的|píng_píng_de 。', 'Keep your voice high and level, like singing one long note.'),
  rise: () => ui('声音|shēng_yīn 要|yào 往上|wǎng_shàng 走|zǒu 。', 'Let your voice go up, like asking "huh?"'),
  dip: () => ui('声音|shēng_yīn 先|xiān 低|dī 下去|xià_qù 。', 'Let your voice dip down low first.'),
  fall: () => ui('声音|shēng_yīn 要|yào 很快|hěn_kuài 地|de 落|luò 下来|xià_lái 。', 'Drop your voice quickly, like saying "Go!"'),
};
const HINT_FOR = { 1: 'flat', 2: 'rise', 3: 'dip', 4: 'fall' };
/** The learner's usual pitch (semitones), from their own attempts: it lets the judge use how high the voice sits. */
function baseline() {
  const list = me().voice?.semis || [];
  return list.length >= 4 ? [...list].sort((a, b) => a - b)[list.length >> 1] : null;
}
function noteVoice(sh) {
  const p = me();
  p.voice = p.voice || { semis: [] };
  p.voice.semis = [...p.voice.semis, Math.round(12 * Math.log2(sh.mid) * 10) / 10].slice(-30);
}
/** One syllable: which tone it sounded like. Longer words: how close the whole pitch line is to the model's. */
function grade(you, model, tones, syllables) {
  if (syllables === 1 && tones[0] >= 1 && tones[0] <= 4) {
    const j = judgeTone(you, { baseline: baseline(), model, target: tones[0] });
    noteVoice(you);
    const stars = starsFor(j, tones[0]);
    return { stars, heardTone: j?.tone ?? null, hint: stars < 3 ? HINT_FOR[tones[0]] : null };
  }
  const r = compare(model, you, { syllables }) || { stars: 2, distance: null };
  return { stars: r.stars, distance: r.distance, hint: null };
}
const starRow = (n) => h('div.stars', { 'aria-label': `${n} / 3` }, [1, 2, 3].map((i) => h(i <= n ? 'span.on' : 'span', '★')));

function remember(text, res, tries) {
  const p = me();
  p.speech = p.speech || {};
  const s = (p.speech[text] = p.speech[text] || { tries: 0, first: null, best: 0 });
  s.tries++;
  if (s.first == null) s.first = res.stars;
  s.best = Math.max(s.best, res.stars);
  s.last = res.stars;
  save();
  log('spoke', { text, stars: res.stars, heardTone: res.heardTone ?? null, distance: res.distance ?? null, hint: res.hint || null, attempt: tries });
}

/**
 * The say-it activity in a two-panel frame d. Resolves { tries, best } (best 0 if skipped or no microphone).
 * text: what to say (the character, or a word); pinyin: shown under it.
 */
export async function sayIt(d, text, { pinyin = C.chars[text]?.pinyin || '', maxTries = 3 } = {}) {
  const tones = tonesOf(pinyin);
  const syllables = [...text].length;
  const picture = pitchPicture(syllables === 1 ? LIFT[tones[0]] : 0);
  d.pic.replaceChildren(h('div.say-pic', h('div.say-word', gbox(text.length === 1 ? text : [...text][0], { colored: true }), syllables > 1 ? h('div.say-text', text) : null,
    h('div.say-py', pinyin)), picture, h('div.say-key', h('span.k-model', '老师 model'), h('span.k-you', '你 you'))));
  const g = guide(SAY.start());
  const extra = h('div');
  const actions = h('div.actions');
  d.talk.replaceChildren(g, extra, actions);
  const model = await modelShape(text);
  picture.setModel(model);
  say(text);

  let tries = 0, best = 0, last = null;
  return new Promise((resolve) => {
    const finish = () => { hush(); resolve({ tries, best }); };
    const listen = h('button.btn.ghost.round', { 'aria-label': '听 Listen', onclick: () => say(text) }, icon('sound'));
    const mine = h('button.btn.ghost.round', { 'aria-label': '听我的 Hear myself', disabled: true, onclick: () => last && playBack(last) }, icon('play'));
    const mic = h('button.btn.mic', { onclick: () => go() }, icon('mic'), ui('说|shuō', 'Say it'));
    const next = h('button.btn.ghost', { onclick: () => { sfx('tap'); finish(); } }, ui('跳过|tiào_guò', 'Skip'));
    actions.replaceChildren(listen, mine, mic, next);
    let rec = null;
    async function go() {
      if (rec) { rec.stop(); return; }                     // a second tap stops early
      hush();
      sfx('tap');
      g.querySelector('.bubble').replaceChildren(SAY.now());
      extra.replaceChildren(h('div.meter', h('i')));
      const bar = extra.querySelector('.meter i');
      mic.classList.add('listening');
      try {
        rec = record({ maxSeconds: 1.6 + syllables * 0.9, onLevel: (v) => { bar.style.width = `${Math.round(v * 100)}%`; } });
        last = await rec.done;
      } catch (err) {
        rec = null;
        mic.classList.remove('listening');
        g.querySelector('.bubble').replaceChildren(SAY.noMic());
        extra.replaceChildren(h('p.muted', err?.name === 'NotAllowedError' ? 'The browser was not allowed to use the microphone. Allow it in the browser settings to use this step.' : 'This device or browser did not give the app a microphone.'));
        mic.disabled = true;
        next.replaceChildren(ui('继续|jì_xù', 'Next'));
        log('micUnavailable', { reason: err?.name || 'unknown' });
        return;
      }
      rec = null;
      mic.classList.remove('listening');
      mine.disabled = false;
      const you = last.heard ? shape(pitchTrack(last.samples, last.rate)) : null;
      if (!you) {
        g.querySelector('.bubble').replaceChildren(SAY.none());
        g.react(false);
        extra.replaceChildren();
        return;                                              // not counted as a try
      }
      tries++;
      picture.setYou(you);
      const res = grade(you, model, tones, syllables);
      best = Math.max(best, res.stars);
      remember(text, res, tries);
      g.querySelector('.bubble').replaceChildren(SAY[res.stars]());
      g.react(res.stars >= 2);
      sfx(res.stars >= 2 ? 'right' : 'wrong');
      extra.replaceChildren(starRow(res.stars), res.hint ? h('div.say-hint', HINT[res.hint]()) : null);
      next.replaceChildren(ui('继续|jì_xù', 'Next'));
      next.classList.toggle('ghost', !(res.stars === 3 || tries >= maxTries));
      if (tries >= maxTries) mic.classList.add('ghost');
    }
  });
}
