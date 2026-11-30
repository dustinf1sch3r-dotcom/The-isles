// Scene, camera, input and the draw loop.
import * as THREE from 'three';
import { generateWorld, SIZE, HOUSE_SIZES, distToRoad, WATER } from './world.js';
import { drawGround, drawHouse, drawTree, drawWindmillBody, drawSails, drawDock, drawBoat, drawFields, drawTent, drawHearth, drawFlame, toTexture } from './art.js';
import { newSim, step, folkOf, canFarm, canSettle, settle, upgrade, TERRITORY_R, YARD, toggleField as simToggle } from './sim.js';
import { makeUI } from './ui.js';

const params = new URLSearchParams(location.search);
const seed = Math.max(0, parseInt(params.get('seed') || '1', 10) || 1);
const world = generateWorld(seed);

const view = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0xe9ddc1);
view.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100);
camera.position.z = 50;

// World y runs down in the data; three.js y runs up.
const wy = y => SIZE - y;

function material(tex) {
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
}

const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshBasicMaterial({ map: toTexture(drawGround(world)), depthTest: false }));
ground.position.set(SIZE / 2, SIZE / 2, 0);
ground.renderOrder = 0;
scene.add(ground);

// --- The settlement: saved after each season under its own key ---
const SAVE = 'isles2.sim';
function loadSim() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE) || 'null');
    if (d && d.v === 1 && d.seed === seed && d.settlements) return upgrade(d);
  } catch (e) { /* no save */ }
  return null;
}
const STARTS = ['farm', 'fish', 'band'];
const urlStart = STARTS.includes(params.get('start')) ? params.get('start') : null;
function saveSim() { try { localStorage.setItem(SAVE, JSON.stringify(sim)); } catch (e) { /* storage off */ } }
let sim = loadSim();
// No save: start as asked in the address, or show the start screen over a farming village for now.
let choosing = false;
if (!sim) { sim = newSim(seed, world, urlStart || 'farm'); choosing = !urlStart; }

// Fields overlay, redrawn only when the season or the fields change.
const fieldCanvas = drawFields(world, sim.settlements[0].fields, sim.season);
const fieldTex = toTexture(fieldCanvas);
const fieldMesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), material(fieldTex));
fieldMesh.position.set(SIZE / 2, SIZE / 2, 0);
fieldMesh.renderOrder = 0.5;
scene.add(fieldMesh);
let fieldKey = '';
function refreshFields() {
  const st = sim.settlements[0], key = sim.season + ':' + st.kind + ':' + st.fields.join(',');
  if (key === fieldKey) return;
  fieldKey = key;
  const terr = st.kind === 'band' ? { x: world.village.x, y: world.village.y, r: (TERRITORY_R + 1.5) * world.TILE } : null;
  drawFields(world, st.fields, sim.season, fieldCanvas, terr);
  fieldTex.needsUpdate = true;
}

// One instanced mesh per sprite picture; instances sorted top to bottom so lower ones draw over.
function addLayer(canvas, items, order, off = [1, -1]) {
  if (!items.length) return null;
  items = [...items];
  const geo = new THREE.PlaneGeometry(canvas.width, canvas.height);
  geo.translate(off[0], off[1], 0);
  const mesh = new THREE.InstancedMesh(geo, material(toTexture(canvas)), items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), z = new THREE.Vector3(0, 0, 1);
  items.sort((a, b) => a.y - b.y).forEach((o, i) => {
    q.setFromAxisAngle(z, -o.rot);
    m.compose(new THREE.Vector3(o.x, wy(o.y), 0), q, s);
    mesh.setMatrixAt(i, m);
    o.mesh = mesh; o.index = i; o.matrix = m.clone();
  });
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

const objs = world.objects;
const byType = t => objs.filter(o => o.type === t);

const dock = byType('dock')[0];
dock.x = Math.round(dock.x); dock.y = Math.round(dock.y);
addLayer(drawDock(dock.size), [dock], 1, [1, -0.5]);

const boatData = byType('boat')[0];
const boatTex = toTexture(drawBoat());
const boats = [[boatData.x, boatData.y, boatData.rot], [boatData.x + 30, boatData.y - 34, 0.35], [boatData.x + 8, boatData.y + 30, -0.25]].map(([x, y, rot], k) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 12).translate(1, -1, 0), material(boatTex));
  m.renderOrder = 2; scene.add(m);
  return { m, x, y, rot, k };
});

HOUSE_SIZES.forEach(([L, D], vi) => {
  for (let tint = 0; tint < 3; tint++) addLayer(drawHouse(L, D, tint), objs.filter(o => o.type === 'house' && o.variant === vi && o.tint === tint), 3);
});
// Houses stand in proportion to the folk, the nearest to the plaza first.
const houseRank = byType('house').sort((a, b) => Math.hypot(a.x - world.village.x, a.y - world.village.y) - Math.hypot(b.x - world.village.x, b.y - world.village.y));
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
let shownHouses = -1, lookKey = '';
const isFarm = () => sim.start === 'farm';

// Huts for a hamlet or a band that has settled: small houses on open ground around the spot.
const HUT_CAP = 40;
const hutMeshes = [0, 1, 2].map(v => {
  const [L, D] = HOUSE_SIZES[v];
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(L + 2, D + 2).translate(1, -1, 0), material(toTexture(drawHouse(L, D, v))), HUT_CAP);
  for (let i = 0; i < HUT_CAP; i++) mesh.setMatrixAt(i, HIDDEN);
  mesh.renderOrder = 3; mesh.frustumCulled = false; scene.add(mesh);
  return mesh;
});
const isWater = (x, y) => { const tx = Math.floor(x / world.TILE), ty = Math.floor(y / world.TILE); return tx < 0 || ty < 0 || tx >= world.N || ty >= world.N || world.tiles[ty * world.N + tx] === WATER; };
const roadClear = (x, y, m) => world.roads.every(r => distToRoad(r, x, y).d - r.w / 2 > m);
function hutSpots(cx, cy) {
  const out = [];
  for (let k = 0; k < 900 && out.length < HUT_CAP * 3; k++) {
    const r = 14 + 4.2 * Math.sqrt(k), a = k * 2.39996;
    if (r > (YARD - 0.8) * world.TILE) break;
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
    if ([[-9, -9], [9, -9], [-9, 9], [9, 9]].some(([dx, dy]) => isWater(x + dx, y + dy))) continue;
    if (!roadClear(x, y, 7)) continue;
    if (Math.abs(y - dock.y) < 14 && x > dock.x - dock.size / 2 - 12) continue;
    if (out.some(o => Math.hypot(o.x - x, o.y - y) < 17)) continue;
    out.push({ x, y, rot: ((k * 7) % 5 - 2) * 0.08 + (k % 4 === 0 ? Math.PI / 2 : 0), v: k % 3 });
  }
  return out.slice(0, HUT_CAP);
}
let huts = [];

// The band's camp: tents round a hearth.
const tentMeshes = [0, 1].map(v => {
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(16, 16).translate(1, -1, 0), material(toTexture(drawTent(v))), 10);
  for (let i = 0; i < 10; i++) mesh.setMatrixAt(i, HIDDEN);
  mesh.renderOrder = 3; mesh.frustumCulled = false; scene.add(mesh);
  return mesh;
});
const hearth = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), material(toTexture(drawHearth())));
hearth.renderOrder = 3; scene.add(hearth);
const flame = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), material(toTexture(drawFlame())));
flame.renderOrder = 4; scene.add(flame);

function refreshHouses() {
  const st = sim.settlements[0], folk = folkOf(st);
  const look = `${sim.start}:${st.kind}:${Math.round(st.x)}:${Math.round(st.y)}`;
  const n = Math.max(1, Math.round(folk / 4.5));
  if (look !== lookKey) {
    lookKey = look; shownHouses = -1;
    const farm = isFarm();
    if (millMeshes) for (const m of millMeshes) m.visible = farm;
    huts = !farm && st.kind !== 'band' ? hutSpots(st.x, st.y) : [];
    // trees standing where huts go are felled
    const touched = new Set();
    for (const o of trees) {
      const felled = huts.some(h => Math.hypot(h.x - o.x, h.y - o.y) < 11);
      o.mesh.setMatrixAt(o.index, felled ? HIDDEN : o.matrix); touched.add(o.mesh);
    }
    for (const m of touched) m.instanceMatrix.needsUpdate = true;
    // the camp
    const band = st.kind === 'band';
    hearth.visible = flame.visible = band;
    hearth.position.set(st.x, wy(st.y), 0); flame.position.set(st.x, wy(st.y) + 1, 0);
  }
  const key = n;
  if (key === shownHouses) return;
  shownHouses = key;
  const farm = isFarm(), touched = new Set();
  houseRank.forEach((o, k) => { o.mesh.setMatrixAt(o.index, farm && k < n ? o.matrix : HIDDEN); touched.add(o.mesh); });
  for (const m of touched) m.instanceMatrix.needsUpdate = true;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1);
  const used = [0, 0, 0];
  huts.forEach((h, k) => {
    if (k >= n) return;
    Q.setFromAxisAngle(Z, -h.rot); M.compose(new THREE.Vector3(h.x, wy(h.y), 0), Q, S1);
    hutMeshes[h.v].setMatrixAt(used[h.v]++, M);
  });
  hutMeshes.forEach((m, v) => { for (let i = used[v]; i < HUT_CAP; i++) m.setMatrixAt(i, HIDDEN); m.instanceMatrix.needsUpdate = true; });
  // tents: one for each five or six souls
  const st2 = sim.settlements[0], tents = st2.kind === 'band' ? Math.min(10, Math.max(2, Math.ceil(folkOf(st2) / 6))) : 0;
  const tu = [0, 0];
  const placed = [];
  for (let k = 0, j = 0; k < tents && j < 200; j++) {
    const a = j * 2.39996 + 0.6, r = 14 + 4 * Math.sqrt(j);
    const x = st2.x + Math.cos(a) * r, y = st2.y + Math.sin(a) * r;
    if (isWater(x, y) || isWater(x + 8, y + 8) || isWater(x - 8, y - 8) || placed.some(p => Math.hypot(p[0] - x, p[1] - y) < 18)) continue;
    placed.push([x, y]);
    const v = k++ % 2;
    Q.setFromAxisAngle(Z, v ? -a : 0); M.compose(new THREE.Vector3(Math.round(x), wy(Math.round(y)), 0), Q, S1);
    tentMeshes[v].setMatrixAt(tu[v]++, M);
  }
  tentMeshes.forEach((m, v) => { for (let i = tu[v]; i < 10; i++) m.setMatrixAt(i, HIDDEN); m.instanceMatrix.needsUpdate = true; });
}
for (let v = 0; v < 4; v++) addLayer(drawTree(v), objs.filter(o => o.type === 'tree' && o.variant === v), 4);
const trees = byType('tree');

const mill = byType('windmill')[0];
let sails = null, millMeshes = null;
if (mill) {
  millMeshes = [addLayer(drawWindmillBody(), [mill], 5)];
  sails = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), material(toTexture(drawSails())));
  sails.position.set(mill.x, wy(mill.y), 0);
  sails.renderOrder = 6;
  scene.add(sails);
  millMeshes.push(sails);
}

// --- Camera: centre (cx, cy) in data coords, scale = screen (CSS) px per art px ---
const cam = { cx: world.village.x, cy: world.village.y, scale: 1 };
let W = 1, H = 1;
const minScale = () => Math.min(W / SIZE, H / SIZE);
const MAX_SCALE = 4;

function clamp() {
  cam.scale = Math.max(minScale(), Math.min(MAX_SCALE, cam.scale));
  const hw = W / 2 / cam.scale, hh = H / 2 / cam.scale;
  cam.cx = hw * 2 >= SIZE ? SIZE / 2 : Math.max(hw, Math.min(SIZE - hw, cam.cx));
  cam.cy = hh * 2 >= SIZE ? SIZE / 2 : Math.max(hh, Math.min(SIZE - hh, cam.cy));
}

function applyCamera() {
  clamp();
  const hw = W / 2 / cam.scale, hh = H / 2 / cam.scale;
  camera.left = -hw; camera.right = hw; camera.top = hh; camera.bottom = -hh;
  camera.position.x = cam.cx; camera.position.y = wy(cam.cy);
  camera.updateProjectionMatrix();
}

function resize() {
  const r = view.getBoundingClientRect();
  W = Math.max(1, r.width); H = Math.max(1, r.height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  applyCamera();
}

// Start: the village, wide enough to show the shore too; the hamlet or the camp close up.
function startView() {
  const r = view.getBoundingClientRect();
  W = Math.max(1, r.width); H = Math.max(1, r.height);
  const st = sim.settlements[0];
  if (!isFarm()) { cam.scale = st.kind === 'band' ? 1.6 : 2; cam.cx = st.x; cam.cy = st.y; return; }
  const span = world.dock.x + 64 - (world.village.x - world.village.r);
  cam.scale = Math.min(2.5, Math.max(1, W / span));
  cam.cx = world.village.x + Math.min(world.dock.x + 64 - world.village.x - W / 2 / cam.scale, (world.dock.x - world.village.x) * 0.5);
  cam.cy = world.village.y;
}
startView();
resize();
window.addEventListener('resize', resize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);

// Zoom about a screen point (sx, sy) relative to the view.
function zoomAt(sx, sy, factor) {
  const before = { x: cam.cx + (sx - W / 2) / cam.scale, y: cam.cy + (sy - H / 2) / cam.scale };
  cam.scale = Math.max(minScale(), Math.min(MAX_SCALE, cam.scale * factor));
  cam.cx = before.x - (sx - W / 2) / cam.scale;
  cam.cy = before.y - (sy - H / 2) / cam.scale;
  applyCamera();
}

// --- Input: pointer events for drag and pinch, wheel for zoom ---
const el = renderer.domElement;
const pointers = new Map();
let gesture = null, tap = null;
const local = e => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

function startGesture() {
  const p = [...pointers.values()];
  if (p.length === 1) gesture = { mode: 'pan', x: p[0][0], y: p[0][1] };
  else if (p.length >= 2) {
    const [a, b] = p;
    gesture = { mode: 'pinch', mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 };
  } else gesture = null;
}

el.addEventListener('pointerdown', e => {
  el.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, local(e));
  startGesture();
  tap = pointers.size === 1 ? { x: local(e)[0], y: local(e)[1], moved: 0 } : null;
  e.preventDefault();
});
el.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, local(e));
  if (tap) { const [x, y] = local(e); tap.moved = Math.max(tap.moved, Math.hypot(x - tap.x, y - tap.y)); }
  const p = [...pointers.values()];
  if (gesture?.mode === 'pan' && p.length === 1) {
    cam.cx -= (p[0][0] - gesture.x) / cam.scale;
    cam.cy -= (p[0][1] - gesture.y) / cam.scale;
    gesture.x = p[0][0]; gesture.y = p[0][1];
    applyCamera();
  } else if (gesture?.mode === 'pinch' && p.length >= 2) {
    const [a, b] = p;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
    cam.cx -= (mx - gesture.mx) / cam.scale;
    cam.cy -= (my - gesture.my) / cam.scale;
    zoomAt(mx, my, d / gesture.d);
    gesture.mx = mx; gesture.my = my; gesture.d = d;
  }
  e.preventDefault();
});
const up = e => {
  const wasTap = tap && pointers.size === 1 && pointers.has(e.pointerId) && tap.moved < 6 && e.type === 'pointerup';
  pointers.delete(e.pointerId); startGesture();
  if (wasTap && ui.fields) {
    const x = cam.cx + (tap.x - W / 2) / cam.scale, y = cam.cy + (tap.y - H / 2) / cam.scale;
    toggleFieldAt(Math.floor(x / world.TILE), Math.floor(y / world.TILE));
  }
  tap = null;
};
el.addEventListener('pointerup', up);
el.addEventListener('pointercancel', up);
el.addEventListener('wheel', e => {
  e.preventDefault();
  const [x, y] = local(e);
  zoomAt(x, y, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
}, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());

// --- Seasons pass on a clock ---
const ui = { speed: 1, fields: false };
const PERIOD = 6;
let acc = 0;
function toggleFieldAt(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= world.N || ty >= world.N) return false;
  const ok = simToggle(sim, world, ty * world.N + tx);
  if (ok) { refreshFields(); saveSim(); }
  return ok;
}
function runSeasons(n) {
  for (let k = 0; k < n; k++) step(sim);
  saveSim(); refresh();
}
function refresh() { refreshFields(); refreshHouses(); bars.update(sim, { ...ui, canSettle: canSettle(sim.settlements[0]), choosing }); }
function begin(start) {
  sim = newSim(seed, world, start); choosing = false; ui.speed = 1; ui.fields = false; acc = 0;
  saveSim(); startView(); applyCamera(); refresh();
}
const bars = makeUI(view, {
  speed: v => { ui.speed = v; acc = 0; refresh(); },
  fields: () => { ui.fields = !ui.fields; refresh(); },
  ration: () => { sim.ration = (sim.ration + 2) % 3; saveSim(); refresh(); },
  reset: () => { try { localStorage.removeItem(SAVE); } catch (e) { /* */ } choosing = true; ui.fields = false; acc = 0; refresh(); },
  begin,
  settle: () => {
    if (!canSettle(sim.settlements[0])) return;
    settle(sim, world); saveSim(); refresh();
    bars.banner('A village is founded', 'The wandering is over. Here the folk will stay.');
  },
});
refresh();

// For the test script: read and set the camera, and drive the settlement.
window.__isles = {
  sim: () => sim,
  begin: start => begin(start),
  choosing: () => choosing,
  settle: (force) => { if (force || canSettle(sim.settlements[0])) { settle(sim, world); saveSim(); refresh(); bars.banner('A village is founded', 'The wandering is over. Here the folk will stay.'); return true; } return false; },
  step: n => runSeasons(n),
  setSpeed: v => { ui.speed = v; acc = 0; refresh(); },
  setFieldsMode: v => { ui.fields = !!v; refresh(); },
  toggleField: (tx, ty) => toggleFieldAt(tx, ty),
  canFarm: (tx, ty) => canFarm(sim, world, ty * world.N + tx),
  tile: world.TILE, n: world.N,
  shownHouses: () => shownHouses,
  openLedger: v => bars.openLedger(v),
  world: { seed, size: SIZE, houses: byType('house').length, trees: byType('tree').length },
  cam: () => ({ ...cam }),
  set: (cx, cy, scale) => { cam.cx = cx; cam.cy = cy; cam.scale = scale; applyCamera(); },
  village: () => ({ ...world.village }),
  dock: () => ({ ...world.dock }),
  mill: () => (mill ? { x: mill.x, y: mill.y } : null),
};

// --- Loop ---
const clock = new THREE.Clock();
let lastT = 0;
function frame() {
  const t = clock.getElapsedTime();
  const dt = Math.min(0.5, t - lastT); lastT = t;
  if (ui.speed && !choosing) {
    acc += dt * ui.speed;
    if (acc >= PERIOD) { acc -= PERIOD; runSeasons(1); }
  }
  if (sails) sails.rotation.z = -t * 0.5;
  const hamlet = sim.settlements[0].kind === 'hamlet';
  for (const b of boats) {
    b.m.visible = b.k === 0 || hamlet;
    b.m.position.set(b.x, wy(b.y) + Math.sin(t * 1.3 + b.k * 2) * 0.6, 0);
    b.m.rotation.z = -b.rot + Math.sin(t * 0.9 + b.k) * 0.04;
  }
  if (flame.visible) flame.scale.set(1 + Math.sin(t * 9) * 0.12, 1 + Math.sin(t * 13 + 1) * 0.18, 1);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
