// Runs rough villages headless and checks they live, level off, and are deterministic and fast.
// Usage: node tools/roughcheck.mjs  (exits non-zero on failure)
import { newRough, stepRough, roughFolk, roughKinds } from '../src/rough.js';
import { regionOf } from '../src/homeland.js';
import { generateWorld } from '../src/world.js';
import { newSim, step, folkOf } from '../src/sim.js';

let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const pad = (v, n = 6) => String(v).padStart(n);

function runRough(o, years, from = null, y0 = 0) {
  const nb = from || newRough(o);
  const marks = {};
  for (let y = y0; y < years; y++) {
    for (let s = 0; s < 4; s++) stepRough({ season: s, year: y, seed: 1 }, nb);
    if ([9, 24, 49, 99].includes(y)) marks[y + 1] = roughFolk(nb);
  }
  return { nb, marks };
}

// 1. Alone for 100 years.
const cases = [];
let id = 1;
for (const k in roughKinds()) cases.push({ label: `kind ${k}`, o: { ...roughKinds()[k], id: id++, name: k, seed: 7 } });
for (let seed = 1; seed <= 5; seed++) {
  const g = regionOf(seed);
  for (const i of [0, 1, 2].map(j => Math.floor(j * g.sites.length / 3))) {
    const s = g.sites[i];
    cases.push({ label: `r${seed} ${s.name} ${s.kind}`, o: { ...s.rough, id: id++, name: s.name, kind: s.kind, seed } });
  }
}
console.log('village                         start  y10  y25  y50 y100 | grain  wood hides  wool cloth tools acres');
let out = 0;
for (const c of cases) {
  const start = roughFolk(newRough(c.o));
  const { nb: v, marks } = runRough(c.o, 100);
  const S = v.store, f = roughFolk(v);
  console.log(c.label.slice(0, 30).padEnd(30), pad(start), [10, 25, 50, 100].map(y => pad(marks[y] ?? 0, 4)).join(' '), '|',
    [S.grain, S.wood, S.hides, S.wool, S.clothing, S.tools + S.coppertools + S.irontools].map(x => pad(Math.round(x), 5)).join(' '), pad(v.acres, 5));
  if (f < 40 || f > 250) { out++; console.log('   outside 40..250:', c.label, f); }
}
if (out > 1) fail(`${out} of ${cases.length} runs ended outside 40..250 folk`);

// 2. Determinism, and save and resume.
{
  const o = { ...roughKinds().hill, id: 3, name: 'x', seed: 11 };
  const a = JSON.stringify(runRough(o, 50).nb), b = JSON.stringify(runRough(o, 50).nb);
  if (a !== b) fail('same input gave different villages at year 50');
  const half = runRough(o, 30).nb;
  const resumed = runRough(o, 60, JSON.parse(JSON.stringify(half)), 30).nb;
  if (JSON.stringify(resumed) !== JSON.stringify(runRough(o, 60).nb)) fail('save and resume at year 30 differs at year 60');
  else console.log('determinism and save/resume: ok');
}

// 3. Speed.
{
  const vs = cases.slice(0, 20).map(c => newRough(c.o));
  while (vs.length < 20) vs.push(newRough({ ...roughKinds().farm, id: vs.length, seed: vs.length }));
  const t0 = performance.now();
  for (let y = 0; y < 100; y++) for (let s = 0; s < 4; s++) for (const v of vs) stepRough({ season: s, year: y }, v);
  const ms = (performance.now() - t0) / (400 * 20);
  console.log(`speed: ${ms.toFixed(4)} ms a season`);
  if (ms > 0.5) fail(`too slow: ${ms} ms a season`);
}

// 4. Comparison with a home farm village left with its start (report only).
console.log('compare (home farm left alone vs rough farm): y10 y25 y50');
for (let seed = 1; seed <= 3; seed++) {
  const world = generateWorld(seed), s = newSim(seed, world, 'farm'), st = s.settlements[0];
  const home = {};
  for (let y = 0; y < 50; y++) { for (let k = 0; k < 4; k++) step(s, world); if ([9, 24, 49].includes(y)) home[y + 1] = folkOf(st); }
  const { marks } = runRough({ ...roughKinds().farm, id: 1, name: 'f', seed }, 50);
  console.log(`seed ${seed}  home ${[10, 25, 50].map(y => pad(home[y], 4)).join('')}   rough ${[10, 25, 50].map(y => pad(marks[y], 4)).join('')}`);
}

if (bad) { console.log(`${bad} failure(s)`); process.exit(1); }
console.log('roughcheck ok');
