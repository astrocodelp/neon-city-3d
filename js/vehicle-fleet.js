// Draws every vehicle of the city: traffic, parked, driven and police. One instanced mesh per model
// near the camera, one per silhouette further away, one per kind of wheel, all with one material, so a
// street full of cars costs a draw per kind of car in view and not one per car.
//
// A vehicle stays an empty group in the scene (its holder: place, rotation, visible, parent), which is
// what theft, police, jobs, saves and glows move about. The fleet reads it. entry.source is whoever
// moves it now: a car of the traffic sim, a vehicle of the player's list or a cruiser.
import * as THREE from './three.module.js';
import { buildBody, buildFar, buildWheel, wheelsOf, shapeOf, FAR_KINDS, LAMP, PAINTS } from './vehicle-kit.js';
import { MODELS, specOf } from './vehicle-classes.js';
import { createFleetMaterial, createShowMaterial } from './car-body.js';
import { createPose, stepPose } from './vehicle-pose.js';
import { onRoad } from './city-layout.js';
import { mergeGeometries } from '../utils/BufferGeometryUtils.js';

/** ?oldcars draws the model files of before, one by one, to compare with and to fall back on. */
export const OLD_CARS = typeof location === 'object' && /[?&]oldcars\b/.test(location.search);

// near: metres to which the full body with its own wheels is drawn.
const REACH = { 'very-low': 22, low: 30, medium: 45, high: 70, ultra: 100 };
const KEEP = 6;                                 // a car changes shape this much later on the way out
const ALWAYS = 60;                              // cruisers keep the full body this far
const NEAR_ROOM = 32, FAR_ROOM = 72, WHEEL_ROOM = 168;
const STRIDE = 15;                              // colour 3, lamps 4, damage 4, more 4
const PAVEMENT = .4;
const JUMP = 6;                                 // metres in one frame: it was put somewhere else
// Streets are mostly white, silver, grey and black, with a few colours.
const PALETTE = [8, 0, 3, 11, 7, 9, 1, 10, 2, 8, 12, 5, 9, 4, 13, 6].map(i => PAINTS[i]);

const fround = Math.fround;
const matrix = new THREE.Matrix4(), local = new THREE.Matrix4(), place = new THREE.Vector3(), size = new THREE.Vector3(1, 1, 1);
const turn = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YZX');
const frustum = new THREE.Frustum(), seen = new THREE.Matrix4(), sphere = new THREE.Sphere();
const motion = { v: 0, a: 0, turn: 0, steer: null, slide: 0, bump: 0, still: false };

/** An instanced mesh whose colour, lamps and damage share one buffer. Only what changed goes to the GPU. */
class Batch {
  constructor(geometry, material, room, name) {
    this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(room * STRIDE), STRIDE);
    this.data.setUsage(THREE.DynamicDrawUsage);
    ['iLamps', 'iDamage', 'iMore'].forEach((key, i) => geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(this.data, 4, 3 + i * 4)));
    const mesh = this.mesh = new THREE.InstancedMesh(geometry, material, room);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InterleavedBufferAttribute(this.data, 3, 0);   // also decides which shader is built
    mesh.name = name; mesh.count = 0; mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    mesh.userData.fleet = true;                                                   // city-look.js knows it by this
    this.room = room; this.n = 0; this.moved = this.changed = false;
    this.triangles = geometry.attributes.position.count / 3;
  }
  begin() { this.n = 0; this.moved = this.changed = false; }
  add(m) {
    if (this.n >= this.room) return -1;
    const at = this.n * 16, to = this.mesh.instanceMatrix.array, from = m.elements;
    for (let i = 0; i < 16; i++) { const value = fround(from[i]); if (to[at + i] !== value) { to[at + i] = value; this.moved = true; } }
    return this.n++;
  }
  set(at, value) { value = fround(value); if (this.data.array[at] !== value) { this.data.array[at] = value; this.changed = true; } }
  end() {
    const { mesh, n, data } = this;
    mesh.count = n; mesh.visible = n > 0;
    if (!n) return;
    // The renderer clears the ranges after the upload; clearing them here could lose one it has not seen yet.
    if (this.moved) { mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true; }
    if (this.changed) { data.addUpdateRange(0, n * STRIDE); data.needsUpdate = true; }
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}

/** Where a body has its lamps: { x, y, z } of the headlights and tail lamps, z 0 for a single one. */
function lampSpots(geometry) {
  const { position, carPart } = geometry.attributes, spot = id => {
    let n = 0, x = 0, y = 0, z = 0, out = 0;
    const is = i => Math.round(carPart.getX(i) * 255) === id;
    for (let i = 0; i < position.count; i++) if (is(i)) out = Math.max(out, Math.abs(position.getZ(i)));
    for (let i = 0; i < position.count; i++) {
      if (!is(i) || Math.abs(position.getZ(i)) < out * .6 && out > .15) continue;       // a light bar glows at its ends
      n++; x += position.getX(i); y += position.getY(i); z += Math.abs(position.getZ(i));
    }
    return n ? { x: x / n, y: y / n, z: z / n < .15 ? 0 : z / n } : null;
  };
  return { head: spot(LAMP.head), tail: spot(LAMP.tail) };
}

const LYING = 1.2;                             // radians: a motorcycle rests on its handlebar and a peg
export class VehicleFleet {
  /** look: js/city-look.js, for lamp glows, ground shadows, time of day and presets. */
  constructor(scene, { look = null, preset = 'medium', reduced = () => false } = {}) {
    this.scene = scene; this.look = look; this.reduced = reduced; this.entries = [];
    this.near = new Map(); this.spots = new Map();
    this.paint = createFleetMaterial();
    this.paint.setLamps(0, false);
    this.reach = REACH.medium; this.short = 1; this.shadows = false; this.time = 0;
    const batch = (geometry, room, name) => { const b = new Batch(geometry, this.paint.material, room, name); scene.add(b.mesh); return b; };
    this.batch = batch;
    this.far = Object.fromEntries(Object.keys(FAR_KINDS).map(kind => [kind, batch(buildFar(kind), FAR_ROOM, 'fleet far ' + kind)]));
    this.wheels = Object.fromEntries(['car', 'heavy', 'bike'].map(kind => [kind, batch(buildWheel(kind), WHEEL_ROOM, 'fleet wheels ' + kind)]));
    this.setPreset(preset);
    look?.setFleet(this);
  }
  /** The near shape of a model, made when the first one of it arrives. */
  shape(model) {
    let b = this.near.get(model);
    if (!b) {
      const geometry = buildBody(model, 0);
      this.spots.set(model, lampSpots(geometry));
      b = this.batch(geometry, NEAR_ROOM, 'fleet ' + model);
      if (shapeOf(model).wheel === 'bike') b.mesh.customDepthMaterial = this.paint.depth;
      this.near.set(model, b);
    }
    return b;
  }
  /** paint: a colour, or null for what the model comes in. kind: 'traffic' | 'parked' | 'cruiser'. */
  add(holder, model, { paint = null, source = null, kind = 'parked' } = {}) {
    if (!Object.hasOwn(MODELS, model)) model = 'NormalCar1';
    const spec = specOf({ model }), shape = shapeOf(model), colour = new THREE.Color(shape.paint ?? paint ?? PALETTE[this.painted++ % PALETTE.length]);
    const batch = this.shape(model);
    const entry = {
      holder, model, spec, kind, source, batch, colour, far: this.far[shape.far], wheel: this.wheels[shape.wheel], bike: shape.wheel === 'bike',
      wheels: wheelsOf(model), pose: createPose(), near: false, on: false, x: holder.position.x, z: holder.position.z, yaw: holder.rotation.y,
      v: 0, a: 0, turn: 0, front: 0, back: 0, placed: false, brake: 0, tail: 0, left: 0, right: 0, blink: 0, beacon: 0, steerFor: 0, hurt: 0, dent: null, signals: null, kerb: 0, wasFront: 0, down: 0, side: 1,
      glow: this.look?.addVehicle(holder, { length: spec.L, width: spec.W, ...this.spots.get(model) }) ?? null,
    };
    holder.userData.fleet = entry;
    this.entries.push(entry);
    return entry;
  }
  /** Someone else moves it now: stolen from traffic, or sent back into it. Cheap to call every frame. */
  own(holder, source, kind) {
    const e = holder.userData.fleet;
    if (!e || e.source === source) return e;
    // Dents stay with a stolen car; one that goes back into traffic has been to the workshop.
    if (kind === 'parked' && e.source?.dent && !source.dent) source.dent = e.source.dent;
    e.source = source; e.kind = kind; e.signals = null; e.hurt = 0; e.steerFor = 0;
    return e;
  }
  remove(entry) {
    const i = this.entries.indexOf(entry);
    if (i < 0) return;
    this.entries.splice(i, 1);
    if (entry.holder.userData.fleet === entry) delete entry.holder.userData.fleet;
    this.look?.dropVehicle?.(entry.holder);
  }
  setPreset(preset) {
    const id = typeof preset === 'string' ? preset : preset.id;
    this.reach = REACH[id] ?? REACH.medium;
    this.shadows = !!preset.look?.shadow;
  }
  setLamps(night, hdr) { this.night = night; this.paint.setLamps(night, hdr); }

  /** Moves springs, wheels and lamps on. Once per frame, after everyone has moved the holders; not in a pause. */
  update(dt) {
    if (!(dt > 0)) return;
    this.time += dt;
    const still = this.reduced(), blink = this.time * 1.5 % 1 < .5;
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i], { holder, source } = e;
      if (holder.parent !== this.scene) { this.remove(e); continue; }
      if (!holder.visible) { e.placed = false; continue; }
      const { x, z } = holder.position, yaw = holder.rotation.y;
      const dx = x - e.x, dz = z - e.z, gone = Math.hypot(dx, dz), driven = source?.playerDriving === true;
      let dy = yaw - e.yaw; dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
      const jumped = !e.placed || gone > JUMP;
      e.x = x; e.z = z; e.yaw = yaw; e.placed = true;
      this.lamps(e, dt, driven, blink);
      this.lift(e, jumped ? Infinity : dt);
      if (e.bike) {                                              // without its rider it goes over
        if (source?.fallen && !driven) { e.side = source.fallen; e.down = Math.min(1, e.down + dt / .4); }
        else e.down = Math.max(0, e.down - dt / .4);
      }
      if (jumped) { e.v = e.a = e.turn = 0; e.kerb = 0; continue; }
      if (!e.near && !driven) continue;                          // far away nobody sees it lean
      // How fast it rolls is read from the ground covered, so the wheels never slide.
      const v = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / dt, soft = 1 - Math.exp(-8 * dt), before = e.v;
      e.v = Math.abs(v) < .01 ? 0 : v;
      const a = source?.accelNow ?? source?.a ?? (e.v - before) / dt;
      e.a += (Math.max(-14, Math.min(14, a)) - e.a) * soft;
      e.turn += ((e.v ? dy / dt : 0) - e.turn) * soft;
      motion.v = e.v; motion.a = e.v || e.a > 0 ? e.a : 0; motion.turn = e.turn; motion.still = still;
      motion.steer = driven ? source.steering || 0 : null; motion.slide = driven ? source.slide || 0 : 0;
      motion.bump = e.kerb + (driven && before - e.v > 4 && e.v < before * .5 ? .05 : 0); e.kerb = 0;
      stepPose(e.pose, motion, e.spec, dt);
    }
  }
  /** The kerb is 40 cm high. Each axle climbs it for itself. */
  lift(e, dt) {
    const half = e.spec.wb / 2, c = Math.cos(e.yaw) * half, s = -Math.sin(e.yaw) * half;
    const front = onRoad(e.x + c, e.z + s) ? 0 : PAVEMENT, back = onRoad(e.x - c, e.z - s) ? 0 : PAVEMENT;
    if (front !== e.wasFront && dt < 1) e.kerb = .04;
    e.wasFront = front;
    const k = 1 - Math.exp(-11 * dt);
    e.front += (front - e.front) * k; e.back += (back - e.back) * k;
    if (Math.abs(front - e.front) < .002) e.front = front;
    if (Math.abs(back - e.back) < .002) e.back = back;
  }
  lamps(e, dt, driven, blink) {
    const s = e.source, moves = e.kind !== 'parked' || driven, health = s?.health ?? 100;
    // A repair takes the dents out.
    e.dent = s?.dent ?? null;
    if (e.dent && health >= 100 && e.hurt > 0) e.dent.fill(0);
    e.hurt = Math.max(0, 100 - health);
    e.on = moves;
    let left = false, right = false;
    if (!moves) { e.brake = e.tail = e.left = e.right = e.beacon = 0; }
    else {
      const sign = e.signals, v = s?.v ?? s?.speed ?? 0;
      e.brake = Number(sign ? sign.brake : driven ? s.braking ?? (Math.abs(v) < .3 || e.a < -5) : (s?.a ?? 0) < -.6 || Math.abs(v) < .3);
      e.tail = driven && (s.reversing ?? v < -.2) ? 2 : 1;
      if (driven) {
        // Steering hard at walking pace for a moment is as good as a hand on the lever.
        const way = Math.abs(v) < 12 && Math.abs(s.steering || 0) > .5 ? Math.sign(s.steering) : 0;
        e.steerFor = way && Math.sign(e.steerFor || way) === way ? e.steerFor + dt * way : 0;
        left = e.steerFor > .3; right = e.steerFor < -.3;
      } else if (sign) { left = sign.left || sign.hazard; right = sign.right || sign.hazard; }
      e.left = Number(left && blink); e.right = Number(right && blink);
      e.beacon = e.kind === 'cruiser' && s && !s.look ? (Math.floor(this.time * 4) % 2 ? 1 : 2) : 0;
    }
    const g = e.glow;
    if (!g) return;
    g.lit = moves; g.brake = e.brake; g.lift = Math.max(e.front, e.back);
    g.front = e.dent ? Number(e.dent[0] < .7) : 1; g.rear = e.dent ? Number(e.dent[1] < .7) : 1;
  }

  /** Writes what this camera sees. city-look.js calls it before every picture of the city. */
  draw(camera) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const eye = place.setFromMatrixPosition(camera.matrixWorld), ex = eye.x, ey = eye.y, ez = eye.z, reach = this.reach * this.short;
    for (const b of this.near.values()) b.begin();
    for (const kind in this.far) this.far[kind].begin();
    for (const kind in this.wheels) this.wheels[kind].begin();
    let nearCount = 0, farCount = 0;
    for (const e of this.entries) {
      const { holder, spec } = e;
      if (!holder.visible || holder.parent !== this.scene) { e.near = false; continue; }
      const { x, z } = holder.position, away = Math.hypot(x - ex, z - ez, ey - 1);
      const limit = e.source?.playerDriving ? Infinity : e.kind === 'cruiser' ? Math.max(ALWAYS, reach) : reach;
      e.near = away < limit + (e.near ? KEEP : 0);
      sphere.center.set(x, spec.H / 2 + e.front, z); sphere.radius = spec.L / 2 + .6;
      // A car just outside the picture may still throw its shadow into it.
      if (!frustum.intersectsSphere(sphere) && !(this.shadows && away < 14)) continue;
      const p = e.pose, detailed = e.near, yaw = holder.rotation.y;
      const climb = Math.atan2(e.front - e.back, spec.wb);
      const down = e.down * e.down, pitch = detailed ? p.pitch * (1 - down) : 0;
      euler.set((detailed ? p.roll : 0) * (1 - down) + e.side * LYING * down, yaw, climb + pitch);
      turn.setFromEuler(euler);
      const height = (e.front + e.back) / 2 + (detailed ? p.heave : 0)
        + (e.bike ? Math.abs(Math.sin(pitch)) * spec.wb / 2 + .05 * down : 0); // one wheel lifts, the other stays on the ground
      let batch = e.batch;
      if (detailed) { size.set(1, 1, 1); nearCount++; }
      else { batch = e.far; size.set(spec.L, spec.H, spec.W); farCount++; }
      matrix.compose(place.set(x, height, z), turn, size);
      const at = batch.add(matrix) * STRIDE;
      if (at < 0) continue;
      const { colour, dent } = e, half = detailed ? spec.L / 2 : .5;
      batch.set(at, colour.r); batch.set(at + 1, colour.g); batch.set(at + 2, colour.b);
      batch.set(at + 3, e.on ? this.flicker(e) : 0); batch.set(at + 4, e.brake); batch.set(at + 5, e.left); batch.set(at + 6, e.right);
      for (let i = 0; i < 4; i++) batch.set(at + 7 + i, dent ? dent[i] : 0);
      batch.set(at + 11, e.beacon); batch.set(at + 12, e.tail);
      batch.set(at + 13, e.bike && detailed && !e.on ? -half : half);
      batch.set(at + 14, Math.min(1, e.hurt / 100));
      if (detailed) this.roll(e, x, z, yaw);
    }
    let draws = 0, triangles = 0;
    const end = b => { b.end(); if (b.n) { draws++; triangles += b.n * b.triangles; } };
    for (const b of this.near.values()) end(b);
    for (const kind in this.far) end(this.far[kind]);
    let wheels = 0;
    for (const kind in this.wheels) { wheels += this.wheels[kind].n; end(this.wheels[kind]); }
    this.last = { near: nearCount, far: farCount, wheels, draws, triangles };
  }
  /** Headlights of a car about to give up. */
  flicker(e) { return e.hurt >= 75 && Math.sin(this.time * 31) + Math.sin(this.time * 7.3) > .9 ? .15 : 1; }
  roll(e, x, z, yaw) {
    const { wheels, wheel, pose } = e, c = Math.cos(yaw), s = Math.sin(yaw);
    if (e.bike) {                                                 // leans as one with the frame
      for (const w of wheels) {
        euler.set(0, w.front ? pose.steer : 0, -(w.front ? pose.spin : pose.rear) % (2 * Math.PI));
        local.compose(place.set(w.x, w.y, w.z), turn.setFromEuler(euler), size.set(w.R, w.R, w.width));
        wheel.add(local.premultiply(matrix));
      }
      return;
    }
    const m = local.elements;
    for (const w of wheels) {
      // Tyres stay on the ground: only the body leans.
      const angle = yaw + (w.front ? pose.steer : 0) + (w.side < 0 ? Math.PI : 0), ca = Math.cos(angle), sa = Math.sin(angle);
      const roll = -(w.front ? pose.spin : pose.rear) * w.side, cr = Math.cos(roll) * w.R, sr = Math.sin(roll) * w.R;
      m[0] = ca * cr; m[1] = sr; m[2] = -sa * cr; m[3] = 0;
      m[4] = -ca * sr; m[5] = cr; m[6] = sa * sr; m[7] = 0;
      m[8] = sa * w.width; m[9] = 0; m[10] = ca * w.width; m[11] = 0;
      m[12] = x + c * w.x + s * w.z; m[13] = w.y + (w.front ? e.front : e.back); m[14] = z - s * w.x + c * w.z; m[15] = 1;
      wheel.add(local);
    }
  }
  stats() { return { ...this.last }; }
  dispose() {
    for (const list of [this.near.values(), Object.values(this.far), Object.values(this.wheels)]) for (const b of list) b.dispose();
    for (const e of [...this.entries]) this.remove(e);
    this.paint.dispose(); this.look?.setFleet(null);
  }
}
VehicleFleet.prototype.painted = 0;
VehicleFleet.prototype.last = { near: 0, far: 0, wheels: 0, draws: 0, triangles: 0 };

/** One ordinary mesh with its wheels on, for a show room. */
export function bakeVehicle(model, paint = null) {
  const colour = new THREE.Color(shapeOf(model).paint ?? paint ?? PAINTS[12]), body = buildBody(model, 0), parts = [body];
  const { position, color, carSurface, carPart } = body.attributes;
  for (let i = 0; i < color.count; i++) {
    if (carSurface.getW(i) > .5) color.setXYZ(i, color.getX(i) * colour.r, color.getY(i) * colour.g, color.getZ(i) * colour.b);
    if (Math.round(carPart.getX(i) * 255) === LAMP.rider) position.setXYZ(i, 0, .4, 0);    // nobody sits on it here
  }
  for (const w of wheelsOf(model)) {
    const wheel = buildWheel(shapeOf(model).wheel).scale(w.R, w.R, w.width);
    if (w.side < 0) wheel.rotateY(Math.PI);
    parts.push(wheel.translate(w.x, w.y, w.z));
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  geometry.deleteAttribute('carPart');
  const mesh = new THREE.Mesh(geometry, createShowMaterial());
  mesh.name = 'show car';
  return mesh;
}
