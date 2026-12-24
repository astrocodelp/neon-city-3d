// The city model has a wall all round the ring. Where the quay and the park are, its pieces come
// out of the mesh.
import * as THREE from './three.module.js';
import { isHarborWall } from './harbor-plan.js';
import { isParkWall } from './park-plan.js';

const point = new THREE.Vector3();
const SIDES = [[/NC19_Boundary_Y_1(_|$)/, 151, isHarborWall], [/NC19_Boundary_Y_-1(_|$)/, -151, isParkWall]];
export function cutRingWall(mesh) {
  const index = mesh.geometry.index;
  // the wall is one node per side with a mesh per material, named after the node
  const side = index && SIDES.find(([name]) => name.test(mesh.name) || name.test(mesh.parent?.name));
  if (!side) return;
  const [, x, isOut] = side;
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.attributes.position, kept = [];
  for (let i = 0; i < index.count; i += 3) {
    const three = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const z = three.reduce((sum, v) => sum + point.fromBufferAttribute(position, v).applyMatrix4(mesh.matrixWorld).z, 0) / 3;
    if (!isOut({ x, z, hx: 0 })) kept.push(...three);
  }
  if (kept.length < index.count) mesh.geometry.setIndex(kept);
}
