// The family sim in the game (behind ?revamp=1): one tribe stepped each season beside the old sim, saved as
// isles2.tribe, and its panel over the side panel, opened and shut with V. main.js calls only what is exported here.
import { newTribe, stepTribe, saveTribe, loadTribe, headmanFamily, headmanFalls, give, take, has, worthOf } from './families.js';
import { mountFamilyPanel } from './familypanel.js';
import { damageOf, guardOf, wearKit } from './kit.js';
import { syncFields, ownerName, handsFor } from './land.js';

const KEY = 'isles2.tribe';
const GOOD = { meat: 'meat:1', grain: 'wheat:1', hides: 'hides' };   // encounters' words -> the families' goods

export function revampFamilies({ seed, kind, plots, land, saveAll }) {
  let state = null;
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.seed === seed) state = loadTribe(d.tribe); } catch (e) { state = null; }
  if (!state) state = newTribe(seed, kind || 'farm');
  // the land round home sets how many hands each land work feeds (land.js landLimits); the old map keeps LAND
  if (land) state.land = land;
  // the map's fields are the tribe's fields (land.js): new ones come in common
  const sync = () => { if (plots) syncFields(state, plots()); };
  sync();
  const el = document.createElement('div');
  el.className = 'panel fpanel';
  el.style.cssText = 'position: fixed; top: 56px; right: 4px; bottom: 4px; width: 430px; z-index: 30; overflow-y: auto; padding: 0 16px; box-sizing: border-box; display: none;';
  document.body.appendChild(el);
  const panel = mountFamilyPanel(el, state, { onChange: save });
  // the tribe and the game are saved together when the headman's store or line changes, so a reload can't undo half of it
  const both = () => { save(); saveAll && saveAll(); };
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ seed, tribe: saveTribe(state) })); } catch (e) { /* storage full or shut */ } }
  return {
    get state() { return state; },
    close() { el.remove(); panel.close?.(); },
    save,
    price: g => worthOf(state, g),
    get open() { return el.style.display !== 'none'; },
    toggle(on = !this.open) {
      // sit under the side panel's tab bar, never over it
      const tabs = [...document.querySelectorAll('.panel .tabs')].find(t => !el.contains(t));
      if (tabs && !tabs.dataset.fp) { tabs.dataset.fp = 1; tabs.addEventListener('click', () => { el.style.display = 'none'; }); }   // a tab shuts the family panel
      if (tabs) el.style.top = Math.round(tabs.getBoundingClientRect().bottom + 4) + 'px';
      el.style.display = on ? 'block' : 'none'; if (on) { sync(); panel.refresh(); }
    },
    // the headman's own store is his family's store (Dustin 2026-12-04): what he hunts and loots goes there
    purse: { get: k => Math.round(has(headmanFamily(state) || { store: {} }, GOOD[k]) * 10) / 10,
      add: (k, n) => { const f = headmanFamily(state); if (f) { give(f, GOOD[k], n); both(); } },
      take: (k, n) => { const f = headmanFamily(state); const t = f ? take(f, GOOD[k], n) : 0; both(); return t; } },
    // a field on the map (a plot id): who holds it and who works it, for the tap's banner
    fieldWords(id) {
      sync();
      const fl = (state.fields || []).find(x => String(x.id) === String(id)); if (!fl) return null;
      const ownerId = fl.owner === 'headman' ? state.headman : fl.owner, crop = [];
      const who = Object.entries(fl.hands || {}).map(([fid, n]) => { const f = state.families.find(x => x.id === Number(fid)); if (f && fl.owner != null && f.id !== ownerId) crop.push(f); return f ? `${f.head.name}'s family (${n})` : null; }).filter(Boolean);
      const own = ownerName(state, fl);
      const work = who.length ? `Worked by ${who.join(', ')}.${crop.length ? ` ${crop.length > 1 ? 'They give' : crop[0].head.name + "'s give"} half the crop.` : ''}` : 'No one works it this year.';
      const room = handsFor(fl) - Object.values(fl.hands || {}).reduce((a, n) => a + n, 0);
      return `${fl.acres ?? ''}${fl.acres ? ' acres, for ' + handsFor(fl) + ' hands. ' : ''}${own ? `Held by ${own}.` : 'Common land.'} ${work}${room > 0 && who.length ? ` Room for ${room} more.` : ''}`;
    },
    // plot ids of fields someone holds (boundary stones on the map)
    owned() { return new Set((state.fields || []).filter(fl => fl.owner != null).map(fl => String(fl.id))); },
    // the headman's weapon and armour (kit.js), kept on the tribe so his heir takes them up
    kit: { dmg: () => damageOf(state), guard: () => guardOf(state), wear: slot => { const b = wearKit(state, slot); if (b) both(); return b; } },
    get headName() { return headmanFamily(state)?.head.name || null; },
    // the headman fell in the land: his family's heir by the families rule takes over
    falls() { const r = headmanFalls(state); both(); if (this.open) panel.refresh(); return r; },
    refresh() { if (this.open) panel.refresh(); },
    step(n = 1) { sync(); for (let i = 0; i < n; i++) stepTribe(state); if (this.open) panel.refresh(); save(); },
  };
}
