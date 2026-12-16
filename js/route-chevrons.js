// GTA-style ground arrows along the GPS route: one InstancedMesh (a single draw call) of gold
// chevrons laid every SPACING metres along the route ahead of the player, up to REACH metres,
// scrolling slowly towards the goal. Sidewalks are 0.4 m high and roads ~0.05 m, so each arrow
// sits just above whichever surface it is on.
import * as THREE from './three.module.js';
import { onRoad } from './heist-route.js';

const SPACING = 4, REACH = 40, MAX = 40, SPEED = 2.2;
const SIDEWALK_Y = 0.45, ROAD_Y = 0.1;

function chevronGeometry() {
  // Pointing +y in the shape plane; rotateX(-90 deg) lays it flat pointing -z.
  const s = new THREE.Shape();
  s.moveTo(0, 0.5); s.lineTo(0.75, -0.2); s.lineTo(0.75, -0.55); s.lineTo(0, 0.15); s.lineTo(-0.75, -0.55); s.lineTo(-0.75, -0.2); s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Positions {x, y, z, yaw, scale} of the arrows for a polyline starting at the player. */
export function layChevrons(pts, t = 0, { spacing = SPACING, reach = REACH, max = MAX } = {}) {
  const out = [];
  if (!pts || pts.length < 2) return out;
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  const end = Math.min(reach, total - 1);       // leave the last metre to the objective marker
  let s = 1.5 + ((t * SPEED) % spacing), i = 1, base = 0;
  while (s <= end && out.length < max) {
    let a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    while (base + L < s && i < pts.length - 1) { base += L; i++; a = pts[i - 1]; b = pts[i]; L = Math.hypot(b.x - a.x, b.z - a.z); }
    const k = L ? (s - base) / L : 0, x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k;
    const fade = Math.min(1, (s - 1) / 3, (end - s) / 4 + 0.35);
    out.push({ x, z, y: onRoad(x, z) ? ROAD_Y : SIDEWALK_Y, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), scale: Math.max(0.35, fade) });
    s += spacing;
  }
  return out;
}

export class RouteChevrons {
  constructor(scene, { color = 0xffd23f } = {}) {
    this.mesh = new THREE.InstancedMesh(chevronGeometry(),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), MAX);
    this.mesh.name = 'GPS chevrons';
    this.mesh.frustumCulled = false;   // instances span 40 m; the bounding sphere would be stale
    this.mesh.count = 0;
    this.mesh.renderOrder = 2;
    this.dummy = new THREE.Object3D();
    scene.add(this.mesh);
  }

  /** pts: the route ahead of the player (gps.ahead(player)); empty hides the arrows. */
  update(pts, t) {
    const list = layChevrons(pts, t);
    const d = this.dummy;
    list.forEach((c, i) => {
      d.position.set(c.x, c.y, c.z); d.rotation.set(0, c.yaw, 0); d.scale.setScalar(c.scale);
      d.updateMatrix(); this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.count = list.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = list.length > 0;
  }

  dispose() {
    this.mesh.parent?.remove(this.mesh);
    this.mesh.geometry.dispose(); this.mesh.material.dispose();
  }
}
