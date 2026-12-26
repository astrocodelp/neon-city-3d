"""Clips of the old rig as world rotations (clips.json), and their transfer to a new skeleton.

`python clips.py old.glb clips.json` samples Idle, Walk and Run of a decoded (not meshopt) old model.
"""
import json, struct, sys
import numpy as np

KEEP = ['Body', 'Hips', 'Abdomen', 'Torso', 'Neck', 'Head'] + [b + s for s in ('.L', '.R') for b in
        ('Shoulder', 'UpperArm', 'LowerArm', 'Palm', 'MiddleHand', 'Fingers', 'Thumb1', 'Thumb2', 'UpperLeg', 'LowerLeg', 'Foot')]


def mat(q):
    x, y, z, w = np.moveaxis(np.asarray(q, float), -1, 0)
    return np.stack([np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], -1),
                     np.stack([2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], -1),
                     np.stack([2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1)], -2)


def quat(m):
    """Quaternions (x, y, z, w) of rotation matrices, each on the same side as the one before."""
    m = np.asarray(m); flat = m.reshape(-1, 3, 3); out = []
    for r in flat:
        k = np.array([[r[0, 0] - r[1, 1] - r[2, 2], 0, 0, 0], [r[0, 1] + r[1, 0], r[1, 1] - r[0, 0] - r[2, 2], 0, 0],
                      [r[0, 2] + r[2, 0], r[1, 2] + r[2, 1], r[2, 2] - r[0, 0] - r[1, 1], 0],
                      [r[2, 1] - r[1, 2], r[0, 2] - r[2, 0], r[1, 0] - r[0, 1], r[0, 0] + r[1, 1] + r[2, 2]]]) / 3
        q = np.linalg.eigh(k)[1][:, -1]
        if (out and np.dot(q, out[-1]) < 0) or (not out and q[3] < 0): q = -q
        out.append(q)
    return np.array(out).reshape(*m.shape[:-2], 4)


def arc(a, b):
    """The shortest rotation from direction a to b."""
    a = np.asarray(a, float) / np.linalg.norm(a); b = np.asarray(b, float) / np.linalg.norm(b); v = np.cross(a, b); c = a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def sample(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); data = b[28 + n:]
    def read(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = {5122: np.int16, 5126: np.float32}[a['componentType']]
        k = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); size = np.dtype(t).itemsize * k
        st = v.get('byteStride') or size
        r = np.stack([np.frombuffer(data, t, k, o + i * st) for i in range(a['count'])]).astype(float)
        return r / 32767 if a.get('normalized') else r
    N = j['nodes']; up = {c: i for i, x in enumerate(N) for c in x.get('children', [])}
    def world(local):
        done = {}
        def of(i):
            if i not in done:
                m = np.eye(4); t, r, s = local(i); m[:3, :3] = mat(r / np.linalg.norm(r)) * s; m[:3, 3] = t
                done[i] = of(up[i]) @ m if i in up else m
            return done[i]
        out = {}
        for i, x in enumerate(N):
            if x['name'] in KEEP: m = of(i); out[x['name']] = (m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0), m[:3, 3])
        return out
    rest = lambda i: (np.array(N[i].get('translation', [0, 0, 0.])), np.array(N[i].get('rotation', [0, 0, 0, 1.])), np.array(N[i].get('scale', [1, 1, 1.])))
    # The bind pose, from the inverse bind matrices (the node pose of some files is a frame of a clip).
    skin = j['skins'][0]; mesh = next(i for i, x in enumerate(N) if 'mesh' in x)
    a = j['accessors'][skin['inverseBindMatrices']]; v = j['bufferViews'][a['bufferView']]
    ibm = np.frombuffer(data, np.float32, 16 * a['count'], v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, 4, 4).transpose(0, 2, 1)
    root = np.eye(4); i = next(k for k, x in enumerate(N) if x['name'] == 'Bone'); chain = []
    while i in up: i = up[i]; chain.append(i)
    for i in reversed(chain):
        t, r, s = rest(i); m = np.eye(4); m[:3, :3] = mat(r) * s; m[:3, 3] = t; root = root @ m
    pose = lambda w: {k: np.round(quat(m), 5).tolist() for k, (m, p) in w.items()}
    bind = {}
    for k, i in enumerate(skin['joints']):
        if N[i]['name'] in KEEP: m = root @ np.linalg.inv(ibm[k].astype(float)); bind[N[i]['name']] = (m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0), m[:3, 3])
    out = {'bind': pose(bind), 'clips': {}}
    for a in j['animations']:
        ch = {}
        for c in a['channels']: s = a['samplers'][c['sampler']]; ch[c['target']['node'], c['target']['path']] = (read(s['input'])[:, 0], read(s['output']), s.get('interpolation'))
        end = max(t[-1] for t, _, _ in ch.values()); count = 11 if a['name'] == 'Idle' else round(end * 24) + 1
        frames = []
        for t in np.linspace(0, end, count):
            def local(i):
                l = list(rest(i))
                for k, p in enumerate(('translation', 'rotation', 'scale')):
                    if (i, p) not in ch: continue
                    ts, vs, how = ch[i, p]; n = np.clip(np.searchsorted(ts, t, 'right') - 1, 0, len(ts) - 1); m = min(n + 1, len(ts) - 1)
                    f = 0 if how == 'STEP' or m == n else (t - ts[n]) / (ts[m] - ts[n]); q = vs[m]
                    if p == 'rotation' and q @ vs[n] < 0: q = -q
                    l[k] = vs[n] * (1 - f) + q * f
                return l
            frames.append(world(local))
        out['clips'][a['name']] = {'time': round(float(end), 5), 'r': {b: np.round(quat(np.stack([f[b][0] for f in frames])), 5).tolist() for b in KEEP},
                                   'p': {b: np.round(np.stack([f[b][1] for f in frames]), 5).tolist() for b in ('Body', 'UpperLeg.L', 'UpperLeg.R', 'LowerLeg.L', 'LowerLeg.R', 'Foot.L', 'Foot.R')}}
    return out


if __name__ == '__main__': json.dump(sample(sys.argv[1]), open(sys.argv[2], 'w'), separators=(',', ':'))
