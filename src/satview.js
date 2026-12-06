// Satellite villages drawn in place in the home region (?revamp=1), by the home village's own code: each satellite's
// land is cut from the region's tiles round its spot (revamp.js satLand) and laid out by generateWorld as the home
// village is (plaza, roads, house slots), a look sim (sim.js newSim) holds its fields, the town (town.js) bends the
// roads, nudges and turns the cottages and wears their footpaths, and the ground, fields, trees, houses (blocks.js
// at each family's tier, town.js familyHomes) and walking folk (folk.js) are drawn by the same art and helpers as
// home's, in a group set at the satellite's place. Only the village's own ground is shown: a round of CROP tiles,
// its edge feathered into the region's ground. Nothing here is saved; it is all made again from the satellite.
import { generateWorld, HOUSE_SIZES } from './world.js';
import { newSim } from './sim.js';
import { drawGround, drawFields, toTexture, THATCHED, RES } from './art.js';
import { makeTown, familyHomes } from './town.js';
import { cottageKind, snapTurn } from './blocks.js';
import { makeFolk } from './folk.js';
import { houseTier, tribeFolk } from './revamp/families.js';
import { roadLook } from './revamp/roads.js';

const CROP = 19, FEATHER = 4;   // tiles from the village's heart shown, the last FEATHER fading out
const BANDS = [0.12, 0.2, 0.38, 0.19, 0.11];   // a satellite's folk by age band, for the folk drawn

// ctx: { THREE, scene, wy, rv (makeRevamp), material(tex, kind), addTrees(list, parent), folkOpts, seed }
export function makeSatViews(ctx) {
  const { THREE, wy, rv } = ctx;
  const views = new Map();   // sat id -> view

  function cropped(src, cx, cy, half) {   // the round of the village from a whole-map canvas, its edge feathered
    const S = Math.round(2 * half * RES), c = document.createElement('canvas'); c.width = c.height = S; c.w = c.h = 2 * half;
    const g = c.getContext('2d');
    g.drawImage(src, Math.round((cx - half) * RES), Math.round((cy - half) * RES), S, S, 0, 0, S, S);
    g.globalCompositeOperation = 'destination-in';
    const grad = g.createRadialGradient(S / 2, S / 2, S / 2 * (1 - FEATHER / CROP), S / 2, S / 2, S / 2);
    grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, S, S);
    src.width = src.height = 0;   // let the whole-map canvas go
    return c;
  }
  function plane(view, canvas, order, kind) {
    const half = canvas.w / 2, m = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 2 * half), ctx.material(toTexture(canvas), kind));
    m.position.set(view.cx, wy(view.cy), 0); m.renderOrder = order; m.frustumCulled = false; view.group.add(m); return m;
  }
  const drop = (view, m) => { if (!m) return; view.group.remove(m); m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); };

  function makeView(s) {
    let trackLine = null;
    const land = rv.satLand(s.u, s.v), world = generateWorld(ctx.seed * 7919 + s.id * 104729 + s.u * 31 + s.v, land);
    if (rv.matchGround) rv.matchGround(world, land.origin.u, land.origin.v);   // the region's own sward and noise here: no seam
    // no main roads at a new village (Dustin 2026-12-05): only a dirt track out toward home, as far as the village's round
    {
      const [ox0, oy0] = rv.dataOf(land.origin.u, land.origin.v), cx = world.village.x, cy = world.village.y;
      const toHome = Math.atan2(48 * 16 - oy0 - cy, 48 * 16 - ox0 - cx), off = r => Math.abs(((r.ang - toHome + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
      const mains = world.roads.filter(r => r.kind === 'road' && r.ang != null), keep = mains.reduce((b, r) => (!b || off(r) < off(b) ? r : b), null);
      world.roads = world.roads.filter(r => r.kind !== 'road');
      const far = p => Math.hypot(p[0] - cx, p[1] - cy);
      if (keep) trackLine = keep.pts.filter(p => far(p) <= CROP * 16).sort((a, b) => far(a) - far(b));
      // the road home (revamp/roads.js) runs on from the track's end; it is laid under the round's fading edge too
      if (trackLine) world.roads.push({ kind: 'path', home: true, w: 4, pts: trackLine });
      if (trackLine) rv.satRoad(s, trackLine.filter(p => far(p) >= (CROP - FEATHER - 1) * 16).map(([x, y]) => [x + ox0, y + oy0]));
    }
    const sim = newSim(ctx.seed + s.id, world, 'farm', { revamp: true });
    const st = sim.settlements[0];
    const allPlots = st.plots.slice();
    const town = makeTown(world, { iso: true, st: () => st });
    const [ox, oy] = rv.dataOf(land.origin.u, land.origin.v);
    const group = new THREE.Group(); group.position.set(ox, -oy, 0); ctx.scene.add(group);
    const view = { s, world, sim, st, town, group, ox, oy, allPlots, cx: world.village.x, cy: world.village.y, key: '', fieldKey: '', trackLine, homes: [], blocks: [], smoke: [] };
    // trees: those in the village's round, off the first house slots and the fields
    const R = (CROP - 1) * world.TILE, slots = town.houseRank.slice(0, 40), T = world.TILE, N = world.N;
    const planted = new Set(allPlots.flatMap(p => p.tiles));
    const trees = world.objects.filter(o => o.type === 'tree' && Math.hypot(o.x - view.cx, o.y - view.cy) < R
      && !planted.has(Math.floor(o.y / T) * N + Math.floor(o.x / T)) && !slots.some(h => Math.abs(h.x - o.x) < 14 && Math.abs(h.y - o.y) < 14));
    ctx.addTrees(trees, group);
    view.folk = makeFolk(THREE, group, world, { ...ctx.folkOpts, homes: () => view.homes });
    view.label = labelCard(s.name); group.add(view.label);
    return view;
  }

  function labelCard(text) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 48;
    const x2 = c.getContext('2d'); x2.font = 'bold 24px Georgia'; x2.textAlign = 'center'; x2.textBaseline = 'middle';
    x2.lineWidth = 6; x2.strokeStyle = 'rgba(30,20,10,0.9)'; x2.strokeText(text, 128, 24); x2.fillStyle = '#f0e2c0'; x2.fillText(text, 128, 24);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false }));
    sp.center.set(0.5, 1); sp.renderOrder = 32; return sp;   // above the fog plane (20) and the blocks (30), as the living map's labels
  }

  // the village as its families stand now: fields for its farmers, a house a family at its tier, footpaths, folk
  function refresh(view, season, year) {
    const { s, st, world, town } = view, tribe = s.tribe;
    const fams = tribe ? tribe.families.filter(f => f.house === 'own').sort((a, b) => a.id - b.id) : [];
    const farmers = tribe ? tribe.families.filter(f => f.prof === 'farmer').length : 0;
    const folkN = tribe ? tribeFolk(tribe) : 10;
    // the look sim: the season, its folk by band, the houses and as many fields as it has farming families
    view.sim.year = year; view.sim.season = season;
    st.bands = BANDS.map(b => Math.max(1, Math.round(b * folkN)));
    st.houses = Math.max(2, fams.length);
    st.herd = tribe ? tribe.families.filter(f => f.prof === 'herder').length * 12 : 0;   // a flock only with herders
    st.plots = view.allPlots.slice(0, Math.max(1, Math.min(view.allPlots.length, farmers)));
    st.fields = st.plots.flatMap(p => p.tiles); st.sown = st.fields.length;
    // the track out to the road home, as worn as the road (a faint trodden way, a path, as wide as a road)
    const look = roadLook(s.trod);
    const key = fams.map(f => houseTier(f) + (f.build ? 'b' + f.build.done : '')).join('') + '|' + st.plots.length + '|' + (s.broke ? 'b' : '') + s.name + '|' + look.level;
    const fk = season + ':' + st.plots.length;
    let changed = false;
    if (key !== view.key) {
      view.key = key; changed = true;
      // the cottages: the slots nearest the plaza, one a family, each nudged off the ways (town.js, as home's cottagesOf)
      const shown = town.coreShown(st, fams.length);
      const cottages = shown.map(o => { const w = (HOUSE_SIZES[o.variant] || [o.size])[0], h = (HOUSE_SIZES[o.variant] || [0, o.size * 0.75])[1], k = 'c' + town.houseRank.indexOf(o), [x, y] = town.spotOf(k, o.x, o.y, w, h, o.rot);
        return { key: k, o, x, y, w, h, rot: snapTurn(o.rot || 0) }; });
      const bent = town.fixRoads().bent, foot = town.footpaths(st, cottages, bent);
      drop(view, view.ground);
      const homeWay = world.roads.find(r => r.home); if (homeWay) homeWay.w = look.w;
      const allRoads = world.roads; if (homeWay && look.kind === 'track') world.roads = allRoads.filter(r => r !== homeWay);   // drawn as a trodden track instead
      const tracks = (st.tracks || []).concat(view.trackLine && look.kind === 'track' ? [{ pts: view.trackLine, w: look.w }] : []);
      view.ground = plane(view, cropped(drawGround(world, { iso: true, town: true, paths: [], tracks, foot: foot.map(f => ({ ...f, w: 5.5 })), bent }), view.cx, view.cy, CROP * world.TILE), 0, 'ground');
      world.roads = allRoads;
      world._terrain = null; world._groundBase = null;   // whole-map canvases: not kept
      const doorOf = k => { const f = foot.find(p => p.k === k); return f && f.pts.length > 1 ? f.pts[1] : null; };
      const list = cottages.map(c => ({ x: c.x, y: c.y, rot: town.houseFace.get(c.key) ?? c.rot, door: doorOf(c.key), kind: cottageKind(c.w, c.h, c.o.tint, THATCHED(c.o.variant)) }));
      familyHomes(list, fams, houseTier);
      view.homes = list.filter(it => it.kind && it.kind.L).map(it => ({ x: it.x, y: it.y, w: it.kind.L, h: it.kind.D, rot: it.rot }));
      view.blocks = list.map(it => ({ ...it, x: it.x + view.ox, y: it.y + view.oy, door: it.door ? [it.door[0] + view.ox, it.door[1] + view.oy] : it.door }));
      view.smoke = list.filter(it => !it.shape).map(it => ({ x: it.x + view.ox, y: it.y + view.oy, rot: it.rot, variant: 2 }));
      view.label.material.map.dispose(); view.group.remove(view.label);
      view.label = labelCard(s.name + (s.broke ? ' (free)' : '')); view.label.position.set(view.cx, wy(view.cy + view.world.plaza.r + 6), 6); view.group.add(view.label);
    }
    if (fk !== view.fieldKey) {
      view.fieldKey = fk;
      drop(view, view.fields);
      view.fields = plane(view, cropped(drawFields(world, st.plots, season, null, null, [], [], { iso: true }), view.cx, view.cy, CROP * world.TILE), 0.5, 'ground');
    }
    return changed;
  }

  // each frame: sats (satellites.js), the home sim; returns { changed, blocks, smoke } (offset into home's data px)
  function sync(sats, home, o = {}) {
    let changed = false;
    const live = new Set();
    for (const s of sats) {
      if (s.u == null || s.gone) continue;
      live.add(s.id);
      let v = views.get(s.id);
      if (!v) { v = makeView(s); views.set(s.id, v); changed = true; }
      v.s = s;
      if (refresh(v, home.season, home.year)) changed = true;
      const shown = !!rv.explored[s.v * 384 + s.u];
      if (v.group.visible !== shown) { v.group.visible = shown; changed = true; }
      if (shown && o.folk) v.folk.update(v.sim, o.t, o.dt, o.scale);
      if (o.camera) { const c = o.camera, px = (c.top - c.bottom) / c.zoom / Math.max(1, o.viewH || innerHeight); v.label.scale.set(240 * px, 45 * px, 1); }
    }
    rv.setOutposts(sats.filter(s => s.u != null && !s.gone).map(s => [s.u, s.v]));
    for (const [id, v] of views) if (!live.has(id)) { ctx.scene.remove(v.group); views.delete(id); changed = true; }
    const vs = [...views.values()].filter(v => v.group.visible);
    return { changed, blocks: vs.flatMap(v => v.blocks), smoke: vs.flatMap(v => v.smoke) };
  }
  return { sync, views };
}
