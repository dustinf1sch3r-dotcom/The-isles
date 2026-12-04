// The region map, drawn in code: the 'Land' look of proto/region, with villages, names and the three
// marked starts. Also the start screen built on it, where the player picks where and how to begin.
import { climateOf, climateLines } from './region/climate.js';
import { W, H, T } from './region/gen.js';
import { KIND_WORDS, GOOD_WORDS } from './region/sites.js';
import { LOOKS, LOOK_KEYS, drawHeadman, CW as HCW, CH as HCH } from './revamp/headman.js';
import { waysOf, wayBetween, wordsFor } from './region/ways.js';

const P0 = 3; // art pixels per tile in the drawn map
let P = P0;  // the art pixels a tile of the land being drawn now (landArt; finer for the living map near home)
let g = null;
const hex = s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ramp = (stops, t) => {
  t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const k = Math.min(stops.length - 2, Math.floor(t));
  return mix(stops[k], stops[k + 1], t - k);
};
const hash = (x, y, k = 0) => {
  let n = Math.imul(x * 374761393 + y * 668265263 + k * 2246822519, 1274126177) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1103515245) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const C = Object.fromEntries(Object.entries({
  g1: '#8e985a', g2: '#a3a866', g3: '#7f8a50', f1: '#3e5a34', f2: '#4a673c', f3: '#33492c',
  sea: '#3d6c9c', deep: '#315780', shal: '#4f7fa8', foam: '#c4cfc2', sand: '#b8a874', sand2: '#a99a68',
  moor: '#857a55', heather: '#7a6650', high: '#8e8b7c', high2: '#77746a', bog: '#a09560', pool: '#5d7f8c', poolDeep: '#4b6a7a', poolEdge: '#7d7a4e', glint: '#a9c4c8',
  sedge: '#a39862', sedge2: '#8f8a56', rush: '#c2b47a', rush2: '#5f5c3a',
  lake: '#46739f', river: '#4a79a8', up: '#9a9266', paper: '#e9ddc1', ink: '#3b2a18',
  rich: '#3a2a1a', poor: '#d6caa6', bogsoil: '#6b6b3a',
}).map(([k, v]) => [k, hex(v)]));
// ---- the land, painted ---------------------------------------------------------------------
// As the home map's ground: tile values are blended between tile centres, the point each art pixel reads is wandered by
// smooth noise (so shores, wood edges and bog never step tile by tile), and colours are laid in steps with an ordered
// dither. Every pattern is in tile units, so the whole map and the finer land round home are one picture at two grains.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const WATER_T = ['#5a8bb0', '#4f80a8', '#46769f', '#3f6c97', '#3a658f', '#355e87', '#315780'].map(hex);
const LEAF = ['#22361f', '#2c4527', '#36522f', '#405e36', '#4b6a3c', '#587745', '#66854d'].map(hex);
const ROCK_T = ['#5f5d55', '#706d63', '#827e72', '#949080', '#a7a291', '#b9b4a2'].map(hex);
const SNOW_T = ['#aeb4bc', '#c4c8cc', '#d8d9d6', '#e8e7e0'].map(hex);
const FOAM = hex('#b4cad9'), FOAM_D = hex('#8fb0c9'), BANK = hex('#7a6a48'), BANK_D = hex('#62553a'), WET = hex('#77845a');
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
// Smooth noise in tile units (cell: tiles a cell), from one table of lattice values; k shifts it so each use differs.
const NT = new Float32Array(65536);
for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) NT[j * 256 + i] = hash(i, j, 99);
function sm(u, v, cell, k) {
  const x = u / cell + k * 17.31, y = v / cell + k * 31.73, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy), i = x0 & 255, j = (y0 & 255) << 8, i1 = (x0 + 1) & 255, j1 = ((y0 + 1) & 255) << 8;
  const p = NT[j + i], q = NT[j + i1], r = NT[j1 + i], t = NT[j1 + i1];
  return p + (q - p) * a + (r - p) * b + (p - q - r + t) * a * b;
}
// What each tile is, as numbers to blend: water, depth, woods, bog, crag, snow, the hill shading (light from the west and
// a little from above, as the blocks are lit) and the ground's own colour. Cached on the region.
function fieldsOf(gg) {
  if (gg._fields) return gg._fields;
  const n = W * H, F = { wat: new Float32Array(n), sea: new Float32Array(n), dep: new Float32Array(n), wood: new Float32Array(n),
    bog: new Float32Array(n), rock: new Float32Array(n), snow: new Float32Array(n), shd: new Float32Array(n),
    r: new Float32Array(n), gr: new Float32Array(n), b: new Float32Array(n) };
  const hv = (x, y) => Math.max(0, gg.h[cl(y, 0, H - 1) * W + cl(x, 0, W - 1)]);
  for (let i = 0; i < n; i++) {
    const x = i % W, y = (i / W) | 0, t = gg.terrain[i], h = gg.h[i];
    const water = t === T.SEA || t === T.LAKE;
    F.wat[i] = water ? 1 : 0; F.sea[i] = t === T.SEA ? 1 : 0;
    F.dep[i] = t === T.SEA ? (gg.landD[i] === 255 ? 12 : Math.min(12, gg.landD[i])) : t === T.LAKE ? 1.6 : 0;
    F.wood[i] = water ? 0 : gg.forest[i] === 2 ? 1 : gg.forest[i] ? 0.66 : 0;
    F.bog[i] = t === T.BOG ? 1 : 0;
    F.rock[i] = !water && gg.slope[i] > 0.1 ? 1 : 0;
    F.snow[i] = t === T.HIGH || F.rock[i] ? cl((0.34 - gg.warm[i]) * 7 + (h - 0.45) * 2, 0, 1) : 0;
    const d = (hv(x + 1, y - 1) - hv(x - 1, y + 1)) + 0.6 * (hv(x + 1, y + 1) - hv(x - 1, y - 1));
    F.shd[i] = 1 + cl(d * 4, -0.3, 0.28);
    let c;
    if (t === T.SAND) c = C.sand;
    else if (t === T.BOG) c = mix(C.sedge, C.sedge2, 0.4);
    else if (t === T.MOOR) c = mix(mix(C.moor, C.g3, Math.max(0, 0.36 - h) * 2), C.heather, 0.3);
    else if (t === T.HIGH) c = mix(C.high, C.high2, 0.3);
    else {
      c = mix(C.g1, C.g2, 0.3 + (0.5 - gg.rain[i]) * 0.6);
      c = mix(c, C.g3, Math.max(0, gg.fert[i] - 0.6) * 0.9);
      c = mix(c, C.up, Math.max(0, Math.min(1, (h - 0.14) / 0.16)) * 0.6);
      c = mix(c, [146, 134, 78], 0.32);   // the home map's sward is a little warmer than the old map paint
    }
    c = mix(c, [140, 140, 130], Math.max(0, 0.45 - gg.warm[i]) * 0.5);
    F.r[i] = c[0]; F.gr[i] = c[1]; F.b[i] = c[2];
  }
  return (gg._fields = F);
}
// Where landArt draws a river tile's bend, in region tile units (its line runs from here to its parent's). The living map
// keeps village homes off the drawn rivers with it.
export function riverPt(k, W0 = W) { const x = k % W0, y = (k / W0) | 0; return [x + 0.5 + (hash(x, y, 31) - 0.5) * 0.7, y + 0.5 + (hash(x, y, 32) - 0.5) * 0.7]; }

// The drawn land of a region, P art pixels a tile, with its rivers. Cached on the region.
// part: { p, x0, y0, w, h, fade } draws only that box of tiles at p art pixels a tile (the living map's land, finer round
// home); fade: tiles over which its edge fades out, so a finer box lies on the coarser land without a seam.
export function landArt(gg, part = null) {
  const key = part ? `${part.p},${part.x0},${part.y0},${part.w},${part.h},${part.fade || 0}` : '';
  if (!part && gg._art) return gg._art;
  if (part && gg._arts && gg._arts.has(key)) return gg._arts.get(key);
  g = gg;
  const { p = P0, x0 = 0, y0 = 0, w = W, h = H, fade = 0 } = part || {};
  P = p;
  const F = fieldsOf(gg), { wat, sea, dep, wood, bog, rock, snow, shd } = F;
  const c = document.createElement('canvas'); c.width = w * P; c.height = h * P;
  const x2 = c.getContext('2d'), img = x2.createImageData(w * P, h * P), d = img.data;
  const fine = P >= 8, bankW = 1.5 / P, CS = 0.36;   // CS: a tree crown's cell, in tiles
  let i00 = 0, i10 = 0, i01 = 0, i11 = 0, a00 = 0, a10 = 0, a01 = 0, a11 = 0;
  const at = (u, v) => {   // set the blend weights for the point (u, v) in tile units
    const fx = cl(u - 0.5, 0, W - 1.001), fy = cl(v - 0.5, 0, H - 1.001), x = fx | 0, y = fy | 0, a = fx - x, b = fy - y;
    i00 = y * W + x; i10 = i00 + 1; i01 = i00 + W; i11 = i01 + 1;
    a00 = (1 - a) * (1 - b); a10 = a * (1 - b); a01 = (1 - a) * b; a11 = a * b;
  };
  const bl = A => A[i00] * a00 + A[i10] * a10 + A[i01] * a01 + A[i11] * a11;
  const wetAt = (u, v) => { at(u, v); return bl(wat); };
  const S = 7;   // colour step: each channel laid in steps of S, dithered
  for (let py = 0; py < h * P; py++) for (let px = 0; px < w * P; px++) {
    const gx = x0 * P + px, gy = y0 * P + py, u = (gx + 0.5) / P, v = (gy + 0.5) / P;
    const o = (py * w * P + px) * 4;
    const th = BAYER[(gy & 3) * 4 + (gx & 3)];
    const ti = (u | 0) + (v | 0) * W;
    if (gg.landD[ti] >= 4 && gg.landD[ti] !== 255 || (gg.landD[ti] === 255 && F.wat[ti])) {   // open sea, well off any shore: no need to wander
      const dd = Math.max(F.dep[ti], 12 - Math.min(u, v, W - u, H - v) * 2), k = cl(dd * 0.62 + (th - 0.5) * 1.1 + (sm(u, v, 0.8, 45) - 0.5) * 0.8 + 0.6, 0, WATER_T.length - 1) | 0;
      let col = WATER_T[k];
      if (fine && hash((gx / 5) | 0, gy, 60) > 0.997) col = mix(WATER_T[0], FOAM, 0.35);
      d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2];
      let al = 255;
      if (fade) { const e = Math.min(px / P, py / P, w - px / P, h - py / P); if (e < fade) al = Math.round(255 * cl(e / fade - (sm(u, v, 0.6, 61) - 0.5) * 0.6, 0, 1)); }
      d[o + 3] = al; continue;
    }
    const wu = u + (sm(u, v, 1.3, 41) - 0.5) * 0.9 + (sm(u, v, 0.35, 43) - 0.5) * 0.22;
    const wv = v + (sm(u, v, 1.3, 42) - 0.5) * 0.9 + (sm(u, v, 0.35, 44) - 0.5) * 0.22;
    const n2 = sm(u, v, 0.8, 45);
    at(wu, wv);
    const ww = bl(wat);
    let col;
    if (ww > 0.5) {
      const sw = bl(sea), dd = Math.max(bl(dep), 12 - Math.min(u, v, W - u, H - v) * 2);   // deep toward the map's edge, so it meets the open sea
      if (fine && (wetAt(wu - bankW, wv) < 0.5 || wetAt(wu, wv - bankW) < 0.5)) col = th < 0.6 ? BANK : BANK_D;   // the earth bank on the far shores
      else {
        const k = cl(dd * (sw > 0.5 ? 0.62 : 0.9) + (th - 0.5) * 1.1 + (n2 - 0.5) * 0.8 + (sw > 0.5 ? 0.6 : 0.4), 0, WATER_T.length - 1) | 0;
        col = WATER_T[k];
        if (sw > 0.5 && ww < 0.56) col = th < 0.55 ? FOAM : FOAM_D;            // a broken line of foam where it laps
        else if (sw > 0.5 && ww < 0.62 && th < 0.3) col = FOAM_D;
        else if (fine && dd > 2.5 && hash((gx / 5) | 0, gy, 60) > 0.997) col = mix(WATER_T[0], FOAM, 0.35);   // a wave catching the light
      }
    } else {
      const shade = bl(shd), bw = bl(bog) + (n2 - 0.5) * 0.35, rk = bl(rock) + (sm(u, v, 0.3, 46) - 0.5) * 0.7;
      const sn = bl(snow) + (sm(u, v, 0.4, 47) - 0.5) * 0.6, wd = bl(wood) + (sm(u, v, 0.55, 48) - 0.5) * 0.5;
      const base = [F.r[i00] * a00 + F.r[i10] * a10 + F.r[i01] * a01 + F.r[i11] * a11, F.gr[i00] * a00 + F.gr[i10] * a10 + F.gr[i01] * a01 + F.gr[i11] * a11, F.b[i00] * a00 + F.b[i10] * a10 + F.b[i01] * a01 + F.b[i11] * a11];
      if (sn > 0.5 && rk > 0.2) {                                              // snow on the cold heights, grey in the shade
        col = SNOW_T[cl((shade - 0.75) * 7 + th * 1.2, 0, SNOW_T.length - 1) | 0];
      } else if (rk > 0.55) {                                                  // bare crag: grey stone, cracked
        let k = (shade - 0.7) * 7 + (sm(u, v, fine ? 0.12 : 0.45, 49) - 0.5) * (fine ? 2.4 : 1.2) + th * (fine ? 1.2 : 0.6) + 0.4;
        if (fine && hash(gx, gy, 50) > 0.9 && hash(gx, gy - 1, 50) <= 0.9) k -= 2.2;
        col = ROCK_T[cl(k, 0, ROCK_T.length - 1) | 0];
      } else if (bw > 0.5) {                                                   // bog: sedge, rush tufts and rounded pools
        const q = sm(u, v, 0.5, 21) * 0.65 + sm(u, v, 0.17, 22) * 0.35;
        if (q > 0.68) col = fine && q > 0.72 && hash(gx, gy, 23) > 0.9 ? C.glint : mix(C.pool, C.poolDeep, Math.min(1, (q - 0.68) * 6));
        else if (q > 0.64) col = C.poolEdge;
        else if (fine && hash(gx, gy, 24) > 0.92 && hash(gx, gy - 1, 24) <= 0.92) col = C.rush;
        else if (fine && hash(gx, gy + 1, 24) > 0.92) col = C.rush2;
        else col = mix(C.sedge, C.sedge2, sm(u, v, 0.2, 25) * 0.8 + (n2 - 0.5) * 0.3);
        const s2 = 0.6 + shade * 0.4; col = [col[0] * s2, col[1] * s2, col[2] * s2];
      } else if (wd > 0.5) {                                                   // woods: crowns lit from the west, dark between
        const cx = u / CS, cy = v / CS, ix = Math.floor(cx), iy = Math.floor(cy);
        let best = 9, bx = 0, by = 0;
        for (let yy = iy - 1; yy <= iy + 1; yy++) for (let xx = ix - 1; xx <= ix + 1; xx++) {
          if (wd < 0.7 && hash(xx, yy, 54) > (wd - 0.5) * 5) continue;           // thin at the wood's edge
          const r = 0.5 + 0.28 * hash(xx, yy, 53), ox = xx + 0.15 + 0.7 * hash(xx, yy, 51) - cx, oy = yy + 0.15 + 0.7 * hash(xx, yy, 52) - cy;
          const q = Math.hypot(ox, oy) / r; if (q < best) { best = q; bx = -ox / r; by = -oy / r; }
        }
        if (best < 1) {
          const lit = -bx * 0.95 - by * 0.3;
          col = LEAF[cl(3.6 + lit * 2.1 - best * best * 2.2 + (th - 0.5) * 1.1 + (shade - 1) * 5, 0, LEAF.length - 1) | 0];
        } else if (wd > 0.62) col = LEAF[th < 0.5 ? 0 : 1];
        else { const s2 = shade * 0.8; col = [base[0] * s2, base[1] * s2, base[2] * s2]; }
      } else {                                                                 // open ground, shaded by the hills, in drifts
        const s2 = shade * (1 + (n2 - 0.5) * 0.14) * (wd > 0.3 ? 1 - (wd - 0.3) * 0.5 : 1);
        col = [base[0] * s2, base[1] * s2, base[2] * s2];
        if (fine) {                                                            // tufts: a dark blade, its tip lit
          if (hash(gx, gy, 70) > 0.93) col = [col[0] * 0.8, col[1] * 0.8, col[2] * 0.78];
          else if (hash(gx, gy + 1, 70) > 0.93 && hash(gx, gy, 71) > 0.45) col = [col[0] * 1.13, col[1] * 1.13, col[2] * 1.08];
          else if (hash(gx, gy, 72) > 0.996) col = hex(['#d8cfa6', '#c9b46a', '#a99ab0'][(hash(gx, gy, 73) * 3) | 0]);
        }
        if (ww > 0.44) col = th < 0.7 ? C.sand : C.sand2;                       // a lip of sand and shingle
        else if (ww > 0.38 && th < 0.5) col = WET;                             // damp ground behind it
      }
    }
    if (ww > 0.5) { d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; }   // water: its own steps already dithered
    else { d[o] = Math.floor(col[0] / S + th) * S; d[o + 1] = Math.floor(col[1] / S + th) * S; d[o + 2] = Math.floor(col[2] / S + th) * S; }
    let al = 255;
    if (fade) { const e = Math.min(px / P, py / P, w - px / P, h - py / P); if (e < fade) al = Math.round(255 * cl(e / fade - (sm(u, v, 0.6, 61) - 0.5) * 0.6, 0, 1)); }
    d[o + 3] = al;
  }
  x2.putImageData(img, 0, 0);
  x2.lineCap = 'round'; x2.lineJoin = 'round';
  if (fade) x2.globalCompositeOperation = 'source-atop';   // rivers fade with the box's edge
  x2.translate(-x0 * P, -y0 * P);
  const pt = k => { const x = k % W, y = (k / W) | 0;
    return [(x + 0.5 + (hash(x, y, 31) - 0.5) * 0.7) * P, (y + 0.5 + (hash(x, y, 32) - 0.5) * 0.7) * P]; };
  const runs = i => g.land[i] && !g.lake[i];
  const mid = k => { const a = pt(k), b = pt(g.parent[k]); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const source = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (g.river[i]) source[i] = 1;
  for (let i = 0; i < W * H; i++) if (g.river[i] && g.parent[i] >= 0) source[g.parent[i]] = 0;
  for (const [lo, hi, wdt] of [[0, 160, 1.2], [160, 300, 1.7], [300, 550, 2.3], [550, 1000, 2.9], [1000, 1e9, 3.6]]) {
    x2.strokeStyle = '#4a79a8'; x2.lineWidth = wdt * P / P0; x2.beginPath();
    for (let i = 0; i < W * H; i++) {
      if (!g.river[i] || g.flow[i] < lo || g.flow[i] >= hi) continue;
      const p = g.parent[i]; if (p < 0) continue;
      const m = mid(i);
      if (source[i]) { const a = pt(i); x2.moveTo(a[0], a[1]); x2.lineTo(m[0], m[1]); }
      x2.moveTo(m[0], m[1]);
      if (runs(p) && g.parent[p] >= 0) { const b = pt(p), e = mid(p); x2.quadraticCurveTo(b[0], b[1], e[0], e[1]); }
      else { const b = pt(p); x2.lineTo(b[0], b[1]); }
    }
    x2.stroke();
  }
  P = P0;
  if (part) (gg._arts = gg._arts || new Map()).set(key, c); else gg._art = c;
  return c;
}

export const START_WORDS = { farm: 'Farm start', fish: 'Fishing start', band: 'Band start' };

function label(ctx, text, x, y, size, opts = {}) {
  ctx.font = `${opts.italic ? 'italic ' : ''}${opts.bold ? 'bold ' : ''}${size}px Georgia, serif`;
  ctx.textAlign = opts.align || 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(233,221,193,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = opts.color || '#3b2a18'; ctx.fillText(text, x, y);
}
function drawVillage(ctx, x, y, s, seed, n) {
  const u = Math.max(2.5, s * 1.1);
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + seed, r = k ? u * 1.3 : 0;
    const hx = Math.round(x + Math.cos(a) * r), hy = Math.round(y + Math.sin(a) * r * 0.7);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(hx - u + 1, hy - u * 0.2 + 1, u * 2, u * 1.2);
    ctx.fillStyle = '#d9cfb3'; ctx.fillRect(hx - u, hy - u * 0.2, u * 2, u * 1.2);
    ctx.fillStyle = k % 2 ? '#8a5a3a' : '#a47a42';
    ctx.beginPath(); ctx.moveTo(hx - u - 1, hy); ctx.lineTo(hx, hy - u * 1.1); ctx.lineTo(hx + u + 1, hy); ctx.closePath(); ctx.fill();
  }
}
function drawBanner(ctx, x, y, s) {
  const r = Math.max(9, s * 3.2);
  ctx.lineWidth = 2; ctx.strokeStyle = '#7a1f1a'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  const px = x, py = y - r;
  ctx.strokeStyle = '#3b2a18'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 14); ctx.stroke();
  ctx.fillStyle = '#9a2a22'; ctx.beginPath(); ctx.moveTo(px, py - 14); ctx.lineTo(px + 10, py - 11); ctx.lineTo(px, py - 8); ctx.closePath(); ctx.fill();
  return r;
}

// Draw the region g on ctx at view {s, ox, oy} (screen pixels a tile, offset): land, rivers, the starts'
// first-neighbour lines, villages with names, the start banners, and a ring on the hovered and picked sites.
export function drawRegion(ctx, gg, view, opts = {}) {
  g = gg;
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  ctx.fillStyle = '#325880'; ctx.fillRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = view.s < P;
  ctx.drawImage(landArt(g), view.ox, view.oy, W * view.s, H * view.s);
  const sx = x => view.ox + (x + 0.5) * view.s, sy = y => view.oy + (y + 0.5) * view.s;
  const S = g.sites, startOf = k => g.starts.find(st => st.site === k);
  // The old tracks and sea lanes between villages: faint for all, bold for the marked starts' first neighbours
  // and for every way out of the picked or hovered village; stepping stones at fords, a notch at passes.
  const fog = !!opts.fog;   // the start screen: only the lay of the land and unnamed places
  const lit = new Set(), focus = opts.picked >= 0 ? opts.picked : opts.hover;
  for (const st of g.starts) if (st.neighbour >= 0) lit.add(Math.min(st.site, st.neighbour) + ',' + Math.max(st.site, st.neighbour));
  const ways = fog ? [] : waysOf(g).list, strong = w => lit.has(Math.min(w.a, w.b) + ',' + Math.max(w.a, w.b)) || w.a === focus || w.b === focus;
  for (const pass of [0, 1]) for (const w of ways) {
    const bold = strong(w); if (bold !== !!pass) continue;
    ctx.setLineDash(w.by === 'sea' ? [5, 4] : bold ? [] : [3, 3]);
    ctx.lineWidth = bold ? 2 : 1.2; ctx.strokeStyle = bold ? 'rgba(59,42,24,0.75)' : w.by === 'sea' ? 'rgba(235,228,205,0.35)' : 'rgba(59,42,24,0.35)';
    ctx.beginPath(); w.pts.forEach(([x, y], i) => i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))); ctx.stroke();
  }
  ctx.setLineDash([]);
  const r0 = Math.max(1.5, view.s * 0.5);
  for (const w of ways) {
    for (const f of w.fords) for (const d of [-1, 1]) {   // two stones across the stream
      ctx.fillStyle = '#d9d0b8'; ctx.beginPath(); ctx.arc(sx(f.x) + d * r0, sy(f.y), r0, 0, Math.PI * 2); ctx.fill();
    }
    if (w.pass) {   // a notch: two dark strokes meeting low between the heights
      const x = sx(w.pass.x), y = sy(w.pass.y), u = Math.max(3, view.s * 1.4);
      ctx.lineWidth = 2; ctx.strokeStyle = '#3b2a18';
      ctx.beginPath(); ctx.moveTo(x - u, y - u * 0.8); ctx.lineTo(x, y + u * 0.2); ctx.lineTo(x + u, y - u * 0.8); ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  const ring = (k, col, w) => { const r = Math.max(11, view.s * 3.6);
    ctx.lineWidth = w; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(sx(S[k].x), sy(S[k].y), r, 0, Math.PI * 2); ctx.stroke(); };
  if (opts.hover >= 0 && opts.hover !== opts.picked) { ring(opts.hover, 'rgba(255,246,224,0.95)', 3); }
  if (opts.picked >= 0) { ring(opts.picked, '#fff6e0', 5); ring(opts.picked, '#3b2a18', 2); }
  const taken = [], hit = a => taken.some(b => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0);
  const width = (t, size, bold) => { ctx.font = `${bold ? 'bold ' : ''}${size}px Georgia, serif`; return ctx.measureText(t).width; };
  for (const st of S) { const x = sx(st.x), y = sy(st.y), u = Math.max(2.5, view.s * 1.1) * 2.2;
    taken.push({ x0: x - u, x1: x + u, y0: y - u, y1: y + u * 0.7 }); }
  if (fog) {   // a quiet ink mark for each place, a banner and start word on the three marked
    for (const [k, st] of S.entries()) {
      const x = sx(st.x), y = sy(st.y), start = startOf(k), u = Math.max(2.5, view.s * 0.9);
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(233,221,193,0.8)';
      ctx.beginPath(); ctx.arc(x, y, u + 1, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#3b2a18'; ctx.beginPath(); ctx.arc(x, y, u * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = '#3b2a18'; ctx.beginPath(); ctx.arc(x, y, u, 0, Math.PI * 2); ctx.stroke();
      if (start) {
        const r = drawBanner(ctx, x, y, view.s);
        label(ctx, START_WORDS[start.start], x + r + 4, y + 2, 13, { bold: true, color: '#7a1f1a', align: 'left' });
      }
    }
    return;
  }
  for (const [k, st] of S.entries()) {
    const x = sx(st.x), y = sy(st.y), start = startOf(k), lit = k === opts.hover || k === opts.picked;
    drawVillage(ctx, x, y, view.s, k + 1, 2 + Math.round(st.folk / 20));
    const size = start || lit ? 14 : 12, w = width(st.name, size, !!start || lit);
    const gap = view.s * 2.6 + 8, hh = 16;
    const spots = [[x + gap, y - 8, 'left'], [x - gap, y - 8, 'right'], [x, y + gap * 0.6 + 2, 'center'], [x, y - gap * 0.6 - hh - 14, 'center']];
    const box = ([lx, ty, al]) => { const x0 = al === 'left' ? lx : al === 'right' ? lx - w : lx - w / 2; return { x0, x1: x0 + w, y0: ty, y1: ty + hh }; };
    const spot = spots.find(sp => !hit(box(sp))) || spots[0];
    taken.push(box(spot));
    label(ctx, st.name, spot[0], spot[1] + 8, size, { align: spot[2], bold: !!start || lit });
    if (start) {
      const r = drawBanner(ctx, x, y, view.s), left = spot[2] !== 'right';
      label(ctx, START_WORDS[start.start], left ? x - r - 4 : x + r + 4, y + 2, 12, { bold: true, color: '#7a1f1a', align: left ? 'right' : 'left' });
    }
  }
}

// ---- the start screen ------------------------------------------------------------------
const WAYS = [
  ['farm', 'Farming village', 'Seventy souls, fields of grain, a mill and a herd.'],
  ['fish', 'Fishing hamlet', 'Fifty souls in huts by the shore, living by their boats.'],
  ['band', 'Wandering band', 'Thirty-five souls who follow the game, and no roof but hides.'],
];
const SEEN = new Set(['grain', 'fish', 'wood', 'wool', 'hides']);
const FITS = { farm: 'farm', fish: 'fish', hill: 'band', wood: 'band' };
const CSS = `
.rstart { display: none; position: fixed; inset: 0; z-index: 7; background: #325880; color: #3b2a18; font-family: Georgia, serif; }
.rstart .rmap { position: absolute; left: 0; top: 0; bottom: 0; right: 360px; overflow: hidden; }
.rstart canvas { display: block; cursor: grab; }
.rstart canvas.over { cursor: pointer; }
.rstart canvas.drag { cursor: grabbing; }
.rstart .rside { position: absolute; right: 0; top: 0; bottom: 0; width: 360px; box-sizing: border-box; overflow-y: auto;
  background: #efe5cc; border-left: 1px solid #a8956a; padding: 18px 20px; font-size: 15px; line-height: 1.4; }
.rstart h2 { margin: 0; font-size: 26px; font-weight: normal; letter-spacing: .04em; }
.rstart h3 { margin: 0 0 2px; font-size: 21px; font-weight: normal; }
.rstart .sub { margin: 4px 0 12px; font-style: italic; color: #5d4630; }
.rstart p { margin: 6px 0; }
.rstart .note { color: #5d4630; font-size: 14px; }
.rstart button { font-family: Georgia, serif; color: #3b2a18; background: #f6eedb; border: 1px solid #a8956a; border-radius: 3px; cursor: pointer; }
.rstart button:hover:not(:disabled) { background: #e2d3b0; }
.rstart .choice { display: flex; flex-direction: column; gap: 3px; width: 100%; text-align: left; margin-top: 9px; padding: 10px 12px; font-size: 15px; }
.rstart .choice strong { font-size: 17px; }
.rstart .choice span { color: #5d4630; font-size: 14px; }
.rstart .choice em { color: #7a1f1a; font-size: 13px; }
.rstart .choice.fit { border: 2px solid #7a1f1a; padding: 9px 11px; }
.rstart .choice:disabled { cursor: default; opacity: .55; }
.rstart .mark { display: block; width: 100%; text-align: left; margin-top: 6px; padding: 7px 10px; font-size: 15px; }
.rstart .mark b { color: #7a1f1a; }
.rstart .small { margin-top: 18px; padding: 4px 10px; font-size: 14px; }
.rstart .row { display: flex; gap: 8px; flex-wrap: wrap; }
.rstart .wait { position: absolute; inset: 0; display: none; align-items: center; justify-content: center; background: rgba(40,28,15,.45);
  color: #efe5cc; font-size: 24px; font-style: italic; z-index: 2; }
`;

// opts: { seed, site (the loaded site or null), region: () => g, homeLand(g, k), begin(start), clearSave() }
export function makeStartMap(opts) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const el = document.createElement('div'); el.className = 'rstart';
  const mapEl = document.createElement('div'); mapEl.className = 'rmap';
  const cv = document.createElement('canvas'); mapEl.append(cv);
  const side = document.createElement('div'); side.className = 'rside';
  const wait = document.createElement('div'); wait.className = 'wait'; wait.textContent = 'The land is being drawn...';
  el.append(mapEl, side, wait); document.body.append(el);
  const ctx = cv.getContext('2d');
  let g = null, view = null, hover = -1, picked = -1, shown = false, drag = null;
  const docks = new Map();
  const homeOf = k => { if (!docks.has(k)) docks.set(k, opts.homeLand(g, k)); return docks.get(k); };
  const hasDock = k => !!homeOf(k).dock;
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function fit() {
    const r = mapEl.getBoundingClientRect();
    cv.width = Math.max(100, Math.round(r.width)); cv.height = Math.max(100, Math.round(r.height));
    // fit the land, not the open sea round it
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    for (const s of g.sites) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y); }
    for (let i = 0; i < W * H; i += 3) if (g.land[i]) { const x = i % W, y = (i / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    x0 -= 6; y0 -= 6; x1 += 6; y1 += 6;
    const s = Math.min(cv.width / (x1 - x0), cv.height / (y1 - y0));
    view = { s, ox: (cv.width - (x1 - x0) * s) / 2 - x0 * s, oy: (cv.height - (y1 - y0) * s) / 2 - y0 * s };
  }
  const draw = () => { if (shown && g) drawRegion(ctx, g, view, { hover, picked, fog: true }); };
  function siteAt(mx, my) {
    let best = -1, bd = Math.max(14, view.s * 3.6) ** 2;
    g.sites.forEach((s, k) => { const dx = view.ox + (s.x + 0.5) * view.s - mx, dy = view.oy + (s.y + 0.5) * view.s - my, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = k; } });
    return best;
  }

  function choose(k, start) {
    if (k === opts.site) { hide(); opts.begin(start); return; }
    opts.clearSave();
    wait.style.display = 'flex';
    setTimeout(() => { location.search = `?seed=${opts.seed}&site=${k}&start=${start}`; }, 30);
  }
  function panel() {
    side.textContent = '';
    if (picked < 0) {
      side.append(h('h2', '', 'The Isles'), h('p', 'sub', 'Where will your folk begin?'));
      side.append(h('p', '', 'Two isles, and many places where folk might make a home. The land is known only by its lay; other folk live out there unseen. Three places are marked, each with a near neighbour. Choose a place to look at it.'));
      for (const st of g.starts) {
        const b = h('button', 'mark'); b.dataset.site = st.site;
        b.append(h('b', '', START_WORDS[st.start]));
        b.addEventListener('click', () => pick(st.site));
        side.append(b);
      }
    } else {
      const s = g.sites[picked], st = g.starts.find(q => q.site === picked);
      const list = a => a.map(k => GOOD_WORDS[k]).join(', ') || 'nothing much';
      const LAND = { farm: 'Good farmland', hill: 'Hill country', wood: 'Woodland', fish: 'A fishing shore' };
      const wet = hasDock(picked) || s.sea, by = s.kind === 'fish' ? '' : wet ? ' by the shore' : s.coast ? ' by the water' : '';
      side.append(h('h3', '', LAND[s.kind] + by));
      side.append(h('p', 'sub', st ? START_WORDS[st.start] : `Land for ${KIND_WORDS[s.kind]}`));
      if (st) side.append(h('p', '', `Land for ${KIND_WORDS[s.kind]}.`));
      side.append(h('p', '', `Such land keeps about ${s.folk} folk.`));
      { const c = climateOf(g, picked); side.append(h('p', '', `Weather: ${c.name.toLowerCase()}. ${climateLines(c).join(' ')}`)); }
      // a marked start is sure of wood, stone and clay (and copper when its neighbour has none): not short of them
      const added = st ? homeOf(picked).added : [];
      const seen = a => a.filter(k => SEEN.has(k));   // only what the eye sees of the land, no buried ore
      { const sh = seen(s.short).filter(k => !added.some(a => a.startsWith(k)));
        side.append(h('p', '', `Plenty: ${list(seen(s.plenty))}.`));
        if (sh.length) side.append(h('p', '', `Short: ${list(sh)}.`)); }
      if (st && st.neighbour >= 0) { const w = wayBetween(g, picked, st.neighbour); side.append(h('p', '', `A near neighbour, ${w ? wordsFor(w) : st.way === 'road' ? 'by road' : 'by sea'}.`)); }
      side.append(h('p', 'note', st ? `Wood, stone and clay${added.includes('copper') ? ', and a little copper,' : ''} are sure to be found here.`
        : 'What this land lacks, its folk must do without until trade comes.'));
      if (opts.revamp) headmanPick();
      const fit = FITS[s.kind], dock = hasDock(picked);
      for (const [key, title, line] of WAYS) {
        const b = h('button', 'choice' + (key === fit ? ' fit' : '')); b.dataset.start = key;
        b.append(h('strong', '', title), h('span', '', line));
        if (key === 'fish' && !dock) { b.disabled = true; b.append(h('em', '', 'No shore for boats here.')); }
        else if (key === fit) b.append(h('em', '', 'Best suits this land.'));
        b.addEventListener('click', () => choose(picked, key));
        side.append(b);
      }
      const back = h('button', 'small', 'Look elsewhere'); back.addEventListener('click', () => pick(-1));
      side.append(back);
    }
    const row = h('div', 'row');
    const other = h('button', 'small another', 'Another land');
    other.title = 'Look at other isles';
    other.addEventListener('click', () => { wait.style.display = 'flex'; setTimeout(() => { location.search = `?seed=${opts.seed + 1}`; }, 30); });
    row.append(other); side.append(row);
  }
  // the headman's look (Dustin 2026-12-04): three to choose from, remembered for the new game
  function headmanPick() {
    let cur = 'a'; try { cur = localStorage.getItem('isles2.look') || 'a'; } catch (e) { /* storage off */ }
    side.append(h('h3', '', 'Your headman'));
    const row = h('div', 'looks'); row.style.cssText = 'display:flex;gap:6px';
    for (const k of LOOK_KEYS) {
      const b = h('button', 'choice look' + (k === cur ? ' fit' : '')); b.dataset.look = k; b.title = LOOKS[k].line;
      b.style.cssText = 'flex:1;display:flex;flex-direction:column;align-items:center;padding:0 2px';
      const c = document.createElement('canvas'); c.width = HCW; c.height = HCH * 0.7; c.style.cssText = 'width:64px;height:53px;image-rendering:pixelated';
      c.getContext('2d').drawImage(drawHeadman(k), 0, -HCH * 0.15);
      b.append(c, h('span', '', LOOKS[k].name));
      b.addEventListener('click', () => { try { localStorage.setItem('isles2.look', k); } catch (e) { /* storage off */ } panel(); });
      row.append(b);
    }
    side.append(row);
  }
  function pick(k) { picked = k; panel(); draw(); }

  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const k = e.deltaY < 0 ? 1.2 : 1 / 1.2, ns = Math.max(1, Math.min(16, view.s * k)), r = ns / view.s;
    view.ox = e.offsetX - (e.offsetX - view.ox) * r; view.oy = e.offsetY - (e.offsetY - view.oy) * r; view.s = ns;
    draw();
  }, { passive: false });
  cv.addEventListener('mousedown', e => { if (e.button === 0) drag = { x: e.clientX, y: e.clientY, ox: view.ox, oy: view.oy, moved: false }; });
  addEventListener('mouseup', e => {
    if (!drag) return;
    const d = drag; drag = null; cv.classList.remove('drag');
    if (!d.moved && e.target === cv) { const k = siteAt(e.offsetX, e.offsetY); if (k >= 0) pick(k); }
  });
  cv.addEventListener('mousemove', e => {
    if (drag) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) { drag.moved = true; cv.classList.add('drag'); }
      if (drag.moved) { view.ox = drag.ox + e.clientX - drag.x; view.oy = drag.oy + e.clientY - drag.y; }
    }
    const k = drag && drag.moved ? -1 : siteAt(e.offsetX, e.offsetY);
    cv.classList.toggle('over', k >= 0);
    if (k !== hover || drag) { hover = k; draw(); }
  });
  cv.addEventListener('mouseleave', () => { if (hover >= 0) { hover = -1; draw(); } });
  addEventListener('resize', () => { if (shown) { fit(); draw(); } });

  function show() {
    if (shown) return;
    g = opts.region(); shown = true; el.style.display = 'block';
    fit(); panel(); draw();
  }
  function hide() { shown = false; el.style.display = 'none'; wait.style.display = 'none'; }
  return { set: on => on ? show() : hide(), shown: () => shown, pick: k => { show(); pick(k); }, picked: () => picked };
}
