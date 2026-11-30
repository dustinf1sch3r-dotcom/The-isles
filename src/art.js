// All pixel art, drawn in code onto small canvases. Original art for The Isles.
import * as THREE from 'three';
import { TILE, N, SIZE, WATER, FOREST, HOUSE_SIZES } from './world.js';
import { makeRng } from './rand.js';

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;

// Art is drawn at RES canvas pixels per world pixel (a 16 px tile is 32 px of art). Drawing code works in
// world pixels: the context is scaled, so put(x, y) fills a RES x RES block and put(x + 0.5, y, c, 0.5)
// one fine pixel. c.w and c.h give the size in world pixels, which is what meshes are sized by.
export const RES = 2;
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
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Pixel painter: put(x, y, color) with integer coords.
function painter(g) { return (x, y, c, s = 1) => { g.fillStyle = typeof c === 'string' ? c : css(c); g.fillRect(x, y, s, s); }; }

const GRASS = ['#8e985a', '#959e5e', '#9ca363', '#a3a866'].map(hex);
const FOREST_G = ['#3e5a34', '#425f37', '#46633a', '#4a673c'].map(hex);
const WATER_C = hex('#3d6c9c'), WATER_LIGHT = hex('#5584b2'), WATER_DARK = hex('#34608d'), SHORE = hex('#7d8650');
const ROAD = hex('#c9b98a'), TRACK = hex('#a8915f'), TRACK_EDGE = hex('#7a6a42'), PLAZA = hex('#d3c49a');

// --- Terrain, painted pixel by pixel ---
// The tile grid stays in the data, but the picture does not show it: tile values are blended between tile
// centres, roughened with small noise, then laid down in a few tones with an ordered dither, so grass,
// forest floor and water meet in soft, wandering pixel edges. Water darkens with depth; a wet margin,
// a strip of foam and a lip of sand mark the shore; forest edges cast a little shade onto the grass.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const GRASS_T = ['#838d51', '#8a9456', '#909a5b', '#97a05f', '#9ea563', '#a5aa68', '#acb06e'].map(hex);
const FOREST_T = ['#34502e', '#3a5631', '#405c35', '#466239', '#4d683d'].map(hex);
const WATER_T = ['#5a8bb0', '#4f80a8', '#46769f', '#3f6c97', '#3a658f', '#355e87', '#315780'].map(hex);
const SAND = hex('#b8a874'), SAND_D = hex('#9c9462'), WET = hex('#77845a'), FOAM = hex('#b4cad9'), FOAM_D = hex('#8fb0c9');
function smallNoise(seed) {
  const r = makeRng(seed), T = new Float32Array(256 * 256);
  for (let i = 0; i < T.length; i++) T[i] = r();
  const at = (i, j) => T[(j & 255) * 256 + (i & 255)];
  return (x, y, cell) => {
    const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = at(i, j), b = at(i + 1, j), cc = at(i, j + 1), d = at(i + 1, j + 1);
    return a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
  };
}
// How watery the map is at a pixel: tile water blended between tile centres and roughened with noise.
// Over 0.5 is water; the shoreline is where it crosses 0.5. The ground and the swells both follow it.
export function coastField(world) {
  const { tiles } = world, T = TILE, nz = smallNoise(world.seed * 31 + 5);
  const cl = (v, a, b) => v < a ? a : v > b ? b : v;
  const isW = (x, y) => tiles[cl(y, 0, N - 1) * N + cl(x, 0, N - 1)] === WATER ? 1 : 0;
  return (px, py) => {
    const fx = px / T - 0.5, fy = py / T - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
    const b = (isW(x0, y0) * (1 - u) + isW(x0 + 1, y0) * u) * (1 - v) + (isW(x0, y0 + 1) * (1 - u) + isW(x0 + 1, y0 + 1) * u) * v;
    return b + (nz(px, py, 9) - 0.5) * 0.5 + (nz(px + 500, py, 4) - 0.5) * 0.22;
  };
}
function paintTerrain(g, world, rng) {
  const { tiles, shade } = world, T = TILE;
  const nz = smallNoise(world.seed * 31 + 5);
  const cl = (v, a, b) => v < a ? a : v > b ? b : v;
  const tAt = (x, y) => tiles[cl(y, 0, N - 1) * N + cl(x, 0, N - 1)];
  // per tile: water depth in tiles (from land), and a smoothed shade
  const depth = new Float32Array(N * N).fill(99);
  const q = [];
  for (let i = 0; i < N * N; i++) if (tiles[i] !== WATER) { depth[i] = 0; q.push(i); }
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
  const W = SIZE * RES, img = g.createImageData(W, W), d = img.data;
  const set = (i, col) => { d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255; };
  for (let fy = 0; fy < W; fy++) for (let fx = 0; fx < W; fx++) {
    const px = (fx + 0.5) / RES - 0.5, py = (fy + 0.5) / RES - 0.5;
    const i = (fy * W + fx) * 4, th = BAYER[(fy & 3) * 4 + (fx & 3)];
    const w = wAt(px, py);
    if (w > 0.5) {
      // water: shallow and lighter near the shore, deeper and darker out to sea, banded with a dither
      const dd = bil(dep, px, py) + (nz(px, py + 900, 22) - 0.5) * 1.2;
      const k = cl(dd * 1.15 + th * 1.0 - 0.5, 0, WATER_T.length - 1) | 0;
      let col = WATER_T[k];
      if (w < 0.56) col = th < 0.6 ? FOAM : FOAM_D;            // a broken line of foam where it laps
      else if (w < 0.64 && th < 0.35) col = FOAM_D;
      set(i, col); continue;
    }
    const f = bil(isF, px, py) + (nz(px + 200, py + 300, 7) - 0.5) * 0.55 + (nz(px, py, 3) - 0.5) * 0.18;
    const n2 = nz(px, py, 30) * 0.9 + nz(px + 77, py + 11, 5) * 0.35;
    if (f > 0.5) {
      const k = cl((f - 0.5) * 3 + n2 * 2.4 + th * 1.2 - 0.6, 0, FOREST_T.length - 1) | 0;
      set(i, FOREST_T[FOREST_T.length - 1 - k]); continue;
    }
    // grass: the old tile shades, blended smooth, with drifts of lighter and darker sward
    const s = bil(shd, px, py) / 3;
    let v = s * 3.2 + (n2 - 0.6) * 3 + th * 1.1 + 1.6;
    if (f > 0.3) v -= (f - 0.3) * 9;                            // the woods' shade spills onto the grass
    let col = GRASS_T[cl(v, 0, GRASS_T.length - 1) | 0];
    if (w > 0.44) col = th < 0.7 ? SAND : SAND_D;               // a lip of sand and shingle
    else if (w > 0.38) col = th < 0.5 ? WET : col;              // damp ground behind it
    set(i, col);
  }
  g.putImageData(img, 0, 0);
  // tufts, in fine pixels: a dark blade or two with a sunlit tip, a few low flowers, leaf litter in the woods,
  // and calm ripples on the sea
  const lit = hex('#b4b778'), dk = hex('#7a844a'), dk2 = hex('#6e7a44'), fl = ['#d8cfa6', '#c9b46a', '#a99ab0', '#e0d6b8'].map(hex);
  const P = painter(g), h = 1 / RES;
  for (let k = 0; k < 42000; k++) {
    const x = rng.int(RES, SIZE * RES - 2 * RES) * h, y = rng.int(RES, SIZE * RES - 2 * RES) * h;
    const ti = Math.floor(y / T) * N + Math.floor(x / T), t = tiles[ti];
    if (t === WATER || wAt(x, y) > 0.4) continue;
    if (t === FOREST) { if (rng.chance(0.35)) { P(x, y, rng.chance(0.7) ? '#2b4227' : '#56673a', h); if (rng.chance(0.3)) P(x + h, y, '#2b4227', h); } continue; }
    if (rng.chance(0.04)) { const f = rng.pick(fl); P(x, y, f, h); if (rng.chance(0.5)) P(x + h, y + h, f, h); continue; }
    // a blade leaning a little left or right: two or three fine pixels, the top one lit
    const lean = rng.chance(0.5) ? h : -h, tall = rng.chance(0.4) ? 3 : 2;
    for (let j = 0; j < tall; j++) P(x + (j === tall - 1 ? lean : 0), y - j * h, j === tall - 1 && rng.chance(0.6) ? lit : (j ? dk : dk2), h);
  }
  for (let k = 0; k < 2200; k++) {
    const x = rng.int(0, SIZE - 8), y = rng.int(0, SIZE - 1) + rng.int(0, RES - 1) * h;
    if (tiles[Math.floor(y / T) * N + Math.floor(x / T)] !== WATER || depth[Math.floor(y / T) * N + Math.floor(x / T)] < 2) continue;
    const L = rng.int(3, 7);
    g.fillStyle = rng.chance(0.5) ? 'rgba(120,160,195,0.5)' : 'rgba(40,75,110,0.45)'; g.fillRect(x, y, L, h);
    if (rng.chance(0.5)) { g.fillStyle = 'rgba(150,185,215,0.35)'; g.fillRect(x + 1, y - h, L - 2, h); }
  }
}

// opts.town: the farming village's roads, plaza and well. opts.paths: footpaths [{pts, w}] drawn instead.
// opts.tracks: ways trodden to the works [{pts, w}], drawn over either.
export function drawGround(world, opts = { town: true, paths: [] }) {
  const [c, g] = canvas(SIZE, SIZE);

  // the terrain is painted once per map and kept; later redraws (new tracks) only copy it
  if (!world._terrain) { const [tc, tg] = canvas(SIZE, SIZE); paintTerrain(tg, world, makeRng(world.seed * 7 + 3)); world._terrain = tc; }
  g.drawImage(world._terrain, 0, 0);
  const put = painter(g);
  // Roads: stroke a mask, then lay the colour pixel by pixel with stepped alpha for a soft pixel edge.
  const layer = (draw, colorFn) => {
    const [m, mg] = canvas(SIZE, SIZE);
    mg.lineCap = 'round'; mg.lineJoin = 'round';
    draw(mg);
    const W = SIZE * RES, md = mg.getImageData(0, 0, W, W).data;
    const img = g.getImageData(0, 0, W, W), d = img.data;
    for (let i = 0; i < md.length; i += 4) {
      const a = md[i + 3];
      if (a < 40) continue;
      const res = colorFn(md[i], md[i + 1], md[i + 2], a);
      if (!res) continue;
      const [col, al] = res;
      d[i] = d[i] + (col[0] - d[i]) * al; d[i + 1] = d[i + 1] + (col[1] - d[i + 1]) * al; d[i + 2] = d[i + 2] + (col[2] - d[i + 2]) * al;
    }
    g.putImageData(img, 0, 0);
  };
  const stroke = (mg, pts, w, style) => {
    mg.strokeStyle = style; mg.lineWidth = w; mg.beginPath();
    pts.forEach((p, i) => i ? mg.lineTo(p[0], p[1]) : mg.moveTo(p[0], p[1])); mg.stroke();
  };
  // Tracks to the works: the same pale dirt, a little fainter, with a few worn spots.
  const trodden = () => {
    if (!opts.tracks || !opts.tracks.length) return;
    layer(mg => {
      for (const r of opts.tracks) stroke(mg, r.pts, r.w + 2, 'rgb(255,0,0)');
      for (const r of opts.tracks) stroke(mg, r.pts, Math.max(1, r.w - 1.5), 'rgb(0,255,0)');
    }, (r, gg, b, a) => gg > 128 ? [ROAD, 0.5] : [ROAD, 0.2]);
  };
  // Pale roads and paths, with the plaza.
  if (!opts.town) {
    if (opts.paths && opts.paths.length) layer(mg => {
      for (const r of opts.paths) stroke(mg, r.shown || r.pts, r.w + 2, 'rgb(255,0,0)');
      for (const r of opts.paths) stroke(mg, r.shown || r.pts, Math.max(1, r.w - 1), 'rgb(0,255,0)');
    }, (r, gg) => gg > 128 ? [ROAD, 0.55] : [ROAD, 0.25]);
    trodden();
    return c;
  }
  layer(mg => {
    for (const r of world.roads) if (r.kind !== 'track') stroke(mg, r.shown || r.pts, r.w + 3, 'rgb(255,0,0)');
    mg.fillStyle = 'rgb(255,0,0)'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r + 3, 0, 7); mg.fill();
    for (const r of world.roads) if (r.kind !== 'track') stroke(mg, r.shown || r.pts, Math.max(1, r.w - 1), 'rgb(0,255,0)');
    mg.fillStyle = 'rgb(0,255,0)'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r, 0, 7); mg.fill();
  }, (r, gg, b, a) => gg > 128 ? [ROAD, 0.72] : [ROAD, 0.36]);
  // The plaza: paler, with a well in the middle.
  layer(mg => { mg.fillStyle = '#fff'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r - 3, 0, 7); mg.fill(); }, () => [PLAZA, 0.6]);
  const wx = Math.round(world.plaza.x), wy = Math.round(world.plaza.y);
  g.fillStyle = 'rgba(40,30,20,0.35)'; g.fillRect(wx - 2, wy - 1, 6, 5);
  g.fillStyle = '#8b8577'; g.fillRect(wx - 3, wy - 3, 6, 6); g.fillStyle = '#2f4a66'; g.fillRect(wx - 2, wy - 2, 4, 4);
  // The darker track with a visible edge.
  layer(mg => {
    for (const r of world.roads) if (r.kind === 'track') stroke(mg, r.shown || r.pts, r.w + 2, 'rgb(255,0,0)');
    for (const r of world.roads) if (r.kind === 'track') stroke(mg, r.shown || r.pts, r.w - 1, 'rgb(0,255,0)');
  }, (r, gg) => gg > 128 ? [TRACK, 0.85] : [TRACK_EDGE, 0.7]);
  trodden();
  return c;
}

// --- Objects ---

const ROOFS = [['#b5502e', '#cf7048', '#8e3c22', '#5e2a18'], ['#a8492c', '#c4673f', '#833720', '#56261a'], ['#bd5a34', '#d77d52', '#97432a', '#62301c']];

// A pitched roof seen from above and a little from the front: sunlit upper slope, shaded lower slope,
// a crisp ridge, an eave line, a sliver of pale wall below, and a soft shadow down-right.
export const chimneyAt = (L, D) => [Math.round(L * 0.68), Math.floor(D / 2) - 3];
export function drawHouse(L, D, tint) {
  const [c, g] = canvas(L + 3, D + 5);
  const put = painter(g);
  const [base, light, dark, line] = ROOFS[tint].map(hex);
  const WALL = hex('#ddcba1'), WALL_D = hex('#b49f74');
  // a soft two-step shadow, cast down and to the right as the trees' are
  g.fillStyle = 'rgba(30,25,15,0.14)'; g.fillRect(3, 3, L, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.22)'; g.fillRect(2, 2, L, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.12)'; g.fillRect(1, D + 2, L + 1, 1);
  const mid = Math.floor(D / 2);
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
    let col = y < mid ? light.map((v, i) => (v + base[i]) >> 1) : dark;
    if (y === mid - 1) col = light;                        // ridge catches the sun
    if (y === mid) col = line.map((v, i) => (v * 2 + dark[i]) / 3 | 0); // ridge shadow
    if (y === 0) col = base;
    if (y === D - 1) col = line;                           // eave
    if (x === 0 || x === L - 1) col = col.map(v => v - 28); // gable ends
    else if (x % 2 === 0 && y > 0 && y < D - 1 && y !== mid - 1 && y !== mid) col = col.map(v => v - 9); // courses of tile or thatch
    // weathering: a few darker and mossy tiles, the lower slope more than the sunlit one
    const h = ((x * 73 + y * 151 + L * 17 + tint * 29) % 97) / 97;
    if (y > 0 && y < D - 1 && y !== mid - 1 && h < (y >= mid ? 0.1 : 0.05)) col = h < 0.03 ? col.map((v, i) => (v * 3 + [96, 100, 64][i]) >> 2) : col.map(v => v - 14);
    // the ridge's sunlit tiles catch a brighter glint here and there
    if (y === mid - 1 && h > 0.8) col = light.map(v => Math.min(255, v + 14));
    put(x, y, col);
  }
  // a stone chimney on the upper slope with a dark flue and its own small shadow (smoke rises from here)
  const [chx, chy] = chimneyAt(L, D);
  if (D >= 8) {
    put(chx + 2, chy + 1, line); put(chx + 2, chy + 2, line); put(chx, chy + 2, line); put(chx + 1, chy + 2, line);
    put(chx, chy, '#a39a88'); put(chx + 1, chy, '#8a8170'); put(chx, chy + 1, '#7c7362'); put(chx + 1, chy + 1, '#3a2f26');
  }
  for (let x = 0; x < L; x++) { put(x, D, x === 0 || x === L - 1 ? WALL_D : WALL); put(x, D + 1, WALL_D); }
  if (L >= 14) { put(Math.floor(L / 2), D, '#5a3f26'); put(Math.floor(L / 2), D + 1, '#4a321e'); }
  if (L >= 12) { put(2, D, '#7d6a4c'); put(L - 3, D, '#7d6a4c'); }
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
  const put = painter(g);
  const C = t.c.map(hex), rng = makeRng(v * 17 + sub * 5 + 1);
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
  // shadow, longer than the crown is wide
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (inside(x + 0.5 - 2.5, y + 0.5 - 3) || inside(x + 0.5 - 1.5, y + 0.5 - 1.5)) put(x, y, 'rgba(20,30,15,0.42)');
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const X = x + 0.5, Y = y + 0.5;
    if (!inside(X, Y)) continue;
    const edge = !inside(X - 1, Y) || !inside(X + 1, Y) || !inside(X, Y - 1) || !inside(X, Y + 1);
    let l;
    if (t.kind === 'pine') {
      const dx = X - cx, dy = Y - cy, d = Math.hypot(dx, dy) / r;
      l = -(dx + dy) / r * 0.9 + (1 - d) * 0.9 - 0.3;           // a raised cone: light falls on its upper-left side
      if (((Math.atan2(dy, dx) * spikes / 6.28 + 10) % 1) < 0.25) l -= 0.35; // the dark lines between the boughs
    } else {
      // light from the lobe this pixel sits highest on
      let best = -9, bl = lobes[0];
      for (const lb of lobes) { const q = lb[2] - Math.hypot(X - cx - lb[0], Y - cy - lb[1]); if (q > best) { best = q; bl = lb; } }
      const dx = (X - cx - bl[0]) / bl[2], dy = (Y - cy - bl[1]) / bl[2];
      l = -(dx + dy) * 0.75 + (bl === lobes[0] ? 0 : 0.1);
    }
    l += (((x * 37 + y * 61 + sub * 13) % 11) / 11 - 0.5) * 0.35;  // leafy grain
    let k = l > 0.75 ? 4 : l > 0.2 ? 3 : l > -0.35 ? 2 : 1;
    if (edge) k = Math.min(k, l > 0.6 ? 2 : 0);
    put(x, y, C[k]);
  }
  if (t.kind === 'birch') { put(Math.round(cx) + 2, Math.round(cy) + 2, '#d8d2bf'); }  // a glimpse of pale bark
  return c;
}

// The windmill from above: a round tower under its cap. The sails turn in an upright wheel on the cap's
// south side, so from above they show edge-on (see drawSailBlade), and their shadow turns on the ground.
export function drawWindmillBody() {
  const S = 16, [c, g] = canvas(S, S), put = painter(g), cx = 7, cy = 7, r = 6;
  const body = hex('#8c4a30'), lit = hex('#a85f3c'), dk = hex('#4e2818');
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (Math.hypot(x + 0.5 - cx - 2, y + 0.5 - cy - 2) < r) put(x, y, 'rgba(25,20,10,0.45)');
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    let col = d > r - 1 ? dk : (dx + dy < -2 ? lit : body);
    if (d < 2.2) col = hex('#6e3a24');
    put(x, y, col);
  }
  return c;
}

// One sail seen from above, lying along +x from the hub: the stock (a dark line) and the cloth beside it.
export function drawSailBlade() {
  const [c, g] = canvas(20, 5);
  g.fillStyle = '#5b4632'; g.fillRect(0, 2, 20, 1);
  g.fillStyle = '#e6dbbf'; g.fillRect(3, 0, 16, 2);
  g.fillStyle = '#cfc2a0'; for (let x = 5; x < 19; x += 4) g.fillRect(x, 0, 1, 2);
  g.fillStyle = '#5b4632'; g.fillRect(3, 0, 16, 1); g.fillRect(18, 0, 1, 3);
  return c;
}

export function drawSails() {
  const S = 40, [c, g] = canvas(S, S), m = S / 2;
  const frame = '#5b4632', cloth = '#e6dbbf', cloth2 = '#cfc2a0';
  for (let k = 0; k < 4; k++) {
    g.save(); g.translate(m, m); g.rotate(k * Math.PI / 2);
    g.fillStyle = frame; g.fillRect(-1, -m + 1, 2, m - 1);
    g.fillStyle = cloth; g.fillRect(1, -m + 2, 4, m - 6);
    g.fillStyle = cloth2; for (let y = -m + 4; y < -4; y += 4) g.fillRect(1, y, 4, 1);
    g.fillStyle = frame; g.fillRect(5, -m + 2, 1, m - 6);
    g.restore();
  }
  g.fillStyle = '#3e2a1a'; g.fillRect(m - 2, m - 2, 4, 4);
  return c;
}

export function drawDock(len) {
  const W = 12, [c, g] = canvas(len + 2, W + 3), put = painter(g);
  const top = 1;
  g.fillStyle = 'rgba(20,30,50,0.4)'; g.fillRect(2, top + 2, len, W);
  for (let x = 0; x < len; x++) {
    const plank = Math.floor(x / 3), dark = x % 3 === 2;
    for (let y = 0; y < W; y++) {
      let col = (plank % 2) ? '#8d6a43' : '#9a7549';
      if (dark) col = '#5e4429';
      if (y === 0 || y === W - 1) col = '#4f3822';
      put(x, top + y, col);
    }
  }
  for (const px of [0, len - 2, Math.floor(len / 2)]) { g.fillStyle = '#3b2a18'; g.fillRect(px, top - 1, 2, 2); g.fillRect(px, top + W - 1, 2, 2); }
  // Crates and barrels.
  const crate = (x, y) => { g.fillStyle = '#3b2a18'; g.fillRect(x, y, 5, 5); g.fillStyle = '#b08a55'; g.fillRect(x + 1, y + 1, 3, 3); put(x + 2, y + 2, '#6d5030'); };
  const barrel = (x, y) => { g.fillStyle = '#3b2a18'; g.fillRect(x + 1, y, 3, 5); g.fillRect(x, y + 1, 5, 3); g.fillStyle = '#8a5a34'; g.fillRect(x + 1, y + 1, 3, 3); put(x + 2, y + 2, '#a8754a'); };
  crate(6, top + 2); crate(11, top + 4); barrel(18, top + 2); barrel(len - 10, top + 5);
  return c;
}

export function drawBoat() {
  const L = 24, H = 10, [c, g] = canvas(L + 2, H + 2), put = painter(g);
  const inside = (x, y) => {
    const t = x / (L - 1); // 0 stern .. 1 bow
    const half = (H / 2) * (t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35 * 0.95);
    return Math.abs(y + 0.5 - H / 2) < half;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) if (inside(x, y)) put(x + 2, y + 2, 'rgba(15,30,55,0.4)');
  for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    const rim = !edge && (!inside(x - 1, y - 1) || !inside(x + 1, y + 1) || !inside(x - 1, y + 1) || !inside(x + 1, y - 1));
    let col = edge ? '#3f2b18' : rim ? '#9a7048' : '#6e4c2c';
    if (!edge && !rim && (x === 7 || x === 13)) col = '#a47a4e';
    put(x, y, col);
  }
  put(10, 4, '#2a1c10'); put(10, 5, '#2a1c10');
  return c;
}

// Fields as a see-through overlay the size of the map. Each plot is drawn as one piece of
// ploughland: long strips of slightly different tones running along the nearest road, a ragged
// hedgerow round the outside, a strip of grass between neighbours, now and then a bush in the hedge.
const FIELD_PAL = [
  { t: ['#8a714a', '#826a44', '#907851'], row: '#6f5a3b', fleck: '#8c9a58' },             // spring: dark earth, first green
  { t: ['#7c8949', '#748247', '#838e4f'], row: '#69763f', fleck: '#8e9a58' },             // summer: green corn
  { t: ['#b39a58', '#a98f50', '#b9a161'], row: '#97814a', fleck: '#8a7140', hi: '#c8b06c' }, // autumn: ripe, with stooks
  { t: ['#9c8d6d', '#948566', '#a49576'], row: '#887a5a', fleck: '#b2a484' },             // winter: stubble
];
const HEDGE = ['#5c6a3a', '#54623a', '#66733f'].map(hex);
const BUSH = ['#3f4f2c', '#4b5c32', '#6c7c46'].map(hex);
const hash = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function drawFields(world, plots, season, c0, territory) {
  const c = c0 || canvas(SIZE, SIZE)[0];
  const g = c.getContext('2d');
  g.clearRect(0, 0, SIZE, SIZE);
  if (territory) drawTerritory(g, world, territory.x, territory.y, territory.r);
  if (!plots.length) return c;
  const W = SIZE * RES, img = g.getImageData(0, 0, W, W), d = img.data;
  const pal = FIELD_PAL[season], tones = pal.t.map(hex), row = hex(pal.row), fleck = hex(pal.fleck);
  const set = (x, y, col, a = 255) => { for (let j = 0; j < RES; j++) for (let k = 0; k < RES; k++) { const i = ((y * RES + j) * W + x * RES + k) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = a; } };
  const bushes = [];
  for (const p of plots) {
    const own = new Set(p.tiles), ca = Math.cos(p.ang), sa = Math.sin(p.ang);
    const shift = Math.round((hash(p.id, 7) - 0.5) * 14);       // each plot a shade apart
    const ph = hash(p.id, 3) * 6.28;
    const wob = t => 2.1 + 0.8 * Math.sin(t * 0.21 + ph) + 0.45 * Math.sin(t * 0.53 + ph * 2); // a gentle wander
    for (const tile of p.tiles) {
      const tx = tile % N, ty = Math.floor(tile / N), X = tx * TILE, Y = ty * TILE;
      const open = { l: !own.has(tile - 1) || tx === 0, r: !own.has(tile + 1) || tx === N - 1, u: !own.has(tile - N), dn: !own.has(tile + N) };
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const px = X + x, py = Y + y;
        // how far inside the plot's outer edge this pixel lies, against a wobbling margin
        let inX = Infinity, inY = Infinity;
        if (open.l) inX = Math.min(inX, x + 0.5 - wob(py));
        if (open.r) inX = Math.min(inX, TILE - x - 0.5 - wob(py + 40));
        if (open.u) inY = Math.min(inY, y + 0.5 - wob(px + 80));
        if (open.dn) inY = Math.min(inY, TILE - y - 0.5 - wob(px + 120));
        let inside = Math.min(inX, inY);
        if (inX < 4 && inY < 4) inside = 4 - Math.hypot(4 - Math.max(inX, -4), 4 - Math.max(inY, -4)); // round the corners
        if (inside < 0) continue;
        if (inside < 1.4) { // hedgerow
          const hcol = inside < 0.5 ? HEDGE[1] : (hash(Math.floor(px / 3), Math.floor(py / 3)) < 0.3 ? HEDGE[2] : HEDGE[0]);
          set(px, py, hcol, 235);
          if (hash(Math.floor(px / 4), Math.floor(py / 4), p.id) < 0.05 && hash(px, py) < 0.08) bushes.push([px, py]);
          continue;
        }
        const v = -px * sa + py * ca, u = px * ca + py * sa;   // across and along the strips
        const strip = Math.floor(v / 6), within = v - strip * 6;
        let col = tones[Math.floor(hash(strip, p.id) * 3)];
        col = col.map(q => q + shift);
        if (within < 1) col = row.map(q => q + shift);
        else if (season === 1 && Math.floor(within) % 2 === 0) col = col.map(q => q - 6);
        const n = hash(px, py, 5);
        if (season === 0 && Math.floor(within) === 3 && n < 0.55) col = fleck;
        if (season === 3 && n < 0.07) col = fleck;
        if (season === 1 && n < 0.05) col = fleck;
        if (n < 0.03 && season !== 3) col = col.map(q => q + (n < 0.015 ? 4 : -4));
        set(px, py, col);
        // stooks standing in the middle of a strip, spaced along it
        if (season === 2 && Math.floor(within) === 3 && Math.floor(u) % 11 === 0 && hash(strip, Math.floor(u / 11), p.id) < 0.45) {
          set(px, py, hex(pal.hi));
          if (px + 1 < SIZE) set(px + 1, py, fleck);
          if (py + 1 < SIZE) set(px, py + 1, fleck);
        }
      }
    }
  }
  // a few bushes and small trees along the hedges
  for (const [bx, by] of bushes) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) {
    const r = Math.hypot(x, y);
    if (r > 2.3 || bx + x < 0 || by + y < 0 || bx + x >= SIZE || by + y >= SIZE) continue;
    set(bx + x, by + y, r > 1.6 ? BUSH[0] : (x + y < 0 ? BUSH[2] : BUSH[1]));
  }
  g.putImageData(img, 0, 0);
  return c;
}

// A hide tent seen from above: a cone of hide panels in two tones, lit from the upper left,
// pole tips standing out of the smoke hole at the top.
export function drawTent(v) {
  const S = 20, [c, g] = canvas(S, S), put = painter(g);
  const cx = 9, cy = 10, r = 7.5;
  const hides = v ? [hex('#c4a470'), hex('#9a7a4c')] : [hex('#d0b482'), hex('#a8895a')];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x + 0.5 - cx - 1.5, y + 0.5 - cy - 1.5);
    if (d < r + 0.3) put(x, y, 'rgba(30,25,15,0.35)');
  }
  // the peak sits a little up and left of the hem's centre, as a cone seen from above-front
  const px = cx - 1, py = cy - 2;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    const ax = x + 0.5 - px, ay = y + 0.5 - py, a = Math.atan2(ay, ax) + Math.PI;
    const panel = Math.floor(a / (Math.PI / 3));
    let col = hides[panel % 2];
    const lit = -(ax * 0.7 + ay * 0.7) / r;         // sun from the upper left
    col = col.map(q => Math.max(0, Math.min(255, q + lit * 40)));
    if (Math.abs(((a / (Math.PI / 3)) % 1) - 0.5) > 0.42 && Math.hypot(ax, ay) > 2) col = col.map(q => q - 38); // seams from the peak
    if (d > r - 1) col = hex('#5a4128');
    else if (d > r - 2) col = col.map(q => q - 22);  // the hem, pegged down
    put(x, y, col);
  }
  // pole tips crossing out of the smoke hole
  const pole = '#3f2a17', tip = '#7a5a36';
  for (const [dx, dy] of [[-1, -1], [1, -1], [0, -1], [-1, 0], [1, 0]]) {
    for (let k = 1; k <= 3; k++) put(px - 1 + dx * k + (dx ? 0 : 0), py - 1 + dy * k, pole);
    put(px - 1 + dx * 4, py - 1 + dy * 4, tip);
  }
  g.fillStyle = '#2a1d12'; g.fillRect(px - 1, py - 1, 2, 2);
  put(px, py - 1, '#4a3420');
  return c;
}

// A fire in a ring of stones.
export function drawHearth() {
  const S = 14, [c, g] = canvas(S, S), put = painter(g);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x + 0.5 - 7, y + 0.5 - 7);
    if (d < 6.4 && d > 4.2) put(x, y, ((x * 3 + y * 5) % 7) < 3 ? '#6e695e' : ((x + y) % 2 ? '#9a9486' : '#857f72'));
    else if (d <= 4.2) put(x, y, d < 2.5 ? '#2c2018' : '#3d3024');
  }
  put(5, 8, '#6a4a2a'); put(6, 8, '#6a4a2a'); put(7, 6, '#6a4a2a'); put(8, 7, '#6a4a2a');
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
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.min(Math.hypot(x - 3.5, y - 5.5) / 3.5, Math.hypot(x - 6, y - 3.5) / 3);
    if (d < 1) put(x, y, `rgba(${d < 0.5 ? '226,220,206' : '200,194,182'},${(0.7 - d * 0.5).toFixed(2)})`);
  }
  return c;
}

// A drying rack: two posts, a pole, and fish (or strips of meat) hung along it.
export function drawRack(meat) {
  const [c, g] = canvas(16, 9), put = painter(g);
  g.fillStyle = 'rgba(30,25,15,0.3)'; g.fillRect(2, 5, 14, 3);
  g.fillStyle = '#4a321c'; g.fillRect(0, 2, 2, 5); g.fillRect(13, 2, 2, 5);
  g.fillStyle = '#6b4a2b'; g.fillRect(0, 2, 15, 1);
  for (let x = 2; x < 13; x += 2) {
    if (meat) { put(x, 3, '#8a3c28'); put(x, 4, '#9e4a30'); put(x, 5, '#7a3422'); }
    else { put(x, 3, '#a9b3b6'); put(x, 4, '#c9d1d0'); put(x, 5, '#8c979b'); put(x, 6, '#6f7a7c'); }
  }
  return c;
}
// A net spread on the grass to dry.
export function drawNet() {
  const [c, g] = canvas(12, 10), put = painter(g);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 12; x++) {
    const inside = Math.abs(x - 5.5) / 6 + Math.abs(y - 4.5) / 5.5 < 1.05;
    if (inside && ((x + y) % 3 === 0 || (x - y + 30) % 3 === 0)) put(x, y, 'rgba(70,52,32,0.85)');
  }
  put(0, 4, '#c9c0a8'); put(11, 5, '#c9c0a8'); put(5, 0, '#c9c0a8');
  return c;
}
// A hide pegged out to dry.
export function drawHide() {
  const [c, g] = canvas(10, 9), put = painter(g);
  const rows = ['..xxxxx...', '.xxxxxxx..', 'xxxxxxxxx.', '.xxxxxxxx.', '.xxxxxxxx.', 'xxxxxxxxx.', '.xxxxxxx..', '..xxx.xx..', '..........'];
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === 'x') put(x, y, (x + y) % 4 ? '#c8a878' : '#b89566'); }));
  for (const [x, y] of [[1, 2], [8, 2], [0, 5], [8, 5], [2, 7], [7, 7]]) put(x, y, '#3b2a18');
  return c;
}
// A fisher's hut: low and round-cornered, with a thatch or turf roof.
export function drawHut(v) {
  const L = v === 2 ? 13 : 11, D = v === 2 ? 9 : 8;
  const [c, g] = canvas(L + 3, D + 5), put = painter(g);
  const pal = v === 1 ? ['#7d6f45', '#8f8152', '#5f5434', '#4a4128'] : ['#b39557', '#c9ab68', '#937642', '#6b5430'];
  const [base, light, dark, line] = pal.map(hex);
  g.fillStyle = 'rgba(30,25,15,0.22)'; g.fillRect(1, 3, L + 2, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.36)'; g.fillRect(2, 3, L, D + 1);
  const mid = Math.floor(D / 2);
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
    if ((x === 0 || x === L - 1) && (y === 0 || y === D - 1)) continue; // rounded corners
    let col = y < mid ? base : dark;
    if (y === mid - 1) col = light;
    if (y === mid) col = line;
    if (y === D - 1 || x === 0 || x === L - 1) col = line;
    else if ((x * 3 + y * 7) % 5 === 0) col = col.map(q => q + (y < mid ? 14 : -10)); // straw ends
    put(x, y, col);
  }
  for (let x = 1; x < L - 1; x++) { put(x, D, '#cdb98e'); put(x, D + 1, '#a8936a'); }
  put(Math.floor(L / 2), D, '#4a321e');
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

export function drawWorks(world, st, year, c0) {
  const c = c0 || canvas(SIZE, SIZE)[0];
  const g = c.getContext('2d');
  g.clearRect(0, 0, SIZE, SIZE);
  const W = SIZE * RES, img = g.getImageData(0, 0, W, W), d = img.data;
  // paint over what is already there, with alpha. put(x, y) fills a world pixel (RES x RES fine pixels);
  // put.fine(fx, fy) one fine pixel, in fine coordinates (world x RES).
  const fine = (fx, fy, col, a = 1) => {
    fx = Math.round(fx); fy = Math.round(fy);
    if (fx < 0 || fy < 0 || fx >= W || fy >= W || a <= 0) return;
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
  (world.deposits || []).forEach((dep, n) => {
    const salt = 100 + n * 17;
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
    const w = workOn(n);
    if (!w) return;
    const cx = (w.tile % N) * TILE + 8, cy = Math.floor(w.tile / N) * TILE + 8;
    const left = 1 - w.taken / w.amount;
    if (w.type === 'quarry') quarry(put, cx, cy, w.taken, salt);
    else if (w.type === 'claypit') clayPit(put, cx, cy, 1 - left, salt);
    else if (w.type === 'mine') mine(put, cx, cy, 1 - left, salt);
    else if (w.type === 'ironmine') mine(put, cx, cy, 1 - left, salt, true);
    else if (w.type === 'bogpit') bogPit(put, cx, cy, 1 - left, salt);
  });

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
  // A building turned to the way it fronts: drawn flat into a scrap, then laid down turned (nearest pixel, no blur).
  const turned = (a, ox, oy, draw) => {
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
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const sx = Math.round(OX + ca * dx + sa * dy), sy = Math.round(OY - sa * dx + ca * dy);
      const o = buf.get((sy + 8192) * 16384 + (sx + 8192));
      if (o) fine(Math.round(OX + dx), Math.round(OY + dy), o, o[3]);
    }
  };
  for (const b of (st && st.buildings) || []) {
    const cx = (b.tile % N) * TILE + 8, cy = Math.floor(b.tile / N) * TILE + 8, a = b.rot || 0;
    if (b.type === 'granary') turned(a, cx, cy, p => granary(p, cx, cy, b));
    else if (b.type === 'longhouse') turned(a, cx, cy, p => longhouse(p, cx, cy, b));
    // a workshop's yard is its tile and the tiles beside and above it
    else if (b.type === 'tannery') turned(a, cx, cy - 8, p => tannery(p, cx, cy - 8, b));
    else if (b.type === 'weaver') turned(a, cx, cy - 8, p => weavingShed(p, cx, cy - 8, b));
    else if (b.type === 'smithy') turned(a, cx, cy - 8, p => { smithy(p, cx, cy - 8, b); if (b.built && b.bloom) bloomery(p, cx - 12, cy - 6, b.bloom); });
  }
  g.putImageData(img, 0, 0);
  return c;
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
// A log seen end on: bark round a pale cut face with growth rings and a dark heart. (fx, fy) fine centre, r fine radius.
function logEnd(put, fx, fy, r, salt, aged) {
  const F = put.fine, face = hex(aged ? '#b39a6c' : '#d4b47c'), ring = hex(aged ? '#97805a' : '#b8955e'), bark = hex('#5c4028'), barkL = hex('#7a5a3a');
  for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    if (d >= r + 0.6) continue;
    let col = d > r - 0.6 ? (x + y < 0 ? barkL : bark) : Math.round(d) % 2 === 1 && d > 0.9 ? ring : face;
    if (d < 0.9 && r > 1) col = hex(aged ? '#8d7756' : '#a8834e');
    if (d <= r - 0.6 && x + y < -r * 0.6) col = shift(col, 10);
    if (d <= r - 0.6 && hash(x, y, salt) < 0.06) col = shift(col, -12); // a check crack
    F(fx + x, fy + y, col);
  }
  F(fx + r + 1, fy + 1, SHADE, 0.3); F(fx + 1, fy + r + 1, SHADE, 0.3); F(fx + r, fy + r, SHADE, 0.3);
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
  heap(put, sx, sy, hr * 1.4, hr, salt + 2, (l, d, gx, gy) => {
    const hh = hash(gx, gy, salt);
    if (hh < 0.07) return l > 0.2 ? ORE2 : ORE;
    return PAL[l > 0.45 ? 3 : l > 0 ? 2 : l > -0.5 ? 1 : 0];
  }, 0.9);
  // the adit: a dark mouth, deeper in the middle, its edge broken
  const M0 = hex('#120e0a'), M1 = hex('#2a221a'), M2 = hex('#3e3428');
  fineFill(put, cx, cy, -4.5, -3.5, 4.5, 3.5, (x, y, gx, gy) => {
    const f = Math.hypot(x / 4.2, (y + 0.5) / 3.6) + (hash(gx, gy, salt + 3) - 0.5) * 0.08;
    return f < 1 ? (f < 0.55 ? M0 : f < 0.85 ? M1 : (x + y < 0 ? M1 : M2)) : null;
  });
  // timber frame: two props and a lintel, adzed, lit on the left, the lintel's ends showing their rings
  const WOOD = hex('#5b3e24'), WOODL = hex('#7a5634'), WOODD = hex('#4a321e'), LINT = hex('#9a7248'), LINTD = hex('#7d5a36');
  const F = put.fine, X = cx * RES, Y = cy * RES;
  for (const px of [-5, 5]) for (let fy = -3 * RES; fy < 4 * RES; fy++) {
    F(X + px * RES, Y + fy, WOODL); F(X + px * RES + 1, Y + fy, fy % 5 === 0 ? WOODD : WOOD);
    F(X + px * RES + 2, Y + fy + 1, SHADE, 0.35); F(X + px * RES + 3, Y + fy + 1, SHADE, 0.15);
  }
  for (let fx = -6 * RES; fx < 7 * RES; fx++) {
    F(X + fx, Y - 4 * RES, fx < 0 ? shift(LINT, 10) : LINT); F(X + fx, Y - 4 * RES + 1, fx % 6 === 0 ? LINTD : fx < 0 ? LINT : LINTD);
    F(X + fx, Y - 3 * RES, WOODD); F(X + fx, Y - 3 * RES + 1, M1, 0.6);
  }
  logEnd(put, X - 6 * RES - 1, Y - 4 * RES + 1, 1, salt, true); logEnd(put, X + 7 * RES, Y - 4 * RES + 1, 1, salt + 1, true);
  // spare props on the ground, to the left of the heap
  for (let k = 0; k < 2; k++) {
    const lx = X - 9 * RES, ly = Y + (5 + k * 2) * RES;
    for (let fx = 0; fx < 7 * RES; fx++) { F(lx + fx + k * 2, ly, WOODL); F(lx + fx + k * 2, ly + 1, WOOD); F(lx + fx + k * 2 + 1, ly + 2, SHADE, 0.3); }
    F(lx + 7 * RES + k * 2, ly, hex('#c6a36a')); F(lx + 7 * RES + k * 2, ly + 1, hex('#a8874f'));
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
  const F = put.fine, tx = (cx - Math.round(r) + 1) * RES, ty = (cy + Math.round(r) + 2) * RES;
  for (let k = 0; k < 3; k++) for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) {
    const X = tx + k * 5, Y = ty + (k % 2);
    F(X + x, Y + y, y === 0 ? hex('#5e4a34') : x === 3 ? hex('#2e2418') : hex('#433426'));
    if (y === 2) F(X + x + 1, Y + y + 1, SHADE, 0.3);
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
  const shade = [30, 25, 15], F = put.fine;
  // ground beaten bare, strewn with chips
  const BARE = hex('#8f8457'), CHIP = hex('#d2bd8e'), CHIP2 = hex('#b89c6a');
  for (let y = -9; y <= 9; y++) for (let x = -12; x <= 12; x++) {
    const f = Math.hypot(x / 12, y / 9) + (lowNoise(cx + x, cy + y, 3, 61) - 0.5) * 0.35;
    if (f < 1) put(cx + x, cy + y, BARE, Math.min(0.6, (1 - f) * 1.4));
    if (f < 0.9 && hash(cx + x, cy + y, 62) < 0.1) { const h = hash(cx + x, cy + y, 63); F((cx + x) * RES + (h < 0.5 ? 0 : 1), (cy + y) * RES + (h * 4 & 1), h < 0.6 ? CHIP : CHIP2); if (h > 0.8) F((cx + x) * RES + 1, (cy + y) * RES + 1, CHIP); }
  }
  // the hut, up and to the left: strips of bark laid down the slopes, a ridge pole, a dark doorway
  const hx = cx - 11, hy = cy - 8, L = 10, D = 7, mid = 3;
  boxShadow(put, hx + 2, hy + 1, L + 1, D + 2, 0.3);
  const UP = hex('#7d6548'), LO = hex('#5e4a33'), RIDGE = hex('#93795a'), RIDGED = hex('#40311f'), EDGE = hex('#3a2c1c');
  fineFill(put, hx, hy, 0, 0, L, D, (x, y, gx, gy) => {
    const fx = Math.floor(x * RES), fy = Math.floor(y * RES), W = L * RES, H = D * RES;
    if ((fx < 2 || fx >= W - 2) && (fy < 2 || fy >= H - 2)) return null;
    let col = y < mid ? UP : LO;
    if (fy === mid * RES - 2) col = RIDGE; else if (fy === mid * RES - 1) col = shift(RIDGE, 14);
    else if (fy === mid * RES) col = RIDGED; else if (fy === mid * RES + 1) col = shift(RIDGED, 8);
    else {
      const strip = Math.floor((fx + hash(fy >> 2, 0, salt) * 2) / 3);
      col = shift(col, (hash(strip, y < mid ? 1 : 2, salt) - 0.5) * 22 | 0);
      if ((fx + 1) % 3 === 0) col = shift(col, -12); // the gaps between the strips
      if (fy === 0) col = shift(col, 10);
    }
    if (fy >= H - 2 || fx < 2 || fx >= W - 2) col = fy === H - 2 ? shift(EDGE, 10) : EDGE;
    return col;
  });
  for (let fx = 2; fx < (L - 1) * RES; fx++) { F(hx * RES + fx, (hy + D) * RES, hex('#b9a47a')); F(hx * RES + fx, (hy + D) * RES + 1, hex('#a08c64')); }
  for (let fy = 0; fy < 2; fy++) for (let fx = 0; fx < 3; fx++) F((hx + 4) * RES + fx, (hy + D) * RES + fy, fx === 0 ? hex('#5a4028') : hex('#2e2014'));
  // the woodpile: logs stacked along their length, bark lit on top, the ringed ends on the near side
  const px = cx + 1, py = cy - 6;
  boxShadow(put, px + 1, py + 1, 12, 8, 0.28);
  const BARK = hex('#7d5c3a'), BARK2 = hex('#6e5032'), BARKD = hex('#5e432a'), BARKDD = hex('#4a321e');
  for (let row = 0; row < 3; row++) {
    const y = (py + row * 2) * RES, len = (row === 0 ? 9 : 11) * RES, x0 = (px + (row === 0 ? 1 : 0)) * RES;
    for (let fx = 0; fx < len; fx++) {
      const knot = hash(row, fx, salt) < 0.05;
      F(x0 + fx, y, shift(BARK, 10)); F(x0 + fx, y + 1, knot ? BARKDD : fx % 7 === 3 ? BARK2 : BARK);
      F(x0 + fx, y + 2, knot ? BARKDD : BARKD); F(x0 + fx, y + 3, BARKDD);
    }
    for (let k = 0; k < 2; k++) logEnd(put, x0 + len + 1, y + 1 + k * 0, 1, salt + row * 3 + k, false);
  }
  for (let fx = 0; fx < 11 * RES; fx++) F(px * RES + fx, (py + 6) * RES, hex('#3e2a18'), 0.8);
  // a split log lying by the pile, its pale split face up
  for (let fx = 0; fx < 7 * RES; fx++) { F(px * RES + fx, (py + 9) * RES, hex(fx < 2 ? '#d6b67c' : '#c8a66e')); F(px * RES + fx, (py + 9) * RES + 1, hex(fx % 4 === 1 ? '#5e432a' : '#6e4e30')); F(px * RES + fx + 2, (py + 10) * RES, shade, 0.3); }
  // chopping block, its face ringed and hacked, with an axe in it
  const bx = cx - 3, by = cy + 4;
  logEnd(put, bx * RES, by * RES, 2, salt + 9, true);
  F(bx * RES - 1, by * RES, hex('#5a4028')); F(bx * RES, by * RES + 1, hex('#5a4028'));
  for (let k = 0; k < 4; k++) F(bx * RES - 1 - k, by * RES - 1 - k, hex(k === 0 ? '#5a3c22' : '#8a6440')); // the haft
  F(bx * RES - 5, by * RES - 4, hex('#b4babc')); F(bx * RES - 5, by * RES - 3, hex('#9aa0a2')); F(bx * RES - 4, by * RES - 5, hex('#7d8486')); F(bx * RES - 6, by * RES - 3, hex('#7d8486'));
  // sawhorse: two crossed pairs of legs and a bar, a log laid on it
  const sx = cx + 7, sy = cy + 4, LEG = hex('#5b3e24');
  for (let k = -2 * RES; k <= 2 * RES; k++) for (const ox of [0, 6 * RES]) {
    F(sx * RES + ox + k, sy * RES + k, LEG); F(sx * RES + ox + k, sy * RES - k, LEG);
    F(sx * RES + ox + k + 1, sy * RES + k + 1, shade, 0.25);
  }
  for (let fx = -1; fx <= 6 * RES + 1; fx++) { F(sx * RES + fx, sy * RES, hex('#8b6a42')); F(sx * RES + fx, sy * RES + 1, hex('#6b4a2b')); }
  for (let fx = -2; fx <= 6 * RES + 3; fx++) { F(sx * RES + fx, sy * RES - 3, hex('#8a6a46')); F(sx * RES + fx, sy * RES - 2, hex('#6b4e30')); }
  logEnd(put, sx * RES + 6 * RES + 4, sy * RES - 2, 1, salt + 11, false);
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
  if (b.paid) for (let k = 0; k < 3; k++) { // a stack of squared timber, ends showing, or of dressed stone
    const sx = X + W + 2 * RES, sy = Y + (3 + k * 2) * RES;
    for (let fx = 0; fx < 6 * RES; fx++) {
      if (stone) { F(sx + fx, sy, fx % 5 === 4 ? ST[1] : shift(ST[2], 10)); F(sx + fx, sy + 1, fx % 5 === 4 ? ST[1] : ((fx + k) % 3 ? ST[2] : ST[0])); F(sx + fx, sy + 2, ST[1]); }
      else { F(sx + fx, sy, BEAML); F(sx + fx, sy + 1, fx % 5 === 2 ? RAF : BEAM); F(sx + fx, sy + 2, POSTL); }
      F(sx + fx + 1, sy + 3, SHADE, 0.3);
    }
    if (!stone) { F(sx + 6 * RES, sy, hex('#d6b67c')); F(sx + 6 * RES, sy + 1, hex('#c6a36a')); F(sx + 6 * RES, sy + 2, hex('#a8874f')); }
  }
  if (p <= 0) return;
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
  boxShadow(put, x0 + 2, y0 + 2, L, D + 5, 0.32);
  roofFine(put, x0, y0, L, D, P, cx * 3 + cy);
  // stone wall below the eaves with a small planked door, then the dark gap under the floor and the staddles
  stoneWall(put, x0, y0 + D, L, 2, cx + cy);
  doorFine(put, (x0 + 6) * RES, (y0 + D) * RES, 3, 4);
  for (let fx = 0; fx < L * RES; fx++) for (let k = 0; k < RES; k++) F(x0 * RES + fx, (y0 + D + 2) * RES + k, [20, 16, 10], k === 0 ? 0.6 : 0.4);
  for (const x of [1, 6, 11]) staddle(put, (x0 + x) * RES, (y0 + D + 2) * RES);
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
  const x0 = cx - 11, y0 = cy - 9, L = 11, D = 7, F = put.fine;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, false); return; }
  // the yard, trodden bare
  for (let y = -10; y <= 11; y++) for (let x = -13; x <= 13; x++) {
    const f = Math.hypot(x / 13, y / 10.5) + (lowNoise(cx + x, cy + y, 3, 71) - 0.5) * 0.35;
    if (f < 1) put(cx + x, cy + y, hex('#8a7f55'), Math.min(0.55, (1 - f) * 1.3));
  }
  boxShadow(put, x0 + 2, y0 + 1, L + 1, D + 3, 0.3);
  shopRoof(put, x0, y0, L, D, tileRoof(cx * 7 + cy), 9, 72);
  plankWall(put, x0 + 1, y0 + D, L - 2, 2, 73);
  doorFine(put, (x0 + 5) * RES - 1, (y0 + D) * RES, 4, 4, '#2e2014');
  // soaking pits: sunk vats lined with planks, the liquor brown and still, a sheen where the sky is in it, a hide soaking
  const RIML = hex('#8d6a43'), RIMD = hex('#5e4429'), LIP = hex('#33281a'), LIQ = hex('#4e3d22'), LIQ2 = hex('#5a4628'), SHEEN = hex('#7d6a45'), HIDE = hex('#a88a5c');
  const pit = (px, py, w, h, salt) => {
    boxShadow(put, px + 1, py + 1, w + 2, h + 2, 0.28);
    fineFill(put, px, py, 0, 0, w + 2, h + 2, (x, y, gx, gy) => {
      const fx = Math.floor(x * RES), fy = Math.floor(y * RES), FW = (w + 2) * RES, FH = (h + 2) * RES;
      const rim = fx < 2 || fy < 2 || fx >= FW - 2 || fy >= FH - 2;
      if (rim && (fx < 2 || fx >= FW - 2) && (fy < 2 || fy >= FH - 2)) return fx === 1 && fy === 1 ? RIMD : null;
      if (rim) { let c = fy < 2 || fx < 2 ? RIML : RIMD; if (fy === 0 || fx === 0) c = shift(c, 12); return ((fx + fy) % 6 === 0) ? shift(c, -16) : c; } // planks and their joints
      if (fy < 4 || fx < 3) return LIP;
      if (fy === 5 && fx > 4 && fx < FW - 4) return SHEEN;
      if (salt === 73 && fx > 5 && fx < FW - 4 && fy > 6 && fy < FH - 3 && hash(gx >> 1, gy >> 1, salt) < 0.85) return fy === 7 ? shift(HIDE, 14) : HIDE;
      return hash(gx, gy, salt) < 0.12 ? LIQ2 : LIQ;
    });
  };
  pit(cx + 2, cy - 8, 5, 3, 73); pit(cx + 2, cy - 2, 5, 3, 74); pit(cx + 9, cy - 5, 3, 3, 75);
  // a stirring pole laid across the far pit
  for (let k = 0; k < 9 * RES; k++) { F((cx + 1) * RES + k, (cy - 3) * RES + (k >> 3), hex('#8b6a42')); F((cx + 1) * RES + k + 1, (cy - 3) * RES + (k >> 3) + 1, SHADE, 0.3); }
  // drying frames: two posts and a pole, a hide laced into it with cords at its edges, hair side pale, ragged at the rim
  const HAIR = hex('#dcc8a0'), HAIR2 = hex('#cbb085'), RAG = hex('#a88a5c'), LACE = hex('#4a3620');
  const rack = (fx0, fy0, rows, salt) => {
    const w = Math.max(...rows.map(r => r[0] + r[1])) + 1, X = fx0 * RES, Y = fy0 * RES;
    for (let fy = 0; fy < (rows.length + 2) * RES; fy++) for (const px of [X, X + (w + 1) * RES]) { F(px, fy + Y, hex('#6b4a2b')); F(px + 1, fy + Y, hex('#4a321e')); F(px + 2, fy + Y + 1, SHADE, 0.3); }
    for (let fx = 0; fx <= (w + 1) * RES + 1; fx++) { F(X + fx, Y, hex('#8a6a46')); F(X + fx, Y + 1, hex(fx % 6 ? '#6b4a2b' : '#5b3e24')); }
    shadowFine(put, fx0 + 1, fy0 + 1, 0, 0, w + 2, rows.length + 1, (x, y) => { const r = rows[Math.floor(y - 1)]; return r && x - 1 >= r[0] && x - 1 < r[0] + r[1]; }, 0.22);
    fineFill(put, fx0 + 1, fy0 + 1, 0, 0, w, rows.length, (x, y, gx, gy) => {
      const r = rows[Math.floor(y)];
      if (!r || x < r[0] || x >= r[0] + r[1]) return null;
      const edge = x < r[0] + 0.5 || x >= r[0] + r[1] - 0.5 || y >= rows.length - 0.5;
      if (edge) return ((gx + gy) % 3 === 0) ? LACE : RAG;
      let col = x + y * 2 < w ? HAIR : HAIR2;
      if (hash(gx, gy, salt) < 0.12) col = shift(col, -12);
      if (lowNoise(gx, gy, 3, salt) > 0.72) col = mixC(col, RAG, 0.5);
      return col;
    });
  };
  rack(cx - 11, cy + 2, [[1, 5], [0, 7], [0, 7], [1, 6], [0, 6], [2, 3]], 76);
  rack(cx - 1, cy + 3, [[0, 5], [0, 6], [1, 5], [1, 4]], 77);
}

// The weaving shed: a small tiled shed open on the near side, the loom standing in the mouth with its warp and a
// band of woven cloth, fleeces and skeins hung on a line, a heap of washed wool and a few folded lengths of cloth.
function weavingShed(put, cx, cy, b) {
  const x0 = cx - 9, y0 = cy - 9, L = 13, D = 7, F = put.fine;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, false); return; }
  for (let y = -9; y <= 11; y++) for (let x = -12; x <= 13; x++) {
    const f = Math.hypot(x / 12.5, y / 10) + (lowNoise(cx + x, cy + y, 3, 81) - 0.5) * 0.35;
    if (f < 1) put(cx + x, cy + y, hex('#8f8a5a'), Math.min(0.45, (1 - f) * 1.2));
  }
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
  // a line between two posts with fleeces and skeins hung over it
  const hx = cx + 6, hy = cy + 3, X = hx * RES, Y = hy * RES;
  for (let fy = 0; fy < 4 * RES; fy++) for (const x of [0, 7 * RES]) { F(X + x, Y + fy, hex('#6b4a2b')); F(X + x + 1, Y + fy, hex('#4a321e')); F(X + x + 2, Y + fy + 1, SHADE, 0.3); }
  for (let fx = 0; fx <= 7 * RES + 1; fx++) F(X + fx, Y, hex('#7a5a36'));
  const FL = hex('#e9e1c8'), FL2 = hex('#cbbf9e'), FL3 = hex('#f4eedc');
  for (const dx of [1, 5]) for (let fy = 1; fy < 6; fy++) for (let fx = 0; fx < 5; fx++) { // fleeces, curly
    if ((fy === 5 && (fx === 0 || fx === 4))) continue;
    const h = hash(X + dx * RES + fx, Y + fy, 84);
    F(X + dx * RES + fx, Y + fy, fy === 5 || fx === 4 ? FL2 : h < 0.25 ? FL3 : h > 0.8 ? FL2 : FL);
    if (fy === 5) F(X + dx * RES + fx + 1, Y + fy + 1, SHADE, 0.3);
  }
  for (let fy = 1; fy < 6; fy++) for (let fx = 0; fx < 3; fx++) { // a skein of dyed yarn, twisted
    F(X + 3 * RES + 1 + fx, Y + fy, ((fx + fy) % 3 === 0) ? hex('#9a7d50') : hex('#b89a6a'));
    if (fy === 5) F(X + 3 * RES + 2 + fx, Y + fy + 1, SHADE, 0.3);
  }
  // a heap of washed wool, cream and soft, in curls
  const WOOL = ['#b5aa8a', '#cdc2a2', '#e2d9bd', '#f2ecd8'].map(hex);
  heap(put, cx - 7, cy + 7, 3.6, 2.6, 83, (l, d, gx, gy) => {
    const curl = lowNoise(gx, gy, 1.6, 85) > 0.6;
    return WOOL[Math.max(0, Math.min(3, (l > 0.4 ? 3 : l > -0.35 ? 2 : d > 0.8 ? 0 : 1) - (curl ? 1 : 0)))];
  }, 0.4);
  // lengths of finished cloth, folded and stacked by the loom
  const fx0 = (cx - 2) * RES, fy0 = (cy + 8) * RES;
  for (let k = 0; k < 3; k++) for (let fx = 0; fx < 7; fx++) { F(fx0 + fx, fy0 + k * 2 - 4, k === 1 ? hex('#c8b48c') : C1); F(fx0 + fx, fy0 + k * 2 - 3, k === 1 ? hex('#a8946c') : C3); }
  for (let fx = 0; fx < 7; fx++) F(fx0 + fx + 1, fy0 + 2, SHADE, 0.3);
}

// The bloomery by the smithy: a squat shaft furnace of clay on a footing of stones, its throat glowing,
// a bellows at its foot and a heap of dark slag. Before it is raised: its stones laid in a ring, clay heaped by them.
function bloomery(put, cx, cy, b) {
  const F = put.fine;
  if (!b.built) {
    const ST = ['#9c998e', '#827f75', '#b4b0a4'].map(hex);
    for (let a = 0; a < 26; a++) {
      const fx = Math.round((cx + Math.cos(a / 26 * 6.28) * 3.6) * RES), fy = Math.round((cy + 2 + Math.sin(a / 26 * 6.28) * 3) * RES);
      if (hash(fx, fy, 101) < 0.85) { F(fx, fy, ST[2]); F(fx + 1, fy, ST[0]); F(fx, fy + 1, ST[1]); F(fx + 1, fy + 1, ST[1]); F(fx + 2, fy + 2, SHADE, 0.3); }
    }
    if (b.paid) heap(put, cx + 1, cy + 9, 2.4, 1.4, 107, l => hex(l > 0.3 ? '#b88a5c' : l > -0.3 ? '#a87a4e' : '#8a5e3c'));
    if (b.progress > 0) fineFill(put, cx, cy + 2, -3.5, -3, 3.5, 3, (x, y) => { const f = Math.hypot(x / 3.2, y / 2.6); return f < 1 && f > 1 - 0.3 * (1 + b.progress * 3) ? hex(x + y < 0 ? '#a87a54' : '#8a6a44') : null; });
    return;
  }
  // slag heap: glassy black lumps with a grey sheen, out to the side
  heap(put, cx - 3, cy + 9, 3.8, 2.4, 103, (l, d, gx, gy) => hex(l > 0.6 ? '#8a847a' : l > 0.25 ? '#5a554e' : l > -0.2 ? '#3e3a34' : hash(gx, gy, 104) < 0.15 ? '#6a3a22' : '#2a2622'), 1.2);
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
  const AX = cx * RES, AY = (cy + 3) * RES;
  const arch = [[1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 2], [2, 1, 3], [3, 1, 0], [0, 2, 1], [1, 2, 4], [2, 2, 5], [3, 2, 1], [0, 3, 1], [1, 3, 3], [2, 3, 4], [3, 3, 2]];
  for (const [x, y, c] of arch) F(AX + x - 1, AY + y, EMB[c]);
  F(AX, AY + 4, EMB[4], 0.5); F(AX + 1, AY + 4, EMB[3], 0.45); F(AX + 1, AY + 5, EMB[2], 0.3);
  const BX = (cx - 9) * RES, BY = (cy + 2) * RES;
  const BL = ['#a8865a', '#8a6a44', '#6b5034', '#4a321e', '#c4a272'].map(hex);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) {
    if ((y === 0 || y === 4) && (x === 0 || x === 6)) continue;
    let c = y === 0 ? BL[4] : y === 4 ? BL[3] : x === 0 ? BL[0] : (x + y) % 3 === 0 ? BL[2] : BL[1]; // the hide in folds between boards
    if (y === 2) c = BL[2];
    F(BX + x, BY + y, c);
  }
  for (let k = 0; k < 4; k++) F(BX + 7 + k, BY + 2 + (k >> 1), BL[3]); // the nozzle toward the furnace
  for (let x = 0; x < 7; x++) F(BX + x + 1, BY + 5, SHADE, 0.35);
}

// The smithy: a squat stone hut under a tiled roof, the forge chimney with a glow in its throat, the fire's light
// spilling from the door, a charcoal clamp smoking beside it, an anvil on its block and a quench tub.
function smithy(put, cx, cy, b) {
  const x0 = cx - 8, y0 = cy - 9, L = 12, D = 7, F = put.fine;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, true); return; }
  for (let y = -10; y <= 11; y++) for (let x = -12; x <= 14; x++) {
    const f = Math.hypot(x / 13, y / 10.5) + (lowNoise(cx + x, cy + y, 3, 91) - 0.5) * 0.35;
    if (f < 1) put(cx + x, cy + y, hex('#6e6a52'), Math.min(0.5, (1 - f) * 1.3));
    if (f < 0.7 && hash(cx + x, cy + y, 92) < 0.06) F((cx + x) * RES + (hash(x, y, 97) < 0.5 ? 0 : 1), (cy + y) * RES, hex('#4a4640'), 0.6); // cinders
  }
  // charcoal clamp: a low dark mound, turf patches on it, the near side catching a little light, a vent smoking
  const kx = cx + 8, ky = cy - 5;
  const CH = ['#24211d', '#2e2a25', '#3f3a33', '#5a554c'].map(hex), TURF = hex('#5f6a3c'), TURFD = hex('#4a5530');
  heap(put, kx, ky, 4.6, 3.4, 93, (l, d, gx, gy) => {
    if (lowNoise(gx, gy, 4, 94) > 0.66 && d < 0.85) return l > 0 ? TURF : TURFD;
    return d > 0.86 ? CH[0] : CH[l > 0.45 ? 3 : l > -0.2 ? 2 : 1];
  }, 0.7);
  F(kx * RES - 2, ky * RES - 2, hex('#2a201a')); F(kx * RES - 1, ky * RES - 2, hex('#e08a3a'), 0.8); F(kx * RES - 1, ky * RES - 1, hex('#a8481e'), 0.8);
  for (let k = 0; k < 7; k++) F(kx * RES - 1 + Math.round(Math.sin(k * 0.8) * 1.2 + k * 0.3), ky * RES - 3 - k, hex('#c8c4b8'), 0.4 - k * 0.04);
  // the hut
  boxShadow(put, x0 + 2, y0 + 1, L + 1, D + 4, 0.32);
  shopRoof(put, x0, y0, L, D, tileRoof(cx * 7 + cy), 9, 95);
  stoneWall(put, x0, y0 + D, L, 3, 96);
  // the forge door, the fire's light spilling out of it onto the ground
  const DX = (x0 + 4) * RES, DY = (y0 + D) * RES, GL = ['#1e1610', '#3a1c10', '#5a2a14', '#8a3c1c', '#c8702e', '#e08a3a'].map(hex);
  for (let fy = 0; fy < 5; fy++) for (let fx = 0; fx < 4; fx++) F(DX + fx, DY + fy, fy < 2 ? GL[0] : fy === 2 ? GL[fx === 1 || fx === 2 ? 3 : 1] : GL[fx === 1 || fx === 2 ? 4 : 2]);
  for (let fy = 0; fy < 5; fy++) { F(DX - 1, DY + fy, hex('#b2aea2')); F(DX + 4, DY + fy, hex('#6e6b62')); }
  fineFill(put, x0 + 4, y0 + D + 3, -2, -0.5, 4, 2.5, (x, y) => { const f = Math.hypot((x - 1) / 2.8, y / 2); return f < 1 ? [...GL[f < 0.4 ? 5 : 4], (1 - f) * 0.45] : null; });
  // chimney stack at the gable, laid in stones, a glow in its throat and sparks
  const sx = x0 + L - 4, sy = y0 - 1;
  boxShadow(put, sx + 1, sy + 1, 4, 5, 0.35);
  fineFill(put, sx, sy, 0, 0, 4, 5, (x, y, gx, gy) => {
    const fx = Math.floor(x * RES), fy = Math.floor(y * RES);
    if (fx >= 7 || fy >= 9) return hex('#6e6b62');
    if (fy % 3 === 2 || (fx + (fy / 3 | 0) * 2) % 4 === 0) return hex('#7c786d');
    return fy % 3 === 0 ? hex('#c3bfb3') : hash(gx >> 2, fy, 98) < 0.5 ? hex('#b2aea2') : hex('#9e9a8e');
  });
  for (const [x, y, c] of [[2, 2, 0], [3, 2, 1], [4, 2, 1], [5, 2, 0], [2, 3, 1], [3, 3, 5], [4, 3, 4], [5, 3, 1], [2, 4, 1], [3, 4, 4], [4, 4, 3], [5, 4, 2], [2, 5, 0], [3, 5, 2], [4, 5, 2], [5, 5, 0]]) F(sx * RES + x, sy * RES + y, EMB_S[c]);
  F(sx * RES + 3, sy * RES - 3, hex('#f0b860'), 0.8); F(sx * RES + 6, sy * RES - 6, hex('#e08a3a'), 0.6);
  // a puff of grey smoke drifting off
  fineFill(put, sx + 2, sy - 3, -1, -5, 7, 2, (x, y, gx, gy) => {
    const d = Math.min(Math.hypot(x - 1.5, y + 1) / 2.2, Math.hypot(x - 4, y + 3.5) / 2) + (lowNoise(gx, gy, 2, 99) - 0.5) * 0.3;
    return d < 1 ? [...hex(d < 0.45 ? '#dcd8cc' : d < 0.75 ? '#c8c4b8' : '#b8b4a8'), 0.55 - d * 0.35] : null;
  });
  // the anvil on its block: a lit face, a horn to the left, a dark waist; and a quench tub of staves and a hoop
  const AX = (cx - 5) * RES, AY = (cy + 6) * RES;
  logEnd(put, AX + 4, AY + 3, 2, 99, true);
  const ANV = ['#c4c2bc', '#a4a29c', '#7a7872', '#4e4c48', '#3a3834'].map(hex);
  const anvil = ['..1110000...', '.111000000..', '2222233333..', '...3344....', '...3344....'];
  anvil.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    F(AX - 2 + x, AY - 2 + y, ch === '0' || ch === '1' ? ANV[ch === '1' ? 0 : 1] : ch === '2' ? ANV[2] : ch === '3' ? ANV[3] : ANV[4]);
  }));
  for (let x = 0; x < 10; x++) F(AX - 1 + x, AY + 1, SHADE, 0.25);
  const TX = (cx + 1) * RES, TY = (cy + 7) * RES, STV = hex('#6b4a2b'), STVL = hex('#8a6440'), HOOP = hex('#3e3c38'), WAT = hex('#34506a'), SKY = hex('#5a7890');
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
    const d = Math.hypot(x - 2.5, y - 2.5);
    if (d > 3.1) continue;
    F(TX + x, TY + y, d > 2.3 ? (d > 2.75 ? HOOP : (x + y < 5 ? STVL : STV)) : (x + y < 4 ? SKY : WAT));
  }
  for (let k = 0; k < 5; k++) F(TX + 2 + k, TY + 6, SHADE, 0.35);
}
const EMB_S = ['#3a1c10', '#7a3418', '#a8481e', '#c8582a', '#e08a3a', '#f0b860'].map(hex);

// --- Folk: tiny working figures, one sheet of 6x8 cells ---
// Columns are poses (two frames each); rows are clothing: five dyes, then the same for winter,
// then all ten again worn ragged. Figures face right; the tool is on the right.
export const FOLK_CELL = [6, 8];
export const FOLK_POSES = ['walk', 'hoe', 'reap', 'axe', 'pick', 'hammer', 'scrape', 'loom', 'row', 'idle', 'child', 'sheep'];
export const FOLK_COLS = FOLK_POSES.length * 2, FOLK_ROWS = 20;
const FOLK_PX = {
  walk: [['......', '..h...', '..s...', '.ccc..', '.ccc..', '.cdc..', '.l.l..', '.zzz..'],
    ['......', '..h...', '..s...', '.ccc..', '.ccc..', '.cdc..', '..l...', '.zzz..']],
  hoe: [['....m.', '..h.t.', '..s.t.', '.ccct.', '.ccc..', '.cdc..', '.l.l..', '.zzz..'],
    ['......', '......', '..h...', '.ccs..', '.ccct.', '.cdc.t', '.l.l.m', '.zzz..']],
  reap: [['......', '......', '...h..', '..ccs.', '.ccc.m', '.cdc..', '.l.l..', '.zzz..'],
    ['......', '......', '...h..', '..cs..', '.ccc..', '.cdcm.', '.l.lm.', '.zzz..']],
  axe: [['...mm.', '..ht..', '..st..', '.ccc..', '.ccc..', '.cdc..', '.l.l..', '.zzz..'],
    ['......', '..h...', '..s...', '.ccctm', '.ccc.m', '.cdc..', '.l.l..', '.zzz..']],
  pick: [['..mmm.', '..ht..', '..st..', '.ccc..', '.ccc..', '.cdc..', '.l.l..', '.zzz..'],
    ['......', '......', '..h...', '.ccst.', '.ccc.t', '.cdc.m', '.l.lmm', '.zzz..']],
  hammer: [['......', '..h.m.', '..s.t.', '.ccct.', '.ccc..', '.cdc..', '.l.l..', '.zzz..'],
    ['......', '..h...', '..s...', '.ccc..', '.ccctm', '.cdc.m', '.l.l..', '.zzz..']],
  scrape: [['......', '......', '..h...', '.cccs.', '.ccc.x', '.cdcxx', '.l.lxx', '.zzz..'],
    ['......', '......', '...h..', '.ccs..', '.ccc.x', '.cdcxx', '.l.lxx', '.zzz..']],
  loom: [['.....o', '..h..o', '..s.yo', '.cccyo', '.ccc.o', '.cdc.o', '.l.l.o', '.zzz..'],
    ['.....o', '..h..o', '..s..o', '.ccsyo', '.ccc.o', '.cdc.o', '.l.l.o', '.zzz..']],
  row: [['......', '......', '......', '..h...', '..s...', '.ccct.', '.ccc.t', '......'],
    ['......', '......', '......', '..h...', '..s...', 'tccc..', 't.cc..', '......']],
  idle: [['......', '..h...', '..s...', '.ccc..', '.ccc..', '.cdc..', '.l.l..', '.zzz..'],
    ['......', '...h..', '...s..', '.ccc..', '.ccc..', '.cdc..', '.l.l..', '.zzz..']],
  child: [['......', '......', '......', '..h...', '.ccc..', '.cdc..', '.l.l..', '.zzz..'],
    ['......', '......', '......', '..h...', '.ccc..', '.cdc..', '..l...', '.zzz..']],
  sheep: [['......', '......', '......', '......', '.www..', 'kwwww.', '.wwww.', '.l..l.'],
    ['......', '......', '......', '......', '..www.', '.wwww.', 'kwwww.', '.l..l.']],
};
const FOLK_DYES = [['#b09464', '#806a44'], ['#9a4c30', '#6c3020'], ['#5e7896', '#44566e'], ['#7c8a80', '#58645a'], ['#d8cba6', '#a89a78']];
const FOLK_WINTER = [['#7a6446', '#54442e'], ['#6c3a2a', '#4a261c'], ['#46546c', '#323c4e'], ['#58625a', '#3e4640'], ['#a09276', '#766a52']];
export function drawFolkSheet() {
  const [cw, ch] = FOLK_CELL, [c, g] = canvas(FOLK_COLS * cw, FOLK_ROWS * ch), put = painter(g);
  const skin = '#c99a72', hair = '#3a2a1c', leg = '#4e3e2a', legW = '#3a2e22', handle = '#6a4a2a', metal = '#a8a89c';
  for (let row = 0; row < FOLK_ROWS; row++) {
    const v = row % 5, winter = (row % 10) >= 5, ragged = row >= 10;
    const [cl, dk] = (winter ? FOLK_WINTER : FOLK_DYES)[v];
    FOLK_POSES.forEach((pose, p) => FOLK_PX[pose].forEach((px, f) => {
      const ox = (p * 2 + f) * cw, oy = row * ch;
      px.forEach((line, y) => [...line].forEach((k, x) => {
        let col = null;
        if (k === 'h') col = winter ? dk : hair;
        else if (k === 's') col = skin;
        else if (k === 'c') col = ragged && y >= 5 && (x + v) % 2 === 0 ? null : cl; // a torn hem
        else if (k === 'd') col = ragged ? null : dk;
        else if (k === 'l') col = pose === 'sheep' ? '#3a3026' : ragged ? skin : winter ? legW : leg;
        else if (k === 't') col = handle;
        else if (k === 'm') col = metal;
        else if (k === 'x') col = '#c8a878';
        else if (k === 'o') col = '#5a3e24';
        else if (k === 'y') col = '#d8ccb0';
        else if (k === 'w') col = winter ? '#cfc6b2' : '#e2dccb';
        else if (k === 'k') col = '#3a3026';
        else if (k === 'z') col = 'rgba(30,25,15,0.35)';
        if (col) put(ox + x, oy + y, col);
      }));
    }));
  }
  return c;
}
