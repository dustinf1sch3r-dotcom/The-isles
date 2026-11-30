// The bars and the ledger, drawn over the map.
import { SEASONS, RATIONS, GOODS, BAND_NAMES, folkOf, needOf, storeTotal } from './sim.js';

const GOOD_NAMES = { grain: 'Grain', fish: 'Fish', meat: 'Meat', milk: 'Milk', wild: 'Wild food' };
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
  const fieldsBtn = h('button', 'btn', 'Fields');
  fieldsBtn.addEventListener('click', () => on.fields());
  const rationBtn = h('button', 'btn ration', '');
  rationBtn.addEventListener('click', () => on.ration());
  const ledgerBtn = h('button', 'btn', 'Ledger');
  ledgerBtn.addEventListener('click', () => openLedger(true));
  bottom.append(speeds, fieldsBtn, rationBtn, ledgerBtn);

  const hint = h('div', 'hint', 'Tap open grass near the village to break a field; tap a field to let it go.');

  const ledger = h('div', 'ledger');
  const sheet = h('div', 'sheet');
  ledger.append(sheet);
  ledger.addEventListener('click', e => { if (e.target === ledger) openLedger(false); });
  view.append(top, bottom, hint, ledger);
  for (const el of [top, bottom, hint, ledger]) for (const ev of ['pointerdown', 'wheel']) el.addEventListener(ev, e => e.stopPropagation());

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
    table('Folk', st.bands.map((n, i) => [BAND_NAMES[i] + ages[i], n]));
    table('Stores', GOODS.map(g => [GOOD_NAMES[g], Math.round(st.store[g])]).concat([['Beasts in the herd', Math.round(st.herd)], ['Fields', st.fields.length]]));
    const y = st.lastYear;
    if (y) {
      const d = y.deaths;
      table(`Last year (year ${state.year - 1})`, [
        ['Grain reaped', y.harvest], ['Born', y.births],
        ['Died of age', d.age], ['Died in childbed', d.childbirth], ['Died of sickness', d.sickness], ['Died of hunger', d.hunger],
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
      fieldsBtn.classList.toggle('on', ui.fields);
      hint.style.display = ui.fields ? 'block' : 'none';
      rationBtn.textContent = ''; rationBtn.append(h('small', '', 'Rations'), h('span', '', RATIONS[s.ration]));
      if (isOpen) drawLedger();
    },
    openLedger,
    isOpen: () => isOpen,
  };
}
