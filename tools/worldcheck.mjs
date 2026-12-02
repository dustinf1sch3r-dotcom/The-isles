// The living villages (Dustin 2026-12-02): runs region games headless, the home village left alone, and checks that the
// world lives: villages differ in size by their land, some grow and some shrink, daughters are founded, trade goes between
// villages, runs are deterministic, save and resume give the same world, and the world costs little a season.
// Usage: node tools/worldcheck.mjs [years]   (exits non-zero on failure)
import { generateWorld } from '../src/world.js';
import { regionOf, homeLand } from '../src/homeland.js';
import { newSim, step, upgrade } from '../src/sim.js';
import { roughFolk } from '../src/rough.js';

const YEARS = +process.argv[2] || 200;
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const pad = (v, n = 5) => String(v).padStart(n);
const worlds = new Map();
function worldFor(seed, start) {
  const k = seed + start;
  if (!worlds.has(k)) { const g = regionOf(seed); worlds.set(k, generateWorld(seed, homeLand(g, g.starts.find(q => q.start === start).site))); }
  return worlds.get(k);
}
const folkAll = s => s.neighbours.filter(n => !n.dead).reduce((a, n) => a + roughFolk(n), 0);
const sig = s => JSON.stringify(s.neighbours.map(n => [n.id, n.dead ? 0 : roughFolk(n), Math.round(n.store.grain), n.acres, n.spare ?? -1]));

console.log(`world over ${YEARS} years, home village left alone`);
console.log('seed start  vill   y0  y50 y100 y200 | alive ruins daughters  small  big  grew shrank | deals/yr asks/yr ms/season');
const marks = [0, 50, 100, 200].filter(y => y <= YEARS);
for (const [seed, start] of [[1, 'farm'], [2, 'fish'], [3, 'farm'], [4, 'band'], [5, 'farm']]) {
  const world = worldFor(seed, start);
  const s = newSim(seed, world, start);
  const v0 = s.neighbours.length, at = {}, start0 = new Map(s.neighbours.map(n => [n.id, roughFolk(n)]));
  let deals = 0, asks = 0, ms = 0;
  at[0] = folkAll(s);
  for (let y = 1; y <= YEARS; y++) {
    for (let q = 0; q < 4; q++) {
      const t = performance.now(); step(s, world); ms += performance.now() - t;
      if (s.trade.ask) { asks++; s.trade.ask = null; }
    }
    deals += s.neighbours.reduce((a, n) => a + (n.dealt || []).filter(d => d.year === s.year - 1).length, 0);
    if (marks.includes(y)) at[y] = folkAll(s);
  }
  const live = s.neighbours.filter(n => !n.dead), ruins = s.neighbours.length - live.length;
  const daughters = s.neighbours.filter(n => n.founded).length;
  const sizes = live.map(roughFolk).sort((a, b) => a - b);
  const grew = live.filter(n => start0.has(n.id) && roughFolk(n) > start0.get(n.id) * 1.3).length;
  const shrank = s.neighbours.filter(n => start0.has(n.id) && (n.dead || roughFolk(n) < start0.get(n.id) * 0.8)).length;
  const home = s.settlements[0];
  const homeAsks = (s.chronicle || []).length;
  const per = ms / (YEARS * 4);
  console.log(pad(seed, 4), start.padEnd(5), pad(v0), marks.map(y => pad(at[y])).join(''), '|', pad(live.length), pad(ruins), pad(daughters, 9),
    pad(sizes[0] || 0, 6), pad(sizes[sizes.length - 1] || 0), pad(grew), pad(shrank, 6), '|', pad((deals / YEARS).toFixed(1), 8), pad((asks / YEARS).toFixed(2), 7), pad(per.toFixed(2), 9));
  void home; void homeAsks;
  // checks: the world lives and differs
  if (live.length < v0 * 0.6) fail(`seed ${seed}: only ${live.length} of ${v0} villages alive at ${YEARS}`);
  if (YEARS >= 100 && sizes[sizes.length - 1] < sizes[0] * 3) fail(`seed ${seed}: villages all alike (${sizes[0]}..${sizes[sizes.length - 1]})`);
  if (YEARS >= 150 && daughters < 1) fail(`seed ${seed}: no daughter village in ${YEARS} years`);
  if (deals / YEARS < 1) fail(`seed ${seed}: little trade between villages (${(deals / YEARS).toFixed(1)} a year)`);
  if (YEARS >= 100 && at[YEARS] > at[0] * 8) fail(`seed ${seed}: the world grew too fast (${at[0]} to ${at[YEARS]})`);
  if (YEARS >= 100 && at[YEARS] < at[0] * 0.8) fail(`seed ${seed}: the world shrank (${at[0]} to ${at[YEARS]})`);
  if (per > 3) fail(`seed ${seed}: ${per.toFixed(2)} ms a season`);
  if (seed === 1) {
    console.log('  biggest:', live.slice().sort((a, b) => roughFolk(b) - roughFolk(a)).slice(0, 4).map(n => `${n.name} ${n.kind} ${roughFolk(n)} (acres ${n.acres}/${n.acresMax})`).join(', '));
    console.log('  daughters:', s.neighbours.filter(n => n.founded).map(n => `${n.name} y${n.founded.year} from ${s.neighbours.find(m => m.id === n.founded.from).name} now ${n.dead ? 'ruin' : roughFolk(n)}`).join('; ') || 'none');
    console.log('  news:', (s.news || []).slice(-5).map(x => `y${x.year} ${x.text}`).join(' | '));
  }
}

// determinism, and save/resume through JSON (as the browser's save)
{
  const world = worldFor(1, 'farm');
  const a = newSim(1, world, 'farm'), b = newSim(1, world, 'farm');
  for (let i = 0; i < 160; i++) { step(a, world); step(b, world); }
  if (sig(a) !== sig(b)) fail('two runs from one seed differ');
  let c = upgrade(JSON.parse(JSON.stringify(a)), world);
  for (let i = 0; i < 160; i++) { step(a, world); step(c, world); }
  if (sig(a) !== sig(c)) fail('save and resume differ');
  // a save from before the living villages (only the first neighbour): the rest join on load
  const old = newSim(1, world, 'farm');
  old.neighbours = old.neighbours.slice(0, 1); delete old.living; delete old.neighbours[0].links; old.v = 3;
  const up = upgrade(JSON.parse(JSON.stringify(old)), world);
  if (up.neighbours.length !== a.neighbours.filter(n => !n.founded).length) fail(`an old save gets ${up.neighbours.length} villages`);
  for (let i = 0; i < 8; i++) step(up, world);
  console.log('determinism, save and resume, old save:', bad ? 'see above' : 'ok');
  console.log('save size of the world at 80 years:', Math.round(JSON.stringify(a.neighbours).length / 1024), 'KB');
}
if (bad) { console.log(`worldcheck: ${bad} failed`); process.exit(1); }
console.log('worldcheck ok');
