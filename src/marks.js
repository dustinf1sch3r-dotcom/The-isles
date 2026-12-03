// Growth marks (roadmap phase 3, Dustin 2026-12-02): the player marks ground where the village should grow, and the
// reeve lays what he would have proposed inside those marks without asking. No DOM; runs under node.
//
// st.marks maps a tile (as a string key) to a kind: 'home' new cottages, 'land' fields, coppice and pasture,
// 'craft' workshops, mills, bakehouses and the granary, 'clear' nothing the reeve lays and no new cottage.
// Gathering works (camps, quarries, pits, mines) need their deposit, so the reeve may set them on the nearest
// one anywhere unless Keep clear covers it, but only once some ground is marked at all.
import * as S from './sim.js';
import { reeveSays, reeveOf } from './voices.js';

export const MARK_KINDS = ['home', 'land', 'craft', 'clear'];
export const MARK_WORDS = { home: 'Homes', land: 'Farmland', craft: 'Crafts', clear: 'Keep clear' };
const STRIP = { field: 1, coppice: 1, pasture: 1 };
const GATHER = ['wood', 'quarry', 'claypit', 'mine', 'bogpit', 'ironmine', 'peatbank'];
const SAY = { field: 'a field', coppice: 'a coppice', pasture: 'a pasture', wood: "a woodcutters' camp", quarry: 'a quarry',
  claypit: 'a clay pit', mine: 'a copper mine', bogpit: 'a bog pit', ironmine: 'an iron mine', peatbank: 'a peat bank',
  granary: 'a granary', longhouse: 'a longhouse', mill: 'a mill', bakehouse: 'a bakehouse', market: 'a market', tannery: 'a tannery',
  weaver: 'a weaving shed', smithy: 'a smithy' };
const COOLDOWN = 4;   // seasons before the reeve lays the same kind of thing again

export const markAt = (st, tile) => (st.marks && st.marks[tile]) || null;
export const anyMarks = st => !!st.marks && Object.keys(st.marks).length > 0;

// Paint (or with kind null, rub out) a set of tiles. Water takes no mark. Returns how many changed.
export function paintMarks(st, world, tiles, kind) {
  st.marks = st.marks || {};
  let n = 0;
  for (const j of tiles) {
    if (j < 0 || j >= world.N * world.N) continue;
    if (kind && world.tiles[j] === 1) continue;
    const k = String(j);
    if (kind ? st.marks[k] !== kind : k in st.marks) { if (kind) st.marks[k] = kind; else delete st.marks[k]; n++; }
  }
  if (n) { delete st.homesStuck; delete st.markLaneStuck; delete st.reeveFull; } // look again for room in the new marks
  return n;
}
// The tiles of a square brush of side `size` centred on a tile.
export function brushTiles(world, tile, size = 3) {
  const N = world.N, tx = tile % N, ty = Math.floor(tile / N), r = Math.floor(size / 2), out = [];
  for (let y = ty - r; y <= ty + r; y++) for (let x = tx - r; x <= tx + r; x++) if (x >= 0 && y >= 0 && x < N && y < N) out.push(y * N + x);
  return out;
}
export const tilesOf = (st, kind) => Object.entries(st.marks || {}).filter(([, k]) => k === kind).map(([j]) => +j);

// Whether the reeve lays works in the marks (on unless the player turned it off on the Folk tab).
export const reeveBuilds = state => { const r = reeveOf(state); return !!r && r.on && r.build !== false; };
export function setReeveBuilds(state, on) { const r = reeveOf(state); if (r) r.build = !!on; }

// Wood (and stone) the reeve may spend: what is left after two seasons' firewood, houses waiting and builds owed.
function spare(st, k, season) {
  const folk = S.folkOf(st);
  const owed = st.buildings.reduce((a, q) => a + (!q.built && !q.paid ? (S.BUILD_COST[q.type][k] || 0) : 0), 0);
  const keep = k === 'wood' ? folk * (S.FUEL[season] + S.FUEL[(season + 1) % 4]) + (st.houseWood || 0) : 0;
  return (st.store[k] || 0) - owed - keep;
}
function affords(st, work, season) {
  const c = S.BUILD_COST[work];
  if (c) return spare(st, 'wood', season) >= (c.wood || 0);
  if (work === 'pasture') return spare(st, 'wood', season) >= 12;
  return true;
}
// A building laid by anyone that waits for stone or clay with no quarry or clay pit to dig it: the reeve's first want.
function wantsDigging(st) {
  for (const [k, work] of [['stone', 'quarry'], ['clay', 'claypit']]) {
    if (st.works.some(w => w.type === work)) continue;
    if (st.buildings.some(b => !b.built && !b.paid && (S.BUILD_COST[b.type][k] || 0) > (st.store[k] || 0))) return work;
  }
  return null;
}

const byNear = (world, st, tiles) => tiles.map(j => [Math.hypot(j % world.N + 0.5 - st.x / world.TILE, Math.floor(j / world.N) + 0.5 - st.y / world.TILE), j])
  .sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, j]) => j);

// A strip (field, coppice, pasture) laid wholly on Farmland tiles, nearest home first; a field of fewer than 6 tiles is let go.
function layStrip(state, world, work, tiles) {
  const st = state.settlements[0];
  const can = { field: S.canFarm, coppice: S.canCoppice, pasture: S.canPasture }[work];
  const toggle = { field: S.toggleField, coppice: S.toggleCoppice, pasture: S.togglePasture }[work];
  const list = () => work === 'field' ? st.plots : work === 'coppice' ? (st.coppices || []) : (st.pastures || []);
  const only = j => markAt(st, j) === 'land';
  let tries = 0;
  for (const j of tiles) {
    if (tries > 40) break;
    if (st.fields.includes(j) || !can(state, world, j)) continue;
    tries++;
    const before = list().length, homes = st.homes ? st.homes.slice() : null;
    if (!toggle(state, world, j, only) || list().length === before) continue;
    if (list()[list().length - 1].tiles.length >= 6) return true;
    toggle(state, world, j); // too small: take it up again
    if (homes) st.homes = homes;
  }
  return false;
}
// A building on a Crafts tile, as the village would turn it.
function layBuilding(state, world, work, tiles) {
  for (const j of tiles) if (!S.whyNotWork(state, world, work, j) && S.toggleWork(state, world, work, j)) return true;
  return false;
}
// A camp, quarry, pit or mine: the best spot near home that no Keep clear mark covers.
function layGather(state, world, work) {
  const st = state.settlements[0], N = world.N;
  const clear = j => S.markAt(st, j) === 'clear';
  if (work === 'wood') {
    let best = -1, bs = -Infinity;
    for (let i = 0; i < N * N; i++) {
      if (clear(i)) continue;
      const d = Math.hypot(i % N + 0.5 - st.x / world.TILE, Math.floor(i / N) + 0.5 - st.y / world.TILE);
      if (d > 24 || d < 8 || S.whyNotWork(state, world, 'wood', i)) continue;
      const sc = S.campTrees(state, world, i) - d * 0.4 + (world.tiles[i] === 0 ? 3 : 0);
      if (sc > bs) { bs = sc; best = i; }
    }
    return best >= 0 && S.toggleWork(state, world, 'wood', best);
  }
  const kind = S.WORK_DEPOSIT[work];
  if (!kind) return false;
  const cand = [];
  for (let i = 0; i < N * N; i++) if (world.depositAt[i] >= 0 && world.deposits[world.depositAt[i]].kind === kind && !clear(i)) cand.push(i);
  for (const j of byNear(world, st, cand)) if (!S.whyNotWork(state, world, work, j) && S.toggleWork(state, world, work, j)) return true;
  return false;
}

// Each season (not in winter): at most one thing from the reeve's own list, laid in the marks.
// Returns what was laid ({ work, words }) or null.
export function reeveLays(state, world, say) {
  const st = state.settlements[0];
  if (!st || st.kind === 'band' || !reeveBuilds(state) || !anyMarks(st) || state.season === 3) return null;
  const now = state.year * 4 + state.season;
  st.reeveLaid = st.reeveLaid || {};
  const dig = wantsDigging(st), list = (dig ? [{ work: dig }] : []).concat(reeveSays(state, world));
  for (let { work } of list) {
    if (now - (st.reeveLaid[work] ?? -99) < COOLDOWN || !affords(st, work, state.season)) continue;
    let ok = false;
    // short of wood with the camps' woods still thick: another camp gives wood this year, a coppice only in eight
    if (work === 'coppice' && !st.works.some(w => w.type === 'wood' && w.thin) && now - (st.reeveLaid.wood ?? -99) >= COOLDOWN
      && (ok = layGather(state, world, 'wood'))) work = 'wood';
    else if (STRIP[work]) ok = layStrip(state, world, work, byNear(world, st, tilesOf(st, 'land')));
    else if (S.BUILD_TYPES.includes(work)) ok = layBuilding(state, world, work, byNear(world, st, tilesOf(st, 'craft')));
    else if (GATHER.includes(work)) ok = layGather(state, world, work);
    delete state.why;
    if (!ok) {
      // no room in the marks for it: say so once, until the marks are painted again
      const kind = STRIP[work] ? 'land' : S.BUILD_TYPES.includes(work) ? 'craft' : null;
      st.reeveFull = st.reeveFull || {};
      if (kind && !st.reeveFull[kind] && affords(st, work, state.season)) {
        st.reeveFull[kind] = 1;
        if (say) say(state, `The reeve would lay out ${SAY[work] || work}, but there is no room left in the ${kind === 'land' ? 'farmland' : 'crafts ground'} you marked.`);
      }
      continue;
    }
    st.reeveLaid[work] = now;
    const words = `The reeve has laid out ${SAY[work] || work}${STRIP[work] || S.BUILD_TYPES.includes(work) ? ' in the marked ground' : ''}.`;
    st.reeveLast = { work, year: state.year, season: state.season };
    if (say) say(state, words);
    return { work, words };
  }
  return null;
}
