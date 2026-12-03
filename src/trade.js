// Trade with the neighbour (docs/phase1-trade-plan.md, sections 2-4). Pure logic: no DOM; runs under node.
//
// The first neighbour is a rough village (src/rough.js) off the map edge, at the end of a road or across the water.
// Trade opens from year 12 once the village has a way out. The player sets trade runs as
// standing orders: send N of a good, in the chosen seasons, for a good of theirs. Carriers (a Jobs row) take the
// hands each run asks; the neighbour sends back by what the two goods are worth to it, which is set by how short of
// each it is. Kept goods are never sent. In its hunger years the neighbour asks for food once.
import { GOODS, MATERIALS, NEED, FUEL, CLOTH_WEAR, TOOL_WEAR, SEASONS, folkOf, needOf, storeTotal, rand } from './sim.js';
import { newRough, stepRough, roughFolk, roughKinds } from './rough.js';
import { settleWorld, stepWorld, LINK_DAYS } from './villages.js';
import { knowInit, stepKnowledge, isKnown } from './knowledge.js';
import { mulberry32 } from './rand.js';
import { stepDaughters, helpedDaughter } from './daughters.js';

export const TRADE_YEAR = 12;     // trade opens from this year (P3)
export const FOOT_LOAD = 12;      // measures a carrier takes on foot
export const BOAT_LOAD = 60, BOAT_HANDS = 4;   // a boat and its four take sixty
export const RESETTLE = 10;       // years before a new household group settles where a neighbour died out
export const CARRY_DAYS = 20;    // days a carrier is spared for carrying in a season
const TRIPS_MAX = { road: 6, sea: 4 };
const WEAR_YEARS = 15;            // years of runs that wear an old track into a road
// Days one way: the way's own days (old saves: 3 by road, 2 by sea), less up to a quarter as the track wears into a road.
export function daysOf(nb) {
  if (!nb) return 3;
  const d = nb.days || (nb.way === 'sea' ? 2 : 3);
  if (nb.way === 'sea') return d;
  return Math.max(1, Math.round(d * (1 - 0.25 * Math.min(1, (nb.used || 0) / WEAR_YEARS))));
}
// Round trips a carrier (or boat) makes in a season; a way longer than a season takes two (one trip over two seasons).
export const tripsOf = nb => clamp(Math.floor(CARRY_DAYS / (2 * daysOf(nb))), 1, TRIPS_MAX[nb && nb.way === 'sea' ? 'sea' : 'road']);
export const twoSeasons = nb => 2 * daysOf(nb) > CARRY_DAYS;
// Perishables spoil by the days on the way: the share that keeps.
// kin (a daughter of ours) take care of the goods on the way: nothing spoils (Dustin 2026-12-02)
const keepOf = nb => nb && nb.daughter ? 1 : Math.pow(0.95, daysOf(nb));
// Why the way is shut this season, or null. The climate (Dustin 2026-12-01): snow shuts a pass in winter only where the
// pass is cold enough, and in autumn too where it is coldest; fords run high every spring but in a dry year, and in an
// autumn of rains where the ford country is wet; gales keep the boats in. Without st (the Trade tab) the usual seasons.
export const PASS_SNOW = 0.3, PASS_EARLY = 0.75, FORD_RAINS = 0.4;
const coldOf = nb => nb.passCold ?? 1;   // older saves and the old map: every pass shuts in winter, as before
export function shutWhy(nb, season, st = null) {
  if (!nb) return null;
  if (nb.way === 'sea') return season === 3 ? 'No boats go out in winter.' : st && st.storm ? `Last ${SEASONS[season].toLowerCase()}: gales kept the boats in.` : null;
  if (nb.pass && season === 3 && coldOf(nb) >= PASS_SNOW) return `Last winter: snow shut ${nb.pass}.`;
  if (nb.pass && season === 2 && coldOf(nb) >= PASS_EARLY) return `Last autumn: early snow shut ${nb.pass}.`;
  const fords = nb.fords && nb.fords.length;
  if (fords && season === 0 && !(st && st.dry)) return `Last spring: ${nb.fords[0]} ran too high to cross.`;
  if (fords && season === 2 && st && st.wetAutumn && (nb.fordWet || 0) >= FORD_RAINS) return `Last autumn: the rains ran ${nb.fords[0]} too high to cross.`;
  return null;
}
const NUMW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const numWord = n => NUMW[n] || String(n);
const list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0];
// The way to a neighbour in words: "four days' walk by the old track, over Hartford and through Grey Gap".
export function wayWords(nb) {
  if (!nb) return '';
  const d = daysOf(nb), dw = d === 1 ? "a day" : `${numWord(d)} days`;
  if (nb.way === 'sea') return `${dw} by boat`;
  const worn = (nb.used || 0) >= WEAR_YEARS;
  let s = `${dw}' walk ${worn ? 'by the trodden road' : 'by the old track'}`.replace("a day' ", "a day's ");
  const bits = [];
  if (nb.fords && nb.fords.length) bits.push('over ' + list(nb.fords));
  if (nb.pass) bits.push('through ' + nb.pass);
  if (bits.length) s += ', ' + bits.join(' and ');
  return s;
}
// When runs wait for the season, in one short line, or null.
export function waitWords(nb) {
  if (!nb || nb.way === 'sea') return nb ? 'No boats go out in winter.' : null;
  const w = [];
  if (nb.pass && coldOf(nb) >= PASS_EARLY) w.push(`no runs in autumn or winter while snow shuts ${nb.pass}`);
  else if (nb.pass && coldOf(nb) >= PASS_SNOW) w.push(`no runs in winter while snow shuts ${nb.pass}`);
  const many = nb.fords && nb.fords.length > 1 ? 'run' : 'runs';
  if (nb.fords && nb.fords.length) w.push(`none in spring while ${list(nb.fords)} ${many} high (but in a dry year)${(nb.fordWet || 0) >= FORD_RAINS ? ', nor after autumn rains' : ''}`);
  return w.length ? w.join('; ')[0].toUpperCase() + w.join('; ').slice(1) + '.' : null;
}
const PERISH = { fish: 1, meat: 1, milk: 1, wild: 1 };
// (a function: sim.js imports this file, so its lists are not ready while this one loads)
export const tradeGoods = () => [...GOODS, ...MATERIALS];
export const GOOD_NAMES = { grain: 'grain', fish: 'fish', meat: 'meat', milk: 'milk', wild: 'wild food', wood: 'wood', stone: 'stone', clay: 'clay',
  copper: 'copper ore', hides: 'hides', wool: 'wool', leather: 'leather', cloth: 'cloth', clothing: 'clothing', tools: 'tools',
  coppertools: 'copper tools', charcoal: 'charcoal', copperbar: 'copper', ironore: 'iron ore', ironbar: 'iron', irontools: 'iron tools' };
// What one measure is worth when a village holds just what it wants of it.
export const BASE = { grain: 1, fish: 1, meat: 1.2, milk: 0.8, wild: 0.8, wood: 0.5, stone: 0.6, clay: 0.5, hides: 1.5, wool: 1.2,
  leather: 2.5, cloth: 3, clothing: 4, tools: 4, copper: 2, copperbar: 5, coppertools: 8, charcoal: 0.8, ironore: 2, ironbar: 6, irontools: 10 };
// Goods that share one want: food is counted together, and tools in seasons of wear (plain 2, copper 3, iron 4).
const POOL = { grain: 'food', fish: 'food', meat: 'food', milk: 'food', wild: 'food', tools: 'tools', coppertools: 'tools', irontools: 'tools' };
const WEIGHT = { tools: 2, coppertools: 3, irontools: 4 };
// A set want of each material for a village of about eighty, more for a bigger one.
const SET = { stone: 60, clay: 40, hides: 30, wool: 40, leather: 20, cloth: 20, copper: 20, ironore: 20, charcoal: 20, copperbar: 10, ironbar: 10 };
const NAMES = ['Coldmoor', 'Ashwick', 'Thornby', 'Elmstead', 'Harrowden', 'Fernhallow', 'Stonegarth', 'Wythburn'];

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const folkIn = v => v.bands.reduce((a, b) => a + b, 0);
const needIn = v => v.bands.reduce((a, n, i) => a + n * NEED[i], 0);
const handsIn = v => v.bands[2] + v.bands[3];
const weight = g => WEIGHT[g] || 1;

// What a village (ours or the neighbour) wants of a good, in that good's pool and the pool's units.
export function wantOf(v, g) {
  const folk = folkIn(v), big = Math.max(0.5, folk / 80);
  const pool = POOL[g];
  if (pool === 'food') return needIn(v) * 4;                            // a year of food
  if (pool === 'tools') return handsIn(v) * TOOL_WEAR * 6;               // tools for every hand, in seasons of wear
  if (g === 'wood') return folk * FUEL.reduce((a, b) => a + b, 0);       // a year of firewood
  if (g === 'clothing') return folk * CLOTH_WEAR * 8;                    // two years of clothing
  return (SET[g] || 20) * big;
}
// What it holds toward that want, in the same units.
export function holdOf(v, g) {
  const pool = POOL[g], S = v.store;
  if (pool === 'food') return GOODS.reduce((a, k) => a + (S[k] || 0), 0);
  if (pool === 'tools') return (S.tools || 0) * 2 + (S.coppertools || 0) * 3 + (S.irontools || 0) * 4;
  return S[g] || 0;
}
export const shareOf = (v, g) => { const w = wantOf(v, g); return w > 0 ? holdOf(v, g) / w : 2; };
// Worth by scarcity: a good held at just its want is worth its base, one it has none of up to six times, twice its want half.
export const scarcity = (v, g) => clamp(0.6 / (0.1 + Math.min(shareOf(v, g), 2) / 2), 0.5, 6);
export const worth = (v, g) => BASE[g] * scarcity(v, g);

// What the neighbour can spare of a good: what it holds past its own want, and never its last season of food.
export function spareOf(nb, g) {
  const have = nb.store[g] || 0;
  if (POOL[g] === 'food') return Math.max(0, Math.min(have, holdOf(nb, g) - Math.max(wantOf(nb, g) * 0.5, needIn(nb) * 1.5)));
  const over = (holdOf(nb, g) - wantOf(nb, g)) / weight(g);
  return Math.max(0, Math.min(have, over));
}
// Room it has for a good: it takes no more than three times its want.
function roomOf(nb, g) { return Math.max(0, (wantOf(nb, g) * 3 - holdOf(nb, g)) / weight(g)); }

// What we may send of a good: kept goods never; food never below a year of food (P7).
export function sendable(state, st, g) {
  const keep = state.trade.keep;
  const have = st.store[g] || 0;
  if (keep[g]) return 0;
  if (POOL[g] === 'food' && keep.food) return Math.max(0, Math.min(have, storeTotal(st) - needOf(st) * 4));
  return Math.max(0, have);
}

// The neighbour's offer for n of ours: piece by piece, so the worth falls as its store fills (no pump).
export const PRICE_CAP = 2;   // the most a trade gives past the plain worth (BASE) of the goods
export function offer(nb, give, n, get, dry = true) {
  if (n <= 0) return { took: 0, back: 0 };
  const store = dry ? { ...nb.store } : nb.store, v = dry ? { ...nb, store } : nb;
  let took = 0, back = 0;
  const steps = Math.max(1, Math.min(8, Math.ceil(n / 5))), piece = n / steps;
  for (let k = 0; k < steps; k++) {
    if (scarcity(v, give) < 0.7) break;                  // it has enough of it
    const p = Math.min(piece, roomOf(v, give));
    if (p <= 0) break;
    // worth by scarcity, but never past PRICE_CAP times the plain worth: a folk short of a good pays well, not wildly
    const rate = Math.min(worth(v, give) / worth(v, get), PRICE_CAP * BASE[give] / BASE[get]);
    const q = Math.min(p * rate, spareOf(v, get));
    if (q <= 0.01) break;
    const p2 = q < p * rate ? q / rate : p;
    store[give] = (store[give] || 0) + p2; store[get] -= q;
    took += p2; back += q;
  }
  return { took, back };
}
// About how much a run would bring back as things stand (the Trade tab's "about N").
export function about(state, st, run) {
  const nb = neighbourOf(state, run.to);
  if (!nb || nb.dead) return 0;
  const n = Math.min(run.n, sendable(state, st, run.give));
  const k = keepOf(nb), loss = PERISH[run.give] ? k : 1;
  const o = offer(nb, run.give, n * loss, run.get);
  return Math.round(o.back * (PERISH[run.get] ? k : 1));
}

export const neighbourOf = (state, id) => (state.neighbours || []).find(n => n.id === id) || null;

// Hands a run asks for this season: one carrier for twelve on foot; a boat and four for sixty by sea.
export function carriersFor(nb, n, season, st = null) {
  if (!nb || n <= 0) return 0;
  if (shutWhy(nb, season, st)) return 0;
  return Math.ceil(n / loadOf(nb, season)) * (nb.way === 'sea' ? BOAT_HANDS : 1);
}
// What one carrier (by sea, one boat) takes in a season over this way.
export const loadOf = (nb, season) => nb.way === 'sea' ? BOAT_LOAD * tripsOf(nb) : FOOT_LOAD * tripsOf(nb) * (season === 3 ? 0.5 : 1);
// Carriers still away on a two-season way, held this season.
const heldNow = state => { const T = state.trade; return T && T.heldAt === state.year * 4 + state.season ? T.held || 0 : 0; };
const due = (run, season) => run.when.includes(season);
// All the carriers the runs due this season ask for (the Carriers row's want).
export function carryWant(state, st, season) {
  const T = state.trade;
  if (!T || !T.open) return 0;
  let n = heldNow(state);
  for (const r of T.runs) if (due(r, season)) n += carriersFor(neighbourOf(state, r.to), Math.min(r.n, sendable(state, st, r.give)), season, st);
  return n;
}

// The season's trade runs, with the carriers the Jobs board gave. Returns the hands not used.
export function runTrade(state, st, hands) {
  const T = state.trade;
  if (!T || !T.open) return hands;
  const season = state.season, when = `${SEASONS[season]}, year ${state.year}`;
  const y = st.year; y.tradeIn = y.tradeIn || {}; y.tradeOut = y.tradeOut || {};
  hands = Math.max(0, hands - heldNow(state));
  for (const r of T.runs) {
    if (!due(r, season)) continue;
    const nb = neighbourOf(state, r.to), word = SEASONS[season].toLowerCase();
    if (!nb || nb.dead) { r.last = `Last ${word}: no one at ${nb ? nb.name : 'the far end'} to trade with.`; continue; }
    const shut = shutWhy(nb, season, st);
    if (shut) { r.last = shut; r.wait = state.year; continue; }
    const can = Math.floor(Math.min(r.n, sendable(state, st, r.give)));   // whole goods only: no scraps of cloth sent off
    if (can <= 0) { r.last = `Last ${word}: no ${GOOD_NAMES[r.give]} to spare${T.keep[r.give] || (POOL[r.give] === 'food' && T.keep.food) ? ' (kept)' : ''}.`; r.dry = 0; continue; }
    const ask = carriersFor(nb, can, season, st), h = Math.min(hands, ask);
    hands -= h;
    const load = nb.way === 'sea' ? Math.floor(h / BOAT_HANDS) * loadOf(nb, season) : h * loadOf(nb, season);
    const send = Math.min(can, load);
    if (send <= 0) { r.last = `Last ${word}: no carriers to spare.`; continue; }
    const loss = keepOf(nb);
    const arrive = PERISH[r.give] ? send * loss : send;
    const o = offer(nb, r.give, arrive, r.get, false);
    if (o.took <= 0) {
      r.dry = (r.dry || 0) + 1;
      r.last = scarcity(nb, r.give) < 0.7 ? `Last ${word}: ${nb.name} had ${GOOD_NAMES[r.give]} enough.` : `Last ${word}: ${nb.name} had no ${GOOD_NAMES[r.get]} to spare.`;
      continue;
    }
    // what they did not take comes home again (less what spoiled on the way)
    const sent = Math.min(send, PERISH[r.give] ? o.took / loss : o.took);
    st.store[r.give] -= sent;
    const got = PERISH[r.get] ? o.back * loss : o.back;
    r.dry = 0;
    nb.ranYear = state.year;
    y.tradeOut[r.give] = (y.tradeOut[r.give] || 0) + sent;
    if (twoSeasons(nb)) {
      // the way is longer than a season: what comes back arrives next season, and the carriers are away till then
      (T.pending = T.pending || []).push({ run: r.id, to: nb.id, get: r.get, n: got, hands: h, year: state.year, season });
      const next = state.year * 4 + season + 1;
      if (T.heldAt !== next) { T.heldAt = next; T.held = 0; }
      T.held += h;
      r.last = `Last ${word}: sent ${Math.round(sent)} ${GOOD_NAMES[r.give]}; the carriers are still on the way back.`;
      continue;
    }
    st.store[r.get] += got;
    r.last = `Last ${word}: sent ${Math.round(sent)} ${GOOD_NAMES[r.give]}, came back with ${Math.round(got)} ${GOOD_NAMES[r.get]}.`;
    y.tradeIn[r.get] = (y.tradeIn[r.get] || 0) + got;
  }
  return hands;
}

// A new run: the good we hold most of past its want for the good we lack most that the neighbour has.
export function suggestRun(state, st, to) {
  const nb = neighbourOf(state, to) || state.neighbours[0];
  const all = Object.keys(BASE);
  // what we hold past our want that they would value most; what they can spare that we want most
  const ours = all.filter(g => sendable(state, st, g) >= 5 && scarcity(nb, g) >= 0.7);
  const give = ours.sort((a, b) => worth(nb, b) / worth(st, b) - worth(nb, a) / worth(st, a))[0] || 'grain';
  // what they can spare, and of that what we are short of (when we are short of anything they have)
  const spare = all.filter(g => g !== give && spareOf(nb, g) >= 3), short = spare.filter(g => shareOf(st, g) < 1);
  const theirs = short.length ? short : spare;
  const get = theirs.sort((a, b) => worth(st, b) / worth(nb, b) - worth(st, a) / worth(nb, a))[0] || (give === 'wool' ? 'grain' : 'wool');
  return { give, get };
}
export function addRun(state, st, to, give, get, n = 24, when = [2]) {
  const T = state.trade;
  const s = give && get ? { give, get } : suggestRun(state, st, to);
  T.nextId = Math.max(T.nextId || 1, ...T.runs.map(r => r.id + 1));
  const r = { id: T.nextId++, to: to ?? state.neighbours[0].id, give: s.give, n, get: s.get, when: when.slice(), last: null };
  T.runs.push(r);
  return r;
}
export function stopRun(state, id) { const T = state.trade; T.runs = T.runs.filter(r => r.id !== id); }
export const STEPS = [6, 12, 24, 36, 48, 60, 90, 120];
export function setRun(state, id, patch) {
  const r = state.trade.runs.find(q => q.id === id);
  if (!r) return;
  if (patch.n != null) r.n = Math.max(1, Math.round(patch.n));
  if (patch.give && BASE[patch.give]) r.give = patch.give;
  if (patch.get && BASE[patch.get]) r.get = patch.get;
  if (patch.when) r.when = patch.when.filter(s => s >= 0 && s <= 3).sort();
  if (patch.to != null && neighbourOf(state, patch.to)) r.to = patch.to;   // another village (Dustin 2026-12-02: any within nine days)
  if (r.give === r.get) r.get = r.give === 'grain' ? 'wool' : 'grain';
}
export function toggleKeep(state, g) { const K = state.trade.keep; K[g] = !K[g]; }

// --- the neighbour ---

// The first neighbour, from the region site's own numbers when there is one, else from the plan's table by start.
export function firstNeighbour(state, world, start) {
  const reg = world.neighbours && world.neighbours[start];
  let o;
  if (reg) {
    const r = reg.rough;
    o = { ...r, id: 1, name: reg.name, kind: reg.kind, way: reg.way, seed: state.seed, site: reg.site, tiles: reg.tiles, ang: reg.ang,
      days: reg.days, fords: reg.fords, pass: reg.pass, passCold: reg.passCold, fordWet: reg.fordWet, climate: reg.climate };
  } else {
    const kind = { farm: 'hill', fish: 'wood', band: 'farm' }[start] || 'hill';
    const name = NAMES[(state.seed >>> 0) % NAMES.length];
    o = { ...JSON.parse(JSON.stringify(roughKinds()[kind])), id: 1, name, kind, way: start === 'fish' && world.dock ? 'sea' : 'road', seed: state.seed };
  }
  const nb = newRough(o);
  nb.origin = JSON.parse(JSON.stringify(o));   // to start again if it dies out (P10)
  nb.way = o.way; nb.site = o.site ?? null; nb.tiles = o.tiles ?? null;
  nb.edge = edgeFor(world, nb.way, o.ang, o.site);
  nb.bearing = nb.bearing || 0;
  wayDefaults(nb, o);
  return nb;
}

// Where the waymark stands (world px): where the road toward the neighbour leaves the map, else the road heading
// nearest its way; for a sea neighbour, on the shore by the dock.
export function edgeFor(world, way, ang, site) {
  const S = world.SIZE, M = 20;
  if (way === 'sea' && world.dock) return { x: world.dock.x, y: world.dock.y, side: world.dock.dir > 0 ? 'e' : 'w', sea: true };
  const roads = world.roads.filter(r => r.kind === 'road' && !r.sea);
  const pool = roads.length ? roads : world.roads.filter(r => r.kind === 'road');
  if (!pool.length) return { x: S / 2, y: M, side: 'n' };
  const a0 = ang ?? -Math.PI / 2;
  const dA = r => { const a = r.ang ?? Math.atan2(r.pts[r.pts.length - 1][1] - r.pts[0][1], r.pts[r.pts.length - 1][0] - r.pts[0][0]); return Math.abs(((a - a0 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI); };
  const r = pool.find(q => site != null && q.to === site) || pool.slice().sort((p, q) => dA(p) - dA(q))[0];
  const pts = r.shown || r.pts;
  let p = pts[0];
  for (const q of pts) { if (q[0] < M || q[1] < M || q[0] > S - M || q[1] > S - M) break; p = q; }
  const x = clamp(p[0], M, S - M), y = clamp(p[1], M, S - M);
  const side = Math.min(x, S - x) < Math.min(y, S - y) ? (x < S / 2 ? 'w' : 'e') : (y < S / 2 ? 'n' : 's');
  return { x, y, side };
}

export function newTrade() {
  return { open: false, openedYear: null, runs: [], keep: { tools: true, coppertools: true, irontools: true, food: true }, log: [], ask: null };
}

// The way's days, fords and pass (older saves and the old map have none: 3 days by road, 2 by sea, no fords, no pass).
function wayDefaults(nb, o) {
  if (!(nb.days >= 1)) nb.days = o.days >= 1 ? Math.round(o.days) : nb.way === 'sea' ? 2 : 3;
  if (!Array.isArray(nb.fords)) nb.fords = Array.isArray(o.fords) ? o.fords.slice() : [];
  if (nb.pass === undefined) nb.pass = o.pass ?? null;
  if (nb.passCold === undefined && o.passCold !== undefined) nb.passCold = o.passCold;
  if (nb.fordWet === undefined && o.fordWet !== undefined) nb.fordWet = o.fordWet;
  if (nb.used == null) nb.used = 0;
}

// Called from newSim and upgrade: every game has its neighbour and the trade state (P9).
export function ensureNeighbours(state, world) {
  if (!state.trade) state.trade = newTrade();
  if (!state.neighbours || !state.neighbours.length) state.neighbours = world ? [firstNeighbour(state, world, state.start || 'farm')] : [];
  settleWorld(state, world);
  knowInit(state, world);   // what the player knows of the world (fog)
  // every village on the region map lives (Dustin 2026-12-02)
  for (const nb of state.neighbours || []) {
    if (nb.far) continue;      // no way from home: nothing to default
    // saves from before the climate: the region site's weather, from the world made again
    const reg = world && world.neighbours && Object.values(world.neighbours).find(r => r.site === nb.site && nb.site != null);
    if (reg && nb.climate === undefined) { nb.climate = reg.climate || null; if (nb.origin) Object.assign(nb.origin, { climate: reg.climate, passCold: reg.passCold, fordWet: reg.fordWet }); }
    wayDefaults(nb, reg ? { ...nb.origin, passCold: reg.passCold, fordWet: reg.fordWet } : nb.origin || {});
  }
  if (!state.trade.pending) state.trade.pending = [];
  state.v = Math.max(state.v || 1, state.living ? 4 : 3);
  return state;
}

// One season for the neighbours and the trade that does not hang on hands: opening, asks, dying out and settling again.
export function stepNeighbours(state, world, say) {
  const T = state.trade || (state.trade = newTrade());
  const st = state.settlements[0], when = `${SEASONS[state.season]}, year ${state.year}`;
  // goods from a two-season run come home at the end of the next season (its carriers held through it)
  const now = state.year * 4 + state.season;
  if (T.pending && T.pending.length) {
    const word = SEASONS[state.season].toLowerCase();
    for (const p of T.pending) {
      if (p.year * 4 + p.season >= now) continue;
      if (st) {
        st.store[p.get] = (st.store[p.get] || 0) + p.n;
        const y = st.year; y.tradeIn = y.tradeIn || {}; y.tradeIn[p.get] = (y.tradeIn[p.get] || 0) + p.n;
      }
      const r = T.runs.find(q => q.id === p.run), nb = neighbourOf(state, p.to);
      if (r) r.last = `Last ${word}: the carriers came home from ${nb ? nb.name : 'the far end'} with ${Math.round(p.n)} ${GOOD_NAMES[p.get]}.`;
    }
    T.pending = T.pending.filter(p => p.year * 4 + p.season >= now);
  }
  // a year in which runs went wears the track (bumped once, after the winter's runs)
  if (state.season === 3) for (const nb of state.neighbours || []) {
    if (nb.ranYear === state.year && nb.wornYear !== state.year) {
      nb.wornYear = state.year;
      nb.used = (nb.used || 0) + 1;
      if (nb.way !== 'sea' && nb.used === WEAR_YEARS) {
        const line = `The track to ${nb.name} is worn into a road.`;
        T.log.push({ year: state.year, in: {}, out: {}, note: line });
        say(`${when}. ${line}`);
      }
    }
  }
  for (const nb of state.neighbours || []) {
    if (nb.dead) {
      if (state.living) continue;   // on the region map a dead village stays a ruin till a daughter party takes it (villages.js)
      if (!nb.deadTold) { nb.deadTold = state.year; say(`${when}. No smoke rises from ${nb.name}. Those who lived there are dead or gone.`); }
      else if (state.season === 0 && state.year - nb.deadTold >= RESETTLE && nb.origin) {
        const o = { ...nb.origin, bands: nb.origin.bands.map(n => Math.round(n * 0.4)), houses: Math.ceil(nb.origin.houses * 0.4), seed: (nb.origin.seed + state.year) >>> 0 };
        const fresh = newRough(o);
        Object.assign(nb, fresh, { origin: nb.origin, edge: nb.edge, way: nb.way, site: nb.site, tiles: nb.tiles, bearing: 0, deadTold: 0 });
        say(`${when}. A household group has settled at ${nb.name} again, a few hearths where the old village stood.`);
      }
      continue;
    }
    stepRough(state, nb);
  }
  stepWorld(state, world, say);
  stepDaughters(state, world, say);
  stepKnowledge(state, world, say);
  // Trade opens from year 12 with a way out (Dustin 2026-12-01: no year of food needed, so a place can live by
  // other goods and buy its food in).
  if (!T.open && st && st.kind !== 'band' && state.year >= TRADE_YEAR) {
    const nb = (state.neighbours || []).find(n => !n.dead && !n.far && (n.way === 'road' || (world && world.dock && st.dockHands > 0)));
    if (nb) {
      T.open = true; T.openedYear = state.year;
      say(`${when}. Folk from ${nb.name} came ${nb.way === 'sea' ? 'by boat' : 'down the road'} with ${nb.kind === 'fish' ? 'fish' : nb.kind === 'wood' ? 'hides' : nb.kind === 'farm' ? 'grain' : 'wool'} and asked what we had to spare. The Trade tab is open.`);
    }
  }
  // Hunger asks (P8): once in a year it goes hungry, if it has something to offer. An ask not answered by the next season lapses.
  if (T.ask && T.ask.year * 4 + T.ask.season < state.year * 4 + state.season - 1) T.ask = null;
  if (!T.ask) for (const nb of state.neighbours || []) {
    if (nb.dead || !nb.hungry || nb.askedYear === state.year) continue;
    if (!T.open && !nb.daughter) continue;   // before trade opens only our own daughters ask
    if (state.living && nb.askHome !== state.year) continue;   // it asks its strongest near neighbour: here, only when that is us
    const food = ['grain', 'fish', 'meat'].filter(g => sendable(state, st, g) >= 10).sort((a, b) => st.store[b] - st.store[a])[0];
    if (!food) continue;
    const n = Math.min(Math.round(sendable(state, st, food) * 0.5 / 10) * 10, Math.max(10, Math.round(needIn(nb) * 0.6 / 10) * 10));
    if (n < 10) continue;
    const goods = tradeGoods().filter(g => !POOL[g] || POOL[g] === 'tools').filter(g => (nb.store[g] || 0) >= 3).sort((a, b) => (nb.store[b] * BASE[b]) - (nb.store[a] * BASE[a]));
    const get = goods[0];
    if (!get) continue;
    // what it is worth to them, but never more than half again its plain worth: a hungry folk offers well, not wildly
    const m = Math.max(1, Math.round(Math.min(nb.store[get] * 0.6, n * worth(nb, food) / worth(nb, get) * 0.8, n * BASE[food] / BASE[get] * 1.5)));
    nb.askedYear = state.year;
    T.ask = { to: nb.id, give: food, n, get, m, year: state.year, season: state.season };
    say(`${when}. ${nb.name} asks for ${n} ${GOOD_NAMES[food]}; they offer ${m} ${GOOD_NAMES[get]}.`);
    break;
  }
  // a line a year for the Ledger
  if (state.season === 3 && T.open && st && st.lastYear) {
    const ly = st.lastYear, tin = ly.tradeIn || {}, tout = ly.tradeOut || {};
    if (Object.keys(tin).length || Object.keys(tout).length) {
      T.log.push({ year: state.year, in: roundAll(tin), out: roundAll(tout) });
      if (T.log.length > 60) T.log.shift();
    }
  }
}
// a part of a good still shows as one, so a year never reads 'sent nothing' when something went
const roundAll = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v > 0.01).map(([k, v]) => [k, Math.max(1, Math.round(v))]));

// The player's answer to a neighbour's ask: Give moves the goods (they fetch it themselves) and raises its bearing.
export function answerAsk(state, give) {
  const T = state.trade, a = T && T.ask;
  if (!a) return false;
  const st = state.settlements[0], nb = neighbourOf(state, a.to);
  T.ask = null;
  if (!nb || nb.dead) return false;
  if (give) {
    const n = Math.min(a.n, sendable(state, st, a.give)), m = Math.min(a.m * (a.n ? n / a.n : 0), nb.store[a.get] || 0);
    st.store[a.give] -= n; nb.store[a.give] = (nb.store[a.give] || 0) + n;
    nb.store[a.get] -= m; st.store[a.get] += m;
    const y = st.year; y.tradeIn = y.tradeIn || {}; y.tradeOut = y.tradeOut || {};
    y.tradeOut[a.give] = (y.tradeOut[a.give] || 0) + n; y.tradeIn[a.get] = (y.tradeIn[a.get] || 0) + m;
    nb.bearing = clamp((nb.bearing || 0) + 0.15, -1, 1);
    if (nb.helped) nb.helped[0] = (nb.helped[0] || 0) + 1;   // remembered: who helped in hard times (id 0 is us)
    helpedDaughter(state, nb, true);
  } else { nb.bearing = clamp((nb.bearing || 0) - 0.05, -1, 1); if (nb.refused) nb.refused[0] = (nb.refused[0] || 0) + 1; helpedDaughter(state, nb, false); }
  return true;
}
// Bearing as a word only (phase 5 uses it).
export const bearingWord = b => b >= 0.6 ? 'friendly' : b >= 0.25 ? 'warm' : b > -0.25 ? 'civil' : b > -0.6 ? 'cool' : 'wary';

// What the neighbour has plenty of and is short of, from its store (the Trade tab's line).
export function plentyShort(nb) {
  const goods = tradeGoods().filter(g => g !== 'milk' && g !== 'wild');
  const plenty = goods.filter(g => (nb.store[g] || 0) >= 5 && shareOf(nb, g) >= 1.5 && (!POOL[g] || POOL[g] === 'tools' ? true : g === 'grain' || nb.store[g] > 20)).sort((a, b) => shareOf(nb, b) - shareOf(nb, a)).slice(0, 3);
  const short = ['grain', 'wood', 'clothing', 'tools', 'hides', 'wool', 'stone', 'cloth'].filter(g => shareOf(nb, g) < 0.5).sort((a, b) => shareOf(nb, a) - shareOf(nb, b)).slice(0, 3);
  return { plenty, short };
}
export { roughFolk };

// --- the market (Dustin 2026-12-03) ---
// A market hires traders (a Jobs row) who run the flow of goods on their own: by the player's standing orders per good
// ("Sell past N", "Buy when under M"), or, on Auto, by the village's own wants (sell past half again its want, buy under
// four fifths). Each trader carries what one carrier on foot does (by sea, four to a boat); more traders haggle better.
// Pedlars come to the market from villages we know, now and then, with a good we are short of. Hand runs go on as ever.
// The pedlars' roll is its own hash, never the sim's rng, so a game without a market runs exactly as before.
export const MARKET_CREW = 6, MARKET_TRADERS = 4;      // most traders a market takes; the crew it starts with
export const MARKET_FOLK = 80;                          // folk before a market may be raised (and trade open)
export const MARKET_SELL = 1.5, MARKET_BUY = 0.8;      // Auto: sell past this share of the want, buy under this
const PEDLAR_CHANCE = 0.35;
export const MARKET_STEPS = [0, 5, 10, 20, 30, 40, 60, 80, 120, 160, 240];
// goods the market deals in (milk and wild food do not keep for the road)
export const marketGoods = () => Object.keys(BASE).filter(g => g !== 'milk' && g !== 'wild');
export const hasMarket = st => !!st && (st.buildings || []).some(b => b.type === 'market' && b.built);
export function marketOf(state) {
  const T = state.trade || (state.trade = newTrade());
  if (!T.market) T.market = { auto: true, orders: {}, last: [] };
  if (!T.market.orders) T.market.orders = {};
  if (!T.market.last) T.market.last = [];
  return T.market;
}
// set one standing order: kind 'sell' or 'buy', n a number or null (off)
export function setOrder(state, g, kind, n) {
  const M = marketOf(state), o = M.orders[g] || (M.orders[g] = {});
  if (n == null || !(n >= 0)) delete o[kind]; else o[kind] = Math.round(n);
  if (o.sell == null && o.buy == null) delete M.orders[g];
}
// What the traders would sell and buy now: [{ g, n }] each, most pressing first.
export function marketPlan(state, st) {
  const M = marketOf(state), sells = [], buys = [];
  for (const g of marketGoods()) {
    const have = st.store[g] || 0, can = sendable(state, st, g);
    if (M.auto) {
      const sh = shareOf(st, g);
      if (sh > MARKET_SELL && can >= 1 && !PERISH_SELL_NO[g]) sells.push({ g, n: Math.min(can, (holdOf(st, g) - wantOf(st, g) * 1.2) / weight(g)), k: sh });
      else if (sh < MARKET_BUY && !PERISH[g] && (!POOL[g] || g === 'grain' || g === 'tools')) buys.push({ g, n: Math.max(0, (wantOf(st, g) - holdOf(st, g)) / weight(g)), k: sh });
    } else {
      const o = M.orders[g];
      if (!o) continue;
      if (o.sell != null && have > o.sell && can >= 1) sells.push({ g, n: Math.min(can, have - o.sell), k: have / Math.max(1, o.sell) });
      if (o.buy != null && have < o.buy) buys.push({ g, n: o.buy - have, k: have / Math.max(1, o.buy) });
    }
  }
  return { sells: sells.filter(x => x.n >= 1).sort((a, b) => b.k - a.k), buys: buys.filter(x => x.n >= 1).sort((a, b) => a.k - b.k) };
}
const PERISH_SELL_NO = { milk: 1, wild: 1 };
// villages the traders and pedlars deal with: known, alive, within reach, back within the season
function marketPartners(state) {
  return (state.neighbours || []).filter(nb => !nb.dead && !nb.far && nb.days != null && nb.days <= LINK_DAYS && !twoSeasons(nb) && isKnown(state, nb));
}
// The reeve's word on the market panel: the good most short and the one most spare.
export function marketAdvice(state, st) {
  const gs = marketGoods().filter(g => !POOL[g] || g === 'grain' || g === 'tools');
  const short = gs.filter(g => shareOf(st, g) < 1).sort((a, b) => shareOf(st, a) - shareOf(st, b))[0];
  const spare = gs.filter(g => sendable(state, st, g) >= 5 && shareOf(st, g) > 1.2).sort((a, b) => shareOf(st, b) - shareOf(st, a))[0];
  if (!short && !spare) return 'The reeve would leave the market be: nothing runs short, nothing piles up.';
  if (!short) return `The reeve would sell ${GOOD_NAMES[spare]}; nothing runs short.`;
  if (!spare) return `The reeve would buy ${GOOD_NAMES[short]}, but has little to spare for it.`;
  return `The reeve would buy ${GOOD_NAMES[short]} and sell ${GOOD_NAMES[spare]}.`;
}
// The season at the market: the traders' deals, then perhaps a pedlar. traders: the hands the board gave.
export function stepMarket(state, st, traders) {
  const T = state.trade;
  if (!T || !T.open || !hasMarket(st)) return;
  const M = marketOf(state), season = state.season;
  M.last = []; M.lastAt = state.year * 4 + season;
  for (const b of st.buildings) if (b.type === 'market' && b.built) b.hands = traders;   // the folk stand at the stalls (folk.js)
  const y = st.year; y.tradeIn = y.tradeIn || {}; y.tradeOut = y.tradeOut || {};
  const bonus = 1 + 0.10 * Math.min(traders, MARKET_CREW) / MARKET_CREW;
  const partners = marketPartners(state).filter(nb => !shutWhy(nb, season, st));
  const moveIn = (g, n) => { st.store[g] = (st.store[g] || 0) + n; y.tradeIn[g] = (y.tradeIn[g] || 0) + n; };
  const moveOut = (g, n) => { st.store[g] -= n; y.tradeOut[g] = (y.tradeOut[g] || 0) + n; };
  // one deal: give up to n of `give` to nb for `get` (want: the most of `get` worth having), with h traders
  const deal = (nb, give, n, get, want, who) => {
    const loss = keepOf(nb);
    n = Math.floor(Math.min(n, sendable(state, st, give)));
    if (n < 1) return 0;
    if (want != null) {   // buying: send no more than brings in what is wanted
      const d = offer(nb, give, n * (PERISH[give] ? loss : 1), get);
      const back = d.back * bonus * (PERISH[get] ? loss : 1);
      if (back <= 0) return 0;
      if (back > want) n = Math.max(1, Math.floor(n * want / back));
    }
    const o = offer(nb, give, n * (PERISH[give] ? loss : 1), get, false);
    if (o.took <= 0) return 0;
    const sent = Math.min(n, PERISH[give] ? o.took / loss : o.took);
    const extra = Math.min(o.back * (bonus - 1), Math.max(0, (nb.store[get] || 0) - 0));
    nb.store[get] -= extra;
    const got = (o.back + extra) * (PERISH[get] ? loss : 1);
    moveOut(give, sent); moveIn(get, got);
    nb.ranYear = state.year;
    M.last.push({ who, to: nb.id, name: nb.name, give, n: Math.round(sent), get, m: Math.round(got) });
    return sent;
  };
  let hands = Math.max(0, traders);
  if (hands >= 1 && partners.length) {
    const plan = marketPlan(state, st);
    // what to pay with when buying and nothing is set to sell: the good held most past its want
    const payWith = (not, nb) => marketGoods().filter(g => g !== not && !PERISH[g] && sendable(state, st, g) >= 3 && shareOf(st, g) > 1 && scarcity(nb, g) >= 0.7)
      .sort((a, b) => shareOf(st, b) - shareOf(st, a))[0];
    const pairs = [];
    const buys = plan.buys.slice(), sells = plan.sells.slice();
    for (const b of buys) {
      // the partner with most of it to spare
      const nb = partners.filter(v => spareOf(v, b.g) >= 2).sort((p, q) => spareOf(q, b.g) - spareOf(p, b.g))[0];
      if (!nb) continue;
      const s = sells.find(x => x.g !== b.g && x.n >= 1 && scarcity(nb, x.g) >= 0.7);
      const give = s ? s.g : payWith(b.g, nb);
      if (!give) continue;
      pairs.push({ nb, give, n: s ? s.n : sendable(state, st, give) * 0.5, get: b.g, want: b.n, s });
      if (s) s.n = 0;
    }
    for (const s of sells) if (s.n >= 1) {
      // sell to whoever values it most, for what we are least well off in that they can spare
      const nb = partners.filter(v => scarcity(v, s.g) >= 0.7).sort((p, q) => worth(q, s.g) - worth(p, s.g))[0];
      if (!nb) continue;
      const get = marketGoods().filter(g => g !== s.g && !PERISH[g] && spareOf(nb, g) >= 2 && shareOf(st, g) < MARKET_SELL).sort((a, b) => shareOf(st, a) - shareOf(st, b))[0];
      if (!get) continue;
      pairs.push({ nb, give: s.g, n: s.n, get, want: null });
    }
    for (const p of pairs) {
      if (hands < 1) break;
      const per = p.nb.way === 'sea' ? loadOf(p.nb, season) / BOAT_HANDS : loadOf(p.nb, season);
      const h = Math.min(hands, Math.ceil(p.n / per));
      const n = Math.min(p.n, p.nb.way === 'sea' ? Math.floor(h / BOAT_HANDS) * loadOf(p.nb, season) : h * per);
      if (n < 1) continue;
      if (deal(p.nb, p.give, n, p.get, p.want, 'traders') > 0) hands -= h;
    }
  }
  // a pedlar, about a season in three but winter, from a village we know, with a good we are short of
  const roll = mulberry32(((state.seed >>> 0) ^ Math.imul(state.year * 4 + season + 1, 0x9e3779b1)) >>> 0);
  roll();
  if (season !== 3 && roll() < PEDLAR_CHANCE) {
    const from = marketPartners(state);
    const nb = from.length ? from[Math.floor(roll() * from.length)] : null;
    if (nb) {
      const g = marketGoods().filter(x => !PERISH[x] && shareOf(st, x) < 1 && spareOf(nb, x) >= 2).sort((a, b) => shareOf(st, a) - shareOf(st, b))[0];
      if (g) {
        const want = Math.min(10 + 2 * Math.min(traders, MARKET_CREW), spareOf(nb, g), Math.max(2, (wantOf(st, g) - holdOf(st, g)) / weight(g)));
        const pay = marketGoods().filter(x => x !== g && !PERISH[x] && sendable(state, st, x) >= 2 && scarcity(nb, x) >= 0.7).sort((a, b) => shareOf(st, b) - shareOf(st, a))[0];
        if (pay && want >= 1) {
          const d = offer(nb, pay, sendable(state, st, pay), g);
          if (d.back > 0) {
            const n = Math.max(1, Math.min(sendable(state, st, pay), d.took * Math.min(1, want / d.back)));
            const o = offer(nb, pay, n, g, false);
            if (o.took > 0) {
              moveOut(pay, o.took); moveIn(g, o.back);
              M.pedlars = (M.pedlars || 0) + 1;
              M.last.push({ who: 'pedlar', to: nb.id, name: nb.name, give: pay, n: Math.round(o.took), get: g, m: Math.round(o.back) });
            }
          }
        }
      }
    }
  }
  M.moved = (M.moved || 0) + M.last.reduce((a, d) => a + d.n + d.m, 0);
}
// The market's season in words, one line.
export function marketWords(M) {
  if (!M || !M.last || !M.last.length) return 'Last season: nothing changed hands at the market.';
  return 'Last season: ' + M.last.map(d => `${d.who === 'pedlar' ? 'a pedlar from ' + d.name + ' brought' : 'traders got'} ${Math.max(1, d.m)} ${GOOD_NAMES[d.get]} for ${Math.max(1, d.n)} ${GOOD_NAMES[d.give]}${d.who === 'pedlar' ? '' : ' at ' + d.name}`).join('; ') + '.';
}
