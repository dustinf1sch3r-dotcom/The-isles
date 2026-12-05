// The families revamp, phase 6 (?revamp=1): encounters out on the land round home.
// Wild beasts wander the woods and moor (deer and boar to hunt, wolves and bears to fear, none of those within
// SAFE tiles of the village), bandit camps lie far off on rough ground, the headman takes wounds and heals at
// home, dies of a second wound (his heir takes the seat), and rides once a pasture holds a flock of HORSE_FLOCK.
// Placement is seeded (rand.js); the rolls come from their own rng, replayed on load by its count.
import { makeRng } from '../rand.js';
import { drawBeasts, BIG, BIG_FOOT } from './beasts.js';
import { CW, CH, FOOT } from './headman.js';

const KINDS = {
  deer: { meat: 4, pace: 0.5, w: 12, h: 11 },
  hind: { meat: 4, pace: 0.5, w: 11, h: 10 },
  fawn: { meat: 2, pace: 0.5, w: 7, h: 7 },
  boar: { meat: 6, pace: 0.35, w: 11, h: 8 },
  wolf: { bite: 0.4, pace: 0.55, w: 12, h: 8 },
  bear: { bite: 0.7, pace: 0.3, w: 14, h: 11 },
};
const HOME_KEEP = 22, TOWN_KEEP = 14, SAFE = 30, CAMP_FAR = 60, BITE_R = 2, ROB_R = 3, HUNT_R = 1.1, HORSE_FLOCK = 10;

export function makeEncounters(THREE, root, o) {
  const { L, RN, OFF, TILE, idx, seed, vil, man, wy, banner, getSim, saved = {}, walkTo, look } = o;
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
  const beast = (k, u, v, lead) => { const b = { k, hu: u, hv: v, x: toX(u), y: toX(v), tx: toX(u), ty: toX(v), dead: 0, calm: 0, face: 1, wait: pr() * 5, walk: 0, lead };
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
  for (const b of beasts) { b.m = mesh(b.k, 4.48); }
  // a camp's folk: up to three stand about it, each bandit with his own look (from the camp's place, not the rolls)
  for (const c of camps) { c.m = mesh(c.k === 'bandit' ? 'camp' : 'den', 4.47);
    c.bs = []; for (let j = 0; j < Math.min(3, c.size); j++) c.bs.push(mesh(c.k === 'bandit' ? 'bandit' + (1 + (c.u * 7 + c.v * 13 + j) % 3) : c.k, 4.48));
    c.b = c.bs[0]; }
  const horseM = mesh('horse', 4.48);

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
      if (b.dead) { if (sn >= b.dead) { b.dead = 0; b.x = b.tx = toX(b.hu); b.y = b.ty = toX(b.hv); } b.m.visible = false; b.m.shadow.visible = false; continue; }
      const K = KINDS[b.k], dx = b.tx - b.x, dy = b.ty - b.y, dd = Math.hypot(dx, dy), sp = K.pace * TILE * (b.calm > now ? 3 : 1);
      if (dd > 0.5) { const s = Math.min(dd, sp * dt), nx = b.x + dx / dd * s, ny = b.y + dy / dd * s;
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
      if (K.bite && b.calm <= now && dm <= BITE_R) {
        b.calm = now + 40; const a = Math.atan2(b.y - man.y, b.x - man.x); b.tx = b.x + Math.cos(a) * 8 * TILE; b.ty = b.y + Math.sin(a) * 8 * TILE;
        if (b.herd) bolt(b, man.x, man.y, now);
        if (roll(K.bite)) wound(b.k === 'bear' ? 'A bear mauled him in the woods.' : 'Wolves set on him.');
        else banner(b.k === 'bear' ? 'A bear' : 'Wolves', 'He drove the beast off and came away whole.');
      }
      if (hunt === b && K.meat && dm <= HUNT_R) {
        state.meat += K.meat; b.dead = sn + 4; hunt = null; man.path = []; bolt(b, man.x, man.y, now);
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
        if (roll(0.5)) wound(`Outlaws fell on him${took ? ' and took ' + took + ' meat' : ''}.`);
        else banner('Outlaws', took ? `Robbers waylaid the headman and took ${took} meat.` : 'Robbers waylaid the headman, but he carried nothing worth the taking.');
      }
    }
  }
  // the headman's own art carries the pony (src/revamp/headman.js): says whether he rides
  function dress() { horseM.visible = horseM.shadow.visible = false; return !!state.horse; }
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
  return { nearTown, update, pick, clear, dress, save, deliver, onFalls, setPurse, state, beasts, camps };
}
