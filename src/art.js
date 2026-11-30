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
const ROAD = hex('#c9b98a'), ROAD_D = hex('#b8a678'), ROAD_L = hex('#d6c89c'), PEBBLE = hex('#e0d6bb'), PLAZA_D = hex('#c8b98e'), TRACK = hex('#a8915f'), TRACK_EDGE = hex('#7a6a42'), PLAZA = hex('#d3c49a');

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
      const q = i >> 2, res = colorFn(md[i], md[i + 1], md[i + 2], a, q % W, (q / W) | 0);
      if (!res) continue;
      const [col, al] = res;
      d[i] = d[i] + (col[0] - d[i]) * al; d[i + 1] = d[i + 1] + (col[1] - d[i + 1]) * al; d[i + 2] = d[i + 2] + (col[2] - d[i + 2]) * al;
    }
    g.putImageData(img, 0, 0);
  };
  // a road's surface, per fine pixel: grain, darker worn patches and a few pale pebbles
  const dirt = (fx, fy) => {
    const n = hash(fx, fy, 1);
    if (n < 0.012) return PEBBLE;
    if (n < 0.06) return ROAD_D;
    if (lowNoise(fx, fy, 9, 7) < 0.3) return n < 0.5 ? ROAD_D : ROAD;
    return n > 0.93 ? ROAD_L : ROAD;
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
    }, (r, gg, b, a, fx, fy) => gg > 128 ? [dirt(fx, fy), 0.5] : [ROAD, hash(fx, fy, 3) < 0.5 ? 0.26 : 0.16]);
  };
  // Pale roads and paths, with the plaza.
  if (!opts.town) {
    if (opts.paths && opts.paths.length) layer(mg => {
      for (const r of opts.paths) stroke(mg, r.shown || r.pts, r.w + 2, 'rgb(255,0,0)');
      for (const r of opts.paths) stroke(mg, r.shown || r.pts, Math.max(1, r.w - 1), 'rgb(0,255,0)');
    }, (r, gg, b, a, fx, fy) => gg > 128 ? [dirt(fx, fy), 0.55] : [ROAD, hash(fx, fy, 3) < 0.5 ? 0.3 : 0.2]);
    trodden();
    return c;
  }
  layer(mg => {
    for (const r of world.roads) if (r.kind !== 'track') stroke(mg, r.shown || r.pts, r.w + 3, 'rgb(255,0,0)');
    mg.fillStyle = 'rgb(255,0,0)'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r + 3, 0, 7); mg.fill();
    for (const r of world.roads) if (r.kind !== 'track') stroke(mg, r.shown || r.pts, Math.max(1, r.w - 1), 'rgb(0,255,0)');
    mg.fillStyle = 'rgb(0,255,0)'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r, 0, 7); mg.fill();
  }, (r, gg, b, a, fx, fy) => gg > 128 ? [dirt(fx, fy), 0.72] : [ROAD, hash(fx, fy, 3) < 0.5 ? 0.42 : 0.3]);
  // The plaza: paler, trodden hard, with a stone well in the middle.
  layer(mg => { mg.fillStyle = '#fff'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r - 3, 0, 7); mg.fill(); }, (r, gg, b, a, fx, fy) => [hash(fx, fy, 9) < 0.06 ? ROAD_D : hash(fx >> 2, fy >> 2, 4) < 0.15 ? PLAZA_D : PLAZA, 0.6]);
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
    for (const r of world.roads) if (r.kind === 'track') stroke(mg, r.shown || r.pts, r.w + 2, 'rgb(255,0,0)');
    for (const r of world.roads) if (r.kind === 'track') stroke(mg, r.shown || r.pts, r.w - 1, 'rgb(0,255,0)');
  }, (r, gg, b, a, fx, fy) => gg > 128 ? [hash(fx, fy, 6) < 0.07 ? TRACK_EDGE : TRACK, 0.85] : [TRACK_EDGE, hash(fx, fy, 2) < 0.4 ? 0.55 : 0.7]);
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
  const put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  const [base, light, dark, line] = ROOFS[tint].map(hex);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
  const sh = (col, d) => col.map(v => Math.max(0, Math.min(255, v + d)));
  const MOSS = hex('#6a6a3e'), MOSS_L = hex('#80804a');
  // a soft shadow cast down-right: a dense core and a fainter fine-pixel rim
  g.fillStyle = 'rgba(30,25,15,0.13)'; g.fillRect(2.5, 2.5, L, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.16)'; g.fillRect(2, 2, L, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.10)'; g.fillRect(1, D + 2, L + 1, 0.5);
  const mid = Math.floor(D / 2), W = L * 2, H = D * 2, M = mid * 2;
  const hh = (a, b) => hash(a + L * 31, b + D * 17, tint + 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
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
  const S = 16, [c, g] = canvas(S, S), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5), cx = 7, cy = 7, r = 6;
  const body = hex('#8c4a30'), lit = hex('#a85f3c'), hi = hex('#b86c46'), dk = hex('#4e2818'), mid = hex('#7a4028');
  for (let y = 0; y < S * 2; y++) for (let x = 0; x < S * 2; x++) {
    const d = Math.hypot(x / 2 + 0.25 - cx - 2, y / 2 + 0.25 - cy - 2);
    if (d < r) f(x / 2, y / 2, d > r - 0.6 ? 'rgba(25,20,10,0.25)' : 'rgba(25,20,10,0.45)');
  }
  for (let y = 0; y < S * 2; y++) for (let x = 0; x < S * 2; x++) {
    const dx = x / 2 + 0.25 - cx, dy = y / 2 + 0.25 - cy, d = Math.hypot(dx, dy);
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
    f(x / 2, y / 2, col);
  }
  return c;
}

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
const FIELD_PAL = [
  { t: ['#6f5a39', '#675335', '#76603e'], row: '#4e3e28', fleck: '#7f8f4a', hi: '#9aa95c' },    // spring: dark earth, first green
  { t: ['#7c8949', '#748247', '#838e4f'], row: '#5d6a39', fleck: '#8e9a58', hi: '#99a462' },    // summer: green corn
  { t: ['#b39a58', '#a98f50', '#b9a161'], row: '#8d7744', fleck: '#8a7140', hi: '#d2bb74' },    // autumn: ripe, with stooks
  { t: ['#a39474', '#9b8c6c', '#a99a7b'], row: '#887a5a', fleck: '#c3b693', hi: '#857458' },    // winter: stubble, bare earth
];
const STUBBLE = hex('#c8b885'), STUBBLE_D = hex('#a89769'); // reaped strips in autumn
const HEDGE = ['#5c6a3a', '#54623a', '#66733f', '#75823f', '#46542f'].map(hex); // mid, mid, mid, lit, underside
const BUSH = ['#3f4f2c', '#4b5c32', '#6c7c46', '#7c8a4c'].map(hex);            // rim, body, lit, top light
const hash = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function drawFields(world, plots, season, c0, territory) {
  const c = c0 || canvas(SIZE, SIZE)[0];
  const g = c.getContext('2d');
  g.clearRect(0, 0, SIZE, SIZE);
  if (territory) drawTerritory(g, world, territory.x, territory.y, territory.r);
  if (!plots.length) return c;
  const R = RES, W = SIZE * R, F = TILE * R, img = g.getImageData(0, 0, W, W), d = img.data;
  const pal = FIELD_PAL[season], tones = pal.t.map(hex), row = hex(pal.row), fleck = hex(pal.fleck), hi = hex(pal.hi);
  const put = (i, r, gg, b, a = 255) => { d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = a; };
  const shade = (i, f) => { d[i] *= f; d[i + 1] *= f; d[i + 2] *= f; };
  const bushes = [], stooks = new Map();
  const wobT = new Float32Array(W + 240 * R + 2);
  for (const p of plots) {
    const own = new Set(p.tiles), ca = Math.cos(p.ang), sa = Math.sin(p.ang);
    const shift = Math.round((hash(p.id, 7) - 0.5) * 14);       // each plot a shade apart
    const ph = hash(p.id, 3) * 6.28;
    // a gentle wander, tabled per fine pixel: wobT[k] is the margin at world coordinate (k + 0.5) / R
    for (let k = 0; k < wobT.length; k++) { const t = (k + 0.5) / R; wobT[k] = 2.1 + 0.8 * Math.sin(t * 0.21 + ph) + 0.45 * Math.sin(t * 0.53 + ph * 2); }
    const lowLit = ca - sa > 0;   // which side of a ridge faces the upper left
    const reapedP = hash(p.id, 9) * 0.3 + 0.3;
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
          } else if (season === 1) { // corn in rows: lit tops, body, dark gap; a little grain along each row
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
  g.putImageData(img, 0, 0);
  return c;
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
  const [c, g] = canvas(16, 9), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  g.fillStyle = 'rgba(30,25,15,0.18)'; g.fillRect(2, 5, 14, 3.5);
  g.fillStyle = 'rgba(30,25,15,0.18)'; g.fillRect(2.5, 5.5, 13, 2);
  g.fillStyle = '#4a321c'; g.fillRect(0, 2, 2, 5); g.fillRect(13, 2, 2, 5);
  g.fillStyle = '#5e4226'; g.fillRect(0, 2, 0.5, 5); g.fillRect(13, 2, 0.5, 5);
  g.fillStyle = '#6b4a2b'; g.fillRect(0, 2, 15, 1);
  g.fillStyle = '#82603a'; g.fillRect(0, 2, 15, 0.5);
  for (let x = 2; x < 13; x += 2) {
    if (meat) {
      f(x, 3, '#6a2c1c'); f(x + 0.5, 3, '#8a3c28');
      for (let y = 3.5; y < 6; y += 0.5) { f(x, y, y < 4.5 ? '#a85238' : '#9e4a30'); f(x + 0.5, y, y < 5 ? '#8a3c28' : '#7a3422'); }
      f(x, 4, '#c8b08a');                     // a streak of fat
    } else {
      f(x, 3, '#6f7a7c'); f(x + 0.5, 3, '#6f7a7c');                                   // tail tied to the pole
      for (let y = 3.5; y < 7; y += 0.5) { f(x, y, y < 5 ? '#c9d1d0' : '#a9b3b6'); f(x + 0.5, y, y < 5 ? '#a9b3b6' : '#8c979b'); }
      f(x, 6.5, '#5a6466'); f(x + 0.5, 6.5, '#6f7a7c'); f(x, 4.5, '#8c979b');          // head, and a fin line
    }
  }
  return c;
}
// A net spread on the grass to dry.
export function drawNet() {
  const [c, g] = canvas(12, 10), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 24; x++) {
    const X = x / 2, Y = y / 2;
    const inside = Math.abs(X - 5.5) / 6 + Math.abs(Y - 4.5) / 5.5 < 1.05;
    if (!inside) continue;
    const a = (x + y) % 5 === 0, b = (x - y + 60) % 5 === 0;
    if (a && b) f(X, Y, 'rgba(50,36,22,0.95)');                            // knots
    else if (a || b) f(X, Y, (x + y) % 2 ? 'rgba(82,62,38,0.85)' : 'rgba(70,52,32,0.85)');
  }
  for (const [x, y] of [[0, 4], [11, 5], [5, 0]]) { put(x, y, '#c9c0a8'); f(x, y, '#e0d8c2'); f(x + 0.5, y + 0.5, '#a89f88'); } // floats
  return c;
}
// A hide pegged out to dry.
export function drawHide() {
  const [c, g] = canvas(10, 9), put = painter(g), f = (x, y, col) => put(x, y, col, 0.5);
  const rows = ['..xxxxx...', '.xxxxxxx..', 'xxxxxxxxx.', '.xxxxxxxx.', '.xxxxxxxx.', 'xxxxxxxxx.', '.xxxxxxx..', '..xxx.xx..', '..........'];
  const at = (x, y) => y >= 0 && y < 9 && x >= 0 && x < 10 && rows[y][x] === 'x';
  for (let y = 0; y < 18; y++) for (let x = 0; x < 20; x++) {
    const X = x >> 1, Y = y >> 1;
    if (!at(X, Y)) continue;
    let col = hash(x >> 1, y >> 1, 4) < 0.25 ? '#b89566' : '#c8a878';
    if (!at(X + 1, Y) && (x & 1)) col = '#a8885a';            // curled edges in shade
    else if (!at(X, Y + 1) && (y & 1)) col = '#a8885a';
    else if (!at(X - 1, Y) && !(x & 1)) col = '#d6b88a';      // lit edge
    else if (!at(X, Y - 1) && !(y & 1)) col = '#d6b88a';
    else if (Math.abs(x - 9) < 1 && y > 3 && y < 13) col = '#b89566'; // the line of the spine
    f(x / 2, y / 2, col);
  }
  for (const [x, y] of [[1, 2], [8, 2], [0, 5], [8, 5], [2, 7], [7, 7]]) { put(x, y, '#3b2a18'); f(x, y, '#5a4128'); }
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
    for (let y = -S; y <= S; y++) for (let x = -S; x <= S; x++) {
      const dx = x - 1.3, dy = y - 1.1, a = Math.atan2(dy, dx);
      if (Math.hypot(dx, dy) < R(a)) put(cx + x, cy + y, [32, 34, 26], 0.3);
    }
    for (let y = -S; y <= S; y++) for (let x = -S; x <= S; x++) {
      const a = Math.atan2(y, x), dist = Math.hypot(x, y), rr = R(a);
      if (dist >= rr) continue;
      const l = -(x + y) / (rr * 1.4) + (hash(cx + x, cy + y, salt) - 0.5) * 0.25;
      let col = l > 0.45 ? pal[3] : l > 0.05 ? pal[2] : l > -0.45 ? pal[1] : pal[0];
      if (dist > rr - 1 && x + y > -1) col = pal[0].map(q => q - 14);
      if (stain) col = stain(cx + x, cy + y, col);
      put(cx + x, cy + y, col);
    }
    if (r > 3 && hash(salt, 9) < 0.5) { // a crack
      let x = Math.round(-r * 0.3), y = Math.round(-r * 0.5);
      for (let k = 0; k < r; k++) { put(cx + x, cy + y, pal[0]); x += hash(salt, k) < 0.5 ? 1 : 0; y += 1; }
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
        for (let q = 0; q < 10; q++) if (age < 6 || q < 3) put(X + Math.floor(hash(t, q, 13) * 16), Y + Math.floor(hash(t, q, 14) * 16), hex(age < 6 ? '#d2bb8c' : '#a89670'), 0.9);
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
    const buf = new Map();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    draw((x, y, col, al = 1) => {
      x = Math.round(x); y = Math.round(y);
      if (al <= 0) return;
      const k = (y + 4096) * 8192 + (x + 4096), o = buf.get(k);
      if (!o) { buf.set(k, [col[0], col[1], col[2], al]); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); return; }
      const oa = al + o[3] * (1 - al);
      for (let q = 0; q < 3; q++) o[q] = (col[q] * al + o[q] * o[3] * (1 - al)) / (oa || 1);
      o[3] = oa;
    });
    if (!buf.size) return;
    const ca = Math.cos(a), sa = Math.sin(a), R = Math.ceil(Math.max(Math.hypot(x0 - ox, y0 - oy), Math.hypot(x1 - ox, y1 - oy), Math.hypot(x0 - ox, y1 - oy), Math.hypot(x1 - ox, y0 - oy))) + 1;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const sx = Math.round(ox + ca * dx + sa * dy), sy = Math.round(oy - sa * dx + ca * dy);
      const o = buf.get((sy + 4096) * 8192 + (sx + 4096));
      if (o) put(ox + dx, oy + dy, o, o[3]);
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

// A quarry: a pale stepped pit cut into the rock, wider as more is taken, with dressed blocks stacked by it.
function quarry(put, cx, cy, taken, salt) {
  const r = 5 + 11 * Math.sqrt(Math.min(1, taken / 900));
  const steps = r > 9 ? 2 : 1;
  const ph = hash(salt, 21) * 6.28;
  const R = a => r * (1 + 0.14 * Math.sin(2 * a + ph) + 0.08 * Math.sin(5 * a + ph * 2));
  const lvl = (x, y) => { const a = Math.atan2(y, x), f = Math.hypot(x, y) / R(a); return f >= 1 ? -1 : Math.min(steps, Math.floor((1 - f) * (steps + 0.6))); };
  const S = Math.ceil(r * 1.3) + 2;
  const TOP = ['#a7a597', '#bdb9aa', '#cbc7b8', '#d6d2c3'].map(hex), FACE_D = hex('#6f6c62'), FACE_L = hex('#e4e0d2'), RIM = hex('#7d7a6c');
  for (let y = -S; y <= S; y++) for (let x = -S; x <= S; x++) {
    const L = lvl(x, y);
    if (L < 0) { if (lvl(x - 1, y) >= 0 || lvl(x, y - 1) >= 0 || lvl(x + 1, y) >= 0 || lvl(x, y + 1) >= 0) put(cx + x, cy + y, RIM, 0.85); continue; }
    let col = TOP[Math.min(3, L)];
    // the cut face where the next step drops away: shaded on the north-west side of the pit, lit on the south-east
    const deeper = lvl(x + 1, y + 1) > L || lvl(x - 1, y - 1) > L || lvl(x + 1, y) > L || lvl(x, y + 1) > L || lvl(x - 1, y) > L || lvl(x, y - 1) > L;
    const outer = L === 0 && (lvl(x + 1, y + 1) < 0 || lvl(x - 1, y - 1) < 0 || lvl(x, y - 1) < 0 || lvl(x - 1, y) < 0);
    if (deeper) col = (x + y < 0) ? FACE_D : FACE_L;
    else if (outer) col = (x + y < 0) ? FACE_D.map(q => q + 20) : TOP[0];
    else if (hash(cx + x, cy + y, 31) < 0.08) col = col.map(q => q - 16);
    put(cx + x, cy + y, col);
  }
  // dressed blocks stacked beside the pit
  const bx = Math.round(cx + r * 0.9 + 3), by = Math.round(cy + r * 0.3);
  const block = (x, y) => {
    for (let q = 0; q < 5; q++) put(x + q + 1, y + 4, [30, 30, 24], 0.3);
    for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 5; xx++) put(x + xx, y + yy, yy === 3 || xx === 4 ? hex('#8f8a7a') : yy === 0 ? hex('#e2dccb') : hex('#cfc9b7'));
  };
  if (taken > 20) { block(bx, by); block(bx + 5, by + 1); }
  if (taken > 120) block(bx + 2, by - 3);
  if (taken > 400) block(bx - 1, by + 5);
}

// A clay pit: a dug hollow, darker inside, with water standing in the bottom and a heap of spoil.
function clayPit(put, cx, cy, worn, salt) {
  const r = 3.5 + 5 * Math.sqrt(worn);
  const ph = hash(salt, 41) * 6.28;
  const R = a => r * (1 + 0.18 * Math.sin(2 * a + ph) + 0.1 * Math.sin(3 * a + ph * 1.7));
  const S = Math.ceil(r * 1.4) + 2;
  // spoil heap first, up and to the left of the hollow
  const hx = cx - Math.round(r) - 3, hy = cy - 3, hr = 2.5 + worn * 2;
  for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
    const dd = Math.hypot(x / 1.3, y);
    if (Math.hypot((x - 1) / 1.3, y - 1) < hr) put(hx + x, hy + y, [40, 28, 16], 0.3);
    if (dd < hr) put(hx + x, hy + y, hex(x + y < -1 ? '#bf9264' : dd > hr - 1 && x + y > 0 ? '#7a5234' : '#a47650'));
  }
  for (let y = -S; y <= S; y++) for (let x = -S; x <= S; x++) {
    const a = Math.atan2(y, x), f = Math.hypot(x, y) / R(a);
    if (f >= 1.12) continue;
    if (f >= 1) { put(cx + x, cy + y, hex('#a87a4e'), 0.8); continue; }
    let col = f > 0.8 ? (x + y < 0 ? hex('#4c3220') : hex('#8a5e3c')) : hex(f > 0.55 ? '#6a4630' : '#5a3a26');
    // standing water in the lowest part
    if (f < 0.55 && y > -r * 0.2) col = hash(cx + x, cy + y, 43) < 0.12 || (y < 0 && f < 0.3) ? hex('#87a6b6') : hex('#4d6d84');
    put(cx + x, cy + y, col);
  }
}

// A mine: a dark adit in the rock under a timber frame, and a spoil heap below, greenish for copper, rust-red for iron.
function mine(put, cx, cy, worn, salt, iron) {
  const hr = 2.5 + worn * 3;
  const sx = cx + 3, sy = cy + 7;
  for (let y = -7; y <= 7; y++) for (let x = -8; x <= 8; x++) {
    const dd = Math.hypot(x / 1.4, y);
    if (Math.hypot((x - 1) / 1.4, y - 1) < hr) put(sx + x, sy + y, [30, 30, 24], 0.3);
    if (dd >= hr) continue;
    let col = iron ? hex(x + y < -1 ? '#a87a5e' : dd > hr - 1 && x + y > 0 ? '#5e3e2e' : '#86604a')
      : hex(x + y < -1 ? '#a6a397' : dd > hr - 1 && x + y > 0 ? '#5e5d55' : '#87857a');
    if (hash(sx + x, sy + y, salt) < 0.14) col = hex(iron ? '#9a4424' : '#5f9a86');
    put(sx + x, sy + y, col);
  }
  // the adit: a dark mouth, deeper in the middle
  for (let y = -3; y <= 3; y++) for (let x = -4; x <= 4; x++) {
    const f = Math.hypot(x / 4.2, (y + 0.5) / 3.6);
    if (f < 1) put(cx + x, cy + y, hex(f < 0.6 ? '#120e0a' : '#2a221a'));
  }
  // timber frame: two posts and a lintel
  for (let y = -3; y <= 3; y++) { put(cx - 5, cy + y, hex('#5b3e24')); put(cx + 5, cy + y, hex('#5b3e24')); put(cx + 6, cy + y, [30, 24, 16], 0.35); }
  for (let x = -6; x <= 6; x++) { put(cx + x, cy - 4, hex(x < 0 ? '#9a7248' : '#7d5a36')); put(cx + x, cy - 3, hex('#4a321e')); }
}

// A tuft of reeds: a few thin stalks fanning out, dark at the foot, pale at the tips.
function reeds(put, x, y, salt) {
  const n = 2 + Math.floor(hash(salt, 1) * 3);
  for (let k = 0; k < n; k++) {
    const dx = (k - (n - 1) / 2) * 2, h = 3 + Math.floor(hash(salt, k, 2) * 3), lean = Math.sign(dx);
    put(x + Math.round(dx) + 1, y + 1, [30, 30, 18], 0.25);
    for (let i = 0; i < h; i++) {
      const xx = x + Math.round(dx * (0.4 + 0.6 * i / h)) + (i === h - 1 ? lean : 0);
      put(xx, y - i, hex(i === 0 ? '#4e5430' : i === h - 1 ? '#b0a86a' : '#6f7a40'), i === h - 1 ? 0.85 : 1);
    }
  }
}

// A bog pit: a hollow dug in the peat, brown water standing in it, rusty lumps heaped to dry, reeds about the edge.
function bogPit(put, cx, cy, worn, salt) {
  const r = 3.5 + 4.5 * Math.sqrt(worn);
  const ph = hash(salt, 51) * 6.28;
  const R = a => r * (1 + 0.2 * Math.sin(2 * a + ph) + 0.1 * Math.sin(3 * a + ph * 1.3));
  const S = Math.ceil(r * 1.4) + 2;
  for (let y = -S; y <= S; y++) for (let x = -S; x <= S; x++) {
    const a = Math.atan2(y, x), f = Math.hypot(x, y) / R(a);
    if (f >= 1.15) continue;
    if (f >= 1) { put(cx + x, cy + y, hex('#5a4630'), 0.7); continue; }
    // cut peat sides: dark on the far side, a lighter cut face toward the light
    let col = f > 0.75 ? (x + y < 0 ? hex('#2a2018') : hex('#6a5034')) : hex(f > 0.5 ? '#3e3022' : '#33291e');
    if (f < 0.62 && y > -r * 0.25) col = hash(cx + x, cy + y, 53) < 0.1 || (y < 1 && f < 0.3) ? hex('#7c6a4a') : hex('#4e3e26');
    put(cx + x, cy + y, col);
  }
  // the heap of bog ore: a low mound of knobbly rust-brown lumps, lit on top, growing as more is dug
  const hx = cx + Math.round(r) + 3, hy = cy + 3, hr = 2.2 + worn * 2.2;
  for (let y = -5; y <= 5; y++) for (let x = -6; x <= 6; x++) {
    const d = Math.hypot(x / 1.35, y);
    if (Math.hypot((x - 1) / 1.35, y - 1) < hr) put(hx + x, hy + y, [34, 24, 14], 0.3);
    if (d >= hr) continue;
    const l = -(x / 1.35 + y) / hr + (hash(hx + x, hy + y, salt + 61) - 0.5) * 0.9;
    put(hx + x, hy + y, hex(l > 0.6 ? '#c27a44' : l > 0.1 ? '#a0592c' : l > -0.4 ? '#7e4422' : '#5a3018'));
  }
  // a few reeds left standing at the rim
  reeds(put, cx - Math.round(r) - 2, cy + 2, salt + 1);
  reeds(put, cx + 2, cy - Math.round(r) - 1, salt + 2);
}

// A cut stump: pale wood in a ring of bark, greying as the years pass.
function stump(put, x, y, age, salt) {
  const top = hex(age < 6 ? '#d4b47c' : age < 11 ? '#b39a6c' : '#8d7d5e'), bark = hex('#5c4028');
  put(x + 1, y + 2, [25, 30, 15], 0.4); put(x + 2, y + 1, [25, 30, 15], 0.4); put(x + 2, y + 2, [25, 30, 15], 0.4);
  put(x - 1, y, bark); put(x + 1, y, bark); put(x, y - 1, bark); put(x, y + 1, bark);
  put(x, y, top);
  if (hash(salt, 2) < 0.5) { put(x - 1, y - 1, bark, 0.6); put(x + 1, y + 1, bark); }
}

// A young tree: a small round bush of light green.
function sapling(put, x, y, r, salt) {
  const S = Math.ceil(r) + 1;
  for (let yy = -S; yy <= S + 1; yy++) for (let xx = -S; xx <= S + 1; xx++) if (Math.hypot(xx - 1, yy - 1) < r) put(x + xx, y + yy, [20, 30, 15], 0.35);
  for (let yy = -S; yy <= S; yy++) for (let xx = -S; xx <= S; xx++) {
    const dd = Math.hypot(xx, yy);
    if (dd >= r) continue;
    const l = -(xx + yy) / r + (hash(x + xx, y + yy, salt) - 0.5) * 0.4;
    put(x + xx, y + yy, hex(dd > r - 0.9 ? '#46613a' : l > 0.5 ? '#a3bb66' : l > -0.2 ? '#86a352' : '#6a8743'));
  }
}

// A woodcutters' camp: a low bark-roofed hut, a stack of cut logs showing their ends, a chopping block and a sawhorse.
function camp(put, cx, cy, salt) {
  const shade = [30, 25, 15];
  // ground beaten bare, strewn with chips
  for (let y = -9; y <= 9; y++) for (let x = -12; x <= 12; x++) {
    const f = Math.hypot(x / 12, y / 9) + (lowNoise(cx + x, cy + y, 3, 61) - 0.5) * 0.35;
    if (f < 1) put(cx + x, cy + y, hex('#8f8457'), Math.min(0.6, (1 - f) * 1.4));
    if (f < 0.9 && hash(cx + x, cy + y, 62) < 0.06) put(cx + x, cy + y, hex('#d2bd8e'));
  }
  // the hut, up and to the left
  const hx = cx - 11, hy = cy - 8, L = 10, D = 7, mid = 3;
  for (let y = 0; y < D + 2; y++) for (let x = 0; x < L + 1; x++) put(hx + x + 2, hy + y + 1, shade, 0.3);
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
    if ((x === 0 || x === L - 1) && (y === 0 || y === D - 1)) continue;
    let col = hex(y < mid ? '#7d6548' : '#5e4a33');
    if (y === mid - 1) col = hex('#93795a');
    if (y === mid) col = hex('#40311f');
    if (y === D - 1 || x === 0 || x === L - 1) col = hex('#3a2c1c');
    else if ((x * 5 + y * 3) % 7 === 0) col = col.map(q => q + 12);
    put(hx + x, hy + y, col);
  }
  for (let x = 1; x < L - 1; x++) { put(hx + x, hy + D, hex('#b9a47a')); }
  put(hx + 4, hy + D, hex('#3e2a18'));
  // the woodpile: logs stacked along their length, the cut ends showing pale on the near side
  const px = cx + 1, py = cy - 6;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) put(px + x + 1, py + y + 1, shade, 0.28);
  for (let row = 0; row < 3; row++) {
    const y = py + row * 2, len = row === 0 ? 9 : 11, x0 = px + (row === 0 ? 1 : 0);
    for (let x = 0; x < len; x++) {
      put(x0 + x, y, hex(x % 5 === 2 ? '#6e5032' : '#7d5c3a'));            // bark, lit on top
      put(x0 + x, y + 1, hex(hash(salt, row, x) < 0.3 ? '#4a321e' : '#5e432a'));
    }
    // the ends of the logs at the right of the stack
    put(x0 + len, y, hex(hash(salt, row) < 0.5 ? '#d6b67c' : '#c6a36a')); put(x0 + len, y + 1, hex('#a8874f'));
    put(x0 + len + 1, y + 1, shade, 0.4);
  }
  for (let x = 0; x < 11; x++) put(px + x, py + 6, hex('#3e2a18'), 0.8);
  // a split log lying by the pile
  for (let x = 0; x < 7; x++) { put(px + x, py + 9, hex(x === 0 ? '#c8a66e' : '#6e4e30')); put(px + x + 1, py + 10, shade, 0.3); }
  // chopping block with an axe in it
  const bx = cx - 3, by = cy + 4;
  for (const [x, y] of [[1, 2], [2, 1], [2, 2]]) put(bx + x, by + y, shade, 0.4);
  put(bx - 1, by, hex('#5c4028')); put(bx + 1, by, hex('#5c4028')); put(bx, by - 1, hex('#5c4028')); put(bx, by + 1, hex('#5c4028'));
  put(bx, by, hex('#c9a978')); put(bx - 1, by - 1, hex('#7a5634')); put(bx - 2, by - 2, hex('#7a5634')); put(bx - 2, by - 1, hex('#9aa0a2'));
  // sawhorse: two crossed legs and a bar
  const sx = cx + 7, sy = cy + 4;
  for (let k = -2; k <= 2; k++) { put(sx + k, sy + k, hex('#5b3e24')); put(sx + k, sy - k, hex('#5b3e24')); put(sx + 6 + k, sy + k, hex('#5b3e24'), 0.9); put(sx + 6 + k, sy - k, hex('#5b3e24'), 0.9); }
  for (let x = 0; x <= 6; x++) put(sx + x, sy, hex('#8b6a42'));
}

// The granary: stone walls under a straw roof, standing clear of the ground on staddle stones.
function granary(put, cx, cy, b) {
  const P = tileRoof(cx * 7 + cy);
  const L = 13, D = 9, x0 = cx - 6, y0 = cy - 6, shade = [30, 25, 15];
  if (!b.built) {
    // stones laid out where it will stand, and the staddles set
    for (let x = 0; x < L; x++) for (const y of [0, D + 1]) if (hash(x, y, cx) < 0.85) put(x0 + x, y0 + y, hex(hash(x, y, cy) < 0.5 ? '#9c998e' : '#827f75'));
    for (let y = 0; y <= D + 1; y++) for (const x of [0, L - 1]) if (hash(x, y, cy) < 0.85) put(x0 + x, y0 + y, hex(hash(x, y, cx) < 0.5 ? '#9c998e' : '#827f75'));
    if (b.paid) for (const [x, y] of [[2, 2], [L - 3, 2], [2, D - 1], [L - 3, D - 1], [6, 5]]) { put(x0 + x, y0 + y, hex('#a9a69b')); put(x0 + x + 1, y0 + y + 1, shade, 0.4); }
    if (b.progress > 0) for (let x = 0; x < L; x += 3) put(x0 + x, y0 + D + 3, hex('#c7a65c'));
    return;
  }
  for (let y = 0; y < D + 5; y++) for (let x = 0; x < L; x++) put(x0 + x + 2, y0 + y + 2, shade, 0.32);
  const mid = 4;
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
    let col = hex(y < mid ? P[0] : P[3]);
    if (y === mid - 1) col = hex(P[1]);
    if (y === mid) col = hex(P[2]);
    if (y === 0) col = hex(P[0]);
    if (y === D - 1) col = hex(P[4]);
    if (x === 0 || x === L - 1) col = col.map(q => q - 26);
    else if ((x * 3 + y * 5) % 4 === 0 && y !== mid && y !== mid - 1) col = col.map(q => q + (y < mid ? 10 : -10));
    put(x0 + x, y0 + y, col);
  }
  // stone wall below the eaves, then a dark gap and the staddle stones it stands on
  for (let x = 0; x < L; x++) { put(x0 + x, y0 + D, hex((x + 1) % 4 === 0 ? '#6e6b62' : '#a7a397')); put(x0 + x, y0 + D + 1, hex(x % 4 === 2 ? '#6e6b62' : '#8f8b80')); }
  put(x0 + 6, y0 + D, hex('#4a3420')); put(x0 + 6, y0 + D + 1, hex('#3a2818'));
  for (let x = 0; x < L; x++) put(x0 + x, y0 + D + 2, [20, 16, 10], 0.55);
  for (const x of [1, 6, 11]) { put(x0 + x, y0 + D + 2, hex('#9c998e')); put(x0 + x + 1, y0 + D + 2, hex('#7e7b72')); put(x0 + x, y0 + D + 3, hex('#7e7b72')); }
}

// The longhouse: a long, low hall under a straw roof with rounded ends.
function longhouse(put, cx, cy, b) {
  const P = tileRoof(cx * 7 + cy);
  const L = 38, D = 11, x0 = cx - 19, y0 = cy - 7, shade = [30, 25, 15];
  const inside = (x, y) => { const ex = Math.max(0, Math.abs(x + 0.5 - L / 2) - (L / 2 - 4)); return Math.hypot(ex / 4, (y + 0.5 - D / 2) / (D / 2)) < 1; };
  if (!b.built) {
    // the timber frame: posts down both sides, tie beams across, a ridge pole once raising has begun
    for (let x = 1; x < L - 1; x += 4) { for (const y of [1, D - 1]) { put(x0 + x, y0 + y, hex('#4a321e')); put(x0 + x + 1, y0 + y + 1, shade, 0.4); } }
    if (b.paid) for (let x = 1; x < L - 1; x += 4) for (let y = 2; y < D - 1; y++) put(x0 + x, y0 + y, hex(y === Math.floor(D / 2) ? '#5b3e24' : '#8b6a42'));
    if (b.progress > 0 || b.paid) for (let x = 1; x < L - 1; x++) put(x0 + x, y0 + Math.floor(D / 2), hex('#6b4a2b'));
    for (let x = 0; x < L; x++) for (const y of [0, D]) if (hash(x, y, cx) < 0.25) put(x0 + x, y0 + y, hex('#8f8457'));
    return;
  }
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) if (inside(x, y)) put(x0 + x + 2, y0 + y + 3, shade, 0.32);
  const mid = Math.floor(D / 2);
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    let col = hex(y < mid ? P[0] : P[3]);
    if (y === mid - 1) col = hex(P[1]);
    if (y === mid) col = hex(P[2]);
    if (edge) col = hex(y < mid ? P[3] : P[4]);
    else if ((x * 3 + y * 7) % 5 === 0 && y !== mid && y !== mid - 1) col = col.map(q => q + (y < mid ? 11 : -11));
    put(x0 + x, y0 + y, col);
  }
  // wall below the eaves, with a door and two smoke holes on the ridge
  for (let x = 4; x < L - 4; x++) { put(x0 + x, y0 + D, hex('#cdb98e')); put(x0 + x, y0 + D + 1, hex('#a8936a')); }
  put(x0 + 18, y0 + D, hex('#4a321e')); put(x0 + 19, y0 + D, hex('#4a321e')); put(x0 + 18, y0 + D + 1, hex('#3a2818')); put(x0 + 19, y0 + D + 1, hex('#3a2818'));
  for (const x of [11, 27]) { put(x0 + x, y0 + mid - 1, hex('#3a2a18')); put(x0 + x + 1, y0 + mid - 1, hex('#3a2a18')); }
}

// --- Workshops: the tannery, the weaving shed and the smithy ---

// A pitched roof seen from above-front, as on the houses: lit upper slope, a ridge, a shaded lower slope and an eave.
// pal: [upper, ridge light, ridge shadow, lower, eave]; course: how strongly the straw or slates show.
function shopRoof(put, x0, y0, L, D, pal, course, salt) {
  const mid = Math.floor(D / 2);
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
    if ((x === 0 || x === L - 1) && (y === 0 || y === D - 1)) continue;
    let col = hex(y < mid ? pal[0] : pal[3]);
    if (y === mid - 1) col = hex(pal[1]);
    if (y === mid) col = hex(pal[2]);
    if (y === D - 1) col = hex(pal[4]);
    if (x === 0 || x === L - 1) col = col.map(q => q - 24);
    else if (y !== mid && y !== mid - 1 && y !== D - 1 && hash(x0 + x, y0 + y, salt) < 0.3) col = col.map(q => q + (y < mid ? course : -course));
    put(x0 + x, y0 + y, col);
  }
}
const SHADE = [30, 25, 15];
// A roof in the cottages' red tile, one of their three tints, as a shopRoof palette.
function tileRoof(salt) {
  const [base, light, dark, line] = ROOFS[Math.floor(hash(salt, 5, 9) * 3) % 3].map(hex);
  const mix = (a, b, t) => '#' + a.map((v, i) => Math.round(v * (1 - t) + b[i] * t).toString(16).padStart(2, '0')).join('');
  return [mix(light, base, 0.5), mix(light, light, 0), mix(line, dark, 0.34), mix(dark, dark, 0), mix(line, line, 0)];
}
// Where a workshop will stand: posts or laid stones round the plot, and timber or stone set by once paid for.
function shopFrame(put, x0, y0, L, D, b, stone) {
  for (let x = 0; x < L; x++) for (const y of [0, D + 1]) {
    if (stone ? hash(x, y, x0) < 0.8 : x % 4 === 0) put(x0 + x, y0 + y, hex(stone ? (hash(x, y, y0) < 0.5 ? '#9c998e' : '#827f75') : '#4a321e'));
  }
  for (let y = 0; y <= D + 1; y++) for (const x of [0, L - 1]) {
    if (stone ? hash(x, y, y0) < 0.8 : y % 4 === 0) put(x0 + x, y0 + y, hex(stone ? (hash(x, y, x0) < 0.5 ? '#9c998e' : '#827f75') : '#4a321e'));
  }
  if (b.paid) for (let k = 0; k < 3; k++) { // a stack of timber or stone by the plot
    for (let x = 0; x < 6; x++) put(x0 + L + 2 + x, y0 + 3 + k * 2, hex(stone ? (x % 3 === 2 ? '#7e7b72' : '#b4b0a4') : (x === 5 ? '#c6a36a' : '#7d5c3a')));
    for (let x = 0; x < 6; x++) put(x0 + L + 3 + x, y0 + 4 + k * 2, SHADE, 0.3);
  }
  if (b.progress > 0) for (let x = 2; x < L - 1; x += 3) for (let y = 2; y < D; y += 3) put(x0 + x, y0 + y, hex(stone ? '#a7a397' : '#8b6a42'));
}

// The tannery: a low timber shed, soaking pits dark with bark liquor, and hides stretched on frames to dry.
function tannery(put, cx, cy, b) {
  const x0 = cx - 11, y0 = cy - 9, L = 11, D = 7;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, false); return; }
  // the yard, trodden bare
  for (let y = -10; y <= 11; y++) for (let x = -13; x <= 13; x++) {
    const f = Math.hypot(x / 13, y / 10.5) + (lowNoise(cx + x, cy + y, 3, 71) - 0.5) * 0.35;
    if (f < 1) put(cx + x, cy + y, hex('#8a7f55'), Math.min(0.55, (1 - f) * 1.3));
  }
  for (let y = 0; y < D + 3; y++) for (let x = 0; x < L + 1; x++) put(x0 + x + 2, y0 + y + 1, SHADE, 0.3);
  shopRoof(put, x0, y0, L, D, tileRoof(cx * 7 + cy), 9, 72);
  for (let x = 1; x < L - 1; x++) { put(x0 + x, y0 + D, hex(x % 3 === 0 ? '#8a6a44' : '#a8865a')); put(x0 + x, y0 + D + 1, hex('#6b5034')); }
  put(x0 + 5, y0 + D, hex('#3a2818')); put(x0 + 5, y0 + D + 1, hex('#2e2014'));
  // soaking pits: sunk vats lined with planks, the liquor brown and still, a sheen where the sky is in it
  const pit = (px, py, w, h, salt) => {
    for (let x = 0; x < w + 2; x++) put(px + x + 1, py + h + 2, SHADE, 0.28);
    for (let y = 0; y < h + 2; y++) for (let x = 0; x < w + 2; x++) {
      const rim = x === 0 || y === 0 || x === w + 1 || y === h + 1;
      if (rim && (x === 0 || x === w + 1) && (y === 0 || y === h + 1)) continue;
      let col;
      if (rim) col = hex(y === 0 || x === 0 ? '#8d6a43' : '#5e4429');
      else if (y === 1 || x === 1) col = hex('#33281a');               // the lip's shadow on the liquor
      else col = hex(hash(px + x, py + y, salt) < 0.15 ? '#6a5530' : '#4e3d22');
      if (!rim && y === 2 && x > 2 && x < w - 0) col = hex('#7d6a45');  // sheen
      put(px + x, py + y, col);
    }
  };
  pit(cx + 2, cy - 8, 5, 3, 73); pit(cx + 2, cy - 2, 5, 3, 74); pit(cx + 9, cy - 5, 3, 3, 75);
  // drying racks: two thin posts and a pole, a hide hung from it with cords, its edges ragged and its hair side pale
  const rack = (fx, fy, rows, salt) => {
    const w = Math.max(...rows.map(r => r[0] + r[1])) + 1;
    for (let y = 0; y < rows.length + 2; y++) { put(fx, fy + y, hex('#4a321e')); put(fx + w + 1, fy + y, hex('#4a321e')); put(fx + w + 2, fy + y + 1, SHADE, 0.3); }
    for (let x = 0; x <= w + 1; x++) put(fx + x, fy, hex(x % 3 ? '#7a5a36' : '#6b4a2b'));
    rows.forEach(([a, n], y) => {
      for (let x = a; x < a + n; x++) {
        const edge = x === a || x === a + n - 1 || y === rows.length - 1;
        let col = hex(edge ? '#a88a5c' : (x + y * 2 < w ? '#dcc8a0' : '#cbb085'));
        if (!edge && hash(fx + x, fy + y, salt) < 0.1) col = col.map(q => q - 12);
        put(fx + 1 + x, fy + 1 + y, col);
        put(fx + 2 + x, fy + 2 + y, SHADE, 0.22);
      }
    });
    put(fx + 1 + rows[0][0], fy, hex('#3a2818')); put(fx + rows[0][0] + rows[0][1], fy, hex('#3a2818')); // cords
  };
  rack(cx - 11, cy + 2, [[1, 5], [0, 7], [0, 7], [1, 6], [0, 6], [2, 3]], 76);
  rack(cx - 1, cy + 3, [[0, 5], [0, 6], [1, 5], [1, 4]], 77);
}

// The weaving shed: a small thatched shed open on the near side, the loom standing in the mouth,
// fleeces and skeins hung on a line, and a heap of washed wool.
function weavingShed(put, cx, cy, b) {
  const x0 = cx - 9, y0 = cy - 9, L = 13, D = 7;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, false); return; }
  for (let y = -9; y <= 11; y++) for (let x = -12; x <= 13; x++) {
    const f = Math.hypot(x / 12.5, y / 10) + (lowNoise(cx + x, cy + y, 3, 81) - 0.5) * 0.35;
    if (f < 1) put(cx + x, cy + y, hex('#8f8a5a'), Math.min(0.45, (1 - f) * 1.2));
  }
  for (let y = 0; y < D + 4; y++) for (let x = 0; x < L + 1; x++) put(x0 + x + 2, y0 + y + 1, SHADE, 0.3);
  shopRoof(put, x0, y0, L, D, tileRoof(cx * 7 + cy), 9, 82);
  // the open side: shade under the eaves, posts at the corners, and the loom inside
  for (let x = 1; x < L - 1; x++) for (let y = 0; y < 3; y++) put(x0 + x, y0 + D + y, hex(y === 0 ? '#3a2c1c' : '#4e3d27'));
  for (let y = 0; y < 3; y++) { put(x0 + 1, y0 + D + y, hex('#6b4a2b')); put(x0 + L - 2, y0 + D + y, hex('#6b4a2b')); }
  const lx = x0 + 3, ly = y0 + D;                   // loom: two uprights, a beam, the warp and a band of cloth
  for (let y = 0; y < 4; y++) { put(lx, ly + y, hex('#8b6a42')); put(lx + 7, ly + y, hex('#8b6a42')); }
  for (let x = 0; x <= 7; x++) put(lx + x, ly, hex('#a07a4c'));
  for (let x = 1; x < 7; x++) { put(lx + x, ly + 1, hex(x % 2 ? '#e6dcc0' : '#6a5238')); put(lx + x, ly + 2, hex(x % 2 ? '#a0704c' : '#946446')); put(lx + x, ly + 3, hex('#7e5438')); }
  for (let x = 0; x < 9; x++) put(lx + x, ly + 4, SHADE, 0.35);
  // a line between two posts with fleeces and skeins hung over it
  const hx = cx + 6, hy = cy + 3;
  for (let y = 0; y < 4; y++) { put(hx, hy + y, hex('#4a321e')); put(hx + 7, hy + y, hex('#4a321e')); }
  for (let x = 0; x <= 7; x++) put(hx + x, hy, hex('#6b4a2b'));
  for (const [dx, c1, c2] of [[1, '#e9e1c8', '#cbbf9e'], [3, '#b89a6a', '#9a7d50'], [5, '#e9e1c8', '#cbbf9e']]) {
    put(hx + dx, hy + 1, hex(c1)); put(hx + dx + 1, hy + 1, hex(c1)); put(hx + dx, hy + 2, hex(c2)); put(hx + dx + 1, hy + 2, hex(c2));
    put(hx + dx + 1, hy + 3, SHADE, 0.3);
  }
  // a heap of washed wool, cream and soft
  const wx = cx - 7, wy = cy + 7;
  for (let y = -3; y <= 3; y++) for (let x = -4; x <= 4; x++) {
    const d = Math.hypot(x / 3.6, y / 2.6);
    if (Math.hypot((x - 1) / 3.6, (y - 1) / 2.6) < 1) put(wx + x, wy + y, SHADE, 0.3);
    if (d >= 1) continue;
    const l = -(x / 3.6 + y / 2.6) + (hash(wx + x, wy + y, 83) - 0.5) * 0.5;
    put(wx + x, wy + y, hex(d > 0.8 && x + y > 0 ? '#b5aa8a' : l > 0.4 ? '#f2ecd8' : l > -0.4 ? '#e2d9bd' : '#cdc2a2'));
  }
}

// The bloomery by the smithy: a squat shaft furnace of clay on a footing of stones, its throat glowing,
// a bellows at its foot and a heap of dark slag. Before it is raised: its stones laid in a ring, clay heaped by them.
function bloomery(put, cx, cy, b) {
  if (!b.built) {
    for (let a = 0; a < 16; a++) { const x = Math.round(cx + Math.cos(a / 16 * 6.28) * 3.6), y = Math.round(cy + 2 + Math.sin(a / 16 * 6.28) * 3); if (hash(x, y, 101) < 0.8) put(x, y, hex(hash(x, y, 102) < 0.5 ? '#9c998e' : '#827f75')); }
    if (b.paid) for (let x = 0; x < 4; x++) { put(cx - 1 + x, cy + 8, hex('#a87a4e')); put(cx + x, cy + 9, hex('#8a5e3c')); put(cx + x, cy + 10, SHADE, 0.3); }
    if (b.progress > 0) for (let x = -2; x <= 2; x++) put(cx + x, cy + 2, hex('#9a6a44'));
    return;
  }
  // slag heap: glassy black lumps with a grey sheen, out to the side
  const gx = cx - 3, gy = cy + 9;
  for (let y = -3; y <= 3; y++) for (let x = -4; x <= 4; x++) {
    const d = Math.hypot(x / 3.8, y / 2.4);
    if (Math.hypot((x - 1) / 3.8, (y - 1) / 2.4) < 1) put(gx + x, gy + y, SHADE, 0.3);
    if (d >= 1) continue;
    const l = -(x / 3.8 + y / 2.4) + (hash(gx + x, gy + y, 103) - 0.5) * 0.6;
    put(gx + x, gy + y, hex(l > 0.6 ? '#7a746a' : l > 0 ? '#4a4540' : hash(gx + x, gy + y, 104) < 0.15 ? '#6a3a22' : '#2e2a26'));
  }
  // the furnace: a round shaft, wider at the foot, the lit side to the upper left
  for (let y = 0; y < 12; y++) for (let x = -6; x <= 6; x++) put(cx + x + 2, cy - 5 + y + 2, SHADE, Math.abs(x) < 5 - y * 0.15 ? 0.3 : 0);
  for (let y = 0; y < 10; y++) {
    const half = y < 8 ? 2.4 + Math.sqrt(y) * 1.05 : 5.4, yy = cy - 5 + y;
    for (let x = -Math.ceil(half); x <= Math.ceil(half); x++) {
      if (Math.abs(x) > half + 0.3) continue;
      const l = -x / half - (y < 2 ? 0.25 : 0);
      let col = hex(l > 0.5 ? '#a88a64' : l > -0.05 ? '#937452' : l > -0.6 ? '#7a5d42' : '#5a4330');
      if (y >= 8) col = hex(hash(cx + x, yy, 105) < 0.5 ? '#8f8b80' : '#6e6b62'); // footing stones
      else if (y % 3 === 2) col = col.map(q => q - 14); // the courses of daubed clay
      else if (hash(cx + x, yy, 106) < 0.08) col = col.map(q => q + (l > 0 ? 10 : -10));
      if (y < 8 && Math.abs(x) > half - 0.7) col = col.map(q => q - 16);
      put(cx + x, yy, col);
    }
  }
  // the throat at the top, dark with a red glow, and a wisp of heat-haze smoke
  for (let x = -3; x <= 3; x++) put(cx + x, cy - 6, hex(Math.abs(x) === 3 ? '#6a4c32' : Math.abs(x) === 2 ? '#8a6a48' : '#2a1a12'));
  put(cx - 1, cy - 5, hex('#3a1c10')); put(cx, cy - 5, hex('#c8582a')); put(cx + 1, cy - 5, hex('#7a3418')); put(cx, cy - 6, hex('#e08a3a'));
  for (let y = -6; y <= 0; y++) for (let x = -2; x <= 3; x++) {
    const d = Math.hypot(x - 0.5 - (y + 6) * 0.25, y + 3) / 2.6;
    if (d < 1) put(cx + x, cy - 9 + y, hex('#cfcabe'), 0.4 - d * 0.3);
  }
  // the tapping arch at the foot, glowing, and the bellows of hide beside it
  put(cx, cy + 3, hex('#3a1c10')); put(cx + 1, cy + 3, hex('#3a1c10')); put(cx, cy + 4, hex('#d0702e')); put(cx + 1, cy + 4, hex('#a8481e'));
  put(cx, cy + 5, hex('#e08a3a'), 0.5);
  const bx = cx - 9, by = cy + 2;
  for (const [x, y, c] of [[0, 0, '#8a6a44'], [1, 0, '#a8865a'], [2, 0, '#8a6a44'], [0, 1, '#6b5034'], [1, 1, '#8a6a44'], [2, 1, '#6b5034'], [3, 0, '#4a321e'], [4, 1, '#4a321e']]) put(bx + x, by + y, hex(c));
  put(bx + 1, by + 2, SHADE, 0.35); put(bx + 2, by + 2, SHADE, 0.35);
}

// The smithy: a squat stone hut under a dark turf roof, the forge chimney with a glow in its throat,
// a charcoal clamp smoking beside it and a stone for an anvil.
function smithy(put, cx, cy, b) {
  const x0 = cx - 8, y0 = cy - 9, L = 12, D = 7;
  if (!b.built) { shopFrame(put, x0, y0, L, D, b, true); return; }
  for (let y = -10; y <= 11; y++) for (let x = -12; x <= 14; x++) {
    const f = Math.hypot(x / 13, y / 10.5) + (lowNoise(cx + x, cy + y, 3, 91) - 0.5) * 0.35;
    if (f < 1) put(cx + x, cy + y, hex('#6e6a52'), Math.min(0.5, (1 - f) * 1.3));
    if (f < 0.7 && hash(cx + x, cy + y, 92) < 0.03) put(cx + x, cy + y, hex('#4a4640'), 0.45); // cinders
  }
  // charcoal clamp: a low dark mound, turf patches on it, the near side catching a little light
  const kx = cx + 8, ky = cy - 5;
  for (let y = -4; y <= 4; y++) for (let x = -5; x <= 5; x++) {
    const d = Math.hypot(x / 4.6, y / 3.4);
    if (Math.hypot((x - 1.2) / 4.6, (y - 1.2) / 3.4) < 1) put(kx + x, ky + y, SHADE, 0.32);
    if (d >= 1) continue;
    const l = -(x / 4.6 + y / 3.4) + (hash(kx + x, ky + y, 93) - 0.5) * 0.4;
    let col = hex(d > 0.82 ? '#24211d' : l > 0.45 ? '#5a554c' : l > -0.2 ? '#3f3a33' : '#2e2a25');
    if (lowNoise(kx + x, ky + y, 2, 94) > 0.68 && d < 0.85) col = hex(l > 0 ? '#5f6a3c' : '#4a5530');
    put(kx + x, ky + y, col);
  }
  put(kx - 1, ky - 1, hex('#2a201a')); put(kx, ky - 1, hex('#c8582a'), 0.6);
  // the hut
  for (let y = 0; y < D + 4; y++) for (let x = 0; x < L + 1; x++) put(x0 + x + 2, y0 + y + 1, SHADE, 0.32);
  shopRoof(put, x0, y0, L, D, tileRoof(cx * 7 + cy), 9, 95);
  for (let x = 0; x < L; x++) for (let y = 0; y < 3; y++) {
    const course = (x + (y % 2) * 2) % 4 === 3;
    put(x0 + x, y0 + D + y, hex(y === 2 ? '#6e6b62' : course ? '#7c786d' : (hash(x0 + x, y0 + y, 96) < 0.5 ? '#a7a397' : '#9a968a')));
  }
  // the forge door, the fire's light spilling out of it
  put(x0 + 4, y0 + D, hex('#1e1610')); put(x0 + 5, y0 + D, hex('#1e1610')); put(x0 + 4, y0 + D + 1, hex('#5a2a14')); put(x0 + 5, y0 + D + 1, hex('#8a3c1c'));
  put(x0 + 4, y0 + D + 2, hex('#a8582a'), 0.5); put(x0 + 5, y0 + D + 2, hex('#c8702e'), 0.5);
  // chimney stack at the gable, a dull glow in its throat
  const sx = x0 + L - 4, sy = y0 - 1;
  for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) put(sx + x, sy + y, hex(x === 3 || y === 4 ? '#6e6b62' : (x + y) % 3 === 0 ? '#8f8b80' : '#b2aea2'));
  put(sx + 5, sy + 2, SHADE, 0.35); put(sx + 4, sy + 3, SHADE, 0.35); put(sx + 4, sy + 4, SHADE, 0.35);
  put(sx + 1, sy + 1, hex('#3a1c10')); put(sx + 2, sy + 1, hex('#c8582a')); put(sx + 1, sy + 2, hex('#e08a3a')); put(sx + 2, sy + 2, hex('#7a3418'));
  // a puff of grey smoke drifting off
  for (let y = -5; y <= 1; y++) for (let x = -1; x <= 6; x++) {
    const d = Math.min(Math.hypot(x - 1.5, y + 1) / 2.2, Math.hypot(x - 4, y + 3.5) / 2);
    if (d < 1) put(sx + 2 + x, sy - 3 + y, hex(d < 0.5 ? '#dcd8cc' : '#b8b4a8'), 0.55 - d * 0.35);
  }
  // the anvil stone and a quench tub
  const ax = cx - 5, ay = cy + 6;
  for (let x = 0; x < 4; x++) { put(ax + x, ay, hex('#8e8c86')); put(ax + x, ay + 1, hex('#5a5852')); put(ax + x + 1, ay + 2, SHADE, 0.35); }
  put(ax + 1, ay - 1, hex('#3e3c38')); put(ax + 2, ay - 1, hex('#3e3c38'));
  const tx = cx + 1, ty = cy + 7;
  put(tx, ty, hex('#5b3e24')); put(tx + 1, ty, hex('#5b3e24')); put(tx + 2, ty, hex('#5b3e24'));
  put(tx, ty + 1, hex('#5b3e24')); put(tx + 1, ty + 1, hex('#34506a')); put(tx + 2, ty + 1, hex('#5b3e24'));
  put(tx, ty + 2, hex('#4a321e')); put(tx + 1, ty + 2, hex('#4a321e')); put(tx + 2, ty + 2, hex('#4a321e')); put(tx + 1, ty + 3, SHADE, 0.35);
}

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
  const f = (x, y, col) => put(x, y, col, 0.5);
  const skin = '#c99a72', skinL = '#d8ad86', skinD = '#a87c58', hair = '#3a2a1c', hairL = '#54402a';
  const leg = '#4e3e2a', legW = '#3a2e22', handle = '#6a4a2a', handleL = '#8a6640', metal = '#a8a89c', metalL = '#d0d0c4', metalD = '#76766c';
  const sh = (h, d) => css(hex(h).map(q => Math.max(0, Math.min(255, q + d))));
  for (let row = 0; row < FOLK_ROWS; row++) {
    const v = row % 5, winter = (row % 10) >= 5, ragged = row >= 10;
    const [cl, dk] = (winter ? FOLK_WINTER : FOLK_DYES)[v];
    const clL = sh(cl, 16), clD = sh(cl, -18);
    FOLK_POSES.forEach((pose, p) => FOLK_PX[pose].forEach((px, f0) => {
      const ox = (p * 2 + f0) * cw, oy = row * ch;
      const at = (x, y) => (px[y] && px[y][x]) || '.';
      const body = k => k === 'c' || k === 'd' || k === 's';
      px.forEach((line, y) => [...line].forEach((k, x) => {
        const X = ox + x, Y = oy + y, R = at(x + 1, y), Lf = at(x - 1, y), U = at(x, y - 1), Dn = at(x, y + 1);
        if (k === 'h') {               // the head: hair or hood on top, a lit face below, the back of the head in shade
          const top = winter ? dk : hair;
          f(X, Y, winter ? sh(dk, 14) : hairL); f(X + 0.5, Y, top);
          f(X, Y + 0.5, skinL); f(X + 0.5, Y + 0.5, winter ? dk : skin);
        } else if (k === 's') {        // neck and shoulders
          f(X, Y, skin); f(X + 0.5, Y, skinD);
          f(X, Y + 0.5, Lf === 'c' || Dn === 'c' ? clL : skin); f(X + 0.5, Y + 0.5, Dn === 'c' ? cl : skinD);
        } else if (k === 'c') {
          if (ragged && y >= 5 && (x + v) % 2 === 0) { f(X, Y, cl); return; } // a torn hem, half a pixel left
          // the tunic: lit on its left edge, shaded on its right, arms as a darker fold at the sides
          const l = Lf !== 'c' && Lf !== 'd', r = R !== 'c' && R !== 'd';
          f(X, Y, l ? clL : cl); f(X + 0.5, Y, r ? clD : cl);
          f(X, Y + 0.5, l ? (y === 3 || y === 4 ? skin : cl) : cl); f(X + 0.5, Y + 0.5, r ? (y === 4 ? skinD : clD) : (Dn === '.' ? clD : cl));
        } else if (k === 'd') {        // belt and the shade between the legs
          if (ragged) { f(X, Y + 0.5, skinD); return; }
          f(X, Y, dk); f(X + 0.5, Y, dk); f(X, Y + 0.5, cl); f(X + 0.5, Y + 0.5, clD);
        } else if (k === 'l') {
          const lc = pose === 'sheep' ? '#3a3026' : ragged ? skin : winter ? legW : leg;
          f(X, Y, lc); f(X + 0.5, Y, pose === 'sheep' ? lc : ragged ? skinD : sh(lc, -10)); f(X, Y + 0.5, lc);
          if (pose !== 'sheep') f(X + 0.5, Y + 0.5, '#2a2018');   // a shoe
        } else if (k === 't') {        // a thin shaft, a hand where it meets the body
          const diag = (R === 't' || Lf === 't') && U !== 't' && Dn !== 't';
          if (diag) { f(X, Y + 0.5, handle); f(X + 0.5, Y + 0.5, handle); f(X, Y, handleL); }
          else { f(X, Y, handleL); f(X, Y + 0.5, handle); f(X + 0.5, Y + 0.5, handle); }
          if (body(Lf) || body(U)) f(X, Y, skinL);
          else if (body(R) || body(Dn)) f(X + 0.5, Y + 0.5, skin);
        } else if (k === 'm') {        // iron or stone head of the tool, lit on top
          f(X, Y, metalL); f(X + 0.5, Y, metal); f(X, Y + 0.5, metal); f(X + 0.5, Y + 0.5, metalD);
        } else if (k === 'x') { f(X, Y, '#d6b88a'); f(X + 0.5, Y, '#c8a878'); f(X, Y + 0.5, '#c8a878'); f(X + 0.5, Y + 0.5, '#b89566'); }
        else if (k === 'o') { f(X, Y, '#6e5030'); f(X + 0.5, Y, '#5a3e24'); f(X, Y + 0.5, '#5a3e24'); f(X + 0.5, Y + 0.5, '#4a3220'); }
        else if (k === 'y') { f(X, Y, '#e6dcc4'); f(X + 0.5, Y, '#d8ccb0'); f(X, Y + 0.5, '#c8bc9e'); f(X + 0.5, Y + 0.5, '#d8ccb0'); }
        else if (k === 'w') {          // fleece in little curls
          const w = winter ? '#cfc6b2' : '#e2dccb', wd = winter ? '#b0a894' : '#c8c0ac', wl = winter ? '#ddd4c0' : '#efe9da';
          f(X, Y, U === 'w' ? w : wl); f(X + 0.5, Y, w); f(X, Y + 0.5, (x + y) % 2 ? wd : w); f(X + 0.5, Y + 0.5, Dn === 'w' ? w : wd);
        } else if (k === 'k') { f(X, Y, '#3a3026'); f(X + 0.5, Y, '#4a3e32'); f(X, Y + 0.5, '#3a3026'); f(X + 0.5, Y + 0.5, '#2a221a'); }
        else if (k === 'z') { g.fillStyle = 'rgba(30,25,15,0.3)'; g.fillRect(X, Y, 1, 0.5); g.fillStyle = 'rgba(30,25,15,0.18)'; g.fillRect(X + 0.5, Y + 0.5, 1, 0.5); }
      }));
    }));
  }
  return c;
}
