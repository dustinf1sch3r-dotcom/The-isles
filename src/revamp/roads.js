// Ways over the 384 home region (no DOM): the step cost of a tile, A* on the tile grid (the headman's walks,
// revamp.js) and the road from home to each of our satellites (Dustin 2026-12-05): from the end of home's main road
// that points its way, over the land (no sea, lakes or crags; rivers forded; easy ground first) to the end of the
// satellite's own track, rounded off as tracks.js lays a track. Kept on the satellite as s.road (home map data px),
// so it is saved and the same every time. It wears in with the porters' loads (s.trod, satellites.js): roadLook.
import { smoothLine } from '../tracks.js';

export const RTILE = 16, ROFF = 144;   // data px a tile; the home map's 96 starts ROFF tiles into the 384
const SEA = 1, LAKE = 2, RIVER = 3;
// the cost of a step onto a tile (Infinity: never): sea, lakes and crags shut; rivers forded slowly
export const landCost = grid => i => { const w = grid.wk[i]; if (w === SEA || w === LAKE) return Infinity; if (w === RIVER) return 4; const r = grid.gr[i];
  return r === 4 ? Infinity : r === 1 ? 1.6 : r === 3 ? 2.2 : r === 2 ? 1.3 : 1; };

// A* on an N x N tile grid, eight ways (no cutting corners past shut tiles): tile indices from the start (left out)
// to the goal, or null
export function findPath(N, cost, su, sv, gu, gv) {
  const idx = (u, v) => v * N + u;
  const n = N * N, gs = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), shut = new Uint8Array(n);
  const heap = [], push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const H = (u, v) => { const a = Math.abs(u - gu), b = Math.abs(v - gv); return Math.max(a, b) + 0.414 * Math.min(a, b); };
  const s0 = idx(su, sv), goal = idx(gu, gv); gs[s0] = 0; push(H(su, sv), s0);
  while (heap.length) {
    const [, i] = pop(); if (shut[i]) continue; shut[i] = 1;
    if (i === goal) break;
    const u = i % N, v = (i / N) | 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if (!a && !b) continue; const uu = u + a, vv = v + b; if (uu < 0 || vv < 0 || uu >= N || vv >= N) continue;
      const j = idx(uu, vv), c = cost(j); if (c === Infinity || shut[j]) continue;
      if (a && b && (cost(idx(u + a, v)) === Infinity || cost(idx(u, v + b)) === Infinity)) continue;
      const ng = gs[i] + c * (a && b ? 1.414 : 1);
      if (ng < gs[j]) { gs[j] = ng; from[j] = i; push(ng + H(uu, vv), j); }
    }
  }
  if (from[goal] < 0 && goal !== s0) return null;
  const out = []; for (let i = goal; i !== s0 && i >= 0; i = from[i]) out.push(i); return out.reverse();
}

const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const tileOf = ([x, y]) => [Math.floor(x / RTILE) + ROFF, Math.floor(y / RTILE) + ROFF];

// grid {N, wk, gr}; ends: home's main roads' tails, each outward to its end [[[x, y]]] (data px); village [x, y] home's heart;
// track: the satellite's track from where its ground fades out to its end, outward [[x, y]] (data px).
// Returns the road [[x, y]] from home's road end to the satellite's track (and on along it), or null.
export function satRoute(grid, ends, village, track) {
  if (!ends.length || !track.length) return null;
  const N = grid.N, cost = landCost(grid), to = track[track.length - 1];
  const ang = p => Math.atan2(p[1] - village[1], p[0] - village[0]), want = ang(to);
  const off = p => Math.abs(((ang(p) - want + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  const tail = ends.reduce((b, e) => (off(e[e.length - 1]) < off(b[b.length - 1]) - 1e-9 ? e : b), ends[0]), start = tail[tail.length - 1];
  const clampT = ([u, v]) => [Math.max(0, Math.min(N - 1, u)), Math.max(0, Math.min(N - 1, v))];
  let [gu, gv] = clampT(tileOf(to));
  if (cost(gv * N + gu) === Infinity) {   // the goal itself shut: the nearest open tile round it
    let best = null;
    for (let r = 1; r <= 8 && !best; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const u = gu + a, v = gv + b; if (!best && u >= 0 && v >= 0 && u < N && v < N && cost(v * N + u) < Infinity) best = [u, v];
    }
    if (!best) return null; [gu, gv] = best;
  }
  const [su, sv] = clampT(tileOf(start));
  const path = findPath(N, cost, su, sv, gu, gv); if (!path) return null;
  // tile centres nudged a little off the grid, from home's road end to the track's end, then on in along the track
  const pts = tail.slice();
  for (const t of path.slice(0, -1)) pts.push([(t % N - ROFF + 0.5 + (hash(t, 1) - 0.5) * 0.45) * RTILE, (((t / N) | 0) - ROFF + 0.5 + (hash(t, 2) - 0.5) * 0.45) * RTILE]);
  pts.push(to);
  const road = smoothLine(pts, 8).concat(track.slice(0, -1).reverse());
  return road.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
}

// how worn a road is by the porters' loads carried on it (s.trod): a faint narrow track, a trodden path, a road
export const ROAD_WEAR = [0, 4, 24];
export const ROAD_LOOKS = [{ kind: 'track', w: 3 }, { kind: 'path', w: 4 }, { kind: 'road', w: 9 }];
export const roadLevel = trod => ROAD_WEAR.reduce((l, at, i) => ((trod || 0) >= at ? i : l), 0);
export const roadLook = trod => ({ level: roadLevel(trod), ...ROAD_LOOKS[roadLevel(trod)] });
// does a road keep off the water and crags? (checks: every point's tile open, fords allowed)
export const roadDry = (grid, road) => road.every(p => { const [u, v] = tileOf(p); return u < 0 || v < 0 || u >= grid.N || v >= grid.N || landCost(grid)(v * grid.N + u) < Infinity; });
