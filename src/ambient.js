// Ambient life, visual only: chimney smoke, birds overhead, glints and swell on the water.
import { HOUSE_SIZES, SIZE } from './world.js';
import { RES, toTexture, coastField } from './art.js';
import { makeRng } from './rand.js';

function cv(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g); return c;
}
const px = (g, col, x, y, w = 1, h = 1) => { g.fillStyle = col; g.fillRect(x, y, w, h); };

export function makeAmbient(THREE, scene, world, wy, material, opts = {}) {
  // iso: smoke and birds stand up off the ground (cards square to the view, at a height); the rest lies on the ground
  const ISO = !!opts.iso, IR = Math.SQRT1_2, IUP = 1 / Math.cos(Math.PI / 6);
  // one instanced sprite batch with a per-instance opacity (kept in the matrix's z scale: the planes are flat, z is unused)
  function batch(canvas, cap, order) {
    const geo = new THREE.PlaneGeometry(canvas.w ?? canvas.width, canvas.h ?? canvas.height);   // w/h: world size of a finer canvas
    const mat = material(toTexture(canvas), null);
    mat.onBeforeCompile = s => {
      s.vertexShader = 'varying float vAlpha;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = instanceMatrix[2][2];');
      s.fragmentShader = 'varying float vAlpha;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vAlpha;');
    };
    mat.customProgramCacheKey = () => 'ambient-alpha';
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.renderOrder = order; mesh.frustumCulled = false; mesh.count = 0;
    scene.add(mesh);
    const e = mesh.instanceMatrix.array;
    let n = 0;
    return {
      mesh,
      begin() { n = 0; },
      // place instance at (x,y) art px, y down, with scale and alpha (matrix written in place)
      put(x, y, a, s = 1, sx = s, z = null) {
        if (n >= cap || a <= 0.01) return;
        const o = n * 16;
        if (z !== null) {
          e[o] = sx * IR; e[o + 1] = sx * IR; e[o + 2] = 0; e[o + 3] = 0;
          e[o + 4] = 0; e[o + 5] = 0; e[o + 6] = s * IUP; e[o + 7] = 0;
          e[o + 8] = 0; e[o + 9] = 0; e[o + 10] = a; e[o + 11] = 0;
          e[o + 12] = x; e[o + 13] = wy(y); e[o + 14] = z; e[o + 15] = 1;
          n++; return;
        }
        e[o] = sx; e[o + 1] = 0; e[o + 2] = 0; e[o + 3] = 0;
        e[o + 4] = 0; e[o + 5] = s; e[o + 6] = 0; e[o + 7] = 0;
        e[o + 8] = 0; e[o + 9] = 0; e[o + 10] = a; e[o + 11] = 0;
        e[o + 12] = x; e[o + 13] = wy(y); e[o + 14] = 0; e[o + 15] = 1;
        n++;
      },
      end() { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; },
    };
  }
  const rnd = makeRng((world.seed || 1) * 7919 + 13);

  // --- smoke ---
  // soft round puffs: pale buff on top, a greyer underside so they read on snow as on grass
  // drawn at the art's 64 px a tile (R fine px a world px): a puff of three lumps, lit from the upper left,
  // a soft edge of fainter px
  const puff = (w, dark, mid, light) => {
    const R = RES, W = w * R, c = cv(W, W, g => {
      const lumps = [[0.42, 0.58, 0.34], [0.62, 0.45, 0.3], [0.38, 0.36, 0.26]];
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        let best = -1, lit = 0;
        for (const [lx, ly, r] of lumps) {
          const dx = (x + 0.5) / W - lx, dy = (y + 0.5) / W - ly, d = Math.hypot(dx, dy) / r;
          if (1 - d > best) { best = 1 - d; lit = -(dx + dy * 1.3) / r; }
        }
        if (best < 0) continue;
        const col = lit > 0.35 ? light : lit > -0.35 ? mid : dark;
        px(g, best < 0.12 ? col.replace(/[\d.]+\)$/, '0.45)') : col, x, y);
      }
    });
    c.w = w; c.h = w;
    return c;
  };
  const puffBig = batch(puff(5, 'rgba(160,153,138,0.8)', 'rgba(217,210,194,0.95)', 'rgba(238,234,224,1)'), 200, 7);
  const puffSmall = batch(puff(3, 'rgba(150,143,129,0.75)', 'rgba(189,181,165,0.95)', 'rgba(212,206,192,1)'), 200, 7);
  const chim = HOUSE_SIZES.map(([L, D]) => {
    const W = L + 3, H = D + 5, cx = Math.round(L * 0.68), cy = Math.floor(D / 2) - 3;
    return [cx + 0.5 - W / 2 + 1, cy + 0.5 - H / 2 + 1];
  });

  // --- birds ---
  const wingUp = cv(5, 3, g => { px(g, '#3a3a34', 0, 0); px(g, '#3a3a34', 4, 0); px(g, '#3a3a34', 1, 1); px(g, '#3a3a34', 3, 1); px(g, '#3a3a34', 2, 2); });
  const wingDown = cv(5, 3, g => { px(g, '#3a3a34', 0, 2); px(g, '#3a3a34', 4, 2); px(g, '#3a3a34', 1, 1); px(g, '#3a3a34', 3, 1); px(g, '#3a3a34', 2, 1); });
  const birdB = [batch(wingUp, 16, 8), batch(wingDown, 16, 8)];
  const shadB = [batch(wingUp, 16, 6.5), batch(wingDown, 16, 6.5)];
  const flocks = [0, 1].map(k => {
    const ang = rnd() * Math.PI * 2, n = 4 + Math.floor(rnd() * 3);
    const birds = [];
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1, rank = Math.ceil(i / 2);
      birds.push({ bx: -rank * 9 + rnd() * 3, by: side * rank * 7 + rnd() * 3, ph: rnd() * 6, fr: 5 + rnd() * 2 });
    }
    return { x: rnd() * SIZE, y: rnd() * SIZE, vx: Math.cos(ang) * 12, vy: Math.sin(ang) * 12, ang, birds, k };
  });

  // --- water ---
  const N = world.N, T = world.TILE, tiles = world.tiles;
  const isW = (tx, ty) => tx >= 0 && ty >= 0 && tx < N && ty < N && tiles[ty * N + tx] === 1;
  const water = [], coast = [];
  for (let ty = 0; ty < N; ty++) for (let tx = 0; tx < N; tx++) {
    if (!isW(tx, ty)) continue;
    water.push(ty * N + tx);
    let near = false;
    for (let dy = -3; dy <= 3 && !near; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = tx + dx, y = ty + dy;
      if (x >= 0 && y >= 0 && x < N && y < N && tiles[y * N + x] !== 1) { near = true; break; }
    }
    if (near) coast.push({ j: ty * N + tx, tx, ty });
  }
  const glintTex = [
    cv(2, 1, g => px(g, '#cfe0e4', 0, 0, 2, 1)), cv(3, 1, g => px(g, '#cfe0e4', 0, 0, 3, 1)),
    cv(2, 1, g => px(g, '#f0f4ee', 0, 0, 2, 1)), cv(3, 1, g => { px(g, '#cfe0e4', 0, 0, 3, 1); px(g, '#f0f4ee', 1, 0); }),
  ];
  const glintB = glintTex.map(c => batch(c, 120, 0.8));
  const glints = [];
  if (water.length) for (let i = 0; i < 250; i++) {
    const useCoast = coast.length && rnd() < 0.65;
    const j = useCoast ? coast[Math.floor(rnd() * coast.length)].j : water[Math.floor(rnd() * water.length)];
    glints.push({ x: (j % N) * T + Math.floor(rnd() * T), y: Math.floor(j / N) * T + Math.floor(rnd() * T), ph: rnd() * 10, per: 3 + rnd() * 4, k: i % 4 });
  }
  // swells: short lines of foam that lie along the drawn shoreline and roll in to it, fading as they land
  const wAt = coastField(world);
  const dot = batch(cv(1, 1, g => px(g, 'rgba(214,228,236,1)', 0, 0)), 200 * 9, 0.8);
  const swells = [];
  for (let tries = 0; swells.length < 200 && coast.length && tries < 20000; tries++) {
    const c = coast[Math.floor(rnd() * coast.length)];
    // look for a point on the shoreline in this tile
    const x = c.tx * T + rnd() * T, y = c.ty * T + rnd() * T;
    if (Math.abs(wAt(x, y) - 0.5) > 0.04) continue;
    // seaward is up the slope of the field; the shore runs across it
    const gx = wAt(x + 1, y) - wAt(x - 1, y), gy = wAt(x, y + 1) - wAt(x, y - 1), gl = Math.hypot(gx, gy);
    if (gl < 0.02) continue;
    const nx = gx / gl, ny = gy / gl;
    swells.push({ x, y, nx, ny, tx: -ny, ty: nx, L: 3 + Math.floor(rnd() * 2), ph: rnd() * 10, per: 5 + rnd() * 4 });
  }

  function visible(cam, x, y, m) {
    const hw = cam.hw + m, hh = cam.hh + m;
    return Math.abs(x - cam.cx) < hw && Math.abs(y - cam.cy) < hh;
  }

  // --- falling snow (iso): small soft flakes drifting down through the view while the snow comes and lies,
  // more in squalls; Settings can turn them off (main.js passes 0) ---
  const flake = cv(RES, RES, g => { px(g, 'rgba(240,240,236,0.5)', 0, 1, RES, RES - 2); px(g, 'rgba(240,240,236,0.5)', 1, 0, RES - 2, RES); px(g, 'rgba(250,250,248,1)', 1, 1, RES - 2, RES - 2); });
  flake.w = 0.9; flake.h = 0.9;
  const FLAKES = 1500, flakes = ISO ? batch(flake, FLAKES, 8) : null;
  const FLAKE_H = 60;                                   // world px of air the flakes fall through
  const fl = []; for (let i = 0; i < FLAKES; i++) fl.push([rnd(), rnd(), rnd(), 0.6 + rnd() * 0.8]);

  return {
    update(t, dt, cam, houses, snow, falling = 0) {
      const R = Math.round;
      // smoke
      puffBig.begin(); puffSmall.begin();
      const every = 3, keep = snow > 0.3 ? 2 : 1;
      for (let i = 0; i < houses.length; i++) {
        if ((i * 7 + 1) % every >= keep) continue;
        const h = houses[i];
        if (!visible(cam, h.x, h.y, 40)) continue;
        if (ISO) {
          // from the chimney of the house as it stands (blocks.js: tiled roofs have one; thatch smokes through its ridge)
          const [L, D] = HOUSE_SIZES[h.variant] || HOUSE_SIZES[0], r = Math.round(h.rot / (Math.PI / 2)) * (Math.PI / 2);
          const c = Math.cos(r), s = Math.sin(r), lx = L / 2 * 0.4, ly = h.variant <= 1 ? 0 : -D / 2 * 0.35;
          const sx = h.x + lx * c - ly * s, sy = h.y + lx * s + ly * c, z0 = Math.round(D * 0.75) + Math.round(D * 0.5) + (h.variant <= 1 ? 0.5 : 2.5);
          for (let p = 0; p < 4; p++) {
            const f = (t / 3.2 + p / 4 + i * 0.137) % 1;
            const x = sx + f * 7 + Math.sin(t * 1.1 + p * 1.7 + i) * 1.2 * f, y = sy - f * 3;
            const a = Math.min(1, f * 5) * Math.pow(1 - f, 0.7);
            if (p % 2) puffSmall.put(x, y, a, 1 + f * 0.5, 1 + f * 0.5, z0 + f * 16);
            else puffBig.put(x, y, a, 0.8 + f * 0.6, 0.8 + f * 0.6, z0 + f * 16);
          }
          continue;
        }
        const [dx, dy] = chim[h.variant] || chim[0];
        const c = Math.cos(h.rot), s = Math.sin(h.rot);
        const sx = h.x + dx * c - dy * s, sy = h.y + dx * s + dy * c;
        for (let p = 0; p < 4; p++) {
          const f = (t / 3.2 + p / 4 + i * 0.137) % 1;
          const x = sx + f * 9 + Math.sin(t * 1.1 + p * 1.7 + i) * 1.2 * f;
          const y = sy - f * 18;
          const a = Math.min(1, f * 5) * Math.pow(1 - f, 0.7);
          if (p % 2) puffSmall.put(R(x), R(y), a, 1 + f * 0.5);
          else puffBig.put(R(x), R(y), a, 0.8 + f * 0.6);
        }
      }
      puffBig.end(); puffSmall.end();
      if (flakes) {
        flakes.begin();
        // how hard it snows: with the snow coming on, in squalls that pass
        const W = cam.hw * 2 + 40, H = cam.hh * 2 + 40 + FLAKE_H;
        // about a flake to every 120 world px of ground seen at the height of a squall, as many as the batch holds
        const n = Math.min(FLAKES, Math.round(W * H / 120 * Math.min(1, falling * 1.2) * (0.45 + 0.55 * Math.max(0, Math.sin(t / 19) * 0.7 + Math.sin(t / 7.3) * 0.3))));
        for (let i = 0; i < n; i++) {
          const [fx, fy, ph, sp] = fl[i];
          const fall = (t * 7 * sp + ph * FLAKE_H) % FLAKE_H;          // world px fallen since it came into the air
          const x = cam.cx - W / 2 + (((fx * W + t * 4 * sp + Math.sin(t * 0.9 + ph * 6) * 2) % W) + W) % W;
          const y = cam.cy - H / 2 + (((fy * H + fall * 0.5) % H) + H) % H;
          const z = FLAKE_H - fall;
          flakes.put(x, y, Math.min(1, z / 6, (FLAKE_H - z) / 6) * 0.9, sp, sp, z);
        }
        flakes.end();
      }
      // birds
      for (const b of birdB) b.begin(); for (const b of shadB) b.begin();
      for (const fl of flocks) {
        fl.x = (fl.x + fl.vx * dt + SIZE + 200) % (SIZE + 200);
        fl.y = (fl.y + fl.vy * dt + SIZE + 200) % (SIZE + 200);
        const c = Math.cos(fl.ang), s = Math.sin(fl.ang);
        for (const b of fl.birds) {
          const wob = Math.sin(t * 0.4 + b.ph) * 2;
          const x = fl.x - 100 + b.bx * c - (b.by + wob) * s, y = fl.y - 100 + b.bx * s + (b.by + wob) * c;
          const fr = Math.sin(t * b.fr + b.ph) > 0 ? 0 : 1;
          if (ISO) { birdB[fr].put(x, y, 0.85, 1, 1, 70); shadB[fr].put(x + 40, y + 16, 0.2); continue; }
          birdB[fr].put(R(x), R(y), 0.85);
          shadB[fr].put(R(x + 10), R(y + 14), 0.2);
        }
      }
      for (const b of birdB) b.end(); for (const b of shadB) b.end();
      // glints
      for (const b of glintB) b.begin();
      for (const g of glints) {
        if (!visible(cam, g.x, g.y, 8)) continue;
        const f = ((t + g.ph) / g.per) % 1;
        const a = f < 0.4 ? Math.sin(f / 0.4 * Math.PI) * 0.95 : 0;
        glintB[g.k].put(g.x, g.y, a * (1 - snow * 0.3));
      }
      for (const b of glintB) b.end();
      dot.begin();
      for (const w of swells) {
        if (!visible(cam, w.x, w.y, 12)) continue;
        const f = ((t + w.ph) / w.per) % 1;
        const d = 1.5 + (1 - f) * 7, a = Math.sin(f * Math.PI) * 0.85;   // starts out to sea, rolls in, fades as it lands
        for (let k = -w.L; k <= w.L; k++) {
          const bend = (k * k) * 0.12;                                   // a slight curl, its ends nearer the shore
          dot.put(R(w.x + w.nx * (d - bend) + w.tx * k), R(w.y + w.ny * (d - bend) + w.ty * k), a * (1 - Math.abs(k) / (w.L + 1) * 0.5));
        }
      }
      dot.end();
    },
  };
}
