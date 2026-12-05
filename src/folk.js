// Little folk at work, seen only close up. Purely for show: the settlement is counted in the sim;
// these figures follow its share of hands (about one hand to a figure) to the fields, works and shops.
import { RES, drawFolkSheet, FOLK_CELL, FOLK_POSES, FOLK_FRAMES, FOLK_COLS, FOLK_ROWS, FOLK_LOOKS, FOLK_FOOT, folkRow, folkLoadRow, folkLoadCol, toTexture, waymarkAt, drawBoat, sizeOf } from './art.js';
import { SIZE, WATER, FOREST, HOUSE_SIZES } from './world.js';
import { buildingBox, boxOf, offBox, pivotOf } from './tracks.js';
import { snapTurn } from './blocks.js';

const CAP = 110, SHEEP = 140, PER = 1;
const SHOW0 = 1.2, SHOW1 = 1.7; // camera scale: none below, all by
const WALK = 16, AMBLE = 5;
const CARRY_PACE = 36; // carriers on the road to the neighbour, art px a second at most
// the round of a working day: hours at the work, then home a while, the walk both ways between (seconds)
const AT_WORK = 24, AT_HOME = 7;
const COMMUTE = new Set(['field', 'wood', 'quarry', 'claypit', 'mine', 'tannery', 'weaver', 'smithy', 'fish']); // art px a second
// a sheep's row: its coat by its number (about 1 in 6 brown, 1 in 10 black); one fleece the year round
// (Dustin 2026-12-02); rows are folkRow(coat, 0)
const sheepRow = (n, season) => { const h = hash(n, 31); return folkRow(h < 0.1 ? 2 : h < 0.27 ? 1 : 0, 0, false, false); };
const POSE = Object.fromEntries(FOLK_POSES.map((p, i) => [p, i * FOLK_FRAMES]));
POSE.hammerBare = POSE.hammer; POSE.scrapeBare = POSE.scrape; POSE.loomBare = POSE.loom;  // the new folk bring no props of their own
// a walker's facing from where they went this frame: toward the view (F), away (B) or across (side), with a little hold
// so a slant walker doesn't flicker; iso: screen across is x - y, down the screen x + y
function headingOf(f, dx, dy, iso) {
  const a = iso ? dx - dy : dx, b = iso ? (dx + dy) * 0.5 : dy;
  if (Math.abs(a) + Math.abs(b) < 1e-4) return f.hd || 'S';
  const k = f.hd === 'S' ? 1.4 : 0.8;
  return f.hd = Math.abs(b) > Math.abs(a) * k ? (b > 0 ? 'F' : 'B') : 'S';
}
// what a worker carries home from the work, by the job and the pose at it
const loadOf = (f, season) => f.job === 'field' ? (season >= 1 && season <= 2 ? 'sheaf' : null) : f.job === 'wood' ? (f.pose === 'axe' ? 'logs' : f.pose === 'pick' ? 'stone' : null)
  : f.job === 'fish' ? 'fish' : f.job === 'hunt' ? 'hides' : f.job === 'build' ? 'logs' : null;
// what each work wears: a straw hat in the fields, a leather apron at the forge and the tannery, a cap at the boats, a spear for the hunt
const OUTFIT = { field: 1, smithy: 2, tannery: 2, fish: 3, hunt: 4 };
const STEP = [1, 2, 3, 0]; // the walk: one foot out, passing, the other out, passing
const WORKSHOPS = { tannery: 'scrape', weaver: 'loom', smithy: 'hammer' };
// where the crew of each workshop stands, as drawn in art.js before the building is turned to its road:
// [x, y from the yard's centre (the tile's centre, 8 px up), pose, facing], in the order hands are taken on
const STATIONS = {
  weaver: [[3, 4, 'loomBare', -1], [4, 9, 'loomBare', 1], [-3, 10, 'reap', -1], [9, 11, 'loomBare', 1], [-10, 11, 'reap', 1]],
  tannery: [[-2, 9, 'scrapeBare', -1], [4, 4, 'reap', 1], [8, 9, 'scrapeBare', -1], [10, 1, 'reap', -1], [-13, 9, 'scrapeBare', 1]],
  smithy: [[-8, 8, 'hammerBare', 1], [-1, 5, 'scrapeBare', -1], [9, 0, 'hoe', -1], [5, 12, 'reap', -1], [-11, 3, 'idle', 1]],
};
const DIG = { quarry: 'pick', claypit: 'pick', mine: 'pick', peatbank: 'hoe' };

// A small fixed hash in [0, 1): jitter without Math.random.
const hash = (a, b, c = 0) => { let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function makeFolk(THREE, scene, world, opts = {}) {
  const { N, TILE: T, tiles } = world;
  const order = opts.renderOrder ?? 4.5;
  const tileAt = (x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx < 0 || ty < 0 || tx >= N || ty >= N ? WATER : tiles[ty * N + tx]; };
  const dry = (x, y) => !block[cellOf(x, y)] && !solid[cellOf(x, y)] && standClear(x, y) && tileAt(x, y) !== WATER && tileAt(x - 2, y) !== WATER && tileAt(x + 2, y) !== WATER && tileAt(x, y - 3) !== WATER && tileAt(x, y + 1) !== WATER;
  const dockObj = world.objects.find(o => o.type === 'dock');
  const boatObj = world.objects.find(o => o.type === 'boat');
  const DIR = (dockObj && dockObj.dir) || 1; // the dock runs out east (1) or west (-1) from its foot
  const mainRoads = world.roads.filter(r => r.kind === 'road');
  // water lies east of the coast line; the dock is the one dry way out over it
  const coastX = world.coastX;
  const shoreAt = y => coastX[Math.max(0, Math.min(N - 1, Math.floor(y / T)))] * T;
  const onDock = (x, y) => !!dockObj && Math.abs(y - dockObj.y) < 5 && (x - dockObj.x) * DIR >= -dockObj.size / 2 - 2 && (x - dockObj.x) * DIR <= dockObj.size / 2 - 2;
  const wet = (x, y) => tileAt(x, y) === WATER && !onDock(x, y);
  // iso: those on the dock stand on its raised deck (stepping up over its first px), the rower sits on the boat's floor
  const DZ = opts.dockZ || 0, BOAT_FLOOR = 0.6;
  const liftAt = (x, y) => {
    if (!DZ || !dockObj) return 0;
    if (boatObj && Math.hypot(x - (boatObj.x - 2 * DIR), y - (boatObj.y + 3)) < 3) return BOAT_FLOOR;
    if (Math.abs(y - dockObj.y) >= 6) return 0;
    // u runs along the dock from its foot on the shore (u0) out over the water (u1), east or west
    const u = (x - dockObj.x) * DIR, u0 = -dockObj.size / 2, u1 = u0 + dockObj.size;
    return u > u1 ? 0 : u >= u0 + 1 ? DZ : u > u0 - 3 ? DZ * (u - u0 + 3) / 4 : 0;
  };
  // a straight walk from a to b that never leaves dry land
  const dryLine = (ax, ay, bx, by) => { for (let u = 0.2; u < 1; u += 0.2) if (wet(ax + (bx - ax) * u, ay + (by - ay) * u)) return false; return !wet(bx, by); };
  // bend a path so it keeps to the land: anyone starting on the water (the boat) steps onto the dock first,
  // and any stretch that would cross a bay is pulled back along the shore
  function landPath(p) {
    if (dockObj && wet(p[0][0], p[0][1])) {
      const tip = dockObj.x + DIR * (dockObj.size / 2 - 6), dx = DIR > 0 ? Math.min(p[0][0], tip) : Math.max(p[0][0], tip);
      p = [p[0], [dx, dockObj.y], [dockObj.x - DIR * (dockObj.size / 2 + 4), dockObj.y], ...p.slice(1)];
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
  // the houses and buildings as they stand, each a turned box ({x, y, hx, hy, rot}); none may be stood or walked on
  let boxes = [];
  const houseInfo = new Map(); // 'x,y' -> [w, h, rot] for the houses of the world (the old village's)
  for (const o of world.objects || []) if (o.type === 'house') { const hs = HOUSE_SIZES[o.variant] || [o.size, o.size * 0.75]; houseInfo.set(o.x + ',' + o.y, [hs[0], hs[1], o.rot || 0]); }
  // feet a step clear of every box, and the body beside a box not drawn over its roof
  const standClear = (x, y) => { for (const b of boxes) { if (Math.abs(x - b.x) > 40 || Math.abs(y - b.y) > 40) continue;
    if (offBox(b, x, y) < 3 || offBox(b, x - 3, y - 6) < 1 || offBox(b, x + 3, y - 6) < 1) return false; } return true; };
  let homesKey = '';
  let homes = []; // the huts or tents now standing, for a hamlet or a band, where folk go in and come out

  // --- finding the way: a grid of 4 px cells, blocked by water and by the houses and huts standing now ---
  const G = SIZE / 4, block = new Uint8Array(G * G), solid = new Uint8Array(G * G), road = new Uint8Array(G * G);
  const cellOf = (x, y) => Math.max(0, Math.min(G - 1, Math.floor(y / 4))) * G + Math.max(0, Math.min(G - 1, Math.floor(x / 4)));
  const blocked = (x, y) => x < 0 || y < 0 || x >= SIZE || y >= SIZE || block[cellOf(x, y)] === 1;
  for (const r of world.roads) {
    if (r.kind === 'track') continue;
    const P = r.shown || r.pts;
    for (let i = 1; i < P.length; i++) {
      const [ax, ay] = P[i - 1], [bx, by] = P[i], n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2), w = r.w / 2;
      for (let j = 0; j <= n; j++) {
        const x = ax + (bx - ax) * j / n, y = ay + (by - ay) * j / n;
        for (let oy = -w; oy <= w; oy += 2) for (let ox = -w; ox <= w; ox += 2) { const X = x + ox, Y = y + oy; if (X >= 0 && Y >= 0 && X < SIZE && Y < SIZE) road[cellOf(X, Y)] = 1; }
      }
    }
  }
  function markBlocks() {
    // water blocks the way, except where a road fords a river: there the folk wade over by the road
    for (let cy = 0; cy < G; cy++) for (let cx = 0; cx < G; cx++) block[cy * G + cx] = !road[cy * G + cx] && wet(cx * 4 + 2, cy * 4 + 2) ? 1 : 0;
    // no one is set down to stand anywhere on a roof: the whole of each, with a margin
    solid.fill(0);
    // nor on the well in the village square
    if (world.village) for (let y = world.village.y - 6; y <= world.village.y + 5; y += 2) for (let x = world.village.x - 6; x <= world.village.x + 6; x += 2) solid[cellOf(x, y)] = 1;
    // every house and building blocks the way: its turned box and a margin (cells whose middle lies within 4 px)
    for (const b of boxes) {
      const R = Math.hypot(b.hx, b.hy) + 6;
      for (let cy = Math.max(0, Math.floor((b.y - R) / 4)); cy <= Math.min(G - 1, Math.floor((b.y + R) / 4)); cy++)
        for (let cx = Math.max(0, Math.floor((b.x - R) / 4)); cx <= Math.min(G - 1, Math.floor((b.x + R) / 4)); cx++)
          if (block[cy * G + cx] === 1) continue;
          else { const d = offBox(b, cx * 4 + 2, cy * 4 + 2); if (d < 0.5) block[cy * G + cx] = 1; /* the roof: never */ else if (d < 3) block[cy * G + cx] = 2; /* close by the wall: only to squeeze out of a shut yard */ }
    }
  }
  // the ground a walker can get to from the village's heart (squeezing past the eaves if need be); a yard shut in
  // all round by houses, or land over water with no ford, is out of reach, so no one is set down there to be stranded
  const reach = new Uint8Array(G * G);
  let anyReach = false;
  function markReach(x, y) {
    reach.fill(0); anyReach = false;
    const s = openCell(x, y);
    if (s < 0) return;
    const q = [s]; reach[s] = 1; anyReach = true;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], cx = i % G, cy = (i / G) | 0;
      for (const [dx, dy] of STEPS) {
        const X = cx + dx, Y = cy + dy;
        if (X < 0 || Y < 0 || X >= G || Y >= G) continue;
        const j = Y * G + X;
        if (reach[j] || block[j] === 1 || (dx && dy && (block[cy * G + X] === 1 || block[Y * G + cx] === 1))) continue;
        reach[j] = 1; q.push(j);
      }
    }
  }
  const reachable = (x, y) => { if (!anyReach) return true; const c = openCell(x, y); return c >= 0 && reach[c] === 1; };
  // a straight walk from a to b that crosses no water and no house
  const clearLine = (ax, ay, bx, by) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 2.5); for (let j = 1; j <= n; j++) if (blocked(ax + (bx - ax) * j / n, ay + (by - ay) * j / n)) return false; return true; };
  // the nearest open cell to a spot (a door lies against its house)
  function openCell(x, y) {
    const c0 = cellOf(x, y);
    if (!block[c0]) return c0;
    const cx = c0 % G, cy = (c0 / G) | 0;
    for (let r = 1; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const X = cx + dx, Y = cy + dy;
      if (X >= 0 && Y >= 0 && X < G && Y < G && !block[Y * G + X]) return Y * G + X;
    }
    return -1;
  }
  const gS = new Float32Array(G * G), came = new Int32Array(G * G), seen = new Uint32Array(G * G);
  let stamp = 0;
  const heap = [];
  const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  // the way between two spots over open ground, keeping to the roads where they serve; null if there is none
  let shut = false; // the last search failed for want of a way out (a closed yard), not for want of time
  function findWay(ax, ay, bx, by) {
    // a door may open into a yard shut in by the houses about it: then try a step further out
    for (const [ox, oy] of [[0, 0], [0, 6], [6, 4], [-6, 4]]) {
      const w = findWay1(ax + ox, ay + oy, bx, by);
      if (w) { w[0] = [ax, ay]; return w; }
      if (!shut) break; // the search ran out of room, not of road: another start will fare no better
    }
    // a yard shut in by close-set houses: squeeze out under the eaves
    const w = findWay1(ax, ay, bx, by, true);
    if (w) { w[0] = [ax, ay]; return w; }
    return null;
  }
  function findWay1(ax, ay, bx, by, loose = false) {
    const stop = loose ? j => block[j] === 1 : j => block[j] !== 0;
    const s = openCell(ax, ay), g = openCell(bx, by);
    if (s < 0 || g < 0) return null;
    const gx = g % G, gy = (g / G) | 0;
    stamp++; heap.length = 0;
    seen[s] = stamp; gS[s] = 0; came[s] = -1; push(0, s);
    const sx = s % G, sy = (s / G) | 0, budget = loose && anyReach ? G * G : Math.min(40000, 4000 + 60 * (Math.abs(sx - gx) + Math.abs(sy - gy)));
    let found = s === g, n = 0;
    while (heap.length && !found && n++ < budget) {
      const [, i] = pop(), x = i % G, y = (i / G) | 0;
      for (const [dx, dy, d] of STEPS) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= G || Y >= G) continue;
        const j = Y * G + X;
        if (stop(j) || (dx && dy && (stop(y * G + X) || stop(Y * G + x)))) continue;
        const ng = gS[i] + d * (road[j] ? 1 : 1.6);
        if (seen[j] === stamp && gS[j] <= ng) continue;
        seen[j] = stamp; gS[j] = ng; came[j] = i;
        if (j === g) { found = true; break; }
        const hx = Math.abs(X - gx), hy = Math.abs(Y - gy);
        push(ng + 1.5 * (Math.max(hx, hy) + 0.414 * Math.min(hx, hy)), j);
      }
    }
    if (!found) { shut = n < budget; return null; }
    const cells = [];
    for (let i = g; i !== -1; i = came[i]) cells.push([(i % G) * 4 + 2, ((i / G) | 0) * 4 + 2]);
    cells.reverse();
    // pull the line straight wherever nothing stands in the way, but not across open grass far from the road
    const pts = [[ax, ay]];
    let k = 0;
    while (k < cells.length - 1) {
      let j = cells.length - 1;
      while (j > k + 1 && !(Math.hypot(cells[j][0] - cells[k][0], cells[j][1] - cells[k][1]) < 70 && clearLine(cells[k][0], cells[k][1], cells[j][0], cells[j][1]))) j--;
      pts.push(cells[j]); k = j;
    }
    pts.push([bx, by]);
    return pts;
  }
  // the doors of the houses standing now, the nearest the village's heart first, where folk come out and go in
  let doors = [];

  // --- the mesh: one instanced quad per figure or sheep, its cell picked per instance ---
  const [cw, ch] = FOLK_CELL, MAX = CAP + SHEEP + 90; // room besides for those walking home when their work ends
  // drawn at the headman's scale (revamp.js HS 0.75), so a fine px of a villager is a fine px of his (2026-12-05)
  const FS = 0.75;
  const geo = new THREE.PlaneGeometry(cw * FS, ch * FS).translate(0, (ch / 2 - FOLK_FOOT) * FS, 0); // feet at the origin
  const cell = new Float32Array(MAX * 2);
  const cellAttr = new THREE.InstancedBufferAttribute(cell, 2);
  cellAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aCell', cellAttr);
  // both sides: a figure facing left is its quad mirrored, which turns it face down
  const ISO = !!opts.iso, ISO_R = Math.SQRT1_2, ISO_UP = 1 / Math.cos(Math.PI / 6);
  const folkTex = toTexture(drawFolkSheet());
  // folk show only close up, so no smaller levels: a quarter less to hold on the card
  folkTex.generateMipmaps = false; folkTex.minFilter = THREE.NearestFilter;
  const mat = new THREE.MeshBasicMaterial({ map: folkTex, transparent: true, depthTest: ISO, depthWrite: false, side: THREE.DoubleSide });
  // Each figure casts its shadow down and to the right, as the houses and trees do, worked out in the shader:
  // a pixel of ground takes shadow from the pixel of the figure the light passes through on its way there,
  // so the shadow keeps the figure's shape, and keeps its way however the figure faces.
  const FW = cw * RES, FH = ch * RES, FOOTY = FH - FOLK_FOOT * RES - 0.5, SL = 0.45, GR = RES / 2; // GR: fine px to the old grain
  // iso: the light comes from the west, so the shadow lies on the ground off to the right and only a little
  // toward the viewer; flat on the ground it hugs the feet instead of hanging below them
  const SLX = ISO ? 0.4 : SL, SLY = ISO ? 0.25 : SL;
  const f1 = v => v.toFixed(4);
  mat.onBeforeCompile = sh => {
    if (opts.tint) sh.uniforms.uGround = opts.tint;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nvarying vec2 vLoc; varying vec2 vCellF; varying float vFace;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvLoc = uv; vCellF = aCell; vFace = instanceMatrix[0][0];')
      .replace('#include <project_vertex>', `#include <project_vertex>
        ${ISO ? `{ vec4 foot_ = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          gl_Position.z = foot_.z / foot_.w * gl_Position.w; }  // iso: the whole figure at the depth of its feet, so walls hide it or not as a whole` : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vLoc; varying vec2 vCellF; varying float vFace;
        ${opts.tint ? 'uniform vec3 uGround;' : ''}`)
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
        vec4 folkAt(vec2 q) { return texture2D(map, (vCellF + vec2(q.x / ${f1(FW)}, 1.0 - q.y / ${f1(FH)})) * vec2(${(1 / FOLK_COLS).toFixed(8)}, ${(1 / FOLK_ROWS).toFixed(8)})); }`)
      .replace('#include <map_fragment>', `
        vec2 q = floor(vec2(vLoc.x * ${f1(FW)}, (1.0 - vLoc.y) * ${f1(FH)})) + 0.5;
        vec4 tc = folkAt(q);
        if (tc.a < 0.5) {
          tc = vec4(0.0);
          float h = (q.y - ${f1(FOOTY)}) / ${f1(SLY)};
          if (h > -0.5) {
            vec2 s = floor(vec2(q.x - sign(vFace) * ${f1(SLX)} * h, ${f1(FOOTY)} - h)) + 0.5;
            if (s.x > 0.0 && s.x < ${f1(FW)} && s.y > 0.0 && folkAt(s).a > 0.5) tc = vec4(0.06, 0.07, 0.02, 0.3);
          }${ISO ? `
          // iso: a darker touch right under the feet, so the figure meets the ground
          if (q.y > ${f1(FOOTY - 1.5 * GR)} && q.y < ${f1(FOOTY + 2.5 * GR)}) {
            float a = 0.0;
            for (int k = -${GR}; k <= ${GR}; k++) for (int j = 1; j <= ${3 * GR}; j++) a += folkAt(vec2(q.x + float(k), floor(q.y) + 0.5 - float(j))).a * step(q.y - float(j), ${f1(FOOTY)});
            if (a > 0.5) tc = vec4(0.05, 0.06, 0.02, 0.42);
          }` : ''}
        }
        ${opts.tint ? 'tc.rgb *= mix(vec3(1.0), uGround, 0.75);' : ''}
        diffuseColor *= tc;`);
  };
  mat.customProgramCacheKey = () => 'folk3' + (ISO ? '-iso' : '') + (opts.tint ? '-tint' : '');
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.renderOrder = order; mesh.visible = false;
  mesh.count = 0;
  scene.add(mesh);
  const M = mesh.instanceMatrix.array;
  for (let i = 0; i < MAX; i++) { const o = i * 16; M[o] = 1; M[o + 5] = 1; M[o + 10] = 1; M[o + 15] = 1; }
  // a trading boat, out past the dock and off the edge of the map and back, in a season boats cross (sea neighbour)
  const tradeBoat = boatObj ? new THREE.Mesh(new THREE.PlaneGeometry(...sizeOf(drawBoat())).translate(1, -1, 0),
    new THREE.MeshBasicMaterial({ map: toTexture(drawBoat()), transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })) : null;
  if (tradeBoat) { tradeBoat.renderOrder = order - 0.05; tradeBoat.visible = false; scene.add(tradeBoat); }
  let sail = null; // { x0, y, x1, t0 } while a boat is out
  const sailC = () => Math.max(opts.period ? opts.period() : 6, 2, sail ? 2 * Math.abs(sail.x1 - sail.x0) / CARRY_PACE + 3 : 0);

  // --- the figures, rebuilt each season ---
  const posX = new Float32Array(MAX), posY = new Float32Array(MAX), faceAt = new Float32Array(MAX).fill(1), rowAt = new Float32Array(MAX), colAt = new Float32Array(MAX);
  const drawOrder = []; // the figures drawn from the back to the front, so a nearer one stands over a farther one
  let havePos = false;
  const figs = []; // { job, pose, x, y, path, len, t0, wander: {cx, cy, r, far}, face, row, rate, ph, sheep }
  const byJob = {};
  const K = [];
  let keySim = null, keySt = null, lastChange = -1e9, shown = false;

  const taken = [];
  const free = (x, y, gap) => { for (const p of taken) if (Math.abs(p[0] - x) < gap && Math.abs(p[1] - y) < gap * 0.7) return false; return true; };
  // a free dry spot near (x, y), tried on a small spiral
  function spotNear(x, y, gap = 5, maxR = 40, salt = 0, ok = null) {
    // (a spot the folk can walk to first; only where there is none, one they cannot)
    for (let pass = 0; pass < 2; pass++)
      for (let k = 0; k < 120; k++) {
        const r = k === 0 ? 0 : 2 + gap * 0.5 * Math.sqrt(k), a = k * 2.39996 + salt;
        if (r > maxR) break;
        const px = Math.round(x + Math.cos(a) * r), py = Math.round(y + Math.sin(a) * r);
        if (dry(px, py) && (pass || reachable(px, py)) && free(px, py, gap) && (!ok || ok(px, py))) { taken.push([px, py]); return [px, py]; }
      }
    return null;
  }
  // the way from one spot to another, round the houses and the water and by the roads where they serve
  let rebuildMs = 0;
  let routes = 0, noWay = 0; // for the checks: how many walks found no way
  function route(hx, hy, x, y) {
    const way = reachable(hx, hy) === reachable(x, y) ? findWay(hx, hy, x, y) : null;
    const path = way || [[hx, hy]];
    routes++; if (!way) noWay++;
    // no way round: walk straight only where nothing stands between, else simply be there
    if (!way) { if (clearLine(hx, hy, x, y)) path.push([x, y]); else { path[0] = [x, y]; } }
    const lp = landPath(path);
    path.length = 0; path.push(...lp);
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
    return { path, len, none: !way };
  }

  function rebuild(sim, t) {
    const st = sim.settlements[0], season = sim.season, winter = season === 3;
    // where everyone stands now, so no one jumps when the season turns
    const keep = havePos && lastChange > -1e8;
    const old = keep ? figs.map((f, i) => ({ job: f.job, look: f.look, x: posX[i], y: posY[i], inside: faceAt[i] === 0, home: !!(f.gone && t >= f.t0 + f.len / WALK), used: false })) : [];
    // the same hand at the same work as last season carries on as it was
    const prev = new Map();
    if (keep) figs.forEach((f, i) => { if (f.key && !f.gone) prev.set(f.key, { f, o: old[i] }); });
    figs.length = 0; taken.length = 0;
    for (const k in byJob) delete byJob[k];
    const ragged = (st.clad ?? 1) < 0.5;
    // the settlement's heart, moved ashore if it lies right at the water's edge
    const hy = st.y, hx = Math.min(st.x, Math.min(shoreAt(hy - 3), shoreAt(hy), shoreAt(hy + 3)) - 6);
    // seasons passing quickly: the folk are simply at work
    lastChange = t;
    const town = sim.start === 'farm' && st.kind === 'village';
    homes = opts.homes ? opts.homes() : [];
    const hk = homes.map(h => (h.x | 0) + ',' + (h.y | 0)).join(';'), homesMoved = hk !== homesKey;
    homesKey = hk;
    const sh = new Map(); for (const h of st.homes || []) if (HOUSE_SIZES[h.v]) sh.set(h.x + ',' + h.y, [HOUSE_SIZES[h.v][0], HOUSE_SIZES[h.v][1], h.rot || 0]);
    const homeBox = h => { const k = h.x + ',' + h.y, i = h.w ? [h.w, h.h, h.rot || 0] : houseInfo.get(k) || sh.get(k) || (h.size ? [h.size, h.size * 0.75, 0] : [10, 8, 0]);
      return { x: h.x, y: h.y, hx: i[0] / 2 + 1, hy: i[1] / 2 + 1, rot: i[2] }; };
    const hb = homes.map(homeBox);
    boxes = hb.slice();
    for (const b of st.buildings || []) if (b.built) boxes.push(boxOf(world, b));
    for (const w of st.works || []) if (w.tile != null) { const b = buildingBox(world, w.type, w.tile, w.rot || 0); b.hx = Math.min(b.hx, 6); b.hy = Math.min(b.hy, 6); boxes.push(b); }
    // iso: the blocks stand square to the grid, so the folk keep off them as drawn, with a step more for the eaves
    if (ISO) for (const b of boxes) { b.rot = snapTurn(b.rot || 0); b.hx += 1.5; b.hy += 1.5; }
    markBlocks();
    markReach(hx, hy);
    // each door a step out from the house front (the side the house faces, turned with it)
    doors = hb.map(b => { const d = b.hy + 4; return [b.x - Math.sin(b.rot) * d, b.y + Math.cos(b.rot) * d]; }).sort((a, b) => Math.hypot(a[0] - hx, a[1] - hy) - Math.hypot(b[0] - hx, b[1] - hy)).slice(0, 40);
    const HOME = town ? world.village.r * 0.6 : st.kind === 'band' ? 30 : 50;
    const jobs = []; // [name, hands, place(i, n) -> fig fields]
    let offFields = null, flocked = [];
    // inside a pasture's walls, with the whole sprite a step clear of them
    const insideOf = p => { const S = new Set(p.tiles), inT = (x, y) => S.has(Math.floor(y / T) * N + Math.floor(x / T));
      return (x, y) => inT(x - 8, y) && inT(x + 8, y) && inT(x, y - 11) && inT(x - 8, y - 9) && inT(x + 8, y - 9) && inT(x, y + 4) && inT(x - 7, y + 3) && inT(x + 7, y + 3); };
    // the band dresses in hides; a village in dyed wool, the elders about the houses
    const lookFor = (job, id) => { const h = hash(id, 9, st.x | 0); return st.kind === 'band' ? 6 + Math.floor(h * 2) : Math.floor(h * (job === 'home' ? 6 : 5)); };
    const add = (name, hands, place) => { if (hands > 0.01) jobs.push({ name, hands, place }); };

    if (st.kind === 'band') {
      const grown = st.bands[2] + st.bands[3], youngOld = (st.bands[1] + st.bands[4]) * 0.3;
      add('hearth', 2 * PER, i => { const s = spotNear(hx + (i ? 7 : -6), hy + 5, 4, 14); return s && { pose: 'reap', x: s[0], y: s[1], face: i ? -1 : 1 }; });
      add('hunt', grown * 0.4, (i, n) => {
        const a = (i / n) * 6.28 + hash(i, 5) * 1.5;
        let cx = hx + Math.cos(a) * 40, cy = hy + Math.sin(a) * 40;
        if (!dryLine(hx, hy, cx, cy)) { cx = hx; cy = hy; }
        // they gather round the hearth, not in it, before setting out
        const s = spotNear(hx + Math.cos(a) * 15, hy + 5 + Math.sin(a) * 10, 3, 14, i) || [hx, hy];
        return { pose: 'idle', x: s[0], y: s[1], wander: { cx, cy, r: 90, far: 1 } };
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
      const sownSet = new Set(sownTiles), onSown = (x, y) => sownSet.has(Math.floor(y / T) * N + Math.floor(x / T));
      add('field', (st.sown || 0) * fieldHands, (i, n) => {
        const pt = sownPlots[Math.floor(i / 3) % Math.max(1, sownPlots.length)] || sownTiles;
        const tl = pt[Math.floor(pt.length * (0.3 + 0.4 * hash(i, 1)))] ?? pt[0];
        const s = spotNear((tl % N) * T + 3 + hash(i, 2) * 10, Math.floor(tl / N) * T + 5 + hash(i, 3) * 10, 5, 16, i, onSown);
        return s && { pose: season === 2 ? 'reap' : 'hoe', x: s[0], y: s[1], wander: { cx: s[0], cy: s[1], r: 8, P: 11, ok: onSown } };
      });
      // the works
      for (const w of st.works || []) {
        if (!(w.hands > 0)) continue;
        if (w.type === 'wood') {
          const felled = new Set(Object.keys(st.felled || {}).map(Number));
          const up = (w.reach || []).filter(j => !(st.felled && j in st.felled)).slice(0, 10);
          add('wood', w.hands, (i, n) => {
            const tl = up.length ? up[(i * 3) % up.length] : w.tile;
            // at the edge of the standing wood, on open or cleared ground, facing the tree they fell
            const tx = (tl % N) * T + 8, ty = Math.floor(tl / N) * T + 10;
            // (within about a tile of the tree, never off in the open away from it)
            const s = spotNear(tx, ty, 6, 20, i, (x, y) => Math.hypot(x - tx, y - ty) <= 20 && (tileAt(x, y) !== FOREST || felled.has(Math.floor(y / T) * N + Math.floor(x / T))));
            return s && { pose: 'axe', x: s[0], y: s[1], face: tx >= s[0] ? 1 : -1 };
          });
        } else {
          const dep = world.deposits[w.dep], dt = dep ? dep.tiles : [w.tile];
          // on the deposit or within a tile of it
          const near = new Set(); for (const j of dt) for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) near.add(j + oy * N + ox);
          const atDep = (x, y) => near.has(Math.floor(y / T) * N + Math.floor(x / T));
          add(w.type, w.hands, i => {
            const tl = dt[(i * 5) % dt.length];
            const s = spotNear((tl % N) * T + 8, Math.floor(tl / N) * T + 10, 6, 24, i, atDep);
            return s && { pose: DIG[w.type], x: s[0], y: s[1] };
          });
        }
      }
      // the workshops: crews in the yard before the shed
      for (const b of st.buildings || []) {
        if (!b.built || !WORKSHOPS[b.type] || !(b.hands > 0)) continue;
        // each hand at a place in the yard where the work is drawn: the loom, the drying frames, the anvil
        const [ox, oy8] = pivotOf(world, b), oy = oy8 - 8, ca = Math.cos(b.rot || 0), sa = Math.sin(b.rot || 0);
        const ST = STATIONS[b.type];
        add(b.type, b.hands, i => {
          const [ux, uy, pose, face] = ST[i % ST.length], k = Math.floor(i / ST.length);
          const x = ox + ca * ux - sa * uy + k * 3, y = oy + sa * ux + ca * uy + k * 2;
          return { pose, x, y, face };
        });
      }
      // the builders: round the frame of a building being raised, hammering and carrying (Dustin 2026-12-04)
      for (const b of st.buildings || []) {
        const r = b.built && b.bloom ? null : b;
        if (!r || r.built || !(r.crew > 0)) continue;
        const bx = boxOf(world, r), ca = Math.cos(bx.rot || 0), sa = Math.sin(bx.rot || 0), n = Math.min(r.crew, 12);
        add('build', n, i => {
          // along the near long side, then the ends, then the far side, each a step out from the wall
          const side = [1, 0, 2, -1][i % 4], k = Math.floor(i / 4), t = ((k * 0.37 + i * 0.13) % 1) * 1.6 - 0.8;
          const [ux, uy] = side === 1 ? [t * bx.hx, bx.hy + 4] : side === -1 ? [t * bx.hx, -bx.hy - 4] : side === 0 ? [-bx.hx - 4, t * bx.hy] : [bx.hx + 4, t * bx.hy];
          const x = bx.x + ca * ux - sa * uy, y = bx.y + sa * ux + ca * uy;
          return { pose: i % 3 === 1 ? 'reap' : 'hammer', x, y, face: ux > 0 ? -1 : 1 };
        });
      }
      // fishing: one rows the boat, the rest mend gear on the shore by the dock
      // (the rest out along the dock at the nets and the catch, then a few at the dock's foot)
      if (st.dockHands > 0 && dockObj && boatObj) {
        const x0 = dockObj.x - DIR * dockObj.size / 2, along = Math.floor((dockObj.size - 14) / 7);
        add('fish', st.dockHands, i => {
          if (i === 0) return { pose: 'row', x: boatObj.x - 2 * DIR, y: boatObj.y + 3, boat: true };
          if (i <= along) return { pose: i % 3 === 2 ? 'hammer' : 'reap', x: x0 + DIR * (8 + (i - 1) * 7), y: dockObj.y + (i % 2 ? 1 : 4), face: (i % 2 ? 1 : -1) * DIR };
          const s = spotNear(x0 - 8 * DIR, dockObj.y + 6, 6, 22, i);
          return s && { pose: 'reap', x: s[0], y: s[1], face: DIR };
        });
      }
      // herders out on the grass past the fields
      if (st.herd > 0) {
        const fields = new Set([...st.fields, ...(st.coppices || []).flatMap(c => c.tiles), ...(st.pastures || []).flatMap(p => p.tiles)]), cx = hx / T, cy = hy / T;
        // (the common herd keeps off the fields, coppices and pastures, its whole body clear of them)
        const offT = (x, y) => !fields.has(Math.floor(y / T) * N + Math.floor(x / T));
        offFields = (x, y) => offT(x, y) && offT(x - 7, y) && offT(x + 7, y) && offT(x - 7, y - 8) && offT(x + 7, y - 8) && offT(x, y - 10) && offT(x, y + 3);
        let best = null, bs = 1e9;
        for (let ty = Math.floor(cy) - 16; ty <= cy + 16; ty++) for (let tx = Math.floor(cx) - 16; tx <= cx + 16; tx++) {
          const j = ty * N + tx;
          if (tx < 0 || ty < 0 || tx >= N || ty >= N || !world.farmable[j] || fields.has(j)) continue;
          const s = Math.abs(Math.hypot(tx - cx, ty - cy) - 11) + hash(tx, ty, world.seed) * 3;
          if (s < bs) { bs = s; best = [tx * T + 8, ty * T + 8]; }
        }
        if (best) add('herd', st.herd / 15, i => { const s = spotNear(best[0], best[1], 10, 30, i, offFields) || best; return { pose: 'idle', x: s[0], y: s[1], wander: { cx: s[0], cy: s[1], r: 16, ok: offFields }, sheep: 3 }; });
      }
      // a shepherd with the flock inside each hedged pasture
      flocked = (st.pastures || []).filter(p => p.hedged >= 1 && p.flock > 0 && p.tiles.length);
      const folds = flocked.filter(p => p.hands > 0);
      if (folds.length) add('flocks', folds.length, i => {
        const p = folds[i % folds.length], ok = insideOf(p);
        for (let q = 0; q < 40; q++) {
          const tl = p.tiles[Math.floor(hash(p.id, q, 91) * p.tiles.length)], x = Math.round((tl % N) * T + 2 + hash(p.id, q, 92) * 12), y = Math.round(Math.floor(tl / N) * T + 4 + hash(p.id, q, 93) * 10);
          if (ok(x, y) && dry(x, y)) return { pose: 'idle', x, y, wander: { cx: x, cy: y, r: 16, ok } };
        }
        return null;
      });
      // the folk about the houses: children at play, elders, mothers with babes, a few going to and fro
      const about = (st.bands[1] + st.bands[4]) * 0.8 + st.bands[0] * 0.2 + (st.bands[2] + st.bands[3]) * (winter ? 0.2 : 0.1);
      const R = town ? world.village.r * 0.55 : 60;
      add('home', Math.max(4, about), i => {
        const a = i * 2.39996 + hash(i, 21) * 0.5, r = R * Math.sqrt(0.08 + 0.92 * hash(i, 22));
        const d = doors.length ? doors[Math.floor(hash(i, 24) * Math.min(doors.length, 10 + st.houses))] : null;
        const s = d ? spotNear(d[0] + (hash(i, 25) - 0.5) * 10, d[1] + 5, 6, 20, i) : spotNear(hx + Math.cos(a) * r, hy + Math.sin(a) * r, 6, 24, i);
        if (!s || tileAt(s[0], s[1]) === FOREST) return null;
        // children play about; the rest stand and talk by the houses (tools are only for the workplaces)
        if (i % 3 === 1) return { pose: 'child', x: s[0], y: s[1], wander: { cx: s[0], cy: s[1], r: 18 } };
        if (i % 9 === 8) return { pose: 'idle', x: s[0], y: s[1], wander: { cx: hx, cy: hy, r: R } }; // going to and fro
        return { pose: 'idle', x: s[0], y: s[1], wander: { cx: s[0], cy: s[1], r: 10, P: 14 } };
      });
    }

    // carriers for the neighbour: on foot along the road to the waymark and back; by sea, a boat and its four
    const lastSail = sail; sail = null;
    const nb0 = (sim.neighbours || [])[0], carryN = (st.kind !== 'band' && st.jobsLast && st.jobsLast.hands && st.jobsLast.hands.carry) || 0;
    if (nb0 && !nb0.dead && carryN > 0) {
      if (nb0.way === 'sea' || (nb0.edge && nb0.edge.sea)) {
        if (tradeBoat && dockObj) {
          sail = { x0: boatObj.x + DIR * 14, y: boatObj.y + 22, x1: DIR > 0 ? SIZE + 24 : -24, t0: lastSail ? lastSail.t0 : t };
          add('carry', Math.min(2, carryN), i => ({ pose: 'row', x: sail.x0, y: sail.y, sail: i, carried: true }));
        }
      } else {
        const wm = waymarkAt(world, nb0);
        if (wm) {
          const r = route(hx, hy, wm[0] + (wm[0] < hx ? 8 : -8), wm[1] + 6);
          add('carry', Math.min(8, carryN), i => ({ pose: 'carry', x: hx, y: hy, trip: r, gap: i, carried: true }));
        }
      }
    }
    // a figure for about one hand, at least one for any work, no more than CAP in all
    let want = jobs.map(j => Math.max(1, Math.round(j.hands / PER)));
    const total = want.reduce((a, b) => a + b, 0);
    if (total > CAP) want = want.map(n => Math.max(1, Math.floor(n * CAP / total)));
    let flockN = 0; for (const p of flocked) flockN += p.flock | 0;
    let sheep = Math.min(SHEEP, flockN); // the pastures' flocks come first; the common herd has what is left
    jobs.forEach((j, ji) => {
      for (let i = 0; i < want[ji] && figs.length < CAP; i++) {
        const f = j.place(i, want[ji]);
        if (!f) continue;
        const id = figs.length;
        f.job = j.name; f.id = id;
        // grown folk at work; at home the elders too
        f.look = lookFor(j.name, id);
        f.row = folkRow(f.look, OUTFIT[j.name] || 0, winter, ragged);
        f.rate = f.pose === 'row' ? 1.3 : f.pose === 'loom' ? 1.6 : 2 + hash(id, 4) * 1.2;
        f.ph = hash(id, 6) * 10;
        f.face = f.face || (hash(id, 7) < 0.5 ? -1 : 1);
        f.path = null; f.len = 0; f.t0 = t; f.key = j.name + ':' + i;
        const p = prev.get(f.key);
        if (p && !p.o.used && Math.abs(p.f.x - f.x) < 1 && Math.abs(p.f.y - f.y) < 1 && p.f.pose === f.pose) {
          for (const k of ['id', 'ph', 'fromDoor', 'path', 'len', 't0', 'loop', 'loopT0', 'wander', 'look']) f[k] = p.f[k];
          if ((f.look >= 6) !== (st.kind === 'band')) f.look = lookFor(j.name, id); // settled folk take to wool
          f.row = folkRow(f.look, OUTFIT[j.name] || 0, winter, ragged);
          f.carried = true; p.o.used = true;
        }
        figs.push(f);
        byJob[j.name] = (byJob[j.name] || 0) + 1;
        if (f.sheep) for (let s = 0; s < f.sheep && sheep < SHEEP; s++, sheep++) figs.push({ job: 'sheep', key: 'sheep:' + sheep, id: 1000 + sheep, pose: 'sheep', ...(([x, y]) => ({ x, y }))(spotNear(f.x + (s - 1) * 7, f.y + 6, 4, 20, s, offFields) || [f.x, f.y]), row: sheepRow(sheep, season), rate: 0.7, ph: hash(sheep, 12) * 10, face: 1, path: null, len: 0, t0: t, wander: { cx: f.wander.cx, cy: f.wander.cy, r: 22, slow: 1, ok: offFields } });
      }
    });
    // each pasture's whole flock, every beast at its own spot inside the walls, the same from season to season
    { let n = 0;
      for (const p of flocked) {
        const ok = insideOf(p), mine = [];
        for (let s = 0; s < (p.flock | 0) && n < SHEEP; s++, n++) {
          let at = null;
          for (let q = 0; q < 60 && !at; q++) {
            const tl = p.tiles[Math.floor(hash(p.id, s, 100 + q) * p.tiles.length)];
            const x = Math.round((tl % N) * T + 1 + hash(p.id, s, 200 + q) * 14), y = Math.round(Math.floor(tl / N) * T + 1 + hash(p.id, s, 300 + q) * 14);
            if (ok(x, y) && mine.every(m => Math.abs(m[0] - x) >= 6 || Math.abs(m[1] - y) >= 4)) at = [x, y];
          }
          if (!at) continue;
          mine.push(at);
          const key = 'pas:' + p.id + ':' + s, id = 1000 + ((p.id * 37 + s) % 5000);
          const f = { job: 'sheep', key, id, pose: 'sheep', x: at[0], y: at[1], row: sheepRow(id, season), rate: 0.7, ph: hash(id, 12) * 10, face: hash(id, 7) < 0.5 ? -1 : 1, path: null, len: 0, t0: t,
            wander: { cx: at[0], cy: at[1], r: 3, slow: 1, P: 14, ok } };
          const pr = prev.get(key);
          // once in the pasture, it stays: carried on as it was, never walked in from elsewhere
          if (pr) { f.ph = pr.f.ph; f.face = pr.f.face; f.wander = pr.f.wander; pr.o.used = true; }
          f.carried = true; // a new beast is simply there in the fold, never driven in across the wall
          if (!pr) { f.wander.sx = at[0]; f.wander.sy = at[1]; f.wander.t0 = t + hash(id, 17) * 14; }
          figs.push(f);
        }
      }
    }

    function door(k) {
      // (each a step apart from the others there, so a crowd at one door is still so many folk)
      if (doors.length) { const d = doors[Math.floor(hash(k, 8) * doors.length)], x = d[0] + (hash(k, 61) - 0.5) * 12, y = d[1] + hash(k, 62) * 5; if (standClear(x, y) && reachable(x, y)) return [x, y];
        for (let q = 0; q < 24; q++) { const a = q * 2.39996, r = 2 + q * 0.7, X = d[0] + Math.cos(a) * r, Y = d[1] + Math.sin(a) * r; if (dry(X, Y) && reachable(X, Y)) return [X, Y]; }
        return [d[0], d[1]]; }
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
      // (only one who can walk there: anyone shut in a yard stays put, and someone else comes)
      const take = (f, pool) => { const fr = reachable(f.x, f.y); let best = null, bd = 1e9; for (const o of pool) { if (o.used || reachable(o.x, o.y) !== fr) continue; const d = Math.hypot(o.x - f.x, o.y - f.y); if (d < bd) { bd = d; best = o; } } if (best) best.used = true; return best; };
      const byJ = {};
      for (const o of old) (byJ[o.job] = byJ[o.job] || []).push(o);
      const from = new Map();
      for (const f of fresh) { const o = take(f, byJ[f.job] || []); if (o) from.set(f, o); }
      for (const f of fresh) if (!from.has(f) && f.job !== 'sheep') { const o = take(f, old.filter(q => q.job !== 'sheep')); if (o) from.set(f, o); }
      for (const f of fresh) {
        let sx, sy;
        const o = from.get(f);
        if (o) { sx = o.x; sy = o.y; }
        else if (f.job === 'sheep') continue; // a beast new to the herd is simply there with it, never driven out of a door
        else {
          [sx, sy] = door(f.id);
        }
        if (Math.hypot(sx - f.x, sy - f.y) < 2) continue;
        let r = route(sx, sy, f.x, f.y);
        // no way from where they stood after all: they stay there, and this one steps out of a door instead
        if (r.none && o) { o.used = false; from.delete(f); [sx, sy] = door(f.id); r = route(sx, sy, f.x, f.y); }
        const jx = (hash(f.id, 13) - 0.5) * 6, jy = (hash(f.id, 14) - 0.5) * 6;
        for (let q = 1; q < r.path.length - 1; q++) r.path[q] = [r.path[q][0] + jx, r.path[q][1] + jy];
        f.path = r.path; f.len = r.len; f.t0 = t + (o ? hash(f.id, 11) * 0.6 : hash(f.id, 11) * 3);
        f.fromDoor = !from.get(f); // standing at the door until they step out
      }
      // those with nothing to do this season walk home and stand about the door
      for (const o of old) {
        if (o.used || figs.length >= MAX) continue;
        // those already standing at a door stay where they are; the rest walk home
        const stay = o.home && standClear(o.x, o.y); // (unless a house has since gone up where they stood)
        let [dx, dy] = stay ? [o.x, o.y] : door(figs.length + 7);
        let r = stay ? { path: [[o.x, o.y]], len: 0 } : route(o.x, o.y, dx, dy);
        if (r.none) { dx = o.x; dy = o.y; r = { path: [[o.x, o.y]], len: 0 }; } // no way home from there: they stay where they are
        figs.push({ job: o.job, id: 2000 + figs.length, pose: o.job === 'sheep' ? 'sheep' : 'walk', x: dx, y: dy, path: r.path, len: r.len, t0: t, gone: true, key: 'gone:' + figs.length,
          row: o.job === 'sheep' ? sheepRow(o.id, season) : folkRow(o.look ?? lookFor(o.job, figs.length), OUTFIT[o.job] || 0, winter, ragged), look: o.look, rate: 2, ph: 0, face: 1 });
      }
    }
    // wanderers set off from where they arrive, each in its own time
    for (const f of figs) if (f.wander && !f.carried) { f.wander.sx = f.x; f.wander.sy = f.y; f.wander.t0 = f.t0 + f.len / WALK + hash(f.id, 17) * (f.wander.P || 7); }
    // workers go home and back again in turn, by the way the roads run
    // (when the houses have changed, those carried on keep their time in the round but take the new way)
    for (const f of figs) {
      if ((f.carried && !homesMoved) || f.boat || f.gone || !COMMUTE.has(f.job)) continue;
      // (a round whose door still stands and whose way is still open goes on as it was, so no one jumps mid-walk)
      if (f.carried && f.loop && doors.some(d => Math.hypot(d[0] - f.loop.path[0][0], d[1] - f.loop.path[0][1]) < 8) && f.loop.path.every(p => block[cellOf(p[0], p[1])] !== 1)) continue;
      const [dx, dy] = door(f.id + 50);
      const r = route(dx, dy, f.x, f.y);
      if (r.len < 24) { if (!f.carried) f.loop = null; continue; }
      if (!(f.carried && f.loop)) f.loopT0 = f.t0 + f.len / WALK - hash(f.id, 18) * AT_WORK * 0.9;
      f.loop = r;
    }
  }

  // a wandering spot k for figure f: dry ground near the centre
  const wp = [0, 0];
  // (each spot is kept once found, so a change in the houses about cannot shift a walker in mid-step)
  function wanderPoint(f, k) {
    const w = f.wander;
    if (k < 0) { wp[0] = w.sx ?? w.cx; wp[1] = w.sy ?? w.cy; return wp; }
    const memo = w.memo || (w.memo = new Map());
    const got = memo.get(k);
    if (got) { wp[0] = got[0]; wp[1] = got[1]; return wp; }
    pickWander(f, k);
    memo.set(k, [wp[0], wp[1]]);
    if (memo.size > 4) for (const key of memo.keys()) if (key < k - 2) memo.delete(key);
    return wp;
  }
  function pickWander(f, k) {
    const w = f.wander, pm = w.memo && w.memo.get(k - 1), px = pm ? pm[0] : w.sx ?? w.cx, py = pm ? pm[1] : w.sy ?? w.cy;
    for (let q = 0; q < 6; q++) {
      const far = w.far ? (k % 2 ? 0.25 : 1) : 1;
      const a = hash(f.id, k, 31 + q) * 6.28, r = (0.3 + 0.7 * hash(f.id, k, 47 + q)) * w.r * far;
      const x = Math.round(w.cx + Math.cos(a) * r), y = Math.round(w.cy + Math.sin(a) * r);
      if (dry(x, y) && clearLine(w.cx, w.cy, x, y) && clearLine(px, py, x, y) && (!w.ok || w.ok(x, y))) { wp[0] = x; wp[1] = y; return wp; }
    }
    wp[0] = px; wp[1] = py; return wp; // no clear way to anywhere new: stay put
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

  // someone the folk step aside for (the headman, revamp.js): measured across the screen (a) and into it (b), anyone
  // whose figure would cross his is drawn moved sideways till the two stand clear, so neither is drawn over the other
  const avoid = { x: 0, y: 0, w: 0, d: 28 };
  function place(i, x, y, face, col, row) {
    const o = i * 16;
    if (avoid.w) { const dx = x - avoid.x, dy = y - avoid.y, a = (dx - dy) * Math.SQRT1_2, b = (dx + dy) * Math.SQRT1_2;
      if (Math.abs(b) < avoid.d && Math.abs(a) < avoid.w) { const na = a < 0 ? -avoid.w : avoid.w, s2 = Math.SQRT1_2;
        x = avoid.x + (na + b) * s2; y = avoid.y + (b - na) * s2; } }
    if (ISO) {
      // iso: the figure stands up on its feet, square to the view (across the screen, up the screen), drawn
      // a little taller so the tilted camera shows it in its true shape; the feet stay on the ground point
      M[o] = face * ISO_R; M[o + 1] = face * ISO_R; M[o + 4] = 0; M[o + 5] = 0; M[o + 6] = ISO_UP;
      M[o + 8] = ISO_R; M[o + 9] = -ISO_R; M[o + 10] = 0;
      M[o + 12] = x; M[o + 13] = SIZE - y; M[o + 14] = liftAt(x, y);
    } else { M[o] = face; M[o + 5] = 1; M[o + 12] = Math.round(x); M[o + 13] = SIZE - Math.round(y); }
    cell[i * 2] = col; cell[i * 2 + 1] = FOLK_ROWS - 1 - row;
  }

  // the folk keep their own clock, which never leaps: a long frame (the season turning, the map redrawn) holds
  // everyone still for that moment rather than carrying them seconds on at once
  let ft = 0;
  function update(sim, t0, dt, scale) {
    const t = (ft += Math.min(Math.max(0, dt), 0.1));
    const st = sim.settlements[0];
    let built = 0;
    for (const b of st.buildings || []) if (b.built) built++;
    const k = K;
    const changed = sim !== keySim || st !== keySt || k[0] !== sim.year * 4 + sim.season || k[1] !== st.kind || k[2] !== (st.x | 0) || k[3] !== (st.y | 0) || k[4] !== (st.works || []).length || k[5] !== built || k[6] !== (opts.homes ? opts.homes().length : 0);
    if (changed) {
      if (sim !== keySim) lastChange = -1e9;
      keySim = sim; keySt = st; k[0] = sim.year * 4 + sim.season; k[1] = st.kind; k[2] = st.x | 0; k[3] = st.y | 0; k[4] = (st.works || []).length; k[5] = built; k[6] = opts.homes ? opts.homes().length : 0;
      const t1 = performance.now(); rebuild(sim, t); rebuildMs = Math.round(performance.now() - t1);
    }
    shown = scale > SHOW0;
    if (!shown) { mesh.visible = false; havePos = false; if (tradeBoat) tradeBoat.visible = false; return; }
    mesh.visible = true;
    mat.opacity = Math.min(1, (scale - SHOW0) / (SHOW1 - SHOW0));
    const n = figs.length;
    for (let i = 0; i < n; i++) {
      const f = figs[i];
      let x = f.x, y = f.y, face = f.face, moving = false, indoors = false, homeward = false;
      const e = t - f.t0;
      if (f.trip || f.sail != null) {
        // out over the first half of the season, back over the second, again each season's worth of time
        // (a long road is walked briskly, never faster than CARRY_PACE, so the round may take longer than the season)
        const L = f.trip ? f.trip.len : 0, C = f.trip ? Math.max(opts.period ? opts.period() : 6, 2, 2 * (L + 14 * f.gap) / CARRY_PACE + 3) : sailC(), tau = ((t - (f.trip || !sail ? f.t0 : sail.t0)) % C) / C;
        if (f.trip) {
          const d = Math.max(0, Math.min(L, (tau < 0.5 ? tau * 2 : (1 - tau) * 2) * (L + 14 * f.gap) - 7 * f.gap));
          along(f.trip.path, d, false); x = A[0] + (f.gap % 2 ? 2 : -1); y = A[1] + (f.gap % 3) - 1;
          face = tau < 0.5 ? A[2] : -A[2]; moving = d > 0 && d < L;
        } else if (sail) {
          const u = tau < 0.5 ? tau * 2 : (1 - tau) * 2, bx = sail.x0 + (sail.x1 - sail.x0) * u;
          const dir = (tau < 0.5 ? 1 : -1) * (sail.x1 > sail.x0 ? 1 : -1);
          x = bx - dir * (2 + f.sail * 8); y = sail.y + 3 - Math.sin(t * 1.3) * 0.6; face = dir;
        }
      } else if (f.path && e < f.len / WALK) {
        // on the way from where they stood; before setting off, they stand still
        along(f.path, Math.max(0, e) * WALK, false); x = A[0]; y = A[1];
        if (e > 0) { face = A[2]; moving = true; } else indoors = true; // standing where they were (or at the door), about to set off: no tools away from the work
      } else if (f.loop && t >= f.loopT0) {
        // the day's round: at the work, the walk home, a while about the door, the walk back
        const Lt = f.loop.len / WALK, C = AT_WORK + 2 * Lt + AT_HOME, tau = (t - f.loopT0) % C;
        if (tau < AT_WORK) { /* at work */ }
        else if (tau < AT_WORK + Lt) { along(f.loop.path, (tau - AT_WORK) * WALK, true); x = A[0]; y = A[1]; face = A[2]; moving = true; homeward = true; }
        else if (tau < AT_WORK + Lt + AT_HOME) { x = f.loop.path[0][0]; y = f.loop.path[0][1]; indoors = true; }
        else { along(f.loop.path, (tau - AT_WORK - Lt - AT_HOME) * WALK, false); x = A[0]; y = A[1]; face = A[2]; moving = true; }
      } else if (f.wander) {
        // amble from spot to spot, a while at each
        const P = f.wander.P || (f.wander.far ? 16 : f.wander.slow ? 9 : 7), tau = Math.max(0, t - f.wander.t0), kk = Math.floor(tau / P), within = tau - kk * P;
        const a0 = wanderPoint(f, kk - 1), ax = a0[0], ay = a0[1];
        const b = wanderPoint(f, kk);
        let bx = b[0], by = b[1]; const sp = f.wander.slow ? AMBLE * 0.6 : f.wander.far ? WALK : AMBLE;
        // never across the water: where the straight way would wet their feet, they go round by the middle
        const cx = f.wander.cx, cy = f.wander.cy, round = f.wander.rk === kk ? f.wander.rr : (f.wander.rk = kk, f.wander.rr = !clearLine(ax, ay, bx, by) && clearLine(ax, ay, cx, cy));
        // no way round either (a house between): they stay where they are this turn rather than walk over a roof
        if (!round && f.wander.rk === kk && !clearLine(ax, ay, bx, by)) { bx = ax; by = ay; }
        else if (round && !clearLine(cx, cy, bx, by)) { bx = cx; by = cy; }
        const L1 = round ? Math.hypot(cx - ax, cy - ay) : 0, L = L1 + Math.hypot(bx - (round ? cx : ax), by - (round ? cy : ay));
        const d = within * Math.max(sp, L / (P * 0.8)); // a long way is walked briskly, so no one is cut short at the turn
        if (round && d < L1) { const u = L1 ? d / L1 : 1; x = ax + (cx - ax) * u; y = ay + (cy - ay) * u; face = cx >= ax ? 1 : -1; }
        else { const fx = round ? cx : ax, fy = round ? cy : ay, L2 = L - L1, u = L2 ? Math.min(1, (d - L1) / L2) : 1; x = fx + (bx - fx) * u; y = fy + (by - fy) * u; if (L2) face = bx >= fx ? 1 : -1; }
        moving = d < L;
      }
      // standing folk stand still; only work and walking move the limbs
      const still = f.pose === 'idle' || f.pose === 'child' || f.pose === 'walk' || f.pose === 'carry';
      // four frames to a stroke of work; a sheep grazes, head down and up, slowly
      let col = POSE[f.pose] + (still ? 0 : f.pose === 'sheep' ? (Math.floor((t + f.ph) * 0.5) & 1) : (Math.floor((t + f.ph) * f.rate * 2) & 3));
      if (moving) col = f.pose === 'sheep' ? POSE.sheepWalk + (Math.floor((t + f.ph) * 7) & 3) : (f.pose === 'child' ? POSE.child : f.pose === 'carry' ? POSE.carry : POSE.walk) + STEP[Math.floor((t + f.ph) * 8) & 3];
      else if (f.pose === 'walk') col = POSE.idle;
      if (f.boat) { y -= Math.sin(t * 1.3) * 0.6; }
      posX[i] = x; posY[i] = y;
      // no one ever goes out of sight: those at home stand about their door until there is work again
      if ((indoors || (f.gone && t >= f.t0 + f.len / WALK)) && f.pose !== 'sheep') col = POSE.idle;
      if (f.job !== 'fish' && !f.boat && f.sail == null && block[cellOf(x, y)] === 1 && !wet(x, y)) {
        const c = openCell(x, y); if (c >= 0) { x = posX[i] = (c % G) * 4 + 2; y = posY[i] = ((c / G) | 0) * 4 + 2; }
      }
      let row = f.row;
      if (f.pose !== 'sheep' && !f.boat) {
        const hd = moving ? headingOf(f, x - (f.lx ?? x), y - (f.ly ?? y), ISO) : (f.hd = 'S');
        const fc = hd === 'F' ? 'front' : hd === 'B' ? 'back' : 'side';
        const ld = homeward && moving ? loadOf(f, sim.season) : null;
        if (ld) { row = folkLoadRow(f.row % FOLK_LOOKS, Math.floor(f.row / (FOLK_LOOKS * 5)) % 2 === 1, Math.floor(f.row / (FOLK_LOOKS * 10)) >= 1); col = folkLoadCol(ld, fc, col % FOLK_FRAMES); }
        else if (hd !== 'S' && moving) { const base = col - (col % FOLK_FRAMES); const p = base === POSE.child ? 'child' : base === POSE.carry ? 'carry' : 'walk'; col = POSE[p + hd] + (col % FOLK_FRAMES); }
        if (hd !== 'S' && moving) face = 1;
      }
      f.lx = x; f.ly = y;
      f.col = col;
      faceAt[i] = face; colAt[i] = col; rowAt[i] = row;
    }
    // they share one depth test without writing depth, so overlapping figures show in the order drawn:
    // farthest first (in iso the view looks from the south-east, so farther is less x + y; flat, less y)
    drawOrder.length = n;
    for (let i = 0; i < n; i++) drawOrder[i] = i;
    drawOrder.sort(ISO ? (a, b) => (posX[a] + posY[a]) - (posX[b] + posY[b]) || a - b : (a, b) => posY[a] - posY[b] || a - b);
    for (let k = 0; k < n; k++) { const i = drawOrder[k]; place(k, posX[i], posY[i], faceAt[i], colAt[i], rowAt[i]); }
    if (tradeBoat) {
      tradeBoat.visible = !!sail;
      if (sail) {
        const C = sailC(), tau = ((t - sail.t0) % C) / C, u = tau < 0.5 ? tau * 2 : (1 - tau) * 2;
        const dir = (tau < 0.5 ? 1 : -1) * (sail.x1 > sail.x0 ? 1 : -1);
        tradeBoat.position.set(sail.x0 + (sail.x1 - sail.x0) * u, SIZE - sail.y + Math.sin(t * 1.3) * 0.6, 0);
        tradeBoat.scale.x = dir;
      }
    }
    mesh.count = n; havePos = true;
    mesh.instanceMatrix.needsUpdate = true;
    cellAttr.needsUpdate = true;
  }

  function stats(withPos) {
    if (withPos === 3) return boxes.map(b => ({ ...b }));
    if (withPos === 4) { const on = []; for (let i = 0; i < figs.length; i++) { if (figs[i].job === 'fish') continue; const c = cellOf(posX[i], posY[i]); if (c >= 0 && block[c] === 1 && !wet(posX[i], posY[i]) && !figs[i].boat && figs[i].sail == null) on.push([figs[i].job, Math.round(posX[i]), Math.round(posY[i])]); } return on; }  // folk on a roof (checks)
    if (withPos === 2) return figs.map(f => [f.key, !!f.carried, !!f.path, !!f.fromDoor, Math.round(f.x), Math.round(f.y), f.wander ? [Math.round(f.wander.sx), Math.round(f.wander.sy), +(f.wander.t0||0).toFixed(1)] : null, +(f.t0||0).toFixed(1)]);
    if (withPos) return { n: figs.length, pos: figs.map((f, i) => [Math.round(posX[i]), Math.round(posY[i]), faceAt[i] === 0 ? 1 : 0, f.key || ('g' + i), f.col, f.job]) };
    return { rebuildMs, routes, noWay, shown: shown && mesh.visible, count: figs.filter(f => f.job !== 'sheep' && !f.gone).length, byJob: { ...byJob }, at: figs.filter(f => f.job !== 'sheep' && !f.gone).map(f => [f.job, Math.round(f.x), Math.round(f.y)]) };
  }
  return { update, stats, mesh, avoid };
}
