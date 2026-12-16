// Spatial buckets for the building footprints, so a collision query reads the few boxes near
// the player instead of all of them every frame. Pure; tested in node.
//
// Each box { x, z, hx, hz } is filed in every cell its extent plus `pad` touches. near(x, z)
// returns the boxes of one cell in their original order, so a sliding push resolves exactly as
// the full scan did for any box that can overlap a point in that cell.
export function createColliderGrid(boxes, { cell = 16, pad = 1 } = {}) {
  const cells = new Map();
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  const index = new Map();
  boxes.forEach((b, n) => {
    index.set(b, n);
    const i0 = Math.floor((b.x - b.hx - pad) / cell), i1 = Math.floor((b.x + b.hx + pad) / cell);
    const j0 = Math.floor((b.z - b.hz - pad) / cell), j1 = Math.floor((b.z + b.hz + pad) / cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = key(i, j);
      let list = cells.get(k);
      if (!list) cells.set(k, list = []);
      // Keys can collide in the hash; keep (i, j) so a lookup never returns another cell's boxes.
      list.push({ i, j, b });
    }
  });
  const EMPTY = [];
  const cache = new Map();
  return {
    cell, boxes,
    near(x, z) {
      const i = Math.floor(x / cell), j = Math.floor(z / cell), k = key(i, j);
      const hit = cache.get(k);
      if (hit && hit.i === i && hit.j === j) return hit.list;
      const raw = cells.get(k);
      const list = raw ? raw.filter(e => e.i === i && e.j === j).map(e => e.b).sort((a, b) => index.get(a) - index.get(b)) : EMPTY;
      cache.set(k, { i, j, list });
      return list;
    },
  };
}
