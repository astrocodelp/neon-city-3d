// Tyre marks on the ground and sparks along a wall: two instanced meshes, so two draws at most and
// none while there is nothing to show.
import * as THREE from '../three.module.js';
import { onRoad } from '../city-layout.js';
import { specOf } from '../vehicle-classes.js';

const SPACING = 0.6;                                // how often the rear wheels print
const ROAD = 0.06, PAVEMENT = 0.42;                 // a little above each surface
const STAY = 40, FADE = 4;                          // seconds after the last mark
const SPARK_LIFE = 0.35;
const DARK = 0.42;

const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const UP = new THREE.Vector3(0, 1, 0);

export function createGroundMarks(scene, { marks = 160, sparks = 24, random = Math.random } = {}) {
  const make = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0; mesh.visible = mesh.frustumCulled = mesh.castShadow = mesh.receiveShadow = false;
    scene.add(mesh);
    return mesh;
  };
  const tyres = make(new THREE.PlaneGeometry(0.24, 0.7), new THREE.MeshBasicMaterial({
    color: 0x08080c, transparent: true, opacity: DARK, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }), marks);
  const glow = sparks ? make(new THREE.BoxGeometry(0.035, 0.035, 0.2), new THREE.MeshBasicMaterial({ color: 0xffc46a, toneMapped: false }), sparks) : null;
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), dir = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  const live = []; // { x, y, z, vx, vy, vz, left }
  let next = 0, age = 0, from = null;

  /** Where the tyres that print are: behind the middle, to each side, and how much wider than a car's. */
  function tyresOf(car) {
    const { cls, wb, W, mass } = specOf(car);
    if (!cls) return { rear: 1.35, sides: [-0.8, 0.8], wide: 1 };
    return { rear: wb / 2, sides: cls === 'motorcycle' ? [0] : [-(W / 2 - 0.15), W / 2 - 0.15], wide: cls === 'motorcycle' ? 0.8 : mass > 5000 ? 1.6 : 1 };
  }

  // One print under each rear wheel. strength 0..1 widens it.
  function print(car, strength) {
    const sin = Math.sin(car.heading), cos = Math.cos(car.heading), { rear, sides, wide } = car.tyres;
    turn.setFromAxisAngle(UP, car.heading - (car.slip || 0)).multiply(flat); // along the travel, not the nose
    for (const side of sides) {
      const x = car.x - sin * rear + cos * side, z = car.z - cos * rear - sin * side;
      at.set(x, onRoad(x, z) ? ROAD : PAVEMENT, z);
      tyres.setMatrixAt(next, matrix.compose(at, turn, size.set((0.7 + 0.5 * strength) * wide, 1, 1)));
      next = (next + 1) % marks;
      tyres.count = Math.min(marks, Math.max(tyres.count, next || marks));
    }
    tyres.instanceMatrix.needsUpdate = true;
    tyres.visible = true; age = 0;
  }
  function draw() {
    if (!glow) return;
    live.forEach((s, i) => {
      turn.setFromUnitVectors(Z, dir.set(s.vx, s.vy, s.vz).normalize());
      const k = s.left / SPARK_LIFE;
      glow.setMatrixAt(i, matrix.compose(at.set(s.x, s.y, s.z), turn, size.set(k, k, 1)));
    });
    glow.count = live.length; glow.visible = live.length > 0;
    if (glow.visible) glow.instanceMatrix.needsUpdate = true;
  }
  return {
    tyres, glow,
    // Call each frame the tyres bite; prints follow the distance, not the frame rate.
    skid(car, strength = 1) {
      const slip = car.slip || 0, now = { x: car.x, z: car.z, heading: car.heading, slip };
      const gone = from ? Math.hypot(now.x - from.x, now.z - from.z) : SPACING;
      if (gone < SPACING) return;
      // A slow frame covers more ground: fill it in, or the line breaks into dashes.
      const tyres = tyresOf(car);
      const steps = from && gone < 6 ? Math.ceil(gone / SPACING - 0.2) : 1;
      for (let i = 1; i <= steps; i++) {
        const k = i / steps, mix = key => (from ? from[key] + (now[key] - from[key]) * k : now[key]);
        print({ x: mix('x'), z: mix('z'), heading: mix('heading'), slip: mix('slip'), tyres }, strength);
      }
      from = now;
    },
    lift() { from = null; },
    /** One spark, for a wreck: the engine throws them, no crash needed. */
    drip(x, y, z) {
      if (glow && live.length < sparks) live.push({ x, y, z, vx: (random() - 0.5) * 3, vy: 0.5 + random() * 1.5, vz: (random() - 0.5) * 3, left: SPARK_LIFE * (0.6 + 0.4 * random()) });
    },
    // (nx, nz) points away from what was hit.
    spark(x, y, z, nx, nz, impact) {
      if (!glow || impact < 4) return;
      const count = Math.min(sparks - live.length, Math.round(4 + impact / 2));
      for (let i = 0; i < count; i++) {
        const out = 1.5 + random() * 3, along = (random() - 0.5) * 7;
        live.push({ x, y, z, vx: nx * out - nz * along, vy: 1 + random() * 3, vz: nz * out + nx * along, left: SPARK_LIFE * (0.6 + 0.4 * random()) });
      }
    },
    update(dt) {
      if (tyres.visible) {
        age += dt;
        tyres.material.opacity = DARK * Math.min(1, Math.max(0, (STAY - age) / FADE));
        if (age >= STAY) { tyres.count = next = 0; tyres.visible = false; }
      }
      if (!live.length) return;
      for (let i = live.length - 1; i >= 0; i--) {
        const s = live[i];
        if ((s.left -= dt) <= 0) { live.splice(i, 1); continue; }
        s.vy -= 9.8 * dt; s.x += s.vx * dt; s.y = Math.max(0.05, s.y + s.vy * dt); s.z += s.vz * dt;
      }
      draw();
    },
    dispose() { for (const mesh of [tyres, glow]) if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); } },
    clear() { tyres.count = next = 0; tyres.visible = false; live.length = 0; from = null; draw(); },
  };
}
