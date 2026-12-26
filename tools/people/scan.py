"""Puts a generated figure (GLB with a Mixamo skeleton) on the city's skeleton, with the city's clips.

`python scan.py in.glb OUT NC7_Name_001 [--tall 1.73] [--photo reference.png] [--lift .8]`, then finish.mjs as for the others.
"""
import argparse, io, json, struct
from types import SimpleNamespace
import numpy as np
from PIL import Image

from body import BONES, rotation
import repaint
from build import CLIPS, write
from clips import arc, mat
from retarget import bind, clip

FROM = {'Hips': 'Hips', 'Spine': 'Abdomen', 'Spine1': 'Torso', 'Spine2': 'Torso', 'Neck': 'Neck', 'Head': 'Head', 'HeadTop_End': 'Head', 'headfront': 'Head'}
for a, s in ('Left', '.L'), ('Right', '.R'):
    FROM.update({a + k: v + s for k, v in {'Shoulder': 'Shoulder', 'Arm': 'UpperArm', 'ForeArm': 'LowerArm', 'Hand': 'Palm', 'UpLeg': 'UpperLeg', 'Leg': 'LowerLeg',
                                           'Foot': 'Foot', 'ToeBase': 'Foot', 'Toe_End': 'Foot', 'HandThumb1': 'Thumb1', 'HandThumb2': 'Thumb2', 'HandThumb3': 'Thumb2', 'HandThumb4': 'Thumb2'}.items()})
    FROM.update({a + 'Sleeve': 'UpperArm' + s, a + 'Mitten': 'Palm' + s})   # not Mixamo: for --bones
    for f in 'Index', 'Middle', 'Ring', 'Pinky':
        FROM.update({f'{a}Hand{f}{i}': ('MiddleHand' if i == 1 else 'Fingers') + s for i in (1, 2, 3, 4)})


def read(path, other={}):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); data = b[28 + n:]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype({5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']])
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or t.itemsize * k
        r = np.ndarray((a['count'], k), t, data, o, (st, t.itemsize)).copy()
        return r / np.iinfo(t).max if a.get('normalized') else r
    prims = j['meshes'][0]['primitives']; assert len(prims) == 1, 'one mesh, one material'
    for x in j['nodes']: x['name'] = other.get(x.get('name', '').split(':')[-1], x.get('name', ''))
    p = prims[0]; at = {k: acc(i) for k, i in p['attributes'].items()}; tri = acc(p['indices']).reshape(-1, 3)
    skin = j['skins'][0]; names = [j['nodes'][i]['name'].split(':')[-1] for i in skin['joints']]
    head = {b: np.linalg.inv(m.reshape(4, 4).T.astype(float))[:3, 3] for b, m in zip(names, acc(skin['inverseBindMatrices']))}
    t = j['textures'][j['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; v = j['bufferViews'][j['images'][t]['bufferView']]; o = v.get('byteOffset', 0)
    up = {c: i for i, x in enumerate(j['nodes']) for c in x.get('children', [])}; plain = lambda i: j['nodes'][i].get('name', '').split(':')[-1]
    def city(i):   # bones of hair, skirts and bags go with the bone they hang on
        while plain(i) not in FROM and plain(i) != 'drop': i = up[i]
        return -1 if plain(i) == 'drop' else BONES.index(FROM[plain(i)])
    W = np.zeros((len(at['POSITION']), len(BONES) + 1)); goes = [city(i) for i in skin['joints']]
    for k in range(4):
        for i, b in enumerate(goes): W[:, b] += at['WEIGHTS_0'][:, k] * (at['JOINTS_0'][:, k] == i)
    tri = tri[(W[tri, -1] < .5).all(1)]; W = W[:, :-1]; W[W.sum(1) == 0, 0] = 1   # the last column: parts to leave out
    return at, tri, W / W.sum(1, keepdims=True), head, Image.open(io.BytesIO(data[o:o + v['byteLength']])).convert('RGB')


def frames(J, T, head):
    """Bind rotations. The arms of the picture may be turned (palms forward), so hands get their twist from the knuckles."""
    R = bind(J, T, CLIPS); X = lambda v: v / np.linalg.norm(v)
    for a, s in ('Left', '.L'), ('Right', '.R'):
        old = mat(CLIPS['bind']['Palm' + s]); along = X(J['MiddleHand' + s] - J['Palm' + s])
        flat = lambda v: X(v - along * (v @ along))
        want = flat(arc(old @ [0, 1, 0], along) @ [0, 0, -1.]); has = flat(head[a + 'HandPinky1'] - head[a + 'HandIndex1'])   # old hands: palm down, little finger behind
        turn = np.arctan2(np.cross(want, has) @ along, want @ has)
        for b in 'Palm', 'MiddleHand', 'Fingers', 'Thumb1', 'Thumb2': R[b + s] = rotation(along, turn) @ R[b + s]
        fore = X(J['Palm' + s] - J['LowerArm' + s]); R['LowerArm' + s] = rotation(fore, turn * .5) @ R['LowerArm' + s]
        toe = head[a + 'ToeBase'] - J['Foot' + s]; yaw = np.arctan2(toe[0], toe[2]) - (.12 if a == 'Left' else -.12); R['Foot' + s] = rotation([0, 1, 0], yaw) @ R['Foot' + s]
        print(a, f'hand turned {np.degrees(turn):.0f}, foot {np.degrees(yaw):.0f} degrees')
    return R


if __name__ == '__main__':
    q = argparse.ArgumentParser(); q.add_argument('src'); q.add_argument('out'); q.add_argument('name'); q.add_argument('--tall', type=float); q.add_argument('--tris', type=int, default=9800); q.add_argument('--head', type=int, default=3000); q.add_argument('--face', type=float, default=2.6); q.add_argument('--photo'); q.add_argument('--stands', help='middle, top and soles of the person in the photo, as parts of it: .5,.04,.96'); q.add_argument('--bones', default='', help='for a rig with wrong names: Bone_028=RightArm,...; =drop leaves the part out'); q.add_argument('--debug'); q.add_argument('--lift', type=float, default=1); q.add_argument('--size', type=int, default=1024)
    args = q.parse_args(); at, tri, W, head, image = read(args.src, dict(x.split('=') for x in args.bones.split(',') if x)); pos = at['POSITION'].astype(float); low = pos[:, 1].min(); k = args.tall / np.ptp(pos[:, 1]) if args.tall else 1
    mid = head['Hips'] * [1, 0, 1]; at_ = np.array([0, low, 0]) + (mid if np.linalg.norm(mid) > .1 else 0); pos = (pos - at_) * k; head = {b: (x - at_) * k for b, x in head.items()}
    J = {'Bone': np.zeros(3), 'Body': head['Hips']}; T = {}
    for b, to in FROM.items():
        if b in head: J.setdefault(to, head[b])
    for a, s in ('Left', '.L'), ('Right', '.R'):
        if a + 'HandThumb4' not in head:   # a rig without fingers: the hand stays in one piece
            hand = pos[np.isin(W.argmax(1), [BONES.index(b + s) for b in ('Palm', 'MiddleHand', 'Fingers')])]; wrist = head[a + 'Hand']; mid = hand.mean(0) - wrist; along = mid / np.linalg.norm(mid); far = ((hand - wrist) @ along).max()
            side = np.linalg.svd(hand - hand.mean(0) - ((hand - hand.mean(0)) @ along)[:, None] * along, full_matrices=False)[2][0]; side = side if side[2] < 0 else -side
            head.update({b: x for b, x in {a + 'HandMiddle1': wrist + along * far * .5, a + 'HandMiddle2': wrist + along * far * .72, a + 'HandMiddle4': wrist + along * far, a + 'HandThumb1': wrist + along * far * .2 - side * .025,
                         a + 'HandThumb2': wrist + along * far * .4 - side * .045, a + 'HandThumb4': wrist + along * far * .6 - side * .055, a + 'HandIndex1': wrist + along * far * .5 - side * .03, a + 'HandPinky1': wrist + along * far * .5 + side * .03}.items() if b not in head})
            print(a, 'has no thumb of its own')
            for b in 'Thumb1', 'Thumb2': J[b + s] = head[a + 'Hand' + b]
        J['MiddleHand' + s], J['Fingers' + s] = head[a + 'HandMiddle1'], head[a + 'HandMiddle2']; T['Fingers' + s], T['Thumb2' + s] = head[a + 'HandMiddle4'], head[a + 'HandThumb4']
    for s, side in ('.L', 1), ('.R', -1): J['Shoulder' + s] = np.array([side * max(.03, side * J['Shoulder' + s][0]), *J['Shoulder' + s][1:]])   # some rigs start both collar bones at the spine
    R0 = frames(J, T, head); sole = (J['Foot.L'][1] + J['Foot.R'][1]) / 2
    clips = {n: clip(CLIPS['clips']['Idle'] if n == 'Walk' else c, J, R0, sole, *{'Idle': (.55, 1.15), 'Walk': (.5, .6), 'Run': (.8, .55)}[n], stride=n == 'Walk') for n, c in CLIPS['clips'].items()}
    # The picture is laid out anew: a face needs far more of it than its size on the body.
    lab = np.isin(np.array(BONES)[W.argmax(1)], ['Head', 'Neck'])[tri].all(1).astype(int)
    pic = repaint.seams(np.asarray(image, np.float32) / 255, at['TEXCOORD_0'], tri)
    if args.photo: pic = repaint.face(pic, np.asarray(Image.open(args.photo).convert('RGB'), np.float32) / 255, pos, at['NORMAL'], at['TEXCOORD_0'], tri, lab == 1, J['Head'], ~np.array([b[:5] in ('Upper', 'Lower') and 'Leg' in b or b[:4] in ('Foot', 'Hips') for b in BONES])[W.argmax(1)][tri].any(1), args.debug, args.stands and [float(x) for x in args.stands.split(',')])
    laid, sheet = repaint.relay(pic ** args.lift, pos, at['NORMAL'], at['TEXCOORD_0'], tri, lab, args.size, args.face)
    parts = [SimpleNamespace(name='head' if l else 'figure', pos=pos[v], nrm=at['NORMAL'][v], at=new, tri=t, w=W[v], hair=False, tris=args.head if l else args.tris - args.head) for l, v, new, t in laid]
    write(f'{args.out}/{args.name}.glb', args.name, parts, np.dstack([sheet, np.ones(sheet.shape[:2])]), J, R0, clips, double=True)   # these meshes are not quite closed
