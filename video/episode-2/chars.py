"""Original characters for episode 2, built entirely in code (Blender Python)."""
import math, random
import bpy
from mathutils import Vector

_mats = {}


def mat(name, rgb, rough=0.6, metal=0.0, emit=0.0, sss=0.0):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    b.inputs["Base Color"].default_value = (*lin, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if sss:
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Scale"].default_value = 0.08
    if emit:
        b.inputs["Emission Color"].default_value = (*lin, 1)
        b.inputs["Emission Strength"].default_value = emit
    _mats[name] = m
    return m


def _link(o, material=None, parent=None):
    if material:
        o.data.materials.clear()
        o.data.materials.append(material)
    if parent:
        o.parent = parent
    return o


def empty(name, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.parent = parent
    return o


def ball(loc, scale, material, parent=None, rot=(0, 0, 0), seg=48):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = scale
    bpy.ops.object.shade_smooth()
    return _link(o, material, parent)


def blob(name, parts, material, parent=None, voxel=0.035, smooth=12):
    """Fuse ellipsoids (centre, radii) into one smooth skin."""
    objs = []
    for loc, rad in parts:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=20, location=loc)
        o = bpy.context.object
        o.scale = rad
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        objs.append(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    r = o.modifiers.new("remesh", "REMESH")
    r.mode = "VOXEL"
    r.voxel_size = voxel
    r.use_smooth_shade = True
    s = o.modifiers.new("smooth", "SMOOTH")
    s.iterations = smooth
    s.factor = 0.7
    return _link(o, material, parent)


def tube(points, radii, material, parent=None, name="tube"):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 1.0
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    sp = cu.splines.new("BEZIER")
    sp.bezier_points.add(len(points) - 1)
    for bp, p, r in zip(sp.bezier_points, points, radii):
        bp.co = p
        bp.radius = r
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    return _link(o, material, parent)


def cone(loc, r1, depth, material, parent=None, rot=(0, 0, 0), scale=(1, 1, 1), r2=0.0, bevel=0.02):
    bpy.ops.mesh.primitive_cone_add(vertices=40, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = scale
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = 4
    bpy.ops.object.shade_smooth()
    return _link(o, material, parent)


def eye(loc, r, parent, iris=(0.12, 0.07, 0.05), lid=None, lid_drop=0.0):
    """Eye looking toward -Y, with iris, pupil, glint and optional heavy eyelid."""
    g = empty("eye", loc, parent)
    ball((0, 0, 0), (r, r * 0.8, r), mat("eyewhite", (0.97, 0.97, 0.95), 0.15), g)
    ball((0, -r * 0.68, 0), (r * 0.6, r * 0.2, r * 0.6), mat("iris%s" % (iris,), iris, 0.1), g)
    ball((0, -r * 0.84, 0), (r * 0.34, r * 0.08, r * 0.34), mat("pupil", (0.02, 0.02, 0.03), 0.05), g)
    ball((r * 0.2, -r * 0.93, r * 0.22), (r * 0.13,) * 3, mat("glint", (1, 1, 1), 0.2, emit=2.0), g, seg=16)
    if lid:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24)
        o = bpy.context.object
        me = o.data
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(me)
        cut = 0.95 - lid_drop * 1.3
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut - 0.001], context="VERTS")
        bm.to_mesh(me)
        bm.free()
        o.scale = (r * 1.08, r * 0.92, r * 1.08)
        s = o.modifiers.new("thick", "SOLIDIFY")
        s.thickness = 0.06
        bpy.ops.object.shade_smooth()
        _link(o, lid, g)
    return g


def beak(loc, w, length, h, parent, rgb=(0.98, 0.62, 0.12), open_amt=0.0):
    m = mat("beak%s" % (rgb,), rgb, 0.35)
    g = empty("beak", loc, parent)
    up = blob("upperbeak", [((0, 0, 0), (w, length * 0.45, h * 0.55)),
                            ((0, -length * 0.4, -h * 0.12), (w * 0.55, length * 0.55, h * 0.32)),
                            ((0, -length * 0.8, -h * 0.22), (w * 0.25, length * 0.25, h * 0.2))],
              m, g, voxel=0.015, smooth=8)
    low = empty("jaw", (0, 0, -h * 0.4), g)
    blob("lowerbeak", [((0, -length * 0.15, -h * 0.12), (w * 0.75, length * 0.45, h * 0.24)),
                       ((0, -length * 0.55, -h * 0.1), (w * 0.35, length * 0.3, h * 0.16))],
         m, low, voxel=0.015, smooth=8)
    low.rotation_euler.x = open_amt
    return g


def foot(loc, size, parent, rgb=(0.95, 0.5, 0.15)):
    m = mat("foot%s" % (rgb,), rgb, 0.5)
    g = empty("foot", loc, parent)
    for a in (-0.55, 0, 0.55):
        d = Vector((math.sin(a), -math.cos(a), 0)) * size
        tube([(0, 0, size * 0.25), tuple(d * 0.55 + Vector((0, 0, size * 0.14))), tuple(d + Vector((0, 0, size * 0.09)))],
             [size * 0.17, size * 0.13, size * 0.09], m, g)
    return g


def wing(loc, side, size, material, tip, parent):
    """A tapered wing with layered flight feathers. side = -1 or 1."""
    g = empty("wing", loc, parent)
    blob("wingbase", [((0, 0, -size * 0.25), (size * 0.17, size * 0.3, size * 0.45)),
                      ((side * size * 0.05, size * 0.06, -size * 0.55), (size * 0.12, size * 0.22, size * 0.35))],
         material, g, voxel=0.022, smooth=8)
    for i, dy in enumerate((-0.14, 0.02, 0.18)):
        tube([(side * size * 0.06, dy * size, -size * 0.55), (side * size * 0.09, (dy + 0.07) * size, -size * 0.85),
              (side * size * 0.07, (dy + 0.15) * size, -size * (1.02 + i * 0.05))],
             [size * 0.1, size * 0.075, size * 0.012], tip, g)
    g.rotation_euler.y = -side * 0.12
    return g


def pip(loc=(0, 0, 0)):
    """Baby gosling with a tiny crown. About 1.5 units tall."""
    root = empty("pip", loc)
    down = mat("pip_down", (1.0, 0.82, 0.3), 0.85, sss=0.25)
    blob("pip_body", [((0, 0.05, 0.48), (0.44, 0.46, 0.4)), ((0, 0.3, 0.45), (0.2, 0.3, 0.18)),
                      ((0, -0.02, 0.8), (0.3, 0.3, 0.3))], down, root, voxel=0.028)
    head = empty("pip_head", (0, -0.06, 1.12), root)
    blob("pip_skull", [((0, 0, 0), (0.44, 0.4, 0.39)), ((-0.19, -0.14, -0.13), (0.22, 0.21, 0.18)),
                       ((0.19, -0.14, -0.13), (0.22, 0.21, 0.18))], down, head, voxel=0.028)
    for sx in (-1, 1):
        eye((sx * 0.175, -0.33, 0.04), 0.14, head, iris=(0.2, 0.1, 0.05))
        ball((sx * 0.31, -0.29, -0.13), (0.085, 0.03, 0.055), mat("blush", (1.0, 0.48, 0.4), 0.9), head)
        foot((sx * 0.2, -0.12, 0.0), 0.26, root)
        wing((sx * 0.43, 0.02, 0.72), sx, 0.42, down, mat("pip_tip", (0.98, 0.72, 0.2), 0.85), root)
    beak((0, -0.39, -0.09), 0.14, 0.23, 0.11, head, open_amt=0.18)
    for i in range(5):  # head tuft
        a = (i - 2) * 0.28
        tube([(a * 0.12, 0.1, 0.36), (a * 0.2, 0.13, 0.47), (a * 0.34, 0.2, 0.5)], [0.028, 0.018, 0.003], down, head)
    crown((0.05, -0.04, 0.42), 0.16, head).rotation_euler = (-0.12, 0.18, 0)
    return root


def crown(loc, r, parent):
    gold = mat("gold", (1.0, 0.76, 0.22), 0.22, metal=1.0)
    g = empty("crown", loc, parent)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r, depth=r * 0.55, end_fill_type="NOTHING")
    o = bpy.context.object
    s = o.modifiers.new("thick", "SOLIDIFY")
    s.thickness = r * 0.14
    _link(o, gold, g)
    for i in range(5):
        a = i / 5 * math.tau - math.pi / 2
        p = (math.cos(a) * r * 0.94, math.sin(a) * r * 0.94, r * 0.55)
        cone(p, r * 0.27, r * 0.72, gold, g, bevel=0.006)
        ball((p[0], p[1], r * 0.95), (r * 0.11,) * 3, gold, g, seg=16)
    ball((0, -r * 1.08, 0), (r * 0.17, r * 0.08, r * 0.17), mat("ruby", (0.85, 0.05, 0.15), 0.08), g)
    return g


def coach(loc=(0, 0, 0)):
    """Coach Pigeon: one teardrop body, flat head, heavy lids, cap and whistle. About 2.9 units tall."""
    root = empty("coach", loc)
    grey = mat("pg_grey", (0.55, 0.6, 0.72), 0.75, sss=0.1)
    dark = mat("pg_dark", (0.24, 0.27, 0.4), 0.7)
    blob("coach_body", [((0, 0.05, 0.98), (0.68, 0.66, 0.66)), ((0, -0.16, 1.32), (0.55, 0.52, 0.55)),
                        ((0, -0.02, 1.68), (0.45, 0.43, 0.48)), ((0, -0.08, 1.96), (0.36, 0.35, 0.34)), ((0, 0.45, 0.8), (0.4, 0.5, 0.32)),
                        ((0, 0.82, 0.62), (0.26, 0.42, 0.14))], grey, root, voxel=0.035, smooth=16)
    for i, c in enumerate(((0.1, 0.55, 0.5), (0.42, 0.28, 0.62))):  # iridescent neck bands
        bpy.ops.mesh.primitive_torus_add(major_radius=0.385 - i * 0.035, minor_radius=0.06,
                                         location=(0, -0.05, 1.78 + i * 0.1), rotation=(0.1, 0, 0),
                                         major_segments=64, minor_segments=16)
        o = bpy.context.object
        bpy.ops.object.shade_smooth()
        _link(o, mat("irid%d" % i, c, 0.25, metal=0.6), root)
    head = empty("coach_head", (0, -0.1, 2.2), root)
    blob("coach_skull", [((0, 0, 0), (0.45, 0.43, 0.4)), ((0, -0.08, -0.12), (0.38, 0.38, 0.28))],
         grey, head, voxel=0.028)
    for sx in (-1, 1):
        eye((sx * 0.19, -0.37, 0.05), 0.135, head, iris=(0.95, 0.5, 0.05), lid=grey, lid_drop=0.42)
        tube([(sx * 0.07, -0.53, 0.2), (sx * 0.2, -0.52, 0.245), (sx * 0.35, -0.42, 0.25)],
             [0.028, 0.045, 0.02], dark, head)
        wing((sx * 0.6, 0.03, 1.55), sx, 1.0, grey, dark, root)
        tube([(sx * 0.24, 0.02, 0.45), (sx * 0.27, -0.03, 0.2), (sx * 0.27, -0.05, 0.05)],
             [0.085, 0.065, 0.07], mat("leg", (0.95, 0.45, 0.2), 0.5), root)
        foot((sx * 0.27, -0.07, 0.0), 0.34, root)
    beak((0, -0.45, -0.1), 0.14, 0.3, 0.15, head, rgb=(0.93, 0.66, 0.3))
    ball((0, -0.52, -0.02), (0.11, 0.08, 0.055), mat("cere", (0.95, 0.93, 0.9), 0.6), head)
    red = mat("cap", (0.86, 0.13, 0.17), 0.55)
    cap = empty("cap", (0, 0.04, 0.3), head)
    blob("cap_top", [((0, 0, 0.04), (0.39, 0.39, 0.22)), ((0, -0.02, -0.02), (0.41, 0.41, 0.1))], red, cap, voxel=0.022)
    blob("cap_brim", [((0, -0.4, -0.03), (0.27, 0.2, 0.032))], red, cap, voxel=0.012, smooth=4)
    cap.rotation_euler.x = -0.14
    cord = mat("cord", (0.08, 0.08, 0.1), 0.6)
    tube([(-0.33, -0.27, 1.72), (-0.18, -0.6, 1.48), (0, -0.72, 1.3)], [0.016] * 3, cord, root)
    tube([(0.33, -0.27, 1.72), (0.18, -0.6, 1.48), (0, -0.72, 1.3)], [0.016] * 3, cord, root)
    silver = mat("silver", (0.82, 0.84, 0.88), 0.18, metal=1.0)
    ball((0, -0.75, 1.21), (0.11, 0.09, 0.1), silver, root)
    tube([(0.04, -0.75, 1.25), (0.2, -0.77, 1.25)], [0.05, 0.043], silver, root)
    return root


def _person(root, skin, shirt, trousers, shoe, height=1.0):
    for sx in (-1, 1):
        tube([(sx * 0.19, 0, 0.86), (sx * 0.2, -0.01, 0.5), (sx * 0.21, 0, 0.17)], [0.155, 0.125, 0.11], trousers, root)
        blob("shoe", [((sx * 0.22, -0.1, 0.11), (0.16, 0.27, 0.11)), ((sx * 0.21, 0.02, 0.15), (0.13, 0.14, 0.12))],
             shoe, root, voxel=0.018)


def _arm(root, sx, sleeve, skin, z, hand=(0.66, -0.06, 0.82)):
    hx, hy, hz = hand
    tube([(sx * 0.18, 0, z - 0.06), (sx * 0.34, 0, z + 0.02), (sx * 0.55, 0.02, (z + hz) / 2 + 0.06), (sx * hx, hy, hz + 0.1)],
         [0.16, 0.16, 0.11, 0.085], sleeve, root)
    blob("hand", [((sx * hx, hy, hz), (0.11, 0.1, 0.12)), ((sx * (hx - 0.08), hy - 0.06, hz + 0.02), (0.05, 0.05, 0.08))],
         skin, root, voxel=0.014)


def kid(loc=(0, 0, 0)):
    """'You': big-headed kid in a hoodie. About 2.6 units tall."""
    root = empty("you", loc)
    skin = mat("skin", (0.96, 0.72, 0.56), 0.6, sss=0.3)
    hoodie = mat("hoodie", (0.12, 0.6, 0.62), 0.85)
    jeans = mat("jeans", (0.18, 0.24, 0.42), 0.8)
    white = mat("white", (0.95, 0.95, 0.96), 0.5)
    _person(root, skin, hoodie, jeans, white)
    blob("torso", [((0, 0, 1.02), (0.42, 0.31, 0.3)), ((0, 0, 1.33), (0.37, 0.28, 0.3))], hoodie, root, voxel=0.025)
    blob("hood", [((0, 0.19, 1.55), (0.33, 0.22, 0.15))], hoodie, root, voxel=0.02)
    for sx in (-1, 1):
        _arm(root, sx, hoodie, skin, 1.44)
        tube([(sx * 0.09, -0.27, 1.5), (sx * 0.11, -0.33, 1.3), (sx * 0.11, -0.335, 1.15)], [0.017] * 3, white, root)
    head = empty("you_head", (0, -0.02, 2.02), root)
    blob("you_skull", [((0, 0, 0.02), (0.53, 0.48, 0.49)), ((0, -0.07, -0.18), (0.43, 0.4, 0.32))],
         skin, head, voxel=0.028)
    hair = mat("hair", (0.22, 0.11, 0.06), 0.65)
    for sx in (-1, 1):
        ball((sx * 0.53, 0.02, -0.06), (0.09, 0.07, 0.13), skin, head)
        eye((sx * 0.2, -0.43, -0.02), 0.135, head, iris=(0.16, 0.35, 0.45))
        tube([(sx * 0.09, -0.54, 0.16), (sx * 0.2, -0.545, 0.215), (sx * 0.33, -0.47, 0.19)], [0.018, 0.028, 0.012], hair, head)
        ball((sx * 0.31, -0.405, -0.2), (0.09, 0.03, 0.055), mat("blush", (1.0, 0.48, 0.4), 0.9), head)
    ball((0, -0.495, -0.14), (0.075, 0.075, 0.065), skin, head)
    tube([(-0.12, -0.458, -0.275), (0, -0.485, -0.31), (0.12, -0.458, -0.275)], [0.012, 0.024, 0.012],
         mat("mouth", (0.45, 0.1, 0.12), 0.5), head)
    blob("hair_cap", [((0, 0.09, 0.2), (0.57, 0.5, 0.4)), ((0, 0.24, -0.02), (0.53, 0.36, 0.43)),
                      ((-0.2, -0.22, 0.44), (0.27, 0.25, 0.15)), ((0.12, -0.27, 0.46), (0.3, 0.24, 0.16)),
                      ((0.34, -0.16, 0.38), (0.21, 0.23, 0.15))], hair, head, voxel=0.028, smooth=6)
    tube([(0.05, -0.05, 0.56), (0.12, -0.2, 0.74), (0.3, -0.3, 0.7)], [0.1, 0.065, 0.008], hair, head)
    return root


def principal(loc=(0, 0, 0)):
    """Principal: tall, pear-shaped, moustache and glasses. About 3.3 units tall."""
    root = empty("principal", loc)
    skin = mat("pskin", (0.88, 0.6, 0.45), 0.6, sss=0.3)
    suit = mat("suit", (0.3, 0.2, 0.48), 0.8)
    black = mat("black", (0.06, 0.05, 0.08), 0.4)
    _person(root, skin, suit, mat("ptrou", (0.17, 0.13, 0.25), 0.8), black)
    blob("ptorso", [((0, 0, 1.12), (0.56, 0.43, 0.42)), ((0, 0, 1.62), (0.4, 0.31, 0.45)),
                    ((0, 0, 2.0), (0.42, 0.27, 0.2))], suit, root, voxel=0.028)
    blob("shirt", [((0, -0.262, 1.85), (0.13, 0.05, 0.27))], mat("white", (0.95, 0.95, 0.96), 0.5), root, voxel=0.012)
    tube([(0, -0.33, 2.02), (0, -0.375, 1.72), (0, -0.4, 1.42)], [0.035, 0.075, 0.012], mat("tie", (0.95, 0.72, 0.1), 0.4), root)
    for sx in (-1, 1):
        _arm(root, sx, suit, skin, 2.0, hand=(0.74, -0.06, 1.12))
    head = empty("p_head", (0, -0.02, 2.62), root)
    blob("p_skull", [((0, 0, 0.1), (0.34, 0.33, 0.42)), ((0, -0.05, -0.14), (0.38, 0.35, 0.28))], skin, head, voxel=0.025)
    grey = mat("phair", (0.72, 0.72, 0.76), 0.6)
    for sx in (-1, 1):
        ball((sx * 0.37, 0.01, -0.02), (0.07, 0.06, 0.11), skin, head)
        blob("side", [((sx * 0.3, 0.1, 0.12), (0.12, 0.22, 0.2))], grey, head, voxel=0.02)
        eye((sx * 0.13, -0.31, 0.08), 0.08, head, lid=skin, lid_drop=0.28)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.115, minor_radius=0.014, location=(sx * 0.135, -0.41, 0.08),
                                         rotation=(math.pi / 2, 0, 0), major_segments=48)
        _link(bpy.context.object, black, head)
        tube([(sx * 0.04, -0.37, 0.25), (sx * 0.15, -0.38, 0.29), (sx * 0.26, -0.32, 0.26)], [0.02, 0.032, 0.012], grey, head)
        tube([(sx * 0.01, -0.45, -0.15), (sx * 0.14, -0.45, -0.19), (sx * 0.3, -0.35, -0.13)], [0.065, 0.055, 0.006], grey, head)
    tube([(-0.025, -0.41, 0.09), (0.025, -0.41, 0.09)], [0.012, 0.012], black, head)
    ball((0, -0.4, -0.04), (0.09, 0.1, 0.1), skin, head)
    return root
