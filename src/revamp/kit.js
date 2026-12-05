// The headman's weapons and armour (Dustin 2026-12-05): made by the tribe's smiths and hide-workers, bought with grain
// from his own store, worn down by blows, passed to his heir (kept on the tribe, state.kit, not on the man).
// No DOM: familypanel.js offers them, encounters.js reads damage and guard through the link (hook.js).
import { headmanFamily, has, give, take, shopTier } from './families.js';

// dmg: a blow's harm; guard: taken off each blow he takes. need(state) -> the family that makes it, or null.
const smith = (tier) => state => state.families.find(f => f.prof === 'forgesmith' && shopTier(f) >= tier) || null;
export const KIT = {
  club:   { slot: 'weapon', name: 'club',          dmg: 2, price: 0 },
  spear:  { slot: 'weapon', name: 'copper spear',  dmg: 3, price: 30, need: smith(2), who: 'a forge smith at the smithy' },
  sword:  { slot: 'weapon', name: 'iron sword',    dmg: 4, price: 80, need: smith(4), who: 'a master forge smith working iron' },
  none:   { slot: 'armour', name: 'no armour',     guard: 0, price: 0 },
  jerkin: { slot: 'armour', name: 'leather jerkin', guard: 1, price: 20, need: s => s.families.find(f => f.prof === 'tanner') || null, who: 'a family of hide-workers' },
  mail:   { slot: 'armour', name: 'iron mail',     guard: 2, price: 100, need: smith(4), who: 'a master forge smith working iron' },
};
export const WEAR = 0.04;   // a blow's wear on the piece that gave or took it: about 25 blows and it is spent

export const kitOf = state => (state.kit ||= { weapon: 'club', armour: 'none', ww: 0, aw: 0 });
export const damageOf = state => KIT[kitOf(state).weapon].dmg;
export const guardOf = state => KIT[kitOf(state).armour].guard;

// what may be bought now: each piece better than or the same as what he has (to replace a worn one)
export function kitOffers(state) {
  const k = kitOf(state), purse = headmanFamily(state) ? has(headmanFamily(state), 'wheat:1') : 0;
  return Object.entries(KIT).filter(([, p]) => p.price).map(([id, p]) => {
    const maker = p.need(state), cur = KIT[k[p.slot]], worn = k[p.slot] === id ? k[p.slot === 'weapon' ? 'ww' : 'aw'] : 0;
    const better = p.slot === 'weapon' ? p.dmg > cur.dmg : p.guard > cur.guard;
    const why = !maker ? `Needs ${p.who}` : !better && worn < 0.3 ? 'His own is still sound' : purse < p.price ? 'Not grain enough in your store' : null;
    return { id, ...p, maker, why, worn, show: better || k[p.slot] === id };
  }).filter(o => o.show);
}

export function buyKit(state, id) {
  const o = kitOffers(state).find(o => o.id === id), h = headmanFamily(state);
  if (!o || o.why !== null || !h) return false;
  take(h, 'wheat:1', o.price); give(o.maker, 'wheat:1', o.price);
  const k = kitOf(state); k[o.slot] = id; k[o.slot === 'weapon' ? 'ww' : 'aw'] = 0;
  return true;
}

// a blow given (weapon) or taken (armour): returns the piece's name if it broke (back to the club / none)
export function wearKit(state, slot) {
  const k = kitOf(state), w = slot === 'weapon' ? 'ww' : 'aw', base = slot === 'weapon' ? 'club' : 'none';
  if (k[slot] === base) return null;
  k[w] += WEAR;
  if (k[w] >= 1) { const was = KIT[k[slot]].name; k[slot] = base; k[w] = 0; return was; }
  return null;
}
export const wornWord = w => w < 0.3 ? 'sound' : w < 0.7 ? 'worn' : 'nearly spent';
