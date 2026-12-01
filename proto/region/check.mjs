// node proto/region/check.mjs : checks the region generator over seeds 1..8.
import { generateRegion, components, DEPOSIT_KINDS, W, H } from '../../src/region/gen.js';
import { profileSites, NB_ROAD, NB_SEA } from '../../src/region/sites.js';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
let fails = 0;
const fail = (seed, msg) => { fails++; console.log(`  FAIL seed ${seed}: ${msg}`); };

function hash(g) {
  let x = 2166136261 >>> 0;
  const mix = v => { x = Math.imul(x ^ (v | 0), 16777619) >>> 0; };
  for (const k of ['h', 'rain', 'warm', 'fert']) for (const v of g[k]) mix(Math.round(v * 1e5));
  for (const k of ['river', 'lake', 'deposit', 'region', 'forest', 'terrain']) for (const v of g[k]) mix(v);
  for (const s of g.sites) { mix(s.x); mix(s.y); for (const c of s.name) mix(c.charCodeAt(0)); }
  return x.toString(16);
}

const siteCounts = [];
const seen = Object.fromEntries(DEPOSIT_KINDS.slice(1).map(k => [k, 0]));
console.log('seed  land%  east  west  w/e   islet  E h:w   rivers lakes sites regions  ms   kinds links  deposits');
const allKinds = new Set();
for (const seed of SEEDS) {
  const t0 = performance.now();
  const g = generateRegion(seed);
  const ms = performance.now() - t0;
  profileSites(g);
  const strip = x => JSON.stringify({ s: x.sites, l: x.links, st: x.starts });
  if (strip(g) !== strip(profileSites(generateRegion(seed)))) fail(seed, 'profiling not deterministic');
  const kinds = new Set();
  for (const s of g.sites) {
    if (!s.kind) fail(seed, `${s.name} has no kind`); else { kinds.add(s.kind); allKinds.add(s.kind); }
    if (!(s.folk >= 30 && s.folk <= 90)) fail(seed, `${s.name} has ${s.folk} folk`);
  }
  if (new Set(g.starts.map(st => st.site)).size !== g.starts.length) fail(seed, 'two starts share a site');
  for (const st of g.starts) {
    if (!(st.neighbour >= 0)) { fail(seed, `${st.start} start has no neighbour`); continue; }
    const A = g.sites[st.site], B = g.sites[st.neighbour], d = Math.hypot(A.x - B.x, A.y - B.y);
    const same = g.isle[A.y * W + A.x] === g.isle[B.y * W + B.x];
    if (!((same && d <= NB_ROAD) || d <= NB_SEA)) fail(seed, `${st.start} start neighbour ${d.toFixed(0)} tiles off`);
  }
  if (hash(g) !== hash(generateRegion(seed))) fail(seed, 'not deterministic');

  let landN = 0; for (let i = 0; i < W * H; i++) landN += g.land[i];
  const lf = landN / (W * H);
  if (lf < 0.35 || lf > 0.6) fail(seed, `land fraction ${lf.toFixed(2)}`);

  const c = components(i => g.land[i]);
  const parts = c.sizes.map((n, id) => ({ n, id })).slice(1).sort((a, b) => b.n - a.n);
  const box = id => { let x0 = W, x1 = 0, y0 = H, y1 = 0, sx = 0, n = 0;
    for (let i = 0; i < W * H; i++) if (c.label[i] === id) { const x = i % W, y = (i / W) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sx += x; n++; }
    return { w: x1 - x0 + 1, h: y1 - y0 + 1, cx: sx / n }; };
  const [E, Wst, third] = parts;
  const be = box(E.id), bw = box(Wst.id), ratio = Wst.n / E.n;
  if (be.cx <= bw.cx) fail(seed, 'largest land is not in the east');
  if (ratio < 0.25 || ratio > 0.6) fail(seed, `west/east ${ratio.toFixed(2)}`);
  const islet = third ? third.n : 0;
  if (islet > 0.1 * Wst.n) fail(seed, `islet too big (${islet})`);
  if (be.h <= be.w) fail(seed, 'east island not taller than wide');

  // every river runs down to the sea or a lake
  let rivers = 0;
  for (let i = 0; i < W * H; i++) {
    if (!g.river[i]) continue; rivers++;
    let j = i, steps = 0;
    while (g.land[j] && !g.lake[j] && steps < W * H) { j = g.parent[j]; steps++; if (j < 0) break; }
    if (j < 0 || (g.land[j] && !g.lake[j])) { fail(seed, `river at ${i % W},${(i / W) | 0} goes nowhere`); break; }
  }
  const lakes = components(i => g.lake[i]).sizes.length - 1;
  if (g.sites.length < 12 || g.sites.length > 20) fail(seed, `${g.sites.length} sites`);
  siteCounts.push(g.sites.length);
  if (!g.clusters.some(c => c.kind === 'copper')) fail(seed, 'no copper');
  if (ms > 1500) fail(seed, `slow: ${ms.toFixed(0)} ms`);

  const dk = {};
  for (const cl of g.clusters) dk[cl.kind] = (dk[cl.kind] || 0) + 1;
  for (const k in seen) if (dk[k]) seen[k]++;
  const dstr = DEPOSIT_KINDS.slice(1).map(k => `${k.slice(0, 4)}${dk[k] || 0}`).join(' ');
  console.log(`${String(seed).padEnd(5)} ${(lf * 100).toFixed(0).padStart(4)}  ${String(E.n).padStart(5)} ${String(Wst.n).padStart(5)}  ${ratio.toFixed(2)}  ${String(islet).padStart(5)}  ${be.h}:${be.w}`.padEnd(48)
    + `${String(rivers).padStart(5)} ${String(lakes).padStart(5)} ${String(g.sites.length).padStart(5)} ${String(g.regions.length).padStart(5)}  ${ms.toFixed(0).padStart(5)}  ${String(kinds.size).padStart(5)} ${String(g.links.length).padStart(5)}  ${dstr}`);
}
for (const k in seen) if (seen[k] < Math.ceil(SEEDS.length * 0.75)) { fails++; console.log(`  FAIL deposit ${k} on only ${seen[k]} of ${SEEDS.length} seeds`); }
if (allKinds.size < 4) { fails++; console.log(`  FAIL only kinds ${[...allKinds]} across seeds`); }
if (new Set(siteCounts).size < 3) { fails++; console.log(`  FAIL village count barely follows the land: ${siteCounts}`); }
console.log(fails ? `${fails} failure(s)` : 'all checks pass');
process.exit(fails ? 1 : 0);
