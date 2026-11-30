// Screenshots and input checks. Usage: node tools/shot.js <outdir>
// Exits non-zero on any console error, page error, or failed input check.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || 'shots');
fs.mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const problems = [];
const fail = m => { problems.push(m); console.log('FAIL', m); };

async function open(browser, url, vp, opts = {}) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, serviceWorkers: 'block', ...opts });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') fail('console: ' + m.text()); });
  page.on('pageerror', e => fail('pageerror: ' + e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  return { ctx, page };
}
const cam = page => page.evaluate(() => window.__isles.cam());

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  try {
    const phone = { width: 390, height: 844 };
    // (a) start view, (b) close on the village, (c) whole map
    const { ctx, page } = await open(browser, base, phone, { hasTouch: true });
    const info = await page.evaluate(() => window.__isles.world);
    console.log('world', JSON.stringify(info));
    await page.screenshot({ path: path.join(out, 'a-start.png') });
    const v = await page.evaluate(() => window.__isles.village());
    await page.evaluate(v => window.__isles.set(v.x, v.y, 4), v);
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(out, 'b-close.png') });
    await page.evaluate(() => window.__isles.set(0, 0, 0.01));
    const whole = await cam(page);
    if (whole.scale > 390 / info.size + 1e-6) fail('zoom-out clamp: ' + whole.scale);
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(out, 'c-whole.png') });

    // Drag with the mouse: the camera must move by the drag over the scale.
    await page.evaluate(v => window.__isles.set(v.x, v.y, 2), v);
    let c0 = await cam(page);
    await page.mouse.move(200, 400); await page.mouse.down();
    await page.mouse.move(150, 350, { steps: 5 }); await page.mouse.up();
    let c1 = await cam(page);
    const dx = c1.cx - c0.cx, dy = c1.cy - c0.cy;
    console.log('drag', dx.toFixed(2), dy.toFixed(2));
    if (Math.abs(dx - 25) > 0.5 || Math.abs(dy - 25) > 0.5) fail(`drag moved ${dx},${dy}, wanted 25,25`);

    // Pinch with two touch points through CDP: spread apart, scale must grow about the centre.
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p[0], y: p[1], id: i })) });
    await page.evaluate(v => window.__isles.set(v.x, v.y, 1), v);
    c0 = await cam(page);
    await touch('touchStart', [[195, 380], [195, 460]]);
    for (let k = 1; k <= 6; k++) await touch('touchMove', [[195, 380 - k * 10], [195, 460 + k * 10]]);
    await touch('touchEnd', []);
    c1 = await cam(page);
    console.log('pinch', c0.scale.toFixed(3), '->', c1.scale.toFixed(3));
    const want = c0.scale * 200 / 80;
    if (Math.abs(c1.scale - Math.min(4, want)) > 0.05) fail(`pinch scale ${c1.scale}, wanted ${Math.min(4, want)}`);

    // Wheel zoom out a bit.
    c0 = await cam(page);
    await page.mouse.move(195, 420); await page.mouse.wheel(0, 300);
    await page.waitForTimeout(100);
    c1 = await cam(page);
    console.log('wheel', c0.scale.toFixed(3), '->', c1.scale.toFixed(3));
    if (!(c1.scale < c0.scale)) fail('wheel did not zoom out');

    // Pan clamp: drag far left must stop at the map edge.
    await page.evaluate(() => window.__isles.set(-9999, -9999, 2));
    const cc = await cam(page);
    if (cc.cx < 0 || cc.cy < 0) fail('pan clamp');
    await ctx.close();

    // (d) desktop
    const d = await open(browser, base, { width: 1280, height: 800 });
    await d.page.screenshot({ path: path.join(out, 'd-desktop.png') });
    await d.ctx.close();
    // (e) seed 2
    const e = await open(browser, base + '?seed=2', phone, { hasTouch: true });
    await e.page.screenshot({ path: path.join(out, 'e-seed2.png') });
    await e.ctx.close();
  } catch (err) {
    fail('script: ' + err.message);
  }
  await browser.close();
  server.close();
  console.log(`shots in ${out}; problems ${problems.length}`);
  process.exit(problems.length ? 1 : 0);
})();
