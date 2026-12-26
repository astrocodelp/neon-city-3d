// PULSE, the main room of Violet Hour: a DJ stage before a wall of light, an LED floor, two show podiums, a bar of lit
// bottles, a VIP corner and a gallery above it. One mesh per material; every moving light is a shader on two clocks.
import * as THREE from './three.module.js';
import { canvasTexture, createKit } from './casino-kit.js';
import { createDance } from './club-dance.js';
import { isLowEnd } from './settings.js';

const X = 5.98, Z = 4.98, H = 4.7;
const BLACK = 0x0c0d13, STONE = 0x1a1c25, WALNUT = 0x2e1a16, CHROME = 0x9aa2b0, GOLD = 0xc8974f, PLUM = 0x3d1236;
export const PODIUMS = [{ x: -3.55, z: -3.35 }, { x: 2.0, z: -3.35 }];
export const DECK = .52, FLOOR = { x0: -2.9, x1: 1.4, z0: -2.2, z1: 1.7 };
const VIP = { x: 4, z: -.7 }; // the table where the contract finds the guest list
const BEAT = 2.05;            // beats a second

const still = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const POINT = 'varying vec2 vUv; varying vec3 vAt; void main() { vUv = uv; vAt = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.); }';
const HEAD = 'precision highp float; varying vec2 vUv; varying vec3 vAt; uniform float time, pulse, ice;' +
  'vec3 hot() { return mix(vec3(1., .07, .42), vec3(.05, .8, 1.), ice); } vec3 cold() { return mix(vec3(.38, .12, 1.), vec3(.15, .3, 1.), ice); }' +
  'float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }';
const END = '\n#include <colorspace_fragment>\n';

function shaders(uniforms, word) {
  const make = (body, more = {}) => new THREE.ShaderMaterial({ uniforms: { ...uniforms, ...more.uniforms }, vertexShader: POINT, fragmentShader: `${more.pre ?? ''}${HEAD}${more.head ?? ''} void main() { ${body} ${END} }`, ...more.set });
  return {
    // The wall behind the DJ: bars of a spectrum that breathe with the beat, and the name in white light.
    screen: make(`
      vec2 cell = vec2(96., 40.), id = floor(vUv * cell), in_ = fract(vUv * cell) - .5;
      vec2 p = (id + .5) / cell;
      float bar = floor(p.x * 32.), high = .22 + .3 * abs(sin(bar * .7 + time * 2.1) * sin(bar * .23 - time * 1.3)) + .2 * pulse * rnd(vec2(bar, floor(time * 4.)));
      float level = step(abs(p.y - .5) * 1.7, high);
      vec3 c = mix(cold(), hot(), clamp(abs(p.y - .5) * 2.4 + .3 * sin(p.x * 6. + time), 0., 1.)) * (level * .75 + .06);
      float ring = abs(length((p - .5) * vec2(2.6, 1.)) - fract(time * ${BEAT / 2}) * 1.5); c += cold() * smoothstep(.06, 0., ring) * .5;
      float led = smoothstep(.5, .3, length(in_));
      float word = texture2D(name, vUv).r, halo = texture2D(name, vUv).g;
      gl_FragColor = vec4(mix(c * led * (1. - .8 * halo), hot() * .8 + .75, word) + hot() * halo * (.18 + .3 * pulse), 1.);`,
    { head: 'uniform sampler2D name;', uniforms: { name: { value: word } } }),
    // Glass tiles with light under them. Neighbours never burn alike, and the pattern steps on the beat.
    dance: make(`
      vec2 q = vec2(vAt.x, vAt.z) / .5375, id = floor(q), f = abs(fract(q) - .5);
      float step_ = floor(time * ${BEAT}), k = rnd(id + step_ * .37), was = rnd(id + (step_ - 1.) * .37), lit = mix(was, k, smoothstep(0., .25, fract(time * ${BEAT})));
      float wave = .5 + .5 * sin(length(id + 2.) * 1.3 - time * 3.);
      vec3 c = mix(cold(), hot(), wave) * (.1 + .85 * smoothstep(.45, .95, lit)) + .02;
      float edge = smoothstep(.485, .46, max(f.x, f.y)); c *= .55 + .45 * smoothstep(.7, .0, length(f) * 1.2);
      vec3 eye = normalize(cameraPosition - vAt); float shine = pow(1. - eye.y, 4.) * .22;
      gl_FragColor = vec4(c * edge + vec3(.05) * (1. - edge) + mix(cold(), hot(), .5) * shine, 1.);`),
    // Shafts of light: strong at the lamp, gone before the floor, softer at the rim.
    beam: make(`
      float rim = abs(dot(normalize(vN), normalize(cameraPosition - vAt)));
      float on = .55 + .45 * pulse; vec3 c = mix(hot(), cold(), step(.5, fract(kind)));
      gl_FragColor = vec4(c * pow(rim, 2.2) * pow(vUv.y, 1.6) * .34 * on, 1.);`,
    { head: 'varying vec3 vN; varying float kind;', set: { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 pivot; attribute float seed; uniform float time; varying vec2 vUv; varying vec3 vAt, vN; varying float kind;' +
        'mat3 lean(float a, float b) { float c = cos(a), s = sin(a), d = cos(b), t = sin(b); return mat3(d, 0., -t, 0., 1., 0., t, 0., d) * mat3(1., 0., 0., 0., c, s, 0., -s, c); }' +
        'void main() { vUv = uv; kind = seed * .5; mat3 m = lean(.42 * sin(time * .55 + seed * 1.7) + .12, seed * 2.4 + time * .22);' +
        'vN = m * normal; vAt = (modelMatrix * vec4(m * position + pivot, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.); }' } }),
    // LED strips: vUv.x runs along, vertex colour is not needed.
    strip: make('float run = .72 + .28 * sin(vAt.x * 1.4 + vAt.z * 1.4 - time * 4.); gl_FragColor = vec4(mix(cold(), hot(), .5 + .5 * sin(vAt.x * .6 - vAt.z * .5 + time * .8)) * run * (.95 + .45 * pulse), 1.);'),
  };
}

function nameTexture(q) {
  return Object.assign(canvasTexture(1024, 426, q, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 210px "Arial Black", Inter, system-ui, sans-serif';
    c.shadowColor = '#0f0'; c.shadowBlur = 46; c.fillStyle = '#0f0';
    for (let i = 0; i < 2; i++) c.fillText('PULSE', w / 2, h / 2, 880);
    c.shadowBlur = 0; c.fillStyle = '#ff0'; c.fillText('PULSE', w / 2, h / 2, 880);
  }), { colorSpace: THREE.NoColorSpace });
}

/** A dark room with coloured lamps and a few warm ones, for chrome and glass to reflect. */
function reflections() {
  const w = 64, h = 32, data = new Uint16Array(w * h * 4), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const up = j / (h - 1), k = (j * w + i) * 4;
    let r = .035 + up * .05, g = .03 + up * .03, b = .06 + up * .09;
    if (up > .7 && up < .82 && i % 8 < 2) { if (i % 16 < 8) { r += 5; g += .5; b += 2.4; } else { r += 1.2; g += .8; b += 5; } }
    if (up > .4 && up < .62 && i > 40 && i < 56) { r += 1.6; g += .35; b += 1.8; }
    if (up > .42 && up < .56 && i > 4 && i < 14) { r += 1.9; g += 1.1; b += .5; }
    [r, g, b, 1].forEach((v, n) => { data[k + n] = half(v); });
  }
  const map = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  map.mapping = THREE.EquirectangularReflectionMapping; map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  return map;
}

function shell(kit) {
  // Floor of polished stone, walls of dark felt panels between lit ribs, an open ceiling.
  kit.box('stone', 0, -.05, 0, X * 2, .1, Z * 2, 0x24252e).box('wall', 0, H + .05, 0, X * 2, .1, Z * 2, 0x08090d);
  for (const [half, x, z, ry] of [[X, 0, -Z, 0], [X, 0, Z, Math.PI], [Z, -X, 0, Math.PI / 2], [Z, X, 0, -Math.PI / 2]]) {
    const c = Math.cos(ry), s = Math.sin(ry), on = (along, y, out) => ({ x: x + along * c + out * s, y, z: z - along * s + out * c, ry });
    kit.add('wall', new THREE.PlaneGeometry(half * 2, H), on(0, H / 2, 0), 0x14151d);
    const n = Math.round(half * 2 / 1.2), pitch = half * 2 / n;
    for (let i = 0; i < n; i++) {
      for (const [y, h] of [[.78, 1.2], [2.12, 1.32], [3.52, 1.32]]) kit.add('soft', new THREE.BoxGeometry(pitch - .16, h, .06), on((i + .5) * pitch - half, y, .03), i % 2 ? 0x1c1a28 : 0x211a2a);
      if (i) kit.add('strip', new THREE.BoxGeometry(.022, H - .5, .02), on(i * pitch - half, H / 2, .02));
    }
    kit.add('metal', new THREE.BoxGeometry(half * 2, .1, .05), on(0, .05, .03), 0x40434e);
  }
  // Trusses with lamps.
  for (const z of [-3.1, -.3, 2.4]) {
    for (const [dy, dz] of [[0, -.13], [0, .13], [-.22, 0]]) kit.tube('metal', 0, H - .28 + dy, z + dz, .022, X * 2, 0x5d626f, 6, { rz: Math.PI / 2 });
    for (let i = 0; i < 24; i++) kit.tube('metal', i * .5 - 5.75, H - .39, z + (i % 2 ? .065 : -.065), .01, .28, 0x5d626f, 4, { rx: i % 2 ? .53 : -.53, rz: i % 4 < 2 ? .5 : -.5 });
  }
  // The way out: double door, lit frame.
  kit.box('gloss', 0, 1.3, Z - .06, 2.5, 2.6, .08, 0x08090e);
  for (const s of [-1, 1]) {
    kit.box('soft', s * .6, 1.28, Z - .11, 1.12, 2.46, .06, PLUM).tube('metal', s * .13, 1.2, Z - .19, .018, .9, GOLD, 8);
    kit.box('strip', s * 1.29, 1.32, Z - .1, .03, 2.64, .03);
  }
  kit.box('strip', 0, 2.65, Z - .1, 2.6, .03, .03);
}

function stage(kit) {
  // Riser, booth, decks, mixer, speaker stacks; the light wall hangs behind.
  kit.box('gloss', -.78, .2, -4.0, 4.1, .4, 1.9, BLACK).box('strip', -.78, .385, -3.04, 4.1, .025, .02).box('strip', -.78, .04, -3.04, 4.1, .02, .02);
  kit.add('screen', new THREE.PlaneGeometry(6.4, 2.66), { x: -.78, y: 2.95, z: -4.83 });
  kit.box('metal', -.78, 2.95, -4.88, 6.56, 2.82, .06, 0x23252d);
  kit.box('gloss', -.78, .86, -3.5, 2.1, .92, .16, 0x090a10).box('gloss', -.78, 1.34, -3.68, 2.2, .05, .62, 0x15161d);
  for (let i = 0; i < 9; i++) kit.box('strip', -.78 + (i - 4) * .22, .86, -3.41, .035, .2 + .56 * Math.abs(Math.cos(i * .9)), .01);
  for (const s of [-1, 1]) {
    kit.tube('metal', -.78 + s * .56, 1.385, -3.68, .19, .035, 0x30333c, 28).tube('gloss', -.78 + s * .56, 1.408, -3.68, .165, .012, 0x050507, 28);
    kit.tube('strip', -.78 + s * .56, 1.416, -3.68, .03, .006, 0xffffff, 10);
    kit.box('gloss', -.78 + s * .92, 1.5, -3.75, .3, .22, .02, 0x0b0c12, { rx: -.35, ry: -s * .3 });
    // Speaker stacks.
    for (const [y, r] of [[.78, .26], [1.5, .26], [2.12, .19]]) {
      const x = -.78 + s * 2.35, h = r * 2 + .16;
      kit.box('soft', x, y, -4.45, .72, h, .62, 0x111219).tube('metal', x, y, -4.13, r, .03, 0x3a3d47, 24, { rx: Math.PI / 2 });
      kit.turn('soft', x, y, -4.13, [[0, .0], [r * .3, .03], [r * .85, .0]].map(([a, b]) => [a, b + .02]), 0x08080b, 20, { rx: Math.PI / 2 });
    }
  }
  kit.box('gloss', -.78, 1.4, -3.68, .3, .05, .4, 0x23262f);
  for (let i = 0; i < 12; i++) kit.tube(i % 4 ? 'metal' : 'strip', -.87 + (i % 4) * .06, 1.435, -3.8 + Math.floor(i / 4) * .11, .012, .03, CHROME, 6);
}

function podium(kit, { x, z }, solid) {
  kit.turn('gloss', x, 0, z, [[.72, 0], [.72, .06], [.62, .1], [.62, DECK - .08], [.7, DECK - .05], [.7, DECK], [0, DECK]], BLACK, 36);
  for (const [y, r] of [[.075, .725], [DECK - .024, .705]]) kit.add('strip', new THREE.TorusGeometry(r, .012, 6, 40), { x, y, z, rx: Math.PI / 2 });
  kit.tube('chrome', x, (DECK + H) / 2, z - .3, .024, H - DECK, 0xffffff, 14).turn('chrome', x, DECK, z - .3, [[.1, 0], [.1, .015], [.03, .05]], 0xffffff, 18);
  solid(x, z, 1.3, 1.3);
}

function bar(kit, solid, low) {
  const x = -5.25, z = .35, long = 4.3;
  kit.box('gloss', x + .42, .53, z, .34, 1.06, long, 0x111219).box('stone', x + .42, 1.09, z, .62, .06, long + .12, 0x3a3038);
  kit.box('strip', x + .72, 1.045, z, .015, .02, long + .1).box('strip', x + .6, .1, z, .015, .02, long);
  for (let i = 0; i < 9; i++) kit.box('soft', x + .6, .56, z + (i - 4) * .47, .025, .78, .4, WALNUT);
  kit.tube('metal', x + .78, .2, z, .02, long, GOLD, 10, { rx: Math.PI / 2 });
  // Shelves of bottles before a glowing wall.
  kit.box('back', -X + .08, 1.98, z, .02, 1.75, long);
  const tones = [0xffb45a, 0xd9f0ff, 0x7fe08a, 0xff6f91, 0xb98cff, 0xffe0a0];
  for (let row = 0; row < 3; row++) {
    const y = 1.24 + row * .56;
    kit.box('metal', -X + .2, y, z, .26, .025, long, GOLD);
    const n = low ? 14 : 26;
    for (let i = 0; i < n; i++) {
      const tall = .24 + .1 * Math.abs(Math.sin(i * 2.7 + row)), r = .034 + .01 * Math.abs(Math.cos(i * 1.9 + row));
      kit.turn('bottle', -X + .21, y + .012, z - long / 2 + (i + .5) * long / n, [[r, 0], [r, tall * .62], [r * .4, tall * .78], [r * .36, tall], [0, tall]], tones[(i * 5 + row * 2) % 6], 9);
    }
  }
  for (const dz of [-1.6, -.8, 0, .8, 1.6]) {
    const sx = x + 1.15, sz = z + dz;
    kit.turn('metal', sx, 0, sz, [[.19, 0], [.19, .018], [.04, .05], [.024, .1], [.024, .68], [.1, .72]], CHROME, 16);
    kit.turn('soft', sx, .72, sz, [[.15, 0], [.185, .03], [.17, .08], [0, .1]], PLUM, 18);
    solid(sx, sz, .3, .3);
  }
  for (const dz of [-1.9, -.4, 1.2]) kit.turn('bottle', x + .5, 1.125, z + dz, [[0, 0], [.035, .004], [.006, .012], [.006, .09], [.05, .15], [.045, .2]], 0xe8f4ff, 12);
  solid(x + .1, z, 1.1, long + .1, 1.1);
}

function lounge(kit, solid) {
  // A deep corner sofa in quilted leather, the VIP table, lamps; above it the gallery with a glass front.
  const cushion = (x, z, w, d) => { kit.box('leather', x, .3, z, w, .24, d, 0x4a1540); kit.box('gloss', x, .1, z, w - .06, .16, d - .06, BLACK); };
  for (let i = 0; i < 4; i++) cushion(5.42, -2.1 + i * .82, .8, .8);
  for (let i = 0; i < 12; i++) kit.add('leather', new THREE.CapsuleGeometry(.13, .42, 4, 10), { x: 5.74, y: .72, z: -2.38 + i * .272, sx: .8, sz: 1.12 }, i % 2 ? 0x5a1a4e : 0x521747);
  kit.box('leather', 5.86, .72, -.88, .14, .72, 3.3, 0x3a1032);
  for (const z of [-2.56, .8]) kit.add('leather', new THREE.CapsuleGeometry(.12, .6, 4, 10), { x: 5.45, y: .5, z, rz: Math.PI / 2 }, 0x521747);
  solid(5.5, -.9, .9, 3.3);
  kit.box('stone', VIP.x, .57, VIP.z, .95, .05, .95, 0x4a3c48).turn('metal', VIP.x, 0, VIP.z, [[.3, 0], [.3, .02], [.05, .06], [.05, .5], [.2, .55]], GOLD, 20);
  kit.add('strip', new THREE.TorusGeometry(.31, .008, 6, 32), { x: VIP.x, y: .03, z: VIP.z, rx: Math.PI / 2 });
  solid(VIP.x, VIP.z, .7, .7, .6);
  kit.turn('metal', VIP.x - .3, .595, VIP.z - .28, [[.07, 0], [.1, .02], [.115, .2], [.1, .2]], CHROME, 18).turn('bottle', VIP.x - .3, .66, VIP.z - .28, [[.042, 0], [.042, .16], [.015, .24], [.015, .32], [0, .32]], 0x6fd08a, 10);
  // The gallery is above head height; two columns carry it.
  const y = 2.62, x0 = 4.0, z0 = -4.9, z1 = 3.2, mid = (z0 + z1) / 2, long = z1 - z0;
  kit.box('gloss', (x0 + X) / 2, y, mid, X - x0, .16, long, 0x15161e).box('strip', x0 - .005, y - .02, mid, .02, .03, long).box('metal', x0, y + 1.0, mid, .05, .04, long, GOLD);
  kit.box('glass', x0, y + .55, mid, .015, .86, long);
  for (let i = 0; i <= 7; i++) kit.tube('metal', x0, y + .54, z0 + .05 + i * (long - .1) / 7, .016, .92, GOLD, 8);
  for (const z of [-3.3, 2.7]) { kit.tube('metal', 4.35, y / 2, z, .09, y, 0x2b2d36, 16).add('strip', new THREE.TorusGeometry(.1, .012, 6, 24), { x: 4.35, y: 1.9, z, rx: Math.PI / 2 }); solid(4.35, z, .15, .15); }
  for (const z of [-2.2, -.7, .8]) kit.tube('warm', 5.0, y - .1, z, .07, .03, 0xffc890, 14);
  // Queue ropes at the entrance.
  for (const s of [-1, 1]) {
    for (const z of [2.5, 3.5]) kit.turn('metal', s * 1.15, 0, z, [[.14, 0], [.14, .02], [.03, .05], [.02, .1], [.02, .88], [.04, .92], [0, .97]], GOLD, 14);
    kit.add('soft', new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * 1.15, .85, 2.5), new THREE.Vector3(s * 1.15, .45, 3), new THREE.Vector3(s * 1.15, .85, 3.5)), 12, .024, 8), {}, 0x7a1048);
    solid(s * 1.15, 3, .1, 1.1);
  }
}

function beams(kit, low) {
  const lamps = [];
  for (const z of [-3.1, -.3, 2.4]) for (const x of low ? [-2.4, 1.2] : [-3.6, -1.7, .2, 2.1]) lamps.push([x, H - .62, z]);
  const parts = lamps.map(([x, y, z], i) => {
    const g = new THREE.CylinderGeometry(.07, .62, 4.4, low ? 12 : 22, 1, true).translate(0, -2.2, 0), n = g.attributes.position.count;
    g.setAttribute('pivot', new THREE.Float32BufferAttribute(Array(n).fill([x, y, z]).flat(), 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(Array(n).fill(i + 1), 1));
    kit.tube('gloss', x, y + .1, z, .1, .2, 0x101117, 14).box('gloss', x, y + .24, z, .26, .08, .16, 0x16171e).tube('strip', x, y, z, .075, .01, 0xffffff, 14);
    return g;
  });
  const count = parts.reduce((s, g) => s + g.index.count, 0), out = new THREE.BufferGeometry(), index = [];
  let base = 0;
  for (const g of parts) { for (const i of g.index.array) index.push(i + base); base += g.attributes.position.count; }
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['pivot', 3], ['seed', 1]]) out.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(g => [...g.attributes[name].array]), size));
  out.setIndex(index); parts.forEach(g => g.dispose());
  return count ? out : null;
}

export function createClubRoom({ quality = 'medium' } = {}) {
  const room = new THREE.Group(), solids = new THREE.Group(), low = isLowEnd(quality);
  const uniforms = { time: { value: 0 }, pulse: { value: .4 }, ice: { value: 0 } }, word = nameTexture(low ? .5 : 1);
  const standard = options => new THREE.MeshStandardMaterial({ vertexColors: true, ...options });
  const materials = {
    ...shaders(uniforms, word),
    stone: standard({ roughness: .16, metalness: .25 }), wall: standard({ roughness: .9 }), soft: standard({ roughness: .78, side: THREE.DoubleSide }),
    leather: standard({ roughness: .38 }), gloss: standard({ roughness: .2, metalness: .1 }), metal: standard({ metalness: 1, roughness: .28 }),
    chrome: standard({ metalness: 1, roughness: .07 }), bottle: standard({ roughness: .08, metalness: .15, transparent: true, opacity: .8 }),
    glass: standard({ color: 0x9fb4d8, roughness: .05, transparent: true, opacity: .14, depthWrite: false }),
    back: new THREE.MeshBasicMaterial({ color: 0xff9a4a, toneMapped: false }), warm: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  };
  const { beam, ...built } = materials, kit = createKit(built, low ? .6 : 1);
  const solid = (x, z, w, d, height = 1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, height, d)); m.position.set(x, height / 2, z); solids.add(m); };

  shell(kit); stage(kit); bar(kit, solid, low); lounge(kit, solid);
  for (const spot of PODIUMS) podium(kit, spot, solid);
  solid(-.78, -4.1, 5.6, 2.1);
  const w = FLOOR.x1 - FLOOR.x0, d = FLOOR.z1 - FLOOR.z0, cx = (FLOOR.x0 + FLOOR.x1) / 2, cz = (FLOOR.z0 + FLOOR.z1) / 2;
  kit.add('dance', new THREE.PlaneGeometry(w, d), { x: cx, y: .012, z: cz, rx: -Math.PI / 2 });
  for (const s of [-1, 1]) kit.box('metal', cx, .008, cz + s * d / 2, w + .06, .02, .04, CHROME).box('metal', cx + s * w / 2, .008, cz, .04, .02, d, CHROME);
  const shafts = beams(kit, low);
  kit.build(room);
  for (const mesh of room.children) mesh.name = mesh.name.replace('casino-', 'club-');
  if (shafts) { const m = new THREE.Mesh(shafts, beam); m.name = 'club-beams'; m.frustumCulled = false; m.renderOrder = 2; room.add(m); }
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(.34, low ? 2 : 4), new THREE.MeshStandardMaterial({ metalness: 1, roughness: .12, flatShading: true, color: 0xdfe6f5 }));
  ball.name = 'club-ball'; ball.position.set(cx, 3.55, cz); room.add(ball);

  const environment = reflections();
  let key = null, wash = null, dancers = [];
  Object.assign(room.userData, {
    solids,
    light(scene, first, fill) {
      const sky = scene.children.find(child => child.isHemisphereLight);
      scene.environment = environment; scene.background.set(0x05050a);
      sky.color.set(0x8f7cff); sky.groundColor.set(0x5a1c4c); sky.intensity = .75;
      key = first; key.intensity = 26; key.distance = 9; key.position.set(-.8, 2.9, -1.6);
      fill.color.set(0xffc08a); fill.intensity = 13; fill.distance = 6.5; fill.position.set(-3.9, 2.4, 1.6);
      wash = new THREE.PointLight(0x8a5cff, 26, 8); wash.position.set(2.9, 2.35, 1.3); // reaches the VIP corner and the doorman
      scene.add(wash);
    },
    /** Everyone with a dance for a role moves; the others stand and talk. */
    cast(people) {
      dancers = people.filter(p => p.role).map((p, i) => {
        const dance = createDance(p.model, { move: p.role, phase: i * .23, beat: BEAT / 2 });
        p.after = () => dance.restore();
        return dance;
      });
    },
    stage: { update(dt) {
      const calm = still();
      uniforms.time.value += calm ? dt * .12 : dt;
      const t = uniforms.time.value, beat = 1 - (t * BEAT) % 1;
      uniforms.pulse.value = calm ? .4 : beat * beat;
      if (key) {
        const ice = key.color.b > .9 && key.color.r < .5;
        uniforms.ice.value += ((ice ? 1 : 0) - uniforms.ice.value) * Math.min(1, dt * 4);
        key.intensity = calm ? 24 : 18 + 14 * uniforms.pulse.value;
        wash.color.set(ice ? 0x3f6bff : 0x7a4dff);
      }
      ball.rotation.y = t * .35;
      for (const dance of dancers) dance.apply(t);
    } },
    dispose() { environment.dispose(); word.dispose(); },
  });
  return room;
}
