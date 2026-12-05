// Screens of a fight (?revamp=1): the headman and a wolf trading blows, their health bars, a deer hunt.
// node tools/fightshot.js <outdir>; exits non-zero on console errors.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp/shots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/?revamp=1&seed=1&start=farm`;
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(String(e)));
  await page.goto(url); await page.evaluate(() => localStorage.clear()); await page.goto(url); await page.waitForTimeout(12000);
  const W = ms => page.waitForTimeout(ms), E = (f, a) => page.evaluate(f, a);
  // walk the headman out to the woods by right-clicks, as a player would, then meet a wolf there
  await E(() => { const m = window.__rv.man, T = 16; m.x += 1 * T; m.y -= 1 * T; m.path = []; m.tu = -1; });
  await page.keyboard.press('-'); await W(1200); for (let k = 0; k < 2; k++) { await page.keyboard.press('='); await W(500); }
  const wf = await E(() => { const rv = window.__rv, m = rv.man, b = rv.enc.beasts.find(b => b.k === 'wolf' && !b.dead); b.x = b.tx = m.x + 30; b.y = b.ty = m.y + 4; b.wait = 999; b.calm = 0; return rv.enc.beasts.indexOf(b); });
  for (let t = 0; t < 40 && await E(j => window.__rv.enc.beasts[j].hp > 3, wf); t++) await W(100);
  const look = () => E(() => window.__isles.centre(window.__rv.man.x - 30, window.__rv.man.y - 30));
  await look(); await W(600);
  console.log('at', await E(() => JSON.stringify({ man: [window.__rv.man.x, window.__rv.man.y], scr: window.__isles.dataScreen(window.__rv.man.x, window.__rv.man.y) })));
  await page.screenshot({ path: path.join(out, 'fight-1-wolf.png') });
  for (let t = 0; t < 30 && await E(j => !window.__rv.enc.beasts[j].dead && window.__rv.treasury.hp > 0, wf); t++) await W(300);
  await look(); await W(600); await page.screenshot({ path: path.join(out, 'fight-2-after.png') });
  console.log('fight', await E(j => JSON.stringify({ hp: window.__rv.treasury.hp, wolf: window.__rv.enc.beasts[j].hp, hides: window.__rv.treasury.hides }), wf));
  // a deer: right-click it and he runs it down
  const di = await E(() => { const rv = window.__rv, m = rv.man, b = rv.enc.beasts.find(b => b.k === 'deer' && !b.dead); b.x = b.tx = m.x + 40; b.y = b.ty = m.y - 10; b.wait = 999; return rv.enc.beasts.indexOf(b); });
  await W(400); await E(j => { const b = window.__rv.enc.beasts[j]; window.__rv.rightClick(b.x, b.y - 4); }, di);
  for (let t = 0; t < 40 && await E(j => window.__rv.enc.beasts[j].hp >= 4, di); t++) await W(100);
  await look(); await W(500); await page.screenshot({ path: path.join(out, 'fight-3-deer.png') });
  // the family panel's arms line
  await page.keyboard.press('v'); await W(800); await page.screenshot({ path: path.join(out, 'fight-4-panel.png') });
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
  await browser.close(); server.close(); process.exit(errs.length ? 1 : 0);
})();
