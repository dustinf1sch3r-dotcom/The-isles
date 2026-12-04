// The six revamp shops, raised and half raised, summer and winter: node tools/shopshot.js <outdir>
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp/shots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
const SHOPS = process.env.TYPES ? process.env.TYPES.split(',') : ['dairy', 'butcher', 'kiln', 'joiner', 'glasshouse', 'chandler'];
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(String(e)));
  await page.goto(base + '?revamp=1&seed=1&start=farm'); await page.waitForFunction(() => window.__isles && window.__isles.sim(), null, { timeout: 120000 }); await page.waitForTimeout(3000);
  const placed = await page.evaluate(SHOPS => { const I = window.__isles, st = I.sim().settlements[0], T = 16, got = {};
    Object.assign(st.store, { wood: 999, stone: 999, clay: 999 });
    for (const [i, type] of [SHOPS.includes('joiner') ? 'joiner' : SHOPS[0], ...SHOPS.filter(t => t !== (SHOPS.includes('joiner') ? 'joiner' : SHOPS[0]))].entries()) {
      for (let r = 8; r < 40 && got[type] == null; r++) for (let a = 0; a < 48 && got[type] == null; a++) {
        const tx = Math.round(st.x / T + r * Math.cos(a / 7.6 + i)), ty = Math.round(st.y / T + r * Math.sin(a / 7.6 + i));
        if (I.whyNotWork(type, tx, ty) == null && Object.values(got).every(([x, y]) => Math.hypot(x - tx, y - ty) > 5)) { I.toggleWork(type, tx, ty); let b = st.buildings.find(q => q.type === type);
          const j = st.buildings.find(q => SHOPS.includes(q.type));
          if (!b && j) { b = JSON.parse(JSON.stringify(j)); Object.assign(b, { type, tile: ty * I.n + tx }); st.buildings.push(b); }
          if (b) got[type] = [b.tile % I.n, Math.floor(b.tile / I.n)]; }
      }
    }
    for (const t of SHOPS) if (got[t] == null) got[t + 'Why'] = I.whyNotWork(t, Math.round(st.x / T) + 9, Math.round(st.y / T));
    return got; }, SHOPS);
  console.log('placed', JSON.stringify(placed));
  const set = async (built, prog) => page.evaluate(([S, built, prog]) => { const st = window.__isles.sim().settlements[0];
    for (const b of st.buildings) if (S.includes(b.type)) Object.assign(b, { paid: true, built, progress: prog }); }, [SHOPS, built, prog]);
  const shoot = async name => { for (const t of SHOPS) { if (!placed[t]) continue;
      await page.evaluate(([x, y]) => window.__isles.look((x + 0.5) * 16, (y + 0.5) * 16 - 8, 2), placed[t]);
      await page.waitForTimeout(1200);
      const [sx, sy] = await page.evaluate(([x, y]) => window.__isles.dataScreen((x + 0.5) * 16 - 4, (y + 0.5) * 16 - 10), placed[t]);
      await page.screenshot({ path: path.join(out, `${t}-${name}.png`), clip: { x: Math.max(0, sx - 210), y: Math.max(0, sy - 200), width: 420, height: 340 } }); } };
  await set(false, 0.55); await page.evaluate(() => window.__isles.shown(0.55)); await page.evaluate(() => window.__isles.step(1)); await page.waitForTimeout(3000);
  await set(false, 0.55); await shoot('raising');
  await page.evaluate(() => window.__isles.shown(null));
  await set(true, 1); await page.evaluate(() => window.__isles.step(1)); await page.waitForTimeout(3000); await shoot('summer');
  for (let k = 0; k < 4 && (await page.evaluate(() => window.__isles.sim().season)) !== 3; k++) await page.evaluate(() => window.__isles.step(1));
  console.log('season', await page.evaluate(() => window.__isles.sim().season)); await page.waitForTimeout(4000); await shoot('winter');
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
  await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);
})();
