// Region map prototype: the two-island world from a seed. No DOM; runs under node.
// Order: height, sea level, sea lochs, fill pits (keep a few lakes), rain, warmth, rivers,
// soil, terrain and woods, regions, deposits, settlement sites.
// Only the seeded RNG from src/rand.js is used, never Math.random.
import { makeRng, valueNoise } from '../rand.js';

export const W = 300, H = 300;
export const DEPOSIT_KINDS = [null, 'stone', 'copper', 'ironrock', 'bogiron', 'clay', 'salt', 'peat'];
export const REGION_KINDS = [
  { key: 'south', label: 'Southern lowland' },
  { key: 'fen', label: 'Eastern fen and coast' },
  { key: 'woods', label: 'Middle woods' },
  { key: 'hills', label: 'Hill country' },
  { key: 'north', label: 'The far north' },
  { key: 'wmid', label: 'Western isle, middle' },
  { key: 'wcoast', label: 'Western isle, coasts' },
];
export const T = { SEA: 0, LAKE: 1, PLAIN: 2, SAND: 3, BOG: 4, MOOR: 5, HIGH: 6 };
export const RIVER_FLOW = 110;      // rain-tiles drained before a stream is drawn as a river
export const SITES_MIN = 12, SITES_MAX = 20;
export const REGION_PER_VILLAGE = 4500;   // land tiles: every region has a village, and one more for each of these
export const SITE_GOOD = 0.74, SITE_GAP = 32, SITE_GAP_RICH = 15;   // how good ground must be for a village; how far apart on poor and on rich land
export const SPARE_GOOD = 0.6, SPARE_GAP = 14, SPARE_MAX = 30;   // empty sites where daughter villages may be founded later
export const ERODE = 0.16;    // how deep the biggest rivers have cut their valleys
export const MEANDER = 0.08;   // how far small dips in the ground bend the rivers

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function fbm(rng, cell, oct) {
  const ns = [];
  for (let i = 0; i < oct; i++) ns.push(valueNoise(rng, cell / 2 ** i));
  return (x, y) => {
    let s = 0, a = 1, t = 0;
    for (let i = 0; i < oct; i++) { s += ns[i](x + i * 37, y + i * 53) * a; t += a; a *= 0.5; }
    return s / t;
  };
}

function makeHeap(n) {
  const k = new Float64Array(n), v = new Int32Array(n);
  let size = 0;
  return {
    get size() { return size; },
    push(key, val) {
      let i = size++;
      while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
      k[i] = key; v[i] = val;
    },
    pop() {
      const top = v[0], key = k[--size], val = v[size];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= size) break;
        if (c + 1 < size && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = key; v[i] = val;
      return top;
    },
  };
}

const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];

// 4-way distance (in tiles) from source tiles through passable tiles, capped at max (255 = beyond).
function bfs(isSource, passable, max) {
  const d = new Uint8Array(W * H).fill(255), q = new Int32Array(W * H);
  let qh = 0, qt = 0;
  for (let i = 0; i < W * H; i++) if (isSource(i)) { d[i] = 0; q[qt++] = i; }
  while (qh < qt) {
    const i = q[qh++], x = i % W, y = (i / W) | 0, nd = d[i] + 1;
    if (nd > max) continue;
    for (let k = 0; k < 4; k++) {
      const nx = x + D8[k][0], ny = y + D8[k][1];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (d[j] !== 255 || !passable(j)) continue;
      d[j] = nd; q[qt++] = j;
    }
  }
  return d;
}

// Box average of a field over a square of radius r (summed-area table).
function boxAvg(a, r) {
  const S = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    S[(y + 1) * (W + 1) + x + 1] = a[y * W + x] + S[y * (W + 1) + x + 1] + S[(y + 1) * (W + 1) + x] - S[y * (W + 1) + x];
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1);
    const s = S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
    out[y * W + x] = s / ((x1 - x0) * (y1 - y0));
  }
  return out;
}

// Connected parts (4-way) of tiles where test(i) holds; returns {label, sizes} with 0 = none.
export function components(test) {
  const label = new Int32Array(W * H), sizes = [0], q = new Int32Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (label[s] || !test(s)) continue;
    const id = sizes.length; let qh = 0, qt = 0, n = 0;
    label[s] = id; q[qt++] = s;
    while (qh < qt) {
      const i = q[qh++], x = i % W, y = (i / W) | 0; n++;
      for (let k = 0; k < 4; k++) {
        const nx = x + D8[k][0], ny = y + D8[k][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (!label[j] && test(j)) { label[j] = id; q[qt++] = j; }
      }
    }
    sizes.push(n);
  }
  return { label, sizes };
}

// ---- names -------------------------------------------------------------------------------
const PRE = ['Cold', 'Grey', 'Ash', 'Oak', 'Black', 'High', 'Long', 'Thorn', 'Elder', 'Hazel', 'Brack', 'Fern',
  'Rook', 'Heron', 'Wolf', 'Bram', 'Sedge', 'Rush', 'Sallow', 'Wren', 'Crow', 'Holly', 'Wind', 'Mire', 'Nether',
  'Over', 'Barrow', 'Stone', 'Elm', 'Red', 'Hound', 'Otter', 'Raven', 'Gorse', 'Bracken', 'Hare'];
const SUF = ['moor', 'water', 'dale', 'ford', 'holm', 'ness', 'wick', 'by', 'ton', 'stead', 'mere', 'beck',
  'thwaite', 'garth', 'hope', 'shaw', 'fell', 'combe', 'well', 'den', 'hithe', 'law'];
// Joins that are, or are close to, well-known real places: never used.
const BLOCK = new Set(['Ashby', 'Ashford', 'Ashton', 'Ashwell', 'Longford', 'Longton', 'Oakdale', 'Blackwell',
  'Blackmoor', 'Thornby', 'Thornton', 'Hartford', 'Barrowby', 'Oakford', 'Blackford', 'Redby', 'Redwell',
  'Highton', 'Elmstead', 'Stoneby', 'Hollywell', 'Holmby', 'Windhope', 'Crowby', 'Ravenby', 'Wolfhope',
  'Stonehaven', 'Oakwell', 'Hazelwood', 'Fernby', 'Overton', 'Netherton', 'Netherby', 'Overby', 'Stoneton',
  'Redford', 'Ravenstone', 'Elmdon', 'Ashwick', 'Greystead', 'Longwell', 'Redmoor', 'Highmoor', 'Coldwell',
  'Elmton', 'Otterburn', 'Stonedale', 'Blackden', 'Thornhope', 'Brackenden', 'Ravensthwaite', 'Hareby',
  'Elmdale', 'Rookby', 'Gorseby', 'Redwick', 'Hounddale', 'Hareshaw', 'Wrenby', 'Hazelby']);

export function namer(rng, taken) {
  const used = new Set(taken);
  return () => {
    for (let n = 0; n < 200; n++) {
      const p = rng.pick(PRE), s = rng.pick(SUF);
      if (p.toLowerCase().endsWith(s[0]) && n < 150) continue;
      const name = p + s;
      if (BLOCK.has(name) || used.has(name)) continue;
      used.add(name); return name;
    }
    return 'Nameless';
  };
}

// ---- the world ---------------------------------------------------------------------------
export function generateRegion(seed) {
  const N = W * H;
  const rng = makeRng(seed * 7919 + 101);
  const warpX = fbm(rng, 54, 3), warpY = fbm(rng, 54, 3);
  const coast = fbm(rng, 30, 4), ridge = valueNoise(rng, 17), ridge2 = valueNoise(rng, 8);
  const detail = fbm(rng, 12, 3), sway = valueNoise(rng, 60), lakesN = fbm(rng, 10, 2);
  const woodsN = fbm(rng, 13, 3), chan = valueNoise(rng, 30), soilN = fbm(rng, 9, 2), rainN = fbm(rng, 40, 2);
  const rockN = valueNoise(rng, 11), regN = valueNoise(rng, 25);
  const bays = fbm(rng, 16, 3), route = fbm(rng, 7, 2), wetN = fbm(rng, 8, 2);

  // Broad layout, nudged by the seed.
  const eCx0 = rng.range(176, 188), eTilt = rng.range(6, 18), spineOff = rng.range(-0.22, 0.02);
  const wCx = rng.range(60, 70), wCy = rng.range(172, 196), wRx = rng.range(41, 47), wRy = rng.range(62, 72);
  const Y0 = 10, Y1 = 290;
  const wHills = Math.PI + makeRng(seed * 977 + 3).range(-0.9, 0.9);   // which coast of the west isle is hilly (own RNG)

  const h = new Float32Array(N), sMax = new Float32Array(N), tE = new Float32Array(N), uE = new Float32Array(N);
  const fenM = new Float32Array(N), isle = new Uint8Array(N); // isle: 1 east, 2 west, 3 islet

  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const wx = x + (warpX(x, y) - 0.5) * 44, wy = y + (warpY(x, y) - 0.5) * 44;
    const bn = bays(x, y) - 0.5;
    const cn = coast(x, y) - 0.5 + bn * 0.9, cn2 = coast(x + 700, y + 300) - 0.5 + bn * 0.9;
    const xd = wCx + wRx + 9 + (chan(0, y) - 0.5) * 10;  // the narrow sea between the isles
    // East island: long south to north, wide in the south.
    const t = (wy - Y0) / (Y1 - Y0);
    let sE = -2, cx = 0, w = 1, u = 0;
    if (t > 0 && t < 1) {
      cx = eCx0 + eTilt * t + (sway(3, wy) - 0.5) * 26;
      w = (36 + 50 * t ** 1.3) * Math.sin(Math.PI * t) ** 0.35;
      u = (wx - cx) / w;
      sE = 1 - Math.abs(u) + cn * 1.0 + (Math.abs(u) > 0.6 ? cn2 * 0.5 : 0);
    }
    sE = Math.min(sE, (x - xd - 4) / 10);
    // West island: rounded, wet in the middle.
    const dx = (wx - wCx) / wRx, dy = (wy - wCy) / wRy;
    let sW = 1 - Math.sqrt(dx * dx + dy * dy) + cn2 * 1.0;
    sW = Math.min(sW, (xd - 4 - x) / 10);
    sMax[i] = Math.max(sE, sW); tE[i] = t; uE[i] = u;

    if (sE > 0) {
      isle[i] = 1;
      const interior = sstep(0, 0.5, sE), north = 1 - t;
      const xs = cx + spineOff * w, ds = (wx - xs) / (0.42 * w), sp = Math.exp(-ds * ds);
      const rr = 1 - Math.abs(2 * ridge(x, y) - 1), rr2 = 1 - Math.abs(2 * ridge2(x, y) - 1);
      const spine = sp * (0.1 + 0.62 * north ** 1.6) * (0.4 + 0.45 * rr + 0.25 * rr2);
      const high = sstep(0.66, 0.95, north) * 0.32 * (0.35 + 0.65 * rr2);
      let v = 0.03 + 0.17 * interior + spine * (0.45 + 0.55 * interior) + high * (0.55 + 0.45 * interior) + (detail(x, y) - 0.5) * 0.12;
      v *= 1 - 0.5 * sstep(0.62, 0.95, t) * (1 - 0.5 * sp);
      v *= 1 - 0.45 * sstep(0.05, 0.55, u) * sstep(0.28, 0.5, t);
      const fen = sstep(0.3, 0.6, u) * sstep(0.36, 0.5, t) * (1 - sstep(0.84, 0.96, t));
      fenM[i] = fen;
      v *= 1 - 0.65 * fen;
      h[i] = Math.max(0.006, v);
    } else if (sW > 0) {
      isle[i] = 2;
      const rr = 1 - Math.abs(2 * ridge(x, y) - 1);
      // Hills along one coast only (the windward west, turned a little by the seed); the far side lies low.
      const face = sstep(-0.25, 0.75, Math.cos(Math.atan2(dy, dx) - wHills));
      const rim = Math.exp(-(((sW - 0.2) / (0.12 + 0.08 * face)) ** 2)) * (0.03 + (0.15 + 0.4 * rr) * face);
      const dip = Math.max(0, lakesN(x, y) - 0.52) * 0.7 * sstep(0.22, 0.45, sW);
      const v = 0.035 + 0.04 * detail(x, y) + rim - dip + (detail(x + 90, y) - 0.5) * 0.05;
      h[i] = Math.max(0.006, v);
    } else {
      h[i] = -clamp(-sMax[i] * 1.5, 0.02, 1);
    }
  }

  // Rocks and islets off the coasts.
  const nIslets = rng.int(6, 10);
  for (let k = 0, tries = 0; k < nIslets && tries < 400; tries++) {
    const x = rng.int(6, W - 7), y = rng.int(6, H - 7), i = y * W + x;
    if (sMax[i] > -0.14 || sMax[i] < -0.55 || h[i] > 0) continue;
    const r = rng.range(1.2, 3.6), R = Math.ceil(r * 1.6);
    for (let yy = y - R; yy <= y + R; yy++) for (let xx = x - R; xx <= x + R; xx++) {
      const j = yy * W + xx;
      const d = Math.hypot(xx - x, yy - y) / r + (coast(xx * 3, yy * 3) - 0.5) * 0.9;
      if (d < 1 && sMax[j] < -0.1) { isle[j] = 3; h[j] = 0.03 + 0.22 * (1 - d) * (0.5 + ridge2(xx, yy)); }
    }
    k++;
  }

  // Sea lochs: long narrow inlets cut into the high north of the east island.
  const lochs = [], nL = rng.int(4, 6);
  for (let k = 0, tries = 0; lochs.length < nL && tries < 60; tries++) {
    const y0 = Math.round(Y0 + (Y1 - Y0) * rng.range(0.07, 0.34));
    if (lochs.some(l => Math.abs(l.y - y0) < 9)) continue;
    const west = rng.chance(0.6), dir = west ? 1 : -1;
    let first = -1, last = -1;
    for (let x = 0; x < W; x++) if (isle[y0 * W + x] === 1) { if (first < 0) first = x; last = x; }
    if (first < 0 || last - first < 20) continue;
    let px = west ? first - 3 : last + 3, py = y0, dy = rng.range(-0.35, 0.35);
    const len = Math.min(rng.int(12, 26), (last - first) * 0.45);
    for (let s = 0; s < len / 0.6; s++) {
      px += dir * 0.6; py += dy * 0.6; dy = clamp(dy + rng.range(-0.25, 0.25), -0.8, 0.8);
      const prog = s * 0.6 / len, r = 2.1 - 1.4 * prog;
      for (let yy = Math.floor(py - 2); yy <= py + 2; yy++) for (let xx = Math.floor(px - 2); xx <= px + 2; xx++) {
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        if (Math.hypot(xx - px, yy - py) <= r) { const j = yy * W + xx; h[j] = -0.1; isle[j] = 0; }
      }
    }
    lochs.push({ y: y0, west });
  }

  const land = new Uint8Array(N);
  for (let i = 0; i < N; i++) land[i] = h[i] > 0 ? 1 : 0;

  // Fill pits by priority flood from the sea; every land tile gets a parent downhill to the sea.
  // Rivers follow small dips in the ground: a finer noise (own RNG, so the rest of the map is unchanged)
  // bends them, so they wander instead of running in long straight lines across even slopes.
  const mrng = makeRng(seed * 4241 + 17), wind = fbm(mrng, 6, 3), wind2 = valueNoise(mrng, 3);
  const hr = Float32Array.from(h, (v, i) => {
    if (!land[i]) return v;
    const x = i % W, y = (i / W) | 0;
    return v + (route(x, y) - 0.5) * 0.03 + (wind(x, y) - 0.5) * MEANDER + (wind2(x, y) - 0.5) * MEANDER * 0.4;
  });
  const filled = Float32Array.from(hr), parent = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const heap = makeHeap(N);
  for (let i = 0; i < N; i++) {
    if (land[i]) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [ddx, ddy] of D8) {
      const nx = x + ddx, ny = y + ddy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (land[j] && !done[j]) { done[j] = 1; parent[j] = i; heap.push(hr[j], j); }
    }
  }
  while (heap.size) {
    const c = heap.pop(), x = c % W, y = (c / W) | 0;
    for (const [ddx, ddy] of D8) {
      const nx = x + ddx, ny = y + ddy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (!land[j] || done[j]) continue;
      done[j] = 1; parent[j] = c;
      filled[j] = Math.max(hr[j], filled[c] + 1e-5 + 8e-4 * route(nx * 2.3 + 500, ny * 2.3) ** 2 + 4e-3 * wind(nx + 300, ny) ** 4);
      heap.push(filled[j], j);
    }
  }
  // Keep a few real lakes, mostly on the west isle; the rest of the pits are filled in.
  const lake = new Uint8Array(N);
  const pits = components(i => land[i] && filled[i] - hr[i] > 0.004);
  const pitList = [];
  for (let id = 1; id < pits.sizes.length; id++) pitList.push({ id, n: pits.sizes[id], isle: 0 });
  for (let i = 0; i < N; i++) if (pits.label[i]) pitList[pits.label[i] - 1].isle = isle[i];
  pitList.sort((a, b) => b.n - a.n);
  let keptW = 0, keptE = 0; const keep = new Set();
  for (const p of pitList) {
    if (p.isle === 2 && p.n >= 4 && p.n <= 260 && keptW < 8) { keep.add(p.id); keptW++; }
    else if (p.isle === 1 && p.n >= 6 && p.n <= 120 && keptE < 3) { keep.add(p.id); keptE++; }
  }
  for (let i = 0; i < N; i++) if (keep.has(pits.label[i])) lake[i] = 1;

  // Rain from the west: more on the west and on windward slopes, a shadow east of high ground.
  const rain = new Float32Array(N), warm = new Float32Array(N), slope = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    let shadow = 0;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, hh = Math.max(0, h[i]);
      const up = x >= 3 ? hh - Math.max(0, h[i - 3]) : 0;
      shadow = Math.max(shadow * 0.96, hh);
      rain[i] = clamp(0.3 + 0.38 * (1 - x / W) + Math.max(0, up) * 2.2 + hh * 0.35
        - Math.max(0, shadow - hh) * 0.7 + (rainN(x, y) - 0.5) * 0.25 + 0.08 * (1 - y / H), 0, 1);
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, hh = Math.max(0, h[i]);
    warm[i] = clamp(0.36 + 0.6 * (y / H) - 1.0 * hh + (soilN(x + 400, y) - 0.5) * 0.08, 0, 1);
    let m = 0;
    for (let k = 0; k < 4; k++) {
      const nx = x + D8[k][0], ny = y + D8[k][1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      m = Math.max(m, Math.abs(hh - Math.max(0, h[ny * W + nx])));
    }
    slope[i] = m;
  }

  // Rivers: rain gathered downhill along the flood parents to the sea.
  const order = [];
  for (let i = 0; i < N; i++) if (land[i]) order.push(i);
  order.sort((a, b) => filled[b] - filled[a]);
  const flow = new Float32Array(N);
  for (const i of order) flow[i] += 0.2 + rain[i];
  for (const i of order) { const p = parent[i]; if (p >= 0 && land[p]) flow[p] += flow[i]; }
  const river = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (land[i] && !lake[i] && flow[i] >= RIVER_FLOW) river[i] = 1;

  // Rivers wear their valleys down over the ages: the bigger the river, the deeper and wider its valley,
  // so the uplands are cut by green dales that folk can farm and settle. Land never sinks into the sea.
  {
    const cut = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (!river[i]) continue;
      const f = Math.min(1, Math.sqrt(flow[i] / RIVER_FLOW - 1 + 0.2) / 3.5);
      const depth = ERODE * (0.35 + 0.65 * f) * Math.min(1, h[i] / 0.12), R = 2 + Math.round(f * 5);
      const x = i % W, y = (i / W) | 0;
      for (let yy = Math.max(0, y - R); yy <= Math.min(H - 1, y + R); yy++)
        for (let xx = Math.max(0, x - R); xx <= Math.min(W - 1, x + R); xx++) {
          const d = Math.hypot(xx - x, yy - y); if (d > R) continue;
          const j = yy * W + xx, c = depth * (1 - (d / (R + 1)) ** 2);
          if (c > cut[j]) cut[j] = c;
        }
    }
    for (let i = 0; i < N; i++) if (land[i] && cut[i] > 0) h[i] = Math.max(0.012, h[i] - cut[i] * Math.max(0.3, h[i] / 0.25 > 1 ? 1 : h[i] / 0.25));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, hh = Math.max(0, h[i]);
      warm[i] = clamp(0.36 + 0.6 * (y / H) - 1.0 * hh + (soilN(x + 400, y) - 0.5) * 0.08, 0, 1);
      let m = 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + D8[k][0], ny = y + D8[k][1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        m = Math.max(m, Math.abs(hh - Math.max(0, h[ny * W + nx])));
      }
      slope[i] = m;
    }
  }

  const seaD = bfs(i => !land[i], i => land[i], 12);                 // tiles inland from the sea
  const waterD = bfs(i => river[i] || lake[i], i => land[i], 10);    // tiles from a river or lake
  const landD = bfs(i => land[i], i => !land[i], 14);                // sea tiles out from the shore

  // Wet ground and soil.
  const wet = new Float32Array(N), fert = new Float32Array(N), terrain = new Uint8Array(N);
  const hs = boxAvg(h.map(v => Math.max(0, v)), 6);
  for (let i = 0; i < N; i++) {
    if (!land[i]) { terrain[i] = T.SEA; continue; }
    if (lake[i]) { terrain[i] = T.LAKE; continue; }
    const x = i % W, y = (i / W) | 0, hh = h[i];
    wet[i] = rain[i] * 0.7 + (hh < 0.07 ? 0.14 : 0) + fenM[i] * 0.38 + (wetN(x, y) - 0.5) * 0.6 + (waterD[i] <= 2 && hh < 0.08 ? 0.1 : 0)
      + (isle[i] === 2 && sMax[i] > 0.3 ? 0.3 : 0) - slope[i] * 10;
    const bog = hh < 0.11 && slope[i] < 0.018 && wet[i] > 0.66 && seaD[i] > 1;
    let f = 0.9 - 1.25 * Math.max(0, hh - 0.04) - 7 * slope[i];
    if (waterD[i] <= 4) f += 0.2 * (1 - waterD[i] / 5);
    f *= 0.5 + 0.5 * warm[i];
    f += (0.5 - rain[i]) * 0.3;
    f += (soilN(x, y) - 0.5) * 0.2;
    if (bog) f = 0.1 + (soilN(x, y) - 0.5) * 0.06;
    if (seaD[i] === 1 && hh < 0.03) f *= 0.65;
    fert[i] = clamp(f, 0, 1);
    if (bog) terrain[i] = T.BOG;
    else if (seaD[i] === 1 && hh < 0.035 && slope[i] < 0.02) terrain[i] = T.SAND;
    else if (hh > 0.5 || (hh > 0.36 && tE[i] < 0.3 && isle[i] === 1)) terrain[i] = T.HIGH;
    else if (hh > 0.26 && rain[i] > 0.4) terrain[i] = T.MOOR;
    else terrain[i] = T.PLAIN;
  }

  // Regions, read off the land, then cleaned so each is one piece.
  const comp = components(i => land[i]);
  const ids = comp.sizes.map((n, id) => ({ id, n })).slice(1).sort((a, b) => b.n - a.n);
  const eastId = ids[0]?.id, westId = ids[1]?.id;
  let region = new Int8Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    if (!land[i]) continue;
    const x = i % W, y = (i / W) | 0, rn = (regN(x, y) - 0.5);
    if (comp.label[i] === westId) region[i] = sMax[i] > 0.36 + rn * 0.1 ? 5 : 6;
    else if (comp.label[i] === eastId) {
      const t = tE[i], u = uE[i];
      if (t < 0.29 + rn * 0.08) region[i] = 4;
      else if (fenM[i] > 0.3 + rn * 0.2) region[i] = 1;
      else if (t > 0.63 + rn * 0.08) region[i] = hs[i] > 0.3 ? 3 : 0;
      else region[i] = hs[i] > 0.22 + rn * 0.06 ? 3 : 2;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = Int8Array.from(region);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (region[i] < 0) continue;
      const c = new Int16Array(8);
      for (let yy = Math.max(0, y - 2); yy <= Math.min(H - 1, y + 2); yy++)
        for (let xx = Math.max(0, x - 2); xx <= Math.min(W - 1, x + 2); xx++) { const r = region[yy * W + xx]; if (r >= 0) c[r]++; }
      let best = region[i]; for (let r = 0; r < 7; r++) if (c[r] > c[best]) best = r;
      next[i] = best;
    }
    region = next;
  }
  for (let r = 0; r < 7; r++) {
    const rc = components(i => region[i] === r);
    let big = 0; for (let id = 1; id < rc.sizes.length; id++) if (rc.sizes[id] > (rc.sizes[big] || 0)) big = id;
    for (let i = 0; i < N; i++) if (rc.label[i] && rc.label[i] !== big) region[i] = -1;
  }
  { // unassigned land (islets, stray bits) takes the nearest region, across sea if need be
    const q = new Int32Array(N), seen = new Uint8Array(N), reg = Int8Array.from(region); let qh = 0, qt = 0;
    for (let i = 0; i < N; i++) if (reg[i] >= 0) { seen[i] = 1; q[qt++] = i; }
    while (qh < qt) {
      const i = q[qh++], x = i % W, y = (i / W) | 0;
      for (let k = 0; k < 4; k++) {
        const nx = x + D8[k][0], ny = y + D8[k][1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx; if (seen[j]) continue;
        seen[j] = 1; reg[j] = reg[i]; q[qt++] = j;
      }
    }
    for (let i = 0; i < N; i++) if (land[i] && region[i] < 0) region[i] = reg[i];
  }

  // Woods: thick in the middle woods, thin on moor, bog and the far north.
  const BIAS = [0.0, -0.22, 0.38, -0.12, -0.3, -0.45, -0.15];
  const forest = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (!land[i] || lake[i] || terrain[i] === T.SAND || terrain[i] === T.BOG) continue;
    const x = i % W, y = (i / W) | 0;
    const c = (woodsN(x, y) - 0.5) * 2.4 + 0.42 + BIAS[region[i]] - Math.max(0, h[i] - 0.3) * 1.6
      - (terrain[i] === T.BOG ? 0.5 : 0) - (seaD[i] <= 1 ? 0.25 : 0) - (1 - warm[i]) * 0.25;
    forest[i] = c > 0.68 ? 2 : c > 0.5 ? 1 : 0;
  }

  // Deposits: small clusters, placed where the rock and water put them.
  const deposit = new Uint8Array(N), clusters = [];
  const near = (i, r, test) => {
    const x = i % W, y = (i / W) | 0;
    for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
      for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) if (test(yy * W + xx)) return true;
    return false;
  };
  const sheltered = i => { let s = 0; const x = i % W, y = (i / W) | 0;
    for (let yy = y - 4; yy <= y + 4; yy++) for (let xx = x - 4; xx <= x + 4; xx++)
      if (xx >= 0 && yy >= 0 && xx < W && yy < H && !land[yy * W + xx]) s++;
    return s >= 6 && s <= 32; };
  const ok = i => land[i] && !lake[i] && !deposit[i];
  const place = (kind, cand, count, lo, hi, spacing) => {
    const list = [];
    for (let i = 0; i < N; i++) if (ok(i) && cand(i)) list.push(i);
    const centres = [];
    for (let tries = 0; centres.length < count && tries < 300 && list.length; tries++) {
      const c = list[Math.floor(rng() * list.length)];
      if (deposit[c]) continue;
      const cx = c % W, cy = (c / W) | 0;
      if (centres.some(o => Math.hypot(o % W - cx, ((o / W) | 0) - cy) < spacing)) continue;
      centres.push(c);
      const size = rng.int(lo, hi), got = [c]; deposit[c] = kind;
      for (let g = 0; g < size * 6 && got.length < size; g++) {
        const from = got[Math.floor(rng() * got.length)], [ddx, ddy] = D8[Math.floor(rng() * 8)];
        const nx = from % W + ddx, ny = ((from / W) | 0) + ddy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (ok(j) && (cand(j) || rng() < 0.25)) { deposit[j] = kind; got.push(j); }
      }
      clusters.push({ kind: DEPOSIT_KINDS[kind], x: cx, y: cy, tiles: got.length, cells: got });
    }
  };
  place(3, i => region[i] === 4 && h[i] > 0.3, 4, 4, 8, 14);                                         // iron rock
  place(2, i => (region[i] === 3 || region[i] === 6 || region[i] === 2) && h[i] > 0.22 && h[i] < 0.62
    && slope[i] > 0.008 && rockN(i % W, (i / W) | 0) > 0.62, rng.int(3, 5), 3, 6, 30);                  // copper
  place(1, i => (h[i] > 0.36 && slope[i] > 0.01) || (seaD[i] === 1 && h[i] > 0.16 && slope[i] > 0.02), 16, 5, 11, 12); // stone
  place(4, i => terrain[i] === T.BOG || (wet[i] > 0.6 && h[i] < 0.08), 8, 3, 7, 16);                // bog iron
  place(5, i => waterD[i] <= 2 && h[i] < 0.22 && slope[i] < 0.02 && terrain[i] !== T.BOG, 10, 4, 9, 16); // clay
  place(6, i => seaD[i] === 1 && h[i] < 0.07 && slope[i] < 0.02 && warm[i] > 0.42 && sheltered(i), 5, 3, 6, 18); // salt
  place(7, i => terrain[i] === T.BOG || (terrain[i] === T.MOOR && rain[i] > 0.5), 10, 6, 14, 14);      // peat

  // Regions list with names.
  const nextName = namer(rng);
  const regions = [];
  for (let r = 0; r < 7; r++) {
    let n = 0, sx = 0, sy = 0;
    for (let i = 0; i < N; i++) if (region[i] === r && land[i]) { n++; sx += i % W; sy += (i / W) | 0; }
    if (!n) continue;
    // label spot: well inside the region, near its middle
    const lx = sx / n, ly = sy / n; let best = -1, bd = -1e9;
    for (let i = 0; i < N; i += 2) if (region[i] === r && land[i]) {
      const x = i % W, y = (i / W) | 0; let same = 0;
      for (let yy = y - 6; yy <= y + 6; yy += 2) for (let xx = x - 9; xx <= x + 9; xx += 3)
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && region[yy * W + xx] === r && land[yy * W + xx]) same++;
      const sc = same - Math.hypot(x - lx, y - ly) * 0.15;
      if (sc > bd) { bd = sc; best = i; }
    }
    regions.push({ id: r, kind: REGION_KINDS[r].key, label: REGION_KINDS[r].label, name: nextName(), tiles: n, x: best % W, y: (best / W) | 0 });
  }

  // Settlement sites: good food (soil or fish), by water, spread apart.
  const fertAvg = boxAvg(fert, 4);
  const fishAvg = boxAvg(Float32Array.from(landD, (d, i) => (!land[i] && d <= 3) || lake[i] ? 1 : 0), 5);   // sea by the shore, and lakes
  const grazeAvg = boxAvg(Float32Array.from(terrain, (t, i) => !forest[i] && (t === T.MOOR || t === T.BOG || (t === T.PLAIN && fert[i] <= 0.45)) ? 1 : 0), 5);
  const woodAvg = boxAvg(Float32Array.from(forest, v => v ? 1 : 0), 5);
  const score = new Float32Array(N).fill(-9);
  for (let i = 0; i < N; i++) {
    if (!land[i] || lake[i] || deposit[i] || terrain[i] === T.BOG || terrain[i] === T.HIGH) continue;
    const byWater = waterD[i] <= 2 || seaD[i] <= 2;
    if (!byWater || seaD[i] < 1) continue;
    // Folk settle where they can live, not only on good soil: by fields, by fishing water, by grazing or in the woods.
    const live = Math.max(fertAvg[i], fishAvg[i] * 0.9 + 0.15, grazeAvg[i] * 0.7, woodAvg[i] * 0.65);
    score[i] = live + (seaD[i] <= 2 ? 0.15 : 0) + (waterD[i] <= 1 ? 0.1 : 0) - slope[i] * 6 - Math.max(0, h[i] - 0.3);
  }
  const cand = [];
  for (let i = 0; i < N; i++) if (score[i] > -9) cand.push(i);
  cand.sort((a, b) => score[b] - score[a] || a - b);
  const sites = [];
  const farFrom = (i, sp) => sites.every(s => Math.hypot(s.x - i % W, s.y - ((i / W) | 0)) >= sp);
  const addSite = i => sites.push({ x: i % W, y: (i / W) | 0, region: region[i] });
  // Every region gets villages of its own first, one more for each stretch of its land, far apart;
  // so moor, fen and woods are never empty.
  const regTiles = new Int32Array(7); for (let i = 0; i < N; i++) if (land[i] && region[i] >= 0) regTiles[region[i]]++;
  for (let r = 0; r < 7; r++) for (let k = 1 + Math.floor(regTiles[r] / REGION_PER_VILLAGE); k > 0; k--) {
    const i = cand.find(i => region[i] === r && farFrom(i, SITE_GAP)); if (i === undefined) break; addSite(i);
  }
  // Then every other stretch of ground folk could live on; the number of villages follows the land (12 to 20).
  // Rich lowland holds villages close together; poor land (moor, fen, woods, fishing shores) keeps them far apart.
  const gapAt = i => SITE_GAP_RICH + (SITE_GAP - SITE_GAP_RICH) * (1 - sstep(0.5, 0.78, fertAvg[i]));
  for (const i of cand) { if (sites.length >= SITES_MAX) break; if (score[i] >= SITE_GOOD && farFrom(i, gapAt(i))) addSite(i); }
  for (let sp = SITE_GAP - 2; sp >= 16 && sites.length < SITES_MIN; sp -= 2)
    for (const i of cand) { if (sites.length >= SITES_MIN) break; if (farFrom(i, sp)) addSite(i); }
  for (const s of sites) {
    let n = 0, f = 0, wood = 0, sea = 0, rough = 0, crafts = 0;
    for (let yy = s.y - 6; yy <= s.y + 6; yy++) for (let xx = s.x - 6; xx <= s.x + 6; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = yy * W + xx; n++;
      if (!land[j]) { sea++; continue; }
      f += fert[j]; if (forest[j]) wood++;
      if (terrain[j] === T.MOOR || terrain[j] === T.HIGH || terrain[j] === T.BOG) rough++;
    }
    for (let yy = s.y - 9; yy <= s.y + 9; yy++) for (let xx = s.x - 9; xx <= s.x + 9; xx++) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const d = deposit[yy * W + xx]; if (d === 2 || d === 3) crafts++;
    }
    const lt = n - sea; f /= Math.max(1, lt);
    s.leaning = sea / n > 0.28 && f < 0.62 ? 'fish' : crafts > 2 ? 'crafts' : f > 0.6 ? 'farm'
      : wood / Math.max(1, lt) > 0.35 ? 'wood' : rough / Math.max(1, lt) > 0.2 || s.region >= 5 ? 'herd' : 'farm';
    s.name = nextName();
  }

  // Spare sites: good empty ground away from every village, for daughter villages later.
  // Named by a namer of their own, so nothing above draws differently.
  const spare = [], spareName = namer(makeRng(seed * 7919 + 101), [...regions.map(r => r.name), ...sites.map(s => s.name)]);
  for (const i of cand) {
    if (spare.length >= SPARE_MAX) break;
    if (score[i] < SPARE_GOOD || !farFrom(i, SPARE_GAP)) continue;
    const x = i % W, y = (i / W) | 0;
    if (spare.some(s => Math.hypot(s.x - x, s.y - y) < SPARE_GAP)) continue;
    spare.push({ x, y, region: region[i], score: Math.round(score[i] * 1000) / 1000, name: spareName() });
  }

  return {
    W, H, seed, h, land, lake, isle, rain, warm, slope, flow, parent, river, fert, wet, terrain, forest,
    deposit, clusters, region, regions, sites, spare, seaD, landD, waterD, lochs: lochs.length,
  };
}
