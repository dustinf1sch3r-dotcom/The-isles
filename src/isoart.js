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
  { r: 7.0, kind: 'oak', c: ['#1c2e17', '#2c4621', '#3c5a29', '#517233', '#6a8a3e', '#86a24c'] },
  { r: 5.8, kind: 'oak', c: ['#1d2d18', '#2e4524', '#3f5a2d', '#546f37', '#6d8743', '#879f52'] },
  { r: 6.4, kind: 'pine', c: ['#142519', '#1f3624', '#2a4630', '#38583b', '#4a6b47', '#5d7d55'] },
  { r: 4.8, kind: 'birch', c: ['#2a3f20', '#435f2f', '#57773a', '#6f9046', '#8aa955', '#a6bf66'] },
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
        const half = R * (0.25 + 0.75 * (k + 1) / 4) * Math.pow(u, 0.85) * (1 + 0.08 * Math.sin(dx * 1.7 + ph + k)) + 0.5;
        if (Math.abs(dx) > half) continue;
        d = Math.abs(dx) / half > 0.9 ? 1 : 0;
        l = -dx / half * 0.8 + (1 - u) * 0.35 + (hash(x, y, 9 + sub) - 0.5) * 0.35 - (u > 0.86 ? 0.45 : 0);
      }
      if (l === null) continue;
      // needles: short strokes along each tier, a step lighter on their upper edge
      const nd = ((x + (y >> 1)) % 3 === 0) ? 0.18 : ((y & 1) ? -0.12 : 0);
      const L2 = l + nd;
      f(x, y, d ? C[0] : L2 > 0.9 ? C[5] : L2 > 0.55 ? C[4] : L2 > 0.2 ? C[3] : L2 > -0.15 ? C[2] : C[1]);
    }
  } else clumps(f, FW, FH, cx, ccy, R, RY, C, makeRng(v * 31 + sub * 7 + 3), birch);
  c.footY = 0.5; // world px from the canvas bottom to the foot
  return c;
}

// A leafy crown drawn as clumps of leaves, the way the houses are drawn: each clump a clean round shape with a
// lit band on its upper left, a mid tone and a shaded band on its lower right, and a dark seam where it overlaps
// the clump behind; the whole crown darker on its lower right. Clumps go back to front.
const LIGHT = (() => { const l = [-0.62, -0.62, 0.48], n = Math.hypot(...l); return l.map(q => q / n); })();
function clumps(f, FW, FH, cx, ccy, R, RY, C, rng, birch) {
  const list = [];
  // a ring of clumps round the middle, a few on top and in front, each sitting on the crown's ball
  const ring = birch ? 4 : 5, a0 = rng.range(0, 6.28);
  for (let k = 0; k < ring; k++) { const a = a0 + k * 6.28 / ring + rng.range(-0.25, 0.25); list.push([Math.cos(a) * 0.62, Math.sin(a) * 0.62 * 0.55, Math.sin(a) * 0.5]); }
  for (let k = 0; k < 2; k++) list.push([(k ? 0.3 : -0.3) + rng.range(-0.1, 0.1), -0.42 + rng.range(-0.08, 0.08), 0.3]);
  list.push([rng.range(-0.15, 0.15), 0.05, 0.75]);   // the front clump
  if (!birch) list.push([rng.range(-0.2, 0.2), -0.62, 0.1]);   // the crown's top
  list.sort((p, q) => p[2] - q[2]);                  // back to front
  const rr = birch ? 0.5 : 0.56;
  const own = new Int16Array(FW * FH).fill(-1), tone = new Uint8Array(FW * FH);
  list.forEach((p, i) => {
    const px = cx + p[0] * R, py = ccy + p[1] * RY, cr = R * rr * rng.range(0.88, 1.12), cry = cr * (RY / R);
    // how much of the light this clump's place on the ball takes
    const g = p[0] * LIGHT[0] + p[1] * LIGHT[1] + p[2] * LIGHT[2];
    for (let y = Math.floor(py - cry - 1); y <= py + cry + 1; y++) for (let x = Math.floor(px - cr - 1); x <= px + cr + 1; x++) {
      if (x < 0 || y < 0 || x >= FW || y >= FH) continue;
      const ex = (x + 0.5 - px) / cr, ey = (y + 0.5 - py) / cry, ang = Math.atan2(ey, ex);
      const d = Math.hypot(ex, ey) / (1 + 0.1 * Math.sin(ang * 6 + i * 2.1));   // a leafy edge
      if (d > 1) continue;
      // the clump's tone by its place on the ball, a step lighter on its lit cap, a step darker on its shaded rim
      let k = g > 0.3 ? 3 : g > -0.2 ? 2 : 1;
      const lit = -(ex + ey) * 0.7;
      if (lit > 0.22 && d < 0.92) k++;
      if (lit > 0.55 && d < 0.8 && g > 0.3) k++;
      if (d > 0.72 && ex + ey > 0.25) k--;
      const h = hash(x, y, i + 17);
      if (h < 0.06) k++; else if (h > 0.95) k--;
      k = Math.max(1, Math.min(4, k));
      own[y * FW + x] = i; tone[y * FW + x] = k;
    }
  });
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = own[y * FW + x]; if (i < 0) continue;
    let k = tone[y * FW + x];
    // the rim: dark where the crown ends below and right, and a seam where this clump lies over one behind it
    const at = (xx, yy) => xx < 0 || yy < 0 || xx >= FW || yy >= FH ? -1 : own[yy * FW + xx];
    const n = [at(x + 1, y), at(x, y + 1), at(x - 1, y), at(x, y - 1)];
    if (n.includes(-1)) k = n[0] === -1 || n[1] === -1 ? 0 : Math.min(k, 1);
    else if (n[1] >= 0 && n[1] < i || n[0] >= 0 && n[0] < i) { /* lies over the one behind: keep */ }
    else if (n[3] > i || n[2] > i) k = Math.max(0, Math.min(k, 1));   // the shade under a clump in front
    else {
      // leaves: little sprays a world px or so across, set like scales, each lit on its upper left and dark
      // on its lower right, some sunk in shade between
      const LS = RES + 1, row = Math.floor(y / LS), lx = (x + (row & 1) * (LS >> 1)) % LS, ly = y % LS, cell = hash(Math.floor((x + (row & 1) * (LS >> 1)) / LS), row, 23);
      if (cell < 0.22) k--;
      else if (lx + ly <= 1) k++;
      else if (lx + ly >= 2 * LS - 3) k--;
      k = Math.max(1, Math.min(5, k));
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
