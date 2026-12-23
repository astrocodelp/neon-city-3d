// Three.js markers for the active heist objective.
import * as THREE from './three.module.js';

/** 0 with the camera in the light column, 1 from seven metres away. */
export const clearOf = (at, eye) => (eye ? Math.max(0, Math.min(1, (Math.hypot(at.x - eye.x, at.z - eye.z) - 3) / 4)) : 1);

export class HeistMarkers {
  constructor(scene, system, ground = 0.4) {
    this.scene = scene;
    this.system = system;
    this.ground = ground;
    this.group = new THREE.Group();
    this.group.name = 'Heist objective';
    const ringGeo = new THREE.RingGeometry(1.5, 2.05, 48);
    // Gold all over: the text, the route and the map call this marker gold.
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe156, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = ground + 0.05;
    this.group.add(this.ring);
    const beamGeo = new THREE.CylinderGeometry(0.28, 1.15, 8, 24, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffe156, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.beam.position.y = ground + 4;
    this.group.add(this.beam);
    const coreGeo = new THREE.OctahedronGeometry(0.55);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe156 });
    this.core = new THREE.Mesh(coreGeo, coreMat);
    this.core.position.y = ground + 2.2;
    this.group.add(this.core);
    this.group.visible = false;
    scene.add(this.group);
  }

  sync() {
    const h = this.system.active();
    const s = this.system.stage();
    const visible = !!(h && s && this.system.get(h.id).status === 'active');
    this.group.visible = visible;
    if (visible) this.group.position.set(s.x, 0, s.z);
  }

  /** eye: the camera. Close to the marker the light column gives way, so the picture is not all gold. */
  update(t,target,eye) {
    this.sync();
    if (!this.group.visible) return;
    if (target) this.group.position.set(target.x,0,target.z);
    this.core.rotation.y = t * 1.8;
    this.core.position.y = this.ground + 2.2 + Math.sin(t * 2.4) * 0.25;
    this.ring.scale.setScalar(1 + Math.sin(t * 3) * 0.08);
    const clear = clearOf(this.group.position, eye);
    this.beam.material.opacity = (0.22 + Math.sin(t * 2) * 0.08) * clear;
    this.beam.visible = this.core.visible = clear > 0;
    this.core.scale.setScalar(clear);
  }
}

export function objectiveDistance(system, x, z) {
  const s = system.stage();
  return s ? Math.round(Math.hypot(x - s.x, z - s.z)) : 0;
}