"""Вещь на человеке: где на теле кончается низ.

Раскладка вещи с человека нейросетью удлиняет её на 9-30% (проверено на манекене с точными мерками, папка sim).
Поэтому длину берём по телу: ViTPose ставит плечи, локти, запястья и бёдра, маска даёт верх вещи у шеи и низ.
Длина низа в долях длины руки переносится на того, для кого вяжем: длину руки знают таблицы размеров.
"""

import os
import threading

import numpy as np

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")  # обычная загрузка файлов с Hugging Face, без отдельного сервиса Xet

MODEL = "usyd-community/vitpose-base-simple"
NAMES = ["nose", "leye", "reye", "lear", "rear", "lsh", "rsh", "lel", "rel", "lwr", "rwr", "lhip", "rhip", "lkn", "rkn", "lan", "ran"]
SURE = 0.4  # ниже этой уверенности точку не берём
_net, _lock = None, threading.Lock()


def net():
    global _net
    with _lock:
        if _net is None:
            from transformers import AutoProcessor, VitPoseForPoseEstimation

            _net = AutoProcessor.from_pretrained(MODEL), VitPoseForPoseEstimation.from_pretrained(MODEL).eval()
        return _net


def points(rgb):
    """Ключевые точки одного человека во весь кадр: {имя: (x, y, уверенность)}."""
    import torch
    from PIL import Image

    proc, model = net()
    h, w = rgb.shape[:2]
    box = [[[0, 0, w, h]]]
    inp = proc(Image.fromarray(rgb), boxes=box, return_tensors="pt")
    with torch.no_grad():
        out = model(**inp)
    r = proc.post_process_pose_estimation(out, boxes=box)[0][0]
    return {n: (float(p[0]), float(p[1]), float(s)) for n, p, s in zip(NAMES, r["keypoints"], r["scores"], strict=True)}


def on_body(k, mask):
    """Длина вещи спереди в долях длины руки. None, если человека или рук не видно."""
    if min(k[n][2] for n in ("lsh", "rsh", "lhip", "rhip")) < SURE:
        return None
    # рука: две медианы отрезков плечо-локоть и локоть-запястье обеих рук. Одна рука по точкам гуляет на 6%, медиана на 2%
    parts = [np.hypot(*np.subtract(k[s + a][:2], k[s + b][:2])) for s in "lr" for a, b in (("sh", "el"), ("el", "wr")) if min(k[s + a][2], k[s + b][2]) >= SURE]
    if len(parts) < 2:
        return None
    arm = 2 * float(np.median(parts))
    cx = (k["lsh"][0] + k["rsh"][0]) / 2
    sw = abs(k["lsh"][0] - k["rsh"][0])
    cols = lambda a, b: [x for x in range(int(cx - b * sw), int(cx + b * sw) + 1) if (a == 0 or abs(x - cx) >= a * sw) and 0 <= x < mask.shape[1] and mask[:, x].any()]
    mid, neck = cols(0, 0.25), cols(0.3, 0.45)
    if len(mid) < 3 or len(neck) < 3:
        return None
    hem = float(np.median([np.flatnonzero(mask[:, x])[-1] for x in mid]))
    top = float(np.median([np.flatnonzero(mask[:, x])[0] for x in neck]))
    hip = (k["lhip"][1] + k["rhip"][1]) / 2
    if hem <= top or top > (k["lsh"][1] + k["rsh"][1]) / 2 + 0.3 * sw:  # верх вещи далеко ниже плеч: это не ворот
        return None
    return dict(ratio=(hem - top) / arm, top=top, hem=hem, arm=arm, below_hip=(hem - hip) / arm,
                points={n: [round(v[0], 1), round(v[1], 1), round(v[2], 2)] for n, v in k.items()})
