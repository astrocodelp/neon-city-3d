"""What the MakeHuman packs do not have: dyes, tights, and the police cap, vest and belt (own geometry and drawings)."""
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from body import BONES


def mask(shape, vt, tex, chosen):
    h, w = shape[:2]; m = np.zeros((h, w), np.uint8)
    for t in tex[chosen]: cv2.fillPoly(m, [np.int32(np.stack([vt[t][:, 0] * w, (1 - vt[t][:, 1]) * h], 1))], 1)
    return cv2.dilate(m, np.ones((9, 9), np.uint8)) > 0


def pieces(tri, n):
    """Number of the connected piece each vertex belongs to."""
    import scipy.sparse as sp; from scipy.sparse.csgraph import connected_components
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]]]); return connected_components(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)), directed=False)[1]


def raster(px, tri, values, w, h, front=None):
    """Draws triangles (px: vertex -> pixel) into an h x w map of interpolated values; nan where nothing is. front: larger wins."""
    out = np.full((h, w, values.shape[-1]), np.nan, np.float32); depth = np.full((h, w), -1e9)
    for q, val, z in zip(px, values[tri] if values.ndim == 2 else values, front[tri] if front is not None else np.zeros((len(tri), 3))):
        x0, y0 = np.maximum(np.floor(q.min(0)).astype(int), 0); x1, y1 = np.minimum(np.ceil(q.max(0)).astype(int) + 1, [w, h])
        if x0 >= x1 or y0 >= y1: continue
        a, b, c = q; det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(det) < 1e-9: continue
        gx, gy = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        l1 = ((gx - a[0]) * (c[1] - a[1]) - (gy - a[1]) * (c[0] - a[0])) / det; l2 = ((b[0] - a[0]) * (gy - a[1]) - (b[1] - a[1]) * (gx - a[0])) / det; l0 = 1 - l1 - l2
        d = l0 * z[0] + l1 * z[1] + l2 * z[2]; m = (l0 > -.02) & (l1 > -.02) & (l2 > -.02) & (d >= depth[y0:y1, x0:x1])
        if m.any(): out[y0:y1, x0:x1][m] = (l0[..., None] * val[0] + l1[..., None] * val[1] + l2[..., None] * val[2])[m]; depth[y0:y1, x0:x1][m] = d[m]
    return out


def makeup(image, human, v, dom, cards, hair):
    """Paints brows and lashes on the face, and the colour of the hair on the scalp below it, so that no hard cards or bald gaps show."""
    from scipy.spatial import cKDTree
    H, W = image.shape[:2]; head = (human.group == 'body') & np.isin(dom, ['Head', 'Neck'])[human.tri].all(1); tri, tex = human.tri[head], human.tex[head]
    px = np.stack([human.vt[tex][..., 0] * W, (1 - human.vt[tex][..., 1]) * H], -1); at = raster(px, tri, v, W, H); skin = ~np.isnan(at[..., 0])
    n = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True); N = np.zeros_like(v)
    for k in range(3): np.add.at(N, tri[:, k], n)
    facing = raster(px, tri, N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9), W, H)[..., 2]
    face = skin & (np.nan_to_num(facing) > .12); y, x = np.nonzero(face); P = at[y, x]
    for worn, pos, pic, strength in cards:
        lo, hi = pos.min(0) - .05, pos.max(0) + .05; S = 1024 / (hi[0] - lo[0]); w, h = 1024, int((hi[1] - lo[1]) * S) + 1
        q = np.stack([(pos[worn.tri][..., 0] - lo[0]) * S, (hi[1] - pos[worn.tri][..., 1]) * S], -1); m = raster(q, worn.tri, worn.vt[worn.tex], w, h)
        uv = np.nan_to_num(m, nan=-1); ph, pw = pic.shape[:2]; flat = cv2.remap(pic, (uv[..., 0] * pw - .5).astype(np.float32), ((1 - uv[..., 1]) * ph - .5).astype(np.float32), cv2.INTER_LINEAR); flat[uv[..., 0] < 0] = 0
        flat[..., :3] *= flat[..., 3:]; flat = cv2.GaussianBlur(flat, (0, 0), 1.6)
        near = P[:, 2] > pos[:, 2].min() - .25; ix = np.full((H, W), -9, np.float32); iy = ix.copy(); ix[y, x] = (P[:, 0] - lo[0]) * S - .5; iy[y, x] = (hi[1] - P[:, 1]) * S - .5
        g = cv2.remap(flat, ix, iy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)[y, x]
        a = g[:, 3:] * strength * near[:, None]; image[y, x, :3] = image[y, x, :3] * (1 - a) + g[:, :3] / np.maximum(g[:, 3:], 1e-4) * a
    if hair is not None:
        pos, colour, reach = hair; y, x = np.nonzero(skin); P = at[y, x]; eye = human.cube(v, 'joint-l-eye'); d = cKDTree(pos).query(P)[0]
        a = np.clip((reach - d) / (reach * .7), 0, 1) * .8 * ((P[:, 1] > eye[1] + .35) | (P[:, 2] < eye[2] - .95)); image[y, x, :3] = image[y, x, :3] * (1 - a[:, None]) + colour * a[:, None]
        # soften the step at the hairline
    image[int(.83 * H):, int(.955 * W):, :3] = image[int(.80 * H), int(.97 * W), :3]


def paint(image, item, worn, pos, legs, dye):
    """item: blank (plain cloth), erase (a printed logo), cloth (how far a colour may be from the main cloth), dye ('#rrggbb' or {'top', 'legs'})."""
    h, w = image.shape[:2]
    if item.get('blank'): image[..., :3] = .5
    if item.get('erase'):                          # a print on the cloth: boxes x0, y0, x1, y1 of the picture
        m = np.zeros((h, w), np.uint8)
        for x0, y0, x1, y1 in item['erase']: m[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)] = 255
        fill = cv2.inpaint((cv2.resize(image[..., :3], (512, 512), interpolation=cv2.INTER_AREA).clip(0, 1) * 255).astype(np.uint8), cv2.resize(m, (512, 512), interpolation=cv2.INTER_NEAREST), 4, cv2.INPAINT_TELEA)
        image[..., :3] = np.where(m[..., None] > 0, cv2.resize(fill, (w, h), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255, image[..., :3])
    d = item.get('dye')
    if d:
        c = item.get('contrast', 1.0)
        if item.get('cloth'):                      # only the main cloth: shirt, tie and buckles keep their colours
            m = mask(image.shape, worn.vt, worn.tex, np.ones(len(worn.tri), bool)); near = cv2.GaussianBlur(image[..., :3], (0, 0), 2)
            m &= np.abs(near / np.maximum(near.sum(-1, keepdims=True), .05) * .6 - (lambda q: q / max(q.sum(), .05) * .6)(np.median(near[m], 0))).sum(-1) + np.abs(near - np.median(near[m], 0)).max(-1) < item['cloth']
            dye(image, d, m, c)
        elif isinstance(d, str): dye(image, d, mask(image.shape, worn.vt, worn.tex, np.ones(len(worn.tri), bool)), c)
        else:
            piece = pieces(worn.tri, len(pos)); share = np.bincount(piece, legs) / np.maximum(np.bincount(piece), 1); low = share[piece][worn.tri[:, 0]] > item.get('legShare', .5)
            low, up = mask(image.shape, worn.vt, worn.tex, low), mask(image.shape, worn.vt, worn.tex, ~low); up &= ~low
            if 'top' in d: dye(image, d['top'], up, c)
            if 'legs' in d: dye(image, d['legs'], low, item.get('legContrast', c))
    if item.get('gain'): image[..., :3] = np.clip(image[..., :3] * np.array(item['gain'], np.float32), 0, 1)


def covered(pos, tri, over, reach=.55, back=.45, rim=2):
    """Vertices of a mesh that lie under (or poke through) the clothes in over, some rows in from their hems."""
    from scipy.spatial import cKDTree
    n = np.zeros_like(pos); f = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    for k in range(3): np.add.at(n, tri[:, k], f)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); hid = np.zeros(len(pos), bool)
    for p, t in over:
        q = p[t]; dense = np.concatenate([p, q.mean(1), (q[:, 0] + q[:, 1]) / 2, (q[:, 1] + q[:, 2]) / 2, (q[:, 0] + q[:, 2]) / 2])
        cn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); cn /= np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-9); vn = np.zeros_like(p)
        for k in range(3): np.add.at(vn, t[:, k], cn)
        dn = np.concatenate([vn] + [cn] * 4); d, i = cKDTree(dense).query(pos); e = dense[i] - pos; along = (e * n).sum(1); side = np.linalg.norm(e - along[:, None] * n, axis=1)
        hid |= (along > -back) & (along < reach) & (side < .22) & ((dn[i] * n).sum(1) > 0)
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    for _ in range(rim):
        open_ = np.zeros(len(pos), bool); np.logical_or.at(open_, e[:, 0], ~hid[e[:, 1]]); np.logical_or.at(open_, e[:, 1], ~hid[e[:, 0]]); hid &= ~open_
    return hid


def eased(pos, tri, under, gap=.13, reach=.6):
    """Garment vertices moved out until they clear the garments under them, the move spread over their neighbours."""
    from scipy.spatial import cKDTree
    pos = pos.copy(); e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    for p, t in under:
        n = np.zeros_like(p); f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
        for k in range(3): np.add.at(n, t[:, k], f)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); q = p[t]
        tree = cKDTree(np.concatenate([p, q.mean(1)])); nn = np.concatenate([n, n[t].mean(1)]); pp = np.concatenate([p, q.mean(1)])
        for _ in range(3):
            d, i = tree.query(pos); out = ((pos - pp[i]) * nn[i]).sum(1)
            need = np.where(d < reach, np.maximum(gap - out, 0), 0)[:, None] * nn[i]; most = need.copy()
            for _ in range(4):          # neighbours follow, nobody moves less than they need
                tot, cnt = most.copy(), np.ones(len(pos))
                for a, b in ((0, 1), (1, 0)): np.add.at(tot, e[:, a], most[e[:, b]]); np.add.at(cnt, e[:, a], 1)
                tot /= cnt[:, None]; most = np.where(np.linalg.norm(need, axis=1, keepdims=True) > np.linalg.norm(tot, axis=1, keepdims=True), need, tot)
            pos += most
    return pos


def dropped(rule, worn, pos, own, image):
    kind, x = rule; y = pos[worn.tri].mean(1)[:, 1]
    if kind == 'above': return y > pos[:, 1].max() - x
    if kind == 'below': return y < pos[:, 1].min() + x
    raise ValueError(kind)


def mouth(human, v):
    out = np.zeros(len(v), bool); t = human.vt[human.tex]
    inside = (t[..., 0] > .74).all(1) & (t[..., 1] < .15).all(1) & (human.group == 'body')
    used = np.zeros(len(v), int); np.add.at(used, human.tri[human.group == 'body'].ravel(), 1); inner = np.zeros(len(v), int); np.add.at(inner, human.tri[inside].ravel(), 1)
    lip = human.cube(v, 'joint-mouth')[2]; return (inner > 0) & (inner == used) & (v[:, 2] < v[inner > 0][:, 2].max() - .85)


def stocking(image, human, dom, spec, lin):
    colour, strength = spec; base = np.array([b.split('.')[0] for b in dom]); legs = np.isin(base, ['UpperLeg', 'LowerLeg', 'Foot', 'Hips'])
    m = mask(image.shape, human.vt, human.tex, legs[human.tri].all(1) & (human.group == 'body'))[..., None]
    image[..., :3] = np.where(m, image[..., :3] * (1 - strength) + lin(colour) * strength * (.6 + .5 * image[..., :3].mean(-1, keepdims=True)), image[..., :3])


# ---- police ----
def font(size):
    for p in '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'DejaVuSans-Bold.ttf':
        try: return ImageFont.truetype(p, size)
        except OSError: pass
    return ImageFont.load_default(size)


def cloth(w, h, colour, noise=7, seed=1):
    rng = np.random.default_rng(seed); a = np.zeros((h, w, 3), np.float32) + colour
    a += cv2.GaussianBlur(rng.normal(0, noise * 3, (h, w, 1)).astype(np.float32), (0, 0), 1.1)[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def as_image(im): return np.concatenate([np.asarray(im, np.float32) / 255, np.ones((*im.size[::-1], 1), np.float32)], -1)


def star(d, x, y, r, fill, edge, wide=1):
    p = [(x + wide * np.sin(k * np.pi / 7) * (r if k % 2 == 0 else r * .72), y - np.cos(k * np.pi / 7) * (r if k % 2 == 0 else r * .72)) for k in range(14)]
    d.polygon(p, fill=fill, outline=edge); d.ellipse([x - r * .42 * wide, y - r * .42, x + r * .42 * wide, y + r * .42], fill=edge, outline=fill)


def rigid(n, bone): w = np.zeros((n, len(BONES))); w[:, BONES.index(bone)] = 1; return w


def cap(human, v, W, dom, spec, worn, Part, lin):
    skull = v[dom == 'Head']; eye = human.cube(v, 'joint-l-eye'); y0 = eye[1] + .50; n = 28
    band = skull[(skull[:, 1] > y0 - .15) & (skull[:, 1] < y0 + .55)]; cx, cz = band[:, 0].mean(), (band[:, 2].max() + band[:, 2].min()) / 2
    a = np.linspace(0, 2 * np.pi, n + 1); r = []
    for t in a:
        d = np.array([np.sin(t), np.cos(t)]); r.append(((band[:, [0, 2]] - [cx, cz]) @ d).max())
    r = np.array(r) + .13; P, UV, F = [], [], []
    def ring(scale, y, tilt, v0, front=0):
        for k, t in enumerate(a):
            rr = r[k] * scale; z = np.cos(t) * rr
            P.append([cx + np.sin(t) * rr, y + z * tilt + front * max(0, np.cos(t)) ** 2, cz + z]); UV.append([k / n * .98 + .01, v0])
    ring(1.0, y0 - .04, .10, .02); ring(1.02, y0 + .38, .12, .24); ring(1.02, y0 + .39, .12, .28); ring(1.21, y0 + .80, .17, .46, .16); ring(1.17, y0 + .90, .19, .50, .18)
    for q in range(4):
        if q == 1: pass
        for k in range(n): i = q * (n + 1) + k; F += [[i, i + 1, i + n + 2], [i, i + n + 2, i + n + 1]]
    base = 4 * (n + 1); m = len(P)                      # crown, seen from above
    for k in range(n + 1): P.append(list(P[base + k])); UV.append([.25 + .235 * np.sin(a[k]), .75 + .235 * np.cos(a[k])])
    P.append([cx, y0 + 1.04, cz]); UV.append([.25, .75]); F += [[m + k, m + k + 1, m + n + 1] for k in range(n)]
    s = len(P); g = np.linspace(-1.12, 1.12, 13)        # peak
    for row, (out, drop) in enumerate(((0, 0), (.36, -.12), (.62, -.32))):
        for k, t in enumerate(g):
            rr = np.interp(t % (2 * np.pi), a, r) + out * np.cos(t / 1.12 * np.pi / 2) ** .7; P.append([cx + np.sin(t) * rr, y0 + np.cos(t) * r[0] * .10 + drop * np.cos(t / 1.12 * np.pi / 2) - .02, cz + np.cos(t) * rr]); UV.append([.55 + .4 * k / 12, .55 + .2 * row])
    for q in range(2):
        for k in range(12): i = s + q * 13 + k; F += [[i, i + 13, i + 14], [i, i + 14, i + 1]]; F += [[i, i + 14, i + 13], [i, i + 1, i + 14]]
    im = cloth(512, 512, (22, 29, 52)); d = ImageDraw.Draw(im); H = 512; row = lambda q: (1 - q) * H
    d.rectangle([0, row(.25), 512, row(0)], fill=(12, 13, 18)); d.rectangle([0, row(.252), 512, row(.235)], fill=(176, 180, 190)); d.rectangle([.53 * 512, row(.99), 512, row(.52)], fill=(10, 10, 13)); d.rectangle([.53 * 512, row(.965), 512, row(.945)], fill=(120, 124, 134))
    d.ellipse([.02 * 512, row(.98), .48 * 512, row(.52)], outline=(34, 42, 70), width=3)
    for x in 5.1, 506.9: star(d, x, row(.36), 30, (206, 210, 218), (74, 84, 118), .5)
    P, F = np.array(P), np.array(F); return [Part('cap', P, F, F, np.array(UV), rigid(len(P), 'Head'), as_image(im), 420, 1.5)]


def surface(worn, W, v, dom, human):
    """Points of torso, shirt and body, without the arms: what vest and belt have to lie on."""
    arms = [BONES.index(x) for x in BONES if x.split('.')[0] in ('UpperArm', 'LowerArm', 'Palm', 'MiddleHand', 'Fingers', 'Thumb1', 'Thumb2', 'Head')]; P = [v[(human.weights[:, arms].sum(1) < .35)[:13380].nonzero()[0]]]
    for c in worn.values(): P.append(c.on(v)[c.skin(W)[:, arms].sum(1) < .35])
    return np.concatenate(P)


def ring(S, ys, n, gap, bone):
    """A closed band round the body through the heights ys, gap away from it. Returns points (rows, n + 1, 3)."""
    a = np.linspace(0, 2 * np.pi, n + 1)[:-1]; rows = []
    for y in ys:
        s = S[np.abs(S[:, 1] - y) < .32]; c = np.array([0, (s[:, 2].max() + s[:, 2].min()) / 2]); q = s[:, [0, 2]] - c; ang = np.arctan2(q[:, 0], q[:, 1]); r = np.hypot(q[:, 0], q[:, 1])
        R = np.array([(r * np.maximum(0, 1 - (np.abs((ang - t + np.pi) % (2 * np.pi) - np.pi) / .30) ** 4)).max() for t in a]); R = (np.roll(R, 1) + np.roll(R, -1) + 2 * R) / 4 + gap
        rows.append(np.stack([np.sin(a) * R, np.full(n, y), np.cos(a) * R + c[1]], 1))
    rows = np.array(rows); rows[1:-1] = (rows[:-2] + 2 * rows[1:-1] + rows[2:]) / 4; return np.concatenate([rows, rows[:, :1]], 1)


def grid(P, base=0, flip=False):
    r, c = P.shape[:2]; i = (np.arange(r - 1)[:, None] * c + np.arange(c - 1)).ravel() + base; t = np.concatenate([np.stack([i, i + 1, i + c + 1], 1), np.stack([i, i + c + 1, i + c], 1)]); return t[:, ::-1] if flip else t


def vest(human, v, W, dom, spec, worn, Part, lin):
    from scipy.spatial import cKDTree
    J, _ = human.joints(v); S = surface({k: c for k, c in worn.items() if 'shoes' not in k}, W, v, dom, human); arm = abs(J['UpperArm.L'][0]); pit = J['UpperArm.L'][1] - .95; lo = J['Abdomen'][1] + .12; top = J['UpperArm.L'][1] + .28
    body = ring(S, np.linspace(lo, pit, 6), 28, .16, 0); inner = body[0] * [.94, 1, .94] + [0, .02, body[0][:, 2].mean() * .06]; lip = body[-1] * [.93, 1, .93] + [0, -.02, body[-1][:, 2].mean() * .07]
    P, T = [], []; n = 0
    def add(G, flip=False):
        nonlocal n
        P.append(G.reshape(-1, 3)); T.append(grid(G, n, flip)); n += G.shape[0] * G.shape[1]
    add(np.concatenate([inner[None], body, lip[None]]))
    def high(x, y, side):                            # front or back of the chest at x, y
        m = (np.abs(S[:, 0] - x) < .30) & (np.abs(S[:, 1] - y) < .30); return (S[m, 2] * side).max() + .16 if m.any() else np.nan
    tops = {}
    for side in 1, -1:
        rows = []
        for f in np.linspace(0, 1, 6):
            y = pit - .12 + (top - pit + .12) * f; w = arm * (1.02 - .22 * f ** .7); xs = np.linspace(-w, w, 11); rows.append([[x, y, high(x, y, side)] for x in xs])
        G = np.array(rows); G[..., 2] = np.where(np.isnan(G[..., 2]), np.nanmedian(G[..., 2]), G[..., 2])
        for _ in range(2): G[:, 1:-1, 2] = np.maximum(G[:, 1:-1, 2], (G[:, :-2, 2] + G[:, 2:, 2]) / 2)
        G[1:-1, :, 2] = (G[:-2, :, 2] + 2 * G[1:-1, :, 2] + G[2:, :, 2]) / 4 + .03
        dip = np.clip(1 - np.abs(G[-1, :, 0]) / (arm * .55), 0, 1) ** .5; G[-1, :, 1] -= dip * (.55 if side == 1 else .12); G[-2, :, 1] = np.minimum(G[-2, :, 1], G[-1, :, 1] - .12)
        G[..., 2] *= side; back = G * [.99, 1, 1]; back[..., 2] -= side * .16
        add(G, side == -1); edge = np.concatenate([G[:, 0], G[-1, 1:], G[::-1, -1][1:]]); under = np.concatenate([back[:, 0], back[-1, 1:], back[::-1, -1][1:]]); add(np.stack([edge, under]), side == 1); tops[side] = G[-1]
    for s in slice(0, 4), slice(7, 11):              # shoulder straps
        a, b = tops[1][s], tops[-1][s]; m = []
        for k in range(len(a)):
            q = S[(np.abs(S[:, 0] - a[k][0]) < .25) & (S[:, 1] > pit)]; m.append([a[k][0], np.clip(q[:, 1].max() if len(q) else top, top, top + .30) + .08, (a[k][2] + b[k][2]) / 2])
        m = np.array(m); add(np.stack([a, (a + m) / 2 + [0, .16, .0], m, (b + m) / 2 + [0, .16, 0], b]), False)
    p, t = np.concatenate(P), np.concatenate(T); f = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); mid = p[t].mean(1)[:, 2] - (S[:, 2].max() + S[:, 2].min()) / 2; back = mid < 0
    core = np.nonzero(human.weights[:13380, [BONES.index(x) for x in ('Torso', 'Abdomen', 'Hips')]].sum(1) > .75)[0]; ids = core[cKDTree(v[core]).query(p, 6)[1]]; wt = W[ids].mean(1)
    keep = [BONES.index(x) for x in ('Torso', 'Abdomen', 'Hips', 'Shoulder.L', 'Shoulder.R')]; wt2 = np.zeros_like(wt); wt2[:, keep] = wt[:, keep]; wt = wt2 / wt2.sum(1, keepdims=True)
    wide = np.abs(p[:, 0]).max(); hi, bot = p[:, 1].max(), p[:, 1].min(); u = p[:, 0] / wide * .24; h = (p[:, 1] - bot) / (hi - bot) * .98 + .01
    vt = np.concatenate([np.stack([.25 + u, h], 1), np.stack([.75 - u, h], 1)]); tex = t + np.where(back, len(p), 0)[:, None]
    im = cloth(1024, 512, (24, 28, 40), 5); d = ImageDraw.Draw(im); edge, seam, light = (54, 60, 78), (40, 45, 60), (226, 230, 236)
    for y in 300, 330, 360, 390, 420, 450: d.line([(20, y), (492, y)], fill=seam, width=3); d.line([(532, y), (1004, y)], fill=seam, width=3)
    d.line([(256, 60), (256, 512)], fill=(10, 11, 17), width=5)
    for a, b in (100, 205), (307, 412): d.rounded_rectangle([a, 345, b, 450], 8, fill=(30, 34, 48), outline=edge, width=3); d.rounded_rectangle([a, 345, b, 378], 6, fill=(37, 42, 58), outline=edge, width=2)
    d.rounded_rectangle([288, 222, 398, 262], 5, fill=(12, 14, 22), outline=edge, width=2); d.text((343, 242), 'POLICE', font=font(24), fill=light, anchor='mm')
    star(d, 168, 238, 31, (208, 212, 220), (70, 80, 112))
    d.rounded_rectangle([628, 205, 908, 285], 8, fill=(12, 14, 22), outline=edge, width=3); d.text((768, 245), 'POLICE', font=font(62), fill=light, anchor='mm')
    parts = [Part('vest', p, t, tex, vt, wt, as_image(im), 620, 1.35)]
    # belt with holster, radio and pouches
    y = J['Hips'][1] + .62; B = ring(S, [y - .2, y - .19, y + .19, y + .2], 24, .10, 0); B[0] = B[1] * [.95, 1, .95]; B[3] = B[2] * [.95, 1, .95]; p = B.reshape(-1, 3); t = grid(B); bx, bz, mz = p[:, 0].max(), p[:, 2].max(), p[:, 2].mean()
    P, T, w = [p], [t], [rigid(len(p), 'Hips')]; n = len(p)
    def box(c, s, bone='Hips'):
        nonlocal n
        q = np.array([[a, b, e] for a in (-1, 1) for b in (-1, 1) for e in (-1, 1)]) * np.array(s) / 2 + c
        for a, b, e, g in (0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3):
            P.append(q[[a, b, e, g]]); T.append(np.array([[0, 1, 2], [0, 2, 3]]) + n); w.append(rigid(4, bone)); n += 4
    box([-bx + .04, y - .36, mz - .45], [.16, .84, .42]); box([bx + .04, y - .05, mz + .1], [.24, .62, .42]); box([bx * .62, y, bz * .86], [.5, .42, .25]); box([-bx * .58, y, bz * .88], [.42, .36, .22])
    P, T, w = np.concatenate(P), np.concatenate(T), np.concatenate(w); im = cloth(64, 64, (15, 15, 18), 4)
    parts.append(Part('belt', P, T, T, np.stack([P[:, 0] * .03 + .5, P[:, 1] * .03 % 1 * 0 + .5 + P[:, 2] * .03], 1), w, as_image(im), 260, .5)); parts[-1].whole = True
    return parts


MAKE = {'cap': cap, 'vest': vest}
