// Long runs of the families sim: folk, hoards and ms a season over seeds and starts.
import * as F from '../src/revamp/families.js';
import { landLimits } from '../src/revamp/land.js';
import { generateWorld } from '../src/world.js';
import { regionOf, homeLand } from '../src/homeland.js';
// the land round each region start sets its limits (land.js landLimits); FIXED=1 keeps families.js LAND
const landFor = (seed, kind) => { if (process.env.FIXED) return null; const g = regionOf(seed); return landLimits(generateWorld(seed, homeLand(g, g.starts.find(q => q.start === kind).site)), kind); };
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const YEARS = +(process.env.YEARS || 100);
for (const kind of ['farm', 'fish', 'band']) for (const seed of [1, 3, 5]) {
  const s = F.newTribe(seed, kind); const land = landFor(seed, kind); if (land) s.land = land; const row = []; let t0 = Date.now(), tl = 0;
  for (let y = 1; y <= YEARS && !s.over; y++) { const a = Date.now(); for (let i = 0; i < 4; i++) F.stepTribe(s); tl = Date.now() - a;
    if (y % 20 === 0) row.push(`y${y}:${F.tribeFolk(s)}`); }
  let big = ['', 0]; for (const f of s.families) for (const g in f.store) { const per = f.store[g] / Math.max(1, F.folkOf(f)); if (!/wheat:1|wood|coin/.test(g) && per > big[1]) big = [g, per]; }
  const grain = s.families.reduce((a, f) => a + (f.store['wheat:1'] || 0), 0);
  ok(F.tribeFolk(s) < 1100, `${kind} ${seed}: levels off under 1,100 by year ${YEARS}`); ok(big[1] < 40, `${kind} ${seed}: no hoard past 40 a head (${big[0]})`); ok(tl < 150, `${kind} ${seed}: a year under 150 ms`);
  const trd = s.families.filter(f => f.prof === 'trader').length, shops = (s.buildings || []).length;
  console.log(kind, seed, `traders ${trd} wool ${F.worthOf(s, 'wool').toFixed(2)} hides ${F.worthOf(s, 'hides').toFixed(2)} treasury ${Math.round(F.foodWorth(s, s.treasury))}`, land ? 'farm ' + land.farmer + ' fish ' + land.fisher : 'fixed', row.join(' '), `fams ${s.families.length} grain/head ${(grain / F.tribeFolk(s)).toFixed(1)} hoard ${big[0]} ${big[1].toFixed(1)}/head, last yr ${tl}ms ${s.over || ''}`);
}
process.exit(bad ? 1 : 0);
