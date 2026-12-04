// Headless check of revamp goods and market: node tools/marketcheck.mjs
import { happinessFromGoods, ownTier } from '../src/revamp/goods.js';
import { makeMarket, moneyKey, tradeRun, carryCost } from '../src/revamp/market.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const fam = (cls, size, store) => ({ class: cls, size, store: { ...store }, wealth: 0 });
// tiers
ok(ownTier('noble', 'dairy') === 2, 'dairy tops at cheese');
const p1 = fam('peasant', 6, { 'wheat:1': 20, 'clothing:1': 2 });
const p2 = fam('peasant', 6, { 'wheat:1': 20, 'clothing:2': 2 });
ok(happinessFromGoods(p2) > happinessFromGoods(p1), 'a tier above own adds happiness');
const n1 = fam('noble', 4, { 'wheat:1': 20 }), n4 = fam('noble', 4, { 'wheat:4': 20 });
ok(happinessFromGoods(n1) < happinessFromGoods(n4), 'below own tier takes happiness');
// market
const state = { year: 0, families: [
  fam('peasant', 6, { 'wheat:1': 200 }), fam('peasant', 6, { 'wheat:1': 30, 'clothing:1': 20, 'pottery:2': 10 }),
  fam('townsfolk', 5, { 'wheat:1': 100, 'meat:1': 30 }) ] };
const total = k => state.families.reduce((s, f) => s + (f.store[k] || 0), 0);
const before = total('clothing:1') + total('wheat:1');
const m = makeMarket(state);
const h0 = happinessFromGoods(state.families[0], m);
for (let i = 0; i < 4; i++) m.settle(state);
ok(state.families[0].store['clothing:1'] > 0, 'a grain-rich family buys clothing');
ok(Math.abs(total('clothing:1') + total('wheat:1') - before) < 1e-6, 'goods and grain only change hands');
ok(happinessFromGoods(state.families[0], m) > h0, 'buying raises happiness');
ok(moneyKey(state) === 'wheat:1', 'grain is money while small');
state.families.push(fam('peasant', 600, { 'wheat:1': 5000 })); m.settle(state);
ok(moneyKey(state) === 'coin' && total('coin') > 0, 'coin comes in at 600 folk');
// trade
const tr = fam('peasant', 4, {}), payer = fam('townsfolk', 5, { 'wheat:1': 50 });
const r = tradeRun(tr, payer, { 'glass:1': 10 }, 3, 2);
ok(r.ok && r.cost === carryCost(3, 2) && tr.store['glass:1'] === 2 && payer.store['glass:1'] === 8, 'trader keeps a fifth, carrying costs grain');
// determinism
const run = () => { const s = { families: [fam('peasant', 6, { 'wheat:1': 99 }), fam('wealthy', 3, { 'wheat:1': 300, 'glass:2': 9 })] };
  const mm = makeMarket(s); for (let i = 0; i < 8; i++) mm.settle(s); return JSON.stringify(s.prices) + JSON.stringify(s.families.map(f => f.store)); };
ok(run() === run(), 'deterministic');
console.log(fail ? `${fail} failed` : 'all passed'); process.exit(fail ? 1 : 0);
