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
// Fields are plots of about a dozen tiles; these figures are per tile of ploughland.
const SEED_PER_FIELD = 0.25;
const FIELD_YIELD = 2;
const SOW_HANDS = 0.17, TEND_HANDS = 0.04, REAP_HANDS = 0.17;
export const PLOT_TILES = 12;
const BAND_BIRTHS = 0.87; // wanderers space their children further apart
const BAND_FOOD = [0.7, 1.0, 1.15, 0.5];
const BAND_K = 80;
const FISH = [1.0, 1.5, 1.0, 0.35];
const FORAGE = [0.35, 1.0, 1.2, 0.15];
const KEEP = { grain: 0.97, fish: 0.25, meat: 0.35, milk: 0.1, wild: 0.3 };
const FIELD_RADIUS = 24; // tiles from the village centre
export const YARD = 6; // tiles round a hamlet's centre kept for huts
const BIRTH_SEASON = 0.087; // per woman 15-39 per season, when well fed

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
export function startFields(world, count = 6) {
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

export function canFarm(state, world, tile) {
  const st = state.settlements[0], N = world.N;
  if (st.kind === 'band' || !world.farmable[tile]) return false;
  const d = Math.hypot(tile % N + 0.5 - st.x / world.TILE, Math.floor(tile / N) + 0.5 - st.y / world.TILE);
  // a hamlet or a new village keeps its yard clear for huts
  if (state.start !== 'farm' && d < YARD) return false;
  return d <= FIELD_RADIUS;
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
  let x = world.dock.x - 3 * TILE, y = world.dock.y - 2.5 * TILE;
  for (let k = 0; k < 20 && world.tiles[Math.floor(y / TILE) * N + Math.floor(x / TILE)] === 1; k++) x -= TILE;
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
  st.x = x; st.y = y; st.woods = a.woods; st.pasture = a.pasture;
}

export function newSim(seed, world, start = 'farm') {
  const base = {
    x: 0, y: 0, woods: 0, pasture: 0, fields: [], plots: [], sown: 0, weather: 1,
    last: { births: 0, deaths: { age: 0, childbirth: 0, sickness: 0, hunger: 0 }, harvest: 0, fed: 1 },
    year: blankYear(), lastYear: null, history: [],
  };
  let st;
  if (start === 'fish') {
    st = { ...base, kind: 'hamlet', name: 'The hamlet', bands: [6, 10, 18, 10, 6],
      store: { grain: 24, fish: 20, meat: 0, milk: 0, wild: 0 }, herd: 8, dockHands: 26, fishRate: 2.0, houses: 50 };
    placeAt(st, world, ...hamletSpot(world));
  } else if (start === 'band') {
    const sites = bandSites(world);
    st = { ...base, kind: 'band', name: 'The band', bands: [4, 7, 13, 8, 3],
      store: { grain: 0, fish: 0, meat: 10, milk: 0, wild: 10 }, herd: 0, dockHands: 0, houses: 40, sites, site: 0, visited: [] };
    let best = 0; sites.forEach((q, i) => { if (q.val > sites[best].val) best = i; });
    st.site = best; st.visited = [best];
    placeAt(st, world, sites[best].x, sites[best].y);
  } else {
    st = { ...base, kind: 'village', name: 'The village', bands: [9, 14, 25, 14, 8],
      store: { grain: 180, fish: 0, meat: 0, milk: 0, wild: 0 }, herd: 30, dockHands: world.dock ? 12 : 0,
      houses: world.objects.filter(o => o.type === 'house' && !o.extra).length };
    st.plots = startFields(world); st.fields = st.plots.flatMap(p => p.tiles);
    placeAt(st, world, world.village.x, world.village.y);
  }
  return { v: 1, seed, start, rng: (seed * 2654435761 + 777) >>> 0, year: 1, season: 0, ration: 2, settlements: [st], chronicle: [] };
}

// Old saves from before there were three starts.
export function upgrade(state) {
  state.start = state.start || 'farm';
  for (const st of state.settlements) {
    st.kind = st.kind || 'village';
    if (st.dockHands == null) st.dockHands = st.dock ? 12 : 0;
    if (!st.plots) st.plots = (st.fields || []).map(t => ({ id: t, ang: 0, tiles: [t] })); // older saves: a plot for each tile
  }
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
  st.houses = 60; st.herd = 8;
  st.store.grain += 40;
  st.fields = []; st.plots = [];
  st.settled = { year: state.year, season: state.season };
  placeAt(st, world, q.x, q.y);
  say(state, `${SEASONS[state.season]}, year ${state.year}. The band put up walls of wattle and swore to stay. Seed of the wild grass was gathered for sowing.`);
  return true;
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

  if (st.kind === 'band') bandSeason(s, st, hands, when);
  else {

  // Fields.
  let reapCover = 0;
  if (season === 0) {
    const bySeed = Math.floor(st.store.grain / SEED_PER_FIELD);
    const byHands = Math.floor(hands / SOW_HANDS);
    st.sown = Math.min(st.fields.length, bySeed, byHands);
    if (st.sown < st.fields.length && st.sown > st.fields.length - 1) st.sown = st.fields.length;
    st.store.grain -= st.sown * SEED_PER_FIELD;
    take(st.sown * SOW_HANDS);
    if (st.sown < st.fields.length) say(s, `${when}. Only ${Math.round(st.sown / st.fields.length * 10)} parts in ten of the fields could be sown.`);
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
  if (st.dockHands) st.store.fish += take(st.dockHands) * (st.fishRate || 1) * FISH[season] * (0.8 + rand(s) * 0.4);

  // Foraging, with diminishing returns on the woods near home.
  const wood = Math.max(10, st.woods);
  const fh = take(hands);
  st.store.wild += wood * 0.09 * FORAGE[season] * (1 - Math.exp(-fh / (wood * 0.04)));

  // Harvest.
  if (season === 2 && st.sown) {
    const h = Math.round(st.sown * FIELD_YIELD * st.weather * reapCover * (0.9 + rand(s) * 0.2));
    st.store.grain += h;
    st.last.harvest = h; st.year.harvest += h;
    say(s, `${when}. The harvest is in: ${h} measures of grain.`);
  }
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
  for (const k of GOODS) st.store[k] = Math.max(0, st.store[k] * (st.kind === 'band' && (k === 'meat' || k === 'wild') ? 0.5 : KEEP[k]));

  // Births.
  const lean = 1 - (2 - s.ration) * 0.08;
  const women = Math.round(b[2] / 2);
  const plenty = fed >= 1 && folk < 50 && storeTotal(st) > need * 4 ? 1.3 : 1; // a small, well-stocked folk marries young
  const births = binom(s, women, BIRTH_SEASON * Math.pow(fed, 3) * lean * plenty * (st.kind === 'band' ? BAND_BIRTHS : 1));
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
  if (rand(s) < 0.025 + crowd * 0.08 + (1 - fed) * 0.2 + (2 - s.ration) * 0.01) {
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
    if (folkOf(st) === 0) say(s, `Year ${s.year}. ${st.kind === 'band' ? 'The band is no more.' : 'The ' + (st.kind === 'hamlet' ? 'hamlet' : 'village') + ' stands empty.'}`);
  }
}

// Fields: add or remove one. Returns true if changed.
export function toggleField(state, world, tile) {
  const st = state.settlements[0];
  const p = st.plots.find(q => q.tiles.includes(tile));
  if (p) {
    st.plots.splice(st.plots.indexOf(p), 1);
    const gone = new Set(p.tiles);
    st.fields = st.fields.filter(t => !gone.has(t));
    return true;
  }
  const have = new Set(st.fields);
  const q = layPlot(world, tile, j => !have.has(j) && canFarm(state, world, j));
  if (!q) return false;
  st.plots.push(q); st.fields.push(...q.tiles);
  return true;
}
// A wandering season: move to the best ground, then hunt, gather and fish there.
function bandSeason(s, st, hands, when) {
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
  const got = BAND_K * q.rich * q.val * BAND_FOOD[s.season] * st.weather * (1 - Math.exp(-hands / 6)) * (0.85 + rand(s) * 0.3);
  st.store.meat += got * 0.45; st.store.wild += got * 0.55;
  if (q.coast) st.store.fish += Math.min(4, hands * 0.2) * FISH[s.season];
  for (const z of sites) z.rich = Math.round(Math.min(1, z === q ? z.rich - 0.16 : z.rich + 0.05) * 1000) / 1000;
  q.rich = Math.max(0.1, q.rich);
}
