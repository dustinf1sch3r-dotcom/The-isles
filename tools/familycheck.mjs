// Headless check of the family and clan sim (src/revamp/families.js). Exits non-zero on a failed check.
import * as F from '../src/revamp/families.js';
import * as L from '../src/revamp/land.js';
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
// houses (Dustin 2026-12-04): families build up the tiers from their own stores, the house counts in wealth
{ let up = 0, top = 0; for (const kind of ['farm', 'fish']) for (const seed of [1, 2, 3]) { const s = run(seed, kind, 40); up += s.families.filter(f => (f.tier || 1) > 1).length; top = Math.max(top, ...s.families.map(f => f.tier || 0)); }
  console.log(`houses: ${up} families above mud at y40, best tier ${top}`); ok(up > 0, 'families build better houses'); ok(top >= 3, 'some families save up to a stone house by y40'); }
{ const s = F.newTribe(1, 'farm'); const f = s.families[1]; F.give(f, 'wheat:1', 500); f.cls = 1; F.stepTribe(s); ok(f.build && f.build.tier === 2, 'a townsfolk family with grain to spare begins a wood house');
  const w0 = F.houseWorth(f); for (let i = 0; i < 2; i++) F.stepTribe(s); ok(f.tier === 2 && F.houseWorth(f) > w0, 'the wood house is finished and adds to the family wealth');
  ok(F.wealthOf(s, f) >= F.HOUSE_WORTH[2], 'wealth counts the house'); }
{ const s = F.newTribe(1, 'farm'); const f = s.families[1]; F.give(f, 'wheat:1', 500); f.cls = 1; F.holdHouse(f, true); F.stepTribe(s); ok(!f.build && (f.tier || 1) === 1, 'a family held back does not build'); }
// house by saved wealth, not class (Dustin 2026-12-04)
{ const s = F.newTribe(1, 'farm'); const f = s.families[1]; f.cls = 0; f.tier = 3; F.give(f, 'wheat:1', 2000); F.stepTribe(s); ok(f.build && f.build.tier === 4, 'a peasant family with grain to spare builds in stone and tile'); }
{ const s = F.newTribe(1, 'farm'); const f = s.families[1]; f.cls = 2; f.tier = 1; F.take(f, 'wheat:1', 1e9); F.stepTribe(s); ok(!f.build && f.houseWant && f.houseWant.tier === 2, 'a family short of grain saves and says for what'); }
{ const s = run(3, 'farm', 20); const l = F.loadTribe(F.saveTribe(s)); ok(l.families.every(f => f.house !== 'own' || f.tier >= 1), 'saves keep house tiers'); }
// shops (Dustin 2026-12-04): one family to a shop, only once raised; inputs used, tier by skill, the headman's toll
{ const s = F.newTribe(1, 'farm'); const [a, b, c] = s.families.slice(1);
  ok(!F.setProfession(s, a, 'joiner'), 'no joiners without a joiner\'s shop');
  s.buildings.push({ type: 'joiner', tile: 1, built: false }); ok(!F.setProfession(s, a, 'joiner'), 'nor while it is going up');
  s.buildings[s.buildings.length - 1].built = true; ok(F.setProfession(s, a, 'joiner'), 'a family takes the joiner\'s shop');
  ok(!F.setProfession(s, b, 'joiner'), 'one family to a shop');
  F.give(a, 'wheat:1', 300); F.give(a, 'wood', 60); const t0 = s.treasury.store['furniture:2'] || 0; F.stepTribe(s); const made1 = a.made['furniture:2'] || 0; for (let i = 0; i < 16; i++) F.stepTribe(s);
  ok(a.shop && a.shop.could >= a.shop.made && a.shop.why.length > 0, 'the shop says what it could make and why less: ' + a.shop.why.join('; '));
  ok(made1 > 0, 'the joiners make furniture: ' + made1);
  ok((s.treasury.store['furniture:2'] || 0) > t0 || (a.part['toll:furniture:2'] || 0) > 0, 'the headman takes his toll (whole pieces, the rest carried)');
  { const s = F.newTribe(1, 'farm'), a = s.families[1]; s.buildings.push({ type: 'joiner', tile: 1, built: true }); F.setProfession(s, a, 'joiner');
  a.skill = 0.9; F.give(a, 'wood', 100); F.give(a, 'wheat:1', 100); let m4 = 0; for (let i = 0; i < 4; i++) { F.stepTribe(s); m4 += a.made['furniture:4'] || 0; } ok(F.shopTier(a) === 4 && m4 > 0, 'a master makes the best tier'); }
  for (const [t, p, k] of [['kiln', 'kilner', 'pottery:2'], ['glasshouse', 'glassblower', 'glass:2'], ['dairy', 'dairyman', 'dairy:2'], ['butcher', 'butcher', 'meat:2'], ['chandler', 'chandler', 'lighting:3'], ['bakehouse', 'baker', 'wheat:2'], ['weaver', 'weaver', 'clothing:2'], ['smithy', 'forgesmith', 'tools:2']]) {
    const s2 = F.newTribe(2, 'farm'); s2.buildings.push({ type: t, tile: 1, built: true }); const f = s2.families[1];
    F.setProfession(s2, f, p); f.skill = 0.1;
    for (const g of ['clay', 'sand', 'wool', 'stone']) F.give(s2.families[2], g, 50);
    for (const g of ['dairy:1', 'meat:1']) F.give(s2.families[2], g, 80);
    F.give(f, 'wheat:1', 100); let got = 0; for (let i = 0; i < 4; i++) { F.stepTribe(s2); got += f.made[k] || 0; }
    ok(got > 0 && Number.isInteger(got), `${t}: ${p} make whole ${k} (${got} in a year)`); }
  for (const p of ['quarryman', 'claydigger', 'sanddigger']) { const s3 = F.newTribe(1, 'farm'); F.setProfession(s3, s3.families[1], p); F.stepTribe(s3); ok(Object.values(s3.families[1].made)[0] > 0, p + ' dig'); }
}
{ const s = run(2, 'farm', 10); ok(s.families.every(f => Object.values(f.store).every(n => Number.isInteger(n))), 'stores hold whole pieces only'); }
// land (Dustin 2026-12-04): common fields, buying, sharecroppers' half, mood

{ const s = run(1, 'farm', 1); ok(s.fields.length > 0 && s.fields.every(fl => fl.owner == null), 'fields start common');
  const fl = L.bestCommon(s), price = L.fieldPrice(s, fl); s.treasury.store['wheat:1'] = price + 5;
  ok(L.buyField(s, fl, 'headman') === price && fl.owner === 'headman', 'the headman buys a field from the treasury');
  ok(L.buyField(s, fl, 'headman') === 0, 'a bought field is not for sale');
  // put a farming family on it alone and reap: half to the treasury
  const f = s.families.find(x => x.prof === 'farmer' && x.id !== s.headman);
  for (const o of s.families) if (o !== f && o.prof === 'farmer') o.prof = 'potter';
  s.fields = [fl]; s.mapFields = true; L.assignFields(s);
  const t0 = s.treasury.store['wheat:1'] || 0, kept = L.reapFields(s, f, 100), per = 100 / F.handsOf(f), on = fl.hands[f.id];
  ok(Math.abs((s.treasury.store['wheat:1'] - t0) - on * per * L.SHARE) < 1e-6 && Math.abs(kept - (on * per * (1 - L.SHARE) + (F.handsOf(f) - on) * per * L.OVERFLOW)) < 1e-6, 'sharecroppers give half, hands off the fields reap half');
  f.why = []; ok(L.landMood(s, f) <= -L.SHARECROP_GLOOM && f.why.includes('sharecropping'), 'sharecropping makes a family less happy'); }
{ let bought = 0, low = 0; for (const seed of [1, 2, 3]) { const s = run(seed, 'farm', 60); bought += s.fields.filter(fl => fl.owner != null).length; low += s.log.some(l => l.text.includes('common land')) ? 1 : 0; }
  console.log(`land: ${bought} fields bought by families over 3 farm tribes by y60, ${low} grumbled`); ok(bought > 0, 'wealthy families buy fields'); }
// heir when no child is grown: a child of the household heads it, the headship stays in the family
{ const s = F.newTribe(1, 'farm'); const h = F.headmanFamily(s); h.bands = [1, 2, 1, 0, 0]; const r = F.headmanFalls(s);
  ok(r && r.name && F.headmanFamily(s) === h && F.folkOf(h) === 3 && h.head.age < 20, 'no grown child: the eldest child is headman (' + (r && r.name) + ', ' + h.head.age + ')'); }
{ const s = F.newTribe(1, 'farm'); const h = F.headmanFamily(s); h.bands = [0, 0, 1, 0, 0]; const r = F.headmanFalls(s);
  ok(r && r.rel === 'kinsman' && F.headmanFamily(s) && F.headmanFamily(s) !== h, 'an emptied household passes to kin'); }
{ const s = F.newTribe(1, 'farm'); L.syncFields(s, [{ id: 1, acres: 30, soil: 1 }, { id: 2, acres: 12, soil: 1 }, { id: 3, acres: 4, soil: 1 }]);
  const [a, b, c] = s.fields; ok(L.handsFor(a) === 10 && L.handsFor(b) === 4 && L.handsFor(c) === 1, 'hands follow a field\'s size (30, 12, 4 acres -> 10, 4, 1)');
  ok(Math.abs(L.fieldPrice(s, a) / L.fieldPrice(s, b) - 2.5) < 0.01, 'price follows size');
  ok(L.biggestFor(s, L.fieldPrice(s, b) + 1) === b, 'a buyer takes the biggest field it can afford'); }
process.exit(bad ? 1 : 0);
