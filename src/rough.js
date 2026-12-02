// The rough village: a neighbour with no tiles, numbers only (phase 1 plan, section 2).
// Run once a season after the home village, with the home village's rates, so the two agree.
// No DOM; runs under node. Chance only from the neighbour's own rng (rand/binom on nb), never ours.
import { climateX, northOf } from './region/climate.js';
import { NEED, LABOUR, BAND_YEARS, DEATH_YEAR, FIELD_YIELD, SEED_PER_FIELD, SOW_HANDS, TEND_HANDS, REAP_HANDS,
  FUEL, COOK, HEAT, CLOTH_WEAR, TOOL_WEAR, COLD_DEATH, HOUSE_ROOM, HOUSE_WOOD, WORK_RATE, WORK_SEASON, SHOP_CREW,
  SHOP_SEASON, FISH, FORAGE, KEEP, GROWTH, RATION_SHARE, GOODS, MATERIALS, POTTAGE, FORAGE_HIDES, HOME_WOOL,
  HOME_HIDES, HOME_RATE, HOME_TOOLS, WOOD_PER_TILE, PLOT_TILES, toolFactor, rand, binom, perSeason,
  HERD_GROW, FLOCK_GROW as LAMBS, HERD_MILK, FLOCK_MILK, HERD_MEAT, FLOCK_MEAT, HERD_CARE } from './sim.js';

// --- the rough village's own numbers (only what the home sim has no match for) ---
const RATION = 1;              // a rough village eats at Careful, Full with a year of food in store
// one acre is one of our plots: PLOT_TILES (~12) tiles of field. (Read from sim.js when used: sim.js imports this file.)
const COMMON_BEASTS = 0.05;    // beasts a tile of open grass bears (as sim.js)
const FISH_RATE = 2.6;         // fish a boat hand brings in (as the hamlet's fishRate)
const FLOCK_GROW = 0.004;      // the flock's bearing grows this share a year, slowly, as the grazing is learned
const SHOPS_AT = 60, SMITHY_AT = 120, BREAD_AT = 100;  // folk for a tannery and weaving shed, a smithy, a mill and bakehouse
const REGROW = 40;             // years for a felled tile to stand again
const POT_SHARE = 0.5;         // food kept in pots: about half, as a middling village has
const SHORT_FED = 0.95;        // a year counts as short when a season ate under this
const ACRES_MAX = 1.2;         // with no land of its own (old map): acres grow to at most this times the start
export const LAND_ACRES = 0.12;   // acres a measure of good ploughland in reach can come to (a rich valley ~25, a hill hamlet its start)
export const FIELD_GAP = 4;       // years at least between new fields broken
export const FISH_WATER = 0.8;    // fish a season a tile of fishing water in reach gives at most
export const FLOCK_LAND = 0.1;    // sheep a measure of grazing (home tiles) bears at most
const QUARRY = [['stone', 'quarry', 'stone', 150], ['clay', 'claypit', 'clay', 60], ['copper', 'mine', 'copper', 60],
  ['bogiron', 'bogpit', 'ironore', 60], ['ironrock', 'ironmine', 'ironore', 60]];  // deposit, work, store, plenty
const SCRUB = 0.5;            // a hand's wood from scrub, hedges and driftwood, against standing woods
const HUNT_HIDES = 0.8;      // hides a woodland hand brings in a season beside the wood
const BLOOM_AFTER = 20;        // copper tools made before iron is dug and smelted (as BLOOMERY_AFTER)

// how well a hand gathers wood: full in standing woods, less as they thin, scrub and hedges at worst
const woodReach = nb => Math.max(SCRUB, Math.min(1, nb.woods / 20));
const eff = (h, base) => Math.min(h, base) + 0.5 * Math.max(0, h - base);  // past the usual crew, half (as sim.js)
export const roughFolk = nb => nb.bands.reduce((a, b) => a + b, 0);
const needOf = nb => nb.bands.reduce((a, n, i) => a + n * NEED[i], 0);
const foodOf = nb => GOODS.reduce((a, g) => a + nb.store[g], 0);
export const roughFare = nb => nb.last.fed >= 0.97 ? 'well fed' : nb.last.fed >= 0.8 ? 'short of food' : 'hungry';

// A new neighbour from its starting numbers.
export function newRough(o) {
  const bands = o.bands.slice();
  const folk = bands.reduce((a, b) => a + b, 0);
  const store = {};
  for (const k of [...GOODS, ...MATERIALS]) store[k] = 0;
  for (const k in o.store || {}) { const key = k === 'ore' ? 'copper' : k; if (key in store) store[key] += o.store[k] || 0; }
  // tools for a year's wear of about eight hands in ten, clothing for about eight tenths of a year
  store.tools = Math.max(store.tools, (bands[2] + bands[3]) * 0.8 * TOOL_WEAR * 4 / 2);
  store.clothing = Math.max(store.clothing, folk * CLOTH_WEAR * 4 * 0.8);
  const seed = o.seed || 0, id = o.id || 0;
  return {
    id, name: o.name || '', kind: o.kind || 'farm', way: o.way || 'road', climate: o.climate || null,
    bands, store, acres: o.acres || 0, acres0: o.acres || 0, pasture: o.pasture || 0,
    herd: o.herd || 0, herd0: o.herd || 0, flock: o.flock || 0, flock0: o.flock || 0,
    woods: o.woods || 0, woods0: o.woods || 0, felled: [], cut: 0,
    // what the land in reach bears (Dustin 2026-12-02: the land sets each village's size); none on the old map
    acresMax: o.acresMax ?? null, fishMax: o.fishMax ?? null, flockMax: o.flockMax ?? null,
    deposits: { stone: 0, clay: 0, copper: 0, bogiron: 0, ironrock: 0, ...(o.deposits || {}) },
    deposits0: { stone: 0, clay: 0, copper: 0, bogiron: 0, ironrock: 0, ...(o.deposits || {}) },
    leaning: { fields: 0, herd: 0, wood: 0, quarry: 0, crafts: 0, boats: 0, ...(o.leaning || {}) },
    houses: o.houses || Math.ceil(folk / 5),
    tooled: 0.8, clad: 0.8, worn: [0.8, 0.8, 0.8, 0.8], copperShare: 0, ironShare: 0, weather: 1,
    sown: 0, chill: 0, madeCu: 0,
    dead: false, last: { fed: 1, births: 0, deaths: 0 }, short: [], hungry: false,
    yr: blank(), lastYear: null,
    rng: ((seed * 2654435761 + id * 7919 + 12345) >>> 0), history: [],
  };
}
const blank = () => ({ births: 0, deaths: 0, fed: 0, short: false, harvest: 0, wood: 0, hides: 0, wool: 0 });

// One season of a neighbour. Same order as stepSettlement, much shorter.
export function stepRough(state, nb) {
  if (nb.dead) return;
  const season = state.season, year = state.year, b = nb.bands, S = nb.store;
  const folk = roughFolk(nb);
  if (folk <= 0) { nb.dead = true; return; }

  // 1. Weather in spring (the same thresholds as ours, its own roll); felled woods regrow.
  if (season === 0) {
    const r = rand(nb), cx = climateX(nb.climate);
    nb.weather = r < cx.wetSpring ? 0.45 + rand(nb) * 0.15 : r > 0.92 ? 1.25 + rand(nb) * 0.1 : 0.85 + rand(nb) * 0.3;
    // a dry year in dry country: the harvest down a third, the grass thin
    nb.dry = cx.drySummer > 0 && r >= cx.wetSpring && rand(nb) < cx.drySummer;
    if (nb.dry) nb.weather *= 0.67;
    while (nb.felled.length && year - nb.felled[0] >= REGROW) { nb.felled.shift(); nb.woods++; }
  }

  // 2. Hands.
  let hands = b.reduce((a, n, i) => a + n * LABOUR[i], 0);
  const H = hands;

  // 3. Tools wear: iron, then copper, then plain (4, 3, 2 seasons).
  const toolNeed = (b[2] + b[3]) * TOOL_WEAR;
  const feUse = Math.min(S.irontools * 4, toolNeed);
  const cuUse = Math.min(S.coppertools * 3, toolNeed - feUse), plainUse = Math.min(S.tools * 2, toolNeed - feUse - cuUse);
  S.irontools -= feUse / 4; S.coppertools -= cuUse / 3; S.tools -= plainUse / 2;
  nb.ironShare = toolNeed > 0 ? feUse / toolNeed : 0;
  nb.copperShare = toolNeed > 0 ? cuUse / toolNeed : 0;
  nb.tooled = toolNeed > 0 ? (feUse + cuUse + plainUse) / toolNeed : 1;
  const toolX = toolFactor(nb);

  // 4. Hands to work: fields and herd first in their seasons, then the rest by leaning; idle hands forage.
  const tiles = nb.acres * PLOT_TILES;
  const bySeed = Math.floor(S.grain / SEED_PER_FIELD);
  const fieldWant = season === 0 ? Math.min(tiles, bySeed) * SOW_HANDS : season === 1 ? nb.sown * TEND_HANDS : season === 2 ? nb.sown * REAP_HANDS : 0;
  const take = w => { const h = Math.min(hands, Math.max(0, w)); hands -= h; return h; };
  const fieldH = take(fieldWant);
  const grassX = climateX(nb.climate).graze * (nb.dry ? 0.7 : 1);
  const herdCap = Math.max(nb.herd0, nb.pasture * COMMON_BEASTS * (1 + northOf(nb.climate)) + 4) * grassX;
  if (season === 0) nb.herd = Math.min(herdCap * 1.15, nb.herd + binom(nb, Math.round(nb.herd), HERD_GROW));
  const flockCap = Math.min(nb.flock0 * (1 + FLOCK_GROW * Math.max(0, year)), nb.flockMax ?? Infinity) * grassX;
  if (season === 0) nb.flock = Math.min(flockCap * 1.2, nb.flock + binom(nb, Math.round(nb.flock), LAMBS));
  const herdWant = (nb.herd + nb.flock) / HERD_CARE;
  const herdH = take(herdWant);
  // fishing goes with food, before the works
  const L = nb.leaning, boatH = L.boats ? take(H * L.boats) : 0;

  // Food short (counting nothing yet brought in): no crafts, no quarry, wood only for firewood.
  const need = needOf(nb);
  const fuelYear = folk * (FUEL[0] + FUEL[1] + FUEL[2] + FUEL[3]);
  const hungry = foodOf(nb) < need && nb.last.fed < 0.98;
  const woodPlenty = hungry ? fuelYear : fuelYear * 3 + 120;
  // firewood is fetched first, like field work: hands for the coming season's fire and a little over
  const woodRate = WORK_RATE.wood * WORK_SEASON.wood[season] * woodReach(nb) * toolX;
  const fireH = take(Math.max(0, fuelYear / 2 - S.wood) / woodRate);
  const woodH = fireH + (S.wood < woodPlenty ? take(Math.max(0, H * L.wood - fireH)) : 0);
  const quarryH = hungry ? 0 : take(H * L.quarry);
  const craftH = hungry ? 0 : take(H * L.crafts);

  // 5. Production. Fields.
  let reapCover = 0;
  if (season === 0) {
    nb.sown = Math.min(tiles, bySeed, Math.floor(fieldH / SOW_HANDS + 1e-9));
    S.grain -= nb.sown * SEED_PER_FIELD;
  } else if (season === 2) reapCover = fieldWant ? fieldH / fieldWant : 0;

  // Herd and flock: milk spring to autumn, wool in summer, the cull in autumn, strays in an untended winter.
  const care = herdWant > 0 ? Math.min(1, herdH / herdWant) : 0;
  S.milk += (nb.herd * HERD_MILK[season] + nb.flock * FLOCK_MILK[season]) * care;
  if (season === 1) { const w = (nb.herd + nb.flock) * 0.5 * care; S.wool += w; nb.yr.wool += w; }
  if (season === 2) {
    const kh = Math.max(0, Math.round(nb.herd - Math.min(nb.herd, Math.round(herdCap * 0.8))));
    const kf = Math.max(0, Math.round(nb.flock - Math.min(nb.flock, Math.round(flockCap * 0.8))));
    nb.herd -= kh; nb.flock -= kf;
    S.meat += kh * HERD_MEAT + kf * FLOCK_MEAT; S.hides += kh + kf; nb.yr.hides += kh + kf;
  }
  if (season === 3 && care < 1) {
    nb.herd = Math.max(0, nb.herd - binom(nb, Math.round(nb.herd), 0.1));
    nb.flock = Math.max(0, nb.flock - binom(nb, Math.round(nb.flock), 0.15 * (1 - care)));
  }

  // Woodland folk hunt as they go: deer and boar from the woods they work, hides they live by (plan: wood, hides +).
  if (nb.kind === 'wood' && woodH > 0) { const hh = woodH * HUNT_HIDES * Math.min(1, nb.woods / 200); S.hides += hh; nb.yr.hides += hh; }

  // Fishing.
  if (boatH > 0) S.fish += Math.min(boatH * FISH_RATE, nb.fishMax ?? Infinity) * FISH[season] * (0.8 + rand(nb) * 0.4);

  // Workshops, counted not built: a tannery and a weaving shed at 60 folk, a smithy at 120.
  // They rest when two years of clothing are in hand.
  let crafts = craftH;
  const clothFull = S.leather + S.cloth + S.clothing > folk * CLOTH_WEAR * 4 * 2;
  const spare = () => Math.max(0, S.wood - fuelYear);
  if (folk >= SMITHY_AT && crafts > 0) {
    const sf = SHOP_SEASON.smithy[season];
    const h = eff(Math.min(crafts, SHOP_CREW.smithy * 2), SHOP_CREW.smithy); crafts -= Math.min(crafts, SHOP_CREW.smithy * 2);
    const held = S.tools + (S.coppertools * 3 + S.irontools * 4) / 2;
    const plain = Math.max(0, Math.min(toolNeed * 3 - held, h * 4 * sf, spare(), S.stone));
    S.wood -= plain; S.stone -= plain; S.tools += plain;
    const iron = nb.madeCu >= BLOOM_AFTER;
    const want = (iron ? Math.floor(S.ironore / 2) * 4 : 0) + Math.floor(S.copper / 2) * 2;
    const coal = Math.max(0, Math.min(h * 4 * sf - plain, spare() / 3, want - S.charcoal));
    S.wood -= coal * 3; S.charcoal += coal;
    if (iron) {
      const fe = Math.floor(Math.min(S.ironore / 2, S.charcoal / 4));
      if (fe > 0) { S.ironore -= fe * 2; S.charcoal -= fe * 4; S.irontools += fe; }
    }
    // two of ore and two of charcoal give one copper tool, while iron tools do not cover the need
    const cu = S.irontools * 4 >= toolNeed * 6 ? 0 : Math.floor(Math.min(S.copper, S.charcoal) / 2);
    if (cu > 0) { S.copper -= cu * 2; S.charcoal -= cu * 2; S.coppertools += cu; nb.madeCu += cu; }
  }
  if (folk >= SHOPS_AT && crafts > 0 && !clothFull) {
    const hw = Math.min(crafts, SHOP_CREW.weaver); crafts -= hw;
    const n = Math.min(S.wool / 2, eff(hw, SHOP_CREW.weaver) * 1.5 * SHOP_SEASON.weaver[season]);
    S.wool -= n * 2; S.cloth += n;
    const ht = Math.min(crafts, SHOP_CREW.tannery); crafts -= ht;
    const m = Math.min(S.hides, eff(ht, SHOP_CREW.tannery) * 2 * SHOP_SEASON.tannery[season]);
    S.hides -= m; S.leather += m;
  }
  hands += crafts;  // craft hands with no work go foraging

  // Wood by felling: the woods shrink a tile for every WOOD_PER_TILE cut.
  if (woodH > 0) {
    const got = woodH * woodRate;
    S.wood += got; nb.yr.wood += got;
    if (nb.woods > 0) nb.cut += got;   // with no standing woods it is scrub, hedges and driftwood: nothing felled
    while (nb.cut >= WOOD_PER_TILE && nb.woods > 0) { nb.cut -= WOOD_PER_TILE; nb.woods--; nb.felled.push(year); }
  }

  // Stone, clay and ore from the deposits in reach, which wear thin (stone near endless).
  let qh = quarryH;
  for (const [dep, work, store, full] of QUARRY) {
    if (qh <= 0) break;
    const left = nb.deposits[dep] || 0;
    if (left <= 0.01 || S[store] >= full) continue;
    if ((dep === 'bogiron' || dep === 'ironrock') && nb.madeCu < BLOOM_AFTER) continue;
    if (dep === 'copper' && folk < SMITHY_AT && S.copper >= 20) continue;
    const h = Math.min(qh, 6); qh -= h;
    const wear = dep === 'stone' ? 1 : Math.sqrt(left / Math.max(1, nb.deposits0[dep]));
    const ore = store === 'copper' || store === 'ironore';
    const got = Math.min(left, eff(h, ore ? 3 : 6) * WORK_RATE[work] * WORK_SEASON[work][season] * wear * (ore ? 1 : toolX));
    nb.deposits[dep] = left - got; S[store] += got;
  }
  hands += qh;

  // Clothing for a year's wear: cloth, then leather, then made at home, wastefully. Tools whittled at home.
  {
    let want = Math.max(0, folk * CLOTH_WEAR * 4 - S.clothing);
    for (const [k, raw, per] of [['cloth', 'wool', HOME_WOOL], ['leather', 'hides', HOME_HIDES]]) {
      const n = Math.min(want, S[k]); S[k] -= n; S.clothing += n; want -= n;
      const m = Math.min(want, S[raw] / per, HOME_RATE * folk);
      S[raw] -= m * per; S.clothing += m; want -= m;
    }
    const m = Math.max(0, Math.min(toolNeed - S.tools - (S.coppertools * 3 + S.irontools * 4) / 2, toolNeed * HOME_TOOLS / 2, (S.wood - folk * FUEL[3]) * 2));
    S.wood -= m / 2; S.tools += m;
  }

  // Foraging with the idle hands.
  const wd = Math.max(10, nb.woods);
  const fh = hands;
  const wild = wd * 0.09 * FORAGE[season] * (1 - Math.exp(-fh / (wd * 0.04)));
  S.wild += wild; S.hides += wild * FORAGE_HIDES; nb.yr.hides += wild * FORAGE_HIDES;

  // Harvest.
  if (season === 2 && nb.sown) {
    const h = Math.round(nb.sown * FIELD_YIELD * climateX(nb.climate).grain * nb.weather * reapCover * toolX * (0.9 + rand(nb) * 0.2));
    S.grain += h; nb.yr.harvest += h;
  }

  // 6. Eating: perishables first, then grain at Careful. A village of 100 or more has a mill and bakehouse.
  let eaten = 0;
  for (const g of ['milk', 'fish', 'meat', 'wild']) { const e = Math.min(S[g], need - eaten); S[g] -= e; eaten += e; }
  const seedBack = season >= 2 ? tiles * SEED_PER_FIELD : 0;
  const ration = foodOf(nb) > need * 4 ? 2 : RATION;
  const want = Math.max(0, need * RATION_SHARE[ration] - eaten);
  const worth = folk >= BREAD_AT ? 1 : POTTAGE;
  const grain = Math.min(want / worth, Math.max(0, S.grain - seedBack));
  S.grain -= grain; eaten += grain * worth;
  const fed = need ? Math.min(1, eaten / need) : 1;
  nb.last.fed = fed;
  nb.hungry = fed < 0.75 && foodOf(nb) < need;
  if (fed < SHORT_FED) nb.yr.short = true;

  // Spoiling (about half the food kept in pots).
  for (const k of GOODS) {
    let keep = k === 'grain' ? KEEP[k] : KEEP[k] + (0.9 - KEEP[k]) * 0.5 * POT_SHARE;
    if (k !== 'grain' && k !== 'wild') keep += (1 - keep) * climateX(nb.climate).keepCold;   // dried in the cold
    S[k] = Math.max(0, S[k] * keep);
  }

  // Clothing wears out.
  const clothNeed = folk * CLOTH_WEAR, worn = Math.min(S.clothing, clothNeed);
  S.clothing -= worn;
  nb.worn = nb.worn.slice(-3).concat(clothNeed > 0 ? worn / clothNeed : 1);
  const clad = nb.clad = nb.worn.reduce((a, v) => a + v, 0) / nb.worn.length;

  // Firewood: cooking first, then warmth.
  const cookNeed = folk * COOK, heatNeed = folk * HEAT[season] * (1 - 0.25 * clad);
  const cooked = Math.min(cookNeed, S.wood); S.wood -= cooked;
  const warmed = Math.min(heatNeed, S.wood); S.wood -= warmed;
  const raw = cookNeed > 0 ? (cookNeed - cooked) / cookNeed : 0;
  const cold = heatNeed > 0 ? (heatNeed - warmed) / heatNeed : 0;

  // Births (as ours, at ration Careful).
  const lean = 1 - (2 - ration) * 0.08;
  const women = Math.round(b[2] / 2);
  const room = nb.houses * HOUSE_ROOM;
  const plenty = fed >= 1 && foodOf(nb) > need * 4 && room > folk && cold === 0 && S.wood >= folk * FUEL[3] && clad >= 0.7 ? GROWTH.plenty : 1;
  const crowded = Math.max(0.3, Math.min(1, room * 1.1 / Math.max(1, folk)));
  nb.chill = nb.chill * 0.75 + cold * 0.25;
  const hardship = (1 - GROWTH.chill * nb.chill) * (1 - GROWTH.rags * (1 - clad));
  const births = binom(nb, women, GROWTH.birth * Math.pow(fed, GROWTH.fedPow) * lean * plenty * crowded * hardship);
  const childbirth = binom(nb, births, 0.012);
  b[0] += births;

  // Deaths: age, childbirth, sickness, hunger, cold; then outbreaks.
  let deaths = childbirth;
  b[2] = Math.max(0, b[2] - childbirth);
  const winter = season === 3 ? 1.25 : 0.92;
  const hungerX = (1 - fed) * 8 + Math.max(0, 0.6 - fed) * 20;
  for (let i = 0; i < 5; i++) {
    const p = perSeason(DEATH_YEAR[i]) * winter;
    const base = binom(nb, b[i], p); b[i] -= base;
    const starve = binom(nb, b[i], Math.min(0.5, p * hungerX + (fed < 0.7 ? (0.7 - fed) * 0.15 : 0))); b[i] -= starve;
    deaths += base + starve;
    const chill = cold > 0 ? cold * COLD_DEATH[season] * (1.6 - 0.8 * clad) : season === 3 ? COLD_DEATH[3] * 0.15 * (1 - clad) : 0;
    if (chill > 0) { const c = binom(nb, b[i], Math.min(0.3, chill * (i === 0 || i === 4 ? 2 : 1))); b[i] -= c; deaths += c; }
  }
  const crowd = Math.max(0, folk / Math.max(20, room * 2) - 0.6);
  if (rand(nb) < 0.025 + crowd * 0.08 + (1 - fed) * 0.2 + (2 - ration) * 0.01 + raw * 0.12) {
    const k = 0.02 + rand(nb) * 0.04;
    for (let i = 0; i < 5; i++) { const d = binom(nb, b[i], k * (i === 0 || i === 4 ? 1.8 : 1)); b[i] -= d; deaths += d; }
  }

  // 7. Growth: new houses in spring and summer when crowded, from wood to spare.
  if (season <= 1) {
    const keep = roughFolk(nb) * (FUEL[2] + FUEL[3]) * 1.5;
    for (let k = 0; k < 2 && roughFolk(nb) > nb.houses * HOUSE_ROOM * 0.85 && S.wood - keep >= HOUSE_WOOD; k++) { S.wood -= HOUSE_WOOD; nb.houses++; }
  }
  // a new field broken in autumn when food ran short two years in five and hands stood idle
  if (season === 2 && nb.short.filter(Boolean).length >= 2 && fh >= PLOT_TILES * SOW_HANDS && nb.acres < (nb.acresMax ?? Math.max(2, nb.acres0) * ACRES_MAX)
    && (nb.acresMax == null || year - (nb.fieldYear ?? -99) >= FIELD_GAP)) {
    nb.acres++; nb.short = []; nb.fieldYear = year;
  }

  // Ageing.
  const moves = [];
  for (let i = 0; i < 4; i++) moves.push(binom(nb, b[i], 1 / (BAND_YEARS[i] * 4)));
  for (let i = 0; i < 4; i++) { b[i] -= moves[i]; b[i + 1] += moves[i]; }

  nb.last.births = births; nb.last.deaths = deaths;
  nb.yr.births += births; nb.yr.deaths += deaths; nb.yr.fed += fed / 4;

  // 8. The year's end. (Asking for help and trade are done elsewhere.)
  if (season === 3) {
    nb.short = nb.short.slice(-4).concat(nb.yr.short);
    nb.history.push({ year, folk: roughFolk(nb), grain: Math.round(S.grain) });
    if (nb.history.length > 100) nb.history.shift();
    nb.lastYear = nb.yr; nb.yr = blank();
  }
  if (roughFolk(nb) <= 0) nb.dead = true;
}

// Default neighbours for old saves with no region site (plan section 2, starting numbers per kind).
const SPLIT = [0.12, 0.18, 0.4, 0.2, 0.1];
function kindStart(kind, folk, acres, herd, flock, woods, pasture, deposits, leaning, extra = {}) {
  const bands = SPLIT.map(p => Math.round(folk * p));
  const need = bands.reduce((a, n, i) => a + n * NEED[i], 0);
  const food = need * 2;  // half a year of food
  const store = { grain: Math.round(food * (kind === 'fish' ? 0.3 : 0.7)), fish: kind === 'fish' ? Math.round(food * 0.5) : 0,
    meat: Math.round(herd * 0.8), milk: 0, wild: Math.round(food * 0.1),
    wood: Math.round(folk * (FUEL[0] + FUEL[1] + FUEL[2] + FUEL[3])), hides: 10, wool: Math.round(flock * 0.3), ...extra };
  return { kind, bands, acres, herd, flock, woods, pasture, deposits: { stone: 0, clay: 0, copper: 0, bogiron: 0, ironrock: 0, ...deposits },
    store, leaning, houses: Math.ceil(folk / 5), way: kind === 'fish' ? 'sea' : 'road' };
}
// (made when first asked for: sim.js imports this file, so its numbers are not ready while this one loads)
let kinds = null;
export const roughKinds = () => kinds || (kinds = {
  hill: kindStart('hill', 60, 4, 30, 120, 120, 600, { stone: 4000, copper: 800 },
    { fields: 0.25, herd: 0.4, wood: 0.1, quarry: 0.15, crafts: 0.1 }, { stone: 30, ore: 10 }),
  wood: kindStart('wood', 55, 6, 15, 20, 600, 150, { clay: 1500 },
    { fields: 0.3, herd: 0.1, wood: 0.35, quarry: 0.05, crafts: 0.2 }, { hides: 40, clay: 20 }),
  farm: kindStart('farm', 70, 9, 25, 40, 150, 400, { clay: 1000, stone: 1000 },
    { fields: 0.5, herd: 0.15, wood: 0.15, quarry: 0.05, crafts: 0.15 }, { stone: 30, clay: 20 }),
  fish: kindStart('fish', 50, 2, 8, 10, 150, 120, {},
    { fields: 0.15, herd: 0.1, wood: 0.15, quarry: 0.05, crafts: 0.15, boats: 0.4 }),
});
