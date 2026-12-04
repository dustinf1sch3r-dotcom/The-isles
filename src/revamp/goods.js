// Goods tiers, what each class wants, and happiness from goods (revamp, no DOM).
// Keys are "kind:tier" in each family's store; raw goods (wood, hides, wool, clay) have no tier.

export const TIERS = {
  wheat:    ['porridge', 'bread', 'pies', 'fine pastries'],
  clothing: ['hide', 'wool', 'finely woven', 'silk'],
  dairy:    ['milk', 'cheese'],
  meat:     ['home butchered', 'local butcher', 'professional butcher', 'finely spiced'],
  pottery:  ['wooden', 'clay', 'fine clay', 'artisan pottery'],
  furniture:['rough hewn', 'low quality', 'good quality', 'artisan furniture'],
  glass:    ['rough', 'good', 'fine', 'crystal'],
  tools:    ['wood and stone', 'copper', 'bronze', 'iron'],
  lighting: ['firelight', 'braziers', 'candle', 'oil lantern'],
  housing:  ['mud', 'wood', 'wood and stone', 'wood, stone and clay tile'],
};
// Goods that stand in for another kind (fish is eaten as meat).
export const STANDS_FOR = { fish: 'meat' };
export const BONUS = [0, 0, 10, 15, 20];        // by tier (1-4): happiness a tier is worth
export const MISSING = 10;                      // a kind not got at all costs this past its own tier
export const CLASSES = ['peasant', 'townsfolk', 'wealthy', 'noble'];
export const CLASS_TIER = { peasant: 1, townsfolk: 2, wealthy: 3, noble: 4 };
// Kinds of goods each class wants at all (peasants start with the basics; higher classes want everything).
const PEASANT = ['wheat', 'clothing', 'dairy', 'meat', 'pottery', 'tools', 'lighting', 'housing'];
export const WANTS = { peasant: PEASANT, townsfolk: Object.keys(TIERS), wealthy: Object.keys(TIERS), noble: Object.keys(TIERS) };
// How much a folk uses a season (wheat is food, the rest wears).
export const USE = { wheat: 1, clothing: 0.125, dairy: 0.25, meat: 0.25, pottery: 0.05, furniture: 0.03,
  glass: 0.02, tools: 0.1, lighting: 0.1, housing: 0, drink: 0.25 };   // drink: ale, a need of its own (rule.js), not a goods tier

export const keyOf = (kind, tier) => tier ? `${kind}:${tier}` : kind;
export function parseKey(key) {
  const [k, t] = key.split(':');
  return { kind: STANDS_FOR[k] || k, tier: t ? +t : 0 };
}
export const topTier = kind => TIERS[kind].length;
// The tier a class wants of a kind (dairy tops out at cheese).
export const ownTier = (cls, kind) => Math.min(CLASS_TIER[cls] || 1, topTier(kind));
export const wantsOf = cls => WANTS[cls] || PEASANT;

// Best tier of a kind this family can get: in its own store, or for sale in the market at a price it can pay.
export function bestTier(fam, kind, market) {
  let best = 0;
  for (const [key, q] of Object.entries(fam.store || {})) {
    if (q <= 0) continue;
    const p = parseKey(key);
    if (p.kind === kind && p.tier > best) best = p.tier;
  }
  if (market) for (let t = topTier(kind); t > best; t--) {
    if (market.affordable(fam, keyOf(kind, t))) { best = t; break; }
  }
  return best;
}

// Happiness (points, about -30..+20) a family takes from goods: a tier above its own adds, below its own takes away.
export function happinessFromGoods(fam, market) {
  const kinds = wantsOf(fam.class);
  let sum = 0;
  const why = {};
  for (const kind of kinds) {
    const own = ownTier(fam.class, kind), got = bestTier(fam, kind, market);
    const d = got ? BONUS[got] - BONUS[own] : -(BONUS[own] + MISSING);
    why[kind] = { own, got, d };
    sum += d;
  }
  fam.goodsWhy = why;
  return sum / kinds.length;
}
