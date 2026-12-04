// Satellite villages (satellites.js): founding, growth, orders, porters, determinism, save/resume, breaking away.
import * as F from '../src/revamp/families.js';
import * as S from '../src/revamp/satellites.js';

let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
const LAND = { farmer: 40, herder: 20, hunter: 15, fisher: 0, woodcutter: 20, quarryman: 12 };
const PLACE = { key: 'p7', name: 'Stonyford', days: 4, by: 'land' };
const season = h => { F.stepTribe(h); S.stepSatellites(h); };

function setup(seed = 2) {
  const h = F.newTribe(seed, 'farm');
  for (let i = 0; i < 40; i++) season(h);
  const fams = [...h.families].filter(f => f.id !== h.headman).sort((a, b) => F.folkOf(b) - F.folkOf(a)).slice(0, 2);
  const r = S.sendFamilies(h, fams, PLACE, 'quarryman', LAND);
  return { h, r };
}
function run(seed = 2, years = 30, cut = null) {
  let { h, r } = setup(seed); const sat = r.sat;
  S.setOrder(h, sat, 'stone', 6, 'home');
  const folk0 = F.tribeFolk(sat.tribe), stone0 = F.has(h.treasury, 'stone');
  let moved = 0, food = 0;
  for (let i = 0; i < years * 4; i++) {
    if (cut === i) {   // save and load, then carry on
      const d = JSON.stringify({ t: F.saveTribe(h), s: S.saveSatellites(h) });
      const o = JSON.parse(d); const h2 = F.loadTribe(o.t); S.loadSatellites(h2, o.s); h = h2;
    }
    if (h.season === 2 && i % 8 === 2) S.giftTo(h, S.satsOf(h)[0], 'wheat:1', 30);
    season(h);
    const o = S.satsOf(h)[0].orders[0]; if (o && o.last) { moved += o.last.q; food += o.last.food; }
  }
  return { h, sat: S.satsOf(h)[0], folk0, stone0, moved, food };
}

const { r } = setup();
ok(r.ok, 'two families sent to found Stonyford');
const a = run();
const w = S.satWords(a.h, a.sat);
console.log('  satellite:', JSON.stringify(w), 'loyal', a.sat.loyal.toFixed(1), 'home folk', F.tribeFolk(a.h));
ok(!a.sat.gone, 'satellite alive after 30 years');
ok(F.tribeFolk(a.sat.tribe) > a.folk0, `satellite grew (${a.folk0} -> ${F.tribeFolk(a.sat.tribe)})`);
ok(a.sat.tribe.families.some(f => f.prof === 'quarryman'), 'still quarrying');
ok(a.moved > 0, `stone carried home: ${a.moved}`);
ok(a.food > 0, `porters fed: ${a.food.toFixed(1)} food`);
const b = run();
const key = x => JSON.stringify({ t: F.saveTribe(x.h), s: S.saveSatellites(x.h) });
ok(key(a) === key(b), 'two runs the same');
const c = run(2, 30, 50);
ok(key(a) === key(c), 'saved and loaded at season 50, the same after');

// breaking away: loyalty forced low
{
  const { h, r } = setup(3); const sat = r.sat;
  for (let i = 0; i < 16 && !sat.gone; i++) { sat.lift = -300; season(h); }
  ok(sat.refusing || sat.gone, 'refuses when loyalty is low');
  ok(sat.gone === 'broke', `broke away (${sat.gone}, low ${sat.low})`);
  ok(!S.liveSats(h).includes(sat), 'no longer among our villages');
}
// a clan that leaves home founds a free village
{
  const h = F.newTribe(4, 'farm'); for (let i = 0; i < 8; i++) season(h);
  const c = h.clans.find(c => c.id !== h.headClan), fams = h.families.filter(f => f.clan === c.id);
  h.families = h.families.filter(f => f.clan !== c.id); h.leaving = [{ clan: c, families: fams }];
  S.stepSatellites(h);
  const s = S.satsOf(h).find(x => x.independent);
  ok(!!s && s.tribe.families.length === fams.length, 'a leaving clan founds its own free village');
  for (let i = 0; i < 20; i++) season(h);
  ok(s && s.orders.length === 0 && (s.gone || F.tribeFolk(s.tribe) > 0), 'the free village lives on its own');
}
process.exit(bad ? 1 : 0);
