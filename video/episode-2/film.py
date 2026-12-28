"""Episode 2 animation.  python film.py OUT_DIR [--preview] [--shots 1,2]"""
import argparse, math, os, random, sys
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import chars
from chars import mat, ball, blob, tube, cone, empty, _link

FPS = 12
TAU = math.tau


# ---------------------------------------------------------------- helpers
def smooth(a, b, x):
    x = min(max((x - a) / (b - a), 0.0), 1.0)
    return x * x * (3 - 2 * x)


def lerp(a, b, k):
    return Vector(a).lerp(Vector(b), k)


def kids_of(o, prefix):
    out = []
    for c in o.children:
        if c.name.startswith(prefix):
            out.append(c)
        out += kids_of(c, prefix)
    return out


def box(loc, size, material, rot=(0, 0, 0), bevel=0.03, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        m = o.modifiers.new("b", "BEVEL")
        m.width, m.segments = bevel, 3
    return _link(o, material, parent)


def area(loc, power, size, color, look=(0, 0, 1.2)):
    li = bpy.data.lights.new("a", "AREA")
    li.energy, li.size, li.color = power, size, color
    o = bpy.data.objects.new("a", li)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


class Cam:
    def __init__(self, lens=50):
        c = bpy.data.cameras.new("c")
        c.lens = lens
        self.o = bpy.data.objects.new("c", c)
        bpy.context.collection.objects.link(self.o)
        bpy.context.scene.camera = self.o

    def at(self, pos, target, roll=0.0):
        self.o.location = pos
        q = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y")
        e = q.to_euler()
        e.rotate_axis("Z", roll)
        self.o.rotation_euler = e


def setup(world=(0.25, 0.2, 0.4), strength=0.7, res=(540, 960), samples=12):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.use_persistent_data = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = -0.1
    w = bpy.data.worlds.new("w")
    sc.world = w
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (*world, 1)
    bg.inputs["Strength"].default_value = strength


def lights(warm=(1.0, 0.9, 0.78), key=450, rim=(1.0, 0.5, 0.75)):
    area((-3.5, -4, 5), key, 3, warm)
    area((4.5, -2.5, 2.5), key * 0.28, 4, (0.65, 0.78, 1.0))
    area((2.5, 2.0, 4.5), key * 0.6, 2, rim)


def room(wall=(0.98, 0.8, 0.55), floor=(0.72, 0.45, 0.3), window=True):
    bpy.ops.mesh.primitive_plane_add(size=40)
    _link(bpy.context.object, mat("floor", floor, 0.6))
    box((0, 3.6, 4), (20, 0.2, 9), mat("wall", wall, 0.9), bevel=0)
    panes = []
    if window:
        frame = mat("frame", (0.97, 0.95, 0.9), 0.5)
        sky = mat("sky", (0.55, 0.78, 1.0), 0.3, emit=1.1)
        for cx in (-2.3, 2.3):
            box((cx, 3.45, 3.3), (2.0, 0.08, 2.4), frame)
            for dx in (-0.45, 0.45):
                for dz in (-0.55, 0.55):
                    panes.append(box((cx + dx, 3.38, 3.3 + dz), (0.82, 0.05, 1.0), sky, bevel=0.01))
    return panes


def recolor(root, old, new):
    for o in root.children_recursive:
        if o.type in {"MESH", "CURVE"}:
            for i, m in enumerate(o.data.materials):
                if m and m.name == old:
                    o.data.materials[i] = new


def desk(x=0.0, y=0.0, top=1.15, w=1.9):
    wood = mat("wood", (0.62, 0.38, 0.2), 0.45)
    box((x, y, top), (w, 0.95, 0.12), wood)
    for sx in (-1, 1):
        box((x + sx * (w / 2 - 0.1), y, top / 2), (0.1, 0.8, top), mat("steel", (0.45, 0.47, 0.55), 0.3, metal=0.8))


def backpack(loc):
    g = empty("backpack", loc)
    red = mat("pack", (0.92, 0.22, 0.28), 0.7)
    dk = mat("packdk", (0.55, 0.1, 0.18), 0.7)
    blob("packbody", [((0, 0, 0.36), (0.52, 0.34, 0.36)), ((0, 0, 0.55), (0.46, 0.3, 0.26))], red, g, voxel=0.03)
    blob("pocket", [((0, -0.3, 0.26), (0.33, 0.12, 0.19))], dk, g, voxel=0.02)
    flap = empty("flap", (0, 0.2, 0.78), g)
    blob("flapm", [((0, -0.22, 0.02), (0.45, 0.32, 0.09))], dk, flap, voxel=0.018)
    tube([(-0.2, 0.18, 0.75), (0, 0.22, 1.02), (0.2, 0.18, 0.75)], [0.035] * 3, dk, g)
    return g


def fries(loc, s=1.0):
    g = empty("fries", loc)
    random.seed(7)
    silver = mat("tray", (0.8, 0.82, 0.86), 0.22, metal=1.0)
    half = []
    for sx in (-1, 1):
        h = empty("half%d" % (sx > 0), (0, 0, 0), g)
        half.append(h)
        box((sx * 0.45 * s, 0, 0.03), (0.9 * s, 0.75 * s, 0.07), silver, parent=h)
        box((sx * 0.38 * s, 0, 0.25 * s), (0.45 * s, 0.34 * s, 0.4 * s), mat("carton", (0.9, 0.1, 0.12), 0.5), parent=h)
        for _ in range(38):
            x = sx * 0.38 * s + random.uniform(-0.18, 0.18) * s
            box((x, random.uniform(-0.13, 0.13) * s, (0.52 + random.uniform(0, 0.24)) * s),
                (0.055 * s, 0.055 * s, 0.46 * s), mat("fry", (1.0, 0.8, 0.2), 0.55, emit=0.12),
                rot=(random.uniform(-0.25, 0.25), random.uniform(-0.25, 0.25), 0), bevel=0.008, parent=h)
    return g, half


def goose(loc, s=1.0):
    g = empty("goose", loc)
    white = mat("goosew", (0.96, 0.95, 0.92), 0.75)
    blob("gbody", [((0, 0.15, 0.5), (0.36, 0.5, 0.32)), ((0, 0.55, 0.6), (0.14, 0.25, 0.12))], white, g, voxel=0.04, smooth=8)
    neck = empty("neck", (0, -0.12, 0.62), g)
    tube([(0, 0, 0), (0, -0.14, 0.34), (0, -0.04, 0.68)], [0.17, 0.11, 0.1], white, neck)
    blob("ghead", [((0, -0.08, 0.76), (0.18, 0.2, 0.17))], white, neck, voxel=0.025, smooth=4)
    cone((0, -0.34, 0.73), 0.085, 0.26, mat("gbeak", (1.0, 0.55, 0.1), 0.4), neck, rot=(math.pi / 2, 0, 0))
    for sx in (-1, 1):
        ball((sx * 0.13, -0.19, 0.82), (0.035,) * 3, mat("black", (0.03, 0.03, 0.05), 0.2), neck, seg=12)
        tube([(sx * 0.13, 0.1, 0.3), (sx * 0.14, 0.05, 0.0)], [0.045, 0.045], mat("gleg", (1.0, 0.55, 0.1), 0.5), g)
    g.scale = (s, s, s)
    return g


def classroom(others=True):
    panes = room()
    box((0, 3.45, 2.2), (1.9, 0.08, 1.2), mat("board", (0.1, 0.34, 0.27), 0.8))
    mates = []
    if others:
        cols = [(0.95, 0.7, 0.2), (0.85, 0.35, 0.5), (0.45, 0.7, 0.3), (0.55, 0.4, 0.85)]
        for i, (x, y) in enumerate(((-1.55, 1.7), (1.55, 1.7), (-0.6, 2.6), (0.75, 2.6))):
            k = chars.kid((x, y, 0))
            k.scale = (0.72,) * 3
            recolor(k, "hoodie", mat("hood%d" % i, cols[i], 0.85))
            recolor(k, "hair", mat("hair%d" % i, [(0.95, 0.72, 0.3), (0.06, 0.04, 0.05), (0.75, 0.28, 0.1), (0.4, 0.25, 0.15)][i], 0.65))
            if i % 2:
                recolor(k, "skin", mat("skin%d" % i, (0.55, 0.34, 0.24), 0.6, sss=0.3))
            desk(x, y - 0.45, 0.82, 1.1)
            mates.append(k)
    return panes, mates


# ---------------------------------------------------------------- shots
def s1():
    setup(); lights()
    _, mates = classroom()
    you = chars.kid((-0.55, 0.55, 0))
    desk(0.1, -0.2)
    pack = backpack((0.55, -0.3, 1.21))
    cam = Cam(46)
    head = kids_of(you, "you_head")[0]

    def up(t, u):
        hop = max(0, math.sin(t * TAU * 1.5)) if t < 1.4 else max(0, math.sin((t - 1.4) * TAU * 2.2)) * 0.6
        pack.location.z = 1.21 + hop * 0.42
        pack.rotation_euler.y = math.sin(t * 17) * 0.22
        pack.scale = (1 + 0.1 * (1 - hop), 1, 1 - 0.08 * (1 - hop) + 0.1 * hop)
        head.rotation_euler = (0.18 * smooth(0.3, 0.8, t), 0, 0.35 * smooth(0.3, 0.8, t))
        for i, m in enumerate(mates):
            h = kids_of(m, "you_head")[0]
            h.rotation_euler.z = (0.7 if m.location.x < 0 else -0.7) * smooth(0.6 + i * 0.12, 1.1 + i * 0.12, t)
        cam.at(lerp((0.5, -8.2, 3.0), (0.35, -6.6, 2.7), smooth(0, 3, t)), (0, 0, 1.75))
    return up


def s2():
    setup(); lights()
    classroom(others=False)
    desk(0, 0)
    pack = backpack((0, 0, 1.21))
    p = chars.pip((0, -0.02, 1.2))
    p.scale = (0.6,) * 3
    flap = kids_of(pack, "flap")[0]
    head = kids_of(p, "pip_head")[0]
    jaw = kids_of(p, "jaw")[0]
    cam = Cam(62)

    def up(t, u):
        flap.rotation_euler.x = -2.1 * smooth(0.2, 0.9, t)
        rise = smooth(0.8, 2.0, t)
        p.location.z = 0.98 + rise * 0.74
        head.rotation_euler.y = 0.3 * math.sin(t * 2.2) * smooth(2, 2.6, t)
        talk = 2.7 < t < 4.3
        jaw.rotation_euler.x = 0.2 + (0.4 * abs(math.sin(t * 13)) if talk else 0)
        cam.at(lerp((0, -6.0, 2.9), (0, -4.2, 2.45), smooth(0.5, 4.5, t)), (0, 0, lerp((0, 0, 1.8), (0, 0, 2.1), rise).z))
    return up


def _whistle(c):
    return [o for o in c.children if o.type in {"MESH", "CURVE"} and o.data.materials
            and o.data.materials[0].name in ("silver", "cord")]


def s3():
    setup(); lights()
    classroom(others=False)
    c = chars.coach((0, 0.2, 0))
    parts = _whistle(c)
    base = {o: o.location.copy() for o in parts}
    eyes = kids_of(c, "eye")
    head = kids_of(c, "coach_head")[0]
    cam = Cam(55)

    def up(t, u):
        shock = smooth(0.7, 1.0, t)
        for e in eyes:
            e.scale = (1 + 0.28 * shock,) * 3
        head.location.z = 2.2 + 0.12 * shock + 0.02 * math.sin(t * 30) * shock
        fall = max(0.0, t - 1.5)
        for o in parts:
            if o.data.materials[0].name == "cord":
                o.hide_render = fall > 0.05
            else:
                o.location.z = base[o].z - min(1.12, 0.22 * fall * fall)
                o.location.y = base[o].y - min(0.35, 0.2 * fall)
                o.rotation_euler.y = fall * 0.5
        cam.at(lerp((0.9, -7.0, 2.3), (0.5, -5.9, 2.0), smooth(0, 5, t)), (0, 0, 1.55))
    return up


def s4():
    setup((0.05, 0.02, 0.1), 0.6)
    room(wall=(0.55, 0.3, 0.6), floor=(0.25, 0.14, 0.3), window=False)
    area((-1.6, -2.2, 0.25), 130, 0.4, (1.0, 0.6, 0.35), (0, 0, 2.2))
    area((3.5, -1.5, 3), 60, 2, (0.4, 0.55, 1.0))
    area((-2.5, 2.0, 4), 200, 1.5, (1.0, 0.25, 0.55))
    c = chars.coach((0, 0.3, 0))
    head = kids_of(c, "coach_head")[0]
    shadow = blob("shade", [((0, 0, 0), (1.0, 0.02, 0.9)), ((0, 0, -1.1), (1.5, 0.02, 1.2))],
                  mat("shade", (0.05, 0.01, 0.09), 1.0), voxel=0.05, smooth=4)
    cam = Cam(70)

    def up(t, u):
        k = smooth(0, 6, t)
        shadow.location = (1.0, 3.45, 2.2 + 1.5 * k)
        shadow.scale = (1 + k * 0.7, 1, 1 + k * 0.7)
        head.rotation_euler = (0.14 * smooth(0, 1.5, t), 0, -0.12 + 0.24 * smooth(2.5, 4, t))
        cam.at(lerp((0.2, -7.0, 1.7), (0, -4.9, 1.95), k), (0, 0, 2.15), roll=0.05 * k)
    return up


def s5():
    setup(); lights()
    classroom(others=False)
    desk(0.95, -0.1, 0.9, 1.3)
    c = chars.coach((-0.62, 0.3, 0))
    c.rotation_euler.z = 0.45
    p = chars.pip((0.85, -0.15, 0.96))
    p.scale = (0.72,) * 3
    wing = [w for w in kids_of(c, "wing") if w.location.x > 0 and w.name.startswith("wing")][0]
    feather = empty("feather", (0, 0, 0))
    tube([(0, 0, 0), (0.05, 0, 0.35), (0.16, 0, 0.66)], [0.015, 0.012, 0.004], mat("quill", (0.95, 0.95, 1), 0.6), feather)
    blob("vane", [((0.08, 0, 0.42), (0.11, 0.025, 0.3))], mat("vane", (0.5, 0.75, 0.98), 0.7), feather,
         voxel=0.012, smooth=3).rotation_euler.y = 0.0
    body = kids_of(p, "pip_body")[0]
    head = kids_of(p, "pip_head")[0]
    cam = Cam(52)

    def up(t, u):
        r = smooth(0.3, 1.1, t)
        wing.rotation_euler.y = -0.12 - 2.0 * r
        feather.location = (0.42, -0.3, 1.25 + 0.55 * r)
        feather.rotation_euler.y = 0.18 * math.sin(t * 6) * r
        inhale = smooth(2.6, 5.6, t)
        body.scale = (1 + 0.3 * inhale, 1 + 0.3 * inhale, 1 + 0.12 * inhale)
        head.location.z = 1.12 + 0.14 * inhale
        head.rotation_euler.x = -0.35 * inhale
        cam.at(lerp((0, -8.0, 2.6), (0.35, -6.4, 2.3), smooth(0, 6, t)), (0.1, 0, 1.6))
    return up


def s6():
    setup(); lights()
    panes, _ = classroom(others=False)
    desk(0, -0.1)
    p = chars.pip((0, -0.15, 1.21))
    head = kids_of(p, "pip_head")[0]
    jaw = kids_of(p, "jaw")[0]
    random.seed(3)
    vel = [(Vector((random.uniform(-2, 2), random.uniform(-4.5, -1.5), random.uniform(-0.5, 3))),
            random.uniform(-7, 7)) for _ in panes]
    home = [o.location.copy() for o in panes]
    papers = [(box((0, 3, -2), (0.28, 0.02, 0.36), mat("paper", (0.98, 0.98, 0.95), 0.8), bevel=0),
               Vector((random.uniform(-2.5, 2.5), random.uniform(-1.5, 2.5), random.uniform(1.3, 4.5))),
               random.uniform(-9, 9)) for _ in range(34)]
    rings = []
    for i in range(3):
        bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.018, rotation=(math.pi / 2, 0, 0), major_segments=72)
        rings.append(_link(bpy.context.object, mat("ring", (1, 0.95, 0.7), 0.5, emit=3.0)))
    cam = Cam(45)

    def up(t, u):
        honk = 0.35 < t % 1.9 < 1.35
        jaw.rotation_euler.x = 0.9 if honk else 0.15
        head.rotation_euler.x = -0.4 if honk else 0
        p.scale = (1.0, 1, 1.12 if honk else 0.96)
        burst = max(0.0, t - 0.45)
        for o, h, (v, spin) in zip(panes, home, vel):
            o.location = h + v * burst + Vector((0, 0, -1.6 * burst * burst))
            o.rotation_euler = (spin * burst * 0.6, spin * burst, spin * burst * 0.3)
        for i, (o, v, spin) in enumerate(papers):
            k = max(0.0, burst - i * 0.015)
            o.location = Vector((0, 1.0, 1.4)) + v * min(k, 1.6) * 0.8 + Vector((0, 0, -0.35 * k * k)) if k else Vector((0, 3, -3))
            o.rotation_euler = (spin * k * 0.5, spin * k, spin * k * 0.4)
        for i, r in enumerate(rings):
            k = (t * 1.6 + i / 3) % 1
            r.location = (0, -0.6 - k, 2.3)
            r.scale = (0.3 + k * 2.2,) * 3
            r.hide_render = not honk
        sh = 0.12 * math.sin(t * 61) * (1 if honk else 0.2)
        cam.at((sh, -7.2, 2.7 + sh * 0.6), (sh * 0.5, 0, 2.2), roll=sh * 0.4)
    return up


def s7():
    setup((0.95, 0.35, 0.3), 0.55)
    area((-8, -6, 9), 2500, 4, (1.0, 0.75, 0.5), (0, 8, 0))
    area((8, 12, 8), 1800, 4, (0.9, 0.3, 0.7), (0, 6, 0))
    random.seed(11)
    bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, -7))
    _link(bpy.context.object, mat("street", (0.16, 0.1, 0.24), 0.9))
    for i in range(30):
        x, y = random.uniform(-16, 16), random.uniform(16, 34)
        h = random.uniform(5, 15)
        box((x, y, h / 2 - 7), (2.4, 2.4, h), mat("bld%d" % (i % 3), [(0.3, 0.18, 0.42), (0.42, 0.2, 0.4), (0.22, 0.17, 0.38)][i % 3], 0.8), bevel=0.05)
        for _ in range(7):
            box((x + random.uniform(-0.9, 0.9), y - 1.23, random.uniform(-4, h - 8)), (0.28, 0.04, 0.4),
                mat("lit", (1.0, 0.82, 0.4), 0.5, emit=2.2), bevel=0)
    geese = []
    proto = goose((0, 0, -30))
    for row, (y, z) in enumerate(((0.0, 0.0), (3.4, -0.3), (7.0, -0.55), (11.0, -0.75))):
        box((0, y, z - 0.45), (26, 1.7, 0.9), mat("roof", (0.5, 0.27, 0.36), 0.8), bevel=0.08)
        for i in range(-3 - row, 4 + row):
            g = proto.copy()
            bpy.context.collection.objects.link(g)

            def dup(src, parent):
                for ch in src.children:
                    d = ch.copy()
                    bpy.context.collection.objects.link(d)
                    d.parent = parent
                    dup(ch, d)
            dup(proto, g)
            g.location = (i * 1.25 + (row % 2) * 0.6 + random.uniform(-0.15, 0.15), y, z)
            geese.append((g, row * 0.55 + random.uniform(0, 0.5), random.uniform(-0.25, 0.25)))
    cam = Cam(40)

    def up(t, u):
        for g, delay, yaw in geese:
            k = smooth(delay + 0.3, delay + 0.7, t)
            neck = [c for c in g.children if c.name.startswith("neck")][0]
            neck.rotation_euler.x = 1.45 * (1 - k)
            g.scale = (1, 1, 0.8 + 0.2 * k)
            g.rotation_euler.z = math.pi * (1 - smooth(delay + 1.6, delay + 2.1, t)) * 0.8 + yaw
        k = smooth(0, 7, t)
        cam.at(lerp((0, -5.0, 1.9), (0, -10.5, 5.6), k), lerp((0, 0, 0.9), (0, 6, 0.3), k))
    return up


def office():
    room(wall=(0.45, 0.62, 0.55), floor=(0.5, 0.3, 0.22))
    for x, z in ((-0.55, 3.6), (0.35, 3.9)):
        box((x, 3.45, z), (0.7, 0.06, 0.55), mat("cert", (0.98, 0.93, 0.7), 0.6))


def s8():
    setup(); lights()
    office()
    pr = chars.principal((0, 0.85, 0))
    desk(0, -0.1, 1.2, 3.0)
    g, _ = fries((0, -0.1, 1.27), 0.95)
    p = chars.pip((-1.05, -0.2, 1.26))
    p.scale = (0.45,) * 3
    head = kids_of(pr, "p_head")[0]
    cam = Cam(48)

    def up(t, u):
        push = smooth(1.2, 3.4, t)
        g.location = lerp((0.2, 0.25, 1.27), (0.35, -0.55, 1.27), push)
        lean = smooth(1.0, 3.2, t)
        pr.rotation_euler.x = 0.17 * lean
        head.rotation_euler.y = 0.12 * math.sin(t * 2.6)
        head.location.z = 2.62 + (0.035 * abs(math.sin(t * 9)) if t < 5 else 0)
        cam.at(lerp((0.3, -8.4, 3.4), (0.15, -7.0, 3.0), smooth(0, 7, t)), (0, 0, 2.05))
    return up


def s9():
    setup(); lights(key=380)
    office()
    you = chars.kid((0, 0.3, 0))
    p = chars.pip((0.82, -0.3, 1.25))
    p.scale = (0.52,) * 3
    desk(0, -0.35, 1.18, 2.8)
    eyes = kids_of(you, "eye")
    head = kids_of(you, "you_head")[0]
    phead = kids_of(p, "pip_head")[0]
    sweat = blob("sweat", [((0, 0, 0), (0.05, 0.04, 0.06)), ((0, 0, 0.07), (0.022, 0.018, 0.04))],
                 mat("water", (0.6, 0.85, 1.0), 0.05, emit=0.4), voxel=0.008, smooth=3)
    cam = Cam(72)

    def up(t, u):
        look = 0.4 * math.sin(t * 1.9)
        for e in eyes:
            e.rotation_euler.z = look
        head.rotation_euler = (0, 0.1 * math.sin(t * 1.1), look * 0.2)
        phead.rotation_euler.z = -0.5 * smooth(1.5, 2.3, t)
        phead.rotation_euler.y = -0.2 * smooth(3, 3.8, t)
        sweat.location = (-0.42, -0.2, 2.42 - 0.42 * ((t / 3) % 1))
        cam.at(lerp((0.35, -7.0, 2.4), (0.15, -4.7, 2.15), smooth(0, 6, t)), (0.12, 0, 2.0))
    return up


def s10():
    setup((0.12, 0.06, 0.2), 0.7); lights(key=260)
    office()
    desk(0, 0, 1.0, 3.2)
    p = chars.pip((-0.75, 0, 1.06))
    p.scale = (0.85,) * 3
    p.rotation_euler.z = 0.55
    _, halves = fries((0.8, -0.2, 1.07), 0.85)
    beam = mat("laser", (1.0, 0.12, 0.2), 0.4, emit=9.0)
    tears = mat("water", (0.55, 0.85, 1.0), 0.05, emit=0.7)
    beams = [tube([(0, 0, 0), (0, 0, 0.5), (0, 0, 1)], [0.028] * 3, beam) for _ in range(2)]
    drops = [(blob("tear%d" % i, [((0, 0, 0), (0.05, 0.045, 0.06)), ((0, 0, 0.07), (0.022, 0.02, 0.045))],
                   tears, voxel=0.008, smooth=3), i) for i in range(8)]
    head = kids_of(p, "pip_head")[0]
    eyes = kids_of(p, "eye")
    cam = Cam(52)

    def up(t, u):
        sob = smooth(0.2, 1.2, t)
        head.rotation_euler = (0.18 * sob, 0.08 * math.sin(t * 11) * sob, 0)
        bpy.context.view_layer.update()
        fire = smooth(2.0, 2.2, t) * (1 - smooth(4.3, 4.5, t))
        sweep = smooth(2.1, 4.0, t)
        for e, b in zip(eyes, beams):
            a = e.matrix_world @ Vector((0, -0.14, 0))
            end = Vector((0.8 + 0.06 * (1 if a.x > -0.7 else -1), -0.55, 2.0 - 1.0 * sweep))
            pts = b.data.splines[0].bezier_points
            for bp, k in zip(pts, (0, 0.5, 1)):
                bp.co = a.lerp(end, k)
                bp.handle_left_type = bp.handle_right_type = "AUTO"
            b.hide_render = fire < 0.5
        for d, i in drops:
            k = (t * 1.3 + i / 8) % 1
            e = eyes[i % 2].matrix_world @ Vector((0, -0.1, -0.1))
            side = -1 if i % 2 == 0 else 1
            d.location = e + Vector((side * 0.4 * k, -0.15 * k, 0.25 * k - 1.0 * k * k))
            d.hide_render = not (0.7 < t < 2.0 or t > 4.5)
        split = smooth(3.8, 4.7, t)
        for h, side in zip(halves, (-1, 1)):
            h.location = (side * 0.28 * split, 0, -0.06 * split)
            h.rotation_euler.y = side * 0.28 * split
        sh = 0.04 * math.sin(t * 55) * fire
        cam.at((0.1 + sh, -6.6, 2.7), (0.05, 0, 1.75 + sh))
    return up


def s11():
    setup((0.02, 0.01, 0.05), 0.6)
    area((-3, -4, 3), 70, 3, (0.5, 0.55, 1.0))
    area((0, 2.8, 4.2), 500, 2, (1.0, 0.45, 0.2), (0, 3.5, 1.5))
    bpy.ops.mesh.primitive_plane_add(size=40)
    _link(bpy.context.object, mat("floor", (0.3, 0.2, 0.34), 0.5))
    wall = mat("dwall", (0.35, 0.25, 0.48), 0.9)
    for sx in (-1, 1):
        box((sx * 5.1, 1.5, 4), (8, 0.3, 9), wall, bevel=0)
    box((0, 1.5, 6.6), (2.2, 0.3, 4.8), wall, bevel=0)
    box((0, 4.6, 2.5), (8, 0.1, 6), mat("glow", (1.0, 0.45, 0.25), 0.9, emit=1.6), bevel=0)
    hinge = empty("hinge", (-1.1, 1.4, 0))
    box((1.1, 0, 2.1), (2.2, 0.12, 4.2), mat("door", (0.5, 0.28, 0.16), 0.5), parent=hinge)
    ball((1.95, -0.12, 2.0), (0.09,) * 3, mat("gold", (1.0, 0.76, 0.22), 0.22, metal=1.0), hinge)
    dark = mat("sil", (0.015, 0.008, 0.02), 1.0)
    dad = empty("dad", (0.15, 2.7, 0))
    blob("dbody", [((0, 0, 0.7), (0.85, 0.5, 0.8)), ((0, -0.05, 1.7), (0.4, 0.35, 0.7)),
                   ((0, -0.2, 2.6), (0.3, 0.3, 0.55)), ((0, -0.3, 3.15), (0.5, 0.45, 0.45)),
                   ((0, -0.8, 3.0), (0.2, 0.42, 0.14))], dark, dad, voxel=0.05)
    cr = chars.crown((0, -0.3, 3.72), 0.38, dad)
    eyem = mat("dadeye", (1.0, 0.85, 0.2), 0.3, emit=12.0)
    eye = ball((-0.22, -0.74, 3.25), (0.1, 0.04, 0.075), eyem, dad)
    p = chars.pip((0.75, -0.9, 0))
    p.scale = (0.62,) * 3
    p.rotation_euler.z = math.pi - 0.55
    cam = Cam(40)

    def up(t, u):
        for k0 in (0.3, 0.8):
            pass
        knock = sum(max(0, 1 - abs(t - k) * 9) for k in (0.35, 0.75, 1.15))
        opening = smooth(1.5, 3.2, t)
        hinge.rotation_euler.z = 1.9 * opening
        hinge.location.y = 1.4 - 0.05 * knock
        dad.location.y = 3.1 - 0.9 * smooth(2.4, 4.4, t)
        eye.hide_render = not (t > 3.1 and not 3.9 < t < 4.05)
        cam.at(lerp((0, -8.0, 1.9), (0, -6.4, 1.6), smooth(0, 5, t)) + Vector((0.05 * knock, 0, 0)), (0, 1.0, 2.25))
    return up


SHOTS = [(0, 3, s1), (3, 8, s2), (8, 13, s3), (13, 19, s4), (19, 25, s5), (25, 29, s6),
         (29, 36, s7), (36, 43, s8), (43, 49, s9), (49, 55, s10), (55, 60, s11)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--shots", default="")
    ap.add_argument("--at", type=float, default=0.65)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    want = [int(x) for x in a.shots.split(",") if x] or list(range(1, len(SHOTS) + 1))
    for n in want:
        start, end, build = SHOTS[n - 1]
        dur = end - start
        frames = range(start * FPS, end * FPS)
        todo = [f for f in frames if not os.path.exists(os.path.join(a.out, "f%04d.png" % f))]
        if not a.preview and not todo:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        chars._mats.clear()
        up = build()
        if a.preview:
            sc = bpy.context.scene
            sc.render.resolution_percentage = 50
            sc.cycles.samples = 12
            up(dur * a.at, a.at)
            sc.render.filepath = os.path.join(a.out, "p%02d.png" % n)
            bpy.ops.render.render(write_still=True)
        else:
            for f in todo:
                t = (f - start * FPS) / FPS
                up(t, t / dur)
                tmp = os.path.join(a.out, "tmp_%04d.png" % f)
                bpy.context.scene.render.filepath = tmp
                bpy.ops.render.render(write_still=True)
                os.replace(tmp, os.path.join(a.out, "f%04d.png" % f))
        print("SHOT %d done" % n, flush=True)


if __name__ == "__main__":
    main()
