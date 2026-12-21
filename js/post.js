// The finished picture on Medium and High: draw the scene into a high dynamic range target, let the
// bright parts bleed (bloom), mirror the street in wet asphalt (High), then tone map once to the
// screen. js/settings.js picks the options per preset; Low never creates any of this.
//
// Cost per frame on top of the scene, at w x h drawing-buffer pixels:
//   Medium: 7 small passes (0.17 screens of pixels in total) and one full-screen pass.
//   High:   11 small passes (0.67 screens), a half-size mirror pass (only when wet) and one
//           full-screen pass.
// If the browser cannot render to float targets, createPost returns null and the caller draws directly.
import * as THREE from './three.module.js';

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// 13 taps, weighted by brightness on the first step so a single hot pixel cannot flicker.
const DOWN = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 texel;
uniform vec2 knee;                   // threshold and softness; x < 0 passes everything
vec3 pick(vec2 o) { return min(texture2D(tSource, vUv + o * texel).rgb, vec3(24.0)); }
vec3 soft(vec3 c) {
  float b = max(c.r, max(c.g, c.b));
  float s = clamp(b - knee.x + knee.y, 0.0, 2.0 * knee.y);
  s = s * s / (4.0 * knee.y + 1e-4);
  return c * max(s, b - knee.x) / max(b, 1e-4);
}
float weigh(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
void main() {
  if (knee.x >= 0.0) {
    vec3 a = soft(pick(vec2(-1.0, -1.0))), b = soft(pick(vec2(1.0, -1.0))), c = soft(pick(vec2(-1.0, 1.0))), d = soft(pick(vec2(1.0, 1.0)));
    float wa = weigh(a), wb = weigh(b), wc = weigh(c), wd = weigh(d);
    gl_FragColor = vec4((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd), 1.0);
    return;
  }
  vec3 c = pick(vec2(0.0)) * 0.125;
  c += (pick(vec2(-2.0, -2.0)) + pick(vec2(2.0, -2.0)) + pick(vec2(-2.0, 2.0)) + pick(vec2(2.0, 2.0))) * 0.03125;
  c += (pick(vec2(-2.0, 0.0)) + pick(vec2(2.0, 0.0)) + pick(vec2(0.0, -2.0)) + pick(vec2(0.0, 2.0))) * 0.0625;
  c += (pick(vec2(-1.0, -1.0)) + pick(vec2(1.0, -1.0)) + pick(vec2(-1.0, 1.0)) + pick(vec2(1.0, 1.0))) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;
const UP = /* glsl */`
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 texel;
uniform float gain;
void main() {
  vec3 c = texture2D(tSource, vUv).rgb * 4.0;
  c += (texture2D(tSource, vUv + texel * vec2(1.0, 0.0)).rgb + texture2D(tSource, vUv - texel * vec2(1.0, 0.0)).rgb
      + texture2D(tSource, vUv + texel * vec2(0.0, 1.0)).rgb + texture2D(tSource, vUv - texel * vec2(0.0, 1.0)).rgb) * 2.0;
  c += texture2D(tSource, vUv + texel).rgb + texture2D(tSource, vUv - texel).rgb
     + texture2D(tSource, vUv + texel * vec2(1.0, -1.0)).rgb + texture2D(tSource, vUv + texel * vec2(-1.0, 1.0)).rgb;
  gl_FragColor = vec4(c / 16.0 * gain, 1.0);
}`;

// The street is two flat planes, road (y = 0) and pavement (y = 0.4), so a mirror ray only needs the
// depth buffer: walk it across the screen and take the colour where it passes behind something.
const FLOOR = /* glsl */`
uniform sampler2D tDepth;
uniform mat4 unproject;
uniform vec3 eye;
vec3 worldAt(vec2 uv, float depth) {
  vec4 p = unproject * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float isFloor(vec3 p) {
  float slack = 0.035 + 0.0012 * distance(p, eye);
  return p.y < 0.2 ? smoothstep(slack * 2.0, slack, abs(p.y)) : smoothstep(slack * 2.0, slack, abs(p.y - 0.4));
}`;
const MIRROR = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene, tNoise;
uniform mat4 project;
uniform vec2 zRange;
uniform float time;
${FLOOR}
float viewZ(float depth) { return zRange.x * zRange.y / (zRange.y - depth * (zRange.y - zRange.x)); }
void main() {
  gl_FragColor = vec4(0.0);
  float depth = texture2D(tDepth, vUv).x;
  if (depth >= 0.99999) return;
  vec3 p = worldAt(vUv, depth);
  if (isFloor(p) < 0.05) return;
  vec3 ray = normalize(p - eye);
  vec2 ripple = texture2D(tNoise, p.xz * 0.31 + time * 0.02).rg - 0.5;
  vec3 bounce = normalize(vec3(ray.x + ripple.x * 0.035, abs(ray.y) + 0.004, ray.z + ripple.y * 0.035));
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float stride = 0.35 + 0.012 * distance(p, eye);
  float t = stride * (0.4 + jitter);
  float previous = 0.0;
  for (int i = 0; i < 26; i++) {
    vec3 q = p + bounce * t;
    vec4 c = project * vec4(q, 1.0);
    vec2 uv = c.xy / c.w * 0.5 + 0.5;
    if (c.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y > 1.0) return;
    float behind = c.w - viewZ(texture2D(tDepth, uv).x);
    if (behind > 0.0 && behind < stride * 1.6 + t * 0.12) {
      // one secant step back towards the surface
      float back = stride * behind / max(behind - previous, 1e-3);
      c = project * vec4(p + bounce * (t - clamp(back, 0.0, stride)), 1.0);
      uv = c.xy / c.w * 0.5 + 0.5;
      vec2 edge = smoothstep(vec2(0.0), vec2(0.08), uv) * smoothstep(vec2(1.0), vec2(0.92), uv);
      gl_FragColor = vec4(min(texture2D(tScene, uv).rgb, vec3(8.0)), edge.x * edge.y * smoothstep(26.0, 20.0, float(i)));
      return;
    }
    previous = behind;
    stride *= 1.17;
    t += stride;
  }
}`;
const FINISH = /* glsl */`
varying vec2 vUv;
uniform sampler2D tScene, tBloom;
uniform float bloom;
#ifdef MIRROR
uniform sampler2D tMirror, tNoise;
uniform vec2 mirrorTexel;
uniform float wet;
${FLOOR}
#endif
void main() {
  vec3 color = texture2D(tScene, vUv).rgb;
#ifdef MIRROR
  if (wet > 0.01) {
    float depth = texture2D(tDepth, vUv).x;
    vec3 p = worldAt(vUv, depth);
    float floorAmount = depth < 0.99999 ? isFloor(p) : 0.0;
    if (floorAmount > 0.0) {
      // the same puddles as js/city-shaders.js
      vec4 n1 = texture2D(tNoise, p.xz * 0.021), n2 = texture2D(tNoise, p.xz * 0.17);
      float puddle = smoothstep(0.60, 0.74, n1.g * 0.72 + n2.b * 0.16 + wet * 0.20) * smoothstep(0.25, 0.7, wet);
      float graze = abs(normalize(p - eye).y);
      float fresnel = 0.05 + 0.95 * pow(1.0 - graze, 4.0);
      // rough film: smear the mirror down the screen; standing water: keep it sharp
      float spread = mix(3.2, 0.6, puddle);
      vec4 m = vec4(0.0);
      for (int i = -2; i <= 2; i++) {
        float o = float(i);
        vec4 s = texture2D(tMirror, vUv + mirrorTexel * vec2(o * 0.45, o) * spread);
        m += vec4(s.rgb * s.a, s.a) * (3.0 - abs(o));
      }
      color += m.rgb / 9.0 * fresnel * floorAmount * wet * mix(0.55, 1.0, puddle);
    }
  }
#endif
  color += texture2D(tBloom, vUv).rgb * bloom;
  vec2 v = vUv - 0.5;
  color *= 1.0 - dot(v, v) * 0.42;
  float grey = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = max(mix(vec3(grey), color, 1.10), 0.0);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Half a step of noise hides the bands an 8-bit night sky would show.
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}`;

/** Sizes of the bloom chain: the first step divides by `divide`, each next one by two. */
export function bloomSizes(width, height, { divide = 2, levels = 5 } = {}) {
  const sizes = [];
  for (let i = 0; i < levels; i++) {
    const d = divide * 2 ** i;
    sizes.push([Math.max(2, Math.floor(width / d)), Math.max(2, Math.floor(height / d))]);
  }
  return sizes;
}

export function createPost(renderer, { bloom, mirror = false, noise = null, samples = 4 }) {
  const gl = renderer.getContext();
  if (!gl.getExtension('EXT_color_buffer_float') && !(gl.getExtension('EXT_color_buffer_half_float'))) return null;
  const { divide, levels, strength, threshold } = bloom;
  // 32-bit float colour (no alpha) costs the same memory as the normal screen buffer. High keeps
  // 16 bits per channel, because night skies need the extra blue steps.
  const packed = !mirror;
  const target = (w, h, extra = {}) => {
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...extra });
    if (packed) { rt.texture.format = 'RGB'; rt.texture.internalFormat = 'R11F_G11F_B10F'; }
    return rt;
  };
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);
  const sceneTarget = target(size.x, size.y, { samples, depthBuffer: true });
  sceneTarget.texture.name = 'City HDR';
  if (mirror) sceneTarget.depthTexture = new THREE.DepthTexture(size.x, size.y);
  const chain = bloomSizes(size.x, size.y, bloom).map(([w, h]) => target(w, h));
  const mirrorTarget = mirror ? target(size.x >> 1, size.y >> 1) : null;

  const stage = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const quad = new THREE.Mesh(geometry);
  quad.frustumCulled = false;
  stage.add(quad);
  stage.matrixWorldAutoUpdate = false;
  const pass = (name, fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
    name, vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([key, value]) => [key, { value }])), ...extra,
  });
  const down = pass('Bloom down', DOWN, { tSource: null, texel: new THREE.Vector2(), knee: new THREE.Vector2() });
  const up = pass('Bloom up', UP, { tSource: null, texel: new THREE.Vector2(), gain: 1 }, { blending: THREE.AdditiveBlending, transparent: true });
  const floor = { tDepth: sceneTarget.depthTexture, unproject: new THREE.Matrix4(), eye: new THREE.Vector3() };
  const mirrorPass = mirror ? pass('Wet mirror', MIRROR, { tScene: sceneTarget.texture, tNoise: noise, project: new THREE.Matrix4(), zRange: new THREE.Vector2(), time: 0, ...floor }) : null;
  const finish = pass('Finish', FINISH, {
    tScene: sceneTarget.texture, tBloom: chain[0].texture, bloom: strength,
    ...(mirror ? { tMirror: mirrorTarget.texture, tNoise: noise, mirrorTexel: new THREE.Vector2(1 / mirrorTarget.width, 1 / mirrorTarget.height), wet: 0, ...floor } : {}),
  }, { toneMapped: true, defines: mirror ? { MIRROR: 1 } : {} });

  const draw = (material, to) => { quad.material = material; renderer.setRenderTarget(to); renderer.render(stage, flat); };
  const api = {
    sceneTarget, chain, passes: 0, wet: 0, time: 0, bloomScale: 1,
    get size() { return [sceneTarget.width, sceneTarget.height]; },
    /** Follow the canvas: window resize, pixel ratio and dynamic resolution all end up here. */
    resize() {
      renderer.getDrawingBufferSize(size);
      if (size.x === sceneTarget.width && size.y === sceneTarget.height) return false;
      sceneTarget.setSize(size.x, size.y);
      bloomSizes(size.x, size.y, bloom).forEach(([w, h], i) => chain[i].setSize(w, h));
      if (mirror) {
        mirrorTarget.setSize(size.x >> 1, size.y >> 1);
        finish.uniforms.mirrorTexel.value.set(1 / mirrorTarget.width, 1 / mirrorTarget.height);
      }
      return true;
    },
    render(scene, camera) {
      api.resize();
      const { info, autoClear } = renderer;
      // renderer.info counts the whole frame, not just the last pass.
      const { autoReset } = info;
      info.autoReset = false;
      info.reset();
      const shadowUpdate = renderer.shadowMap.autoUpdate;
      try {
        renderer.setRenderTarget(sceneTarget);
        renderer.render(scene, camera);
        renderer.shadowMap.autoUpdate = false;
        api.passes = 1;
        let source = sceneTarget;
        chain.forEach((to, i) => {
          down.uniforms.tSource.value = source.texture;
          // The first step may shrink by four, so its four taps sit a full source pixel apart.
          down.uniforms.texel.value.set((i ? 1 : divide / 2) / source.width, (i ? 1 : divide / 2) / source.height);
          down.uniforms.knee.value.set(i ? -1 : threshold, threshold * 0.6);
          draw(down, to); api.passes++;
          source = to;
        });
        renderer.autoClear = false;
        for (let i = levels - 1; i > 0; i--) {
          up.uniforms.tSource.value = chain[i].texture;
          up.uniforms.texel.value.set(1 / chain[i].width, 1 / chain[i].height);
          up.uniforms.gain.value = 0.85;
          draw(up, chain[i - 1]); api.passes++;
        }
        renderer.autoClear = autoClear;
        if (mirror) {
          floor.unproject.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
          floor.eye.setFromMatrixPosition(camera.matrixWorld);
          finish.uniforms.wet.value = api.wet;
          if (api.wet > 0.01) {
            const u = mirrorPass.uniforms;
            u.project.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            u.zRange.value.set(camera.near, camera.far);
            u.time.value = api.time;
            draw(mirrorPass, mirrorTarget); api.passes++;
          }
        }
        finish.uniforms.bloom.value = strength * api.bloomScale;
        draw(finish, null); api.passes++;
      } finally {
        renderer.setRenderTarget(null);
        renderer.autoClear = autoClear;
        renderer.shadowMap.autoUpdate = shadowUpdate;
        info.autoReset = autoReset;
      }
    },
    /** False when the driver refuses the target, checked once after the first frame. */
    complete() {
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(sceneTarget);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      renderer.setRenderTarget(chain[0]);
      const small = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      renderer.setRenderTarget(was);
      return ok && small;
    },
    dispose() {
      sceneTarget.depthTexture?.dispose();
      for (const rt of [sceneTarget, mirrorTarget, ...chain]) rt?.dispose();
      for (const material of [down, up, mirrorPass, finish]) material?.dispose();
      geometry.dispose();
    },
  };
  return api;
}
