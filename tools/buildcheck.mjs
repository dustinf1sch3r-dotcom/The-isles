// Checks src/revamp/buildings.js: offers by class, buying with the headman's grain, tolls, granary.
import { leaveLonghouse, longhouseGloom, longhouseRoom, offered, buyBuilding, takeToll, spoilX, BUILDINGS, quote } from '../src/revamp/buildings.js';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const fam = (cls, store) => ({ class: cls, store: { ...store } });
const price = k => ({ wood: 0.5, stone: 1, clay: 0.5 }[k] || 1);

let fs = [fam('peasant', { wood: 50, stone: 40 }), fam('peasant', {})];
ok(['mill', 'granary', 'longhouse', 'joiner', 'kiln', 'chandler'].every(x => offered(fs).includes(x)), 'peasants may raise every shop (Dustin 2026-12-04)');
ok(offered(fs).includes('longhouse'), 'longhouse buildable');
fs.push(fam('townsfolk', { clay: 20 }));
const t = offered(fs);
ok(['bakehouse', 'weaver', 'tannery', 'dairy', 'butcher', 'kiln', 'joiner', 'glasshouse', 'smithy'].every(x => t.includes(x)), 'townsfolk: every shop');
fs.push(fam('wealthy', {}));
ok(offered(fs).includes('chandler'), 'wealthy open chandler');

const tr = { grain: 5 };
ok(/grain/.test(buyBuilding('granary', fs, tr, price) || ''), 'refused without grain');
tr.grain = 100;
const q = quote('granary', fs, price);
ok(q.grain === 35, `granary costs ${q.grain} grain (30 stone + 10 wood)`);
ok(buyBuilding('granary', fs, tr, price) === null && tr.grain === 65, 'bought: grain paid');
ok(fs[0].store.stone === 10 && fs[0].store['wheat:1'] === 35, 'seller paid and stock used');
ok(/short/.test(buyBuilding('glasshouse', fs, tr, price) || ''), 'refused when families lack stone');

const out = takeToll('mill', { flour: 100 }, tr);
ok(out.flour === 90 && tr.goods.flour === 10, 'mill toll one in ten');
ok(spoilX([{ type: 'granary' }]) === 0.5 && spoilX([]) === 1, 'granary halves spoiling');
ok(Object.values(BUILDINGS).filter(b => b.start).length === 1, 'only the mill starts');
const poor = { house: 'longhouse', size: 5, store: { 'wheat:1': 12 } }, rich = { house: 'longhouse', size: 5, store: { 'wheat:1': 40, wood: 5 } };
ok(longhouseGloom(poor) < 0 && longhouseGloom({ house: 'own' }) === 0, 'longhouse costs happiness');
ok(longhouseRoom([{ type: 'longhouse' }], [poor, rich]) === 4, 'longhouse roofs six families');
const mv = leaveLonghouse([poor, rich], price);
ok(mv.length === 1 && rich.house === 'own' && poor.house === 'longhouse' && rich.store['wheat:1'] === 32, 'the family with means builds its own house and leaves');
process.exit(bad ? 1 : 0);
