"""Вещь на человеке: где на теле кончается низ.

Раскладка вещи с человека нейросетью удлиняет её на 9-30% (проверено на манекене с точными мерками, папка sim).
Поэтому длину берём по телу: ViTPose ставит плечи, локти, запястья и бёдра, маска даёт верх вещи у шеи и низ.
Длина низа в долях длины руки переносится на того, для кого вяжем: длину руки знают таблицы размеров.
"""

import os
import threading

import numpy as np
from scipy import ndimage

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


def taps(k):
    """Тапы для SAM по телу: вещь на груди, животе и плечах, не вещь на лице и ступнях.
    Без них SAM на фото человека часто вырезает его целиком. None, если человека не видно."""
    if min(k[n][2] for n in ("lsh", "rsh", "lhip", "rhip")) < SURE:
        return None
    sh = np.mean([k["lsh"][:2], k["rsh"][:2]], axis=0)
    hip = np.mean([k["lhip"][:2], k["rhip"][:2]], axis=0)
    sw = abs(k["lsh"][0] - k["rsh"][0])
    yes = [(sh[0] + dx * sw, sh[1] + t * (hip[1] - sh[1]), 1) for dx in (-0.3, 0.3) for t in (0.3, 0.7)]
    yes += [((k[s + "sh"][0] + k[s + "el"][0]) / 2, (k[s + "sh"][1] + k[s + "el"][1]) / 2, 1) for s in "lr" if min(k[s + "sh"][2], k[s + "el"][2]) >= SURE]
    no = [(k[n][0], k[n][1], 0) for n in ("nose", "lan", "ran", "lkn", "rkn") if k[n][2] >= SURE]
    return yes + no


def torso(k, mask, arm, top, low):
    """Ширина вещи спереди без рукавов, в долях руки: медиана по строкам между проймой и низом.
    Пиксели у линии руки (плечо-локоть-запястье) считаем рукавом. None, если строк не нашлось."""
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w]
    near = np.zeros_like(mask)
    for s in "lr":
        for a, b in (("sh", "el"), ("el", "wr")):
            if min(k[s + a][2], k[s + b][2]) < SURE:
                continue
            p, q = np.array(k[s + a][:2]), np.array(k[s + b][:2])
            t = np.clip(((xx - p[0]) * (q[0] - p[0]) + (yy - p[1]) * (q[1] - p[1])) / max(1e-6, np.sum((q - p) ** 2)), 0, 1)
            near |= np.hypot(xx - (p[0] + t * (q[0] - p[0])), yy - (p[1] + t * (q[1] - p[1]))) < 0.16 * arm
    cx = (k["lsh"][0] + k["rsh"][0]) / 2
    body = mask & ~near & (np.abs(xx - cx) < 0.8 * arm)  # рисунок может выпасть из маски дырой: берём край, а не сплошной отрезок
    out = []
    for y in range(int(top + 0.45 * (low - top)), int(low - 0.05 * arm)):
        xs = np.flatnonzero(body[y]) if 0 <= y < h else []
        if len(xs) and xs[0] < cx < xs[-1]:
            out.append(xs[-1] - xs[0] + 1)
    return float(np.median(out)) / arm if len(out) >= 5 else None


def across(mask, p, d, reach):
    """Ширина маски поперёк направления d через точку p: сплошной отрезок, в котором лежит p."""
    n = np.array([-d[1], d[0]]) / max(1e-6, np.hypot(*d))
    h, w = mask.shape
    inside = lambda t: (0 <= (y := int(round(p[1] + t * n[1]))) < h) and (0 <= (x := int(round(p[0] + t * n[0]))) < w) and mask[y, x]
    if not inside(0):
        return None
    a = b = 0
    while a > -reach and inside(a - 1):
        a -= 1
    while b < reach and inside(b + 1):
        b += 1
    return b - a + 1 if -reach < a and b < reach else None


def pieces(k, mask, arm):
    """Горловина, верх рукава и манжета спереди, в долях руки. Чего не видно, того нет."""
    out = {}
    cx, sw = (k["lsh"][0] + k["rsh"][0]) / 2, abs(k["lsh"][0] - k["rsh"][0])
    tops = {x: np.flatnonzero(mask[:, x])[0] for x in range(int(cx - 0.6 * sw), int(cx + 0.6 * sw) + 1) if 0 <= x < mask.shape[1] and mask[:, x].any()}
    left, right = [x for x in tops if x < cx - 0.05 * sw], [x for x in tops if x > cx + 0.05 * sw]
    if left and right:  # точки у шеи: самые высокие точки вещи слева и справа от середины
        out["neck"] = (min(right, key=lambda x: (tops[x], x)) - min(left, key=lambda x: (tops[x], -x))) / arm
    ups, cuffs = [], []
    for s in "lr":
        sh, el, wr = (np.array(k[s + n][:2]) for n in ("sh", "el", "wr"))
        if min(k[s + "sh"][2], k[s + "el"][2]) >= SURE and (u := across(mask, sh + 0.6 * (el - sh), el - sh, arm)):
            ups.append(u)
        if min(k[s + "el"][2], k[s + "wr"][2]) >= SURE:
            t = next((t for t in np.linspace(1.15, 0, 47) if mask[min(mask.shape[0] - 1, max(0, int(el[1] + t * (wr - el)[1]))), min(mask.shape[1] - 1, max(0, int(el[0] + t * (wr - el)[0])))]), None)
            if t is not None and (c := across(mask, el + max(0, t - 0.12) * (wr - el), wr - el, arm)):
                cuffs.append(c)
    if ups:
        out["upper"] = float(np.median(ups)) / arm
    if cuffs:
        out["cuff"] = float(np.median(cuffs)) / arm
    return out


def low(col, gap):
    """Низ вещи в столбце: конец первого сплошного куска сверху. Рукав, опущенный перед телом ниже края, за низ не считаем."""
    ys = np.flatnonzero(col)
    cut = np.flatnonzero(np.diff(ys) > gap)
    return ys[cut[0]] if len(cut) else ys[-1]


def reach(k):
    """Рука, видная целиком: (сторона, длина плечо-локоть-запястье, длина другой руки) или None, если целиком видна не каждая."""
    full = {s: sum(np.hypot(*np.subtract(k[s + a][:2], k[s + b][:2])) for a, b in (("sh", "el"), ("el", "wr")))
            for s in "lr" if min(k[s + n][2] for n in ("sh", "el", "wr")) >= SURE}
    if len(full) < 2:
        return None
    s = max(full, key=full.get)
    return s, float(full[s]), float(full["l" if s == "r" else "r"])


def shut(rgb, mask, hem):
    """Низ вещи упирается в край кадра или в прямую рамку поверх фото (логотип, подпись): настоящего низа не видно."""
    h, w = mask.shape
    y = int(round(hem))
    if y >= h - 3:
        return True
    if rgb is None or y < 2:
        return False
    g = rgb.astype(np.int16).mean(axis=2)
    out = ~mask[max(0, y - 6):y + 7].any(axis=0)  # столбцы мимо вещи
    if out.sum() < 0.2 * w:
        return False
    step = np.abs(g[y + 1:min(h, y + 6)] - g[y - 2:min(h, y + 6) - 3]).max(axis=0)  # резкий перепад сразу под низом
    return bool(np.mean(step[out] > 40) > 0.5)


def cuff_at(k, mask):
    """Где кончается рукав, в долях руки от плеча (1 — у запястья). Идём по линии руки плечо-локоть-запястье и дальше,
    пока под ней вещь; кожа или фон дольше 0,06 руки — конец рукава. Берём руку, где рукав длиннее: согнутая прячет конец."""
    best = None
    for s in "lr":
        if min(k[s + n][2] for n in ("sh", "el", "wr")) < SURE:
            continue
        p = [np.array(k[s + n][:2], float) for n in ("sh", "el", "wr")]
        lens = [np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[2] - p[1])]
        full = sum(lens)
        if full < 1:
            continue
        p.append(p[2] + (p[2] - p[1]) / max(lens[1], 1) * 0.3 * full)
        h, w = mask.shape
        at, on = [], []
        done = 0.0
        for a, b in zip(p, p[1:]):
            n = max(int(np.linalg.norm(b - a)), 1)
            for i in range(n):
                x, y = (a + (b - a) * i / n).astype(int)
                on.append(0 <= x < w and 0 <= y < h and mask[max(0, y - 2):y + 3, max(0, x - 2):x + 3].mean() > 0.5)
                at.append(done + np.linalg.norm(b - a) * i / n)
            done += np.linalg.norm(b - a)
        end = at[-1]
        for i in range(len(on)):
            if not on[i]:
                j = i
                while j < len(on) and not on[j]:
                    j += 1
                if j >= len(on) or at[min(j, len(at) - 1)] - at[i] >= 0.06 * full:
                    end = at[i]
                    break
        best = max(best or 0, end / full)
    return best


def on_body(k, mask, rgb=None):
    """Длина вещи спереди в долях длины руки. None, если человека или рук не видно."""
    if min(k[n][2] for n in ("lsh", "rsh", "lhip", "rhip")) < SURE:
        return None
    # рука: две медианы отрезков плечо-локоть и локоть-запястье обеих рук. Одна рука по точкам гуляет на 6%, медиана на 2%
    parts = [np.hypot(*np.subtract(k[s + a][:2], k[s + b][:2])) for s in "lr" for a, b in (("sh", "el"), ("el", "wr")) if min(k[s + a][2], k[s + b][2]) >= SURE]
    if len(parts) < 2:
        return None
    arm, side = 2 * float(np.median(parts)), reach(k)
    if side and side[1] > 1.3 * side[2]:  # одна рука согнута к камере или к стене: на фото она короче, а длиннее настоящей не бывает. Берём прямую
        arm = side[1]
    trunk = float(np.hypot(*np.subtract(np.add(k["lsh"][:2], k["rsh"][:2]) / 2, np.add(k["lhip"][:2], k["rhip"][:2]) / 2)))
    folded = trunk > 1.25 * arm  # обе руки согнуты: на манекенах плечи-бёдра 0,93-1,13 руки, здесь рука короче туловища
    if folded:
        arm = trunk / 1.03
    cx = (k["lsh"][0] + k["rsh"][0]) / 2
    sw = abs(k["lsh"][0] - k["rsh"][0])
    cols = lambda a, b: [x for x in range(int(cx - b * sw), int(cx + b * sw) + 1) if (a == 0 or abs(x - cx) >= a * sw) and 0 <= x < mask.shape[1] and mask[:, x].any()]
    mid, neck = cols(0, 0.25), cols(0.3, 0.45)
    if len(mid) < 3 or len(neck) < 3:
        return None
    whole = ndimage.binary_fill_holes(mask)  # дыры от рисунка внутри вещи не разрыв; разрыв — это фон между низом и рукавом
    ends = {x: low(whole[:, x], 0.06 * arm) for x in mid}
    hands = [k[s + "wr"][:2] for s in "lr" if k[s + "wr"][2] >= SURE]  # кисть перед телом: столбец кончается рукавом у кисти, а не низом вещи
    free = [y for x, y in ends.items() if all(np.hypot(x - h[0], y - h[1]) > 0.15 * arm for h in hands)]
    hem = float(np.median(free or list(ends.values())))
    top = float(np.median([np.flatnonzero(mask[:, x])[0] for x in neck]))
    hip = (k["lhip"][1] + k["rhip"][1]) / 2
    if hem <= top or top > (k["lsh"][1] + k["rsh"][1]) / 2 + 0.3 * sw:  # верх вещи далеко ниже плеч: это не ворот
        return None
    width = torso(k, mask, arm, top, min(hem, hip))
    # чем полнее человек и чем выше подняты руки, тем больше длины уходит в объём тела и в подъём плеч
    hips = abs(k["lhip"][0] - k["rhip"][0]) / arm
    lift = float(np.mean([np.degrees(np.arctan2(abs(k[s + "el"][0] - k[s + "sh"][0]), k[s + "el"][1] - k[s + "sh"][1])) for s in "lr" if min(k[s + "sh"][2], k[s + "el"][2]) >= SURE]))
    # поза не как на манекенах: одна рука согнута или человек повернут (плечи на манекенах 0,59-0,72 руки). Длина тогда гуляет сильнее
    pose = [n for n, bad in (("bent", bool(side and side[1] > 1.3 * side[2]) or folded), ("turned", sw / arm < 0.55),
                             ("raised", lift > 95), ("cut", shut(rgb, mask, hem))) if bad]  # raised: локти выше плеч, такого на манекенах не было
    # мерка для длины: рука или туловище, что длиннее. Согнутые руки на фото короче, туловище реже (на манекенах плечи-бёдра 1,01 руки).
    # На 26 фото DROPS ошибка длины 12,8% -> 9%. Верх не выше плеч на 0,146 мерки (так на всех манекенах): высокий воротник — не верх
    scale = max(arm, trunk / 1.009)
    top = max(top, (k["lsh"][1] + k["rsh"][1]) / 2 - 0.146 * scale)
    knees = min(k["lkn"][2], k["rkn"][2]) >= SURE and ((k["lkn"][1] + k["rkn"][1]) / 2 - (k["lhip"][1] + k["rhip"][1]) / 2) / max(trunk, 1) < 0.45
    if knees:  # сидит: колени почти на уровне бёдер, вещь собирается на животе (на манекенах 0,66 и ниже)
        pose.append("sitting")
    return dict(ratio=(hem - top) / scale, pose=pose, reach=cuff_at(k, mask), top=top, hem=hem, arm=arm, below_hip=(hem - hip) / arm, hips=hips, lift=lift, width=width, **pieces(k, mask, arm),
                points={n: [round(v[0], 1), round(v[1], 1), round(v[2], 2)] for n, v in k.items()})
