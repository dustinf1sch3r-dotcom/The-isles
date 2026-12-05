// A farm village's town as drawn on its world (generateWorld): the house slots ranked from the plaza, the roads
// bent round the first cottages, cottages nudged off the ways, each turned to face its way (iso) and its footpath
// from the door. Shared by the home village (main.js) and every satellite village (satview.js), so both are laid
// out by the one code. No DOM; runs under node.
import { HOUSE_SIZES } from './world.js';
import { FARM_CORE, plantedTiles } from './sim.js';
import { snapTurn, houseItems } from './blocks.js';
import { footprint, nearestOn, boxOf, offBox } from './tracks.js';

// A cottage's whole footprint on the ground: roof, the wall below its eave and its shadow, as a box turned
// with it. How far a point lies outside that box (0 inside).
export function offCottage(c, x, y, roofOnly = false) {
  const dx = x - c.x, dy = y - c.y;
  if (Math.abs(dx) > 30 || Math.abs(dy) > 30) return 30;
  const co = Math.cos(c.rot), si = Math.sin(c.rot), lx = co * dx + si * dy, ly = -si * dx + co * dy;
  const hx = c.w / 2 + (roofOnly ? 0 : 1.5), hy = c.h / 2 + (roofOnly ? 1 : 3);
  return Math.hypot(lx - Math.max(-hx, Math.min(hx, lx)), ly - Math.max(-hy, Math.min(hy, ly)));
}
// The way out of a cottage's box from a point, in world terms.
export function outOfCottage(c, x, y) {
  const dx = x - c.x, dy = y - c.y, co = Math.cos(c.rot), si = Math.sin(c.rot), lx = co * dx + si * dy, ly = -si * dx + co * dy;
  const hx = c.w / 2 + 1.5, hy = c.h / 2 + 3;
  let ox = lx - Math.max(-hx, Math.min(hx, lx)), oy = ly - Math.max(-hy, Math.min(hy, ly));
  if (Math.hypot(ox, oy) < 0.01) { if (hx - Math.abs(lx) < hy - Math.abs(ly)) { ox = Math.sign(lx) || 1; oy = 0; } else { oy = Math.sign(ly) || 1; ox = 0; } }
  const d = Math.hypot(ox, oy); ox /= d; oy /= d;
  return [co * ox - si * oy, si * ox + co * oy];
}
// a line every 2 px
export function resample(src, step = 2) {
  const pts = [[src[0][0], src[0][1]]];
  for (let i = 1; i < src.length; i++) {
    const [ax, ay] = src[i - 1], [bx, by] = src[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) pts.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  return pts;
}

// world: the village's world; iso: the iso view (cottages turned square); curSt(): its settlement now (tracks, foot)
export function makeTown(world, { iso: ISO = true, st: curSt }) {
  const houseRank = world.objects.filter(o => o.type === 'house').sort((a, b) => Math.hypot(a.x - world.village.x, a.y - world.village.y) - Math.hypot(b.x - world.village.x, b.y - world.village.y));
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
    const st = curSt(), b = fixRoads().bent;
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
  function coreShown(st, n, few = false) {
    const T = world.TILE, taken = plantedTiles(st);
    for (const w of [...(st.works || []), ...(st.buildings || [])]) for (const j of footprint(world, w)) taken.add(j);
    const lines = (st.tracks || []).map(t => ({ L: [t], w: t.w }));
    const { blocked } = fixRoads();
    // as many slots as the first village has, a road-blocked slot giving way to the next one out
    // a visited village shows only as many of the old core's slots as it has houses (a young daughter is small)
    let take = few ? Math.min(FARM_CORE, Math.max(2, st.houses || 0)) : FARM_CORE;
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
  return { houseRank, bendRoads, roadsOver, fixRoads, asCottage, spotOf, coreSpot, homeSpot, houseFace, footpaths, coreShown };
}

// The homes standing for a tribe's families (revamp): list is the village's house blocks, nearest the plaza first;
// each family with a house of its own lives in one, drawn at its house's tier (blocks.js houseItems), a house going
// up as a frame raised by the seasons it has had; homes beyond the families are taken out (Dustin 2026-12-04).
// Changes list in place; true when homes were taken out.
export function familyHomes(list, fams, tierOf) {
  let i = 0;
  for (let k = 0; k < list.length && i < fams.length; k++) {
    const it = list[k]; if (it.shape || !it.kind || !it.kind.L) continue;
    const f = fams[i++], kind = houseItems(tierOf(f), 0, 0)[0].kind;
    if (f.build) { const nk = houseItems(f.build.tier, 0, 0)[0].kind;
      list[k] = { shape: 'frame', x: it.x, y: it.y, rot: it.rot, L: nk.L, D: nk.D, H: nk.wall, rise: nk.rise, roof: nk.thatch ? 'thatch' : 'tile', wall: '#c2ad84',
        progress: Math.min(0.97, (f.build.done + 0.5) / f.build.of), kind: { L: nk.L, D: nk.D } }; }
    else list[k] = { ...it, kind };
  }
  let seen = 0;
  const gone = new Set(list.filter(it => !it.shape && it.kind && it.kind.L && ++seen > fams.length));
  for (let k = list.length - 1; k >= 0; k--) if (gone.has(list[k])) list.splice(k, 1);
  return gone.size > 0;
}
