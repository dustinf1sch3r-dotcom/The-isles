// The villagers, drawn at full fine size in the headman's manner (Dustin 2026-12-05): 4 fine px a world px,
// lit from the west (left), shaded on the right, a dark rim round each figure. No DOM: villagerCell() returns
// a CW x CH array of hex colours (null where empty). Grown folk stand a head shorter than the headman.
// Facings: 'front' (toward the view), 'back', 'side' (facing right; left is the same art flipped).
// Work poses are side on. Loads: sheaf, logs, stone, fish, yoke, bale, hides, pack.
export const VCW = 40, VCH = 48, VFOOT = 44;
const EDGE = '#3a2a1c';
const sh = (h, a) => { const n = parseInt(h.slice(1), 16), c = v => Math.max(0, Math.min(255, v));
  return '#' + ((c((n >> 16) + a) << 16) | (c((n >> 8 & 255) + a) << 8) | c((n & 255) + a)).toString(16).padStart(6, '0'); };

export const SKINS = ['#c99a72', '#b88660', '#d2a882', '#a87a56'];
export const HAIRS = ['#3a2818', '#5a3a20', '#7a5a34', '#2a1c12', '#8a6a3a', '#4a3424'];
// dress by profession: tunic, trim/belt, hose, and what sits on the head
export const OUTFITS = {
  farmer: { name: 'Farmer', tunic: '#9a8a64', belt: '#4a3420', hose: '#5a4a34', hat: 'straw' },
  herder: { name: 'Herder', tunic: '#6a5a44', belt: '#3a2614', hose: '#4a4034', cloak: '#5a5048', hood: 1 },
  woodcutter: { name: 'Woodcutter', tunic: '#4f5a38', belt: '#3a2614', hose: '#4a4034', hood: 1, hoodC: '#5a6a3c' },
  quarryman: { name: 'Quarryman', tunic: '#7a6e5e', belt: '#3a2614', hose: '#4a4034', cap: '#5a5048' },
  smith: { name: 'Smith', tunic: '#4a3e34', belt: '#2a1c10', hose: '#3a3028', apron: '#6a4a2a' },
  weaver: { name: 'Weaver', tunic: '#4a5e7a', belt: '#3a2614', hose: '#4a4034', cap: '#8a3a2a' },
  fisher: { name: 'Fisher', tunic: '#5a5a4a', belt: '#2a2014', hose: '#3a3a30', hood: 1, hoodC: '#6a5a3a' },
  baker: { name: 'Baker', tunic: '#b8a888', belt: '#6a5a44', hose: '#5a4a34', apron: '#d8ccb0', cap: '#d8ccb0' },
  trader: { name: 'Trader', tunic: '#7a3a28', belt: '#3a2614', hose: '#4a3a2c', cloak: '#5a4a34', cap: '#4a3a2a' },
  builder: { name: 'Builder', tunic: '#8a5a38', belt: '#3a2614', hose: '#4a4034', cap: '#6a5a44' },
  priest: { name: 'Priest', tunic: '#d4ccb8', belt: '#8a6a3a', hose: '#d4ccb8', robe: 1, hood: 1, hoodC: '#c4bca8' },
  hunter: { name: 'Hunter (band)', tunic: '#8a6a48', belt: '#4a3420', hose: '#8a6a48', hide: 1, bare: 1 },
};
export const DRESSES = ['#7a3a2a', '#4a5a6e', '#6a6a3a', '#8a6a4a', '#5a3e4e'];

function painter() {
  const px = new Array(VCW * VCH).fill(null);
  const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (c && x >= 0 && y >= 0 && x < VCW && y < VCH) px[y * VCW + x] = c; };
  const ell = (cx, cy, rx, ry, c) => { for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
    const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry; if (u * u + v * v > 1) continue;
    const s = -(u * 0.8 + v * 0.6); set(x, y, s > 0.45 ? sh(c, 18) : s < -0.35 ? sh(c, -24) : c); } };
  const poly = (pts, c, folds = true) => { let y0 = 1e9, y1 = -1e9; for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.floor(y0); y <= y1; y++) { const xs = [];
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= y + 0.5) !== (b[1] <= y + 0.5)) xs.push(a[0] + (y + 0.5 - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k] - 0.5); x < xs[k + 1] - 0.5; x++) {
        const t = (x - xs[k]) / (xs[k + 1] - xs[k] + 0.01);
        set(x, y, t < 0.24 ? sh(c, 16) : t > 0.7 ? sh(c, -26) : folds && (x * 3 + y) % 11 === 0 ? sh(c, -10) : c); } } };
  // a limb or a shaft: lit on the side toward the upper left
  const limb = (ax, ay, bx, by, w, c) => {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1, L = Math.sqrt(L2);
    let nx = -dy / L, ny = dx / L; if (nx + ny > 0) { nx = -nx; ny = -ny; }
    const r = w / 2;
    for (let y = Math.floor(Math.min(ay, by) - r - 1); y <= Math.ceil(Math.max(ay, by) + r + 1); y++)
      for (let x = Math.floor(Math.min(ax, bx) - r - 1); x <= Math.ceil(Math.max(ax, bx) + r + 1); x++) {
        const qx = x + 0.5 - ax, qy = y + 0.5 - ay, u = Math.max(0, Math.min(1, (qx * dx + qy * dy) / L2));
        const ex = qx - dx * u, ey = qy - dy * u; if (ex * ex + ey * ey > r * r) continue;
        const s = (ex * nx + ey * ny) / r; set(x, y, s > 0.4 ? sh(c, 16) : s < -0.3 ? sh(c, -22) : c); } };
  return { px, set, ell, poly, limb };
}

// where the work poses put the body and hands (side on, facing right; x from the body's middle, y in cell px).
// lean/drop move the upper body; h0 the far hand, h1 the near; t [kind, grip, end]
const WORK = {
  hoe: [{ lean: 1, h0: [3, 24], h1: [5, 23], t: ['hoe', [1, 27], [8, 12]] }, { lean: 2, h0: [5, 26], h1: [7, 26], t: ['hoe', [2, 28], [14, 22]] },
    { lean: 3, drop: 1, h0: [6, 30], h1: [8, 31], t: ['hoe', [3, 28], [12, 43]] }, { lean: 3, drop: 1, h0: [5, 31], h1: [7, 32], t: ['hoe', [2, 29], [9, 43]] }],
  reap: [{ lean: 5, drop: 3, h0: [8, 36], h1: [6, 33], t: ['sickle', [6, 33], [9, 36]] }, { lean: 5, drop: 3, h0: [10, 37], h1: [8, 34], t: ['sickle', [8, 34], [12, 37]] },
    { lean: 5, drop: 3, h0: [9, 38], h1: [5, 35], t: ['sickle', [5, 35], [7, 39]] }, { lean: 4, drop: 2, h0: [7, 35], h1: [4, 33], t: ['sickle', [4, 33], [7, 34]] }],
  axe: [{ h0: [-3, 21], h1: [-2, 22], t: ['axe', [-1, 24], [-7, 13]] }, { h0: [1, 16], h1: [2, 17], t: ['axe', [0, 19], [4, 9]] },
    { lean: 1, h0: [7, 26], h1: [8, 26], t: ['axe', [4, 26], [14, 27]] }, { lean: 1, h0: [6, 25], h1: [7, 25], t: ['axe', [3, 26], [12, 22]] }],
  pick: [{ h0: [0, 17], h1: [1, 18], t: ['pick', [2, 21], [-3, 10]] }, { h0: [3, 16], h1: [4, 17], t: ['pick', [1, 20], [8, 9]] },
    { lean: 3, drop: 1, h0: [6, 30], h1: [7, 31], t: ['pick', [3, 27], [10, 42]] }, { lean: 2, drop: 1, h0: [5, 28], h1: [6, 29], t: ['pick', [2, 26], [9, 37]] }],
  hammer: [{ lean: 1, h0: [7, 31], h1: [4, 16], t: ['hammer', [4, 19], [5, 11]] }, { lean: 1, h0: [7, 31], h1: [7, 21], t: ['hammer', [5, 23], [11, 18]] },
    { lean: 2, h0: [7, 31], h1: [8, 29], t: ['hammer', [6, 28], [12, 32]] }, { lean: 1, h0: [7, 31], h1: [7, 26], t: ['hammer', [5, 26], [11, 27]] }],
  scrape: [0, 2, 4, 2].map(d => ({ lean: 3, drop: 1, h0: [7 + d, 31], h1: [9 + d, 31], t: ['scraper', [6 + d, 31], [12 + d, 31]] })),
  loom: [0, 2, 0, -1].map(d => ({ h0: [7, 24 + d], h1: [8, 22 - d], t: ['shuttle', [7, 24 + d], [10, 24 + d]] })),
  row: [0, 3, 6, 3].map(d => ({ sit: 8, lean: 2 - d / 2, h0: [8 - d, 31], h1: [9 - d, 32], t: ['oar', [10 - d, 30], [-8 + d, 46]] })),
};

const TOOL_C = { handle: '#7a5634', metal: '#9aa0a4', metalD: '#5a6064' };
function tool(P, kind, a, b) {
  const { set, limb } = P;
  const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
  let qx = -uy, qy = ux; if (qy < 0 || (Math.abs(qy) < 0.3 && qx < 0)) { qx = -qx; qy = -qy; }
  const at = (s, t, c) => set(b[0] + ux * s + qx * t, b[1] + uy * s + qy * t, c);
  if (kind === 'shuttle') { limb(a[0], a[1], b[0], b[1], 2, '#a07a4a'); return; }
  if (kind === 'scraper') { limb(a[0], a[1], b[0], b[1], 2, TOOL_C.metal); return; }
  if (kind === 'oar') { limb(a[0] - ux * 3, a[1] - uy * 3, b[0], b[1], 2, '#8a6a44'); for (let s = -5; s <= 0; s++) for (let t = -1; t <= 1; t++) at(s, t, t < 0 ? '#9a7a50' : t > 0 ? '#5a4430' : '#7a5c3c'); return; }
  if (kind === 'sickle') { limb(a[0], a[1], a[0] + ux * 2, a[1] + uy * 2, 2, TOOL_C.handle);
    for (let i = 0; i <= 8; i++) { const ang = i / 8 * Math.PI * 1.1; set(a[0] + ux * 2 + Math.cos(ang) * 3.5 * ux * 1 - Math.sin(ang) * 3.5 * qx, a[1] + uy * 2 + Math.cos(ang) * 3.5 * uy - Math.sin(ang) * 3.5 * qy, i < 4 ? '#c0c6ca' : TOOL_C.metal); } return; }
  limb(a[0] - ux * 2, a[1] - uy * 2, b[0], b[1], 2, TOOL_C.handle);
  if (kind === 'hoe') for (let t = 0; t <= 4; t++) { at(0, t, TOOL_C.metal); at(-1, t, TOOL_C.metalD); }
  if (kind === 'axe') for (let s = -3; s <= 0; s++) for (let t = 0; t <= 3 + (s < -1 ? 1 : 0); t++) at(s, t, t > 2 ? '#c0c6ca' : s === 0 ? TOOL_C.metalD : TOOL_C.metal);
  if (kind === 'pick') for (let t = -4; t <= 4; t++) { at(0, t, Math.abs(t) > 2 ? '#c0c6ca' : TOOL_C.metal); at(-1, t, Math.abs(t) < 2 ? TOOL_C.metalD : null); }
  if (kind === 'hammer') for (let s = -2; s <= 0; s++) for (let t = -2; t <= 2; t++) at(s, t, t < 0 ? '#7a8084' : TOOL_C.metalD);
}

// loads: drawn behind the body ('back' layer) or in front, by facing
function load(P, kind, face, x, y, layer) {
  const { set, ell, poly, limb } = P;
  const B = face === 'back', S = face === 'side';
  if (kind === 'sheaf') { // a bound sheaf over the shoulder, ears behind
    if (layer !== (B ? 'front' : 'back') && !S) return; if (S && layer !== 'back') return;
    const [ax, ay, bx, by] = S ? [x - 10, y + 12, x + 4, y - 1] : [x - 9, y + 2, x + 10, y - 2];
    for (let k = -2; k <= 2; k++) limb(ax, ay + k, bx, by + k, 1.4, k < 0 ? '#e0c068' : k > 0 ? '#a8843a' : '#c8a450');
    limb((ax + bx) / 2 - 0.5, (ay + by) / 2 - 3, (ax + bx) / 2 + 0.5, (ay + by) / 2 + 3, 1.2, '#7a5a2a');
    for (let i = 0; i < 4; i++) set(ax - 1 + (i % 2), ay - 2 + i, '#e8cc78');
  }
  if (kind === 'logs') { if (layer !== 'front') return;
    if (S) { for (const dy of [0, 3]) { limb(x - 10, y + 1 + dy, x + 9, y - 1 + dy, 3.2, '#7a5634'); ell(x + 9.5, y - 1 + dy, 1.8, 1.8, '#c8a070'); set(x + 9.5, y - 1 + dy, '#8a6a44'); } }
    else for (const [ox, oy] of [[-5, 0], [-2, -1], [-3.5, -3.5]]) { ell(x + ox + (B ? 9 : 0), y + oy, 2.1, 2.1, B ? '#6a4a2c' : '#c8a070'); if (!B) set(x + ox, y + oy, '#8a6a44'); } }
  if (kind === 'stone') { if (layer !== (B ? 'back' : 'front')) return;
    const cx = S ? x + 6 : x, cy = y + 9;
    poly([[cx - 4, cy - 3], [cx + 3, cy - 4], [cx + 5, cy + 2], [cx - 3, cy + 3]], '#8a8680', false); set(cx - 1, cy - 1, '#a8a49c'); set(cx + 2, cy + 1, '#6a6660'); }
  if (kind === 'fish' || kind === 'bale' || kind === 'pack' || kind === 'hides') { // on the back
    const front = B ? 'front' : 'back'; if (layer !== front) return;
    const cx = S ? x - 6 : x, cy = y + 7;
    if (kind === 'fish') { poly([[cx - 5, cy - 4], [cx + 5, cy - 4], [cx + 4, cy + 6], [cx - 4, cy + 6]], '#9a7a4a', false);
      for (let yy = cy - 3; yy < cy + 6; yy += 2) for (let xx = cx - 4; xx <= cx + 4; xx += 2) set(xx + (yy % 4 ? 1 : 0), yy, '#6a5030');
      for (const [fx, c] of [[-2, '#a8b4b8'], [1, '#8a9aa0'], [3, '#b8c4c8']]) { set(cx + fx, cy - 5, c); set(cx + fx - 1, cy - 6, c); set(cx + fx + 1, cy - 6, c); } }
    if (kind === 'bale') { ell(cx, cy, 6, 5, '#d8ccb0'); for (let i = 0; i < 6; i++) set(cx - 4 + i * 1.6, cy - 2 + (i % 2) * 3, '#b8ac90'); limb(cx - 6, cy, cx + 6, cy, 1, '#6a4a2a'); }
    if (kind === 'pack') { poly([[cx - 5, cy - 5], [cx + 5, cy - 5], [cx + 5, cy + 5], [cx - 5, cy + 5]], '#7a5a3a', false); limb(cx - 5, cy - 1, cx + 5, cy - 1, 1, '#4a3420'); limb(cx, cy - 5, cx, cy + 5, 1, '#4a3420'); }
    if (kind === 'hides') { poly([[cx - 6, cy - 4], [cx + 6, cy - 5], [cx + 5, cy + 4], [cx - 5, cy + 5]], '#8a6040', false); limb(cx - 6, cy - 1, cx + 5, cy - 2, 1, '#6a4428'); set(cx - 6, cy + 5, '#8a6040'); set(cx + 6, cy - 6, '#8a6040'); }
  }
  if (kind === 'yoke') { // a pole across the shoulders, a pail at each end
    const ends = S ? [[x - 9, y + 1], [x + 9, y + 1]] : [[x - 11, y + 1], [x + 11, y + 1]];
    if (layer === 'back' && S) { const [ex, ey] = ends[0]; limb(ex, ey + 1, ex, ey + 9, 1, '#5a4430'); poly([[ex - 3, ey + 9], [ex + 3, ey + 9], [ex + 2.5, ey + 15], [ex - 2.5, ey + 15]], '#7a5a3a', false); }
    if (layer !== 'front') return;
    limb(ends[0][0], ends[0][1], ends[1][0], ends[1][1], 2, '#8a6a44');
    for (const [ex, ey] of S ? [ends[1]] : ends) { limb(ex, ey + 1, ex, ey + 9, 1, '#5a4430'); poly([[ex - 3, ey + 9], [ex + 3, ey + 9], [ex + 2.5, ey + 15], [ex - 2.5, ey + 15]], '#7a5a3a', false);
      limb(ex - 3, ey + 11, ex + 3, ey + 11, 1, '#4a3420'); set(ex - 1, ey + 9, '#6a8a9a'); set(ex, ey + 9, '#7a9aaa'); }
  }
}

// one figure. o: { kind 'man'|'woman'|'child'|'elder', outfit, dress, skin, hair, face, pose, fr, load }
export function villagerCell(o) {
  const P = painter(), { set, ell, poly, limb } = P;
  const O = o.O || OUTFITS[o.outfit] || OUTFITS.farmer, skin = SKINS[o.skin || 0], hair = o.kind === 'elder' ? '#c8c0b4' : o.hairC || HAIRS[o.hair || 0];
  const spear = O.spear || o.outfit === 'hunter', crook = o.outfit === 'herder';
  const woman = o.kind === 'woman', child = o.kind === 'child', elder = o.kind === 'elder';
  const pose = o.pose || 'walk', fr = o.fr || 0, W = WORK[pose] && WORK[pose][fr];
  const face = W ? 'side' : (o.face || 'front'), S = face === 'side', B = face === 'back';
  const robe = O.robe || woman, tunic = woman ? (o.dress || DRESSES[0]) : O.tunic;
  // a child is the same figure drawn smaller about the feet
  const k = child ? 0.7 : 1, cx = 20;
  const X = x => cx + (x - cx) * k, Y = y => VFOOT - (VFOOT - y) * k;
  const walking = pose === 'walk' || pose === 'carry';
  const sw = walking ? [3, 0, -3, 0][fr] : 0, bob = walking ? [0, -1, 0, -1][fr] : pose === 'idle' && fr % 2 ? -0.5 : 0;
  const lean = (W && W.lean || 0) + (elder ? 1 : 0), drop = (W && W.drop || 0), sit = W && W.sit || 0;
  const U = (x, y) => [X(x + lean * Math.min(1, Math.max(0, (35 - y) / 14))), Y(y + drop + sit + bob)];  // upper body
  const Lg = (x, y) => [X(x), Y(y + sit)];
  const sx = S ? cx : cx, ld = pose === 'carry' ? (o.load || 'pack') : null;
  const pt = (f, x, y) => f(x, y), up = (x, y) => U(x, y);
  const polyU = (pts, c, f) => poly(pts.map(([x, y]) => U(x, y)), c, f);
  const limbU = (a, b, w, c) => { const A = U(a[0], a[1]), Bp = U(b[0], b[1]); limb(A[0], A[1], Bp[0], Bp[1], w * k, c); };
  const ellU = (x, y, rx, ry, c) => { const [a, b] = U(x, y); ell(a, b, rx * k, ry * k, c); };
  const nk = U(cx, 21), hd = U(cx + (S ? 0.5 : 0), 16);

  // what is carried behind
  if (ld) load(P, ld, face, nk[0], nk[1], 'back');
  // the far arm and tool behind, side on
  if (W) { const h = [cx + W.h0[0], W.h0[1]]; limbU([cx + 0.5, 22], h, 2.6, sh(tunic, -30)); ellU(h[0], h[1], 1.3, 1.3, sh(skin, -20)); }
  // legs
  if (!sit) {
    const hose = O.bare ? skin : O.hose, foot = '#2a1c10';
    const legs = S ? [[cx - 1, -sw, sh(hose, -14)], [cx + 0.5, sw, hose]] : [[cx - 2.5, B ? sw * 0.3 : -sw * 0.3, hose], [cx + 2.5, B ? -sw * 0.3 : sw * 0.3, sh(hose, -10)]];
    const step = !S && walking ? fr % 2 === 0 ? [0, 0] : [0, 0] : [0, 0];
    for (const [lx, d, c] of legs) { const lift = walking && !S ? (Math.sign(d) > 0 ? -1 : 0) : 0;
      const a = Lg(lx, 34), b = Lg(lx + (S ? d : 0), 43 + lift); limb(a[0], a[1], b[0], b[1], 3 * k, c);
      const f = Lg(lx + (S ? d : 0), 43.6 + lift); for (let i = -1; i <= (S ? 2 : 1); i++) set(f[0] + i * k, f[1], i < 0 ? sh(foot, 10) : foot); }
  }
  // body: tunic to the knee, a long gown for women and priests
  const hem = robe ? 42 : 35, hw = robe ? 7.5 : 6.5;
  const hemSway = walking && robe ? sw * 0.3 : 0;
  if (O.cloak && !W) polyU([[cx - 6, 21], [cx + 6, 21], [cx + 8, hem - 2], [cx - 8, hem - 2]], O.cloak);
  { const top = S ? 4.5 : 6, bot = S ? (robe ? 6.5 : 5.5) : hw;
    const pts = [U(cx - top, 21), U(cx + top, 21), [X(cx + bot + hemSway + (S ? lean * 0.3 : 0)), Y(hem + sit * (robe ? 0 : 1))], [X(cx - bot + hemSway), Y(hem + sit * (robe ? 0 : 1))]];
    if (sit) { pts[2] = U(cx + bot, 33); pts[3] = U(cx - bot, 33); }
    poly(pts, O.hide ? '#8a6a48' : tunic);
    for (let x = Math.ceil(pts[3][0]); x < pts[2][0]; x += 2) set(x, pts[2][1], sh(tunic, -30));
    if (O.hide) for (let x = Math.ceil(pts[3][0]); x < pts[2][0]; x += 2) set(x, pts[2][1] + 1, '#6a4a30');
  }
  if (O.apron && !B && !woman) polyU(S ? [[cx + 1, 24], [cx + 4.5, 24], [cx + 6, 35], [cx + 2, 35]] : [[cx - 3.5, 24], [cx + 3.5, 24], [cx + 4.5, 35], [cx - 4.5, 35]], O.apron);
  if (woman && !B) polyU(S ? [[cx + 1, 27], [cx + 5, 27], [cx + 6.5, 40], [cx + 2, 40]] : [[cx - 3.5, 27], [cx + 3.5, 27], [cx + 4.5, 40], [cx - 4.5, 40]], '#c8bca0');
  // belt
  { const a = U(cx - (S ? 4.6 : 6), 28), b = U(cx + (S ? 4.6 : 6), 28); limb(a[0], a[1], b[0], b[1], 1, O.belt); if (!B && !S) set(...U(cx, 28), '#a08040'); }
  // arms
  if (W) { const h = [cx + W.h1[0], W.h1[1]]; limbU([cx, 22], h, 2.8, sh(tunic, -6)); if (W.t) { const [kd, g, e] = W.t; tool(P, kd, U(cx + g[0], g[1]), U(cx + e[0], e[1])); } ellU(h[0], h[1], 1.4, 1.4, skin); }
  else if (S) {
    const hold = ld && ld !== 'stone' && ld !== 'yoke' ? [cx + 2, 20] : ld === 'stone' ? [cx + 6, 29] : ld === 'yoke' ? [cx + 4, 21] : [cx - sw * 0.9, 30];
    limbU([cx, 22], hold, 2.8, sh(tunic, -8)); ellU(hold[0], hold[1], 1.4, 1.4, skin);
  } else {
    const a = ld === 'stone' ? [[cx - 4, 29], [cx + 4, 29]] : ld === 'yoke' || ld === 'logs' || ld === 'sheaf' ? [[cx - 8, 21], [cx + 8, 21]] :
      [[cx - 7.5, 30 + (B ? -1 : 1) * sw * 0.3], [cx + 7.5, 30 - (B ? -1 : 1) * sw * 0.3]];
    if (ld === 'pack' || ld === 'bale' || ld === 'fish' || ld === 'hides') { a[0] = [cx - 5.5, 23]; a[1] = [cx + 5.5, 23]; }
    limbU([cx - 6, 22], a[0], 2.8, sh(tunic, 8)); limbU([cx + 6, 22], a[1], 2.8, sh(tunic, -22));
    if (!B || ld) { ellU(a[0][0], a[0][1], 1.4, 1.4, skin); ellU(a[1][0], a[1][1], 1.4, 1.4, sh(skin, -16)); }
  }
  // what is carried in front
  if (ld) load(P, ld, face, nk[0], nk[1], 'front');
  // head
  const hr = 3.9 * k, hood = O.hood ? (O.hoodC || O.cloak || tunic) : null;
  if (hood) { ell(hd[0] - (S ? 1 : 0), hd[1] + 0.3 * k, hr + 1, hr + 1.1 * k, hood); if (!B) { ell(hd[0] + (S ? 1 : 0), hd[1] + 0.8 * k, hr * 0.7, hr * 0.78, skin); } }
  else { ell(hd[0], hd[1], hr, 4.3 * k, skin);
    if (woman) { ell(hd[0] - (S ? 1 : 0), hd[1] - 1.2 * k, hr + 0.6, 3.4 * k, '#d4c8b0'); if (B || S) ell(hd[0] - (S ? 2.4 : 0), hd[1] + 2 * k, 2.4 * k, 3 * k, '#c4b8a0'); }
    else if (B) ell(hd[0], hd[1] - 0.6, hr + 0.3, 3.8 * k, hair);
    else if (S) { ell(hd[0] - 1.2, hd[1] - 1.4, hr - 0.4, 3 * k, hair); }
    else ell(hd[0], hd[1] - 2.3 * k, hr + 0.3, 2 * k, hair);
    if (O.hat === 'straw' && !woman && !child) { ell(hd[0], hd[1] - 2.8, 6.6, 1.6, '#c8a860'); ell(hd[0], hd[1] - 4.2, 3.6, 2, '#d8bc70'); }
    else if (O.cap && !woman && !child) ell(hd[0] - (S ? 0.5 : 0), hd[1] - 2.8 * k, hr + 0.2, 2 * k, O.cap);
  }
  if (!B) { const ey = hd[1] + 0.4 * k;
    if (S) { set(hd[0] + 2, ey, '#2a1a10'); set(hd[0] + hr + 0.2, ey + 1.4, sh(skin, -14)); }
    else { set(hd[0] - 1.5, ey, '#2a1a10'); set(hd[0] + 1.5, ey, '#2a1a10'); set(hd[0], ey + 1.5, sh(skin, -26)); }
    if (o.kind === 'man' && (o.hair || 0) % 2 === 1 && !hood) ell(hd[0] + (S ? 1.5 : 0), hd[1] + 3, S ? 2 : 2.8, 1.8, hair);
    if (elder && !hood) ell(hd[0] + (S ? 1.5 : 0), hd[1] + 3.2, S ? 2.2 : 3, 2.2, '#d8d2c6');
  }
  // an elder's stick, a herder's crook, a hunter's spear, when walking or standing
  if (!W && !ld && (elder || crook || spear)) {
    const hx = S ? cx - sw * 0.9 + lean : cx + 7.5 * (B ? -1 : 1), top = spear ? 8 : 18;
    limb(X(hx), Y(top + bob), X(hx), Y(44), 2 * k, '#7a5634');
    if (crook) for (let a = 0; a < 6; a++) set(X(hx) + 1.5 - Math.cos(a / 5 * Math.PI) * 1.8, Y(top + bob) - Math.sin(a / 5 * Math.PI) * 2.2, '#7a5634');
    if (spear) poly([[X(hx) - 1, Y(top)], [X(hx) + 2, Y(top)], [X(hx) + 0.5, Y(top - 6)]], '#c8ccd0', false);
  }
  // the dark rim
  const px = P.px, out = px.slice();
  for (let y = 0; y < VCH; y++) for (let x = 0; x < VCW; x++) { if (px[y * VCW + x]) continue;
    if ((x > 0 && px[y * VCW + x - 1]) || (x < VCW - 1 && px[y * VCW + x + 1]) || (y > 0 && px[(y - 1) * VCW + x]) || (y < VCH - 1 && px[(y + 1) * VCW + x])) out[y * VCW + x] = EDGE; }
  return out;
}
