// Each village site reads the land within a day's walk and takes its kind, size, stores and what it has
// plenty of and lacks from it. Then: likely trade between near villages, and where each start begins.
// No DOM, no RNG: everything follows from the land. Numbers are first guesses, in the shape of the rough
// village in docs/phase1-trade-plan.md (section 2), so the first neighbour can be started from a site.
import { W, H, T, DEPOSIT_KINDS } from './gen.js';
import { wayBetween, NEAR_DAYS } from './ways.js';
import { passCold, fordWet } from './climate.js';

export const REACH = 10;          // tiles: about a day's walk; everything inside is the village's own land
export const DIG_REACH = 22;      // tiles: folk walk further to a quarry or a mine; deposits past REACH count half
export const FOLK_MIN = 30, FOLK_MAX = 90;
export const TRADE_REACH = 48;    // tiles: villages further apart than this do not trade
export const SEA_REACH = 64;      // by boat, coast to coast
export const NB_ROAD = 60, NB_SEA = 80;   // straight-line checks only (proto/region/check.mjs); neighbours go by ways.js travel days
const HOME_TILES = (96 / (2 * 10)) ** 2;   // home-map tiles in one region tile (homeland.js SCALE squared)   // how far the first neighbour may be, on foot and by boat

// What a village wants of each good from its land, per land measure (see `supply`). 1 = enough.
const WANT = {
  grain: 70,    // good ploughland tiles (fertility counted, so 70 tiles of fair soil ~ 50 of the best)
  fish: 75,     // fishing water: sea tiles near the shore, lake tiles
  wool: 45,     // grazing tiles (moor, wet ground, thin open ground)
  hides: 70,    // woods and grazing, for hunting and herds
  wood: 60,     // wooded tiles (thick woods count 1.5)
  stone: 5, clay: 4, copper: 2, iron: 3, salt: 2, peat: 4,   // deposit tiles in reach
};
// Goods every village needs: shown as short when it lacks them. Metals and salt only when there is none.
const NEEDED = ['grain', 'wood', 'stone', 'wool', 'hides'];
const RARE = ['copper', 'iron', 'salt'];
export const GOOD_WORDS = { grain: 'grain', fish: 'fish', wool: 'wool', hides: 'hides', wood: 'wood', stone: 'stone',
  clay: 'clay', copper: 'copper', iron: 'iron', salt: 'salt', peat: 'peat' };
export const KIND_WORDS = { farm: 'farmers', hill: 'hill herders', wood: 'woodland folk', fish: 'fisher folk' };

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const round5 = v => Math.round(v / 5) * 5;

// Count the land in reach of one site.
function survey(g, s) {
  const c = { plough: 0, ploughTiles: 0, graze: 0, woods: 0, fishWater: 0, seaWater: 0, river: 0, land: 0, dep: {} };
  for (const k of DEPOSIT_KINDS.slice(1)) c.dep[k] = 0;
  const home = g.isle[s.y * W + s.x];
  for (let y = s.y - REACH; y <= s.y + REACH; y++) for (let x = s.x - REACH; x <= s.x + REACH; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H || Math.hypot(x - s.x, y - s.y) > REACH + 0.5) continue;
    const i = y * W + x;
    if (!g.land[i]) { if (g.landD[i] <= 4) { c.fishWater++; c.seaWater++; } continue; }
    if (g.lake[i]) { c.fishWater += 0.6; continue; }
    if (g.isle[i] !== home) continue;   // land across the water is not ours
    c.land++;
    const t = g.terrain[i], f = g.fert[i];
    if (g.river[i]) c.river++;
    if (g.forest[i]) { c.woods += g.forest[i] === 2 ? 1.5 : 1; continue; }
    if (t === T.PLAIN && f > 0.45) { c.plough += f; c.ploughTiles++; }
    else if (t === T.MOOR || t === T.BOG || (t === T.PLAIN && f <= 0.45)) c.graze++;
  }
  for (let y = s.y - DIG_REACH; y <= s.y + DIG_REACH; y++) for (let x = s.x - DIG_REACH; x <= s.x + DIG_REACH; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = y * W + x, d = Math.hypot(x - s.x, y - s.y), dk = DEPOSIT_KINDS[g.deposit[i]];
    if (!dk || d > DIG_REACH + 0.5 || g.isle[i] !== home) continue;
    c.dep[dk] += d <= REACH + 0.5 ? 1 : 0.5;
  }
  return c;
}

// How well the land gives each good, 1 = enough for a village, 2 = plenty to spare.
function supply(c) {
  const d = c.dep;
  return {
    grain: c.plough / WANT.grain, fish: c.fishWater / WANT.fish, wool: c.graze / WANT.wool,
    hides: (c.woods + c.graze * 0.6) / WANT.hides, wood: c.woods / WANT.wood,
    stone: d.stone / WANT.stone, clay: d.clay / WANT.clay, copper: d.copper / WANT.copper,
    iron: (d.bogiron + d.ironrock) / WANT.iron, salt: d.salt / WANT.salt, peat: d.peat / WANT.peat,
  };
}

// The rough village's starting numbers (phase 1 plan, section 2), from the land.
function rough(kind, folk, c, sup) {
  const share = [0.12, 0.18, 0.4, 0.2, 0.1], bands = share.map(p => Math.round(folk * p));
  const acres = Math.max(2, Math.min(Math.round(c.ploughTiles * 0.35), Math.round(folk * { farm: 0.13, hill: 0.07, wood: 0.1, fish: 0.05 }[kind])));   // acres are plots of ~12 tiles: a farm of 70 has 9, as ours
  const herd = Math.round(Math.min(c.graze * 0.25 + 4, folk * (kind === 'hill' ? 0.5 : 0.3)));
  const flock = Math.round(Math.min(c.graze * 1.2, folk * (kind === 'hill' ? 2 : 0.6)));
  const dep = {
    stone: c.dep.stone * 600, clay: c.dep.clay * 300, copper: c.dep.copper * 200,
    bogiron: c.dep.bogiron * 150, ironrock: c.dep.ironrock * 300, salt: c.dep.salt * 200, peat: c.dep.peat * 400,
  };
  const food = Math.round(folk * 2.5);   // about half a year of food, in the form the land gives
  const store = {
    grain: Math.round(food * clamp(sup.grain / (sup.grain + sup.fish * 0.8 + sup.wool * 0.4 + 0.01), 0.1, 0.9)),
    fish: kind === 'fish' || sup.fish > 0.6 ? Math.round(food * 0.3) : 0,
    meat: Math.round(herd * 0.8), wood: Math.round(folk * 1.5), stone: dep.stone ? 30 : 0, clay: dep.clay ? 20 : 0,
    hides: Math.round(10 + c.woods * 0.05), wool: Math.round(flock * 0.3), ore: dep.copper ? 10 : 0,
  };
  const leaning = {
    farm: { fields: 0.5, herd: 0.15, wood: 0.15, quarry: 0.05, crafts: 0.15 },
    hill: { fields: 0.25, herd: 0.4, wood: 0.1, quarry: 0.15, crafts: 0.1 },
    wood: { fields: 0.3, herd: 0.1, wood: 0.35, quarry: 0.05, crafts: 0.2 },
    fish: { fields: 0.15, herd: 0.1, wood: 0.15, quarry: 0.05, crafts: 0.15, boats: 0.4 },
  }[kind];
  // woods and grazing in home-map tiles (a region tile is about HOME_TILES of them), as the home village counts its own;
  // only about a third of the grazing is near enough to keep beasts on
  return { bands, acres, herd, flock, woods: Math.round(c.woods * HOME_TILES), pasture: Math.round(c.graze * HOME_TILES * 0.3), deposits: dep, store, leaning,
    houses: Math.ceil(folk / 5), way: null };
}

export function profileSites(g) {
  for (const s of g.sites) profileOne(g, s);
  g.links = tradeLinks(g);
  g.starts = pickStarts(g);
  for (const s of g.spare || []) profileOne(g, s);   // spare sites: profiled the same, never in links or starts
  return g;
}

function profileOne(g, s) {
  const c = survey(g, s), sup = supply(c);
  // Food the land can give; folk start from it.
  const food = Math.min(sup.grain, 1.6) + Math.min(sup.fish, 1.4) * 0.75 + Math.min(sup.wool, 1.5) * 0.3 + Math.min(sup.hides, 1.5) * 0.15;
  const folk = round5(FOLK_MIN + (FOLK_MAX - FOLK_MIN) * clamp((food - 0.5) / 2.3, 0, 1));
  // Kind: what the land is best at. Hills need grazing and little plough; woods need woods.
  const score = {
    farm: sup.grain * 1.1,
    fish: sup.fish * (c.fishWater > 25 ? 0.95 : 0),
    hill: sup.wool * 0.8 + (sup.stone + sup.copper) * 0.1 - sup.grain * 0.3,
    wood: sup.wood * 0.85 - sup.grain * 0.2,
  };
  const kind = Object.keys(score).reduce((a, b) => score[b] > score[a] ? b : a);
  const plenty = Object.keys(sup).filter(k => sup[k] >= 1.4).sort((a, b) => sup[b] - sup[a]).slice(0, 3);
  const short = [...NEEDED.filter(k => sup[k] < 0.5 && !(k === 'grain' && sup.fish >= 1)),
    ...RARE.filter(k => sup[k] === 0 && !(k === 'salt' && sup.fish < 0.5))]
    .sort((a, b) => sup[a] - sup[b]).slice(0, 3);
  Object.assign(s, { kind, folk, reach: c, supply: sup, plenty, short, coast: c.fishWater > 8, sea: c.seaWater > 8,
    rough: rough(kind, folk, c, sup) });
}

// Near villages where one has plenty of what the other lacks. Only a hint: no goods move yet.
function tradeLinks(g) {
  const out = [], S = g.sites;
  for (let a = 0; a < S.length; a++) for (let b = a + 1; b < S.length; b++) {
    const A = S[a], B = S[b], d = Math.hypot(A.x - B.x, A.y - B.y);
    const sameIsle = g.isle[A.y * W + A.x] === g.isle[B.y * W + B.x];
    const bySea = !sameIsle || d > TRADE_REACH;
    if (bySea && !(A.sea && B.sea && d <= SEA_REACH)) continue;
    if (!bySea && d > TRADE_REACH) continue;
    // what each could send the other: its plenty the other's short, or simply much more of it
    const gives = (X, Y) => Object.keys(X.supply).filter(k => X.supply[k] >= 1.2 && (Y.short.includes(k) || Y.supply[k] < 0.35))
      .sort((p, q) => (X.supply[q] - Y.supply[q]) - (X.supply[p] - Y.supply[p]));
    const ab = gives(A, B), ba = gives(B, A);
    if (!ab.length || !ba.length) continue;
    const worth = (A.supply[ab[0]] - B.supply[ab[0]]) + (B.supply[ba[0]] - A.supply[ba[0]]);
    out.push({ a, b, aGives: ab[0], bGives: ba[0], bySea, d, worth: worth / (1 + d / 30) });
  }
  // keep the best few for each village so the map stays readable
  out.sort((p, q) => q.worth - p.worth);
  const n = new Array(S.length).fill(0), kept = [];
  for (const l of out) if (n[l.a] < 3 && n[l.b] < 3) { n[l.a]++; n[l.b]++; kept.push(l); }
  return kept;
}

// How far one site is from another for trade: on foot on the same isle, by boat (a little further) coast to coast.
const isleOf = (g, s) => g.isle[s.y * W + s.x];
function wayTo(g, h, o, sea = true) {   // travel days by the way worked out over land or sea (ways.js)
  const w = wayBetween(g, g.sites.indexOf(h), g.sites.indexOf(o), sea);
  return w && w.days <= NEAR_DAYS ? w.days : Infinity;   // first neighbours are near; the far ways are drawn but not chosen
}
const NB_KIND = { farm: 'hill', fish: 'wood', band: 'farm' };

// The first neighbour of a site for a start (trade plan P1): the nearest it can reach of the kind that has what
// the start lacks (farm -> hill herders, fishing hamlet -> woodland folk, band -> farmers), else the one that best
// has what the site is short of. `sea` false: a home with no dock on the open sea can only reach by road.
export function neighbourFor(g, i, start, sea = true) {
  const S = g.sites, h = S[i];
  const cands = S.map((s, k) => k).filter(k => k !== i && wayTo(g, h, S[k], sea) < Infinity);
  const ofKind = cands.filter(k => S[k].kind === NB_KIND[start]);
  const lack = k => h.short.reduce((t, q) => t + Math.min(S[k].supply[q], 2), 0);
  const pool = ofKind.length ? ofKind : cands;
  pool.sort((p, q) => ofKind.length ? wayTo(g, h, S[p], sea) - wayTo(g, h, S[q], sea) : lack(q) - lack(p) || wayTo(g, h, S[p], sea) - wayTo(g, h, S[q], sea));
  if (!pool.length) return null;
  const o = S[pool[0]], w = wayBetween(g, i, pool[0], sea);
  // the bearing toward the route about 12 tiles out, so the home road leaves the way the way goes
  const out = w.pts.find(p => Math.hypot(p[0] - h.x, p[1] - h.y) >= 12) || w.pts[w.pts.length - 1];
  return { site: pool[0], byKind: ofKind.length > 0, tiles: Math.round(Math.hypot(o.x - h.x, o.y - h.y)),
    way: w.by, by: w.by, days: w.days, fords: w.fords.map(f => f.name), pass: w.pass ? w.pass.name : null, pts: w.pts,
    passCold: w.pass ? passCold(g, w.pass.x, w.pass.y) : 0, fordWet: w.fords.reduce((m, f) => Math.max(m, fordWet(g, f.x, f.y)), 0),
    ang: Math.atan2(out[1] - h.y, out[0] - h.x) };
}

// Where each start begins, by the land (world-design section 1), and its first neighbour.
function pickStarts(g) {
  const S = g.sites, used = new Set(), starts = [];
  const nearOfKind = (i, kind) => S.some((o, j) => j !== i && o.kind === kind && wayTo(g, S[i], o) < Infinity);
  const pick = (start, regions, kind, better) => {
    const free = S.map((s, i) => i).filter(i => !used.has(i));
    const inReg = free.filter(i => regions.includes(S[i].region));
    const list = inReg.length ? inReg : free;
    const anyNear = i => S.some((o, j) => j !== i && wayTo(g, S[i], o) < Infinity);
    const sc = i => (anyNear(i) ? 20 : 0) + (S[i].kind === kind ? 10 : 0) + (nearOfKind(i, NB_KIND[start]) ? 5 : 0) + better(S[i]);
    list.sort((p, q) => sc(q) - sc(p) || p - q);
    used.add(list[0]); starts.push({ start, site: list[0] });
  };
  pick('farm', [0], 'farm', s => s.supply.grain);
  pick('fish', [1, 5, 6], 'fish', s => s.coast ? s.supply.fish * 2 - (s.reach.land < 80 ? 4 : 0) : 0);   // not on a skerry: room for huts and a field or two
  pick('band', [2, 3], 'wood', s => s.supply.wood + s.supply.hides);
  for (const st of starts) {
    const nb = neighbourFor(g, st.site, st.start);
    st.neighbour = nb ? nb.site : -1;
    st.byKind = nb ? nb.byKind : false;
    if (nb) { st.way = nb.way; st.tiles = nb.tiles; st.days = nb.days; st.fords = nb.fords; st.pass = nb.pass; }
  }
  return starts;
}

// One plain line for a village, as the Trade tab would show its neighbour.
export function siteLine(s) {
  const list = a => a.map(k => GOOD_WORDS[k]).join(', ') || 'nothing much';
  return `${s.name}, about ${s.folk} folk, ${KIND_WORDS[s.kind]}. Plenty: ${list(s.plenty)}. Short: ${list(s.short)}.`;
}
