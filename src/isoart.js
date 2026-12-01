// Pictures for the isometric view that stand upright (seen from the side, a little from above), drawn in code
// in the same palettes as art.js. Drawn at RES fine pixels a world pixel; c.w and c.h give the size in world px.
import { RES } from './art.js';
import { makeRng } from './rand.js';

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;
function hash(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * RES); c.height = Math.round(h * RES); c.w = w; c.h = h;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  return [c, g];
}

// the tree kinds of art.js (TREES): crown radius, kind, crown palette dark to light
export const TREES_ISO = [
  { r: 5.4, kind: 'oak', c: ['#2c4326', '#456538', '#587a43', '#748f50', '#8ea35e'] },
  { r: 4.4, kind: 'oak', c: ['#2c4126', '#43633a', '#557743', '#6c8a4c', '#859d58'] },
  { r: 6.0, kind: 'pine', c: ['#1f3322', '#2c4630', '#385739', '#4a6b45', '#5d7d50'] },
  { r: 3.8, kind: 'birch', c: ['#3a4f2c', '#5a7845', '#6e8d50', '#88a35e', '#a3b66d'] },
];
const BARK = ['#3e2c1c', '#5a4028', '#6e5234'].map(hex), BIRCH = ['#8a8270', '#d8d2bf', '#ece6d2'].map(hex);

// A tree standing up: a trunk and a crown of rounded lobes (oak, birch) or tiers (pine), lit from the left.
// The foot of the trunk is at the bottom middle of the canvas (foot: [x, y] in world px).
export function drawTreeIso(v, sub = 0) {
  const t = TREES_ISO[v], r = t.r * (1 + (sub - 1) * 0.08), rng = makeRng(v * 31 + sub * 7 + 3);
  const crownH = t.kind === 'pine' ? r * 2.5 : r * 1.6, trunk = t.kind === 'pine' ? 1.5 : t.kind === 'birch' ? 3.5 : 2.2;
  const W = Math.ceil(r * 2.4 + 3), H = Math.ceil(crownH + trunk + r * 0.9 + 2);
  const [c, g] = canvas(W, H);
  const FW = W * RES, FH = H * RES, cx = FW / 2, foot = FH - 1;
  const f = (x, y, col) => { g.fillStyle = css(col); g.fillRect(x, y, 1, 1); };
  const C = t.c.map(hex), T = [];
  for (let k = 0; k < C.length; k++) { T.push(C[k]); if (k < C.length - 1) T.push(C[k].map((q, i) => (q + C[k + 1][i]) >> 1)); }
  const R = r * RES;
  // the trunk: lit on the left, dark on the right
  const tw = t.kind === 'birch' ? 1 : 2, ttop = foot - Math.round((trunk + crownH * 0.35) * RES);
  for (let y = ttop; y <= foot; y++) for (let x = -tw; x < tw; x++) {
    const P = t.kind === 'birch' ? BIRCH : BARK;
    let col = x < -tw + 1 ? P[2] : x >= tw - 1 ? P[0] : P[1];
    if (t.kind === 'birch' && hash(x, y >> 1, 5) < 0.18) col = hex('#3a3a30');
    f(cx + x, y, col);
  }
  // the crown
  const base = foot - trunk * RES;                         // the crown's lowest point
  const lobes = [];
  if (t.kind === 'pine') {
    // tiers: each a wide shallow cone, narrowing up to a point
    for (let k = 0; k < 4; k++) lobes.push({ y: base - k * crownH * RES / 4.2, w: R * (1 - k * 0.22), h: crownH * RES / 3.4 });
  } else {
    const cy = base - crownH * RES * 0.5;
    lobes.push([0, cy, R * 0.8, R * 0.72]);
    const n = t.kind === 'birch' ? 3 : 4 + (sub % 2), a0 = rng.range(0, 6.28);
    for (let k = 0; k < n; k++) { const a = a0 + k * 6.28 / n + rng.range(-0.4, 0.4); lobes.push([Math.cos(a) * R * 0.5, cy + Math.sin(a) * R * 0.36, R * rng.range(0.45, 0.58), R * rng.range(0.42, 0.52)]); }
  }
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5;
    let l = null, edge = false;
    if (t.kind === 'pine') {
      for (const tr of lobes) {
        const top = tr.y - tr.h, u = (dy - top) / tr.h;        // 0 at the tier's tip, 1 at its skirt
        if (u < 0 || u > 1) continue;
        const half = tr.w * u + 1;
        if (Math.abs(dx) > half) continue;
        const q = -dx / half * 0.7 + (1 - u) * 0.35 - 0.1;
        if (l === null || q > l - 0.4) { l = q + (hash(x >> 1, y, 9) - 0.5) * 0.3; edge = Math.abs(dx) > half - 1.2 || u > 0.93; }
      }
    } else {
      let best = -9, bl = null;
      for (const lb of lobes) { const ex = (dx - lb[0]) / lb[2], ey = (dy - lb[1]) / lb[3], d = Math.hypot(ex, ey); if (d < 1 && 1 - d + (lb === lobes[0] ? 0 : 0.15) - (ey > 0 ? 0.1 : 0) > best) { best = 1 - d; bl = [ex, ey, d]; } }
      if (bl) {
        l = -bl[0] * 0.7 - bl[1] * 0.55 + 0.1;
        const row = Math.floor(y / 3), cl = Math.floor((x + (row % 2) * 1.5) / 3), i = (x + (row % 2) * 1.5) - cl * 3, j = y - row * 3;
        l += (hash(cl, row, v * 5 + sub) - 0.5) * 0.5;
        if (i < 1 && j < 1) l += 0.28; else if (i >= 2 && j >= 2) l -= 0.32; else if (i + j >= 3) l -= 0.12;
        edge = bl[2] > 0.9;
      }
    }
    if (l === null) continue;
    let k = l > 0.95 ? 8 : l > 0.7 ? 7 : l > 0.45 ? 6 : l > 0.2 ? 5 : l > -0.05 ? 4 : l > -0.35 ? 3 : l > -0.65 ? 2 : 1;
    if (edge) k = Math.min(k, l > 0.5 && dx < 0 ? 3 : 1);
    f(x, y, T[Math.min(T.length - 1, k)]);
  }
  c.footY = 0.5; // world px from the canvas bottom to the foot
  return c;
}

// A soft round shadow for a tree, cast on the ground to the right (east) of its foot; drawn flat, laid on the ground.
export function drawTreeShadow(v) {
  const r = TREES_ISO[v].r, W = Math.ceil(r * 4), H = Math.ceil(r * 2.2);
  const [c, g] = canvas(W, H);
  for (let y = 0; y < H * RES; y++) for (let x = 0; x < W * RES; x++) {
    const ex = (x + 0.5 - W * RES * 0.55) / (W * RES * 0.42), ey = (y + 0.5 - H * RES / 2) / (H * RES * 0.42), d = Math.hypot(ex, ey);
    if (d < 1) { g.fillStyle = d < 0.8 ? 'rgba(20,30,15,0.34)' : 'rgba(20,30,15,0.18)'; g.fillRect(x, y, 1, 1); }
  }
  return c;
}
