// Time of day: the colours and light levels of the city for any minute, and the sky dome.
// PHASES and skyAt() are plain numbers with no three.js objects, so node tests can read them.
import * as THREE from './three.module.js';

// zenith and horizon: the sky gradient; the horizon colour is also the haze that far streets fade to.
// glow: the lit side of the horizon (sunrise, sunset, or city light at night).
// key: sun or moon; ambient: light from the sky; bounce: light from the ground.
// neon: how hard signs, lamps and windows shine. stars and night run from 0 to 1.
export const PHASES = [
  { hour: 0, zenith: 0x081226, horizon: 0x1d4f6c, glow: 0x8c2c74, key: 0x9dbcff, keyPower: 0.55, ambient: 0x3f62a6, bounce: 0x2b1a40, fill: 0.85, neon: 1, stars: 1, night: 1 },
  { hour: 4.6, zenith: 0x0a142c, horizon: 0x24506e, glow: 0x8e3066, key: 0xa9c0ff, keyPower: 0.55, ambient: 0x4666a6, bounce: 0x2f2044, fill: 0.9, neon: 1, stars: 0.8, night: 1 },
  { hour: 6.2, zenith: 0x16264a, horizon: 0x5b6c8c, glow: 0xf08a6a, key: 0xffa87c, keyPower: 1.2, ambient: 0x6d88ba, bounce: 0x4a3a4c, fill: 1.15, neon: 0.92, stars: 0.1, night: 0.6 },
  { hour: 8, zenith: 0x1f4470, horizon: 0x7f9fb4, glow: 0xffb98a, key: 0xffc794, keyPower: 3.3, ambient: 0x7ca4d8, bounce: 0x4c4650, fill: 1.15, neon: 0.78, stars: 0, night: 0.25 },
  { hour: 12, zenith: 0x1c5f9e, horizon: 0x86b4cc, glow: 0xc6dcdc, key: 0xfff0da, keyPower: 3.9, ambient: 0x8ab4e0, bounce: 0x565457, fill: 1.3, neon: 0.6, stars: 0, night: 0 },
  { hour: 16.5, zenith: 0x25497c, horizon: 0x9aa3aa, glow: 0xffc27c, key: 0xffcf96, keyPower: 2.9, ambient: 0x84a3cc, bounce: 0x554a4c, fill: 1.35, neon: 0.7, stars: 0, night: 0.15 },
  { hour: 18.7, zenith: 0x19204f, horizon: 0x7c4468, glow: 0xff7f48, key: 0xff8e5c, keyPower: 2, ambient: 0x6470b4, bounce: 0x40294a, fill: 1.05, neon: 0.94, stars: 0.05, night: 0.6 },
  { hour: 20.2, zenith: 0x0c1434, horizon: 0x2a4a78, glow: 0xa83a78, key: 0x9ab4ff, keyPower: 0.5, ambient: 0x4a63aa, bounce: 0x332048, fill: 0.9, neon: 1, stars: 0.6, night: 1 },
  { hour: 24, zenith: 0x081226, horizon: 0x1d4f6c, glow: 0x8c2c74, key: 0x9dbcff, keyPower: 0.55, ambient: 0x3f62a6, bounce: 0x2b1a40, fill: 0.85, neon: 1, stars: 1, night: 1 },
];
const COLORS = ['zenith', 'horizon', 'glow', 'key', 'ambient', 'bounce'];
const LEVELS = ['keyPower', 'fill', 'neon', 'stars', 'night'];

// Linear-light colours of one phase, made once.
const RAMP = PHASES.map(phase => {
  const row = { hour: phase.hour };
  for (const name of COLORS) row[name] = new THREE.Color(phase[name]);
  for (const name of LEVELS) row[name] = phase[name];
  return row;
});

export function createSkyState() {
  const state = { hour: 0, sun: new THREE.Vector3(0, 1, 0), daylight: false };
  for (const name of COLORS) state[name] = new THREE.Color();
  for (const name of LEVELS) state[name] = 0;
  return state;
}

/** Writes the sky for `minutes` (0 to 1440, wraps) into `out` and returns it. */
export function skyAt(minutes, out = createSkyState()) {
  const hour = (((minutes % 1440) + 1440) % 1440) / 60;
  const next = RAMP.findIndex(row => hour < row.hour);
  const a = RAMP[next - 1], b = RAMP[next];
  let t = (hour - a.hour) / (b.hour - a.hour);
  t = t * t * (3 - 2 * t);
  out.hour = hour;
  for (const name of COLORS) out[name].copy(a[name]).lerp(b[name], t);
  for (const name of LEVELS) out[name] = a[name] + (b[name] - a[name]) * t;
  // The sun crosses at a slant to the street grid, so one side of every street is lit. After dark
  // the same lamp is the moon, high and nearly still.
  out.daylight = hour > 5.4 && hour < 19.6;
  const day = Math.min(1, Math.max(0, (hour - 5.4) / 14.2));
  const azimuth = out.daylight ? 0.5 + day * 2.5 : 2.2;
  const height = out.daylight ? 0.26 + 0.62 * Math.sin(Math.PI * day) : 1.02;
  out.sun.set(Math.cos(azimuth) * Math.cos(height), Math.sin(height), Math.sin(azimuth) * Math.cos(height));
  return out;
}

// Rain and wet streets are part of the night here: a shower most evenings, one before dawn, and
// the asphalt stays damp in between. `day` shifts the start so no two evenings match.
export function weatherAt(minutes, day = 1) {
  const m = ((minutes % 1440) + 1440) % 1440;
  const shift = ((day * 37) % 60) - 30;
  const ramp = (from, to) => Math.max(0, Math.min(1, (m - from) / 20, (to - m) / 25));
  const rain = Math.max(ramp(1215 + shift, 1335 + shift), ramp(170 + shift, 265 + shift));
  const damp = m >= 1110 ? Math.min(1, (m - 1110) / 80) : m <= 420 ? 1 : Math.max(0, 1 - (m - 420) / 150);
  return { rain, wet: Math.max(rain, 0.62 * damp) };
}

// GLSL shared by the dome and by the haze in js/city-shaders.js, so far streets melt into the sky.
export const SKY_GLSL = /* glsl */`
uniform vec3 ncZenith, ncHorizon, ncGlow;
uniform vec4 ncGlowDir;              // xz: where the glow sits, w: how strong it is
vec3 ncHaze(vec3 dir) {
  float side = dot(normalize(dir.xz + 1e-5), ncGlowDir.xz) * 0.5 + 0.5;
  return mix(ncHorizon, ncGlow, side * side * side * ncGlowDir.w);
}`;

const VERTEX = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;              // on the far plane, behind everything
}`;
const FRAGMENT = /* glsl */`
varying vec3 vDir;
${SKY_GLSL}
#ifdef NC_FULL_SKY
uniform sampler2D ncNoise;
uniform vec4 ncSky;                  // stars, night, cloud drift, rain
uniform vec3 ncSun, ncKey;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// One ring of distant towers: x is the angle in tower widths, y the height above the horizon.
vec2 towers(float x, float y, float seed, float tall) {
  float id = floor(x), h = hash(vec2(id, seed));
  h = tall * (0.25 + 0.75 * h * h);
  float gap = step(0.08, fract(x)) * step(fract(x), 0.9);
  float body = gap * step(y, h);
  vec2 cell = vec2(fract(x) * 7.0, y * 190.0);
  float on = step(0.62, hash(floor(cell) + id * 7.1 + seed));
  vec2 f = fract(cell);
  float pane = step(0.25, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.75);
  return vec2(body, body * on * pane);
}
#endif
void main() {
  vec3 dir = normalize(vDir);
  float up = max(dir.y, 0.0);
  vec3 haze = ncHaze(dir);
  vec3 color = mix(haze, ncZenith, pow(up, 0.42));
#ifdef NC_FULL_SKY
  color = mix(haze, ncZenith, 1.0 - exp(-up * 3.4));
  // clouds, lit from below by the city at night and by the sun in the day
  vec2 cloudUv = dir.xz / (up + 0.18);
  float cloud = texture2D(ncNoise, cloudUv * 0.045 + ncSky.z).r * 0.6 + texture2D(ncNoise, cloudUv * 0.13 - ncSky.z * 1.7).g * 0.4;
  cloud = smoothstep(0.46 - ncSky.w * 0.25, 0.8, cloud) * smoothstep(0.02, 0.3, up);
  vec3 lit = mix(mix(ncHorizon, vec3(1.0), 0.35), haze * 0.9 + ncGlow * 0.10, ncSky.y);
  color = mix(color, lit, cloud * mix(0.5, 0.42, ncSky.y));
  // sun or moon
  float facing = max(dot(dir, ncSun), 0.0);
  color += ncKey * (pow(facing, 900.0) * 3.0 + pow(facing, 24.0) * 0.10) * (1.0 - cloud * 0.8) * (1.0 - ncSky.w);
  // stars
  if (ncSky.x > 0.01) {
    vec2 grid = vec2(atan(dir.z, dir.x) * 58.0, dir.y * 90.0);
    vec2 cell = floor(grid), f = fract(grid) - 0.5;
    float seed = hash(cell);
    vec2 off = (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.7;
    float star = smoothstep(0.09, 0.0, length(f - off)) * step(0.93, seed);
    color += vec3(0.75, 0.85, 1.0) * star * (seed - 0.9) * 8.0 * ncSky.x * (1.0 - cloud) * smoothstep(0.12, 0.45, up);
  }
  // skyline: two rings, the far one paler
  float angle = atan(dir.z, dir.x) * 0.159155;
  vec2 far = towers(angle * 120.0, dir.y, 3.0, 0.17);
  vec2 near = towers(angle * 74.0 + 0.5, dir.y, 11.0, 0.12);
  vec3 windows = mix(vec3(1.0, 0.72, 0.42), vec3(0.35, 0.8, 1.0), hash(vec2(floor(angle * 74.0), 5.0)));
  color = mix(color, haze * 0.80, far.x * 0.75);
  color += windows * far.y * 0.16 * ncSky.y;
  color = mix(color, haze * 0.52, near.x * 0.8);
  color += windows * near.y * 0.38 * ncSky.y;
#endif
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The sky as one mesh drawn last among the solid things, so only visible sky costs pixels. */
export function createSkyDome(uniforms) {
  const material = new THREE.ShaderMaterial({
    name: 'City sky', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), material);
  dome.name = 'City sky';
  dome.frustumCulled = false;
  dome.matrixAutoUpdate = false;
  dome.renderOrder = 900;
  dome.setFull = full => {
    if (Boolean(material.defines.NC_FULL_SKY) === full) return;
    if (full) material.defines.NC_FULL_SKY = 1; else delete material.defines.NC_FULL_SKY;
    material.needsUpdate = true;
  };
  return dome;
}
