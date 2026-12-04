// Headless check of the family and clan sim (src/revamp/families.js). Exits non-zero on a failed check.
import * as F from '../src/revamp/families.js';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const run = (seed, kind, years, each) => { const s = F.newTribe(seed, kind); for (let i = 0; i < years * 4; i++) { F.stepTribe(s); each && each(s); } return s; };
for (const kind of ['farm', 'fish', 'band']) for (const seed of [1, 2, 3]) {
  const s0 = F.newTribe(seed, kind);
  const st = { branched: 0, split: 0 };
  const s = run(seed, kind, 40);
  const log = s.log.map(l => l.text);
  console.log(`${kind} s${seed}: start ${F.tribeFolk(s0)} folk ${s0.families.length} fam ${s0.clans.length} clans -> y40 ${F.tribeFolk(s)} folk ${s.families.length} fam ${s.clans.length} clans, loyalty ${F.tribeLoyalty(s).toFixed(0)}, treasury ${(s.treasury.store['wheat:1']||0).toFixed(0)}, over ${s.over}`);
  ok(F.tribeFolk(s0) >= 55 && F.tribeFolk(s0) <= 85 && s0.clans.length >= 3 && s0.clans.length <= 4, 'start ~70 folk in 3-4 clans');
  ok(!s.over, 'not overthrown when left alone');
  ok(F.tribeFolk(s) >= 50, 'still standing at year 40 (left alone)');
  ok(log.some(t => t.includes('own household')), 'families branch off');
}
// clan splits, protest, overthrow, heir
{ const s = run(1, 'farm', 80); ok(s.log.some(l => l.text.includes('have split')) || s.clans.length > 4, 'clans split by year 80'); }
{ const s = F.newTribe(4, 'farm'); F.setDues(s, 0.4); let prot = false; for (let i = 0; i < 160 && !s.over; i++) { F.stepTribe(s); prot ||= s.clans.some(c => c.protest); }
  ok(prot, 'heavy dues bring a clan to protest'); ok(!!s.over || s.left > 0, 'heavy dues end in a clan leaving or overthrow: ' + (s.over || s.left)); }
{ let heir = false; for (const seed of [1,2,3,4,5]) { const s = run(seed, 'farm', 60); heir ||= s.log.some(l => l.text.includes('is headman now')); } ok(heir, 'an heir becomes headman'); }
{ const a = run(7, 'fish', 30), b = run(7, 'fish', 30); ok(JSON.stringify(F.saveTribe(a)) === JSON.stringify(F.saveTribe(b)), 'deterministic'); }
{ const s = run(2, 'farm', 10); const l = F.loadTribe(F.saveTribe(s)); for (let i = 0; i < 40; i++) F.stepTribe(l); ok(F.tribeFolk(l) > 0, 'save and resume'); }
{ const s = F.newTribe(1, 'farm'); const f = s.families[1]; const p = f.prof === 'potter' ? 'smith' : 'potter'; F.setProfession(s, f, p); ok(f.prof === p && f.skill <= F.RETRAIN, 'profession set per family, skill starts over'); }
{ const s = F.newTribe(1, 'farm'); const c = s.clans[0]; for (const f of F.familiesOf(s, c)) f.prof = 'farmer'; const f = F.familiesOf(s, c)[0]; const y1 = F.yieldOf(s, f, 2)['wheat:1']; F.familiesOf(s, c)[1].prof = 'smith'; F.familiesOf(s, c)[2] && (F.familiesOf(s, c)[2].prof = 'potter'); const y2 = F.yieldOf(s, f, 2)['wheat:1']; ok(Math.abs(y1 / y2 - 1.15) < 0.01, 'clan focus bonus 15%'); }
process.exit(bad ? 1 : 0);
