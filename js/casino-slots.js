// The slot bank: five cabinets with real drums. The drums and levers are instanced, so every
// machine moves on its own for one draw call each.
import * as THREE from './three.module.js';
import { REEL_STRIP, reelTexture, signRegion, windowTexture } from './casino-art.js';
import { createTimeline, easeInOut, easeOut, mergeParts, place, runBulbs } from './casino-kit.js';

const TAU = Math.PI * 2;
export const CABINET_X = [-5.14, -4.22, -3.3, -2.38, -1.46];
const BACK = -4.06, FACE = .47, DRUM = .22, AXLE = {y: 1.2, z: BACK + FACE - .035 - DRUM}, PITCH = .18;
const ACCENTS = [0xc45cff, 0xff4f6a, 0xffb52e, 0x3fd0ff, 0x3fe0a0], BODIES = [0x2b1250, 0x5a0d1c, 0x4a2a0a, 0x0c2a52, 0x0a3a2c];

// Side view of a cabinet as [depth, height], back to front and up over the curved top.
function profile(notch, grow = 0) {
  const shape = new THREE.Shape(), g = grow;
  shape.moveTo(0, 0);
  shape.lineTo(.60 + g, 0); shape.lineTo(.60 + g, .08); shape.lineTo(.54 + g, .11);
  shape.lineTo(.50 + g, .62); shape.quadraticCurveTo(.54 + g, .70, .68 + g, .755);
  shape.quadraticCurveTo(.715 + g, .775, .70 + g, .81); shape.lineTo(.49 + g, .915); shape.lineTo(FACE + g, .96);
  if (notch) { shape.lineTo(.2, .97); shape.lineTo(.2, 1.43); shape.lineTo(FACE, 1.43); }
  shape.lineTo(FACE + g, 1.5); shape.quadraticCurveTo(.56 + g, 1.54, .55 + g, 1.64);
  shape.bezierCurveTo(.53 + g, 1.92 + g, .34, 2.12 + g, 0, 2.14 + g);
  return shape;
}
// Extrude a side profile across the cabinet's width.
const slab = (shape, width, bevel = 0) => place(new THREE.ExtrudeGeometry(shape, {depth: width, curveSegments: 10, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2}), {x: width / 2, ry: -Math.PI / 2});

export function createSlots({kit, room, solid, stool, low, q, glows, colors: {GOLD, BRASS, CHROME}}) {
  // Alcove behind the bank with a lit arch line and the sign.
  kit.box('gloss', -3.35, 1.4, -4.42, 4.82, 2.8, .68, 0x24102a);
  kit.box('metal', -3.35, 2.82, -4.4, 4.9, .06, .76, GOLD);
  kit.box('glow', -3.35, 2.77, -4.05, 4.7, .02, .02, 0xff5fb0);
  kit.box('metal', -3.35, .05, -4.0, 4.86, .1, .1, BRASS);
  kit.box('metal', -3.3, 3.2, -4.12, 2.5, .68, .07, GOLD);
  kit.panel('sign', 2.38, .595, signRegion('slots'), {x: -3.3, y: 3.2, z: -4.08});
  for (const x of [-.98, -5.72]) kit.box('metal', x, 1.4, -4.07, .05, 2.8, .05, GOLD);

  CABINET_X.forEach((x, i) => {
    const accent = ACCENTS[i], body = BODIES[i], at = {x, z: BACK};
    kit.add('gloss', slab(profile(true), .64), at, body);
    kit.box('soft', x, 1.2, BACK + .19, .62, .46, .04, 0x050308);
    for (const side of [-1, 1]) {
      kit.add('gloss', slab(profile(false, .012), .035, .008), {x: x + side * .345, z: BACK}, body);
      // Light strip that follows the front edge.
      const edge = profile(false, .03).getPoints(low ? 6 : 10).slice(2, -1).map(p => new THREE.Vector3(x + side * .345, p.y, BACK + p.x));
      kit.add('glow', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, false, 'catmullrom', .1), low ? 30 : 60, .0085, 5), {}, accent);
    }
    // Reel window: brass bezel, chrome dividers, pay line and arrows.
    const face = BACK + FACE;
    for (const [dx, dy, w, h] of [[0, .235, .64, .05], [0, -.235, .64, .05], [-.295, 0, .055, .5], [.295, 0, .055, .5]]) kit.box('metal', x + dx, 1.2 + dy, face + .008, w, h, .05, GOLD);
    for (const dx of [-PITCH / 2, PITCH / 2]) kit.box('metal', x + dx, 1.2, face - .004, .014, .44, .02, CHROME);
    for (const side of [-1, 1]) kit.add('glow', new THREE.ConeGeometry(.018, .03, 3), {x: x + side * .272, y: 1.2, z: face + .036, rz: side * Math.PI / 2}, 0xff3040);
    if (!low) runBulbs(kit, x, 1.2, face + .038, .59, .47, 12, 8, .0085);
    // Marquee, belly glass, button deck and tray.
    const top = new THREE.PlaneGeometry(.6, .5, 1, 10), p = top.attributes.position, curve = profile(false, .016).getPoints(24).filter(point => point.y > 1.53 && point.y < 2.06);
    const region = signRegion('top' + i), uv = top.attributes.uv;
    for (let k = 0; k < p.count; k++) {
      const t = uv.getY(k), point = curve[Math.round(t * (curve.length - 1))];
      p.setXYZ(k, p.getX(k), point.y, point.x);
      uv.setXY(k, uv.getX(k) ? region[2] : region[0], region[1] + (region[3] - region[1]) * t);
    }
    top.computeVertexNormals();
    kit.add('sign', top, at);
    kit.panel('sign', .56, .49, signRegion('belly' + i), {x, y: .365, z: BACK + .537, rx: -.078});
    kit.box('metal', x, .115, BACK + .56, .64, .025, .03, GOLD);
    const tilt = {rx: Math.PI / 2 - 1.1};
    for (let k = 0; k < 5; k++) kit.box('glow', x - .2 + k * .085, .868, BACK + .607, .062, .012, .042, k === 4 ? 0xff4048 : 0xffe6a8, {...tilt, rx: .463});
    kit.tube('metal', x + .235, .872, BACK + .605, .036, .02, CHROME, 14, {rx: .463});
    kit.tube('glow', x + .235, .882, BACK + .609, .028, .012, 0xff3a4c, 14, {rx: .463});
    kit.add('metal', new THREE.CylinderGeometry(.2, .2, .06, 16, 1, false, -Math.PI / 2, Math.PI), {x, y: .665, z: BACK + .5, sz: .75}, CHROME);
    // Lamp on top and the lever's boss.
    kit.tube('metal', x, 2.17, BACK + .1, .05, .05, CHROME, 14);
    kit.add('glow', new THREE.SphereGeometry(.042, 12, 8), {x, y: 2.22, z: BACK + .1, sy: 1.2}, accent);
    glows.push([x, 2.22, BACK + .12, .7, accent], [x, 1.75, face + .15, .35, accent]);
    kit.tube('metal', x + .385, .98, BACK + .34, .05, .05, CHROME, 16, {rz: Math.PI / 2});
  });
  solid(-3.35, -3.9, 4.8, 1.15, 1.9);
  for (const i of [0, 1, 3, 4]) stool(CABINET_X[i], -2.98, 0, .6);

  // Drums.
  const drum = new THREE.BufferGeometry(), steps = low ? 32 : 48, width = .166, points = [], normals = [], uvs = [], index = [];
  for (let k = 0; k <= steps; k++) for (const side of [0, 1]) {
    const a = k / steps * TAU;
    points.push((side - .5) * width, Math.sin(a) * DRUM, Math.cos(a) * DRUM);
    normals.push(0, Math.sin(a), Math.cos(a));
    uvs.push(side, k / steps);
  }
  for (let k = 0; k < steps; k++) { const a = k * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  drum.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  drum.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  drum.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  drum.setIndex(index);
  const strip = reelTexture(low ? .5 : .75);
  strip.wrapT = THREE.RepeatWrapping;
  const drums = new THREE.InstancedMesh(drum, new THREE.MeshBasicMaterial({map: strip, toneMapped: false, color: 0xf4ede0}), CABINET_X.length * 3);
  drums.name = 'casino-reels';
  // Levers, pivoting at the boss.
  const levers = new THREE.InstancedMesh(leverGeometry(CHROME), new THREE.MeshStandardMaterial({vertexColors: true, metalness: .7, roughness: .22}), CABINET_X.length);
  levers.name = 'casino-levers';
  const pose = new THREE.Object3D();
  const angles = new Float32Array(CABINET_X.length * 3);
  function turn(slot, angle) {
    angles[slot] = angle;
    pose.position.set(CABINET_X[Math.floor(slot / 3)] + (slot % 3 - 1) * PITCH, AXLE.y, AXLE.z);
    pose.rotation.set(angle, 0, 0);
    pose.updateMatrix();
    drums.setMatrixAt(slot, pose.matrix);
    drums.instanceMatrix.needsUpdate = true;
  }
  function pull(cabinet, amount) {
    pose.position.set(CABINET_X[cabinet] + .43, .98, BACK + .34);
    pose.rotation.set(-.12 + amount * 1.25, 0, 0);
    pose.updateMatrix();
    levers.setMatrixAt(cabinet, pose.matrix);
    levers.instanceMatrix.needsUpdate = true;
  }
  const stopAngle = stop => (stop + .5) / REEL_STRIP.length * TAU;
  const idle = [[6, 3, 4], [1, 5, 0], [6, 6, 6], [3, 0, 3], [4, 2, 1]];
  idle.forEach((stops, c) => { stops.forEach((stop, r) => turn(c * 3 + r, stopAngle(stop))); pull(c, 0); });
  room.add(drums, levers);

  // Shaded glass over every window, one mesh.
  const glass = new THREE.Mesh(mergeParts(CABINET_X.map(x => place(new THREE.PlaneGeometry(.56, .42), {x, y: 1.2, z: BACK + FACE - .012}))),
    new THREE.MeshBasicMaterial({map: windowTexture(), transparent: true, depthWrite: false, toneMapped: false}));
  // Win light: the pay line and a warm wash on the machine that paid.
  const win = new THREE.Mesh(mergeParts([place(new THREE.PlaneGeometry(.55, .43), {}), place(new THREE.PlaneGeometry(.55, .014), {z: .004}), place(new THREE.PlaneGeometry(.55, .014), {z: .005})]),
    new THREE.MeshBasicMaterial({color: 0xffb040, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}));
  win.visible = false;
  glass.name = 'casino-glass';
  room.add(glass, win);

  // A burst of coins into the tray (Medium and High).
  const COINS = 28;
  const coins = low ? null : new THREE.InstancedMesh(place(new THREE.CylinderGeometry(.019, .019, .005, 12), {rx: Math.PI / 2}), new THREE.MeshStandardMaterial({color: GOLD, metalness: 1, roughness: .25}), COINS);
  if (coins) { coins.visible = false; coins.frustumCulled = false; room.add(coins); }
  function throwCoins(cabinet, u) {
    if (!coins) return;
    coins.visible = u > 0 && u < 1;
    for (let i = 0; i < COINS; i++) {
      const t = Math.max(0, Math.min(1, u * 1.5 - i / COINS * .5)), spread = Math.sin(i * 12.9898) * 1, lift = .5 + .5 * Math.abs(Math.sin(i * 78.233));
      pose.position.set(CABINET_X[cabinet] + spread * .3 * t, .72 + t * lift * .95 - t * t * (1.5 + lift * .3), BACK + .62 + t * (.12 + .2 * lift));
      pose.rotation.set(t * 14 + i, t * 9, 0);
      pose.scale.setScalar(t > 0 && t < 1 ? 1 : 0);
      pose.updateMatrix();
      coins.setMatrixAt(i, pose.matrix);
    }
    pose.scale.setScalar(1);
    coins.instanceMatrix.needsUpdate = true;
  }

  const timeline = createTimeline(), glow = createTimeline();
  let active = 2;
  function dark() { glow.clear(); win.visible = false; if (coins) coins.visible = false; }
  return {
    timeline,
    get cabinet() { return active; },
    // The machine nearest to where the player stands.
    choose(x) { active = CABINET_X.reduce((best, at, i) => Math.abs(at - x) < Math.abs(CABINET_X[best] - x) ? i : best, 0); },
    focus({short}) {
      const x = CABINET_X[active], z = BACK + FACE;
      return {yaw: 0, pitch: -.1, points: short ? [[x - .4, .93, z], [x + .5, 1.47, z]] : [[x - .4, .72, z + .1], [x + .5, 1.98, z]]};
    },
    // Symbols on the pay line, read back from the drums themselves.
    shown: () => [0, 1, 2].map(r => REEL_STRIP[Math.floor((((angles[active * 3 + r] / TAU) % 1) + 1) % 1 * REEL_STRIP.length)]),
    clear: dark,
    play({symbols, won, motion, sound}, onDone) {
      const cabinet = active;
      dark();
      timeline.start(onDone);
      timeline.at(0, () => sound('lever'));
      timeline.tween(0, .34, u => pull(cabinet, easeInOut(u)));
      timeline.tween(.34, .5, u => pull(cabinet, 1 - easeOut(u)));
      symbols.forEach((symbol, r) => {
        const slot = cabinet * 3 + r, from = angles[slot] % TAU;
        const stops = REEL_STRIP.flatMap((value, stop) => value === symbol ? [stop] : []);
        const stop = stops[(r + cabinet) % stops.length], turns = 3 + r * 1.6;
        const travel = Math.ceil(turns) * TAU + ((stopAngle(stop) - from) % TAU + TAU) % TAU;
        const start = .22, span = 1.15 + r * .55;
        timeline.tween(start, span, u => {
          // Wind up, run at an even speed, then drop into the stop with a small overshoot.
          const run = u < .15 ? u * u / .15 / 2 : u < .85 ? u - .075 : .775 + (u - .85) - (u - .85) ** 2 / .3;
          const settle = u > .9 ? Math.sin((u - .9) / .1 * Math.PI) * .05 : 0;
          turn(slot, u === 1 ? stopAngle(stop) : from + travel * Math.min(1, run / .85) + settle);
        });
        timeline.at(start + span, () => sound('stop'));
      });
      if (won) {
        timeline.at(2.55, () => {
          sound('win');
          win.position.set(CABINET_X[cabinet], 1.2, BACK + FACE - .008);
          win.visible = true;
          win.material.opacity = .32;
          if (!motion) return;
          glow.start(() => { win.material.opacity = .22; });
          glow.tween(0, 2.4, u => { win.material.opacity = u === 1 ? .22 : .16 + .3 * (Math.sin(u * 48) > 0 ? 1 : .25); throwCoins(cabinet, u); });
        });
      }
    },
    update(dt) { timeline.update(dt); glow.update(dt); },
    settle() { timeline.finish(); glow.finish(); },
  };
}

function leverGeometry(CHROME) {
  const paint = (geometry, color) => {
    const tone = new THREE.Color(color), count = geometry.attributes.position.count, colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tone.toArray(colors, i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  };
  return mergeParts([
    paint(place(new THREE.CylinderGeometry(.011, .016, .42, 10), {y: .21}), CHROME),
    paint(place(new THREE.SphereGeometry(.043, 16, 12), {y: .45}), 0xe0182c),
    paint(place(new THREE.CylinderGeometry(.03, .03, .05, 12), {rz: Math.PI / 2}), CHROME),
  ]);
}
