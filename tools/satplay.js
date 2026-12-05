// A long play with satellites (?revamp=1), as a player: walk the headman out, settle a family, send a second to join,
// set orders both ways through the panel, stop one, gift; 8x for some years; save to a slot through Esc, reload,
// load the slot and check the satellites, their roads and the region's chunks come back; M, every zoom step and a pan.
// Console errors, the page's memory and frame hitches are watched throughout.
// node tools/satplay.js <seed> <farm|band> [outdir] [years]   (a server on :8000)
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const seed = +process.argv[2] || 1, start = process.argv[3] || 'farm';
const out = process.argv[4] || `/tmp/satplay-${seed}-${start}`, YEARS = +process.argv[5] || 5;
fs.mkdirSync(out, { recursive: true });
let bad = 0; const fail = m => { console.log('FAIL', m); bad++; };
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(e.stack));
  page.on('crash', () => fail('the page crashed'));
  const url = `http://localhost:8000/?revamp=1&seed=${seed}&start=${start}`;
  await page.goto(url); await page.evaluate(() => localStorage.clear()); await page.goto(url);
  const ready = () => page.waitForFunction(() => window.__rv && window.__rv.ready(), null, { timeout: 180000 });
  await ready(); await page.waitForTimeout(800);
  // frame hitches: the longest frame and frames over 200 ms, kept in the page
  const watch = () => page.evaluate(() => { const w = window.__watch = { max: 0, long: 0, n: 0 }; let t = performance.now();
    const f = now => { const d = now - t; t = now; w.n++; if (d > w.max) w.max = d; if (d > 200) w.long++; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  const mem = () => page.evaluate(() => Math.round(performance.memory.usedJSHeapSize / 1e6));
  await watch();
  const shut = async () => { for (let i = 0; i < 8; i++) { const b = await page.$('.voicecard button'); if (!b || !(await b.isVisible())) break; await b.click(); await page.waitForTimeout(300); } };
  await shut();
  const panelOpen = () => page.evaluate(() => !!document.querySelector('.fpanel') && document.querySelector('.fpanel').style.display !== 'none');
  const openPanel = async () => { if (!(await panelOpen())) { await page.keyboard.press('v'); await page.waitForTimeout(400); } };
  const closePanel = async () => { if (await panelOpen()) { await page.keyboard.press('v'); await page.waitForTimeout(300); } };
  const hereLine = () => page.evaluate(() => { const h = window.__rv.placeHere(window.__tribe.state.satellites || []); return h.ok ? (h.join ? 'join' : 'fit to settle') : h.why; });
  // walk: to the nearest free spot past home (as freeSpot finds it), by the headman's own pathing
  const spot = await page.evaluate(() => window.__rv.freeSpot([]));
  const goal = [(spot.u - 144 + 0.5) * 16, (spot.v - 144 + 0.5) * 16];
  console.log('walking to', spot.name, spot.u, spot.v);
  const t0 = Date.now();
  let ok = await page.evaluate(([x, y]) => window.__rv.walkTo(x, y), goal);
  if (!ok) ok = await page.evaluate(([x, y]) => window.__rv.rightClick(x, y), goal);
  while (Date.now() - t0 < 300000) {
    await page.evaluate(() => window.__isles.centre(window.__rv.man.x, window.__rv.man.y));
    await page.waitForTimeout(1000);
    if (!(await page.evaluate(() => window.__rv.man.path.length))) {
      if (/fit to settle/.test(await hereLine())) break;
      const m = await page.evaluate(() => [window.__rv.man.x, window.__rv.man.y]);
      if (Math.hypot(m[0] - goal[0], m[1] - goal[1]) < 32) break;
      await page.evaluate(([x, y]) => window.__rv.rightClick(x, y), goal);
    }
  }
  let line = await hereLine();
  console.log('walked', Math.round((Date.now() - t0) / 1000), 's:', line);
  if (!/fit to settle/.test(line)) { fail('not fit to settle where he stands: ' + line); }

  const send = async (prof) => {
    await openPanel();
    let btn = null;
    for (const b of await page.$$('.fpanel button[data-act=settle]')) if (await b.isVisible()) { btn = b; break; }
    if (!btn) return fail('no Send to settle button');
    await btn.scrollIntoViewIfNeeded(); await btn.click(); await page.waitForTimeout(300);
    const sel = await page.$('.fpanel select[data-pick=main]'); if (!sel) return fail('no main work picker');
    await sel.selectOption(prof);
    const go = await page.$('.fpanel button[data-act=go]'); const label = await go.textContent(); await go.click(); await page.waitForTimeout(500);
    console.log(`sent a family: '${label}' as ${prof}`);
  };
  await send(start === 'band' ? 'hunter' : 'quarryman');
  await send('farmer');
  const order = async (n, good, dir) => {
    await openPanel();
    const b = await page.$('.fpanel button[data-act=order]'); if (!b) return fail('no order row');
    await b.scrollIntoViewIfNeeded(); const r = await b.evaluateHandle(x => x.closest('.row'));
    await (await r.$('select[data-pick=n]')).selectOption(String(n));
    await (await r.$('select[data-pick=good]')).selectOption(good);
    await (await r.$('select[data-pick=dir]')).selectOption(dir);
    await b.click(); await page.waitForTimeout(300);
  };
  await order(10, 'wheat:1', 'home'); await order(5, 'tools:1', 'out'); await order(20, 'stone', 'home');
  // stop the stone order, then a gift
  await page.evaluate(() => { const b = [...document.querySelectorAll('.fpanel button[data-act=unorder]')][2]; b && b.click(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const b = document.querySelector('.fpanel button[data-act=satgift]'); b && b.click(); });
  await page.waitForTimeout(300);
  const orders = await page.evaluate(() => window.__tribe.state.satellites[0].orders.map(o => `${o.n} ${o.good} ${o.dir}`));
  console.log('orders', JSON.stringify(orders), 'gift', JSON.stringify(await page.evaluate(() => window.__tribe.state.satellites[0].giftLast)));
  if (orders.length !== 2) fail('expected two orders after stopping one');
  await page.evaluate(() => { const h = [...document.querySelectorAll('.fpanel h3')].find(e => e.textContent === 'Villages'); h && h.scrollIntoView(); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'panel-villages.png') });
  // planks: every line, row and heading in the panel a whole number of planks high, and none cut off
  const planks = await page.evaluate(() => { const bad = []; for (const e of document.querySelectorAll('.fpanel .ln, .fpanel .row, .fpanel h3')) {
    const h = e.getBoundingClientRect().height; if (h && Math.abs(h / 22 - Math.round(h / 22)) > 0.05) bad.push(`${e.className} ${h}: ${e.textContent.slice(0, 40)}`);
    const g = e.querySelector('.g') || e; if (g.scrollWidth > g.clientWidth + 1 && /Villages/.test(document.querySelector('.fpanel').textContent)) { const t = g.textContent; if (/a season|Gift|broke|Where you stand|folk,/.test(t)) bad.push(`cut: ${t.slice(0, 80)}`); } }
    return bad; });
  console.log('panel lines off plank or cut:', planks.length ? JSON.stringify(planks) : 'none');
  await closePanel();

  // years at 8x
  const yearOf = () => page.evaluate(() => window.__isles.sim().year);
  await page.keyboard.press('4');
  const y0 = await yearOf(), t1 = Date.now(); let heap = [];
  while (Date.now() - t1 < YEARS * 70000 + 60000) {
    await shut();
    const y = await yearOf(); heap.push(await mem());
    if (y >= y0 + YEARS) break;
    await page.waitForTimeout(4000);
  }
  await page.keyboard.press('Space'); await shut();
  const w = await page.evaluate(() => window.__watch);
  console.log(`ran ${await yearOf() - y0} years; heap MB ${heap[0]} -> ${heap[heap.length - 1]} (max ${Math.max(...heap)}); frames ${w.n}, longest ${Math.round(w.max)} ms, ${w.long} over 200 ms`);
  const snap = () => page.evaluate(() => { const S = window.__tribe.state.satellites || [];
    return { year: window.__isles.sim().year, sats: S.map(s => ({ name: s.name, gone: s.gone, folk: s.tribe ? s.tribe.families.reduce((a, f) => a + f.bands.reduce((x, y) => x + y, 0), 0) : 0, orders: s.orders.length, road: s.road ? s.road.length : 0, trod: s.trod })),
      views: window.__satViews.views.size, roads: window.__rv.roads.size, chunks: window.__rv.stats() }; });
  const before = await snap();
  console.log('before save', JSON.stringify(before));
  await page.evaluate(() => { const S = window.__tribe.state.satellites; const s = S && S[0]; const v = s && window.__satViews.views.get(s.id); if (v) window.__isles.centre(v.ox + v.cx, v.oy + v.cy); });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(out, 'before-save.png') });
  // Esc, Save, slot 1
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.click('.menu .mitem[data-item="save"]'); await page.waitForTimeout(200);
  await page.click('.menu .slot'); await page.waitForTimeout(300);
  const yes = await page.$('.menu .btn.yes'); if (yes && await yes.isVisible()) await yes.click();
  await page.waitForTimeout(300);
  const label = await page.evaluate(() => window.__isles.slots()[0]);
  console.log('slot 1:', label); if (!label) fail('nothing saved to slot 1');
  // a new game over the autosave, then load the slot through the menu
  await page.evaluate(() => localStorage.removeItem('isles2.sim'));
  await page.goto(`http://localhost:8000/?revamp=1&seed=${seed + 1}&start=${start}`); await ready();
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.click('.menu .mitem[data-item="load"]'); await page.waitForTimeout(300);
  await Promise.all([page.waitForNavigation({ timeout: 60000 }), page.locator('.menu .slot').nth(1).click()]);   // (Autosave first, then Save 1)
  await ready(); await page.waitForTimeout(3000); await watch();
  const after = await snap();
  console.log('after load ', JSON.stringify(after));
  const same = (a, b) => JSON.stringify(a.sats.map(s => [s.name, s.folk, s.orders, s.road])) === JSON.stringify(b.sats.map(s => [s.name, s.folk, s.orders, s.road]));
  if (!same(before, after) || after.year !== before.year) fail('the satellites did not come back as saved');
  if (after.views !== before.sats.filter(s => !s.gone).length) fail(`satellite views ${after.views}`);
  if (before.roads && !after.roads) fail('the roads did not come back');
  await page.evaluate(() => { const s = window.__tribe.state.satellites[0]; const v = s && window.__satViews.views.get(s.id); if (v) window.__isles.centre(v.ox + v.cx, v.oy + v.cy); });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(out, 'after-load.png') });
  // M, every zoom step, a pan
  await page.keyboard.press('m'); await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(out, 'm-region.png') });
  const zooms = [];
  for (let i = 0; i < 8; i++) { await page.keyboard.press('+'); await page.waitForTimeout(1500); zooms.push(await page.evaluate(() => window.__isles.zoom())); }
  await page.screenshot({ path: path.join(out, 'zoom-in-most.png') });
  for (let i = 0; i < 8; i++) { await page.keyboard.press('-'); await page.waitForTimeout(1200); zooms.push(await page.evaluate(() => window.__isles.zoom())); }
  console.log('zoom steps', zooms.map(z => +z.toFixed(3)).join(' '));
  await page.keyboard.press('+'); await page.waitForTimeout(800);
  for (let k = 0; k < 4; k++) { await page.mouse.move(900, 500); await page.mouse.down(); await page.mouse.move(500, 300, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(1500); }
  await page.screenshot({ path: path.join(out, 'panned.png') });
  const w2 = await page.evaluate(() => window.__watch);
  console.log(`after load: frames ${w2.n}, longest ${Math.round(w2.max)} ms, ${w2.long} over 200 ms; heap ${await mem()} MB; chunks ${JSON.stringify(await page.evaluate(() => window.__rv.stats()))}`);
  console.log(errs.length ? 'console errors:\n' + [...new Set(errs)].join('\n') : 'no console errors');
  if (errs.length) bad++;
  await browser.close();
  console.log(bad ? `satplay: ${bad} problems` : 'satplay ok');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL script:', e.message); process.exit(1); });
