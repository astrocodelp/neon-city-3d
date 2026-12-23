// Draws the outer edge of the ring (js/ring-edge-plan.js): a paved strip, lamps and a neon line
// along the wall, and the far skyline behind it. One mesh per side and material, and a side is
// drawn only when the player is on that half of the map and looks that way.
import * as THREE from './three.module.js';
import { ringDress } from './ring-dress.js';
import { SIDES, WALLS, STAND_INS, LAMP_COLOR, LAMP_Y, place, edgeLamps, edgeNeon, edgeBollards, edgeTowers } from './ring-edge-plan.js';

const REACH = 45;                // metres from the centre toward a side before it is drawn

// Names in the style of the city model: city-shaders.js picks the surface by name and city-look.js
// makes everything called window, neon or lamp follow the time of day.
const material = (name, color, emissive = null, strength = 1) => {
  const m = new THREE.MeshStandardMaterial({ name, color: new THREE.Color(...color), roughness: 0.6, metalness: 0 });
  if (emissive) { m.emissive.setRGB(...emissive); m.emissiveIntensity = strength; }
  return m;
};

function boxes() {
  const position = [], normal = [], index = [];
  return {
    // a box between two corners, in metres along the side, up, and out from the centre
    add(side, [a0, y0, o0], [a1, y1, o1]) {
      const p = (a, y, o) => { const [x, z] = place(side, a, o); return [x, y, z]; };
      const [ux, uz] = place(side, 1, 0), [vx, vz] = place(side, 0, 1);
      for (const [n, corners] of [
        [[-ux, 0, -uz], [p(a0, y0, o0), p(a0, y0, o1), p(a0, y1, o1), p(a0, y1, o0)]], [[ux, 0, uz], [p(a1, y0, o1), p(a1, y0, o0), p(a1, y1, o0), p(a1, y1, o1)]],
        [[-vx, 0, -vz], [p(a1, y0, o0), p(a0, y0, o0), p(a0, y1, o0), p(a1, y1, o0)]], [[0, 1, 0], [p(a0, y1, o0), p(a0, y1, o1), p(a1, y1, o1), p(a1, y1, o0)]],
      ]) {                                                 // nobody sees the back and the underside
        const k = position.length / 3;
        for (const c of corners) { position.push(...c); normal.push(...n); }
        index.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
    },
    mesh(name, mat) {
      if (!index.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = name; mesh.matrixAutoUpdate = false;
      return mesh;
    },
  };
}

export function createRingEdge(scene) {
  const tower = material('NC4 Skyline', [0.025, 0.035, 0.065]), windows = material('NC4 Skyline Windows', [0.08, 0.18, 0.32], [0.16, 0.3, 0.5]);
  const roof = material('NC4 Skyline Pink', [0.3, 0.025, 0.15], [0.36, 0.03, 0.18]), post = material('NC4 Lamp Post', [0.03, 0.035, 0.045]);
  const paving = material('NC4 Concrete', [0.18, 0.19, 0.23]), lamp = material('NC4 Lamp Head', LAMP_COLOR, LAMP_COLOR, 2);
  const lamps = edgeLamps(), neon = edgeNeon(), bollards = edgeBollards(), towers = edgeTowers();
  const groups = SIDES.map(side => {
    const mine = list => list.filter(o => o.side === side), group = new THREE.Group();
    const parts = { towers: boxes(), windows: boxes(), roofs: boxes(), posts: boxes(), heads: boxes(), paving: boxes(), neon: boxes() };
    for (const t of mine(towers)) {
      const [a0, a1, o0, o1] = [t.along - t.half, t.along + t.half, t.out - t.deep, t.out + t.deep];
      parts.towers.add(side, [a0, 0, o0], [a1, t.top, o1]);
      if (t.roof) parts.roofs.add(side, [a0 - 0.2, t.top, o0 - 0.2], [a1 + 0.2, t.top + 0.5, o1]);
      // lit floors, broken up so that no two towers read the same
      for (let y = 5, k = 0; y < t.top - 3; y += 4.2, k++) {
        const from = ((k * 7 + Math.round(t.along)) % 5 + 5) % 5 * 0.14, to = Math.min(1, from + 0.3 + (k % 3) * 0.17), w = 2 * t.half - 2;
        parts.windows.add(side, [a0 + 1 + w * from, y, o0 - 0.06], [a0 + 1 + w * to, y + 0.5, o0 + 0.1]);
      }
    }
    for (const w of WALLS) parts.paving.add(side, [w - 22, 0.005, 146], [w + 22, 0.03, 150.5]);
    for (const n of mine(neon)) {
      parts.neon.add(side, [n.along - n.half, n.y, n.out - 0.05], [n.along + n.half, n.y + 0.08, n.out + 0.05]);
      // the wall in the model comes with the tile in the middle of its side, too late for a corner
      parts.paving.add(side, [n.along - 21.47, 0, 150.52], [n.along + 21.47, 1.67, 151.48]);
    }
    for (const { along, out } of mine(bollards)) {
      parts.posts.add(side, [along - 0.11, 0, out - 0.11], [along + 0.11, 0.85, out + 0.11]);
      parts.neon.add(side, [along - 0.12, 0.85, out - 0.12], [along + 0.12, 0.95, out + 0.12]);
    }
    for (const { along } of mine(lamps)) {
      parts.posts.add(side, [along - 0.09, 0, 152.2], [along + 0.09, LAMP_Y + 0.35, 152.4]);
      parts.posts.add(side, [along - 0.06, LAMP_Y + 0.22, 148.1], [along + 0.06, LAMP_Y + 0.35, 152.4]);
      parts.heads.add(side, [along - 0.22, LAMP_Y, 148], [along + 0.22, LAMP_Y + 0.2, 149.2]);
    }
    const mats = { towers: tower, windows, roofs: roof, posts: post, heads: lamp, paving, neon: material('NC4 Edge Neon', side.neon, side.neon, 2.2) };
    for (const [name, part] of Object.entries(parts)) { const mesh = part.mesh('edge_' + side.id + '_' + name, mats[name]); if (mesh) group.add(mesh); }
    group.add(ringDress(side));
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);     // a side is so long that its spheres reach round the player
    group.name = 'ring_edge_' + side.id;
    group.userData.cityTile = true;                        // city-look.js: static, painted like the city
    scene.add(group);
    return { group, box, out: place(side, 0, 1) };
  });
  const north = SIDES[0], far = boxes();                    // north counts along and out as -x and -z
  for (const [x0, x1, z0, z1, top] of STAND_INS) {
    far.add(north, [0.3 - x1, 0, 0.3 - z1], [-0.3 - x0, top - 0.05, -0.3 - z0]);
  }
  const stands = new THREE.Group();
  stands.add(far.mesh('stand_ins', tower));
  stands.userData.cityTile = true;
  scene.add(stands);
  const seen = new THREE.Frustum(), view = new THREE.Matrix4();
  return {
    update(camera) {
      const { x, z } = camera.position;
      camera.updateMatrixWorld();
      seen.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const { group, box, out } of groups) group.visible = x * out[0] + z * out[1] > REACH && seen.intersectsBox(box);
    },
  };
}
