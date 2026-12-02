// Founding daughter villages (roadmap phase 4; Dustin 2026-12-02, yes to all ten picks). The player sends a party of
// folk and goods from home to an empty site or a ruin on known land; it walks there over a season and founds a village,
// which then runs itself on the rough sim under its own reeve, by one standing order. Its bond with home rises with
// trade, help and gifts and falls with neglect and heavy sending; a daughter left distant for two years breaks away.
// No DOM; runs under node. sim.js imports this file through trade.js: never use a sim.js import at the top level here.
import { NEED, PLOT_TILES, SEED_PER_FIELD, CLOTH_WEAR, SEASONS, GOODS, folkOf, roomOf } from './sim.js';
import { roughFolk } from './rough.js';
import { wayAt, settleParty, freePlaces, regionFor, placeOf, placeKey, daysWords, seaHome } from './villages.js';
import { seenMask } from './knowledge.js';
import { spareOf, BASE } from './trade.js';
import { W as RW } from './region/gen.js';

export const FOUND_DAYS = 9;        // the furthest a party of ours goes (villages keep to 5)
export const HOME_KEEPS = 60;       // folk home keeps after a party leaves
export const PARTY_MIN = 15, PARTY_MAX = 40, PARTY_START = 25;
export const ORDERS = ['grow', 'surplus', 'settlers', 'hold'];
export const ORDER_WORDS = { grow: 'Grow', surplus: 'Send surplus home', settlers: 'Take settlers', hold: 'Hold' };
export const ORDER_ABOUT = {
  grow: 'Keep all it makes and grow.',
  surplus: 'Each autumn a share of what it has plenty of comes home.',
  settlers: 'When home is crowded, some of our folk move there each winter.',
  hold: 'Keep to itself: no trade with other villages.',
};
export const LEANS = ['careful', 'hearty', 'builder', 'crafty'];
export const LEAN_SHORT = { careful: 'Careful', hearty: 'Open-handed', builder: 'Builder', crafty: 'Crafty' };
export const LEAN_ABOUT = { careful: 'careful, keeps the fields first', hearty: 'open-handed, keeps beasts and sends gladly', builder: 'a builder, fells and quarries', crafty: 'fond of the crafts' };
// a reeve's leaning, as a change to the village's share of hands (rough.js leaning)
const LEAN_HANDS = { careful: { fields: 0.1 }, hearty: { herd: 0.08 }, builder: { wood: 0.08, quarry: 0.08 }, crafty: { crafts: 0.12 } };
export const BOND_START = 80;
const BOND_DRIFT = 4;               // lost a year with no contact
const BOND_RUN = 6, BOND_HELP = 12, BOND_REFUSE = 10, BOND_NEW_REEVE = 10, BOND_SETTLERS = 2;
const SURPLUS_SHARE = 0.3;          // of a good's spare that goes home under 'Send surplus home' (open-handed: 0.4)
const PARTY_BANDS = [3, 5, 12, 4, 1];   // the mix of a party of 25 (as villages.js)
const GIFTS = { grain: 20, tools: 5, wood: 20, clothing: 10 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const bondWord = b => b >= 70 ? 'close' : b >= 45 ? 'warm' : b >= 20 ? 'cool' : 'distant';
export const isDistant = nb => !!nb.daughter && nb.daughter.bond < 20;
export const daughtersOf = state => (state.neighbours || []).filter(n => n.daughter && !n.dead);
export const partiesOf = state => state.parties || [];
const now = state => state.year * 4 + state.season;
const needIn = bands => bands.reduce((a, n, i) => a + n * NEED[i], 0);

// --- where: a tap on known land near an empty site, or on a ruin ---
// The free place nearest a region tile (within 2 tiles), or null.
export function placeNear(state, world, x, y) {
  const g = regionFor(world); if (!g) return null;
  let best = null, bd = 2.5;
  for (const c of freePlaces(g, state)) { const d = Math.hypot(c.p.x - x, c.p.y - y); if (d < bd) { bd = d; best = c; } }
  return best;
}
// The empty places (not ruins) on land we know, for the living map's labels.
export function freeKnown(state, world, mask) {
  const g = regionFor(world); if (!g || !state.living) return [];
  return freePlaces(g, state).filter(c => !c.ruin && (!mask || mask[c.p.y * RW + c.p.x])).map(c => ({ ...c, key: placeKey(c.P) }));
}
// What the land of a place could hold, and its plenty and short (from its region profile).
export function landWords(g, P) {
  const p = placeOf(g, P);
  return { name: p.name, folk: p.folk || 0, plenty: (p.plenty || []).slice(), short: (p.short || []).slice(), kind: p.kind };
}

// Can a party go there? { ok, why, days, by, land, P, ruin }
export function foundPlan(state, world, P, n = PARTY_START) {
  const g = regionFor(world), st = state.settlements[0];
  if (!g || !state.living) return { ok: false, why: 'There is no land beyond ours to settle.' };
  if (st.kind === 'band') return { ok: false, why: 'A wandering band sends no one out until it settles.' };
  const c = freePlaces(g, state).find(q => placeKey(q.P) === placeKey(P));
  if (!c) return { ok: false, why: 'Someone already lives there, or a party is on its way.' };
  const mask = seenMask(state);
  if (mask && !mask[c.p.y * RW + c.p.x]) return { ok: false, why: 'No one knows that land. Send a scout first.' };
  const w = wayAt(g, { site: world.site }, P, seaHome(world));
  const land = landWords(g, P);
  if (!w) return { ok: false, why: 'There is no way there from us.', land, ruin: c.ruin, P };
  if (w.days > FOUND_DAYS) return { ok: false, why: `It lies ${daysWords(w.days)} ${w.by === 'sea' ? 'sail' : 'walk'} away, too far to hold.`, land, days: w.days, by: w.by, ruin: c.ruin, P };
  const most = folkOf(st) - HOME_KEEPS;
  if (most < PARTY_MIN) return { ok: false, why: `Home must keep ${HOME_KEEPS} folk. We are too few to send ${PARTY_MIN}.`, land, days: w.days, by: w.by, ruin: c.ruin, P };
  return { ok: true, days: w.days, by: w.by, land, ruin: c.ruin, P, most: Math.min(PARTY_MAX, most) };
}

// Who goes and what the reeve packs for n folk (plus extra grain and tools the player adds).
export function packFor(state, n, extra = {}) {
  const st = state.settlements[0], b = st.bands, S = st.store;
  const bands = PARTY_BANDS.map((k, i) => Math.min(Math.round(k * n / 25), Math.max(0, b[i] - (i === 2 ? 6 : 1))));
  // round up or down to n with the grown
  const short = n - bands.reduce((a, k) => a + k, 0);
  bands[2] = clamp(bands[2] + short, 0, Math.max(0, b[2] - 6));
  const store = {}, take = (k, want) => { const t = Math.max(0, Math.min(S[k] || 0, want)); if (t > 0) store[k] = (store[k] || 0) + t; return t; };
  // half a year of food (perishables first), seed for two fields, wood for shelters, a tool a grown hand, some clothing
  let food = needIn(bands) * 2;
  for (const k of ['fish', 'meat', 'grain']) food -= take(k, Math.min(food, (S[k] || 0) * 0.5));
  take('grain', Math.min((S.grain || 0) * 0.5 - (store.grain || 0), 2 * PLOT_TILES * SEED_PER_FIELD));
  take('wood', Math.min(40, (S.wood || 0) * 0.3));
  let tools = bands[2] + bands[3];
  for (const k of ['tools', 'coppertools', 'irontools']) tools -= take(k, Math.min(tools, (S[k] || 0) * 0.5));
  take('clothing', Math.min(n * CLOTH_WEAR * 4, (S.clothing || 0) * 0.3));
  take('hides', Math.min(5, (S.hides || 0) * 0.3));
  // what the player adds (only from what is left)
  if (extra.grain) take('grain', Math.min(extra.grain, (S.grain || 0) - (store.grain || 0)));
  if (extra.tools) take('tools', Math.min(extra.tools, (S.tools || 0) - (store.tools || 0)));
  for (const k in store) store[k] = Math.floor(store[k]);
  const herd = Math.floor((st.herd || 0) * 0.1);
  const flock = (st.pastures || []).reduce((a, p) => a + Math.floor((p.flock || 0) * 0.1), 0);
  // what home is left with: seasons of food for the folk who stay
  const left = GOODS.reduce((a, k) => a + Math.max(0, (S[k] || 0) - (store[k] || 0)), 0);
  const stay = b.map((k, i) => k - bands[i]);
  const homeSeasons = Math.floor(left / Math.max(1, needIn(stay)));
  return { bands, store, herd, flock, folk: bands.reduce((a, k) => a + k, 0), homeSeasons };
}

// Two or three reeves to choose from, each with a leaning (the same for the same party).
export function reeveChoices(state) {
  const k = (state.year * 7 + (state.parties || []).length * 3 + daughtersOf(state).length * 5) % LEANS.length;
  return [LEANS[k], LEANS[(k + 1) % 4], LEANS[(k + 2) % 4]];
}

// The party sets out: folk and goods leave home now; it founds the village at the turn of the next season.
export function sendFounders(state, world, P, n, extra, lean) {
  const plan = foundPlan(state, world, P, n);
  if (!plan.ok) return plan;
  n = clamp(Math.round(n), PARTY_MIN, plan.most);
  const st = state.settlements[0], pack = packFor(state, n, extra);
  pack.bands.forEach((k, i) => { st.bands[i] -= k; });
  for (const k in pack.store) st.store[k] -= pack.store[k];
  st.herd = Math.max(0, (st.herd || 0) - pack.herd);
  for (const p of st.pastures || []) p.flock = Math.max(0, (p.flock || 0) - Math.floor((p.flock || 0) * 0.1));
  // a winter road costs a few
  let lost = 0;
  if (state.season === 3) for (const i of [1, 2, 4]) { const d = Math.round(pack.bands[i] * 0.08); pack.bands[i] -= d; lost += d; }
  const party = { to: P, ruin: plan.ruin ? plan.ruin.id : null, name: plan.land.name, bands: pack.bands, store: pack.store, herd: pack.herd,
    flock: pack.flock, lean: LEANS.includes(lean) ? lean : 'careful', left: now(state), days: plan.days, by: plan.by, lost };
  (state.parties = state.parties || []).push(party);
  return { ok: true, party };
}

// --- each season (trade.js stepNeighbours, after stepWorld) ---
export function stepDaughters(state, world, say) {
  const g = regionFor(world);
  if (!g || !state.living) return;
  const when = `${SEASONS[state.season]}, year ${state.year}`;
  // parties arrive at the turn of the season after they left, and found the village
  for (const p of (state.parties || []).slice()) {
    if (now(state) < p.left) continue;   // sent this season: they walk it, and found the village as the next begins
    state.parties.splice(state.parties.indexOf(p), 1);
    const ruin = p.ruin != null ? state.neighbours.find(n => n.id === p.ruin && n.dead) : null;
    const party = { bands: p.bands, store: p.store, acres: 2, herd: p.herd, flock: p.flock, houses: 5, from: 0 };
    const nb = settleParty(g, state, world, p.to, ruin, party);
    for (const [k, d] of Object.entries(LEAN_HANDS[p.lean] || {})) nb.leaning[k] = (nb.leaning[k] || 0) + d;
    nb.daughter = { year: state.year, bond: BOND_START, order: 'grow', lean: p.lean, low: 0, sent: {}, contact: state.year };
    const line = ruin ? `Our folk have settled the ruins of ${nb.name}. Smoke rises there again.` : `Our folk have founded ${nb.name}, ${daysWords(p.days)} ${p.by === 'sea' ? 'sail' : 'walk'} from home.`;
    say(`${when}. ${line}${p.lost ? ` The winter road cost ${p.lost}.` : ''}`);
    note(state, line);
  }
  const st = state.settlements[0];
  for (const nb of daughtersOf(state)) {
    const D = nb.daughter;
    // Send surplus home: each autumn, after the harvest, a share of what it has plenty of (kin carry it: nothing lost)
    if (state.season === 2 && D.order === 'surplus' && !isDistant(nb) && st) {
      const share = D.lean === 'hearty' ? 0.4 : SURPLUS_SHARE;
      let worthSent = 0; D.sent = {};
      for (const k of Object.keys(nb.store)) {
        if (k === 'milk' || k === 'wild') continue;
        const n = Math.floor(spareOf(nb, k) * share);
        if (n < 3) continue;
        nb.store[k] -= n; st.store[k] = (st.store[k] || 0) + n; D.sent[k] = n; worthSent += n * (BASE[k] || 1);
        const y = st.year; y.tradeIn = y.tradeIn || {}; y.tradeIn[k] = (y.tradeIn[k] || 0) + n;
      }
      D.sentWorth = worthSent;   // their giving, not our care: no contact
    }
    // Take settlers: each winter, while home is crowded and the daughter well fed
    if (state.season === 3 && D.order === 'settlers' && !isDistant(nb) && st && folkOf(st) > roomOf(st) * 0.95 && nb.last.fed >= 0.97 && (nb.acresMax == null || nb.acres < nb.acresMax)) {
      const b = st.bands, kids = Math.min(4, Math.round(b[1] * 0.05)), grown = Math.min(10, Math.round(b[2] * 0.06));
      if (grown >= 2 && folkOf(st) - kids - grown >= HOME_KEEPS) {
        b[1] -= kids; b[2] -= grown; nb.bands[1] += kids; nb.bands[2] += grown;
        nb.houses = (nb.houses || 0) + Math.ceil((kids + grown) / 5);
        D.contact = state.year; D.bond = clamp(D.bond + BOND_SETTLERS, 0, 100);
        D.settled = (D.settled || 0) + kids + grown;
        note(state, `${kids + grown} of our folk moved to ${nb.name}.`);
      }
    }
    // the bond, at the year's end
    if (state.season === 3) {
      let d = 0;
      if (nb.ranYear === state.year) { d += BOND_RUN; D.contact = state.year; }
      if (D.contact !== state.year) d -= D.lean === 'hearty' ? BOND_DRIFT - 1 : BOND_DRIFT;
      if (D.order === 'surplus' && !isDistant(nb)) d -= Math.min(6, 1 + (D.sentWorth || 0) / 60);
      D.bond = clamp(D.bond + d, 0, 100);
      D.low = D.bond < 20 ? (D.low || 0) + 1 : 0;
      if (D.low >= 2) {
        nb.brokeAway = { year: state.year, founded: D.year };
        delete nb.daughter;
        const line = `${nb.name} no longer looks to us. Its folk say they owe us nothing now.`;
        say(`${when}. ${line}`); note(state, line);
      }
    }
  }
}
function note(state, text) {
  const n = state.news || (state.news = []);
  n.push({ year: state.year, season: state.season, text, ids: [] });
  if (n.length > 80) n.splice(0, n.length - 80);
}

// --- the player's hand on a daughter ---
export function setOrder(state, id, order) {
  const nb = daughtersOf(state).find(n => n.id === id);
  if (!nb || !ORDERS.includes(order)) return false;
  nb.daughter.order = order; return true;
}
// Goods sent as a gift: the bond rises by their worth.
export function giftTo(state, id, good) {
  const nb = daughtersOf(state).find(n => n.id === id), st = state.settlements[0];
  const n = Math.min(GIFTS[good] || 0, Math.floor(st.store[good] || 0));
  if (!nb || n <= 0) return 0;
  st.store[good] -= n; nb.store[good] = (nb.store[good] || 0) + n;
  nb.daughter.bond = clamp(nb.daughter.bond + Math.min(8, n * (BASE[good] || 1) / 6), 0, 100);
  nb.daughter.contact = state.year;
  return n;
}
export const giftGoods = () => Object.keys(GIFTS);
export const giftSize = good => GIFTS[good] || 0;
// A new reeve: his leaning changes the hands; the folk resent it a little.
export function newReeve(state, id, lean) {
  const nb = daughtersOf(state).find(n => n.id === id);
  if (!nb || !LEANS.includes(lean) || lean === nb.daughter.lean) return false;
  for (const [k, d] of Object.entries(LEAN_HANDS[nb.daughter.lean] || {})) nb.leaning[k] = Math.max(0, (nb.leaning[k] || 0) - d);
  for (const [k, d] of Object.entries(LEAN_HANDS[lean] || {})) nb.leaning[k] = (nb.leaning[k] || 0) + d;
  nb.daughter.lean = lean;
  nb.daughter.bond = clamp(nb.daughter.bond - BOND_NEW_REEVE, 0, 100);
  return true;
}
// Help in a hunger year (trade.js answerAsk): given, the bond rises; refused, it falls.
export function helpedDaughter(state, nb, gave) {
  if (!nb || !nb.daughter) return;
  nb.daughter.bond = clamp(nb.daughter.bond + (gave ? BOND_HELP : -BOND_REFUSE), 0, 100);
  if (gave) nb.daughter.contact = state.year;
}

// The reeve's word on founding: when home is crowded or out of land, he says so (only the player sends).
export function foundingAdvice(state) {
  const st = state.settlements[0];
  if (!st || st.kind === 'band' || !state.living) return null;
  const folk = folkOf(st);
  if (folk - HOME_KEEPS < PARTY_MIN) return null;
  if (folk > roomOf(st) * 0.95) return 'We are crowded. A party could found a daughter village on good land nearby (M, then tap an empty place).';
  if (st.lastYear && st.lastYear.fed != null && st.lastYear.fed < 0.95 && folk > 120) return 'The land round home is filling up. A daughter village would ease it (M, then tap an empty place).';
  return null;
}
