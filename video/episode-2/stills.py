"""Render the character line-up: python stills.py OUT_DIR"""
import os, sys, math
import bpy
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import chars


def studio(res=(540, 720), samples=48):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = 0.25
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.09, 0.07, 0.2, 1)
    bg.inputs["Strength"].default_value = 1.0
    bpy.ops.mesh.primitive_plane_add(size=60)
    bpy.context.object.data.materials.append(chars.mat("floor", (0.55, 0.38, 0.62), 0.7))
    for loc, power, size, color in (((-3.5, -4, 5), 420, 3, (1.0, 0.92, 0.82)),
                                    ((4.5, -2.5, 2.5), 110, 4, (0.65, 0.78, 1.0)),
                                    ((2, 3.5, 4), 380, 2, (1.0, 0.5, 0.75))):
        li = bpy.data.lights.new("a", "AREA")
        li.energy, li.size, li.color = power, size, color
        o = bpy.data.objects.new("a", li)
        bpy.context.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (Vector((0, 0, 1.3)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def camera(target, height, lens=70, angle=0.0):
    cam = bpy.data.cameras.new("c")
    cam.lens = lens
    o = bpy.data.objects.new("c", cam)
    bpy.context.collection.objects.link(o)
    dist = height * lens / 36 * 1.12
    t = Vector(target)
    o.location = t + Vector((math.sin(angle) * dist, -math.cos(angle) * dist, height * 0.12))
    o.rotation_euler = (t - o.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = o


def main(out, only=None):
    cast = {"pip": (chars.pip, 1.75), "coach": (chars.coach, 2.95), "you": (chars.kid, 2.85), "principal": (chars.principal, 3.45)}
    for name, (build, h) in cast.items():
        if only and name not in only:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        chars._mats.clear()
        studio()
        build()
        camera((0, 0, h * 0.5), h, angle=0.28)
        bpy.context.scene.render.filepath = os.path.join(out, name + ".png")
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:] or None)
