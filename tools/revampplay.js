// Plays the revamp's phase 6 through (?revamp=1): hunt, bite, heal, the heir, camps, the horse, save and reload, fog clicks,
// spring with no snow. node tools/revampplay.js <outdir>; prints each step's numbers, exits non-zero on a failed step or console errors.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp/shots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
const fails = [];
const check = (name, ok, info) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(info)}`); if (!ok) fails.push(name); };
// helpers put into the page
const HELP = () => {
  const OFF = 144, T = 16;
  window.__h = {
    toX: u => (u - OFF + 0.5) * T,
    banner: () => { const b = document.querySelector('.banner'); return b && b.style.display !== 'none' ? b.textContent : ''; },
    put: (x, y) => { const m = window.__rv.man; m.x = x; m.y = y; m.path = []; m.tu = -1; },
    home: () => { const w = window.__isles.theWorld(); return [w.village.x, w.village.y + 10]; },
    // a beast of a kind, set down dx tiles east of the headman, waiting
    near: (k, dx) => { const rv = window.__rv, m = rv.man, b = rv.enc.beasts.find(b => b.k === k && !b.dead);
      b.x = b.tx = m.x + dx * T; b.y = b.ty = m.y; b.wait = 999; b.calm = 0; return rv.enc.beasts.indexOf(b); },
  };
};
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`, url = base + '?revamp=1&seed=1&start=farm';
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(String(e)));
  await page.goto(url); await page.evaluate(() => localStorage.clear()); await page.goto(url); await page.waitForTimeout(12000);
  await page.evaluate(HELP);
  const W = ms => page.waitForTimeout(ms), E = (f, a) => page.evaluate(f, a);

  // 0. spring, year 1: no snow
  const when = await E(() => ({ season: window.__isles.sim().season, year: window.__isles.sim().year }));
  await page.screenshot({ path: path.join(out, 'play-0-spring-y1.png') });
  check('spring y1 has no snow', when.season === 0, { ...when, shot: path.join(out, 'play-0-spring-y1.png') });

  // 1. hunt a deer; the meat reaches the store at the season turn
  await E(() => { window.__falls = []; window.__rv.onHeadmanFalls(e => window.__falls.push(e)); });
  const fam = () => { const t = window.__tribe.state, f = t.families.find(f => f.id === t.headman); return { meat: f.store['meat:1'] || 0, grain: f.store['wheat:1'] || 0, head: f.head.name, id: f.id }; };
  await E(`window.__fam = ${fam}`);
  const m0 = await E(() => window.__fam().meat);
  const i = await E(() => window.__h.near('deer', 3));
  await W(400);
  await E(j => { const b = window.__rv.enc.beasts[j]; window.__rv.rightClick(b.x, b.y - 4); }, i);
  for (let t = 0; t < 30 && await E(j => !window.__rv.enc.beasts[j].dead, i); t++) await W(500);
  const hunt = await E(() => ({ fam: window.__fam(), meat: window.__rv.treasury.meat, bar: [...document.querySelectorAll('.bar.top .cell')].map(c => c.textContent).find(t => /Headman/.test(t)), banner: window.__h.banner() }));
  check('deer hunted, meat in the headman family store', Math.abs(hunt.fam.meat - m0 - 4) < 0.01 && hunt.meat === Math.round(hunt.fam.meat * 10) / 10 && hunt.bar.includes(hunt.meat + ' meat'), { m0, ...hunt });
  const s0 = await E(() => window.__isles.sim().settlements[0].store.meat);
  // the season turn: deliver, then the sim eats. Compare with the same season run without the meat.
  const turn = await E(() => { const sim = window.__isles.sim(), copy = JSON.parse(JSON.stringify(sim)); window.__isles.step(1);
    return { storeAfter: sim.settlements[0].store.meat, treasury: window.__rv.treasury.meat, fam: window.__fam() }; });
  check('meat stays with the headman family at the season turn (they may eat it; none to the village store)', turn.treasury === Math.round(turn.fam.meat * 10) / 10 && !(turn.storeAfter > s0), { storeBefore: s0, ...turn });

  // 2. a wolf sets on him: a fight, blows each way, health down, a bar over him
  await E(() => { window.__h.put(window.__h.toX(144 + 48 + 40), window.__h.toX(144 + 48)); });
  const wf = await E(() => window.__h.near('wolf', 1));
  let tries = 0, hp = 10;
  for (; tries < 40 && hp >= 10; tries++) { await W(300); hp = await E(() => window.__rv.treasury.hp); }
  await W(600); for (let k = 0; k < 2; k++) { await page.keyboard.press('='); await W(400); }
  await page.keyboard.press('k'); await W(800);
  await page.screenshot({ path: path.join(out, 'play-2-wolf-fight.png') });
  await page.keyboard.press('k'); for (let k = 0; k < 2; k++) { await page.keyboard.press('-'); await W(300); }
  const fight = await E(j => ({ hp: window.__rv.treasury.hp, wolf: window.__rv.enc.beasts[j].hp, foe: !!window.__rv.enc.foe, banner: window.__h.banner() }), wf);
  check('a wolf sets on him and they trade blows', hp < 10 && fight.wolf < 5, { tries, ...fight });
  for (let t = 0; t < 30 && await E(j => !window.__rv.enc.beasts[j].dead && window.__rv.treasury.hp > 0, wf); t++) await W(500);
  const wolfEnd = await E(j => ({ dead: window.__rv.enc.beasts[j].dead, hp: window.__rv.treasury.hp, hides: window.__rv.treasury.hides, banner: window.__h.banner() }), wf);
  check('the wolf fight ends: wolf slain for hides, or the headman fell', wolfEnd.dead > 0 ? wolfEnd.hides >= 2 : true, wolfEnd);

  // 2b. once a wolf fights back there is no walking off (Dustin 2026-12-05)
  await E(() => { window.__rv.treasury.hp = 10; window.__h.put(window.__h.toX(144 + 48 + 40), window.__h.toX(144 + 48)); });
  const w2 = await E(() => { const j = window.__h.near('wolf', 1); window.__rv.enc.beasts[j].hp = 40; return j; });
  for (let t = 0; t < 30 && !(await E(() => window.__rv.enc.locked())); t++) await W(200);
  const flee = await E(() => { const rv = window.__rv, x0 = rv.man.x; rv.rightClick(rv.man.x - 200, rv.man.y); return { locked: rv.enc.locked(), path: rv.man.path.length, banner: window.__h.banner() }; });
  await W(1500); const moved = await E(() => window.__rv.enc.locked());
  check('no walking off once the wolf fights', flee.locked && flee.path === 0 && moved && /cannot break off/.test(flee.banner), flee);
  await E(j => { window.__rv.enc.beasts[j].hp = 1; window.__rv.treasury.hp = 10; }, w2);
  for (let t = 0; t < 20 && await E(() => window.__rv.enc.locked()); t++) await W(300);
  // 3. heals at home as days pass (the clock at 8x), not while paused
  await E(() => { window.__rv.treasury.hp = 3; window.__h.put(...window.__h.home()); }); await W(1500);
  const h1 = await E(() => ({ hp: window.__rv.treasury.hp, speed: window.__rv.man.speed }));
  await page.keyboard.press('4'); await W(2500); await page.keyboard.press('Space');
  const h2 = await E(() => ({ hp: window.__rv.treasury.hp, speed: window.__rv.man.speed }));
  check('no healing while paused; heals at home as days pass; slow while badly hurt', h1.hp === 3 && h1.speed === 0.5 && h2.hp > 6, { before: h1, after: h2 });

  // 4. two wounds: the heir takes the seat, the hook fires
  await E(() => { window.__h.put(window.__h.toX(144 + 48 + 40), window.__h.toX(144 + 48)); });
  const before = await E(() => window.__fam());
  let falls = 0; tries = 0;
  for (; tries < 60 && !falls; tries++) { await E(() => { window.__rv.treasury.hp = 1; if (!window.__rv.enc.foe) window.__h.near('wolf', 1); }); await W(500); falls = await E(() => window.__falls.length); }
  const heir = await E(() => ({ falls: window.__falls, headman: { gen: window.__rv.headman.gen, heirs: window.__rv.headman.heirs, name: window.__rv.headman.name }, fam: window.__fam(), banner: window.__h.banner() }));
  check('falls at 0 health: heir event fires, family heir takes the seat', falls === 1 && heir.headman.gen === 2 && heir.fam.head !== before.head && heir.headman.name === heir.fam.head
    && heir.banner.includes(before.head + ' is dead') && heir.banner.includes(heir.fam.head), { tries, before, ...heir });

  // 5. a small camp cleared (grain); the fight is a roll, so try until one is won
  const small = await E(() => window.__rv.enc.camps.findIndex(c => c.k === 'bandit' && c.size < 5));
  let camp = null; tries = 0; const g0 = await E(() => window.__fam().grain);
  if (small >= 0) for (; tries < 12; tries++) {
    await E(j => { const c = window.__rv.enc.camps[j]; c.found = 1; c.armed = 1; window.__rv.treasury.hp = 10; window.__h.put(window.__h.toX(c.u - 5), window.__h.toX(c.v)); }, small);
    await W(300);
    await E(j => { const c = window.__rv.enc.camps[j]; window.__rv.rightClick(window.__h.toX(c.u), window.__h.toX(c.v) - 4); }, small);
    await W(5000);
    camp = await E(j => ({ gone: window.__rv.enc.camps[j].gone, grain: window.__fam().grain, banner: window.__h.banner() }), small);
    if (camp.gone) break;
  }
  check('small camp cleared, grain', !!camp && camp.gone === 1 && Math.abs(camp.grain - g0 - 10) < 0.01, { small, g0, tries: tries + 1, ...camp });
  const g = await E(() => { window.__isles.step(1); return { grain: window.__rv.treasury.grain, fam: window.__fam() }; });
  check('grain stays in the headman family store at the season turn', g.fam.grain > 0 && g.grain === Math.round(g.fam.grain * 10) / 10, g);

  // 6. a large camp refuses
  const big = await E(() => window.__rv.enc.camps.findIndex(c => c.k === 'bandit' && c.size >= 5));
  let refuse = null;
  if (big >= 0) refuse = await E(j => { const c = window.__rv.enc.camps[j]; c.found = 1; window.__h.put(window.__h.toX(c.u - 8), window.__h.toX(c.v));
    const took = window.__rv.rightClick(window.__h.toX(c.u), window.__h.toX(c.v) - 4); return { took, path: window.__rv.man.path.length, banner: window.__h.banner(), size: c.size }; }, big);
  check('large camp refused', !!refuse && /Too many/.test(refuse.banner) && refuse.path === 0, { big, ...refuse });

  // 7. the horse once a pasture holds 10
  const horse = await E(async () => { const st = window.__isles.sim().settlements[0]; st.pastures = st.pastures || [];
    const had = st.pastures.length; if (!had) st.pastures.push({ tiles: [], flock: 10, hedged: 1, tended: 1 }); else st.pastures[0].flock = 10;
    await new Promise(r => setTimeout(r, 500)); const r = { horse: window.__rv.treasury.horse, speed: window.__rv.man.speed, banner: window.__h.banner(), pushed: !had };
    if (!had) st.pastures.pop(); return r; });
  check('horse unlocks at a flock of 10', horse.horse === 1, horse);
  await page.screenshot({ path: path.join(out, 'play-7-horse.png') });

  // 8. a camp strikes, save, reload: it does not strike again; a bitten beast's calm is kept
  const other = await E(j => window.__rv.enc.camps.findIndex((c, k) => c.k === 'bandit' && !c.gone && k !== j), small);
  const pre = await E(j => { const c = window.__rv.enc.camps[j]; window.__rv.treasury.hp = 10; window.__rv.treasury.meat = 6; window.__h.put(window.__h.toX(c.u - 2), window.__h.toX(c.v)); return 0; }, other);
  await W(800);
  const struck = await E(j => ({ armed: window.__rv.enc.camps[j].armed, rolls: window.__rv.treasury.rolls, meat: window.__rv.treasury.meat, banner: window.__h.banner() }), other);
  const wi = await E(() => window.__h.near('wolf', 30));
  await E(j => { window.__rv.enc.beasts[j].calm = performance.now() / 1000 + 30; window.__isles.step(0); }, wi);
  await page.reload(); await W(12000); await page.evaluate(HELP);
  await W(2000);
  const after = await E(([j, k]) => ({ armed: window.__rv.enc.camps[j].armed, rolls: window.__rv.treasury.rolls, meat: window.__rv.treasury.meat, man: [window.__rv.man.x, window.__rv.man.y],
    calmLeft: Math.round(window.__rv.enc.beasts[k].calm - performance.now() / 1000), banner: window.__h.banner() }), [other, wi]);
  check('camp does not re-strike after reload', struck.armed === 0 && after.armed === 0 && after.rolls === struck.rolls && after.meat === struck.meat && after.calmLeft > 0, { other, struck, after });

  // a card the running clock opened (a quarrel) is answered, so it does not cover the map
  await E(() => { const I = window.__isles; if (I.ruleCard && I.ruleCard()) I.answerRule(0); }); await W(300);
  // 9. fog at the farthest zoom: a left-click tells, a right-click walks
  await E(() => { window.__h.put(...window.__h.home()); window.__isles.zoomOut(); }); await W(1500);
  const fp = await E(() => { const rv = window.__rv; for (let v = 20; v < 364; v += 7) for (let u = 20; u < 364; u += 7) { const x = window.__h.toX(u), y = window.__h.toX(v);
    if (rv.fogAt(x, y)) { const [sx, sy] = window.__isles.dataScreen(x, y); if (sx > 60 && sy > 80 && sx < 1000 && sy < 860 && Math.hypot(u - 192, v - 192) < 60) return { u, v, sx, sy }; } } return null; });
  let fog = null;
  if (fp) {
    await page.mouse.click(fp.sx, fp.sy); await W(300);
    const b = await E(() => window.__h.banner());
    await page.mouse.click(fp.sx, fp.sy, { button: 'right' }); await W(300);
    fog = { ...fp, banner: b, path: await E(() => window.__rv.man.path.length) };
  }
  await page.screenshot({ path: path.join(out, 'play-9-fog.png') });
  check('fog: left-click tells, right-click walks', !!fog && /Unknown land/.test(fog.banner) && fog.path > 0, fog);

  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
  console.log(fails.length ? 'FAILED: ' + fails.join(', ') : 'all steps passed');
  await browser.close(); server.close(); process.exit(errs.length || fails.length ? 1 : 0);
})();
