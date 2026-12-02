// What the player knows of the world (Dustin 2026-12-02): the land near home and along the way to the first neighbour,
// what scouts have seen, word from villages we trade with and from pedlars. Everything else is fog. No DOM; runs under node.
// Old-map games (no region) have no knowledge model: everything is known and every call is a safe no-op.
// sim.js imports this file through trade.js: never use a sim.js import at the top level here.
import { regionOf } from './homeland.js';
import { W, H, DEPOSIT_KINDS as RDK } from './region/gen.js';
import { footPath, wayBetween, spareWays } from './region/ways.js';
import { wayAt, tradedWith } from './villages.js';
import { roughFolk } from './rough.js';
import { plentyShort } from './trade.js';
import { makeRng } from './rand.js';

export const NEAR = 20, SIDE = 5, SCOUTS_MAX = 3;
const SCOUT_SIGHT = 8;       // tiles seen round the scout's goal
const PEDLAR_ODDS = 1 / 3;   // a pedlar comes about once in three years (Dustin's pick)
const PEDLAR_REACH = 60;     // region tiles: a pedlar tells of villages on his rounds, not of the far end of the isles
const SEASON_WORDS = ['spring', 'summer', 'autumn', 'winter'];

const regionFor = world => world && world.regionSeed != null && world.site != null ? regionOf(world.regionSeed) : null;
const homeOf = (g, world) => g.sites[world.site];
const numW = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] || String(n);

// --- the seen bitset, kept in state as base64 ---
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function toB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = i + 1 < bytes.length ? bytes[i + 1] : 0, c = i + 2 < bytes.length ? bytes[i + 2] : 0, n = (a << 16) | (b << 8) | c;
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return s;
}
function fromB64(s, len) {
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const v = k => s[i + k] === '=' || s[i + k] === undefined ? 0 : B64.indexOf(s[i + k]);
    const n = (v(0) << 18) | (v(1) << 12) | (v(2) << 6) | v(3);
    if (o < len) out[o++] = (n >> 16) & 255; if (o < len) out[o++] = (n >> 8) & 255; if (o < len) out[o++] = n & 255;
  }
  return out;
}
const BYTES = Math.ceil(W * H / 8);
// the working copy of the bits, per state (not saved: rebuilt from the string)
const work = new WeakMap();
function bitsOf(K) {
  let w = work.get(K);
  if (!w || w.str !== K.seen) { w = { str: K.seen, bits: fromB64(K.seen, BYTES) }; work.set(K, w); }
  return w.bits;
}
function seeDisc(K, bits, cx, cy, r) {
  let n = 0;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, Math.ceil(cx + r)); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r) continue;
      const i = y * W + x;
      if (!(bits[i >> 3] & (1 << (i & 7)))) { bits[i >> 3] |= 1 << (i & 7); n++; }
    }
  return n;
}
function commit(K, bits) { K.seen = toB64(bits); work.set(K, { str: K.seen, bits }); K.rev++; }
const seenAt = (bits, x, y) => { const i = y * W + x; return x >= 0 && y >= 0 && x < W && y < H && !!(bits[i >> 3] & (1 << (i & 7))); };

// --- villages ---
const liveOf = (state, world, g, nb) => {
  const h = homeOf(g, world);
  return Math.hypot(nb.x - h.x, nb.y - h.y) <= NEAR || tradedWith(state, nb.id);
};
function snapOf(nb) {
  const ps = nb.dead ? { plenty: [], short: [] } : plentyShort(nb);
  return { name: nb.name, kind: nb.kind, dead: !!nb.dead, folk: nb.dead ? 0 : roughFolk(nb), houses: nb.houses || 0, acres: Math.round(nb.acres || 0),
    herd: Math.round(nb.herd || 0), flock: Math.round(nb.flock || 0), fishing: nb.kind === 'fish' || (nb.leaning && nb.leaning.boats > 0.2) || false,
    plenty: ps.plenty, short: ps.short };
}
function learn(state, nb, how, snap = null) {
  const K = state.known;
  K.vill[nb.id] = { year: state.year, how, snap: snap || snapOf(nb) };
  K.rev++;
}
function seeVillages(state, bits, how) {
  const got = [];
  for (const nb of state.neighbours || []) if (nb.x != null && seenAt(bits, nb.x, nb.y)) { learn(state, nb, how); got.push(nb); }
  return got;
}

function liveSet(state, world, g) {
  const live = {};
  for (const nb of state.neighbours || []) if (nb.x != null && liveOf(state, world, g, nb)) live[nb.id] = 1;
  return live;
}
// Creates state.known for region games (new ones and old saves).
export function knowInit(state, world) {
  const g = regionFor(world);
  if (!g || state.known) return;
  const K = state.known = { rev: 1, seen: '', vill: {}, scouts: [], pedlar: 0 };
  const bits = new Uint8Array(BYTES), h = homeOf(g, world);
  seeDisc(K, bits, h.x, h.y, NEAR);
  const nb1 = (state.neighbours || []).find(n => n.id === 1);
  if (nb1 && nb1.x != null) {
    const w = wayPts(g, world, nb1);
    for (const [x, y] of w) seeDisc(K, bits, x, y, SIDE);
    seeDisc(K, bits, nb1.x, nb1.y, SIDE);
  }
  commit(K, bits);
  seeVillages(state, bits, 'seen');
  if (nb1) learn(state, nb1, 'seen');
  K.live = liveSet(state, world, g);
}
function wayPts(g, world, nb) {
  const H0 = { site: world.site }, B = nb.site != null ? { site: nb.site } : { spare: nb.spare };
  if (!wayAt(g, H0, B)) return [];
  // the raw way, for its points
  return rawWay(g, world.site, B) || [];
}
function rawWay(g, site, B) {
  if (B.site != null) { const w = wayBetween(g, site, B.site, true); return w && w.pts; }
  const hit = (spareWays(g, B.spare) || []).find(q => q.to.site === site);
  return hit && hit.pts;
}

// --- reads ---
export function knownRev(state) { return state.known ? state.known.rev : 0; }
const masks = new WeakMap();
export function seenMask(state) {
  const K = state.known;
  if (!K) return null;
  const m = masks.get(K);
  if (m && m.rev === K.rev) return m.mask;
  const bits = bitsOf(K), mask = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) mask[i] = (bits[i >> 3] >> (i & 7)) & 1;
  masks.set(K, { rev: K.rev, mask });
  return mask;
}
// What we know of a village: null if nothing; live ones from current values, the rest as last seen or heard.
export function knownOf(state, nb) {
  if (!nb) return null;
  const K = state.known;
  const now = () => ({ live: true, year: state.year, how: 'live', ...snapOf(nb) });
  if (!K) return now();
  if (K.live && K.live[nb.id]) return now();
  const k = K.vill[nb.id];
  if (!k) return null;
  return { live: false, year: k.year, how: k.how, ...k.snap };
}
export const isKnown = (state, nb) => !state.known || !!(state.known.live && state.known.live[nb.id]) || !!state.known.vill[nb.id];

export function depositsSeen(state, world) {
  const g = regionFor(world);
  if (!g) return [];
  const mask = seenMask(state), out = [];
  for (let i = 0; i < W * H; i++) if (g.deposit[i] && mask[i] && RDK[g.deposit[i]]) out.push({ x: i % W, y: (i / W) | 0, kind: RDK[g.deposit[i]] });
  return out;
}

// --- scouts ---
export function scoutPlan(state, world, x, y) {
  const g = regionFor(world), K = state.known;
  if (!g || !K) return { ok: false, why: 'There is no land beyond to scout.' };
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= W || y >= H) return { ok: false, why: 'No way on foot to there.' };
  if (seenAt(bitsOf(K), x, y)) return { ok: false, why: 'We know that land already.' };
  if (K.scouts.length >= SCOUTS_MAX) return { ok: false, why: 'Three scouts are out already.' };
  const st = state.settlements && state.settlements[0];
  if (!st || (st.bands[2] || 0) - (st.away || 0) < 4) return { ok: false, why: 'No grown hand to spare.' };
  const h = homeOf(g, world), p = footPath(g, [h.x, h.y], [x, y]);
  if (p.why === 'far') return { ok: false, why: "Too far: more than two weeks' walk." };
  if (p.why) return { ok: false, why: 'No way on foot to there.' };
  return { ok: true, why: null, days: p.days, pts: p.pts, end: p.end };
}
export function sendScout(state, world, x, y) {
  const plan = scoutPlan(state, world, x, y);
  if (!plan.ok) return plan;
  const st = state.settlements[0];
  st.away = (st.away || 0) + 1;
  state.known.scouts.push({ x: plan.end[0], y: plan.end[1], pts: plan.pts, days: plan.days, year: state.year, season: state.season });
  state.known.rev++;
  return plan;
}
export function scoutsOut(state) { return state.known ? state.known.scouts.slice() : []; }

const nameList = ns => ns.length <= 1 ? ns.join('') : ns.slice(0, -1).join(', ') + ' and ' + ns[ns.length - 1];
function dirWord(h, x, y) {
  const a = Math.atan2(y - h.y, x - h.x) * 180 / Math.PI;   // y grows south
  return ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][((Math.round(a / 45) % 8) + 8) % 8];
}
const DEP_WORDS = { copper: 'copper', ironrock: 'iron in the rock', bogiron: 'bog iron', clay: 'clay', salt: 'salt', peat: 'peat' };

// --- once a season, after stepWorld ---
export function stepKnowledge(state, world, say) {
  const g = regionFor(world), K = state.known;
  if (!g || !K) return;
  const h = homeOf(g, world), when = `${SEASON_WORDS[state.season][0].toUpperCase() + SEASON_WORDS[state.season].slice(1)}, year ${state.year}`;
  // who is live: near home, or traded with (kept so knownOf needs no world)
  const live = liveSet(state, world, g);
  if (JSON.stringify(live) !== JSON.stringify(K.live || {})) {
    // a village that drops out of sight (no more trade) is remembered as it was last
    for (const id of Object.keys(K.live || {})) if (!live[id]) { const nb = (state.neighbours || []).find(n => n.id === +id); if (nb) learn(state, nb, 'seen'); }
    K.live = live; K.rev++;
  }
  // scouts sent this season come home at its end
  const now = state.year * 4 + state.season;
  const back = K.scouts.filter(s => s.year * 4 + s.season <= now);
  if (back.length) {
    const bits = bitsOf(K).slice();
    K.scouts = K.scouts.filter(s => !back.includes(s));
    for (const s of back) {
      const p = footPath(g, [h.x, h.y], [s.x, s.y]);
      const before = new Set(depositsAt(g, bits)), was = new Set((state.neighbours || []).filter(nb => nb.x != null && seenAt(bits, nb.x, nb.y)).map(nb => nb.id));
      if (p.cells) for (const i of p.cells) seeDisc(K, bits, i % W, (i / W) | 0, SIDE);
      seeDisc(K, bits, s.x, s.y, SCOUT_SIGHT);
      commit(K, bits);
      const got = seeVillages(state, bits, 'seen').filter(nb => !was.has(nb.id));
      const found = [...new Set(depositsAt(g, bits).filter(k => !before.has(k)).map(k => RDK[g.deposit[k]]))].filter(k => DEP_WORDS[k]);
      const vs = got.filter(n => !n.dead).map(n => n.name), rs = got.filter(n => n.dead).map(n => n.name);
      const bits2 = [];
      if (vs.length) bits2.push(`${vs.length === 1 ? 'a village' : numW(vs.length) + ' villages'}, ${nameList(vs)}`);
      if (rs.length) bits2.push(`the ruins of ${nameList(rs)}`);
      if (found.length) bits2.push(nameList(found.map(k => DEP_WORDS[k])) + ' in the land');
      const text = `Our scout is back from the ${dirWord(h, s.x, s.y)}: ${bits2.length ? bits2.join('; and ') : 'empty land, and no one living there'}.`;
      note(state, text, got.map(n => n.id), say, when);
    }
    const st = state.settlements[0]; if (st) st.away = 0;
  }
  // winter: villages we trade with tell of the villages they deal with
  if (state.season === 3) {
    const byId = new Map((state.neighbours || []).map(n => [n.id, n]));
    for (const nb of state.neighbours || []) {
      if (nb.dead || !tradedWith(state, nb.id)) continue;
      for (const l of nb.links || []) { const o = byId.get(l.id); if (o && !live[o.id]) learn(state, o, 'trade'); }
    }
  }
  // autumn: now and then a pedlar comes through
  if (state.season === 2) {
    const rng = makeRng(((state.seed || 0) * 7919 + state.year * 104729 + 17) >>> 0);
    if (rng.chance(PEDLAR_ODDS)) {
      const cands = (state.neighbours || []).filter(n => !live[n.id] && n.x != null && Math.hypot(n.x - h.x, n.y - h.y) <= PEDLAR_REACH)
        .map(n => ({ n, age: K.vill[n.id] ? state.year - K.vill[n.id].year : 999, r: rng() }))
        .sort((a, b) => b.age - a.age || a.r - b.r);
      const k = Math.min(cands.length, rng.int(1, 2)), told = [];
      for (const c of cands.slice(0, k)) {
        const snap = snapOf(c.n);
        if (rng.chance(0.25)) {
          if (!snap.dead && rng.chance(0.3)) Object.assign(snap, { dead: true, folk: 0, plenty: [], short: [] });
          else if (!snap.dead) { const f = rng.chance(0.5) ? 0.5 : 1.5; snap.folk = Math.round(snap.folk * f); snap.houses = Math.round(snap.houses * f); }
        }
        learn(state, c.n, 'word', snap);
        told.push(c.n);
      }
      if (told.length) note(state, `A pedlar came through with word of ${nameList(told.map(n => n.name))}.`, told.map(n => n.id), say, when, true);
    }
  }
}
function depositsAt(g, bits) {
  const out = [];
  for (let i = 0; i < W * H; i++) if (g.deposit[i] && (bits[i >> 3] & (1 << (i & 7)))) out.push(i);
  return out;
}
function note(state, text, ids, say, when) {
  const n = state.news || (state.news = []);
  n.push({ year: state.year, season: state.season, text, ids });
  if (n.length > 80) n.splice(0, n.length - 80);
  say(`${when}. ${text}`);
}
