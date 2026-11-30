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
    const { ctx, page } = await open(browser, base + '?start=farm', phone, { hasTouch: true });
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
    const d = await open(browser, base + '?start=farm', { width: 1280, height: 800 });
    await d.page.screenshot({ path: path.join(out, 'd-desktop.png') });
    await d.ctx.close();
    // (e) seed 2
    const e = await open(browser, base + '?seed=2&start=farm', phone, { hasTouch: true });
    await e.page.screenshot({ path: path.join(out, 'e-seed2.png') });
    await e.ctx.close();

    // (f-i) the settlement at 390 px; each context starts with empty storage.
    const f = await open(browser, base + '?start=farm', phone, { hasTouch: false });
    await f.page.evaluate(() => { localStorage.clear(); });
    await f.page.reload();
    await f.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    await f.page.evaluate(() => window.__isles.setSpeed(0));
    await f.page.waitForTimeout(300);
    await f.page.screenshot({ path: path.join(out, 'f-ui.png') });

    // Tap in Fields mode adds a field; a drag does not.
    const spot = await f.page.evaluate(() => {
      const I = window.__isles, v = I.village(), T = I.tile, fl = new Set(I.sim().settlements[0].fields);
      for (let r = 13; r < 30; r++) for (let a = 0; a < 32; a++) {
        const tx = Math.floor(v.x / T + r * Math.cos(a / 5.1)), ty = Math.floor(v.y / T + r * Math.sin(a / 5.1));
        if (I.canFarm(tx, ty) && !fl.has(ty * I.n + tx)) return { tx, ty, T };
      }
      return null;
    });
    if (!spot) fail('no farmable tile found');
    else {
      await f.page.evaluate(s => { window.__isles.setFieldsMode(true); window.__isles.set((s.tx + 0.5) * s.T, (s.ty + 0.5) * s.T, 2); }, spot);
      const box = await f.page.evaluate(() => { const r = document.querySelector('#view').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      const count = () => f.page.evaluate(() => { const st = window.__isles.sim().settlements[0]; return [st.plots.length, st.fields.length]; });
      const tapAt = async () => { await f.page.mouse.move(box.x, box.y); await f.page.mouse.down(); await f.page.mouse.move(box.x + 2, box.y + 1); await f.page.mouse.up(); };
      const [p0, t0] = await count();
      await tapAt();
      const [p1, t1] = await count();
      await f.page.mouse.move(box.x, box.y); await f.page.mouse.down(); await f.page.mouse.move(box.x + 40, box.y + 30, { steps: 5 }); await f.page.mouse.up();
      const [p2, t2] = await count();
      await f.page.evaluate(s => window.__isles.set((s.tx + 0.5) * s.T, (s.ty + 0.5) * s.T, 2), spot);
      await tapAt();
      const [p3, t3] = await count();
      console.log('plots tap', p0, '->', p1, `(+${t1 - t0} tiles)`, 'drag ->', p2, 'tap again ->', p3);
      if (p1 !== p0 + 1 || t1 - t0 < 6) fail('tap in Fields mode did not lay a plot of 6 or more tiles');
      if (p2 !== p1 || t2 !== t1) fail('drag in Fields mode changed the fields');
      if (p3 !== p0 || t3 !== t0) fail('second tap did not take the plot away');
      await f.page.evaluate(() => window.__isles.setFieldsMode(false));
    }

    // Ledger after ten years.
    await f.page.evaluate(() => { window.__isles.step(40); window.__isles.openLedger(true); });
    await f.page.waitForTimeout(200);
    await f.page.screenshot({ path: path.join(out, 'g-ledger.png') });
    const fitsLedger = await f.page.evaluate(() => { const s = document.querySelector('.ledger .sheet'); return s.scrollWidth <= s.clientWidth + 1; });
    if (!fitsLedger) fail('ledger wider than the screen');
    await f.page.evaluate(() => window.__isles.openLedger(false));

    // Fields in autumn, close up.
    await f.page.evaluate(() => {
      const I = window.__isles;
      while (I.sim().season !== 2) I.step(1);
      const st = I.sim().settlements[0], T = I.tile, N = I.n;
      const xs = st.fields.map(i => (i % N + 0.5) * T), ys = st.fields.map(i => (Math.floor(i / N) + 0.5) * T);
      I.set(xs[0] + T, ys[0] + T, 3);
    });
    await f.page.waitForTimeout(200);
    await f.page.screenshot({ path: path.join(out, 'h-fields-autumn.png') });
    // A field plot close up in each season.
    for (const name of ['winter', 'spring', 'summer', 'autumn']) {
      await f.page.evaluate(() => {
        const I = window.__isles; I.step(1);
        const st = I.sim().settlements[0], T = I.tile, N = I.n, t = st.plots[0].tiles;
        I.set(t.reduce((a, i) => a + i % N + 0.5, 0) / t.length * T, t.reduce((a, i) => a + Math.floor(i / N) + 0.5, 0) / t.length * T, 3);
      });
      await f.page.waitForTimeout(150);
      await f.page.screenshot({ path: path.join(out, `n-field-${name}.png`), clip: { x: 0, y: 250, width: 390, height: 340 } });
    }
    await f.ctx.close();

    // A grown village: plots added as stores run low, for a hundred years.
    const g = await open(browser, base + '?start=farm', phone);
    await g.page.evaluate(() => localStorage.clear());
    await g.page.reload();
    await g.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    const grown = await g.page.evaluate(() => {
      const I = window.__isles; I.setSpeed(0);
      const v = I.village(), T = I.tile, cand = [];
      for (let ty = 0; ty < I.n; ty++) for (let tx = 0; tx < I.n; tx++) if (I.canFarm(tx, ty)) cand.push([Math.hypot(tx + 0.5 - v.x / T, ty + 0.5 - v.y / T), tx, ty]);
      cand.sort((a, b) => a[0] - b[0]);
      const h0 = I.shownHouses();
      let k = 0;
      for (let q = 0; q < 400; q++) {
        const st = I.sim().settlements[0];
        const need = st.bands[0] * 0.5 + st.bands[1] * 0.8 + st.bands[2] + st.bands[3] + st.bands[4] * 0.8;
        if (st.sown >= st.fields.length && st.store.grain < need * 4) {
          for (; k < cand.length; k++) if (!st.fields.includes(cand[k][2] * I.n + cand[k][1]) && I.toggleField(cand[k][1], cand[k][2])) break;
        }
        I.step(1);
      }
      I.set(v.x, v.y, 1.2);
      const st = I.sim().settlements[0];
      return { h0, h1: I.shownHouses(), folk: st.bands.reduce((a, b) => a + b, 0), fields: st.fields.length };
    });
    console.log('grown', JSON.stringify(grown));
    if (!(grown.h1 > grown.h0)) fail('village did not grow');
    await g.page.waitForTimeout(200);
    await g.page.screenshot({ path: path.join(out, 'i-grown.png') });
    await g.ctx.close();

    // (j) the start screen on a new game with no start in the address
    const j = await open(browser, base, phone);
    const choosing = await j.page.evaluate(() => window.__isles.choosing());
    if (!choosing) fail('start screen not shown on a new game');
    const startFits = await j.page.evaluate(() => { const r = document.querySelector('.start .startcard').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; });
    if (!startFits) fail('start screen does not fit');
    await j.page.screenshot({ path: path.join(out, 'j-start-screen.png') });

    // (k) the fishing hamlet, chosen by tapping
    await j.page.click('.choice[data-start="fish"]');
    await j.page.waitForTimeout(200);
    const ks = await j.page.evaluate(() => { const I = window.__isles; I.setSpeed(0); I.step(8); const st = I.sim().settlements[0]; return { start: I.sim().start, kind: st.kind, fields: st.fields.length, choosing: I.choosing() }; });
    console.log('hamlet', JSON.stringify(ks));
    if (ks.kind !== 'hamlet' || ks.fields !== 0 || ks.choosing) fail('hamlet start wrong');
    await j.page.waitForTimeout(200);
    await j.page.screenshot({ path: path.join(out, 'k-hamlet.png') });
    // Begin anew brings the start screen back
    await j.page.evaluate(() => window.__isles.openLedger(true));
    await j.page.click('.ledger .anew');
    if (!(await j.page.evaluate(() => window.__isles.choosing()))) fail('Begin anew did not show the start screen');
    await j.ctx.close();

    // (l) the wandering band and its grounds
    const l = await open(browser, base + '?start=band', phone);
    await l.page.evaluate(() => localStorage.clear());
    await l.page.reload();
    await l.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    const ls = await l.page.evaluate(() => {
      const I = window.__isles; I.setSpeed(0); I.step(6);
      const st = I.sim().settlements[0], v = I.village();
      I.set(v.x, v.y, 0.62);
      return { kind: st.kind, sites: st.visited.length, fieldsBtn: getComputedStyle([...document.querySelectorAll('.btn')].find(b => b.textContent === 'Fields')).display };
    });
    console.log('band', JSON.stringify(ls));
    if (ls.kind !== 'band' || ls.fieldsBtn !== 'none') fail('band start wrong');
    await l.page.waitForTimeout(200);
    await l.page.screenshot({ path: path.join(out, 'l-band-camp.png') });
    await l.page.evaluate(() => { const st = window.__isles.sim().settlements[0]; window.__isles.set(st.x, st.y, 3); });
    await l.page.waitForTimeout(100);
    await l.page.screenshot({ path: path.join(out, 'l2-band-camp-close.png') });

    // (m) settle, add fields, let years pass
    const ms = await l.page.evaluate(() => {
      const I = window.__isles;
      // linger until the Settle button shows, or force it after ten years
      for (let k = 0; k < 40 && !document.querySelector('.btn.settle').offsetParent; k++) I.step(1);
      const shown = !!document.querySelector('.btn.settle').offsetParent;
      if (shown) document.querySelector('.btn.settle').click(); else I.settle(true);
      const st = I.sim().settlements[0], T = I.tile, cand = [];
      for (let ty = 0; ty < I.n; ty++) for (let tx = 0; tx < I.n; tx++) if (I.canFarm(tx, ty)) cand.push([Math.hypot(tx + 0.5 - st.x / T, ty + 0.5 - st.y / T), tx, ty]);
      cand.sort((a, b) => a[0] - b[0]);
      let k = 0;
      for (let q = 0; q < 120; q++) {
        const s = I.sim().settlements[0];
        if (s.store.grain < 200 && q % 2 === 0) { while (k < cand.length && s.fields.includes(cand[k][2] * I.n + cand[k][1])) k++; if (k < cand.length) I.toggleField(cand[k][1], cand[k][2]); }
        I.step(1);
      }
      I.set(st.x, st.y, 2.2);
      const s = I.sim().settlements[0];
      return { shown, kind: s.kind, start: I.sim().start, folk: s.bands.reduce((a, b) => a + b, 0), fields: s.fields.length, houses: I.shownHouses() };
    });
    console.log('settled', JSON.stringify(ms));
    if (ms.kind !== 'village' || ms.start !== 'band' || !ms.fields) fail('settling went wrong');
    await l.page.waitForTimeout(5000); // let the banner pass
    await l.page.screenshot({ path: path.join(out, 'm-band-settled.png') });
    await l.ctx.close();
  } catch (err) {
    fail('script: ' + err.message);
  }
  await browser.close();
  server.close();
  console.log(`shots in ${out}; problems ${problems.length}`);
  process.exit(problems.length ? 1 : 0);
})();
