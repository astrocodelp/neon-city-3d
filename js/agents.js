// Street life: cars on the road grid, pedestrians on the sidewalks.
import * as THREE from './three.module.js';
import { GLTFLoader } from './GLTFLoader.js';
import { clone as skClone } from '../utils/SkeletonUtils.js';
const loader = new GLTFLoader();
const ROAD = 12; // metres between blocks
const STEP = 56; // block (44) + road (12)
// road centre lines: x = ..., z = ...
const LINES = [-84, -28, 28, 84];
const EXTENT = 112;

export class Traffic {
  constructor(scene) { this.scene = scene; this.cars = []; this.ready = false; }
  async init() {
    const names = ['Taxi.glb', 'NormalCar1.glb', 'NormalCar2.glb', 'SUV.glb', 'SportsCar.glb', 'SportsCar2.glb', 'Cop.glb'];
    const scenes = await Promise.all(names.map(n => loader.loadAsync('assets/models/Vehicles/' + n).then(g => g.scene)));
    for (let i = 0; i < 14; i++) {
      const src = scenes[i % scenes.length];
      const car = src.clone(true);
      const holder = new THREE.Group();
      holder.add(car);
      this.scene.add(holder);
      this.cars.push({ holder, axis: i % 2 ? 'x' : 'z', line: LINES[i % LINES.length], dir: i % 3 ? 1 : -1, pos: -EXTENT + Math.random() * 2 * EXTENT, speed: 9 + Math.random() * 4 });
    }
    this.ready = true;
  }
  update(dt) {
    if (!this.ready) return;
    for (const c of this.cars) {
      c.pos += c.dir * c.speed * dt;
      if (c.pos > EXTENT) c.pos = -EXTENT;
      if (c.pos < -EXTENT) c.pos = EXTENT;
      const lane = c.line + (c.dir > 0 ? 2.5 : -2.5);
      if (c.axis === 'x') { c.holder.position.set(c.pos, 0, lane); c.holder.rotation.y = c.dir > 0 ? 0 : Math.PI; }
      else { c.holder.position.set(lane, 0, c.pos); c.holder.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
    }
  }
}

// Pedestrians walk the sidewalks of the road grid, looping their idle/walk clip.
export class Pedestrians {
  constructor(scene) { this.scene = scene; this.list = []; this.ready = false; }
  async init() {
    const ids = [];
    for (let i = 2; i <= 16; i++) ids.push('NC7_Pedestrian_' + String(i).padStart(2, '0') + '_001.glb');
    const gltfs = await Promise.all(ids.slice(0, 8).map(n => loader.loadAsync('assets/models/Characters/' + n).catch(() => null)));
    const ok = gltfs.filter(Boolean);
    if (!ok.length) return;
    for (let i = 0; i < 16; i++) {
      const g = ok[i % ok.length];
      const obj = skClone(g.scene);
      const holder = new THREE.Group();
      holder.add(obj);
      this.scene.add(holder);
      const mixer = new THREE.AnimationMixer(obj);
      const clip = g.animations.find(a => /walk/i.test(a.name)) || g.animations[0];
      if (clip) { const act = mixer.clipAction(clip); act.time = Math.random() * clip.duration; act.play(); }
      this.list.push({ holder, mixer, axis: i % 2 ? 'x' : 'z', line: LINES[i % LINES.length], side: i % 4 < 2 ? 1 : -1, dir: i % 3 ? 1 : -1, pos: -EXTENT + Math.random() * 2 * EXTENT, speed: 1.2 + Math.random() * 0.6 });
    }
    this.ready = true;
  }
  update(dt) {
    if (!this.ready) return;
    for (const c of this.list) {
      c.mixer.update(dt);
      c.pos += c.dir * c.speed * dt;
      if (c.pos > EXTENT) c.pos = -EXTENT;
      if (c.pos < -EXTENT) c.pos = EXTENT;
      const off = c.line + c.side * 7.5;
      if (c.axis === 'x') { c.holder.position.set(c.pos, 0.4, off); c.holder.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
      else { c.holder.position.set(off, 0.4, c.pos); c.holder.rotation.y = c.dir > 0 ? 0 : Math.PI; }
    }
  }
}
