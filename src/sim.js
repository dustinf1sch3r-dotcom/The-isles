// The settlement's life, one season at a time. Pure logic: no DOM, no three.js; runs under node.
//
// Folk are counted in age bands, never one by one: 0-4, 5-14, 15-39, 40-59, 60+.
// Goods live in each settlement's `store`; one measure feeds one grown person for one season.
//   grain - from the fields, reaped in autumn; keeps well
//   fish  - from the dock; spoils fast
//   meat  - beasts slaughtered in autumn; spoils fast
//   milk  - from the herd in spring and summer; spoils fast
//   wild  - foraged in the woods; spoils fast
// Trade (to come) will move `store` entries between settlements; nothing here assumes there is only one.
//
// All chance comes from a mulberry32 counter kept in state.rng, so a saved game resumes the same way.

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const RATIONS = ['Lean', 'Careful', 'Full'];
export const RATION_SHARE = [0.75, 0.9, 1.0];
export const GOODS = ['grain', 'fish', 'meat', 'milk', 'wild'];
export const BAND_NAMES = ['Babes', 'Children', 'Grown', 'Older', 'Elders'];

const NEED = [0.5, 0.8, 1, 1, 0.8];
const LABOUR = [0, 0.3, 1, 1, 0.3];
const BAND_YEARS = [5, 10, 25, 20];
const DEATH_YEAR = [0.07, 0.01, 0.01, 0.025, 0.11];
const SEED_PER_FIELD = 3;
const FIELD_YIELD = 24;
const SOW_HANDS = 2, TEND_HANDS = 0.5, REAP_HANDS = 2;
const DOCK_HANDS = 12;
const FISH = [1.0, 1.5, 1.0, 0.35];
const FORAGE = [0.35, 1.0, 1.2, 0.15];
const KEEP = { grain: 0.97, fish: 0.25, meat: 0.35, milk: 0.1, wild: 0.3 };
const FIELD_RADIUS = 26; // tiles from the village centre
const BIRTH_SEASON = 0.08; // per woman 15-39 per season, when well fed

// --- seeded chance kept in state ---
function rand(s) {
  let a = s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function binom(s, n, p) {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  if (n < 40) { let k = 0; for (let i = 0; i < n; i++) if (rand(s) < p) k++; return k; }
  // normal approximation with Box-Muller
  const u = Math.max(1e-9, rand(s)), v = rand(s);
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.max(0, Math.min(n, Math.round(n * p + z * Math.sqrt(n * p * (1 - p)))));
}
const perSeason = y => 1 - Math.pow(1 - y, 0.25);

export const folkOf = st => st.bands.reduce((a, b) => a + b, 0);
export const needOf = st => st.bands.reduce((a, n, i) => a + n * NEED[i], 0);
export const storeTotal = st => GOODS.reduce((a, g) => a + st.store[g], 0);

// Starting fields: small patches of the nearest farmable tiles outside the houses.
export function startFields(world, count = 6) {
  const { N, TILE, farmable } = world;
  const vx = world.village.x / TILE, vy = world.village.y / TILE, minD = world.village.r / TILE + 2;
  const cand = [];
  for (let i = 0; i < N * N; i++) {
    if (!farmable[i]) continue;
    const d = Math.hypot(i % N + 0.5 - vx, Math.floor(i / N) + 0.5 - vy);
    if (d >= minD) cand.push([d, i]);
  }
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const taken = new Set(), out = [];
  for (const [, seedTile] of cand) {
    if (out.length >= count) break;
    if (taken.has(seedTile)) continue;
    const sx = seedTile % N, sy = Math.floor(seedTile / N);
    // a 2x2 or so patch around the seed tile
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) {
      if (out.length >= count) break;
      const j = (sy + dy) * N + sx + dx;
      if (farmable[j] && !taken.has(j)) { taken.add(j); out.push(j); }
      if (out.length % 4 === 0) break;
    }
  }
  return out.sort((a, b) => a - b);
}

export function canFarm(state, world, tile) {
  const st = state.settlements[0], N = world.N;
  if (!world.farmable[tile]) return false;
  return Math.hypot(tile % N + 0.5 - st.x / world.TILE, Math.floor(tile / N) + 0.5 - st.y / world.TILE) <= FIELD_RADIUS;
}

export function newSim(seed, world) {
  const { N, TILE } = world;
  const vx = world.village.x / TILE, vy = world.village.y / TILE;
  let woods = 0, pasture = 0;
  for (let i = 0; i < N * N; i++) {
    const d = Math.hypot(i % N + 0.5 - vx, Math.floor(i / N) + 0.5 - vy);
    if (d > 20) continue;
    if (world.tiles[i] === 2) woods++;
    else if (world.tiles[i] === 0) pasture++;
  }
  const fields = startFields(world);
  const st = {
    name: 'The village', x: world.village.x, y: world.village.y,
    bands: [9, 14, 25, 14, 8],
    store: { grain: 180, fish: 0, meat: 0, milk: 0, wild: 0 },
    herd: 30, woods, pasture, dock: !!world.dock,
    houses: world.objects.filter(o => o.type === 'house').length,
    fields, sown: 0, weather: 1,
    last: { births: 0, deaths: { age: 0, childbirth: 0, sickness: 0, hunger: 0 }, harvest: 0, fed: 1 },
    year: blankYear(), lastYear: null,
    history: [],
  };
  return { v: 1, seed, rng: (seed * 2654435761 + 777) >>> 0, year: 1, season: 0, ration: 2, settlements: [st], chronicle: [] };
}

function blankYear() { return { births: 0, deaths: { age: 0, childbirth: 0, sickness: 0, hunger: 0 }, harvest: 0, fed: 0 }; }

function say(state, text) {
  state.chronicle.push({ year: state.year, season: state.season, text });
  if (said) said.push(text);
  if (state.chronicle.length > 60) state.chronicle.splice(0, state.chronicle.length - 60);
}

let said = null;
export function step(state) {
  said = [];
  for (const st of state.settlements) stepSettlement(state, st);
  state.season = (state.season + 1) % 4;
  if (state.season === 0) state.year++;
  const out = said; said = null;
  return out;
}

function stepSettlement(state, st) {
  const s = state, season = s.season, when = `${SEASONS[season]}, year ${s.year}`;
  const b = st.bands;
  const folk = folkOf(st);

  // Weather, once a year in spring.
  if (season === 0) {
    const r = rand(s);
    if (r < 0.1) { st.weather = 0.45 + rand(s) * 0.15; say(s, `${when}. A cold, wet spring. The fields will be thin this year.`); }
    else if (r > 0.92) { st.weather = 1.25 + rand(s) * 0.1; say(s, `${when}. A mild, kind spring. The fields promise well.`); }
    else st.weather = 0.85 + rand(s) * 0.3;
  }

  // Hands to work.
  let hands = b.reduce((a, n, i) => a + n * LABOUR[i], 0);
  const take = want => { const h = Math.min(hands, Math.max(0, want)); hands -= h; return h; };

  // Fields.
  let reapCover = 0;
  if (season === 0) {
    const bySeed = Math.floor(st.store.grain / SEED_PER_FIELD);
    const byHands = Math.floor(hands / SOW_HANDS);
    st.sown = Math.min(st.fields.length, bySeed, byHands);
    st.store.grain -= st.sown * SEED_PER_FIELD;
    take(st.sown * SOW_HANDS);
    if (st.sown < st.fields.length) say(s, `${when}. Only ${st.sown} of ${st.fields.length} fields could be sown.`);
  } else if (season === 1) take(st.sown * TEND_HANDS);
  else if (season === 2) {
    const want = st.sown * REAP_HANDS;
    reapCover = want ? take(want) / want : 0;
  }

  // Herd: grows in spring toward what the pasture bears.
  const cap = Math.max(4, (st.pasture - st.fields.length) * 0.05);
  if (season === 0) st.herd = Math.min(cap * 1.15, st.herd + binom(s, Math.round(st.herd), 0.3));
  const herdHands = take(st.herd / 12);
  const herdCare = st.herd ? Math.min(1, herdHands / (st.herd / 12)) : 0;
  if (season <= 1) st.store.milk += st.herd * 0.3 * herdCare;
  if (season === 2) {
    const keep = Math.min(st.herd, Math.round(cap * 0.8));
    const kill = Math.max(0, Math.round(st.herd - keep));
    st.herd -= kill;
    st.store.meat += kill * 3;
  }
  if (season === 3 && herdCare < 1) st.herd = Math.max(0, st.herd - binom(s, Math.round(st.herd), 0.1));

  // Fishing.
  if (st.dock) st.store.fish += take(DOCK_HANDS) * FISH[season] * (0.8 + rand(s) * 0.4);

  // Foraging, with diminishing returns on the woods near home.
  const wood = Math.max(10, st.woods);
  const fh = take(hands);
  st.store.wild += wood * 0.09 * FORAGE[season] * (1 - Math.exp(-fh / (wood * 0.04)));

  // Harvest.
  if (season === 2) {
    const h = Math.round(st.sown * FIELD_YIELD * st.weather * reapCover * (0.9 + rand(s) * 0.2));
    st.store.grain += h;
    st.last.harvest = h; st.year.harvest += h;
    say(s, `${when}. The harvest is in: ${h} measures of grain.`);
  }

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
  let g = Math.min(want, Math.max(0, st.store.grain - seedBack));
  st.store.grain -= g; eaten += g;
  const fed = need ? Math.min(1, eaten / need) : 1;
  st.last.fed = fed;

  // Spoiling.
  for (const k of GOODS) st.store[k] = Math.max(0, st.store[k] * KEEP[k]);

  // Births.
  const lean = 1 - (2 - s.ration) * 0.08;
  const women = Math.round(b[2] / 2);
  const births = binom(s, women, BIRTH_SEASON * Math.pow(fed, 3) * lean);
  const childbirth = binom(s, births, 0.012);
  b[0] += births;

  // Deaths.
  const deaths = { age: 0, childbirth, sickness: 0, hunger: 0 };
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
  }
  // Outbreaks of sickness, likelier when crowded or hungry.
  const crowd = Math.max(0, folk / Math.max(20, st.houses * 4.5) - 0.6);
  if (rand(s) < 0.025 + crowd * 0.15 + (1 - fed) * 0.2 + (2 - s.ration) * 0.01) {
    const k = 0.02 + rand(s) * 0.04;
    let dead = 0;
    for (let i = 0; i < 5; i++) { const d = binom(s, b[i], k * (i === 0 || i === 4 ? 1.8 : 1)); b[i] -= d; dead += d; }
    deaths.sickness += dead;
    if (dead) say(s, `${when}. Fever came; ${dead} were buried.`);
  }
  if (deaths.hunger >= 2) say(s, `${when}. ${season === 3 ? 'A hard winter' : 'Lean days'}. ${deaths.hunger} died of hunger.`);

  // Ageing.
  const moves = [];
  for (let i = 0; i < 4; i++) moves.push(binom(s, b[i], 1 / (BAND_YEARS[i] * 4)));
  for (let i = 0; i < 4; i++) { b[i] -= moves[i]; b[i + 1] += moves[i]; }

  st.last.births = births; st.last.deaths = deaths;
  const y = st.year;
  y.births += births; for (const k in deaths) y.deaths[k] += deaths[k]; y.fed += fed / 4;

  if (season === 3) {
    st.history.push({ year: s.year, folk: folkOf(st), births: y.births, deaths: Object.values(y.deaths).reduce((a, c) => a + c, 0), grain: Math.round(st.store.grain) });
    if (st.history.length > 200) st.history.shift();
    st.lastYear = y; st.year = blankYear();
    if (folkOf(st) === 0) say(s, `Year ${s.year}. The village stands empty.`);
  }
}

// Fields: add or remove one. Returns true if changed.
export function toggleField(state, world, tile) {
  const st = state.settlements[0];
  const i = st.fields.indexOf(tile);
  if (i >= 0) { st.fields.splice(i, 1); return true; }
  if (!canFarm(state, world, tile)) return false;
  st.fields.push(tile);
  return true;
}
