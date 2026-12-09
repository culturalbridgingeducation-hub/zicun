// Pitch and tone, worked out on the device. No sound ever leaves it.
// pitchTrack: the voice's pitch every 10 ms (YIN). shape: the voiced part, in semitones around the speaker's own
// middle, so a child and an adult can be compared. compare: how close a learner's tone shape is to the model's.
// Pure functions with no page or DOM, so tools/test_pitch.mjs can run them in Node.

const RATE = 16000;
const HOP = RATE / 100;            // 10 ms
const WIN = 400;                   // 25 ms
const MIN_F = 70, MAX_F = 700;     // grown-up men to small children

/** Mix down to about 16 kHz (averaging, which also takes off the hiss above the voice). */
function downsample(x, rate) {
  const k = Math.max(1, Math.round(rate / RATE));
  const out = new Float32Array(Math.floor(x.length / k));
  for (let i = 0; i < out.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; out[i] = s / k; }
  return { y: out, rate: rate / k };
}

/** [{ t, f, rms }] every 10 ms; f is 0 where there is no clear voice. */
export function pitchTrack(samples, sampleRate) {
  const { y, rate } = downsample(samples, sampleRate);
  const tauMin = Math.floor(rate / MAX_F), tauMax = Math.ceil(rate / MIN_F);
  const hop = Math.round(rate / 100);
  const d = new Float32Array(tauMax + 1);
  const frames = [];
  for (let start = 0; start + WIN + tauMax < y.length; start += hop) {
    let e = 0;
    for (let j = 0; j < WIN; j++) e += y[start + j] * y[start + j];
    const rms = Math.sqrt(e / WIN);
    // YIN: difference function, then cumulative-mean normalised
    let sum = 0, best = -1, bestVal = 1;
    d[0] = 1;
    for (let tau = 1; tau <= tauMax; tau++) {
      let s = 0;
      for (let j = 0; j < WIN; j++) { const v = y[start + j] - y[start + j + tau]; s += v * v; }
      sum += s;
      d[tau] = sum > 0 ? (s * tau) / sum : 1;
    }
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (d[tau] < 0.15) { while (tau + 1 <= tauMax && d[tau + 1] < d[tau]) tau++; best = tau; bestVal = d[tau]; break; }
    }
    if (best < 0) {                       // no dip under the threshold: take the deepest, if it is fairly clear
      for (let tau = tauMin; tau <= tauMax; tau++) if (d[tau] < bestVal) { bestVal = d[tau]; best = tau; }
      if (bestVal > 0.3) best = -1;
    }
    let f = 0;
    if (best > 0) {
      const a = d[best - 1] ?? d[best], b = d[best], c = d[best + 1] ?? d[best];
      const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
      f = rate / (best + (Math.abs(shift) < 1 ? shift : 0));
    }
    frames.push({ t: start / rate, f, rms, clarity: 1 - bestVal });
  }
  // quiet frames are not voice, whatever the pitch finder says
  const loud = Math.max(...frames.map((fr) => fr.rms), 1e-9);
  for (const fr of frames) if (fr.rms < loud * 0.12 || fr.rms < 0.004) fr.f = 0;
  return frames;
}

const median = (list) => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/**
 * The voiced stretch as semitones around the speaker's middle pitch.
 * Returns { points: [{ x 0–1, st | null }], runs, mid (Hz), seconds } or null if nothing voiced was heard.
 * x runs from the first to the last voiced moment, so a slow and a quick speaker line up.
 */
export function shape(frames) {
  let first = frames.findIndex((fr) => fr.f > 0);
  if (first < 0) return null;
  let last = frames.length - 1;
  while (frames[last].f <= 0) last--;
  let part = frames.slice(first, last + 1).map((fr) => fr.f);
  // remove lone blips, then fill gaps shorter than 60 ms
  part = part.map((f, i) => (f > 0 && !(part[i - 1] > 0) && !(part[i + 1] > 0) ? 0 : f));
  for (let i = 0; i < part.length; i++) {
    if (part[i] > 0) continue;
    let j = i; while (j < part.length && !(part[j] > 0)) j++;
    if (i > 0 && j < part.length && j - i <= 6) for (let k = i; k < j; k++) part[k] = part[i - 1] + ((part[j] - part[i - 1]) * (k - i + 1)) / (j - i + 1);
    i = j;
  }
  const voiced = part.filter((f) => f > 0);
  if (voiced.length < 8) return null;               // under 80 ms: not enough to judge
  const mid = median(voiced);
  let st = part.map((f) => (f > 0 ? 12 * Math.log2(f / mid) : null));
  // octave slips: a jump of about 12 semitones from the local middle is the finder's mistake, not the voice
  st = st.map((v, i) => {
    if (v == null) return v;
    const near = median(st.slice(Math.max(0, i - 5), i + 6).filter((u) => u != null));
    if (v - near > 8) return v - 12;
    if (near - v > 8) return v + 12;
    return v;
  });
  // smooth with a 5-point median, which keeps real turns but takes off jitter
  st = st.map((v, i) => (v == null ? v : median(st.slice(Math.max(0, i - 2), i + 3).filter((u) => u != null))));
  // the first and last 30 ms of each voiced run are the throat starting and stopping: leave them out
  const runs = [];
  for (let i = 0; i < st.length; i++) {
    if (st[i] == null) continue;
    let j = i; while (j < st.length && st[j] != null) j++;
    runs.push([i, j]);
    if (j - i > 10) { st[i] = st[i + 1] = st[i + 2] = null; st[j - 1] = st[j - 2] = st[j - 3] = null; }
    i = j;
  }
  const n = st.length;
  const points = st.map((v, i) => ({ x: n > 1 ? i / (n - 1) : 0, st: v }));
  const keep = points.filter((p) => p.st != null);
  if (keep.length < 5) return null;
  // centre on the middle of the kept part
  const c = median(keep.map((p) => p.st));
  for (const p of keep) p.st -= c;
  return { points, runs: runs.length, mid, seconds: n / 100 };
}

/** The curve at n evenly spaced places (gaps filled from neighbours). */
export function resample(sh, n) {
  const pts = sh.points.filter((p) => p.st != null);
  const x0 = pts[0].x, x1 = pts.at(-1).x;
  const out = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / (n - 1);
    while (k < pts.length - 2 && pts[k + 1].x < x) k++;
    const a = pts[k], b = pts[k + 1] || a;
    const t = b.x > a.x ? Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x))) : 0;
    out.push(a.st + (b.st - a.st) * t);
  }
  return out;
}

/** Simple features of a one-syllable tone: how it starts and ends, how far it moves, where its lowest point is. */
export function features(sh) {
  const v = resample(sh, 20);
  const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const start = avg(v.slice(0, 4)), end = avg(v.slice(-4)), mid = avg(v.slice(8, 12));
  const lo = Math.min(...v), hi = Math.max(...v);
  return { start, end, mid, rise: end - start, range: hi - lo, lowAt: v.indexOf(lo) / 19, dip: Math.min(start, end) - lo };
}

/** Dynamic time warping distance between two curves (semitones, mean over the path), allowing a modest stretch. */
function dtw(a, b) {
  const n = a.length, m = b.length, band = Math.ceil(Math.max(n, m) * 0.25);
  const D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity));
  const L = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  D[0][0] = 0;
  for (let i = 1; i <= n; i++) {
    const jc = Math.round((i * m) / n);
    for (let j = Math.max(1, jc - band); j <= Math.min(m, jc + band); j++) {
      const cost = Math.abs(a[i - 1] - b[j - 1]);
      let best = D[i - 1][j - 1], len = L[i - 1][j - 1];
      if (D[i - 1][j] < best) { best = D[i - 1][j]; len = L[i - 1][j]; }
      if (D[i][j - 1] < best) { best = D[i][j - 1]; len = L[i][j - 1]; }
      D[i][j] = best + cost; L[i][j] = len + 1;
    }
  }
  return D[n][m] / Math.max(1, L[n][m]);
}

/**
 * How close the learner's tone shape is to the model's.
 * Learners often move their voice less than the model, so the learner's curve may be stretched up to 1.6× before comparing
 * (but a flat voice stays flat). Returns { distance (semitones), stars 1–3, scale } or null if either is missing.
 */
export function compare(model, you, { syllables = 1 } = {}) {
  if (!model || !you) return null;
  const N = 24 * syllables;
  const a = resample(model, N), b = resample(you, N);
  const centre = (v) => { const m = v.reduce((s, x) => s + x, 0) / v.length; return v.map((x) => x - m); };
  const ca = centre(a), cb = centre(b);
  let best = { distance: Infinity, scale: 1 };
  for (const s of [0.8, 1, 1.2, 1.4, 1.6]) {
    const dist = syllables > 1 ? dtw(ca, cb.map((x) => x * s)) : ca.reduce((t, x, i) => t + Math.abs(x - cb[i] * s), 0) / N;
    if (dist < best.distance) best = { distance: dist, scale: s };
  }
  const d = best.distance;
  return { distance: Math.round(d * 100) / 100, scale: best.scale, stars: d <= GOOD ? 3 : d <= CLOSE ? 2 : 1 };
}
export const GOOD = 1.6, CLOSE = 2.6;

/** The tone number (1–4, 5 for neutral) of each syllable in a pinyin string. */
export function tonesOf(pinyin) {
  const marks = { 1: 'āēīōūǖ', 2: 'áéíóúǘ', 3: 'ǎěǐǒǔǚ', 4: 'àèìòùǜ' };
  return pinyin.trim().split(/\s+/).map((syl) => {
    for (const [t, set] of Object.entries(marks)) if ([...syl].some((c) => set.includes(c))) return Number(t);
    return 5;
  });
}

/**
 * A plain hint for one syllable when the shape is off: what the voice did, against what the tone wants.
 * Returns a key: 'flat' | 'rise' | 'dip' | 'fall' | null (nothing clear to say).
 */
export function toneHint(tone, sh) {
  if (!sh) return null;
  const f = features(sh);
  if (tone === 1 && f.range > 2.5) return 'flat';
  if (tone === 2 && f.rise < 1.5) return 'rise';
  if (tone === 3 && f.dip < 1 && f.rise > -2.5) return 'dip';
  if (tone === 4 && f.rise > -2.5) return 'fall';
  return null;
}

// ---------------------------------------------------------------- which of the four tones was said
// Learned patterns (tone-templates.js) work better than a single model recording: the app's voice says some tones
// differently from most speakers (its third tone falls and stays low), and one recording can't show the range of right answers.
import { TONES } from './tone-templates.js';
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

/**
 * Judges one syllable. baseline: the speaker's usual pitch in semitones (12·log2 Hz), once known; it adds how high
 * the voice sits, which tells first tone from third best. Returns { tone, d: { 1..4: distance } }.
 */
export function judgeTone(sh, { baseline = null, templates = TONES, model = null, target = null } = {}) {
  if (!sh || !templates) return null;
  const n = templates[1].c.length;
  const centred = (x) => { const v = resample(x, n); const m = mean(v); return v.map((y) => y - m); };
  const c = centred(sh);
  const dist = (ref) => { let best = Infinity; for (const s of [0.7, 1, 1.4]) best = Math.min(best, Math.sqrt(mean(c.map((x, k) => (x * s - ref[k]) ** 2)))); return best; };
  const height = (t) => (baseline != null ? Math.abs(12 * Math.log2(sh.mid) - baseline - templates[t].reg) * 0.35 : 0);
  const d = {};
  for (const t of [1, 2, 3, 4]) d[t] = dist(templates[t].c) + height(t);
  // copying the model recording is right too, even where the model says the tone in a less usual way
  if (model && d[target] != null) d[target] = Math.min(d[target], dist(centred(model)) + height(target));
  const tone = Number(Object.keys(d).reduce((a, b) => (d[a] <= d[b] ? a : b)));
  return { tone, d };
}

/** Stars for a judged syllable against the tone it should be: 3 clearly that tone, 2 nearly, 1 another tone. */
export function starsFor(j, target) {
  if (!j || !(target in j.d)) return 2;
  const other = Math.min(...[1, 2, 3, 4].filter((t) => t !== target).map((t) => j.d[t]));
  const margin = j.d[target] - other;
  return margin <= -MARGIN3 ? 3 : margin <= MARGIN2 ? 2 : 1;
}
export const MARGIN3 = 0.25, MARGIN2 = 0.3;
