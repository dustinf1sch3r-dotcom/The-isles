// Beasts, bandits and their haunts, drawn in code in the headman's style (headman.js): 4 fine px a world px,
// side on, head to the right (facing left is the same art flipped), light from the upper left, a dark rim.
// Beasts and bandits are CW x CH cells with four walk frames; the camp and the den are bigger still cells.
// beastCell(kind, fr) -> { px, w, h } (px: a colour or null per fine px); drawBeasts() -> { kind: atlas canvas }.
import { CW, CH, FOOT, man, pony } from './headman.js';

export const KINDS = ['deer', 'hind', 'fawn', 'boar', 'wolf', 'bear', 'horse', 'bandit1', 'bandit2', 'bandit3', 'camp', 'den'];
export const BIG = { camp: [128, 96], den: [128, 96] };   // still scenery, one frame
export const BIG_FOOT = 88;                                // the ground's row in a big cell
const EDGE = '#3a2a1c';

const sh = (h, a) => { const n = parseInt(h.slice(1), 16), c = v => Math.max(0, Math.min(255, v));
  return '#' + ((c((n >> 16) + a) << 16) | (c((n >> 8 & 255) + a) << 8) | c((n & 255) + a)).toString(16).padStart(6, '0'); };
const mix = (a, b, t) => { const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16), m = s => Math.round((p >> s & 255) * (1 - t) + (q >> s & 255) * t);
  return '#' + ((m(16) << 16) | (m(8) << 8) | m(0)).toString(16).padStart(6, '0'); };

// the headman's painter, for any cell size
function painter(W = CW, H = CH) {
  const px = new Array(W * H).fill(null);
  const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) px[y * W + x] = c; };
  const get = (x, y) => (x >= 0 && y >= 0 && x < W && y < H) ? px[y * W + x] : null;
  const ell = (cx, cy, rx, ry, c) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry; if (u * u + v * v > 1) continue;
    const s = -(u * 0.8 + v * 0.6); set(x, y, s > 0.45 ? sh(c, 18) : s < -0.35 ? sh(c, -24) : c); } };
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
  return { px, W, H, set, get, ell, poly, line };
}

function edge(px, W, H) {
  const out = px.slice();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (px[y * W + x]) continue;
    if ((x > 0 && px[y * W + x - 1]) || (x < W - 1 && px[y * W + x + 1]) || (y > 0 && px[(y - 1) * W + x]) || (y < H - 1 && px[(y + 1) * W + x])) out[y * W + x] = EDGE; }
  return out;
}

// a beast's body as one silhouette (ellipses and polygons), shaded as the pony is: lit where open to the upper
// left, shaded where open to the lower right. coat(x, y) gives the base colour of a body pixel (saddles, rumps).
const inE = (x, y, [cx, cy, rx, ry]) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
const inP = (x, y, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j];
  if ((yi > y + 0.5) !== (yj > y + 0.5) && x + 0.5 < (xj - xi) * (y + 0.5 - yi) / (yj - yi) + xi) c = !c; } return c; };
function body(P, ox, oy, W0, H0, ells, polys, coat, belly = 0) {
  const sil = new Uint8Array(W0 * H0);
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++)
    if (ells.some(e => inE(x, y, e)) || polys.some(p => inP(x, y, p))) sil[y * W0 + x] = 1;
  const at = (x, y) => x >= 0 && y >= 0 && x < W0 && y < H0 && sil[y * W0 + x];
  for (let y = 0; y < H0; y++) for (let x = 0; x < W0; x++) { if (!sil[y * W0 + x]) continue;
    let d = 0; for (let k = 1; k <= 3; k++) if (!at(x - k, y - k)) { d = 4 - k; break; }
    let e = 0; for (let k = 1; k <= 3; k++) if (!at(x + k, y + k)) { e = 4 - k; break; }
    const b = coat(x, y); let c = b;
    if (d >= 2) c = sh(b, 22); else if (d === 1) c = sh(b, 10);
    if (e >= 2) c = sh(b, -30); else if (e === 1 && d === 0) c = sh(b, -14);
    if (belly && y > belly) c = sh(c, -10);
    if ((x * 5 + y * 3) % 13 === 0 && d === 0 && e === 0) c = sh(c, -8);   // a little hair texture
    P.set(ox + x, oy + y, c); }
  return at;
}
// a leg from the hip down: upper, knee or hock, cannon, hoof or paw
function leg(P, ox, oy, hx, hy, len, kneeDx, footDx, w1, w2, col, low, foot, far, hind) {
  const c = far ? sh(col, -34) : col, s = far ? sh(low, -24) : low;
  const kx = hx + kneeDx + (hind ? 1.5 : 0), ky = hy + len * 0.5, fx = hx + footDx, fy = hy + len;
  const seg = (ax, ay, bx, by, w, cc) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2);
    for (let i = 0; i <= n; i++) { const t = i / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      for (let k = 0; k < w; k++) P.set(ox + x + k - (w >> 1), oy + y, k === 0 && !far ? sh(cc, 16) : k === w - 1 ? sh(cc, -18) : cc); } };
  seg(hx, hy, kx, ky, w1, c); seg(kx, ky, fx, fy - 1, w2, s);
  for (let k = -(w2 >> 1) - (foot.w || 0); k <= (w2 >> 1) + (foot.w || 0); k++) P.set(ox + fx + k + (foot.dx || 0), oy + fy, foot.c);
}
const gait = fr => [0, 1, 0, -1][fr];

// ---- the beasts (a box from ox, oy; the feet on the box's last row)
function deer(P, fr, ox, oy, o = {}) {   // red deer stag: slim, light long legs, short upright neck, white throat, short tail, antlers
  const coat = o.coat || '#8e5230', g = gait(fr) * 3, g2 = -g, dark = o.dark || '#7a4426';
  const spot = (x, y) => o.spots && y > 15 && y < 22 && x > 14 && x < 36 && ((Math.floor(x / 2) * 3 + Math.floor(y / 2) * 5) % 7 === 0);
  const L = (hx, hy, kd, fd, far, hind) => leg(P, ox, oy, hx, hy, 18, kd, fd, hind ? 3 : 2, 1, coat, '#5e3820', { c: '#1a120c' }, far, hind);
  L(36, 23, g2 * 0.4, g2, true, false); L(17, 22, g * 0.4, g, true, true);
  body(P, ox, oy, 60, 42, [[26, 19.5, 11, 4.2], [35, 19, 4.8, 5], [17, 18.5, 5.5, 5.2]],
    [[[33, 16], [39, 19], [42, 11], [44, 7], [41, 5], [37, 9]], [[40, 5], [43, 3], [46, 4], [51, 8], [51, 10], [48, 11], [44, 9], [41, 8]]],
    (x, y) => (x < 14 && y > 14 && y < 22) ? '#d8c4a0' : (x > 38 && x < 44 && y > 8 && y < 17 && x + y > 51) ? '#ece4d4' : spot(x, y) ? '#ecdcbc' : (y > 21 && x > 18 && x < 35) ? dark : coat, 22);
  for (let y = 13; y <= 16; y++) { P.set(ox + 11, oy + y, y < 15 ? '#3a2616' : '#e8dcc8'); P.set(ox + 12, oy + y, y < 15 ? '#4a3220' : '#d8ccb4'); }   // short tail, white under
  P.set(ox + 46, oy + 5, '#120a06'); P.set(ox + 51, oy + 9, '#1a100a');   // eye, nose
  P.ell(ox + 40.5, oy + 4, 2.2, 1.1, sh(coat, -10));                       // ear
  if (o.antlers === false) {   // a hind's big upright ears, the far one darker, the inner pale
    P.poly([[ox + 40, oy + 5], [ox + 42.5, oy + 5], [ox + 40.5, oy - 2]], sh(coat, -22));
    P.poly([[ox + 42, oy + 5], [ox + 45, oy + 5], [ox + 44, oy - 2.5]], coat); P.set(ox + 43.5, oy + 2, '#e8d8c0'); P.set(ox + 43.6, oy + 1, '#e8d8c0');
  }
  if (o.antlers !== false) { const A = '#d8c8a4', a = (ax, ay, bx, by) => P.line(ox + ax, oy + ay + 2, ox + bx, oy + by + 2, 1, A);
  a(43, 1, 42, -5); a(42, -5, 40, -11); a(40, -11, 38, -15); a(43, -3, 47, -6); a(41, -8, 45, -12); a(40, -11, 42, -16); a(38, -15, 36, -17);
  a(45, 1, 48, -4); a(48, -4, 50, -9); a(49, -6, 52, -8); a(50, -9, 51, -13); }
  L(33, 23, g * 0.4, g, false, false); L(20, 23, g2 * 0.4, g2, false, true);
}

function boar(P, fr, ox, oy) {   // wild boar: deep wedge front, high ridge of bristles, short legs, tusks
  const coat = '#4a3a2c', g = gait(fr) * 2, g2 = -g;
  const L = (hx, hy, kd, fd, far, hind) => leg(P, ox, oy, hx, hy, 8, kd, fd, 4, 3, coat, '#2a2018', { c: '#140e08' }, far, hind);
  L(35, 18, g2 * 0.3, g2, true, false); L(14, 18, g * 0.3, g, true, true);
  body(P, ox, oy, 56, 30, [[23, 13, 12, 6.5], [32, 12, 8, 8], [14, 13.5, 6, 5.5]],
    [[[36, 6], [43, 10], [49, 14], [50, 17], [44, 19], [36, 18]]],
    (x, y) => (y < 9) ? '#3a2c22' : (x > 43 && y > 14) ? '#5a4636' : coat, 16);
  // the ridge: dark stiff bristles from crown to rump
  for (let x = 10; x < 41; x++) { const t = (x - 10) / 30, top = 13 - Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) * 9.5 + (x > 36 ? (x - 36) * 0.9 : 0);
    const hgt = x % 2 ? 2 : 3; for (let k = 0; k < hgt; k++) P.set(ox + x, oy + top - k, k ? '#1e1610' : '#2a2018'); }
  for (let i = 0; i < 26; i++) { const x = 12 + (i * 7) % 30, y = 9 + (i * 5) % 10; P.set(ox + x, oy + y, '#2e241a'); }   // bristle flecks
  P.ell(ox + 49.5, oy + 17, 1.6, 2, '#7a5a48'); P.set(ox + 50, oy + 17, '#2a1a12');     // snout disc
  P.line(ox + 46, oy + 17, ox + 47, oy + 14, 1, '#ece0c4'); P.set(ox + 47, oy + 13, '#ece0c4'); P.set(ox + 45, oy + 17, '#c8b898');   // tusk
  P.set(ox + 41, oy + 11, '#0e0806'); P.set(ox + 41, oy + 10, '#d8a040');                     // small eye
  P.poly([[36, 4], [39, 3], [39, 8]].map(([x, y]) => [ox + x, oy + y]), '#3a2c22');            // ear
  P.line(ox + 9, oy + 10, ox + 6, oy + 14, 1, '#2a2018'); P.set(ox + 5, oy + 15, '#1a120c');  // thin tail with a tuft
  L(31, 19, g * 0.3, g, false, false); L(17, 19, g2 * 0.3, g2, false, true);
}

function wolf(P, fr, ox, oy) {   // grey wolf: deep chest, slim waist, thick ruff, head carried low, long pointed muzzle
  const coat = '#8a8580', g = gait(fr) * 3, g2 = -g;
  const L = (hx, hy, kd, fd, far, hind, len) => leg(P, ox, oy, hx, hy, len, kd, fd, 3, 2, coat, '#6a6560', { c: '#2a2622', w: 0, dx: 1 }, far, hind);
  L(33, 19, g2 * 0.4, g2, true, false, 11); L(14, 16, g * 0.4, g, true, true, 14);
  for (let i = 0; i < 14; i++) { const t = i / 13, x = 9 - t * 5 + Math.sin(t * 3 + fr) * 0.6, y = 11 + i * 0.9, r = 1.2 + Math.sin(t * Math.PI) * 1.6;
    P.ell(ox + x, oy + y, r, 1.3, t > 0.8 ? '#2e2a26' : '#6e6964'); }
  body(P, ox, oy, 56, 30, [[23, 12.5, 9, 3.4], [33, 14, 6, 6.5], [14, 13, 5, 4.6]],
    [[[29, 8], [36, 6], [41, 9], [43, 17], [37, 21], [31, 17]], [[40, 9], [44, 8], [47, 10], [54, 13.5], [53.5, 15.5], [47, 17], [42, 17]]],
    (x, y) => (y < 11 && x > 11 && x < 30) ? '#55514c' : (x > 46 && y > 13) ? '#c8c0b4' : (x > 34 && x < 43 && y > 8 && y < 21) ? ((x + y) % 3 ? '#a8a29a' : '#948e86') : coat, 16);
  for (let y = 9; y < 21; y += 2) P.set(ox + 33 + (y % 4), oy + y, '#6e6964');   // ruff's long hair
  P.poly([[41, 10], [42, 4], [45, 9]].map(([x, y]) => [ox + x, oy + y]), '#5e5a56');   // pricked ears
  P.poly([[44, 9], [46, 5], [47, 10]].map(([x, y]) => [ox + x, oy + y]), '#6e6a66');
  P.set(ox + 47, oy + 11, '#e0b830'); P.set(ox + 48, oy + 11, '#1a1410');               // yellow eye
  P.set(ox + 54, oy + 14, '#1a1410'); P.set(ox + 54, oy + 13, '#1a1410');               // nose
  P.line(ox + 48, oy + 16, ox + 52, oy + 15.5, 1, '#3a3632');                            // mouth
  L(30, 20, g * 0.4, g, false, false, 11); L(17, 17, g2 * 0.4, g2, false, true, 14);
}

function bear(P, fr, ox, oy) {   // brown bear: heavy, shoulder hump, low head, thick legs, pale claws
  const coat = '#5e3e24', g = gait(fr) * 2.5, g2 = -g;
  const L = (hx, hy, kd, fd, far, hind) => leg(P, ox, oy, hx, hy, 12, kd, fd, 7, 6, coat, '#4a3018', { c: '#2a1a0e', w: 0, dx: 1 }, far, hind);
  L(42, 26, g2 * 0.3, g2, true, false); L(16, 26, g * 0.3, g, true, true);
  body(P, ox, oy, 62, 40, [[29, 20, 17, 10.5], [37, 15, 9, 8.5], [15, 21, 9.5, 9.5]],
    [[[43, 15], [49, 13], [53, 15], [59, 20], [58, 23], [52, 24], [45, 23]]],
    (x, y) => (x > 56 && y > 19) ? '#3e2a18' : (y < 13) ? '#7a5634' : coat, 26);
  for (let i = 0; i < 40; i++) { const x = 8 + (i * 11) % 44, y = 12 + (i * 7) % 16; P.set(ox + x, oy + y, sh(coat, -14)); }   // shaggy flecks
  P.ell(ox + 48, oy + 12.5, 1.8, 1.6, '#4a3018'); P.set(ox + 48, oy + 13, '#2a1a0c');     // round ear
  P.set(ox + 53, oy + 17, '#0e0806');                                                      // small eye
  P.set(ox + 59, oy + 20, '#0e0806'); P.set(ox + 59, oy + 21, '#0e0806');                  // nose
  L(37, 28, g * 0.3, g, false, false); L(21, 28, g2 * 0.3, g2, false, true);
}

// ---- bandits: the headman's figure, hooded and ragged, half their faces in shadow and cloth
const BANDITS = {
  bandit1: { cloak: '#3a352c', tunic: '#4e4434', hose: '#3a3228', mask: '#5a4a38', weapon: 'club' },
  bandit2: { cloak: '#2e3430', tunic: '#5a4a34', hose: '#30302a', mask: '#6a5a44', weapon: 'spear' },
  bandit3: { cloak: '#43302a', tunic: '#4a4030', hose: '#3a3026', mask: '#3a3a34', weapon: 'axe' },
};
const SKIN = '#c99a72';
function bandit(P, B, fr, ox, oy) {
  const { set, ell, poly, line } = P, X = x => ox + x, Y = y => oy + y;
  const sw = [0, 2, 0, -2][fr], by = fr % 2 ? -1 : 0, sx = 27;
  // weapon in the right hand, carried low and forward
  if (B.weapon === 'spear') { line(X(sx), Y(by - 10), X(sx), Y(by + 36), 2, '#6a4a2c'); poly([[X(sx - 1), Y(by - 10)], [X(sx + 2.5), Y(by - 10)], [X(sx + 0.8), Y(by - 16)]], '#9a9c98'); }
  else if (B.weapon === 'club') { line(X(sx), Y(by + 4), X(sx + 1), Y(by + 22), 2, '#7a5634'); ell(X(sx + 1), Y(by + 4), 3, 4.5, '#6a4a2c');
    set(X(sx), Y(by + 2), '#3a2614'); set(X(sx + 2), Y(by + 5), '#3a2614'); set(X(sx - 1), Y(by + 6), '#3a2614'); }
  else { line(X(sx), Y(by + 2), X(sx), Y(by + 24), 2, '#7a5634'); poly([[X(sx + 1), Y(by + 1)], [X(sx + 6), Y(by - 1)], [X(sx + 6), Y(by + 8)], [X(sx + 1), Y(by + 5)]], '#8a8c88');
    line(X(sx + 6), Y(by - 1), X(sx + 6), Y(by + 8), 1, '#c8ccc8'); }
  // legs, bare shins wrapped in rags
  const ly = by + 28;
  line(X(14 - sw), Y(ly), X(14 - sw), Y(ly + 9), 3, B.hose); line(X(20 + sw), Y(ly), X(20 + sw), Y(ly + 9), 3, sh(B.hose, -10));
  for (const [lx, c] of [[14 - sw, '#6a5a44'], [20 + sw, '#5a4a38']]) { set(X(lx), Y(ly + 4), c); set(X(lx + 1), Y(ly + 6), c); set(X(lx + 2), Y(ly + 5), c); }
  for (let k = -1; k <= 1; k++) { set(X(14 - sw + k), Y(ly + 9), '#1e140c'); set(X(21 + sw + k), Y(ly + 9), '#1a120a'); }
  // ragged cloak: torn hem, uneven tails
  const hem = 29;
  poly([[X(10), Y(by + 7)], [X(26), Y(by + 7)], [X(29), Y(by + hem)], [X(7), Y(by + hem)]], B.cloak);
  poly([[X(14), Y(by + 9)], [X(22), Y(by + 9)], [X(22), Y(by + hem - 2)], [X(14), Y(by + hem - 2)]], B.tunic);
  line(X(14), Y(by + 19), X(21), Y(by + 19), 1, '#2a1c10');
  const torn = [2, 0, 3, 1, 0, 4, 1, 2, 0, 3, 1, 0, 2, 4, 0, 1, 3, 0, 2, 1, 0, 3];
  for (let x = 7; x < 29; x++) { const n = torn[(x + fr) % torn.length]; for (let k = 0; k <= n; k++) set(X(x), Y(by + hem + k), k === n ? sh(B.cloak, -30) : sh(B.cloak, -12)); }
  for (let i = 0; i < 6; i++) set(X(9 + i * 3), Y(by + 14 + (i * 5) % 11), sh(B.cloak, 22));   // patches and wear
  set(X(12), Y(by + 22), sh(B.cloak, -32)); set(X(24), Y(by + 17), sh(B.cloak, -32));
  // arms
  const a = -sw * 0.6;
  line(X(10), Y(by + 10), X(9 + a), Y(by + 20), 3, sh(B.cloak, -6)); ell(X(10 + a), Y(by + 21), 1.6, 1.6, SKIN);
  line(X(25), Y(by + 10), X(26), Y(by + 18), 3, sh(B.cloak, -12)); ell(X(sx), Y(by + 18), 1.7, 1.7, SKIN);
  // deep hood, pointed, the face in its shadow, a cloth over mouth and nose
  poly([[X(12), Y(by + 9)], [X(17), Y(by - 5)], [X(19), Y(by - 4)], [X(24), Y(by + 9)]], B.cloak);
  ell(X(18), Y(by + 3), 5, 5.4, B.cloak);
  ell(X(18.5), Y(by + 4.2), 3, 3.3, '#1c140e');
  set(X(17), Y(by + 3), '#b89060'); set(X(20), Y(by + 3), '#b89060');   // eyes catching the light
  set(X(16), Y(by + 3), '#6a4c34'); set(X(21), Y(by + 3), '#6a4c34');
  for (let x = 15; x <= 22; x++) { set(X(x), Y(by + 5), B.mask); set(X(x), Y(by + 6), sh(B.mask, -10)); set(X(x), Y(by + 7), sh(B.mask, x % 2 ? -26 : -16)); }
  set(X(15), Y(by + 8), sh(B.mask, -26)); set(X(21), Y(by + 8), sh(B.mask, -26));
}

// ---- the bandits' camp and the beast's den, still scenery in BIG cells (ground on BIG_FOOT)
function camp(P) {
  const { set, ell, poly, line } = P, G = BIG_FOOT;
  ell(64, G - 1, 60, 6, '#6a5a3a');                               // trodden earth
  for (let i = 0; i < 80; i++) set(8 + (i * 37) % 112, G - 4 + (i * 7) % 8, i % 3 ? '#5a4a2e' : '#7a6a48');
  // the far tent: hides on a ridge pole, sewn in patches
  const tent = (x0, w, h, c, patch) => { const x1 = x0 + w, mx = x0 + w * 0.45;
    poly([[x0, G], [mx, G - h], [x1, G]], c);
    for (let i = 1; i < 5; i++) line(mx, G - h + 2, x0 + w * i / 5, G - 1, 1, sh(c, -18));
    for (let i = 0; i < 4; i++) { const px = x0 + w * (0.2 + i * 0.17), py = G - h * 0.25 - (i % 2) * 6; ell(px, py, 3, 2.5, i % 2 ? patch : sh(c, 18)); }
    for (let i = 0; i < 7; i++) line(x0 + w * (0.1 + i * 0.12), G - (i % 3), x0 + w * (0.1 + i * 0.12) + 1, G + 1, 1, sh(c, -34));   // ragged foot
    line(mx - 3, G - h - 5, mx + 1, G - h + 2, 1, '#5a3c22'); line(mx + 3, G - h - 5, mx - 1, G - h + 2, 1, '#5a3c22');   // crossed poles
    poly([[mx - 4, G], [mx, G - h * 0.42], [mx + 4, G]], '#1a120c');                                                     // the dark flap
    line(mx, G - h * 0.42, mx - 7, G, 1, sh(c, 10)); };
  tent(6, 50, 40, '#8a6e4e', '#6e5638');
  tent(48, 44, 32, '#7a6248', '#9a7e5a');
  // a pole with a pelt hung to dry
  line(104, G - 44, 104, G, 2, '#6a4a2a'); line(97, G - 42, 115, G - 44, 1, '#6a4a2a');
  poly([[98, G - 42], [113, G - 43], [115, G - 30], [110, G - 22], [104, G - 26], [99, G - 22], [96, G - 32]], '#8a5e38');
  line(99, G - 22, 97, G - 18, 1, '#6a4428'); line(110, G - 22, 112, G - 18, 1, '#6a4428'); set(105, G - 36, '#5a3c22'); set(108, G - 30, '#5a3c22');
  // the fire: a ring of stones, logs, flames, a little smoke
  const fx = 86, fy = G - 2;
  for (let i = 0; i < 9; i++) { const a = Math.PI * (i / 8); ell(fx + Math.cos(a) * 8, fy - Math.sin(a) * 2 + 1, 2.2, 1.8, i % 2 ? '#8a8478' : '#76706a'); }
  line(fx - 6, fy - 1, fx + 5, fy - 3, 2, '#4a3018'); line(fx - 5, fy - 3, fx + 6, fy - 1, 2, '#5a3a1e');
  poly([[fx - 5, fy - 2], [fx - 2, fy - 10], [fx, fy - 6], [fx + 2, fy - 13], [fx + 5, fy - 2]], '#d8602a');
  poly([[fx - 3, fy - 2], [fx - 1, fy - 7], [fx + 1, fy - 5], [fx + 2, fy - 9], [fx + 3, fy - 2]], '#f0b040');
  set(fx, fy - 3, '#fff0b0'); set(fx + 1, fy - 4, '#fff0b0');
  for (let i = 0; i < 3; i++) ell(fx + 1 + i * 2, fy - 17 - i * 5, 1.6 + i * 0.5, 1.4, '#8a8682');
  // a pot on three sticks and a spare log heap
  line(fx - 9, fy - 15, fx - 9, fy - 2, 1, '#4a3018');
  for (let i = 0; i < 3; i++) line(22 + i * 2, G + 1 - i * 2, 40 - i, G + 1 - i * 2, 2, i % 2 ? '#6a4a2a' : '#7a5634');
}

function den(P) {
  const { set, ell, line, poly } = P, G = BIG_FOOT;
  ell(64, G - 1, 58, 5, '#5a5034');
  // the mound: heaped boulders under turf, the biggest behind
  const rocks = [[64, G - 26, 34, 24, '#6e6860'], [32, G - 14, 20, 14, '#7a746a'], [96, G - 14, 22, 15, '#646058'], [50, G - 38, 16, 11, '#807a70'],
    [80, G - 36, 15, 12, '#726c64'], [20, G - 6, 10, 6, '#6a645c'], [110, G - 6, 11, 6, '#7a746c']];
  for (const [x, y, rx, ry, c] of rocks) ell(x, y, rx, ry, c);
  // cracks between stones and lichen
  const crack = (pts) => { for (let i = 0; i + 1 < pts.length; i++) line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 1, '#3e3a34'); };
  crack([[40, G - 30], [46, G - 24], [44, G - 16]]); crack([[86, G - 28], [82, G - 20], [88, G - 12]]); crack([[58, G - 46], [62, G - 40]]); crack([[98, G - 24], [104, G - 18]]);
  for (let i = 0; i < 30; i++) { const x = 26 + (i * 29) % 80, y = G - 44 + (i * 13) % 34; if (P.get(x, y)) set(x, y, i % 2 ? '#8a9a5a' : '#9aa86a'); }
  // turf and heather on the top
  for (let x = 38; x < 92; x++) { const t = (x - 64) / 27, y = G - 49 + t * t * 12 + Math.sin(x * 1.3) * 1.2;
    for (let k = 0; k < 3; k++) set(x, y + k, k ? '#4e6a30' : '#6a8a40'); if (x % 5 === 0) set(x, y - 1, '#7a5a7a'); }
  // the mouth: dark, deepening inward, a lip of stone over it
  ell(64, G - 12, 15, 13, '#2a221c'); ell(65, G - 10, 11, 10, '#140e0a'); ell(66, G - 8, 6, 6, '#080504');
  poly([[48, G - 22], [62, G - 28], [80, G - 22], [76, G - 20], [52, G - 19]], '#8a847a');
  for (let x = 50; x < 79; x++) set(x, G, '#3a2e22');
  // bones: a long bone, a rib cage, a skull
  const bone = (ax, ay, bx, by) => { line(ax, ay, bx, by, 1, '#e8e0cc'); ell(ax, ay, 1.4, 1.4, '#e0d8c4'); ell(bx, by, 1.4, 1.4, '#e0d8c4'); };
  bone(36, G - 1, 46, G - 3); bone(84, G - 2, 92, G + 1); bone(98, G - 1, 101, G - 5);
  for (let i = 0; i < 4; i++) line(24 + i * 3, G - 6, 26 + i * 3, G, 1, '#d8d0bc');
  line(23, G - 6, 34, G - 6, 1, '#d0c8b4');
  ell(78, G - 2, 3, 2.4, '#e8e0cc'); set(77, G - 2, '#3a2e22'); set(79, G - 2, '#3a2e22'); line(80, G - 1, 83, G - 1, 1, '#d8d0bc');
}

// a smaller beast: drawn full size into its own cell, then shrunk by s about the feet (nearest pixel), so the shading
// stays the pony's and the rim is laid after, as for every beast
function shrunk(P, s, draw) {
  const Q = painter(); draw(Q); const cx = CW / 2;
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    const c = Q.get(Math.floor(cx + (x + 0.5 - cx) / s), Math.floor(FOOT + (y + 0.5 - FOOT) / s)); if (c) P.set(x, y, c); }
}
const HIND = { coat: '#b07c52', dark: '#966640', antlers: false };   // the hind: paler, no antlers

// ---- cells and atlases
export function beastCell(kind, fr = 0) {
  if (BIG[kind]) { const [W, H] = BIG[kind], P = painter(W, H); (kind === 'camp' ? camp : den)(P); return { px: edge(P.px, W, H), w: W, h: H }; }
  const P = painter();
  if (kind === 'deer') deer(P, fr, 3, FOOT - 41);
  else if (kind === 'hind') shrunk(P, 0.88, Q => deer(Q, fr, 3, FOOT - 41, HIND));
  else if (kind === 'fawn') shrunk(P, 0.6, Q => deer(Q, fr, 3, FOOT - 41, { coat: '#a8683a', dark: '#90582e', antlers: false, spots: 1 }));
  else if (kind === 'boar') boar(P, fr, 4, FOOT - 27);
  else if (kind === 'wolf') wolf(P, fr, 5, FOOT - 31);
  else if (kind === 'bear') bear(P, fr, 1, FOOT - 40);
  else if (kind === 'horse') pony(P, fr, 2, FOOT - 35, true);
  else if (BANDITS[kind]) bandit(P, BANDITS[kind], fr, 14, FOOT - 37);
  return { px: edge(P.px, CW, CH), w: CW, h: CH };
}

// one canvas a kind: four frames across (the big scenery one cell)
export function drawBeasts(doc = document) {
  const out = {};
  for (const k of KINDS) { const n = BIG[k] ? 1 : 4, c0 = beastCell(k, 0), cv = doc.createElement('canvas');
    cv.width = c0.w * n; cv.height = c0.h; const ctx = cv.getContext('2d');
    for (let fr = 0; fr < n; fr++) { const { px, w } = fr ? beastCell(k, fr) : c0;
      for (let i = 0; i < px.length; i++) if (px[i]) { ctx.fillStyle = px[i]; ctx.fillRect(fr * w + i % w, (i / w) | 0, 1, 1); } }
    out[k] = cv; }
  return out;
}
