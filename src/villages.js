// Living villages (world-design section 4; Dustin 2026-12-02, picks 1-7). Every village on the region map is a rough
// village (src/rough.js) from year 0. The land in each one's reach sets how big it grows. Villages trade with each other,
// ask the strongest near neighbour for food in a hunger year and remember who helped, and a village that outgrows its
// land sends a party out to found a daughter on an empty site or to take up a ruin. No DOM; runs under node.
// sim.js imports this file through trade.js: never use a sim.js import at the top level here.
import { regionOf } from './homeland.js';
import { isKnown } from './knowledge.js';
import { wayBetween, spareWays } from './region/ways.js';
import { climateOf, climateAt, passCold, fordWet } from './region/climate.js';
import { NEED, SEASONS, SEED_PER_FIELD, PLOT_TILES, folkOf } from './sim.js';
import { newRough, roughFolk, LAND_ACRES, FISH_WATER, FLOCK_LAND } from './rough.js';
import { shareOf, spareOf, scarcity, worth, offer, BASE, GOOD_NAMES, tripsOf, FOOT_LOAD, BOAT_LOAD } from './trade.js';

export const LINK_DAYS = 9;        // villages this near trade with each other and ask each other for help (as NEAR_DAYS)
export const RUNS = 2;             // trade runs a village sets up a year (pick 3)
export const PARTY = 25;           // folk a daughter party takes (pick 4)
export const PARTY_DAYS = 5;       // the furthest a party goes to found a village
export const DAUGHTER_AT = 85;     // folk a village needs before it sends a party
export const DAUGHTER_GAP = 25;    // years between parties from one village
export const CROWD_FED = 0.92;     // a year fed under this counts toward being crowded off the land
const PARTY_BANDS = [3, 5, 12, 4, 1];
const WEAR_YEARS = 15;             // as trade.js: years of runs that wear a track into a road
const NEWS_MAX = 80;
// goods villages trade among themselves (milk and wild food do not travel)
const DEAL = ['grain', 'fish', 'meat', 'wood', 'stone', 'clay', 'copper', 'ironore', 'charcoal', 'hides', 'wool', 'leather', 'cloth',
  'clothing', 'tools', 'coppertools', 'irontools'];
const PERISH = { fish: 1, meat: 1 };
const FOOD = ['grain', 'fish', 'meat'];

const needIn = v => v.bands.reduce((a, n, i) => a + n * NEED[i], 0);
const handsIn = v => v.bands[2] + v.bands[3];
const alive = v => v && !v.dead;
const distant = v => (v.daughter.bond ?? 100) < 20;
const numW = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] || String(n);
export const daysWords = d => d === 1 ? "a day's" : `${numW(d)} days'`;

// --- places: a region site ({site: i}) or an empty spare site ({spare: k}) ---
const regionFor = world => world && world.regionSeed != null && world.site != null ? regionOf(world.regionSeed) : null;
const placeOf = (g, p) => p.site != null ? g.sites[p.site] : g.spare[p.spare];
const placeKey = p => p.site != null ? 's' + p.site : 'p' + p.spare;
const at = v => v.site != null ? { site: v.site } : v.spare != null ? { spare: v.spare } : null;

// The way between two places (normalised), or null. sea false: by road only.
export function wayAt(g, A, B, sea = true) {
  let w = null;
  if (A.site != null && B.site != null) w = A.site === B.site ? null : wayBetween(g, A.site, B.site, sea);
  else {
    const [S, O] = A.spare != null ? [A, B] : [B, A];
    const hit = (spareWays(g, S.spare) || []).find(q => (O.site != null && q.to.site === O.site) || (O.spare != null && q.to.spare === O.spare));
    if (hit) w = !sea && hit.by === 'sea' ? hit.road : hit;
  }
  if (!w) return null;
  return {
    by: w.by, days: w.days, fords: [...new Set((w.fords || []).map(f => f.name))], pass: w.pass ? w.pass.name : null,
    passCold: w.pass ? passCold(g, w.pass.x, w.pass.y) : 0, fordWet: (w.fords || []).reduce((m, f) => Math.max(m, fordWet(g, f.x, f.y)), 0),
  };
}

// Does the home village put out to the open sea? (as homeland.js: a dock with sea, not a lake, beyond it)
export function seaHome(world) {
  const d = world.dock; if (!d || !world.wkind) return false;
  const n = world.N || 96, T = world.TILE || 16, tx = Math.floor(d.x / T), ty = Math.floor(d.y / T);
  for (let k = 1; k <= 8; k++) { const x = tx + d.dir * k; if (x >= 0 && x < n && world.wkind[ty * n + x] === 1) return true; }
  return false;
}

// What the land in a place's reach bears (pick 2): fields, fishing and flock grow to it, and no further.
function landOf(p) {
  const r = p.rough, c = p.reach || {};
  return {
    acresMax: Math.max(Math.round(r.acres * 1.2), Math.round((c.plough || 0) * LAND_ACRES)),
    fishMax: Math.round((c.fishWater || 0) * FISH_WATER),
    flockMax: Math.max(Math.round(r.flock * 1.5), Math.round((r.pasture || 0) * FLOCK_LAND)),
  };
}

// The home way's fields on a village (as the first neighbour has them), or far: no way from home within the road's reach.
function homeWay(g, world, nb) {
  const w = wayAt(g, { site: world.site }, at(nb), seaHome(world));
  if (!w) { Object.assign(nb, { far: true, way: null, days: null, fords: [], pass: null, used: 0 }); return; }
  Object.assign(nb, { far: false, way: w.by, days: w.days, fords: w.fords, pass: w.pass, passCold: w.passCold, fordWet: w.fordWet, used: nb.used || 0 });
}

// The ways from one village to every other within LINK_DAYS.
function linkUp(g, state, nb) {
  nb.links = nb.links || [];
  for (const o of state.neighbours) {
    if (o === nb || nb.links.some(l => l.id === o.id)) continue;
    const sea = placeOf(g, at(nb)).sea !== false && placeOf(g, at(o)).sea !== false;
    const w = wayAt(g, at(nb), at(o), sea);
    if (!w || w.days > LINK_DAYS) continue;
    nb.links.push({ id: o.id, by: w.by, days: w.days, used: 0 });
    (o.links = o.links || []).push({ id: nb.id, by: w.by, days: w.days, used: 0 });
  }
  for (const v of state.neighbours) if (v.links) v.links.sort((a, b) => a.days - b.days || a.id - b.id);
}

// A rough village on a place: from its profile, or (a party) from what the party brought.
function villageAt(g, state, world, P, id, party = null) {
  const p = placeOf(g, P);
  const o = { ...JSON.parse(JSON.stringify(p.rough)), ...landOf(p), id, name: p.name, kind: p.kind, seed: state.seed,
    climate: P.site != null ? climateOf(g, P.site) : climateAt(g, p.x, p.y) };
  if (party) Object.assign(o, party);
  const nb = newRough(o);
  Object.assign(nb, P, { x: p.x, y: p.y, bearing: 0, helped: {}, refused: {}, dealt: [], links: [] });
  if (party) nb.founded = { year: state.year, from: party.from };
  homeWay(g, world, nb);
  return nb;
}

// Every village on the region map lives (pick 1): the first neighbour is already there; the rest join it. Old saves too.
export function settleWorld(state, world) {
  const g = regionFor(world);
  if (!g || state.living) return;
  state.living = 1;
  state.news = state.news || [];
  const have = new Set(state.neighbours.filter(n => n.site != null).map(n => n.site));
  for (const nb of state.neighbours) {
    nb.helped = nb.helped || {}; nb.refused = nb.refused || {}; nb.dealt = nb.dealt || [];
    if (nb.site != null) { const p = g.sites[nb.site]; Object.assign(nb, landOf(p), { x: p.x, y: p.y }); }
  }
  let id = Math.max(1, ...state.neighbours.map(n => n.id)) + 1;
  g.sites.forEach((p, i) => { if (i !== world.site && !have.has(i)) state.neighbours.push(villageAt(g, state, world, { site: i }, id++)); });
  for (const nb of state.neighbours) linkUp(g, state, nb);
}

// --- news: a line for the Trade tab; the clock stops only for villages we trade with (pick 7) ---
export function tradedWith(state, id) {
  const T = state.trade, nb = state.neighbours.find(n => n.id === id);
  return id === 1 || !!(T && T.runs.some(r => r.to === id)) || !!(nb && (nb.ranYear >= state.year - 3 || nb.daughter));
}
function news(state, text, ids, say) {
  const n = state.news || (state.news = []);
  n.push({ year: state.year, season: state.season, text, ids });
  if (n.length > NEWS_MAX) n.splice(0, n.length - NEWS_MAX);
  if (ids.some(i => tradedWith(state, i))) say(`${SEASONS[state.season]}, year ${state.year}. ${text}`);
}

// --- trade between villages (pick 3) ---
const linkDays = l => Math.max(1, Math.round(l.days * (1 - 0.25 * Math.min(1, (l.used || 0) / WEAR_YEARS))));
function deal(state, byId, V) {
  if (V.daughter && V.daughter.order === 'hold' && !distant(V)) return;
  const shorts = DEAL.filter(g => shareOf(V, g) < 0.5).sort((a, b) => shareOf(V, a) - shareOf(V, b));
  let runs = 0;
  for (const get of shorts) {
    if (runs >= RUNS) break;
    const l = (V.links || []).find(q => alive(byId.get(q.id)) && spareOf(byId.get(q.id), get) >= 3);
    if (!l) continue;
    const P = byId.get(l.id);
    const gives = DEAL.filter(x => x !== get && spareOf(V, x) >= 5 && scarcity(P, x) >= 0.7)
      .sort((a, b) => worth(P, b) / worth(V, b) - worth(P, a) / worth(V, a));
    const give = gives[0];
    if (!give) continue;
    const way = { way: l.by, days: linkDays(l) }, keep = Math.pow(0.95, way.days);
    const load = l.by === 'sea' ? BOAT_LOAD * tripsOf(way) : FOOT_LOAD * tripsOf(way) * Math.max(1, Math.round(handsIn(V) * 0.05));
    const n = Math.min(spareOf(V, give), load);
    const o = offer(P, give, n * (PERISH[give] ? keep : 1), get, false);
    if (o.took <= 0 || o.back <= 0) continue;
    V.store[give] -= PERISH[give] ? o.took / keep : o.took;
    V.store[get] += PERISH[get] ? o.back * keep : o.back;
    runs++;
    for (const [a, b] of [[V, P], [P, V]]) { const q = a.links.find(z => z.id === b.id); if (q && q.year !== state.year) { q.year = state.year; q.used = (q.used || 0) + 1; } }
    V.dealt = (V.dealt || []).filter(d => d.year > state.year - 3).concat({ year: state.year, with: P.id, give, n: Math.round(o.took), get, m: Math.round(o.back) }).slice(-6);
  }
}

// --- help in hard times (pick 6): the strongest near neighbour, us or a village ---
// Returns 'home' when the home village is the one asked (trade.js then puts the ask to the player).
export function whoIsAsked(state, V, byId) {
  const st = state.settlements[0];
  if (V.daughter && st && st.kind !== 'band' && !distant(V)) return 'home';   // a daughter asks home first
  let best = null, bestFolk = -1;
  for (const l of V.links || []) { const P = byId.get(l.id); if (alive(P) && roughFolk(P) > bestFolk) { best = P; bestFolk = roughFolk(P); } }
  if (state.trade && state.trade.open && st && st.kind !== 'band' && !V.far && V.days <= LINK_DAYS && folkOf(st) > bestFolk) return 'home';
  return best;
}
function helpOut(state, V, G, say) {
  const food = FOOD.filter(g => spareOf(G, g) >= 5).sort((a, b) => spareOf(G, b) - spareOf(G, a))[0];
  if (!food) { V.refused[G.id] = (V.refused[G.id] || 0) + 1; return; }
  const n = Math.round(Math.min(spareOf(G, food), needIn(V) * 0.6));
  const get = DEAL.filter(g => !FOOD.includes(g) && (V.store[g] || 0) >= 3).sort((a, b) => V.store[b] * BASE[b] - V.store[a] * BASE[a])[0];
  const m = get ? Math.min(V.store[get] * 0.6, n * BASE[food] / BASE[get]) : 0;
  G.store[food] -= n; V.store[food] += n;
  if (get) { V.store[get] -= m; G.store[get] += m; }
  V.helped[G.id] = (V.helped[G.id] || 0) + 1;
  news(state, `${G.name} sent ${n} ${GOOD_NAMES[food]} to hungry ${V.name}.`, [G.id, V.id], say);
}

// --- daughters (pick 4) and ruins (pick 5) ---
// outgrown: big enough, its fields at what the land bears, and short of food two years in the last five
function outgrown(state, V) {
  return roughFolk(V) >= DAUGHTER_AT && state.year >= 25 && state.year - (V.sentYear ?? -99) >= DAUGHTER_GAP
    && V.acres >= (V.acresMax ?? Infinity) && (V.fedYears || []).filter(f => f < CROWD_FED).length >= 2;
}
function sendParty(g, state, world, V, say) {
  // where: an empty site or a ruin within PARTY_DAYS, the best land first
  const cands = freePlaces(g, state);
  // the best land first; a way is worked out only while the place could still beat the best found (a day at least)
  cands.sort((a, b) => placeOf(g, b.P).folk - placeOf(g, a.P).folk);
  let best = null;
  for (const c of cands) {
    if (best && placeOf(g, c.P).folk - 4 <= best.sc) break;
    const p = placeOf(g, c.P), q = placeOf(g, at(V));
    if (Math.hypot(p.x - q.x, p.y - q.y) > PARTY_DAYS * 30) continue;   // past the furthest a boat goes in the days
    const w = wayAt(g, at(V), c.P, placeOf(g, at(V)).sea !== false && placeOf(g, c.P).sea !== false);
    if (!w || w.days > PARTY_DAYS) continue;
    const sc = placeOf(g, c.P).folk - w.days * 4;
    if (!best || sc > best.sc) best = { ...c, w, sc };
  }
  if (!best) return false;
  // who goes, and what they take: half a year of food, seed for two acres, wood, tools, a few beasts
  const bands = PARTY_BANDS.map((n, i) => Math.min(n, Math.max(0, V.bands[i] - 1)));
  if (bands[2] < 6) return false;
  bands.forEach((n, i) => { V.bands[i] -= n; });
  const S = V.store, store = {};
  const need = bands.reduce((a, n, i) => a + n * NEED[i], 0);
  let food = need * 2;
  for (const k of ['grain', 'fish', 'meat']) { const t = Math.min(S[k] * 0.5, food); S[k] -= t; store[k] = t; food -= t; }
  const seed = Math.min(S.grain * 0.5, 2 * PLOT_TILES * SEED_PER_FIELD); S.grain -= seed; store.grain = (store.grain || 0) + seed;
  for (const [k, n] of [['wood', 40], ['tools', 6], ['clothing', 10], ['hides', 5]]) { const t = Math.min(S[k] * 0.3, n); S[k] -= t; store[k] = t; }
  const herd = Math.floor(V.herd * 0.1), flock = Math.floor(V.flock * 0.1);
  V.herd -= herd; V.flock -= flock;
  V.sentYear = state.year;
  const party = { bands, store, acres: 2, herd, flock, houses: 5, from: V.id };
  const nb = settleParty(g, state, world, best.P, best.ruin, party);
  if (best.ruin) news(state, `Folk from ${V.name} have settled the ruins of ${nb.name}.`, [V.id, nb.id], say);
  else news(state, `${V.name} sent ${roughFolk(nb)} folk to found a new village, ${nb.name}, ${daysWords(best.w.days)} ${best.w.by === 'sea' ? 'sail' : 'walk'} away.`, [V.id, nb.id], say);
  return true;
}

// A party settles a place: an empty spare site, or a ruin taken up. Returns the new village (the ruin's own record when one).
export function settleParty(g, state, world, P, ruin, party) {
  const id = ruin ? ruin.id : Math.max(0, ...state.neighbours.map(n => n.id)) + 1;
  const nb = villageAt(g, state, world, P, id, party);
  nb.herd0 = party.herd; nb.flock0 = party.flock;
  if (ruin) {
    const keep = { links: ruin.links, ranYear: ruin.ranYear, used: ruin.used, edge: ruin.edge, origin: ruin.origin, helped: {}, refused: {} };
    for (const k of Object.keys(ruin)) delete ruin[k];
    Object.assign(ruin, nb, keep);
    return ruin;
  }
  state.neighbours.push(nb);
  linkUp(g, state, nb);
  return nb;
}
// The places a party could found a village (an empty spare site, or a ruin), and the place's land.
export function freePlaces(g, state) {
  const taken = new Set(state.neighbours.filter(alive).map(n => placeKey(at(n))));
  for (const p of state.parties || []) taken.add(placeKey(p.to));
  const out = [];
  (g.spare || []).forEach((p, k) => { if (!state.neighbours.some(n => n.spare === k) && !taken.has('p' + k)) out.push({ P: { spare: k }, ruin: null, p }); });
  for (const n of state.neighbours) if (n.dead && !taken.has(placeKey(at(n)))) out.push({ P: at(n), ruin: n, p: placeOf(g, at(n)) });
  return out;
}
export { regionFor, placeOf, placeKey, at as placeAt, alive };

// One season of the living world, after every village has stepped (trade.js stepNeighbours calls it).
export function stepWorld(state, world, say) {
  const g = regionFor(world);
  if (!g || !state.living) return;
  const byId = new Map(state.neighbours.map(n => [n.id, n]));
  const live = state.neighbours.filter(alive);
  // the dead stay ruins (no resettling on its own): told once
  for (const n of state.neighbours) if (n.dead && !n.deadTold) { n.deadTold = state.year; news(state, `No smoke rises from ${n.name}. Those who lived there are dead or gone.`, [n.id], say); }
  // trade among villages in summer, when every way is open
  if (state.season === 1) for (const V of live) deal(state, byId, V);
  // a hungry village asks once a year; when we are the strongest near neighbour the ask comes to us (trade.js)
  for (const V of live) {
    if (!V.hungry || V.askedYear === state.year) continue;
    const G = whoIsAsked(state, V, byId);
    if (!G) continue;
    if (G === 'home') { V.askHome = state.year; continue; }
    V.askedYear = state.year;
    helpOut(state, V, G, say);
  }
  // at the year's end a village that has outgrown its land sends a party out
  if (state.season === 3) for (const V of live) {
    if (V.lastYear) V.fedYears = (V.fedYears || []).slice(-4).concat(Math.round(V.lastYear.fed * 1000) / 1000);
    if (outgrown(state, V)) sendParty(g, state, world, V, say);
  }
}

// Growing or shrinking, from the last ten years (the Trade tab's word).
export function trendOf(nb) {
  const h = nb.history || [];
  if (nb.dead) return 'a ruin';
  if (h.length < 3) return 'new';
  const a = h[Math.max(0, h.length - 11)].folk, b = h[h.length - 1].folk;
  return b > a * 1.08 ? 'growing' : b < a * 0.92 ? 'shrinking' : 'holding steady';
}
// Villages we know of (pick 7): those within LINK_DAYS of home, and any we trade with.
// With the fog (knowledge.js), only those the player knows of.
export const knownVillages = state => (state.neighbours || []).filter(n => state.known ? isKnown(state, n) : (!n.far && n.days <= LINK_DAYS) || tradedWith(state, n.id));
