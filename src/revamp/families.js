// Families and clans (revamp phase 2). No DOM; runs under node. One season per stepTribe().
// The tribe is families, each with a named head (only heads are named), members in age bands, a clan,
// a class, one profession for the whole family and its skill, its own store, wealth, happiness and loyalty.
// The headman is the player: head of his own family and of its clan, and leader of the tribe.
//
// Store interface (the market hooks in here, never into f.store directly):
//   storeOf(f)            the family's goods, { good: n }
//   has(f, good)          how much it holds
//   give(f, good, n)      add n
//   take(f, good, n)      take up to n, returns what was taken
//   worthOf(state, good)  a good's worth in grain (state.market.price(good) if a market is set, else PRICE)
//   state.market          optional { price(good), settle(state) }; settle runs each season after work and before
//                         eating, in place of the plain swap below (localSwap), which stands in until the market exists.
import { makeRng } from '../rand.js';
import { makeMarket, baseWorth, setCraftWorth } from './market.js';
import { happinessFromGoods, parseKey, keyOf, USE } from './goods.js';
import { assignFields, reapFields, familiesBuy, landMood, fieldWorth } from './land.js';
import { ruleSeason, ruleMood, rulePull, ruleClans } from './rule.js';
import { BUILDINGS, longhouseGloom, leaveLonghouse, longhouseRoom, OWN_HOUSE } from './buildings.js';

export const BANDS = ['Babes', 'Children', 'Grown', 'Older', 'Elders'];
export const LABOUR = [0, 0.3, 1, 1, 0.3];
const BAND_YEARS = [5, 10, 25, 20];
const DEATH = [0.04, 0.008, 0.008, 0.025, 0.12];      // a year, fed
const BIRTH = 0.27;                                      // a year, per woman of the grown band (half of it)

export const FOODS = ['wheat:1', 'fish:1', 'meat:1', 'dairy:1'];
// what may be eaten, plainest first: bread, cheese and the butcher's meat feed too (a shop's food is not wasted)
export const EATS = ['dairy:1', 'fish:1', 'meat:1', 'wheat:1', 'dairy:2', 'meat:2', 'wheat:2', 'meat:3', 'wheat:3', 'meat:4', 'wheat:4'];
export const EAT = 1;                                    // food a head eats a season
export const FIREWOOD = [0.3, 0.2, 0.4, 1.0];             // wood a head burns a season
export const CLOTH_WEAR = 0.5;                            // garments a head wears out a year (Dustin 2026-12-04: steady demand)
export const POT_WEAR = 0.05, POT_BREAK = 0.02;            // pots a head breaks a season; share of a store broken a season                           // clothing a head wears out a year
export const PRICE = { 'wheat:1': 1, 'fish:1': 1, 'meat:1': 1.2, 'dairy:1': 0.8, wood: 0.4, hides: 1.5, 'clothing:1': 3, 'pottery:2': 1.5, 'tools:1': 4, wool: 1 };

// What a hand of each profession makes a season (before skill, season and clan bonus).
export const PROFS = {
  farmer:     { name: 'Farmers',     makes: { 'wheat:1': [0, 0, 16, 0] } },   // 16 a hand (was 12; Dustin 2026-12-04: a surplus to feed the trades)
  herder:     { name: 'Herders',     makes: { 'dairy:1': [1.7, 1.7, 1.1, 0.5], 'meat:1': [0.4, 0.4, 1.2, 0.5], hides: [0, 0, 0.3, 0.05], wool: [0, 2, 0.5, 0] } },
  fisher:     { name: 'Fishers',     makes: { 'fish:1': [2.4, 2.8, 2.2, 0.9] } },
  hunter:     { name: 'Hunters',     makes: { 'meat:1': [2.2, 2.0, 2.6, 1.4], hides: [0.5, 0.4, 0.7, 0.4] } },
  woodcutter: { name: 'Woodcutters', makes: { wood: [5, 3, 5, 6] } },
  potter:     { name: 'Potters',     makes: { 'pottery:1': [1.2, 1.4, 1.2, 0.5] } },
  tanner:     { name: 'Hide-workers', makes: { 'clothing:1': [0.5, 0.5, 0.5, 0.6] } },
  smith:      { name: 'Smiths',      makes: { 'tools:1': [0.35, 0.35, 0.35, 0.35] } },
  // diggers (Dustin 2026-12-04: clay, sand and stone each their own work)
  quarryman:  { name: 'Quarrymen',    makes: { stone: [1, 1.2, 1, 0.3] } },   // a third of before (Dustin 2026-12-04: dearer stone)
  claydigger: { name: 'Clay diggers', makes: { clay: [3, 3.5, 3, 0.5] } },
  sanddigger: { name: 'Sand diggers', makes: { sand: [3, 3.5, 3, 1] } },
  // traders (Dustin 2026-12-04): carry the tribe's glut to the neighbours each summer for grain (carryOut)
  trader:     { name: 'Traders',      makes: {} },
};
// Trade out (Dustin 2026-12-04): each summer a trader's hands carry CARRY pieces each of goods that glut at home (worth
// under GLUT of their worth abroad) to a neighbour TRADE_DAYS away (state.tradeDays sets it), sold there at their worth
// (PRICE) for grain. The owners get the grain back, less the trader's TRADER_CUT and the carriers' food on the road.
export const TRADE_OUT = ['wool', 'hides'], CARRY = 60, GLUT = 0.5, TRADER_CUT = 0.2, TRADE_DAYS = 4, TRADER_PER = 100, TRADER_AT = 0.3;
export const ABROAD_GRAIN = 250;   // grain the neighbours have to spare for our goods a season, all traders together
// Barter (Dustin 2026-12-04): past their spare grain the neighbours pay in goods, up to ABROAD_GOODS grain's worth a
// season, in whichever of BARTER fetches most at home beside its worth abroad.
export const ABROAD_GOODS = 750, BARTER = ['tools:1', 'pottery:2', 'stone', 'clay', 'meat:1', 'clothing:1'];
const DAY = 1 / 90;   // a season is 90 days
function carryOut(state) {
  const days = state.tradeDays || TRADE_DAYS;
  let spare = state.abroadGrain ?? ABROAD_GRAIN, goods = state.abroadGoods ?? ABROAD_GOODS;
  const pay = () => spare >= 1 ? 'wheat:1' : BARTER.reduce((a, g) => worthOf(state, g) / baseWorth(g) > worthOf(state, a) / baseWorth(a) ? g : a);
  for (const t of state.families) {
    if (t.prof !== 'trader' || t.idle) continue;
    let room = workOf(t) * CARRY * (t.toolX || 1) * (state.season === 3 ? 0.5 : 1), got = 0;
    const road = workOf(t) * days * 2 * EAT * DAY;   // a day's food a carrier, there and back
    for (const k of TRADE_OUT) {
      const abroad = PRICE[k] || 1;
      if (worthOf(state, k) >= abroad * GLUT) continue;
      for (const f of state.families) {
        if (room <= 0) break;
        const by = pay(), left = by === 'wheat:1' ? spare : goods;
        const q = Math.floor(Math.min(room, left / abroad, has(f, k) - (f === t ? 0 : 2)));
        if (q <= 0) { if (by !== 'wheat:1') break; continue; }
        take(f, k, q); room -= q;
        const g = q * abroad, n = g / baseWorth(by); got += g;
        if (by === 'wheat:1') spare -= g; else goods -= g;
        give(f, by, f === t ? n : n * (1 - TRADER_CUT));
        if (f !== t) give(t, by, n * TRADER_CUT);
      }
    }
    take(t, 'wheat:1', got ? road : 0);
    t.trade = { got: Math.round(got), days };
    if (got) note(state, `${t.head.name}'s traders came home with ${Math.round(got)} grain's worth for wool and hides.`);
  }
}
// Shop work (Dustin 2026-12-04): one family to a shop, and only where the headman's shop stands. A hand makes `rate`
// a season (before skill and tools) from `uses` (each per piece made) out of the family's own store, buying what it lacks
// from other families. Its skill sets the tier: the shop's lowest below 0.4, the next below 0.8, the best above.
// The headman takes the shop's toll (BUILDINGS[shop].toll) of what is made. `also`: made besides, per piece.
export const SHOPS = {
  baker:       { name: 'Bakers',        shop: 'bakehouse',  kind: 'wheat',     rate: 4,    uses: { 'wheat:1': 1, wood: 0.2 } , hire: 'wheat:1' },
  weaver:      { name: 'Weavers',       shop: 'weaver',     kind: 'clothing',  rate: 1.2,  uses: { wool: 2 }, hire: 'wool' },
  dairyman:    { name: 'Cheesemakers',  shop: 'dairy',      kind: 'dairy',     rate: 1.5,  uses: { 'dairy:1': 1, wood: 0.1 } , hire: 'dairy:1' },
  butcher:     { name: 'Butchers',      shop: 'butcher',    kind: 'meat',      rate: 1.5,  uses: { 'meat:1': 1 } , hire: 'meat:1' },
  kilner:      { name: 'Kiln potters',  shop: 'kiln',       kind: 'pottery',   rate: 0.8,  uses: { clay: 2, wood: 1 }, also: { tile: 0.5 } },
  joiner:      { name: 'Joiners',       shop: 'joiner',     kind: 'furniture', rate: 0.25, uses: { wood: 3 } },
  glassblower: { name: 'Glassblowers',  shop: 'glasshouse', kind: 'glass',     rate: 0.2,  uses: { sand: 2, wood: 2 } },
  forgesmith:  { name: 'Forge smiths',  shop: 'smithy',     kind: 'tools',     rate: 0.3,  uses: { stone: 0.5, wood: 2 }, also: { 'lighting:2': 0.5 } },
  brewer:      { name: 'Brewers',       shop: 'brewhouse',  kind: 'drink',     rate: 1.5,  uses: { 'wheat:1': 1, wood: 0.2 } },   // ale (rule.js): dear, so brewing pays better than farming (Dustin 2026-12-04)
  chandler:    { name: 'Chandlers',     shop: 'chandler',   kind: 'lighting',  rate: 0.8,  uses: { 'meat:1': 0.5, wood: 0.2 } },
};
// A shop's ware is worth its stuff plus a hand's season (what a farmer's hand grows, a quarter of a year's harvest) over
// what a hand makes in it, more for the finer tiers (each a half again on the last). Dustin 2026-12-04.
export const HAND_SEASON = 10;   // a skilled hand's season, worth two and a half times a farmer's (Dustin 2026-12-04: food cheap beside craft work)
setCraftWorth(key => {
  const { kind, tier } = parseKey(key);
  const sh = Object.values(SHOPS).find(x => x.kind === kind && !x.hire); if (!sh || !tier || tier < 2) return null;
  const stuff = Object.entries(sh.uses).reduce((a, [g, n]) => a + n * baseWorth(g), 0);
  return (stuff + HAND_SEASON / sh.rate) * Math.pow(1.5, tier - 2);
});
for (const k in SHOPS) PROFS[k] = { name: SHOPS[k].name, makes: {}, shop: SHOPS[k].shop };
PROFS.priest = { name: 'Priests', makes: {} };            // one family, fed by the headman each autumn (rule.js)
export const PROF_KEYS = Object.keys(PROFS);
export const CLAN_FOCUS = 0.6, CLAN_BONUS = 0.15;       // a clan with 60% of its hands at one craft makes 15% more of it
export const RETRAIN = 0.2;                              // skill a family keeps when moved to a new work
export const BRANCH_AT = 12, BRANCH_SHARE = 0.25;        // a family of 12+ sends off a son's family with a quarter of the store
export const SPLIT_AT = 8;                               // a clan of more than 8 families splits
export const DUES = 0.1, START_DUES = 8;   // START_DUES: a year's due a family, given the headman at the start
export const _DUES_NOTE = 0;                                 // grain due to the headman each autumn
export const PROTEST = 25, LEAVE = 12, OVERTHROW = 20;   // loyalty lines: clan stops work, clan leaves, tribe overthrows
export const CLASSES = ['peasant', 'townsfolk', 'wealthy', 'noble'];
export const CLASS_AT = [0, 60, 200];                    // wealth (grain worth a head) to rise to each class
export const REEVE_AT = 600;
export const START_MIN = 60;                            // a new tribe has at least this many folk (before the headman's own)
// Land (Dustin 2026-12-04, balance): the land feeds only so many hands at each land work. Past LAND[work] hands
// tribe-wide, each hand brings in less (cap / hands), so the tribe levels off at what its land can feed. Hands a start
// begins with: farm ~10 farm hands; the caps let a farm start reach ~600-900 by year 100. state.land overrides: on a region map, land.js landLimits from the ground round home.
export const FOLK_A_HAND = 2.5, CROWD_AT = 0.7;          // folk the food works' land feeds a hand; births slow past 70% of it
export const LAND = { farm:  { farmer: 260, herder: 70, hunter: 35, fisher: 25, woodcutter: 90 },
                      fish:  { farmer: 110, herder: 45, hunter: 25, fisher: 130, woodcutter: 70 },
                      band:  { farmer: 80, herder: 70, hunter: 80, fisher: 15, woodcutter: 60 } };
export const STONE_DEAR = 3, QUARRY_GAP = 10;        // ... and at most once in QUARRY_GAP years                            // stone worth (grain) at which a branching son takes up quarrying
export const RICH_BRANCH = 9, RICH_FOOD = 8;             // a family with RICH_FOOD a head in store branches at 9 folk
export const HOARD_YEARS = 2, HOARD_MIN = 6, HOARD_LOSS = 0.4;   // goods kept past two years' use (at least 6 a head) waste two fifths a season

// ---- store interface ----
export const storeOf = f => f.store;
export const has = (f, g) => f.store[g] || 0;
// Whole pieces only (Dustin 2026-12-04): a store holds whole numbers. What is part made or part used is kept in
// f.frac[g] (0 to 1): giving fills it and moves each whole piece into the store; taking uses it up first, then opens
// whole pieces from the store and keeps what is left of the last one.
export function give(f, g, n) {
  if (!(n > 0)) return;
  const fr = f.frac ||= {}, t = (fr[g] || 0) + n, w = Math.floor(t + 1e-9);
  if (w) f.store[g] = (f.store[g] || 0) + w;
  fr[g] = t - w; if (fr[g] < 1e-9) delete fr[g];
}
export function take(f, g, n) {
  if (!(n > 0)) return 0;
  const fr = f.frac ||= {}, part = fr[g] || 0, inStore = Math.floor((f.store[g] || 0) + 1e-9);
  const t = Math.min(n, part + inStore);
  if (t <= part) { fr[g] = part - t; }
  else { const w = Math.ceil(t - part - 1e-9); f.store[g] = inStore - w; fr[g] = part + w - t; if (f.store[g] <= 0) delete f.store[g]; }
  if (fr[g] < 1e-9) delete fr[g];
  return t;
}
export const worthOf = (state, g) => (state.market && state.market.price ? state.market.price(g) : PRICE[g] ?? 1);
export function wealthOf(state, f) {
  let w = houseWorth(f); for (const g in f.store) w += f.store[g] * worthOf(state, g);
  // fields a family owns count at last year's harvest (Dustin 2026-12-04); the headman's are his family's
  const own = f.id === state.headman ? fl => fl.owner === f.id || fl.owner === 'headman' : fl => fl.owner === f.id;
  for (const fl of state.fields || []) if (own(fl)) w += fieldWorth(state, fl);
  return w;
}

// ---- houses (Dustin 2026-12-04) ----
// Four tiers, as the goods table's housing: 1 mud, 2 wood, 3 wood and stone, 4 wood, stone and clay tile. Every family
// with a house of its own starts in mud. A family builds the next tier from its own store once its class wants it
// (townsfolk 2, wealthy 3; tier 4 only for a family the headman has made noble), or one tier above its class when it
// has twice the cost to spare. What it lacks of wood, stone and tile it buys with grain. The headman can hold a family
// back (f.hold). Building takes HOUSE_SEASONS; the house's worth counts in the family's wealth (and so its clan's).
export const HOUSE_COST = { 2: { wood: 20, 'wheat:1': 40 }, 3: { wood: 20, stone: 15, 'wheat:1': 80 }, 4: { wood: 25, stone: 20, tile: 15, 'wheat:1': 150 } };
export const HOUSE_KEEP = 4;                            // seasons of food a family keeps back before building
export const HOUSE_SEASONS = { 2: 1, 3: 2, 4: 2 };
const HOUSE_PRICE = { wood: PRICE.wood, stone: 1, tile: 1.5, 'wheat:1': 1 };
const costWorth = c => Object.entries(c).reduce((a, [g, n]) => a + n * HOUSE_PRICE[g], 0);
// a house's worth in grain: what its tiers cost to raise, one on another (the mud house is OWN_HOUSE's wood)
export const HOUSE_WORTH = [0, 0, 0, 0, 0];
HOUSE_WORTH[1] = Object.entries(OWN_HOUSE).reduce((a, [g, n]) => a + n * (HOUSE_PRICE[g] ?? 1), 0);
for (let t = 2; t <= 4; t++) HOUSE_WORTH[t] = HOUSE_WORTH[t - 1] + costWorth(HOUSE_COST[t]);
export const houseTier = f => (f.house === 'own' ? f.tier || 1 : 0);
export const houseWorth = f => HOUSE_WORTH[houseTier(f)];
// The tier a family may build next, or 0: the class's own tier, or one above it with twice the cost to spare.
export function nextHouse(f) {
  const t = houseTier(f) + 1;
  if (!houseTier(f) || t > 4 || f.build) return 0;
  return t;                                         // by saved wealth alone, not class (Dustin 2026-12-04)
}
// What the next tier costs this family in grain (grain, and what it lacks of the rest at today's price).
export function houseCost(state, f, t) {
  let g = 0;
  for (const [k, n] of Object.entries(HOUSE_COST[t] || {})) g += k === 'wheat:1' ? n : Math.max(0, n - has(f, k)) * worthOf(state, k);
  return g;
}
// What a family could sell toward a house: goods past what it needs to live (food past a year's eating, firewood,
// clothes and tools it wears), worth at market. list: [key, n] to sell, the dearest first.
export const foodWorth = (state, f) => EATS.reduce((a, g) => a + has(f, g) * worthOf(state, g) / worthOf(state, 'wheat:1'), 0);
// pay n grain's worth in food: grain first, then the rest by worth
export function payFood(state, f, n) {
  for (const g of ['wheat:1', ...EATS.filter(x => x !== 'wheat:1')]) {
    if (n <= 0) break;
    const w = worthOf(state, g) / worthOf(state, 'wheat:1'); n -= take(f, g, n / w) * w;
  }
}
function spareGoods(state, f) {
  const n = folkOf(f), keep = { wood: n * 3.2, clothing: n * 0.5, tools: handsOf(f) * 0.3 };
  let food = foodOf(f) - n * EAT * HOUSE_KEEP, worth = 0; const list = [];
  for (const k of Object.keys(f.store)) {
    if (k === 'wheat:1') continue;
    let q = has(f, k);
    if (EATS.includes(k)) q = Math.min(q, Math.max(0, food - Math.max(0, has(f, 'wheat:1'))));
    else q -= keep[parseKey(k).kind] || 0;
    q = Math.floor(q); if (q <= 0) continue;
    if (EATS.includes(k)) food -= q;
    list.push([k, q]); worth += q * worthOf(state, k);
  }
  list.sort((a, b) => worthOf(state, b[0]) - worthOf(state, a[0]));
  return { worth, list };
}
// Sell goods from the list to families with grain past BUY_KEEP seasons of food, until `need` grain is got.
function sellFor(state, f, need, list) {
  for (const [k, n] of list) {
    let left = n; const w = Math.max(0.01, worthOf(state, k));
    for (const b of state.families) {
      if (need <= 0 || left <= 0) break;
      if (b === f) continue;
      const q = Math.floor(Math.min(left, need / w + 1, (has(b, 'wheat:1') - folkOf(b) * EAT * BUY_KEEP) / w));
      if (q <= 0) continue;
      give(f, 'wheat:1', take(b, 'wheat:1', q * w)); give(b, k, take(f, k, q)); left -= q; need -= q * w;
    }
  }
}
function stepHouses(state) {
  for (const f of state.families) {
    if (f.house !== 'own') { f.build = null; continue; }
    f.tier ||= 1;
    if (f.build) {
      if (++f.build.done >= f.build.of) { f.tier = f.build.tier; f.build = null; note(state, `${f.head.name}'s family has finished its new house (${HOUSE_WORD[f.tier]}).`); }
      continue;
    }
    const t = nextHouse(f);
    if (!t || f.hold) continue;
    // builds once it can pay the cost and keep a year's food besides (HOUSE_KEEP seasons). Its grain counts, and
    // (Dustin 2026-12-04) any spare goods it can sell to the other families for grain: fish, meat, wool, hides, tools...
    const g = houseCost(state, f, t), keep = folkOf(f) * EAT * HOUSE_KEEP;
    // the grain part may be paid in any food past the year's keep (fish, meat, cheese at their worth)
    const grainSpare = () => foodWorth(state, f) - keep;
    let spare = grainSpare();
    if (spare < g) { const can = spareGoods(state, f); if (spare + can.worth >= g) { sellFor(state, f, g - spare, can.list); spare = grainSpare(); } else spare += can.worth; }
    f.houseWant = spare < g ? { tier: t, need: Math.ceil(g), has: Math.max(0, Math.floor(spare)) } : null;
    if (spare < g) continue;
    // pay: its own wood, stone and tile first; what it lacks is bought from families who hold it, else got in for grain
    for (const [k, n] of Object.entries(HOUSE_COST[t])) {
      if (k === 'wheat:1') { payFood(state, f, n); continue; }
      noteWant(state, k, n);
      let need = n - take(f, k, n);
      for (const o of state.families) {
        if (need <= 0) break;
        if (o === f) continue;
        const q = take(o, k, Math.min(need, Math.max(0, has(o, k) - folkOf(o) * 2)));
        if (q > 0) { give(o, 'wheat:1', take(f, 'wheat:1', q * worthOf(state, k))); need -= q; }
      }
      if (need > 0) take(f, 'wheat:1', need * worthOf(state, k));
    }
    f.build = { tier: t, done: 0, of: HOUSE_SEASONS[t] };
    note(state, `${f.head.name}'s family is building a house of ${HOUSE_WORD[t]}.`);
  }
}
// What builders and shops asked for this season, weighed by the market with its own wants (raw goods have no class wants).
export function noteWant(state, k, n) { if (n > 0) (state.demand ||= {})[k] = (state.demand[k] || 0) + n; }
export const HOUSE_WORD = ['', 'mud', 'wood', 'wood and stone', 'stone and tile'];
// The headman holds a family back from building (or lets it go on).
export function holdHouse(f, on = !f.hold) { f.hold = !!on; return f.hold; }
// The headman raises a wealthy family to the nobility (the only way to it); it may then build in stone and tile.
export function grantNobility(state, f) {
  if (f.cls !== 2) return false;
  f.cls = 3; f.class = CLASSES[3];
  note(state, `${f.head.name}'s family is raised to the nobility.`);
  return true;
}

// A seeded rng that counts its draws, so a save can note where it stands and a load can draw up to the same place:
// saving never moves the running game's rolls, and a reload carries on exactly (the playtest found saves shifted them).
function countedRng(seed, skip = 0) {
  const r = makeRng(seed); let n = 0;
  const f = () => { n++; return r(); };
  for (let i = 0; i < skip; i++) f();
  f.range = (a, b) => a + (b - a) * f(); f.int = (a, b) => a + Math.floor((b - a + 1) * f());
  f.pick = arr => arr[Math.floor(f() * arr.length)]; f.chance = p => f() < p;
  f.mark = () => ({ seed, n });
  return f;
}

// ---- names (own rng, so the tribe's rolls do not move when a name is drawn) ----
const NA = ['Al', 'Bran', 'Cad', 'Dun', 'Ed', 'Gar', 'Hal', 'Ith', 'Kel', 'Leof', 'Mor', 'Os', 'Rhod', 'Sig', 'Tam', 'Wul', 'Ead', 'Cyn', 'Beor', 'Ten'];
const NB = ['ric', 'oc', 'win', 'mund', 'ard', 'wald', 'an', 'el', 'bert', 'wy', 'stan', 'ulf', 'ion', 'gar', 'red'];
const WA = ['Ael', 'Bri', 'Cyn', 'Eal', 'Gwen', 'Hild', 'Mild', 'Os', 'Rhi', 'Wyn', 'Ed', 'Sun'];
const WB = ['fled', 'gith', 'burh', 'wen', 'ith', 'a', 'ryth', 'swith', 'dis'];
const CA = ['Hart', 'Ash', 'Ell', 'Bram', 'Crow', 'Fern', 'Hollin', 'Oak', 'Reed', 'Stan', 'Wolf', 'Thorn', 'Elm', 'Fox'];
function nameOf(state, male) {
  const r = state.nameRng;
  return male ? r.pick(NA) + r.pick(NB) : r.pick(WA) + r.pick(WB);
}
function clanName(state) {
  const used = new Set(state.clans.map(c => c.name));
  for (let i = 0; i < 40; i++) { const n = 'the ' + state.nameRng.pick(CA) + 'lings'; if (!used.has(n)) return n; }
  return 'the ' + state.nameRng.pick(CA) + 'ings ' + state.clans.length;
}

// ---- helpers ----
export const folkOf = f => f.bands.reduce((a, n) => a + n, 0);
// Hands are whole folk: the grown and older. Children and elders help at a third of a hand's work.
export const handsOf = f => f.bands[2] + f.bands[3];
export const helpersOf = f => f.bands[1] + f.bands[4];
export const workOf = f => f.bands.reduce((a, n, i) => a + n * LABOUR[i], 0);
export const tribeFolk = state => state.families.reduce((a, f) => a + folkOf(f), 0);
export const familiesOf = (state, clan) => state.families.filter(f => f.clan === clan.id);
export const clanOf = (state, f) => state.clans.find(c => c.id === f.clan);
export const familyById = (state, id) => state.families.find(f => f.id === id);
export const headmanFamily = state => familyById(state, state.headman);
function binom(rng, n, p) { let k = 0; for (let i = 0; i < n; i++) if (rng() < p) k++; return k; }
function foodOf(f) { let s = 0; for (const g of EATS) s += has(f, g); return s; }

function newFamily(state, clan, bands, prof, male = true, age) {
  const f = {
    id: state.nextId++, clan, bands, prof, skill: 0.5,
    head: { name: nameOf(state, male), male, age: age ?? state.rng.int(24, 46) },
    store: {}, wealth: 0, cls: 0, happy: 60, loyal: 65, why: [], fed: 1, idle: false, founded: state.year,
  };
  state.families.push(f);
  return f;
}

// A new tribe: about 70 folk in 3-4 clans of 2-3 families. `kind` 'farm' | 'fish:1' | 'band' sets the mix of work.
export function newTribe(seed, kind = 'farm') {
  const rng = countedRng(seed * 7 + 3);
  const state = { year: 0, season: 0, rng, nameRng: countedRng(seed * 13 + 5), families: [], clans: [], nextId: 1,
    treasury: { store: { 'wheat:1': 20 } }, dues: DUES, headman: 0, over: null, low: 0, log: [], kind, reeve: false, buildings: [] };
  const nClans = rng.int(3, 4);
  const mixes = { farm: ['farmer', 'farmer', 'herder', 'woodcutter', 'potter', 'farmer', 'hunter', 'tanner', 'farmer'],
    fish: ['fisher', 'fisher', 'farmer', 'woodcutter', 'fisher', 'herder', 'potter', 'tanner', 'fisher'],
    band: ['hunter', 'hunter', 'herder', 'woodcutter', 'hunter', 'tanner', 'hunter', 'herder', 'hunter'] }[kind] || [];
  let k = 0;
  for (let c = 0; c < nClans; c++) {
    const clan = { id: state.nextId++, name: clanName(state), head: 0, loyal: 65, happy: 60, protest: false, lowYears: 0 };
    state.clans.push(clan);
    const n = c === 0 ? 3 : rng.int(2, 3);
    // a clan leans to one craft, as Dustin asked: most of its families take the clan's first work
    const lean = mixes[k % mixes.length];
    for (let i = 0; i < n; i++) {
      const prof = i === 0 || rng.chance(0.5) ? lean : mixes[(k + i) % mixes.length];
      const f = newFamily(state, clan.id, [rng.int(0, 2), rng.int(1, 2), rng.int(2, 4), rng.int(0, 1), rng.int(0, 1)], prof);
      f.skill = rng.range(0.4, 0.7);
      for (const g of FOODS) give(f, g, 0);
      give(f, 'wheat:1', folkOf(f) * 3); give(f, 'wood', folkOf(f) * 2); give(f, 'clothing:1', folkOf(f) * 0.6);
      if (i === 0) clan.head = f.id;
    }
    k += 2;
  }
  // every start has its woodcutters and, where it keeps beasts, tanners; and about 70 folk (a small roll was left
  // at 48 with neither, and grew slowly for twenty years: fishing seed 5)
  for (const need of kind === 'band' ? ['woodcutter'] : ['woodcutter', 'tanner']) {
    if (state.families.some(f => f.prof === need)) continue;
    const by = {}; for (const f of state.families) by[f.prof] = (by[f.prof] || 0) + 1;
    const f = [...state.families].reverse().find(f => f.id !== state.clans[0].head && by[f.prof] > 1 && !state.clans.some(c => c.head === f.id));
    if (f) f.prof = need;
  }
  for (let i = 0; folkOf({ bands: state.families.reduce((a, f) => a.map((n, j) => n + f.bands[j]), [0, 0, 0, 0, 0]) }) < START_MIN; i++) {
    const f = state.families[i % state.families.length]; f.bands[2] += 1; give(f, 'wheat:1', 3); give(f, 'wood', 2);
  }
  // the player's family heads the first clan and the tribe
  state.headman = state.clans[0].head; state.headClan = state.clans[0].id;
  headmanFamily(state).bands[2] += 2; headmanFamily(state).bands[1] += 1;
  headmanFamily(state).head.age = 34;
  state.families.forEach(f => { f.house = 'own'; f.tier = 1; f.wealth = wealthOf(state, f); f.size = folkOf(f); f.class = CLASSES[f.cls]; });
  state.market = makeMarket(state, { give, take });
  linkTreasury(state);
  // the headman starts with a year's dues in hand (Dustin 2026-12-04): START_DUES grain for each family of the tribe
  give(state.treasury, 'wheat:1', START_DUES * state.families.filter(f => f.id !== state.headman).length);
  return state;
}
// The treasury is the headman's own family store (Dustin 2026-12-04: one store, not two): dues, tolls and gifts go
// through it. state.treasury is a view on whichever family heads the tribe now, never saved by itself.
// Everything a household holds, whole and part made, passes to another.
export function moveAll(from, to) {
  for (const g in from.store) give(to, g, from.store[g]);
  for (const g in from.frac || {}) give(to, g, from.frac[g]);
  from.store = {}; from.frac = {};
}
export function linkTreasury(state) {
  const old = Object.getOwnPropertyDescriptor(state, 'treasury');
  const was = old && 'value' in old ? old.value : null;
  Object.defineProperty(state, 'treasury', { get: () => headmanFamily(state) || { store: {}, frac: {} }, enumerable: false, configurable: true });
  if (was && was.store) for (const g in was.store) give(state.treasury, g, was.store[g]);   // older saves: fold the old treasury in
}

// The player sets a family's work. A family keeps its skill only in its own work: a new one starts over (RETRAIN).
export function setProfession(state, f, prof) {
  if (!PROFS[prof] || f.prof === prof) return false;
  if (SHOPS[prof] && !shopFree(state, prof)) return false;
  if (prof === 'priest' && !priestFree(state)) return false;   // one priest's family, once a shrine stands
  f.prof = prof; f.skill = Math.min(f.skill, RETRAIN); f.lean = 0; f.part = {}; f.shop = null;
  return true;
}

// Shops the headman has raised (state.buildings, kept built by main.js), and whether one is free for a new family.
export const shopsOf = (state, type) => (state.buildings || []).filter(b => b.type === type && b.built !== false).length;
export const priestFree = state => shopsOf(state, 'shrine') > 0 && !state.families.some(f => f.prof === 'priest');
export const shopFree = (state, prof) => shopsOf(state, SHOPS[prof].shop) > state.families.filter(f => f.prof === prof).length;
// The tier a shop family makes, by its skill, within what the shop can make.
export function shopTier(f) {
  const sh = SHOPS[f.prof]; if (!sh) return 0;
  const tiers = BUILDINGS[sh.shop].makes.map(parseKey).filter(p => p.kind === sh.kind && p.tier).map(p => p.tier).sort();
  return tiers[Math.min(tiers.length - 1, f.skill < 0.4 ? 0 : f.skill < 0.8 ? 1 : 2)];
}
// One season at a shop: buy the lacking stuff from other families with grain, make, pay the toll.
const DIG = { clay: 'Clay diggers', sand: 'Sand diggers', stone: 'Quarrymen', wool: 'Herders', 'dairy:1': 'Herders', 'meat:1': 'Hunters or Herders', wood: 'Woodcutters', 'wheat:1': 'Farmers' };
// A shop family sells its wares to the other families for grain (its living): food wares to anyone with grain to
// spare, other wares up to two seasons of a household's use. Whole pieces, at the market's worth.
export const BUY_KEEP = 1;                              // seasons of food a buyer keeps back before buying wares
function sellWares(state, f) {
  const sh = SHOPS[f.prof];
  const wares = Object.keys(f.store).filter(k => parseKey(k).kind === sh.kind || (sh.also && k in sh.also));
  const buyers = state.families.filter(b => b !== f).sort((a, b) => has(b, 'wheat:1') / folkOf(b) - has(a, 'wheat:1') / folkOf(a));
  for (const k of wares) {
    const kind = parseKey(k).kind, food = EATS.includes(k), w = worthOf(state, k);
    for (const b of buyers) {
      const keep = food ? folkOf(f) * EAT * 2 : 0;
      const owned = Object.keys(b.store).filter(x => parseKey(x).kind === kind).reduce((a, x) => a + has(b, x), 0);
      const want = food ? Math.ceil(folkOf(b) * EAT) : Math.ceil(folkOf(b) * (USE[kind] || 0.05) * 2) - owned;
      const purse = has(b, 'wheat:1') - folkOf(b) * EAT * BUY_KEEP;
      const q = Math.floor(Math.min(has(f, k) - keep, want, purse / w));
      if (q <= 0) continue;
      give(f, 'wheat:1', take(b, 'wheat:1', Math.ceil(q * w))); give(b, k, take(f, k, q));
    }
  }
}
function workShop(state, f) {
  const sh = SHOPS[f.prof], out = {};
  // f.shop: what the shop made this season, what it could make (skilled hands, good tools, stuff enough) and why less
  const could = Math.floor((f.part?.made || 0) + workOf(f) * sh.rate * 1.3 + 1e-9), why = [];
  f.shop = { made: 0, could, why, good: keyOf(sh.kind, shopTier(f)) };
  if (shopsOf(state, sh.shop) < 1) { why.push('the shop is not raised yet'); return out; }
  if (clanOf(state, f)?.protest) { why.push('their clan has stopped work'); return out; }
  if (f.skill < 0.6) why.push(`they are still learning the craft`);
  if ((f.toolX ?? 1) < 1) why.push('they have no tools');
  const want = workOf(f) * sh.rate * (0.7 + 0.6 * f.skill) * (f.toolX ?? 1);
  // food shops work for hire (Dustin's playtest, 2026-12-04): families bring their grain, milk or meat (what is past a
  // season's eating) and take back bread, cheese or the butcher's cuts; the shop keeps HIRE_FEE of what it makes
  const brought = [];
  if (sh.hire) {
    const g = sh.hire, need = Math.ceil(want * sh.uses[g] - has(f, g));
    let got = 0;
    for (const c of state.families) {
      if (c === f || got >= need) continue;
      const q = Math.floor(Math.min(need - got, has(c, g) - (EATS.includes(g) ? folkOf(c) * EAT * (g === 'wheat:1' ? 4 : 1) : 0)));   // grain comes once a year: a year's bread kept back
      if (q > 0) { give(f, g, take(c, g, q)); brought.push({ c, q }); got += q; }
    }
  }
  // buy what is lacking from other families: with grain past two seasons' food, else with the shop's own wares
  const wares = () => Object.keys(f.store).filter(k => parseKey(k).kind === sh.kind && k !== 'wheat:1' || (sh.also && sh.also[k] !== undefined));
  const purse = g => (g === 'wheat:1' ? 0 : Math.max(0, has(f, 'wheat:1') - folkOf(f) * EAT * 2)) + wares().reduce((a, k) => a + has(f, k) * worthOf(state, k), 0);
  for (const g in sh.uses) {
    noteWant(state, g, want * sh.uses[g] - has(f, g));   // only what it lacks
    for (const s of state.families) {
      const lack = Math.ceil(want * sh.uses[g] - has(f, g));
      if (lack <= 0) break;
      if (s === f) continue;
      const keep = g === 'wood' ? folkOf(s) * 1.6 : FOODS.includes(g) ? folkOf(s) * EAT * 2 : 0;
      let q = Math.floor(Math.min(lack, Math.max(0, has(s, g) - keep), purse(g) / worthOf(state, g)));
      if (q <= 0) continue;
      let cost = q * worthOf(state, g);
      if (g !== 'wheat:1') { const c = Math.min(cost, Math.floor(Math.max(0, has(f, 'wheat:1') - folkOf(f) * EAT * 2))); give(s, 'wheat:1', take(f, 'wheat:1', c)); cost -= c; }
      for (const k of wares()) { if (cost <= 0) break; const w = worthOf(state, k), n = Math.min(has(f, k), Math.ceil(cost / w)); give(s, k, take(f, k, n)); cost -= n * w; }
      give(f, g, take(s, g, q));
    }
  }
  let n = want;
  for (const g in sh.uses) n = Math.min(n, has(f, g) / sh.uses[g]);
  const giveBack = () => { for (const b of brought) give(b.c, sh.hire, take(f, sh.hire, b.q)); };   // nothing made: the hired goods go home
  if (n <= 0.01) { giveBack(); if (want <= 0.01) { why.push('they have no hands to spare'); return out; }
    const no = Object.keys(sh.uses).filter(g => has(f, g) < want * sh.uses[g]).map(g => g.split(':')[0]);
    why.push(`they had no ${no.join(' or ')} and none to buy`); const who = [...new Set(Object.keys(sh.uses).filter(g => has(f, g) < want * sh.uses[g]).map(g => DIG[g]).filter(Boolean))]; if (who.length) why.push(`set a family to work as ${who.join(' or ')}`); f.why?.push(`no ${no.join(' or ')} for the ${sh.shop}`); return out; }
  const short = Object.keys(sh.uses).filter(g => n < want * 0.98 && has(f, g) / sh.uses[g] <= n + 1e-9);
  if (short.length) { why.push(`they ran short of ${short.map(g => g.split(':')[0]).join(' and ')}`); const who = [...new Set(short.map(g => DIG[g]).filter(Boolean))]; if (who.length) why.push(`more ${who.join(' or ')} would help`); }
  // only whole pieces leave the shop: work on a piece not yet done carries to next season (Dustin 2026-12-04)
  for (const g in sh.uses) take(f, g, n * sh.uses[g]);
  const part = f.part ||= {}, whole = (k, x) => { const t = (part[k] || 0) + x, w = Math.floor(t + 1e-9); part[k] = t - w; return w; };
  const key = keyOf(sh.kind, shopTier(f)), made = whole('made', n);
  f.shop.made = made;
  if (made) out[key] = made;
  for (const g in sh.also || {}) { const a = whole(g, n * sh.also[g]); if (a) out[g] = a; }
  const toll = BUILDINGS[sh.shop].toll || 0;
  for (const g in out) { const t = whole('toll:' + g, out[g] * toll); give(f, g, out[g] - t); if (t) give(state.treasury, g, t); }
  if (brought.length) {                                   // the hired work goes home, less the fee; raw goods not used go back
    const all = brought.reduce((a, b) => a + b.q, 0), used = Math.min(all, n * sh.uses[sh.hire]), left = all - used;
    const mine = key in out ? Math.floor((out[key] - Math.floor(out[key] * toll)) * used / Math.max(used, n * sh.uses[sh.hire])) : 0;   // only the customers' part
    // the fee: HIRE_FEE, or more (up to HIRE_MAX) when that would not feed the shop's family a season and its firewood
    const fee = Math.min(HIRE_MAX, Math.max(HIRE_FEE, (folkOf(f) * EAT * 1.3 - foodOf(f) + mine) > 0 ? (folkOf(f) * EAT * 1.3) / Math.max(1, mine) : 0));
    const back = Math.floor(mine * (1 - fee));
    for (const b of brought) {
      const share = b.q / all;
      give(b.c, key, take(f, key, back * share));
      give(b.c, sh.hire, take(f, sh.hire, left * share));
    }
  }
  return out;
}
export const HIRE_FEE = 0.15, HIRE_MAX = 0.5;   // a hired shop's share of the work (Dustin's playtest 2026-12-04)

// What share of a clan's hands work at each profession, and the clan's focus (its biggest, if 60%+).
export function clanFocus(state, clan) {
  const by = {}; let all = 0;
  for (const f of familiesOf(state, clan)) { const h = handsOf(f); by[f.prof] = (by[f.prof] || 0) + h; all += h; }
  let best = null, share = 0;
  for (const p in by) if (by[p] / (all || 1) > share) { share = by[p] / all; best = p; }
  return { by, all, prof: share >= CLAN_FOCUS ? best : null, share };
}

// What a family would make this season (for the panel and the sim alike).
export function yieldOf(state, f, season = state.season) {
  const clan = clanOf(state, f), out = {};
  if (clan && clan.protest) return out;
  const p = PROFS[f.prof]; if (!p) return out;
  const bonus = clan && clanFocus(state, clan).prof === f.prof ? 1 + CLAN_BONUS : 1;
  const x = workOf(f) * (0.7 + 0.6 * f.skill) * bonus * (f.toolX ?? 1);
  const lx = landX(state, f.prof);
  for (const g in p.makes) out[g] = p.makes[g][season] * x * lx;
  return out;
}
// How much a hand at a land work brings in, 1 while the land has room for every hand at that work.
export function landOf(state, prof) { const l = state.land || LAND[state.kind] || LAND.farm; return l[prof]; }
export function landX(state, prof) {
  const cap = landOf(state, prof); if (!cap) return 1;
  const hands = state._hands?.[prof] ?? handsAt(state, prof);
  return hands > cap ? cap / hands : 1;
}
function handsAt(state, prof) { let n = 0; for (const f of state.families) if (f.prof === prof) n += workOf(f); return n; }
// goods a family keeps: two years of its own use, at least HOARD_MIN a head, more for what its work uses
function hoardCap(state, f, k) {
  const { kind } = parseKey(k), n = folkOf(f);
  let use = (USE[kind] || 0) * 4 * HOARD_YEARS * n;
  const sh = SHOPS[f.prof]; if (sh && sh.uses[k]) use += sh.uses[k] * sh.rate * workOf(f) * 4 * HOARD_YEARS;
  if (k === 'wood') use += FIREWOOD.reduce((a, b) => a + b, 0) * n * HOARD_YEARS;
  return Math.max(use, HOARD_MIN * n);
}

// Until the market exists: families short of food buy it from families with food to spare, at PRICE, paying with
// whatever they hold beyond their own wants. Firewood and clothing go the same way.
export function localSwap(state, needs = ['food', 'wood', 'clothing', 'tools']) {
  const want = (f, g) => {
    const n = folkOf(f);
    if (g === 'food') return n * EAT * 2 - foodOf(f);                 // two seasons of food
    if (g === 'wood') return n * 1.6 - has(f, 'wood');
    if (g === 'clothing:1') return n * 0.5 - has(f, 'clothing:1');
    if (g === 'tools:1') return handsOf(f) * 0.3 - has(f, 'tools:1');
    return 0;
  };
  const spare = (f, g) => Math.max(0, -want(f, g));
  for (const need of ['food', 'wood', 'clothing:1', 'tools:1']) {
    const buyers = state.families.filter(f => want(f, need) > 0.5).sort((a, b) => want(b, need) - want(a, need));
    for (const b of buyers) {
      for (const s of state.families) {
        if (s === b || want(b, need) <= 0.5) continue;
        const goods = need === 'food' ? FOODS : [need];
        for (const g of goods) {
          let q = Math.min(need === 'food' ? Math.min(has(s, g), spare(s, 'food')) : spare(s, g), want(b, need));
          if (q <= 0.01) continue;
          // pay: grain first (unless buying food), then other goods the buyer has to spare
          let cost = q * worthOf(state, g), paid = 0;
          for (const pg of Object.keys(b.store)) {
            if (paid >= cost) break;
            if (need === 'food' && FOODS.includes(pg)) continue;
            const room = pg === 'wood' ? spare(b, 'wood') : pg === 'clothing:1' ? spare(b, 'clothing:1') : pg === 'tools:1' ? spare(b, 'tools:1') : has(b, pg);
            const n = Math.min(room, (cost - paid) / worthOf(state, pg));
            if (n > 0.01) { give(s, pg, take(b, pg, n)); paid += n * worthOf(state, pg); }
          }
          q = Math.min(q, paid / worthOf(state, g));
          give(b, g, take(s, g, q));
        }
      }
    }
  }
}

// Families that grow no food buy theirs first each season (Dustin 2026-12-04), from families with food past what they
// need until their next harvest, paying with what they make at its worth. f.unsold names what nobody would take.
const FOOD_PROFS = ['farmer', 'herder', 'fisher', 'hunter'];
// a skilled trade sells to the food growers at a markup on the market price, which may fall below a good's plain worth (Dustin 2026-12-04)
export const CRAFT_MARKUP = 1.5;
function buyFood(state) {
  const s = state.season, toHarvest = ((2 - s + 4) % 4) + 1;          // seasons to eat before the next harvest is in
  const keepOf = c => folkOf(c) * EAT * (c.prof === 'farmer' ? toHarvest : 2);
  const sellers = state.families.filter(c => FOOD_PROFS.includes(c.prof) || SHOPS[c.prof]?.hire);
  for (const f of state.families) {
    f.unsold = null;
    if (FOOD_PROFS.includes(f.prof)) continue;
    let need = Math.ceil(folkOf(f) * EAT * 2 - foodOf(f));
    if (need <= 0) continue;
    const goods = Object.keys(f.store).filter(k => !EATS.includes(k) && k !== 'wheat:1' && has(f, k) >= 1
      && !(k === 'wood' && has(f, k) <= folkOf(f) * 1.6) && !(k.startsWith('clothing') && has(f, k) <= folkOf(f) * 0.5) && !(k.startsWith('tools') && has(f, k) <= handsOf(f) * 0.3));
    let paidAny = false;
    for (const c of sellers) {
      if (c === f || need <= 0) continue;
      for (const g of EATS) {
        let q = Math.floor(Math.min(need, has(c, g), foodOf(c) - keepOf(c)));
        if (q <= 0) continue;
        let cost = q * worthOf(state, g);
        for (const k of goods) {
          if (cost <= 0) break;
          const w = Math.max(0.01, worthOf(state, k)) * CRAFT_MARKUP, n = Math.min(has(f, k), Math.ceil(cost / w));
          if (n > 0) { give(c, k, take(f, k, n)); cost -= n * w; paidAny = true; }
        }
        if (cost > 0) q = Math.floor(q - cost / worthOf(state, g));
        if (q > 0) { give(f, g, take(c, g, q)); need -= q; }
      }
    }
    if (need > 0 && !paidAny) f.unsold = goods.length ? goods.map(k => k.split(':')[0]).slice(0, 2).join(' or ') : 'nothing to sell';
  }
}

// What a family makes for itself at home, enough for its own use (tier 1, the plainest):
// tools of wood and stone and wooden bowls from wood, hide clothing sewn from hides (two hides a garment).
export const HOME = { 'tools:1': { from: 'wood', per: 1, use: 0.1 }, 'pottery:1': { from: 'wood', per: 1, use: 0.05 },
  'clothing:1': { from: 'hides', per: 2, use: 0.35 } };   // hide clothing sewn at home, a garment from two hides
export const GATHER = [1.2, 0.8, 1.2, 1.0];        // deadwood a helper (child or elder) gathers for the hearth a season
function homeMade(f, season) {
  give(f, 'wood', helpersOf(f) * GATHER[season]);
  for (const k in HOME) {
    const h = HOME[k], want = Math.ceil(folkOf(f) * h.use * 2) - has(f, k);
    if (want <= 0) continue;
    const spareFrom = h.from === 'wood' ? has(f, 'wood') - folkOf(f) * 1.2 : has(f, h.from);
    const n = Math.min(want, Math.floor(Math.max(0, spareFrom) / h.per));
    if (n > 0) { take(f, h.from, n * h.per); give(f, k, n); }
  }
}
// Every family has a mud house, and a fire in it gives light while it has firewood: these are not goods to sell,
// so they are added only when its wants are weighed.
// Dustin 2026-12-03: the first level of every good is met by having its basic resource: grain, a mud house, wood (and stone)
// for tools and bowls, hides for clothes, meat or fish to butcher, milk, firewood for light.
const BASIC = { 'tools:1': ['wood'], 'pottery:1': ['wood', 'clay'], 'clothing:1': ['hides'], 'meat:1': ['fish:1'] };
function withHome(f) {
  const store = { ...f.store };
  if (houseTier(f)) store['housing:' + houseTier(f)] = 1;   // its house, at its tier (the longhouse gives none)
  for (const k in BASIC) if (!(store[k] > 0) && BASIC[k].some(g => has(f, g) >= 1)) store[k] = 1;
  if ((f.warm ?? 1) >= 0.5) store['lighting:1'] = 1;     // a fire at all, even a mean one, gives light
  return { ...f, store };
}

// ---- one season ----
export function stepTribe(state) {
  if (state.over) return state;
  const s = state.season, rng = state.rng;
  for (const f of state.families) f.why = [];
  state._hands = {}; for (const f of state.families) state._hands[f.prof] = (state._hands[f.prof] || 0) + workOf(f);

  // land: farming families to their fields (own, common, then others' as sharecroppers)
  assignFields(state);
  // work: each family at its profession, unless its clan has stopped work in protest
  for (const f of state.families) {
    const y = SHOPS[f.prof] ? workShop(state, f) : yieldOf(state, f, s);
    if (SHOPS[f.prof]) sellWares(state, f);
    if (f.prof === 'farmer' && y['wheat:1']) y['wheat:1'] = reapFields(state, f, y['wheat:1']);
    f.made = y;
    f.idle = !!clanOf(state, f)?.protest;
    if (!SHOPS[f.prof]) for (const g in y) give(f, g, y[g]);
    // tools wear; without tools a family works at 3/4
    const tw = workOf(f) * 0.025;
    f.toolX = has(f, 'tools:1') >= tw ? 1 : 0.75;
    take(f, 'tools:1', tw);
  }

  // dues: each autumn every family (not the headman's, not a clan in protest) pays its share of grain
  if (s === 2) {
    let got = 0;
    for (const f of state.families) {
      if (f.id === state.headman || clanOf(state, f)?.protest || clanOf(state, f)?.refuse) continue;   // refusing clans pay nothing (rule.js)
      // any food pays (Dustin 2026-12-04): the share of each food the family holds
      for (const g of FOODS) {
        const n = take(f, g, has(f, g) * state.dues);
        give(state.treasury, g, n); got += n * worthOf(state, g) / worthOf(state, 'wheat:1');
      }
    }
    // ... and where grain is ample, the food that is not grain is sold to the families for grain (Dustin 2026-12-04)
    const tr = state.treasury, list = FOODS.filter(g => g !== 'wheat:1').map(g => [g, Math.floor(has(tr, g) - folkOf(tr) * EAT * 2)]).filter(x => x[1] > 0);
    if (list.length) sellFor(state, tr, Infinity, list);
    state.duesLast = got;
  }

  carryOut(state);   // traders go out every season (Dustin 2026-12-04), winter at half load

  // home work: the plainest goods are made at the hearth from the family's own wood and hides
  for (const f of state.families) homeMade(f, s);

  // the market (or the plain swap until it exists)
  // firewood is not on the market's list: neighbours swap it for grain, as before the market
  buyFood(state);
  if (state.market && state.market.settle) { state.market.settle(state); localSwap(state, ['wood']); } else localSwap(state);

  // eat, burn, wear
  for (const f of state.families) {
    const n = folkOf(f), need = n * EAT;
    let ate = 0;
    for (const g of EATS) ate += take(f, g, need - ate);
    f.fed = need ? ate / need : 1;
    // forced to change (Dustin 2026-12-04): a family that grows no food and goes hungry a year long gives its trade up for the land
    if (!FOOD_PROFS.includes(f.prof)) {
      f.lean = f.fed < 0.8 ? (f.lean || 0) + 1 : 0;
      if (f.lean >= 4) {
        const to = worthOf(state, 'wood') * 5 > worthOf(state, 'wheat:1') * 4 ? 'woodcutter' : 'farmer';
        note(state, `${f.head.name}'s family could not live as ${PROFS[f.prof].name.toLowerCase()} and has taken up ${to === 'farmer' ? 'farming' : 'woodcutting'}.`);
        f.prof = to; f.skill = Math.min(f.skill, RETRAIN); f.lean = 0; f.part = {}; f.shop = null;
      }
    }
    const wood = n * FIREWOOD[s];
    f.warm = wood ? take(f, 'wood', wood) / wood : 1;
    const cl = n * CLOTH_WEAR / 4;
    let worn = 0;                                        // any garment wears, plainest first
    for (const k of ['clothing:1', 'clothing:2', 'clothing:3', 'clothing:4']) worn += take(f, k, cl - worn);
    f.clad = cl ? worn / cl : 1;
    // pots wear like tools (Dustin 2026-12-04): each head breaks POT_WEAR a season, plainest first, and a store breaks a little
    let pw = n * POT_WEAR;
    for (const k of ['pottery:1', 'pottery:2', 'pottery:3', 'pottery:4']) { pw -= take(f, k, pw); take(f, k, has(f, k) * POT_BREAK); }
    // what is not eaten spoils a little (milk and fish fast)
    for (const [g, k] of [['dairy:1', 0.5], ['fish:1', 0.3], ['meat:1', 0.15], ['wheat:1', 0.02]]) take(f, g, has(f, g) * k);
    // hoards (Dustin 2026-12-04): what is kept past two years' use and finds no buyer rots, is lost or given away
    for (const k of Object.keys(f.store)) { if (k === 'coin' || k === 'wheat:1') continue;
      const over = has(f, k) - hoardCap(state, f, k); if (over > 0) take(f, k, Math.ceil(over * HOARD_LOSS)); }
    // hunger kills (a season's share of a year's hunger deaths)
    if (f.fed < 0.8) for (const i of [0, 4, 3, 1, 2]) f.bands[i] -= binom(rng, f.bands[i], (0.8 - f.fed) * 0.12);
  }

  // houses: a season's building, and new houses begun
  stepHouses(state);
  // after harvest, wealthy families with grain to spare buy common fields (land.js)
  if (s === 2) familiesBuy(state, t => note(state, t));

  // feasts, ale, the priest's offering, quarrels (rule.js)
  ruleSeason(state);
  // happiness and loyalty
  for (const f of state.families) {
    let h = 62;
    if (f.fed < 1) { h -= (1 - f.fed) * 70; f.why.push('hungry'); } else if (foodOf(f) > folkOf(f) * 2) { h += 8; f.why.push('well fed'); }
    if (s === 3 && f.warm < 1) { h -= (1 - f.warm) * 30; f.why.push('cold'); }
    if (f.clad < 1) { h -= (1 - f.clad) * 15; f.why.push('in rags'); }
    h += f.cls * 3;
    if (state.market) { const v = withHome(f), g = happinessFromGoods(v, state.market); f.goodsWhy = v.goodsWhy; h += g; if (g < -5) f.why.push('wants goods'); }
    const lg = longhouseGloom(f); if (lg) { h += lg; f.why.push('in the longhouse'); }
    if (f.idle) h -= 5;
    h += landMood(state, f);
    h += ruleMood(state, f);
    f.happy += (Math.max(0, Math.min(100, h)) - f.happy) / 3;
    const pull = f.happy - (state.dues - DUES) * 150 + (f.gift || 0) + rulePull(state, f);
    f.loyal += (Math.max(0, Math.min(100, pull)) - f.loyal) / 4;
    f.gift = (f.gift || 0) * 0.8;
  }
  for (const c of state.clans) {
    const fs = familiesOf(state, c); const w = fs.reduce((a, f) => a + folkOf(f), 0) || 1;
    c.happy = fs.reduce((a, f) => a + f.happy * folkOf(f), 0) / w;
    c.loyal = fs.reduce((a, f) => a + f.loyal * folkOf(f), 0) / w;
    const wasProtest = c.protest;
    c.protest = c.id !== headmanFamily(state)?.clan && c.loyal < PROTEST;
    if (c.protest && !wasProtest) note(state, `${cap(c.name)} have laid down their work in protest.`);
    if (!c.protest && wasProtest) note(state, `${cap(c.name)} have gone back to work.`);
  }
  ruleClans(state);   // warning steps, a rising (rule.js)

  // the year turns in winter
  if (s === 3) yearEnd(state);
  else if (!state.over) pruneEmpty(state);
  for (const f of state.families) { f.size = folkOf(f); f.class = CLASSES[f.cls]; }
  state.season = (s + 1) % 4;
  if (state.season === 0) state.year++;
  return state;
}

// Families with no one left are gone (their store to kin), and an emptied headman's household passes the headship on.
// Run each season, not only at the year's end, so no empty family stands between steps. True if the tribe is no more.
function pruneEmpty(state) {
  for (const f of state.families.filter(f => folkOf(f) <= 0)) {
    note(state, `The family of ${f.head.name} has died out.`);
    const kin = state.families.find(g => g !== f && g.clan === f.clan && folkOf(g) > 0);
    if (kin) moveAll(f, kin);
  }
  state.families = state.families.filter(f => folkOf(f) > 0);
  if (!headmanFamily(state)) {
    // the headman's household is gone: the headship passes to the biggest family of his clan, else of the tribe
    const clanFams = state.families.filter(f => f.clan === state.headClan);
    const pool = clanFams.length ? clanFams : state.families;
    if (!pool.length) { endGame(state, 'The tribe is no more.'); return true; }
    const h = pool.reduce((a, f) => (folkOf(f) > folkOf(a) ? f : a), pool[0]);
    state.headman = h.id;
    note(state, `Your household is gone. ${h.head.name}, of your kin, is headman now.`, true);
  }
  state.headClan = headmanFamily(state).clan;
  return false;
}

function yearEnd(state) {
  const rng = state.rng;
  // the whole tribe crowds its land (Dustin 2026-12-04): crafts buy their food, so the food works' land, FOLK_A_HAND
  // folk to a hand it can take, bounds the tribe; births slow past CROWD_AT of that and all but stop at it
  const feeds = FOOD_PROFS.reduce((a, p) => a + (landOf(state, p) || 0), 0) * FOLK_A_HAND, folkNow = tribeFolk(state);
  const crowd = Math.max(0.1, Math.min(1, (feeds - folkNow) / (feeds * (1 - CROWD_AT))));
  for (const f of state.families) {
    const b = f.bands, fed = Math.min(1, f.fed);
    // births
    const women = Math.round(b[2] / 2);
    // births slow when the store runs thin (Dustin 2026-12-04: the land, not a number, holds the tribe back)
    const plenty = Math.max(0.25, Math.pow(landX(state, landOf(state, f.prof) ? f.prof : 'farmer'), 2));
    b[0] += binom(rng, women, BIRTH * Math.pow(fed, 2) * plenty * crowd * (folkOf(f) > 16 ? 0.7 : 1));
    // deaths
    for (let i = 0; i < 5; i++) b[i] -= binom(rng, b[i], DEATH[i] * (fed < 0.9 ? 1.6 : 1));
    // ageing
    const up = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) up[i] = binom(rng, b[i], 1 / BAND_YEARS[i]);
    for (let i = 0; i < 4; i++) { b[i] -= up[i]; b[i + 1] += up[i]; }
    // skill grows with years at the work
    f.skill = Math.min(1, f.skill + 0.04 * (f.idle ? 0 : 1));
    // the head ages and may die; the heir is the eldest son, else the eldest grown child
    f.head.age++;
    const hd = f.head.age < 45 ? 0.01 : f.head.age < 60 ? 0.03 : f.head.age < 70 ? 0.08 : 0.2;
    if (rng() < hd) headDies(state, f);
    f.wealth = wealthOf(state, f);
    const per = f.wealth / Math.max(1, folkOf(f));
    if (f.cls < 3) f.cls = per >= CLASS_AT[2] ? 2 : per >= CLASS_AT[1] ? 1 : 0;
  }
  // families with no one left are gone
  if (pruneEmpty(state)) return;

  // branching: a grown son leaves with his own household and a quarter of the store
  for (const f of [...state.families]) {
    const rich = foodOf(f) >= RICH_FOOD * folkOf(f);   // a full store sends a son off sooner (Dustin 2026-12-04)
    if (folkOf(f) < (rich ? RICH_BRANCH : BRANCH_AT) || f.bands[2] < 4) continue;
    const take3 = i => { const n = Math.floor(f.bands[i] / 3); f.bands[i] -= n; return n; };
    const nb = [take3(0), take3(1), 2 + take3(2) - 0, 0, 0];
    f.bands[2] -= 2;
    // a son takes up quarrying when stone is dear and nobody digs it (Dustin 2026-12-04), else his father's work
    const quarry = worthOf(state, 'stone') >= STONE_DEAR && !state.families.some(o => o.prof === 'quarryman')
      && !(state.year - (state.quarryTried ?? -99) < QUARRY_GAP);   // a son who failed at it is not followed at once
    if (quarry) state.quarryTried = state.year;
    // ... or trading, when wool or hides glut and the tribe has fewer than one trader family a TRADER_PER folk (Dustin 2026-12-04)
    const trade = !quarry && TRADE_OUT.some(k => worthOf(state, k) < TRADER_AT * (PRICE[k] || 1))
      && state.families.filter(o => o.prof === 'trader').length < Math.floor(tribeFolk(state) / TRADER_PER);
    const d = newFamily(state, f.clan, nb, quarry ? 'quarryman' : trade ? 'trader' : SHOPS[f.prof] ? 'farmer' : f.prof, true, rng.int(20, 30));   // one family to a shop: a shop family's son farms
    d.skill = f.skill * 0.8; d.happy = f.happy; d.loyal = f.loyal; d.cls = f.cls; d.from = f.id;
    for (const g of Object.keys(f.store)) give(d, g, take(f, g, f.store[g] * BRANCH_SHARE));
    // a house of its own if it can pay for one, else the headman's longhouse while there is room (Dustin 2026-12-04)
    const houseCost = Object.entries(OWN_HOUSE).reduce((a, [g, n]) => a + Math.max(0, n - (d.store[g] || 0)) * worthOf(state, g), 0);
    d.house = houseCost > (d.store['wheat:1'] || 0) - folkOf(d) * 2 && longhouseRoom(state.buildings, state.families) > 0 ? 'longhouse' : 'own';
    note(state, `${d.head.name}, son of ${f.head.name}, has set up his own household.`);
  }

  // families in the longhouse leave once they can build their own house
  for (const f of leaveLonghouse(state.families, g => worthOf(state, g))) note(state, `${f.head.name}'s family has left the longhouse for a house of its own.`);

  // clans split when too big: the newer half goes under its eldest head
  for (const c of [...state.clans]) {
    const fs = familiesOf(state, c);
    if (fs.length <= SPLIT_AT) continue;
    const keep = new Set([c.head, state.headman]);
    const go = fs.filter(f => !keep.has(f.id)).sort((a, b) => b.id - a.id).slice(0, Math.floor(fs.length / 2));
    const lead = go.reduce((a, f) => (f.head.age > a.head.age ? f : a), go[0]);
    const nc = { id: state.nextId++, name: clanName(state), head: lead.id, loyal: c.loyal, happy: c.happy, protest: false, lowYears: 0, from: c.id };
    state.clans.push(nc);
    for (const f of go) f.clan = nc.id;
    note(state, `${cap(c.name)} have split: ${lead.head.name} leads ${nc.name}.`);
  }
  // a clan head lost to death or a move: the eldest head of the clan leads it
  for (const c of state.clans) {
    const fs = familiesOf(state, c);
    if (!fs.length) continue;
    const hf = fs.find(f => f.id === state.headman);
    if (hf) c.head = hf.id;
    else if (!fs.some(f => f.id === c.head)) c.head = fs.reduce((a, f) => (f.head.age > a.head.age ? f : a), fs[0]).id;
  }
  state.clans = state.clans.filter(c => familiesOf(state, c).length);

  // a clan long disloyal leaves the tribe
  for (const c of [...state.clans]) {
    if (c.id === headmanFamily(state).clan) continue;
    c.lowYears = c.loyal < LEAVE ? (c.lowYears || 0) + 1 : 0;
    if (c.lowYears >= 2) {
      note(state, `${cap(c.name)} have left the tribe.`);
      // satellites.js clanLeaves picks them up (stepSatellites) and makes them a free village of their own
      (state.leaving ||= []).push({ clan: c, families: state.families.filter(f => f.clan === c.id) }); state.leaving = state.leaving.slice(-4);
      state.families = state.families.filter(f => f.clan !== c.id);
      state.clans = state.clans.filter(x => x !== c);
      state.left = (state.left || 0) + 1;
    }
  }

  // the tribe overthrows a headman it has long stopped following (game over)
  const tl = tribeLoyalty(state);
  state.low = tl < OVERTHROW ? state.low + 1 : 0;
  if (state.low >= 2) return endGame(state, 'The tribe has turned against you. You are overthrown.');
  if (!state.reeve && tribeFolk(state) >= REEVE_AT) { state.reeve = true; note(state, 'The tribe is large enough to need a reeve.'); }
}

// The headman falls out in the land (revamp.js onHeadmanFalls): his family's head dies and the heir takes over by the
// family rule (headDies); a household left empty passes the headship as the season's step would (biggest family of
// his clan, else of the tribe). Returns { was, name, rel } for the banner, rel 'son', 'daughter' or 'kinsman'.
export function headmanFalls(state) {
  const f = headmanFamily(state);
  if (!f || state.over) return null;
  const was = f.head.name;
  headDies(state, f);
  if (folkOf(f) > 0) return { was, name: f.head.name, rel: f.head.male ? 'son' : 'daughter' };
  state.families = state.families.filter(g => g !== f);
  const kin = state.families.filter(g => g.clan === f.clan), pool = kin.length ? kin : state.families;
  if (!pool.length) { endGame(state, 'The tribe is no more.'); return { was, name: null, rel: null }; }
  const h = pool.reduce((a, g) => (folkOf(g) > folkOf(a) ? g : a), pool[0]);
  moveAll(f, h);
  state.headman = h.id; state.headClan = h.clan;
  note(state, `${was} is dead and his household gone. ${h.head.name}, of his kin, is headman now.`, true);
  return { was, name: h.head.name, rel: 'kinsman' };
}

export function headDies(state, f) {
  const was = f.head.name, b = f.bands;
  const band = b[2] > 0 ? 2 : b[3] > 0 ? 3 : b[1] > 0 ? 1 : b[4] > 0 ? 4 : -1;
  if (band < 0) { b.fill(0); return; }
  b[band]--;                                        // the dead head counted in his band
  if (folkOf(f) <= 0) return;
  const heirBand = b[2] > 0 ? 2 : b[3] > 0 ? 3 : b[1] > 0 ? 1 : 4;
  const male = state.rng() < 0.8;                   // eldest son, else eldest grown child (a daughter)
  f.head = { name: nameOf(state, male), male, age: [3, 12, 22, 45, 66][heirBand] + state.rng.int(0, 4) };
  const rel = male ? 'son' : 'daughter';
  if (f.id === state.headman) note(state, `${was} is dead. His ${rel} ${f.head.name} is headman now.`, true);
  else note(state, `${was} is dead; ${f.head.name}, his ${rel}, heads the family.`);
}

// The top bar in the families game: the tribe's food added up across every family (the headman's own store apart),
// as seasons of eating, and its heart, the families' happiness weighed by folk, with the lowest clan in the hover box.
const MOODS = [[75, 'glad'], [60, 'content'], [45, 'uneasy'], [30, 'sullen'], [0, 'bitter']];
export const moodOf = h => MOODS.find(([at]) => h >= at)[1];
export function tribeBar(state) {
  const folk = tribeFolk(state), hm = headmanFamily(state);
  let food = 0, wood = 0, happy = 0;
  for (const f of state.families) { happy += f.happy * folkOf(f); if (f === hm) continue; food += foodOf(f); wood += has(f, 'wood'); }
  const others = folk - (hm ? folkOf(hm) : 0);
  const seasons = Math.floor(food / Math.max(1, others * EAT));
  const heart = folk ? happy / folk : 50;
  const low = state.clans.reduce((a, c) => (!a || c.happy < a.happy ? c : a), null);
  return { folk, seasons, heart: moodOf(heart),
    storeTip: `Food in the families' own stores, ${Math.round(food)} in all; wood ${Math.round(wood)}. The headman's store is apart.`,
    heartTip: `How the families feel: ${Math.round(heart)} of 100.` + (low ? ` Lowest: ${cap(low.name)}, ${moodOf(low.happy)} (${Math.round(low.happy)}).` : '') };
}

export function tribeLoyalty(state) {
  const w = tribeFolk(state) || 1;
  return state.families.reduce((a, f) => a + f.loyal * folkOf(f), 0) / w;
}

// The headman gives from his treasury to a family or a whole clan: loyalty by the gift's worth a head.
export function giveGift(state, to, good, n) {
  const fams = (to.bands ? [to] : familiesOf(state, to)).filter(f => folkOf(f) > 0 && f.id !== state.headman);   // never back to himself
  if (!fams.length) return 0;   // no one to give to: the grain stays in the treasury
  const got = take(state.treasury, good, n); if (!got) return 0;
  const w = fams.reduce((a, f) => a + folkOf(f), 0) || 1;
  for (const f of fams) {
    const share = got * folkOf(f) / w;
    give(f, good, share);
    f.gift = (f.gift || 0) + Math.min(30, share * worthOf(state, good) / Math.max(1, folkOf(f)) * 6);
  }
  return got;
}

export function setDues(state, share) { if (Number.isFinite(share)) state.dues = Math.max(0, Math.min(0.4, share)); }

export function endGame(state, why) { state.over = why; note(state, why, true); }
export function note(state, text, great = false) { state.log.push({ year: state.year, season: state.season, text, great }); if (state.log.length > 200) state.log.shift(); }
const cap = s => s[0].toUpperCase() + s.slice(1);

// Saves: the rngs are functions, so they are saved as their seeds' draw counts would be awkward; instead a tribe
// is saved whole minus the rngs, with a fresh rng drawn from the year (deterministic, not identical to an unbroken run).
export function saveTribe(state) {
  const { rng, nameRng, market, ...rest } = state;
  const marks = rng.mark && nameRng.mark ? { rngAt: rng.mark(), nameAt: nameRng.mark() } : { seedNow: Math.floor(state.rng() * 1e9) };
  return JSON.parse(JSON.stringify({ ...rest, ...marks }));
}
export function loadTribe(data) {
  const s = JSON.parse(JSON.stringify(data));
  if (s.rngAt) { s.rng = countedRng(s.rngAt.seed, s.rngAt.n); s.nameRng = countedRng(s.nameAt.seed, s.nameAt.n); }
  else { s.rng = countedRng(s.seedNow); s.nameRng = countedRng(s.seedNow + 1); }   // saves from before the counted rng
  delete s.rngAt; delete s.nameAt; delete s.seedNow;
  s.market = makeMarket(s, { give, take });
  for (const f of s.families) if (f.house === 'own') f.tier ||= 1;   // saves from before houses had tiers
  linkTreasury(s);
  return s;
}
