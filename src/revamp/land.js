// Land (revamp phase 3, Dustin 2026-12-04): fields are common land until bought. No DOM; runs under node.
// Every field laid out starts common and any farming family may work it. The headman (from the treasury) or a wealthy
// family may buy a common field for about FIELD_PRICE_YEARS years of its yield; the families who then work it are
// sharecroppers and give the owner SHARE of what they reap there. Farming families go to their own fields first, then
// common ones, then other owners' fields; hands with no room on any field reap half (scraps of ground, gleaning).
// state.fields: [{ id, soil, owner: null | family id | 'headman', hands: { familyId: n } }]. On the map a field is a
// plot (sim.js st.plots, by id; main.js `syncFields`); headless the tribe keeps as many fields as its farmers need.
import { has, give, take, worthOf, handsOf, familyById, headmanFamily, folkOf, EAT } from './families.js';

export const FIELD_HANDS = 4;            // hands the usual field (12 acres) takes; more reap half
export const ACRES_A_HAND = 3;           // fields come in any size (Dustin 2026-12-04): a hand for every 3 acres
export const handsFor = fl => Math.max(1, Math.round((fl.acres ?? FIELD_HANDS * ACRES_A_HAND) / ACRES_A_HAND));
export const FIELD_WHEAT = 12;           // a hand's grain a year on fair ground (PROFS.farmer, autumn)
export const FIELD_PRICE_YEARS = 4;      // a field costs about four years of what it bears
export const SHARE = 0.5;                // the owner's share of what sharecroppers reap
export const SHARECROP_GLOOM = 5;        // a sharecropping family is this much less happy
export const COMMON_LOW = 1 / 3;         // under this share of common fields, families with no land grumble
export const LANDLESS_GLOOM = 4;
export const OVERFLOW = 0.5;             // what a hand with no room on a field reaps
export const BUY_SPARE = 1.25;           // a wealthy family buys with this many prices to spare beyond two seasons of food

export const fieldYear = fl => handsFor(fl) * FIELD_WHEAT * (fl.soil ?? 1);
export const fieldPrice = (state, fl) => Math.round(FIELD_PRICE_YEARS * fieldYear(fl) * worthOf(state, 'wheat:1'));
export const commonShare = state => (state.fields?.length ? state.fields.filter(f => f.owner == null).length / state.fields.length : 1);
export const fieldsOf = (state, owner) => (state.fields || []).filter(fl => fl.owner === owner);
export function ownerName(state, fl) {
  if (fl.owner == null) return null;
  if (fl.owner === 'headman') return 'the headman';
  const f = familyById(state, fl.owner);
  return f ? `${f.head.name}'s family` : null;
}

// The map's fields: plots [{ id, soil }]. The fields the tribe starts with are common; every field laid after is the
// headman's own (Dustin 2026-12-04), worked by sharecroppers who give him half. A plot taken up goes with its owner's claim.
export function syncFields(state, plots) {
  const was = new Map((state.fields || []).map(fl => [String(fl.id), fl]));
  state.fields = plots.map(p => {
    const o = was.get(String(p.id));
    return o ? Object.assign(o, { soil: p.soil ?? 1, acres: p.acres }) : { id: p.id, soil: p.soil ?? 1, acres: p.acres, owner: state.mapFields ? 'headman' : null, hands: {} };
  });
  state.mapFields = true;
}
// Headless (no map): as many fair fields as the farmers need, never fewer than there were.
function autoFields(state) {
  if (state.mapFields) return;
  state.fields ||= [];
  const hands = state.families.filter(f => f.prof === 'farmer').reduce((a, f) => a + handsOf(f), 0);
  while (state.fields.length < Math.ceil(hands / FIELD_HANDS)) state.fields.push({ id: 'h' + state.fields.length, soil: 1, owner: null, hands: {} });
}

// Who works where: each farming family's hands go to its own fields, then common ones, then others' (sharecropping).
export function assignFields(state) {
  autoFields(state);
  const fields = state.fields;
  for (const fl of fields) fl.hands = {};
  const room = fl => handsFor(fl) - Object.values(fl.hands).reduce((a, n) => a + n, 0);
  const farmers = state.families.filter(f => f.prof === 'farmer');
  const left = new Map(farmers.map(f => [f, handsOf(f)]));
  const put = (f, list) => {
    for (const fl of list) {
      const n = Math.min(left.get(f), room(fl));
      if (n > 0) { fl.hands[f.id] = (fl.hands[f.id] || 0) + n; left.set(f, left.get(f) - n); }
    }
  };
  const ownerKey = f => (f.id === state.headman ? [f.id, 'headman'] : [f.id]);
  for (const f of farmers) put(f, fields.filter(fl => ownerKey(f).includes(fl.owner)));
  // common ground: biggest families last, so a small family is not crowded out
  const bySize = [...farmers].sort((a, b) => handsOf(a) - handsOf(b));
  for (const f of bySize) put(f, fields.filter(fl => fl.owner == null));
  for (const f of bySize) put(f, fields.filter(fl => fl.owner != null));
  for (const f of farmers) {
    const on = fields.filter(fl => fl.hands[f.id]);
    f.land = { fields: on.length, crop: on.filter(fl => fl.owner != null && !ownerKey(f).includes(fl.owner)).reduce((a, fl) => a + fl.hands[f.id], 0),
      off: left.get(f) };
  }
  for (const f of state.families) if (f.prof !== 'farmer') f.land = null;
}

// A farming family's grain this season, as made by yieldOf, spread over the fields it works: soil raises or lowers
// each field's share, hands with no room reap OVERFLOW, and sharecroppers hand SHARE to the owner.
// A field is worth what it brought in last year (Dustin 2026-12-04): a field no one works is worth nothing.
export const fieldWorth = (state, fl) => (fl.yrAt === state.year ? fl.last || 0 : fl.yrAt === state.year - 1 ? fl.yr || 0 : 0) * worthOf(state, 'wheat:1');
export function reapFields(state, f, grain) {
  const hands = handsOf(f);
  if (!(grain > 0) || !hands || !state.fields) return grain;
  const per = grain / hands;
  let kept = (f.land?.off || 0) * per * OVERFLOW;
  for (const fl of state.fields) {
    const n = fl.hands[f.id]; if (!n) continue;
    const got = n * per * (fl.soil ?? 1);
    // the field's harvest by year: fl.last is last year's whole (its worth, Dustin 2026-12-04), fl.yr this year's so far
    if (fl.yrAt !== state.year) { fl.last = fl.yrAt === state.year - 1 ? fl.yr || 0 : 0; fl.yr = 0; fl.yrAt = state.year; }
    fl.yr += got;
    const mine = fl.owner == null || fl.owner === f.id || (fl.owner === 'headman' && f.id === state.headman);
    if (mine) { kept += got; continue; }
    const due = got * SHARE;
    kept += got - due;
    if (fl.owner === 'headman') give(state.treasury, 'wheat:1', due);
    else { const o = familyById(state, fl.owner); if (o) give(o, 'wheat:1', due); else kept += due; }
    fl.reaped = (fl.reaped || 0) + got;
  }
  return kept;
}

// What a family can spend: grain beyond two seasons' food, and goods beyond what it keeps for its own use.
const KEEP = { 'wheat:1': f => folkOf(f) * EAT * 2, wood: f => folkOf(f) * 2, 'clothing:1': f => folkOf(f), 'tools:1': f => handsOf(f), 'pottery:1': f => folkOf(f) * 0.2 };
const SELLS = ['wheat:1', 'pottery:1', 'pottery:2', 'hides', 'tools:1', 'clothing:1', 'wool', 'wood'];
const spareOf = (f, g) => Math.max(0, has(f, g) - (KEEP[g] ? KEEP[g](f) : 0));
const payOrder = f => SELLS.filter(g => spareOf(f, g) > 0);
export const spareWorth = (state, f) => payOrder(f).reduce((a, g) => a + spareOf(f, g) * worthOf(state, g), 0);

// Buying: who is 'headman' (pays from the treasury) or a family. Returns the price paid, or 0.
export function buyField(state, fl, who) {
  if (!fl || fl.owner != null) return 0;
  const price = fieldPrice(state, fl);
  if (who === 'headman') {
    if (has(state.treasury, 'wheat:1') < price) return 0;
    take(state.treasury, 'wheat:1', price);
  } else {
    // a family pays in grain, and makes up the rest in goods at their worth (what it keeps to live on is not touched)
    if (spareWorth(state, who) < price) return 0;
    let left = price;
    for (const g of payOrder(who)) {
      if (left <= 0) break;
      const w = worthOf(state, g), q = Math.min(spareOf(who, g), left / w);
      if (q > 0) { take(who, g, q); left -= q * w; }
    }
  }
  fl.owner = who === 'headman' ? 'headman' : who.id;
  return price;
}
// The best common field for the money: most grain a year for the price is the same everywhere, so the best soil.
export const bestCommon = state => (state.fields || []).filter(fl => fl.owner == null).sort((a, b) => (b.soil ?? 1) - (a.soil ?? 1) || handsFor(b) - handsFor(a))[0] || null;
// The biggest common field a purse of this worth can buy (the best soil among the same size), or null.
export const biggestFor = (state, worth) => (state.fields || []).filter(fl => fl.owner == null && fieldPrice(state, fl) <= worth)
  .sort((a, b) => handsFor(b) - handsFor(a) || (b.soil ?? 1) - (a.soil ?? 1))[0] || null;

// Each autumn, after the harvest: wealthy families with BUY_SPARE prices to spare (grain and goods beyond their own use) buy one.
export function familiesBuy(state, note) {
  // a field whose owning family is gone (died out, left with its clan) goes back to common land
  for (const fl of state.fields || []) if (fl.owner != null && fl.owner !== 'headman' && !familyById(state, fl.owner)) fl.owner = null;
  for (const f of [...state.families].sort((a, b) => has(b, 'wheat:1') - has(a, 'wheat:1'))) {
    if (f.cls < 2 || f.id === state.headman) continue;
    if (!bestCommon(state)) return;
    const fl = biggestFor(state, spareWorth(state, f) / BUY_SPARE); if (!fl) continue;
    const was = commonShare(state);
    if (buyField(state, fl, f)) {
      note(`${f.head.name}'s family has bought a field. Those who work it now give them half the crop.`);
      if (was >= COMMON_LOW && commonShare(state) < COMMON_LOW) note('Little common land is left, and the landless grumble.');
    }
  }
}

// What land does to a family's mood: sharecropping, and the common land nearly gone for those who hold none.
export function landMood(state, f) {
  let h = 0;
  if (f.land && f.land.crop > 0 && f.land.crop * 2 >= handsOf(f)) { h -= SHARECROP_GLOOM; f.why.push('sharecropping'); }
  if (state.fields?.length && commonShare(state) < COMMON_LOW && !fieldsOf(state, f.id).length && !(f.id === state.headman)) { h -= LANDLESS_GLOOM; f.why.push('common land taken'); }
  return h;
}
export const headmanOwns = state => fieldsOf(state, 'headman').length + (headmanFamily(state) ? fieldsOf(state, state.headman).length : 0);

// ---- how many hands the land round home feeds at each land work (Dustin 2026-12-04) ----
// From the home map: farmers one hand per PLOUGH_TILES 3 tiles of ploughable ground (soil weighted, no woods, water,
// crags or moor) within PLOUGH_REACH tiles of the village; herders from moor and the open grass beyond the plough;
// hunters and woodcutters from the woods, fishers from open water (sea, lake) and rivers, all within ROAM tiles.
// A world without soil (the old map) gives null: families.js keeps its fixed LAND numbers.
export const PLOUGH_REACH = 16, ROAM = 24, PLOUGH_TILES = 3, BAND_ROAM = 36;   // a band's herders and hunters range further (Dustin 2026-12-04: bands more mobile)
export const LAND_RATE = { moor: 1 / 6, grass: 1 / 14, woodHunt: 1 / 4, moorHunt: 1 / 40, wood: 1 / 1.5, water: 1 / 8, river: 1 / 10 };
export const LAND_MIN = { farmer: 10, herder: 25, hunter: 10, fisher: 0, woodcutter: 20 };
const SOIL_X = [1, 1.25, 0.75, 0.5];    // homeland.js SOIL_YIELD
export function landLimits(w, kind) {
  if (!w || !w.soil) return null;
  const N = w.N, cx = w.village.x / w.TILE, cy = w.village.y / w.TILE, R = LAND_RATE;
  let plough = 0, ring = 0, moor = 0, wood = 0, water = 0, river = 0, wide = 0, wideMoor = 0, wideWood = 0;
  const far = kind === 'band' ? BAND_ROAM : ROAM;
  for (let i = 0; i < N * N; i++) {
    const d2 = (i % N + 0.5 - cx) ** 2 + (Math.floor(i / N) + 0.5 - cy) ** 2; if (d2 > far * far) continue;
    const t = w.tiles[i];
    if (d2 > ROAM * ROAM) { if (t === 2) wideWood++; else if (t !== 1 && !w.rock[i]) { if (w.moor[i]) wideMoor++; else wide++; } continue; }
    if (t === 1) { if (w.wkind[i] === 3) river++; else water++; }
    else if (t === 2) wood++;
    else if (w.rock[i]) continue;
    else if (w.moor[i]) moor++;
    else if (d2 <= PLOUGH_REACH * PLOUGH_REACH) plough += SOIL_X[w.soil[i]] ?? 1;
    else ring++;
  }
  const n = (v, p) => Math.max(LAND_MIN[p], Math.round(v));
  return { farmer: n(plough / PLOUGH_TILES, 'farmer'), herder: n((moor + wideMoor) * R.moor + (ring + wide) * R.grass, 'herder'),
    hunter: n((wood + wideWood) * R.woodHunt + (moor + wideMoor) * R.moorHunt, 'hunter'), fisher: n(water * R.water + river * R.river, 'fisher'),
    woodcutter: n(wood * R.wood, 'woodcutter') };
}

// The same limits for a satellite's spot on the revamp's home region grid (revamp.js buildLand): wk water kind
// (1 sea, 2 lake, 3 river), gr ground (0 plain, 1 woods, 2 moor, 3 wet, 4 crag, 5 sand), N tiles a side, (u, v) the spot.
// Plough ground is plain, wet or sand land within PLOUGH_REACH, weighted by GRID_SOIL; the rest as landLimits.
export const GRID_SOIL = { 0: 1, 3: 0.5, 5: 0.75 };
export function landLimitsGrid({ wk, gr, N }, u, v, kind) {
  const R = LAND_RATE, far = kind === 'band' ? BAND_ROAM : ROAM;
  let plough = 0, ring = 0, moor = 0, wood = 0, water = 0, river = 0, wide = 0, wideMoor = 0, wideWood = 0;
  for (let y = Math.max(0, v - far); y <= Math.min(N - 1, v + far); y++) for (let x = Math.max(0, u - far); x <= Math.min(N - 1, u + far); x++) {
    const d2 = (x - u) ** 2 + (y - v) ** 2; if (d2 > far * far) continue;
    const i = y * N + x, w = wk[i], g = gr[i];
    if (d2 > ROAM * ROAM) { if (w) continue; if (g === 1) wideWood++; else if (g === 2) wideMoor++; else if (g !== 4) wide++; continue; }
    if (w) { if (w === 3) river++; else water++; }
    else if (g === 1) wood++;
    else if (g === 4) continue;
    else if (g === 2) moor++;
    else if (d2 <= PLOUGH_REACH * PLOUGH_REACH) plough += GRID_SOIL[g] ?? 1;
    else ring++;
  }
  const n = (val, p) => Math.max(LAND_MIN[p], Math.round(val));
  return { farmer: n(plough / PLOUGH_TILES, 'farmer'), herder: n((moor + wideMoor) * R.moor + (ring + wide) * R.grass, 'herder'),
    hunter: n((wood + wideWood) * R.woodHunt + (moor + wideMoor) * R.moorHunt, 'hunter'), fisher: n(water * R.water + river * R.river, 'fisher'),
    woodcutter: n(wood * R.wood, 'woodcutter') };
}
