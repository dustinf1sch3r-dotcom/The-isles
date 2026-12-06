// Satellite villages (satellites.js): founding, growth, orders, porters, determinism, save/resume, breaking away.
import * as F from '../src/revamp/families.js';
import * as S from '../src/revamp/satellites.js';
import { landLimitsGrid } from '../src/revamp/land.js';
import * as R from '../src/revamp/roads.js';

let bad = 0; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) bad++; };
const LAND = { farmer: 40, herder: 20, hunter: 15, fisher: 0, woodcutter: 20, quarryman: 12 };
const PLACE = { key: 'land40,200', u: 40, v: 200, name: 'Stonyford', days: 4, by: 'land' };
// a fake region grid: plain land, a wood to the east, a lake to the south
const N = 384, GRID = { N, wk: new Uint8Array(N * N), gr: new Uint8Array(N * N) };
for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) { const i = v * N + u; if (u > 310) GRID.gr[i] = 1; if (v > 75 && v < 85) GRID.wk[i] = 2; if (u < 290 && u > 286) GRID.gr[i] = 4; }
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
  ok(sat.broke && sat.independent && !sat.gone, `broke away, still standing (broke ${sat.broke}, low ${sat.low})`);
  ok(sat.u === 40 && sat.v === 200, 'it stays where it was settled');
  const f0 = F.tribeFolk(sat.tribe), y0 = sat.tribe.year;
  for (let i = 0; i < 8; i++) season(h);
  ok(sat.gone || sat.tribe.year > y0, `the broken-away village is stepped on (${f0} -> ${F.tribeFolk(sat.tribe)} folk)`);
  ok(S.setOrder(h, sat, 'stone', 5) === null && !sat.orders.length, 'no orders to it');
  ok(S.satWords(h, sat).loyal === 'broken away', 'named broken away');
}
// taking: heavy orders breed a lasting grudge and a break-away; a moderate one never does
function taken(seed, n, years = 30) {
  const h = F.newTribe(seed, 'farm'); for (let i = 0; i < 40; i++) season(h);
  const fams = [...h.families].filter(f => f.id !== h.headman).sort((a, b) => F.folkOf(b) - F.folkOf(a)).slice(0, 2);
  const sat = S.sendFamilies(h, fams, PLACE, 'farmer', LAND).sat;
  for (let i = 0; i < 60; i++) season(h);
  S.setOrder(h, sat, 'wheat:1', n, 'home');
  let bitter = false, i = 0, q = 0;
  for (; i < years * 4 && !sat.broke && !sat.gone; i++) { season(h); bitter ||= !!S.satWords(h, sat).bitter; q += sat.orders[0]?.last?.q || 0; }
  return { sat, years: i / 4, bitter, q };
}
for (const seed of [2, 3, 4]) {
  const hv = taken(seed, 400);
  ok(hv.sat.broke && hv.years <= 15 && hv.bitter, `seed ${seed}: 400 grain a season home breaks it away from the taking alone (${hv.years} years, grudge ${hv.sat.grudge.toFixed(0)}, 'bitter' shown ${hv.bitter})`);
  const md = taken(seed, 10, 40);
  ok(!md.sat.broke && !md.sat.gone && !md.sat.refusing && md.sat.grudge < 1, `seed ${seed}: 10 grain a season (${md.q} in 40 years) never does (loyal ${md.sat.loyal.toFixed(0)}, grudge ${md.sat.grudge.toFixed(1)})`);
}
{ // gifts ease the grudge
  const { h, r } = setup(2); const sat = r.sat; sat.grudge = 30;
  const g0 = sat.grudge; S.giftTo(h, sat, 'wheat:1', 40);
  ok(sat.grudge < g0, `a gift eases the grudge (${g0} -> ${sat.grudge.toFixed(1)})`);
}
// a clan that leaves home founds a free village
{
  const h = F.newTribe(4, 'farm'); for (let i = 0; i < 8; i++) season(h);
  const c = h.clans.find(c => c.id !== h.headClan), fams = h.families.filter(f => f.clan === c.id);
  h.families = h.families.filter(f => f.clan !== c.id); h.leaving = [{ clan: c, families: fams }];
  const spot = { key: 'land300,60', u: 300, v: 60, name: 'Thornhope', days: 7, by: 'land' };
  S.stepSatellites(h, { freeSpot: () => spot, landFor: pl => landLimitsGrid(GRID, pl.u, pl.v) });
  const s = S.satsOf(h).find(x => x.independent);
  ok(!!s && s.tribe.families.length === fams.length, 'a leaving clan founds its own free village');
  ok(s && s.u === 300 && s.v === 60 && s.days === 7 && s.tribe.land && s.tribe.land.farmer >= 10, `at the free spot, with land from the grid (${JSON.stringify(s && s.tribe.land)})`);
  for (let i = 0; i < 20; i++) season(h);
  ok(s && s.orders.length === 0 && (s.gone || F.tribeFolk(s.tribe) > 0), 'the free village lives on its own');
}
// the land round a spot on the grid
{
  const l = landLimitsGrid(GRID, 300, 60), m = landLimitsGrid(GRID, 200, 200);
  console.log('  land at 300,60', JSON.stringify(l), 'at 200,200', JSON.stringify(m));
  ok(l.woodcutter > m.woodcutter && l.fisher > m.fisher, 'woods and water near the spot count');
  ok(m.farmer > l.farmer, 'open plain gives more plough land');
}
// a second family sent to the same place joins the village there (the panel's 'Join them')
{
  const { h, r } = setup(4), sat = r.sat, n0 = sat.tribe.families.length, home0 = h.families.length;
  const f = h.families.find(x => x.id !== h.headman);
  const j = S.sendFamilies(h, [f], { ...PLACE }, 'quarryman', LAND);
  ok(j.ok && j.sat === sat && S.satsOf(h).filter(s => !s.gone).length === 1, 'a family sent to our village joins it, no second village');
  ok(sat.tribe.families.length === n0 + 1 && h.families.length === home0 - 1 && sat.tribe.families.includes(f), `it leaves home and lives there (${n0} -> ${sat.tribe.families.length} families)`);
  ok(f.prof === 'quarryman' && f.house === 'own', 'it takes up the village\'s work, a house of its own');
  for (let i = 0; i < 8; i++) season(h);
  ok(sat.tribe.families.includes(f) && F.tribeFolk(sat.tribe) > 0, 'the joined village runs on');
}
// the road home: routed over the land, kept on the satellite, worn by the porters
{
  // a grid with a lake to cross round (gap at its east end), a river across the way (forded) and a crag ridge
  const G2 = { N, wk: new Uint8Array(N * N), gr: new Uint8Array(N * N) };
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) { const i = v * N + u;
    if (v >= 100 && v <= 110 && u < 220) G2.wk[i] = 2; if (v === 80 && u !== 180) G2.wk[i] = 3; if (u === 180 && v > 40 && v < 95) G2.gr[i] = 4; }
  const D = (u, v) => [(u - R.ROFF + 0.5) * R.RTILE, (v - R.ROFF + 0.5) * R.RTILE];
  const ends = [[[768, 64], [768, -20]], [[64, 768], [-20, 768]]], track = [D(160, 58), D(158, 56)];
  const road = R.satRoute(G2, ends, [768, 768], track);
  ok(!!road && road.length > 10, `a road is routed (${road && road.length} points)`);
  const tileOf = p => [Math.floor(p[0] / R.RTILE) + R.ROFF, Math.floor(p[1] / R.RTILE) + R.ROFF];
  ok(road && road[0][0] === 768 && road[0][1] === 64 && road[road.length - 1].join() === track[0].join(), 'it runs from the north road\'s end to the village\'s track');
  const wet = road ? road.map(tileOf).map(([u, v]) => G2.wk[v * N + u]) : [];
  ok(road && !wet.some(w => w === 1 || w === 2) && road.map(tileOf).every(([u, v]) => G2.gr[v * N + u] !== 4), 'it keeps off the lake and the crags');
  ok(road && R.roadDry(G2, road), 'roadDry agrees');
  ok(wet.includes(3), 'it fords the river');
  ok(JSON.stringify(road) === JSON.stringify(R.satRoute(G2, ends, [768, 768], track)), 'the same road every time');
  ok(R.satRoute(G2, ends, [768, 768], [D(100, 105)]) !== null, 'a village whose track ends in the lake still gets a road (nearest open tile)');
  // kept on the satellite, through save and load
  const { h, r } = setup(5), sat = r.sat; sat.road = road;
  const back = JSON.parse(JSON.stringify(S.saveSatellites(h))); const h2 = F.newTribe(5, 'farm'); S.loadSatellites(h2, back);
  ok(JSON.stringify(S.satsOf(h2)[0].road) === JSON.stringify(road), 'saved and loaded with the satellite');
  // worn by porters' loads: none without orders, more with them
  for (let i = 0; i < 8; i++) season(h);
  ok(!(sat.trod > 0), `no orders, no wear (trod ${sat.trod || 0})`);
  S.setOrder(h, sat, 'stone', 6, 'home'); S.setOrder(h, sat, 'wheat:1', 10, 'out');
  const levels = [];
  for (let i = 0; i < 40; i++) { season(h); levels.push(R.roadLevel(sat.trod)); }
  console.log('  trod after 10 years of orders', sat.trod, 'levels', levels.filter((l, i) => i === 0 || l !== levels[i - 1]).join(' -> '));
  ok(sat.trod > 0 && sat.porters >= 0, `trod grows with the orders (${sat.trod})`);
  ok(levels.every((l, i) => !i || l >= levels[i - 1]) && levels[levels.length - 1] > levels[0], 'the road only wears in: a track, then wider');
  ok(R.roadLook(0).kind === 'track' && R.roadLook(5).kind === 'path' && R.roadLook(100).w === 9, 'three looks: track, path, road');
}
process.exit(bad ? 1 : 0);
