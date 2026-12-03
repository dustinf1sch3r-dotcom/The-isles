// Checks src/revamp/buildings.js: offers by class, buying with the headman's grain, tolls, granary.
import { offered, buyBuilding, takeToll, spoilX, BUILDINGS, quote } from '../src/revamp/buildings.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const fam = (cls, store) => ({ class: cls, store: { ...store } });
const price = k => ({ wood: 0.5, stone: 1, clay: 0.5 }[k] || 1);

let fs = [fam('peasant', { wood: 50, stone: 40 }), fam('peasant', {})];
ok(offered(fs).sort().join() === 'granary,mill', 'peasants only: mill and granary');
ok(!offered(fs).includes('longhouse'), 'no longhouse');
fs.push(fam('townsfolk', { clay: 20 }));
const t = offered(fs);
ok(['bakehouse', 'weaver', 'tannery', 'dairy', 'butcher', 'kiln', 'joiner', 'glasshouse', 'smithy'].every(x => t.includes(x)) && !t.includes('chandler'), 'townsfolk open tier-2 shops');
fs.push(fam('wealthy', {}));
ok(offered(fs).includes('chandler'), 'wealthy open chandler');

const tr = { grain: 5 };
ok(/grain/.test(buyBuilding('granary', fs, tr, price) || ''), 'refused without grain');
tr.grain = 100;
const q = quote('granary', fs, price);
ok(q.grain === 35, `granary costs ${q.grain} grain (30 stone + 10 wood)`);
ok(buyBuilding('granary', fs, tr, price) === null && tr.grain === 65, 'bought: grain paid');
ok(fs[0].store.stone === 10 && fs[0].store['wheat:1'] === 35, 'seller paid and stock used');
ok(/no/.test(buyBuilding('glasshouse', fs, tr, price) || ''), 'refused when families lack stone');

const out = takeToll('mill', { flour: 100 }, tr);
ok(out.flour === 90 && tr.goods.flour === 10, 'mill toll one in ten');
ok(spoilX([{ type: 'granary' }]) === 0.5 && spoilX([]) === 1, 'granary halves spoiling');
ok(Object.values(BUILDINGS).filter(b => b.start).length === 1, 'only the mill starts');
process.exit(bad ? 1 : 0);
