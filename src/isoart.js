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
  { r: 7.0, kind: 'oak', c: ['#2c4326', '#456538', '#587a43', '#748f50', '#8ea35e'] },
  { r: 5.8, kind: 'oak', c: ['#2c4126', '#43633a', '#557743', '#6c8a4c', '#859d58'] },
  { r: 6.4, kind: 'pine', c: ['#1f3322', '#2c4630', '#385739', '#4a6b45', '#5d7d50'] },
  { r: 4.8, kind: 'birch', c: ['#3a4f2c', '#5a7845', '#6e8d50', '#88a35e', '#a3b66d'] },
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
  const tw = birch ? 1 : 2, ttop = foot - Math.round(cz * RES);
  for (let y = ttop; y <= foot; y++) for (let x = -tw; x < tw; x++) {
    const P = birch ? BIRCH : BARK;
    let col = x === -tw ? P[2] : x === tw - 1 ? P[0] : P[1];
    if (birch && hash(x, y >> 1, 5) < 0.2) col = hex('#3a3a30');
    f(cx + x, y, col);
  }
  const R = r * RES, RY = ry * RES, ccy = foot - cz * RES;
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - ccy;
    let l, d;
    if (pine) {
      // four tiers from the top, each a cone whose skirt hangs over the top of the one below
      l = null;
      for (let k = 0; k < 4 && l === null; k++) {
        const bot = -RY + (k + 1) * RY / 2, hgt = RY / 2 * 1.55, u = (dy - (bot - hgt)) / hgt;   // 0 at its tip, 1 at its skirt
        if (u < 0 || u > 1) continue;
        const half = R * (0.25 + 0.75 * (k + 1) / 4) * Math.pow(u, 0.85) * (1 + 0.08 * Math.sin(dx * 1.7 + ph + k)) + 0.5;
        if (Math.abs(dx) > half) continue;
        d = Math.abs(dx) / half > 0.9 || u > 0.95 ? 1 : 0;
        l = -dx / half * 0.8 + (1 - u) * 0.35 + (hash(x, y, 9 + sub) - 0.5) * 0.35 - (u > 0.82 ? 0.3 : 0);
      }
      if (l === null) continue;
    } else {
      const a = Math.atan2(dy, dx), lump = 1 + 0.12 * Math.sin(a * 5 + ph) + 0.06 * Math.sin(a * 9 + ph * 2);
      d = Math.hypot(dx / R, dy / RY) / lump;
      if (d > 1) continue;
      const nz = Math.sqrt(1 - d * d), sx = dx / R, sy = dy / RY;
      l = -sx * 0.75 - sy * 0.6 + nz * 0.6 + (hash(x >> 1, y, 9 + v * 3 + sub) - 0.5) * 0.4;
    }
    const col = d > 0.93 ? C[0] : l > 0.75 ? C[4] : l > 0.35 ? C[3] : l > -0.05 ? C[2] : C[1];
    f(x, y, col);
  }
  c.footY = 0.5; // world px from the canvas bottom to the foot
  return c;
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
