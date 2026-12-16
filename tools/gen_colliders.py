#!/usr/bin/env python3
"""Bake the building colliders (assets/city/colliders.json) and the footprint ground truth
(assets/city/footprints-truth.json) from the city tile GLBs.

Pipeline (all on a 0.25 m grid, see tools/city_geom.py):
  1. rasterise every triangle between 0.55 m and 2.2 m high (walls at body height; the
     0.4 m sidewalk and awnings/signs above head height are ignored);
  2. label 8-connected components and keep those at least MIN_SPAN (8 m) across: building
     shells and boundary walls. Lamp posts, benches and bins are smaller and stay walkable;
  3. fill each component (morphological closing, then flood the outside), so a building is
     solid even though only its walls were rasterised;
  4. cut the filled footprint into axis-aligned boxes: row runs are stacked while both ends
     stay within MERGE_TOL, so a rectangular building is one box and overlapping buildings
     become a handful of boxes; `top` is the highest wall vertex inside the box;
  5. drop anything outside the manifest world bounds.

The truth file is the wall bitmap of step 2 (buildings only), max-pooled to TRUTH_RES. It is
independent of the box fitting, so tests can check colliders against geometry, not against
themselves.

Usage:
  python3 tools/gen_colliders.py [assets/city]
Writes assets/city/colliders.json and assets/city/footprints-truth.json. Needs numpy.
"""
import base64, datetime, json, os, sys
from collections import deque
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import city_geom  # noqa: E402

RES, ORG, N = 0.25, -170.0, 1360   # covers the playable area (boundary walls at +-151 m)
MIN_SPAN = 8.0                      # components narrower than this are props, not buildings
CLOSE = 4                           # closing radius in cells (1 m): bridges door gaps in shells
MERGE_TOL = 1                       # cells (0.25 m) of run-end jitter allowed when stacking rows
MIN_BOX = 0.4                       # thinner boxes are grown to this half-size (game.js ignores less)
TRUTH_RES = 0.5


def components(g):
    """8-connected labels of g: returns (labels, list of (id, cells array))."""
    lab = np.zeros(g.shape, np.int32); out = []; n0, n1 = g.shape
    for sx, sz in zip(*np.nonzero(g)):
        if lab[sx, sz]:
            continue
        cid = len(out) + 1; lab[sx, sz] = cid; q = deque([(sx, sz)]); cells = []
        while q:
            x, z = q.popleft(); cells.append((x, z))
            for dx in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    a, b = x + dx, z + dz
                    if 0 <= a < n0 and 0 <= b < n1 and g[a, b] and not lab[a, b]:
                        lab[a, b] = cid; q.append((a, b))
        out.append((cid, np.array(cells)))
    return lab, out


def shift_or(m, r):
    out = m.copy()
    for d in range(1, r + 1):
        out[d:, :] |= m[:-d, :]; out[:-d, :] |= m[d:, :]
    m2 = out.copy()
    for d in range(1, r + 1):
        out[:, d:] |= m2[:, :-d]; out[:, :-d] |= m2[:, d:]
    return out


def erode(m, r):
    return ~shift_or(~m, r)


def fill(mask):
    """Solid footprint of a wall mask (padded crop): closing + outside flood."""
    walls = shift_or(mask, CLOSE)
    outside = np.zeros_like(walls); outside[0, :] = outside[-1, :] = outside[:, 0] = outside[:, -1] = True
    outside &= ~walls
    while True:
        grown = outside.copy()
        grown[1:, :] |= outside[:-1, :]; grown[:-1, :] |= outside[1:, :]
        grown[:, 1:] |= outside[:, :-1]; grown[:, :-1] |= outside[:, 1:]
        grown &= ~walls
        if (grown == outside).all():
            break
        outside = grown
    return erode(~outside, CLOSE) | mask


def boxes_of(solid):
    """Stack row runs (rows = x index, runs along z) into boxes; returns [i0, i1, k0, k1] inclusive."""
    open_, done = [], []
    for i in range(solid.shape[0]):
        row = solid[i]; runs = []; k = 0; L = len(row)
        while k < L:
            if row[k]:
                k0 = k
                while k < L and row[k]:
                    k += 1
                runs.append((k0, k - 1))
            else:
                k += 1
        nxt = []
        for k0, k1 in runs:
            hit = next((b for b in open_ if abs(b[2] - k0) <= MERGE_TOL and abs(b[3] - k1) <= MERGE_TOL), None)
            if hit:
                open_.remove(hit); hit[1] = i; hit[2] = min(hit[2], k0); hit[3] = max(hit[3], k1); nxt.append(hit)
            else:
                nxt.append([i, i, k0, k1])
        done += open_; open_ = nxt
    return done + open_


def grow(lo, hi, mid):
    need = 2 * MIN_BOX - (hi - lo)
    if need <= 0:
        return lo, hi
    if abs((lo + hi) / 2 - mid) < 0.5:   # the whole component is thin: grow both ways
        return lo - need / 2, hi + need / 2
    return (lo - need, hi) if mid < lo else (lo, hi + need)


def main():
    city = sys.argv[1] if len(sys.argv) > 1 else 'assets/city'
    manifest = json.load(open(os.path.join(city, 'city-manifest.json')))
    wmin, wmax = manifest['world']['min'], manifest['world']['max']
    g, top = city_geom.occupancy(city, ORG, N, RES, with_top=True)
    lab, comps = components(g)
    truth = np.zeros_like(g); cells = []
    for cid, c in comps:
        i0, k0 = c.min(0); i1, k1 = c.max(0)
        if max(i1 - i0 + 1, k1 - k0 + 1) * RES < MIN_SPAN:
            continue
        P = CLOSE + 2  # crop padding: the closing must not touch the crop border
        mask = np.zeros((i1 - i0 + 1 + 2 * P, k1 - k0 + 1 + 2 * P), bool)
        mask[c[:, 0] - i0 + P, c[:, 1] - k0 + P] = True
        truth[c[:, 0], c[:, 1]] = True
        ctop = np.zeros_like(mask, np.float32); ctop[c[:, 0] - i0 + P, c[:, 1] - k0 + P] = top[c[:, 0], c[:, 1]]
        cx, cz = ORG + (i0 + i1 + 1) / 2 * RES, ORG + (k0 + k1 + 1) / 2 * RES
        for a0, a1, b0, b1 in boxes_of(fill(mask)):
            x0 = ORG + (i0 - P + a0) * RES; x1 = ORG + (i0 - P + a1 + 1) * RES
            z0 = ORG + (k0 - P + b0) * RES; z1 = ORG + (k0 - P + b1 + 1) * RES
            # thin walls (fences, rails) are kept, grown to the minimum size the game reads;
            # growth goes towards the component's middle so it never eats the sidewalk
            x0, x1 = grow(x0, x1, cx); z0, z1 = grow(z0, z1, cz)
            hx, hz = (x1 - x0) / 2, (z1 - z0) / 2
            t = float(ctop[a0:a1 + 1, b0:b1 + 1].max())
            cells.append({'x': round((x0 + x1) / 2, 3), 'z': round((z0 + z1) / 2, 3), 'hx': round(hx, 3), 'hz': round(hz, 3), 'top': round(t, 2)})
    cells = [c for c in cells if wmin[0] <= c['x'] - c['hx'] and c['x'] + c['hx'] <= wmax[0] and wmin[2] <= c['z'] - c['hz'] and c['z'] + c['hz'] <= wmax[2]]
    cells.sort(key=lambda c: (c['z'], c['x']))
    tiles = [os.path.basename(f) for f in city_geom.tile_files(city)]
    out = {
        'version': 2,
        'generator': 'tools/gen_colliders.py',
        'sourceTiles': tiles,
        'generatedAt': datetime.date.today().isoformat(),
        'grid': {'res': RES, 'org': ORG, 'n': N, 'band': [0.55, 2.2], 'minSpan': MIN_SPAN},
        'cells': cells,
    }
    with open(os.path.join(city, 'colliders.json'), 'w') as f:
        f.write(json.dumps(out, separators=(',', ':')).replace('},{', '},\n{') + '\n')
    # Ground truth: building wall cells, max-pooled to TRUTH_RES, bit-packed row-major (z rows, x columns).
    k = int(TRUTH_RES / RES); tn = N // k
    pooled = truth[:tn * k, :tn * k].reshape(tn, k, tn, k).any(axis=(1, 3))  # [ix, iz]
    bits = np.packbits(pooled.T.reshape(-1))
    with open(os.path.join(city, 'footprints-truth.json'), 'w') as f:
        json.dump({'version': 1, 'generator': 'tools/gen_colliders.py', 'res': TRUTH_RES, 'org': ORG, 'n': tn,
                   'layout': 'bit (iz*n+ix), MSB first; cell ix covers x in [org+ix*res, org+(ix+1)*res)',
                   'cells': int(pooled.sum()), 'bits': base64.b64encode(bits.tobytes()).decode()}, f)
        f.write('\n')
    print(f'{len(cells)} boxes, {int(truth.sum())} building wall cells ({int(pooled.sum())} truth cells at {TRUTH_RES} m)', file=sys.stderr)


if __name__ == '__main__':
    main()
