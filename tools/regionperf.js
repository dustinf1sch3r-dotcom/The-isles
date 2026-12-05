// Region performance (?revamp=1): time to a drawn region (rv.ready), frame times at a few zooms over the home and
// out in the region, the page's JS heap (performance.memory) and the browser's resident memory (all its processes).
// node tools/regionperf.js   (a server on :8000)
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const rss = () => { try { return Math.round(execSync("ps -eo rss,args | grep -i 'chrom' | grep -v grep | awk '{s+=$1} END {print s}'").toString() / 1024); } catch (e) { return -1; } };
(async () => {
  const browser = await chromium.launch({ args: ['--enable-precise-memory-info'] });
  const pid = browser.process ? browser.process().pid : null;
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const t0 = Date.now();
  await page.goto('http://localhost:8000/?revamp=1&seed=1&start=farm');
  await page.waitForFunction(() => window.__isles, null, { timeout: 120000 });
  const tHook = Date.now() - t0;
  await page.waitForFunction(() => window.__rv && window.__rv.ready(), null, { timeout: 180000 });
  const tReady = Date.now() - t0;
  const frames = async () => page.evaluate(() => new Promise(res => { const ts = []; let last = performance.now();
    const f = () => { const n = performance.now(); ts.push(n - last); last = n; if (ts.length < 40) requestAnimationFrame(f); else { ts.sort((a, b) => a - b); res([ts[20], ts[36]].map(Math.round)); } }; requestAnimationFrame(f); }));
  const zoomTo = async z => { for (let i = 0; i < 10; i++) { const s = await page.evaluate(() => window.__isles.zoom()); if (Math.abs(s - z) < 1e-6) break; await page.keyboard.press(s < z ? '+' : '-'); await page.waitForTimeout(200); } };
  const out = { tHook, tReady };
  for (const [name, z, at] of [['home z1', 1, [768, 800]], ['home z0.5', 0.5, [768, 800]], ['region z0.5', 0.5, [-500, 700]], ['region z1', 1, [-500, 700]], ['region z0.25', 0.25, [-300, 700]]]) {
    // the headman stood there (so the land is explored), the view on him; frames timed once the view's chunks are drawn
    await zoomTo(z); await page.evaluate(([x, y, walk]) => { if (walk) { const m = window.__rv.man; m.x = x; m.y = y; m.path = []; } window.__isles.centre(x, y); }, [...at, name.startsWith('region')]);
    await page.waitForTimeout(1500);
    if (name.startsWith('region')) await page.waitForFunction(() => !window.__rv.stats || window.__rv.stats().waiting === 0, null, { timeout: 60000 }).catch(() => {});
    out[name] = await frames();
  }
  out.heapMB = await page.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1);
  out.rssMB = rss();
  out.region = await page.evaluate(() => window.__rv.stats ? window.__rv.stats() : null);
  console.log(JSON.stringify(out));
  await browser.close();
})();
