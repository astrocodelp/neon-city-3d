"""Build the two playable Neon City residences in Blender.

    blender -b -t 2 --python tools/build-apartments.py -- assets/models/Interiors [blend_directory]

Game coordinates are x/z along the floor with height up. Furniture positions match
the approach points in js/apartments.js.
"""

import math
import random
import sys
from pathlib import Path

import bpy


def material(name, rgb, roughness=.6, metal=0, glow=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = roughness
    if glow:
        shader.inputs['Emission Color'].default_value = (*rgb, 1)
        shader.inputs['Emission Strength'].default_value = glow
    return mat


def box(name, mat, x, z, height, width, depth, thickness, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, -z, height))
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = (width, depth, thickness)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        modifier = obj.modifiers.new('Soft edges', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 2
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        normal = obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
        bpy.ops.object.modifier_apply(modifier=normal.name)
    return obj


def sign(text, mat, x, z, height, size):
    bpy.ops.object.select_all(action='DESELECT')
    curve = bpy.data.curves.new(text, 'FONT')
    curve.body = text
    curve.size = size
    curve.extrude = .003
    curve.align_x = 'CENTER'
    obj = bpy.data.objects.new(text, curve)
    bpy.context.collection.objects.link(obj)
    obj.location = (x, -z, height)
    obj.rotation_euler.x = math.pi / 2
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    obj.data.materials.append(mat)
    obj.select_set(False)


def build(loft):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(82 if loft else 33)
    plaster = material('Wall plaster', (.29, .23, .21) if loft else (.22, .245, .29))
    panels = material('Vertical accent panels', (.18, .087, .048) if loft else (.045, .095, .114))
    wood = material('Walnut cabinetry', (.22, .108, .056))
    boards = [material('Floorboard ' + str(i), (.115 + i*.021, .066 + i*.013, .042 + i*.009)) for i in range(4)]
    metal = material('Graphite steel', (.042, .047, .058), metal=.55)
    brass = material('Brushed brass', (.52, .28, .10), roughness=.32, metal=.6)
    cream = material('Warm cotton', (.76, .65, .51))
    linen = material('Upholstery', (.19, .10, .28) if loft else (.065, .26, .22))
    upholstery = material('Sofa fabric', (.19, .10, .28) if loft else (.065, .26, .22))
    rug = material('Woven rug', (.28, .095, .088) if loft else (.095, .17, .19))
    leaf = material('Plant leaves', (.065, .27, .117))
    amber = material('Warm light', (1, .53, .25), glow=2.2)
    teal = material('Window neon', (.09, .67, .77), glow=2)
    dusk = material('Night skyline', (.024, .039, .101), glow=.45)
    skyline = material('Building silhouettes', (.025, .038, .066))
    stone = material('Terrazzo countertop', (.38, .315, .27), roughness=.44)

    for i in range(28):
        for j in range(3):
            box('Floorboard', random.choice(boards), (i-13.5)*.4, (j-1)*3.1, -.07, .395, 3.09, .12)
    box('Ceiling', plaster, 0, 0, 3.4, 11.4, 9.4, .2)
    for x in (-5.62, 5.62):
        box('Side wall', plaster, x, 0, 1.65, .2, 9.45, 3.5)
        box('Baseboard', wood, x*.976, 0, .09, .06, 9.15, .18)
    box('Entry wall', plaster, 0, 4.65, 1.65, 11.3, .2, 3.5)
    box('Entry door', wood, 0, 4.52, 1.12, 1.28, .1, 2.25, .025)
    box('Entry pull', brass, .46, 4.43, 1.03, .04, .11, .27, .014)
    for position in (-4.68, 4.68):
        box('Window side wall', plaster, position, -4.55, 1.7, 1.94, .2, 3.4)
    box('Window sill wall', panels, 0, -4.55, .4, 7.45, .2, .8)
    box('Window header', panels, 0, -4.55, 3.14, 7.45, .2, .52)
    box('Skyline backing', dusk, 0, -4.625, 1.86, 7.4, .07, 2.18)
    for i in range(16):
        x = (i-7.5)*.46
        h = random.uniform(.3, 1.55)
        box('Skyline tower', skyline, x, -4.565, .82+h/2, .37, .035, h)
        for row in range(int(h/.15)):
            if random.random() < .65:
                box('Office window', random.choice((teal, amber)), x+.055, -4.54, .92+row*.15, .06, .015, .031)
    for x in [-3.72, -1.86, 0, 1.86, 3.72]:
        box('Window mullion', metal, x, -4.46, 1.85, .048, .16, 2.18)
    box('Window bench', wood, 0, -4.22, .42, 6.9, .47, .17, .04)
    box('Window cove', teal, 0, -4.43, 2.87, 7.32, .035, .035)

    # Bed approach x=-2.45, z=-2.75.
    box('Bed frame', wood, -4.27, -2.77, .26, 1.92, 2.67, .38, .085)
    box('Mattress', cream, -4.27, -2.77, .54, 1.83, 2.54, .25, .1)
    box('Blanket', linen, -4.27, -2.5, .69, 1.87, 1.81, .1, .065)
    for x in (-4.7, -3.84):
        box('Pillow', cream, x, -3.68, .74, .65, .44, .16, .08)
    box('Headboard', panels, -4.27, -4.07, .87, 1.96, .15, 1.1, .04)
    sign('REST', amber, -4.35, -4.40, 1.84, .17)

    # Kitchen approach x=3.55, z=-1.28.
    box('Kitchen cabinetry', wood, 4.92, -1.28, .49, .98, 3.35, .98, .04)
    box('Terrazzo worktop', stone, 4.89, -1.28, 1.03, 1.08, 3.46, .1, .02)
    box('Sink', metal, 4.83, -2.05, 1.09, .49, .62, .03, .025)
    box('Tap', brass, 5.11, -2.05, 1.22, .04, .04, .26)
    box('Stove', metal, 4.84, -.43, 1.09, .58, .63, .025, .015)
    for x in (4.7, 4.98):
        for z in (-.29, -.57):
            box('Burner', stone, x, z, 1.106, .13, .13, .015, .01)
    for z in (-2.53, -1.69, -.85, -.01):
        box('Cupboard pull', brass, 4.41, z, .78, .06, .27, .034, .013)
    box('Backlit kitchen shelf', wood, 5.16, -1.28, 1.62, .5, 3.25, .1)
    box('Counter strip', amber, 4.93, -1.28, 1.55, .04, 3.12, .025)

    # Material and silhouette details kept clear of the interaction approaches.
    for i in range(24):
        box('Grooved wall panel', panels, -5.49, -1.49+i*.235, 1.69, .055, .145, 2.68)
    for z in (-2.18, -1.77, -1.36, -.95, -.54):
        for level in range(3):
            box('Backsplash tile', panels, 5.49, z, 1.165+level*.125, .045, .398, .113, .007)
    for i, z in enumerate((1.67, 2.46, 3.24)):
        box('Gallery frame', brass, -5.41, z, 1.92, .055, .62, .85, .023)
        box('Gallery ground', metal, -5.37, z, 1.92, .03, .54, .77, .016)
        for j in range(3):
            art = box('Gallery artwork', (linen, cream, rug)[(i+j) % 3],
                      -5.345, z + (j-1)*.10, 1.75+j*.13, .018, .11, .33, .008)
            art.rotation_euler.x = (j-1)*.23
    for i in range(5 if loft else 3):
        box('Reading shelf book', (linen, rug, cream)[i % 3], -2.4+i*.15, -4.2,
            .62, .12, .17, .24+(i % 3)*.05, .013)
    if loft:
        box('Writing desk', wood, 1.95, -3.74, .76, 1.65, .55, .14, .04)
        for x in (1.29, 2.61):
            box('Desk leg', brass, x, -3.74, .33, .06, .4, .66, .015)
        box('Desk lamp', amber, 2.52, -3.78, 1.16, .19, .21, .11, .035)

    # Living area and accessible lighting console at x=-2.55, z=2.75.
    box('Media console', wood, -4.68, 2.83, .51, 1.16, 2.02, 1.01, .05)
    box('Lamp base', brass, -4.28, 2.84, 1.06, .28, .27, .09, .02)
    box('Lamp shade', amber, -4.28, 2.84, 1.33, .36, .35, .24, .06)
    box('Sofa seat', upholstery, -3.86, .16, .4, 1.92, 1.16, .62, .11)
    box('Sofa back', upholstery, -3.86, -.26, .76, 1.94, .29, .57, .08)
    box('Sofa throw cushion', cream, -4.34, .03, .8, .42, .32, .28, .08)
    box('Rug', rug, -.12, .61, -.012, 2.65, 3.5, .04, .01)
    for x in (-1.39, 1.15):
        box('Rug binding', cream, x, .61, .01, .035, 3.4, .012)

    # Loft purchase desk approach x=2.12, z=2.55.
    box('Entry desk', wood, 3.75, 2.57, .49, 1.22, 1.38, .98, .035)
    box('Terminal base', metal, 3.57, 2.57, 1.04, .45, .42, .12, .02)
    box('Terminal display', teal, 3.54, 2.57, 1.23, .07, .39, .31, .02)
    for x, z in [(4.66, 3.74), (-.2, -3.8)]:
        box('Planter', stone, x, z, .23, .51, .51, .46, .055)
        for i in range(5):
            stalk = box('Snake plant leaf', leaf, x+(i-2)*.075, z, .64, .08, .065, .56, .017)
            stalk.rotation_euler.y = (i-2)*.16
    for x, z, color in [(-2.45, -2.75, amber), (3.55, -1.28, teal),
                        (-2.55, 2.75, amber), (2.12, 2.55, teal)]:
        box('Station floor inset', color, x, z, .015, .8, .035, .025)
    sign('HOME', amber, 0, 4.42, 2.65, .19)
    box('Ceiling light trough', metal, 0, .55, 3.27, .3, 4.4, .13, .025)
    box('Ceiling light diffuser', amber, 0, .55, 3.19, .15, 4.22, .035, .012)


def build_divided(garden):
    """Garden Flat is split by a screen wall. Switchback has a walled-off wing."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    plaster = material('Plaster', (.24, .36, .28) if garden else (.32, .25, .4))
    wood = material('Walnut cabinetry', (.25, .115, .056) if garden else (.13, .07, .10))
    upholstery = material('Sofa fabric', (.10, .29, .28) if garden else (.27, .10, .26))
    rug = material('Woven rug', (.46, .21, .14) if garden else (.18, .14, .31))
    tile = material('Floor stone', (.23, .23, .19) if garden else (.21, .20, .27))
    grout = material('Tile joints', (.080, .095, .082))
    light = material('Accent strip', (.54, 1, .65) if garden else (.70, .53, 1), glow=1.5)
    shade = material('Lamp shade', (1, .63, .36), glow=1.4)
    metal = material('Dark bronze', (.08, .06, .046), metal=.5)
    fabric = material('Bed linen', (.64, .65, .55) if garden else (.59, .50, .65))
    greenery = material('Leaves', (.09, .29, .12))
    view = material('Window backdrop', (.026, .075, .092), glow=.55)

    for i in range(23):
        for j in range(19):
            x, z = (i - 11) * .49, (j - 9) * .49
            if not garden and x > 1.55 and z < -1.1:
                continue
            box('Stone floor tile', tile, x, z, -.07, .48, .48, .12)
    box('Grout bed', grout, 0, 0, -.12, 11.35, 9.4, .05)
    box('Ceiling', plaster, 0, 0, 3.22, 11.4, 9.4, .17)
    for x in (-5.62, 5.62):
        box('Side wall', plaster, x, 0, 1.6, .2, 9.4, 3.35)
    box('Entry wall', plaster, 0, 4.63, 1.6, 11.35, .16, 3.35)
    box('Entry door', wood, 0, 4.51, 1.12, 1.35, .14, 2.24, .03)
    box('Entry pull', metal, .48, 4.41, 1.02, .06, .12, .28, .02)
    box('Far wall', plaster, 0, -4.63, 1.6, 11.35, .16, 3.35)
    if garden:
        box('Bedroom divider', plaster, -3.15, -1.28, 1.63, 4.8, .18, 3.26)
        for i in range(11):
            box('Divider timber slat', wood, -5.25 + i*.4, -1.17, 1.63, .13, .05, 3.22)
        for x in (1.15, 2.65, 4.15):
            box('Garden window', view, x, -4.51, 1.81, 1.38, .05, 1.94)
            box('Window trim', light, x, -4.46, 2.76, 1.37, .03, .035)
            box('Window planter', wood, x, -4.16, .59, 1.21, .57, .62, .05)
            for offset in (-.36, 0, .36):
                leaf = box('Garden foliage', greenery, x+offset, -4.12, 1, .2, .21, .61, .06)
                leaf.rotation_euler.y = offset
        bx, bz = -3.47, -3.15
        kx, kz, kw, kd = -4.89, .45, 1.01, 2.4
        lx, lz, dx, dz = 4.96, 2.65, -2.7, 3.38
        sx, sz, sw, sd = 3.38, -3.46, 2.1, 1
        station_points = [(-1.65, -3.04), (-3.63, .45), (3.75, 2.65), (-2.7, 2.05)]
        box('Garden rug', rug, 2.95, -.54, -.009, 3.72, 3.8, .04, .013)
    else:
        box('Wing partition side', plaster, 1.55, -2.85, 1.63, .16, 3.5, 3.26)
        box('Wing partition face', wood, 3.60, -1.1, 1.63, 4.1, .16, 3.26)
        for i in range(3):
            box('Recess accent panel', light, 2.03 + i*1.25, -.99, 2.0, .78, .03, .035)
        bx, bz = -3.54, -2.98
        kx, kz, kw, kd = -.12, -4.12, 2.3, .8
        lx, lz, dx, dz = -5.11, -.55, 4.9, -.42
        sx, sz, sw, sd = .99, -2.02, .67, 1.42
        station_points = [(-2.0, -2.93), (-.12, -2.94), (-3.9, -.55), (3.55, -.42)]
        box('West bay rug', rug, -3.1, 2.07, -.009, 3.72, 2.58, .04, .013)
        box('East bay rug', rug, 3.1, 2.07, -.009, 3.72, 2.58, .04, .013)

    box('Bed frame', wood, bx, bz, .27, 1.94, 2.28, .38, .055)
    box('Mattress', fabric, bx, bz, .52, 1.86, 2.22, .26, .09)
    box('Bed quilt', upholstery, bx, bz+.28, .68, 1.87, 1.51, .09, .06)
    for offset in (-.45, .45):
        box('Bed pillow', fabric, bx+offset, bz-.74, .71, .61, .42, .15, .06)
    box('Counter cabinets', wood, kx, kz, .50, kw, kd, 1.00, .03)
    box('Kitchen worktop', fabric, kx, kz, 1.04, kw+.07, kd+.07, .09, .02)
    box('Cooktop', metal, kx, kz, 1.1, .48, .48, .035, .02)
    box('Sofa seat', upholstery, sx, sz, .42, sw, sd, .54, .073)
    if garden:
        box('Sofa back', upholstery, sx, sz-.39, .78, sw, .24, .55, .07)
    else:
        box('Sofa back', upholstery, sx+.24, sz, .78, .19, sd, .55, .07)
    box('Lamp table', wood, lx, lz, .45, .64, .7, .85, .04)
    box('Lamp column', metal, lx, lz, 1.02, .09, .10, .34, .025)
    box('Lamp shade', shade, lx, lz, 1.26, .29, .27, .22, .045)
    box('Terminal console', wood, dx, dz, .48, .94, .81, .96, .04)
    box('Terminal display', light, dx, dz-.01, 1.18, .46, .16, .35, .02)
    for x, z in station_points:
        box('Station inset', light, x, z, .018, .61, .05, .023)
    for x in (-2.65, 2.65):
        box('Ceiling light', shade, x, .38, 3.09, .11, 3.9, .06, .016)


def batch_materials():
    # Merge static pieces per material to keep the browser draw count low.
    buckets = {}
    for obj in list(bpy.context.scene.objects):
        buckets.setdefault(obj.data.materials[0], []).append(obj)
    for mat, objects in buckets.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        if len(objects) > 1:
            bpy.ops.object.join()
        bpy.context.object.name = mat.name


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    export_dir = Path(args[0]).resolve()
    blend_dir = Path(args[1]).resolve() if len(args) > 1 else None
    export_dir.mkdir(parents=True, exist_ok=True)
    for name, make, theme in [
        ('Player_Apartment', build, False), ('Skyline_Loft', build, True),
        ('Garden_Flat', build_divided, True), ('Switchback_Suite', build_divided, False),
    ]:
        make(theme)
        if blend_dir:
            blend_dir.mkdir(parents=True, exist_ok=True)
            bpy.context.preferences.filepaths.save_version = 0
            bpy.ops.wm.save_as_mainfile(filepath=str(blend_dir / (name + '.blend')))
        batch_materials()
        bpy.ops.export_scene.gltf(filepath=str(export_dir / (name + '.glb')), export_format='GLB')
