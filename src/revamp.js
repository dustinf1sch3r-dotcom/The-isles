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
import { WATER, FOREST, GRASS } from './world.js';
import { makeEncounters } from './revamp/encounters.js';
import { landCost, findPath as findPathGrid, satRoute, roadLook, roadLevel } from './revamp/roads.js';
import { drawWays, drawTerrain, coastField, toTexture, RES, TREE_SUBS } from './art.js';

export const RN = 384;              // revamp tiles a side
const HN = 96, OFF = (RN - HN) / 2; // the home map's 96 in the middle
const TILE = 16, CH = 64, PX = 4;   // chunk tiles, canvas px a tile
const SIGHT = 6, HILL_SIGHT = 3, PACE = 2; // tiles; tiles a second on open ground
const VILLAGE_SIGHT = 18;
// satellites (revamp/satellites.js) are settled out in the region: SAT_OUT tiles past the home map's edge, SAT_GAP from
// each other, a day's road a ROAD_TILES; a clan that leaves goes FREE_OUT tiles out at least
export const SAT_OUT = 20, SAT_GAP = 30, ROAD_TILES = 24, FREE_OUT = 40, JOIN_R = 10;   // JOIN_R: standing this near a village of ours, families sent join it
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
  // the ground's art (art.js paintTerrain, through `piece`): soil as satLand gives it, the sward's shade as world.js
  // makes it (value noise over the tiles), and water's depth in tiles from the land
  const soil = new Uint8Array(W2), shade = new Uint8Array(W2), depth = new Float32Array(W2).fill(99);
  { const sr = makeRng(g.seed * 131 + s.x * 7 + s.y), gn = valueNoise(sr, 3.2), gn2 = valueNoise(sr, 9);
    for (let i = 0; i < W2; i++) { const u = i % RN, v = (i / RN) | 0; soil[i] = SOIL_OF[gr[i]];
      shade[i] = Math.max(0, Math.min(3, Math.floor((gn(u, v) * 0.7 + gn2(u, v) * 0.3 + (hash(u, v + 7777) - 0.5) * 0.16) * 4))); } }
  // the home map itself, so the walk and the ground agree with the village's own land
  for (let ty = 0; ty < HN; ty++) for (let tx = 0; tx < HN; tx++) {
    const h = ty * HN + tx, i = (ty + OFF) * RN + tx + OFF, t = world.tiles[h];
    if (t === WATER) { wk[i] = world.wkind ? (world.wkind[h] === WK.RIVER ? G.RIVER : world.wkind[h] === WK.LAKE ? G.LAKE : G.SEA) : G.SEA; gr[i] = 0; }
    else { wk[i] = 0; gr[i] = world.rock && world.rock[h] ? 4 : t === FOREST ? 1 : world.soil && world.soil[h] === 3 ? 3 : world.moor && world.moor[h] ? 2 : 0; }
    soil[i] = world.soil ? world.soil[h] : 0; shade[i] = world.shade[h];
  }
  { const q = []; for (let i = 0; i < W2; i++) if (!wk[i]) { depth[i] = 0; q.push(i); }
    for (let h = 0; h < q.length; h++) { const i = q[h], x = i % RN, y = (i / RN) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= RN || Y >= RN) continue;
        const j = Y * RN + X; if (depth[j] > depth[i] + 1) { depth[j] = depth[i] + 1; q.push(j); } } } }
  return { wk, gr, high, hill, soil, shade, depth, home: world };
}

const SOIL_OF = [0, 0, 2, 3, 2, 2];   // ground kind -> soil (fair; moor, crag and sand thin; wet)
// A piece of the region as a world for art.js (drawTerrain, coastField): n tiles a side from tile (u0, v0), tiles
// past the region sea; the home map's own soil, moor and rock where it lies, the noise on the home map's seed and
// world px, so the ground runs on from the home map with no seam.
function piece(L, u0, v0, n, seed) {
  const N2 = n * n, tiles = new Uint8Array(N2), wkind = new Uint8Array(N2), soil = new Uint8Array(N2), rock = new Uint8Array(N2), moor = new Uint8Array(N2), shade = new Uint8Array(N2), depth = new Float32Array(N2);
  const hw = L.home;
  for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) {
    const h = ty * n + tx, u = u0 + tx, v = v0 + ty;
    if (u < 0 || v < 0 || u >= RN || v >= RN) { tiles[h] = WATER; wkind[h] = G.SEA; depth[h] = 9; continue; }
    const i = v * RN + u, w = L.wk[i], gk = L.gr[i]; shade[h] = L.shade[i]; depth[h] = L.depth[i];
    if (w) { tiles[h] = WATER; wkind[h] = w; continue; }
    const hu = u - OFF, hv = v - OFF, inHome = hu >= 0 && hv >= 0 && hu < HN && hv < HN, k = hv * HN + hu;
    tiles[h] = gk === 1 ? FOREST : GRASS; soil[h] = L.soil[i];
    rock[h] = inHome ? (hw.rock ? hw.rock[k] : 0) : gk === 4 ? 1 : 0; moor[h] = inHome ? (hw.moor ? hw.moor[k] : 0) : gk === 2 ? 1 : 0;
  }
  return { n, tiles, wkind, soil, rock, moor, shade, depth, org: [(u0 - OFF) * TILE, (v0 - OFF) * TILE], nseed: hw.seed, seed: (seed * 92821 + u0 * 131 + v0 * 7) | 0 };
}

const COL = { sea: [49, 87, 128], lake: [58, 104, 138], river: [64, 116, 146],
  ground: [[112, 128, 66], [52, 78, 40], [128, 120, 84], [86, 104, 72], [128, 124, 116], [196, 178, 128]] };
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function makeRevamp(THREE, scene, { g, site, world, wy, saved, banner = () => {}, getSim = () => null, homeBoxes = () => [], patch = m => m, addTrees = null }) {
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

  // --- the land as the home map draws it (Dustin 2026-12-05: everything the same level as the village): DT-tile
  // chunks painted by art.js drawTerrain (the home map's own ground art at RES) from the region's tiles (`piece`),
  // lazily, once a chunk has explored land, the nearest the view first, one a frame. Each painted chunk keeps a
  // LEVELS[0] (256 px) texture for good; the finer levels (512, 1024, the full 2048 at 64 art px a tile) are kept
  // only while the view needs them, at most KEEP of each, so memory stays bounded. Real trees (main.js addTrees,
  // the home map's own) stand on its explored woods. The coarse chunks above stay under it, for the fog's land.
  const DT = 32, DN = RN / DT, PAD = 2, LEVELS = [256, 512, 1024, 2048], KEEP = [Infinity, 40, 16, 6];
  const det = [];
  for (let cy = 0; cy < DN; cy++) for (let cx = 0; cx < DN; cx++) {
    const u0 = cx * DT, v0 = cy * DT, inHome = u0 >= OFF && v0 >= OFF && u0 + DT <= OFF + HN && v0 + DT <= OFF + HN;
    det.push({ cx, cy, u0, v0, inHome, tex: [], used: [0, 0, 0, 0], mesh: null, trees: null, treeKey: '', ex: 0, vis: false });
  }
  const detStats = { painted: 0, paintMs: 0, lastMs: 0 };
  let frameNo = 0, treesOn = true;
  const toTex = (c, lv) => { const t = lv === 0 ? new THREE.CanvasTexture(c) : toTexture(c);
    if (lv === 0) { t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; }
    t.onUpdate = () => { t.onUpdate = null; t.image.width = t.image.height = 0; };   // on the GPU now: the canvas is let go
    return t; };
  const halve = (src, S) => { const c = document.createElement('canvas'); c.width = c.height = S; const x2 = c.getContext('2d'); x2.imageSmoothingEnabled = true; x2.imageSmoothingQuality = 'high'; x2.drawImage(src, 0, 0, S, S); return c; };
  function paintDetail(ch, want) {
    const t0 = performance.now();
    const full = drawTerrain(piece(L, ch.u0 - PAD, ch.v0 - PAD, DT + 2 * PAD, g.seed), PAD, true);
    let src = null;
    for (let lv = 3; lv >= 0; lv--) {
      const c = lv === 3 ? full : halve(src, LEVELS[lv]), kept = lv <= want && !ch.tex[lv];
      if (src && !src.kept) src.width = src.height = 0;   // a level not kept is let go once the next is made from it
      if (kept) { ch.tex[lv] = toTex(c, lv); ch.used[lv] = frameNo; c.kept = true; }
      src = c;
    }
    if (!ch.mesh) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(DT * TILE, DT * TILE), patch(new THREE.MeshBasicMaterial({ map: ch.tex[0], transparent: true, depthTest: false, depthWrite: false }), 'ground'));   // transparent: drawn in order over the living map's parchment (-9), as the satellites' ground is
      m.position.set(x0 + (ch.u0 + DT / 2) * TILE, wy(x0 + (ch.v0 + DT / 2) * TILE), 0); m.renderOrder = -8.45; m.frustumCulled = false; root.add(m); ch.mesh = m;
    }
    if (ch.maskN !== ch.n) chunkMask(ch);
    detStats.painted++; detStats.lastMs = performance.now() - t0; detStats.paintMs += detStats.lastMs;
  }
  // a chunk's trees: the home map's density (world.js: 3 a wooded tile, one on 1 grass tile in 28), on its explored
  // tiles only, none on the home map (its own), in our villages' rounds (satview.js plants those), on rocks, in water
  // or on the roads out
  let satRounds = [], roadPts = [];
  function plantTrees(ch) {
    if (!addTrees) return;
    const n = DT + 2, pc = piece(L, ch.u0 - 1, ch.v0 - 1, n, g.seed), wAt = coastField(pc), list = [];
    const bx0 = (ch.u0 - OFF - 1) * TILE, by0 = (ch.v0 - OFF - 1) * TILE, bx1 = bx0 + (DT + 2) * TILE, by1 = by0 + (DT + 2) * TILE;
    const rp = roadPts.filter(p => p[0] > bx0 && p[1] > by0 && p[0] < bx1 && p[1] < by1);
    for (let v = ch.v0; v < ch.v0 + DT; v++) for (let u = ch.u0; u < ch.u0 + DT; u++) {
      const i = idx(u, v); if (!explored[i] || L.wk[i] || L.gr[i] === 4) continue;
      if (u >= OFF && v >= OFF && u < OFF + HN && v < OFF + HN) continue;
      if (satRounds.some(([su, sv]) => (u + 0.5 - su) ** 2 + (v + 0.5 - sv) ** 2 < 18 * 18)) continue;
      const count = L.gr[i] === 1 ? 3 : hash(u * 3 + 1, v * 5 + 2) < 0.035 ? 1 : 0;
      for (let k = 0; k < count; k++) {
        const fx = hash(u * 7 + k, v * 11 + 3), fy = hash(u * 13 + 5, v * 3 + k * 17), x = (u - OFF + fx) * TILE, y = (v - OFF + fy) * TILE;
        if (wAt((u - ch.u0 + 1 + fx) * TILE, (v - ch.v0 + 1 + fy) * TILE) > 0.38) continue;
        if (rp.some(p => Math.abs(p[0] - x) < 10 && Math.abs(p[1] - y) < 10)) continue;
        list.push({ type: 'tree', x, y, rot: 0, size: 1, variant: Math.min(3, (hash(u * 5 + k * 3, v * 9 + 1) * 4) | 0) });
      }
    }
    if (ch.trees) { root.remove(ch.trees); ch.trees.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
    ch.trees = new THREE.Group(); root.add(ch.trees); addTrees(list, ch.trees); ch.nTrees = list.length;
  }
  const ndc = new THREE.Vector3();
  function chunkVisible(ch, camera) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const [du, dv] of [[0, 0], [DT, 0], [0, DT], [DT, DT]]) {
      ndc.set(x0 + (ch.u0 + du) * TILE, wy(x0 + (ch.v0 + dv) * TILE), 0).project(camera);
      a = Math.min(a, ndc.x); b = Math.min(b, ndc.y); c = Math.max(c, ndc.x); d = Math.max(d, ndc.y);
    }
    ch.ndc = Math.hypot((a + c) / 2, (b + d) / 2);
    return c > -1.05 && a < 1.05 && d > -1.15 && b < 1.05;   // a little under the foot, for the trees standing up into view
  }
  function updateDetail(camera, scale) {
    frameNo++;
    const want = scale >= 1 ? 3 : scale >= 0.5 ? 2 : scale >= 0.25 ? 1 : 0;
    treesOn = scale >= 0.25;
    let job = null, jobLv = 0, best = Infinity; detStats.waiting = 0;
    for (const ch of det) {
      if (!ch.ex || ch.inHome) { ch.vis = false; continue; }
      ch.vis = camera ? chunkVisible(ch, camera) : true;
      const has = ch.tex.length ? ch.tex.length - 1 : -1;
      const need = ch.vis ? want : 0;
      if (ch.vis) for (let lv = 0; lv <= Math.min(want, has); lv++) if (ch.tex[lv]) ch.used[lv] = frameNo;
      if (!ch.tex[need] && !ch.tex.slice(need).some(Boolean)) { if (ch.vis) detStats.waiting++; const pr = (ch.vis ? 0 : 10) + (ch.ndc || 0) - (need * 0.01); if (pr < best) { best = pr; job = ch; jobLv = need; } }
      if (ch.mesh) {
        // the level the view wants, else the nearest finer one held, else the finest coarser one
        let lv = need; if (!ch.tex[lv]) { lv = [1, 2, 3].map(k => need + k).find(k => ch.tex[k]) ?? need; while (!ch.tex[lv] && lv > 0) lv--; }
        if (ch.mesh.material.map !== ch.tex[lv]) { ch.mesh.material.map = ch.tex[lv]; ch.mesh.material.needsUpdate = true; }
      }
      if (ch.trees) ch.trees.visible = ch.vis && treesOn;
    }
    if (job) {
      // a chunk painted for the first time is drawn whole (all levels made from the one paint); a finer level later paints again
      if (job.tex[0]) for (let lv = 1; lv < 4; lv++) if (job.tex[lv] && lv > jobLv) { job.tex[lv].dispose(); job.tex[lv] = null; }
      paintDetail(job, jobLv);
    }
    // keep at most KEEP[lv] of each finer level, those the view used last
    for (let lv = 1; lv < 4; lv++) {
      const held = det.filter(ch => ch.tex[lv]);
      if (held.length <= KEEP[lv]) continue;
      held.sort((p, q) => q.used[lv] - p.used[lv]);
      for (const ch of held.slice(KEEP[lv])) if (ch.used[lv] !== frameNo) { if (ch.mesh && ch.mesh.material.map === ch.tex[lv]) { ch.mesh.material.map = ch.tex[0]; ch.mesh.material.needsUpdate = true; } ch.tex[lv].dispose(); ch.tex[lv] = null; }
    }
    // trees: planted again when the chunk's explored land, our villages or the roads change (one chunk a frame)
    if (addTrees) for (const ch of det) {
      if (!ch.ex || ch.inHome || !ch.mesh) continue;
      const key = ch.n + '|' + treeVer, now = performance.now();
      if (key === ch.treeKey) continue;
      if (key !== ch.treeKey && (ch.vis || !ch.trees) && !(now - (ch.plantedAt || 0) < 1000)) { ch.treeKey = key; ch.plantedAt = now; plantTrees(ch); if (ch.trees) ch.trees.visible = ch.vis && treesOn; break; }
    }
  }
  let roadKey = '', treeVer = 0;   // treeVer: bumped when our villages or the roads out change (every chunk's trees planted again)
  // explored tiles a chunk holds, counted as the headman looks (the trees' key: grown in steps, not every tile)
  // ch.n explored tiles in the chunk; ch.ex any explored within 2 tiles of it (painted then, so the fog's soft edge
  // always falls on the land's own art)
  function countExplored() {
    for (const ch of det) {
      let n = 0, near = 0;
      for (let v = Math.max(0, ch.v0 - 2); v < Math.min(RN, ch.v0 + DT + 2); v++) for (let u = Math.max(0, ch.u0 - 2); u < Math.min(RN, ch.u0 + DT + 2); u++) {
        const e = explored[idx(u, v)]; near += e; if (e && u >= ch.u0 && v >= ch.v0 && u < ch.u0 + DT && v < ch.v0 + DT) n++; }
      ch.n = n; ch.ex = near ? 1 : 0;
      if (ch.mesh && ch.maskN !== n) chunkMask(ch);
    }
  }
  // the chunk shows only over explored land (and a tile round it, softly), the coarse land under the fog as before
  function chunkMask(ch) {
    ch.maskN = ch.n;
    if (!ch.maskC) { ch.maskC = document.createElement('canvas'); ch.maskC.width = ch.maskC.height = DT + 2;
      ch.maskT = new THREE.CanvasTexture(ch.maskC); ch.maskT.magFilter = THREE.LinearFilter; ch.maskT.minFilter = THREE.LinearFilter; ch.maskT.generateMipmaps = false;
      ch.maskT.repeat.set(DT / (DT + 2), DT / (DT + 2)); ch.maskT.offset.set(1 / (DT + 2), 1 / (DT + 2)); }
    const x2 = ch.maskC.getContext('2d'), im = x2.createImageData(DT + 2, DT + 2), d = im.data;
    for (let y = 0; y < DT + 2; y++) for (let x = 0; x < DT + 2; x++) {
      const u = ch.u0 + x - 1, v = ch.v0 + y - 1, e = u >= 0 && v >= 0 && u < RN && v < RN && explored[idx(u, v)], o = (y * (DT + 2) + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = e ? 255 : 0; d[o + 3] = 255;
    }
    x2.putImageData(im, 0, 0); ch.maskT.needsUpdate = true;
    if (ch.mesh.material.alphaMap !== ch.maskT) { ch.mesh.material.alphaMap = ch.maskT; ch.mesh.material.needsUpdate = true; }
  }
  function detailStats() {
    let px = 0; const per = [0, 0, 0, 0];
    for (const ch of det) for (let lv = 0; lv < 4; lv++) if (ch.tex[lv]) { per[lv]++; px += LEVELS[lv] ** 2; }
    return { chunks: det.filter(c => c.mesh).length, levels: per, texMB: Math.round(px * 4 * 4 / 3 / 1048576), painted: detStats.painted, paintMsAvg: Math.round(detStats.paintMs / Math.max(1, detStats.painted)), waiting: detStats.waiting || 0, trees: det.reduce((a, c) => a + (c.nTrees || 0), 0), treesShown: det.reduce((a, c) => a + (c.trees && c.trees.visible ? c.nTrees : 0), 0) };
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
  let outposts = [], outKey = '';
  // the villages of ours out in the region, [[u, v]] (main.js, each frame): kept in sight like home
  function setOutposts(list) {
    const k = list.join(';'); if (k === outKey) return;
    outKey = k; outposts = list; satRounds = list.map(([u, v]) => [u, v]); treeVer++; const [u, v] = tileOf(man.x, man.y); sightFrom(u, v);
  }
  function sightFrom(u, v) {
    seen.fill(0);
    look(vil.u, vil.v, VILLAGE_SIGHT);
    for (const [ou, ov] of outposts) look(ou, ov, VILLAGE_SIGHT);   // our satellites see their own land, as home does
    look(u, v, SIGHT + (L.hill[idx(u, v)] ? HILL_SIGHT : 0) + (man.sightBonus || 0));
    paintFog(); countExplored();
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
  // the cost of a step onto a tile (Infinity: never): sea, lakes and crags shut; rivers forded slowly (revamp/roads.js)
  const cost = landCost({ wk: L.wk, gr: L.gr });
  const findPath = (su, sv, gu, gv) => findPathGrid(RN, cost, su, sv, gu, gv);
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
  function update(dt, camera, show, scale = 1) {
    root.visible = show;
    if (drawn < chunks.length) drawChunk(chunks[drawn++]);
    else if (show) updateDetail(camera, scale);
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
    const [u, v] = manTile();
    // beside one of our own villages: more families may go to join it
    const near = sats.find(s => !s.gone && !s.independent && !s.broke && s.u != null && Math.hypot(s.u - u, s.v - v) <= JOIN_R);
    if (near) return { ok: true, join: true, place: { key: near.key, u: near.u, v: near.v, name: near.name, days: near.days, by: near.by } };
    const c = placeCheck(u, v, sats.filter(s => !s.gone));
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
  // A satellite's own land, as a home map (homeland.js's shape) cut from this region's tiles round (u, v), the village
  // standing at its middle: generateWorld(seed, satLand(u, v)) lays it out as the home village is laid out
  // (satview.js draws it in place). Tiles past the region are sea.
  function satLand(u, v) {
    const n = HN, tiles = new Uint8Array(n * n), wkind = new Uint8Array(n * n), soil = new Uint8Array(n * n), rock = new Uint8Array(n * n), moor = new Uint8Array(n * n);
    const u0 = u - n / 2, v0 = v - n / 2;
    for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) {
      const h = ty * n + tx, uu = u0 + tx, vv = v0 + ty;
      if (uu < 0 || vv < 0 || uu >= RN || vv >= RN) { tiles[h] = WATER; wkind[h] = G.SEA; continue; }
      const i = idx(uu, vv), w = L.wk[i], gk = L.gr[i];
      if (w) { tiles[h] = WATER; wkind[h] = w; continue; }
      tiles[h] = gk === 1 ? FOREST : 0; soil[h] = SOIL_OF[gk]; rock[h] = gk === 4 ? 1 : 0; moor[h] = gk === 2 ? 1 : 0;
    }
    return { site: null, regionSeed: g.seed, climate: world.climate, start: null, tiles, wkind, soil, rock, moor, high: null,
      centre: { tx: n / 2, ty: n / 2 }, plan: [], added: [], towards: [], dock: null, neighbours: [], origin: { u: u0, v: v0 } };
  }
  // a satellite's world (satview.js) painted as a piece of this land: the region's sward shade and the home map's noise
  // at its place, so its village's ground runs on into the region's chunks unbroken
  function matchGround(w, u0, v0) {
    const n = w.N || HN;
    for (let ty = 0; ty < n; ty++) for (let tx = 0; tx < n; tx++) { const u = u0 + tx, v = v0 + ty; if (u >= 0 && v >= 0 && u < RN && v < RN) w.shade[ty * n + tx] = L.shade[idx(u, v)]; }
    w.nseed = world.seed; w.org = dataOf(u0, v0);
  }
  // the home map's data px for region tile (u, v)'s corner
  const dataOf = (u, v) => [(u - OFF) * TILE, (v - OFF) * TILE];
  // --- the roads out to our satellites (revamp/roads.js): routed once, kept on the satellite (s.road), drawn with the
  // home map's road art under the villages' rounds, only where explored, as worn as the porters have made them
  // home's main roads' outer ends: each road's tail outward from two tiles inside the home map's edge (under home's
  // ground, so the road out runs on from where the main road leaves the map)
  const homeEnds = world.roads.filter(r => r.kind === 'road' && r.pts.length > 1).map(r => {
    const vx = world.village.x, vy = world.village.y, P = r.pts;
    const out = Math.hypot(P[0][0] - vx, P[0][1] - vy) > Math.hypot(P[P.length - 1][0] - vx, P[P.length - 1][1] - vy) ? P.slice().reverse() : P;
    const inside = p => Math.min(p[0], p[1], HN * TILE - p[0], HN * TILE - p[1]) >= 2 * TILE;
    let k = out.length - 1; while (k > 0 && !inside(out[k - 1])) k--;
    return out.slice(Math.max(0, k - 1)); });
  // track: the satellite's own track from where its ground fades to its end (satview.js), outward, in data px
  function satRoad(s, track) {
    if (s.road !== undefined) return s.road;
    s.road = satRoute({ N: RN, wk: L.wk, gr: L.gr }, homeEnds, [world.village.x, world.village.y], track) || null;
    return s.road;
  }
  const roadMeshes = new Map();   // sat id -> { key, mesh, mask, maskT, tiles, seenN, box, walkers }
  const walkerTex = (() => {      // a porter side-on with a pack on his back
    const c = document.createElement('canvas'); c.width = 8; c.height = 12; const x2 = c.getContext('2d');
    const p = (x, y, w, h, col) => { x2.fillStyle = col; x2.fillRect(x, y, w, h); };
    p(3, 1, 2, 2, '#c9a07a'); p(2, 0, 4, 1, '#5a4630'); p(2, 3, 4, 5, '#6e5a3a'); p(5, 3, 2, 4, '#9a7a4a'); p(2, 8, 1, 4, '#3b2a18'); p(5, 8, 1, 4, '#3b2a18');
    const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const walkerGeo = new THREE.PlaneGeometry(6, 9).translate(0, 4.5, 0);
  function dropRoad(r) {
    root.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.map.dispose(); r.maskT.dispose(); r.mesh.material.dispose();
    for (const w of r.walkers) { root.remove(w); w.material.dispose(); }
  }
  function makeRoad(s, look) {
    const P = s.road, pad = 12;
    const box = { x0: Math.min(...P.map(p => p[0])) - pad, y0: Math.min(...P.map(p => p[1])) - pad, x1: Math.max(...P.map(p => p[0])) + pad, y1: Math.max(...P.map(p => p[1])) + pad };
    const res = Math.min(4, 3072 / Math.max(box.x1 - box.x0, box.y1 - box.y0));
    const wet = (x, y) => { const [u, v] = tileOf(x, y); return u >= 0 && v >= 0 && u < RN && v < RN && L.wk[idx(u, v)] === G.RIVER; };
    const c = drawWays([{ pts: P, w: look.w, kind: look.kind }], box, res, wet);
    // the explored land under the road's box, a tile to a mask pixel (white: explored)
    const tu0 = Math.floor(box.x0 / TILE) + OFF, tv0 = Math.floor(box.y0 / TILE) + OFF, tu1 = Math.floor(box.x1 / TILE) + OFF, tv1 = Math.floor(box.y1 / TILE) + OFF;
    const mask = document.createElement('canvas'); mask.width = tu1 - tu0 + 1; mask.height = tv1 - tv0 + 1;
    const maskT = new THREE.CanvasTexture(mask); maskT.minFilter = THREE.LinearFilter; maskT.magFilter = THREE.LinearFilter; maskT.generateMipmaps = false;
    // the mask covers whole tiles: its uv runs over the tiles' box, mapped onto the road's box
    const ux = (box.x0 - (tu0 - OFF) * TILE) / (mask.width * TILE), uy = (box.y0 - (tv0 - OFF) * TILE) / (mask.height * TILE);
    maskT.repeat.set((box.x1 - box.x0) / (mask.width * TILE), (box.y1 - box.y0) / (mask.height * TILE));
    maskT.offset.set(ux, 1 - uy - maskT.repeat.y);
    const tiles = [...new Set(P.map(p => { const [u, v] = tileOf(p[0], p[1]); return idx(clamp(u, 0, RN - 1), clamp(v, 0, RN - 1)); }))];
    const mesh = plane(box.x1 - box.x0, box.y1 - box.y0, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, tex(c), -8.4, true);
    mesh.material.alphaMap = maskT; mesh.material.needsUpdate = true;
    // the road's length, for the porters on it
    const len = []; let L0 = 0; for (let i = 0; i < P.length; i++) { if (i) L0 += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); len.push(L0); }
    return { key: '', mesh, mask, maskT, tiles, seenN: -1, box, tu0, tv0, walkers: [], len, total: L0 };
  }
  function paintMask(r) {
    const x2 = r.mask.getContext('2d'), img = x2.createImageData(r.mask.width, r.mask.height), d = img.data;
    for (let y = 0; y < r.mask.height; y++) for (let x = 0; x < r.mask.width; x++) {
      const u = r.tu0 + x, v = r.tv0 + y, o = (y * r.mask.width + x) * 4, e = u >= 0 && v >= 0 && u < RN && v < RN && explored[idx(u, v)] ? 255 : 0;
      d[o] = d[o + 1] = d[o + 2] = e; d[o + 3] = 255;
    }
    x2.putImageData(img, 0, 0); r.maskT.needsUpdate = true;
  }
  const at = (r, P, t) => {   // the point at distance t along the road
    let i = 1; while (i < P.length - 1 && r.len[i] < t) i++;
    const a = P[i - 1], b = P[i], f = (t - r.len[i - 1]) / Math.max(1e-6, r.len[i] - r.len[i - 1]);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, b[0] - a[0], b[1] - a[1]];
  };
  // each frame (main.js, with the satellites): roads drawn, masked to the explored land, porters walking them
  function setRoads(sats, t = performance.now() / 1000) {
    const live = new Set();
    { const k = sats.filter(s => !s.gone && s.road).map(s => s.id + ':' + s.road.length).join(';');
      if (k !== roadKey) { roadKey = k; roadPts = []; treeVer++;
        for (const s of sats) if (!s.gone && s.road) for (let i = 1; i < s.road.length; i++) { const [ax, ay] = s.road[i - 1], [bx, by] = s.road[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 6));
          for (let j = 0; j <= n; j++) roadPts.push([ax + (bx - ax) * j / n, ay + (by - ay) * j / n]); } } }
    for (const s of sats) {
      if (s.gone || !s.road || s.road.length < 2) continue;
      live.add(s.id);
      const look = roadLook(s.trod), key = look.level + ':' + s.road.length;
      let r = roadMeshes.get(s.id);
      if (r && r.key !== key) { dropRoad(r); r = null; }
      if (!r) { r = makeRoad(s, look); r.key = key; roadMeshes.set(s.id, r); }
      let n = 0; for (const i of r.tiles) n += explored[i]; if (n !== r.seenN) { r.seenN = n; paintMask(r); }
      // porters: as many as carried loads last season (a few at most), walking there and back, only on explored land
      const want = s.independent || s.broke ? 0 : Math.min(4, s.porters || 0);
      while (r.walkers.length < want) {
        const m = new THREE.Mesh(walkerGeo, new THREE.MeshBasicMaterial({ map: walkerTex, transparent: true, alphaTest: 0.5, depthWrite: false, side: THREE.DoubleSide }));
        m.renderOrder = 4.4; m.frustumCulled = false; m.matrixAutoUpdate = false; root.add(m); r.walkers.push(m);
      }
      while (r.walkers.length > want) { const m = r.walkers.pop(); root.remove(m); m.material.dispose(); }
      r.walkers.forEach((m, j) => {
        const lap = r.total * 2, d = (t * TILE * 0.8 + j * lap / Math.max(1, want) + s.id * 97) % lap, back = d > r.total;
        const [x, y, dx, dy] = at(r, s.road, back ? lap - d : d), sgn = (back ? -1 : 1) * (dx - dy >= 0 ? 1 : -1);
        const [u, v] = tileOf(x, y); m.visible = u >= 0 && v >= 0 && u < RN && v < RN && !!explored[idx(u, v)];
        const R = Math.SQRT1_2, UP = 1 / Math.cos(Math.PI / 6);
        m.matrix.set(sgn * R, 0, R, x, sgn * R, 0, -R, wy(y), 0, UP, 0, 0, 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true;
      });
    }
    for (const [id, r] of roadMeshes) if (!live.has(id)) { dropRoad(r); roadMeshes.delete(id); }
  }

  // --- the roads drawn as a map when zoomed out (cam.scale under OVER_AT): home's main roads, the roads out to our
  // satellites by their wear and each satellite's track, as one ribbon in the dirt's colour with a darker edge, at least
  // a few screen px wide whatever the zoom, so they read end to end; faded where the land is not explored
  const OVER_AT = 0.3, lin = c => c.map(v => Math.pow(v, 2.2)), OVER_FILL = lin([0.66, 0.55, 0.38]), OVER_EDGE = lin([0.27, 0.2, 0.13]);
  const overMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const overMesh = new THREE.Mesh(new THREE.BufferGeometry(), overMat); overMesh.renderOrder = 6.5; overMesh.frustumCulled = false; overMesh.visible = false; root.add(overMesh);
  let overKey = '';
  const seenA = (x, y) => { const [u, v] = tileOf(x, y); return u >= 0 && v >= 0 && u < RN && v < RN && explored[idx(u, v)] ? 1 : 0.15; };
  // lines [{pts (data px), w (data px, half width), rank 0 road / 1 track}], drawn edge first then fill, roads over tracks
  function ribbons(lines) {
    const pos = [], col = [];
    const quad = (a, b, c, d, ca, cb, cc, cd) => { for (const [p, q] of [[a, ca], [b, cb], [c, cc], [a, ca], [c, cc], [d, cd]]) { pos.push(p[0], wy(p[1]), 0); col.push(...q); } };
    const disc = (p, r, c) => { const n = 10; for (let i = 0; i < n; i++) { const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI;
      for (const q of [p, [p[0] + Math.cos(a0) * r, p[1] + Math.sin(a0) * r], [p[0] + Math.cos(a1) * r, p[1] + Math.sin(a1) * r]]) { pos.push(q[0], wy(q[1]), 0); col.push(...c); } } };
    const pass = (l, w, rgb) => {
      const P = l.pts, A = P.map(p => [...rgb, seenA(p[0], p[1])]);
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy); if (d < 1e-6) continue;
        const nx = -dy / d * w, ny = dx / d * w;
        quad([a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny], A[i - 1], A[i], A[i], A[i - 1]);
        disc(b, w, A[i]);   // round joins, so bends and the meeting of two lines leave no gap
      }
      disc(P[0], w, A[0]);
    };
    const order = lines.slice().sort((a, b) => b.rank - a.rank);
    for (const l of order) pass(l, l.w + l.edge, OVER_EDGE);
    for (const l of order) pass(l, l.w, OVER_FILL);
    return [pos, col];
  }
  // each frame (main.js): scale is cam.scale, ppd screen px a data px across the ground; tracks [[x, y]] the satellites' own
  function setOverview(sats, tracks, scale, ppd) {
    const show = scale < OVER_AT; overMesh.visible = show; if (!show) return;
    const lines = [], k = 1 / Math.max(1e-6, ppd);
    const add = (pts, px, rank) => { if (pts && pts.length > 1) lines.push({ pts, w: px / 2 * k, edge: Math.max(0.7, px / 3) * k, rank }); };
    for (const r of world.roads) if (r.kind === 'road') add(r.pts, 3.5, 0);
    for (const s of sats) if (!s.gone && s.road) { const l = roadLevel(s.trod); add(s.road, l >= 2 ? 3.5 : 3, l >= 2 ? 0 : 1); }
    for (const t of tracks) add(t, 2, 1);
    let n = 0; for (const l of lines) for (const p of l.pts) n += seenA(p[0], p[1]) === 1 ? 1 : 0;
    const key = scale.toFixed(5) + ':' + lines.map(l => l.pts.length + '/' + l.rank).join(',') + ':' + n;
    if (key === overKey) return; overKey = key;
    const [pos, col] = ribbons(lines), g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    overMesh.geometry.dispose(); overMesh.geometry = g2;
  }

  return { satRoad, setRoads, setOverview, roads: roadMeshes, placeCheck, placeHere, landAt, freeSpot, manTile, satLand, matchGround, dataOf, setOutposts, satDays: days, fogAt, headman, onHeadmanFalls, linkTribe, deliver, update, walkTo, rightClick, treasury, enc, save, bounds, man, buildMs, ready: () => drawn >= chunks.length && det.every(c => !c.ex || c.inHome || c.mesh), explored, seen, stats: detailStats, land: L,
    debugChunk: (u0, v0, n = DT) => drawTerrain(piece(L, u0 - PAD, v0 - PAD, n + 2 * PAD, g.seed), PAD, true) };
}
