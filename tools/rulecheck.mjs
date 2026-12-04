// Headless check of loyalty and rule (src/revamp/rule.js): feasts, the harvest feast, ale and the brewer, the shrine and
// the priest, a clan's warning steps and its rising, giving in and facing down, quarrels, saves and determinism.
import * as F from '../src/revamp/families.js';
import * as R from '../src/revamp/rule.js';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const steps = (s, n, each) => { for (let i = 0; i < n && !s.over; i++) { each && each(s); F.stepTribe(s); } return s; };
const copy = s => F.loadTribe(F.saveTribe(s));
const clanLoyal = (s, c) => { const fs = F.familiesOf(s, c), w = fs.reduce((a, f) => a + F.folkOf(f), 0) || 1; return fs.reduce((a, f) => a + f.loyal * F.folkOf(f), 0) / w; };

// 60 years left alone (cards take their defaults), for each start
for (const kind of ['farm', 'fish', 'band']) {
  const s = steps(F.newTribe(5, kind), 240), r = s.rule || {};
  console.log(`${kind}: y60 ${F.tribeFolk(s)} folk, loyalty ${F.tribeLoyalty(s).toFixed(0)}, quarrels ${r.disputes || 0}, gave in ${r.gaveIn || 0}, faced down ${r.facedDown || 0}, over ${s.over}`);
  ok(!s.over || /rose/.test(s.over), `${kind}: standing at 60 years, or fallen to a rising`);
  ok((r.disputes || 0) > 0 && !s.rule.card || s.over, `${kind}: quarrels came and were judged (${r.disputes || 0})`);
}
// feasts
{ const a = steps(F.newTribe(1, 'farm'), 20); F.give(a.treasury, 'wheat:1', 500); const b = copy(a);
  const c = R.feastCost(b, 'tribe'); const g0 = F.has(b.treasury, 'wheat:1'), res = R.feast(b, 'tribe');
  ok(res.ok && F.has(b.treasury, 'wheat:1') === g0 - c.allGrain, `a tribe feast costs ${c.allGrain} grain for ${c.heads} heads`);
  steps(a, 2); steps(b, 2);
  ok(F.tribeLoyalty(b) > F.tribeLoyalty(a) + 3, `a feast raises loyalty (${F.tribeLoyalty(a).toFixed(1)} -> ${F.tribeLoyalty(b).toFixed(1)})`);
  const cl = b.clans.find(x => x.id !== F.headmanFamily(b).clan), before = R.feastCost(b, cl);
  ok(R.feast(b, cl).ok && before.heads < c.heads, 'a feast for one clan costs less'); }
{ const a = steps(F.newTribe(2, 'farm'), 12), b = copy(a); F.give(a.treasury, 'wheat:1', 3000);
  steps(a, 32, s => { if (s.season === 2) R.feast(s, 'tribe'); }); steps(b, 32);
  ok(F.tribeLoyalty(b) < F.tribeLoyalty(a) - 2, `skipping the harvest feast lowers loyalty (${F.tribeLoyalty(a).toFixed(1)} held, ${F.tribeLoyalty(b).toFixed(1)} not)`);
  ok(b.log.some(l => l.text.includes('No harvest feast')) && !a.log.some(l => l.year > 3 && l.text.includes('No harvest feast')), 'the missed feast is noted'); }
// ale and the brewer
{ const s = steps(F.newTribe(1, 'farm'), 8); const f = s.families.find(x => x.id !== s.headman);
  ok(!F.setProfession(s, f, 'brewer'), 'no brewers without a brewhouse');
  s.buildings.push({ type: 'brewhouse', tile: 1, built: true }); ok(F.setProfession(s, f, 'brewer'), 'a family takes up brewing');
  let made = 0; steps(s, 12, () => { made += (f.made && f.made['drink:1']) || 0; });
  const drinking = s.families.filter(x => x.ale > 0).length;
  ok(made > 0, `the brewers brew ale (${made} in three years)`); ok(drinking > 1, `families drink it (${drinking} of ${s.families.length})`);
  ok(F.worthOf(s, 'drink:1') > 0 && s.prices['drink:1'] != null, `ale has a market price (${F.worthOf(s, 'drink:1').toFixed(2)} grain)`);
  ok(s.families.some(x => x.why.includes('has ale')), 'ale gladdens'); }
// the shrine and the priest
{ const s = steps(F.newTribe(3, 'farm'), 4); const [f, g] = s.families.filter(x => x.id !== s.headman);
  s.buildings.push({ type: 'shrine', tile: 2, built: true });
  ok(F.setProfession(s, f, 'priest') && !F.setProfession(s, g, 'priest'), 'one family becomes priests, and only one');
  const g0 = F.has(f, 'wheat:1'); steps(s, 4);
  ok((s.rule.offering || 0) > 0, `the offering feeds the priest (${s.rule.offering} grain)`);
  ok(s.families.filter(x => x.why.length).every(x => x.why.includes('keeps the gods')), 'with shrine and priest the folk keep the gods'); }
{ const s = F.newTribe(3, 'farm'); for (const f of s.families) f.bands[2] += 6; steps(s, 1);
  ok(F.tribeFolk(s) > R.GODS_AT && s.families.filter(x => x.why.length).every(x => x.why.includes('no shrine')), 'past 100 folk with no shrine they grumble'); }
// a clan pushed down: grumbling, refusing dues, then rising; give in and face down
function pushed(seed) {
  const s = steps(F.newTribe(seed, 'farm'), 8), c = s.clans.find(x => x.id !== F.headmanFamily(s).clan);
  let refused = false, steps_ = new Set();
  for (let i = 0; i < 40 && !(s.rule && s.rule.card && s.rule.card.kind === 'rise'); i++) {
    for (const f of F.familiesOf(s, c)) f.slight = -70;
    if (s.rule && s.rule.card && s.rule.card.kind !== 'rise') R.answerRule(s, 2);
    F.stepTribe(s); steps_.add(c.step); refused ||= !!c.refuse;
  }
  return { s, c, refused, steps: steps_ };
}
{ const { s, c, refused, steps: st } = pushed(1);
  ok(st.has(1) && refused, `a low clan grumbles and refuses its dues (steps ${[...st].join(',')})`);
  ok(s.log.some(l => l.text.includes('refuse to pay')), 'the refusal is noted with why: ' + (s.log.find(l => l.text.includes('refuse to pay')) || {}).text);
  const card = R.openRuleCard(s); ok(card && card.kind === 'rise' && c.risen, 'the clan rises: ' + (card && card.text));
  // dues refused: the clan's families pay nothing in autumn
  { const t = copy(s); R.answerRule(t, 1); }
  const a = copy(s), b = copy(s), d0 = a.dues, ca = a.clans.find(x => x.id === c.id);
  F.give(a.treasury, 'wheat:1', 1000); const l0 = clanLoyal(a, ca);
  const said = R.answerRule(a, 0);
  ok(!R.openRuleCard(a) && a.dues < d0 && clanLoyal(a, ca) >= l0 + 20, `giving in: dues ${d0} -> ${a.dues}, loyalty ${l0.toFixed(0)} -> ${clanLoyal(a, ca).toFixed(0)}: ${said}`);
  const cb = b.clans.find(x => x.id === c.id), head = cb.head, hn = b.families.find(f => f.id === head)?.head.name;
  const st2 = R.strength(b, c.id), said2 = R.answerRule(b, 1);
  ok(!R.openRuleCard(b) && (st2.ours >= st2.theirs ? (!b.over && clanLoyal(b, cb) === 30 && b.families.find(f => f.id === head)?.head.name !== hn) : !!b.over),
    `facing down (${st2.ours} against ${st2.theirs}): ${said2}`);
  // a strong rising clan overthrows a headman who faces it down
  const c2 = copy(s), cc = c2.clans.find(x => x.id === c.id); for (const f of F.familiesOf(c2, cc)) f.bands[2] += 40;
  R.answerRule(c2, 1); ok(!!c2.over && /overthrew/.test(c2.over), 'too strong a rising overthrows: ' + c2.over);
  // headless: the card lapses to its default next season
  const h = copy(s); F.give(h.treasury, 'wheat:1', 1000); F.stepTribe(h); ok(!h.rule.card || h.rule.card.kind !== 'rise' || h.rule.card.at !== s.rule.card.at, 'an unanswered rising takes its default');
  ok((h.rule.gaveIn || 0) === 1, 'with grain in store the default is to give in');
}
// quarrels: favour, split
{ const s = steps(F.newTribe(4, 'farm'), 4); let n = 0;
  for (let i = 0; i < 200 && n < 3; i++) { F.stepTribe(s); const c = R.openRuleCard(s); if (c && c.kind === 'dispute') {
    const a = s.families.find(f => f.id === c.a), b = s.families.find(f => f.id === c.b), la = a.loyal, lb = b.loyal;
    ok(a !== b, `a quarrel between ${a.head.name} and ${b.head.name} over ${c.what}${a.clan !== b.clan ? ' (two clans)' : ''}`);
    R.answerRule(s, n % 3); n++;
    ok(!R.openRuleCard(s) && (n % 3 === 1 ? a.loyal > la && b.loyal < lb : n % 3 === 2 ? b.loyal > lb && a.loyal < la : a.loyal < la && b.loyal < lb), 'the judgement moves their loyalty'); } }
  ok(n === 3, 'quarrels come up'); }
// saves and determinism
{ const a = steps(F.newTribe(6, 'fish'), 80), b = steps(F.newTribe(6, 'fish'), 80);
  ok(JSON.stringify(F.saveTribe(a)) === JSON.stringify(F.saveTribe(b)), 'deterministic: the same seed runs the same');
  const l = copy(a); steps(a, 40); steps(l, 40);
  ok(JSON.stringify(F.saveTribe(a)) === JSON.stringify(F.saveTribe(l)), 'save and resume carry on exactly');
  const old = F.saveTribe(steps(F.newTribe(6, 'band'), 8)); delete old.rule; for (const f of old.families) { delete f.feast; delete f.slight; delete f.favour; delete f.ale; } for (const c of old.clans) { delete c.step; delete c.refuse; delete c.lowRise; delete c.risen; }
  const o = F.loadTribe(old); steps(o, 8); ok(F.tribeFolk(o) > 0 && o.rule, 'an old save without rule loads and runs'); }
process.exit(bad ? 1 : 0);
