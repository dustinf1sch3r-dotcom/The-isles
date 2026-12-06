// Satellite villages (Dustin 2026-12-04): the headman sends families (or a whole clan) from home to an empty place on
// known land. Each satellite is a full village running the same families sim (families.js stepTribe) as its own nested
// tribe, leaning on one MAIN work chosen at founding. Standing orders move goods each season between the headman's
// store at home and the satellite leader's store, carried by porters fed like traders' carriers. A satellite's
// loyalty is its own tribe's loyalty, less the road, plus gifts, less heavy taking; low, it refuses to send; under
// BREAK two whole years, it breaks away: it stays where it stands in the home region, its own village (independent,
// broke), stepped on, no orders. A clan that leaves home (families.js yearEnd puts it in state.leaving) founds a free
// village of its own (clanLeaves) at ctx.freeSpot (revamp.js: the nearest land FREE_OUT tiles past home).
// Its road from home (revamp/roads.js) is kept as s.road, worn by s.trod, the porters' loads carried on it.
// Places are tiles of the 384 home region: { key, u, v, name, days, by: 'land' } (revamp.js placeHere).
// No DOM; runs under node. Satellite tribes draw on their own counted rngs, seeded from home's seed and the satellite
// id, so home's rolls never move.
import { newTribe, stepTribe, saveTribe, loadTribe, tribeFolk, tribeLoyalty, folkOf, wealthOf, worthOf, has, give, take,
  payFood, foodWorth, headmanFamily, PROFS, CARRY, EAT, EATS, DUES } from './families.js';
import { feast, feastCost, feastHeld } from './rule.js';

export const MAIN_WORKS = ['quarryman', 'woodcutter', 'fisher', 'herder', 'hunter', 'claydigger', 'farmer'];
export const ROAD_FREE = 2, ROAD_PULL = 1;      // loyalty lost a day of road past two
export const ORDER_KEEP = 2;   // seasons of its own eating a household keeps back from a standing order
export const REFUSE_AT = 35, BREAK_AT = 20, BREAK_SEASONS = 8;
export const LIFT_FADE = 0.9, GIFT_LIFT = 6, LIFT_MAX = 30, TAKE_PULL = 60, TAKE_MAX = 30;
// resentment (sat.grudge): what is taken beyond what the village can spare (SPARE of its wealth a season) is
// remembered, fading only GRUDGE_FADE a season; orders still standing while it refuses add to it ('they keep
// asking'); gifts and goods sent out ease it. It pulls loyalty down (at most GRUDGE_MAX) even while nothing is taken.
export const SPARE = 0.01, GRUDGE_PULL = 80, GRUDGE_FADE = 0.97, GRUDGE_ASK = 2, GRUDGE_EASE = 60, GRUDGE_MAX = 60, BITTER_AT = 5, BASIS_HEAD = 50;
export const ORDER_GOODS = ['wheat:1', 'wood', 'stone', 'clay', 'hides', 'wool', 'fish:1', 'meat:1', 'tools:1', 'clothing:1', 'pottery:1'];
const DAY = 1 / 90;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const GOOD_WORD = { 'wheat:1': 'grain', 'fish:1': 'fish', 'meat:1': 'meat', 'tools:1': 'tools', 'clothing:1': 'clothes', 'pottery:1': 'pots' };
export const goodWord = g => GOOD_WORD[g] || g.split(':')[0];

// satellites are kept beside the tribe, never inside it (saveTribe would write their rngs and markets)
export function satsOf(home) {
  if (!Object.getOwnPropertyDescriptor(home, 'satellites')) Object.defineProperty(home, 'satellites', { value: [], writable: true, enumerable: false, configurable: true });
  return home.satellites;
}
export const liveSats = home => satsOf(home).filter(s => !s.gone);
const homeSeed = home => (home.rng && home.rng.mark ? home.rng.mark().seed : 1);

// porters for n of a good over `days`: carriers and their food on the road, there and back (as families.js carryOut)
export function porterFood(n, days) { const carriers = Math.ceil(n / CARRY); return { carriers, food: carriers * days * 2 * EAT * DAY }; }

// Can these families go? { ok, why }
export function canSend(home, families, place, main) {
  if (!families.length) return { ok: false, why: 'No one to send.' };
  if (families.some(f => f.id === home.headman)) return { ok: false, why: 'Your own household stays at home.' };
  if (!place || !place.key) return { ok: false, why: 'No place chosen.' };
  if (main && !PROFS[main]) return { ok: false, why: 'No such work.' };
  if (satsOf(home).some(s => !s.gone && s.key === place.key)) return { ok: false, why: 'Our folk already hold that place.' };
  if (home.families.length - families.length < 2) return { ok: false, why: 'Home would be left too few.' };
  return { ok: true };
}

// families move from home into a village's tribe t, their clans with them; home keeps only clans it still has
function takeIn(home, t, families) {
  for (const f of families) {
    home.families.splice(home.families.indexOf(f), 1);
    if (!t.clans.some(c => c.id === f.clan)) {
      const c = home.clans.find(c => c.id === f.clan);
      t.clans.push({ id: f.clan, name: c ? c.name : 'the settlers', head: f.id, loyal: f.loyal, happy: f.happy, protest: false, lowYears: 0 });
    }
    f.house = 'own'; f.tier = 1; f.build = null; f.gift = 0; f.feast = 0; f.slight = 0; f.favour = 0;
    t.families.push(f);
  }
  home.clans = home.clans.filter(c => home.families.some(f => f.clan === c.id));
}

// More families go to one of our villages where it stands (the headman beside it, 'Settle here' in the panel): they
// join its tribe and take up its main work (a food work kept as at founding).
export function joinSatellite(home, sat, families, main = sat.main) {
  if (!sat || sat.gone || sat.independent || sat.broke || !sat.tribe) return { ok: false, why: 'That village is not ours to send to.' };
  if (!families.length) return { ok: false, why: 'No one to send.' };
  if (families.some(f => f.id === home.headman)) return { ok: false, why: 'Your own household stays at home.' };
  if (home.families.length - families.length < 2) return { ok: false, why: 'Home would be left too few.' };
  takeIn(home, sat.tribe, families);
  for (const f of families) if (f.prof !== main) { f.prof = main; f.skill = Math.min(f.skill, 0.3); f.part = {}; f.shop = null; }
  const n = families.reduce((a, f) => a + folkOf(f), 0);
  say(home, `${n} of our folk have gone to join ${sat.name}.`);
  return { ok: true, sat };
}

// A new satellite from home's families. place {key, name, days, by, P?}; main a profession; land a landLimits object.
export function newSatellite(home, families, place, main = 'farmer', land = null, independent = false) {
  const sats = satsOf(home);
  const id = (home.satNext = (home.satNext || 0) + 1);
  const t = newTribe(homeSeed(home) * 31 + id * 1009, 'farm');
  // newTribe's own folk are set aside: the families sent are the village
  t.families = []; t.clans = []; t.fields = []; t.log = []; t.buildings = []; t.dues = DUES; t.low = 0;
  t.year = home.year; t.season = home.season; t.main = main;
  if (land) t.land = land;
  takeIn(home, t, families);
  // the largest family leads (it is that village's headman, its store the village's treasury)
  const lead = families.reduce((a, f) => (folkOf(f) > folkOf(a) ? f : a), families[0]);
  t.headman = lead.id; t.headClan = lead.clan;
  t.nextId = Math.max(home.nextId, ...families.map(f => f.id + 1)) + 1000 * id;
  // the main work: every family takes it, but the leader keeps a food work when others go with him
  const FOOD = ['farmer', 'fisher', 'herder', 'hunter'];
  for (const f of families) {
    if (f === lead && families.length > 1 && !FOOD.includes(main)) { if (!FOOD.includes(f.prof)) f.prof = 'farmer'; continue; }
    if (f.prof !== main) { f.prof = main; f.skill = Math.min(f.skill, 0.3); f.part = {}; f.shop = null; }
  }
  const sat = { id, key: place.key, name: place.name, u: place.u ?? null, v: place.v ?? null, days: place.days || 1, by: place.by || 'land', main,
    orders: [], lift: 0, took: 0, gave: 0, loyal: tribeLoyalty(t), refusing: false, low: 0, gone: null, independent: !!independent,
    founded: home.year, log: [], tribe: t };
  sats.push(sat);
  return sat;
}

export function sendFamilies(home, families, place, main, land) {
  const at = place && satsOf(home).find(s => !s.gone && s.key === place.key);
  if (at) return joinSatellite(home, at, families, main);
  const c = canSend(home, families, place, main); if (!c.ok) return c;
  const n = families.reduce((a, f) => a + folkOf(f), 0);
  const sat = newSatellite(home, families, place, main, land);
  say(home, `${n} of our folk have gone to found ${place.name}, to live by ${PROFS[main]?.name.toLowerCase() || main}.`);
  return { ok: true, sat };
}

// A clan that has left the tribe founds a free village of its own (not ours: no orders, no loyalty to us).
export function clanLeaves(home, clan, families, place = null, land = null) {
  families = (families || []).filter(f => folkOf(f) > 0);   // a household already died out founds nothing
  if (!families.length) return null;
  for (const f of families) if (!home.families.includes(f)) home.families.push(f);   // yearEnd has already taken them out
  const P = place || { key: 'free' + clan.id, name: `${cap(clan.name)}'s steading`, days: 5, by: 'land' };
  const sat = newSatellite(home, families, P, families[0].prof, land, true);
  say(home, `${cap(clan.name)} have gone off and founded ${P.name}, beholden to no one.`);
  return sat;
}

const say = (home, text) => { home.log.push({ year: home.year, season: home.season, text, great: true }); if (home.log.length > 200) home.log.shift(); };

// --- orders and gifts ---
export function setOrder(home, sat, good, n, dir = 'home') {
  n = Math.max(0, Math.round(n)); if (!n || sat.independent) return null;
  const o = { good, n, dir: dir === 'out' ? 'out' : 'home', last: null };
  const was = sat.orders.findIndex(x => x.good === good && x.dir === o.dir);
  if (was >= 0) sat.orders[was] = o; else sat.orders.push(o);
  return o;
}
export function removeOrder(sat, i) { if (i >= 0 && i < sat.orders.length) sat.orders.splice(i, 1); }

// Carry q of a good from one store to another; the sender feeds the porters. Returns {q, food, why?}.
// keep: seasons of the sending household's own eating it holds back (orders keep ORDER_KEEP, so a standing order
// never eats the headman's or the leader's household out of food; a gift is the player's one-off and keeps none).
function carry(fromState, from, to, good, n, days, keep = 0) {
  let q = Math.floor(Math.min(n, has(from, good)));
  if (q <= 0) return { q: 0, food: 0, why: 'none to send' };
  let { food } = porterFood(q, days);
  // the porters' food comes out of the sender's food; any food sent (grain, fish, meat) is not there to feed them
  const isFood = EATS.includes(good), w = isFood ? worthOf(fromState, good) / worthOf(fromState, 'wheat:1') : 0;
  const spare = foodWorth(fromState, from) - folkOf(from) * EAT * keep;
  if (spare - q * w < food) {
    const why = keep && spare <= 0 ? 'food kept for the household' : 'no food for porters';
    if (!isFood) return { q: 0, food: 0, why };
    q = Math.floor(q - (food - (spare - q * w)) / Math.max(0.01, w));
    if (q > 0) food = porterFood(q, days).food;
    if (q <= 0 || spare - q * w < food) return { q: 0, food: 0, why };
  }
  take(from, good, q); give(to, good, q);
  payFood(fromState, from, food);
  return { q, food };
}

// The leader buys what an order sends home from the village's families, for grain from his store at market worth
// (so the main work's folk are paid for it and keep at it).
function gather(t, good, n) {
  const lead = t.treasury; let need = Math.floor(n - has(lead, good));
  const w = worthOf(t, good) / worthOf(t, 'wheat:1');
  for (const f of t.families) {
    if (need <= 0) break; if (f === lead) continue;
    const q = Math.floor(Math.min(need, has(f, good), has(lead, 'wheat:1') / Math.max(0.01, w)));
    if (q <= 0) continue;
    take(f, good, q); give(lead, good, q); give(f, 'wheat:1', take(lead, 'wheat:1', q * w)); need -= q;
  }
}
// A one-off gift from the headman's store: carried like an order, and remembered (lift fades LIFT_FADE a season)
export function giftTo(home, sat, good = 'wheat:1', n = 20) {
  if (sat.gone || sat.independent) return 0;
  const r = carry(home, home.treasury, sat.tribe.treasury, good, n, sat.days);
  sat.giftLast = { q: r.q, why: r.why || null, year: home.year, season: home.season };   // the panel's line on it
  if (!r.q) return 0;
  const w = r.q * worthOf(home, good) / Math.max(1, tribeFolk(sat.tribe));
  sat.lift = clamp(sat.lift + w * GIFT_LIFT, -1e9, LIFT_MAX);
  sat.grudge = Math.max(0, (sat.grudge || 0) - r.q * worthOf(home, good) / wealthAll(sat.tribe) * GRUDGE_EASE);
  return r.q;
}

// what a village's spare is measured against: its wealth, but never under BASIS_HEAD a head (a poor young village)
const wealthAll = t => Math.max(BASIS_HEAD * tribeFolk(t), 1, t.families.reduce((a, f) => a + wealthOf(t, f), 0));

// --- each season, after home's stepTribe ---
export function stepSatellites(home, ctx = {}) {
  for (const L of home.leaving || []) {
    const P = ctx.freeSpot ? ctx.freeSpot(satsOf(home)) : null;
    clanLeaves(home, L.clan, L.families, P, P && ctx.landFor ? ctx.landFor(P) : null);
  }
  home.leaving = [];
  for (const sat of satsOf(home)) {
    if (sat.gone) continue;
    const t = sat.tribe;
    // the leader holds the harvest feast as soon as his store allows (a satellite has no player to remember it)
    if (t.season === 2 && !feastHeld(t) && feastCost(t, 'tribe').can) feast(t, 'tribe');
    // the main work is never given up: the leader keeps its families in food from his store (their wage)
    for (const f of t.families) {
      if (f.prof !== sat.main || f === t.treasury) continue;
      if ((f.lean || 0) >= 3) f.lean = 2;
      const short = folkOf(f) * EAT * 1.5 - foodWorth(t, f);
      if (short > 0) give(f, 'wheat:1', take(t.treasury, 'wheat:1', short));
    }
    stepTribe(t);
    // a village has no player to lose the game: when its folk overthrow their leader (a rising, or long disloyalty),
    // the largest family left leads it on; only a village with no one left is no more
    if (t.over && t.families.some(f => folkOf(f) > 0)) newLeader(home, sat);
    if (t.over || !t.families.length) { sat.gone = 'died'; say(home, `${sat.name} is no more.`); continue; }
    if (sat.independent) continue;
    const winter = home.season === 0 ? 0.5 : 1;   // home has already turned the season: 0 means the step was winter
    let took = 0, gave = 0, porters = 0, asked = 0;
    for (const o of sat.orders) {
      if (o.dir === 'home' && sat.refusing) { o.last = { q: 0, food: 0, why: 'refusing' }; asked += o.n * worthOf(home, o.good); continue; }
      if (o.dir === 'home') gather(t, o.good, o.n * winter);
      const [fs, from, to] = o.dir === 'home' ? [t, t.treasury, home.treasury] : [home, home.treasury, t.treasury];
      o.last = carry(fs, from, to, o.good, o.n * winter, sat.days, ORDER_KEEP);
      if (o.last.q > 0) porters += porterFood(o.last.q, sat.days).carriers;
      const w = o.last.q * worthOf(home, o.good);
      if (o.dir === 'home') took += w; else gave += w;
    }
    // the road home wears in with every load carried on it (revamp/roads.js roadLook): s.trod loads all told, s.porters last season's
    sat.porters = porters; sat.trod = (sat.trod || 0) + porters;
    // loyalty: their own, less the road, plus gifts and goods sent out, less heavy taking (about a year's worth)
    sat.took = sat.took * 0.75 + took; sat.gave = sat.gave * 0.75 + gave; sat.lift *= LIFT_FADE;
    const folk = Math.max(1, tribeFolk(t)), wealth = Math.max(1, t.families.reduce((a, f) => a + wealthOf(t, f), 0));
    // resentment: taken beyond what it can spare, asked while refusing, eased by goods sent out
    const basis = wealthAll(t), spare = SPARE * basis;
    let g = (sat.grudge || 0) * GRUDGE_FADE + Math.max(0, took - spare) / basis * GRUDGE_PULL;
    if (asked > 0) g += GRUDGE_ASK * Math.min(1, asked / spare);
    sat.grudge = Math.max(0, g - gave / basis * GRUDGE_EASE);
    const road = Math.max(0, sat.days - ROAD_FREE) * ROAD_PULL;
    const gifts = Math.min(LIFT_MAX, sat.gave / folk * GIFT_LIFT) + sat.lift;
    const taking = Math.min(TAKE_MAX, sat.took / wealth * TAKE_PULL);
    sat.loyal = clamp(tribeLoyalty(t) - road + gifts - taking - Math.min(GRUDGE_MAX, sat.grudge), 0, 100);
    const was = sat.refusing; sat.refusing = sat.loyal < REFUSE_AT;
    if (sat.refusing && !was) say(home, `${sat.name} will send us nothing more.`);
    if (!sat.refusing && was) say(home, `${sat.name} sends to us again.`);
    sat.low = sat.loyal < BREAK_AT ? sat.low + 1 : 0;
    if (sat.low >= BREAK_SEASONS) breakAway(home, sat);
  }
}

// The leader is cast out (families.js endGame set t.over): the largest family leads, its store the village's treasury.
function newLeader(home, sat) {
  const t = sat.tribe, was = headmanFamily(t);
  const live = t.families.filter(f => folkOf(f) > 0 && f !== was);
  const lead = (live.length ? live : t.families.filter(f => folkOf(f) > 0)).reduce((a, f) => (folkOf(f) > folkOf(a) ? f : a));
  t.headman = lead.id; t.headClan = lead.clan; t.over = null; t.low = 0;
  if (t.rule) t.rule.card = null;
  for (const c of t.clans) { c.lowYears = 0; c.risen = false; c.lowRise = 0; c.loyal = Math.max(c.loyal, 40); }
  for (const f of t.families) f.loyal = Math.max(f.loyal, 40);
  say(home, `In ${sat.name} the folk have cast out ${was ? was.head.name : 'their leader'}; ${lead.head.name} leads them now.`);
}

// It breaks away: out of our villages, but it stays where it stands in the region, a village of its own, stepped on.
export function breakAway(home, sat) {
  sat.broke = true; sat.independent = true; sat.orders = []; sat.refusing = true;
  say(home, `${sat.name} has broken away and keeps its own counsel now.`);
}

// --- save and load (isles2.tribe holds them beside the tribe) ---
export function saveSatellites(home) {
  return satsOf(home).map(s => ({ ...s, tribe: s.gone ? null : saveTribe(s.tribe) }));
}
export function loadSatellites(home, data) {
  const sats = satsOf(home); sats.length = 0;
  for (const d of data || []) sats.push({ ...d, tribe: d.tribe ? loadTribe(d.tribe) : null });
  return sats;
}

// --- words for the panel ---
export const loyalWord = v => v >= 70 ? 'steadfast' : v >= 45 ? 'content' : v >= REFUSE_AT ? 'uneasy' : v >= BREAK_AT ? 'refusing' : 'near to breaking';
export function satWords(home, sat) {
  const t = sat.tribe;
  return {
    name: sat.name, folk: t ? tribeFolk(t) : 0, families: t ? t.families.length : 0,
    main: PROFS[sat.main]?.name || sat.main, loyal: sat.gone ? 'gone' : sat.broke ? 'broken away' : sat.independent ? 'beholden to no one' : loyalWord(sat.loyal),
    bitter: !sat.gone && !sat.independent && (sat.grudge || 0) >= BITTER_AT ? 'bitter at what is taken' : null,
    road: `${sat.days} day${sat.days === 1 ? '' : 's'} ${sat.by === 'sea' ? 'sail' : 'walk'}`,
    leader: t && headmanFamily(t) ? headmanFamily(t).head.name : null,
    store: t ? Math.floor(has(t.treasury, 'wheat:1')) : 0,
    orders: sat.orders.map(o => `${o.n} ${goodWord(o.good)} a season ${o.dir === 'home' ? 'home' : 'out to them'}` +
      (o.last ? (o.last.q ? ` (last ${o.last.q}, porters ate ${Math.ceil(o.last.food)})` : ` (none: ${o.last.why})`) : '')),
  };
}
