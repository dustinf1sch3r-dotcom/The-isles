// Ways between villages on the region map: roads worked out over the land (ground, woods, hills, fords over rivers,
// passes over the high ground) and, where the walk is too long, boats over the sea. No DOM; runs under node.
import { W, H, T } from './gen.js';
import { makeRng } from '../rand.js';

export const PLAIN = 1;            // cost of a plain tile on foot; every other cost is in plain tiles
export const SAND = 1.2;           // loose sand by the shore
export const WOODS = 1.5;          // woods (forest > 0.5) multiply the ground beneath
export const MOOR = 2;             // rough moor
export const BOG = 3;              // wet ground
export const HIGH = 3;             // bare high ground
export const STEEP = 0.1;          // slope above this is crag, never walked (the steepest ~3% of land)
export const FORD_FLOW = 450;      // rivers draining more than this have no ford (about 4x RIVER_FLOW): the way goes upstream
export const FORD_COST = 2;        // a crossing adds this
export const PASS_H = 0.3;         // ground above this height on a road is a pass (the moor and high ground band)
export const TRODDEN = 0.35;        // ground an earlier track already treads costs this share: later ways join and share it
export const DAY_TILES = 10;       // plain tiles walked in a day
export const ROAD_DAYS = 14;       // the furthest a village is reached by road (over 10 days a run takes two seasons)
export const NEAR_DAYS = 9;        // a first neighbour is chosen from those this near (by road or boat)
export const SEA_DAYS = 5;         // the furthest a village is reached by boat (about the old straight-line reach of 80 tiles)
export const BOAT_TILES = 30;      // sea tiles rowed or sailed in a day
export const OPEN_SEA = 8;         // sea tiles further than this from land are open water and count double
export const LOAD_DAYS = 1;        // a day to load and unload a boat
const SHORE_REACH = 10;            // how far from a village its boats may put out (as far as sites.js counts it a sea village)
const HOME_REACH = 2;              // folk always have a way out of their own village: crags and big rivers this near are passable
const SHARE_NAME = 3;              // crossings this close share one name

const FORD_WORDS = ['Hart', 'Ash', 'Bram', 'Hol', 'Wal', 'Ald', 'Sal', 'Thet', 'Sedge', 'Cran', 'Dur', 'Ell',
  'Ham', 'Lang', 'Mel', 'Red', 'Sha', 'Ose', 'Wint', 'Burn', 'Hen', 'Lid', 'Bry', 'Wil', 'Kin', 'Mar', 'Brom'];
const PASS_WORDS = ['Grey', 'Wolf', 'Raven', 'Black', 'Cold', 'Stag', 'Hawk', 'Thorn', 'Wind', 'Crow', 'Red', 'High',
  'Ewe', 'Ling', 'Scar', 'Hollin', 'Rook', 'Fox', 'Kite', 'Eagle', 'Moss', 'Hare'];
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

const N = W * H;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
const SQ2 = Math.SQRT2;

function makeHeap(n) {
  const k = new Float64Array(n), v = new Int32Array(n);
  let size = 0;
  return {
    get size() { return size; },
    clear() { size = 0; },
    push(key, val) {
      let i = size++;
      while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
      k[i] = key; v[i] = val;
    },
    topKey() { return k[0]; },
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

// Cost of stepping onto each land tile on foot (Infinity: no way).
function groundCosts(g, more = []) {
  const c = new Float32Array(N), home = new Uint8Array(N);
  for (const s of [...g.sites, ...more]) for (let y = s.y - HOME_REACH; y <= s.y + HOME_REACH; y++) for (let x = s.x - HOME_REACH; x <= s.x + HOME_REACH; x++)
    if (x >= 0 && y >= 0 && x < W && y < H) home[y * W + x] = 1;
  for (let i = 0; i < N; i++) {
    if (!g.land[i] || g.lake[i]) { c[i] = Infinity; continue; }
    const t = g.terrain[i];
    let k = t === T.SAND ? SAND : t === T.MOOR ? MOOR : t === T.BOG ? BOG : t === T.HIGH ? HIGH : PLAIN;
    if (g.slope[i] > STEEP || (g.river[i] && g.flow[i] > FORD_FLOW)) {
      if (!home[i]) { c[i] = Infinity; continue; }
      k = Math.max(k, HIGH);   // the village's own path down the crag, or its own crossing of the big river
    }
    if (g.forest[i] > 0.5) k *= WOODS;
    c[i] = k;
  }
  return c;
}

// One bounded search from `src` tiles; returns dist and prev, touched only where reached.
function search(srcs, cost, limit, dist, prev, heap, stamp, mark, river) {
  heap.clear();
  for (const s of srcs) { dist[s] = 0; prev[s] = -1; mark[s] = stamp; heap.push(0, s); }
  while (heap.size) {
    const d = heap.topKey(), i = heap.pop();
    if (d > dist[i]) continue;
    if (d > limit) break;
    const x = i % W, y = (i / W) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      let c = cost(j);
      if (c === Infinity) continue;
      if (k >= 4) {   // no slipping between two corners: both sides must be open, and no river on either
        const a = y * W + nx, b = ny * W + x;
        if (cost(a) === Infinity || cost(b) === Infinity) continue;
        if (river && (river[a] || river[b]) && !(river[i] && river[j])) continue;
        c *= SQ2;
      }
      if (river && river[j] && !river[i]) c += FORD_COST;
      const nd = d + c;
      if (mark[j] !== stamp || nd < dist[j]) { mark[j] = stamp; dist[j] = nd; prev[j] = i; heap.push(nd, j); }
    }
  }
}

function trace(prev, j) { const p = []; for (let i = j; i !== -1; i = prev[i]) p.push(i); return p.reverse(); }

function thin(path) {
  const pts = [];
  for (let k = 0; k < path.length; k++) if (k % 3 === 0 || k === path.length - 1) pts.push([path[k] % W, (path[k] / W) | 0]);
  return pts;
}

// Fords where a path enters a river (not at either end), and the pass at its highest point over PASS_H.
function fordsOn(g, path, nameAt) {
  const fords = [];
  for (let k = 0; k < path.length; k++) {
    if (!g.river[path[k]] || (k > 0 && g.river[path[k - 1]])) continue;
    let e = k; while (e + 1 < path.length && g.river[path[e + 1]]) e++;
    if (k === 0 || e === path.length - 1) continue;   // a village by its own river does not ford it
    const m = path[(k + e) >> 1], x = m % W, y = (m / W) | 0;
    fords.push({ x, y, name: nameAt(x, y, 'ford') });
  }
  return fords;
}
function passOn(g, path, nameAt) {
  let top = -1;
  for (const i of path) if (top < 0 || g.h[i] > g.h[top]) top = i;
  return g.h[top] > PASS_H ? { x: top % W, y: (top / W) | 0, name: nameAt(top % W, (top / W) | 0, 'pass') } : null;
}
// Days of a path by the ground itself (cost fn per tile, ends cheaper), fords added.
function pathCost(g, path, land, ends) {
  let c = 0;
  for (let k = 1; k < path.length; k++) {
    const i = path[k], q = path[k - 1], diag = i % W !== q % W && ((i / W) | 0) !== ((q / W) | 0);
    c += (ends.has(i) ? Math.min(land[i], HIGH) : land[i]) * (diag ? Math.SQRT2 : 1) + (g.river[i] && !g.river[q] ? FORD_COST : 0);
  }
  return c;
}
const seaCost = (g, j) => g.land[j] ? Infinity : g.landD[j] > OPEN_SEA ? 2 : 1;
function seaPathCost(g, path) {
  let c = 0;
  for (let k = 1; k < path.length; k++) { const i = path[k], q = path[k - 1]; c += seaCost(g, i) * (i % W !== q % W && ((i / W) | 0) !== ((q / W) | 0) ? Math.SQRT2 : 1); }
  return c;
}
function shoreOf(g, s) {   // sea tiles a village's boats may put out from
  const out = [];
  for (let y = s.y - SHORE_REACH; y <= s.y + SHORE_REACH; y++) for (let x = s.x - SHORE_REACH; x <= s.x + SHORE_REACH; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = y * W + x;
    if (!g.land[i] && Math.hypot(x - s.x, y - s.y) <= SHORE_REACH + 0.5) out.push(i);
  }
  return out;
}

export function waysOf(g) {
  if (g._ways) return g._ways;
  const S = g.sites, land = groundCosts(g);
  const dist = new Float64Array(N), prev = new Int32Array(N), mark = new Int32Array(N), heap = makeHeap(N * 8);
  let stamp = 0;
  const rng = makeRng(g.seed * 613 + 29);
  const taken = new Set(S.map(s => s.name)), named = [];
  const nameAt = (x, y, kind) => {
    const old = named.find(q => q.kind === kind && Math.abs(q.x - x) <= SHARE_NAME && Math.abs(q.y - y) <= SHARE_NAME);
    if (old) return old.name;
    let name = null;
    for (let n = 0; n < 60 && !name; n++) {
      const w = rng.pick(kind === 'ford' ? FORD_WORDS : PASS_WORDS);
      const c = kind === 'ford' ? w + 'ford' : rng.chance(0.5) ? w + ' Gap' : `the pass at ${w}fell`;
      if (!taken.has(c)) name = c;
    }
    name = name || (kind === 'ford' ? 'the ford' : 'the pass');
    taken.add(name); named.push({ kind, x, y, name });
    return name;
  };

  const ways = [], byPair = new Map(), roadOnly = new Map();   // roadOnly: the road where boats are quicker
  const key = (a, b) => a < b ? a * 1000 + b : b * 1000 + a;
  const at = s => s.y * W + s.x;

  // Roads: one search per village over the land.
  const roadLimit = (ROAD_DAYS + 0.5) * DAY_TILES;
  // Villages are taken from the middle of the land outward, and each track laid makes its ground cheaper for the
  // next, so ways join the tracks already there instead of running beside them.
  const trod = new Uint8Array(N), ends = new Set(S.map(at));
  const cost = j => (ends.has(j) ? Math.min(land[j], HIGH) : land[j]) * (trod[j] ? TRODDEN : 1);
  const mx = S.reduce((t, s) => t + s.x, 0) / S.length, my = S.reduce((t, s) => t + s.y, 0) / S.length;
  const order = S.map((s, i) => i).sort((p, q) => Math.hypot(S[p].x - mx, S[p].y - my) - Math.hypot(S[q].x - mx, S[q].y - my) || p - q);
  const done = new Set();
  for (const a of order) {
    const home = at(S[a]);
    done.add(a);
    search([home], cost, roadLimit, dist, prev, heap, ++stamp, mark, g.river);
    // nearest first, so a far way can follow the near ones out
    const targets = S.map((s, b) => b).filter(b => !done.has(b) && mark[at(S[b])] === stamp && dist[at(S[b])] <= roadLimit)
      .sort((p, q) => dist[at(S[p])] - dist[at(S[q])]);
    const paths = targets.map(b => [b, trace(prev, at(S[b])), dist[at(S[b])]]);
    for (const [b, path] of paths) {
      for (const i of path) trod[i] = 1;
      // its days by the ground itself (the shared track only chose the line; wear speeds it later, in trade.js)
      const c = pathCost(g, path, land, ends);
      if (c > roadLimit) continue;
      const fords = fordsOn(g, path, nameAt), pass = passOn(g, path, nameAt);
      const w = { a, b, by: 'road', days: Math.max(1, Math.round(c / DAY_TILES)), cost: Math.round(c * 10) / 10, pts: thin(path), fords, pass };
      ways.push(w); byPair.set(key(a, b), w);
    }
  }

  // Boats: from the shore near each sea village, over the sea.
  const sea = j => seaCost(g, j);
  const seaLimit = (SEA_DAYS + 0.5 - LOAD_DAYS) * BOAT_TILES;
  const shores = S.map(s => s.sea !== false ? shoreOf(g, s) : []), lane = new Uint8Array(N);   // lanes boats already keep to
  for (let a = 0; a < S.length; a++) {
    if (!shores[a].length) continue;
    search(shores[a], j => sea(j) * (lane[j] ? TRODDEN : 1), seaLimit, dist, prev, heap, ++stamp, mark, null);
    for (let b = a + 1; b < S.length; b++) {
      if (!shores[b].length) continue;
      let best = -1;
      for (const j of shores[b]) if (mark[j] === stamp && (best < 0 || dist[j] < dist[best])) best = j;
      if (best < 0 || dist[best] > seaLimit) continue;
      const path = trace(prev, best);
      const c = seaPathCost(g, path);   // days by the sea itself, as for roads
      if (c > seaLimit) continue;
      const pts = [[S[a].x, S[a].y], ...thin(path), [S[b].x, S[b].y]];
      const w = { a, b, by: 'sea', days: Math.max(1, Math.round(c / BOAT_TILES + LOAD_DAYS)), cost: Math.round(c * 10) / 10, pts, fords: [], pass: null };
      const road = byPair.get(key(a, b));
      if (road && road.days <= w.days) continue;   // boats only where they are quicker than the road
      if (road) roadOnly.set(key(a, b), road);
      if (road) ways[ways.indexOf(road)] = w; else ways.push(w);
      for (const i of path) lane[i] = 1;
      byPair.set(key(a, b), w);
    }
  }
  const res = { list: ways, byPair, roadOnly, key, trod, lane, named, taken };
  if (S.every(s => s.sea !== undefined)) g._ways = res;   // boats need profileSites' sea flags: cache only once they are set
  return res;
}

// The ways from spare site k (g.spare[k]) to every site and every other spare, by the same rules as waysOf over
// its tracks and lanes (they cost TRODDEN). Nothing of waysOf changes: new crossings are named from an rng of
// their own seeded by the spot, unless a named one of the kind is within SHARE_NAME.
export function spareWays(g, k) {
  g._spare = g._spare || [];
  if (g._spare[k]) return g._spare[k];
  const res = waysOf(g), S = g.sites, P = g.spare, me = P[k];
  if (!g._spareLand) g._spareLand = groundCosts(g, P);   // every spare has its own way out, as a village does
  const land = g._spareLand, at = s => s.y * W + s.x;
  const ends = new Set([...S, ...P].map(at));
  const nameAt = (x, y, kind) => {
    const old = res.named.find(q => q.kind === kind && Math.abs(q.x - x) <= SHARE_NAME && Math.abs(q.y - y) <= SHARE_NAME);
    if (old) return old.name;
    const rng = makeRng(g.seed * 7717 + x * 307 + y * 17 + 3);
    for (let n = 0; n < 60; n++) {
      const w = rng.pick(kind === 'ford' ? FORD_WORDS : PASS_WORDS);
      const c = kind === 'ford' ? w + 'ford' : rng.chance(0.5) ? w + ' Gap' : `the pass at ${w}fell`;
      if (!res.taken.has(c) && !P.some(p => p.name === c)) return c;
    }
    return kind === 'ford' ? 'the ford' : 'the pass';
  };
  const targets = [...S.map((s, j) => ({ to: { site: j }, s })), ...P.map((s, j) => ({ to: { spare: j }, s })).filter((t, j) => j !== k)];
  const dist = new Float64Array(N), prev = new Int32Array(N), mark = new Int32Array(N), heap = makeHeap(N * 8);
  const out = [];
  // By road.
  const roadLimit = (ROAD_DAYS + 0.5) * DAY_TILES;
  search([at(me)], j => (ends.has(j) ? Math.min(land[j], HIGH) : land[j]) * (res.trod[j] ? TRODDEN : 1), roadLimit, dist, prev, heap, 1, mark, g.river);
  const roads = new Map();
  for (const t of targets) {
    const e = at(t.s);
    if (mark[e] !== 1 || dist[e] > roadLimit) continue;
    const path = trace(prev, e), c = pathCost(g, path, land, ends);
    if (c > roadLimit) continue;
    const w = { to: t.to, by: 'road', days: Math.max(1, Math.round(c / DAY_TILES)), cost: Math.round(c * 10) / 10, pts: thin(path),
      fords: fordsOn(g, path, nameAt), pass: passOn(g, path, nameAt), road: null };
    roads.set(t, w); out.push(w);
  }
  // By sea, where quicker than the road.
  if (me.sea) {
    const seaLimit = (SEA_DAYS + 0.5 - LOAD_DAYS) * BOAT_TILES;
    search(shoreOf(g, me), j => seaCost(g, j) * (res.lane[j] ? TRODDEN : 1), seaLimit, dist, prev, heap, 2, mark, null);
    for (const t of targets) {
      if (!t.s.sea) continue;
      let best = -1;
      for (const j of shoreOf(g, t.s)) if (mark[j] === 2 && (best < 0 || dist[j] < dist[best])) best = j;
      if (best < 0 || dist[best] > seaLimit) continue;
      const path = trace(prev, best), c = seaPathCost(g, path);
      if (c > seaLimit) continue;
      const days = Math.max(1, Math.round(c / BOAT_TILES + LOAD_DAYS)), road = roads.get(t);
      if (road && road.days <= days) continue;
      const w = { to: t.to, by: 'sea', days, cost: Math.round(c * 10) / 10, pts: [[me.x, me.y], ...thin(path), [t.s.x, t.s.y]], fords: [], pass: null, road: road || null };
      if (road) out[out.indexOf(road)] = w; else out.push(w);
    }
  }
  return g._spare[k] = out;
}

// The way from site a to site b (pts run from a), or null. sea false: only a road.
export function wayBetween(g, a, b, sea = true) {
  const ws = waysOf(g), k = ws.key(a, b);
  let w = ws.byPair.get(k);
  if (w && !sea && w.by === 'sea') w = ws.roadOnly.get(k);
  if (!w) return null;
  return w.a === a ? w : { ...w, a, b: w.a, pts: w.pts.slice().reverse() };
}

const num = n => NUMBERS[n] || String(n);

// Plain words for a way: "four days' walk, over Hartford and through Grey Gap", "two days by boat".
export function wordsFor(way) {
  const d = way.days === 1 ? 'a day' : `${num(way.days)} days`;
  if (way.by === 'sea') return `${d} by boat`;
  const bits = [];
  if (way.fords.length) bits.push('over ' + [...new Set(way.fords.map(f => f.name))].join(' and '));
  if (way.pass) bits.push((way.pass.name.startsWith('the pass') ? 'by ' : 'through ') + way.pass.name);
  return `${way.days === 1 ? "a day's" : `${num(way.days)} days'`} walk${bits.length ? ', ' + bits.join(' and ') : ''}`;
}

// A scout's way on foot from region tile `from` [x, y] to `to` [x, y], by the roads' ground and river rule (no boats).
// Returns { pts (thinned), cells (every tile walked, as indices), days, end: [x, y] } or { why: 'far' | 'none' }.
// A target on water ends at the nearest land walked within 3 tiles of it.
export function footPath(g, from, to) {
  if (!g._footLand) g._footLand = groundCosts(g);
  const land = g._footLand, at = (x, y) => y * W + x, home = at(from[0], from[1]);
  const cost = j => j === home ? Math.min(land[j], HIGH) : land[j];
  const dist = new Float64Array(N), prev = new Int32Array(N), mark = new Int32Array(N), heap = makeHeap(N * 8);
  const limit = (ROAD_DAYS + 0.5) * DAY_TILES;
  const best = stamp => {
    let b = -1;
    for (let r = 0; r <= 3 && b < 0; r++) for (let y = to[1] - r; y <= to[1] + r; y++) for (let x = to[0] - r; x <= to[0] + r; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const j = at(x, y);
      if (mark[j] === stamp && (b < 0 || dist[j] < dist[b])) b = j;
    }
    return b;
  };
  search([home], cost, limit * 2.5, dist, prev, heap, 1, mark, g.river);
  const e = best(1);
  if (e < 0) return { why: 'none' };
  if (dist[e] > limit) return { why: 'far' };
  const cells = trace(prev, e);
  return { pts: thin(cells), cells, days: Math.max(1, Math.round(dist[e] / DAY_TILES)), end: [e % W, (e / W) | 0] };
}
