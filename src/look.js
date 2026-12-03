// The look of a living village seen at home-map detail ("visit", Dustin 2026-12-02). No DOM; runs under node.
// The rough village (rough.js) is numbers only; this lays out a settlement the home map's drawing code can draw,
// using the same placing paths a click uses, to match those numbers. What has been laid is kept on the rough
// village as `nb.look` ({ ops, homes }) so each season only adds (or takes up the newest): the layout never reshuffles.
import { newSim, growHomes, toggleField, togglePasture, toggleWork, canFarm, canPasture, whyNotWork, campTrees, WORK_DEPOSIT, folkOf } from './sim.js';
import { generateWorld } from './world.js';
import { regionOf, homeLand } from './homeland.js';

const SHOPS_AT = 60, SMITHY_AT = 120, BREAD_AT = 100;   // as rough.js
const MAX_FIELDS = 40, MAX_PASTURES = 10;

// the visited village's own land, as a home map
export function visitWorld(seed, nb) {
  const g = regionOf(seed);
  return generateWorld(seed, homeLand(g, nb.spare != null ? { spare: nb.spare } : nb.site));
}
export const lookStart = (nb, world) => nb.kind === 'fish' && world.dock ? 'fish' : 'farm';

const cache = new Map();   // nb.id -> { state, n } kept between seasons in one page
const clone = o => JSON.parse(JSON.stringify(o));

const byNear = (world, st, tiles) => tiles.map(j => [Math.hypot(j % world.N + 0.5 - st.x / world.TILE, Math.floor(j / world.N) + 0.5 - st.y / world.TILE), j])
  .sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, j]) => j);
const allTiles = world => Array.from({ length: world.N * world.N }, (_, i) => i);

function apply(state, world, op) {
  const st = state.settlements[0];
  if (op.k === 'field' || op.k === '-field') return toggleField(state, world, op.t);
  if (op.k === 'pasture' || op.k === '-pasture') return togglePasture(state, world, op.t);
  const ok = toggleWork(state, world, op.k, op.t);
  const b = (st.buildings || []).find(q => q.tile === op.t && q.type === op.k);
  if (b) { b.built = true; b.paid = true; b.progress = 1; }
  return ok;
}

// a new strip near home, a whole one (6 tiles or more); returns the tile it was laid from, or -1
function newStrip(state, world, kind) {
  const st = state.settlements[0], can = kind === 'field' ? canFarm : canPasture, toggle = kind === 'field' ? toggleField : togglePasture;
  const list = () => kind === 'field' ? st.plots : (st.pastures || []);
  let tries = 0;
  for (const j of byNear(world, st, allTiles(world))) {
    if (tries > 60) break;
    if (st.fields.includes(j) || !can(state, world, j)) continue;
    tries++;
    const before = list().length, homes = st.homes ? st.homes.slice() : null;
    if (!toggle(state, world, j) || list().length === before) continue;
    if (list()[list().length - 1].tiles.length >= 6) return j;
    toggle(state, world, j);
    if (homes) st.homes = homes;
  }
  return -1;
}
function newWork(state, world, type) {
  const st = state.settlements[0], N = world.N;
  if (type === 'wood') {
    let best = -1, bs = -Infinity;
    for (let i = 0; i < N * N; i++) {
      const d = Math.hypot(i % N + 0.5 - st.x / world.TILE, Math.floor(i / N) + 0.5 - st.y / world.TILE);
      if (d > 24 || d < 8 || whyNotWork(state, world, 'wood', i)) continue;
      const sc = campTrees(state, world, i) - d * 0.4;
      if (sc > bs) { bs = sc; best = i; }
    }
    return best >= 0 && toggleWork(state, world, 'wood', best) ? best : -1;
  }
  const kind = WORK_DEPOSIT[type];
  let cand = allTiles(world);
  if (kind) cand = cand.filter(i => world.depositAt[i] >= 0 && world.deposits[world.depositAt[i]].kind === kind);
  else cand = cand.filter(i => Math.hypot(i % N + 0.5 - st.x / world.TILE, Math.floor(i / N) + 0.5 - st.y / world.TILE) < 22);
  for (const j of byNear(world, st, cand)) if (!whyNotWork(state, world, type, j) && toggleWork(state, world, type, j)) return j;
  return -1;
}

// The look for rough village nb on its own world, kept in step with its numbers. `sim` gives the season and year.
export function syncLook(sim, nb, world) {
  const start = lookStart(nb, world);
  nb.look = nb.look || { ops: [], homes: [] };
  let c = cache.get(nb.id);
  if (!c || c.world !== world) {
    const state = newSim(sim.seed, { ...world, site: null }, start);   // no site: none of the region's world is settled for it
    // a village seen, not run: none of the home's world or voices
    state.neighbours = []; delete state.voices; delete state.known; delete state.trade;
    const st0 = state.settlements[0], village = st0.kind === 'village';
    // the lanes the cottages were raised along come back first, so fields laid again keep off them as they did
    if (village) { const have = new Set((st0.tracks || []).map(t => t.id)); st0.tracks = (st0.tracks || []).concat(clone((nb.look.tracks || []).filter(t => t.lane)).filter(t => !have.has(t.id))); }
    for (const op of nb.look.ops) if (!op.no) apply(state, world, op);
    // and every track as it was laid (a work's track laid again could take another way than the one cottages stand on)
    if (village && nb.look.tracks) st0.tracks = clone(nb.look.tracks);
    if (village) st0.homes = clone(nb.look.homes);
    c = { state, world }; cache.set(nb.id, c);
  }
  const state = c.state, st = state.settlements[0], ops = nb.look.ops;
  state.year = sim.year; state.season = sim.season;
  const add = op => { if (op.t >= 0 && apply(state, world, op)) ops.push(op); };
  if (!nb.dead) {
    // fields to its acres, newest taken up first when they shrink
    const want = Math.min(MAX_FIELDS, Math.round(nb.acres || 0));
    for (let g = 0; st.plots.length > want && g < 50; g++) { const p = st.plots[st.plots.length - 1]; add({ k: '-field', t: p.tiles[0] }); }
    for (let g = 0; st.plots.length < want && g < 60; g++) { const t = newStrip(state, world, 'field'); if (t < 0) break; ops.push({ k: 'field', t }); }
    const wantP = Math.min(MAX_PASTURES, Math.round((nb.flock || 0) / 8));
    for (let g = 0; (st.pastures || []).length > wantP && g < 20; g++) { const p = st.pastures[st.pastures.length - 1]; add({ k: '-pasture', t: p.tiles[0] }); }
    for (let g = 0; (st.pastures || []).length < wantP && g < 20; g++) { const t = newStrip(state, world, 'pasture'); if (t < 0) break; ops.push({ k: 'pasture', t }); }
    const L = nb.leaning || {}, folk = nb.bands.reduce((a, b) => a + b, 0);
    const has = type => (st.works || []).some(w => w.type === type) || (st.buildings || []).some(b => b.type === type);
    const tryOnce = type => { if (has(type) || ops.some(o => o.k === type && o.no)) return; const t = newWork(state, world, type); if (t >= 0) { ops.push({ k: type, t }); const b = st.buildings.find(q => q.tile === t); if (b) { b.built = b.paid = true; b.progress = 1; } } else ops.push({ k: type, t: -1, no: 1 }); };
    if (L.wood > 0) tryOnce('wood');
    if (L.quarry > 0 && (nb.deposits || {}).stone > 0) tryOnce('quarry');
    if (folk >= SHOPS_AT) { tryOnce('tannery'); tryOnce('weaver'); }
    if (folk >= BREAD_AT) { tryOnce('mill'); tryOnce('bakehouse'); }
    if (folk >= SMITHY_AT) tryOnce('smithy');
  }
  // its folk, stores and houses for show
  st.bands = nb.bands.slice();
  st.store = { ...st.store, ...clone(nb.store) };
  st.herd = nb.herd || 0;
  st.houses = Math.max(2, nb.houses || 0);
  st.name = nb.name;
  if (st.kind === 'village') { growHomes(state, world); nb.look.homes = clone(st.homes || []); nb.look.tracks = clone(st.tracks || []); }
  return state;
}
export const lookFolk = st => folkOf(st);
