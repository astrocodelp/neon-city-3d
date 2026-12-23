// The city model has a wall all round the ring. Where the quay is, its two pieces come out of the mesh.
import * as THREE from './three.module.js';
import { harborOpen, isHarborWall } from './harbor-plan.js';

const point = new THREE.Vector3();
export function cutHarborWall(mesh) {
  const index = mesh.geometry.index;
  // the wall is one node per side with a mesh per material, named after the node
  if (!harborOpen() || !index || !/NC19_Boundary_Y_1(_|$)/.test(mesh.name + ' ' + mesh.parent?.name)) return;
  mesh.updateWorldMatrix(true, false);
  const position = mesh.geometry.attributes.position, kept = [];
  for (let i = 0; i < index.count; i += 3) {
    const three = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const z = three.reduce((sum, v) => sum + point.fromBufferAttribute(position, v).applyMatrix4(mesh.matrixWorld).z, 0) / 3;
    if (!isHarborWall({ x: 151, z, hx: 0 })) kept.push(...three);
  }
  mesh.geometry.setIndex(kept);
}
