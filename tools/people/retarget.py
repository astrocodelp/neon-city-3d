"""Puts the sampled clips on a skeleton of other proportions.

Every bone keeps the world orientation it has in the old rig, so code that turns bones in their own
axes works as before; the bind pose carries the difference between the old T-pose and the new A-pose.
Legs are solved for the scaled path of the heels, and a clip gets longer with the legs, so the feet still
cover WALK_CLIP_SPEED and RUN_CLIP_SPEED metres a second.
"""
import numpy as np
from body import BONES, PARENT, rotation
from clips import arc, mat, quat

HIP, HEEL = .81, .02   # metres above the ground in the old rig
DROP = .17             # the collar bones sink when the arms hang (radians)
AIMED = {'UpperArm': 'LowerArm', 'LowerArm': 'Palm', 'Palm': 'MiddleHand', 'MiddleHand': 'Fingers', 'UpperLeg': 'LowerLeg', 'LowerLeg': 'Foot', 'Thumb1': 'Thumb2'}


def bind(J, T, clips):
    """World bind rotation of every bone. J, T: joint heads and tails in metres."""
    R = {'Bone': np.eye(3)}
    for b in BONES[1:]:
        old = mat(clips['bind'][b]); base, s = (b[:-2], b[-2:]) if b[-2:] in ('.L', '.R') else (b, '')
        tip = J.get(AIMED[base] + s) if base in AIMED else T.get(b) if base in ('Fingers', 'Thumb2') else None
        R[b] = old if tip is None else arc(tip - J[b], old @ [0, 1, 0]).T @ old
    return R


def unit(v): return v / np.linalg.norm(v, axis=-1, keepdims=True)


def turn(R, frm, to): return np.stack([arc(a, b) @ r for r, a, b in zip(R, frm, to)])


def about(axis, angles): return np.stack([rotation(axis, a) for a in np.atleast_1d(angles)])


def stroll(idle, J, R0, sole, speed=2.05, lead=.225, n=25):
    """The walk. The old one was a crouched creep, so this one is drawn from how people walk: heel strike,
    flat foot, push off from the ball, swing, with the pelvis highest over the standing leg. The standing
    foot moves back at exactly `speed`, and the left heel lands at the same share of the cycle as before
    (the run clip and RUN_PHASE count on it)."""
    leg = J['UpperLeg.L'][1] - sole; stride = 1.62 * leg; t = np.linspace(0, 1, n); tau = 2 * np.pi; X, Y, Z = np.eye(3)
    W = {b: np.repeat(mat(np.array(idle['r'][b][0]))[None], n, 0) for b in BONES[1:]}; phase = {'.L': (t - lead) % 1, '.R': (t - lead - .5) % 1}
    pelvis = np.zeros((n, 3)); wave = lambda k, at: np.cos(tau * k * (t - lead - at))
    pelvis[:, 0] = .018 * wave(1, .30); pelvis[:, 1] = J['Hips'][1] - .035 * leg + .018 * leg * wave(2, .30); pelvis[:, 2] = J['Hips'][2] - J['UpperLeg.L'][2] + .006 * wave(2, .1)
    turnY, list_ = -.09 * wave(1, .02), .05 * wave(1, .22)
    base = about(Y, turnY) @ about(Z, list_)
    for b in 'Body', 'Hips': W[b] = base @ R0[b]
    W['Abdomen'] = about(Y, turnY * .2) @ about(Z, list_ * .1) @ about(X, np.full(n, .03)) @ R0['Abdomen']; chest = about(Y, -turnY * .75) @ about(Z, -list_ * .35) @ about(X, np.full(n, .05)); W['Torso'] = chest @ R0['Torso']
    W['Neck'] = about(X, np.full(n, .06)) @ R0['Neck']; W['Head'] = about(X, .01 + .012 * wave(2, .4)) @ R0['Head']
    ankle, heelToBall = {}, .155 * leg / .9
    for s, side in ('.L', 1), ('.R', -1):
        f = phase[s]; pitch = np.interp(f, [0, .04, .10, .34, .46, .60, .68, .80, .92, 1], [-.36, -.26, 0, .03, .30, .92, .85, .12, -.34, -.36])   # + is toes down
        flat = lambda q: stride * (.30 - q) - .015                                  # heel of the foot lying flat
        toe = about(Y, np.full(n, side * .10)); foot = toe @ about(X, pitch); z = flat(f); out = np.zeros((n, 3))
        ankleOf = lambda pit, q: (np.array([0, sole * np.cos(pit) - .035 * np.sin(pit), flat(q) + sole * np.sin(pit) + .035 * np.cos(pit)]) if pit <= 0 else
                                  np.array([0, (heelToBall - .035) * np.sin(pit) + sole * np.cos(pit), flat(q) + heelToBall - (heelToBall - .035) * np.cos(pit) + sole * np.sin(pit)]))
        end, start = ankleOf(.92, .60), ankleOf(-.36, 1.0) + [0, 0, stride]; e = 1e-3
        v0 = (ankleOf(.92, .60) - ankleOf(.92, .60 - e)) / e + [0, .55 * leg, .1]; v1 = np.array([0, -.35 * leg, -stride * .55])
        for i in range(n):
            if f[i] <= .60: out[i] = ankleOf(pitch[i], f[i])
            else:
                u = (f[i] - .60) / .40; a, b, c, d = 2 * u ** 3 - 3 * u * u + 1, u ** 3 - 2 * u * u + u, 3 * u * u - 2 * u ** 3, u ** 3 - u * u
                out[i] = end * a + v0 * .4 * b + start * c + v1 * .4 * d
        out[:, 0] = J['UpperLeg' + s][0] * .62 + side * .035; ankle[s] = out; W['Foot' + s] = foot @ R0['Foot' + s]
        # arms swing against the legs; the elbow bends as the arm comes forward
        swing = np.cos(tau * (f - .5 - .03)); lift = -.03 - .36 * swing; W['Shoulder' + s] = chest @ about(Z, -side * DROP) @ R0['Shoulder' + s]
        rest = {b: W[b + s][0] for b in ('UpperArm', 'LowerArm', 'Palm', 'MiddleHand', 'Fingers', 'Thumb1', 'Thumb2')}
        up = about(Y, -turnY * .75) @ about(X, lift); low = up @ about(X, -.16 - .16 * (1 + swing))
        W['UpperArm' + s] = up @ about(X, np.full(n, .10)) @ rest['UpperArm']
        for b in list(rest)[1:]: W[b + s] = low @ rest[b]
    return {'time': stride / speed, 'W': W, 'pelvis': pelvis, 'ankle': ankle}


def clip(c, J, R0, sole, tuck, wide, stride=None):
    """{'time', rotations {bone: n x 4}, hips n x 3} for one clip. sole: height of the ankle over the ground."""
    if stride: c = {**stroll(c, J, R0, sole), 'drawn': True}; return solve(c['time'], c['W'], c['pelvis'], c['ankle'], J, R0, None)
    n = len(c['p']['Body']); W = {b: mat(np.array(c['r'][b])) for b in BONES[1:]}
    for s, side in ('.L', 1), ('.R', -1):          # real shoulders are narrower than the old barrel chests
        a = W['UpperArm' + s] @ np.array([0, 1, 0]); d = a.copy(); d[:, 0] = a[:, 0] * tuck + side * .035
        W['UpperArm' + s] = turn(W['UpperArm' + s], unit(a), unit(d))
        W['Shoulder' + s] = about(np.array([0, 0, 1.]), -side * DROP) @ W['Shoulder' + s]
    hip = J['UpperLeg.L'][1]; k = (hip - sole) / (HIP - HEEL)
    up = np.array(c['p']['Body']); hipsOld = {s: np.array(c['p']['UpperLeg' + s]) for s in ('.L', '.R')}
    centre = (hipsOld['.L'] + hipsOld['.R']) / 2
    # Pelvis: the old path, scaled, from the new standing height.
    pelvis = np.zeros((n, 3)); pelvis[:, 0] = (centre[:, 0] - centre[:, 0].mean()) * k * .7; pelvis[:, 1] = J['Hips'][1] + (centre[:, 1] - HIP) * k; pelvis[:, 2] = (centre[:, 2] - centre[:, 2].mean()) * k + J['Hips'][2] - J['UpperLeg.L'][2]
    ankle = {}
    for s in '.L', '.R':
        heel = np.array(c['p']['Foot' + s]) - [centre[:, 0].mean(), 0, centre[:, 2].mean()]
        # feet below the hips, not as wide apart as the old thick legs needed
        flat = heel * k; flat[:, 0] = J['UpperLeg' + s][0] * wide
        flat[:, 1] = np.maximum(0, (heel[:, 1] - HEEL) * k)
        lift = W['Foot' + s] @ R0['Foot' + s].T
        ankle[s] = flat + lift @ np.array([0, sole, .035])
        # toes must not go through the ground when the heel is up
        toe = flat + lift @ np.array([0, 0, .035 + .17]); ankle[s][:, 1] += np.maximum(0, -toe[:, 1] - .0)
    poles = {s: np.array(c['p']['LowerLeg' + s]) - hipsOld[s] for s in ('.L', '.R')}
    return solve(c['time'] * k, W, pelvis, ankle, J, R0, poles)


def solve(time, W, pelvis, ankle, J, R0, poles):
    """Legs from hip to ankle, then everything relative to its parent."""
    n = len(pelvis); deform = W['Hips'] @ R0['Hips'].T
    off = {s: J['UpperLeg' + s] - J['Hips'] for s in ('.L', '.R')}
    lens = {s: (np.linalg.norm(J['LowerLeg' + s] - J['UpperLeg' + s]), np.linalg.norm(J['Foot' + s] - J['LowerLeg' + s])) for s in ('.L', '.R')}
    for _ in range(4):                               # lower the pelvis where a leg would not reach
        for s in '.L', '.R':
            h = pelvis + deform @ off[s]; d = ankle[s] - h; reach = sum(lens[s]) * .998
            flatd = np.minimum(np.hypot(d[:, 0], d[:, 2]), reach * .98); high = np.sqrt(reach ** 2 - flatd ** 2)
            pelvis[:, 1] -= np.maximum(0, -d[:, 1] - high)
    k3 = np.array([.25, .5, .25]); loop = np.concatenate([pelvis[-2:-1], pelvis, pelvis[1:2]])
    pelvis = np.minimum(pelvis, np.stack([np.convolve(loop[:, i], k3, 'valid') for i in range(3)], 1) + [9, 0, 9])
    for s in '.L', '.R':
        h = pelvis + deform @ off[s]; a, b = lens[s]; d = ankle[s] - h; L = np.linalg.norm(d, axis=1); l = np.clip(L, abs(a - b) + .01, (a + b) * .9995); u = d / L[:, None]
        pole = poles[s] if poles else np.array([[.08 if s == '.L' else -.08, 0, 1.0]]); pole = pole - (pole * u).sum(1)[:, None] * u + np.array([0, 0, .06])
        pole = unit(pole - (pole * u).sum(1)[:, None] * u)
        x = (a * a - b * b + l * l) / (2 * l); y = np.sqrt(np.maximum(0, a * a - x * x)); knee = u * x[:, None] + pole * y[:, None]
        for name, to in ('UpperLeg' + s, unit(knee)), ('LowerLeg' + s, unit(u * l[:, None] - knee)):
            W[name] = turn(W[name], W[name] @ np.array([0, 1, 0]), to)
    W['Bone'] = np.repeat(np.eye(3)[None], n, 0); local = {}
    for b in BONES[1:]:
        r = W[PARENT[b]].transpose(0, 2, 1) @ W[b]
        if np.abs(r - r[0]).max() < 2e-3: r = r[:1]
        local[b] = quat(r)
    # Body carries the pelvis; its joint and that of the hips are the same point.
    return {'time': time, 'r': local, 'hips': pelvis, 'n': n}


def locals_of(J, R0):
    """Rest translation and rotation of every bone in its parent."""
    t, r = {}, {}
    for b in BONES:
        p = PARENT[b]
        t[b] = J[b] if p is None else R0[p].T @ (J[b] - J[p])
        r[b] = quat(R0[b] if p is None else R0[p].T @ R0[b])
    return t, r
