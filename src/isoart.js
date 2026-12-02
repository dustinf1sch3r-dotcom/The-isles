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

// the tree kinds of art.js (TREES), sized up for the upright view as in the mockup Dustin picked: crown radius
// in world px, kind, crown palette dark to light
export const TREES_ISO = [
  { r: 7.0, kind: 'oak', c: ['#18240f', '#24361a', '#314720', '#41592a', '#546c33', '#6a7f3c'] },
  { r: 5.8, kind: 'oak', c: ['#1a2512', '#28381c', '#364a24', '#48602d', '#5c7437', '#738a42'] },
  { r: 6.4, kind: 'pine', c: ['#13200f', '#1d3017', '#273f1e', '#334f27', '#436232', '#56763e'] },
  { r: 4.8, kind: 'birch', c: ['#223219', '#364d25', '#48632e', '#5d7a38', '#768f44', '#90a652'] },
];
const BARK = ['#3e2c1c', '#5a4028', '#6e5234'].map(hex), BIRCH = ['#8a8270', '#d8d2bf', '#ece6d2'].map(hex);
const sizeOf = (v, sub) => TREES_ISO[v].r * (1 + (sub - 1) * 0.1);
// where the crown's middle stands above the foot (world px), and how far the shadow of it falls on the ground
const crownZ = (t, r) => t.kind === 'pine' ? r * 2.0 : t.kind === 'birch' ? r * 2.0 : r * 1.6;

// A tree standing up, in the mockup's manner: a short trunk and a lumpy round crown shaded as a ball, lit from
// the upper left, a few plain tones and a dark rim (oak, birch: a taller, paler oval); a pine is stacked tiers.
// The foot of the trunk is at the bottom middle of the canvas.
export function drawTreeIso(v, sub = 0) {
  const t = TREES_ISO[v], r = sizeOf(v, sub), cz = crownZ(t, r), pine = t.kind === 'pine', birch = t.kind === 'birch';
  const ry = birch ? r * 1.25 : pine ? r * 1.6 : r;               // the crown's half height
  const W = Math.ceil(r * 2 + 4), H = Math.ceil(cz + ry + 2);
  const [c, g] = canvas(W, H);
  const FW = W * RES, FH = H * RES, cx = FW / 2, foot = FH - 1;
  const f = (x, y, col) => { g.fillStyle = css(col); g.fillRect(x, y, 1, 1); };
  const C = t.c.map(hex), ph = sub * 1.7 + v;
  // the trunk, lit on its left: up into the crown
  const tw = birch ? RES / 2 : RES, ttop = foot - Math.round(cz * RES);
  for (let y = ttop; y <= foot; y++) for (let x = -tw; x < tw; x++) {
    const P = birch ? BIRCH : BARK;
    let col = x === -tw ? P[2] : x === tw - 1 ? P[0] : P[1];
    if (birch && hash(x >> 1, (y / (RES / 2)) | 0, 5) < 0.2) col = hex('#3a3a30');
    if (!birch && y < ttop + (foot - ttop) * 0.55) col = P[0];   // in the crown's shade
    f(cx + x, y, col);
    if (!birch && y >= foot - 1) { f(cx - tw - 1, y, P[1]); f(cx + tw, y, P[0]); }   // roots
  }
  const R = r * RES, RY = ry * RES, ccy = foot - cz * RES;
  if (pine) {
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - ccy;
      // four tiers from the top, each a cone whose skirt hangs over the top of the one below
      let l = null, d = 0;
      for (let k = 0; k < 4 && l === null; k++) {
        const bot = -RY + (k + 1) * RY / 2 + (hash(x >> 1, k, 4 + sub) < 0.5 ? 1 : 0), hgt = RY / 2 * 1.55, u = (dy - (bot - hgt)) / hgt;   // 0 at its tip, 1 at its skirt
        if (u < 0 || u > 1) continue;
        const half = R * (0.25 + 0.75 * (k + 1) / 4) * Math.pow(u, 0.85) * (1 + 0.08 * Math.sin(dx * 1.7 + ph + k) + (hash(y >> 1, k, 7 + sub) - 0.5) * 0.22) + 0.5;   // ragged boughs
        if (Math.abs(dx) > half) continue;
        d = Math.abs(dx) / half > 0.9 ? 1 : 0;
        l = -dx / half * 0.8 + (1 - u) * 0.35 + (hash(x >> 1, y, 9 + sub) - 0.5) * 0.45 - (u > 0.8 ? 0.55 : 0);
      }
      if (l === null) continue;
      // needles: short strokes along each tier, a step lighter on their upper edge
      const nd = ((x + (y >> 1)) % 3 === 0) ? 0.18 : ((y & 1) ? -0.12 : 0);
      const L2 = l + nd;
      f(x, y, d ? C[0] : L2 > 0.9 ? C[5] : L2 > 0.55 ? C[4] : L2 > 0.2 ? C[3] : L2 > -0.15 ? C[2] : C[1]);
    }
  } else clumps(f, FW, FH, cx, ccy, R, RY, C, makeRng(v * 31 + sub * 7 + 3), birch, birch ? BIRCH : BARK);
  c.footY = 0.5; // world px from the canvas bottom to the foot
  return c;
}

// A leafy crown, in the reference's manner: many small sprays of leaves set round a ball, back to front, each
// with a lit cap on its upper left and a shaded lower right, their tone by where they sit on the ball (lit from the
// upper left, the underside deep in shade). Between them the crown's dark inside shows, and here and there a gap
// right through where the boughs show. The edge is ragged, the rim dark on the lower right.
const LIGHT = (() => { const l = [-0.62, -0.62, 0.48], n = Math.hypot(...l); return l.map(q => q / n); })();
function clumps(f, FW, FH, cx, ccy, R, RY, C, rng, birch, P) {
  const own = new Int16Array(FW * FH).fill(-1), tone = new Int8Array(FW * FH);
  // the boughs: from the top of the trunk out toward the crown's edge, thinning
  const by = ccy + RY * 0.45;
  for (let k = 0; k < 4; k++) {
    const a = -Math.PI / 2 + (k - 1.5) * 0.55 + rng.range(-0.15, 0.15), L = rng.range(0.55, 0.8);
    const ex = cx + Math.cos(a) * R * L, ey = by + Math.sin(a) * RY * L * 1.1, n = Math.ceil(Math.hypot(ex - cx, ey - by));
    for (let q = 0; q <= n; q++) {
      const t = q / n, x = Math.round(cx + (ex - cx) * t), y = Math.round(by + (ey - by) * t), w = t < 0.5 && !birch ? 2 : 1;
      for (let d = 0; d < w; d++) f(x + d, y, d ? P[0] : P[1]);
    }
  }
  // the crown's dark inside: a ragged ball, with holes
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const ex = (x + 0.5 - cx) / (R * 0.86), ey = (y + 0.5 - ccy) / (RY * 0.86), d = Math.hypot(ex, ey);
    if (d > 1) continue;
    const hole = hash(x >> 2, y >> 2, 31) < 0.16 + d * 0.18 && d > 0.35;
    if (hole) continue;
    own[y * FW + x] = 0; tone[y * FW + x] = hash(x, y, 33) < 0.3 ? 1 : 0;
  }
  // the sprays: points round the ball, the front ones last
  const list = [], count = birch ? 24 : 34;
  for (let k = 0; k < count; k++) {
    let x, y, z; do { x = rng.range(-1, 1); y = rng.range(-1, 1); z = rng.range(-1, 1); } while (x * x + y * y + z * z > 1);
    const m = Math.hypot(x, y, z) || 1, s2 = 0.55 + 0.45 * Math.cbrt(m);   // pushed out toward the surface
    list.push([x / m * s2, y / m * s2, z / m * s2]);
  }
  list.sort((p, q) => p[2] - q[2]);
  list.forEach((p, i) => {
    const id = i + 1, px = cx + p[0] * R * 0.82, py = ccy + p[1] * RY * 0.82, cr = R * (birch ? 0.2 : 0.22) * rng.range(0.8, 1.2), cry = cr * 0.85;
    const g = p[0] * LIGHT[0] + p[1] * LIGHT[1] + p[2] * LIGHT[2];
    const base = g > 0.55 ? 4 : g > 0.2 ? 3 : g > -0.2 ? 2 : 1;
    const sp = rng.range(0, 6.28);
    for (let y = Math.floor(py - cry - 1); y <= py + cry + 1; y++) for (let x = Math.floor(px - cr - 1); x <= px + cr + 1; x++) {
      if (x < 0 || y < 0 || x >= FW || y >= FH) continue;
      const ex = (x + 0.5 - px) / cr, ey = (y + 0.5 - py) / cry, ang = Math.atan2(ey, ex);
      const d = Math.hypot(ex, ey) / (1 + 0.18 * Math.sin(ang * 5 + sp) + 0.1 * Math.sin(ang * 9 + sp * 2));   // leafy edge
      if (d > 1) continue;
      let k = base;
      const lit = -(ex + ey);
      if (lit > 0.5 && d < 0.85) k++;
      if (ex + ey > 0.6) k--;
      const h = hash(x, y, id + 17);
      if (h < 0.1) k++; else if (h > 0.9) k--;
      own[y * FW + x] = id; tone[y * FW + x] = Math.max(1, Math.min(5, k));
    }
  });
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = own[y * FW + x]; if (i < 0) continue;
    let k = tone[y * FW + x];
    const at = (xx, yy) => xx < 0 || yy < 0 || xx >= FW || yy >= FH ? -1 : own[yy * FW + xx];
    if (i > 0) {
      const r = at(x + 1, y), b = at(x, y + 1);
      if (r === -1 || b === -1) k = Math.min(k, 1);                 // the dark rim, lower right
      else if ((r >= 0 && r < i) || (b >= 0 && b < i)) k = Math.max(1, k - 1);   // a seam over the spray behind
    }
    f(x, y, C[k]);
  }
}

// A tree's shadow laid flat on the ground, the canvas centred on the foot: the trunk's thin line and the crown's
// round shade thrown east and a little north, as the light that lights the blocks throws theirs.
export function drawTreeShadow(v, sub = 0) {
  const t = TREES_ISO[v], r = sizeOf(v, sub), cz = crownZ(t, r);
  const ox = cz * 0.6, oy = -cz * 0.24, rr = t.kind === 'pine' ? r * 0.75 : r * 0.9;
  const W = Math.ceil((ox + rr + 2) * 2), H = Math.ceil((Math.abs(oy) + rr * 1.4 + 2) * 2);
  const [c, g] = canvas(W, H);
  const X0 = W * RES / 2, Y0 = H * RES / 2;
  for (let y = 0; y < H * RES; y++) for (let x = 0; x < W * RES; x++) {
    const px = (x + 0.5 - X0) / RES, py = (y + 0.5 - Y0) / RES;
    const d = Math.hypot(px - ox, (py - oy) * (t.kind === 'pine' ? 0.8 : 1)) / rr;
    // the trunk's shade, from the foot to the crown's
    const k = Math.max(0, Math.min(1, (px * ox + py * oy) / (ox * ox + oy * oy))), td = Math.hypot(px - ox * k, py - oy * k);
    if (d < 1) { g.fillStyle = d < 0.85 ? 'rgba(20,30,15,0.34)' : 'rgba(20,30,15,0.2)'; g.fillRect(x, y, 1, 1); }
    else if (td < 0.9 && k < 0.7) { g.fillStyle = 'rgba(20,30,15,0.3)'; g.fillRect(x, y, 1, 1); }
  }
  return c;
}
