# Фигура для просмотра вещи в 3D: web/figure.bin и web/figure.json из открытой модели тела Anny (код Apache 2.0, формы MakeHuman CC0).
# Для каждой группы три фигуры по обхвату груди и сдвиги на 1 см роста, талии, бёдер и руки. Нужен torch, запускать один раз:
#   pip install anny && python sim/figure.py
import json
from pathlib import Path

import anny
import numpy as np
import torch
from scipy.spatial import ConvexHull

OUT = Path(__file__).resolve().parent.parent / "web"
m = anny.Anny(local_changes="default").to(dtype=torch.float32)
faces = m.faces.numpy()
LOCAL = [f"measure-{k}-incr" for k in ("bust-circ", "waist-circ", "hips-circ", "shoulder-dist", "upperarm-length", "lowerarm-length")] + ["torso-scale-depth-incr"]
GROUPS = {  # пол и возраст модели; рост, рука (от шеи до запястья), талия и бёдра от груди — таблицы Craft Yarn Council
    "w": dict(gender=1.0, age=0.6, chest=(78, 94, 126), height=(165, 165, 165), arm=(68, 72, 77), waist=-20.5, hips=5.5),
    "m": dict(gender=0.0, age=0.6, chest=(89, 104, 140), height=(178, 178, 178), arm=(82, 85.5, 95), waist=-15, hips=0),
    "c": dict(gender=0.5, age=0.33, chest=(55, 67, 76), height=(94, 128, 150), arm=(47, 56, 66), waist=-5, hips=4),
}


def pose(drop=14):  # руки чуть ниже исходных: спокойная поза, но подмышка открыта
    T = torch.eye(4)[None, None].repeat(1, m.bone_count, 1, 1)
    for side, g in (("L", 1), ("R", -1)):
        a = np.radians(drop) * g
        R = torch.tensor([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]], dtype=torch.float32)
        T[0, m.bone_labels.index("upperarm01." + side), :3, :3] = R
    return T


POSE = pose()
PH = ["muscle", "weight", "height", "proportions", "age"]


def body(g, x):
    ph = {"gender": torch.tensor([g["gender"]]), "muscle": x[0:1], "weight": x[1:2], "height": x[2:3], "proportions": x[3:4], "age": x[4:5]}
    r = m(pose_parameters=POSE, phenotype_kwargs=ph, local_changes_kwargs={k: x[5 + i : 6 + i] for i, k in enumerate(LOCAL)})
    return r["vertices"][0] * 100


def start(g):
    return torch.tensor([0.5, 0.5, 0.5, 0.5, g["age"]] + [0.0] * len(LOCAL))


w = m.vertex_bone_weights.numpy()
wi = m.vertex_bone_indices.numpy()
ARM = ("upperarm", "lowerarm", "wrist", "finger", "metacarpal", "shoulder")
arm_bones = [i for i, n in enumerate(m.bone_labels) if n.split(".")[0].rstrip("0123456789-") in ARM]
is_arm = (w * np.isin(wi, arm_bones)).sum(1)


def ring(v, z):  # пересечение торса плоскостью: рёбра и доли, по порядку выпуклой оболочки
    e = {}
    for f in faces:
        if is_arm[f].max() > 0.35:
            continue
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
            if (v[a, 2] - z) * (v[b, 2] - z) < 0:
                e[(min(a, b), max(a, b))] = (z - v[min(a, b), 2]) / (v[max(a, b), 2] - v[min(a, b), 2])
    k = list(e)
    p = np.array([v[a] + e[(a, b)] * (v[b] - v[a]) for a, b in k])
    h = ConvexHull(p[:, :2]).vertices
    return [(int(k[i][0]), int(k[i][1]), float(e[k[i]])) for i in h], ConvexHull(p[:, :2]).area


v0 = body(GROUPS["w"], start(GROUPS["w"])).detach().numpy()
top, H = v0[:, 2].max(), np.ptp(v0[:, 2])
LEVEL = {"chest": (0.25, 0.31), "waist": (0.33, 0.42), "hips": (0.45, 0.52)}  # доли роста от макушки, где искать обхват
lev = {k: [(ring(v0, top - H * t)[1], t) for t in np.arange(*r, 0.005)] for k, r in LEVEL.items()}
RING = {k: ring(v0, top - H * (min if k == "waist" else max)(a)[1])[0] for k, a in lev.items()}
mid = np.abs(v0[:, 0]) < 0.3
near = lambda p, ok=slice(None): int(np.arange(len(v0))[ok][np.argmin(((v0[ok] - p) ** 2).sum(1))])
MEAN = {"gender": 1.0, **dict.fromkeys(PH[:4], 0.5), "age": 0.6}
heads = m(pose_parameters=POSE, phenotype_kwargs={k: torch.tensor([v]) for k, v in MEAN.items()})["bone_poses"][0, :, :3, 3].detach().numpy() * 100
at = lambda n: heads[m.bone_labels.index(n)]
nape = near(at("neck01") + [0, 6, 0], mid)
POINT = {"nape": nape, "shoulder": near(at("upperarm01.L") + [2, 0, 6]), "elbow": near(at("lowerarm01.L") + [3, 0, 3]), "wrist": near(at("wrist.L") + [2, 0, 2])}


def measure(v):
    r = {"height": v[:, 2].max() - v[:, 2].min()}
    for k, g in RING.items():
        p = torch.stack([v[a] + t * (v[b] - v[a]) for a, b, t in g])
        r[k] = (p - p.roll(-1, 0)).norm(dim=1).sum()
    q = [v[POINT[k]] for k in ("nape", "shoulder", "elbow", "wrist")]
    r["arm"] = sum((a - b).norm() for a, b in zip(q, q[1:]))
    return r


def fit(g, goal, x0):
    x = x0.clone().requires_grad_()
    lo = torch.tensor([0.0] * 5 + [-1.0] * len(LOCAL))
    lo[4] = g["age"] - 0.2
    hi = torch.ones(len(x0))
    hi[4] = g["age"] + (0.12 if g["gender"] == 0.5 else 0)
    opt = torch.optim.Adam([x], 0.03)
    for i in range(260):
        opt.param_groups[0]["lr"] = 0.03 if i < 160 else 0.006
        opt.zero_grad()
        r = measure(body(g, x))
        loss = sum((r[k] - goal[k]) ** 2 for k in goal) + 0.4 * ((x - x0) ** 2).sum()
        loss.backward()
        opt.step()
        with torch.no_grad():
            x.copy_(torch.minimum(torch.maximum(x, lo), hi))
    v = body(g, x).detach()
    print({k: (round(float(t), 1), round(goal[k], 1)) for k, t in measure(v).items() if k in goal}, [round(float(t), 2) for t in x], flush=True)
    return v.numpy(), x.detach()


meta = {"n": len(v0), "faces": len(faces), "ring": RING, "point": POINT, "groups": {}}
blob = [faces.astype(np.uint16).tobytes(), (np.clip(is_arm, 0, 1) * 255).astype(np.uint8).tobytes()]
for name, g in GROUPS.items():
    sizes = [dict(height=h, chest=c, waist=c + g["waist"], hips=c + g["hips"], arm=a) for h, c, a in zip(g["height"], g["chest"], g["arm"])]
    centre, x = fit(g, sizes[1], start(g))
    rows, info = [], []
    for i in range(3):
        v = centre if i == 1 else fit(g, sizes[i], x)[0]
        v = v - [0, 0, v[:, 2].min()]
        rows.append(np.round(v * 100).astype(np.int16).tobytes())
        info.append({k: round(float(t), 2) for k, t in measure(torch.tensor(v)).items()})
    moves = {}
    for k, step in (("height", 8.0), ("waist", 8.0), ("hips", 6.0), ("arm", 4.0)):
        if name == "c" and k == "height":
            step = 5.0
        v = fit(g, {**sizes[1], k: sizes[1][k] + step}, x)[0]
        r = measure(torch.tensor(v))
        d = (v - [0, 0, v[:, 2].min()] - (centre - [0, 0, centre[:, 2].min()])) / (float(r[k]) - info[1][k])
        q = np.abs(d).max() / 127
        rows.append(np.round(d / q).astype(np.int8).tobytes())
        moves[k] = float(q)
    meta["groups"][name] = {"bodies": info, "moves": moves}
    blob += rows
(OUT / "figure.bin").write_bytes(b"".join(blob))
(OUT / "figure.json").write_text(json.dumps(meta, separators=(",", ":")))
