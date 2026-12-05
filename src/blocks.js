// Buildings as small solid blocks for the isometric view: walls and pitched roofs as real faces, painted with
// pixel art drawn in code (the same palettes as art.js), lit by a fixed light from the left, with a shadow cast
// on the ground down and to the right. Positions are in data coords (x east, y south, in art px); heights in art px.
// Every building goes into one merged mesh over one texture atlas, rebuilt when the buildings shown change.
import { RES } from './art.js';
import { ART_AS } from './world.js';
import { pivotOf } from './tracks.js';

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;
const sh = (col, d) => col.map(v => Math.max(0, Math.min(255, Math.round(v + d))));
const mix = (a, b, t) => a.map((v, i) => Math.round(v * (1 - t) + b[i] * t));
function hash(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// palettes from art.js: [base, light, dark, line]
export const ROOF_TILE = [['#b5502e', '#cf7048', '#8e3c22', '#5e2a18'], ['#a8492c', '#c4673f', '#833720', '#56261a'], ['#bd5a34', '#d77d52', '#97432a', '#62301c']];
export const ROOF_THATCH = [['#b49a5c', '#cdb677', '#8c7443', '#5c4a2a'], ['#a48e5a', '#bca772', '#7f6c44', '#54462c'], ['#9e8a5e', '#b5a073', '#786847', '#4f4430']];
export const ROOF_TURF = ['#7d6f45', '#8f8152', '#5f5434', '#4a4128'];
const WALL = hex('#ddcba1'), WALL_L = hex('#e6d6ae'), WALL_D = hex('#b49f74'), POST = hex('#6e5a3e'), POST_D = hex('#4e3e2a');
const DOOR = hex('#5a3f26'), DOOR_D = hex('#3a2716'), GLASS = hex('#3a3026'), SILL = hex('#8a765a');
const STONE = ['#6c6a62', '#7c7a71', '#8a877c', '#96928a'].map(hex), MORTAR = hex('#5a574f');
const MOSS = hex('#6a6a3e');
// limewash and daub tints for the panels between the timbers: [panel, lit row, shaded row]
const WASHES = [['#ddcba1', '#e6d6ae', '#b49f74'], ['#d9b97e', '#e4c890', '#b0915a'], ['#e4d6c0', '#efe4d0', '#bba98c'], ['#cfc8b2', '#ddd7c3', '#a9a28c']].map(w => w.map(hex));
// unwashed daub (a poor cottage) and bare mud (a hut): the walls of house tiers 2 and 1
const DAUB = ['#b8a07c', '#c4ad89', '#937c5c'].map(hex), MUD = ['#8f7253', '#9d8061', '#6d5640'].map(hex);
export const ROOF_SLATE = ['#666a70', '#80858b', '#4c5056', '#34373b'];

// The light: from the west, a little from the south, high. In three.js coords (x east, y north, z up).
const LIGHT = (() => { const v = [-0.75, -0.3, 1], l = Math.hypot(...v); return v.map(a => a / l); })();
const norm3 = v => { const l = Math.hypot(...v) || 1; return v.map(a => a / l); };
const shadeOf = n => 0.66 + 0.4 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);

// ---- The atlas: each kind of building paints its faces into one big canvas, packed in shelves ----
const ATLAS_W = 512;   // world px (x RES canvas px)
function makeAtlas(THREE, h = 2048) {
  const c = document.createElement('canvas');
  c.width = ATLAS_W * RES; c.height = h;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  let sx = 0, sy = 0, rowH = 0;
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapNearestFilter; tex.generateMipmaps = true;   // far out, a box-filtered level: no sparkle
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
  // a rect w x h world px; paint(f, W, H, R) fills it a pixel at a time with f(fx, fy, col), R pixels a world px.
  // A painter marked .hi paints at the full RES (64 px a tile); the rest paint at 2 a world px (as drawn for
  // 32 px a tile), each of their pixels laid as a RES/2 square, so they keep their look and size.
  function rect(w, h, paint) {
    const W = Math.ceil(w * RES), H = Math.ceil(h * RES);
    if (sx + W + 2 > c.width) { sx = 0; sy += rowH + 2; rowH = 0; }
    if (sy + H + 2 > c.height) { // grow the canvas, keeping what is painted
      const keep = g.getImageData(0, 0, c.width, c.height); c.height *= 2; g.putImageData(keep, 0, 0); g.imageSmoothingEnabled = false;
    }
    const x0 = sx, y0 = sy;
    sx += W + 2; rowH = Math.max(rowH, H);
    const S = paint.hi || RES <= 2 ? 1 : RES / 2;
    if (S === 1) paint((fx, fy, col) => { g.fillStyle = Array.isArray(col) ? css(col) : col; g.fillRect(x0 + fx, y0 + fy, 1, 1); }, W, H, RES);
    else paint((fx, fy, col) => { g.fillStyle = Array.isArray(col) ? css(col) : col; g.fillRect(x0 + fx * S, y0 + fy * S, S, S); }, Math.ceil(W / S), Math.ceil(H / S), 2);
    tex.needsUpdate = true;
    // uv corners (u0, v0) top-left, (u1, v1) bottom-right, read once the atlas size is final
    return { x0, y0, W, H, uv: () => [x0 / c.width, y0 / c.height, (x0 + W) / c.width, (y0 + H) / c.height] };
  }
  return { rect, tex, canvas: c };
}

// ---- Painting the faces of a timber-framed cottage ----
// a long wall: daub between posts, a sill beam, a door (front only) and small windows
// style: '' the half-timbered cottage; 'plain' unwashed daub, corner posts only; 'mud' bare mud, no timber at all
function paintLongWall(L, hW, front, salt, paintDoor = false, wash = 0, style = '') {
  const [WALL, WALL_L, WALL_D] = style === 'mud' ? MUD : style === 'plain' ? DAUB : WASHES[wash % WASHES.length];
  const out = (f, W, H, R = RES) => {
    const k = R / 2;                                   // sizes below are as drawn at 2 a world px, times k
    const rail = Math.round(H * 0.5), plinth = H >= 10 * k && !style ? Math.round(3 * k) : 0, pw = Math.round(2 * k), bayW = Math.round(12 * k);
    // a door on both long walls (the cross passage), so whichever side faces the way has one
    const dw = Math.round(5 * k), dh = Math.min(H - pw, Math.round(10 * k)), door = front ? Math.floor(W * 0.38) : Math.floor(W * 0.62) - dw;
    const ww = Math.round(4 * k), wh = Math.round(3 * k), wy0 = Math.round(4 * k);
    // a tall house's windows sit in the middle of its bays, clear of the posts (and it has no braces to cross)
    const bays = []; for (let bx0 = 0; bx0 + bayW <= W; bx0 += bayW) bays.push(bx0 + Math.round((bayW - Math.round(4 * k)) / 2) + 1);
    const wins = style === 'mud' ? [] : H >= 24 * k && !style ? bays : front ? [Math.floor(W * 0.16), Math.floor(W * 0.68)] : [Math.floor(W * 0.16), Math.floor(W * 0.74)];
    const tall = H >= 24 * k && !style, wy1 = Math.round(H * 0.5) + Math.round(3 * k), wyU = Math.round(H * 0.25 - 1.5 * k) + k;   // upper windows mid-storey, clear of the eaves   // only tier 4 (wall 12+); today's cottages are untouched   // a tall house: a second row of windows below the rail
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let col = y < pw ? WALL_D : y < pw + Math.max(1, k >> 1) ? WALL_L : WALL;
      // daub: a soft mottle, a few cracks and stains
      if (hash(x, y, salt) < 0.1) col = sh(col, -7);
      if (hash(Math.floor(x / (2 * k)), Math.floor(y / (2 * k)), salt + 1) < 0.1) col = sh(col, -6);
      // posts at the corners and every bay, a sill beam along the foot; each timber lit on its left edge
      const bx = x % bayW, corner = x < pw || x >= W - pw;
      const post = style === 'mud' ? false : style ? corner : corner || (bx < pw && x > 2 * pw && x < W - 2 * pw);
      if (style === 'mud') {   // streaks run down from the eaves, and the foot is darker where the rain splashes
        if (hash(x, 0, salt + 4) < 0.18 && hash(x, Math.floor(y / (3 * k)), salt + 5) < 0.7) col = sh(col, -9);
        if (y > H - 3 * k) col = sh(col, -14);
      }
      if (post) col = (corner ? x : bx) === 0 ? POST : POST_D;
      if (H >= 8 * k && !post && !style) {
        // half-timbering: a rail across the middle, a brace in every other bay
        if (y >= rail && y < rail + pw) col = y === rail ? POST : POST_D;
        const bay = Math.floor(x / bayW), t = (bx - pw) / (bayW - pw);
        if (!tall && ((bay + salt) & 1) === 0 && y < rail && y >= pw && Math.abs(t * (rail - pw) - (rail - 1 - y)) < pw * 0.6) col = Math.abs(t * (rail - pw) - (rail - 1 - y)) < pw * 0.2 ? POST : POST_D;
      }
      if (plinth && y >= H - plinth - pw && y < H - pw) {
        const c2 = Math.floor((y - (H - plinth - pw)) / Math.max(1, Math.round(1.5 * k))), off = c2 & 1 ? 2 * k : 0;
        col = STONE[(hash(Math.floor((x + off) / (2 * k)), c2, salt + 9) * 4) | 0];
        if ((x + off) % (2 * k) === 0) col = MORTAR;
      }
      if (y >= H - pw && style !== 'mud') col = y === H - 1 ? POST_D : POST;
      if (y < Math.max(1, k >> 1)) col = sh(WALL_D, -30);                // the eave's shadow
      if (paintDoor && x >= door && x < door + dw && y >= H - dh && y < H - 1) {
        const dx = x - door, dy = y - (H - dh);
        col = (dx === 0 || dx === dw - 1 || dy === 0) ? DOOR_D : (dx % k === 0 ? sh(DOOR, -10) : dx % 2 ? DOOR : sh(DOOR, 8));
        if (k > 1 && (dy === Math.round(dh * 0.25) || dy === Math.round(dh * 0.75)) && dx > 0 && dx < dw - 2) col = hex('#2a2018');   // strap hinges
      }
      for (const wx of wins) for (const w0 of tall ? (wx + ww > door - 2 && wx < door + dw + 2 ? [wyU] : [wyU, wy1]) : [wy0]) if (x >= wx - 1 && x < wx + ww + 1 && y >= w0 - 1 && y < w0 + wh + 1) {
        const ix = x - wx, iy = y - w0;
        if (ix < 0 || ix >= ww || iy < 0) col = POST_D;                       // the frame
        else if (iy >= wh) col = SILL;
        else col = (ix === Math.floor(ww / 2) && k > 1) ? POST_D : (ix === 0 && iy === 0 ? hex('#6e6252') : GLASS);
      }
      f(x, y, col);
    }
  };
  out.hi = true;
  return out;
}
// a gable end: the wall, then the daubed triangle up to the ridge (timber edges along the rake)
function paintGable(D, hW, rise, salt, thatch, wash = 0, style = '') {
  const [WALL, , WALL_D] = style === 'mud' ? MUD : style === 'plain' ? DAUB : WASHES[wash % WASHES.length];
  const out = (f, W, H, R = RES) => {
    const k = R / 2, pw = Math.round(2 * k);
    const wallTop = Math.round(rise * R);              // rows above this belong to the triangle
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const half = W / 2, up = wallTop - y;          // up > 0: in the triangle
      if (up > 0 && Math.abs(x + 0.5 - half) > half * (1 - up / wallTop)) { f(x, y, 'rgba(0,0,0,0)'); continue; }
      let col = WALL;
      if (hash(x, y, salt + 7) < 0.1) col = sh(col, -7);
      if (hash(Math.floor(x / (2 * k)), Math.floor(y / (2 * k)), salt + 8) < 0.1) col = sh(col, -6);
      if (style === 'mud') { if (hash(x, 0, salt + 4) < 0.18 && hash(x, Math.floor(y / (3 * k)), salt + 5) < 0.7) col = sh(col, -9); if (y > H - 3 * k) col = sh(col, -14); }
      else {
        if (x < pw || x >= W - pw) col = (x === 0 || x === W - pw) ? POST : POST_D;
        if (y >= H - pw) col = y === H - 1 ? POST_D : POST;
      }
      if (up > 0 && Math.abs(x + 0.5 - half) > half * (1 - up / wallTop) - 1.5 * k) col = thatch ? sh(WALL_D, -10) : POST;   // the rake
      if (y >= wallTop && y < wallTop + pw) col = thatch ? sh(WALL_D, -20) : (y === wallTop ? POST : POST_D);   // the tie beam
      if (!thatch && up > 0 && up < wallTop * 0.7 && Math.abs(x + 0.5 - half) < k * 0.6) col = POST_D;         // a king post
      const gp = !style && H - wallTop >= 24 * k ? Math.round(3 * k) : 0;   // a tall house: its plinth and a window round the gable too
      if (gp && y >= H - gp - pw && y < H - pw) { const c2 = Math.floor((y - (H - gp - pw)) / Math.max(1, Math.round(1.5 * k))), off = c2 & 1 ? 2 * k : 0; col = STONE[(hash(Math.floor((x + off) / (2 * k)), c2, salt + 9) * 4) | 0]; if ((x + off) % (2 * k) === 0) col = MORTAR; }
      if (gp) {   // a centre post up the end wall and a window either side of it, on both floors
        const gw = Math.round(4 * k), gh = Math.round(3 * k), mid = Math.floor(half);
        if (y >= wallTop && y < H - gp - pw && x >= mid - (pw >> 1) && x < mid + pw - (pw >> 1)) col = x === mid - (pw >> 1) ? POST : POST_D;
        for (const gx of [mid - pw - 2 * k - gw, mid + pw + 2 * k]) for (const gy of [wallTop + Math.round((H - wallTop) * 0.25 - 1.5 * k) + k, wallTop + Math.round((H - wallTop) * 0.5) + Math.round(3 * k)])
          if (x >= gx - 1 && x < gx + gw + 1 && y >= gy - 1 && y < gy + gh + 1) col = x < gx || x >= gx + gw || y < gy ? POST_D : y >= gy + gh ? SILL : GLASS;
      }
      if (style !== 'mud' && up > 3 * k && up < 6 * k && Math.abs(x + 0.5 - half) < 1.5 * k && Math.abs(x + 0.5 - half) > k * 0.6) col = GLASS;   // a vent under the ridge
      f(x, y, col);
    }
  };
  out.hi = true;
  return out;
}
// a roof slope, ridge at the top row, eave at the bottom: tiles in courses or combed thatch
function paintRoof(pal, thatch, salt, lit) {
  const [base, light, dark, line] = pal.map(hex);
  const out = (f, W, H, R = RES) => {
    const k = R / 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let col;
      if (thatch) {
        // straw combed down the slope in streaks a pixel wide, courses lapping every few pixels, moss in patches
        col = mix(base, light, 0.3);
        col = sh(col, Math.round((hash(x, Math.floor(y / (3 * k)), salt) - 0.5) * 22 + (hash(x, y, salt + 1) - 0.5) * 8));
        const course = Math.floor(y / k) % 5; if (course === 4) col = sh(col, -9); else if (course === 0) col = sh(col, 4);
        if (hash(Math.floor(x / (2 * k)), Math.floor(y / (2 * k)) + 30, salt) < 0.1 && hash(x, y + 60, salt) < 0.6) col = mix(col, MOSS, 0.5);
        if (y < 3 * k) col = y < k ? sh(line, 6) : mix(light, base, 0.3);              // the bound ridge
        if (y < 3 * k && y >= k && (Math.floor(x / k) + Math.floor(y / k)) % 5 === 0) col = sh(line, 18);
        if (y >= H - 2 * k) col = y >= H - k ? mix(dark, line, 0.6) : sh(dark, -4);     // the soft eave
        if (x < k || x >= W - k) col = sh(col, -16);
      } else {
        // tiles in courses, staggered, each lit along its top edge and on its left, a dark gap under it
        const th = Math.round(2 * k), tw = Math.round(4 * k), row = Math.floor(y / th), sub = y - row * th;
        const tx = (x + (row % 2) * (tw >> 1)) % tw;
        col = mix(base, light, 0.35);
        const tone = (hash(Math.floor((x + (row % 2) * (tw >> 1)) / tw), row, salt + 3) - 0.5) * 14;
        col = sh(col, tone + (sub === 0 ? 12 : sub === th - 1 ? -24 : sub === th - 2 && k > 1 ? -10 : 0));
        if (tx === tw - 1) col = sh(col, -18); else if (tx === 0 && sub < th - 1) col = sh(col, 6);
        if (hash(Math.floor(x / (2 * k)), Math.floor(y / (2 * k)), salt) < 0.07 && hash(x, y + 50, salt) < 0.7) col = mix(col, MOSS, 0.7);
        if (y < k) col = sh(line, -6); else if (y < 2 * k) col = sh(light, 14);         // the ridge tile
        if (y >= H - Math.max(1, k >> 1)) col = line;
        if (x < Math.max(1, k >> 1) || x >= W - Math.max(1, k >> 1)) col = sh(col, -22);
      }
      if (!lit) col = sh(col, -6);
      f(x, y, col);
    }
  };
  out.hi = true;
  return out;
}
// Wall and stuff painters, at the full 64 px a tile (R art px a world px): structure from shapes and edges, each
// stone, board or plank lit on its top and left and shaded on its lower right, no busy speckle (Dustin 2026-12-02).
const hiP = fn => { fn.hi = true; return fn; };
// dressed stone in courses of uneven height, stones of uneven length, each with its own tone and edges
function paintStone(salt, pal = STONE, mortar = MORTAR) {
  return hiP((f, W, H, R = RES) => {
    const k = R / 2, courses = [];
    for (let y = 0, i = 0; y < H; i++) { const h = Math.round((hash(i, 3, salt) < 0.5 ? 2.5 : 3.5) * k); courses.push([y, h, i]); y += h; }
    for (const [cy, ch, ci] of courses) {
      // the stones of this course: lengths 3-6 world px, each course starting at its own offset
      const cuts = []; for (let x = -Math.round(hash(ci, 5, salt) * 4 * k), j = 0; x < W; j++) { const w = Math.round((3 + hash(ci, j, salt + 2) * 3) * k); cuts.push([x, w, j]); x += w; }
      for (const [sx, sw, sj] of cuts) {
        const tone = pal[Math.floor(hash(sj, ci, salt + 4) * pal.length)], bump = (hash(sj, ci, salt + 6) - 0.5) * 10;
        for (let y = cy; y < Math.min(H, cy + ch); y++) for (let x = Math.max(0, sx); x < Math.min(W, sx + sw); x++) {
          const u = x - sx, v = y - cy;
          let col;
          if (v === ch - 1 || u === sw - 1) col = mortar;                                    // the mortar joints
          else if (v === 0 || u === 0) col = sh(tone, 14 + bump);                            // lit edge
          else if (v === ch - 2 || u === sw - 2) col = sh(tone, -14 + bump);                 // shaded edge
          else col = sh(tone, bump + ((u + v * 2) % 7 === 0 && hash(x, y, salt) < 0.5 ? -6 : 0));
          f(x, y, col);
        }
      }
    }
  });
}

// horizontal boards (sheds, the post mill): 1.5 world px deep, lit along the top, a dark lap under each,
// butt joints staggered, a nail head at each
function paintBoards(salt, pal = ['#a68c68', '#9a8060', '#b09670', '#a08664']) {
  const BD = pal.map(hex), GAP = hex('#5e4a34');
  return hiP((f, W, H, R = RES) => {
    const bh = Math.round(1.5 * R), seg = 16 * R;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const row = Math.floor(y / bh), v = y % bh, xs = x + (row % 3) * Math.round(seg / 3), j = Math.floor(xs / seg), u = xs % seg;
      let col = BD[Math.floor(hash(row, j, salt) * BD.length)];
      col = sh(col, (hash(row * 7 + (u >> 4), v, salt + 1) - 0.5) * 6);                 // long grain
      if (v === 0) col = sh(col, 12); else if (v === bh - 1) col = GAP; else if (v === bh - 2) col = sh(col, -10);
      if (u === 0 && v < bh - 1) col = sh(GAP, 8);
      if ((u === 2 || u === seg - 3) && v === 2) col = hex('#3a3026');                   // nails
      f(x, y, col);
    }
  });
}
// upright planks with dark joints (sheds): 2.5 world px wide, grain up the plank, a knot here and there, the foot weathered
function paintPlanks(salt) {
  const PL = ['#8a6a46', '#7d5f3e', '#94744e'].map(hex), JOINT = hex('#45321e');
  return hiP((f, W, H, R = RES) => {
    const pw = Math.round(2.5 * R);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = Math.floor(x / pw), u = x % pw;
      let col = PL[Math.floor(hash(p, 1, salt) * 3)];
      col = sh(col, (hash(p * 13 + u, y >> 3, salt + 1) - 0.5) * 7);
      const kx = Math.round(pw * (0.3 + hash(p, 2, salt) * 0.4)), ky = Math.round(H * hash(p, 3, salt));
      if (Math.hypot(u - kx, (y - ky) * 0.7) < R * 0.45) col = sh(col, -26);              // a knot
      if (u === 0) col = sh(col, 12); else if (u === pw - 1) col = JOINT; else if (u === pw - 2) col = sh(col, -12);
      if (y >= H - R) col = mix(col, JOINT, 0.35 + 0.3 * (y - (H - R)) / R);             // damp at the foot
      f(x, y, col);
    }
  });
}
// daubed clay (ovens, furnaces): warm and smooth, smoothed by hand in broad patches, a crack or two, soot at the top
function paintClay(salt, pal = ['#c98f52', '#b97d45', '#a66a38', '#8a5530']) {
  const CL = pal.map(hex), SOOT = hex('#4a3a2e');
  return hiP((f, W, H, R = RES) => {
    const P = 3 * R;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = Math.floor((x + (Math.floor(y / P) % 2) * (P >> 1)) / P), py = Math.floor(y / P);
      let col = CL[Math.floor(hash(px, py, salt) * 2 + (y > H * 0.6 ? 1 : 0))];
      const u = (x + (Math.floor(y / P) % 2) * (P >> 1)) % P, v = y % P;
      if (v === 0 && u < P - 2) col = sh(col, 8); else if (u === P - 1 && hash(px, py, salt + 2) < 0.5) col = sh(col, -10);
      if (hash(px, py, salt + 4) < 0.15 && Math.abs((u - v * 0.6) - P * 0.3) < 0.6) col = sh(col, -28);   // a crack
      if (y < H * 0.22) col = mix(col, SOOT, 0.55 * (1 - y / (H * 0.22)) + (hash(x >> 1, y >> 1, salt + 5) - 0.5) * 0.2);
      f(x, y, col);
    }
  });
}
// a plain stuff, gently mottled in soft patches
function paintFlat(c) {
  const col = hex(c);
  return hiP((f, W, H, R = RES) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f(x, y, sh(col, (hash(Math.floor(x / R), Math.floor(y / R), 9) - 0.5) * 8)); });
}
// timber for frames and beams: grain along it, an edge lit and an edge shaded every beam's width
const paintTimber = hiP((f, W, H, R = RES) => {
  const T = hex('#7a5a36');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y % (2 * R);
    let col = sh(T, (hash(y, x >> 4, 21) - 0.5) * 12);
    if (v === 0) col = sh(T, 14); else if (v === 2 * R - 1) col = sh(T, -22);
    f(x, y, col);
  }
});

// any wall paint, cut to a gable: clear above the rake
function gabled(paint, rise) {
  const out = (f, W, H, R = RES) => paint((x, y, col) => {
    const top = Math.round(rise * R), up = top - y, half = W / 2;
    f(x, y, up > 0 && Math.abs(x + 0.5 - half) > half * (1 - up / top) ? 'rgba(0,0,0,0)' : col);
  }, W, H, R);
  out.hi = paint.hi;
  return out;
}

// ---- Geometry: faces pushed as quads/triangles with uvs into an atlas rect and a shade from their normal ----
function builder() {
  const pos = [], uv = [], col = [], up = [];
  // pts: [x, y, z] in three coords; tuv: matching [u, v] in 0..1 of the rect
  function face(pts, tuv, r, normal, tint = 1, upOf = null) {
    const [u0, v0, u1, v1] = r.uv(), s = shadeOf(normal) * tint;
    const tri = pts.length === 3 ? [[0, 1, 2]] : [[0, 1, 2], [0, 2, 3]];
    for (const t of tri) for (const k of t) {
      pos.push(...pts[k]);
      uv.push(u0 + (u1 - u0) * tuv[k][0], v0 + (v1 - v0) * tuv[k][1]);
      col.push(s, s, s);
      up.push(upOf ?? normal[2] / (Math.hypot(normal[0], normal[1], normal[2]) || 1));   // how much the face looks up (snow)
    }
  }
  return { face, pos, uv, col, up };
}

// A kind of building: its size and its painted faces. kind: { L, D, wall, rise, roof pal, thatch, stone }
// a planked door with a dark frame and a latch
function paintDoorCard(f, W, H) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let col = (x === 0 || x === W - 1 || y === 0) ? DOOR_D : x % 2 ? DOOR : sh(DOOR, 10);
    if (y === Math.floor(H / 2) && x === W - 2) col = hex('#b0a080');
    f(x, y, col);
  }
}
// opts.ghost: the placing ghost's blocks, see-through and drawn over the rest
export function makeBlocks(THREE, scene, wy, patch, opts = {}) {
  const wyInv = Y => wy(0) - Y;   // three y back to data y (wy is SIZE - y)
  const atlas = makeAtlas(THREE, opts.atlasH);
  // opts.group: the meshes go into a group of their own (moved as one, cloned), not straight into the scene
  const root = opts.group ? new THREE.Group() : scene;
  if (opts.group) scene.add(root);
  const kinds = new Map();
  function kindOf(k) {
    const key = JSON.stringify(k);
    if (kinds.has(key)) return kinds.get(key);
    const salt = kinds.size * 13 + 5, o = 1;               // o: the roof's overhang past the walls
    const halfD = k.D / 2 + o, slope = Math.hypot(halfD, k.rise);
    const wk = k.walls || (k.stone ? 'stone' : 'daub');
    const walls = wk === 'stone' ? paintStone(salt) : wk === 'board' ? paintBoards(salt) : wk === 'plank' ? paintPlanks(salt) : wk === 'clay' ? paintClay(salt) : wk === 'mud' ? paintClay(salt, ['#9a7e5c', '#8f7354', '#7e644a', '#6a533c']) : null;
    const K = {
      ...k, o, slope,
      front: atlas.rect(k.L, k.wall, walls || paintLongWall(k.L, k.wall, true, salt, false, k.wash || 0, k.style)),
      back: atlas.rect(k.L, k.wall, walls || paintLongWall(k.L, k.wall, false, salt + 3, false, k.wash || 0, k.style)),
      gable: atlas.rect(k.D, k.wall + k.rise, wk !== 'daub' ? gabled(walls, k.rise) : paintGable(k.D, k.wall, k.rise, salt, k.thatch, k.wash || 0, k.style)),
      roofA: atlas.rect(k.L + 2 * o, slope, paintRoof(k.pal, k.thatch, salt, true)),
      roofB: atlas.rect(k.L + 2 * o, slope, paintRoof(k.pal, k.thatch, salt + 1, false)),
      chim: k.chimney ? atlas.rect(2, 6, k.chimney === 'wood' ? paintTimber : paintStone(salt + 4)) : null,
    };
    kinds.set(key, K);
    return K;
  }

  const mat = new THREE.MeshBasicMaterial({ map: atlas.tex, vertexColors: true, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.userData.up = true;   // faces carry aUp, so the snow lies on roofs and not down the walls
  patch(mat);
  if (opts.ghost) { mat.opacity = 0.72; mat.depthWrite = false; mat.depthFunc = THREE.LessEqualDepth; }
  const depthMat = opts.ghost ? new THREE.MeshBasicMaterial({ map: atlas.tex, alphaTest: 0.5, colorWrite: false, side: THREE.DoubleSide }) : null;
  let mesh = null, depthMesh = null;
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x1e190f, transparent: true, opacity: opts.ghost ? 0.12 : 0.22, depthWrite: false });
  let shadow = null;

  // one building: data centre (x, y), turned by rot (radians, as the sprites are), kind K
  function addHouse(b, x, y, rot, K, shadows, door) {
    const c = Math.cos(rot), s = Math.sin(rot);
    // local (lx along the length, ly across, data y-down) -> three coords
    const z0 = K.lift || 0;
    const P = (lx, ly, z) => [x + c * lx - s * ly, wy(y + s * lx + c * ly), z + (z > 0.01 ? z0 : z0 * 0.999)];
    const N3 = (lx, ly, z) => { const v = [c * lx - s * ly, -(s * lx + c * ly), z], l = Math.hypot(...v); return v.map(a => a / l); };
    const hL = K.L / 2, hD = K.D / 2, h = K.wall, top = K.wall + K.rise, o = K.o;
    // walls: front (+ly), back (-ly), the two gable ends
    b.face([P(-hL, hD, h), P(hL, hD, h), P(hL, hD, 0), P(-hL, hD, 0)], [[0, 0], [1, 0], [1, 1], [0, 1]], K.front, N3(0, 1, 0));
    b.face([P(hL, -hD, h), P(-hL, -hD, h), P(-hL, -hD, 0), P(hL, -hD, 0)], [[0, 0], [1, 0], [1, 1], [0, 1]], K.back, N3(0, -1, 0));
    const ends = [[hL, 1], [-hL, -1]];
    for (const [ex, sg] of ends) {
      // the wall and the triangle to the ridge, as one textured face (corners outside the triangle are clear)
      b.face([P(ex, sg * hD, top), P(ex, -sg * hD, top), P(ex, -sg * hD, 0), P(ex, sg * hD, 0)], [[0, 0], [1, 0], [1, 1], [0, 1]], K.gable, N3(sg, 0, 0));
    }
    // the roof: two slopes from the ridge (ly 0, z top) out past the eaves (ly +-(hD + o)), a little lower
    const drop = K.rise * o / (hD), eaveZ = h - drop;
    b.face([P(-hL - o, 0, top), P(hL + o, 0, top), P(hL + o, hD + o, eaveZ), P(-hL - o, hD + o, eaveZ)], [[0, 0], [1, 0], [1, 1], [0, 1]], K.roofA, N3(0, K.rise, hD));
    b.face([P(hL + o, 0, top), P(-hL - o, 0, top), P(-hL - o, -hD - o, eaveZ), P(hL + o, -hD - o, eaveZ)], [[0, 0], [1, 0], [1, 1], [0, 1]], K.roofB, N3(0, -K.rise, hD));
    // the door: where the way comes in (door: a data point on or past the wall), else the front's middle-left
    if (!K.noDoor && K.wall >= 3) {
      let lx = 0, ly = hD;   // Dustin 2026-12-05: the door in the middle of its wall
      if (door) { const ddx = door[0] - x, ddy = door[1] - y; lx = c * ddx + s * ddy; ly = -s * ddx + c * ddy; }
      // Dustin 2026-12-05: every house's door the mud hut's size (under the hut's eaves, 3.5 wide)
      const dh = Math.min(Math.max(4, eaveZ - 0.4), 4.6, K.wall + (K.style ? 0.6 : -0.4)), dw = 3.5, out = 0.12;   // the poor huts: the door kept under the eaves
      let it;
      if (Math.abs(ly) / hD >= Math.abs(lx) / hL) {   // a long wall
        const sg = ly >= 0 ? 1 : -1, ax = 0, q = P(ax, sg * (hD + out), 0);
        it = { x: q[0], y: wyInv(q[1]), rot: sg > 0 ? rot : rot + Math.PI };
      } else {                                           // a gable end
        const sg = lx >= 0 ? 1 : -1, ay = 0, q = P(sg * (hL + out), ay, 0);
        it = { x: q[0], y: wyInv(q[1]), rot: rot + sg * Math.PI / 2 };
      }
      addCard(b, { ...it, W: dw, H: dh, z0: z0, key: 'door', paint: paintDoorCard, shadow: false });
    }
    // a stone chimney through the back slope
    if (K.chim) {
      const cx = hL * 0.4, cy = -hD * 0.35, zt = top + 2.5, w = 1.2, zb = top - K.rise * 0.35 - 1;
      for (const [ax, ay, nx, ny] of [[1, 0, 1, 0], [-1, 0, -1, 0], [0, 1, 0, 1], [0, -1, 0, -1]]) {
        const ux = ay, uy = -ax;   // along the face
        b.face([P(cx + ax * w + ux * w, cy + ay * w + uy * w, zt), P(cx + ax * w - ux * w, cy + ay * w - uy * w, zt),
          P(cx + ax * w - ux * w, cy + ay * w - uy * w, zb), P(cx + ax * w + ux * w, cy + ay * w + uy * w, zb)], [[0, 0], [1, 0], [1, 1], [0, 1]], K.chim, N3(nx, ny, 0));
      }
      b.face([P(cx - w, cy - w, zt), P(cx + w, cy - w, zt), P(cx + w, cy + w, zt), P(cx - w, cy + w, zt)], [[0, 0], [1, 0], [1, 0.3], [0, 0.3]], K.chim, [0, 0, 1], 0.5);
      const fw = w * 0.55;   // the flue: a dark opening in the top
      b.face([P(cx - fw, cy - fw, zt + 0.02), P(cx + fw, cy - fw, zt + 0.02), P(cx + fw, cy + fw, zt + 0.02), P(cx - fw, cy + fw, zt + 0.02)], [[0, 0], [1, 0], [1, 1], [0, 1]], matRect('soot'), [0, 0, 1], 0.5);
    }
    // the shadow on the ground: the footprint and the roof's corners thrown along the light
    const k = 1 / LIGHT[2], t = [];
    const thrown = (lx, ly, z) => { const p = P(lx, ly, 0);  return [p[0] - LIGHT[0] * z * k, p[1] - LIGHT[1] * z * k]; };
    for (const [lx, ly] of [[-hL - o, -hD - o], [hL + o, -hD - o], [hL + o, hD + o], [-hL - o, hD + o]]) { const p = P(lx, ly, 0); t.push([p[0], p[1]]); t.push(thrown(lx, ly, eaveZ + z0)); }
    t.push(thrown(-hL - o, 0, top + z0), thrown(hL + o, 0, top + z0));
    shadows.push(hull(t));
  }

  // shared material rects for the plain shapes
  const MATS = {};
  const matRect = m => MATS[m] || (MATS[m] = atlas.rect(48, 48, m === 'stone' ? paintStone(31) : m === 'board' ? paintBoards(32) : m === 'plank' ? paintPlanks(33)
    : m === 'tower' ? paintStone(35, ['#c9b48e', '#bfa983', '#d3bf98', '#b8a27c'].map(hex), hex('#a08a66'))
    : m === 'barrel' ? paintBarrel : m === 'clay' ? paintClay(34) : m === 'timber' ? paintTimber : m === 'soot' ? paintFlat('#2e241c') : m === 'cloth' ? paintFlat('#ddd3bb') : m === 'clamp' ? paintClamp : m === 'iron' ? paintIron : m === 'ironTop' ? paintIronTop
    : m === 'staves' ? paintStaves : m === 'tubWater' ? paintTubWater : m === 'slag' ? paintSlag : m === 'wool' ? paintWool : m === 'bellows' ? paintBellows : paintFlat(m)));
  const quadUV = (w, h) => [[0, 0], [Math.min(1, w / 48), 0], [Math.min(1, w / 48), Math.min(1, h / 48)], [0, Math.min(1, h / 48)]];
  // a box: centre (x, y) turned by rot, L x D, from z0 up H; sides in mat, top in top (or mat)
  function addBox(b, it, shadows) {
    const { x, y, rot = 0, L, D, H, z0 = 0, mat = 'timber', top } = it, c = Math.cos(rot), s = Math.sin(rot);
    const P = (lx, ly, z) => [x + c * lx - s * ly, wy(y + s * lx + c * ly), z];
    const N3 = (lx, ly) => [c * lx - s * ly, -(s * lx + c * ly), 0];
    const hL = L / 2, hD = D / 2, z1 = z0 + H;
    // it.side / it.lid: a painting of its own ({ key, w, h, paint }) stretched over each side / the top
    const own = p => p && (CARDS[p.key] || (CARDS[p.key] = atlas.rect(p.w, p.h, p.paint)));
    const R = own(it.side) || matRect(mat), Rt = own(it.lid) || matRect(top || mat), FULL = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const uvS = (w, h) => it.side ? FULL : quadUV(w, h);
    b.face([P(-hL, hD, z1), P(hL, hD, z1), P(hL, hD, z0), P(-hL, hD, z0)], uvS(L, H), R, N3(0, 1));
    b.face([P(hL, -hD, z1), P(-hL, -hD, z1), P(-hL, -hD, z0), P(hL, -hD, z0)], uvS(L, H), R, N3(0, -1));
    b.face([P(hL, hD, z1), P(hL, -hD, z1), P(hL, -hD, z0), P(hL, hD, z0)], uvS(D, H), R, N3(1, 0));
    b.face([P(-hL, -hD, z1), P(-hL, hD, z1), P(-hL, hD, z0), P(-hL, -hD, z0)], uvS(D, H), R, N3(-1, 0));
    b.face([P(-hL, -hD, z1), P(hL, -hD, z1), P(hL, hD, z1), P(-hL, hD, z1)], it.lid ? FULL : quadUV(L, D), Rt, [0, 0, 1]);
    if (shadows && it.shadow !== false) shadows.push(throwShadow([[-hL, -hD], [hL, -hD], [hL, hD], [-hL, hD]].map(([a, d]) => P(a, d, 0)), z1));
  }
  // a round tower or dome: n sides, radius r0 at z0 narrowing to r1 at z0 + H, optionally a cone cap (capH, capMat)
  function addCone(b, it, shadows) {
    const { x, y, r0, r1 = r0, H, z0 = 0, mat = 'clay', n = 10, capH = 0, capMat } = it, R = matRect(mat);
    const at = (r, a, z) => [x + Math.cos(a) * r, wy(y + Math.sin(a) * r), z], z1 = z0 + H;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, am = (a0 + a1) / 2, w = 2 * Math.PI * r0 / n;
      const nz = (r0 - r1) / H;
      b.face([at(r1, a0, z1), at(r1, a1, z1), at(r0, a1, z0), at(r0, a0, z0)], [[i * w / 48 % 1, 0], [i * w / 48 % 1 + w / 48, 0], [i * w / 48 % 1 + w / 48, Math.min(1, H / 48)], [i * w / 48 % 1, Math.min(1, H / 48)]].map(([u, v]) => [Math.min(1, u), v]), R, norm3([Math.cos(am), -Math.sin(am), nz]));
      if (capH) b.face([at(r1 + 0.6, a0, z1), at(r1 + 0.6, a1, z1), [x, wy(y), z1 + capH]], [[0, 1], [0.3, 1], [0.15, 0]], matRect(capMat || mat), norm3([Math.cos(am), -Math.sin(am), (r1 + 0.6) / capH]));
      else b.face([at(r1, a0, z1), at(r1, a1, z1), [x, wy(y), z1]], [[0, 0], [0.2, 0], [0.1, 0.2]], R, [0, 0, 1]);
    }
    if (shadows) { const ring = []; for (let i = 0; i < 12; i++) ring.push(at(r0, i / 12 * Math.PI * 2, 0)); shadows.push(throwShadow(ring, z1 + capH * 0.6)); }
  }
  // a building being raised, by progress 0..1 (Dustin 2026-12-04): the plot pegged and corded, a stone sill laid,
  // the timber frame stood up, walls filled in between the posts, then rafters and the roof laid up from the eaves.
  // Scaffold poles and a plank walk stand along the long sides while the work is above head height. Snow lies on
  // whatever faces up (sills, plates, planks, rafters) through the usual 'thing' patch; an open frame holds none inside.
  const ROOFS = {};
  function addFrame(b, it) {
    const { x, y, rot = 0, L, D, H, progress = 0, rise = D * 0.5, wall = '#c2ad84', roof = 'thatch' } = it, c = Math.cos(rot), s = Math.sin(rot);
    const box = (lx, ly, w, d, h, z0 = 0, mat = 'timber', top) => addBox(b, { x: x + c * lx - s * ly, y: y + s * lx + c * ly, rot, L: w, D: d, H: h, z0, mat, top, shadow: false });
    const k = (a, z) => Math.max(0, Math.min(1, (progress - a) / (z - a)));
    const hL = L / 2, hD = D / 2, p = progress, SILL = 1.2;
    const fnd = k(0.04, 0.22), frm = k(0.22, 0.48), wal = k(0.48, 0.78), raf = k(0.78, 0.86), rf = k(0.86, 1);
    // pegs at the corners and cord between, till the frame stands
    for (const [lx, ly] of [[-hL, -hD], [hL, -hD], [hL, hD], [-hL, hD]]) box(lx, ly, 0.5, 0.5, 2.2);
    if (frm < 1) { box(0, -hD, L, 0.15, 0.15, 1.6, '#d8cfae'); box(0, hD, L, 0.15, 0.15, 1.6, '#d8cfae'); box(-hL, 0, 0.15, D, 0.15, 1.6, '#d8cfae'); box(hL, 0, 0.15, D, 0.15, 1.6, '#d8cfae'); }
    // the sill: dressed stone laid round the walls' line
    if (fnd > 0) { const h = SILL * fnd; box(0, -hD, L + 1, 1.2, h, 0, 'stone'); box(0, hD, L + 1, 1.2, h, 0, 'stone'); box(-hL, 0, 1.2, D - 1.2, h, 0, 'stone'); box(hL, 0, 1.2, D - 1.2, h, 0, 'stone'); }
    // posts, then the wall plate once they all stand
    const step = Math.max(3, L / Math.round(L / 5)), posts = [];
    for (let lx = -hL; lx <= hL + 0.01; lx += step) posts.push([lx, -hD], [lx, hD]);
    const nE = Math.max(2, Math.round(D / 4)); for (let i = 1; i < nE; i++) posts.push([-hL, -hD + i * D / nE], [hL, -hD + i * D / nE]);
    const PH = H - SILL;
    if (frm > 0) posts.forEach(([lx, ly], i) => { const t = Math.max(0, Math.min(1, frm * 1.6 - i / posts.length * 0.6)); if (t > 0) box(lx, ly, 0.8, 0.8, PH * t, SILL); });
    if (frm >= 1) { box(0, -hD, L + 0.8, 0.9, 0.8, H); box(0, hD, L + 0.8, 0.9, 0.8, H); box(-hL, 0, 0.9, D, 0.8, H); box(hL, 0, 0.9, D, 0.8, H); }
    // walls filled in course by course between the posts (wattle and daub, or stone), the near side last
    if (wal > 0) {
      const far = Math.min(1, wal * 1.5), near = Math.max(0, wal * 1.5 - 0.5), mat = it.stone ? 'stone' : wall;
      if (far > 0) { box(0, -hD, L - 0.4, 0.6, PH * far, SILL, mat); box(-hL, 0, 0.6, D - 0.4, PH * far, SILL, mat); }
      if (near > 0) { box(0, hD, L - 0.4, 0.6, PH * near, SILL, mat); box(hL, 0, 0.6, D - 0.4, PH * near, SILL, mat); }
    }
    // rafters climbing along, the ridge pole, then the roof laid up from the eaves on both sides
    const slope = Math.hypot(hD, rise), ang = Math.atan2(rise, hD);
    const tilted = (lx, ly, w, len, th, z, sg, mat) => {
      const g0 = new THREE.BoxGeometry(w, len, th);
      const m = new THREE.Matrix4().makeRotationX(sg * ang).premultiply(new THREE.Matrix4().makeRotationZ(-rot)).setPosition(x + c * lx - s * ly, wy(y + s * lx + c * ly), z);
      g0.applyMatrix4(m); pushGeo(b, g0, mat);
    };
    if (raf > 0) {
      for (let lx = -hL; lx <= -hL + L * raf + 0.01; lx += 3) for (const sg of [1, -1]) tilted(lx, sg * hD / 2, 0.7, slope, 0.7, H + rise / 2, sg, 'timber');
      if (raf >= 1) box(0, 0, L, 0.8, 0.8, H + rise);
    }
    if (rf > 0) for (const sg of [1, -1]) {
      const q = Math.min(1, rf * (sg > 0 ? 1.4 : 1.8)), len = slope * q;  // the far side is laid first
      tilted(0, sg * (hD - hD * q / 2), L + 1, len + 0.6, 0.5, H + 0.4 + rise * q / 2, sg, ROOFS[roof] || (ROOFS[roof] = atlas.rect(48, 24, paintRoof(roof === 'tile' ? ROOF_TILE[0] : ROOF_THATCH[0], roof !== 'tile', 7, true))));
    }
    // scaffold along both long sides: poles and a plank walk at the height the work has reached
    const workZ = rf > 0.9 ? 0 : raf > 0 || rf > 0 ? H - 1 : wal > 0 ? SILL + PH * Math.min(1, wal * 1.5) - 1.5 : frm >= 0.6 ? H - 2 : 0;
    if (workZ > 2.5) for (const sg of [1, -1]) {
      const ly = sg * (hD + 2.2);
      for (let lx = -hL; lx <= hL + 0.01; lx += Math.max(4, L / Math.round(L / 6))) box(lx, ly, 0.5, 0.5, workZ + 2.5);
      box(0, ly - sg * 0.8, L + 1, 2, 0.3, workZ, 'plank');
      box(0, ly, L + 1, 0.3, 0.3, workZ + 2.2);   // the guard rail
    }
    if (workZ > 2.5) { // a ladder up to the walk at the east end
      const lx = hL + 1.6;
      box(lx, hD + 1.2, 0.3, 0.3, workZ + 2); box(lx, hD + 2.6, 0.3, 0.3, workZ + 2);
      for (let z = 1; z < workZ + 1.5; z += 1.3) box(lx, hD + 1.9, 0.25, 1.6, 0.2, z);
    }
  }
  function pushGeo(b, g, mat = 'timber') {
    const R = typeof mat === 'string' ? matRect(mat) : mat, [u0, v0, u1, v1] = R.uv(), p = g.toNonIndexed(), P = p.attributes.position.array, Nn = p.attributes.normal.array, U = p.attributes.uv.array;
    const tex = typeof mat !== 'string';   // a painted rect is laid across each face; plain timber takes one texel
    for (let i = 0; i < P.length / 3; i++) {
      b.pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      b.uv.push(u0 + (u1 - u0) * (tex ? U[i * 2] : 0.1), v0 + (v1 - v0) * (tex ? 1 - U[i * 2 + 1] : 0.1));
      const n = [Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]], sv = shadeOf(n); b.col.push(sv, sv, sv);
      b.up.push(n[2] / (Math.hypot(n[0], n[1], n[2]) || 1));   // snow on what faces up (was missing: rafters left the snow out of step)
    }
  }

  // a card: an upright painted panel (sails, hide racks, fleece lines). Centre (x, y) on the ground, turned by rot,
  // W wide along its turned x, H tall from z0; paint(f, Wpx, Hpx) as for the atlas (clear pixels see through).
  // key names the painting so cards of one kind share it. Lit as a wall facing its turned +y (both sides drawn).
  const CARDS = {};
  function addCard(b, it, shadows) {
    const { x, y, rot = 0, W, H, z0 = 0, key, paint } = it, c = Math.cos(rot), s = Math.sin(rot);
    const R = CARDS[key] || (CARDS[key] = atlas.rect(W, H, paint));
    const P = (lx, z) => [x + c * lx, wy(y + s * lx), z0 + z];
    b.face([P(-W / 2, H), P(W / 2, H), P(W / 2, 0), P(-W / 2, 0)], [[0, 0], [1, 0], [1, 1], [0, 1]], R, [-s * 0.3, -c * 0.3, 0.95], 1, 0);   // lit like a lid, but upright: no snow lies on it
    if (shadows && it.shadow !== false) shadows.push(throwShadow([P(-W / 2, 0), P(W / 2, 0), P(W / 2, 0), P(-W / 2, 0)].map(p => [p[0], p[1], 0]), z0 + H * 0.8).map(q => q));
  }
  // the shadow of something standing on base (three coords, z 0) with its top at height z
  function throwShadow(base, z) {
    const k = z / LIGHT[2], t = [];
    for (const p of base) { t.push([p[0], p[1]]); t.push([p[0] - LIGHT[0] * k, p[1] - LIGHT[1] * k]); }
    return hull(t);
  }

  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  // list: [{ x, y, rot, kind }] in data coords; rebuilds the meshes
  function set(list) {
    const b = builder(), shadows = [];
    for (const it of list) {
      if (it.shape === 'box') addBox(b, it, shadows);
      else if (it.shape === 'cone') addCone(b, it, shadows);
      else if (it.shape === 'frame') addFrame(b, it);
      else if (it.shape === 'card') addCard(b, it, shadows);
      else if (it.shape === 'hull') addHull(b, it, shadows);
      else addHouse(b, it.x, it.y, it.rot, kindOf(it.kind), shadows, it.door);
    }
    if (mesh) { root.remove(mesh); mesh.geometry.dispose(); }
    if (depthMesh) { root.remove(depthMesh); depthMesh = null; }
    if (shadow) { root.remove(shadow); shadow.geometry.dispose(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setAttribute('aUp', new THREE.Float32BufferAttribute(b.up, 1));
    mesh = new THREE.Mesh(g, mat); mesh.renderOrder = opts.ghost ? 29.5 : 3; mesh.frustumCulled = false; root.add(mesh);
    // the ghost: a pass that only marks depth first, so only its nearest faces show through (none of its insides)
    if (opts.ghost) { depthMesh = new THREE.Mesh(g, depthMat); depthMesh.renderOrder = 29.4; depthMesh.frustumCulled = false; root.add(depthMesh); }
    const sp = [];
    for (const hl of shadows) for (let i = 1; i < hl.length - 1; i++) sp.push(hl[0][0], hl[0][1], 0.02, hl[i][0], hl[i][1], 0.02, hl[i + 1][0], hl[i + 1][1], 0.02);
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    shadow = new THREE.Mesh(sg, shadowMat); shadow.renderOrder = opts.ghost ? 28.9 : 2.9; shadow.frustumCulled = false; root.add(shadow);
  }

  // An open rowing boat, clinker-built: centre (x, y), bow toward its turned +x, L long, B in the beam. Its planked
  // sides stand from the water up to the gunwale, which sweeps up to the bow and a little to the square stern;
  // inside, the floor, the inner planking and two thwarts are seen from above.
  function addHull(b, it, shadows) {
    const { x, y, rot = 0, L = 22, B = 8.5, F = 2 } = it, c = Math.cos(rot), s = Math.sin(rot);
    const P = (lx, ly, z) => [x + c * lx - s * ly, wy(y + s * lx + c * ly), z];
    const n = 14, FLOOR = 0.6, RIM = 0.55;
    const half = t => B / 2 * (t < 0.55 ? 0.74 + 0.26 * Math.sin(t / 0.55 * Math.PI / 2) : Math.cos((t - 0.55) / 0.45 * Math.PI / 2) * 0.98 + 0.02);
    const gun = t => F + 1.4 * Math.max(0, (t - 0.6) / 0.4) ** 2 + 0.7 * Math.max(0, (0.22 - t) / 0.22) ** 2;
    const st = []; for (let i = 0; i <= n; i++) { const t = i / n; st.push({ t, lx: -L / 2 + t * L, w: half(t), g: gun(t) }); }
    const outer = HULL.outer || (HULL.outer = atlas.rect(L + 2, F + 1.6, paintHullSide)), inner = HULL.inner || (HULL.inner = atlas.rect(L + 2, F + 1, paintHullInner));
    const floor = HULL.floor || (HULL.floor = atlas.rect(L, B, paintHullFloor)), rim = matRect('#4f3720'), lip = matRect('#a47a4e');
    const nrm = (a, b2, c2) => { const u = a.map((v, k) => b2[k] - v), v = a.map((q, k) => c2[k] - q); return norm3([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]); };
    const H0 = F + 1.6;
    for (let i = 0; i < n; i++) {
      const A = st[i], Bn = st[i + 1], u0 = A.t, u1 = Bn.t;
      for (const sg of [1, -1]) {
        // the outside: gunwale down to the water, drawn in towards the keel
        const q = sg > 0 ? [P(A.lx, A.w, A.g), P(Bn.lx, Bn.w, Bn.g), P(Bn.lx, Bn.w * 0.78, 0), P(A.lx, A.w * 0.78, 0)]
          : [P(Bn.lx, -Bn.w, Bn.g), P(A.lx, -A.w, A.g), P(A.lx, -A.w * 0.78, 0), P(Bn.lx, -Bn.w * 0.78, 0)];
        const uv = sg > 0 ? [[u0, 1 - A.g / H0], [u1, 1 - Bn.g / H0], [u1, 1], [u0, 1]] : [[u1, 1 - Bn.g / H0], [u0, 1 - A.g / H0], [u0, 1], [u1, 1]];
        b.face(q, uv, outer, nrm(q[0], q[1], q[3]));
        // the inside: from under the rim down to the floor
        const iw = w => Math.max(0, w - RIM);
        const qi = sg > 0 ? [P(Bn.lx, iw(Bn.w), Bn.g), P(A.lx, iw(A.w), A.g), P(A.lx, iw(A.w) * 0.8, FLOOR), P(Bn.lx, iw(Bn.w) * 0.8, FLOOR)]
          : [P(A.lx, -iw(A.w), A.g), P(Bn.lx, -iw(Bn.w), Bn.g), P(Bn.lx, -iw(Bn.w) * 0.8, FLOOR), P(A.lx, -iw(A.w) * 0.8, FLOOR)];
        b.face(qi, [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, v]) => [(sg > 0 ? (a ? u0 : u1) : (a ? u1 : u0)), v]), inner, nrm(qi[0], qi[1], qi[3]), 0.85);
        // the rim along the top of the side
        const qr = sg > 0 ? [P(A.lx, iw(A.w), A.g), P(Bn.lx, iw(Bn.w), Bn.g), P(Bn.lx, Bn.w, Bn.g), P(A.lx, A.w, A.g)]
          : [P(Bn.lx, -iw(Bn.w), Bn.g), P(A.lx, -iw(A.w), A.g), P(A.lx, -A.w, A.g), P(Bn.lx, -Bn.w, Bn.g)];
        b.face(qr, [[0, 0], [0.4, 0], [0.4, 0.05], [0, 0.05]], sg > 0 ? rim : lip, [0, 0, 1]);
      }
      // the floor boards
      const fw = w => Math.max(0, w - RIM) * 0.8;
      b.face([P(A.lx, -fw(A.w), FLOOR), P(Bn.lx, -fw(Bn.w), FLOOR), P(Bn.lx, fw(Bn.w), FLOOR), P(A.lx, fw(A.w), FLOOR)],
        [[u0, 0.5 - fw(A.w) / B], [u1, 0.5 - fw(Bn.w) / B], [u1, 0.5 + fw(Bn.w) / B], [u0, 0.5 + fw(A.w) / B]], floor, [0, 0, 1]);
    }
    // the square stern (transom), outside and in
    const S0 = st[0];
    const qt = [P(S0.lx, -S0.w, S0.g), P(S0.lx, S0.w, S0.g), P(S0.lx, S0.w * 0.78, 0), P(S0.lx, -S0.w * 0.78, 0)];
    b.face(qt, [[0, 1 - S0.g / H0], [0.35, 1 - S0.g / H0], [0.35, 1], [0, 1]], outer, nrm(qt[0], qt[1], qt[3]));
    const qti = [P(S0.lx + 0.3, S0.w - RIM, S0.g), P(S0.lx + 0.3, -S0.w + RIM, S0.g), P(S0.lx + 0.3, -(S0.w - RIM) * 0.8, FLOOR), P(S0.lx + 0.3, (S0.w - RIM) * 0.8, FLOOR)];
    b.face(qti, [[0, 0], [0.35, 0], [0.35, 1], [0, 1]], inner, nrm(qti[0], qti[1], qti[3]), 0.85);
    // two thwarts across, and a stem post standing proud at the bow
    for (const t of [0.3, 0.6]) {
      const lx = -L / 2 + t * L, w = half(t) - RIM;
      addBox(b, { x: x + c * lx, y: y + s * lx, rot, L: 1.3, D: w * 2, H: 0.45, z0: gun(t) - 0.85, mat: '#a47a4e', shadow: false });
    }
    addBox(b, { x: x + c * (L / 2 - 0.3), y: y + s * (L / 2 - 0.3), rot, L: 0.9, D: 0.9, H: gun(1) + 0.6, mat: '#4f3720', shadow: false });
    if (shadows) shadows.push(throwShadow(st.flatMap(p => [P(p.lx, p.w * 0.78, 0), P(p.lx, -p.w * 0.78, 0)]), F * 0.8));
  }
  const HULL = {};

  return { set, kindOf, root, show: v => { root.visible = v; } };
}

// A turn snapped to the grid's two directions (and their reverses), as the isometric view shows buildings.
export const snapTurn = r => Math.round(r / (Math.PI / 2)) * (Math.PI / 2);
// The block kind for a cottage of HOUSE_SIZES [L, D], tint 0-2, thatched or tiled
export function cottageKind(L, D, tint, thatch) {
  // a third of the tiled roofs are slate; the walls take one of four washes
  const pal = thatch ? ROOF_THATCH[tint % 3] : tint % 3 === 1 ? ROOF_SLATE : ROOF_TILE[tint % 3];
  return { L, D, wall: Math.round(D * 0.9), rise: Math.round(D * 0.5), pal, thatch, chimney: D >= 8 && !thatch, wash: (tint + L + (thatch ? 1 : 0)) % 4 };
}
export function hutKind(v) {
  const L = v === 2 ? 16 : 14, D = v === 2 ? 11 : 10;
  return { L, D, wall: 5, rise: Math.round(D * 0.6), pal: v === 1 ? ROOF_TURF : ROOF_THATCH[0], thatch: true, chimney: false };
}

// The bodies of the works' buildings as blocks, standing where drawWorks (art.js) paints them flat: each body's
// footprint centre is worked out from its drawing (x0, y0, L, D about the yard's centre) and turned with the yard.
// b: { type, tile, rot, built, paid, progress, bloom }. Not paid and not begun: nothing; begun or paid: a frame.
// four lattice sails in an X, cloth on one side of each stock, a dark hub: painted on a card that stands on the mill's front
function paintSails(f, W, H) {
  const FRAME = hex('#5b4632'), FRAME_L = hex('#76604a'), CLOTH = hex('#e6dbbf'), CLOTH_D = hex('#cfc2a0');
  const cx = W / 2, cy = H / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f(x, y, 'rgba(0,0,0,0)');
  for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    for (let k = 1; k < W / 2 - 1; k++) {
      const sx = Math.round(cx + dx * k), sy = Math.round(cy + dy * k);
      f(sx, sy, FRAME); f(sx + 1, sy, FRAME_L);
      if (k > 5) for (let w = 1; w <= 4; w++) {   // cloth to one side, turning the same way round
        const px = sx + dy * w, py = sy - dx * w;
        f(px, py, w === 4 || k % 4 === 0 ? FRAME : (w + k) % 2 ? CLOTH : CLOTH_D);
        f(px + dx, py, w === 4 || k % 4 === 0 ? FRAME : CLOTH);
      }
    }
  }
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y < 6) f(Math.round(cx + x), Math.round(cy + y), x + y < 0 ? FRAME_L : FRAME);
}
// ---- Yard props standing up: drying racks, the wool line, the loom (cards painted a fine pixel at a time) ----
const CLEAR = 'rgba(0,0,0,0)';
// smooth value noise for the yard props' paintings (cell in fine px)
function vnoise(x, y, cell, salt) {
  const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const s = t => t * t * (3 - 2 * t), a = hash(i, j, salt), b = hash(i + 1, j, salt), c = hash(i, j + 1, salt), d = hash(i + 1, j + 1, salt);
  return (a + (b - a) * s(u)) * (1 - s(v)) + (c + (d - c) * s(u)) * s(v);
}
// a pole seen side on, H fine px thick: lit along its top, dark beneath, an adze mark now and then
function poleRow(fy, H, fx, salt) {
  const t = fy / Math.max(1, H - 1);
  let c = hex(t < 0.25 ? '#a07a4c' : t < 0.6 ? '#7e5c36' : t < 0.85 ? '#664828' : '#4a321c');
  if (hash(fx >> 3, 0, salt) < 0.25 && t > 0.2 && t < 0.7) c = sh(c, -10);
  return c;
}
// a hide laced into a frame: the top pole, then the hide's rows [start, width] in world px from the left post.
// At full detail: the hide's outline smoothed from its rows, the hair side pale and lit to the left, the rim curling
// darker, cords lacing it to the pole and the posts, the spine a faint line down the middle.
function paintRack(rows, salt) {
  const HAIR = hex('#dcc8a0'), HAIR2 = hex('#cbb085'), HAIRD = hex('#b39568'), RAG = hex('#9c7e52'), LACE = hex('#4a3620');
  const edgeAt = y => {
    const k = y - 0.5, i = Math.max(0, Math.min(rows.length - 1, Math.floor(k))), j = Math.min(rows.length - 1, i + 1), u = Math.max(0, Math.min(1, k - i));
    const A = rows[i], B = rows[j];
    return [A[0] + (B[0] - A[0]) * u, A[0] + A[1] + (B[0] + B[1] - A[0] - A[1]) * u];
  };
  const out = (f, W, H, R = RES) => {
    const Wd = W / R, mid = rows.reduce((m, r) => m + r[0] + r[1] / 2, 0) / rows.length;
    for (let fy = 0; fy < H; fy++) for (let fx = 0; fx < W; fx++) {
      if (fy < R) { f(fx, fy, poleRow(fy, R, fx, salt)); continue; }          // the top pole
      const x = (fx + 0.5) / R - 0.5, y = (fy + 0.5) / R - 1;
      if (y >= rows.length) { f(fx, fy, CLEAR); continue; }
      let [l, r] = edgeAt(Math.max(0.5, y));
      const wob = (vnoise(fx, fy, R * 1.5, salt) - 0.5) * 0.5;
      l += wob; r -= wob * 0.7;
      const bot = rows.length - 0.2 + (vnoise(fx, 0, R * 1.2, salt + 3) - 0.5) * 0.6;
      if (x < l || x >= r || y >= bot) {
        // cords from the hide out to the posts, one every two world px
        if (y > 0.5 && y < bot - 0.5 && fy % (R * 2) === R && (x < l && x > -0.5 || x >= r && x < Wd)) { f(fx, fy, LACE); continue; }
        f(fx, fy, CLEAR); continue;
      }
      const dl = x - l, dr = r - x, db = bot - y, e = Math.min(dl, dr, db);
      let col;
      if (e < 0.3) col = dl <= dr && dl < db ? RAG : sh(RAG, -14);                 // the curled rim, darker on the shade side
      else if (e < 0.55) col = dl <= dr && dl < db ? HAIR : HAIRD;
      else {
        const lit = (x - l) / Math.max(1, r - l) + y / rows.length * 0.5;
        col = lit < 0.45 ? HAIR : lit < 0.85 ? HAIR2 : HAIRD;
        if (Math.abs(x - mid) < 0.3 && y > 1 && y < rows.length - 1.5) col = sh(col, -12); // the spine
        else if (vnoise(fx, fy, R * 1.2, salt + 7) > 0.72) col = sh(col, -8);
      }
      if (y < 0.3 && (fx % (R * 2)) < 2) col = LACE;                                // laced to the pole
      f(fx, fy, col);
    }
  };
  out.hi = true;
  return out;
}
// fleeces and a skein of yarn hung over a line between two posts (posts drawn as boxes). At full detail: the line
// a twisted rope, each fleece folded over it, curly and lit to the left, rounded at the foot; the skein twisted.
function paintWoolLine(f, W, H, R = RES) {
  const FL = hex('#e9e1c8'), FL2 = hex('#d6cbad'), FL3 = hex('#f4eedc'), FLD = hex('#b9ac8c'), ROPE = hex('#7a5a36'), ROPEL = hex('#9a7a50');
  const YARN = hex('#b89a6a'), YARND = hex('#8a6c44'), YARNL = hex('#d0b482');
  for (let fy = 0; fy < H; fy++) for (let fx = 0; fx < W; fx++) {
    const x = (fx + 0.5) / R, y = (fy + 0.5) / R;
    let col = CLEAR;
    if (fy < Math.max(2, R / 2)) col = (fx + fy) % 4 === 0 ? ROPEL : ROPE;
    else for (const dx of [1, 5]) {
      const u = (x - dx) / 2.5, foot = 2.7 + 0.25 * Math.sin(u * 7 + dx);
      if (u > 0 && u < 1 && y < foot) {
        const curl = vnoise(fx, fy, R * 0.45, 85 + dx);
        let c = u < 0.35 ? FL3 : u < 0.7 ? FL : FL2;
        if (curl > 0.64) c = sh(c, -14); else if (curl < 0.24) c = sh(c, 6);
        if (y > foot - 0.35 || u > 0.92) c = FLD;
        col = c;
      }
    }
    if (x >= 3.6 && x < 4.6 && y < 2.8 && fy >= R / 2) {
      const t = ((fx + fy) % (R + 1)) / (R + 1);
      col = y > 2.5 ? YARND : t < 0.3 ? YARNL : t < 0.75 ? YARN : YARND;
    }
    f(fx, fy, col);
  }
}
paintWoolLine.hi = true;
// the loom: two uprights, a beam, the warp, a band of checked cloth woven so far, the warp weights below
function paintLoom(f, W, H, R = RES) {
  const UPR = hex('#7e5c36'), UPRL = hex('#a8865a'), UPRD = hex('#5e4226'), WARP = hex('#e6dcc0'), WARPD = hex('#bfb396');
  const C1 = hex('#a0704c'), C2 = hex('#8a5c3e'), C3 = hex('#6e4630'), WEFT = hex('#c8b48c'), WEIGHT = hex('#8f8b80');
  const post = Math.max(2, Math.round(R * 0.9)), beam = Math.max(2, Math.round(R * 0.9));
  for (let fy = 0; fy < H; fy++) for (let fx = 0; fx < W; fx++) {
    const y = fy / R;
    let col = CLEAR;
    if (fx < post || fx >= W - post) { const k = fx < post ? fx : fx - (W - post); col = k === 0 ? UPRL : k === post - 1 ? UPRD : UPR; }
    else if (fy < beam) col = fy === 0 ? UPRL : fy === beam - 1 ? UPRD : UPR;
    else if (y < 1.6) col = fx % 2 ? WARP : WARPD;
    else if (y < 1.8) col = WEFT;
    else if (y < 3) {
      const cx = Math.floor(fx / Math.max(2, R * 0.75)), cy = Math.floor(fy / Math.max(1, R * 0.4));
      col = (cx + cy) % 2 ? C1 : C2;
      if (fx % 2 === 0) col = sh(col, -6);
      if (y > 2.8) col = C3;
    }
    else if (fx % 3 === 1) col = WARPD;
    if (y > H / R - 0.6 && fx >= post && fx < W - post && fx % 6 >= 1 && fx % 6 <= 3) col = fy === H - 1 ? sh(WEIGHT, -20) : WEIGHT;
    f(fx, fy, col);
  }
}
paintLoom.hi = true;
// The yard props' own materials, at full detail.
// a charcoal clamp: earthed over with turf, the charcoal dark where it shows through, the turf lit along its upper edge
function paintClamp(f, W, H, R = RES) {
  const CH = ['#221f1b', '#2c2824', '#38332c', '#4a443a'].map(hex), TURF = ['#46522c', '#566436', '#687642'].map(hex), EARTH = hex('#5a4a36');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // slow patches only: the cone's cap stretches its corner of the painting, so fine marks would streak
    const n = vnoise(x, y, R * 4, 61), m = vnoise(x + 31, y, R * 5, 62);
    let col = CH[n > 0.66 ? 3 : n > 0.48 ? 2 : n > 0.3 ? 1 : 0];
    if (m > 0.68) { col = TURF[m > 0.8 ? 2 : m > 0.73 ? 1 : 0]; if (vnoise(x + 31, y - 2, R * 5, 62) <= 0.68) col = sh(col, 14); }
    else if (m < 0.14) col = EARTH;
    f(x, y, col);
  }
}
paintClamp.hi = true;
// worked iron: dark, a cold sheen along the lit edge
function paintIron(f, W, H, R = RES) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let col = hex(y < 2 ? '#b4b2ac' : y < R * 0.5 ? '#8a8882' : '#64625c');
    if (vnoise(x, y, R, 71) > 0.72) col = sh(col, -10);
    f(x, y, col);
  }
}
paintIron.hi = true;
const paintIronTop = Object.assign((f, W, H, R = RES) => {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f(x, y, hex(y < 2 || x < 2 ? '#cecbc4' : vnoise(x, y, R, 72) > 0.62 ? '#a09e98' : '#aeaca5'));
}, { hi: true });
// a tub of staves: each stave lit on its left, dark joints, two iron hoops
function paintStaves(f, W, H, R = RES) {
  const ST = ['#8a5a34', '#7e5230', '#946240'].map(hex), J = hex('#4a3220'), HOOP = hex('#3a3634'), HOOPL = hex('#5e5a54');
  const sw = Math.max(3, Math.round(R * 1.25)), hw = Math.max(2, R / 2);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = Math.floor(x / sw), i = x % sw;
    let col = i === sw - 1 ? J : i === 0 ? sh(ST[k % 3], 14) : ST[k % 3];
    if (i > 0 && i < sw - 1 && vnoise(x * 4, y, R * 2, 73 + k) > 0.74) col = sh(col, -10);
    for (const h of [Math.round(R * 0.4), Math.round(R * 1.3)]) if (y >= h && y < h + hw) col = y === h ? HOOPL : HOOP;
    f(x, y, col);
  }
}
paintStaves.hi = true;
// water in the tub: dark, the sky in it toward the far rim, a lit rim of staves
const paintTubWater = Object.assign((f, W, H, R = RES) => {
  const w = R * 2.8;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const rim = x < 2 || y < 2 || x >= w - 2 || y >= w - 2;
    f(x, y, hex(rim ? (x < 2 || y < 2 ? '#a07a4c' : '#5e4228') : y < R * 1.1 ? '#5a7890' : (x + 2 * y) % 11 === 0 ? '#45627c' : '#34506a'));
  }
}, { hi: true });
// slag: glassy black lumps, a grey sheen on their tops, a rust stain or two
function paintSlag(f, W, H, R = RES) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = vnoise(x, y, R * 0.9, 81), up = vnoise(x, y - 2, R * 0.9, 81);
    let col = hex(n > 0.6 ? (up < n - 0.04 ? '#7e7870' : '#4a4640') : n > 0.35 ? '#34302c' : '#24201e');
    if (vnoise(x, y, R * 2, 82) > 0.78 && n > 0.3) col = hex('#5e3a24');
    f(x, y, col);
  }
}
paintSlag.hi = true;
// washed wool heaped: cream curls lit on their tops
function paintWool(f, W, H, R = RES) {
  const C = ['#b5aa8a', '#cdc2a2', '#e2d9bd', '#f2ecd8'].map(hex);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = vnoise(x, y, R * 0.6, 86), up = vnoise(x, y - 2, R * 0.6, 86);
    f(x, y, C[c > 0.55 ? (up < c - 0.04 ? 3 : 2) : c > 0.3 ? 2 : c > 0.18 ? 1 : 0]);
  }
}
paintWool.hi = true;
// a hide bellows: the leather folded in pleats between two boards
function paintBellows(f, W, H, R = RES) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = y / R, p = Math.floor(y / Math.max(1, R * 0.4)) % 2;
    f(x, y, hex(t < 0.35 ? '#a8865a' : t > H / R - 0.35 ? '#5e4428' : p ? '#7a5a3a' : '#8e6c46'));
  }
}
paintBellows.hi = true;
const MILL_ROOF = ['#7a6e60', '#8d8070', '#5e5448', '#4e4438'];
export function bodiesOf(b, world) {
  const own = SHOP_LOOK[b.type] ? b.type : null;
  if (ART_AS[b.type]) b = { ...b, type: ART_AS[b.type] };
  if (own) return shopBodies(b, world, own);
  const N = world.N, T = world.TILE || 16, [cx, cy] = pivotOf({ N, TILE: T }, b);
  const a = snapTurn(b.rot || 0), c = Math.cos(a), s = Math.sin(a);
  const shop = b.type === 'tannery' || b.type === 'weaver' || b.type === 'smithy';
  const ox = cx, oy = shop ? cy - 8 : cy;
  // a point given about (ox, oy) in the drawing, turned as the yard is
  const at = (dx, dy) => [ox + c * dx - s * dy, oy + s * dx + c * dy];
  const pal = ROOF_TILE[b.tile % 3], out = [];
  const house = (dx, dy, kind) => { const [x, y] = at(dx, dy); out.push({ x, y, rot: a, kind: { pal, thatch: false, chimney: false, ...kind } }); };
  const box = (dx, dy, it) => { const [x, y] = at(dx, dy); out.push({ shape: 'box', rot: a, ...it, x, y }); };
  const frame = (dx, dy, L, D, H, rise) => {
    if (!b.paid && !(b.progress > 0)) return;
    const [x, y] = at(dx, dy); const stone = b.type === 'granary' || b.type === 'smithy';
    out.push({ shape: 'frame', x, y, rot: a, L, D, H, rise, stone, roof: stone || b.type === 'bakehouse' ? 'tile' : 'thatch', progress: b.shown ?? (b.progress > 0 ? b.progress : 0.02) });
  };
  const S = { // per type: the body's centre (about ox, oy), size, wall and roof rise
    // walls tall enough that the folk stand about two thirds of them (Dustin 2026-12-02: bigger buildings, same folk)
    granary: [0.5, -0.5, 15, 11, 7, 6], longhouse: [0, -0.5, 38, 13, 9, 8], mill: [0, 0, 12, 10, 11, 4], bakehouse: [-2.5, -0.5, 11, 9, 8, 5],
    tannery: [-5.5, -5, 13, 9, 8, 5], weaver: [-2.5, -5, 15, 9, 8, 5], smithy: [-2, -5, 14, 9, 9, 5],
  }[b.type];
  if (!S) return out;
  const [dx, dy, L, D, wall, rise] = S;
  // an upright card on the ground at (dx, dy), W wide along the yard's x
  const card = (dx, dy, it) => { const [x, y] = at(dx, dy); out.push({ shape: 'card', rot: a, z0: 0, ...it, x, y }); };
  const cone = (dx, dy, it) => { const [x, y] = at(dx, dy); out.push({ shape: 'cone', n: 10, ...it, x, y }); };
  if (!b.built) {
    frame(dx, dy, L, D, b.type === 'mill' ? 12 : wall + (b.type === 'granary' ? 2 : 0), rise);
    if (b.paid) { // the stack of squared timber or dressed stone beside the frame (as art.js raising lays it)
      const stone = b.type === 'granary' || b.type === 'smithy';
      const [X0, Y0, LL] = { granary: [-6, -6, 13], mill: [-5, -5, 10], bakehouse: [-7, -5, 9], longhouse: [-19, -7, 38],
        tannery: [-11, -9, 11], weaver: [-9, -9, 13], smithy: [-8, -9, 12] }[b.type];
      const left = Math.ceil(3 * (1 - (b.shown ?? b.progress ?? 0)) - 0.01);
      for (let k = 0; k < left; k++) box(X0 + LL + 5, Y0 + 3.75 + k * 2, { L: 6, D: 1.5, H: stone ? 1.2 : 1.4, mat: stone ? 'stone' : 'timber', top: stone ? '#b4b0a4' : '#a8865a' });
    }
    return out;
  }
  if (b.type === 'tannery') { // two drying racks: posts as timber, the hide laced into a card between them
    for (const [fx0, fy0, rows, salt] of [[-11, 2, [[1, 5], [0, 7], [0, 7], [1, 6], [0, 6], [2, 3]], 76], [-1, 3, [[0, 5], [0, 6], [1, 5], [1, 4]], 77]]) {
      const w = Math.max(...rows.map(r => r[0] + r[1])) + 1, Hh = rows.length + 2, base = fy0 + Hh;
      for (const px of [fx0 + 0.5, fx0 + w + 1.5]) box(px, base, { L: 0.8, D: 0.8, H: Hh + 0.5, mat: 'timber' });
      card(fx0 + 1 + w / 2, base, { W: w + 1, H: Hh, key: 'rack' + salt, paint: paintRack(rows, salt) });
    }
  } else if (b.type === 'weaver') {
    for (const px of [6.5, 13.5]) box(px, 7, { L: 0.8, D: 0.8, H: 4.3, mat: 'timber' });
    card(10, 7, { W: 7, H: 4, key: 'woolline', paint: paintWoolLine });
    card(-2.5, -0.4, { W: 7.5, H: 4, key: 'loom', paint: paintLoom });
    cone(-7, 7, { r0: 3.2, r1: 1.2, H: 2.2, mat: 'wool', n: 12 });
  } else if (b.type === 'smithy') {
    cone(8, -5, { r0: 4.2, r1: 1.4, H: 3.4, mat: 'clamp', n: 14 });               // the charcoal clamp
    box(-3, 7.5, { L: 2, D: 2, H: 2, mat: 'timber', top: '#b39a6c' });               // the anvil's block
    box(-3.3, 7.2, { L: 4, D: 1.3, H: 1.2, z0: 2, mat: 'iron', top: 'ironTop', shadow: false });
    box(2.5, 8.5, { L: 2.8, D: 2.8, H: 1.8, mat: 'staves', top: 'tubWater' });          // the quench tub
    if (b.bloom && b.bloom.built) {
      cone(-15, 11, { r0: 3.2, r1: 1, H: 2, mat: 'slag', n: 12 });                         // the slag heap
      box(-19.2, 5.2, { L: 3.5, D: 2, H: 1.2, mat: 'bellows', top: '#a8865a' });       // the bellows
    }
  } else if (b.type === 'bakehouse') box(-10.5, 1, { L: 3.5, D: 7, H: 2, mat: 'timber', top: '#b39a6c' }); // the oven wood
  // yard detail (Dustin 2026-12-04: richer, same shapes): sacks, barrels, wood stacks, the trade's own odds and ends
  const sack = (x, y, z0 = 0) => cone(x, y, { r0: 0.9, r1: 0.6, H: 1.5, z0, mat: '#cbb98e', n: 8 });
  const barrel = (x, y, h = 2) => box(x, y, { L: 1.7, D: 1.7, H: h, mat: 'staves', top: '#6e5034' });
  const logs = (x, y, n = 3, l = 5) => { for (let k = 0; k < n; k++) box(x, y + k * 1.1, { L: l, D: 1, H: 1, mat: 'timber', top: '#c8a676', shadow: k === 0 }); if (n > 1) box(x, y + 0.55, { L: l, D: 1, H: 1, z0: 1, mat: 'timber', top: '#c8a676', shadow: false }); };
  if (b.type === 'granary') { for (const [x, y] of [[-7.5, 5], [-6.2, 5.8], [-7, 6.8]]) sack(x, y); barrel(7.5, 5.5); }
  else if (b.type === 'longhouse') { logs(-15, 5, 3, 6); barrel(14, 5); barrel(15.8, 6.2, 1.7); }
  else if (b.type === 'mill') { for (const [x, y, z] of [[5, 9, 0], [6.4, 9.5, 0], [5.7, 10.6, 0], [5.6, 9.6, 1.3]]) sack(x, y, z); box(-6.5, 6, { L: 3.5, D: 2, H: 1, z0: 0.8, mat: 'plank', top: '#a8865a' }); for (const x of [-8, -5]) cone(x, 7.2, { r0: 0.9, r1: 0.9, H: 0.3, z0: 0, mat: 'timber', n: 8 }); }
  else if (b.type === 'bakehouse') { for (const [x, y] of [[-1, 4.5], [0.3, 5.2]]) sack(x, y); barrel(8, 7.5, 1.8); box(-6, 4.8, { L: 0.3, D: 0.3, H: 4, mat: 'timber', shadow: false }); box(-6, 4.8, { L: 1.4, D: 0.3, H: 0.3, z0: 3.7, mat: 'timber', shadow: false }); }
  else if (b.type === 'tannery') { cone(14, -2, { r0: 2.6, r1: 0.8, H: 1.8, mat: '#6e4a2e', n: 10 }); barrel(13, 3); barrel(14.6, 4.2, 1.7); }
  else if (b.type === 'weaver') { box(2.5, 3.5, { L: 3, D: 1.2, H: 1.4, mat: 'timber', top: '#b39a6c' }); for (const [x, c] of [[0, '#7a5a8a'], [1.3, '#5a7a9a'], [2.6, '#b06040']]) box(x + 1.2, 3.5, { L: 1, D: 0.9, H: 0.5, z0: 1.4, mat: c, shadow: false }); cone(-11, 3, { r0: 1.3, r1: 1.5, H: 1.6, mat: 'timber', n: 10 }); }
  else if (b.type === 'smithy') { logs(-11, 3, 3, 5); box(6, 9, { L: 0.8, D: 2.6, H: 2.2, mat: 'timber' }); cone(6, 9, { r0: 1.4, r1: 1.4, H: 0.6, z0: 1.4, mat: 'stone', n: 10 }); for (let k = 0; k < 3; k++) box(-6.5, 10 + k * 0.5, { L: 3, D: 0.4, H: 0.4, mat: 'iron', top: 'ironTop', shadow: false }); }
  if (b.type === 'granary') {
    house(dx, dy, { L, D, wall, rise, walls: 'stone', lift: 2 });
    for (const [sx, sy] of [[-5, -3], [5, -3], [-5, 3], [5, 3], [0, 0]]) box(dx + sx, dy + sy, { L: 1.6, D: 1.6, H: 2, mat: 'stone', shadow: false });
  } else if (b.type === 'longhouse') house(dx, dy, { L, D, wall, rise });
  else if (b.type === 'mill') { // the farm village's own windmill: tower and red cap (sails turn in main.js; the ghost's stand still)
    const [x, y] = at(0, 0); out.push(...windmillTower(x, y));
    if (b.still) out.push({ shape: 'card', x, y: y + 7.8, rot: 0, W: 36, H: 36, z0: WINDMILL_TOP - 1 - 18, key: 'millsails', paint: paintSails });
  } else if (b.type === 'bakehouse') {
    house(dx, dy, { L, D, wall, rise });
    box(dx + 2, dy, { L: 1.8, D: 1.8, H: wall + rise + 2.5, mat: 'stone' });
    const [x, y] = at(5, 1);
    out.push({ shape: 'cone', x, y, r0: 3.4, r1: 0.8, H: 5, mat: 'clay', n: 10 });
  } else if (b.type === 'tannery' || b.type === 'weaver') house(dx, dy, { L, D, wall, rise, wash: b.type === 'weaver' ? 2 : 1 });   // half-timbered, as the cottages
  else if (b.type === 'smithy') {
    house(dx, dy, { L, D, wall, rise, walls: 'stone' });
    box(2, -7.5, { L: 2.6, D: 2.6, H: wall + rise + 3, mat: 'stone', top: 'soot' });
    const fb = b.bloom;
    if (fb && (fb.built || fb.progress > 0)) {
      const [x, y] = at(-12, 4);
      out.push({ shape: 'cone', x, y, r0: 4, r1: 2.5, H: fb.built ? 9 : 9 * Math.min(1, fb.progress), mat: 'clay', n: 10 });
    }
  }
  return out;
}

// The revamp's six shops (Dustin 2026-12-04): each its own body and yard on the yard of the shop it borrows (ART_AS).
// [walls, roof ('thatch' | 'tile' | 'slate'), L, D, wall, rise]
const SHOP_LOOK = {
  dairy: ['stone', 'slate', 14, 9, 7, 5], butcher: ['daub', 'thatch', 13, 9, 8, 5], kiln: ['clay', 'tile', 10, 8, 7, 4],
  joiner: ['plank', 'thatch', 15, 9, 8, 5], glasshouse: ['stone', 'tile', 14, 10, 9, 5], chandler: ['board', 'thatch', 12, 9, 8, 5],
  brewhouse: ['daub', 'thatch', 13, 9, 8, 5], shrine: ['stone', 'slate', 9, 7, 7, 7],
};
function shopBodies(b, world, shop) {
  const N = world.N, T = world.TILE || 16, [cx, cy] = pivotOf({ N, TILE: T }, b);
  const a = snapTurn(b.rot || 0), c = Math.cos(a), s = Math.sin(a), ox = cx, oy = cy - 8;
  const at = (dx, dy) => [ox + c * dx - s * dy, oy + s * dx + c * dy];
  const out = [], [walls, roof, L, D, wall, rise] = SHOP_LOOK[shop], dx = -3, dy = -5;
  const box = (x, y, it) => { const [X, Y] = at(x, y); out.push({ shape: 'box', rot: a, ...it, x: X, y: Y }); };
  const card = (x, y, it) => { const [X, Y] = at(x, y); out.push({ shape: 'card', rot: a, z0: 0, ...it, x: X, y: Y }); };
  const cone = (x, y, it) => { const [X, Y] = at(x, y); out.push({ shape: 'cone', n: 10, ...it, x: X, y: Y }); };
  if (!b.built) {
    if (!b.paid && !(b.progress > 0)) return out;
    const p = b.shown ?? (b.progress > 0 ? b.progress : 0.02), stone = walls === 'stone' || walls === 'clay';
    const [X, Y] = at(dx, dy);
    out.push({ shape: 'frame', x: X, y: Y, rot: a, L, D, H: wall, rise, stone, roof: roof === 'thatch' ? 'thatch' : 'tile', progress: p });
    if (b.paid) { const left = Math.ceil(3 * (1 - p) - 0.01);
      for (let k = 0; k < left; k++) box(dx + L / 2 + 6, -9 + k * 2, { L: 6, D: 1.5, H: stone ? 1.2 : 1.4, mat: stone ? 'stone' : 'timber', top: stone ? '#b4b0a4' : '#a8865a' }); }
    return out;
  }
  const pal = roof === 'thatch' ? ROOF_THATCH[b.tile % 3] : roof === 'slate' ? ROOF_SLATE : ROOF_TILE[b.tile % 3];
  const house = (x, y, k) => { const [X, Y] = at(x, y); out.push({ x: X, y: Y, rot: a, kind: { pal, thatch: roof === 'thatch', chimney: false, wash: 1, ...k } }); };
  const thatch = ROOF_THATCH[(b.tile + 1) % 3];
  // an open shed: four posts and a roof on them (a house kind of one-px walls lifted up)
  const shed = (x, y, l, d, h, k = {}) => {
    for (const [px, py] of [[-l / 2 + 0.5, -d / 2 + 0.5], [l / 2 - 0.5, -d / 2 + 0.5], [-l / 2 + 0.5, d / 2 - 0.5], [l / 2 - 0.5, d / 2 - 0.5]]) box(x + px, y + py, { L: 0.8, D: 0.8, H: h, mat: 'timber' });
    house(x, y, { L: l, D: d, wall: 1, rise: Math.round(d * 0.45), lift: h - 1, walls: 'board', pal: thatch, thatch: true, ...k });
  };
  const chimney = (x, y, h, w = 2.2) => box(x, y, { L: w, D: w, H: h, mat: 'stone', top: 'soot' });
  const barrel = (x, y, h = 2) => box(x, y, { L: 1.8, D: 1.8, H: h, mat: 'staves', top: '#6e5034' });
  const logs = (x, y, n = 3, l = 5) => { for (let k = 0; k < n; k++) box(x, y + k * 1.1, { L: l, D: 1, H: 1, mat: 'timber', top: '#c8a676', shadow: k === 0 }); if (n > 1) box(x, y + 0.55, { L: l, D: 1, H: 1, z0: 1, mat: 'timber', top: '#c8a676', shadow: false }); };
  const W = walls === 'daub' ? undefined : walls;
  if (shop === 'dairy') {       // the cool stone dairy, a thatched byre lean-to, churns, the trough, cheeses on a shelf
    house(dx, dy, { L, D, wall, rise, walls: W });
    chimney(dx + 4, dy - 1, wall + rise + 2, 1.8);
    for (const [x, y] of [[4, 4], [6.3, 4.6], [5, 6.6], [2.6, 6.2]]) { box(x, y, { L: 1.6, D: 1.6, H: 2.6, mat: 'staves', top: '#ece6d4' }); box(x, y, { L: 0.4, D: 0.4, H: 1.4, z0: 2.6, mat: 'timber', shadow: false }); }
    box(-4, 4.5, { L: 6, D: 1.8, H: 1.2, mat: 'stone', top: 'tubWater' });
    box(-12, 4.5, { L: 2.4, D: 4, H: 3, mat: 'timber', top: '#6e5a40' });
    for (const z of [0.6, 1.7]) for (const y of [3.2, 4.6, 5.9]) cone(-12, y, { r0: 0.8, r1: 0.8, H: 0.7, z0: z, mat: '#e2c46a', n: 8 });
  } else if (shop === 'butcher') { // half-timbered shop, an open shed in front with the sides hung under it, block, tub, a smoke-house
    house(dx, dy, { L, D, wall, rise, walls: W, wash: 2 });
    for (const x of [-0.5, 9.5]) box(x, 5.5, { L: 0.8, D: 0.8, H: 6.5, mat: 'timber' });
    box(4.5, 5.5, { L: 10.8, D: 0.5, H: 0.5, z0: 6, mat: 'timber', shadow: false });
    card(4.5, 5.5, { W: 9, H: 5.2, z0: 0.4, key: 'carcass', paint: paintCarcass });
    box(-5, 6, { L: 2.2, D: 2.2, H: 2, mat: 'timber', top: '#8c5a40' });
    box(-8.5, 5, { L: 2.6, D: 2.6, H: 1.8, mat: 'staves', top: '#e8e4dc' });
    logs(-11, 2, 2, 4);
  } else if (shop === 'kiln') {  // a clay workshop, two beehive kilns, a drying shed with ware on boards, clay heap and kindling
    house(dx, dy, { L, D, wall, rise, walls: W });
    cone(8, -5, { r0: 5, r1: 1.8, H: 7.5, mat: 'clay', n: 16 });
    cone(8, -5, { r0: 1.8, r1: 1.2, H: 1.2, z0: 7.5, mat: 'soot', n: 10 });
    box(8, 0.2, { L: 2, D: 0.6, H: 1.8, mat: 'soot', shadow: false });
    box(3, 7, { L: 8, D: 2, H: 1.2, mat: 'plank', top: '#a8865a' });
    for (const [x, r] of [[0.5, 0.9], [2.4, 0.8], [4.2, 1], [6, 0.75]]) cone(x, 7, { z0: 1.2, r0: r, r1: r * 0.55, H: r * 1.5, mat: '#b8703e', n: 8 });
    cone(-10, 6, { r0: 2.8, r1: 0.9, H: 1.6, mat: '#9a7a5a', n: 10 });
    logs(-5, 7, 2, 4);
  } else if (shop === 'joiner') { // the shop, a long open shed over the sawpit, planks seasoning in a stack, a finished chest and stools
    house(dx, dy, { L, D, wall, rise, walls: W });
    box(8, 4.5, { L: 7, D: 2.2, H: 0.25, mat: '#2e241a', shadow: false });
    for (const x of [5, 11]) box(x, 4.5, { L: 0.8, D: 3, H: 1.6, mat: 'timber' });
    box(8, 4.5, { L: 9, D: 1.3, H: 1.3, z0: 1.6, mat: 'timber', top: '#c8a676' });
    box(8, 4.5, { L: 0.3, D: 1.6, H: 3, z0: 2.9, mat: 'iron', shadow: false });   // the pit saw
    for (let k = 0; k < 5; k++) box(-6, 5, { L: 9, D: 3, H: 0.4, z0: k * 0.65, mat: 'plank', top: '#c9a878', shadow: k === 0 });
    for (let k = 0; k < 4; k++) box(-6 + (k - 1.5) * 2.6, 5, { L: 0.6, D: 3.2, H: 0.25, z0: k * 0.65 + 0.4, mat: 'timber', shadow: false });
    box(1, 7.5, { L: 3, D: 2, H: 1.8, mat: 'plank', top: '#7a5a36' });
    for (const x of [3.5, 5.2]) box(x, 8, { L: 1.2, D: 1.2, H: 1.3, mat: 'timber', top: '#b39a6c' });
    logs(-14, 1, 3, 5);
  } else if (shop === 'glasshouse') { // the hall, a tall cone over the furnace glowing at its arches, sand, ash and cullet
    house(dx, dy, { L, D, wall, rise, walls: W });
    cone(9, -3, { r0: 4, r1: 3, H: 6, mat: 'stone', n: 14 });
    cone(9, -3, { r0: 3, r1: 1.2, H: 2, z0: 6, mat: 'soot', n: 12 });
    card(9, 1.05, { W: 2.4, H: 2, z0: 1, key: 'glowmouth', paint: paintGlow });
    card(dx + 1, dy + D / 2 + 0.05, { W: 2.6, H: 4.5, key: 'glowdoor', paint: paintGlow });
    cone(-9, 6, { r0: 2.8, r1: 0.8, H: 1.6, mat: '#d9c89a', n: 10 });
    cone(-4.5, 7, { r0: 1.8, r1: 0.6, H: 1, mat: '#6a6660', n: 10 });
    for (const [x, y, c] of [[1, 6, '#7fb0a0'], [2.4, 6.6, '#9cc4b0'], [1.6, 7.6, '#6e9e8a']]) box(x, y, { L: 1, D: 1, H: 0.8, mat: c, shadow: false });
    logs(13, 4, 3, 5);
    for (const x of [-1.5, 0]) box(x, 9, { L: 0.5, D: 0.5, H: 3.2, mat: 'iron', shadow: false });   // blowpipes leant on a rest
    box(-0.7, 9, { L: 2.4, D: 0.5, H: 0.5, z0: 2.6, mat: 'timber', shadow: false });
  } else if (shop === 'chandler') { // a narrow shop with a tall chimney, a lean-to with candle racks, the tallow vat on its fire
    house(dx, dy, { L, D, wall, rise, walls: W });
    chimney(dx + 3, dy - 1.5, wall + rise + 5, 2);
    for (const x of [1, 10]) box(x, 5.5, { L: 0.8, D: 0.8, H: 5.2, mat: 'timber' });
    box(5.5, 5.5, { L: 9.8, D: 0.5, H: 0.5, z0: 4.9, mat: 'timber', shadow: false });
    card(5.5, 5.5, { W: 8.6, H: 4.6, z0: 0.3, key: 'candles', paint: paintCandles });
    box(-6, 6, { L: 3.6, D: 3.6, H: 0.5, mat: 'soot', shadow: false });
    box(-6, 6, { L: 3, D: 3, H: 2.2, mat: 'iron', top: '#e6dcb4' });
    barrel(-10, 4); barrel(-10, 6.4, 1.8);
  }
  return out;
}
// sides of meat hung from the rail: red flesh, white fat, a hook each
function paintCarcass(f, W, H, R = RES) {
  const RED = hex('#9a3a2c'), RED2 = hex('#b44c38'), FAT = hex('#e8dcc4'), HOOK = hex('#3a3632');
  for (let fy = 0; fy < H; fy++) for (let fx = 0; fx < W; fx++) {
    const x = (fx + 0.5) / R, y = (fy + 0.5) / R; let col = CLEAR;
    for (const cx of [1.4, 4.4, 7.6]) {
      const t = (y - 0.5) / 4.8, u = (x - cx) / 0.95, w = t < 0 || t > 1 ? 0 : t < 0.15 ? 0.25 : Math.min(1, 0.45 + t) * (t > 0.85 ? (1 - t) / 0.15 : 1);   // a side: narrow at the hock, broad at the shoulder
      if (y < 0.5 && Math.abs(x - cx) < 0.15) col = HOOK;
      else if (y > 0.5 && w > 0 && Math.abs(u) < w) col = Math.abs(u) > w - 0.25 ? FAT : (vnoise(fx, fy, R * 0.6, cx) > 0.6 ? FAT : u < 0 ? RED2 : RED);
    }
    f(fx, fy, col);
  }
}
paintCarcass.hi = true;
// a furnace mouth or a door lit from within: yellow at the heart, orange to the rim
function paintGlow(f, W, H) {
  const A = hex('#ffe28a'), B = hex('#f5a040'), C = hex('#b8501e');
  for (let fy = 0; fy < H; fy++) for (let fx = 0; fx < W; fx++) {
    const u = (fx + 0.5) / W - 0.5, v = 1 - (fy + 0.5) / H, top = v > 0.75 && Math.abs(u) > 0.5 * Math.sqrt(Math.max(0, 1 - ((v - 0.75) / 0.25) ** 2));
    const d = Math.hypot(u * 1.4, v - 0.3); f(fx, fy, top ? CLEAR : d < 0.25 ? A : d < 0.45 ? B : C);
  }
}
// dipped candles hung by their wicks from a pole, in pairs
function paintCandles(f, W, H, R = RES) {
  const POLE = hex('#7a5a36'), WAX = hex('#efe6c8'), WAXD = hex('#cfc3a0'), WICK = hex('#5a4a38');
  for (let fy = 0; fy < H; fy++) for (let fx = 0; fx < W; fx++) {
    const x = (fx + 0.5) / R, y = (fy + 0.5) / R; let col = CLEAR;
    if (y < 0.4) col = POLE;
    else for (let k = 0; k < 7; k++) { const cx = 0.8 + k * 1.15, len = 3 + (k % 3) * 0.4;
      if (y < 1 && Math.abs(x - cx) < 0.08) col = WICK;
      else if (y >= 1 && y < 1 + len && Math.abs(x - cx) < 0.28 - (y - 1) * 0.02) col = x < cx ? WAX : WAXD; }
    f(fx, fy, col);
  }
}
paintCandles.hi = true;

// The windmill (the farm village's own, and every mill raised): a round whitewashed tower and a boarded red cap.
// Its sails turn on the south face (main.js makeSails), at WINDMILL_TOP - 1.
export const WINDMILL_TOP = 27;
export function windmillTower(x, y) {
  const TOP = WINDMILL_TOP;
  return [{ shape: 'cone', x, y, r0: 8.75, r1: 6.25, H: TOP - 5, mat: 'tower', n: 12, capH: 0 },
    { shape: 'cone', x, y, r0: 7.5, r1: 6.75, H: 5, z0: TOP - 5, mat: '#8c4a30', n: 12, capH: 6, capMat: '#6e3a24' }];
}

// ---- The boats and the dock (iso) ----
// clinker strakes along the outside: each plank lit along its top, its lower edge lapped dark over the next,
// tarred black at the waterline; v runs from the gunwale's highest sweep (top) to the water (bottom)
function paintHullSide(f, W, H) {
  const STR = ['#7a5534', '#6e4c2c', '#76522f'].map(hex), LAP = hex('#3f2b18'), TOP = hex('#93683f'), TAR = hex('#2e2418');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const band = Math.floor(y / 3), k = y % 3;
    let col = STR[band % 3];
    if (k === 0) col = TOP; if (k === 2) col = LAP;
    if (hash(x >> 2, band, 41) < 0.12 && k === 1) col = sh(col, -10);
    if (y >= H - 2) col = TAR;
    f(x, y, col);
  }
}
function paintHullInner(f, W, H) {
  const IN = ['#9a7048', '#8a6440'].map(hex), RIB = hex('#5e4024');
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let col = IN[Math.floor(y / 3) % 2];
    if (y % 3 === 2) col = sh(col, -16);
    if (x % 7 === 0) col = RIB;               // the ribs
    f(x, y, col);
  }
}
function paintHullFloor(f, W, H) {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let col = (y >> 1) % 2 ? hex('#6e4c2c') : hex('#76522f');
    if (y % 4 === 3) col = hex('#5e4024');
    if (x % 14 === 0) col = hex('#5e4024');
    f(x, y, col);
  }
}
// staves with dark joins, two iron hoops
function paintBarrel(f, W, H, R = RES) {
  const sw = Math.round(1.5 * R);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x % sw;
    let col = u === sw - 1 ? hex('#4a301a') : u === 0 ? hex('#a87244') : hex('#8a5a34');
    col = sh(col, (hash(Math.floor(x / sw), y >> 2, 44) - 0.5) * 8);
    const hy = Math.floor(y / R);
    if (hy === 1 || hy === 5) col = y % R === 0 ? hex('#5a5048') : hex('#2e2620');   // iron hoops
    f(x, y, col);
  }
}
paintBarrel.hi = true;
// the dock's deck: boards laid across, lit on one edge, dark gaps, grain, knots and nail heads (as drawDock)
function paintDeck(len) {
  return (f, W, H) => {
    for (let x = 0; x < W; x++) {
      const plank = Math.floor(x / 6), px = x % 6;
      for (let y = 0; y < H; y++) {
        let col = (plank % 2) ? '#8d6a43' : '#9a7549';
        if (px === 0) col = (plank % 2) ? '#9a7752' : '#a6825a';
        if (px === 4) col = '#6e5032';
        if (px === 5) col = '#5e4429';
        else if (hash(plank, y >> 2, len) < 0.12 && px > 0 && px < 4) col = '#7d5d3a';
        if (px === 2 && ((y + plank * 5) % 11 === 0)) col = '#3b2a18';
        if (y < 2 || y >= H - 2) col = y === 0 || y === H - 1 ? '#4f3822' : '#5e4429';
        f(x, y, col);
      }
    }
  };
}
// a crate's side: a dark frame, boards, a lit top edge
function paintCrate(f, W, H, R = RES) {
  const PL = ['#b08a55', '#a8824e', '#b89260'].map(hex), GAP = hex('#5e4226'), FR = hex('#7a5a36'), FRL = hex('#9a7648'), NAIL = hex('#3a3430');
  const pw = Math.max(3, Math.round(R * 1.15)), fw = Math.max(2, Math.round(R * 0.5));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = Math.floor(y / pw), i = y % pw;
    let col = i === pw - 1 ? GAP : i === 0 ? sh(PL[k % 3], 14) : PL[k % 3];
    if (i > 0 && i < pw - 1 && hash(x >> 3, k, 75 + y % 2) < 0.1) col = sh(col, -12);       // the grain
    const edge = x < fw || x >= W - fw;
    if (edge) col = x === 0 ? FRL : x === W - 1 ? sh(FR, -20) : FR;                      // the corner battens
    if (edge && i === Math.floor(pw / 2) && (x === 1 || x === W - 2)) col = NAIL;
    if (y === H - 1) col = sh(GAP, -10);
    f(x, y, col);
  }
}
paintCrate.hi = true;
// How high the dock's deck stands over the water, in art px
export const DOCK_Z = 3;
// The dock on its posts: d is the world's dock ({ x, y, size }), its deck from x - size/2 to x + size/2, 12 wide;
// shore: where the water begins (the land end stands on a stone footing). Crates and barrels stand on the deck.
// dir: 1 the open water lies east (the dock runs out east from its foot on the shore), -1 west (mirrored)
export function dockItems(d, shore, dir = 1) {
  const len = d.size, Z = DOCK_Z, out = [];
  // lx runs along the dock from its land end (0) out to its far end (len); X turns it into a map x either way
  const X = lx => d.x + dir * (lx - len / 2);
  out.push({ shape: 'box', x: d.x, y: d.y, L: len, D: 12, H: 0.9, z0: Z - 0.9, mat: '#5e4429', lid: { key: 'deck' + len, w: len, h: 12, paint: paintDeck(len) } });
  // stringers under the deck's long edges, and a cross beam at its end
  for (const sy of [-5.4, 5.4]) out.push({ shape: 'box', x: d.x, y: d.y + sy, L: len - 1, D: 0.8, H: 0.8, z0: Z - 1.7, mat: '#4f3822', shadow: false });
  // posts: two rows from the shore out to the end, every ~7 px; each with a pale ring where it meets the water
  const land = Math.max(0, Math.min(len - 8, (shore - d.x) * dir + len / 2));
  for (let lx = land + 3; lx <= len - 1; lx += Math.max(6, (len - land - 4) / Math.max(1, Math.round((len - land - 4) / 7)))) {
    for (const sy of [-5.5, 5.5]) {
      const px = X(Math.min(lx, len - 0.8));
      out.push({ shape: 'box', x: px, y: d.y + sy, L: 1.3, D: 1.3, H: Z + 0.3, mat: '#4a3420', shadow: false });
      out.push({ shape: 'box', x: px, y: d.y + sy, L: 2.2, D: 2.2, H: 0.15, mat: '#a9bfc8', shadow: false });
    }
  }
  // the land end: a footing of laid stone under the deck
  if (land > 0) out.push({ shape: 'box', x: X(land / 2 + 0.5), y: d.y, L: land + 1, D: 11, H: Z - 0.9, mat: 'stone', shadow: false });
  // crates and barrels where drawDock paints them (the flat art is mirrored with the dock)
  const crate = (cx, cy) => out.push({ shape: 'box', x: X(cx + 2.5), y: d.y - 7 + cy + 2.5, L: 4.5, D: 4.5, H: 3.5, z0: Z, side: { key: 'crate', w: 4.5, h: 3.5, paint: paintCrate }, lid: { key: 'crateTop', w: 4.5, h: 4.5, paint: paintCrate } });
  const barrel = (cx, cy) => out.push({ shape: 'cone', x: X(cx + 2.5), y: d.y - 7 + cy + 2.5, r0: 2, r1: 1.8, H: 3.2, z0: Z, n: 8, mat: 'barrel' });
  crate(6, 3); crate(11, 5); barrel(18, 3); barrel(len - 10, 6);
  return out;
}

// Family homes by goods tier (Dustin 2026-12-04): today's cottage is tier 3, as it is. Below it the same build made
// poorer: tier 2 unwashed daub with corner posts only, under thatch; tier 1 a low bare mud hut under turf. Above it,
// tier 4: the cottage grown longer and a storey taller, on its stone plinth, under clay tile with a chimney.
// Returns block items about (x, y) turned by rot; tint as cottageKind's.
export const HOUSE_TIERS = ['mud', 'wood', 'wood and stone', 'stone and tile'];
export function houseItems(tier, x, y, rot = 0, tint = 0) {
  if (tier <= 1) return [{ x, y, rot, kind: { L: 12, D: 8, wall: 5, rise: 4, pal: ROOF_TURF, thatch: true, chimney: 'wood', style: 'mud' } }];
  if (tier === 2) return [{ x, y, rot, kind: { L: 13, D: 9, wall: 6, rise: 5, pal: ROOF_THATCH[2], thatch: true, chimney: 'wood', style: 'plain' } }];
  if (tier === 3) return [{ x, y, rot, kind: { ...cottageKind(14, 9, tint, true), chimney: true } }];   // Dustin's cottage, as it is, with a stone chimney
  return [{ x, y, rot, kind: { ...cottageKind(20, 11, tint, false), wall: 15, rise: 7, pal: ROOF_TILE[tint % 3] } }];
}
