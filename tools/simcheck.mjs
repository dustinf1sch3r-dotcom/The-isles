// Runs the settlement headless and checks it behaves. Usage: node tools/simcheck.mjs
// Exits non-zero if a target or the determinism checks fail.
import { generateWorld } from '../src/world.js';
import { newSim, step, folkOf, needOf, canFarm, toggleField, settle, canWork, toggleWork, bestCampTile, MAX_CAMPS } from '../src/sim.js';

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

// Set a work of a type on the nearest tile that will take one.
function addWorkNear(state, world, type) {
  const st = state.settlements[0], N = world.N, vx = st.x / world.TILE, vy = st.y / world.TILE, cand = [];
  for (let i = 0; i < N * N; i++) if (canWork(state, world, type, i)) cand.push([Math.hypot(i % N - vx, Math.floor(i / N) - vy), i]);
  cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (type === 'wood') { const t = bestCampTile(state, world); return t >= 0 && toggleWork(state, world, type, t); }
  return cand.length ? toggleWork(state, world, type, cand[0][1]) : false;
}

// mode: 'start' as begun; 'none' no fields; 'add' fields and woodcutters' camps as needed;
// 'all' like 'add' plus a quarry, a clay pit and a granary; 'nocamp' the woodcutters' camp taken away.
function run(seed, years, mode, start = 'farm', settleAt = -1) {
  const world = generateWorld(seed);
  const s = newSim(seed, world, start);
  const st = s.settlements[0];
  if (mode === 'none') st.fields.length = 0;
  if (mode === 'nocamp') st.works.length = 0;
  const folk = [folkOf(st)];
  let hunger = 0, hungryYears = 0, dip = false, regrow = false, cold = 0, coldYears = 0, minWood = Infinity, maxFelled = 0, regrown = 0;
  const houses0 = st.houses;
  const adds = mode === 'add' || mode === 'all';
  for (let y = 0; y < years; y++) {
    const h0 = hunger, c0 = cold;
    if (y === settleAt) settle(s, world);
    if (adds && st.kind !== 'band') {
      if (st.store.wood < folkOf(st) * 0.5 && st.works.filter(w => w.type === 'wood').length < MAX_CAMPS) addWorkNear(s, world, 'wood');
      for (const w of st.works.filter(w => w.type === 'wood' && w.cleared)) { st.works.splice(st.works.indexOf(w), 1); addWorkNear(s, world, 'wood'); }
      if (mode === 'all' && y >= 3) {
        if (!st.works.some(w => w.type === 'quarry')) addWorkNear(s, world, 'quarry');
        if (!st.works.some(w => w.type === 'claypit' && !w.spent)) addWorkNear(s, world, 'claypit');
        if (st.store.stone >= 30 && !st.buildings.some(b => b.type === 'granary')) addWorkNear(s, world, 'granary');
      }
    }
    for (let q = 0; q < 4; q++) {
      if (st.kind === 'band') {
        const site = st.sites[st.site], r0 = site.rich;
        step(s, world); hunger += st.last.deaths.hunger;
        if (st.sites[st.site] === site && site.rich < r0) dip = true;
        if (st.sites.some(z => z !== st.sites[st.site] && z.rich > 0 && z.rich < 1 && z.stays)) regrow = true;
        continue;
      }
      if (adds && st.sown >= st.fields.length && st.store.grain < needOf(st) * 6) addFieldNear(s, world);
      const before = Object.keys(st.felled);
      step(s, world);
      for (const k of before) if (!(k in st.felled)) regrown++;
      hunger += st.last.deaths.hunger; cold += st.last.deaths.cold || 0;
      minWood = Math.min(minWood, st.store.wood);
      maxFelled = Math.max(maxFelled, Object.keys(st.felled).length);
    }
    if (hunger > h0) hungryYears++;
    if (cold > c0) coldYears++;
    folk.push(folkOf(st));
  }
  return { folk, s, hunger, hungryYears, dip, regrow, sites: st.visited ? new Set(st.visited).size : 0, fields: st.fields.length,
    cold, coldYears, minWood, houses0, houses: st.houses, maxFelled, regrown, st };
}

const row = (seed, r, marks) => console.log(pad(seed, 4), marks.map(y => pad(r.folk[y])).join(''), pad(Math.min(...r.folk)), pad(Math.max(...r.folk)), pad(r.fields), pad(r.hunger), pad(r.hungryYears), pad(r.sites));

const scen = [
  ['Starting fields, full rations, 50 years', 50, 'start', [0, 10, 20, 30, 40, 50], r => { const e = r.folk[50]; return e >= 52 && e <= 88 && Math.min(...r.folk) > 30; }],
  ['Adding fields as stores run low, 100 years', 100, 'add', [0, 20, 40, 60, 80, 100], r => r.folk[100] >= 250 && r.folk[100] <= 450],
  ['No fields at all, 20 years', 20, 'none', [0, 5, 10, 15, 20], r => r.folk[20] < 60 && r.folk[20] > 5],
  ['Fishing hamlet, no fields, 50 years', 50, 'start', [0, 10, 20, 30, 40, 50], r => r.folk.slice(5).every(f => f >= 30 && f <= 75) && r.hungryYears >= 1, 'fish'],
  ['Fishing hamlet adding fields as stores run low, 100 years', 100, 'add', [0, 20, 40, 60, 80, 100], r => r.folk[100] > 120, 'fish'],
  ['Wandering band, never settling, 50 years', 50, 'start', [0, 10, 20, 30, 40, 50], r => r.folk.slice(5).every(f => f >= 18 && f <= 52) && r.sites >= 4 && r.dip && r.regrow, 'band'],
  ['Band settling in year 5, then adding fields, 100 years', 100, 'add', [0, 5, 20, 40, 60, 80, 100], r => r.folk[100] > 100, 'band', 5],
];
for (const [title, years, mode, marks, ok, start = 'farm', settleAt = -1] of scen) {
  console.log(`\n${title}`);
  console.log('seed', marks.map(y => pad('y' + y)).join(''), pad('min'), pad('max'), pad('fields'), pad('hunger'), pad('hyears'), pad('sites'));
  for (let seed = 1; seed <= 5; seed++) {
    const r = run(seed, years, mode, start, settleAt);
    row(seed, r, marks);
    if (!ok(r)) fail(`${mode} seed ${seed}`);
  }
}

// Works: wood, stone and clay, felling and regrowth, cold without a woodcutters' camp.
{
  console.log('\nAdding fields, camps, a quarry, a clay pit and a granary, 100 years');
  console.log('seed', ['y0', 'y50', 'y100'].map(x => pad(x)).join(''), pad('cold'), pad('cyears'), pad('minwd'), pad('house0'), pad('houses'), pad('felled'), pad('regrow'), pad('stone'), pad('pots'), pad('granry'));
  for (let seed = 1; seed <= 5; seed++) {
    const r = run(seed, 100, 'all');
    const st = r.st;
    console.log(pad(seed, 4), [0, 50, 100].map(y => pad(r.folk[y])).join(''), pad(r.cold), pad(r.coldYears), pad(Math.round(r.minWood)), pad(r.houses0), pad(r.houses), pad(r.maxFelled), pad(r.regrown),
      pad(Math.round(st.works.filter(w => w.type === 'quarry').reduce((a, w) => a + w.taken, 0))), pad(Math.round(st.pots)), pad(st.buildings.some(b => b.type === 'granary' && b.built) ? 'yes' : 'no'));
    if (r.minWood < 0) fail(`all seed ${seed}: wood went below nothing`);
    if (!(r.houses > r.houses0)) fail(`all seed ${seed}: no houses built`);
    if (!(r.maxFelled > 0 && r.regrown > 0)) fail(`all seed ${seed}: no felling or no regrowth`);
    if (r.coldYears > 4) fail(`all seed ${seed}: ${r.coldYears} cold years`);
    if (r.folk[100] < 200) fail(`all seed ${seed}: folk ${r.folk[100]}`);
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

console.log(bad ? `\n${bad} failures` : '\nall good');
process.exit(bad ? 1 : 0);
