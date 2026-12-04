// What the headman may build (revamp, no DOM): each building makes the goods a class wants.
// Tier 1 goods need no building (Dustin 2026-12-03). A building is offered once a family of its class lives in
// the tribe; the headman pays for it by buying its wood, stone and clay from the families with his grain, and it is
// his: the families who work there pay him a toll on what they make (Dustin 2026-12-03). Families build their own homes.
import { CLASS_TIER } from './goods.js';

// type: { cls (class whose wants it serves), makes (goods keys it can make; higher tiers by the workers' skill),
//         cost (materials bought at market), toll (share of output to the headman), art (existing art reused) }
export const BUILDINGS = {
  mill:      { cls: 'peasant',   makes: ['flour'], cost: { wood: 35 }, toll: 0.1, art: 'mill', start: true },
  longhouse: { cls: 'peasant',   makes: [], cost: { wood: 40, stone: 10 }, toll: 0, art: 'longhouse', roofs: 6 },
  granary:   { cls: 'peasant',   makes: [], cost: { stone: 30, wood: 10 }, toll: 0, art: 'granary', keeps: 0.5 },
  bakehouse: { cls: 'townsfolk', makes: ['wheat:2', 'wheat:3', 'wheat:4'], cost: { wood: 25 }, toll: 0.1, art: 'bakehouse' },
  weaver:    { cls: 'townsfolk', makes: ['clothing:2', 'clothing:3'], cost: { wood: 20 }, toll: 0.1, art: 'weaver' },
  tannery:   { cls: 'townsfolk', makes: ['leather'], cost: { wood: 15, stone: 5 }, toll: 0.1, art: 'tannery' },
  dairy:     { cls: 'townsfolk', makes: ['dairy:2'], cost: { wood: 20, stone: 5 }, toll: 0.1, art: 'weaver' },
  butcher:   { cls: 'townsfolk', makes: ['meat:2', 'meat:3'], cost: { wood: 15, stone: 5 }, toll: 0.1, art: 'tannery' },
  kiln:      { cls: 'townsfolk', makes: ['pottery:2', 'pottery:3', 'pottery:4', 'tile'], cost: { stone: 15, clay: 15 }, toll: 0.1, art: 'smithy' },
  joiner:    { cls: 'townsfolk', makes: ['furniture:2', 'furniture:3', 'furniture:4'], cost: { wood: 25 }, toll: 0.1, art: 'weaver' },
  glasshouse:{ cls: 'townsfolk', makes: ['glass:2', 'glass:3', 'glass:4'], cost: { stone: 20, clay: 10, wood: 10 }, toll: 0.1, art: 'smithy' },
  smithy:    { cls: 'townsfolk', makes: ['tools:2', 'tools:3', 'tools:4', 'lighting:2'], cost: { stone: 15, wood: 10, clay: 5 }, toll: 0.1, art: 'smithy' },
  brewhouse: { cls: 'peasant',   makes: ['drink:1'], cost: { wood: 20, stone: 5 }, toll: 0.1, art: 'tannery' },
  shrine:    { cls: 'peasant',   makes: [], cost: { wood: 15, stone: 15 }, toll: 0, art: 'weaver' },
  chandler:  { cls: 'wealthy',   makes: ['lighting:3', 'lighting:4'], cost: { wood: 15, stone: 5 }, toll: 0.1, art: 'tannery' },
};
// Works anyone may lay out from the start (gathering, no toll building).
export const WORKS = ['field', 'pasture', 'coppice', 'wood', 'quarry', 'claypit', 'mine', 'peatbank'];
// Works the headman pays for like a building (Dustin 2026-12-04: a quarry costs wood); the stuff is bought the same way.
export const WORK_COST = { quarry: { wood: 15 } };
export const costOf = type => BUILDINGS[type]?.cost || WORK_COST[type] || null;
// Kept in the code, not offered under the revamp.
export const HIDDEN = [];
export const TRADE_ONLY = ['clothing:4', 'meat:4'];   // silk and spices come by trade

const rank = c => CLASS_TIER[c] || 1;
// The classes living in the tribe (the highest one counts).
export function topClass(families) {
  let best = 'peasant';
  for (const f of families || []) if (rank(f.class) > rank(best)) best = f.class;
  return best;
}
// Buildings on offer: those whose class (or a higher one) lives in the tribe.
export function offered(families) {
  // Dustin 2026-12-04: every shop may be raised from the start, before there are townsfolk to want its wares
  return Object.keys(BUILDINGS);
}
export function whyLocked(type, families) {
  if (!costOf(type)) return 'No such building.';
  return null;
}

// What the materials would cost the headman, bought from the families' spare stock at market price.
// families: [{store}], price(key) in grain. Returns {grain, short: {kind: n}, from: [{f, key, q}]}.
export function quote(type, families, price, spareOf = (f, k) => Math.floor(f.store?.[k] || 0)) {
  const short = {}, from = [];
  let grain = 0;
  for (const [k, need] of Object.entries(costOf(type) || {})) {
    let n = need;
    for (const f of families) {
      if (n <= 0) break;
      const q = Math.min(n, spareOf(f, k));
      if (q > 0) { from.push({ f, key: k, q }); n -= q; grain += q * price(k); }
    }
    if (n > 0) short[k] = n;
  }
  return { grain: Math.ceil(grain), short, from };
}

// Buy and raise: the headman's grain goes to the sellers, the goods are used up. Returns null or the reason.
export function buyBuilding(type, families, treasury, price, spareOf) {
  const why = whyLocked(type, families);
  if (why) return why;
  const q = quote(type, families, price, spareOf);
  const shortK = Object.keys(q.short);
  if (shortK.length) return `The families are ${shortK.map(k => `${q.short[k]} ${k}`).join(' and ')} short.`;
  if ((treasury.grain || 0) < q.grain) return `It needs ${q.grain} grain to buy the stuff; the headman has ${Math.floor(treasury.grain || 0)}.`;
  treasury.grain -= q.grain;
  for (const { f, key, q: n } of q.from) {
    f.store[key] -= n;
    f.store['wheat:1'] = (f.store['wheat:1'] || 0) + Math.round(n * price(key));
  }
  return null;
}

// The toll: a share of what a family made at the headman's building goes to him.
export function takeToll(type, made, treasury) {
  const t = BUILDINGS[type]?.toll || 0, out = {};
  for (const [k, n] of Object.entries(made)) {
    const cut = n * t;
    if (cut > 0) { treasury.goods = treasury.goods || {}; treasury.goods[k] = (treasury.goods[k] || 0) + cut; }
    out[k] = n - cut;
  }
  return out;
}
// The granary: the headman's tax grain spoils at half the rate while one stands.
export const spoilX = buildings => (buildings || []).some(b => b.type === 'granary' && b.built !== false) ? 1 - BUILDINGS.granary.keeps : 1;

// The longhouse (Dustin 2026-12-04): the headman may raise one to roof families with no house of their own (up to
// `roofs` families). Living in it costs happiness; a family leaves once it can pay for a house of its own.
export const LONGHOUSE_GLOOM = 8;        // happiness lost while a family lives in a longhouse
export const OWN_HOUSE = { wood: 20 };   // what a family's own mud and wattle house takes
export const longhouseGloom = fam => fam.house === 'longhouse' ? -LONGHOUSE_GLOOM : 0;
// Room left in the headman's longhouses.
export function longhouseRoom(buildings, families) {
  const n = (buildings || []).filter(b => b.type === 'longhouse' && b.built !== false).length * BUILDINGS.longhouse.roofs;
  return n - (families || []).filter(f => f.house === 'longhouse').length;
}
// Each season: families in the longhouse that can afford a house build it and move out (paying with their own
// wood, or grain at market price). Returns the families that moved.
export function leaveLonghouse(families, price) {
  const moved = [];
  for (const f of families || []) {
    if (f.house !== 'longhouse') continue;
    let grain = 0, ok = true;
    for (const [k, n] of Object.entries(OWN_HOUSE)) {
      const lack = Math.max(0, n - (f.store[k] || 0));
      grain += lack * price(k);
    }
    const spare = (f.store['wheat:1'] || 0) - (f.size || 0) * 2;   // keeps two seasons of grain
    if (grain > spare) ok = false;
    if (!ok) continue;
    for (const [k, n] of Object.entries(OWN_HOUSE)) f.store[k] = Math.max(0, (f.store[k] || 0) - n);
    f.store['wheat:1'] -= Math.ceil(grain);
    f.house = 'own';
    moved.push(f);
  }
  return moved;
}
