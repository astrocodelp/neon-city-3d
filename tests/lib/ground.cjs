// Which square metres of the map have a face to drive on. Read from the meshes that are in the scene, not from a plan.
// low and high: between which heights a face counts as ground.
//   await page.evaluate(`window.__ground = (${groundOf})(-.5, .5)`);  __ground.refresh(); __ground.has(x, z)
module.exports.groundOf = (low, high) => {
  const SIZE = 480, ORG = -240, cells = new Uint8Array(SIZE * SIZE), done = new WeakSet(), { THREE, scene, world } = __nc;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const read = mesh => {
    if (!mesh.isMesh || mesh.isInstancedMesh || !mesh.visible || done.has(mesh) || !mesh.geometry.attributes.position) return;
    done.add(mesh); mesh.updateWorldMatrix(true, false);
    const p = mesh.geometry.attributes.position, index = mesh.geometry.index;
    for (let i = 0; i < (index ?? p).count; i += 3) {
      [a, b, c].forEach((to, k) => to.fromBufferAttribute(p, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld));
      if (Math.max(a.y, b.y, c.y) > high || Math.min(a.y, b.y, c.y) < low) continue;
      const n = u.subVectors(b, a).cross(v.subVectors(c, a));
      if (Math.abs(n.y) < .7 * n.length() || !n.y) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x) - ORG - .5)), x1 = Math.min(SIZE - 1, Math.floor(Math.max(a.x, b.x, c.x) - ORG - .5));
      const z0 = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z) - ORG - .5)), z1 = Math.min(SIZE - 1, Math.floor(Math.max(a.z, b.z, c.z) - ORG - .5));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const px = x + ORG + .5, pz = z + ORG + .5, side = (p, q) => (q.x - p.x) * (pz - p.z) - (q.z - p.z) * (px - p.x), s = [side(a, b), side(b, c), side(c, a)];
        if (s.every(w => w >= -1e-6) || s.every(w => w <= 1e-6)) cells[z * SIZE + x] = 1;
      }
    }
  };
  // the tiles as they arrive: a drive of the whole city sees them all
  const refresh = () => { for (const { group } of world.tiles.values()) group.traverse(read); for (const name of ['park', 'harbor']) scene.getObjectByName(name)?.traverse(read); };
  refresh();
  return { refresh, has: (x, z) => !!cells[Math.floor(z - ORG) * SIZE + Math.floor(x - ORG)] };
};
