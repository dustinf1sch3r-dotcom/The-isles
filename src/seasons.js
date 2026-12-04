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
  // snow: none until late autumn, deep by midwinter, thawing through late winter, gone when spring comes
  const snowAt = p => (p < 1 ? 0 : Math.min(smooth(2.7, 3.35, p), 1 - smooth(3.55, 4, p)));   // spring opens bare (the thaw ends with winter)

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
            return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
          float snowH(vec2 p) { return vnoise(p / 16.0) * 0.6 + vnoise(p / 6.0) * 0.28 + vnoise(p / 2.2) * 0.12; }
          // wind-carved drift ridges, long across the west wind, for the surface's light and shade
          float driftR(vec2 p) { float n = vnoise(p * vec2(0.09, 0.035) + vnoise(p / 11.0) * 1.3); return 1.0 - abs(n * 2.0 - 1.0); }`)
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
              // ways (roads, tracks, the green) are bare tan earth: trodden to slush and wheel marks, not drifted over
              float way = smoothstep(0.02, 0.08, c.r - c.g) * smoothstep(0.08, 0.16, c.r - c.b);
              c *= uGround;
              c = mix(c, vec3(grey), uSnow * 0.25);                       // the colours wash out under the cold
              // how deep the snow lies: broad drifts and a finer lumpiness, rising with the season
              float h0 = snowH(vWp);
              float depth = uSnow * 1.55 - 0.12 - h0 * 0.95;
              float thick = clamp(depth * 3.5, 0.0, 1.0);
              // the drift's surface lit from the west and above: a slope facing east falls into cool blue shade
              float hx = snowH(vWp + vec2(0.5, 0.0)) - snowH(vWp - vec2(0.5, 0.0)) + (driftR(vWp + vec2(0.5, 0.0)) - driftR(vWp - vec2(0.5, 0.0))) * 0.5;
              float hy = snowH(vWp + vec2(0.0, 0.5)) - snowH(vWp - vec2(0.0, 0.5)) + (driftR(vWp + vec2(0.0, 0.5)) - driftR(vWp - vec2(0.0, 0.5))) * 0.5;
              vec3 nrm = normalize(vec3(-hx * 28.0, -hy * 28.0, 1.0));
              float light = dot(nrm, normalize(vec3(-0.75, -0.35, 1.0)));
              // wind ripples across the deep snow, bent by the drifts
              float rip = sin(dot(vWp, vec2(0.55, 0.3)) * 1.7 + vnoise(vWp / 6.0) * 7.0);
              light += rip * 0.05 * thick + (grain - 0.5) * 0.05;
              // in steps, as pixel art shades it: sunlit, plain, blue shade, deep shade
              float st_ = light > 0.7 ? 0.0 : light > 0.52 ? 1.0 : 2.0;
              vec3 sn = st_ < 0.5 ? vec3(0.96, 0.96, 0.94) : st_ < 1.5 ? vec3(0.8, 0.85, 0.93) : vec3(0.6, 0.68, 0.86);
              sn *= 0.98 + 0.05 * vnoise(vWp / 30.0);
              if (grain > 0.994 && st_ < 0.5) sn = vec3(1.0);
            // a glint where the sun catches it
              // thin snow lets the ground's own darker strokes through: tufts, stones, furrows, the field's ridges
              float dk = clamp((0.2 - lum) / 0.12, 0.0, 1.0);
              float shows = step(thick * 1.2 + grain * 0.3 + 0.05, dk);
              vec3 under = c * vec3(0.8, 0.84, 0.92);     // what pokes through, damp and dark
              float lie = depth > 0.0 ? 1.0 : 0.0;
              // the ragged edge of a patch, dithered on the art's pixel rather than a clean line
              lie *= step(grain * 0.06, depth + 0.02);
              vec3 snowC = mix(sn, under, shows);
              snowC = mix(snowC, mix(sn, vec3(0.66, 0.71, 0.8), 0.35), (1.0 - thick) * 0.18 * (1.0 - shows));
              // on the ways: trodden snow, brown slush in the ruts and footmarks
              float rut = vnoise(vWp * vec2(0.35, 1.4)) * 0.55 + vnoise(px * 0.8) * 0.3 + grain * 0.15;
              vec3 mud = c * vec3(0.62, 0.6, 0.62);
              vec3 trod = vec3(0.78, 0.78, 0.77);
              vec3 slush = rut > 0.62 ? trod : rut > 0.45 ? mix(trod, mud, 0.55) : mud;
              c = mix(c, snowC, lie * (1.0 - way * 0.8));
              c = mix(c, slush, way * smoothstep(0.15, 0.6, uSnow));
            } else c *= mix(vec3(1.0), vec3(0.86, 0.9, 0.96), uSnow);` : ''}
            ${kind === 'tree' ? `
            float leaf = clamp((c.g - max(c.r, c.b)) * 8.0, 0.0, 1.0);
            c = mix(c, c * uLeaf, leaf);
            c = mix(c, vec3(grey), uSnow * 0.22);
            // snow caps on the lit tops of the crowns and boughs: white where the leaves catch the light, blue-grey a step in
            if (diffuseColor.a > 0.7) {
              // snow settles on the top of each spray and tier: where the art above is open air or a darker hollow,
              // a cap a few pixels deep, lit white on top, blue-grey along its lower edge
              vec2 tx = 1.0 / vec2(textureSize(map, 0));
              float capT = smoothstep(0.15, 0.5, uSnow);
              float cap = 0.0;
              for (int k = 1; k <= 6; k++) {
                vec4 a_ = textureLod(map, vMapUv - vec2(0.0, tx.y * float(k) * 2.0), 0.0);
                float la = dot(a_.rgb, vec3(0.3, 0.55, 0.15));
                float open_ = a_.a < 0.5 ? 1.0 : smoothstep(0.7, 0.5, la / max(lum, 0.01));
                cap = max(cap, open_ * (1.0 - float(k - 1) / (1.5 + uSnow * 4.0)));
              }
              cap = step(0.5 - grain * 0.2, cap * capT);
              vec3 capC = mix(vec3(0.7, 0.76, 0.86), vec3(0.96, 0.95, 0.9), smoothstep(0.08, 0.2, lum));
              c = mix(c, capC, cap);
              // and a light frosting over the lit leaves
              c = mix(c, vec3(0.88, 0.9, 0.93), capT * smoothstep(0.14, 0.22, lum) * step(0.6, grain) * 0.5);
            }` : ''}
            ${kind === 'thing' ? (up ? `
            // roofs and lids: an even blanket once the snow comes, the courses of tile or thatch faintly under it,
            // a few bare patches early and late; walls only a little on their sills
            float cover = smoothstep(0.12, 0.45, uSnow) * (1.0 - step(drift, 0.42 - uSnow) * 0.8);
            // the blanket in soft lumps, lit side white, shade side blue, the face's own light deciding which (lum of the art)
            float lump = vnoise(vWp * 0.6) * 0.6 + vnoise(vWp * 1.7) * 0.4;
            float rl = clamp(lum * 2.4 + (lump - 0.5) * 0.5, 0.0, 1.0);
            vec3 roofSnow = rl > 0.62 ? vec3(0.96, 0.96, 0.93) : rl > 0.38 ? vec3(0.84, 0.87, 0.93) : vec3(0.66, 0.72, 0.86);
            if (grain > 0.985 && rl > 0.62) roofSnow = vec3(1.0);
            float upF = smoothstep(0.35, 0.7, vUp);
            if (diffuseColor.a > 0.7) c = mix(c, roofSnow, cover * upF * 0.95 + (1.0 - step(0.35, vUp)) * step(0.93, grain) * uSnow * 0.3);` : `
            if (diffuseColor.a > 0.7 && lum > 0.07) c = mix(c, snowy, smoothstep(drift - 0.05, drift + 0.05, uSnow * 0.9 - 0.08) * 0.8);`) : ''}
            diffuseColor.rgb = c;
          }`);
    };
    mat.customProgramCacheKey = () => 'season3-' + kind + (up ? '-up' : '');
    mat.needsUpdate = true;
    return mat;
  }

  return { set, patch, uniforms: U, snowAt };
}
