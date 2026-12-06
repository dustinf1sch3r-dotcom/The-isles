import { TIERS } from './goods.js';
// The families panel: the tribe, its clans and their families, in the wooden UI. No sim here: it reads
// families.js and calls its few player actions (dues, work, gifts).
import { PROFS, PROF_KEYS, tribeFolk, headmanFamily, tribeLoyalty, familiesOf, clanFocus, handsOf, helpersOf,
  setProfession, SHOPS, shopFree, priestFree, setDues, giveGift, CLAN_BONUS, houseTier, nextHouse, holdHouse, grantNobility, HOUSE_WORD, wealthOf, folkOf, CLASS_AT, CLASSES } from './families.js';
import { P } from '../woodui.js';
import { feast, feastCost, feastHeld, STEP_WORDS, stepOf, clanWhy, worship, openRuleCard } from './rule.js';
import { liveSats, satsOf, satWords, sendFamilies, setOrder, removeOrder, giftTo, ORDER_GOODS, MAIN_WORKS, goodWord } from './satellites.js';
import { bestCommon, buyField, fieldPrice, fieldsOf, commonShare, SHARE } from './land.js';

const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const loyalWord = v => v >= 70 ? 'steadfast' : v >= 45 ? 'content' : v >= 25 ? 'uneasy' : 'mutinous';
const happyWord = v => v >= 70 ? 'glad' : v >= 45 ? 'content' : v >= 25 ? 'sullen' : 'bitter';
const skillWord = v => v >= 0.85 ? 'master' : v >= 0.6 ? 'skilled' : v > 0.3 ? 'fair' : 'green';
const SHARES = { 0: 'none', 5: 'a twentieth', 10: 'a tenth', 15: 'a sixth or so', 20: 'a fifth', 25: 'a quarter', 30: 'nigh a third', 35: 'a third and more', 40: 'two fifths' };
const FRACS = [[1/2,'half'],[1/3,'a third'],[1/4,'a quarter'],[1/5,'a fifth'],[1/6,'a sixth'],[1/7,'a seventh'],[1/8,'an eighth'],[1/10,'a tenth']];
const fracWord = x => FRACS.reduce((b, f) => Math.abs(f[0] - x) < Math.abs(b[0] - x) ? f : b)[1];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const goodName = g => g.split(':')[0];
const TIER_NAME = g => { const [k, t] = g.split(':'); return (TIERS[k] && TIERS[k][t - 1]) || k; };

const CSS = `
html body .fp { color: #f3e6c8; font: 15px/${P}px Georgia, serif; text-shadow: 0 1px 0 #000, 0 0 2px #000; }
html body .fp * { box-sizing: border-box; }
html body .fp h3 { color: #e8c35a; font: bold 16px/${P}px Georgia, serif; margin: ${P}px 0 0; height: ${P}px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
html body .fp h3:first-child { margin-top: 0; }
html body .fp .ln { height: ${P}px; line-height: ${P}px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
html body .fp .row { display: flex; align-items: center; gap: 6px; height: ${P}px; white-space: nowrap; }
html body .fp .row > .g { flex: 1; overflow: hidden; text-overflow: ellipsis; }
html body .fp .fam { margin-top: ${P}px; }
html body .fp .ind { padding-left: 12px; }
html body .fp .ln.wrap { height: auto; white-space: normal; }   /* runs on over whole planks: line-height stays P */
html body .fp .dim { opacity: 0.8; }
html body .fp .red { color: #ff7a5c; }
html body .fp .gold { color: #e8c35a; }
html body .fp button, html body .fp select { height: ${P}px; line-height: ${P - 4}px; padding: 0 8px; font: 14px Georgia, serif; margin: 0; }
html body .fp select { padding: 0 20px 0 8px; max-width: 150px; appearance: none; -webkit-appearance: none; cursor: pointer; }
@font-face { font-family: 'Alegreya'; src: url(${new URL('../../lib/fonts/alegreya-400.ttf', import.meta.url)}) format('truetype'); font-weight: 400; }
@font-face { font-family: 'Alegreya'; src: url(${new URL('../../lib/fonts/alegreya-700.ttf', import.meta.url)}) format('truetype'); font-weight: 700; }
html body .fp, html body .fp button, html body .fp select, html body .fp h3 { font-family: Alegreya, Georgia, serif; }
html body .fp { font-size: 16px; }
html body .fp .cls { color: #dcc597; font-style: italic; white-space: nowrap; margin-left: 8px; }
html body .fp .row .g { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
html body .fp .tip { cursor: help; }
html body .fptip .th { font-weight: bold; }
html body .fptip .th.up { color: #b9e08a; } html body .fptip .th.down { color: #ff9a7a; } html body .fptip .dim { color: #c8ae7e; }
html body .fptip { position: fixed; z-index: 50; max-width: 300px; padding: 6px 10px; background: #3a2817; color: #f3e6c6;
  border: 2px solid #1a110a; box-shadow: 0 3px 8px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,225,175,.2);
  font: 15px/${P}px Alegreya, Georgia, serif; text-shadow: 0 1px 0 #1a110a; pointer-events: none; display: none; }
html body .fp .lbl { color: #ffdf8e; font-weight: bold; }
html body .fp .selw { position: relative; display: inline-block; }
html body .fp .selw::after { content: '▾'; position: absolute; right: 7px; top: 0; line-height: ${P}px; color: #ffdf8e; pointer-events: none; }
html body .fp option { background: #3a2817; color: #f3e6c6; }
`;
let styled = false;
const GOOD_WORD = { wheat: 'grain', clothing: 'clothes', dairy: 'dairy', meat: 'meat', pottery: 'pots', furniture: 'furniture', glass: 'glass', tools: 'tools', lighting: 'light', housing: 'house' };
function skillWhy(f) {
  const yrs = Math.round(f.skill / 0.04);
  return `About ${yrs} years at this work. Skill grows each year worked; a family set to new work starts over.`;
}
// Tooltips are small pieces of markup: a heading of what is met and one of what is wanting.
// a good named at a tier: 'milk', 'meat (home butchered)', 'tools (wood and stone)'
const goodTier = (k, t) => { const n = TIERS[k]?.[(t || 1) - 1]; return k === 'dairy' ? n || 'milk' : n ? `${GOOD_WORD[k] || k} (${n})` : GOOD_WORD[k] || k; };
const tipList = (head, items, cls) => items.length ? `<div class="th ${cls}">${head}</div><div>${items.map(cap).join(', ')}</div>` : '';
function moodWhy(f) {
  const met = [], want = [];
  (f.fed >= 1 ? met : want).push(f.fed >= 1 ? 'enough food' : 'food (hungry)');
  if (f.why?.includes('has ale')) met.push('ale'); else if (f.why?.includes('no ale')) want.push('ale');
  if (f.why?.includes('keeps the gods')) met.push('the gods kept'); else if (f.why?.includes('no shrine')) want.push('a shrine'); else if (f.why?.includes('no priest')) want.push('a priest');
  if (f.warm != null) (f.warm >= 1 ? met : want).push(f.warm >= 1 ? 'firewood' : 'firewood (cold)');
  const g = f.goodsWhy || {};
  for (const k in g) {
    if (k === 'wheat') continue;
    const ok = g[k].got && g[k].d >= 0, tier = ok ? g[k].got : g[k].own;
    (ok ? met : want).push(goodTier(k, tier) );
  }
  return tipList('Needs met', met, 'up') + tipList('Wanting', want, 'down') || 'Nothing much troubles or pleases them.';
}
function loyalWhy(state, f) {
  const up = [], down = [];
  (f.happy >= 50 ? up : down).push(`their mood (${happyWord(f.happy)})`);
  if (state.dues > 0.1) down.push('dues heavier than a tenth'); else if (state.dues < 0.1) up.push('dues lighter than a tenth');
  if ((f.gift || 0) > 1) up.push('your gifts');
  if ((f.feast || 0) > 1) up.push('your feast');
  if ((f.slight || 0) < -1) down.push('no harvest feast');
  if ((f.favour || 0) > 1) up.push('your judgement'); else if ((f.favour || 0) < -1) down.push('your judgement against them');
  return tipList('Drawing them to you', up, 'up') + tipList('Pulling them away', down, 'down') + '<div class="dim">Loyalty moves slowly toward their mood.</div>';
}

export function mountFamilyPanel(el, state, { onChange, here, landFor } = {}) {
  let sending = null;   // the family whose 'Send to settle' row is open
  if (!styled) { const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); styled = true; }
  el.classList.add('fp');
  // a slow tooltip: shown after the pointer rests 3 s on a word that carries data-tip
  const TIP_DELAY = 3000;
  const tip = document.createElement('div'); tip.className = 'fptip'; document.body.appendChild(tip);
  let tipT = 0, tipOn = null, mx = 0, my = 0;
  const hideTip = () => { clearTimeout(tipT); tipOn = null; tip.style.display = 'none'; };
  el.addEventListener('mousemove', e => { mx = e.clientX; my = e.clientY; });
  el.addEventListener('mouseover', e => {
    const t = e.target.closest('[data-tip]');
    if (t === tipOn) return;
    hideTip(); if (!t) return;
    tipOn = t;
    tipT = setTimeout(() => {
      tip.innerHTML = t.dataset.tip; tip.style.display = 'block';
      const w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.max(4, Math.min(innerWidth - w - 4, mx - w / 2)) + 'px';
      tip.style.top = (my + h + 24 > innerHeight ? my - h - 12 : my + 18) + 'px';
    }, TIP_DELAY);
  });
  el.addEventListener('mouseleave', hideTip);
  el.addEventListener('scroll', hideTip);
  const changed = () => { onChange && onChange(); refresh(); };

  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const fam = () => state.families.find(f => f.id === Number(b.dataset.id));
    if (b.dataset.act === 'dues') setDues(state, Math.round((state.dues + Number(b.dataset.d)) * 100) / 100);
    if (b.dataset.act === 'hold') { const f = fam(); if (f) holdHouse(f); }
    if (b.dataset.act === 'noble') { const f = fam(); if (f) grantNobility(state, f); }
    if (b.dataset.act === 'buyfield') buyField(state, bestCommon(state), 'headman');
    if (b.dataset.act === 'feast') feast(state, b.dataset.id === 'tribe' ? 'tribe' : Number(b.dataset.id));
    const sat = () => satsOf(state).find(x => x.id === Number(b.dataset.sat));
    if (b.dataset.act === 'settle') sending = sending === Number(b.dataset.id) ? null : Number(b.dataset.id);
    if (b.dataset.act === 'go') {
      const f = fam(), row = b.closest('.row'), h = here ? here(state) : null, pl = h && h.ok ? h.place : null, main = row.querySelector('[data-pick=main]').value;
      if (f && pl) { const r = sendFamilies(state, [f], pl, main, landFor ? landFor(pl) : null); if (r.ok) sending = null; }
    }
    if (b.dataset.act === 'order') { const x = sat(), row = b.closest('.row'); if (x) setOrder(state, x, row.querySelector('[data-pick=good]').value, Number(row.querySelector('[data-pick=n]').value), row.querySelector('[data-pick=dir]').value); }
    if (b.dataset.act === 'unorder') { const x = sat(); if (x) removeOrder(x, Number(b.dataset.i)); }
    if (b.dataset.act === 'satgift') { const x = sat(); if (x) giftTo(state, x, 'wheat:1', 20); }
    if (b.dataset.act === 'gift') { const c = state.clans.find(c => c.id === Number(b.dataset.id)); if (c) giveGift(state, c, 'wheat:1', 10); }
    changed();
  });
  el.addEventListener('change', e => {
    const s = e.target.closest('select[data-fam]'); if (!s) return;   // (the send and order pickers wait for their button)
    const f = state.families.find(f => f.id === Number(s.dataset.fam));
    if (f) setProfession(state, f, s.value);
    changed();
  });

  // the family's house: its tier, or the one going up; the headman may hold it back, or raise a wealthy family to noble
  // a shop family: what it made last season of what it could, and why less (Dustin 2026-12-04)
  function shopRow(f) {
    const w = f.shop; if (!SHOPS[f.prof] || !w) return '';
    const n = x => Math.floor(x);
    const [kind] = w.good.split(':'), what = `${TIER_NAME(w.good)} ${kind === 'wheat' ? 'baking' : kind}`;
    const why = w.made < w.could && w.why.length ? `<div class="ln dim">Why fewer:</div>` + w.why.map(r => `<div class="ln dim ind">${esc(cap(r))}</div>`).join('') : '';
    return `<div class="row"><span class="g"><b class="lbl">${esc(SHOPS[f.prof].name)}</b> made ${n(w.made)} of ${n(w.could)} (${esc(what)})</span></div>${why}`;
  }
  function houseRow(f) {
    const t = houseTier(f);
    const what = !t ? 'in your longhouse' : f.build ? `${HOUSE_WORD[t]}, building one of ${HOUSE_WORD[f.build.tier]}` : HOUSE_WORD[t];
    const hold = t && !f.build && (nextHouse(f) || f.hold)
      ? `<button class="btn" data-act="hold" data-id="${f.id}" title="${f.hold ? 'Let them build a better house when they can' : 'Keep them from building a better house for now'}">${f.hold ? 'Let build' : 'Hold back'}</button>` : '';
    const noble = f.cls === 2 ? `<button class="btn" data-act="noble" data-id="${f.id}" title="Raise this wealthy family to the nobility: raised above all other families">Make noble</button>` : '';
    // why it is not building yet (Dustin 2026-12-04): the grain it needs over a year's food, and what it has
    const w = !f.build && !f.hold && f.houseWant;
    const want = w ? `<div class="ln dim ind">Saving for ${HOUSE_WORD[w.tier]}: ${w.has} of ${w.need} grain to spare</div>` : '';
    return `<div class="row"><span class="g"><b class="lbl">House</b> ${what}${f.hold ? ' <span class="dim">(held back)</span>' : ''}</span>${hold}${noble}</div>${want}`;
  }

  // the family's land: fields it holds, and where its farmers work (land.js)
  function landRow(f) {
    const held = fieldsOf(state, f.id).length + (f.id === state.headman ? fieldsOf(state, 'headman').length : 0), L = f.land;
    if (!held && !L) return '';
    const parts = [];
    if (held) parts.push(`holds ${held} field${held === 1 ? '' : 's'}`);
    if (L) {
      if (L.crop) parts.push(`${L.crop} hand${L.crop === 1 ? '' : 's'} sharecropping`);
      if (L.fields && !L.crop) parts.push(`works ${L.fields} field${L.fields === 1 ? '' : 's'}`);
      if (L.off) parts.push(`<span class="red">${L.off} with no field</span>`);
    }
    return `<div class="ln"><b class="lbl">Land</b> ${parts.join(', ')}</div>`;
  }

  // the family's wealth a head and how far to the next class (Dustin 2026-12-04: the playtest found class invisible)
  function wealthLine(f) {
    const per = Math.floor(wealthOf(state, f) / Math.max(1, folkOf(f))), next = (f.cls || 0) + 1;
    return `<b class="lbl">Worth</b> ${per} grain a head` + (next < CLASS_AT.length ? `, ${CLASSES[next]} at ${CLASS_AT[next]}` : '');
  }
  // send a family to found a village of ours where the headman stands, out in the region (satellites.js, revamp.js placeHere)
  const sel = (pick, opts) => `<span class="selw"><select class="btn" data-pick="${pick}">${opts}</select></span>`;
  function settleRow(f, head) {
    if (head || !here) return '';
    if (sending !== f.id) return `<div class="row"><span class="g"></span><button class="btn" data-act="settle" data-id="${f.id}" title="Send this family to found a village of ours where you stand">Send to settle</button></div>`;
    const h = here(state);
    if (!h.ok) return `<div class="row"><span class="g dim">${esc(h.why)}</span><button class="btn" data-act="settle" data-id="${f.id}">Stay</button></div>`;
    return `<div class="row">${sel('main', MAIN_WORKS.map(k => `<option value="${k}"${k === f.prof ? ' selected' : ''}>${esc(PROFS[k].name)}</option>`).join(''))}
      <button class="btn" data-act="go" data-id="${f.id}" title="They go to ${esc(h.place.name)}, ${h.place.days} day${h.place.days === 1 ? '' : 's'} from home, with all they hold, and live by the work chosen">${h.join ? 'Join them' : 'Settle here'}</button></div>`;
  }
  // where the headman stands: fit to settle, or why not
  function hereLine() {
    if (!here) return '';
    const h = here(state);
    if (h.ok && h.join) return `<div class="ln wrap">Where you stand: by ${esc(h.place.name)}, ours. Send a family below to join them.</div>`;
    return h.ok ? `<div class="ln wrap">Where you stand: fit to settle, ${h.place.days} day${h.place.days === 1 ? '' : 's'} from home. Settle here with a family below.</div>`
      : `<div class="ln wrap dim">Where you stand: ${esc(h.why)}</div>`;
  }
  // our villages: folk, main work, loyalty, standing orders and gifts
  function villagesRows() {
    const sats = liveSats(state).filter(x => !x.independent);
    // villages that were ours and broke away, or are gone, stay named (dim) so the player sees what became of them
    const lost = satsOf(state).filter(x => x.broke || (x.gone && !x.independent));
    let h = `<h3>Villages</h3>` + hereLine();
    for (const x of lost) h += `<div class="ln dim">${esc(x.name)}: ${x.gone ? 'no more' : `broke away, ${x.tribe ? satWords(state, x).folk : 0} folk`}</div>`;
    if (!sats.length) return h + `<div class="ln wrap dim">None yet. Walk out to good land and send a family to settle.</div>`;
    for (const x of sats) {
      const w = satWords(state, x);
      h += `<div class="ln"><b class="lbl">${esc(w.name)}</b>, ${w.folk} folk, ${esc(w.main)}, ${esc(w.road)}</div>
        <div class="row"><span class="g">${cap(w.loyal)}${w.bitter ? `, ${w.bitter}` : ''}${w.leader ? `, led by ${esc(w.leader)}` : ''}</span>
          <button class="btn" data-act="satgift" data-sat="${x.id}" title="Send 20 grain from your store as a gift; the porters eat on the road">Gift 20</button></div>`;
      const gl = x.giftLast;
      if (gl && gl.year === state.year && gl.season === state.season)
        h += `<div class="ln ind dim">${gl.q ? `Gift of ${gl.q} ${goodWord('wheat:1')} sent.` : `No gift sent: ${esc(gl.why || 'nothing to send')}.`}</div>`;
      x.orders.forEach((o, i) => { h += `<div class="row ind"><span class="g dim">${esc(w.orders[i])}</span><button class="btn" data-act="unorder" data-sat="${x.id}" data-i="${i}" title="Stop this order">Stop</button></div>`; });
      h += `<div class="row ind">${sel('n', [5, 10, 20, 40].map(n => `<option value="${n}">${n}</option>`).join(''))}
        ${sel('good', ORDER_GOODS.map(g => `<option value="${g}">${esc(goodWord(g))}</option>`).join(''))}
        ${sel('dir', '<option value="home">home</option><option value="out">out to them</option>')}
        <button class="btn" data-act="order" data-sat="${x.id}" title="Each season, carried by porters fed by the sender (half in winter)">Order</button></div>`;
    }
    return h;
  }
  function famRow(f, head) {
    const opts = PROF_KEYS.filter(k => k === f.prof || (k === 'priest' ? priestFree(state) : !SHOPS[k] || shopFree(state, k))).map(k => `<option value="${k}"${k === f.prof ? ' selected' : ''}>${esc(PROFS[k].name)}</option>`).join('');
    const goods = Object.entries(f.store).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([g, n]) => `${esc(goodName(g))} ${Math.floor(n)}`).join(', ') || 'nothing in store';
    return `<div class="fam ind">
      <div class="row"><span class="g"><b>${esc(f.head.name)}</b>${head ? ' <span class="gold">(yours)</span>' : ''}</span>
        <span class="cls">${esc(cap(f.class || 'peasant'))}</span></div>
      <div class="row"><span class="g">${f.size ?? 0} folk, ${handsOf(f)} hand${handsOf(f) === 1 ? '' : 's'}${helpersOf(f) ? `, ${helpersOf(f)} helping` : ''}${f.fed < 0.95 ? ', <span class="red">hungry</span>' : ''}</span>
        <span class="selw"><select class="btn" data-fam="${f.id}" title="The family's work">${opts}</select></span></div>
      <div class="ln"><span class="tip" data-tip="${esc(skillWhy(f))}"><b class="lbl">Skill</b> ${skillWord(f.skill)}</span>&ensp;<span class="tip" data-tip="${esc(moodWhy(f))}"><b class="lbl">Mood</b> ${happyWord(f.happy)}</span>&ensp;<span class="tip" data-tip="${esc(loyalWhy(state, f))}"><b class="lbl">Loyalty</b> ${loyalWord(f.loyal)}</span></div>
      <div class="ln dim">${wealthLine(f)}</div>
      ${f.unsold ? `<div class="ln red">${f.unsold === 'nothing to sell' ? 'Short of food, and nothing more to trade for it' : `Short of food: nobody will take their ${esc(f.unsold)}`}</div>` : ''}${shopRow(f)}${landRow(f)}${houseRow(f)}
      <div class="ln dim"><b class="lbl">Store</b> ${goods}</div>${settleRow(f, head)}</div>`;
  }

  function refresh() {
    hideTip();
    const head = headmanFamily(state), pct = Math.round(state.dues * 100);
    const clans = [...state.clans].sort((a, b) => (b.id === head?.clan) - (a.id === head?.clan));
    let h = `<h3>The tribe</h3>
      <div class="ln">${tribeFolk(state)} folk in ${state.families.length} families, ${state.clans.length} clans</div>
      <div class="ln">Headman: ${esc(head ? head.head.name : 'none')}. The tribe is ${loyalWord(tribeLoyalty(state))}.</div>
      <div class="ln">Headman's store (dues and tolls): ${Math.floor(state.treasury.store['wheat:1'] || 0)} grain</div>
      <div class="row"><span class="g">Dues: ${SHARES[pct] ?? pct + '%'} of grain (${pct}%)</span>
        <button class="btn" data-act="dues" data-d="-0.05" title="Lighter dues">&minus;</button><button class="btn" data-act="dues" data-d="0.05" title="Heavier dues">+</button></div>`;
    const fields = state.fields || [], common = fields.filter(fl => fl.owner == null).length, best = bestCommon(state), price = best ? fieldPrice(state, best) : 0;
    const can = best && (state.treasury.store['wheat:1'] || 0) >= price;
    h += `<div class="row"><span class="g">Fields: ${fields.length}, ${common} common${fieldsOf(state, 'headman').length ? `, ${fieldsOf(state, 'headman').length} yours` : ''}${fields.length && commonShare(state) < 1 / 3 ? ' <span class="red">(the landless grumble)</span>' : ''}</span>
      ${best ? `<button class="btn" data-act="buyfield" ${can ? '' : 'disabled'} title="Buy the best common field for ${price} grain from the treasury. Those who work it then give you ${SHARE === 0.5 ? 'half' : SHARE} the crop.">Buy a field (${price})</button>` : ''}</div>`;
    // feasts (rule.js): the harvest feast the folk look for by winter, and the shrine
    const tc = feastCost(state, 'tribe'), w = worship(state);
    const costWords = c => `${c.allGrain} grain${c.useMeat ? `, ${c.useMeat} meat` : ''}`;
    h += `<div class="row"><span class="g">Harvest feast: ${feastHeld(state) ? 'held this year' : `<span class="red">not yet held</span>`}</span>
      <button class="btn" data-act="feast" data-id="tribe" ${tc.can ? '' : 'disabled'} title="Feast the whole tribe from your store: ${costWords(tc)} (half a grain a head, and meat as far as your store has it). The folk look for a feast by winter.">Feast all (${tc.allGrain})</button></div>
      <div class="ln dim">Worship: ${w.ok ? 'shrine and priest, the gods are kept' : !w.shrine ? 'no shrine raised' : 'a shrine, but no priest'}</div>`;
    const card = openRuleCard(state);
    if (card) h += `<div class="ln gold">Waiting on you: ${esc(card.title)}</div>`;
    for (const c of clans) {
      const mine = c.id === head?.clan, foc = clanFocus(state, c), fc = feastCost(state, c);
      h += `<h3>${esc(cap(c.name))}${mine ? ' (your clan)' : ''}</h3>
        <div class="row"><span class="g">${cap(loyalWord(c.loyal))}${!mine && stepOf(c) ? `, <span class="red tip" data-tip="${esc(cap(clanWhy(state, c).join(', ') || 'they are ill content'))}">${STEP_WORDS[stepOf(c)]}</span>` : ''}</span>
          <button class="btn" data-act="gift" data-id="${c.id}" title="Give the clan 10 grain from the headman's store">Give 10</button>
          <button class="btn" data-act="feast" data-id="${c.id}" ${fc.can ? '' : 'disabled'} title="Feast this clan from your store: ${costWords(fc)}">Feast (${fc.allGrain})</button></div>`;
      if (foc.prof) h += `<div class="ln dim">Mostly ${esc(PROFS[foc.prof].name)}: works ${fracWord(CLAN_BONUS)} better</div>`;
      for (const f of familiesOf(state, c)) h += famRow(f, f.id === head?.id);
    }
    h += villagesRows();
    h += `<h3>Of late</h3>`;
    const log = state.log.slice(-6).reverse();
    if (!log.length) h += `<div class="ln dim">Nothing of note yet.</div>`;
    for (const l of log) h += `<div class="ln${l.great ? ' gold' : ''}" title="${esc(l.text)}">${SEASONS[l.season]} ${l.year}: ${esc(l.text)}</div>`;
    el.innerHTML = h;
  }
  refresh();
  return { refresh, close() { tip.remove(); } };
}
