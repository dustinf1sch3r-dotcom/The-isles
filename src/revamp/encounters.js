// The families revamp, phase 6 (?revamp=1): encounters out on the land round home.
// Wild beasts wander the woods and moor (deer and boar to hunt, wolves and bears to fear, none of those within
// SAFE tiles of the village), bandit camps lie far off on rough ground, the headman takes wounds and heals at
// home, dies of a second wound (his heir takes the seat), and rides once a pasture holds a flock of HORSE_FLOCK.
// Placement is seeded (rand.js); the rolls come from their own rng, replayed on load by its count.
import { makeRng } from '../rand.js';

const KINDS = {
  deer: { meat: 4, pace: 0.5, w: 12, h: 11 },
  boar: { meat: 6, pace: 0.35, w: 11, h: 8 },
  wolf: { bite: 0.4, pace: 0.55, w: 12, h: 8 },
  bear: { bite: 0.7, pace: 0.3, w: 14, h: 11 },
};
const SAFE = 30, CAMP_FAR = 60, BITE_R = 2, ROB_R = 3, HUNT_R = 1.1, HORSE_FLOCK = 10;

// little upright pixel pictures, drawn in code; [w, h, draw(f)] with f(x, y, w, h, colour)
const ART = {
  deer: f => { f(2, 4, 8, 3, '#8a5a32'); f(2, 6, 7, 1, '#6e4626'); f(9, 2, 2, 3, '#8a5a32'); f(10, 1, 2, 2, '#8a5a32'); f(11, 2, 1, 1, '#2a1a10');
    f(9, 0, 1, 1, '#5a4028'); f(11, 0, 1, 1, '#5a4028'); f(1, 4, 1, 1, '#e8dcc8'); f(3, 7, 1, 4, '#5e3c20'); f(8, 7, 1, 4, '#5e3c20'); f(4, 5, 4, 1, '#a8744a'); },
  boar: f => { f(1, 2, 8, 4, '#4a3a2e'); f(2, 1, 5, 1, '#3a2c22'); f(8, 3, 3, 2, '#5a4636'); f(10, 4, 1, 1, '#d8ccb0'); f(9, 3, 1, 1, '#1a120c');
    f(2, 6, 1, 2, '#2e241c'); f(7, 6, 1, 2, '#2e241c'); f(0, 3, 1, 1, '#3a2c22'); },
  wolf: f => { f(2, 2, 7, 3, '#7a7570'); f(2, 4, 6, 1, '#5e5a56'); f(8, 1, 3, 3, '#7a7570'); f(8, 0, 1, 1, '#5e5a56'); f(10, 0, 1, 1, '#5e5a56');
    f(10, 2, 1, 1, '#d8b040'); f(11, 3, 1, 1, '#3a3632'); f(0, 1, 2, 2, '#6a6560'); f(3, 5, 1, 3, '#4e4a46'); f(7, 5, 1, 3, '#4e4a46'); },
  bear: f => { f(1, 2, 10, 6, '#4e3622'); f(2, 1, 7, 1, '#5e4430'); f(10, 2, 4, 4, '#5a3e28'); f(10, 1, 1, 1, '#4e3622'); f(13, 4, 1, 1, '#1a120c');
    f(12, 3, 1, 1, '#1a120c'); f(2, 8, 2, 3, '#3a2818'); f(8, 8, 2, 3, '#3a2818'); },
  tent: f => { // two hide tents and a fire
    for (let r = 0; r < 8; r++) { f(5 - (r >> 1), 2 + r, 1 + (r & ~1), 1, r & 1 ? '#7a6248' : '#8a7052'); }
    f(5, 6, 1, 4, '#2a1e14');
    for (let r = 0; r < 6; r++) f(13 - (r >> 1), 4 + r, 1 + (r & ~1), 1, '#6a5440');
    f(9, 10, 3, 1, '#3a2a1a'); f(10, 9, 1, 1, '#d87a2a'); f(10, 8, 1, 1, '#e8b040'); },
  bandit: f => { f(2, 0, 4, 4, '#2e2a24'); f(3, 2, 2, 1, '#c89a74'); f(1, 4, 6, 6, '#4a4436'); f(1, 9, 6, 1, '#3a342a');
    f(2, 10, 1, 3, '#2a2218'); f(5, 10, 1, 3, '#2a2218'); f(7, 3, 1, 8, '#8a8a8a'); },
  den: f => { f(2, 6, 12, 5, '#5a5048'); f(4, 4, 8, 2, '#6a6058'); f(6, 3, 4, 1, '#7a7068'); f(6, 7, 4, 4, '#1a1410'); f(1, 10, 3, 1, '#d8d0c0'); f(12, 10, 2, 1, '#d8d0c0'); },
  horse: f => { f(2, 4, 11, 4, '#6a4a30'); f(12, 1, 3, 4, '#6a4a30'); f(14, 2, 2, 2, '#5a3c26'); f(12, 0, 1, 1, '#3a2618'); f(11, 2, 1, 3, '#2e1e12');
    f(1, 4, 1, 4, '#2e1e12'); f(3, 8, 1, 4, '#4a3220'); f(5, 8, 1, 4, '#4a3220'); f(10, 8, 1, 4, '#4a3220'); f(12, 8, 1, 4, '#4a3220');
    f(5, 3, 4, 2, '#7a2420'); },
};
const SIZE = { deer: [12, 11], boar: [11, 8], wolf: [12, 8], bear: [14, 11], tent: [16, 12], den: [16, 12], bandit: [8, 13], horse: [16, 12] };

export function makeEncounters(THREE, root, o) {
  const { L, RN, OFF, TILE, idx, seed, vil, man, wy, banner, getSim, saved = {}, walkTo, look } = o;
  const G = { SEA: 1, LAKE: 2 };
  const toX = u => (u - OFF + 0.5) * TILE, toU = x => Math.floor(x / TILE) + OFF;
  const dVil = (u, v) => Math.hypot(u - vil.u, v - vil.v);
  const dry = i => !L.wk[i] && L.gr[i] !== 4;

  // --- meshes, one material a kind
  const mats = {};
  for (const k in ART) {
    const [w, h] = SIZE[k], c = document.createElement('canvas'); c.width = w; c.height = h;
    const p = c.getContext('2d'); ART[k]((x, y, ww, hh, col) => { p.fillStyle = col; p.fillRect(x, y, ww, hh); });
    const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    mats[k] = { geo: new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), mat: new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.5, depthTest: false, depthWrite: false }) };
  }
  const mesh = (k, order) => { const m = new THREE.Mesh(mats[k].geo, mats[k].mat); m.renderOrder = order; m.frustumCulled = false; m.visible = false; root.add(m); return m; };

  // --- the beasts: placed from the seed on woods and moor
  const pr = makeRng(seed * 7919 + 31), beasts = [];
  for (let n = 0; n < 4000 && beasts.length < 140; n++) {
    const u = pr.int(0, RN - 1), v = pr.int(0, RN - 1), i = idx(u, v), gr = L.gr[i];
    if (L.wk[i] || (gr !== 1 && gr !== 2)) continue;
    const d = dVil(u, v); if (d < 10) continue;
    const r = pr(); let k;
    if (d < SAFE) k = r < 0.65 ? 'deer' : 'boar';
    else k = gr === 1 ? (r < 0.4 ? 'deer' : r < 0.65 ? 'boar' : r < 0.88 ? 'wolf' : 'bear') : (r < 0.55 ? 'deer' : r < 0.85 ? 'wolf' : 'boar');
    beasts.push({ k, hu: u, hv: v, x: toX(u), y: toX(v), tx: toX(u), ty: toX(v), dead: 0, calm: 0, face: 1, wait: pr() * 5 });
  }
  // --- bandit camps: far off on rough ground
  const camps = [];
  for (let n = 0; n < 6000 && camps.length < 3 + (seed % 3); n++) {
    const u = pr.int(4, RN - 5), v = pr.int(4, RN - 5), i = idx(u, v);
    if (L.wk[i] || !(L.gr[i] === 1 || L.gr[i] === 2 || L.hill[i]) || L.gr[i] === 4 || dVil(u, v) < CAMP_FAR) continue;
    if (camps.some(c => Math.hypot(c.u - u, c.v - v) < 40)) continue;
    camps.push({ u, v, found: 0, armed: 1, k: 'bandit', size: pr() < 0.5 ? pr.int(2, 3) : pr.int(5, 7), gone: 0 });
  }
  // wolves' dens and bears' lairs: small camps of beasts, far off in the woods and moor
  for (let n = 0, want = 3 + (seed % 2); n < 6000 && camps.filter(c => c.k !== 'bandit').length < want; n++) {
    const u = pr.int(4, RN - 5), v = pr.int(4, RN - 5), i = idx(u, v);
    if (L.wk[i] || (L.gr[i] !== 1 && L.gr[i] !== 2) || dVil(u, v) < 45) continue;
    if (camps.some(c => Math.hypot(c.u - u, c.v - v) < 25)) continue;
    camps.push({ u, v, found: 0, armed: 1, k: L.gr[i] === 1 && pr() < 0.4 ? 'bear' : 'wolf', size: 2, gone: 0 });
  }
  const placeName = c => `the ${c.u < RN / 3 ? 'west' : c.u > RN * 2 / 3 ? 'east' : ''}${c.v < RN / 3 ? (c.u < RN / 3 || c.u > RN * 2 / 3 ? '-north' : 'north') : c.v > RN * 2 / 3 ? (c.u < RN / 3 || c.u > RN * 2 / 3 ? '-south' : 'south') : ''} ${L.gr[idx(c.u, c.v)] === 1 ? 'woods' : L.gr[idx(c.u, c.v)] === 2 ? 'moor' : 'hills'}`.replace('the  ', 'the middle ').replace('the -', 'the ');
  const state = { meat: 0, grain: 0, wounded: 0, healFrom: -1, heirs: 0, horse: 0, rolls: 0, name: null, gaveMeat: 0, gaveGrain: 0 };
  Object.assign(state, saved.st || {});
  // meat and grain live in the headman's family store once a purse is set (setPurse, from main.js): { get, add, take }
  let purse = null; const loose = { meat: state.meat || 0, grain: state.grain || 0 };
  for (const k of ['meat', 'grain']) Object.defineProperty(state, k, { enumerable: true,
    get: () => (purse ? purse.get(k) : loose[k]),
    set: v => { if (!purse) { loose[k] = v; return; } const d = v - purse.get(k); if (d > 0) purse.add(k, d); else if (d < 0) purse.take(k, -d); } });
  function setPurse(p) { purse = p; for (const k in loose) { if (loose[k] > 0) p.add(k, loose[k]); loose[k] = 0; } }
  if (saved.an) saved.an.forEach((a, j) => { const b = beasts[j]; if (b && a) { b.x = a[0]; b.y = a[1]; b.tx = b.x; b.ty = b.y; b.dead = a[2] || 0; } });
  if (saved.cf) saved.cf.forEach((f, j) => { if (camps[j]) { camps[j].found = f & 1; camps[j].gone = f >> 1 & 1; if (f & 8) camps[j].armed = f >> 2 & 1; } });
  { const now0 = performance.now() / 1000; if (saved.calm) saved.calm.forEach((c, j) => { if (beasts[j] && c > 0) beasts[j].calm = now0 + c; }); }
  // the headman's fall: listeners the families sim hangs on (rv.onHeadmanFalls); each gets { why, gen, heirs, name }
  const falls = [];
  const rr = makeRng(seed * 104729 + 7); for (let n = 0; n < state.rolls; n++) rr();
  const roll = p => { state.rolls++; return rr() < p; };
  for (const b of beasts) { b.m = mesh(b.k, 18); }
  for (const c of camps) { c.m = mesh(c.k === 'bandit' ? 'tent' : 'den', 17); c.b = mesh(c.k, 18); }
  const horseM = mesh('horse', 21.5);

  const seasonNo = () => { const s = getSim(); return s ? s.year * 4 + s.season : 0; };
  let hunt = null, rehunt = 0, raid = null;

  function wound(why) {
    if (state.wounded) {
      const was = state.name; state.heirs++; state.wounded = 0; state.healFrom = -1; hunt = null; state.name = null;
      man.x = toX(vil.u); man.y = toX(vil.v) + 10; man.path = []; man.tu = -1;
      const ev = { why, gen: state.heirs + 1, heirs: state.heirs, name: was, season: seasonNo() };
      let next = null;   // a listener may name the heir: { name, rel }
      for (const cb of falls) { try { const r = cb(ev); if (r && r.name) next = r; } catch (e) { console.error(e); } }
      if (next) state.name = next.name;
      banner('The headman is dead', next && was ? `${why} ${was} is dead. His ${next.rel} ${next.name} takes the seat.` : `${why} His heir takes the seat.`);
      return;
    }
    state.wounded = 1; state.healFrom = -1; man.tu = -1;
    banner('The headman is hurt', `${why} He goes slowly until he rests in the village's sight while a season turns.`);
  }

  // a right click: an animal under it (seen) is hunted; returns true if taken
  function pick(x, y) {
    let best = null, bd = TILE * 1.4;
    for (const b of beasts) { if (b.dead || !b.m.visible) continue; const d = Math.hypot(b.x - x, b.y - y - 4); if (d < bd) { bd = d; best = b; } }
    if (!best) {
      let cb = null, cd = TILE * 2;
      for (const c of camps) { if (c.gone || !c.found) continue; const d = Math.hypot(toX(c.u) - x, toX(c.v) - y - 4); if (d < cd) { cd = d; cb = c; } }
      if (!cb) return false;
      if (cb.size >= 5) { banner('Outlaws in strength', 'Too many to face alone.'); return true; }
      raid = cb; hunt = null; walkTo(toX(cb.u), toX(cb.v) + TILE * 0.6); return true;
    }
    raid = null;
    hunt = KINDS[best.k].meat ? best : null; walkTo(best.x, best.y);
    return true;
  }

  function update(dt, camera, seen, now) {
    const sn = seasonNo();
    // the horse
    if (!state.horse) { const s = getSim(), st = s && s.settlements && s.settlements[0];
      if (st && (st.pastures || []).some(p => p.flock >= HORSE_FLOCK)) { state.horse = 1; man.tu = -1; banner('A horse', 'A horse is ready for the headman.'); } }
    man.speed = (state.wounded ? 0.5 : 1) * (state.horse ? 2 : 1); man.sightBonus = state.horse ? 3 : 0;
    const mu = toU(man.x), mv = toU(man.y), home = dVil(mu, mv) <= (o.vilSight || 18);
    // healing: a full season inside the village's sight
    if (state.wounded) {
      // he must be in sight when he comes home and stay till the season turns: then he heals, at that turn
      if (!home) state.healFrom = -1; else if (state.healFrom < 0) state.healFrom = sn;
      else if (sn > state.healFrom) { state.wounded = 0; state.healFrom = -1; banner('The headman is whole again', 'His wounds have knit.'); }
    }
    // beasts wander, come back, bite
    for (const b of beasts) {
      if (b.dead) { if (sn >= b.dead) { b.dead = 0; b.x = b.tx = toX(b.hu); b.y = b.ty = toX(b.hv); } b.m.visible = false; continue; }
      const K = KINDS[b.k], dx = b.tx - b.x, dy = b.ty - b.y, dd = Math.hypot(dx, dy), sp = K.pace * TILE * (b.calm > now ? 3 : 1);
      if (dd > 0.5) { const s = Math.min(dd, sp * dt); b.x += dx / dd * s; b.y += dy / dd * s; if (Math.abs(dx - dy) > 0.3) b.face = dx - dy > 0 ? 1 : -1; }
      else if ((b.wait -= dt) <= 0) {
        b.wait = 3 + pr() * 6;
        const u = b.hu + pr.int(-6, 6), v = b.hv + pr.int(-6, 6);
        if (u >= 0 && v >= 0 && u < RN && v < RN && dry(idx(u, v)) && (KINDS[b.k].meat || dVil(u, v) >= SAFE)) { b.tx = toX(u); b.ty = toX(v); }
      }
      const bu = toU(b.x), bv = toU(b.y), vis = bu >= 0 && bv >= 0 && bu < RN && bv < RN && !!seen[idx(bu, bv)];
      b.m.visible = vis;
      if (vis) { b.m.position.set(b.x, wy(b.y), 0.9); b.m.quaternion.copy(camera.quaternion); b.m.scale.x = b.face; }
      const dm = Math.hypot(b.x - man.x, b.y - man.y) / TILE;
      if (K.bite && b.calm <= now && dm <= BITE_R) {
        b.calm = now + 40; const a = Math.atan2(b.y - man.y, b.x - man.x); b.tx = b.x + Math.cos(a) * 8 * TILE; b.ty = b.y + Math.sin(a) * 8 * TILE;
        if (roll(K.bite)) wound(b.k === 'bear' ? 'A bear mauled him in the woods.' : 'Wolves set on him.');
        else banner(b.k === 'bear' ? 'A bear' : 'Wolves', 'He drove the beast off and came away whole.');
      }
      if (hunt === b && K.meat && dm <= HUNT_R) {
        state.meat += K.meat; b.dead = sn + 4; hunt = null; man.path = [];
        banner('A kill', `The headman brought down a ${b.k}: ${K.meat} meat for his own store.`);
      }
    }
    if (hunt && !hunt.dead && now > rehunt) { rehunt = now + 1.5; walkTo(hunt.x, hunt.y); }
    if (hunt && !man.path.length && Math.hypot(hunt.x - man.x, hunt.y - man.y) / TILE > HUNT_R * 3) hunt = null;
    // bandits
    if (raid && !raid.gone && Math.hypot(raid.u - mu, raid.v - mv) <= 1.6) {
      const c = raid; raid = null; const hurt = roll(0.3), won = roll(state.horse ? 0.8 : 0.65);
      if (won) {
        c.gone = 1; c.armed = 0;
        if (c.k === 'bandit') { state.grain += 10; banner('Outlaws driven off', `The headman has driven off the bandits at ${placeName(c)}. Their hoard, 10 grain, goes to his own store.`); }
        else banner(c.k === 'bear' ? 'A lair cleared' : 'A den cleared', `The headman has cleared the ${c.k === 'bear' ? "bear's lair" : "wolves' den"} in ${placeName(c)}.`);
        if (hurt) wound('He took a wound in the fight.');
      } else {
        const a = Math.atan2(mv - c.v, mu - c.u); man.path = []; walkTo(man.x + Math.cos(a) * 5 * TILE, man.y + Math.sin(a) * 5 * TILE);
        wound(c.k === 'bandit' ? 'The outlaws beat him back.' : 'The beasts drove him off.');
      }
    }
    if (raid && !man.path.length && Math.hypot(raid.u - mu, raid.v - mv) > 2) raid = null;
    for (const c of camps) {
      if (c.gone) { c.m.visible = c.b.visible = false; continue; }
      const i = idx(c.u, c.v), x = toX(c.u), y = toX(c.v);
      if (seen[i]) c.found = 1;
      c.m.visible = !!c.found; c.b.visible = !!seen[i];
      if (c.found) { c.m.position.set(x, wy(y), 0.8); c.m.quaternion.copy(camera.quaternion); }
      if (c.b.visible) { c.b.position.set(x + 9, wy(y + 4), 0.9); c.b.quaternion.copy(camera.quaternion); }
      const d = Math.hypot(c.u - mu, c.v - mv);
      if (d > ROB_R + 3) c.armed = 1;
      else if (c.k === 'bandit' && d <= ROB_R && c.armed && raid !== c) {
        c.armed = 0; c.found = 1; const took = Math.floor(state.meat / 2); state.meat -= took;
        if (roll(0.5)) wound(`Outlaws fell on him${took ? ' and took ' + took + ' meat' : ''}.`);
        else banner('Outlaws', took ? `Robbers waylaid the headman and took ${took} meat.` : 'Robbers waylaid the headman, but he carried nothing worth the taking.');
      }
    }
  }
  // after the headman's mesh is placed: the horse under him
  function dress(manM, face) {
    horseM.visible = !!state.horse && root.visible;
    if (!state.horse) return;
    horseM.position.copy(manM.position); horseM.quaternion.copy(manM.quaternion); horseM.scale.x = face; horseM.position.z -= 0.1;
    manM.translateY(6);
  }
  function save() {
    const now = performance.now() / 1000;
    const st = { ...state }; if (purse) { delete st.meat; delete st.grain; }   // kept in the family store then
    return { st, an: beasts.map(b => [Math.round(b.x), Math.round(b.y), b.dead]), cf: camps.map(c => c.found | c.gone << 1 | c.armed << 2 | 8),
      calm: beasts.map(b => Math.max(0, Math.round((b.calm - now) * 10) / 10)) };
  }
  const clear = () => { hunt = null; raid = null; };
  // unused since the headman keeps his own store (Dustin 2026-12-04); kept for the old village store path
  function deliver(store) {
    if (!store) return;
    if (state.meat) { store.meat = (store.meat || 0) + state.meat; state.gaveMeat += state.meat; state.meat = 0; }
    if (state.grain) { store.grain = (store.grain || 0) + state.grain; state.gaveGrain += state.grain; state.grain = 0; }
  }
  const onFalls = cb => { falls.push(cb); return () => { const i = falls.indexOf(cb); if (i >= 0) falls.splice(i, 1); }; };
  return { update, pick, clear, dress, save, deliver, onFalls, setPurse, state, beasts, camps };
}
