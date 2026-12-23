// Shared ground-truth helpers for the navigation tests. footprints-truth.json is the building
// wall bitmap rasterised straight from the tile geometry by tools/gen_colliders.py; it does not
// go through the collider boxes, so tests compare colliders and routes against the real city.
import { readFileSync } from 'node:fs';
import { isHarborWall } from '../../js/harbor-plan.js';

const read = f => JSON.parse(readFileSync(new URL('../../assets/city/' + f, import.meta.url), 'utf8'));

export const colliderFile = () => read('colliders.json');
// The same filter js/game.js applies when it loads colliders.json.
export const gameColliders = () =>
  colliderFile().cells.filter(c => c.top >= 2.5 && c.hx >= 0.4 && c.hz >= 0.4 && !isHarborWall(c));

export function loadTruth() {
  const t = read('footprints-truth.json');
  const bytes = Buffer.from(t.bits, 'base64');
  const { n, org, res } = t;
  const at = (ix, iz) => ix >= 0 && iz >= 0 && ix < n && iz < n && ((bytes[(iz * n + ix) >> 3] >> (7 - ((iz * n + ix) & 7))) & 1) === 1;
  const cells = [];
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    // js/harbor-cut.js takes this part of the wall out of the mesh when the tile loads
    const x = org + ix * res, z = org + iz * res;
    if (at(ix, iz) && !isHarborWall({ x: x + res / 2, z: z + res / 2, hx: 0 })) cells.push([x, z]);
  }
  return {
    ...t, cells,
    /** true if the point lies in a truth (building wall) cell */
    hit: (x, z) => at(Math.floor((x - org) / res), Math.floor((z - org) / res)),
  };
}

export const insideBox = (x, z, c, pad = 0) => Math.abs(x - c.x) < c.hx + pad && Math.abs(z - c.z) < c.hz + pad;
export const faceGap = (x, z, c) => Math.max(Math.abs(x - c.x) - c.hx, Math.abs(z - c.z) - c.hz);

/** Share of truth cells that overlap at least one collider box. */
export function coverage(walls, truth) {
  let hit = 0;
  for (const [x, z] of truth.cells) {
    const r = truth.res;
    if (walls.some(c => x < c.x + c.hx && x + r > c.x - c.hx && z < c.z + c.hz && z + r > c.z - c.hz)) hit++;
  }
  return hit / truth.cells.length;
}
