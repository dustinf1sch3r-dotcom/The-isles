// The village's voices, its reeve and the happenings (roadmap phase 3, design review 2026-12-01).
// A ruler, not a foreman: the folk speak through a few voices (still counted, never named), each with a mood
// made of things the sim already counts; a reeve runs the jobs board by default and proposes works; now and then
// something happens that wants the player's answer, and the clock waits for it.
// No DOM; runs under node. All chance comes from the voices' own seeded counter (state.voices.rng), so the
// settlement's own rolls are the same as before. sim.js imports this file and this file imports sim.js:
// never use a sim.js import at the top level here.
import * as S from './sim.js';
import { roughFolk } from './rough.js';

// --- Tuning ---
export const MOOD_BASE = 55;       // a voice's mood with nothing for or against
const MOOD_PACE = 1 / 3;           // share of the way to its mood a voice moves in a season
const MEMORY_FADE = 0.9;           // what is remembered (promises, refusals, feasts) fades by this a season
const LEAVE_BELOW = 20;            // a voice this unhappy for LEAVE_SEASONS running sees some of its folk leave
const LEAVE_SEASONS = 4;
const LEAVE_SHARE = 0.08;          // of the young and grown, when they leave
const WORK_SWING = 0.12;           // work from 0.94 (mood 0) to 1.06 (mood 100)
const BIRTH_SWING = 0.16;          // births from 0.92 to 1.08
const ASK_GAP = 8;                 // seasons at least between petitions
const HAP_ODDS = 0.12;             // a happening's odds in an easy season (more with full stores, fewer in a hard run)
const LULL = [6, 12];              // seasons of quiet after a happening
export const START_YEAR = 3;       // nothing asked or happening before the third year

// The five voices. size: how many folk it speaks for (the old and young by age, the rest by the work their hands did last season).
export const VOICES = ['elders', 'young', 'fields', 'herders', 'crafts'];
export const VOICE_NAMES = { elders: 'The elders', young: 'The young', fields: 'The field folk', herders: 'Herders and boatmen', crafts: 'The crafts' };
export const VOICE_ABOUT = {
  elders: 'The old, who remember hard winters. They want full granaries, warm hearths and old ways kept.',
  young: 'The young, who want land and roofs of their own, and some cheer.',
  fields: 'Those who plough, reap, fell and gather. They want good tools and fair bowls.',
  herders: 'Those who keep the herds and flocks, man the boats and carry goods. They want grass and calm seas.',
  crafts: 'Smiths, weavers, tanners, burners and diggers. They want work, but not too much of it.',
};
const ROWS = {
  fields: ['fields', 'mill', 'bake', 'wood', 'coppice'],
  herders: ['herd', 'flocks', 'fish', 'carry'],
  crafts: ['smithy', 'weaver', 'tannery', 'burners', 'quarry', 'claypit', 'mine', 'bogpit', 'ironmine', 'peatbank', 'build'],
};
export function voiceSize(st, k) {
  const b = st.bands, J = st.jobsLast && st.jobsLast.hands || {};
  if (k === 'elders') return b[4] + b[3] * 0.5;
  if (k === 'young') return b[1] * 0.5 + b[2] * 0.6;
  const n = ROWS[k].reduce((a, r) => a + Math.max(0, J[r] || 0), 0) + (k === 'fields' && st.jobsLast ? st.jobsLast.idle || 0 : 0);
  return n;
}
const speaks = (st, k) => voiceSize(st, k) >= 2;

// --- Reeve ---
// The reeve's leaning sets the aim the stewards work to, as the player's aim did.
export const LEANS = ['careful', 'hearty', 'builder', 'crafty'];
export const LEAN_WORDS = { careful: 'careful', hearty: 'open-handed', builder: 'a builder', crafty: 'fond of the crafts' };
const LEAN_AIM = { careful: 'needs', hearty: 'food', builder: 'wood', crafty: 'crafts' };

const RNG0 = seed => ((seed * 2246822519 + 3266489917) ^ 0x5bd1e995) >>> 0;
export function newVoices(state, reeveOn = true) {
  const v = { rng: RNG0(state.seed || 1), m: {}, mem: {}, low: {}, why: {}, ask: null, promises: [], lastAsk: -99, lull: 8, seen: {}, kept: 0, broken: 0, granted: 0, refused: 0, left: 0, log: [] };
  for (const k of VOICES) { v.m[k] = MOOD_BASE; v.mem[k] = []; v.low[k] = 0; v.why[k] = []; }
  v.reeve = { on: reeveOn, lean: LEANS[Math.floor(S.rand(v) * LEANS.length)], since: state.year || 1 };
  return v;
}
// Older saves: voices begin easy, and there is no reeve until the player names one (their board stays as they set it).
export function ensureVoices(state) {
  if (!state.voices) state.voices = newVoices(state, false);
  const v = state.voices;
  for (const k of VOICES) { if (v.m[k] == null) v.m[k] = MOOD_BASE; v.mem[k] = v.mem[k] || []; v.low[k] = v.low[k] || 0; v.why[k] = v.why[k] || []; }
  return v;
}
export const reeveOf = state => (state.voices && state.voices.reeve) || null;
export function setReeve(state, on) {
  const v = ensureVoices(state);
  if (on && !v.reeve.on) v.reeve.since = state.year;
  v.reeve.on = !!on;
}

// Before each season: the reeve keeps as many stewards as the folk need (elders first, as the board takes them) and sets
// their aim by his leaning, turning to food when stores run low. Locked rows stay as the player set them.
export function reeveBoard(state) {
  const r = reeveOf(state), st = state.settlements[0];
  if (!r || !r.on || st.kind === 'band') return;
  const board = S.boardOf(st);
  S.setStewards(st, S.stewardsNeeded(st));
  const need = S.needOf(st), food = S.storeTotal(st);
  board.aim = food < need * 3 ? 'food' : LEAN_AIM[r.lean] || 'needs';
}

// What the reeve would have the player set: up to three works, from what the village is short of.
// Each is { work, why } where work is a Works tab pick (field, coppice, pasture, wood, granary, mill, ...).
export function reeveSays(state, world) {
  const st = state.settlements[0], out = [];
  if (st.kind === 'band' || !reeveOf(state)) return out;
  const folk = S.folkOf(st), need = S.needOf(st), J = st.jobsLast || { hands: {}, idle: 0 };
  const has = t => st.buildings.filter(b => b.type === t).length;
  const built = t => st.buildings.filter(b => b.type === t && b.built).length;
  const ly = st.lastYear || {};
  const add = (work, why) => { if (out.length < 3 && !out.some(o => o.work === work)) out.push({ work, why }); };
  const hands = Object.values(J.hands || {}).reduce((a, n) => a + Math.max(0, n), 0) + (J.idle || 0);
  // food: hungry, or idle hands and the stores thin
  if (st.last.fed < 0.97 || (S.storeTotal(st) < need * 4 && (J.idle || 0) > hands * 0.12)) add('field', 'Stores run thin and there are hands to spare: another field.');
  // firewood
  if ((st.chill || 0) > 0.1 || st.store.wood < folk * S.FUEL[3] * 2) add(st.works.filter(w => w.type === 'wood').length < 2 ? 'wood' : 'coppice', 'The woodpile is low for the winters to come.');
  // a thin camp
  const thin = st.works.some(w => w.type === 'wood' && w.thin);
  if (thin) add('coppice', 'The woods by the camp grow thin: a coppice will feed the fires for good.');
  // clothing
  if ((st.clad ?? 1) < 0.85) add(!st.pastures || !st.pastures.length ? 'pasture' : has('weaver') ? 'pasture' : 'weaver', 'Folk go thinly clad: more wool, and a shed to weave it.');
  // tools
  if ((st.tooled ?? 1) < 0.85 && !has('smithy')) add('smithy', 'Blades wear out faster than they are mended: a smithy.');
  // grain kept
  if (!has('granary') && st.store.grain > need * 6) add('granary', 'Grain spoils in the open: a granary would keep it.');
  // bread
  if (ly.bread != null && (ly.pottage || 0) > (ly.bread || 0) && (ly.breadWhy === 'mills' || ly.breadWhy === 'ovens')) add(ly.breadWhy === 'mills' ? 'mill' : 'bakehouse', 'Most grain goes to the pot unground: another ' + (ly.breadWhy === 'mills' ? 'mill.' : 'bakehouse.'));
  // stone
  if (st.store.stone < 10 && !st.works.some(w => w.type === 'quarry') && folk > 100) add('quarry', 'There is no stone to build with: a quarry.');
  // crowding with wood to spare is the folk's own work; overworked shops
  for (const t of S.WORKSHOPS) if (built(t) && st.buildings.filter(b => b.type === t && b.built).every(b => (b.hands || 0) > S.SHOP_CREW[t] * 1.5)) add(t, `The ${t === 'weaver' ? 'weaving shed' : t} is overworked: another would ease it.`);
  if (!out.length && built('granary') && folk > 50) add('field', 'All is well. More fields would feed more children.');
  return out;
}

// --- Moods ---
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// What weighs on each voice this season, as [amount, words] pairs (words in the folk's own plain speech).
function moodParts(state, st, k) {
  const out = [], add = (n, w) => { if (Math.abs(n) >= 0.5) out.push([n, w]); };
  const folk = S.folkOf(st), need = S.needOf(st), fed = st.last.fed ?? 1, ly = st.lastYear;
  const room = S.roomOf(st), years = S.storeTotal(st) / Math.max(1, need * 4);
  // graves past the usual: hunger, cold, and sickness beyond the yearly toll of the young and grown
  const deaths = ly ? (ly.deaths.hunger + ly.deaths.cold + Math.max(0, ly.deaths.sickness - folk * 0.03)) / Math.max(20, folk) : 0;
  const clad = st.clad ?? 1;
  // shared by all
  if (fed < 1) add(-Math.min(35, (1 - fed) * 60) * (k === 'elders' ? 1.2 : 1), 'Empty bowls');
  add([-10, -3, 3][state.ration] * (k === 'elders' || k === 'fields' ? 1.3 : 1), state.ration === 2 ? 'Full rations' : state.ration === 1 ? 'Careful rations' : 'Lean rations');
  if (clad < 0.8) add(-(0.8 - clad) * 30, 'Rags');
  if ((st.chill || 0) > 0.05) add(-st.chill * 25 * (k === 'elders' ? 1.4 : 1), 'Cold hearths');
  if (st.kind !== 'band' && folk > room) add(-Math.min(12, (folk / room - 1) * 40) * (k === 'young' ? 1.6 : 1), 'Crowded houses');
  if (deaths > 0.005) add(-Math.min(15, deaths * 300), 'Too many graves');
  if (years >= 1.5) add(Math.min(6, (years - 1) * 4) * (k === 'elders' ? 1.4 : 1), 'Full stores');
  // the voice's own
  const J = st.jobsLast || { hands: {}, idle: 0 };
  const hands = Object.values(J.hands || {}).reduce((a, n) => a + Math.max(0, n), 0) + (J.idle || 0);
  if (k === 'elders') {
    if (st.buildings.some(b => b.type === 'granary' && b.built)) add(4, 'A granary');
    if (state.voices.reeve.on) add(2, 'A reeve keeps order');
  } else if (k === 'young') {
    const idle = hands > 0 ? (J.idle || 0) / hands : 0;
    if (idle > 0.12 && st.kind !== 'band') add(-Math.min(10, (idle - 0.12) * 50), 'No land of their own');
    if (ly && ly.births > folk * 0.04) add(3, 'Weddings and children');
  } else if (k === 'fields') {
    const t = st.tooled ?? 1;
    if (t < 0.9) add(-(0.9 - t) * 25, 'Worn tools');
    add(((st.copperShare || 0) + (st.ironShare || 0) * 1.5) * 5, 'Good blades');
    if (st.weather < 0.7) add(-4, 'A poor year in the fields');
  } else if (k === 'herders') {
    if (st.storm) add(-3, 'Gales');
    if ((st.pastures || []).some(p => p.flock > 0)) add(3, 'Walled pastures');
    if (st.dry) add(-4, 'Dry grass');
  } else if (k === 'crafts') {
    const shops = st.buildings.filter(b => S.WORKSHOPS.includes(b.type) && b.built);
    const over = shops.filter(b => (b.hands || 0) > S.SHOP_CREW[b.type] * 1.5).length;
    if (over) add(-6 * Math.min(2, over), 'Overworked');
    if (shops.length && shops.every(b => b.resting || !b.hands)) add(-4, 'Nothing to work');
    if (st.store.irontools > 0 || st.store.coppertools > 0) add(2, 'Proud work');
  }
  // what they remember
  for (const m of state.voices.mem[k]) add(m.v, m.why);
  return out;
}
export function remember(state, k, v, why) {
  const mem = ensureVoices(state).mem[k], old = mem.find(m => m.why === why);
  if (old) old.v = clamp(old.v + v, -30, 30); else mem.push({ v, why });
}
const toAll = (state, v, why, but = null) => { for (const k of VOICES) if (k !== but) remember(state, k, v, why); };

// The folk's heart: the voices' moods, weighed by the folk each speaks for (0 to 100).
export function heartOf(state) {
  const v = state.voices, st = state.settlements[0];
  if (!v) return MOOD_BASE;
  let a = 0, w = 0;
  for (const k of VOICES) { const n = speaks(st, k) ? voiceSize(st, k) : 0; a += v.m[k] * n; w += n; }
  return w ? a / w : MOOD_BASE;
}
// How the heart sways the work and the births (sim.js multiplies these in).
// (FX.on false: the moods sway nothing, for the checks: VOICES=0 node tools/simcheck.mjs)
export const FX = { on: true };
export const workX = state => state.voices && FX.on ? 1 + WORK_SWING * (heartOf(state) - 50) / 100 : 1;
export const birthX = state => state.voices && FX.on ? 1 + BIRTH_SWING * (heartOf(state) - 50) / 100 : 1;
export const moodWord = m => m >= 65 ? 'Content' : m >= 50 ? 'Easy' : m >= 35 ? 'Uneasy' : m >= 20 ? 'Grumbling' : 'Angry';

// --- Petitions ---
// Each: who asks, whether it fits now, the words, what granting promises (a check and years to keep it), and the reeve's advice.
const plots = st => st.plots.length;
const count = (st, t) => st.buildings.filter(b => b.type === t && b.built).length;
const PETITIONS = {
  land: { voice: 'young', fits: (s, st) => st.kind !== 'band' && voiceSize(st, 'young') > 8 && idleShare(st) > 0.15,
    words: () => 'The young ask for land of their own: two more fields, broken within two years.',
    base: st => plots(st), met: (st, p) => plots(st) >= p.base + 2, years: 2, advise: () => true, promise: () => 'Two more fields within two years.' },
  pasture: { voice: 'herders', fits: (s, st) => st.kind !== 'band' && st.herd > 20 && !(st.pastures || []).length && speaks(st, 'herders'),
    words: () => 'The herders ask for a walled pasture, so the beasts are kept from the barley.',
    base: st => (st.pastures || []).length, met: (st, p) => (st.pastures || []).filter(q => q.hedged >= 1).length > p.base, years: 2, advise: () => true, promise: () => 'A walled pasture within two years.' },
  shop: { voice: 'crafts', fits: (s, st) => overShop(st) != null,
    words: st => `The ${shopName(overShop(st))} is worked from dark to dark. The crafts ask for a second.`,
    base: st => ({ t: overShop(st), n: count(st, overShop(st)) }), met: (st, p) => count(st, p.base.t) > p.base.n, years: 3,
    advise: st => st.store.wood > S.folkOf(st) * 0.5, promise: st => `A second ${shopName(overShop(st))} within three years.` },
  granary: { voice: 'elders', fits: (s, st) => st.kind !== 'band' && !st.buildings.some(b => b.type === 'granary') && st.store.grain > S.needOf(st) * 5,
    words: () => 'The elders see grain rot in the open. They ask for a granary of stone.',
    base: () => 0, met: st => count(st, 'granary') > 0, years: 3, advise: st => st.store.stone >= 10 || st.works.some(w => w.type === 'quarry'), promise: () => 'A granary within three years.' },
  bowls: { voice: 'fields', fits: (s, st) => s.ration < 2 && S.storeTotal(st) > S.needOf(st) * 6,
    words: () => 'The stores are full, yet the bowls are not. The field folk ask for full rations.',
    grant: s => { s.ration = 2; }, base: () => 0, met: () => false, keep: s => s.ration === 2, years: 2, advise: () => true, promise: () => 'Full rations, kept for two years.' },
  smithy: { voice: 'fields', fits: (s, st) => st.kind !== 'band' && (st.tooled ?? 1) < 0.8 && !st.buildings.some(b => b.type === 'smithy'),
    words: () => 'Handles split and blades are blunt. The field folk ask for a smithy.',
    base: () => 0, met: st => count(st, 'smithy') > 0, years: 3, advise: () => true, promise: () => 'A smithy within three years.' },
  camp: { voice: 'elders', fits: (s, st) => st.kind !== 'band' && (st.chill || 0) > 0.15,
    words: () => 'The old feel the cold in their bones. They ask for another woodcutters\' camp before next winter.',
    base: st => st.works.filter(w => w.type === 'wood').length, met: (st, p) => st.works.filter(w => w.type === 'wood').length > p.base, years: 1, advise: () => true, promise: () => 'Another woodcutters\' camp within the year.' },
  bread: { voice: 'fields', fits: (s, st) => st.kind !== 'band' && st.lastYear && (st.lastYear.pottage || 0) > (st.lastYear.bread || 0) * 1.5 && ['mills', 'ovens'].includes(st.lastYear.breadWhy),
    words: st => `Pottage again. The field folk ask for ${st.lastYear.breadWhy === 'mills' ? 'a mill' : 'a bakehouse'}, and bread.`,
    base: st => ({ t: st.lastYear.breadWhy === 'mills' ? 'mill' : 'bakehouse', n: count(st, st.lastYear.breadWhy === 'mills' ? 'mill' : 'bakehouse') }),
    met: (st, p) => count(st, p.base.t) > p.base.n, years: 3, advise: st => st.store.wood > 40,
    promise: st => `${st.lastYear.breadWhy === 'mills' ? 'A mill' : 'A bakehouse'} within three years.` },
};
export const PETITION_KINDS = Object.keys(PETITIONS);
function idleShare(st) {
  const J = st.jobsLast; if (!J) return 0;
  const hands = Object.values(J.hands || {}).reduce((a, n) => a + Math.max(0, n), 0) + (J.idle || 0);
  return hands > 0 ? (J.idle || 0) / hands : 0;
}
function overShop(st) {
  for (const t of S.WORKSHOPS) {
    const b = st.buildings.filter(q => q.type === t && q.built);
    if (b.length && b.every(q => (q.hands || 0) > S.SHOP_CREW[t] * 1.5) && !st.buildings.some(q => q.type === t && !q.built)) return t;
  }
  return null;
}
const shopName = t => t === 'weaver' ? 'weaving shed' : t;

// --- Happenings ---
// Each: when it may come, its words, two or three answers (label, what the answer does, words after), and which the reeve advises.
const near = (state, st) => (state.neighbours || []).filter(n => !n.dead && !n.far && (n.days ?? 99) <= 9);
const HAPPENINGS = {
  pedlar: {
    fits: (s, st) => st.kind !== 'band' && st.store.grain > 60,
    make: (s, st) => ({ title: 'A pedlar', text: 'A pedlar came over the hill with a pack of knives, awls and needles. He asks 40 grain for eight good tools.',
      opts: [['Buy his wares', s2 => { st.store.grain -= 40; st.store.tools += 8; }, 'The tools are handed round. The field folk are pleased.', { fields: 4 }],
        ['Send him on', () => {}, 'He shrugs and goes on to the next village.', {}]],
      advise: (st.tooled ?? 1) < 0.97 && st.store.grain > S.needOf(st) * 3 ? 0 : 1 }),
  },
  holyman: {
    fits: (s, st) => S.storeTotal(st) > S.needOf(st) * 2,
    make: (s, st) => ({ title: 'A holy man', text: 'A holy man asks leave to winter here. He would bless the fields and sit with the sick. He eats little.',
      opts: [['Take him in', () => { st.store.grain = Math.max(0, st.store.grain - 8); st.blessed = s.year + 2; }, 'He takes a bench by the elders\' fire. Folk sleep easier.', { elders: 8, all: 3 }],
        ['Send him on', () => {}, 'He goes, muttering. The elders shake their heads.', { elders: -6 }]],
      advise: 0 }),
  },
  incomers: {
    fits: (s, st) => S.storeTotal(st) > S.needOf(st) * 2,
    make: (s, st) => {
      const g = 3 + Math.floor(S.rand(s.voices) * 4), c = 2 + Math.floor(S.rand(s.voices) * 5);
      return { title: 'Wanderers', text: `Wanderers came to the edge of the village: ${g} grown and ${c} children, thin from the road, and one of them coughs. They ask to stay.`,
        opts: [['Let them stay', () => { st.bands[2] += g; st.bands[1] += c; st.cough = s.year; }, 'They are given a corner and a share of work. New blood, and maybe a fever.', { young: 4, elders: -3 }],
          ['Turn them away', () => {}, 'They go on, slowly. Some of the young watch them go.', { young: -3 }]],
        advise: S.roomOf(st) > S.folkOf(st) + g + c && S.storeTotal(st) > S.needOf(st) * 4 ? 0 : 1 };
    },
  },
  feud: {
    fits: (s, st) => speaks(st, 'herders') && speaks(st, 'fields') && st.kind !== 'band',
    make: (s, st) => ({ title: 'A quarrel', text: 'Beasts strayed into the barley. The herders and the field folk came to blows, and both come to you.',
      opts: [['Side with the field folk', () => {}, 'The herders pay a calf for the barley, and grumble.', { fields: 8, herders: -10 }],
        ['Side with the herders', () => {}, 'The field folk are told to mend their hedges, and grumble.', { herders: 8, fields: -10 }],
        ['Let the elders judge', () => {}, 'The elders split the loss. No one is glad, no one is wronged.', { elders: 6, fields: -2, herders: -2 }]],
      advise: 2 }),
  },
  wolves: {
    fits: (s, st) => s.season >= 2 && st.herd >= 12 && st.kind !== 'band',
    make: (s, st) => ({ title: 'Wolves', text: 'Wolves have come down from the high woods and taken beasts from the herd.',
      opts: [['Hunt them', () => { st.busy = (st.busy || 0) + 6; st.store.hides += 4; st.herd = Math.max(0, st.herd - 1); }, 'Six hands go out after them for the coming season. The pack is broken.', { herders: 6, young: 2 }],
        ['Pen the beasts at night', () => { st.herd = Math.floor(st.herd * 0.9); }, 'The beasts are penned, but a tenth of the herd is lost before the wolves move on.', { herders: -5 }]],
      advise: 0 }),
  },
  harvest: {
    fits: (s, st) => s.season === 2 && st.kind !== 'band' && st.last.harvest > S.needOf(st) * 3,
    make: (s, st) => {
      const cost = Math.round(S.folkOf(st) * 0.4);
      return { title: 'Harvest home', text: `The last sheaf is in, and it is a good harvest. The folk ask for a feast: ${cost} grain, and a beast or two.`,
        opts: [['Hold a feast', () => { st.store.grain = Math.max(0, st.store.grain - cost); st.herd = Math.max(0, st.herd - 2); }, 'They dance till dawn on the green. Weddings will follow.', { all: 8, young: 4 }],
          ['Put it by', () => {}, 'The grain goes to the store. The young sulk.', { young: -5, fields: -3, elders: 2 }]],
        advise: st.store.grain > S.needOf(st) * 6 ? 0 : 1 };
    },
  },
  wedding: {
    fits: (s, st) => st.kind !== 'band' && near(s, st).length > 0 && st.store.grain > 30,
    make: (s, st) => {
      const nbs = near(s, st), nb = nbs[Math.floor(S.rand(s.voices) * nbs.length)];
      return { title: 'A wedding offer', text: `The headman of ${nb.name} offers his daughter to one of our young men. A bride-price of 20 grain is asked.`, to: nb.id,
        opts: [['Pay the bride-price', () => { st.store.grain -= 20; nb.bearing = clamp((nb.bearing || 0) + 0.15, -1, 1); st.bands[2] += 1; }, `A wedding, and kin in ${nb.name}. They think the better of us.`, { young: 5, elders: 2 }],
          ['Decline', () => { nb.bearing = clamp((nb.bearing || 0) - 0.05, -1, 1); }, `The word goes back to ${nb.name}. They are not pleased.`, { young: -2 }]],
        advise: 0 };
    },
  },
  fire: {
    fits: (s, st) => s.season === 1 && st.kind !== 'band' && st.houses > 10,
    make: (s, st) => ({ title: 'Fire', text: 'Fire took two cottages in the night. No one died, but two households sleep in the barn.',
      opts: [['Build them again', () => { st.store.wood = Math.max(0, st.store.wood - S.HOUSE_WOOD * 2); }, 'Neighbours lend a hand; the new walls go up within the month.', { all: 3 }],
        ['Let them crowd in', () => { st.houses = Math.max(1, st.houses - 2); }, 'The burnt households crowd in with kin. The young mutter.', { young: -5, all: -2 }]],
      advise: st.store.wood > S.HOUSE_WOOD * 2 + S.folkOf(st) * S.FUEL[3] ? 0 : 1 }),
  },
};
export const HAPPENING_KINDS = Object.keys(HAPPENINGS);

// The card waiting for the player's answer, if any: { kind, title, text, opts: [{ label }], advise, voice? }.
export const openCard = state => (state.voices && state.voices.ask) || null;

// The player's answer (or, headless, the reeve's advice).
export function answerCard(state, i) {
  const v = state.voices, a = v && v.ask, st = state.settlements[0];
  if (!a) return null;
  v.ask = null;
  i = Math.max(0, Math.min(a.opts.length - 1, i));
  if (a.kind === 'petition') {
    const P = PETITIONS[a.what];
    if (i === 0) {
      v.granted++;
      if (P.grant) P.grant(state, st);
      v.promises.push({ what: a.what, voice: a.voice, base: P.base(st), by: state.year + P.years, season: state.season, words: a.promise });
      remember(state, a.voice, 6, 'Heard by the lord');
      return log(state, `${a.speaker} were heard. ${a.promise}`);
    }
    v.refused++;
    remember(state, a.voice, v.m[a.voice] < 35 ? -12 : -8, 'Refused');
    return log(state, `${a.speaker} were refused.`);
  }
  const o = liveOpts.get(a) || rebuild(state, a);
  const [label, act, after, moods] = o[i];
  act(state);
  for (const [k, n] of Object.entries(moods)) if (k === 'all') toAll(state, n, a.title); else remember(state, k, n, a.title);
  return log(state, `${a.title}: ${label.toLowerCase()}. ${after}`);
}
// The answers' acts are functions, kept out of the save; a reloaded card is made again from its kind with the same words.
const liveOpts = new WeakMap();
function rebuild(state, a) {
  const st = state.settlements[0], H = HAPPENINGS[a.kind];
  const save = state.voices.rng; state.voices.rng = a.rng;   // the same rolls as when it was first made
  const c = H.make(state, st); state.voices.rng = save;
  // the same village (or none, if it is gone): the answer then only moves the moods
  if (a.to != null && c.to !== a.to) return c.opts.map(o => [o[0], () => {}, '', o[3]]);
  return c.opts;
}
function log(state, text) {
  const v = state.voices;
  v.log.push({ year: state.year, season: state.season, text });
  if (v.log.length > 30) v.log.splice(0, v.log.length - 30);
  return text;
}

// --- Each season, after the settlement has stepped (sim.js step, before the season turns) ---
export function stepVoices(state, world, say) {
  const v = ensureVoices(state), st = state.settlements[0], when = `${S.SEASONS[state.season]}, year ${state.year}`;
  // a card left open when the season turned (only headless: the game's clock waits for an answer): a petition lapses
  // unanswered, which stings less than a refusal; a happening goes the way of its last answer (the do-nothing one)
  if (v.ask) {
    if (v.ask.kind === 'petition') { remember(state, v.ask.voice, -4, 'Not answered'); v.ask = null; }
    else answerCard(state, v.ask.opts.length - 1);
  }
  // moods
  for (const k of VOICES) {
    const parts = moodParts(state, st, k);
    const target = clamp(MOOD_BASE + parts.reduce((a, [n]) => a + n, 0), 0, 100);
    v.m[k] = clamp(v.m[k] + (target - v.m[k]) * MOOD_PACE, 0, 100);
    v.why[k] = parts.slice().sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).slice(0, 4).map(([n, w]) => [Math.round(n), w]);
    for (const m of v.mem[k]) m.v *= MEMORY_FADE;
    v.mem[k] = v.mem[k].filter(m => Math.abs(m.v) >= 0.5);
  }
  // promises: kept, or broken when their years run out
  for (const p of v.promises.slice()) {
    const P = PETITIONS[p.what];
    const kept = P.keep ? state.year >= p.by : P.met(st, p);
    const broken = P.keep ? !P.keep(state, st) : state.year > p.by || (state.year === p.by && state.season >= p.season && !kept);
    if (kept && !broken) {
      v.promises.splice(v.promises.indexOf(p), 1); v.kept++;
      remember(state, p.voice, 12, 'A promise kept'); toAll(state, 2, 'A lord who keeps his word', p.voice);
      say(state, `${when}. ` + log(state, `${VOICE_NAMES[p.voice]} have what they were promised.`));
    } else if (broken) {
      v.promises.splice(v.promises.indexOf(p), 1); v.broken++;
      remember(state, p.voice, -18, 'A promise broken');
      say(state, `${when}. ` + log(state, `${VOICE_NAMES[p.voice]} say they were promised and nothing came of it.`));
    }
  }
  // the very unhappy leave: some of the young and grown go to the nearest living village (founding comes in phase 4)
  for (const k of VOICES) {
    v.low[k] = speaks(st, k) && v.m[k] < LEAVE_BELOW ? v.low[k] + 1 : 0;
    if (v.low[k] < LEAVE_SEASONS || k === 'elders' || S.folkOf(st) < 30) continue;
    v.low[k] = 0;
    const b = st.bands, kids = Math.round(b[1] * LEAVE_SHARE * 0.5), grown = Math.max(2, Math.round(b[2] * LEAVE_SHARE));
    b[1] -= kids; b[2] -= grown; v.left += kids + grown;
    const to = near(state, st).sort((a, c) => roughFolk(c) - roughFolk(a))[0];
    if (to && to.bands) { to.bands[1] += kids; to.bands[2] += grown; }
    remember(state, k, 10, 'The angriest have gone');
    say(state, `${when}. ` + log(state, `${VOICE_NAMES[k]} would bear no more: ${kids + grown} folk packed what they had and left${to ? ' for ' + to.name : ''}.`));
  }
  if (state.year < START_YEAR) return;
  // a petition, in spring, from the unhappiest voice with a plain want (at most one waiting, ASK_GAP seasons apart)
  const now = state.year * 4 + state.season;
  if (!v.ask && state.season === 0 && now - v.lastAsk >= ASK_GAP) {
    v.asked = v.asked || {};
    const cands = PETITION_KINDS.filter(w => PETITIONS[w].fits(state, st) && !v.promises.some(p => p.what === w) && state.year - (v.asked[w] ?? -99) >= 3)
      .sort((a, b) => v.m[PETITIONS[a].voice] - v.m[PETITIONS[b].voice]);
    if (cands.length && S.rand(v) < 0.6) {
      const w = cands[0], P = PETITIONS[w], words = P.words(st);
      const speaker = VOICE_NAMES[P.voice];
      const promise = P.promise(st);
      v.ask = { kind: 'petition', what: w, voice: P.voice, speaker, title: `A petition from ${speaker.toLowerCase().replace(/^the /, "the ")}`, text: words, promise,
        opts: [{ label: 'Grant it' }, { label: 'Refuse' }], advise: P.advise(st) ? 0 : 1 };
      v.lastAsk = now; v.asked[w] = state.year;
      return;
    }
  }
  // a happening: likelier when things go easy, rarer after a hard run, then a lull
  if (v.ask) return;
  if (v.lull > 0) { v.lull--; return; }
  const hard = (st.last.fed ?? 1) < 0.95 || heartOf(state) < 35;
  const years = S.storeTotal(st) / Math.max(1, S.needOf(st) * 4);
  const odds = hard ? HAP_ODDS * 0.3 : HAP_ODDS * (0.8 + Math.min(1, years) * 0.5);
  if (S.rand(v) >= odds) return;
  const deck = HAPPENING_KINDS.filter(k => HAPPENINGS[k].fits(state, st) && state.year - (v.seen[k] ?? -99) >= 8);
  if (!deck.length) return;
  const kind = deck[Math.floor(S.rand(v) * deck.length)];
  const rng = v.rng, c = HAPPENINGS[kind].make(state, st);
  v.ask = { kind, title: c.title, text: c.text, opts: c.opts.map(o => ({ label: o[0] })), advise: c.advise, rng, to: c.to };
  liveOpts.set(v.ask, c.opts);
  v.seen[kind] = state.year;
  v.lull = LULL[0] + Math.floor(S.rand(v) * (LULL[1] - LULL[0]));
}

// For the Folk tab: each voice with its mood, word, size and what weighs on it most.
export function voicesView(state) {
  const v = state.voices, st = state.settlements[0];
  if (!v) return [];
  return VOICES.filter(k => speaks(st, k)).map(k => ({ k, name: VOICE_NAMES[k], about: VOICE_ABOUT[k], mood: Math.round(v.m[k]), word: moodWord(v.m[k]),
    size: Math.round(voiceSize(st, k)), byAge: k === 'elders' || k === 'young', why: v.why[k] || [] }));
}
// Promises waiting, in words: what, for whom, by when.
export const promisesView = state => (state.voices ? state.voices.promises : []).map(p => ({ voice: VOICE_NAMES[p.voice], words: p.words, by: p.by }));
