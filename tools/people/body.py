"""MakeHuman base mesh, targets, fitted clothes and skin weights as plain numpy arrays.

Own reader for the CC0 data files; no MakeHuman or MPFB program code is used. Units are decimetres
while fitting (as in the files), y up, the person looks along +z.
"""
import glob, gzip, json, os, re
import numpy as np

BONES = ['Bone', 'Body', 'Hips', 'Abdomen', 'Torso', 'Neck', 'Head']
for s in '.L', '.R':
    BONES += [b + s for b in ('Shoulder', 'UpperArm', 'LowerArm', 'Palm', 'MiddleHand', 'Fingers', 'Thumb1', 'Thumb2', 'UpperLeg', 'LowerLeg', 'Foot')]
PARENT = {'Bone': None, 'Body': 'Bone', 'Hips': 'Body', 'Abdomen': 'Hips', 'Torso': 'Abdomen', 'Neck': 'Torso', 'Head': 'Neck'}
for s in '.L', '.R':
    PARENT.update({'Shoulder' + s: 'Torso', 'UpperArm' + s: 'Shoulder' + s, 'LowerArm' + s: 'UpperArm' + s, 'Palm' + s: 'LowerArm' + s,
                   'MiddleHand' + s: 'Palm' + s, 'Fingers' + s: 'MiddleHand' + s, 'Thumb1' + s: 'Palm' + s, 'Thumb2' + s: 'Thumb1' + s,
                   'UpperLeg' + s: 'Hips', 'LowerLeg' + s: 'UpperLeg' + s, 'Foot' + s: 'LowerLeg' + s})
FROM = {'Root': 'Hips', 'pelvis': 'Hips', 'spine_01': 'Abdomen', 'spine_02': 'Torso', 'spine_03': 'Torso', 'neck_01': 'Neck', 'head': 'Head'}
for a, s in ('_l', '.L'), ('_r', '.R'):
    FROM.update({k + a: v + s for k, v in {'clavicle': 'Shoulder', 'upperarm': 'UpperArm', 'lowerarm': 'LowerArm', 'hand': 'Palm', 'thigh': 'UpperLeg',
                                            'calf': 'LowerLeg', 'foot': 'Foot', 'ball': 'Foot', 'thumb_01': 'Thumb1', 'thumb_02': 'Thumb2', 'thumb_03': 'Thumb2'}.items()})
    for f in 'index', 'middle', 'ring', 'pinky':
        FROM.update({f'{f}_01{a}': 'MiddleHand' + s, f'{f}_02{a}': 'Fingers' + s, f'{f}_03{a}': 'Fingers' + s})


def read_obj(path):
    """Vertices, texture coordinates and triangles as (vertex, uv) pairs, with the group of each triangle."""
    v, vt, tri, tex, group, now = [], [], [], [], [], ''
    for line in open(path, errors='replace'):
        w = line.split()
        if not w: continue
        if w[0] == 'v': v.append([float(x) for x in w[1:4]])
        elif w[0] == 'vt': vt.append([float(x) for x in w[1:3]])
        elif w[0] == 'g': now = w[1] if len(w) > 1 else ''
        elif w[0] == 'f':
            c = [(int(a.split('/')[0]) - 1, int(a.split('/')[1]) - 1 if '/' in a and a.split('/')[1] else 0) for a in w[1:]]
            for k in range(1, len(c) - 1):
                q = (c[0], c[k], c[k + 1])
                tri.append([x[0] for x in q]); tex.append([x[1] for x in q]); group.append(now)
    return np.array(v), np.array(vt or [[0, 0]]), np.array(tri), np.array(tex), np.array(group)


def rotation(axis, angle):
    a = np.asarray(axis, float) / np.linalg.norm(axis)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


class Human:
    def __init__(self, data):
        self.data = data
        self.v0, self.vt, self.tri, self.tex, self.group = read_obj(f'{data}/3dobjs/base.obj')
        rig = json.load(open(f'{data}/rigs/standard/rig.game_engine.json'))
        weights = json.load(open(f'{data}/rigs/standard/weights.game_engine.json'))
        assert weights['license'] == 'CC0'
        self.cubes = json.load(open(f'{data}/mesh_metadata/basemesh_vertex_groups.json'))
        self.rig, self.names = rig, list(rig)
        self.full = np.zeros((len(self.v0), len(self.names)))
        for b, l in weights['weights'].items():
            if b in rig:
                for i, w in l: self.full[i, self.names.index(b)] = w
        s = self.full.sum(1, keepdims=True)
        self.full = np.where(s > 0, self.full / np.maximum(s, 1e-9), 0)
        self.full[s[:, 0] == 0, self.names.index('Root')] = 1
        self.weights = np.zeros((len(self.v0), len(BONES)))
        for i, b in enumerate(self.names): self.weights[:, BONES.index(FROM[b])] += self.full[:, i]

    def target(self, v, name, w):
        if abs(w) < 1e-4: return
        path = f'{self.data}/targets/{name}.target.gz'
        for line in gzip.open(path, 'rt', errors='replace'):
            q = line.split()
            if len(q) == 4 and q[0].isdigit(): v[int(q[0])] += w * np.array([float(x) for x in q[1:]])

    def shape(self, spec):
        """spec: gender, age, muscle, weight, height, ideal 0..1; race {african, asian, caucasian}; details {target: weight}."""
        v = self.v0.copy()
        g = {'male': spec['gender'], 'female': 1 - spec['gender']}
        old = np.clip((spec.get('age', .5) - .5) * 2, 0, 1); ages = {'young': 1 - old, 'old': old}
        def split(x, lo, mid, hi): return {lo: max(0, 1 - 2 * x), mid: 1 - abs(2 * x - 1), hi: max(0, 2 * x - 1)}
        muscle = split(spec.get('muscle', .5), 'minmuscle', 'averagemuscle', 'maxmuscle')
        weight = split(spec.get('weight', .5), 'minweight', 'averageweight', 'maxweight')
        tall = split(spec.get('height', .5), 'minheight', '', 'maxheight')
        ideal = split(spec.get('ideal', .7), 'uncommonproportions', '', 'idealproportions')
        firm = spec.get('firm', .6)
        for gn, gw in g.items():
            for an, aw in ages.items():
                for r, rw in spec['race'].items(): self.target(v, f'macrodetails/{r}-{gn}-{an}', gw * aw * rw)
                for mn, mw in muscle.items():
                    for wn, ww in weight.items():
                        w = gw * aw * mw * ww
                        if w < 1e-4: continue
                        self.target(v, f'macrodetails/universal-{gn}-{an}-{mn}-{wn}', w)
                        for t, tw in tall.items():
                            if t: self.target(v, f'macrodetails/height/{gn}-{an}-{mn}-{wn}-{t}', w * tw)
                        for t, tw in ideal.items():
                            if t: self.target(v, f'macrodetails/proportions/{gn}-{an}-{mn}-{wn}-{t}', w * tw)
                        if gn == 'female':
                            for t, tw in ('maxfirmness', firm), ('minfirmness', 1 - firm):
                                p = f'breast/{gn}-{an}-{mn}-{wn}-averagecup-{t}'
                                if os.path.exists(f'{self.data}/targets/{p}.target.gz'): self.target(v, p, w * tw)
        for name, w in spec.get('details', {}).items():
            part, _, rest = name.partition('/')
            for n in ([f'{part}/l-{rest[2:]}', f'{part}/r-{rest[2:]}'] if rest.startswith('*-') else [name]): self.target(v, n, w)
        return self.curl(v)

    def cube(self, v, name):
        lo, hi = self.cubes[name][0]
        return v[lo:hi + 1].mean(0)

    def ends(self, v, end):
        if end['strategy'] == 'CUBE': return self.cube(v, end['cube_name'])
        if end['strategy'] == 'MEAN': return v[end['vertex_indices']].mean(0)
        if end['strategy'] == 'VERTEX': return v[end['vertex_index']]
        raise ValueError(end['strategy'])

    def curl(self, v):
        """Bend the spread, straight fingers of the base mesh into a hand at rest."""
        rot = {n: np.eye(3) for n in self.names}; head = {n: self.ends(v, self.rig[n]['head']) for n in self.names}; at = dict(head)
        for s, mirror in ('_l', 1), ('_r', -1):
            across = head['index_01' + s] - head['pinky_01' + s]; along = head['middle_01' + s] - head['hand' + s]
            down = np.cross(along, across) * -mirror
            bend = np.cross(along, down); bend /= np.linalg.norm(bend); down /= np.linalg.norm(down)
            for k, f in enumerate(('index', 'middle', 'ring', 'pinky')):
                close = [.10, .02, -.06, -.16][k] * mirror
                for j, a in enumerate(((.30, .42, .22), (.36, .46, .24), (.42, .50, .26), (.48, .50, .26))[k]):
                    n = f'{f}_0{j + 1}{s}'; p = self.rig[n]['parent']
                    r = rotation(bend, a) @ (rotation(down, close) if j == 0 else np.eye(3))
                    rot[n] = rot[p] @ r
                    at[n] = at[p] + rot[p] @ (head[n] - head[p])
        out = np.zeros_like(v)
        for i, n in enumerate(self.names):
            w = self.full[:, i:i + 1]
            if w.any(): out += w * ((v - head[n]) @ rot[n].T + at[n])
        return out

    def joints(self, v):
        h = {n: self.ends(v, self.rig[n]['head']) for n in self.names}
        t = {n: self.ends(v, self.rig[n]['tail']) for n in self.names}
        J = {'Bone': np.zeros(3), 'Body': h['pelvis'], 'Hips': h['pelvis'], 'Abdomen': h['spine_01'], 'Torso': h['spine_02'], 'Neck': h['neck_01'], 'Head': h['head']}
        T = {'Head': t['head']}
        for a, s in ('_l', '.L'), ('_r', '.R'):
            mid = lambda k: np.mean([h[f'{f}_0{k}{a}'] for f in ('index', 'middle', 'ring', 'pinky')], 0)
            J.update({'Shoulder' + s: h['clavicle' + a], 'UpperArm' + s: h['upperarm' + a], 'LowerArm' + s: h['lowerarm' + a], 'Palm' + s: h['hand' + a],
                      'MiddleHand' + s: mid(1), 'Fingers' + s: mid(2), 'Thumb1' + s: h['thumb_01' + a], 'Thumb2' + s: h['thumb_02' + a],
                      'UpperLeg' + s: h['thigh' + a], 'LowerLeg' + s: h['calf' + a], 'Foot' + s: h['foot' + a]})
            T.update({'Fingers' + s: np.mean([t[f'{f}_03{a}'] for f in ('index', 'middle', 'ring', 'pinky')], 0), 'Thumb2' + s: t['thumb_03' + a], 'Foot' + s: t['foot' + a]})
        return J, T


class Worn:
    """One .mhclo asset laid on a body: clothes, hair, brows, lashes or eyes."""
    def __init__(self, path, licences):
        self.path, folder = path, os.path.dirname(path)
        lines = open(path, errors='replace').read().splitlines()
        licences.check(path)
        self.scale, self.fit, self.hide, mode, obj, self.material = {}, [], set(), None, None, None
        for l in lines:
            w = l.split('#')[0].split()
            if not w: continue
            if w[0] == 'obj_file': obj = w[1]
            elif w[0] == 'material': self.material = os.path.normpath(os.path.join(folder, w[1]))
            elif w[0] in ('x_scale', 'y_scale', 'z_scale'): self.scale['xyz'.index(w[0][0])] = (int(w[1]), int(w[2]), float(w[3]))
            elif w[0] in ('verts', 'delete_verts', 'weights'): mode = w[0]
            elif mode == 'verts' and re.match(r'^[\d.-]+$', w[0]):
                q = [float(x) for x in w]
                self.fit.append([int(q[0])] * 3 + [1, 0, 0, 0, 0, 0] if len(q) == 1 else [int(x) for x in q[:3]] + (q[3:9] + [0] * 6)[:6])
            elif mode == 'delete_verts':
                t = ' '.join(w)
                for a, b in re.findall(r'(\d+)(?:\s*-\s*(\d+))?', t): self.hide.update(range(int(a), int(b or a) + 1))
            else: mode = None if mode == 'weights' else mode
        licences.check(os.path.join(folder, obj))
        _, self.vt, self.tri, self.tex, _ = read_obj(os.path.join(folder, obj))
        f = np.array(self.fit); self.idx = f[:, :3].astype(int); self.w = f[:, 3:6]; self.off = f[:, 6:9]
        self.maps = {}
        if self.material and os.path.exists(self.material):
            licences.check(self.material)
            for l in open(self.material, errors='replace'):
                w = l.split(None, 1)
                if len(w) == 2 and w[0] in ('diffuseTexture', 'normalmapTexture', 'aomapTexture'):
                    p = os.path.join(os.path.dirname(self.material), w[1].strip())
                    if os.path.exists(p): self.maps[w[0][:-7]] = p; licences.used.add(p)

    def on(self, body):
        s = np.array([abs(body[self.scale[k][0], k] - body[self.scale[k][1], k]) / self.scale[k][2] if k in self.scale else 1 for k in range(3)])
        return (body[self.idx] * self.w[..., None]).sum(1) + self.off * s

    def skin(self, weights): 
        w = (weights[self.idx] * self.w[..., None]).sum(1); w = np.maximum(w, 0)
        return w / w.sum(1, keepdims=True)


class Licences:
    """Every file that goes into a person must say CC0 itself, and its pack must say so too."""
    def __init__(self, assets):
        self.used, self.root, self.packs = set(), assets, {}
        for p in glob.glob(f'{assets}/packs/*.json'):
            for name, e in json.load(open(p)).items(): self.packs[name.lower()] = {**e, 'pack': os.path.basename(p)[:-5]}

    def check(self, path):
        text = open(path, errors='replace').read(6000)
        if re.search(r'A?GPL|licen[sc]e:?\s*CC.?BY', text, re.I) or not re.search(r'explicitly released as CC0|licen[sc]e:?\s*CC.?0', text, re.I):
            # A few plain .obj exports carry no header at all; then the pack's own entry decides.
            if re.search(r'GPL|CC.?BY', text, re.I) or self.entry(path).get('license') != 'CC0': raise SystemExit(f'not CC0: {path}')
        self.used.add(path)

    def entry(self, path): return self.packs.get(os.path.relpath(path, self.root).split(os.sep)[1].lower(), {})
