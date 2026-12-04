// The family sim in the game (behind ?revamp=1): one tribe stepped each season beside the old sim, saved as
// isles2.tribe, and its panel over the side panel, opened and shut with V. main.js calls only what is exported here.
import { newTribe, stepTribe, saveTribe, loadTribe, headmanFamily, headmanFalls, give, take, has, worthOf } from './families.js';
import { mountFamilyPanel } from './familypanel.js';

const KEY = 'isles2.tribe';
const GOOD = { meat: 'meat:1', grain: 'wheat:1' };   // encounters' words -> the families' goods

export function revampFamilies({ seed, kind }) {
  let state = null;
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.seed === seed) state = loadTribe(d.tribe); } catch (e) { state = null; }
  if (!state) state = newTribe(seed, kind || 'farm');
  const el = document.createElement('div');
  el.className = 'panel fpanel';
  el.style.cssText = 'position: fixed; top: 56px; right: 4px; bottom: 4px; width: 430px; z-index: 30; overflow-y: auto; padding: 0 16px; box-sizing: border-box; display: none;';
  document.body.appendChild(el);
  const panel = mountFamilyPanel(el, state, { onChange: save });
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ seed, tribe: saveTribe(state) })); } catch (e) { /* storage full or shut */ } }
  return {
    get state() { return state; },
    close() { el.remove(); },
    save,
    price: g => worthOf(state, g),
    get open() { return el.style.display !== 'none'; },
    toggle(on = !this.open) {
      // sit under the side panel's tab bar, never over it
      const tabs = [...document.querySelectorAll('.panel .tabs')].find(t => !el.contains(t));
      if (tabs && !tabs.dataset.fp) { tabs.dataset.fp = 1; tabs.addEventListener('click', () => { el.style.display = 'none'; }); }   // a tab shuts the family panel
      if (tabs) el.style.top = Math.round(tabs.getBoundingClientRect().bottom + 4) + 'px';
      el.style.display = on ? 'block' : 'none'; if (on) panel.refresh();
    },
    // the headman's own store is his family's store (Dustin 2026-12-04): what he hunts and loots goes there
    purse: { get: k => Math.round(has(headmanFamily(state) || { store: {} }, GOOD[k]) * 10) / 10,
      add: (k, n) => { const f = headmanFamily(state); if (f) { give(f, GOOD[k], n); save(); } },
      take: (k, n) => { const f = headmanFamily(state); const t = f ? take(f, GOOD[k], n) : 0; save(); return t; } },
    get headName() { return headmanFamily(state)?.head.name || null; },
    // the headman fell in the land: his family's heir by the families rule takes over
    falls() { const r = headmanFalls(state); save(); if (this.open) panel.refresh(); return r; },
    refresh() { if (this.open) panel.refresh(); },
    step(n = 1) { for (let i = 0; i < n; i++) stepTribe(state); if (this.open) panel.refresh(); save(); },
  };
}
