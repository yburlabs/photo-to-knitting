# Результат GarmentCode в Blender: те же текстуры и свет, что у симуляции Blender
import json
import os
import sys

import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1 :]
D = args[0]


def read(f):
    V, T, F = [], [], []
    for l in open(f):
        if l.startswith("v "):
            V.append([float(t) for t in l.split()[1:4]])
        elif l.startswith("vt "):
            T.append([float(t) for t in l.split()[1:3]])
        elif l.startswith("f "):
            F.append([int(t.split("/")[0]) - 1 for t in l.split()[1:]])
    return np.array(V), F


V, F = read(D + "/sweater_sim.obj")
B, _ = read(D + "/sweater_boxmesh.obj")
lab = [l.strip() for l in open(D + "/sweater_sim_segmentation.txt")]
spec = json.load(open("gcin/sweater_specification.json"))["pattern"]["panels"]
Wh = spec["lf"]["vertices"][1][0]
y0 = spec["lf"]["translation"][1]
Top = spec["lf"]["vertices"][4][1]
front = np.array([l in ("lf", "rf") or (l.startswith("stitch") and B[i, 2] > 20) for i, l in enumerate(lab)])
np.save("front_gc.npy", front)
uv = np.c_[(B[:, 0] + Wh) / (2 * Wh), (B[:, 1] - y0) / Top]
to = lambda P: np.c_[P[:, 0], -P[:, 2], P[:, 1]] / 100
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
me = bpy.data.meshes.new("sweater")
me.from_pydata(to(V).tolist(), [], F)
me.update()
ob = bpy.data.objects.new("sweater", me)
sc.collection.objects.link(ob)
u = me.uv_layers.new(name="uv")
for poly in me.polygons:
    for li in poly.loop_indices:
        u.data[li].uv = uv[me.loops[li].vertex_index]
Pb, Fb = read("GarmentCode/assets/bodies/" + os.environ.get("BODY", "f_smpl_average_A40") + ".obj")
mb = bpy.data.meshes.new("body")
mb.from_pydata(to(Pb * 100).tolist(), [], Fb)
mb.update()
bo = bpy.data.objects.new("body", mb)
sc.collection.objects.link(bo)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath("gc_draped.blend"))
