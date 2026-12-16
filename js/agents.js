// Street life: cars on the road grid, pedestrians on the sidewalks.
// The rules live in traffic-sim.js (no three.js, tested in node); this file only loads the
// models and draws the simulation each frame.
import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';
import { clone as skClone } from '../utils/SkeletonUtils.js';
import { TrafficSim, PedSim, WALK_CLIP_SPEED, signalLayout } from './traffic-sim.js';
import { PED_LOOPS } from './ped-paths.js';
import { syncAccessory } from './street-effects.js';
import { prepareCharacter } from './material-fix.js';

const loader = new GLTFLoader();
const ROAD_Y = 0.0;       // asphalt top
const SIDEWALK_Y = 0.4;   // sidewalk top
const MAX_DT = 1 / 20;    // a slow or paused frame never makes anything jump
const SUBSTEP = 1 / 60;
const SIGNAL_H = 4.2;      // pole height above the sidewalk

function playerXZ(p) { return p ? { x: p.x, z: p.z } : null; }

// Shared with the small player-vehicle pool. Traffic models already face +x.
export const VehicleFactory = {
  bodyToRoot(obj) { obj.rotation.y = 0; obj.position.y = 0; return obj; },
};

export class Traffic {
  constructor(scene, { count = 20, seed = (Math.random() * 1e9) | 0 } = {}) {
    this.scene = scene; this.cars = []; this.ready = false; this.count = count; this.seed = seed; this.lamps = [];
  }
  async init() {
    const names = ['Taxi.glb', 'NormalCar1.glb', 'NormalCar2.glb', 'SUV.glb', 'SportsCar.glb', 'SportsCar2.glb', 'Cop.glb'];
    const scenes = await Promise.all(names.map(n => loader.loadAsync('assets/models/Vehicles/' + n).then(g => { prepareCharacter(g.scene); return g.scene; })));
    this.sim = new TrafficSim({ seed: this.seed, count: this.count });
    this.sim.cars.forEach((c, i) => {
      c.model = names[i % names.length].slice(0, -4);
      c.occupied = true;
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
  // A real signal for every approach: a pole on the right-hand sidewalk corner, level with a
  // painted stop line, and a three-lens head facing the cars it controls. The positions come from
  // signalLayout() in traffic-sim.js, the same numbers the cars stop at (tested in node).
  addSignalLamps() {
    const steel = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.6, roughness: 0.5 });
    const paint = new THREE.MeshBasicMaterial({ color: 0xe8e8e8 });
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.11, SIGNAL_H, 10);
    const headGeo = new THREE.BoxGeometry(0.42, 1.15, 0.3);
    const visorGeo = new THREE.BoxGeometry(0.42, 0.05, 0.18);
    const lensGeo = new THREE.CircleGeometry(0.13, 16);
    const lineGeo = new THREE.PlaneGeometry(1, 1);
    const off = { R: 0x3a0808, Y: 0x3a2c06, G: 0x06301a }, on = { R: 0xff2a2a, Y: 0xffcc22, G: 0x22ff66 };
    this.lensMat = {};
    for (const k of ['R', 'Y', 'G']) this.lensMat[k] = { on: new THREE.MeshBasicMaterial({ color: on[k] }), off: new THREE.MeshBasicMaterial({ color: off[k] }) };
    for (const s of signalLayout()) {
      const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][s.d];
      const g = new THREE.Group();
      g.position.set(s.x, SIDEWALK_Y, s.z);
      g.rotation.y = Math.atan2(-dx, -dz);       // local +z faces back down the approach, at the drivers
      g.name = `signal_${s.i}_${s.j}_${s.d}`;
      const pole = new THREE.Mesh(poleGeo, steel); pole.position.y = SIGNAL_H / 2; g.add(pole);
      // Aim the head at the centre of the approaching lane 12 m back.
      const face = new THREE.Group();
      face.rotation.y = -Math.atan2(Math.hypot(s.x-s.line.x,s.z-s.line.z),12);
      g.add(face);
      const head = new THREE.Mesh(headGeo, steel); head.position.set(0, SIGNAL_H - 0.55, 0.2); face.add(head);
      const lenses = {};
      [['R', 0.36], ['Y', 0], ['G', -0.36]].forEach(([k, y]) => {
        const m = new THREE.Mesh(lensGeo, this.lensMat[k].off); m.position.set(0, SIGNAL_H - 0.55 + y, 0.351); face.add(m); lenses[k] = m;
        const v = new THREE.Mesh(visorGeo, steel); v.position.set(0, SIGNAL_H - 0.55 + y + 0.15, 0.44); face.add(v);
      });
      this.scene.add(g);
      const L = s.line, line = new THREE.Mesh(lineGeo, paint);
      line.rotation.x = -Math.PI / 2;
      line.scale.set(L.along[0] ? L.length : L.width, L.along[0] ? L.width : L.length, 1);
      line.position.set(L.x, ROAD_Y + 0.02, L.z);
      line.name = g.name + '_stopline';
      this.scene.add(line);
      this.lamps.push({ g, lenses, n: s.node, d: s.d, lit: null });
    }
  }
  update(dt, player, vehicles = []) {
    if (!this.ready) return;
    dt = Math.min(dt, MAX_DT);
    const p = playerXZ(player);
    for (let left = dt; left > 1e-6; left -= SUBSTEP) this.sim.update(Math.min(SUBSTEP, left), p, vehicles);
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
    for (const l of this.lamps) {
      const st = this.sim.lights.state(l.n, l.d, this.sim.t);
      if (st === l.lit) continue;
      for (const k of ['R', 'Y', 'G']) l.lenses[k].material = this.lensMat[k][k === st ? 'on' : 'off'];
      l.lit = st;
    }
  }
}

// Pedestrians walk baked loops around each block's sidewalk, with the walk clip matched to
// their real ground speed so feet do not slide, and they stop for each other and the player.
export class Pedestrians {
  constructor(scene, { count = 40, seed = (Math.random() * 1e9) | 0 } = {}) {
    this.scene = scene; this.list = []; this.ready = false; this.count = count; this.seed = seed;
  }
  async init() {
    const ids = [];
    for (let i = 2; i <= 16; i++) ids.push('NC7_Pedestrian_' + String(i).padStart(2, '0') + '_001.glb');
    const gltfs = await Promise.all([...ids, "NC7_Police_17_001.glb", "NC7_Police_18_001.glb"].map(n => loader.loadAsync('assets/models/Characters/' + n).catch(() => null)));
    const officers = gltfs.splice(-2).filter(Boolean);
    officers.forEach(g => prepareCharacter(g.scene));
    const ok = gltfs.filter(Boolean);
    ok.forEach(g => prepareCharacter(g.scene));   // clones share these materials
    if (!ok.length) return;
    this.sim = new PedSim(PED_LOOPS, { seed: this.seed, count: this.count });
    this.sim.peds.forEach((p, i) => {
      const g = (i%6 === 0 && officers[(i/6)%officers.length]) || ok[i % ok.length];
      const obj = skClone(g.scene);                 // model faces +z
      obj.traverse(o => { if (o.isSkinnedMesh) o.frustumCulled = false; });
      const holder = new THREE.Group();
      holder.position.set(p.x,SIDEWALK_Y,p.z);
      holder.add(obj, contactShadow());
      this.scene.add(holder);
      const mixer = new THREE.AnimationMixer(obj);
      const walkClip = g.animations.find(a => /^walk$/i.test(a.name)) || g.animations.find(a => /walk/i.test(a.name));
      const idleClip = g.animations.find(a => /idle/i.test(a.name));
      const walk = walkClip ? mixer.clipAction(walkClip) : null;
      const idle = idleClip ? mixer.clipAction(idleClip) : null;
      if (walk) { walk.time = Math.random() * walkClip.duration; walk.play(); }
      if (idle) { idle.play(); idle.setEffectiveWeight(0); }
      this.list.push({ holder, mixer, walk, idle, blend: 0, yaw: Math.atan2(p.hx, p.hz) });
    });
    this.ready = true;
    this.draw(0);
  }
  update(dt, player) {
    if (!this.ready) return;
    dt = Math.min(dt, MAX_DT);
    const p = playerXZ(player); this.playerX = p.x; this.playerZ = p.z;
    for (let left = dt; left > 1e-6; left -= SUBSTEP) this.sim.update(Math.min(SUBSTEP, left), p);
    this.draw(dt);
  }
  draw(dt) {
    this.sim.peds.forEach((p, k) => {
      const v = this.list[k];
      const target = Math.atan2(p.hx, p.hz);
      let dy = target - v.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      v.yaw += dy * Math.min(1, dt * 8 || 1);
      if (v.incapacitated) { v.holder.visible = true; return; }
      if (v.intent) { v.holder.visible=true; v.mixer.update(dt); syncAccessory(v); return; }
      v.holder.position.set(p.x, SIDEWALK_Y, p.z);
      v.holder.rotation.y = v.yaw;
      v.blend += (Math.min(1, p.v / 0.55) - v.blend) * (1 - Math.exp(-12 * dt));
      const moving = v.blend;
      const near = Math.hypot(p.x-(this.playerX||0),p.z-(this.playerZ||0)) < 90;
      v.holder.visible = near;
      if (v.walk) { v.walk.timeScale = Math.max(p.v, 0.05) / WALK_CLIP_SPEED; v.walk.setEffectiveWeight(v.idle ? moving : 1); }
      if (v.idle) v.idle.setEffectiveWeight(1 - moving);
      if (near) { v.mixer.update(dt); syncAccessory(v); }
    });
  }
}

// Shared soft contact decal; no second city-wide shadow render pass.
let shadow;
export function contactShadow() {
  if (!shadow) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d'), fade = ctx.createRadialGradient(32,32,2,32,32,32);
    fade.addColorStop(0,'#05031bcc'); fade.addColorStop(1,'#05031b00');
    ctx.fillStyle = fade; ctx.fillRect(0,0,64,64);
    shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.35,0.92), new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false}));
    shadow.rotation.x = -Math.PI/2; shadow.position.y = 0.018;
  }
  return shadow.clone();
}
