// Runs the settlement headless and checks it behaves. Usage: node tools/simcheck.mjs
// Exits non-zero if a target or the determinism checks fail.
import { generateWorld } from '../src/world.js';
import { regionOf, homeLand } from '../src/homeland.js';
import { network, nearestOn, trackTiles } from '../src/tracks.js';
import { newSim, step, folkOf, needOf, canFarm, toggleField, settle, canWork, toggleWork, bestCampTile, canCoppice, toggleCoppice, canPasture, togglePasture,
  bloomeryAllowed, hasBloomery, ironMineAllowed, setStewards, stewardsNeeded, setAim } from '../src/sim.js';
import { suggestRun, addRun, sendable, spareOf, shareOf } from '../src/trade.js';
import { roughFolk } from '../src/rough.js';
import { FX, openCard, answerCard, heartOf, voicesView } from '../src/voices.js';
import { paintMarks, markAt } from '../src/marks.js';
import * as Found from '../src/daughters.js';
import { freePlaces } from '../src/villages.js';
import { sendScout } from '../src/knowledge.js';
// VOICES=0: the folk's moods sway neither work nor births
if (process.env.VOICES === '0') FX.on = false;
const REEVE = process.env.REEVE === '1';
// STEWARDS=0 runs the 'all' player with no stewards (the board in its default order)
const STEWARDS = process.env.STEWARDS !== '0';
// COPPICE=0 runs the 'all' player without planting coppice
const COPPICE = process.env.COPPICE !== '0';
// BREAD=0 runs the 'all' player without building mills or bakehouses
const BREAD = process.env.BREAD !== '0';
// PASTURE=0 runs the 'all' player without hedging pastures
const PASTURE = process.env.PASTURE !== '0';

let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const pad = (v, n = 6) => String(v).padStart(n);

// Lay a new plot at the nearest open ground that will take one.
function addFieldNear(state, world) {
  const st = state.settlements[0], N = world.N;
  const vx = st.x / world.TILE, vy = st.y / world.TILE, have = new Set(st.fields), cand = [];
  for (let i = 0; i < N * N; i++) if (!have.has(i) && canFarm(state, world, i)) cand.push([Math.hypot(i % N - vx, Math.floor(i / N) - vy), i]);
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [, i] of cand) if (toggleField(state, world, i)) return;
}

// Plant a coppice on the nearest open ground that will take one.
function addCoppiceNear(state, world) {
  const st = state.settlements[0], N = world.N, vx = st.x / world.TILE, vy = st.y / world.TILE, cand = [];
  for (let i = 0; i < N * N; i++) if (canCoppice(state, world, i)) cand.push([Math.hypot(i % N - vx, Math.floor(i / N) - vy), i]);
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [, i] of cand) if (toggleCoppice(state, world, i)) return true;
  return false;
}

// Hedge a pasture on the nearest open ground that will take one.
function addPastureNear(state, world) {
  const st = state.settlements[0], N = world.N, vx = st.x / world.TILE, vy = st.y / world.TILE, cand = [];
  for (let i = 0; i < N * N; i++) if (canPasture(state, world, i)) cand.push([Math.hypot(i % N - vx, Math.floor(i / N) - vy), i]);
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [, i] of cand) if (togglePasture(state, world, i)) return true;
  return false;
}

// Set a work of a type on the nearest tile that will take one.
function addWorkNear(state, world, type) {
  const st = state.settlements[0], N = world.N, vx = st.x / world.TILE, vy = st.y / world.TILE, cand = [];
  for (let i = 0; i < N * N; i++) if (canWork(state, world, type, i)) cand.push([Math.hypot(i % N - vx, Math.floor(i / N) - vy), i]);
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (type === 'wood') { const t = bestCampTile(state, world); return t >= 0 && toggleWork(state, world, type, t); }
  return cand.length ? toggleWork(state, world, type, cand[0][1]) : false;
}

// mode: 'start' as begun; 'none' no fields; 'add' fields and woodcutters' camps as needed;
// 'all' like 'add' plus a quarry, a clay pit, a copper mine, a granary and the workshops, and in time a bloomery,
// a bog pit and an iron mine; 'nocloth' like 'all' with no tannery
// or weaving shed; 'noshops' like 'all' with no workshops at all; 'nocamp' the woodcutters' camp taken away;
// 'more' like 'all', building another weaving shed or smithy whenever those it has are all crewed near their most.
// The home map of a marked start on the region map (new games); the old seeded map otherwise (the targets below).
let onRegion = false;
// trading: the player sets trade runs once trade opens (the trade section below)
let trading = false;
// marketAt: the player raises a market from this year (the market section below), traders on Auto
let marketAt = -1;
const regionWorlds = new Map();
function regionWorld(seed, start) {
  const k = seed + start;
  if (!regionWorlds.has(k)) { const g = regionOf(seed); regionWorlds.set(k, generateWorld(seed, homeLand(g, g.starts.find(q => q.start === start).site))); }
  return regionWorlds.get(k);
}

function run(seed, years, mode0, start = 'farm', settleAt = -1) {
  const mode = mode0 === 'nocloth' || mode0 === 'noshops' || mode0 === 'more' ? 'all' : mode0;
  const shops = mode0 === 'all' || mode0 === 'more' ? ['smithy', 'tannery', 'weaver'] : mode0 === 'nocloth' ? ['smithy'] : [];
  const world = onRegion ? regionWorld(seed, start) : generateWorld(seed);
  const s = newSim(seed, world, start);
  // the players below run the jobs board themselves, as before the reeve (REEVE=1 lets him run it); the voices section has him
  if (!REEVE) s.voices.reeve.on = false;
  // the far north (climate): grain barely ripens, so this player lives by herds, pastures and boats, not fields
  const north = onRegion && world.climate && world.climate.cold > 0.75;
  const st = s.settlements[0];
  if (mode === 'none') st.fields.length = 0;
  if (mode === 'nocamp') st.works.length = 0;
  const folk = [folkOf(st)];
  const iron = { bloomery: null, first: null, mineOpen: null, feHeld: 0, early: 0 };
  let cuHeld = 0, cladOk = 0, cladMin = 1, woodCold = 0, woodColdYears = 0;
  let hunger = 0, hungryYears = 0, dip = false, regrow = false, cold = 0, coldYears = 0, minWood = Infinity, maxFelled = 0, regrown = 0;
  const houses0 = st.houses;
  const adds = mode === 'add' || mode === 'all';
  for (let y = 0; y < years; y++) {
    const h0 = hunger, c0 = cold, w0 = woodCold;
    if (y === settleAt) settle(s, world);
    if (adds && st.kind !== 'band') {
      // the 'all' player keeps as many stewards as the village needs
      if (mode === 'all' && STEWARDS) setStewards(st, stewardsNeeded(st));
      // camps are unlimited; this player keeps about one for every forty folk
      if (st.store.wood < folkOf(st) * 0.5 && st.works.filter(w => w.type === 'wood').length < 2 + folkOf(st) / 40) addWorkNear(s, world, 'wood');
      // and plants a coppice when wood runs short, about one for every sixty folk
      if (mode === 'all' && COPPICE && y >= 5 && st.store.wood < folkOf(st) * 0.6 && (st.coppices || []).length < Math.ceil(folkOf(st) / 60)) addCoppiceNear(s, world);
      // and, once the smith has ore waiting and little charcoal, a coppice more for the burners, about one for every hundred folk
      if (mode === 'all' && COPPICE && st.buildings.some(b => b.type === 'smithy' && b.built) && (st.store.ironore >= 8 || st.store.copper >= 10) && st.store.charcoal < 10
        && (st.coppices || []).length < 1 + Math.ceil(folkOf(st) / 100)) addCoppiceNear(s, world);
      // and hedges a pasture when clothing runs short, about one for every thirty folk
      if (mode === 'all' && PASTURE && y >= 5 && st.store.clothing + st.store.cloth + st.store.leather < folkOf(st) * 0.2 && (st.pastures || []).length < Math.ceil(folkOf(st) / 30)) addPastureNear(s, world);
      // in the far north, a hedged pasture for about every fifteen folk instead of more fields
      if (north && PASTURE && (st.pastures || []).length < Math.ceil(folkOf(st) / 15)) addPastureNear(s, world);
      // and cuts a peat bank when firewood runs short and peat lies within about 25 tiles of home
      if (mode === 'all' && st.store.wood < folkOf(st) * 0.6 && !st.works.some(w => w.type === 'peatbank')
        && world.deposits.some(d => d.kind === 'peat' && d.tiles.some(t => Math.hypot(t % world.N + 0.5 - st.x / world.TILE, Math.floor(t / world.N) + 0.5 - st.y / world.TILE) <= 25))) addWorkNear(s, world, 'peatbank');
      for (const w of st.works.filter(w => w.type === 'wood' && w.cleared)) { st.works.splice(st.works.indexOf(w), 1); addWorkNear(s, world, 'wood'); }
      // a bakehouse for about every hundred folk, a mill for about every two hundred and fifty (the old oven and windmill count)
      if (BREAD && y >= 2) {
        const n = t => st.buildings.filter(b => b.type === t).length;
        // (a hearth oven bakes for about thirty and hand querns grind for about fifty before then)
        if (n('bakehouse') + (st.oldOven || 0) < Math.ceil((folkOf(st) - 25) / 100)) addWorkNear(s, world, 'bakehouse');
        if (n('mill') + (st.windmill || 0) < Math.ceil((folkOf(st) - 40) / 250)) addWorkNear(s, world, 'mill');
      }
      if (mode === 'all' && y >= 3) {
        if (!st.works.some(w => w.type === 'quarry')) addWorkNear(s, world, 'quarry');
        if (!st.works.some(w => w.type === 'claypit' && !w.spent)) addWorkNear(s, world, 'claypit');
        if (st.store.stone >= 30 && !st.buildings.some(b => b.type === 'granary')) addWorkNear(s, world, 'granary');
        if (mode0 !== 'noshops' && !st.works.some(w => w.type === 'mine' && !w.spent)) addWorkNear(s, world, 'mine');
        for (const t of shops) if (y >= 5 && !st.buildings.some(b => b.type === t)) addWorkNear(s, world, t);
        // another workshop of a kind once every one of that kind is crewed near its most (12)
        for (const t of mode0 === 'more' ? ['weaver', 'smithy'] : []) {
          const of = st.buildings.filter(b => b.type === t);
          if (of.length && of.every(b => b.built && b.hands >= 11)) addWorkNear(s, world, t);
        }
        // the smith's steps: a bloomery once allowed, a bog pit once it stands, an iron mine once unlocked
        const sm = st.buildings.find(b => b.type === 'smithy' && b.built);
        if (sm && !sm.bloom && bloomeryAllowed(st)) toggleWork(s, world, 'bloomery', sm.tile);
        if (hasBloomery(st) && !st.works.some(w => w.type === 'bogpit' && !w.spent)) addWorkNear(s, world, 'bogpit');
        if (!st.works.some(w => w.type === 'ironmine' && !w.spent)) {
          if (addWorkNear(s, world, 'ironmine') && !ironMineAllowed(st)) iron.early++;
        }
      }
    }
    if (marketAt >= 0 && y >= marketAt && st.kind !== 'band' && !st.buildings.some(b => b.type === 'market')) addWorkNear(s, world, 'market');
    // the trading player: each year two runs, our most spare good for what we lack most that they have, after harvest
    if (trading && s.trade.open && st.kind !== 'band') {
      s.trade.runs.length = 0;
      // a fishing hamlet lives by its boats: it lets food go to buy what it lacks
      if (start === 'fish') s.trade.keep.food = false;
      const one = suggestRun(s, st, 1);
      // ragged folk send for clothing first: hides, wool, leather or cloth, whichever the neighbour has most to spare
      if (st.clad < 0.7) { const c = ['clothing', 'cloth', 'leather', 'hides', 'wool'].map(g => [g, spareOf(s.neighbours[0], g)]).sort((a, b) => b[1] - a[1])[0]; if (c[1] >= 5 && c[0] !== one.give) one.get = c[0]; }
      const n1 = Math.min(48, Math.round(sendable(s, st, one.give) * 0.3));
      if (n1 >= 6 && shareOf(st, one.get) < 1) addRun(s, st, 1, one.give, one.get, n1, [2]);   // only for what we are short of
      // and the hamlet sends the summer's catch for hides or wool when its folk go thin (the plan's fish-for-hides run)
      if (start === 'fish' && st.clad < 0.8) { const nb = s.neighbours[0], c = ['hides', 'wool', 'leather', 'cloth'].sort((a, b) => spareOf(nb, b) - spareOf(nb, a))[0]; if (spareOf(nb, c) >= 5) addRun(s, st, 1, 'fish', c, 36, [1]); }
      const two = suggestRun(s, st, 1);
      if (two.give !== one.give && two.get !== one.get) { const n2 = Math.min(36, Math.round(sendable(s, st, two.give) * 0.2)); if (n2 >= 6 && shareOf(st, two.get) < 1) addRun(s, st, 1, two.give, two.get, n2, [0]); }
    }
    for (let q = 0; q < 4; q++) {
      if (st.kind === 'band') {
        const site = st.sites[st.site], r0 = site.rich;
        step(s, world); hunger += st.last.deaths.hunger;
        if (st.sites[st.site] === site && site.rich < r0) dip = true;
        if (st.sites.some(z => z !== st.sites[st.site] && z.rich > 0 && z.rich < 1 && z.stays)) regrow = true;
        continue;
      }
      if (adds && !north && st.sown >= st.fields.length && st.store.grain < needOf(st) * 6) addFieldNear(s, world);
      const before = Object.keys(st.felled);
      step(s, world);
      for (const k of before) if (!(k in st.felled)) regrown++;
      hunger += st.last.deaths.hunger; cold += st.last.deaths.cold || 0; if (st.last.cold > 0) woodCold += st.last.deaths.cold || 0;
      minWood = Math.min(minWood, st.store.wood);
      maxFelled = Math.max(maxFelled, Object.keys(st.felled).length);
    }
    if (hunger > h0) hungryYears++;
    if (cold > c0) coldYears++;
    if (woodCold > w0) woodColdYears++;
    if (st.clad != null) { if (st.clad >= 0.7) cladOk++; cladMin = Math.min(cladMin, st.clad); }
    if (st.store && st.store.coppertools >= 1) cuHeld++;
    if (st.store && st.store.irontools >= 1) iron.feHeld++;
    const sm = (st.buildings || []).find(b => b.type === 'smithy');
    if (iron.bloomery == null && sm && sm.bloom && sm.bloom.built) iron.bloomery = s.year - 1;
    if (iron.first == null && st.told && st.told.bloom) iron.first = s.year - 1;
    if (iron.mineOpen == null && st.made && ironMineAllowed(st)) iron.mineOpen = s.year - 1;
    folk.push(folkOf(st));
  }
  return { folk, s, hunger, hungryYears, dip, regrow, sites: st.visited ? new Set(st.visited).size : 0, fields: st.fields.length,
    cuHeld, cold, coldYears, woodCold, woodColdYears, cladOk, cladMin, minWood, houses0, houses: st.houses, maxFelled, regrown, st, iron, world };
}

const row = (seed, r, marks) => console.log(pad(seed, 4), marks.map(y => pad(r.folk[y])).join(''), pad(Math.min(...r.folk)), pad(Math.max(...r.folk)), pad(r.fields), pad(r.hunger), pad(r.hungryYears), pad(r.sites));

const scen = [
  ['Starting fields, full rations, 50 years', 50, 'start', [0, 10, 20, 30, 40, 50], r => { const e = r.folk.slice(40).reduce((a, c) => a + c, 0) / 11; return e >= 70 && e <= 125 && Math.min(...r.folk) > 45; } /* mean of years 40-50: one year swings with a famine */],
  ['Adding fields as stores run low, 100 years', 100, 'add', [0, 20, 40, 60, 80, 100], r => { const m = r.folk.slice(70).reduce((a, c) => a + c, 0) / 31; return m >= 200 && r.folk[20] >= 120; /* mean of years 70-100: one late famine swings a single decade; no ceiling: growth is uncapped */ }],
  ['No fields at all, 20 years', 20, 'none', [0, 5, 10, 15, 20], r => r.folk[20] < 60 && r.folk[20] > 5],
  ['Fishing hamlet, no fields, 50 years', 50, 'start', [0, 10, 20, 30, 40, 50], r => r.folk.slice(5).every(f => f >= 30 && f <= 85) && r.hungryYears >= 1, 'fish'] /* the herd feeds more since herding pays (2026-12-01): up to 85 */,
  ['Fishing hamlet adding fields as stores run low, 100 years', 100, 'add', [0, 20, 40, 60, 80, 100], r => r.folk[100] > 120, 'fish'],
  ['Wandering band, never settling, 50 years', 50, 'start', [0, 10, 20, 30, 40, 50], r => r.folk.slice(5).every(f => f >= 18 && f <= 52) && r.sites >= 4 && r.dip && r.regrow, 'band'],
  ['Band settling in year 5, then adding fields, 100 years', 100, 'add', [0, 5, 20, 40, 60, 80, 100], r => r.folk[100] > 80, 'band', 5, (rs => rs.reduce((a, r) => a + r.folk[40], 0) / rs.length > (BREAD ? 60 : 70))] /* bread's ovens and pottage slow a new village; y40 is a mean over the seeds, as a famine just after settling sets one seed back for decades */,
];
// Region starts: each marked start's home map on the region map, as new games begin. Tended ('all', the band
// settling in year 5); printed for now, and only a dead village fails, while the region map is new.
{
  onRegion = true;
  const marks = [0, 10, 20, 40, 60];
  console.log('\nRegion starts, tended, 60 years');
  console.log('seed start', marks.map(y => pad('y' + y)).join(''), pad('hunger'), pad('hyears'), pad('fields'), pad('soilX'));
  for (let seed = 1; seed <= 4; seed++) for (const start of ['farm', 'fish', 'band']) {
    const r = run(seed, 60, start === 'band' ? 'add' : start === 'fish' ? (process.env.FISHMODE || 'add') : 'all', start, start === 'band' ? 5 : -1);
    const w = r.world, sx = w.soil && r.st.fields.length ? r.st.fields.reduce((t, f) => t + [1, 1.25, 0.75, 0.5][w.soil[f]], 0) / r.st.fields.length : 1;
    console.log(pad(seed, 4), start.padEnd(5), marks.map(y => pad(r.folk[y])).join(''), pad(r.hunger), pad(r.hungryYears), pad(r.fields), pad(sx.toFixed(2)));
    if (r.folk[60] < 15) fail(`region ${start} seed ${seed}: the village died out`);
  }
  onRegion = false;
}
// Trade with the first neighbour (docs/phase1-trade-plan.md section 6): the same tended player with and without trade
// runs on each region start, seeds 1 to 5. Trade must not leave the villages worse off taken together, kept goods are
// never sent, and the neighbours live.
{
  onRegion = true;
  console.log('\nTrade with the first neighbour, tended, 60 years (mean folk of years 50-60, without | with trade)');
  console.log('seed start  nb        without   with  clad  sent tools  nbFolk  runs');
  let sumA = 0, sumB = 0, sentKept = 0;
  const mean = r => Math.round(r.folk.slice(50).reduce((a, c) => a + c, 0) / 11);
  for (let seed = 1; seed <= 5; seed++) for (const start of ['farm', 'fish', 'band']) {
    const mode = start === 'band' ? 'add' : 'all', at = start === 'band' ? 5 : -1;
    const a = run(seed, 60, mode, start, at);
    trading = true; const b = run(seed, 60, mode, start, at); trading = false;
    const log = b.s.trade.log, out = k => log.reduce((t, l) => t + (l.out[k] || 0), 0);
    const kept = out('tools') + out('coppertools') + out('irontools');
    sentKept += kept;
    sumA += mean(a); sumB += mean(b);
    const nb = b.s.neighbours[0];
    console.log(pad(seed, 4), start.padEnd(5), nb.name.slice(0, 10).padEnd(10), pad(mean(a)), pad(mean(b)), pad(b.st.clad.toFixed(2)), pad(kept), pad(nb.dead ? 'dead' : roughFolk(nb), 7),
      '  ' + log.slice(-1).map(l => Object.entries(l.out).map(([k, v]) => v + ' ' + k).join(', ') + ' -> ' + Object.entries(l.in).map(([k, v]) => v + ' ' + k).join(', ')).join(''));
  }
  console.log(`all starts: without ${sumA}, with trade ${sumB}`);
  if (sumB < sumA * 0.97) fail('trade leaves the villages worse off');
  if (sentKept) fail('kept goods were sent');
  // determinism with a neighbour and trade runs: the same twice, and saved and resumed
  const go = cut => {
    const world = regionWorld(2, 'farm'); let s = newSim(2, world, 'farm');
    for (let k = 0; k < 240; k++) {
      if (k === cut) s = JSON.parse(JSON.stringify(s));
      if (s.trade.open && !s.trade.runs.length) addRun(s, s.settlements[0], 1, null, null, 24, [0, 2]);
      step(s, world);
    }
    return JSON.stringify(s);
  };
  const d1 = go(-1), d2 = go(-1), d3 = go(130);
  console.log(`trade: same seed twice identical: ${d1 === d2}; saved and resumed identical: ${d1 === d3}`);
  if (d1 !== d2 || d1 !== d3) fail('trade not deterministic or resume differs');
  onRegion = false;
}
// The market (Dustin 2026-12-03): the tended player raises a market from year 15 and leaves its traders on Auto.
// Traders must move goods, and the village must not come out more than 5% smaller than without the market.
{
  onRegion = true;
  console.log('\nMarket from year 15, traders on Auto, 60 years (mean folk of years 50-60, without | with market)');
  console.log('seed start  without   with  built  moved  pedlars');
  const mean = r => Math.round(r.folk.slice(50).reduce((a, c) => a + c, 0) / 11);
  let sumA = 0, sumB = 0, moved = 0;
  for (const [seed, start] of [[1, 'farm'], [2, 'farm'], [3, 'farm'], [4, 'fish'], [5, 'farm']]) {
    const a = run(seed, 60, 'all', start);
    marketAt = 15; const b = run(seed, 60, 'all', start); marketAt = -1;
    const mk = b.st.buildings.find(q => q.type === 'market'), M = b.s.trade.market;
    sumA += mean(a); sumB += mean(b); moved += (M && M.moved) || 0;
    console.log(pad(seed, 4), start.padEnd(5), pad(mean(a)), pad(mean(b)), pad(mk && mk.built ? 'yes' : 'no'), pad(Math.round((M && M.moved) || 0)), pad((M && M.pedlars) || 0));
    if (mean(b) < mean(a) * 0.95) fail(`market seed ${seed} ${start}: folk fell more than 5% with the market`);
  }
  console.log(`all: without ${sumA}, with market ${sumB}, goods moved ${Math.round(moved)}`);
  if (!(moved > 0)) fail('the traders moved no goods');
  const go = cut => {
    const world = regionWorld(1, 'farm'); let s = newSim(1, world, 'farm');
    for (let k = 0; k < 200; k++) {
      if (k === cut) s = JSON.parse(JSON.stringify(s));
      if (k >= 60 && !s.settlements[0].buildings.some(b => b.type === 'market')) addWorkNear(s, world, 'market');
      step(s, world);
    }
    return JSON.stringify(s);
  };
  const d1 = go(-1), d2 = go(-1), d3 = go(120);
  console.log(`market: same seed twice identical: ${d1 === d2}; saved and resumed identical: ${d1 === d3}`);
  if (d1 !== d2 || d1 !== d3) fail('market not deterministic or resume differs');
  onRegion = false;
}
// Daughter villages (roadmap phase 4): a farm start left to itself sends a party of 25 in year 15 to the best place it can
// reach (scouting first where none is known), then either neglects the daughter or keeps in touch (a gift of grain a year).
// Folk are not lost or made on the way; home keeps its 60; the daughter is founded the next season and lives; neglected it
// breaks away, kept in touch it stays close; the same twice and saved mid-journey give the same world.
{
  onRegion = true;
  const go = (seed, keep, resumeAt = -1) => {
    const world = regionWorld(seed, 'farm'), g = regionOf(seed);
    let sim = newSim(seed, world, 'farm'); sim.site = world.site;
    const say = () => {};
    let sent = null, before = 0, got = null;
    for (let s = 0; s < 4 * 45; s++) {
      if (s === resumeAt) sim = JSON.parse(JSON.stringify(sim));
      step(sim, world, say);
      while (openCard(sim)) answerCard(sim, 0);
      if (!sent && sim.year >= 15) {
        const places = freePlaces(g, sim).map(c => ({ c, plan: Found.foundPlan(sim, world, c.P) }));
        const ok = places.filter(q => q.plan.ok).sort((a, b) => b.plan.land.folk - a.plan.land.folk)[0];
        if (ok) {
          const st = sim.settlements[0]; before = folkOf(st);
          const r = Found.sendFounders(sim, world, ok.c.P, 25, {}, 'careful');
          if (!r.ok) { fail(`daughters seed ${seed}: party refused (${r.why})`); return null; }
          sent = r.party;
          if (folkOf(st) + r.party.bands.reduce((a, k) => a + k, 0) + r.party.lost !== before) fail(`daughters seed ${seed}: folk lost or made on the way`);
          if (folkOf(st) < Found.HOME_KEEPS) fail(`daughters seed ${seed}: home kept ${folkOf(st)} folk`);
        } else if (sim.season === 0 && !(sim.known && sim.known.scouts && sim.known.scouts.length)) {
          // nothing known within reach: send a scout toward the nearest likely place
          const h = g.sites[world.site], c = places.filter(q => q.plan.why && q.plan.why.startsWith('No one knows')).sort((a, b) => Math.hypot(a.c.p.x - h.x, a.c.p.y - h.y) - Math.hypot(b.c.p.x - h.x, b.c.p.y - h.y))[0];
          if (c) sendScout(sim, world, c.c.p.x, c.c.p.y);
        }
      }
      const d = sent && sim.neighbours.find(n => n.name === sent.name && n.founded && n.founded.from === 0);
      if (d && !got) got = { year: sim.year };
      if (d && d.daughter && keep && sim.season === 1) Found.giftTo(sim, d.id, 'grain');
    }
    const d = sent && sim.neighbours.find(n => n.name === sent.name && n.founded && n.founded.from === 0);
    return { sent, d, got, sim };
  };
  const rows = [];
  for (const seed of [1, 2, 3, 4, 5]) {
    const lone = go(seed, false), kept = go(seed, true);
    if (!lone || !kept) continue;
    if (!lone.sent) { console.log(`daughters seed ${seed}: no place within reach by year 45`); continue; }
    const D1 = lone.d, D2 = kept.d;
    rows.push(`  seed ${seed}: party to ${lone.sent.name} (${lone.sent.days} days); founded year ${lone.got && lone.got.year}; neglected: ${D1 ? (D1.dead ? 'dead' : roughFolk(D1) + ' folk, ' + (D1.daughter ? 'bond ' + Found.bondWord(D1.daughter.bond) : 'broke away ' + D1.brokeAway.year)) : '?'}; kept in touch: ${D2 ? (D2.dead ? 'dead' : roughFolk(D2) + ' folk, ' + (D2.daughter ? 'bond ' + Found.bondWord(D2.daughter.bond) : 'broke away')) : '?'}`);
    if (!D1 || !D2 || D1.dead || D2.dead) fail(`daughters seed ${seed}: the daughter died or was never founded`);
    else {
      if (D1.daughter) fail(`daughters seed ${seed}: neglected 30 years and still a daughter`);
      if (!D2.daughter || D2.daughter.bond < 45) fail(`daughters seed ${seed}: kept in touch and still drifted`);
    }
  }
  console.log('\nDaughter villages (a party of 25 in year 15, 30 years on)'); for (const r of rows) console.log(r);
  if (rows.length < 3) fail('daughters: fewer than three seeds could found a village');
  const a = JSON.stringify(go(2, true).sim.neighbours), b = JSON.stringify(go(2, true).sim.neighbours), c = JSON.stringify(go(2, true, 61).sim.neighbours);
  console.log(`daughters: same seed twice identical: ${a === b}; saved on the way and resumed identical: ${a === c}`);
  if (a !== b || a !== c) fail('daughters not deterministic or resume differs');
  onRegion = false;
}
// ONLY=region node tools/simcheck.mjs runs just the region starts
if (process.env.ONLY === 'region') process.exit(bad ? 1 : 0);

for (const [title, years, mode, marks, ok, start = 'farm', settleAt = -1, okAll] of scen) {
  const rs = [];
  console.log(`\n${title}`);
  console.log('seed', marks.map(y => pad('y' + y)).join(''), pad('min'), pad('max'), pad('fields'), pad('hunger'), pad('hyears'), pad('sites'));
  for (let seed = 1; seed <= 5; seed++) {
    const r = run(seed, years, mode, start, settleAt);
    row(seed, r, marks);
    if (!ok(r)) fail(`${mode} seed ${seed}`);
    rs.push(r);
  }
  if (okAll && !okAll(rs)) fail(`${mode} ${start}: over all seeds`);
}

// Growth: a well-tended village should double in about twenty years (GROWTH in sim.js); one left alone creeps up and levels off.
{
  const marks = [0, 10, 20, 30, 40, 60];
  console.log('\nGrowth, farm start: folk left alone | tended (fields and camps as needed), 60 years');
  console.log('seed', marks.map(y => pad('a' + y)).join(''), ' |', marks.map(y => pad('t' + y)).join(''), pad('dbl'));
  const dbl = [], a20 = [], t20 = [], t40 = [];
  for (let seed = 1; seed <= 5; seed++) {
    const a = run(seed, 60, 'start'), t = run(seed, 60, 'add');
    const d = t.folk.findIndex(f => f >= 2 * t.folk[0]);
    dbl.push(d); a20.push(a.folk[20]); t20.push(t.folk[20]); t40.push(t.folk[40]);
    console.log(pad(seed, 4), marks.map(y => pad(a.folk[y])).join(''), ' |', marks.map(y => pad(t.folk[y])).join(''), pad(d));
    if (Math.max(...a.folk.slice(10)) > 140) fail(`growth seed ${seed}: left alone grew past 140`);
  }
  const mean = v => v.reduce((x, y) => x + y, 0) / v.length;
  console.log(`mean: doubling ${mean(dbl).toFixed(1)} years; left alone y20 ${mean(a20).toFixed(0)}; tended y20 ${mean(t20).toFixed(0)}, y40 ${mean(t40).toFixed(0)}`);
  if (dbl.some(d => d < 0) || mean(dbl) > 27) fail('tended village does not double in about twenty years');
  if (mean(a20) < 75 || mean(a20) > 115) fail('left alone, folk do not creep up and level off');
  if (mean(t20) < 120 || mean(t40) < 180) fail('tended growth off target');
}

// Works: wood, stone and clay, felling and regrowth, cold without a woodcutters' camp.
{
  console.log('\nAdding fields, camps, a quarry, a clay pit and a granary, 100 years');
  console.log('seed', ['y0', 'y50', 'y100'].map(x => pad(x)).join(''), pad('cold'), pad('cyears'), pad('fwyrs'), pad('minwd'), pad('house0'), pad('houses'), pad('felled'), pad('regrow'), pad('stone'), pad('pots'), pad('granry'));
  for (let seed = 1; seed <= 5; seed++) {
    const r = run(seed, 100, 'all');
    const st = r.st;
    console.log(pad(seed, 4), [0, 50, 100].map(y => pad(r.folk[y])).join(''), pad(r.cold), pad(r.coldYears), pad(r.woodColdYears), pad(Math.round(r.minWood)), pad(r.houses0), pad(r.houses), pad(r.maxFelled), pad(r.regrown),
      pad(Math.round(st.works.filter(w => w.type === 'quarry').reduce((a, w) => a + w.taken, 0))), pad(Math.round(st.pots)), pad(st.buildings.some(b => b.type === 'granary' && b.built) ? 'yes' : 'no'));
    if (r.minWood < 0) fail(`all seed ${seed}: wood went below nothing`);
    if (!(r.houses > r.houses0)) fail(`all seed ${seed}: no houses built`);
    if (!(r.maxFelled > 0 && r.regrown > 0)) fail(`all seed ${seed}: no felling or no regrowth`);
    // once folk pass ~300 the four camps can no longer keep every hearth lit: the woods are the limit
    if (r.woodColdYears > 15) fail(`all seed ${seed}: ${r.woodColdYears} years of cold deaths with firewood short`);
    { const m = Math.round(r.folk.slice(90).reduce((a, c) => a + c, 0) / 11); if (m < 200) fail(`all seed ${seed}: folk (mean of years 90-100) ${m}`); } // one year swings with late famines
    // pastures keep the flocks growing with the village, so folk stay clad
    if (PASTURE && r.cladOk < (BREAD ? 75 : 85)) fail(`all seed ${seed}: well clad only ${r.cladOk} years of 100`);
  }
  console.log('\nStarting fields with the woodcutters\' camp taken away, 50 years (against the same with the camp)');
  console.log('seed', pad('camp'), pad('nocamp'), pad('cold'), pad('cyears'));
  let sumA = 0, sumB = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const a = run(seed, 50, 'start'), b = run(seed, 50, 'nocamp');
    const mean = r => r.folk.slice(25).reduce((x, y) => x + y, 0) / 26;
    sumA += mean(a); sumB += mean(b);
    console.log(pad(seed, 4), pad(a.folk[50]), pad(b.folk[50]), pad(b.cold), pad(b.coldYears));
    if (!(b.cold > 0)) fail(`nocamp seed ${seed}: no cold deaths`);
    if (!(b.folk[50] < a.folk[50])) fail(`nocamp seed ${seed}: folk not lower without the camp`);
  }
  console.log(`mean folk over years 25-50: with camp ${(sumA / 5).toFixed(0)}, without ${(sumB / 5).toFixed(0)}`);
}

// Workshops: clothing, tools and copper, against the same without the tannery and weaving shed, and without any workshop.
{
  console.log('\nWorkshops, 100 years: all three, smithy only (no tannery or weaving shed), none');
  console.log('seed', pad('y100'), pad('clad70'), pad('cladmn'), pad('cold'), pad('cuTool'), pad('cuYrs'), '|', pad('y100'), pad('clad70'), pad('cold'), '|', pad('y100'), pad('cold'));
  let fa = 0, fn = 0, ca = 0, cb = 0, pa = 0, pb = 0, cu = 0, cuSeeds = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const a = run(seed, 100, 'all'), b = run(seed, 100, 'nocloth'), n = run(seed, 100, 'noshops');
    const mined = a.st.works.some(w => w.type === 'mine');
    const made = !!a.st.told.cutools;
    console.log(pad(seed, 4), pad(a.folk[100]), pad(a.cladOk), pad(a.cladMin.toFixed(2)), pad(a.cold), pad(made ? 'yes' : mined ? 'no' : '-'), pad(mined ? a.cuHeld : '-'), '|', pad(b.folk[100]), pad(b.cladOk), pad(b.cold), '|', pad(n.folk[100]), pad(n.cold));
    fa += a.folk.slice(50).reduce((x, y) => x + y, 0) / 51; fn += n.folk.slice(50).reduce((x, y) => x + y, 0) / 51;
    ca += a.cold; cb += b.cold; pa += a.folk.reduce((x, y) => x + y, 0); pb += b.folk.reduce((x, y) => x + y, 0);
    if (mined) { cuSeeds++; if (made) cu++; }
    // with pastures hedged as the village grows, folk stay well clad nearly all the century
    if (a.cladOk < (PASTURE ? (BREAD ? 75 : 85) : 40)) fail(`workshops seed ${seed}: well clad only ${a.cladOk} years of 100`);
    // without the weaving shed and tannery, homespun wastes the wool and hides and folk go worse clad
    if (!(b.cladMin < 0.5 || b.cladOk < a.cladOk)) fail(`no tannery or weaver seed ${seed}: clad no worse than with them`);
  }
  console.log(`mean folk over years 50-100: with workshops ${(fa / 5).toFixed(0)}, without ${(fn / 5).toFixed(0)}; cold deaths with ${ca} (${(ca / pa * 1000).toFixed(1)} a thousand folk-years), without tannery and weaver ${cb} (${(cb / pb * 1000).toFixed(1)}); copper tools on ${cu} of ${cuSeeds} seeds with a mine`);
  // the workshops' worth shows in clothing and tools, not much in numbers while wood and the herd hold growth back
  if (fa < fn * 0.9) fail('folk much fewer with workshops than without');
  if (!(cb / pb > ca / pa)) fail('cold deaths (per head) not higher without tannery and weaver');
  if (cu < cuSeeds) fail('copper tools not made on every seed with a mine');
}

// More workshops: a village that raises another weaving shed or smithy when those it has are overworked,
// against the same keeping one of each. The work is shared out, so it should be as well clad and as well tooled.
{
  console.log('\nMore workshops, 100 years: more weaving sheds and smithies when overworked | one of each');
  console.log('seed', pad('sheds'), pad('smiths'), pad('y100'), pad('clad70'), pad('cold'), pad('feMade'), '|', pad('y100'), pad('clad70'), pad('cold'), pad('feMade'));
  let fm = 0, fa = 0, cm = 0, ca = 0, many = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const m = run(seed, 100, 'more'), a = run(seed, 100, 'all');
    const n = t => m.st.buildings.filter(b => b.type === t && b.built).length, fe = r => r.st.made ? r.st.made.fe : 0;
    console.log(pad(seed, 4), pad(n('weaver')), pad(n('smithy')), pad(m.folk[100]), pad(m.cladOk), pad(m.cold), pad(fe(m)), '|', pad(a.folk[100]), pad(a.cladOk), pad(a.cold), pad(fe(a)));
    fm += m.folk.slice(50).reduce((x, y) => x + y, 0) / 51; fa += a.folk.slice(50).reduce((x, y) => x + y, 0) / 51;
    cm += m.cold; ca += a.cold;
    if (n('weaver') > 1 || n('smithy') > 1) many++;
    if (m.cladOk < a.cladOk - 5) fail(`more workshops seed ${seed}: well clad ${m.cladOk} years, against ${a.cladOk} with one of each`);
  }
  console.log(`mean folk over years 50-100: with more ${(fm / 5).toFixed(0)}, one of each ${(fa / 5).toFixed(0)}; cold deaths ${cm} against ${ca}; more than one raised on ${many} of 5 seeds`);
  if (many < 2) fail('a second weaving shed or smithy raised on fewer than 2 seeds');
  if (cm > ca) fail('more cold deaths with more workshops');
  if (fm < fa * 0.95) fail('folk fewer with more workshops');
}

// Iron: the bloomery, bog iron, then the iron mine.
{
  console.log('\nIron, 100 years with all works: year the bloomery was raised, first iron, iron mine unlocked; years with iron tools, with copper tools');
  console.log('seed', pad('bog@'), pad('bloom'), pad('iron'), pad('mineOK'), pad('feYrs'), pad('cuYrs'), pad('cuMade'), pad('feMade'), pad('y100'));
  let reach = 0, madeIron = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const r = run(seed, 100, 'all'), w = r.world, st = r.st, N = w.N;
    const bogD = Math.min(...w.deposits.filter(d => d.kind === 'bogiron').map(d => Math.min(...d.tiles.map(t => Math.hypot(t % N + 0.5 - st.x / w.TILE, Math.floor(t / N) + 0.5 - st.y / w.TILE)))));
    const inReach = bogD <= 40 && !!st.told.cutools;
    if (inReach) { reach++; if (r.iron.first != null) madeIron++; }
    const m = st.made || { cu: 0, fe: 0 };
    console.log(pad(seed, 4), pad(isFinite(bogD) ? Math.round(bogD) : '-'), pad(r.iron.bloomery ?? '-'), pad(r.iron.first ?? '-'), pad(r.iron.mineOpen ?? '-'), pad(r.iron.feHeld), pad(r.cuHeld), pad(Math.round(m.cu)), pad(Math.round(m.fe)), pad(r.folk[100]));
    if (r.iron.early) fail(`iron seed ${seed}: an iron mine set before twenty iron tools`);
    if (r.iron.first != null && !(r.iron.bloomery <= r.iron.first)) fail(`iron seed ${seed}: iron before the bloomery`);
  }
  console.log(`iron made within 100 years on ${madeIron} of ${reach} seeds with bog iron in reach and copper tools made`);
  if (madeIron < Math.ceil(reach * 0.6)) fail('iron made on too few seeds');
}

// A bad year with low stores brings hunger deaths.
{
  const world = generateWorld(1);
  const s = newSim(1, world), st = s.settlements[0];
  for (let k = 0; k < 40; k++) step(s, world);
  // force a ruined year: empty the stores before spring and spoil the weather
  let total = 0;
  for (let t = 0; t < 10; t++) {
    const c = JSON.parse(JSON.stringify(s)), cs = c.settlements[0];
    cs.store.grain = cs.fields.length * 0.25; cs.store.fish = cs.store.meat = cs.store.milk = cs.store.wild = 0;
    c.rng = (c.rng + t * 7919) >>> 0;
    step(c, world); cs.weather = 0.45; for (let k = 0; k < 7; k++) { step(c, world); if (c.season === 1) cs.weather = 0.45; total += cs.last.deaths.hunger; }
  }
  console.log(`\nBad year on empty stores: ${(total / 10).toFixed(1)} hunger deaths on average`);
  if (total / 10 < 3) fail('bad year too gentle');
}

// Tracks: a quarry and a camp each get a way trodden to the roads, over land, never over a field.
{
  console.log('\nTracks to the works, farm start');
  for (let seed = 1; seed <= 5; seed++) {
    const world = generateWorld(seed), s = newSim(seed, world), st = s.settlements[0], N = world.N, T = world.TILE;
    addWorkNear(s, world, 'quarry');
    for (let k = 0; k < 6; k++) addFieldNear(s, world);
    const things = [st.works.find(w => w.type === 'wood'), st.works.find(w => w.type === 'quarry')];
    const lines = [];
    for (const w of things) {
      if (!w) { fail(`tracks seed ${seed}: work missing`); continue; }
      const t = st.tracks.find(q => q.from === w.tile);
      if (!t) { fail(`tracks seed ${seed}: no track to the ${w.type}`); continue; }
      const end = t.pts[t.pts.length - 1], net = network(world, s, t), q = nearestOn(net, end[0], end[1]);
      let wet = 0;
      for (const [x, y] of t.pts) if (world.tiles[Math.floor(y / T) * N + Math.floor(x / T)] === 1) wet++;
      lines.push(`${w.type} ${t.pts.length} pts, ends ${(q.d / T).toFixed(2)} tiles from the way`);
      if (q.d > T) fail(`tracks seed ${seed}: ${w.type} track ends ${q.d.toFixed(1)} px from the network`);
      if (wet) fail(`tracks seed ${seed}: ${w.type} track crosses water`);
    }
    const on = trackTiles(world, st), bad = st.fields.filter(f => on.has(f));
    if (bad.length) fail(`tracks seed ${seed}: ${bad.length} field tiles on a track`);
    console.log(pad(seed, 4), lines.join('; '), `; fields on tracks ${bad.length}`);
  }
}

// The voices, the reeve and the happenings: petitions and happenings come, moods stay in bounds, and few leave.
// 'alone' lets every card lapse (petitions unanswered, happenings the do-nothing answer); 'advised' takes the reeve's advice on
// happenings and refuses petitions (this player builds nothing, so it could keep no promise). The band wanders.
{
  console.log('\nVoices, 60 years: petitions, happenings, mean heart (years 10-60), lowest voice, folk who left, promises kept/broken, folk at y60');
  console.log('start   seed  answers   asks  haps  heart  lowest  left  kept  broke   folk');
  let asks = 0, haps = 0, runs = 0;
  for (const start of ['farm', 'fish', 'band']) for (const seed of [1, 2, 3]) for (const mode of ['alone', 'advised']) {
    const world = generateWorld(seed), s = newSim(seed, world, start);
    let a = 0, hp = 0, heart = 0, n = 0, low = 100;
    for (let k = 0; k < 240; k++) {
      step(s, world);
      const c = openCard(s);
      if (c) { if (c.kind === 'petition') a++; else hp++; if (mode === 'advised') answerCard(s, c.kind === 'petition' ? 1 : c.advise); }
      if (s.year > 10) { heart += heartOf(s); n++; for (const v of voicesView(s)) low = Math.min(low, v.mood); }
    }
    const v = s.voices, folk = folkOf(s.settlements[0]);
    asks += a; haps += hp; runs++;
    console.log(`${start.padEnd(6)} ${pad(seed, 5)}  ${mode.padEnd(7)} ${pad(a)} ${pad(hp, 5)} ${pad((heart / n).toFixed(0))} ${pad(low.toFixed(0), 7)} ${pad(v.left, 5)} ${pad(v.kept, 5)} ${pad(v.broken, 6)} ${pad(folk)}`);
    if (v.left > folk * 0.25) fail(`${start} seed ${seed} ${mode}: ${v.left} folk left in 60 years`);
    if (heart / n < 25 || heart / n > 85) fail(`${start} seed ${seed} ${mode}: mean heart ${(heart / n).toFixed(0)} out of bounds`);
  }
  if (asks < runs * 2) fail(`too few petitions: ${asks} in ${runs} runs`);
  // the reeve's own worth: a farm start left alone, 60 years, with him and without (mean folk of years 20-60)
  const alone = (seed, on) => { const world = generateWorld(seed), s = newSim(seed, world, 'farm'); s.voices.reeve.on = on; let f = 0;
    for (let k = 0; k < 240; k++) { step(s, world); if (k >= 80) f += folkOf(s.settlements[0]) / 160; } return f; };
  const wi = [1, 2, 3, 4, 5].map(q => alone(q, true)), wo = [1, 2, 3, 4, 5].map(q => alone(q, false));
  console.log(`farm left alone, mean folk years 20-60: with the reeve ${wi.map(v => v.toFixed(0)).join(' ')}, without ${wo.map(v => v.toFixed(0)).join(' ')}`);
  if (Math.max(...wi) > 160) fail('left alone with the reeve, the village does not level off');

  if (haps < runs * 2) fail(`too few happenings: ${haps} in ${runs} runs`);
}

// Growth marks: a player who only marks ground once (Crafts in a ring 6-10 tiles out, Farmland 10-20 on the east,
// Homes 9-17 on the west, Keep clear a block to the south) and leaves the rest to the reeve. He should beat the
// village left alone clearly, lay nothing in Keep clear, keep his strips mostly in Farmland and his buildings in Crafts,
// and fill the Homes mark with cottages first. Marks survive a save.
{
  console.log('\nGrowth marks, farm start, 60 years (marked once, the reeve does the rest): folk y20 | y40 | y60, what he laid, homes in the mark');
  const f20 = [], f40 = [];
  for (const seed of [1, 2, 3, 4, 5]) {
    const world = generateWorld(seed), s = newSim(seed, world, 'farm'), st = s.settlements[0], N = world.N, T = world.TILE;
    const cx = st.x / T, cy = st.y / T, kinds = { craft: [], land: [], home: [], clear: [] };
    for (let j = 0; j < N * N; j++) {
      if (world.tiles[j] !== 0) continue;
      const dx = j % N + 0.5 - cx, dy = Math.floor(j / N) + 0.5 - cy, d = Math.hypot(dx, dy);
      if (d >= 6 && d < 10) kinds.craft.push(j);
      else if (d > 9 && d < 17 && dx < -3 && !st.fields.includes(j)) kinds.home.push(j);
      else if (d >= 18 && d < 26 && Math.abs(dx) < 5 && dy > 0) kinds.clear.push(j);
      else if (d >= 10 && d < 24) kinds.land.push(j);
    }
    for (const k in kinds) paintMarks(st, world, kinds[k], k);
    const before = new Set([...st.fields, ...st.works.map(w => w.tile), ...st.buildings.map(b => b.tile)]);
    const laid = {}, folk = [];
    for (let k = 0; k < 240; k++) {
      for (const t of step(s, world) || []) if (/reeve has laid/.test(t)) { const w = t.replace(/.*laid out (an? )?/, '').replace(/ in the.*|\./g, ''); laid[w] = (laid[w] || 0) + 1; }
      if (k % 4 === 3) folk.push(folkOf(st));
    }
    const hm = new Set(kinds.home), inHome = (st.homes || []).filter(h => hm.has(Math.floor(h.y / T) * N + Math.floor(h.x / T))).length;
    const onClear = [...st.fields, ...st.works.map(w => w.tile), ...st.buildings.map(b => b.tile)].filter(j => !before.has(j) && markAt(st, j) === 'clear').length
      + (st.homes || []).filter(h => markAt(st, Math.floor(h.y / T) * N + Math.floor(h.x / T)) === 'clear').length;
    const strips = [...st.plots, ...(st.coppices || []), ...(st.pastures || [])].filter(q => !q.tiles.some(t => before.has(t)));
    const offLand = strips.filter(q => q.tiles.filter(t => markAt(st, t) === 'land').length < q.tiles.length * 0.6).length;
    const offCraft = st.buildings.filter(b => !before.has(b.tile) && markAt(st, b.tile) !== 'craft').length;
    f20.push(folk[19]); f40.push(folk[39]);
    console.log(pad(seed, 4), pad(folk[19]), pad(folk[39]), pad(folk[59]), ' ', Object.entries(laid).map(([k, n]) => `${n} ${k}`).join(', '), `; homes ${inHome} of ${(st.homes || []).length}`);
    if (onClear) fail(`marks seed ${seed}: ${onClear} things laid in Keep clear`);
    if (offLand) fail(`marks seed ${seed}: ${offLand} strips laid mostly outside Farmland`);
    if (offCraft) fail(`marks seed ${seed}: ${offCraft} buildings laid outside Crafts`);
    if (inHome < Math.min(20, (st.homes || []).length * 0.3)) fail(`marks seed ${seed}: only ${inHome} cottages in the Homes mark`);
    const r = JSON.parse(JSON.stringify(s));
    if (JSON.stringify(r.settlements[0].marks) !== JSON.stringify(st.marks)) fail('marks do not survive a save');
  }
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  console.log(`mean folk y20 ${mean(f20).toFixed(0)}, y40 ${mean(f40).toFixed(0)} (left alone ~100, tended ~150 / ~300)`);
  if (mean(f20) < 130) fail('marked and left to the reeve, the village grows too little by year 20');
  if (mean(f40) < 170) fail('marked and left to the reeve, the village grows too little by year 40');
}

// Determinism and save/resume.
{
  for (const start of ['farm', 'fish', 'band']) {
    const go = (n, cut) => {
      const world = generateWorld(3);
      let s = newSim(3, world, start);
      for (let k = 0; k < n; k++) { if (k === cut) s = JSON.parse(JSON.stringify(s)); if (k === 30 && start === 'band') settle(s, world); step(s, world); }
      return JSON.stringify(s);
    };
    const a = go(200, -1), b = go(200, -1), c = go(200, 77);
    console.log(`${start}: same seed twice identical: ${a === b}; saved and resumed identical: ${a === c}`);
    if (a !== b) fail(start + ' not deterministic');
    if (a !== c) fail(start + ' save/resume differs');
  }
}

// Tracks join the roads only where the roads are drawn: none runs to the hidden end of a road that
// stops short of the sea. Seed 1 has such a road; the clay pit and smithy sit right by its hidden end.
{
  const world = generateWorld(1), s = newSim(1, world, 'farm'), st = s.settlements[0];
  Object.assign(st.store, { stone: 500, wood: 500, clay: 200 });
  for (const [t, x, y] of [['claypit', 79, 52], ['smithy', 77, 51], ['longhouse', 71, 48]]) toggleWork(s, world, t, y * world.N + x);
  for (let k = 0; k < 40; k++) step(s, world);
  const roads = world.roads.map(r => ({ pts: r.shown || r.pts }));
  let off = 0;
  for (const t of st.tracks) {
    const at = t.lane ? t.pts[0] : t.pts[t.pts.length - 1];
    const lines = roads.concat(st.tracks.filter(o => o !== t).map(o => ({ pts: o.pts })));
    if (nearestOn(lines, at[0], at[1]).d > 2) off++;
  }
  console.log(`tracks joining a hidden road end: ${off} of ${st.tracks.length}`);
  if (off) fail(off + ' tracks join a road where it is not drawn');
}

console.log(bad ? `\n${bad} failures` : '\nall good');
process.exit(bad ? 1 : 0);
