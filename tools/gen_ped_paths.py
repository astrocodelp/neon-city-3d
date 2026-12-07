#!/usr/bin/env python3
"""Bake the pedestrian walking loops for js/ped-paths.js from the city tiles.

For every one of the 9 city blocks it plans two loops around the sidewalk (an inner one
near the kerb, walked clockwise, and an outer one near the shops, walked the other way),
dodging lamp posts, signs and benches. It reads the geometry of every tile between
0.55 m and 2.2 m high (above the 0.4 m sidewalk) into a 25 cm occupancy grid, then picks
the distance from the kerb with a small dynamic programme, and checks every finished
segment again. Usage:
  python3 tools/gen_ped_paths.py assets/city > js/ped-paths.js
Needs numpy. Tiles must have valid bufferView offsets (see tools/fix_city_tiles.py);
broken tiles are read with the repaired offsets in memory, the files are not changed.
"""
import glob, json, struct, sys
import numpy as np

RES, ORG, N = 0.25, -100.0, 800
CT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
BLOCKS = [-56, 0, 56]
HALF = 22.0          # block half size (kerb line), metres
STEP = 0.5           # sample spacing along the kerb
INSETS = np.round(np.arange(0.3, 3.21, 0.1), 2)
CLEAR = 0.4          # body radius kept free of obstacles


def quat(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])


def local(n):
    if 'matrix' in n:
        return np.array(n['matrix']).reshape(4, 4).T
    T = np.eye(4); T[:3, 3] = n.get('translation', [0, 0, 0])
    R = np.eye(4); R[:3, :3] = quat(n.get('rotation', [0, 0, 0, 1]))
    return T @ R @ np.diag(list(n.get('scale', [1, 1, 1])) + [1])


def occupancy(city):
    g = np.zeros((N, N), bool)
    for fn in glob.glob(city + '/tile_*.glb'):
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

        def walk(i, P):
            n = j['nodes'][i]; M = P @ local(n)
            if 'mesh' in n:
                for pr in j['meshes'][n['mesh']]['primitives']:
                    w = (M[:3, :3] @ acc(pr['attributes']['POSITION']).astype(float).T).T + M[:3, 3]
                    idx = acc(pr['indices']).astype(int).reshape(-1, 3) if 'indices' in pr else np.arange(len(w)).reshape(-1, 3)
                    tri = w[idx]
                    keep = (tri[:, :, 1].max(1) > 0.55) & (tri[:, :, 1].min(1) < 2.2)
                    for t in tri[keep]:
                        a, b2, c = t[:, [0, 2]]
                        L = max(np.linalg.norm(b2 - a), np.linalg.norm(c - a), np.linalg.norm(c - b2))
                        if L > 60:
                            continue
                        k = int(L / (RES * 0.5)) + 1
                        u, v = np.meshgrid(np.linspace(0, 1, k + 1), np.linspace(0, 1, k + 1)); m = (u + v) <= 1
                        p = a + np.outer(u[m], b2 - a) + np.outer(v[m], c - a)
                        ix = ((p[:, 0] - ORG) / RES).astype(int); iz = ((p[:, 1] - ORG) / RES).astype(int)
                        ok = (ix >= 0) & (ix < N) & (iz >= 0) & (iz < N)
                        g[ix[ok], iz[ok]] = True
            for c in n.get('children', []):
                walk(c, M)
        for r in j['scenes'][j.get('scene', 0)]['nodes']:
            walk(r, np.eye(4))
    return g


def blocked(g, x, z, r=CLEAR):
    i0, i1 = int((x - r - ORG) / RES), int((x + r - ORG) / RES)
    k0, k1 = int((z - r - ORG) / RES), int((z + r - ORG) / RES)
    return bool(g[i0:i1 + 1, k0:k1 + 1].any())


def side_point(cx, cz, side, t, d):
    # sides walked clockwise seen from above (+x east, +z south): N east-ward, E south-ward, S west-ward, W north-ward
    h = HALF - d
    if side == 0: return (cx + t, cz - h)
    if side == 1: return (cx + h, cz + t)
    if side == 2: return (cx - t, cz + h)
    return (cx - h, cz - t)


def plan_side(g, cx, cz, side, pref, lo_bound=None):
    ts = np.arange(-HALF + 3.5, HALF - 3.5 + 1e-6, STEP)
    nI = len(INSETS); INF = 1e9
    cost = np.full((len(ts), nI), INF); back = np.zeros((len(ts), nI), int)
    for i, t in enumerate(ts):
        for k, d in enumerate(INSETS):
            if blocked(g, *side_point(cx, cz, side, t, d)):
                continue
            here = abs(d - pref)
            if lo_bound is not None and d < lo_bound[i] - 1e-6:
                here += 6  # soft: keep the two loops apart where the sidewalk allows
            if i == 0:
                cost[i, k] = here; continue
            best, arg = INF, 0
            for kk in range(nI):
                dd = abs(INSETS[kk] - d)
                if dd > 0.11 or cost[i - 1, kk] >= INF:
                    continue
                if dd > 0 and not seg_free(g, side_point(cx, cz, side, ts[i - 1], INSETS[kk]), side_point(cx, cz, side, t, d)):
                    continue
                c = cost[i - 1, kk] + 3 * dd
                if c < best: best, arg = c, kk
            if best < INF:
                cost[i, k] = best + here; back[i, k] = arg
    k = int(np.argmin(cost[-1]))
    if cost[-1, k] >= INF:
        raise SystemExit(f'no free sidewalk path at block {cx},{cz} side {side} pref {pref}')
    ds = [0.0] * len(ts)
    for i in range(len(ts) - 1, -1, -1):
        ds[i] = float(INSETS[k]); k = back[i, k]
    return ts, ds


def simplify(pts):
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        a, b, c = np.array(out[-1]), np.array(pts[i]), np.array(pts[i + 1])
        cr = (b - a)[0] * (c - b)[1] - (b - a)[1] * (c - b)[0]
        if abs(cr) > 1e-6:
            out.append(pts[i])
    out.append(pts[-1])
    return out


def seg_free(g, a, b):
    L = np.hypot(b[0] - a[0], b[1] - a[1]); n = max(2, int(L / 0.1))
    return all(not blocked(g, a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, CLEAR - 0.1) for s in np.linspace(0, 1, n))


def join_corners(g, cx, cz, sides, pref):
    """Join the four sides through a free point at each block corner (lamps and lights stand there)."""
    out = []
    for side in range(4):
        out += sides[side]
        a, b = sides[side][-1], sides[(side + 1) % 4][0]
        if seg_free(g, a, b):
            continue
        sx = 1 if side in (0, 1) else -1          # corner after N is NE, after E is SE, ...
        sz = -1 if side in (0, 3) else 1
        cands = []
        for dx in INSETS:
            for dz in INSETS:
                c = (cx + sx * (HALF - dx), cz + sz * (HALF - dz))
                if seg_free(g, a, c) and seg_free(g, c, b):
                    cands.append((abs(dx - pref) + abs(dz - pref), c))
        if not cands:
            raise SystemExit(f'no free corner at block {cx},{cz} after side {side}')
        out.append(tuple(round(v, 2) for v in min(cands)[1]))
    return out


def main():
    g = occupancy(sys.argv[1] if len(sys.argv) > 1 else 'assets/city')
    loops = []
    for cx in BLOCKS:
        for cz in BLOCKS:
            sides_i, sides_o = [], []
            for side in range(4):
                ts, di = plan_side(g, cx, cz, side, 1.0)
                _, do = plan_side(g, cx, cz, side, 2.6, lo_bound=[d + 0.8 for d in di])
                sides_i.append([side_point(cx, cz, side, t, d) for t, d in zip(ts, di)])
                sides_o.append([side_point(cx, cz, side, t, d) for t, d in zip(ts, do)])
            inner, outer = join_corners(g, cx, cz, sides_i, 1.0), join_corners(g, cx, cz, sides_o, 2.6)
            for pts, dirn in ((inner, 1), (outer, -1)):
                pts = simplify([(round(x, 2), round(z, 2)) for x, z in pts])
                closed = pts + [pts[0]]
                bad = [i for i in range(len(pts)) if not seg_free(g, closed[i], closed[i + 1])]
                if bad:
                    raise SystemExit(f'block {cx},{cz}: segments {bad} hit an obstacle')
                loops.append({'dir': dirn, 'pts': [c for p in pts for c in p]})
    print('// Generated by tools/gen_ped_paths.py from the city tiles. Do not edit by hand.')
    print('// Each loop is a closed sidewalk path [x0, z0, x1, z1, ...] at sidewalk height;')
    print('// dir 1 = walked in point order, -1 = walked backwards (two-way sidewalks).')
    print('export const PED_LOOPS = ' + json.dumps(loops, separators=(',', ':')) + ';')


if __name__ == '__main__':
    main()
