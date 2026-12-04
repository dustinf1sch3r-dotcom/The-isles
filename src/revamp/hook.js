// The family sim in the game (behind ?revamp=1): one tribe stepped each season beside the old sim, saved as
// isles2.tribe, and its panel over the side panel, opened and shut with V. main.js calls only what is exported here.
import { newTribe, stepTribe, saveTribe, loadTribe, worthOf } from './families.js';
import { mountFamilyPanel } from './familypanel.js';

const KEY = 'isles2.tribe';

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
    price: g => worthOf(state, g),
    get open() { return el.style.display !== 'none'; },
    toggle(on = !this.open) {
      // sit under the side panel's tab bar, never over it
      const tabs = [...document.querySelectorAll('.panel .tabs')].find(t => !el.contains(t));
      if (tabs && !tabs.dataset.fp) { tabs.dataset.fp = 1; tabs.addEventListener('click', () => { el.style.display = 'none'; }); }   // a tab shuts the family panel
      if (tabs) el.style.top = Math.round(tabs.getBoundingClientRect().bottom + 4) + 'px';
      el.style.display = on ? 'block' : 'none'; if (on) panel.refresh();
    },
    step(n = 1) { for (let i = 0; i < n; i++) stepTribe(state); if (this.open) panel.refresh(); save(); },
  };
}
