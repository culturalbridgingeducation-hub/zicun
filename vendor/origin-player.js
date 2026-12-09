// 字村 · radical morph player.  No dependencies.
//
//   colour picture → key lines traced over it → ancient script forms → the modern character → side form and family
//
//   const player = createOriginPlayer(svgElement, def, { base, family }, { onStage, onPosition })
//   player.seek(2.5)     draw any moment: 2 is view 2 at rest, 2.5 is halfway through the change into view 3
//   player.play()  player.next()  player.prev()  player.goTo(3)  player.stop()  player.destroy()
//   (the whole interface is described above createOriginPlayer; tools/art/origin-preview.mjs is a complete example)
//
// `def` is one radical definition (the format is described at the top of art/origins.js), `base` is the Hanzi Writer
// data of the radical's base character and `family` is [{ char, data }] for its three characters.
//
// How it works
//   • Every line of every stage is resampled to the same K points, so a line morphs point by point.
//   • A change never just slides points along straight paths. Each line first turns as a whole by the angle that best
//     carries its old shape onto its new one, so a line that swings round keeps its length instead of folding up, and
//     a stage marked `turn` rotates the whole figure about a pivot. Line ends that touch before and after a change
//     are held together during it, so a closed shape stays closed while its lines move one after another.
//   • A line that a stage does not draw hides inside its parent line (def.parents) or shrinks to a dot, so every line
//     exists in every stage and can always be morphed; hidden lines are simply not painted.
//   • A line is drawn as a filled ribbon: a centre-line plus a half-width at each point, with smooth Bézier edges.
//     Each script has its own "hand" (HANDS below): knife-cut oracle bone, thick cast bronze, even seal, and brush.
//     Widths, corners and tips blend with the points.
//   • The change into the modern character ends with ink blooming: each centre-line, now lying on the median of its
//     real stroke, swells until it floods the stroke's true outline (the ribbon is clipped by that outline).
//   • draw(position) is a pure function of the position: it works out the whole picture from that one number and
//     never looks at what was shown before. play / next / prev / goTo only move the position over time.
//   • All SVG nodes are made once. A frame only sets attributes, and only those whose value changed. Nothing in a
//     frame reads layout.
//
//   • The setting: behind the lines is what each script was written on (tortoise shell, a bronze vessel, stone or
//     bamboo, rice paper with a 田字格), cross-fading as the stage changes; the lines take the colour that suits it.
//     Every view also carries a plain-language age ("大约3300年前") for the app to show.
//   • The story: def.script ties each sentence of the origin story to a view and to the lines it is about.
//     line(n) plays on to that view and points at those lines in warm red.  Pointing is the one thing that is not
//     part of draw(position): any other command clears it.
//   • The ending: the whole character becomes its side form, and a copy of the radical flies into each family
//     character.  A copy lifts off as an exact copy of the shape it leaves, in a colour of its own (warm red on the way
//     to the side form, teal on the way into a family character) and with a shadow under it, so it is never mistaken for
//     part of the black shape underneath; it stops in the open and only there changes shape, drawn as its strokes
//     (ribbons along the real medians, as wide as the real strokes), so each stroke of the shape that left visibly
//     becomes a stroke of the shape that lands; then it lands as the real outline.
//   • Every character is drawn at GLYPH (88%) of its square, so no stroke touches the frame of its 田字格.
//
// Layers of the <svg>, back to front:  <defs> (one clip path per modern stroke) · paper · backdrops · picture ·
// 田字格 · family (squares, arrow, the three characters) · the dark edge of the lines (only while pale and dark swap) ·
// ink (the lines) · the copies that fly (each with its shadow) · pointing frames.
//
// The player styles its own nodes with presentation attributes only (fill="…", opacity="…").  Any CSS rule of the page
// that matches them (svg path { fill: … }) therefore wins: keep such rules away from the player's <svg>.

const K = 36;                       // points along every line
const GLYPH = 0.88;                 // a character fills this share of its square, so no stroke touches the 田字格 frame
const HZ = (300 / 1024) * GLYPH;    // Hanzi Writer units → our 300 box…
const HZ_OFF = 150 * (1 - GLYPH);   // …with the same margin on every side
const HZ_PLACE = `translate(${HZ_OFF},${HZ_OFF}) scale(${HZ},${-HZ}) translate(0,-900)`;
const NS = 'http://www.w3.org/2000/svg';
const INK = '#2b2a28', TEAL = '#2a7f7b';   // TEAL means "the meaning part" everywhere in the app

// ---------------------------------------------------------------------------------------------------------------
// Timing.  A change from one view to the next is described over f = 0..1; these say what happens when.
// ---------------------------------------------------------------------------------------------------------------
const MS = { trace: 1300, traceLine: 280, morph: 1700, turn: 1600, modern: 3600, form: 3400, family: 5600 };   // length of each kind of change
                                    // (tracing: 1300 + 280 for every line traced, between 1900 and 3400)
const FAST = 260, BACK = 520;       // ms per view when skipping forward, and when stepping back
const DIM = 0.3;                    // how much of the picture stays under the traced lines
const STAGGER = 0.28;               // share of a change by which the last line starts after the first
const MOVE_END = 0.56;              // change into the modern character: lines reach their strokes by here…
const SWEEP = 1.3;                  // …then ink blooms; larger = the swelling travels more visibly along the stroke
const BLOOM_SHARE = 0.44;           // share of the bloom time that one stroke takes (strokes overlap, in writing order)
const JOIN = 4.5;                   // line ends this close to each other count as touching
const PULL_REACH = 0.6;             // share of a line that bends when its end is held to a joint
const SMOOTH_JOIN = 40;             // two flowing lines that meet end to end and turn by less than this (degrees) join as one curve
const FLIP = 135;                   // a line that would have to turn further than this (degrees) is read from its other end instead
const DOT_GROW = 0.3;               // a line growing out of nothing is at its full width this early (it never shows as a hairline)

/** The four hands.  Sizes are in box units; `ends` and `swell` are shares of the full width.
 *  width  full width at the fattest place        taper  how far from each loose end the stroke reaches full width
 *  ends   width at a loose end (with taper)      swell  how much thinner a loose end is than the middle
 *  notch  thinning at each corner of a carved line      point 0 = round tips, 1 = sharp tips;  tip = their length
 *  An end that touches the end of another line is not loose: it counts as a corner and gets a round tip. */
export const HANDS = {
  trace:  { width: 6.6, ends: 1,    taper: 0,  swell: 0,    notch: 0,    point: 0, tip: 1 },   // felt pen over the picture
  oracle: { width: 4.6, ends: 0.2,  taper: 26, swell: 0,    notch: 0.4,  point: 1, tip: 3 },   // 甲骨文: thin, straight, knife-cut
  bronze: { width: 8.6, ends: 1,    taper: 0,  swell: 0.2,  notch: 0,    point: 0, tip: 1 },   // 金文: thick, soft, swelling
  seal:   { width: 5.6, ends: 1,    taper: 0,  swell: 0,    notch: 0,    point: 0, tip: 1 },   // 小篆: perfectly even, round ends
};
const BRUSH_LINE = 9;               // widest the bare centre-line of a modern stroke gets before it blooms

// ---------------------------------------------------------------------------------------------------------------
// Small maths
// ---------------------------------------------------------------------------------------------------------------
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
/** where t sits inside the window a..b, as 0..1 */
const within = (t, a, b) => clamp01((t - a) / (b - a));
const smooth = (t) => t * t * (3 - 2 * t);
/** the easing of every change: a soft start and a longer, gentler landing */
const settle = (t) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const a = Math.pow(t, 1.7), b = Math.pow(1 - t, 2.5);
  return a / (a + b);
};
/** a turn swings a few degrees too far and comes back, like something standing up */
const swing = (t) => settle(t) + 1.2 * t * t * t * Math.pow(1 - clamp01(t), 1.5);
/** ink spreading: quick at first, slowing as it reaches the edge */
const spread = (t) => 1 - Math.pow(1 - smooth(t), 1.6);
const toBox = ([x, y]) => [HZ_OFF + x * HZ, HZ_OFF + (900 - y) * HZ];
const fx = (v) => Math.round(v * 100) / 100;

// ---------------------------------------------------------------------------------------------------------------
// Lines as lists of points (used once, when a definition is prepared)
// ---------------------------------------------------------------------------------------------------------------
function lengths(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return acc;
}
/** length of a prepared line (2K numbers) */
function lengthOf(P) {
  let s = 0;
  for (let i = 2; i < P.length; i += 2) s += Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]);
  return s;
}

/** K points evenly spaced along a polyline, between fractions t0 and t1 of its length (t0 > t1 runs backwards) */
function sample(pts, t0 = 0, t1 = 1) {
  const acc = lengths(pts), total = acc[acc.length - 1], out = new Float64Array(2 * K), end = pts.length - 1;
  for (let i = 0; i < K; i++) {
    const d = lerp(t0, t1, i / (K - 1)) * total;
    let seg = 1;
    while (seg < end && acc[seg] < d) seg++;
    const a = pts[seg - 1], b = pts[Math.min(seg, end)], len = acc[Math.min(seg, end)] - acc[seg - 1];
    const u = len ? (d - acc[seg - 1]) / len : 0;
    out[2 * i] = lerp(a[0], b[0], u); out[2 * i + 1] = lerp(a[1], b[1], u);
  }
  return out;
}

/** K points along a carved (straight-sided) line, with one point exactly on every corner so corners stay crisp */
function sampleCorners(pts) {
  const acc = lengths(pts), total = acc[acc.length - 1], n = pts.length;
  if (!total || n > K) return { P: sample(pts), corners: [] };
  const at = pts.map((_, v) => Math.round((acc[v] / total) * (K - 1)));
  for (let v = 1; v < n; v++) if (at[v] <= at[v - 1]) at[v] = at[v - 1] + 1;
  at[n - 1] = K - 1;
  for (let v = n - 2; v >= 0; v--) if (at[v] >= at[v + 1]) at[v] = at[v + 1] - 1;
  const P = new Float64Array(2 * K);
  for (let v = 0; v < n - 1; v++) {
    for (let i = at[v]; i <= at[v + 1]; i++) {
      const u = (i - at[v]) / (at[v + 1] - at[v]);
      P[2 * i] = lerp(pts[v][0], pts[v + 1][0], u);
      P[2 * i + 1] = lerp(pts[v][1], pts[v + 1][1], u);
    }
  }
  return { P, corners: at.slice(1, -1) };
}

/** a smooth curve through the given points (centripetal Catmull-Rom: no loops or bulges where points are unevenly spaced) */
function curve(pts, seg = 12, before = null, after = null) {
  const p = pts.filter((q, i) => !i || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 1e-6);
  if (p.length < 3 && !(p.length === 2 && (before || after))) return p.length > 1 ? p : pts;
  const n = p.length, out = [];
  const mirror = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1]];
  const gapOf = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]));
  for (let i = 0; i < n - 1; i++) {
    // (before / after: the point beside this end on the line it joins smoothly, so both run through the join as one curve)
    const p0 = i ? p[i - 1] : before || mirror(p[0], p[1]), p1 = p[i], p2 = p[i + 1], p3 = i + 2 < n ? p[i + 2] : after || mirror(p[n - 1], p[n - 2]);
    const d1 = gapOf(p0, p1), d2 = gapOf(p1, p2), d3 = gapOf(p2, p3);
    const m1 = [0, 1].map((c) => d2 * ((p1[c] - p0[c]) / d1 - (p2[c] - p0[c]) / (d1 + d2)) + p2[c] - p1[c]);
    const m2 = [0, 1].map((c) => d2 * ((p3[c] - p2[c]) / d3 - (p3[c] - p1[c]) / (d2 + d3)) + p2[c] - p1[c]);
    for (let j = 0; j < seg; j++) {
      const t = j / seg, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((c) => (2 * t3 - 3 * t2 + 1) * p1[c] + (t3 - 2 * t2 + t) * m1[c] + (3 * t2 - 2 * t3) * p2[c] + (t3 - t2) * m2[c]));
    }
  }
  out.push(p[n - 1]);
  return out;
}

/** Round the corners of a stroke's median so its bare line is not angular. Real corners (横折) are only eased a little. */
function soften(pts) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], p = pts[i], b = pts[i + 1];
    const la = Math.hypot(p[0] - a[0], p[1] - a[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    if (!la || !lb) continue;
    const cos = ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) / (la * lb);
    const cut = Math.min(Math.min(la, lb) * 0.45, cos < 0.55 ? 5 : 1e9);
    const s = [p[0] + ((a[0] - p[0]) / la) * cut, p[1] + ((a[1] - p[1]) / la) * cut];
    const e = [p[0] + ((b[0] - p[0]) / lb) * cut, p[1] + ((b[1] - p[1]) / lb) * cut];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const pairs = (P) => Array.from({ length: P.length / 2 }, (_, i) => [P[2 * i], P[2 * i + 1]]);
/** how far apart two lines are, point for point (rev: the second one read from its other end) */
const gap = (A, B, rev) => {
  let s = 0;
  for (let i = 0; i < K; i++) { const j = rev ? K - 1 - i : i; s += Math.hypot(A[2 * i] - B[2 * j], A[2 * i + 1] - B[2 * j + 1]); }
  return s;
};
/** a line moved so that its middle is at (0, 0) */
const centred = (P) => {
  let cx = 0, cy = 0;
  for (let i = 0; i < K; i++) { cx += P[2 * i] / K; cy += P[2 * i + 1] / K; }
  return Float64Array.from(P, (v, i) => v - (i % 2 ? cy : cx));
};
/** true when two lines lie on top of each other all along (two lines that become one stroke do) */
const together = (A, B) => Math.min(gap(A, B, false), gap(A, B, true)) / K < 1.5;
function turned(P, deg, cx, cy) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), out = new Float64Array(P.length);
  for (let i = 0; i < P.length; i += 2) {
    const x = P[i] - cx, y = P[i + 1] - cy;
    out[i] = cx + x * c - y * s; out[i + 1] = cy + x * s + y * c;
  }
  return out;
}

/** one line of a stage: plain [[x, y], …] or { pts, sharp, weight }.  flow: 0 = straight carved pieces, 1 = a flowing curve */
const isPair = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const pointsOf = (spec) => ((Array.isArray(spec) ? spec : spec && spec.pts) || []).filter(isPair);
const sharpOf = (spec, sharpStage) => (Array.isArray(spec) || !spec || spec.sharp === undefined ? !!sharpStage : !!spec.sharp);

/**
 * Where two flowing lines of a stage meet end to end and carry on in nearly the same direction (the two halves of a
 * ring, an outline drawn as two or three lines), they are drawn as one curve through the join: no corner, no kink.
 * Returns { id: { before, after } }: for the line's first / last end, the point beside that end on the line it joins.
 * Carved (sharp) lines, dots, and ends where three lines meet or the turn is sharper than SMOOTH_JOIN keep their corner.
 */
function smoothJoins(lines, sharpStage) {
  const ends = [], out = {};
  for (const id in lines || {}) {
    const pts = pointsOf(lines[id]).filter((q, i, all) => !i || Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > 1e-6);
    if (pts.length < 2 || sharpOf(lines[id], sharpStage) || lengths(pts)[pts.length - 1] < 4 * JOIN) continue;
    ends.push({ id, last: false, at: pts[0], next: pts[1] }, { id, last: true, at: pts[pts.length - 1], next: pts[pts.length - 2] });
  }
  /** how far the path turns going along a into the join and out along b, in degrees */
  const turn = (a, b) => {
    const ux = a.at[0] - a.next[0], uy = a.at[1] - a.next[1], vx = b.next[0] - b.at[0], vy = b.next[1] - b.at[1];
    return (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1)))) * 180) / Math.PI;
  };
  const best = ends.map((a) => {
    let pick = -1, least = SMOOTH_JOIN;
    ends.forEach((b, k) => {
      if (b === a || Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > JOIN) return;
      const t = turn(a, b);
      if (t < least) { least = t; pick = k; }
    });
    return pick;
  });
  ends.forEach((a, k) => {
    if (best[k] < 0 || best[best[k]] !== k) return;         // only when each is the other's best continuation
    (out[a.id] = out[a.id] || {})[a.last ? 'after' : 'before'] = ends[best[k]].next;
  });
  return out;
}

function lineOf(spec, sharpStage, join) {
  const plain = Array.isArray(spec);
  const pts = pointsOf(spec);
  if (!pts.length) return null;                           // nothing usable: the stage is treated as not having the line
  const sharp = sharpOf(spec, sharpStage);
  const got = sharp ? sampleCorners(pts) : { P: sample(curve(pts, 12, join && join.before, join && join.after)), corners: [] };
  const weight = !plain && Array.isArray(spec.weight) && spec.weight.length && spec.weight.every(isPair) ? spec.weight : null;
  return { P: got.P, corners: got.corners, weight, flow: sharp ? 0 : 1 };
}

/** the same line, drawn from its other end */
function flipped(line) {
  const P = new Float64Array(2 * K);
  for (let i = 0; i < K; i++) { P[2 * i] = line.P[2 * (K - 1 - i)]; P[2 * i + 1] = line.P[2 * (K - 1 - i) + 1]; }
  return Object.assign({}, line, {
    P,
    corners: (line.corners || []).map((c) => K - 1 - c).reverse(),
    weight: line.weight && line.weight.map(([u, m]) => [1 - u, m]).reverse(),
    along: line.along && [line.along[1], line.along[0]],
  });
}

/** value of a weight list [[u, multiplier], …] at fraction u of the line */
function weightAt(keys, u) {
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (u <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], smooth((u - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0] || 1)));
  }
  return keys[keys.length - 1][1];
}

/** For each line a stage draws: does its first / last point touch an end of another line (or its own other end, in a ring)? */
function touchingEnds(own) {
  const ids = Object.keys(own), out = {};
  const near = (P, n, Q, m) => Math.hypot(P[2 * n] - Q[2 * m], P[2 * n + 1] - Q[2 * m + 1]) <= JOIN;
  for (const id of ids) {
    const P = own[id].P, ring = lengthOf(P) > 4 * JOIN && near(P, 0, P, K - 1);
    out[id] = [0, K - 1].map((n) => ring || ids.some((other) => {
      const Q = own[other].P;
      return other !== id && !together(P, Q) && (near(P, n, Q, 0) || near(P, n, Q, K - 1));
    }));
  }
  return out;
}

/** half-width at each of the K points of a line, for a hand; touching = [first point touches, last point touches] */
function widthsOf(line, hand, touching) {
  const { P, corners, weight } = line, W = new Float64Array(K), acc = new Float64Array(K);
  for (let i = 1; i < K; i++) acc[i] = acc[i - 1] + Math.hypot(P[2 * i] - P[2 * i - 2], P[2 * i + 1] - P[2 * i - 1]);
  const L = acc[K - 1], reach = Math.min(hand.taper, L / 2);
  const notch = (d) => 1 - hand.notch * (1 - smooth(clamp01(d / 9)));
  for (let i = 0; i < K; i++) {
    const s = acc[i], u = L ? s / L : 0.5, last = s > L - s, near = last ? L - s : s;
    let m = 1;
    if (touching[last ? 1 : 0]) { if (hand.notch) m *= notch(near); }       // an end that meets another line is a corner
    else {
      if (reach > 0) m *= lerp(hand.ends, 1, smooth(clamp01(near / reach)));
      if (hand.swell) m *= 1 - hand.swell * (1 - Math.sin(Math.PI * u));
    }
    if (hand.notch) for (const c of corners) m *= notch(Math.abs(s - acc[c]));
    if (weight) m *= weightAt(weight, u);
    W[i] = (hand.width / 2) * m;
  }
  return W;
}

function handOf(st, prev) {
  const name = typeof st.hand === 'string' ? st.hand : st.kind === 'picture' ? 'trace' : st.kind;
  let hand = HANDS[name] || (prev ? prev.hand : HANDS.seal);
  if (st.hand && typeof st.hand === 'object') {           // a hand of its own: only real numbers are taken from it
    hand = Object.assign({}, HANDS.seal);
    for (const k in HANDS.seal) if (Number.isFinite(+st.hand[k]) && st.hand[k] !== null && st.hand[k] !== '') hand[k] = +st.hand[k];
  }
  if (Number.isFinite(+st.width) && +st.width > 0) hand = Object.assign({}, hand, { width: +st.width });
  return hand;
}

/** a fraction 0…1 from a definition; anything that is not a number counts as `d` */
const f01 = (t, d) => clamp01(t !== null && t !== '' && Number.isFinite(+t) ? +t : d);

// ---------------------------------------------------------------------------------------------------------------
// The real brush strokes: outlines, how much room the centre-line has, and how wide it must grow to flood them
// ---------------------------------------------------------------------------------------------------------------
const TOKENS = /[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g;

/** A Hanzi Writer outline path as closed rings of points in box units (null if it uses a command we do not know). */
function ringsOf(d) {
  const tok = d.match(TOKENS) || [], rings = [];
  let ring = null, x = 0, y = 0, i = 0;
  const num = () => +tok[i++];
  const steps = (...lens) => Math.max(2, Math.ceil(lens.reduce((a, b) => a + b) / 12));   // a point about every 3.5 box units
  /** add a piece that ends at (nx, ny), as n short straight steps along f(0…1) */
  const piece = (nx, ny, n, f) => {
    for (let j = 1; j < n; j++) ring.push(toBox(f(j / n)));
    ring.push(toBox([nx, ny]));
    x = nx; y = ny;
  };
  while (i < tok.length) {
    const c = tok[i++];
    if (c === 'M') { x = num(); y = num(); ring = [toBox([x, y])]; rings.push(ring); }
    else if (c === 'L') {
      const x0 = x, y0 = y, nx = num(), ny = num();
      piece(nx, ny, steps(Math.hypot(nx - x0, ny - y0)), (t) => [lerp(x0, nx, t), lerp(y0, ny, t)]);
    } else if (c === 'Q') {
      const x0 = x, y0 = y, x1 = num(), y1 = num(), nx = num(), ny = num();
      piece(nx, ny, steps(Math.hypot(x1 - x0, y1 - y0), Math.hypot(nx - x1, ny - y1)), (t) => {
        const u = 1 - t;
        return [u * u * x0 + 2 * u * t * x1 + t * t * nx, u * u * y0 + 2 * u * t * y1 + t * t * ny];
      });
    } else if (c === 'C') {
      const x0 = x, y0 = y, x1 = num(), y1 = num(), x2 = num(), y2 = num(), nx = num(), ny = num();
      piece(nx, ny, steps(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x2 - x1, y2 - y1), Math.hypot(nx - x2, ny - y2)), (t) => {
        const u = 1 - t;
        return [u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * nx, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ny];
      });
    } else if (c !== 'Z' && c !== 'z') return null;
  }
  return rings.filter((r) => r.length > 2);
}

/** The same outline as path data in box units, so the finished stroke can be drawn without a clip (null as above). */
function boxPath(d) {
  const tok = d.match(TOKENS) || [];
  let out = '', i = 0;
  while (i < tok.length) {
    const c = tok[i++], n = c === 'M' || c === 'L' ? 1 : c === 'Q' ? 2 : c === 'C' ? 3 : c === 'Z' || c === 'z' ? 0 : -1;
    if (n < 0 || i + 2 * n > tok.length) return null;
    out += c;
    for (let k = 0; k < n; k++) { const q = toBox([+tok[i++], +tok[i++]]); out += fx(q[0]) + ' ' + fx(q[1]) + ' '; }
  }
  return out;
}

/**
 * For the lines that lie on one real stroke: `room` = how far each point is from the stroke's edge (0 if outside),
 * `cover` = the half-width at each point that floods the whole outline once every line on the stroke has grown to it.
 */
function fitStroke(rings, parts) {
  for (const part of parts) { part.room = new Float64Array(K); part.cover = new Float64Array(K); }
  if (!rings || !rings.length) { for (const part of parts) part.cover.fill(60); return; }
  for (const part of parts) {
    for (let i = 0; i < K; i++) {
      const x = part.P[2 * i], y = part.P[2 * i + 1];
      let best = 1e9, inside = false;
      for (const r of rings) {
        for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
          const ax = r[a][0], ay = r[a][1], bx = r[b][0], by = r[b][1], vx = bx - ax, vy = by - ay;
          const t = clamp01(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1));
          best = Math.min(best, Math.hypot(x - ax - vx * t, y - ay - vy * t));
          if (ay > y !== by > y && x < ax + ((y - ay) * vx) / vy) inside = !inside;
        }
      }
      part.room[i] = inside ? best : 0;
    }
  }
  // each point of the outline is looked after by the line point nearest to it
  for (const r of rings) {
    for (const q of r) {
      let best = 1e9, who = null, at = 0;
      for (const part of parts) {
        for (let i = 0; i < K; i++) {
          const d = Math.hypot(q[0] - part.P[2 * i], q[1] - part.P[2 * i + 1]);
          if (d < best) { best = d; who = part; at = i; }
        }
      }
      if (best > who.cover[at]) who.cover[at] = best;
    }
  }
  // widen each need over its neighbours, then even it out, so the ribbon swells smoothly
  for (const part of parts) {
    const need = Float64Array.from(part.cover, (v, i) => Math.max(v, part.room[i]));
    const wide = need.map((_, i) => Math.max(need[Math.max(0, i - 2)], need[Math.max(0, i - 1)], need[i], need[Math.min(K - 1, i + 1)], need[Math.min(K - 1, i + 2)]));
    for (let i = 0; i < K; i++) {
      let s = 0;
      for (let j = -2; j <= 2; j++) s += wide[Math.max(0, Math.min(K - 1, i + j))];
      part.cover[i] = Math.max(wide[i], s / 5) + 1.5;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// A change from one stage to the next: how each line turns, the order the lines move in, and which ends hold together
// ---------------------------------------------------------------------------------------------------------------
/**
 * How one line gets from shape A to shape B.  Its middle travels straight; around its middle the line turns by `th`
 * (the angle that best lays A over B), and what is left over is a plain point-by-point blend.  With th = 0 this is
 * exactly a straight-line morph.  The turn is only trusted when both shapes are real lines of comparable size
 * (a dot growing into a line must not spin) and B really looks like A turned (a V folding into a Λ is not a turn).
 */
function fit(A, B) {
  let ax = 0, ay = 0, bx = 0, by = 0, dot = 0, cross = 0, ra = 0, rb = 0;
  for (let i = 0; i < K; i++) { ax += A[2 * i] / K; ay += A[2 * i + 1] / K; bx += B[2 * i] / K; by += B[2 * i + 1] / K; }
  const a = new Float64Array(2 * K), b = new Float64Array(2 * K);
  for (let i = 0; i < K; i++) {
    const px = (a[2 * i] = A[2 * i] - ax), py = (a[2 * i + 1] = A[2 * i + 1] - ay), qx = B[2 * i] - bx, qy = B[2 * i + 1] - by;
    dot += px * qx + py * qy; cross += px * qy - py * qx; ra += px * px + py * py; rb += qx * qx + qy * qy;
  }
  let th = 0;
  if (ra > 1e-6 && rb > 1e-6) {
    const sizes = Math.sqrt(Math.min(ra, rb) / Math.max(ra, rb)), alike = Math.hypot(dot, cross) / Math.sqrt(ra * rb);
    th = Math.atan2(cross, dot) * smooth(within(sizes, 0.15, 0.4)) * smooth(within(alike, 0.5, 0.85));
  }
  const c = Math.cos(th), s = Math.sin(th);
  for (let i = 0; i < K; i++) {                          // B about its middle, turned back by th
    const qx = B[2 * i] - bx, qy = B[2 * i + 1] - by;
    b[2 * i] = qx * c + qy * s; b[2 * i + 1] = qy * c - qx * s;
  }
  return { ax, ay, bx, by, th, a, b };
}

/** the point of a line nearest to (x, y): its place along the line as a fractional point number, and its distance */
function nearest(P, x, y) {
  let best = 1e9, at = 0;
  for (let i = 0; i < K - 1; i++) {
    const ax = P[2 * i], ay = P[2 * i + 1], vx = P[2 * i + 2] - ax, vy = P[2 * i + 3] - ay;
    const t = clamp01(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1)), d = Math.hypot(x - ax - vx * t, y - ay - vy * t);
    if (d < best) { best = d; at = i + t; }
  }
  return { at, d: best };
}
const pointAt = (P, at) => { const i = Math.min(K - 2, Math.floor(at)), t = at - i; return [lerp(P[2 * i], P[2 * i + 2], t), lerp(P[2 * i + 1], P[2 * i + 3], t)]; };

/**
 * Joints: line ends that touch each other, or sit on another line, both before and after the change.
 *   { members: [{ j, n, ax, ay, bx, by }], host }    j = which line, n = which of its points (0 or K − 1), and where
 *                                                    that end sits relative to the joint's middle before / after
 *   host: null, or { j, atA, atB, ax, ay, bx, by }   the line the joint sits on, where along it, and the offset
 */
function jointsOf(from, to, shown) {
  const ends = [];
  shown.forEach((on, j) => { if (on) ends.push({ j, n: 0 }, { j, n: K - 1 }); });
  const near = (P, n, Q, m) => Math.hypot(P[2 * n] - Q[2 * m], P[2 * n + 1] - Q[2 * m + 1]) <= JOIN;
  const group = ends.map((_, i) => i);
  const find = (i) => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let a = 0; a < ends.length; a++) {
    for (let b = a + 1; b < ends.length; b++) {
      const p = ends[a], q = ends[b];
      // the two ends of one line count only when the line is a ring, not when it is a dot
      if (p.j === q.j && Math.min(lengthOf(from[p.j]), lengthOf(to[p.j])) < 4 * JOIN) continue;
      if (near(from[p.j], p.n, from[q.j], q.n) && near(to[p.j], p.n, to[q.j], q.n)) group[find(a)] = find(b);
    }
  }
  const joints = [];
  ends.forEach((_, root) => {
    if (find(root) !== root) return;
    const mine = ends.filter((_, i) => find(i) === root), lines = new Set(mine.map((e) => e.j));
    const mid = (set) => mine.reduce((c, e) => [c[0] + set[e.j][2 * e.n] / mine.length, c[1] + set[e.j][2 * e.n + 1] / mine.length], [0, 0]);
    const cA = mid(from), cB = mid(to);
    let host = null, best = 1e9;
    shown.forEach((on, k) => {                           // does the joint sit on some other line, away from that line's ends?
      if (!on || lines.has(k)) return;
      const hA = nearest(from[k], cA[0], cA[1]), hB = nearest(to[k], cB[0], cB[1]);
      const inside = (h) => h.at > 1.5 && h.at < K - 2.5;
      if (hA.d > JOIN || hB.d > JOIN || !inside(hA) || !inside(hB) || hA.d + hB.d >= best) return;
      const pA = pointAt(from[k], hA.at), pB = pointAt(to[k], hB.at);
      best = hA.d + hB.d;
      host = { j: k, atA: hA.at, atB: hB.at, ax: cA[0] - pA[0], ay: cA[1] - pA[1], bx: cB[0] - pB[0], by: cB[1] - pB[1] };
    });
    if (mine.length < 2 && !host) return;
    joints.push({
      host,
      members: mine.map((e) => ({ j: e.j, n: e.n, ax: from[e.j][2 * e.n] - cA[0], ay: from[e.j][2 * e.n + 1] - cA[1], bx: to[e.j][2 * e.n] - cB[0], by: to[e.j][2 * e.n + 1] - cB[1] })),
    });
  });
  // a joint that sits on a line is worked out after the joints that move that line's own ends
  const depth = (g, seen = new Set()) => {
    if (!g.host || seen.has(g)) return 0;
    seen.add(g);
    return 1 + Math.max(0, ...joints.filter((h) => h !== g && h.members.some((m) => m.j === g.host.j)).map((h) => depth(h, seen)));
  };
  return joints.map((g) => ({ g, d: depth(g) })).sort((p, q) => p.d - q.d).map((p) => p.g);
}

/** true when the pieces [[a, b], …] (fractions of a line's length, either way round) leave no part of the line uncovered */
function coversAll(pieces) {
  let reach = 0;
  for (const [a, b] of pieces.map(([a, b]) => [Math.min(a, b), Math.max(a, b)]).sort((p, q) => p[0] - q[0])) {
    if (a > reach + 0.02) return false;
    reach = Math.max(reach, b);
  }
  return reach >= 0.98;
}

/**
 * The change from stage A into stage B:
 *   shown[j]   false for a line that is not painted during this change
 *   fits[j]    how line j travels (see fit)            start[j], span   when it sets off and how long it takes (0…1)
 *   joints     ends that are held together (see jointsOf)               turn   B.turn, when the whole figure turns
 */
function changeOf(A, B, ids, groupOf = {}) {
  const from = ids.map((id) => A.P[id]), to = ids.map((id) => (B.turn ? B.from[id] : B.P[id]));
  const inked = (W) => W.some((w) => w > 0);
  // A line that hides inside its parent both before and after is not drawn: the parent is there.
  const shown = ids.map((id) => (inked(A.W[id]) || inked(B.W[id])) && !(A.inside[id] && B.inside[id]));
  // A line can hand over to its pieces (or be put together from them): where one stage draws the line and the other
  // draws lines that hide inside it and together cover it, the pieces alone are drawn during the change.
  ids.forEach((id, j) => {
    for (const [whole, parts] of [[A, B], [B, A]]) {
      if (!whole.own[id] || parts.own[id] || parts.inside[id]) continue;
      const pieces = ids.filter((k) => whole.inside[k] && whole.inside[k][0] === id && parts.own[k]).map((k) => whole.inside[k].slice(1));
      if (pieces.length && coversAll(pieces)) shown[j] = false;
    }
  });
  // The lines set off one after another, in the order of def.strokes.  Two lines lying on top of each other go as
  // one, and a line coming out of its parent (or going into it) sets off with the parent, so it never lags behind.
  const leader = ids.map((id, j) => {
    let l = j;
    for (let n = 0; n < ids.length; n++) {
      const inside = A.inside[ids[l]] || B.inside[ids[l]], p = inside ? ids.indexOf(inside[0]) : -1;
      if (p < 0 || !shown[p]) break;
      l = p;
    }
    return l;
  });
  const slot = ids.map(() => -1);
  let slots = 0;
  ids.forEach((_, j) => {
    if (!shown[j] || leader[j] !== j) return;
    // (def.together: lines named as one group set off at the same moment)
    const mate = groupOf[ids[j]] === undefined ? -1 : slot.findIndex((s, i) => s >= 0 && groupOf[ids[i]] === groupOf[ids[j]]);
    const twin = mate >= 0 ? mate : slot.findIndex((s, i) => s >= 0 && together(from[i], from[j]) && together(to[i], to[j]));
    slot[j] = twin >= 0 ? slot[twin] : slots++;
  });
  ids.forEach((_, j) => { if (shown[j] && leader[j] !== j) slot[j] = slot[leader[j]]; });
  const stagger = B.turn || slots < 2 ? 0 : STAGGER;      // a figure that is turning turns as one piece
  return {
    turn: B.turn, shown,
    fits: from.map((P, j) => fit(P, to[j])),
    start: Float64Array.from(slot, (s) => (s > 0 ? (stagger * s) / (slots - 1) : 0)),
    span: 1 - stagger,
    joints: jointsOf(from, to, shown),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Prepare a definition: every line of every stage as K points with K half-widths, and every change between stages
// ---------------------------------------------------------------------------------------------------------------
/**
 * Returns { ids, stages, changes, order, outlines }.
 *   ids      line ids, in the order they move (def.strokes, plus '+n' for a modern stroke no line turns into)
 *   stages   one per def stage, then the modern character.  Each has
 *              label, kind, hand, turn ({ deg, cx, cy } when the stage is the one before it turned), and per line id
 *              P (2K numbers), W (K half-widths), flow (0 carved … 1 flowing), caps ([point, tip] of its first end,
 *              then of its last), and for a turned stage from[id] (its points turned back).
 *              own[id] is set when the stage draws the line itself; inside[id] = [parent id, from, to] when the line
 *              hides inside its parent there.  A line with neither is a dot of no width.
 *            The modern stage also has stroke[id], along[id] ([from, to] along the real stroke) and cover[id].
 *   changes  changes[s] describes the change from stage s − 1 into stage s (see changeOf); changes[0] is null
 *   order    indices of the modern strokes that have lines, in writing order
 *   outlines the modern strokes as path data in box units (null for one that could not be read)
 */
export function prepareOrigin(def, base) {
  base = base || {};
  // (a stroke whose centre-line is missing or has fewer than two points cannot be written: it counts as not there;
  //  a stage that is not an object counts as an empty one)
  const medians = (Array.isArray(base.medians) ? base.medians : []).map((m) => (Array.isArray(m) && m.filter(isPair).length > 1 ? m.filter(isPair) : null));
  const defStages = (Array.isArray(def.stages) && def.stages.length ? def.stages : [{ kind: 'picture', labelZh: '图画', lines: {} }]).map((st) => (st && typeof st === 'object' ? st : {}));
  const map = {};
  for (const id in (def.modern && def.modern.map) || {}) {
    const [n, t0, t1] = [].concat(def.modern.map[id]);
    if (medians[n]) map[id] = [+n, f01(t0, 0), f01(t1, 1)];   // a stroke the character does not have is ignored
  }
  // a line that no stage draws and no stroke needs is dropped
  const ids = [...new Set(def.strokes || [])].filter((id) => map[id] || defStages.some((st) => st.lines && st.lines[id] && lineOf(st.lines[id], false)));
  // every stroke of the modern character has to be written: one that no line turns into gets a line of its own
  medians.forEach((m, n) => {
    if (m && !ids.some((id) => map[id] && map[id][0] === n)) { ids.push('+' + n); map['+' + n] = [n, 0, 1]; }
  });

  // 1. the lines each stage draws itself
  const stages = [];
  defStages.forEach((st, si) => {
    const prev = stages[si - 1];
    const about = st.turn && Array.isArray(st.turn.about) && st.turn.about.length === 2 && st.turn.about.every(Number.isFinite) ? st.turn.about : [150, 150];
    const turn = st.turn && prev ? { deg: +st.turn.deg || 0, cx: about[0], cy: about[1] } : null;
    const own = {}, joins = smoothJoins(st.lines, !!st.sharp);
    if (turn) for (const id in prev.own) own[id] = Object.assign({}, prev.own[id], { P: turned(prev.own[id].P, turn.deg, turn.cx, turn.cy), copy: true });
    for (const id of ids) {
      const line = st.lines && st.lines[id] ? lineOf(st.lines[id], !!st.sharp, joins[id]) : null;
      if (line) own[id] = line;
    }
    stages.push({ label: st.labelZh || '', kind: st.kind || '', hand: handOf(st, prev), turn, own });
  });
  const modern = { label: '楷书', kind: 'modern', hand: null, turn: null, own: {} };
  for (const id of ids) {
    if (!map[id]) continue;
    const [n, t0, t1] = map[id];
    modern.own[id] = { P: sample(soften(medians[n].map(toBox)), t0, t1), corners: [], weight: null, flow: 1, along: [t0, t1] };
  }
  stages.push(modern);

  // 2. keep each line running the same way from stage to stage, so it never flips end over end
  for (let si = 1; si < stages.length; si++) {
    const st = stages[si], prev = stages[si - 1];
    for (const id in st.own) {
      if (!prev.own[id] || st.own[id].copy) continue;
      const here = st.turn ? turned(st.own[id].P, -st.turn.deg, st.turn.cx, st.turn.cy) : st.own[id].P;
      // The line is read from its other end only when it plainly runs the other way: when laying the old shape over
      // the new one needs more than FLIP degrees of turning.  Up to that the definition's own order stands (a line may
      // well swing a quarter turn, and which end goes where is then the artist's choice).
      const a = centred(prev.own[id].P), b = centred(here);
      let dot = 0, cross = 0;
      for (let i = 0; i < 2 * K; i += 2) { dot += a[i] * b[i] + a[i + 1] * b[i + 1]; cross += a[i] * b[i + 1] - a[i + 1] * b[i]; }
      const flip = Math.abs(Math.atan2(cross, dot)) > (FLIP * Math.PI) / 180;
      if (flip) st.own[id] = flipped(st.own[id]);
    }
  }

  // 3. widths and tips; and a line a stage does not have hides inside its parent line, or shrinks to a dot
  const parents = def.parents || {};
  const carry = (pt, from, to) => {                     // take a point through the turns between two stages
    let P = Float64Array.from(pt);
    for (let s = from + 1; s <= to; s++) if (stages[s].turn) P = turned(P, stages[s].turn.deg, stages[s].turn.cx, stages[s].turn.cy);
    for (let s = from; s > to; s--) if (stages[s].turn) P = turned(P, -stages[s].turn.deg, stages[s].turn.cx, stages[s].turn.cy);
    return P;
  };
  const ROUND = [0, 1, 0, 1];
  for (const st of stages) {
    st.P = {}; st.W = {}; st.flow = {}; st.caps = {}; st.inside = {}; st.dot = {};
    const touching = touchingEnds(st.own);
    for (const id in st.own) {
      st.P[id] = st.own[id].P; st.flow[id] = st.own[id].flow; st.caps[id] = ROUND;
      if (!st.hand) continue;
      st.W[id] = widthsOf(st.own[id], st.hand, touching[id]);
      st.caps[id] = [0, 1].flatMap((e) => (touching[id][e] ? [0, 1] : [st.hand.point, st.hand.tip]));
    }
    if (st !== modern) continue;
    st.stroke = {}; st.along = {}; st.cover = {};
    const byStroke = {};
    for (const id in st.own) (byStroke[map[id][0]] = byStroke[map[id][0]] || []).push({ id, P: st.P[id] });
    for (const n in byStroke) {
      fitStroke(ringsOf((base.strokes || [])[n] || ''), byStroke[n]);
      for (const part of byStroke[n]) {
        st.stroke[part.id] = +n; st.along[part.id] = st.own[part.id].along; st.cover[part.id] = part.cover;
        // the bare line stays inside the real stroke, so it is already thin where the stroke is thin
        st.W[part.id] = part.room.map((r) => Math.max(0.8, Math.min(BRUSH_LINE / 2, r * 0.85)));
      }
    }
  }
  stages.forEach((st, si) => {
    for (const id of ids) {
      if (st.own[id]) continue;
      const spec = [].concat(parents[id] || []), pid = spec[0], t0 = f01(spec[1], 0), t1 = f01(spec[2], 1);
      if (pid && st.own[pid]) {                         // hidden inside (part of) its parent
        const at = (i) => lerp(t0, t1, i / (K - 1)) * (K - 1), pc = st.caps[pid];
        st.inside[id] = [pid, t0, t1];
        st.P[id] = sample(pairs(st.P[pid]), t0, t1);
        st.W[id] = Float64Array.from({ length: K }, (_, i) => { const x = at(i), a = Math.min(K - 2, Math.floor(x)); return lerp(st.W[pid][a], st.W[pid][a + 1], x - a); });
        st.flow[id] = st.flow[pid];
        st.caps[id] = [t0, t1].flatMap((t) => (t <= 0 ? [pc[0], pc[1]] : t >= 1 ? [pc[2], pc[3]] : [0, 1]));
      } else {                                          // a dot of no size, where the line next appears (or last was)
        let near = -1;
        for (let d = 1; d < stages.length && near < 0; d++) near = stages[si - d] && stages[si - d].own[id] ? si - d : stages[si + d] && stages[si + d].own[id] ? si + d : -1;
        const src = stages[near].P[id];
        let cx = 0, cy = 0;
        for (let i = 0; i < K; i++) { cx += src[2 * i] / K; cy += src[2 * i + 1] / K; }
        const c = carry([cx, cy], near, si);
        st.P[id] = Float64Array.from({ length: 2 * K }, (_, i) => c[i % 2]);
        st.W[id] = new Float64Array(K);
        st.flow[id] = 1; st.caps[id] = ROUND; st.dot[id] = true;
      }
      if (st === modern) { st.stroke[id] = -1; st.along[id] = [0, 1]; st.cover[id] = st.W[id]; }
    }
    // a turned stage also keeps its points turned back, so the change into it can be a true rotation
    st.from = null;
    if (st.turn) {
      st.from = {};
      for (const id of ids) st.from[id] = st.own[id] && st.own[id].copy ? stages[si - 1].P[id] : turned(st.P[id], -st.turn.deg, st.turn.cx, st.turn.cy);
    }
  });

  // def.together: [[id, id, …], …]  lines that set off at the same moment in every change
  const groupOf = {};
  (Array.isArray(def.together) ? def.together : []).forEach((list, g) => { for (const id of [].concat(list)) if (groupOf[id] === undefined) groupOf[id] = g; });
  const changes = stages.map((st, si) => (si ? changeOf(stages[si - 1], st, ids, groupOf) : null));
  const order = [...new Set(ids.map((id) => modern.stroke[id]).filter((n) => n >= 0))].sort((a, b) => a - b);
  return { ids, stages, changes, order, outlines: (base.strokes || []).map(boxPath) };
}

// ---------------------------------------------------------------------------------------------------------------
// The lines part-way through a change
// ---------------------------------------------------------------------------------------------------------------
const PULL = Float64Array.from({ length: K }, (_, n) => smooth(clamp01(1 - n / (K - 1) / PULL_REACH)));

/**
 * Where every line is, a share f (0…1) of the time through the change into stage s (1 … stages.length − 1).
 * Fills out[j] (2K numbers) for line ids[j], and amount[j] with how far that line has got (0…1 eased; a turn may
 * pass 1 for a moment).  The player and the checks in tools/art/origin-render.mjs both use this, so they agree.
 */
export function poseOrigin(model, s, f, out, amount) {
  const ch = model.changes[s], n = model.ids.length;
  for (let j = 0; j < n; j++) {
    const e = (amount[j] = ch.turn ? swing(f) : settle(within(f, ch.start[j], ch.start[j] + ch.span)));
    const m = ch.fits[j], P = out[j], cx = lerp(m.ax, m.bx, e), cy = lerp(m.ay, m.by, e), c = Math.cos(m.th * e), sn = Math.sin(m.th * e);
    for (let i = 0; i < 2 * K; i += 2) {
      const x = m.a[i] + (m.b[i] - m.a[i]) * e, y = m.a[i + 1] + (m.b[i + 1] - m.a[i + 1]) * e;
      P[i] = cx + x * c - y * sn; P[i + 1] = cy + x * sn + y * c;
    }
  }
  // hold the joints together: every end at a joint is pulled to where the joint is, and its line bends to follow
  for (const g of ch.joints) {
    let e = 0, x = 0, y = 0;
    for (const m of g.members) { e += amount[m.j] / g.members.length; x += out[m.j][2 * m.n] / g.members.length; y += out[m.j][2 * m.n + 1] / g.members.length; }
    if (g.host) {                                         // the joint rides on its host line
      const H = out[g.host.j], at = lerp(g.host.atA, g.host.atB, clamp01(e)), i = Math.min(K - 2, Math.floor(at)), t = at - i;
      x = lerp(H[2 * i], H[2 * i + 2], t) + lerp(g.host.ax, g.host.bx, e); y = lerp(H[2 * i + 1], H[2 * i + 3], t) + lerp(g.host.ay, g.host.by, e);
    }
    for (const m of g.members) {
      const P = out[m.j], a = amount[m.j], dx = x + lerp(m.ax, m.bx, a) - P[2 * m.n], dy = y + lerp(m.ay, m.by, a) - P[2 * m.n + 1];
      for (let i = 0; i < K; i++) { const w = PULL[m.n ? K - 1 - i : i]; P[2 * i] += dx * w; P[2 * i + 1] += dy * w; }
    }
  }
  if (ch.turn) {                                          // …and the whole figure turns
    const a = (ch.turn.deg * amount[0] * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    for (let j = 0; j < n; j++) {
      const P = out[j];
      for (let i = 0; i < 2 * K; i += 2) {
        const x = P[i] - ch.turn.cx, y = P[i + 1] - ch.turn.cy;
        P[i] = ch.turn.cx + x * c - y * sn; P[i + 1] = ch.turn.cy + x * sn + y * c;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// A line as a filled ribbon
// ---------------------------------------------------------------------------------------------------------------
const KAPPA = 0.5523;                                     // a quarter circle as one Bézier curve
const DX = new Float64Array(K), DY = new Float64Array(K);  // scratch space shared by every player (a frame is drawn in one go)
const LX = new Float64Array(K), LY = new Float64Array(K), RX = new Float64Array(K), RY = new Float64Array(K);

/** One tip as two curves, from the edge on the left of the direction (ox, oy) round to the edge on its right. */
function cap(x, y, ox, oy, w, point, tip) {
  const h = w * lerp(1, tip, point), kh = KAPPA * h, kw = KAPPA * w;
  const lx = x - oy * w, ly = y + ox * w, rx = x + oy * w, ry = y - ox * w, tx = x + ox * h, ty = y + oy * h;
  // each handle is a blend of the round tip's and the pointed tip's
  return 'C' + fx(lerp(lx + ox * kh, lx + (tx - lx) / 3, point)) + ' ' + fx(lerp(ly + oy * kh, ly + (ty - ly) / 3, point)) + ' ' +
    fx(lerp(tx - oy * kw, tx + (lx - tx) / 3, point)) + ' ' + fx(lerp(ty + ox * kw, ty + (ly - ty) / 3, point)) + ' ' + fx(tx) + ' ' + fx(ty) +
    'C' + fx(lerp(tx + oy * kw, tx + (rx - tx) / 3, point)) + ' ' + fx(lerp(ty - ox * kw, ty + (ry - ty) / 3, point)) + ' ' +
    fx(lerp(rx + ox * kh, rx + (tx - rx) / 3, point)) + ' ' + fx(lerp(ry + oy * kh, ry + (ty - ry) / 3, point)) + ' ' + fx(rx) + ' ' + fx(ry);
}

/**
 * Path data for the outline of a stroke with centre-line P (2K numbers) and half-widths W (K numbers).
 * flow 0 = straight pieces with crisp corners, 1 = a smooth curve; point / tip shape the first end (0) and the last (1).
 */
function ribbon(P, W, flow, point0, tip0, point1, tip1) {
  let ux = 1, uy = 0;
  for (let i = 0; i < K - 1; i++) {                       // a piece with no length borrows the first real direction
    const dx = P[2 * i + 2] - P[2 * i], dy = P[2 * i + 3] - P[2 * i + 1], l = Math.sqrt(dx * dx + dy * dy);
    if (l > 1e-9) { ux = dx / l; uy = dy / l; break; }
  }
  for (let i = 0; i < K - 1; i++) {
    const dx = P[2 * i + 2] - P[2 * i], dy = P[2 * i + 3] - P[2 * i + 1], l = Math.sqrt(dx * dx + dy * dy);
    if (l > 1e-9) { ux = dx / l; uy = dy / l; }
    DX[i] = ux; DY[i] = uy;
  }
  const carved = 1 - flow;
  for (let i = 0; i < K; i++) {
    const a = i ? i - 1 : 0, b = i < K - 1 ? i : K - 2;
    let tx = DX[a] + DX[b], ty = DY[a] + DY[b];
    const l = Math.sqrt(tx * tx + ty * ty);
    if (l < 1e-6) { tx = DX[b]; ty = DY[b]; } else { tx /= l; ty /= l; }
    const cos = tx * DX[a] + ty * DY[a];                  // at a carved corner the edge is pushed out so both sides stay straight
    const w = W[i] * (1 + carved * (1 / (cos > 0.5 ? cos : 0.5) - 1));
    LX[i] = P[2 * i] - ty * w; LY[i] = P[2 * i + 1] + tx * w;
    RX[i] = P[2 * i] + ty * w; RY[i] = P[2 * i + 1] - tx * w;
  }
  // each edge is a chain of Bézier curves through its points; the handles shrink to nothing as the line gets carved
  const k = flow / 6;
  let d = 'M' + fx(LX[0]) + ' ' + fx(LY[0]);
  for (let i = 0; i < K - 1; i++) {
    const p = i ? i - 1 : 0, q = i + 2 < K ? i + 2 : K - 1;
    d += 'C' + fx(LX[i] + (LX[i + 1] - LX[p]) * k) + ' ' + fx(LY[i] + (LY[i + 1] - LY[p]) * k) + ' ' +
      fx(LX[i + 1] - (LX[q] - LX[i]) * k) + ' ' + fx(LY[i + 1] - (LY[q] - LY[i]) * k) + ' ' + fx(LX[i + 1]) + ' ' + fx(LY[i + 1]);
  }
  d += cap(P[2 * K - 2], P[2 * K - 1], DX[K - 2], DY[K - 2], W[K - 1], point1, tip1);
  for (let i = K - 1; i > 0; i--) {
    const p = i < K - 1 ? i + 1 : K - 1, q = i > 1 ? i - 2 : 0;
    d += 'C' + fx(RX[i] + (RX[i - 1] - RX[p]) * k) + ' ' + fx(RY[i] + (RY[i - 1] - RY[p]) * k) + ' ' +
      fx(RX[i - 1] - (RX[q] - RX[i]) * k) + ' ' + fx(RY[i - 1] - (RY[q] - RY[i]) * k) + ' ' + fx(RX[i - 1]) + ' ' + fx(RY[i - 1]);
  }
  return d + cap(P[0], P[1], -DX[0], -DY[0], W[0], point0, tip0) + 'Z';
}

const mixColor = (a, b, t) => {
  const ch = (c, i) => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  return t <= 0 ? a : t >= 1 ? b : `rgb(${[0, 1, 2].map((i) => Math.round(lerp(ch(a, i), ch(b, i), t))).join(',')})`;
};

// ---------------------------------------------------------------------------------------------------------------
// The setting of each script: what it was written on, the colour of its lines there, and how long ago that was
// ---------------------------------------------------------------------------------------------------------------
const PAPER = '#fbf5e6';            // the plain page under the colour picture
const POINT = '#c8553d';            // warm red: "look here" while a sentence is read.  Never teal or orange, which mean
const POINT_PALE = '#ff9f82';       // "meaning part" and "sound part" in the rest of the app.  (PALE: on a dark surface)
const RIM = '#1c1b19';              // a thin dark edge the lines wear for a moment while pale and dark swap over
const SHADE = '#3a2c1c';            // the shadow under a copy while it is in the air
const GRID_LINE = '#d8c6a8';        // 田字格
const ARROW = '#9a8c72';
const GHOST = 0.14;                 // how faintly the radical's empty place shows in a family character

/** ink = the colour of the lines on that surface; dark = the surface is darker than its lines */
export const SURFACES = {
  bone:   { zh: '龟甲', en: 'tortoise shell', ink: '#38261a', dark: false },
  bronze: { zh: '青铜器', en: 'a bronze vessel', ink: '#f3e9cb', dark: true },
  stone:  { zh: '石头', en: 'stone', ink: '#25262a', dark: false },
  bamboo: { zh: '竹简', en: 'bamboo slips', ink: '#211d19', dark: false },
  paper:  { zh: '纸', en: 'paper', ink: INK, dark: false },
};
const SURFACE_OF = { oracle: 'bone', bronze: 'bronze', seal: 'stone', modern: 'paper' };   // what a stage is written on, by its kind
const LAYERS = ['paper', 'bamboo', 'stone', 'bronze', 'bone'];                                // back to front
export const AGES = {
  oracle: { years: 3300, zh: '大约3300年前', en: 'about 3,300 years ago' },
  bronze: { years: 3000, zh: '大约3000年前', en: 'about 3,000 years ago' },
  seal:   { years: 2200, zh: '大约2200年前', en: 'about 2,200 years ago' },
  modern: { years: 0, zh: '今天', en: 'today' },
};

/** the same "random" numbers every time, so a backdrop is identical whenever it is drawn */
const rand = (seed) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
/** many small round specks as one path */
function specks(seed, n, r0, r1, attrs, pad = 8) {
  const r = rand(seed);
  let d = '';
  for (let k = 0; k < n; k++) {
    const x = lerp(pad, 300 - pad, r()), y = lerp(pad, 300 - pad, r()), q = fx(lerp(r0, r1, r()));
    d += `M${fx(x - q)},${fx(y)}a${q},${q} 0 1,0 ${fx(2 * q)},0a${q},${q} 0 1,0 ${fx(-2 * q)},0`;
  }
  return `<path d="${d}" ${attrs}/>`;
}

/** The backdrops, as SVG markup for a 300 x 300 box.  Quiet on purpose: the lines must stay the clearest thing. */
const BACKDROPS = {
  // 甲骨文: the flat under-shell of a tortoise, with its seams and a few cracks from the fire
  bone() {
    const plate = 'M150,5C205,3 262,12 284,34C297,62 295,104 287,128C297,150 297,172 289,196C294,238 284,270 262,288C222,298 78,298 38,288C16,270 6,238 11,196C3,172 3,150 13,128C5,104 3,62 16,34C38,12 95,3 150,5Z';
    return '<rect width="300" height="300" fill="#d2c3a0"/>' +
      `<path d="${plate}" fill="#eadfc2" stroke="#b9a77d" stroke-width="2"/>` +
      `<path d="${plate}" fill="#f3ebd6" opacity=".8" transform="translate(150 150) scale(.92 .93) translate(-150 -150)"/>` +
      // the seams of the shell show only near its rim, and the fire cracks sit in two corners: nothing in the middle
      // of the plate may look like a stroke of the character
      '<path d="M150,7C149,16 151,25 150,34M150,268C149,277 151,286 150,294M14,76C24,79 34,81 44,82M286,76C276,79 266,81 256,82M12,160C22,159 32,159 42,160M288,160C278,159 268,159 258,160M20,236C29,234 38,233 47,234M280,236C271,234 262,233 253,234" fill="none" stroke="#d6c8a4" stroke-width="1.4" stroke-linecap="round"/>' +
      '<path d="M32,262v14M32,270l7,-3M270,24v13M270,31l-7,-3" fill="none" stroke="#9f8a63" stroke-width="1" stroke-linecap="round" opacity=".4"/>' +
      specks(11, 34, 0.5, 1.2, 'fill="#bfae86" opacity=".55"', 24);
  },
  // 金文: the dark green wall of a bronze vessel, with a band of squared spirals above and below
  bronze(tag) {
    const key = (x, y) => `M${x + 3},${y + 11}V${y + 2}H${x + 17}V${y + 9}H${x + 8}V${y + 5.5}H${x + 13}`;
    let band = '';
    for (let x = 0; x < 300; x += 20) band += key(x, 9) + key(x, 280);
    return `<defs><radialGradient id="${tag}-bz" cx=".42" cy=".4" r=".8"><stop offset="0" stop-color="#48654f"/><stop offset="1" stop-color="#22362c"/></radialGradient></defs>` +
      `<rect width="300" height="300" fill="url(#${tag}-bz)"/>` +
      '<path d="M-10,62q40,-18 58,10t-20,52t-48,-8zM250,176q36,-10 60,14v60q-40,18 -62,-14t2,-60zM96,262q30,-12 52,4t-8,40h-50zM186,-6q34,6 40,30t-30,24t-36,-22z" fill="#86a678" opacity=".13"/>' +
      '<path d="M0,8H300M0,26H300M0,279H300M0,297H300" stroke="#15241c" stroke-width="1.2" opacity=".7" fill="none"/>' +
      '<path d="M0,6.6H300M0,24.6H300M0,277.6H300M0,295.6H300" stroke="#5c7b65" stroke-width="1.2" fill="none"/>' +
      `<path d="${band}" fill="none" stroke="#4d6b57" stroke-width="1.6"/>` +
      specks(23, 46, 0.5, 1.5, 'fill="#15241c" opacity=".5"') + specks(29, 22, 0.6, 1.8, 'fill="#8fae82" opacity=".25"');
  },
  // 小篆: a slab of grey stone with a chiselled border
  stone() {
    return '<rect width="300" height="300" fill="#c9c6bc"/>' +
      '<path d="M-20,40q70,-50 150,-10t190,-20v90q-110,40 -180,6t-160,24zM30,310q20,-80 110,-70t170,-50v120z" fill="#d3d0c7" opacity=".4"/>' +
      '<path d="M310,116q-66,10 -96,50t-110,30t-120,44v-64q66,-36 126,-26t100,-50t100,-34z" fill="#bfbbb0" opacity=".22"/>' +
      specks(5, 70, 0.4, 1.1, 'fill="#9a968b" opacity=".55"', 5) + specks(9, 40, 0.4, 1, 'fill="#e8e5dc" opacity=".8"', 5) +
      '<path d="M236,7.5l9,24l-6,15l10,22l-4,12" fill="none" stroke="#a09c91" stroke-width="1" stroke-linejoin="round"/>' +
      '<rect x="9" y="9" width="285" height="285" rx="3" fill="none" stroke="#e5e2d9" stroke-width="1"/>' +
      '<rect x="7.5" y="7.5" width="285" height="285" rx="3" fill="none" stroke="#a5a196" stroke-width="1.5"/>';
  },
  // 小篆, the other choice: bamboo slips tied side by side with two cords
  bamboo() {
    let out = '<rect width="300" height="300" fill="#d8c489"/>';
    for (let k = 0; k < 5; k++) {
      const x = 60 * k, y = [92, 214, 138, 60, 180][k];
      out += (k % 2 ? `<rect x="${x}" width="60" height="300" fill="#d2bd80"/>` : '') +
        `<path d="M${x + 3},${y}q27,3 54,0M${x + 3},${y + 96}q27,3 54,0" fill="none" stroke="#bfa868" stroke-width="1.3"/>` +
        (k ? `<path d="M${x},0V300" stroke="#a48d56" stroke-width="1.6"/><path d="M${x + 1.5},0V300" stroke="#e9dcad" stroke-width="1"/>` : '');
    }
    for (const y of [40, 262]) out += `<path d="M0,${y}q30,-3 60,0t60,0t60,0t60,0t60,0" fill="none" stroke="#7b5d3a" stroke-width="3"/><path d="M0,${y - 1}q30,-3 60,0t60,0t60,0t60,0t60,0" fill="none" stroke="#a98759" stroke-width="1"/>`;
    return out;
  },
  // 楷书: rice paper with a few fibres in it (the 田字格 writing grid is drawn separately, because it travels with the character)
  paper() {
    const r = rand(41);
    let d = '';
    for (let k = 0; k < 30; k++) {
      const x = lerp(6, 294, r()), y = lerp(6, 294, r()), a = r() * Math.PI, len = lerp(7, 20, r()), bend = lerp(-4, 4, r());
      const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
      d += `M${fx(x)},${fx(y)}q${fx(dx / 2 - dy / len * bend)},${fx(dy / 2 + dx / len * bend)} ${fx(dx)},${fx(dy)}`;
    }
    return '<rect width="300" height="300" fill="#fcf8ec"/>' +
      `<path d="${d}" fill="none" stroke="#e9dec6" stroke-width=".9" stroke-linecap="round"/>` +
      '<rect x="1" y="1" width="298" height="298" fill="none" stroke="#f1e8d2" stroke-width="2"/>';
  },
};

// ---------------------------------------------------------------------------------------------------------------
// Views, the side form, and the story script (plain data: these need no page, so the checks use them too)
// ---------------------------------------------------------------------------------------------------------------
/**
 * The side form of a radical, when it has one that differs from the whole character (氵 for 水): the family character
 * its strokes are taken from (def.formFrom, or the first one) and which of that character's strokes they are.
 * null when the radical is written the same on its own and inside a character (土).
 */
export function sideFormOf(def, family = []) {
  if (!def.form || def.form === def.baseChar) return null;
  const from = (Array.isArray(family) ? family : []).find((m) => m && m.char === def.formFrom) || (family || [])[0];
  const rad = (from && from.data && from.data.radStrokes) || [];
  return rad.length ? { from, rad } : null;
}

/**
 * The views of a radical, in order: [{ label, kind, on, age }].
 *   kind  'picture' | 'trace' | each later stage's own kind ('oracle', 'bronze', 'seal', 'turn', …) | 'modern'
 *         | 'form' (only when the radical has a side form) | 'family'
 *   on    the surface behind the lines: '' (the picture), or a key of SURFACES
 *   age   null, or { years, zh, en }: when people wrote like this, in plain words
 */
export function originViews(def, data = {}) {
  const defStages = (Array.isArray(def.stages) && def.stages.length ? def.stages : [{}]).map((st) => (st && typeof st === 'object' ? st : {}));
  const views = [{ label: '图画', kind: 'picture', on: '', age: null }, { label: '画线', kind: 'trace', on: '', age: null }];
  let on = '', age = null;
  for (const st of defStages.slice(1)) {
    on = SURFACES[st.on] ? st.on : SURFACE_OF[st.kind] || on;       // a stage of some other kind (a turn) stays on the same surface
    age = (st.age && typeof st.age === 'object' && st.age) || AGES[st.kind] || age;
    views.push({ label: st.labelZh || '', kind: st.kind || '', on, age });
  }
  views.push({ label: '楷书', kind: 'modern', on: 'paper', age: AGES.modern });
  if (sideFormOf(def, data.family)) views.push({ label: '偏旁', kind: 'form', on: 'paper', age: AGES.modern });
  views.push({ label: '一家人', kind: 'family', on: 'paper', age: AGES.modern });
  return views;
}

/**
 * def.script made definite: one entry per sentence of the origin story,
 *   { view, lines, form, family, problems }
 *   view     index of the view the sentence belongs to
 *   lines    ids of the lines to point at
 *   form     null | 'all' | [n, …]   point at the side form (or at strokes n of it), in the 'form' and 'family' views
 *   family   null | 'all' | [n, …]   point at the radical inside every family character (or at strokes n of it)
 *   problems what could not be understood (the entry then keeps the view of the sentence before it)
 * In def.script an entry is { view, point }: view is a view's kind ('trace', 'oracle', 'modern', 'family', …), its label
 * ('竖起来') or its number; point is one of, or a list of: a line id, '*' (every line), 'form', 'family', 'form.N', 'family.N'.
 */
export function originScript(def, views, ids = def.strokes || []) {
  const find = (want) => {
    if (typeof want === 'number') return Number.isInteger(want) && want >= 0 && want < views.length ? want : -1;
    if (want === 'form' && !views.some((v) => v.kind === 'form')) want = 'family';
    return views.findIndex((v) => v.kind === want || v.label === want);
  };
  let before = 0;
  return (Array.isArray(def.script) ? def.script : []).map((entry) => {
    const e = entry || {}, out = { view: find(e.view), lines: [], form: null, family: null, problems: [] };
    if (out.view < 0) { out.problems.push(`view ${JSON.stringify(e.view)} is not one of this radical's views (${views.map((v) => v.kind).join(', ')}).`); out.view = before; }
    before = out.view;
    for (const p of [].concat(e.point === undefined || e.point === null ? [] : e.point)) {
      const m = /^(form|family)(?:\.(\d+))?$/.exec(p);
      if (ids.includes(p)) { if (!out.lines.includes(p)) out.lines.push(p); }
      else if (p === '*') out.lines = [...ids];
      else if (m && m[2] === undefined) out[m[1]] = 'all';
      else if (m) { if (out[m[1]] !== 'all') (out[m[1]] = out[m[1]] || []).push(+m[2]); }
      else out.problems.push(`point ${JSON.stringify(p)} is neither a line id nor '*', 'form', 'family', 'form.N' or 'family.N'.`);
    }
    return out;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The ending: where things sit.  A box is { x, y, s }: the corner and the side of a square that holds one character.
// ---------------------------------------------------------------------------------------------------------------
const BIG = { x: 0, y: 0, s: 300 };
const TOP_ONE = { x: 102, y: 14, s: 96 };                                       // the radical above its family
const FORM_L = { x: 12, y: 91, s: 118 }, FORM_R = { x: 170, y: 91, s: 118 };     // whole character → side form
const TOP_L = { x: 44, y: 14, s: 96 }, TOP_R = { x: 160, y: 14, s: 96 };         // the same pair, above the family
const MEMBER = (n, count) => ({ x: 9 + 96 * n + 48 * Math.max(0, 3 - count), y: 190, s: 90 });
const mixBox = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t) });
/** a rectangle given in a character's own 300-unit square, as it lands on the screen when the square sits in `box` */
const inBox = (r, box) => ({ x: box.x + (r.x * box.s) / 300, y: box.y + (r.y * box.s) / 300, w: (r.w * box.s) / 300, h: (r.h * box.s) / 300 });

/** the bounds of some strokes of a character, in its 300-unit square */
export function boundsOf(data, pick) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  (data.strokes || []).forEach((d, n) => {
    if (!pick(n)) return;
    for (const ring of ringsOf(d) || [((data.medians || [])[n] || []).map(toBox)]) {
      for (const [x, y] of ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  });
  return x1 < x0 ? { x: 0, y: 0, w: 300, h: 300 } : { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
}

/**
 * One brush stroke of a character as a line that can be morphed: K points along its median and, at each, half the
 * width of the real stroke there (measured straight across the stroke).  Drawn as a ribbon it is a close copy of the stroke.
 */
function strokeLine(data, n) {
  const median = (data.medians || [])[n], rings = ringsOf((data.strokes || [])[n] || '');
  if (!median || median.length < 2 || !rings || !rings.length) return null;
  const part = { P: sample(soften(median.map(toBox))) }, P = part.P, across = new Float64Array(K);
  fitStroke(rings, [part]);
  for (let i = 0; i < K; i++) {
    const a = Math.max(0, i - 1), b = Math.min(K - 1, i + 1), x = P[2 * i], y = P[2 * i + 1];
    let nx = -(P[2 * b + 1] - P[2 * a + 1]), ny = P[2 * b] - P[2 * a];
    const l = Math.hypot(nx, ny) || 1, reach = [1e9, 1e9];
    nx /= l; ny /= l;
    for (const r of rings) {
      for (let c = 0, d = r.length - 1; c < r.length; d = c++) {         // where the line across the stroke meets its edge
        const ex = r[d][0] - r[c][0], ey = r[d][1] - r[c][1], den = nx * ey - ny * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((r[c][0] - x) * ey - (r[c][1] - y) * ex) / den, v = ((r[c][0] - x) * ny - (r[c][1] - y) * nx) / den;
        if (v < 0 || v > 1) continue;
        if (t >= 0 && t < reach[0]) reach[0] = t;
        if (t < 0 && -t < reach[1]) reach[1] = -t;
      }
    }
    across[i] = part.room[i] > 0 && reach[0] < 1e8 && reach[1] < 1e8 ? (reach[0] + reach[1]) / 2 : part.room[i];
  }
  // a corner (横折) measures far too wide straight across: nothing is wider than a good half again of the usual width
  const usual = Float64Array.from(across).sort()[K >> 1] || 1;
  const W = Float64Array.from(across, (_, i) => {
    let sum = 0;
    for (let j = -1; j <= 1; j++) sum += Math.min(across[Math.max(0, Math.min(K - 1, i + j))], usual * 1.6);
    return Math.max(0.9, sum / 3);
  });
  return { P, W };
}

/**
 * How the strokes of one shape (strokes aList of aData) become the strokes of another (bList of bData), for a shape
 * that flies and changes on the way: [{ a, b, PA, WA, PB, WB }] (a, b = the two stroke numbers), every stroke of both
 * shapes in at least one pair.
 *   • the same number of strokes: first becomes first, second becomes second (the same radical, written a little differently)
 *   • otherwise the strokes most alike in place and direction are paired, each shape measured in its own bounds, and a
 *     stroke left over joins the one it is most like (so 水's four strokes end as the three of 氵)
 *   • `map` (def.formMap) decides instead: map[k] = the stroke, or list of strokes, of aList that become stroke k of bList
 * null when a stroke cannot be read; the caller then simply fades one shape into the other.
 */
export function strokePairs(aData, aList, aBox, bData, bList, bBox, map) {
  const A = aList.map((n) => strokeLine(aData, n)), B = bList.map((n) => strokeLine(bData, n));
  if (!A.length || !B.length || A.some((l) => !l) || B.some((l) => !l)) return null;
  const inBounds = (P, box) => Float64Array.from(P, (v, i) => (i % 2 ? (v - box.y) / box.h : (v - box.x) / box.w));
  const nA = A.map((l) => inBounds(l.P, aBox)), nB = B.map((l) => inBounds(l.P, bBox));
  const cost = nA.map((P) => nB.map((Q) => Math.min(gap(P, Q, false), gap(P, Q, true))));
  const to = A.map(() => -1);                               // to[i] = the stroke of B that stroke i of A becomes
  if (Array.isArray(map)) {
    map.forEach((list, k) => { if (k < B.length) for (const n of [].concat(list)) { const i = aList.indexOf(n); if (i >= 0 && to[i] < 0) to[i] = k; } });
  } else if (A.length === B.length) to.forEach((_, i) => { to[i] = i; });
  else if (B.length < A.length && B.length <= 8) {
    // the cheapest way to give every stroke of B a stroke of A of its own
    let best = 1e9, pick = null;
    const used = A.map(() => false), mine = [];
    const search = (k, sum) => {
      if (sum >= best) return;
      if (k === B.length) { best = sum; pick = mine.slice(); return; }
      for (let i = 0; i < A.length; i++) if (!used[i]) { used[i] = true; mine[k] = i; search(k + 1, sum + cost[i][k]); used[i] = false; }
    };
    search(0, 0);
    pick.forEach((i, k) => { to[i] = k; });
  }
  const cheapest = (list) => list.indexOf(Math.min(...list));
  to.forEach((k, i) => { if (k < 0) to[i] = cheapest(cost[i]); });         // a stroke left over joins the one it is most like
  const pairs = to.map((k, i) => [i, k]);
  B.forEach((_, k) => { if (!to.includes(k)) pairs.push([cheapest(cost.map((row) => row[k])), k]); });   // …and a stroke nobody became grows out of its likeliest source
  return pairs.map(([i, k]) => {
    const back = gap(nA[i], nB[k], true) < 0.7 * gap(nA[i], nB[k], false);    // written the other way round: read it from its other end
    return { a: aList[i], b: bList[k], PA: back ? flipped({ P: A[i].P }).P : A[i].P, WA: back ? Float64Array.from(A[i].W).reverse() : A[i].W, PB: B[k].P, WB: B[k].W };
  });
}

const PULSES = 3, PULSE_MS = 1300;  // pointing: a line swells gently this many times, then rests in red
const OWNERS = new WeakMap();       // <svg> → destroy() of the player that owns it
const REST = 520;                   // line(): how long a view that is only passed through is held

// ---------------------------------------------------------------------------------------------------------------
// The player
// ---------------------------------------------------------------------------------------------------------------
/**
 * opts.onStage(index, label, view)   the view the player is at, or is now heading to, changed.  `view` is that entry
 *                                    of `views` (below), so view.age.zh is "大约3300年前" and view.on is 'bone'.
 * opts.onPosition(position)          a frame was drawn at this position (for a slider that follows playback)
 * opts.reducedMotion                 true = step between views without animating; default: the device's reduce-motion setting
 * opts.speed                         1 = normal; 0.5 plays every change at half speed (twice as long), 2 at double speed
 * opts.backdrops                     false = no bone, bronze, stone or paper behind the lines, and no 田字格
 *
 * Returns { labels, views, durations, script, lines, index, position, playing, sentence,
 *           seek, goTo, next, prev, play, line, stop, destroy }.
 *   labels      the name of each view; position p (0 … labels.length − 1) shows view floor(p), on its way to the next
 *   views       [{ label, kind, on, age }], see originViews
 *   durations   durations[i] = ms the change from view i to view i + 1 takes when played (already divided by speed)
 *   script      def.script made definite, one entry per story sentence: [{ view, lines, form, family }], see originScript
 *   lines       [{ id, node, stroke }] one per line: its id in the definition ('+n' for a stroke no line turns into), its
 *               <path>, and the stroke of the modern character it becomes (−1: none).  The player sets `d` and
 *               `clip-path` on a line's node all the time, and fill / stroke / stroke-width while line() points at it.
 *   index       the view the player is at or heading to        position   where it is now (2.5 = halfway from view 2 to 3)
 *   playing     true while play / goTo / next / prev / line is moving the position
 *   sentence    the story sentence line() last showed, −1 after any other command
 *
 *   index is set the moment a command is given, not a frame later, so commands given one after another each see the one
 *   before (next() four times in a row heads four views on), also in a tab that is drawing no frames.
 *
 *   seek(p)           draw position p now (stops anything running).  The picture depends on p alone.
 *   goTo(i, animate)  go to view i; views in between flick past and the last change plays in full.  → Promise<arrived?>
 *   next() / prev()   one view on / back.  In the middle of a change, moving or stopped: next() finishes that change
 *                     (what is left of it, at its own speed) and prev() returns to the view it started from.
 *   play(pause, from) play to the end, resting `pause` ms (default 1100) on each view; `from` (default 0) is the position
 *                     to start at, so play(1100, player.position) carries on from wherever a slider left it.  → Promise<reached the end?>
 *   line(n, animate)  show story sentence n (0 = the first): play on to the view its script entry names, every change
 *                     on the way in full, then point at the entry's lines: they turn warm red and swell gently three
 *                     times, then stay red until the next command.  → Promise<arrived?>, kept when the view is reached
 *                     (the swelling carries on after that).  line(-1) goes back to the picture.  animate = false jumps.
 *                     To tell the whole story:   for (let n = 0; n < player.script.length; n++) { await player.line(n); await say(n); }
 *   stop()            freeze where it is.  index becomes the view the picture shows (floor(position)); a sentence that
 *                     line() was still on its way to is forgotten (sentence = −1).
 *   destroy()         stop, empty the <svg>, let go of everything.
 *
 * One <svg>, one player: making a player on an <svg> that still has one destroys the old one first.
 * opts.reducedMotion (or the device setting) is read once, when the player is made.
 * A callback that throws ends the command that was running (its promise resolves false) and the error is passed on.
 */
export function createOriginPlayer(svg, def, data, opts = {}) {
  const doc = svg.ownerDocument, win = doc.defaultView || globalThis;
  data = data || {};
  const base = data.base || {};
  const family = (Array.isArray(data.family) ? data.family : []).map((m) => ({ char: m && m.char, data: (m && m.data) || {} }));
  const model = prepareOrigin(def, base);
  const { ids, stages, changes, order, outlines } = model;
  const modern = stages[stages.length - 1], first = stages[0];
  const nAncient = stages.length - 1;                     // traced lines + ancient forms; view v (1…nAncient) shows stage v - 1
  const side = sideFormOf(def, family);
  const views = originViews(def, data), labels = views.map((v) => v.label);
  const last = labels.length - 1, vModern = nAncient + 1, vForm = side ? vModern + 1 : -1;
  const script = originScript(def, views, ids);
  // how long the change from view i to view i + 1 takes
  const speed = opts.speed > 0 ? +opts.speed : 1;
  const tracedCount = ids.filter((id) => first.own[id] && first.W[id].some((w) => w > 0)).length;
  const traceMs = Math.max(1900, Math.min(3400, MS.trace + MS.traceLine * tracedCount));   // more lines take longer to draw
  const durations = labels.slice(1).map((_, i) => (i === 0 ? traceMs : i < nAncient ? (stages[i].turn ? MS.turn : MS.morph) : i === nAncient ? MS.modern : i === vModern && side ? MS.form : MS.family) / speed);
  const calm = opts.reducedMotion !== undefined ? !!opts.reducedMotion : !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // the surface behind each view and the colour of the lines on it
  const setting = opts.backdrops !== false;
  const viewOn = views.map((v) => (setting ? v.on : ''));
  const inkOf = viewOn.map((on) => (on ? SURFACES[on].ink : INK));
  const darkOf = viewOn.map((on) => !!on && SURFACES[on].dark);
  const zOf = (on) => LAYERS.indexOf(on);

  // ---- nodes, made once ----
  const el = (name, attrs, parent) => {
    const node = doc.createElementNS(NS, name);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  };
  const strokes = (parent, d, pick, fill) => { const g = el('g', fill ? { fill } : {}, parent); (d.strokes || []).forEach((s, i) => { if (pick(i)) el('path', { d: s }, g); }); return g; };
  /** some strokes of a character as a group in the character's own 300-unit square */
  const glyph = (parent, d, pick) => { const g = el('g', {}, parent); strokes(el('g', { transform: HZ_PLACE }, g), d, pick); return g; };
  // ids must be unique in the document; a name freed by destroy() is used again, so the same radical drawn
  // again gives the same markup
  const tags = doc.zcOriginTags || (doc.zcOriginTags = new Set());
  let tag = '';
  for (let n = 0; !tag || tags.has(tag); n++) tag = `zco-${String(def.id || 'x').replace(/[^\w-]/g, '')}-${n}`;
  tags.add(tag);

  const memo = new Map();
  /** set an attribute only when its value changes */
  const put = (node, name, value) => {
    let m = memo.get(node);
    if (!m) memo.set(node, (m = {}));
    if (m[name] !== value) { m[name] = value; node.setAttribute(name, value); }
  };
  const drop = (node, name) => { const m = memo.get(node); if (m) delete m[name]; node.removeAttribute(name); };
  const r3 = (v) => Math.round(v * 1000) / 1000, r4 = (v) => Math.round(v * 1e4) / 1e4;
  const fade = (node, o) => { put(node, 'display', o > 0 ? 'inline' : 'none'); put(node, 'opacity', r3(o)); };
  const place = (node, box) => put(node, 'transform', `translate(${fx(box.x)},${fx(box.y)}) scale(${r4(box.s / 300)})`);
  /** a 田字格 writing square, drawn for a 300-unit square; its lines keep their weight however small it is shown */
  const grid = (parent) => {
    const g = el('g', { fill: 'none', stroke: GRID_LINE, display: 'none' }, parent);
    el('rect', { x: 13, y: 13, width: 274, height: 274, rx: 3, fill: '#fffdf6', 'fill-opacity': 0.6 }, g);
    el('path', { d: 'M150,13V287M13,150H287', 'stroke-dasharray': '7 7', opacity: 0.85 }, g);
    return g;
  };
  const placeGrid = (g, box) => { place(g, box); put(g, 'stroke-width', fx(Math.min(6, (1.5 * 300) / box.s))); };
  /** put a group whose own bounds are `own` so that it fills the rectangle r */
  const fitTo = (node, own, r) => {
    const sx = r.w / own.w, sy = r.h / own.h;
    put(node, 'transform', `translate(${fx(r.x - own.x * sx)},${fx(r.y - own.y * sy)}) scale(${r4(sx)},${r4(sy)})`);
  };
  /** a shape that flies from one place to another and turns into the shape that belongs there: a = as it leaves, b = as it lands */
  let flyers = 0;
  const flyer = (parent, aData, aList, bData, bList, map) => {
    const g = el('g', { display: 'none', fill: INK }, parent), id = `${tag}-f${flyers++}`;
    // its shadow on the page while it is in the air: the same shapes once more, moved a little, dark and faint
    const shade = el('use', { href: '#' + id, fill: SHADE, opacity: 0, display: 'none' }, g), body = el('g', { id }, g);
    const aPick = (i) => aList.includes(i), bPick = (i) => bList.includes(i);
    const fl = { g, shade, a: glyph(body, aData, aPick), b: glyph(body, bData, bPick), aBox: boundsOf(aData, aPick), bBox: boundsOf(bData, bPick) };
    // while it changes, the shape is its strokes as ribbons, so each stroke of the one visibly becomes a stroke of the other
    fl.pairs = strokePairs(aData, aList, fl.aBox, bData, bList, fl.bBox, map);
    fl.mid = el('g', { display: 'none' }, body);
    fl.paths = (fl.pairs || []).map(() => el('path', { d: '' }, fl.mid));
    return fl;
  };

  // an <svg> has one player: a player made on an <svg> that still has one takes it over (the old one is destroyed)
  const before = OWNERS.get(svg);
  if (before) before();
  OWNERS.set(svg, destroy);
  svg.setAttribute('viewBox', '0 0 300 300');
  svg.textContent = '';
  const defs = el('defs', {}, svg);
  for (const n of order) el('path', { d: (base.strokes || [])[n] || '', transform: HZ_PLACE }, el('clipPath', { id: `${tag}-${n}` }, defs));
  el('rect', { width: 300, height: 300, fill: PAPER }, svg);
  const back = {};
  for (const name of LAYERS) {
    if (!viewOn.includes(name)) continue;
    back[name] = el('g', { display: 'none' }, svg);
    back[name].innerHTML = BACKDROPS[name](tag);
  }
  // the colour picture.  Its ids are made unique to this player (plain ids are fine in a definition, and the same
  // radical can be on a page twice); url(#…) and href="#…" inside it follow.
  const pic = el('g', { class: 'zco-pic' }, svg);
  // (id="x" or id='x'; url(#x), url("#x"), url('#x'); href="#x" and xlink:href="#x".  data-id and the like are left alone.
  //  A picture must not style by "#x { … }" in a <style> of its own: that is not followed.)
  const picture = String(def.picture || ''), named = new Set([...picture.matchAll(/(?:^|[\s<])id=["']([^"']+)/g)].map((m) => m[1]));
  pic.innerHTML = named.size ? picture.replace(/((?:^|[\s<])id=["']|url\(\s*(?:["']|&quot;)?#|href=["']#)([^"')&\s]+)/g, (all, lead, name) => (named.has(name) ? `${lead}${name}-${tag}` : all)) : picture;
  const gridInk = grid(svg);                               // the writing square of the big character; it shrinks with it

  // the ending: the side form (if the radical has one) and the family characters
  const fam = el('g', { display: 'none' }, svg);
  const all = () => true;
  const gridSide = side ? grid(fam) : null;
  const arrow = side ? el('path', { d: 'M-10,0H8M0,-8L9,0L0,8', fill: 'none', stroke: ARROW, 'stroke-width': 3.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', display: 'none' }, fam) : null;
  const rests = family.map((m, n) => {
    const box = MEMBER(n, family.length), rad = new Set(m.data.radStrokes || []);   // (m.data is {} when a character came without data)
    const rise = el('g', { display: 'none' }, fam), g = grid(rise);
    g.setAttribute('display', setting ? 'inline' : 'none');
    placeGrid(g, box);
    const at = el('g', { transform: HZ_PLACE }, el('g', { transform: `translate(${box.x},${box.y}) scale(${r4(box.s / 300)})` }, rise));
    strokes(at, m.data, (i) => !rad.has(i), INK);
    return { box, rise, rad, ghost: strokes(at, m.data, (i) => rad.has(i), INK) };
  });

  // the lines themselves; the group is also the finished character, which shrinks into the ending
  // (the thin dark edge they wear while pale and dark swap over is drawn in one pass underneath all of them, so lines
  //  that join keep one outline between them and never look like hollow tubes)
  const rimG = el('g', { fill: 'none', stroke: RIM, 'stroke-width': 0, 'stroke-linejoin': 'round', display: 'none' }, svg);
  const ink = el('g', { fill: INK, 'stroke-linejoin': 'round' }, svg);
  const paths = ids.map((_, j) => el('path', { id: `${tag}-l${j}` }, ink));
  ids.forEach((_, j) => el('use', { href: `#${tag}-l${j}` }, rimG));

  // the copies that fly: the whole character into its side form, then a radical into each family character
  const air = el('g', {}, svg);
  const baseList = (base.strokes || []).map((_, i) => i);
  const formFl = side ? flyer(air, base, baseList, side.from.data, side.rad, def.formMap) : null;
  const baseBox = boundsOf(base, all);
  const members = family.map((m, n) => {
    const rest = rests[n], list = m.data.radStrokes || [];
    // which shape flies in: the side form, or the whole character where this one keeps it whole (心 in 恐)
    const whole = !side || (Array.isArray(def.wholeIn) ? def.wholeIn.includes(m.char) : list.length !== side.rad.length);
    const fl = list.length ? flyer(air, whole ? base : side.from.data, whole ? baseList : side.rad, m.data, list) : null;
    return Object.assign(rest, { data: m.data, list, whole, fl });
  });
  const wholeUsed = !side || members.some((m) => m.fl && m.whole);      // these turn teal at the very end:
  const sideUsed = !!side && members.some((m) => m.fl && !m.whole);     // the shapes that copies flew out of
  const ringLayer = el('g', { fill: POINT, 'fill-opacity': 0.07, stroke: POINT }, svg);

  // ---- tracing order: one line after another, longer lines taking a little longer ----
  const traced = ids.filter((id) => first.own[id] && first.W[id].some((w) => w > 0));   // (a line hiding inside its parent is not traced twice)
  const longest = Math.max(1, ...traced.map((id) => lengthOf(first.P[id])));
  // There is one pen.  A line that starts where an earlier line ends is the same pen carrying on: it waits until
  // that line is finished and starts at full width.  Any other line starts as the pen is lifting from the one before.
  const traceWin = {}, carriesOn = {};
  let clock = 0, end = 0;
  traced.forEach((id, k) => {
    const d = 0.45 + 0.55 * (lengthOf(first.P[id]) / longest), P = first.P[id];
    let t0 = clock;
    for (const other of traced.slice(0, k)) {
      const Q = first.P[other];
      if (Math.hypot(P[0] - Q[2 * K - 2], P[1] - Q[2 * K - 1]) <= JOIN) { carriesOn[id] = true; t0 = Math.max(t0, traceWin[other][1]); }
    }
    traceWin[id] = [t0, t0 + d];
    end = Math.max(end, t0 + d); clock = t0 + d * 0.88;
  });
  for (const id of traced) traceWin[id] = traceWin[id].map((t) => 0.03 + (t / end) * 0.93);
  // blooming order: stroke by stroke as the character is written
  const bloomStep = order.length > 1 ? (1 - BLOOM_SHARE) / (order.length - 1) : 0;
  const bloomLen = order.length > 1 ? BLOOM_SHARE : 1;
  const nth = ids.map((id) => order.indexOf(modern.stroke[id]));   // each line's stroke's place in the writing order (−1: none)
  // the finished stroke is drawn once, by the first of the lines that lie on it
  const leads = ids.map((id, j) => modern.stroke[id] >= 0 && ids.findIndex((other) => modern.stroke[other] === modern.stroke[id]) === j);

  const POSE = ids.map(() => new Float64Array(2 * K)), AMOUNT = new Float64Array(ids.length);
  const XP = new Float64Array(2 * K), XW = new Float64Array(K), seen = ids.map(() => '');

  /** one line part-way between stage A and stage B (its points already worked out) */
  function between(j, P, A, B, e) {
    const id = ids[j], wa = A.W[id], wb = B.W[id], ca = A.caps[id], cb = B.caps[id];
    // (a line that grows out of nothing, or shrinks away to nothing, keeps its full width while it is short)
    const we = A.dot[id] ? smooth(clamp01(e / DOT_GROW)) : B.dot[id] ? 1 - smooth(clamp01((1 - e) / DOT_GROW)) : e;
    for (let n = 0; n < K; n++) XW[n] = wa[n] + (wb[n] - wa[n]) * we;
    put(paths[j], 'd', ribbon(P, XW, lerp(A.flow[id], B.flow[id], e), lerp(ca[0], cb[0], e), lerp(ca[1], cb[1], e), lerp(ca[2], cb[2], e), lerp(ca[3], cb[3], e)));
  }

  /**
   * A copy on its way from rectangle `from` to rectangle `to`; u = how much of the flight is done (0…1).
   *   'over'  (into the side form): it rises out of its square, crosses above the arrow and comes down in the next square
   *   'down'  (into a family character): it comes off the page and floats down
   * A flight has three parts, so that two black shapes never lie half over each other looking like some other character:
   *   1. it lifts off as an exact copy of the shape it leaves, taking the colour of a thing in flight (set by the
   *      caller), a little larger, with a shadow under it;
   *   2. it stops in the open, clear of the square it left, and only there changes shape, stroke by stroke;
   *   3. it lands as the real outline of the shape that belongs there.
   * On the way it shrinks as a whole to the size it will need; its proportions change only with its strokes.
   * Returns how far off the page it is (0…1), for its colour.
   */
  const FLIGHTS = {
    over: { hop: 74, rise: [0.02, 0.3], fall: [0.7, 0.97], go: [0.16, 0.5, 0.5, 0.84], shape: [0.36, 0.66] },
    down: { hop: 0, rise: [0, 0.3], fall: [0.7, 1], go: [0.06, 0.48, 0.52, 0.95], shape: [0.36, 0.68] },
  };
  function fly(fl, from, to, u, kind) {
    const F = FLIGHTS[kind], s0 = F.shape[0], s1 = F.shape[1], on = u > 0, aloft = on && u < 1;
    const air = aloft ? smooth(within(u, 0, 0.12)) * (1 - smooth(within(u, 0.86, 1))) : 0;
    // (before it sets off it is hidden, and parked where it will land, so that nothing is written while it waits)
    const go = on ? 0.5 * smooth(within(u, F.go[0], F.go[1])) + 0.5 * smooth(within(u, F.go[2], F.go[3])) : 1;
    const m = on ? smooth(within(u, s0, s1)) : 1;
    const lift = aloft ? F.hop * smooth(within(u, F.rise[0], F.rise[1])) * (1 - smooth(within(u, F.fall[0], F.fall[1]))) : 0;
    const kw = to.w / from.w, kh = to.h / from.h, k = Math.max(kw, kh), size = lerp(1, k, go) * (1 + 0.07 * air);
    const w = from.w * size * lerp(1, kw / k, m), h = from.h * size * lerp(1, kh / k, m);
    const r = { x: lerp(from.x + from.w / 2, to.x + to.w / 2, go) - w / 2, y: lerp(from.y + from.h / 2, to.y + to.h / 2, go) - lift - h / 2, w, h };
    put(fl.g, 'display', on ? 'inline' : 'none');
    fade(fl.shade, r3(0.24 * air));
    put(fl.shade, 'transform', `translate(${fx(2.5 * air)},${fx(5 * air)})`);
    fitTo(fl.a, fl.aBox, r); fitTo(fl.b, fl.bBox, r);
    if (!fl.pairs) {
      // (strokes that cannot be read) the shape that left gives way to the shape that belongs here; the new one is in before the old one goes
      fade(fl.a, 1 - smooth(within(u, s0 + 0.1, s1)));
      fade(fl.b, smooth(within(u, s0, s1 - 0.1)));
      return air;
    }
    // the real outlines before and after the change; during it, stroke by stroke, ribbons that start as the one and end as the other
    const ribbons = aloft && u > s0 - 0.1 && u < s1 + 0.14;
    fade(fl.a, 1 - smooth(within(u, s0 - 0.05, s0 - 0.01)));
    fade(fl.b, smooth(within(u, s1 + 0.02, s1 + 0.08)));
    fade(fl.mid, ribbons ? Math.min(smooth(within(u, s0 - 0.1, s0 - 0.05)), 1 - smooth(within(u, s1 + 0.08, s1 + 0.14))) : 0);
    if (!ribbons) { for (const path of fl.paths) put(path, 'd', ''); return air; }   // (so the markup depends on the position alone)
    const ax = r.w / fl.aBox.w, ay = r.h / fl.aBox.h, bx = r.w / fl.bBox.w, by = r.h / fl.bBox.h, sa = Math.sqrt(ax * ay), sb = Math.sqrt(bx * by);
    for (let k2 = 0; k2 < fl.pairs.length; k2++) {
      const { PA, WA, PB, WB } = fl.pairs[k2];
      for (let n = 0; n < K; n++) {
        XP[2 * n] = r.x + lerp((PA[2 * n] - fl.aBox.x) * ax, (PB[2 * n] - fl.bBox.x) * bx, m);
        XP[2 * n + 1] = r.y + lerp((PA[2 * n + 1] - fl.aBox.y) * ay, (PB[2 * n + 1] - fl.bBox.y) * by, m);
        XW[n] = lerp(WA[n] * sa, WB[n] * sb, m);
      }
      put(fl.paths[k2], 'd', ribbon(XP, XW, 1, 0, 1, 0, 1));
    }
    return air;
  }

  /** Draw the whole picture for one position. Depends on nothing but `p`. */
  function draw(p) {
    const i = Math.min(Math.floor(p), last - 1), f = p - i;   // f of the way through the change from view i to view i + 1

    fade(pic, i === 0 ? lerp(1, DIM, smooth(within(f, 0.05, 0.8))) : i === 1 ? DIM * (1 - smooth(within(f, 0, 0.6))) : 0);

    // the surface behind the lines: the one of the next view fades in over (or is uncovered by) the one of this view
    const here = viewOn[i], next = viewOn[i + 1], over = zOf(next) > zOf(here);
    const span = i === nAncient ? [0.04, 0.4] : i === 1 ? [0.08, 0.62] : [0.1, 0.7];
    const shift = here === next ? 1 : smooth(within(f, span[0], span[1]));
    for (const name in back) {
      fade(back[name], here === next ? (name === here ? 1 : 0)
        : name === next ? (over ? shift : 1)
        : name === here ? (over ? (shift < 1 ? 1 : 0) : 1 - shift) : 0);
    }
    const onPaper = !setting || i < nAncient ? 0 : i === nAncient ? shift : 1;   // how far the rice paper (and the 田字格) has come in

    // the change into the modern character has two halves: the lines move onto their strokes, then the ink blooms
    const moving = i >= 1 && i <= nAncient && !(i === nAncient && f >= MOVE_END);
    if (moving) poseOrigin(model, i, i === nAncient ? f / MOVE_END : f, POSE, AMOUNT);

    for (let j = 0; j < ids.length; j++) {
      const id = ids[j], path = paths[j];
      let key, clip = 'none';
      if (i === 0) {                                          // the line is drawn over the picture
        const pen = traceWin[id] ? smooth(within(f, traceWin[id][0], traceWin[id][1])) : 0;
        key = 'trace' + pen;
        if (key !== seen[j]) {
          if (pen <= 0) put(path, 'd', '');
          else {
            const P = first.P[id], W = first.W[id], c = first.caps[id], down = carriesOn[id] ? 1 : smooth(clamp01(pen / 0.08));
            for (let n = 0; n < K; n++) {                     // the part drawn so far, as a line of its own
              const x = n * pen, a = Math.min(K - 2, Math.floor(x)), t = x - a;
              XP[2 * n] = lerp(P[2 * a], P[2 * a + 2], t); XP[2 * n + 1] = lerp(P[2 * a + 1], P[2 * a + 3], t);
              XW[n] = lerp(W[a], W[a + 1], t) * down;
            }
            put(path, 'd', ribbon(XP, XW, first.flow[id], c[0], c[1], c[2], c[3]));
          }
        }
      } else if (moving) {                                    // one form changes into the next
        key = '';                                             // (joints tie the lines together, so every line is drawn afresh)
        if (!changes[i].shown[j]) put(path, 'd', '');
        else between(j, POSE[j], stages[i - 1], stages[i], clamp01(AMOUNT[j]));
      } else {                                                // on its stroke of the modern character: the ink blooms
        const tau = i > nAncient ? 1 : nth[j] < 0 ? 0 : within(within(f, MOVE_END, 1), nth[j] * bloomStep, nth[j] * bloomStep + bloomLen);
        const whole = tau >= 1 && outlines[modern.stroke[id]];   // fully bloomed: the stroke's own outline, no clip needed
        key = 'bloom' + tau;
        if (tau > 0 && nth[j] >= 0 && !whole) clip = `url(#${tag}-${modern.stroke[id]})`;
        if (key !== seen[j]) {
          if (nth[j] < 0) put(path, 'd', '');                 // a line that is no part of the modern character has gone
          else if (whole) put(path, 'd', leads[j] ? whole : '');
          else {
            const bare = modern.W[id], cover = modern.cover[id], along = modern.along[id];
            for (let n = 0; n < K; n++) {
              // the swelling starts where the brush lands and runs along the stroke
              const b = tau > 0 ? spread(clamp01(tau * (1 + SWEEP) - lerp(along[0], along[1], n / (K - 1)) * SWEEP)) : 0;
              XW[n] = bare[n] + (cover[n] - bare[n]) * b;
            }
            put(path, 'd', ribbon(modern.P[id], XW, 1, 0, 1, 0, 1));
          }
        }
      }
      seen[j] = key;
      put(path, 'clip-path', clip);
    }

    // ---- the ending ----
    // formT: how far the whole character has got in becoming its side form;  famT: how far the family has got
    const formT = !side ? 0 : i === vModern ? f : i > vModern ? 1 : 0;
    const famT = i === last - 1 ? f : 0;
    const up = settle(within(famT, 0, 0.2));
    const inkBox = !side ? mixBox(BIG, TOP_ONE, settle(within(famT, 0, 0.22)))
      : famT > 0 ? mixBox(FORM_L, TOP_L, up) : mixBox(BIG, FORM_L, settle(within(formT, 0, 0.34)));
    const sideBox = mixBox(FORM_R, TOP_R, up);
    place(ink, inkBox); place(rimG, inkBox);
    placeGrid(gridInk, inkBox); fade(gridInk, onPaper);

    // the colour of the lines: that of the surface they are on; at the very end the radical turns teal
    const tealT = smooth(within(famT, 0.93, 1));
    let fill = INK, rim = 0;
    if (i >= vModern) fill = wholeUsed ? mixColor(INK, TEAL, tealT) : INK;
    else if (inkOf[i] === inkOf[i + 1]) fill = inkOf[i];
    else {
      const c0 = lerp(span[0], span[1], 0.34), c1 = lerp(span[0], span[1], 0.7);
      fill = mixColor(inkOf[i], inkOf[i + 1], smooth(within(f, c0, c1)));
      if (darkOf[i] !== darkOf[i + 1]) rim = Math.sin(Math.PI * within(f, c0 - 0.07, c1 + 0.07));
    }
    put(ink, 'fill', fill);
    put(rimG, 'display', rim > 0.004 ? 'inline' : 'none');     // (below that the edge is thinner than a hundredth of a unit)
    put(rimG, 'stroke-width', fx(2.4 * rim));

    put(fam, 'display', formT > 0 || famT > 0 ? 'inline' : 'none');
    if (side) {
      // the whole character steps aside; a copy of it rises, crosses over the arrow, narrows in the air and lands as
      // the side form in its own square.  In flight it is warm red ("look here"); landed, it is ink again.
      fade(gridSide, setting ? smooth(within(formT, 0.2, 0.36)) : 0); placeGrid(gridSide, sideBox);
      const shown = within(formT, 0.26, 0.4);
      fade(arrow, smooth(shown));
      put(arrow, 'transform', `translate(${fx((inkBox.x + inkBox.s + sideBox.x) / 2 - 8 * (1 - settle(shown)))},${fx(sideBox.y + sideBox.s / 2)}) scale(${r4(sideBox.s / FORM_R.s)})`);
      const air = fly(formFl, inBox(formFl.aBox, inkBox), inBox(formFl.bBox, sideBox), within(formT, 0.38, 0.97), 'over');
      put(formFl.g, 'fill', formT < 1 ? mixColor(INK, POINT, air) : sideUsed ? mixColor(INK, TEAL, tealT) : INK);
    }
    for (let n = 0; n < members.length; n++) {
      // each family character arrives with the radical's place left faint; then a copy of the radical lifts off, already
      // teal (so it is never mistaken for part of the black shape it leaves), floats down, takes its new shape and drops in
      const m = members[n], come = within(famT, 0.07 + 0.04 * n, 0.24 + 0.04 * n);
      fade(m.rise, smooth(come)); put(m.rise, 'transform', `translate(0,${fx(12 * (1 - settle(come)))})`);
      if (!m.fl) continue;
      const off = 0.24 + 0.205 * n, u = within(famT, off, off + 0.3);
      fly(m.fl, inBox(m.fl.aBox, m.whole ? inkBox : sideBox), inBox(m.fl.bBox, m.box), u, 'down');
      put(m.fl.g, 'fill', mixColor(INK, TEAL, smooth(within(u, 0, 0.1))));
      put(m.ghost, 'opacity', r3(GHOST * (1 - smooth(within(u, 0.78, 0.97)))));
    }
  }

  // ---- pointing at the lines a sentence is about ----
  let aimed = null, sentence = -1;      // aimed: { lines: [j…], rings: [node…], from, to, scale }

  function unpoint() {
    if (!aimed) return;
    for (const j of aimed.lines) for (const name of ['fill', 'stroke', 'stroke-width']) drop(paths[j], name);
    for (const node of aimed.rings) memo.delete(node);
    ringLayer.textContent = '';
    aimed = null;
  }

  /** get ready to point at what a script entry names, in the view it names (which is the view now showing, at rest) */
  function aim(entry) {
    unpoint();
    const v = entry.view, lines = [], rings = [];
    if (v >= 1) {
      // once the strokes have bloomed, a stroke is drawn by one of the lines that share it: point at the whole stroke
      const want = new Set(entry.lines), wantStrokes = new Set(entry.lines.map((id) => modern.stroke[id]).filter((n) => n >= 0));
      ids.forEach((id, j) => { if (v >= vModern ? wantStrokes.has(modern.stroke[id]) : want.has(id)) lines.push(j); });
    }
    const ring = (r, pad) => rings.push(el('rect', { x: fx(r.x - pad), y: fx(r.y - pad), width: fx(r.w + 2 * pad), height: fx(r.h + 2 * pad), rx: 7, opacity: 0 }, ringLayer));
    const some = (list, ns) => (n) => ns.some((k) => list[k] === n);
    if (entry.form && (v === last || v === vForm)) {
      if (side) ring(inBox(entry.form === 'all' ? formFl.bBox : boundsOf(side.from.data, some(side.rad, entry.form)), v === last ? TOP_R : FORM_R), 5);
      else ring(inBox(baseBox, TOP_ONE), 5);
    }
    if (entry.family && v === last) {
      for (const m of members) if (m.fl) ring(inBox(entry.family === 'all' ? m.fl.bBox : boundsOf(m.data, some(m.list, entry.family)), m.box), 4);
    }
    const box = v === last ? (side ? TOP_L : TOP_ONE) : v === vForm ? FORM_L : BIG;
    aimed = {
      lines, rings, scale: box.s / 300,
      from: v === last && wholeUsed ? TEAL : inkOf[v], to: darkOf[v] ? POINT_PALE : POINT,
    };
  }

  /** show the pointing: c = how far the red has come in (0…1), level = how swollen the lines are just now (0…1) */
  function glow(c, level) {
    if (!aimed) return;
    const colour = mixColor(aimed.from, aimed.to, c), w = fx((1.1 * c + 2.6 * level) / aimed.scale);
    for (const j of aimed.lines) { put(paths[j], 'fill', colour); put(paths[j], 'stroke', colour); put(paths[j], 'stroke-width', w); }
    for (const node of aimed.rings) { put(node, 'opacity', r3(c * (0.78 + 0.22 * level))); put(node, 'stroke-width', fx(2 + 1.4 * level)); }
  }

  // ---- moving the position over time ----
  // turnNo counts the commands given: a callback (onStage, onPosition) may itself give a command, and then the
  // command that was being carried out must stop instead of drawing over it
  let pos = 0, index = 0, told = -1, run = null, raf = 0, dead = false, turnNo = 0;
  const tell = () => { if (index !== told) { told = index; if (opts.onStage) opts.onStage(index, labels[index], views[index]); } };
  const show = (p) => { pos = p; draw(p); if (opts.onPosition) opts.onPosition(p); };
  const moving = () => !!run && !run.arrived;

  /** end whatever is running; its promise resolves with `finished` */
  function halt(finished) {
    turnNo++;
    if (raf) win.cancelAnimationFrame(raf);
    raf = 0;
    const r = run;
    run = null;
    if (r) r.resolve(finished);
  }

  /**
   * run a list of steps: { from, to, ms } moves the position, { ms } alone waits, { arrive: entry } keeps the promise
   * and starts pointing, { pulse: n, ms } swells the pointed lines n times; `index` is announced as a step begins
   */
  function start(steps) {
    halt(false);
    return new Promise((resolve) => {
      run = { steps, n: 0, t: 0, then: 0, resolve, arrived: false };
      raf = win.requestAnimationFrame(tick);
    });
  }

  function tick(now) {
    raf = 0;
    const r = run;
    if (!r) return;
    r.t += r.then ? Math.min(now - r.then, 64) : 0;           // a stalled tab resumes where it left off
    r.then = now;
    try { advance(r); } catch (err) { if (run === r) halt(false); throw err; }   // (a callback that throws ends the run; it is not left hanging)
  }

  function advance(r) {
    for (;;) {
      const s = r.steps[r.n];
      if (!s) return halt(true);
      if (s.index !== undefined && !s.told) { s.told = true; index = s.index; tell(); if (run !== r) return; }
      if (s.arrive && !r.arrived) { r.arrived = true; aim(s.arrive); glow(0, 0); r.resolve(true); }
      const t = s.ms > 0 ? Math.min(1, r.t / s.ms) : 1;
      if (s.to !== undefined) show(lerp(s.from, s.to, t));
      if (s.pulse) glow(clamp01(r.t / 280), t < 1 ? Math.pow(Math.sin(Math.PI * t * s.pulse), 2) : 0);
      if (run !== r) return;                                  // a callback took over
      if (t < 1) break;
      r.t = 0; r.n++;
    }
    raf = win.requestAnimationFrame(tick);
  }

  /** the start of every command: nothing is pointed at any more */
  const fresh = () => { unpoint(); sentence = -1; };

  /** Jump to any moment: 2 is view 2 at rest, 2.5 is halfway through the change from view 2 to view 3. */
  function seek(p) {
    if (dead) return;
    halt(false);
    fresh();
    const mine = turnNo;
    p = Math.max(0, Math.min(last, +p || 0));
    index = Math.floor(p); tell();
    if (mine === turnNo) show(p);
  }

  /**
   * set off along a route.  `index` is the view the player is heading to from the moment the command is given (not
   * one frame later), so several commands given in a row, or in a tab that draws no frames, each see the one before.
   */
  function depart(steps) {
    halt(false);
    const mine = turnNo;
    index = steps[0].index; steps[0].told = true; tell();
    return mine === turnNo ? start(steps) : Promise.resolve(false);   // (onStage itself gave a command: that one stands)
  }

  /** the steps that take the position to view `to`: forwards, views in between flick past and the last change plays in full */
  function route(to, full) {
    const steps = [];
    if (to > pos && full) {                                   // every change on the way is played, with a short rest between
      for (let v = Math.floor(pos) + 1; v <= to; v++) {
        const at = Math.max(pos, v - 1);
        if (steps.length) steps.push({ ms: REST / speed });
        steps.push({ from: at, to: v, ms: durations[v - 1] * (v - at), index: v });
      }
    } else if (to > pos) {
      const lead = Math.max(pos, to - 1);
      if (lead > pos) steps.push({ from: pos, to: lead, ms: (FAST / speed) * (lead - pos) });
      steps.push({ from: lead, to, ms: durations[to - 1] * (to - lead) });
    } else if (to < pos) steps.push({ from: pos, to, ms: Math.min(900, BACK * (pos - to)) / speed });
    else steps.push({ ms: 0 });
    if (steps[0].index === undefined) steps[0].index = to;
    return steps;
  }

  /** Go to view i. Resolves true when it arrives, false if something else took over first. */
  function goTo(i, animate = true) {
    if (dead) return Promise.resolve(false);
    fresh();
    const to = Math.max(0, Math.min(last, Math.round(+i || 0)));
    if (!animate || calm) {
      halt(false);
      const mine = turnNo;
      index = to; tell();
      if (mine === turnNo) show(to);
      return Promise.resolve(mine === turnNo);
    }
    return depart(route(to, false));
  }

  /**
   * Show story sentence n: go to its view (every change on the way plays in full, unless it is more than three
   * views ahead), then point at its lines.  Resolves true on reaching the view; the pointing carries on after that.
   */
  function line(n, animate = true) {
    if (dead) return Promise.resolve(false);
    fresh();
    if (typeof n === 'string' && n.trim() !== '') n = +n;     // ('2' means 2, as it does for goTo)
    const entry = Number.isInteger(n) && script[n] ? script[n] : null, to = entry ? entry.view : 0;
    sentence = entry ? n : -1;
    if (!animate || calm) {
      halt(false);
      const mine = turnNo;
      index = to; tell();
      if (mine !== turnNo) return Promise.resolve(false);
      show(to);
      if (entry) { aim(entry); glow(1, 0); }
      return Promise.resolve(true);
    }
    const steps = route(to, to - Math.floor(pos) <= 3);
    if (entry) steps.push({ arrive: entry, ms: 0 }, { pulse: PULSES, ms: (PULSES * PULSE_MS) / speed });
    return depart(steps);
  }

  /**
   * Play to the family, resting `pause` ms on each view on the way.  `from` is the position to start at: 0 (the
   * default) looks at the picture for a moment first; anywhere else carries straight on, finishing the change it is
   * in the middle of.  Resolves true if it reached the end.
   */
  function play(pause = 1100, from = 0) {
    if (dead) return Promise.resolve(false);
    halt(false);
    fresh();
    const mine = turnNo, p = Math.max(0, Math.min(last, +from || 0)), v0 = Math.floor(p);
    index = v0; tell();
    if (mine === turnNo) show(p);
    if (mine !== turnNo) return Promise.resolve(false);
    const steps = [];
    for (let v = v0 + 1; v <= last; v++) {
      const at = Math.max(p, v - 1);                          // where this change is picked up
      if (v - 1 > v0 || p === 0) steps.push({ ms: pause });
      steps.push({ from: calm ? v : at, to: v, ms: calm ? 0 : durations[v - 1] * (v - at), index: v });
    }
    return start(steps);
  }

  /** Stop, empty the <svg> and let go of everything. The player does nothing after this. */
  function destroy() {
    if (dead) return;
    halt(false);
    dead = true;
    aimed = null;
    memo.clear();
    tags.delete(tag);
    // (if another player has taken this <svg> over since, what is in it now is that player's: leave it alone)
    if (OWNERS.get(svg) === destroy) { OWNERS.delete(svg); svg.textContent = ''; }
  }

  draw(0);
  tell();
  return {
    labels, views, durations,
    script: script.map(({ view, lines, form, family }) => ({ view, lines, form, family })),
    lines: ids.map((id, j) => ({ id, node: paths[j], stroke: modern.stroke[id] })),
    get index() { return index; },
    get position() { return pos; },
    get playing() { return moving(); },
    get sentence() { return sentence; },
    seek, goTo, play, line, destroy,
    // stop: freeze.  The player is then *at* the view the picture shows (the one the unfinished change started from),
    // so next() finishes that change and prev() goes back to its start.  (Anything pointed at stays pointed at, at rest.)
    stop() {
      if (dead) return;
      halt(false);
      if (!aimed) sentence = -1;                                // (stopped on the way to a sentence: that sentence was never shown)
      const mine = turnNo;
      index = Math.floor(pos); tell();
      if (mine === turnNo) glow(1, 0);
    },
    next: () => goTo(index + 1),
    // prev: one view back; from the middle of a change (moving or stopped) back to the view that change started from
    prev: () => goTo(moving() ? Math.min(index - 1, Math.floor(pos)) : pos > index ? index : index - 1),
  };
}
