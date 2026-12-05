// Settling a satellite out in the home region (?revamp=1): the headman set down ~40 tiles out, the family panel's
// 'Settle here', a few seasons on, and the village drawn. node tools/satshot.js <outdir> (a server on :8000).
const { chromium } = require('playwright');
const path = require('path'), out = process.argv[2] || '/tmp/shots';
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(e.stack));
  await page.goto('http://localhost:8000/?revamp=1&seed=1&start=farm'); await page.waitForTimeout(15000);
  // the nearest land tile ~40 out from the home map's edge that may be settled, the ground round it explored
  const spot = await page.evaluate(() => {
    const rv = window.__rv, RN = 384, OFF = 144;
    for (let r = 40; r < 120; r++) for (let a = 0; a < 64; a++) {
      const u = Math.round(192 + Math.cos(a / 64 * 2 * Math.PI) * (48 + r)), v = Math.round(192 + Math.sin(a / 64 * 2 * Math.PI) * (48 + r));
      if (u < 0 || v < 0 || u >= RN || v >= RN) continue;
      for (let y = v - 14; y <= v + 14; y++) for (let x = u - 14; x <= u + 14; x++) if (x >= 0 && y >= 0 && x < RN && y < RN) rv.explored[y * RN + x] = 1;
      if (rv.placeCheck(u, v, []).ok) { const m = rv.man; m.path = []; m.x = (u - OFF + 0.5) * 16; m.y = (v - OFF + 0.5) * 16; return { u, v }; }
    }
    return null;
  });
  console.log('spot', JSON.stringify(spot));
  await page.waitForTimeout(800);
  const centre = () => page.evaluate(() => { const s = (window.__tribe.state.satellites || [])[0], OFF = 144; return s ? window.__isles.centre((s.u - OFF + 0.5) * 16, (s.v - OFF + 0.5) * 16) : window.__isles.centre(window.__rv.man.x, window.__rv.man.y); });
  await centre(); await page.waitForTimeout(800);
  await page.keyboard.press('v'); await page.waitForTimeout(800);
  await page.click('.fpanel button[data-act=settle]'); await page.waitForTimeout(500);
  const why = await page.evaluate(() => [...document.querySelectorAll('.fpanel .ln')].map(e => e.textContent).find(t => /Where you stand/.test(t)));
  console.log('panel:', why);
  // three families go together (the panel sends one at a time), so three houses stand round the green
  const sent = await page.evaluate(async () => {
    const S = await import('/src/revamp/satellites.js'), st = window.__tribe.state, rv = window.__rv, h = rv.placeHere(S.satsOf(st));
    if (!h.ok) return h.why;
    const fams = st.families.filter(f => f.id !== st.clans[0].head).slice(-3);
    const r = S.sendFamilies(st, fams, h.place, 'farmer', rv.landAt(h.place.u, h.place.v));
    return r.ok ? fams.length : r.why;
  });
  console.log('sent', sent);
  await page.keyboard.press('v'); await page.waitForTimeout(300);
  await page.evaluate(() => window.__isles.step(4)); await page.waitForTimeout(1500);
  const shut = async () => { for (let i = 0; i < 6; i++) { const b = await page.$('.voicecard button'); if (!b || !(await b.isVisible())) break; await b.click(); await page.waitForTimeout(400); } };
  await shut(); await centre();
  const vill = await page.evaluate(() => { const st = window.__tribe.state, s = (st.satellites || [])[0]; return s && { name: s.name, u: s.u, v: s.v, days: s.days, main: s.main, land: s.tribe.land, fam: s.tribe.families.length }; });
  console.log('village', JSON.stringify(vill));
  const shotDir = '/mnt/project-files/satellites'; require('fs').mkdirSync(shotDir, { recursive: true });
  for (let i = 0; i < 1; i++) { await page.keyboard.press('+'); await page.waitForTimeout(400); }
  await centre(); await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, 'village-close.png') }); await page.screenshot({ path: path.join(shotDir, 'village-close.png') });
  for (let i = 0; i < 2; i++) { await page.keyboard.press('-'); await page.waitForTimeout(600); }
  await page.evaluate(() => { const s = window.__tribe.state.satellites[0], OFF = 144; window.__isles.centre((s.u - OFF + 0.5) * 16, (s.v - OFF + 0.5) * 16); });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(out, 'village-mid.png') }); await page.screenshot({ path: path.join(shotDir, 'village-mid.png') });
  console.log(errs.length ? 'console errors:\n' + errs.join('\n') : 'no console errors');
  await browser.close(); process.exit(errs.length ? 1 : 0);
})();
