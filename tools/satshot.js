// Founding satellites as a player does (?revamp=1): the headman is walked out through the fog by right-clicks on
// the map until the family panel says the ground where he stands is fit to settle; a family is sent there with
// 'Send to settle', a main work and 'Settle here', a second goes to join it ('Join them'); then the game runs at 8x
// for two years and the village is shot close (zoom 1), a step out, and the panel.
// node tools/satshot.js [outdir]   (a server on :8000: python3 -m http.server 8000 from the repo root)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = process.argv[2] || '/mnt/project-files/satellites';
fs.mkdirSync(out, { recursive: true });
const fail = m => { console.log('FAIL', m); process.exitCode = 1; };
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(e.stack));
  await page.goto('http://localhost:8000/?revamp=1&seed=1&start=farm');
  await page.waitForFunction(() => window.__rv && window.__rv.ready(), null, { timeout: 120000 });
  await page.waitForTimeout(1000);
  // the region's ground is painted a chunk a frame as the view needs it: wait till the view's chunks are drawn
  const painted = async () => { await page.waitForFunction(() => window.__rv.stats().waiting === 0, null, { timeout: 60000 }).catch(() => fail('region chunks still waiting')); await page.waitForTimeout(800); };
  const shut = async () => { for (let i = 0; i < 8; i++) { const b = await page.$('.voicecard button'); if (!b || !(await b.isVisible())) break; await b.click(); await page.waitForTimeout(300); } };
  await shut();
  const panelOpen = () => page.evaluate(() => !!document.querySelector('.fpanel') && document.querySelector('.fpanel').style.display !== 'none');
  const openPanel = async () => { if (!(await panelOpen())) { await page.keyboard.press('v'); await page.waitForTimeout(400); } };
  const closePanel = async () => { if (await panelOpen()) { await page.keyboard.press('v'); await page.waitForTimeout(300); } };
  const hereLine = async () => { await openPanel(); const t = await page.evaluate(() => [...document.querySelectorAll('.fpanel .ln')].map(e => e.textContent).find(t => /Where you stand/.test(t)) || ''); await closePanel(); return t; };
  const man = () => page.evaluate(() => [window.__rv.man.x, window.__rv.man.y]);
  const manScreen = () => page.evaluate(() => window.__isles.dataScreen(window.__rv.man.x, window.__rv.man.y));
  const canvasBox = await page.evaluate(() => { const r = document.querySelector('#view canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });

  // zoom out a step so a click reaches further
  for (let i = 0; i < 2; i++) { await page.keyboard.press('-'); await page.waitForTimeout(300); }
  // walk: right-click on the map ahead of him, outward from home; when he stops getting on, swing the heading round
  let turn = 0, line = await hereLine(), clicks = 0;
  const t0 = Date.now();
  while (!/fit to settle/.test(line) && Date.now() - t0 < 420000) {
    const before = await man(), C = 768;
    await page.evaluate(([x, y]) => window.__isles.centre(x, y), before); await page.waitForTimeout(150);   // the camera on him, as a player pans
    const a = Math.atan2(before[1] - C, before[0] - C || 1) + turn;
    const [sx, sy] = await page.evaluate(([x, y]) => window.__isles.dataScreen(x, y), [before[0] + Math.cos(a) * 160, before[1] + Math.sin(a) * 160]);
    const x = Math.max(canvasBox.x + 20, Math.min(canvasBox.x + canvasBox.w - 20, canvasBox.x + sx)), y = Math.max(canvasBox.y + 60, Math.min(canvasBox.y + canvasBox.h - 40, canvasBox.y + sy));
    await page.mouse.click(x, y, { button: 'right' }); clicks++;
    // until he stands still again
    let last = before;
    for (let k = 0; k < 20; k++) { await page.waitForTimeout(700); const p = await man(); if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1) break; last = p; }
    const after = await man();
    if (Math.hypot(after[0] - before[0], after[1] - before[1]) < 24) turn += 0.9; else if (Math.abs(turn) > 0) turn *= 0.5;
    line = await hereLine();
    if (clicks % 5 === 0) console.log(`walk ${clicks}: at ${after.map(Math.round)}: ${line}`);
  }
  console.log(`walked ${clicks} right-clicks, ${Math.round((Date.now() - t0) / 1000)} s:`, line);
  if (!/fit to settle/.test(line)) fail('never found ground fit to settle');

  // the family panel: 'Send to settle' on a family, a main work, 'Settle here'
  const send = async (what) => {
    await openPanel();
    let btn = null;
    for (const b of await page.$$('.fpanel button[data-act=settle]')) if (await b.isVisible()) { btn = b; break; }
    if (!btn) { console.log('panel:', (await page.evaluate(() => document.querySelector('.fpanel').innerText)).slice(0, 1500)); return fail('no Send to settle button shown'); }
    await btn.scrollIntoViewIfNeeded(); await btn.click(); await page.waitForTimeout(400);
    const sel = await page.$('.fpanel select[data-pick=main]');
    if (!sel) return fail('no main work to pick: ' + (await page.evaluate(() => [...document.querySelectorAll('.fpanel .row .g')].map(e => e.textContent).filter(Boolean).join(' | '))));
    await sel.selectOption('farmer');
    const go = await page.$('.fpanel button[data-act=go]'); const label = await go.textContent();
    await go.click(); await page.waitForTimeout(600);
    console.log(what, `clicked '${label}'`);
  };
  await send('first family:');
  line = await hereLine(); console.log('after the first:', line);
  await send('second family:');
  const sats = await page.evaluate(() => (window.__tribe.state.satellites || []).map(s => ({ name: s.name, u: s.u, v: s.v, days: s.days, main: s.main, families: s.tribe.families.length })));
  console.log('satellites', JSON.stringify(sats));
  if (sats.length !== 1 || sats[0].families < 2) fail('expected one village of two families');
  await openPanel(); await page.waitForTimeout(400);
  await page.evaluate(() => { const el = [...document.querySelectorAll('.fpanel .ln, .fpanel h3, .fpanel b')].find(e => /Villages|ours/.test(e.textContent)); if (el) el.scrollIntoView(); });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'real-panel.png') });
  // a standing order through the panel's order row: 10 grain a season home
  {
    const row = await page.$('.fpanel button[data-act=order]');
    if (!row) fail('no order row in the panel');
    else {
      await row.scrollIntoViewIfNeeded();
      const r = await row.evaluateHandle(b => b.closest('.row'));
      await (await r.$('select[data-pick=n]')).selectOption('10');
      await (await r.$('select[data-pick=good]')).selectOption('wheat:1');
      await (await r.$('select[data-pick=dir]')).selectOption('home');
      await row.click(); await page.waitForTimeout(500);
      const orders = await page.evaluate(() => window.__tribe.state.satellites[0].orders.map(o => `${o.n} ${o.good} ${o.dir}`));
      console.log('orders', JSON.stringify(orders));
      if (!orders.length) fail('the order was not set');
    }
  }
  await closePanel();

  // two years at 8x
  await page.keyboard.press('4');
  const y0 = await page.evaluate(() => window.__isles.sim().year);
  const t1 = Date.now();
  while (Date.now() - t1 < 360000) {
    await shut();
    const y = await page.evaluate(() => window.__isles.sim().year);
    if (y >= y0 + 2) break;
    await page.waitForTimeout(3000);
  }
  await page.keyboard.press('Space'); await page.waitForTimeout(300); await shut();
  const after = await page.evaluate(() => { const s = window.__tribe.state.satellites[0], sv = window.__satViews.views.get(s.id);
    return { year: window.__isles.sim().year, season: window.__isles.sim().season, folk: s.tribe.families.reduce((a, f) => a + f.bands.reduce((x, y) => x + y, 0), 0), families: s.tribe.families.length,
      tiers: s.tribe.families.map(f => f.tier), farmers: s.tribe.families.filter(f => f.prof === 'farmer').length, homes: sv ? sv.homes.length : -1, fields: sv ? sv.st.plots.length : -1, folkShown: sv ? sv.folk.stats().count : -1 }; });
  console.log('after two years', JSON.stringify(after));

  // the village close (zoom 1) and a step out
  const centre = () => page.evaluate(() => { const s = window.__tribe.state.satellites[0], v = window.__satViews.views.get(s.id); window.__isles.centre(v.ox + v.cx, v.oy + v.cy); });
  const zoomTo = async z => { for (let i = 0; i < 8; i++) { const s = await page.evaluate(() => window.__isles.zoom ? window.__isles.zoom() : null); if (s == null || Math.abs(s - z) < 1e-6) break; await page.keyboard.press(s < z ? '+' : '-'); await page.waitForTimeout(250); } };
  await zoomTo(1); await centre(); await page.waitForTimeout(2500); await painted();
  await page.screenshot({ path: path.join(out, 'real-close.png') });
  await zoomTo(0.5); await centre(); await page.waitForTimeout(2500); await painted();
  await page.screenshot({ path: path.join(out, 'real-mid.png') });
  // both villages on the one map: M draws back to the land round home, a step in, then drag the map as a player would
  await page.keyboard.press('m'); await page.waitForTimeout(3000);
  await page.keyboard.press('+'); await page.waitForTimeout(1500);
  for (let k = 0; k < 3; k++) {
    await page.screenshot({ path: path.join(out, 'real-both-' + k + '.png') });
    await page.mouse.move(800, 450); await page.mouse.down(); await page.mouse.move(600, 520, { steps: 10 }); await page.mouse.move(450, 560, { steps: 10 }); await page.mouse.up();
    await page.waitForTimeout(3000);
  }
  // the road between home and the village: M, a step in, centred between them; then close where it meets the village
  const road = await page.evaluate(() => { const s = window.__tribe.state.satellites[0]; const o = s.orders[0];
    return { pts: s.road ? s.road.length : 0, trod: s.trod, porters: s.porters, last: o && o.last, look: window.__rv.roads.get(s.id) ? window.__rv.roads.get(s.id).key : null }; });
  console.log('road', JSON.stringify(road));
  if (!road.pts) fail('no road to the satellite');
  if (!(road.trod > 0)) fail('the road was never trodden');
  // the headman walks home along the road by right-clicks on it, as a player following it would (so it is all explored)
  {
    await zoomTo(0.5);
    const R = await page.evaluate(() => window.__tribe.state.satellites[0].road);
    for (let k = R.length - 1; k >= 0; k -= 4) {
      const p = await man(), q = R[Math.max(0, k)];
      await page.evaluate(([x, y]) => window.__isles.centre(x, y), p); await page.waitForTimeout(150);
      const [sx, sy] = await page.evaluate(([x, y]) => window.__isles.dataScreen(x, y), q);
      await page.mouse.click(Math.max(canvasBox.x + 20, Math.min(canvasBox.x + canvasBox.w - 20, canvasBox.x + sx)), Math.max(canvasBox.y + 60, Math.min(canvasBox.y + canvasBox.h - 40, canvasBox.y + sy)), { button: 'right' });
      let last = p; for (let j = 0; j < 30; j++) { await page.waitForTimeout(500); const r = await man(); if (Math.hypot(r[0] - last[0], r[1] - last[1]) < 1) break; last = r; }
      if (k > 0 && k < 4) k = 4;
    }
    console.log('walked home along the road to', (await man()).map(Math.round));
  }
  await page.keyboard.press('m'); await page.waitForTimeout(2000); await page.keyboard.press('+'); await page.waitForTimeout(1000);
  await page.evaluate(() => { const s = window.__tribe.state.satellites[0], R = s.road; const m = R[Math.floor(R.length / 2)]; window.__isles.centre(m[0], m[1]); });
  await page.waitForTimeout(3000); await painted();
  await page.screenshot({ path: path.join(out, 'road-both.png') });
  await zoomTo(0.5);
  await page.evaluate(() => { const s = window.__tribe.state.satellites[0], v = window.__satViews.views.get(s.id), t = v.trackLine; const e = t[t.length - 1]; window.__isles.centre(e[0] + v.ox, e[1] + v.oy); });
  await page.waitForTimeout(3000); await painted();
  await page.screenshot({ path: path.join(out, 'road-close.png') });
  // the region at the home map's own detail: zoom 0.5 midway along the road, then zoom 1 on woods by a river
  await page.evaluate(() => { const R = window.__tribe.state.satellites[0].road, m = R[Math.floor(R.length / 2)]; window.__isles.centre(m[0], m[1]); });
  await page.waitForTimeout(2000); await painted();
  await page.screenshot({ path: path.join(out, 'region-detail-mid.png') });
  {
    // the nearest woods by a river out past the home map; the headman walks there (right-click), as a player would
    const spot = await page.evaluate(() => { const L = window.__rv.land, N = 384, m = window.__rv.man, mu = m.x / 16 + 144, mv = m.y / 16 + 144; let best = null, bd = Infinity;
      for (let v = 3; v < N - 3; v++) for (let u = 3; u < N - 3; u++) { const i = v * N + u; if (L.gr[i] !== 1 || L.wk[i] || (u >= 140 && v >= 140 && u < 244 && v < 244)) continue;
        let river = false, woods = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const j = (v + b) * N + u + a; if (L.wk[j] === 3) river = true; if (L.gr[j] === 1 && !L.wk[j]) woods++; }
        if (!river || woods < 20) continue; const d = (u - mu) ** 2 + (v - mv) ** 2; if (d < bd) { bd = d; best = [(u - 144 + 0.5) * 16, (v - 144 + 0.5) * 16]; } }
      return best; });
    if (!spot) fail('no woods by a river in the region');
    else {
      const ok = await page.evaluate(([x, y]) => window.__rv.walkTo(x, y), spot);
      console.log('walking to woods by a river at', spot.map(Math.round), ok ? '' : '(no way)');
      const t2 = Date.now();
      while (Date.now() - t2 < 240000) { const p = await page.evaluate(() => window.__rv.man.path.length); if (!p) break; await page.evaluate(() => window.__isles.centre(window.__rv.man.x, window.__rv.man.y)); await page.waitForTimeout(1000); }
      await zoomTo(1); await page.evaluate(([x, y]) => window.__isles.centre(x, y), spot);
      await page.waitForTimeout(2000); await painted();
      await page.screenshot({ path: path.join(out, 'region-detail-close.png') });
    }
  }
  console.log('region', JSON.stringify(await page.evaluate(() => window.__rv.stats())));
  // the farther step: M only, then home dragged to the middle as a player would, so the road out to the village shows whole
  await page.keyboard.press('m'); await page.waitForTimeout(2000);
  for (let k = 0; k < 3; k++) {
    const [hx, hy] = await page.evaluate(() => window.__isles.dataScreen(768, 768));
    const fx = canvasBox.x + hx, fy = canvasBox.y + hy, tx = canvasBox.x + canvasBox.w / 2, ty = canvasBox.y + canvasBox.h / 2;
    if (Math.hypot(fx - tx, fy - ty) < 30) break;
    const sx = Math.max(canvasBox.x + 20, Math.min(canvasBox.x + canvasBox.w - 20, fx)), sy = Math.max(canvasBox.y + 60, Math.min(canvasBox.y + canvasBox.h - 40, fy));
    await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + (tx - fx) / 2, sy + (ty - fy) / 2, { steps: 10 }); await page.mouse.move(sx + tx - fx, sy + ty - fy, { steps: 10 }); await page.mouse.up();
    await page.waitForTimeout(800);
  }
  await page.waitForTimeout(2000);
  console.log('far zoom', await page.evaluate(() => window.__isles.zoom()));
  await page.screenshot({ path: path.join(out, 'road-far.png') });
  console.log(errs.length ? 'console errors:\n' + errs.join('\n') : 'no console errors');
  if (errs.length) process.exitCode = 1;
  await browser.close();
})();
