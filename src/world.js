// Builds the map data from a seed: terrain tiles, roads, and placed objects.
// Units: art pixels, origin top-left, y downwards. One tile is TILE px.
import { makeRng, valueNoise } from './rand.js';

export const TILE = 16;
export const N = 96;
export const SIZE = N * TILE;
export const GRASS = 0, WATER = 1, FOREST = 2;

// a quarter larger than first drawn, so the folk stand about two thirds of a wall (Dustin 2026-12-02: 'bigger buildings, same folk')
export const HOUSE_SIZES = [[12, 10], [15, 10], [15, 12], [18, 11], [20, 12], [25, 12], [32, 14]];

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  const x = ax + t * dx - px, y = ay + t * dy - py;
  return { d: Math.hypot(x, y), t };
}

export function distToRoad(road, x, y) {
  let best = { d: Infinity, ang: 0 };
  const p = road.pts;
  for (let i = 0; i < p.length - 1; i++) {
    const r = distToSeg(x, y, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
    if (r.d < best.d) best = { d: r.d, ang: Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]) };
  }
  return best;
}

// A wobbly polyline from a to b, points every `step` px.
function wobble(rng, ax, ay, bx, by, step, amp) {
  const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / step));
  const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1);
  const pts = [];
  let off = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (i > 0 && i < n) off = off * 0.5 + rng.range(-amp, amp); else off = 0;
    pts.push([ax + (bx - ax) * t + nx * off, ay + (by - ay) * t + ny * off]);
  }
  return pts;
}

// `land` (from homeland.js) gives the ground read off a region site; without it the old seeded map is made,
// exactly as before (old saves load on it).
export function generateWorld(seed, land = null) {
  const rng = makeRng(seed);
  const tiles = new Uint8Array(N * N);
  const shade = new Uint8Array(N * N);

  // Coast on the east: each row has a water line that wanders in blocky steps.
  const ph1 = rng.range(0, 6.28), ph2 = rng.range(0, 6.28), base = rng.range(0.7, 0.78) * N;
  const coastX = [];
  let jag = 0;
  for (let y = 0; y < N; y++) {
    if (rng.chance(0.35)) jag = rng.int(-1, 1);
    coastX.push(Math.round(base + 4 * Math.sin(y / 11 + ph1) + 2.5 * Math.sin(y / 5 + ph2) + jag));
  }
  const isWaterTile = land ? (tx, ty) => tx >= 0 && ty >= 0 && tx < N && ty < N && land.tiles[ty * N + tx] === WATER
    : (tx, ty) => tx >= coastX[Math.max(0, Math.min(N - 1, ty))];
  // what stops a main road: the sea and lakes; rivers are forded
  const stopsRoad = land ? (tx, ty) => isWaterTile(tx, ty) && land.wkind[ty * N + tx] !== 3 : isWaterTile;
  const rock = land ? land.rock : new Uint8Array(N * N);
  if (land) coastX.fill(N + 8);   // no single coast line on these maps

  const grassNoise = valueNoise(rng, 3.2), grassNoise2 = valueNoise(rng, 9);
  const forestNoise = valueNoise(rng, 9), forestNoise2 = valueNoise(rng, 3.5);

  // Village centre: west of the coast, away from map edges.
  let vty = rng.range(0.4, 0.6) * N, vtx = coastX[Math.round(Math.min(N - 1, vty))] - rng.range(13, 17);
  if (land) { vtx = land.centre.tx + 0.5; vty = land.centre.ty + 0.5; }
  const cx = vtx * TILE, cy = vty * TILE;
  const villageR = 10 * TILE;

  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    const i = ty * N + tx;
    const g = grassNoise(tx, ty) * 0.7 + grassNoise2(tx, ty) * 0.3 + rng.range(-0.08, 0.08);
    shade[i] = Math.max(0, Math.min(3, Math.floor(g * 4)));
    if (land) { tiles[i] = land.tiles[i]; continue; }
    if (isWaterTile(tx, ty)) { tiles[i] = WATER; continue; }
    const dv = Math.hypot(tx - vtx, ty - vty);
    const f = forestNoise(tx, ty) * 0.75 + forestNoise2(tx, ty) * 0.25 + (dv < 14 ? -0.5 : 0) - (dv < 22 ? 0.12 : 0);
    tiles[i] = f > 0.6 ? FOREST : GRASS;
  }

  const roads = [];
  const toEdge = (ang) => {
    // walk from the centre to the map edge or the coast
    let x = cx, y = cy;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    for (;;) {
      const nx = x + dx * 8, ny = y + dy * 8;
      if (nx < -24 || ny < -24 || nx > SIZE + 24 || ny > SIZE + 24) return [nx, ny, false];
      if (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE && stopsRoad(Math.floor(nx / TILE), Math.floor(ny / TILE))) return [x, y, true];
      x = nx; y = ny;
    }
  };
  const a0 = rng.range(0, Math.PI);
  let mainAngles = [a0, a0 + Math.PI + rng.range(-0.35, 0.35), a0 + Math.PI / 2 + rng.range(-0.3, 0.3), a0 - Math.PI / 2 + rng.range(-0.3, 0.3)];
  let toSite = [];
  if (land) { mainAngles = roadAngles(land, rng, cx, cy, stopsRoad); toSite = roadAngles.to; }
  for (const [k, a] of mainAngles.entries()) {
    const [ex, ey, sea] = toEdge(a);
    roads.push({ kind: 'road', w: 9, pts: wobble(rng, cx, cy, ex, ey, 90, 22), sea, ang: a, ...(toSite[k] != null ? { to: toSite[k] } : {}) });
  }

  // Dock: due east from the village to the shore (on a region site: the nearest shore with open water east or west).
  const dockTy = Math.max(4, Math.min(N - 5, Math.round(vty + rng.range(-8, 8))));
  let shoreX = coastX[dockTy] * TILE, dockY = dockTy * TILE + TILE / 2, dir = 1;
  const objects = [];
  const hasDock = !land || !!land.dock;
  if (land && land.dock) { dir = land.dock.dir; shoreX = (land.dock.tx + (dir > 0 ? 1 : 0)) * TILE; dockY = land.dock.ty * TILE + TILE / 2; }
  if (hasDock) {
    roads.push({ kind: 'path', w: 4, pts: wobble(rng, cx, cy, shoreX - 2 * dir, dockY, 60, 10) });
    const dockLen = 56;
    objects.push({ type: 'dock', x: shoreX + dir * (-6 + dockLen / 2), y: dockY, rot: 0, size: dockLen, variant: 0, dir });
    objects.push({ type: 'boat', x: shoreX + dir * (dockLen - 18), y: dockY + 13, rot: rng.range(-0.15, 0.15), size: 1, variant: 0, dir });
  }

  const onLand = (x, y) => x > 8 && y > 8 && x < SIZE - 8 && y < SIZE - 8 && !isWaterTile(Math.floor(x / TILE), Math.floor(y / TILE));
  const roadDist = (x, y) => {
    let best = { d: Infinity, ang: 0, road: null };
    for (const r of roads) { const q = distToRoad(r, x, y); const d = q.d - r.w / 2; if (d < best.d) best = { d, ang: q.ang, road: r }; }
    return best;
  };

  // Farmsteads with footpaths to the nearest road.
  const farms = [];
  for (let k = 0, tries = 0; k < 6 && tries < 200; tries++) {
    const a = rng.range(0, 6.28), r = rng.range(22, 38) * TILE;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (!onLand(x, y) || (land ? [[-3, 0], [3, 0], [0, -3], [0, 3]].some(([a, b]) => isWaterTile(Math.floor(x / TILE) + a, Math.floor(y / TILE) + b) || rock[Math.floor(y / TILE) * N + Math.floor(x / TILE)])
      : x > (coastX[Math.floor(y / TILE)] - 3) * TILE)) continue;
    if (farms.some(f => Math.hypot(f[0] - x, f[1] - y) < 12 * TILE)) continue;
    const rd = roadDist(x, y);
    if (rd.d < 30) continue;
    // nearest point on that road
    let bx = 0, by = 0, bd = Infinity;
    for (const p of rd.road.pts) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; bx = p[0]; by = p[1]; } }
    roads.push({ kind: 'path', w: 3, pts: wobble(rng, bx, by, x, y, 50, 12) });
    farms.push([x, y]);
    k++;
  }


  const plazaR = rng.range(26, 34);
  const plaza = { x: cx, y: cy, r: plazaR };

  // Houses along the roads near the crossroads.
  const houses = [];
  const fits = (x, y, rad) => {
    if (!onLand(x, y)) return false;
    if (land && [[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([a, b]) => !onLand(x + a * (rad + 3), y + b * (rad + 3)))) return false;   // the whole house on dry ground
    if (Math.hypot(x - cx, y - cy) < plazaR + rad) return false;
    if (houses.some(h => Math.hypot(h.x - x, h.y - y) < h.rad + rad + 1.5)) return false;
    if (objects.some(o => (o.type === 'windmill') && Math.hypot(o.x - x, o.y - y) < 20 + rad)) return false;
    return true;
  };
  const addHouse = (x, y, rot, vi) => {
    const [L, D] = HOUSE_SIZES[vi];
    const rad = Math.hypot(L, D) / 2 * 0.82;
    if (!fits(x, y, rad)) return false;
    // keep clear of all roads
    if (roadDist(x, y).d < D / 2 + 1) return false;
    houses.push({ x, y, rad });
    objects.push({ type: 'house', x, y, rot, size: L, variant: vi, tint: rng.int(0, 2) });
    return true;
  };

  // Windmill at the village edge, off the roads.
  for (let tries = 0; tries < 100; tries++) {
    const a = rng.range(0, 6.28), r = villageR * rng.range(0.85, 1.1);
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    if (!onLand(x, y) || roadDist(x, y).d < 24) continue;
    // the tower and its sails stand clear of water all round (region land only: the old map is kept as it was)
    if (land && [[-24, 0], [24, 0], [0, -24], [0, 24], [-17, -17], [17, -17], [-17, 17], [17, 17]].some(([u, v]) => !onLand(x + u, y + v))) continue;
    const t = tiles[Math.floor(y / TILE) * N + Math.floor(x / TILE)];
    if (t !== GRASS) continue;
    objects.push({ type: 'windmill', x, y, rot: 0, size: 1, variant: 0 });
    break;
  }

  const want = rng.int(60, 85);
  for (let tries = 0; tries < 6000 && houses.length < want; tries++) {
    const r = roads[rng.int(0, roads.length - 1)];
    if (r.kind === 'track') continue;
    const i = rng.int(0, r.pts.length - 2);
    const t = rng();
    const ax = r.pts[i][0], ay = r.pts[i][1], bx = r.pts[i + 1][0], by = r.pts[i + 1][1];
    const x0 = ax + (bx - ax) * t, y0 = ay + (by - ay) * t;
    const dc = Math.hypot(x0 - cx, y0 - cy);
    if (dc > villageR * 1.2 || rng() > (1.2 - dc / villageR) ** 2) continue;
    const ang = Math.atan2(by - ay, bx - ax);
    const side = rng.chance(0.5) ? 1 : -1;
    const big = dc < villageR * 0.5 && rng.chance(0.25);
    const vi = big ? rng.int(4, 6) : rng.int(0, 4);
    const D = HOUSE_SIZES[vi][1];
    const row = dc < villageR * 0.7 ? rng.int(0, 2) : (rng.chance(0.3) ? 1 : 0);
    const off = r.w / 2 + 2 + D / 2 + row * (D + 3);
    const nx = -Math.sin(ang) * off * side, ny = Math.cos(ang) * off * side;
    addHouse(x0 + nx, y0 + ny, ang + rng.range(-0.06, 0.06) + (rng.chance(0.1) ? Math.PI / 2 : 0), vi);
  }
  // Farmsteads: a hall and a barn or two at each path end.
  for (const [fx, fy] of farms) {
    const ang = rng.range(0, Math.PI);
    addHouse(fx, fy, ang, rng.int(4, 6));
    for (let k = 0; k < 3; k++) {
      const a2 = ang + rng.int(0, 3) * Math.PI / 2;
      addHouse(fx + Math.cos(a2) * 18, fy + Math.sin(a2) * 18, ang + Math.PI / 2 * rng.int(0, 1), rng.int(0, 3));
    }
  }

  // Trees: thick in forest tiles, scattered singly elsewhere; never on roads, houses or water.
  const treeOK = (x, y, rad) => onLand(x, y) && !rock[Math.floor(y / TILE) * N + Math.floor(x / TILE)] && roadDist(x, y).d > rad &&
    Math.hypot(x - cx, y - cy) > plazaR + 8 &&
    !houses.some(h => Math.hypot(h.x - x, h.y - y) < h.rad + rad) &&
    !objects.some(o => o.type === 'windmill' && Math.hypot(o.x - x, o.y - y) < 26);
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    const t = tiles[ty * N + tx];
    const count = t === FOREST ? 3 : (t === GRASS && rng.chance(0.035) ? 1 : 0);
    for (let k = 0; k < count; k++) {
      const x = (tx + rng()) * TILE, y = (ty + rng()) * TILE;
      const v = rng.int(0, 3);
      if (treeOK(x, y, 5)) objects.push({ type: 'tree', x, y, rot: 0, size: 1, variant: v });
    }
  }

  // Room to grow: extra house slots further out along the roads, from a separate rng so the
  // map above is drawn exactly as before. They stand empty until the folk need them.
  {
    const r2 = makeRng(seed * 31 + 7);
    const treeNear = (x, y, rad) => objects.some(o => o.type === 'tree' && Math.abs(o.x - x) < rad + 5 && Math.abs(o.y - y) < rad + 5 && Math.hypot(o.x - x, o.y - y) < rad + 4);
    const base = houses.length;
    for (let tries = 0; tries < 9000 && houses.length < base + 170; tries++) {
      const r = roads[r2.int(0, roads.length - 1)];
      const i = r2.int(0, r.pts.length - 2), t = r2();
      const ax = r.pts[i][0], ay = r.pts[i][1], bx = r.pts[i + 1][0], by = r.pts[i + 1][1];
      const x0 = ax + (bx - ax) * t, y0 = ay + (by - ay) * t;
      const dc = Math.hypot(x0 - cx, y0 - cy);
      if (dc > villageR * 2.6 || r2() > (1.4 - dc / (villageR * 2.6))) continue;
      const ang = Math.atan2(by - ay, bx - ax), side = r2.chance(0.5) ? 1 : -1;
      const vi = r2.chance(0.12) ? r2.int(4, 6) : r2.int(0, 3);
      const [L, D] = HOUSE_SIZES[vi];
      const row = r2.int(0, 2);
      const off = r.w / 2 + 2 + D / 2 + row * (D + 3);
      const x = x0 - Math.sin(ang) * off * side, y = y0 + Math.cos(ang) * off * side;
      const rad = Math.hypot(L, D) / 2 * 0.82;
      if (!fits(x, y, rad) || roadDist(x, y).d < D / 2 + 1 || treeNear(x, y, rad)) continue;
      houses.push({ x, y, rad });
      objects.push({ type: 'house', x, y, rot: ang + r2.range(-0.06, 0.06) + (r2.chance(0.1) ? Math.PI / 2 : 0), size: L, variant: vi, tint: r2.int(0, 2), extra: true });
    }
  }

  // Farmable tiles: open grass with nothing standing on it, clear of roads. Uses no rng.
  const blocked = new Uint8Array(N * N);
  const mark = (x, y, r) => {
    for (let ty = Math.floor((y - r) / TILE); ty <= Math.floor((y + r) / TILE); ty++)
      for (let tx = Math.floor((x - r) / TILE); tx <= Math.floor((x + r) / TILE); tx++)
        if (tx >= 0 && ty >= 0 && tx < N && ty < N) blocked[ty * N + tx] = 1;
  };
  for (const o of objects) {
    if (o.type === 'house') mark(o.x, o.y, o.size / 2 + 1);
    else if (o.type === 'tree') mark(o.x, o.y, 4);
    else if (o.type === 'windmill') mark(o.x, o.y, 22);
    else if (o.type === 'dock') mark(o.x, o.y, o.size / 2 + 4);
  }
  mark(plaza.x, plaza.y, plaza.r + 4);
  const farmable = new Uint8Array(N * N);
  for (let ty = 1; ty < N - 1; ty++) for (let tx = 1; tx < N - 1; tx++) {
    const i = ty * N + tx;
    if (tiles[i] !== GRASS || blocked[i] || rock[i]) continue;
    if (isWaterTile(tx + 1, ty) || isWaterTile(tx - 1, ty)) continue;
    if (roadDist((tx + 0.5) * TILE, (ty + 0.5) * TILE).d < 6 + TILE * 0.71) continue;
    farmable[i] = 1;
  }
  // Ploughland as the game sees it: in the farming village empty house slots do not count against it (whether a
  // house is shown there is checked in play); where the old village is not drawn, only trees, the dock and water do.
  const blockedHomes = new Uint8Array(N * N), blockedBare = new Uint8Array(N * N);
  const markIn = (arr, x, y, r) => {
    for (let ty = Math.floor((y - r) / TILE); ty <= Math.floor((y + r) / TILE); ty++)
      for (let tx = Math.floor((x - r) / TILE); tx <= Math.floor((x + r) / TILE); tx++)
        if (tx >= 0 && ty >= 0 && tx < N && ty < N) arr[ty * N + tx] = 1;
  };
  for (const o of objects) {
    if (o.type === 'house' && !o.extra) markIn(blockedHomes, o.x, o.y, o.size / 2 + 1);
    else if (o.type === 'tree') { markIn(blockedHomes, o.x, o.y, 4); markIn(blockedBare, o.x, o.y, 4); }
    else if (o.type === 'windmill') markIn(blockedHomes, o.x, o.y, 22);
    else if (o.type === 'dock') { markIn(blockedHomes, o.x, o.y, o.size / 2 + 4); markIn(blockedBare, o.x, o.y, o.size / 2 + 4); }
  }
  markIn(blockedHomes, plaza.x, plaza.y, plaza.r + 4);
  const ploughFarm = new Uint8Array(N * N), ploughBare = new Uint8Array(N * N);
  for (let ty = 1; ty < N - 1; ty++) for (let tx = 1; tx < N - 1; tx++) {
    const i = ty * N + tx;
    if (tiles[i] !== GRASS || rock[i] || isWaterTile(tx + 1, ty) || isWaterTile(tx - 1, ty)) continue;
    if (!blockedBare[i]) ploughBare[i] = 1;
    if (!blockedHomes[i] && roadDist((tx + 0.5) * TILE, (ty + 0.5) * TILE).d >= 6 + TILE * 0.71) ploughFarm[i] = 1;
  }

  // Buildable tiles: like farmable, but empty house slots, lone trees and the water's edge do not count against it,
  // and a road only blocks the tiles it actually crosses. Which house slots are shown is up to the game.
  // homeCover: for each tile, the rank (nearest the plaza first) of the nearest-ranked house slot standing on it, or -1.
  const houseOrder = objects.filter(o => o.type === 'house').sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
  const homeCover = new Int32Array(N * N).fill(-1);
  const homeSlots = new Map(); // tile -> every house slot rank standing on it
  houseOrder.forEach((o, k) => {
    const r = o.size / 2 + 1;
    for (let ty = Math.floor((o.y - r) / TILE); ty <= Math.floor((o.y + r) / TILE); ty++)
      for (let tx = Math.floor((o.x - r) / TILE); tx <= Math.floor((o.x + r) / TILE); tx++)
        if (tx >= 0 && ty >= 0 && tx < N && ty < N) {
          const j = ty * N + tx;
          if (homeCover[j] < 0) homeCover[j] = k;
          (homeSlots.get(j) || homeSlots.set(j, []).get(j)).push(k);
        }
  });
  const solid = new Uint8Array(N * N);
  const mark2 = (x, y, r) => {
    for (let ty = Math.floor((y - r) / TILE); ty <= Math.floor((y + r) / TILE); ty++)
      for (let tx = Math.floor((x - r) / TILE); tx <= Math.floor((x + r) / TILE); tx++)
        if (tx >= 0 && ty >= 0 && tx < N && ty < N) solid[ty * N + tx] = 1;
  };
  for (const o of objects) {
    // house slots do not block building here: whether a house is shown there is up to the game (see homeSlots)
    if (o.type === 'windmill') mark2(o.x, o.y, 22);
    else if (o.type === 'dock') mark2(o.x, o.y, o.size / 2 + 4);
  }
  mark2(plaza.x, plaza.y, plaza.r + 4);
  // bare: for the starts that do not draw the old village, its houses, roads, plaza and mill are not there
  const bare = new Uint8Array(N * N);
  for (const o of objects) if (o.type === 'dock') { const r = o.size / 2 + 4;
    for (let ty = Math.floor((o.y - r) / TILE); ty <= Math.floor((o.y + r) / TILE); ty++)
      for (let tx = Math.floor((o.x - r) / TILE); tx <= Math.floor((o.x + r) / TILE); tx++)
        if (tx >= 0 && ty >= 0 && tx < N && ty < N) bare[ty * N + tx] = 2; }
  for (let i = 0; i < N * N; i++) bare[i] = tiles[i] === GRASS && bare[i] !== 2 && !rock[i] ? 1 : 0;
  const buildable = new Uint8Array(N * N);
  for (let ty = 1; ty < N - 1; ty++) for (let tx = 1; tx < N - 1; tx++) {
    const i = ty * N + tx;
    if (tiles[i] !== GRASS || solid[i] || rock[i]) continue;
    if (roadDist((tx + 0.5) * TILE, (ty + 0.5) * TILE).d < TILE * 0.5) continue;
    buildable[i] = 1;
  }
  const { deposits, depositAt, mix } = placeDeposits(seed, { tiles, roads, objects, plaza, farmable, vtx, vty, roadDist, plan: land && land.plan, rock });
  for (const d of deposits) for (const j of d.tiles) { buildable[j] = 0; bare[j] = 0; ploughFarm[j] = 0; ploughBare[j] = 0; }
  if (land) keepRoadsOffWater(roads, stopsRoad); else keepRoadsAshore({ roads, coastX });

  const out = { seed, N, TILE, SIZE, tiles, shade, coastX, roads, plaza, objects, farmable, buildable, bare, ploughFarm, ploughBare, homeCover, homeSlots, houseCount: houseOrder.length, deposits, depositAt, mix, village: { x: cx, y: cy, r: villageR }, dock: hasDock ? { x: shoreX, y: dockY, dir } : null };
  if (land) Object.assign(out, { soil: land.soil, rock, moor: land.moor, wkind: land.wkind, site: land.site, regionSeed: land.regionSeed, neighbours: land.neighbours, climate: land.climate });
  return out;
}

// Main roads on a region site: towards the nearest villages first, then into the widest gaps, three or four in all,
// each long enough to be worth a road (a road that would meet the sea or a lake at once is turned).
function roadAngles(land, rng, cx, cy, stops) {
  const run = a => { let k = 0; for (; k < 60; k++) { const x = cx + Math.cos(a) * k * 8, y = cy + Math.sin(a) * k * 8;
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return 99; if (stops(Math.floor(x / TILE), Math.floor(y / TILE))) break; } return k; };
  const near = land.towards.filter(q => run(q.ang) >= 12), angs = near.map(q => q.ang);
  roadAngles.to = near.map(q => q.to);   // which village each of the first roads heads for
  const gap = (a) => angs.length ? Math.min(...angs.map(b => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI))) : Math.PI;
  while (angs.length < 4) {
    let best = null, bs = -1;
    for (let k = 0; k < 24; k++) { const a = k / 24 * 2 * Math.PI + rng.range(-0.1, 0.1), g = gap(a), r = run(a);
      const sc = (r >= 12 ? 1 : 0.2) * g * Math.min(1, r / 30); if (sc > bs) { bs = sc; best = a; } }
    if (angs.length >= 3 && (bs < 0.9)) break;
    angs.push(best);
  }
  return angs;
}

// On a region site: a road that meets the sea or a lake stops a little short of it; fords over rivers stay.
function keepRoadsOffWater(roads, stops) {
  const wet = p => stops(Math.floor(p[0] / TILE), Math.floor(p[1] / TILE));
  for (const r of roads) {
    let pts = r.pts.map(p => [p[0], p[1]]);
    if (r.kind === 'road') {
      const i = pts.findIndex((p, k) => k > 0 && (wet(p) || wet([p[0] + 16, p[1]]) || wet([p[0] - 16, p[1]]) || wet([p[0], p[1] + 16]) || wet([p[0], p[1] - 16])));
      if (i >= 0) pts = pts.slice(0, Math.max(2, i));
    }
    r.shown = pts;
  }
}

// No road runs into the sea. A main road that meets the shore is drawn stopping a couple of tiles short
// of the water, and any road point that strays onto the water is drawn pulled back onto the land. Only the
// drawn line (`shown`) changes: `pts`, which placement, tracks and the sim use, stays exactly as it was.
function keepRoadsAshore({ roads, coastX }) {
  const shore = y => coastX[Math.max(0, Math.min(N - 1, Math.floor(y / TILE)))] * TILE;
  const inland = (y, m) => Math.min(shore(y - 12), shore(y), shore(y + 12)) - m;
  for (const r of roads) {
    let pts = r.pts.map(p => [p[0], p[1]]);
    if (r.kind === 'road' && r.sea) {
      const i = pts.findIndex(p => p[0] > inland(p[1], 40));
      if (i >= 0) pts = pts.slice(0, Math.max(2, i));
    }
    for (let k = 0; k < pts.length - (r.kind === 'path' ? 1 : 0); k++) {
      const p = pts[k];
      if (p[1] >= 0 && p[1] < SIZE && p[0] > inland(p[1], 10)) p[0] = inland(p[1], 10);
    }
    r.shown = pts;
  }
}

// Stone, clay, copper and iron in the ground. A separate rng stream, run after everything else,
// so the map above stays exactly as it was for every seed; iron has a stream of its own after that.
export const DEPOSIT_KINDS = ['stone', 'clay', 'copper', 'bogiron', 'ironrock', 'peat'];
function placeDeposits(seed, m) {
  const r = makeRng((seed ^ 0x5eed) + 0x51ed), r0 = r;
  const { tiles, objects, plaza, farmable, vtx, vty, roadDist } = m;
  const mix = {};
  for (const k of ['wood', 'stone', 'clay', 'copper']) mix[k] = Math.round(r.range(0.4, 1.5) * 100) / 100;
  // Ground that nothing else stands on: no water, roads, houses, plaza, dock or windmill.
  const bad = new Uint8Array(N * N);
  const mark = (x, y, rad) => {
    for (let ty = Math.floor((y - rad) / TILE); ty <= Math.floor((y + rad) / TILE); ty++)
      for (let tx = Math.floor((x - rad) / TILE); tx <= Math.floor((x + rad) / TILE); tx++)
        if (tx >= 0 && ty >= 0 && tx < N && ty < N) bad[ty * N + tx] = 1;
  };
  for (const o of objects) {
    if (o.type === 'house') mark(o.x, o.y, o.size / 2 + 2);
    else if (o.type === 'windmill') mark(o.x, o.y, 26);
    else if (o.type === 'dock') mark(o.x, o.y, o.size / 2 + 10);
  }
  mark(plaza.x, plaza.y, plaza.r + 8);
  const water = (tx, ty) => tx < 0 || ty < 0 || tx >= N || ty >= N || tiles[ty * N + tx] === WATER;
  const dist = i => Math.hypot(i % N + 0.5 - vtx, Math.floor(i / N) + 0.5 - vty);
  const shore = i => { const tx = i % N, ty = Math.floor(i / N); return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => water(tx + a, ty + b)); };
  const open = new Uint8Array(N * N);
  for (let ty = 2; ty < N - 2; ty++) for (let tx = 2; tx < N - 2; tx++) {
    const i = ty * N + tx;
    if (tiles[i] === WATER || bad[i] || dist(i) < 11) continue;
    if (roadDist((tx + 0.5) * TILE, (ty + 0.5) * TILE).d < 5 + TILE * 0.71) continue;
    open[i] = 1;
  }
  const taken = new Uint8Array(N * N);
  // iron: bog iron lies in wet ground (by the water or in low wet hollows), iron rock on high ground inland
  const ri = makeRng((seed ^ 0x1e0) + 0xb0c);
  const wetN = valueNoise(ri, 7), highN = valueNoise(ri, 11);
  const coastDist = i => { const tx = i % N, ty = Math.floor(i / N); let x = tx; while (x < N && tiles[ty * N + x] !== WATER) x++; return x - tx; };
  const wet = i => tiles[i] === GRASS && (shore(i) || wetN(i % N, Math.floor(i / N)) > 0.74);
  const high = i => tiles[i] !== WATER && coastDist(i) >= 9 && highN(i % N, Math.floor(i / N)) > 0.5;
  const fits = (i, kind) => open[i] && !taken[i] && (kind === 'clay' ? tiles[i] === GRASS && shore(i) : kind === 'stone' ? tiles[i] === GRASS
    : kind === 'bogiron' ? wet(i) : kind === 'ironrock' ? high(i) : true);
  // keep a gap of one tile from other deposits
  const clear = i => { const tx = i % N, ty = Math.floor(i / N); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = tx + a, y = ty + b; if (x >= 0 && y >= 0 && x < N && y < N && taken[y * N + x]) return false; } return true; };
  const deposits = [];
  const grow = (kind, size, dmin, dmax, r = r0) => {
    const cand = [];
    for (let i = 0; i < N * N; i++) { const d = dist(i); if (d >= dmin && d <= dmax && fits(i, kind) && clear(i)) cand.push(i); }
    if (!cand.length) return null;
    const start = cand[Math.floor(r() * cand.length)];
    const got = [start], own = new Set(got);
    for (let k = 0; k < 60 && got.length < size; k++) {
      const from = got[Math.floor(r() * got.length)];
      const nb = [from - 1, from + 1, from - N, from + N].filter(j => j >= 0 && j < N * N && Math.abs(j % N - from % N) <= 1 && !own.has(j) && fits(j, kind) && clear(j));
      if (!nb.length) continue;
      const j = nb[Math.floor(r() * nb.length)];
      got.push(j); own.add(j);
    }
    if (got.length < 2) return null;
    got.sort((a, b) => a - b);
    for (const j of got) taken[j] = 1;
    const x = got.reduce((a, j) => a + j % N + 0.5, 0) / got.length * TILE, y = got.reduce((a, j) => a + Math.floor(j / N) + 0.5, 0) / got.length * TILE;
    const dep = { kind, tiles: got, x: Math.round(x), y: Math.round(y), size: got.length, amount: 0 };
    deposits.push(dep);
    return dep;
  };
  const t = k => (mix[k] - 0.4) / 1.1; // 0..1
  const sized = (k, lo, hi) => Math.max(lo, Math.min(hi, Math.round(lo + t(k) * (hi - lo) + r.range(-1.2, 1.2))));
  if (m.plan) return planDeposits(m, { r, ri, mix, sized, open, taken, clear, deposits, shore, tiles });
  // Stone: one outcrop always within reach of the village, the rest further out.
  const nStone = Math.max(2, Math.min(7, Math.round(2 + t('stone') * 5 + r.range(-0.6, 0.6))));
  for (let k = 0; k < nStone; k++) {
    const d = grow('stone', sized('stone', 4, 10), k === 0 ? 11 : 11, k === 0 ? 22 : 50);
    if (d) d.amount = Math.round(4000 * mix.stone);
  }
  // Clay: banks along the shore, one near home if the shore is in reach.
  const nClay = Math.max(1, Math.min(5, Math.round(1 + t('clay') * 4 + r.range(-0.6, 0.6))));
  for (let k = 0; k < nClay; k++) {
    const d = grow('clay', sized('clay', 3, 8), 11, k === 0 ? 23 : 60) || (k === 0 ? grow('clay', sized('clay', 3, 8), 11, 60) : null);
    if (d) d.amount = Math.round(r.range(250, 500) * mix.clay);
  }
  // Copper: rare, and mostly a long walk away.
  const nCopper = mix.copper < 0.5 ? 0 : mix.copper < 1.05 ? 1 : 2;
  const near = r() < 0.75;
  for (let k = 0; k < nCopper; k++) {
    const d = grow('copper', Math.max(2, Math.min(4, Math.round(2 + t('copper') * 2 + r.range(-0.5, 0.5)))), k === 0 && near ? 15 : 25, k === 0 && near ? 23 : 40);
    if (d) d.amount = Math.round(r.range(150, 300) * mix.copper * 1.5);
  }
  // Iron, from its own stream: rarer than stone, commoner than copper.
  mix.iron = Math.round(ri.range(0.6, 1.4) * 100) / 100;
  const nBog = ri.int(1, 3), bogNear = ri() < 0.75;
  for (let k = 0; k < nBog; k++) {
    const sz = ri.int(3, 6);
    const d = (k === 0 && bogNear ? grow('bogiron', sz, 11, 24, ri) : null) || grow('bogiron', sz, 25, 55, ri);
    if (d) d.amount = Math.round(ri.range(200, 400) * mix.iron);
  }
  const nRock = ri.int(1, 2);
  for (let k = 0; k < nRock; k++) {
    const d = grow('ironrock', ri.int(3, 5), 18, 45, ri);
    if (d) d.amount = Math.round(ri.range(500, 900) * mix.iron);
  }
  return finishDeposits(deposits, farmable, objects, mix);
}

// Deposits where the region map puts them: a patch grown round each planned spot.
function planDeposits(m, { r, ri, mix, sized, open, taken, clear, deposits, shore, tiles }) {
  mix.iron = Math.round(ri.range(0.6, 1.4) * 100) / 100;
  const fits = (i, kind) => open[i] && !taken[i] && clear(i) && (kind === 'clay' ? tiles[i] === GRASS && !m.rock[i]
    : kind === 'stone' || kind === 'bogiron' || kind === 'peat' ? tiles[i] === GRASS : true);
  const SIZE_OF = { stone: () => sized('stone', 4, 9), clay: () => sized('clay', 3, 7), copper: () => r.int(2, 4), bogiron: () => r.int(3, 6), ironrock: () => r.int(3, 5), peat: () => r.int(4, 8) };
  const AMOUNT = { stone: () => 4000 * mix.stone, clay: () => r.range(250, 500) * mix.clay, copper: () => r.range(150, 300) * Math.max(0.8, mix.copper) * 1.5,
    bogiron: () => r.range(200, 400) * mix.iron, ironrock: () => r.range(500, 900) * mix.iron, peat: () => r.range(3000, 5000) };
  for (const p of m.plan) {
    let start = -1, bd = 1e9;
    for (let rad = p.r; rad <= p.r + 4 && start < 0; rad += 2)
      for (let ty = p.ty - rad; ty <= p.ty + rad; ty++) for (let tx = p.tx - rad; tx <= p.tx + rad; tx++) {
        if (tx < 2 || ty < 2 || tx >= N - 2 || ty >= N - 2) continue;
        const i = ty * N + tx, d = Math.hypot(tx - p.tx, ty - p.ty) + r() * 0.5;
        if (d <= rad && d < bd && fits(i, p.kind)) { bd = d; start = i; }
      }
    if (start < 0) continue;
    const size = SIZE_OF[p.kind](), got = [start], own = new Set(got);
    for (let k = 0; k < 60 && got.length < size; k++) {
      const from = got[Math.floor(r() * got.length)];
      const nb = [from - 1, from + 1, from - N, from + N].filter(j => j >= 0 && j < N * N && Math.abs(j % N - from % N) <= 1 && !own.has(j) && fits(j, p.kind));
      if (!nb.length) continue;
      const j = nb[Math.floor(r() * nb.length)]; got.push(j); own.add(j);
    }
    if (got.length < 2) continue;
    got.sort((a, b) => a - b);
    for (const j of got) taken[j] = 1;
    const x = got.reduce((a, j) => a + j % N + 0.5, 0) / got.length * TILE, y = got.reduce((a, j) => a + Math.floor(j / N) + 0.5, 0) / got.length * TILE;
    deposits.push({ kind: p.kind, tiles: got, x: Math.round(x), y: Math.round(y), size: got.length, amount: Math.round(AMOUNT[p.kind]()) });
  }
  return finishDeposits(deposits, m.farmable, m.objects, mix);
}

function finishDeposits(deposits, farmable, objects, mix) {
  const depositAt = new Int16Array(N * N).fill(-1);
  deposits.forEach((d, n) => { for (const j of d.tiles) { depositAt[j] = n; farmable[j] = 0; } });
  // trees standing on a deposit are left out (stone and clay are open ground)
  for (const o of objects) if (o.type === 'tree') { const j = Math.floor(o.y / TILE) * N + Math.floor(o.x / TILE); if (j >= 0 && j < N * N && depositAt[j] >= 0) o.onDeposit = true; }
  return { deposits, depositAt, mix };
}

// The revamp's new shops stand in the art of an older one until they get their own (src/revamp/buildings.js).
export const ART_AS = { dairy: 'weaver', joiner: 'weaver', kiln: 'smithy', glasshouse: 'smithy', butcher: 'tannery', chandler: 'tannery', brewhouse: 'tannery', shrine: 'weaver' };
