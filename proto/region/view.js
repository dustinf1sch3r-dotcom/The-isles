// Draws the region map prototype. Test page for looking at, not for play.
import { generateRegion, W, H, T, DEPOSIT_KINDS } from '../../src/region/gen.js';
import { profileSites, siteLine, KIND_WORDS, GOOD_WORDS } from '../../src/region/sites.js';

const P = 3; // art pixels per tile in the drawn map
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const mapEl = document.getElementById('map');
const $ = id => document.getElementById(id);

const LAYERS = ['Land', 'Height', 'Rain', 'Warmth', 'Soil', 'Deposits', 'Regions', 'Sites'];
let layer = 'Land', g = null, cache = {}, view = { s: 3, ox: 0, oy: 0 }, hover = -1;

const hex = s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ramp = (stops, t) => {
  t = Math.max(0, Math.min(1, t)) * (stops.length - 1);
  const k = Math.min(stops.length - 2, Math.floor(t));
  return mix(stops[k], stops[k + 1], t - k);
};
const hash = (x, y, k = 0) => {
  let n = Math.imul(x * 374761393 + y * 668265263 + k * 2246822519, 1274126177) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1103515245) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const C = Object.fromEntries(Object.entries({
  g1: '#8e985a', g2: '#a3a866', g3: '#7f8a50', f1: '#3e5a34', f2: '#4a673c', f3: '#33492c',
  sea: '#3d6c9c', deep: '#315780', shal: '#4f7fa8', foam: '#c4cfc2', sand: '#b8a874', sand2: '#a99a68',
  moor: '#857a55', heather: '#7a6650', high: '#8e8b7c', high2: '#77746a', bog: '#a09560', pool: '#5d7f8c', poolDeep: '#4b6a7a', poolEdge: '#7d7a4e', glint: '#a9c4c8',
  sedge: '#a39862', sedge2: '#8f8a56', rush: '#c2b47a', rush2: '#5f5c3a',
  lake: '#46739f', river: '#4a79a8', up: '#9a9266', paper: '#e9ddc1', ink: '#3b2a18',
  rich: '#3a2a1a', poor: '#d6caa6', bogsoil: '#6b6b3a',
}).map(([k, v]) => [k, hex(v)]));
const REGION_TINT = ['#d8b45a', '#5a9a8e', '#3f6e3a', '#a0785a', '#8a8fa8', '#6f8a3a', '#b0606a'].map(hex);

// ---- per-tile shading -------------------------------------------------------------------
function shadeOf(i) {
  const x = i % W, y = (i / W) | 0;
  const hv = (xx, yy) => Math.max(0, g.h[Math.min(H - 1, Math.max(0, yy)) * W + Math.min(W - 1, Math.max(0, xx))]);
  const d = (hv(x - 1, y - 1) - hv(x + 1, y + 1)) + 0.5 * (hv(x - 1, y) - hv(x + 1, y)) + 0.5 * (hv(x, y - 1) - hv(x, y + 1));
  return 1 + Math.max(-0.32, Math.min(0.26, d * 3.2));
}

function landPixel(i, px, py, gx, gy) {
  const t = g.terrain[i], n = hash(gx, gy), h = g.h[i];
  if (t === T.SEA) {
    const d = g.landD[i] === 255 ? 15 : g.landD[i];
    if (d === 1) {
      // foam on the side facing land
      const x = i % W, y = (i / W) | 0;
      const L = (dx, dy) => g.land[(y + dy) * W + x + dx];
      const edge = (px === 0 && L(-1, 0)) || (px === P - 1 && L(1, 0)) || (py === 0 && L(0, -1)) || (py === P - 1 && L(0, 1));
      if (edge && n > 0.35) return C.foam;
      return mix(C.shal, C.sea, n * 0.4);
    }
    return mix(C.sea, C.deep, Math.min(1, (d - 1) / 9) * 0.9 + n * 0.08);
  }
  if (t === T.LAKE) return mix(C.lake, C.deep, 0.12 * n);
  let c;
  if (t === T.SAND) c = n > 0.7 ? C.sand2 : C.sand;
  else if (t === T.BOG) return bogPixel(gx, gy, n, i);
  else if (t === T.MOOR) c = n > 0.6 ? C.heather : mix(C.moor, C.g3, Math.max(0, 0.36 - h) * 2);
  else if (t === T.HIGH) c = n > 0.7 ? C.high2 : C.high;
  else {
    c = mix(C.g1, C.g2, 0.3 + (n - 0.5) * 0.5 + (0.5 - g.rain[i]) * 0.6);
    c = mix(c, C.g3, Math.max(0, g.fert[i] - 0.6) * 0.9);
    c = mix(c, C.up, Math.max(0, Math.min(1, (h - 0.14) / 0.16)) * 0.6);
  }
  const f = g.forest[i];
  if (f) {
    const m = hash(gx >> 1, gy >> 1, 3), thr = f === 2 ? 0.12 : 0.55;
    if (m > thr) c = (px + py) % 3 === 2 && hash(gx, gy, 4) > 0.4 ? C.f3 : mix(C.f1, C.f2, hash(gx, gy, 5));
  }
  c = mix(c, [140, 140, 130], Math.max(0, 0.45 - g.warm[i]) * 0.5);
  if (g.river[i]) { /* rivers are drawn as lines afterwards */ }
  const s = shadeOf(i);
  return [c[0] * s, c[1] * s, c[2] * s];
}

// Smooth noise over art pixels, for pool shapes that are not speckle.
function smooth(gx, gy, cell, k) {
  const x = gx / cell, y = gy / cell, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0, k), b = hash(x0 + 1, y0, k), c = hash(x0, y0 + 1, k), d = hash(x0 + 1, y0 + 1, k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// Bog: tawny sedge and rushes with open pools, no trees, so it never reads as woods.
function bogPixel(gx, gy, n, i) {
  const w = smooth(gx, gy, 7, 21) * 0.65 + smooth(gx, gy, 2, 22) * 0.35;
  const s = shadeOf(i) * 0.4 + 0.6;
  let c;
  if (w > 0.66) c = w > 0.7 && hash(gx, gy, 23) > 0.85 ? C.glint : mix(C.pool, C.poolDeep, Math.min(1, (w - 0.66) * 6));
  else if (w > 0.62) c = C.poolEdge;                              // a wet margin round each pool
  else if (hash(gx, gy, 24) > 0.9 && hash(gx, gy - 1, 24) <= 0.9) c = C.rush;   // rush tufts, a pixel tall
  else if (hash(gx, gy + 1, 24) > 0.9) c = C.rush2;              // their dark foot
  else c = mix(C.sedge, C.sedge2, hash(gx >> 1, gy, 25) * 0.8 + (n - 0.5) * 0.2);
  c = mix(c, [140, 140, 130], Math.max(0, 0.45 - g.warm[i]) * 0.5);
  return [c[0] * s, c[1] * s, c[2] * s];
}

function seaFlat(i) {
  const d = g.landD[i] === 255 ? 15 : g.landD[i];
  return mix([96, 122, 150], [64, 88, 118], Math.min(1, d / 10));
}

function tileColour(i, name) {
  if (!g.land[i]) return seaFlat(i);
  if (g.lake[i]) return [104, 140, 172];
  const s = shadeOf(i), sh = c => [c[0] * s, c[1] * s, c[2] * s];
  if (name === 'Height') return sh(ramp([hex('#6f8f4e'), hex('#a9a26a'), hex('#8a7356'), hex('#bdb5a6'), hex('#efeae0')], g.h[i] / 0.75));
  if (name === 'Rain') return sh(ramp([hex('#dcc996'), hex('#a8b48a'), hex('#5b86a8'), hex('#2f5582')], g.rain[i]));
  if (name === 'Warmth') return sh(ramp([hex('#6d86a6'), hex('#b8c0b0'), hex('#d9b56a'), hex('#c98a4a')], g.warm[i]));
  if (name === 'Soil') {
    if (g.terrain[i] === T.BOG) return sh(C.bogsoil);
    return sh(ramp([C.poor, hex('#a8906a'), hex('#6b4e30'), C.rich], g.fert[i] * 1.1));
  }
  return [255, 0, 255];
}

const MARK = {
  stone: [hex('#77736b'), hex('#c8c4ba')], copper: [hex('#4f9a80'), hex('#6c7a54')],
  ironrock: [hex('#8c3324'), hex('#5c3a2a')], bogiron: [hex('#c08a2e'), hex('#5f6440')],
  clay: [hex('#d09a80'), hex('#c07a52')], salt: [hex('#f4f1e8'), hex('#d6d2c4')], peat: [hex('#3a281a'), hex('#4c3624')],
};
const DEP_WORDS = {
  stone: ['Stone', 'Good stone in the rock'], copper: ['Copper', 'Copper in the old hard rock'],
  ironrock: ['Iron rock', 'Iron rock in the high ground'], bogiron: ['Bog iron', 'Bog iron in the wet ground'],
  clay: ['Clay', 'Clay by the water'], salt: ['Salt pans', 'Salt pans on the flat shore'], peat: ['Peat', 'Peat to cut for the fire'],
};

// ---- the drawn map, one per layer, cached ------------------------------------------------
function build(name) {
  const c = document.createElement('canvas'); c.width = W * P; c.height = H * P;
  const x2 = c.getContext('2d'), img = x2.createImageData(W * P, H * P), d = img.data;
  const flat = !['Land', 'Deposits', 'Regions', 'Sites'].includes(name);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, tc = flat ? tileColour(i, name) : null;
    for (let py = 0; py < P; py++) for (let px = 0; px < P; px++) {
      const gx = x * P + px, gy = y * P + py;
      let c = tc || landPixel(i, px, py, gx, gy);
      if (name === 'Deposits' && g.land[i]) c = mix(c, C.paper, 0.35);
      if (name === 'Regions' && g.land[i] && g.region[i] >= 0) c = mix(c, REGION_TINT[g.region[i]], 0.3);
      if (name === 'Deposits' && g.deposit[i]) {
        const k = DEPOSIT_KINDS[g.deposit[i]], hn = hash(gx, gy, 9);
        if (hn > 0.2 || (px === 1 && py === 1)) c = MARK[k][hn > 0.82 ? 1 : 0];
      }
      const o = (gy * W * P + gx) * 4;
      d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
    }
  }
  if (name === 'Regions') { // a soft line where regions meet
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (!g.land[i]) continue;
      const r = g.region[i];
      const edgeR = g.land[i + 1] && g.region[i + 1] !== r, edgeD = g.land[i + W] && g.region[i + W] !== r;
      const dot = (gx, gy) => { const o = (gy * W * P + gx) * 4; d[o] *= 0.55; d[o + 1] *= 0.5; d[o + 2] *= 0.45; };
      if (edgeR) for (let py = 0; py < P; py++) if ((y * P + py) % 2 === 0) dot(x * P + P - 1, y * P + py);
      if (edgeD) for (let px = 0; px < P; px++) if ((x * P + px) % 2 === 0) dot(x * P + px, y * P + P - 1);
    }
  }
  x2.putImageData(img, 0, 0);
  // rivers: smooth curves through each tile's bend, a little off the tile centre, wider downstream
  x2.lineCap = 'round'; x2.lineJoin = 'round';
  const col = flat ? (name === 'Rain' ? '#1f3f66' : '#3f6f9e') : '#4a79a8';
  const pt = k => { const x = k % W, y = (k / W) | 0;
    return [(x + 0.5 + (hash(x, y, 31) - 0.5) * 0.7) * P, (y + 0.5 + (hash(x, y, 32) - 0.5) * 0.7) * P]; };
  const runs = i => g.land[i] && !g.lake[i];
  const mid = k => { const a = pt(k), b = pt(g.parent[k]); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const source = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (g.river[i]) source[i] = 1;
  for (let i = 0; i < W * H; i++) if (g.river[i] && g.parent[i] >= 0) source[g.parent[i]] = 0;
  const BANDS = [[0, 160, 1.2], [160, 300, 1.7], [300, 550, 2.3], [550, 1000, 2.9], [1000, 1e9, 3.6]];
  for (const [lo, hi, wdt] of BANDS) {
    x2.strokeStyle = col; x2.lineWidth = wdt; x2.beginPath();
    for (let i = 0; i < W * H; i++) {
      if (!g.river[i] || g.flow[i] < lo || g.flow[i] >= hi) continue;
      const p = g.parent[i]; if (p < 0) continue;
      const m = mid(i);
      if (source[i]) { const a = pt(i); x2.moveTo(a[0], a[1]); x2.lineTo(m[0], m[1]); }
      x2.moveTo(m[0], m[1]);
      if (runs(p) && g.parent[p] >= 0) { const b = pt(p), e = mid(p); x2.quadraticCurveTo(b[0], b[1], e[0], e[1]); }
      else { const b = pt(p); x2.lineTo(b[0], b[1]); }
    }
    x2.stroke();
  }
  return c;
}

// ---- screen ------------------------------------------------------------------------------
function fit() {
  const r = mapEl.getBoundingClientRect();
  cv.width = Math.max(100, r.width); cv.height = Math.max(100, r.height);
  const s = Math.min(cv.width / W, cv.height / H);
  view = { s, ox: (cv.width - W * s) / 2, oy: (cv.height - H * s) / 2 };
}

function label(text, x, y, size, opts = {}) {
  ctx.font = `${opts.italic ? 'italic ' : ''}${opts.bold ? 'bold ' : ''}${size}px Georgia, serif`;
  ctx.textAlign = opts.align || 'center'; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(233,221,193,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = opts.color || '#3b2a18'; ctx.fillText(text, x, y);
}

function drawVillage(x, y, s, seed, n) {
  const u = Math.max(2.5, s * 1.1);
  for (let k = 0; k < n; k++) {
    const a = k * 2.4 + seed, r = k ? u * 1.3 : 0;
    const hx = Math.round(x + Math.cos(a) * r), hy = Math.round(y + Math.sin(a) * r * 0.7);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(hx - u + 1, hy - u * 0.2 + 1, u * 2, u * 1.2);
    ctx.fillStyle = '#d9cfb3'; ctx.fillRect(hx - u, hy - u * 0.2, u * 2, u * 1.2);
    ctx.fillStyle = k % 2 ? '#8a5a3a' : '#a47a42';
    ctx.beginPath(); ctx.moveTo(hx - u - 1, hy); ctx.lineTo(hx, hy - u * 1.1); ctx.lineTo(hx + u + 1, hy); ctx.closePath(); ctx.fill();
  }
}

// Deposits as solid patches with a dark rim, never smaller than about three tiles across at the
// full view, so every cluster can be seen without drawing near.
const patchR = () => Math.max(view.s * 0.75, 5);
function drawDeposits(sx, sy) {
  const r = patchR();
  for (const [grow, colour] of [[1.8, () => 'rgba(36,24,14,0.9)'], [0, k => `rgb(${MARK[k][0].join(',')})`]]) {
    for (const cl of g.clusters) {
      const rr = r + grow; if (rr <= 0.5) continue;
      ctx.fillStyle = colour(cl.kind); ctx.beginPath();
      for (const c of cl.cells) { const x = sx(c % W), y = sy((c / W) | 0); ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, Math.PI * 2); }
      ctx.fill();
    }
  }
}
// The deposit tile under the mouse, counting the whole drawn patch.
function depositAt(mx, my) {
  const r = patchR() + 1.8; let best = -1, bd = r * r;
  for (const cl of g.clusters) for (const c of cl.cells) {
    const dx = view.ox + (c % W + 0.5) * view.s - mx, dy = view.oy + (((c / W) | 0) + 0.5) * view.s - my, d = dx * dx + dy * dy;
    if (d <= bd) { bd = d; best = c; }
  }
  return best;
}

const START_WORDS = { farm: 'Farm start', fish: 'Fishing start', band: 'Band start' };
const START_WHERE = { farm: 'Where the farm village starts', fish: 'Where the fishing hamlet starts', band: 'Where the wandering band starts' };
const INK = 'rgba(59,42,24,';
const startOf = k => g.starts.find(st => st.site === k);

// Likely trade and first neighbours, drawn under the villages.
function drawLinks(sx, sy) {
  const S = g.sites;
  const line = (A, B, sea, w, a) => {
    ctx.setLineDash(sea ? [5, 4] : []); ctx.lineWidth = w; ctx.strokeStyle = INK + a + ')';
    ctx.beginPath(); ctx.moveTo(sx(A.x), sy(A.y)); ctx.lineTo(sx(B.x), sy(B.y)); ctx.stroke();
  };
  for (const l of g.links) line(S[l.a], S[l.b], l.bySea, 1.2, 0.45);
  for (const st of g.starts) if (st.neighbour >= 0) line(S[st.site], S[st.neighbour], st.way === 'sea', 2.6, 0.85);
  ctx.setLineDash([]);
  for (const l of g.links) {
    const A = S[l.a], B = S[l.b];
    if (Math.hypot(sx(A.x) - sx(B.x), sy(A.y) - sy(B.y)) < 90) continue;   // too short to label; the hover box says it
    label(`${GOOD_WORDS[l.aGives]} for ${GOOD_WORDS[l.bGives]}`, (sx(A.x) + sx(B.x)) / 2, (sy(A.y) + sy(B.y)) / 2, 10,
      { italic: true, color: '#6a5538' });
  }
  for (const st of g.starts) if (st.neighbour >= 0) {
    const A = S[st.site], B = S[st.neighbour];
    // under the neighbour's own words, so it never sits on a trade label or a short line
  }
}
function drawBanner(x, y, s) {
  const r = Math.max(9, s * 3.2);
  ctx.lineWidth = 2; ctx.strokeStyle = '#7a1f1a'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  // a small pennant on a pole above the ring
  const px = x, py = y - r;
  ctx.strokeStyle = '#3b2a18'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, py - 14); ctx.stroke();
  ctx.fillStyle = '#9a2a22'; ctx.beginPath(); ctx.moveTo(px, py - 14); ctx.lineTo(px + 10, py - 11); ctx.lineTo(px, py - 8); ctx.closePath(); ctx.fill();
  return r;
}

function draw() {
  if (!g) return;
  ctx.fillStyle = '#2b4a6c'; ctx.fillRect(0, 0, cv.width, cv.height);
  const art = cache[layer] || (cache[layer] = build(layer));
  ctx.imageSmoothingEnabled = view.s * P < P * 1.0 ? true : false;
  ctx.drawImage(art, view.ox, view.oy, W * view.s, H * view.s);
  const sx = x => view.ox + (x + 0.5) * view.s, sy = y => view.oy + (y + 0.5) * view.s;

  if (layer === 'Regions') for (const r of g.regions) {
    label(r.name, sx(r.x), sy(r.y) - 7, 17, { italic: true });
    label(r.label, sx(r.x), sy(r.y) + 10, 11);
  }
  if (layer === 'Sites') {
    drawLinks(sx, sy);
    // Names go right of the village where there is room, else left, below or above, so close villages never overlap.
    const taken = [], hit = (a) => taken.some(b => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0);
    const width = (t, size, it, bold) => { ctx.font = `${it ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px Georgia, serif`; return ctx.measureText(t).width; };
    for (const st of g.sites) { const x = sx(st.x), y = sy(st.y), u = Math.max(2.5, view.s * 1.1) * 2.2;
      taken.push({ x0: x - u, x1: x + u, y0: y - u, y1: y + u * 0.7 }); }
    for (const [k, st] of g.sites.entries()) {
      const x = sx(st.x), y = sy(st.y), start = startOf(k);
      drawVillage(x, y, view.s, k + 1, 2 + Math.round(st.folk / 20));
      const sub = `${KIND_WORDS[st.kind]}, about ${st.folk} folk`;
      const of = g.starts.filter(t => t.neighbour === k).map(t => g.sites[t.site].name);
      const nb = of.length ? `first neighbour of ${of.join(' and ')}` : '';
      const w = Math.max(width(st.name, 13, false, !!start), width(sub, 10, true), nb ? width(nb, 10, true, true) : 0);
      const gap = view.s * 2.6 + 6, hh = nb ? 38 : 26;
      const spots = [[x + gap, y - 9, 'left'], [x - gap, y - 9, 'right'], [x, y + gap * 0.6 + 2, 'center'], [x, y - gap * 0.6 - hh, 'center']];
      const box = ([lx, ty, al]) => { const x0 = al === 'left' ? lx : al === 'right' ? lx - w : lx - w / 2; return { x0, x1: x0 + w, y0: ty, y1: ty + hh }; };
      const spot = spots.find(sp => !hit(box(sp))) || spots[0];
      taken.push(box(spot));
      label(st.name, spot[0], spot[1] + 6, 13, { align: spot[2], bold: !!start });
      label(sub, spot[0], spot[1] + 19, 10, { align: spot[2], italic: true, color: '#5a4630' });
      if (nb) label(nb, spot[0], spot[1] + 31, 10, { align: spot[2], italic: true, bold: true });
      if (start) {
        const r = drawBanner(x, y, view.s), left = spot[2] !== 'right';
        label(START_WORDS[start.start], left ? x - r - 4 : x + r + 4, y + 2, 11, { bold: true, color: '#7a1f1a', align: left ? 'right' : 'left' });
      }
    }
  }
  if (layer === 'Deposits') drawDeposits(sx, sy);
  // today's map, 96 by 96, for scale
  const home = g.sites[g.starts[0].site];
  const bx = Math.max(0, Math.min(W - 96, home.x - 48)), by = Math.max(0, Math.min(H - 96, home.y - 48));
  ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(59,42,24,0.9)';
  ctx.strokeRect(view.ox + bx * view.s, view.oy + by * view.s, 96 * view.s, 96 * view.s);
  ctx.setLineDash([]);
  label("Today's map", view.ox + (bx + 48) * view.s, view.oy + by * view.s + 10, 11, { italic: true });

  if (hover >= 0) {
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 1;
    ctx.strokeRect(view.ox + (hover % W) * view.s, view.oy + ((hover / W) | 0) * view.s, view.s, view.s);
  }
}

// ---- words for a tile --------------------------------------------------------------------
const pct = v => Math.round(v * 100);
function soilWords(i) {
  if (g.terrain[i] === T.BOG) return 'Wet ground: poor for grain, good grazing';
  const f = g.fert[i];
  return f > 0.68 ? 'Good deep soil' : f > 0.5 ? 'Fair soil' : f > 0.32 ? 'Light soil' : 'Thin and stony';
}
function describe(i) {
  const x = i % W, y = (i / W) | 0, out = [];
  if (!g.land[i]) {
    const d = g.landD[i];
    out.push(`<b>${d <= 2 ? 'Shallow water by the shore' : d > 10 ? 'Deep sea' : 'Open sea'}</b>`);
  } else if (g.lake[i]) out.push('<b>A lake</b>', 'Fresh water, fish and reeds');
  else {
    const t = g.terrain[i];
    const ground = { [T.BOG]: 'Bog', [T.MOOR]: 'Moor', [T.HIGH]: 'High rough ground', [T.SAND]: 'Sand and shingle', [T.PLAIN]: g.h[i] < 0.12 ? 'Low open ground' : 'Rising ground' }[t];
    out.push(`<b>${ground}</b>`, soilWords(i));
    if (g.forest[i]) out.push(g.forest[i] === 2 ? 'Thick woods' : 'Open woods');
    if (g.river[i]) out.push(g.flow[i] > 300 ? 'A broad river' : 'A river runs here');
    const dk = DEPOSIT_KINDS[g.deposit[i]]; if (dk) out.push(`<b>${DEP_WORDS[dk][1]}</b>`);
    const h = g.h[i], r = g.rain[i], w = g.warm[i];
    out.push(`Height: ${h < 0.1 ? 'low' : h < 0.25 ? 'gentle' : h < 0.45 ? 'hilly' : 'high'} (${pct(h)})`);
    out.push(`Rain: ${r > 0.7 ? 'very wet' : r > 0.5 ? 'wet' : r > 0.35 ? 'middling' : 'dry'} (${pct(r)})`);
    out.push(`Warmth: ${w > 0.7 ? 'mild' : w > 0.5 ? 'fair' : w > 0.3 ? 'cool' : 'cold'} (${pct(w)})`);
    const reg = g.regions.find(q => q.id === g.region[i]);
    if (reg) out.push(`In <b>${reg.name}</b>, ${reg.label.toLowerCase()}`);
  }
  const s = g.sites.find(q => Math.abs(q.x - x) <= 2 && Math.abs(q.y - y) <= 2);
  if (s) out.push(...siteWords(s));
  out.push(`<span class="note">Tile ${x}, ${y}</span>`);
  return out.join('<br>');
}

function siteWords(s) {
  const k = g.sites.indexOf(s), c = s.reach, ro = s.rough, out = [];
  out.push('<hr style="margin:6px 0 4px">' + siteLine(s).replace(s.name, `<b>${s.name}</b>`));
  out.push('<i>Land in reach:</i>');
  out.push(`Good ploughland: ${c.ploughTiles} tiles; grazing: ${c.graze}; woods: ${Math.round(c.woods)}; fishing water: ${Math.round(c.fishWater)}`);
  const deps = Object.keys(c.dep).filter(d => c.dep[d] > 0).map(d => `${DEP_WORDS[d][0].toLowerCase()} ${Math.round(c.dep[d] * 10) / 10}`);
  out.push(`Under the ground: ${deps.join(', ') || 'nothing worth digging'}`);
  out.push(`<i>To start with:</i> ${ro.acres} fields, ${ro.herd} cattle, ${ro.flock} sheep, ${ro.houses} houses; in store ${ro.store.grain} grain, ${ro.store.fish} fish, ${ro.store.wood} wood`);
  const st = startOf(k);
  if (st) {
    out.push(`<b>${START_WHERE[st.start]}</b>`);
    if (st.neighbour >= 0) out.push(`First neighbour: ${g.sites[st.neighbour].name}, ${st.tiles} tiles off ${st.way === 'road' ? 'by road' : 'by sea'}`);
  }
  for (const l of g.links) {
    if (l.a === k) out.push(`Would trade ${GOOD_WORDS[l.aGives]} for ${GOOD_WORDS[l.bGives]} with ${g.sites[l.b].name}${l.bySea ? ', by sea' : ''}`);
    if (l.b === k) out.push(`Would trade ${GOOD_WORDS[l.bGives]} for ${GOOD_WORDS[l.aGives]} with ${g.sites[l.a].name}${l.bySea ? ', by sea' : ''}`);
  }
  return out;
}

function legend() {
  const L = $('legend'); let html = '';
  const sw = (c, t) => `<div><span class="sw" style="background:${c}"></span>${t}</div>`;
  if (layer === 'Deposits') for (const k of DEPOSIT_KINDS.slice(1)) {
    const n = g.clusters.filter(c => c.kind === k).length;
    html += sw(`rgb(${MARK[k][0].join(',')})`, `${DEP_WORDS[k][0]} (${n})`);
  }
  if (layer === 'Soil') html = sw('#3a2a1a', 'Good deep soil') + sw('#a8906a', 'Light soil') + sw('#d6caa6', 'Thin and stony') + sw('#6b6b3a', 'Bog');
  if (layer === 'Regions') for (const r of g.regions) html += sw(`rgb(${REGION_TINT[r.id].join(',')})`, `${r.name}: ${r.label}`);
  if (layer === 'Land') html = sw('#9a9f60', 'Grass') + sw('#46623a', 'Woods') + sw('#857a55', 'Moor') + sw('#8e8b7c', 'High rough ground') + sw('#a09560', 'Bog and fen') + sw('#4a79a8', 'River and lake');
  if (layer === 'Height') html = sw('#6f8f4e', 'Low') + sw('#8a7356', 'Hills') + sw('#efeae0', 'Heights');
  if (layer === 'Rain') html = sw('#dcc996', 'Dry') + sw('#5b86a8', 'Wet');
  if (layer === 'Warmth') html = sw('#6d86a6', 'Cold') + sw('#d9b56a', 'Warm');
  if (layer === 'Sites') {
    for (const [k, s] of g.sites.entries()) {
      const st = startOf(k);
      html += `<div style="display:block">${st ? '<b>' : ''}${s.name}${st ? '</b>' : ''}, <i>${KIND_WORDS[s.kind]}</i>, about ${s.folk} folk${st ? ` <b style="color:#7a1f1a">(${START_WORDS[st.start]})</b>` : ''}</div>`;
    }
    html += '<div class="note" style="margin-top:6px">Faint lines: villages that would likely trade, the goods each would give. Bold lines: each start and its first neighbour. Dashed: by sea.</div>';
  }
  L.innerHTML = html;
}

function setLayer(n) {
  layer = n;
  for (const b of $('layers').children) b.classList.toggle('on', b.textContent === n);
  legend(); draw();
}

function load(seed) {
  seed = Math.max(1, Math.floor(seed) || 1);
  $('seed').value = seed;
  const u = new URL(location.href); u.searchParams.set('seed', seed); history.replaceState(null, '', u);
  const t0 = performance.now();
  g = generateRegion(seed); profileSites(g); cache = {};
  let land = 0; for (const v of g.land) land += v;
  $('about').textContent = `Seed ${seed}: ${Math.round(land / (W * H) * 100)} parts in a hundred are land; ` +
    `${g.regions.length} regions, ${g.sites.length} village sites. Made in ${Math.round(performance.now() - t0)} ms.`;
  setLayer(layer);
}

for (const n of LAYERS) {
  const b = document.createElement('button'); b.textContent = n; b.onclick = () => setLayer(n);
  $('layers').appendChild(b);
}
$('go').onclick = () => load(+$('seed').value);
$('seed').onkeydown = e => { if (e.key === 'Enter') load(+$('seed').value); };
$('new').onclick = () => load(1 + Math.floor((Date.now() % 100000)));

// zoom and pan
let drag = null;
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const k = e.deltaY < 0 ? 1.25 : 0.8, ns = Math.max(1, Math.min(24, view.s * k)), r = ns / view.s;
  view.ox = e.offsetX - (e.offsetX - view.ox) * r; view.oy = e.offsetY - (e.offsetY - view.oy) * r; view.s = ns;
  draw();
}, { passive: false });
cv.addEventListener('mousedown', e => { drag = { x: e.clientX, y: e.clientY, ox: view.ox, oy: view.oy }; cv.classList.add('drag'); });
addEventListener('mouseup', () => { drag = null; cv.classList.remove('drag'); });
cv.addEventListener('mousemove', e => {
  if (drag) { view.ox = drag.ox + e.clientX - drag.x; view.oy = drag.oy + e.clientY - drag.y; }
  const tx = Math.floor((e.offsetX - view.ox) / view.s), ty = Math.floor((e.offsetY - view.oy) / view.s);
  let i = tx >= 0 && ty >= 0 && tx < W && ty < H ? ty * W + tx : -1;
  if (layer === 'Deposits' && g) { const d = depositAt(e.offsetX, e.offsetY); if (d >= 0) i = d; }
  if (i !== hover) { hover = i; $('tile').innerHTML = i >= 0 ? describe(i) : 'Hold the mouse over the land.'; }
  draw();
});
addEventListener('resize', () => { fit(); draw(); });

fit();
const q = new URLSearchParams(location.search);
const l = q.get('layer'); if (l && LAYERS.includes(l)) layer = l;
load(+q.get('seed') || 1);
