// Playtest of phase 5 (?revamp=1): raise a brewhouse and shrine, set brewers and priests, feast each autumn,
// answer cards as a player would, 30 years; prints a yearly line and the log; shots to <outdir>.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const LORD = process.env.MODE === 'lord';   // the headman lays a field a year and buys common fields with his spare grain
const FARM = process.env.MODE === 'farm' || LORD;   // farm-first: no shops, a new field each spring the farmers have hands for
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp/shots', YEARS = +(process.env.YEARS || 30);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
(async () => {
  fs.mkdirSync(out, { recursive: true });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`, url = base + `?revamp=1&seed=${process.env.SEED || 1}&start=${process.env.START || 'farm'}`;
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(String(e)));
  await page.goto(url); await page.evaluate(() => localStorage.clear()); await page.goto(url); await page.waitForTimeout(12000);
  // a player's opening: lay a quarry on the nearest stone, and set a woodcutter and a quarryman family
  const F = '/src/revamp/families.js', R = '/src/revamp/rule.js';
  const opening = FARM ? 'farm first' : await page.evaluate(async F => { const fam = await import(F), I = window.__isles, w = I.theWorld(), st = window.__tribe.state;
    const d = w.deposits.find(d => d.kind === 'stone'); let q = false;
    if (d) for (const j of d.tiles) if (!q && I.placeAt('quarry', j % w.N, Math.floor(j / w.N), false)) q = true;
    const fs = st.families.filter(f => f.id !== st.headman && (f.prof === 'farmer' || f.prof === 'herder')).sort((a, b) => fam.folkOf(a) - fam.folkOf(b));
    if (fs[0]) fam.setProfession(st, fs[0], 'woodcutter'); if (q && fs[1]) fam.setProfession(st, fs[1], 'quarryman');
    return { quarry: q, wood: fs[0]?.head.name, stone: fs[1]?.head.name }; }, F);
  console.log('opening', JSON.stringify(opening));
  // each spring, try to raise a brewhouse and a shrine near the village heart (as a player would, till they stand)
  const tryRaise = () => page.evaluate(() => { const I = window.__isles, w = I.theWorld(), v = { x: Math.floor(w.village.x / 16), y: Math.floor(w.village.y / 16) }, st0 = I.sim().settlements[0], got = [];
    for (const type of ['brewhouse', 'shrine']) { if (st0.buildings.some(b => b.type === type)) continue;
      let ok = false; for (let r = 4; r < 20 && !ok; r++) for (let a = 0; a < 16 && !ok; a++) ok = I.placeAt(type, Math.round(v.x + r * Math.cos(a * Math.PI / 8)), Math.round(v.y + r * Math.sin(a * Math.PI / 8)), false);
      if (ok) got.push(type); }
    return got; });
  if (LORD) await page.evaluate(() => { window.__LORD = 1; });
  const rows = [];
  for (let y = 0; y < YEARS; y++) {
    if (FARM) { const g = await page.evaluate(() => { const I = window.__isles, w = I.theWorld(), st = window.__tribe.state, v = { x: Math.floor(w.village.x / 16), y: Math.floor(w.village.y / 16) };
        const hands = st.families.filter(f => f.prof === 'farmer').reduce((a, f) => a + f.bands[2] + f.bands[3], 0), fields = I.sim().settlements[0].plots.length;
        if (hands <= fields * 4 && !window.__LORD) return 0; let n = 0;
        const used = new Set(I.sim().settlements[0].plots.flatMap(p => p.tiles)), free = (x, y) => ![-2, 0, 2].some(dx => [-2, 0, 2].some(dy => used.has((y + dy) * w.N + x + dx)));
        for (let r = 5; r < 26 && n < (window.__LORD ? 1 : Math.ceil((hands - fields * 4) / 4)); r++) for (let a = 0; a < 24 && n < 3; a++) if (free(Math.round(v.x + r * Math.cos(a * Math.PI / 12)), Math.round(v.y + r * Math.sin(a * Math.PI / 12))) && I.placeAt('field', Math.round(v.x + r * Math.cos(a * Math.PI / 12)), Math.round(v.y + r * Math.sin(a * Math.PI / 12)), false)) n++;
        return n; }); if (g) console.log(`  y${y}: laid ${g} fields`); }
    else { const g = await tryRaise(); if (g.length) console.log(`  y${y}: raised ${g.join(', ')}`); }
    for (let s = 0; s < 4; s++) {
      const r = await page.evaluate(async ([F, R]) => { const fam = await import(F), rule = await import(R);
        const tr = window.__tribe, st = tr.state, I = window.__isles, said = [];
        const built = t => (st.buildings || []).some(b => b.type === t && b.built);
        // once raised, give the brewhouse and shrine a family each (the smallest farming family not the headman's)
        const pick = () => st.families.filter(f => f.id !== st.headman && f.prof === 'farmer').sort((a, b) => fam.folkOf(a) - fam.folkOf(b))[0];
        if (built('brewhouse') && !st.families.some(f => f.prof === 'brewer') && pick()) { const f = pick(); fam.setProfession(st, f, 'brewer'); said.push('brewer ' + f.head.name); }
        if (built('shrine') && !st.families.some(f => f.prof === 'priest') && pick()) { const f = pick(); fam.setProfession(st, f, 'priest'); said.push('priest ' + f.head.name); }
        // the harvest feast in autumn, if the store can bear it
        if (st.season >= 2 && st.rule?.feastYear !== st.year) { const c = rule.feastCost(st, 'tribe'); const ok = rule.feast(st, 'tribe'); if (!c.can) said.push('feast: store too low'); }
        // answer a card as a player: rising -> face down when stronger, else give in; quarrel -> favour the more loyal clan's side
        const card = I.ruleCard && I.ruleCard();
        if (card) { let i = card.kind === 'rise' ? (card.strong ? 1 : 0) : 0; said.push('card: ' + card.title + ' -> ' + (card.answers?.[i]?.label || card.answers?.[i] || i)); I.answerRule(i); }
        if (window.__LORD && st.season === 3) { const land = await import('/src/revamp/land.js');
          // keep next year's feast in hand, then buy the best common field the rest will pay for
          const keep = rule.feastCost(st, 'tribe').allGrain * 1.5;
          for (let k = 0; k < 3; k++) { const fl = land.bestCommon(st); if (!fl) break; const p = land.fieldPrice(st, fl);
            if ((st.treasury.store['wheat:1'] || 0) - keep < p) break; if (land.buyField(st, fl, 'headman')) said.push(`bought a field for ${Math.round(p)}`); else break; } }
        I.step(1);
        return said; }, [F, R]);
      if (r.length) console.log(`  y${y} s${s}: ${r.join('; ')}`);
    }
    const row = await page.evaluate(async F => { const fam = await import(F); const st = window.__tribe.state;
      const hm = st.families.find(f => f.id === st.headman);
      return { y: st.year, head: Math.round(fam.wealthOf(st, hm)), headPer: Math.round(fam.wealthOf(st, hm) / fam.folkOf(hm)), headCls: hm.cls, rich: Math.round(Math.max(...st.families.map(f => fam.wealthOf(st, f) / fam.folkOf(f)))), fields: window.__isles.sim().settlements[0].plots.length, his: (st.fields || []).filter(x => x.owner === 'headman').length, crop: (st.fields || []).filter(x => x.owner != null && x.owner !== 'headman').length, cropHands: Math.round((st.fields || []).filter(x => x.owner === 'headman').reduce((a, x) => a + Object.values(x.hands || {}).reduce((p, q) => p + q, 0), 0)), common: (st.fields || []).filter(x => x.owner == null).length, folk: fam.tribeFolk(st), fams: st.families.length, loyal: Math.round(fam.tribeLoyalty(st)), dues: st.dues,
        store: Math.round(st.treasury.store['wheat:1'] || 0), meat: Math.round(st.treasury.store['meat:1'] || 0),
        clans: st.clans.map(c => `${c.name}:${Math.round(c.loyal)}${c.step ? '/' + c.step : ''}`).join(' '),
        stone: Math.round(st.families.reduce((a, f) => a + (f.store.stone || 0), 0)), wood: Math.round(st.families.reduce((a, f) => a + (f.store.wood || 0), 0)), gods: st.families.some(f => f.prof === 'priest'), ale: st.families.reduce((a, f) => a + (f.store['drink:1'] || 0), 0), over: st.over || '' }; }, F);
    rows.push(row); console.log(JSON.stringify(row));
    if (row.over) break;
    if ([5, 15, 29].includes(y)) { await page.keyboard.press('v'); await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, `play-y${y + 1}.png`) }); await page.keyboard.press('v'); }
  }
  const log = await page.evaluate(() => window.__tribe.state.log.map(l => `y${l.year}s${l.season} ${l.text}`));
  console.log('LOG\n' + log.join('\n'));
  await page.screenshot({ path: path.join(out, 'play-end-map.png') });
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
  await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);
})();
