// Loyalty and rule (revamp phase 5, no DOM): feasts, ale, the shrine and its priest, the clans' warning steps, a clan
// rising against the headman, and quarrels between families brought to him. families.js calls the hooks:
//   ruleSeason(state)     each season after eating and houses, before happiness (ale, offerings, the harvest feast, quarrels)
//   ruleMood(state, f)    happiness from ale and worship (pushes the reasons into f.why)
//   rulePull(state, f)    loyalty from feasts, a missed harvest feast and the headman's judgements
//   ruleClans(state)      after the clans' loyalty is summed: the warning steps and the rising
// The player answers cards: openRuleCard(state) and answerRule(state, i). A card left unanswered when the next season
// steps (headless) takes its default answer. All rolls are the tribe's own rng; everything lives in state.rule and on
// the families and clans as plain numbers, so saveTribe/loadTribe carry it, and old saves start from nothing.
// Never use a families.js import at the top level here (the two files import each other).
import { worthOf, familiesOf, folkOf, clanOf, headmanFamily, tribeFolk, give, take, has, noteWant, shopsOf, setDues,
  headDies, endGame, note } from './families.js';

export const FEAST_GRAIN = 0.5, FEAST_MEAT = 0.3;        // a feast's food a head: grain, and meat as far as the store has it (Dustin 2026-12-04)
export const FEAST_LIFT = 15, FEAST_FADE = 0.9;          // loyalty a feast lends, fading a season (felt some three years)
export const NO_FEAST = -4, SLIGHT_FADE = 0.8;           // the harvest feast not held by winter
export const ALE = 0.25, ALE_GOOD = 2, ALE_LACK = -4;    // ale a head drinks a season; happiness with and without
export const GODS = 3, GODS_AT = 100;                    // worship: + with shrine and priest, - without past GODS_AT folk
export const PRIEST_YEARS = 1;                           // the headman gives the priest's family a year of food each autumn (Dustin 2026-12-04)
export const GRUMBLE = 45, REFUSE = 35, PROTEST = 25, RISE = 20;   // clan loyalty steps
export const RISE_SEASONS = 4;                           // a whole year at or under RISE and the clan rises
export const GIVE_DUES = 0.05, GIVE_GRAIN = 2, GIVE_LIFT = 25;     // giving in: dues lighter, grain a head, loyalty
export const DISPUTE = 0.075;                            // a quarrel's chance a season (some three a decade)
export const FAVOUR = 8, DISFAVOUR = -10, SPLIT = -3;    // a judgement's loyalty
export const STEP_WORDS = ['', 'grumbling', 'refusing dues', 'laid down work', 'risen'];
const QUARRELS = ['a field\'s bounds', 'a theft', 'a marriage portion'];
const FADE = 0.85;                                       // judgements fade a season
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const R = state => (state.rule ||= { feastYear: -1, card: null, lastFeast: null });
const others = state => state.families.filter(f => f.id !== state.headman && folkOf(f) > 0);

// ---- feasts ----
// target: a clan (object or id) or 'tribe'. The food comes from the headman's store: half a grain a head, and meat
// as far as the store has it. The food is eaten by the guests (given to their families).
function guests(state, target) {
  if (target === 'tribe') return state.families.filter(f => folkOf(f) > 0);
  const c = typeof target === 'object' ? target : state.clans.find(x => x.id === target);
  return c ? familiesOf(state, c).filter(f => folkOf(f) > 0) : [];
}
export function feastCost(state, target) {
  const heads = guests(state, target).reduce((a, f) => a + folkOf(f), 0);
  const grain = Math.ceil(heads * FEAST_GRAIN), meat = Math.ceil(heads * FEAST_MEAT);
  const t = state.treasury, haveMeat = Math.floor(has(t, 'meat:1'));
  const useMeat = Math.min(meat, haveMeat), allGrain = grain;
  return { heads, grain, meat, useMeat, allGrain, can: heads > 0 && has(t, 'wheat:1') >= allGrain };
}
export function feast(state, target) {
  const c = feastCost(state, target), fams = guests(state, target);
  if (!c.can) return { ok: false, why: c.heads ? 'Not food enough in your store.' : 'No one to feast.' };
  const t = state.treasury;
  take(t, 'wheat:1', c.allGrain); take(t, 'meat:1', c.useMeat);
  for (const f of fams) {
    const sh = folkOf(f) / c.heads;
    if (f.id !== state.headman) { give(f, 'wheat:1', c.allGrain * sh); give(f, 'meat:1', c.useMeat * sh); }
    f.feast = Math.min(30, (f.feast || 0) + FEAST_LIFT);
  }
  const r = R(state);
  const who = target === 'tribe' ? 'the whole tribe' : cap(clanName(state, target));
  if (target === 'tribe') { r.feastYear = state.year; for (const f of state.families) f.slight = 0; }
  r.lastFeast = { year: state.year, season: state.season, who };
  note(state, `You held a feast for ${who}: ${c.allGrain} grain${c.useMeat ? ` and ${c.useMeat} meat` : ''}.`);
  return { ok: true, ...c };
}
function clanName(state, target) { const c = typeof target === 'object' ? target : state.clans.find(x => x.id === target); return c ? c.name : 'a clan'; }
export const feastHeld = state => R(state).feastYear === state.year;

// ---- each season ----
export function ruleSeason(state) {
  const r = R(state), s = state.season, rng = state.rng;
  // a card left waiting a whole season takes its default answer (headless runs; the game stops the clock for it)
  if (r.card && r.card.at !== stamp(state)) answerRule(state, defaultOf(state, r.card));
  // ale: a little a head each season. Ale paid for last season comes first from the brewer (Dustin 2026-12-04: the
  // brewer is paid up front), then whatever the family holds.
  const brewers = state.families.filter(f => f.prof === 'brewer');
  const owed = r.aleOwed || {};
  for (const f of state.families) {
    const o = owed[f.id]; if (!o) continue;
    for (const b of brewers) { const q = take(b, 'drink:1', Math.min(o.n, has(b, 'drink:1'))); give(f, 'drink:1', q); o.n -= q; }
    if (o.n > 0.01 && o.by && state.families.some(b => b.id === o.by)) give(f, 'wheat:1', take(state.families.find(b => b.id === o.by), 'wheat:1', o.n * o.at));   // not brewed: the grain back
  }
  r.aleOwed = {};
  for (const f of state.families) {
    const need = folkOf(f) * ALE; if (!need) { f.ale = 1; continue; }
    const got = take(f, 'drink:1', need); f.ale = got / need;
    if (got < need) noteWant(state, 'drink:1', need - got);
  }
  // next season's ale is paid for now, in grain, to the brewer with most in hand (so the brewer eats while brewing)
  if (brewers.length) {
    const w = worthOf(state, 'drink:1');
    for (const f of state.families) {
      if (f.prof === 'brewer') continue;
      const spare = has(f, 'wheat:1') - folkOf(f) * 2, n = Math.floor(Math.min(folkOf(f) * ALE, spare / w));
      if (n <= 0) continue;
      const b = brewers[0]; give(b, 'wheat:1', take(f, 'wheat:1', n * w));
      r.aleOwed[f.id] = { n, at: w, by: b.id };
    }
  }
  // the priest (Dustin 2026-12-04): each autumn the headman feeds the priest's family a year of food from his store.
  // An empty shrine is taken up by the smallest farming family; a priest unfed leaves the gods unkept that year.
  if (shopsOf(state, 'shrine') > 0 && !state.families.some(f => f.prof === 'priest')) {
    const f = others(state).filter(f => f.prof === 'farmer').sort((a, b) => folkOf(a) - folkOf(b))[0];
    if (f) { f.prof = 'priest'; f.skill = Math.min(f.skill, 0.2); f.lean = 0; f.part = {}; f.shop = null; note(state, `${f.head.name}'s family has taken up the shrine.`); }
  }
  const priest = state.families.find(f => f.prof === 'priest');
  if (s === 2 && priest) {
    const want = Math.ceil(folkOf(priest) * 4 * PRIEST_YEARS);
    const got = priest.id === state.headman ? want : take(state.treasury, 'wheat:1', want);
    if (priest.id !== state.headman) give(priest, 'wheat:1', got);
    r.offering = got; r.priestFed = got >= want - 0.5;
    if (!r.priestFed) note(state, `Your store could not feed the priests: ${Math.floor(got)} grain of ${want}. The gods go unkept.`);
  }
  // fading
  for (const f of state.families) {
    if (f.feast) f.feast = f.feast * FEAST_FADE < 0.5 ? 0 : f.feast * FEAST_FADE;
    if (f.slight) f.slight = Math.abs(f.slight * SLIGHT_FADE) < 0.5 ? 0 : f.slight * SLIGHT_FADE;
    if (f.favour) f.favour = Math.abs(f.favour * FADE) < 0.5 ? 0 : f.favour * FADE;
  }
  // the harvest feast: by winter the folk look for it; none held this year and every family takes it ill
  if (s === 3 && r.feastYear !== state.year) {
    for (const f of state.families) if (f.id !== state.headman) f.slight = (f.slight || 0) + NO_FEAST;
    note(state, 'No harvest feast was held this year. The folk take it ill.');
  }
  // quarrels brought to the headman
  if (!r.card && rng() < DISPUTE) openDispute(state);
}
const stamp = state => state.year * 4 + state.season;

export function worship(state) {
  const shrine = shopsOf(state, 'shrine') > 0, priest = state.families.some(f => f.prof === 'priest'), fed = R(state).priestFed !== false;
  return { shrine, priest, fed, ok: shrine && priest && fed, counts: tribeFolk(state) > GODS_AT };
}
export function ruleMood(state, f) {
  let h = 0;
  const w = worship(state);
  // ale is missed once the tribe is past GODS_AT folk or has a brewhouse (a start is not punished for what it cannot have)
  if ((f.ale ?? 0) >= 0.99) { h += ALE_GOOD; f.why.push('has ale'); }
  else if (w.counts || shopsOf(state, 'brewhouse') > 0) { h += ALE_LACK * (1 - (f.ale || 0)); f.why.push('no ale'); }
  if (w.ok) { h += GODS; f.why.push('keeps the gods'); } else if (w.counts) { h -= GODS; f.why.push(!w.shrine ? 'no shrine' : !w.priest ? 'no priest' : 'priests unfed'); }
  return h;
}
export const rulePull = (state, f) => (f.feast || 0) + (f.slight || 0) + (f.favour || 0);

// ---- the clans' steps ----
// The clan's top reasons, from its families' whys, for the notes and cards.
export function clanWhy(state, c, n = 2) {
  const by = {};
  for (const f of familiesOf(state, c)) for (const w of f.why || []) if (!/^(well fed|has ale|keeps the gods)$/.test(w)) by[w] = (by[w] || 0) + folkOf(f);
  for (const f of familiesOf(state, c)) { if ((f.slight || 0) < -2) by['no harvest feast'] = (by['no harvest feast'] || 0) + folkOf(f); }
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, n).map(e => e[0]);
  if (state.dues > 0.1) top.push('heavy dues');
  return top.slice(0, n);
}
export const stepOf = c => c.risen ? 4 : c.protest ? 3 : c.loyal < REFUSE ? 2 : c.loyal < GRUMBLE ? 1 : 0;
export function ruleClans(state) {
  const r = R(state), hc = headmanFamily(state)?.clan;
  for (const c of state.clans) {
    if (c.id === hc) { c.step = 0; c.refuse = false; c.lowRise = 0; c.risen = false; continue; }
    const was = c.step || 0;
    if (c.risen && c.loyal > RISE + 5) c.risen = false;
    c.step = stepOf(c);
    c.refuse = c.step >= 2;
    if (c.step > was && c.step < 3 && (c.warned?.[c.step] ?? -9) < state.year - 1) {
      (c.warned ||= {})[c.step] = state.year;
      const why = clanWhy(state, c);
      note(state, c.step === 1 ? `${cap(c.name)} are grumbling${why.length ? ': ' + why.join(', ') : ''}.`
        : `${cap(c.name)} refuse to pay their dues${why.length ? ': ' + why.join(', ') : ''}.`);
    }
    if (c.step < was && c.step <= 1 && was === 2) note(state, `${cap(c.name)} pay their dues again.`);
    // a whole year at or under RISE: the clan rises and its head challenges the headman
    c.lowRise = c.loyal <= RISE ? (c.lowRise || 0) + 1 : 0;
    if (c.lowRise >= RISE_SEASONS && !c.risen && !r.card && !state.over) {
      c.risen = true; c.step = 4; c.lowRise = 0;
      const hf = state.families.find(f => f.id === c.head), why = clanWhy(state, c);
      const heads = familiesOf(state, c).reduce((a, f) => a + folkOf(f), 0), pay = heads * GIVE_GRAIN;
      note(state, `${cap(c.name)} have risen against you.`, true);
      r.card = { kind: 'rise', at: stamp(state), clan: c.id, title: `${cap(c.name)} have risen`,
        text: `${hf ? hf.head.name : 'Their head'} stands before your door with the men of ${c.name}${why.length ? `, angry (${why.join(', ')})` : ''}. Give in: lighter dues and some ${pay} grain from your store. Or face them down with the men who hold to you.`,
        opts: [{ label: 'Give in' }, { label: 'Face them down' }] };
    }
  }
}

// grown men a clan can stand up: half its grown and older
const men = fams => fams.reduce((a, f) => a + (f.bands[2] + f.bands[3]) / 2, 0);
export function strength(state, clanId) {
  const hc = headmanFamily(state)?.clan;
  const mine = state.clans.filter(c => c.id !== clanId && (c.id === hc || c.loyal >= GRUMBLE));
  const theirs = state.clans.find(c => c.id === clanId);
  return { ours: men(mine.flatMap(c => familiesOf(state, c))), theirs: theirs ? men(familiesOf(state, theirs)) : 0 };
}

// ---- quarrels ----
function openDispute(state) {
  const rng = state.rng, fs = others(state); if (fs.length < 2) return;
  const a = fs[Math.floor(rng() * fs.length)];
  const apart = fs.filter(f => f !== a && f.clan !== a.clan), pool = apart.length ? apart : fs.filter(f => f !== a);
  const b = pool[Math.floor(rng() * pool.length)], what = QUARRELS[Math.floor(rng() * QUARRELS.length)];
  const ca = clanOf(state, a), cb = clanOf(state, b);
  R(state).card = { kind: 'dispute', at: stamp(state), a: a.id, b: b.id, what, title: `A quarrel over ${what}`,
    text: `${a.head.name} of ${ca ? ca.name : 'no clan'} and ${b.head.name} of ${cb ? cb.name : 'no clan'} quarrel over ${what} and bring it to you. Whoever you favour will remember it; so will the other.`,
    opts: [{ label: `Favour ${a.head.name}` }, { label: `Favour ${b.head.name}` }, { label: 'Split it' }] };
}
// a judgement on a family; if it heads its clan, the rest of the clan feels half of it
function judge(state, f, d) {
  if (!f) return;
  const c = clanOf(state, f), all = c && c.head === f.id ? familiesOf(state, c) : [f];
  for (const g of all) { const x = g === f ? d : d / 2; g.favour = (g.favour || 0) + x; g.loyal = Math.max(0, Math.min(100, g.loyal + x)); }
}

// ---- cards ----
export const openRuleCard = state => (state.over ? null : state.rule?.card || null);
function defaultOf(state, card) {
  if (card.kind === 'dispute') return 2;
  const c = state.clans.find(x => x.id === card.clan);
  const heads = c ? familiesOf(state, c).reduce((a, f) => a + folkOf(f), 0) : 0;
  return has(state.treasury, 'wheat:1') >= heads * GIVE_GRAIN ? 0 : 1;
}
// Answer the open card with option i; returns what came of it, in a line for the banner.
export function answerRule(state, i) {
  const r = R(state), card = r.card; if (!card) return null;
  r.card = null;
  let out = '';
  if (card.kind === 'dispute') {
    const a = state.families.find(f => f.id === card.a), b = state.families.find(f => f.id === card.b);
    if (!a || !b) return 'The quarrel is forgotten.';
    if (i === 0 || i === 1) { const [w, l] = i === 0 ? [a, b] : [b, a]; judge(state, w, FAVOUR); judge(state, l, DISFAVOUR); out = `You found for ${w.head.name}. ${l.head.name}'s family will not soon forget it.`; }
    else { judge(state, a, SPLIT); judge(state, b, SPLIT); out = 'You split it between them. Neither is glad, but neither is wronged.'; }
    r.disputes = (r.disputes || 0) + 1;
    note(state, `The quarrel over ${card.what}: ${out}`);
    return out;
  }
  if (card.kind === 'rise') {
    const c = state.clans.find(x => x.id === card.clan);
    if (!c) return 'The rising came to nothing.';
    const fams = familiesOf(state, c), heads = fams.reduce((a, f) => a + folkOf(f), 0);
    if (i === 0) {
      setDues(state, Math.round((state.dues - GIVE_DUES) * 100) / 100);
      const pay = Math.min(Math.floor(has(state.treasury, 'wheat:1')), heads * GIVE_GRAIN);
      take(state.treasury, 'wheat:1', pay);
      for (const f of fams) { give(f, 'wheat:1', pay * folkOf(f) / Math.max(1, heads)); f.loyal = Math.min(100, f.loyal + GIVE_LIFT); f.favour = (f.favour || 0) + GIVE_LIFT / 2; }
      c.loyal = Math.min(100, c.loyal + GIVE_LIFT); c.risen = false; c.lowRise = 0;
      out = `You gave in to ${c.name}: dues are lighter and they had ${pay} grain. They go home.`;
      r.gaveIn = (r.gaveIn || 0) + 1;
    } else {
      const st = strength(state, c.id);
      if (st.ours >= st.theirs) {
        for (const f of fams) { f.loyal = 30; f.favour = 0; f.slight = 0; }
        for (const f of state.families) if (f.clan !== c.id) f.loyal = Math.min(100, f.loyal + 5);
        c.loyal = 30; c.risen = false; c.lowRise = 0;
        const hf = fams.find(f => f.id === c.head) || fams[0], was = hf?.head.name;
        if (hf) headDies(state, hf);
        out = `Your men (${Math.round(st.ours)}) faced down theirs (${Math.round(st.theirs)}). ${was || 'Their head'} is dead; ${c.name} bow their heads.`;
        r.facedDown = (r.facedDown || 0) + 1;
      } else {
        out = `They were too many (${Math.round(st.theirs)} against your ${Math.round(st.ours)}). You are overthrown.`;
        endGame(state, `${cap(c.name)} rose and overthrew you.`);
      }
    }
    note(state, out, true);
    return out;
  }
  return null;
}
