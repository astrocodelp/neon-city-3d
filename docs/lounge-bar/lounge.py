"""Two-story lounge bar: procedural Blender scene, rendered with Cycles.

  pip install bpy pillow scipy
  python lounge.py --view hero --width 3840 --samples 256 --out hero.png
Views: hero, plan (ceiling hidden, orthographic), mezz, stage, dj, bar. Units are metres; +Y is the back wall.
"""
import argparse, math, random, sys
import bpy
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument('--view', default='hero')
ap.add_argument('--width', type=int, default=1280)
ap.add_argument('--samples', type=int, default=48)
ap.add_argument('--out', default='out.png')
ap.add_argument('--blend')
ap.add_argument('--crop', help='x0,x1,y0,y1 as fractions from the bottom left, for detail checks')
A = ap.parse_args()
random.seed(7)

W, D, H = 20.0, 16.2, 8.2          # room width, back wall, ceiling
FRONT = -13.0                      # room continues behind the camera
MZ, MY, MX = 3.8, 11.2, 10.2       # mezzanine floor level, front edge, left edge
SX0, SX1 = 18.3, 19.85             # stair, along the right wall
BX0, BX1 = 0.55, 9.95              # bar extent (about half the width)
pi = math.pi

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
COL = S.collection

# ------------------------------------------------------------------ materials
MATS = {}
def mat(name, build):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(build(nt, m), out.inputs['Surface'])
        MATS[name] = m
    return MATS[name]

def N(nt, kind, **inp):
    n = nt.nodes.new(kind)
    for k, v in inp.items():
        n.inputs[k.replace('_', ' ')].default_value = v
    return n

def bsdf(nt, color, rough, metal=0.0, **kw):
    b = N(nt, 'ShaderNodeBsdfPrincipled')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    for k, v in kw.items():
        b.inputs[k].default_value = v
    return b

def plain(name, color, rough=.5, metal=0.0, bump=0, bscale=200, **kw):
    def f(nt, m):
        b = bsdf(nt, color, rough, metal, **kw)
        if bump:
            tc = N(nt, 'ShaderNodeTexCoord')
            n = N(nt, 'ShaderNodeTexNoise', Scale=bscale, Detail=3.0)
            nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
            bp = N(nt, 'ShaderNodeBump', Strength=bump, Distance=.002)
            nt.links.new(n.outputs['Fac'], bp.inputs['Height'])
            nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
        return b.outputs[0]
    return mat(name, f)

def emit(name, color, strength):
    return mat(name, lambda nt, m: N(nt, 'ShaderNodeEmission', Color=(*color, 1), Strength=strength).outputs[0])

def ramp(nt, src, stops):
    r = nt.nodes.new('ShaderNodeValToRGB')
    e = r.color_ramp.elements
    while len(e) < len(stops):
        e.new(.5)
    for el, (p, c) in zip(e, stops):
        el.position = p
        el.color = (*c, 1) if len(c) == 3 else c
    nt.links.new(src, r.inputs[0])
    return r

def marble(name, base, vein, scale=1.0, tile=0, rough=.12):
    def f(nt, m):
        g = N(nt, 'ShaderNodeNewGeometry')
        mp = N(nt, 'ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (scale, scale * .55, scale)
        mp.inputs['Rotation'].default_value = (.3, .2, .6)
        nt.links.new(g.outputs['Position'], mp.inputs['Vector'])
        def veins(sc, w, dist):
            n = N(nt, 'ShaderNodeTexNoise', Scale=sc, Detail=7.0, Roughness=.55, Distortion=dist)
            nt.links.new(mp.outputs[0], n.inputs['Vector'])
            return ramp(nt, n.outputs['Fac'], [(.5 - w, (0, 0, 0)), (.5, (1, 1, 1)), (.5 + w, (0, 0, 0))]).outputs[0]
        a, b2 = veins(.7, .0055, .7), veins(1.9, .0045, .5)
        n = N(nt, 'ShaderNodeTexNoise', Scale=.9, Detail=2.0)
        nt.links.new(mp.outputs[0], n.inputs['Vector'])
        mask = ramp(nt, n.outputs['Fac'], [(.42, (0, 0, 0)), (.66, (1, 1, 1))])
        def math_(op, x, y):
            k = nt.nodes.new('ShaderNodeMath'); k.operation = op
            for i, v in enumerate((x, y)):
                if isinstance(v, (int, float)): k.inputs[i].default_value = v
                else: nt.links.new(v, k.inputs[i])
            return k.outputs[0]
        fac = math_('MULTIPLY', math_('ADD', a, math_('MULTIPLY', b2, .45)), math_('ADD', math_('MULTIPLY', mask.outputs[0], .8), .08))
        mix = nt.nodes.new('ShaderNodeMixRGB')
        mix.inputs[1].default_value = (*base, 1); mix.inputs[2].default_value = (*vein, 1)
        nt.links.new(fac, mix.inputs[0])
        b = bsdf(nt, base, rough)
        col = mix.outputs[0]
        if tile:
            br = N(nt, 'ShaderNodeTexBrick', Scale=1.0, Mortar_Size=.0035)
            br.offset = 0
            br.inputs['Brick Width'].default_value = tile
            br.inputs['Row Height'].default_value = tile
            br.inputs['Color1'].default_value = br.inputs['Color2'].default_value = (1, 1, 1, 1)
            br.inputs['Mortar'].default_value = (.15, .15, .15, 1)
            nt.links.new(g.outputs['Position'], br.inputs['Vector'])
            mu = nt.nodes.new('ShaderNodeMixRGB'); mu.blend_type = 'MULTIPLY'; mu.inputs[0].default_value = 1
            nt.links.new(col, mu.inputs[1]); nt.links.new(br.outputs['Color'], mu.inputs[2])
            col = mu.outputs[0]
        nt.links.new(col, b.inputs['Base Color'])
        rn = N(nt, 'ShaderNodeTexNoise', Scale=3.0, Detail=5.0)
        nt.links.new(g.outputs['Position'], rn.inputs['Vector'])
        rr = ramp(nt, rn.outputs['Fac'], [(.3, (rough * .75,) * 3), (.75, (rough * 1.6,) * 3)])
        nt.links.new(rr.outputs[0], b.inputs['Roughness'])
        return b.outputs[0]
    return mat(name, f)

def wood(name, dark, light, stretch, rough=.38):
    def f(nt, m):
        g = N(nt, 'ShaderNodeNewGeometry')
        mp = N(nt, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch
        nt.links.new(g.outputs['Position'], mp.inputs['Vector'])
        n = N(nt, 'ShaderNodeTexNoise', Scale=1.0, Detail=8.0, Roughness=.65, Distortion=.6)
        nt.links.new(mp.outputs[0], n.inputs['Vector'])
        r = ramp(nt, n.outputs['Fac'], [(.3, dark), (.72, light)])
        b = bsdf(nt, dark, rough)
        nt.links.new(r.outputs[0], b.inputs['Base Color'])
        return b.outputs[0]
    return mat(name, f)

def pane(nt, m, k=1.0):
    t = N(nt, 'ShaderNodeBsdfTransparent', Color=(.93, .97, .96, 1))
    g = N(nt, 'ShaderNodeBsdfGlossy', Roughness=.015)
    fr = N(nt, 'ShaderNodeFresnel', IOR=1.5)
    mx = nt.nodes.new('ShaderNodeMixShader')
    mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = k
    nt.links.new(fr.outputs[0], mu.inputs[0]); nt.links.new(mu.outputs[0], mx.inputs[0]); nt.links.new(t.outputs[0], mx.inputs[1]); nt.links.new(g.outputs[0], mx.inputs[2])
    return mx.outputs[0]

FLOOR = marble('floor', (.010, .010, .012), (.24, .22, .20), 1.15, tile=1.25, rough=.11)
MARB = marble('nero', (.012, .011, .012), (.60, .50, .38), 1.7, rough=.10)
DANCE = plain('dance', (.006, .006, .008), .07)
WOOD = wood('walnut', (.036, .017, .009), (.145, .068, .034), (9, 9, .9))
WOODH = wood('walnutH', (.036, .017, .009), (.135, .064, .032), (.8, 9, 9))
DECK = wood('deck', (.060, .028, .013), (.20, .090, .040), (.9, 8, 8), .24)
GOLD = plain('gold', (.78, .50, .22), .27, 1.0)
BLACK = plain('blackmetal', (.012, .012, .013), .35, .8)
MATTE = plain('matte', (.010, .010, .011), .75)
CEIL = plain('ceil', (.012, .011, .012), .8)
PLASTIC = plain('plastic', (.018, .018, .020), .42)
PIANO = plain('piano', (.004, .004, .005), .05, 0, **{'Coat Weight': 1.0})
CHROME = plain('chrome', (.75, .75, .77), .12, 1.0)
IVORY = plain('ivory', (.7, .66, .58), .3)
def velvet(n, c): return plain(n, c, .75, 0, .25, 350, **{'Sheen Weight': .7, 'Sheen Roughness': .35, 'Sheen Tint': (*[min(1, x * 5 + .1) for x in c], 1)})
EMER = velvet('emerald', (.005, .066, .050))
BURG = velvet('burgundy', (.120, .007, .020))
COGN = velvet('cognac', (.190, .072, .024))
CHAR = velvet('charcoal', (.060, .050, .052))
CURT = velvet('curtain', (.135, .006, .020))
GLASS = mat('pane', pane)
GLASS_AR = mat('pane_ar', lambda nt, m: pane(nt, m, .06))      # stair: anti-reflective, avoids mirrored furniture
CLEAR = mat('clear', lambda nt, m: N(nt, 'ShaderNodeBsdfGlass', Roughness=.0, IOR=1.45).outputs[0])
WARM = (1.0, .56, .22)
MAG, VIO, CYA = (1.0, .03, .38), (.30, .05, 1.0), (.02, .38, 1.0)
E_WARM = emit('e_warm', WARM, 5)
E_SOFT = emit('e_soft', WARM, 2.2)
E_LAMP = emit('e_lamp', (1, .62, .30), 6)
E_MAG, E_VIO, E_CYA = emit('e_mag', MAG, 3.5), emit('e_vio', VIO, 4.5), emit('e_cya', CYA, 3)
RGB = [E_MAG, E_VIO, E_CYA]

def rgbflow(nt, m):
    """Colour-chasing pixel strip: hue travels with position."""
    g = N(nt, 'ShaderNodeNewGeometry')
    dot = nt.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = (.055, .045, .06)
    nt.links.new(g.outputs['Position'], dot.inputs[0])
    fr = nt.nodes.new('ShaderNodeMath'); fr.operation = 'PINGPONG'; fr.inputs[1].default_value = .5
    nt.links.new(dot.outputs['Value'], fr.inputs[0])
    r = ramp(nt, fr.outputs[0], [(0, MAG), (.25, VIO), (.5, CYA)])
    e = N(nt, 'ShaderNodeEmission', Strength=2.3)
    nt.links.new(r.outputs[0], e.inputs['Color'])
    return e.outputs[0]
FLOW = mat('rgbflow', rgbflow)

# ------------------------------------------------------------------ geometry
M = Matrix.Identity(4)
class at:
    """Local frame: with at(x, y, z, rotation_z): ..."""
    def __init__(s, x=0, y=0, z=0, r=0): s.m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(r, 4, 'Z')
    def __enter__(s):
        global M
        s.old = M; M = M @ s.m
    def __exit__(s, *a):
        global M
        M = s.old

def put(data, m=None, material=None, smooth=False):
    o = bpy.data.objects.new(data.name, data)
    COL.objects.link(o)
    o.matrix_world = M @ (m or Matrix.Identity(4))
    if material: data.materials.append(material)
    if smooth and hasattr(data, 'polygons'):
        data.polygons.foreach_set('use_smooth', [True] * len(data.polygons))
    return o

def mesh(name, v, f, material, m=None, smooth=False):
    d = bpy.data.meshes.new(name); d.from_pydata(v, [], f); d.update()
    return put(d, m, material, smooth)

BF = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
def bverts(c, s):
    x, y, z = c; a, b, h = s[0] / 2, s[1] / 2, s[2] / 2
    return [(x-a, y-b, z-h), (x+a, y-b, z-h), (x+a, y+b, z-h), (x-a, y+b, z-h),
            (x-a, y-b, z+h), (x+a, y-b, z+h), (x+a, y+b, z+h), (x-a, y+b, z+h)]

def boxes(name, items, material, bevel=0):
    v, f = [], []
    for c, s in items:
        k = len(v); v += bverts(c, s); f += [tuple(i + k for i in q) for q in BF]
    o = mesh(name, v, f, material)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'ANGLE'
        o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
        b.harden_normals = True
    return o

def box(c, s, material, bevel=0, rot=None):
    if rot is None: return boxes('box', [(c, s)], material, bevel)
    o = boxes('box', [((0, 0, 0), s)], material, bevel)
    o.matrix_world = M @ Matrix.Translation(c) @ rot
    return o

def span(x0, x1, y0, y1, z0, z1, material, bevel=0):
    return box(((x0+x1)/2, (y0+y1)/2, (z0+z1)/2), (x1-x0, y1-y0, z1-z0), material, bevel)

def lathe_data(name, prof, seg=32):
    v, f = [], []
    n = len(prof)
    for i in range(seg):
        a = 2 * pi * i / seg
        v += [(r * math.cos(a), r * math.sin(a), z) for r, z in prof]
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            f.append((i*n+k, j*n+k, j*n+k+1, i*n+k+1))
    d = bpy.data.meshes.new(name); d.from_pydata(v, [], f)
    d.validate(); d.update()
    return d

def soften(o, ang=.7):
    d = o.data
    d.polygons.foreach_set('use_smooth', [True] * len(d.polygons))
    d.set_sharp_from_angle(angle=ang)
    return o

def lathe(prof, c, material, seg=40, rot=None):
    m = Matrix.Translation(c)
    if rot: m = m @ rot
    return soften(put(lathe_data('lathe', prof, seg), m, material))

def cyl(c, r, h, material, seg=40, rot=None, r2=None):
    """Upright cylinder with its base at c."""
    return lathe([(0, 0), (r, 0), (r if r2 is None else r2, h), (0, h)], c, material, seg, rot)

def disc(c, r, h, material, e=.01, seg=64):
    return lathe([(0, 0), (r-e, 0), (r, e), (r, h-e), (r-e, h), (0, h)], c, material, seg)

def tube(pts, r, material, closed=False, res=4):
    cu = bpy.data.curves.new('tube', 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts): p.co = (*q, 1)
    sp.use_cyclic_u = closed; sp.use_smooth = True
    return put(cu, None, material)

def circle(r, z=0, n=96, a0=0, a1=2*pi, cx=0, cy=0):
    k = n if abs(a1 - a0 - 2*pi) < 1e-6 else n - 1
    return [(cx + r*math.cos(a0+(a1-a0)*i/k), cy + r*math.sin(a0+(a1-a0)*i/k), z) for i in range(n)]

def rot_to(v):
    return Vector(v).normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()

def light(kind, c, target, power, color, size=.1, size_y=None, angle=60, blend=.6, spread=None):
    d = bpy.data.lights.new('L', kind); d.energy = power; d.color = color
    if kind == 'SPOT': d.spot_size = math.radians(angle); d.spot_blend = blend; d.shadow_soft_size = size
    elif kind == 'AREA':
        d.size = size
        if size_y: d.shape = 'RECTANGLE'; d.size_y = size_y
        if spread: d.spread = math.radians(spread)
    else: d.shadow_soft_size = size
    o = bpy.data.objects.new('L', d); COL.objects.link(o)
    p = M @ Vector(c); t = M @ Vector(target)
    o.matrix_world = Matrix.Translation(p) @ (t - p).normalized().to_track_quat('-Z', 'Y').to_matrix().to_4x4()
    o.visible_camera = False
    if kind == 'AREA': o.visible_glossy = False
    return o

def beam(c, target, color, r0=.05, r1=.55, strength=.10):
    """Haze shaft, only visible to the camera."""
    p, t = M @ Vector(c), M @ Vector(target); L = (t - p).length
    def f(nt, m):
        tc = N(nt, 'ShaderNodeTexCoord'); sx = N(nt, 'ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Generated'], sx.inputs[0])
        r = ramp(nt, sx.outputs['Z'], [(0, (1, 1, 1)), (.25, (.42,)*3), (1, (0, 0, 0))])
        lw = N(nt, 'ShaderNodeLayerWeight', Blend=.5)
        inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1
        nt.links.new(lw.outputs['Facing'], inv.inputs[1])
        pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = 2.2
        nt.links.new(inv.outputs[0], pw.inputs[0])
        mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'
        nt.links.new(r.outputs[0], mu.inputs[0]); nt.links.new(pw.outputs[0], mu.inputs[1])
        mu2 = nt.nodes.new('ShaderNodeMath'); mu2.operation = 'MULTIPLY'; mu2.inputs[1].default_value = strength
        nt.links.new(mu.outputs[0], mu2.inputs[0])
        e = N(nt, 'ShaderNodeEmission', Color=(*color, 1)); nt.links.new(mu2.outputs[0], e.inputs['Strength'])
        ad = nt.nodes.new('ShaderNodeAddShader')
        nt.links.new(e.outputs[0], ad.inputs[0]); nt.links.new(N(nt, 'ShaderNodeBsdfTransparent').outputs[0], ad.inputs[1])
        return ad.outputs[0]
    key = 'beam%s%.3f' % (color, strength)
    d = bpy.data.meshes.new('beam'); n = 40; v = []; fs = []
    for i in range(n):
        a = 2*pi*i/n; v += [(r0*math.cos(a), r0*math.sin(a), 0), (r1*math.cos(a), r1*math.sin(a), L)]
        j = (i+1) % n; fs.append((2*i, 2*j, 2*j+1, 2*i+1))
    d.from_pydata(v, [], fs)
    o = put(d, None, mat(key, f), True)
    o.matrix_world = Matrix.Translation(p) @ rot_to(t - p)
    for k in ('diffuse', 'glossy', 'transmission', 'shadow', 'volume_scatter'): setattr(o, 'visible_' + k, False)

# ------------------------------------------------------------------ furniture
COUNT = {'ground': 0, 'mezzanine': 0}

def pill(r, h):
    return [(0, 0), (r*.7, .01), (r, r*.45), (r, h-r)] + [(r*math.cos(a), h-r+r*math.sin(a)) for a in (.35, .7, 1.05, 1.35)] + [(0, h)]

PILLS = {}
def channels(path, r, h, material, z=0):
    """Vertical channel-tufted upholstery along a path."""
    seg = [0]
    for a, b in zip(path, path[1:]): seg.append(seg[-1] + math.dist(a, b))
    n = max(2, round(seg[-1] / (r * 1.62)))
    key = (round(r, 3), round(h, 3), material.name)
    if key not in PILLS:
        d = lathe_data('pill', pill(r, h), 18); d.materials.append(material)
        d.polygons.foreach_set('use_smooth', [True]*len(d.polygons)); PILLS[key] = d
    for i in range(n + 1):
        s = seg[-1] * i / n
        k = max(j for j in range(len(seg) - 1) if seg[j] <= s + 1e-9)
        t = (s - seg[k]) / (seg[k+1] - seg[k])
        p = [path[k][q] + (path[k+1][q] - path[k][q]) * t for q in (0, 1)]
        put(PILLS[key], Matrix.Translation((*p, z)))

def cushion(r, h, c, material, seg=48, e=None):
    e = e or h * .45
    prof = [(0, 0), (r-e*.5, 0), (r, e*.6), (r, h-e)] + [(r-e+e*math.cos(a), h-e+e*math.sin(a)) for a in (.4, .8, 1.2)] + [(r-e, h), (r*.5, h+.012), (0, h+.016)]
    return lathe(prof, c, material, seg)

def barrel_chair(x, y, r, material, z=0):
    """Tub chair; faces local -Y."""
    with at(x, y, z, r):
        disc((0, 0, 0), .27, .025, GOLD); cyl((0, 0, .02), .035, .17, GOLD, 20)
        disc((0, 0, .17), .31, .06, BLACK)
        cushion(.35, .24, (0, 0, .22), material)
        channels([p[:2] for p in circle(.345, 0, 40, -.12*pi, 1.12*pi)], .058, .56, material, .20)
        tube(circle(.385, .24, 60, -.12*pi, 1.12*pi), .009, GOLD)

def loveseat(x, y, r, material, w=1.45, z=0):
    """Two-seater; faces local -Y."""
    with at(x, y, z, r):
        a = w / 2
        for sx in (-1, 1):
            for sy in (-.24, .26): cyl((sx*(a-.12), sy, 0), .014, .17, GOLD, 12)
        box((0, .02, .20), (w-.06, .70, .06), BLACK, .02)
        for sx in (-1, 1): box((sx*w*.235, -.03, .335), (w*.465, .64, .21), material, .06)
        c = .2; p = [(-a, -.30), (-a, .36-c)] + [(-a+c-c*math.cos(t), .36-c+c*math.sin(t)) for t in (.4, .8, 1.2)] + [(-a+c, .36)]
        channels(p + [(-q[0], q[1]) for q in reversed(p)], .062, .60, material, .20)

def pouf(x, y, material, z=0):
    with at(x, y, z):
        disc((0, 0, 0), .20, .04, GOLD); cushion(.23, .36, (0, 0, .04), material, e=.055)

def banquette(x, y, r, material, rad=1.15):
    """Curved booth; opens to local -Y."""
    with at(x, y, 0, r):
        a0, a1 = -.10*pi, 1.10*pi
        inner, outer, v, f = rad-.56, rad, [], []
        n = 60
        prof = [(outer, .12), (outer, .40), (outer-.05, .45), (inner+.09, .46), (inner+.02, .43), (inner, .37), (inner+.03, .12)]
        for i in range(n+1):
            a = a0+(a1-a0)*i/n; v += [(q*math.cos(a), q*math.sin(a), z) for q, z in prof]
        k = len(prof)
        for i in range(n):
            for j in range(k): f.append((i*k+j, i*k+(j+1) % k, (i+1)*k+(j+1) % k, (i+1)*k+j))
        f += [tuple(range(k)), tuple(n*k+j for j in reversed(range(k)))]
        soften(mesh('booth', v, f, material))
        channels([p[:2] for p in circle(rad, 0, 60, a0, a1)], .068, .96, material, .08)
        tube(circle(inner+.05, .07, 60, a0, a1), .018, E_SOFT)
        tube(circle(rad+.075, .16, 60, a0, a1), .012, GOLD)

def table(x, y, level, r=.42, h=.70, z=0):
    COUNT[level] += 1
    with at(x, y, z, random.random()*6):
        lathe([(0, 0), (r*.62, 0), (r*.62, .012), (r*.5, .03), (.05, .07), (.032, .2), (.032, h-.16), (.06, h-.06), (r*.55, h-.03), (0, h-.03)], (0, 0, 0), GOLD, 48)
        disc((0, 0, h-.03), r, .032, MARB, .006, 72)
        lathe([(r, 0), (r+.007, .002), (r+.007, .026), (r, .028)], (0, 0, h-.028), GOLD, 72)
        # cordless lamp
        disc((0, 0, h), .05, .012, GOLD); cyl((0, 0, h), .007, .20, GOLD, 12)
        lathe([(.035, .06), (.078, 0)], (0, 0, h+.19), E_LAMP, 32)
        lathe([(0, 0), (.038, 0)], (0, 0, h+.252), GOLD, 32)
        light('POINT', (0, 0, h+.16), (0, 0, 0), 2.2, WARM, .03)
        for a in (.5, 2.4, 4.4):
            glass_cup(r*.62*math.cos(a), r*.62*math.sin(a), h+.002)

AMBER = plain('amber', (.75, .24, .03), .05, 0, **{'Transmission Weight': 1.0, 'IOR': 1.33})
_cup = _liq = None
def glass_cup(x, y, z):
    global _cup, _liq
    if not _cup:
        _cup = lathe_data('cup', [(0, 0), (.034, 0), (.040, .09), (.0375, .09), (.032, .012), (0, .012)], 24); _cup.materials.append(CLEAR)
        _liq = lathe_data('liq', [(0, .013), (.031, .013), (.0345, .045), (0, .045)], 24); _liq.materials.append(AMBER)
        for d in (_cup, _liq): d.polygons.foreach_set('use_smooth', [True]*len(d.polygons)); d.set_sharp_from_angle(angle=.7)
    m = Matrix.Translation((x, y, z)); put(_cup, m); put(_liq, m)

def stool(x, y, material):
    with at(x, y, 0, random.uniform(-.15, .15)):
        lathe([(0, 0), (.22, 0), (.22, .012), (.06, .035), (.026, .06), (.026, .70), (.12, .74), (0, .74)], (0, 0, 0), GOLD, 36)
        tube(circle(.17, .28), .011, GOLD); tube([(-.17, 0, .28), (.17, 0, .28)], .008, GOLD)
        cushion(.205, .10, (0, 0, .74), material)
        channels([p[:2] for p in circle(.20, 0, 30, 1.08*pi, 1.92*pi)], .036, .30, material, .80)

# ------------------------------------------------------------------ shell
span(0, W, FRONT, D, -.3, 0, FLOOR)
ROOF = []
ROOF.append(span(0, W, FRONT, D, H, H+.2, CEIL))
span(-.2, 0, FRONT, D+.2, -.3, H+.2, MATTE); span(W, W+.2, FRONT, D+.2, -.3, H+.2, MATTE)
span(0, W, D, D+.2, -.3, H+.2, MATTE); ROOF.append(span(0, W, FRONT-.2, FRONT, -.3, H+.2, MATTE))

# ceiling: walnut acoustic baffles with colour-flow LED lines between them
n = 26
ROOF.append(boxes('baffles', [((W/2, -4 + i*.78, H-.15), (W-.5, .07, .30)) for i in range(n)], WOODH))
for y in (-.49, 3.41, 9.65, 13.55): ROOF.append(boxes('ceilLED', [((W/2, y, H-.035), (W-1.2, .05, .02))], FLOW))

def side_wall(x, sgn, y0, y1, zlo=.35, zhi=H-.35):
    """Acoustic treatment: walnut slats alternating with padded panels, RGB reveals between."""
    n = round((y1 - y0) / 1.75); w = (y1 - y0) / n
    slats, pads, leds, trims = [], [], [], []
    for i in range(n):
        a, b = y0 + i*w + .06, y0 + (i+1)*w - .06
        if i % 2 == 0:
            k = int((b-a)/.085)
            slats += [((x+sgn*.05, a+(j+.5)*(b-a)/k, (zlo+zhi)/2), (.07, .045, zhi-zlo)) for j in range(k)]
        else:
            rows = 11; hh = (zhi-zlo)/rows
            for r in range(rows):
                for c in (0, 1): pads.append(((x+sgn*.05, a+(c+.5)*(b-a)/2, zlo+(r+.5)*hh), (.09, (b-a)/2-.012, hh-.012)))
        leds.append(((x+sgn*.02, y0+i*w, (zlo+zhi)/2), (.02, .028, zhi-zlo)))
        trims += [((x+sgn*.05, y0+i*w+d, (zlo+zhi)/2), (.10, .012, zhi-zlo)) for d in (-.045, .045)]
    boxes('slats', slats, WOOD); boxes('pads', pads, CHAR, .035); boxes('leds', leds, FLOW); boxes('trims', trims, GOLD)
    box((x+sgn*.05, (y0+y1)/2, .16), (.10, y1-y0, .32), MARB); box((x+sgn*.06, (y0+y1)/2, .335), (.12, y1-y0, .015), GOLD)
side_wall(0, 1, -3.5, 12.25)
side_wall(W, -1, -3.5, 14.0)

# dance floor with gold inlay and LED perimeter
CX, CY = 8.95, 6.6
disc((CX, CY, 0), 3.35, .012, DANCE, .002, 128)
lathe([(3.35, 0), (3.35, .014), (3.41, .014), (3.41, 0)], (CX, CY, 0), GOLD, 160)
lathe([(3.41, 0), (3.41, .011), (3.44, .011), (3.44, 0)], (CX, CY, 0), FLOW, 160)
for r in (1.1, 2.2): lathe([(r, 0), (r, .0135), (r+.018, .0135), (r+.018, 0)], (CX, CY, 0), GOLD, 128)
for i in range(12):
    a = i*pi/6
    box((CX+2.225*math.cos(a), CY+2.225*math.sin(a), .0070), (2.25, .014, .0130), GOLD, 0, Matrix.Rotation(a, 4, 'Z'))

# ------------------------------------------------------------------ bar
with at(0, 0, 0):
    y0 = 12.0                                             # counter front
    span(BX0, BX1, y0+.12, y0+.62, 0, 1.06, MATTE)
    k = 104
    boxes('flutes', [((BX0+.06+(i+.5)*(BX1-BX0-.12)/k, y0+.10, .58), (.058, .05, .86)) for i in range(k)], WOOD, .012)
    span(BX0, BX1, y0+.05, y0+.13, 0, .10, GOLD)
    span(BX0+.03, BX1-.03, y0+.055, y0+.075, .115, .135, E_WARM)
    span(BX0+.03, BX1-.03, y0+.03, y0+.05, 1.035, 1.055, E_WARM)
    span(BX0-.06, BX1+.03, y0-.16, y0+.70, 1.07, 1.135, MARB, .008)
    span(BX0-.065, BX1+.035, y0-.168, y0-.158, 1.08, 1.125, GOLD)
    tube([(BX0+.1, y0-.06, .20), (BX1-.1, y0-.06, .20)], .022, GOLD)
    for i in range(9): stool(BX0+.85+i*(BX1-BX0-1.7)/8, y0-.48, COGN)
    for x in (1.7, 4.0, 6.5, 8.8):                          # counter lamps
        with at(x, y0+.42, 1.135):
            disc((0, 0, 0), .07, .015, GOLD); cyl((0, 0, 0), .009, .30, GOLD, 12)
            lathe([(.05, .10), (.11, 0)], (0, 0, .28), E_LAMP, 32); light('POINT', (0, 0, .26), (0, 0, 0), 3, WARM, .04)
    for i in range(14): glass_cup(1.2+i*.62+random.uniform(-.1, .1), y0+random.uniform(.1, .3), 1.137)
    # back counter
    span(BX0, BX1, 14.72, 15.42, 0, .92, WOOD); span(BX0, BX1, 14.68, 15.44, .92, .97, MARB, .006)
    # beer font + ice wells
    for x in (3.0, 7.5):
        cyl((x-.18, y0+.48, 1.135), .022, .34, GOLD, 20); cyl((x+.18, y0+.48, 1.135), .022, .34, GOLD, 20)
        tube([(x-.24, y0+.48, 1.475), (x+.24, y0+.48, 1.475)], .032, GOLD)
        for j in range(4): cyl((x-.18+j*.12, y0+.43, 1.44), .011, .17, BLACK, 12)

    # ---- double-height bottle wall
    BW0, BW1, zb, zt = BX0+.12, BX1-.10, 1.02, 7.42
    bays, rows = 8, 10
    bw = (BW1-BW0)/bays; rh = (zt-zb)/rows; yf, yb = 15.45, 15.88
    def glow(nt, m):
        g = N(nt, 'ShaderNodeNewGeometry'); s = N(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Position'], s.inputs[0])
        def mt(op, a, b=0.0):
            q = nt.nodes.new('ShaderNodeMath'); q.operation = op
            for i, v in enumerate((a, b)):
                if isinstance(v, (int, float)): q.inputs[i].default_value = v
                else: nt.links.new(v, q.inputs[i])
            return q.outputs[0]
        fz = mt('FRACT', mt('DIVIDE', mt('SUBTRACT', s.outputs['Z'], zb), rh))
        c = ramp(nt, fz, [(0, (1.0, .50, .15)), (.45, (.42, .125, .02)), (1, (.10, .026, .005))])
        n = N(nt, 'ShaderNodeTexNoise', Scale=2.2, Detail=5.0, Distortion=1.5); nt.links.new(g.outputs['Position'], n.inputs['Vector'])
        e = N(nt, 'ShaderNodeEmission'); nt.links.new(c.outputs[0], e.inputs['Color'])
        nt.links.new(mt('MULTIPLY', mt('ADD', n.outputs['Fac'], .30), 1.15), e.inputs['Strength'])
        return e.outputs[0]
    GLOW = mat('onyx', glow)
    span(BW0, BW1, yb, yb+.02, zb, zt, GLOW)
    boxes('posts', [((BW0+i*bw, (yf+yb)/2, (zb+zt)/2), (.035, yb-yf+.02, zt-zb+.06)) for i in range(bays+1)], GOLD, .004)
    boxes('shelf', [(((BW0+BW1)/2, (yf+yb)/2, zb+i*rh), (BW1-BW0, yb-yf, .018)) for i in range(rows+1)], BLACK)
    boxes('shelfedge', [(((BW0+BW1)/2, yf-.006, zb+i*rh), (BW1-BW0, .012, .030)) for i in range(rows+1)], GOLD)
    boxes('shelfled', [(((BW0+BW1)/2, yf+.03, zb+i*rh-.014), (BW1-BW0, .012, .008)) for i in range(1, rows+1)], E_WARM)
    span(BW0-.2, BW1+.15, yf-.05, D, zt+.03, zt+.22, GOLD, .01); span(BW0-.2, BW1+.15, yf-.03, D, zt+.22, H, MARB)
    for a, b in ((0.02, BW0-.03), (BW1+.03, MX-.02)):
        span(a, b, yf-.10, D, 0, H, MARB); span(b-.03 if a < 1 else a, b if a < 1 else a+.03, yf-.13, yf-.095, 0, H, FLOW)

    PROF = [
        [(0, 0), (.037, 0), (.040, .01), (.040, .19), (.034, .215), (.015, .25), (.014, .31), (0, .31)],
        [(0, 0), (.044, 0), (.046, .01), (.046, .15), (.030, .185), (.016, .20), (.015, .27), (0, .27)],
        [(0, 0), (.034, 0), (.036, .01), (.036, .22), (.028, .25), (.015, .27), (.014, .35), (0, .35)],
        [(0, 0), (.050, 0), (.055, .04), (.050, .11), (.022, .16), (.016, .18), (.016, .25), (0, .25)],
        [(0, 0), (.041, 0), (.044, .01), (.043, .13), (.032, .20), (.016, .27), (.015, .33), (0, .33)],
    ]
    TINT = [(.80, .28, .04), (.65, .15, .02), (.90, .85, .75), (.12, .45, .16), (.90, .55, .15), (.08, .25, .55), (.55, .04, .05), (.92, .92, .92)]
    CAPS = [GOLD, BLACK, CHROME]
    LAB = [plain('lab0', (.72, .66, .52), .6), plain('lab1', (.02, .02, .022), .5), plain('lab2', (.45, .28, .08), .35, .6)]
    kinds = []
    for i, pr in enumerate(PROF):
        for t in range(len(TINT)):
            d = lathe_data('bottle', pr, 18)
            d.materials.append(plain('liq%d' % t, TINT[t], .03, 0, **{'Transmission Weight': 1.0, 'IOR': 1.36}))
            d.polygons.foreach_set('use_smooth', [True]*len(d.polygons)); d.set_sharp_from_angle(angle=.8)
            top = pr[-1][1]; r = pr[-2][0]; body = pr[3][1]; R = pr[2][0]
            c = lathe_data('cap', [(0, top-.045), (r+.003, top-.045), (r+.003, top+.008), (0, top+.008)], 14); c.materials.append(CAPS[(i+t) % 3])
            l = lathe_data('lab', [(R+.0012, body*.25), (R+.0012, body*.78)], 18); l.materials.append(LAB[(i*2+t) % 3])
            for q in (c, l): q.polygons.foreach_set('use_smooth', [True]*len(q.polygons)); q.set_sharp_from_angle(angle=.8)
            kinds.append((d, c, l))
    nb = 0
    for b in range(bays):
        for rr in range(rows):
            x = BW0+b*bw+.10; z = zb+rr*rh+.010
            while x < BW0+(b+1)*bw-.085:
                kd = random.choice(kinds)                     # small runs of the same label
                for _ in range(random.choice((1, 2, 2, 3))):
                    if x > BW0+(b+1)*bw-.085: break
                    sc = random.uniform(1.42, 1.62)
                    m = Matrix.Translation((x, yf+.15+random.uniform(-.02, .02), z)) @ Matrix.Rotation(random.random()*6, 4, 'Z') @ Matrix.Scale(sc, 4)
                    for q in kd: put(q, m)
                    nb += 1; x += random.uniform(.150, .172)
    # rolling library ladder on a gold rail
    tube([(BW0, yf-.10, 4.62), (BW1, yf-.10, 4.62)], .018, GOLD)
    with at(7.35, 0):
        for s in (-.2, .2): tube([(s, 14.62, .98), (s, yf-.10, 4.75)], .017, GOLD)
        for i in range(1, 12):
            t = i/12; box((0, 14.62+(yf-.10-14.62)*t, .98+3.77*t), (.40, .07, .022), WOODH)
    light('AREA', (5.2, 15.3, 4.2), (5.2, 9, 1.5), 260, WARM, 8.6, 5.6)
    light('AREA', (5.2, 13.4, 3.3), (5.2, 13.2, 0), 60, WARM, 8, .3)

# ------------------------------------------------------------------ mezzanine
span(MX, W, MY, D, MZ-.03, MZ, DECK); span(MX, W, MY, D, MZ-.34, MZ-.03, MATTE)
def fascia(x0, x1):
    span(x0, x1, MY-.04, MY, MZ-.36, MZ+.02, WOODH); span(x0, x1, MY-.05, MY-.038, MZ-.02, MZ+.02, GOLD)
    span(x0, x1, MY-.05, MY-.038, MZ-.36, MZ-.33, GOLD); span(x0, x1, MY-.052, MY-.040, MZ-.20, MZ-.17, FLOW)
fascia(MX-.02, W)
span(MX-.04, MX, MY-.04, D, MZ-.36, MZ+.02, WOODH)
span(MX+.1, W-.1, MY+.12, D-.1, MZ-.36, MZ-.34, WOODH)
for x in (MX+.16, 14.1, 18.0):                                 # slim black steel columns, gold collars
    cyl((x, MY+.45, 0), .085, MZ-.35, BLACK, 32)
    for z in (0, MZ-.40): cyl((x, MY+.45, z), .11, .05, GOLD, 32)

def guard(p, q, z0a, z0b, h=1.08, posts=None, glass=None):
    """Glass guardrail, black metal frame, from p to q; z0 at each end."""
    L = math.dist(p, q); n = posts or max(1, round(L/1.35))
    P = lambda t, z: (p[0]+(q[0]-p[0])*t, p[1]+(q[1]-p[1])*t, z0a+(z0b-z0a)*t+z)
    d = Vector((q[0]-p[0], q[1]-p[1], z0b-z0a))
    ry = d.to_track_quat('X', 'Z').to_matrix().to_4x4()
    LL = d.length
    for z, s in ((h, (.05, .045)), (.07, (.035, .035))): box(P(.5, z), (LL, *s), BLACK, .006, ry)
    box(P(.5, h+.028), (LL, .03, .010), GOLD, 0, ry)
    for i in range(n+1): box(P(i/n, h/2), (.035, .035, h), BLACK, .004, Matrix.Rotation(math.atan2(q[1]-p[1], q[0]-p[0]), 4, 'Z'))
    for i in range(n):
        a, b = (i+.0)/n + .035/L, (i+1)/n - .035/L
        mesh('pane', [P(a, .11), P(b, .11), P(b, h-.05), P(a, h-.05)], [(0, 1, 2, 3)], glass or GLASS)
guard((MX+.03, MY+.05), (SX0-.05, MY+.05), MZ, MZ)
guard((MX+.03, MY+.05), (MX+.03, 15.3), MZ, MZ)

SEATS = [EMER, BURG, EMER, BURG]
for i in range(4):
    x = 11.30 + i*1.93
    table(x, 12.42, 'mezzanine', .39, .70, MZ)
    loveseat(x, 13.42, 0, SEATS[i], 1.42, MZ)
    for s in (-1, 1): pouf(x+s*.69, 12.42, COGN, MZ)
    # halo-lit upholstered acoustic niche behind every table
    span(x-.80, x+.80, D-.05, D-.03, MZ+.35, H-.75, E_SOFT); span(x-.76, x+.76, D-.12, D-.05, MZ+.39, H-.79, BLACK)
    boxes('niche', [((x-.76+(j+.5)*1.52/6, D-.15, MZ+.39+(r+.5)*(H-1.18-MZ)/4), (1.52/6-.01, .10, (H-1.18-MZ)/4-.01)) for j in range(6) for r in range(4)], CHAR, .035)
    light('SPOT', (x, 13.0, H-.4), (x, 12.7, MZ), 230, WARM, .08, angle=48)
k = 112
boxes('mslats', [((MX+.05+(i+.5)*(W-MX-.1)/k, D-.03, (MZ+H)/2), (.045, .05, H-MZ)) for i in range(k) if all(abs(MX+.05+(i+.5)*(W-MX-.1)/k-(11.30+j*1.93)) > .85 for j in range(4))], WOOD)
boxes('mbase', [(((MX+W)/2, D-.05, MZ+.1), (W-MX, .1, .2)), (((MX+W)/2, D-.05, 1.2), (W-MX, .06, .02))], GOLD)
# below the mezzanine: slatted wall and downlights
boxes('uslats', [((MX+.05+(i+.5)*(W-MX-.1)/k, D-.03, 1.72), (.045, .05, 3.4)) for i in range(k)], WOOD)
span(MX+.3, W-.3, D-.10, D-.07, MZ-.44, MZ-.42, E_WARM)
for x in (11.0, 12.6, 14.6, 16.2):
    lathe([(0, 0), (.055, 0)], (x, 13.4, MZ-.3615), E_LAMP, 20); lathe([(.055, 0), (.07, -.006), (.075, 0)], (x, 13.4, MZ-.3612), GOLD, 24)
    light('SPOT', (x, 13.4, MZ-.38), (x, 13.4, 0), 190, WARM, .05, angle=110)

# ------------------------------------------------------------------ staircase
RISE = 21; r_h = MZ/RISE; g = .275; sy0 = MY-(RISE-1)*g
for i in range(RISE-1):
    z = (i+1)*r_h; y = sy0+i*g
    span(SX0+.06, SX1, y-.02, y+g+.02, z-.05, z, MARB, .006)
    span(SX0+.12, SX1-.06, y+.005, y+.018, z-.064, z-.051, E_WARM)
sl = math.atan2(r_h, g); Ls = math.hypot((RISE-1)*g, (RISE-1)*r_h)
for x in (SX0+.03, SX1+.03):
    box((x, (sy0+MY)/2, MZ/2-.02), (.05, Ls+.25, .30), BLACK, .004, Matrix.Rotation(sl, 4, 'X'))
box((SX0+.0, (sy0+MY)/2, MZ/2-.02), (.008, Ls+.1, .025), FLOW, 0, Matrix.Rotation(sl, 4, 'X'))
guard((SX0+.03, sy0-.02), (SX0+.03, MY), r_h+.02, MZ, 1.02, 4, GLASS_AR)
tube([(SX1-.07, sy0, r_h+.92), (SX1-.07, MY, MZ+.92)], .022, GOLD)
light('AREA', (19, 8.4, H-.5), (19, 8.4, 0), 170, WARM, 1, 4)

# ------------------------------------------------------------------ singers' stage
STX, STY, STR, STH = 2.85, 6.7, 2.55, .58
with at(STX, STY):
    disc((0, 0, 0), STR, STH, WOODH, .012, 128)
    disc((0, 0, STH), STR-.05, .012, DECK, .003, 128)
    for z in (.05, STH-.06): tube(circle(STR+.012, z), .012, GOLD, True)
    tube(circle(STR+.012, STH-.12), .014, FLOW, True); tube(circle(STR+.012, .11), .014, E_WARM, True)
    with at(0, 0, 0, -.72):                                     # steps
        for i, h in enumerate((.20, .39)): box((STR+.45-i*.28, 0, h/2), (.32, 1.3, h), MARB, .008); box((STR+.60-i*.28, 0, h-.03), (.012, 1.24, .012), E_WARM)
    # pleated velvet backdrop on an arc
    v, f = [], []; n = 420; a0, a1 = pi-1.15, pi+.80
    for i in range(n+1):
        a = a0+(a1-a0)*i/n; w = 2.44+.055*math.sin(i*.62)+.018*math.sin(i*.23)
        for z in (STH+.01, 4.1): v.append((w*math.cos(a), w*math.sin(a), z))
    for i in range(n): f.append((2*i, 2*i+2, 2*i+3, 2*i+1))
    mesh('curtain', v, f, CURT, smooth=True)
    tube(circle(2.44, 4.12, 60, a0, a1), .035, GOLD)
    tube(circle(2.32, STH+.035, 60, a0, a1), .012, E_MAG)
    # mic stands
    def mic(x, y, r, h=1.48):
        with at(x, y, STH+.012, r):
            disc((0, 0, 0), .15, .018, BLACK); cyl((0, 0, 0), .014, h-.1, CHROME, 16); cyl((0, 0, h*.5), .017, .10, BLACK, 16)
            d = rot_to((.35, 0, .32)); cyl((-.03, 0, h-.13), .016, .16, BLACK, 20, d)
            lathe([(0, 0), (.017, .004), (.030, .03), (.030, .05), (.018, .075), (0, .08)], (.075, 0, h-.035), CHROME, 24, d)
    mic(1.35, -.85, pi-.5); mic(1.75, .15, pi-.3); mic(1.30, 1.10, pi+.1)
    # wedges
    def wedge(x, y, r):
        with at(x, y, STH+.012, r):
            mesh('wedge', [(-.28, -.18, 0), (.28, -.18, 0), (.28, .2, 0), (-.28, .2, 0), (-.28, -.10, .30), (.28, -.10, .30), (.28, .2, .06), (-.28, .2, .06)], BF, PLASTIC)
            o = lathe([(0, .0), (.10, .012), (.125, .012), (.125, 0)], (0, .06, .175), BLACK, 32, Matrix.Rotation(-math.atan2(.24, .30), 4, 'X'))
    wedge(2.15, -.55, pi/2-.2); wedge(2.25, .55, pi/2+.1)
    # PA columns
    def pa(x, y, r, z):
        with at(x, y, z, r):
            box((0, 0, .32), (.56, .60, .64), PLASTIC, .015); lathe([(0, .02), (.20, .0), (.23, 0), (.23, .02)], (0, -.302, .32), BLACK, 40, Matrix.Rotation(pi/2, 4, 'X'))
            cyl((0, 0, .64), .02, .35, BLACK, 16)
            for i in range(5):
                box((0, .0, 1.08+i*.20), (.30, .26, .188), PLASTIC, .012)
                lathe([(0, .02), (.062, 0), (.075, 0), (.075, .012)], (0, -.131, 1.08+i*.20), CHROME if 0 else BLACK, 28, Matrix.Rotation(pi/2, 4, 'X'))
            box((0, -.135, .64), (.5, .006, .010), GOLD)
    pa(-.98, -1.92, pi/2-.55, STH+.012); pa(-.30, 2.12, pi/2-.45, STH+.012)
    # baby grand
    with at(-.72, .25, STH+.012, -.35):
        out = [(-.72, -.70), (.72, -.70), (.72, -.15), (.66, .15), (.45, .42), (.28, .68), (.18, .92), (-.05, 1.08), (-.40, 1.08), (-.62, .95), (-.72, .70)]
        def slab(o, z0, z1, m, mm=None):
            k = len(o); return mesh('slab', [(x, y, z0) for x, y in o]+[(x, y, z1) for x, y in o],
                [tuple(reversed(range(k))), tuple(range(k, 2*k))]+[(i, (i+1) % k, (i+1) % k+k, i+k) for i in range(k)], m, mm)
        slab(out, .66, .96, PIANO); slab([(x*.93, y*.93+.02) for x, y in out], .961, .964, GOLD)
        lid = [(x, y) for x, y in out if y > -.2] + [(-.72, -.15)]
        slab(lid, 0, .02, PIANO, Matrix.Translation((-.72, 0, .97)) @ Matrix.Rotation(-.72, 4, 'Y') @ Matrix.Translation((.72, 0, 0)))
        tube([(.62, .0, .96), (.42, .0, 1.72)], .01, GOLD)
        box((0, -.80, .72), (1.44, .24, .05), PIANO, .01); box((0, -.80, .755), (1.24, .15, .02), IVORY)
        boxes('keys', [((-.6+i*.0245, -.765, .772), (.012, .09, .014)) for i in range(50) if i % 7 not in (2, 6)], MATTE)
        for x, y in ((-.6, -.55), (.6, -.55), (-.3, .85)): cyl((x, y, 0), .05, .66, PIANO, 20, r2=.07); cyl((x, y, 0), .035, .05, GOLD, 16)
        box((0, -1.28, .45), (.72, .34, .09), CHAR, .03)
        for x in (-.3, .3):
            for y in (-1.4, -1.16): cyl((x, y, 0), .015, .42, BLACK, 12)
    for a in (pi-.8, pi-.25, pi+.35):                             # curtain grazers
        light('SPOT', (1.75*math.cos(a), 1.75*math.sin(a), 5.2), (2.4*math.cos(a), 2.4*math.sin(a), 1.4), 260, WARM, .08, angle=60)
    light('AREA', (1.6, -.6, 5.2), (0, 0, STH), 130, WARM, 1.6)
    # lighting ring truss
    for r in (1.9, 2.15):
        for z in (5.35, 5.60): tube(circle(r, z), .022, BLACK, True)
    for i in range(48):
        a = i*pi/24; b = a+pi/48; c = lambda r, t, z: (r*math.cos(t), r*math.sin(t), z)
        tube([c(1.9, a, 5.35), c(2.15, b, 5.6), c(1.9, a+pi/24, 5.35)], .008, BLACK, res=1); tube([c(1.9, a, 5.6), c(2.15, a, 5.35)], .008, BLACK, res=1)
    for i in range(4): a = i*pi/2+.4; tube([(2.02*math.cos(a), 2.02*math.sin(a), 5.6), (2.02*math.cos(a), 2.02*math.sin(a), H)], .006, BLACK)
    def fixture(p, t, color, em, r=.085, L=.30):
        d = (Vector(t)-Vector(p)).normalized(); R = rot_to(d)
        tube([(p[0], p[1], p[2]+.26), (p[0], p[1], p[2]+.06)], .015, BLACK)
        lathe([(0, -L*.5), (r*.75, -L*.5), (r, -L*.2), (r, L*.5), (r*.9, L*.5), (r*.85, L*.42)], p, BLACK, 28, R)
        lathe([(0, L*.43), (r*.84, L*.43)], p, em, 28, R)
        return Vector(p)+d*L*.52
    E_SPOTW = emit('e_spotw', (1, .78, .52), 40)
    for a, t, c, e, pw, bs in ((-.9, (1.35, -.85), (1, .78, .52), E_SPOTW, 420, .11), (-.1, (1.75, .15), (1, .78, .52), E_SPOTW, 420, .11), (.75, (1.30, 1.10), (1, .78, .52), E_SPOTW, 420, .11),
                           (-1.6, (-.7, .3), MAG, emit('e_sm', MAG, 40), 420, .10), (1.6, (-.7, .5), VIO, emit('e_sv', VIO, 40), 600, .14), (2.6, (-1.3, 1.2), MAG, emit('e_sm', MAG, 40), 260, .0), (-2.6, (-1.3, -1.2), VIO, emit('e_sv', VIO, 40), 300, .0)):
        p = (2.02*math.cos(a), 2.02*math.sin(a), 5.12); q = fixture(p, (*t, STH), c, e)
        light('SPOT', q, (*t, STH), pw, c, .05, angle=26, blend=.5)
        if bs: beam(q, (*t, STH), c, .07, .62, bs)

# ------------------------------------------------------------------ DJ booth
with at(14.75, 6.15, 0, -.50):          # faces local -Y, turned toward the dance floor
    box((0, .55, .11), (3.3, 2.5, .22), WOODH, .01); box((0, .55, .225), (3.24, 2.44, .012), DECK)
    box((0, -.703, .12), (3.2, .012, .03), FLOW); box((-1.653, .55, .12), (.012, 2.4, .03), FLOW)
    # faceted front
    zb_, zt_ = .24, 1.18
    xs = [-1.25, -.75, -.25, .25, .75, 1.25]; V, F, E = [], [], []
    yy = lambda x, z: -.42 - .16*(1-abs(x)/1.35)
    span(-1.25, 1.25, -.36, .28, zb_, zt_, MATTE)
    top = [(x, yy(x, 1), zt_) for x in xs]; bot = [(x+.25, yy(x+.25, 0)-.02, zb_) for x in xs[:-1]]
    bot = [(-1.25, yy(-1.25, 0), zb_)]+bot+[(1.25, yy(1.25, 0), zb_)]
    tri = []
    for i in range(len(xs)): tri.append((bot[i], bot[i+1], top[i]))
    for i in range(len(xs)-1): tri.append((top[i], bot[i+1], top[i+1]))
    DJF = [MARB, emit('dj_m', MAG, .42), MARB, emit('dj_v', VIO, .75), MARB, emit('dj_c', CYA, .42)]
    for j, t in enumerate(tri):
        c = sum((Vector(p) for p in t), Vector())/3
        mesh('facet', [tuple(c+(Vector(p)-c)*.90) for p in t], [(0, 1, 2)], MARB if j < 6 else DJF[1 if (j-6) % 2 == 0 else 5])
        tube([tuple(Vector(p)+Vector((0, -.012, 0))) for p in t], .011, GOLD if j < 6 else FLOW, True)
    for s in (-1, 1): box((s*1.27, -.06, .71), (.05, .74, .96), GOLD, .008)
    box((0, -.08, zt_+.025), (2.72, .92, .05), MARB, .01); box((0, -.545, zt_+.025), (2.72, .012, .035), GOLD)
    z = zt_+.05
    SCREEN = emit('screen', (.10, .45, 1.0), 2.2); SCREEN2 = emit('screen2', (1, .35, .08), 2.5)
    GEAR = plain('gear', (.03, .03, .033), .38, .3)
    def cdj(x):
        with at(x, .0, z):
            box((0, 0, .055), (.33, .45, .11), GEAR, .008); box((0, .155, .125), (.27, .14, .012), GEAR, .003, Matrix.Rotation(.35, 4, 'X'))
            box((0, .152, .134), (.235, .11, .004), SCREEN, 0, Matrix.Rotation(.35, 4, 'X'))
            boxes('wf', [((-.105+i*.0075, .150, .137), (.004, .02+.05*random.random(), .003)) for i in range(29)], SCREEN2)
            disc((0, -.045, .11), .103, .022, CHROME, .004, 48); disc((0, -.045, .132), .088, .004, MATTE, .001, 48)
            tube(circle(.108, .114, cx=0, cy=-.045), .0035, E_CYA, True); disc((0, -.045, .1355), .028, .003, SCREEN, .001, 24)
            for k, (yb2, e) in enumerate(((-.19, emit('g', (.05, 1, .2), 6)), (-.13, emit('o', (1, .35, .03), 6)))): disc((-.135, yb2, .11), .019, .009, e, .002, 20)
            boxes('pads', [((-.09+i*.026, .068, .113), (.02, .012, .006)) for i in range(8)], FLOW)
    for x in (-.98, -.42+.0, .42, .98): cdj(x) if abs(x) < .5 else cdj(x*.86)
    with at(0, 0, z):                                                       # 4-channel mixer
        box((0, 0, .055), (.33, .45, .11), GEAR, .008)
        for i in range(4):
            for j in range(6): cyl((-.11+i*.055, .17-j*.043, .11), .0095, .020, CHROME if j % 3 else GOLD, 14)
            box((-.11+i*.055, -.135, .112), (.005, .075, .004), MATTE); box((-.11+i*.055, -.13+.02*(i % 3-1), .120), (.022, .013, .016), CHROME, .002)
            boxes('vu', [((-.085+i*.055, -.09+q*.0095, .112), (.006, .006, .004)) for q in range(9)], emit('g', (.05, 1, .2), 6))
        for j in range(5): cyl((.135, .16-j*.05, .11), .011, .018, CHROME, 14)
        box((0, -.198, .112), (.09, .006, .004), MATTE); box((.02, -.198, .12), (.013, .022, .016), CHROME, .002)
    # laptop on a riser, behind the mixer
    box((0, .34, z+.17), (.34, .012, .23), GEAR, .004, Matrix.Rotation(.25, 4, 'X'))
    # booth monitors and club subs with tops
    def club(x, y, r):
        with at(x, y, .23, r):
            box((0, 0, .36), (.62, .62, .72), PLASTIC, .015); lathe([(0, .05), (.10, .03), (.24, 0), (.27, 0), (.27, .015)], (0, -.313, .36), BLACK, 48, Matrix.Rotation(pi/2, 4, 'X'))
            box((0, 0, 1.13), (.44, .42, .80), PLASTIC, .015); box((0, -.213, .74), (.44, .008, .012), GOLD)
            lathe([(0, .04), (.07, .025), (.155, 0), (.175, 0), (.175, .012)], (0, -.213, 1.0), BLACK, 40, Matrix.Rotation(pi/2, 4, 'X'))
            box((0, -.212, 1.36), (.28, .01, .16), BLACK, .02)
            tube(circle(.275, 0, 48), .008, E_CYA, True).matrix_world = M @ Matrix.Translation((0, -.316, .36)) @ Matrix.Rotation(pi/2, 4, 'X')
    club(-1.98, .1, .15); club(1.98, .1, -.15)
    for x, e in ((-1.45, E_MAG), (1.45, E_CYA)):       # LED totems behind the DJ
        box((x, 1.62, .27), (.16, .16, .08), BLACK, .01); cyl((x, 1.62, .28), .022, 2.25, e, 20); cyl((x, 1.62, 2.52), .028, .04, GOLD, 20)
    light('SPOT', (0, -2.2, 6.8), (0, .1, 1.2), 260, (1, .72, .5), .06, angle=24)

# overhead truss for the dance floor and booth
TY, TZ = 4.6, 7.55
for dy in (-.14, .14):
    for dz in (-.14, .14): ROOF.append(tube([(4.6, TY+dy, TZ+dz), (15.4, TY+dy, TZ+dz)], .022, BLACK))
for i in range(36):
    x = 4.6+i*.3
    ROOF.append(tube([(x, TY-.14, TZ-.14), (x+.15, TY-.14, TZ+.14), (x+.3, TY-.14, TZ-.14)], .009, BLACK, res=1))
for i, (x, t, c) in enumerate(((5.6, (7.0, 7.4, 0), CYA), (7.4, (9.6, 5.4, 0), VIO), (9.2, (7.4, 5.2, 0), MAG), (11.0, (10.4, 7.8, 0), CYA), (12.8, (8.4, 8.4, 0), VIO), (14.6, (14.4, 5.7, 1), MAG))):
    e = emit('head%d' % i, c, 40)
    q = fixture((x, TY, TZ-.42), t, c, e, .11, .30)
    light('SPOT', q, t, 520 if c != CYA else 330, c, .05, angle=17, blend=.35); beam(q, t, c, .09, .85, .055 if c != MAG else .045)

# sculptural ring chandelier
for r, z, tx, ty, px in ((1.75, 7.10, .16, .10, 0), (1.25, 7.38, -.20, .12, .25), (.80, 6.95, .22, -.18, -.15)):
    m = Matrix.Translation((CX+px, 7.9, z)) @ Matrix.Rotation(tx, 4, 'X') @ Matrix.Rotation(ty, 4, 'Y')
    for prof, mt_ in (([(r, 0), (r, .075), (r+.02, .075), (r+.02, 0)], GOLD), ([(r-.012, .006), (r-.012, .069), (r-.001, .069), (r-.001, .006)], E_WARM), ([(r, -.004), (r+.02, -.004)], E_WARM)):
        soften(put(lathe_data('ring', prof, 128), m, mt_))
    for k in range(3):
        a = k*2*pi/3+r; p = m @ Vector((r*math.cos(a), r*math.sin(a), .07)); tube([tuple(p), (CX+px*.3, 7.9, H)], .0035, GOLD)
light('AREA', (CX, 7.9, 6.9), (CX, 7.9, 0), 330, WARM, 2.6)

# ------------------------------------------------------------------ PULSE neon signage
def neon(text, m, size, tube_mat, wash, r=.017):
    """Neon outline lettering with a heartbeat line; local X runs along the text, local Z faces the viewer."""
    global M
    old = M; M = M @ m
    d = bpy.data.curves.new('neon', 'FONT'); d.body = text; d.size = size; d.align_x = 'CENTER'; d.space_character = 1.22
    d.fill_mode = 'NONE'; d.bevel_depth = r; d.bevel_resolution = 3
    put(d, None, tube_mat)
    w = size * 1.75
    beat = [(-w, 0), (-w*.32, 0), (-w*.25, .10), (-w*.18, 0), (-w*.10, 0), (-w*.05, -.10), (w*.02, .34), (w*.09, -.20), (w*.14, 0), (w*.24, 0), (w*.31, .12), (w*.38, 0), (w, 0)]
    tube([(x, y*size*.9 - size*.42, 0) for x, y in beat], r*.8, E_CYA)
    light('AREA', (0, size*.2, .30), (0, size*.2, -1), wash, MAG, w*1.6, size*1.3)
    M = old
E_NEON = emit('e_neon', (1.0, .04, .30), 7)
RX = Matrix.Rotation(pi/2, 4, 'X')
neon('PULSE', Matrix.Translation((12.22, D-.16, 1.95)) @ RX, .80, E_NEON, 28)
with at(STX, STY, 0, pi/2 - .30):                            # over the singers, on the velvet
    neon('PULSE', Matrix.Translation((0, 2.02, 2.95)) @ RX, .80, E_NEON, 24)

# ------------------------------------------------------------------ ground-floor tables (6)
for x, c in ((12.05, BURG), (15.85, EMER)):                       # two booths under the mezzanine
    banquette(x, 13.95, 0, c); table(x, 13.95, 'ground', .43)
def trio(x, y, c, r0):
    table(x, y, 'ground', .43)
    for k in range(3):
        a = r0+k*2*pi/3; barrel_chair(x+.92*math.cos(a), y+.92*math.sin(a), a-pi/2, c)
trio(4.3, 2.15, EMER, .35); trio(7.9, 1.15, COGN, .9); trio(11.6, 1.15, BURG, .2); trio(15.2, 2.0, EMER, .75)
for x, y in ((4.3, 2.15), (7.9, 1.15), (11.6, 1.15), (15.2, 2.0)): light('SPOT', (x, y, H-.5), (x, y, 0), 700, WARM, .10, angle=30, blend=.9)

# soft fills and wall washers
light('AREA', (10, -6, H-.6), (10, 5, 0), 900, (1, .72, .50), 14, 3)
light('AREA', (10, 9.5, H-.5), (10, 8.5, 0), 420, WARM, 15, 1)
light('AREA', (10, 4, 6.9), (10, 4, 9), 150, WARM, 16, 10)                 # lift the baffles
for x, sg, c in ((.62, -1, WARM), (W-.62, 1, WARM)):
    light('AREA', (x, 4.5, H-.45), (x+sg*.45, 4.5, 3.5), 260, c, .15, 15)
    light('AREA', (x, 4.5, .5), (x+sg*.45, 4.5, 4.0), 90, VIO if sg < 0 else MAG, .15, 15)
light('AREA', (15, D-.75, H-.4), (15, D-.2, 5.2), 170, WARM, 9.4, .15)
light('AREA', (18.9, 13.2, H-.4), (18.9, 13.4, MZ), 70, WARM, 1.2, 3)
light('AREA', (14.9, D-.7, MZ-.45), (14.9, D-.1, 1.4), 90, WARM, 8.5, .12)
light('AREA', (14, 9.2, 5.8), (14.4, 12.5, 4.4), 70, (1, .75, .55), 5, .6)      # mezzanine front
w = bpy.data.worlds.new('w'); S.world = w; w.color = (.002, .002, .003)

assert COUNT == {'ground': 6, 'mezzanine': 4}, COUNT
print('tables', COUNT, 'bottles', nb, 'bar/width %.2f' % ((BX1-BX0)/W), 'objects', len(bpy.data.objects), flush=True)

# ------------------------------------------------------------------ camera + render
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); COL.objects.link(co); S.camera = co
def aim(p, t, lens):
    cam.lens = lens
    co.matrix_world = Matrix.Translation(p) @ (Vector(t)-Vector(p)).to_track_quat('-Z', 'Y').to_matrix().to_4x4()
asp = 9/16
if A.view == 'hero':        # level camera + vertical shift keeps the architecture's verticals true
    aim((10.0, -10.4, 6.75), (10.0, 10, 6.75), 25); cam.shift_y = -.205
elif A.view == 'plan':
    for o in ROOF: o.hide_render = True
    for o in list(COL.objects):
        if o.name.startswith('beam'): o.hide_render = True
    cam.type = 'ORTHO'; cam.ortho_scale = 24; cam.clip_start = .1; asp = 18.6/24
    co.matrix_world = Matrix.Translation((10, 7.7, 30)); light('AREA', (10, 7.7, 22), (10, 7.7, 0), 5200, (1, .9, .8), 24)
elif A.view == 'mezz': aim((19.2, 15.4, 5.6), (6.0, 3.6, 1.7), 19)
elif A.view == 'stage': aim((9.6, 1.6, 2.4), (2.6, 7.0, 2.2), 26)
elif A.view == 'dj': aim((10.6, 1.9, 2.5), (15.0, 6.6, 1.4), 28)
elif A.view == 'sign': aim((12.6, 6.6, 1.9), (12.3, 16, 2.1), 24)
elif A.view == 'bar': aim((11.3, 5.2, 2.2), (4.6, 14.6, 3.2), 22)
R = S.render; R.engine = 'CYCLES'; R.resolution_x = A.width; R.resolution_y = round(A.width*asp/2)*2
C = S.cycles; C.device = 'CPU'; C.samples = A.samples; C.use_adaptive_sampling = True; C.adaptive_threshold = .012
C.use_denoising = True; C.denoiser = 'OPENIMAGEDENOISE'; C.use_light_tree = True
C.max_bounces = 10; C.diffuse_bounces = 4; C.glossy_bounces = 5; C.transmission_bounces = 8; C.transparent_max_bounces = 24
C.sample_clamp_indirect = 4; C.sample_clamp_direct = 0; C.caustics_reflective = False; C.caustics_refractive = False; C.blur_glossy = .6
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = 1.2
R.image_settings.file_format = 'PNG'; R.image_settings.color_depth = '16'
R.filepath = A.out
if A.crop:
    R.use_border = R.use_crop_to_border = True
    R.border_min_x, R.border_max_x, R.border_min_y, R.border_max_y = map(float, A.crop.split(','))
if A.blend: bpy.ops.wm.save_as_mainfile(filepath=A.blend)
bpy.ops.render.render(write_still=True)
