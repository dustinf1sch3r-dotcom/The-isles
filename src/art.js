// All pixel art, drawn in code onto small canvases. Original art for The Isles.
import * as THREE from 'three';
import { TILE, N, SIZE, WATER, FOREST, HOUSE_SIZES, ART_AS } from './world.js';
import { makeRng } from './rand.js';
import { pivotOf } from './tracks.js';

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;

// Art is drawn at RES canvas pixels per world pixel (a 16 px tile is 32 px of art). Drawing code works in
// world pixels: the context is scaled, so put(x, y) fills a RES x RES block and put(x + 0.5, y, c, 0.5)
// one fine pixel. c.w and c.h give the size in world pixels, which is what meshes are sized by.
export const RES = 4;
const K2 = RES / 2;   // fine px now to one as drawn at 32 px a tile
function canvas(w, h, res = RES) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * res); c.height = Math.round(h * res); c.w = w; c.h = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.setTransform(res, 0, 0, res, 0, 0);
  return [c, g];
}
// size in world pixels of a canvas from canvas() (or a plain canvas, taken at 1:1)
export const sizeOf = c => [c.w ?? c.width, c.h ?? c.height];

export function toTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  // drawn at 64 px a tile: further out than one art px a screen px, a box-filtered level is sampled (still nearest),
  // so the ground does not sparkle
  t.minFilter = THREE.NearestMipmapNearestFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Pixel painter: put(x, y, color) with integer coords.
function painter(g) { return (x, y, c, s = 1) => { g.fillStyle = typeof c === 'string' ? c : css(c); g.fillRect(x, y, s, s); }; }

const GRASS = ['#8e985a', '#959e5e', '#9ca363', '#a3a866'].map(hex);
const FOREST_G = ['#3e5a34', '#425f37', '#46633a', '#4a673c'].map(hex);
const WATER_C = hex('#3d6c9c'), WATER_LIGHT = hex('#5584b2'), WATER_DARK = hex('#34608d'), SHORE = hex('#7d8650');
const ROAD = hex('#c9b98a'), ROAD_D = hex('#b8a678'), ROAD_L = hex('#d6c89c'), PEBBLE = hex('#e0d6bb'), PLAZA_D = hex('#c8b98e'), TRACK = hex('#a8915f'), TRACK_EDGE = hex('#7a6a42'), PLAZA = hex('#d3c49a');

// --- Terrain, painted pixel by pixel ---
// The tile grid stays in the data, but the picture does not show it: tile values are blended between tile
// centres, roughened with small noise, then laid down in a few tones with an ordered dither, so grass,
// forest floor and water meet in soft, wandering pixel edges. Water darkens with depth; a wet margin,
// a strip of foam and a lip of sand mark the shore; forest edges cast a little shade onto the grass.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const GRASS_T = ['#838d51', '#8a9456', '#909a5b', '#97a05f', '#9ea563', '#a5aa68', '#acb06e'].map(hex);
// iso grass at 64 px a tile: a deeper, richer sward (dark to light), the tufts stamped over it shade these
const GRASS_I = ['#36461b', '#3b4c1e', '#405221', '#455824', '#4b5e27', '#51642a', '#576a2d'].map(hex);
// iso water at 64 px: a richer sea, teal near the shore to a deep blue out at sea
const WATER_I = ['#3b8796', '#337b8f', '#2c6f88', '#28637f', '#245876', '#214e6c', '#1e4562'].map(hex);
const FOREST_T = ['#34502e', '#3a5631', '#405c35', '#466239', '#4d683d'].map(hex);
const WATER_T = ['#5a8bb0', '#4f80a8', '#46769f', '#3f6c97', '#3a658f', '#355e87', '#315780'].map(hex);
const FORD_SHALLOW = hex('#6f98ad'), FORD_SHALLOW_L = hex('#83a8b4'), FORD_GRAVEL = hex('#9c9886'), FORD_STONE_L = hex('#bdb5a0'), FORD_STONE_D = hex('#6e6a5c'), FORD_RIPPLE = hex('#dce8ec'), FORD_MUD = hex('#8a7550'), FORD_MUD_D = hex('#6f5d3e');
const SAND = hex('#b8a874'), SAND_D = hex('#9c9462'), WET = hex('#77845a'), FOAM = hex('#b4cad9'), FOAM_D = hex('#8fb0c9');
// Iso (the painterly look): golden beaches with a wet band, teal shallows and foam where the sea laps
const BEACH = ['#dcc28a', '#d2b47a', '#c6a66c', '#b8975f'].map(hex), BEACH_WET = hex('#a68a5a'), BEACH_WET_D = hex('#8f774d');
const SHALLOW = ['#7fb4b0', '#6aa3a6', '#5a939f'].map(hex), SURF = hex('#e6eee6'), SURF_D = hex('#b9d2d2');
function hashI(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// A ground painted as a piece of a larger land (revamp.js's region chunks, a satellite's village): world.n tiles a side
// (else the home map's N), world.org its corner in the home map's world px and world.nseed the home map's seed, so
// the noise, dither and tufts run on unbroken across the pieces and the home map.
const N96 = N;
const noiseSeed = world => (world.nseed ?? world.seed) * 31 + 5;
function smallNoise(seed) {
  const r = makeRng(seed), T = new Float32Array(256 * 256);
  for (let i = 0; i < T.length; i++) T[i] = r();
  const at = (i, j) => T[(j & 255) * 256 + (i & 255)];
  const nz = (x, y, cell) => {
    const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = at(i, j), b = at(i + 1, j), cc = at(i, j + 1), d = at(i + 1, j + 1);
    return a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
  };
  nz.T = T;
  return nz;
}
// The same noise along rows of a grid of points x = 0..G-1 (shifted by ox, oy): row(y, out) fills out[x].
// Each column's cell and ease are worked out once; the sums are the same as nz's, in the same order, so the
// values match it exactly.
function noiseRows(nz, G, ox, oy, cell) {
  const T = nz.T;
  const ease = (k, off) => { const f = (k + off) / cell, i = Math.floor(f); let u = f - i; u = u * u * (3 - 2 * u); return [i, u]; };
  const cx0 = new Int32Array(G), cx1 = new Int32Array(G), cu = new Float64Array(G);
  for (let k = 0; k < G; k++) { const [i, u] = ease(k, ox); cx0[k] = i & 255; cx1[k] = (i + 1) & 255; cu[k] = u; }
  return (y, out) => {
    const [j, v] = ease(y, oy), r0 = (j & 255) * 256, r1 = ((j + 1) & 255) * 256;
    for (let x = 0; x < G; x++) {
      const u = cu[x], a = T[r0 + cx0[x]], b = T[r0 + cx1[x]], cc = T[r1 + cx0[x]], d = T[r1 + cx1[x]];
      out[x] = a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
    }
  };
}
// How watery the map is at a pixel: tile water blended between tile centres and roughened with noise.
// Over 0.5 is water; the shoreline is where it crosses 0.5. The ground and the swells both follow it.
export function coastField(world) {
  const { tiles } = world, T = TILE, nz = smallNoise(noiseSeed(world)), N = world.n || N96, [OX, OY] = world.org || [0, 0];
  const cl = (v, a, b) => v < a ? a : v > b ? b : v;
  const isW = (x, y) => tiles[cl(y, 0, N - 1) * N + cl(x, 0, N - 1)] === WATER ? 1 : 0;
  return (px0, py0) => {
    const px = px0 + OX, py = py0 + OY;
    const fx = px0 / T - 0.5, fy = py0 / T - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
    const b = (isW(x0, y0) * (1 - u) + isW(x0 + 1, y0) * u) * (1 - v) + (isW(x0, y0 + 1) * (1 - u) + isW(x0 + 1, y0 + 1) * u) * v;
    return b + (nz(px, py, 9) - 0.5) * 0.5 + (nz(px + 500, py, 4) - 0.5) * 0.22;
  };
}
// Iso grass at 64 px a tile: tufts stamped over the sward. Worked on the screen's own pixel grid: in iso a fine
// pixel (fx, fy) lands on screen column X = fx - fy and half-row r = fx + fy (X and r always alike, odd or even),
// so a run of r steps up one column stands straight up the screen. Each tuft is a soft clump a step lighter than
// the sward, with a ragged pointed top (blades), its tips lit on the west side and its east edge a touch darker;
// the dark sward shows in the gaps between clumps. The clumps go lighter and darker in broad drifts. Colours are
// the sward's own colour there, shaded, so soil tints carry through. Far tufts first, so near ones overlap them.
function isoTufts(px, mask, W, Ng, X0, XU, G, FO = [0, 0]) {
  const CW = 8, CH = 4;                                   // one tuft to a cell of 8 x 4 screen px
  const at = (X, Y) => { const r = 2 * Y + (X & 1), fx = (r + X) >> 1, fy = (r - X) >> 1; return fx < 0 || fy < 0 || fx >= W || fy >= W ? -1 : fy * W + fx; };
  const mul = (j, br, bg, bb, k) => { const o = j * 4; px[o] = Math.min(255, br * k); px[o + 1] = Math.min(255, bg * k); px[o + 2] = Math.min(255, bb * k); };
  const swd = (fx, fy) => { const x0 = X0[fx], u = XU[fx], y0 = X0[fy], v = XU[fy], j = y0 * G + x0; return Ng[j] * (1 - u) * (1 - v) + Ng[j + 1] * u * (1 - v) + Ng[j + G] * (1 - u) * v + Ng[j + G + 1] * u * v; };
  // cells on the whole land's screen grid (FO: this piece's corner in fine px), so pieces' tufts run on unbroken
  const dX = FO[0] - FO[1], dY = (FO[0] + FO[1]) / 2, cy0 = Math.floor(dY / CH) - 2, cx0 = Math.floor((dX - W) / CW) - 2, cx1 = Math.ceil((dX + W) / CW) + 2;
  for (let cy = cy0; cy < cy0 + W / CH + 4; cy++) for (let cx = cx0; cx < cx1; cx++) {
    const h1 = hashI(cx, cy, 41), h2 = hashI(cx, cy, 42), h3 = hashI(cx, cy, 43);
    const XG = Math.round(cx * CW + (cy & 1) * CW / 2 + (h1 - 0.5) * CW * 0.7), YG = Math.round(cy * CH + (h2 - 0.5) * CH * 0.8);
    const X = XG - dX, Y = YG - dY;
    const foot = at(X, Y); if (foot < 0 || mask[foot] !== 1) continue;
    const fx = foot % W, fy = (foot / W) | 0, n = swd(fx, fy);
    if (h3 < 0.22) continue;                              // a gap here and there
    const o = foot * 4, br = px[o], bg = px[o + 1], bb = px[o + 2];
    // the drift: clumps a little lighter where the sward drifts lush, barely lighter where it drifts dark
    const lift = 1.1 + Math.max(0, Math.min(1, (n - 0.45) * 1.6)) * 0.16;
    const half = 3 + ((h3 * 7) | 0) % 2, tall = 4 + ((h3 * 13) | 0) % 3;
    for (let dx = -half; dx <= half; dx++) {
      const e = Math.abs(dx) / (half + 0.5), hb = hashI(XG + dx, YG, 44);
      // a ragged top: each column a blade, the middle ones tallest
      const len = Math.max(1, Math.round(tall * (1 - e * e) + (hb < 0.3 ? -1 : hb > 0.75 ? 1 : 0)));
      for (let k = 0; k < len; k++) {
        const j = at(X + dx, Y - k); if (j < 0 || mask[j] === 0) continue;
        const tip = k >= len - 1 - (hb > 0.6 ? 1 : 0);
        let f = lift;
        if (tip) f *= dx <= 0 ? 1.14 : 1.05;               // tips catch the light on the west side
        if (dx === half || (dx > 0 && k === 0)) f *= 0.9;  // the east edge and the foot a touch darker
        mul(j, br, bg, bb, f);
      }
    }
  }
}

// Iso water at 64 px: small wavelets on the screen's own pixel grid (as the tufts): short strokes lying level on
// the screen, a lit crest over a darker trough, in loose rows; out at sea (mask 4) a few longer, brighter ones.
function isoWaves(px, mask, W, FO = [0, 0]) {
  const at = (X, Y) => { const r = 2 * Y + (X & 1), fx = (r + X) >> 1, fy = (r - X) >> 1; return fx < 0 || fy < 0 || fx >= W || fy >= W ? -1 : fy * W + fx; };
  const mul = (j, k) => { const o = j * 4; px[o] = Math.min(255, px[o] * k); px[o + 1] = Math.min(255, px[o + 1] * k); px[o + 2] = Math.min(255, px[o + 2] * k); };
  const CW = 11, CH = 5, dX = FO[0] - FO[1], dY = (FO[0] + FO[1]) / 2, cy0 = Math.floor(dY / CH) - 2, cx0 = Math.floor((dX - W) / CW) - 2, cx1 = Math.ceil((dX + W) / CW) + 2;
  for (let cy = cy0; cy < cy0 + W / CH + 4; cy++) for (let cx = cx0; cx < cx1; cx++) {
    const h1 = hashI(cx, cy, 51), h2 = hashI(cx, cy, 52), h3 = hashI(cx, cy, 53);
    const X = Math.round(cx * CW + (cy & 1) * 5 + (h1 - 0.5) * 8) - dX, Y = Math.round(cy * CH + (h2 - 0.5) * 3) - dY;
    const j0 = at(X, Y); if (j0 < 0 || mask[j0] < 3) continue;
    if (h3 < 0.35) continue;
    const deep = mask[j0] === 4, L = 3 + ((h3 * 17) | 0) % (deep ? 5 : 3);
    for (let d = 0; d < L; d++) {
      const a = at(X + d, Y), b = at(X + d + 1, Y + 1);
      const end = d === 0 || d === L - 1;
      if (a >= 0 && mask[a] >= 3) mul(a, end ? 1.1 : deep && h3 > 0.85 ? 1.32 : 1.18);
      if (b >= 0 && mask[b] >= 3 && !end) mul(b, 0.88);
    }
  }
}

function paintTerrain(g, world, rng, iso = false) {
  const { tiles, shade } = world, T = TILE, N = world.n || N96, SIZE = N * TILE, [OX, OY] = world.org || [0, 0], FO = [OX * RES, OY * RES];
  const nz = smallNoise(noiseSeed(world));
  const cl = (v, a, b) => v < a ? a : v > b ? b : v;
  const tAt = (x, y) => tiles[cl(y, 0, N - 1) * N + cl(x, 0, N - 1)];
  // per tile: water depth in tiles (from land), and a smoothed shade
  const depth = world.depth || new Float32Array(N * N).fill(99);
  const q = [];
  if (!world.depth) for (let i = 0; i < N * N; i++) if (tiles[i] !== WATER) { depth[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
      const j = Y * N + X; if (depth[j] > depth[i] + 1) { depth[j] = depth[i] + 1; q.push(j); }
    }
  }
  // bilinear sample of a per-tile function at pixel (px, py), tile centres at (t + 0.5) * T
  const bil = (fn, px, py) => {
    const fx = px / T - 0.5, fy = py / T - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
    const a = fn(x0, y0), b = fn(x0 + 1, y0), c2 = fn(x0, y0 + 1), d = fn(x0 + 1, y0 + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c2 * (1 - u) + d * u) * v;
  };
  const wAt = coastField(world);
  const isF = (x, y) => tAt(x, y) === FOREST ? 1 : 0;
  const shd = (x, y) => shade[cl(y, 0, N - 1) * N + cl(x, 0, N - 1)];
  const dep = (x, y) => Math.min(6, depth[cl(y, 0, N - 1) * N + cl(x, 0, N - 1)]);
  const W = SIZE * RES, img = g.createImageData(W, W), d32 = new Uint32Array(img.data.buffer);
  // a colour packed as one 32-bit pixel (bytes r, g, b, a in memory), kept on the colour's array
  const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  const pack = col => col.p ?? (col.p = LE ? ((255 << 24) | (col[2] << 16) | (col[1] << 8) | col[0]) >>> 0 : ((col[0] << 24) | (col[1] << 16) | (col[2] << 8) | 255) >>> 0);
  for (const col of [...WATER_T, ...WATER_I, ...FOREST_T, ...GRASS_T, ...GRASS_I, FOAM, FOAM_D, SAND, SAND_D, WET, ...BEACH, BEACH_WET, BEACH_WET_D, ...SHALLOW, SURF, SURF_D]) pack(col);
  const set = (i, col) => { d32[i >> 2] = col.p; };
  const px = img.data, shadeSet = (i, r, g2, b, k) => { px[i] = Math.min(255, r * k); px[i + 1] = Math.min(255, g2 * k); px[i + 2] = Math.min(255, b * k); px[i + 3] = 255; };
  // The smooth fields (water, depth, woods, sward, shade) are worked out once per world pixel corner and
  // blended across the fine pixels between; only the dither and the tone steps are done per fine pixel.
  // (Done a column and a row at a time with the noise from noiseRows: the same sums as wAt, bil and nz per
  // point, in the same order, so the picture is unchanged; it is only quicker.)
  const G = SIZE + 1, Bg = new Float32Array(G * G), Wg = new Float32Array(G * G), Dg = new Float32Array(G * G), Fg = new Float32Array(G * G), Ng = new Float32Array(G * G), Sg = new Float32Array(G * G);
  {
    const rows = [[0, 0, 9], [500, 0, 4], [0, 900, 22], [200, 300, 7], [0, 0, 3], [0, 0, 30], [77, 11, 5]].map(([ox, oy, c]) => noiseRows(nz, G, ox + OX, oy + OY, c));
    const [n9, n4, n22, n7, n3, n30, n5] = rows.map(() => new Float64Array(G));
    // per tile, clamped at the map's edge: water, depth, woods and shade
    const M = N + 2, tB = new Float64Array(M * M), tW = new Float64Array(M * M), tD = new Float64Array(M * M), tF = new Float64Array(M * M), tS = new Float64Array(M * M);
    for (let y = -1; y <= N; y++) for (let x = -1; x <= N; x++) {
      const k = (y + 1) * M + x + 1;
      tW[k] = tAt(x, y) === WATER ? 1 : 0; tD[k] = dep(x, y); tF[k] = isF(x, y); tS[k] = shd(x, y);
      // open water (sea or lake, not a river) within a tile: the shore there is a beach
      let b = 0;
      if (iso) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = cl(x + dx, 0, N - 1), Y = cl(y + dy, 0, N - 1), q = Y * N + X;
        if (tiles[q] === WATER && (!world.wkind || world.wkind[q] !== 3)) b = 1;
      }
      tB[k] = b;
    }
    // where each grid line falls between tile centres (as bil and coastField work it out)
    const cell = new Int32Array(G), frac = new Float64Array(G);
    for (let g = 0; g < G; g++) { const f = g / T - 0.5, f0 = Math.floor(f); cell[g] = f0; frac[g] = f - f0; }
    const lerp2 = (A, k, u, v) => (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + M] * (1 - u) + A[k + M + 1] * u) * v;
    for (let gy = 0; gy < G; gy++) {
      const v = frac[gy], ky = (cell[gy] + 1) * M + 1;
      rows[0](gy, n9); rows[1](gy, n4); rows[2](gy, n22); rows[3](gy, n7); rows[4](gy, n3); rows[5](gy, n30); rows[6](gy, n5);
      for (let gx = 0; gx < G; gx++) {
        const j = gy * G + gx, u = frac[gx], k = ky + cell[gx];
        Bg[j] = lerp2(tB, k, u, v);
        Wg[j] = lerp2(tW, k, u, v) + (n9[gx] - 0.5) * 0.5 + (n4[gx] - 0.5) * 0.22;
        Dg[j] = lerp2(tD, k, u, v) + (n22[gx] - 0.5) * 1.2;
        Fg[j] = lerp2(tF, k, u, v) + (n7[gx] - 0.5) * 0.55 + (n3[gx] - 0.5) * 0.18;
        Ng[j] = n30[gx] * 0.9 + n5[gx] * 0.35;
        Sg[j] = lerp2(tS, k, u, v) / 3;
      }
    }
  }
  // each fine column's and row's place between grid points
  const X0 = new Int32Array(W), XU = new Float64Array(W);
  for (let f = 0; f < W; f++) { const p = Math.max(0, (f + 0.5) / RES - 0.5), p0 = Math.min(G - 2, p | 0); X0[f] = p0; XU[f] = p - p0; }
  const WL = WATER_T.length - 1, FL = FOREST_T.length - 1;
  const n2w = (fx, fy) => { const x0 = X0[fx], u = XU[fx], y0 = X0[fy], vv = XU[fy], j = y0 * G + x0; return Ng[j] * (1 - u) * (1 - vv) + Ng[j + 1] * u * (1 - vv) + Ng[j + G] * (1 - u) * vv + Ng[j + G + 1] * u * vv; };
  // Iso: the water lies a little below the grass, so where land is to the north or west of it (the far side,
  // seen from the south-east) a thin earthen bank shows: a dark lip at the top, earth, then damp earth at the foot.
  const wFine = (fx, fy) => {
    if (fx < 0) fx = 0; if (fy < 0) fy = 0;
    const x0 = X0[fx], u = XU[fx], y0 = X0[fy], vv = XU[fy], j = y0 * G + x0;
    return Wg[j] * (1 - u) * (1 - vv) + Wg[j + 1] * u * (1 - vv) + Wg[j + G] * (1 - u) * vv + Wg[j + G + 1] * u * vv;
  };
  const BANK = [hex('#5a4630'), hex('#8a7048'), hex('#9a8055'), hex('#7a6342'), hex('#5f5038')].map(c => (pack(c), c));
  const isoBank = (fx, fy, th) => {
    const BW = 5;   // fine px: 2.5 world px of bank
    for (let s = 1; s <= BW; s++) {
      if (wFine(fx - s, fy) <= 0.5 || wFine(fx, fy - s) <= 0.5) {
        if (s === 1) return BANK[0];
        if (s === BW) return th < 0.5 ? BANK[4] : null;
        return s === 2 ? BANK[th < 0.7 ? 2 : 1] : s === 3 ? BANK[1] : BANK[th < 0.5 ? 3 : 1];
      }
    }
    return null;
  };
  // On a region site the ground shows its soil: good deep soil a richer green, thin ground dun, moor heathery,
  // wet ground grey-green and reedy, bare crags grey rock. Per tile 0/1 fields, blended across fine pixels.
  const soilMap = world.soil ? (() => {
    const M = N + 2, ch = [0, 1, 2, 3, 4].map(() => new Float32Array(M * M));
    for (let y = -1; y <= N; y++) for (let x = -1; x <= N; x++) {
      const i = cl(y, 0, N - 1) * N + cl(x, 0, N - 1), k = (y + 1) * M + x + 1, so = world.soil[i];
      ch[0][k] = so === 1 ? 1 : 0; ch[1][k] = so === 2 && !world.moor[i] ? 1 : 0; ch[2][k] = world.moor[i] ? 1 : 0;
      ch[3][k] = so === 3 ? 1 : 0; ch[4][k] = world.rock[i] ? 1 : 0;
    }
    const TX = new Int32Array(W), TU = new Float32Array(W);
    for (let f = 0; f < W; f++) { const t = (f + 0.5) / RES / T - 0.5, t0 = Math.floor(t); TX[f] = t0 + 1; TU[f] = t - t0; }
    const at = (c, fx, fy) => { const k = TY[fy] * M + TX[fx], u = TU[fx], v = TV[fy]; return (c[k] * (1 - u) + c[k + 1] * u) * (1 - v) + (c[k + M] * (1 - u) + c[k + M + 1] * u) * v; };
    const TY = TX, TV = TU;
    return { ch, at };
  })() : null;
  const RICH = hex('#71913f'), DUN = hex('#aca170'), HEATH = hex('#8f7f6a'), FEN = hex('#6c7c5e'), REED = hex('#52603f');
  const ROCK = ['#5f5e57', '#77766d', '#8d8b80', '#a3a195', '#b8b6aa'].map(hex);
  for (const col of [REED, ...ROCK]) pack(col);
  const mask = iso ? new Uint8Array(W * W) : null;   // iso: 1 grass (tufts stand on it), 2 sand (blades may lean over it)
  const GR = iso ? GRASS_I : GRASS_T;
  const blend = (a, b, t) => { const c = [a[0] + (b[0] - a[0]) * t | 0, a[1] + (b[1] - a[1]) * t | 0, a[2] + (b[2] - a[2]) * t | 0]; return pack(c); };
  for (let fy = 0; fy < W; fy++) {
    const y0 = X0[fy], vv = XU[fy], row = y0 * G, b4 = (fy & 3) * 4;
    for (let fx = 0; fx < W; fx++) {
    const x0 = X0[fx], u = XU[fx];
    const j00 = row + x0, j10 = j00 + 1, j01 = j00 + G, j11 = j01 + 1;
    const a00 = (1 - u) * (1 - vv), a10 = u * (1 - vv), a01 = (1 - u) * vv, a11 = u * vv;
    const i = (fy * W + fx) * 4, th = BAYER[b4 + (fx & 3)];
    const w = Wg[j00] * a00 + Wg[j10] * a10 + Wg[j01] * a01 + Wg[j11] * a11;
    if (w > 0.5 && iso && Bg[j00] * a00 + Bg[j10] * a10 + Bg[j01] * a01 + Bg[j11] * a11 <= 0.4) { const bc = isoBank(fx, fy, th); if (bc) { set(i, bc); continue; } }
    if (w > 0.5) {
      // water: shallow and lighter near the shore, deeper and darker out to sea, banded with a dither
      const dd = Dg[j00] * a00 + Dg[j10] * a10 + Dg[j01] * a01 + Dg[j11] * a11;
      const k = cl(dd * 1.15 + th * 1.0 - 0.5 + (iso ? 0.9 : 0), 0, WL) | 0;
      let col = (iso ? WATER_I : WATER_T)[k];
      if (iso) {
        const bb = Bg[j00] * a00 + Bg[j10] * a10 + Bg[j01] * a01 + Bg[j11] * a11;
        if (bb > 0.4 && dd < 2.2) {
          // off a beach: surf breaking on the sand, a band of teal shallows, a second line of foam further out
          const wob = (hashI((fx + FO[0]) >> 3, (fy + FO[1]) >> 3, 3) - 0.5) * 0.02;
          if (w < 0.525 + wob) { set(i, th < 0.65 ? SURF : SURF_D); continue; }
          if (w < 0.62) { set(i, SHALLOW[w < 0.565 ? 0 : th < 0.5 ? 0 : 1]); continue; }
          if (w < 0.74) { const fo = Math.abs(w - 0.67 - (n2w(fx, fy) - 0.5) * 0.05) < 0.006; set(i, fo && th < 0.7 ? SURF_D : SHALLOW[w < 0.68 ? 1 : th < 0.5 ? 2 : 1]); continue; }
        }
        if (w < 0.6 && th < 0.5) col = FOAM_D; else if (w > 0.66) mask[i >> 2] = dd > 2.4 ? 4 : 3; set(i, col); continue;   // sunk a little: a thin wash where it laps
      }
      if (w < 0.56) col = th < 0.6 ? FOAM : FOAM_D;            // a broken line of foam where it laps
      else if (w < 0.64 && th < 0.35) col = FOAM_D;
      set(i, col); continue;
    }
    const f = Fg[j00] * a00 + Fg[j10] * a10 + Fg[j01] * a01 + Fg[j11] * a11, n2 = Ng[j00] * a00 + Ng[j10] * a10 + Ng[j01] * a01 + Ng[j11] * a11;
    if (f > 0.5) {
      const k = cl((f - 0.5) * 3 + n2 * 2.4 + th * 1.2 - 0.6, 0, FL) | 0;
      set(i, FOREST_T[FL - k]); if (iso) mask[i >> 2] = 1; continue;
    }
    const bb = iso ? Bg[j00] * a00 + Bg[j10] * a10 + Bg[j01] * a01 + Bg[j11] * a11 : 0;
    if (bb > 0.4) {
      // a beach: wet sand at the water, dry golden sand above it, and the turf's ragged edge behind
      const wide = 0.24 * Math.min(1, (bb - 0.4) * 2.5), edge = 0.44 - wide + (n2 - 0.6) * 0.06;
      if (w > 0.47) { set(i, th < 0.55 ? BEACH_WET : BEACH_WET_D); continue; }
      if (w > edge) { mask[i >> 2] = 2; const sp = hashI(fx + FO[0], fy + FO[1], 22), k2 = cl((w - edge) / (0.47 - edge) * 2.2 + th * 1.4 - 0.5 + (hashI((fx + FO[0]) >> 1, fy + FO[1], 21) - 0.5) * 0.8 + (sp < 0.07 ? 1.2 : sp > 0.96 ? -1.2 : 0), 0, 3) | 0; set(i, BEACH[k2]); continue; }
      if (w > edge - 0.03 && th < 0.5) { mask[i >> 2] = 1; set(i, GR[0]); continue; }
    }
    // grass: the old tile shades, blended smooth, with drifts of lighter and darker sward
    const s = Sg[j00] * a00 + Sg[j10] * a10 + Sg[j01] * a01 + Sg[j11] * a11;
    let v = s * 3.2 + (n2 - 0.6) * 3 + th * 1.1 + 1.6, bl = 1;
    if (f > 0.3) v -= (f - 0.3) * 9;                            // the woods' shade spills onto the grass
    let col = GR[cl(v, 0, GR.length - 1) | 0];
    if (iso && w <= 0.38) mask[i >> 2] = 1;
    if (soilMap && w <= 0.44) {
      const { ch, at } = soilMap, rk = at(ch[4], fx, fy) + (n2 - 0.6) * 0.5;
      if (rk > 0.5) { set(i, ROCK[cl((rk - 0.5) * 3 + n2 * 2.2 + th * 1.3 - 0.4, 0, ROCK.length - 1) | 0]); continue; }
      const gd = at(ch[0], fx, fy), tn = at(ch[1], fx, fy), mo = at(ch[2], fx, fy), wt = at(ch[3], fx, fy);
      if (wt > 0.5 && th < 0.12 + (n2 - 0.6) * 0.4) { set(i, REED); continue; }
      const tint = wt > 0.3 ? [FEN, (wt - 0.3) * 0.8] : mo > 0.3 ? [HEATH, (mo - 0.3) * 0.75] : tn > 0.3 ? [DUN, (tn - 0.3) * 0.6] : gd > 0.3 ? [RICH, (gd - 0.3) * 0.45] : null;
      if (tint && w <= 0.38) { if (bl !== 1) { const t2 = Math.min(0.5, tint[1]), q = tint[0]; shadeSet(i, col[0] + (q[0] - col[0]) * t2, col[1] + (q[1] - col[1]) * t2, col[2] + (q[2] - col[2]) * t2, bl); } else d32[i >> 2] = blend(col, tint[0], Math.min(0.5, tint[1])); continue; }
    }
    if (w > 0.44) col = th < 0.7 ? SAND : SAND_D;               // a lip of sand and shingle
    else if (w > 0.38) col = th < 0.5 ? WET : col;              // damp ground behind it
    if (bl !== 1) shadeSet(i, col[0], col[1], col[2], bl); else set(i, col);
  }}
  if (iso) { isoTufts(px, mask, W, Ng, X0, XU, G, FO); isoWaves(px, mask, W, FO); }
  g.putImageData(img, 0, 0);
  // tufts, in fine pixels: a dark blade or two with a sunlit tip, a few low flowers, leaf litter in the woods,
  // and calm ripples on the sea
  const lit = hex('#b4b778'), dk = hex('#7a844a'), dk2 = hex('#6e7a44'), fl = ['#d8cfa6', '#c9b46a', '#a99ab0', '#e0d6b8'].map(hex);
  const P = painter(g), h = 1 / RES;
  for (let k = 0, kn = Math.round(42000 * (N / N96) ** 2); k < kn; k++) {
    const x = rng.int(RES, SIZE * RES - 2 * RES) * h, y = rng.int(RES, SIZE * RES - 2 * RES) * h;
    const ti = Math.floor(y / T) * N + Math.floor(x / T), t = tiles[ti];
    if (t === WATER || wAt(x, y) > 0.4) continue;
    if (world.rock && world.rock[ti]) { if (rng.chance(0.3)) P(x, y, rng.chance(0.5) ? '#55544d' : '#c4c2b6', h); continue; }
    if (t === FOREST) { if (rng.chance(0.35)) { P(x, y, rng.chance(0.7) ? '#2b4227' : '#56673a', h); if (rng.chance(0.3)) P(x + h, y, '#2b4227', h); } continue; }
    if (rng.chance(0.04)) { const f = rng.pick(fl); P(x, y, f, h); if (rng.chance(0.5)) P(x + h, y + h, f, h); continue; }
    // a blade leaning a little left or right: two or three fine pixels, the top one lit
    if (iso) continue;
    const lean = rng.chance(0.5) ? h : -h, tall = rng.chance(0.4) ? 3 : 2;
    for (let j = 0; j < tall; j++) P(x + (j === tall - 1 ? lean : 0), y - j * h, j === tall - 1 && rng.chance(0.6) ? lit : (j ? dk : dk2), h);
  }
  if (!iso) for (let k = 0; k < 2200; k++) {
    const x = rng.int(0, SIZE - 8), y = rng.int(0, SIZE - 1) + rng.int(0, RES - 1) * h;
    if (tiles[Math.floor(y / T) * N + Math.floor(x / T)] !== WATER || depth[Math.floor(y / T) * N + Math.floor(x / T)] < 2) continue;
    const L = rng.int(3, 7);
    g.fillStyle = rng.chance(0.5) ? (iso ? 'rgba(120,160,195,0.22)' : 'rgba(120,160,195,0.5)') : 'rgba(40,75,110,0.45)'; g.fillRect(x, y, L, h);
    if (rng.chance(0.5)) { g.fillStyle = iso ? 'rgba(150,185,215,0.15)' : 'rgba(150,185,215,0.35)'; g.fillRect(x + 1, y - h, L - 2, h); }
  }
}

// The bare ground of a piece of a larger land (no roads): drawGround's terrain, for a world-shaped piece
// { n, tiles, shade, wkind, soil, moor, rock, depth?, org, nseed, seed } (revamp.js's region chunks). pad: tiles
// round the edge painted only so the blends, banks and tufts at the edge come out as in the whole; the canvas
// returned is the middle, (n - 2 pad) tiles a side, at RES.
export function drawTerrain(world, pad = 0, iso = true) {
  const S = world.n * TILE, [tc, tg] = canvas(S, S);
  paintTerrain(tg, world, makeRng(world.seed * 7 + 3), iso);
  if (!pad) return tc;
  const P = pad * TILE, [c, g] = canvas(S - 2 * P, S - 2 * P);
  g.drawImage(tc, P * RES, P * RES, (S - 2 * P) * RES, (S - 2 * P) * RES, 0, 0, S - 2 * P, S - 2 * P);
  tc.width = tc.height = 0;
  return c;
}

// opts.town: the farming village's roads, plaza and well. opts.paths: footpaths [{pts, w}] drawn instead.
// opts.tracks: ways trodden to the works [{pts, w}], drawn over either.
export function drawGround(world, opts = { town: true, paths: [] }) {
  const [c, g] = canvas(SIZE, SIZE);

  // the terrain is painted once per map and kept; later redraws (new tracks) only copy it
  if (!world._terrain) { const [tc, tg] = canvas(SIZE, SIZE); paintTerrain(tg, world, makeRng(world.seed * 7 + 3), !!opts.iso); world._terrain = tc; }
  // the village's back lanes and the footpaths to its cottages are laid in with the roads, one dirt, so they
  // run into each other cleanly where they meet
  const minor = (opts.tracks || []).filter(r => r.lane).concat(opts.foot || []);
  const line = r => (opts.bent && opts.bent.get(r)) || r.shown || r.pts; // a road as drawn, bent round any cottage on it
  // Everything under the tracks to the works (terrain, roads, plaza, lanes and footpaths) is kept too, so a new
  // track only copies it and lays the tracks again.
  const baseKey = JSON.stringify(opts.town ? [1, world.roads.map(line), minor.map(r => [r.w, r.pts])] : [0, (opts.paths || []).map(r => [r.w, r.shown || r.pts])]);
  const kept = world._groundBase && world._groundBase.key === baseKey;
  g.drawImage(kept ? world._groundBase.c : world._terrain, 0, 0, SIZE, SIZE);
  const keep = () => { const [bc, bg] = canvas(SIZE, SIZE); bg.drawImage(c, 0, 0, SIZE, SIZE); world._groundBase = { key: baseKey, c: bc }; };
  const put = painter(g);
  // Iso: roads never run over water. Where one meets a river it stops at the bank and the river runs
  // shallow over gravel (a ford): pale water, stones showing through, ripples, a muddy slope at each bank.
  const wetAt = opts.iso ? (() => { const wf = coastField(world); return (fx, fy) => wf((fx + 0.5) / RES, (fy + 0.5) / RES); })() : null;
  const dry = fn => wetAt ? (r, gg, b, a, fx, fy) => (wetAt(fx, fy) > 0.5 ? null : fn(r, gg, b, a, fx, fy)) : fn;
  const ford = lines => {
    if (!wetAt) return;
    const wet = p => wetAt(p[0] * RES, p[1] * RES) > 0.42;
    const segs = [];
    for (const { pts, w } of lines) for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (wet(a) || wet(b) || wet(m)) segs.push({ pts: [a, b], w });
    }
    if (!segs.length) return;
    // Ways that meet in the water (two roads joining at the ford) make one crossing: the shallows fill the hull of
    // their wet stretches, so no wedge of deep water is left between them.
    const segGap = (p, q) => {
      const along = s => { const n = Math.max(1, Math.ceil(Math.hypot(s.pts[1][0] - s.pts[0][0], s.pts[1][1] - s.pts[0][1]) / 2)), o = [];
        for (let i = 0; i <= n; i++) { const a = [s.pts[0][0] + (s.pts[1][0] - s.pts[0][0]) * i / n, s.pts[0][1] + (s.pts[1][1] - s.pts[0][1]) * i / n]; if (wet(a)) o.push(a); }
        return o; };
      const A = along(p), B = along(q);
      let m = Infinity;
      for (const a of A) for (const b of B) m = Math.min(m, Math.hypot(a[0] - b[0], a[1] - b[1]));
      return m;
    };
    const grp = segs.map((_, i) => i), root = i => (grp[i] === i ? i : (grp[i] = root(grp[i])));
    for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) if (segGap(segs[i], segs[j]) < 20) grp[root(i)] = root(j);
    const hulls = [];
    for (const r of new Set(segs.map((_, i) => root(i)))) {
      const mine = segs.filter((_, i) => root(i) === r);
      if (mine.length < 2) continue;
      const pts = [];
      for (const s of mine) for (let i = 0; i <= 24; i++) { const q = [s.pts[0][0] + (s.pts[1][0] - s.pts[0][0]) * i / 24, s.pts[0][1] + (s.pts[1][1] - s.pts[0][1]) * i / 24]; if (wet(q)) pts.push(q); }
      pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo = [], hi = [];
      for (const q of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
      for (const q of pts.slice().reverse()) { while (hi.length > 1 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
      const h = lo.slice(0, -1).concat(hi.slice(0, -1));
      if (h.length > 2) hulls.push(h);
    }
    const toHull = (h, x, y) => {
      let inside = true, best = Infinity;
      for (let i = 0; i < h.length; i++) {
        const a = h[i], b = h[(i + 1) % h.length], dx = b[0] - a[0], dy = b[1] - a[1];
        if (dx * (y - a[1]) - dy * (x - a[0]) < 0) inside = false;
        const L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L));
        best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
      }
      return inside ? 0 : best;
    };
    // Each fine pixel is placed by its distance from the road's line and how far along the crossing it lies, so
    // the shallows run straight on from the road with clean, even edges (no light band along the road itself).
    const near = (fx, fy) => {
      const x = (fx + 0.5) / RES, y = (fy + 0.5) / RES;
      let best = Infinity, w = 0;
      for (const s of segs) {
        const [a, b] = s.pts, dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L));
        const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
        if (d < best) { best = d; w = s.w; }
      }
      let out = best;
      for (const h of hulls) out = Math.min(out, toHull(h, x, y) + w / 2);
      return [best, w, out];
    };
    layer(mg => {
      for (const s of segs) stroke(mg, s.pts, s.w + 12, '#fff');
      for (const h of hulls) { mg.fillStyle = '#fff'; mg.beginPath(); h.forEach((q, i) => (i ? mg.lineTo(q[0], q[1]) : mg.moveTo(q[0], q[1]))); mg.closePath(); mg.fill(); for (let i = 0; i < h.length; i++) stroke(mg, [h[i], h[(i + 1) % h.length]], 16, '#fff'); }
    }, (r, gg, b, a, fx, fy) => {
      const wv = wetAt(fx, fy);
      if (wv <= 0.5) return null;
      const [dr, w, d] = near(fx, fy), half = w / 2;
      const shal = half + 2.5;                                      // the shallows: a little wider than the road
      if (d > shal + 2) return null;
      if (dr < half - 0.5 && wv < 0.6) return [hash(fx, fy, 41) < 0.25 ? FORD_MUD_D : FORD_MUD, 0.95];   // the cart slope down each bank
      if (d > shal + 0.5) return [FORD_SHALLOW, 0.35];              // a soft step out to the deep water
      if (d > shal - 0.5) return hash(fx >> 1, fy >> 1, 37) < 0.55 ? [FORD_RIPPLE, 0.45] : [FORD_SHALLOW_L, 0.7];  // the riffle at its edge
      const n = hash(fx, fy, 23);
      if (n < 0.012) return [FORD_STONE_D, 0.55];                   // a few pebbles
      if (n < 0.03) return [FORD_STONE_L, 0.55];
      const gv = lowNoise(fx, fy, 5, 31);
      return gv < 0.32 ? [FORD_GRAVEL, 0.32] : gv < 0.5 ? [FORD_SHALLOW_L, 0.75] : [FORD_SHALLOW_L, 0.85];   // gravel under pale water, in soft drifts
    });
  };
  // Roads: stroke a mask, then lay the colour pixel by pixel with stepped alpha for a soft pixel edge.
  // Only the box the strokes cover is read back and written (stroke and disc widen it), which is the same
  // picture as doing the whole map, since the mask is empty outside it. One mask canvas serves every layer.
  let mask = null, box = null;
  const grow = (x0, y0, x1, y1) => { box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0); box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1); };
  const layer = (draw, colorFn) => {
    if (!mask) mask = canvas(SIZE, SIZE);
    const [, mg] = mask;
    mg.clearRect(0, 0, SIZE, SIZE);
    mg.lineCap = 'round'; mg.lineJoin = 'round';
    box = [Infinity, Infinity, -Infinity, -Infinity];
    draw(mg);
    const W = SIZE * RES;
    const bx = Math.max(0, Math.floor(box[0] * RES) - 2), by = Math.max(0, Math.floor(box[1] * RES) - 2);
    const bw = Math.min(W, Math.ceil(box[2] * RES) + 2) - bx, bh = Math.min(W, Math.ceil(box[3] * RES) + 2) - by;
    if (bw <= 0 || bh <= 0) return;
    const md = mg.getImageData(bx, by, bw, bh).data;
    const img = g.getImageData(bx, by, bw, bh), d = img.data;
    for (let i = 0; i < md.length; i += 4) {
      const a = md[i + 3];
      if (a < 40) continue;
      const q = i >> 2, res = colorFn(md[i], md[i + 1], md[i + 2], a, bx + q % bw, by + ((q / bw) | 0));
      if (!res) continue;
      const [col, al] = res;
      d[i] = d[i] + (col[0] - d[i]) * al; d[i + 1] = d[i + 1] + (col[1] - d[i + 1]) * al; d[i + 2] = d[i + 2] + (col[2] - d[i + 2]) * al;
    }
    g.putImageData(img, bx, by);
  };
  // a road's surface, per fine pixel: grain, darker worn patches and a few pale pebbles
  const dirt = roadDirt;
  const stroke = (mg, pts, w, style) => {
    for (const p of pts) grow(p[0] - w / 2 - 1, p[1] - w / 2 - 1, p[0] + w / 2 + 1, p[1] + w / 2 + 1);
    mg.strokeStyle = style; mg.lineWidth = w; mg.beginPath();
    pts.forEach((p, i) => i ? mg.lineTo(p[0], p[1]) : mg.moveTo(p[0], p[1])); mg.stroke();
  };
  const disc = (mg, x, y, r, style) => {
    grow(x - r - 1, y - r - 1, x + r + 1, y + r + 1);
    mg.fillStyle = style; mg.beginPath(); mg.arc(x, y, r, 0, 7); mg.fill();
  };
  // Tracks to the works: the same pale dirt, a little fainter, with a few worn spots.
  const trodden = () => {
    const tracks = (opts.tracks || []).filter(r => !r.lane || !opts.town);
    if (tracks.length) layer(mg => {
      for (const r of tracks) stroke(mg, r.pts, r.w + 2, 'rgb(255,0,0)');
      for (const r of tracks) stroke(mg, r.pts, Math.max(1, r.w - 1.5), 'rgb(0,255,0)');
    }, dry((r, gg, b, a, fx, fy) => gg > 128 ? [dirt(fx, fy), 0.5] : [ROAD, hash(fx, fy, 3) < 0.5 ? 0.26 : 0.16]));
  };
  if (kept) { trodden(); return c; }
  // Pale roads and paths, with the plaza.
  if (!opts.town) {
    if (opts.paths && opts.paths.length) layer(mg => {
      for (const r of opts.paths) stroke(mg, r.shown || r.pts, r.w + 2, 'rgb(255,0,0)');
      for (const r of opts.paths) stroke(mg, r.shown || r.pts, Math.max(1, r.w - 1), 'rgb(0,255,0)');
    }, dry((r, gg, b, a, fx, fy) => gg > 128 ? [dirt(fx, fy), 0.55] : [ROAD, hash(fx, fy, 3) < 0.5 ? 0.3 : 0.2]));
    ford((opts.paths || []).map(r => ({ pts: r.shown || r.pts, w: r.w })));
    keep();
    trodden();
    return c;
  }
  layer(mg => {
    for (const r of world.roads) if (r.kind !== 'track') stroke(mg, line(r), r.w + 3, 'rgb(255,0,0)');
    for (const r of minor) stroke(mg, r.pts, r.w + 2, 'rgb(255,0,0)');
    disc(mg, world.plaza.x, world.plaza.y, world.plaza.r + 3, 'rgb(255,0,0)');
    for (const r of world.roads) if (r.kind !== 'track') stroke(mg, line(r), Math.max(1, r.w - 1), 'rgb(0,255,0)');
    for (const r of minor) stroke(mg, r.pts, Math.max(1, r.w - 1), 'rgb(0,255,0)');
    disc(mg, world.plaza.x, world.plaza.y, world.plaza.r, 'rgb(0,255,0)');
  }, dry((r, gg, b, a, fx, fy) => gg > 128 ? [dirt(fx, fy), 0.72] : [ROAD, hash(fx, fy, 3) < 0.5 ? 0.42 : 0.3]));
  // The plaza: paler, trodden hard, with a stone well in the middle.
  layer(mg => disc(mg, world.plaza.x, world.plaza.y, world.plaza.r - 3, '#fff'), (r, gg, b, a, fx, fy) => [hash(fx, fy, 9) < 0.06 ? ROAD_D : hash(fx >> 2, fy >> 2, 4) < 0.15 ? PLAZA_D : PLAZA, 0.6]);
  const wx = Math.round(world.plaza.x), wy = Math.round(world.plaza.y), h = 1 / RES;
  // a round stone well-head, lit upper left, with a soft shadow down-right and dark water inside
  for (let fy = -8; fy < 10; fy++) for (let fx = -8; fx < 10; fx++) {
    const x = (fx + 0.5) * h, y = (fy + 0.5) * h, r = Math.hypot(x, y), rs = Math.hypot(x - 1, y - 1.2);
    let col = null;
    if (r < 1.7) col = r < 1.2 ? '#22394f' : '#2f4a66';
    else if (r < 3.3) { const l = -(x + y) / r; col = l > 0.5 ? '#aea796' : l < -0.5 ? '#6c6557' : '#8b8577'; if (hash(fx, fy, 11) < 0.18) col = '#7a7466'; if (r > 3.0 && l < 0.5) col = '#5f594c'; }
    else if (rs < 3.4) col = rs < 2.9 ? 'rgba(40,30,20,0.32)' : 'rgba(40,30,20,0.16)';
    if (col) { g.fillStyle = col; g.fillRect(wx + fx * h, wy + fy * h, h, h); }
  }
  g.fillStyle = '#7fa2bf'; g.fillRect(wx - 0.5, wy - 1, h, h);
  // The darker track with a visible edge.
  layer(mg => {
    for (const r of world.roads) if (r.kind === 'track') stroke(mg, line(r), r.w + 2, 'rgb(255,0,0)');
    for (const r of world.roads) if (r.kind === 'track') stroke(mg, line(r), r.w - 1, 'rgb(0,255,0)');
  }, dry((r, gg, b, a, fx, fy) => gg > 128 ? [hash(fx, fy, 6) < 0.07 ? TRACK_EDGE : TRACK, 0.85] : [TRACK_EDGE, hash(fx, fy, 2) < 0.4 ? 0.55 : 0.7]));
  ford(world.roads.map(r => ({ pts: line(r), w: r.w })).concat(minor.map(r => ({ pts: r.pts, w: r.w }))));
  keep();
  trodden();
  return c;
}

// a road's surface, per fine pixel: grain, darker worn patches and a few pale pebbles
function roadDirt(fx, fy) {
  const n = hash(fx, fy, 1);
  if (n < 0.012) return PEBBLE;
  if (n < 0.06) return ROAD_D;
  if (lowNoise(fx, fy, 9, 7) < 0.3) return n < 0.5 ? ROAD_D : ROAD;
  return n > 0.93 ? ROAD_L : ROAD;
}

// Ways out over the home region (the roads to our satellites, revamp.js): drawGround's road look on a clear canvas
// of the box {x0, y0, x1, y1} (world px) at res canvas px a world px. ways [{pts, w, kind}]: kind 'track' a faint
// trodden way (as the tracks to the works), 'path' and 'road' the village's pale roads. wet(x, y): true on a river,
// where the way fords it (pale shallows over gravel). The grain is the home map's, fine pixel for fine pixel.
export function drawWays(ways, box, res = RES, wet = null) {
  const W = Math.ceil((box.x1 - box.x0) * res), H = Math.ceil((box.y1 - box.y0) * res);
  const c = document.createElement('canvas'); c.width = W; c.height = H; c.w = box.x1 - box.x0; c.h = box.y1 - box.y0;
  const mc = document.createElement('canvas'); mc.width = W; mc.height = H;
  const mg = mc.getContext('2d'), g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
  mg.setTransform(res, 0, 0, res, -box.x0 * res, -box.y0 * res); mg.lineCap = 'round'; mg.lineJoin = 'round';
  const line = (pts, w, style) => { mg.strokeStyle = style; mg.lineWidth = w; mg.beginPath(); pts.forEach((p, i) => (i ? mg.lineTo(p[0], p[1]) : mg.moveTo(p[0], p[1]))); mg.stroke(); };
  for (const r of ways) line(r.pts, r.kind === 'track' ? r.w + 2 : r.w + 3, 'rgb(255,0,0)');
  for (const r of ways) line(r.pts, r.kind === 'track' ? Math.max(1, r.w - 1.5) : Math.max(1, r.w - 1), 'rgb(0,255,0)');
  const faint = ways.every(r => r.kind === 'track'), md = mg.getImageData(0, 0, W, H).data;
  for (let i = 0; i < md.length; i += 4) {
    if (md[i + 3] < 40) continue;
    const q = i >> 2, px = q % W, py = (q / W) | 0, x = box.x0 + (px + 0.5) / res, y = box.y0 + (py + 0.5) / res;
    const fx = Math.floor(x * RES), fy = Math.floor(y * RES), core = md[i + 1] > 128;
    let col, al;
    if (wet && wet(x, y)) { col = core ? (hash(fx, fy, 23) < 0.04 ? FORD_STONE_L : FORD_SHALLOW_L) : FORD_RIPPLE; al = core ? 0.8 : 0.5; }
    else if (core) { col = roadDirt(fx, fy); al = faint ? 0.5 : 0.72; }
    else { col = ROAD; al = faint ? (hash(fx, fy, 3) < 0.5 ? 0.26 : 0.16) : (hash(fx, fy, 3) < 0.5 ? 0.42 : 0.3); }
    d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = Math.round(al * 255 * Math.min(1, md[i + 3] / 255));
  }
  g.putImageData(img, 0, 0);
  mc.width = mc.height = 0;
  return c;
}

// --- Objects ---

const ROOFS = [['#b5502e', '#cf7048', '#8e3c22', '#5e2a18'], ['#a8492c', '#c4673f', '#833720', '#56261a'], ['#bd5a34', '#d77d52', '#97432a', '#62301c']];

// A pitched roof seen from above and a little from the front: sunlit upper slope, shaded lower slope,
// a crisp ridge, an eave line, a sliver of pale wall below, and a soft shadow down-right.
export const chimneyAt = (L, D) => [Math.round(L * 0.68), Math.floor(D / 2) - 3];
// The poorer cottages are thatched: straw combed down the slopes in courses, a thick bound ridge, soft
// rounded eaves, greying and mossy with age. Three tints: fresh gold, weathered, old and grey.
const THATCH = [['#b49a5c', '#cdb677', '#8c7443', '#5c4a2a'], ['#a48e5a', '#bca772', '#7f6c44', '#54462c'], ['#9e8a5e', '#b5a073', '#786847', '#4f4430']];
export const THATCHED = v => v <= 1; // house variants (HOUSE_SIZES) that are thatched: the two smallest
export function drawHouse(L, D, tint, thatch = false) {
  const [c, g] = canvas(L + 3, D + 5);
  const put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  const [base, light, dark, line] = (thatch ? THATCH : ROOFS)[tint].map(hex);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
  const sh = (col, d) => col.map(v => Math.max(0, Math.min(255, v + d)));
  const MOSS = hex('#6a6a3e'), MOSS_L = hex('#80804a');
  // a soft shadow cast down-right: a dense core and a fainter fine-pixel rim
  g.fillStyle = 'rgba(30,25,15,0.13)'; g.fillRect(2.5, 2.5, L, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.16)'; g.fillRect(2, 2, L, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.10)'; g.fillRect(1, D + 2, L + 1, 0.5);
  const mid = Math.floor(D / 2), W = L * 2, H = D * 2, M = mid * 2;
  const hh = (a, b) => hash(a + L * 31, b + D * 17, tint + 3);
  if (thatch) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // soft, rounded corners where the thatch is trimmed round the eaves and gables
    const cx = x < 2 ? 2 - x : x >= W - 2 ? x - (W - 3) : 0, cy = y < 1 ? 1 : y >= H - 2 ? y - (H - 3) : 0;
    if (cx + cy >= 3) continue;
    const upper = y < M;
    let col = upper ? mix(base, light, 0.45) : mix(base, dark, 0.55);
    // straw combed down the slope: streaks a fine pixel wide that run up and down, broken along their length
    const streak = hh(x, y >> 3) - 0.5, grain = hh(x, y) - 0.5;
    col = sh(col, Math.round(streak * 22 + grain * 8));
    // courses: every few fine pixels a faint lip where one layer of straw lies over the next
    const course = upper ? (M - 1 - y) % 5 : (y - M) % 5;
    if (course === 4) col = sh(col, upper ? -8 : -7); else if (course === 0) col = sh(col, 4);
    // light falls off a little from left to right
    col = sh(col, Math.round((W / 2 - x) / W * 8));
    // weathering: grey patches and moss, more on the shaded slope
    const n = hh(x >> 2, (y >> 2) + 30), m = hh(x, y + 60);
    if (n < (upper ? 0.07 : 0.16) && m < 0.8) col = mix(col, m < 0.35 ? MOSS : hex('#8a8670'), 0.55);
    // a thick ridge, bound with hazel spars crossing it
    if (y >= M - 3 && y <= M) {
      col = y === M ? sh(line, 4) : mix(light, base, y === M - 3 ? 0.2 : 0.5);
      if (y > M - 3 && y < M && (x + y) % 5 === 0) col = sh(line, 18);
    }
    if (y === H - 1) col = mix(dark, line, 0.7);       // the eave's soft shadow
    else if (y === H - 2) col = sh(dark, -6);
    if (x < 2 || x >= W - 2) col = sh(col, x === 0 || x === W - 1 ? -26 : -12);   // rounded gable ends
    f(x / 2, y / 2, col);
  }
  else for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const upper = y < M;
    let col = upper ? mix(base, light, 0.5) : dark;
    // courses: each row of tiles is 2 fine pixels deep, a lit lip over a shadowed underside
    const row = upper ? y >> 1 : (y - M) >> 1, sub = upper ? y & 1 : (y - M) & 1;
    col = sh(col, sub ? (upper ? -24 : -20) : (upper ? 10 : 6));
    // tiles staggered course to course, a dark seam between them
    if ((x + (row % 2) * 2) % 4 === 3) col = sh(col, sub ? -6 : -18);
    else if ((x + (row % 2) * 2) % 4 === 0 && sub === 0) col = sh(col, 6);
    // light falls off a little from left to right
    col = sh(col, Math.round((W / 2 - x) / W * 8));
    // weathering: clusters of moss and darkened tiles, more on the shaded slope
    const n = hh(x >> 2, y >> 2), m = hh(x, y + 50);
    if (n < (upper ? 0.06 : 0.12) && m < 0.75) col = mix(col, m < 0.3 ? MOSS : MOSS_L, 0.8);
    else if (hh(x >> 1, y) < 0.05) col = sh(col, -14);
    // ridge: a crisp lit top tile, then the cap's shadow
    if (y === M - 2) col = sh(light, hh(x >> 1, 7) > 0.8 ? 26 : 14);
    if (y === M - 1) col = mix(light, base, 0.4);
    if (y === M) col = sh(line, -10);
    if (y === 0) col = sh(base, -4);
    if (y === H - 2) col = mix(dark, line, 0.5);
    if (y === H - 1) col = line;                       // eave shadow
    if (x < 2) col = sh(col, x === 0 ? -34 : -18);     // gable ends
    if (x >= W - 2) col = sh(col, x === W - 1 ? -40 : -24);
    f(x / 2, y / 2, col);
  }
  // a stone chimney on the upper slope: stones and mortar, a dark flue, a shadow down-right (smoke rises from here)
  const [chx, chy] = chimneyAt(L, D);
  if (D >= 8) {
    g.fillStyle = css(line); g.fillRect(chx + 2, chy + 0.5, 0.5, 2); g.fillRect(chx + 0.5, chy + 2, 2, 0.5);
    g.fillStyle = css(mix(line, dark, 0.5)); g.fillRect(chx + 2.5, chy + 1, 0.5, 1.5); g.fillRect(chx + 1, chy + 2.5, 1.5, 0.5);
    const st = ['#b3aa96', '#a39a88', '#8a8170', '#7c7362'];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      let col = st[Math.min(3, ((x + y) >> 1) + (hh(x + 40, y) > 0.7 ? 1 : 0))];
      if (x === 3 || y === 3 || (y === 2 && x === 1)) col = '#6c6354';
      f(chx + x / 2, chy + y / 2, col);
    }
    g.fillStyle = '#2a211a'; g.fillRect(chx + 0.5, chy + 0.5, 1, 1);
    f(chx + 0.5, chy + 0.5, '#3a2f26');
  }
  // the wall strip under the eave: pale daub between timber posts, a door and small windows
  const WALL = hex('#ddcba1'), WALL_L = hex('#e6d6ae'), WALL_D = hex('#b49f74'), POST = '#6e5a3e';
  for (let y = 0; y < 4; y++) for (let x = 0; x < W; x++) {
    let col = y === 0 ? sh(WALL_D, -20) : y === 3 ? WALL_D : y === 1 ? WALL_L : WALL;
    if (y > 0 && y < 3 && hh(x, y + 90) < 0.12) col = sh(col, -10);
    if (x < 2 || x >= W - 2) col = sh(WALL_D, -10);
    f(x / 2, D + y / 2, col);
  }
  if (L >= 8) for (let x = 6; x < W - 4; x += 8) { g.fillStyle = POST; g.fillRect(x / 2, D + 0.5, 0.5, 1.5); }
  const dx = Math.floor(L / 2);
  if (L >= 10) {
    g.fillStyle = '#3a2716'; g.fillRect(dx, D + 0.5, 1, 1.5);
    g.fillStyle = '#5a3f26'; g.fillRect(dx, D + 0.5, 0.5, 1.5);
    f(dx + 0.5, D + 1, '#4a321e');
  }
  if (L >= 12) for (const wx of [2, L - 4]) {
    g.fillStyle = '#7d6a4c'; g.fillRect(wx + 0.5, D + 0.5, 1.5, 1);
    g.fillStyle = '#3a3026'; g.fillRect(wx + 1, D + 0.5, 0.5, 1); f(wx + 0.5, D + 1, '#2e2820');
  }
  return c;
}

const TREES = [
  { r: 5.4, kind: 'oak', c: ['#2c4326', '#456538', '#587a43', '#748f50', '#8ea35e'] },
  { r: 4.4, kind: 'oak', c: ['#2c4126', '#43633a', '#557743', '#6c8a4c', '#859d58'] },
  { r: 6.0, kind: 'pine', c: ['#1f3322', '#2c4630', '#385739', '#4a6b45', '#5d7d50'] },
  { r: 3.8, kind: 'birch', c: ['#3a4f2c', '#5a7845', '#6e8d50', '#88a35e', '#a3b66d'] },
];
export const TREE_SUBS = 3;

// A tree from above, lit from the upper left. Oaks are lumpy clusters of rounded crowns, pines a dark
// many-pointed star, birches small and pale. sub picks one of a few shapes of each kind.
export function drawTree(v, sub = 0) {
  const t = TREES[v], r = t.r, S = Math.ceil(r * 2) + 7, cx = S / 2 - 1.5, cy = S / 2 - 1.5;
  const [c, g] = canvas(S, S);
  const put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  const C = t.c.map(hex), rng = makeRng(v * 17 + sub * 5 + 1);
  // in-between tones of the crown palette, so the fine grain has steps to fall on
  const T = [];
  for (let k = 0; k < C.length; k++) { T.push(C[k]); if (k < C.length - 1) T.push(C[k].map((q, i) => (q + C[k + 1][i]) >> 1)); }
  // the crown as a set of round lobes
  const lobes = [[0, 0, r * 0.78]];
  if (t.kind !== 'pine') {
    const n = t.kind === 'birch' ? 3 : 4 + (sub % 2), a0 = rng.range(0, 6.28);
    for (let k = 0; k < n; k++) { const a = a0 + k * 6.28 / n + rng.range(-0.4, 0.4); lobes.push([Math.cos(a) * r * 0.46, Math.sin(a) * r * 0.46, r * rng.range(0.42, 0.56)]); }
  }
  const spikes = 7 + sub * 2, ph = rng.range(0, 6.28);
  const inside = (x, y) => {
    const dx = x - cx, dy = y - cy;
    if (t.kind === 'pine') { const a = Math.atan2(dy, dx); return Math.hypot(dx, dy) < r * (0.8 + 0.2 * Math.cos(spikes * a + ph)); }
    return lobes.some(([lx, ly, lr]) => Math.hypot(dx - lx, dy - ly) < lr);
  };
  const F = S * 2;
  // shadow down-right in two steps: a faint fine rim and a denser core
  for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
    const X = x / 2 + 0.25, Y = y / 2 + 0.25;
    const core = inside(X - 2, Y - 2.5) || inside(X - 1.5, Y - 1.5);
    if (core) f(x / 2, y / 2, 'rgba(20,30,15,0.40)');
    else if (inside(X - 2.5, Y - 3) || inside(X - 1.5, Y - 2) || inside(X - 2, Y - 1.5)) f(x / 2, y / 2, 'rgba(20,30,15,0.2)');
  }
  const salt = v * 7 + sub * 3;
  for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
    const X = x / 2 + 0.25, Y = y / 2 + 0.25;
    if (!inside(X, Y)) continue;
    const e = 0.5, edge = !inside(X - e, Y) || !inside(X + e, Y) || !inside(X, Y - e) || !inside(X, Y + e);
    const dx = X - cx, dy = Y - cy;
    let l;
    if (t.kind === 'pine') {
      const d = Math.hypot(dx, dy) / r, a = Math.atan2(dy, dx);
      l = -(dx + dy) / r * 0.9 + (1 - d) * 0.9 - 0.3;           // a raised cone: light on its upper-left side
      const sp = ((a * spikes / 6.28 + 10) % 1);
      if (sp < 0.2) l -= 0.4;                                      // dark lines between the boughs
      else if (sp < 0.45) l += 0.12;                               // each bough's lit side
      // bough layers: rings of needles, each with a lit outer lip and a dark step under it
      const ring = (d * 3.2 + sp * 0.3) % 1;
      if (ring < 0.2) l -= 0.45; else if (ring > 0.72) l += 0.25;
      l += (hash(x >> 1, y, salt) - 0.5) * 0.25;
    } else {
      // light from the lobe this pixel sits highest on
      let best = -9, bl = lobes[0];
      for (const lb of lobes) { const q = lb[2] - Math.hypot(dx - lb[0], dy - lb[1]); if (q > best) { best = q; bl = lb; } }
      const ux = (dx - bl[0]) / bl[2], uy = (dy - bl[1]) / bl[2];
      l = -(ux + uy) * 0.75 + (bl === lobes[0] ? 0 : 0.1);
      // leaf clusters: small staggered blobs of 3x3 fine pixels, each lit at its upper left and shaded below right
      const row = Math.floor(y / 3), cxl = Math.floor((x + (row % 2) * 1.5) / 3);
      const i = (x + (row % 2) * 1.5) - cxl * 3, j = y - row * 3;
      l += (hash(cxl, row, salt) - 0.5) * 0.5;
      if (i < 1 && j < 1) l += 0.28; else if (i >= 2 && j >= 2) l -= 0.32; else if (i + j >= 3) l -= 0.12;
    }
    let k = l > 0.95 ? 8 : l > 0.7 ? 7 : l > 0.45 ? 6 : l > 0.2 ? 5 : l > -0.05 ? 4 : l > -0.35 ? 3 : l > -0.65 ? 2 : 1;
    if (edge) k = Math.min(k, l > 0.6 && dx + dy < 0 ? 3 : 1);   // a darker rim, lighter on the sunlit side
    f(x / 2, y / 2, T[k]);
  }
  if (t.kind === 'birch') {  // glimpses of pale bark
    const bx = Math.round(cx) + 2, by = Math.round(cy) + 2;
    f(bx, by, '#d8d2bf'); f(bx + 0.5, by, '#b8b2a0'); f(bx, by + 0.5, '#3a3a30');
  }
  return c;
}

// The windmill from above: a round tower under its cap. The sails turn in an upright wheel on the cap's
// south side, so from above they show edge-on (see drawSailBlade), and their shadow turns on the ground.
export function drawWindmillBody() {
  const S = 16, [c, g] = canvas(S, S), put = painter(g);
  windmillCap((fx, fy, col, a) => { g.globalAlpha = a; put(7 + fx / RES, 7 + fy / RES, col, 1 / RES); });
  g.globalAlpha = 1;
  return c;
}
// The windmill's round cap and its shadow, fine pixel by fine pixel about the cap's middle: F(dx, dy, colour, alpha),
// dx and dy in fine pixels. Shared by the farm village's windmill and every mill raised after.
function windmillCap(F) {
  const r = 6;
  const body = hex('#8c4a30'), lit = hex('#a85f3c'), hi = hex('#b86c46'), dk = hex('#4e2818'), mid = hex('#7a4028');
  const at = q => q / RES + 0.25;
  for (let y = -r * RES; y < (r + 4) * RES; y++) for (let x = -r * RES; x < (r + 4) * RES; x++) {
    const d = Math.hypot(at(x) - 2, at(y) - 2);
    if (d < r) F(x, y, [25, 20, 10], d > r - 0.6 ? 0.25 : 0.45);
  }
  for (let y = -r * RES; y < r * RES; y++) for (let x = -r * RES; x < r * RES; x++) {
    const dx = at(x), dy = at(y), d = Math.hypot(dx, dy);
    if (d >= r) continue;
    const l = -(dx + dy) / r;
    // the cap's boards run round it in rings, with a seam every few
    let col = l > 0.55 ? hi : l > 0.15 ? lit : l > -0.45 ? body : mid;
    const a = Math.atan2(dy, dx);
    if (((a * 16 / 6.28) + 20) % 1 < 0.12 && d > 2.8) col = col.map(q => q - 14);
    if (d > r - 0.5) col = dk; else if (d > r - 1) col = mid.map(q => q - 12);
    if (d < 2.6) col = hex('#6e3a24');
    if (d < 2.6 && d > 2.1) col = hex('#5a2e1c');
    if (d < 1) col = hex('#4a2616');
    F(x, y, col, 1);
  }
}
// Where the sails' hub sits from the middle of a windmill's cap (on its south rim), in world pixels.
export const SAIL_HUB = [1, 6];

// One sail seen from above, lying along +x from the hub: the stock (a dark line) and the cloth beside it.
export function drawSailBlade() {
  const [c, g] = canvas(20, 5);
  g.fillStyle = '#5b4632'; g.fillRect(0, 2, 20, 1);
  g.fillStyle = '#76604a'; g.fillRect(0, 2, 20, 0.5);
  g.fillStyle = '#e6dbbf'; g.fillRect(3, 0, 16, 2);
  g.fillStyle = '#efe6cd'; g.fillRect(3, 0.5, 16, 0.5);
  g.fillStyle = '#cfc2a0'; for (let x = 5; x < 19; x += 2) g.fillRect(x, 0.5, 0.5, 1.5);
  g.fillStyle = '#5b4632'; g.fillRect(3, 0, 16, 0.5); g.fillRect(18.5, 0, 0.5, 3);
  return c;
}

export function drawSails() {
  const S = 40, [c, g] = canvas(S, S), m = S / 2;
  const frame = '#5b4632', frameL = '#76604a', cloth = '#e6dbbf', clothL = '#efe6cd', cloth2 = '#cfc2a0';
  for (let k = 0; k < 4; k++) {
    g.save(); g.translate(m, m); g.rotate(k * Math.PI / 2);
    g.fillStyle = frame; g.fillRect(-1, -m + 1, 2, m - 1);
    g.fillStyle = frameL; g.fillRect(-1, -m + 1, 0.5, m - 1);
    g.fillStyle = cloth; g.fillRect(1, -m + 2, 4, m - 6);
    g.fillStyle = clothL; g.fillRect(1, -m + 2, 1, m - 6);
    g.fillStyle = cloth2; for (let y = -m + 4; y < -4; y += 2) g.fillRect(1, y, 4, 0.5);
    g.fillStyle = frame; for (let y = -m + 4; y < -4; y += 4) g.fillRect(1, y, 4, 0.5);
    g.fillStyle = frame; g.fillRect(5, -m + 2, 0.5, m - 6);
    g.restore();
  }
  g.fillStyle = '#3e2a1a'; g.fillRect(m - 2, m - 2, 4, 4);
  g.fillStyle = '#5a4028'; g.fillRect(m - 1.5, m - 1.5, 2, 1); g.fillRect(m - 1.5, m - 1.5, 1, 2);
  g.fillStyle = '#2a1c10'; g.fillRect(m - 0.5, m - 0.5, 1, 1);
  return c;
}

export function drawDock(len) {
  const W = 12, [c, g] = canvas(len + 2, W + 3), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  const top = 1;
  g.fillStyle = 'rgba(20,30,50,0.25)'; g.fillRect(2.5, top + 2.5, len, W);
  g.fillStyle = 'rgba(20,30,50,0.2)'; g.fillRect(2, top + 2, len, W);
  for (let x = 0; x < len * 2; x++) {
    const plank = Math.floor(x / 6), px = x % 6;
    for (let y = 0; y < W * 2; y++) {
      let col = (plank % 2) ? '#8d6a43' : '#9a7549';
      if (px === 0) col = (plank % 2) ? '#9a7752' : '#a6825a';                 // the lit edge of each plank
      if (px === 4) col = '#6e5032';
      if (px === 5) col = '#5e4429';                                          // the gap between planks
      else if (hash(plank, y >> 2, len) < 0.12 && px > 0 && px < 4) col = '#7d5d3a'; // grain and knots
      if (px === 2 && ((y + plank * 5) % 11 === 0)) col = '#3b2a18';           // nail heads
      if (y < 2 || y >= W * 2 - 2) col = y === 0 || y === W * 2 - 1 ? '#4f3822' : '#5e4429';
      f(x / 2, top + y / 2, col);
    }
  }
  for (const px of [0, len - 2, Math.floor(len / 2)]) for (const py of [top - 1, top + W - 1]) {
    g.fillStyle = '#3b2a18'; g.fillRect(px, py, 2, 2);
    g.fillStyle = '#5a4128'; g.fillRect(px, py, 1, 0.5); g.fillRect(px, py, 0.5, 1);
  }
  // Crates and barrels.
  const crate = (x, y) => {
    g.fillStyle = 'rgba(20,20,10,0.3)'; g.fillRect(x + 1, y + 1, 5, 5);
    g.fillStyle = '#3b2a18'; g.fillRect(x, y, 5, 5); g.fillStyle = '#b08a55'; g.fillRect(x + 0.5, y + 0.5, 4, 4);
    g.fillStyle = '#c49c64'; g.fillRect(x + 0.5, y + 0.5, 4, 0.5); g.fillRect(x + 0.5, y + 0.5, 0.5, 4);
    g.fillStyle = '#8a6a40'; g.fillRect(x + 0.5, y + 2.25, 4, 0.5); g.fillRect(x + 4, y + 0.5, 0.5, 4);
    put(x + 2, y + 2, '#6d5030', 0.5);
  };
  const barrel = (x, y) => {
    g.fillStyle = 'rgba(20,20,10,0.3)'; g.fillRect(x + 1.5, y + 1, 4, 5);
    g.fillStyle = '#3b2a18'; g.fillRect(x + 1, y, 3, 5); g.fillRect(x, y + 1, 5, 3);
    g.fillStyle = '#8a5a34'; g.fillRect(x + 1, y + 0.5, 3, 4); g.fillRect(x + 0.5, y + 1, 4, 3);
    g.fillStyle = '#a8754a'; g.fillRect(x + 1, y + 1, 1.5, 1);
    g.fillStyle = '#4a3420'; g.fillRect(x + 0.5, y + 2.5, 4, 0.5);
    put(x + 2.5, y + 2, '#5a3a20', 0.5);
  };
  crate(6, top + 2); crate(11, top + 4); barrel(18, top + 2); barrel(len - 10, top + 5);
  return c;
}

export function drawBoat() {
  const L = 24, H = 10, [c, g] = canvas(L + 2, H + 2), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  const inside = (x, y) => {
    const t = x / (L - 1); // 0 stern .. 1 bow
    const half = (H / 2) * (t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35 * 0.95);
    return Math.abs(y + 0.5 - H / 2) < half;
  };
  const inF = (x, y) => inside(x / 2 - 0.25, y / 2 - 0.25);
  for (let y = 0; y < H * 2; y++) for (let x = 0; x < L * 2; x++) {
    if (inF(x, y)) f(x / 2 + 2, y / 2 + 2, 'rgba(15,30,55,0.4)');
    else if (inF(x - 1, y - 1)) f(x / 2 + 2, y / 2 + 2, 'rgba(15,30,55,0.2)');
  }
  for (let y = 0; y < H * 2; y++) for (let x = 0; x < L * 2; x++) {
    if (!inF(x, y)) continue;
    const e1 = !inF(x - 1, y) || !inF(x + 1, y) || !inF(x, y - 1) || !inF(x, y + 1);
    const e2 = !e1 && (!inF(x - 2, y) || !inF(x + 2, y) || !inF(x, y - 2) || !inF(x, y + 2));
    let col;
    if (e1) col = y < H ? '#4f3720' : '#3f2b18';                     // the gunwale, darker on the shaded side
    else if (e2) col = y < H ? '#b08258' : '#9a7048';                // its lit inner lip
    else {
      col = (y >> 1) % 2 ? '#6e4c2c' : '#76522f';                      // strakes of the floor
      if (y % 4 === 3) col = '#5e4024';
      if (x === 14 || x === 26) col = '#a47a4e';                      // thwarts
      if (x === 15 || x === 27) col = '#7a5634';
    }
    f(x / 2, y / 2, col);
  }
  put(10, 4, '#2a1c10'); put(10, 5, '#2a1c10'); put(10, 4, '#4a3420', 0.5);
  return c;
}

// Fields as a see-through overlay the size of the map. Each plot is drawn as one piece of
// ploughland: long strips of slightly different tones running along the nearest road, a ragged
// hedgerow round the outside, a strip of grass between neighbours, now and then a bush in the hedge.
// Drawn per fine pixel (RES per world pixel): furrows and crop rows are lit on the side facing the
// upper left and shadowed on the other; the hedge is leafy clumps that cast a little shade down-right.
export const FIELD_PAL = [
  { t: ['#6f5a39', '#675335', '#76603e'], row: '#4e3e28', fleck: '#7f8f4a', hi: '#9aa95c' },    // spring: dark earth, first green
  { t: ['#7c8949', '#748247', '#838e4f'], row: '#5d6a39', fleck: '#8e9a58', hi: '#b4a95c' },    // summer: green wheat, heads turning gold
  // autumn: ripe wheat, warm gold (the autumn ground tint in seasons.js warms it further), with stooks
  { t: ['#d2bb5c', '#cab255', '#d8c266'], row: '#97793a', fleck: '#8a7140', hi: '#ead68c' },
  { t: ['#a39474', '#9b8c6c', '#a99a7b'], row: '#887a5a', fleck: '#c3b693', hi: '#857458' },    // winter: stubble, bare earth
];
const STUBBLE = hex('#c8b885'), STUBBLE_D = hex('#a89769'); // reaped strips in autumn
const HEDGE = ['#5c6a3a', '#54623a', '#66733f', '#75823f', '#46542f'].map(hex); // mid, mid, mid, lit, underside
const BUSH = ['#3f4f2c', '#4b5c32', '#6c7c46', '#7c8a4c'].map(hex);            // rim, body, lit, top light
const hash = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// opts.iso: for the isometric view, the crop rows run straight along a tile axis (every 2 world px, so they
// stay clean lines on the diamond) and are shaded as ridges lit from the screen's left (world west and south).
export function drawFields(world, plots, season, c0, territory, coppices, pastures, opts = {}) {
  const iso = !!opts.iso;
  const c = c0 || canvas(SIZE, SIZE)[0];
  const g = c.getContext('2d');
  g.clearRect(0, 0, SIZE, SIZE);
  if (territory) drawTerritory(g, world, territory.x, territory.y, territory.r);
  if (!plots.length && !(coppices && coppices.length) && !(pastures && pastures.length)) return c;
  const R = RES, W = SIZE * R, F = TILE * R, img = g.getImageData(0, 0, W, W), d = img.data;
  const pal = FIELD_PAL[season], tones = pal.t.map(hex), row = hex(pal.row), fleck = hex(pal.fleck), hi = hex(pal.hi);
  const put = (i, r, gg, b, a = 255) => { d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a; };
  const shade = (i, f) => { d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; };
  const bushes = [], stooks = new Map(), plants = [];
  const wobT = new Float32Array(W + 240 * R + 2);
  for (const p of plots) {
    const own = new Set(p.tiles), ca = Math.cos(p.ang), sa = Math.sin(p.ang);
    const shift = Math.round((hash(p.id, 7) - 0.5) * 14);       // each plot a shade apart
    const ph = hash(p.id, 3) * 6.28;
    // a gentle wander, tabled per fine pixel: wobT[k] is the margin at world coordinate (k + 0.5) / R
    for (let k = 0; k < wobT.length; k++) { const t = (k + 0.5) / R; wobT[k] = 2.1 + 0.8 * Math.sin(t * 0.21 + ph) + 0.45 * Math.sin(t * 0.53 + ph * 2); }
    const lowLit = ca - sa > 0;   // which side of a ridge faces the upper left
    const reapedP = hash(p.id, 9) * 0.3 + 0.3;
    const alongX = Math.abs(ca) >= Math.abs(sa);   // iso: rows along tile x (else along tile y)
    for (const tile of p.tiles) {
      const tx = tile % N, ty = Math.floor(tile / N), X = tx * TILE, Y = ty * TILE;
      const oL = !own.has(tile - 1) || tx === 0, oR = !own.has(tile + 1) || tx === N - 1, oU = !own.has(tile - N), oD = !own.has(tile + N);
      for (let fy = 0; fy < F; fy++) {
        const FY = Y * R + fy, wy = (FY + 0.5) / R, y = wy - Y;
        for (let fx = 0; fx < F; fx++) {
          const FX = X * R + fx, wx = (FX + 0.5) / R, x = wx - X;
          // how far inside the plot's outer edge this pixel lies, against a wobbling margin
          let inX = Infinity, inY = Infinity, sx = 0, sy = 0;
          if (oL) { inX = x - wobT[FY]; sx = 1; }
          if (oR) { const q = TILE - x - wobT[FY + 40 * R]; if (q < inX) { inX = q; sx = -1; } }
          if (oU) { inY = y - wobT[FX + 80 * R]; sy = 1; }
          if (oD) { const q = TILE - y - wobT[FX + 120 * R]; if (q < inY) { inY = q; sy = -1; } }
          let inside = Math.min(inX, inY);
          if (inX < 4 && inY < 4) inside = 4 - Math.hypot(4 - Math.max(inX, -4), 4 - Math.max(inY, -4)); // round the corners
          if (inside < 0) continue;
          const i = (FY * W + FX) * 4;
          if (inside < 1.4) { // hedgerow: offset clumps of leaves, lit top-left, dark beneath
            if (inside < 0.45 && hash(FX, FY, 31) < 0.35) continue; // ragged outer edge
            const cy = Math.floor(FY / 3), ox = Math.floor(hash(cy, 11, p.id) * 3), cx = Math.floor((FX + ox) / 3);
            const lx = FX + ox - cx * 3, ly = FY - cy * 3, s = lx + ly + (hash(cx, cy, 13) < 0.35 ? 1 : 0);
            const col = inside < 0.45 || s >= 4 ? HEDGE[4] : s <= 1 ? (hash(cx, cy, 17) < 0.5 ? HEDGE[3] : HEDGE[2]) : s === 2 ? HEDGE[hash(cx, cy, 19) < 0.5 ? 0 : 2] : HEDGE[1];
            put(i, col[0], col[1], col[2], 235);
            if (hash(Math.floor(wx / 4), Math.floor(wy / 4), p.id) < 0.05 && hash(FX, FY) < 0.02) bushes.push([FX, FY]);
            continue;
          }
          if (iso) { isoCrop(d, i, p, alongX, wx, wy, FX, FY, season, tones, row, fleck, hi, shift, reapedP, inside, stooks, plants);
            if (inside < 2.3 && ((inX <= inY && sx > 0) || (inY < inX && sy > 0) || (inX < 2 && sx > 0) || (inY < 2 && sy > 0))) shade(i, inside < 1.8 ? 0.76 : 0.87);
            continue; }
          const v = -wx * sa + wy * ca, u = wx * ca + wy * sa;   // across and along the strips
          const strip = Math.floor(v / 6), wf = Math.floor((v - strip * 6) * R); // fine pixel across the strip, 0..11
          const vf = Math.floor(v * R), uf = Math.floor(u * R);
          const base = tones[Math.floor(hash(strip, p.id) * 3)];
          let r = base[0] + shift, gg = base[1] + shift, b = base[2] + shift, k;
          const n = hash(FX, FY, 5);
          if (season === 0) {        // furrows: lit ridge, flank, shadowed flank, trough; shoots along the ridges
            k = ((vf % 4) + 4) % 4; if (!lowLit) k = 3 - k;
            if (wf < 2) { r = row[0] + shift; gg = row[1] + shift; b = row[2] + shift; }
            else if (k === 0) { r += 15; gg += 13; b += 9; }
            else if (k === 2) { r -= 10; gg -= 9; b -= 7; }
            else if (k === 3) { r = row[0] + shift + 6; gg = row[1] + shift + 5; b = row[2] + shift + 4; }
            if (wf >= 2 && k === 1 && (uf % 3 === 0) && hash(uf, vf >> 2, p.id) < 0.7) { const c2 = hash(uf, vf, 2) < 0.35 ? hi : fleck; r = c2[0]; gg = c2[1]; b = c2[2]; }
            else if (n < 0.02) { r += 6; gg += 5; b += 4; }
          } else if (season === 1) { // wheat in rows: lit tops, body, dark gap; a little grain along each row
            k = ((vf % 3) + 3) % 3; if (!lowLit) k = 2 - k;
            const t = (hash(uf >> 1, vf, p.id) - 0.5) * 8;
            if (wf < 1) { r = row[0] + shift; gg = row[1] + shift; b = row[2] + shift; }
            else if (k === 0) { r += 10 + t; gg += 10 + t; b += 5 + t; if (n < 0.06) { r = hi[0]; gg = hi[1]; b = hi[2]; } }
            else if (k === 1) { r += t * 0.5; gg += t * 0.5; b += t * 0.5; }
            else { r -= 13; gg -= 12; b -= 8; }
          } else if (season === 2) {
            const reaped = hash(strip, p.id, 9) < reapedP;
            k = ((vf % 3) + 3) % 3; if (!lowLit) k = 2 - k;
            if (reaped) {            // pale stubble in short lines, stooks standing down the middle
              r = STUBBLE[0] + shift; gg = STUBBLE[1] + shift; b = STUBBLE[2] + shift;
              if (k === 2 || (k === 0 && hash(uf >> 1, vf, 4) < 0.3)) { r = STUBBLE_D[0] + shift; gg = STUBBLE_D[1] + shift; b = STUBBLE_D[2] + shift; }
              if (wf === 6 && ((uf % (11 * R)) + 11 * R) % (11 * R) === 5 && inside > 2.6 && hash(strip, Math.floor(u / 11), p.id) < 0.7) stooks.set(p.id + ',' + strip + ',' + Math.floor(u / 11), [FX, FY]);
            } else if (wf < 1) { r = row[0] + shift; gg = row[1] + shift; b = row[2] + shift; }
            else if (k === 0) { if (hash(uf, vf, p.id) < 0.4) { r = hi[0]; gg = hi[1]; b = hi[2]; } else { r += 8; gg += 7; b += 3; } } // heads catching the light
            else if (k === 2) { r -= 16; gg -= 15; b -= 9; }
          } else {                   // winter: stubble ends in short lines, bare earth showing through
            if (lowNoise(wx, wy, 3.5, p.id + 21) + (hash(FX >> 1, FY >> 1, 23) - 0.5) * 0.12 < 0.3) { r = hi[0] + shift; gg = hi[1] + shift; b = hi[2] + shift; if (n < 0.15) { r -= 6; gg -= 6; b -= 5; } }
            else {
              k = ((vf % 3) + 3) % 3; if (!lowLit) k = 2 - k;
              if (wf < 1) { r = row[0] + shift; gg = row[1] + shift; b = row[2] + shift; }
              else if (k === 0 && hash(uf >> 1, vf, p.id) < 0.55) { r = fleck[0]; gg = fleck[1]; b = fleck[2]; }
              else if (k === 1 && hash((uf >> 1), vf - 1, p.id) < 0.55) { r -= 9; gg -= 9; b -= 8; }
              else if (k === 2) { r -= 4; gg -= 4; b -= 3; }
            }
          }
          put(i, r, gg, b);
          // the hedge on the upper or left side throws a little shade onto the crop
          if (inside < 2.3 && ((inX <= inY && sx > 0) || (inY < inX && sy > 0) || (inX < 2 && sx > 0) || (inY < 2 && sy > 0))) shade(i, inside < 1.8 ? 0.76 : 0.87);
        }
      }
    }
  }
  if (plants.length) drawPlants(d, W, plants);
  // stooks: small sheaves, a lit side, a darker side and a tiny shadow down-right
  if (season === 2) {
    const L = hex('#e2cd88'), M = hex('#c4aa62'), D = hex('#8f7743'), Dk = hex('#6f5b33');
    const SK = [[0, -2, L], [1, -2, M], [-1, -1, L], [0, -1, L], [1, -1, M], [2, -1, D], [-1, 0, L], [0, 0, M], [1, 0, D], [2, 0, D], [0, 1, D], [1, 1, Dk]];
    const SH = [[3, -1], [3, 0], [3, 1], [2, 1], [2, 2], [1, 2], [3, 2]];
    for (const [sx, sy] of stooks.values()) {
      for (const [ox, oy] of SH) { const x = sx + ox, y = sy + oy; if (x >= 0 && y >= 0 && x < W && y < W) shade((y * W + x) * 4, 0.68); }
      for (const [ox, oy, col] of SK) { const x = sx + ox, y = sy + oy; if (x >= 0 && y >= 0 && x < W && y < W) put((y * W + x) * 4, col[0], col[1], col[2]); }
    }
  }
  // a few bushes and small trees along the hedges, with a shadow down-right
  for (const [bx, by] of bushes) {
    const rad = 4 + Math.floor(hash(bx, by, 3) * 3);
    for (let y = -rad; y <= rad + 2; y++) for (let x = -rad; x <= rad + 2; x++) {
      const X = bx + x, Y = by + y;
      if (X < 0 || Y < 0 || X >= W || Y >= W) continue;
      const i = (Y * W + X) * 4, rr = Math.hypot(x, y) + (hash(X, Y, 8) - 0.5) * 1.2;
      if (rr > rad + 0.3) { if (Math.hypot(x - 2, y - 2) <= rad + 0.3 && d[i + 3]) shade(i, 0.72); continue; }
      const t = (x + y) / rad + (hash(X >> 1, Y >> 1, 9) - 0.5) * 0.7; // lit top-left, dark beneath, leafy breakup
      const col = rr > rad - 1 ? BUSH[0] : t < -0.9 ? BUSH[3] : t < -0.2 ? BUSH[2] : t < 0.6 ? BUSH[1] : BUSH[0];
      put(i, col[0], col[1], col[2]);
    }
  }
  if (coppices) for (const cp of coppices) drawCoppice(d, W, cp, season);
  if (pastures) for (const pa of pastures) drawPasture(d, W, pa, season);
  // boundary stones (revamp land, Dustin 2026-12-04): a field someone holds has a grey stone at each outer corner
  if (opts.owned && opts.owned.size) for (const p of plots) if (opts.owned.has(String(p.id))) drawStones(d, W, p, put, shade);
  g.putImageData(img, 0, 0);
  return c;
}

// One fine pixel of crop in the iso view. Rows every 2 world px (4 fine) along one tile axis; across a row:
// trough, the face turned from the light, the crest, the face turned to it. The light comes from the screen's
// left, which is world -x (west) and +y (south): rows along x show their +y face lit, rows along y their -x face.
// A field's boundary stones: one at each outer corner of the plot, set in from the hedge, lit top-left with a shadow down-right.
const STONE_PAL = [hex('#d4d0c4'), hex('#aaa699'), hex('#85816f'), hex('#5f5c4f')];
function drawStones(d, W, p, put, shade) {
  const R = RES, own = new Set(p.tiles), r = 1.7 * R, IN = 4.2;
  for (const tile of p.tiles) {
    const tx = tile % N, ty = Math.floor(tile / N);
    for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (own.has(tile + dx) || own.has(tile + dy * N)) continue;   // only where both sides of the corner are open
      const cx = ((tx + (dx > 0 ? 1 : 0)) * TILE - dx * IN) * R, cy = ((ty + (dy > 0 ? 1 : 0)) * TILE - dy * IN) * R;
      for (let y = -r - 2; y <= r + 4; y++) for (let x = -r - 2; x <= r + 4; x++) {
        const X = Math.round(cx + x), Y = Math.round(cy + y);
        if (X < 0 || Y < 0 || X >= W || Y >= W) continue;
        const i = (Y * W + X) * 4, q = Math.hypot(x / r, y / (r * 1.25)) + (hash(X, Y, 41) - 0.5) * 0.15;
        if (q > 1) { if (Math.hypot((x - 2.5) / r, (y - 2.5) / (r * 1.25)) <= 1 && d[i + 3]) shade(i, 0.66); continue; }
        const t = (x + y) / r;
        const col = q > 0.85 ? STONE_PAL[3] : t < -0.7 ? STONE_PAL[0] : t < 0.3 ? STONE_PAL[1] : STONE_PAL[2];
        put(i, col[0], col[1], col[2]);
      }
    }
  }
}
function isoCrop(d, i, p, alongX, wx, wy, FX, FY, season, tones, row, fleck, hi, shift, reapedP, inside, stooks, plants) {
  const R = RES, v = alongX ? wy : wx, u = alongX ? wx : wy;
  const vf = Math.floor(v * R), uf = Math.floor(u * R);
  // ridges 3 world px apart; role: 0 lit face, 1 crest, 2 shaded face, 3 trough
  const PR = 3 * R, ph = ((vf % PR) + PR) % PR, q = (ph * 4 / PR) | 0;
  const k = alongX ? [3, 2, 1, 0][q] : [3, 0, 1, 2][q];
  const strip = Math.floor(v / 6);
  // dark ploughed earth in ridges, each strip a shade apart; the crop stands up out of it (plants, drawn after)
  const sh = Math.round((hash(strip, p.id) - 0.5) * 10) + shift * 0.5;
  const n = hash(FX, FY, 5);
  let c2 = k === 0 ? SOIL[2] : k === 1 ? SOIL[1] : k === 2 ? SOIL[0] : SOIL[3];
  let r = c2[0] + sh, gg = c2[1] + sh, b = c2[2] + sh;
  if (n < 0.05) { r += 10; gg += 8; b += 5; } else if (n > 0.96) { r -= 8; gg -= 7; b -= 5; }
  const reaped = season === 2 && hash(strip, p.id, 9) < reapedP;
  if (season === 3 || reaped) {
    // stubble lying pale over the earth in short lines
    if ((k === 0 || k === 1) && hash(uf >> 1, vf, 4) < (season === 3 ? 0.35 : 0.6)) { const t = k === 0 ? STUBBLE : STUBBLE_D; r = t[0] - (season === 3 ? 25 : 0); gg = t[1] - (season === 3 ? 25 : 0); b = t[2] - (season === 3 ? 22 : 0); }
    if (reaped) {
      const vm = v - strip * 6;
      if (vm >= 2.5 && vm < 3 && ((uf % (11 * R)) + 11 * R) % (11 * R) === 5 && inside > 2.6 && hash(strip, Math.floor(u / 11), p.id) < 0.7) stooks.set(p.id + ',' + strip + ',' + Math.floor(u / 11), [FX, FY]);
    }
  } else if (ph === (PR * 5 >> 3) && inside > 1.6 && ((uf + Math.floor(vf / PR) * 2) % 5 + 5) % 5 === 0) {
    // a plant on the crest: sprouts in spring, green wheat in summer, ripe gold in autumn
    const hv = hash(uf, vf, p.id + 41);
    if (season !== 0 || hv < 0.75) plants.push(FX, FY, season, hv);
  }
  d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
}
// Plants standing up on the screen: a stalk up the map's diagonal (toward the north-west, straight up on screen),
// leaves out to either side, lit on the left; ripe wheat carries a pale ear. Drawn far to near so nearer ones overlap.
const SOIL = ['#3e2a1a', '#56391f', '#6c4a2b', '#2e1f14'].map(hex);
const CROP = [
  ['#4f7a2a', '#6a9a36', '#8cbc4a', '#a8d060'],          // spring shoots: dark, mid, lit, tip
  ['#2f561c', '#426c24', '#5a862f', '#76a040'],          // summer wheat
  ['#8a6420', '#b8902f', '#d9b44a', '#f0d77e'],          // ripe gold
].map(p => p.map(hex));
function drawPlants(d, W, plants) {
  // on the screen's pixel grid, as the grass tufts: column X = fx - fy, row Y = (fx + fy) / 2
  const at = (X, Y) => { const r = 2 * Y + (X & 1), fx = (r + X) >> 1, fy = (r - X) >> 1; return fx < 0 || fy < 0 || fx >= W || fy >= W ? -1 : (fy * W + fx) * 4; };
  const n = plants.length / 4, order = new Int32Array(n);
  for (let k = 0; k < n; k++) order[k] = k;
  order.sort((a, b) => (plants[a * 4] + plants[a * 4 + 1]) - (plants[b * 4] + plants[b * 4 + 1]));
  const put = (X, Y, c) => { const i = at(X, Y); if (i < 0 || !d[i + 3]) return; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; };
  const shade = (X, Y, f) => { const i = at(X, Y); if (i < 0 || !d[i + 3]) return; d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; };
  for (const k of order) {
    const FX = plants[k * 4], FY = plants[k * 4 + 1], season = plants[k * 4 + 2], hv = plants[k * 4 + 3];
    const X = FX - FY, Y = (FX + FY) >> 1, C = CROP[season];
    const h = season === 0 ? 2 + (hv < 0.4 ? 1 : 0) : season === 1 ? 6 + ((hv * 3) | 0) : 8 + ((hv * 3) | 0);
    // its shadow on the earth, down and to the right
    shade(X, Y + 1, 0.72); shade(X + 1, Y + 1, 0.72); shade(X + 2, Y + 1, 0.8); shade(X + 1, Y, 0.8);
    if (season === 0) {
      // a sprout: two leaves in a V
      put(X, Y, C[1]); put(X - 1, Y - 1, C[2]); put(X + 1, Y - 1, C[1]); if (h > 2) { put(X - 1, Y - 2, C[3]); put(X + 1, Y - 2, C[2]); }
      continue;
    }
    const lean = hv < 0.3 ? -1 : hv > 0.75 ? 1 : 0;       // a stalk bends a little near the top
    for (let t = 0; t < h; t++) {
      const x = X + (t > h * 0.6 ? lean : 0), y = Y - t;
      put(x, y, t === 0 ? C[0] : C[1]);
      put(x - 1, y, t < h - 2 ? C[2] : C[1]);             // a second stalk beside it, lit (the light is from the west)
      // leaves, left lit and right dark, by turns up the stalk
      if (t > 0 && t < h - 3 && (t + ((hv * 4) | 0)) % 3 === 0) { if (t & 1) { put(x - 2, y - 1, C[2]); put(x - 3, y - 2, C[3]); } else { put(x + 1, y - 1, C[0]); put(x + 2, y - 2, C[1]); } }
    }
    const tx = X + lean, ty = Y - h + 1;
    if (season === 2) {
      // the ear: a plump head of grain, lit on the left, bending
      for (let e = 0; e < 4; e++) { put(tx - 1, ty - e, C[3]); put(tx, ty - e, C[2]); put(tx + 1, ty - e + 1, e < 2 ? C[1] : C[2]); }
      put(tx - 1 + lean, ty - 4, C[3]);
    } else { put(tx, ty, C[3]); put(tx - 1, ty, C[3]); }
  }
}

// Coppice: low stools of hazel and willow in loose rows along the plot's lie, each tile at its own growth.
// Leaves by season: [shadow, body, lit, top light]; winter is bare twigs.
const COP_LEAF = [
  ['#3e5129', '#55692f', '#6f833a', '#8d9e4b'],   // spring
  ['#3a4c27', '#4e632d', '#667b36', '#7f9244'],   // summer
  ['#4f4a2a', '#6b6131', '#8a7a3c', '#a5904a'],   // autumn
].map(p => p.map(hex));
const COP_TWIG = ['#4a4038', '#62574b', '#7a6e5f', '#938672'].map(hex);
const COP_EARTH = [hex('#4c3f2c'), hex('#574833'), hex('#3f3424')];
const COP_GRASS = [hex('#5d6b36'), hex('#6e7c40'), hex('#4f5c2f')];
const COP_CUT = hex('#d4c296'), COP_BARK = hex('#6a5640');
function drawCoppice(d, W, cp, season) {
  const R = RES, F = TILE * R, own = new Map(cp.tiles.map((t, i) => [t, i]));
  const ca = Math.cos(cp.ang), sa = Math.sin(cp.ang), wild = cp.tended < 0.5;
  const set = (FX, FY, col, a = 255) => { if (FX < 0 || FY < 0 || FX >= W || FY >= W) return; const i = (FY * W + FX) * 4;
    if (a < 255 && d[i + 3]) { const t = a / 255; d[i] += (col[0] - d[i]) * t; d[i + 1] += (col[1] - d[i + 1]) * t; d[i + 2] += (col[2] - d[i + 2]) * t; }
    else { d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255; } };
  const shade = (FX, FY, f) => { if (FX < 0 || FY < 0 || FX >= W || FY >= W) return; const i = (FY * W + FX) * 4; if (!d[i + 3]) return; d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; };
  // how far in from the coppice's outer edge, in world pixels, with a little wander
  const edgeIn = (wx, wy) => {
    const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE), x = wx - tx * TILE, y = wy - ty * TILE, t = ty * N + tx;
    let m = Infinity;
    if (!own.has(t - 1) || tx === 0) m = Math.min(m, x); if (!own.has(t + 1) || tx === N - 1) m = Math.min(m, TILE - x);
    if (!own.has(t - N)) m = Math.min(m, y); if (!own.has(t + N)) m = Math.min(m, TILE - y);
    return m - 1.2 - 0.6 * Math.sin(wx * 0.37 + wy * 0.23 + cp.id);
  };
  const stage = i => cp.planted < 1 ? (i / cp.tiles.length < cp.planted ? -1 : -2) : cp.ages[i];
  // the ground: dug earth while planting, dark leaf-litter under the stools, grass and bramble creeping in when left
  for (const tile of cp.tiles) {
    const i = own.get(tile), a = stage(i), X = (tile % N) * TILE, Y = Math.floor(tile / N) * TILE;
    for (let fy = 0; fy < F; fy++) for (let fx = 0; fx < F; fx++) {
      const FX = X * R + fx, FY = Y * R + fy, wx = (FX + 0.5) / R, wy = (FY + 0.5) / R, e = edgeIn(wx, wy);
      if (e < 0) continue;
      const v = -wx * sa + wy * ca, n = hash(FX, FY, 41);
      let col = COP_EARTH[n < 0.5 ? 0 : n < 0.8 ? 1 : 2];
      if (a < 0) { const k = ((Math.floor(v * R) % 8) + 8) % 8; col = k < 2 ? COP_EARTH[2] : k < 5 ? hex('#6a5539') : COP_EARTH[1]; } // dug ridges
      else {
        const g = lowNoise(wx, wy, 3, cp.id + 5) + (wild ? 0.25 : 0) + (season === 3 ? -0.15 : 0) - Math.min(a, 6) * 0.03;
        if (g > 0.62 || (e < 1 && n < 0.6)) col = COP_GRASS[n < 0.5 ? 0 : n < 0.8 ? 1 : 2];
        if (season === 3 && g > 0.62) col = col.map(q => q * 0.7 + 40);
      }
      set(FX, FY, col);
    }
  }
  // stools on a lattice of rows: across every 4.5 px, along every 4 px, jittered
  const stools = [];
  for (const tile of cp.tiles) {
    const i = own.get(tile), X = (tile % N) * TILE, Y = Math.floor(tile / N) * TILE;
    const vs = [], us = [];
    for (const [cx, cy] of [[X, Y], [X + TILE, Y], [X, Y + TILE], [X + TILE, Y + TILE]]) { vs.push(-cx * sa + cy * ca); us.push(cx * ca + cy * sa); }
    for (let r = Math.floor(Math.min(...vs) / 5); r <= Math.max(...vs) / 5; r++) for (let m = Math.floor(Math.min(...us) / 4); m <= Math.max(...us) / 4; m++) {
      const off = (r % 2) * 2, u = m * 4 + off + (hash(r, m, cp.id) - 0.5) * 1.2, v = r * 5 + (hash(m, r, cp.id + 1) - 0.5) * 0.8;
      const x = u * ca - v * sa, y = u * sa + v * ca;
      if (x < X || x >= X + TILE || y < Y || y >= Y + TILE) continue;
      if (edgeIn(x, y) < 1.3) continue;
      if (hash(r, m, cp.id + 2) < 0.08) continue;   // a gap where a stool failed
      stools.push({ x, y, a: stage(i), k: hash(m, r, cp.id + 3) });
    }
  }
  stools.sort((p, q) => p.y - q.y);
  const leaf = COP_LEAF[season];
  for (const s of stools) {
    const SX = Math.round(s.x * R), SY = Math.round(s.y * R);
    if (s.a === -2) continue;
    if (s.a === -1) {  // a set slip: a short pale stick and a bud
      set(SX, SY, COP_BARK); set(SX, SY - 1, COP_CUT); if (season < 2) set(SX + 1, SY - 1, leaf[3]);
      continue;
    }
    const a = s.a, grow = Math.min(1, a / 7);
    if (a < 2) {   // a cut stool: a ring of pale cut ends on a dark crown, a few new shoots in the growing months
      set(SX, SY, COP_BARK); set(SX + 1, SY, COP_BARK); set(SX, SY + 1, COP_BARK); set(SX + 1, SY + 1, COP_EARTH[2]);
      for (const [ox, oy] of [[-1, 0], [0, -1], [1, -1], [2, 0], [1, 1], [0, 1]]) if (hash(SX + ox, SY + oy, 5) < 0.7) set(SX + ox, SY + oy, COP_CUT);
      if (season < 3 && a > 0.3) for (let k = 0; k < 3 + a * 4; k++) { const q = hash(SX, SY, k + 50) * 6.28, rr = 1.5 + hash(SX, SY, k + 60) * 1.5;
        set(SX + Math.round(Math.cos(q) * rr), SY + Math.round(Math.sin(q) * rr), season === 2 ? leaf[2] : leaf[3]); }
      continue;
    }
    // a growing stool: a round crown of shoots, wider and darker as it grows, casting shade down-right
    const rad = 1.1 + grow * 1.3 + s.k * 0.4, rf = rad * R, tall = 1 + Math.round(grow * 2);
    const lo = Math.ceil(rf + tall + 1);
    if (tall) for (let y = -lo; y <= lo; y++) for (let x = -lo; x <= lo; x++) {
      if (Math.hypot(x - tall, y - tall) <= rf && Math.hypot(x, y) > rf) shade(SX + x, SY + y, 0.72);
    }
    for (let y = -lo; y <= lo; y++) for (let x = -lo; x <= lo; x++) {
      const FX = SX + x, FY = SY + y, rr = Math.hypot(x, y) + (hash(FX, FY, 7) - 0.5) * 1.6;
      if (rr > rf) continue;
      const t = (x + y) / rf + (hash(FX >> 1, FY >> 1, 9) - 0.5) * 0.8;
      if (season === 3) {   // bare: rods fanning out from the stool, ground showing between
        const ang = Math.atan2(y, x), spoke = Math.abs(((ang * (5 + grow * 4) / 6.283 + s.k * 3) % 1 + 1) % 1 - 0.5);
        if (spoke > 0.22 + grow * 0.1 && rr > 1.5) continue;
        set(FX, FY, COP_TWIG[t < -0.5 ? 3 : t < 0.2 ? 2 : t < 0.7 ? 1 : 0]);
        continue;
      }
      const dark = grow > 0.8 ? 1 : 0;
      const col = rr > rf - 1.2 || t > 0.6 ? leaf[0] : t < -0.6 ? leaf[3 - dark] : t < 0.1 ? leaf[2 - dark] : leaf[1];
      set(FX, FY, col);
    }
    if (season === 3) { set(SX, SY, COP_BARK); set(SX + 1, SY, COP_BARK); }
  }
}

// Pasture: an even, close-cropped turf (no rows), clover and a few flowers,
// all inside a grey dry-stone wall (lit top-left, shadow down-right), with a small stone fold in one corner.
// Grass by season: [body, light, dark, track, clover].
const PAS_GRASS = [
  ['#5e8540', '#6b9248', '#507537', '#a29d70', '#78a64e'],   // spring, lush
  ['#5a7f3e', '#678b46', '#4d7036', '#a49c6c', '#73a04b'],   // summer
  ['#6f7f3a', '#7c8c42', '#616f33', '#a6996a', '#7c8c42'],   // autumn, duller
  ['#8a9868', '#9eaa7e', '#78865e', '#a8a28c', '#94a272'],   // winter, frosted turf (the winter tint cools it further)
].map(p => p.map(hex));
const PAS_FLOWER = [hex('#ece8d6'), hex('#e2cc5a')];
const PAS_WEED = [hex('#4a5a2c'), hex('#7d6a8a'), hex('#5f6e38')];
const STONE = ['#8a877c', '#7c7a71', '#96928a', '#b4b0a4', '#55524b', '#6c6a62'].map(hex); // body x3, lit, joint, shade
function drawPasture(d, W, pa, season) {
  const R = RES, F = TILE * R, own = new Set(pa.tiles), G = PAS_GRASS[season];
  const hedged = Math.max(0, Math.min(1, pa.hedged || 0)), done = hedged >= 1, wild = (pa.tended ?? 1) < 0.5;
  const set = (FX, FY, col, a = 255) => { if (FX < 0 || FY < 0 || FX >= W || FY >= W) return; const i = (FY * W + FX) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = a; };
  const shade = (FX, FY, f) => { if (FX < 0 || FY < 0 || FX >= W || FY >= W) return; const i = (FY * W + FX) * 4; if (!d[i + 3]) return; d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; };
  // the centre of the plot, for sharing out the wall as it goes up (by angle round the middle)
  let mx = 0, my = 0; for (const t of pa.tiles) { mx += (t % N) * TILE + 8; my += Math.floor(t / N) * TILE + 8; }
  mx /= pa.tiles.length; my /= pa.tiles.length;
  const a0 = hash(pa.id, 51) * 6.283;
  const wallHere = (wx, wy) => done || ((((Math.atan2(wy - my, wx - mx) - a0) / 6.283) % 1 + 1) % 1) < hedged;
  // the fold: the outer corner tile nearest the upper left
  let fold = -1, fs = 1e9;
  for (const t of pa.tiles) { const o = [t - 1, t + 1, t - N, t + N].filter(q => !own.has(q)).length; if (o >= 2) { const sc = (t % N) + Math.floor(t / N); if (sc < fs) { fs = sc; fold = t; } } }
  const wall = new Set();
  // one stone of the wall: cells of 3x2 fine pixels in courses, each stone its own grey, lit top-left, a dark joint down-right
  const stone = (FX, FY, salt) => {
    const cy = Math.floor(FY / 2), off = (cy % 2) * 1 + Math.floor(hash(cy, salt, 5) * 2), cx = Math.floor((FX + off) / 3);
    const lx = FX + off - cx * 3, ly = FY - cy * 2, h = hash(cx, cy, salt);
    if (lx === 2 && (ly === 1 || h < 0.5)) return STONE[4];
    if (ly === 1 && lx === 1) return STONE[5];
    if (lx === 0 && ly === 0) return STONE[3];
    return STONE[h < 0.4 ? 0 : h < 0.75 ? 1 : 2];
  };
  for (const tile of pa.tiles) {
    const tx = tile % N, ty = Math.floor(tile / N), X = tx * TILE, Y = ty * TILE;
    const oL = !own.has(tile - 1) || tx === 0, oR = !own.has(tile + 1) || tx === N - 1, oU = !own.has(tile - N), oD = !own.has(tile + N);
    for (let fy = 0; fy < F; fy++) for (let fx = 0; fx < F; fx++) {
      const FX = X * R + fx, FY = Y * R + fy, wx = (FX + 0.5) / R, wy = (FY + 0.5) / R, x = wx - X, y = wy - Y;
      const wob = 0.9 + 0.35 * Math.sin(wx * 0.29 + wy * 0.17 + pa.id);
      let inX = Infinity, inY = Infinity;
      if (oL) inX = x - wob; if (oR) inX = Math.min(inX, TILE - x - wob);
      if (oU) inY = y - wob; if (oD) inY = Math.min(inY, TILE - y - wob);
      let inside = Math.min(inX, inY);
      if (inX < 2 && inY < 2) inside = 2 - Math.hypot(2 - Math.max(inX, -2), 2 - Math.max(inY, -2));
      if (inside < 0) continue;
      const n = hash(FX, FY, 71);
      if (inside < 1.5) {   // the dry-stone wall, only the share built so far
        if (!wallHere(wx, wy)) continue;
        if (inside < 0.25 && hash(FX >> 1, FY >> 1, 72) < 0.5) continue;  // ragged foot
        set(FX, FY, stone(FX, FY, pa.id)); wall.add(FY * W + FX);
        continue;
      }
      if (inside < 2.1 && hash(FX >> 1, FY >> 1, 74) < 0.04 && wallHere(wx, wy)) { set(FX, FY, STONE[hash(FX, FY, 76) < 0.5 ? 2 : 3]); wall.add(FY * W + FX); continue; } // a stone fallen out of line
      if (!done) continue;   // the grass inside is the open grass until the wall is closed
      // even turf: a soft mottle, no rows
      const g = lowNoise(wx, wy, 5, pa.id + 31) + (n - 0.5) * 0.25;
      let col = g > 0.68 ? G[1] : g < 0.3 ? G[2] : G[0];
      if (n > 0.93) col = G[1];
      // clover in small patches
      if (season < 3 && lowNoise(wx, wy, 3, pa.id + 37) > 0.72 && hash(FX >> 1, FY >> 1, 78) < 0.55) col = G[4];
      if (season === 3 && n > 0.88) col = G[1].map(q => Math.min(255, q + 20));      // rime
      // a few flowers, white and yellow, in spring and summer
      if (season < 2 && hash(FX, FY, 79) < 0.006) col = PAS_FLOWER[hash(FX, FY, 80) < 0.6 ? 0 : 1];
      set(FX, FY, col);
    }
  }
  // the wall throws a little shadow down-right onto what lies beyond it
  for (const k of wall) { const FX = k % W, FY = (k - FX) / W;
    for (const [ox, oy] of [[1, 1], [1, 2], [2, 1]]) { const q = (FY + oy) * W + FX + ox; if (!wall.has(q)) shade(FX + ox, FY + oy, 0.78); } }
  // rank weeds and thistles when left untended
  if (done && wild) for (const tile of pa.tiles) for (let k = 0; k < 3; k++) {
    if (hash(tile, k, 77) < 0.45) continue;
    const SX = ((tile % N) * TILE + 3 + hash(tile, k, 78) * 10) * R | 0, SY = (Math.floor(tile / N) * TILE + 3 + hash(tile, k, 79) * 10) * R | 0;
    shade(SX + 1, SY + 1, 0.7); shade(SX + 2, SY + 1, 0.7);
    set(SX, SY, PAS_WEED[0]); set(SX + 1, SY, PAS_WEED[2]); set(SX - 1, SY, PAS_WEED[2]); set(SX, SY - 1, PAS_WEED[0]);
    if (season === 1 || season === 2) set(SX, SY - 2, PAS_WEED[1]);
  }
  // the fold: a small square pen of stone in a corner, a gap for the gate on its lower side
  if (done && fold >= 0) {
    const X = ((fold % N) * TILE + 3) * R, Y = (Math.floor(fold / N) * TILE + 3) * R, S = 6 * R;
    const pen = (FX, FY) => { const c = stone(FX, FY, pa.id + 9); set(FX, FY, c); };
    for (let k = -1; k <= S + 2; k++) { shade(X + S + 2, Y + k + 1, 0.72); shade(X + k + 1, Y + S + 2, 0.72); }
    for (let k = 0; k <= S + 1; k++) for (let w = 0; w < 2; w++) {
      if (!(k > S / 2 - 2 && k < S / 2 + 2)) pen(X + k, Y + S + w);   // the gate gap
      pen(X + k, Y + w); pen(X + w, Y + k); pen(X + S + w, Y + k);
    }
  }
}

// A hide tent seen from above: a cone of hide panels in two tones, lit from the upper left,
// pole tips standing out of the smoke hole at the top.
export function drawTent(v) {
  const S = 20, [c, g] = canvas(S, S), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  const cx = 9, cy = 10, r = 7.5;
  const hides = v ? [hex('#c4a470'), hex('#9a7a4c')] : [hex('#d0b482'), hex('#a8895a')];
  for (let y = 0; y < S * 2; y++) for (let x = 0; x < S * 2; x++) {
    const d = Math.hypot(x / 2 + 0.25 - cx - 1.5, y / 2 + 0.25 - cy - 1.5);
    if (d < r - 0.2) f(x / 2, y / 2, 'rgba(30,25,15,0.35)');
    else if (d < r + 0.5) f(x / 2, y / 2, 'rgba(30,25,15,0.18)');
  }
  // the peak sits a little up and left of the hem's centre, as a cone seen from above-front
  const px = cx - 1, py = cy - 2;
  for (let y = 0; y < S * 2; y++) for (let x = 0; x < S * 2; x++) {
    const X = x / 2 + 0.25, Y = y / 2 + 0.25;
    const dx = X - cx, dy = Y - cy, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    const ax = X - px, ay = Y - py, a = Math.atan2(ay, ax) + Math.PI;
    const panel = Math.floor(a / (Math.PI / 3));
    let col = hides[panel % 2];
    const lit = -(ax * 0.7 + ay * 0.7) / r;         // sun from the upper left
    col = col.map(q => Math.max(0, Math.min(255, Math.round(q + Math.round(lit * 4) * 10))));
    const fr = (a / (Math.PI / 3)) % 1;
    if (Math.abs(fr - 0.5) > 0.45 && Math.hypot(ax, ay) > 2) col = col.map(q => q - 38); // seams from the peak
    else if (Math.abs(fr - 0.5) > 0.4 && Math.hypot(ax, ay) > 2 && (x + y) % 3 === 0) col = col.map(q => q - 24); // stitching
    else if (hash(x >> 1, y >> 1, v + 7) < 0.06) col = col.map(q => q - 12); // marks in the hide
    if (d > r - 0.5) col = hex('#5a4128');
    else if (d > r - 1.5) col = col.map(q => q - (d > r - 1 ? 26 : 16));  // the hem, pegged down
    f(x / 2, y / 2, col);
  }
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.3; f(Math.round((cx + Math.cos(a) * (r - 0.3)) * 2) / 2, Math.round((cy + Math.sin(a) * (r - 0.3)) * 2) / 2, '#3b2a18'); } // pegs
  // pole tips crossing out of the smoke hole
  const pole = '#3f2a17', poleL = '#5a3e22', tip = '#7a5a36';
  for (const [dx, dy] of [[-1, -1], [1, -1], [0, -1], [-1, 0], [1, 0]]) {
    for (let k = 1; k <= 3; k++) { put(px - 1 + dx * k, py - 1 + dy * k, pole); f(px - 1 + dx * k, py - 1 + dy * k, poleL); }
    put(px - 1 + dx * 4, py - 1 + dy * 4, tip); f(px - 0.5 + dx * 4, py - 0.5 + dy * 4, pole);
  }
  g.fillStyle = '#2a1d12'; g.fillRect(px - 1, py - 1, 2, 2);
  g.fillStyle = '#1e140c'; g.fillRect(px - 0.5, py - 0.5, 1, 1);
  put(px, py - 1, '#4a3420', 0.5);
  return c;
}

// A fire in a ring of stones.
export function drawHearth() {
  const S = 14, [c, g] = canvas(S, S), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  for (let y = 0; y < S * 2; y++) for (let x = 0; x < S * 2; x++) {
    const X = x / 2 + 0.25 - 7, Y = y / 2 + 0.25 - 7, d = Math.hypot(X, Y);
    let col = null;
    if (d < 6.4 && d > 4.2) {
      // round stones: each a lit upper-left and a dark lower-right, mortar of earth between
      const a = Math.atan2(Y, X), k = Math.floor((a + Math.PI) / (2 * Math.PI) * 11), fa = ((a + Math.PI) / (2 * Math.PI) * 11) % 1;
      const rr = (d - 4.2) / 2.2, tone = hash(k, 3, 1);
      if (fa < 0.1 || rr < 0.1 || rr > 0.92) col = '#4e4a40';
      else {
        const l = (0.5 - fa) * 0.8 + (0.5 - rr) * 0.6 * (Y < 0 ? 1 : -1) - (X + Y) / 16;
        col = l > 0.25 ? '#aaa496' : l > -0.05 ? (tone < 0.5 ? '#9a9486' : '#8f897b') : l > -0.3 ? '#857f72' : '#6e695e';
      }
    } else if (d <= 4.2) col = d < 2.5 ? (hash(x, y, 2) < 0.15 ? '#3d3024' : '#2c2018') : (hash(x, y, 3) < 0.2 ? '#4a3c2e' : '#3d3024');
    if (col) f(x / 2, y / 2, col);
  }
  for (const [x, y] of [[5, 8], [6, 8], [7, 6], [8, 7]]) { put(x, y, '#6a4a2a'); f(x, y, '#82603a'); f(x + 0.5, y + 0.5, '#4a321c'); }
  f(6.5, 7, '#c8582a'); f(7.5, 7.5, '#8a3a20');  // embers
  return c;
}
export function drawFlame() {
  const S = 6, [c, g] = canvas(S, S), put = painter(g);
  const px = ['..o...', '.oyo..', '.oyyo.', 'ooyyoo', '.oyyo.', '..oo..'];
  px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'o') put(x, y, '#c8582a'); if (ch === 'y') put(x, y, '#f0c060'); }));
  return c;
}
export function drawSmoke() {
  const S = 10, [c, g] = canvas(S, S), put = painter(g);
  for (let y = 0; y < S * 2; y++) for (let x = 0; x < S * 2; x++) {
    const X = x / 2, Y = y / 2;
    const d = Math.min(Math.hypot(X - 3.5, Y - 5.5) / 3.5, Math.hypot(X - 6, Y - 3.5) / 3, Math.hypot(X - 2.5, Y - 6.5) / 2);
    if (d >= 1) continue;
    // puffs lit on their upper-left, a few stepped tones and alphas
    const lit = (X - 3.5) + (Y - 5) < -1.5;
    const tone = d < 0.45 ? (lit ? '236,232,220' : '226,220,206') : d < 0.75 ? '210,204,192' : '196,190,178';
    const al = d < 0.45 ? 0.6 : d < 0.75 ? 0.45 : 0.28;
    put(X, Y, `rgba(${tone},${al})`, 0.5);
  }
  return c;
}

// A drying rack: two posts, a pole, and fish (or strips of meat) hung along it.
export function drawRack(meat) {
  const [c, g] = canvas(16, 9), put = painter(g), q = 1 / RES, f = (fx, fy, col) => put(fx * q, fy * q, col, q);
  g.fillStyle = 'rgba(30,25,15,0.18)'; g.fillRect(2, 5, 14, 3.5);
  g.fillStyle = 'rgba(30,25,15,0.18)'; g.fillRect(2.5, 5.5, 13, 2);
  const POST = ['#6a4a2c', '#5a3e24', '#4a321c', '#3a2614'];
  for (const px of [0, 13]) for (let fy = 2 * RES; fy < 7 * RES; fy++) for (let i = 0; i < 2 * RES; i++) f(px * RES + i, fy, POST[Math.min(3, Math.floor(i / (2 * RES) * 4))]);
  const POLE = ['#a07a4c', '#82603a', '#6b4a2b', '#4e3620'];
  for (let fy = 0; fy < RES; fy++) for (let fx = 0; fx < 15 * RES; fx++) f(fx, 2 * RES + fy, POLE[fy]);
  for (let x = 2; x < 13; x += 2) {
    const X = x * RES, Y = 3 * RES, w = RES;
    if (meat) {
      // a strip of meat hung to smoke: dark where it is tied, red, lit on its left, a streak of fat, the end ragged
      const len = 3 * RES - (hash(x, 1, 5) * RES | 0);
      for (let fy = 0; fy < len; fy++) for (let i = 0; i < w; i++) {
        let col = fy < 2 ? '#5a2618' : i === 0 ? '#b45e42' : i === w - 1 ? '#7a3422' : fy < len * 0.5 ? '#a85238' : '#9a4a30';
        if (i === 1 && fy > RES * 0.6 && fy < RES * 1.6) col = '#d0b890';
        if (fy === len - 1 && (i + x) % 2) continue;
        f(X + i, Y + fy, col);
      }
    } else {
      // a fish hung by the tail: the tail tied to the pole, the body silver, lit on its left, darker down the back, the head at the foot
      const len = 4 * RES - (hash(x, 2, 5) * RES | 0);
      for (let fy = 0; fy < len; fy++) {
        const t = fy / len, half = t < 0.15 ? 0.5 + t * 4 : Math.min(1, 0.9 + (0.6 - Math.abs(t - 0.6)) * 0.3);
        for (let i = 0; i < w; i++) {
          const u = (i + 0.5) / w;
          if (Math.abs(u - 0.5) * 2 > half + 0.05) continue;
          let col = t < 0.12 ? '#6f7a7c' : u < 0.3 ? '#dfe5e3' : u < 0.7 ? '#b9c3c4' : '#8c979b';
          if (t > 0.86) col = u < 0.5 ? '#6a7476' : '#4e585a';                       // the head
          else if (Math.abs(t - 0.55) < 0.03) col = '#8c979b';                          // a fin line
          f(X + i, Y + fy, col);
        }
      }
      f(X + 1, Y + len - 2, '#e8ecea');                                                  // the eye catching the light
    }
  }
  return c;
}
// A net spread on the grass to dry: knotted mesh, a cork float or two at its edge.
export function drawNet() {
  const [c, g] = canvas(12, 10), put = painter(g), q = 1 / RES, f = (fx, fy, col) => put(fx * q, fy * q, col, q);
  const m = RES * 1.25;
  for (let y = 0; y < 10 * RES; y++) for (let x = 0; x < 12 * RES; x++) {
    const X = x / RES, Y = y / RES;
    const edge = Math.abs(X - 5.5) / 6 + Math.abs(Y - 4.5) / 5.5 + (hash(x >> 3, y >> 3, 7) - 0.5) * 0.08;
    if (edge >= 1.05) continue;
    const a = (x + y) % m < 1, b = (x - y + 1000) % m < 1;
    if (a && b) { f(x, y, 'rgba(46,32,20,0.95)'); f(x + 1, y + 1, 'rgba(30,25,15,0.25)'); }
    else if (a || b) f(x, y, (x + y) % 3 ? 'rgba(92,70,44,0.85)' : 'rgba(70,52,32,0.85)');
  }
  for (const [x, y] of [[0, 4], [11, 5], [5, 0]]) for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const d = Math.hypot(i - RES / 2 + 0.5, j - RES / 2 + 0.5);
    if (d > RES / 2) continue;
    f(x * RES + i, y * RES + j, i + j < RES - 1 ? '#e0d8c2' : d > RES / 2 - 1 ? '#8f8670' : '#c9c0a8');
  }
  return c;
}
// A hide pegged out to dry: the outline smoothed, the flesh side pale and lit to the upper left, the rim curling in shade,
// the line of the spine, a peg at each leg.
export function drawHide() {
  const [c, g] = canvas(10, 9), put = painter(g), q = 1 / RES, f = (fx, fy, col) => put(fx * q, fy * q, col, q);
  const rows = ['..xxxxx...', '.xxxxxxx..', 'xxxxxxxxx.', '.xxxxxxxx.', '.xxxxxxxx.', 'xxxxxxxxx.', '.xxxxxxx..', '..xxx.xx..', '..........'];
  const at = (x, y) => y >= 0 && y < 9 && x >= 0 && x < 10 && rows[y][x] === 'x';
  // how much hide about a point (0..1), from the four world px round it, so the outline runs smooth
  const cover = (X, Y) => {
    const i = Math.floor(X - 0.5), j = Math.floor(Y - 0.5), u = X - 0.5 - i, v = Y - 0.5 - j, m = (a, b) => at(a, b) ? 1 : 0;
    return m(i, j) * (1 - u) * (1 - v) + m(i + 1, j) * u * (1 - v) + m(i, j + 1) * (1 - u) * v + m(i + 1, j + 1) * u * v;
  };
  for (let y = 0; y < 9 * RES; y++) for (let x = 0; x < 10 * RES; x++) {
    const X = (x + 0.5) / RES, Y = (y + 0.5) / RES, e = cover(X, Y);
    if (e < 0.5) continue;
    let col = e < 0.62 ? (cover(X - 0.4, Y - 0.4) > e ? '#a8885a' : '#d6b88a') : (X + Y < 7 ? '#cfb080' : '#c2a274');
    if (e >= 0.62 && Math.abs(X - 4.6) < 0.2 && Y > 1.8 && Y < 6.6) col = '#b08d60';  // the spine
    else if (e >= 0.62 && hash(x >> 2, y >> 2, 4) < 0.12) col = '#b89566';
    f(x, y, col);
  }
  for (const [x, y] of [[1, 2], [8, 2], [0, 5], [8, 5], [2, 7], [7, 7]]) for (let j = 0; j < RES / 2; j++) for (let i = 0; i < RES / 2; i++) f(x * RES + i + RES / 4, y * RES + j + RES / 4, i + j === 0 ? '#6a5034' : '#3b2a18');
  return c;
}
// A fisher's hut: low and round-cornered, with a thatch or turf roof.
export function drawHut(v) {
  const L = v === 2 ? 13 : 11, D = v === 2 ? 9 : 8;
  const [c, g] = canvas(L + 3, D + 5), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  const pal = v === 1 ? ['#7d6f45', '#8f8152', '#5f5434', '#4a4128'] : ['#b39557', '#c9ab68', '#937642', '#6b5430'];
  const [base, light, dark, line] = pal.map(hex);
  const sh = (col, d) => col.map(q => Math.max(0, Math.min(255, q + d)));
  g.fillStyle = 'rgba(30,25,15,0.22)'; g.fillRect(1, 3, L + 2, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.16)'; g.fillRect(2, 3, L + 0.5, D + 1.5);
  g.fillStyle = 'rgba(30,25,15,0.2)'; g.fillRect(2, 3, L, D + 1);
  const mid = Math.floor(D / 2), W = L * 2, H = D * 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // rounded corners, cut a fine pixel deeper than before
    const cxp = x < 2 ? 2 - x : x >= W - 2 ? x - W + 3 : 0, cyp = y < 2 ? 2 - y : y >= H - 2 ? y - H + 3 : 0;
    if (cxp + cyp > 2) continue;
    const Y = y >> 1, upper = Y < mid;
    let col = upper ? base : dark;
    if (Y === mid - 1) col = light;
    if (Y === mid) col = line;
    // straw: short combed strands, lit tips on the sunny slope, dark between bundles
    const strand = hash(x, Math.floor(y / 3), v + 11);
    if (Y !== mid && Y !== mid - 1) col = sh(col, strand < 0.2 ? -16 : strand > 0.85 ? (upper ? 16 : 6) : 0);
    if (Y !== mid && y % 3 === 2 && hash(x >> 1, y, v) < 0.5) col = sh(col, -10);
    if (Y === mid - 1 && (y & 1) === 0) col = sh(light, 8);
    if (y >= H - 2 || x < 2 || x >= W - 2) col = (y === H - 1 || x === 0 || x === W - 1) ? sh(line, -8) : line;
    f(x / 2, y / 2, col);
  }
  for (let x = 1; x < L - 1; x++) { put(x, D, '#cdb98e'); put(x, D + 1, '#a8936a'); f(x, D, '#b8a47a'); f(x + 0.5, D, '#b8a47a'); }
  g.fillStyle = '#4a321e'; g.fillRect(Math.floor(L / 2), D, 1, 1.5);
  f(Math.floor(L / 2), D, '#2e2014');
  return c;
}

// The band's hunting grounds: a muted dashed bound, drawn over open land only, as on an old map.
export function drawTerritory(g, world, cx, cy, r) {
  const steps = Math.round(2 * Math.PI * r / 2);
  for (let k = 0; k < steps; k++) {
    if (k % 6 > 3) continue;
    const a = k / steps * 2 * Math.PI;
    const wob = Math.sin(a * 7) * 6 + Math.sin(a * 3 + 1) * 9;
    const x = Math.round(cx + Math.cos(a) * (r + wob)), y = Math.round(cy + Math.sin(a) * (r + wob));
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= N || ty >= N || world.tiles[ty * N + tx] !== 0) continue;
    g.fillStyle = 'rgba(92,62,34,0.5)'; g.fillRect(x, y, 2, 2);
  }
}

// --- Works on the land: deposits, quarries, pits, mines, woodcutters' camps, felled woods, big buildings ---
// All drawn into one see-through overlay the size of the map, redrawn only when something changes.

// Smooth low noise from the seeded hash, for ragged edges and stains.
function lowNoise(x, y, cell, salt) {
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const s = t => t * t * (3 - 2 * t), a = hash(i, j, salt), b = hash(i + 1, j, salt), c = hash(i, j + 1, salt), d = hash(i + 1, j + 1, salt);
  const su = s(u), sv = s(v);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

// The isometric view stands the buildings' bodies up as blocks (src/blocks.js): drawWorks then paints only what lies
// on the ground about them (yards, pits, stacks), and turns each building square to the grid as the blocks are.
let ISO_BODY = false;
export function drawWorks(world, st, year, c0, opts = {}) {
  ISO_BODY = !!opts.iso;
  const c = c0 || canvas(SIZE, SIZE)[0];
  const g = c.getContext('2d');
  g.clearRect(0, 0, SIZE, SIZE);
  // (a cleared canvas reads back as all zeros, so a fresh ImageData is the same and needs no read)
  const W = SIZE * RES, img = g.createImageData(W, W), d = img.data;
  // paint over what is already there, with alpha. put(x, y) fills a world pixel (RES x RES fine pixels);
  // put.fine(fx, fy) one fine pixel, in fine coordinates (world x RES).
  const fine = (fx, fy, col, a = 1) => {
    fx = Math.round(fx); fy = Math.round(fy);
    if (fx < 0 || fy < 0 || fx >= W || fy >= W || a <= 0) return;
    if (rec) note(fx, fy);
    const i = (fy * W + fx) * 4, da = d[i + 3] / 255, oa = a + da * (1 - a);
    for (let k = 0; k < 3; k++) d[i + k] = Math.round((col[k] * a + d[i + k] * da * (1 - a)) / (oa || 1));
    d[i + 3] = Math.round(oa * 255);
  };
  const put = (x, y, col, a = 1) => {
    x = Math.round(x) * RES; y = Math.round(y) * RES;
    for (let j = 0; j < RES; j++) for (let k = 0; k < RES; k++) fine(x + k, y + j, col, a);
  };
  put.fine = fine;
  const isWater = (x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE); return tx < 0 || ty < 0 || tx >= N || ty >= N || world.tiles[ty * N + tx] === WATER; };
  // how much of the ground about a pixel belongs to a set of tiles (0..1, smooth across tile edges)
  const coverage = (own, px, py) => {
    const fx = px / TILE - 0.5, fy = py / TILE - 0.5, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const m = (a, b) => (a >= 0 && b >= 0 && a < N && b < N && own.has(b * N + a)) ? 1 : 0;
    return m(i, j) * (1 - u) * (1 - v) + m(i + 1, j) * u * (1 - v) + m(i, j + 1) * (1 - u) * v + m(i + 1, j + 1) * u * v;
  };
  const patch = (tiles, salt, fn) => {
    const own = new Set(tiles);
    const xs = tiles.map(t => t % N), ys = tiles.map(t => Math.floor(t / N));
    const x0 = (Math.min(...xs) - 1) * TILE, x1 = (Math.max(...xs) + 2) * TILE, y0 = (Math.min(...ys) - 1) * TILE, y1 = (Math.max(...ys) + 2) * TILE;
    for (let py = Math.max(0, y0); py < Math.min(SIZE, y1); py++) for (let px = Math.max(0, x0); px < Math.min(SIZE, x1); px++) {
      if (isWater(px, py)) continue;
      const e = coverage(own, px + 0.5, py + 0.5) + (lowNoise(px, py, 5, salt) - 0.5) * 0.55 + (hash(px, py, salt) - 0.5) * 0.08;
      if (e > 0.42) fn(px, py, e);
    }
  };

  // A rough boulder: lit from the upper left, dark on the far side, with a cast shadow.
  const boulder = (cx, cy, r, pal, salt, stain) => {
    const ph = hash(salt, 1) * 6.28, ph2 = hash(salt, 2) * 6.28;
    const R = a => r * (1 + 0.16 * Math.sin(3 * a + ph) + 0.09 * Math.sin(5 * a + ph2));
    const S = Math.ceil(r * 1.4) + 2;
    // drawn in fine pixels: a soft-edged shadow, facets lit by the light, a bright lip on the lit edge
    shadowFine(put, cx, cy, -S, -S, S + 1, S + 1, (x, y) => { const dx = x - 1.3, dy = y - 1.1; return Math.hypot(dx, dy) < R(Math.atan2(dy, dx)); }, 0.3);
    const hi = pal[3].map(q => q + 10), rimD = pal[0].map(q => q - 14);
    fineFill(put, cx, cy, -S, -S, S, S, (x, y, gx, gy) => {
      const dist = Math.hypot(x, y), rr = R(Math.atan2(y, x));
      if (dist >= rr) return null;
      // facets: the light steps across planes the noise breaks the rock into
      const l = -(x + y) / (rr * 1.4) + (lowNoise(gx, gy, 3, salt) - 0.5) * 0.5 + (hash(gx, gy, salt) - 0.5) * 0.12;
      let col = l > 0.55 ? hi : l > 0.35 ? pal[3] : l > 0.02 ? pal[2] : l > -0.45 ? pal[1] : pal[0];
      if (dist > rr - 0.5 && x + y > -1) col = rimD;
      else if (dist > rr - 0.5 && x + y < -rr * 0.6) col = hi;
      if (stain) col = stain(gx / RES, gy / RES, col);
      return col;
    });
    if (r > 3 && hash(salt, 9) < 0.5) { // a crack, a fine pixel wide, with a lit edge beside it
      let x = Math.round(-r * 0.3 * RES), y = Math.round(-r * 0.5 * RES);
      for (let k = 0; k < r * RES; k++) { put.fine(cx * RES + x, cy * RES + y, pal[0]); put.fine(cx * RES + x - 1, cy * RES + y, pal[3]); x += hash(salt, k) < 0.4 ? 1 : 0; y += 1; }
    }
  };
  const STONE = ['#5d6168', '#868b91', '#a4a9ad', '#c3c6c5'].map(hex);
  const COPPER_ROCK = ['#57554f', '#7b7a72', '#96958b', '#b0aea2'].map(hex);
  const VERD = ['#5b8576', '#6f9787', '#8aac9a'].map(hex), RUST = hex('#9a5a2e');

  const workOn = dep => (st && st.works || []).find(w => w.dep === dep);
  const deposits = world.deposits || [];
  // The deposits' own ground and rocks never change, so they are drawn once per map and kept, with the box
  // each one's pixels cover. Each deposit's work is drawn over a copy. That is the same picture as drawing
  // deposit, work, deposit, work... as long as no work's pixels fall in a later deposit's box; when one does,
  // they are all drawn again in turn, as before.
  let rec = null;
  const note = (fx, fy) => { if (fx < rec[0]) rec[0] = fx; if (fy < rec[1]) rec[1] = fy; if (fx > rec[2]) rec[2] = fx; if (fy > rec[3]) rec[3] = fy; };
  const boxed = fn => { rec = [Infinity, Infinity, -Infinity, -Infinity]; fn(); const r = rec; rec = null; return r; };
  const meets = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  if (!world._depBase) {
    const boxes = deposits.map((dep, n) => boxed(() => drawDeposit(dep, n, 100 + n * 17)));
    // only the boxes' pixels are kept (the rest is empty), not a whole-map copy (~150 MB at 64 px a tile)
    const rows = boxes.map(r => r[0] > r[2] ? [] : Array.from({ length: r[3] - r[1] + 1 }, (_, j) => d.slice(((r[1] + j) * W + r[0]) * 4, ((r[1] + j) * W + r[2] + 1) * 4)));
    world._depBase = { rows, boxes };
  } else {
    const base = world._depBase;
    base.boxes.forEach((r, n) => base.rows[n].forEach((row, j) => d.set(row, ((r[1] + j) * W + r[0]) * 4)));
  }
  const base = world._depBase;
  const wb = deposits.map((dep, n) => boxed(() => workAt(n, 100 + n * 17)));
  if (wb.some((r, n) => base.boxes.some((b, m) => m > n && meets(r, b)))) {
    d.fill(0);
    deposits.forEach((dep, n) => { drawDeposit(dep, n, 100 + n * 17); workAt(n, 100 + n * 17); });
  }
  function drawDeposit(dep, n, salt) {
    if (dep.kind === 'stone' || dep.kind === 'copper') {
      const cu = dep.kind === 'copper';
      const thin = cu ? hex('#7d7a64') : hex('#8a8c78'), grit = cu ? hex('#8f8a76') : hex('#a2a292');
      patch(dep.tiles, salt, (px, py, e) => {
        const n2 = hash(px, py, salt + 3);
        put(px, py, e > 0.72 ? grit : thin, Math.min(0.75, 0.25 + (e - 0.42) * 1.3));
        if (n2 < 0.035 && e > 0.5) { put(px, py, cu && n2 < 0.008 ? VERD[0] : hex('#b2b1a6')); put(px + 1, py + 1, hex('#5c5d55'), 0.6); }
      });
      const pal = cu ? COPPER_ROCK : STONE;
      const stain = cu ? (x, y, col) => {
        const v = lowNoise(x, y, 3.2, salt + 5);
        if (v > 0.66) return VERD[v > 0.76 ? 2 : 1];
        if (v > 0.6) return VERD[0];
        if (hash(x, y, salt + 6) < 0.05) return RUST;
        return col;
      } : null;
      for (const t of dep.tiles) {
        const k = (cu ? 3 : 2) + Math.floor(hash(t, salt) * 3);
        for (let q = 0; q < k; q++) {
          const bx = (t % N) * TILE + 2 + hash(t, q, salt + 1) * 12, by = Math.floor(t / N) * TILE + 2 + hash(t, q, salt + 2) * 12;
          const r = 1.6 + hash(t, q, salt + 4) * (cu ? 2.6 : 3.4);
          boulder(Math.round(bx), Math.round(by), r, pal, t * 7 + q, stain);
        }
      }
    } else if (dep.kind === 'ironrock') {
      // brown rock streaked and stained with rust
      const IRON_ROCK = ['#4c403a', '#6e5e54', '#8a7868', '#a39282'].map(hex);
      const RUSTS = ['#6e3a26', '#84482e', '#98603e'].map(hex);
      patch(dep.tiles, salt, (px, py, e) => {
        const n2 = hash(px, py, salt + 3);
        put(px, py, e > 0.72 ? hex('#8e7a66') : hex('#7d7260'), Math.min(0.7, 0.25 + (e - 0.42) * 1.3));
        if (lowNoise(px, py, 4, salt + 7) > 0.7 && e > 0.55) put(px, py, RUSTS[1], 0.25);
        if (n2 < 0.03 && e > 0.5) { put(px, py, hash(px, py, salt + 4) < 0.5 ? RUSTS[2] : hex('#a8a08e')); put(px + 1, py + 1, hex('#4e3a2c'), 0.6); }
      });
      const stain = (x, y, col) => {
        // streaks running down the faces, broken by the noise
        const v = (x * 0.45 + y * 0.2 + lowNoise(x, y, 4, salt + 5) * 5) / 2.6, f = v - Math.floor(v);
        if (f < 0.18 && lowNoise(x, y, 3, salt + 8) > 0.5) return f < 0.09 ? RUSTS[0] : col === IRON_ROCK[3] || col === IRON_ROCK[2] ? RUSTS[2] : RUSTS[1];
        return col;
      };
      for (const t of dep.tiles) {
        const k = 2 + Math.floor(hash(t, salt) * 3);
        for (let q = 0; q < k; q++) {
          const bx = (t % N) * TILE + 2 + hash(t, q, salt + 1) * 12, by = Math.floor(t / N) * TILE + 2 + hash(t, q, salt + 2) * 12;
          boulder(Math.round(bx), Math.round(by), 1.8 + hash(t, q, salt + 4) * 3.2, IRON_ROCK, t * 7 + q, stain);
        }
      }
    } else if (dep.kind === 'bogiron') {
      // soft wet ground stained ochre and rust, dark peaty pools with a rusty film at their edges, a few reeds
      const mud = ['#857150', '#8f774c', '#7b6646'].map(hex), rust = ['#94603a', '#a06a3e'].map(hex);
      const peat = hex('#3c3a2c'), peatEdge = hex('#5a4a32'), film = hex('#9a6436'), sheen = hex('#6f7a70');
      const pool = (px, py) => lowNoise(px, py, 7, salt + 2) * 0.8 + lowNoise(px, py, 3, salt + 3) * 0.2;
      patch(dep.tiles, salt, (px, py, e) => {
        const m = lowNoise(px, py, 6, salt + 1) * 0.7 + lowNoise(px, py, 2.5, salt + 4) * 0.3;
        let col = mud[m < 0.4 ? 2 : m < 0.6 ? 0 : 1], a = Math.min(0.85, 0.28 + (e - 0.42) * 1.5);
        const r2 = lowNoise(px, py, 4, salt + 6);
        if (r2 > 0.62) col = rust[r2 > 0.72 ? 1 : 0];
        else if (hash(px, py, salt + 9) < 0.04) col = col.map(q => q - 12);
        const w = pool(px, py);
        if (e > 0.62 && w > 0.66) {
          // still, dark water; a glint of sky on the far side, a rusty skin at the rim
          col = w < 0.685 ? film : w < 0.7 ? peatEdge : peat;
          if (w >= 0.7 && pool(px + 1, py + 1) < 0.7 && pool(px - 1, py - 1) >= 0.7 && hash(px, py, salt + 14) < 0.45) col = sheen;
          a = 0.95;
        }
        put(px, py, col, a);
      });
      // reed tufts on the drier edges
      for (const t of dep.tiles) for (let q = 0; q < 2; q++) {
        if (hash(t, q, salt + 11) < 0.45) continue;
        const rx = (t % N) * TILE + 2 + Math.floor(hash(t, q, salt + 12) * 12), ry = Math.floor(t / N) * TILE + 4 + Math.floor(hash(t, q, salt + 13) * 10);
        if (isWater(rx, ry) || pool(rx, ry) > 0.62) continue;
        reeds(put, rx, ry, t * 3 + q);
      }
    } else if (dep.kind === 'peat') {
      // dark wet peat ground, brown-black, with sedge-green and heather-brown in the drier hummocks and a few black runnels
      const turf = ['#3a3226', '#33291f', '#40382a'].map(hex), hum = ['#4e4a30', '#55463a'].map(hex), runnel = hex('#221c16'), wetsheen = hex('#4c5250');
      patch(dep.tiles, salt, (px, py, e) => {
        const m = lowNoise(px, py, 6, salt + 1) * 0.7 + lowNoise(px, py, 2.5, salt + 4) * 0.3;
        let col = turf[m < 0.4 ? 1 : m < 0.6 ? 0 : 2];
        const a = Math.min(0.9, 0.3 + (e - 0.42) * 1.6);
        const hu = lowNoise(px, py, 3.5, salt + 6);
        if (hu > 0.64) col = hum[hu > 0.72 ? 1 : 0];
        // black water seeping in narrow wandering runnels
        const v = lowNoise(px, py, 9, salt + 2);
        if (e > 0.6 && Math.abs(v - 0.5) < 0.025) col = hash(px, py, salt + 14) < 0.2 ? wetsheen : runnel;
        else if (hash(px, py, salt + 9) < 0.05) col = col.map(q => q - 10);
        put(px, py, col, a);
      });
      // heather clumps on the hummocks, a rush tuft here and there
      for (const t of dep.tiles) for (let q = 0; q < 3; q++) {
        if (hash(t, q, salt + 11) < 0.3) continue;
        const hx = (t % N) * TILE + 2 + Math.floor(hash(t, q, salt + 12) * 12), hy = Math.floor(t / N) * TILE + 3 + Math.floor(hash(t, q, salt + 13) * 11);
        if (isWater(hx, hy)) continue;
        if (hash(t, q, salt + 15) < 0.75) heather(put, hx, hy, t * 5 + q); else reeds(put, hx, hy, t * 3 + q);
      }
    } else if (dep.kind === 'clay') {
      const earth = ['#94694a', '#a17d52', '#8a6046'].map(hex), wet = hex('#6e4d36'), wet2 = hex('#5d412e');
      patch(dep.tiles, salt, (px, py, e) => {
        const m = lowNoise(px, py, 6, salt + 1) * 0.7 + lowNoise(px, py, 2.5, salt + 4) * 0.3;
        let col = earth[m < 0.4 ? 2 : m < 0.6 ? 0 : 1];
        // wet streaks, wandering and broken, where water seeps down the bank
        const v = (px * 0.35 + py + lowNoise(px, py, 9, salt + 2) * 14) / 7;
        const f = v - Math.floor(v);
        if (f < 0.18 && lowNoise(px, py, 5, salt + 3) > 0.45) col = f < 0.08 ? wet2 : wet;
        else if (hash(px, py, salt + 9) < 0.04) col = col.map(q => q + 14);
        // wetter toward the water
        if (isWater(px + 3, py) || isWater(px, py + 3) || isWater(px, py - 3)) col = col.map(q => q - 14);
        put(px, py, col, Math.min(0.9, 0.3 + (e - 0.42) * 1.6));
      });
    }
  }
  function workAt(n, salt) {
    const w = workOn(n);
    if (!w) return;
    const cx = (w.tile % N) * TILE + 8, cy = Math.floor(w.tile / N) * TILE + 8;
    const left = 1 - w.taken / w.amount;
    if (w.type === 'quarry') quarry(put, cx, cy, w.taken, salt);
    else if (w.type === 'claypit') clayPit(put, cx, cy, 1 - left, salt);
    else if (w.type === 'mine') mine(put, cx, cy, 1 - left, salt);
    else if (w.type === 'ironmine') mine(put, cx, cy, 1 - left, salt, true);
    else if (w.type === 'bogpit') bogPit(put, cx, cy, 1 - left, salt);
    else if (w.type === 'peatbank') peatBank(put, cx, cy, 1 - left, salt);
  }

  // Felled woods: stumps and chips, then saplings, then the trees come back.
  if (st && st.felled) {
    const stumps = [], young = [];
    for (const k in st.felled) (year - st.felled[k] < 15 ? stumps : young).push(+k);
    const clearing = hex('#66703f'), scrub = hex('#58693a');
    if (stumps.length) patch(stumps, 7, (px, py, e) => put(px, py, clearing, Math.min(0.7, (e - 0.42) * 1.8)));
    if (young.length) patch(young, 8, (px, py, e) => put(px, py, scrub, Math.min(0.5, (e - 0.42) * 1.4)));
    for (const k in st.felled) {
      const t = +k, age = year - st.felled[k], X = (t % N) * TILE, Y = Math.floor(t / N) * TILE;
      if (age < 15) {
        const n = 2 + Math.floor(hash(t, 3) * 3);
        for (let q = 0; q < n; q++) stump(put, X + 2 + Math.floor(hash(t, q, 11) * 12), Y + 2 + Math.floor(hash(t, q, 12) * 12), age, t + q);
        // chips and the odd cut branch, in fine pixels
        for (let q = 0; q < 18; q++) if (age < 6 || q < 5) {
          const fx = (X + hash(t, q, 13) * 16) * RES, fy = (Y + hash(t, q, 14) * 16) * RES, h = hash(t, q, 15);
          put.fine(fx, fy, hex(age < 6 ? (h < 0.5 ? '#d2bb8c' : '#bfa676') : '#a89670'), 0.9);
          if (h > 0.75) { put.fine(fx + 1, fy, hex('#6e5032')); put.fine(fx + 2, fy + 1, hex('#6e5032')); put.fine(fx + 3, fy + 1, hex('#5e432a')); }
        }
      } else {
        const grow = Math.min(1, (age - 15) / 25);
        const n = 3 + Math.floor(hash(t, 4) * 3);
        for (let q = 0; q < n; q++) sapling(put, X + 2 + Math.floor(hash(t, q, 15) * 12), Y + 2 + Math.floor(hash(t, q, 16) * 12), 1.3 + grow * 2.2 + hash(t, q, 17) * 0.8, t * 5 + q);
      }
    }
  }

  // Woodcutters' camps and the big buildings.
  for (const w of (st && st.works) || []) if (w.type === 'wood') camp(put, (w.tile % N) * TILE + 8, Math.floor(w.tile / N) * TILE + 8, w.tile);
  // A building turned to the way it fronts (see makeTurned).
  const turned = makeTurned(put, fine);
  for (const b of (st && st.buildings) || []) drawBuilding(turned, b);
  g.putImageData(img, 0, 0);
  ISO_BODY = false;
  return c;
}

// A building turned to the way it fronts: drawn flat into a scrap, then laid down turned (nearest pixel, no blur).
function makeTurned(put, fine) {
  return (a, ox, oy, draw) => {
    if (!a || Math.abs(a) < 0.03) { draw(put); return; }
    // the scrap is kept in fine pixels, so a turned building keeps its fine detail
    const buf = new Map();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const add = (x, y, col, al = 1) => {
      x = Math.round(x); y = Math.round(y);
      if (al <= 0) return;
      const k = (y + 8192) * 16384 + (x + 8192), o = buf.get(k);
      if (!o) { buf.set(k, [col[0], col[1], col[2], al]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); return; }
      const oa = al + o[3] * (1 - al);
      for (let q = 0; q < 3; q++) o[q] = (col[q] * al + o[q] * o[3] * (1 - al)) / (oa || 1);
      o[3] = oa;
    };
    const p = (x, y, col, al = 1) => {
      x = Math.round(x) * RES; y = Math.round(y) * RES;
      for (let j = 0; j < RES; j++) for (let k = 0; k < RES; k++) add(x + k, y + j, col, al);
    };
    p.fine = add;
    draw(p);
    if (!buf.size) return;
    const OX = ox * RES + (RES - 1) / 2, OY = oy * RES + (RES - 1) / 2;
    const ca = Math.cos(a), sa = Math.sin(a), R = Math.ceil(Math.max(Math.hypot(x0 - OX, y0 - OY), Math.hypot(x1 - OX, y1 - OY), Math.hypot(x0 - OX, y1 - OY), Math.hypot(x1 - OX, y0 - OY))) + 1;
    // Each fine pixel takes the scrap's pixel under its middle. On the outline, where the turned edge cuts
    // through a pixel, it is laid down only as far as the edge covers it (nine samples a pixel), so a turned
    // building's edges come out smooth, not stepped; inside, every pixel stays crisp.
    const SUB = [-1 / 3, 0, 1 / 3];
    const at = (dx, dy) => buf.get((Math.round(OY - sa * dx + ca * dy) + 8192) * 16384 + (Math.round(OX + ca * dx + sa * dy) + 8192));
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const o = at(dx, dy);
      let k = 0, any = o;
      for (const ex of SUB) for (const ey of SUB) { const q = at(dx + ex, dy + ey); if (q) { k++; any = any || q; } }
      if (!any) continue;
      fine(Math.round(OX + dx), Math.round(OY + dy), any, any[3] * (o && k >= 7 ? 1 : Math.max(k, 1) / 9));
    }
  };
}
// One building, at its tile, turned.
function drawBuilding(turned, b, still) {
    if (ISO_BODY && ART_AS[b.type]) return;   // the revamp's shops stand whole as blocks (blocks.js shopBodies), no borrowed yard
    if (ART_AS[b.type]) b = { ...b, type: ART_AS[b.type] };
    const [cx, cy] = pivotOf({ N, TILE }, b), a = ISO_BODY ? Math.round((b.rot || 0) / (Math.PI / 2)) * (Math.PI / 2) : b.rot || 0;
    if (b.type === 'granary') turned(a, cx, cy, p => granary(p, cx, cy, b));
    else if (b.type === 'longhouse') turned(a, cx, cy, p => longhouse(p, cx, cy, b));
    else if (b.type === 'mill') turned(0, cx, cy, p => windmill(p, cx, cy, b, still)); // round, sails always to the south
    else if (b.type === 'bakehouse') turned(a, cx, cy, p => bakehouse(p, cx, cy, b));
    // a workshop's yard is its tile and the tiles beside and above it
    else if (b.type === 'tannery') turned(a, cx, cy - 8, p => tannery(p, cx, cy - 8, b));
    else if (b.type === 'weaver') turned(a, cx, cy - 8, p => weavingShed(p, cx, cy - 8, b));
    else if (b.type === 'smithy') turned(a, cx, cy - 8, p => { smithy(p, cx, cy - 8, b); if (b.built && b.bloom) bloomery(p, cx - 12, cy - 6, b.bloom); });
}

// The ghost of a thing about to be placed: its buildings and works as they will look raised and new, its strips
// as a wash of their colour, its track as a line of trodden earth. Drawn into a canvas over just the box they
// cover. ghost = { buildings, works, fields, coppice, pasture, tracks } (as src/place.js preview's add).
// Returns { canvas, x, y, w, h } in world pixels, or null when there is nothing to draw.
export function drawGhost(world, ghost, opts = {}) {
  ISO_BODY = !!opts.iso;   // iso: the buildings' bodies stand as see-through blocks (main.js), only their yards are drawn here
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (x, y, r) => { box[0] = Math.min(box[0], x - r); box[1] = Math.min(box[1], y - r); box[2] = Math.max(box[2], x + r); box[3] = Math.max(box[3], y + r); };
  const tileMid = t => [(t % N + 0.5) * TILE, (Math.floor(t / N) + 0.5) * TILE];
  const strips = [['fields', hex('#e2c260'), hex('#6f7a3a')], ['coppice', hex('#6f9a44'), hex('#3f5a2a')], ['pasture', hex('#b2d67a'), hex('#8a877c')]];
  for (const b of ghost.buildings || []) { const [x, y] = tileMid(b.tile); grow(x, y - 4, 30); }
  for (const w of ghost.works || []) { const [x, y] = tileMid(w.tile); grow(x, y, 14); }
  for (const [k] of strips) for (const p of ghost[k] || []) for (const t of p.tiles) { const [x, y] = tileMid(t); grow(x, y, TILE); }
  for (const t of ghost.tracks || []) for (const [x, y] of t.pts) grow(x, y, 4);
  if (box[0] === Infinity) return null;
  const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1])), x1 = Math.min(SIZE, Math.ceil(box[2])), y1 = Math.min(SIZE, Math.ceil(box[3]));
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return null;
  const [c, g] = canvas(w, h);
  const FW = w * RES, FH = h * RES, img = g.createImageData(FW, FH), d = img.data;
  const fine = (fx, fy, col, a = 1) => {
    fx = Math.round(fx) - x0 * RES; fy = Math.round(fy) - y0 * RES;
    if (fx < 0 || fy < 0 || fx >= FW || fy >= FH || a <= 0) return;
    const i = (fy * FW + fx) * 4, da = d[i + 3] / 255, oa = a + da * (1 - a);
    for (let k = 0; k < 3; k++) d[i + k] = Math.round((col[k] * a + d[i + k] * da * (1 - a)) / (oa || 1));
    d[i + 3] = Math.round(oa * 255);
  };
  const put = (x, y, col, a = 1) => {
    x = Math.round(x) * RES; y = Math.round(y) * RES;
    for (let j = 0; j < RES; j++) for (let k = 0; k < RES; k++) fine(x + k, y + j, col, a);
  };
  put.fine = fine;
  // strips: a soft-edged wash over their tiles, a little ruffled like the ground
  for (const [k, col, rimCol] of strips) for (const p of ghost[k] || []) {
    const own = new Set(p.tiles);
    for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) {
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
      if (!own.has(ty * N + tx)) continue;
      const edge = Math.min(px - tx * TILE, py - ty * TILE, (tx + 1) * TILE - 1 - px, (ty + 1) * TILE - 1 - py);
      const rim = [0, 1, 2, 3].some(q => !own.has((ty + [0, 0, -1, 1][q]) * N + tx + [-1, 1, 0, 0][q]) && [px - tx * TILE, (tx + 1) * TILE - 1 - px, py - ty * TILE, (ty + 1) * TILE - 1 - py][q] < 1);
      put(px, py, rim ? rimCol : col, rim ? 1 : 0.7 + (edge < 1 ? 0 : (hash(px, py, 5) - 0.5) * 0.12));
    }
  }
  // tracks: trodden earth, the width of the track
  const dirt = hex('#a88d62');
  for (const t of ghost.tracks || []) {
    const r = (t.w || 3) / 2, p = t.pts;
    for (let k = 0; k < p.length - 1; k++) {
      const [ax, ay] = p[k], [bx, by] = p[k + 1], n = Math.ceil(Math.hypot(bx - ax, by - ay) * RES);
      for (let q = 0; q <= n; q++) {
        const cx = (ax + (bx - ax) * q / n) * RES, cy = (ay + (by - ay) * q / n) * RES, R = r * RES;
        for (let yy = Math.floor(cy - R); yy <= cy + R; yy++) for (let xx = Math.floor(cx - R); xx <= cx + R; xx++)
          if (Math.hypot(xx + 0.5 - cx, yy + 0.5 - cy) <= R) { const i = ((yy - y0 * RES) * FW + xx - x0 * RES) * 4; if (xx - x0 * RES >= 0 && yy - y0 * RES >= 0 && xx - x0 * RES < FW && yy - y0 * RES < FH && d[i + 3] < 200) fine(xx, yy, dirt, 0.9); }
      }
    }
  }
  // works, new
  for (const wk of ghost.works || []) {
    const cx = (wk.tile % N) * TILE + 8, cy = Math.floor(wk.tile / N) * TILE + 8, salt = 100 + (wk.dep || 0) * 17;
    if (wk.type === 'wood') camp(put, cx, cy, wk.tile);
    else if (wk.type === 'quarry') quarry(put, cx, cy, 0, salt);
    else if (wk.type === 'claypit') clayPit(put, cx, cy, 0, salt);
    else if (wk.type === 'mine') mine(put, cx, cy, 0, salt);
    else if (wk.type === 'ironmine') mine(put, cx, cy, 0, salt, true);
    else if (wk.type === 'bogpit') bogPit(put, cx, cy, 0, salt);
  }
  // buildings, as they will stand when raised
  const turned = makeTurned(put, fine);
  for (const b of ghost.buildings || []) {
    if (b.type === 'bloomery') { ISO_BODY = false; const cx = (b.tile % N) * TILE + 8, cy = Math.floor(b.tile / N) * TILE + 8; turned(b.rot || 0, cx, cy - 8, p => bloomery(p, cx - 12, cy - 6, { ...b, built: true })); }
    else drawBuilding(turned, { ...b, built: true, progress: 1, paid: true, bloom: null }, true); // a mill's sails drawn standing
    ISO_BODY = !!opts.iso;
  }
  // not yet raised: the whole paled a little, ringed by a soft light glow so it reads as a ghost over the map
  const glow = hex('#fff4d6'), solid = new Uint8Array(FW * FH);
  for (let i = 0; i < FW * FH; i++) if (d[i * 4 + 3] > 60) solid[i] = 1;
  for (let i = 0; i < FW * FH; i++) {
    const a = d[i * 4 + 3];
    if (a) { for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(d[i * 4 + k] * 0.8 + glow[k] * 0.2); continue; }
    const x = i % FW, y = (i - x) / FW;
    let near = 9;
    for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) {
      const X = x + u, Y = y + v;
      if (X >= 0 && Y >= 0 && X < FW && Y < FH && solid[Y * FW + X]) near = Math.min(near, Math.hypot(u, v));
    }
    if (near < 3.5) { d[i * 4] = glow[0]; d[i * 4 + 1] = glow[1]; d[i * 4 + 2] = glow[2]; d[i * 4 + 3] = Math.round(200 * (1 - near / 3.6)); }
  }
  g.putImageData(img, 0, 0);
  ISO_BODY = false;
  return { canvas: c, x: x0, y: y0, w, h };
}

// --- Fine-pixel helpers for the works and buildings (RES fine pixels to a world pixel) ---
const shift = (c, k) => [c[0] + k, c[1] + k, c[2] + k];
const mixC = (a, b, t) => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
// Fill fine pixels over a box given in world units about (ox, oy). fn(x, y, gx, gy) gets the fine pixel's centre in
// world units and its fine canvas coordinates, and returns a colour ([r, g, b] or [r, g, b, alpha]) or nothing.
function fineFill(put, ox, oy, x0, y0, x1, y1, fn) {
  const F = put.fine, bx = Math.round(ox) * RES, by = Math.round(oy) * RES, fx0 = Math.floor(x0 * RES), fx1 = Math.ceil(x1 * RES), fy1 = Math.ceil(y1 * RES);
  for (let fy = Math.floor(y0 * RES); fy < fy1; fy++) for (let fx = fx0; fx < fx1; fx++) {
    const c = fn((fx + 0.5) / RES, (fy + 0.5) / RES, bx + fx, by + fy);
    if (c) F(bx + fx, by + fy, c, c.length > 3 ? c[3] : 1);
  }
}
// A shadow cast down-right over the shape ins(x, y); its outermost fine pixels half as dark, so the edge is soft.
function shadowFine(put, ox, oy, x0, y0, x1, y1, ins, a = 0.3) {
  // the shape is sampled once into a grid with a margin of one, then each fine pixel looks at its four neighbours
  const fx0 = Math.floor(x0 * RES) - 1, fy0 = Math.floor(y0 * RES) - 1, w = Math.ceil(x1 * RES) - fx0 + 1, h = Math.ceil(y1 * RES) - fy0 + 1;
  const m = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) m[j * w + i] = ins((fx0 + i + 0.5) / RES, (fy0 + j + 0.5) / RES) ? 1 : 0;
  const F = put.fine, bx = Math.round(ox) * RES + fx0, by = Math.round(oy) * RES + fy0, S = [30, 25, 15];
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i;
    if (m[k]) F(bx + i, by + j, S, m[k - 1] && m[k + 1] && m[k - w] && m[k + w] ? a : a * 0.5);
  }
}
const boxShadow = (put, x0, y0, w, h, a = 0.3) => shadowFine(put, x0, y0, 0, 0, w, h,
  (x, y) => x >= 0 && y >= 0 && x < w && y < h && !((x < 0.5 || x > w - 0.5) && (y < 0.5 || y > h - 0.5)), a);
// A heap seen from above, lumpy, lit from the upper left, with a soft shadow. pick(l, d, gx, gy) gives its colour
// from the light l (about -1 dark to 1 lit) and how far out the pixel is, d (0 at the top, 1 at the foot).
function heap(put, cx, cy, rx, ry, salt, pick, lump = 0.6) {
  const S = Math.max(rx, ry) + 1.5;
  shadowFine(put, cx, cy, -S, -S, S + 1.5, S + 1.5, (x, y) => Math.hypot((x - 1.1) / rx, (y - 1.1) / ry) < 1);
  fineFill(put, cx, cy, -S, -S, S, S, (x, y, gx, gy) => {
    const n = lowNoise(gx, gy, 2.2, salt), d = Math.hypot(x / rx, y / ry) + (n - 0.5) * 0.2;
    if (d >= 1) return null;
    return pick(-(x / rx + y / ry) * 0.75 + (n - 0.5) * lump + (hash(gx, gy, salt + 1) - 0.5) * 0.25, d, gx, gy);
  });
}
// A log seen end on: bark round a pale cut face with growth rings, a darker heart and a check crack, lit from the
// upper left, a soft shadow down-right. (fx, fy) fine centre; r the radius as drawn at 32 px a tile (logEndF: in fine px).
function logEnd(put, fx, fy, r, salt, aged) { logEndF(put, fx, fy, (r + 0.6) * K2 - 0.6, salt, aged); }
function logEndF(put, fx, fy, R, salt, aged) {
  const F = put.fine, face = hex(aged ? '#b39a6c' : '#d4b47c'), ring = hex(aged ? '#9e8762' : '#bf9d66'), heart = hex(aged ? '#8d7756' : '#a8834e');
  const bark = hex('#4e3622'), barkL = hex('#7a5a3a'), crackA = hash(salt, 7) * 6.28, sp = Math.max(1.6, R / 3), bw = Math.max(1, R * 0.2);
  const n = Math.ceil(R) + 2;
  for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    if (d >= R && Math.hypot(x + 0.5 - K2, y + 0.5 - K2) < R) F(fx + x, fy + y, SHADE, 0.3);
  }
  for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    if (d >= R) continue;
    let col;
    if (d > R - bw) col = x + y < -R * 0.3 ? barkL : bark;
    else {
      col = d < (R < 3.5 ? 0.8 : sp * 0.7) ? heart : R >= 3.5 && (d % sp) < 0.75 ? ring : face;
      if (x + y < -R * 0.6) col = shift(col, 9);
      else if (x + y > R * 0.7) col = shift(col, -8);
      const a = Math.atan2(y + 0.5, x + 0.5), da = Math.abs(((a - crackA + 9.42) % 6.28) - 3.14);
      if (d > sp * 0.6 && da * d < 0.6) col = shift(col, -26);                    // the check crack
    }
    F(fx + x, fy + y, col);
  }
}
// A log lying along x seen from above-front: round in section, lit along its top, bark furrowed along its length.
// Fine coords: (fx0, fy0) its top-left, len long, d thick.
function logSide(put, fx0, fy0, len, d, salt, pal = LOG_BARK) {
  const F = put.fine;
  for (let fy = 0; fy < d; fy++) {
    const t = (fy + 0.5) / d, base = pal[t < 0.2 ? 0 : t < 0.55 ? 1 : t < 0.82 ? 2 : 3];
    for (let fx = 0; fx < len; fx++) {
      let c = base;
      if (t > 0.15 && t < 0.85 && hash(Math.floor((fx + fy * 7) / 6), fy, salt) < 0.3) c = shift(c, -12); // furrows in the bark
      if (hash(fx >> 2, fy >> 2, salt + 1) < 0.02) c = pal[3];                                      // a knot
      F(fx0 + fx, fy0 + fy, c);
    }
    F(fx0 + len, fy0 + fy + 1, SHADE, 0.25);
  }
  for (let fx = 1; fx <= len; fx++) F(fx0 + fx, fy0 + d, SHADE, 0.3);
}
const LOG_BARK = ['#94704a', '#7a5a38', '#5e432a', '#46301c'].map(hex);
// Old fine coordinates (as drawn at 32 px a tile) laid as K2 x K2 squares: for the few small flat-view pieces kept as they were
const coarse = put => (x, y, c, a) => { for (let j = 0; j < K2; j++) for (let i = 0; i < K2; i++) put.fine(x * K2 + i, y * K2 + j, c, a); };
// a soft patch of trodden ground about a yard, at fine scale
function yardWash(put, cx, cy, rx, ry, col, amax, gain, salt) {
  const C = hex(col);
  fineFill(put, cx, cy, -rx - 1, -ry - 1, rx + 1, ry + 1, (x, y) => {
    const f = Math.hypot(x / rx, y / ry) + (lowNoise(cx + x, cy + y, 3, salt) - 0.5) * 0.35;
    return f < 1 ? [...C, Math.min(amax, (1 - f) * gain)] : null;
  });
}
// A door at fine scale: a lit frame, dark planks with a seam or two, a step of shadow at the foot. Fine coordinates.
function doorFine(put, fx, fy, w, h, dark = '#3a2818') {
  const F = put.fine, d = hex(dark), frame = hex('#8a6a44'), frameD = hex('#5b3e24');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let col = x === 0 || y === 0 ? frame : x === w - 1 ? frameD : (x % 2 === 0 ? shift(d, 8) : d);
    if (y === 1 && x > 0 && x < w - 1) col = shift(d, -10);
    F(fx + x, fy + y, col);
  }
}

// A quarry: a pale stepped pit cut into the rock, wider as more is taken, with dressed blocks stacked by it.
function quarry(put, cx, cy, taken, salt) {
  const r = 5 + 11 * Math.sqrt(Math.min(1, taken / 900));
  const steps = r > 9 ? 2 : 1;
  const ph = hash(salt, 21) * 6.28;
  const R = a => r * (1 + 0.14 * Math.sin(2 * a + ph) + 0.08 * Math.sin(5 * a + ph * 2));
  const lvl = (x, y) => { const a = Math.atan2(y, x), f = Math.hypot(x, y) / R(a); return f >= 1 ? -1 : Math.min(steps, Math.floor((1 - f) * (steps + 0.6))); };
  const S = Math.ceil(r * 1.3) + 2;
  const TOP = ['#a7a597', '#bdb9aa', '#cbc7b8', '#d6d2c3'].map(hex), FACE_D = hex('#6f6c62'), FACE_DD = hex('#5e5b53'), FACE_L = hex('#e4e0d2'), FACE_M = hex('#d2cebf'), RIM = hex('#7d7a6c');
  // the levels sampled once at fine scale, with a margin for the neighbours looked at below
  const M = RES + 1, G0 = -S * RES - M, GW = 2 * (S + 1) * RES + 2 * M, grid = new Int8Array(GW * GW);
  for (let j = 0; j < GW; j++) for (let i = 0; i < GW; i++) grid[j * GW + i] = lvl((G0 + i + 0.5) / RES, (G0 + j + 0.5) / RES);
  fineFill(put, cx, cy, -S, -S, S + 1, S + 1, (x, y, gx, gy) => {
    const k = (Math.floor(y * RES) - G0) * GW + Math.floor(x * RES) - G0, at = (dx, dy) => grid[k + dy * GW + dx];
    const L = grid[k], o = RES;
    if (L < 0) {
      if (at(-o, 0) >= 0 || at(0, -o) >= 0 || at(o, 0) >= 0 || at(0, o) >= 0) {
        const near = at(-1, 0) >= 0 || at(0, -1) >= 0 || at(1, 0) >= 0 || at(0, 1) >= 0;
        return [...(near ? RIM : shift(RIM, 14)), near ? 0.9 : 0.45]; // rubble at the rim, thinning outward
      }
      return null;
    }
    let col = TOP[Math.min(3, L)];
    const deeper = at(o, o) > L || at(-o, -o) > L || at(o, 0) > L || at(0, o) > L || at(-o, 0) > L || at(0, -o) > L;
    const outer = L === 0 && (at(o, o) < 0 || at(-o, -o) < 0 || at(0, -o) < 0 || at(-o, 0) < 0);
    if (deeper) {
      // the cut face: the nearer half of it the lip, then the face itself, with the wedge holes the quarrymen split it by
      const lip = !(at(1, 1) > L || at(-1, -1) > L || at(1, 0) > L || at(0, 1) > L || at(-1, 0) > L || at(0, -1) > L);
      if (x + y < 0) col = lip ? FACE_D : FACE_DD; else col = lip ? FACE_L : FACE_M;
      if (!lip && (gx + gy) % 5 === 0) col = shift(col, -22);
    } else if (outer) col = (x + y < 0) ? FACE_D.map(q => q + 20) : TOP[0];
    else {
      // the step tops: tooled with short slanting chisel strokes, a few chips and stains
      const hh = hash(gx, gy, 31);
      if ((gx * 2 + gy) % 7 === 0 && hash(gx >> 2, gy >> 2, 32) < 0.55) col = shift(col, -13);
      else if (hh < 0.05) col = shift(col, -18);
      else if (hh > 0.96) col = shift(col, 10);
      if (lowNoise(gx, gy, 9, salt + 33) > 0.72) col = mixC(col, hex('#a39a80'), 0.35);
    }
    return col;
  });
  // dressed blocks stacked beside the pit: lit top tooled in diagonal strokes, darker faces, a split line or two
  const bx = Math.round(cx + r * 0.9 + 3), by = Math.round(cy + r * 0.3);
  const TOPB = hex('#e2dccb'), TOPB2 = hex('#d4cdba'), SIDE = hex('#cfc9b7'), SIDE2 = hex('#bfb8a4'), END = hex('#8f8a7a');
  const block = (x, y) => {
    boxShadow(put, x + 1, y + 1, 5, 4, 0.32);
    fineFill(put, x, y, 0, 0, 5, 4, (xx, yy, gx, gy) => {
      const fx = Math.floor(xx * RES), fy = Math.floor(yy * RES);
      if (fx >= 4 * RES) return fx === 4 * RES ? shift(END, 10) : END;          // the shaded end
      if (fy >= 3 * RES) return fy === 3 * RES ? SIDE2 : shift(END, 6);         // the near face's foot
      if (fy < RES + 1) return fy === 0 ? shift(TOPB, 8) : (fx + fy) % 3 === 0 ? TOPB2 : TOPB; // tooled top
      return (fx * 3 + fy) % 7 === 0 ? SIDE2 : hash(gx, gy, 35) < 0.06 ? shift(SIDE, -14) : SIDE;
    });
  };
  if (taken > 20) { block(bx, by); block(bx + 5, by + 1); }
  if (taken > 120) block(bx + 2, by - 3);
  if (taken > 400) block(bx - 1, by + 5);
}

// A clay pit: a dug hollow, darker inside, the cut sides showing spade marks, water standing in the bottom
// with the sky in it, a wet sheen on the clay at its edge, and a heap of spoil.
function clayPit(put, cx, cy, worn, salt) {
  const r = 3.5 + 5 * Math.sqrt(worn);
  const ph = hash(salt, 41) * 6.28;
  const R = a => r * (1 + 0.18 * Math.sin(2 * a + ph) + 0.1 * Math.sin(3 * a + ph * 1.7));
  const S = Math.ceil(r * 1.4) + 2;
  // spoil heap first, up and to the left of the hollow
  const hx = cx - Math.round(r) - 3, hy = cy - 3, hr = 2.5 + worn * 2;
  const SP = ['#7a5234', '#946a46', '#a47650', '#bf9264'].map(hex);
  heap(put, hx, hy, hr * 1.3, hr, salt + 44, (l, d) => SP[l > 0.45 ? 3 : l > -0.05 ? 2 : l > -0.5 || d < 0.8 ? 1 : 0]);
  const RIMC = hex('#a87a4e'), DARK = hex('#4c3220'), CUT = hex('#8a5e3c'), CUT2 = hex('#7a5034'), FLOOR = hex('#6a4630'), FLOOR2 = hex('#5a3a26');
  const WAT = hex('#4d6d84'), WAT2 = hex('#5a7c92'), SKY = hex('#87a6b6'), SHEEN = hex('#b89878'), GLINT = hex('#d0b494');
  fineFill(put, cx, cy, -S, -S, S, S, (x, y, gx, gy) => {
    const a = Math.atan2(y, x), f = Math.hypot(x, y) / R(a);
    if (f >= 1.12) return null;
    if (f >= 1) return [...(hash(gx, gy, 45) < 0.2 ? shift(RIMC, -12) : RIMC), 0.8];
    let col;
    if (f > 0.8) col = x + y < 0 ? ((gx + gy * 3) % 4 === 0 ? shift(DARK, 10) : DARK) : ((gx * 3 + gy) % 5 === 0 ? CUT2 : CUT); // spade-cut sides
    else col = f > 0.55 ? FLOOR : FLOOR2;
    if (f < 0.55 && y > -r * 0.2) {
      // standing water: ripples drawn as broken pale lines, the sky reflected toward the near side
      const v = (y * RES + lowNoise(gx, gy, 6, salt + 46) * 3) % 3;
      col = (y < 0 && f < 0.3) ? SKY : v < 0.5 && hash(gx >> 1, gy, 47) < 0.5 ? WAT2 : WAT;
      if (hash(gx, gy, 43) < 0.04) col = SKY;
    } else if (f < 0.63 && y > -r * 0.35) { const h = hash(gx, gy, 48); if (h < 0.55) col = h < 0.15 ? GLINT : SHEEN; } // the wet clay at the water's edge
    else if (f <= 0.8 && hash(gx, gy, 49) < 0.06) col = shift(col, 14);
    return col;
  });
}

// A mine: a dark adit in the rock under a timber frame of props, a spoil heap below, greenish for copper,
// rust-red for iron, and a couple of spare props lying by.
function mine(put, cx, cy, worn, salt, iron) {
  const hr = 2.5 + worn * 3;
  const sx = cx + 3, sy = cy + 7;
  const PAL = (iron ? ['#5e3e2e', '#86604a', '#9a7058', '#a87a5e'] : ['#5e5d55', '#87857a', '#9a988c', '#a6a397']).map(hex);
  const ORE = hex(iron ? '#9a4424' : '#5f9a86'), ORE2 = hex(iron ? '#b8603a' : '#7ab8a2');
  // the spoil heap: lumps of rock, each lit on its upper left, a glint of ore among them
  heap(put, sx, sy, hr * 1.4, hr, salt + 2, (l, d, gx, gy) => {
    const lump = lowNoise(gx, gy, RES * 0.9, salt + 5), up = lowNoise(gx - 1, gy - 1, RES * 0.9, salt + 5);
    if (hash(gx >> 1, gy >> 1, salt) < 0.05) return l > 0.2 ? ORE2 : ORE;
    const k = l > 0.45 ? 3 : l > 0 ? 2 : l > -0.5 ? 1 : 0;
    return PAL[Math.max(0, Math.min(3, k + (up < lump - 0.06 ? 1 : lump < 0.3 ? -1 : 0)))];
  }, 0.9);
  // the adit: a dark mouth, deeper in the middle, its edge broken, the rock lit at its upper lip
  const M0 = hex('#120e0a'), M1 = hex('#2a221a'), M2 = hex('#3e3428');
  fineFill(put, cx, cy, -4.5, -3.5, 4.5, 3.5, (x, y, gx, gy) => {
    const f = Math.hypot(x / 4.2, (y + 0.5) / 3.6) + (lowNoise(gx, gy, 3, salt + 3) - 0.5) * 0.12;
    return f < 1 ? (f < 0.55 ? M0 : f < 0.85 ? M1 : (x + y < 0 ? M1 : M2)) : null;
  });
  // timber frame: two props and a lintel, round timbers lit on the left, the lintel's ends showing their rings
  const F = put.fine, X = cx * RES, Y = cy * RES, pw = 2 * K2;
  const PROP = ['#8a6640', '#6e4e30', '#5b3e24', '#40291a'].map(hex);
  for (const px of [-5, 5]) for (let fy = -3 * RES; fy < 4 * RES; fy++) {
    for (let i = 0; i < pw; i++) {
      let c = PROP[Math.min(3, Math.floor(i / pw * 4))];
      if (hash(px, fy >> 2, salt + 7) < 0.15 && i > 0) c = shift(c, -10);               // adze marks
      F(X + px * RES + i, Y + fy, c);
    }
    F(X + px * RES + pw, Y + fy + 1, SHADE, 0.35); F(X + px * RES + pw + 1, Y + fy + 1, SHADE, 0.15);
  }
  logSide(put, X - 6 * RES, Y - 4 * RES, 13 * RES, 2 * K2, salt + 9, ['#b08656', '#9a7248', '#7d5a36', '#5e4228'].map(hex));
  for (let fx = -6 * RES; fx < 7 * RES; fx++) { F(X + fx, Y - 3 * RES, M1, 0.75); F(X + fx, Y - 3 * RES + 1, M1, 0.45); }
  logEnd(put, X - 6 * RES - K2, Y - 4 * RES + K2, 1, salt, true); logEnd(put, X + 7 * RES, Y - 4 * RES + K2, 1, salt + 1, true);
  // spare props on the ground, to the left of the heap
  for (let k = 0; k < 2; k++) {
    const lx = X - 9 * RES + k * 2 * K2, ly = Y + (5 + k * 2) * RES;
    logSide(put, lx, ly, 7 * RES, RES, salt + 11 + k);
    logEndF(put, lx + 7 * RES, ly + RES / 2, RES / 2 + 0.2, salt + 13 + k, false);
  }
}

// A tuft of reeds: thin stalks a fine pixel wide fanning out, dark at the foot, pale at the tips, a seed head or two.
function reeds(put, x, y, salt) {
  const F = put.fine, n = 3 + Math.floor(hash(salt, 1) * 4), X = x * RES, Y = y * RES;
  const FOOT = hex('#4e5430'), MIDC = hex('#6f7a40'), MIDL = hex('#8a9450'), TIP = hex('#b0a86a'), HEAD = hex('#6a4a2c');
  for (let k = 0; k < n; k++) {
    const dx = (k - (n - 1) / 2) * 1.6, h = 6 + Math.floor(hash(salt, k, 2) * 6), lean = dx * 0.5 + (hash(salt, k, 3) - 0.5) * 2;
    F(X + Math.round(dx) + 1, Y + 1, [30, 30, 18], 0.25); F(X + Math.round(dx) + 2, Y + 1, [30, 30, 18], 0.15);
    for (let i = 0; i < h; i++) {
      const t = i / h, xx = X + Math.round(dx * (0.4 + 0.6 * t) + lean * t * t);
      F(xx, Y - i, i < 2 ? FOOT : i >= h - 2 ? TIP : (k % 2 ? MIDL : MIDC), i >= h - 1 ? 0.85 : 1);
    }
    if (hash(salt, k, 4) < 0.35) { const xx = X + Math.round(dx + lean); F(xx, Y - h, HEAD); F(xx, Y - h - 1, HEAD); F(xx, Y - h - 2, shift(HEAD, 14), 0.9); }
  }
}

// A clump of heather: low, rounded, dull purple-brown sprigs with a few lighter tips, its shadow down-right.
function heather(put, x, y, salt) {
  const F = put.fine, X = x * RES, Y = y * RES, rx = 3 + Math.floor(hash(salt, 1) * 3), ry = 2 + Math.floor(hash(salt, 2) * 2);
  const C = ['#3a2c2c', '#4c3836', '#5e4742', '#74574f'].map(hex), G = hex('#4a4a2e');
  for (let j = -ry; j <= ry + 1; j++) for (let i = -rx; i <= rx + 1; i++) {
    const d = Math.hypot((i - 0.5) / rx, (j - 0.5) / ry);
    if (d < 1) F(X + i + 1, Y + j + 1, SHADE, 0.3);
  }
  for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) {
    const d = Math.hypot(i / rx, j / ry) + (hash(X + i, Y + j, salt) - 0.5) * 0.35;
    if (d >= 1) continue;
    const l = -(i / rx + j / ry) * 0.6 + (hash(i, j, salt + 3) - 0.5) * 0.7;
    F(X + i, Y + j, hash(i, j, salt + 4) < 0.12 ? G : C[l > 0.45 ? 3 : l > 0 ? 2 : l > -0.45 ? 1 : 0]);
  }
}

// A peat bank: a long straight face cut down into the peat, a step of the bank below it where the last turves came off,
// and the turves stacked in little drying stooks on the heather beside. The face moves back as the bank is worked.
function peatBank(put, cx, cy, worn, salt) {
  const F = coarse(put), X = cx * 2, Y = cy * 2;
  const L = 30 + Math.round(10 * Math.min(1, worn * 40));      // fine px long; grows a little at first, then holds
  const BACK = hex('#2c241b'), BACK2 = hex('#251e17'), LIP = hex('#4e4834'), LIP2 = hex('#5c5638');
  const FACE = ['#1f1914', '#2b2219', '#3a2e22'].map(hex), STEP = hex('#3a3024'), STEP2 = hex('#463928'), WATER = hex('#1a1714'), SHEEN = hex('#5a6260');
  const x0 = X - (L >> 1), yTop = Y - 6;
  // the cut-over ground behind the face: bared peat with a heathery lip
  for (let x = -2; x < L + 2; x++) {
    const jag = Math.round(hash(x >> 1, salt, 1) * 1.6);
    for (let y = -3 - jag; y < 0; y++) F(x0 + x, yTop + y, y === -3 - jag ? (hash(x, salt, 2) < 0.5 ? LIP2 : LIP) : hash(x, y, salt + 3) < 0.2 ? BACK2 : BACK, 0.95);
  }
  // the face itself: the spade-cut courses, darkest under the lip, in squared blocks where the turves were lifted
  for (let x = 0; x < L; x++) for (let y = 0; y < 6; y++) {
    let c = FACE[y < 2 ? 0 : y < 4 ? 1 : 2];
    if ((x + (y >> 1) * 3) % 7 === 0 && y > 0) c = FACE[0];          // the spade's marks, a turf width apart
    if (y === 5 && hash(x, salt, 4) < 0.3) c = shift(c, 8);
    F(x0 + x, yTop + y, c);
  }
  // the step of the bank below: the floor of the last cut, wet, with black water standing at one end
  for (let x = -1; x < L + 1; x++) for (let y = 6; y < 11; y++) {
    let c = (x + y) % 5 === 0 ? STEP2 : STEP;
    if (x > L * 0.62 && y > 6 && y < 10 && lowNoise(x0 + x, yTop + y, 3, salt + 5) > 0.45) c = (x + y) % 6 === 0 ? SHEEN : WATER;
    F(x0 + x, yTop + y, c, y === 10 ? 0.6 : 1);
  }
  // the turves: dark bricks, lit on top, leaned together in little stooks of four on the ground below the bank
  const TOP = hex('#5e4a34'), SIDE = hex('#3e3024'), DARK = hex('#28201a');
  const n = 3 + Math.round(3 * Math.min(1, 0.4 + worn * 30));
  for (let k = 0; k < n; k++) {
    const sx = x0 + 3 + (k % 3) * 11 + (Math.floor(k / 3) % 2) * 5, sy = yTop + 14 + Math.floor(k / 3) * 7 + Math.round(hash(k, salt, 6) * 2);
    // shadow, then two turves leaning in from each side to a peak
    for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) if (Math.abs(x - 3) <= y + 0.5) F(sx + x + 1, sy + y + 1, SHADE, 0.35);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) {
      const dx = x - 3;
      if (Math.abs(dx) > y + 0.5) continue;
      F(sx + x, sy + y, dx < 0 ? (y === Math.abs(dx) ? TOP : SIDE) : dx === 0 ? DARK : (y === dx ? shift(SIDE, 6) : DARK));
    }
  }
  // a row of fresh turves laid flat along the step to dry first
  for (let k = 0; k < 4; k++) {
    const tx = x0 + 3 + k * 5, ty = yTop + 7;
    if (tx + 4 > x0 + L * 0.6) break;
    for (let x = 0; x < 4; x++) { F(tx + x, ty, TOP); F(tx + x, ty + 1, SIDE); F(tx + x, ty + 2, DARK, 0.8); }
  }
  // a tusker, the peat spade, stuck upright in the top of the bank
  const PX = x0 + L - 3;
  for (let y = -9; y < -2; y++) F(PX, yTop + y, hex('#8a6c44'));
  F(PX, yTop - 10, hex('#a3845a')); F(PX - 1, yTop - 2, hex('#6a6a66')); F(PX, yTop - 2, hex('#8a8a84')); F(PX + 1, yTop - 2, hex('#6a6a66'));
  F(PX + 1, yTop - 8, SHADE, 0.3); F(PX + 1, yTop - 6, SHADE, 0.3);
  heather(put, cx - Math.round(L / 4) - 3, cy + 2, salt + 7);
  heather(put, cx + Math.round(L / 4) + 2, cy - 4, salt + 8);
}

// A bog pit: a hollow cut in the peat with spade-squared sides, rusty brown water standing in it with an oily
// film of rust on it, turves of peat drying, rusty lumps heaped beside, reeds about the edge.
function bogPit(put, cx, cy, worn, salt) {
  const r = 3.5 + 4.5 * Math.sqrt(worn);
  const ph = hash(salt, 51) * 6.28;
  const R = a => r * (1 + 0.2 * Math.sin(2 * a + ph) + 0.1 * Math.sin(3 * a + ph * 1.3));
  const S = Math.ceil(r * 1.4) + 2;
  const EDGE = hex('#5a4630'), FAR = hex('#2a2018'), NEAR = hex('#6a5034'), NEAR2 = hex('#5a4228'), FL = hex('#3e3022'), FL2 = hex('#33291e');
  const WAT = hex('#4e3e26'), WAT2 = hex('#5a4628'), FILM = hex('#8a5a30'), FILM2 = hex('#a0683a'), SHEEN = hex('#6f7a70'), SKY = hex('#7c6a4a');
  fineFill(put, cx, cy, -S, -S, S, S, (x, y, gx, gy) => {
    const a = Math.atan2(y, x), f = Math.hypot(x, y) / R(a);
    if (f >= 1.15) return null;
    if (f >= 1) return [...(hash(gx, gy, 54) < 0.25 ? shift(EDGE, 14) : EDGE), 0.7];
    // the cut sides, squared off by the spade in courses
    let col = f > 0.75 ? (x + y < 0 ? ((gy % 3 === 0) ? shift(FAR, 10) : FAR) : ((gx + (gy >> 1)) % 4 === 0 ? NEAR2 : NEAR)) : (f > 0.5 ? FL : FL2);
    if (f < 0.62 && y > -r * 0.25) {
      const film = lowNoise(gx, gy, 5, salt + 55);
      col = film > 0.62 ? (film > 0.7 ? FILM2 : FILM) : hash(gx >> 1, gy, 53) < 0.12 ? WAT2 : WAT;
      if (film > 0.56 && film <= 0.62 && (gx + gy) % 2 === 0) col = SHEEN; // the oily sheen at the film's edge
      if (y < 1 && f < 0.3) col = SKY;
    }
    return col;
  });
  // the heap of bog ore: knobbly rust-brown lumps, lit on top, growing as more is dug
  const hx = cx + Math.round(r) + 3, hy = cy + 3, hr = 2.2 + worn * 2.2;
  const ORE = ['#5a3018', '#7e4422', '#a0592c', '#c27a44'].map(hex);
  heap(put, hx, hy, hr * 1.35, hr, salt + 61, l => ORE[l > 0.5 ? 3 : l > 0.05 ? 2 : l > -0.45 ? 1 : 0], 1.3);
  // turves of peat laid out to dry, below the pit
  const F = put.fine, tx = (cx - Math.round(r) + 1) * RES, ty = (cy + Math.round(r) + 2) * RES, k2 = K2;
  for (let k = 0; k < 3; k++) for (let y = 0; y < 3 * k2; y++) for (let x = 0; x < 4 * k2; x++) {
    // each turf a squared brick: lit top, the cut face below with the spade's line, the end in shade
    const X = tx + k * 5 * k2, Y = ty + (k % 2) * k2;
    let c = y < k2 ? (y === 0 ? hex('#6e583e') : hex('#5e4a34')) : x >= 4 * k2 - k2 ? hex('#2e2418') : y === 2 * k2 ? hex('#3a2c20') : hex('#433426');
    if (y < k2 && x === 0) c = hex('#7a6448');
    F(X + x, Y + y, c);
    if (y === 3 * k2 - 1) F(X + x + k2, Y + y + 1, SHADE, 0.3);
    if (x === 4 * k2 - 1) F(X + x + 1, Y + y + k2 >> 0, SHADE, 0.25);
  }
  // a few reeds left standing at the rim
  reeds(put, cx - Math.round(r) - 2, cy + 2, salt + 1);
  reeds(put, cx + 2, cy - Math.round(r) - 1, salt + 2);
}

// A cut stump: a pale face of growth rings in a ring of bark, greying as the years pass; chips about it.
function stump(put, x, y, age, salt) {
  const F = put.fine, X = x * RES, Y = y * RES, r = 2 + (hash(salt, 1) < 0.5 ? 1 : 0);
  // the roots spreading under the bark, then the face
  const ROOT = hex('#4e3622');
  for (const [dx, dy] of [[-r - 1, 1], [r + 1, 0], [0, r + 1], [-1, -r - 1]]) if (hash(salt, dx, dy) < 0.7) { F(X + dx, Y + dy, ROOT); F(X + dx + 1, Y + dy + 1, SHADE, 0.3); }
  logEnd(put, X, Y, r, salt, age >= 6);
  if (age >= 11) for (let k = 0; k < 3; k++) F(X - 1 + k, Y - 1 + (k & 1), hex('#6f7a46'), 0.8); // moss on the old face
}

// A young tree: a small round bush of light green, leaves clumped, lit to the upper left.
function sapling(put, x, y, r, salt) {
  const S = r + 1;
  shadowFine(put, x, y, -S, -S, S + 2, S + 2, (xx, yy) => Math.hypot(xx - 1, yy - 1) < r, 0.35);
  const EDGE = hex('#46613a'), LIT = hex('#a3bb66'), MIDC = hex('#86a352'), DARK = hex('#6a8743'), HI = hex('#b9cc7c');
  fineFill(put, x, y, -S, -S, S, S, (xx, yy, gx, gy) => {
    const n = lowNoise(gx, gy, 2, salt), dd = Math.hypot(xx, yy) + (n - 0.5) * 0.7;
    if (dd >= r) return null;
    const l = -(xx + yy) / r + (n - 0.5) * 0.9 + (hash(gx, gy, salt) - 0.5) * 0.3;
    return dd > r - 0.6 && xx + yy > -r * 0.5 ? EDGE : l > 0.9 ? HI : l > 0.4 ? LIT : l > -0.3 ? MIDC : DARK;
  });
}

// A woodcutters' camp: a low bark-roofed hut, a stack of cut logs showing their ringed ends, a chopping block and a sawhorse.
function camp(put, cx, cy, salt) {
  const F = put.fine, k = K2;
  // ground beaten bare, a scatter of pale chips
  yardWash(put, cx, cy, 12, 9, '#8f8457', 0.6, 1.4, 61);
  const CHIP = hex('#d8c496'), CHIP2 = hex('#b89c6a');
  for (let q = 0; q < 46; q++) {
    const a = hash(salt, q, 62) * 6.28, rr = 0.15 + Math.sqrt(hash(salt, q, 63)) * 0.75;
    const fx = Math.round((cx + Math.cos(a) * rr * 12) * RES), fy = Math.round((cy + Math.sin(a) * rr * 9) * RES), h = hash(salt, q, 64), L = 2 + (h * 3 | 0), along = h < 0.5;
    for (let i = 0; i < L; i++) F(fx + (along ? i : 0), fy + (along ? 0 : i), i === 0 ? CHIP : CHIP2, 0.9);
    F(fx + (along ? 1 : 1), fy + (along ? 1 : L), SHADE, 0.25);
  }
  // the hut, up and to the left: strips of bark laid down the slopes in overlapping courses, a round ridge pole, a dark doorway
  const hx = cx - 11, hy = cy - 8, L = 10, D = 7, mid = 3;
  boxShadow(put, hx + 2, hy + 1, L + 1, D + 2, 0.3);
  const UP = hex('#7d6548'), LO = hex('#5e4a33'), RIDGE = ['#a88e6a', '#93795a', '#5e4a33', '#40311f'].map(hex), EDGE = hex('#3a2c1c');
  fineFill(put, hx, hy, 0, 0, L, D, (x, y, gx, gy) => {
    const fx = Math.floor(x * RES), fy = Math.floor(y * RES), W = L * RES, H = D * RES, e = 2 * k, dr = fy - mid * RES;
    if ((fx < e || fx >= W - e) && (fy < e || fy >= H - e)) return null;
    let col = y < mid ? UP : LO;
    if (dr >= -2 * k && dr < 2 * k) col = RIDGE[Math.min(3, Math.floor((dr + 2 * k) / k))];
    else {
      const sw = 3 * k, strip = Math.floor((fx + hash(fy >> 3, 0, salt) * 2 * k) / sw), i = (fx + Math.floor(hash(fy >> 3, 0, salt) * 2 * k)) % sw;
      col = shift(col, (hash(strip, y < mid ? 1 : 2, salt) - 0.5) * 22 | 0);
      if (i === sw - 1) col = shift(col, -16);                     // the gaps between the strips
      else if (i === 0) col = shift(col, 8);                       // each strip's lit edge
      const course = (fy - (y < mid ? 0 : mid * RES + 2 * k)) % (6 * k);
      if (course === 0) col = shift(col, -12); else if (course === 1) col = shift(col, 6); // the strips overlap in courses
      if (fy === 0) col = shift(col, 10);
    }
    if (fy >= H - e || fx < e || fx >= W - e) col = fy === H - e ? shift(EDGE, 12) : EDGE;
    return col;
  });
  for (let fx = 2 * k; fx < (L - 1) * RES; fx++) for (let j = 0; j < 2 * k; j++) F(hx * RES + fx, (hy + D) * RES + j, hex(j === 0 ? '#c4b088' : j < k ? '#b9a47a' : '#a08c64'));
  for (let fy = 0; fy < 2 * k; fy++) for (let fx = 0; fx < 3 * k; fx++) F((hx + 4) * RES + fx, (hy + D) * RES + fy, fx === 0 ? hex('#6a4c30') : fx === 1 ? hex('#4a3420') : hex(fy < k ? '#1e140c' : '#2e2014'));
  // the woodpile: three courses of two logs, bark lit on top, the ringed ends on the near side
  const px = cx + 1, py = cy - 6;
  boxShadow(put, px + 1, py + 1, 12, 8, 0.28);
  for (let row = 0; row < 3; row++) for (let sub = 0; sub < 2; sub++) {
    const y = (py + row * 2) * RES + sub * RES, len = ((row === 0 ? 9 : 11) - (hash(row, sub, salt) < 0.4 ? 1 : 0)) * RES, x0 = (px + (row === 0 ? 1 : 0)) * RES;
    logSide(put, x0, y, len, RES, salt + row * 2 + sub);
    logEndF(put, x0 + len, y + RES / 2, RES / 2 + 0.3, salt + row * 3 + sub, false);
  }
  for (let fx = 0; fx < 11 * RES; fx++) for (let j = 0; j < k; j++) F(px * RES + fx, (py + 6) * RES + j, hex('#3e2a18'), 0.8 - j * 0.3);
  // a split log lying by the pile, its pale split face up, the grain running along it
  for (let fx = 0; fx < 7 * RES; fx++) {
    const X = px * RES + fx, Y = (py + 9) * RES;
    for (let j = 0; j < 2 * k; j++) F(X, Y + j, hex(fx < 2 ? '#e0c48c' : ((fx >> 2) + j) % 5 === 0 ? '#b8965e' : j === 0 ? '#d6b67c' : '#c8a66e'));
    for (let j = 0; j < k; j++) F(X, Y + 2 * k + j, hex(j === 0 ? '#6e4e30' : '#4e3420'));
    F(X + k, Y + 3 * k, SHADE, 0.3);
  }
  // chopping block: a round of trunk, bark down its side, its face ringed and hacked, an axe sunk in it
  const bx = cx - 3, by = cy + 4, R = (2 + 0.6) * k - 0.6, BX = bx * RES, BY = by * RES;
  for (let y = 0; y <= Math.ceil(R) + 2 * k; y++) for (let x = -Math.ceil(R); x <= Math.ceil(R); x++) {
    if (Math.abs(x + 0.5) >= R || y < Math.sqrt(Math.max(0, R * R - (x + 0.5) ** 2)) * 0.1) continue;
    if (y > Math.sqrt(Math.max(0, R * R - (x + 0.5) ** 2)) + 2 * k) continue;
    F(BX + x, BY + y, LOG_BARK[x < -R * 0.4 ? 1 : x < R * 0.4 ? 2 : 3]);
  }
  for (let x = 0; x < 2 * R; x++) F(BX - R + x + k, BY + R + 2 * k, SHADE, 0.3);
  logEndF(put, BX, BY, R, salt + 9, true);
  for (let i = -2; i <= 1; i++) F(BX + i, BY - 1 + (i & 1), hex('#5a4028'));                 // the blade's cut in the face
  const HAFT = hex('#9a7248'), HAFTD = hex('#5a3c22');
  for (let i = 0; i < 4 * k; i++) { F(BX - 1 - i, BY - 2 - i, HAFT); F(BX - i, BY - 2 - i, HAFTD); F(BX - i + 1, BY - i, SHADE, 0.25); } // the haft
  const HX = BX - 4 * k - 1, HY = BY - 4 * k - 2;
  for (const [x, y, c] of [[0, 0, '#c8ced0'], [1, 0, '#b4babc'], [-1, 1, '#9aa0a2'], [0, 1, '#8a9092'], [1, 1, '#7d8486'], [-1, 2, '#7d8486'], [0, 2, '#6a7072'], [2, -1, '#9aa0a2'], [1, -1, '#b4babc']]) F(HX + x, HY + y, hex(c));
  // sawhorse: two crossed pairs of legs and a bar, a log laid on it
  const sx = cx + 7, sy = cy + 4, LEG = hex('#5b3e24'), LEGL = hex('#7a5634');
  for (let i = -2 * RES; i <= 2 * RES; i++) for (const ox of [0, 6 * RES]) {
    for (let w = 0; w < k; w++) { F(sx * RES + ox + i + w, sy * RES + i, w ? LEG : LEGL); F(sx * RES + ox + i + w, sy * RES - i, w ? LEG : LEGL); }
    F(sx * RES + ox + i + k, sy * RES + i + 1, SHADE, 0.25);
  }
  for (let fx = -k; fx <= 6 * RES + k; fx++) for (let j = 0; j < k; j++) F(sx * RES + fx, sy * RES + j, hex(j ? '#6b4a2b' : '#8b6a42'));
  logSide(put, sx * RES - 2 * k, sy * RES - 5, 6 * RES + 4 * k, 5, salt + 11);
  logEndF(put, sx * RES + 6 * RES + 2 * k, sy * RES - 2.5, 2.6, salt + 11, false);
}

// --- Big buildings: roofs, walls and the work of raising them, at fine scale ---

// A pitched roof seen from above-front at fine scale: courses of tile with a lit lip and a shadowed underside,
// staggered joints (or ragged straw for thatch), a crisp capped ridge, an eave, darker gables, weathering and moss.
// pal: [upper, ridge light, ridge shadow, lower, eave]; ins(x, y), in world units from (x0, y0), trims the outline;
// hip(x) > 0 marks the rounded or hipped ends, which are lit on the left and shaded on the right.
function roofFine(put, x0, y0, L, D, pal, salt, ins, hip, thatch) {
  const P = pal.map(c => typeof c === 'string' ? hex(c) : c), F = put.fine;
  const W = L * RES, H = D * RES, mid = Math.floor(D / 2) * RES, BX = x0 * RES, BY = y0 * RES;
  const MOSS = ['#5a6a3c', '#6f7a46', '#848c52'].map(hex);
  const jit = [0, 1, 2, 3, 0, 2, 1, 3].map(k => (k + Math.floor(hash(salt, k) * 4)) % 4);
  for (let fy = 0; fy < H; fy++) for (let fx = 0; fx < W; fx++) {
    const x = (fx + 0.5) / RES, y = (fy + 0.5) / RES;
    if (ins && !ins(x, y)) continue;
    const gx = BX + fx, gy = BY + fy, up = fy < mid - 1;
    let col;
    if (fy >= H - RES) col = fy === H - RES ? shift(P[4], 16) : P[4];                       // the eave: tile ends, then the dark underside
    else if (fy >= mid - 2 && fy < mid + 2) {                                                // the ridge, capped
      col = fy === mid - 2 ? P[1] : fy === mid - 1 ? shift(P[1], 14) : fy === mid ? P[2] : shift(P[2], -10);
      if (fx % 6 === 0) col = shift(col, -14);
    } else {
      const dist = up ? mid - 3 - fy : fy - mid - 2, row = dist % 3, course = (dist / 3) | 0;
      col = up ? P[0] : P[3];
      if (row === 2) col = shift(col, up ? 14 : 9);                                         // the lip of the course, catching light
      else if (row === 0) col = shift(col, up ? -10 : -16);                                 // under the lip of the course above
      if (thatch) { if (hash(gx, course, salt) < 0.3) col = shift(col, row === 0 ? -6 : 8); else if (hash(gx, gy, salt + 2) < 0.12) col = shift(col, -10); }
      else if (row !== 0 && (fx + jit[course & 7]) % 4 === 0) col = shift(col, -12);         // the joints between the tiles
      const h = hash(gx, gy, salt);
      if (h < 0.06) col = shift(col, -9); else if (h > 0.96) col = shift(col, 9);           // grain and chips
      if (lowNoise(gx, gy, 10, salt + 4) > 0.68) col = shift(col, -8);                      // weathered patches
      const m = up ? 0 : lowNoise(gx, gy, 3, salt + 3) * 0.8 + lowNoise(gx, gy, 9, salt + 5) * 0.4;
      if (m > 0.86 && h < 0.8) col = mixC(col, MOSS[row === 2 ? 2 : row === 0 ? 0 : 1], m > 0.95 ? 0.8 : 0.55); // cushions of moss on the damp side
    }
    if (hip) { const e = hip(x); if (e > 0) col = shift(col, x < L / 2 ? 8 : -14); }
    if (fx === 0 || fx === W - 1 || (ins && (!ins(x - 1 / RES, y) || !ins(x + 1 / RES, y)))) col = shift(col, -26); // the gables
    else if (fx === 1 || fx === W - 2) col = shift(col, -12);
    F(gx, gy, col);
  }
}
// A wall of dressed stone at fine scale: courses of stones of their own tints, mortar between, lit on their
// upper edges, darker at the foot. (x0, y0, L, h) in world pixels.
function stoneWall(put, x0, y0, L, h, salt) {
  const T = ['#a7a397', '#9a968a', '#b2aea2', '#8f8b80'].map(hex), MORT = hex('#6e6b62');
  fineFill(put, x0, y0, 0, 0, L, h, (x, y, gx, gy) => {
    const fy = Math.floor(y * RES), row = (fy / 3) | 0, ir = fy % 3, k = Math.floor(x * RES) + row * 3 + Math.floor(hash(row, salt) * 5);
    if (ir === 2 || k % 5 === 0) return fy >= h * RES - 2 ? shift(MORT, -12) : MORT;
    let col = T[Math.floor(hash(Math.floor(k / 5), row, salt) * 4)];
    if (ir === 0) col = shift(col, 12);
    if (fy >= h * RES - 2) col = shift(col, -20);
    return hash(gx, gy, salt + 1) < 0.05 ? shift(col, -14) : col;
  });
}
// A wall of upright planks at fine scale, a beam along its head, a darker foot.
function plankWall(put, x0, y0, L, h, salt, light = '#a8865a', dark = '#8a6a44') {
  const A = hex(light), B = hex(dark), GAP = hex('#4a321e'), BEAM = hex('#6b5034');
  fineFill(put, x0, y0, 0, 0, L, h, (x, y, gx, gy) => {
    const fx = Math.floor(x * RES), fy = Math.floor(y * RES);
    if (fy === 0) return shift(BEAM, 18);
    if (fy === h * RES - 1) return BEAM;
    if (fx % 3 === 2) return GAP;
    let col = hash((fx / 3) | 0, 0, salt) < 0.5 ? A : B;
    if (fx % 3 === 0) col = shift(col, 10);
    return hash(gx, gy, salt) < 0.05 ? shift(col, -14) : col;
  });
}

// The raising of a building, in fine timber or stone: the plot pegged out, timber or stone stacked by once paid for,
// then posts and sills, tie beams, rafters climbing to the ridge, and scaffold poles with ledgers and a ladder.
function raising(put, x0, y0, L, D, b, stone) {
  const F = put.fine, X = x0 * RES, Y = y0 * RES, W = L * RES, H = (D + 2) * RES, p = b.progress || 0;
  const POST = hex('#4a321e'), POSTL = hex('#6b4a2b'), BEAM = hex('#8b6a42'), BEAML = hex('#a8865a'), RAF = hex('#7a5a36');
  const ST = ['#9c998e', '#827f75', '#b4b0a4'].map(hex), CORD = hex('#d8cfae');
  // the line of the walls: stones laid for a stone building, pegs and cord for a timber one
  for (let fx = 0; fx < W; fx++) for (const fy of [0, H - 1]) {
    if (stone) { if (hash(fx >> 1, fy, X) < 0.85) F(X + fx, Y + fy, ST[(fx >> 2) % 2 ? 0 : (hash(fx >> 2, fy, Y) < 0.5 ? 1 : 2)]); }
    else F(X + fx, Y + fy, fx % 8 === 0 ? POST : CORD, fx % 8 === 0 ? 1 : 0.55);
  }
  for (let fy = 0; fy < H; fy++) for (const fx of [0, W - 1]) {
    if (stone) { if (hash(fx, fy >> 1, Y) < 0.85) F(X + fx, Y + fy, ST[(fy >> 2) % 2 ? 0 : 1]); }
    else F(X + fx, Y + fy, fy % 8 === 0 ? POST : CORD, fy % 8 === 0 ? 1 : 0.55);
  }
  if (b.paid && !ISO_BODY) for (let k = 0; k < 3; k++) { // a stack of squared timber, ends showing, or of dressed stone
    const sx = X + W + 2 * RES, sy = Y + (3 + k * 2) * RES;
    for (let fx = 0; fx < 6 * RES; fx++) {
      if (stone) { F(sx + fx, sy, fx % 5 === 4 ? ST[1] : shift(ST[2], 10)); F(sx + fx, sy + 1, fx % 5 === 4 ? ST[1] : ((fx + k) % 3 ? ST[2] : ST[0])); F(sx + fx, sy + 2, ST[1]); }
      else { F(sx + fx, sy, BEAML); F(sx + fx, sy + 1, fx % 5 === 2 ? RAF : BEAM); F(sx + fx, sy + 2, POSTL); }
      F(sx + fx + 1, sy + 3, SHADE, 0.3);
    }
    if (!stone) { F(sx + 6 * RES, sy, hex('#d6b67c')); F(sx + 6 * RES, sy + 1, hex('#c6a36a')); F(sx + 6 * RES, sy + 2, hex('#a8874f')); }
  }
  if (p <= 0 || ISO_BODY) return;
  // walls rising (stone) or posts and sills (timber)
  const post = (fx, fy) => { F(fx, fy, POSTL); F(fx + 1, fy, POST); F(fx, fy + 1, POST); F(fx + 1, fy + 1, POST); F(fx + 2, fy + 1, SHADE, 0.35); F(fx + 1, fy + 2, SHADE, 0.35); F(fx + 2, fy + 2, SHADE, 0.2); };
  if (stone) {
    const t = Math.max(2, Math.round(p * 6));
    for (let fy = 1; fy < H - 1; fy++) for (let fx = 1; fx < W - 1; fx++) {
      const e = Math.min(fx - 1, fy - 1, W - 2 - fx, H - 2 - fy);
      if (e >= t) continue;
      let col = ST[Math.floor(hash(fx >> 2, fy >> 1, X + 3) * 3)];
      if (fy % 2 === 0 || (fx + (fy >> 1) * 2) % 5 === 0) col = shift(col, -18);
      if (e === t - 1) col = shift(col, 14);
      F(X + fx, Y + fy, col);
    }
  } else {
    for (let fx = 2; fx < W - 2; fx++) for (const fy of [2, H - 4]) { F(X + fx, Y + fy, BEAML); F(X + fx, Y + fy + 1, BEAM); }
    for (let fx = 2; fx < W - 3; fx += 4 * RES) for (const fy of [1, H - 5]) post(X + fx, Y + fy);
    post(X + W - 4, Y + 1); post(X + W - 4, Y + H - 5);
  }
  // tie beams and rafters across, as far along as the raising has come; the ridge pole once half done
  const upTo = Math.floor((W - 4) * Math.min(1, p * 1.25));
  for (let fx = 2; fx < 2 + upTo; fx += 3 * RES) for (let fy = 3; fy < H - 4; fy++) { F(X + fx, Y + fy, fy === (H >> 1) ? POST : RAF); F(X + fx + 1, Y + fy, SHADE, 0.3); }
  if (p > 0.5) for (let fx = 2; fx < W - 2; fx++) { F(X + fx, Y + (H >> 1) - 1, BEAML); F(X + fx, Y + (H >> 1), POSTL); F(X + fx + 1, Y + (H >> 1) + 1, SHADE, 0.3); }
  // scaffold before the near wall: poles, a ledger board along them, and a ladder leaning at the end
  const sy = Y + H + 2;
  for (let fx = 2; fx < W; fx += 5 * RES) { F(X + fx, sy, POST); F(X + fx, sy + 1, POST); F(X + fx + 1, sy + 1, SHADE, 0.3); }
  for (let fx = 0; fx < W; fx++) { F(X + fx, sy - 1, BEAML); F(X + fx + 1, sy, SHADE, 0.25); }
  for (let k = 0; k < 7; k++) { F(X - 2, Y + H - k * 2, BEAM); F(X - 2, Y + H - k * 2 - 1, BEAM); F(X - 5, Y + H - k * 2, BEAM); F(X - 5, Y + H - k * 2 - 1, BEAM); F(X - 4, Y + H - k * 2, POSTL); F(X - 3, Y + H - k * 2, POSTL); }
}

// The granary: stone walls under a tiled roof, standing clear of the ground on staddle stones.
function granary(put, cx, cy, b) {
  const P = tileRoof(cx * 7 + cy);
  const L = 13, D = 9, x0 = cx - 6, y0 = cy - 6, F = put.fine;
  if (!b.built) {
    raising(put, x0, y0, L, D, b, true);
    if (b.paid) for (const [x, y] of [[2, 2], [L - 3, 2], [2, D - 1], [L - 3, D - 1], [6, 5]]) staddle(put, (x0 + x) * RES, (y0 + y) * RES);
    return;
  }
  if (ISO_BODY) return;
  boxShadow(put, x0 + 2, y0 + 2, L, D + 5, 0.32);
  roofFine(put, x0, y0, L, D, P, cx * 3 + cy);
  // stone wall below the eaves with a small planked door, then the dark gap under the floor and the staddles
  stoneWall(put, x0, y0 + D, L, 2, cx + cy);
  doorFine(put, (x0 + 6) * RES, (y0 + D) * RES, 3, 4);
  for (let fx = 0; fx < L * RES; fx++) for (let k = 0; k < RES; k++) F(x0 * RES + fx, (y0 + D + 2) * RES + k, [20, 16, 10], k === 0 ? 0.6 : 0.4);
  for (const x of [1, 6, 11]) staddle(put, (x0 + x) * RES, (y0 + D + 2) * RES);
}
// A mill: the same round-capped windmill as the farm village's own. Its sails are drawn by the map (main.js) so they
// can turn; with still set (the placing ghost), they are drawn here, standing level, with their shadow.
function windmill(put, cx, cy, b, still) {
  const F = put.fine;
  if (!b.built) { raising(put, cx - 6, cy - 6, 12, 10, b, false); return; }
  if (ISO_BODY) return;
  const X = cx * RES, Y = cy * RES;
  windmillCap((dx, dy, col, a) => F(X + dx, Y + dy, col, a));
  if (!still) return;
  const hx = X + SAIL_HUB[0] * RES, hy = Y + SAIL_HUB[1] * RES, L = 20 * RES;
  const FRAME = hex('#5b4632'), FRAMEL = hex('#76604a'), CLOTH = hex('#e6dbbf'), CLOTHL = hex('#efe6cd'), CLOTH2 = hex('#cfc2a0');
  // the shadow of the whole wheel, cast down and to the right (as the turning sails' shadow is)
  const sh = new Set();
  for (let k = -L; k <= L; k++) for (let w = 0; w < 5; w++) { sh.add((hx + 12 + k) + ',' + (hy + 14 + w)); sh.add((hx + 10 + w + Math.round(k * 0.55)) + ',' + (hy + 16 + Math.round(k * 0.4))); }
  for (const q of sh) { const [x, y] = q.split(',').map(Number); F(x, y, SHADE, 0.22); }
  // the two level sails, edge-on: the stock, and the cloth on its upper side
  for (const s of [-1, 1]) for (let k = 0; k < L; k++) {
    const x = hx + s * k;
    F(x, hy + 4, FRAME); F(x, hy + 5, FRAMEL);
    if (k >= 6 && k < L - 2) { F(x, hy, FRAME); F(x, hy + 1, CLOTHL); F(x, hy + 2, k % 4 ? CLOTH : CLOTH2); F(x, hy + 3, CLOTH); }
  }
  for (let y = -2; y < 4; y++) for (let x = -3; x < 3; x++) F(hx + x, hy + 2 + y, x + y < -1 ? hex('#5a4028') : hex('#3e2a1a'));
}

// The bakehouse: a little cottage under red tile, a cob oven humped onto its end, a chimney, and a stack of oven wood.
function bakehouse(put, cx, cy, b) {
  const P = tileRoof(cx * 5 + cy * 3), F = put.fine;
  const L = 9, D = 7, x0 = cx - 7, y0 = cy - 5;
  if (!b.built) { raising(put, x0, y0, L, D, b, false); return; }
  if (!ISO_BODY) bakeBody(put, cx, cy, P, F, L, D, x0, y0);
  // a stack of split oven wood against the west wall, ends showing
  if (!ISO_BODY) for (let c = 0; c < 2; c++) for (let k = 0; k < 4 - c; k++) logEnd(put, (x0 - 1) * RES - 3 - c * 4, (y0 + 3) * RES + k * 4 + c * 2, 1, cx + k + c * 5, c > 0);
}
function bakeBody(put, cx, cy, P, F, L, D, x0, y0) {
  boxShadow(put, x0 + 2, y0 + 2, L, D + 3, 0.32);
  // the oven: a dome of daubed clay on the east end, lit top-left, sooty mouth facing down
  const OX = (x0 + L + 2) * RES + 2, OY = (y0 + D) * RES - 1, R = 6;
  const CL = ['#c98f52', '#b97d45', '#a66a38', '#8a5530'].map(hex);
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const d = Math.hypot(x, y * 1.1); if (d < R + 0.5) F(OX + x + 3, OY + y + 4, SHADE, 0.3); }
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const d = Math.hypot(x, y * 1.1); if (d >= R + 0.3) continue;
    const l = (x + y) / R + d / R * 0.6;
    let col = CL[Math.max(0, Math.min(3, Math.round(l + 1)))];
    if (hash(OX + x, OY + y, 3) < 0.1) col = shift(col, -12);
    F(OX + x, OY + y, col);
  }
  for (let y = 0; y < 4; y++) for (let x = -2; x <= 2; x++) F(OX + x, OY + R - 3 + y, y === 0 ? hex('#3a2416') : x === 0 && y > 1 ? hex('#a8461e') : hex('#1e140c'));
  for (let x = -3; x <= 3; x++) F(OX + x, OY + R - 4, hex('#5a5550'), 0.7); // soot over the mouth
  roofFine(put, x0, y0, L, D, P, cx * 3 + cy);
  // daub wall and door below the eaves
  const DAUB = hex('#cdb98e'), FOOT = hex('#a8936a');
  for (let fx = 0; fx < L * RES; fx++) for (let fy = 0; fy < 2 * RES; fy++) F(x0 * RES + fx, (y0 + D) * RES + fy, fy === 2 * RES - 1 ? FOOT : fy === 0 ? shift(DAUB, -24) : DAUB);
  doorFine(put, (x0 + 3) * RES, (y0 + D) * RES, 3, 4);
  // a stone chimney at the oven end of the ridge, with a wisp of smoke
  const chx = (x0 + L - 3) * RES, chy = (y0 + 2) * RES;
  for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) F(chx + x, chy + y, y < 2 && x > 0 && x < 3 ? hex('#24180e') : hex(x === 0 || y === 0 ? '#b2aea2' : (x + y) % 3 ? '#9a968a' : '#7e7b72'));
  F(chx + 4, chy + 2, SHADE, 0.35); F(chx + 4, chy + 3, SHADE, 0.35); F(chx + 4, chy + 4, SHADE, 0.35);
  for (let k = 0; k < 7; k++) F(chx + 1 + Math.round(Math.sin(k * 0.9) + k * 0.4), chy - 2 - k, hex('#d8d4c8'), 0.45 - k * 0.05);
}
// A staddle stone: a round cap, lit on its upper left, on a tapering foot. Fine coordinates of the cap's top left.
function staddle(put, fx, fy) {
  const F = put.fine, C = ['#c3c0b4', '#a9a69b', '#9c998e', '#7e7b72', '#66635b'].map(hex);
  const cap = [[1, 0, 1], [2, 0, 1], [0, 1, 0], [1, 1, 1], [2, 1, 2], [3, 1, 3], [0, 2, 2], [1, 2, 2], [2, 2, 3], [3, 2, 3], [1, 3, 4], [2, 3, 4]];
  for (const [x, y, c] of cap) F(fx + x, fy + y, C[c]);
  F(fx + 1, fy + 4, C[3]); F(fx + 2, fy + 4, C[4]); F(fx + 3, fy + 4, SHADE, 0.35); F(fx + 4, fy + 2, SHADE, 0.3); F(fx + 3, fy + 3, SHADE, 0.35);
}

// The longhouse: a long, low hall under a tiled roof with rounded ends, daubed walls between posts, a door and two smoke holes.
function longhouse(put, cx, cy, b) {
  const P = tileRoof(cx * 7 + cy);
  const L = 38, D = 11, x0 = cx - 19, y0 = cy - 7, F = put.fine;
  const ex = x => Math.max(0, Math.abs(x - L / 2) - (L / 2 - 4));
  const inside = (x, y) => Math.hypot(ex(x) / 4, (y - D / 2) / (D / 2)) < 1;
  if (!b.built) { raising(put, x0, y0, L, D - 2, b, false); return; }
  if (ISO_BODY) return;
  shadowFine(put, x0 + 2, y0 + 3, 0, 0, L, D, inside, 0.32);
  roofFine(put, x0, y0, L, D, P, cx * 3 + cy, inside, ex);
  // wall below the eaves: pale daub between dark posts, a planked door
  const DAUB = hex('#cdb98e'), DAUB2 = hex('#bfa97c'), FOOT = hex('#a8936a'), PST = hex('#5b3e24'), PSTL = hex('#7a5634');
  for (let fx = 4 * RES; fx < (L - 4) * RES; fx++) for (let fy = 0; fy < 2 * RES; fy++) {
    let col = fy >= 2 * RES - 1 ? FOOT : fy === 0 ? shift(DAUB, -24) : hash(x0 * RES + fx, fy, 7) < 0.2 ? DAUB2 : DAUB;
    if (fx % (4 * RES) === 0) col = PSTL; else if (fx % (4 * RES) === 1) col = PST;
    F(x0 * RES + fx, (y0 + D) * RES + fy, col);
  }
  doorFine(put, (x0 + 18) * RES - 1, (y0 + D) * RES, 6, 4);
  // smoke holes on the ridge, a thin smoke going up from them
  const mid = Math.floor(D / 2);
  for (const x of [11, 27]) {
    for (let k = 0; k < 4; k++) { F((x0 + x) * RES + k, (y0 + mid - 1) * RES, hex('#3a2a18')); F((x0 + x) * RES + k, (y0 + mid - 1) * RES + 1, hex('#24180e')); }
    for (let k = 0; k < 6; k++) F((x0 + x) * RES + 1 + Math.round(Math.sin(k * 0.9) + k * 0.4), (y0 + mid - 1) * RES - 2 - k, hex('#d8d4c8'), 0.4 - k * 0.05);
  }
}

// --- Workshops: the tannery, the weaving shed and the smithy ---

// A pitched roof seen from above-front, as on the houses: lit upper slope, a ridge, a shaded lower slope and an eave.
// pal: [upper, ridge light, ridge shadow, lower, eave]; course: how strongly the straw or slates show (now drawn in fine courses).
function shopRoof(put, x0, y0, L, D, pal, course, salt) {
  roofFine(put, x0, y0, L, D, pal, salt, (x, y) => !((x < 0.5 || x > L - 0.5) && (y < 0.5 || y > D - 0.5)));
}
const SHADE = [30, 25, 15];
// A roof in the cottages' red tile, one of their three tints, as a shopRoof palette.
function tileRoof(salt) {
  const [base, light, dark, line] = ROOFS[Math.floor(hash(salt, 5, 9) * 3) % 3].map(hex);
  const mix = (a, b, t) => '#' + a.map((v, i) => Math.round(v * (1 - t) + b[i] * t).toString(16).padStart(2, '0')).join('');
  return [mix(light, base, 0.5), mix(light, light, 0), mix(line, dark, 0.34), mix(dark, dark, 0), mix(line, line, 0)];
}
// Where a workshop will stand, and its raising.
function shopFrame(put, x0, y0, L, D, b, stone) { raising(put, x0, y0, L, D, b, stone); }

// The tannery: a low timber shed, soaking pits dark with bark liquor, and hides stretched on frames to dry.
function tannery(put, cx, cy, b) {
  const x0 = cx - 11, y0 = cy - 9, L = 11, D = 7, F = put.fine, k = K2;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, false); return; }
  yardWash(put, cx, cy, 13, 10.5, '#8a7f55', 0.55, 1.3, 71);
  if (!ISO_BODY) {
    boxShadow(put, x0 + 2, y0 + 1, L + 1, D + 3, 0.3);
    shopRoof(put, x0, y0, L, D, tileRoof(cx * 7 + cy), 9, 72);
    plankWall(put, x0 + 1, y0 + D, L - 2, 2, 73);
    doorFine(put, (x0 + 5) * RES - 1, (y0 + D) * RES, 4, 4, '#2e2014');
  }
  // soaking pits: sunk vats lined with planks, the liquor brown and still, a sheen where the sky is in it, a hide soaking
  const RIML = hex('#8d6a43'), RIMD = hex('#5e4429'), LIP = hex('#33281a'), LIQ = hex('#4e3d22'), LIQ2 = hex('#56442a'), SHEEN = hex('#7d6a45'), HIDE = hex('#a88a5c');
  const pit = (px, py, w, h, salt) => {
    boxShadow(put, px + 1, py + 1, w + 2, h + 2, 0.28);
    fineFill(put, px, py, 0, 0, w + 2, h + 2, (x, y, gx, gy) => {
      const fx = Math.floor(x * RES), fy = Math.floor(y * RES), FW = (w + 2) * RES, FH = (h + 2) * RES, e = 2 * k;
      const rim = fx < e || fy < e || fx >= FW - e || fy >= FH - e;
      if (rim && (fx < e || fx >= FW - e) && (fy < e || fy >= FH - e)) return (fx < e && fy < e) ? RIMD : null;
      if (rim) {
        const near = fy < e || fx < e, i = near ? (fy < e ? fy : fx) : (fy >= FH - e ? fy - (FH - e) : fx - (FW - e));
        let c = near ? RIML : RIMD;
        if (i === 0) c = shift(c, 14); else if (i === e - 1) c = shift(c, -14);     // each plank lit on its outer edge
        const along = fy < e || fy >= FH - e ? fx : fy;
        if (along % (6 * k) === 0) c = shift(c, -20);                              // the joints between planks
        if (along % (6 * k) === 2 && i === 1) c = hex('#3a3430');                   // a nail
        return c;
      }
      if (fy < 4 * k || fx < 3 * k) return fy < 4 * k && fx >= 3 * k && fy >= 3 * k ? shift(LIP, 8) : LIP; // the inner side, in shade
      if (fy === 5 * k && fx > 4 * k && fx < FW - 4 * k) return SHEEN;
      if (fy === 5 * k + 1 && fx > 6 * k && fx < FW - 6 * k) return mixC(SHEEN, LIQ, 0.5);
      if (salt === 73 && fx > 5 * k && fx < FW - 4 * k && fy > 6 * k && fy < FH - 3 * k && lowNoise(gx, gy, 3, salt) < 0.7) return fy <= 7 * k ? shift(HIDE, 14) : lowNoise(gx, gy, 2, salt + 1) > 0.6 ? shift(HIDE, -10) : HIDE;
      return lowNoise(gx, gy, 5, salt) > 0.6 ? LIQ2 : LIQ;
    });
  };
  pit(cx + 2, cy - 8, 5, 3, 73); pit(cx + 2, cy - 2, 5, 3, 74); pit(cx + 9, cy - 5, 3, 3, 75);
  // a stirring pole laid across the far pit
  for (let i = 0; i < 9 * RES; i++) {
    const X = (cx + 1) * RES + i, Y = (cy - 3) * RES + Math.floor(i / (8 * k));
    F(X, Y, hex('#a8865a')); F(X, Y + 1, hex('#8b6a42')); F(X, Y + 2, hex('#6b4a2b')); F(X + 1, Y + 3, SHADE, 0.3);
  }
  // drying frames (the flat view; iso stands them up as cards): two posts and a pole, a hide laced into it
  const HAIR = hex('#dcc8a0'), HAIR2 = hex('#cbb085'), RAG = hex('#a88a5c'), LACE = hex('#4a3620');
  const rack = (fx0, fy0, rows, salt) => {
    const w = Math.max(...rows.map(r => r[0] + r[1])) + 1, X = fx0 * RES, Y = fy0 * RES;
    for (let fy = 0; fy < (rows.length + 2) * RES; fy++) for (const px of [X, X + (w + 1) * RES]) for (let i = 0; i < 2 * k; i++) { F(px + i, fy + Y, hex(i < k ? '#7a5634' : '#4a321e')); F(px + 2 * k, fy + Y + 1, SHADE, 0.3); }
    for (let fx = 0; fx <= (w + 1) * RES + 2 * k; fx++) for (let j = 0; j < k; j++) F(X + fx, Y + j, hex(j === 0 ? '#8a6a46' : fx % (6 * k) ? '#6b4a2b' : '#5b3e24'));
    shadowFine(put, fx0 + 1, fy0 + 1, 0, 0, w + 2, rows.length + 1, (x, y) => { const r = rows[Math.floor(y - 1)]; return r && x - 1 >= r[0] && x - 1 < r[0] + r[1]; }, 0.22);
    fineFill(put, fx0 + 1, fy0 + 1, 0, 0, w, rows.length, (x, y, gx, gy) => {
      const r = rows[Math.floor(y)];
      if (!r || x < r[0] || x >= r[0] + r[1]) return null;
      const edge = x < r[0] + 0.5 || x >= r[0] + r[1] - 0.5 || y >= rows.length - 0.5;
      if (edge) return ((gx + gy) % (3 * k) === 0) ? LACE : RAG;
      let col = x + y * 2 < w ? HAIR : HAIR2;
      if (lowNoise(gx, gy, 3 * k, salt) > 0.72) col = mixC(col, RAG, 0.5);
      return col;
    });
  };
  if (!ISO_BODY) rack(cx - 11, cy + 2, [[1, 5], [0, 7], [0, 7], [1, 6], [0, 6], [2, 3]], 76);
  if (!ISO_BODY) rack(cx - 1, cy + 3, [[0, 5], [0, 6], [1, 5], [1, 4]], 77);
}

// The weaving shed: a small tiled shed open on the near side, the loom standing in the mouth with its warp and a
// band of woven cloth, fleeces and skeins hung on a line, a heap of washed wool and a few folded lengths of cloth.
function weavingShed(put, cx, cy, b) {
  const x0 = cx - 9, y0 = cy - 9, L = 13, D = 7, F = put.fine;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, false); return; }
  yardWash(put, cx + 0.5, cy + 1, 12.5, 10, '#8f8a5a', 0.45, 1.2, 81);
  const C1 = hex('#a0704c'), C3 = hex('#7e5438');
  if (!ISO_BODY) weaveBody(put, cx, cy, x0, y0, L, D, F);
  // a line between two posts with fleeces and skeins hung over it
  weaveYard(put, cx, cy, F, C1, C3);
}
function weaveBody(put, cx, cy, x0, y0, L, D, F) {
  boxShadow(put, x0 + 2, y0 + 1, L + 1, D + 4, 0.3);
  shopRoof(put, x0, y0, L, D, tileRoof(cx * 7 + cy), 9, 82);
  // the open side: deep shade under the eaves, a post at each corner
  for (let fx = RES; fx < (L - 1) * RES; fx++) for (let fy = 0; fy < 3 * RES; fy++) F(x0 * RES + fx, (y0 + D) * RES + fy, hex(fy < 2 ? '#2e2216' : fy < 4 ? '#3a2c1c' : '#4e3d27'));
  for (let fy = 0; fy < 3 * RES; fy++) for (const x of [1, L - 2]) { F((x0 + x) * RES, (y0 + D) * RES + fy, hex('#7a5634')); F((x0 + x) * RES + 1, (y0 + D) * RES + fy, hex('#5b3e24')); }
  // the loom: two uprights, a beam, the warp threads a fine pixel apart, and the cloth woven so far in a check
  const lx = (x0 + 3) * RES, ly = (y0 + D) * RES, UPR = hex('#8b6a42'), UPRL = hex('#a8865a');
  const WARP = hex('#e6dcc0'), WARPD = hex('#bfb396'), C1 = hex('#a0704c'), C2 = hex('#946446'), C3 = hex('#7e5438');
  for (let fy = 0; fy < 4 * RES; fy++) for (const x of [0, 7 * RES]) { F(lx + x, ly + fy, UPRL); F(lx + x + 1, ly + fy, UPR); }
  for (let fx = 0; fx <= 7 * RES + 1; fx++) { F(lx + fx, ly, UPRL); F(lx + fx, ly + 1, hex('#7a5a36')); }
  for (let fx = 2; fx < 7 * RES; fx++) {
    for (let fy = 2; fy < 4; fy++) F(lx + fx, ly + fy, fx % 2 ? WARP : WARPD);
    for (let fy = 4; fy < 7; fy++) F(lx + fx, ly + fy, ((fx >> 1) + (fy >> 1)) % 2 ? C1 : C2);
    F(lx + fx, ly + 7, C3);
  }
  for (let fx = 2; fx < 7 * RES; fx++) F(lx + fx, ly + 4, hex('#c8b48c')); // the weft just beaten up
  for (let fx = 0; fx < 9 * RES; fx++) { F(lx + fx + 1, ly + 4 * RES, SHADE, 0.35); F(lx + fx + 1, ly + 4 * RES + 1, SHADE, 0.18); }
}
function weaveYard(put, cx, cy, F, C1, C3) {
  const hx = cx + 6, hy = cy + 3, X = hx * RES, Y = hy * RES;
  if (!ISO_BODY) weaveLine(F, X, Y);
  // a heap of washed wool, cream and soft, in curls
  const WOOL = ['#b5aa8a', '#cdc2a2', '#e2d9bd', '#f2ecd8'].map(hex);
  if (!ISO_BODY) heap(put, cx - 7, cy + 7, 3.6, 2.6, 83, (l, d, gx, gy) => {
    const curl = lowNoise(gx, gy, 1.6, 85) > 0.6;
    return WOOL[Math.max(0, Math.min(3, (l > 0.4 ? 3 : l > -0.35 ? 2 : d > 0.8 ? 0 : 1) - (curl ? 1 : 0)))];
  }, 0.4);
  weaveCloth(F, cx, cy, C1, C3);
}
function weaveLine(F, X, Y) {
  const k = K2;
  for (let fy = 0; fy < 4 * RES; fy++) for (const x of [0, 7 * RES]) for (let i = 0; i < 2 * k; i++) { F(X + x + i, Y + fy, hex(i < k ? '#7a5634' : '#4a321e')); F(X + x + 2 * k, Y + fy + 1, SHADE, 0.3); }
  for (let fx = 0; fx <= 7 * RES + 2 * k; fx++) F(X + fx, Y, hex(fx % 4 ? '#7a5a36' : '#9a7a50'));
  const FL = hex('#e9e1c8'), FL2 = hex('#d6cbad'), FL3 = hex('#f4eedc'), FLD = hex('#b9ac8c');
  for (const dx of [1, 5]) for (let fy = 1; fy < 6 * k; fy++) for (let fx = 0; fx < 5 * k; fx++) { // fleeces, curly, lit to the left
    const u = fx / (5 * k), foot = 5.5 * k + Math.sin(u * 7 + dx) * k * 0.5;
    if (fy > foot) continue;
    const curl = lowNoise(X + dx * RES + fx, Y + fy, 1.8 * k, 84);
    let c = u < 0.35 ? FL3 : u < 0.7 ? FL : FL2;
    if (curl > 0.64) c = shift(c, -14);
    if (fy > foot - k || u > 0.9) c = FLD;
    F(X + dx * RES + fx, Y + fy, c);
    if (fy > foot - 1) F(X + dx * RES + fx + 1, Y + fy + 1, SHADE, 0.3);
  }
  for (let fy = 1; fy < 6 * k; fy++) for (let fx = 0; fx < 3 * k; fx++) { // a skein of dyed yarn, twisted
    const t = ((fx + fy) % (k * 3)) / (k * 3);
    F(X + 3 * RES + k + fx, Y + fy, hex(t < 0.3 ? '#d0b482' : t < 0.75 ? '#b89a6a' : '#8a6c44'));
    if (fy === 6 * k - 1) F(X + 3 * RES + 2 * k + fx, Y + fy + 1, SHADE, 0.3);
  }
}
function weaveCloth(F, cx, cy, C1, C3) {
  // lengths of finished cloth, folded and stacked by the loom: each fold lit on top, its folded edge rounded at the right
  const k = K2, fx0 = (cx - 2) * RES, fy0 = (cy + 8) * RES, W = 7 * k;
  const PAL = [[shift(C1, 14), C1, C3, shift(C3, -14)], ['#dcc8a0', '#c8b48c', '#a8946c', '#8a7654'].map(hex), [shift(C1, 6), shift(C1, -6), shift(C3, -6), shift(C3, -20)]];
  for (let s = 0; s < 3; s++) {
    const P = PAL[s], Y = fy0 + (s - 2) * 2 * k, w = W - (s === 0 ? k : 0);
    for (let fy = 0; fy < 2 * k; fy++) for (let fx = 0; fx < w; fx++) {
      const t = fy / (2 * k);
      let c = P[t < 0.25 ? 0 : t < 0.5 ? 1 : t < 0.8 ? 2 : 3];
      if (fx >= w - 1) c = P[3];
      else if (fx % (2 * k) === 0 && t > 0.25 && t < 0.8) c = shift(c, -6);                 // the weave's check, faint
      F(fx0 + fx, Y + fy, c);
    }
  }
  for (let fx = 0; fx < W; fx++) { F(fx0 + fx + k, fy0 + 2 * k, SHADE, 0.3); F(fx0 + fx + k, fy0 + 2 * k + 1, SHADE, 0.15); }
  for (let fy = -4 * k; fy < 2 * k; fy++) F(fx0 + W, fy0 + fy + 1, SHADE, 0.25);
}

// The bloomery by the smithy: a squat shaft furnace of clay on a footing of stones, its throat glowing,
// a bellows at its foot and a heap of dark slag. Before it is raised: its stones laid in a ring, clay heaped by them.
function bloomery(put, cx, cy, b) {
  const F = put.fine;
  if (!b.built) {
    const ST = ['#9c998e', '#827f75', '#b4b0a4'].map(hex);
    for (let a = 0; a < 26; a++) {
      const fx = Math.round((cx + Math.cos(a / 26 * 6.28) * 3.6) * RES), fy = Math.round((cy + 2 + Math.sin(a / 26 * 6.28) * 3) * RES);
      if (hash(fx, fy, 101) < 0.85) for (let j = 0; j <= 2 * K2; j++) for (let i = 0; i <= 2 * K2; i++) {
        if ((i === 0 || i === 2 * K2) && (j === 0 || j === 2 * K2)) continue;
        if (i === 2 * K2 || j === 2 * K2) { F(fx + i + 1, fy + j + 1, SHADE, 0.3); continue; }
        F(fx + i, fy + j, i + j < K2 ? ST[2] : i + j < 2 * K2 + 1 ? ST[0] : ST[1]);
      }
    }
    if (b.paid) heap(put, cx + 1, cy + 9, 2.4, 1.4, 107, l => hex(l > 0.3 ? '#b88a5c' : l > -0.3 ? '#a87a4e' : '#8a5e3c'));
    if (b.progress > 0) fineFill(put, cx, cy + 2, -3.5, -3, 3.5, 3, (x, y) => { const f = Math.hypot(x / 3.2, y / 2.6); return f < 1 && f > 1 - 0.3 * (1 + b.progress * 3) ? hex(x + y < 0 ? '#a87a54' : '#8a6a44') : null; });
    return;
  }
  // slag heap: glassy black lumps with a grey sheen, out to the side
  if (!ISO_BODY) heap(put, cx - 3, cy + 9, 3.8, 2.4, 103, (l, d, gx, gy) => hex(l > 0.6 ? '#8a847a' : l > 0.25 ? '#5a554e' : l > -0.2 ? '#3e3a34' : hash(gx, gy, 104) < 0.15 ? '#6a3a22' : '#2a2622'), 1.2);
  if (!ISO_BODY) bloomFurnace(put, cx, cy, F);
  if (!ISO_BODY) bloomBellows(put, cx, cy, F);
}
function bloomFurnace(put, cx, cy, F) {
  // the furnace: a round shaft, wider at the foot, the lit side to the upper left
  for (let y = 0; y < 12; y++) for (let x = -6; x <= 6; x++) put(cx + x + 2, cy - 5 + y + 2, SHADE, Math.abs(x) < 5 - y * 0.15 ? 0.3 : 0);
  const CL = ['#5a4330', '#7a5d42', '#937452', '#a88a64', '#b89a72'].map(hex);
  fineFill(put, cx, cy - 5, -6, 0, 6, 10, (x, y, gx, gy) => {
    const half = y < 8 ? 2.4 + Math.sqrt(y) * 1.05 : 5.4;
    if (Math.abs(x) > half + 0.3) return null;
    const fy = Math.floor(y * RES), l = -x / half - (y < 2 ? 0.25 : 0);
    if (y >= 8) { // footing stones, each its own tint, mortar between
      const k = Math.floor((gx + (fy % 2) * 2) / 4);
      if ((gx + (fy % 2) * 2) % 4 === 0 || fy === 17) return hex('#5e5b53');
      return hash(k, fy >> 1, 105) < 0.5 ? (fy === 16 ? hex('#a7a397') : hex('#8f8b80')) : hex('#7e7b72');
    }
    let col = CL[l > 0.65 ? 4 : l > 0.3 ? 3 : l > -0.1 ? 2 : l > -0.6 ? 1 : 0];
    if (fy % 5 === 4) col = shift(col, -14);                                    // courses of daubed clay
    else if (fy % 5 === 0) col = shift(col, 6);
    if (lowNoise(gx, gy, 3, 106) > 0.72 && fy % 5 !== 4) col = shift(col, -10); // patches of fresh daub
    if (hash(gx, gy, 106) < 0.03) col = shift(col, -20);                       // cracks from the heat
    if (Math.abs(x) > half - 0.5) col = shift(col, -16);
    return col;
  });
  // the throat at the top: a lip of baked clay, dark within, embers in the middle glowing red to yellow
  const EMB = ['#3a1c10', '#7a3418', '#a8481e', '#c8582a', '#e08a3a', '#f0b860'].map(hex);
  fineFill(put, cx, cy - 6, -3, -0.5, 4, 1.5, (x, y, gx, gy) => {
    const f = Math.hypot((x - 0.5) / 3.4, (y - 0.5) / 1.2);
    if (f >= 1) return null;
    if (f > 0.75) return x < 0.5 ? hex('#8a6a48') : hex('#6a4c32');
    if (f > 0.55) return EMB[0];
    return EMB[Math.min(5, 1 + Math.floor((1 - f) * 4 + hash(gx, gy, 108) * 1.5))];
  });
  for (let y = -6; y <= 0; y++) for (let x = -2; x <= 3; x++) {
    const d = Math.hypot(x - 0.5 - (y + 6) * 0.25, y + 3) / 2.6;
    if (d < 1) put(cx + x, cy - 9 + y, hex(d < 0.5 ? '#dcd8cc' : '#cfcabe'), 0.4 - d * 0.3);
  }
  // the tapping arch at the foot, glowing, a dribble of slag, and the bellows of hide beside it
  const AX = cx * 2, AY = (cy + 3) * 2, F2 = coarse(put);
  const arch = [[1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 2], [2, 1, 3], [3, 1, 0], [0, 2, 1], [1, 2, 4], [2, 2, 5], [3, 2, 1], [0, 3, 1], [1, 3, 3], [2, 3, 4], [3, 3, 2]];
  for (const [x, y, c] of arch) F2(AX + x - 1, AY + y, EMB[c]);
  F2(AX, AY + 4, EMB[4], 0.5); F2(AX + 1, AY + 4, EMB[3], 0.45); F2(AX + 1, AY + 5, EMB[2], 0.3);
}
function bloomBellows(put, cx, cy, F0) {
  const F = coarse(put), BX = (cx - 9) * 2, BY = (cy + 2) * 2;
  const BL = ['#a8865a', '#8a6a44', '#6b5034', '#4a321e', '#c4a272'].map(hex);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) {
    if ((y === 0 || y === 4) && (x === 0 || x === 6)) continue;
    let c = y === 0 ? BL[4] : y === 4 ? BL[3] : x === 0 ? BL[0] : (x + y) % 3 === 0 ? BL[2] : BL[1];
    if (y === 2) c = BL[2];
    F(BX + x, BY + y, c);
  }
  for (let k = 0; k < 4; k++) F(BX + 7 + k, BY + 2 + (k >> 1), BL[3]);
  for (let x = 0; x < 7; x++) F(BX + x + 1, BY + 5, SHADE, 0.35);
}

// The smithy: a squat stone hut under a tiled roof, the forge chimney with a glow in its throat, the fire's light
// spilling from the door, a charcoal clamp smoking beside it, an anvil on its block and a quench tub.
function smithy(put, cx, cy, b) {
  const x0 = cx - 8, y0 = cy - 9, L = 12, D = 7, F = put.fine;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, true); return; }
  yardWash(put, cx + 1, cy, 13, 10.5, '#6e6a52', 0.5, 1.3, 91);
  for (let y = -10; y <= 11; y++) for (let x = -12; x <= 14; x++) {
    const f = Math.hypot(x / 13, y / 10.5) + (lowNoise(cx + x, cy + y, 3, 91) - 0.5) * 0.35;
    if (f < 0.7 && hash(cx + x, cy + y, 92) < 0.06) { // cinders, a fine px or two, lit on top
      const fx = (cx + x) * RES + Math.floor(hash(x, y, 97) * RES), fy = (cy + y) * RES + Math.floor(hash(x, y, 98) * RES);
      F(fx, fy, hex('#5a564e'), 0.7); F(fx + 1, fy, hex('#3a3630'), 0.7); F(fx + 1, fy + 1, SHADE, 0.2);
    }
  }
  // charcoal clamp: a low dark mound, turf patches on it, the near side catching a little light, a vent smoking
  const kx = cx + 8, ky = cy - 5;
  const CH = ['#24211d', '#2e2a25', '#3f3a33', '#5a554c'].map(hex), TURF = hex('#5f6a3c'), TURFD = hex('#4a5530');
  if (!ISO_BODY) {
  heap(put, kx, ky, 4.6, 3.4, 93, (l, d, gx, gy) => {
    if (lowNoise(gx, gy, 4, 94) > 0.66 && d < 0.85) return l > 0 ? TURF : TURFD;
    return d > 0.86 ? CH[0] : CH[l > 0.45 ? 3 : l > -0.2 ? 2 : 1];
  }, 0.7);
  F(kx * RES - 2, ky * RES - 2, hex('#2a201a')); F(kx * RES - 1, ky * RES - 2, hex('#e08a3a'), 0.8); F(kx * RES - 1, ky * RES - 1, hex('#a8481e'), 0.8);
  for (let k = 0; k < 7; k++) F(kx * RES - 1 + Math.round(Math.sin(k * 0.8) * 1.2 + k * 0.3), ky * RES - 3 - k, hex('#c8c4b8'), 0.4 - k * 0.04);
  }
  // the hut
  const GL = ['#1e1610', '#3a1c10', '#5a2a14', '#8a3c1c', '#c8702e', '#e08a3a'].map(hex);
  if (!ISO_BODY) {
    boxShadow(put, x0 + 2, y0 + 1, L + 1, D + 4, 0.32);
    shopRoof(put, x0, y0, L, D, tileRoof(cx * 7 + cy), 9, 95);
    stoneWall(put, x0, y0 + D, L, 3, 96);
    // the forge door, the fire's light spilling out of it onto the ground
    const DX = (x0 + 4) * RES, DY = (y0 + D) * RES;
    for (let fy = 0; fy < 5; fy++) for (let fx = 0; fx < 4; fx++) F(DX + fx, DY + fy, fy < 2 ? GL[0] : fy === 2 ? GL[fx === 1 || fx === 2 ? 3 : 1] : GL[fx === 1 || fx === 2 ? 4 : 2]);
    for (let fy = 0; fy < 5; fy++) { F(DX - 1, DY + fy, hex('#b2aea2')); F(DX + 4, DY + fy, hex('#6e6b62')); }
  }
  fineFill(put, x0 + 4, y0 + D + 3, -2, -0.5, 4, 2.5, (x, y) => { const f = Math.hypot((x - 1) / 2.8, y / 2); return f < 1 ? [...GL[f < 0.4 ? 5 : 4], (1 - f) * 0.45] : null; });
  // chimney stack at the gable, laid in stones, a glow in its throat and sparks
  const sx = x0 + L - 4, sy = y0 - 1;
  if (!ISO_BODY) smithyStack(put, sx, sy, F);
  if (!ISO_BODY) smithyYard(put, cx, cy, F);
}
function smithyStack(put, sx, sy, F0) {
  const F = coarse(put);
  boxShadow(put, sx + 1, sy + 1, 4, 5, 0.35);
  fineFill(put, sx, sy, 0, 0, 4, 5, (x, y, gx, gy) => {
    const fx = Math.floor(x * 2), fy = Math.floor(y * 2);
    if (fx >= 7 || fy >= 9) return hex('#6e6b62');
    if (fy % 3 === 2 || (fx + (fy / 3 | 0) * 2) % 4 === 0) return hex('#7c786d');
    return fy % 3 === 0 ? hex('#c3bfb3') : hash(gx >> 3, fy, 98) < 0.5 ? hex('#b2aea2') : hex('#9e9a8e');
  });
  for (const [x, y, c] of [[2, 2, 0], [3, 2, 1], [4, 2, 1], [5, 2, 0], [2, 3, 1], [3, 3, 5], [4, 3, 4], [5, 3, 1], [2, 4, 1], [3, 4, 4], [4, 4, 3], [5, 4, 2], [2, 5, 0], [3, 5, 2], [4, 5, 2], [5, 5, 0]]) F(sx * 2 + x, sy * 2 + y, EMB_S[c]);
  F(sx * 2 + 3, sy * 2 - 3, hex('#f0b860'), 0.8); F(sx * 2 + 6, sy * 2 - 6, hex('#e08a3a'), 0.6);
  fineFill(put, sx + 2, sy - 3, -1, -5, 7, 2, (x, y, gx, gy) => {
    const d = Math.min(Math.hypot(x - 1.5, y + 1) / 2.2, Math.hypot(x - 4, y + 3.5) / 2) + (lowNoise(gx, gy, 4, 99) - 0.5) * 0.3;
    return d < 1 ? [...hex(d < 0.45 ? '#dcd8cc' : d < 0.75 ? '#c8c4b8' : '#b8b4a8'), 0.55 - d * 0.35] : null;
  });
}
function smithyYard(put, cx, cy, F0) {
  const F = coarse(put);
  const AX = (cx - 5) * 2, AY = (cy + 6) * 2;
  logEnd(put, (AX + 4) * K2, (AY + 3) * K2, 2, 99, true);
  const ANV = ['#c4c2bc', '#a4a29c', '#7a7872', '#4e4c48', '#3a3834'].map(hex);
  const anvil = ['..1110000...', '.111000000..', '2222233333..', '...3344....', '...3344....'];
  anvil.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    F(AX - 2 + x, AY - 2 + y, ch === '0' || ch === '1' ? ANV[ch === '1' ? 0 : 1] : ch === '2' ? ANV[2] : ch === '3' ? ANV[3] : ANV[4]);
  }));
  for (let x = 0; x < 10; x++) F(AX - 1 + x, AY + 1, SHADE, 0.25);
  const TX = (cx + 1) * 2, TY = (cy + 7) * 2, STV = hex('#6b4a2b'), STVL = hex('#8a6440'), HOOP = hex('#3e3c38'), WAT = hex('#34506a'), SKY = hex('#5a7890');
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
    const d = Math.hypot(x - 2.5, y - 2.5);
    if (d > 3.1) continue;
    F(TX + x, TY + y, d > 2.3 ? (d > 2.75 ? HOOP : (x + y < 5 ? STVL : STV)) : (x + y < 4 ? SKY : WAT));
  }
  for (let k = 0; k < 5; k++) F(TX + 2 + k, TY + 6, SHADE, 0.35);
}
const EMB_S = ['#3a1c10', '#7a3418', '#a8481e', '#c8582a', '#e08a3a', '#f0b860'].map(hex);

// --- Folk: small working figures, one sheet of cells ---
// Each cell is 8 x 10 world pixels, drawn in fine pixels (16 x 20) straight into the sheet, feet one world
// pixel above the cell's foot. Columns are poses, four frames each; rows are a look (garb, dye and hair),
// an outfit for the work (straw hat, leather apron, cap, spear), winter (hood and cloak) and rags.
// Figures face right; the tool is in the front hand. Each has a thin dark edge and a soft shadow at the feet.
export const FOLK_CELL = [10, 12];
export const FOLK_FOOT = 2.5;     // world px from the cell's foot up to where the feet stand
export const FOLK_FRAMES = 4;
// hammer, scrape and loom bring their own block, hide or loom; the bare forms are for a workshop, where the anvil,
// the drying frames and the loom are drawn already
export const FOLK_POSES = ['walk', 'hoe', 'reap', 'axe', 'pick', 'hammer', 'scrape', 'loom', 'row', 'idle', 'child', 'sheep', 'hammerBare', 'scrapeBare', 'loomBare', 'carry', 'sheepWalk'];
export const FOLK_LOOKS = 8;      // 0-4 grown folk in dyed wool, 5 an elder, 6-7 the band in hides
export const FOLK_OUTFITS = ['plain', 'hat', 'apron', 'cap', 'spear'];
export const FOLK_COLS = FOLK_POSES.length * FOLK_FRAMES, FOLK_ROWS = 2 * 2 * FOLK_OUTFITS.length * FOLK_LOOKS;
export const folkRow = (look, outfit, winter, ragged) => (((ragged ? 2 : 0) + (winter ? 1 : 0)) * FOLK_OUTFITS.length + outfit) * FOLK_LOOKS + look;

const FW = 40, FH = 48;            // a cell in fine pixels (RES 4); figures stand on a 32 x 40 frame set 4 in from the left, 2 down
const LOOKS = [
  // garb, dye [main, trim], winter dye, cloak, hair, hose, coif
  { kirtle: 0, dye: ['#b8a27a', '#7e6a48'], wdye: ['#8a7858', '#5c4c34'], cloak: '#6a5640', hair: '#4a3222', hose: '#7a6448' },
  { kirtle: 1, dye: ['#94503a', '#663626'], wdye: ['#703c2c', '#4c2a1e'], cloak: '#5a4a3c', hair: '#b8955a', hose: '#6e5a3e' },
  { kirtle: 0, dye: ['#66788a', '#465260'], wdye: ['#4e5a68', '#363e48'], cloak: '#5e5246', hair: '#2a2220', hose: '#6c6450' },
  { kirtle: 1, dye: ['#7c8a72', '#56604e'], wdye: ['#5e6a58', '#40483c'], cloak: '#6e5a44', hair: '#6a4a2e', hose: '#7a6a4c', coif: '#dcd2bc' },
  { kirtle: 0, dye: ['#8a6a48', '#5e4630'], wdye: ['#6a5238', '#483626'], cloak: '#545a52', hair: '#7a4228', hose: '#646050' },
  { kirtle: 0, dye: ['#8e8670', '#625c4c'], wdye: ['#6e6856', '#4c4838'], cloak: '#5c4e40', hair: '#b4b0a6', hose: '#6a5e48', elder: 1 },
  { kirtle: 0, dye: ['#a8885e', '#6e5236'], wdye: ['#8a6c48', '#5a4430'], cloak: '#7a6046', hair: '#3e2a1c', hose: '#8a6c4a' },
  { kirtle: 1, dye: ['#8a6a46', '#5a4228'], wdye: ['#725638', '#4a3622'], cloak: '#6a5a46', hair: '#5a3a24', hose: '#7a5e40' },
];
const RAGGED = '#8c8470';
const SKIN = '#c99a72', SKIN_L = '#d8ad86', SKIN_D = '#a87c58';
const HANDLE = '#7a5634', METAL = '#aeaa9c', METAL_D = '#727064';
const STRAW = '#d8c07a', STRAW_D = '#b09a58', LEATHER = '#6a4a30', LEATHER_D = '#4e3622', CAP = '#7a3a2c', SHOE = '#2e241a';

const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const shadeHex = (h, d) => '#' + rgb(h).map(q => Math.max(0, Math.min(255, Math.round(q + d))).toString(16).padStart(2, '0')).join('');
const mixHex = (a, b, u) => { const A = rgb(a), B = rgb(b); return '#' + A.map((q, i) => Math.round(q + (B[i] - q) * u).toString(16).padStart(2, '0')).join(''); };

// The poses, frame by frame, in fine pixels on the 16 x 20 cell. lean: shoulders and head forward;
// drop: shoulders and head lower (bending); sit: the whole figure lower, no legs (in the boat).
// feet: [back, front] as [x, y] (y 16 on the ground); hands: [back, front] or null (hanging);
// tool: [kind, butt, end]; prop: something set beside the worker.
const STAND = { feet: [[5, 16], [8, 16]] };
const POSES = {
  walk: [
    { feet: [[6, 16], [7, 16]], hands: [[6, 11], [9, 11]] },                       // passing, both feet down (stands too)
    { feet: [[4, 16], [9, 16]], hands: [[7, 10], [9, 11]], swing: -1 },             // front foot out, front arm back
    { feet: [[7, 15], [7, 16]], hands: [[6, 11], [10, 11]] },                       // passing, back foot lifted
    { feet: [[9, 16], [4, 16]], hands: [[4, 10], [11, 10]], swing: 1 },             // back foot out, front arm forward
  ],
  hoe: [
    { feet: STAND.feet, hands: [[9, 4], [10, 3]], tool: ['hoe', [8, 7], [12, 0]] },
    { lean: 1, feet: STAND.feet, hands: [[10, 6], [11, 6]], tool: ['hoe', [8, 4], [14, 9]] },
    { lean: 2, drop: 1, feet: STAND.feet, hands: [[11, 9], [12, 10]], tool: ['hoe', [9, 6], [14, 15]] },
    { lean: 1, drop: 1, feet: STAND.feet, hands: [[10, 10], [11, 11]], tool: ['hoe', [8, 8], [13, 16]] },
  ],
  reap: [
    { lean: 2, drop: 2, feet: STAND.feet, hands: [[10, 12], [12, 9]], tool: ['sickle', [12, 10], [13, 8]] },
    { lean: 2, drop: 2, feet: STAND.feet, hands: [[10, 12], [13, 11]], tool: ['sickle', [13, 12], [14, 10]] },
    { lean: 2, drop: 3, feet: STAND.feet, hands: [[10, 13], [12, 13]], tool: ['sickle', [12, 14], [14, 14]] },
    { lean: 2, drop: 3, feet: STAND.feet, hands: [[11, 13], [10, 12]], tool: ['sickle', [10, 13], [11, 14]] },
  ],
  axe: [
    { lean: -1, feet: STAND.feet, hands: [[7, 3], [8, 2]], tool: ['axe', [9, 4], [5, 0]] },
    { feet: STAND.feet, hands: [[9, 3], [10, 3]], tool: ['axe', [9, 5], [12, 0]] },
    { lean: 2, drop: 1, feet: STAND.feet, hands: [[11, 9], [12, 9]], tool: ['axe', [10, 7], [15, 12]] },
    { lean: 1, feet: STAND.feet, hands: [[10, 8], [11, 7]], tool: ['axe', [9, 9], [14, 4]] },
  ],
  pick: [
    { lean: -1, feet: STAND.feet, hands: [[7, 3], [8, 2]], tool: ['pick', [9, 5], [6, 0]] },
    { feet: STAND.feet, hands: [[9, 3], [10, 3]], tool: ['pick', [9, 5], [12, 0]] },
    { lean: 2, drop: 2, feet: STAND.feet, hands: [[11, 10], [12, 10]], tool: ['pick', [10, 8], [14, 15]] },
    { lean: 1, drop: 1, feet: STAND.feet, hands: [[10, 9], [11, 8]], tool: ['pick', [9, 10], [14, 6]] },
  ],
  hammer: [
    { lean: 1, feet: STAND.feet, hands: [[11, 12], [11, 5]], tool: ['hammer', [11, 6], [11, 2]], prop: 'block' },
    { lean: 1, feet: STAND.feet, hands: [[11, 12], [12, 7]], tool: ['hammer', [12, 7], [14, 4]], prop: 'block' },
    { lean: 2, drop: 1, feet: STAND.feet, hands: [[11, 12], [12, 10]], tool: ['hammer', [12, 10], [14, 12]], prop: 'block' },
    { lean: 1, feet: STAND.feet, hands: [[11, 12], [11, 8]], tool: ['hammer', [11, 9], [13, 7]], prop: 'block' },
  ],
  scrape: [
    { lean: 2, drop: 2, feet: STAND.feet, hands: [[11, 11], [12, 10]], tool: ['scraper', [12, 10], [13, 11]], prop: 'hide' },
    { lean: 2, drop: 2, feet: STAND.feet, hands: [[11, 12], [12, 12]], tool: ['scraper', [12, 12], [13, 13]], prop: 'hide' },
    { lean: 2, drop: 3, feet: STAND.feet, hands: [[11, 13], [13, 14]], tool: ['scraper', [13, 14], [14, 15]], prop: 'hide' },
    { lean: 2, drop: 2, feet: STAND.feet, hands: [[11, 12], [12, 12]], tool: ['scraper', [12, 12], [13, 13]], prop: 'hide' },
  ],
  loom: [
    { feet: STAND.feet, hands: [[10, 9], [11, 5]], prop: 'loom' },
    { feet: STAND.feet, hands: [[10, 9], [11, 7]], prop: 'loom' },
    { feet: STAND.feet, hands: [[10, 8], [11, 9]], prop: 'loom' },
    { feet: STAND.feet, hands: [[10, 9], [11, 7]], prop: 'loom' },
  ],
  row: [
    { sit: 3, hands: [[10, 12], [11, 12]], tool: ['oar', [8, 10], [15, 18]] },
    { sit: 3, lean: 1, hands: [[11, 13], [12, 13]], tool: ['oar', [9, 11], [15, 17]] },
    { sit: 3, lean: -1, hands: [[9, 12], [10, 12]], tool: ['oar', [7, 10], [12, 19]] },
    { sit: 3, hands: [[9, 12], [10, 11]], tool: ['oar', [7, 9], [13, 19]] },
  ],
  idle: [
    { feet: STAND.feet },
    { feet: STAND.feet, hands: [[7, 11], [8, 11]] },
    { feet: STAND.feet, look: -1 },
    { feet: STAND.feet },
  ],
};
POSES.child = POSES.walk;
POSES.carry = POSES.walk; // a carrier on the road, a pack on the back (drawn in drawFolkFigure)
for (const k of ['hammer', 'scrape', 'loom']) POSES[k + 'Bare'] = POSES[k].map(f => ({ ...f, prop: null }));

function drawFolkFigure(pose, fr, look, outfit, winter, ragged) {
  // Drawn at 64 px a tile: the poses are worked out on the old 16 x 20 frame and laid here at twice the pixels
  // (K), so a figure stands as tall as before with real shapes: a round head with an eye, nose and ear, hair,
  // sleeves and hands, folds in the cloth, shoes with toes.
  const K = 2;
  const px = new Array(FW * FH).fill(null);
  const set = (x, y, c) => { x = Math.round(x) + 4; y = Math.round(y) + 2; if (x >= 0 && y >= 0 && x < FW && y < FH && c) px[y * FW + x] = c; };
  const has = (x, y) => { x = Math.round(x) + 4; y = Math.round(y) + 2; return x >= 0 && y >= 0 && x < FW && y < FH && !!px[y * FW + x]; };
  // a thick stroke from a to b (fine px), lit on its upper-left side, shaded on its lower-right
  const limb = (ax, ay, bx, by, w, cs) => {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1, L = Math.sqrt(L2);
    let nx = -dy / L, ny = dx / L; if (nx + ny > 0) { nx = -nx; ny = -ny; }    // the normal toward the light
    const r = w / 2;
    for (let y = Math.floor(Math.min(ay, by) - r - 1); y <= Math.ceil(Math.max(ay, by) + r + 1); y++)
      for (let x = Math.floor(Math.min(ax, bx) - r - 1); x <= Math.ceil(Math.max(ax, bx) + r + 1); x++) {
        const qx = x + 0.5 - ax, qy = y + 0.5 - ay, u = Math.max(0, Math.min(1, (qx * dx + qy * dy) / L2));
        const ex = qx - dx * u, ey = qy - dy * u;
        if (ex * ex + ey * ey > r * r) continue;
        const s = (ex * nx + ey * ny) / r;                 // 1 on the lit side, -1 on the far side
        set(x, y, cs.length === 1 ? cs[0] : s > 0.45 ? cs[0] : s < -0.35 ? cs[2] : cs[1]);
      }
  };
  const L = LOOKS[look], child = pose === 'child';
  const P = POSES[pose][fr];
  const sit = P.sit || 0, lean = P.lean || 0, drop = P.drop || 0;
  // the build, on the old frame: a grown body is 16 tall (a head of 4), a child's 11
  const headTop = (child ? 8 : 2) + sit, shY = (child ? 12 : 6) + sit, hipY = (child ? 14 : 12) + sit;
  let [cl, dk] = winter && !ragged ? L.wdye : L.dye;
  if (ragged) { cl = mixHex(cl, RAGGED, 0.55); dk = mixHex(dk, RAGGED, 0.4); }
  const clL = shadeHex(cl, 18), clD = shadeHex(cl, -22), clF = shadeHex(cl, -10);
  const hose = ragged ? SKIN_D : winter ? shadeHex(L.hose, -12) : L.hose, hoseD = shadeHex(hose, -16), hoseL = shadeHex(hose, 12);
  const cloaked = winter && !ragged && !child;
  const cloak = L.cloak, cloakL = shadeHex(cloak, 14), cloakD = shadeHex(cloak, -18);
  const tx = r => 6 + lean * (hipY - r) / Math.max(1, hipY - shY - drop);  // left edge of the body at old row r
  const top = shY + drop, hx = Math.round(tx(top));
  const kirtle = L.kirtle && !child;
  const shoe = ragged ? SKIN_D : SHOE;
  const Kp = v => v * K + 1;                                          // an old pixel's middle, in fine px

  const hands = P.hands || [[hx - 1, top + (child ? 3 : 5)], [hx + 4, top + (child ? 3 : 5)]];
  const sleeve = cloaked ? [cloakL, cloak, cloakD] : [clL, cl, clD];
  const sleeveB = cloaked ? [cloak, cloakD, shadeHex(cloak, -30)] : [cl, clD, shadeHex(cl, -34)];
  const shift = h => h && (child ? [h[0], h[1] + 6] : h);
  const hB = shift(hands[0]), hF = shift(hands[1]);
  const hand = (h, lit) => { const x = Kp(h[0]) - 1, y = Kp(h[1]) - 1; set(x, y, lit ? SKIN_L : SKIN); set(x + 1, y, SKIN); set(x, y + 1, SKIN); set(x + 1, y + 1, SKIN_D); };
  const arm = (sx, sy, h, cs, lit) => { if (!h) return; limb(Kp(sx), Kp(sy), Kp(h[0]), Kp(h[1]) - 0.5, child ? 2.2 : 2.8, cs); hand(h, lit); };

  // the tool: a shaft two fine px thick and a head of its own shape
  const tool = P.tool;
  const drawTool = () => {
    if (!tool) return;
    const [kind, a, b] = tool;
    const ax = Kp(a[0]), ay = Kp(a[1]), bx = Kp(b[0]), by = Kp(b[1]);
    const dx = bx - ax, dy = by - ay, n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
    let qx = -uy, qy = ux; if (qy < 0 || (Math.abs(qy) < 0.3 && qx < 0)) { qx = -qx; qy = -qy; }   // the side the head turns to
    const at = (s, t, c) => set(bx + ux * s + qx * t, by + uy * s + qy * t, c);
    if (kind === 'oar') {
      limb(ax, ay, bx, by, 1.6, ['#a07e52', '#8a6a44', '#6a5034']);
      for (let s = -4; s <= 0; s++) for (let t = -1; t <= 1; t++) at(s, t, t < 0 ? '#9a7a50' : t > 0 ? '#5a4430' : '#7a5c3c');
      return;
    }
    limb(ax, ay, bx, by, 1.6, ['#94704a', HANDLE, '#5a3e24']);
    if (kind === 'hoe') { for (let t = 1; t <= 4; t++) { at(0, t, t === 4 ? METAL_D : METAL); at(-1, t, METAL_D); } at(0, 0, METAL_D); }
    else if (kind === 'axe') {
      for (let t = -2; t <= 3; t++) for (let s = -2; s <= 1; s++) { if (t >= 2 && s < -1 + (t - 2)) continue; if (t <= -1 && s !== 0 && s !== -1) continue; at(s, t, t >= 2 ? (s === 1 ? '#d8d4c6' : METAL) : METAL_D); }
    }
    else if (kind === 'pick') { for (let t = -5; t <= 5; t++) { const s = -Math.round(Math.abs(t) * Math.abs(t) / 9); at(s, t, Math.abs(t) > 3 ? METAL_D : t < 0 ? METAL : '#8e8a7e'); at(s - 1, t, METAL_D); } }
    else if (kind === 'hammer') { for (let t = -2; t <= 2; t++) for (let s = -1; s <= 1; s++) at(s, t, s === -1 || t === -2 ? '#c6c2b4' : t === 2 || s === 1 ? METAL_D : METAL); }
    else if (kind === 'sickle') { for (let k = 0; k <= 7; k++) { const g = k / 7 * Math.PI * 1.1; at(1 + Math.sin(g) * 3, 3 - Math.cos(g) * 3 - 3, k > 5 ? METAL_D : METAL); } }
    else if (kind === 'scraper') { for (let t = -2; t <= 2; t++) { at(1, t, METAL); at(2, t, Math.abs(t) === 2 ? METAL_D : '#c6c2b4'); } }
  };
  const behind = tool && tool[2][0] < hx + 1;
  // props set beside the worker, drawn first (old-frame boxes, filled at the finer grain)
  const box = (x0, y0, x1, y1, f) => { for (let y = y0 * K; y <= y1 * K + 1; y++) for (let x = x0 * K; x <= x1 * K + 1; x++) set(x, y, f(x, y)); };
  if (P.prop === 'block') {
    box(12, 13, 15, 16, (x, y) => y <= 26 ? (y === 26 ? '#9a8060' : x % 5 === 1 ? '#7e6448' : '#8a7054') : x >= 30 ? '#4e3c2a' : y % 4 === 0 ? '#5e4a36' : '#6a5440');
    for (let x = 25; x <= 30; x++) set(x, 25, x === 25 ? '#8e8a7e' : '#727064');    // the iron laid on it
  }
  if (P.prop === 'hide') {
    limb(31, 15, 31, 33, 1.6, ['#6e5234', '#5a4028', '#45301e']); limb(24, 18, 31, 18, 1.4, ['#6e5234', '#5a4028', '#45301e']);
    for (let y = 19; y <= 33; y++) for (let x = 24 + (y > 30 ? 1 : 0); x <= 30 - (y > 31 ? 1 : 0); x++) set(x, y, x === 24 ? '#d4b688' : (x * 3 + y * 5) % 7 === 0 ? '#b0905e' : x === 30 ? '#a8885c' : '#c8a878');
  }
  if (P.prop === 'loom') {
    limb(27, 2, 27, 33, 1.6, ['#7a5a38', '#6a4a2c', '#4e3420']); limb(31, 0, 31, 33, 1.6, ['#6a4e30', '#5a3e24', '#42301c']);
    limb(26, 2, 32, 0, 1.4, ['#7a5a38', '#6a4a2c', '#4e3420']);
    for (let y = 5; y <= 25; y++) for (let x = 28; x <= 30; x++) set(x, y, (x + (y >> 1)) % 2 ? '#e2d6b8' : '#cfc2a0');
    for (let x = 28; x <= 30; x++) set(x, 26, '#8a7a60');
    for (let x = 28; x <= 30; x += 2) for (let y = 27; y <= 30; y++) set(x, y, '#9c8c70');   // warp weights hanging
    limb(24, 27, 31, 27, 1.4, ['#7a5a38', '#6a4a2c', '#4e3420']);
  }
  if (behind) drawTool();
  // the back arm, behind the body
  arm(hx + 0.5, top + 1, hB, sleeveB, false);
  // legs, hip to foot, in hose; shoes with a toe forward
  if (!sit) {
    const feet = P.feet || STAND.feet;
    const leg = (hipX, f, cs, front) => {
      const fx = Kp(f[0]) + 0.5, fy = f[1] * K + 1.5;
      limb(Kp(hipX) + 0.5, hipY * K + 1, fx, fy, child ? 2.4 : 3, cs);
      const sy = f[1] * K + 2;
      for (let x = Math.round(fx) - 2; x <= Math.round(fx) + 2 + (ragged ? 0 : 1); x++) { set(x, sy, x === Math.round(fx) - 2 ? shadeHex(shoe, 8) : shoe); set(x, sy + 1, shoe); }
      if (!ragged) { set(Math.round(fx) - 1, sy, shadeHex(SHOE, 22)); set(Math.round(fx) + 3, sy + 1, shadeHex(SHOE, 10)); }
      if (front && !ragged) set(Math.round(fx) + 2, sy, shadeHex(SHOE, 14));
    };
    leg(6, feet[0], [hose, hoseD, shadeHex(hose, -30)], false);
    leg(8, feet[1], [hoseL, hose, hoseD], true);
  }
  // the body: shoulders rounded, lit down the left, a fold or two in the cloth, a neck opening in the trim dye
  const W = 8;
  for (let y = top * K; y <= hipY * K + 1; y++) {
    const x0 = Math.round(tx(y / K) * K);
    for (let i = 0; i < W; i++) {
      if (y === top * K && (i === 0 || i === W - 1)) continue;          // round shoulders
      const c = i === 0 ? clL : i === 1 ? mixHex(clL, cl, 0.5) : i >= W - 2 ? clD : (i === 4 && y > top * K + 3) ? clF : cl;
      set(x0 + i, y, c);
    }
  }
  const neckX = Math.round(tx(top) * K);
  if (!cloaked) { for (let i = 3; i <= 5; i++) set(neckX + i, top * K, dk); set(neckX + 4, top * K + 1, dk); if (!child) set(neckX + 5, top * K + 1, SKIN_D); }
  const beltY = (hipY - 2) * K + 1;
  if (!child && !sit) {
    const bx = Math.round(tx(beltY / K) * K);
    for (let i = 0; i < W; i++) { set(bx + i, beltY, dk); set(bx + i, beltY + 1, shadeHex(dk, -14)); }
    set(bx + 6, beltY, METAL); set(bx + 6, beltY + 1, METAL_D);         // the buckle at the front
    if (outfit !== 2) { set(bx + 5, beltY + 2, LEATHER); set(bx + 5, beltY + 3, LEATHER); set(bx + 6, beltY + 3, LEATHER_D); } // a pouch
  }
  if (!sit && !child) {
    // the skirts below the hip: a tunic to the knee, or a kirtle to the ankle, with folds
    const hemTo = (kirtle ? 16 : hipY + 1) * K + 1;
    const fF = (P.feet || STAND.feet)[1][0], fB = (P.feet || STAND.feet)[0][0];
    for (let y = hipY * K + 2; y <= hemTo; y++) {
      const u = (y - hipY * K - 1) / Math.max(1, hemTo - hipY * K - 1);
      const x0 = Math.round(kirtle ? 12 - u * 2.6 + (fB < 5 ? -u * 2 : 0) : 12 - u), x1 = Math.round(kirtle ? 19 + u * 2.6 + (fF > 8 || fB > 8 ? u * 2 : 0) : 19 + u);
      for (let x = x0; x <= x1; x++) {
        if (ragged && y >= hemTo - 1 && (x + look + (y === hemTo ? 1 : 0)) % 3 === 0) continue;   // torn
        const fold = kirtle && (x - x0) % 4 === 3 && x < x1 - 1;
        set(x, y, x === x0 ? clL : x >= x1 - 1 ? clD : y === hemTo ? clD : fold ? clF : cl);
      }
    }
  } else if (child) { for (let y = hipY * K + 2; y <= hipY * K + 3; y++) for (let x = 12; x <= 19; x++) set(x, y, x >= 18 ? clD : x === 12 ? clL : cl); }
  if (ragged) { const rx = Math.round(tx(top + 2) * K); set(rx + 4, top * K + 5, clD); set(rx + 5, top * K + 6, clD); set(rx + 2, top * K + 9, shadeHex(cl, -30)); set(rx + 3, top * K + 9, shadeHex(cl, -30)); }
  // the apron: leather down the front, its strings round the neck
  if (outfit === 2 && !child) for (let y = top * K + 3; y <= hipY * K + 3; y++) {
    const x0 = Math.round(tx(Math.min(y / K, hipY)) * K) + 3;
    for (let i = 0; i <= 4; i++) set(x0 + i, y, i === 0 ? '#7c5a3c' : i === 4 || y > hipY * K + 2 ? LEATHER_D : LEATHER);
  }
  // the cloak over the shoulders in winter, hanging to the waist
  if (cloaked) for (let y = top * K - 1; y <= top * K + 8; y++) {
    const ext = y < top * K + 1 ? 0 : y < top * K + 3 ? 1 : 2, x0 = Math.round(tx(y / K) * K) - ext, x1 = Math.round(tx(y / K) * K) + W - 1 + ext;
    for (let x = x0; x <= x1; x++) set(x, y, x <= x0 + 1 ? cloakL : x >= x1 - 1 || y === top * K + 8 ? cloakD : (x - x0) % 4 === 2 && y > top * K + 2 ? shadeHex(cloak, -8) : cloak);
  }
  if (cloaked) { const cx0 = Math.round(tx(top) * K); set(cx0 + 5, top * K + 1, '#a89a6a'); }   // the brooch
  // the head: a round head, the face to the right, an eye, a nose, an ear; hair, coif, hat or hood on top
  const face = P.look === -1 ? -1 : 1;                                // looking back over the shoulder
  const cx = (hx + (lean > 0 ? 1 : 0)) * K + 4, cy = (headTop + drop) * K + 4;  // the head's middle, fine px
  const R = 3.9;
  const hair = L.hair, hairD = shadeHex(hair, -22), hairL = shadeHex(hair, 18);
  const inHead = (x, y) => { const a = x + 0.5 - cx, b = y + 0.5 - cy; return a * a + b * b <= R * R; };
  const hood = cloaked && outfit !== 3;
  const coif = L.coif && !ragged;
  for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
    if (!inHead(x, y)) continue;
    const a = (x + 0.5 - cx) * face, b = y + 0.5 - cy;                // a > 0 toward the face
    const lit = -(x + 0.5 - cx) * 0.6 - b * 0.8;
    let c = lit > 1.6 ? SKIN_L : lit < -1.8 ? SKIN_D : SKIN;
    const hairy = b < -1.2 + Math.max(0, -a) * 0.2 || (a < -0.6 && b < 2.2) || (a < 0.6 && b < -0.6);
    if (hairy && !hood) c = coif ? (lit > 0.8 ? '#ece4d0' : lit < -1.2 ? shadeHex(L.coif, -26) : L.coif) : (lit > 1.2 ? hairL : lit < -1.0 || (x + y) % 3 === 0 ? hairD : hair);
    set(x, y, c);
  }
  if (!hood) {
    set(cx + face * 1.5 - 0.5, cy - 0.5, '#2a2018');                  // the eye
    set(cx + face * 1.5 - 0.5, cy - 1.5, coif ? shadeHex(L.coif, -26) : hairD); // the brow
    set(cx + face * 4 - 0.5, cy + 0.5, SKIN_D);                    // the nose, one px proud of the face
    set(cx + face * 2 - 0.5, cy + 2.5, '#9a6a4e');                    // the mouth
    if (!coif) set(cx - face * 0.6 - 0.5, cy + 0.5, SKIN_D);           // the ear
    if (L.elder) { set(cx + face * 2.5 - 0.5, cy + 3.5, '#d8d4c8'); set(cx + face * 1.5 - 0.5, cy + 3.5, '#c8c4b8'); set(cx + face * 3.5 - 0.5, cy + 2.5, '#c8c4b8'); } // a beard
    // long hair down the back, or the coif's tail
    if (kirtle && !coif) for (let y = cy + 1; y <= top * K + 5; y++) { set(cx - face * 3 - 0.5, y, hairD); set(cx - face * 2 - 0.5, y, y > cy + 3 ? hair : hairD); }
    if (coif) for (let y = cy + 1; y <= cy + 5; y++) { set(cx - face * 3 - 0.5, y, shadeHex(L.coif, -26)); set(cx - face * 2 - 0.5, y, L.coif); }
    if (outfit === 1 && !winter) {                                    // the straw hat, a wide brim and a crown
      for (let x = -6; x <= 6; x++) { set(cx + x - 0.5, cy - 1.5, x < -3 ? STRAW : STRAW_D); set(cx + x - 0.5, cy - 0.5, Math.abs(x) > 4 ? STRAW_D : null); }
      for (let y = -5; y <= -2; y++) for (let x = -3; x <= 3; x++) if (!(y === -5 && Math.abs(x) === 3)) set(cx + x - 0.5, cy + y - 0.5, y === -2 ? '#8a6a3a' : x < 0 ? STRAW : (x + y) % 2 ? STRAW_D : STRAW);
    }
  }
  if (hood) {                                                         // the hood leaves the face open
    for (let y = Math.floor(cy - R - 1); y <= Math.ceil(cy + R + 1); y++) for (let x = Math.floor(cx - R - 1); x <= Math.ceil(cx + R + 1); x++) {
      const a = (x + 0.5 - cx), b = y + 0.5 - cy, r = Math.hypot(a, b);
      if (r > R + 1) continue;
      if (a * face > 0.8 && b > -1.6 && r < R + 0.6) continue;
      const lit = -a * 0.6 - b * 0.8;
      set(x, y, lit > 1.5 ? cloakL : lit < -1.6 ? cloakD : cloak);
    }
    set(cx + face * 1.8 - 0.5, cy + 0.5, '#2a2018');
    set(cx + face * 4 - 0.5, cy + 1.5, SKIN_D);
  }
  if (outfit === 3) {                                                 // the boatman's red cap, its tip falling back
    const capL = shadeHex(CAP, 16), capD = shadeHex(CAP, -14);
    for (let y = -5; y <= -2; y++) for (let x = -4; x <= 4; x++) {
      if ((x * x) / 16 + ((y + 2) * (y + 2)) / 10 > 1.05) continue;
      set(cx + x - 0.5, cy + y - 0.5, x < -1 ? capL : x > 2 || y === -2 ? capD : CAP);
    }
    set(cx - face * 4 - 0.5, cy - 3.5, capD); set(cx - face * 5 - 0.5, cy - 2.5, capD);
  }
  // the front arm and the tool, over the body
  arm(hx + 3, top + 1, hF, sleeve, true);
  if (!behind) drawTool();
  if (hF && tool && tool[0] !== 'oar') hand(hF, true);
  // a hunter's spear, upright in the front hand when walking or standing
  if (outfit === 4 && (pose === 'walk' || pose === 'idle') && !child) {
    const sx = Math.min(31, Kp(hF[0]) + 2);
    limb(sx, 3, sx, 35, 1.4, ['#94704a', HANDLE, '#5a3e24']);
    for (let y = -2; y <= 3; y++) { const w = y < 0 ? 0 : y < 3 ? 1 : 0; for (let x = -w; x <= w; x++) set(sx + x - 0.5, y, x < 0 || y < 1 ? '#c6c2b4' : METAL); }
    hand(hF, true);
  }
  if (pose === 'carry') drawPack(set, top);
  return px;
}

// A sheep side-on, facing right, lit from the top left like the folk. coat: 0 off-white, 1 brown, 2 black.
// One fleece the year round (Dustin 2026-12-02: the sheep do not change with the season). Drawn at 64 px a tile:
// a fleece of round curls, a long face with an eye and an ear, legs with knees and dark hooves.
// Frames: 0 standing, 1 head down at the grass, 2-3 walking.
export const SHEEP_COATS = 3, SHEEP_WOOLS = 1;
const SHEEP_PAL = [
  ['#f2ecdc', '#e2d9c4', '#c9bea6', '#a89c84', '#8c806a'],   // off-white: light to deep
  ['#b08c66', '#9a7854', '#7f6142', '#664c33', '#523c28'],   // brown
  ['#6a635b', '#544e47', '#403b35', '#2f2b27', '#221f1c'],   // black
];
function drawSheepFigure(fr, coat) {
  const px = new Array(FW * FH).fill(null);
  const set = (x, y, c) => { x = Math.round(x) + 4; y = Math.round(y) + 2; if (x >= 0 && y >= 0 && x < FW && y < FH && c) px[y * FW + x] = c; };
  const W5 = SHEEP_PAL[coat];
  const face = coat === 2 ? '#1c1814' : '#2c241c', faceL = coat === 2 ? '#3a332c' : '#54463a', faceD = coat === 2 ? '#121010' : '#1e1812';
  const leg = coat === 2 ? '#1e1a16' : '#3a3026', legL = coat === 2 ? '#3a332c' : '#5a4a3a', hoof = '#161210';
  const foot = 35;                                       // the hooves' last row
  // frames 0 standing, 1 grazing, 2-3 the old two-step walk; 4-7 a smoother walk (Dustin 2026-12-02): the legs move
  // in diagonal pairs through four steps, each foot swinging from the knee and lifting as it comes forward,
  // the body rising a px as the legs pass under it
  const step = fr >= 4 ? fr - 4 : -1, down = fr === 1;
  const bob = step === 1 || step === 3 ? -1 : 0;
  // the body: an oval of fleece, ~18 x 10 fine px
  const x0 = 6, x1 = 25, top = 17 + bob, bot = 28 + bob;
  const cx = (x0 + x1) / 2, cy = (top + bot) / 2, rx = (x1 - x0) / 2, ry = (bot - top) / 2;
  // legs first, so the fleece hangs over them; the far pair darker
  const sw = fr === 2 ? 1 : fr === 3 ? -1 : 0;
  // [x, near, phase]: near hind with far fore, far hind with near fore
  const legs = [[10, false, 0.5], [14, true, 0], [20, false, 0], [23, true, 0.5]];
  for (const [x, near, ph] of legs) {
    let o = sw * (near === (x < 16) ? 1 : -1), lift = 0;
    if (step >= 0) {
      const a = (step / 4 + ph) * Math.PI * 2;
      o = Math.round(Math.cos(a) * 2);                    // the foot ahead (+) or behind (-)
      lift = Math.sin(a) < -0.5 ? 1 : 0;                  // lifted as it swings forward (the foot on the ground goes back)
    }
    const knee = foot - 5, end = foot - lift;
    for (let y = bot - 2; y <= end; y++) {
      const xx = x + (y > knee ? Math.round(o * (y - knee) / (end - knee)) : 0);
      const hoofRow = y >= end - 1;
      set(xx, y, hoofRow ? hoof : near ? legL : leg); set(xx + 1, y, hoofRow ? hoof : leg);
      if (y === knee && near) set(xx, y, leg);            // the knee
    }
  }
  // the fleece: curls of a few px each, lit from the top left, in five tones
  for (let y = top - 2; y <= bot + 2; y++) for (let x = x0 - 2; x <= x1 + 2; x++) {
    const nx = (x + 0.5 - cx) / rx, ny = (y + 0.5 - cy) / ry, r = nx * nx + ny * ny;
    // curls: a lumpy edge from small rounded bumps
    const bump = 0.12 * Math.cos(Math.atan2(ny, nx) * 9 + coat) + 0.05 * Math.cos(Math.atan2(ny, nx) * 15);
    if (r > 1 + bump) continue;
    // each curl shades from its own top-left, so the fleece reads as tufts, not a flat oval
    const ux = ((x - x0) % 4 + 4) % 4, uy = ((y - top + ((x >> 2) & 1) * 2) % 4 + 4) % 4;
    const curl = (ux === 0 || uy === 0) ? 0.25 : (ux === 3 || uy === 3) ? -0.3 : 0;
    const lit = -nx * 0.55 - ny * 0.85 + curl;
    set(x, y, W5[lit > 0.6 ? 0 : lit > 0.05 ? 1 : lit > -0.45 ? 2 : lit > -0.95 ? 3 : 4]);
  }
  // the head: a long dark face, the eye, the ear back, a woolly poll; up, or down at the grass
  // a neck of wool, then the head: a long dark face with the muzzle lowest; up, or down at the grass
  const hx = x1 - 2, hy = down ? bot - 4 : top - 2;
  const rows = down ? [[0, 3], [0, 4], [1, 5], [2, 6], [3, 6], [4, 6]] : [[1, 3], [0, 4], [0, 5], [1, 6], [2, 6]];
  rows.forEach(([a, b], y) => { for (let x = a; x <= b; x++) set(hx + x, hy + y, x === a || y === 0 ? faceL : y === rows.length - 1 || x === b ? faceD : face); });
  if (down) for (let y = 0; y < 3; y++) set(hx - 1, hy + y + 1, W5[2]);   // the neck reaching down
  else for (let y = 3; y <= 6; y++) for (let x = -2; x <= 0; x++) set(hx + x, hy + y, x === -2 ? W5[1] : y > 5 ? W5[3] : W5[2]);   // a woolly neck up to the head
  const ey = down ? 2 : 2, ex = down ? 3 : 3;
  set(hx + ex, hy + ey, '#0c0a08');                       // the eye
  set(hx + ex, hy + ey - 1, coat === 2 ? '#4a423a' : '#6a5a48');
  set(hx - 1, hy + 1, faceL); set(hx - 2, hy + 2, face);  // the ear back
  for (const [x, y] of [[1, -1], [2, -1], [0, 0]]) set(hx + x, hy + y, W5[1]);       // wool on the poll
  // the tail at the back
  set(x0 - 2, top + 3, W5[2]); set(x0 - 2, top + 4, W5[3]); set(x0 - 3, top + 4, W5[3]); set(x0 - 2, top + 5, W5[3]);
  return px;
}

export function drawFolkSheet() {
  const cwF = FW, chF = FH, W = FOLK_COLS * cwF, Hh = FOLK_ROWS * chF;
  const [c, g] = canvas(W / RES, Hh / RES);
  const img = g.createImageData(W, Hh), D = img.data;
  const cache = new Map(), RGB = h => { let v = cache.get(h); if (!v) cache.set(h, v = rgb(h)); return v; };
  const blit = (px, ox, oy) => {
    const at = (x, y) => x >= 0 && y >= 0 && x < cwF && y < chF && px[y * cwF + x];
    for (let y = 0; y < chF; y++) for (let x = 0; x < cwF; x++) {
      const k = px[y * cwF + x]; if (!k) continue;
      const v = RGB(k), o = ((oy + y) * W + ox + x) * 4;
      let m = 1, add = 0;
      if (!at(x, y + 1)) m *= 0.8; else if (!at(x + 1, y)) m *= 0.9;
      if (!at(x, y - 1)) add = 8;
      D[o] = Math.min(255, v[0] * m + add); D[o + 1] = Math.min(255, v[1] * m + add); D[o + 2] = Math.min(255, v[2] * m + add * 0.7); D[o + 3] = 255;
    }
  };
  for (let row = 0; row < FOLK_ROWS; row++) {
    const look = row % FOLK_LOOKS, outfit = Math.floor(row / FOLK_LOOKS) % FOLK_OUTFITS.length, wr = Math.floor(row / (FOLK_LOOKS * FOLK_OUTFITS.length));
    const winter = wr % 2 === 1, ragged = wr >= 2;
    FOLK_POSES.forEach((pose, p) => {
      for (let fr = 0; fr < FOLK_FRAMES; fr++) {
        const ox = (p * FOLK_FRAMES + fr) * cwF, oy = row * chF;
        if (pose === 'sheep' || pose === 'sheepWalk') { blit(drawSheepFigure(fr + (pose === 'sheepWalk' ? 4 : 0), look % SHEEP_COATS), ox, oy); continue; }
        blit(drawFolkFigure(pose, fr, look, outfit, winter, ragged), ox, oy);
      }
    });
  }
  g.putImageData(img, 0, 0);
  return c;
}

// --- The waymark: where the way to the neighbour leaves the map ---
// A spot about a tile across (world px), beside the road where it leaves the map, or a little inland from the dock.
export function waymarkAt(world, nb) {
  const e = nb && nb.edge; if (!e) return null;
  const T = world.TILE || TILE, n = world.N || N, S = world.SIZE || SIZE;
  const tileOf = (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx < 0 || ty < 0 || tx >= n || ty >= n ? -1 : world.tiles[ty * n + tx]; };
  const segDist = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)); return Math.hypot(x - a[0] - dx * u, y - a[1] - dy * u); };
  const offWays = (x, y) => { for (const r of world.roads || []) { const P = r.shown || r.pts; for (let i = 1; i < P.length; i++) if (segDist(x, y, P[i - 1], P[i]) < (r.w || 4) / 2 + 7) return false; } return true; };
  const good = (x, y) => x > 10 && y > 14 && x < S - 10 && y < S - 6 && [[0, 0], [-6, 0], [6, 0], [0, -8], [0, 4]].every(([dx, dy]) => { const k = tileOf(x + dx, y + dy); return k >= 0 && k !== WATER && k !== FOREST; }) && offWays(x, y);
  const cand = [];
  if (e.sea && world.dock) {
    const d = world.dock, dir = d.dir || 1;
    for (const back of [26, 32, 20, 40, 48]) for (const dy of [-14, 14, -20, 20, -26, 26]) cand.push([d.x - dir * back, d.y + dy]);
  } else {
    // the road's way here, and a tile to either side of it
    let best = null, bd = 1e9;
    for (const r of world.roads || []) { if (r.kind !== 'road') continue; const P = r.shown || r.pts; for (let i = 1; i < P.length; i++) { const dd = segDist(e.x, e.y, P[i - 1], P[i]); if (dd < bd) { bd = dd; best = [P[i - 1], P[i]]; } } }
    let ux = 0, uy = 1;
    if (best) { const dx = best[1][0] - best[0][0], dy = best[1][1] - best[0][1], L = Math.hypot(dx, dy) || 1; ux = dx / L; uy = dy / L; }
    for (const along of [0, -8, 8, -16, 16, -24]) for (const off of [14, -14, 18, -18, 24, -24]) cand.push([e.x + ux * along - uy * off, e.y + uy * along + ux * off]);
  }
  for (const [x, y] of cand) if (good(x, y)) return [Math.round(x), Math.round(y)];
  return [Math.round(cand[0][0]), Math.round(cand[0][1])];
}

// Draws the waymark onto a canvas from canvas() (the works layer): a small cairn of grey field stones, a leaning
// post with one arm pointing off toward the neighbour's side, a few trodden stones about it. Fallen when the
// neighbour is gone. (cx, cy) is the foot of the cairn, in world px.
export function drawWaymark(c, world, nb) {
  const at = waymarkAt(world, nb); if (!at) return;
  const [cx, cy] = at, g = c.getContext('2d'), put = painter(g);
  const F = (fx, fy, col, a = 1) => { g.globalAlpha = a; put(fx / RES, fy / RES, col, 1 / RES); g.globalAlpha = 1; };
  const side = nb.edge.side, S = world.SIZE || SIZE;
  const dx = side === 'e' ? 1 : side === 'w' ? -1 : (cx < S / 2 ? -1 : 1);
  const lift = side === 'n' ? -2 : side === 's' ? 2 : 0; // the arm tilts up toward the north, down to the south
  const X = cx * RES, Y = cy * RES, dead = !!nb.dead;
  const GS = ['#8a877c', '#7c7a71', '#96928a', '#b4b0a4', '#55524b', '#6c6a62'];
  const WD = ['#7a5634', '#5e4024', '#9a7048', '#3f2b18'];
  // trodden ground and a few flat stones set in it
  for (let y = -9; y <= 9; y++) for (let x = -20; x <= 20; x++) {
    const f = Math.hypot(x / 20, y / 9) + (hash(cx + x, cy + y, 71) - 0.5) * 0.3;
    if (f < 1) F(X + x, Y + y, '#8a7c5c', Math.min(0.35, (1 - f) * 0.7));
  }
  for (const [sx, sy] of [[-17, 3], [13, 5], [17, -2], [-10, 8], [5, 9], [-14, -3]]) { F(X + sx, Y + sy, GS[3]); F(X + sx + 1, Y + sy, GS[1]); F(X + sx, Y + sy + 1, 'rgba(30,25,20,1)', 0.3); }
  // the cairn: stones heaped in courses, lit top left, a shadow down and to the right
  const stones = dead
    ? [[-9, 1, 4, 3], [-2, 2, 4, 3], [5, 0, 4, 3], [10, 4, 3, 2], [-4, -3, 4, 2], [14, 7, 2, 2], [-13, 5, 3, 2]]
    : [[-9, 1, 4, 3], [-1, 2, 4, 3], [7, 0, 4, 3], [-6, -4, 4, 3], [2, -4, 4, 3], [-2, -9, 4, 3], [9, -5, 3, 2], [3, -11, 3, 2]];
  for (const [sx, sy, w, h] of stones) for (let y = -h; y <= h + 1; y++) for (let x = -w; x <= w + 1; x++) if (Math.hypot(x / (w + 0.5), y / (h + 0.5)) < 1) F(X + sx + x + 2, Y + sy + y + 2, 'rgba(20,18,15,1)', 0.28);
  stones.forEach(([sx, sy, w, h], i) => {
    for (let y = -h; y <= h; y++) for (let x = -w; x <= w; x++) {
      const d = Math.hypot(x / (w + 0.5), y / (h + 0.5)); if (d >= 1) continue;
      const l = -(x / w) - (y / h);
      F(X + sx + x, Y + sy + y, d > 0.8 ? GS[l > 0.5 ? 1 : 4] : l > 0.9 ? GS[3] : l > -0.2 ? GS[(i + (x > 0 ? 1 : 0)) % 3] : GS[5]);
    }
  });
  if (!dead) {
    // the post, leaning a little away from the road, wedged in the cairn; the arm at its head
    const lean = -dx * 0.12, top = 27;
    const px = k => X + Math.round(lean * k), py = k => Y - 8 - k;
    for (let k = 0; k < top; k++) { F(px(k) + 2, Y - 2 + Math.round(k * 0.25), 'rgba(20,18,15,1)', 0.22); }  // its shadow cast down-right
    for (let k = 0; k < top; k++) { F(px(k) - 1, py(k), WD[2]); F(px(k), py(k), WD[0]); F(px(k) + 1, py(k), WD[1]); }
    F(px(top), py(top), WD[2]); F(px(top) - 1, py(top), WD[2]);
    // the arm: a board pointing off, cut to a point at its end
    const ay = py(top - 4), ax = px(top - 4);
    for (let k = -2; k < 14; k++) {
      const x = ax + dx * k, y = ay + Math.round(lift * k / 10), end = k >= 12;
      if (!end || k === 12) F(x, y - 1, WD[2]);
      F(x, y, WD[0]);
      if (!end || k === 12) F(x, y + 1, WD[1]);
      if (k < 12) F(x + 1, y + 2, 'rgba(20,18,15,1)', 0.22);
    }
    F(ax, ay, WD[3]); // the peg through it
  } else {
    // the post fallen across the stones, its arm snapped off and lying apart
    for (let k = 0; k < 18; k++) { const x = X - 8 + k, y = Y + 2 - Math.round(k * 0.3); F(x, y + 2, 'rgba(20,18,15,1)', 0.22); F(x, y - 1, WD[2]); F(x, y, WD[1]); }
    for (let k = 0; k < 7; k++) { F(X + dx * 6 + k * dx, Y + 6, WD[2]); F(X + dx * 6 + k * dx, Y + 7, WD[3]); }
    for (const [x, y] of [[-10, 0], [10, -4], [-4, -3]]) F(X + x, Y + y, '#6c7a44');   // grass coming up through
  }
}

// A carrier's pack: a bundle of goods in a hide wrap, roped, riding high on the back (the figure faces right).
const PACK = ['#a07e56', '#8a6a46', '#6e5236', '#c4a478', '#4a3622'];
function drawPack(set, top) {
  // fine px (the figure's own grain): a hide-wrapped bundle from just above the shoulder to the waist
  const y0 = top * 2 - 2, y1 = top * 2 + 13;
  for (let y = y0; y <= y1; y++) for (let x = 2; x <= 13; x++) {
    if ((y === y0 || y === y1) && (x === 2 || x === 13)) continue;
    set(x, y, y === y0 ? PACK[3] : x <= 3 ? PACK[2] : x >= 12 || y === y1 ? PACK[2] : (x * 3 + y * 5) % 11 === 0 ? PACK[1] : x <= 5 ? shadeHex(PACK[0], 8) : PACK[0]);
  }
  for (let x = 2; x <= 13; x++) { set(x, y0 + 5, PACK[4]); set(x, y0 + 11, PACK[4]); }   // the ropes round it
  for (let k = 0; k <= 4; k++) set(14 + k * 0.6, y0 + 2 + k, PACK[4]);                      // the strap over the shoulder
}
