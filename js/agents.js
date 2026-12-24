// Street life: cars on the road grid, pedestrians on the sidewalks.
// The rules live in traffic-sim.js (no three.js, tested in node); this file only loads the
// models and draws the simulation each frame.
import * as THREE from './three.module.js';
import { DECK } from './vehicle-classes.js';
import { GLTFLoader } from './GLTFLoader.js';
import { clone as skClone } from '../utils/SkeletonUtils.js';
import { TrafficSim, PedSim, WALK_CLIP_SPEED, signalLayout } from './traffic-sim.js';
import { PED_LOOPS } from './ped-paths.js';
import { OUTER_PED_LOOPS } from './ped-paths-outer.js';
import { PARK_LOOPS } from './park-plan.js';
import { syncAccessory } from './street-effects.js';
import { prepareCharacter } from './material-fix.js';
import { mergeGeometries } from '../utils/BufferGeometryUtils.js';
import { updateSignalLamps } from './render-budget.js';
import { versioned } from './asset-version.js';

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
  // fleet: js/vehicle-fleet.js draws the cars. Without one they are clones of the old model files.
  constructor(scene, { count = 20, seed = (Math.random() * 1e9) | 0, fleet = null } = {}) {
    this.near = null; // set before init(): where the first cars go
    this.scene = scene; this.fleet = fleet; this.cars = []; this.ready = false; this.count = count; this.seed = seed; this.lamps = [];
  }
  async init() {
    const names = ['Taxi.glb', 'NormalCar1.glb', 'NormalCar2.glb', 'SUV.glb', 'SportsCar.glb', 'SportsCar2.glb', 'Cop.glb'];
    const scenes = this.fleet ? [] : await Promise.all(names.map(n => loader.loadAsync(versioned('assets/models/Vehicles/' + n)).then(g => { prepareCharacter(g.scene); return g.scene; })));
    this.sim = new TrafficSim({ seed: this.seed, count: this.count, near: this.near, deck: this.fleet ? DECK : null });
    this.sim.cars.forEach((c, i) => {
      c.model ??= names[i % names.length].slice(0, -4);     // a deck in the sim has dealt the models already
      c.occupied = true;
      const holder = new THREE.Group();
      holder.name = 'traffic_car';                          // city-look.js paints these
      if (!this.fleet) holder.add(scenes[i % scenes.length].clone(true));   // model nose points along +x
      this.scene.add(holder);
      this.fleet?.add(holder, c.model, { source: c, kind: 'traffic' });
      this.cars.push({ holder, yaw: Math.atan2(-c.hz, c.hx) });
    });
    this.addSignalLamps();
    this.ready = true;
    this.draw(0);
  }
  // A real signal for every approach: a pole on the right-hand sidewalk corner, level with a
  // painted stop line, and a three-lens head facing the cars it controls. The positions come from
  // signalLayout() in traffic-sim.js, the same numbers the cars stop at (tested in node).
  // All signals of the city draw as four instanced meshes (poles, heads with visors, lenses, stop
  // lines) instead of nine meshes each; a lens changes colour only when its phase changes.
  addSignalLamps() {
    const layout = signalLayout(), n = layout.length;
    const steel = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.6, roughness: 0.5 });
    const paint = new THREE.MeshBasicMaterial({ color: 0xe8e8e8 });
    const LENS_Y = [['R', 0.36], ['Y', 0], ['G', -0.36]];
    const poleGeo = new THREE.CylinderGeometry(0.09, 0.11, SIGNAL_H, 10).translate(0, SIGNAL_H / 2, 0);
    const housingGeo = mergeGeometries([
      new THREE.BoxGeometry(0.42, 1.15, 0.3).translate(0, SIGNAL_H - 0.55, 0.2),
      ...LENS_Y.map(([, y]) => new THREE.BoxGeometry(0.42, 0.05, 0.18).translate(0, SIGNAL_H - 0.55 + y + 0.15, 0.44)),
    ]);
    const lensGeo = new THREE.CircleGeometry(0.13, 16);
    const lineGeo = new THREE.PlaneGeometry(1, 1);
    const off = { R: 0x3a0808, Y: 0x3a2c06, G: 0x06301a }, on = { R: 0xff2a2a, Y: 0xffcc22, G: 0x22ff66 };
    // Colour tokens per lens: a lamp's lenses[k].color is always one of these two objects.
    this.lensMat = {};
    for (const k of ['R', 'Y', 'G']) this.lensMat[k] = { on: new THREE.Color(on[k]), off: new THREE.Color(off[k]) };
    const mesh = (geo, mat, count, name) => {
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.name = name; m.matrixAutoUpdate = false;
      this.scene.add(m);
      return m;
    };
    const poles = mesh(poleGeo, steel, n, 'signal_poles');
    const heads = mesh(housingGeo, steel, n, 'signal_heads');
    const lenses = this.lensMesh = mesh(lensGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), n * 3, 'signal_lenses');
    const lines = this.stopLines = mesh(lineGeo, paint, n, 'signal_stoplines');
    const local = new THREE.Object3D(), m4 = new THREE.Matrix4();
    layout.forEach((s, idx) => {
      const [dx, dz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][s.d];
      // A plain Object3D per signal (not in the scene) keeps the pose, the name and the place
      // the browser checks read.
      const g = new THREE.Object3D();
      g.position.set(s.x, SIDEWALK_Y, s.z);
      g.rotation.y = Math.atan2(-dx, -dz);       // local +z faces back down the approach, at the drivers
      g.name = `signal_${s.i}_${s.j}_${s.d}`;
      // Aim the head at the centre of the approaching lane 12 m back.
      const face = new THREE.Object3D();
      face.rotation.y = -Math.atan2(Math.hypot(s.x - s.line.x, s.z - s.line.z), 12);
      g.add(face);
      g.updateMatrixWorld(true);
      poles.setMatrixAt(idx, g.matrixWorld);
      heads.setMatrixAt(idx, face.matrixWorld);
      const lamp = { g, lenses: {}, n: s.node, d: s.d, lit: null };
      LENS_Y.forEach(([k, y], li) => {
        const index = idx * 3 + li;
        m4.makeTranslation(0, SIGNAL_H - 0.55 + y, 0.351).premultiply(face.matrixWorld);
        lenses.setMatrixAt(index, m4);
        lenses.setColorAt(index, this.lensMat[k].off);
        lamp.lenses[k] = { index, color: this.lensMat[k].off };
      });
      lamp.setState = st => {
        for (const k of ['R', 'Y', 'G']) {
          const lens = lamp.lenses[k];
          lens.color = this.lensMat[k][k === st ? 'on' : 'off'];
          lenses.setColorAt(lens.index, lens.color);
        }
        this.lensDirty = true;
      };
      const L = s.line;
      local.position.set(L.x, ROAD_Y + 0.02, L.z);
      local.rotation.set(-Math.PI / 2, 0, 0);
      local.scale.set(L.along[0] ? L.length : L.width, L.along[0] ? L.width : L.length, 1);
      local.updateMatrix();
      lines.setMatrixAt(idx, local.matrix);
      this.lamps.push(lamp);
    });
    for (const m of [poles, heads, lenses, lines]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
    lenses.instanceColor.needsUpdate = true;
  }
  update(dt, player, vehicles = []) {
    if (!this.ready) return;
    dt = Math.min(dt, MAX_DT);
    const p = playerXZ(player);
    for (let left = dt; left > 1e-6; left -= SUBSTEP) this.sim.update(Math.min(SUBSTEP, left), p, vehicles);
    this.draw(dt);
  }
  // After a car was moved to another street it must not swing round there.
  snap(i) { const c = this.sim.cars[i]; this.cars[i].yaw = Math.atan2(-c.hz, c.hx); }
  draw(dt) {
    this.sim.cars.forEach((c, k) => {
      const view = this.cars[k];
      // heading eases toward the path direction, so turns read as smooth arcs
      const target = Math.atan2(-c.hz, c.hx);
      let dy = target - view.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      view.yaw += dy * Math.min(1, dt * 12 || 1);
      view.holder.position.set(c.x, ROAD_Y, c.z);
      view.holder.rotation.y = view.yaw;
      const drawn = this.fleet?.own(view.holder, c, 'traffic');
      if (drawn && this.sim.signalsOf) drawn.signals = this.sim.signalsOf(c);
    });
    updateSignalLamps(this.lamps, this.sim.lights, this.sim.t);
    if (this.lensDirty) { this.lensMesh.instanceColor.needsUpdate = true; this.lensDirty = false; }
  }
}

// Pedestrians walk baked loops around each block's sidewalk, with the walk clip matched to
// their real ground speed so feet do not slide, and they stop for each other and the player.
export class Pedestrians {
  // camera: optional; when given, off-screen people skip their animation update.
  // hideDistance: people further away are hidden. fullRateDistance: beyond it the skeleton
  // updates at about 10 Hz instead of every pedestrian step.
  constructor(scene, { count = 40, seed = (Math.random() * 1e9) | 0, camera = null, hideDistance = 60, fullRateDistance = 25, contactShadows = true } = {}) {
    this.near = null; // set before init(): where the first people go
    this.scene = scene; this.list = []; this.ready = false; this.count = count; this.seed = seed;
    this.camera = camera; this.hideDistance = hideDistance; this.fullRateDistance = fullRateDistance; this.contactShadows = contactShadows;
  }
  async init() {
    const ids = [];
    for (let i = 2; i <= 16; i++) ids.push('NC7_Pedestrian_' + String(i).padStart(2, '0') + '_001.glb');
    const gltfs = await Promise.all([...ids, "NC7_Police_17_001.glb", "NC7_Police_18_001.glb"].map(n => loader.loadAsync(versioned('assets/models/Characters/' + n)).catch(() => null)));
    const officers = gltfs.splice(-2).filter(Boolean);
    officers.forEach(g => prepareCharacter(g.scene));
    const ok = gltfs.filter(Boolean);
    ok.forEach(g => prepareCharacter(g.scene));   // clones share these materials
    this.officerModels = officers; this.peopleModels = ok; // loaded once: other systems clone these
    if (!ok.length) return;
    this.sim = new PedSim([...PED_LOOPS, ...OUTER_PED_LOOPS, ...PARK_LOOPS], { seed: this.seed, count: this.count, near: this.near });
    this.sim.peds.forEach((p, i) => {
      const g = (i%6 === 0 && officers[(i/6)%officers.length]) || ok[i % ok.length];
      const obj = skClone(g.scene);                 // model faces +z
      characterBounds(obj);
      const holder = new THREE.Group();
      holder.position.set(p.x,SIDEWALK_Y,p.z);
      holder.add(obj);
      if (this.contactShadows) holder.add(contactShadow());
      this.scene.add(holder);
      const mixer = new THREE.AnimationMixer(obj);
      const walkClip = g.animations.find(a => /^walk$/i.test(a.name)) || g.animations.find(a => /walk/i.test(a.name));
      const idleClip = g.animations.find(a => /idle/i.test(a.name));
      const runClip = g.animations.find(a => /^run$/i.test(a.name));
      const walk = walkClip ? mixer.clipAction(walkClip) : null;
      const idle = idleClip ? mixer.clipAction(idleClip) : null;
      if (walk) { walk.time = Math.random() * walkClip.duration; walk.play(); }
      if (idle) { idle.play(); idle.setEffectiveWeight(0); }
      const run = runClip ? mixer.clipAction(runClip).play().setEffectiveWeight(0) : null;   // street-life.js fades it in
      this.list.push({ holder, mixer, walk, idle, run, blend: 0, yaw: Math.atan2(p.hx, p.hz) });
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
  snap(i) { const p = this.sim.peds[i], v = this.list[i]; v.yaw = Math.atan2(p.hx, p.hz); v.blend = 1; }
  draw(dt) {
    const frustum = this.camera ? cameraFrustum(this.camera) : null;
    const hide = this.hideDistance, full = this.fullRateDistance;
    this.sim.peds.forEach((p, k) => {
      const v = this.list[k];
      const target = Math.atan2(p.hx, p.hz);
      let dy = target - v.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      v.yaw += dy * Math.min(1, dt * 8 || 1);
      if (v.incapacitated) { v.holder.visible = v.holder.matrixWorldAutoUpdate = true; return; }
      if (v.intent) { v.holder.visible = v.holder.matrixWorldAutoUpdate = true; v.mixer.update(dt); syncAccessory(v); return; }
      v.holder.position.set(p.x, SIDEWALK_Y, p.z);
      v.holder.rotation.y = v.yaw;
      v.blend += (Math.min(1, p.v / 0.55) - v.blend) * (1 - Math.exp(-12 * dt));
      const moving = v.blend;
      v.run?.setEffectiveWeight(0); v.gait = 0;       // back on the route after running
      const dist = Math.hypot(p.x-(this.playerX||0),p.z-(this.playerZ||0));
      const near = dist < hide;
      v.holder.visible = v.holder.matrixWorldAutoUpdate = near;   // nobody needs the bones of a hidden person
      if (v.walk) { v.walk.timeScale = Math.max(p.v, 0.05) / WALK_CLIP_SPEED; v.walk.setEffectiveWeight(v.idle ? moving : 1); }
      if (v.idle) v.idle.setEffectiveWeight(1 - moving);
      // Skeletons cost CPU every update: skip people off screen, and step distant ones at
      // about 10 Hz. Skipped time is kept, so the walk cycle stays in phase when they return.
      v.animDt = (v.animDt || 0) + dt;
      if (!near || (frustum && !frustum.intersectsSphere(pedSphere(v.holder.position)))) return;
      if (dist > full && v.animDt < 0.1) return;
      v.mixer.update(v.animDt); v.animDt = 0; syncAccessory(v);
    });
  }
}

// A person's skinned meshes get one fixed bounding sphere around the body (centre 0.9 m above
// the feet, 1.5 m radius, so a raised arm or a body lying on the ground stays inside), written
// in each mesh's own space. three.js then frustum-culls them like any mesh without recomputing
// skinned bounds, which needs every vertex.
const BODY_CENTRE = new THREE.Vector3(0, 0.9, 0), BODY_RADIUS = 1.5;
export function characterBounds(root) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert(), m = new THREE.Matrix4();
  root.traverse(o => {
    if (!o.isSkinnedMesh) return;
    m.multiplyMatrices(toRoot, o.matrixWorld).invert();     // root space -> mesh space
    const scale = new THREE.Vector3().setFromMatrixScale(m);
    o.boundingSphere = new THREE.Sphere(BODY_CENTRE.clone().applyMatrix4(m), BODY_RADIUS * Math.max(scale.x, scale.y, scale.z));
    o.frustumCulled = true;
  });
}
const _frustum = new THREE.Frustum(), _viewProj = new THREE.Matrix4(), _sphere = new THREE.Sphere(new THREE.Vector3(), BODY_RADIUS);
function cameraFrustum(camera) {
  camera.updateMatrixWorld();
  return _frustum.setFromProjectionMatrix(_viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
}
function pedSphere(pos) { _sphere.center.set(pos.x, pos.y + BODY_CENTRE.y, pos.z); return _sphere; }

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
    shadow.name = 'contact_shadow';                          // city-look.js draws all of them in one call
  }
  return shadow.clone();
}
