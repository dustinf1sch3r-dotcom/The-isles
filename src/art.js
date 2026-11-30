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

export function drawGround(world) {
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

// A gable roof seen from above: ridge along the length, lit side up, shaded side down, drop shadow down-right.
export function drawHouse(L, D, tint) {
  const [c, g] = canvas(L + 2, D + 2);
  const put = painter(g);
  const [base, light, dark, line] = ROOFS[tint].map(hex);
  g.fillStyle = 'rgba(30,25,15,0.45)'; g.fillRect(2, 2, L, D);
  const mid = Math.floor(D / 2);
  for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
    let col = y < mid ? base : dark;
    if (y === mid - 1) col = light;
    if (y === mid) col = line.map((v, i) => (v + dark[i]) >> 1);
    if (x === 0 || x === L - 1 || y === 0 || y === D - 1) col = line;
    else if ((x % 3 === 0) && y !== mid - 1 && y !== mid) col = col.map(v => v - 10);
    put(x, y, col);
  }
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

// Fields as a see-through overlay the size of the map: furrowed strips, coloured by the season.
const FIELD_COLS = [
  { base: '#6e5438', row: '#5a4430', fleck: '#7f8c4c', edge: '#4d3a26' }, // spring: tilled earth, first green
  { base: '#71893f', row: '#5e7535', fleck: '#8ba44f', edge: '#4f6330' }, // summer: green corn
  { base: '#c7a04a', row: '#a8843a', fleck: '#ddb95f', edge: '#86692e' }, // autumn: ripe gold
  { base: '#9b8663', row: '#857150', fleck: '#b39d78', edge: '#6e5d42' }, // winter: stubble
];
export function drawFields(world, fields, season, c0, territory) {
  const c = c0 || canvas(SIZE, SIZE)[0];
  const g = c.getContext('2d');
  g.clearRect(0, 0, SIZE, SIZE);
  if (territory) drawTerritory(g, world, territory.x, territory.y, territory.r);
  const set = new Set(fields), col = FIELD_COLS[season];
  for (const i of fields) {
    const tx = i % N, ty = Math.floor(i / N), X = tx * TILE, Y = ty * TILE;
    g.fillStyle = col.base; g.fillRect(X, Y, TILE, TILE);
    // furrows run east-west; every other field tile is offset so patches read as strips
    for (let y = 1; y < TILE; y += 3) { g.fillStyle = col.row; g.fillRect(X, Y + y, TILE, 1); }
    for (let k = 0; k < 10; k++) {
      const h = ((i * 73 + k * 151) % 997);
      const fx = X + h % TILE, fy = Y + ((h >> 4) % 5) * 3 + (season === 3 ? 1 : 0);
      g.fillStyle = col.fleck; g.fillRect(fx, fy, season === 1 ? 2 : 1, 1);
    }
    g.fillStyle = col.edge;
    if (!set.has(i - N)) g.fillRect(X, Y, TILE, 1);
    if (!set.has(i + N)) g.fillRect(X, Y + TILE - 1, TILE, 1);
    if (tx === 0 || !set.has(i - 1)) g.fillRect(X, Y, 1, TILE);
    if (tx === N - 1 || !set.has(i + 1)) g.fillRect(X + TILE - 1, Y, 1, TILE);
  }
  return c;
}

// Hide tents seen from above. v 0: a round tent of poles and hides; v 1: a ridge tent.
export function drawTent(v) {
  const S = 16, [c, g] = canvas(S, S), put = painter(g);
  const hide = hex('#b49465'), lit = hex('#cdb07e'), dark = hex('#8a6c45'), line = hex('#4e3a24');
  if (v === 0) {
    const cx = 7, cy = 7, r = 6.2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (Math.hypot(x + 0.5 - cx - 2, y + 0.5 - cy - 2) < r) put(x, y, 'rgba(30,25,15,0.45)');
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
      if (d >= r) continue;
      const a = Math.atan2(dy, dx);
      let col = d > r - 1 ? line : (dx + dy < 0 ? lit : (dx + dy > 3 ? dark : hide));
      if (d < r - 1 && Math.abs(Math.sin(a * 3)) < 0.12) col = dark; // seams between hides
      if (d < 1.6) col = hex('#2e2116'); // smoke hole and pole tips
      put(x, y, col);
    }
    put(7, 4, '#6b4a2b'); put(4, 7, '#6b4a2b');
  } else {
    const L = 14, D = 10;
    g.fillStyle = 'rgba(30,25,15,0.45)'; g.fillRect(2, 3, L, D);
    for (let y = 0; y < D; y++) for (let x = 0; x < L; x++) {
      const inset = Math.abs(y - (D / 2 - 0.5)) > D / 2 - 1.5 && (x < 1 || x > L - 2);
      if (inset) continue;
      let col = y < D / 2 ? lit : hide;
      if (y === D / 2 - 1 || y === D / 2) col = line;
      else if (x === 0 || x === L - 1 || y === 0 || y === D - 1) col = dark;
      else if (x % 4 === 0) col = col.map(q => q - 14);
      put(x, y + 1, col);
    }
    put(0, D / 2, '#3b2a18'); put(L - 1, D / 2, '#3b2a18');
  }
  return c;
}

// A ring of hearth stones and the flame in it.
export function drawHearth() {
  const S = 10, [c, g] = canvas(S, S), put = painter(g);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x + 0.5 - 5, y + 0.5 - 5);
    if (d < 4.6 && d > 3.2) put(x, y, (x + y) % 3 ? '#8b8577' : '#6e695e');
    else if (d <= 3.2) put(x, y, '#3a2c20');
  }
  return c;
}
export function drawFlame() {
  const S = 6, [c, g] = canvas(S, S), put = painter(g);
  const px = ['..o...', '.oyo..', '.oyyo.', 'ooyyoo', '.oyyo.', '..oo..'];
  px.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'o') put(x, y, '#c8582a'); if (ch === 'y') put(x, y, '#f0c060'); }));
  return c;
}

// The band's hunting grounds: a faint dashed ring, drawn only over land.
export function drawTerritory(g, world, cx, cy, r) {
  const steps = Math.round(2 * Math.PI * r / 3);
  for (let k = 0; k < steps; k++) {
    if (k % 4 > 1) continue;
    const a = k / steps * 2 * Math.PI, x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (tx < 0 || ty < 0 || tx >= N || ty >= N || world.tiles[ty * N + tx] === WATER) continue;
    g.fillStyle = 'rgba(70,45,25,0.55)'; g.fillRect(x - 1, y - 1, 2, 2);
  }
}
