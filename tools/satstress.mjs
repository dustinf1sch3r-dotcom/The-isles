// Satellites under stress (headless): 5 seeds x 3 starts, 60 years. Two or three villages founded at different times
// with different main works, orders both ways, gifts, then gifts stopped and heavy taking (400 grain a season) so some break away from the taking alone, a clan
// forced to leave, a save and load midway. Checks stores, empty families, home fed, porters paid, no blow-ups,
// determinism and the time a season.  node tools/satstress.mjs [years]
import * as F from '../src/revamp/families.js';
import * as S from '../src/revamp/satellites.js';

const YEARS = +process.argv[2] || 60;
let bad = 0; const fail = m => { console.log('FAIL', m); bad++; };
const LANDS = {
  quarryman: { farmer: 30, herder: 10, hunter: 10, fisher: 0, woodcutter: 10, quarryman: 20 },
  woodcutter: { farmer: 30, herder: 10, hunter: 15, fisher: 0, woodcutter: 40, quarryman: 0 },
  fisher: { farmer: 20, herder: 5, hunter: 5, fisher: 40, woodcutter: 10, quarryman: 0 },
  herder: { farmer: 20, herder: 50, hunter: 10, fisher: 0, woodcutter: 10, quarryman: 0 },
  farmer: { farmer: 80, herder: 10, hunter: 10, fisher: 5, woodcutter: 10, quarryman: 0 },
};
const PLAN = [   // [season founded, main, days]
  [20, 'quarryman', 3], [60, 'fisher', 5], [100, 'herder', 2],
];
const ALT = [[20, 'woodcutter', 4], [70, 'farmer', 3], [110, 'quarryman', 6]];
let freeN = 0;
const ctx = { freeSpot: () => ({ key: 'free' + (++freeN), name: 'Freehold ' + freeN, days: 5, by: 'land' }), landFor: () => LANDS.farmer };

const pack = h => JSON.stringify({ t: F.saveTribe(h), s: S.saveSatellites(h) });
const unpack = d => { const o = JSON.parse(d); const h = F.loadTribe(o.t); S.loadSatellites(h, o.s); return h; };
const stores = st => [...st.families.map(f => f.store)];

function check(h, tag, seen) {
  const all = [['home', h], ...S.satsOf(h).filter(s => !s.gone).map(s => [s.name, s.tribe])];
  for (const [name, t] of all) {
    for (const f of t.families) {
      for (const [g, v] of Object.entries(f.store)) if (!Number.isFinite(v) || v < -1e-6) { seen.add(`${tag} ${name}: ${g}=${v}`); }
      if (F.folkOf(f) <= 0 && f.id !== t.headman) seen.add(`${tag} ${name}: family ${f.id} with no folk lingers`);
      if (f.bands.some(b => !Number.isFinite(b) || b < 0)) seen.add(`${tag} ${name}: bad bands ${f.bands}`);
    }
  }
}

function run(seed, kind, cut = null) {
  freeN = 0;
  let h = F.newTribe(seed, kind);
  const plan = seed % 2 ? PLAN : ALT, seen = new Set();
  let porterFood = 0, porterPaid = true, ms = 0, maxMs = 0, hungry = 0, forced = false, instant = [];
  const stats = { founded: 0, broke: 0, died: 0, free: 0, moved: 0, homeFolk0: F.tribeFolk(h) };
  for (let i = 0; i < YEARS * 4; i++) {
    if (cut === i) h = unpack(pack(h));
    for (const [at, main, days] of plan) if (i === at) {
      const fams = [...h.families].filter(f => f.id !== h.headman).sort((a, b) => F.folkOf(b) - F.folkOf(a) || a.id - b.id).slice(0, 2);
      const r = S.sendFamilies(h, fams, { key: 'p' + at, u: 50 + at, v: 60, name: 'Village' + at, days, by: 'land' }, main, LANDS[main]);
      if (r.ok) { stats.founded++; r.sat.bornAt = i; }
    }
    const sats = S.satsOf(h).filter(s => !s.gone && !s.independent);
    for (const [k, s] of sats.entries()) {
      if (i - s.bornAt === 2) {
        S.setOrder(h, s, s.main === 'quarryman' ? 'stone' : s.main === 'woodcutter' ? 'wood' : s.main === 'fisher' ? 'fish:1' : s.main === 'herder' ? 'wool' : 'wheat:1', 12, 'home');
        S.setOrder(h, s, k % 2 ? 'tools:1' : 'wheat:1', 8, 'out');
      }
      // gifts for ten years, then none and heavy taking for the second and third villages
      if (i - s.bornAt < 40 && i % 4 === 1) S.giftTo(h, s, 'wheat:1', 25);
      if (k > 0 && i - s.bornAt === 40) { s.heavyAt = i; S.setOrder(h, s, 'wheat:1', 400, 'home'); S.removeOrder(s, s.orders.findIndex(o => o.dir === 'out')); }
    }
    // a clan forced to leave in year 25
    if (i === 100 && !forced) {
      const c = h.clans.find(c => c.id !== F.headmanFamily(h).clan);
      if (c) {   // as families.js yearEnd does when a clan's loyalty has stayed under LEAVE two years
        (h.leaving ||= []).push({ clan: c, families: h.families.filter(f => f.clan === c.id) });
        h.families = h.families.filter(f => f.clan !== c.id); h.clans = h.clans.filter(x => x !== c); forced = true;
      }
    }
    const homeTreas0 = F.foodWorth(h, h.treasury);
    const t0 = performance.now();
    F.stepTribe(h);
    if (process.env.WHY) for (const L of h.leaving || []) console.log('   leaving y' + h.year, L.families.map(f => F.folkOf(f) + ':' + f.bands.map(Math.round)));
    S.stepSatellites(h, ctx);
    const dt = performance.now() - t0; ms += dt; maxMs = Math.max(maxMs, dt);
    for (const s of S.satsOf(h)) for (const o of s.orders || []) if (o.last && o.last.q > 0) {
      porterFood += o.last.food; if (!(o.last.food > 0)) porterPaid = false;
    }
    for (const s of S.satsOf(h)) {
      if (s.broke && !s.brokeAt) { s.brokeAt = i; console.log(`   ${s.name} broke away ${s.heavyAt != null ? `${((i - s.heavyAt) / 4).toFixed(1)} years after 400 grain a season home began` : 'under its first orders only'} (folk ${F.tribeFolk(s.tribe)}, grudge ${s.grudge.toFixed(0)}, lift ${s.lift.toFixed(0)})`); }
      if (s.independent && !s.broke && !s.seenFree) { s.seenFree = 1; s.freeAt = i; s.folk0 = s.tribe ? F.tribeFolk(s.tribe) : 0; if (process.env.WHY) console.log('   free', s.name, h.year, s.tribe.families.map(f => F.folkOf(f) + ':' + f.bands.map(Math.round) + ' ' + f.prof + ' food ' + F.foodWorth(s.tribe, f).toFixed(0))); }
      if (s.gone === 'died' && !s.diedAt) { s.diedAt = i; if (process.env.WHY) console.log('  ', s.name, 'died y' + h.year, s.tribe.over, s.tribe.families.length, JSON.stringify(s.tribe.log.slice(-4).map(l => l.text))); if (i - (s.bornAt ?? s.freeAt ?? i) < 8 && (s.folk0 || 99) >= 4) instant.push(s.name); }
      if (!s.gone && s.tribe && F.tribeFolk(s.tribe) > 3000) seen.add(`satellite ${s.name} exploded: ${F.tribeFolk(s.tribe)} folk`);
    }
    const hf = F.headmanFamily(h); if (hf && (hf.lean || 0) >= 3) hungry++;
    check(h, `y${h.year}`, seen);
    if (h.over) break;
  }
  for (const s of S.satsOf(h)) { if (s.broke) stats.broke++; if (s.gone) stats.died++; if (s.independent && !s.broke) stats.free++; }
  return { h, seen, porterFood, porterPaid, ms: ms / (YEARS * 4), maxMs, hungry, instant, stats, key: pack(h) };
}

for (const seed of [1, 2, 3, 4, 5]) for (const kind of ['farm', 'fish', 'band']) {
  const a = run(seed, kind);
  const tag = `seed ${seed} ${kind}`;
  const sats = S.satsOf(a.h).map(s => `${s.name}:${s.main}${s.gone ? '(' + s.gone + ')' : s.broke ? '(broke)' : s.independent ? '(free)' : ''}=${s.tribe ? F.tribeFolk(s.tribe) : 0}/${Math.round(s.loyal)}`);
  console.log(`${tag}: home ${a.stats.homeFolk0}->${F.tribeFolk(a.h)}${a.h.over ? ' OVER: ' + a.h.over : ''} | ${sats.join(' ')} | porters ate ${a.porterFood.toFixed(1)} | ${a.ms.toFixed(1)} ms/season (max ${a.maxMs.toFixed(0)}) | headman lean ${a.hungry}`);
  for (const m of [...a.seen].slice(0, 6)) fail(`${tag}: ${m}`);
  if (a.seen.size > 6) fail(`${tag}: ... ${a.seen.size - 6} more`);
  if (!a.porterPaid) fail(`${tag}: a load went with no porter food paid`);
  if (a.instant.length) fail(`${tag}: died at once: ${a.instant}`);
  if (a.stats.founded >= 3 && !a.stats.broke && !a.h.over) fail(`${tag}: no village broke away under heavy taking`);
  if (a.stats.founded < 2) fail(`${tag}: only ${a.stats.founded} founded`);
  if (a.hungry > 8) fail(`${tag}: the headman's household went hungry ${a.hungry} seasons`);
  if (a.ms > 60 || a.maxMs > 1500) fail(`${tag}: slow, ${a.ms.toFixed(1)} ms a season, max ${a.maxMs.toFixed(0)}`);
  if (seed <= 2) {
    const b = run(seed, kind);
    if (b.key !== a.key) fail(`${tag}: two runs differ`);
    const c = run(seed, kind, 90);
    if (c.key !== a.key) fail(`${tag}: saved and loaded at season 90, not the same after`);
  }
}
console.log(bad ? `satstress: ${bad} failed` : 'satstress ok');
process.exit(bad ? 1 : 0);
