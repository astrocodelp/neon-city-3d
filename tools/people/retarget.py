"""Puts the clips on a skeleton of other proportions.

The bind pose carries the difference between the old T-pose and the new A-pose, so a bone hanging down has the
orientation it had in the old rig and code that turns bones in their own axes works as before. Standing, walking
and running are drawn here; of the old clips only the hang of the arms, and the length of the run, are left.
Legs are solved for the path of the feet, which cover WALK_CLIP_SPEED and RUN_CLIP_SPEED metres a second.
"""
import numpy as np
from body import BONES, PARENT, rotation
from clips import arc, mat, quat

HIP, HEEL = .81, .02   # metres above the ground in the old rig: a clip gets longer with the legs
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


INNER = np.array([0, 0, -1.])   # the palm side of a hand in the axes of its bone: it faced the ground in the old T-pose


def unit(v): return v / np.linalg.norm(v, axis=-1, keepdims=True)


def turn(R, frm, to): return np.stack([arc(a, b) @ r for r, a, b in zip(R, frm, to)])


def about(axis, angles): return np.stack([rotation(axis, a) for a in np.atleast_1d(angles)])


def hands(W, R0, s, knuckle, middle):
    """Fingers bent to the palm by so many radians (whatever bend the mesh was made with), the thumb lying along."""
    side = R0['Palm' + s] @ INNER; along = R0['Palm' + s] @ [0, 1, 0]; axis = unit(np.cross(along, side)); hold = W['Palm' + s] @ R0['Palm' + s].T
    bent = {b: np.arctan2(d @ side, d @ along) for b in ('MiddleHand', 'Fingers') for d in [R0[b + s] @ [0, 1, 0]]}
    W['MiddleHand' + s] = hold @ rotation(axis, knuckle - bent['MiddleHand']) @ R0['MiddleHand' + s]; W['Fingers' + s] = hold @ rotation(axis, knuckle + middle - bent['Fingers']) @ R0['Fingers' + s]
    lay = hold @ rotation(axis, .15); W['Thumb1' + s] = lay @ R0['Thumb1' + s]; W['Thumb2' + s] = lay @ rotation(axis, .2) @ R0['Thumb2' + s]


def arm(W, s, up, low, face, wrist=.07):
    """Points upper arm and forearm along up and low (n x 3), the palm to `face`; the forearm takes half of that twist."""
    n = len(up); up, low = unit(up), unit(low); y = np.array([0, 1, 0]); W['UpperArm' + s] = turn(W['UpperArm' + s], W['UpperArm' + s] @ y, up)
    fore = turn(W['LowerArm' + s], W['LowerArm' + s] @ y, low); hand = turn(W['Palm' + s], W['Palm' + s] @ y, unit(low + wrist * face)); axis = hand @ y
    now = hand @ INNER; to = np.broadcast_to(face, (n, 3)); to = to - (to * axis).sum(1)[:, None] * axis; a = np.arctan2((np.cross(now, to) * axis).sum(1), (now * to).sum(1))
    W['Palm' + s] = np.stack([rotation(k, x) @ r for k, x, r in zip(axis, a, hand)]); W['LowerArm' + s] = np.stack([rotation(k, x / 2) @ r for k, x, r in zip(low, a, fore)])


def stand(idle, J, R0, sole, lean=1, n=33, time=8.0):
    """Standing at ease: the weight on one leg (lean 1: the left), hip out over it, shoulders tilted the other way,
    the free knee soft and its foot turned out. Two breaths, one slow shift of weight and a look around a cycle."""
    leg = J['UpperLeg.L'][1] - sole; wide = J['UpperLeg.L'][0]; t = np.linspace(0, 1, n); X, Y, Z = np.eye(3); wave = lambda k, at=0: np.sin(2 * np.pi * (k * t - at)); one = np.ones(n)
    W = {b: np.repeat(mat(np.array(idle['r'][b][0]))[None], n, 0) for b in BONES[1:]}; breath, sway = wave(2), wave(1, .1); pelvis = np.zeros((n, 3))
    pelvis[:, 0] = lean * (.040 + .007 * sway); pelvis[:, 1] = J['Hips'][1] - .004 + .0015 * breath; pelvis[:, 2] = J['Hips'][2] - J['UpperLeg.L'][2] + .004 * wave(1, .35)
    hip = about(Y, lean * (-.07 + .012 * sway)) @ about(Z, lean * (.065 + .010 * sway))
    for b in 'Body', 'Hips': W[b] = hip @ R0[b]
    W['Abdomen'] = about(Y, -.03 * lean * one) @ about(Z, lean * (.012 + .003 * sway)) @ about(X, .02 - .006 * breath) @ R0['Abdomen']
    chest = about(Y, lean * (.035 - .014 * sway)) @ about(Z, lean * (-.036 - .008 * sway)) @ about(X, .015 - .014 * breath); W['Torso'] = chest @ R0['Torso']
    look = .085 * wave(1, .3) + .045 * wave(2, .62) + .02 * wave(3, .1)
    W['Neck'] = about(Y, look * .45) @ about(Z, lean * (.004 + .004 * sway)) @ about(X, .05 - .006 * breath) @ R0['Neck']
    W['Head'] = about(Y, look) @ about(Z, lean * (.030 + .010 * wave(1, .55))) @ about(X, .015 + .016 * wave(1, .7) + .008 * wave(3, .4)) @ R0['Head']; ankle, poles = {}, {}
    for s, side in ('.L', 1), ('.R', -1):
        held = side == lean; out = side * (.13 if held else .34); W['Foot' + s] = np.repeat((rotation(Y, out) @ R0['Foot' + s])[None], n, 0)
        ankle[s] = np.outer(one, [lean * .040 + side * wide * .62 if held else side * (wide + .035), sole, .02 if held else .10]); poles[s] = np.outer(one, [np.sin(out), 0, np.cos(out)])
        W['Shoulder' + s] = chest @ about(Z, side * (-DROP + .018 * breath)) @ R0['Shoulder' + s]; swing = .012 * wave(1, .2 if held else .45)
        arm(W, s, np.stack([side * (.15 if held else .19) * one, -one, -.03 + swing + (0 if held else .05)], 1), np.stack([side * (.02 if held else .05) * one, -one, (.16 if held else .27) + swing * 1.6], 1), np.array([-side, 0, -.35]))
        hands(W, R0, s, *((.34, .52) if held else (.28, .44)))
    return {'time': time, 'W': W, 'pelvis': pelvis, 'ankle': ankle, 'poles': poles}


def sprint(old, J, R0, sole, speed=5.4, lead=.63, share=.24, n=29):
    """The run, upright: the foot lands under a bent knee, the heel folds up behind, the arms swing from the shoulder
    with bent elbows. lead: when the left foot lands, as in the old clip (RUN_PHASE counts on it); share: of the cycle on the ground."""
    leg = J['UpperLeg.L'][1] - sole; time = old['time'] * leg / (HIP - HEEL) * .94; step = speed * time; t = np.linspace(0, 1, n); tau = 2 * np.pi; X, Y, Z = np.eye(3); one = np.ones(n)
    wave = lambda k, at: np.cos(tau * k * (t - lead - at)); W = {}; pelvis = np.zeros((n, 3))
    pelvis[:, 0] = .010 * wave(1, share / 2); pelvis[:, 1] = J['Hips'][1] - .055 * leg - .030 * leg * wave(2, share / 2 + .02); pelvis[:, 2] = J['Hips'][2] - J['UpperLeg.L'][2]
    turnY, list_ = -.13 * wave(1, -.04), .04 * wave(1, share / 2); base = about(Y, turnY) @ about(Z, list_) @ about(X, .07 * one)
    for b in 'Body', 'Hips': W[b] = base @ R0[b]
    W['Abdomen'] = about(Y, turnY * .2) @ about(X, .10 * one) @ R0['Abdomen']; chest = about(Y, -turnY * 1.1) @ about(Z, -list_ * .4) @ about(X, .13 + .015 * wave(2, .1)); W['Torso'] = chest @ R0['Torso']
    W['Neck'] = about(Y, -turnY * .3) @ about(X, .10 * one) @ R0['Neck']; W['Head'] = about(X, .03 + .012 * wave(2, .3)) @ R0['Head']; ankle = {}; ball = .155 * leg / .9
    front = .42 * share * step; ground = lambda f: front - .035 - step * f                                    # heel of the foot lying flat
    def held(f, pit):                                                                                          # the ankle while the ball is on the ground
        r = ball - .035; return np.array([sole * np.cos(pit) + r * np.sin(pit), ground(f) + ball - r * np.cos(pit) + sole * np.sin(pit)])
    tilts = [0, .10, .17, share, .36, .50, .66, .82, .94, 1], [0, 0, .28, .92, 1.45, 1.25, .55, .02, -.06, 0]
    land = held(0, 0)                                                                                          # the foot is already on its way back when it lands
    path = np.array([[share, *held(share, .92)], [.36, .50 * leg, -.50 * leg], [.50, .58 * leg, -.20 * leg], [.66, .44 * leg, .24 * leg], [.82, sole + .17 * leg, .47 * leg], [.93, sole + .07 * leg, land[1] + .11], [1, *land]])
    slope = np.gradient(path[:, 1:], path[:, 0], axis=0); slope[0] = (held(share, .92) - held(share - .01, .82)) / .01; slope[-1] = [-.8 * leg, -step]
    for s, side in ('.L', 1), ('.R', -1):
        f = (t - lead - (0 if side == 1 else .5)) % 1; pitch = np.interp(f, *tilts); out = np.zeros((n, 3)); out[:, 0] = J['UpperLeg' + s][0] * .5 + side * .02
        for i in range(n):
            if f[i] <= share: out[i, 1:] = held(f[i], pitch[i]); continue
            k = min(np.searchsorted(path[:, 0], f[i], 'right') - 1, len(path) - 2); h = path[k + 1, 0] - path[k, 0]; u = (f[i] - path[k, 0]) / h
            out[i, 1:] = path[k, 1:] * (2 * u ** 3 - 3 * u * u + 1) + slope[k] * h * (u ** 3 - 2 * u * u + u) + path[k + 1, 1:] * (3 * u * u - 2 * u ** 3) + slope[k + 1] * h * (u ** 3 - u * u)
        ankle[s] = out; W['Foot' + s] = about(Y, side * .06 * one) @ about(X, pitch) @ R0['Foot' + s]; W['Shoulder' + s] = chest @ about(Z, side * -DROP * one) @ R0['Shoulder' + s]
        ahead = -np.cos(tau * (f - .02)); lift = -.20 + .68 * ahead; bend = lift + 1.50 + .22 * ahead            # the arm comes forward with the other leg
        for b in 'UpperArm', 'LowerArm', 'Palm', 'UpperLeg', 'LowerLeg': W[b + s] = np.repeat(R0[b + s][None], n, 0)
        frame = lambda v: (chest @ v[..., None])[..., 0]; arm(W, s, frame(np.stack([side * .20 * one, -np.cos(lift), np.sin(lift)], 1)), frame(np.stack([-side * (.14 + .16 * ahead), -np.cos(bend), np.sin(bend)], 1)), np.array([-side, -.25, 0]))
        hands(W, R0, s, .75, 1.0)
    return {'time': time, 'W': W, 'pelvis': pelvis, 'ankle': ankle}


def stroll(idle, J, R0, sole, speed=2.05, lead=.225, n=25):
    """The walk. The old one was a crouched creep, so this one is drawn from how people walk: heel strike,
    flat foot, push off from the ball, swing, with the pelvis highest over the standing leg. The standing
    foot moves back at exactly `speed`, and the left heel lands at the same share of the cycle as before
    (the run clip and RUN_PHASE count on it)."""
    leg = J['UpperLeg.L'][1] - sole; stride = 1.62 * leg; strike = -.36 * min(1, .09 / sole); t = np.linspace(0, 1, n); tau = 2 * np.pi; X, Y, Z = np.eye(3)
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
        f = phase[s]; pitch = np.interp(f, [0, .04, .10, .34, .46, .60, .68, .80, .92, 1], [strike, strike * .72, 0, .03, .30, .92, .85, .12, strike * .94, strike])   # + is toes down; thick soles and heels land flatter
        flat = lambda q: stride * (.30 - q) - .015                                  # heel of the foot lying flat
        toe = about(Y, np.full(n, side * .10)); foot = toe @ about(X, pitch); z = flat(f); out = np.zeros((n, 3))
        ankleOf = lambda pit, q: (np.array([0, sole * np.cos(pit) - .035 * np.sin(pit), flat(q) + sole * np.sin(pit) + .035 * np.cos(pit)]) if pit <= 0 else
                                  np.array([0, (heelToBall - .035) * np.sin(pit) + sole * np.cos(pit), flat(q) + heelToBall - (heelToBall - .035) * np.cos(pit) + sole * np.sin(pit)]))
        end, start = ankleOf(.92, .60), ankleOf(strike, 1.0) + [0, 0, stride]; e = 1e-3
        v0 = (ankleOf(.92, .60) - ankleOf(.92, .60 - e)) / e + [0, .55 * leg, .1]; v1 = np.array([0, -.35 * leg, -stride * .55])
        for i in range(n):
            if f[i] <= .60: out[i] = ankleOf(pitch[i], f[i])
            else:
                u = (f[i] - .60) / .40; a, b, c, d = 2 * u ** 3 - 3 * u * u + 1, u ** 3 - 2 * u * u + u, 3 * u * u - 2 * u ** 3, u ** 3 - u * u
                out[i] = end * a + v0 * .4 * b + start * c + v1 * .4 * d
        out[:, 0] = J['UpperLeg' + s][0] * .62 + side * .035; ankle[s] = out; W['Foot' + s] = foot @ R0['Foot' + s]
        # arms swing against the legs; the elbow bends as the arm comes forward
        swing = np.cos(tau * (f - .5 - .03)); lift = -.03 - .36 * swing; W['Shoulder' + s] = chest @ about(Z, -side * DROP) @ R0['Shoulder' + s]
        one = np.ones(n); arm(W, s, np.stack([side * .13 * one, -one, 0 * one], 1), np.stack([side * .03 * one, -one, .10 * one], 1), np.array([-side, 0, -.35])); rest = {b: W[b + s][0] for b in ('UpperArm', 'LowerArm', 'Palm')}
        up = about(Y, -turnY * .75) @ about(X, lift); low = up @ about(X, -.16 - .16 * (1 + swing))
        W['UpperArm' + s] = up @ about(X, np.full(n, .10)) @ rest['UpperArm']
        for b in list(rest)[1:]: W[b + s] = low @ rest[b]
        hands(W, R0, s, .36, .55)
    return {'time': stride / speed, 'W': W, 'pelvis': pelvis, 'ankle': ankle}


def clip(c, J, R0, sole, tuck, wide, stride=None):
    """{'time', rotations {bone: n x 4}, hips n x 3} for one clip. sole: height of the ankle over the ground. stride: the
    walk, for which c is the idle clip. c may hold 'lean' (1 or -1): the leg a person rests on. tuck and wide shaped the
    sampled clips; the drawn ones do not need them, callers still pass them."""
    still = np.ptp(np.array(c['p']['Foot.L'])[:, 2]) < .1
    d = stroll(c, J, R0, sole) if stride else stand(c, J, R0, sole, c.get('lean', 1)) if still else sprint(c, J, R0, sole)
    return solve(d['time'], d['W'], d['pelvis'], d['ankle'], J, R0, d.get('poles'))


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
