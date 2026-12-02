// The seamless world (Dustin 2026-12-02): the living villages round home drawn at home-map detail where the view
// is, so the player can pan from home across the land and watch a daughter or a neighbour live.
// Each village nearby is a patch: its own land as a home map (look.js visitWorld), laid out from its rough
// numbers as a visit is (syncLook), drawn with the home map's own art at half the pixels (32 a tile), clipped to
// the ground nearer it than any other village and off the home map, and placed where it lies on the region.
// At most MAX patches stand at once (nearest the view first), built one a frame, dropped when far; a patch is
// laid out again each season (its new fields and cottages), its fields redrawn for the season.
// Only home runs the full sim; fogged villages (not live) are never drawn this close.
import { visitWorld, syncLook } from './look.js';
import { drawGround, drawFields, drawWorks, toTexture } from './art.js';
import { drawTreeIso } from './isoart.js';
import { makeBlocks, cottageKind, hutKind, bodiesOf, windmillTower, snapTurn } from './blocks.js';
import { HOUSE_SIZES } from './world.js';
import { settlementPaths, footprint } from './tracks.js';
import { plantedTiles, FARM_CORE } from './sim.js';
import { THATCHED } from './art.js';
import { SCALE } from './homeland.js';
import { W as RW } from './region/gen.js';

export const MAX = 9;           // patches standing at once (Dustin's pick: home plus 8 about it, the home map being one)
const PR = 1.5;                 // canvas px a world px in a patch (the home map has 4): 24 px a tile, to keep memory down
const RP = 48;                  // a patch reaches this many home tiles from its village at most
const LOAD = 1.6, DROP = 2.6;   // in home maps from the view's middle: build within LOAD, drop past DROP

export function makePatches(THREE, scene, o) {
  const { seed, g, toData, wy, patch, SIZE, N, TILE, home } = o;
  const patches = new Map();   // id -> patch
  const worlds = new Map();    // id -> its land (kept while the patch stands)
  const treeArt = [0, 1, 2, 3].map(v => { const c = drawTreeIso(v, 1); return { c, t: toTexture(c) }; });
  let seasonWas = -1, lastMs = 0, mesh_bytes = 0;

  // where village nb's home-map point (x, y) lies in the home's data units
  const offOf = nb => { const [x, y] = toData(nb.x + 0.5, nb.y + 0.5); return [x - SIZE / 2, y - SIZE / 2]; };
  // a village we see now: live (near home, traded with, ours), or standing on land we have seen; never in the fog
  const usable = (state, nb, mask) => !nb.dead && nb.id !== 0 && (nb.site != null || nb.spare != null)
    && (!state.known || !!(state.known.live && state.known.live[nb.id]) || !!(mask && mask[nb.y * RW + nb.x]));

  // which of the patch's tiles it draws: within RP, nearer it than any other village or home, off the home map
  function maskOf(state, nb) {
    const [ox, oy] = offOf(nb), others = [[home.x, home.y], ...(state.neighbours || []).filter(q => q !== nb && !q.dead).map(q => [q.x, q.y])];
    const keep = new Uint8Array(N * N);
    let x0 = N, y0 = N, x1 = -1, y1 = -1;
    for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
      const d = Math.hypot(tx + 0.5 - N / 2, ty + 0.5 - N / 2);
      if (d > RP) continue;
      const hx = (tx + 0.5) * TILE + ox, hy = (ty + 0.5) * TILE + oy;
      if (hx > -TILE && hx < SIZE + TILE && hy > -TILE && hy < SIZE + TILE) continue;   // the home map draws its own
      const rx = nb.x + 0.5 + (tx + 0.5 - N / 2) / SCALE, ry = nb.y + 0.5 + (ty + 0.5 - N / 2) / SCALE;
      const mine = Math.hypot(rx - nb.x - 0.5, ry - nb.y - 0.5);
      if (others.some(([x, y]) => Math.hypot(rx - x - 0.5, ry - y - 0.5) < mine)) continue;
      keep[ty * N + tx] = 1;
      if (tx < x0) x0 = tx; if (ty < y0) y0 = ty; if (tx > x1) x1 = tx; if (ty > y1) y1 = ty;
    }
    return x1 < 0 ? null : { keep, x0, y0, x1, y1 };
  }

  // a layer (ground, or fields and works) cut to the mask, at PR a world px
  function cut(srcs, M) {
    const bw = M.x1 - M.x0 + 1, bh = M.y1 - M.y0 + 1;
    const c = document.createElement('canvas'); c.width = bw * TILE * PR; c.height = bh * TILE * PR;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = true;
    for (const s of srcs) {
      const k = s.width / SIZE;
      x.drawImage(s, M.x0 * TILE * k, M.y0 * TILE * k, bw * TILE * k, bh * TILE * k, 0, 0, c.width, c.height);
    }
    // the mask, a tile a px, blown up smooth so the edge fades over a tile
    const m = document.createElement('canvas'); m.width = bw + 2; m.height = bh + 2;
    const mx = m.getContext('2d'), id = mx.createImageData(bw + 2, bh + 2);
    for (let ty = 0; ty < bh; ty++) for (let tx = 0; tx < bw; tx++) if (M.keep[(ty + M.y0) * N + tx + M.x0]) id.data[((ty + 1) * (bw + 2) + tx + 1) * 4 + 3] = 255;
    mx.putImageData(id, 0, 0);
    x.globalCompositeOperation = 'destination-in';
    x.drawImage(m, 1, 1, bw, bh, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'source-over';
    return c;
  }
  const free = cv => { cv.width = cv.height = 0; };
  function plane(c, M, order) {
    const bw = (M.x1 - M.x0 + 1) * TILE, bh = (M.y1 - M.y0 + 1) * TILE;
    const tex = toTexture(c); tex.userData.bytes = c.width * c.height * 4 * 4 / 3; mesh_bytes += tex.userData.bytes;
    tex.onUpdate = () => { tex.onUpdate = null; free(c); };   // once on the GPU the canvas goes
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), patch(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }), 'ground'));
    mesh.position.set(M.x0 * TILE + bw / 2, wy(M.y0 * TILE + bh / 2), 0);
    mesh.renderOrder = order; mesh.frustumCulled = false;
    return mesh;
  }
  function dropMesh(P, m) { if (!m) return; const im = m.material.map.userData; mesh_bytes -= im.bytes || 0; P.group.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }

  // what stands: the cottages (the first village's slots nearest the plaza, then the homes grown since), the works'
  // buildings and a mill, as blocks; trees where nothing is put
  function standing(P, state, world) {
    const st = state.settlements[0], T = world.TILE, keep = P.M.keep;
    const inMask = (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx >= 0 && ty >= 0 && tx < N && ty < N && keep[ty * N + tx]; };
    const taken = plantedTiles(st);
    for (const w of [...(st.works || []), ...(st.buildings || [])]) for (const j of footprint(world, w)) taken.add(j);
    const items = [], spots = [];
    if (state.start === 'farm' && st.kind === 'village') {
      const n = Math.round(st.houses * 3);
      const rank = world.objects.filter(q => q.type === 'house').sort((a, b) => Math.hypot(a.x - world.village.x, a.y - world.village.y) - Math.hypot(b.x - world.village.x, b.y - world.village.y));
      const core = rank.slice(0, Math.min(FARM_CORE, Math.max(2, st.houses || 0))).filter(q => !taken.has(Math.floor(q.y / T) * N + Math.floor(q.x / T))).slice(0, n);
      for (const q of core) { const [L, D] = HOUSE_SIZES[q.variant] || [q.size, Math.round(q.size * 0.75)]; items.push({ x: q.x, y: q.y, rot: snapTurn(q.rot || 0), kind: cottageKind(L, D, q.tint, THATCHED(q.variant)) }); spots.push(q); }
      for (const h of (st.homes || []).slice(0, Math.max(0, n - FARM_CORE))) { items.push({ x: h.x, y: h.y, rot: snapTurn(h.rot || 0), kind: cottageKind(...HOUSE_SIZES[h.v], h.t, THATCHED(h.v)) }); spots.push(h); }
    } else {
      // a hamlet's huts round its hearth
      const n = Math.min(24, Math.max(2, st.houses || 2));
      for (let k = 0; k < n; k++) {
        const a = k * 2.4, r = 14 + 5 * Math.sqrt(k), x = st.x + Math.cos(a) * r, y = st.y + Math.sin(a) * r * 0.8;
        if (taken.has(Math.floor(y / T) * N + Math.floor(x / T))) continue;
        items.push({ x, y, rot: 0, kind: hutKind(k % 4) }); spots.push({ x, y });
      }
    }
    for (const b of st.buildings || []) items.push(...bodiesOf(b, world));
    const mill = world.objects.find(q => q.type === 'windmill');
    if (mill && state.start === 'farm') items.push(...windmillTower(mill.x, mill.y));
    P.blocks.set(items.filter(it => inMask(it.x, it.y)));
    // trees
    for (const m of P.trees) { P.group.remove(m); m.geometry.dispose(); m.material.dispose(); }
    P.trees = [];
    const felled = st.felled || {}, byKind = [[], [], [], []];
    for (const t of world.objects) {
      if (t.type !== 'tree' || t.onDeposit || !inMask(t.x, t.y)) continue;
      const j = Math.floor(t.y / T) * N + Math.floor(t.x / T);
      if (j in felled || taken.has(j) || spots.some(h => Math.abs(h.x - t.x) < 12 && Math.abs(h.y - t.y) < 12)) continue;
      byKind[t.variant & 3].push(t);
    }
    const R = Math.SQRT1_2, UP = 1 / Math.cos(Math.PI / 6), m4 = new THREE.Matrix4();
    byKind.forEach((list, v) => {
      if (!list.length) return;
      const c = treeArt[v].c, w = c.w, h = c.h, geo = new THREE.PlaneGeometry(w, h).translate(0, h / 2 - (c.footY || 0), 0);
      const mat = patch(new THREE.MeshBasicMaterial({ map: treeArt[v].t, transparent: true, alphaTest: 0.5, depthWrite: true }), 'tree');
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, k) => { m4.set(R, 0, R, t.x, R, 0, -R, wy(t.y), 0, UP, 0, 0, 0, 0, 0, 1); mesh.setMatrixAt(k, m4); });
      mesh.renderOrder = 4; mesh.frustumCulled = false; P.group.add(mesh); P.trees.push(mesh);
    });
  }

  const keyOf = (state, nb) => [Math.round((nb.acres || 0)), Math.round((nb.flock || 0) / 8), nb.houses || 0, Math.round(nb.bands.reduce((a, b) => a + b, 0) / 20)].join('.');
  // lay out (again) and draw patch P; `ground` false keeps the ground layer as it was
  function draw(P, state, groundToo) {
    const nb = P.nb, world = worlds.get(nb.id);
    const look = syncLook(state, nb, world), st = look.settlements[0];
    const farm = look.start === 'farm' && st.kind === 'village';
    const tk = (st.tracks || []).map(t => t.id + ':' + t.pts.length).join(',') + '|' + (st.homes || []).length;
    if (groundToo || tk !== P.trackKey) {
      P.trackKey = tk;
      const gc = drawGround(world, { iso: true, town: farm, paths: farm ? [] : settlementPaths(world, st), tracks: st.tracks || [], foot: [], bent: new Map() });
      dropMesh(P, P.ground); P.ground = plane(cut([gc], P.M), P.M, -1); P.group.add(P.ground);
      free(gc);
    }
    const fc = drawFields(world, st.plots, state.season, null, null, st.coppices, st.pastures, { iso: true });
    const wc = drawWorks(world, st, state.year, undefined, { iso: true });
    dropMesh(P, P.fields); P.fields = plane(cut([fc, wc], P.M), P.M, -0.9); P.group.add(P.fields);
    free(fc); free(wc);
    // the land's painted terrain is kept on the world for later draws (a full-size canvas): let it go
    for (const k of ['_terrain', '_groundBase', '_depBase']) if (world[k]) { if (world[k].width) free(world[k]); delete world[k]; }
    standing(P, look, world);
    P.key = keyOf(state, nb); P.season = state.season; P.year = state.year;
  }
  function build(state, nb) {
    if (!worlds.has(nb.id)) worlds.set(nb.id, visitWorld(seed, nb));
    const M = maskOf(state, nb);
    if (!M) return null;
    const group = new THREE.Group(), [ox, oy] = offOf(nb);
    group.position.set(ox, -oy, 0);
    scene.add(group);
    const P = { nb, M, group, trees: [], ground: null, fields: null, blocks: makeBlocks(THREE, group, wy, m => patch(m, 'thing'), { group: true }) };
    draw(P, state, true);
    return P;
  }
  function drop(id) {
    const P = patches.get(id); if (!P) return;
    dropMesh(P, P.ground); dropMesh(P, P.fields);
    for (const m of P.trees) { m.geometry.dispose(); m.material.dispose(); }
    P.group.traverse(q => { if (q.geometry) q.geometry.dispose(); if (q.material && q.material.map) q.material.map.dispose(); if (q.material) q.material.dispose(); });
    scene.remove(P.group);
    patches.delete(id); worlds.delete(id);
  }

  // each frame: `on` when the view is close enough for village detail; (cx, cy) the view's middle in data units
  function update(state, f) {
    const { on, cx, cy } = f;
    for (const P of patches.values()) P.group.visible = on;
    if (!on) return;
    const mask = o.seenMask ? o.seenMask(state) : null;
    const near = (state.neighbours || []).filter(nb => usable(state, nb, mask)).map(nb => { const [ox, oy] = offOf(nb); return { nb, d: Math.hypot(ox + SIZE / 2 - cx, oy + SIZE / 2 - cy) / SIZE }; })
      .sort((a, b) => a.d - b.d);
    const want = new Set(near.filter(v => v.d < LOAD).slice(0, MAX).map(v => v.nb.id));
    for (const id of [...patches.keys()]) {
      const v = near.find(q => q.nb.id === id);
      if (!v || (v.d > DROP) || (!want.has(id) && patches.size > MAX)) drop(id);
    }
    // one piece of work a frame: a new patch nearest first, else a patch behind the season
    const todo = near.find(v => want.has(v.nb.id) && !patches.has(v.nb.id));
    if (todo && patches.size < MAX) { const t0 = performance.now(), P = build(state, todo.nb); lastMs = performance.now() - t0; if (P) patches.set(todo.nb.id, P); else want.delete(todo.nb.id); return; }
    if (state.season !== seasonWas) seasonWas = state.season;
    const stale = near.map(v => patches.get(v.nb.id)).find(P => P && (P.season !== state.season || P.year !== state.year));
    if (stale) { const t0 = performance.now(); draw(stale, state, false); lastMs = performance.now() - t0; }
  }
  return { update, ids: () => new Set(patches.keys()), count: () => patches.size, ms: () => lastMs, mb: () => Math.round(mesh_bytes / 1e6), drop: () => { for (const id of [...patches.keys()]) drop(id); } };
}
