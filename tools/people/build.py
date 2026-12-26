"""Builds the 23 people of the city (assets/models/Characters) from CC0 MakeHuman data.

  python tools/people/build.py --assets DIR --mpfb DIR --out DIR [name ...]
  node tools/people/finish.mjs DIR            # simplify, compress, write into assets/

--assets: the *_cc0.zip asset packs of static.makehumancommunity.org unpacked over each other.
--mpfb:   src/mpfb/data of github.com/makehumancommunity/mpfb2 (base mesh, targets, weights: CC0).
See tools/people/README.md. Needs numpy, Pillow and opencv.
"""
import argparse, io, json, os, struct, sys
import cv2
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import extras
from body import BONES, PARENT, Human, Licences, Worn
from cast import CAST
from retarget import bind, clip, locals_of

SIZE = 1024
HERE = os.path.dirname(os.path.abspath(__file__))


def picture(path):
    im = np.asarray(Image.open(path).convert('RGBA'), np.float32) / 255
    return cv2.resize(im, (2048, 2048), interpolation=cv2.INTER_AREA) if im.shape[0] > 2048 else im.copy()


def shaded(maps):
    """Diffuse map with the folds of the normal map and the occlusion map drawn in."""
    im = picture(maps['diffuse']); h, w = im.shape[:2]
    if 'normalmap' in maps:
        n = cv2.resize(picture(maps['normalmap']), (w, h), interpolation=cv2.INTER_AREA)[..., :3] * 2 - 1
        im[..., :3] *= np.clip(1 + .55 * n[..., 1:2] + .15 * n[..., 0:1] - .5 * (1 - np.clip(n[..., 2:3], 0, 1)), .45, 1.4)
    if 'aomap' in maps: im[..., :3] *= cv2.resize(picture(maps['aomap']), (w, h), interpolation=cv2.INTER_AREA)[..., :3] ** .7
    return im


def lin(c): return np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def dye(im, colour, where, contrast=1.0, keep=0.0):
    """Give the masked part of a picture one colour and keep its light and dark."""
    l = im[..., :3] @ np.array([.3, .59, .11], np.float32); m = where & (im[..., 3] > .5) if im[..., 3].min() < .5 else where
    if not m.any(): return
    mid = np.median(l[m]) + 1e-3; g = np.clip(l / mid, .15, 1.7) ** contrast
    c = lin(colour) * g[..., None]; c = c + np.maximum(0, g[..., None] - 1.2) * .06
    im[..., :3] = np.where(where[..., None], im[..., :3] * keep + c * (1 - keep), im[..., :3])


class Part:
    """Triangles with one source picture. ids: vertex number on the worn mesh, for normals and weights."""
    def __init__(self, name, pos, tri, tex, vt, weights, image, tris, focus=1.0, hair=False, label=None, normals=None):
        self.name, self.image, self.tris, self.focus, self.hair = name, image, tris, focus, hair
        fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
        if normals is None:
            normals = np.zeros_like(pos)
            for k in range(3): np.add.at(normals, tri[:, k], fn)
        self.area = np.linalg.norm(fn, axis=1) / 2
        label = np.zeros(len(tri), int) if label is None else label
        key = np.stack([tri.ravel(), tex.ravel(), np.repeat(label, 3)], 1)
        u, inv = np.unique(key, axis=0, return_inverse=True)
        self.tri = inv.reshape(-1, 3); self.pos = pos[u[:, 0]]; self.uv = vt[u[:, 1]].astype(float); self.lab = u[:, 2]
        n = normals[u[:, 0]]; self.nrm = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        self.w = weights[u[:, 0]]; self.at = np.zeros_like(self.uv)
        self.density = {}

    def islands(self):
        """Connected pieces of the texture layout; pieces whose boxes mostly overlap become one."""
        parent = np.arange(len(self.uv))
        def find(i):
            while parent[i] != i: parent[i] = parent[parent[i]]; i = parent[i]
            return i
        # vertices of equal uv and label belong together even where the mesh is cut
        _, same = np.unique(np.concatenate([np.round(self.uv, 5), self.lab[:, None]], 1), axis=0, return_inverse=True)
        first = {}
        for i, s in enumerate(same.ravel()): parent[find(i)] = find(first.setdefault(s, i))
        for a, b, c in self.tri: parent[find(a)] = find(b); parent[find(b)] = find(c)
        root = np.array([find(i) for i in range(len(parent))]); out = []
        for r in np.unique(root[self.tri[:, 0]]):
            f = root[self.tri[:, 0]] == r; v = np.unique(self.tri[f]); lo, hi = self.uv[v].min(0), self.uv[v].max(0)
            uva = self.uv[self.tri[f]]; e1, e2 = uva[:, 1] - uva[:, 0], uva[:, 2] - uva[:, 0]
            out.append({'v': v, 'lo': lo, 'hi': hi, 'area': self.area[f].sum(), 'uva': np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum() / 2, 'lab': self.lab[v[0]]})
        merged = True
        while merged:
            merged = False
            for i in range(len(out)):
                for j in range(i + 1, len(out)):
                    a, b = out[i], out[j]
                    if a['lab'] != b['lab']: continue
                    o = np.prod(np.maximum(0, np.minimum(a['hi'], b['hi']) - np.maximum(a['lo'], b['lo']))); s = min(np.prod(a['hi'] - a['lo']), np.prod(b['hi'] - b['lo']))
                    if o > .6 * s or (hasattr(self, 'whole') and self.whole):
                        out[i] = {'v': np.concatenate([a['v'], b['v']]), 'lo': np.minimum(a['lo'], b['lo']), 'hi': np.maximum(a['hi'], b['hi']), 'area': a['area'] + b['area'], 'uva': a['uva'] + b['uva'], 'lab': a['lab']}
                        del out[j]; merged = True; break
                if merged: break
        return out


def shelf(sizes, size):
    """Skyline packing; returns the corners or None."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0])); sky = [(0, 0, size)]; at = [None] * len(sizes)
    for i in order:
        w, h = sizes[i]; best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > size: break
            y, m, left = 0, k, w
            while left > 0: y = max(y, sky[m][1]); left -= sky[m][2] - (0 if m > k else 0); m += 1
            if y + h <= size and (best is None or y + h < best[0]): best = (y + h, x, y)
        if best is None: return None
        _, x, y = best; at[i] = (x, y); new = []
        for sx, sy, sw in sky:
            if sx + sw <= x or sx >= x + w: new.append((sx, sy, sw)); continue
            if sx < x: new.append((sx, sy, x - sx))
            if sx + sw > x + w: new.append((x + w, sy, sx + sw - x - w))
        new.append((x, y + h, w)); sky = sorted(new)
    return at


def atlas(parts, size=SIZE, pad=3):
    todo = [(p, i) for p in parts for i in p.islands()]
    base = []
    for p, i in todo:
        H, W = p.image.shape[:2]; src = np.maximum((i['hi'] - i['lo']) * [W, H], 1)
        focus = p.focus.get(i['lab'], 1) if isinstance(p.focus, dict) else p.focus
        base.append((src, np.sqrt(i['area'] / max(i['uva'], 1e-9)) / max(W, H) * focus))
    def boxes(k): return [tuple(np.maximum(3, np.ceil(s * min(1, d * k))).astype(int) + 2 * pad) for s, d in base]
    lo, hi = 1, 6000
    for _ in range(22):
        k = (lo + hi) / 2; b = boxes(k)
        ok = max(max(x) for x in b) <= size and sum(x * y for x, y in b) < size * size and shelf(b, size)
        lo, hi = (k, hi) if ok else (lo, k)
    b = boxes(lo); at = shelf(b, size); out = np.zeros((size, size, 4), np.float32); full = {}
    for (p, i), (w, h), (x, y) in zip(todo, b, at):
        H, W = p.image.shape[:2]; iw, ih = w - 2 * pad, h - 2 * pad
        if id(p.image) not in full: full[id(p.image)] = bleed(p.image) if p.hair else p.image
        im = full[id(p.image)]; x0, y0 = i['lo'][0] * W, (1 - i['hi'][1]) * H; sx, sy = max((i['hi'][0] - i['lo'][0]) * W, 1) / iw, max((i['hi'][1] - i['lo'][1]) * H, 1) / ih
        sig = max(sx, sy); soft = cv2.GaussianBlur(im, (0, 0), sig * .42) if sig > 1.2 and (id(p.image), round(sig, 1)) not in full else full.get((id(p.image), round(sig, 1)), im)
        full[id(p.image), round(sig, 1)] = soft
        gx, gy = np.meshgrid((np.arange(w) - pad + .5) * sx + x0 - .5, (np.arange(h) - pad + .5) * sy + y0 - .5)
        out[y:y + h, x:x + w] = cv2.remap(soft, gx.astype(np.float32), gy.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        if not p.hair: out[y:y + h, x:x + w, 3] = 1
        uv = p.uv[i['v']]; span = np.maximum(i['hi'] - i['lo'], 1e-9)
        p.at[i['v'], 0] = (x + pad + (uv[:, 0] - i['lo'][0]) / span[0] * iw) / size; p.at[i['v'], 1] = (y + pad + (i['hi'][1] - uv[:, 1]) / span[1] * ih) / size
    return out, lo


def bleed(im):
    """Colour under the transparent parts of hair, so its edges do not turn dark."""
    a = im[..., 3:]; rgb = im[..., :3]
    fill = rgb
    for s in 24, 5:
        n = cv2.GaussianBlur(rgb * a, (0, 0), s); d = cv2.GaussianBlur(a, (0, 0), s)[..., None]; fill = np.where(d > .02, n / np.maximum(d, .02), fill)
    return np.concatenate([rgb * a + fill * (1 - a), a], -1)


def make(name, spec, human, lic, args):
    v = human.shape(spec); skin = v[:13380, 1]; v *= spec['tall'] * 10 / (skin.max() - skin.min()); A = args.assets; parts, hide, soles = [], set(), 0
    W = human.weights; dom = np.array(BONES)[W.argmax(1)]
    worn = {i['id']: Worn(f"{A}/clothes/{i['id']}/{i['id']}.mhclo", lic) for i in spec['wear']}; order = list(worn)   # inner things first
    later = {k: order[n + 1:] for n, k in enumerate(order)}; laid = {}
    for item in spec['wear']:   # a garment lies on the ones under it, not in them
        k = item['id']; under = [(laid[x], worn[x].tri) for x in laid if not x.startswith('shoes') and 'boot' not in x and 'flats' not in x]
        laid[k] = extras.eased(worn[k].on(v), worn[k].tri, under)
    for item in spec['wear']:
        c = worn[item['id']]; hide |= c.hide
        pos = laid[item['id']]; w = c.skin(W); m = c.maps
        image = shaded(m) if 'diffuse' in m else np.ones((64, 64, 4), np.float32)
        own = np.array(BONES)[w.argmax(1)]; legs = np.isin(own, [b for b in BONES if b[:8] in ('UpperLeg', 'LowerLeg') or b[:4] in ('Foot', 'Hips')])
        extras.paint(image, item, c, pos, legs, dye)
        over = [(laid[o], worn[o].tri) for o in later[item['id']]]   # what is worn over it hides it
        t = ~extras.covered(pos, c.tri, over, reach=.9, rim=1)[c.tri].all(1) if over else np.ones(len(c.tri), bool)
        parts.append(Part(item['id'], pos, c.tri[t], c.tex[t], c.vt, w, image, item['tris'], item.get('focus', 1)))
    body = human.group == 'body'; cloth = [(laid[k], c.tri) for k, c in worn.items() if 'glasses' not in k and 'hat' not in k and 'fedora' not in k]
    gone = extras.covered(v, human.tri[body], cloth); gone[[i for i in hide if i < len(v)]] = True
    body &= ~gone[human.tri].all(1)
    # The inside of the mouth is never seen.
    body &= ~extras.mouth(human, v)[human.tri].any(1)
    skin = f"{A}/skins/{spec['skin']}"; mat = next(f for f in sorted(os.listdir(skin)) if f.endswith('.mhmat')); lic.check(f'{skin}/{mat}')
    tex = next(l.split(None, 1)[1].strip() for l in open(f'{skin}/{mat}') if l.startswith('diffuseTexture')); lic.used.add(f'{skin}/{tex}')
    image = picture(f'{skin}/{tex}'); image[..., 3] = 1
    if 'tone' in spec: image[..., :3] = np.clip(image[..., :3] ** spec['tone'][0] * np.array(spec['tone'][1:], np.float32), 0, 1)
    tri, tx = human.tri[body], human.tex[body]
    if spec.get('stockings'):                       # tights and leggings are painted on the legs
        extras.stocking(image, human, dom, spec['stockings'], lin)
    head = np.isin(dom, ['Head', 'Neck'])[tri].all(1); hand = np.array([d.split('.')[0] in ('Palm', 'MiddleHand', 'Fingers', 'Thumb1', 'Thumb2') for d in dom])[tri].all(1)
    lab = np.where(head, 1, np.where(hand, 2, 0)); mid = human.vt[tx].mean(1); face = (mid[:, 0] > .765) & (abs(mid[:, 1] - .48) < .165)
    N = np.zeros_like(v); ok = human.group == 'body'; q = human.tri[ok]; fn = np.cross(v[q[:, 1]] - v[q[:, 0]], v[q[:, 2]] - v[q[:, 0]])
    for k in range(3): np.add.at(N, q[:, k], fn)
    for l, what, tris in (1, 'head', spec.get('headTris', 2100)), (2, 'hands', 900), (0, 'skin', None):
        m = lab == l
        if m.any(): parts.append(Part(what, v, tri[m], tx[m], human.vt, W, image, tris or max(150, min(1300, int(m.sum() * .18))), {1: {1: 2.3, 0: .8}, 2: .95, 0: .7}[l], label=face[m].astype(int), normals=N))
    eyes = Worn(f'{A}/eyes/low-poly/low-poly.mhclo', lic); lic.check(f"{A}/eyes/materials/{spec['eyes']}.mhmat"); lic.used.add(f"{A}/eyes/materials/{spec['eyes']}_eye.png")
    e = picture(f"{A}/eyes/materials/{spec['eyes']}_eye.png"); e[..., 3] = 1; e[..., :3] = (e[..., :3] * .7 + e[..., :3].mean(-1, keepdims=True) * .3) * .9
    parts.append(Part('eyes', eyes.on(v), eyes.tri, eyes.tex, eyes.vt, eyes.skin(W), e, 172, 2.2))
    def load(kind, item):
        c = Worn(f"{A}/{kind}/{item['id']}/{item['id']}.mhclo", lic); pic = picture(c.maps['diffuse'])
        if item.get('dye'): dye(pic, item['dye'], np.ones(pic.shape[:2], bool), item.get('contrast', .8))
        return c, c.on(v), pic
    cards = [(*load(kind, item), strength) for kind, item, strength in (('eyebrows', {'id': spec['brows'], 'dye': spec.get('browDye') or (spec.get('hair') or {}).get('dye', '#1a1412'), 'contrast': .4}, .8), ('eyelashes', {'id': spec.get('lashes', 'eyelashes01')}, .85 if spec['gender'] == 0 else .5))]
    under = None
    if spec.get('hair'):
        item = spec['hair']; c, pos, pic = load('hair', item); t = np.ones(len(c.tri), bool)
        if item.get('under'): t = ~extras.dropped(item['under'], c, pos, None, pic)
        parts.append(Part('hair', pos, c.tri[t], c.tex[t], c.vt, c.skin(W), pic, item.get('tris', 1500), .9, hair=True))
        solid = pic[np.clip(((1 - c.vt[c.tex[t]].mean(1)[:, 1]) * pic.shape[0]).astype(int), 0, pic.shape[0] - 1), np.clip((c.vt[c.tex[t]].mean(1)[:, 0] * pic.shape[1]).astype(int), 0, pic.shape[1] - 1), 3] > .5
        under = (pos[c.tri[t]].mean(1)[solid], lin(item['dye']) * .9, item.get('reach', .17))
    extras.makeup(image, human, v, dom, cards, under)
    for f in spec.get('extra', []): parts += extras.MAKE[f](human, v, W, dom, spec, worn, Part, lin)
    low = min(p.pos[:, 1].min() for p in parts)
    J, T = human.joints(v)
    for p in parts: p.pos = (p.pos - [0, low, 0]) / 10
    shift = lambda d: {k: (np.zeros(3) if k == 'Bone' else (x - [0, low, 0]) / 10) for k, x in d.items()}
    J, T = shift(J), shift(T); tall = max(p.pos[:, 1].max() for p in parts if p.name == 'head')
    image, density = atlas(parts)
    R0 = bind(J, T, CLIPS); sole = J['Foot.L'][1]
    clips = {n: clip(CLIPS['clips']['Idle'] if n == 'Walk' else c, J, R0, sole, *{'Idle': (.55, 1.15), 'Walk': (.5, .6), 'Run': (.8, .55)}[n], stride=n == 'Walk') for n, c in CLIPS['clips'].items()}
    write(f'{args.out}/{name}.glb', name, parts, image, J, R0, clips)
    print(f'{name}: {tall:.2f} m, {sum(len(p.tri) for p in parts)} source triangles, texel density {density:.0f}, walk {clips["Walk"]["time"]:.2f} s', flush=True)


def write(path, name, parts, image, J, R0, clips, double=False):
    blob = bytearray(); views, accs = [], []
    def put(data): 
        while len(blob) % 4: blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}); blob.extend(data); return len(views) - 1
    def acc(a, kind, dtype=np.float32, limits=False):
        a = np.asarray(a, dtype); x = {'bufferView': put(a.tobytes()), 'componentType': {np.float32: 5126, np.uint32: 5125, np.uint8: 5121}[dtype], 'count': len(a), 'type': kind}
        if limits: x['min'], x['max'] = np.atleast_1d(a.min(0)).tolist(), np.atleast_1d(a.max(0)).tolist()
        accs.append(x); return len(accs) - 1
    t, r = locals_of(J, R0); ids = {b: i for i, b in enumerate(BONES)}
    nodes = [{'name': b, 'translation': t[b].tolist(), 'rotation': r[b].tolist(), **({'children': [ids[c] for c in BONES if PARENT[c] == b]} if any(PARENT[c] == b for c in BONES) else {})} for b in BONES]
    prims = []
    for p in parts:
        top = np.argsort(-p.w, 1)[:, :4]; w = np.take_along_axis(p.w, top, 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True); top[w == 0] = 0
        prims.append({'attributes': {'POSITION': acc(p.pos, 'VEC3', limits=True), 'NORMAL': acc(p.nrm, 'VEC3'), 'TEXCOORD_0': acc(p.at, 'VEC2'), 'JOINTS_0': acc(top, 'VEC4', np.uint8), 'WEIGHTS_0': acc(w, 'VEC4')},
                      'indices': acc(p.tri.ravel(), 'SCALAR', np.uint32), 'material': int(p.hair), 'extras': {'part': p.name, 'tris': int(p.tris)}})
    ibm = []
    for b in BONES: m = np.eye(4); m[:3, :3] = R0[b].T; m[:3, 3] = -R0[b].T @ J[b]; ibm.append(m.T.ravel())
    nodes.append({'name': name.replace('_001', '') + '_Mesh', 'mesh': 0, 'skin': 0}); nodes.append({'name': name.replace('_001', ''), 'children': [0, len(BONES)]})
    anims = []
    for n, c in clips.items():
        times = {k: acc(np.linspace(0, c['time'], k) if k > 1 else [0], 'SCALAR', limits=True) for k in (1, c['n'])}; ch, sm = [], []
        def track(node, path, out, k): sm.append({'input': times[k], 'output': out, 'interpolation': 'LINEAR'}); ch.append({'sampler': len(sm) - 1, 'target': {'node': node, 'path': path}})
        track(ids['Body'], 'translation', acc(c['hips'], 'VEC3'), c['n'])
        for b, q in c['r'].items():
            track(ids[b], 'rotation', acc(q, 'VEC4'), len(q))
        anims.append({'name': n, 'channels': ch, 'samplers': sm})
    f = io.BytesIO(); Image.fromarray((np.clip(image, 0, 1) * 255 + .5).astype(np.uint8)).save(f, 'PNG'); img = put(f.getvalue())
    mats = [{'name': 'Body', **({'doubleSided': True} if double else {}), 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .78}},
            {'name': 'HairCards', 'alphaMode': 'MASK', 'alphaCutoff': .42, 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': .62}}]
    j = {'asset': {'version': '2.0', 'generator': 'neon-city people'}, 'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': [{'name': name.replace('_001', ''), 'primitives': prims}],
         'skins': [{'joints': list(range(len(BONES))), 'inverseBindMatrices': acc(ibm, 'MAT4'), 'skeleton': 0}], 'animations': anims, 'materials': mats,
         'textures': [{'source': 0, 'sampler': 0}], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], 'images': [{'bufferView': img, 'mimeType': 'image/png'}], 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    js = json.dumps(j).encode(); js += b' ' * (-len(js) % 4); blob.extend(b'\0' * (-len(blob) % 4))
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))


CLIPS = json.load(open(f'{HERE}/clips.json'))
if __name__ == '__main__':
    q = argparse.ArgumentParser(); q.add_argument('--assets', required=True); q.add_argument('--mpfb', required=True); q.add_argument('--out', required=True); q.add_argument('names', nargs='*')
    args = q.parse_args(); os.makedirs(args.out, exist_ok=True); cv2.setNumThreads(2); human = Human(args.mpfb); lic = Licences(args.assets)
    for name, spec in CAST.items():
        if not args.names or any(n in name for n in args.names): make(name, spec, human, lic, args)
    if not args.names:
        rows = {}
        for p in lic.used:
            r = os.path.relpath(p, args.assets).split(os.sep); e = lic.entry(p); rows[f'{r[0]}/{r[1]}'] = {'author': e.get('author', 'makehuman_system'), 'pack': e.get('pack', 'makehuman_system_assets'), 'license': e.get('license', 'CC0')}
        json.dump(dict(sorted(rows.items())), open(f'{HERE}/sources.json', 'w'), indent=1)
