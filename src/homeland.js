// The home map read off the region map: the 96x96 tiles round a village site are its own land within a
// day's walk (REACH region tiles each way), so each region tile becomes SCALE home tiles across, with finer
// detail added by noise. Sea, lakes, rivers, woods, soil, high ground and deposits all come from the region.
// No DOM; only the seeded RNG. generateWorld(seed, land) in world.js builds the village on what this returns.
import { makeRng, valueNoise } from './rand.js';
import { W as RW, H as RH, T, DEPOSIT_KINDS as RDK, RIVER_FLOW, generateRegion } from './region/gen.js';
import { REACH, profileSites, neighbourFor } from './region/sites.js';
import { climateOf, climateAt } from './region/climate.js';

const N = 96;
export const SCALE = N / (2 * REACH);           // home tiles per region tile
export const SOIL = { FAIR: 0, GOOD: 1, THIN: 2, WET: 3 };
export const SOIL_YIELD = [1, 1.25, 0.75, 0.5];  // field yield by soil (Dustin 2026-12-01); wet ground until drainage comes
export const SOIL_WORDS = ['Fair soil', 'Good deep soil', 'Thin and stony', 'Wet ground'];
export const WK = { LAND: 0, SEA: 1, LAKE: 2, RIVER: 3 };   // what kind of water a tile is
const HOME_KINDS = new Set(['stone', 'clay', 'copper', 'bogiron', 'ironrock', 'peat']);   // salt is not in the game yet
const PER_KIND = 4;           // at most this many patches of one kind from the region
const WOODS_MIN = 700;        // a marked start has at least this many wooded tiles
const WOODS_NEAR = 120;       // and this many within 20 tiles of home
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// The region with its sites profiled, kept per seed: making it takes about half a second.
const regions = new Map();
export function regionOf(seed) {
  if (!regions.has(seed)) regions.set(seed, profileSites(generateRegion(seed)));
  return regions.get(seed);
}

// the world's own noise, one set per seed, wide enough not to repeat across the whole region (300 x 4.8 home tiles)
const noises = new Map();
function noisesOf(seed) {
  if (!noises.has(seed)) {
    const rng = makeRng(seed * 131 + 3), W = c => valueNoise(rng, c, 512);
    noises.set(seed, { n1: W(3.5), n2: W(9), n3: W(9), n4: W(3.5), nW: W(5), nWy: W(5), nR: W(6), nRy: W(6), nC: W(4), nS: W(5), nH: W(7) });
  }
  return noises.get(seed);
}
// `which` is a site index, or { spare: k } for a spare site (a living village's daughter ground): no start, no first neighbour.
export function homeLand(g, which) {
  // { at: {x, y} }: wild land round region tile (x, y), no village (a square of the seamless world, patches.js)
  const wild = typeof which === 'object' && which && which.at ? true : false;
  const spare = typeof which === 'object' && which && which.spare != null ? which.spare : -1;
  const siteIndex = spare >= 0 || wild ? -1 : which;
  const s = wild ? which.at : spare >= 0 ? g.spare[spare] : g.sites[siteIndex];
  const start = spare >= 0 || wild ? null : (g.starts || []).find(q => q.site === siteIndex);
  // One pattern for the whole world (Dustin 2026-12-02): the noise is read at the tile's place in the world, not on
  // this map, so the land of two maps side by side runs on across the join (rivers, shores, woods, soil).
  const Z = noisesOf(g.seed);
  const OX = (s.x + 0.5) * SCALE - N / 2, OY = (s.y + 0.5) * SCALE - N / 2;
  const at = f => (x, y) => f(x + OX, y + OY);
  const n1 = at(Z.n1), n2 = at(Z.n2), n3 = at(Z.n3), n4 = at(Z.n4), nW = at(Z.nW), nWy = at(Z.nWy), nC = at(Z.nC), nS = at(Z.nS), nH = Z.nH;
  const nR = (x, y) => Z.nR(x + OX * 1.3, y + OY * 1.3), nRy = (x, y) => Z.nRy(x + OX * 1.3, y + OY * 1.3);
  // region coordinates of a home tile's centre, and back
  const rX = tx => s.x + 0.5 + (tx + 0.5 - N / 2) / SCALE, rY = ty => s.y + 0.5 + (ty + 0.5 - N / 2) / SCALE;
  const hX = rx => (rx - s.x - 0.5) * SCALE + N / 2, hY = ry => (ry - s.y - 0.5) * SCALE + N / 2;
  const ri = (x, y) => clamp(y, 0, RH - 1) * RW + clamp(x, 0, RW - 1);
  // bilinear sample of a region field (tile centres at x + 0.5)
  const bil = (fn, rx, ry) => {
    const fx = rx - 0.5, fy = ry - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
    const a = fn(ri(x0, y0)), b = fn(ri(x0 + 1, y0)), c = fn(ri(x0, y0 + 1)), d = fn(ri(x0 + 1, y0 + 1));
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
  // the region tile under a home tile, its border worn uneven
  const warped = (tx, ty) => ri(Math.floor(rX(tx) + (nW(tx, ty) - 0.5) * 0.9), Math.floor(rY(ty) + (nWy(tx, ty) - 0.5) * 0.9));

  const tiles = new Uint8Array(N * N), wkind = new Uint8Array(N * N), soil = new Uint8Array(N * N);
  const rock = new Uint8Array(N * N), moor = new Uint8Array(N * N), high = new Float32Array(N * N);
  const fine = (tx, ty) => (n1(tx, ty) - 0.5) * 0.36 + (n2(tx, ty) - 0.5) * 0.22;

  // Sea and lakes.
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    const i = ty * N + tx, rx = rX(tx), ry = rY(ty), f = fine(tx, ty);
    high[i] = bil(j => Math.max(0, g.h[j]), rx, ry);
    if (bil(j => g.land[j], rx, ry) + f < 0.5) { tiles[i] = 1; wkind[i] = WK.SEA; }
    else if (bil(j => g.lake[j], rx, ry) + f >= 0.5) { tiles[i] = 1; wkind[i] = WK.LAKE; }
  }

  // Rivers: each river tile flows to its parent; drawn as a bending line, wider as more water comes down.
  const width = j => 0.9 + 1.7 * Math.min(1, Math.sqrt(Math.max(0, g.flow[j] / RIVER_FLOW - 1 + 0.2)) / 3.5);
  const bend = (x, y) => [x + (nR(x * 1.3, y * 1.3) - 0.5) * 2.6, y + (nRy(x * 1.3, y * 1.3) - 0.5) * 2.6];
  const M = REACH + 3;
  for (let y = s.y - M; y <= s.y + M; y++) for (let x = s.x - M; x <= s.x + M; x++) {
    if (x < 0 || y < 0 || x >= RW || y >= RH) continue;
    const j = y * RW + x, p = g.parent[j];
    if (!g.river[j] || p < 0) continue;
    const ax = hX(x + 0.5), ay = hY(y + 0.5), bx = hX(p % RW + 0.5), by = hY(((p / RW) | 0) + 0.5);
    const wa = width(j), wb = g.river[p] ? width(p) : wa;
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 3);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, [px, py] = bend(ax + (bx - ax) * t, ay + (by - ay) * t), r = (wa + (wb - wa) * t) / 2;
      for (let yy = Math.floor(py - r - 1); yy <= Math.ceil(py + r + 1); yy++) for (let xx = Math.floor(px - r - 1); xx <= Math.ceil(px + r + 1); xx++) {
        if (xx < 0 || yy < 0 || xx >= N || yy >= N || Math.hypot(xx + 0.5 - px, yy + 0.5 - py) > r + 0.2) continue;
        const i = yy * N + xx;
        if (!tiles[i]) { tiles[i] = 1; wkind[i] = WK.RIVER; }
      }
    }
  }

  // The village stands on the nearest dry ground to the site, five tiles clear of water each way.
  // (A wide dry ring if there is one within a few tiles, for the village's lanes and closes; else a narrower one.)
  let centre = wild ? { tx: -1000, ty: -1000 } : { tx: N / 2, ty: N / 2 };   // wild land: no village, no clearing
  for (const [R, far] of wild ? [] : [[9, 8], [7, 12], [5, 40]]) {
    let bestD = far + 0.01, got = null;
    for (let ty = 12; ty < N - 12; ty++) for (let tx = 12; tx < N - 12; tx++) {
      const d = Math.hypot(tx - N / 2, ty - N / 2); if (d >= bestD) continue;
      let dry = true;
      for (let b = -R; b <= R && dry; b++) for (let a = -R; a <= R; a++) if (a * a + b * b <= R * R && tiles[(ty + b) * N + tx + a]) { dry = false; break; }
      if (dry) { bestD = d; got = { tx, ty }; }
    }
    if (got) { centre = got; break; }
  }
  const dv = i => Math.hypot(i % N + 0.5 - centre.tx, ((i / N) | 0) + 0.5 - centre.ty);

  // High ground, moor, crags, soil and woods.
  for (let i = 0; i < N * N; i++) {
    if (tiles[i]) continue;
    const tx = i % N, ty = (i / N) | 0, rx = rX(tx), ry = rY(ty), t = g.terrain[warped(tx, ty)];
    if (t === T.HIGH && nC(tx, ty) + (high[i] - 0.5) * 0.8 > 0.6 && dv(i) > 8) rock[i] = 1;
    if (t === T.HIGH || t === T.MOOR) moor[i] = 1;
    const f = bil(j => g.fert[j], rx, ry) + (nS(tx, ty) - 0.5) * 0.16;
    soil[i] = t === T.BOG ? SOIL.WET : moor[i] ? SOIL.THIN : f > 0.62 ? SOIL.GOOD : f < 0.38 ? SOIL.THIN : SOIL.FAIR;
  }
  const wood = i => bil(j => g.forest[j] === 2 ? 1 : g.forest[j] ? 0.62 : 0, rX(i % N), rY((i / N) | 0))
    + (n3(i % N, (i / N) | 0) - 0.5) * 0.5 + (n4(i % N, (i / N) | 0) - 0.5) * 0.25;
  const woodV = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    if (tiles[i] || rock[i]) continue;
    const d = dv(i);
    const e = (nW(i % N + 300, (i / N) | 0) - 0.5) * 9;   // the clearing's edge, uneven
    woodV[i] = wood(i) - (d < 13 + e ? 0.5 : 0) - (d < 21 + e ? 0.12 : 0);
    if (woodV[i] > 0.5) tiles[i] = 2;
  }

  // Deposits where the region has them, nearest first, a patch for each region tile of one.
  const plan = [];
  const cand = [];
  for (let y = s.y - REACH - 1; y <= s.y + REACH + 1; y++) for (let x = s.x - REACH - 1; x <= s.x + REACH + 1; x++) {
    if (x < 0 || y < 0 || x >= RW || y >= RH) continue;
    const kind = RDK[g.deposit[y * RW + x]];
    if (!HOME_KINDS.has(kind)) continue;
    const tx = Math.round(hX(x + 0.5) + (nH(x * 5, y * 5) - 0.5) * 2), ty = Math.round(hY(y + 0.5) + (nH(y * 5 + 50, x * 5) - 0.5) * 2);
    if (tx < 3 || ty < 3 || tx > N - 4 || ty > N - 4) continue;
    cand.push({ kind, tx, ty, d: Math.hypot(tx - centre.tx, ty - centre.ty) });
  }
  cand.sort((a, b) => a.d - b.d || a.tx - b.tx || a.ty - b.ty);
  for (const c of cand) if (c.kind !== 'peat') if (plan.filter(p => p.kind === c.kind).length < PER_KIND && !plan.some(p => Math.hypot(p.tx - c.tx, p.ty - c.ty) < 3)) plan.push({ kind: c.kind, tx: c.tx, ty: c.ty, r: Math.ceil(SCALE / 2) + 1 });

  // The three marked starts always have wood, stone and clay, and copper at home when their first neighbour
  // has none (Dustin 2026-12-01): small stands and outcrops below the region map's scale.
  const added = [];
  if (start) {
    const land = i => !tiles[i] && !rock[i];
    const ring = (i, a, b) => { const d = dv(i); return d >= a && d <= b; };
    let woods = 0; for (let i = 0; i < N * N; i++) if (tiles[i] === 2) woods++;
    // woods near home first: within a short walk of the huts (a band lives off them)
    let near = 0; for (let i = 0; i < N * N; i++) if (tiles[i] === 2 && dv(i) <= 20) near++;
    if (near < WOODS_NEAR) {
      const order = [];
      for (let i = 0; i < N * N; i++) if (land(i) && ring(i, 9, 20) && tiles[i] !== 2) order.push(i);
      order.sort((a, b) => woodV[b] - woodV[a] || a - b);
      for (const i of order) { if (near >= WOODS_NEAR) break; tiles[i] = 2; near++; woods++; }
      added.push('wood near');
    }
    if (woods < WOODS_MIN) {
      const order = [];
      for (let i = 0; i < N * N; i++) if (land(i) && ring(i, 16, 46) && tiles[i] !== 2) order.push(i);
      order.sort((a, b) => woodV[b] - woodV[a] || a - b);
      for (const i of order) { if (woods >= WOODS_MIN) break; tiles[i] = 2; woods++; }
      added.push('wood');
    }
    const best = (test, score, a, b) => {
      let bi = -1, bs = -1e9;
      for (let i = 0; i < N * N; i++) if (test(i) && ring(i, a, b) && !plan.some(p => Math.hypot(p.tx - i % N, p.ty - ((i / N) | 0)) < 6)) { const sc = score(i); if (sc > bs) { bs = sc; bi = i; } }
      return bi;
    };
    const add = (kind, i) => { if (i >= 0) { plan.push({ kind, tx: i % N, ty: (i / N) | 0, r: 3, added: true }); added.push(kind); } };
    const byWater = i => [1, -1, N, -N].some(o => tiles[i + o] === 1);
    const has = k => plan.some(p => p.kind === k);
    if (!has('stone')) add('stone', best(i => tiles[i] !== 1, i => high[i] + nH(i % N, i / N) * 0.2, 12, 32));
    if (!has('clay')) add('clay', best(i => land(i) && tiles[i] === 0 && byWater(i), i => -dv(i), 11, 34));
    const nb = start.neighbour >= 0 ? g.sites[start.neighbour] : null;
    if (!has('copper') && !(nb && nb.supply.copper > 0)) add('copper', best(i => land(i), i => high[i] + nH(i % N + 40, i / N) * 0.2 - dv(i) * 0.002, 20, 42));
  }

  // Peat last (it came after the rest), so the other deposits stay where they were.
  for (const c of cand) if (c.kind === 'peat' && plan.filter(p => p.kind === 'peat').length < PER_KIND && !plan.some(p => Math.hypot(p.tx - c.tx, p.ty - c.ty) < 3)) plan.push({ kind: c.kind, tx: c.tx, ty: c.ty, r: Math.ceil(SCALE / 2) + 1 });

  // Main roads head for the nearest villages on the same isle; the rest of the four go where the land is.
  const isle = g.isle[s.y * RW + s.x];
  const towards = g.sites.map((o, k) => ({ o, k, d: Math.hypot(o.x - s.x, o.y - s.y) }))
    .filter(q => !wild && q.k !== siteIndex && q.d <= 48 && g.isle[q.o.y * RW + q.o.x] === isle).sort((a, b) => a.d - b.d).slice(0, 3)
    .map(q => ({ ang: Math.atan2(q.o.y - s.y, q.o.x - s.x), to: q.k }));

  // A dock where the sea or a lake is in reach, its water to the east or west (the pier runs out east-west).
  // The open sea comes first (boats reach other villages from it); a lake only where no sea is in reach.
  let dock = null;
  for (const kinds of wild ? [] : [[WK.SEA], [WK.LAKE]]) {
    let dockD = 41;
    const open = (i) => tiles[i] === 1 && kinds.includes(wkind[i]);
    for (let ty = 6; ty < N - 6; ty++) for (let tx = 2; tx < N - 2; tx++) {
      const i = ty * N + tx; if (tiles[i] === 1 || rock[i]) continue;
      for (const dir of [1, -1]) {
        let ok = true;
        for (let k = 1; k <= 6 && ok; k++) for (let b = -2; b <= 2; b++) { const x = tx + dir * k; if (x < 0 || x >= N || !open((ty + b) * N + x)) { ok = false; break; } }
        if (!ok) continue;
        const d = dv(i);
        if (d < dockD && d > 7) { dockD = d; dock = { tx, ty, dir }; }
      }
    }
    if (dock) break;
  }

  // The first neighbour for each start (trade plan P1): boats reach it only from a dock on the open sea.
  const seaDock = !!dock && wkind[dock.ty * N + dock.tx + dock.dir * 3] === WK.SEA;
  const neighbours = {};
  for (const k of spare >= 0 || wild ? [] : ['farm', 'fish', 'band']) {
    // a band settles where it will and may have no boats: its neighbour is one it can walk to, where there is one
    const nb = (k === 'band' && neighbourFor(g, siteIndex, k, false)) || neighbourFor(g, siteIndex, k, seaDock);
    if (!nb) continue;
    const o = g.sites[nb.site];
    neighbours[k] = { ...nb, climate: climateOf(g, nb.site), name: o.name, kind: o.kind, folk: o.folk, plenty: o.plenty.slice(), short: o.short.slice(), rough: JSON.parse(JSON.stringify(o.rough)) };
  }
  return { wild, site: spare >= 0 || wild ? null : siteIndex, spare: spare >= 0 ? spare : undefined, regionSeed: g.seed, climate: spare >= 0 || wild ? climateAt(g, s.x, s.y, 3) : climateOf(g, siteIndex), start: start ? start.start : null, tiles, wkind, soil, rock, moor, high, centre, plan, added, towards, dock, neighbours };
}
