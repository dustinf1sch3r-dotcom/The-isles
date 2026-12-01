// Trade with the neighbour (docs/phase1-trade-plan.md, sections 2-4). Pure logic: no DOM; runs under node.
//
// The first neighbour is a rough village (src/rough.js) off the map edge, at the end of a road or across the water.
// Trade opens from year 12 once the village has a way out. The player sets trade runs as
// standing orders: send N of a good, in the chosen seasons, for a good of theirs. Carriers (a Jobs row) take the
// hands each run asks; the neighbour sends back by what the two goods are worth to it, which is set by how short of
// each it is. Kept goods are never sent. In its hunger years the neighbour asks for food once.
import { GOODS, MATERIALS, NEED, FUEL, CLOTH_WEAR, TOOL_WEAR, SEASONS, folkOf, needOf, storeTotal, rand } from './sim.js';
import { newRough, stepRough, roughFolk, roughKinds } from './rough.js';

export const TRADE_YEAR = 12;     // trade opens from this year (P3)
export const FOOT_LOAD = 12;      // measures a carrier takes on foot
export const BOAT_LOAD = 60, BOAT_HANDS = 4;   // a boat and its four take sixty
export const RESETTLE = 10;       // years before a new household group settles where a neighbour died out
const LOSS = { road: 0.2, sea: 1 / 3 };   // perishables lost on the way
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
function offer(nb, give, n, get, dry = true) {
  if (n <= 0) return { took: 0, back: 0 };
  const store = dry ? { ...nb.store } : nb.store, v = dry ? { ...nb, store } : nb;
  let took = 0, back = 0;
  const steps = Math.max(1, Math.min(8, Math.ceil(n / 5))), piece = n / steps;
  for (let k = 0; k < steps; k++) {
    if (scarcity(v, give) < 0.7) break;                  // it has enough of it
    const p = Math.min(piece, roomOf(v, give));
    if (p <= 0) break;
    const q = Math.min(p * worth(v, give) / worth(v, get), spareOf(v, get));
    if (q <= 0.01) break;
    const p2 = q < p * worth(v, give) / worth(v, get) ? q * worth(v, get) / worth(v, give) : p;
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
  const loss = PERISH[run.give] ? 1 - LOSS[nb.way] : 1;
  const o = offer(nb, run.give, n * loss, run.get);
  return Math.round(o.back * (PERISH[run.get] ? 1 - LOSS[nb.way] : 1));
}

export const neighbourOf = (state, id) => (state.neighbours || []).find(n => n.id === id) || null;

// Hands a run asks for this season: one carrier for twelve on foot; a boat and four for sixty by sea.
export function carriersFor(nb, n, season) {
  if (!nb || n <= 0) return 0;
  if (nb.way === 'sea') return season === 3 ? 0 : Math.ceil(n / BOAT_LOAD) * BOAT_HANDS;
  return Math.ceil(n / (FOOT_LOAD * (season === 3 ? 0.5 : 1)));
}
const due = (run, season) => run.when.includes(season);
// All the carriers the runs due this season ask for (the Carriers row's want).
export function carryWant(state, st, season) {
  const T = state.trade;
  if (!T || !T.open) return 0;
  let n = 0;
  for (const r of T.runs) if (due(r, season)) n += carriersFor(neighbourOf(state, r.to), Math.min(r.n, sendable(state, st, r.give)), season);
  return n;
}

// The season's trade runs, with the carriers the Jobs board gave. Returns the hands not used.
export function runTrade(state, st, hands) {
  const T = state.trade;
  if (!T || !T.open) return hands;
  const season = state.season, when = `${SEASONS[season]}, year ${state.year}`;
  const y = st.year; y.tradeIn = y.tradeIn || {}; y.tradeOut = y.tradeOut || {};
  for (const r of T.runs) {
    if (!due(r, season)) continue;
    const nb = neighbourOf(state, r.to), word = SEASONS[season].toLowerCase();
    if (!nb || nb.dead) { r.last = `Last ${word}: no one at ${nb ? nb.name : 'the far end'} to trade with.`; continue; }
    if (nb.way === 'sea' && season === 3) { r.last = 'No boats go out in winter.'; continue; }
    const can = Math.min(r.n, sendable(state, st, r.give));
    if (can <= 0) { r.last = `Last ${word}: no ${GOOD_NAMES[r.give]} to spare${T.keep[r.give] || (POOL[r.give] === 'food' && T.keep.food) ? ' (kept)' : ''}.`; r.dry = 0; continue; }
    const ask = carriersFor(nb, can, season), h = Math.min(hands, ask);
    hands -= h;
    const load = nb.way === 'sea' ? Math.floor(h / BOAT_HANDS) * BOAT_LOAD : h * FOOT_LOAD * (season === 3 ? 0.5 : 1);
    const send = Math.min(can, load);
    if (send <= 0) { r.last = `Last ${word}: no carriers to spare.`; continue; }
    const loss = 1 - LOSS[nb.way];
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
    st.store[r.get] += got;
    r.dry = 0;
    r.last = `Last ${word}: sent ${Math.round(sent)} ${GOOD_NAMES[r.give]}, came back with ${Math.round(got)} ${GOOD_NAMES[r.get]}.`;
    y.tradeOut[r.give] = (y.tradeOut[r.give] || 0) + sent; y.tradeIn[r.get] = (y.tradeIn[r.get] || 0) + got;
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
  const theirs = all.filter(g => g !== give && spareOf(nb, g) >= 3);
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
    o = { ...r, id: 1, name: reg.name, kind: reg.kind, way: reg.way, seed: state.seed, site: reg.site, tiles: reg.tiles, ang: reg.ang };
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

// Called from newSim and upgrade: every game has its neighbour and the trade state (P9).
export function ensureNeighbours(state, world) {
  if (!state.trade) state.trade = newTrade();
  if (!state.neighbours || !state.neighbours.length) state.neighbours = world ? [firstNeighbour(state, world, state.start || 'farm')] : [];
  state.v = Math.max(state.v || 1, 2);
  return state;
}

// One season for the neighbours and the trade that does not hang on hands: opening, asks, dying out and settling again.
export function stepNeighbours(state, world, say) {
  const T = state.trade || (state.trade = newTrade());
  const st = state.settlements[0], when = `${SEASONS[state.season]}, year ${state.year}`;
  for (const nb of state.neighbours || []) {
    if (nb.dead) {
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
  // Trade opens from year 12 with a way out (Dustin 2026-12-01: no year of food needed, so a place can live by
  // other goods and buy its food in).
  if (!T.open && st && st.kind !== 'band' && state.year >= TRADE_YEAR) {
    const nb = (state.neighbours || []).find(n => !n.dead && (n.way === 'road' || (world && world.dock && st.dockHands > 0)));
    if (nb) {
      T.open = true; T.openedYear = state.year;
      say(`${when}. Folk from ${nb.name} came ${nb.way === 'sea' ? 'by boat' : 'down the road'} with ${nb.kind === 'fish' ? 'fish' : nb.kind === 'wood' ? 'hides' : nb.kind === 'farm' ? 'grain' : 'wool'} and asked what we had to spare. The Trade tab is open.`);
    }
  }
  // Hunger asks (P8): once in a year it goes hungry, if it has something to offer. An ask not answered by the next season lapses.
  if (T.ask && T.ask.year * 4 + T.ask.season < state.year * 4 + state.season - 1) T.ask = null;
  if (T.open && !T.ask) for (const nb of state.neighbours || []) {
    if (nb.dead || !nb.hungry || nb.askedYear === state.year) continue;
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
const roundAll = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]).filter(([, v]) => v > 0));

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
  } else nb.bearing = clamp((nb.bearing || 0) - 0.05, -1, 1);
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
