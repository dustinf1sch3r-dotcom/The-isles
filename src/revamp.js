// The families revamp, phase 1 (?revamp=1): the home region of 384x384 tiles cut from the region's isle round
// the chosen site, drawn in 64x64 chunks a frame at a time; fog of war (explored kept as a bitset in the save);
// the headman, one unit the player walks (right-click) in real time, seeing 6 tiles (+3 from high ground).
// The home map's 96x96 sits in the middle at the same scale (SCALE home tiles a region tile), so the old village
// runs on underneath unchanged. No sim state here beyond `sim.revamp` {ex, x, y}.
import { drawHeadman, LOOKS, CW as HCW, CH as HCH, FOOT as HFOOT } from './revamp/headman.js';
import { makeRng, valueNoise } from './rand.js';
import { W as RW, H as RH, T, RIVER_FLOW, namer } from './region/gen.js';
import { landLimitsGrid } from './revamp/land.js';
import { SCALE, WK } from './homeland.js';
import { WATER, FOREST } from './world.js';
import { houseItems } from './blocks.js';
import { makeEncounters } from './revamp/encounters.js';

export const RN = 384;              // revamp tiles a side
const HN = 96, OFF = (RN - HN) / 2; // the home map's 96 in the middle
const TILE = 16, CH = 64, PX = 4;   // chunk tiles, canvas px a tile
const SIGHT = 6, HILL_SIGHT = 3, PACE = 2; // tiles; tiles a second on open ground
const VILLAGE_SIGHT = 18;
// satellites (revamp/satellites.js) are settled out in the region: SAT_OUT tiles past the home map's edge, SAT_GAP from
// each other, a day's road a ROAD_TILES; a clan that leaves goes FREE_OUT tiles out at least
export const SAT_OUT = 20, SAT_GAP = 30, ROAD_TILES = 24, FREE_OUT = 40;
const G = { LAND: 0, SEA: 1, LAKE: 2, RIVER: 3 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// tile kinds on the grid: water kind, ground (0 plain, 1 woods, 2 moor, 3 wet, 4 crag, 5 sand), high 0..1
function buildLand(g, s, world) {
  const rng = makeRng(g.seed * 977 + s.x * 13 + s.y);
  const n1 = valueNoise(rng, 3.5), n2 = valueNoise(rng, 9), n3 = valueNoise(rng, 9), nR = valueNoise(rng, 6), nRy = valueNoise(rng, 6), nC = valueNoise(rng, 4);
  const ri = (x, y) => clamp(y, 0, RH - 1) * RW + clamp(x, 0, RW - 1);
  // the isle the site stands on: land reached from the site over the region's land
  const isle = new Uint8Array(RW * RH), q = [ri(s.x, s.y)]; isle[q[0]] = 1;
  while (q.length) { const j = q.pop(), x = j % RW, y = (j / RW) | 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + a, yy = y + b; if (xx < 0 || yy < 0 || xx >= RW || yy >= RH) continue; const k = yy * RW + xx; if (!isle[k] && g.land[k] >= 0.5) { isle[k] = 1; q.push(k); } } }
  const rX = u => s.x + 0.5 + (u - OFF + 0.5 - HN / 2) / SCALE, rY = v => s.y + 0.5 + (v - OFF + 0.5 - HN / 2) / SCALE;
  const bil = (fn, rx, ry) => {
    const fx = rx - 0.5, fy = ry - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
    const a = fn(ri(x0, y0)), b = fn(ri(x0 + 1, y0)), c = fn(ri(x0, y0 + 1)), d = fn(ri(x0 + 1, y0 + 1));
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
  const W2 = RN * RN, wk = new Uint8Array(W2), gr = new Uint8Array(W2), high = new Float32Array(W2), hill = new Uint8Array(W2);
  for (let v = 0; v < RN; v++) for (let u = 0; u < RN; u++) {
    const i = v * RN + u, rx = rX(u), ry = rY(v), f = (n1(u, v) - 0.5) * 0.36 + (n2(u, v) - 0.5) * 0.22;
    high[i] = bil(j => Math.max(0, g.h[j]), rx, ry);
    if (bil(j => isle[j] ? g.land[j] : 0, rx, ry) + f < 0.5) { wk[i] = G.SEA; continue; }
    if (bil(j => g.lake[j], rx, ry) + f >= 0.5) { wk[i] = G.LAKE; continue; }
    const t = g.terrain[ri(Math.floor(rx), Math.floor(ry))];
    if (t === T.HIGH) hill[i] = 1;
    if (t === T.HIGH && nC(u, v) + (high[i] - 0.5) * 0.8 > 0.6) gr[i] = 4;
    else if (t === T.BOG) gr[i] = 3;
    else if (t === T.SAND) gr[i] = 5;
    else if (bil(j => g.forest[j] === 2 ? 1 : g.forest[j] ? 0.62 : 0, rx, ry) + (n3(u, v) - 0.5) * 0.5 > 0.5) gr[i] = 1;
    else if (t === T.MOOR || t === T.HIGH) gr[i] = 2;
  }
  // rivers, as homeland.js draws them: a bending line down each river tile to its parent, wider with flow
  const width = j => 0.9 + 1.7 * Math.min(1, Math.sqrt(Math.max(0, g.flow[j] / RIVER_FLOW - 1 + 0.2)) / 3.5);
  const bend = (x, y) => [x + (nR(x * 1.3, y * 1.3) - 0.5) * 2.6, y + (nRy(x * 1.3, y * 1.3) - 0.5) * 2.6];
  const hU = rx => (rx - s.x - 0.5) * SCALE + HN / 2 + OFF, hV = ry => (ry - s.y - 0.5) * SCALE + HN / 2 + OFF;
  const M = Math.ceil(RN / SCALE / 2) + 3;
  for (let y = s.y - M; y <= s.y + M; y++) for (let x = s.x - M; x <= s.x + M; x++) {
    if (x < 0 || y < 0 || x >= RW || y >= RH) continue;
    const j = y * RW + x, p = g.parent[j];
    if (!g.river[j] || p < 0 || !isle[j]) continue;
    const ax = hU(x + 0.5), ay = hV(y + 0.5), bx = hU(p % RW + 0.5), by = hV(((p / RW) | 0) + 0.5);
    const wa = width(j), wb = g.river[p] ? width(p) : wa, steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 3);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, [px, py] = bend(ax + (bx - ax) * t, ay + (by - ay) * t), r = (wa + (wb - wa) * t) / 2;
      for (let yy = Math.floor(py - r - 1); yy <= Math.ceil(py + r + 1); yy++) for (let xx = Math.floor(px - r - 1); xx <= Math.ceil(px + r + 1); xx++) {
        if (xx < 0 || yy < 0 || xx >= RN || yy >= RN || Math.hypot(xx + 0.5 - px, yy + 0.5 - py) > r + 0.2) continue;
        const i = yy * RN + xx; if (!wk[i]) { wk[i] = G.RIVER; gr[i] = 0; }
      }
    }
  }
  // the home map itself, so the walk and the ground agree with the village's own land
  for (let ty = 0; ty < HN; ty++) for (let tx = 0; tx < HN; tx++) {
    const h = ty * HN + tx, i = (ty + OFF) * RN + tx + OFF, t = world.tiles[h];
    if (t === WATER) { wk[i] = world.wkind ? (world.wkind[h] === WK.RIVER ? G.RIVER : world.wkind[h] === WK.LAKE ? G.LAKE : G.SEA) : G.SEA; gr[i] = 0; }
    else { wk[i] = 0; gr[i] = world.rock && world.rock[h] ? 4 : t === FOREST ? 1 : world.soil && world.soil[h] === 3 ? 3 : world.moor && world.moor[h] ? 2 : 0; }
  }
  return { wk, gr, high, hill };
}

const COL = { sea: [49, 87, 128], lake: [58, 104, 138], river: [64, 116, 146],
  ground: [[112, 128, 66], [52, 78, 40], [128, 120, 84], [86, 104, 72], [128, 124, 116], [196, 178, 128]] };
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function makeRevamp(THREE, scene, { g, site, world, wy, saved, banner = () => {}, getSim = () => null, homeBoxes = () => [] }) {
  const s = g.sites[site];
  const t0 = performance.now();
  const L = buildLand(g, s, world);
  const buildMs = performance.now() - t0;
  const x0 = -OFF * TILE, idx = (u, v) => v * RN + u;
  const root = new THREE.Group(); scene.add(root);
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
  const plane = (w, h, cx, cy, map, order, transparent) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent, depthTest: false, depthWrite: false }));
    m.position.set(cx, wy(cy), 0); m.renderOrder = order; m.frustumCulled = false; root.add(m); return m;
  };

  // --- ground chunks, drawn one a frame
  const chunks = [];
  for (let cy = 0; cy < RN / CH; cy++) for (let cx = 0; cx < RN / CH; cx++) chunks.push({ cx, cy, d: Math.hypot(cx + 0.5 - RN / CH / 2, cy + 0.5 - RN / CH / 2) });
  chunks.sort((a, b) => a.d - b.d);
  let drawn = 0;
  function drawChunk(ch) {
    const c = document.createElement('canvas'); c.width = c.height = CH * PX;
    const x2 = c.getContext('2d'), img = x2.createImageData(CH * PX, CH * PX), d = img.data;
    for (let py = 0; py < CH * PX; py++) for (let px = 0; px < CH * PX; px++) {
      const u = ch.cx * CH + ((px / PX) | 0), v = ch.cy * CH + ((py / PX) | 0), i = idx(u, v), w = L.wk[i];
      let col = w === G.SEA ? COL.sea : w === G.LAKE ? COL.lake : w === G.RIVER ? COL.river : COL.ground[L.gr[i]];
      // light from the west: the slope of the high ground, and a little grain
      const hx = L.high[idx(Math.min(RN - 1, u + 1), v)] - L.high[idx(Math.max(0, u - 1), v)];
      let k = 1 + (w ? 0 : -hx * 3) + (hash(u * PX + (px % PX), v * PX + (py % PX)) - 0.5) * (w ? 0.04 : 0.1) + (w ? 0 : (L.high[i] - 0.3) * 0.25);
      if (L.gr[i] === 1 && !w && hash(px, py) < 0.18) k *= 0.8;
      const o = (py * CH * PX + px) * 4;
      d[o] = clamp(col[0] * k, 0, 255); d[o + 1] = clamp(col[1] * k, 0, 255); d[o + 2] = clamp(col[2] * k, 0, 255); d[o + 3] = 255;
    }
    x2.putImageData(img, 0, 0);
    plane(CH * TILE, CH * TILE, x0 + (ch.cx + 0.5) * CH * TILE, x0 + (ch.cy + 0.5) * CH * TILE, tex(c), -8.5, false);
  }

  // --- fog: explored bitset, seen now
  const explored = new Uint8Array(RN * RN);
  if (saved && saved.ex) { try { const b = atob(saved.ex); for (let i = 0; i < RN * RN; i++) explored[i] = (b.charCodeAt(i >> 3) >> (i & 7)) & 1; } catch (e) { /* a bad save: start fogged */ } }
  const seen = new Uint8Array(RN * RN);
  const fogC = document.createElement('canvas'); fogC.width = fogC.height = RN;
  const fx2 = fogC.getContext('2d'), fogImg = fx2.createImageData(RN, RN);
  const fogT = new THREE.CanvasTexture(fogC); fogT.colorSpace = THREE.SRGBColorSpace; fogT.minFilter = THREE.LinearFilter; fogT.magFilter = THREE.LinearFilter; fogT.generateMipmaps = false;
  plane(RN * TILE, RN * TILE, x0 + RN * TILE / 2, x0 + RN * TILE / 2, fogT, 20, true);
  const vil = { u: Math.floor(world.village.x / TILE) + OFF, v: Math.floor(world.village.y / TILE) + OFF };
  function look(u0, v0, r) {
    for (let v = v0 - r; v <= v0 + r; v++) for (let u = u0 - r; u <= u0 + r; u++) {
      if (u < 0 || v < 0 || u >= RN || v >= RN || (u - u0) ** 2 + (v - v0) ** 2 > r * r) continue;
      seen[idx(u, v)] = 1; explored[idx(u, v)] = 1;
    }
  }
  function paintFog() {
    const d = fogImg.data;
    for (let i = 0; i < RN * RN; i++) {
      const o = i * 4;
      if (seen[i]) { d[o + 3] = 0; continue; }
      if (explored[i]) { d[o] = 20; d[o + 1] = 18; d[o + 2] = 14; d[o + 3] = 110; }
      else { d[o] = 58; d[o + 1] = 48; d[o + 2] = 34; d[o + 3] = 250; }
    }
    fx2.putImageData(fogImg, 0, 0); fogT.needsUpdate = true;
  }
  function sightFrom(u, v) {
    seen.fill(0);
    look(vil.u, vil.v, VILLAGE_SIGHT);
    look(u, v, SIGHT + (L.hill[idx(u, v)] ? HILL_SIGHT : 0) + (man.sightBonus || 0));
    paintFog();
  }

  // --- the headman
  const man = { x: world.village.x, y: world.village.y + 10, path: [], tu: -1, tv: -1 };
  if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) { man.x = saved.x; man.y = saved.y; }
  const HS = 0.75, HW = HCW / 4 * HS, HH = HCH / 4 * HS;   // a cell in world px (4 fine px each), a little under: the folk's height, a head more
  // his look (src/revamp/headman.js): picked on the start screen, kept with the game
  let lookKey = saved && saved.look; if (!LOOKS[lookKey]) { try { lookKey = localStorage.getItem('isles2.look'); } catch (e) { /* storage off */ } }
  if (!LOOKS[lookKey]) lookKey = 'a';
  const manT = new THREE.CanvasTexture(drawHeadman(lookKey)); manT.magFilter = THREE.NearestFilter; manT.minFilter = THREE.NearestFilter; manT.colorSpace = THREE.SRGBColorSpace;
  manT.repeat.set(1 / 4, 1 / 4);
  // an upright card at its foot's depth, so a wall or tree in front hides him whole; where hidden, a faint shape shows through
  const footDepth = m => { m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 foot_ = projectionMatrix * modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); gl_Position.z = foot_.z / foot_.w * gl_Position.w; }`); };
    m.customProgramCacheKey = () => 'headman-foot'; return m; };
  const manGeo = new THREE.PlaneGeometry(HW, HH).translate(0, HH / 2 - (HCH - HFOOT) / 4 * HS, 0);
  const manM = new THREE.Mesh(manGeo, footDepth(new THREE.MeshBasicMaterial({ map: manT, transparent: true, alphaTest: 0.5, depthTest: true, depthWrite: true, side: THREE.DoubleSide })));
  manM.renderOrder = 4.49; manM.frustumCulled = false; root.add(manM);
  const ghostM = new THREE.Mesh(manGeo, footDepth(new THREE.MeshBasicMaterial({ map: manT, color: 0x302018, transparent: true, opacity: 0.45, alphaTest: 0.5,
    depthTest: true, depthWrite: false, depthFunc: THREE.GreaterDepth, side: THREE.DoubleSide })));
  ghostM.renderOrder = 4.495; ghostM.frustumCulled = false; root.add(ghostM);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(4, 12), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthTest: true, depthWrite: false }));
  shadow.scale.set(1.2, 0.6, 1); shadow.renderOrder = 21; root.add(shadow);

  const tileOf = (x, y) => [Math.floor(x / TILE) + OFF, Math.floor(y / TILE) + OFF];
  // the cost of a step onto a tile (Infinity: never): sea, lakes and crags shut; rivers forded slowly
  const cost = i => { const w = L.wk[i]; if (w === G.SEA || w === G.LAKE) return Infinity; if (w === G.RIVER) return 4; const r = L.gr[i];
    return r === 4 ? Infinity : r === 1 ? 1.6 : r === 3 ? 2.2 : r === 2 ? 1.3 : 1; };

  // A* on the tile grid, eight ways (no cutting corners past shut tiles)
  function findPath(su, sv, gu, gv) {
    const n = RN * RN, gs = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), shut = new Uint8Array(n);
    const heap = [], push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const H = (u, v) => { const a = Math.abs(u - gu), b = Math.abs(v - gv); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    const s0 = idx(su, sv), goal = idx(gu, gv); gs[s0] = 0; push(H(su, sv), s0);
    while (heap.length) {
      const [, i] = pop(); if (shut[i]) continue; shut[i] = 1;
      if (i === goal) break;
      const u = i % RN, v = (i / RN) | 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue; const uu = u + a, vv = v + b; if (uu < 0 || vv < 0 || uu >= RN || vv >= RN) continue;
        const j = idx(uu, vv), c = cost(j); if (c === Infinity || shut[j]) continue;
        if (a && b && (cost(idx(u + a, v)) === Infinity || cost(idx(u, v + b)) === Infinity)) continue;
        const ng = gs[i] + c * (a && b ? 1.414 : 1);
        if (ng < gs[j]) { gs[j] = ng; from[j] = i; push(ng + H(uu, vv), j); }
      }
    }
    if (from[goal] < 0 && goal !== s0) return null;
    const out = []; for (let i = goal; i !== s0 && i >= 0; i = from[i]) out.push(i); return out.reverse();
  }
  function walkTo(x, y) {
    const [gu, gv] = tileOf(x, y), [su, sv] = tileOf(man.x, man.y);
    if (gu < 0 || gv < 0 || gu >= RN || gv >= RN || cost(idx(gu, gv)) === Infinity) return false;
    const p = findPath(clamp(su, 0, RN - 1), clamp(sv, 0, RN - 1), gu, gv); if (!p) return false;
    man.path = p.map(i => ({ x: (i % RN - OFF + 0.5) * TILE, y: (((i / RN) | 0) - OFF + 0.5) * TILE }));
    if (p.length) { const last = man.path[man.path.length - 1]; last.x = x; last.y = y; }
    return true;
  }

  const enc = makeEncounters(THREE, root, { L, RN, OFF, TILE, idx, seed: g.seed * 31 + site, vil, man, wy, banner, getSim, saved: (saved && saved.enc) || {}, walkTo, vilSight: VILLAGE_SIGHT });
  const treasury = enc.state;   // rv.treasury.meat, .grain: a view on the headman family's store once main.js links the tribe (linkTribe)
  let face = 1, row = 0, walkT = 0;

  // the cottages as drawn (main.js homeBoxes: turned boxes L x D): he is set back out of any he walks into,
  // a step clear of the walls so no corner cuts through him
  function keepOffHomes() {
    const M = enc.state.horse ? 10 : 6;   // about half his width: no wall can stand between his feet and his shoulder
    for (const h of homeBoxes()) {
      const c = Math.cos(h.rot), sn = Math.sin(h.rot), dx = man.x - h.x, dy = man.y - h.y;
      const lx = dx * c + dy * sn, ly = -dx * sn + dy * c, ax = h.L / 2 + M, ay = h.D / 2 + M;
      if (Math.abs(lx) >= ax || Math.abs(ly) >= ay) continue;
      let nx = lx, ny = ly;
      if (ax - Math.abs(lx) < ay - Math.abs(ly)) nx = lx < 0 ? -ax : ax; else ny = ly < 0 ? -ay : ay;
      man.x = h.x + nx * c - ny * sn; man.y = h.y + nx * sn + ny * c;
    }
  }
  function update(dt, camera, show) {
    root.visible = show;
    if (drawn < chunks.length) drawChunk(chunks[drawn++]);
    if (show && man.path.length) {
      let left = dt;
      while (left > 0 && man.path.length) {
        const p = man.path[0], [u, v] = tileOf(man.x, man.y), c = cost(idx(clamp(u, 0, RN - 1), clamp(v, 0, RN - 1)));
        const sp = PACE * (man.speed || 1) * TILE / (Number.isFinite(c) ? c : 1), dx = p.x - man.x, dy = p.y - man.y, dd = Math.hypot(dx, dy);
        if (Math.abs(dx - dy) > 0.5) face = dx - dy > 0 ? 1 : -1;
        if (Math.abs(dx + dy) > 0.5) row = dx + dy > 0 ? 0 : 1;   // toward the view, or away
        if (dd <= sp * left) { man.x = p.x; man.y = p.y; man.path.shift(); left -= dd / sp; } else { man.x += dx / dd * sp * left; man.y += dy / dd * sp * left; left = 0; }
      }
    }
    if (show) keepOffHomes();
    if (show) enc.update(Math.min(dt, 0.25), camera, seen, performance.now() / 1000);
    const [u, v] = tileOf(man.x, man.y);
    if (u !== man.tu || v !== man.tv) { man.tu = u; man.tv = v; sightFrom(u, v); }
    const moving = man.path.length > 0; if (moving) walkT += dt * (man.speed || 1); else walkT = 0;
    const mounted = enc.dress(manM, face), fr = moving ? Math.floor(walkT * (mounted ? 6 : 7)) % 4 : 0;
    manT.offset.set(fr / 4, 1 - ((mounted ? 2 : 0) + row + 1) / 4);
    // stood upright on his feet like the folk (folk.js place): across the view, up the z axis, feet on the ground point
    const R = Math.SQRT1_2, UP = 1 / Math.cos(Math.PI / 6);
    for (const m of [manM, ghostM]) { m.matrixAutoUpdate = false; m.matrix.set(face * R, 0, R, man.x, face * R, 0, -R, wy(man.y), 0, UP, 0, 0, 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true; }
    ghostM.visible = root.visible;
    shadow.position.set(man.x + 0.5, wy(man.y), 0.2); shadow.scale.set(mounted ? 2.4 : 0.9, mounted ? 0.9 : 0.5, 1);
  }

  function save() {
    let b = ''; for (let i = 0; i < RN * RN; i += 8) { let c = 0; for (let k = 0; k < 8; k++) c |= explored[i + k] << k; b += String.fromCharCode(c); }
    return { look: lookKey, ex: btoa(b), x: Math.round(man.x), y: Math.round(man.y), enc: enc.save() };
  }
  const bounds = { x0, y0: x0, x1: x0 + RN * TILE, y1: x0 + RN * TILE };
  // fog: true where the land is not yet explored
  const fogAt = (x, y) => { const [u, v] = tileOf(x, y); return u >= 0 && v >= 0 && u < RN && v < RN && !explored[idx(u, v)]; };
  // a walk into the fog: if the tile itself is shut (sea, crag), the nearest open tile round it
  function walkNear(x, y) {
    if (walkTo(x, y)) return true;
    const [gu, gv] = tileOf(x, y);
    for (let r = 1; r <= 6; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const u = gu + a, v = gv + b;
      if (u < 0 || v < 0 || u >= RN || v >= RN || cost(idx(u, v)) === Infinity) continue;
      if (walkTo((u - OFF + 0.5) * TILE, (v - OFF + 0.5) * TILE)) return true;
    }
    return false;
  }
  const rightClick = (x, y) => enc.pick(x, y) || (enc.clear(), fogAt(x, y) ? walkNear(x, y) : walkTo(x, y));
  // the headman's line (roadmap phase 2 hangs the families on this): gen 1 the first, +1 each heir
  const headman = { get name() { return enc.state.name; }, set name(n) { enc.state.name = n; },
    get heirs() { return enc.state.heirs; }, get gen() { return enc.state.heirs + 1; } };
  const onHeadmanFalls = cb => enc.onFalls(cb);
  // the families sim (hook.js revampFamilies) holds the headman's store and his line: meat and grain go to his family's
  // store, his name is the family head's, and when he falls the family's heir takes over
  function linkTribe(tr) {
    if (!tr) return;
    enc.setPurse(tr.purse);
    if (tr.headName) headman.name = tr.headName;
    return onHeadmanFalls(() => tr.falls());
  }
  const deliver = st => enc.deliver(st && st.store);

  // --- satellites in the region: where one may be settled, its land, its road, and its huts on the ground
  const HC = OFF + HN / 2;
  const outOfHome = (u, v) => Math.max(OFF - 1 - u, u - (OFF + HN), OFF - 1 - v, v - (OFF + HN));   // tiles past the home map's edge
  const days = (u, v) => Math.max(1, Math.ceil(Math.hypot(u + 0.5 - HC, v + 0.5 - HC) / ROAD_TILES));
  const landOk = (u, v) => u >= 0 && v >= 0 && u < RN && v < RN && !L.wk[idx(u, v)] && L.gr[idx(u, v)] !== 4;
  // others: [{u, v}] of the villages already out there. Returns { ok, why }
  function placeCheck(u, v, others = []) {
    if (u < 0 || v < 0 || u >= RN || v >= RN) return { ok: false, why: 'That is beyond our land.' };
    if (!explored[idx(u, v)]) return { ok: false, why: 'No one of ours has walked that land.' };
    if (L.wk[idx(u, v)]) return { ok: false, why: 'No village can stand on water.' };
    if (L.gr[idx(u, v)] === 4) return { ok: false, why: 'Bare rock: no village can stand here.' };
    if (outOfHome(u, v) < SAT_OUT) return { ok: false, why: 'Too near home: walk further out to settle.' };
    if (others.some(o => o.u != null && Math.hypot(o.u - u, o.v - v) < SAT_GAP)) return { ok: false, why: 'Too near another village of ours.' };
    return { ok: true };
  }
  const landAt = (u, v, kind) => landLimitsGrid({ wk: L.wk, gr: L.gr, N: RN }, u, v, kind);
  const nameAt = (u, v, taken = []) => namer(makeRng(g.seed * 131 + u * 389 + v * 7), [...g.sites.map(x => x.name), ...taken])();
  const placeAt = (u, v, taken) => ({ key: `land${u},${v}`, u, v, name: nameAt(u, v, taken), days: days(u, v), by: 'land' });
  const manTile = () => tileOf(man.x, man.y);
  // where the headman stands now: { ok, why, place }
  function placeHere(sats = []) {
    const [u, v] = manTile(), c = placeCheck(u, v, sats.filter(s => !s.gone));
    return c.ok ? { ok: true, place: placeAt(u, v, sats.map(s => s.name)) } : c;
  }
  // a free spot for a clan that leaves: the nearest land FREE_OUT past home, explored or not, clear of the others
  function freeSpot(sats = []) {
    let best = -1, bd = Infinity;
    const others = sats.filter(s => !s.gone && s.u != null);
    for (let i = 0; i < RN * RN; i++) {
      const u = i % RN, v = (i / RN) | 0; if (outOfHome(u, v) < FREE_OUT || !landOk(u, v)) continue;
      const d = (u - HC) ** 2 + (v - HC) ** 2; if (d >= bd) continue;
      if (others.some(o => Math.hypot(o.u - u, o.v - v) < SAT_GAP)) continue;
      best = i; bd = d;
    }
    return best < 0 ? null : placeAt(best % RN, (best / RN) | 0, sats.map(s => s.name));
  }
  // drawn like home (Dustin 2026-12-04): a trodden round green with its well, the families' houses standing round it
  // (blocks.js houseItems at each family's tier, fronts to the green; main.js puts them in the one blocks mesh), the
  // farmers' fields beside it, chimney smoke, and the name on the green; only where explored
  const satMeshes = new Map();
  const GREEN_R = 22, SAT_PX = 15 * TILE;   // the green's radius and the ground patch's side, in data px
  const FIELD_PAL = [['#6f5a39', '#675335', '#76603e', '#4e3e28'], ['#7c8949', '#748247', '#838e4f', '#5d6a39'], ['#d2bb5c', '#cab255', '#d8c266', '#97793a'], ['#a39474', '#9b8c6c', '#a99a7b', '#887a5a']];
  const HEDGE = ['#5c6a3a', '#54623a', '#66733f', '#75823f', '#46542f'];
  function satFields(n, seed) {   // [{x, y, w, h}] in data px from the green's centre, outside the ring of houses
    const r = makeRng(seed), out = [], spots = [[1, 0], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, 0]];
    for (let k = 0; k < n; k++) {
      const [a, b] = spots[k % spots.length], w = 2 * TILE + r.int(0, 1) * TILE, h = 2 * TILE + r.int(0, 1) * 8;
      const cx = a * (GREEN_R + 44 + w / 2), cy = b * (GREEN_R + 40 + h / 2);
      out.push({ x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h });
    }
    return out;
  }
  function satGround(fields, season, seed) {
    const R = 4, S = SAT_PX * R, c = document.createElement('canvas'); c.width = c.height = S;
    const x2 = c.getContext('2d'), img = x2.createImageData(S, S), d = img.data, m = S / 2;
    const put = (i, hx, a) => { const v = parseInt(hx.slice(1), 16); d[i] = v >> 16; d[i + 1] = (v >> 8) & 255; d[i + 2] = v & 255; d[i + 3] = a; };
    const pal = FIELD_PAL[season & 3];
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const i = (py * S + px) * 4, X = (px + 0.5) / R - SAT_PX / 2, Y = (py + 0.5) / R - SAT_PX / 2, rr = Math.hypot(X, Y);
      const wob = 1.2 * Math.sin(Math.atan2(Y, X) * 5 + seed);
      if (rr < 1.7) { put(i, rr < 1.2 ? '#22394f' : '#2f4a66', 255); continue; }   // the well
      if (rr < 3.3) { const l = -(X + Y) / rr; put(i, l > 0.5 ? '#aea796' : l < -0.5 ? '#6c6557' : '#8b8577', 255); continue; }
      if (rr < GREEN_R - 3 + wob) { put(i, hash(px, py * 9) < 0.06 ? '#b8a678' : hash(px >> 2, (py >> 2) + 77) < 0.15 ? '#c8b98e' : '#d3c49a', 235); continue; }
      if (rr < GREEN_R + 2 + wob) { put(i, hash(px, py) < 0.5 ? '#b8a678' : '#c9b98a', hash(px + 3, py) < 0.5 ? 170 : 120); continue; }
      for (const f of fields) {
        const fx = X - f.x, fy = Y - f.y; if (fx < 0 || fy < 0 || fx >= f.w || fy >= f.h) continue;
        const e = Math.min(fx, fy, f.w - fx, f.h - fy) - 0.6 * Math.sin((fx + fy) * 0.4 + seed);
        if (e < 0.4) break;
        if (e < 1.6) { const k = hash(px >> 1, py >> 1); put(i, HEDGE[k < 0.2 ? 3 : k > 0.85 ? 4 : (k * 3) | 0], 255); break; }   // hedgerow
        const rowY = fy % 2, tone = pal[(hash(f.x, f.y) * 3) | 0];
        put(i, rowY < 0.5 ? pal[3] : rowY > 1.5 ? pal[(hash(px, py) * 3) | 0] : tone, 255);   // crop rows along x, a dark furrow every 2 px
        if (rowY >= 0.5 && rowY < 0.75) { d[i] *= 1.1; d[i + 1] *= 1.1; d[i + 2] *= 1.08; }
        break;
      }
    }
    x2.putImageData(img, 0, 0); return c;
  }
  function labelCard(text) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 48;
    const x2 = c.getContext('2d'); x2.font = 'bold 24px Georgia'; x2.textAlign = 'center'; x2.textBaseline = 'middle';
    x2.lineWidth = 6; x2.strokeStyle = 'rgba(30,20,10,0.9)'; x2.strokeText(text, 128, 24); x2.fillStyle = '#f0e2c0'; x2.fillText(text, 128, 24);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c), transparent: true, depthTest: false, depthWrite: false }));
    sp.center.set(0.5, -0.25); sp.renderOrder = 19; return sp;   // its foot a little above the green's centre
  }
  // sats: satellites.js's list ({ id, u, v, name, broke, tribe }), folk: a satellite's folk; o.tiers(s): each family's
  // house tier, o.farmers(s): its farming families, o.season. Returns { changed, blocks, smoke } for main.js.
  let satOut = { blocks: [], smoke: [] };
  function syncSats(sats, folk = () => 10, o = {}) {
    const live = new Set(); let changed = false;
    for (const s of sats) {
      if (s.u == null || s.gone) continue;
      const tiers = (o.tiers ? o.tiers(s) : [1, 1]).map(t => Math.max(1, t || 1)), nf = Math.max(1, Math.min(6, Math.ceil((o.farmers ? o.farmers(s) : 1) / 2)));
      const shown = !!explored[idx(s.u, s.v)], key = `${tiers.join('')}|${nf}|${o.season & 3}|${shown}|${s.broke ? 'b' : ''}${s.name}`;
      live.add(s.id);
      let m = satMeshes.get(s.id);
      if (m && m.key === key) continue;
      changed = true;
      if (m) { root.remove(m.ground); root.remove(m.label); }
      const x = (s.u - OFF + 0.5) * TILE, y = (s.v - OFF + 0.5) * TILE, seed = g.seed * 17 + s.id;
      const ground = plane(SAT_PX, SAT_PX, x, y, tex(satGround(satFields(nf, seed), o.season | 0, s.id)), -8.4, true);
      const label = labelCard(s.name + (s.broke ? ' (free)' : '')); label.position.set(x, wy(y), 6); root.add(label);
      // the houses, ringed round the green, each turned square with its long front to the green and its door on it
      const blocks = [], smoke = [], n = tiers.length, rad = GREEN_R + 12 + Math.max(0, n - 6) * 2;
      tiers.forEach((t, k) => {
        const a = -Math.PI * 0.75 + k * 2 * Math.PI / Math.max(n, 3) + (n > 6 ? (k % 2) * 0.1 : 0);
        const hx = Math.round(x + Math.cos(a) * rad), hy = Math.round(y + Math.sin(a) * rad);
        const rot = Math.round((a + Math.PI / 2) / (Math.PI / 2)) * (Math.PI / 2);
        for (const it of houseItems(t, hx, hy, rot, (s.id + k) % 3)) blocks.push({ ...it, door: [x, y] });
        smoke.push({ x: hx, y: hy, rot, variant: t <= 1 ? 0 : t === 2 ? 1 : 2 });
      });
      m = { key, ground, label, blocks, smoke }; satMeshes.set(s.id, m);
      ground.visible = label.visible = shown;
    }
    for (const [id, m] of satMeshes) if (!live.has(id)) { root.remove(m.ground); root.remove(m.label); satMeshes.delete(id); changed = true; }
    if (o.camera) {   // the name the same size on screen at every zoom: 128 x 24 css px
      const c = o.camera, px = (c.top - c.bottom) / c.zoom / Math.max(1, o.viewH || innerHeight);
      for (const m of satMeshes.values()) m.label.scale.set(240 * px, 45 * px, 1);   // (the iso view's px come out at about 0.43 of these)
    }
    if (changed) { const ms = [...satMeshes.values()].filter(m => m.ground.visible); satOut = { blocks: ms.flatMap(m => m.blocks), smoke: ms.flatMap(m => m.smoke) }; }
    return { changed, ...satOut };
  }
  return { placeCheck, placeHere, landAt, freeSpot, manTile, syncSats, satDays: days, fogAt, headman, onHeadmanFalls, linkTribe, deliver, update, walkTo, rightClick, treasury, enc, save, bounds, man, buildMs, ready: () => drawn >= chunks.length, explored, seen };
}
