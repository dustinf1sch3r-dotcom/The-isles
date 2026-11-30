// Little folk at work, seen only close up. Purely for show: the settlement is counted in the sim;
// these figures follow its share of hands (about one hand to a figure) to the fields, works and shops.
import { drawFolkSheet, FOLK_CELL, FOLK_POSES, FOLK_COLS, FOLK_ROWS, toTexture } from './art.js';
import { SIZE, WATER, FOREST } from './world.js';

const CAP = 110, SHEEP = 16, PER = 1;
const SHOW0 = 1.2, SHOW1 = 1.7; // camera scale: none below, all by
const WALK = 16, AMBLE = 5;
// the round of a working day: hours at the work, then home a while, the walk both ways between (seconds)
const AT_WORK = 24, AT_HOME = 7;
const COMMUTE = new Set(['field', 'wood', 'quarry', 'claypit', 'mine', 'tannery', 'weaver', 'smithy', 'fish']); // art px a second
const POSE = Object.fromEntries(FOLK_POSES.map((p, i) => [p, i * 2]));
const WORKSHOPS = { tannery: 'scrape', weaver: 'loom', smithy: 'hammer' };
const DIG = { quarry: 'pick', claypit: 'pick', mine: 'pick' };

// A small fixed hash in [0, 1): jitter without Math.random.
const hash = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function makeFolk(THREE, scene, world, opts = {}) {
  const { N, TILE: T, tiles } = world;
  const order = opts.renderOrder ?? 4.5;
  const tileAt = (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx < 0 || ty < 0 || tx >= N || ty >= N ? WATER : tiles[ty * N + tx]; };
  // a coarse mask of where houses stand, so no one is put on a roof
  const roof = new Uint8Array((SIZE / 4) * (SIZE / 4));
  for (const o of world.objects) if (o.type === 'house') {
    const r = o.size / 2 + 1;
    for (let y = Math.floor((o.y - r) / 4); y <= Math.floor((o.y + r * 0.8) / 4); y++) for (let x = Math.floor((o.x - r) / 4); x <= Math.floor((o.x + r) / 4); x++)
      if (x >= 0 && y >= 0 && x < SIZE / 4 && y < SIZE / 4) roof[y * (SIZE / 4) + x] = 1;
  }
  let roofs = false; // only the farming village shows these houses
  const onRoof = (x, y) => roofs && roof[Math.floor(y / 4) * (SIZE / 4) + Math.floor(x / 4)] === 1;
  const dry = (x, y) => !onRoof(x, y) && tileAt(x, y) !== WATER && tileAt(x - 2, y) !== WATER && tileAt(x + 2, y) !== WATER && tileAt(x, y - 3) !== WATER && tileAt(x, y + 1) !== WATER;
  const dockObj = world.objects.find(o => o.type === 'dock');
  const boatObj = world.objects.find(o => o.type === 'boat');
  const mainRoads = world.roads.filter(r => r.kind === 'road');
  // water lies east of the coast line; the dock is the one dry way out over it
  const coastX = world.coastX;
  const shoreAt = y => coastX[Math.max(0, Math.min(N - 1, Math.floor(y / T)))] * T;
  const onDock = (x, y) => !!dockObj && Math.abs(y - dockObj.y) < 5 && x >= dockObj.x - dockObj.size / 2 - 2 && x <= dockObj.x + dockObj.size / 2 - 2;
  const wet = (x, y) => tileAt(x, y) === WATER && !onDock(x, y);
  // a straight walk from a to b that never leaves dry land
  const dryLine = (ax, ay, bx, by) => { for (let u = 0.2; u < 1; u += 0.2) if (wet(ax + (bx - ax) * u, ay + (by - ay) * u)) return false; return !wet(bx, by); };
  // bend a path so it keeps to the land: anyone starting on the water (the boat) steps onto the dock first,
  // and any stretch that would cross a bay is pulled back along the shore
  function landPath(p) {
    if (dockObj && wet(p[0][0], p[0][1])) {
      const dx = Math.min(p[0][0], dockObj.x + dockObj.size / 2 - 6);
      p = [p[0], [dx, dockObj.y], [dockObj.x - dockObj.size / 2 - 4, dockObj.y], ...p.slice(1)];
    }
    const out = [p[0]];
    for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1], [bx, by] = p[i];
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 3);
      for (let j = 1; j < n; j++) {
        let x = ax + (bx - ax) * j / n, y = ay + (by - ay) * j / n;
        if (!wet(x, y)) continue;
        x = Math.min(x, shoreAt(y - 3) - 5, shoreAt(y) - 5, shoreAt(y + 1) - 5);
        out.push([x, y]);
      }
      out.push(p[i]);
    }
    return out;
  }
  let homes = []; // the huts or tents now standing, for a hamlet or a band, where folk go in and come out
  // the doors of the village's first houses, where folk come out and go in
  const doors = world.objects.filter(o => o.type === 'house' && !o.extra)
    .sort((a, b) => Math.hypot(a.x - world.village.x, a.y - world.village.y) - Math.hypot(b.x - world.village.x, b.y - world.village.y))
    .slice(0, 40).map(o => [o.x, o.y + 4]);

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
  const posX = new Float32Array(MAX), posY = new Float32Array(MAX);
  let havePos = false;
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
  // the way from one spot to another: straight when near, else along the roads, by the bends nearest each end
  function route(hx, hy, x, y, town) {
    const path = [[hx, hy]];
    if (town && Math.hypot(x - hx, y - hy) > 90) {
      const near = (px, py) => { let best = null, bd = 1e9; for (const r of mainRoads) r.pts.forEach((p, i) => { const d = Math.hypot(p[0] - px, p[1] - py); if (d < bd) { bd = d; best = { r, i, d }; } }); return best; };
      const a = near(hx, hy), b = near(x, y);
      if (a && b && a.d + b.d < Math.hypot(x - hx, y - hy)) {
        const pts = [];
        if (a.r === b.r) { const st = a.i < b.i ? 1 : -1; for (let i = a.i; i !== b.i + st; i += st) pts.push(a.r.pts[i]); }
        else { for (let i = a.i; i >= 0; i--) pts.push(a.r.pts[i]); for (let i = 0; i <= b.i; i++) pts.push(b.r.pts[i]); }
        for (const p of pts) if (tileAt(p[0], p[1]) !== WATER) path.push([p[0], p[1]]);
      }
    }
    path.push([x, y]);
    const lp = landPath(path);
    path.length = 0; path.push(...lp);
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    return { path, len };
  }

  function rebuild(sim, t) {
    const st = sim.settlements[0], season = sim.season, winter = season === 3;
    // where everyone stands now, so no one jumps when the season turns
    const keep = havePos && lastChange > -1e8;
    const old = keep ? figs.map((f, i) => ({ job: f.job, x: posX[i], y: posY[i], inside: M[i * 16] === 0, used: !!(f.gone && t >= f.t0 + f.len / WALK) })) : [];
    // the same hand at the same work as last season carries on as it was
    const prev = new Map();
    if (keep) figs.forEach((f, i) => { if (f.key && !f.gone) prev.set(f.key, { f, o: old[i] }); });
    figs.length = 0; taken.length = 0;
    for (const k in byJob) delete byJob[k];
    const ragged = (st.clad ?? 1) < 0.5;
    const hx = st.x, hy = st.y;
    // seasons passing quickly: the folk are simply at work
    lastChange = t;
    const town = sim.start === 'farm' && st.kind === 'village';
    homes = opts.homes ? opts.homes() : [];
    roofs = town;
    const HOME = town ? world.village.r * 0.6 : st.kind === 'band' ? 30 : 50;
    const jobs = []; // [name, hands, place(i, n) -> fig fields]
    const add = (name, hands, place) => { if (hands > 0.01) jobs.push({ name, hands, place }); };

    if (st.kind === 'band') {
      const grown = st.bands[2] + st.bands[3], youngOld = (st.bands[1] + st.bands[4]) * 0.3;
      add('hearth', 2 * PER, i => { const s = spotNear(hx + (i ? 7 : -6), hy + 5, 4, 14); return s && { pose: 'reap', x: s[0], y: s[1], face: i ? -1 : 1 }; });
      add('hunt', grown * 0.4, (i, n) => {
        const a = (i / n) * 6.28 + hash(i, 5) * 1.5;
        let cx = hx + Math.cos(a) * 40, cy = hy + Math.sin(a) * 40;
        if (!dryLine(hx, hy, cx, cy)) { cx = hx; cy = hy; }
        return { pose: 'idle', x: hx, y: hy, wander: { cx, cy, r: 90, far: 1 } };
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
        return s && { pose: season === 2 ? 'reap' : 'hoe', x: s[0], y: s[1], wander: { cx: s[0], cy: s[1], r: 8, P: 11 } };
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
        if (best) add('herd', st.herd / 12, i => { const s = spotNear(best[0], best[1], 10, 30, i) || best; return { pose: 'idle', x: s[0], y: s[1], wander: { cx: s[0], cy: s[1], r: 16 }, sheep: 3 }; });
      }
      // the folk about the houses: children at play, elders, mothers with babes, a few going to and fro
      const about = (st.bands[1] + st.bands[4]) * 0.8 + st.bands[0] * 0.2 + (st.bands[2] + st.bands[3]) * (winter ? 0.2 : 0.1);
      const R = town ? world.village.r * 0.55 : 60;
      const CHORES = winter ? ['axe', 'axe', 'scrape', 'hammer', 'reap'] : ['hoe', 'axe', 'reap', 'scrape', 'hammer', 'hoe'];
      add('home', Math.max(4, about), i => {
        const a = i * 2.39996 + hash(i, 21) * 0.5, r = R * Math.sqrt(0.08 + 0.92 * hash(i, 22));
        const d = town && doors.length ? doors[Math.floor(hash(i, 24) * Math.min(doors.length, 10 + st.houses))] : null;
        const s = d ? spotNear(d[0] + (hash(i, 25) - 0.5) * 10, d[1] + 5, 6, 20, i) : spotNear(hx + Math.cos(a) * r, hy + Math.sin(a) * r, 6, 24, i);
        if (!s || tileAt(s[0], s[1]) === FOREST) return null;
        // children play about; the rest are at chores by the houses: digging the garden, splitting wood, and the like
        if (i % 3 === 1) return { pose: 'child', x: s[0], y: s[1], wander: { cx: s[0], cy: s[1], r: 18 } };
        if (i % 9 === 8) return { pose: 'idle', x: s[0], y: s[1], wander: { cx: hx, cy: hy, r: R } }; // going to and fro
        return { pose: CHORES[Math.floor(hash(i, 23, season) * CHORES.length)], x: s[0], y: s[1], wander: { cx: s[0], cy: s[1], r: 10, P: 14 } };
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
        f.path = null; f.len = 0; f.t0 = t; f.key = j.name + ':' + i;
        const p = prev.get(f.key);
        if (p && !p.o.used && Math.abs(p.f.x - f.x) < 1 && Math.abs(p.f.y - f.y) < 1 && p.f.pose === f.pose) {
          for (const k of ['id', 'ph', 'fromDoor', 'path', 'len', 't0', 'loop', 'loopT0', 'wander', 'row']) f[k] = p.f[k];
          f.row = (f.row % 5) + (winter ? 5 : 0) + (ragged ? 10 : 0);
          f.carried = true; p.o.used = true;
        }
        figs.push(f);
        byJob[j.name] = (byJob[j.name] || 0) + 1;
        if (f.sheep) for (let s = 0; s < f.sheep && sheep < SHEEP; s++, sheep++) figs.push({ job: 'sheep', key: 'sheep:' + sheep, id: 1000 + sheep, pose: 'sheep', ...(([x, y]) => ({ x, y }))(spotNear(f.x + (s - 1) * 7, f.y + 6, 4, 20, s) || [f.x, f.y]), row: 0, rate: 0.7, ph: hash(sheep, 12) * 10, face: 1, path: null, len: 0, t0: t, wander: { cx: f.wander.cx, cy: f.wander.cy, r: 22, slow: 1 } });
      }
    });

    function door(k) {
      if (town && doors.length) return doors[Math.floor(hash(k, 8) * doors.length)];
      if (homes.length) { const h = homes[Math.floor(hash(k, 8) * homes.length)]; return [h.x, h.y + 6]; }
      for (let q = 0; q < 8; q++) {
        const a = hash(k, 8, q) * 6.283, r = HOME * Math.sqrt(hash(k, 10, q));
        const x = hx + Math.cos(a) * r, y = hy + Math.sin(a) * r;
        if (dry(x, y) && tileAt(x, y) !== FOREST) return [x, y];
      }
      return [hx, hy];
    }
    // Each new figure takes over one standing nearby with the same work, else anyone left over, else steps out of a door.
    if (old.length) {
      const fresh = figs.filter(f => !f.boat && !f.carried);
      const take = (f, pool) => { let best = null, bd = 1e9; for (const o of pool) { if (o.used) continue; const d = Math.hypot(o.x - f.x, o.y - f.y); if (d < bd) { bd = d; best = o; } } if (best) best.used = true; return best; };
      const byJ = {};
      for (const o of old) (byJ[o.job] = byJ[o.job] || []).push(o);
      const from = new Map();
      for (const f of fresh) { const o = take(f, byJ[f.job] || []); if (o) from.set(f, o); }
      for (const f of fresh) if (!from.has(f) && f.job !== 'sheep') { const o = take(f, old.filter(q => q.job !== 'sheep')); if (o) from.set(f, o); }
      for (const f of fresh) {
        let sx, sy;
        const o = from.get(f);
        if (o) { sx = o.x; sy = o.y; }
        else {
          [sx, sy] = door(f.id);
        }
        if (Math.hypot(sx - f.x, sy - f.y) < 2) continue;
        const r = route(sx, sy, f.x, f.y, town);
        const jx = (hash(f.id, 13) - 0.5) * 6, jy = (hash(f.id, 14) - 0.5) * 6;
        for (let q = 1; q < r.path.length - 1; q++) r.path[q] = [r.path[q][0] + jx, r.path[q][1] + jy];
        f.path = r.path; f.len = r.len; f.t0 = t + (o ? hash(f.id, 11) * 0.6 : hash(f.id, 11) * 3);
        f.fromDoor = !o || o.inside; // indoors until they step out
      }
      // those with nothing to do this season walk home and go indoors
      for (const o of old) {
        if (o.used || o.inside || figs.length >= MAX) continue; // those indoors simply stay in
        const [dx, dy] = door(figs.length + 7);
        const r = route(o.x, o.y, dx, dy, town);
        figs.push({ job: o.job, id: 2000 + figs.length, pose: o.job === 'sheep' ? 'sheep' : 'walk', x: dx, y: dy, path: r.path, len: r.len, t0: t, gone: true, key: 'gone:' + figs.length,
          row: Math.floor(hash(figs.length, 9) * 5) + (winter ? 5 : 0) + (ragged ? 10 : 0), rate: 2, ph: 0, face: 1 });
      }
    }
    // wanderers set off from where they arrive, each in its own time
    for (const f of figs) if (f.wander && !f.carried) { f.wander.sx = f.x; f.wander.sy = f.y; f.wander.t0 = f.t0 + f.len / WALK + hash(f.id, 17) * (f.wander.P || 7); }
    // workers go home and back again in turn, by the way the roads run
    for (const f of figs) {
      if (f.carried || f.boat || f.gone || !COMMUTE.has(f.job)) continue;
      const [dx, dy] = door(f.id + 50);
      const r = route(dx, dy, f.x, f.y, town);
      if (r.len < 24) continue;
      f.loop = r;
      f.loopT0 = f.t0 + f.len / WALK - hash(f.id, 18) * AT_WORK * 0.9;
    }
  }

  // a wandering spot k for figure f: dry ground near the centre
  const wp = [0, 0];
  function wanderPoint(f, k) {
    const w = f.wander;
    if (k < 0) { wp[0] = w.sx ?? w.cx; wp[1] = w.sy ?? w.cy; return wp; }
    for (let q = 0; q < 6; q++) {
      const far = w.far ? (k % 2 ? 0.25 : 1) : 1;
      const a = hash(f.id, k, 31 + q) * 6.28, r = (0.3 + 0.7 * hash(f.id, k, 47 + q)) * w.r * far;
      const x = Math.round(w.cx + Math.cos(a) * r), y = Math.round(w.cy + Math.sin(a) * r);
      if (dry(x, y) && dryLine(w.cx, w.cy, x, y)) { wp[0] = x; wp[1] = y; return wp; }
    }
    wp[0] = w.sx ?? w.cx; wp[1] = w.sy ?? w.cy; return wp;
  }

  // a point d along a path (from its far end when back), and which way the walker faces
  const A = [0, 0, 1];
  function along(p, d, back) {
    const n = p.length;
    for (let s = 1; s < n; s++) {
      const a = back ? p[n - s] : p[s - 1], b = back ? p[n - 1 - s] : p[s];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d <= L || s === n - 1) { const u = L ? Math.min(1, d / L) : 1; A[0] = a[0] + (b[0] - a[0]) * u; A[1] = a[1] + (b[1] - a[1]) * u; A[2] = b[0] >= a[0] ? 1 : -1; return A; }
      d -= L;
    }
    A[0] = p[back ? 0 : n - 1][0]; A[1] = p[back ? 0 : n - 1][1]; return A;
  }

  function place(i, x, y, face, col, row) {
    const o = i * 16;
    M[o] = face; M[o + 5] = 1; M[o + 12] = Math.round(x); M[o + 13] = SIZE - Math.round(y);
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
    if (!shown) { mesh.visible = false; havePos = false; return; }
    mesh.visible = true;
    mat.opacity = Math.min(1, (scale - SHOW0) / (SHOW1 - SHOW0));
    const n = figs.length;
    for (let i = 0; i < n; i++) {
      const f = figs[i];
      let x = f.x, y = f.y, face = f.face, moving = false, indoors = false;
      const e = t - f.t0;
      if (f.path && e < f.len / WALK) {
        // on the way from where they stood; before setting off, they stand still
        along(f.path, Math.max(0, e) * WALK, false); x = A[0]; y = A[1];
        if (e > 0) { face = A[2]; moving = true; } else if (f.fromDoor) indoors = true;
      } else if (f.loop && t >= f.loopT0) {
        // the day's round: at the work, the walk home, indoors a while, the walk back
        const Lt = f.loop.len / WALK, C = AT_WORK + 2 * Lt + AT_HOME, tau = (t - f.loopT0) % C;
        if (tau < AT_WORK) { /* at work */ }
        else if (tau < AT_WORK + Lt) { along(f.loop.path, (tau - AT_WORK) * WALK, true); x = A[0]; y = A[1]; face = A[2]; moving = true; }
        else if (tau < AT_WORK + Lt + AT_HOME) { x = f.loop.path[0][0]; y = f.loop.path[0][1]; indoors = true; }
        else { along(f.loop.path, (tau - AT_WORK - Lt - AT_HOME) * WALK, false); x = A[0]; y = A[1]; face = A[2]; moving = true; }
      } else if (f.wander) {
        // amble from spot to spot, a while at each
        const P = f.wander.P || (f.wander.far ? 16 : f.wander.slow ? 9 : 7), tau = Math.max(0, t - f.wander.t0), kk = Math.floor(tau / P), within = tau - kk * P;
        const a0 = wanderPoint(f, kk - 1), ax = a0[0], ay = a0[1];
        const b = wanderPoint(f, kk);
        const bx = b[0], by = b[1], sp = f.wander.slow ? AMBLE * 0.6 : f.wander.far ? WALK : AMBLE;
        // never across the water: where the straight way would wet their feet, they go round by the middle
        const cx = f.wander.cx, cy = f.wander.cy, round = !dryLine(ax, ay, bx, by) && dryLine(ax, ay, cx, cy);
        const L1 = round ? Math.hypot(cx - ax, cy - ay) : 0, L = L1 + Math.hypot(bx - (round ? cx : ax), by - (round ? cy : ay));
        const d = within * Math.max(sp, L / (P * 0.8)); // a long way is walked briskly, so no one is cut short at the turn
        if (round && d < L1) { const u = L1 ? d / L1 : 1; x = ax + (cx - ax) * u; y = ay + (cy - ay) * u; face = cx >= ax ? 1 : -1; }
        else { const fx = round ? cx : ax, fy = round ? cy : ay, L2 = L - L1, u = L2 ? Math.min(1, (d - L1) / L2) : 1; x = fx + (bx - fx) * u; y = fy + (by - fy) * u; if (L2) face = bx >= fx ? 1 : -1; }
        moving = d < L;
      }
      // standing folk stand still; only work and walking move the limbs
      const still = f.pose === 'idle' || f.pose === 'child' || f.pose === 'walk';
      let col = POSE[f.pose] + (still ? 0 : (Math.floor((t + f.ph) * f.rate) & 1));
      if (moving) col = (f.pose === 'sheep' || f.pose === 'child' ? POSE[f.pose] : POSE.walk) + (Math.floor((t + f.ph) * 4) & 1);
      else if (f.pose === 'walk') col = POSE.idle;
      if (f.boat) { y -= Math.sin(t * 1.3) * 0.6; }
      posX[i] = x; posY[i] = y;
      if (indoors || (f.gone && t >= f.t0 + f.len / WALK)) { const o = i * 16; M[o] = 0; M[o + 5] = 0; continue; } // gone indoors
      place(i, x, y, face, col, f.row);
    }
    mesh.count = n; havePos = true;
    mesh.instanceMatrix.needsUpdate = true;
    cellAttr.needsUpdate = true;
  }

  function stats(withPos) {
    if (withPos === 2) return figs.map(f => [f.key, !!f.carried, !!f.path, !!f.fromDoor, Math.round(f.x), Math.round(f.y), f.wander ? [Math.round(f.wander.sx), Math.round(f.wander.sy), +(f.wander.t0||0).toFixed(1)] : null, +(f.t0||0).toFixed(1)]);
    if (withPos) return { n: figs.length, pos: figs.map((f, i) => [Math.round(posX[i]), Math.round(posY[i]), M[i * 16] === 0 ? 1 : 0, f.key || ('g' + i)]) };
    return { shown: shown && mesh.visible, count: figs.filter(f => f.job !== 'sheep' && !f.gone).length, byJob: { ...byJob }, at: figs.filter(f => f.job !== 'sheep' && !f.gone).map(f => [f.job, Math.round(f.x), Math.round(f.y)]) };
  }
  return { update, stats, mesh };
}
