// Shared ground-truth helpers for the navigation tests. footprints-truth.json is the building
// wall bitmap rasterised straight from the tile geometry by tools/gen_colliders.py; it does not
// go through the collider boxes, so tests compare colliders and routes against the real city.
import { readFileSync } from 'node:fs';
import { harborColliders, isHarborWall } from '../../js/harbor-plan.js';
import { isParkWall, parkColliders } from '../../js/park-plan.js';

const read = f => JSON.parse(readFileSync(new URL('../../assets/city/' + f, import.meta.url), 'utf8'));

export const colliderFile = () => read('colliders.json');
// The same filter js/game.js applies when it loads colliders.json, with what stands on the quay and in the park.
export const gameColliders = () =>
  colliderFile().cells.filter(c => c.top >= 2.5 && c.hx >= 0.4 && c.hz >= 0.4 && !isHarborWall(c) && !isParkWall(c)).concat(harborColliders(), parkColliders());

export function loadTruth() {
  const t = read('footprints-truth.json');
  const bytes = Buffer.from(t.bits, 'base64');
  const { n, org, res } = t;
  const at = (ix, iz) => ix >= 0 && iz >= 0 && ix < n && iz < n && ((bytes[(iz * n + ix) >> 3] >> (7 - ((iz * n + ix) & 7))) & 1) === 1;
  // js/harbor-cut.js takes these parts of the wall out of the mesh when the tile loads
  const cut = (ix, iz) => {
    const at = { x: org + (ix + 0.5) * res, z: org + (iz + 0.5) * res, hx: 0 };
    return isHarborWall(at) || isParkWall(at);
  };
  const cells = [];
  for (let iz = 0; iz < n; iz++) for (let ix = 0; ix < n; ix++) {
    if (at(ix, iz) && !cut(ix, iz)) cells.push([org + ix * res, org + iz * res]);
  }
  return {
    ...t, cells,
    /** true if the point lies in a truth (building wall) cell */
    hit(x, z) {
      const ix = Math.floor((x - org) / res), iz = Math.floor((z - org) / res);
      return at(ix, iz) && !cut(ix, iz);
    },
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
