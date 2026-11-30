// Little folk at work, seen only close up. Purely for show: the settlement is counted in the sim;
// these figures follow its share of hands (about one hand to a figure) to the fields, works and shops.
import { drawFolkSheet, FOLK_CELL, FOLK_POSES, FOLK_COLS, FOLK_ROWS, toTexture } from './art.js';
import { SIZE, WATER, FOREST } from './world.js';

const CAP = 110, SHEEP = 16, PER = 1;
const SHOW0 = 1.6, SHOW1 = 2.2; // camera scale: none below, all by
const WALK = 12, AMBLE = 5; // art px a second
const POSE = Object.fromEntries(FOLK_POSES.map((p, i) => [p, i * 2]));
const WORKSHOPS = { tannery: 'scrape', weaver: 'loom', smithy: 'hammer' };
const DIG = { quarry: 'pick', claypit: 'pick', mine: 'pick' };

// A small fixed hash in [0, 1): jitter without Math.random.
const hash = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function makeFolk(THREE, scene, world, opts = {}) {
  const { N, TILE: T, tiles } = world;
  const order = opts.renderOrder ?? 4.5;
  const tileAt = (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx < 0 || ty < 0 || tx >= N || ty >= N ? WATER : tiles[ty * N + tx]; };
  const dry = (x, y) => tileAt(x, y) !== WATER && tileAt(x - 2, y) !== WATER && tileAt(x + 2, y) !== WATER && tileAt(x, y - 3) !== WATER && tileAt(x, y + 1) !== WATER;
  const dockObj = world.objects.find(o => o.type === 'dock');
  const boatObj = world.objects.find(o => o.type === 'boat');
  const mainRoads = world.roads.filter(r => r.kind === 'road');

  // --- the mesh: one instanced quad per figure or sheep, its cell picked per instance ---
  const [cw, ch] = FOLK_CELL, MAX = CAP + SHEEP;
  const geo = new THREE.PlaneGeometry(cw, ch).translate(0, ch / 2 - 1, 0); // feet at the origin
  const cell = new Float32Array(MAX * 2);
  const cellAttr = new THREE.InstancedBufferAttribute(cell, 2);
  cellAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aCell', cellAttr);
  const mat = new THREE.MeshBasicMaterial({ map: toTexture(drawFolkSheet()), transparent: true, depthTest: false, depthWrite: false });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (uv + aCell) * vec2(${(1 / FOLK_COLS).toFixed(8)}, ${(1 / FOLK_ROWS).toFixed(8)});`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false;
  mesh.count = 0;
  scene.add(mesh);
  const M = mesh.instanceMatrix.array;
  for (let i = 0; i < MAX; i++) { const o = i * 16; M[o] = 1; M[o + 5] = 1; M[o + 10] = 1; M[o + 15] = 1; }

  // --- the figures, rebuilt each season ---
  const figs = []; // { job, pose, x, y, path, len, t0, wander: {cx, cy, r, far}, face, row, rate, ph, sheep }
  const byJob = {};
  const K = [];
  let keySim = null, keySt = null, lastChange = -1e9, shown = false;

  const taken = [];
  const free = (x, y, gap) => { for (const p of taken) if (Math.abs(p[0] - x) < gap && Math.abs(p[1] - y) < gap * 0.7) return false; return true; };
  // a free dry spot near (x, y), tried on a small spiral
  function spotNear(x, y, gap = 5, maxR = 40, salt = 0) {
    for (let k = 0; k < 120; k++) {
      const r = k === 0 ? 0 : 2 + gap * 0.5 * Math.sqrt(k), a = k * 2.39996 + salt;
      if (r > maxR) break;
      const px = Math.round(x + Math.cos(a) * r), py = Math.round(y + Math.sin(a) * r);
      if (dry(px, py) && free(px, py, gap)) { taken.push([px, py]); return [px, py]; }
    }
    return null;
  }
  // the way from home: along the main road whose bend comes nearest the work, if that helps
  function route(hx, hy, x, y, town) {
    const path = [[hx, hy]];
    if (town) {
      let best = null, bd = Math.hypot(x - hx, y - hy) * 0.6;
      for (const r of mainRoads) r.pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = { r, i }; } });
      if (best) for (let i = 1; i <= best.i; i++) { const p = best.r.pts[i]; if (tileAt(p[0], p[1]) !== WATER) path.push([p[0], p[1]]); }
    }
    path.push([x, y]);
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    return { path, len };
  }

  function rebuild(sim, t) {
    const st = sim.settlements[0], season = sim.season, winter = season === 3;
    figs.length = 0; taken.length = 0;
    for (const k in byJob) delete byJob[k];
    const ragged = (st.clad ?? 1) < 0.5;
    const hx = st.x, hy = st.y;
    // seasons passing quickly: the folk are simply at work
    const walk = t - lastChange > 3 && lastChange > -1e8;
    lastChange = t;
    const town = sim.start === 'farm' && st.kind === 'village';
    const HOME = town ? world.village.r * 0.6 : st.kind === 'band' ? 30 : 50;
    const jobs = []; // [name, hands, place(i, n) -> fig fields]
    const add = (name, hands, place) => { if (hands > 0.01) jobs.push({ name, hands, place }); };

    if (st.kind === 'band') {
      const grown = st.bands[2] + st.bands[3], youngOld = (st.bands[1] + st.bands[4]) * 0.3;
      add('hearth', 2 * PER, i => { const s = spotNear(hx + (i ? 7 : -6), hy + 5, 4, 14); return s && { pose: 'reap', x: s[0], y: s[1], face: i ? -1 : 1 }; });
      add('hunt', grown * 0.4, (i, n) => {
        const a = (i / n) * 6.28 + hash(i, 5) * 1.5;
        return { pose: 'idle', x: hx, y: hy, wander: { cx: hx + Math.cos(a) * 40, cy: hy + Math.sin(a) * 40, r: 90, far: 1 } };
      });
      // gatherers in the nearest woods
      let wx = hx, wy = hy, bd = 1e9;
      for (let ty = Math.floor(hy / T) - 8; ty <= Math.floor(hy / T) + 8; ty++) for (let tx = Math.floor(hx / T) - 8; tx <= Math.floor(hx / T) + 8; tx++) {
        if (tx < 0 || ty < 0 || tx >= N || ty >= N || tiles[ty * N + tx] !== FOREST) continue;
        const d = Math.hypot(tx * T + 8 - hx, ty * T + 8 - hy);
        if (d > 30 && d < bd) { bd = d; wx = tx * T + 8; wy = ty * T + 8; }
      }
      add('gather', grown * 0.3 + youngOld, () => ({ pose: 'reap', x: wx, y: wy, wander: { cx: wx, cy: wy, r: 26 } }));
      add('idle', 2 * PER, i => ({ pose: 'child', x: hx, y: hy, wander: { cx: hx, cy: hy, r: 22 } }));
    } else {
      // fields: sowing, tending and reaping on the sown plots
      const sownTiles = st.plots.flatMap(p => p.tiles).slice(0, Math.round(st.sown || 0));
      const fieldHands = season === 0 || season === 2 ? 0.17 : season === 1 ? 0.04 : 0;
      // working in small gangs of three, a gang to a plot
      const sownPlots = []; { let left = Math.round(st.sown || 0); for (const p of st.plots) { if (left <= 0) break; sownPlots.push(p.tiles.slice(0, left)); left -= p.tiles.length; } }
      add('field', (st.sown || 0) * fieldHands, (i, n) => {
        const pt = sownPlots[Math.floor(i / 3) % Math.max(1, sownPlots.length)] || sownTiles;
        const tl = pt[Math.floor(pt.length * (0.3 + 0.4 * hash(i, 1)))] ?? pt[0];
        const s = spotNear((tl % N) * T + 3 + hash(i, 2) * 10, Math.floor(tl / N) * T + 5 + hash(i, 3) * 10, 5, 16, i);
        return s && { pose: season === 2 ? 'reap' : 'hoe', x: s[0], y: s[1] };
      });
      // the works
      for (const w of st.works || []) {
        if (!(w.hands > 0)) continue;
        if (w.type === 'wood') {
          const up = (w.reach || []).filter(j => !(st.felled && j in st.felled)).slice(0, 10);
          add('wood', w.hands, (i, n) => {
            const tl = up.length ? up[(i * 3) % up.length] : w.tile;
            const s = spotNear((tl % N) * T + 8, Math.floor(tl / N) * T + 10, 6, 20, i);
            return s && { pose: 'axe', x: s[0], y: s[1] };
          });
        } else {
          const dep = world.deposits[w.dep], dt = dep ? dep.tiles : [w.tile];
          add(w.type, w.hands, i => {
            const tl = dt[(i * 5) % dt.length];
            const s = spotNear((tl % N) * T + 8, Math.floor(tl / N) * T + 10, 6, 24, i);
            return s && { pose: DIG[w.type], x: s[0], y: s[1] };
          });
        }
      }
      // the workshops: crews in the yard before the shed
      for (const b of st.buildings || []) {
        if (!b.built || !WORKSHOPS[b.type] || !(b.hands > 0)) continue;
        const bx = (b.tile % N) * T + 8, by = Math.floor(b.tile / N) * T + 14;
        add(b.type, b.hands, i => { const s = spotNear(bx + [-8, 8, -2, 13, -13][i % 5], by + (i > 2 ? 4 : 0), 5, 14); return s && { pose: WORKSHOPS[b.type], x: s[0], y: s[1], face: b.type === 'weaver' ? 1 : s[0] > bx ? -1 : 1 }; });
      }
      // fishing: one rows the boat, the rest mend gear on the shore by the dock
      if (st.dockHands > 0 && dockObj && boatObj) {
        const shoreX = dockObj.x - dockObj.size / 2 + 6;
        add('fish', st.dockHands, i => {
          if (i === 0) return { pose: 'row', x: boatObj.x - 2, y: boatObj.y + 3, boat: true };
          const s = spotNear(shoreX - 8 - i * 6, dockObj.y + 4 + (i % 2) * 8, 5, 24, i);
          return s && { pose: 'reap', x: s[0], y: s[1], face: 1 };
        });
      }
      // herders out on the grass past the fields
      if (st.herd > 0) {
        const fields = new Set(st.fields), cx = hx / T, cy = hy / T;
        let best = null, bs = 1e9;
        for (let ty = Math.floor(cy) - 16; ty <= cy + 16; ty++) for (let tx = Math.floor(cx) - 16; tx <= cx + 16; tx++) {
          const j = ty * N + tx;
          if (tx < 0 || ty < 0 || tx >= N || ty >= N || !world.farmable[j] || fields.has(j)) continue;
          const s = Math.abs(Math.hypot(tx - cx, ty - cy) - 11) + hash(tx, ty, world.seed) * 3;
          if (s < bs) { bs = s; best = [tx * T + 8, ty * T + 8]; }
        }
        if (best) add('herd', st.herd / 12, () => ({ pose: 'idle', x: best[0], y: best[1], wander: { cx: best[0], cy: best[1], r: 16 }, sheep: 3 }));
      }
      // the folk about the houses: children at play, elders, mothers with babes, a few going to and fro
      const about = (st.bands[1] + st.bands[4]) * 0.8 + st.bands[0] * 0.2 + (st.bands[2] + st.bands[3]) * (winter ? 0.2 : 0.1);
      const R = town ? world.village.r * 0.55 : 60;
      add('idle', Math.max(4, about), i => {
        const a = i * 2.39996 + hash(i, 21) * 0.5, r = R * Math.sqrt(0.08 + 0.92 * hash(i, 22));
        const s = spotNear(hx + Math.cos(a) * r, hy + Math.sin(a) * r, 6, 24, i);
        if (!s || tileAt(s[0], s[1]) === FOREST) return null;
        const stroll = i % 4 === 3;
        return { pose: i % 3 === 1 ? 'child' : 'idle', x: s[0], y: s[1], wander: stroll ? { cx: hx, cy: hy, r: R } : { cx: s[0], cy: s[1], r: 14 } };
      });
    }

    // a figure for about one hand, at least one for any work, no more than CAP in all
    let want = jobs.map(j => Math.max(1, Math.round(j.hands / PER)));
    const total = want.reduce((a, b) => a + b, 0);
    if (total > CAP) want = want.map(n => Math.max(1, Math.floor(n * CAP / total)));
    let sheep = 0;
    jobs.forEach((j, ji) => {
      for (let i = 0; i < want[ji] && figs.length < CAP; i++) {
        const f = j.place(i, want[ji]);
        if (!f) continue;
        const id = figs.length;
        f.job = j.name; f.id = id;
        f.row = (Math.floor(hash(id, 9, st.x | 0) * 5)) + (winter ? 5 : 0) + (ragged ? 10 : 0);
        f.rate = f.pose === 'row' ? 1.3 : f.pose === 'loom' ? 1.6 : 2 + hash(id, 4) * 1.2;
        f.ph = hash(id, 6) * 10;
        f.face = f.face || (hash(id, 7) < 0.5 ? -1 : 1);
        const go = walk && !f.boat && j.name !== 'hearth' && j.name !== 'idle';
        // each leaves from a door of its own, somewhere about the houses
        let sx = hx, sy = hy;
        if (go) for (let q = 0; q < 8; q++) {
          const a = hash(id, 8, q) * 6.283, r = HOME * Math.sqrt(hash(id, 10, q));
          const x = hx + Math.cos(a) * r, y = hy + Math.sin(a) * r;
          if (dry(x, y) && tileAt(x, y) !== FOREST) { sx = x; sy = y; break; }
        }
        if (go) { const r = route(sx, sy, f.x, f.y, town); const jx = (hash(id, 13) - 0.5) * 8, jy = (hash(id, 14) - 0.5) * 8;
          for (let q = 1; q < r.path.length - 1; q++) { r.path[q] = [r.path[q][0] + jx, r.path[q][1] + jy]; }
          f.path = r.path; f.len = r.len; f.t0 = t + hash(id, 11) * 5; }
        else { f.path = null; f.len = 0; f.t0 = t; }
        if (f.wander) f.wander.t0 = f.t0 + f.len / WALK;
        figs.push(f);
        byJob[j.name] = (byJob[j.name] || 0) + 1;
        if (f.sheep) for (let s = 0; s < f.sheep && sheep < SHEEP; s++, sheep++) figs.push({ job: 'sheep', id: 1000 + sheep, pose: 'sheep', x: f.x, y: f.y, row: 0, rate: 0.7, ph: hash(sheep, 12) * 10, face: 1, path: null, len: 0, t0: f.wander.t0, wander: { cx: f.wander.cx, cy: f.wander.cy, r: 22, slow: 1 } });
      }
    });
  }

  // a wandering spot k for figure f: dry ground near the centre
  const wp = [0, 0];
  function wanderPoint(f, k) {
    const w = f.wander;
    if (k < 0) { wp[0] = w.cx; wp[1] = w.cy; return wp; }
    for (let q = 0; q < 6; q++) {
      const far = w.far ? (k % 2 ? 0.25 : 1) : 1;
      const a = hash(f.id, k, 31 + q) * 6.28, r = (0.3 + 0.7 * hash(f.id, k, 47 + q)) * w.r * far;
      const x = Math.round(w.cx + Math.cos(a) * r), y = Math.round(w.cy + Math.sin(a) * r);
      if (dry(x, y)) { wp[0] = x; wp[1] = y; return wp; }
    }
    wp[0] = w.cx; wp[1] = w.cy; return wp;
  }

  function place(i, x, y, face, col, row) {
    const o = i * 16;
    M[o] = face; M[o + 12] = Math.round(x); M[o + 13] = SIZE - Math.round(y);
    cell[i * 2] = col; cell[i * 2 + 1] = FOLK_ROWS - 1 - row;
  }

  function update(sim, t, dt, scale) {
    const st = sim.settlements[0];
    let built = 0;
    for (const b of st.buildings || []) if (b.built) built++;
    const k = K;
    const changed = sim !== keySim || st !== keySt || k[0] !== sim.year * 4 + sim.season || k[1] !== st.kind || k[2] !== (st.x | 0) || k[3] !== (st.y | 0) || k[4] !== (st.works || []).length || k[5] !== built;
    if (changed) {
      if (sim !== keySim) lastChange = -1e9;
      keySim = sim; keySt = st; k[0] = sim.year * 4 + sim.season; k[1] = st.kind; k[2] = st.x | 0; k[3] = st.y | 0; k[4] = (st.works || []).length; k[5] = built;
      rebuild(sim, t);
    }
    shown = scale > SHOW0;
    if (!shown) { mesh.visible = false; return; }
    mesh.visible = true;
    mat.opacity = Math.min(1, (scale - SHOW0) / (SHOW1 - SHOW0));
    const n = figs.length;
    for (let i = 0; i < n; i++) {
      const f = figs[i];
      let x = f.x, y = f.y, face = f.face, moving = false;
      const e = t - f.t0;
      if (f.path && e < f.len / WALK) {
        // walking out from home along the way
        let d = Math.max(0, e) * WALK;
        const p = f.path;
        let s = 1;
        for (; s < p.length - 1; s++) { const L = Math.hypot(p[s][0] - p[s - 1][0], p[s][1] - p[s - 1][1]); if (d <= L) break; d -= L; }
        const L = Math.hypot(p[s][0] - p[s - 1][0], p[s][1] - p[s - 1][1]) || 1, u = Math.min(1, d / L);
        x = p[s - 1][0] + (p[s][0] - p[s - 1][0]) * u; y = p[s - 1][1] + (p[s][1] - p[s - 1][1]) * u;
        face = p[s][0] >= p[s - 1][0] ? 1 : -1; moving = true;
      } else if (f.wander) {
        // amble from spot to spot, a while at each
        const P = f.wander.far ? 16 : f.wander.slow ? 9 : 7, tau = Math.max(0, t - f.wander.t0) + f.ph, kk = Math.floor(tau / P), within = tau - kk * P;
        const a0 = wanderPoint(f, kk - 1), ax = a0[0], ay = a0[1];
        const b = wanderPoint(f, kk), bx = b[0], by = b[1];
        const L = Math.hypot(bx - ax, by - ay), sp = f.wander.slow ? AMBLE * 0.6 : f.wander.far ? WALK : AMBLE;
        const u = L ? Math.min(1, within * sp / L) : 1;
        x = ax + (bx - ax) * u; y = ay + (by - ay) * u;
        moving = u < 1;
        if (L) face = bx >= ax ? 1 : -1;
      }
      let col = POSE[f.pose] + (Math.floor((t + f.ph) * f.rate) & 1);
      if (moving && f.pose !== 'sheep' && f.pose !== 'child') col = POSE.walk + (Math.floor((t + f.ph) * 4) & 1);
      if (f.boat) { y -= Math.sin(t * 1.3) * 0.6; }
      place(i, x, y, face, col, f.row);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    cellAttr.needsUpdate = true;
  }

  function stats() {
    return { shown: shown && mesh.visible, count: figs.filter(f => f.job !== 'sheep').length, byJob: { ...byJob }, at: figs.filter(f => f.job !== 'sheep').map(f => [f.job, Math.round(f.x), Math.round(f.y)]) };
  }
  return { update, stats, mesh };
}
