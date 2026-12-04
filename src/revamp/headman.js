// The headman's look (Dustin 2026-12-04: three looks, the player picks one on the start screen).
// No DOM beyond a canvas: drawHeadman(look) paints an atlas of CW x CH fine px cells (4 fine px a world px,
// as the folk), rows: walking toward the view (front), walking away (back), mounted front, mounted back;
// four frames a row. Facing left is the same art flipped. A dark edge keeps him readable zoomed out.
export const LOOKS = {
  a: { name: 'The chieftain', line: 'Fur mantle, red cloak and spear.', cloak: '#7a2418', tunic: '#6b5536', belt: '#3a2614', hose: '#5a4a34',
    mantle: '#8a7458', hair: '#3a2818', beard: '#4a3420', weapon: 'spear', band: '#c9a23a' },
  b: { name: 'The wanderer', line: 'Hooded wool cloak and carved staff.', cloak: '#3e5560', tunic: '#7a6a4a', belt: '#3a2614', hose: '#4a4034',
    hood: 1, weapon: 'staff' },
  c: { name: 'The elder', line: 'Hide cape, bronze torc and antler staff.', cloak: '#8a6a48', tunic: '#5a6a3a', belt: '#2a1c10', hose: '#5a4a34',
    hair: '#cfc8bc', beard: '#d8d2c6', torc: 1, weapon: 'antler' },
};
export const LOOK_KEYS = ['a', 'b', 'c'];
export const CW = 64, CH = 76;           // a cell, fine px
export const FOOT = 70;                  // the feet's row in a cell
const SKIN = '#c99a72', EDGE = '#3a2a1c';

const sh = (h, a) => { const n = parseInt(h.slice(1), 16), c = v => Math.max(0, Math.min(255, v));
  return '#' + ((c((n >> 16) + a) << 16) | (c((n >> 8 & 255) + a) << 8) | c((n & 255) + a)).toString(16).padStart(6, '0'); };

function painter() {
  const px = new Array(CW * CH).fill(null);
  const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < CW && y < CH) px[y * CW + x] = c; };
  const ell = (cx, cy, rx, ry, c) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry; if (u * u + v * v > 1) continue;
    const s = -(u * 0.8 + v * 0.6); set(x, y, s > 0.45 ? sh(c, 18) : s < -0.35 ? sh(c, -24) : c); } };
  // a filled shape, lit on its left, shaded on its right, with a few fold lines
  const poly = (pts, c) => { let y0 = 1e9, y1 = -1e9; for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.floor(y0); y <= y1; y++) { const xs = [];
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= y + 0.5) !== (b[1] <= y + 0.5)) xs.push(a[0] + (y + 0.5 - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k] - 0.5); x < xs[k + 1] - 0.5; x++) {
        const t = (x - xs[k]) / (xs[k + 1] - xs[k] + 0.01);
        set(x, y, t < 0.22 ? sh(c, 16) : t > 0.72 ? sh(c, -26) : (x * 3 + y) % 11 === 0 ? sh(c, -10) : c); } } };
  const line = (ax, ay, bx, by, w, c) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
    for (let i = 0; i <= n; i++) { const t = i / n; for (let k = 0; k < w; k++) set(ax + (bx - ax) * t + k, ay + (by - ay) * t, k ? sh(c, -20) : c); } };
  return { px, set, ell, poly, line };
}

// the man: ox, oy the cell px of his body's left-top; fr the walk frame; seated on a pony
export function man(P, L, back, fr, seated, ox, oy) {
  const { set, ell, poly, line } = P;
  const X = x => ox + x, Y = y => oy + y;
  const sw = seated ? 0 : [0, 2, 0, -2][fr], by = seated ? 0 : (fr % 2 ? -1 : 0);
  const sx = back ? 8 : 27;
  // staff or spear, behind him in his right hand
  { const top = by - 8, bot = seated ? by + 30 : by + 38;
    if (L.weapon === 'spear') { line(X(sx), Y(top), X(sx), Y(bot), 2, '#7a5634'); poly([[X(sx - 1), Y(top)], [X(sx + 2.5), Y(top)], [X(sx + 0.8), Y(top - 7)]], '#c8ccd0'); }
    else if (L.weapon === 'staff') { line(X(sx), Y(top - 2), X(sx), Y(bot), 2, '#6a4a2a'); ell(X(sx + 1), Y(top - 3), 2.4, 2.6, '#5a3c22'); line(X(sx), Y(top + 3), X(sx + 1), Y(top + 3), 2, '#9a7a4a'); }
    else { line(X(sx), Y(top), X(sx), Y(bot), 2, '#8a6a44'); line(X(sx + 1), Y(top), X(sx - 3), Y(top - 5), 1, '#e0d4b8');
      line(X(sx + 1), Y(top), X(sx + 5), Y(top - 5), 1, '#e0d4b8'); line(X(sx - 1), Y(top - 3), X(sx - 4), Y(top - 3), 1, '#e0d4b8'); } }
  // legs: walking, or astride (one leg down the pony's near side)
  if (!seated) { const ly = by + 28;
    line(X(14 - sw), Y(ly), X(14 - sw), Y(ly + 9), 3, L.hose); line(X(20 + sw), Y(ly), X(20 + sw), Y(ly + 9), 3, sh(L.hose, -10));
    for (let k = -1; k <= 1; k++) { set(X(14 - sw + k), Y(ly + 9), '#2a1c10'); set(X(21 + sw + k), Y(ly + 9), '#22160c'); } }
  else { line(X(17), Y(22), X(22), Y(29), 3, L.hose); line(X(22), Y(29), X(21), Y(35), 3, sh(L.hose, -8)); for (let k = 0; k < 4; k++) set(X(20 + k), Y(36), '#2a1c10'); }
  // cloak
  const hem = seated ? 25 : 29;
  poly([[X(11), Y(by + 8)], [X(25), Y(by + 8)], [X(28), Y(by + hem)], [X(8), Y(by + hem)]], L.cloak);
  if (!back) { poly([[X(14), Y(by + 9)], [X(22), Y(by + 9)], [X(22), Y(by + hem - 1)], [X(14), Y(by + hem - 1)]], L.tunic);
    line(X(14), Y(by + 19), X(21), Y(by + 19), 1, L.belt); set(X(17), Y(by + 19), '#c9a23a'); set(X(18), Y(by + 19), '#c9a23a'); }
  for (let x = 8; x < 29; x += 2) set(X(x), Y(by + hem), sh(L.cloak, -30));
  // arms: the left swings as he walks, the right holds the shaft
  if (!back) { const a = seated ? 0 : -sw * 0.6;
    line(X(10), Y(by + 10), X(9 + a), Y(by + 20), 3, sh(L.cloak, -6)); ell(X(10 + a), Y(by + 21), 1.6, 1.6, SKIN);
    line(X(25), Y(by + 10), X(26), Y(by + 18), 3, sh(L.cloak, -12)); ell(X(sx), Y(by + 18), 1.7, 1.7, SKIN); }
  else ell(X(sx + 1), Y(by + 18), 1.7, 1.7, SKIN);
  // fur mantle
  if (L.mantle) { ell(X(18), Y(by + 9), 10, 4.5, L.mantle); for (let i = 0; i < 10; i++) set(X(9 + i * 2), Y(by + 12 + (i % 2)), sh(L.mantle, -28)); }
  // head
  ell(X(18), Y(by + 3), 4.5, 5, L.hood ? L.cloak : SKIN);
  if (L.hood) { if (!back) { ell(X(18.5), Y(by + 4), 3, 3.6, SKIN); set(X(17), Y(by + 3), '#2a1a10'); set(X(20), Y(by + 3), '#2a1a10'); line(X(16), Y(by + 7), X(20), Y(by + 7), 1, '#8a7a68'); } }
  else if (back) ell(X(18), Y(by + 2), 4.6, 4.4, L.hair);
  else { ell(X(18), Y(by), 4.8, 2.4, L.hair); set(X(16), Y(by + 3), '#2a1a10'); set(X(20), Y(by + 3), '#2a1a10'); set(X(18), Y(by + 4), sh(SKIN, -24));
    if (L.beard) ell(X(18), Y(by + 7), 3.2, 2.4, L.beard); }
  if (L.torc && !back) line(X(14), Y(by + 9), X(22), Y(by + 9), 1, '#d0a040');
  if (L.band) line(X(13.5), Y(by + 1), X(22.5), Y(by + 1), 1, L.band);
}

// a small hill pony, side on, head to the right, lit from the west: one silhouette of barrel, chest, haunch,
// arched neck and tapered head, shaded by how far a pixel lies inside its edge toward the light; legs with knees,
// hocks and hooves, the far pair darker; a black mane and a long tail. fr: the walk, legs in diagonal pairs.
export const PONY = { coat: '#86562e', dark: '#2a1d15', sock: '#2e2118', muzzle: '#4a3020', hoof: '#1a120c', cloth: '#7a3a20', trim: '#c9a23a' };
export function pony(P, fr, ox, oy, bare) {
  const { set } = P, C = PONY;
  const W0 = 60, H0 = 44, sil = new Uint8Array(W0 * H0);
  const inE = (x, y, cx, cy, rx, ry) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
  const inP = (x, y, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y + 0.5) !== (yj > y + 0.5) && x + 0.5 < (xj - xi) * (y + 0.5 - yi) / (yj - yi) + xi) c = !c; } return c; };
  const neck = [[38, 18], [44, 22], [49, 14], [52, 8], [49, 4], [45, 5], [40, 10]];
  const head = [[48, 4], [51, 2], [54, 4], [59, 11], [59, 14], [56, 15], [52, 12], [49, 9]];
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++)
    if (inE(x, y, 28, 20, 14, 7.5) || inE(x, y, 39, 19.5, 6.5, 7.5) || inE(x, y, 17, 18.5, 7.5, 7.5) || inP(x, y, neck) || inP(x, y, head)) sil[y * W0 + x] = 1;
  const at = (x, y) => x >= 0 && y >= 0 && x < W0 && y < H0 && sil[y * W0 + x];
  const leg = (hx, hy, kneeDx, footDx, far, hind) => {   // from the body down: upper leg, joint, cannon, hoof
    const c = far ? sh(C.coat, -34) : C.coat, s = far ? sh(C.sock, -10) : C.sock;
    const kx = hx + kneeDx + (hind ? 1.5 : 0), ky = hy + 8, fx = hx + footDx, fy = hy + 16;
    const seg = (ax, ay, bx, by, w, col, lit) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
      for (let i = 0; i <= n; i++) { const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
        for (let k = 0; k < w; k++) set(ox + x + k - (w >> 1), oy + y, k === 0 && lit ? sh(col, 16) : k === w - 1 ? sh(col, -18) : col); } };
    seg(hx, hy, kx, ky, hind ? 4 : 3, c, !far); seg(kx, ky, fx, fy - 1, 2, s, !far);
    for (let k = -1; k <= 1; k++) set(ox + fx + k, oy + fy, C.hoof);
  };
  const g = [0, 1, 0, -1][fr] * 3, g2 = -g;
  // far legs first (darker), then the body, then the near legs
  leg(41, 24, g2 * 0.4, g2, true, false); leg(17, 23, g * 0.4, g, true, true);
  // tail, behind the haunch
  for (let i = 0; i < 18; i++) { const t = i / 17, x = 10 - t * 3 + Math.sin(t * 3 + fr) * 0.8, y = 15 + i;
    set(ox + x, oy + y, C.dark); set(ox + x + 1, oy + y, sh(C.dark, 10)); if (t > 0.3) set(ox + x - 1, oy + y, sh(C.dark, -8)); }
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) { if (!sil[y * W0 + x]) continue;
    // light from the upper left: an edge pixel open to the light is lit, open away from it shaded; the belly darker
    let d = 0; for (let k = 1; k <= 3; k++) { if (!at(x - k, y - k)) { d = 4 - k; break; } }
    let e = 0; for (let k = 1; k <= 3; k++) { if (!at(x + k, y + k)) { e = 4 - k; break; } }
    let c = C.coat; if (d >= 2) c = sh(C.coat, 22); else if (d === 1) c = sh(C.coat, 10);
    if (e >= 2) c = sh(C.coat, -30); else if (e === 1 && d === 0) c = sh(C.coat, -14);
    if (y > 23 && x > 12 && x < 45) c = sh(c, -10);
    if (x >= 55 && y >= 10) c = C.muzzle;
    set(ox + x, oy + y, c); }
  set(ox + 53, oy + 6, '#120a06'); set(ox + 54, oy + 6, '#120a06'); set(ox + 58, oy + 12, '#140c08');   // eye, nostril
  set(ox + 49, oy + 1, C.dark); set(ox + 49, oy + 2, sh(C.coat, -20)); set(ox + 50, oy + 0, C.dark);     // ear
  for (let i = 0; i < 14; i++) { const x = 40.5 + i * 0.75, y = 9 - i * 0.55 + (i < 3 ? 1 : 0);              // mane along the crest
    set(ox + x, oy + y, C.dark); set(ox + x - 1, oy + y + 1, sh(C.dark, 8)); if (i % 3 === 0) set(ox + x - 2, oy + y + 2, C.dark); }
  leg(37, 25, g * 0.4, g, false, false); leg(21, 24, g2 * 0.4, g2, false, true);
  if (bare) return;
  // saddle cloth and girth
  for (let y = 12; y <= 19; y++) for (let x = 23; x <= 34; x++) { if (!sil[y * W0 + x]) continue;
    set(ox + x, oy + y, y === 19 || x === 23 || x === 34 ? C.trim : x < 26 ? sh(C.cloth, 14) : x > 31 ? sh(C.cloth, -16) : C.cloth); }
  for (let y = 20; y <= 26; y++) set(ox + 30, oy + y, '#3a2614');
  for (let i = 0; i < 7; i++) set(ox + 52 + i * 0.4, oy + 9 + i * 0.5, '#3a2614');   // bridle
}

function edge(px) {   // a dark rim round the whole figure
  const out = px.slice();
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { if (px[y * CW + x]) continue;
    if ((x > 0 && px[y * CW + x - 1]) || (x < CW - 1 && px[y * CW + x + 1]) || (y > 0 && px[(y - 1) * CW + x]) || (y < CH - 1 && px[(y + 1) * CW + x])) out[y * CW + x] = EDGE; }
  return out;
}

export function headmanCell(look, row, fr) {
  const L = LOOKS[look] || LOOKS.a, P = painter(), back = row % 2 === 1;
  if (row < 2) man(P, L, back, fr, false, 14, FOOT - 37);
  else { pony(P, fr, 2, FOOT - 35); man(P, L, back, 0, true, 12, FOOT - 35 - 15 + (fr % 2 ? 1 : 0)); }
  return edge(P.px);
}

// the whole atlas: 4 frames across, 4 rows down
export function drawHeadman(look) {
  const cv = document.createElement('canvas'); cv.width = CW * 4; cv.height = CH * 4;
  const ctx = cv.getContext('2d');
  for (let row = 0; row < 4; row++) for (let fr = 0; fr < 4; fr++) {
    const px = headmanCell(look, row, fr);
    for (let i = 0; i < px.length; i++) if (px[i]) { ctx.fillStyle = px[i]; ctx.fillRect(fr * CW + i % CW, row * CH + ((i / CW) | 0), 1, 1); }
  }
  return cv;
}
