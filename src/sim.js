// The settlement's life, one season at a time. Pure logic: no DOM, no three.js; runs under node.
//
// Folk are counted in age bands, never one by one: 0-4, 5-14, 15-39, 40-59, 60+.
// Goods live in each settlement's `store`; one measure feeds one grown person for one season.
//   grain - from the fields, reaped in autumn; keeps well
//   fish  - from the dock; spoils fast
//   meat  - beasts slaughtered in autumn; spoils fast
//   milk  - from the herd and flocks, spring to autumn; spoils fast
//   wild  - foraged in the woods; spoils fast
// Materials sit in the same store but are not eaten: wood, stone, clay, copper (ore), hides, wool,
// and the goods made from them: leather, cloth, clothing, tools, copper tools, charcoal, copperbar (smelted copper);
// iron ore from bog pits and iron mines, ironbar (iron drawn from the bloom) and iron tools.
// Work sites (`works`) take a crew of hands each season: woodcutters' camps, quarries, clay pits, mines, bog pits, iron mines.
// Workshops (tannery, weaving shed, smithy) are buildings that take a crew once raised.
// Folk wear out clothing and tools each season: `clad` and `tooled` say how well they are kept.
// Trade (to come) will move `store` entries between settlements; nothing here assumes there is only one.
//
// All chance comes from a mulberry32 counter kept in state.rng, so a saved game resumes the same way.

import { layTrack, pruneTracks, trackTiles, wayNear, footprint, gridTiles, dropHiddenJoins, buildingBox, boxOf, boxesMeet, boxPoints, boxTiles, lineNearBox } from './tracks.js';
import { reeveLays } from './marks.js';
import { stepVoices, reeveBoard, workX, birthX, newVoices, ensureVoices } from './voices.js';
import { HOUSE_SIZES } from './world.js';
import { carryWant, runTrade, stepNeighbours, ensureNeighbours } from './trade.js';
import { climateX, northOf } from './region/climate.js';

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const RATIONS = ['Lean', 'Careful', 'Full'];
export const RATION_SHARE = [0.75, 0.9, 1.0];
export const GOODS = ['grain', 'fish', 'meat', 'milk', 'wild'];
export const MATERIALS = ['wood', 'stone', 'clay', 'copper', 'hides', 'wool', 'leather', 'cloth', 'clothing', 'tools', 'coppertools', 'charcoal', 'copperbar', 'ironore', 'ironbar', 'irontools'];
export const WORK_TYPES = ['wood', 'peatbank', 'quarry', 'claypit', 'mine', 'bogpit', 'ironmine'];
export const WORKSHOPS = ['tannery', 'weaver', 'smithy'];
// the revamp's shops (dairy ... chandler) are raised like any building; their work runs in the families sim
export const NEW_SHOPS = ['dairy', 'butcher', 'kiln', 'joiner', 'glasshouse', 'chandler', 'brewhouse', 'shrine'];
export const BUILD_TYPES = ['granary', 'longhouse', 'mill', 'bakehouse', ...WORKSHOPS, ...NEW_SHOPS];
// Bread: grain the millers grind and the bakers bake feeds in full; grain eaten unground, as pottage, feeds three parts in four.
// A mill takes up to MILL_CREW millers, a bakehouse up to BAKE_CREW bakers; there may be several of each. The farm village's
// windmill and its old village oven stand from the start. The ovens burn a good deal of wood.
export const MILL_CREW = 6, BAKE_CREW = 4;
export const MILL_RATE = 45;   // grain a miller grinds in a season: flour for about fifty folk
export const BAKE_RATE = 27;   // grain a baker bakes into bread in a season: bread for about thirty folk
const OVEN_WOOD = 0.025; // wood burned for each measure of grain baked
const QUERNS = 2;       // hands at the querns where there is no mill
export const POTTAGE = 0.75;   // what unground grain is worth, boiled whole
export const WORK_DEPOSIT = { quarry: 'stone', claypit: 'clay', mine: 'copper', bogpit: 'bogiron', ironmine: 'ironrock', peatbank: 'peat' };
// what each work puts in the store
export const WORK_STORE = { wood: 'wood', quarry: 'stone', claypit: 'clay', mine: 'copper', bogpit: 'ironore', ironmine: 'ironore', peatbank: 'peat' };
// The smith's steps: a bloomery once twenty copper tools are made; the iron mine once twenty iron tools are.
export const BLOOMERY_AFTER = 20, IRONMINE_AFTER = 20;
export const BUILD_COST = { granary: { stone: 30, wood: 10 }, longhouse: { wood: 40, stone: 10 },
  mill: { wood: 35 }, bakehouse: { wood: 25 }, // a timber post mill; a bakehouse with an oven of cob
  tannery: { wood: 15, stone: 5 }, weaver: { wood: 20 },
  dairy: { wood: 20, stone: 5 }, butcher: { wood: 15, stone: 5 }, kiln: { stone: 15, clay: 15 }, joiner: { wood: 25 },
  glasshouse: { stone: 20, clay: 10, wood: 10 }, chandler: { wood: 15, stone: 5 }, brewhouse: { wood: 20, stone: 5 }, shrine: { wood: 15, stone: 15 }, smithy: { stone: 15, wood: 10, clay: 5 }, bloomery: { stone: 20, clay: 15 } };
// Workshops: crew, and the season's pace (winter is spinning time).
export const SHOP_CREW = { tannery: 4, weaver: 6, smithy: 4 };
export const SHOP_SEASON = { tannery: [1, 1, 1, 0.5], weaver: [0.8, 0.8, 1, 1.2], smithy: [1, 1, 1, 1] };
export const TANNERY_WATER = 3; // tiles
// Clothing worn out per head each season, and tools per grown hand.
export const CLOTH_WEAR = 0.025, TOOL_WEAR = 0.1;
// Home-made goods: wool and hides per garment sewn by hand, garments per head a season at most; share of tool wear whittled at home.
export const FORAGE_HIDES = 0.05;
// hand sewing at home wastes much (Dustin 2026-12-01: the herds breed faster, so homespun takes more raw stuff)
export const HOME_WOOL = 5, HOME_HIDES = 2.5, HOME_RATE = 0.03, HOME_TOOLS = 0.55;
export const CREW = 6;
// Mines are narrow: a few hands dig all the ore the smith can use.
export const MINE_CREW = { mine: 3, bogpit: 3, ironmine: 3, peatbank: 3 };
// Camps are not limited in number: the woods themselves are, felled tile by tile and slow to grow back.
export const CAMP_REACH = 5; // tiles of forest a woodcutters' camp works
export const WORK_RATE = { wood: 1.3, quarry: 0.9, claypit: 1.0, mine: 0.7, bogpit: 0.5, ironmine: 0.6, peatbank: 2.0 };   // peat: about as much fuel a hand as felling
export const WORK_SEASON = { wood: [1.0, 0.6, 1.0, 1.5], quarry: [1, 1, 1, 0.3], claypit: [1, 1, 1, 0.3], mine: [1, 1, 1, 0.3], bogpit: [1, 1, 1, 0.2], ironmine: [1, 1, 1, 0.3], peatbank: [1, 1.2, 0.4, 0] }; // peat is cut in spring and summer and dried
const WORK_WORDS = { quarry: 'quarry', claypit: 'clay pit', mine: 'mine', bogpit: 'bog pit', ironmine: 'iron mine', peatbank: 'peat bank' };
export const WOOD_PER_TILE = 80;
// Coppice: a wood the folk plant on open grass, of hazel and willow stools cut back to the ground in turn.
// Its crew plant it, then tend it from spring to autumn (it grows only as far as it is tended), and cut it in
// rotation: a tile first after 8 years of growth, then every 10, about a tenth of the coppice a year.
export const COPPICE_TILES = 10, COPPICE_CREW = 3;
export const COPPICE_FIRST = 8, COPPICE_ROT = 10;
const COPPICE_WOOD = 40;      // poles from one tile, about half what a grown tree gives
const COPPICE_PLANT = 0.5;    // hand-seasons to plant one tile
const COPPICE_TEND = 0.12;    // hands a tile wants each growing season
const COPPICE_RATE = 4;       // poles cut by a hand in a season: light work beside felling a grown tree
const GROW_SEASON = [1 / 3, 1 / 3, 1 / 3, 0];
// Charcoal burners cut ripe poles from the coppice and burn them slowly in earth clamps beside it: three poles to one
// charcoal, as at the smithy. They burn only what the ore in store wants, and a little over.
export const BURN_CREW = 3;
const BURN_RATE = 6;          // poles a burner cuts and stacks in a season
const COAL_KEEP = 8;          // charcoal kept in hand past what the ore wants
// A camp with fewer standing trees in reach than this is thin: its cutters walk further for less.
export const CAMP_THIN = 20;
// Pasture: an uneven strip of grass the folk hedge round and keep a flock on, mostly sheep. Its shepherds hedge it
// (a few hand-seasons and a little wood a tile), then it is stocked from the herd's lambs and fills over a few
// years. A hedged pasture bears about ten times the beasts open grass does. Beasts past what it bears are
// slaughtered each autumn for hides and meat; wool is shorn in summer. Untended flocks stray and sicken in winter.
export const PASTURE_TILES = 12, PASTURE_CREW = 2, PASTURE_MIN = 9;
const PASTURE_BEASTS = 0.7;   // beasts a hedged tile bears
const PASTURE_HEDGE = 0.3;    // hand-seasons to hedge one tile
const PASTURE_WOOD = 1;       // wood for stakes and wattle, one a tile
const PASTURE_STOCK = 3;      // beasts brought over from the herd each spring while a pasture is filling
const FLOCK_CARE = 6;         // beasts one shepherd keeps
const COMMON_BEASTS = 0.05;   // beasts a tile of open grass bears; the far north's herds range the moor and rough ground too, twice that
// Herding (Dustin 2026-12-01: living by the herd should pay). The common herd is mostly cattle, the flocks mostly sheep.
export const HERD_GROW = 0.4;        // calves a year, a share of the herd (spring)
export const FLOCK_GROW = 0.45;      // lambs a year, a share of the flock (twins in good years)
export const HERD_MILK = [0.6, 0.6, 0.3, 0];  // milk a tended beast of the herd gives each season
export const FLOCK_MILK = [0.4, 0.4, 0.2, 0]; // milk a kept ewe gives each season
export const HERD_MEAT = 4, FLOCK_MEAT = 2;   // meat a culled beast gives
export const HERD_CARE = 15;         // beasts one herder keeps
const NORTH_HERD = 3;         // beasts a head a village in the far north starts or settles with // years of growth a fully tended season brings (none in winter)
// Wood burned per head each season: cooking fires all year, and warmth in the cold months.
export const COOK = 0.03;
export const HEAT = [0.015, 0, 0.015, 0.11];
export const FUEL = HEAT.map(h => COOK + h);
export const COLD_DEATH = [0.006, 0.002, 0.006, 0.025]; // per season at no fuel at all, for the grown
export const HOUSE_ROOM = 4.5, LONGHOUSE_ROOM = 25;
export const HOUSE_WOOD = 12, HUT_WOOD = 8;
const BUILD_HANDS = 8;
// seasons a full crew takes to raise each building (Dustin 2026-12-04); winter goes at half pace
export const BUILD_SEASONS = { granary: 2, longhouse: 3, mill: 3, bakehouse: 2, tannery: 2, weaver: 2, smithy: 2, bloomery: 1 };
const WORK_FAR = 24, WORK_MAX = 40;
// The jobs board: one row for each kind of job, in the order hands are given out, each with a crew
// (per site) and a lock. Stewards are villagers set to run the board: while there are any, they send
// hands first where the village is shortest (or to the aim the player chose), for as many folk as they
// can look after; the rest of the hands go down the board in the player's order.
export const JOB_ROWS = ['fields', 'mill', 'bake', 'herd', 'flocks', 'fish', 'build', 'carry', 'smithy', 'weaver', 'tannery', 'coppice', 'wood', 'peatbank', 'burners', 'quarry', 'claypit', 'mine', 'bogpit', 'ironmine'];
export const JOB_NEED = { carry: 'trade', fields: 'food', mill: 'food', bake: 'food', herd: 'food', fish: 'food', build: 'build', quarry: 'build', claypit: 'build', wood: 'wood', peatbank: 'wood', coppice: 'wood', flocks: 'cloth', burners: 'tools',
  weaver: 'cloth', tannery: 'cloth', smithy: 'tools', mine: 'tools', bogpit: 'tools', ironmine: 'tools' };
export const AIMS = ['needs', 'food', 'wood', 'crafts'];
const AIM_LEAN = { needs: {}, food: { food: 1 }, wood: { wood: 1, build: 1 }, crafts: { cloth: 1, tools: 1 } };
export const MAX_CREW = 12;          // most hands one site takes; past its usual crew each brings in half
export const FOLK_PER_STEWARD = 40;
const AS_NEEDED = { fields: 1, herd: 1, mill: 1, bake: 1, carry: 1 }; // these take what the season's work asks, no crew to set
export function baseCrew(st, k) { return k === 'fish' ? st.dockHands || 0 : k === 'build' ? BUILD_HANDS : SHOP_CREW[k] || MINE_CREW[k] || (k === 'coppice' ? COPPICE_CREW : k === 'flocks' ? PASTURE_CREW : k === 'burners' ? BURN_CREW : CREW); }
export const maxCrew = (st, k) => Math.max(MAX_CREW, k === 'fish' ? st.dockHands || 0 : 0);
export const asNeeded = k => !!AS_NEEDED[k];
// How much the tools help fields, woods and quarries (worn tools slow them, copper and iron speed them).
export const toolFactor = st => 0.85 + 0.15 * (st.tooled ?? 1) + 0.25 * (st.copperShare || 0) + 0.40 * (st.ironShare || 0);
// Roughly what one work or building brings in over a year with its usual crew, from the rates above, for the
// Works tab. Weather, felling, the store resting and thinning deposits all shift the real figure.
const seasonSum = a => a.reduce((x, y) => x + y, 0);
// How well the fields' ground bears, on a region map (good deep soil +25%, thin -25%, wet -50%); 1 on the old map.
export function soilFactor(st, world) {
  if (!world || !world.soil || !st.fields.length) return 1;
  let t = 0; for (const f of st.fields) t += SOIL_YIELD[world.soil[f]];
  return t / st.fields.length;
}
export function yearYield(st, type) {
  const tx = toolFactor(st);
  const work = k => ({ crew: baseCrew(st, k), good: WORK_STORE[k], n: baseCrew(st, k) * WORK_RATE[k] * seasonSum(WORK_SEASON[k]) * (k === 'wood' || k === 'quarry' || k === 'claypit' ? tx : 1) });
  switch (type) {
    case 'field': return { crew: 0, good: 'grain', n: PLOT_TILES * (FIELD_YIELD * tx - SEED_PER_FIELD) };
    case 'coppice': return { crew: COPPICE_CREW, good: 'wood', n: COPPICE_TILES / COPPICE_ROT * COPPICE_WOOD };
    case 'pasture': {
      const flock = Math.round(PASTURE_TILES * PASTURE_BEASTS * 1.2), kept = Math.round(PASTURE_TILES * PASTURE_BEASTS * 0.8);
      return { crew: PASTURE_CREW, good: 'wool', n: flock * 0.5, milk: flock * FLOCK_MILK.reduce((a, b) => a + b, 0), cull: flock - kept };
    }
    case 'tannery': return { crew: SHOP_CREW.tannery, good: 'leather', n: SHOP_CREW.tannery * 2 * seasonSum(SHOP_SEASON.tannery), takes: 1 };
    case 'weaver': return { crew: SHOP_CREW.weaver, good: 'cloth', n: SHOP_CREW.weaver * 1.5 * seasonSum(SHOP_SEASON.weaver), takes: 2 };
    case 'smithy': return { crew: SHOP_CREW.smithy, good: 'tools', n: SHOP_CREW.smithy * 4 * seasonSum(SHOP_SEASON.smithy) };
    case 'mill': return { crew: MILL_CREW, good: 'grain', n: MILL_CREW * MILL_RATE * 4, feeds: MILL_CREW * MILL_RATE / 1 };
    case 'bakehouse': return { crew: BAKE_CREW, good: 'grain', n: BAKE_CREW * BAKE_RATE * 4, feeds: BAKE_CREW * BAKE_RATE / 1 };
    case 'longhouse': return { crew: 0, room: LONGHOUSE_ROOM };
    case 'granary': return { crew: 0, lost: 1 - GRANARY_KEEP ** 4, lostBare: 1 - KEEP.grain ** 4 };
    case 'bloomery': return { crew: 0 };
    default: return WORK_RATE[type] ? work(type) : null;
  }
}
export const stewardsNeeded = st => Math.ceil(folkOf(st) / FOLK_PER_STEWARD);
const eff = (h, base) => Math.min(h, base) + 0.5 * Math.max(0, h - base);
export function newBoard(st) {
  return { order: JOB_ROWS.slice(), limit: Object.fromEntries(JOB_ROWS.filter(k => !AS_NEEDED[k]).map(k => [k, baseCrew(st, k)])), lock: {}, stewards: 0, aim: 'needs' };
}
export function boardOf(st) {
  const b = st.jobs || (st.jobs = newBoard(st));
  // boards from before a row was added take it in its usual place
  for (const k of JOB_ROWS) if (!b.order.includes(k)) {
    const i = JOB_ROWS.indexOf(k), before = JOB_ROWS.slice(0, i).reverse().find(q => b.order.includes(q));
    b.order.splice(before ? b.order.indexOf(before) + 1 : 0, 0, k);
    if (!AS_NEEDED[k] && b.limit[k] == null) b.limit[k] = baseCrew(st, k);
  }
  return b;
}
export function moveJob(st, k, d) { const o = boardOf(st).order, i = o.indexOf(k), j = i + d; if (i < 0 || j < 0 || j >= o.length) return; o.splice(i, 1); o.splice(j, 0, k); }
export function setCrew(st, k, n) { if (AS_NEEDED[k]) return; boardOf(st).limit[k] = Math.max(0, Math.min(maxCrew(st, k), Math.round(n))); }
export function toggleLock(st, k) { const L = boardOf(st).lock; L[k] = !L[k]; }
export function setStewards(st, n) { boardOf(st).stewards = Math.max(0, Math.min(Math.round(n), st.bands[2] + st.bands[3] + st.bands[4], 60)); }
export function setAim(st, a) { if (AIMS.includes(a)) boardOf(st).aim = a; }

// How short the village is of each need, 0 (enough) to 1 (none):
// a year of food, a year of firewood (and wood for houses when crowded), two years of clothing, tools for every hand,
// and the stone, clay and wood for buildings ordered.
function needGaps(st, folk, toolNeed, fuelKeep) {
  const short = (have, want) => want > 0 ? Math.max(0, Math.min(1, 1 - have / want)) : 0;
  const need = needOf(st), S = st.store;
  const crowded = folk > roomOf(st) * 0.85;
  let build = 0;
  for (const k of ['stone', 'clay', 'wood']) { const w = keptFor(st, k); if (w > 0) build = Math.max(build, short(S[k], w)); }
  if (st.buildings.some(q => q.paid && !q.built || q.bloom && q.bloom.paid && !q.bloom.built)) build = Math.max(build, 0.6);
  if (S.stone < 30) build = Math.max(build, short(S.stone, 30) * 0.5);
  return {
    food: short(storeTotal(st), need * 4),
    wood: short(S.wood + (S.peat || 0), fuelKeep + (crowded ? HOUSE_WOOD * 3 : 0) + keptFor(st, 'wood')),
    cloth: short(S.clothing + S.cloth + S.leather, folk * CLOTH_WEAR * 8),
    tools: short(S.tools * 2 + S.coppertools * 3 + S.irontools * 4, toolNeed * 6),
    build, trade: 0,
  };
}

// The stewards' plan: the order they give hands out in and how many each site should have.
// Fields and herd first, then locked rows at the player's crews, then the rest by how short their need runs.
function stewardPlan(st, board, sites, gap) {
  const lean = AIM_LEAN[board.aim] || {};
  const g = k => gap[JOB_NEED[k]] + (lean[JOB_NEED[k]] ? 0.3 : 0);
  const score = k => AS_NEEDED[k] ? 99 : board.lock[k] ? 50 : (gap[JOB_NEED[k]] + 0.1) * (1 + (lean[JOB_NEED[k]] || 0));
  const rows = board.order.slice().sort((a, c) => score(c) - score(a));
  const plan = [];
  for (const k of rows) for (const x of sites) if (x.row === k) {
    if (AS_NEEDED[k] || board.lock[k]) { plan.push([x, x.want]); continue; }
    const base = baseCrew(st, k), v = g(k);
    plan.push([x, Math.min(x.cap, v >= 0.5 ? x.cap : v > 0.15 ? Math.ceil(base * 1.5) : v > 0 ? base : Math.ceil(base / 2))]);
  }
  // hands still in hand go to whatever is short, up to full crews
  for (const k of rows) if (!AS_NEEDED[k] && !board.lock[k] && g(k) > 0) for (const x of sites) if (x.row === k) plan.push([x, x.cap]);
  return plan;
}

export const BAND_NAMES = ['Babes', 'Children', 'Grown', 'Older', 'Elders'];

export const NEED = [0.5, 0.8, 1, 1, 0.8];
export const LABOUR = [0, 0.3, 1, 1, 0.3];
export const BAND_YEARS = [5, 10, 25, 20];
export const DEATH_YEAR = [0.07, 0.01, 0.01, 0.025, 0.11];
// Fields are plots of about a dozen tiles; these figures are per tile of ploughland.
export const SEED_PER_FIELD = 0.25;
export const FIELD_YIELD = 2;
export const SOIL_YIELD = [1, 1.25, 0.75, 0.5];   // fair, good deep, thin and stony, wet ground (homeland.js SOIL)
export const SOW_HANDS = 0.17, TEND_HANDS = 0.04, REAP_HANDS = 0.17;
export const PLOT_TILES = 12;
const BAND_BIRTHS = 0.6; // wanderers space their children further apart
const BAND_FOOD = [0.7, 1.0, 1.15, 0.5];
const BAND_K = 80;
export const FISH = [1.0, 1.5, 1.0, 0.35];
export const FORAGE = [0.35, 1.0, 1.2, 0.15];
export const KEEP = { grain: 0.97, fish: 0.25, meat: 0.35, milk: 0.1, wild: 0.3 };
export const GRANARY_KEEP = 0.995; // grain kept a season in a granary
const FIELD_RADIUS = 24; // tiles from the village centre
export const YARD = 6; // tiles round a hamlet's centre kept for huts
// How fast a well-kept folk grows. Tuned so a village well fed and housed doubles in ~20 years
// (about 3.5% a year); with starting plots alone it creeps up and levels off when the grain runs short.
// One-line retunes: birth 0.24 / plenty 1.4 doubles in ~10-11 years (then food, wood and clothing hold it back);
// birth 0.08 / plenty 1.0 doubles in ~35.
export const GROWTH = {
  birth: 0.105,   // births per woman 15-39 per season, when well fed (was 0.087)
  plenty: 1.35,   // births times this when stores hold a year's food, the houses have room, and folk are warm and clad
  fedPow: 3,      // births fall as fed^fedPow: a hungry folk barely grows
  chill: 0.8,     // births fall by up to this share after a year short of firewood
  rags: 0.25,     // births fall by up to this share when folk go in rags
  startPlots: 9,  // starting plots for a farm village (~105 tiles, enough to feed ~100)
};

// --- seeded chance kept in state ---
export function rand(s) {
  let a = s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function binom(s, n, p) {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  if (n < 40) { let k = 0; for (let i = 0; i < n; i++) if (rand(s) < p) k++; return k; }
  // normal approximation with Box-Muller
  const u = Math.max(1e-9, rand(s)), v = rand(s);
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.max(0, Math.min(n, Math.round(n * p + z * Math.sqrt(n * p * (1 - p)))));
}
export const perSeason = y => 1 - Math.pow(1 - y, 0.25);

export const folkOf = st => st.bands.reduce((a, b) => a + b, 0);
export const needOf = st => st.bands.reduce((a, n, i) => a + n * NEED[i], 0);
export const storeTotal = st => GOODS.reduce((a, g) => a + st.store[g], 0);
export const roomOf = st => st.houses * HOUSE_ROOM + (st.buildings || []).filter(b => b.type === 'longhouse' && b.built).length * LONGHOUSE_ROOM;
const tdist = (world, tile, x, y) => Math.hypot(tile % world.N + 0.5 - x / world.TILE, Math.floor(tile / world.N) + 0.5 - y / world.TILE);

// The lie of the nearest road at a point, as an angle; plots run their strips along it.
function roadAngle(world, x, y) {
  let best = Infinity, ang = 0;
  for (const r of world.roads) for (let i = 0; i < r.pts.length - 1; i++) {
    const [ax, ay] = r.pts[i], [bx, by] = r.pts[i + 1];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
    if (d < best) { best = d; ang = Math.atan2(dy, dx); }
  }
  return Math.round(((ang % Math.PI) + Math.PI) % Math.PI * 1000) / 1000;
}

// Lay a plot from a tile. First choice: a tidy box (4x3, 3x4, 5x3, 3x5 or 4x4) holding the tile,
// mostly open ground and lying along the nearest road. Failing that, flood out compactly.
const BOXES = [[4, 3], [3, 4], [5, 3], [3, 5], [4, 4]];
export function layPlot(world, tile, ok, size = PLOT_TILES) {
  const { N, TILE } = world;
  if (!ok(tile)) return null;
  const tx0 = tile % N, ty0 = Math.floor(tile / N), sx = tx0 + 0.5, sy = ty0 + 0.5;
  const ang = roadAngle(world, sx * TILE, sy * TILE), ca = Math.cos(ang), sa = Math.sin(ang);
  const alongX = Math.abs(ca) >= Math.abs(sa);
  let best = null, bs = -Infinity;
  for (const [w, h] of BOXES) for (let oy = 0; oy < h; oy++) for (let ox = 0; ox < w; ox++) {
    const x0 = tx0 - ox, y0 = ty0 - oy;
    if (x0 < 0 || y0 < 0 || x0 + w > N || y0 + h > N) continue;
    const free = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = (y0 + y) * N + x0 + x; if (ok(j)) free.push(j); }
    const frac = free.length / (w * h);
    if (frac < 0.8) continue;
    const align = w === h ? 0.5 : ((w > h) === alongX ? 1 : 0);
    const sc = frac + align * 0.12 + (w * h === size ? 0.05 : 0) - Math.abs((ox + 0.5) / w - 0.5) * 0.02 - Math.abs((oy + 0.5) / h - 0.5) * 0.02;
    if (sc > bs) { bs = sc; best = free; }
  }
  if (best) return { id: tile, ang, box: true, tiles: best.sort((a, b) => a - b) };

  const cost = j => { const dx = j % N + 0.5 - sx, dy = Math.floor(j / N) + 0.5 - sy; const u = dx * ca + dy * sa, v = -dx * sa + dy * ca; return (u / 2.2) ** 2 + (v / 1.4) ** 2 + j * 1e-7; };
  let tiles = [tile];
  const inPlot = new Set(tiles);
  const span = () => { const xs = tiles.map(t => t % N), ys = tiles.map(t => Math.floor(t / N)); return [Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1]; };
  while (tiles.length < size) {
    let pick = -1, bc = Infinity;
    for (const t of tiles) for (const k of [t - 1, t + 1, t - N, t + N]) {
      if (inPlot.has(k) || k < 0 || k >= N * N || (Math.abs(k - t) === 1 && Math.floor(k / N) !== Math.floor(t / N)) || !ok(k)) continue;
      const c = cost(k) - 0.9 * [k - 1, k + 1, k - N, k + N].filter(z => inPlot.has(z)).length;
      if (c < bc) { bc = c; pick = k; }
    }
    if (pick < 0 || bc > 7) break;
    tiles.push(pick); inPlot.add(pick);
    const [w, h] = span();
    if (Math.max(w, h) > 6 || Math.max(w, h) > 2.5 * Math.min(w, h) + 1) { tiles.pop(); inPlot.delete(pick); break; }
  }
  // trim one-tile arms
  const nb = t => [t - 1, t + 1, t - N, t + N].filter(z => inPlot.has(z)).length;
  tiles = tiles.filter(t => t === tile || nb(t) >= 2 || tiles.length <= 3);
  if (tiles.length < 3) return null;
  return { id: tile, ang, tiles: tiles.sort((a, b) => a - b) };
}

// Starting plots: a ring of ploughland on the village outskirts, clear of the houses.
export function startFields(world, count = GROWTH.startPlots) {
  const { N, TILE, farmable } = world;
  const vx = world.village.x / TILE, vy = world.village.y / TILE, minD = world.village.r / TILE * 0.9;
  const cand = [];
  for (let i = 0; i < N * N; i++) {
    if (!farmable[i]) continue;
    const d = Math.hypot(i % N + 0.5 - vx, Math.floor(i / N) + 0.5 - vy);
    if (d >= minD) cand.push([d, i]);
  }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const taken = new Set(), plots = [];
  const ok = j => farmable[j] && !taken.has(j) && Math.hypot(j % N + 0.5 - vx, Math.floor(j / N) + 0.5 - vy) >= minD - 1;
  for (const [, i] of cand) {
    if (plots.length >= count) break;
    if (taken.has(i)) continue;
    const p = layPlot(world, i, ok);
    if (!p || !p.box || p.tiles.length < 11) continue;
    // a lane of grass between plots
    if (p.tiles.some(t => [-1, 1, -N, N, -N - 1, -N + 1, N - 1, N + 1].some(o => taken.has(t + o)))) continue;
    p.tiles.forEach(t => taken.add(t));
    plots.push(p);
  }
  return plots;
}

export function canFarm(state, world, tile) { return !whyNotFarm(state, world, tile); }
// Why a field may not be laid on a tile, in a few words; null if it may.
export function whyNotFarm(state, world, tile) {
  const st = state.settlements[0], N = world.N;
  if (st.kind === 'band') return 'The band has no fields.';
  if (world.tiles[tile] === 1) return 'Not on water.';
  if (world.rock && world.rock[tile]) return 'Bare crag, no soil.';
  const d = Math.hypot(tile % N + 0.5 - st.x / world.TILE, Math.floor(tile / N) + 0.5 - st.y / world.TILE);
  // a hamlet or a new village keeps its yard clear for huts
  if (state.start !== 'farm' && d < YARD) return 'Too near the huts.';
  if (siteAt(st, world, tile)) return 'Something stands there.';
  if (coppiceAt(st, tile)) return 'A coppice grows there.';
  if (pastureAt(st, tile)) return 'A pasture lies there.';
  if (d > FIELD_RADIUS) return 'Too far from home.';
  // no ploughing over a trodden track, a lane or a cottage's path: once worn, a way stays
  if (trackTiles(world, st).has(tile)) return 'A track runs there.';
  if (footTiles(world, st).has(tile)) return 'A path runs there.';
  if (buildingTiles(world, st).has(tile)) return 'Something stands there.';
  const plough = (state.start === 'farm' ? world.ploughFarm : world.ploughBare) || world.farmable;
  if (!plough[tile] || !groundFree(state, world, tile, true)) return world.tiles[tile] === 2 ? 'Woods stand there.' : world.depositAt[tile] >= 0 ? 'Rock and clay, no soil.' : 'No room to plough there.';
  return null;
}

// The tiles the cottages' worn paths run over (kept in st.foot once trodden, so they never move).
const footCache = new WeakMap();
export function footTiles(world, st) {
  const f = st.foot || [];
  let c = footCache.get(st);
  if (!c || c.arr !== f || c.len !== f.length) {
    const { N, TILE } = world, set = new Set();
    for (const p of f) {
      const P = p.pts;
      for (let k = 0; k < P.length - 1; k++) {
        const [ax, ay] = P[k], [bx, by] = P[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
        for (let i = 0; i <= n; i++) { const tx = Math.floor((ax + (bx - ax) * i / n) / TILE), ty = Math.floor((ay + (by - ay) * i / n) / TILE); if (tx >= 0 && ty >= 0 && tx < N && ty < N) set.add(ty * N + tx); }
      }
    }
    c = { arr: f, len: f.length, set };
    footCache.set(st, c);
  }
  return c.set;
}
// The tiles the buildings cover as they stand, turned to their roads.
const bTileCache = new WeakMap();
function buildingTiles(world, st) {
  const bs = st.buildings || [], key = bs.map(b => b.tile + ':' + (b.rot || 0)).join(',');
  const c = bTileCache.get(st);
  if (c && c.key === key) return c.out;
  const out = new Set();
  for (const b of bs) for (const j of boxTiles(world, boxOf(world, b))) out.add(j);
  bTileCache.set(st, { key, out });
  return out;
}

// --- Coppice ---
export const coppiceAt = (st, tile) => (st.coppices || []).find(c => c.tiles.includes(tile)) || null;
export const coppiceTiles = st => (st.coppices || []).flatMap(c => c.tiles);
// Ground a field, a coppice, a building or a home cannot take: fields, coppice and pasture.
export const plantedTiles = st => new Set([...st.fields, ...coppiceTiles(st), ...pastureTiles(st)]);
export function canCoppice(state, world, tile) { return !whyNotCoppice(state, world, tile); }
export function whyNotCoppice(state, world, tile) {
  const st = state.settlements[0];
  if (!st || st.kind === 'band') return 'The band plants nothing.';
  if (st.fields.includes(tile)) return 'Fields lie there.';
  return whyNotFarm(state, world, tile);
}
// Where a coppice goes: the tapped ground, or the nearest open ground near it.
export function pickCoppice(state, world, tile) {
  const st = state.settlements[0], N = world.N, tx = tile % N, ty = Math.floor(tile / N);
  if (coppiceAt(st, tile)) return tile;
  let best = -1, bs = Infinity;
  for (let y = ty - 3; y <= ty + 3; y++) for (let x = tx - 3; x <= tx + 3; x++) {
    if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const dt = Math.hypot(x - tx, y - ty), j = y * N + x;
    if (dt > 3.5 || !canCoppice(state, world, j)) continue;
    const score = dt + siteHash(j, 17) * 0.2;
    if (score < bs) { bs = score; best = j; }
  }
  return best;
}
// Plant a coppice at a tile, or grub one up. Returns true if changed.
export function toggleCoppice(state, world, tile, only = null) {
  const st = state.settlements[0];
  if (!st || st.kind === 'band') return false;
  st.coppices = st.coppices || [];
  const c = coppiceAt(st, tile);
  if (c) { st.coppices.splice(st.coppices.indexOf(c), 1); return true; }
  const q = layPlot(world, tile, j => canCoppice(state, world, j) && (!only || only(j)), COPPICE_TILES);
  if (!q) return false;
  st.coppices.push({ id: q.id, ang: q.ang, tiles: q.tiles, ages: q.tiles.map(() => 0), cuts: q.tiles.map(() => 0),
    planted: 0, cut: 0, yearCut: 0, tended: 1, hands: 0 });
  if (st.homes && st.homes.length) { const T = world.TILE, gone = new Set(q.tiles); st.homes = st.homes.filter(h => ![[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 0]].some(([a, b]) => gone.has(Math.floor((h.y + b) / T) * world.N + Math.floor((h.x + a) / T)))); }
  return true;
}
// A coppice tile's look: 0 bare ground being planted, then its growth in years since planting or the last cut.
export const coppiceRipe = (c, i) => c.planted >= 1 && c.ages[i] >= (c.cuts[i] ? COPPICE_ROT : COPPICE_FIRST);

// --- Pasture ---
export const pastureAt = (st, tile) => (st.pastures || []).find(c => c.tiles.includes(tile)) || null;
export const pastureTiles = st => (st.pastures || []).flatMap(c => c.tiles);
export const pastureBears = (p, gx = 1) => Math.round(p.tiles.length * PASTURE_BEASTS * gx);
// The climate's hand on the grass this year: rain grows it, a dry year thins it (Dustin 2026-12-01). The band's game grazes it too.
export const grassX = (st, world) => climateX(world && world.climate).graze * (st.dry ? 0.7 : 1);
export const flocksOf = st => (st.pastures || []).reduce((a, p) => a + p.flock, 0);
export function canPasture(state, world, tile) { return !whyNotPasture(state, world, tile); }
export function whyNotPasture(state, world, tile) {
  const st = state.settlements[0];
  if (!st || st.kind === 'band') return 'The band keeps no pasture.';
  if (st.fields.includes(tile)) return 'Fields lie there.';
  return whyNotFarm(state, world, tile);
}
// Where a pasture goes: the tapped ground, or the nearest open ground near it.
export function pickPasture(state, world, tile) {
  const st = state.settlements[0], N = world.N, tx = tile % N, ty = Math.floor(tile / N);
  if (pastureAt(st, tile)) return tile;
  let best = -1, bs = Infinity;
  for (let y = ty - 3; y <= ty + 3; y++) for (let x = tx - 3; x <= tx + 3; x++) {
    if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const dt = Math.hypot(x - tx, y - ty), j = y * N + x;
    if (dt > 3.5 || !canPasture(state, world, j)) continue;
    const score = dt + siteHash(j, 23) * 0.2;
    if (score < bs) { bs = score; best = j; }
  }
  return best;
}
// Hedge a pasture at a tile, or give one up (its flock goes back to the common herd). Returns true if changed.
export function togglePasture(state, world, tile, only = null) {
  const st = state.settlements[0];
  if (!st || st.kind === 'band') return false;
  st.pastures = st.pastures || [];
  const c = pastureAt(st, tile);
  if (c) { st.pastures.splice(st.pastures.indexOf(c), 1); st.herd += c.flock; return true; }
  const q = layPlot(world, tile, j => canPasture(state, world, j) && (!only || only(j)), PASTURE_TILES);
  if (!q || q.tiles.length < PASTURE_MIN) return false;
  st.pastures.push({ id: q.id, ang: q.ang, tiles: q.tiles, hedged: 0, flock: 0, tended: 1, hands: 0 });
  if (st.homes && st.homes.length) { const T = world.TILE, gone = new Set(q.tiles); st.homes = st.homes.filter(h => ![[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 0]].some(([a, b]) => gone.has(Math.floor((h.y + b) / T) * world.N + Math.floor((h.x + a) / T)))); }
  return true;
}

// --- Works and buildings ---
// The work or building standing on (or, for a camp, right by) a tile.
function siteAt(st, world, tile) {
  const N = world.N, tx = tile % N, ty = Math.floor(tile / N);
  const dep = world.depositAt ? world.depositAt[tile] : -1;
  for (const w of st.works || []) {
    if (w.type === 'wood') { if (Math.max(Math.abs(w.tile % N - tx), Math.abs(Math.floor(w.tile / N) - ty)) <= 1) return w; }
    else if (dep >= 0 && w.dep === dep) return w;
  }
  for (const b of st.buildings || []) {
    if (b.grid) { if (footprint(world, b).includes(tile)) return b; continue; }
    const dy = ty - Math.floor(b.tile / N), dx = Math.abs(b.tile % N - tx);
    if (WORKSHOPS.includes(b.type) ? (dx <= 1 && (dy === 0 || dy === -1)) : (dy === 0 && dx <= (b.type === 'longhouse' ? 1 : 0))) return b;
  }
  return null;
}
export { siteAt };

// Forest tiles within reach of a camp, nearest first.
function campReach(world, tile) {
  const N = world.N, tx = tile % N, ty = Math.floor(tile / N), out = [];
  for (let y = ty - CAMP_REACH; y <= ty + CAMP_REACH; y++) for (let x = tx - CAMP_REACH; x <= tx + CAMP_REACH; x++) {
    if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const d = Math.hypot(x - tx, y - ty), j = y * N + x;
    if (d <= CAMP_REACH && world.tiles[j] === 2 && !(world.depositAt && world.depositAt[j] >= 0)) out.push([d, j]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(q => q[1]);
}
const standing = (st, j) => !(j in st.felled);
// trees standing in a camp's reach at a tile (the reeve's choice of camp, marks.js)
export const campTrees = (state, world, tile) => Math.min(40, campReach(world, tile).filter(j => standing(state.settlements[0], j)).length);
// The growth mark on a tile (marks.js): 'home', 'land', 'craft', 'clear' or null.
export const markAt = (st, tile) => (st.marks && st.marks[tile]) || null;
const markXY = (world, st, x, y) => st.marks ? markAt(st, Math.floor(y / world.TILE) * world.N + Math.floor(x / world.TILE)) : null;
export const isStanding = standing;

export function canWork(state, world, type, tile) { return !whyNotWork(state, world, type, tile); }
// Why a work or building may not be set on a tile, in a few words; null if it may.
// Open ground for a building or camp: what the map shows as empty grass. A farm village's empty house slots
// are free until a house is shown there; the game may say which are shown in world.shownHomes.
// Why groundFree said no on open grass: the plaza or a road, or a home.
const notFree = (state, world, j) => {
  const b = (state.start === 'farm' ? world.buildable : world.bare) || world.farmable;
  if (b[j]) return 'A house stands there.';
  const T = world.TILE, p = world.plaza;
  return p && Math.hypot((j % world.N + 0.5) * T - p.x, (Math.floor(j / world.N) + 0.5) * T - p.y) < p.r + 4 + T ? 'The green is kept open there.' : 'A road runs there.';
};
export function groundFree(state, world, j, homesOnly = false, cottagesGive = false) {
  if (j < 0 || j >= world.N * world.N) return false;
  const b = (state.start === 'farm' ? world.buildable : world.bare) || world.farmable;
  if (!homesOnly && !b[j]) return false;
  if (state.start !== 'farm' || state.settlements[0].kind !== 'village') return true;
  if (!homesOnly && !cottagesGive && homeNear(world, state, j)) return false; // a new cottage gives way to a field or a camp
  if (state.spare && homeOn(world, state, j)) return false; // unless the player said to leave the cottages be
  if (state.spare && world.shownHomes && world.homeSlots) { // nor up against a shown cottage of the first village
    const N = world.N, x = j % N, y = Math.floor(j / N);
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const ks = world.homeSlots.get((y + v) * N + x + u);
      if (ks && ks.some(k => world.shownHomes.has(k))) return false;
    }
  }
  // every house slot on this tile must stand empty
  const ks = world.homeSlots ? world.homeSlots.get(j) : world.homeCover && world.homeCover[j] >= 0 ? [world.homeCover[j]] : null;
  if (!ks) return true;
  // a building may stand on any slot no house is shown on; the plough keeps off the house plots by the roads
  // as far out as the village has grown (cottage gardens and yards), whether a cottage stands there or not
  if (!homesOnly && world.shownHomes) return !ks.some(k => world.shownHomes.has(k));
  const n = Math.min(world.houseCount || 0, Math.round(state.settlements[0].houses * 3));
  return !ks.some(k => k < (homesOnly ? n : Math.min(n, FARM_CORE)));
}

export function whyNotWork(state, world, type, tile) {
  const st = state.settlements[0], N = world.N;
  if (!st || st.kind === 'band') return 'The band builds nothing.';
  if (tile < 0 || tile >= N * N) return 'Off the land.';
  if (world.tiles[tile] === 1) return 'Not on water.';
  const d = tdist(world, tile, st.x, st.y);
  const fieldAt = j => st.fields.includes(j) || !!coppiceAt(st, j) || !!pastureAt(st, j);
  if (BUILD_TYPES.includes(type)) {
    if (d > FIELD_RADIUS) return 'Too far from home.';
    if (fieldAt(tile)) return 'Fields lie there.';
    if (siteAt(st, world, tile)) return 'Something stands there.';
    if (state.start !== 'farm' && d < YARD) return 'Too near the huts.';
    // only the granary stands alone; there may be several of every other building
    if (type === 'granary' && st.buildings.some(b => b.type === type)) return 'There is one already.';
    if (!groundFree(state, world, tile)) return world.tiles[tile] === 2 ? 'Woods stand there.' : world.depositAt[tile] >= 0 ? 'Bare rock there.' : notFree(state, world, tile);
    if (BUILD_TYPES.includes(type)) return roomOnGrid(state, world, type, tile);
    if (WORKSHOPS.includes(type)) { // a yard of three tiles by two, all open ground
      for (const j of [tile - 1, tile + 1, tile - N - 1, tile - N, tile - N + 1, tile]) {
        if (j < 0) return 'No room there.';
        if (fieldAt(j)) return 'Fields lie there.';
        if (j !== tile && siteAt(st, world, j)) return 'Something stands there.';
        if (!groundFree(state, world, j) || (world.depositAt && world.depositAt[j] >= 0)) return 'Not room enough there.';
      }
      if (type === 'tannery' && !nearWater(world, tile, TANNERY_WATER)) return 'A tannery needs water close by.';
    }
    if (type === 'longhouse') { // a long building needs the tiles either side clear too
      for (const j of [tile - 1, tile + 1]) {
        if (fieldAt(j)) return 'Fields lie there.';
        if (!groundFree(state, world, j) || siteAt(st, world, j)) return 'Not room enough there.';
      }
    }
    return roomFor(state, world, type, tile);
  }
  if (type === 'wood') {
    if (d > FIELD_RADIUS) return 'Too far from home.';
    if (state.start !== 'farm' && d < YARD) return 'Too near the huts.';
    if (fieldAt(tile)) return 'Fields lie there.';
    if (siteAt(st, world, tile)) return 'A camp stands near.';
    if (world.depositAt[tile] >= 0) return 'Bare rock, no woods.';
    if (!(world.tiles[tile] === 2 || groundFree(state, world, tile, false, true))) return notFree(state, world, tile);
    if (st.works.some(w => w.type === 'wood' && Math.hypot(w.tile % N - tile % N, Math.floor(w.tile / N) - Math.floor(tile / N)) < 4)) return 'A camp stands near.';
    return campReach(world, tile).filter(j => standing(st, j)).length >= 8 ? null : 'No woods near enough.';
  }
  if (type === 'bloomery') {
    if (!bloomeryAllowed(st)) return 'The smith must first master copper.';
    const sm = siteAt(st, world, tile);
    if (!sm || sm.type !== 'smithy') return 'Tap the smithy to build a bloomery by it.';
    if (!sm.built) return 'The smithy is not yet raised.';
    if (sm.bloom || st.buildings.some(b => b.bloom)) return 'There is one already.';
    return null;
  }
  const kind = WORK_DEPOSIT[type], dep = world.depositAt[tile];
  if (!kind) return 'Not here.';
  if (dep < 0 || world.deposits[dep].kind !== kind) return `No ${DEPOSIT_WORDS[kind] || kind} here.`;
  if (st.works.some(w => w.dep === dep)) return 'There is one already.';
  if (type === 'bogpit' && !hasBloomery(st)) return 'The smith needs a bloomery first.';
  if (type === 'ironmine' && !ironMineAllowed(st)) return 'The smith cannot yet work the hard ore.';
  return d <= WORK_MAX ? null : 'Too far from home.';
}

// Room for a building as it would stand, turned to its road: clear of every other building and work by a
// small gap, of fields, coppice and pasture, and of every road, track, lane and path.
const BUILD_GAP = 3;
function roomFor(state, world, type, tile) {
  const st = state.settlements[0], N = world.N, T = world.TILE;
  // first the ground any turn of it covers (cheap), then the building as it would be turned
  const core = buildingBox(world, type, tile, 0), r = Math.min(core.hx, core.hy) * 0.7;
  const planted0 = plantedTiles(st);
  for (const [x, y] of boxPoints({ ...core, hx: r, hy: r }, 0, 4)) {
    const j = Math.floor(y / T) * N + Math.floor(x / T);
    if (planted0.has(j)) return 'Fields lie there.';
    if (world.depositAt[j] >= 0) return 'Bare rock there.';
  }
  const box = buildingBox(world, type, tile, buildingTurn(state, world, type, tile));
  for (const b of st.buildings) if (boxesMeet(box, boxOf(world, b), BUILD_GAP)) return 'Something stands there.';
  for (const w of st.works) {
    if (w.type === 'wood') { if (boxesMeet(box, { x: (w.tile % N + 0.5) * T, y: (Math.floor(w.tile / N) + 0.5) * T, hx: 9, hy: 9, rot: 0 }, BUILD_GAP)) return 'Something stands there.'; }
  }
  const planted = plantedTiles(st);
  const tiles = new Set();
  for (const [x, y] of boxPoints(box, 1)) {
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (tx < 0 || ty < 0 || tx >= N || ty >= N) return 'Off the land.';
    tiles.add(ty * N + tx);
  }
  for (const j of tiles) {
    if (planted.has(j)) return 'Fields lie there.';
    if (world.tiles[j] === 1) return 'Not on water.';
    if (world.depositAt[j] >= 0) return 'Bare rock there.';
    if (siteAt(st, world, j) && j !== tile && !footprint(world, { type, tile }).includes(j)) return 'Something stands there.';
    if (!groundFree(state, world, j)) return world.tiles[j] === 2 ? 'Woods stand there.' : notFree(state, world, j);
  }
  for (const r of world.roads) if (lineNearBox(box, r.shown || r.pts, r.w || 4) < 1) return 'A road runs there.';
  for (const t of st.tracks || []) if (lineNearBox(box, t.pts, t.w || 3) < 1) return 'A track runs there.';
  for (const f of st.foot || []) if (lineNearBox(box, f.pts, 3.5) < 0.5) return 'A path runs there.';
  return null;
}

// Room on the grid: every tile of the block open ground, none under another building or work, field or way.
// Side by side is fine; the track out (laid by toggleWork) keeps a way to the door.
function roomOnGrid(state, world, type, tile) {
  const st = state.settlements[0], rot = placeTurn(state, world, type, tile);
  const tiles = gridTiles(world, type, tile, rot);
  if (tiles.includes(-1)) return 'Off the land.';
  const taken = new Set(), planted = plantedTiles(st);
  for (const b of st.buildings || []) { for (const j of footprint(world, b)) taken.add(j); if (!b.grid) for (const j of boxTiles(world, boxOf(world, b))) taken.add(j); }
  for (const w of st.works || []) for (const j of footprint(world, w)) taken.add(j);
  // a mill's sails turn over the row of tiles south of it: no other building stands there, nor a mill's sails over one
  const N0 = world.N, sailRow = ts => { const ys = ts.map(j => Math.floor(j / N0)), y = Math.max(...ys) + 1; return y >= N0 ? [] : ts.filter(j => Math.floor(j / N0) === y - 1).map(j => j + N0); };
  const sails = new Set((st.buildings || []).filter(b => b.grid && b.type === 'mill').flatMap(b => sailRow(footprint(world, b))));
  if (tiles.some(j => sails.has(j))) return 'The mill sails turn there.';
  if (type === 'mill' && sailRow(tiles).some(j => taken.has(j) && (st.buildings || []).some(b => footprint(world, b).includes(j)))) return 'No room for the sails.';
  for (const j of tiles) {
    if (taken.has(j)) return 'Something stands there.';
    if (planted.has(j)) return 'Fields lie there.';
    if (world.tiles[j] === 1) return 'Not on water.';
    if (world.depositAt[j] >= 0) return 'Bare rock there.';
    if (world.rock && world.rock[j]) return 'Crags there.';
    if (!groundFree(state, world, j)) return world.tiles[j] === 2 ? 'Woods stand there.' : notFree(state, world, j);
  }
  if (type === 'tannery' && !nearWater(world, tile, TANNERY_WATER)) return 'A tannery needs water close by.';
  const N = world.N, T = world.TILE, xs = tiles.map(j => j % N), ys = tiles.map(j => Math.floor(j / N));
  const x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y0 = Math.min(...ys), y1 = Math.max(...ys) + 1;
  const sq = { x: (x0 + x1) * T / 2, y: (y0 + y1) * T / 2, hx: (x1 - x0) * T / 2, hy: (y1 - y0) * T / 2, rot: 0 };
  for (const r of world.roads) if (lineNearBox(sq, r.shown || r.pts, r.w || 4) < 0.5) return 'A road runs there.';
  for (const t of st.tracks || []) if (lineNearBox(sq, t.pts, t.w || 3) < 0.5) return 'A track runs there.';
  for (const f of st.foot || []) if (lineNearBox(sq, f.pts, 3.5) < 0.5) return 'A path runs there.';
  return null;
}
// The turn a building takes: square to the way it fronts, then as many quarter turns as the player gave (R).
export function placeTurn(state, world, type, tile) {
  const q = Math.round(buildingTurn(state, world, type, tile) / (Math.PI / 2)) + (state.turnPick || 0);
  return (((q % 4) + 4) % 4) * Math.PI / 2;
}

// A tap that misses by a little: the nearest spot within a couple of tiles where the work will go.
export function nearestSpot(state, world, type, tile, reach = 2) {
  if (!whyNotWork(state, world, type, tile)) return tile;
  const N = world.N, tx = tile % N, ty = Math.floor(tile / N), cand = [];
  for (let y = ty - reach; y <= ty + reach; y++) for (let x = tx - reach; x <= tx + reach; x++) {
    if (x < 0 || y < 0 || x >= N || y >= N || (x === tx && y === ty)) continue;
    const d = Math.hypot(x - tx, y - ty);
    if (d <= reach + 0.5) cand.push([d, y * N + x]);
  }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [, j] of cand) if (!whyNotWork(state, world, type, j)) return j;
  return -1;
}

// The village picks where a building goes: near the tap, fronting a road or track, by its neighbours.
const SITE_REACH = 5;
// how far (tiles) the middle of each building likes to stand from the way it fronts
const SITE_FRONT = { granary: 1.1, mill: 1.2, bakehouse: 1.1, longhouse: 1.3, tannery: 1.7, weaver: 1.7, smithy: 1.7 };
const siteHash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// the middle of a building standing on a tile, in world units
function buildingMid(world, type, tile) {
  const T = world.TILE, x = (tile % world.N + 0.5) * T, y = (Math.floor(tile / world.N) + 0.5) * T;
  return WORKSHOPS.includes(type) ? [x, y - T / 2] : [x, y];
}
export function pickSite(state, world, type, tile) {
  if (type === 'bloomery') return whyNotWork(state, world, type, tile) ? -1 : tile;
  if (!BUILD_TYPES.includes(type)) return workSite(state, world, type, tile);
  // where the player tapped, if the ground there will take it; else the nearest ground that will
  if (!whyNotWork(state, world, type, tile)) return tile;
  const j = siteWithin(state, world, type, tile, SITE_REACH);
  return j >= 0 ? j : siteWithin(state, world, type, tile, SITE_REACH * 2);
}
// A camp by the edge of the woods, or a pit or mine on the nearest deposit of its kind, near the tap.
function workSite(state, world, type, tile) {
  const N = world.N, tx = tile % N, ty = Math.floor(tile / N), R = type === 'wood' ? 4 : 6;
  let best = -1, bs = Infinity;
  for (let y = ty - R; y <= ty + R; y++) for (let x = tx - R; x <= tx + R; x++) {
    if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const dt = Math.hypot(x - tx, y - ty), j = y * N + x;
    if (dt > R + 0.5 || whyNotWork(state, world, type, j)) continue;
    let score = dt;
    if (type === 'wood') { // open ground with woods close on one side
      let trees = 0;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const k = (y + v) * N + x + u; if (x + u >= 0 && y + v >= 0 && x + u < N && y + v < N && world.tiles[k] === 2) trees++; }
      score = dt * 0.6 - Math.min(12, trees) * 0.12 + (world.tiles[j] === 2 ? 0.8 : 0) + siteHash(j, 9) * 0.3;
    }
    if (score < bs) { bs = score; best = j; }
  }
  return best;
}
// Where a field goes: the tapped ground, or the nearest that will take a plough, best beside fields already ploughed.
export function pickField(state, world, tile) {
  const st = state.settlements[0], N = world.N, tx = tile % N, ty = Math.floor(tile / N);
  if (st.fields.includes(tile)) return tile;
  const have = new Set(st.fields);
  let best = -1, bs = Infinity;
  const R = state.spare ? 6 : 3; // keeping clear of the cottages, the folk look a little further afield
  for (let y = ty - R; y <= ty + R; y++) for (let x = tx - R; x <= tx + R; x++) {
    if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const dt = Math.hypot(x - tx, y - ty), j = y * N + x;
    if (dt > R + 0.5 || have.has(j) || !canFarm(state, world, j)) continue;
    const beside = [j - 1, j + 1, j - N, j + N].filter(k => have.has(k)).length;
    const score = dt * 0.7 - Math.min(2, beside) * 0.6 + siteHash(j, 11) * 0.2;
    if (score >= bs) continue;
    if (state.spare && !layPlot(world, j, k => !have.has(k) && canFarm(state, world, k))) continue; // room for a whole field
    bs = score; best = j;
  }
  return best;
}

function siteWithin(state, world, type, tile, SITE_REACH) {
  const st = state.settlements[0], N = world.N, T = world.TILE, tx = tile % N, ty = Math.floor(tile / N);
  const others = [...(st.buildings || []), ...(st.works || []).filter(w => w.type === 'wood')];
  let best = -1, bs = Infinity;
  for (let y = ty - SITE_REACH; y <= ty + SITE_REACH; y++) for (let x = tx - SITE_REACH; x <= tx + SITE_REACH; x++) {
    if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const dt = Math.hypot(x - tx, y - ty);
    if (dt > SITE_REACH + 0.5) continue;
    const j = y * N + x;
    if (whyNotWork(state, world, type, j)) continue;
    const [mx, my] = buildingMid(world, type, j);
    const way = wayNear(world, state, mx, my).d / T;
    const front = Math.min(4, Math.abs(way - (SITE_FRONT[type] || 1.5)));
    let near = 0;
    for (const o of others) if (Math.hypot(o.tile % N - x, Math.floor(o.tile / N) - y) < 5) near++;
    const score = dt + front * 0.15 - Math.min(3, near) * 0.05 + siteHash(j, 7) * 0.1;
    if (score < bs) { bs = score; best = j; }
  }
  return best;
}
// Which way a building turns: its long side along the way it fronts, as the cottages stand.
export function buildingTurn(state, world, type, tile) {
  const [mx, my] = buildingMid(world, type, tile);
  const w = wayNear(world, state, mx, my);
  if (!isFinite(w.d) || w.d > 4 * world.TILE) return 0;
  let a = ((w.ang % Math.PI) + Math.PI) % Math.PI; // 0..pi
  if (a > Math.PI / 2) a -= Math.PI;               // -pi/2..pi/2
  return Math.round(a * 50) / 50;
}

// --- A farming village grows: the village as first drawn, then new cottages along its roads, tracks and lanes,
// and a new lane branching off when the ways near home are full. Kept in st.homes and st.tracks, so homes never move.
export const FARM_CORE = 57;
const MAX_GROWN = 160; // beyond this the village thickens, it does not spread // the cottages the farming village starts with (the nearest to the plaza)
const HOME_KINDS = [0, 1, 1, 2, 2, 3, 4];  // which house sizes new cottages take, small ones oftener
const homeR = h => HOUSE_SIZES[h.v][0] * 0.42 + 3;
const coreCache = new WeakMap();
export function coreHomes(world) {
  if (coreCache.has(world)) return coreCache.get(world);
  const v = world.village;
  const out = world.objects.filter(o => o.type === 'house')
    .sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y)).slice(0, FARM_CORE);
  coreCache.set(world, out);
  return out;
}
const growing = (state, st) => state.start === 'farm' && st.kind === 'village';
function wayLines(world, state) {
  const st = state.settlements[0];
  return world.roads.map(r => ({ pts: r.shown || r.pts, w: r.w, main: r.kind === 'road' })).concat((st.tracks || []).map(t => ({ pts: t.pts, w: t.w || 3, lane: t.lane }))).map(L => {
    const xs = L.pts.map(p => p[0]), ys = L.pts.map(p => p[1]);
    return { ...L, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
}
function distLine(L, x, y) {
  // far outside its bounds: near enough to say how far, without walking it
  if (L.x0 != null) { const ox = Math.max(L.x0 - x, 0, x - L.x1), oy = Math.max(L.y0 - y, 0, y - L.y1); if (ox > 40 || oy > 40) return Math.hypot(ox, oy); }
  let best = Infinity;
  const p = L.pts;
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, ay] = p[i], [bx, by] = p[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return best;
}
const clearCache = new WeakMap();
const keepClear = world => {
  if (!clearCache.has(world)) clearCache.set(world, world.objects.filter(o => o.type === 'windmill' || o.type === 'dock')
    .map(o => ({ x: o.x, y: o.y, r: o.type === 'windmill' ? 24 : o.size / 2 + 10 })));
  return clearCache.get(world);
};
// ground a cottage or a lane may take: grass, not ploughed, no work or building, clear of mill, plaza and dock
function homeGround(world, st, taken, x, y) {
  const T = world.TILE, N = world.N, tx = Math.floor(x / T), ty = Math.floor(y / T);
  if (tx < 1 || ty < 1 || tx >= N - 1 || ty >= N - 1) return false;
  const j = ty * N + tx;
  if (world.tiles[j] !== 0 || world.depositAt[j] >= 0 || taken.has(j)) return false;
  if (st.marks && markAt(st, j) === 'clear') return false; // the player keeps this ground clear (growth marks)
  const pz = world.plaza;
  if (Math.hypot(x - pz.x, y - pz.y) < pz.r + 6) return false;
  for (const o of keepClear(world)) if (Math.hypot(x - o.x, y - o.y) < o.r) return false;
  return true;
}
function takenTiles(world, st) {
  const taken = plantedTiles(st);
  for (const w of [...(st.works || []), ...(st.buildings || [])]) for (const j of footprint(world, w)) taken.add(j);
  for (const j of buildingTiles(world, st)) taken.add(j);
  return taken;
}
// The homes standing now: the first village, less any a track has since run over, then the new ones.
export function standingHomes(world, state) {
  const st = state.settlements[0];
  if (!growing(state, st)) return [];
  const lines = (st.tracks || []).filter(t => !t.lane);
  const core = coreHomes(world).filter(o => !lines.some(t => distLine(t, o.x, o.y) < (t.w || 3) / 2 + o.size / 2));
  return core.map(o => ({ x: o.x, y: o.y, v: o.variant, size: o.size, core: true })).concat((st.homes || []).map(h => ({ ...h, size: HOUSE_SIZES[h.v][0] })));
}
// Every spot along the ways where a cottage could stand on open ground, nearest the middle first.
function homeSpots(world, state, st, taken, maxR) {
  const lines = wayLines(world, state), cx = st.x, cy = st.y, out = [];
  lines.forEach((L, li) => {
    if (L.main) return; // new cottages keep to the lanes and tracks, off the main roads
    const p = L.pts;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1], len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      let ang = Math.atan2(by - ay, bx - ax);
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang <= -Math.PI / 2) ang += Math.PI;
      for (let d = 4; d < len; d += 7) {
        const x0 = ax + (bx - ax) * d / len, y0 = ay + (by - ay) * d / len;
        if (Math.hypot(x0 - cx, y0 - cy) > maxR + 20) continue;
        for (const side of [1, -1]) {
          const salt = Math.round(x0) * 7919 + Math.round(y0) * 131 + (side > 0 ? 1 : 0);
          const v = HOME_KINDS[Math.floor(siteHash(salt, 3) * HOME_KINDS.length)];
          const [Lh, Dh] = HOUSE_SIZES[v];
          const off = L.w / 2 + Dh / 2 + 3 + siteHash(salt, 5) * 2;
          const x = Math.round(x0 + nx * off * side), y = Math.round(y0 + ny * off * side);
          const dc = Math.hypot(x - cx, y - cy);
          if (dc > maxR) continue;
          const ca = Math.cos(ang), sa = Math.sin(ang), hl = Lh / 2, hd = Dh / 2;
          if (![[0, 0], [hl, hd], [-hl, hd], [hl, -hd], [-hl, -hd]].every(([u, w]) => homeGround(world, st, taken, x + u * ca - w * sa, y + u * sa + w * ca))) continue;
          if (lines.some((M, mi) => mi !== li && distLine(M, x, y) < M.w / 2 + Dh / 2 + 2)) continue;
          if (distLine(L, x, y) < L.w / 2 + Dh / 2 + 1) continue;
          // nor over a path worn to another cottage
          if ((st.foot || []).some(f => lineNearBox({ x, y, hx: hl + 1.5, hy: hd + 3, rot: ang }, f.pts, 3.5) < 0.5)) continue;
          out.push({ x, y, dc, salt, rot: Math.round((ang + (siteHash(salt, 13) - 0.5) * 0.12) * 100) / 100, v, t: Math.floor(siteHash(salt, 17) * 3), size: Lh });
        }
      }
    }
  });
  return out;
}
// Homes marks (marks.js): a spot in one may stand further out and is taken first.
const HOME_MARK_REACH = 80, HOME_MARK_PULL = 40;
function pickHome(spots, homes, reachR, world, st, onlyMarked = false) {
  let best = null, bs = Infinity;
  for (const c of spots) {
    const marked = markXY(world, st, c.x, c.y) === 'home';
    if (c.dc > reachR + (marked ? HOME_MARK_REACH : 0) || (onlyMarked && !marked)) continue;
    const r = c.size * 0.42 + 3;
    let neighbours = 0, clash = false;
    for (const h of homes) {
      const d = Math.hypot(h.x - c.x, h.y - c.y);
      if (d < r + h.size * 0.42 + 3) { clash = true; break; }
      if (d < 30) neighbours++;
    }
    if (clash) continue;
    const score = c.dc - Math.min(3, neighbours) * 6 + siteHash(c.salt, 9) * 14 - (marked ? HOME_MARK_PULL : 0);
    if (score < bs) { bs = score; best = c; }
  }
  return best;
}
// A new lane: off a way near the edge of the village, straight out into open ground, a little bent.
function branchLane(world, state, st, taken, homes, reachR, mustInto = false) {
  const lines = wayLines(world, state), cx = st.x, cy = st.y, T = world.TILE;
  const n = (st.tracks || []).filter(t => t.lane).length;
  let best = null, bs = Infinity;
  lines.forEach((L, li) => {
    const p = L.pts;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1], len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const ux = (bx - ax) / len, uy = (by - ay) / len;
      for (let d = 6; d < len; d += 12) {
        const ox = ax + ux * d, oy = ay + uy * d, dc = Math.hypot(ox - cx, oy - cy);
        if (dc < world.village.r * 0.7 || dc > reachR) continue;
        for (const side of [1, -1]) {
          const salt = li * 4231 + i * 97 + Math.round(d) + side;
          let nx = -uy * side, ny = ux * side;
          if (nx * (ox - cx) + ny * (oy - cy) < -0.3 * dc) continue; // not back towards the middle
          // a spur straight out, or a back lane: a short way in, then running behind the road and along it
          const back = siteHash(salt, n + 31) < (L.main ? 0.6 : 0.25);
          let pts;
          if (back) {
            const link = 2.6 * T, run = (5 + siteHash(salt, n + 21) * 3) * T, dir = siteHash(salt, 37) < 0.5 ? 1 : -1, bend = (siteHash(salt, 23) - 0.5) * 0.3;
            const kx = ox + nx * link, ky = oy + ny * link;
            pts = [[ox, oy], [kx + ux * dir * 6, ky + uy * dir * 6], [kx + ux * dir * run * 0.5 + nx * run * bend * 0.5, ky + uy * dir * run * 0.5 + ny * run * bend * 0.5],
              [kx + ux * dir * run + nx * run * bend, ky + uy * dir * run + ny * run * bend]];
          } else {
            const length = (5 + siteHash(salt, n + 21) * 3) * T, bend = (siteHash(salt, 23) - 0.5) * 0.5;
            pts = [[ox, oy], [ox + nx * length * 0.5 + ux * length * bend * 0.5, oy + ny * length * 0.5 + uy * length * bend * 0.5],
              [ox + nx * length + ux * length * bend, oy + ny * length + uy * length * bend]];
          }
          pts = pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
          let ok = true, walked = 0;
          const total = pts.slice(1).reduce((a, q, k) => a + Math.hypot(q[0] - pts[k][0], q[1] - pts[k][1]), 0);
          for (let k = 0; k < pts.length - 1 && ok; k++) {
            const [x0, y0] = pts[k], [x1, y1] = pts[k + 1], sl = Math.hypot(x1 - x0, y1 - y0);
            for (let t = 0; t <= sl && ok; t += 4) {
              const x = x0 + (x1 - x0) * t / (sl || 1), y = y0 + (y1 - y0) * t / (sl || 1), f = (walked + t) / total;
              if (f < 0.08) continue;
              if (!homeGround(world, st, taken, x, y)) ok = false;
              else if (homes.some(h => Math.hypot(h.x - x, h.y - y) < h.size * 0.5 + 3)) ok = false;
              else if (f > 0.3 && lines.some((M, mi) => mi !== li && distLine(M, x, y) < 2.2 * T)) ok = false;
              else if (back && f > 0.3 && distLine(L, x, y) < 2.2 * T) ok = false;
            }
            walked += sl;
          }
          if (!ok) continue;
          // a lane into a Homes mark is laid first
          const into = st.marks ? pts.filter(([x, y]) => markXY(world, st, x, y) === 'home').length : 0;
          if (mustInto && !into) continue;
          const score = dc + siteHash(salt, 29) * 30 - (L.main ? 12 : 0) - into * 25;
          if (score < bs) { bs = score; best = pts; }
        }
      }
    }
  });
  if (!best) return false;
  st.tracks = st.tracks || [];
  st.tracks.push({ id: 'lane' + n, from: -1 - n, to: null, w: 4, pts: best, lane: true });
  return true;
}
// Raise the homes the folk have built beyond the first village, and lanes to hold them.
export function growHomes(state, world) {
  const st = state.settlements[0];
  if (!growing(state, st)) return;
  st.homes = st.homes || [];
  const need = Math.min(MAX_GROWN, Math.max(0, Math.round(st.houses * 3) - FARM_CORE));
  if (st.homes.length >= need) return;
  if (st.homesStuck != null && state.year - st.homesStuck < 4) return; // no room found lately: look again in a few years
  const taken = takenTiles(world, st);
  const homes = standingHomes(world, state);
  const reach = k => world.village.r + 50 + 13 * Math.sqrt(k);
  const far = st.marks && Object.values(st.marks).includes('home') ? HOME_MARK_REACH : 0;
  let spots = homeSpots(world, state, st, taken, reach(need) + far);
  let laneIn = false;
  for (let guard = 0; st.homes.length < need && guard < 60; guard++) {
    const reachR = reach(st.homes.length);
    // Homes marks first: a spot in one, else a lane into one, else anywhere as before
    let h = far ? pickHome(spots, homes, reachR, world, st, true) : null;
    if (!h && far && !st.markLaneStuck) {
      // one lane into the marks at a time: if it brings no room there, stop laying them until the marks are painted again
      if (!laneIn && branchLane(world, state, st, taken, homes, reachR + 60 + far, true)) { laneIn = true; spots = homeSpots(world, state, st, taken, reach(need) + far); continue; }
      st.markLaneStuck = 1;
    }
    if (!h) h = pickHome(spots, homes, reachR, world, st);
    if (h) {
      if (laneIn && markXY(world, st, h.x, h.y) === 'home') laneIn = false; // the lane gave room: another may follow
      const home = { x: h.x, y: h.y, rot: h.rot, v: h.v, t: h.t };
      st.homes.push(home); homes.push(h); spots = spots.filter(c => c !== h); continue;
    }
    if (!branchLane(world, state, st, taken, homes, reachR + 60 + far)) { st.homesStuck = state.year; break; }
    spots = homeSpots(world, state, st, taken, reach(need) + far);
  }
}
// A new track run over a grown home pulls it down (it is raised again elsewhere).
function clearHomesOff(st, t) {
  if (!t || !st.homes) return;
  st.homes = st.homes.filter(h => distLine(t, h.x, h.y) >= (t.w || 3) / 2 + HOUSE_SIZES[h.v][0] / 2);
}
// A grown home standing on any part of a tile (for keeping clear of the cottages the player would keep).
function homeOn(world, state, tile) {
  const st = state.settlements[0];
  if (!st.homes || !st.homes.length) return false;
  const T = world.TILE, x = (tile % world.N + 0.5) * T, y = (Math.floor(tile / world.N) + 0.5) * T, r = T / 2 + 7;
  return st.homes.some(h => Math.abs(h.x - x) < r && Math.abs(h.y - y) < r);
}
export function homeNear(world, state, tile) {
  const st = state.settlements[0];
  if (!growing(state, st) || !st.homes || !st.homes.length) return false;
  const T = world.TILE, x = (tile % world.N + 0.5) * T, y = (Math.floor(tile / world.N) + 0.5) * T;
  // the game may draw only the first homes (the revamp: one a family); the rest are open ground
  return st.homes.slice(0, world.homesKept ?? st.homes.length).some(h => Math.hypot(h.x - x, h.y - y) < HOUSE_SIZES[h.v][0] / 2 + 8);
}

const DEPOSIT_WORDS = { bogiron: 'bog iron', ironrock: 'iron rock', peat: 'peat' };
// The hearths burn peat first, then wood (a band on the move has no peat). Returns how much fuel was got.
function takeFuel(st, n) {
  const p = Math.min(n, st.store.peat || 0); if (p > 0) st.store.peat -= p;
  const w = Math.min(n - p, st.store.wood); st.store.wood -= w;
  return p + w;
}
// Wood to keep back for the hearths when n is wanted: peat in store stands in for some of it.
const woodKeep = (st, n) => Math.max(0, n - (st.store.peat || 0));
const made = st => st.made || { cu: 0, fe: 0 };
export const bloomeryAllowed = st => made(st).cu >= BLOOMERY_AFTER;
export const hasBloomery = st => (st.buildings || []).some(b => b.type === 'smithy' && b.bloom && b.bloom.built);
export const ironMineAllowed = st => made(st).fe >= IRONMINE_AFTER;

export function nearWater(world, tile, r) {
  const N = world.N, tx = tile % N, ty = Math.floor(tile / N);
  for (let y = ty - r; y <= ty + r; y++) for (let x = tx - r; x <= tx + r; x++) {
    if (x < 0 || y < 0 || x >= N || y >= N || Math.hypot(x - tx, y - ty) > r + 0.01) continue;
    if (world.tiles[y * N + x] === 1) return true;
  }
  return false;
}

function placeWork(state, world, type, tile) {
  const st = state.settlements[0];
  const w = { type, tile, crew: MINE_CREW[type] || CREW, taken: 0, hands: 0 };
  if (type === 'wood') { w.reach = campReach(world, tile); w.cut = 0; }
  else { w.dep = world.depositAt[tile]; w.amount = world.deposits[w.dep].amount; w.tile = tile; }
  w.far = tdist(world, tile, st.x, st.y) > WORK_FAR;
  st.works.push(w);
  const track = layTrack(world, state, w);
  if (!track) { st.works.pop(); state.why = 'No way to the road from there.'; return null; }
  if (st.homes && st.homes.length && w.type === 'wood') { const T = world.TILE, cx = (tile % world.N + 0.5) * T, cy = (Math.floor(tile / world.N) + 0.5) * T; st.homes = st.homes.filter(h => Math.hypot(h.x - cx, h.y - cy) > 14); }
  clearHomesOff(st, track);
  return w;
}

// Set a work or a building, or take one away. Returns true if changed.
export function toggleWork(state, world, type, tile) {
  const st = state.settlements[0];
  if (!st || st.kind === 'band') return false;
  const here = siteAt(st, world, tile);
  if (type === 'bloomery') {
    // ordered by tapping the smithy; tapped again before it is raised, the order is let go
    if (here && here.type === 'smithy' && here.bloom && !here.bloom.built) { delete here.bloom; return true; }
    if (!canWork(state, world, type, tile)) return false;
    here.bloom = { type: 'bloomery', built: false, progress: 0, paid: false };
    return true;
  }
  if (here) {
    if (st.works.includes(here)) st.works.splice(st.works.indexOf(here), 1);
    else if (!here.built) st.buildings.splice(st.buildings.indexOf(here), 1); // a raised building stays
    else return false;
    pruneTracks(st);
    return true;
  }
  if (!canWork(state, world, type, tile)) return false;
  if (BUILD_TYPES.includes(type)) {
    const b = { type, tile, built: false, progress: 0, paid: false, rot: placeTurn(state, world, type, tile), grid: 1 };
    st.buildings.push(b);
    const track = layTrack(world, state, b);
    if (!track) { st.buildings.pop(); state.why = 'No way to the road from there.'; return false; }
    clearHomesOff(st, track);
  } else if (!placeWork(state, world, type, tile)) return false;
  return true;
}

// The best spot for a first woodcutters' camp: open ground by a good stand of trees, near home.
export function bestCampTile(state, world) {
  const st = state.settlements[0], N = world.N;
  let best = -1, bs = -Infinity;
  for (let i = 0; i < N * N; i++) {
    const d = tdist(world, i, st.x, st.y);
    if (d > FIELD_RADIUS || d < (state.start === 'farm' ? 11 : YARD)) continue;
    if (!canWork(state, world, 'wood', i)) continue;
    const sc = Math.min(40, campReach(world, i).filter(j => standing(st, j)).length) - d * 0.4 + (world.tiles[i] === 0 ? 3 : 0);
    if (sc > bs) { bs = sc; best = i; }
  }
  return best;
}
export function placeStartCamp(state, world) {
  const best = bestCampTile(state, world);
  if (best >= 0) placeWork(state, world, 'wood', best);
  return best;
}

// Forest standing within r tiles of the settlement (felled ground does not count).
function standingWoods(st, world) {
  let lost = 0;
  for (const k in st.felled) if (tdist(world, +k, st.x, st.y) <= 20) lost++;
  return Math.max(0, st.woods0 - lost);
}
// How much is left in a worked deposit, in words.
export function leftWords(w) {
  if (!w || w.type === 'wood') return '';
  const left = 1 - w.taken / w.amount;
  return left <= 0.001 ? 'Spent' : left < 0.35 ? 'Wearing thin' : 'Much left';
}

function around(world, x, y, r) {
  const { N, TILE } = world, vx = x / TILE, vy = y / TILE;
  let woods = 0, pasture = 0, water = 0, land = 0;
  for (let ty = Math.max(0, Math.floor(vy - r)); ty <= Math.min(N - 1, Math.ceil(vy + r)); ty++)
    for (let tx = Math.max(0, Math.floor(vx - r)); tx <= Math.min(N - 1, Math.ceil(vx + r)); tx++) {
      if (Math.hypot(tx + 0.5 - vx, ty + 0.5 - vy) > r) continue;
      const t = world.tiles[ty * N + tx];
      if (t === 2) woods++; else if (t === 0) pasture++; else water++;
      if (t !== 1) land++;
    }
  return { woods, pasture, water, land };
}

// Where a fishing hamlet stands: on land just behind the dock.
export function hamletSpot(world) {
  const { TILE, N } = world;
  if (!world.dock) return [world.village.x, world.village.y];
  const d = world.dock.dir || 1; // step inland, away from the water
  let x = world.dock.x - 3 * TILE * d, y = world.dock.y - 2.5 * TILE;
  for (let k = 0; k < 20 && world.tiles[Math.floor(y / TILE) * N + Math.floor(x / TILE)] === 1; k++) x -= TILE * d;
  return [x, y];
}

// The band's hunting grounds: a ring of camp sites on land around the start.
export const TERRITORY_R = 18; // tiles
function bandSites(world) {
  const { N, TILE } = world, cx = world.village.x / TILE, cy = world.village.y / TILE;
  const sites = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    let tx = Math.round(cx - 13.5 + i * 9), ty = Math.round(cy - 13.5 + j * 9);
    // walk inland until on dry ground
    for (let k = 0; k < 12 && (tx < 1 || ty < 1 || tx >= N - 1 || ty >= N - 1 || world.tiles[ty * N + tx] === 1); k++) {
      tx += Math.sign(cx - tx); ty += Math.sign(cy - ty);
    }
    if (world.tiles[ty * N + tx] === 1 || Math.hypot(tx - cx, ty - cy) > TERRITORY_R) continue;
    if (sites.some(q => Math.hypot(q.tx - tx, q.ty - ty) < 5)) continue;
    const a = around(world, (tx + 0.5) * TILE, (ty + 0.5) * TILE, 5);
    const val = Math.min(1, (a.woods * 1.0 + a.pasture * 0.45) / Math.max(1, a.land) + (a.water > 3 ? 0.15 : 0));
    sites.push({ tx, ty, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE, val: Math.round(val * 1000) / 1000, rich: 1, coast: a.water > 3, stays: 0 });
  }
  return sites;
}

function placeAt(st, world, x, y) {
  const a = around(world, x, y, 20);
  st.x = x; st.y = y; st.woods = a.woods; st.woods0 = a.woods; st.pasture = a.pasture;
}

export function newSim(seed, world, start = 'farm', opt = {}) {   // opt.revamp: the families revamp's start (the windmill alone stands)
  const base = {
    x: 0, y: 0, woods: 0, pasture: 0, fields: [], plots: [], sown: 0, weather: 1,
    last: { births: 0, deaths: { age: 0, childbirth: 0, sickness: 0, hunger: 0, cold: 0 }, harvest: 0, fed: 1 },
    year: blankYear(), lastYear: null, history: [],
    works: [], buildings: [], tracks: [], felled: {}, pots: 0, told: {}, clad: 1, worn: [1, 1, 1, 1], tooled: 1, copperShare: 0, ironShare: 0, made: { cu: 0, fe: 0 },
  };
  const mats = (wood, hides, wool, clothing, tools) => ({ wood, stone: 0, clay: 0, copper: 0, hides, wool,
    leather: 0, cloth: 0, clothing, tools, coppertools: 0, charcoal: 0, copperbar: 0, ironore: 0, ironbar: 0, irontools: 0, peat: 0 });
  let st;
  if (start === 'fish') {
    st = { ...base, kind: 'hamlet', name: 'The hamlet', bands: [6, 10, 18, 10, 6],
      store: { grain: 24, fish: 20, meat: 0, milk: 0, wild: 0, ...mats(25, 2, 4, 50, 12) }, herd: 8, dockHands: world.dock ? 20 : 0, fishRate: 2.6, houses: 14, pots: 6 };
    placeAt(st, world, ...hamletSpot(world));
  } else if (start === 'band') {
    const sites = bandSites(world);
    st = { ...base, kind: 'band', name: 'The band', bands: [4, 7, 13, 8, 3],
      store: { grain: 0, fish: 0, meat: 10, milk: 0, wild: 10, ...mats(10, 8, 0, 35, 0) }, herd: 0, dockHands: 0, houses: 10, sites, site: 0, visited: [] };
    let best = 0; sites.forEach((q, i) => { if (q.val > sites[best].val) best = i; });
    st.site = best; st.visited = [best];
    placeAt(st, world, sites[best].x, sites[best].y);
  } else {
    st = { ...base, kind: 'village', name: 'The village', bands: [9, 14, 25, 14, 8],
      store: { grain: 180, fish: 0, meat: 0, milk: 0, wild: 0, ...mats(40, 6, 10, 70, 20) }, herd: 30, dockHands: world.dock ? 12 : 0,
      houses: 19, pots: 10, windmill: 1, oldOven: opt.revamp ? 0 : 1 };
    st.plots = startFields(world); st.fields = st.plots.flatMap(p => p.tiles);
    placeAt(st, world, world.village.x, world.village.y);
  }
  // a village in the far north lives by its beasts: about three for every one of its folk (Dustin 2026-12-01)
  if (st.kind !== 'band' && world && world.climate && world.climate.cold > 0.5) st.herd = Math.max(st.herd, Math.round(folkOf(st) * NORTH_HERD));
  const state = { v: 1, seed, start, rng: (seed * 2654435761 + 777) >>> 0, year: 1, season: 0, ration: 2, settlements: [st], chronicle: [] };
  if (st.kind !== 'band') placeStartCamp(state, world);
  ensureNeighbours(state, world);
  state.voices = newVoices(state, true);   // the folk's voices, and a reeve who runs the jobs board (voices.js)
  return state;
}

// Old saves from before there were three starts.
export function upgrade(state, world) {
  state.start = state.start || 'farm';
  for (const st of state.settlements) {
    st.kind = st.kind || 'village';
    if (st.dockHands == null) st.dockHands = st.dock ? 12 : 0;
    if (!st.plots) st.plots = (st.fields || []).map(t => ({ id: t, ang: 0, tiles: [t] })); // older saves: a plot for each tile
    // saves from before the works: materials, houses as room, a first camp
    const fresh = !st.works;
    for (const k of MATERIALS) if (st.store[k] == null) st.store[k] = k === 'wood' ? 30 : k === 'hides' ? 4 : k === 'wool' ? 6
      : k === 'clothing' ? folkOf(st) : k === 'tools' ? Math.round((st.bands[2] + st.bands[3]) * 0.5) : 0;
    if (st.store.peat == null) st.store.peat = 0; // saves from before peat
    // saves from before clothing and tools
    if (st.clad == null) { st.clad = 1; st.worn = [1, 1, 1, 1]; st.tooled = 1; st.copperShare = 0; }
    // saves from before iron
    if (st.ironShare == null) st.ironShare = 0;
    if (!st.made) st.made = { cu: 0, fe: 0 };
    if (fresh) st.houses = Math.ceil(folkOf(st) * 1.2 / HOUSE_ROOM);
    st.works = st.works || []; st.buildings = st.buildings || []; st.felled = st.felled || {}; st.told = st.told || {};
    if (st.pots == null) st.pots = 6;
    // saves from before bread: the farm village's windmill and old oven
    if (st.windmill == null) { st.windmill = state.start === 'farm' && st.kind === 'village' && !st.settled ? 1 : 0; st.oldOven = st.windmill; }
    if (st.woods0 == null) st.woods0 = st.woods;
    for (const d of [st.last.deaths, st.year && st.year.deaths, st.lastYear && st.lastYear.deaths]) if (d && d.cold == null) d.cold = 0;
    if (fresh && world && st.kind !== 'band') placeStartCamp(state, world);
    // saves from before the tracks: tread one to each work and building
    if (!st.tracks) st.tracks = [];
    if (world && st.kind !== 'band' && state.settlements[0] === st) {
      if (state.start === 'farm' && st.kind === 'village') dropHiddenJoins(world, st);
      for (const w of st.works) if (!st.tracks.some(t => t.from === w.tile)) layTrack(world, state, w);
      for (const b of st.buildings) if (!st.tracks.some(t => t.from === b.tile)) layTrack(world, state, b);
    }
  }
  // saves from before trade: the neighbour and the trade (state.v 2)
  ensureNeighbours(state, world);
  // saves from before the voices: moods begin easy, and no reeve until one is named
  ensureVoices(state);
  return state;
}

// A band may settle once it has lingered at a good site.
export function canSettle(st) {
  if (st.kind !== 'band') return false;
  const q = st.sites[st.site], vals = st.sites.map(z => z.val).sort((a, b) => a - b);
  return q.stays >= 4 && q.val >= vals[Math.floor(vals.length / 2)];
}

export function settle(state, world) {
  const st = state.settlements[0];
  if (st.kind !== 'band') return false;
  const q = st.sites[st.site];
  st.kind = 'village'; st.name = 'The new village';
  st.dockHands = q.coast ? 6 : 0;
  st.houses = Math.ceil(folkOf(st) / HOUSE_ROOM) + 1;
  // a band settling in cold country brings the beasts it followed: about three for every one of its folk (Dustin 2026-12-01);
  // past what the grass bears, the first autumn's cull puts them by as meat
  st.herd = world && world.climate && world.climate.cold > 0.5 ? Math.max(8, Math.round(folkOf(st) * NORTH_HERD)) : 8;
  st.store.grain += 40; st.store.wood = 20;
  st.fields = []; st.plots = [];
  st.settled = { year: state.year, season: state.season };
  placeAt(st, world, q.x, q.y);
  st.felled = {}; st.works = []; st.buildings = []; st.tracks = [];
  placeStartCamp(state, world);
  say(state, `${SEASONS[state.season]}, year ${state.year}. The band put up walls of wattle and swore to stay. Seed of the wild grass was gathered for sowing.`);
  return true;
}

// What the buildings already ordered but not yet paid for still want of a material.
function keptFor(st, k) {
  return st.buildings.reduce((a, q) => a + (!q.built && !q.paid ? BUILD_COST[q.type][k] || 0 : 0) + (q.bloom && !q.bloom.paid ? BUILD_COST.bloomery[k] || 0 : 0), 0);
}

function blankYear() { return { births: 0, deaths: { age: 0, childbirth: 0, sickness: 0, hunger: 0, cold: 0 }, harvest: 0, fed: 0 }; }

function say(state, text) {
  state.chronicle.push({ year: state.year, season: state.season, text });
  if (said) said.push(text);
  if (state.chronicle.length > 60) state.chronicle.splice(0, state.chronicle.length - 60);
}

const SHOP_WORDS = { weaver: 'weaving shed' };
let said = null;
export function step(state, world) {
  said = [];
  reeveBoard(state);   // the reeve sets the stewards and their aim (voices.js)
  for (const st of state.settlements) stepSettlement(state, st, world);
  growHomes(state, world);
  reeveLays(state, world, say);   // the reeve lays works in the player's growth marks (marks.js)
  stepNeighbours(state, world, text => say(state, text));
  stepVoices(state, world, say);   // moods, promises, petitions and happenings
  state.season = (state.season + 1) % 4;
  if (state.season === 0) state.year++;
  const out = said; said = null;
  return out;
}

// firewood the ovens leave for the hearths: this season's and the next's
const ovenKeep = (st, folk, season) => woodKeep(st, folk * (FUEL[season] + FUEL[(season + 1) % 4]));

// Bread for the ledger: what the mills and ovens could do, what they did, and what held bread back each season.
// The grain boiled whole (pot) is laid at the door of whichever came up shortest: mills or ovens (working full), hands
// (too few given), wood for the ovens, or grain (the crews set small at the season's start, before the harvest was in).
function noteBread(st, { folk, need, bread, pot, millSite, bakeSite, millRate, woodCan, breadSet }) {
  if (!millSite || !bakeSite) return;
  const y = st.year, built = t => st.buildings.filter(b => b.type === t && b.built).length;
  const mills = (st.windmill || 0) + built('mill'), ovens = (st.oldOven || 0) + built('bakehouse');
  const millCap = mills ? mills * MILL_CREW * MILL_RATE : QUERNS * MILL_RATE / 2, bakeCap = (ovens ? ovens * BAKE_CREW : 1) * BAKE_RATE;
  const ground = millSite.h * millRate, baked = bakeSite.h * BAKE_RATE;
  y.millCap = (y.millCap || 0) + millCap; y.bakeCap = (y.bakeCap || 0) + bakeCap;
  y.ground = (y.ground || 0) + ground; y.baked = (y.baked || 0) + baked;
  if (need) { y.breadFolk = (y.breadFolk || 0) + folk * bread / need / 4; y.potFolk = (y.potFolk || 0) + folk * pot * POTTAGE / need / 4; }
  if (pot > 0.5) {
    // a crew short of its place: too few hands, or set small at the season's start for want of wood or grain then
    const crewWhy = (site, full, cls) => site.h >= full - 0.01 ? cls : site.h < site.want - 0.01 ? 'hands' : breadSet === 'need' ? 'hands' : breadSet;
    const least = Math.min(ground, baked, woodCan);
    const why = woodCan === least ? 'wood' : ground === least ? crewWhy(millSite, millCap / millRate, 'mills') : crewWhy(bakeSite, bakeCap / BAKE_RATE, 'ovens');
    y.breadWhy = y.breadWhy || {}; y.breadWhy[why] = (y.breadWhy[why] || 0) + pot;
  }
}

function stepSettlement(state, st, world) {
  let carryRef = null; // the carriers' site, set where the hands are given out, used when the goods go
  let millSite = null, bakeSite = null, millRate = 0, breadSet = 'need'; // set where the hands are given out, used when the folk eat
  const s = state, season = s.season, when = `${SEASONS[season]}, year ${s.year}`;
  const b = st.bands;
  const folk = folkOf(st);

  // Weather, once a year in spring.
  // The climate tilts it (Dustin 2026-12-01): more wet springs in the wet west, dry years in the dry east; the old map as before.
  const cx = climateX(world && world.climate);
  if (season === 0) {
    const r = rand(s);
    if (r < cx.wetSpring) { st.weather = 0.45 + rand(s) * 0.15; say(s, `${when}. A cold, wet spring. The fields will be thin this year.`); }
    else if (r > 0.92) { st.weather = 1.25 + rand(s) * 0.1; say(s, `${when}. A mild, kind spring. The fields promise well.`); }
    else st.weather = 0.85 + rand(s) * 0.3;
    st.dry = cx.drySummer > 0 && r >= cx.wetSpring && rand(s) < cx.drySummer;
    if (st.dry) { st.weather *= 0.67; say(s, `${when}. A dry spring, and no rain in sight. The streams run low; the fields and the grass will thirst.`); }
    // felled woods grow back: stumps, then saplings, then trees after forty years
    for (const k in st.felled) if (s.year - st.felled[k] >= 40) delete st.felled[k];
    if (world && st.kind !== 'band') st.woods = standingWoods(st, world);
    if (st.kind !== 'band') pruneTracks(st);
  }
  // Gales in autumn and winter keep the boats ashore; autumn rains in the wet west run the rivers high.
  st.storm = season >= 2 && cx.storm > 0 && rand(s) < cx.storm;
  if (st.storm && (st.dockHands || 0) > 0) say(s, `${when}. Gales off the sea. The boats lost days ashore.`);
  st.wetAutumn = season === 2 && cx.wetAutumn > 0 && rand(s) < cx.wetAutumn;

  // Hands to work.
  let hands = b.reduce((a, n, i) => a + n * LABOUR[i], 0);
  if (st.away) hands = Math.max(0, hands - st.away);   // scouts away this season (knowledge.js)
  if (st.busy) { hands = Math.max(0, hands - st.busy); st.busy = 0; }   // hands sent off by an answer to a happening (wolves)
  const take = want => { const h = Math.min(hands, Math.max(0, want)); hands -= h; return h; };

  if (st.kind === 'band') {
    const got = bandSeason(s, st, hands, when, grassX(st, world));
    st.store.hides += got * 0.065;
    // a band gathers its own firewood as it goes
    st.store.wood = Math.min(10, st.store.wood + folk * (COOK + HEAT[season] * cx.heat) * 1.1);
    // hides sewn into clothing at the fire, as wanted
    const sew = Math.min(st.store.hides, Math.max(0, folk * CLOTH_WEAR * 4 - st.store.clothing));
    st.store.hides -= sew; st.store.clothing += sew;
  } else {

  // Tools wear with use: iron first, then copper, then plain. Worn or missing tools make every field and work slower.
  const toolNeed = (b[2] + b[3]) * TOOL_WEAR;
  // an iron tool lasts four times as long as the plain tool of wood and stone once did, a copper one three times,
  // a plain one twice (a haft and a stone head, well kept)
  const feUse = Math.min(st.store.irontools * 4, toolNeed);
  const cuUse = Math.min(st.store.coppertools * 3, toolNeed - feUse), plainUse = Math.min(st.store.tools * 2, toolNeed - feUse - cuUse);
  st.store.irontools -= feUse / 4; st.store.coppertools -= cuUse / 3; st.store.tools -= plainUse / 2;
  st.ironShare = toolNeed > 0 ? feUse / toolNeed : 0;
  st.copperShare = toolNeed > 0 ? cuUse / toolNeed : 0;
  st.tooled = toolNeed > 0 ? (feUse + cuUse + plainUse) / toolNeed : 1;
  const toolX = toolFactor(st) * workX(s);   // the folk's heart sways all work a little (voices.js)

  // Stewards are taken from the work first: elders, then older folk, then grown.
  const board = boardOf(st);
  const stewards = Math.min(board.stewards || 0, b[2] + b[3] + b[4]);
  const stewardLab = Math.min(stewards, b[4]) * LABOUR[4] + Math.max(0, stewards - b[4]);
  hands = Math.max(0, hands - stewardLab);
  const managed = stewards > 0 ? Math.min(1, stewards * FOLK_PER_STEWARD / Math.max(1, folk)) : 0;
  const lim = k => board.limit[k] ?? baseCrew(st, k);

  // What each job could take this season. A site: its row, the hands the board's crew gives it (want),
  // and the most it could use (cap, for the stewards).
  const sites = [];
  const site = (row, ref, want, cap = want) => { const x = { row, ref, want: Math.max(0, want), cap: Math.max(0, cap), h: 0 }; sites.push(x); return x; };

  // Fields: sowing, tending and reaping.
  const bySeed = Math.floor(st.store.grain / SEED_PER_FIELD);
  const fieldWant = season === 0 ? Math.min(st.fields.length, bySeed) * SOW_HANDS : season === 1 ? st.sown * TEND_HANDS : season === 2 ? st.sown * REAP_HANDS : 0;
  const fieldSite = site('fields', null, fieldWant);
  // Millers and bakers: as many as the grain to be eaten this season wants, as far as the mills and bakehouses hold them.
  const mills = (st.windmill || 0) + st.buildings.filter(b => b.type === 'mill' && b.built).length;
  const ovens = (st.oldOven || 0) + st.buildings.filter(b => b.type === 'bakehouse' && b.built).length;
  // (no more than the ovens have wood for: the hearths come before the ovens)
  const ovenWood = () => Math.max(0, st.store.wood - ovenKeep(st, folk, season)) / OVEN_WOOD;
  // in the harvest season, where a mill stands, the crews count the grain being reaped (most of what the sown fields promise);
  // the hand querns don't: their few hands are wanted elsewhere at harvest
  const grainNow = st.store.grain + (season === 2 && mills ? st.sown * FIELD_YIELD * soilFactor(st, world) * cx.grain * st.weather * 0.8 : 0), woodNow = ovenWood(), hungerNow = needOf(st) * RATION_SHARE[s.ration] - ['milk', 'fish', 'meat', 'wild'].reduce((a, g) => a + st.store[g], 0);
  const breadWant = Math.max(0, Math.min(grainNow, woodNow, hungerNow));
  breadSet = woodNow <= grainNow && woodNow < hungerNow ? 'wood' : grainNow < hungerNow ? 'grain' : 'need'; // what the crews were sized by
  // with no mill, two grind by hand querns at half the pace; with no bakehouse, one bakes at a hearth oven
  millRate = mills ? MILL_RATE * cx.mill : MILL_RATE / 2;   // the wind turns the sails faster in the windy west
  millSite = site('mill', null, Math.min(mills ? mills * MILL_CREW : QUERNS, Math.ceil(breadWant / millRate * 2) / 2));
  bakeSite = site('bake', null, Math.min(ovens ? ovens * BAKE_CREW : 1, Math.ceil(breadWant / BAKE_RATE * 2) / 2));
  // Herd: grows in spring toward what the pasture bears.
  const gx = grassX(st, world);
  const cap = Math.max(4, (st.pasture - st.fields.length - coppiceTiles(st).length - pastureTiles(st).length) * COMMON_BEASTS * (1 + northOf(world && world.climate)) * gx);
  if (season === 0) st.herd = Math.min(cap * 1.15, st.herd + binom(s, Math.round(st.herd), HERD_GROW));
  const herdSite = site('herd', null, st.herd / HERD_CARE);
  // Pastures: hedging first (not in winter), then the flock is stocked from the herd and lambs in spring.
  const flockSites = [];
  for (const p of st.pastures || []) {
    const n = p.tiles.length, bears = pastureBears(p, gx);
    if (p.hedged >= 1 && season === 0) {
      const take = Math.min(PASTURE_STOCK, Math.max(0, bears - p.flock), Math.max(0, Math.floor(st.herd - 4)));
      st.herd -= take; p.flock += take;
      p.flock = Math.min(Math.round(bears * 1.2), p.flock + binom(s, Math.round(p.flock), FLOCK_GROW));
    }
    const hedge = p.hedged < 1 && season < 3 ? (1 - p.hedged) * n * PASTURE_HEDGE : 0;
    const keep = p.hedged >= 1 ? Math.max(0.5, p.flock / FLOCK_CARE) : 0;
    p.need = { hedge, keep };
    const useful = Math.ceil((hedge + keep) * 2) / 2;
    flockSites.push(site('flocks', p, Math.min(lim('flocks'), useful), Math.min(MAX_CREW, useful)));
  }
  const fishSite = st.dockHands ? site('fish', null, lim('fish'), maxCrew(st, 'fish')) : null;
  // Carriers: as many as the trade runs due this season ask for (none until trade opens).
  const carrySite = state.settlements[0] === st && state.trade && state.trade.open ? site('carry', null, carryWant(state, st, season)) : null;
  carryRef = carrySite;

  // Big works: paid for when the store holds enough, raised in spring or summer by their crew.
  const raising = [];
  for (const bd0 of st.buildings) {
    // a smithy's bloomery is raised like a building of its own
    const bd = bd0.built && bd0.bloom ? bd0.bloom : bd0;
    bd.raised = 0; bd.crew = 0;
    if (bd.built) continue;
    const cost = BUILD_COST[bd.type];
    // a winter's firewood is never spent on building
    if (!bd.paid && Object.keys(cost).every(k => st.store[k] >= cost[k] + (k === 'wood' ? woodKeep(st, folk * FUEL[3]) : 0))) { for (const k in cost) st.store[k] -= cost[k]; bd.paid = true; st.year.builtWood = (st.year.builtWood || 0) + (cost.wood || 0); }
    if (!bd.paid) continue;   // raised all year now, winter at half pace (Dustin 2026-12-04)
    { const c = BUILD_HANDS / (BUILD_SEASONS[bd.type] || 1); raising.push(site('build', bd, Math.min(lim('build'), Math.ceil(c)), Math.ceil(c * 1.5))); }
  }

  // Workshops take only as many hands as they have work for.
  const fuelKeep = folk * (FUEL[0] + FUEL[1] + FUEL[2] + FUEL[3]); // a year of firewood is kept back
  // the weaving shed and the tannery rest when two years of clothing are in hand
  const clothFull = st.store.leather + st.store.cloth + st.store.clothing > folk * CLOTH_WEAR * 4 * 2;
  // seasons of wear the tools in store cover, counted in plain tools (a plain tool lasts two)
  const toolsHeld = () => st.store.tools + (st.store.coppertools * 3 + st.store.irontools * 4) / 2;
  const spare = () => Math.max(0, st.store.wood - woodKeep(st, fuelKeep));
  const SHOP_ORDER = ['smithy', 'weaver', 'tannery'];
  const shops = st.buildings.filter(q => WORKSHOPS.includes(q.type)).sort((a, c) => SHOP_ORDER.indexOf(a.type) - SHOP_ORDER.indexOf(c.type));
  // Several of a kind share the work: each takes up to its usual crew in turn, the last of them whatever is left.
  const shopsLeft = {}, workLeft = {};
  for (const q of shops) if (q.built) shopsLeft[q.type] = (shopsLeft[q.type] || 0) + 1;
  const bloomAll = hasBloomery(st); // one bloomery serves every smithy
  for (const bd of shops) {
    bd.hands = 0; bd.resting = 0;
    if (!bd.built) continue;
    if (bd.type !== 'smithy' && clothFull) { bd.resting = 1; continue; }
    const sf = SHOP_SEASON[bd.type][season];
    // the smithy: charcoal wanted for the ore in hand (iron first, when there is a bloomery), then plain tools when short
    const bloom = bd.type === 'smithy' && bloomAll;
    const feCoal = bloom ? Math.floor(st.store.ironore / 2) * 4 : 0, cuCoal = Math.floor(st.store.copper / 2) * 2;
    const work = bd.type === 'tannery' ? st.store.hides / 2 : bd.type === 'weaver' ? st.store.wool / 3
      : (Math.min(Math.max(0, feCoal + cuCoal - st.store.charcoal), spare() / 3)
        + Math.max(0, Math.min(toolNeed * 3 - toolsHeld(), spare(), st.store.stone))) / 4;
    // hands to do it all, the ones past the usual crew bringing in half
    const base = SHOP_CREW[bd.type];
    if (workLeft[bd.type] == null) workLeft[bd.type] = work / sf;
    const last = --shopsLeft[bd.type] === 0, w = last ? workLeft[bd.type] : Math.min(workLeft[bd.type], base);
    workLeft[bd.type] -= w;
    const all = w <= base ? w : base + 2 * (w - base);
    const most = Math.min(MAX_CREW, Math.ceil(all * 2) / 2);
    bd.siteRef = site(bd.type, bd, Math.min(lim(bd.type), most), most);
  }

  // Works rest when the store already holds plenty of what they bring in.
  const plenty = { wood: fuelKeep * 3 + 120, peatbank: fuelKeep, quarry: 150, claypit: 60, mine: 60, bogpit: 60, ironmine: 60 };
  for (const w of st.works) {
    w.hands = 0; w.resting = 0; w.siteRef = null;
    if (w.crew === 0) continue;
    if (w.type === 'wood') {
      // trees left in reach; under CAMP_THIN the camp yields less, and the player is told once (camps never move on their own)
      w.standing = w.reach.filter(j => standing(st, j)).length;
      if (w.standing >= CAMP_THIN) w.thin = 0;
      else if (w.standing > 0 && !w.thin) { w.thin = 1; say(s, `${when}. The woods by the camp grow thin. Its cutters bring in less; set a new camp in standing woods.`); }
    }
    if (st.store[WORK_STORE[w.type]] >= plenty[w.type]) { w.resting = 1; continue; }
    if (w.type === 'wood') {
      w.up = w.reach.filter(j => standing(st, j));
      if (!w.up.length) { if (!w.cleared) { w.cleared = 1; say(s, `${when}. The woods by the camp are cleared.`); } continue; }
      w.cleared = 0;
    } else if (w.amount - w.taken <= 0.01) { if (!w.spent) { w.spent = 1; say(s, `${when}. The ${WORK_WORDS[w.type]} is worked out.`); } continue; }
    w.siteRef = site(w.type, w, lim(w.type), MAX_CREW);
  }
  // Coppice: planting, tending in the growing seasons, and cutting what has grown back in its turn (not while the store is twice full).
  // Tending is taken first, like field work, so a coppice always grows (unless its crew is set to none);
  // planting and cutting go by the board.
  const copSites = [], burnSites = [];
  const feCoalAll = st.buildings.some(q => q.type === 'smithy' && q.built && q.bloom && q.bloom.built) ? Math.floor(st.store.ironore / 2) * 4 : 0;
  const coalWant = () => st.buildings.some(q => q.type === 'smithy' && q.built)
    ? Math.max(0, feCoalAll + Math.floor(st.store.copper / 2) * 2 + COAL_KEEP - st.store.charcoal) : 0;
  let coalLeft = coalWant();
  for (const c of st.coppices || []) {
    const n = c.tiles.length;
    if (season === 0) c.yearCut = 0;
    const plant = c.planted < 1 && season < 3 ? (1 - c.planted) * n * COPPICE_PLANT : 0;
    const tend = c.planted >= 1 ? n * COPPICE_TEND * (GROW_SEASON[season] > 0 ? 1 : 0) : 0;
    const room = c.planted >= 1 ? Math.max(0, Math.ceil(n / COPPICE_ROT) * COPPICE_WOOD - c.yearCut) : 0;
    const poles = c.tiles.reduce((a, t, i) => a + (coppiceRipe(c, i) ? COPPICE_WOOD : 0), 0) - c.cut;
    const ripe = room > 0 && poles > 0 && st.store.wood < plenty.wood * 2;
    c.need = { plant, tend };
    const tendSite = lim('coppice') > 0 && tend > 0 ? site('coppice', c, Math.ceil(tend * 2) / 2) : null;
    if (tendSite) tendSite.first = true;
    // the burners take poles first, as much as the charcoal wanted
    const burn = Math.min(room, poles, coalLeft * 3);
    coalLeft -= burn / 3;
    const bs = burn > 0 ? site('burners', c, Math.min(lim('burners'), Math.ceil(burn / BURN_RATE * 2) / 2), Math.min(MAX_CREW, Math.ceil(burn / BURN_RATE * 2) / 2)) : null;
    if (bs) burnSites.push(bs);
    const useful = ripe ? MAX_CREW : Math.ceil(plant * 2) / 2;
    const cutSite = useful > 0 ? site('coppice', c, Math.min(lim('coppice'), useful), Math.min(MAX_CREW, useful)) : null;
    copSites.push({ c, tendSite, cutSite, burnSite: bs });
  }

  // Give out the hands: the stewards' share by their plan, then the rest down the board in the player's order.
  // Children's and elders' hands go to the weaving shed first; the smithy and the tannery take only grown hands;
  // other work takes grown hands first.
  let free = hands, yo = Math.min(free, (b[1] + Math.max(0, b[4] - stewards)) * LABOUR[1]), pool = Infinity;
  const give = (x, upto) => {
    const room = x.row === 'smithy' || x.row === 'tannery' ? free - yo : free;
    const g = Math.max(0, Math.min(upto - x.h, room, pool));
    if (g <= 0) return;
    if (x.row === 'weaver') yo -= Math.min(g, yo); else yo -= Math.max(0, g - (free - yo));
    x.h += g; free -= g; pool -= g;
  };
  for (const x of sites) if (x.first) give(x, x.want);
  if (managed > 0) {
    const gap = needGaps(st, folk, toolNeed, fuelKeep);
    st.gaps = gap;
    pool = hands * managed;
    for (const [x, t] of stewardPlan(st, board, sites, gap)) give(x, t);
    pool = Infinity;
  } else st.gaps = null;
  for (const k of board.order) for (const x of sites) if (x.row === k) give(x, x.want);
  hands = free;
  const tally = {};
  for (const x of sites) tally[x.row] = (tally[x.row] || 0) + x.h;
  st.jobsLast = { hands: tally, idle: hands, stewards, stewardLab, managed, needed: stewardsNeeded(st) };


  // Fields.
  let reapCover = 0;
  if (season === 0) {
    st.sown = Math.min(st.fields.length, bySeed, Math.floor(fieldSite.h / SOW_HANDS + 1e-9));
    if (st.sown < st.fields.length && st.sown > st.fields.length - 1) st.sown = st.fields.length;
    st.store.grain -= st.sown * SEED_PER_FIELD;
    hands += Math.max(0, fieldSite.h - st.sown * SOW_HANDS);
    if (st.sown < st.fields.length) say(s, `${when}. Only ${Math.round(st.sown / st.fields.length * 10)} parts in ten of the fields could be sown.`);
  } else if (season === 2) reapCover = fieldWant ? fieldSite.h / fieldWant : 0;

  // Herd.
  const herdCare = st.herd ? Math.min(1, herdSite.h / (st.herd / HERD_CARE)) : 0;
  st.store.milk += st.herd * HERD_MILK[season] * herdCare;
  if (season === 2) {
    const keep = Math.min(st.herd, Math.round(cap * 0.8));
    const kill = Math.max(0, Math.round(st.herd - keep));
    st.herd -= kill;
    st.store.meat += kill * HERD_MEAT;
    st.store.hides += kill;
    st.year.hidesBeasts = (st.year.hidesBeasts || 0) + kill;
  }
  if (season === 1) { st.store.wool += st.herd * 0.5 * herdCare; st.year.wool = (st.year.wool || 0) + st.herd * 0.5 * herdCare; }
  if (season === 3 && herdCare < 1) st.herd = Math.max(0, st.herd - binom(s, Math.round(st.herd), 0.1));

  // Flocks: hedging, then keeping. Milk spring to autumn, wool in summer, the cull in autumn:
  // beasts past what a pasture bears go first to pastures still filling, the rest to the knife.
  const filling = season === 2 ? flockSites.map(x => x.ref).filter(p => p.hedged >= 1 && p.flock < Math.round(pastureBears(p, gx) * 0.8)) : [];
  for (const x of flockSites) {
    const p = x.ref, n = p.tiles.length;
    let h = x.h;
    p.hands = h;
    if (p.need.hedge > 0) {
      const can = Math.min(h, p.need.hedge, st.store.wood / PASTURE_WOOD * PASTURE_HEDGE);
      st.store.wood -= can / PASTURE_HEDGE * PASTURE_WOOD;
      p.hedged = Math.min(1, p.hedged + can / (n * PASTURE_HEDGE));
      if (p.hedged > 0.999) { p.hedged = 1; if (!st.told.hedged) { st.told.hedged = 1; say(s, `${when}. A pasture is hedged. Come spring, lambs from the herd will stock it.`); } }
      continue;
    }
    if (p.hedged < 1) continue;
    const care = p.need.keep > 0 ? Math.min(1, h / p.need.keep) : 1;
    p.tended = care;
    st.store.milk += p.flock * FLOCK_MILK[season] * care;
    if (season === 1) { const w = p.flock * 0.5 * care; st.store.wool += w; st.year.wool = (st.year.wool || 0) + w; }
    if (season === 2) {
      let kill = Math.max(0, p.flock - Math.round(pastureBears(p, gx) * 0.8));
      p.flock -= kill;
      for (const q of filling) { const m = Math.min(kill, Math.round(pastureBears(q, gx) * 0.8) - q.flock); if (m > 0) { q.flock += m; kill -= m; } } st.store.meat += kill * FLOCK_MEAT; st.store.hides += kill;
      st.year.hidesBeasts = (st.year.hidesBeasts || 0) + kill;
    }
    if (season === 3 && care < 1) {
      const lost = binom(s, Math.round(p.flock), 0.15 * (1 - care));
      p.flock = Math.max(0, p.flock - lost);
      if (care < 0.5 && lost > 0 && !p.untold) { p.untold = 1; say(s, `${when}. A flock goes untended; beasts stray and sicken.`); }
    }
    if (care >= 0.9) p.untold = 0;
  }

  // Fishing.
  if (fishSite) st.store.fish += eff(fishSite.h, st.dockHands) * (st.fishRate || 1) * FISH[season] * (st.storm ? 0.75 : 1) * (0.8 + rand(s) * 0.4);

  // No works, workshops or building while food is short (counting what the fields, herd and boats have
  // brought in so far this season), and only once folk have already gone short: those hands go foraging.
  const hungry = storeTotal(st) < needOf(st) && st.last.fed < 0.98;
  if (hungry && st.works.length) { if (!st.told.hungry) { st.told.hungry = 1; say(s, `${when}. Hands were sent from the works to find food.`); } }
  else st.told.hungry = 0;
  if (hungry) for (const x of sites) if (JOB_NEED[x.row] !== 'food' && x.row !== 'flocks' && x.row !== 'carry' && !x.first) { hands += x.h; st.jobsLast.hands[x.row] -= x.h; x.h = 0; }

  // Raising the big works.
  for (const x of raising) {
    const bd = x.ref, S = BUILD_SEASONS[bd.type] || 1, crew = BUILD_HANDS / S,
      got = eff(x.h, crew) / crew / S * (season === 3 ? 0.5 : 1);   // a smaller crew for longer: the work in a building is as before
    bd.progress += got; bd.raised = Math.min(1, got); bd.crew = Math.round(x.h);
    if (bd.progress >= 0.999) { bd.built = true; bd.progress = 1; bd.crew = 0; const more = st.buildings.some(q => q !== bd && q.type === bd.type && q.built); say(s, `${when}. ${more ? 'Another' : 'The'} ${SHOP_WORDS[bd.type] || bd.type} is raised.`); }
  }

  // Workshops come before the gathering works, so raw goods in store are worked up first.
  for (const bd of shops) {
    const x = bd.siteRef; bd.siteRef = null;
    if (!x) continue;
    const sf = SHOP_SEASON[bd.type][season], h = eff(x.h, SHOP_CREW[bd.type]);
    bd.hands = x.h;
    if (bd.type === 'tannery') {
      const n = Math.min(st.store.hides, h * 2 * sf);
      st.store.hides -= n; st.store.leather += n;
    } else if (bd.type === 'weaver') {
      const n = Math.min(st.store.wool / 2, h * 1.5 * sf);
      st.store.wool -= n * 2; st.store.cloth += n;
    } else {
      const bloom = bloomAll;
      const feCoal = bloom ? Math.floor(st.store.ironore / 2) * 4 : 0, cuCoal = Math.floor(st.store.copper / 2) * 2;
      // plain tools first, as many as are short, so that no wood goes to the charcoal while the folk lack tools
      // (stone wanted for a building already ordered is kept back)
      const plain = Math.max(0, Math.min(toolNeed * 3 - toolsHeld(), h * 4 * sf, spare(), st.store.stone - keptFor(st, 'stone')));
      st.store.wood -= plain; st.store.stone -= plain; st.store.tools += plain;
      // charcoal enough for the ore in hand, a year's firewood kept back; iron is smelted first, copper with what is left
      const coal = Math.max(0, Math.min(h * 4 * sf - plain, spare() / 3, feCoal + cuCoal - st.store.charcoal));
      st.store.wood -= coal * 3; st.store.charcoal += coal;
      st.made = st.made || { cu: 0, fe: 0 };
      if (bloom) {
        // two of ore and four of charcoal give one of iron
        const fe = Math.floor(Math.min(st.store.ironore / 2, st.store.charcoal / 4));
        if (fe > 0) {
          st.store.ironore -= fe * 2; st.store.charcoal -= fe * 4; st.store.ironbar += fe;
          if (!st.told.bloom) { st.told.bloom = 1; say(s, `${when}. The smith drew the first iron from the bloomery.`); }
        }
      }
      const bars = Math.floor(Math.min(st.store.copper, st.store.charcoal) / 2);
      if (bars > 0) {
        st.store.copper -= bars * 2; st.store.charcoal -= bars * 2; st.store.copperbar += bars;
        if (!st.told.smelt) { st.told.smelt = 1; say(s, `${when}. The smith poured the first copper.`); }
      }
      // iron into tools while the store wants them; once iron tools cover the need, copper is kept in bars
      const fe = Math.floor(Math.min(st.store.ironbar, Math.max(0, (toolNeed * 12 - st.store.irontools * 4) / 4)));
      if (fe > 0) {
        st.store.ironbar -= fe; st.store.irontools += fe; st.made.fe += fe;
        if (!st.told.fetools) { st.told.fetools = 1; say(s, `${when}. Iron blades for the fields and woods.`); }
        if (st.made.fe >= IRONMINE_AFTER && !st.told.ironmine) { st.told.ironmine = 1; say(s, `${when}. The smith has learned to break the hard red stone.`); }
      }
      const ironCover = st.store.irontools * 4 >= toolNeed * 6;
      const cu = ironCover ? 0 : Math.floor(st.store.copperbar);
      if (cu > 0) {
        st.store.copperbar -= cu; st.store.coppertools += cu; st.made.cu += cu;
        if (!st.told.cutools) { st.told.cutools = 1; say(s, `${when}. Copper blades for the fields and woods.`); }
        if (st.made.cu >= BLOOMERY_AFTER && !st.told.bloomery) { st.told.bloomery = 1; say(s, `${when}. The smith is ready to build a bloomery.`); }
      }
    }
  }

  // The gathering works.
  for (const w of st.works) {
    const x = w.siteRef; w.siteRef = null;
    if (!x) continue;
    w.hands = x.h;
    const h = eff(x.h, MINE_CREW[w.type] || CREW);
    if (w.type === 'wood') {
      const up = w.up; w.up = null;
      const got = h * WORK_RATE.wood * (0.85 + 0.15 * ((world && world.mix && world.mix.wood) || 1)) * WORK_SEASON.wood[season] * Math.min(1, up.length / 20) * (w.far ? 0.7 : 1) * toolX;
      st.store.wood += got; w.taken += got; w.cut += got;
      w.perHand = x.h > 0 ? got / x.h / WORK_SEASON.wood[season] : 0; // a hand's wood in an ordinary season
      let k = 0;
      while (w.cut >= WOOD_PER_TILE && k < up.length) { w.cut -= WOOD_PER_TILE; st.felled[up[k++]] = s.year; }
      continue;
    }
    const left = w.amount - w.taken;
    const wear = w.type === 'quarry' ? 1 : Math.sqrt(left / w.amount);
    const ore = w.type === 'mine' || w.type === 'bogpit' || w.type === 'ironmine';
    const got = Math.min(left, h * WORK_RATE[w.type] * WORK_SEASON[w.type][season] * wear * (w.far ? 0.7 : 1) * (ore ? 1 : toolX));
    w.taken += got;
    const kind = WORK_STORE[w.type];
    st.store[kind] += got;
    if (kind === 'copper' && got > 0 && !st.told.copper) { st.told.copper = 1; say(s, `${when}. Green stone was broken from the hill: copper.`); }
    if (kind === 'ironore' && got > 0 && !st.told.ironore) { st.told.ironore = 1; say(s, `${when}. Rusty lumps were dug from the bog: iron ore.`); }
  }

  // Coppice: hands plant first, then tend, then cut the ripest stools.
  for (const { c, tendSite, cutSite, burnSite } of copSites) {
    const n = c.tiles.length;
    let h = (tendSite ? tendSite.h : 0) + (cutSite ? cutSite.h : 0);
    c.hands = h; c.burners = burnSite ? burnSite.h : 0;
    if (c.need.plant > 0) {
      const p = Math.min(h, c.need.plant); h -= p;
      c.planted = Math.min(1, c.planted + p / (n * COPPICE_PLANT));
      if (c.planted > 0.999) { c.planted = 1; if (!st.told.copplant) { st.told.copplant = 1; say(s, `${when}. A coppice is planted. Tended, it will bear poles in ${COPPICE_FIRST} years.`); } }
      continue;
    }
    if (c.planted < 1) continue;
    if (GROW_SEASON[season] > 0) {
      const t = c.need.tend > 0 ? Math.min(1, h / c.need.tend) : 1;
      h -= Math.min(h, c.need.tend);
      c.tended = t;
      for (let i = 0; i < n; i++) c.ages[i] += GROW_SEASON[season] * t;
      if (t < 0.5 && !c.untold) { c.untold = 1; say(s, `${when}. The coppice goes untended; brambles and deer keep it from growing.`); }
      if (t >= 0.9) c.untold = 0;
    }
    // the burners cut poles for their clamps first; then what hands are left cut the ripest stools for wood,
    // a tenth of the coppice a year at most
    const cutPoles = got => {
      const ripe = c.tiles.map((t, i) => i).filter(i => coppiceRipe(c, i)).sort((a, b) => c.ages[b] - c.ages[a]);
      got = Math.min(got, Math.ceil(n / COPPICE_ROT) * COPPICE_WOOD - c.yearCut, ripe.length * COPPICE_WOOD - c.cut);
      if (got <= 0) return 0;
      c.yearCut += got; c.cut += got;
      let k = 0;
      while (c.cut >= COPPICE_WOOD - 1e-6 && k < ripe.length) { c.cut -= COPPICE_WOOD; const i = ripe[k++]; c.ages[i] = 0; c.cuts[i]++; }
      return got;
    };
    if (c.burners > 0) {
      const want = Math.max(0, coalWant() * 3);
      const got = cutPoles(Math.min(want, eff(c.burners, BURN_CREW) * BURN_RATE * WORK_SEASON.wood[season] * toolX));
      if (got > 0) {
        st.store.charcoal += got / 3; st.year.charred = (st.year.charred || 0) + got / 3;
        if (!st.told.burn) { st.told.burn = 1; say(s, `${when}. The burners' first clamp is opened: charcoal from the coppice poles.`); }
      }
    }
    if (h > 0 && st.store.wood < plenty.wood * 2) {
      const got = cutPoles(eff(h, COPPICE_CREW) * COPPICE_RATE * WORK_SEASON.wood[season] * toolX);
      if (got > 0) {
        st.store.wood += got; st.year.coppiced = (st.year.coppiced || 0) + got;
        if (!st.told.copcut) { st.told.copcut = 1; say(s, `${when}. The first poles are cut from the coppice. The stools will spring again.`); }
      }
    }
  }

  // Clothing, as much as is wanted for a year's wear: cloth first, then leather.
  // What the weaving shed and tannery cannot meet, households make by hand, wasting much of the wool and hides.
  {
    let want = Math.max(0, folk * CLOTH_WEAR * 4 - st.store.clothing);
    for (const [k, raw, per] of [['cloth', 'wool', HOME_WOOL], ['leather', 'hides', HOME_HIDES]]) {
      const n = Math.min(want, st.store[k]); st.store[k] -= n; st.store.clothing += n; want -= n;
      const m = Math.min(want, st.store[raw] / per, HOME_RATE * folk);
      st.store[raw] -= m * per; st.store.clothing += m; want -= m;
    }
    // and whittle their own tools from spare wood when there is no smithy
    {
      const m = Math.max(0, Math.min(toolNeed - st.store.tools - (st.store.coppertools * 3 + st.store.irontools * 4) / 2, toolNeed * HOME_TOOLS / 2, (st.store.wood - folk * FUEL[3]) * 2));
      st.store.wood -= m / 2; st.store.tools += m; // a handle and a haft: half a measure of wood a tool
    }
  }

  // Foraging, with diminishing returns on the woods near home.
  const wood = Math.max(10, st.woods);
  const fh = take(hands);
  if (st.jobsLast) st.jobsLast.idle = fh;
  const wild = wood * 0.09 * FORAGE[season] * (1 - Math.exp(-fh / (wood * 0.04)));
  st.store.wild += wild;
  st.store.hides += wild * FORAGE_HIDES; // deer and smaller game taken in the woods

  // Harvest.
  if (season === 2 && st.sown) {
    const h = Math.round(st.sown * FIELD_YIELD * soilFactor(st, world) * cx.grain * st.weather * reapCover * toolX * (0.9 + rand(s) * 0.2));
    st.store.grain += h;
    st.last.harvest = h; st.year.harvest += h;
    say(s, `${when}. The harvest is in: ${h} measures of grain.`);
  }
  }

  // Trade runs: the carriers set out with the season's goods, the catch and the harvest among them (away the whole season).
  if (carryRef) runTrade(state, st, carryRef.h);

  // Eating: perishables first, in full; then grain at the chosen ration. Seed for next spring is never eaten.
  const need = needOf(st);
  let eaten = 0;
  for (const g of ['milk', 'fish', 'meat', 'wild']) {
    const e = Math.min(st.store[g], need - eaten);
    st.store[g] -= e; eaten += e;
  }
  const seedBack = season === 3 || season === 2 ? st.fields.length * SEED_PER_FIELD : 0;
  const share = RATION_SHARE[s.ration];
  const want = Math.max(0, need * share - eaten);
  const grainFree = Math.max(0, st.store.grain - seedBack);
  // bread first, as much as the millers, the bakers and the ovens' wood allow; the rest boiled whole, worth less
  const woodCan = Math.max(0, st.store.wood - ovenKeep(st, folk, season)) / OVEN_WOOD; // the hearths come before the ovens
  let bread = Math.min(want, grainFree, millSite ? millSite.h * millRate : 0, bakeSite ? bakeSite.h * BAKE_RATE : 0, woodCan);
  st.store.wood -= bread * OVEN_WOOD;
  const pot = Math.min((want - bread) / POTTAGE, grainFree - bread);
  st.store.grain -= bread + pot; eaten += bread + pot * POTTAGE;
  st.year.bread = (st.year.bread || 0) + bread; st.year.pottage = (st.year.pottage || 0) + pot; st.year.ovenWood = (st.year.ovenWood || 0) + bread * OVEN_WOOD;
  noteBread(st, { folk, need, bread, pot, millSite, bakeSite, millRate, woodCan, breadSet });
  const fed = need ? Math.min(1, eaten / need) : 1;
  st.last.fed = fed;

  // Pots: a little clay fired each season; some break. Food kept in pots keeps longer.
  // (clay wanted for a building already ordered is kept back from the potters)
  const fire = Math.max(0, Math.min(3, st.store.clay - keptFor(st, 'clay')));
  st.store.clay -= fire; st.pots = st.pots * 0.96 + fire;
  const potShare = Math.min(1, st.pots / Math.max(1, need));
  const granary = st.buildings.some(q => q.type === 'granary' && q.built);

  // Spoiling.
  for (const k of GOODS) {
    let keep = KEEP[k];
    if (k === 'grain') keep = granary ? GRANARY_KEEP : keep;
    else keep += (0.9 - keep) * 0.5 * potShare;
    if (k !== 'grain' && k !== 'wild') keep += (1 - keep) * cx.keepCold;   // dried in the cold wind, butter and cheese
    st.store[k] = Math.max(0, st.store[k] * (st.kind === 'band' && (k === 'meat' || k === 'wild') ? 0.5 : keep));
  }

  // Clothing wears out; ragged folk feel the cold more, and well-clad folk need less fire.
  const clothNeed = folk * CLOTH_WEAR, worn = Math.min(st.store.clothing, clothNeed);
  st.store.clothing -= worn;
  st.worn = (st.worn || [1, 1, 1, 1]).slice(-3).concat(clothNeed > 0 ? worn / clothNeed : 1);
  const clad = st.clad = st.worn.reduce((a, v) => a + v, 0) / st.worn.length;
  if (clad < 0.5 && !st.told.rags) { st.told.rags = 1; say(s, `${when}. The folk go in rags. Winter will bite.`); }
  if (clad > 0.8) st.told.rags = 0;

  // Firewood: the cooking fires come first, then warmth. Too little for cooking breeds sickness; too little for warmth, cold.
  const cookNeed = folk * COOK, heatNeed = folk * HEAT[season] * cx.heat * (1 - 0.25 * clad);
  const cooked = takeFuel(st, cookNeed);
  const warmed = takeFuel(st, heatNeed);
  const burnt = cooked + warmed;
  const raw = cookNeed > 0 ? (cookNeed - cooked) / cookNeed : 0;
  const cold = heatNeed > 0 ? (heatNeed - warmed) / heatNeed : 0;
  if (raw > 0.3 && !st.told.raw) { st.told.raw = 1; say(s, `${when}. There is not wood enough for the cooking fires. Folk eat their food half raw.`); }
  if (raw === 0) st.told.raw = 0;

  // Births.
  const lean = 1 - (2 - s.ration) * 0.08;
  const women = Math.round(b[2] / 2);
  const room = roomOf(st);
  // a well-stocked, well-housed, warm and clad folk marries young
  const plenty = fed >= 1 && storeTotal(st) > need * 4 && room > folk && cold === 0 && st.store.wood >= folk * FUEL[3] && clad >= 0.7 ? GROWTH.plenty : 1;
  const crowded = st.kind === 'band' ? 1 : Math.max(0.3, Math.min(1, room * 1.1 / Math.max(1, folk)));
  // cold hearths and rags through the past year weigh on mothers and babes alike
  st.chill = (st.chill || 0) * 0.75 + cold * 0.25;
  const hardship = (1 - GROWTH.chill * st.chill) * (1 - GROWTH.rags * (1 - clad));
  const births = binom(s, women, GROWTH.birth * Math.pow(fed, GROWTH.fedPow) * lean * plenty * crowded * hardship * birthX(s) * (st.kind === 'band' ? BAND_BIRTHS : 1));
  const childbirth = binom(s, births, 0.012);
  b[0] += births;

  // Deaths.
  const deaths = { age: 0, childbirth, sickness: 0, hunger: 0, cold: 0 };
  b[2] = Math.max(0, b[2] - childbirth);
  const winter = season === 3 ? 1.25 : 0.92;
  const hungerX = (1 - fed) * 8 + Math.max(0, 0.6 - fed) * 20;
  for (let i = 0; i < 5; i++) {
    const p = perSeason(DEATH_YEAR[i]) * winter;
    const base = binom(s, b[i], p);
    b[i] -= base;
    const starve = binom(s, b[i], Math.min(0.5, p * hungerX + (fed < 0.7 ? (0.7 - fed) * 0.15 : 0)));
    b[i] -= starve;
    if (i === 4) deaths.age += base; else deaths.sickness += base;
    deaths.hunger += starve;
    const chill = cold > 0 ? cold * COLD_DEATH[season] * (1.6 - 0.8 * clad) : season === 3 ? COLD_DEATH[3] * 0.15 * (1 - clad) : 0;
    if (chill > 0) { const c = binom(s, b[i], Math.min(0.3, chill * (i === 0 || i === 4 ? 2 : 1))); b[i] -= c; deaths.cold += c; }
  }
  if (deaths.cold >= 1) say(s, cold > 0 ? `${when}. Firewood ran short; the cold took ${deaths.cold}.` : `${when}. The cold took ${deaths.cold} who had no warm clothes.`);
  // Outbreaks of sickness, likelier when crowded or hungry.
  const crowd = Math.max(0, folk / Math.max(20, st.kind === 'band' ? 180 : room * 2) - 0.6);
  // wanderers taken in this year may bring a cough; a holy man sitting with the sick keeps some away (voices.js)
  if (rand(s) < (0.025 + crowd * 0.08 + (1 - fed) * 0.2 + (2 - s.ration) * 0.01 + raw * 0.12 + (st.cough === s.year ? 0.12 : 0)) * (st.blessed >= s.year ? 0.75 : 1)) {
    const k = 0.02 + rand(s) * 0.04;
    let dead = 0;
    for (let i = 0; i < 5; i++) { const d = binom(s, b[i], k * (i === 0 || i === 4 ? 1.8 : 1)); b[i] -= d; dead += d; }
    deaths.sickness += dead;
    if (dead) say(s, `${when}. Fever came; ${dead} were buried.`);
  }
  if (deaths.hunger >= 2) say(s, `${when}. ${season === 3 ? 'A hard winter' : 'Lean days'}. ${deaths.hunger} died of hunger.`);

  // New houses in spring and summer when crowded, keeping the coming autumn's and winter's firewood back,
  // so a growing folk builds only from wood to spare and the woods, not the cold, set the limit.
  if (st.kind !== 'band' && season <= 1) {
    const cost = st.kind === 'hamlet' ? HUT_WOOD : HOUSE_WOOD;
    const keep = () => woodKeep(st, folkOf(st) * (FUEL[2] + FUEL[3]) * 1.5);
    for (let k = 0; k < 2 && folkOf(st) > roomOf(st) * 0.85 && st.store.wood - keep() >= cost; k++) { st.store.wood -= cost; st.houses++; st.year.builtWood = (st.year.builtWood || 0) + cost; }
    // crowded with no wood to spare: say so once, and keep what is wanted where the Jobs tab can show it
    st.houseWood = folkOf(st) > roomOf(st) * 0.85 ? Math.ceil(keep() + cost - st.store.wood) : 0;
    if (st.houseWood > 0 && folkOf(st) > roomOf(st) && !st.told.nohouse) { st.told.nohouse = 1; say(s, `${when}. The folk crowd the houses, but there is no wood to spare to build more. Set more woodcutters.`); }
    if (folkOf(st) <= roomOf(st) * 0.85) st.told.nohouse = 0;
  }

  // Ageing.
  const moves = [];
  for (let i = 0; i < 4; i++) moves.push(binom(s, b[i], 1 / (BAND_YEARS[i] * 4)));
  for (let i = 0; i < 4; i++) { b[i] -= moves[i]; b[i + 1] += moves[i]; }

  st.last.births = births; st.last.deaths = deaths; st.last.cold = cold;
  const y = st.year;
  y.births += births; for (const k in deaths) y.deaths[k] = (y.deaths[k] || 0) + deaths[k]; y.fed += fed / 4;
  y.burned = (y.burned || 0) + burnt; y.cooked = (y.cooked || 0) + cooked; y.warmed = (y.warmed || 0) + warmed;

  if (season === 3) {
    // what each store holds at the year's end, and how far it has come since the last (the ledger's + and -)
    const stores = { ...Object.fromEntries(Object.entries(st.store).map(([k, v]) => [k, Math.round(v)])), herd: Math.round(st.herd || 0), flock: (st.pastures || []).reduce((a, p) => a + p.flock, 0), pots: Math.floor(st.pots || 0) };
    const was = st.lastYear && st.lastYear.stores;
    y.stores = stores;
    if (was) y.change = Object.fromEntries(Object.keys(stores).map(k => [k, stores[k] - (was[k] || 0)]));
    st.history.push({ year: s.year, folk: folkOf(st), births: y.births, deaths: Object.values(y.deaths).reduce((a, c) => a + c, 0), grain: Math.round(st.store.grain) });
    if (st.history.length > 200) st.history.shift();
    st.lastYear = y; st.year = blankYear();
    if (folkOf(st) === 0) say(s, `Year ${s.year}. ${st.kind === 'band' ? 'The band is no more.' : 'The ' + (st.kind === 'hamlet' ? 'hamlet' : 'village') + ' stands empty.'}`);
  }
}

// Fields: add or remove one. Returns true if changed.
// `only` (growth marks): a strip laid only on tiles it allows
export function toggleField(state, world, tile, only = null) {
  const st = state.settlements[0];
  const p = st.plots.find(q => q.tiles.includes(tile));
  if (p) {
    st.plots.splice(st.plots.indexOf(p), 1);
    const gone = new Set(p.tiles);
    st.fields = st.fields.filter(t => !gone.has(t));
    return true;
  }
  const have = new Set(st.fields);
  const q = layPlot(world, tile, j => !have.has(j) && canFarm(state, world, j) && (!only || only(j)));
  if (!q) return false;
  q.id = nextPlotId(st, world); st.plots.push(q); st.fields.push(...q.tiles);
  if (st.homes && st.homes.length) { const T = world.TILE, gone = new Set(q.tiles); st.homes = st.homes.filter(h => ![[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 0]].some(([a, b]) => gone.has(Math.floor((h.y + b) / T) * world.N + Math.floor((h.x + a) / T)))); }
  return true;
}
// Every new plot gets an id never used before (above any tile number), so a field laid again where one was taken up
// is a new field: its land (revamp land.js) is common, not the old owner's.
function nextPlotId(st, world) {
  const top = Math.max(world.N * world.N, st.plotSeq || 0, ...st.plots.map(p => (typeof p.id === 'number' ? p.id : 0)));
  return (st.plotSeq = top + 1);
}
// A field dragged out as a rectangle (Dustin 2026-12-04): corners a and b (tiles), FIELD_MIN to FIELD_MAX tiles; past the
// most it is cut back from the far corner. Only ground a field may take counts; at least FIELD_FILL of the box must be.
export const FIELD_MIN = 4, FIELD_MAX = 48, FIELD_FILL = 0.7;
export function rectPlot(state, world, a, b) {
  const { N } = world, st = state.settlements[0];
  const ax = a % N, ay = Math.floor(a / N);
  let bx = b % N, by = Math.floor(b / N);
  const sx = Math.sign(bx - ax) || 1, sy = Math.sign(by - ay) || 1;
  let w = Math.abs(bx - ax) + 1, h = Math.abs(by - ay) + 1;
  while (w * h > FIELD_MAX) { if (w >= h) w--; else h--; }
  const x0 = Math.min(ax, ax + sx * (w - 1)), y0 = Math.min(ay, ay + sy * (h - 1));
  const have = new Set(st.fields), tiles = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const j = (y0 + y) * N + x0 + x; if (!have.has(j) && canFarm(state, world, j)) tiles.push(j); }
  const why = w * h < FIELD_MIN ? `A field needs at least ${FIELD_MIN} acres.` : tiles.length < FIELD_MIN || tiles.length < w * h * FIELD_FILL ? 'Too much stands in the way for a field there.' : null;
  const ids = new Set(st.plots.map(q => q.id));
  return { tiles, w, h, why, plot: why ? null : { id: tiles.find(t => !ids.has(t)), ang: w >= h ? 0 : Math.PI / 2, box: true, tiles } };
}
export function layFieldRect(state, world, a, b) {
  const st = state.settlements[0], r = rectPlot(state, world, a, b);
  if (!r.plot) { state.why = r.why; return false; }
  r.plot.id = nextPlotId(st, world); st.plots.push(r.plot); st.fields.push(...r.plot.tiles);
  if (st.homes && st.homes.length) { const T = world.TILE, gone = new Set(r.plot.tiles); st.homes = st.homes.filter(h => ![[-5, -5], [5, -5], [-5, 5], [5, 5], [0, 0]].some(([a, b]) => gone.has(Math.floor((h.y + b) / T) * world.N + Math.floor((h.x + a) / T)))); }
  return true;
}
// A wandering season: move to the best ground, then hunt, gather and fish there.
function bandSeason(s, st, hands, when, gx = 1) {
  const sites = st.sites;
  let best = st.site, bs = -1;
  sites.forEach((q, i) => {
    const sc = q.rich * q.val + (q.coast && s.season === 1 ? 0.05 : 0) + (i === st.site ? 0.03 : 0);
    if (sc > bs) { bs = sc; best = i; }
  });
  if (best !== st.site) {
    st.site = best;
    if (!st.visited.includes(best)) st.visited.push(best);
    if (st.visited.length > 40) st.visited.shift();
  }
  const q = sites[st.site];
  q.stays++;
  st.x = q.x; st.y = q.y;
  const got = BAND_K * q.rich * q.val * BAND_FOOD[s.season] * st.weather * gx * (1 - Math.exp(-hands / 6)) * (0.85 + rand(s) * 0.3);
  st.store.meat += got * 0.45; st.store.wild += got * 0.55;
  if (q.coast) st.store.fish += Math.min(4, hands * 0.2) * FISH[s.season];
  for (const z of sites) z.rich = Math.round(Math.min(1, z === q ? z.rich - 0.16 : z.rich + 0.05) * 1000) / 1000;
  q.rich = Math.max(0.1, q.rich);
  return got;
}
