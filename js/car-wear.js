// What a battered car does: it smokes, and with nothing left it only limps along. Pure rules plus one small cloud.
import * as THREE from './three.module.js';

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

const COUNT = 26;
export class CarSmoke {
  constructor(scene) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d'), soft = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    soft.addColorStop(0, 'rgba(255,255,255,.75)'); soft.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = soft; g.fillRect(0, 0, 64, 64);
    this.spots = new Float32Array(COUNT * 3);
    this.age = Array.from({ length: COUNT }, (_, i) => i / COUNT);
    this.drift = this.age.map(a => [Math.sin(a * 40) * .5, Math.cos(a * 70) * .5]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.spots, 3));
    this.material = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(canvas), size: 1.6, transparent: true, depthWrite: false, opacity: 0, color: 0x8a8f98 });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false; this.points.visible = false; this.points.name = 'Car smoke';
    scene.add(this.points);
  }
  update(dt, vehicle, ground) {
    const amount = vehicle ? wear(vehicle.health) : 0;
    this.points.visible = amount > 0;
    if (!amount) return;
    // Out of the bonnet; every puff stays behind in the street as the car moves on.
    const nose = 1.7, x = vehicle.x + Math.sin(vehicle.heading) * nose, z = vehicle.z + Math.cos(vehicle.heading) * nose;
    for (let i = 0; i < COUNT; i++) {
      const fresh = this.spots[i * 3 + 1] === 0;
      this.age[i] += dt * .8;
      if (this.age[i] >= 1 || fresh) {
        this.age[i] %= 1;
        this.spots.set([x + this.drift[i][0] * .4, ground + .9, z + this.drift[i][1] * .4], i * 3);
      }
      this.spots[i * 3] += this.drift[i][0] * dt;
      this.spots[i * 3 + 1] += dt * (1 + 1.4 * amount);
      this.spots[i * 3 + 2] += this.drift[i][1] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.material.opacity = .5 + .4 * amount;
    this.material.color.setHex(amount >= 1 ? 0x34363c : 0x8a8f98);
    this.material.size = 1.5 + amount;
  }
}
