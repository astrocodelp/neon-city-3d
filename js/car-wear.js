// What a battered car does: it smokes, and with nothing left it only limps along. Pure rules plus one small cloud.
import * as THREE from './three.module.js';
import { specOf } from './vehicle-classes.js';

export const SMOKE_FROM = 45, LIMP = .55;
/** 0 for a sound car, 1 for a wreck. */
export const wear = health => Math.max(0, Math.min(1, (SMOKE_FROM - (health ?? 100)) / SMOKE_FROM));
/** Share of its top speed a car still reaches. */
export const pace = health => ((health ?? 100) <= 0 ? LIMP : 1);
/** What is left of a vehicle's acceleration and top speed. One without a class only knows sound or wrecked. */
export function power(health, spec) {
  const left = health ?? 100;
  if (left <= 0) return spec?.cls ? { accel: .6, top: LIMP } : { accel: 1, top: LIMP };
  if (!spec?.cls || left > SMOKE_FROM) return SOUND;
  return left > 25 ? SMOKING : FAILING;
}
const SOUND = { accel: 1, top: 1 }, SMOKING = { accel: .9, top: .93 }, FAILING = { accel: .75, top: .82 };
/** The line to show when health falls from `before` to `after`, or null. */
export function wearNote(before, after) {
  if (after <= 0 && before > 0) return 'The engine is giving out. Take another car, or have it fixed at Westgate Repairs.';
  if (after <= SMOKE_FROM && before > SMOKE_FROM) return 'Your car is smoking. A few more hits and it will only limp.';
  return null;
}

const COUNT = 48, CARS = 3;
/** The worn-out cars nearest to `eye`, at most three, written into `out`. */
export function smokers(cars, eye, out = []) {
  out.length = 0;
  for (const car of cars) {
    if (!wear(car.health)) continue;
    const far = eye ? (car.x - eye.x) ** 2 + (car.z - eye.z) ** 2 : 0;
    if (far > 90 * 90) continue;
    let at = out.length;
    while (at > 0 && far < out[at - 1].far) at--;
    if (at < CARS) out.splice(at, 0, { car, far });
    if (out.length > CARS) out.length = CARS;
  }
  return out;
}
export class CarSmoke {
  /** low: true on weak devices, for half the puffs. */
  constructor(scene, { low = () => false } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d'), soft = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    soft.addColorStop(0, 'rgba(255,255,255,.75)'); soft.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = soft; g.fillRect(0, 0, 64, 64);
    this.low = low; this.list = [];
    this.spots = new Float32Array(COUNT * 3).fill(-50); this.shades = new Float32Array(COUNT * 4);
    this.age = Array.from({ length: COUNT }, (_, i) => i / COUNT);
    this.drift = this.age.map(a => [Math.sin(a * 40) * .5, Math.cos(a * 70) * .5]);
    this.dark = new Float32Array(COUNT);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.spots, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.shades, 4));
    this.material = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(canvas), size: 2.3, transparent: true, depthWrite: false, vertexColors: true });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false; this.points.visible = false; this.points.name = 'Car smoke';
    scene.add(this.points);
  }
  /** cars: any vehicles; the worst three near `eye` smoke. */
  update(dt, cars, ground, eye = null) {
    const list = smokers(cars, eye, this.list), count = this.low() ? 26 : COUNT;
    this.points.visible = list.length > 0;
    if (!list.length) { this.spots.fill(-50); return; }
    for (let i = 0; i < COUNT; i++) {
      this.age[i] += dt * .7;
      if (this.age[i] >= 1 || this.spots[i * 3 + 1] < -9) {
        // Out of the bonnet of one of them; every puff stays behind in the street as the car moves on.
        const { car } = list[i % list.length], amount = wear(car.health), fresh = this.spots[i * 3 + 1] < -9;
        const { cls, L, H } = specOf(car), nose = cls ? L / 2 - .6 : 1.7, s = Math.sin(car.heading), c = Math.cos(car.heading);
        this.age[i] %= 1;
        // A light one gives a thin thread, a wreck a cloud.
        this.dark[i] = i < count && i % 6 < 2 + 4 * amount ? amount : -1;
        this.spots.set([car.x + s * nose + this.drift[i][0] * .5, ground + Math.min(.95, H * .6), car.z + c * nose + this.drift[i][1] * .5], i * 3);
        if (fresh) this.spots[i * 3 + 1] += this.age[i] * 1.2;
      }
      const amount = Math.max(0, this.dark[i]), age = this.age[i], tone = amount >= 1 ? .008 : .12 - .10 * amount;
      this.spots[i * 3] += this.drift[i][0] * dt * (1 + age);
      this.spots[i * 3 + 1] += dt * (1 + 1.3 * amount);
      this.spots[i * 3 + 2] += this.drift[i][1] * dt * (1 + age);
      this.shades.set([tone, tone, tone * 1.05, this.dark[i] < 0 ? 0 : Math.min(1, age * 8) * (1 - age) * (.6 + .4 * amount)], i * 4);
    }
    this.points.geometry.attributes.position.needsUpdate = this.points.geometry.attributes.color.needsUpdate = true;
  }
}
