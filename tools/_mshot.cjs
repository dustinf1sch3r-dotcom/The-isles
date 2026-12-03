const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = '/home/user/The-isles', out = process.argv[2] || '/tmp/claude-0/mshots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage(); let errs = 0;
  page.on('console', m => { if (m.type() === 'error') { errs++; console.log('console', m.text()); } });
  page.on('pageerror', e => { errs++; console.log('pageerror', e.message); });
  await page.goto(base + '?seed=1&start=farm');
  await page.waitForFunction(() => window.__isles, null, { timeout: 20000 });
  await page.waitForTimeout(500);
  const spot = await page.evaluate(() => {
    const I = window.__isles, s = I.sim(), st = s.settlements[0];
    s.trade.open = true; s.trade.openedYear = 0; st.bands[2] += 20; st.store.wood += 200; st.store.stone += 100;
    const N = I.n, T = I.tile, vx = st.x / T, vy = st.y / T; let best = null;
    for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) if (I.canWork('market', tx, ty)) { const d = Math.hypot(tx - vx, ty - vy); if (d > 4 && (!best || d < best.d)) best = { tx, ty, d }; }
    return best;
  });
  console.log('spot', JSON.stringify(spot));
  await page.evaluate(() => window.__isles.tab('works'));
  await page.evaluate(() => window.__isles.setWorksMode('market'));
  const T = 16;
  await page.evaluate(s => { const I = window.__isles, st = I.steps(); I.set((s.tx + 0.5) * 16, (s.ty + 0.5) * 16, 2); }, spot);
  await page.waitForTimeout(300);
  const p = await page.evaluate(s => { const r = document.querySelector('#view').getBoundingClientRect(); const q = window.__isles.screenAt((s.tx + 0.5) * 16, (s.ty + 0.5) * 16); return { x: r.left + q.x, y: r.top + q.y }; }, spot);
  await page.mouse.move(p.x, p.y); await page.waitForTimeout(150); await page.mouse.move(p.x + 1, p.y); await page.waitForTimeout(500);
  console.log('ghost', JSON.stringify(await page.evaluate(() => window.__isles.ghost())));
  await page.screenshot({ path: path.join(out, 'market-ghost-iso.png') });
  await page.mouse.click(p.x + 1, p.y); await page.waitForTimeout(300);
  await page.evaluate(() => { const I = window.__isles, st = I.sim().settlements[0]; for (const b of st.buildings) if (b.type === 'market') Object.assign(b, { paid: true, built: true, progress: 1 }); I.setWorksMode(null); I.step(1); });
  await page.waitForTimeout(800);
  const mk = await page.evaluate(() => window.__isles.sim().settlements[0].buildings.find(b => b.type === 'market'));
  console.log('market', JSON.stringify(mk));
  for (const z of [2, 3]) {
    await page.evaluate(([b, z]) => { const I = window.__isles, st = I.steps(); I.set((b.tile % 96 + 0.5) * 16, (Math.floor(b.tile / 96)) * 16, z); }, [mk, z]);
    await page.mouse.move(5, 5); await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(out, `market-built-iso-z${z}.png`) });
  }
  await page.evaluate(() => window.__isles.tab('trade')); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'market-trade-auto.png') });
  await page.click('.trade .mmode .btn:nth-child(2)'); await page.waitForTimeout(200);
  await page.click('.trade .mstep[data-good="wood"][data-kind="sell"]'); await page.click('.trade .mstep[data-good="wood"][data-kind="sell"]');
  await page.click('.trade .mstep[data-good="wool"][data-kind="buy"]'); await page.waitForTimeout(200);
  await page.evaluate(() => { const e = document.querySelector('.trade .mmode'); e && e.scrollIntoView(); });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(out, 'market-trade-orders.png') });
  console.log('orders', JSON.stringify(await page.evaluate(() => window.__isles.sim().trade.market)));
  await page.evaluate(() => window.__isles.tab('jobs')); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, 'market-jobs.png') });
  console.log('errors', errs);
  await browser.close(); server.close();
})();
