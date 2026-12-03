// The bars and the ledger, drawn over the map.
import { climateLines } from './region/climate.js';
import { CAMP_THIN, SEASONS, RATIONS, GOODS, BAND_NAMES, BUILD_COST, WORKSHOPS, folkOf, needOf, storeTotal, leftWords, bloomeryAllowed, hasBloomery, ironMineAllowed,
  boardOf, yearYield, COPPICE_FIRST, moveJob, setCrew, toggleLock, setStewards, setAim, asNeeded, maxCrew, stewardsNeeded, FOLK_PER_STEWARD } from './sim.js';
import { knownVillages, trendOf, LINK_DAYS } from './villages.js';
import { knownOf } from './knowledge.js';
import { GOOD_NAMES as TGOOD, BASE, STEPS, about as aboutRun, addRun, stopRun, setRun, toggleKeep, bearingWord, carriersFor, plentyShort, roughFolk, wayWords, waitWords,
  MARKET_CREW, MARKET_TRADERS, MARKET_FOLK, MARKET_STEPS, hasMarket, marketOf, setOrder, marketGoods, marketAdvice, marketWords } from './trade.js';
import * as rough from './rough.js';
import * as D from './daughters.js';
import { MARK_KINDS, MARK_WORDS, reeveBuilds } from './marks.js';
import { voicesView, heartOf, moodWord, promisesView, reeveOf, LEAN_WORDS, reeveSays, openCard } from './voices.js';

// How the neighbour fares, in plain words.
const fareOf = nb => rough.roughFare ? rough.roughFare(nb) : (nb.last && nb.last.fed >= 0.97 ? 'well fed' : nb.last && nb.last.fed >= 0.8 ? 'short of food' : 'hungry');
const KIND_FOLK = { farm: 'farmers', hill: 'hill herders', wood: 'woodland folk', fish: 'fisher folk' };
const SEASON_WORD = ['Spring', 'Summer', 'Autumn', 'Winter'];
const whenWords = w => w.length >= 4 ? 'Every season' : w.map(i => SEASON_WORD[i]).join(', ');
const listGoods = o => Object.entries(o || {}).filter(([, n]) => n > 0).map(([g, n]) => `${Math.round(n)} ${TGOOD[g] || g}`).join(', ');
// a few looks of the Trade tab and the neighbour's ask (the rest comes from the Jobs tab's)
const TRADE_CSS = `
  .trade .trow { margin-top: 10px; font-size: 14px; border-left: 2px solid #c9b78f; padding-left: 6px; }
  .trade .tline { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; white-space: nowrap; }
  .trade .tline + .tline { margin-top: 3px; }
  .trade .tline .about { color: #5d4630; font-style: italic; }
  .trade .tline .carry { flex: 1; color: #5d4630; }
  .trade .trow .btn { min-width: 0; }
  .trade .last { margin: 1px 0 0 4px; font-size: 12px; font-style: italic; color: #5d4630; }
  .trade .keep { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 8px; font-size: 14px; }
  .trade .keep label { display: flex; gap: 4px; align-items: center; cursor: pointer; }
  .trade .newrun { margin-top: 8px; }
  .trade .vil { margin-top: 6px; font-size: 13px; line-height: 1.3; }
  .trade .vil p { margin: 0; }
  .trade .vil .vhead { display: flex; gap: 6px; align-items: center; }
  .trade .vil .vhead b { flex: 1; }
  .trade .vil .vrun { min-width: 0; padding: 0 6px; }
  .trade .vil.ruin { color: #7a6a55; }
  .trade .news p { margin: 2px 0; font-size: 13px; }
  .trade .mmode .btn.on { font-weight: bold; }
  .trade .mgrid { display: grid; grid-template-columns: minmax(0, 1fr) 3em 4.6em 4.6em; column-gap: 6px; align-items: center; font-size: 13px; }
  .trade .mgrid .n { text-align: right; }
  .trade .mgrid > span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .trade .mgrid .mstep { min-width: 0; width: 100%; }
  .rows.chg.tr { grid-template-columns: minmax(0, 1fr) auto 3.6em 2.8em 2.8em; column-gap: 6px; font-size: 14px; }
  .rows.chg.tr .hd { white-space: nowrap; }
  .query.tradeask { top: 140px; }
  .query.voicecard { top: 200px; max-width: 440px; flex-direction: column; align-items: stretch; gap: 6px; }
  .query.voicecard .row { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
  .query.voicecard .advise { font-size: 13px; font-style: italic; color: #5d4630; text-align: right; }
  .folk .mbar { display: block; height: 8px; margin: 3px 0; border: 1px solid #8a7a5c; background: #e8dcc0; }
  .folk .mbar span { display: block; height: 100%; }
  .folk .mbar .good { background: #7d8f5a; } .folk .mbar .mid { background: #b8863b; } .folk .mbar .bad { background: #9a4b3c; }
  .folk .voice { margin-top: 10px; font-size: 14px; border-left: 2px solid #c9b78f; padding-left: 6px; }
  .folk .voice .vhead { display: flex; gap: 6px; } .folk .voice .vhead b { flex: 1; }
  .folk .small { margin: 1px 0; font-size: 12px; color: #5d4630; }
  .folk .small.it { font-style: italic; }
  .folk .prop { display: flex; gap: 6px; align-items: center; margin-top: 4px; font-size: 13px; }
  .folk .prop span { flex: 1; }
  .folk .news p { margin: 2px 0; font-size: 13px; }
  .cell.heart { cursor: pointer; }
`;

const GOOD_NAMES = { grain: 'Grain', fish: 'Fish', meat: 'Meat', milk: 'Milk', wild: 'Wild food' };
const MAT_NAMES = [['wood', 'Wood'], ['peat', 'Peat'], ['stone', 'Stone'], ['clay', 'Clay'], ['copper', 'Copper ore'], ['hides', 'Hides'], ['wool', 'Wool'],
  ['leather', 'Leather'], ['cloth', 'Cloth'], ['clothing', 'Clothing'], ['tools', 'Tools'], ['coppertools', 'Copper tools'], ['charcoal', 'Charcoal'], ['copperbar', 'Copper'],
  ['ironore', 'Iron ore'], ['ironbar', 'Iron'], ['irontools', 'Iron tools']];
export const WORK_NAMES = { field: 'Field', coppice: 'Coppice', pasture: 'Pasture', wood: 'Woodcutters', peatbank: 'Peat bank', quarry: 'Quarry', claypit: 'Clay pit', mine: 'Copper mine', granary: 'Granary', longhouse: 'Longhouse', mill: 'Mill', bakehouse: 'Bakehouse', market: 'Market',
  tannery: 'Tannery', weaver: 'Weaving shed', smithy: 'Smithy', bloomery: 'Bloomery', bogpit: 'Bog pit', ironmine: 'Iron mine' };
const WORK_LONG = { wood: "Woodcutters' camp", peatbank: 'Peat bank', quarry: 'Quarry', claypit: 'Clay pit', mine: 'Copper mine', granary: 'Granary', longhouse: 'Longhouse', mill: 'Mill', bakehouse: 'Bakehouse', market: 'Market',
  tannery: 'Tannery', weaver: 'Weaving shed', smithy: 'Smithy', bloomery: 'Bloomery', bogpit: 'Bog pit', ironmine: 'Iron mine' };
// choices that show only once the smith has come so far
const LATER = { market: (st, s) => !!(s && s.trade && s.trade.open) && folkOf(st) >= MARKET_FOLK, bloomery: st => bloomeryAllowed(st), bogpit: st => bloomeryAllowed(st) || hasBloomery(st), ironmine: st => ironMineAllowed(st) };
export const cladWords = c => c >= 0.85 ? 'Well clad' : c >= 0.6 ? 'Decently clad' : c >= 0.35 ? 'Thin' : 'Ragged';
export const toolWords = st => st.ironShare >= 0.3 ? 'Iron tools' : st.copperShare >= 0.3 ? 'Copper tools' : st.tooled >= 0.9 ? 'Good tools' : st.tooled >= 0.45 ? 'Worn tools' : 'Few tools';
const costWords = t => Object.entries(BUILD_COST[t]).map(([k, n]) => `${n} ${k}`).join(' and ');
const HINTS = {
  field: 'Click open grass near the village to break a field; click a field to let it go.',
  pasture: 'Click open grass to hedge a pasture. Lambs from the herd stock it; it keeps a flock of about eight for wool, hides and meat. Click a pasture to give it up.',
  coppice: 'Click open grass to plant a coppice of hazel and willow. Tended, it bears poles in 8 years and every 10 after. Click a coppice to grub it up.',
  wood: "Click the edge of a wood to set a woodcutters' camp; click a camp to close it.",
  peatbank: 'Click peat ground to cut a peat bank; click a bank to close it.',
  quarry: 'Click grey rock to open a quarry; click a quarry to close it.',
  claypit: 'Click a clay bank by the water to dig a pit; click a pit to close it.',
  mine: 'Click green-stained rock to sink a mine; click a mine to close it.',
  granary: `Click open ground to raise a granary. It costs ${costWords('granary')}.`,
  mill: `Click open ground to raise a mill. It costs ${costWords('mill')}. Six millers grind flour for about three hundred.`,
  bakehouse: `Click open ground to raise a bakehouse. It costs ${costWords('bakehouse')}. Four bakers bake bread for about a hundred and twenty; the oven eats wood.`,
  market: `Click open ground to raise a market. It costs ${costWords('market')}. Only one may stand. Its traders buy and sell for the village; set them on the Trade tab.`,
  longhouse: `Click open ground to raise a longhouse. It costs ${costWords('longhouse')}.`,
  tannery: `Click open ground to raise a tannery. It costs ${costWords('tannery')}. Must stand near water.`,
  weaver: `Click open ground to raise a weaving shed. It costs ${costWords('weaver')}.`,
  smithy: `Click open ground to raise a smithy. It costs ${costWords('smithy')}.`,
  bloomery: `Click the smithy to build a bloomery by it. It costs ${costWords('bloomery')}.`,
  bogpit: 'Click rusty bog ground to dig for bog iron; click a pit to close it.',
  ironmine: 'Click red-streaked rock to sink an iron mine; click a mine to close it.',
};
// The Works tab: a line under each work, and a fuller word on hover with what it costs and roughly yields.
const ABOUT = {
  field: 'Wheat for bread and pottage.', coppice: 'Hazel and willow, cut for poles.', pasture: 'A walled flock of sheep.',
  wood: 'Fells the woods for timber and firing.', peatbank: 'Turves cut and dried for the hearths.', quarry: 'Cuts stone for building and tools.', claypit: 'Clay for pots, smithy and building.',
  mine: 'Copper ore for the smith.', granary: 'Keeps grain dry and from the rats.', longhouse: 'A great hall that roofs many.',
  mill: 'Grinds grain to flour.', bakehouse: 'Bakes flour into bread.', market: 'Traders buy and sell for us.', tannery: 'Tans hides into leather.', weaver: 'Weaves wool into cloth.',
  smithy: 'Tools, charcoal and copper.', bloomery: 'Smelts iron from ore.', bogpit: 'Bog iron from wet ground.', ironmine: 'Iron ore from red rock.',
};
const KEYS = { field: 'F', coppice: 'C', pasture: 'P', market: 'K' };
// Growth marks: where the reeve should lay things as the village grows
const MARK_ABOUT = {
  home: 'New cottages and their lanes go here first.',
  land: 'The reeve lays fields, coppice and pasture here.',
  craft: 'Workshops, mills, bakehouses, the granary.',
  clear: 'Nothing laid here; no cottage goes up.',
  rub: 'Takes the marks off the ground.',
};
const about = n => n >= 10 ? Math.round(n / 5) * 5 : Math.max(1, Math.round(n));
const TOOLED = new Set(['field', 'wood', 'quarry', 'claypit']);
// Bread against pottage, from last year's reckoning in the sim: how much of the grain eaten was baked, how many it fed,
// and the one thing that most held bread back.
const BREAD_WHY = {
  mills: ['The mill is grinding all it can.', 'Another mill would grind more.'],
  ovens: ['The ovens are baking all they can.', 'Another bakehouse would bake more.'],
  hands: ['Too few hands were free for the mill and the ovens.', 'Give the millers and bakers a place higher on the board.'],
  wood: ['Too little wood for the ovens.', 'The hearths come first: the ovens bake only from wood beyond this season\'s firewood and the next.'],
  grain: ['The millers and bakers were set to work before the harvest came in.', 'The new grain went to the pot.'],
};
function breadOf(st) {
  const y = st.lastYear;
  if (!y || y.bread == null) return null;
  const bread = y.bread || 0, pot = y.pottage || 0, all = bread + pot;
  const whys = Object.entries(y.breadWhy || {}).filter(([, n]) => n >= Math.max(1, pot * 0.15)).sort((a, b) => b[1] - a[1]);
  return { bread, pot, all, share: all ? bread / all : 0, breadFolk: y.breadFolk || 0, potFolk: y.potFolk || 0, lost: (y.potFolk || 0) / 3,
    millCap: y.millCap || 0, bakeCap: y.bakeCap || 0, ovenWood: y.ovenWood || 0, why: whys.map(([k]) => k) };
}

function yieldWords(st, k) {
  const y = yearYield(st, k);
  const crew = y && y.crew ? ` with ${y.crew} hands` : '';
  switch (k) {
    case 'field': return `About ${about(y.n)} grain a year after the seed is kept, enough to feed ${Math.round(y.n / 4)} folk. Hands come as the season asks.`;
    case 'coppice': return `About ${about(y.n)} wood a year${crew} once grown. First cut after ${COPPICE_FIRST} years, then a tenth of it each year.`;
    case 'pasture': return `Once full, about ${about(y.n)} wool and ${about(y.milk)} milk a year${crew}, and ${y.cull} beasts each autumn for hides and meat. Stocked from the herd.`;
    case 'wood': return `About ${about(y.n)} wood a year${crew}, while trees stand near. Felled woods grow back in about forty years.`;
    case 'peatbank': return `About ${about(y.n)} turves of peat a year${crew}, cut in spring and summer. The hearths burn peat before wood. A bank lasts many lifetimes.`;
    case 'quarry': return `About ${about(y.n)} stone a year${crew}. Stone hardly ever runs out.`;
    case 'claypit': return `About ${about(y.n)} clay a year${crew}. The bank wears thin in time.`;
    case 'mine': return `About ${about(y.n)} copper ore a year${crew}. The vein thins as it is worked.`;
    case 'bogpit': return `About ${about(y.n)} iron ore a year${crew}. The bog wears thin in time.`;
    case 'ironmine': return `About ${about(y.n)} iron ore a year${crew}. The seam wears thin in time.`;
    case 'granary': return `Grain in store loses about ${Math.round(y.lost * 100)} parts in a hundred a year, not ${Math.round(y.lostBare * 100)}.`;
    case 'longhouse': return `Roof for ${y.room} folk.`;
    case 'mill': return `About ${about(y.n)} grain ground a year${crew}: flour for about ${about(y.feeds)} folk. Bread feeds in full, unground grain only three parts in four.`;
    case 'bakehouse': return `About ${about(y.n)} grain baked a year${crew}: bread for about ${about(y.feeds)} folk. The oven burns wood.`;
    case 'market': return `Up to ${MARKET_CREW} traders, ${MARKET_TRADERS} to start; each carries what a carrier does, and more of them strike better bargains. Pedlars come to it from villages we know. Wants ${MARKET_FOLK} folk and trade open.`;
    case 'tannery': return `About ${about(y.n)} leather a year${crew}, from as many hides. Must stand near water.`;
    case 'weaver': return `About ${about(y.n)} cloth a year${crew}, from twice as much wool. Children and elders work here too.`;
    case 'smithy': return `About ${about(y.n)} tools or loads of charcoal a year${crew}. A tool takes a wood and a stone, charcoal three wood. Smelts copper ore into copper tools.`;
    case 'bloomery': return 'Built by the smithy. Two iron ore and four charcoal make one iron, forged into iron tools.';
  }
  return '';
}
function tipFor(st, k) {
  const lines = [ABOUT[k]];
  if (BUILD_COST[k]) lines.push('Costs ' + costWords(k) + '.');
  lines.push(yieldWords(st, k));
  if (TOOLED.has(k)) lines.push(`Better tools bring more; this is with ${toolWords(st).toLowerCase()}.`);
  if (KEYS[k]) lines.push(`Key ${KEYS[k]}.`);
  return lines.filter(Boolean);
}
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export const KIND_WORDS = { village: 'Farming village', hamlet: 'Fishing hamlet', band: 'Wandering band' };
const SPEED_KEYS = { 0: 'Pause (Space)', 1: 'Speed 1× (1)', 2: 'Speed 2× (2)', 4: 'Speed 4× (3)', 8: 'Speed 8× (4)' };
const HELP = [
  ['Left drag', 'Move about the land.'],
  ['Wheel', 'Draw near or stand back.'],
  ['Left click', 'Set the chosen work, or ask what lies there.'],
  ['Right click', 'Stop setting works or marking.'],
  ['W A S D, arrows', 'Move about the land.'],
  ['+ and -', 'Draw near or stand back.'],
  ['Space', 'Halt or go on.'],
  ['1 2 3 4', 'Pace of the seasons: 1×, 2×, 4×, 8×.'],
  ['B, L, J', 'Works, Ledger or Jobs.'],
  ['V', 'Folk: the voices, the reeve, petitions.'],
  ['T', 'Trade, once neighbours have come to trade.'],
  ['M', 'Stand back to see the land round home, the villages known and the fog; again to come home. Click the fog to send a scout.'],
  ['F', 'Break a field.'],
  ['C', 'Plant a coppice.'],
  ['P', 'Hedge a pasture.'],
  ['G', 'Growth marks: show the reeve where the village should grow.'],
  ['R', 'Change the rations.'],
  ['Esc', 'This menu.'],
];

export function makeUI(view, on) {
  const top = h('div', 'bar top');
  const tFolk = h('span', 'cell'), tStore = h('span', 'cell'), tWhen = h('span', 'cell when');
  const tHeart = h('span', 'cell heart');
  tHeart.title = 'How the folk feel (V for the Folk tab)';
  tHeart.addEventListener('click', () => setTab('folk'));
  const speeds = h('div', 'group');
  const speedBtns = [0, 1, 2, 4, 8].map(v => {
    const b = h('button', 'btn speed', v ? v + '×' : '‖');
    b.title = SPEED_KEYS[v];
    b.setAttribute('aria-label', v ? `speed ${v}` : 'pause');
    b.addEventListener('click', () => on.speed(v));
    speeds.append(b);
    return [v, b];
  });
  const menuBtn = h('button', 'btn menu', 'Menu');
  menuBtn.title = 'Menu (Esc)';
  menuBtn.addEventListener('click', () => on.menu(true));
  speeds.append(menuBtn);
  const left = h('div', 'cells');
  left.append(tFolk, tStore, tWhen, tHeart);
  top.append(left, speeds);

  // The side panel: Works and Ledger.
  const panel = h('div', 'panel');
  const tabs = h('div', 'tabs');
  const tabBtns = {};
  for (const [k, name, key] of [['works', 'Works', 'B'], ['ledger', 'Ledger', 'L'], ['jobs', 'Jobs', 'J'], ['folk', 'Folk', 'V'], ['trade', 'Trade', 'T']]) {
    const b = h('button', 'tab', name);
    b.dataset.tab = k; b.title = `${name} (${key})`;
    b.addEventListener('click', () => setTab(k));
    tabs.append(b); tabBtns[k] = b;
  }
  const pbody = h('div', 'pbody');
  const worksPane = h('div', 'workspane');
  const rationBtn = h('button', 'btn ration', '');
  rationBtn.title = 'Rations (R)';
  rationBtn.addEventListener('click', () => on.ration());
  const settleBtn = h('button', 'btn settle', 'Settle here');
  settleBtn.addEventListener('click', () => on.settle());
  const row = h('div', 'worksrow');
  const pickBtns = Object.entries(WORK_NAMES).map(([k, name]) => {
    const b = h('button', 'btn pick');
    b.dataset.work = k;
    b.append(h('span', 'nm', name + (KEYS[k] ? ` (${KEYS[k]})` : '')), h('small', 'what', ABOUT[k]));
    b.addEventListener('click', () => on.pick(k));
    b.addEventListener('mouseenter', () => showTip(b, k));
    b.addEventListener('mouseleave', hideTip);
    row.append(b);
    return [k, b];
  });
  // the hover box, to the left of the panel over the edge of the map
  const tip = h('div', 'worktip');
  function showTip(b, k) {
    if (!state) return;
    tip.textContent = '';
    tip.append(h('strong', '', WORK_NAMES[k]));
    for (const l of tipFor(state.settlements[0], k)) tip.append(h('p', '', l));
    tip.style.display = 'block';
    const r = b.getBoundingClientRect(), p = panel.getBoundingClientRect();
    tip.style.right = (window.innerWidth - p.left + 8) + 'px';
    tip.style.top = Math.max(8, Math.min(window.innerHeight - tip.offsetHeight - 8, r.top + r.height / 2 - tip.offsetHeight / 2)) + 'px';
  }
  function hideTip() { tip.style.display = 'none'; }
  // Growth marks (G): a button that opens the kinds, then the kinds and Rub out
  const marksBtn = h('button', 'btn pick marksbtn');
  marksBtn.append(h('span', 'nm', 'Growth marks (G)'), h('small', 'what', 'Show the reeve where the village should grow.'));
  marksBtn.title = 'Growth marks (G)';
  marksBtn.addEventListener('click', () => on.marks && on.marks());
  const marksRow = h('div', 'marksbox marksrow');
  const markBtns = [...MARK_KINDS, 'rub'].map(k => {
    const b = h('button', 'btn pick');
    b.dataset.mark = k;
    b.append(h('span', 'nm', k === 'rub' ? 'Rub out' : MARK_WORDS[k]), h('small', 'what', MARK_ABOUT[k]));
    b.title = (k === 'rub' ? 'Rub out' : MARK_WORDS[k]) + '. Drag over the land. Right click to stop. (G)';
    b.addEventListener('click', () => on.mark && on.mark(k));
    marksRow.append(b);
    return [k, b];
  });
  const bandNote = h('p', 'note', 'The band builds nothing while it wanders. Find good ground and settle.');
  const hint = h('p', 'hint', '');
  const marksBox = h('div', 'marksbox');
  marksBox.append(marksBtn, marksRow);
  worksPane.append(rationBtn, settleBtn, marksBox, row, bandNote, hint);
  const ledger = h('div', 'ledger');
  const sheet = h('div', 'sheet');
  ledger.append(sheet);
  const jobs = h('div', 'ledger jobs');
  const jsheet = h('div', 'sheet');
  jobs.append(jsheet);
  const trade = h('div', 'ledger jobs trade');
  const tsheet = h('div', 'sheet');
  trade.append(tsheet);
  const folkPane = h('div', 'ledger jobs folk');
  const fsheet = h('div', 'sheet');
  folkPane.append(fsheet);
  pbody.append(worksPane, ledger, jobs, folkPane, trade);
  const css = h('style', '', TRADE_CSS);
  document.head.append(css);
  panel.append(tabs, pbody);

  // The start screen: three ways to begin.
  const start = h('div', 'start');
  const card = h('div', 'sheet startcard');
  card.append(h('h2', '', 'The Isles'), h('p', 'sub', 'How do your folk begin?'));
  for (const [key, title, line] of [
    ['farm', 'Farming village', 'Seventy souls, fields of grain, a mill and a herd.'],
    ['fish', 'Fishing hamlet', 'Fifty souls in huts by the shore, living by their boats.'],
    ['band', 'Wandering band', 'Thirty-five souls who follow the game, and no roof but hides.'],
  ]) {
    const b = h('button', 'choice');
    b.dataset.start = key;
    b.append(h('strong', '', title), h('span', '', line));
    b.addEventListener('click', () => on.begin(key));
    card.append(b);
  }
  start.append(card);

  // The menu, over a dim veil.
  const menu = h('div', 'start menu');
  const mcard = h('div', 'sheet startcard menucard');
  menu.append(mcard);
  menu.addEventListener('click', e => { if (e.target === menu) on.menu(false); });
  let menuPage = 'main', ask = null;
  const fmtDate = t => { const d = new Date(t); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
  const slotBtn = (title, info, act) => {
    const b = h('button', 'choice slot');
    b.append(h('strong', '', title), h('span', '', info ? `${info.label}. ${info.savedAt ? fmtDate(info.savedAt) : ''}` : 'Empty'));
    if (act) b.addEventListener('click', act); else b.disabled = true;
    return b;
  };
  const back = () => { const b = h('button', 'btn back', 'Back'); b.addEventListener('click', () => { menuPage = 'main'; ask = null; drawMenu(); }); return b; };
  const askRow = (q, yes) => {
    const d = h('div', 'ask');
    d.append(h('p', '', q));
    const y = h('button', 'btn yes', 'Yes'), n = h('button', 'btn no', 'No');
    y.addEventListener('click', yes); n.addEventListener('click', () => { ask = null; if (menuPage === 'new') menuPage = 'main'; drawMenu(); });
    const r = h('div', 'askbtns'); r.append(y, n); d.append(r);
    return d;
  };
  function drawMenu() {
    mcard.textContent = '';
    if (menuPage === 'main') {
      mcard.append(h('h2', '', 'The Isles'), h('p', 'sub', 'The seasons wait.'));
      for (const [k, name] of [['resume', 'Resume'], ['save', 'Save'], ['load', 'Load'], ['new', 'New game'], ['settings', 'Settings'], ['help', 'Help']]) {
        const b = h('button', 'choice mitem', name);
        b.dataset.item = k;
        b.addEventListener('click', () => { if (k === 'resume') on.menu(false); else { menuPage = k; ask = null; drawMenu(); } });
        mcard.append(b);
      }
      return;
    }
    if (menuPage === 'save') {
      mcard.append(h('h2', '', 'Save'), h('p', 'sub', 'Choose a place to keep this game.'));
      on.slots().forEach((info, i) => {
        if (ask === i) mcard.append(askRow('Write over this save?', () => { on.saveSlot(i + 1); ask = null; drawMenu(); }));
        else mcard.append(slotBtn(`Save ${i + 1}`, info, () => { if (info) { ask = i; drawMenu(); } else { on.saveSlot(i + 1); drawMenu(); } }));
      });
    } else if (menuPage === 'load') {
      mcard.append(h('h2', '', 'Load'), h('p', 'sub', 'Take up a kept game.'));
      const auto = on.autosave();
      mcard.append(slotBtn('Autosave', auto, auto && (() => on.load(0))));
      on.slots().forEach((info, i) => mcard.append(slotBtn(`Save ${i + 1}`, info, info && (() => on.load(i + 1)))));
    } else if (menuPage === 'new') {
      mcard.append(h('h2', '', 'New game'));
      mcard.append(askRow('Begin anew? The running game will be lost unless saved.', () => { menuPage = 'main'; on.reset(); }));
    } else if (menuPage === 'settings') {
      mcard.append(h('h2', '', 'Settings'));
      for (const [key, words] of [['autoPause', 'Pause on great events'], ['yearPause', 'Pause each new year']]) {
        const lab = h('label', 'toggle'), cb = h('input');
        cb.type = 'checkbox'; cb.checked = !!on.settings()[key];
        cb.addEventListener('change', () => on.setSetting(key, cb.checked));
        lab.append(cb, h('span', '', words));
        mcard.append(lab);
      }
      // the warm light over the land and the shaded edges of the view (the 64 px art itself stays)
      const lab2 = h('label', 'toggle'), cb2 = h('input');
      cb2.type = 'checkbox'; cb2.checked = on.settings().look !== false;
      cb2.addEventListener('change', () => on.setSetting('look', cb2.checked));
      lab2.append(cb2, h('span', '', 'Warm light and shaded edges'));
      mcard.append(lab2);
      // snow falling in the winter (the snow lying stays)
      const lab3 = h('label', 'toggle'), cb3 = h('input');
      cb3.type = 'checkbox'; cb3.checked = on.settings().flakes !== false;
      cb3.addEventListener('change', () => on.setSetting('flakes', cb3.checked));
      lab3.append(cb3, h('span', '', 'Falling snow'));
      mcard.append(lab3);
    } else if (menuPage === 'help') {
      mcard.append(h('h2', '', 'Help'));
      const t = h('div', 'rows help');
      for (const [a, b] of HELP) t.append(h('span', 'k', a), h('span', '', b));
      mcard.append(t);
    }
    mcard.append(back());
  }

  const banner = h('div', 'banner');
  // a click on the banner puts it away
  banner.addEventListener('click', () => hideBanner());
  function hideBanner() { clearTimeout(banner.t); banner.sticky = false; banner.style.display = 'none'; }

  // a question with two answers (pulling down cottages), over the top of the map so the marks stay in view
  const query = h('div', 'query');
  // the neighbour's ask, a card of its own over the map
  const tradeAsk = h('div', 'query tradeask');
  // a petition or happening from the folk, waiting for an answer
  const vcard = h('div', 'query voicecard');
  view.append(top, banner, query, tradeAsk, vcard);
  document.body.append(panel, tip, start, menu);
  for (const el of [top, panel, start, menu, banner, query, tradeAsk, vcard]) for (const ev of ['pointerdown', 'wheel']) el.addEventListener(ev, e => e.stopPropagation());

  let state = null, tab = 'works', lastUI = {};
  const tradeOpen = () => !!(state && state.trade && state.trade.open);
  function setTab(k) {
    if (k === 'trade' && state && !tradeOpen()) { showBanner('Trade', 'No one has come to trade yet.'); return; }
    tab = k; if (state) render();
  }
  function openLedger(v) { setTab(v ? 'ledger' : 'works'); }

  // the Ledger's bread section: a bar of bread against pottage, what it fed, what the mills and ovens could do, what held it back
  function drawBread(st) {
    sheet.append(h('h3', '', 'Bread and pottage, last year'));
    const b = breadOf(st);
    if (!b) { sheet.append(h('p', 'sub', 'No full year yet.')); return; }
    if (!b.all) { sheet.append(h('p', 'sub', 'No grain was eaten.')); return; }
    const pc = Math.round(b.share * 100);
    const bar = h('div', 'breadbar');
    bar.title = `${pc} in a hundred measures of the grain eaten were baked`;
    const bp = h('span', 'bb'), pp = h('span', 'pp');
    bp.style.width = pc + '%'; pp.style.width = (100 - pc) + '%';
    bar.append(bp, pp);
    const key = h('div', 'breadkey');
    key.append(h('span', 'kb', `Bread ${Math.round(b.bread)}`), h('span', 'kp', `Pottage ${Math.round(b.pot)}`));
    sheet.append(bar, key);
    const folk = folkOf(st), mills = (st.windmill || 0) + st.buildings.filter(x => x.type === 'mill' && x.built).length,
      ovens = (st.oldOven || 0) + st.buildings.filter(x => x.type === 'bakehouse' && x.built).length;
    const rows = [
      ['Fed on bread', `about ${about(b.breadFolk)} of ${folk} folk`],
      ['Fed on pottage', b.pot ? `about ${about(b.potFolk)}` : 'none'],
      ['Lost to the pot', b.pot ? `food for about ${about(b.lost)}` : 'none'],
      [mills ? (mills === 1 ? 'Mill grinds up to' : `${mills} mills grind up to`) : 'Querns grind up to', `${Math.round(b.millCap)} a year`],
      [ovens ? (ovens === 1 ? 'Oven bakes up to' : `${ovens} ovens bake up to`) : 'Hearth bakes up to', `${Math.round(b.bakeCap)} a year`],
      ['Wood to the ovens', Math.round(b.ovenWood)],
    ];
    const t = h('div', 'rows');
    for (const [a, v] of rows) t.append(h('span', '', a), h('span', 'n', String(v)));
    sheet.append(t);
    if (!b.pot) sheet.append(h('p', 'sub', 'All the grain eaten was baked.'));
    else if (!b.why.length) sheet.append(h('p', 'sub', 'A little grain went to the pot.'));
    else for (const k of b.why.slice(0, 2)) sheet.append(h('p', 'sub', BREAD_WHY[k].join(' ')));
  }

  function drawLedger() {
    const st = state.settlements[0];
    sheet.textContent = '';
    const head = h('div', 'shead');
    head.append(h('h2', '', st.name));
    sheet.append(head);
    sheet.append(h('p', 'sub', `${SEASONS[state.season]}, year ${state.year}. ${folkOf(st)} souls.`));

    // a third column, when given, is the change over the last full year: green for more, red for less
    // with trade open, two more: what came in and went out by trade over the last full year
    const tr = tradeOpen() && !(st.kind === 'band');
    const tIn = (st.lastYear && st.lastYear.tradeIn) || {}, tOut = (st.lastYear && st.lastYear.tradeOut) || {};
    const table = (title, rows, change = false) => {
      sheet.append(h('h3', '', title));
      const two = change && tr;
      const t = h('div', change ? 'rows chg' + (two ? ' tr' : '') : 'rows');
      if (change) t.append(h('span', 'hd', ''), h('span', 'hd n', 'In store'), h('span', 'hd n', 'Last year'));
      if (two) { const i = h('span', 'hd n', 'In'), o = h('span', 'hd n', 'Out'); i.title = 'Got by trade last year'; o.title = 'Sent by trade last year'; t.append(i, o); }
      for (const [a, b, c, k] of rows) {
        t.append(h('span', '', a), h('span', 'n', b));
        if (change) t.append(c == null || c === 0 ? h('span', 'n d', c === 0 ? '·' : '') : h('span', 'n d ' + (c > 0 ? 'up' : 'down'), (c > 0 ? '+' : '−') + Math.abs(c)));
        if (two) { const vi = k && Math.round(tIn[k] || 0), vo = k && Math.round(tOut[k] || 0);
          t.append(h('span', 'n d' + (vi ? ' up' : ''), vi ? String(vi) : ''), h('span', 'n d' + (vo ? ' down' : ''), vo ? String(vo) : '')); }
      }
      sheet.append(t);
    };
    const chg = st.lastYear && st.lastYear.change, dif = k => chg ? chg[k] ?? null : null;
    const ages = [' (under 5)', ' (5 to 14)', ' (15 to 39)', ' (40 to 59)', ' (60 and over)'];
    const band = st.kind === 'band';
    table('Folk', st.bands.map((n, i) => [BAND_NAMES[i] + ages[i], n])
      .concat([['Clad', cladWords(st.clad == null ? 1 : st.clad)]], band ? [] : [['Tools', toolWords(st)]]));
    const goods = band ? ['meat', 'wild', 'fish'] : GOODS;
    const nb0 = state.neighbours && state.neighbours[0];
    if (nb0) {
      const k = knownVillages(state).filter(v => v !== nb0 && !v.dead && !v.far && v.days != null && v.days <= LINK_DAYS).length;
      const more = k ? `; and ${k === 1 ? 'one other village' : k + ' other villages'} within nine days` : '';
      sheet.append(h('p', 'sub', nb0.dead ? `Neighbours: ${nb0.name} stands empty${more}.` : `Neighbours: ${nb0.name}, about ${aboutFolk(nb0)} folk, ${KIND_FOLK[nb0.kind] || 'folk'}${more}.`));
    }
    // the climate (Dustin 2026-12-01): what kind of weather this land has, and this year's
    const cl = on.climate && on.climate();
    if (cl && cl.region) {
      sheet.append(h('h3', '', 'Weather'));
      sheet.append(h('p', '', `${cl.name}. ${climateLines(cl).join(' ')}`));
      const yr = [];
      if (st.weather != null && st.weather < 0.65 && !st.dry) yr.push('a cold, wet spring');
      else if (st.weather > 1.2) yr.push('a kind spring');
      if (st.dry) yr.push('a dry year: thin grain and thin grass');
      if (yr.length) sheet.append(h('p', 'sub', `This year: ${yr.join('; ')}.`));
      if (nb0 && nb0.climate && nb0.climate.name) sheet.append(h('p', 'sub', `At ${nb0.name}: ${nb0.climate.name.toLowerCase()}.`));
    }
    table('Stores', goods.map(g => [GOOD_NAMES[g], Math.round(st.store[g]), dif(g), g]).concat(band
      ? [['Camp grounds known', st.sites.length], ['Game here', ['Scarce', 'Thin', 'Fair', 'Good', 'Plenty'][Math.min(4, Math.floor(st.sites[st.site].rich * st.sites[st.site].val * 6))]]]
      : [['Beasts in the herd', Math.round(st.herd), dif('herd')]].concat(st.pastures?.length ? [['Beasts in the pastures', st.pastures.reduce((a, p) => a + p.flock, 0), dif('flock')]] : [], [['Fields', st.fields.length]])), !!chg);
    if (!band) drawBread(st);
    table('Goods', MAT_NAMES.filter(([k]) => band ? ['wood', 'hides', 'clothing'].includes(k) : k !== 'peat' || st.store.peat > 0 || st.works.some(w => w.type === 'peatbank')).map(([k, name]) => [name, Math.floor(st.store[k] || 0), dif(k), k])
      .concat(band ? [] : [['Pots and jars', Math.floor(st.pots || 0), dif('pots')], ['Houses', st.houses]]), !!chg);
    if (!band) {
      const rows = (st.works || []).map(w => [WORK_LONG[w.type], (w.hands >= 0.5 ? `${Math.round(w.hands)} hand${Math.round(w.hands) === 1 ? "" : "s"}` : w.resting ? "enough in store" : "idle") + (w.type === 'wood' ? '' : `, ${leftWords(w).toLowerCase()}`)]);
      const unbuilt = b => {
        if (!b.paid) { const short = Object.entries(BUILD_COST[b.type]).filter(([k, n]) => (st.store[k] || 0) < n).map(([k]) => k); return short.length ? 'waiting for ' + short.join(' and ') : 'wants ' + costWords(b.type); }
        if (b.raised > 0) return 'being raised';
        return (state.season + 3) % 4 > 1 ? 'waits for spring' : 'waiting for hands';
      };
      for (const b of st.buildings || []) {
        rows.push([WORK_LONG[b.type], !b.built ? unbuilt(b)
          : WORKSHOPS.includes(b.type) ? (b.hands >= 0.5 ? `${Math.round(b.hands)} hand${Math.round(b.hands) === 1 ? '' : 's'}` : b.resting ? 'enough in store' : 'idle') : 'raised']);
        if (b.bloom) rows.push([WORK_LONG.bloomery, b.bloom.built ? 'raised' : unbuilt(b.bloom)]);
      }
      if (st.coppices?.length) rows.push([st.coppices.length === 1 ? 'Coppice' : `Coppices (${st.coppices.length})`, st.lastYear ? `${Math.round(st.lastYear.coppiced || 0)} wood cut last year` : 'growing']);
      if (st.pastures?.length) rows.push([st.pastures.length === 1 ? 'Pasture' : `Pastures (${st.pastures.length})`, st.lastYear && st.lastYear.wool != null ? `${Math.round(st.lastYear.wool)} wool shorn, ${Math.round(st.lastYear.hidesBeasts || 0)} hides last year` : 'being hedged']);
      if (!rows.length) rows.push(['None set', '']);
      table('Works', rows);
    }
    if (tradeOpen()) {
      sheet.append(h('h3', '', 'Trade'));
      const ch = h('div', 'chron');
      for (const l of state.trade.log.slice(-6).reverse()) {
        if (l.note) { ch.append(h('p', '', `Year ${l.year}: ${l.note}`)); continue; }
        const o = listGoods(l.out), i = listGoods(l.in);
        ch.append(h('p', '', `Year ${l.year}: ${o ? 'sent ' + o : 'sent nothing'}; ${i ? 'got ' + i : 'got nothing'}.`));
      }
      if (!state.trade.log.length) ch.append(h('p', '', 'No trade run has gone out yet.'));
      sheet.append(ch);
    }
    const y = st.lastYear;
    if (y) {
      const d = y.deaths;
      table(`Last year (year ${state.year - 1})`, [
        ...(band ? [] : [['Grain reaped', y.harvest]]), ['Born', y.births],
        ['Died of age', d.age], ['Died in childbed', d.childbirth], ['Died of sickness', d.sickness], ['Died of hunger', d.hunger],
        ['Died of cold', d.cold || 0], ['Wood for cooking', Math.round(y.cooked || 0)], ['Wood for warmth', Math.round(y.warmed || 0)], ['Wood for building', Math.round(y.builtWood || 0)],
      ]);
    } else sheet.append(h('p', 'sub', 'No full year yet.'));

    sheet.append(h('h3', '', 'Folk over the years'));
    const cv = h('canvas', 'spark');
    cv.width = 300; cv.height = 60;
    sheet.append(cv);
    const g = cv.getContext('2d');
    const hist = st.history.slice(-60);
    g.fillStyle = '#d8c9a3'; g.fillRect(0, 59, 300, 1);
    if (hist.length) {
      const max = Math.max(...hist.map(r => r.folk), 1), bw = 300 / 60;
      g.fillStyle = '#6b4a2b';
      hist.forEach((r, i) => { const bh = Math.max(1, Math.round(r.folk / max * 56)); g.fillRect(Math.floor(i * bw), 59 - bh, Math.max(1, Math.floor(bw) - 1), bh); });
      sheet.append(h('p', 'sub', `Most: ${max}. Each bar is one year.`));
    } else sheet.append(h('p', 'sub', 'Nothing yet.'));

    sheet.append(h('h3', '', 'Chronicle'));
    const ch = h('div', 'chron');
    for (const c of state.chronicle.slice(-15).reverse()) ch.append(h('p', '', c.text));
    if (!state.chronicle.length) ch.append(h('p', '', 'Nothing of note yet.'));
    sheet.append(ch);
  }

  function drawJobs() {
    const st = state.settlements[0];
    jsheet.textContent = '';
    jsheet.append(h('h2', '', 'Jobs'));
    if (st.kind === 'band') { jsheet.append(h('p', 'sub', 'The band shares its work round the fire. Settle to set folk to jobs.')); return; }
    const board = boardOf(st), last = st.jobsLast || { hands: {}, idle: 0, managed: 0 };
    const folk = folkOf(st), need = stewardsNeeded(st), n = board.stewards;
    const act = f => () => { f(); drawJobs(); };
    const btn = (label, title, f, cls = '') => { const b = h('button', 'btn small ' + cls, label); if (title) b.title = title; b.addEventListener('click', act(f)); return b; };
    const sline = h('div', 'jline');
    sline.append(h('strong', 'grow', `Stewards: ${n}`), btn('−', 'Fewer stewards', () => setStewards(st, n - 1)), btn('+', 'More stewards', () => setStewards(st, n + 1)));
    jsheet.append(sline, h('p', 'sub', `Needed: ${need} for ${folk} folk.`));
    if (!n) jsheet.append(h('p', 'sub', 'No stewards. Hands go down the board in your order.'));
    else if (n < need) jsheet.append(h('p', 'sub', `They look after ${Math.min(folk, n * FOLK_PER_STEWARD)} of ${folk} folk; the rest work by your order.`));
    const aims = h('div', 'aims' + (n ? '' : ' dim'));
    for (const [a, name] of [['needs', 'Fill needs'], ['food', 'Food'], ['wood', 'Wood and building'], ['crafts', 'Crafts']]) {
      const b = btn(name, 'What the stewards see to first', () => setAim(st, a), board.aim === a ? 'on' : '');
      aims.append(b);
    }
    jsheet.append(aims);
    if (n && st.gaps) {
      const names = { food: 'food', wood: 'wood', build: 'building stone', cloth: 'clothing', tools: 'tools' };
      const short = Object.keys(names).filter(k => st.gaps[k] > 0.15).map(k => names[k]);
      jsheet.append(h('p', 'sub', short.length ? 'Short of: ' + short.join(', ') + '.' : 'Nothing is short.'));
    }
    const has = {
      fields: st.fields.length > 0, coppice: !!st.coppices?.length, mill: true, bake: true, flocks: !!st.pastures?.length, herd: st.herd > 0, fish: !!st.dockHands,
      build: (st.buildings || []).some(b => !b.built || b.bloom && !b.bloom.built),
    };
    for (const k of WORKSHOPS) has[k] = (st.buildings || []).some(b => b.type === k);
    has.burners = !!st.coppices?.length && has.smithy;
    has.carry = tradeOpen();
    has.trade = tradeOpen() && (st.buildings || []).some(b => b.type === 'market' && b.built);
    const sites = {};
    for (const w of st.works || []) sites[w.type] = (sites[w.type] || 0) + 1;
    const NAMES = { fields: 'Fields', mill: 'Millers', bake: 'Bakers', herd: 'Herd', flocks: 'Flocks', fish: 'Fishing', build: 'Building', smithy: 'Smithy', weaver: 'Weaving shed', tannery: 'Tannery',
      wood: 'Woodcutters', peatbank: 'Peat cutters', coppice: 'Coppice', burners: 'Burners', quarry: 'Quarry', claypit: 'Clay pit', mine: 'Copper mine', bogpit: 'Bog pits', ironmine: 'Iron mine', carry: 'Carriers', trade: 'Traders' };
    const TIPS = { carry: 'Carry goods on the trade runs. Taken as the runs ask; away the whole season.',
      trade: `Traders at the market buy and sell by its orders (Trade tab). Up to ${MARKET_CREW}; more of them move more goods and strike better bargains.` };
    jsheet.append(h('h3', '', 'The board'));
    const grid = h('div', 'jobgrid');
    grid.append(h('span', 'hd', ''), h('span', 'hd', 'Job'), h('span', 'hd n', 'Hands'), h('span', 'hd c', 'Crew'), h('span', 'hd', ''));
    const shown = board.order.filter(k => has[k] || sites[k]);
    shown.forEach((k, i) => {
      const mv = h('span', 'mv');
      // moves step past rows not shown here, so a click always passes a row in view
      const up = h('button', 'btn small tiny', '▲'), dn = h('button', 'btn small tiny', '▼');
      up.title = 'Higher on the board'; dn.title = 'Lower on the board';
      up.disabled = i === 0; dn.disabled = i === shown.length - 1;
      mv.append(up, dn);
      const crew = h('span', 'c');
      if (asNeeded(k)) crew.append(h('em', '', 'as needed'));
      else {
        const lim = board.limit[k] ?? 0, tip = 'Hands past the usual crew bring in half as much';
        const minus = btn('−', tip, () => setCrew(st, k, lim - 1), 'tiny'), plus = btn('+', tip, () => setCrew(st, k, lim + 1), 'tiny');
        minus.disabled = lim <= 0; plus.disabled = lim >= maxCrew(st, k);
        crew.append(minus, h('span', 'cn', (sites[k] > 1 ? `${lim} each` : `${lim}`)), plus);
      }
      const lock = btn(board.lock[k] ? 'Locked' : 'Lock', 'The stewards leave a locked job as you set it', () => toggleLock(st, k), 'tiny lock' + (board.lock[k] ? ' on' : ''));
      const jn = h('span', 'jn', NAMES[k] || k);
      if (TIPS[k]) jn.title = TIPS[k];
      grid.append(mv, jn, h('span', 'n', String(Math.round(last.hands[k] || 0))), crew, lock);
      // under the second of the bread rows: what bread fed last year, and what most held it back
      if ((k === 'mill' || k === 'bake') && shown.indexOf(k === 'mill' ? 'bake' : 'mill') < i) {
        const b = breadOf(st);
        if (b && b.all) grid.append(h('span', 'jnote', `Bread for about ${about(b.breadFolk)} of ${folk} folk last year.` + (b.why.length ? ' ' + BREAD_WHY[b.why[0]][0] : '')));
      }
      // each camp: what a hand brought in last season (as in spring or autumn) and the trees left in reach
      if (k === 'wood') (st.works || []).filter(w => w.type === 'wood').forEach((w, j) => {
        const trees = w.standing ?? 0, thin = trees < CAMP_THIN;
        const yieldW = (w.perHand ? `${w.perHand.toFixed(1)} a hand` : 'not yet worked') + (w.hands >= 0.5 ? '' : w.resting ? ', resting' : ', idle');
        const line = h('span', 'camp' + (thin ? ' thin' : ''), `Camp ${j + 1}: ${yieldW}, ${trees ? trees + ' trees' : 'cleared'}${thin && trees ? ', thin' : ''}`);
        line.title = thin ? 'Few trees left in reach: its cutters bring in less. Set a new camp in standing woods.' : 'Wood a hand brings in a spring or autumn, and the trees left in reach';
        grid.append(h('span', '', ''), line);
      });
      up.addEventListener('click', () => { const t = shown[i - 1]; while (board.order.indexOf(k) > board.order.indexOf(t)) moveJob(st, k, -1); drawJobs(); });
      dn.addEventListener('click', () => { const t = shown[i + 1]; while (board.order.indexOf(k) < board.order.indexOf(t)) moveJob(st, k, +1); drawJobs(); });
    });
    jsheet.append(grid);
    jsheet.append(h('p', 'sub', `Idle, foraging: ${Math.round(last.idle || 0)}`));
    if (st.houseWood > 0) jsheet.append(h('p', 'sub warn', `Crowded. New houses wait for ${st.houseWood} more wood, past what is kept for the fires.`));
  }

  const aboutFolk = nb => { const n = roughFolk(nb); return n >= 20 ? Math.round(n / 10) * 10 : n; };
  // goods to step through: those the side has some of first, then every other
  const cycle = (cur, store, dir = 1) => {
    const all = Object.keys(BASE), has = all.filter(g => (store[g] || 0) >= 1), rest = all.filter(g => !has.includes(g));
    const list = has.concat(rest), i = list.indexOf(cur);
    return list[(i + dir + list.length) % list.length];
  };
  const stepN = (n, dir) => dir > 0 ? (STEPS.find(v => v > n) ?? STEPS[STEPS.length - 1]) : ([...STEPS].reverse().find(v => v < n) ?? STEPS[0]);
  function drawTrade() {
    const st = state.settlements[0], T = state.trade;
    tsheet.textContent = '';
    tsheet.append(h('h2', '', 'Trade'));
    if (!T || !T.open) { tsheet.append(h('p', 'sub', 'No one has come to trade yet.')); return; }
    const nb = state.neighbours && state.neighbours[0];
    const changed = () => { on.save && on.save(); drawTrade(); };
    const btn = (label, title, f, cls = '') => { const b = h('button', 'btn small ' + cls, label); if (title) b.title = title; b.addEventListener('click', e => { f(e); changed(); }); return b; };
    const cap = w => w ? w[0].toUpperCase() + w.slice(1) : w;
    const known = knownVillages(state).slice().sort((a, b) => (a.dead - b.dead) || ((a.days ?? 99) - (b.days ?? 99)) || a.id - b.id);
    const byId = id => (state.neighbours || []).find(n => n.id === id);
    const canRun = v => v && !v.dead && !v.far && v.days != null && v.days <= LINK_DAYS;
    const live = known.filter(canRun);
    const TIMES = ['', 'once', 'twice', 'three times'];
    if (known.length) tsheet.append(h('h3', '', 'Villages we know'));
    for (const v of known) {
      const box = h('div', 'vil' + (v.dead ? ' ruin' : '')), head = h('div', 'vhead');
      head.append(h('b', '', v.name));
      if (canRun(v)) { const b = btn('Trade', `Set a trade run to ${v.name}`, () => addRun(state, st, v.id), 'vrun'); b.dataset.to = v.id; head.append(b); }
      box.append(head);
      box.dataset.village = v.id;
      const kv = knownOf(state, v);
      if (kv && !kv.live) {
        // known only as last seen or heard (the fog): the snapshot, and when and how
        const HOW = { seen: 'Seen', trade: 'Heard from traders', word: "Pedlar's word" };
        const nm = gs => gs.map(g => TGOOD[g]).join(', ') || 'nothing';
        const n = kv.folk >= 20 ? Math.round(kv.folk / 10) * 10 : kv.folk;
        box.append(h('p', '', kv.dead ? 'A ruin. No smoke rises.' : `${cap(KIND_FOLK[kv.kind] || 'folk')}, about ${n} folk${kv.fishing ? ', with boats' : ''}.`));
        if (!kv.dead) box.append(h('p', 'sub', `Plenty: ${nm(kv.plenty)}. Short: ${nm(kv.short)}.`));
        box.append(h('p', 'sub', `${HOW[kv.how] || 'Heard'}, year ${kv.year}.`));
      } else if (v.dead) box.append(h('p', 'sub', 'A ruin. No smoke rises.'));
      else {
        const way = v.far || v.days == null ? 'No way we know of.' : cap(wayWords(v)) + '.';
        box.append(h('p', '', `${cap(KIND_FOLK[v.kind] || 'folk')}, about ${aboutFolk(v)} folk, ${trendOf(v)}, ${fareOf(v)}. ${way} ${cap(bearingWord(v.bearing || 0))} to us.`));
        const ps = plentyShort(v), nm = gs => gs.map(g => TGOOD[g]).join(', ') || 'nothing';
        box.append(h('p', 'sub', `Plenty: ${nm(ps.plenty)}. Short: ${nm(ps.short)}.`));
        const notes = [];
        if (v.founded) { const f = byId(v.founded.from); notes.push(`Founded${f ? ' from ' + f.name : ''} in year ${v.founded.year}.`); }
        const hp = (v.helped || {})[0]; if (hp) notes.push(`We helped them ${TIMES[hp] || hp + ' times'} in hard times.`);
        const ps2 = [...new Set((v.dealt || []).slice().reverse().map(d => d.with))].map(byId).filter(Boolean).slice(0, 2).map(x => x.name);
        if (ps2.length) notes.push(`Trades with ${ps2.join(' and ')}.`);
        if (v === nb) { const w = waitWords(v); if (w) notes.push(w); }
        if (notes.length) box.append(h('p', 'sub', notes.join(' ')));
      }
      tsheet.append(box);
    }
    tsheet.append(h('h3', '', 'Trade runs'));
    if (!T.runs.length) tsheet.append(h('p', 'sub', 'No trade runs. Set one to send goods out.'));
    for (const r of T.runs) {
      const to = (state.neighbours || []).find(n => n.id === r.to) || nb;
      const row = h('div', 'trow');
      const amt = btn(`Send ${r.n}`, 'How much to send. Click for more; shift-click or right-click for less.', e => {
        setRun(state, r.id, { n: stepN(r.n, e.shiftKey ? -1 : 1) });
      });
      amt.addEventListener('contextmenu', e => { e.preventDefault(); setRun(state, r.id, { n: stepN(r.n, -1) }); changed(); });
      const give = btn(TGOOD[r.give], 'What we send. Click for another good; shift-click goes back.', e => setRun(state, r.id, { give: cycle(r.give, st.store, e.shiftKey ? -1 : 1) }));
      const getB = btn(TGOOD[r.get], 'What we ask for. Click for another good; shift-click goes back.', e => {
        let g = cycle(r.get, to ? to.store : {}, e.shiftKey ? -1 : 1); if (g === r.give) g = cycle(g, to ? to.store : {}, e.shiftKey ? -1 : 1);
        setRun(state, r.id, { get: g });
      });
      const when = btn(whenWords(r.when), 'When the carriers go. Click to change.', () => {
        const w = r.when.length >= 4 ? [0] : r.when[0] === 3 ? [0, 1, 2, 3] : [r.when[0] + 1];
        setRun(state, r.id, { when: w });
      });
      const c = carriersFor(to, r.n, r.when.length >= 4 ? 0 : r.when[0]);
      const toB = btn(to ? to.name : '?', 'Which village the run goes to. Click for another within nine days.', () => {
        if (!live.length) return;
        const i = live.findIndex(v => v.id === r.to);
        setRun(state, r.id, { to: live[(i + 1) % live.length].id });
      }, 'tov');
      const x = btn('x', 'Stop this trade run', () => stopRun(state, r.id), 'tiny stop');
      // two lines a run: what goes for what, then when, who carries it, and the stop
      const what = h('div', 'tline'), how = h('div', 'tline');
      what.append(amt, give, h('span', '', 'for'), getB, h('span', 'about', (n => n > 0 ? `about ${n}` : 'none')(aboutRun(state, st, r))));
      how.append(toB, when, h('span', 'carry', to && to.way === 'sea' ? `${Math.ceil(c / 4)} boat${Math.ceil(c / 4) === 1 ? '' : 's'}, ${c} carriers` : `${c} carrier${c === 1 ? '' : 's'}`), x);
      row.append(what, how);
      row.dataset.run = r.id;
      tsheet.append(row);
      if (r.last) tsheet.append(h('p', 'last', r.last));
    }
    const first = nb && !nb.dead ? nb : live[0];
    const nr = btn('New run', 'Set a new trade run', () => addRun(state, st, first.id), 'newrun');
    nr.disabled = !first;
    tsheet.append(nr);
    // the market (Dustin 2026-12-03): Auto or by orders, what moved last season, the reeve's word
    tsheet.append(h('h3', '', 'Market'));
    if (!hasMarket(st)) tsheet.append(h('p', 'sub', `A market lets traders run the trade for us (Works tab, K; ${MARKET_FOLK} folk or more).`));
    else {
      const M = marketOf(state);
      const mode = h('div', 'tline mmode');
      const auto = btn('Auto', 'The traders buy what runs short and sell what piles up, by the village\'s own needs', () => { M.auto = true; }, M.auto ? 'on' : '');
      const ord = btn('By orders', 'The traders keep to the orders set below, good by good', () => { M.auto = false; }, M.auto ? '' : 'on');
      mode.append(auto, ord);
      tsheet.append(mode);
      tsheet.append(h('p', 'last', marketWords(M.lastAt != null && M.lastAt >= state.year * 4 + state.season - 1 ? M : null)));
      tsheet.append(h('p', 'last', marketAdvice(state, st)));
      if (!M.auto) {
        const stepO = (v, dir, kind) => { const L = [null, ...MARKET_STEPS.filter(n => kind === 'sell' || n > 0)], i = L.indexOf(v ?? null); return L[Math.max(0, Math.min(L.length - 1, (i < 0 ? 0 : i) + dir))]; };
        const grid = h('div', 'mgrid');
        grid.append(h('span', 'hd', 'Good'), h('span', 'hd n', 'Have'), h('span', 'hd', 'Sell past'), h('span', 'hd', 'Buy under'));
        for (const g of marketGoods()) {
          const o = M.orders[g] || {};
          const step = kind => {
            const v = o[kind];
            const b = btn(v == null ? '-' : String(v), (kind === 'sell' ? 'Keep this many and sell the rest' : 'Buy when the store falls under this') + '. Click for more; shift-click or right-click for less.',
              e => setOrder(state, g, kind, stepO(v, e.shiftKey ? -1 : 1, kind)), 'tiny mstep');
            b.addEventListener('contextmenu', e => { e.preventDefault(); setOrder(state, g, kind, stepO(v, -1, kind)); changed(); });
            b.dataset.good = g; b.dataset.kind = kind;
            return b;
          };
          grid.append(h('span', '', TGOOD[g][0].toUpperCase() + TGOOD[g].slice(1)), h('span', 'n', String(Math.floor(st.store[g] || 0))), step('sell'), step('buy'));
        }
        tsheet.append(grid);
      }
    }
    tsheet.append(h('h3', '', 'Kept'));
    const keep = h('div', 'keep');
    keep.title = 'Kept goods are never sent away.';
    for (const g of ['food', ...Object.keys(BASE)]) {
      const lab = h('label', ''), cb = h('input');
      cb.type = 'checkbox'; cb.checked = !!T.keep[g]; cb.dataset.good = g;
      cb.addEventListener('change', () => { toggleKeep(state, g); changed(); });
      lab.title = 'Kept goods are never sent away.';
      lab.append(cb, h('span', '', g === 'food' ? 'A year of food' : TGOOD[g][0].toUpperCase() + TGOOD[g].slice(1)));
      keep.append(lab);
    }
    tsheet.append(keep);
    const nw = (state.news || []).filter(n => !state.known || (n.ids || []).every(i => { const v = byId(i); return !v || knownOf(state, v); })).slice(-8).reverse();
    if (nw.length) {
      tsheet.append(h('h3', '', 'News'));
      const box = h('div', 'news');
      for (const n of nw) box.append(h('p', '', `Year ${n.year}: ${n.text}`));
      tsheet.append(box);
    }
  }
  // the neighbour's ask, shown while it stands
  let askShown = null;
  function drawAsk() {
    const a = state && state.trade && state.trade.ask;
    const key = a ? `${a.to}.${a.year}.${a.season}` : null;
    if (key === askShown) return;
    askShown = key;
    if (!a) { tradeAsk.style.display = 'none'; return; }
    const nb = (state.neighbours || []).find(n => n.id === a.to);
    tradeAsk.textContent = '';
    const row = h('div', 'row'), yes = h('button', 'btn yes', 'Give'), no = h('button', 'btn no', 'Refuse');
    yes.title = 'Send what they ask'; no.title = 'Send nothing';
    const close = v => { tradeAsk.style.display = 'none'; askShown = null; on.answerAsk && on.answerAsk(v); };
    yes.addEventListener('click', () => close(true)); no.addEventListener('click', () => close(false));
    row.append(no, yes);
    tradeAsk.append(h('span', '', `${nb ? nb.name : 'Our neighbours'} ask${nb ? 's' : ''} for ${a.n} ${TGOOD[a.give]}; they offer ${a.m} ${TGOOD[a.get]}.`), row);
    tradeAsk.style.display = 'flex';
  }

  // the Folk tab: the reeve, the folk's heart and each voice, promises, and what has lately passed
  const moodBar = m => {
    const b = h('span', 'mbar'), f = h('span', m >= 50 ? 'good' : m >= 35 ? 'mid' : 'bad');
    f.style.width = Math.max(0, Math.min(100, m)) + '%'; b.append(f); b.title = moodWord(m); return b;
  };
  function drawFolk() {
    const st = state.settlements[0], band = st.kind === 'band';
    fsheet.textContent = '';
    fsheet.append(h('h2', '', 'Folk'));
    fsheet.append(h('h3', '', 'The reeve'));
    const r = reeveOf(state);
    const btn = (label, f) => { const b = h('button', 'btn small', label); b.addEventListener('click', () => { f(); render(); }); return b; };
    if (band) fsheet.append(h('p', 'sub', 'The band has no reeve while it wanders.'));
    else if (r && r.on) {
      fsheet.append(h('p', '', `The reeve runs the jobs board. He is ${LEAN_WORDS[r.lean] || 'steady'}.`),
        h('p', 'small it', 'Lock a row on the Jobs tab to keep it as you set it.'),
        btn('Run the board yourself', () => on.setReeve && on.setReeve(false)));
      const lab = h('label', 'toggle'), cb = h('input');
      cb.type = 'checkbox'; cb.checked = reeveBuilds(state);
      cb.addEventListener('change', () => { on.setReeveBuilds && on.setReeveBuilds(cb.checked); render(); });
      lab.append(cb, h('span', '', 'Reeve builds in marks'));
      fsheet.append(lab, h('p', 'small it', 'Mark ground on the Works tab (G) and he lays what he would ask for there.'));
      const last = st.reeveLast;
      if (last) fsheet.append(h('p', 'small', `Last laid in the marks: ${WORK_NAMES[last.work] || last.work}, ${SEASONS[last.season].toLowerCase()} of year ${last.year}.`));
    } else {
      fsheet.append(h('p', '', 'You run the jobs board yourself.'), btn('Name a reeve', () => on.setReeve && on.setReeve(true)));
    }
    const world = on.world ? on.world() : null;
    let says = [];
    if (!band && r) try { says = reeveSays(state, world); } catch (e) { says = []; }
    if (says.length) {
      fsheet.append(h('p', 'sub', 'The reeve would have you set'));
      for (const p of says) {
        const row = h('div', 'prop');
        const b = h('button', 'btn small', 'Set it');
        b.addEventListener('click', () => { on.pick && on.pick(p.work); setTab('works'); });
        row.append(h('span', '', p.why), b);
        fsheet.append(row);
      }
    }
    drawDaughters(btn);
    const heart = Math.round(heartOf(state));
    fsheet.append(h('h3', '', "The folk's heart"));
    fsheet.append(h('p', '', moodWord(heart)), moodBar(heart));
    for (const v of voicesView(state)) {
      const box = h('div', 'voice'), head = h('div', 'vhead');
      head.append(h('b', '', v.name), h('span', 'small', v.byAge ? `(about ${v.size} folk)` : `(${v.size} hands)`), h('span', '', v.word));
      box.append(head, moodBar(v.mood), h('p', 'small it', v.about));
      for (const [n, w] of v.why) box.append(h('p', 'small', `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)} ${w}`));
      fsheet.append(box);
    }
    const pr = promisesView(state);
    if (pr.length) {
      fsheet.append(h('h3', '', 'Promises'));
      for (const p of pr) fsheet.append(h('p', 'small', `${p.voice}: ${p.words} (by year ${p.by})`));
    }
    fsheet.append(h('h3', '', 'Lately'));
    const log = ((state.voices && state.voices.log) || []).slice(-8).reverse();
    if (!log.length) fsheet.append(h('p', 'sub', 'Nothing of note yet.'));
    else { const box = h('div', 'news'); for (const l of log) box.append(h('p', '', `Year ${l.year}. ${l.text}`)); fsheet.append(box); }
  }
  // daughter villages (roadmap phase 4): parties on the way, then each daughter's bond, order, reeve and gifts
  function drawDaughters(btn) {
    if (!state.living) return;
    const ds = D.daughtersOf(state), ps = D.partiesOf(state), advice = D.foundingAdvice(state);
    if (!ds.length && !ps.length && !advice) {
      fsheet.append(h('h3', '', 'Daughter villages'), h('p', 'small it', 'Press M and tap an empty place on land we know to send a party to found a village.'));
      return;
    }
    fsheet.append(h('h3', '', 'Daughter villages'));
    if (advice) fsheet.append(h('p', 'small', `The reeve says: ${advice}`));
    for (const p of ps) fsheet.append(h('p', 'small', `${p.bands.reduce((a, k) => a + k, 0)} folk are on the ${p.by === 'sea' ? 'water' : 'road'} to ${p.name}, led by a reeve ${D.LEAN_ABOUT[p.lean].split(',')[0]}.`));
    const save = () => { on.save && on.save(); };
    for (const nb of ds) {
      const d = nb.daughter, box = h('div', 'voice'), head = h('div', 'vhead');
      head.append(h('b', '', nb.name), h('span', 'small', `about ${roughFolk(nb)} folk`), h('span', '', `bond: ${D.bondWord(d.bond)}`));
      box.append(head, moodBar(d.bond));
      box.append(h('p', 'small', `Founded in year ${d.year}. ${nb.last.fed >= 0.97 ? 'Well fed' : nb.last.fed >= 0.8 ? 'Short of food' : 'Hungry'}. Its reeve is ${D.LEAN_ABOUT[d.lean]}.`));
      if (D.isDistant(nb)) box.append(h('p', 'small', 'They pay our orders no heed now. Trade, gifts and help in hard times would win them back.'));
      const orders = h('div', 'row fr');
      for (const o of D.ORDERS) { const b = btn(D.ORDER_WORDS[o], () => { D.setOrder(state, nb.id, o); save(); }); b.title = D.ORDER_ABOUT[o]; b.classList.toggle('on', d.order === o); orders.append(b); }
      box.append(h('p', 'small it', `Order: ${D.ORDER_ABOUT[d.order]}`), orders);
      if (d.order === 'surplus' && d.sent && Object.keys(d.sent).length) box.append(h('p', 'small', `Last autumn they sent ${listGoods(d.sent)}.`));
      const gifts = h('div', 'row fr'); gifts.append(h('span', 'small', 'Send:'));
      for (const gd of D.giftGoods()) { const b = btn(`${D.giftSize(gd)} ${TGOOD[gd] || gd}`, () => { D.giftTo(state, nb.id, gd); save(); }); b.title = `A gift from our stores. It warms the bond.`; b.disabled = (state.settlements[0].store[gd] || 0) < 1; gifts.append(b); }
      const reeves = h('div', 'row fr'); reeves.append(h('span', 'small', 'New reeve:'));
      for (const l of D.LEANS) if (l !== d.lean) { const b = btn(D.LEAN_SHORT[l], () => { D.newReeve(state, nb.id, l); save(); }); b.title = `Put in a reeve who is ${D.LEAN_ABOUT[l]}. The folk there take it ill.`; reeves.append(b); }
      box.append(gifts, reeves);
      if (on.visit) { const b = btn('Go there', () => on.visit(nb.id)); b.title = 'See the village close up'; box.append(b); }
      fsheet.append(box);
    }
  }
  // the folk's card over the map, while it waits
  let cardShown = null;
  function drawCard() {
    const c = state && !lastUI.choosing ? openCard(state) : null;
    if (c === cardShown && (!c || vcard.style.display === 'flex')) return;
    cardShown = c;
    if (!c) { vcard.style.display = 'none'; return; }
    vcard.textContent = '';
    const row = h('div', 'row');
    c.opts.forEach((o, i) => {
      const b = h('button', 'btn', o.label);
      b.addEventListener('click', () => { vcard.style.display = 'none'; on.answerCard && on.answerCard(i); });
      row.append(b);
    });
    vcard.append(h('strong', '', c.title), h('span', '', c.text), row);
    if (c.opts[c.advise]) vcard.append(h('span', 'advise', `The reeve says: ${c.opts[c.advise].label.toLowerCase()}.`));
    vcard.style.display = 'flex';
  }

  function render() {
    if (tab === 'trade' && !tradeOpen()) tab = 'works';
    tabBtns.trade.style.display = tradeOpen() ? '' : 'none';
    trade.style.display = tab === 'trade' ? '' : 'none';
    drawAsk();
    drawCard();
    const s = state, ui = lastUI;
    const st = s.settlements[0];
    const band = st.kind === 'band';
    for (const [k, b] of Object.entries(tabBtns)) b.classList.toggle('on', k === tab);
    worksPane.style.display = tab === 'works' ? '' : 'none';
    if (tab !== 'works') hideTip();
    ledger.style.display = tab === 'ledger' ? '' : 'none';
    jobs.style.display = tab === 'jobs' ? '' : 'none';
    folkPane.style.display = tab === 'folk' ? '' : 'none';
    for (const [k, b] of pickBtns) { b.classList.toggle('on', ui.works === k); b.style.display = (band || (LATER[k] && !LATER[k](st, state))) ? 'none' : ''; }
    row.style.display = band ? 'none' : '';
    marksBox.style.display = band ? 'none' : '';
    bandNote.style.display = band ? '' : 'none';
    marksBtn.classList.toggle('on', !!ui.marksOpen);
    marksRow.style.display = ui.marksOpen ? '' : 'none';
    for (const [k, b] of markBtns) b.classList.toggle('on', ui.marking === k);
    hint.textContent = ui.marking && !band ? 'Drag over the land to mark it. Right click or Esc to stop.' : ui.works && !band ? HINTS[ui.works] : 'Choose a work, then click the land to set it. Right click to stop.';
    hint.style.display = band ? 'none' : '';
    settleBtn.style.display = ui.canSettle ? '' : 'none';
    rationBtn.textContent = ''; rationBtn.append(h('small', '', 'Rations'), h('span', '', RATIONS[s.ration]));
    if (tab === 'ledger') { const y = pbody.scrollTop; drawLedger(); pbody.scrollTop = y; }
    if (tab === 'jobs') { const y = pbody.scrollTop; drawJobs(); pbody.scrollTop = y; }
    if (tab === 'folk') { const y = pbody.scrollTop; drawFolk(); pbody.scrollTop = y; }
    if (tab === 'trade') { const y = pbody.scrollTop; drawTrade(); pbody.scrollTop = y; }
  }
  function showBanner(title, line) { api.banner(title, line); }

  const api = {
    update(s, ui) {
      state = s; lastUI = ui;
      const st = s.settlements[0];
      const seasons = Math.floor(storeTotal(st) / Math.max(1, needOf(st)));
      tFolk.textContent = `Folk ${folkOf(st)}`;
      tStore.textContent = seasons ? `Stores: ${seasons} season${seasons === 1 ? '' : 's'}` : 'Stores: scant';
      tWhen.textContent = `${SEASONS[s.season]}, year ${s.year}`;
      tHeart.style.display = s.voices ? '' : 'none';
      if (s.voices) tHeart.textContent = `Heart: ${moodWord(heartOf(s))}`;
      for (const [v, b] of speedBtns) b.classList.toggle('on', v === ui.speed);
      start.style.display = ui.choosing ? 'flex' : 'none';
      top.style.visibility = ui.choosing ? 'hidden' : '';
      const wasOpen = menu.style.display === 'flex';
      menu.style.display = ui.menu && !ui.choosing ? 'flex' : 'none';
      if (ui.menu && !wasOpen) { menuPage = 'main'; ask = null; drawMenu(); }
      if (ui.speed && banner.sticky) hideBanner();
      render();
    },
    openLedger,
    tab: k => setTab(k),
    hideBanner,
    banner(title, line, sticky = false) {
      banner.textContent = '';
      banner.append(h('strong', '', title), h('span', '', line));
      banner.style.display = 'flex';
      clearTimeout(banner.t);
      banner.sticky = sticky;
      if (!sticky) banner.t = setTimeout(() => { banner.style.display = 'none'; }, 4500);
    },
    isOpen: () => tab === 'ledger',
    tabNow: () => tab,
    menuPage: p => { menuPage = p; ask = null; drawMenu(); },
    asking: () => query.style.display === 'flex' || vcard.style.display === 'flex',
    ask(line, yesLabel, noLabel, answer) {
      hideBanner();
      query.textContent = '';
      const row = h('div', 'row'), yes = h('button', 'btn yes', yesLabel), no = h('button', 'btn no', noLabel);
      const close = v => { query.style.display = 'none'; answer(v); };
      yes.addEventListener('click', () => close(true)); no.addEventListener('click', () => close(false));
      row.append(no, yes); query.append(h('span', '', line), row);
      query.style.display = 'flex';
    },
    // the founding card: how many go, which reeve leads them, what they take; Send or Not now (Dustin 2026-12-02)
    found(plan, o) {
      hideBanner();
      let n = Math.min(o.start, plan.most), lean = o.leans[0];
      const extra = { grain: 0, tools: 0 };
      const draw = () => {
        query.textContent = '';
        const L = plan.land, pk = o.pack(n, extra);
        const way = `${plan.days === 1 ? "A day's" : plan.days + " days'"} ${plan.by === 'sea' ? 'sail' : 'walk'} from home.`;
        const nm = gs => gs.map(g => TGOOD[g] || g).join(', ') || 'nothing';
        query.append(h('strong', '', plan.ruin ? `Settle the ruins of ${L.name}` : `Found a village at ${L.name}`),
          h('span', '', `${way} The land could hold about ${Math.round((L.folk || 0) / 10) * 10} folk. Plenty: ${nm(L.plenty)}. Short: ${nm(L.short)}.`));
        const step = (label, f) => { const b = h('button', 'btn small', label); b.addEventListener('click', () => { f(); draw(); }); return b; };
        const r1 = h('div', 'row fr');
        r1.append(h('span', '', 'Who goes:'), step('−', () => { n = Math.max(o.min, n - 5); }), h('b', '', `${pk.folk} folk`), step('+', () => { n = Math.min(plan.most, n + 5); }));
        const r2 = h('div', 'row fr');
        r2.append(h('span', '', 'Their reeve:'));
        for (const l of o.leans) { const b = step(o.leanWords[l], () => { lean = l; }); b.classList.toggle('on', l === lean); r2.append(b); }
        const S = pk.store, list = Object.keys(S).filter(k => S[k] > 0).map(k => `${S[k]} ${TGOOD[k] || k}`);
        if (pk.herd) list.push(`${pk.herd} beasts`); if (pk.flock) list.push(`${pk.flock} sheep`);
        const r3 = h('div', 'row fr');
        r3.append(h('span', '', 'Send more:'), step(`Grain +20${extra.grain ? ' (' + extra.grain + ')' : ''}`, () => { extra.grain += 20; }), step(`Tools +5${extra.tools ? ' (' + extra.tools + ')' : ''}`, () => { extra.tools += 5; }));
        if (extra.grain || extra.tools) r3.append(step('Less', () => { extra.grain = 0; extra.tools = 0; }));
        const row = h('div', 'row'), yes = h('button', 'btn yes', 'Send them'), no = h('button', 'btn no', 'Not now');
        yes.addEventListener('click', () => { query.style.display = 'none'; o.send(n, extra, lean); });
        no.addEventListener('click', () => { query.style.display = 'none'; });
        row.append(no, yes);
        query.append(r1, r2, h('span', 'small', `${pk.bands[2] + pk.bands[3]} grown, ${pk.bands[1] + pk.bands[0]} young, ${pk.bands[4]} old. The reeve packs: ${list.join(', ') || 'little'}.`), r3,
          h('span', 'small' + (pk.homeSeasons < 2 ? ' warn' : ''), pk.homeSeasons < 1 ? 'Home would be left with scant food.' : `Home keeps about ${pk.homeSeasons} season${pk.homeSeasons === 1 ? '' : 's'} of food.`),
          h('span', 'small it', 'They walk this season and found the village as the next begins. Winter roads cost a few.'), row);
        query.style.display = 'flex';
      };
      draw();
    },
  };
  return api;
}
