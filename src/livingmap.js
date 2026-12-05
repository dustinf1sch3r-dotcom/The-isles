// The living map (roadmap phase 2; Dustin 2026-12-02, yes to all 9 picks). Zoomed out past the whole home map, the
// region lies round home on the same iso slant: its land (landArt), the fog over land not known, the villages we know
// (drawn from what we know of them, as blocks and patches of field and pasture, with smoke and boats), the borders of
// the land each one holds, and folk on the move: carriers on the ways in a season with trade, daughter parties walking
// to their new site, our scouts. Region tile (rx, ry) <-> home data units: 1 region tile is SCALE home tiles, and the
// home map is its site's reach, so the two line up. Villages grow in size as the view draws back, so they stay seen.
import { W as RW, H as RH, T } from './region/gen.js';
import { REACH } from './region/sites.js';
import { wayBetween, spareWays, STEEP } from './region/ways.js';
import { SCALE } from './homeland.js';
import { landArt, riverPt } from './regionmap.js';
import { HOUSE_SIZES } from './world.js';
import { THATCHED, drawSmoke, drawBoat, toTexture, FIELD_PAL } from './art.js';
import { drawTreeIso } from './isoart.js';
import { makeBlocks, cottageKind, hutKind } from './blocks.js';
import { roughFolk, bearingWord, wayWords, plentyShort, GOOD_NAMES } from './trade.js';
import { trendOf } from './villages.js';
import * as K from './knowledge.js';
import * as D from './daughters.js';

const hash = (x, y, s = 0) => { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// fields' scale for the homes' scale ring: a little less, so the homes still stand out among them
const fsOf = ring => Math.max(1, 1 + (ring - 1) * 0.8);
const KIND_FOLK = { farm: 'Farmers', hill: 'Hill herders', wood: 'Woodland folk', fish: 'Fisher folk' };
const HOW = { seen: y => `Seen in year ${y}.`, trade: y => `Heard from traders, year ${y}.`, word: y => `A pedlar's word, year ${y}.` };
const num = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] || String(n);
const list = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '';

// what we know of a village: the knowledge model's word, else (no model: the old map) all of it, live
function known(state, nb) {
  if (K.knownOf) return K.knownOf(state, nb);
  return { live: true, how: 'live', year: state.year, name: nb.name, kind: nb.kind, dead: !!nb.dead, folk: roughFolk(nb), acres: nb.acres || 0, flock: nb.flock || 0, herd: nb.herd || 0, fishing: nb.kind === 'fish' };
}

export function makeLivingMap(THREE, scene, o) {
  const { world, g, wy, patch, view } = o;
  const s = g.sites[world.site], TILE = world.TILE, N = world.N;
  const k = SCALE * TILE;                                    // data units a region tile
  const toData = (rx, ry) => [(rx - s.x - 0.5) * k + N * TILE / 2, (ry - s.y - 0.5) * k + N * TILE / 2];
  const toRegion = (x, y) => [(x - N * TILE / 2) / k + s.x + 0.5, (y - N * TILE / 2) / k + s.y + 0.5];
  const root = new THREE.Group(); scene.add(root);
  const tex = c => { const t = toTexture(c); t.magFilter = THREE.NearestFilter; return t; };
  const plane = (w, h, x, y, map, order, opts = {}) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), opts.mat || new THREE.MeshBasicMaterial({ map, transparent: !!opts.transparent, depthTest: false, depthWrite: false }));
    m.position.set(x, wy(y), opts.z || 0); m.renderOrder = order; m.frustumCulled = false; root.add(m); return m;
  };

  // --- the land: drawn once, under the home map (which covers its own patch) ---
  const [cx, cy] = toData(RW / 2, RH / 2);
  const landMat = patch(new THREE.MeshBasicMaterial({ map: tex(landArt(g, { p: 4, x0: 0, y0: 0, w: RW, h: RH })), depthTest: false, depthWrite: false }), 'ground');
  plane(RW * k * 8, RH * k * 8, cx, cy, null, -11, { mat: new THREE.MeshBasicMaterial({ color: 0x315780, depthTest: false, depthWrite: false }) });
  plane(RW * k, RH * k, cx, cy, null, -10, { mat: landMat });
  // round home the land is drawn finer, its shores and wood edges wandering, where the view stands closest
  // (made the first time the view draws back past home, so a new game does not wait on it)
  let fineMade = false;
  const makeFine = () => { const B = 36, bx = Math.max(0, s.x - B), by = Math.max(0, s.y - B), bw = Math.min(RW, s.x + B) - bx, bh = Math.min(RH, s.y + B) - by;
    const fine = tex(landArt(g, { p: 16, x0: bx, y0: by, w: bw, h: bh, fade: 4 }));
    fine.colorSpace = landMat.map.colorSpace;
    const [fx, fy] = toData(bx + bw / 2, by + bh / 2);
    plane(bw * k, bh * k, fx, fy, null, -9.95, { mat: patch(new THREE.MeshBasicMaterial({ map: fine, transparent: true, depthTest: false, depthWrite: false }), 'ground') }); };
  // --- woods near home stand up as trees (the home map's own), at the nearest steps of the view only; a tree a little
  // bigger than at home, as the homes are, so the woods read from that far. Only on land we know, off villages.
  const TREE_SC = 1.9, TREE_B = 30;
  const treeMeshes = [];
  let treeKey = null;
  const treeArt = [0, 1, 2, 3].map(v => { const c = drawTreeIso(v, 1); const t = tex(c); t.colorSpace = landMat.map.colorSpace; return { c, t }; });
  function buildTrees(state) {
    for (const m of treeMeshes) { root.remove(m); m.geometry.dispose(); }
    treeMeshes.length = 0;
    const mask = K.seenMask ? K.seenMask(state) : null, byKind = [[], [], [], []];
    const vill = (state.neighbours || []).filter(nb => known(state, nb));
    for (let y = s.y - TREE_B; y <= s.y + TREE_B; y++) for (let x = s.x - TREE_B; x <= s.x + TREE_B; x++) {
      if (x < 1 || y < 1 || x >= RW - 1 || y >= RH - 1) continue;
      const i = y * RW + x, f = g.forest[i];
      if (!f || !g.land[i] || g.lake[i] || g.river[i] || (mask && !mask[i])) continue;
      if (Math.abs(x - s.x) <= REACH + 1 && Math.abs(y - s.y) <= REACH + 1) continue;   // the home map draws its own
      if (vill.some(nb => Math.hypot(nb.x - x, nb.y - y) < 3.2)) continue;
      const n = f === 2 ? 5 : 2, cold = g.warm[i] < 0.42 || g.terrain[i] === T.HIGH || g.terrain[i] === T.MOOR;
      for (let j = 0; j < n; j++) {
        const rx = x + 0.1 + 0.8 * hash(x, y, 40 + j), ry = y + 0.1 + 0.8 * hash(x, y, 50 + j);
        const q = hash(x, y, 60 + j), v = cold ? (q < 0.75 ? 2 : 3) : q < 0.6 ? (q < 0.3 ? 0 : 1) : q < 0.85 ? 2 : 3;
        byKind[v].push(toData(rx, ry));
      }
    }
    const R = Math.SQRT1_2 * TREE_SC, UP = TREE_SC / Math.cos(Math.PI / 6);
    byKind.forEach((list, v) => {
      if (!list.length) return;
      list.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));   // far ones first
      const c = treeArt[v].c, w = c.w, h = c.h, geo = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0);
      const mat = patch(new THREE.MeshBasicMaterial({ map: treeArt[v].t, transparent: true, alphaTest: 0.5, depthWrite: true }), 'tree');
      const mesh = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4();
      list.forEach(([x, y], k2) => { m4.set(R, 0, R, x, R, 0, -R, wy(y), 0, UP, 0, 0, 0, 0, 0, 1); mesh.setMatrixAt(k2, m4); });
      mesh.renderOrder = -7.5; mesh.frustumCulled = false; root.add(mesh); treeMeshes.push(mesh);
    });
  }
  // the land's bounds (for the camera): the box round all land, a little sea round it
  let x0 = RW, y0 = RH, x1 = 0, y1 = 0;
  for (let i = 0; i < RW * RH; i += 2) if (g.land[i]) { const x = i % RW, y = (i / RW) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const [bx0, by0] = toData(Math.max(0, x0 - 4), Math.max(0, y0 - 4)), [bx1, by1] = toData(Math.min(RW, x1 + 5), Math.min(RH, y1 + 5));
  const bounds = { x0: bx0, y0: by0, x1: bx1, y1: by1 };

  // --- fog: land not known fades to an old map's parchment (the lay of it still shows); feathered at its edge ---
  const FP = 4, fogC = document.createElement('canvas'); fogC.width = RW * FP; fogC.height = RH * FP;
  const fogT = new THREE.CanvasTexture(fogC); fogT.magFilter = THREE.LinearFilter; fogT.minFilter = THREE.LinearFilter;
  fogT.colorSpace = landMat.map.colorSpace;
  const fog = plane(RW * k, RH * k, cx, cy, fogT, -9, { transparent: true });
  let fogKey = null;
  const seaF = new Float32Array(RW * RH);   // how much of the fog lies on each tile of sea: all by the shore, none 7 tiles out
  for (let i = 0; i < RW * RH; i++) seaF[i] = g.land[i] ? 1 : Math.max(0, 1 - (g.landD[i] === 255 ? 99 : g.landD[i]) / 7);
  function drawFog(state) {
    const mask = K.seenMask ? K.seenMask(state) : null;
    const FW = RW * FP, FH = RH * FP, x2 = fogC.getContext('2d');
    if (!mask) { x2.clearRect(0, 0, FW, FH); fogT.needsUpdate = true; return; }
    // unknown as 0..1 on the fine grid, then a box blur twice each way (about a tile and a half of feather)
    const a = new Float32Array(FW * FH), t = new Float32Array(FW * FH);
    for (let y = 0; y < FH; y++) { const r = ((y / FP) | 0) * RW; for (let x = 0; x < FW; x++) a[y * FW + x] = mask[r + ((x / FP) | 0)] ? 0 : 1; }
    // ?revamp=1: the home region (revamp.js, 384 home tiles round home) keeps its own fog over its own ground, so no parchment on it
    if (o.revamp) { const h = 192 / SCALE, x0 = Math.round((s.x + 0.5 - h) * FP), x1 = Math.round((s.x + 0.5 + h) * FP), y0 = Math.round((s.y + 0.5 - h) * FP), y1 = Math.round((s.y + 0.5 + h) * FP);
      for (let y = Math.max(0, y0); y < Math.min(FH, y1); y++) for (let x = Math.max(0, x0); x < Math.min(FW, x1); x++) a[y * FW + x] = 0; }
    const R = 3, n = 2 * R + 1;
    const blur = (src, dst, len, lines, step, lstep) => {
      for (let l = 0; l < lines; l++) {
        const o = l * lstep; let sum = 0;
        for (let j = -R; j <= R; j++) sum += src[o + Math.min(len - 1, Math.max(0, j)) * step];
        for (let j = 0; j < len; j++) {
          dst[o + j * step] = sum / n;
          sum += src[o + Math.min(len - 1, j + R + 1) * step] - src[o + Math.max(0, j - R) * step];
        }
      }
    };
    for (let p = 0; p < 2; p++) { blur(a, t, FW, FH, 1, FW); blur(t, a, FH, FW, FW, 1); }
    const img = x2.createImageData(FW, FH), d = img.data;
    for (let y = 0; y < FH; y++) {
      const r = ((y / FP) | 0) * RW;
      for (let x = 0; x < FW; x++) {
        const i = y * FW + x, u = a[i];
        d[i * 4] = 214; d[i * 4 + 1] = 201; d[i * 4 + 2] = 164;   // colour even where clear, so the soft edge never filters toward black
        if (u < 0.01) continue;
        const j = r + ((x / FP) | 0), sea = !g.land[j];
        // the sea fades out of the fog away from the shore, so open water stays blue to the edge of sight (blended between
        // tile middles, so it fades smoothly)
        let sf = 1;
        if (sea) { const fx = Math.min(RW - 1.001, Math.max(0, (x + 0.5) / FP - 0.5)), fy = Math.min(RH - 1.001, Math.max(0, (y + 0.5) / FP - 0.5)), ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy, q = iy * RW + ix;
          sf = (seaF[q] * (1 - ax) + seaF[q + 1] * ax) * (1 - ay) + (seaF[q + RW] * (1 - ax) + seaF[q + RW + 1] * ax) * ay; }
        if (sf <= 0.01) continue;
        d[i * 4] = sea ? 196 : 214; d[i * 4 + 1] = sea ? 200 : 201; d[i * 4 + 2] = sea ? 190 : 164;
        d[i * 4 + 3] = u * (sea ? 120 * sf : 172);
      }
    }
    x2.putImageData(img, 0, 0); fogT.needsUpdate = true;
  }

  // --- borders: the land each known village holds (its reach), split where two meet; ours solid red, others dashed ---
  // owned on a fine grid (BP points a tile) by nearest centre, so the lines run smooth: straight where two meet, round at the reach
  const BP = 8, BW = RW * BP, BH = RH * BP, borC = document.createElement('canvas'); borC.width = BW; borC.height = BH;
  const borT = new THREE.CanvasTexture(borC); borT.magFilter = THREE.LinearFilter; borT.colorSpace = landMat.map.colorSpace;
  plane(RW * k, RH * k, cx, cy, borT, -8, { transparent: true });
  let borKey = null;
  function drawBorders(state, shown) {
    const x2 = borC.getContext('2d'); x2.clearRect(0, 0, BW, BH);
    const vs = [{ id: 0, x: s.x + 0.5, y: s.y + 0.5, home: true }];
    for (const v of shown) if (!v.k.dead) vs.push({ id: v.nb.daughter ? 0 : v.nb.id, x: v.x + 0.5, y: v.y + 0.5 });   // a daughter's land is ours
    // the box to work over
    let X0 = RW, Y0 = RH, X1 = 0, Y1 = 0;
    for (const v of vs) { X0 = Math.min(X0, v.x - REACH - 1); Y0 = Math.min(Y0, v.y - REACH - 1); X1 = Math.max(X1, v.x + REACH + 1); Y1 = Math.max(Y1, v.y + REACH + 1); }
    X0 = Math.max(0, Math.floor(X0)); Y0 = Math.max(0, Math.floor(Y0)); X1 = Math.min(RW, Math.ceil(X1)); Y1 = Math.min(RH, Math.ceil(Y1));
    const px0 = X0 * BP, py0 = Y0 * BP, pw = (X1 - X0) * BP, ph = (Y1 - Y0) * BP;
    if (pw <= 0 || ph <= 0) { borT.needsUpdate = true; return; }
    const own = new Int32Array(pw * ph).fill(-1), best = new Float32Array(pw * ph).fill(1e9), land = new Uint8Array(pw * ph);
    for (let y = 0; y < ph; y++) { const r = ((py0 + y) / BP | 0) * RW; for (let x = 0; x < pw; x++) land[y * pw + x] = g.land[r + ((px0 + x) / BP | 0)] ? 1 : 0; }
    for (const v of vs) {
      const ax = Math.max(px0, Math.floor((v.x - REACH - 0.5) * BP)), bx = Math.min(px0 + pw, Math.ceil((v.x + REACH + 0.5) * BP));
      const ay = Math.max(py0, Math.floor((v.y - REACH - 0.5) * BP)), by = Math.min(py0 + ph, Math.ceil((v.y + REACH + 0.5) * BP));
      for (let py = ay; py < by; py++) for (let px = ax; px < bx; px++) {
        const rx = (px + 0.5) / BP - v.x, ry = (py + 0.5) / BP - v.y, i = (py - py0) * pw + (px - px0);
        if (v.home) { if (o.revamp) continue; own[i] = 0; best[i] = -1; continue; }   // home holds its square (none under ?revamp=1)
        const dd = Math.hypot(rx, ry); if (dd > REACH || dd >= best[i]) continue;
        best[i] = dd; own[i] = v.id;
      }
    }
    const img = x2.createImageData(pw, ph), d = img.data;
    const put = (i, c) => { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = c[3]; };
    const WASH = [154, 42, 34, 26], RED = [122, 31, 26, 218], BROWN = [59, 42, 24, 118];
    for (let i = 0; i < pw * ph; i++) if (own[i] === 0 && land[i]) put(i, WASH);
    // a line where neighbouring land points differ (never along the coast); about 2 px wide
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) {
      const i = y * pw + x; if (!land[i]) continue; const a = own[i];
      for (let q = 0; q < 2; q++) {
        const j = q ? (y + 1 < ph ? i + pw : -1) : (x + 1 < pw ? i + 1 : -1);
        if (j < 0 || !land[j]) continue; const b = own[j]; if (a === b) continue;
        const ours = a === 0 || b === 0;
        if (!ours) { const gx = px0 + x, gy = py0 + y; if ((((gx + gy) >> 3) ^ ((gx - gy + 8192) >> 3)) & 1) continue; }
        const c = ours ? RED : BROWN; put(i, c); put(j, c);
      }
    }
    x2.putImageData(img, px0, py0);
    borT.needsUpdate = true;
  }

  // --- villages: one group each, laid out about its centre at true size and scaled up as the view draws back ---
  const smokeTex = tex(drawSmoke()), boatTex = tex(drawBoat());
  const cards = [];   // upright cards (smoke, walkers) turned to face the camera each frame
  let allPos = [];   // every village's tile (whose land is whose)
  const vills = new Map();   // id -> { key, group, blocks, ground, smokes, boats, x, y }
  const waterNear = (rx, ry) => {   // the way to the nearest open water from a place, or null
    let bestD = 1e9, bx = 0, by = 0;
    for (let y = ry - 4; y <= ry + 4; y++) for (let x = rx - 4; x <= rx + 4; x++) {
      if (x < 0 || y < 0 || x >= RW || y >= RH) continue;
      const t = g.terrain[y * RW + x];
      if (t !== T.SEA && t !== T.LAKE) continue;
      const d = Math.hypot(x - rx, y - ry); if (d < bestD) { bestD = d; bx = x - rx; by = y - ry; }
    }
    return bestD < 1e9 ? [bx, by, bestD] : null;
  };
  const isWet = (rx, ry) => { const x = Math.floor(rx), y = Math.floor(ry); if (x < 0 || y < 0 || x >= RW || y >= RH) return true; const t = g.terrain[y * RW + x]; return t === T.SEA || t === T.LAKE; };
  function layoutOf(v) {
    const { nb, k: kn } = v, salt = nb.id * 7 + 3;
    const folk = Math.max(0, kn.folk || 0), n = kn.dead ? Math.max(3, Math.round((kn.houses || folk / 6 || 6))) : Math.max(2, Math.min(34, Math.round(kn.houses || folk / 5)));
    const items = [], fields = [], pastures = [];
    const spot = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    // the drawn rivers near the village, as segments in region tile units (homes keep off them and off the shore)
    const segs = [];
    for (let y = v.y - 13; y <= v.y + 13; y++) for (let x = v.x - 13; x <= v.x + 13; x++) {
      if (x < 0 || y < 0 || x >= RW || y >= RH) continue;
      const i = y * RW + x; if (!g.river[i] || g.parent[i] < 0) continue;
      const f = g.flow[i]; segs.push([...riverPt(i, RW), ...riverPt(g.parent[i], RW), (f < 160 ? 1.2 : f < 300 ? 1.7 : f < 550 ? 2.3 : f < 1000 ? 2.9 : 3.6) / 6]);   // half the drawn width, in tiles (P0 3 px a tile)
    }
    const nearRiver = (px, py, m) => segs.some(([ax, ay, bx, by, hw]) => {
      const ux = bx - ax, uy = by - ay, L2 = ux * ux + uy * uy || 1, t = Math.max(0, Math.min(1, ((px - ax) * ux + (py - ay) * uy) / L2));
      return Math.hypot(ax + ux * t - px, ay + uy * t - py) < m + hw; });
    // homes about the green, nearest first; the homes are drawn scaled up by ring, so each is checked where it will stand
    const dryAt = (dx, dy) => { const px = v.x + 0.5 + dx * ring / k, py = v.y + 0.5 + dy * ring / k;
      return ![[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]].some(([a, b]) => isWet(px + a * ring, py + b * ring)) && !nearRiver(px, py, 0.16 + 0.07 * ring); };
    for (let i = 0, put = 0; i < n * 4 && put < n; i++) {
      const a = i * 2.39996 + hash(salt, i) * 0.6, r = i ? 9 + 11 * Math.sqrt(i) : 0;
      let [dx, dy] = spot(r, a);
      if (!dryAt(dx, dy)) continue;
      put++;
      const rot = hash(salt, i, 2) > 0.5 ? 0 : Math.PI / 2;
      if (kn.dead) { items.push({ shape: 'box', x: dx, y: N * TILE + dy, rot, L: 9, D: 7, H: 1.6 + hash(salt, i, 5) * 2, mat: '#8d877a' }); continue; }
      const vi = kn.kind === 'farm' ? (i < 3 ? 3 + (i % 2) : (hash(salt, i, 3) * 3) | 0) : (hash(salt, i, 3) * 2) | 0;
      const kind = kn.kind === 'hill' || kn.kind === 'wood' ? hutKind(i % 2) : cottageKind(...HOUSE_SIZES[vi], (hash(salt, i, 4) * 3) | 0, THATCHED(vi));
      items.push({ x: dx, y: N * TILE + dy, rot, kind });
    }
    const rIn = 20 + 11 * Math.sqrt(n);
    // fields and pastures, on a grid of cells about the village: a cell is a region tile at the nearest steps, and grows
    // with the view as the homes do (fs, a little less than ring; Dustin 2026-12-02), so a village far off still reads as
    // homes in a patch of fields. A cell is laid only where the whole of it, as drawn, is dry land a tile clear of sea and
    // lake (the finer land's shores wander), off rivers and crags, nearer this village than any other, off the home map.
    // A cell holds 2-3 strips side by side, or two walled pastures.
    const nf = kn.dead ? 0 : Math.min(60, Math.round(kn.acres || 0)), np = kn.dead ? 0 : Math.min(16, Math.round((kn.flock || 0) / 10));
    const wetT = i => !g.land[i] || g.lake[i];
    const fs = fsOf(ring), tiles = [];
    // the homes are scaled up as the view draws back (by ring, in half steps); the fields keep outside them
    const inner = (rIn + 6) * ring + k * 0.2 * fs, RT = Math.ceil(Math.max(6, inner / (k * fs) + 4));
    const cellOk = (px, py) => {   // the cell centred on region point (px, py), fs tiles a side
      const h0 = fs / 2;
      for (let yy = Math.floor(py - h0 - 1); yy <= Math.floor(py + h0 + 1); yy++) for (let xx = Math.floor(px - h0 - 1); xx <= Math.floor(px + h0 + 1); xx++) {
        if (xx < 0 || yy < 0 || xx >= RW || yy >= RH) return false;
        const i = yy * RW + xx; if (wetT(i)) return false;
        const inside = xx + 1 > px - h0 && xx < px + h0 && yy + 1 > py - h0 && yy < py + h0;
        if (inside && (g.river[i] || g.slope[i] > STEEP)) return false;
      }
      return !nearRiver(px, py, fs * 0.72);
    };
    for (let cy = -RT; cy <= RT; cy++) for (let cx = -RT; cx <= RT; cx++) {
      const d = Math.hypot(cx, cy); if (d > RT || d * k * fs < rIn * 0.9 * ring) continue;
      const under = d * k * fs < inner ? 4 : 0;   // under the scaled-up homes: only when the land outside them runs short
      const px = v.x + 0.5 + cx * fs, py = v.y + 0.5 + cy * fs, tx = Math.floor(px), ty = Math.floor(py);
      if (tx < 1 || ty < 1 || tx >= RW - 1 || ty >= RH - 1) continue;
      const [hx, hy] = toData(px, py), e = k * (fs * 0.5 + 0.1);
      if (hx > -e && hy > -e && hx < N * TILE + e && hy < N * TILE + e) continue;
      const dr = Math.hypot(px - v.x - 0.5, py - v.y - 0.5);
      if (Math.hypot(px - s.x - 0.5, py - s.y - 0.5) <= dr) continue;
      if (allPos.some(o => o.id !== v.nb.id && Math.hypot(px - o.x - 0.5, py - o.y - 0.5) < dr)) continue;
      if (!cellOk(px, py)) continue;
      const i = ty * RW + tx, t = g.terrain[i], wood = g.forest[i] ? 1 : 0;
      tiles.push({ tx: cx, ty: cy, d, fc: under + d + ({ [T.PLAIN]: 0, [T.SAND]: 0.8, [T.MOOR]: 1.5, [T.BOG]: 2.5, [T.HIGH]: 3 }[t] ?? 2) + wood + hash(tx, ty, 5) * 0.4,
        pc: under + d + ({ [T.MOOR]: 0, [T.PLAIN]: 0.6, [T.HIGH]: 1, [T.SAND]: 1, [T.BOG]: 2 }[t] ?? 2) + wood + hash(tx, ty, 6) * 0.4 });
    }
    const used = new Set(), lanes = [];
    let far = rIn;
    // worked ground grows in one piece: the best tile first, then the best tile touching what is already taken
    const at = new Map(tiles.map(t => [t.tx + ',' + t.ty, t]));
    const touches = t => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => { const o = at.get((t.tx + a) + ',' + (t.ty + b)); return o && used.has(o); });
    const take = (cost, want) => { const out = [];
      while (out.length < want) {
        let best = null;
        for (const t of tiles) if (!used.has(t) && (!best || (touches(t) - touches(best)) * 2 + best[cost] - t[cost] > 0)) best = t;
        if (!best) break; used.add(best); out.push(best);
      }
      return out; };
    const fTiles = take('fc', Math.ceil(nf / 2.5)), pTiles = take('pc', Math.ceil(np / 2));
    let left = nf;
    for (const t of fTiles) {
      const cxT = t.tx * k, cyT = t.ty * k;
      const turn = hash((t.tx + v.x) >> 1, (t.ty + v.y) >> 1, 7) > 0.5 ? 0 : Math.PI / 2, cu = Math.cos(turn), su = Math.sin(turn);
      const m = Math.max(1, Math.min(left, hash(t.tx + v.x, t.ty + v.y, 8) > 0.5 ? 3 : 2)); left -= m;
      const cuts = [0]; for (let j = 1; j < m; j++) cuts.push(j / m + (hash(t.tx + v.x, t.ty + v.y, 9 + j) - 0.5) * 0.18); cuts.push(1);
      for (let j = 0; j < m; j++) {
        const u = (cuts[j] + cuts[j + 1]) / 2 * k - k / 2, w = (cuts[j + 1] - cuts[j]) * k;
        fields.push({ x: cxT + u * cu, y: cyT + u * su, w, h: k, turn, salt: salt * 31 + t.tx * 977 + t.ty * 13 + j, fallow: hash(t.tx + v.x, t.ty + v.y, 20 + j) > 0.82 });
      }
      far = Math.max(far, Math.max(Math.abs(cxT), Math.abs(cyT)) + k / 2 + 4);
    }
    for (const t of pTiles) {
      const cxT = t.tx * k, cyT = t.ty * k, turn = hash(t.tx + v.x, t.ty + v.y, 30) > 0.5 ? 0 : Math.PI / 2;
      for (let j = 0; j < 2; j++) { const u = (j - 0.5) * k / 2;
        pastures.push({ x: cxT + u * Math.cos(turn), y: cyT + u * Math.sin(turn), w: k / 2, h: k, turn, salt: salt * 37 + t.tx * 977 + t.ty * 13 + j }); }
      far = Math.max(far, Math.max(Math.abs(cxT), Math.abs(cyT)) + k / 2 + 4);
    }
    // lanes out to the nearest worked tile in each quarter, ending at its edge
    const worked = fTiles.concat(pTiles);
    for (let q = 0; q < 4; q++) {
      const inQ = worked.filter(t => ((Math.round(Math.atan2(t.ty, t.tx) / (Math.PI / 2)) % 4) + 4) % 4 === q).sort((p, r) => p.d - r.d);
      if (!inQ.length) continue;
      const t = inQ[0], dx = t.tx * k, dy = t.ty * k, L2 = Math.hypot(dx, dy), e = Math.max(0, L2 - k * 0.55) / L2;
      lanes.push([dx * e, dy * e]);
    }
    const R = Math.ceil(far + 40);
    const boats = !kn.dead && kn.fishing ? waterNear(v.x, v.y) : null;
    return { items, fields, pastures, R, boats, n, lanes, rIn, fs };
  }
  // the ground round a village, a px a data unit: lanes, the fields as the home map draws them (rows, hedges, the season's
  // colours from art.js), walled pastures with sheep, a worn green among the homes
  const hexc = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const HEDGE = ['#5c6a3a', '#54623a', '#66733f', '#46542f'];
  function groundCanvas(L, season) {
    const R = L.R, S = 2 * R, c = document.createElement('canvas'); c.width = c.height = S;
    const x2 = c.getContext('2d');
    // lanes from the green to each block of fields
    x2.strokeStyle = 'rgba(125,104,70,0.8)'; x2.lineWidth = 3; x2.lineCap = 'round';
    for (const [lx, ly] of L.lanes) { x2.beginPath(); x2.moveTo(R, R); x2.quadraticCurveTo(R + lx * 0.5 + ly * 0.15, R + ly * 0.5 - lx * 0.15, R + lx, R + ly); x2.stroke(); }
    const img = x2.getImageData(0, 0, S, S), d = img.data;
    const put = (x, y, col, a = 1) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= S || y >= S) return; const o = (y * S + x) * 4;
      d[o] = d[o] * (1 - a) + col[0] * a; d[o + 1] = d[o + 1] * (1 - a) + col[1] * a; d[o + 2] = d[o + 2] * (1 - a) + col[2] * a; d[o + 3] = Math.max(d[o + 3], 255 * a); };
    const pal = FIELD_PAL[season], T3 = pal.t.map(hexc), ROW = hexc(pal.row), FL = hexc(pal.fleck), HI = hexc(pal.hi), HG = HEDGE.map(hexc);
    const strip = (f, paint) => {
      // a strip a little uneven: each side bowed in or out by a unit or two
      const cu = Math.cos(f.turn), su = Math.sin(f.turn), hw = f.w / 2, hh = f.h / 2;
      const j = [hash(f.salt, 1), hash(f.salt, 2), hash(f.salt, 3), hash(f.salt, 4)].map(q => (q - 0.5) * 3);
      const ext = Math.ceil(Math.hypot(hw, hh)) + 3;
      for (let y = -ext; y <= ext; y++) for (let x = -ext; x <= ext; x++) {
        const u = x * cu + y * su, w = -x * su + y * cu;   // into the strip's own axes
        const eu = hw - 1 + (u < 0 ? j[0] : j[1]) * (0.5 + 0.5 * Math.abs(w) / hh), ew = hh - 1 + (w < 0 ? j[2] : j[3]);
        const inU = eu - Math.abs(u), inW = ew - Math.abs(w);
        if (inU < -1.5 || inW < -1.5) continue;
        paint(R + f.x + x, R + f.y + y, u, w, Math.min(inU, inW));
      }
    };
    const FALLOW = season === 3 ? [hexc('#7a7f55'), hexc('#717648')] : [hexc('#8c9455'), hexc('#838b4e')];
    for (const f of L.fields) {
      const tone = T3[(hash(f.salt, 5) * 3) | 0];
      strip(f, (px, py, u, w, inside) => {
        if (inside < 0.5) { put(px, py, HG[(hash(px, py, 7) * 3) | 0]); return; }                  // the hedge
        if (f.fallow) { put(px, py, FALLOW[hash(px >> 1, py >> 1, 14) > 0.5 ? 0 : 1]); if (hash(px, py, 15) > 0.97) put(px, py, FL, 0.5); return; }
        const row = ((Math.round(u + 100) % 3) + 3) % 3;
        put(px, py, tone);
        if (row === 0) put(px, py, ROW, 0.55);                                                    // the furrow between rows
        else if (row === 1 && season === 2) put(px, py, HI, 0.35);                                // ripe heads catch the light
        if (hash(px, py, 9) > 0.95) put(px, py, FL, 0.7);
        if (inside < 2) put(px + 1, py + 1, [40, 34, 20], 0.25);                                  // the hedge's shade on the crop
      });
      if (hash(f.salt, 6) > 0.6) { const bx = R + f.x + (hash(f.salt, 10) - 0.5) * f.w, by = R + f.y - f.h / 2; for (let yy = -2; yy <= 2; yy++) for (let xx = -2; xx <= 2; xx++) if (xx * xx + yy * yy <= 4) put(bx + xx, by + yy, HG[xx + yy < 0 ? 2 : 3]); }
    }
    const WALL = [hexc('#a7a294'), hexc('#8b877a')], TURF = season === 3 ? [hexc('#7d8a58'), hexc('#74804f')] : [hexc('#7f9a4c'), hexc('#76914a')];
    const WOOL = [hexc('#ece6d4'), hexc('#ece6d4'), hexc('#8a6a48'), hexc('#3e3630')];
    for (const p of L.pastures) {
      strip(p, (px, py, u, w, inside) => {
        if (inside < 1) { put(px, py, WALL[hash(px, py, 11) > 0.5 ? 0 : 1]); return; }
        put(px, py, TURF[hash(px >> 1, py >> 1, 12) > 0.5 ? 0 : 1]);
        if (hash(px, py, 13) > 0.985) put(px, py, [214, 206, 120]);                               // a few flowers
      });
      for (let s2 = 0; s2 < 5; s2++) { const sx = R + p.x + (hash(p.salt, 20 + s2) - 0.5) * (p.w - 8), sy = R + p.y + (hash(p.salt, 30 + s2) - 0.5) * (p.h - 8), col = WOOL[(hash(p.salt, 40 + s2) * 4) | 0];
        put(sx, sy, col); put(sx + 1, sy, col); put(sx, sy - 1, col); put(sx + 1, sy - 1, col); put(sx + 2, sy - 1, [40, 34, 26]); }
    }
    // a worn green among the homes
    const gr = 6 + Math.sqrt(L.n) * 4;
    for (let y = -gr; y <= gr; y++) for (let x = -gr; x <= gr; x++) { const q = Math.hypot(x, y) / gr; if (q < 1) put(R + x, R + y, [128, 110, 72], 0.3 * (1 - q * q)); }
    x2.putImageData(img, 0, 0);
    return c;
  }
  function dropVillage(id) {
    const V = vills.get(id); if (!V) return;
    root.remove(V.group); root.remove(V.land); V.blocks && V.blocks.root.parent && V.blocks.root.parent.remove(V.blocks.root);
    for (const m of V.smokes) cards.splice(cards.indexOf(m), 1);
    vills.delete(id);
  }
  function buildVillage(v, season) {
    const L = layoutOf(v);
    const group = new THREE.Group(); root.add(group);
    const [dx, dy] = toData(v.x + 0.5, v.y + 0.5);
    group.position.set(dx, wy(dy), 0);
    const gc = groundCanvas(L, season);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(L.R * 2, L.R * 2), new THREE.MeshBasicMaterial({ map: tex(gc), transparent: true, depthTest: false, depthWrite: false }));
    ground.material.map.colorSpace = landMat.map.colorSpace;
    if (v.dim) ground.material.opacity = 0.5;   // in the fog, faded as the land under it
    ground.renderOrder = -7; ground.frustumCulled = false;
    const land = new THREE.Group(); land.position.copy(group.position); land.add(ground); root.add(land);
    land.scale.set(L.fs, L.fs, 1);   // the fields grow with the view, as the homes do
    const blocks = makeBlocks(THREE, group, wy, m => patch(m, 'thing'), { group: true, atlasH: 512 });
    const items = L.items.slice();
    if (L.boats) {
      const [bx, by, d] = L.boats, u = Math.max(1, d - 0.6) / d;
      for (let j = 0; j < 2; j++) items.push({ shape: 'hull', x: bx * u * k + j * 10 - 5, y: N * TILE + by * u * k + j * 7, rot: Math.atan2(by, bx) + j * 0.4 });
    }
    blocks.set(items);
    const smokes = [];
    if (!v.k.dead) for (let j = 0; j < Math.min(3, 1 + (L.n / 8 | 0)); j++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ map: smokeTex, transparent: true, depthWrite: false }));
      m.renderOrder = 7; m.frustumCulled = false; group.add(m);
      const it = L.items[(j * 5) % Math.max(1, L.items.length)];
      m.userData = { x: it ? it.x : 0, y: it ? it.y - N * TILE : 0, j };
      smokes.push(m); cards.push(m);
    }
    return { group, land, blocks, smokes, L, x: v.x, y: v.y };
  }

  // --- labels (HTML over the map): names, and how old our word of each place is ---
  const labels = document.createElement('div');
  labels.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;overflow:hidden;font-family:Georgia,serif;';
  view.append(labels);
  const labelEls = new Map();
  function labelFor(id) {
    if (labelEls.has(id)) return labelEls.get(id);
    const e = document.createElement('div');
    e.style.cssText = 'position:absolute;transform:translate(-50%,0);text-align:center;white-space:nowrap;color:#3b2a18;text-shadow:1px 0 0 #efe5cc,-1px 0 0 #efe5cc,0 1px 0 #efe5cc,0 -1px 0 #efe5cc,1px 1px 0 #efe5cc,-1px -1px 0 #efe5cc,1px -1px 0 #efe5cc,-1px 1px 0 #efe5cc;font-size:14px;line-height:1.15;';
    labels.append(e); labelEls.set(id, e); return e;
  }

  // --- folk on the move ---
  const walkerTex = (() => {   // a walker side-on with a pack (the scout carries a staff and a red hood)
    const mk = scout => {
      const c = document.createElement('canvas'); c.width = 8; c.height = 12; const x2 = c.getContext('2d');
      const p = (x, y, w, h, col) => { x2.fillStyle = col; x2.fillRect(x, y, w, h); };
      p(3, 1, 2, 2, '#c9a07a'); p(2, 0, 4, 1, scout ? '#8e2a20' : '#5a4630'); p(2, 3, 4, 5, scout ? '#8e2a20' : '#6e5a3a');
      if (!scout) p(5, 3, 2, 4, '#9a7a4a'); p(2, 8, 1, 4, '#3b2a18'); p(5, 8, 1, 4, '#3b2a18');
      if (scout) p(7, 0, 1, 12, '#5a4026');
      return tex(c);
    };
    return { folk: mk(false), scout: mk(true) };
  })();
  const movers = [];
  const ptsCache = new Map();
  const placeKey = p => p.site != null ? 's' + p.site : 'p' + p.spare;
  function ptsBetween(A, B) {   // region points from place A to place B, or null
    const key = placeKey(A) + '>' + placeKey(B);
    if (ptsCache.has(key)) return ptsCache.get(key);
    let pts = null;
    if (A.site != null && B.site != null) { const w = A.site !== B.site && wayBetween(g, A.site, B.site); pts = w ? w.pts : null; }
    else {
      const [S, O, back] = A.spare != null ? [A, B, false] : [B, A, true];
      const hit = (spareWays(g, S.spare) || []).find(q => (O.site != null && q.to.site === O.site) || (O.spare != null && q.to.spare === O.spare));
      pts = hit ? (back ? hit.pts.slice().reverse() : hit.pts) : null;
    }
    ptsCache.set(key, pts); return pts;
  }
  const at = v => v.site != null ? { site: v.site } : { spare: v.spare };
  function along(pts, f) {   // the point a fraction f along a line of region points
    let len = 0; const seg = [];
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); len += d; }
    let t = Math.max(0, Math.min(1, f)) * len;
    for (let i = 0; i < seg.length; i++) { if (t <= seg[i] || i === seg.length - 1) { const u = seg[i] ? Math.min(1, t / seg[i]) : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u, pts[i + 1][0] - pts[i][0]]; } t -= seg[i]; }
    return [pts[0][0], pts[0][1], 0];
  }
  function moversNow(state) {
    const out = [], byId = new Map((state.neighbours || []).map(n => [n.id, n])), home = { site: world.site };
    const yS = state.year * 4 + state.season;
    // carriers between villages, on the road home in the season after the summer they dealt
    if (state.season === 2) for (const V of state.neighbours || []) for (const d of V.dealt || []) {
      if (d.year !== state.year) continue; const P = byId.get(d.with); if (!P) continue;
      const pts = ptsBetween(at(V), at(P)); if (pts) out.push({ pts, sea: !!(V.links || []).find(l => l.id === P.id && l.by === 'sea'), n: 2, key: 'd' + V.id + '-' + P.id });
    }
    // our own carriers, to every village a run goes to
    const T = state.trade;
    if (T && T.open) for (const r of T.runs || []) { const P = byId.get(r.to); if (!P || P.dead) continue; const pts = ptsBetween(home, at(P)); if (pts) out.push({ pts, sea: P.way === 'sea', n: 2, key: 'r' + r.id }); }
    // daughter parties walking out the season after they set off
    for (const V of state.neighbours || []) if (V.founded && yS - (V.founded.year * 4 + 3) <= 1 && yS >= V.founded.year * 4 + 3) {
      const F = byId.get(V.founded.from); if (!F) continue; const pts = ptsBetween(at(F), at(V)); if (pts) out.push({ pts, sea: false, n: 5, key: 'f' + V.id, oneWay: true });
    }
    // our own founding parties, on their way this season
    for (const [i, p] of (state.parties || []).entries()) { const pts = ptsBetween(home, p.to); if (pts) out.push({ pts, sea: p.by === 'sea', n: p.by === 'sea' ? 1 : 5, key: 'rp' + i, oneWay: true }); }
    // our scouts
    for (const sc of (K.scoutsOut ? K.scoutsOut(state) : [])) if (sc.pts && sc.pts.length > 1) out.push({ pts: sc.pts, sea: false, n: 1, scout: true, key: 'sc' + sc.x + ',' + sc.y });
    return out;
  }
  function setMovers(list) {
    for (const m of movers) { for (const c of m.meshes) { root.remove(c); const i = cards.indexOf(c); if (i >= 0) cards.splice(i, 1); } }
    movers.length = 0;
    for (const mv of list) {
      const meshes = [];
      for (let j = 0; j < mv.n; j++) {
        const sea = mv.sea, geo = sea ? new THREE.PlaneGeometry(52, 24) : new THREE.PlaneGeometry(16, 24).translate(0, 12, 0);
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: sea ? boatTex : mv.scout ? walkerTex.scout : walkerTex.folk, transparent: true, alphaTest: 0.5, depthWrite: false }));
        m.renderOrder = 8; m.frustumCulled = false; root.add(m); meshes.push(m); if (!sea) cards.push(m);
      }
      movers.push({ ...mv, meshes });
    }
  }

  // --- each frame ---
  let shown = [], lastKey = '', moverKey = '', scaleUp = 1, ring = 1, seasonWas = -1, freeKey = '', freeShown = [];
  function update(state, f) {
    const { t, phase, scale, homeFit, camera, project, region } = f;
    if (!fineMade && region && !o.revamp) {   // ?revamp=1 draws the land round home itself (revamp.js)
      fineMade = true; makeFine(); }
    // what is shown: every village we know (and still stands as we know it); rebuilt when that changes
    allPos = (state.neighbours || []).map(nb => ({ id: nb.id, x: nb.x, y: nb.y }));
    const list = [], mask0 = K.seenMask ? K.seenMask(state) : null;
    for (const nb of state.neighbours || []) {
      const kn = known(state, nb); if (!kn) continue;
      list.push({ nb, k: kn, x: nb.x, y: nb.y, dim: !!(mask0 && !mask0[nb.y * RW + nb.x]) });
    }
    const rev = K.knownRev ? K.knownRev(state) : 0;
    scaleUp = Math.max(1, Math.min(12, homeFit / scale));
    ring = Math.min(5, Math.round((1 + (scaleUp - 1) * 0.6) * 2) / 2);   // the homes' scale: they grow less than the view draws back
    const key = rev + '|' + ring + '|' + state.season + '|' + list.map(v => v.nb.id + ':' + (v.k.dead ? 'x' : Math.round((v.k.folk || 0) / 5) + '.' + Math.round(v.k.acres || 0) + '.' + Math.round((v.k.flock || 0) / 10))).join(',');
    if (key !== lastKey) {
      lastKey = key;
      const fk = rev + '|' + (K.seenMask ? 1 : 0);
      if (fk !== fogKey) { fogKey = fk; drawFog(state); }
      const bk = rev + '|' + list.filter(v => !v.k.dead).map(v => v.nb.id + (v.nb.daughter ? 'd' : '')).join(',');
      if (bk !== borKey) { borKey = bk; drawBorders(state, list); }
      const want = new Map(list.map(v => [v.nb.id, v]));
      for (const id of [...vills.keys()]) { const V = vills.get(id), v = want.get(id); if (!v || V.key !== villKey(v, state.season)) dropVillage(id); }
      for (const v of list) if (!vills.has(v.nb.id)) { const V = buildVillage(v, state.season); V.key = villKey(v, state.season); V.v = v; vills.set(v.nb.id, V); }
      shown = list;
    }
    const mk = state.year + '|' + state.season + '|' + rev + '|' + ((state.trade && state.trade.runs) || []).map(r => r.id).join(',') + '|' + (state.parties || []).length;
    if (mk !== moverKey) { moverKey = mk; setMovers(moversNow(state)); }
    const tk = rev + '|' + (K.seenMask ? 1 : 0) + '|' + list.length;
    if (tk !== treeKey && scaleUp > 1.5 && scaleUp < 3) { treeKey = tk; buildTrees(state); }
    for (const m of treeMeshes) m.visible = scaleUp > 1.5 && scaleUp < 3;
    // villages grow as the view draws back, so they stay seen; true size from the whole home map in
    for (const V of vills.values()) V.group.scale.set(ring, ring, ring);
    // smoke rises from the homes; walkers go out along their way and come back
    for (const V of vills.values()) for (const m of V.smokes) {
      const fr = (t * 0.3 + m.userData.j / 3) % 1;
      m.position.set(m.userData.x + fr * 6, wy(N * TILE + m.userData.y) - wy(N * TILE) + 4 + fr * 18, 4 + fr * 18);
      m.scale.setScalar(0.6 + fr); m.material.opacity = (1 - fr) * 0.9;
    }
    const mask = K.seenMask ? K.seenMask(state) : null;
    for (const mv of movers) mv.meshes.forEach((m, j) => {
      let fr = mv.oneWay ? phase : phase < 0.5 ? phase * 2 : 2 - phase * 2;
      fr = Math.max(0, Math.min(1, fr - j * 0.012 * (mv.oneWay ? 1 : 0)));
      const [rx, ry, dx] = along(mv.pts, fr), [x, y] = toData(rx + 0.5, ry + 0.5);
      m.position.set(x + j * 6 * scaleUp * (mv.sea ? 0 : 1), wy(y) + (mv.sea ? Math.sin(t * 1.3 + j) * 0.6 : 0), mv.sea ? 0.5 : 0);
      m.scale.set(scaleUp * ((dx < 0) !== (mv.oneWay ? false : phase >= 0.5) && !mv.sea ? -1 : 1), scaleUp, scaleUp);
      if (mv.sea) m.rotation.z = -Math.atan2(0, dx || 1);
      // others' folk on the move are seen only on land we know
      m.visible = mv.key[0] === 'r' || mv.key[0] === 's' || !mask || !!mask[Math.floor(ry) * RW + Math.floor(rx)];
    });
    for (const c of cards) c.quaternion.copy(camera.quaternion);
    for (const m of movers) for (const c of m.meshes) if (m.sea) c.quaternion.set(0, 0, 0, 1);
    // labels: in the region view only
    const on = region;
    labels.style.display = on ? 'block' : 'none';
    const seenIds = new Set();
    if (on) {
      // names that would run into one already placed are left off (home first, then the live, then the bigger)
      const placed = [], far = scaleUp >= 8;
      const [hx0, hy0] = project(N * TILE / 2, N * TILE / 2); placed.push([hx0 - 40, hy0 + 14, hx0 + 40, hy0 + 34]);
      const order = shown.slice().sort((a, b) => (b.k.live - a.k.live) || ((b.k.folk || 0) - (a.k.folk || 0)));
      for (const v of order) {
        const [dx, dy] = toData(v.x + 0.5, v.y + 0.5), [sx, sy] = project(dx, dy);
        if (sx < -100 || sy < -60 || sx > view.clientWidth + 100 || sy > view.clientHeight + 60) continue;
        const ty = sy + 10 + 30 * Math.min(1, scaleUp / 3), w = 8 * v.k.name.length + 10, box = [sx - w / 2, ty, sx + w / 2, ty + (far ? 18 : 34)];
        if (placed.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        placed.push(box);
        const e = labelFor(v.nb.id); seenIds.add(v.nb.id);
        const old = !far && !v.k.live && HOW[v.k.how] ? HOW[v.k.how](v.k.year) : '';
        const html = `<b style="font-weight:${v.k.live ? 'bold' : 'normal'}">${v.k.dead ? 'Ruins of ' + v.k.name : v.k.name}</b>${old ? `<br><i style="font-size:11px;color:#5d4630;opacity:0.75">${old.replace(/\.$/, '')}</i>` : ''}`;
        if (e.dataset.h !== html) { e.innerHTML = html; e.dataset.h = html; }
        e.style.left = sx + 'px'; e.style.top = ty + 'px'; e.style.display = 'block';
      }
      // empty places on land we know: where a party of ours could found a village
      const fk = rev + '|' + (state.neighbours || []).length + '|' + (state.parties || []).length;
      if (fk !== freeKey) { freeKey = fk; const m = K.seenMask ? K.seenMask(state) : null; freeShown = D.freeKnown ? D.freeKnown(state, world, m) : []; }
      for (const c of freeShown) {
        const [dx, dy] = toData(c.p.x + 0.5, c.p.y + 0.5), [sx, sy] = project(dx, dy);
        if (sx < -100 || sy < -60 || sx > view.clientWidth + 100 || sy > view.clientHeight + 60) continue;
        const box = [sx - 50, sy - 8, sx + 50, sy + 26];
        if (placed.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        placed.push(box);
        const id = 'free' + c.key, e = labelFor(id); seenIds.add(id);
        const html = `<span style="font-size:12px;color:#5d4630">&#9675; <i>${c.p.name}</i></span>${far ? '' : '<br><i style="font-size:10px;color:#5d4630;opacity:0.75">open land</i>'}`;
        if (e.dataset.h !== html) { e.innerHTML = html; e.dataset.h = html; }
        e.style.left = sx + 'px'; e.style.top = (sy - 6) + 'px'; e.style.display = 'block';
      }
      const [hx, hy] = project(N * TILE / 2, N * TILE / 2), e = labelFor('home'); seenIds.add('home');
      const html = `<b style="color:#7a1f1a;font-size:15px">${s.name}</b>`;
      if (e.dataset.h !== html) { e.innerHTML = html; e.dataset.h = html; }
      e.style.left = hx + 'px'; e.style.top = (hy + 20) + 'px'; e.style.display = 'block';
    }
    for (const [id, e] of labelEls) if (!seenIds.has(id)) e.style.display = 'none';
  }
  const villKey = (v, season) => season + '|' + ring + '|' + (v.dim ? 'd' : '') + (v.k.dead ? 'x' : Math.round((v.k.folk || 0) / 5) + '.' + Math.round(v.k.acres || 0) + '.' + Math.round((v.k.flock || 0) / 10) + '.' + v.k.kind + '.' + !!v.k.fishing);

  // --- a tap on the region: a village we know, the fog (send a scout), or the land ---
  function pick(state, x, y, unitsPerPx) {
    const [rx, ry] = toRegion(x, y);
    let best = null, bd = Infinity;
    for (const v of shown) {
      const [dx, dy] = toData(v.x + 0.5, v.y + 0.5), d = Math.hypot(dx - x, dy - y);
      const R = Math.max(70 * scaleUp, 18 * unitsPerPx);
      if (d < R && d < bd) { bd = d; best = v; }
    }
    if (best) return { village: best.nb, id: best.nb.id, words: villageWords(state, best.nb, best.k) };
    const ix = Math.floor(rx), iy = Math.floor(ry);
    if (ix < 0 || iy < 0 || ix >= RW || iy >= RH) return null;
    const mask = K.seenMask ? K.seenMask(state) : null;
    if (mask && !mask[iy * RW + ix]) return { fog: { x: ix, y: iy } };
    const free = D.placeNear(state, world, rx, ry);
    if (free && !free.ruin && (!mask || mask[free.p.y * RW + free.p.x])) return { place: free.P, words: [free.p.name, 'Open land with no one on it. Good ground for a village.'] };
    return { land: { x: ix, y: iy }, words: landWords(state, ix, iy) };
  }
  function villageWords(state, nb, kn) {
    if (kn.dead) return [`Ruins of ${kn.name}`, `No smoke rises here. ${kn.live ? '' : HOW[kn.how] ? HOW[kn.how](kn.year) : ''}`.trim()];
    const bits = [`${KIND_FOLK[kn.kind] || 'Folk'}, about ${kn.folk >= 20 ? Math.round(kn.folk / 10) * 10 : kn.folk} folk${kn.live ? ', ' + trendOf(nb) : ''}.`];
    if (nb.daughter) bits.unshift(`Our daughter village, founded in year ${nb.daughter.year}. The bond is ${D.bondWord(nb.daughter.bond)}; its order: ${D.ORDER_WORDS[nb.daughter.order].toLowerCase()}. Orders on the Folk tab.`);
    else if (nb.brokeAway) bits.unshift(`Founded by us in year ${nb.brokeAway.founded}; went its own way in year ${nb.brokeAway.year}.`);
    const ps = kn.live ? plentyShort(nb) : kn.plenty && kn.short ? kn : null;
    if (ps) {
      const pl = ps.plenty.map(q => GOOD_NAMES[q] || q), sh = ps.short.map(q => GOOD_NAMES[q] || q);
      if (pl.length) bits.push(`Plenty of ${list(pl)}.`);
      if (sh.length) bits.push(`Short of ${list(sh)}.`);
    }
    if (!nb.far && nb.days != null) bits.push(`${wayWords(nb)[0].toUpperCase()}${wayWords(nb).slice(1)} from us.`);
    else bits.push('No way from us within two weeks.');
    if (kn.live) {
      const fed = (nb.helped && nb.helped[0]) || 0, ref = (nb.refused && nb.refused[0]) || 0;
      const why = fed ? `: we fed them in ${fed === 1 ? 'a hunger year' : num(fed) + ' hunger years'}` : ref ? `: we turned them away ${ref === 1 ? 'once' : num(ref) + ' times'}` : '';
      bits.push(`${bearingWord(nb.bearing || 0)[0].toUpperCase()}${bearingWord(nb.bearing || 0).slice(1)} to us${why}.`);
    } else if (HOW[kn.how]) bits.push(HOW[kn.how](kn.year));
    return [kn.name, bits.join(' ')];
  }
  const TERR = { [T.SEA]: 'The open sea', [T.LAKE]: 'A lake', [T.SAND]: 'Sandy shore', [T.BOG]: 'Bog', [T.MOOR]: 'Moor', [T.HIGH]: 'High hills' };
  function landWords(state, x, y) {
    const i = y * RW + x, t = g.terrain[i];
    let title = TERR[t] || (g.forest[i] ? 'Woodland' : g.fert[i] > 0.7 ? 'Good land' : 'Open land');
    let line = t === T.SEA ? 'Grey water to the edge of sight.' : t === T.LAKE ? 'Still water.' : t === T.BOG ? 'Wet ground, rushes and pools.' : t === T.MOOR ? 'Rough grazing.' : t === T.HIGH ? 'Bare heights.' : g.forest[i] ? 'Standing timber.' : g.fert[i] > 0.7 ? 'Deep soil. It would bear well.' : 'Grass and scrub.';
    if (g.river[i]) { title = 'River'; line = 'Running water.'; }
    const dep = K.depositsSeen ? K.depositsSeen(state, world).find(d => Math.abs(d.x - x) <= 1 && Math.abs(d.y - y) <= 1) : null;
    if (dep) line += ` ${{ stone: 'Good stone here.', clay: 'Clay in the banks.', copper: 'Green-stained rock: copper, maybe.', bogiron: 'Bog iron in the wet ground.', ironrock: 'Red-streaked stone: iron.', peat: 'Peat under the heather.', salt: 'Salt pans by the shore.' }[dep.kind] || ''}`;
    return [title, line];
  }

  return { toData, toRegion, bounds, update, pick, movers: () => movers.map(m => ({ key: m.key, x: m.meshes[0].position.x, y: wy(0) - m.meshes[0].position.y })), show: v => { root.visible = v; }, labels };
}
