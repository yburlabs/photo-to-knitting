# Физика ткани: свитер садится на манекен
import os
import sys
import time

import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
frames = int(args[0]) if args else 80
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.wm.obj_import(filepath="body.obj", forward_axis="Y", up_axis="Z")
body = bpy.context.selected_objects[0]
body.name = "body"
bpy.context.view_layer.objects.active = body
bpy.ops.object.modifier_add(type="COLLISION")
body.collision.thickness_outer = 0.006
body.collision.cloth_friction = 5
g = np.load("garment.npz")
me = bpy.data.meshes.new("sweater")
E = [tuple(map(int, e)) for e in g["E"]]
me.from_pydata(g["V"].tolist(), E, g["F"].tolist())
me.update()
ob = bpy.data.objects.new("sweater", me)
sc.collection.objects.link(ob)
uv = me.uv_layers.new(name="uv")
for poly in me.polygons:
    for li in poly.loop_indices:
        uv.data[li].uv = g["UV"][me.loops[li].vertex_index]
# раздутая форма постепенно переходит в настоящую: длины пружин берутся из текущей формы сетки
ob.shape_key_add(name="Basis")
k = ob.shape_key_add(name="true")
for i, p in enumerate(g["TRUE"]):
    k.data[i].co = p
ob.active_shape_key_index = 0
k.value = 0.0
k.keyframe_insert("value", frame=1)
k.value = 1.0
k.keyframe_insert("value", frame=int(frames * 0.35))
bpy.context.view_layer.objects.active = ob
mod = ob.modifiers.new("cloth", "CLOTH")
st = mod.settings
cs = mod.collision_settings
st.quality = 10
st.mass = 0.15
st.tension_stiffness = 10
st.compression_stiffness = 10
st.shear_stiffness = 8
st.bending_stiffness = 0.05
st.air_damping = 1
st.use_sewing_springs = True
st.sewing_force_max = 12
st.use_dynamic_mesh = True
st.tension_damping = 5
st.compression_damping = 5
st.shear_damping = 5
cs.distance_min = 0.004
cs.use_self_collision = False
cs.collision_quality = 3
mod.point_cache.frame_end = frames
sc.frame_end = frames
ew = st.effector_weights
ew.gravity = 0.0
ew.keyframe_insert("gravity", frame=1)
ew.keyframe_insert("gravity", frame=int(frames * 0.4))
ew.gravity = 1.0
ew.keyframe_insert("gravity", frame=int(frames * 0.6))
t = time.time()
for f in range(1, frames + 1):
    sc.frame_set(f)
    if f % 20 == 0:
        print("кадр", f, round(time.time() - t), "с", flush=True)
dg = bpy.context.evaluated_depsgraph_get()
ev = ob.evaluated_get(dg)
m2 = ev.to_mesh()
P = np.array([v.co[:] for v in m2.vertices])
np.save("draped.npy", P)
# длины швов после симуляции
gap = [np.linalg.norm(P[a] - P[b]) for a, b in E]
print(f"швы: средний зазор {1000 * np.mean(gap):.1f} мм, худший {1000 * np.max(gap):.1f} мм")
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath("draped.blend"))
