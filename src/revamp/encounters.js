// The families revamp, phase 6 (?revamp=1): encounters out on the land round home.
// Wild beasts wander the woods and moor (deer and boar to hunt, wolves and bears to fear, none of those within
// SAFE tiles of the village), bandit camps lie far off on rough ground, and the headman rides once a pasture holds a flock of HORSE_FLOCK.
// Health (Dustin 2026-12-05): he has MAX_HP, each beast its kind's hp; in a fight they trade a blow every BLOW s (his by
// his weapon, less nothing; theirs by kind, less his armour: kit.js through the tribe), walking off breaks it only before the beast fights back, at 0 he
// falls and his heir takes the seat; under half he goes at half pace; he heals a day's worth a day at home, a sixth abroad.
// Placement is seeded (rand.js); the rolls come from their own rng, replayed on load by its count.
import { makeRng } from '../rand.js';
import { drawBeasts, BIG, BIG_FOOT } from './beasts.js';
import { CW, CH, FOOT } from './headman.js';

const KINDS = {
  deer: { meat: 4, hp: 4, hit: 0, pace: 0.5, w: 12, h: 11 },
  hind: { meat: 4, hp: 4, hit: 0, pace: 0.5, w: 11, h: 10 },
  fawn: { meat: 2, hp: 2, hit: 0, pace: 0.5, w: 7, h: 7 },
  boar: { meat: 6, hp: 6, hit: 2, pace: 0.35, w: 11, h: 8 },              // fights back once struck
  wolf: { bite: 1, hides: 2, hp: 5, hit: 2, pace: 0.55, w: 12, h: 8 },     // sets on him unbidden
  bear: { bite: 1, hides: 4, hp: 14, hit: 4, pace: 0.3, w: 14, h: 11 },
};
const HOME_KEEP = 22, TOWN_KEEP = 14, SAFE = 30, CAMP_FAR = 60, BITE_R = 2, ROB_R = 3, HUNT_R = 1.1, HORSE_FLOCK = 10;
export const MAX_HP = 10, BLOW = 1, REACH = 1.3, LEAVE = 4, HOME_HEAL = 1, WILD_HEAL = 1 / 6;   // REACH, LEAVE in tiles; heal a day

export function makeEncounters(THREE, root, o) {
  const { L, RN, OFF, TILE, idx, seed, vil, man, wy, banner, getSim, saved = {}, walkTo, look } = o;
  const days = o.days || (() => 1);   // game days a real second (0 when the clock stands)
  const blocked = o.blocked || (() => false);   // (x, y): a house, work or building of the home map stands there
  const G = { SEA: 1, LAKE: 2 };
  const toX = u => (u - OFF + 0.5) * TILE, toU = x => Math.floor(x / TILE) + OFF;
  const dVil = (u, v) => Math.hypot(u - vil.u, v - vil.v);
  // Dustin 2026-12-05: no beast is placed in or wanders into a village, ours (HOME_KEEP tiles) or another (TOWN_KEEP)
  const towns = o.towns || [];
  const nearTown = (u, v) => dVil(u, v) < HOME_KEEP || towns.some(([a, c]) => Math.hypot(u - a, v - c) < TOWN_KEEP);
  const dry = i => !L.wk[i] && L.gr[i] !== 4;
  const shut = (x, y) => { const u = toU(x), v = toU(y); return u < 0 || v < 0 || u >= RN || v >= RN || !dry(idx(u, v)) || blocked(x, y); };
  // the whole body, not just the feet: the feet and a step each way along the body (bear the widest)
  const shutBody = (x, y, k) => { const r = k === 'bear' ? 8 : 5; return shut(x, y) || shut(x + r, y - r) || shut(x - r, y + r) || shut(x + r * 0.6, y + r * 0.6) || shut(x - r * 0.6, y - r * 0.6); };

  // --- meshes: one atlas a kind (beasts.js; walkers four frames across), at the headman's scale (4 fine px a world px x HS),
  // the plane's anchor on the feet; each walker has its own texture copy so its frame (UV offset) is its own
  const HS = 0.75, atlas = drawBeasts(), R = Math.SQRT1_2, UP = 1 / Math.cos(Math.PI / 6), tex = {}, geos = {};
  for (const k in atlas) {
    const t = new THREE.CanvasTexture(atlas[k]); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    const big = BIG[k], w = (big ? big[0] : CW) / 4 * HS, h = (big ? big[1] : CH) / 4 * HS, foot = big ? BIG_FOOT : FOOT;
    if (!big) t.repeat.set(1 / 4, 1);
    tex[k] = t; geos[k] = new THREE.PlaneGeometry(w, h).translate(0, h / 2 - ((big ? big[1] : CH) - foot) / 4 * HS, 0);
  }
  // an upright card at its foot's depth (as the headman, revamp.js), so a wall or tree in front hides it whole
  const footDepth = mt => { mt.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 foot_ = projectionMatrix * modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); gl_Position.z = foot_.z / foot_.w * gl_Position.w; }`); };
    mt.customProgramCacheKey = () => 'beast-foot'; return mt; };
  // its shadow: a dark oval on the ground, thrown a little down-right from the west light (as the headman's)
  const shGeo = new THREE.CircleGeometry(4, 12), shMat = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.55, depthTest: true, depthWrite: false });
  // half the body's length along the view and half its width, in quarters of a world px over HS: a long shadow under the whole body
  const ctMat = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthTest: true, depthWrite: false });
  const SHW = { deer: [1.25, 0.45], hind: [1.1, 0.4], fawn: [0.75, 0.3], boar: [1.15, 0.5], wolf: [1.25, 0.45], bear: [1.8, 0.65], horse: [1.9, 0.6], camp: [4.2, 1.8], den: [3.8, 1.6] };
  const mesh = (k, order) => { const t = BIG[k] ? tex[k] : tex[k].clone();
    const m = new THREE.Mesh(geos[k], footDepth(new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.5, depthTest: true, depthWrite: true, side: THREE.DoubleSide })));
    m.renderOrder = order; m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; root.add(m);
    const sh = new THREE.Mesh(shGeo, shMat), [sx, sy] = SHW[k] || [0.9, 0.5]; sh.scale.set(sx * HS, sy * HS, 1); sh.rotation.z = Math.PI / 4;   // along the body as it stands across the view
    sh.renderOrder = 21; sh.frustumCulled = false; sh.visible = false; root.add(sh); m.shadow = sh;
    // where the feet touch: a smaller, darker patch, so the beast stands on the ground and not over its shadow
    const ct = new THREE.Mesh(shGeo, ctMat); ct.scale.set(0.7, 0.55, 1); ct.renderOrder = 21; ct.frustumCulled = false; ct.position.z = 0.25; sh.add(ct); ct.position.set(0, 0, 0.05);
    return m; };
  // stood upright across the view like the headman (revamp.js), feet on (x, y), turned by face; fr the walk frame
  const stand = (m, x, y, z, face, fr) => { m.matrix.set(face * R, 0, R, x, face * R, 0, -R, wy(y), 0, UP, 0, z, 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true;
    m.shadow.position.set(x - 1.2, wy(y - 1.8), 0.2);   // centred on the feet as drawn
    if (fr != null) m.material.map.offset.set(fr / 4, 0); };

  // --- the beasts: placed from the seed on woods and moor. Deer go in herds (Dustin 2026-12-05: 5-12, about a stag to four
  // hinds, up to two fawns), boar in sounders of 2-4; a spot that rolls deer or boar takes a herd only now and then, so the
  // deer and boar come to about as many as before, in fewer, bigger groups. All from the placement rng (pr).
  const pr = makeRng(seed * 7919 + 31), beasts = [], HERD = 3;
  const room = (u, v, k) => u >= 0 && v >= 0 && u < RN && v < RN && dry(idx(u, v)) && !nearTown(u, v) && !shutBody(toX(u), toX(v), k);
  const beast = (k, u, v, lead) => { const b = { k, hu: u, hv: v, x: toX(u), y: toX(v), tx: toX(u), ty: toX(v), dead: 0, calm: 0, face: 1, wait: pr() * 5, walk: 0, lead, hp: KINDS[k].hp, angry: 0 };
    beasts.push(b); return b; };
  // Dustin 2026-12-05: twice the deer (DEER_MAX), the rest as before (OTHER_MAX)
  const DEER_MAX = 130, OTHER_MAX = 75, isDeer = b => b.k === 'deer' || b.k === 'hind' || b.k === 'fawn';
  let nDeer = 0, nOther = 0; const count = () => { nDeer = beasts.filter(isDeer).length; nOther = beasts.length - nDeer; };
  for (let n = 0; n < 16000 && (nDeer < DEER_MAX || nOther < OTHER_MAX); n++, count()) {
    const u = pr.int(0, RN - 1), v = pr.int(0, RN - 1), i = idx(u, v), gr = L.gr[i];
    if (L.wk[i] || (gr !== 1 && gr !== 2)) continue;
    const d = dVil(u, v); if (nearTown(u, v)) continue;
    const r = pr(); let k;
    if (d < SAFE) k = r < 0.65 ? 'deer' : 'boar';
    else k = gr === 1 ? (r < 0.4 ? 'deer' : r < 0.65 ? 'boar' : r < 0.88 ? 'wolf' : 'bear') : (r < 0.55 ? 'deer' : r < 0.85 ? 'wolf' : 'boar');
    if (k === 'deer' ? nDeer >= DEER_MAX : nOther >= OTHER_MAX) continue;
    if (k === 'wolf' || k === 'bear') { beast(k, u, v, null); continue; }
    if (pr() > (k === 'deer' ? 2 / 9 : 1 / 3)) continue;
    if (!room(u, v, k === 'deer' ? 'hind' : k)) continue;
    let kinds;
    if (k === 'boar') kinds = new Array(pr.int(2, 4)).fill('boar');
    else { const n = pr.int(5, 12), f = pr.int(0, 2), st = Math.max(1, Math.round((n - f) / 5));
      kinds = ['hind']; for (let j = 1; j < n; j++) kinds.push(j <= st ? 'deer' : j > n - 1 - f ? 'fawn' : 'hind'); }
    const lead = beast(kinds[0], u, v, null); lead.herd = [lead];
    for (const kk of kinds.slice(1)) {
      for (let t = 0; t < 12; t++) { const a = u + pr.int(-HERD, HERD), c = v + pr.int(-HERD, HERD);
        if (room(a, c, kk)) { const b = beast(kk, a, c, lead); b.herd = lead.herd; lead.herd.push(b); b.x += pr() * 8 - 4; b.y += pr() * 8 - 4; b.tx = b.x; b.ty = b.y; break; } }
    }
  }
  // one of a herd takes fright: they all bolt the same way, from (x, y)
  const bolt = (b, x, y, now) => { const a = Math.atan2(b.y - y, b.x - x);
    for (const m of b.herd || [b]) { if (m.dead) continue; m.calm = Math.max(m.calm, now + 6); m.wait = 2 + pr() * 2;
      m.tx = m.x + Math.cos(a) * 8 * TILE + (pr() - 0.5) * TILE * 2; m.ty = m.y + Math.sin(a) * 8 * TILE + (pr() - 0.5) * TILE * 2; } };
  // --- bandit camps: far off on rough ground
  const camps = [];
  for (let n = 0; n < 6000 && camps.length < 3 + (seed % 3); n++) {
    const u = pr.int(4, RN - 5), v = pr.int(4, RN - 5), i = idx(u, v);
    if (L.wk[i] || !(L.gr[i] === 1 || L.gr[i] === 2 || L.hill[i]) || L.gr[i] === 4 || dVil(u, v) < CAMP_FAR || nearTown(u, v)) continue;
    if (camps.some(c => Math.hypot(c.u - u, c.v - v) < 40)) continue;
    camps.push({ u, v, found: 0, armed: 1, k: 'bandit', size: pr() < 0.5 ? pr.int(2, 3) : pr.int(5, 7), gone: 0 });
  }
  // wolves' dens and bears' lairs: small camps of beasts, far off in the woods and moor
  for (let n = 0, want = 3 + (seed % 2); n < 6000 && camps.filter(c => c.k !== 'bandit').length < want; n++) {
    const u = pr.int(4, RN - 5), v = pr.int(4, RN - 5), i = idx(u, v);
    if (L.wk[i] || (L.gr[i] !== 1 && L.gr[i] !== 2) || dVil(u, v) < 45 || nearTown(u, v)) continue;
    if (camps.some(c => Math.hypot(c.u - u, c.v - v) < 25)) continue;
    camps.push({ u, v, found: 0, armed: 1, k: L.gr[i] === 1 && pr() < 0.4 ? 'bear' : 'wolf', size: 2, gone: 0 });
  }
  const placeName = c => `the ${c.u < RN / 3 ? 'west' : c.u > RN * 2 / 3 ? 'east' : ''}${c.v < RN / 3 ? (c.u < RN / 3 || c.u > RN * 2 / 3 ? '-north' : 'north') : c.v > RN * 2 / 3 ? (c.u < RN / 3 || c.u > RN * 2 / 3 ? '-south' : 'south') : ''} ${L.gr[idx(c.u, c.v)] === 1 ? 'woods' : L.gr[idx(c.u, c.v)] === 2 ? 'moor' : 'hills'}`.replace('the  ', 'the middle ').replace('the -', 'the ');
  const state = { meat: 0, grain: 0, hides: 0, hp: MAX_HP, heirs: 0, horse: 0, rolls: 0, name: null, gaveMeat: 0, gaveGrain: 0 };
  Object.assign(state, saved.st || {});
  if ('wounded' in state) { if (!saved.st.hp) state.hp = state.wounded ? MAX_HP / 2 : MAX_HP; delete state.wounded; delete state.healFrom; }   // saves from before health
  // meat and grain live in the headman's family store once a purse is set (setPurse, from main.js): { get, add, take }
  let purse = null; const loose = { meat: state.meat || 0, grain: state.grain || 0, hides: state.hides || 0 };
  for (const k of ['meat', 'grain', 'hides']) Object.defineProperty(state, k, { enumerable: true,
    get: () => (purse ? purse.get(k) : loose[k]),
    set: v => { if (!purse) { loose[k] = v; return; } const d = v - purse.get(k); if (d > 0) purse.add(k, d); else if (d < 0) purse.take(k, -d); } });
  // his weapon and armour (kit.js via hook.js): a club and none until the tribe is linked
  let kit = { dmg: () => 2, guard: () => 0, wear: () => null };
  const setKit = k => { kit = k; };
  function setPurse(p) { purse = p; for (const k in loose) { if (loose[k] > 0) p.add(k, loose[k]); loose[k] = 0; } }
  if (saved.an) saved.an.forEach((a, j) => { const b = beasts[j]; if (b && a) { b.x = a[0]; b.y = a[1]; b.tx = b.x; b.ty = b.y; b.dead = a[2] || 0; if (a[3] != null) b.hp = a[3]; } });
  if (saved.cf) saved.cf.forEach((f, j) => { if (camps[j]) { camps[j].found = f & 1; camps[j].gone = f >> 1 & 1; if (f & 8) camps[j].armed = f >> 2 & 1; } });
  { const now0 = performance.now() / 1000; if (saved.calm) saved.calm.forEach((c, j) => { if (beasts[j] && c > 0) beasts[j].calm = now0 + c; }); }
  // the headman's fall: listeners the families sim hangs on (rv.onHeadmanFalls); each gets { why, gen, heirs, name }
  const falls = [];
  const rr = makeRng(seed * 104729 + 7); for (let n = 0; n < state.rolls; n++) rr();
  const roll = p => { state.rolls++; return rr() < p; };
  for (const b of beasts) { b.m = mesh(b.k, 4.48); }
  // a camp's folk: up to three stand about it, each bandit with his own look (from the camp's place, not the rolls)
  for (const c of camps) { c.m = mesh(c.k === 'bandit' ? 'camp' : 'den', 4.47);
    c.bs = []; for (let j = 0; j < Math.min(3, c.size); j++) c.bs.push(mesh(c.k === 'bandit' ? 'bandit' + (1 + (c.u * 7 + c.v * 13 + j) % 3) : c.k, 4.48));
    c.b = c.bs[0]; }
  const horseM = mesh('horse', 4.48);

  const seasonNo = () => { const s = getSim(); return s ? s.year * 4 + s.season : 0; };
  let hunt = null, rehunt = 0, raid = null;

  let foe = null, nextBlow = 0, dayAcc = 0, low = state.hp < MAX_HP / 2;
  // a blow's harm: the base, a step less or more one time in four each
  const spread = n => { state.rolls++; const r = rr(); return n + (r < 0.25 ? -1 : r > 0.75 ? 1 : 0); };
  function fall(why) {
    const was = state.name; state.heirs++; state.hp = MAX_HP; low = false; hunt = null; foe = null; state.name = null;
    man.x = toX(vil.u); man.y = toX(vil.v) + 10; man.path = []; man.tu = -1;
    const ev = { why, gen: state.heirs + 1, heirs: state.heirs, name: was, season: seasonNo() };
    let next = null;   // a listener may name the heir: { name, rel }
    for (const cb of falls) { try { const r = cb(ev); if (r && r.name) next = r; } catch (e) { console.error(e); } }
    if (next) state.name = next.name;
    banner('The headman is dead', next && was ? `${why} ${was} is dead. His ${next.rel} ${next.name} takes the seat.` : `${why} His heir takes the seat.`);
  }
  // harm taken (armour already counted): at 0 he falls; under half he is badly hurt and goes slowly
  function hurt(n, why) {
    if (n <= 0) return;
    state.hp = Math.max(0, state.hp - n); man.hurtT = performance.now() / 1000;
    const br = kit.wear('armour'); if (br) banner('Armour spent', `His ${br} is cut to pieces. Have another made.`);
    if (state.hp <= 0) { fall(why); return; }
    if (!low && state.hp < MAX_HP / 2) { low = true; man.tu = -1; banner('The headman is badly hurt', `${why} He goes slowly till his wounds knit; they knit fastest at home.`); }
  }
  const armoured = n => Math.max(0, n - kit.guard());

  // a right click: an animal under it (seen) is hunted; returns true if taken
  function pick(x, y) {
    if (locked()) { banner('In the fight', 'He cannot break off now: it ends when he or the beast falls.'); return true; }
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
    hunt = best; walkTo(best.x, best.y);
    return true;
  }

  // Dustin 2026-12-05: once a beast fights back there is no walking off; it ends when he or the beast falls
  const locked = () => !!(foe && foe.angry && !foe.dead);
  // one beast fought: break off when he is LEAVE tiles away, else a blow each way every BLOW s within REACH
  function fight(b, K, dm, now, sn) {
    if (!b.angry && dm > LEAVE) { foe = null; if (hunt === b) hunt = null; if (b.angry) { b.calm = now + 40; b.angry = 0; flee(b); } return; }
    if (dm > REACH || now < nextBlow) return;
    nextBlow = now + BLOW;
    const d = Math.max(1, spread(kit.dmg())); b.hp -= d; b.hurtT = now; man.strikeT = now; man.at = [b.x, b.y];
    const br = kit.wear('weapon'); if (br) banner('Weapon spent', `His ${br} broke in the fight. He takes up a club.`);
    if (b.hp <= 0) {
      b.dead = sn + 4; b.angry = 0; if (b.herd) bolt(b, man.x, man.y, now); foe = null; hunt = null; man.path = [];
      if (K.meat) { state.meat += K.meat; banner('A kill', `The headman brought down a ${b.k}: ${K.meat} meat for his own store.`); }
      else { state.hides += K.hides; banner('A kill', `The headman slew a ${b.k}: ${K.hides} hides for his own store.`); }
      return;
    }
    if (K.hit) { b.angry = 1; b.strikeT = now + 0.45;   // it strikes back half a beat later
      const t = armoured(spread(K.hit)); b.pend = t; }
    else flee(b);   // a deer runs, and he must run it down
  }
  const flee = b => { const a = Math.atan2(b.y - man.y, b.x - man.x); b.tx = b.x + Math.cos(a) * 6 * TILE; b.ty = b.y + Math.sin(a) * 6 * TILE; };
  // health bars over the hurt and the fighting: an upright strip across the view above the head
  const barGeo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  const barMat = c => new THREE.MeshBasicMaterial({ color: c, depthTest: false, depthWrite: false, transparent: true });
  const mkBar = fill => { const bg = new THREE.Mesh(barGeo, barMat(0x1c140c)), fg = new THREE.Mesh(barGeo, barMat(fill));
    for (const m of [bg, fg]) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 60; m.visible = false; root.add(m); } bg.renderOrder = 59; return { bg, fg }; };
  const placeBar = (m, x, y, h, x0, w, ht) => { m.matrix.set(R * w, 0, R, x + R * x0, R * w, 0, -R, wy(y) + R * x0, 0, UP * ht, 0, h, 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true; };
  const BW = 5;
  function setBar(br, show, x, y, h, f) {
    br.bg.visible = br.fg.visible = show; if (!show) return;
    placeBar(br.bg, x, y, h, -BW / 2 - 0.3, BW + 0.6, 1.1); placeBar(br.fg, x, y, h + 0.03, -BW / 2, BW * Math.max(0, f), 0.6);
  }
  function bars(b, show, x, y, f, now) {
    if (show && !b.bar) b.bar = mkBar(0xb8402e);
    if (b.bar) setBar(b.bar, show, x, y, KINDS[b.k].h * 0.85 + 0.8, f);
    // its strike: the blow lands (half a beat after his) and it lunges at him
    if (b.pend != null && now >= b.strikeT) { const t = b.pend; b.pend = null; b.lungeT = now;
      if (foe === b) hurt(t, b.k === 'bear' ? 'A bear mauled him in the woods.' : b.k === 'wolf' ? 'A wolf tore at him.' : 'A boar gored him.'); }
    const lg = b.lungeT && now - b.lungeT < 0.15; if (lg && b.m.visible) { const a = Math.atan2(man.y - b.y, man.x - b.x); stand(b.m, b.x + Math.cos(a) * 3, b.y + Math.sin(a) * 3, 0.9, b.face); }
  }
  const mBar = mkBar(0x7a9a3a);
  function manBar(now) {
    const show = root.visible && (state.hp < MAX_HP || !!foe);
    setBar(mBar, show, man.x, man.y, (state.horse ? 15 : 11.5), state.hp / MAX_HP);
    mBar.fg.material.color.setHex(state.hp < MAX_HP / 2 ? 0xc8822a : 0x7a9a3a);
    // his blow: a short lunge toward what he strikes (revamp.js adds man.lunge where it stands him)
    man.lunge = man.strikeT && now - man.strikeT < 0.15 && man.at ? (() => { const a = Math.atan2(man.at[1] - man.y, man.at[0] - man.x); return [Math.cos(a) * 3, Math.sin(a) * 3]; })() : null;
  }

  function update(dt, camera, seen, now) {
    const sn = seasonNo();
    // the horse
    if (!state.horse) { const s = getSim(), st = s && s.settlements && s.settlements[0];
      if (st && (st.pastures || []).some(p => p.flock >= HORSE_FLOCK)) { state.horse = 1; man.tu = -1; banner('A horse', 'A horse is ready for the headman.'); } }
    if (low !== state.hp < MAX_HP / 2) { low = !low; man.tu = -1; }
    man.speed = (low ? 0.5 : 1) * (state.horse ? 2 : 1); man.sightBonus = state.horse ? 3 : 0;
    const mu = toU(man.x), mv = toU(man.y), home = dVil(mu, mv) <= (o.vilSight || 18);
    // healing: a day's worth a day at home, a sixth of that abroad; none in a fight
    if (state.hp < MAX_HP && !foe) {
      dayAcc += dt * days(); const whole = Math.floor(dayAcc); dayAcc -= whole;
      if (whole) { state.hp = Math.min(MAX_HP, state.hp + whole * (home ? HOME_HEAL : WILD_HEAL));
        if (low && state.hp >= MAX_HP / 2) { low = false; man.tu = -1; }
        if (state.hp >= MAX_HP && man.hurtT) { man.hurtT = 0; banner('The headman is whole again', 'His wounds have knit.'); } }
    } else dayAcc = 0;
    // beasts wander, come back, bite
    for (const b of beasts) {
      if (b.dead) { if (sn >= b.dead) { b.dead = 0; b.hp = KINDS[b.k].hp; b.angry = 0; b.x = b.tx = toX(b.hu); b.y = b.ty = toX(b.hv); } b.m.visible = false; b.m.shadow.visible = false; if (b.bar) b.bar.bg.visible = b.bar.fg.visible = false; continue; }
      const K = KINDS[b.k];
      if (foe === b && b.angry) { b.tx = man.x; b.ty = man.y; }
      const dx = b.tx - b.x, dy = b.ty - b.y, dd = Math.hypot(dx, dy), sp = K.pace * TILE * (b.calm > now ? 3 : 1);
      if (dd > (foe === b ? REACH * TILE * 0.6 : 0.5)) { const s = Math.min(dd, sp * dt), nx = b.x + dx / dd * s, ny = b.y + dy / dd * s;
        // a step onto water, crag or a building stops it there (it picks another way next); one already on such ground may walk off
        if ((shutBody(nx, ny, b.k) || nearTown(toU(nx), toU(ny))) && !(shutBody(b.x, b.y, b.k) || nearTown(toU(b.x), toU(b.y)))) { b.tx = b.x; b.ty = b.y; b.walk = 0; }
        else { b.walk += dt; b.x = nx; b.y = ny; if (Math.abs(dx - dy) > 0.3) b.face = dx - dy > 0 ? 1 : -1; } }
      else if ((shutBody(b.x, b.y, b.k) || nearTown(toU(b.x), toU(b.y))) && (b.x !== toX(b.hu) || b.y !== toX(b.hv))) { b.tx = toX(b.hu); b.ty = toX(b.hv); }   // stood on a house (one raised under it): off home
      else if ((b.walk = 0, b.wait -= dt) <= 0) {
        b.wait = 3 + pr() * 6;
        const ld = b.lead && !b.lead.dead ? b.lead : null, cu = ld ? toU(ld.tx) : b.hu, cv = ld ? toU(ld.ty) : b.hv, rr = ld ? HERD : 6;
        const u = cu + pr.int(-rr, rr), v = cv + pr.int(-rr, rr);
        if (u >= 0 && v >= 0 && u < RN && v < RN && dry(idx(u, v)) && !nearTown(u, v) && !shutBody(toX(u), toX(v), b.k) && (KINDS[b.k].meat || dVil(u, v) >= SAFE)) { b.tx = toX(u) + (ld ? pr() * 8 - 4 : 0); b.ty = toX(v) + (ld ? pr() * 8 - 4 : 0); }
      }
      const bu = toU(b.x), bv = toU(b.y), vis = bu >= 0 && bv >= 0 && bu < RN && bv < RN && !!seen[idx(bu, bv)];
      b.m.visible = vis; b.m.shadow.visible = vis;
      if (vis) stand(b.m, b.x, b.y, 0.9, b.face, b.walk ? Math.floor(b.walk * (b.calm > now ? 9 : 5)) % 4 : 0);
      const dm = Math.hypot(b.x - man.x, b.y - man.y) / TILE;
      if (!foe && K.bite && b.calm <= now && dm <= BITE_R) {   // wolves and bears set on him
        foe = b; b.angry = 1; nextBlow = now + BLOW * 0.5;
        banner(b.k === 'bear' ? 'A bear!' : 'A wolf!', `A ${b.k} sets on the headman. There is no fleeing now: it is him or the beast.`);
      }
      if (hunt === b && !foe && dm <= REACH) { foe = b; nextBlow = now; }
      if (foe === b) { if (locked()) man.path = []; fight(b, K, dm, now, sn); }
      bars(b, vis && (b.hp < K.hp || foe === b), b.x, b.y, b.hp / K.hp, now);
    }
    if (hunt && !hunt.dead && now > rehunt) { rehunt = now + 1.5; walkTo(hunt.x, hunt.y); }
    if (hunt && !foe && !man.path.length && Math.hypot(hunt.x - man.x, hunt.y - man.y) / TILE > REACH * 3) hunt = null;
    manBar(now);
    // bandits
    if (raid && !raid.gone && Math.hypot(raid.u - mu, raid.v - mv) <= 1.6) {
      const c = raid; raid = null; const cut = roll(0.3), won = roll((state.horse ? 0.8 : 0.65) + 0.05 * (kit.dmg() - 2) + 0.05 * kit.guard());
      if (won) {
        c.gone = 1; c.armed = 0;
        if (c.k === 'bandit') { state.grain += 10; banner('Outlaws driven off', `The headman has driven off the bandits at ${placeName(c)}. Their hoard, 10 grain, goes to his own store.`); }
        else banner(c.k === 'bear' ? 'A lair cleared' : 'A den cleared', `The headman has cleared the ${c.k === 'bear' ? "bear's lair" : "wolves' den"} in ${placeName(c)}.`);
        if (cut) hurt(armoured(spread(3)), 'He took a wound in the fight.');
      } else {
        const a = Math.atan2(mv - c.v, mu - c.u); man.path = []; walkTo(man.x + Math.cos(a) * 5 * TILE, man.y + Math.sin(a) * 5 * TILE);
        hurt(armoured(spread(4)), c.k === 'bandit' ? 'The outlaws beat him back.' : 'The beasts drove him off.');
      }
    }
    if (raid && !man.path.length && Math.hypot(raid.u - mu, raid.v - mv) > 2) raid = null;
    for (const c of camps) {
      if (c.gone) { for (const m of [c.m, ...c.bs]) m.visible = m.shadow.visible = false; continue; }
      const i = idx(c.u, c.v), x = toX(c.u), y = toX(c.v);
      if (seen[i]) c.found = 1;
      c.m.visible = c.m.shadow.visible = !!c.found;
      if (c.found) stand(c.m, x, y, 0.8, 1);
      c.bs.forEach((m, j) => { m.visible = m.shadow.visible = !!seen[i]; if (m.visible) stand(m, x + 10 + j * 7, y + 6 + (j % 2) * 4, 0.9, j % 2 ? -1 : 1, 0); });
      const d = Math.hypot(c.u - mu, c.v - mv);
      if (d > ROB_R + 3) c.armed = 1;
      else if (c.k === 'bandit' && d <= ROB_R && c.armed && raid !== c) {
        c.armed = 0; c.found = 1; const took = Math.floor(state.meat / 2); state.meat -= took;
        if (roll(0.5)) hurt(armoured(spread(3)), `Outlaws fell on him${took ? ' and took ' + took + ' meat' : ''}.`);
        else banner('Outlaws', took ? `Robbers waylaid the headman and took ${took} meat.` : 'Robbers waylaid the headman, but he carried nothing worth the taking.');
      }
    }
  }
  // the headman's own art carries the pony (src/revamp/headman.js): says whether he rides
  function dress() { horseM.visible = horseM.shadow.visible = false; return !!state.horse; }
  function save() {
    const now = performance.now() / 1000;
    const st = { ...state }; if (purse) { delete st.meat; delete st.grain; delete st.hides; }   // kept in the family store then
    return { st, an: beasts.map(b => [Math.round(b.x), Math.round(b.y), b.dead, b.hp]), cf: camps.map(c => c.found | c.gone << 1 | c.armed << 2 | 8),
      calm: beasts.map(b => Math.max(0, Math.round((b.calm - now) * 10) / 10)) };
  }
  // a walk elsewhere: no more hunting; a fight breaks off once he is LEAVE tiles away
  const clear = () => { if (locked()) return; hunt = null; raid = null; };
  // unused since the headman keeps his own store (Dustin 2026-12-04); kept for the old village store path
  function deliver(store) {
    if (!store) return;
    if (state.meat) { store.meat = (store.meat || 0) + state.meat; state.gaveMeat += state.meat; state.meat = 0; }
    if (state.grain) { store.grain = (store.grain || 0) + state.grain; state.gaveGrain += state.grain; state.grain = 0; }
  }
  const onFalls = cb => { falls.push(cb); return () => { const i = falls.indexOf(cb); if (i >= 0) falls.splice(i, 1); }; };
  return { locked, nearTown, update, pick, clear, dress, save, deliver, onFalls, setPurse, setKit, state, beasts, camps, get foe() { return foe; } };
}
