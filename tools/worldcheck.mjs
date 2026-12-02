// The living villages (Dustin 2026-12-02): runs region games headless, the home village left alone, and checks that the
// world lives: villages differ in size by their land, some grow and some shrink, daughters are founded, trade goes between
// villages, runs are deterministic, save and resume give the same world, and the world costs little a season.
// Usage: node tools/worldcheck.mjs [years]   (exits non-zero on failure)
import { generateWorld } from '../src/world.js';
import { regionOf, homeLand } from '../src/homeland.js';
import { newSim, step, upgrade } from '../src/sim.js';
import { roughFolk } from '../src/rough.js';
import { knownOf, seenMask, sendScout, scoutPlan, depositsSeen, NEAR } from '../src/knowledge.js';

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

// the fog: what the player knows of the world
{
  const world = worldFor(1, 'farm'), g = regionOf(1), h = g.sites[world.site];
  const s = newSim(1, world, 'farm');
  const n0 = s.neighbours.filter(n => knownOf(s, n)).length, seen0 = seenMask(s).reduce((a, b) => a + b, 0);
  if (!knownOf(s, s.neighbours.find(n => n.id === 1))) fail('fog: the first neighbour is not known at the start');
  if (!seenMask(s)[h.y * 300 + h.x]) fail('fog: home is not seen');
  if (n0 > s.neighbours.length / 2) fail(`fog: ${n0} of ${s.neighbours.length} villages known at the start`);
  // a scout: away a season, then the land and villages it saw are known
  let plan = null;
  for (const [dx, dy] of [[0, 40], [40, 0], [-40, 0], [0, -40], [30, 30]]) { plan = scoutPlan(s, world, h.x + dx, h.y + dy); if (plan.ok) { sendScout(s, world, h.x + dx, h.y + dy); break; } }
  if (!plan || !plan.ok) fail('fog: no scout could be sent');
  if (s.settlements[0].away !== 1) fail('fog: the scout takes no hand');
  if (scoutPlan(s, world, h.x, h.y).ok) fail('fog: a scout sent to seen land');
  step(s, world);
  const seen1 = seenMask(s).reduce((a, b) => a + b, 0);
  if (seen1 <= seen0) fail('fog: the scout saw nothing');
  if (s.settlements[0].away) fail('fog: the scout did not come home');
  // over 50 years, trade news and pedlars make villages known
  const how = {};
  for (let i = 0; i < 200; i++) step(s, world);
  for (const n of s.neighbours) { const k = knownOf(s, n); if (k) how[k.how] = (how[k.how] || 0) + 1; }
  const n50 = s.neighbours.filter(n => knownOf(s, n)).length;
  if (!how.word) fail('fog: no pedlar in 50 years');
  if (n50 <= n0 + 2) fail(`fog: only ${n50} villages known after 50 years`);
  // determinism and save/resume with the knowledge model
  const a = newSim(1, world, 'farm'), b = newSim(1, world, 'farm');
  sendScout(a, world, h.x + 0, h.y + 40); sendScout(b, world, h.x + 0, h.y + 40);
  for (let i = 0; i < 100; i++) { step(a, world); step(b, world); }
  if (JSON.stringify(a.known) !== JSON.stringify(b.known)) fail('fog: two runs know differently');
  const c = upgrade(JSON.parse(JSON.stringify(a)), world);
  for (let i = 0; i < 100; i++) { step(a, world); step(c, world); }
  if (JSON.stringify(a.known) !== JSON.stringify(c.known) || sig(a) !== sig(c)) fail('fog: save and resume differ');
  console.log(`fog: ${n0} villages and ${seen0} tiles known at the start, ${seen1} after a scout; after 50 years ${n50} of ${s.neighbours.length} known`, JSON.stringify(how),
    `deposits seen ${depositsSeen(s, world).length}, knowledge ${Math.round(JSON.stringify(s.known).length / 1024)} KB`);
}
if (bad) { console.log(`worldcheck: ${bad} failed`); process.exit(1); }
console.log('worldcheck ok');
