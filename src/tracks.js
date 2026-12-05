// Tracks: dirt ways trodden from each work or building to the nearest road, path or track.
// Pure logic, no DOM, no rng: a route over the tiles, then smoothed into a walked-in line.
import { WATER, FOREST } from './world.js';

const YARD_T = 6; // a hamlet's yard, in tiles (as in sim.js)

// The paths a hamlet or a new village treads round itself (the farming village has the world's roads).
export function settlementPaths(world, st) {
  const out = [];
  if (st.kind === 'hamlet') {
    const d = world.objects.find(o => o.type === 'dock');
    const s = (d && d.dir) || 1; // the dock's water side: the inland path runs the other way
    if (d) {
      const dx = Math.round(d.x), dy = Math.round(d.y), foot = dx - s * d.size / 2;
      out.push({ w: 4, pts: [[st.x, st.y], [st.x + (foot - st.x) * 0.5, st.y + (dy - st.y) * 0.6 + 6], [foot - 2 * s, dy]] });
    }
    out.push({ w: 2, pts: [[st.x, st.y], [st.x - 60 * s, st.y + 14], [st.x - 150 * s, st.y + 6], [st.x - 260 * s, st.y + 30]] });
  } else if (st.kind === 'village') {
    out.push({ w: 3, pts: [[st.x - 50, st.y - 6], [st.x - 15, st.y + 2], [st.x + 20, st.y - 4], [st.x + 55, st.y + 6]] });
  }
  return out;
}

// The lines a new track may join: roads for the farming village, else the settlement's own paths
// and its centre; and every track already trodden.
export function network(world, state, skip = null) {
  const st = state.settlements[0], lines = [];
  // the roads as drawn: a road that stops short of the sea is joined only where it can be seen
  if (state.start === 'farm' && st.kind === 'village') for (const r of world.roads) lines.push({ pts: r.shown || r.pts, id: null });
  else {
    for (const p of settlementPaths(world, st)) lines.push({ pts: p.pts, id: null });
    lines.push({ pts: [[st.x, st.y], [st.x + 0.01, st.y]], id: null });
  }
  for (const t of st.tracks || []) if (t !== skip) lines.push({ pts: t.pts, id: t.id });
  return lines;
}

// The nearest road, path or track to a point: how far, and which way it runs there (radians, world y down).
export function wayNear(world, state, x, y) {
  let best = { d: Infinity, ang: 0 };
  for (const L of network(world, state)) {
    const p = L.pts;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      if (l2 < 1) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
      if (d < best.d) best = { d, ang: Math.atan2(dy, dx) };
    }
  }
  return best;
}

function nearestOn(lines, x, y) {
  let best = { d: Infinity, x, y, id: null };
  for (const L of lines) {
    const p = L.pts;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      const qx = ax + t * dx, qy = ay + t * dy, d = Math.hypot(qx - x, qy - y);
      if (d < best.d) best = { d, x: qx, y: qy, id: L.id };
    }
  }
  return best;
}

// Tiles the world's own houses and windmill stand on (only the farming village shows them).
const fixedCache = new WeakMap();
function fixedBlocks(world) {
  if (fixedCache.has(world)) return fixedCache.get(world);
  const { N, TILE } = world, b = new Uint8Array(N * N);
  const mark = (x, y, r, v) => {
    for (let ty = Math.floor((y - r) / TILE); ty <= Math.floor((y + r) / TILE); ty++)
      for (let tx = Math.floor((x - r) / TILE); tx <= Math.floor((x + r) / TILE); tx++)
        if (tx >= 0 && ty >= 0 && tx < N && ty < N) b[ty * N + tx] = Math.max(b[ty * N + tx], v);
  };
  for (const o of world.objects) {
    if (o.type === 'house' && !o.extra) mark(o.x, o.y, o.size / 2 - 1, 1);
    else if (o.type === 'windmill') mark(o.x, o.y, 14, 2);
  }
  fixedCache.set(world, b);
  return b;
}

// Tiles a cottage stands on: the first village's houses that are shown (all of its slots where the game
// has not said which are shown), and the homes the village has raised since, with a little room round them.
function cottageTiles(world, state, fixed) {
  const { N, TILE } = world, out = new Uint8Array(N * N), st = state.settlements[0];
  if (!fixed) return out;
  const shown = world.shownHomes;
  for (let i = 0; i < N * N; i++) {
    if (fixed[i] !== 1) continue;
    const ks = world.homeSlots && world.homeSlots.get(i);
    if (!shown || !ks || ks.some(k => shown.has(k))) out[i] = 1;
  }
  for (const h of st.homes || []) {
    const r = 7 + (state.spare ? 3 : 0);
    for (let ty = Math.floor((h.y - r) / TILE); ty <= Math.floor((h.y + r) / TILE); ty++)
      for (let tx = Math.floor((h.x - r) / TILE); tx <= Math.floor((h.x + r) / TILE); tx++)
        if (tx >= 0 && ty >= 0 && tx < N && ty < N) out[ty * N + tx] = 1;
  }
  return out;
}

// The tiles a work or a building stands on.
export function footprint(world, thing) {
  const N = world.N, t = thing.tile;
  if (thing.type === 'wood') return [t];
  if (thing.dep != null && thing.dep >= 0) return world.deposits[thing.dep].tiles;
  if (thing.grid) return gridTiles(world, thing.type, t, thing.rot || 0);
  if (thing.type === 'longhouse') return [t - 1, t, t + 1];
  if (thing.type === 'granary' || thing.type === 'mill' || thing.type === 'bakehouse') return [t];
  return [t - 1, t, t + 1, t - N - 1, t - N, t - N + 1];
}

// A building as it stands, turned to its road: its middle and half sizes (world px), as drawn in art.js.
const BOX = { granary: [8, 7], mill: [8, 7], bakehouse: [8, 7], longhouse: [20, 8], tannery: [14, 11], weaver: [14, 11], smithy: [17, 11] };
// Grid placement (Dustin 2026-12-03): a building raised now takes a block of whole tiles, W along its length and D
// across, as turned a quarter at a time; buildings may stand side by side but never on one tile. The tapped tile is
// the block's middle (for an even size, the tile right and below of the middle).
export const FOOT = { granary: [1, 1], mill: [2, 2], bakehouse: [1, 1], longhouse: [3, 1], tannery: [2, 2], weaver: [2, 2], smithy: [2, 2] };
const quarter = rot => ((Math.round(rot / (Math.PI / 2)) % 4) + 4) % 4;
function gridBlock(world, type, tile, rot) {
  const [L, D] = FOOT[type] || [1, 1], side = quarter(rot) % 2, W = side ? D : L, H = side ? L : D;
  const x0 = tile % world.N - Math.floor(W / 2), y0 = Math.floor(tile / world.N) - Math.floor(H / 2);
  return { x0, y0, W, H, L, D };
}
export function gridTiles(world, type, tile, rot = 0) {
  const { x0, y0, W, H } = gridBlock(world, type, tile, rot), N = world.N, out = [];
  for (let y = y0; y < y0 + H; y++) for (let x = x0; x < x0 + W; x++) out.push(x < 0 || y < 0 || x >= N || y >= N ? -1 : y * N + x);
  return out;
}
// where a building's drawing is pinned (art.js cx, cy; a workshop's yard about cx, cy - 8)
export function pivotOf(world, b) {
  const T = world.TILE, N = world.N;
  if (!b.grid) return [(b.tile % N) * T + 8, Math.floor(b.tile / N) * T + 8];
  const g = buildingBox(world, b.type, b.tile, b.rot || 0, true);
  return [g.x, ['tannery', 'weaver', 'smithy'].includes(b.type) ? g.y + 8 : g.y];
}
export function buildingBox(world, type, tile, rot = 0, grid = false) {
  if (grid) {
    const T = world.TILE, { x0, y0, W, H, L, D } = gridBlock(world, type, tile, rot), [hx, hy] = BOX[type] || [8, 8];
    return { x: (x0 + W / 2) * T, y: (y0 + H / 2) * T, hx: Math.min(hx, L * T / 2), hy: Math.min(hy, D * T / 2), rot: quarter(rot) * Math.PI / 2 };
  }
  const T = world.TILE, x = (tile % world.N + 0.5) * T, y = (Math.floor(tile / world.N) + 0.5) * T, [hx, hy] = BOX[type] || [8, 8];
  return { x, y: BOX[type] && hx >= 14 ? y - T / 2 : y, hx, hy, rot };
}
// how far a point lies outside a box (0 inside)
export function offBox(b, x, y) {
  const dx = x - b.x, dy = y - b.y, c = Math.cos(b.rot), s = Math.sin(b.rot), lx = c * dx + s * dy, ly = -s * dx + c * dy;
  return Math.hypot(Math.max(0, Math.abs(lx) - b.hx), Math.max(0, Math.abs(ly) - b.hy));
}
// two boxes closer than a gap
export function boxesMeet(a, b, gap = 0) {
  for (const [p, q] of [[a, b], [b, a]]) for (const r of [p.rot, p.rot + Math.PI / 2]) {
    const ux = Math.cos(r), uy = Math.sin(r);
    const ext = o => Math.abs(Math.cos(o.rot) * ux + Math.sin(o.rot) * uy) * o.hx + Math.abs(-Math.sin(o.rot) * ux + Math.cos(o.rot) * uy) * o.hy;
    const d = Math.abs((q.x - p.x) * ux + (q.y - p.y) * uy);
    if (d > ext(p) + ext(q) + gap) return false;
  }
  return true;
}
// points spread over a box, a little in from its edge, every few px
export function boxPoints(b, inset = 1, step = 3) {
  const out = [], c = Math.cos(b.rot), s = Math.sin(b.rot), ax = Math.max(0, b.hx - inset), ay = Math.max(0, b.hy - inset);
  const nx = Math.max(1, Math.ceil(2 * ax / step)), ny = Math.max(1, Math.ceil(2 * ay / step));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const lx = -ax + 2 * ax * i / nx, ly = -ay + 2 * ay * j / ny;
    out.push([b.x + c * lx - s * ly, b.y + s * lx + c * ly]);
  }
  return out;
}
// the tiles a box covers
export function boxTiles(world, b, inset = 1) {
  const T = world.TILE, N = world.N, out = new Set();
  for (const [x, y] of boxPoints(b, inset)) { const tx = Math.floor(x / T), ty = Math.floor(y / T); if (tx >= 0 && ty >= 0 && tx < N && ty < N) out.add(ty * N + tx); }
  return out;
}
// how near a line of points (a road, track or path of width w) comes to a box, less its half width
export function lineNearBox(b, pts, w) {
  let best = Infinity;
  const R = Math.hypot(b.hx, b.hy) + w + 4;
  for (let k = 0; k < pts.length - 1; k++) {
    const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
    if (Math.max(ax, bx) < b.x - R || Math.min(ax, bx) > b.x + R || Math.max(ay, by) < b.y - R || Math.min(ay, by) > b.y + R) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
    for (let i = 0; i <= n; i++) best = Math.min(best, offBox(b, ax + (bx - ax) * i / n, ay + (by - ay) * i / n) - w / 2);
  }
  return best;
}
// a building's box, for one standing (or to be raised) on the map
export const boxOf = (world, b) => buildingBox(world, b.type, b.tile, b.rot || 0, !!b.grid);

const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

// Lay a track for a work or building `thing` on the settlement. Returns the track, or null.
export function layTrack(world, state, thing) {
  const st = state.settlements[0];
  if (!st || st.kind === 'band') return null;
  st.tracks = st.tracks || [];
  const old = st.tracks.find(t => t.from === thing.tile);
  if (old) return old;
  const { N, TILE } = world, farm = state.start === 'farm';
  const own = new Set(footprint(world, thing));
  // fields, coppice and pasture: a way never runs over them, nor over another work or building
  const fields = new Set([...st.fields, ...(st.coppices || []).flatMap(c => c.tiles), ...(st.pastures || []).flatMap(p => p.tiles)]);
  const cost = new Float32Array(N * N);
  const fixed = farm ? fixedBlocks(world) : null;
  const others = new Set();
  for (const w of st.works || []) if (w !== thing) for (const j of footprint(world, w)) others.add(j);
  for (const b of st.buildings || []) if (b !== thing) { for (const j of footprint(world, b)) others.add(j); for (const j of boxTiles(world, boxOf(world, b))) others.add(j); }
  const cx = st.x / TILE, cy = st.y / TILE;
  const cottage = cottageTiles(world, state, fixed);
  for (let i = 0; i < N * N; i++) {
    const tx = i % N, ty = Math.floor(i / N);
    let c;
    if (own.has(i)) c = 1;
    else if (world.tiles[i] === WATER || tx === 0 || ty === 0 || tx === N - 1 || ty === N - 1) c = 0;
    else if (fixed && fixed[i] === 2) c = 0; // the mill
    else if (cottage[i]) c = state.spare ? 0 : 60; // a cottage: the way goes round, through one only if there is no other way
    else if (others.has(i) || fields.has(i)) c = 0;
    else {
      c = world.tiles[i] === FOREST ? 2.5 : 1;
      if (world.depositAt[i] >= 0) c = Math.max(c, 3);
      if (!farm && Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy) < YARD_T - 1) c += 2;
    }
    cost[i] = c;
  }
  // goals: tiles whose centre lies close to the network
  const lines = network(world, state);
  const goal = new Uint8Array(N * N), reach = 0.72 * TILE;
  for (const L of lines) {
    const p = L.pts;
    for (let k = 0; k < p.length - 1; k++) {
      const [ax, ay] = p[k], [bx, by] = p[k + 1];
      const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) / TILE)), x1 = Math.min(N - 1, Math.floor((Math.max(ax, bx) + reach) / TILE));
      const y0 = Math.max(0, Math.floor((Math.min(ay, by) - reach) / TILE)), y1 = Math.min(N - 1, Math.floor((Math.max(ay, by) + reach) / TILE));
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        const px = (tx + 0.5) * TILE, py = (ty + 0.5) * TILE;
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
        if (Math.hypot(ax + t * dx - px, ay + t * dy - py) <= reach && cost[ty * N + tx] > 0) goal[ty * N + tx] = 1;
      }
    }
  }
  const start = thing.tile;
  const sx = (start % N + 0.5) * TILE, sy = (Math.floor(start / N) + (thing.type && footprint(world, thing).length === 6 ? 0.95 : 0.6)) * TILE;
  let path = null;
  if (goal[start]) path = [start];
  else {
    // Dijkstra over (tile, heading) with a small charge for turning, so the way runs straight-ish
    const S = N * N * 9, dist = new Float64Array(S).fill(Infinity), prev = new Int32Array(S).fill(-1);
    const heap = [];
    const push = (d, s) => { heap.push([d, s]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] < d || (heap[p][0] === d && heap[p][1] <= s)) break; heap[i] = heap[p]; i = p; } heap[i] = [d, s]; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; const lt = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]); if (l < heap.length && lt(heap[l], m === i ? last : heap[m])) m = l; if (r < heap.length && lt(heap[r], m === i ? last : heap[m])) m = r; if (m === i) break; heap[i] = heap[m]; i = m; } heap[i] = last; } return top; };
    const s0 = start * 9 + 8;
    dist[s0] = 0; push(0, s0);
    let end = -1;
    while (heap.length) {
      const [d, s] = pop();
      if (d > dist[s]) continue;
      const tile = Math.floor(s / 9), hd = s % 9;
      if (goal[tile]) { end = s; break; }
      const tx = tile % N, ty = Math.floor(tile / N);
      for (let k = 0; k < 8; k++) {
        const [ox, oy] = DIRS[k], nx = tx + ox, ny = ty + oy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const j = ny * N + nx, c = cost[j];
        if (!c) continue;
        if (ox && oy && (!cost[ty * N + nx] || !cost[ny * N + tx])) continue; // no squeezing past corners or field edges
        let turn = 0;
        if (hd < 8) { const dd = Math.abs(k - hd) % 8; turn = Math.min(dd, 8 - dd); }
        const nd = d + (ox && oy ? Math.SQRT2 : 1) * (c + cost[tile]) / 2 + turn * turn * 0.35;
        const ns = j * 9 + k;
        if (nd < dist[ns]) { dist[ns] = nd; prev[ns] = s; push(nd, ns); }
      }
    }
    if (end < 0) return null;
    path = [];
    for (let s = end; s >= 0; s = prev[s]) path.push(Math.floor(s / 9));
    path.reverse();
  }
  const last = path[path.length - 1];
  const lx = (last % N + 0.5) * TILE, ly = (Math.floor(last / N) + 0.5) * TILE;
  const meet = nearestOn(lines, lx, ly);
  // tile centres, nudged a little off the grid, then rounded off twice
  let pts = [[sx, sy]];
  for (let k = 1; k < path.length; k++) {
    const t = path[k];
    pts.push([(t % N + 0.5 + (hash(t, 1) - 0.5) * 0.45) * TILE, (Math.floor(t / N) + 0.5 + (hash(t, 2) - 0.5) * 0.45) * TILE]);
  }
  pts.push([meet.x, meet.y]);
  const thin = smoothLine(pts);
  const isWork = !!thing.crew || thing.type === 'wood' || thing.dep != null;
  st.nextTrack = (st.nextTrack || 0) + 1;
  const track = { id: st.nextTrack, from: thing.tile, to: meet.id, w: isWork ? 3 : 4, pts: thin.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]) };
  st.tracks.push(track);
  return track;
}

// A tile-centre line rounded off twice (three passes of corner cutting), points closer than 3 px dropped: how a
// trodden way is laid (gap: the least px between points kept) (layTrack here, the satellites' roads in revamp/roads.js)
export function smoothLine(pts, gap = 3) {
  for (let it = 0; it < 3; it++) {
    const out = [pts[0]];
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
      if (k > 0) out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25]);
      if (k < pts.length - 2) out.push([ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  const thin = [pts[0]];
  for (let k = 1; k < pts.length - 1; k++) if (Math.hypot(pts[k][0] - thin[thin.length - 1][0], pts[k][1] - thin[thin.length - 1][1]) >= gap) thin.push(pts[k]);
  thin.push(pts[pts.length - 1]);
  return thin;
}

// Saves from before tracks kept to the drawn roads: a track or lane that joins a road where it is not
// drawn (the stretch a sea road runs on past its end) is let go, with any that join it, to be trodden anew.
export function dropHiddenJoins(world, st) {
  if (!st.tracks || !st.tracks.length) return;
  const near = (lines, p) => nearestOn(lines, p[0], p[1]).d < 2;
  const roads = world.roads.map(r => ({ pts: r.shown || r.pts }));
  let keep = [], left = st.tracks.slice(), changed = true;
  while (changed) {
    changed = false;
    const lines = roads.concat(keep.map(t => ({ pts: t.pts })));
    for (const t of left.slice()) {
      const at = t.lane ? t.pts[0] : t.pts[t.pts.length - 1];
      if (near(lines, at)) { keep.push(t); left.splice(left.indexOf(t), 1); changed = true; }
    }
  }
  if (left.length) st.tracks = st.tracks.filter(t => keep.includes(t));
}

// Tracks whose work or building is gone, and that nothing else joins, are let go.
export function pruneTracks(st) {
  if (!st.tracks || !st.tracks.length) return;
  const have = new Set([...(st.works || []).map(w => w.tile), ...(st.buildings || []).map(b => b.tile)]);
  let keep = st.tracks.slice(), changed = true;
  while (changed) {
    changed = false;
    const joined = new Set(keep.map(t => t.to));
    const next = keep.filter(t => t.lane || have.has(t.from) || joined.has(t.id));
    if (next.length !== keep.length) { keep = next; changed = true; }
  }
  if (keep.length !== st.tracks.length) st.tracks = keep;
}

// The tiles a set of tracks runs over.
const tileCache = new WeakMap();
export function trackTiles(world, st, noLanes = false) {
  const tr = st.tracks || [];
  // the list is replaced whenever a track is pruned or cut short, and only grows otherwise
  let c = tileCache.get(st);
  if (!c || c.arr !== tr || c.len !== tr.length) {
    const { N, TILE } = world, set = new Set(), lanes = new Set();
    for (const t of tr) {
      const p = t.pts, into = t.lane ? lanes : set;
      for (let k = 0; k < p.length - 1; k++) {
        const [ax, ay] = p[k], [bx, by] = p[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
        for (let i = 0; i <= n; i++) {
          const tx = Math.floor((ax + (bx - ax) * i / n) / TILE), ty = Math.floor((ay + (by - ay) * i / n) / TILE);
          if (tx >= 0 && ty >= 0 && tx < N && ty < N) into.add(ty * N + tx);
        }
      }
    }
    const all = new Set([...set, ...lanes]);
    c = { arr: tr, len: tr.length, all, set };
    tileCache.set(st, c);
  }
  return noLanes ? c.set : c.all;
}

// How far a point lies from the nearest track, less the track's half width.
export function distToTracks(st, x, y) {
  let best = Infinity;
  for (const t of st.tracks || []) {
    const q = nearestOn([{ pts: t.pts }], x, y);
    best = Math.min(best, q.d - t.w / 2);
  }
  return best;
}
export { nearestOn };
