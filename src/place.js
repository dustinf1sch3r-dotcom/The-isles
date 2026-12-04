// Placing things on the map, shared by the click and the ghost preview. No DOM: the flat view and the
// isometric view both call these and draw what comes back in their own way.
//
// placeOn(s, world, mode, tile) sets the thing on state s exactly as a click does (mutating s).
// preview(sim, world, mode, tile) tries the same on a copy and says what the click would do:
//   { ok, why, take, add: { fields, coppice, pasture, works, buildings, tracks }, drop: { ...same }, gone }
// where add holds what would be laid (buildings carry their turn, rot), drop what a click would take away,
// and gone the cottages that would be pulled down (when cottagesOf is given).
import { whyNotFarm, whyNotWork, whyNotCoppice, whyNotPasture, toggleField, toggleWork, toggleCoppice, togglePasture,
  pickSite, pickField, pickCoppice, pickPasture, siteAt } from './sim.js';

export const BUILDS = ['granary', 'longhouse', 'mill', 'bakehouse', 'tannery', 'weaver', 'smithy'];
export const STRIPS = ['field', 'coppice', 'pasture'];

// a work already standing at the tile that a tap of this kind would act on (take away, or order a bloomery for)
function standingAt(s, world, mode, tile) {
  const w = siteAt(s.settlements[0], world, tile);
  return w && (w.type === mode || mode === 'bloomery') ? w : null;
}
// where a work of this kind goes for a tap at tile: the village picks a building's spot near the tap
function siteFor(s, world, mode, tile, exact) {
  if (standingAt(s, world, mode, tile) || exact || BUILDS.includes(mode)) return tile; // buildings: on the grid where tapped, never nudged
  if (BUILDS.includes(mode) || mode === 'wood' || whyNotWork(s, world, mode, tile)) {
    const j = pickSite(s, world, mode, tile);
    if (j >= 0 || siteAt(s.settlements[0], world, tile)) return j;
  }
  return tile;
}

export function placeOn(s, world, mode, tile, exact = false) {
  if (mode === 'field') { const j = pickField(s, world, tile); return toggleField(s, world, j >= 0 ? j : tile); }
  if (mode === 'coppice') { const j = pickCoppice(s, world, tile); return j >= 0 && toggleCoppice(s, world, j); }
  if (mode === 'pasture') { const j = pickPasture(s, world, tile); return j >= 0 && togglePasture(s, world, j); }
  return toggleWork(s, world, mode, siteFor(s, world, mode, tile, exact));
}

// Why a tap of this kind at tile would be refused (after placeOn failed on s). `why` is what the sim said.
export function refusal(s, world, mode, tile, why) {
  if (mode === 'field') return whyNotFarm(s, world, tile) || 'No room for a field there.';
  if (mode === 'coppice') return whyNotCoppice(s, world, tile) || 'No room for a coppice there.';
  if (mode === 'pasture') return whyNotPasture(s, world, tile) || 'No room for a pasture there.';
  const standing = standingAt(s, world, mode, tile), at = siteFor(s, world, mode, tile, false);
  if (why && at >= 0) return why;
  if (standing && mode !== 'bloomery') return 'It is raised. It stands.';
  const not = whyNotWork(s, world, mode, tile);
  if (at < 0 && BUILDS.includes(mode) && !/one already|first/.test(not || '')) return 'No room near there.';
  return not || 'Not here.';
}

const copy = s => JSON.parse(JSON.stringify(s));
// What a settlement holds, keyed so two states can be compared.
function holdings(s) {
  const st = s.settlements[0];
  return {
    fields: new Map((st.plots || []).map(p => [p.id ?? p.tiles.join(','), p])),
    coppice: new Map((st.coppices || []).map(c => [c.id, c])),
    pasture: new Map((st.pastures || []).map(p => [p.id, p])),
    works: new Map((st.works || []).map(w => [w.type + ':' + w.tile, w])),
    buildings: new Map((st.buildings || []).flatMap(b => [[b.type + ':' + b.tile, b]].concat(b.bloom ? [['bloomery:' + b.tile, { ...b.bloom, tile: b.tile, rot: b.rot, of: b }]] : []))),
    tracks: new Map((st.tracks || []).map(t => [t.id + ':' + t.from, t])),
  };
}
const minus = (a, b) => [...a.entries()].filter(([k]) => !b.has(k)).map(([, v]) => v);

export function preview(sim, world, mode, tile, cottagesOf = null) {
  const s = copy(sim);
  delete s.why;
  const before = holdings(sim);
  const take = !STRIPS.includes(mode) && !!standingAt(sim, world, mode, tile) && mode !== 'bloomery';
  const ok = placeOn(s, world, mode, tile);
  const empty = { fields: [], coppice: [], pasture: [], works: [], buildings: [], tracks: [] };
  if (!ok) return { ok: false, why: refusal(sim, world, mode, tile, s.why), take: false, add: empty, drop: empty, gone: [] };
  const after = holdings(s), add = {}, drop = {};
  for (const k in before) { add[k] = minus(after[k], before[k]); drop[k] = minus(before[k], after[k]); }
  // a bloomery ordered at a smithy: the smithy itself is not new
  let gone = [];
  if (cottagesOf) { const left = new Set(cottagesOf(s).map(c => c.key)); gone = cottagesOf(sim).filter(c => !left.has(c.key)); }
  return { ok: true, why: null, take: take || (!Object.values(add).some(a => a.length) && Object.values(drop).some(a => a.length)), add, drop, gone };
}
