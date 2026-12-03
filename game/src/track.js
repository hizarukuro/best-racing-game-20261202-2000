// track.js — the Lantern Circuit: a closed street loop through the night market.
//
// The circuit is a closed Catmull-Rom spline through the control points below,
// sampled into a dense centreline. Everything the rest of the game needs is
// precomputed here once: arc length, tangents, curvature (so the AI knows where
// to brake), the start/finish gate, the market stalls that line the corners
// and the strings of lanterns hung across the road.

export const ROAD_HALF = 64; // half the road width, in world pixels
export const TOTAL_LAPS = 3;
export const FIELD_SIZE = 6;

// Control points of the loop, in driving order: along the bottom straight,
// up the right side into the hairpin, back through the market S-bend,
// across the top and down the long left sweeper to the finish gate.
const CONTROL = [
  [420, 1420], [1150, 1470], [1830, 1410], [2260, 1240],
  [2360, 880], [2140, 600], [1740, 700], [1500, 430],
  [1060, 520], [760, 290], [390, 430], [300, 860],
  [330, 1160],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function buildCentreline() {
  const pts = CONTROL.map(([x, y]) => ({ x, y }));
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.max(8, Math.round(segLen / 6));
    for (let s = 0; s < steps; s++) raw.push(catmull(p0, p1, p2, p3, s / steps));
  }
  // Arc length and tangent at every sample.
  const count = raw.length;
  const samples = new Array(count);
  let length = 0;
  for (let i = 0; i < count; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % count];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    samples[i] = { x: a.x, y: a.y, s: length, angle: Math.atan2(b.y - a.y, b.x - a.x), curve: 0 };
    length += seg;
  }
  // Curvature: how fast the tangent turns, smoothed over a short window.
  for (let i = 0; i < count; i++) {
    let turn = 0;
    for (let k = -3; k <= 3; k++) {
      const a = samples[(i + k + count) % count].angle;
      const b = samples[(i + k + 1 + count) % count].angle;
      let d = b - a;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      turn += d;
    }
    const prev = samples[(i - 3 + count) % count];
    const next = samples[(i + 4) % count];
    const span = Math.max(1, Math.hypot(next.x - prev.x, next.y - prev.y));
    samples[i].curve = Math.abs(turn) / span;
  }
  return { samples, length };
}

const centre = buildCentreline();
export const SAMPLES = centre.samples;
export const TRACK_LENGTH = centre.length;

// The market's centre of mass: "outward" for stalls and lantern poles means
// away from this point, so dressing never lands on the road itself.
const CENTROID = (() => {
  let x = 0;
  let y = 0;
  for (const p of SAMPLES) { x += p.x; y += p.y; }
  return { x: x / SAMPLES.length, y: y / SAMPLES.length };
})();

export function sampleAt(index) {
  const n = SAMPLES.length;
  return SAMPLES[((index % n) + n) % n];
}

// Point at arc distance s (wrapping), with its tangent angle.
export function pointAt(s) {
  const n = SAMPLES.length;
  const wrapped = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  // Binary search for the sample at or just before s.
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (SAMPLES[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = SAMPLES[lo];
  const b = SAMPLES[(lo + 1) % n];
  const segLen = Math.max(0.001, ((b.s - a.s) + TRACK_LENGTH) % TRACK_LENGTH);
  const t = Math.min(1, (wrapped - a.s) / segLen);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: a.angle, curve: a.curve, index: lo };
}

// Nearest centreline sample to a world point, searched around a hint index so
// a racer's progress can be tracked frame to frame without a global search.
export function nearestIndex(x, y, hint, window = 40) {
  const n = SAMPLES.length;
  let best = hint;
  let bestD = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (((hint + k) % n) + n) % n;
    const dx = SAMPLES[i].x - x;
    const dy = SAMPLES[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// How far off the racing surface a point is: 0 on the road, growing outside.
export function offRoadAmount(x, y, hint) {
  const i = nearestIndex(x, y, hint);
  const p = SAMPLES[i];
  const d = Math.hypot(x - p.x, y - p.y);
  return Math.max(0, d - ROAD_HALF);
}

// Market stalls: striped-awning booths set just off the road at the corners,
// each a solid circle a tuk-tuk can scrape. Placed by arc fraction so they
// always sit outside the kerb, on the side away from the market centre.
const AWNING_PAIRS = [
  ['#ef476f', '#ffd166'], ['#06d6a0', '#f4f1de'], ['#4cc9f0', '#ff8fa3'],
  ['#ffd166', '#e07a5f'], ['#9b5de5', '#f1fa8c'], ['#ff9f1c', '#2ec4b6'],
];
export const STALLS = (() => {
  const fractions = [0.045, 0.13, 0.215, 0.30, 0.385, 0.47, 0.555, 0.64, 0.725, 0.81, 0.885, 0.955];
  return fractions.map((f, i) => {
    const p = pointAt(f * TRACK_LENGTH);
    const away = Math.atan2(p.y - CENTROID.y, p.x - CENTROID.x);
    const dist = ROAD_HALF + 52;
    const [c1, c2] = AWNING_PAIRS[i % AWNING_PAIRS.length];
    return {
      x: p.x + Math.cos(away) * dist,
      y: p.y + Math.sin(away) * dist,
      angle: p.angle,
      r: 34,
      c1,
      c2,
      name: ['NOODLE', 'MANGO RICE', 'SATAY', 'ROTI', 'ICED TEA', 'DURIAN', 'FLOWERS', 'LANTERNS', 'SILK', 'SPICES', 'PRAWNS', 'SWEETS'][i],
    };
  });
})();

// Lantern strings: catenary rows of glowing paper lanterns hung across the
// road every stretch of straight and into the corners.
export const LANTERN_STRINGS = (() => {
  const strings = [];
  const every = 520;
  for (let s = 260; s < TRACK_LENGTH; s += every) {
    const p = pointAt(s);
    const nx = Math.cos(p.angle + Math.PI / 2);
    const ny = Math.sin(p.angle + Math.PI / 2);
    const reach = ROAD_HALF + 30;
    strings.push({
      x1: p.x - nx * reach, y1: p.y - ny * reach,
      x2: p.x + nx * reach, y2: p.y + ny * reach,
      sag: 16 + ((s / every) % 3) * 5,
      phase: (s * 0.37) % (Math.PI * 2),
    });
  }
  return strings;
})();

// The start/finish gate stands at arc distance 0.
export const START = pointAt(0);
