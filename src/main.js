// Scene, camera, input and the draw loop.
import * as THREE from 'three';
import { makeGrade } from './grade.js';
import { generateWorld, SIZE, N, TILE, HOUSE_SIZES, distToRoad, WATER } from './world.js';
import { regionOf, homeLand } from './homeland.js';
import { drawGround, drawHouse, THATCHED, drawTree, drawWindmillBody, drawSails, drawSailBlade, SAIL_HUB, drawDock, drawBoat, drawFields, drawTent, drawHearth, drawFlame, drawSmoke, drawRack, drawNet, drawHide, drawHut, drawWorks, drawGhost, toTexture, sizeOf, TREE_SUBS, drawWaymark, waymarkAt } from './art.js';
import { newSim, step, MILL_CREW, folkOf, canFarm, canSettle, settle, upgrade, TERRITORY_R, YARD, toggleField as simToggle, rectPlot, layFieldRect, canWork as simCanWork, whyNotFarm, whyNotWork, toggleWork as simToggleWork, nearestSpot, pickSite, pickField, FARM_CORE, siteAt, leftWords, ironMineAllowed, plantedTiles, coppiceTiles, coppiceAt, whyNotCoppice, pickCoppice, toggleCoppice, COPPICE_FIRST, COPPICE_ROT, pastureTiles, pastureAt, whyNotPasture, pickPasture, togglePasture, pastureBears, grassX, BUILD_SEASONS } from './sim.js';
import { makeUI } from './ui.js';
import { offered, quote, buyBuilding, BUILDINGS, WORK_COST, costOf, WORKS as RV_WORKS } from './revamp/buildings.js';
import { woodUI } from './woodui.js';
import { answerAsk, plentyShort, GOOD_NAMES, wayWords } from './trade.js';
import { makeStartMap } from './regionmap.js';
import { revampFamilies } from './revamp/hook.js';
import { landLimits } from './revamp/land.js';
import { houseTier, noteWant, tribeFolk, tribeBar, foodWorth, payFood } from './revamp/families.js';
import { SOIL_YIELD } from './homeland.js';
import { makeFolk } from './folk.js';
import { makeLivingMap } from './livingmap.js';
import * as Know from './knowledge.js';
import * as Found from './daughters.js';
import { regionFor, wayAt, seaHome, settleParty } from './villages.js';
import { satsOf } from './revamp/satellites.js';
import { openCard, answerCard, setReeve } from './voices.js';
import { openRuleCard, answerRule } from './revamp/rule.js';
import { makeSeasons } from './seasons.js';
import { makeAmbient } from './ambient.js';
import { paintMarks, brushTiles, setReeveBuilds } from './marks.js';
import { placeOn, refusal, preview, STRIPS, BUILDS } from './place.js';
import { drawTreeIso, drawTreeShadow } from './isoart.js';
import { makeBlocks, snapTurn, cottageKind, hutKind, houseItems, bodiesOf, windmillTower, WINDMILL_TOP, dockItems, DOCK_Z } from './blocks.js';
import { syncLook, visitWorld } from './look.js';
import { settlementPaths, footprint, nearestOn, boxOf, offBox } from './tracks.js';
import { makeRevamp } from './revamp.js';

const params = new URLSearchParams(location.search);
const seed = Math.max(0, parseInt(params.get('seed') || '1', 10) || 1);
const SAVE = 'isles2.sim';
const STARTS = ['farm', 'fish', 'band'];
const urlStart = STARTS.includes(params.get('start')) ? params.get('start') : null;
// Which map: a site on the region map (?site=N, or the running game's), else the old seeded map for saves made
// before the region map. A new game with no site named starts on the region's farm start (or the start asked for).
function peekSave() { try { const d = JSON.parse(localStorage.getItem(SAVE) || 'null'); return d && d.v >= 1 && d.seed === seed && d.settlements ? d : null; } catch (e) { return null; } }
let site = params.has('site') ? Math.max(0, parseInt(params.get('site'), 10) || 0) : null;
const oldMap = params.get('map') === 'old';   // the old seeded map (tools/shot.js checks placement on it)
if (!oldMap) {
  const d = peekSave();
  if (site == null && d) site = d.site ?? null;
  else if (site == null) site = (regionOf(seed).starts.find(q => q.start === (urlStart || 'farm')) || { site: 0 }).site;
}
const region = site == null ? null : regionOf(seed);
if (region && site >= region.sites.length) site = 0;
const homeWorld = region ? generateWorld(seed, homeLand(region, site)) : generateWorld(seed);
// Visiting (?visit=<id>): another living village drawn at home-map detail, read-only, while the home game runs on.
// `world` is then the visited village's land; the home game still steps on `homeWorld`.
const visitId = region && params.has('visit') ? parseInt(params.get('visit'), 10) : null;
const visitOf = d => d && (d.site ?? null) === site && (d.neighbours || []).find(n => n.id === visitId && n.id !== 0 && !n.dead && (n.site != null || n.spare != null));
const VISIT = visitId != null && !!visitOf(peekSave());
const world = VISIT ? visitWorld(seed, visitOf(peekSave())) : homeWorld;
const ISO = params.get('view') !== 'flat';
// the families revamp, phase 1 (?revamp=1): the 384-tile home region under fog, and the headman (src/revamp.js)
const REVAMP = params.get('revamp') === '1' && ISO && !!region && !VISIT;   // the isometric view, the default; ?view=flat keeps the old top-down one

const view = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const grade = makeGrade(THREE, renderer);
renderer.setClearColor(0xe9ddc1);
view.appendChild(renderer.domElement);

const scene = new THREE.Scene();
// the ghost of a thing about to be placed (see updateGhost)
const ghost = { key: '', mesh: null, marks: [], timer: 0, at: null, last: null };
const ghostTip = document.createElement('div');
ghostTip.className = 'ghosttip';
view.appendChild(ghostTip);

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100);
camera.position.z = 50;

// World y runs down in the data; three.js y runs up.
const wy = y => SIZE - y;

// the year's colours and snow, shared by the map's materials (kind null: fire and smoke, left alone)
const seasons = makeSeasons(THREE);
// A whole-map canvas (64 px a tile) is ~150 MB; once its texture is on the GPU the canvas is never read again,
// so let it go. The texture is not drawn again: a redraw makes a new canvas and texture.
function oneShot(tex) {
  tex.onUpdate = () => { tex.onUpdate = null; tex.image.width = tex.image.height = 0; };
  return tex;
}
function material(tex, kind = 'thing') {
  // iso: things on the ground hide behind the buildings' walls (the ground itself never tests depth)
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: ISO && kind !== 'ground', depthWrite: false, side: THREE.DoubleSide });
  return kind ? seasons.patch(m, kind) : m;
}

const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), seasons.patch(new THREE.MeshBasicMaterial({ depthTest: false }), 'ground'));
ground.position.set(SIZE / 2, SIZE / 2, 0);
ground.renderOrder = 0;
scene.add(ground);

// --- The settlement: saved after each season under its own key ---
function loadSim() {
  const d = peekSave();
  return d && (d.site ?? null) === site ? upgrade(d, homeWorld) : null;
}
let rv = null, rvStore = null;   // the revamp's region, fog and headman (?revamp=1)
function saveSim() { if (rv) sim.revamp = rv.save(); try { localStorage.setItem(SAVE, JSON.stringify(sim)); } catch (e) { /* storage off */ } }
let sim = loadSim();
// revamp (families, behind ?revamp=1): the tribe steps beside the sim, its panel opens with V (src/revamp/hook.js)
let tribeOn = null;
// the headman buys his buildings' stuff from the other families (his own store is the treasury he pays from)
const sellersOf = st => st.families.filter(f => f.id !== st.headman);
let rvWoundKey = null;   // the headman's wound and line as last saved (main loop)
// the home fields as the tribe's land (src/revamp/land.js): each plot with its soil's yield, on the home map
const tribePlots = () => sim.settlements[0].plots.map(p => ({ id: p.id, acres: p.tiles.length, soil: homeWorld.soil ? p.tiles.reduce((a, t) => a + SOIL_YIELD[homeWorld.soil[t]], 0) / p.tiles.length : 1 }));
const tribeOf = () => params.get('revamp') === '1' && sim ? (tribeOn ||= revampFamilies({ seed, kind: { village: 'farm', hamlet: 'fish', band: 'band' }[sim.settlements[0].kind], plots: tribePlots, land: landLimits(homeWorld, sim.settlements[0].kind === 'band' ? 'band' : null), saveAll: () => saveSim(), ...satHooks() })) : null;
// satellites (revamp/satellites.js): settled out in the home region where the headman stands (revamp.js placeHere),
// their land from the region grid round the spot (landAt), and a free spot for a clan that leaves (freeSpot)
function satHooks() {
  return {
    here: st => (rv ? rv.placeHere(satsOf(st)) : { ok: false, why: 'There is no land out there to settle.' }),
    landFor: pl => (rv && pl && pl.u != null ? rv.landAt(pl.u, pl.v) : null),
    freeSpot: sats => (rv ? rv.freeSpot(sats) : null),
  };
}
// No save: start as asked in the address, or show the start screen over a farming village for now.
let choosing = false;
const freshGame = !sim; // a new game waits, paused, until the player sets the clock going (Dustin 2026-12-02)
if (!sim) { sim = newSim(seed, homeWorld, urlStart || 'farm', { revamp: REVAMP }); sim.site = site; choosing = !urlStart; }

// What the map draws: the home game, or when visiting the visited village's look (look.js) with the home's season.
let look = null, visitCell = null;
function resyncLook() {
  if (!VISIT) return;
  const nb = (sim.neighbours || []).find(n => n.id === visitId);
  if (!nb || nb.dead) return;   // a ruin now: the look stays as it was
  const L = syncLook(sim, nb, world);
  look = { ...sim, start: L.start, settlements: L.settlements, neighbours: [], visiting: nb };
}
resyncLook();
const D = () => (VISIT && look) || sim;

// Fields overlay, redrawn only when the season or the fields change.
// Each draw is a fresh canvas, let go once it is on the GPU (oneShot), so no whole-map canvas lingers.
let fieldTex = oneShot(toTexture(drawFields(world, D().settlements[0].plots, sim.season, null, null, D().settlements[0].coppices, D().settlements[0].pastures, { iso: ISO })));
const fieldMesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), material(fieldTex, 'ground'));
fieldMesh.position.set(SIZE / 2, SIZE / 2, 0);
fieldMesh.renderOrder = 0.5;
scene.add(fieldMesh);
// the fields as they were, laid over the new look and fading out, so a change comes on slowly:
// the old texture itself moves over to this mesh (no copy), and is let go once the fade is done
const fieldWasMesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), material(fieldTex, 'ground'));
fieldWasMesh.position.set(SIZE / 2, SIZE / 2, 0);
fieldWasMesh.renderOrder = 0.55;
fieldWasMesh.visible = false;
scene.add(fieldWasMesh);
let fieldWasTex = null;
const FIELD_FADE = 2.5; // seconds
let fieldKey = '', fieldFadeAt = -1e9;
// a coppice redraws as it is planted, grows a year, is cut, or goes untended
const coppiceKey = st => (st.coppices || []).map(c => c.id + ':' + Math.floor(c.planted * 10) + ':' + (c.tended < 0.5 ? 'u' : '') + ':' + c.ages.map(a => Math.floor(a)).join('.')).join(',');
// a pasture redraws as it is hedged, stocked, or goes untended
const pastureKey = st => (st.pastures || []).map(p => p.id + ':' + Math.floor(p.hedged * 10) + ':' + (p.tended < 0.5 ? 'u' : '') + ':' + Math.min(4, Math.floor(p.flock / 2))).join(',');
function refreshFields() {
  const sim = D();
  const owned = !VISIT && tribeOf() ? tribeOf().owned() : null;
  const st = sim.settlements[0], key = sim.season + ':' + st.kind + ':' + st.fields.join(',') + '|' + coppiceKey(st) + '|' + pastureKey(st) + '|' + (owned ? [...owned].join(',') : '');
  if (key === fieldKey) return;
  const terr = st.kind === 'band' ? { x: world.village.x, y: world.village.y, r: (TERRITORY_R + 1.5) * world.TILE } : null;
  const tex = oneShot(toTexture(drawFields(world, st.plots, sim.season, null, terr, st.coppices, st.pastures, { iso: ISO, owned })));
  if (fieldWasTex) fieldWasTex.dispose();
  if (fieldKey) { fieldWasTex = fieldTex; fieldWasMesh.material.map = fieldTex; fieldFadeAt = performance.now() / 1000; }
  else fieldTex.dispose();
  fieldKey = key;
  fieldTex = tex; fieldMesh.material.map = tex;
}

// Works overlay: deposits, pits, camps, felled woods, big buildings. Redrawn only when they change.
let worksTex = oneShot(toTexture(drawWorks(world, null, 1, undefined, { iso: ISO }))); // a fresh canvas each draw, as the fields
const worksMesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), material(worksTex));
worksMesh.position.set(SIZE / 2, SIZE / 2, 0);
worksMesh.renderOrder = 0.6;
scene.add(worksMesh);
let worksKey = '';
function refreshWorks() {
  const sim = D();
  const st = sim.settlements[0];
  const stage = a => (a < 6 ? 0 : a < 11 ? 1 : a < 15 ? 2 : 3 + Math.floor((a - 15) / 5));
  const felled = Object.entries(st.felled || {}).map(([k, y]) => k + ':' + stage(sim.year - y)).join(',');
  const key = [st.kind, felled,
    (st.works || []).map(w => w.type + w.tile + ':' + (w.type === 'wood' ? '' : Math.round(Math.sqrt(w.taken) * 2))).join(','),
    (st.buildings || []).map(b => b.type + b.tile + (b.built ? 'B' : b.paid ? 'P' : '') + (b.progress > 0 ? 'r' : '') + (b.built ? '' : Math.round((b.shown ?? 0) * 40))
      + (b.bloom ? 'f' + (b.bloom.built ? 'B' : b.bloom.paid ? 'P' : '') + (b.bloom.progress > 0 ? 'r' : '') : '')).join(','), (sim.neighbours || []).map(n => (n.edge ? n.edge.x + ',' + n.edge.y : '') + (n.dead ? 'd' : '')).join(',')].join('|');
  if (key === worksKey) return;
  worksKey = key;
  const worksCanvas = drawWorks(world, st.kind === 'band' ? null : st, sim.year, undefined, { iso: ISO });
  for (const nb of sim.neighbours || []) drawWaymark(worksCanvas, world, nb); // where the way to a neighbour leaves the map
  worksTex.dispose();
  worksMesh.material.map = worksTex = oneShot(toTexture(worksCanvas));
  refreshMills(st);
  if (blocks) {
    workBlocks = st.kind === 'band' ? [] : (st.buildings || []).flatMap(b => bodiesOf(b, world));
    blocks.set([...homeBlocks, ...workBlocks, ...satBlocks]);
  }
  refreshTrees();
}

// One instanced mesh per sprite picture; instances sorted top to bottom so lower ones draw over.
function addLayer(canvas, items, order, off = [1, -1]) {
  if (!items.length) return null;
  items = [...items];
  const geo = new THREE.PlaneGeometry(...sizeOf(canvas));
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

// the dock (none inland); DIR is the side its open water lies on (1 east, -1 west: the art is mirrored)
const dock = byType('dock')[0] || null;
const DIR = (dock && dock.dir) || 1;
if (dock) { dock.x = Math.round(dock.x); dock.y = Math.round(dock.y); }
const dockMesh = dock ? addLayer(drawDock(dock.size), [dock], 1, [1, -0.5]) : null;
if (dockMesh && DIR < 0) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(dock.x, wy(dock.y), 0), new THREE.Quaternion(), new THREE.Vector3(-1, 1, 1));
  dockMesh.setMatrixAt(0, m); dock.matrix = m.clone();
}
if (ISO && dockMesh) dockMesh.visible = false;   // iso: the dock stands on posts as blocks (dockItems)
const dockShore = world.dock ? world.dock.x : 0;   // where the dock leaves the shore

const boatData = byType('boat')[0];
const boatTex = toTexture(drawBoat());
// iso: each boat is a hull of blocks (blocks.js addHull), built once about the origin and copied for every boat
const hullProto = ISO && boatData ? makeBlocks(THREE, scene, wy, m => seasons.patch(m, 'thing'), { group: true, atlasH: 256 }) : null;
if (hullProto) { hullProto.set([{ shape: 'hull', x: 0, y: SIZE, rot: 0 }]); hullProto.show(false); }
const boats = !boatData ? [] : [[boatData.x, boatData.y, boatData.rot], [boatData.x + 12 * DIR, boatData.y + 30, -0.25]].map(([x, y, rot], k) => {
  const m = ISO ? hullProto.root.clone() : new THREE.Mesh(new THREE.PlaneGeometry(26, 12).translate(1, -1, 0), material(boatTex));
  if (ISO) m.visible = true; else m.renderOrder = 2;
  scene.add(m);
  if (DIR < 0) { if (ISO) rot = Math.PI - rot; else { m.scale.x = -1; rot = -rot; } }
  return { m, x, y, rot, k };
});

HOUSE_SIZES.forEach(([L, D], vi) => {
  for (let tint = 0; tint < 3; tint++) { const m = addLayer(drawHouse(L, D, tint, THATCHED(vi)), objs.filter(o => o.type === 'house' && o.variant === vi && o.tint === tint), 3); if (m && ISO) m.visible = false; }
});
// Houses stand in proportion to the folk, the nearest to the plaza first.
const houseRank = byType('house').sort((a, b) => Math.hypot(a.x - world.village.x, a.y - world.village.y) - Math.hypot(b.x - world.village.x, b.y - world.village.y));
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
// (house counts are tracked below)
const isFarm = () => D().start === 'farm';

// --- Everything a hamlet, a camp or a new village puts on the ground, from pools of sprites ---
const pools = {};
function pool(name, cv, cap, order = 3) {
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(...sizeOf(cv)).translate(1, -1, 0), material(toTexture(cv)), cap);
  for (let i = 0; i < cap; i++) mesh.setMatrixAt(i, HIDDEN);
  mesh.renderOrder = order; mesh.frustumCulled = false; scene.add(mesh);
  pools[name] = { mesh, cap };
}
// iso: homes stand up as blocks (src/blocks.js); the flat pictures of them are hidden
const blocks = ISO ? makeBlocks(THREE, scene, wy, m => seasons.patch(m, 'thing')) : null;
const ghostBlocks = ISO ? makeBlocks(THREE, scene, wy, m => seasons.patch(m, 'thing'), { ghost: true }) : null;
let homeBoxes = [];
let homeBlocks = [], workBlocks = [], lastFoot = [], satBlocks = [], satSmoke = [];   // iso: the blocks standing for homes (and the windmill), and for works' buildings
const MAX_HOMES = 45;
[0, 1, 2].forEach(v => pool('hut' + v, drawHut(v), MAX_HOMES));
[0, 1, 2].forEach(v => pool('house' + v, drawHouse(...HOUSE_SIZES[v], v, THATCHED(v)), MAX_HOMES));
pool('tent0', drawTent(0), 10); pool('tent1', drawTent(1), 10);
pool('rack', drawRack(false), 6, 2); pool('meatrack', drawRack(true), 4, 2);
pool('net', drawNet(), 4, 1); pool('hide', drawHide(), 6, 1);
pool('boat', drawBoat(), 4, 2);
// the farming village's new cottages, raised along its ways as it grows
const GROW_CAP = 40;
for (let v = 0; v < 5; v++) for (let t = 0; t < 3; t++) pool('grow' + v + '_' + t, drawHouse(...HOUSE_SIZES[v], t, THATCHED(v)), GROW_CAP);
if (ISO) for (const [name, pl] of Object.entries(pools)) if (/^(hut|house|grow|boat)/.test(name)) pl.mesh.visible = false;
const hearth = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), material(toTexture(drawHearth())));
hearth.renderOrder = 3; scene.add(hearth);
const flame = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), material(toTexture(drawFlame()), null));
flame.renderOrder = 4; scene.add(flame);
const smokeTex = toTexture(drawSmoke());
const smokes = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), material(smokeTex.clone(), null)); m.material.map = smokeTex; m.renderOrder = 7; scene.add(m); return m; });

const isWater = (x, y) => { const tx = Math.floor(x / world.TILE), ty = Math.floor(y / world.TILE); return tx < 0 || ty < 0 || tx >= world.N || ty >= world.N || world.tiles[ty * world.N + tx] === WATER; };
const isForest = (x, y) => world.tiles[Math.floor(y / world.TILE) * world.N + Math.floor(x / world.TILE)] === 2;
const dry = (x, y, m) => ![[-m, -m], [m, -m], [-m, m], [m, m], [0, 0]].some(([dx, dy]) => isWater(x + dx, y + dy));
const nearDock = (x, y) => !!dock && Math.abs(y - dock.y) < 12 && (DIR > 0 ? x > dock.x - dock.size / 2 - 10 : x < dock.x + dock.size / 2 + 10);
// spots on a tight golden-angle spiral round (cx, cy), spaced `gap` apart, within `maxR`
function spiral(cx, cy, n, gap, maxR, taken = [], startR = 12) {
  const out = [];
  for (let k = 0; k < 2000 && out.length < n; k++) {
    const r = startR + gap * 0.42 * Math.sqrt(k), a = k * 2.39996;
    if (r > maxR) break;
    const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
    if (!dry(x, y, 8) || nearDock(x, y) || isForest(x, y)) continue;
    if (out.concat(taken).some(o => Math.hypot(o.x - x, o.y - y) < gap)) continue;
    out.push({ x, y, k });
  }
  return out;
}
// the shore nearest a point: a land spot with water just east of it
// A moored boat: the first spot from x out toward the water (east, or west for a west-facing dock), at y + dy, where the whole hull (with a margin) is on water.
function shoreNear(x, y, dy) {
  const yy = y + dy, clear = xx => [-17, -8, 0, 8, 17].every(ox => [-8, 0, 8].every(oy => isWater(xx + ox, yy + oy)));
  for (let k = 0; k < 60; k++) { const xx = x + k * 4 * DIR; if (clear(xx)) return { x: xx + 4 * DIR, y: yy }; }
  return { x, y: yy };
}

let props = [], lookKey = '', shownHouses = -1, houseKey = '';
let shownHomes = []; // the huts and tents standing now, where the little folk go in and out
function layout(st) {
  const out = [];
  const add = (name, x, y, rot = 0) => out.push({ name, x, y, rot });
  if (st.kind === 'band') {
    hearth.position.set(st.x, wy(st.y), 0);
    const spots = spiral(st.x, st.y, 8, 24, 80, [{ x: st.x, y: st.y }], 18);
    spots.forEach((p, i) => add('tent' + (i % 2), p.x, p.y, (p.k % 5) * 0.4));
    const more = spiral(st.x, st.y, 4, 16, 90, spots.concat([{ x: st.x, y: st.y }]), 14);
    more.forEach((p, i) => add(i === 0 ? 'meatrack' : 'hide', p.x, p.y, i === 0 ? 0 : p.k * 0.7));
    return { out, tents: spots };
  }
  const fishers = st.kind === 'hamlet', T = world.TILE, gap = fishers ? 15 : 17;
  // Homes stand clear of the paths and tracks, the fields, and the works.
  const lines = settlementPaths(world, st).concat(st.tracks || []);
  const taken = plantedTiles(st);
  for (const w of [...(st.works || []), ...(st.buildings || [])]) for (const j of footprint(world, w)) taken.add(j);
  const clear = (x, y) => lines.every(L => nearestOn([L], x, y).d > L.w / 2 + 8) &&
    [[-6, -6], [6, -6], [-6, 6], [6, 6]].every(([a, b]) => !taken.has(Math.floor((y + b) / T) * world.N + Math.floor((x + a) / T)));
  // the first few round the yard, as the folk first built them
  const ring = spiral(st.x, st.y, 30, gap, (YARD - 0.6) * T, [], 8);
  const huts = ring.filter(p => clear(p.x, p.y)).slice(0, fishers ? 14 : 10);
  huts.forEach(p => { p.rot = ((p.k * 7) % 5 - 2) * 0.07 + (fishers ? 0 : (p.k % 4 === 0 ? Math.PI / 2 : 0)); });
  // then rows along both sides of each path and track, nearest the centre first
  const cand = [];
  lines.forEach((L, li) => {
    let carry = 0;
    for (let i = 0; i < L.pts.length - 1; i++) {
      const [ax, ay] = L.pts[i], [bx, by] = L.pts[i + 1], len = Math.hypot(bx - ax, by - ay);
      if (len < 0.01) continue;
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      let ang = Math.atan2(by - ay, bx - ax);
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang <= -Math.PI / 2) ang += Math.PI;
      for (let d = carry; d < len; d += gap) {
        const x0 = ax + (bx - ax) * d / len, y0 = ay + (by - ay) * d / len;
        for (const side of [1, -1]) {
          const off = L.w / 2 + 9 + ((li * 7 + i * 3 + Math.round(d)) % 3);
          const x = Math.round(x0 + nx * off * side), y = Math.round(y0 + ny * off * side);
          cand.push({ x, y, k: li * 1000 + i * 31 + Math.round(d), ang, dc: Math.hypot(x - st.x, y - st.y) });
        }
      }
      carry = (carry - len) % gap; if (carry < 0) carry += gap;
    }
  });
  cand.sort((a, b) => a.dc - b.dc || a.k - b.k);
  for (const p of cand) {
    if (huts.length >= MAX_HOMES) break;
    if (p.dc < 10 || !dry(p.x, p.y, 8) || nearDock(p.x, p.y) || isForest(p.x, p.y) || !clear(p.x, p.y)) continue;
    if (huts.some(o => Math.hypot(o.x - p.x, o.y - p.y) < gap)) continue;
    p.rot = p.ang * (fishers ? 0.35 : 1) + ((p.k * 7) % 5 - 2) * 0.04;
    huts.push(p);
  }
  huts.forEach(p => add((fishers ? 'hut' : 'house') + (p.k % 3), p.x, p.y, p.rot));
  if (fishers) {
    const yard = spiral(st.x, st.y, 5, 14, (YARD + 1) * world.TILE, ring.concat(huts), 30).filter(p => clear(p.x, p.y));
    yard.forEach((p, i) => add(i < 3 ? 'rack' : 'net', p.x, p.y, i < 3 ? 0 : p.k * 0.5));
    if (dock) for (const dy of [-26, 30]) { const b = shoreNear(dock.x - 40 * DIR, dock.y, dy); add('boat', b.x, b.y, (dy < 0 ? -0.12 : 0.15) * DIR); if (DIR < 0) out[out.length - 1].flip = true; }
  }
  return { out, huts };
}

const trackKey = st => (st.tracks || []).map(t => t.id + ':' + t.pts.length).join(',');
// A cottage's whole footprint on the ground: roof, the wall below its eave and its shadow, as a box turned
// with it. How far a point lies outside that box (0 inside).
function offCottage(c, x, y, roofOnly = false) {
  const dx = x - c.x, dy = y - c.y;
  if (Math.abs(dx) > 30 || Math.abs(dy) > 30) return 30;
  const co = Math.cos(c.rot), si = Math.sin(c.rot), lx = co * dx + si * dy, ly = -si * dx + co * dy;
  const hx = c.w / 2 + (roofOnly ? 0 : 1.5), hy = c.h / 2 + (roofOnly ? 1 : 3);
  return Math.hypot(lx - Math.max(-hx, Math.min(hx, lx)), ly - Math.max(-hy, Math.min(hy, ly)));
}
// The way out of a cottage's box from a point, in world terms.
function outOfCottage(c, x, y) {
  const dx = x - c.x, dy = y - c.y, co = Math.cos(c.rot), si = Math.sin(c.rot), lx = co * dx + si * dy, ly = -si * dx + co * dy;
  const hx = c.w / 2 + 1.5, hy = c.h / 2 + 3;
  let ox = lx - Math.max(-hx, Math.min(hx, lx)), oy = ly - Math.max(-hy, Math.min(hy, ly));
  if (Math.hypot(ox, oy) < 0.01) { if (hx - Math.abs(lx) < hy - Math.abs(ly)) { ox = Math.sign(lx) || 1; oy = 0; } else { oy = Math.sign(ly) || 1; ox = 0; } }
  const d = Math.hypot(ox, oy); ox /= d; oy /= d;
  return [co * ox - si * oy, si * ox + co * oy];
}
// a line every 2 px
function resample(src, step = 2) {
  const pts = [[src[0][0], src[0][1]]];
  for (let i = 1; i < src.length; i++) {
    const [ax, ay] = src[i - 1], [bx, by] = src[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) pts.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  return pts;
}
// The village's roads as drawn, bent round any cottage of the first village standing on them (the world lays
// its roads and houses apart). Drawn only: the game still uses the road's own line.
function bendRoads(cottages) {
  const out = new Map();
  if (!cottages.length) return out;
  for (const r of world.roads) {
    const pts = resample(r.shown || r.pts), need = (r.w - 1) / 2 + 1.5;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = 40;
    const near = cottages.filter(c => c.x > Math.min(...xs) - pad && c.x < Math.max(...xs) + pad && c.y > Math.min(...ys) - pad && c.y < Math.max(...ys) + pad);
    let moved = false;
    for (let it = 0; it < 30; it++) {
      let any = false;
      for (let i = 1; i < pts.length - 1; i++) for (const c of near) {
        const p = pts[i], d = offCottage(c, p[0], p[1], true);
        if (d >= need) continue;
        const [ux, uy] = outOfCottage(c, p[0], p[1]), push = (need - d) * 0.8;
        p[0] += ux * push; p[1] += uy * push; any = moved = true;
      }
      // smooth, so the road swings round in a curve rather than a kink
      for (let i = 1; i < pts.length - 1; i++) {
        pts[i][0] = (pts[i - 1][0] + pts[i][0] * 2 + pts[i + 1][0]) / 4; pts[i][1] = (pts[i - 1][1] + pts[i][1] * 2 + pts[i + 1][1]) / 4;
      }
      if (!any) break;
    }
    if (moved) out.set(r, pts);
  }
  return out;
}
// The cottages a drawn road still runs under (the road's full dirt reaching the roof or wall).
function roadsOver(cs, bent) {
  const lines = world.roads.map(r => ({ pts: resample(bent.get(r) || r.shown || r.pts), reach: (r.w - 1) / 2 }));
  return cs.filter(c => lines.some(L => L.pts.some(p => offCottage(c, p[0], p[1], true) < L.reach)));
}
// Once per map: the roads bend round the first village's cottages; a cottage squeezed so close on both sides
// that no road can pass is not raised (the next slot out is used instead).
let roadFix = null;
const asCottage = o => ({ o, key: 'c' + houseRank.indexOf(o), x: o.x, y: o.y,
  w: (HOUSE_SIZES[o.variant] || [o.size])[0], h: (HOUSE_SIZES[o.variant] || [0, o.size * 0.75])[1], rot: ISO ? snapTurn(o.rot || 0) : o.rot || 0 });   // iso: as drawn, turned square
// iso: a cottage is drawn turned square to the grid, which can swing a corner of it out over a way laid round it as
// the game turned it. Where it would, the drawing nudges the cottage off the way (a few px at most); worked out
// once a cottage and kept, so drawn cottages never move.
const drawnAt = new Map();
function spotOf(key, x, y, w, h, rot) {
  if (!ISO) return [x, y];
  const m = drawnAt.get(key); if (m) return m;
  const st = sim.settlements[0], b = fixRoads().bent;
  const lines = world.roads.map(r => ({ pts: resample(b.get(r) || r.shown || r.pts), reach: (r.w - 1) / 2 }))
    .concat((st.tracks || []).map(t => ({ pts: resample(t.pts), reach: ((t.w || 3) - 1) / 2 })))
    .filter(L => L.pts.some(p => Math.abs(p[0] - x) < 30 && Math.abs(p[1] - y) < 30));
  const c = { x, y, w, h, rot: snapTurn(rot || 0) };
  for (let it = 0; it < 24; it++) {
    let moved = false;
    for (const L of lines) for (const p of L.pts) {
      const d = offCottage(c, p[0], p[1], true), need = L.reach + 0.6;
      if (d >= need) continue;
      const [ux, uy] = outOfCottage(c, p[0], p[1]), push = (need - d) * 0.5;
      c.x -= ux * push; c.y -= uy * push; moved = true;
    }
    if (!moved) break;
  }
  const out = Math.hypot(c.x - x, c.y - y) <= 7 ? [c.x, c.y] : [x, y];
  drawnAt.set(key, out);
  return out;
}
const coreSpot = o => spotOf('c' + houseRank.indexOf(o), o.x, o.y, (HOUSE_SIZES[o.variant] || [o.size])[0], (HOUSE_SIZES[o.variant] || [0, o.size * 0.75])[1], o.rot);
const homeSpot = h => spotOf('g' + h.x + ',' + h.y, h.x, h.y, HOUSE_SIZES[h.v][0], HOUSE_SIZES[h.v][1], h.rot);
function fixRoads() {
  if (roadFix) return roadFix;
  const all = houseRank.slice(0, FARM_CORE * 2).map(asCottage);
  const blocked = new Set();
  let bent = new Map();
  for (let round = 0; round < 8; round++) {
    const keep = all.filter(c => !blocked.has(c.o));
    bent = bendRoads(keep);
    const over = roadsOver(keep, bent);
    if (!over.length) break;
    for (const c of over) blocked.add(c.o);
  }
  roadFix = { bent, blocked };
  return roadFix;
}
// Footpaths: a cottage standing off every road, lane and track gets a worn path from its door to the nearest
// way it can reach without crossing another cottage, joining a neighbour's path where that is nearer.
// Drawn only; nothing in the game stands on them.
const footHash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// Once worn, a path is kept (st.foot, saved with the game) and never moves; a new cottage's path joins those already there.
const houseFace = new Map(); // iso: cottage key -> its turn, front toward its way
function footpaths(st, cottages, bent) {
  const shownKeys = new Set(cottages.map(c => c.key));
  const kept = (st.foot || []).filter(f => shownKeys.has(f.k)), have = new Map(kept.map(f => [f.k, f]));
  let added = false;
  const ways = world.roads.map(r => ({ pts: resample(bent.get(r) || r.shown || r.pts, 3), w: r.w }))
    .concat((st.tracks || []).map(t => ({ pts: resample(t.pts, 3), w: t.w || 3 })))
    .concat(kept.map(f => ({ pts: resample(f.pts, 3), w: 3.5, foot: true })));
  // a path keeps off fields, coppice and pasture, and off every work and building as it stands
  const T = world.TILE, N = world.N, planted = plantedTiles(st);
  for (const w of st.works || []) for (const j of footprint(world, w)) planted.add(j);
  const boxes = (st.buildings || []).map(b => boxOf(world, b));
  const offGround = (x, y) => planted.has(Math.floor(y / T) * N + Math.floor(x / T)) || boxes.some(b => offBox(b, x, y) < 2);
  const P = world.plaza, out = [];
  // plaza rim, as a way too
  const rim = []; for (let k = 0; k <= 64; k++) rim.push([P.x + Math.cos(k / 64 * Math.PI * 2) * (P.r - 2), P.y + Math.sin(k / 64 * Math.PI * 2) * (P.r - 2)]);
  ways.push({ pts: rim, w: 4 });
  // iso: each cottage turns square to the grid with its front (the door's wall) toward the nearest way, and its
  // path is laid from that door; the turn kept is the one nearest its own, or that turned right round
  if (ISO) {
    const nearWay = c => { let b = null, bd = Infinity; for (const L of ways) if (!L.foot) for (const p of L.pts) { const d = Math.hypot(p[0] - c.x, p[1] - c.y) - L.w / 2; if (d < bd) { bd = d; b = p; } } return b; };
    cottages = cottages.map(c => {
      const r0 = snapTurn(c.rot), q = nearWay(c);
      const facing = r => q ? -Math.sin(r) * (q[0] - c.x) + Math.cos(r) * (q[1] - c.y) : 0;
      const rot = facing(r0 + Math.PI) > facing(r0) + 0.5 ? r0 + Math.PI : r0;
      houseFace.set(c.key, rot);
      return { ...c, rot };
    });
  }
  const doorAt = c => [c.x - Math.sin(c.rot) * c.h / 2, c.y + Math.cos(c.rot) * c.h / 2];
  const edgeGap = c => { let g = Infinity; for (const L of ways) for (const p of L.pts) g = Math.min(g, Math.hypot(p[0] - c.x, p[1] - c.y) - L.w / 2); return g; };
  const curve = (c, q, bend) => {
    const dx = q[0] - c.x, dy = q[1] - c.y, L = Math.hypot(dx, dy) || 1;
    const mx = (c.x + q[0]) / 2 - dy / L * bend, my = (c.y + q[1]) / 2 + dx / L * bend, pts = [[c.x, c.y]];
    for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t; pts.push([u * u * c.x + 2 * u * t * mx + t * t * q[0], u * u * c.y + 2 * u * t * my + t * t * q[1]]); }
    return pts;
  };
  const list = cottages.map(c => ({ c, g: edgeGap(c) })).sort((a, b) => a.g - b.g);
  let unlinked = 0;
  for (const { c, g } of list) {
    const old = have.get(c.key);
    // worn already: it stays as it is (iso: once laid from the door; an older path is laid again from the door)
    if (old && (!ISO || old.d)) { out.push({ k: c.key, pts: old.pts, w: 3.5 }); continue; }
    if (old) kept.splice(kept.indexOf(old), 1);
    if (g <= c.h / 2 + 2) continue; // its front stands on the way
    // every point of every way within reach, nearest first, that stands clear of the other cottages
    const cand = [];
    // iso: from a step out of the front door, to a point of a way in front of the house
    const door = ISO ? doorAt(c) : null, nx = -Math.sin(c.rot), ny = Math.cos(c.rot);
    const from = ISO ? { x: door[0] + nx * 3, y: door[1] + ny * 3 } : c;
    for (const L of ways) for (const p of L.pts) {
      const d = Math.hypot(p[0] - from.x, p[1] - from.y);
      if (d < 160 && (!ISO || (p[0] - door[0]) * nx + (p[1] - door[1]) * ny > -1)) cand.push([d, p]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    const k = footHash(Math.round(c.x), Math.round(c.y));
    let best = null;
    // first clear of the other cottages' walls and shadows; failing that, clear of their roofs at least
    for (const roof of [false, true]) {
      const clear = (x, y) => !offGround(x, y) && cottages.every(o => o === c || offCottage(o, x, y, roof) > (roof ? 0.5 : 1.5));
      for (const [d, q] of cand.slice(0, 400)) {
        if (!clear(q[0], q[1])) continue;
        for (const bend of [(k - 0.5) * Math.min(10, d * 0.25), 0, (0.5 - k) * Math.min(10, d * 0.25) + Math.sign(0.5 - k) * 6]) {
          const pts = ISO ? [[c.x, c.y], door, ...curve(from, q, bend)] : curve(c, q, bend);
          if (resample(pts).every(p => offCottage(c, p[0], p[1]) < 0.5 || clear(p[0], p[1]))) { best = pts; break; }
        }
        if (best) break;
      }
      if (best) break;
    }
    if (!best) { unlinked++; continue; }
    out.push({ k: c.key, pts: best, w: 3.5 });
    const keptPts = best.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
    kept.push(ISO ? { k: c.key, pts: keptPts, d: 1 } : { k: c.key, pts: keptPts }); added = true;
    // later cottages may join it, away from its own doorstep
    ways.push({ pts: resample(best, 3).filter(p => offCottage(c, p[0], p[1]) > 3), w: 3.5, foot: true });
  }
  footpaths.unlinked = unlinked;
  if (added || kept.length !== (st.foot || []).length) st.foot = kept;
  return out;
}
let groundKey = '';
function refreshLook() {
  const sim = D();
  const st = sim.settlements[0], farm = isFarm(), band = st.kind === 'band';
  const where = `${sim.start}:${st.kind}:${Math.round(st.x)}:${Math.round(st.y)}`;
  const cottages = farm ? cottagesOf(sim) : [];
  const gk = where + '|' + (band ? '' : trackKey(st)) + '|' + cottages.map(c => c.key).join(',');
  const look = gk + '|' + (farm || band ? '' : (st.fields.length + coppiceTiles(st).length + pastureTiles(st).length) + ':' + [...(st.works || []), ...(st.buildings || [])].map(w => w.tile).join(','));
  if (look === lookKey) return false;
  lookKey = look; shownHouses = -1; houseKey = '';
  if (gk !== groundKey) {
    groundKey = gk;
    // the ground: the town's roads and plaza only for the farming start; tracks to the works for all but the band
    const paths = farm ? [] : settlementPaths(world, st);
    const bent = farm ? fixRoads().bent : new Map();
    const old = ground.material.map;
    ground.material.map = oneShot(toTexture(drawGround(world, { iso: ISO, town: farm, paths, tracks: band ? [] : st.tracks || [], foot: farm ? (lastFoot = footpaths(st, cottages, bent)).map(f => ISO ? { ...f, w: 5.5 } : f) : [], bent })));
    ground.material.needsUpdate = true;
    if (old) old.dispose();
  }
  if (millMeshes) for (const m of millMeshes) m.visible = farm && !(ISO && m === millMeshes[0]);
  if (dockMesh) dockMesh.visible = !band && !ISO;
  hearth.visible = flame.visible = band;
  for (const m of smokes) m.visible = band;
  flame.position.set(st.x, wy(st.y) + 1, 0);
  props = farm ? null : layout(st);
  refreshTrees();
  return true;
}

// Trees are hidden where anything is put, on felled ground and on open rock and clay.
function refreshTrees() {
  const sim = D();
  const st = sim.settlements[0], T = world.TILE, N = world.N;
  const things = props ? props.out.map(h => ({ x: h.x, y: h.y, w: 13, h: 13 })) : [];
  if (isFarm()) for (const h of st.homes || []) things.push({ x: h.x, y: h.y, w: 12, h: 12 });
  if (st.kind !== 'band') {
    for (const w of st.works || []) things.push({ x: (w.tile % N + 0.5) * T, y: (Math.floor(w.tile / N) + 0.5) * T, w: w.type === 'wood' ? 18 : 14, h: 14 });
    for (const b of st.buildings || []) {
      const shop = !['longhouse', 'granary', 'mill', 'bakehouse'].includes(b.type);
      things.push({ x: (b.tile % N + 0.5) * T, y: (Math.floor(b.tile / N) + (shop ? 0 : 0.5)) * T, w: b.type === 'longhouse' ? 26 : shop ? 20 : 13, h: shop ? 16 : 13 });
      if (b.bloom) things.push({ x: (b.tile % N + 0.5) * T - 12, y: Math.floor(b.tile / N) * T + 2, w: 10, h: 12 });
    }
  }
  const felled = st.kind === 'band' ? {} : (st.felled || {});
  // and on the tracks: each track with its bounding box, to test only the trees near it
  const tracks = st.kind === 'band' ? [] : (st.tracks || []).map(t => {
    const xs = t.pts.map(p => p[0]), ys = t.pts.map(p => p[1]);
    return { L: [t], w: t.w, x0: Math.min(...xs) - 8, x1: Math.max(...xs) + 8, y0: Math.min(...ys) - 8, y1: Math.max(...ys) + 8 };
  });
  const onTrack = o => tracks.some(t => o.x > t.x0 && o.x < t.x1 && o.y > t.y0 && o.y < t.y1 && nearestOn(t.L, o.x, o.y).d < t.w / 2 + 4);
  const touched = new Set();
  for (const o of trees) {
    const tile = Math.floor(o.y / T) * N + Math.floor(o.x / T);
    const f = o.onDeposit || tile in felled || things.some(h => Math.abs(h.x - o.x) < h.w && Math.abs(h.y - o.y) < h.h) || onTrack(o);
    o.mesh.setMatrixAt(o.index, f ? HIDDEN : o.matrix); touched.add(o.mesh);
    if (o.shade) { o.shade.mesh.setMatrixAt(o.shade.index, f ? HIDDEN : o.shade.matrix); touched.add(o.shade.mesh); }
  }
  for (const m of touched) m.instanceMatrix.needsUpdate = true;
}

const ambientHouses = []; // shown houses, for chimney smoke
// The first village's houses that stand shown: the slots nearest the plaza that no track, field, work or
// building has taken, as many as the village has houses for.
function coreShown(st, n) {
  const T = world.TILE, taken = plantedTiles(st);
  for (const w of [...(st.works || []), ...(st.buildings || [])]) for (const j of footprint(world, w)) taken.add(j);
  const lines = (st.tracks || []).map(t => ({ L: [t], w: t.w }));
  const { blocked } = fixRoads();
  // as many slots as the first village has, a road-blocked slot giving way to the next one out
  // a visited village shows only as many of the old core's slots as it has houses (a young daughter is small)
  let take = VISIT ? Math.min(FARM_CORE, Math.max(2, st.houses || 0)) : FARM_CORE;
  for (let k = 0; k < take && k < houseRank.length; k++) if (blocked.has(houseRank[k])) take++;
  const rank = houseRank.slice(0, take).filter(o => {
    if (blocked.has(o)) return false; // a road runs where it would stand
    // a cottage a track touches makes way; spare slots keep a margin from tracks
    // a cottage also makes way for a field, work or building set on its empty slot
    const r = o.extra ? o.size / 2 + 2 : o.size / 2;
    if (lines.some(t => nearestOn(t.L, o.x, o.y).d < t.w / 2 + (o.extra ? r : o.size / 2))) return false;
    // nor where a path worn to another cottage runs (once worn, a path stays)
    const key = 'c' + houseRank.indexOf(o), c = asCottage(o);
    if ((st.foot || []).some(f => f.k !== key && resample(f.pts).some(q => offCottage(c, q[0], q[1], true) < 0.5))) return false;
    for (let y = o.y - r; y <= o.y + r; y += r) for (let x = o.x - r; x <= o.x + r; x += r) if (taken.has(Math.floor(y / T) * world.N + Math.floor(x / T))) return false;
    return true;
  });
  return rank.slice(0, Math.min(n, FARM_CORE));
}
// Every cottage a farm village shows, keyed so two states can be compared.
function cottagesOf(s) {
  const st = s.settlements[0];
  if (s.start !== 'farm' || st.kind !== 'village') return [];
  const n = Math.round(st.houses * 3);
  const out = coreShown(st, n).map(o => { const w = (HOUSE_SIZES[o.variant] || [o.size])[0], h = (HOUSE_SIZES[o.variant] || [0, o.size * 0.75])[1], key = 'c' + houseRank.indexOf(o), [x, y] = spotOf(key, o.x, o.y, w, h, o.rot);
    return { key, x, y, w, h, rot: ISO ? snapTurn(o.rot || 0) : o.rot || 0 }; });
  for (const h of (st.homes || []).slice(0, Math.max(0, n - FARM_CORE))) { const key = 'g' + h.x + ',' + h.y, [x, y] = spotOf(key, h.x, h.y, HOUSE_SIZES[h.v][0], HOUSE_SIZES[h.v][1], h.rot); out.push({ key, x, y, w: HOUSE_SIZES[h.v][0], h: HOUSE_SIZES[h.v][1], rot: ISO ? snapTurn(h.rot || 0) : h.rot || 0 }); }
  // revamp: only the families' homes stand, so only they get footpaths (refreshHouses draws the same first ones)
  const tribe = tribeOf()?.state;
  return tribe ? out.slice(0, tribe.families.filter(f => f.house === 'own').length) : out;
}

function refreshHouses() {
  const sim = D();
  refreshLook();
  const st = sim.settlements[0], farm = isFarm();
  // the map shows the houses the folk have built (a farmstead's barns and byres count in with them)
  const n = farm ? Math.round(st.houses * 3) : st.kind === 'band' ? Math.max(3, Math.round(st.bands.reduce((a, b) => a + b, 0) / 5)) : Math.max(2, st.houses);
  const hk = n + '|' + (farm ? trackKey(st) + ':' + (st.homes || []).length + ':' + (st.fields.length + coppiceTiles(st).length + pastureTiles(st).length) + ':' + (st.works || []).length + ':' + (st.buildings || []).length : '');
  const tk = tribeOf()?.state.families.map(f => houseTier(f) + (f.build ? 'b' + f.build.done : '')).join('') || '';
  if (hk + tk === houseKey) return;
  houseKey = hk + tk; shownHouses = n;
  const touched = new Set();
  // a farm's new homes go in the empty slots nearest the plaza that no track, field, work or building has taken
  const show = new Set(farm ? coreShown(st, n) : []);
  // tell placement which house slots stand shown (by their rank from the plaza, as world.homeCover counts them)
  world.shownHomes = new Set(); houseRank.forEach((o, k) => { if (show.has(o)) world.shownHomes.add(k); });
  houseRank.forEach(o => { o.mesh.setMatrixAt(o.index, show.has(o) ? o.matrix : HIDDEN); touched.add(o.mesh); });
  for (const m of touched) m.instanceMatrix.needsUpdate = true;
  ambientHouses.length = 0;
  for (const o of show) { const k = 'c' + houseRank.indexOf(o), [x, y] = coreSpot(o); ambientHouses.push({ x, y, rot: houseFace.get(k) ?? o.rot, variant: o.variant }); }
  const used = {};
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), SF = new THREE.Vector3(-1, 1, 1), Z = new THREE.Vector3(0, 0, 1);
  let homes = 0;
  shownHomes = farm ? houseRank.filter(o => show.has(o)).map(o => ({ x: o.x, y: o.y, size: o.size })) : [];
  // the homes nearest the centre first (in the order laid out), drawn top to bottom
  const cap = Math.min(n, st.kind === 'band' ? 8 : MAX_HOMES);
  const propBlocks = [];
  if (props) for (const p of props.out.filter(p => !/^(hut|house|tent)/.test(p.name) || ++homes <= cap).sort((a, b) => a.y - b.y)) {
    const pl = pools[p.name]; used[p.name] = used[p.name] || 0;
    if (used[p.name] >= pl.cap) continue;
    if (/^(hut|house|tent)/.test(p.name)) shownHomes.push({ x: p.x, y: p.y });
    if (/^house\d/.test(p.name)) ambientHouses.push({ x: p.x, y: p.y, rot: p.rot, variant: +p.name.slice(5) });
    Q.setFromAxisAngle(Z, -p.rot); M.compose(new THREE.Vector3(p.x, wy(p.y), 0), Q, p.flip ? SF : S1);
    pl.mesh.setMatrixAt(used[p.name]++, M);
    if (p.name === 'boat') propBlocks.push({ shape: 'hull', x: p.x, y: p.y, rot: p.rot });
    if (/^(hut|house)\d/.test(p.name)) { const v = +p.name.slice(-1); propBlocks.push({ x: p.x, y: p.y, rot: snapTurn(p.rot), kind: p.name.startsWith('hut') ? hutKind(v) : cottageKind(...HOUSE_SIZES[v], v, THATCHED(v)) }); }
  }
  // the new cottages beyond the first village, in the order they were raised
  if (farm) for (const h of (st.homes || []).slice(0, Math.max(0, n - FARM_CORE)).sort((a, b) => a.y - b.y)) {
    const name = 'grow' + h.v + '_' + h.t, pl = pools[name]; used[name] = used[name] || 0;
    if (!pl || used[name] >= pl.cap) continue;
    Q.setFromAxisAngle(Z, -h.rot); M.compose(new THREE.Vector3(h.x, wy(h.y), 0), Q, S1);
    pl.mesh.setMatrixAt(used[name]++, M);
    shownHomes.push({ x: h.x, y: h.y, size: HOUSE_SIZES[h.v][0] });
    { const [x, y] = homeSpot(h); ambientHouses.push({ x, y, rot: houseFace.get('g' + h.x + ',' + h.y) ?? h.rot, variant: h.v }); }
  }
  if (farm) refreshTrees();
  if (blocks) {
    // iso: every home stands up as a block, turned square to the grid; the flat pictures stay hidden
    const list = [];
    // a door where each cottage's footpath leaves it (the first point of the path outside its walls)
    const doorOf = key => { const f = lastFoot.find(p => p.k === key); return f && f.pts.length > 1 ? f.pts[1] : null; };
    for (const o of show) { const [L, D] = HOUSE_SIZES[o.variant] || [o.size, Math.round(o.size * 0.75)]; const [dx, dy] = coreSpot(o); list.push({ rank: houseRank.indexOf(o), x: dx, y: dy, rot: houseFace.get('c' + houseRank.indexOf(o)) ?? snapTurn(o.rot), door: doorOf('c' + houseRank.indexOf(o)), kind: cottageKind(L, D, o.tint, THATCHED(o.variant)) }); }
    list.push(...propBlocks);
    if (farm) for (const h of (st.homes || []).slice(0, Math.max(0, n - FARM_CORE))) list.push({ x: homeSpot(h)[0], y: homeSpot(h)[1], rot: houseFace.get('g' + h.x + ',' + h.y) ?? snapTurn(h.rot), door: doorOf('g' + h.x + ',' + h.y), kind: cottageKind(...HOUSE_SIZES[h.v], h.t, THATCHED(h.v)) });
    // revamp: each family with a house of its own lives in one of the homes, nearest the plaza first, drawn at its
    // house's tier (blocks.js houseItems); a house going up stands as a frame, raised by the seasons it has had
    const tribe = tribeOf()?.state;
    if (tribe) {
      const fams = tribe.families.filter(f => f.house === 'own').sort((a, b) => a.id - b.id);
      let i = 0;
      for (let k = 0; k < list.length && i < fams.length; k++) {
        const it = list[k]; if (it.shape || !it.kind || !it.kind.L) continue;
        const f = fams[i++], kind = houseItems(houseTier(f), 0, 0)[0].kind;
        if (f.build) { const nk = houseItems(f.build.tier, 0, 0)[0].kind;
          list[k] = { shape: 'frame', x: it.x, y: it.y, rot: it.rot, L: nk.L, D: nk.D, H: nk.wall, rise: nk.rise, roof: nk.thatch ? 'thatch' : 'tile', wall: '#c2ad84',
            progress: Math.min(0.97, (f.build.done + 0.5) / f.build.of), kind: { L: nk.L, D: nk.D } }; }
        else list[k] = { ...it, kind };
      }
      // only as many homes as there are families with a house of their own (Dustin 2026-12-04): the rest are not drawn
      let seen = 0;
      const gone = new Set(list.filter(it => !it.shape && it.kind && it.kind.L && ++seen > fams.length));
      if (gone.size) {
        for (let k = list.length - 1; k >= 0; k--) if (gone.has(list[k])) list.splice(k, 1);
        const kept = list.filter(it => it.kind && it.kind.L);
        for (let k = ambientHouses.length - 1; k >= 0; k--) { const a = ambientHouses[k]; if (!kept.some(it => Math.hypot(it.x - a.x, it.y - a.y) < 12)) ambientHouses.splice(k, 1); }
      }
      // placement keeps off only the homes standing: a slot no family lives in is open ground (sim.js groundFree, homeNear)
      const keptCore = list.filter(it => it.rank != null && it.kind && it.kind.L);
      world.shownHomes = new Set(keptCore.map(it => it.rank));
      world.homesKept = Math.max(0, fams.length - keptCore.length);
    }
    // the cottages as drawn, for the headman to walk round (revamp.js)
    homeBoxes = list.filter(o => o.kind && o.kind.L).map(o => ({ x: o.x, y: o.y, rot: o.rot || 0, L: o.kind.L, D: o.kind.D }));
    if (farm) list.push(...millBlocks);
    if (dock && st.kind !== 'band') list.push(...dockItems(dock, dockShore, DIR));
    homeBlocks = list;
    blocks.set([...homeBlocks, ...workBlocks, ...satBlocks]);
  }
  for (const [name, pl] of Object.entries(pools)) { for (let i = used[name] || 0; i < pl.cap; i++) pl.mesh.setMatrixAt(i, HIDDEN); pl.mesh.instanceMatrix.needsUpdate = true; }
}
// iso: trees stand up (drawTreeIso), each with a soft shadow laid on the ground to its east
// iso: an upright cutout takes the depth of its foot everywhere, so a wall or another tree hides it as a whole
// instead of cutting through it where the flat card meets a roof slope
function footDepth(mat) {
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 foot_ = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        gl_Position.z = foot_.z / foot_.w * gl_Position.w; }`);
  };
  mat.customProgramCacheKey = () => key.call(mat) + '-foot';
  mat.needsUpdate = true;
}
function addStanding(cv, items, order) {
  if (!items.length) return null;
  const [w, h] = sizeOf(cv), geo = new THREE.PlaneGeometry(w, h).translate(0, h / 2 - (cv.footY || 0), 0);
  const mat = material(toTexture(cv)); mat.alphaTest = 0.5; mat.depthWrite = true; // stays in three's transparent list, so it draws after the ground layers (renderOrder)
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const R = Math.SQRT1_2, UP = 1 / Math.cos(Math.PI / 6);
  items.forEach((o, i) => {
    const m = new THREE.Matrix4().set(R, 0, R, o.x, R, 0, -R, wy(o.y), 0, UP, 0, 0, 0, 0, 0, 1);
    mesh.setMatrixAt(i, m); o.mesh = mesh; o.index = i; o.matrix = m;
  });
  mesh.renderOrder = order; mesh.frustumCulled = false; scene.add(mesh);
  return mesh;
}
for (let v = 0; v < 4; v++) for (let sb = 0; sb < TREE_SUBS; sb++) {
  const items = objs.filter(o => o.type === 'tree' && o.variant === v && (Math.round(o.x * 7 + o.y * 13) % TREE_SUBS) === sb);
  if (ISO && items.length) {
    const shades = items.map(o => ({ x: o.x, y: o.y, rot: 0 }));
    addLayer(drawTreeShadow(v, sb), shades, 3.5, [0, 0]);
    items.forEach((o, i) => { o.shade = shades[i]; });
  }
  const m = ISO ? addStanding(drawTreeIso(v, sb), items, 4) : addLayer(drawTree(v, sb), items, 4);
  if (m) { seasons.patch(m.material, 'tree'); if (ISO) footDepth(m.material); }
}
const trees = byType('tree');

// The sails of a windmill, turning in an upright wheel on the south side of its cap. From above, each sail shows
// edge-on, longest when it lies level and gone to nothing when it points straight up or down; its shadow on the
// ground, cast down and to the right, shows the whole wheel turning. (cx, cy) is the middle of the cap.
const sailTex = { shadow: toTexture(drawSails()), blade: toTexture(drawSailBlade()) };
function makeSails(cx, cy) {
  if (ISO) {
    // iso: the sails turn in an upright wheel on the south face of the tower's cap (the tower is a block)
    const wheel = new THREE.Group();
    wheel.position.set(cx, wy(cy + 7.8), WINDMILL_TOP - 1);
    wheel.rotation.x = Math.PI / 2;          // the wheel's plane stands upright, facing south
    scene.add(wheel);
    const spin = new THREE.Group(); wheel.add(spin);
    const sailMat = material(sailTex.blade);
    for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 6).translate(12, 0, 0), sailMat); m.rotation.z = k * Math.PI / 2; m.renderOrder = 6; spin.add(m); }
    const hubM = new THREE.Mesh(new THREE.CircleGeometry(1.6, 8), new THREE.MeshBasicMaterial({ color: 0x3e2a1a })); hubM.position.z = 0.1; spin.add(hubM);
    return {
      a: 0,
      set(a) { this.a = a; spin.rotation.z = a; },
      set visible(v) { wheel.visible = v; },
      dispose() { scene.remove(wheel); wheel.traverse(o => { if (o.geometry) o.geometry.dispose(); }); hubM.material.dispose(); sailMat.dispose(); },
    };
  }
  const hubX = cx + SAIL_HUB[0], hubY = cy + SAIL_HUB[1], parts = [];
  const shadowMat = material(sailTex.shadow, null);
  shadowMat.color.set(0x000000); shadowMat.opacity = 0.22;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), shadowMat);
  shadow.matrixAutoUpdate = false; shadow.renderOrder = 4.9;
  parts.push(shadow);
  const blades = [0, 1, 2, 3].map(() => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(24, 6).translate(12, 0, 0), material(sailTex.blade));
    m.position.set(hubX, wy(hubY), 0); m.renderOrder = 6; parts.push(m); return m;
  });
  const hub = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({ color: 0x3e2a1a, depthTest: false }));
  hub.position.set(hubX, wy(hubY), 0); hub.renderOrder = 6.1; parts.push(hub);
  for (const m of parts) scene.add(m);
  const R = new THREE.Matrix4(), SH = new THREE.Matrix4();
  return {
    a: 0,
    set(a) {
      this.a = a;
      // the shadow: the wheel stands in the x-height plane; height falls on the ground as (+0.55 x, -0.4 y)
      SH.set(1, 0.55, 0, hubX + 6, 0, -0.4, 0, wy(hubY + 8), 0, 0, 1, 0, 0, 0, 0, 1);
      R.makeRotationZ(a);
      shadow.matrix.multiplyMatrices(SH, R);
      blades.forEach((m, k) => { m.scale.x = Math.cos(a + k * Math.PI / 2); });
    },
    set visible(v) { for (const m of parts) m.visible = v; },
    dispose() { for (const m of parts) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); } },
  };
}
// a visited village has no old windmill of its own: it raises a mill when big enough (look.js)
const mill = VISIT ? null : byType('windmill')[0];
let millMeshes = null, millBlocks = [];
const mills = []; // every windmill's sails, the farm village's own first, then each mill raised: { sails, tile }
if (mill) {
  millMeshes = [addLayer(drawWindmillBody(), [mill], 5)];
  if (ISO) { millMeshes[0].visible = false; millBlocks = windmillTower(mill.x, mill.y); }
  const sails = makeSails(mill.x, mill.y);
  sails.set(0);
  millMeshes.push(sails);
  mills.push({ sails, tile: -1 });
}
// Raised mills get sails once built; their caps are drawn on the works canvas. Called from refreshWorks.
function refreshMills(st) {
  const want = (st && st.kind !== 'band' ? st.buildings || [] : []).filter(b => b.type === 'mill' && b.built).map(b => b.tile);
  for (let i = mills.length - 1; i >= 0; i--) if (mills[i].tile >= 0 && !want.includes(mills[i].tile)) { mills[i].sails.dispose(); mills.splice(i, 1); }
  for (const t of want) if (!mills.some(m => m.tile === t)) {
    const sails = makeSails((t % N) * TILE + 8, Math.floor(t / N) * TILE + 8);
    sails.set(t * 0.7); // each stands still at its own angle until worked
    mills.push({ sails, tile: t });
  }
}
// A mill's sails turn only while it has millers: the farm village's windmill first, then the others in turn,
// each taking up to its full crew.
function millsTurning(st) {
  const crew = st && st.jobsLast ? st.jobsLast.hands.mill || 0 : 0;
  const own = mills.filter(m => m.tile < 0 ? st && st.windmill : true);
  return new Set(own.filter((m, i) => crew > i * MILL_CREW + 0.25).map(m => m.sails));
}

const folk = makeFolk(THREE, scene, world, { dockZ: ISO ? DOCK_Z : 0, homes: () => shownHomes, tint: seasons.uniforms.uGround, period: () => PERIOD / Math.max(1, ui.speed || 1), iso: ISO });

// --- Camera: centre (cx, cy) in data coords (on the ground). Flat: scale = screen (CSS) px per art px.
// Isometric (?view=iso): the ground is a 2:1 diamond, the map's north-west corner at the top; scale is a zoom step,
// and an art px across the ground is 2 * scale screen px wide. From zoom 1 up the canvas draws at 1/scale and the
// browser blows it up with whole pixels (canvas image-rendering: pixelated), so the pixels stay crisp squares.
// the living map: the region round home, its villages and the fog, seen by zooming out past the whole home map (M)
const living = ISO && region && world.site != null && !VISIT ? makeLivingMap(THREE, scene, { world, g: region, wy, patch: (m, kind) => seasons.patch(m, kind), view, revamp: REVAMP }) : null;
if (REVAMP) { rv = makeRevamp(THREE, scene, { g: region, site, world, wy, saved: sim.revamp, banner: (t, l) => bars.banner(t, l), getSim: () => sim, homeBoxes: () => homeBoxes }); console.log('revamp land', Math.round(rv.buildMs), 'ms'); window.__rv = rv; window.__tribe = tribeOf(); rv.linkTribe(window.__tribe); }
let follow = false;   // K: the camera keeps the headman in view
const cam = { cx: world.village.x, cy: world.village.y, scale: ISO ? 2 : 1 };
let W = 1, H = 1;
const ISO_A = 4;                                  // screen px per art px along the ground's x at zoom 1
const isoFit = () => Math.min(W / (2 * SIZE), H / SIZE) / ISO_A;
const ISO_STEPS = [0.25, 0.5, 1, 2, 3];
// the living map's steps below the whole home map: out to the whole of the land
const regionFit = () => { if (!living) return isoFit(); const b = living.bounds, L = Math.max(b.x1 - b.x0, b.y1 - b.y0); return Math.min(W / (2 * L), H / L) / ISO_A; };
const regionSteps = () => living ? [regionFit(), isoFit() / 6, isoFit() / 2.5].filter((s, i) => i === 0 || (s > regionFit() * 1.3 && s < isoFit())) : [];
const isoSteps = () => [...regionSteps(), isoFit(), ...ISO_STEPS.filter(s => s > isoFit() * 1.15)];
const inRegion = () => !!living && cam.scale < isoFit() - 1e-9;
const minScale = () => (ISO ? isoFit() : Math.min(W / SIZE, H / SIZE));
const MAX_SCALE = 4;
// how many screen px the canvas's own px are (whole steps from zoom 1)
const pxSize = () => (ISO ? Math.max(1, Math.floor(cam.scale)) : 1);
let snap = { cx: 0, cy: 0 }, VX = 0, VY = 0;   // VX, VY: the screen point the centre is drawn at                      // the centre as drawn (iso: on whole canvas px)
// screen offset (from the view's centre) <-> ground offset (from the camera's centre)
function offData(dsx, dsy) {
  if (!ISO) return [dsx / cam.scale, dsy / cam.scale];
  const A = ISO_A * cam.scale;
  return [dsx / (2 * A) + dsy / A, dsy / A - dsx / (2 * A)];
}
function offScreen(dx, dy) {
  if (!ISO) return [dx * cam.scale, dy * cam.scale];
  const A = ISO_A * cam.scale;
  return [A * (dx - dy), A * (dx + dy) / 2];
}
// the ground point under a screen point (relative to the view)
function dataAt(sx, sy) { const [dx, dy] = offData(sx - VX, sy - VY); return { x: snap.cx + dx, y: snap.cy + dy }; }
// half the width and height of the ground in view (iso: the box round the diamond the screen covers)
function halfSeen() {
  if (!ISO) return [W / 2 / cam.scale, H / 2 / cam.scale];
  const A = ISO_A * cam.scale, h = W / (4 * A) + H / (2 * A);
  return [h, h];
}

function clamp() {
  if (ISO) {
    const steps = isoSteps();
    cam.scale = steps.reduce((b, s) => (Math.abs(Math.log(s / cam.scale)) < Math.abs(Math.log(b / cam.scale)) ? s : b), steps[0]);
    if (inRegion()) {
      const b = living.bounds;
      if (cam.scale <= steps[0] + 1e-9) { cam.cx = (b.x0 + b.x1) / 2; cam.cy = (b.y0 + b.y1) / 2; }
      cam.cx = Math.max(b.x0, Math.min(b.x1, cam.cx)); cam.cy = Math.max(b.y0, Math.min(b.y1, cam.cy));
      return;
    }
    if (Math.abs(cam.scale - isoFit()) < 1e-9) { cam.cx = SIZE / 2; cam.cy = SIZE / 2; }
    const lo = rv ? rv.bounds.x0 : 0, hi = rv ? rv.bounds.x1 : SIZE;
    cam.cx = Math.max(lo, Math.min(hi, cam.cx)); cam.cy = Math.max(lo, Math.min(hi, cam.cy));
    return;
  }
  cam.scale = Math.max(minScale(), Math.min(MAX_SCALE, cam.scale));
  const hw = W / 2 / cam.scale, hh = H / 2 / cam.scale;
  cam.cx = hw * 2 >= SIZE ? SIZE / 2 : Math.max(hw, Math.min(SIZE - hw, cam.cx));
  cam.cy = hh * 2 >= SIZE ? SIZE / 2 : Math.max(hh, Math.min(SIZE - hh, cam.cy));
}

const ISO_UP = new THREE.Vector3(0, 0, 1);
// looking from the south-east, 30 degrees above the ground: a square tile shows as a 2:1 diamond
const ISO_BACK = new THREE.Vector3(Math.cos(Math.PI / 6) / Math.SQRT2, -Math.cos(Math.PI / 6) / Math.SQRT2, Math.sin(Math.PI / 6));
let bufW = 0, bufH = 0;
function applyCamera() {
  clamp();
  if (!ISO) {
    snap = { cx: cam.cx, cy: cam.cy }; VX = W / 2; VY = H / 2;
    const hw = W / 2 / cam.scale, hh = H / 2 / cam.scale;
    camera.left = -hw; camera.right = hw; camera.top = hh; camera.bottom = -hh;
    camera.position.x = cam.cx; camera.position.y = wy(cam.cy);
    camera.updateProjectionMatrix();
    return;
  }
  // the canvas: 1/p of the view, blown up p times by the browser
  const p = pxSize(), bw = Math.ceil(W / p), bh = Math.ceil(H / p);
  if (bw !== bufW || bh !== bufH) {
    bufW = bw; bufH = bh; renderer.setPixelRatio(1); renderer.setSize(bw, bh, false);
    // the canvas is shown at exactly p screen px a px, a little past the view's right and bottom edge
    renderer.domElement.style.width = bw * p + 'px'; renderer.domElement.style.height = bh * p + 'px';
  }
  VX = bw * p / 2; VY = bh * p / 2;
  // the centre on whole canvas px, so the ground does not crawl as the view pans
  const A = ISO_A * cam.scale / p;                // canvas px per art px
  const sx = A * (cam.cx - cam.cy), sy = A * (cam.cx + cam.cy) / 2;
  const qx = Math.round(sx - bw / 2) + bw / 2, qy = Math.round(sy - bh / 2) + bh / 2;
  snap = { cx: qx / (2 * A) + qy / A, cy: qy / A - qx / (2 * A) };
  const u = A * Math.SQRT2;                       // canvas px per world unit, across the view
  camera.left = -bw / 2 / u; camera.right = bw / 2 / u; camera.top = bh / 2 / u; camera.bottom = -bh / 2 / u;
  camera.near = inRegion() ? -60000 : -4000; camera.far = inRegion() ? 60000 : 4000;
  const at = new THREE.Vector3(snap.cx, wy(snap.cy), 0);
  camera.up.copy(ISO_UP);
  camera.position.copy(at).addScaledVector(ISO_BACK, 1000);
  camera.lookAt(at);
  camera.updateProjectionMatrix();
  if (ghost.at) updateGhost();
}

function resize() {
  const r = view.getBoundingClientRect();
  W = Math.max(1, r.width); H = Math.max(1, r.height);
  if (ISO) { bufW = bufH = 0; applyCamera(); return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  applyCamera();
}

// Start: the village, wide enough to show the shore too; the hamlet or the camp close up.
function startView() {
  const sim = D();
  const r = view.getBoundingClientRect();
  W = Math.max(1, r.width); H = Math.max(1, r.height);
  const st = sim.settlements[0];
  if (ISO) { cam.scale = 1; cam.cx = isFarm() ? world.village.x : st.x; cam.cy = isFarm() ? world.village.y : st.y; return; }
  if (!isFarm()) { cam.scale = st.kind === 'band' ? 2.6 : 2.4; cam.cx = st.x; cam.cy = st.y + 4; return; }
  if (!world.dock) { cam.scale = 2; cam.cx = world.village.x; cam.cy = world.village.y; return; }
  // measured out from the village toward the water, east or west
  const d = world.dock.dir || 1, reach = d * (world.dock.x - world.village.x);
  const span = reach + 64 + world.village.r;
  cam.scale = Math.min(2.5, Math.max(1, W / span));
  cam.cx = world.village.x + d * Math.min(reach + 64 - W / 2 / cam.scale, reach * 0.5);
  cam.cy = world.village.y;
}
startView();
resize();
window.addEventListener('resize', resize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);

// Zoom about a screen point (sx, sy) relative to the view. Iso: by whole steps (factor > 1 one step in).
function zoomAt(sx, sy, factor) {
  const before = dataAt(sx, sy);
  if (ISO) {
    const steps = isoSteps(), i = steps.findIndex(s => Math.abs(s - cam.scale) < 1e-6);
    const j = Math.max(0, Math.min(steps.length - 1, (i < 0 ? 0 : i) + (factor > 1 ? 1 : factor < 1 ? -1 : 0)));
    if (j === i) return;
    cam.scale = steps[j];
  } else cam.scale = Math.max(minScale(), Math.min(MAX_SCALE, cam.scale * factor));
  applyCamera();
  const [dx, dy] = offData(sx - VX, sy - VY);
  cam.cx = before.x - dx; cam.cy = before.y - dy;
  applyCamera();
}
// move the view by a drag of (dsx, dsy) screen px
function panBy(dsx, dsy) { const [dx, dy] = offData(dsx, dsy); cam.cx -= dx; cam.cy -= dy; applyCamera(); }
let wheelAcc = 0;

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
  if (e.button === 2) { tap = null; pointers.delete(e.pointerId); startGesture(); return; }
  // the field tool: a drag lays a field of that size (Dustin 2026-12-04); a plain click still lays the usual one
  if (ui.worksOpen && ui.works === 'field' && e.button === 0 && pointers.size === 1 && !VISIT && !choosing && !bars.asking() && !(living && inRegion())) {
    const t = tileUnder(...local(e)); fieldDrag = t >= 0 ? { a: t, b: t, on: false } : null;
  }
  if (ui.marking && !(living && inRegion()) && pointers.size === 1 && !choosing && !bars.asking()) { tap = null; gesture = null; stroke = local(e); paintAt(stroke); }
  e.preventDefault();
});
el.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, local(e));
  if (stroke) {
    // paint along the way from the last point, a few px at a time, so a quick drag leaves no gaps
    const [x, y] = local(e), d = Math.hypot(x - stroke[0], y - stroke[1]), n = Math.max(1, Math.ceil(d / 6));
    for (let i = 1; i <= n; i++) paintAt([stroke[0] + (x - stroke[0]) * i / n, stroke[1] + (y - stroke[1]) * i / n]);
    stroke = [x, y]; e.preventDefault(); return;
  }
  if (tap) { const [x, y] = local(e); tap.moved = Math.max(tap.moved, Math.hypot(x - tap.x, y - tap.y)); }
  if (fieldDrag && pointers.size === 1 && tap && tap.moved >= 6) {
    const t = tileUnder(...local(e));
    if (t >= 0 && (t !== fieldDrag.b || !fieldDrag.on)) { fieldDrag.b = t; fieldDrag.on = true; showFieldDrag(); }
    e.preventDefault(); return;
  }
  const p = [...pointers.values()];
  if (gesture?.mode === 'pan' && p.length === 1) {
    const dsx = p[0][0] - gesture.x, dsy = p[0][1] - gesture.y;
    gesture.x = p[0][0]; gesture.y = p[0][1];
    if (tap && tap.moved >= 6) el.style.cursor = 'grabbing';
    panBy(dsx, dsy);
  } else if (gesture?.mode === 'pinch' && p.length >= 2) {
    const [a, b] = p;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
    panBy(mx - gesture.mx, my - gesture.my);
    if (!ISO) { zoomAt(mx, my, d / gesture.d); gesture.d = d; }
    else if (d / gesture.d > 1.4 || d / gesture.d < 0.7) { zoomAt(mx, my, d / gesture.d); gesture.d = d; }
    gesture.mx = mx; gesture.my = my;
  }
  e.preventDefault();
});
const up = e => {
  const wasTap = tap && pointers.size === 1 && pointers.has(e.pointerId) && tap.moved < 6 && e.type === 'pointerup';
  pointers.delete(e.pointerId); startGesture();
  if (stroke) { stroke = null; if (!pointers.size) gesture = null; saveSim(); refresh(); return; }
  if (fieldDrag) {
    const d = fieldDrag; fieldDrag = null;
    if (d.on && e.type === 'pointerup') {
      clearGhost(); tap = null; gesture = null;
      const ok = withCottages(s => layFieldRect(s, world, d.a, d.b), SAY_WHAT.field || 'this', () => { refreshFields(); saveSim(); refresh(); }, 'field');
      if (!ok) { const r = rectPlot(sim, world, d.a, d.b); refuse('field', r.why || 'No room for a field there.'); }
      setCursor(); updateGhost(); return;
    }
  }
  if (wasTap && !choosing && !bars.asking()) {
    const { x, y } = dataAt(tap.x, tap.y);
    const tx = Math.floor(x / world.TILE), ty = Math.floor(y / world.TILE);
    if (rv && rv.fogAt(x, y)) bars.banner('Unknown land', 'Walk the headman there to see it.');
    else if (living && (inRegion() || tx < 0 || ty < 0 || tx >= world.N || ty >= world.N)) regionTap(x, y);
    else if (VISIT) { const v = visitWords(); bars.banner(v.title, v.text); }
    else if (ui.worksOpen && ui.works === 'field') toggleFieldAt(tx, ty, true);
    else if (ui.worksOpen && ui.works === 'coppice') toggleCoppiceAt(tx, ty, true);
    else if (ui.worksOpen && ui.works === 'pasture') togglePastureAt(tx, ty, true);
    else if (ui.worksOpen && ui.works) toggleWorkAt(ui.works, tx, ty, true);
    else tellAbout(tx, ty);
  }
  tap = null;
  setCursor();
  updateGhost();
};
el.addEventListener('pointerup', up);
el.addEventListener('pointercancel', up);
el.addEventListener('wheel', e => {
  e.preventDefault();
  const [x, y] = local(e);
  if (!ISO) { zoomAt(x, y, Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015))); return; }
  // iso zooms by whole steps: a mouse notch is one step, a trackpad's small moves add up to one
  wheelAcc += e.deltaY * (e.deltaMode === 1 ? 33 : 1);
  if (Math.abs(wheelAcc) >= 60) { zoomAt(x, y, wheelAcc < 0 ? 2 : 0.5); wheelAcc = 0; }
}, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());
// a right click puts away the work being set
el.addEventListener('contextmenu', e => { e.preventDefault(); if (ui.marking) { stopMarking(); return; } if (ui.works) { ui.works = null; ui.worksOpen = false; refresh(); return; }
  if (rv && !choosing && !bars.asking()) { const [sx, sy] = local(e); const p = dataAt(sx, sy); rv.rightClick(p.x, p.y); } });
function setCursor() { el.style.cursor = (ui.works || ui.marking) && !choosing ? 'crosshair' : 'default'; }
function stopMarking() { ui.marking = null; stroke = null; refresh(); }

// --- Keys ---
const held = new Set();
const PAN_KEYS = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] };
window.addEventListener('keydown', e => {
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  if (e.ctrlKey || e.metaKey || e.altKey || choosing) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { e.preventDefault(); if (ui.marking && !ui.menu) stopMarking(); else setMenu(!ui.menu); return; }
  if (ui.menu) return;
  if (k === 'arrowleft' || k === 'arrowright' || k === 'arrowup' || k === 'arrowdown' || k === 'w' || k === 'a' || k === 'd' || k === 's') { held.add(k); e.preventDefault(); return; }
  if (e.repeat) return;
  if (k === ' ') { e.preventDefault(); setSpeed(ui.speed ? 0 : lastSpeed); }
  else if (k in SPEED_FOR) setSpeed(SPEED_FOR[k]);
  else if (k === 'b') { tribeOn?.toggle(false); bars.tab('works'); }
  else if (k === 'l') { tribeOn?.toggle(false); bars.tab('ledger'); }
  else if (k === 'j') { tribeOn?.toggle(false); bars.tab('jobs'); }
  else if (k === 't') { tribeOn?.toggle(false); bars.tab('trade'); }
  else if (k === 'm') toggleRegion();
  else if (k === 'k') { if (rv) follow = !follow; }
  else if (k === 'v') { const tr = tribeOf(); if (tr) tr.toggle(); else bars.tab('folk'); }
  else if (k === 'h') { if (VISIT) goHome(); }
  else if (VISIT && 'fcpg'.includes(k)) { /* only looking */ }
  else if (k === 'f') { if (sim.settlements[0].kind !== 'band') { bars.tab('works'); ui.worksOpen = true; ui.works = 'field'; ui.marking = null; refresh(); } }
  else if (k === 'c') { if (sim.settlements[0].kind !== 'band') { bars.tab('works'); ui.worksOpen = true; ui.works = 'coppice'; ui.marking = null; refresh(); } }
  else if (k === 'p') { if (sim.settlements[0].kind !== 'band') { bars.tab('works'); ui.worksOpen = true; ui.works = 'pasture'; ui.marking = null; refresh(); } }
  else if (k === 'g') toggleMarks();
  else if (k === 'r' && ui.worksOpen && BUILDS.includes(ui.works)) { sim.turnPick = ((sim.turnPick || 0) + 1) % 4; refresh(); } // turn the building being placed a quarter
  else if (k === 'r') { sim.ration = (sim.ration + 2) % 3; saveSim(); refresh(); }
  else if (k === '+' || k === '=') zoomAt(W / 2, H / 2, 1.25);
  else if (k === '-' || k === '_') zoomAt(W / 2, H / 2, 1 / 1.25);
});
window.addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => held.clear());
const SPEED_FOR = { 1: 1, 2: 2, 3: 4, 4: 8 };

// --- Seasons pass on a clock ---
const ui = { get tribeFolk() { const t = tribeOf(); return t ? tribeFolk(t.state) : undefined; }, speed: freshGame ? 0 : 1, worksOpen: false, works: null, menu: false, marksOpen: false, marking: null };
let lastSpeed = 1, menuPrev = 1;
function setSpeed(v) { ui.speed = v; if (v) lastSpeed = v; acc = 0; refresh(); }
function setMenu(open) {
  if (open === ui.menu || choosing) return;
  if (open) { menuPrev = ui.speed; ui.menu = true; ui.speed = 0; held.clear(); }
  else { ui.menu = false; ui.speed = menuPrev; }
  refresh();
}
// settings, kept apart from the game
const SETTINGS = 'isles2.settings';
let settings = { autoPause: false, yearPause: false }; // both off unless chosen (Dustin 2026-12-02)
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS) || '{}')); } catch (e) { /* none */ }
function setSetting(k, v) { settings[k] = v; try { localStorage.setItem(SETTINGS, JSON.stringify(settings)); } catch (e) { /* storage off */ } }
// three kept games, beside the running one
const KIND_WORDS = { village: 'Farming village', hamlet: 'Fishing hamlet', band: 'Wandering band' };
const labelOf = s => { const st = s.settlements[0]; return `${KIND_WORDS[st.kind] || 'Village'}, year ${s.year}, ${folkOf(st)} folk`; };
const SLOT = n => 'isles2.slot' + n;
function readSlot(n) {
  try {
    if (n === 0) { const d = JSON.parse(localStorage.getItem(SAVE) || 'null'); return d && d.settlements ? { label: labelOf(d), savedAt: null, sim: d } : null; }
    const d = JSON.parse(localStorage.getItem(SLOT(n)) || 'null'); return d && d.sim ? d : null;
  } catch (e) { return null; }
}
function saveSlot(n) {
  if (choosing) return false;
  if (rv) sim.revamp = rv.save();
  try { localStorage.setItem(SLOT(n), JSON.stringify({ savedAt: Date.now(), label: labelOf(sim), sim, tribe: localStorage.getItem('isles2.tribe') })); return true; } catch (e) { return false; }
}
function loadSlot(n) {
  const d = readSlot(n);
  if (!d) return false;
  try { localStorage.setItem(SAVE, JSON.stringify(d.sim)); if (d.tribe) localStorage.setItem('isles2.tribe', d.tribe); else localStorage.removeItem('isles2.tribe'); } catch (e) { return false; }
  location.search = '?seed=' + d.sim.seed + (d.sim.site != null ? '&site=' + d.sim.site : '') + ['revamp', 'view'].filter(k => params.get(k)).map(k => `&${k}=${params.get(k)}`).join('');   // stay in the same game mode
  return true;
}
// great events stop the clock, if the player wishes it
const GREAT = [[/ is raised\./, 'Raised'], [/first copper|first iron|Copper blades|Iron blades|ready to build a bloomery|break the hard red stone/, 'The smith'],
  [/Fever came/, 'Fever'], [/A hard winter|Lean days/, 'Hunger'], [/go in rags/, 'Cold'], [/not wood enough/, 'Firewood'], [/woods by the camp grow thin/, 'Thin woods'], [/is worked out/, 'Worked out'],
  [/is no more|stands empty/, 'The end'], [/came (down the road|by boat) with/, 'Trade'], [/ asks for \d+/, 'A neighbour asks'],
  [/No smoke rises from/, 'A neighbour is gone'], [/has settled at .* again|to found a new village|settled the ruins of/, 'New neighbours'],
  [/ to hungry /, 'Hard times']];
const PERIOD = 90;   // seconds a season at 1x (Dustin 2026-12-03, the revamp: a year is 6 min; was 20, then 10, first 6)
let acc = 0;
// A refused tap says why, in the banner.
const WORK_NAME = { field: 'No field', coppice: 'No coppice', pasture: 'No pasture', wood: 'No camp', quarry: 'No quarry', claypit: 'No clay pit', mine: 'No mine', granary: 'No granary', mill: 'No mill', bakehouse: 'No bakehouse',
  longhouse: 'No longhouse', tannery: 'No tannery', weaver: 'No weaving shed', smithy: 'No smithy', bloomery: 'No bloomery', bogpit: 'No bog pit', ironmine: 'No iron mine', peatbank: 'No peat bank' };
function refuse(type, why) { bars.banner(WORK_NAME[type] || 'Not here', why); }
// Setting something that would pull cottages down: first try it on a copy and see which cottages go.
// If any would, they are marked on the map and the player is asked. "Leave them" tries again with the
// cottages kept: the track goes round them and the thing is set where no cottage stands, or not at all.
// apply(s) sets the thing on the state s and returns true if it took.
function withCottages(apply, what, done, refuseWhy) {
  const trial = spare => {
    const copy = JSON.parse(JSON.stringify(sim));
    if (spare) copy.spare = true;
    const ok = apply(copy);
    if (copy.why) sim.why = copy.why;
    const after = new Set(cottagesOf(copy).map(c => c.key));
    return { ok, gone: before.filter(c => !after.has(c.key)) };
  };
  const before = cottagesOf(sim);
  const go = spare => { if (spare) sim.spare = true; const ok = apply(sim); delete sim.spare; if (ok) done(); return ok; };
  if (!before.length) return go(false);
  const first = trial(false);
  if (!first.ok) return go(false);
  if (!first.gone.length) return go(false);
  const n = first.gone.length;
  const was = ui.speed; ui.speed = 0; refresh();
  markCottages(first.gone);
  bars.ask(`Pull down ${n === 1 ? 'a cottage' : n + ' cottages'} for ${what}?`, 'Pull down', 'Leave them', yes => {
    markCottages([]); ui.speed = was; acc = 0;
    if (yes) { go(false); refresh(); return; }
    const kept = trial(true);
    if (kept.ok && !kept.gone.length) { go(true); bars.banner('The cottages stand', 'The folk found another way.'); }
    else refuse(refuseWhy, 'No way round the cottages there.');
    refresh();
  });
  return true;
}
const SAY_WHAT = { field: 'this field', coppice: 'this coppice', pasture: 'this pasture', wood: 'the woodcutters', quarry: 'the quarry', claypit: 'the clay pit', mine: 'the copper mine', granary: 'the granary', mill: 'the mill', bakehouse: 'the bakehouse',
  longhouse: 'the longhouse', tannery: 'the tannery', weaver: 'the weaving shed', smithy: 'the smithy', bloomery: 'the bloomery', bogpit: 'the bog pit', ironmine: 'the iron mine', peatbank: 'the peat bank' };
// Red marks over the cottages that would go.
const markTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
  g.fillStyle = 'rgba(120,20,15,0.45)'; g.fillRect(0, 0, 16, 16); g.fillStyle = 'rgb(230,50,30)';
  g.fillRect(0, 0, 16, 2); g.fillRect(0, 14, 16, 2); g.fillRect(0, 0, 2, 16); g.fillRect(14, 0, 2, 16);
  g.fillStyle = 'rgb(250,235,200)'; g.fillRect(2, 2, 12, 1); g.fillRect(2, 13, 12, 1); g.fillRect(2, 2, 1, 12); g.fillRect(13, 2, 1, 12);
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; return t; })();
let marks = [];
function markCottages(list) {
  for (const m of marks) { scene.remove(m); m.geometry.dispose(); }
  marks = list.map(c => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(c.w + 6, c.h + 6), new THREE.MeshBasicMaterial({ map: markTex, transparent: true, depthTest: false, depthWrite: false }));
    m.position.set(c.x, wy(c.y), 0); m.rotation.z = -c.rot; m.renderOrder = 30; scene.add(m); return m;
  });
}

// Setting a field, coppice, pasture, work or building near a tap: the same rules as the ghost (src/place.js).
function placeAt(mode, tx, ty, say = false, exact = false) {
  if (tx < 0 || ty < 0 || tx >= world.N || ty >= world.N) return false;
  const tile = ty * world.N + tx;
  const standing = !STRIPS.includes(mode) && siteAt(sim.settlements[0], world, tile);
  const apply = s => placeOn(s, world, mode, tile, exact);
  // the revamp: the headman buys a new building's stuff from the families with his grain, and it is his (src/revamp/buildings.js)
  const tr = tribeOf(), st0 = sim.settlements[0], before = st0.buildings.length, worksBefore = st0.works.length;
  if (tr && costOf(mode) && !(standing && standing.type === mode)) {
    const q = quote(mode, sellersOf(tr.state), g => tr.price(g)), purse = foodWorth(tr.state, tr.state.treasury);   // any food pays (Dustin 2026-12-04)
    const why = Object.keys(q.short).length ? `The families are ${Object.entries(q.short).map(([g, n]) => `${n} ${g}`).join(' and ')} short.`
      : purse < q.grain ? `It needs ${q.grain} grain to buy the stuff; the headman has ${Math.floor(purse)}.` : null;
    if (why) { if (say) { refuse(mode, why); for (const [g, n] of Object.entries(costOf(mode))) noteWant(tr.state, g, n); } return false; }   // a want unmet is still a want
  }
  const done = () => {
    // a paid work (the quarry: Dustin 2026-12-04) is bought like a building but is not one of the headman's shops
    if (tr && WORK_COST[mode] && st0.works.length > worksBefore) {
      const t = { grain: foodWorth(tr.state, tr.state.treasury) }, was = t.grain;
      if (buyBuilding(mode, sellersOf(tr.state), t, g => tr.price(g)) === null) {
        payFood(tr.state, tr.state.treasury, was - t.grain);
        for (const [g, n] of Object.entries(WORK_COST[mode])) noteWant(tr.state, g, n);
        tr.save?.();
      }
    }
    if (tr && BUILDINGS[mode] && st0.buildings.length > before) {
      const t = { grain: foodWorth(tr.state, tr.state.treasury) }, was = t.grain;
      if (buyBuilding(mode, sellersOf(tr.state), t, g => tr.price(g)) === null) {
        payFood(tr.state, tr.state.treasury, was - t.grain);
        for (const [g, n] of Object.entries(BUILDINGS[mode].cost)) noteWant(tr.state, g, n);   // the headman's buying counts in the market (Dustin 2026-12-04)
        for (const b of st0.buildings.slice(before)) { b.paid = true; b.lord = 'headman'; (tr.state.buildings ||= []).push({ type: b.type, tile: b.tile, built: !!b.built }); }
        tr.save?.(); if (tr.open) tr.refresh?.();
      }
    }
    // a building the headman bought and then took down is no longer his (revamp/buildings.js reads the list)
    if (tr && tr.state.buildings) { const up = new Set(st0.buildings.map(b => b.type + ':' + b.tile)); tr.state.buildings = tr.state.buildings.filter(b => up.has(b.type + ':' + b.tile)); tr.save?.(); }
    refreshWorks(); refreshFields(); saveSim(); refresh();
  };
  delete sim.why;
  const turned = sim.turnPick;
  const ok = say && !(standing && (standing.type === mode || mode === 'bloomery')) ? withCottages(apply, SAY_WHAT[mode] || 'this', done, mode) : (apply(sim) && (done(), true));
  const why = sim.why; delete sim.why;
  if (!ok && say) refuse(mode, refusal(sim, world, mode, tile, why));
  if (ok && turned) sim.turnPick = 0; // R turns the next building only
  return ok;
}
const toggleFieldAt = (tx, ty, say) => placeAt('field', tx, ty, say);
const toggleCoppiceAt = (tx, ty, say) => placeAt('coppice', tx, ty, say);
const togglePastureAt = (tx, ty, say) => placeAt('pasture', tx, ty, say);
const toggleWorkAt = (type, tx, ty, say, exact) => placeAt(type, tx, ty, say, exact);
// --- The ghost: before a click, what it would lay and where (src/place.js preview), drawn see-through ---
// Laid: the real art at about half strength over a pale glow, and the new track. Refused: a red mark on the
// tile under the cursor and the reason beside it. Cottages that would come down, or a work a click would
// take away, get the red marks.
function markMeshes(list, tex = markTex) {
  return list.map(c => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(c.w + 6, c.h + 6), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    m.position.set(c.x, wy(c.y), 0); m.rotation.z = -(c.rot || 0); m.renderOrder = 30; scene.add(m); return m;
  });
}
function clearGhost() {
  clearTimeout(ghost.timer);
  if (ghost.mesh) { scene.remove(ghost.mesh); ghost.mesh.geometry.dispose(); ghost.mesh.material.map.dispose(); ghost.mesh.material.dispose(); ghost.mesh = null; }
  for (const m of ghost.marks) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
  ghost.marks = []; ghost.key = ''; ghost.last = null;
  if (ghostBlocks) ghostBlocks.set([]);
  ghostTip.style.display = 'none';
}
// the tile under a point on the screen, or -1
function tileUnder(sx, sy) {
  const { x, y } = dataAt(sx, sy);
  const tx = Math.floor(x / world.TILE), ty = Math.floor(y / world.TILE);
  return tx < 0 || ty < 0 || tx >= world.N || ty >= world.N ? -1 : ty * world.N + tx;
}
// Show the ghost for the cursor, now or soon. Called as the mouse moves, the view moves, or the village changes.
// the field being dragged out: its tiles as a ghost, and its size and the hands it takes in the tip
let fieldDrag = null;
function showFieldDrag() {
  clearGhost();
  const r = rectPlot(sim, world, fieldDrag.a, fieldDrag.b);
  if (r.plot) {
    const g = drawGhost(world, { fields: [r.plot] }, { iso: ISO });
    if (g) {
      const mat = new THREE.MeshBasicMaterial({ map: toTexture(g.canvas), transparent: true, opacity: 0.75, depthTest: false, depthWrite: false });
      ghost.mesh = new THREE.Mesh(new THREE.PlaneGeometry(g.w, g.h), mat);
      ghost.mesh.position.set(g.x + g.w / 2, wy(g.y + g.h / 2), 0);
      ghost.mesh.renderOrder = 29; scene.add(ghost.mesh);
    }
  } else {
    const T = world.TILE;
    ghost.marks = markMeshes(r.tiles.length ? r.tiles.map(j => ({ x: (j % world.N + 0.5) * T, y: (Math.floor(j / world.N) + 0.5) * T, w: T - 6, h: T - 6 })) : [{ x: (fieldDrag.b % world.N + 0.5) * T, y: (Math.floor(fieldDrag.b / world.N) + 0.5) * T, w: T - 6, h: T - 6 }], refuseTex);
  }
  ghost.key = 'drag';
  ghostTip.style.display = 'block';
  ghostTip.textContent = r.plot ? `A field of ${r.plot.tiles.length} acres, for ${Math.max(1, Math.round(r.plot.tiles.length / 3))} hands.` : r.why;
  placeTip?.();
}
function updateGhost(soon = true) {
  if (fieldDrag && fieldDrag.on) return;
  const mode = ui.worksOpen && ui.works;
  if (VISIT || !mode || choosing || ui.menu || !ghost.at || bars.asking() || pointers.size || sim.settlements[0].kind === 'band') { clearGhost(); return; }
  const tile = tileUnder(ghost.at[0], ghost.at[1]);
  if (tile < 0) { clearGhost(); return; }
  const key = mode + ':' + tile + ':' + (sim.turnPick || 0) + ':' + sim.year + ':' + sim.season + ':' + worksKey + ':' + fieldKey;
  if (key === ghost.key) { placeTip(); return; }
  clearTimeout(ghost.timer);
  const run = () => showGhost(mode, tile, key);
  if (soon) ghost.timer = setTimeout(run, 30); else run();
}
function showGhost(mode, tile, key) {
  clearGhost();
  ghost.key = key;
  const p = preview(sim, world, mode, tile, cottagesOf);
  ghost.last = p;
  const T = world.TILE, tx = tile % world.N, ty = Math.floor(tile / world.N);
  let tip = '';
  if (!p.ok) {
    ghost.marks = markMeshes([{ x: (tx + 0.5) * T, y: (ty + 0.5) * T, w: T - 6, h: T - 6 }], refuseTex);
    tip = p.why;
  } else if (p.take) {
    const red = [];
    for (const b of p.drop.buildings) { const bx = boxOf(world, b); red.push({ x: bx.x, y: bx.y, w: bx.hx * 2, h: bx.hy * 2, rot: bx.rot }); }
    for (const w of p.drop.works) for (const j of footprint(world, w)) red.push({ x: (j % world.N + 0.5) * T, y: (Math.floor(j / world.N) + 0.5) * T, w: T - 6, h: T - 6 });
    for (const k of ['fields', 'coppice', 'pasture']) for (const q of p.drop[k]) for (const j of q.tiles) red.push({ x: (j % world.N + 0.5) * T, y: (Math.floor(j / world.N) + 0.5) * T, w: T - 6, h: T - 6 });
    ghost.marks = markMeshes(red);
    tip = 'A click takes it away.';
  } else {
    const g = drawGhost(world, p.add, { iso: ISO });
    // iso: the buildings stand up as see-through blocks, as they will be raised
    if (ghostBlocks) ghostBlocks.set((p.add.buildings || []).filter(b => b.type !== 'bloomery').flatMap(b => bodiesOf({ ...b, built: true, progress: 1, paid: true, bloom: null, still: true }, world)));
    if (g) {
      const mat = new THREE.MeshBasicMaterial({ map: toTexture(g.canvas), transparent: true, opacity: 0.75, depthTest: false, depthWrite: false });
      ghost.mesh = new THREE.Mesh(new THREE.PlaneGeometry(g.w, g.h), mat);
      ghost.mesh.position.set(g.x + g.w / 2, wy(g.y + g.h / 2), 0);
      ghost.mesh.renderOrder = 29; scene.add(ghost.mesh);
    }
    if (p.gone.length) { ghost.marks = markMeshes(p.gone); tip = `Pulls down ${p.gone.length === 1 ? 'a cottage' : p.gone.length + ' cottages'}.`; }
  }
  ghostTip.textContent = tip;
  ghostTip.classList.toggle('no', !p.ok);
  ghostTip.style.display = tip ? 'block' : 'none';
  placeTip();
}
function placeTip() {
  if (!ghost.at || ghostTip.style.display === 'none') return;
  ghostTip.style.left = Math.min(W - 230, ghost.at[0] + 16) + 'px';
  ghostTip.style.top = Math.min(H - 40, ghost.at[1] + 18) + 'px';
}
// the mark for a refused spot: the same red, crossed
const refuseTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d');
  g.fillStyle = 'rgba(140,25,15,0.4)'; g.fillRect(0, 0, 16, 16); g.fillStyle = 'rgb(220,45,28)';
  g.fillRect(0, 0, 16, 2); g.fillRect(0, 14, 16, 2); g.fillRect(0, 0, 2, 16); g.fillRect(14, 0, 2, 16);
  for (let i = 3; i < 13; i++) { g.fillRect(i, i, 1, 1); g.fillRect(15 - i, i, 1, 1); }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; return t; })();
el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { ghost.at = local(e); updateGhost(); brushAt(); } });
el.addEventListener('pointerleave', () => { ghost.at = null; clearGhost(); brushAt(); });

// --- Growth marks (G): the player paints ground for the reeve (src/marks.js) ---
// One canvas over the whole map, 8 px a tile, laid on the ground like the ghost: a faint wash on each marked tile
// and a dashed edge where a mark meets ground of another kind. Redrawn only when the marks change.
let stroke = null;   // the last screen point of a marking drag
const MARK_PX = 8;
const MARK_COL = { home: [196, 146, 62], land: [184, 164, 64], craft: [160, 78, 52], clear: [104, 102, 96] };
const markCanvas = document.createElement('canvas');
markCanvas.width = markCanvas.height = world.N * MARK_PX;
const markLay = { key: null, any: false, tex: new THREE.CanvasTexture(markCanvas), mesh: null, brush: null };
markLay.tex.magFilter = THREE.NearestFilter; markLay.tex.minFilter = THREE.NearestFilter; markLay.tex.generateMipmaps = false;
markLay.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), material(markLay.tex, null));
markLay.mesh.position.set(SIZE / 2, wy(SIZE / 2), 0);
markLay.mesh.material.depthTest = false;
markLay.mesh.renderOrder = 2.8;   // on the ground: over the fields and ways, under homes, works and their shadows   // on the ground: over the fields and ways, under homes, works and their shadows
markLay.mesh.visible = false; scene.add(markLay.mesh);
function marksShown() { return !choosing && !VISIT && sim.settlements[0].kind !== 'band' && (!!ui.marking || bars.tabNow() === 'works'); }
function refreshMarks() {
  const m = sim.settlements[0].marks || {};
  const key = Object.entries(m).map(e => e.join(':')).join(',');
  if (key === markLay.key) return;
  markLay.key = key; markLay.any = key !== '';
  const g = markCanvas.getContext('2d'), n = world.N, P = MARK_PX;
  g.clearRect(0, 0, markCanvas.width, markCanvas.height);
  const at = (x, y) => (x < 0 || y < 0 || x >= n || y >= n ? null : m[y * n + x] || null);
  for (const [j, kind] of Object.entries(m)) {
    const c = MARK_COL[kind]; if (!c) continue;
    const x = +j % n, y = Math.floor(+j / n), px = x * P, py = y * P;
    g.fillStyle = `rgba(${c},${kind === 'clear' ? 0.38 : 0.34})`; g.fillRect(px, py, P, P);
    g.fillStyle = `rgba(${c.map(v => Math.round(v * 0.6))},0.9)`;
    const w = kind === 'clear' ? 3 : 2;
    // dashes 2 on, 2 off, counted along the map so they run on from tile to tile
    for (let i = 0; i < P; i++) {
      const on = (i >> 1) % 2 === 0;
      if (!on) continue;
      if (at(x, y - 1) !== kind) g.fillRect(px + i, py, 1, w);
      if (at(x, y + 1) !== kind) g.fillRect(px + i, py + P - w, 1, w);
      if (at(x - 1, y) !== kind) g.fillRect(px, py + i, w, 1);
      if (at(x + 1, y) !== kind) g.fillRect(px + P - w, py + i, w, 1);
    }
  }
  markLay.tex.needsUpdate = true;
}
// the brush under the cursor while marking: the 3 by 3 tiles a press would paint
const brushCanvas = document.createElement('canvas');
brushCanvas.width = brushCanvas.height = 3 * MARK_PX;
markLay.brush = new THREE.Mesh(new THREE.PlaneGeometry(3 * TILE, 3 * TILE), material(new THREE.CanvasTexture(brushCanvas), null));
markLay.brush.material.map.magFilter = THREE.NearestFilter;
markLay.brush.material.depthTest = false;
markLay.brush.renderOrder = ISO ? 0.75 : 29; markLay.brush.visible = false; scene.add(markLay.brush);
let brushKind = '';
function brushAt() {
  const tile = ui.marking && ghost.at && !choosing && !ui.menu ? tileUnder(ghost.at[0], ghost.at[1]) : -1;
  markLay.brush.visible = tile >= 0;
  if (tile < 0) return;
  if (brushKind !== ui.marking) {
    brushKind = ui.marking;
    const g = brushCanvas.getContext('2d'), S = brushCanvas.width, c = MARK_COL[ui.marking] || [235, 228, 210];
    g.clearRect(0, 0, S, S);
    g.fillStyle = `rgba(${c},0.18)`; g.fillRect(0, 0, S, S);
    g.fillStyle = ui.marking === 'rub' ? 'rgba(250,244,228,0.95)' : `rgba(${c.map(v => Math.round(v * 0.6))},0.9)`;
    g.fillRect(0, 0, S, 1); g.fillRect(0, S - 1, S, 1); g.fillRect(0, 0, 1, S); g.fillRect(S - 1, 0, 1, S);
    markLay.brush.material.map.needsUpdate = true;
  }
  const tx = tile % world.N, ty = Math.floor(tile / world.N);
  markLay.brush.position.set((tx + 0.5) * TILE, wy((ty + 0.5) * TILE), 0);
}
function paintAt(pt) {
  const tile = tileUnder(pt[0], pt[1]);
  if (tile < 0 || !ui.marking) return;
  if (paintMarks(sim.settlements[0], world, brushTiles(world, tile, 3), ui.marking === 'rub' ? null : ui.marking)) refreshMarks();
}
function toggleMarks() {
  if (VISIT || sim.settlements[0].kind === 'band' || choosing) return;
  bars.tab('works');
  ui.marksOpen = !ui.marksOpen;
  if (!ui.marksOpen) ui.marking = null;
  refresh();
}

// What the waymark says of the neighbour beyond it.
function waymarkWords(nb) {
  if (nb.dead) return `${nb.name} stands empty.`;
  const kind = { farm: 'Farmers', hill: 'Hill folk', wood: 'Woodland folk', fish: 'Fisher folk' }[nb.kind] || 'Folk';
  const plenty = plentyShort(nb).plenty.map(g => GOOD_NAMES[g] || g);
  const goods = plenty.length ? 'with ' + (plenty.length > 1 ? plenty.slice(0, -1).join(', ') + ' and ' + plenty[plenty.length - 1] : plenty[0]) + ' to spare' : 'with little to spare';
  return nb.way === 'sea' ? `Boats can cross to ${nb.name}, ${wayWords(nb)}. ${kind}, ${goods}.` : `The way runs on to ${nb.name}, ${wayWords(nb)}. ${kind}, ${goods}.`;
}
// A tap on the land, not setting anything: say what is there.
function tellAbout(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= world.N || ty >= world.N) return null;
  const st = sim.settlements[0], tile = ty * world.N + tx, dep = world.depositAt[tile];
  let title = null, line = null;
  const w = st.kind === 'band' ? null : siteAt(st, world, tile);
  const nbHere = (sim.neighbours || []).find(n => { const p = waymarkAt(world, n); return p && Math.abs(tx * world.TILE + world.TILE / 2 - p[0]) < 12 && Math.abs(ty * world.TILE + world.TILE / 2 - (p[1] - 6)) < 12; });
  const SHOP_SAY = { mill: ['Mill', 'The mill. Grain is ground to flour here.'], bakehouse: ['Bakehouse', 'The bakehouse. Flour is baked into bread here; the oven eats wood.'], tannery: ['Tannery', 'The tannery. Hides become leather here.'], weaver: ['Weaving shed', 'The weaving shed. Wool becomes cloth here.'],
    smithy: ['Smithy', 'The smithy. Ore and charcoal become copper here.'] };
  if (nbHere) [title, line] = [nbHere.name, waymarkWords(nbHere)];
  else if (w && w.built && w.type === 'smithy' && w.bloom) [title, line] = w.bloom.built ? ['Smithy and bloomery', 'The smithy and its bloomery. Ore and charcoal become copper and iron here.']
    : ['Smithy', 'The smithy. A bloomery is to be built by it.'];
  else if (w && w.built && SHOP_SAY[w.type]) [title, line] = SHOP_SAY[w.type];
  else if (dep >= 0) {
    const kind = world.deposits[dep].kind;
    title = { stone: 'Stone', clay: 'Clay', copper: 'Copper', bogiron: 'Bog iron', ironrock: 'Iron', peat: 'Peat' }[kind];
    line = { stone: 'Good stone here.', clay: 'Clay in the bank.', copper: 'Green-stained rock. Copper, maybe.', bogiron: 'Bog iron in the wet ground.', ironrock: 'Red-streaked stone. Iron, the smith says.', peat: 'Peat under the heather. It burns, once dried.' }[kind];
    if (w && w.dep === dep) line += ' ' + leftWords(w) + '.';
    else if (kind === 'ironrock' && st.kind !== 'band' && !ironMineAllowed(st)) line += ' The smith cannot yet work the hard ore.';
  } else if (st.kind !== 'band' && coppiceAt(st, tile)) { title = 'Coppice'; line = coppiceWords(coppiceAt(st, tile)); }
  else if (st.kind !== 'band' && pastureAt(st, tile)) { title = 'Pasture'; line = pastureWords(pastureAt(st, tile)); }
  else if (st.kind !== 'band' && st.felled && tile in st.felled) { title = 'Cut over'; line = 'Cut over. It will grow back in time.'; }
  else if (world.tiles[tile] === 2) { title = 'Woodland'; line = 'Standing timber.'; }
  else if (world.soil && world.tiles[tile] === WATER) [title, line] = [['Sea', 'The open sea.'], ['Lake', 'Still water.'], ['River', 'Running water. Roads ford it.']][world.wkind[tile] - 1] || [null, null];
  else if (world.soil && world.rock[tile]) { title = 'Crag'; line = 'Bare rock. Nothing grows or stands here.'; }
  else if (world.soil) {
    const so = world.soil[tile], words = [['Fair soil', 'Middling ground. It bears as fields mostly do.'], ['Good deep soil', 'Deep, dark earth. Fields here bear a quarter more.'],
      [world.moor[tile] ? 'Moor' : 'Thin and stony', world.moor[tile] ? 'Rough moor. Good for sheep; fields here bear a quarter less.' : 'Thin, stony ground. Fields here bear a quarter less.'],
      ['Wet ground', 'Sodden ground. Fields here bear half, until it is drained.']][so];
    [title, line] = words;
    if (st.fields.includes(tile)) {
      title = 'Field, ' + title[0].toLowerCase() + title.slice(1);
      // revamp: whose field it is and who works it (src/revamp/land.js)
      const p = st.plots.find(q => q.tiles.includes(tile)), lw = p && !VISIT && tribeOf()?.fieldWords(p.id);
      if (lw) line = lw + ' ' + line;
    }
  }
  if (title) bars.banner(title, line);
  else bars.hideBanner(); // a tap on open ground puts away what was said
  return line;
}
// What a coppice looks like to the folk: how many stools, how many cut, when the rest are ready.
function coppiceWords(c) {
  const n = c.tiles.length;
  if (c.planted < 1) return `A coppice of ${n} stools. Being planted.`;
  if (c.tended < 0.5) return `A coppice of ${n} stools. Untended: it is not growing.`;
  const cut = c.cuts.filter(k => k > 0).length;
  const wait = Math.max(0, Math.ceil(Math.min(...c.ages.map((a, i) => (c.cuts[i] ? COPPICE_ROT : COPPICE_FIRST) - a))));
  const when = wait <= 0 ? 'some ready to cut' : `the next ready in ${wait} year${wait === 1 ? '' : 's'}`;
  return `A coppice of ${n} stools. ${cut ? cut + ' cut, ' + when : when[0].toUpperCase() + when.slice(1)}.`;
}
// What a pasture looks like to the folk: hedged or not, and its flock.
function pastureWords(p) {
  if (p.hedged < 1) return `A pasture of ${p.tiles.length} acres. Being hedged.`;
  const of = `A pasture of ${p.tiles.length} acres`, bears = pastureBears(p, grassX(sim.settlements[0], world));
  if (!p.flock) return `${of}, hedged. It waits for lambs from the herd.`;
  if (p.tended < 0.5) return `${of}. ${p.flock} beasts, untended: they stray and sicken.`;
  return `${of}. ${p.flock} beasts${p.flock < bears * 0.75 ? `, filling toward ${bears}` : ''}.`;
}
// a matter of rule waits for the headman (rule.js): a rising or a quarrel
const ruleCard = () => { const tr = tribeOf(); return tr ? openRuleCard(tr.state) : null; };
let cardWas = 1;   // the speed to go on at once a card is answered
// The tribe's shops follow the headman's buildings on the map: built once raised, gone once taken off before it was raised.
function syncShops() {
  const tr = tribeOf(); if (!tr || !tr.state.buildings) return;
  const on = sim.settlements[0].buildings;
  tr.state.buildings = tr.state.buildings.filter(b => { const o = on.find(x => x.tile === b.tile && x.type === b.type); b.built = !!o?.built; return !!o; });
}
function runSeasons(n, onClock = false) {
  const said = [];
  for (let k = 0; k < n; k++) { said.push(...(step(sim, homeWorld) || [])); }
  syncShops();   // shops work once raised
  const tlog = tribeOf()?.state.log, tseen = new Set(tlog || []);
  tribeOf()?.step(n); if (rv && tribeOn?.headName) rv.headman.name = tribeOn.headName;
  // the clans' warnings (rule.js) as a banner: grumbling, refusing dues, laying down work, the missed harvest feast
  if (tlog) { const fresh = [...new Map(tlog.filter(l => !tseen.has(l) && /grumbling|refuse to pay|laid down their work|No harvest feast/.test(l.text)).map(l => [l.text, l])).values()];
    if (fresh.length) bars.banner('Word from the clans', fresh.map(l => l.text).join(' ')); }
  resyncLook();
  saveSim();
  // a petition or a happening waits for the player's answer: the clock stops until it is given (voices.js)
  if (onClock && (openCard(sim) || ruleCard())) { cardWas = ui.speed || cardWas; ui.speed = 0; acc = 0; refresh(); return; }
  if (onClock && settings.autoPause) {
    for (const line of said) {
      const g = GREAT.find(([re]) => re.test(line));
      if (g) { ui.speed = 0; acc = 0; refresh(); bars.banner(g[1], line, true); return; }
    }
  }
  // the clock stops each spring, if the player asks it to in Settings (off unless chosen)
  if (onClock && settings.yearPause && sim.season === 0) { ui.speed = 0; acc = 0; refresh(); bars.banner('A new year', `Spring of year ${sim.year}. Set the clock going again when ready.`, true); return; }
  refresh();
}
function refresh() { refreshMarks(); refreshFields(); refreshHouses(); refreshWorks(); bars.update(sim, { ...ui, canSettle: canSettle(sim.settlements[0]), choosing }); if (visitCell) visitCell.textContent = visitWords().short; setCursor(); updateGhost(); startScreen().set(choosing); }
// The start screen: the region map, where the player picks a village site and how to begin there.
let startMap = null;
const startScreen = () => startMap || (startMap = makeStartMap({ revamp: REVAMP, seed, site, region: () => region || regionOf(seed), homeLand, begin,
  clearSave: () => { try { localStorage.removeItem(SAVE); localStorage.removeItem('isles2.tribe'); } catch (e) { /* */ } tribeOn?.close?.(); tribeOn = null; } }));
function begin(start) {
  sim = newSim(seed, homeWorld, start, { revamp: REVAMP }); sim.site = site; choosing = false; ui.speed = 0; lastSpeed = 1; ui.worksOpen = false; ui.works = null; ui.menu = false; acc = 0;
  saveSim(); startView(); applyCamera(); refresh();
}
woodUI();
const bars = makeUI(view, {
  visit: id => goVisit(id),
  climate: () => world.climate || null,
  // the revamp: only the works and the headman's buildings the tribe's classes need (src/revamp/buildings.js)
  tribeBar: () => { const tr = tribeOf(); return tr ? tribeBar(tr.state) : null; },
  offer: () => { const tr = tribeOf(); return tr ? new Set([...RV_WORKS, ...offered(tr.state.families)]) : null; },
  offerTip: k => { const tr = tribeOf(); if (!tr || !costOf(k)) return null; const st = tr.state, q = quote(k, sellersOf(st), g => tr.price(g));
    const cost = Object.entries(costOf(k)).map(([g, n]) => `${n} ${g}`).join(', ');
    return [`The headman buys ${cost} from the families for about ${q.grain} grain; he has ${Math.floor(st.treasury.store['wheat:1'] || 0)}.`,
      ...Object.keys(q.short).map(g => `The families are ${q.short[g]} ${g} short.`),
      BUILDINGS[k]?.toll ? `It is his: those who work there pay him one part in ${Math.round(1 / BUILDINGS[k].toll)}.` : 'It is his.'];
  },
  speed: v => setSpeed(v),
  marks: () => toggleMarks(),
  mark: k => { if (ui.marking === k) ui.marking = null; else { ui.marking = k; ui.works = null; ui.worksOpen = false; } refresh(); },
  setReeveBuilds: v => { setReeveBuilds(sim, v); saveSim(); refresh(); },
  pick: k => { if (VISIT) { bars.banner('Not your land', 'You are only looking. Go home to lay out works.'); return; } ui.marking = null; if (ui.works === k) { ui.works = null; ui.worksOpen = false; } else { ui.works = k; ui.worksOpen = true; } refresh(); },
  menu: v => setMenu(v),
  slots: () => [1, 2, 3].map(readSlot),
  autosave: () => readSlot(0),
  saveSlot: n => saveSlot(n),
  load: n => loadSlot(n),
  settings: () => settings,
  setSetting,
  save: () => saveSim(),
  answerAsk: give => { answerAsk(sim, give); saveSim(); refresh(); },
  world: () => world,
  // the answer to a petition or a happening: what came of it in the banner, then the clock goes on as it was
  answerCard: i => { const rc = ruleCard(); if (rc) { const t = answerRule(tribeOf().state, i); tribeOf().save(); tribeOf().refresh(); saveSim(); if (t) bars.banner(rc.title, t, !!tribeOf().state.over); setSpeed(cardWas || 1); return; }
    const c = openCard(sim), t = answerCard(sim, i); saveSim(); if (c && t) bars.banner(c.title, t); setSpeed(cardWas || 1); },
  ruleCard: () => ruleCard(),
  setReeve: on => { setReeve(sim, on); saveSim(); refresh(); },
  ration: () => { sim.ration = (sim.ration + 2) % 3; saveSim(); refresh(); },
  reset: () => { try { localStorage.removeItem(SAVE); localStorage.removeItem('isles2.tribe'); } catch (e) { /* */ } tribeOn?.close?.(); tribeOn = null; if (VISIT) { location.search = visitUrl(null); return; } ui.menu = false; choosing = true; ui.worksOpen = false; ui.works = null; acc = 0; bars.hideBanner(); refresh(); },
  begin,
  settle: () => {
    if (!canSettle(sim.settlements[0])) return;
    settle(sim, homeWorld); saveSim(); refresh();
    bars.banner('A village is founded', 'The wandering is over. Here the folk will stay.');
  },
});
// Visiting: the way there and back (the page loads again with or without ?visit=), and what the visited village is.
function visitUrl(id) {
  const q = new URLSearchParams(location.search);
  if (id == null) q.delete('visit'); else q.set('visit', id);
  if (!q.has('site') && site != null) q.set('site', site);
  return '?' + q.toString();
}
function goVisit(id) { saveSim(); location.search = visitUrl(id); }
function goHome() { saveSim(); location.search = visitUrl(null); }
function visitWords() {
  const nb = look && look.visiting, st = look && look.settlements[0];
  if (!nb) return { short: '', title: '', text: '' };
  const folk = nb.bands.reduce((a, b) => a + b, 0), fed = (nb.last && nb.last.fed) ?? 1;
  const kind = { farm: 'Farmers', hill: 'Hill folk', wood: 'Woodland folk', fish: 'Fisher folk' }[nb.kind] || 'Folk';
  const food = Math.round(['grain', 'fish', 'meat', 'milk', 'wild'].reduce((a, g) => a + (nb.store[g] || 0), 0));
  const fedW = nb.dead ? 'It stands empty.' : fed >= 0.97 ? 'They eat well.' : fed >= 0.85 ? 'They eat thin.' : 'They go hungry.';
  return { short: `At ${nb.name}: ${nb.dead ? 'empty' : folk + ' folk'}`, title: nb.name,
    text: `${kind}, ${folk} folk. ${fedW} ${food} food in store, ${Math.round(nb.store.wood || 0)} wood. ${st.plots.length} fields, ${Math.round(nb.herd || 0)} beasts, ${Math.round(nb.flock || 0)} sheep. You are only looking: press H to go home.` };
}

if (VISIT) {
  const group = document.querySelector('.bar.top .group'), menuB = group && group.querySelector('.menu');
  if (group) {
    visitCell = document.createElement('span'); visitCell.className = 'cell when';
    const home = document.createElement('button'); home.className = 'btn menu'; home.textContent = 'Home'; home.title = 'Go home (H)';
    home.addEventListener('click', goHome);
    group.insertBefore(home, menuB || null);
    const cells = document.querySelector('.bar.top .cells'); if (cells) cells.append(visitCell);
  }
}
refresh();
if (VISIT) { const v = visitWords(); bars.banner(v.title, v.text); }

// For the test script: read and set the camera, and drive the settlement.
window.__isles = {
  placeAt: (mode, tx, ty, say = true) => placeAt(mode, tx, ty, say),
  grade: (mix, edge) => { grade.mat.uniforms.uMix.value = mix; if (edge != null) grade.mat.uniforms.uEdge.value = edge; },
  theWorld: () => world,
  region: () => inRegion(),
  toggleRegion: () => toggleRegion(),
  zoomOut: () => { const st = isoSteps(); cam.scale = st[0]; applyCamera(); },
  regionTap: (x, y) => regionTap(x, y),
  freeKnown: () => Found.freeKnown(sim, homeWorld, Know.seenMask(sim)).map(c => ({ x: c.p.x, y: c.p.y, name: c.p.name })),
  regionData: (rx, ry) => living.toData(rx, ry),
  movers: () => living.movers(),
  phase: v => { phasePeek = v; },
  shown: v => { shownPeek = v; },
  canFarmAt: (tx, ty) => tx >= 0 && ty >= 0 && tx < world.N && ty < world.N && canFarm(sim, world, ty * world.N + tx) && !sim.settlements[0].fields.includes(ty * world.N + tx),
  centre: (x, y) => { cam.cx = x; cam.cy = y; applyCamera(); },
  dataScreen: (x, y) => { const [a, b] = offScreen(x - snap.cx, y - snap.cy); return [VX + a, VY + b]; },
  regionHome: () => [region.sites[world.site].x, region.sites[world.site].y],
  regionAt: (rx, ry) => { const [x, y] = living.toData(rx, ry); return offScreen(x - snap.cx, y - snap.cy).map((v, i) => v + (i ? VY : VX)); },
  startMap: () => startScreen(),
  sim: () => sim,
  visiting: () => (VISIT ? visitId : null),
  visitLook: () => (look ? JSON.parse(JSON.stringify(look.settlements[0])) : null),
  lookOps: () => (look ? look.visiting.look.ops.slice() : null),
  goHome: () => goHome(),
  goVisit: id => goVisit(id),
  card: () => openCard(sim),
  ruleCard: () => ruleCard(),
  answerRule: i => { const tr = tribeOf(); const t = tr && answerRule(tr.state, i); tr?.save(); tr?.refresh(); refresh(); return t; },
  answerCard: i => { answerCard(sim, i); saveSim(); refresh(); },
  waymark: () => (sim.neighbours && sim.neighbours[0] ? waymarkAt(world, sim.neighbours[0]) : null),
  begin: start => begin(start),
  choosing: () => choosing,
  settle: (force) => { if (force || canSettle(sim.settlements[0])) { settle(sim, homeWorld); saveSim(); refresh(); bars.banner('A village is founded', 'The wandering is over. Here the folk will stay.'); return true; } return false; },
  step: n => runSeasons(n),
  setSpeed: v => setSpeed(v),
  speed: () => ui.speed,
  menu: open => setMenu(!!open),
  menuOpen: () => ui.menu,
  saveSlot: n => saveSlot(n),
  slots: () => [1, 2, 3].map(n => (readSlot(n) || {}).label || null),
  tab: k => bars.tab(k),
  setFieldsMode: v => { ui.worksOpen = !!v; ui.works = v ? 'field' : null; refresh(); },
  setWorksMode: type => { ui.worksOpen = !!type; ui.works = type || null; refresh(); },
  toggleField: (tx, ty) => toggleFieldAt(tx, ty),
  tapCoppice: (tx, ty) => toggleCoppiceAt(tx, ty),
  tapPasture: (tx, ty) => togglePastureAt(tx, ty),
  whyNotWork: (type, tx, ty) => whyNotWork(sim, world, type, ty * world.N + tx),
  canFarm: (tx, ty) => canFarm(sim, world, ty * world.N + tx),
  // set a work exactly on a tile (tests), or as a tap does, the village picking the spot near it
  toggleWork: (type, tx, ty) => toggleWorkAt(type, tx, ty, false, true),
  tapWork: (type, tx, ty) => toggleWorkAt(type, tx, ty),
  // as a player's tap does, asking first if cottages would be pulled down; answer(true|false) to the question
  tapAsk: (type, tx, ty) => (type === 'field' ? toggleFieldAt(tx, ty, true) : toggleWorkAt(type, tx, ty, true)),
  asking: () => bars.asking(),
  // the ghost under the cursor (src/place.js preview), and where a tile's middle is on the screen
  ghost: () => ghost.last && { ok: ghost.last.ok, why: ghost.last.why, take: ghost.last.take, gone: ghost.last.gone.length, shown: !!ghost.mesh, tip: ghostTip.style.display === 'none' ? '' : ghostTip.textContent,
    add: Object.fromEntries(Object.entries(ghost.last.add).map(([k, v]) => [k, v.map(o => o.type ? o.type + ':' + o.tile + (o.rot ? '@' + o.rot.toFixed(2) : '') : o.tiles ? o.tiles.length + ' tiles' : 'track')])) },
  previewAt: (mode, tx, ty) => { const p = preview(sim, world, mode, ty * world.N + tx, cottagesOf); return { ok: p.ok, take: p.take, gone: p.gone.length }; },
  tileOnScreen: (tx, ty) => { const r = view.getBoundingClientRect(); return [r.left + W / 2 + ((tx + 0.5) * world.TILE - cam.cx) * cam.scale, r.top + H / 2 + ((ty + 0.5) * world.TILE - cam.cy) * cam.scale]; },
  look: (cx, cy, scale) => { cam.cx = cx; cam.cy = cy; cam.scale = scale; applyCamera(); },
  waysUnderCottages: () => { const st = sim.settlements[0], cs = cottagesOf(sim), b = fixRoads().bent;
    const lines = world.roads.map(r => ({ pts: resample(b.get(r) || r.shown || r.pts), reach: (r.w - 1) / 2, k: 'road' })).concat((st.tracks || []).map(t => ({ pts: resample(t.pts), reach: ((t.w || 3) - 1) / 2, k: t.lane ? 'lane' : 'track' })));
    return cs.flatMap(c => lines.filter(L => L.pts.some(p => offCottage(c, p[0], p[1], true) < L.reach)).map(L => L.k + ':' + c.key)); },
  roadsOverCottages: () => { const cs = cottagesOf(sim); return [roadsOver(cs, new Map()).length, roadsOver(cs, fixRoads().bent).length, fixRoads().blocked.size]; },
  // footpaths that run over a cottage other than their own, and cottages left with no way at all
  footOver: () => {
    const cs = cottagesOf(sim), t0 = performance.now(), f = footpaths(sim.settlements[0], cs, fixRoads().bent), ms = Math.round(performance.now() - t0);
    const over = f.filter(p => { const own = cs.find(c => Math.hypot(c.x - p.pts[0][0], c.y - p.pts[0][1]) < 0.5);
      return resample(p.pts).some(q => offCottage(own, q[0], q[1]) > 0.5 && cs.some(o => o !== own && offCottage(o, q[0], q[1], true) < 0.5)); }).length;
    return { paths: f.length, over, ms, cottages: cs.length, unlinked: footpaths.unlinked };
  },
  marks: () => marks.length,
  growthMarks: () => ({ ...(sim.settlements[0].marks || {}) }),
  paintMarks: (tiles, kind) => { paintMarks(sim.settlements[0], world, tiles, kind); saveSim(); refresh(); },
  marking: () => ui.marking,
  marksShown: () => markLay.mesh.visible,
  // iso: each cottage's turn as drawn, its door, and whether a footpath leaves it
  faces: () => cottagesOf(sim).map(c => { const r = houseFace.get(c.key), f = lastFoot.find(p => p.k === c.key);
    return { key: c.key, x: Math.round(c.x), y: Math.round(c.y), rot: c.rot, face: r, path: f ? f.pts.map(p => p.map(Math.round)) : null }; }),
  cottages: () => cottagesOf(sim).map(c => c.key),
  footpaths: () => footpaths(sim.settlements[0], cottagesOf(sim), fixRoads().bent).map(f => f.pts.map(p => p.map(Math.round))),
  canWork: (type, tx, ty) => simCanWork(sim, world, type, ty * world.N + tx),
  deposits: () => world.deposits.map(d => ({ kind: d.kind, tiles: [...d.tiles], x: d.x, y: d.y, size: d.size, amount: d.amount })),
  tellAbout: (tx, ty) => tellAbout(tx, ty),
  trees: () => trees.map(o => ({ x: o.x, y: o.y })),
  tile: world.TILE, n: world.N,
  shownHouses: () => shownHouses,
  openLedger: v => bars.openLedger(v),
  world: { seed, size: SIZE, houses: byType('house').length, trees: byType('tree').length },
  cam: () => ({ ...cam, iso: ISO, w: W, h: H }),
  // the ground point under a screen point (view px), and the screen point over a ground point
  dataAt: (sx, sy) => dataAt(sx, sy),
  screenAt: (x, y) => { const [sx, sy] = offScreen(x - snap.cx, y - snap.cy); return { x: sx + VX, y: sy + VY }; },
  steps: () => (ISO ? isoSteps() : null),
  // the same, as the GPU draws it (the checks hold the two together)
  screenGL: (x, y) => { const v = new THREE.Vector3(x, wy(y), 0).project(camera); const cw = ISO ? bufW * pxSize() : W, ch = ISO ? bufH * pxSize() : H; return { x: (v.x + 1) / 2 * cw, y: (1 - v.y) / 2 * ch }; },
  set: (cx, cy, scale) => { cam.cx = cx; cam.cy = cy; cam.scale = scale; applyCamera(); },
  village: () => ({ ...world.village }),
  dock: () => (world.dock ? { ...world.dock } : null),
  mill: () => (mill ? { x: mill.x, y: mill.y } : null),
  folk: p => folk.stats(p),
  peekYear: p => { yearPeek = p; },
  homes: () => shownHomes.map(h => ({ ...h })),
  // the smith's steps, forced on: copper and iron tools counted as made, and the bloomery raised if ordered
  unlockIron: (raise) => {
    const st = sim.settlements[0];
    st.made = { cu: Math.max(20, (st.made || {}).cu || 0), fe: Math.max(20, (st.made || {}).fe || 0) };
    if (raise) for (const b of st.buildings) if (b.type === 'smithy' && b.bloom) Object.assign(b.bloom, { paid: true, built: true, progress: 1 });
    saveSim(); refresh();
  },
};

// --- The living map: M goes out to the land round home and back; a tap there tells of a village or sends a scout ---
let homeView = null;
function toggleRegion() {
  if (!living) return;
  if (inRegion()) { const v = homeView || { scale: 1, cx: world.village.x, cy: world.village.y }; Object.assign(cam, v); }
  else { homeView = { scale: cam.scale, cx: cam.cx, cy: cam.cy }; const rs = regionSteps(); cam.scale = rs[rs.length - 1]; cam.cx = SIZE / 2; cam.cy = SIZE / 2; }
  applyCamera(); updateGhost();
}
function regionTap(x, y) {
  const r = living.pick(sim, x, y, 1 / (ISO_A * cam.scale));
  if (!r) { bars.hideBanner(); return; }
  // an empty place, or a ruin: send a party to found a daughter village there (Dustin 2026-12-02)
  const P = r.place || (r.village && r.village.dead ? (r.village.site != null ? { site: r.village.site } : { spare: r.village.spare }) : null);
  if (P && Found.foundPlan) {
    const plan = Found.foundPlan(sim, homeWorld, P);
    if (!plan.ok) { bars.banner(r.words ? r.words[0] : 'No one can go', plan.why); return; }
    bars.found(plan, { start: Found.PARTY_START, min: Found.PARTY_MIN, leans: Found.reeveChoices(sim), leanWords: Found.LEAN_SHORT,
      pack: (n, extra) => Found.packFor(sim, n, extra),
      send: (n, extra, lean) => {
        const sent = Found.sendFounders(sim, homeWorld, P, n, extra, lean);
        saveSim(); refresh();
        if (sent.ok) bars.banner('The party sets out', `${sent.party.bands.reduce((a, k) => a + k, 0)} folk set out for ${sent.party.name}. They will found the village as the season turns.`);
        else bars.banner('No one went', sent.why);
      } });
    return;
  }
  if (r.village && r.words) {
    if (r.village.dead) { bars.banner(r.words[0], r.words[1] + ' None live there to visit.'); return; }
    if (r.village.site == null && r.village.spare == null) { bars.banner(r.words[0], r.words[1]); return; }
    bars.ask(`${r.words[0]}. ${r.words[1]}`, 'Go there', 'Not now', yes => { if (yes) goVisit(r.id); });
    return;
  }
  if (r.words) { bars.banner(r.words[0], r.words[1]); return; }
  if (!r.fog || !Know.scoutPlan) return;
  const plan = Know.scoutPlan(sim, world, r.fog.x, r.fog.y);
  if (!plan || !plan.ok) { bars.banner('Unknown land', (plan && plan.why) || 'No one knows what lies there.'); return; }
  const d = plan.days === 1 ? "a day's" : `${plan.days} days'`;
  bars.ask(`Unknown land, ${d} walk away. Send a scout to look? A grown hand is gone for the season.`, 'Send a scout', 'Not now', yes => {
    if (!yes) return;
    const sent = Know.sendScout(sim, world, r.fog.x, r.fog.y);
    saveSim(); refresh();
    if (sent && sent.ok) bars.banner('A scout sets out', `Back by the season's end, with word of what lies that way.`);
    else bars.banner('No scout', (sent && sent.why) || 'No one could be spared.');
  });
}

// --- Loop ---
const clock = new THREE.Clock();
let yearPeek = null;
let shownPeek = null; // for the checks: hold every building's raising at a set point
let phasePeek = null; // for the checks: hold the season's progress (the living map's walkers) // for the checks: hold the year at a set point
const ambient = makeAmbient(THREE, scene, world, wy, material, { iso: ISO });
let lastT = 0;
function frame() {
  const t = clock.getElapsedTime();
  const dt = Math.min(0.5, t - lastT); lastT = t;
  if (ui.speed && !choosing && !openCard(sim) && !ruleCard()) {
    acc += dt * ui.speed;
    if (acc >= PERIOD) { acc -= PERIOD; runSeasons(1, true); }
  }
  if (held.size && !ui.menu && !choosing) {
    let vx = 0, vy = 0;
    for (const k of held) { const d = PAN_KEYS[k]; if (d) { vx += d[0]; vy += d[1]; } }
    if (vx || vy) panBy(-vx * 600 * dt, -vy * 600 * dt);
  }
  if (mills.length) {
    const turning = millsTurning(D().settlements[0]);
    for (const m of mills) if (turning.has(m.sails)) m.sails.set(m.sails.a - dt * 0.5);
  }
  for (const m of marks) m.material.opacity = 0.6 + 0.4 * Math.sin(t * 5); // the marked cottages pulse
  for (const m of ghost.marks) m.material.opacity = 0.65 + 0.3 * Math.sin(t * 5);
  if (ghost.mesh) ghost.mesh.material.opacity = 0.68 + 0.12 * Math.sin(t * 3);
  // a building rises through the season: the drawing climbs from progress toward what this season's crew should add by the turn
  // (last season's gain, `raised`, or a full crew's share in the first), so the roof is laid before the building stands
  if (!choosing) { let moved = false; for (const b of sim.settlements[0].buildings || []) if (!b.built) {
    // no crew last season: none is drawn working (a frame never climbs then drops back); winter goes at half the pace
    const wk = q => (q === 3 ? 0.5 : 1), pace = wk(sim.season) / wk((sim.season + 3) % 4);
    const gain = !b.paid ? 0 : b.crew == null ? wk(sim.season) / (BUILD_SEASONS[b.type] || 2) : b.crew > 0 ? (b.raised || 0) * pace : 0;
    const v = shownPeek ?? Math.min(0.97, (b.progress || 0) + gain * Math.min(1, acc / PERIOD));
    if (Math.round(v * 40) !== Math.round((b.shown ?? -1) * 40)) moved = true;
    Object.defineProperty(b, 'shown', { value: v, writable: true, configurable: true, enumerable: false });
  } if (moved) refreshWorks(); }
  // the year drifts on through the season, not all at once at its turn
  seasons.set(yearPeek ?? sim.season + (choosing ? 0 : Math.min(1, acc / PERIOD)));
  const fade = (performance.now() / 1000 - fieldFadeAt) / FIELD_FADE;
  fieldWasMesh.visible = fade < 1;
  if (fade >= 1 && fieldWasTex) { fieldWasTex.dispose(); fieldWasTex = null; } // the old fields are gone from the GPU too
  if (fade < 1) fieldWasMesh.material.opacity = 1 - fade * fade * (3 - 2 * fade);
  const hamlet = D().settlements[0].kind === 'hamlet';
  for (const b of boats) {
    b.m.visible = (b.k === 0 && D().settlements[0].kind !== 'band') || hamlet;
    b.m.position.set(b.x, wy(b.y) + Math.sin(t * 1.3 + b.k * 2) * 0.6, 0);
    b.m.rotation.z = -b.rot + Math.sin(t * 0.9 + b.k) * 0.04;
  }
  if (flame.visible) flame.scale.set(1 + Math.sin(t * 9) * 0.12, 1 + Math.sin(t * 13 + 1) * 0.18, 1);
  if (flame.visible) {
    const st = D().settlements[0];
    smokes.forEach((m, i) => {
      const f = ((t * 0.35 + i / 3) % 1);
      m.position.set(st.x + Math.sin(t * 0.7 + i * 2) * 2 + f * 8, wy(st.y) + 4 + f * 26, 0);
      m.scale.setScalar(0.6 + f * 1.1); m.material.opacity = 1 - f;
    });
  }
  if (rv) { const tr = rv.treasury, w = `${innerWidth < 1400 ? 'His store' : "Headman's store"}: ${tr.meat} meat, ${tr.grain} grain`;
    if (!rvStore) { rvStore = document.createElement('span'); rvStore.className = 'cell'; rvStore.title = "The headman's own store, kept by his family: what he hunts and takes"; const c = document.querySelector('.bar.top .cells'); if (c) c.append(rvStore); }
    if (rvStore.textContent !== w) rvStore.textContent = w;
    rv.update(dt, camera, !choosing);
    if (tribeOn) {
      const r = rv.syncSats(satsOf(tribeOn.state), x => (x.tribe ? tribeFolk(x.tribe) : 0), {
        tiers: x => (x.tribe ? x.tribe.families.map(f => houseTier(f)) : [1]), farmers: x => (x.tribe ? x.tribe.families.filter(f => f.prof === 'farmer').length : 1), season: sim.season, camera });
      if (r.changed) { satBlocks = r.blocks; satSmoke = r.smoke; if (blocks) blocks.set([...homeBlocks, ...workBlocks, ...satBlocks]); }
    }
    // a wound (or its healing) is saved at once, so a reload can't undo it
    { const wk = (rv.treasury.wounded ? 1 : 0) + ':' + rv.headman.heirs; if (wk !== rvWoundKey) { if (rvWoundKey !== null) saveSim(); rvWoundKey = wk; } } if (follow && !choosing) { cam.cx = rv.man.x; cam.cy = rv.man.y; clamp(); } }
  markLay.mesh.visible = marksShown() && markLay.any;
  if (rv && folk.avoid) { const m = rv.man, ride = rv.treasury.horse; Object.assign(folk.avoid, { x: m.x, y: m.y, w: ride ? 12 : 9, d: ride ? 26 : 24 }); }
  folk.update(D(), t, dt, choosing ? 0 : ISO ? ISO_A * cam.scale : cam.scale);
  const [hw, hh] = halfSeen();
  ambient.update(t, dt, { cx: cam.cx, cy: cam.cy, hw, hh }, satSmoke.length ? [...ambientHouses, ...satSmoke] : ambientHouses, seasons.uniforms.uSnow.value, settings.flakes === false ? 0 : seasons.uniforms.uSnow.value);
  if (living) living.update(sim, { t, phase: choosing ? 0 : phasePeek ?? Math.min(1, acc / PERIOD), scale: cam.scale, homeFit: isoFit(), camera, region: inRegion() && !choosing,
    project: (x, y) => { const [a, b] = offScreen(x - snap.cx, y - snap.cy); return [VX + a, VY + b]; } });
  grade.render(scene, camera, ISO && settings.look !== false);
  requestAnimationFrame(frame);
}
frame();
