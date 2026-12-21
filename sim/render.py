# Фото манекена в свитере спереди
import math
import os
import sys

import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1 :]
out, blend = args[0], args[1]
bpy.ops.wm.open_mainfile(filepath=blend)
sc = bpy.context.scene
ob = bpy.data.objects["sweater"]
body = bpy.data.objects["body"]
front = np.load(args[2])


def mat(name, tex=None, rgb=None, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = rough
    if tex:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(os.path.abspath(tex))
        m.node_tree.links.new(t.outputs["Color"], bs.inputs["Base Color"])
        if tex == "plain_tex.png":
            mp = m.node_tree.nodes.new("ShaderNodeMapping")
            tc = m.node_tree.nodes.new("ShaderNodeTexCoord")
            mp.inputs["Scale"].default_value = (3.85, 4.4, 1)
            m.node_tree.links.new(tc.outputs["UV"], mp.inputs["Vector"])
            m.node_tree.links.new(mp.outputs["Vector"], t.inputs["Vector"])
    else:
        bs.inputs["Base Color"].default_value = (*rgb, 1)
    return m


ob.data.materials.append(mat("front", "front_tex.png"))
ob.data.materials.append(mat("plain", "plain_tex.png"))
for poly in ob.data.polygons:
    poly.material_index = 0 if all(front[v] for v in poly.vertices) else 1
body.data.materials.append(mat("skin", rgb=(0.75, 0.72, 0.7), rough=0.5))
for p in ob.data.polygons:
    p.use_smooth = True
for p in body.data.polygons:
    p.use_smooth = True
sd = ob.modifiers.new("solid", "SOLIDIFY")
sd.thickness = 0.004
ss = ob.modifiers.new("sub", "SUBSURF")
ss.levels = 1
ss.render_levels = 1
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
# съёмка: поворот вокруг манекена, высота камеры и объектив; расстояние меняется вместе с объективом, кадр тот же
yaw, height, lens = (float(os.environ.get(k, v)) for k, v in (("YAW", 0), ("CAM_Z", 1.05), ("LENS", 60)))
dist = 3.6 * lens / 60
cam.location = (dist * math.sin(math.radians(yaw)), -dist * math.cos(math.radians(yaw)), height)
cam.data.lens = lens
aim = bpy.data.objects.new("aim", None)
aim.location = (0, 0, 1.0)
sc.collection.objects.link(aim)
tr = cam.constraints.new("TRACK_TO")
tr.target, tr.track_axis, tr.up_axis = aim, "TRACK_NEGATIVE_Z", "UP_Y"
sc.camera = cam
for loc, e in (((-2, -3, 3), 2200), ((2.5, -2.5, 2), 1200), ((0, 3, 3), 600)):
    L = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA"))
    L.data.energy = e
    L.data.size = 3
    L.location = loc
    v = -np.array(loc, float)
    L.rotation_euler = (math.acos(v[2] / np.linalg.norm(v)), 0, math.atan2(v[1], v[0]) + math.pi / 2)
    sc.collection.objects.link(L)
w = bpy.data.worlds.new("w")
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.85, 0.85, 0.85, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
sc.world = w
sc.render.engine = "CYCLES"
sc.cycles.samples = int(args[3]) if len(args) > 3 else 24
sc.cycles.device = "CPU"
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 768, 1024
sc.frame_set(sc.frame_end)
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
