// Street life: cars on the road grid, pedestrians on the sidewalks.
// The rules live in traffic-sim.js (no three.js, tested in node); this file only loads the
// models and draws the simulation each frame.
import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';
import { clone as skClone } from '../utils/SkeletonUtils.js';
import { TrafficSim, PedSim, WALK_CLIP_SPEED, LINES, ROAD_HALF } from './traffic-sim.js';
import { PED_LOOPS } from './ped-paths.js';

const loader = new GLTFLoader();
const ROAD_Y = 0.0;       // asphalt top
const SIDEWALK_Y = 0.4;   // sidewalk top
const MAX_DT = 1 / 20;    // a slow or paused frame never makes anything jump
const SUBSTEP = 1 / 60;

function playerXZ(p) { return p ? { x: p.x, z: p.z } : null; }

export class Traffic {
  constructor(scene, { count = 20, seed = (Math.random() * 1e9) | 0 } = {}) {
    this.scene = scene; this.cars = []; this.ready = false; this.count = count; this.seed = seed; this.lamps = [];
  }
  async init() {
    const names = ['Taxi.glb', 'NormalCar1.glb', 'NormalCar2.glb', 'SUV.glb', 'SportsCar.glb', 'SportsCar2.glb', 'Cop.glb'];
    const scenes = await Promise.all(names.map(n => loader.loadAsync('assets/models/Vehicles/' + n).then(g => g.scene)));
    this.sim = new TrafficSim({ seed: this.seed, count: this.count });
    this.sim.cars.forEach((c, i) => {
      const body = scenes[i % scenes.length].clone(true);   // model nose points along +x
      const holder = new THREE.Group();
      holder.add(body);
      this.scene.add(holder);
      this.cars.push({ holder, yaw: Math.atan2(-c.hz, c.hx) });
    });
    this.addSignalLamps();
    this.ready = true;
    this.draw(0);
  }
  // a small red/yellow/green lamp on each corner of a junction that has lights, so drivers
  // stopping on red is readable even though the city's own signal models are static
  addSignalLamps() {
    const geo = new THREE.SphereGeometry(0.22, 12, 8);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const n = { i, j, x: LINES[i], z: LINES[j] };
      const deg = [[1, 0], [0, 1], [-1, 0], [0, -1]].filter(([a, b]) => LINES[i + a] !== undefined && LINES[j + b] !== undefined).length;
      if (deg < 3) continue;
      for (const d of [0, 1, 2, 3]) {         // lamp facing cars that arrive heading d, on their right
        const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][d], [rx, rz] = [-dz, dx];
        const mat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(n.x - dx * (ROAD_HALF + 0.6) + rx * (ROAD_HALF + 0.6), 3.4, n.z - dz * (ROAD_HALF + 0.6) + rz * (ROAD_HALF + 0.6));
        this.scene.add(m);
        this.lamps.push({ m, n, d });
      }
    }
  }
  update(dt, player) {
    if (!this.ready) return;
    dt = Math.min(dt, MAX_DT);
    const p = playerXZ(player);
    for (let left = dt; left > 1e-6; left -= SUBSTEP) this.sim.update(Math.min(SUBSTEP, left), p);
    this.draw(dt);
  }
  draw(dt) {
    this.sim.cars.forEach((c, k) => {
      const view = this.cars[k];
      // heading eases toward the path direction, so turns read as smooth arcs
      const target = Math.atan2(-c.hz, c.hx);
      let dy = target - view.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      view.yaw += dy * Math.min(1, dt * 12 || 1);
      view.holder.position.set(c.x, ROAD_Y, c.z);
      view.holder.rotation.y = view.yaw;
    });
    const col = { G: 0x22ff66, Y: 0xffcc22, R: 0xff2a2a };
    for (const l of this.lamps) l.m.material.color.setHex(col[this.sim.lights.state(l.n, l.d, this.sim.t)]);
  }
}

// Pedestrians walk baked loops around each block's sidewalk, with the walk clip matched to
// their real ground speed so feet do not slide, and they stop for each other and the player.
export class Pedestrians {
  constructor(scene, { count = 24, seed = (Math.random() * 1e9) | 0 } = {}) {
    this.scene = scene; this.list = []; this.ready = false; this.count = count; this.seed = seed;
  }
  async init() {
    const ids = [];
    for (let i = 2; i <= 16; i++) ids.push('NC7_Pedestrian_' + String(i).padStart(2, '0') + '_001.glb');
    const gltfs = await Promise.all(ids.slice(0, 8).map(n => loader.loadAsync('assets/models/Characters/' + n).catch(() => null)));
    const ok = gltfs.filter(Boolean);
    if (!ok.length) return;
    this.sim = new PedSim(PED_LOOPS, { seed: this.seed, count: this.count });
    this.sim.peds.forEach((p, i) => {
      const g = ok[i % ok.length];
      const obj = skClone(g.scene);                 // model faces +z
      const holder = new THREE.Group();
      holder.add(obj);
      this.scene.add(holder);
      const mixer = new THREE.AnimationMixer(obj);
      const walkClip = g.animations.find(a => /^walk$/i.test(a.name)) || g.animations.find(a => /walk/i.test(a.name));
      const idleClip = g.animations.find(a => /idle/i.test(a.name));
      const walk = walkClip ? mixer.clipAction(walkClip) : null;
      const idle = idleClip ? mixer.clipAction(idleClip) : null;
      if (walk) { walk.time = Math.random() * walkClip.duration; walk.play(); }
      if (idle) { idle.play(); idle.setEffectiveWeight(0); }
      this.list.push({ holder, mixer, walk, idle, yaw: Math.atan2(p.hx, p.hz) });
    });
    this.ready = true;
    this.draw(0);
  }
  update(dt, player) {
    if (!this.ready) return;
    dt = Math.min(dt, MAX_DT);
    const p = playerXZ(player);
    for (let left = dt; left > 1e-6; left -= SUBSTEP) this.sim.update(Math.min(SUBSTEP, left), p);
    this.draw(dt);
  }
  draw(dt) {
    this.sim.peds.forEach((p, k) => {
      const v = this.list[k];
      const target = Math.atan2(p.hx, p.hz);
      let dy = target - v.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      v.yaw += dy * Math.min(1, dt * 8 || 1);
      v.holder.position.set(p.x, SIDEWALK_Y, p.z);
      v.holder.rotation.y = v.yaw;
      const moving = Math.min(1, p.v / 0.4);
      if (v.walk) { v.walk.timeScale = Math.max(p.v, 0.05) / WALK_CLIP_SPEED; v.walk.setEffectiveWeight(v.idle ? moving : 1); }
      if (v.idle) v.idle.setEffectiveWeight(1 - moving);
      v.mixer.update(dt);
    });
  }
}
