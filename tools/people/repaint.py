"""Cleans the picture of a generated figure: seams first, then the face straight from the reference photo."""
import cv2
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components


def raster(xy, tri, size, values, depth=None):
    """Fills triangles. xy: pixel positions per vertex; values: n x k. Returns the interpolated values and a mask (nearest wins, larger depth is nearer)."""
    w, h = size; out = np.zeros((h, w, values.shape[1]), np.float32); near = np.full((h, w), -np.inf, np.float32)
    p = xy[tri]; lo = np.maximum(np.floor(p.min(1)).astype(int), 0); hi = np.minimum(np.ceil(p.max(1)).astype(int) + 1, [w, h])
    for t, (a, b, c) in enumerate(p):
        x0, y0 = lo[t]; x1, y1 = hi[t]; area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if x1 <= x0 or y1 <= y0 or abs(area) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
        v = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / area; u = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / area; k = np.stack([1 - u - v, v, u], -1)
        inside = k.min(-1) > -1e-4; z = k @ depth[tri[t]] if depth is not None else np.zeros_like(X); inside &= z > near[y0:y1, x0:x1]
        near[y0:y1, x0:x1][inside] = z[inside]; out[y0:y1, x0:x1][inside] = (k @ values[tri[t]])[inside]
    return out, np.isfinite(near), near


def seams(image, uv, tri, rim=4):
    """The outer rim of every chart takes the colour from further inside; the generator leaves a light fringe there."""
    h, w = image.shape[:2]; _, on, _ = raster(uv * [w, h], tri, (w, h), np.zeros((len(uv), 1)))
    d = cv2.distanceTransform(on.astype(np.uint8), cv2.DIST_L2, 5); core = d > rim
    thin = on & (cv2.dilate(core.astype(np.uint8), np.ones((4 * rim + 1,) * 2)) == 0); core |= thin
    _, lab = cv2.distanceTransformWithLabels((~core).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    at = np.zeros((lab.max() + 1, 2), int); ys, xs = np.nonzero(core); at[lab[ys, xs]] = np.stack([ys, xs], 1); src = at[lab]
    return image[src[..., 0], src[..., 1]]


def face(image, photo, pos, nrm, uv, tri, head, joint, bare, debug=None, stands=None):
    """head: triangles of head and neck; joint: where the head turns; bare: triangles that may show skin. Lays the photo's face over the texture where the skin looks at the camera."""
    h, w = image.shape[:2]; H, W = photo.shape[:2]
    back = cv2.GaussianBlur(photo, (0, 0), 3); edge = np.median(np.concatenate([back[:, :40], back[:, -40:]], 1), 1)[:, None]
    fig = (np.abs(back - edge).max(-1) > .09); fig[int(H * .62):, :] = False
    _, lab, stat, _ = cv2.connectedComponentsWithStats(fig.astype(np.uint8)); fig = lab == 1 + stat[1:, 4].argmax()
    rows = np.nonzero(fig.sum(1) > 12)[0]; top = rows[0]
    x = np.nonzero(fig[top + 20:top + 160].any(0))[0]; cx = (x[0] + x[-1]) / 2
    whole = (np.abs(back - edge).max(-1) > .16); rows = np.nonzero(whole[:, int(cx) - 260:int(cx) + 260].sum(1) > 16)[0]; bottom = rows[-1]
    if stands:   # an uneven backdrop: told where the person is, cut out by colour
        cx, top, bottom = stands[0] * W, int(stands[1] * H), int(stands[2] * H); small = cv2.resize((photo * 255).astype(np.uint8), (W // 4, H // 4), interpolation=cv2.INTER_AREA); m = np.full(small.shape[:2], cv2.GC_BGD, np.uint8)
        c, t, u = int(cx / 4), top // 4, (bottom - top) // 4; m[t:t + u // 3, max(c - u // 5, 0):c + u // 5] = cv2.GC_PR_BGD; m[t + 3:t + u // 7, c - u // 24:c + u // 24] = cv2.GC_FGD; m[t + u // 6:t + u // 3, c - u // 12:c + u // 12] = cv2.GC_FGD
        cv2.grabCut(small, m, None, np.zeros((1, 65)), np.zeros((1, 65)), 5, cv2.GC_INIT_WITH_MASK); fig = cv2.resize((m & 1).astype(np.uint8), (W, H)) > 0
    tall = np.ptp(pos[:, 1]); scale = (bottom - top) / tall; hv = np.unique(tri[head]); hx = pos[hv][pos[hv, 1] > pos[:, 1].max() - .22, 0]
    P = np.stack([(pos[:, 0] - (hx.min() + hx.max()) / 2) * scale + cx, (pos[:, 1].max() - pos[:, 1]) * scale + top], 1)
    # register a picture of the model with the photo
    y0, y1 = int(top - 25), int(top + .34 * scale); x0, x1 = int(cx - .19 * scale), int(cx + .19 * scale); crop = photo[y0:y1, x0:x1]
    view, on, z = raster(P - [x0, y0], tri[head], (x1 - x0, y1 - y0), np.concatenate([uv, nrm], 1), pos[:, 2])
    look = cv2.remap(image, (view[..., 0] * w - .5).astype(np.float32), (view[..., 1] * h - .5).astype(np.float32), cv2.INTER_LINEAR)
    g = lambda a: cv2.GaussianBlur(np.sqrt(np.clip(cv2.cvtColor(a.astype(np.float32), cv2.COLOR_RGB2GRAY), 0, 1)), (0, 0), 1.5)   # the root brings out dark faces
    inner = cv2.erode((on & (view[..., 4] > .3)).astype(np.uint8), np.ones((5, 5)))
    # hair can hide where the head begins, so size and place are searched first, then refined
    row, col = np.indices(inner.shape); jy, jx = (pos[:, 1].max() - joint[1]) * scale + top - y0, inner.shape[1] / 2
    inner = inner * ((row > jy - .15 * scale) & (row < jy + .035 * scale) & (np.abs(col - jx) < .078 * scale)).astype(np.uint8)
    ys, xs = np.nonzero(inner); ya, yb, xa, xb = ys.min(), ys.max(), xs.min(), xs.max(); best = (-9,)
    for k in np.arange(.86, 1.2, .02):
        size = (int((xb - xa) * k), int((yb - ya) * k)); t = cv2.resize(g(look)[ya:yb, xa:xb], size); mask = cv2.resize(inner[ya:yb, xa:xb], size, interpolation=cv2.INTER_NEAREST).astype(np.float32)
        r = np.nan_to_num(cv2.matchTemplate(g(crop), t, cv2.TM_CCOEFF_NORMED, mask=mask), posinf=-9, neginf=-9)
        dy, dx = np.indices(r.shape); r = r - 4 * (((dx + size[0] / 2 - (xa + xb) / 2) / scale) ** 2 + ((dy + size[1] / 2 - (ya + yb) / 2) / scale) ** 2) * 10; _, v, _, (mx, my) = cv2.minMaxLoc(r)
        if v > best[0]: best = (v, k, mx, my)
    _, k, mx, my = best; M = np.array([[k, 0, mx - k * xa], [0, k, my - k * ya]], np.float32)
    ok = best[0] > .3
    # paint, texel by texel
    m, drawn, _ = raster(uv * [w, h], tri[head], (w, h), np.concatenate([P - [x0, y0], nrm[:, 2:], pos[:, 2:]], 1))
    q = np.stack([M[0, 0] * m[..., 0] + M[0, 1] * m[..., 1] + M[0, 2], M[1, 0] * m[..., 0] + M[1, 1] * m[..., 1] + M[1, 2]], -1).astype(np.float32) - .5
    seen = cv2.remap(np.where(on, z, -9).astype(np.float32), m[..., 0] - .5, m[..., 1] - .5, cv2.INTER_NEAREST) < m[..., 3] + .02
    # past the outline of the face the photo shows the wall: there its nearest skin or hair goes on
    body = fig[y0:y1, x0:x1]; body = (np.maximum.accumulate(body, 1) & np.maximum.accumulate(body[:, ::-1], 1)[:, ::-1]).astype(np.uint8)
    inside = cv2.erode(cv2.morphologyEx(body, cv2.MORPH_OPEN, np.ones((9, 9))), np.ones((9, 13))) > 0; crop = unlit(crop, inside, row, jy, scale)
    wide = crop[spread(inside)]; k = cv2.GaussianBlur((~inside).astype(np.float32), (0, 0), 4)[..., None]
    new = cv2.remap((crop * (1 - k) + cv2.GaussianBlur(wide, (0, 0), 6) * k).astype(np.float32), q[..., 0], q[..., 1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    # judged in the picture, not per triangle: single ones that look away, in the folds of nose and eyes, are closed over
    front = cv2.GaussianBlur(cv2.morphologyEx(np.where(on, view[..., 4], 0).astype(np.float32), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31))), (0, 0), 4)
    s = np.clip((cv2.remap(front, m[..., 0] - .5, m[..., 1] - .5, cv2.INTER_LINEAR) - .12) / .28, 0, 1) * (m[..., 2] > -.35); a = (s * s * (3 - 2 * s)) * seen * drawn
    # The photo is right about the skin, the generator makes it paler: hands and neck follow the face.
    new = np.clip(new, 0, 1) * 1.12; mid = drawn & (a > .9) & (np.abs(m[..., 0] - inner.shape[1] / 2) < .06 * scale) & (m[..., 1] > jy - .1 * scale) & (m[..., 1] < jy)
    skin = np.median(image[mid], 0); tone = np.clip(np.median(new[mid], 0) / np.maximum(skin, .02), .5, 1.4); hue = lambda c: c / np.maximum(c.sum(-1, keepdims=True), .05)
    like = np.exp(-(np.abs(hue(image) - hue(skin)).sum(-1) / .09) ** 2) * np.clip(image.sum(-1) / skin.sum() * 3 - 1, 0, 1)
    print(f'  face registered {best[0]:.2f} at size {best[1]:.2f}, skin {np.round(tone, 2)}{"" if ok else ": LEFT ALONE"}')
    if debug: cv2.imwrite(debug, (np.concatenate([look, cv2.warpAffine(crop.astype(np.float32), M, crop.shape[1::-1], flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP), crop], 1)[..., ::-1] * 255).astype(np.uint8))
    if not ok: return image
    soft = lambda x: cv2.GaussianBlur(x.astype(np.float32), (0, 0), 1.5)
    _, near, _ = raster(uv * [w, h], tri[bare], (w, h), np.zeros((len(uv), 1))); image = image * (1 + (tone - 1) * cv2.GaussianBlur((like * near).astype(np.float32), (0, 0), 1)[..., None])
    a = (soft(a * drawn) / np.maximum(soft(drawn), 1e-3) * drawn)[..., None]
    out = seams(np.clip(image * (1 - a) + new * a, 0, 1), uv, tri, 1)
    # the margin round every piece takes the nearest colour inside it, or the old paint would show along the joins
    _, on, _ = raster(uv * [w, h], tri, (w, h), np.zeros((len(uv), 1))); return out[spread(cv2.erode(on.astype(np.uint8), np.ones((3, 3))) > 0)]


def unlit(crop, inside, row, jy, scale):
    """The studio's pale edge light on cheeks and temples goes; the city has its own lamps."""
    level = (row > jy - .14 * scale) & (row < jy - .03 * scale) & inside; mid = np.abs(np.indices(row.shape)[1] - row.shape[1] / 2) < .05 * scale
    top = np.nonzero(inside.any(1))[0][0]; hair = np.median(crop[top + 8:top + 40][inside[top + 8:top + 40]], 0); sat = lambda c: 1 - c.min(-1) / np.maximum(c.max(-1), .05)
    skin = np.median(crop[level & mid], 0); light = lambda c: c @ np.array([.3, .59, .11], c.dtype)
    if light(hair) > .4 and sat(hair) < .3: return crop            # white hair looks just like it
    pale = np.clip((light(crop) / light(skin) - .75) / .3, 0, 1) * np.clip((.8 - sat(crop) / sat(skin)) / .25, 0, 1) * level * ~(np.abs(np.indices(row.shape)[1] - row.shape[1] / 2) < .045 * scale)
    w = cv2.GaussianBlur(pale.astype(np.float32), (0, 0), 3)[..., None]
    return crop * (1 - w) + skin * np.clip(light(crop) / light(skin), .6, 1.05)[..., None] * w


def spread(on):
    """Index (rows, columns) of the nearest texel that is on."""
    _, near = cv2.distanceTransformWithLabels((~on).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); ys, xs = np.nonzero(on)
    at = np.zeros((near.max() + 1, 2), int); at[near[ys, xs]] = np.stack([ys, xs], 1); q = at[near]; return q[..., 0], q[..., 1]


def pieces(uv, tri):
    """Label per triangle: which connected piece of the layout it is in."""
    _, same = np.unique(np.round(uv, 6), axis=0, return_inverse=True); q = same.ravel()[tri]; n = q.max() + 1
    g = coo_matrix((np.ones(len(q) * 2), (np.concatenate([q[:, 0], q[:, 1]]), np.concatenate([q[:, 1], q[:, 2]]))), (n, n))
    return connected_components(g, directed=False)[1][q[:, 0]]


def relay(image, pos, nrm, uv, tri, lab, size, focus, pad=5):
    """Packs the generator's pieces anew with even detail, the head larger than life. Returns per label (source vertex, new uv, triangles), and the picture."""
    p = pos[tri]; area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1); u = uv[tri]; e, f = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]; flat = np.abs(e[:, 0] * f[:, 1] - e[:, 1] * f[:, 0])
    part = pieces(uv, tri) * 2 + lab; names, part = np.unique(part, return_inverse=True); jobs = []
    for i in range(len(names)):
        t = tri[part == i]; v, t = np.unique(t, return_inverse=True); l = names[i] % 2
        k = np.sqrt(area[part == i].sum() / max(flat[part == i].sum(), 1e-9)) * (focus if l else 1); q = (uv[v] - uv[v].min(0)) * k   # now in metres
        box = cv2.minAreaRect(q.astype(np.float32)); r = np.radians(-box[2]); R = np.array([[np.cos(r), -np.sin(r)], [np.sin(r), np.cos(r)]]); q = q @ R.T; q -= q.min(0)
        if np.ptp(q[:, 0]) < np.ptp(q[:, 1]): q = q[:, ::-1] * [1, -1]; q -= q.min(0)
        jobs.append((l, v, t.reshape(-1, 3), q))
    # shapes on a coarse grid, biggest first, each at the first free place from the top
    cell = 4
    def place(per):
        full = np.zeros((size // cell, size // cell), np.float32); spots = [None] * len(jobs)
        for i in sorted(range(len(jobs)), key=lambda i: -np.prod(np.ptp(jobs[i][3], axis=0))):
            _, _, t, q = jobs[i]; w, h = (np.ceil((np.ptp(q, axis=0) * per + 2 * pad) / cell).astype(int) + 1); best = None
            if max(w, h) > full.shape[0]: return None
            for turned in 0, 1:
                x = q if not turned else q[:, ::-1] * [1, -1] - [0, (q[:, ::-1] * [1, -1])[:, 1].min()]; W, H = (w, h) if not turned else (h, w)
                m = np.zeros((H, W), np.uint8)
                for f in np.round((x[t] * per + pad) / cell * 16 - 8).astype(np.int32): cv2.fillConvexPoly(m, f, 1, shift=4)
                m = cv2.dilate(m, np.ones((3, 3), np.uint8)).astype(np.float32)
                hit = cv2.matchTemplate(full, m, cv2.TM_CCORR); ys, xs = np.nonzero(hit < .5)
                if len(ys) and (best is None or ys[0] + H < best[0]): best = (ys[0] + H, ys[0], xs[0], m, x)
            if best is None: return None
            _, y, x0, m, x = best; full[y:y + m.shape[0], x0:x0 + m.shape[1]] += m; spots[i] = (x * per + pad + np.array([x0, y]) * cell) / size
        return spots
    lo, hi = 60, 700; spots = place(lo)
    for _ in range(7):
        per = (lo + hi) / 2; s = place(per); lo, hi, spots = (per, hi, s) if s else (lo, per, spots)
    k = sorted(set(lab), reverse=True); laid = []
    for l in k:
        mine = [i for i, j in enumerate(jobs) if j[0] == l]; at = np.cumsum([0] + [len(jobs[i][1]) for i in mine])
        laid.append((np.concatenate([jobs[i][1] for i in mine]), np.concatenate([spots[i] for i in mine]), np.concatenate([jobs[i][2] + o for i, o in zip(mine, at)])))
    out = np.zeros((size * 2, size * 2, 3), np.float32); on = np.zeros(out.shape[:2], bool); parts = []; h, w = image.shape[:2]
    for i, (src, new, t) in enumerate(laid):
        m, hit, _ = raster(new * size * 2, t, (size * 2, size * 2), uv[src])
        out[hit] = cv2.remap(image, (m[..., 0] * w - .5).astype(np.float32), (m[..., 1] * h - .5).astype(np.float32), cv2.INTER_LINEAR)[..., :3][hit]; on |= hit; parts.append((k[i], src, new, t))
    q = spread(on)
    print(f'  {len(jobs)} pieces, {on.mean():.0%} of the picture used, {lo:.0f} texels a metre')
    return parts, cv2.resize(out[q], (size, size), interpolation=cv2.INTER_AREA)
