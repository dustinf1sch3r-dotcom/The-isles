// Scene, camera, input and the draw loop.
import * as THREE from 'three';
import { generateWorld, SIZE, HOUSE_SIZES } from './world.js';
import { drawGround, drawHouse, drawTree, drawWindmillBody, drawSails, drawDock, drawBoat, toTexture } from './art.js';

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

// One instanced mesh per sprite picture; instances sorted top to bottom so lower ones draw over.
function addLayer(canvas, items, order, off = [1, -1]) {
  if (!items.length) return null;
  const geo = new THREE.PlaneGeometry(canvas.width, canvas.height);
  geo.translate(off[0], off[1], 0);
  const mesh = new THREE.InstancedMesh(geo, material(toTexture(canvas)), items.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), z = new THREE.Vector3(0, 0, 1);
  items.sort((a, b) => a.y - b.y).forEach((o, i) => {
    q.setFromAxisAngle(z, -o.rot);
    m.compose(new THREE.Vector3(o.x, wy(o.y), 0), q, s);
    mesh.setMatrixAt(i, m);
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
const boat = new THREE.Mesh(new THREE.PlaneGeometry(26, 12).translate(1, -1, 0), material(toTexture(drawBoat())));
boat.renderOrder = 2;
scene.add(boat);

HOUSE_SIZES.forEach(([L, D], vi) => {
  for (let tint = 0; tint < 3; tint++) addLayer(drawHouse(L, D, tint), objs.filter(o => o.type === 'house' && o.variant === vi && o.tint === tint), 3);
});
for (let v = 0; v < 4; v++) addLayer(drawTree(v), objs.filter(o => o.type === 'tree' && o.variant === v), 4);

const mill = byType('windmill')[0];
let sails = null;
if (mill) {
  addLayer(drawWindmillBody(), [mill], 5);
  sails = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), material(toTexture(drawSails())));
  sails.position.set(mill.x, wy(mill.y), 0);
  sails.renderOrder = 6;
  scene.add(sails);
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

// Start: the village, wide enough to show the shore too.
function startView() {
  const r = view.getBoundingClientRect();
  W = Math.max(1, r.width); H = Math.max(1, r.height);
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
let gesture = null;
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
  e.preventDefault();
});
el.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, local(e));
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
const up = e => { pointers.delete(e.pointerId); startGesture(); };
el.addEventListener('pointerup', up);
el.addEventListener('pointercancel', up);
el.addEventListener('wheel', e => {
  e.preventDefault();
  const [x, y] = local(e);
  zoomAt(x, y, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
}, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());

// For the test script: read and set the camera.
window.__isles = {
  world: { seed, size: SIZE, houses: byType('house').length, trees: byType('tree').length },
  cam: () => ({ ...cam }),
  set: (cx, cy, scale) => { cam.cx = cx; cam.cy = cy; cam.scale = scale; applyCamera(); },
  village: () => ({ ...world.village }),
  dock: () => ({ ...world.dock }),
  mill: () => (mill ? { x: mill.x, y: mill.y } : null),
};

// --- Loop ---
const clock = new THREE.Clock();
function frame() {
  const t = clock.getElapsedTime();
  if (sails) sails.rotation.z = -t * 0.5;
  boat.position.set(boatData.x, wy(boatData.y) + Math.sin(t * 1.3) * 0.6, 0);
  boat.rotation.z = -boatData.rot + Math.sin(t * 0.9) * 0.04;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
