// Chips that move: one instanced mesh per value, shared by the blackjack and roulette tables.
import * as THREE from './three.module.js';
import { BETS } from './casino.js';

export const CHIP = {radius: .034, height: .0085};

export function chipGeometry(index, scale = 1) {
  const geometry = new THREE.CylinderGeometry(CHIP.radius * scale, CHIP.radius * scale, CHIP.height * scale, 20), {uv, normal} = geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    const side = Math.abs(normal.getY(i)) < .5;
    uv.setXY(i, (index + (side ? uv.getX(i) : .5 + (uv.getX(i) - .5) * .98)) / 4, side ? .02 + uv.getY(i) * .14 : .2 + uv.getY(i) * .8);
  }
  return geometry;
}

// Largest chips first.
export function chipsFor(amount) {
  const stack = [];
  for (let i = BETS.length - 1; i >= 0; i--) for (; amount >= BETS[i]; amount -= BETS[i]) stack.push(i);
  return stack;
}

export function createChips(room, map, name, capacity = 48) {
  const material = new THREE.MeshStandardMaterial({map, color: 0xb0aaa4, roughness: .45});
  const meshes = BETS.map((_, i) => {
    const mesh = new THREE.InstancedMesh(chipGeometry(i), material, capacity);
    mesh.name = 'casino-chips-' + name;
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    room.add(mesh);
    return mesh;
  });
  const pose = new THREE.Object3D();
  return {
    begin() { for (const mesh of meshes) mesh.count = 0; },
    // A pile for `amount`, ten chips to a column, at most three columns.
    pile(amount, x, y, z, limit = 30) {
      chipsFor(amount).slice(0, limit).forEach((value, i) => {
        const mesh = meshes[value];
        if (mesh.count >= capacity) return;
        const column = Math.floor(i / 10);
        pose.position.set(x + column * CHIP.radius * 2.1, y + (i % 10 + .5) * CHIP.height, z);
        pose.rotation.set(0, i * 1.7, 0);
        pose.updateMatrix();
        mesh.setMatrixAt(mesh.count++, pose.matrix);
      });
    },
    end() {
      for (const mesh of meshes) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
