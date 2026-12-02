// Climate across the isles (Dustin 2026-12-01): the region's rain (from the west, a shadow east of the hills) and warmth
// (colder north and high up) set each site's weather. Wet country grows grass and thinner grain and has more cold, wet
// springs; dry country grows more grain but has dry summers; cold country burns more firewood and has a short season;
// the windy west turns windmills faster and keeps boats ashore in storms. No DOM; runs under node.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// The old map, and anything without a region: today's weather unchanged.
export const MILD = Object.freeze({ wet: 0, cold: 0, mild: 0, wind: 0, name: 'Mild', region: false });

// The weather of a region spot, averaged over R tiles of land about it.
export function climateAt(g, x, y, R = 3) {
  const W = g.W, H = g.H;
  let rain = 0, warm = 0, hh = 0, n = 0, sea = 0, all = 0;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const xx = x + dx, yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
    const i = yy * W + xx; all++;
    if (!g.land[i]) { sea++; continue; }
    rain += g.rain[i]; warm += g.warm[i]; hh += Math.max(0, g.h[i]); n++;
  }
  if (!n) return { ...MILD, region: true };
  rain /= n; warm /= n; hh /= n;
  const wet = clamp((rain - 0.53) / 0.3, -1, 1);          // -1 dry and sunny .. 1 wet
  const cold = clamp((0.74 - warm) / 0.4, 0, 1);           // 0 the lowland south .. 1 the far north and the tops
  const mild = clamp((warm - 0.74) / 0.12, 0, 1);          // the warm south burns a little less
  const west = clamp((0.6 - x / W) / 0.5, 0, 1), coast = Math.min(1, sea / Math.max(1, all) * 4);
  const wind = clamp(west * 0.7 + coast * 0.35 + hh * 0.8 - 0.1, 0, 1);
  const c = { wet: r2(wet), cold: r2(cold), mild: r2(mild), wind: r2(wind), rain: r2(rain), warm: r2(warm), region: true };
  c.name = climateName(c);
  return c;
}
const r2 = v => Math.round(v * 100) / 100;

export function climateOf(g, siteIndex) {
  const s = g.sites[siteIndex];
  return climateAt(g, s.x, s.y, 3);
}

export function climateName(c) {
  const w = [];
  if (c.cold > 0.6) w.push('cold'); else if (c.cold > 0.3) w.push('cool'); else if (c.mild > 0.5) w.push('warm');
  if (c.wet > 0.3) w.push('wet'); else if (c.wet < -0.3) w.push(w.length ? 'dry' : 'dry and sunny');
  if (c.wind > 0.5) w.push('windy');
  if (!w.length) return 'Mild';
  const t = w.length === 1 ? w[0] : w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1];
  return t[0].toUpperCase() + t.slice(1);
}

// How far into the cold north a place lies: 0 below cold 0.5 (cool country keeps its grain), 1 from cold 0.9.
export const northOf = c => clamp(((c && c.cold) || 0) - 0.5, 0, 0.4) / 0.4;

// What the climate does, as multipliers and odds (all 1 or today's odds on the old map).
export function climateX(c) {
  c = c || MILD;
  const wet = c.wet || 0, dry = Math.max(0, -wet), damp = Math.max(0, wet);
  const north = northOf(c);
  return {
    // rain thins grain; the far north barely ripens it (about four tenths: Dustin 2026-12-01, the north lives by herds and boats)
    grain: (wet > 0 ? 1 - 0.15 * wet : 1 + 0.1 * dry) * (1 - 0.6 * north),
    // in the cold, fish and mutton are wind-dried and milk made into butter and cheese: food keeps about twice as long
    keepCold: 0.5 * north,
    graze: wet > 0 ? 1 + 0.3 * wet : 1 + 0.2 * wet,       // rain grows grass
    heat: 1 + 0.3 * (c.cold || 0) - 0.1 * (c.mild || 0),  // warmth burnt in autumn and winter
    mill: 1 + 0.2 * (c.wind || 0),                         // the wind turns the sails
    wetSpring: 0.1 + 0.07 * damp,                          // a cold, wet spring (1 in 10 today, 1 in 6 in the wettest west)
    drySummer: 0.1 * dry,                                  // a dry year (1 in 10 in the driest east)
    storm: c.region ? 0.3 * (c.wind || 0) : 0,             // an autumn or winter season of gales: boats kept ashore
    wetAutumn: c.region ? 0.35 * damp : 0,                 // autumn rains: rivers run high
  };
}

// A few plain words on what the climate means, for the start screen and the Ledger.
export function climateLines(c) {
  if (!c || !c.region) return [];
  const out = [];
  if (c.wet > 0.25) out.push('Rain enough for good grass; grain grows thinner, and cold, wet springs come often.');
  else if (c.wet < -0.25) out.push('Dry and sunny: grain does well, but some summers the rain fails and the grass burns.');
  if (northOf(c) > 0.5) out.push('The far north: grain barely ripens, but herds and boats feed the folk, and food dried in the cold wind keeps.');
  else if (c.cold > 0.35) out.push('Long, cold winters eat firewood, and the growing season is short.');
  else if (c.mild > 0.5) out.push('Mild winters: the hearths need less wood.');
  if (c.wind > 0.5) out.push('The wind blows hard: mills turn well, but gales keep the boats in.');
  if (!out.length) out.push('Neither wet nor dry, neither warm nor cold.');
  return out;
}

// The weather where a way crosses high ground or a ford: how cold the pass is (0..1), how wet the ford country (0..1).
export function passCold(g, x, y) { return climateAt(g, x, y, 1).cold; }
export function fordWet(g, x, y) { return Math.max(0, climateAt(g, x, y, 1).wet); }
