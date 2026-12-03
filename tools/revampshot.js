// Screenshots of the revamp (?revamp=1): the region, fog and the headman, and a right-click walk.
// node tools/revampshot.js <outdir>; exits non-zero on console errors.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp/shots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); else if (/revamp/.test(m.text())) console.log(m.text()); }); page.on('pageerror', e => errs.push(String(e)));
  const t0 = Date.now();
  await page.goto(base + '?revamp=1&seed=1&start=farm'); await page.waitForTimeout(12000);
  console.log('loaded + 12 s in', Date.now() - t0, 'ms');
  await page.keyboard.press('-'); await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, 'rv-a-home.png') });
  await page.mouse.click(300, 250, { button: 'right' }); await page.waitForTimeout(8000);
  await page.keyboard.press('k'); await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, 'rv-b-walked.png') });
  await page.keyboard.press('k'); for (let i = 0; i < 3; i++) { await page.keyboard.press('-'); await page.waitForTimeout(800); }
  await page.screenshot({ path: path.join(out, 'rv-c-far.png') });
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
  await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);
})();
