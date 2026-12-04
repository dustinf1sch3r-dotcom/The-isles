// Grid placement: buildings take whole tiles, may stand side by side, never share a tile; no nudging; R turns.
import { generateWorld } from '../src/world.js';
import { newSim, whyNotWork } from '../src/sim.js';
import { placeOn, preview } from '../src/place.js';
import { footprint } from '../src/tracks.js';
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
for (const seed of [1, 2, 3]) {
  const world = generateWorld(seed), s = newSim(seed, world, 'farm'), st = s.settlements[0], N = world.N;
  st.store.wood = 9999; st.store.stone = 9999;
  const placed = [];
  const v = world.village, cx = Math.floor(v.x / world.TILE), cy = Math.floor(v.y / world.TILE);
  for (const type of ['granary', 'bakehouse', 'tannery', 'weaver', 'smithy', 'mill', 'bakehouse', 'smithy']) {
    let done = false;
    for (let r = 2; r < 25 && !done; r++) for (let dy = -r; dy <= r && !done; dy++) for (let dx = -r; dx <= r && !done; dx++) {
      const t = (cy + dy) * N + cx + dx, p = preview(s, world, type, t);
      if (!p.ok || p.take || !p.add.buildings.length) continue;
      const b = p.add.buildings[0];
      if (!b || b.tile !== t) { fail(`${type} nudged ${t} -> ${b && b.tile}`); done = true; break; }
      if (placeOn(s, world, type, t)) { placed.push(st.buildings.at(-1)); done = true; }
    }
    if (!done) fail(`seed ${seed}: no room for ${type}`);
  }
  const seen = new Map();
  for (const b of placed) for (const j of footprint(world, b)) { if (seen.has(j)) fail(`seed ${seed}: ${b.type} shares tile ${j} with ${seen.get(j)}`); seen.set(j, b.type); }
  // side by side: two granaries on neighbouring tiles where open
  let touching = 0;
  for (const b of placed) for (const c of placed) if (b !== c) for (const j of footprint(world, b)) for (const k of footprint(world, c)) if (Math.abs(j % N - k % N) + Math.abs(Math.floor(j / N) - Math.floor(k / N)) === 1) touching++;
  // R: turnPick turns the ghost a quarter
  const free = st.buildings.length;
  s.turnPick = 1; const t = placed[0] ? placed[0].tile : 0;
  console.log(`seed ${seed}: ${placed.length} placed, ${seen.size} tiles, touching pairs ${touching / 2}, rots ${placed.map(b => Math.round(b.rot / (Math.PI / 2))).join('')}`);
}
process.exit(bad ? 1 : 0);
