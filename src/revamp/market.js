// The local market (revamp, no DOM): families trade from their own stores; there is no village store.
// Money is a ladder: grain (wheat:1) until the tribe reaches COIN_AT folk, then coin (store.coin).
import { parseKey, keyOf, wantsOf, ownTier, USE } from './goods.js';

export const COIN_AT = 600;
export const COIN_WHEAT = 10;               // a coin is worth 10 grain when coin comes in
export const KEEP = 2;                      // seasons of own use a family keeps before selling
export const TRADER_SHARE = 0.2;            // a trader keeps a fifth of what he carries
const TIER_X = [1, 1, 2.5, 6, 15];          // worth by tier
const BASE = { wheat: 1, fish: 0.8, clothing: 6, dairy: 1.2, meat: 1.5, pottery: 3, furniture: 8, glass: 10, tools: 6,
  lighting: 2, housing: 40, wood: 0.5, hides: 2, wool: 2, clay: 0.5, stone: 0.8, sand: 0.3, tile: 2, drink: 1.5, coin: COIN_WHEAT };
const DRIFT = 1 / 3, LOW = 0.4, HIGH = 3;   // food and the plainest goods: kept near their worth, so no one starves on a price
const WIDE_LOW = 0.1, WIDE_HIGH = 10;        // craft wares and raw stuff: a tenth to ten times their worth (Dustin 2026-12-04)
const narrow = key => { const { kind, tier } = parseKey(key); return ['wheat', 'dairy', 'meat', 'fish'].includes(kind) || tier === 1 || kind === 'wood'; };   // a price may run from a tenth of a good's worth to ten times it (Dustin 2026-12-04)
// a shop's wares are worth what goes into them plus the work (set by families.js, which knows the shops)
let craftWorth = null;
export function setCraftWorth(fn) { craftWorth = fn; }

const add = (f, k, n, fx) => fx?.give ? fx.give(f, k, n) : (f.store[k] = (f.store[k] || 0) + n);
const sub = (f, k, n, fx) => fx?.take ? fx.take(f, k, n) : (f.store[k] = (f.store[k] || 0) - n);

export function baseWorth(key) {
  if (key === 'coin') return COIN_WHEAT;
  const c = craftWorth && craftWorth(key);
  if (c) return c;
  const { kind, tier } = parseKey(key);
  return (BASE[kind] ?? 1) * TIER_X[tier || 1];
}
const folkOf = state => state.families.reduce((s, f) => s + (f.size || 0), 0);
export const moneyKey = state => (state.coinAge || folkOf(state) >= COIN_AT) ? 'coin' : 'wheat:1';

// What a family can spend, in grain worth.
function purse(f, money) {
  const q = f.store[money] || 0;
  return money === 'wheat:1' ? Math.max(0, q - (f.size || 0) * USE.wheat * KEEP) : q * COIN_WHEAT;
}
// What a family can spare of a good past its own needs.
function spare(f, key, money) {
  const { kind } = parseKey(key);
  const keep = key === money ? 0 : (f.size || 0) * (USE[kind] ?? 0) * KEEP;
  return Math.max(0, Math.floor((f.store[key] || 0) - keep));
}

export function makeMarket(state, fx) {
  state.prices = state.prices || {};
  const m = {
    price: key => state.prices[key] ?? baseWorth(key),
    forSale: {},
    affordable(f, key) {
      return (m.forSale[key] || 0) > 0 && purse(f, moneyKey(state)) >= m.price(key) * Math.max(1, (f.size || 1) * (USE[parseKey(key).kind] || 0.1));
    },
    settle: st => settle(st, m, fx),
  };
  return m;
}

// One season: list what each family spares, each family buys what it wants most (its own tier first,
// then one above when it can), prices drift toward wanted / offered.
export function settle(state, m, fx) {
  const fams = state.families, money = moneyKey(state);
  if (money === 'coin' && !state.coinAge) {             // coin comes in: grain past need is struck as coin
    state.coinAge = state.year ?? 0;
    for (const f of fams) {
      const c = Math.floor(purse(f, 'wheat:1') / 2 / COIN_WHEAT);
      if (c > 0) { sub(f, 'wheat:1', c * COIN_WHEAT, fx); add(f, 'coin', c, fx); }
    }
  }
  const offers = {};                                   // key -> [{f, q}]
  for (const f of fams) for (const key of Object.keys(f.store)) {
    if (key === 'coin') continue;
    const q = spare(f, key, money);
    if (q > 0) (offers[key] = offers[key] || []).push({ f, q });
  }
  m.forSale = {};
  for (const k in offers) m.forSale[k] = offers[k].reduce((s, o) => s + o.q, 0);
  const wanted = {}, sold = {};
  const unit = money === 'coin' ? COIN_WHEAT : 1;
  // the poorest buy first, so the basics reach everyone
  const order = [...fams].sort((a, b) => (a.wealth || 0) - (b.wealth || 0));
  for (const f of order) for (const kind of wantsOf(f.class)) {
    const need = Math.ceil((f.size || 0) * (USE[kind] || 0) * (kind === 'wheat' ? 0 : 1));
    if (!need) continue;
    const have = Object.entries(f.store).filter(([k]) => parseKey(k).kind === kind).reduce((s, [, q]) => s + q, 0);
    if (have >= need) continue;
    const own = ownTier(f.class, kind);
    for (const t of [own + 1, own, own - 1]) {
      const key = keyOf(kind, t);
      wanted[key] = (wanted[key] || 0) + (need - have);
      const list = offers[key];
      if (!list) continue;
      let n = need - have;
      for (const o of list) {
        if (o.f === f || o.q <= 0 || n <= 0) continue;
        const p = m.price(key) / unit;               // in money units
        const afford = Math.floor((money === 'coin' ? (f.store.coin || 0) : purse(f, money)) / p);
        const q = Math.min(n, o.q, afford);
        if (q <= 0) continue;
        sub(o.f, key, q, fx); add(f, key, q, fx);
        sub(f, money, q * p, fx); add(o.f, money, q * p, fx);
        o.q -= q; n -= q; sold[key] = (sold[key] || 0) + q;
      }
      if (n < need - have) break;
    }
  }
  for (const k in state.demand || {}) wanted[k] = (wanted[k] || 0) + state.demand[k];   // builders' and shops' asks
  state.demand = {};
  for (const key of new Set([...Object.keys(offers), ...Object.keys(wanted)])) {
    if (key === money) continue;
    const ratio = Math.min(narrow(key) ? HIGH : WIDE_HIGH, Math.max(narrow(key) ? LOW : WIDE_LOW, ((wanted[key] || 0) + 1) / ((m.forSale[key] || 0) + 1)));
    const target = baseWorth(key) * ratio, now = m.price(key);
    state.prices[key] = now + (target - now) * DRIFT;
  }
  state.lastMarket = { money, sold, wanted, forSale: { ...m.forSale } };
}

// Carrying: a run of `carriers` for `days` each way costs a day's food a carrier a day (grain),
// and the trader family keeps TRADER_SHARE of what comes back.
export const carryCost = (days, carriers) => Math.ceil(days * 2 * carriers);
export function tradeRun(trader, payer, goodsBack, days, carriers, fx) {
  const cost = carryCost(days, carriers);
  if ((payer.store['wheat:1'] || 0) < cost) return { ok: false, why: 'Not grain enough to feed the carriers.' };
  sub(payer, 'wheat:1', cost, fx);
  const got = {};
  for (const [k, q] of Object.entries(goodsBack)) {
    const cut = Math.floor(q * TRADER_SHARE);
    add(trader, k, cut, fx); add(payer, k, q - cut, fx); got[k] = q - cut;
  }
  return { ok: true, cost, got };
}
