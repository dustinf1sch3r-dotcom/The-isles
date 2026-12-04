// Screenshots of loyalty and rule (rule.js) in the game (?revamp=1): the families panel with feasts and a clan's step,
// and a rising's card. node tools/ruleshot.js <outdir>; exits non-zero on console errors.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.argv[2] || '/tmp/shots';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.webmanifest': 'application/json' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); });
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push(String(e)));
  await page.goto(base + '?revamp=1&seed=1&start=farm'); await page.waitForTimeout(12000);
  // a few years on, then one clan pushed low until it refuses its dues
  const said = await page.evaluate(() => { const tr = window.__tribe, s = tr.state; window.__isles.step(8);
    tr.state.treasury.store['wheat:1'] = (tr.state.treasury.store['wheat:1'] || 0) + 300;
    const c = s.clans.find(x => x.id !== s.families.find(f => f.id === s.headman).clan);
    for (let i = 0; i < 4; i++) { for (const f of s.families.filter(f => f.clan === c.id)) f.slight = -70; tr.step(1); if (window.__isles.ruleCard()) window.__isles.answerRule(2); }
    return c.name + ' step ' + c.step; });
  console.log('pushed', said);
  await page.keyboard.press('v'); await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(out, 'rule-a-panel.png') });
  await page.evaluate(() => { const el = document.querySelector('.fpanel'); el.scrollTop = 220; }); await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'rule-b-clans.png') });
  // the clan kept low a year: it rises, and the card waits for the headman
  const card = await page.evaluate(() => { const tr = window.__tribe, s = tr.state, c = s.clans.find(x => x.step >= 1);
    for (let i = 0; i < 12 && !(window.__isles.ruleCard() && window.__isles.ruleCard().kind === 'rise'); i++) { for (const f of s.families.filter(f => f.clan === c.id)) f.slight = -80; tr.step(1); if (window.__isles.ruleCard() && window.__isles.ruleCard().kind !== 'rise') window.__isles.answerRule(2); }
    window.__isles.step(0); return window.__isles.ruleCard(); });
  console.log('card', card && card.title);
  await page.keyboard.press('v'); await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(out, 'rule-c-rising.png') });
  const gone = await page.evaluate(() => { document.querySelector('.voicecard button').click(); return !window.__isles.ruleCard(); });
  await page.waitForTimeout(800); await page.screenshot({ path: path.join(out, 'rule-d-answered.png') });
  console.log('answered by click', gone);
  console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
  await browser.close(); server.close(); process.exit(errs.length || !card || !gone ? 1 : 0);
})();
