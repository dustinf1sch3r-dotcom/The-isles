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
  page.on('crash', () => fail('the page crashed (renderer gone): ' + url));
  page.on('pageerror', e => fail('pageerror: ' + e.message));
  // the checks below were written for the flat view; iso is the default, so they ask for flat unless they name a view
  if (!/view=/.test(url)) url += (url.includes('?') ? '&' : '?') + 'view=flat';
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
    const desk = { width: 1440, height: 900 };
    // (a) start view, (b) close on the village, (c) whole map
    const { ctx, page } = await open(browser, base + '?map=old&start=farm', desk);
    const info = await page.evaluate(() => window.__isles.world);
    console.log('world', JSON.stringify(info));
    await page.screenshot({ path: path.join(out, 'a-start.png') });
    const v = await page.evaluate(() => window.__isles.village());
    await page.evaluate(v => window.__isles.set(v.x, v.y, 4), v);
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(out, 'b-close.png') });
    await page.evaluate(() => window.__isles.set(0, 0, 0.01));
    const whole = await cam(page);
    const vr = await page.evaluate(() => { const r = document.querySelector('#view').getBoundingClientRect(); const p = document.querySelector('.panel').getBoundingClientRect(); return { w: r.width, h: r.height, right: r.right, pleft: p.left }; });
    if (whole.scale > Math.min(vr.w, vr.h) / info.size + 1e-6) fail('zoom-out clamp: ' + whole.scale);
    if (vr.right > vr.pleft) fail('the panel covers the map');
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
    await page.evaluate(v => window.__isles.set(v.x, v.y, 1), v);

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

    // (d) a smaller laptop
    const d = await open(browser, base + '?map=old&start=farm', { width: 1280, height: 720 });
    await d.page.screenshot({ path: path.join(out, 'd-desktop.png') });
    await d.ctx.close();
    // (e) seed 2
    const e = await open(browser, base + '?map=old&seed=2&start=farm', desk);
    await e.page.screenshot({ path: path.join(out, 'e-seed2.png') });
    await e.ctx.close();

    // (f-i) the settlement at 390 px; each context starts with empty storage.
    const f = await open(browser, base + '?map=old&start=farm', desk);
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
    if (!fitsLedger) fail('ledger wider than the panel');
    await f.page.evaluate(() => window.__isles.openLedger(false));
    await f.page.screenshot({ path: path.join(out, 'g2-works-tab.png') });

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
      await f.page.screenshot({ path: path.join(out, `n-field-${name}.png`), clip: { x: 400, y: 280, width: 340, height: 340 } });
    }
    await f.ctx.close();

    // (o-t) Works: the row of choices, deposits close up, works after twenty years, felled woods, the ledger's goods.
    const w = await open(browser, base + '?map=old&start=farm', desk);
    await w.page.evaluate(() => localStorage.clear());
    await w.page.reload();
    await w.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    await w.page.evaluate(() => { const I = window.__isles; I.setSpeed(0); });
    await w.page.click('.panel .tab[data-tab="works"]');
    await w.page.click('.worksrow .btn[data-work="wood"]');
    await w.page.waitForTimeout(150);
    const rowFit = await w.page.evaluate(() => {
      const row = document.querySelector('.worksrow'), bar = document.querySelector('.panel').getBoundingClientRect();
      const bs = [...row.querySelectorAll('.btn')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect());
      return { n: bs.length, fits: bs.every(r => r.left >= bar.left && r.right <= bar.right && r.top >= bar.top && r.bottom <= bar.bottom), hint: document.querySelector('.workspane .hint').textContent, on: document.querySelector('.worksrow .btn.on')?.dataset.work };
    });
    console.log('works row', JSON.stringify(rowFit));
    if (rowFit.n !== 15 || !rowFit.fits) fail('work buttons not all inside the panel');
    if (rowFit.on !== 'wood' || !/woodcutters/.test(rowFit.hint)) fail('works choice not shown');
    await w.page.screenshot({ path: path.join(out, 'o-works-row.png') });
    await w.page.click('.worksrow .btn[data-work="tannery"]');
    await w.page.waitForTimeout(120);
    const tanHint = await w.page.evaluate(() => document.querySelector('.workspane .hint').textContent);
    console.log('tannery hint', tanHint);
    if (!/near water/.test(tanHint) || !/15 wood/.test(tanHint)) fail('tannery hint wrong');
    await w.page.screenshot({ path: path.join(out, 'o2-works-row-tannery.png') });
    await w.page.click('.worksrow .btn[data-work="wood"]');
    // tap a camp spot in works mode: it is set; tap again: it is gone
    const campSpot = await w.page.evaluate(() => {
      const I = window.__isles, v = I.village(), T = I.tile, c = [];
      for (let ty = 0; ty < I.n; ty++) for (let tx = 0; tx < I.n; tx++) if (I.canWork('wood', tx, ty)) c.push([Math.hypot(tx - v.x / T, ty - v.y / T), tx, ty]);
      c.sort((a, b) => a[0] - b[0]);
      return c.length ? { tx: c[0][1], ty: c[0][2], T } : null;
    });
    if (!campSpot) fail('no spot for a woodcutters\' camp');
    else {
      const box = await w.page.evaluate(() => { const r = document.querySelector('#view').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 3 }; });
      const centre = s => w.page.evaluate(([s, b]) => { const I = window.__isles, r = document.querySelector('#view').getBoundingClientRect(); I.set((s.tx + 0.5) * s.T, (s.ty + 0.5) * s.T - (b.y - r.top - r.height / 2) / 2, 2); }, [s, box]);
      const camps = () => w.page.evaluate(() => window.__isles.sim().settlements[0].works.filter(x => x.type === 'wood').length);
      await centre(campSpot);
      const c0 = await camps();
      await w.page.mouse.click(box.x, box.y);
      const c1 = await camps();
      await w.page.mouse.click(box.x, box.y);
      const c2 = await camps();
      console.log('camps tap', c0, '->', c1, '->', c2);
      if (c1 !== c0 + 1 || c2 !== c0) fail('tapping in Woodcutters mode did not set and close a camp');
    }
    await w.page.click('.worksrow .btn[data-work="wood"]');
    if (await w.page.evaluate(() => !!document.querySelector('.worksrow .btn.on'))) fail('a second click on the chosen work did not stop placing');
    // deposits close up, and what a tap on them says
    const deps = await w.page.evaluate(() => {
      const I = window.__isles, v = I.village(), d = I.deposits();
      const near = k => d.filter(q => q.kind === k).sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y))[0] || null;
      const st = near('stone'), cl = near('clay'), cu = near('copper');
      const say = q => q && I.tellAbout(q.tiles[0] % I.n, Math.floor(q.tiles[0] / I.n));
      const says = [say(st), say(cl), say(cu)];
      document.querySelector('.banner').style.display = 'none';
      return { stone: st, clay: cl, copper: cu, says };
    });
    console.log('deposits say', JSON.stringify(deps.says));
    if (!deps.stone || deps.says[0] !== 'Good stone here.') fail('no stone near the village, or wrong words');
    for (const [k, name] of [['stone', 'p-stone-close'], ['clay', 'q-clay-close'], ['copper', 'q2-copper-close']]) {
      if (!deps[k]) continue;
      await w.page.evaluate(q => window.__isles.set(q.x, q.y, 4), deps[k]);
      await w.page.waitForTimeout(120);
      await w.page.screenshot({ path: path.join(out, name + '.png') });
    }
    // a quarry, a clay pit, a mine and big works; then twenty years
    const set = await w.page.evaluate(() => {
      const I = window.__isles, T = I.tile, d = I.deposits(), st = I.sim().settlements[0], got = {};
      for (const [type, kind] of [['quarry', 'stone'], ['claypit', 'clay'], ['mine', 'copper']]) {
        const c = d.filter(q => q.kind === kind).map(q => q.tiles.find(t => I.canWork(type, t % I.n, Math.floor(t / I.n)))).filter(t => t != null)
          .sort((a, b) => Math.hypot(a % I.n - st.x / T, Math.floor(a / I.n) - st.y / T) - Math.hypot(b % I.n - st.x / T, Math.floor(b / I.n) - st.y / T));
        if (c.length && I.toggleWork(type, c[0] % I.n, Math.floor(c[0] / I.n))) got[type] = c[0];
      }
      st.store.stone += 90; st.store.wood += 160;
      st.store.clay += 10;
      for (const type of ['granary', 'longhouse', 'tannery', 'weaver', 'smithy']) {
        let done = false;
        for (let r = 6; r < 25 && !done; r++) for (let a = 0; a < 40 && !done; a++) {
          const tx = Math.round(st.x / T + r * Math.cos(a / 6.3)), ty = Math.round(st.y / T + r * Math.sin(a / 6.3));
          if (I.canWork(type, tx, ty) && I.toggleWork(type, tx, ty)) { got[type] = ty * I.n + tx; done = true; }
        }
      }
      // the pits and the mine stand idle two years while the buildings are raised, as hands are short
      const pits = I.sim().settlements[0].works.filter(w => w.type !== 'wood');
      for (const w of pits) w.crew = 0;
      I.step(8);
      for (const w of pits) w.crew = 6;
      I.step(72);
      got.camp = I.sim().settlements[0].works.find(w => w.type === 'wood').tile;
      return got;
    });
    console.log('works set', JSON.stringify(set));
    if (set.quarry == null || set.claypit == null) fail('could not set a quarry and a clay pit');
    if (set.smithy == null || set.weaver == null) fail('could not set a smithy and a weaving shed');
    // a tap on a raised workshop says what it is
    if (set.smithy != null) {
      const said = await w.page.evaluate(t => { const I = window.__isles, r = I.tellAbout(t % I.n, Math.floor(t / I.n)); document.querySelector('.banner').style.display = 'none'; return r; }, set.smithy);
      console.log('smithy says', said);
      if (!/smithy/.test(said || '')) fail('tap on the smithy said nothing');
    }
    const at = t => ({ x: (t % 96 + 0.5) * 16, y: (Math.floor(t / 96) + 0.5) * 16 - (set.tannery === t || set.weaver === t || set.smithy === t ? 8 : 0) });
    const shops = await w.page.evaluate(() => {
      const st = window.__isles.sim().settlements[0];
      return st.buildings.map(b => ({ type: b.type, built: b.built, paid: b.paid, hands: Math.round(b.hands || 0) }));
    });
    console.log('workshops', JSON.stringify(shops));
    if (shops.filter(b => b.built && ['tannery', 'weaver', 'smithy'].includes(b.type)).length < 3) fail('workshops not all raised after twenty years');
    for (const [k, name] of [['tannery', 'r7-tannery-20y'], ['weaver', 'r8-weaving-shed-20y'], ['smithy', 'r9-smithy-20y'], ['quarry', 'r-quarry-20y'], ['claypit', 'r2-claypit-20y'], ['camp', 'r3-camp-20y'], ['mine', 'r4-mine-20y'], ['granary', 'r5-granary-20y'], ['longhouse', 'r6-longhouse-20y']]) {
      if (set[k] == null) continue;
      await w.page.evaluate(p => window.__isles.set(p.x, p.y, 4), at(set[k]));
      await w.page.waitForTimeout(120);
      await w.page.screenshot({ path: path.join(out, name + '.png') });
    }
    // sixty more years: the woods by the camp felled and growing back
    const fel = await w.page.evaluate(() => {
      const I = window.__isles; I.step(240);
      const st = I.sim().settlements[0], ages = Object.values(st.felled).map(y => I.sim().year - y);
      return { felled: ages.length, young: ages.filter(a => a >= 15).length, year: I.sim().year };
    });
    console.log('felled', JSON.stringify(fel));
    if (!fel.felled || !fel.young) fail('no felled or regrowing wood after eighty years');
    await w.page.evaluate(p => window.__isles.set(p.x, p.y, 2.5), at(set.camp));
    await w.page.waitForTimeout(120);
    await w.page.screenshot({ path: path.join(out, 's-felled-80y.png') });
    await w.page.evaluate(() => { const I = window.__isles, v = I.village(); I.set(v.x, v.y, 1.2); });
    await w.page.waitForTimeout(120);
    await w.page.screenshot({ path: path.join(out, 's2-village-80y.png') });
    await w.page.evaluate(() => { window.__isles.openLedger(true); const h = [...document.querySelectorAll('.ledger h3')].find(e => e.textContent === 'Goods'); h.scrollIntoView(); });
    await w.page.waitForTimeout(150);
    const lg = await w.page.evaluate(() => ({ goods: !!document.querySelector('.ledger').textContent.match(/Copper ore/), works: !!document.querySelector('.ledger').textContent.match(/Woodcutters' camp/), cold: !!document.querySelector('.ledger').textContent.match(/Died of cold/), fits: document.querySelector('.ledger .sheet').scrollWidth <= document.querySelector('.ledger .sheet').clientWidth + 1 }));
    if (!lg.goods || !lg.works || !lg.cold || !lg.fits) fail('ledger goods or works missing: ' + JSON.stringify(lg));
    await w.page.screenshot({ path: path.join(out, 't-ledger-goods.png') });
    const lg2 = await w.page.evaluate(() => { const t = document.querySelector('.ledger').textContent; return { clothing: /Clothing/.test(t), cu: /Copper tools/.test(t), clad: /Clad(Well clad|Decently clad|Thin|Ragged)/.test(t), tools: /Tools(Copper tools|Good tools|Worn tools|Few tools)/.test(t), smithy: /Smithy/.test(t) }; });
    console.log('ledger new', JSON.stringify(lg2));
    if (Object.values(lg2).some(v => !v)) fail('ledger lacks the new goods or the clad and tools lines: ' + JSON.stringify(lg2));
    await w.page.evaluate(() => document.querySelector('.panel .pbody').scrollTo(0, 0));
    await w.page.waitForTimeout(100);
    await w.page.screenshot({ path: path.join(out, 't2-ledger-folk.png') });
    await w.page.evaluate(() => { const h = [...document.querySelectorAll('.ledger h3')].find(e => e.textContent === 'Works'); h.scrollIntoView(); });
    await w.page.waitForTimeout(100);
    await w.page.screenshot({ path: path.join(out, 't3-ledger-works.png') });
    await w.ctx.close();

    // A grown village: plots added as stores run low, for a hundred years.
    const g = await open(browser, base + '?map=old&start=farm', desk);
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
    const j = await open(browser, base, desk);
    const choosing = await j.page.evaluate(() => window.__isles.choosing());
    if (!choosing) fail('start screen not shown on a new game');
    const startFits = await j.page.evaluate(() => { const r = document.querySelector('.rstart .rside').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; });
    if (!startFits) fail('start screen does not fit');
    await j.page.screenshot({ path: path.join(out, 'j-start-screen.png') });

    // (k) the farm start picked on the region map, then begun there (the site already loaded, so no reload)
    await j.page.click('.rstart .mark >> nth=0');
    await j.page.waitForTimeout(200);
    await j.page.screenshot({ path: path.join(out, 'j2-site-picked.png') });
    await j.page.click('.rstart .choice[data-start="farm"]');
    await j.page.waitForTimeout(200);
    const ks = await j.page.evaluate(() => { const I = window.__isles; I.setSpeed(0); I.step(8); const st = I.sim().settlements[0]; return { start: I.sim().start, kind: st.kind, fields: st.fields.length, choosing: I.choosing(), shown: I.startMap().shown() }; });
    console.log('chosen', JSON.stringify(ks));
    if (ks.kind !== 'village' || !ks.fields || ks.choosing || ks.shown) fail('start chosen on the region map wrong');
    await j.page.waitForTimeout(200);
    await j.page.screenshot({ path: path.join(out, 'k-hamlet.png') });
    // Begin anew brings the start screen back
    await j.page.evaluate(() => window.__isles.menu(true));
    await j.page.click('.menu .mitem[data-item="new"]');
    await j.page.click('.menu .btn.yes');
    if (!(await j.page.evaluate(() => window.__isles.choosing() && window.__isles.startMap().shown()))) fail('Begin anew did not show the start screen');
    await j.ctx.close();

    // (j3) each start's home map read off the region map: loads clean, drawn
    for (const k of ['farm', 'fish', 'band']) for (const sd of [1, 2]) {
      const r = await open(browser, base + `?seed=${sd}&start=${k}`, desk);
      await r.page.waitForTimeout(1500);
      const info = await r.page.evaluate(() => { const I = window.__isles, st = I.sim().settlements[0]; I.setSpeed(0); I.step(8); return { kind: st.kind, folk: st.bands.reduce((a, b) => a + b, 0), site: I.sim().site }; });
      if (info.site == null || !(info.folk > 0)) fail(`region ${k} seed ${sd} did not start: ${JSON.stringify(info)}`);
      await r.page.screenshot({ path: path.join(out, `j3-region-${k}-${sd}.png`) });
      await r.ctx.close();
    }

    // (l) the wandering band and its grounds
    const l = await open(browser, base + '?map=old&start=band', desk);
    await l.page.evaluate(() => localStorage.clear());
    await l.page.reload();
    await l.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    const ls = await l.page.evaluate(() => {
      const I = window.__isles; I.setSpeed(0); I.step(6);
      const st = I.sim().settlements[0], v = I.village();
      I.set(v.x, v.y, 0.62);
      return { kind: st.kind, sites: st.visited.length, fieldsBtn: getComputedStyle(document.querySelector('.worksrow')).display };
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
    // (u) tracks: a camp set far out gets a way trodden to the roads; thirty years of works later, tracks branch;
    // a fishing hamlet after forty years, its huts along its path and tracks.
    const u = await open(browser, base + '?map=old&start=farm', desk);
    await u.page.evaluate(() => localStorage.clear());
    await u.page.reload();
    await u.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    const far = await u.page.evaluate(() => {
      const I = window.__isles, v = I.village(), T = I.tile, c = [];
      I.setSpeed(0);
      for (let ty = 0; ty < I.n; ty++) for (let tx = 0; tx < I.n; tx++) if (I.canWork('wood', tx, ty)) c.push([Math.hypot(tx - v.x / T, ty - v.y / T), tx, ty]);
      c.sort((a, b) => b[0] - a[0]);
      if (!c.length || !I.toggleWork('wood', c[0][1], c[0][2])) return null;
      const tile = c[0][2] * I.n + c[0][1], t = I.sim().settlements[0].tracks.find(q => q.from === tile);
      if (!t) return { tile, track: false };
      const xs = t.pts.map(p => p[0]), ys = t.pts.map(p => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const sc = Math.max(1, Math.min(3, Math.min(390 / (Math.max(...xs) - Math.min(...xs) + 80), 700 / (Math.max(...ys) - Math.min(...ys) + 80))));
      I.set(cx, cy, sc);
      return { tile, track: true, pts: t.pts.length, sc };
    });
    console.log('far camp', JSON.stringify(far));
    if (!far || !far.track) fail('no track laid to a camp set far out');
    await u.page.waitForTimeout(200);
    await u.page.screenshot({ path: path.join(out, 'u-track-camp.png') });
    // a refused tap says why in the banner
    const refused = await u.page.evaluate(() => {
      const I = window.__isles, v = I.village(), T = I.tile, tx = Math.floor(v.x / T) + 3, ty = Math.floor(v.y / T) + 3;
      I.setWorksMode('quarry');
      I.set((tx + 0.5) * T, (ty + 0.5) * T, 2);
      const r = document.querySelector('#view').getBoundingClientRect();
      return { why: I.whyNotWork('quarry', tx, ty), x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await u.page.mouse.click(refused.x, refused.y);
    Object.assign(refused, await u.page.evaluate(() => {
      const b = document.querySelector('.banner'), shown = getComputedStyle(b).display !== 'none', text = b.textContent;
      b.style.display = 'none'; window.__isles.setWorksMode(null);
      return { shown, text };
    }));
    console.log('refused tap', JSON.stringify(refused));
    if (!refused.shown || !refused.why || !refused.text.includes(refused.why)) fail('a refused tap showed no reason');
    const u2 = await u.page.evaluate(() => {
      const I = window.__isles, T = I.tile, d = I.deposits(), st = I.sim().settlements[0];
      for (const [type, kind] of [['quarry', 'stone'], ['claypit', 'clay']]) {
        const c = d.filter(q => q.kind === kind).map(q => q.tiles.find(t => I.canWork(type, t % I.n, Math.floor(t / I.n)))).filter(t => t != null)
          .sort((a, b) => Math.hypot(a % I.n - st.x / T, Math.floor(a / I.n) - st.y / T) - Math.hypot(b % I.n - st.x / T, Math.floor(b / I.n) - st.y / T));
        if (c.length) I.toggleWork(type, c[0] % I.n, Math.floor(c[0] / I.n));
      }
      st.store.stone += 90; st.store.wood += 160;
      for (const type of ['granary', 'tannery', 'weaver', 'smithy']) {
        let done = false;
        for (let r = 8; r < 22 && !done; r++) for (let a = 0; a < 40 && !done; a++) {
          const tx = Math.round(st.x / T + r * Math.cos(a / 6.3)), ty = Math.round(st.y / T + r * Math.sin(a / 6.3));
          if (I.canWork(type, tx, ty) && I.toggleWork(type, tx, ty)) done = true;
        }
      }
      I.step(120);
      const s = I.sim().settlements[0], v = I.village();
      I.set(v.x, v.y, 1.1);
      const N = I.n, onTrack = new Set();
      for (const t of s.tracks) for (const [x, y] of t.pts) onTrack.add(Math.floor(y / T) * N + Math.floor(x / T));
      return { tracks: s.tracks.length, works: s.works.length + s.buildings.length, joined: s.tracks.filter(t => t.to != null).length, fieldsOnTrack: s.fields.filter(f => onTrack.has(f)).length };
    });
    console.log('tracks 30y', JSON.stringify(u2));
    if (u2.tracks < u2.works) fail('a work or building has no track');
    if (u2.fieldsOnTrack) fail('fields laid over a track');
    await u.page.waitForTimeout(200);
    await u.page.screenshot({ path: path.join(out, 'u2-tracks-30y.png') });
    await u.ctx.close();
    // (v) iron: bog iron and iron rock close up, the later choices in the Works row, the bloomery, a bog pit and an iron mine at work
    const fe = await open(browser, base + '?map=old&start=farm', desk);
    await fe.page.evaluate(() => localStorage.clear());
    await fe.page.reload();
    await fe.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    const ironDeps = await fe.page.evaluate(() => {
      const I = window.__isles, v = I.village(), d = I.deposits(), st = I.sim().settlements[0], T = I.tile;
      I.setSpeed(0);
      const near = k => d.filter(q => q.kind === k).sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y))[0] || null;
      const bog = near('bogiron'), rock = near('ironrock');
      const say = q => q && I.tellAbout(q.tiles[0] % I.n, Math.floor(q.tiles[0] / I.n));
      const says = [say(bog), say(rock)];
      document.querySelector('.banner').style.display = 'none';
      const t = q => q ? [q.tiles[0] % I.n, Math.floor(q.tiles[0] / I.n)] : [0, 0];
      const why = { mine: I.whyNotWork('ironmine', ...t(rock)), pit: I.whyNotWork('bogpit', ...t(bog)) };
      // a smithy, raised at once
      st.store.stone += 60; st.store.wood += 200; st.store.clay += 40;
      let smithy = null;
      for (let r = 6; r < 25 && smithy == null; r++) for (let a = 0; a < 40 && smithy == null; a++) {
        const tx = Math.round(st.x / T + r * Math.cos(a / 6.3)), ty = Math.round(st.y / T + r * Math.sin(a / 6.3));
        if (I.canWork('smithy', tx, ty) && I.toggleWork('smithy', tx, ty)) smithy = ty * I.n + tx;
      }
      const b = st.buildings.find(q => q.type === 'smithy');
      if (b) Object.assign(b, { paid: true, built: true, progress: 1 });
      why.bloom = smithy == null ? null : I.whyNotWork('bloomery', smithy % I.n, Math.floor(smithy / I.n));
      I.step(1);
      return { bog, rock, says, why, smithy };
    });
    console.log('iron says', JSON.stringify(ironDeps.says), 'refused', JSON.stringify(ironDeps.why));
    if (!ironDeps.bog || !ironDeps.rock) fail('no bog iron or iron rock on seed 1');
    if (ironDeps.says[0] !== 'Bog iron in the wet ground.' || !/^Red-streaked stone\. Iron, the smith says\./.test(ironDeps.says[1] || '')) fail('iron deposits say the wrong words');
    if (ironDeps.why.mine !== 'The smith cannot yet work the hard ore.' || ironDeps.why.bloom !== 'The smith must first master copper.') fail('iron refusals wrong: ' + JSON.stringify(ironDeps.why));
    for (const [k, name] of [['bog', 'v-bogiron-close'], ['rock', 'v2-ironrock-close']]) {
      if (!ironDeps[k]) continue;
      await fe.page.evaluate(q => window.__isles.set(q.x, q.y, 4), ironDeps[k]);
      await fe.page.waitForTimeout(120);
      await fe.page.screenshot({ path: path.join(out, name + '.png') });
    }
    // the hidden choices show once unlocked; the row still fits
    await fe.page.evaluate(() => { window.__isles.unlockIron(); window.__isles.setWorksMode('bloomery'); });
    await fe.page.waitForTimeout(150);
    const ironRow = await fe.page.evaluate(() => {
      const row = document.querySelector('.worksrow'), bar = document.querySelector('.panel').getBoundingClientRect();
      const bs = [...row.querySelectorAll('.btn')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect());
      return { n: bs.length, fits: bs.every(r => r.left >= bar.left && r.right <= bar.right && r.top >= bar.top && r.bottom <= bar.bottom), names: [...row.querySelectorAll('.btn')].filter(b => b.offsetParent).map(b => (b.querySelector('.nm') || b).textContent).slice(-3), hint: document.querySelector('.workspane .hint').textContent };
    });
    console.log('iron works row', JSON.stringify(ironRow));
    if (ironRow.n !== 18 || !ironRow.fits || ironRow.names.join() !== 'Bloomery,Bog pit,Iron mine') fail('iron choices missing or not inside the panel');
    await fe.page.screenshot({ path: path.join(out, 'v3-works-row-iron.png') });
    // the bloomery, ordered by tapping the smithy, then a bog pit and an iron mine; ten years
    const ironSet = await fe.page.evaluate(s => {
      const I = window.__isles, T = I.tile, st = I.sim().settlements[0], got = {};
      got.bloom = I.toggleWork('bloomery', s % I.n, Math.floor(s / I.n));
      I.unlockIron(true);
      for (const [type, kind] of [['bogpit', 'bogiron'], ['ironmine', 'ironrock']]) {
        const c = I.deposits().filter(q => q.kind === kind).map(q => q.tiles.find(t => I.canWork(type, t % I.n, Math.floor(t / I.n)))).filter(t => t != null)
          .sort((a, b) => Math.hypot(a % I.n - st.x / T, Math.floor(a / I.n) - st.y / T) - Math.hypot(b % I.n - st.x / T, Math.floor(b / I.n) - st.y / T));
        if (c.length && I.toggleWork(type, c[0] % I.n, Math.floor(c[0] / I.n))) got[type] = c[0];
      }
      I.setWorksMode(null);
      for (let k = 0; k < 40; k++) { const z = I.sim().settlements[0]; z.store.wood = Math.max(z.store.wood, 400); I.step(1); }
      const z = I.sim().settlements[0];
      got.store = { ironore: Math.round(z.store.ironore), ironbar: Math.round(z.store.ironbar), irontools: Math.round(z.store.irontools), made: z.made };
      got.tracks = ['bogpit', 'ironmine'].every(k => got[k] == null || z.tracks.some(t => t.from === got[k]));
      return got;
    }, ironDeps.smithy);
    console.log('iron set', JSON.stringify(ironSet));
    if (!ironSet.bloom || ironSet.bogpit == null || ironSet.ironmine == null) fail('could not set a bloomery, a bog pit and an iron mine');
    if (!ironSet.tracks) fail('no track to the bog pit or the iron mine');
    if (!(ironSet.store.made.fe > 20)) fail('no iron tools made in ten years with a bloomery');
    const atT = t => ({ x: (t % 96 + 0.5) * 16, y: (Math.floor(t / 96) + 0.5) * 16 });
    for (const [t, name, dx] of [[ironDeps.smithy, 'v4-bloomery', -6], [ironSet.bogpit, 'v5-bogpit-10y', 0], [ironSet.ironmine, 'v6-ironmine-10y', 0]]) {
      if (t == null) continue;
      await fe.page.evaluate(([p, dx]) => window.__isles.set(p.x + dx, p.y - 6, 4), [atT(t), dx]);
      await fe.page.waitForTimeout(120);
      await fe.page.screenshot({ path: path.join(out, name + '.png') });
    }
    await fe.page.evaluate(() => { window.__isles.openLedger(true); const h = [...document.querySelectorAll('.ledger h3')].find(e => e.textContent === 'Goods'); h.scrollIntoView(); });
    await fe.page.waitForTimeout(150);
    const lg3 = await fe.page.evaluate(() => { const t = document.querySelector('.ledger').textContent; return { ore: /Iron ore/.test(t), tools: /Iron tools/.test(t), bloom: /Bloomery/.test(t), pit: /Bog pit/.test(t), mine: /Iron mine/.test(t), fits: document.querySelector('.ledger .sheet').scrollWidth <= document.querySelector('.ledger .sheet').clientWidth + 1 }; });
    console.log('ledger iron', JSON.stringify(lg3));
    if (Object.values(lg3).some(v => !v)) fail('ledger lacks the iron goods or works: ' + JSON.stringify(lg3));
    await fe.page.screenshot({ path: path.join(out, 'v7-ledger-iron.png') });
    await fe.page.evaluate(() => { const h = [...document.querySelectorAll('.ledger h3')].find(e => e.textContent === 'Works'); h.scrollIntoView(); });
    await fe.page.waitForTimeout(100);
    await fe.page.screenshot({ path: path.join(out, 'v8-ledger-iron-works.png') });
    await fe.ctx.close();

    const h = await open(browser, base + '?map=old&start=fish', desk);
    await h.page.evaluate(() => localStorage.clear());
    await h.page.reload();
    await h.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    await h.page.screenshot({ path: path.join(out, 'u3-hamlet-start.png') });
    const hs = await h.page.evaluate(() => {
      const I = window.__isles, T = I.tile, d = I.deposits(), st = I.sim().settlements[0];
      I.setSpeed(0);
      for (const [type, kind] of [['quarry', 'stone'], ['claypit', 'clay']]) {
        const c = d.filter(q => q.kind === kind).map(q => q.tiles.find(t => I.canWork(type, t % I.n, Math.floor(t / I.n)))).filter(t => t != null)
          .sort((a, b) => Math.hypot(a % I.n - st.x / T, Math.floor(a / I.n) - st.y / T) - Math.hypot(b % I.n - st.x / T, Math.floor(b / I.n) - st.y / T));
        if (c.length) I.toggleWork(type, c[0] % I.n, Math.floor(c[0] / I.n));
      }
      const cand = [];
      for (let ty = 0; ty < I.n; ty++) for (let tx = 0; tx < I.n; tx++) if (I.canFarm(tx, ty)) cand.push([Math.hypot(tx + 0.5 - st.x / T, ty + 0.5 - st.y / T), tx, ty]);
      cand.sort((a, b) => a[0] - b[0]);
      let k = 0;
      for (let q = 0; q < 160; q++) {
        const s = I.sim().settlements[0];
        if (s.store.grain < 150 && q % 4 === 0) { while (k < cand.length && (s.fields.includes(cand[k][2] * I.n + cand[k][1]) || !I.canFarm(cand[k][1], cand[k][2]))) k++; if (k < cand.length) I.toggleField(cand[k][1], cand[k][2]); }
        I.step(1);
      }
      const s = I.sim().settlements[0];
      I.set(s.x - 40, s.y + 10, 1.6);
      return { folk: s.bands.reduce((a, b) => a + b, 0), houses: s.houses, shown: I.shownHouses(), tracks: s.tracks.length };
    });
    console.log('hamlet 40y', JSON.stringify(hs));
    if (!hs.tracks) fail('hamlet has no tracks');
    await h.page.waitForTimeout(200);
    await h.page.screenshot({ path: path.join(out, 'u4-hamlet-40y.png') });
    await h.ctx.close();

    // (w) the village picks the spot: a rough tap sets a workshop near it, fronting a way, turned to it;
    // and a growing farm village raises cottages along its ways and branches new lanes
    const gv = await open(browser, base + '?map=old&start=farm', desk);
    await gv.page.evaluate(() => localStorage.clear());
    await gv.page.reload();
    await gv.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    const sitedV = await gv.page.evaluate(() => {
      const I = window.__isles, v = I.village(), T = I.tile; let tx = Math.round(v.x / T) + 9, ty = Math.round(v.y / T) + 6;
      I.setSpeed(0);
      // grid placement: a tap sets it on the tapped tile or refuses it, never nudged; try taps round the spot
      let ok = false;
      for (let r = 0; r < 6 && !ok; r++) for (let dy = -r; dy <= r && !ok; dy++) for (let dx = -r; dx <= r && !ok; dx++) if ((ok = I.tapWork('weaver', tx + dx, ty + dy))) { tx += dx; ty += dy; }
      const b = I.sim().settlements[0].buildings.find(q => q.type === 'weaver');
      if (b) I.set((b.tile % I.n + 0.5) * T, Math.floor(b.tile / I.n) * T, 3);
      return { ok, at: b ? [b.tile % I.n, Math.floor(b.tile / I.n)] : null, tap: [tx, ty], rot: b ? b.rot : null };
    });
    console.log('weaver sited', JSON.stringify(sitedV));
    if (!sitedV.ok || !sitedV.at || sitedV.at[0] !== sitedV.tap[0] || sitedV.at[1] !== sitedV.tap[1]) fail('a tap did not set a weaving shed on the tapped tile');
    await gv.page.waitForTimeout(200);
    await gv.page.screenshot({ path: path.join(out, 'w-weaver-sited.png') });
    const grownV = await gv.page.evaluate(() => {
      const I = window.__isles, st = I.sim().settlements[0];
      st.houses = 60; I.step(8);
      const v = I.village(); I.set(v.x, v.y, 0.95);
      return { homes: (st.homes || []).length, lanes: (st.tracks || []).filter(t => t.lane).length };
    });
    console.log('village grown', JSON.stringify(grownV));
    if (grownV.homes < 100 || grownV.lanes < 1) fail('a grown village raised too few cottages or no lanes');
    await gv.page.waitForTimeout(300);
    await gv.page.screenshot({ path: path.join(out, 'w2-village-grown.png') });
    await gv.ctx.close();
    // (x) a field that would pull cottages down asks first; "Leave them" keeps every cottage
    for (const answer of ['no', 'yes']) {
      const xv = await open(browser, base + '?map=old&start=farm', desk);
      await xv.page.evaluate(() => localStorage.clear());
      await xv.page.reload();
      await xv.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
      const asked = await xv.page.evaluate(() => {
        const I = window.__isles, st = I.sim().settlements[0];
        I.setSpeed(0); st.houses = 60; I.step(8);
        // a tile whose field would pull cottages down, nearest (65, 57) (cottages moved when they grew a quarter larger)
        let at = [65, 57];
        search: for (let r = 0; r <= 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const p = I.previewAt('field', 65 + dx, 57 + dy);
          if (p.ok && p.gone > 0) { at = [65 + dx, 57 + dy]; break search; }
        }
        I.set(at[0] * 16, at[1] * 16, 3);
        const before = I.cottages(), fields = st.fields.length;
        I.tapAsk('field', at[0], at[1]);
        return { before, fields, asking: I.asking(), marks: I.marks(), fieldsNow: st.fields.length };
      });
      if (!asked.asking || !asked.marks) fail('a field over cottages did not ask first');
      const over = await xv.page.evaluate(() => window.__isles.roadsOverCottages());
      console.log('roads over cottages (unbent, bent, slots left empty)', JSON.stringify(over));
      if (over[1]) fail('a drawn road still runs over ' + over[1] + ' cottages');
      const foot = await xv.page.evaluate(() => window.__isles.footOver());
      console.log('footpaths', JSON.stringify(foot));
      if (foot.over) fail(foot.over + ' footpaths run under another cottage');
      if (foot.unlinked) fail(foot.unlinked + ' cottages have no way to a road');
      if (asked.fieldsNow !== asked.fields) fail('a field was ploughed before the player answered');
      await xv.page.waitForTimeout(200);
      if (answer === 'no') await xv.page.screenshot({ path: path.join(out, 'x-ask-cottages.png') });
      await xv.page.click('.query .' + answer);
      await xv.page.waitForTimeout(200);
      const res = await xv.page.evaluate(b => {
        const I = window.__isles, now = new Set(I.cottages());
        return { lost: b.filter(k => !now.has(k)).length, fields: I.sim().settlements[0].fields.length, asking: I.asking(), marks: I.marks() };
      }, asked.before);
      console.log('cottages ' + answer, JSON.stringify(res));
      if (res.asking || res.marks) fail('the question or its marks stayed up');
      if (answer === 'no' && res.lost) fail('"Leave them" still pulled down ' + res.lost + ' cottages');
      if (answer === 'yes' && (!res.lost || res.fields <= asked.fields)) fail('"Pull down" did not plough the field');
      if (answer === 'no') await xv.page.screenshot({ path: path.join(out, 'x2-cottages-kept.png') });
      await xv.ctx.close();
    }
    // (v) the folk at work, close up on a phone
    const fv = await open(browser, base + '?map=old&start=farm', desk, { deviceScaleFactor: 2 });
    await fv.page.evaluate(() => localStorage.clear());
    await fv.page.reload();
    await fv.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    const fset = await fv.page.evaluate(() => {
      const I = window.__isles, T = I.tile, st = I.sim().settlements[0], d = I.deposits(), got = {};
      I.setSpeed(0);
      for (const [type, kind] of [['quarry', 'stone'], ['claypit', 'clay']]) {
        const c = d.filter(q => q.kind === kind).map(q => q.tiles.find(t => I.canWork(type, t % I.n, Math.floor(t / I.n)))).filter(t => t != null)
          .sort((a, b) => Math.hypot(a % I.n - st.x / T, Math.floor(a / I.n) - st.y / T) - Math.hypot(b % I.n - st.x / T, Math.floor(b / I.n) - st.y / T));
        if (c.length && I.toggleWork(type, c[0] % I.n, Math.floor(c[0] / I.n))) got[type] = c[0];
      }
      st.store.stone += 60; st.store.wood += 120;
      for (const type of ['tannery', 'weaver']) {
        let done = false;
        for (let r = 4; r < 14 && !done; r++) for (let a = 0; a < 40 && !done; a++) {
          const tx = Math.round(st.x / T + r * Math.cos(a / 6.3)), ty = Math.round(st.y / T + r * Math.sin(a / 6.3));
          if (I.canWork(type, tx, ty) && I.toggleWork(type, tx, ty)) { got[type] = ty * I.n + tx; done = true; }
        }
      }
      I.step(16);
      I.sim().settlements[0].store.grain += 400; // well fed, so hands go to the works
      while (I.sim().season !== 2) I.step(1);
      const s2 = I.sim().settlements[0];
      return { got, works: s2.works.map(w => [w.type, Math.round(w.hands)]), shops: s2.buildings.map(b => [b.type, b.built, Math.round(b.hands || 0)]), sown: s2.sown, clad: s2.clad };
    });
    console.log('folk setup', JSON.stringify(fset));
    const folkAt = async (name, x, y, scale) => {
      await fv.page.evaluate(([x, y, s]) => window.__isles.set(x, y, s), [x, y, scale]);
      await fv.page.waitForTimeout(300);
      await fv.page.screenshot({ path: path.join(out, name + '.png') });
      return fv.page.evaluate(() => window.__isles.folk());
    };
    const vv = await fv.page.evaluate(() => window.__isles.village());
    const f1 = await folkAt('v1-folk-autumn', vv.x, vv.y + 40, 3);
    console.log('folk autumn', JSON.stringify(f1));
    if (!f1.shown || f1.count < 5 || !f1.byJob.field) fail('folk not shown at work in autumn: ' + JSON.stringify(f1));
    const fp = await fv.page.evaluate(() => { const a = window.__isles.folk().at.find(f => f[0] === 'field'); return [a[1], a[2]]; });
    await folkAt('v1c-folk-field', fp[0], fp[1], 3);
    if (fset.got.quarry != null) { const q = fset.got.quarry; await folkAt('v1d-folk-quarry', (q % 96 + 0.5) * 16, (Math.floor(q / 96) + 0.5) * 16, 3); }
    if (fset.got.tannery != null) {
      const t = fset.got.tannery;
      await folkAt('v1b-folk-works', (t % 96 + 0.5) * 16, Math.floor(t / 96) * 16, 4);
    }
    await fv.page.evaluate(() => { const I = window.__isles; I.step(1); });
    const f2 = await folkAt('v2-folk-winter', vv.x, vv.y + 40, 3);
    console.log('folk winter', JSON.stringify(f2));
    if (!f2.shown || f2.byJob.field) fail('winter folk wrong: ' + JSON.stringify(f2));
    const dk = await fv.page.evaluate(() => window.__isles.dock());
    if (dk) await folkAt('v5-folk-dock', dk.x + 10 * (dk.dir || 1), dk.y, 3);
    const f4 = await folkAt('v4-folk-zoomed-out', vv.x, vv.y, 1);
    if (f4.shown) fail('folk shown zoomed out');
    await fv.ctx.close();
    const fb = await open(browser, base + '?map=old&start=band', desk, { deviceScaleFactor: 2 });
    await fb.page.evaluate(() => localStorage.clear());
    await fb.page.reload();
    await fb.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    await fb.page.evaluate(() => { const I = window.__isles; I.setSpeed(0); I.step(3); const st = I.sim().settlements[0]; I.set(st.x, st.y, 3); });
    await fb.page.waitForTimeout(2500);
    await fb.page.screenshot({ path: path.join(out, 'v3-folk-band.png') });
    const f3 = await fb.page.evaluate(() => window.__isles.folk());
    console.log('folk band', JSON.stringify(f3));
    if (!f3.shown || !f3.byJob.hunt || !f3.byJob.hearth) fail('band folk wrong: ' + JSON.stringify(f3));
    await fb.ctx.close();

    // (x) the desk: keys, the menu, saves, right click
    const x = await open(browser, base + '?map=old&start=farm', desk);
    await x.page.evaluate(() => localStorage.clear());
    await x.page.reload();
    await x.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    await x.page.waitForTimeout(300);
    const sp = () => x.page.evaluate(() => window.__isles.speed());
    await x.page.mouse.click(5, 5); // focus the page
    const s0 = await sp();
    await x.page.keyboard.press('Space'); const s1 = await sp();
    await x.page.keyboard.press('Space'); const s2 = await sp();
    console.log('space', s0, '->', s1, '->', s2);
    // (a new game starts paused: Space sets it going, and again halts it)
    if (s0 !== 0 || s1 !== 1 || s2 !== 0) fail('a new game did not start paused, or Space did not go on and halt');
    await x.page.keyboard.press('4'); const s4 = await sp();
    console.log('key 4 speed', s4);
    if (s4 !== 8) fail('key 4 did not set speed 8');
    await x.page.keyboard.press('Escape');
    const m1 = await x.page.evaluate(() => ({ open: window.__isles.menuOpen(), speed: window.__isles.speed(), shown: getComputedStyle(document.querySelector('.start.menu')).display }));
    await x.page.screenshot({ path: path.join(out, 'x-menu.png') });
    await x.page.keyboard.press('Escape');
    const m2 = await x.page.evaluate(() => ({ open: window.__isles.menuOpen(), speed: window.__isles.speed() }));
    console.log('menu', JSON.stringify(m1), JSON.stringify(m2));
    if (!m1.open || m1.speed !== 0 || m1.shown !== 'flex') fail('Esc did not open the menu and pause');
    if (m2.open || m2.speed !== 8) fail('Esc did not close the menu and bring back the speed');
    await x.page.evaluate(() => window.__isles.setSpeed(0));
    // right click while placing
    await x.page.evaluate(() => window.__isles.setWorksMode('quarry'));
    const cur = await x.page.evaluate(() => document.querySelector('#view canvas').style.cursor);
    await x.page.mouse.click(400, 400, { button: 'right' });
    const rc = await x.page.evaluate(() => ({ works: window.__isles.sim && document.querySelector('.worksrow .btn.on') ? 'on' : null, cursor: document.querySelector('#view canvas').style.cursor }));
    console.log('right click', cur, '->', JSON.stringify(rc));
    if (cur !== 'crosshair') fail('no crosshair while placing');
    if (rc.works || rc.cursor !== 'default') fail('right click did not stop placing');
    // saves
    const sl0 = await x.page.evaluate(() => window.__isles.slots());
    await x.page.evaluate(() => window.__isles.saveSlot(1));
    const sl1 = await x.page.evaluate(() => window.__isles.slots());
    console.log('slots', JSON.stringify(sl0), '->', JSON.stringify(sl1));
    if (sl0[0] !== null || !/^Farming village, year \d+, \d+ folk$/.test(sl1[0] || '')) fail('saving to slot 1 did not show a label');
    await x.page.evaluate(() => window.__isles.menu(true));
    await x.page.click('.menu .mitem[data-item="save"]');
    await x.page.click('.menu .slot');
    const askShown = await x.page.evaluate(() => /Write over this save\?/.test(document.querySelector('.start.menu').textContent));
    if (!askShown) fail('saving over a slot did not ask first');
    await x.page.screenshot({ path: path.join(out, 'x2-save-list.png') });
    await x.page.click('.menu .btn.no');
    await x.page.click('.menu .btn.back');
    await x.page.click('.menu .mitem[data-item="help"]');
    await x.page.screenshot({ path: path.join(out, 'x3-help.png') });
    await x.page.evaluate(() => window.__isles.menu(false));
    // keyboard pan
    await x.page.evaluate(() => { const v = window.__isles.village(); window.__isles.set(v.x - 200, v.y, 2); });
    const k0 = await cam(x.page);
    await x.page.keyboard.down('ArrowRight'); await x.page.waitForTimeout(300); await x.page.keyboard.up('ArrowRight');
    const k1 = await cam(x.page);
    console.log('key pan', k0.cx.toFixed(1), '->', k1.cx.toFixed(1));
    if (!(k1.cx > k0.cx + 10)) fail('ArrowRight held did not pan');
    // L and B switch the tabs; auto pause on a great event
    await x.page.keyboard.press('l');
    const tabL = await x.page.evaluate(() => getComputedStyle(document.querySelector('.ledger')).display !== 'none');
    await x.page.screenshot({ path: path.join(out, 'x4-ledger-tab.png') });
    await x.page.keyboard.press('b');
    const tabW = await x.page.evaluate(() => getComputedStyle(document.querySelector('.workspane')).display !== 'none');
    if (!tabL || !tabW) fail('L and B did not switch the tabs');
    await x.ctx.close();

    // (z) the isometric view (?view=iso): the ground under the cursor, drag, whole-step zoom, clamps, a tap on a tile
    const z = await open(browser, base + '?view=iso&start=farm', desk);
    await z.page.evaluate(() => window.__isles.setSpeed(0));
    await z.page.screenshot({ path: path.join(out, 'z-iso-start.png') });
    // the sums the input uses agree with what the GPU draws, at every step
    const zsteps = await z.page.evaluate(() => window.__isles.steps());
    for (const sc of zsteps) {
      const err = await z.page.evaluate(sc => { const I = window.__isles, v = I.village(); I.set(v.x + 13.3, v.y - 7.7, sc); let e = 0;
        for (const [x, y] of [[v.x, v.y], [v.x + 100, v.y + 40], [0, 0], [1536, 1536]]) { const a = I.screenAt(x, y), g = I.screenGL(x, y), d = I.dataAt(a.x, a.y); e = Math.max(e, Math.hypot(a.x - g.x, a.y - g.y), Math.hypot(d.x - x, d.y - y)); }
        return e; }, sc);
      if (err > 0.01) fail(`iso: screen and ground disagree by ${err} at zoom ${sc}`);
    }
    console.log('iso steps', zsteps.map(s => +s.toFixed(3)).join(' '));
    // whole map, then close up
    await z.page.evaluate(() => window.__isles.set(0, 0, 0.001));   // well below the furthest step
    if ((await cam(z.page)).scale !== zsteps[0]) fail('iso: zoom-out did not stop at the whole map');
    await z.page.waitForTimeout(150);
    await z.page.screenshot({ path: path.join(out, 'z2-iso-whole.png') });
    for (const sc of [1, 2, 3]) {
      await z.page.evaluate(sc => { const v = window.__isles.village(); window.__isles.set(v.x, v.y, sc); }, sc);
      await z.page.waitForTimeout(150);
      await z.page.screenshot({ path: path.join(out, `z3-iso-zoom${sc}.png`) });
    }
    // a drag keeps the ground under the cursor
    await z.page.evaluate(() => { const v = window.__isles.village(); window.__isles.set(v.x, v.y, 2); });
    const g0 = await z.page.evaluate(() => window.__isles.dataAt(400, 300));
    const zr = await z.page.evaluate(() => { const r = document.querySelector('#view').getBoundingClientRect(); return { x: r.left, y: r.top }; });
    await z.page.mouse.move(zr.x + 400, zr.y + 300); await z.page.mouse.down();
    await z.page.mouse.move(zr.x + 470, zr.y + 340, { steps: 5 }); await z.page.mouse.up();
    const g1 = await z.page.evaluate(() => window.__isles.dataAt(470, 340));
    console.log('iso drag', JSON.stringify(g0), '->', JSON.stringify(g1));
    if (Math.hypot(g1.x - g0.x, g1.y - g0.y) > 1.5) fail('iso: a drag did not keep the ground under the cursor');
    // one wheel notch is one step, about the cursor
    const w0 = await cam(z.page), u0 = await z.page.evaluate(() => window.__isles.dataAt(300, 500));
    await z.page.mouse.move(zr.x + 300, zr.y + 500); await z.page.mouse.wheel(0, -100); await z.page.waitForTimeout(100);
    const w1 = await cam(z.page), u1 = await z.page.evaluate(() => window.__isles.dataAt(300, 500));
    console.log('iso wheel', w0.scale, '->', w1.scale);
    if (w1.scale !== zsteps[zsteps.indexOf(w0.scale) + 1]) fail('iso: a wheel notch in did not go one step');
    if (Math.hypot(u1.x - u0.x, u1.y - u0.y) > 2) fail('iso: the wheel did not zoom about the cursor');
    // clamps: the centre stays on the map
    await z.page.evaluate(() => window.__isles.set(-9999, 9999, 2));
    const cl = await cam(z.page);
    if (cl.cx !== 0 || cl.cy !== info.size) fail('iso: the pan clamp let the view off the map');
    // a tap in Fields mode on a tile drawn on screen sets a field there
    const fs0 = await z.page.evaluate(() => { const I = window.__isles, v = I.village(), T = I.tile;
      for (let r = 6; r < 30; r++) for (let a = 0; a < 24; a++) { const tx = Math.floor(v.x / T + r * Math.cos(a / 24 * 6.283)), ty = Math.floor(v.y / T + r * Math.sin(a / 24 * 6.283));
        if (I.canFarm(tx, ty) && !I.previewAt("field", tx, ty).gone) { I.set((tx + 0.5) * T, (ty + 0.5) * T, 2); I.setFieldsMode(true); const p = I.screenAt((tx + 0.5) * T, (ty + 0.5) * T); return { tx, ty, p, n: I.sim().settlements[0].fields.length }; } }
      return null; });
    if (!fs0) fail('iso: no tile to farm near the village');
    else {
      await z.page.mouse.click(zr.x + fs0.p.x, zr.y + fs0.p.y);
      const fs1 = await z.page.evaluate(() => window.__isles.sim().settlements[0].fields);
      console.log('iso tap field', fs0.n, '->', fs1.length, 'at', fs0.tx, fs0.ty);
      if (!fs1.includes(fs0.ty * (await z.page.evaluate(() => window.__isles.n)) + fs0.tx) && fs1.length <= fs0.n) fail('iso: a tap on a tile did not set a field there');
      await z.page.waitForTimeout(300);
      await z.page.screenshot({ path: path.join(out, 'z4-iso-field.png') });
    }
    await z.ctx.close();
    // (t) the Trade tab: T opens it once trade is open, New run adds a row, x stops it
    const t = await open(browser, base + '?map=old&start=farm', desk);
    await t.page.evaluate(() => localStorage.clear());
    await t.page.reload();
    await t.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    await t.page.evaluate(() => window.__isles.setSpeed(0));
    await t.page.keyboard.press('t');
    const shutT = await t.page.evaluate(() => getComputedStyle(document.querySelector('.trade')).display === 'none');
    if (!shutT) fail('T opened the Trade tab before trade was open');
    await t.page.evaluate(() => { const I = window.__isles; I.sim().trade.open = true; I.sim().trade.openedYear = I.sim().year; I.tab('works'); });
    await t.page.keyboard.press('t');
    const tabT = await t.page.evaluate(() => getComputedStyle(document.querySelector('.trade')).display !== 'none');
    if (!tabT) fail('T did not show the Trade tab');
    const runs = () => t.page.evaluate(() => document.querySelectorAll('.trade .trow').length);
    const r0 = await runs();
    await t.page.click('.trade .newrun');
    const r1 = await runs();
    await t.page.click('.trade .trow .stop');
    const r2 = await runs();
    console.log('trade runs', r0, '->', r1, '->', r2);
    if (r1 !== r0 + 1 || r2 !== r0) fail('New run or x did not add and stop a trade run');
    for (let i = 0; i < 3; i++) await t.page.click('.trade .newrun');
    await t.page.click('.trade .trow .btn');   // step the first run's amount up
    await t.page.screenshot({ path: path.join(out, 'trade-tab.png') });
    await t.ctx.close();

    // (tv) villages we know on a region game: entries after 40 years, and a village's Trade button sets a run to it
    const tv = await open(browser, base + '?seed=1&start=farm&view=iso', desk);
    await tv.page.evaluate(() => localStorage.clear());
    await tv.page.reload();
    await tv.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    await tv.page.evaluate(() => { const I = window.__isles; I.setSpeed(0); I.step(160); const s = I.sim(); s.trade.open = true; s.trade.openedYear = s.trade.openedYear ?? s.year; I.tab('trade'); });
    await tv.page.waitForTimeout(300);
    const vn = await tv.page.evaluate(() => document.querySelectorAll('.trade .vil').length);
    const pick = await tv.page.evaluate(() => { const b = [...document.querySelectorAll('.trade .vil .vrun')]; const x = b[b.length - 1]; return x ? +x.dataset.to : null; });
    if (pick != null) await tv.page.click(`.trade .vil .vrun[data-to="${pick}"]`);
    const runTo = await tv.page.evaluate(() => { const r = window.__isles.sim().trade.runs; return r.length ? r[r.length - 1].to : null; });
    console.log('trade villages', vn, 'trade to', pick, '->', runTo);
    if (vn < 3) fail('Trade tab lists fewer than 3 villages on a region game');
    if (pick == null || runTo !== pick) fail("A village's Trade button did not set a run to it");
    await tv.page.screenshot({ path: path.join(out, 'trade-villages.png') });
    await tv.ctx.close();

    // (w) the waymark where the way to the neighbour leaves the map: a tap names the neighbour; carriers on the road
    const wk = await open(browser, base + '?map=old&start=farm', desk);
    await wk.page.evaluate(() => { localStorage.clear(); });
    await wk.page.reload();
    await wk.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
    await wk.page.evaluate(() => window.__isles.setSpeed(0));
    const wm = await wk.page.evaluate(() => window.__isles.waymark());
    const nbName = await wk.page.evaluate(() => window.__isles.sim().neighbours[0].name);
    if (!wm) fail('no waymark for the neighbour');
    else {
      const T = await wk.page.evaluate(() => window.__isles.tile);
      const said = await wk.page.evaluate(([x, y, T]) => window.__isles.tellAbout(Math.floor(x / T), Math.floor((y - 6) / T)), [wm[0], wm[1], T]);
      const title = await wk.page.evaluate(() => (document.querySelector('.banner') || {}).textContent || '');
      console.log('waymark', wm, nbName, '|', said);
      if (!title.includes(nbName) || !/runs on to|Boats can cross|stands empty/.test(said || '')) fail('tapping the waymark did not name the neighbour: ' + title);
      await wk.page.evaluate(wm => window.__isles.set(wm[0], wm[1] - 8, 6), wm);
      await wk.page.waitForTimeout(200);
      await wk.page.screenshot({ path: path.join(out, 'waymark.png') });
      // a season with carriers: trade open, a run due every season, one season on
      await wk.page.evaluate(() => { const I = window.__isles, s = I.sim(); s.trade.open = true; s.trade.openedYear = s.year; s.trade.keep.food = false;
        s.trade.runs.push({ id: 99, to: s.neighbours[0].id, give: 'grain', n: 48, get: 'stone', when: [0, 1, 2, 3], last: null }); I.step(1); });
      const carry = await wk.page.evaluate(() => (window.__isles.sim().settlements[0].jobsLast.hands || {}).carry || 0);
      const v2 = await wk.page.evaluate(() => window.__isles.village());
      await wk.page.evaluate(v => window.__isles.set(v.x, v.y, 3), v2);
      await wk.page.waitForTimeout(2500);
      const c0 = await wk.page.evaluate(() => window.__isles.folk(1).pos.find(q => q[5] === 'carry'));
      if (c0) { await wk.page.evaluate(q => window.__isles.set(q[0], q[1], 4), c0); await wk.page.waitForTimeout(100); }
      const shownCarry = await wk.page.evaluate(() => (window.__isles.folk().byJob || {}).carry || 0);
      console.log('carriers', carry, 'figures', shownCarry);
      if (carry > 0 && !shownCarry) fail('carriers went out but none are drawn');
      await wk.page.screenshot({ path: path.join(out, 'carriers.png') });
    }
    await wk.ctx.close();

    // (marks) growth marks: G, Farmland, a drag across the map paints tiles; then all four kinds shown in iso and flat
    for (const vw of ['iso', 'flat']) {
      const mk = await open(browser, base + `?start=farm&view=${vw}`, desk);
      const v = await mk.page.evaluate(() => window.__isles.village());
      await mk.page.evaluate(v => window.__isles.set(v.x, v.y, window.__isles.cam().iso ? 0.5 : 3), v);   // iso: screenAt is in whole canvas px, one a screen px up to zoom 1; at 0.5 the stroke stays in view (64 px art)
      await mk.page.waitForTimeout(200);
      await mk.page.keyboard.press('g');
      await mk.page.click('button[data-mark="land"]');
      const c0 = await mk.page.evaluate(() => window.__isles.cam());
      const T = await mk.page.evaluate(() => window.__isles.tile);
      const p0 = await mk.page.evaluate(([x, y]) => window.__isles.screenAt(x, y), [v.x - 4 * T, v.y + 5 * T]);
      const p1 = await mk.page.evaluate(([x, y]) => window.__isles.screenAt(x, y), [v.x + 4 * T, v.y + 5 * T]);
      const box = await mk.page.evaluate(() => { const r = document.getElementById('view').getBoundingClientRect(); return [r.left, r.top]; });
      await mk.page.mouse.move(box[0] + p0.x, box[1] + p0.y);
      await mk.page.mouse.down();
      for (let i = 1; i <= 8; i++) await mk.page.mouse.move(box[0] + p0.x + (p1.x - p0.x) * i / 8, box[1] + p0.y + (p1.y - p0.y) * i / 8);
      await mk.page.mouse.up();
      const c1 = await mk.page.evaluate(() => window.__isles.cam());
      const got = await mk.page.evaluate(() => Object.values(window.__isles.growthMarks()));
      const saved = await mk.page.evaluate(() => Object.keys((JSON.parse(localStorage.getItem('isles2.sim')).settlements[0].marks) || {}).length);
      console.log('marks', vw, got.length, 'land', got.filter(k => k === 'land').length, 'saved', saved, 'panned', c1.cx !== c0.cx || c1.cy !== c0.cy);
      if (got.filter(k => k === 'land').length < 9) fail(`marks (${vw}): the drag painted too few tiles: ${got.length}`);
      if (!saved) fail(`marks (${vw}): not saved after the stroke`);
      if (c1.cx !== c0.cx || c1.cy !== c0.cy) fail(`marks (${vw}): the drag panned the map`);
      // the other kinds, a block each, then the shot
      await mk.page.evaluate(v => { const I = window.__isles, N = I.n, T = I.tile, tx = Math.floor(v.x / T), ty = Math.floor(v.y / T);
        const sq = (x0, y0, w, h) => { const o = []; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) o.push(y * N + x); return o; };
        I.paintMarks(sq(tx - 9, ty - 6, 5, 4), 'home'); I.paintMarks(sq(tx + 4, ty - 6, 4, 5), 'craft'); I.paintMarks(sq(tx - 2, ty + 8, 6, 3), 'clear'); }, v);
      if (vw === 'iso') await mk.page.evaluate(v => window.__isles.set(v.x, v.y + 24, 2), v);
      await mk.page.mouse.move(box[0] + p1.x, box[1] + p1.y - 60);
      await mk.page.waitForTimeout(300);
      if (!(await mk.page.evaluate(() => window.__isles.marksShown()))) fail(`marks (${vw}): overlay not shown while marking`);
      await mk.page.screenshot({ path: path.join(out, `marks-${vw}.png`) });
      // right click leaves marking; on another tab the map is clean
      await mk.page.mouse.click(box[0] + p1.x, box[1] + p1.y - 60, { button: 'right' });
      await mk.page.keyboard.press('l');
      await mk.page.waitForTimeout(100);
      const after = await mk.page.evaluate(() => [window.__isles.marking(), window.__isles.marksShown()]);
      if (after[0] || after[1]) fail(`marks (${vw}): still marking or shown on the Ledger: ${after}`);
      await mk.ctx.close();
    }

    // (visit) another living village drawn at home-map detail while the home game runs on; nothing laid reshuffles
    {
      const vs = await open(browser, base + '?seed=1&start=farm&view=iso', desk);
      await vs.page.evaluate(() => localStorage.clear());
      await vs.page.reload();
      await vs.page.waitForFunction(() => window.__isles, null, { timeout: 15000 });
      await vs.page.evaluate(() => { window.__isles.setSpeed(0); window.__isles.step(4 * 30); });
      const pickId = await vs.page.evaluate(() => { const s = window.__isles.sim(), live = s.neighbours.filter(n => !n.dead && (n.site != null || n.spare != null));
        live.sort((a, b) => b.bands.reduce((x, y) => x + y, 0) - a.bands.reduce((x, y) => x + y, 0)); return live.length ? live[0].id : null; });
      if (pickId == null) fail('visit: no live neighbour to visit');
      else {
        const yearWas = await vs.page.evaluate(() => window.__isles.sim().year);
        await vs.page.goto(base + `?seed=1&view=iso&visit=${pickId}`);
        await vs.page.waitForFunction(() => window.__isles, null, { timeout: 30000 });
        await vs.page.evaluate(() => window.__isles.setSpeed(0));
        const at = await vs.page.evaluate(() => ({ id: window.__isles.visiting(), st: window.__isles.visitLook(), year: window.__isles.sim().year, v: window.__isles.village() }));
        const st = at.st;
        console.log('visit', at.id, st && st.name, 'fields', st && st.plots.length, 'pastures', st && (st.pastures || []).length, 'buildings', st && st.buildings.length, 'homes', st && (st.homes || []).length, 'year', at.year);
        if (at.id !== pickId || !st) fail('visit: did not open the visited village');
        if (at.year !== yearWas) fail('visit: the home game did not carry on (year ' + at.year + ' vs ' + yearWas + ')');
        if (st && st.plots.length + (st.pastures || []).length < 1) fail('visit: the visited village has nothing laid out');
        for (const z of [1, 2]) {
          await vs.page.evaluate(([v, z]) => window.__isles.set(v.x, v.y, z), [at.v, z]);
          await vs.page.waitForTimeout(500);
          await vs.page.screenshot({ path: path.join(out, `v-visit-z${z}.png`) });
        }
        const ops0 = await vs.page.evaluate(() => window.__isles.lookOps());
        await vs.page.evaluate(() => window.__isles.step(4));
        const after = await vs.page.evaluate(() => ({ ops: window.__isles.lookOps(), year: window.__isles.sim().year, saved: JSON.parse(localStorage.getItem('isles2.sim')).year }));
        const kept = ops0.every((o, i) => after.ops[i] && after.ops[i].k === o.k && after.ops[i].t === o.t);
        console.log('visit after a year: ops', ops0.length, '->', after.ops.length, 'kept', kept, 'year', after.year, 'saved', after.saved);
        if (!kept) fail('visit: what was laid reshuffled after a year');
        if (after.year !== at.year + 1 || after.saved !== after.year) fail('visit: the home game did not step and save while visiting');
        await vs.page.keyboard.press('h');
        await vs.page.waitForFunction(() => window.__isles && !location.search.includes('visit'), null, { timeout: 30000 });
        await vs.page.waitForFunction(() => window.__isles && window.__isles.visiting, null, { timeout: 30000 });
        if (await vs.page.evaluate(() => window.__isles.visiting())) fail('visit: H did not go home');
      }
      await vs.ctx.close();
    }

    // (y) a phone still loads without errors
    const y = await open(browser, base + '?map=old&start=farm', phone, { hasTouch: true });
    await y.page.waitForTimeout(300);
    await y.page.screenshot({ path: path.join(out, 'y-phone.png') });
    await y.ctx.close();
  } catch (err) {
    fail('script: ' + err.message);
  }
  await browser.close();
  server.close();
  console.log(`shots in ${out}; problems ${problems.length}`);
  process.exit(problems.length ? 1 : 0);
})();
