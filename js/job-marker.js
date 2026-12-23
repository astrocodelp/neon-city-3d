// Three.js marker for the active street job: a cyan ring and beam (heist objectives are gold).
import * as THREE from './three.module.js';
import { clearOf } from './heist-view.js';

export class JobMarker {
  constructor(scene, ground = 0.4) {
    this.ground = ground;
    this.group = new THREE.Group();
    this.group.name = 'Street job objective';
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.05, 48),
      new THREE.MeshBasicMaterial({ color: 0x00d4ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = ground + 0.05;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 1.15, 8, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.y = ground + 4;
    this.ring = ring; this.beam = beam;
    this.group.add(ring, beam);
    this.group.visible = false;
    scene.add(this.group);
  }
  /** target: { x, z, radius? } or null to hide. */
  update(t, target, eye) {
    this.group.visible = !!target;
    if (!target) return;
    this.group.position.set(target.x, 0, target.z);
    const r = Math.max(1, (target.radius || 4) / 2);
    this.ring.scale.setScalar(r * (1 + Math.sin(t * 3) * 0.06));
    const clear = clearOf(target, eye);
    this.beam.material.opacity = (0.2 + Math.sin(t * 2) * 0.07) * clear;
    this.beam.visible = clear > 0;
  }
}
