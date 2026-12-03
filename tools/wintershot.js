// Winter shots: node tools/wintershot.js <outdir> [seed] [start]. A village in midwinter (and late autumn / thaw), close and mid zoom.
const { chromium } = require('playwright'); const path = require('path'); const http = require('http'); const fs = require('fs');
const out = process.argv[2] || 'winter-shots'; const seed = process.argv[3] || '1'; const start = process.argv[4] || 'farm';
fs.mkdirSync(out, { recursive: true });
const root = path.join(__dirname, '..');
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } const t = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png' }[path.extname(p)] || 'application/octet-stream'; r.writeHead(200, { 'Content-Type': t }); r.end(d); }); }).listen(0);
(async () => {
  const port = srv.address().port; const b = await chromium.launch(); const pg = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errs = []; pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 1500)); });
  await pg.goto(`http://localhost:${port}/?seed=${seed}&start=${start}`); await pg.evaluate(() => localStorage.clear()); await pg.reload();
  await pg.waitForFunction(() => window.__isles && window.__isles.sim && window.__isles.sim(), null, { timeout: 120000 });
  await pg.evaluate(() => { const I = window.__isles; I.setSpeed(0); I.step(4 * 8); });
  const home = await pg.evaluate(() => { const I = window.__isles, st = I.sim().settlements[0], w = I.theWorld(); const hs = st.houses || []; const T = w.TILE || 16;
    if (hs.length) { const x = hs.reduce((a, h) => a + h.x, 0) / hs.length, y = hs.reduce((a, h) => a + h.y, 0) / hs.length; return [x, y]; } return [48 * T, 48 * T]; });
  const shots = [['late-autumn', 2, 0.85], ['midwinter', 3, 0.0], ['thaw', 3, 0.7]];
  for (const [name, season, frac] of shots) {
    await pg.evaluate(([s, f]) => { const I = window.__isles; while (I.sim().season !== s) I.step(1); I.peekYear(s + f); }, [season, frac]);
    for (const z of [1, 2]) { await pg.evaluate(([x, y, z]) => window.__isles.set(x, y, z), [home[0], home[1], z]); await pg.waitForTimeout(600);
      await pg.screenshot({ path: path.join(out, `${name}-z${z}.png`) }); }
  }
  console.log('errors', errs.length, errs.slice(0, 3)); await b.close(); srv.close(); process.exit(errs.length ? 1 : 0);
})();
