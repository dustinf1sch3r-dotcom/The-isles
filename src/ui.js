// The bars and the ledger, drawn over the map.
import { SEASONS, RATIONS, GOODS, BAND_NAMES, BUILD_COST, WORKSHOPS, folkOf, needOf, storeTotal, leftWords, bloomeryAllowed, hasBloomery, ironMineAllowed } from './sim.js';

const GOOD_NAMES = { grain: 'Grain', fish: 'Fish', meat: 'Meat', milk: 'Milk', wild: 'Wild food' };
const MAT_NAMES = [['wood', 'Wood'], ['stone', 'Stone'], ['clay', 'Clay'], ['copper', 'Copper ore'], ['hides', 'Hides'], ['wool', 'Wool'],
  ['leather', 'Leather'], ['cloth', 'Cloth'], ['clothing', 'Clothing'], ['tools', 'Tools'], ['coppertools', 'Copper tools'], ['charcoal', 'Charcoal'], ['copperbar', 'Copper'],
  ['ironore', 'Iron ore'], ['ironbar', 'Iron'], ['irontools', 'Iron tools']];
export const WORK_NAMES = { field: 'Field', wood: 'Woodcutters', quarry: 'Quarry', claypit: 'Clay pit', mine: 'Copper mine', granary: 'Granary', longhouse: 'Longhouse',
  tannery: 'Tannery', weaver: 'Weaving shed', smithy: 'Smithy', bloomery: 'Bloomery', bogpit: 'Bog pit', ironmine: 'Iron mine' };
const WORK_LONG = { wood: "Woodcutters' camp", quarry: 'Quarry', claypit: 'Clay pit', mine: 'Copper mine', granary: 'Granary', longhouse: 'Longhouse',
  tannery: 'Tannery', weaver: 'Weaving shed', smithy: 'Smithy', bloomery: 'Bloomery', bogpit: 'Bog pit', ironmine: 'Iron mine' };
// choices that show only once the smith has come so far
const LATER = { bloomery: st => bloomeryAllowed(st), bogpit: st => bloomeryAllowed(st) || hasBloomery(st), ironmine: st => ironMineAllowed(st) };
export const cladWords = c => c >= 0.85 ? 'Well clad' : c >= 0.6 ? 'Decently clad' : c >= 0.35 ? 'Thin' : 'Ragged';
export const toolWords = st => st.ironShare >= 0.3 ? 'Iron tools' : st.copperShare >= 0.3 ? 'Copper tools' : st.tooled >= 0.9 ? 'Good tools' : st.tooled >= 0.45 ? 'Worn tools' : 'Few tools';
const costWords = t => Object.entries(BUILD_COST[t]).map(([k, n]) => `${n} ${k}`).join(' and ');
const HINTS = {
  field: 'Tap open grass near the village to break a field; tap a field to let it go.',
  wood: "Tap the edge of a wood to set a woodcutters' camp; tap a camp to close it.",
  quarry: 'Tap grey rock to open a quarry; tap a quarry to close it.',
  claypit: 'Tap a clay bank by the water to dig a pit; tap a pit to close it.',
  mine: 'Tap green-stained rock to sink a mine; tap a mine to close it.',
  granary: `Tap open ground to raise a granary. It costs ${costWords('granary')}.`,
  longhouse: `Tap open ground to raise a longhouse. It costs ${costWords('longhouse')}.`,
  tannery: `Tap open ground to raise a tannery. It costs ${costWords('tannery')}. Must stand near water.`,
  weaver: `Tap open ground to raise a weaving shed. It costs ${costWords('weaver')}.`,
  smithy: `Tap open ground to raise a smithy. It costs ${costWords('smithy')}.`,
  bloomery: `Tap the smithy to build a bloomery by it. It costs ${costWords('bloomery')}.`,
  bogpit: 'Tap rusty bog ground to dig for bog iron; tap a pit to close it.',
  ironmine: 'Tap red-streaked rock to sink an iron mine; tap a mine to close it.',
};
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

export function makeUI(view, on) {
  const top = h('div', 'bar top');
  const tFolk = h('span', 'cell'), tStore = h('span', 'cell'), tWhen = h('span', 'cell when');
  top.append(tFolk, tStore, tWhen);

  const bottom = h('div', 'bar bottom');
  const speeds = h('div', 'group');
  const speedBtns = [0, 1, 2, 4].map(v => {
    const b = h('button', 'btn speed', v ? v + '×' : '‖');
    b.setAttribute('aria-label', v ? `speed ${v}` : 'pause');
    b.addEventListener('click', () => on.speed(v));
    speeds.append(b);
    return [v, b];
  });
  const fieldsBtn = h('button', 'btn works', 'Works');
  fieldsBtn.addEventListener('click', () => on.works());
  // the row of things to set, just above the bottom bar
  const tray = h('div', 'tray');
  const row = h('div', 'worksrow');
  const pickBtns = Object.entries(WORK_NAMES).map(([k, name]) => {
    const b = h('button', 'btn pick', name);
    b.dataset.work = k;
    b.addEventListener('click', () => on.pick(k));
    row.append(b);
    return [k, b];
  });
  const rationBtn = h('button', 'btn ration', '');
  rationBtn.addEventListener('click', () => on.ration());
  const ledgerBtn = h('button', 'btn', 'Ledger');
  ledgerBtn.addEventListener('click', () => openLedger(true));
  const settleBtn = h('button', 'btn settle', 'Settle here');
  settleBtn.addEventListener('click', () => on.settle());
  bottom.append(speeds, fieldsBtn, settleBtn, rationBtn, ledgerBtn);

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

  const banner = h('div', 'banner');
  // a tap on the banner puts it away
  banner.addEventListener('click', () => { clearTimeout(banner.t); banner.style.display = 'none'; });

  // a question with two answers (pulling down cottages); the map stays in view below it
  const ask = h('div', 'ask');

  const hint = h('div', 'hint', HINTS.field);
  tray.append(hint, row);

  const ledger = h('div', 'ledger');
  const sheet = h('div', 'sheet');
  ledger.append(sheet);
  ledger.addEventListener('click', e => { if (e.target === ledger) openLedger(false); });
  view.append(top, bottom, tray, ledger, start, banner, ask);
  for (const el of [top, bottom, tray, ledger, start, banner, ask]) for (const ev of ['pointerdown', 'wheel']) el.addEventListener(ev, e => e.stopPropagation());

  let state = null, isOpen = false;
  function openLedger(v) { isOpen = v; ledger.style.display = v ? 'flex' : 'none'; if (v) drawLedger(); }

  function drawLedger() {
    const st = state.settlements[0];
    sheet.textContent = '';
    const head = h('div', 'shead');
    head.append(h('h2', '', st.name), Object.assign(h('button', 'btn close', 'Close'), { onclick: () => openLedger(false) }));
    sheet.append(head);
    sheet.append(h('p', 'sub', `${SEASONS[state.season]}, year ${state.year}. ${folkOf(st)} souls.`));

    const table = (title, rows) => {
      sheet.append(h('h3', '', title));
      const t = h('div', 'rows');
      for (const [a, b] of rows) { t.append(h('span', '', a), h('span', 'n', b)); }
      sheet.append(t);
    };
    const ages = [' (under 5)', ' (5 to 14)', ' (15 to 39)', ' (40 to 59)', ' (60 and over)'];
    const band = st.kind === 'band';
    table('Folk', st.bands.map((n, i) => [BAND_NAMES[i] + ages[i], n])
      .concat([['Clad', cladWords(st.clad == null ? 1 : st.clad)]], band ? [] : [['Tools', toolWords(st)]]));
    const goods = band ? ['meat', 'wild', 'fish'] : GOODS;
    table('Stores', goods.map(g => [GOOD_NAMES[g], Math.round(st.store[g])]).concat(band
      ? [['Camp grounds known', st.sites.length], ['Game here', ['Scarce', 'Thin', 'Fair', 'Good', 'Plenty'][Math.min(4, Math.floor(st.sites[st.site].rich * st.sites[st.site].val * 6))]]]
      : [['Beasts in the herd', Math.round(st.herd)], ['Fields', st.fields.length]]));
    table('Goods', MAT_NAMES.filter(([k]) => !band || ['wood', 'hides', 'clothing'].includes(k)).map(([k, name]) => [name, Math.floor(st.store[k] || 0)])
      .concat(band ? [] : [['Pots and jars', Math.floor(st.pots || 0)], ['Houses', st.houses]]));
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
      if (!rows.length) rows.push(['None set', '']);
      table('Works', rows);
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

    const anew = h('button', 'btn anew', 'Begin anew');
    anew.addEventListener('click', () => { openLedger(false); on.reset(); });
    sheet.append(anew);
  }

  return {
    update(s, ui) {
      state = s;
      const st = s.settlements[0];
      const seasons = Math.floor(storeTotal(st) / Math.max(1, needOf(st)));
      tFolk.textContent = `Folk ${folkOf(st)}`;
      tStore.textContent = seasons ? `Stores: ${seasons} season${seasons === 1 ? '' : 's'}` : 'Stores: scant';
      tWhen.textContent = `${SEASONS[s.season]}, year ${s.year}`;
      for (const [v, b] of speedBtns) b.classList.toggle('on', v === ui.speed);
      const band = st.kind === 'band';
      fieldsBtn.classList.toggle('on', !!ui.worksOpen);
      fieldsBtn.style.display = band ? 'none' : '';
      for (const [k, b] of pickBtns) { b.classList.toggle('on', ui.works === k); b.style.display = (band ? k !== 'field' && k !== 'wood' : LATER[k] && !LATER[k](st)) ? 'none' : ''; }
      const open = !!ui.worksOpen && !band && !ui.choosing;
      tray.style.display = open ? 'flex' : 'none';
      if (ui.works) hint.textContent = HINTS[ui.works];
      settleBtn.style.display = ui.canSettle ? '' : 'none';
      start.style.display = ui.choosing ? 'flex' : 'none';
      top.style.visibility = bottom.style.visibility = ui.choosing ? 'hidden' : '';
      hint.style.display = open && ui.works ? 'block' : 'none';
      rationBtn.textContent = ''; rationBtn.append(h('small', '', 'Rations'), h('span', '', RATIONS[s.ration]));
      if (isOpen) drawLedger();
    },
    openLedger,
    hideBanner() { clearTimeout(banner.t); banner.style.display = 'none'; },
    banner(title, line) {
      banner.textContent = '';
      banner.append(h('strong', '', title), h('span', '', line));
      banner.style.display = 'flex';
      clearTimeout(banner.t);
      banner.t = setTimeout(() => { banner.style.display = 'none'; }, 4500);
    },
    isOpen: () => isOpen,
    asking: () => ask.style.display === 'flex',
    ask(line, yesLabel, noLabel, answer) {
      clearTimeout(banner.t); banner.style.display = 'none';
      ask.textContent = '';
      const row = h('div', 'row'), yes = h('button', 'btn yes', yesLabel), no = h('button', 'btn no', noLabel);
      const close = v => { ask.style.display = 'none'; answer(v); };
      yes.addEventListener('click', () => close(true)); no.addEventListener('click', () => close(false));
      row.append(no, yes); ask.append(h('span', '', line), row);
      ask.style.display = 'flex';
    },
  };
}
