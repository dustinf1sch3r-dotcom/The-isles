// All pixel art, drawn in code onto small canvases. Original art for The Isles.
import * as THREE from 'three';
import { TILE, N, SIZE, WATER, FOREST, HOUSE_SIZES } from './world.js';
import { makeRng } from './rand.js';

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  return [c, g];
}

export function toTexture(c) {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Pixel painter: put(x, y, color) with integer coords.
function painter(g) { return (x, y, c) => { g.fillStyle = typeof c === 'string' ? c : css(c); g.fillRect(x, y, 1, 1); }; }

const GRASS = ['#8e985a', '#959e5e', '#9ca363', '#a3a866'].map(hex);
const FOREST_G = ['#3e5a34', '#425f37', '#46633a', '#4a673c'].map(hex);
const WATER_C = hex('#3d6c9c'), WATER_LIGHT = hex('#5584b2'), WATER_DARK = hex('#34608d'), SHORE = hex('#7d8650');
const ROAD = hex('#c9b98a'), TRACK = hex('#a8915f'), TRACK_EDGE = hex('#7a6a42'), PLAZA = hex('#d3c49a');

// opts.town: the farming village's roads, plaza and well. opts.paths: footpaths [{pts, w}] drawn instead.
export function drawGround(world, opts = { town: true, paths: [] }) {
  const [c, g] = canvas(SIZE, SIZE);
  const rng = makeRng(world.seed * 7 + 3);
  const { tiles, shade } = world;
  const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= N) ? -1 : tiles[y * N + x];
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    const t = tiles[ty * N + tx];
    const col = t === WATER ? WATER_C : t === FOREST ? FOREST_G[shade[ty * N + tx]] : GRASS[shade[ty * N + tx]];
    g.fillStyle = css(col);
    g.fillRect(tx * TILE, ty * TILE, TILE, TILE);
  }
  const put = painter(g);
  // Coast edge: a dark line on the land, a light line in the water, along the tile grid.
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    if (at(tx, ty) !== WATER) continue;
    const X = tx * TILE, Y = ty * TILE;
    const landL = at(tx - 1, ty) >= 0 && at(tx - 1, ty) !== WATER;
    const landU = at(tx, ty - 1) >= 0 && at(tx, ty - 1) !== WATER;
    const landD = at(tx, ty + 1) >= 0 && at(tx, ty + 1) !== WATER;
    if (landL) { g.fillStyle = css(SHORE); g.fillRect(X - 1, Y, 1, TILE); g.fillStyle = css(WATER_LIGHT); g.fillRect(X, Y, 2, TILE); g.fillStyle = css(WATER_DARK); g.fillRect(X + 2, Y, 1, TILE); }
    if (landU) { g.fillStyle = css(SHORE); g.fillRect(X - 1, Y - 1, TILE + 1, 1); g.fillStyle = css(WATER_LIGHT); g.fillRect(X, Y, TILE, 2); g.fillStyle = css(WATER_DARK); g.fillRect(X + (landL ? 2 : 0), Y + 2, TILE, 1); }
    if (landD) { g.fillStyle = css(SHORE); g.fillRect(X - 1, Y + TILE, TILE + 1, 1); g.fillStyle = css(WATER_LIGHT); g.fillRect(X, Y + TILE - 2, TILE, 2); }
    // a few calm ripples
    if (rng.chance(0.06)) { const rx = X + rng.int(2, 10), ry = Y + rng.int(3, 13); g.fillStyle = css(WATER_LIGHT); g.fillRect(rx, ry, rng.int(3, 5), 1); }
  }
  // Grass specks: a few darker and lighter pixels so the ground is not flat.
  for (let k = 0; k < 9000; k++) {
    const x = rng.int(0, SIZE - 1), y = rng.int(0, SIZE - 1);
    const t = tiles[Math.floor(y / TILE) * N + Math.floor(x / TILE)];
    if (t === WATER) continue;
    put(x, y, t === FOREST ? '#37502f' : (rng.chance(0.7) ? '#868f53' : '#adb174'));
  }

  // Roads: stroke a mask, then lay the colour pixel by pixel with stepped alpha for a soft pixel edge.
  const layer = (draw, colorFn) => {
    const [m, mg] = canvas(SIZE, SIZE);
    mg.lineCap = 'round'; mg.lineJoin = 'round';
    draw(mg);
    const md = mg.getImageData(0, 0, SIZE, SIZE).data;
    const img = g.getImageData(0, 0, SIZE, SIZE), d = img.data;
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
  // Pale roads and paths, with the plaza.
  if (!opts.town) {
    if (opts.paths && opts.paths.length) layer(mg => {
      for (const r of opts.paths) stroke(mg, r.pts, r.w + 2, 'rgb(255,0,0)');
      for (const r of opts.paths) stroke(mg, r.pts, Math.max(1, r.w - 1), 'rgb(0,255,0)');
    }, (r, gg) => gg > 128 ? [ROAD, 0.55] : [ROAD, 0.25]);
    return c;
  }
  layer(mg => {
    for (const r of world.roads) if (r.kind !== 'track') stroke(mg, r.pts, r.w + 3, 'rgb(255,0,0)');
    mg.fillStyle = 'rgb(255,0,0)'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r + 3, 0, 7); mg.fill();
    for (const r of world.roads) if (r.kind !== 'track') stroke(mg, r.pts, Math.max(1, r.w - 1), 'rgb(0,255,0)');
    mg.fillStyle = 'rgb(0,255,0)'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r, 0, 7); mg.fill();
  }, (r, gg, b, a) => gg > 128 ? [ROAD, 0.72] : [ROAD, 0.36]);
  // The plaza: paler, with a well in the middle.
  layer(mg => { mg.fillStyle = '#fff'; mg.beginPath(); mg.arc(world.plaza.x, world.plaza.y, world.plaza.r - 3, 0, 7); mg.fill(); }, () => [PLAZA, 0.6]);
  const wx = Math.round(world.plaza.x), wy = Math.round(world.plaza.y);
  g.fillStyle = 'rgba(40,30,20,0.35)'; g.fillRect(wx - 2, wy - 1, 6, 5);
  g.fillStyle = '#8b8577'; g.fillRect(wx - 3, wy - 3, 6, 6); g.fillStyle = '#2f4a66'; g.fillRect(wx - 2, wy - 2, 4, 4);
  // The darker track with a visible edge.
  layer(mg => {
    for (const r of world.roads) if (r.kind === 'track') stroke(mg, r.pts, r.w + 2, 'rgb(255,0,0)');
    for (const r of world.roads) if (r.kind === 'track') stroke(mg, r.pts, r.w - 1, 'rgb(0,255,0)');
  }, (r, gg) => gg > 128 ? [TRACK, 0.85] : [TRACK_EDGE, 0.7]);
  return c;
}

// --- Objects ---

const ROOFS = [['#b5502e', '#cf7048', '#8e3c22', '#5e2a18'], ['#a8492c', '#c4673f', '#833720', '#56261a'], ['#bd5a34', '#d77d52', '#97432a', '#62301c']];

// A pitched roof seen from above and a little from the front: sunlit upper slope, shaded lower slope,
// a crisp ridge, an eave line, a sliver of pale wall below, and a soft shadow down-right.
export function drawHouse(L, D, tint) {
  const [c, g] = canvas(L + 3, D + 5);
  const put = painter(g);
  const [base, light, dark, line] = ROOFS[tint].map(hex);
  const WALL = hex('#ddcba1'), WALL_D = hex('#b49f74');
  g.fillStyle = 'rgba(30,25,15,0.18)'; g.fillRect(3, 3, L, D + 2);
  g.fillStyle = 'rgba(30,25,15,0.2)'; g.fillRect(2, 2, L, D + 2);
  const mid = Math.floor(D / 2);
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
    let col = y < mid ? light.map((v, i) => (v + base[i]) >> 1) : dark;
    if (y === mid - 1) col = light;                        // ridge catches the sun
    if (y === mid) col = line.map((v, i) => (v * 2 + dark[i]) / 3 | 0); // ridge shadow
    if (y === 0) col = base;
    if (y === D - 1) col = line;                           // eave
    if (x === 0 || x === L - 1) col = col.map(v => v - 28); // gable ends
    else if (x % 2 === 0 && y > 0 && y < D - 1 && y !== mid - 1 && y !== mid) col = col.map(v => v - 9); // courses of tile or thatch
    put(x, y, col);
  }
  for (let x = 0; x < L; x++) { put(x, D, x === 0 || x === L - 1 ? WALL_D : WALL); put(x, D + 1, WALL_D); }
  if (L >= 14) { put(Math.floor(L / 2), D, '#5a3f26'); put(Math.floor(L / 2), D + 1, '#4a321e'); }
  if (L >= 12) { put(2, D, '#7d6a4c'); put(L - 3, D, '#7d6a4c'); }
  return c;
}

const TREES = [
  { r: 5.2, c: ['#2f4628', '#4c6b3a', '#5f7f45', '#7a9552'] },
  { r: 4.2, c: ['#2c4126', '#46663a', '#587a43', '#6f8d4d'] },
  { r: 6.2, c: ['#2a3f25', '#43603a', '#557543', '#6c8a4c'] },
  { r: 3.6, c: ['#34492a', '#557443', '#69894c', '#86a05b'] },
];

export function drawTree(v) {
  const t = TREES[v], r = t.r, S = Math.ceil(r * 2) + 4, cx = S / 2 - 1, cy = S / 2 - 1;
  const [c, g] = canvas(S, S);
  const put = painter(g);
  const [outline, mid, lit, hi] = t.c.map(hex);
  // shadow
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (Math.hypot(x + 0.5 - cx - 2, y + 0.5 - cy - 2) < r) put(x, y, 'rgba(20,30,15,0.5)');
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    let col = d > r - 1.1 ? outline : mid;
    if (d <= r - 1.1) {
      const l = -(dx + dy) / r;
      if (l > 0.55 && Math.hypot(dx + r * 0.35, dy + r * 0.35) < r * 0.35) col = hi;
      else if (l > -0.1) col = lit;
      else if (l < -0.8) col = outline.map((v, i) => (v + mid[i]) >> 1);
    }
    put(x, y, col);
  }
  return c;
}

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

export function drawSails() {
  const S = 44, [c, g] = canvas(S, S), m = S / 2;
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
  const img = g.getImageData(0, 0, SIZE, SIZE), d = img.data;
  const pal = FIELD_PAL[season], tones = pal.t.map(hex), row = hex(pal.row), fleck = hex(pal.fleck);
  const set = (x, y, col, a = 255) => { const i = (y * SIZE + x) * 4; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = a; };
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
