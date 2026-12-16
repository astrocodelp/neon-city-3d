#!/usr/bin/env python3
"""Shared city-geometry helpers for the offline bake scripts in tools/.

occupancy() rasterises every triangle of the city tile GLBs that overlaps a height band
(by default 0.55 m to 2.2 m: above the 0.4 m sidewalk and below awnings) into a 2D grid
seen from above. Both tools/gen_ped_paths.py (sidewalk loops) and tools/gen_colliders.py
(building colliders and the footprint ground truth) read the city through it, so the
walking paths, the colliders and the tests all agree on where the walls are.

Grid convention: g[ix, iz] covers x in [org + ix*res, org + (ix+1)*res) and the same for z.
Needs numpy. Tiles must have valid bufferView offsets (see tools/fix_city_tiles.py);
broken tiles are read with the repaired offsets in memory, the files are not changed.
"""
import glob, json, os, struct
import numpy as np

CT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def quat(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])


def local(n):
    if 'matrix' in n:
        return np.array(n['matrix']).reshape(4, 4).T
    T = np.eye(4); T[:3, 3] = n.get('translation', [0, 0, 0])
    R = np.eye(4); R[:3, :3] = quat(n.get('rotation', [0, 0, 0, 1]))
    return T @ R @ np.diag(list(n.get('scale', [1, 1, 1])) + [1])


def tile_files(city):
    return sorted(glob.glob(os.path.join(city, 'tile_*.glb')))


def triangles(fn):
    """Yield world-space triangle arrays (k, 3, 3) for every mesh primitive of one tile."""
    b = open(fn, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl]); B = b[20 + jl + 8:]
    views = j['bufferViews']
    if 'buffers' not in j:  # neon-split tiles: views packed back to back
        off = 0
        for v in views:
            v['byteOffset'] = off; off += (v['byteLength'] + 3) // 4 * 4

    def acc(i):
        a = j['accessors'][i]; v = views[a['bufferView']]
        n = {'SCALAR': 1, 'VEC3': 3}[a['type']]
        arr = np.frombuffer(B, CT[a['componentType']], a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0))
        return arr.reshape(-1, n) if n > 1 else arr

    out = []

    def walk(i, P):
        n = j['nodes'][i]; M = P @ local(n)
        if 'mesh' in n:
            for pr in j['meshes'][n['mesh']]['primitives']:
                w = (M[:3, :3] @ acc(pr['attributes']['POSITION']).astype(float).T).T + M[:3, 3]
                idx = acc(pr['indices']).astype(int).reshape(-1, 3) if 'indices' in pr else np.arange(len(w)).reshape(-1, 3)
                out.append(w[idx])
        for c in n.get('children', []):
            walk(c, M)
    for r in j['scenes'][j.get('scene', 0)]['nodes']:
        walk(r, np.eye(4))
    return out


def occupancy(city, org=-100.0, n=800, res=0.25, ylo=0.55, yhi=2.2, with_top=False):
    """Boolean (n, n) grid of cells touched by a triangle inside the height band.

    With with_top=True also returns a float grid holding the highest y of any triangle
    that marked the cell (the building height used for collider `top`).
    """
    g = np.zeros((n, n), bool)
    top = np.zeros((n, n), np.float32) if with_top else None
    for fn in tile_files(city):
        for tri in triangles(fn):
            keep = (tri[:, :, 1].max(1) > ylo) & (tri[:, :, 1].min(1) < yhi)
            for t in tri[keep]:
                a, b2, c = t[:, [0, 2]]
                L = max(np.linalg.norm(b2 - a), np.linalg.norm(c - a), np.linalg.norm(c - b2))
                if L > 60:
                    continue
                k = int(L / (res * 0.5)) + 1
                u, v = np.meshgrid(np.linspace(0, 1, k + 1), np.linspace(0, 1, k + 1)); m = (u + v) <= 1
                p = a + np.outer(u[m], b2 - a) + np.outer(v[m], c - a)
                ix = np.floor((p[:, 0] - org) / res).astype(int); iz = np.floor((p[:, 1] - org) / res).astype(int)
                ok = (ix >= 0) & (ix < n) & (iz >= 0) & (iz < n)
                g[ix[ok], iz[ok]] = True
                if with_top:
                    np.maximum.at(top, (ix[ok], iz[ok]), float(t[:, 1].max()))
    return (g, top) if with_top else g
