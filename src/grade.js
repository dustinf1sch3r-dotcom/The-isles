// The look over the whole picture (iso): the scene is drawn into a target the size of the canvas, then laid on the
// screen through one pass that deepens the greens, blues and browns, warms the light a little and darkens the edges
// of the view. One pixel in, one pixel out (nearest), so the pixel art stays crisp. Settings can turn it off.
export function makeGrade(THREE, renderer) {
  const target = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.ShaderMaterial({
    uniforms: { tex: { value: target.texture }, uSize: { value: new THREE.Vector2(1, 1) }, uEdge: { value: 1 }, uMix: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      precision highp float;
      uniform sampler2D tex; uniform vec2 uSize; uniform float uEdge; uniform float uMix; varying vec2 vUv;
      vec3 toS(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      vec3 rgb2hsv(vec3 c) {
        vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
        vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
        vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
        float d = q.x - min(q.w, q.y), e = 1.0e-10;
        return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
      }
      vec3 hsv2rgb(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }
      // weight of a hue (in degrees) inside a band, soft at its ends
      float band(float h, float a, float b, float s) { return smoothstep(a - s, a, h) * (1.0 - smoothstep(b, b + s, h)); }
      void main() {
        vec3 c0 = toS(texture2D(tex, (floor(vUv * uSize) + 0.5) / uSize).rgb);
        vec3 c = c0; vec3 hsv = rgb2hsv(c);
        float H = hsv.x * 360.0, S = hsv.y, V = hsv.z;
        // greens, and the olive grass between yellow and green: toward a full leaf green, richer and a little deeper.
        // Wheat gold and thatch (under ~52 degrees) are left alone.
        float g = band(H, 60.0, 160.0, 12.0) * smoothstep(0.08, 0.22, S);
        H = mix(H, H + (100.0 - H) * 0.4, g);
        S = mix(S, min(1.0, S * 1.25 + 0.03), g);
        V = mix(V, V * (0.86 - 0.12 * smoothstep(0.45, 0.75, V)), g);
        // blues: deeper and fuller, the light shallows toward teal, the deeps toward a sea blue
        float b = band(H, 175.0, 250.0, 15.0) * smoothstep(0.08, 0.2, S);
        H = mix(H, mix(200.0, 186.0, smoothstep(0.45, 0.75, V)), b * 0.55);
        S = mix(S, min(1.0, S * 1.25 + 0.04), b);
        V = mix(V, V * 0.95, b);
        // browns (earth, soil, timber, bark): warmer and fuller in the darker tones
        float br = band(H, 15.0, 50.0, 10.0) * (1.0 - smoothstep(0.55, 0.85, V)) * smoothstep(0.1, 0.25, S);
        S = mix(S, min(1.0, S * 1.3), br);
        V = mix(V, V * 0.94, br);
        c = hsv2rgb(vec3(fract(H / 360.0), S, V));
        // a touch more contrast and a warm light
        c = clamp((c - 0.5) * 1.07 + 0.5, 0.0, 1.0);
        c *= vec3(1.03, 1.0, 0.95);
        // the edges of the view a little darker
        vec2 d = (vUv - 0.5) * vec2(uSize.x / uSize.y, 1.0);
        float r = length(d) / length(vec2(0.5 * uSize.x / uSize.y, 0.5));
        c *= 1.0 - uEdge * 0.32 * smoothstep(0.55, 1.05, r);
        gl_FragColor = vec4(mix(c0, clamp(c, 0.0, 1.0), uMix), 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  scene.add(quad);
  const size = new THREE.Vector2();
  return {
    mat,
    // draw the scene through the grade (on) or straight to the screen (off)
    render(sc, camera, on) {
      if (!on) { renderer.setRenderTarget(null); renderer.render(sc, camera); return; }
      renderer.getDrawingBufferSize(size);
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      mat.uniforms.uSize.value.copy(size);
      renderer.setRenderTarget(target);
      renderer.render(sc, camera);
      renderer.setRenderTarget(null);
      renderer.render(scene, cam);
    },
  };
}
