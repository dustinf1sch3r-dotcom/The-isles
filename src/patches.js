// The seamless world (Dustin 2026-12-02): all the land round the view drawn as the home map is, so the player can
// pan from home across the land and watch a daughter or a neighbour live.
// The world is laid in squares the size of the home map, lined up with it (homeLand's { at } land: the same
// world-wide noise as every home map, so rivers and shores run on across the joins), each a home map with no
// village (world.js `wild`). On them each village we see stands as a patch: its own land (look.js visitWorld),
// laid out from its rough numbers as a visit is (syncLook), cut to a round of RV tiles that fades at its edge.
// Drawn with the home map's art at PR canvas px a world px; built one a frame, nearest first, dropped when far.
// Only home runs the full sim; land in the fog is never drawn this close.
import { visitWorld, syncLook } from './look.js';
import { drawGround, drawFields, drawWorks, toTexture, withRes } from './art.js';
import { drawTreeIso } from './isoart.js';
import { makeBlocks, cottageKind, hutKind, bodiesOf, windmillTower, snapTurn } from './blocks.js';
import { HOUSE_SIZES, generateWorld } from './world.js';
import { settlementPaths, footprint } from './tracks.js';
import { plantedTiles, FARM_CORE } from './sim.js';
import { THATCHED } from './art.js';
import { SCALE, homeLand } from './homeland.js';
import { W as RW } from './region/gen.js';

export const MAX = 8;           // squares of wild land standing at once (the home map is a ninth)
const MAXV = 6;                 // villages drawn close at once
const PR = 1.5;                 // canvas px a world px (the home map has 4): 24 px a tile, to keep memory down
const RV = 30;                  // a village's patch reaches this many home tiles from its middle, fading the last few
const STILL = 350, GAP = 600;   // ms the view stands still before a draw, and between draws
const LOAD = 1.25;              // in home maps from the view's middle: drawn within LOAD, dropped once past it

export function makePatches(THREE, scene, o) {
  const { seed, g, toData, wy, patch, SIZE, N, TILE, home } = o;
  const RS = N / SCALE;            // region tiles a square spans (20)
  const all = new Map();           // key -> entry (a square 'c:i,j' or a village 'v:id')
  const treeArt = [0, 1, 2, 3].map(v => { const c = drawTreeIso(v, 1); return { c, t: toTexture(c) }; });
  let lastMs = 0, bytes = 0, lastCx = 0, lastCy = 0, stillSince = 0, lastWork = 0;

  // an entry's middle in region tiles, and where its map's (0, 0) lies in the home's data units
  const offOf = c => { const [x, y] = toData(c.x + 0.5, c.y + 0.5); return [x - SIZE / 2, y - SIZE / 2]; };
  const usable = (state, nb, mask) => !nb.dead && nb.id !== 0 && (nb.site != null || nb.spare != null)
    && (!state.known || !!(state.known.live && state.known.live[nb.id]) || !!(mask && mask[nb.y * RW + nb.x]));

  // which tiles an entry draws: off the home map, on land we have seen; a village only its round
  function maskOf(E, mask) {
    const [ox, oy] = offOf(E.c), keep = new Uint8Array(N * N);
    let x0 = N, y0 = N, x1 = -1, y1 = -1;
    for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
      if (E.nb && Math.hypot(tx + 0.5 - N / 2, ty + 0.5 - N / 2) > RV) continue;
      const hx = (tx + 0.5) * TILE + ox, hy = (ty + 0.5) * TILE + oy;
      if (hx > 0 && hx < SIZE && hy > 0 && hy < SIZE) continue;   // the home map draws its own
      const rx = Math.floor(E.c.x + 0.5 + (tx + 0.5 - N / 2) / SCALE), ry = Math.floor(E.c.y + 0.5 + (ty + 0.5 - N / 2) / SCALE);
      if (rx < 0 || ry < 0 || rx >= RW || ry >= RW) continue;
      if (mask && !mask[ry * RW + rx]) continue;
      keep[ty * N + tx] = E.nb ? Math.max(1, Math.min(255, Math.round((RV - Math.hypot(tx + 0.5 - N / 2, ty + 0.5 - N / 2)) / 5 * 255))) : 255;
      if (tx < x0) x0 = tx; if (ty < y0) y0 = ty; if (tx > x1) x1 = tx; if (ty > y1) y1 = ty;
    }
    return x1 < 0 ? null : { keep, x0, y0, x1, y1 };
  }

  // layers cut to the mask, at PR a world px
  function cut(srcs, M) {
    const bw = M.x1 - M.x0 + 1, bh = M.y1 - M.y0 + 1;
    const c = document.createElement('canvas'); c.width = Math.round(bw * TILE * PR); c.height = Math.round(bh * TILE * PR);
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = true;
    for (const s of srcs) {
      const k = s.width / SIZE;
      x.drawImage(s, M.x0 * TILE * k, M.y0 * TILE * k, bw * TILE * k, bh * TILE * k, 0, 0, c.width, c.height);
    }
    // the mask, a tile a px, blown up smooth so an edge fades over a tile
    const m = document.createElement('canvas'); m.width = bw + 2; m.height = bh + 2;
    const mx = m.getContext('2d'), id = mx.createImageData(bw + 2, bh + 2);
    for (let ty = 0; ty < bh; ty++) for (let tx = 0; tx < bw; tx++) id.data[((ty + 1) * (bw + 2) + tx + 1) * 4 + 3] = M.keep[(ty + M.y0) * N + tx + M.x0];
    mx.putImageData(id, 0, 0);
    x.globalCompositeOperation = 'destination-in';
    x.drawImage(m, 1, 1, bw, bh, 0, 0, c.width, c.height);
    x.globalCompositeOperation = 'source-over';
    return c;
  }
  const free = cv => { cv.width = cv.height = 0; };
  function plane(c, M, order) {
    const bw = (M.x1 - M.x0 + 1) * TILE, bh = (M.y1 - M.y0 + 1) * TILE;
    const tex = toTexture(c); tex.userData.bytes = c.width * c.height * 4 * 4 / 3; bytes += tex.userData.bytes;
    tex.onUpdate = () => { tex.onUpdate = null; free(c); };   // once on the GPU the canvas goes
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), patch(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }), 'ground'));
    mesh.position.set(M.x0 * TILE + bw / 2, wy(M.y0 * TILE + bh / 2), 0);
    mesh.renderOrder = order; mesh.frustumCulled = false;
    return mesh;
  }
  function dropMesh(E, m) { if (!m) return; bytes -= m.material.map.userData.bytes || 0; E.group.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }
  // the full-size canvases drawGround keeps on a world: let them go
  const forget = world => { for (const k of ['_terrain', '_groundBase', '_depBase']) if (world[k]) { if (world[k].width) free(world[k]); delete world[k]; } };

  // a point's distance from any of the lines (ways), each { w, pts }
  const offWays = (ways, x, y, m = 4) => ways.every(r => { const p = r.pts; for (let i = 0; i < p.length - 1; i++) { const [ax, ay] = p[i], [bx, by] = p[i + 1], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)); if (Math.hypot(ax + dx * u - x, ay + dy * u - y) < (r.w || 4) / 2 + m) return false; } return true; });
  // the home's main roads carry on past its edge toward the villages they lead to (Dustin 2026-12-02: no road to
  // nowhere): from where each leaves the home map, a wandering line to that village, in data units
  const onward = (o.roads || []).filter(r => r.kind === 'road' && r.to != null && g.sites[r.to]).map(r => {
    const a = r.pts[r.pts.length - 1], [bx, by] = toData(g.sites[r.to].x + 0.5, g.sites[r.to].y + 0.5);
    const L = Math.hypot(bx - a[0], by - a[1]), n = Math.max(2, Math.ceil(L / 48)), nx = -(by - a[1]) / (L || 1), ny = (bx - a[0]) / (L || 1);
    const pts = [];
    for (let k = 0; k <= n; k++) { const t = k / n, wob = k && k < n ? Math.sin(t * 9 + r.to) * 22 + Math.sin(t * 23 + r.to * 3) * 8 : 0; pts.push([a[0] + (bx - a[0]) * t + nx * wob, a[1] + (by - a[1]) * t + ny * wob]); }
    return { kind: 'road', w: 9, pts };
  });
  // trees: instanced upright cutouts, as the home map's; `skip` says which not to draw
  function plantTrees(E, world, skip) {
    for (const m of E.trees) { E.group.remove(m); m.geometry.dispose(); m.material.dispose(); }
    E.trees = [];
    const T = world.TILE, keep = E.M.keep, byKind = [[], [], [], []];
    for (const t of world.objects) {
      if (t.type !== 'tree' || t.onDeposit) continue;
      const tx = Math.floor(t.x / T), ty = Math.floor(t.y / T);
      if (tx < 0 || ty < 0 || tx >= N || ty >= N || keep[ty * N + tx] < 128 || skip(t)) continue;
      byKind[t.variant & 3].push(t);
    }
    const R = Math.SQRT1_2, UP = 1 / Math.cos(Math.PI / 6), m4 = new THREE.Matrix4();
    byKind.forEach((list, v) => {
      if (!list.length) return;
      list.sort((a, b) => (a.x + a.y) - (b.x + b.y));
      const c = treeArt[v].c, w = c.w, h = c.h, geo = new THREE.PlaneGeometry(w, h).translate(0, h / 2 - (c.footY || 0), 0);
      const mat = patch(new THREE.MeshBasicMaterial({ map: treeArt[v].t, transparent: true, alphaTest: 0.5, depthWrite: true }), 'tree');
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, k) => { m4.set(R, 0, R, t.x, R, 0, -R, wy(t.y), 0, UP, 0, 0, 0, 0, 0, 1); mesh.setMatrixAt(k, m4); });
      mesh.renderOrder = 4; mesh.frustumCulled = false; E.group.add(mesh); E.trees.push(mesh);
    });
  }
  const near = (world, x, y) => { const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), wet = (a, b) => world.tiles[b * N + a] === 1; return [[0, 0], [1, 0], [-1, 0], [0, 1]].some(([a, b]) => tx + a >= 0 && ty + b >= 0 && tx + a < N && ty + b < N && wet(tx + a, ty + b)); };

  // what stands in a village: the cottages (the first village's slots nearest the plaza, then the homes grown since),
  // the works' buildings and a mill, as blocks; trees where nothing is put
  function standing(E, state, world) {
    const st = state.settlements[0], T = world.TILE, keep = E.M.keep;
    const inMask = (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx >= 0 && ty >= 0 && tx < N && ty < N && keep[ty * N + tx] >= 128; };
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
        if (taken.has(Math.floor(y / T) * N + Math.floor(x / T)) || near(world, x, y)) continue;
        items.push({ x, y, rot: 0, kind: hutKind(k % 4) }); spots.push({ x, y });
      }
    }
    for (const b of st.buildings || []) items.push(...bodiesOf(b, world));
    const mill = world.objects.find(q => q.type === 'windmill');
    if (mill && state.start === 'farm') items.push(...windmillTower(mill.x, mill.y));
    E.blocks.set(items.filter(it => inMask(it.x, it.y)));
    const felled = st.felled || {};
    const ways = [...(st.tracks || []), ...(world.roads || [])];
    plantTrees(E, world, t => { const j = Math.floor(t.y / T) * N + Math.floor(t.x / T); return j in felled || !offWays(ways, t.x, t.y) || taken.has(j) || near(world, t.x, t.y + 2) || spots.some(h => Math.abs(h.x - t.x) < 12 && Math.abs(h.y - t.y) < 12); });
  }

  const keyOf = (state, nb) => [Math.round((nb.acres || 0)), Math.round((nb.flock || 0) / 8), nb.houses || 0, Math.round(nb.bands.reduce((a, b) => a + b, 0) / 20)].join('.');
  // a village: lay out (again) and draw; the ground only when its ways or homes changed
  function drawVillage(E, state, groundToo) {
    const nb = E.nb, world = E.world;
    const look = syncLook(state, nb, world), st = look.settlements[0];
    const farm = look.start === 'farm' && st.kind === 'village';
    const tk = (st.tracks || []).map(t => t.id + ':' + t.pts.length).join(',') + '|' + (st.homes || []).length;
    if (groundToo || tk !== E.trackKey) {
      E.trackKey = tk;
      const gc = withRes(2, () => drawGround(world, { iso: true, town: farm, paths: farm ? [] : settlementPaths(world, st), tracks: st.tracks || [], foot: [], bent: new Map() }));
      dropMesh(E, E.ground); E.ground = plane(cut([gc], E.M), E.M, -0.8); E.group.add(E.ground);
      free(gc);
    }
    const [fc, wc] = withRes(2, () => [drawFields(world, st.plots, state.season, null, null, st.coppices, st.pastures, { iso: true }), drawWorks(world, st, state.year, undefined, { iso: true })]);
    dropMesh(E, E.fields); E.fields = plane(cut([fc, wc], E.M), E.M, -0.7); E.group.add(E.fields);
    free(fc); free(wc); forget(world);
    standing(E, look, world);
    E.key = keyOf(state, nb); E.season = state.season; E.year = state.year;
  }
  // a square of wild land: its ground, deposits and trees, drawn once (again when the fog lifts or a village comes)
  function drawSquare(E, vills) {
    const world = E.world;
    const [ox0, oy0] = offOf(E.c);
    world.roads = onward.map(r => ({ ...r, pts: r.pts.map(([x, y]) => [x - ox0, y - oy0]) }));
    world.plaza = { x: -9999, y: -9999, r: 8 };   // no plaza on wild land (drawn off the map)
    const [gc, wc] = withRes(2, () => [drawGround(world, { iso: true, town: true, paths: [], tracks: [], foot: [] }), drawWorks(world, null, 1, undefined, { iso: true })]);
    dropMesh(E, E.ground); E.ground = plane(cut([gc, wc], E.M), E.M, -1); E.group.add(E.ground);
    free(gc); free(wc); forget(world);
    const [ox, oy] = offOf(E.c), R = (RV - 2) * TILE;
    plantTrees(E, world, t => near(world, t.x, t.y + 2) || !offWays(world.roads, t.x, t.y, 6) || vills.some(v => Math.hypot(t.x + ox - v[0], t.y + oy - v[1]) < R));
  }
  function make(key, c, nb, mask, build) {
    const E = { key, c, nb, trees: [], ground: null, fields: null };
    E.M = maskOf(E, mask);
    if (!E.M) return null;
    E.world = nb ? visitWorld(seed, nb) : generateWorld(seed, homeLand(g, { at: c }));
    E.group = new THREE.Group(); const [ox, oy] = offOf(c); E.group.position.set(ox, -oy, 0); scene.add(E.group);
    if (nb) E.blocks = makeBlocks(THREE, E.group, wy, m => patch(m, 'thing'), { group: true });
    build(E);
    return E;
  }
  function drop(key) {
    const E = all.get(key); if (!E) return;
    dropMesh(E, E.ground); dropMesh(E, E.fields);
    E.group.traverse(q => { if (q.geometry) q.geometry.dispose(); if (q.material && q.material.map && !treeArt.some(a => a.t === q.material.map)) q.material.map.dispose(); if (q.material) q.material.dispose(); });
    scene.remove(E.group);
    all.delete(key);
  }

  // each frame: `on` when the view is close enough for village detail; (cx, cy) the view's middle in data units
  function update(state, f) {
    const { on, cx, cy } = f;
    for (const E of all.values()) E.group.visible = on;
    if (!on) return;
    const mask = o.seenMask ? o.seenMask(state) : null, rev = o.knownRev ? o.knownRev(state) : 0;
    // the villages we see, and where they stand in data units
    const vills = (state.neighbours || []).filter(nb => usable(state, nb, mask)).map(nb => { const [x, y] = toData(nb.x + 0.5, nb.y + 0.5); return { nb, x, y, d: Math.max(Math.abs(x - cx), Math.abs(y - cy)) / SIZE }; })
      .sort((a, b) => a.d - b.d);
    const vk = vills.map(v => v.nb.id).join(',');
    // the squares round the view (home's is (0, 0) and draws itself)
    const ci = Math.round((cx - SIZE / 2) / SIZE), cj = Math.round((cy - SIZE / 2) / SIZE), sq = [];
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      if (!i && !j) continue;
      const x = (i + 0.5) * SIZE, y = (j + 0.5) * SIZE, d = Math.max(Math.abs(x - cx), Math.abs(y - cy)) / SIZE;
      if (d < LOAD) sq.push({ key: 'c:' + i + ',' + j, c: { x: home.x + i * RS, y: home.y + j * RS }, d });
    }
    sq.sort((a, b) => a.d - b.d);
    const wantV = vills.filter(v => v.d < LOAD).slice(0, MAXV);
    const want = new Map([...sq.slice(0, MAX).map(s => [s.key, s]), ...wantV.map(v => ['v:' + v.nb.id, v])]);
    for (const key of [...all.keys()]) if (!want.has(key)) drop(key);
    // a big draw holds the page up a moment, so they wait until the view has stood still a little, and come
    // no closer together than GAP ms
    const now = performance.now();
    if (cx !== lastCx || cy !== lastCy) { lastCx = cx; lastCy = cy; stillSince = now; }
    if (now - stillSince < STILL || now - lastWork < GAP) return;
    lastWork = now;
    // one piece of work a frame, nearest first: a new square or village, a square under lifted fog, a village behind the season
    const t0 = performance.now();
    const vxy = vills.map(v => [v.x, v.y]);
    for (const s of sq) {
      const E = all.get(s.key);
      if (E && E.rev === rev && E.vk === vk) continue;
      if (E) drop(s.key);
      const N2 = make(s.key, s.c, null, mask, Q => drawSquare(Q, vxy));
      if (N2) { N2.rev = rev; N2.vk = vk; all.set(s.key, N2); } else all.set(s.key, { key: s.key, c: s.c, rev, vk, group: new THREE.Group(), trees: [] });
      lastMs = performance.now() - t0; return;
    }
    for (const v of wantV) {
      const key = 'v:' + v.nb.id, E = all.get(key);
      if (E && E.rev === rev) continue;
      if (E) drop(key);
      const N2 = make(key, { x: v.nb.x, y: v.nb.y }, v.nb, mask, Q => drawVillage(Q, state, true));
      if (N2) { N2.rev = rev; all.set(key, N2); }
      lastMs = performance.now() - t0; return;
    }
    const stale = wantV.map(v => all.get('v:' + v.nb.id)).find(E => E && E.world && E.key !== keyOf(state, E.nb));
    if (stale) { drawVillage(stale, state, false); lastMs = performance.now() - t0; }
  }
  return { update, ids: () => new Set([...all.values()].filter(E => E.nb).map(E => E.nb.id)), count: () => all.size, ms: () => lastMs, mb: () => Math.round(bytes / 1e6), drop: () => { for (const k of [...all.keys()]) drop(k); } };
}
