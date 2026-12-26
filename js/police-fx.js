// Everything a shot leaves in the world, for police, crew mates and the player alike: muzzle flash, a short
// bullet streak that flies, smoke, dust, sparks and marks on walls. No beams: the streak is under 3 m long
// and gone in a few frames. All of it is two meshes (glowing and not) of pooled squares, so a firefight
// costs two draw calls and allocates nothing.
import * as THREE from './three.module.js';

const CELL = 64, CELLS = 4, STREAK = 0, FLASH = 1, PUFF = 2, MARK = 3;
const SPEED = 240, LENGTH = 2.6;       // m/s and m of a streak: fast enough to read as a bullet
const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function smooth(x, y) { // value noise
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (noise(i, j) * (1 - u) + noise(i + 1, j) * u) * (1 - v) + (noise(i, j + 1) * (1 - u) + noise(i + 1, j + 1) * u) * v;
}
/** Four pictures in a row: streak, flash, smoke, bullet mark. Drawn here, so nothing is downloaded. */
function drawAtlas() {
  const data = new Uint8Array(CELL * CELLS * CELL * 4);
  for (let cell = 0; cell < CELLS; cell++) for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const x = (i + .5) / CELL * 2 - 1, y = (j + .5) / CELL * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x);
    let light = 1, alpha = 0;
    if (cell === STREAK) alpha = Math.exp(-y * y * 14) * Math.max(0, 1 - x * x) ** 1.2;
    if (cell === FLASH) { // a hot core with uneven tongues
      const tongue = .34 + .5 * Math.max(0, Math.cos(a * 2.5 + .6)) ** 6 + .3 * Math.max(0, Math.cos(a * 3.5 + 2)) ** 8 + .14 * smooth(a * 3 + 9, 3);
      alpha = Math.min(1, Math.max(0, 1 - r / tongue) * 1.9 + Math.exp(-r * r * 26));
    }
    if (cell === PUFF) alpha = Math.max(0, 1 - r) ** .8 * (.35 + .65 * (smooth(i / 9, j / 9) * .6 + smooth(i / 4 + 7, j / 4) * .4));
    if (cell === MARK) { const edge = .3 + .16 * smooth(a * 4 + 20, 5), chip = .62 + .3 * smooth(a * 2.2 + 40, 8); alpha = r < edge ? .95 : Math.max(0, 1 - r / chip) * .8; light = r < edge ? .03 : .55; }
    const o = (j * CELL * CELLS + cell * CELL + i) * 4, shade = Math.round(light * 255), edge = Math.min(1, (1 - Math.max(Math.abs(x), Math.abs(y))) * 8);
    data[o] = data[o + 1] = data[o + 2] = shade; data[o + 3] = Math.round(Math.min(1, alpha) * edge * 255);
  }
  const map = new THREE.DataTexture(data, CELL * CELLS, CELL);
  map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  return map;
}
let atlas = null;
/** For the flash on the gun in the player's own hand. */
export function flashMaterial() {
  const map = (atlas ??= drawAtlas()).clone();
  map.repeat.set(1 / CELLS, 1); map.offset.set(FLASH / CELLS, 0); map.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map, color: 0xffd9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
}

/** Room for `size` squares in one mesh. Each square is a middle and two half sides. */
function squares(name, size, glow) {
  const g = new THREE.BufferGeometry(), index = [];
  const position = new THREE.BufferAttribute(new Float32Array(size * 12), 3), uv = new THREE.BufferAttribute(new Float32Array(size * 8), 2), color = new THREE.BufferAttribute(new Float32Array(size * 16), 4);
  for (const a of [position, uv, color]) a.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < size; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  g.setAttribute('position', position); g.setAttribute('uv', uv); g.setAttribute('color', color); g.setIndex(index);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: atlas ??= drawAtlas(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    toneMapped: !glow, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: !glow, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mesh.name = name; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = glow ? 4 : 3;
  let n = 0;
  return {
    mesh,
    start() { n = 0; },
    put(p, a, b, cell, c, alpha) {
      if (n >= size) return;
      const s = [-1, 1, 1, -1], t = [-1, -1, 1, 1];
      for (let k = 0; k < 4; k++) {
        const i = n * 4 + k;
        position.setXYZ(i, p.x + a.x * s[k] + b.x * t[k], p.y + a.y * s[k] + b.y * t[k], p.z + a.z * s[k] + b.z * t[k]);
        uv.setXY(i, (cell + (s[k] + 1) / 2) / CELLS, (t[k] + 1) / 2); color.setXYZW(i, c.r, c.g, c.b, alpha);
      }
      n++;
    },
    end() {
      mesh.visible = n > 0; g.setDrawRange(0, n * 6);
      if (n) position.needsUpdate = uv.needsUpdate = color.needsUpdate = true;
    },
  };
}

const HOT = new THREE.Color(1, .86, .6), FIRE = new THREE.Color(1, .72, .38), SPARK = new THREE.Color(1, .7, .3), SMOKE = new THREE.Color(.5, .5, .52), DUST = new THREE.Color(.42, .39, .35), CLOTH = new THREE.Color(.24, .13, .12), WHITE = new THREE.Color(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export function createPoliceFx({ scene, camera = null, tracers = 18, marks = 24, random = Math.random } = {}) {
  const make = (n, extra) => Array.from({ length: n }, () => ({ life: 0, ttl: 1, at: new THREE.Vector3(), way: new THREE.Vector3(), ...extra }));
  const shots = make(tracers, { far: 0, gone: 0, delay: 0, end: null }), flashes = make(8), puffs = make(28), sparks = make(40), holes = make(marks);
  let glow = null, plain = null;
  const eye = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3(), look = new THREE.Vector3(), from3 = new THREE.Vector3(), to3 = new THREE.Vector3(), dir = new THREE.Vector3();
  function init() {
    if (glow) return;
    glow = squares('gunfire', tracers + 8 + 40, true); plain = squares('gun_smoke', 28 + marks, false);
    scene.add(glow.mesh, plain.mesh);
  }
  const next = pool => { let best = pool[0]; for (const item of pool) if (item.life < best.life) best = item; return best; };
  const born = (pool, at, ttl) => { const it = next(pool); it.at.copy(at); it.life = it.ttl = ttl; return it; };

  function puff(at, way, { size = .12, grow = .9, ttl = .7, color = SMOKE, alpha = .32 } = {}) {
    const p = born(puffs, at, ttl); p.way.copy(way); Object.assign(p, { size, grow, color, alpha });
  }
  /** kind: 'wall' (default) leaves a mark along `normal`, 'ground' too, 'body' only a small puff. */
  function impact(at, { normal = null, kind = 'wall' } = {}) {
    if (!at) return;
    init();
    const p = to3.set(at.x, at.y ?? 1.3, at.z), n = normal ? a.set(normal.x, normal.y ?? 0, normal.z).normalize() : kind === 'ground' ? a.copy(UP) : a.copy(from3).sub(p).setY(0).normalize();
    if (kind === 'body') { puff(p, b.copy(n).multiplyScalar(.5), { size: .07, grow: .7, ttl: .35, color: CLOTH, alpha: .55 }); return; }
    for (let i = 0; i < 2; i++) puff(p, b.copy(n).multiplyScalar(.7 + i * .8).add(mid.set(random() - .5, random() * .7, random() - .5)), { size: .09 + i * .05, grow: 1.1, ttl: .5 + i * .3, color: DUST, alpha: .5 });
    for (let i = 0; i < 6; i++) { const s = born(sparks, p, .12 + random() * .2); s.way.copy(n).multiplyScalar(2 + random() * 4).add(mid.set((random() - .5) * 5, random() * 3.5, (random() - .5) * 5)); }
    if (normal || kind === 'ground') { const h = born(holes, p, 14); h.at.addScaledVector(n, .012); h.way.copy(n); h.size = .055 + random() * .025; }
  }
  /** One shot. hit: it lands on a person at `to`. wall: { normal, kind } when it lands on something else. flash: false when the gun shows its own. */
  function spawn(from, to, { hit = false, wall = null, flash = true } = {}) {
    if (!from || !to) return;
    init();
    from3.set(from.x, from.y ?? 1.3, from.z); to3.set(to.x, to.y ?? 1.3, to.z);
    const shot = next(shots);
    shot.at.copy(from3); shot.way.copy(to3).sub(from3); shot.far = Math.max(.01, shot.way.length()); shot.way.divideScalar(shot.far);
    shot.gone = Math.min(shot.far * .3, 1.2); shot.life = shot.ttl = shot.far / SPEED + .03;
    if (flash) born(flashes, mid.copy(from3).addScaledVector(shot.way, .08), .05).turn = random() * 6.28;
    puff(from3, a.copy(shot.way).multiplyScalar(.9).addScaledVector(UP, .35), {});
    if (hit) impact(to, { kind: 'body' }); else if (wall) impact(to, wall);
  }
  function update(dt) {
    if (!glow) return;
    const busy = pool => pool.some(p => p.life > 0);
    if (!glow.mesh.visible && !plain.mesh.visible && ![shots, flashes, puffs, sparks, holes].some(busy)) return;
    if (camera) camera.getWorldPosition(eye); else eye.set(0, 50, 0);
    glow.start(); plain.start();
    // A square turned to the eye, `turn` radians round.
    const facing = (p, size, turn, into, cell, color, alpha) => {
      look.copy(eye).sub(p).normalize(); a.crossVectors(Math.abs(look.y) > .98 ? mid.set(1, 0, 0) : UP, look).normalize(); b.crossVectors(look, a);
      const c = Math.cos(turn) * size, s = Math.sin(turn) * size;
      mid.copy(a).multiplyScalar(c).addScaledVector(b, s); b.multiplyScalar(c).addScaledVector(a, -s);
      into.put(p, mid, b, cell, color, alpha);
    };
    // A sliver along a direction, as wide as `wide`, its flat side to the eye.
    const sliver = (p, way, half, wide, color, alpha) => {
      look.copy(eye).sub(p); const d = look.length(); b.crossVectors(way, look).normalize().multiplyScalar(Math.max(wide, d * .0011));
      glow.put(p, a.copy(way).multiplyScalar(half), b, STREAK, color, alpha);
    };
    for (const s of shots) {
      if (s.life <= 0) continue;
      const head = Math.min(s.far, s.gone + LENGTH), tail = Math.min(s.far, s.gone);
      if (head > tail) sliver(from3.copy(s.at).addScaledVector(s.way, (head + tail) / 2), s.way, (head - tail) / 2, .011, HOT, .75);
      s.gone += dt * SPEED; s.life = s.gone >= s.far ? 0 : Math.max(0, s.life - dt);
    }
    for (const f of flashes) {
      if (f.life <= 0) continue;
      facing(f.at, .3 * (.7 + .5 * f.life / f.ttl), f.turn, glow, FLASH, FIRE, 1); f.life = Math.max(0, f.life - dt);
    }
    for (const s of sparks) {
      if (s.life <= 0) continue;
      s.way.y -= 9.8 * dt; s.at.addScaledVector(s.way, dt); const v = s.way.length();
      sliver(s.at, dir.copy(s.way).divideScalar(v || 1), Math.min(.09, v * .012), .004, SPARK, s.life / s.ttl); s.life = Math.max(0, s.life - dt);
    }
    for (const p of puffs) {
      if (p.life <= 0) continue;
      const t = 1 - p.life / p.ttl; p.at.addScaledVector(p.way, dt * (1 - t));
      facing(p.at, p.size + p.grow * t * .4, t + p.size * 40, plain, PUFF, p.color, p.alpha * (1 - t) ** 1.5); p.life = Math.max(0, p.life - dt);
    }
    for (const h of holes) {
      if (h.life <= 0) continue;
      a.crossVectors(Math.abs(h.way.y) > .9 ? mid.set(1, 0, 0) : UP, h.way).normalize().multiplyScalar(h.size); b.crossVectors(h.way, a);
      plain.put(h.at, a, b, MARK, WHITE, Math.min(1, h.life / 2)); h.life = Math.max(0, h.life - dt);
    }
    glow.end(); plain.end();
  }
  function clear() {
    for (const pool of [shots, flashes, puffs, sparks, holes]) for (const it of pool) it.life = 0;
    if (glow) { glow.mesh.visible = false; plain.mesh.visible = false; }
  }
  return { init, spawn, impact, update, clear, get activeShots() { return shots.filter(s => s.life > 0).length; }, get marks() { return holes.filter(h => h.life > 0).length; } };
}
