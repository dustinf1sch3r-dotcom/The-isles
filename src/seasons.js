// The look of the year: colours drift slowly from season to season, and snow comes in late autumn,
// lies through the winter and melts in early spring. Done in the shaders of the map's own materials,
// so nothing is redrawn: one shared set of uniforms is moved a little every frame.
//
// The year runs p = 0..4: 0 spring, 1 summer, 2 autumn, 3 winter (p = season + share of the season gone).

import { RES } from './art.js';

export function makeSeasons(THREE) {
  const U = {
    uSnow: { value: 0 },
    uGround: { value: new THREE.Vector3(1, 1, 1) },
    uLeaf: { value: new THREE.Vector3(1, 1, 1) },
  };
  // the colour at the middle of each season; between them, a smooth blend
  const GROUND = [[0.95, 1.06, 0.9], [1, 1, 1], [1.1, 0.98, 0.76], [0.9, 0.9, 0.93]];
  const LEAF = [[0.94, 1.1, 0.9], [1, 1, 1], [1.38, 0.94, 0.58], [0.78, 0.8, 0.84]];
  const blend = (keys, p, out) => {
    const q = ((p - 0.5) % 4 + 4) % 4, i = Math.floor(q), f = q - i, s = f * f * (3 - 2 * f);
    const a = keys[i], b = keys[(i + 1) % 4];
    out.set(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s);
  };
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // snow: none until late autumn, deep by midwinter, thawing from late winter, gone by the middle of spring
  const snowAt = p => (p < 1 ? 1 - smooth(-0.3, 0.45, p) : Math.min(smooth(2.7, 3.35, p), 1 - smooth(3.7, 4.45, p)));

  function set(p) {
    p = ((p % 4) + 4) % 4;
    blend(GROUND, p, U.uGround.value);
    blend(LEAF, p, U.uLeaf.value);
    U.uSnow.value = snowAt(p);
  }

  // kind: 'ground' (grass takes the tint; snow everywhere but the water), 'tree' (leaves take the tint),
  // 'thing' (roofs, tents and the like: snow on their lit faces only)
  // blocks (mat.userData.up) carry aUp, how much each face looks up: snow lies on roofs and lids, not down the walls
  function patch(mat, kind) {
    const up = kind === 'thing' && !!mat.userData.up;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWp;' + (up ? '\nattribute float aUp; varying float vUp;' : ''))
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 sp_ = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            sp_ = instanceMatrix * sp_;
          #endif
          vec4 wp_ = modelMatrix * sp_;
          vWp = wp_.xy + vec2(0.0, wp_.z);${up ? '\n          vUp = aUp;' : ''}  // upright things (iso) take their grain up the face, not in streaks down it`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vWp;${up ? ' varying float vUp;' : ''}
          uniform float uSnow; uniform vec3 uGround; uniform vec3 uLeaf;
          float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            vec3 c = diffuseColor.rgb;
            float lum = dot(c, vec3(0.3, 0.55, 0.15));
            // the snow's grain is the art's own pixel (RES a world px), its drifts a few world px across:
            // lying snow in soft-edged sheets with the ground showing between, not a speckle
            vec2 px = (floor(vWp * ${RES.toFixed(1)}) + 0.5) / ${RES.toFixed(1)};
            float grain = h21(px * 7.13);
            float drift = vnoise(px / 9.0) * 0.62 + vnoise(px / 3.2) * 0.28 + grain * 0.1;
            // snow takes a little of the tone of what it lies on, lighter where the art is lighter, cool blue in the
            // shade, so it reads as part of the ground and not a white sheet over it
            float grey = dot(c, vec3(0.33, 0.45, 0.22));
            vec3 snowy = mix(vec3(0.74, 0.78, 0.84), vec3(0.95, 0.94, 0.89), clamp(lum * 1.8 + 0.15, 0.0, 1.0));
            snowy = mix(snowy, vec3(grey) * 1.6, 0.08);
            ${kind === 'ground' ? `
            bool water = c.b > c.r + 0.06 && c.b > c.g;
            if (!water) {
              c *= uGround;
              c = mix(c, vec3(grey), uSnow * 0.25);                       // the colours wash out under the cold
              // how much lies: from a few drifts to near all; dark grass tufts still show through thin snow
              float lie = smoothstep(drift - 0.05, drift + 0.05, uSnow * 1.05 - 0.08);
              lie *= 1.0 - step(lum, 0.12) * (1.0 - uSnow) * 0.45;
              c = mix(c, snowy, lie * 0.92);
            } else c *= mix(vec3(1.0), vec3(0.86, 0.9, 0.96), uSnow);` : ''}
            ${kind === 'tree' ? `
            float leaf = clamp((c.g - max(c.r, c.b)) * 8.0, 0.0, 1.0);
            c = mix(c, c * uLeaf, leaf);
            c = mix(c, vec3(grey), uSnow * 0.22);
            // snow caps on the lit tops of the crowns and boughs
            if (diffuseColor.a > 0.7 && lum > 0.12) c = mix(c, snowy, smoothstep(drift - 0.04, drift + 0.04, uSnow * 0.75 - 0.05) * 0.85);` : ''}
            ${kind === 'thing' ? (up ? `
            // roofs and lids take the snow whole, thinning down the slope's foot; walls only a little on their sills
            float lieT = smoothstep(drift - 0.12, drift + 0.06, uSnow * 1.35 - 0.12);
            if (diffuseColor.a > 0.7) c = mix(c, snowy, lieT * (smoothstep(0.35, 0.7, vUp) * 0.9 + (1.0 - step(0.35, vUp)) * step(0.9, grain) * 0.3));` : `
            if (diffuseColor.a > 0.7 && lum > 0.07) c = mix(c, snowy, smoothstep(drift - 0.05, drift + 0.05, uSnow * 0.9 - 0.08) * 0.8);`) : ''}
            diffuseColor.rgb = c;
          }`);
    };
    mat.customProgramCacheKey = () => 'season2-' + kind + (up ? '-up' : '');
    mat.needsUpdate = true;
    return mat;
  }

  return { set, patch, uniforms: U, snowAt };
}
