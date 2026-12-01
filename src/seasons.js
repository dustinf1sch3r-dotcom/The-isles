// The look of the year: colours drift slowly from season to season, and snow comes in late autumn,
// lies through the winter and melts in early spring. Done in the shaders of the map's own materials,
// so nothing is redrawn: one shared set of uniforms is moved a little every frame.
//
// The year runs p = 0..4: 0 spring, 1 summer, 2 autumn, 3 winter (p = season + share of the season gone).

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
  function patch(mat, kind) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWp;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 sp_ = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            sp_ = instanceMatrix * sp_;
          #endif
          vec4 wp_ = modelMatrix * sp_;
          vWp = wp_.xy + vec2(0.0, wp_.z);  // upright things (iso) take their grain up the face, not in streaks down it`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vWp;
          uniform float uSnow; uniform vec3 uGround; uniform vec3 uLeaf;
          float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            vec3 c = diffuseColor.rgb;
            float lum = dot(c, vec3(0.3, 0.55, 0.15));
            vec2 px = (floor(vWp * 2.0) + 0.5) / 2.0;  // snow grain at the art's fine pixels (RES 2)
            float grain = h21(px), patchy = vnoise(px / 16.0) * 0.55 + vnoise(px / 6.0) * 0.3 + grain * 0.15;
            // snow takes its tone from what it lies on: that colour drained and lifted toward the map's warm
            // parchment white, lighter where the art is lighter, so it reads as part of the ground, not a sheet over it
            float grey = dot(c, vec3(0.33, 0.45, 0.22));
            vec3 snowy = mix(vec3(grey), vec3(0.8, 0.78, 0.7), 0.62) * (0.92 + 0.35 * clamp(lum * 2.0, 0.0, 1.0));
            ${kind === 'ground' ? `
            bool water = c.b > c.r + 0.06 && c.b > c.g;
            if (!water) {
              c *= uGround;
              // a dusting: the colours wash out a little, and drifts gather in soft patches that still let the ground show
              c = mix(c, mix(vec3(grey), snowy, 0.4), uSnow * 0.3);
              if (patchy < uSnow * 0.55 - 0.02) c = mix(c, snowy, 0.55);
            } else c *= mix(vec3(1.0), vec3(0.86, 0.9, 0.96), uSnow);` : ''}
            ${kind === 'tree' ? `
            float leaf = clamp((c.g - max(c.r, c.b)) * 8.0, 0.0, 1.0);
            c = mix(c, c * uLeaf, leaf);
            c = mix(c, vec3(grey), uSnow * 0.25);
            if (diffuseColor.a > 0.7 && lum > 0.05 && patchy < uSnow * 0.5 - 0.03) c = mix(c, snowy, 0.45);` : ''}
            ${kind === 'thing' ? `
            if (diffuseColor.a > 0.7 && lum > 0.07 && patchy < uSnow * 0.55 - 0.03) c = mix(c, snowy, 0.5);` : ''}
            diffuseColor.rgb = c;
          }`);
    };
    mat.customProgramCacheKey = () => 'season-' + kind;
    mat.needsUpdate = true;
    return mat;
  }

  return { set, patch, uniforms: U, snowAt };
}
