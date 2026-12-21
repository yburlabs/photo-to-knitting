# Манекен из GarmentCode (женщина SMPL в A-позе, руки опущены на 40°), чтобы у Blender и GarmentCode было одно тело.
# На выходе body.obj в метрах, Z вверх, лицом к -Y, и опорные точки для начальной формы свитера
import json

import numpy as np

V, F = [], []
for ln in open("GarmentCode/assets/bodies/f_smpl_average_A40.obj"):
    if ln.startswith("v "):
        V.append([float(t) for t in ln.split()[1:4]])
    elif ln.startswith("f "):
        F.append([t.split("/")[0] for t in ln.split()[1:]])
V = np.array(V)
P = np.c_[V[:, 0], -V[:, 2], V[:, 1]]
with open("body.obj", "w") as o:
    for p in P:
        o.write("v {:.5f} {:.5f} {:.5f}\n".format(*tuple(p)))
    for f in F:
        o.write("f " + " ".join(f) + "\n")
h = P[:, 2].max()
up = (np.abs(P[:, 0]) > 0.10) & (np.abs(P[:, 0]) < 0.16) & (P[:, 2] < 0.9 * h) & (P[:, 2] > 0.7 * h)
chest = P[np.abs(P[:, 2] - 0.73 * h) < 0.005]
chest = chest[np.abs(chest[:, 0]) < 0.2]
arm = []  # ось правой руки: центры срезов от плеча до запястья
for x in np.arange(-0.22, -0.56, -0.02):
    s = P[(np.abs(P[:, 0] - x) < 0.006) & (P[:, 2] > 0.8)]
    arm.append(s.mean(0))
arm = np.array(arm)
c = arm.mean(0)
d = np.linalg.svd(arm - c)[2][0]
d = d if d[0] < 0 else -d
json.dump(
    dict(h=float(h), sh=float(P[up, 2].max()), cy=float((chest[:, 1].min() + chest[:, 1].max()) / 2), halfx=float(chest[:, 0].max()), arm_c=c.tolist(), arm_d=d.tolist(), wrist_x=-0.56),
    open("marks.json", "w"),
)
print(f"рост {h * 100:.1f} см, ось руки {np.round(d, 2)}")
