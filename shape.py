"""Плоский свитер из простых деталей: корпус и два рукава с изгибом в локте.

Все длины в пикселях. P — словарь параметров, outline(P) — многоугольники деталей.
"""
import cv2
import numpy as np

# корпус: половины ширин, высоты от плеча у горловины; рукав: длина и ширины; поза: положение и углы
NAMES = ["x", "y", "rot", "neck", "neck_back", "shoulder", "slope", "chest", "armpit", "hem", "length",
         "sleeve", "elbow", "cuff", "a1l", "a2l", "a1r", "a2r", "collar", "puff"]

MIRROR = np.array([1, 6, 5, 4, 3, 2, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7]) - 1


# короткий рукав в той же модели: откуда брать точку для каждого номера длинного рукава
SHORT = {1: 1, 2: 2, 4: 4, 6: 6, 7: 7, 9: 8, 11: 9, 12: 10, 14: 11, 16: 12, 19: 15, 20: 16, 21: 17, 24: 20, 26: 21, 28: 22, 29: 23, 31: 24, 33: 25}


def from_short(p):
    """25 точек футболки → те же 33 места, что у длинного рукава (остальные не нужны)."""
    out = np.zeros((33, 2))
    for k, v in SHORT.items():
        out[k - 1] = p[v - 1]
    return out


def outline(P, seam=None):
    """Многоугольники корпуса и рукавов. seam: где рукав начинается на плече, если не у его края (у реглана это горловина)."""
    c, s = np.cos(P["rot"]), np.sin(P["rot"])
    R = np.array([[c, s], [-s, c]])
    o = np.array([P["x"], P["y"]])
    n, sh, ch, hm = P["neck"], P["shoulder"], P["chest"], P["hem"]
    right = [(n, 0), (sh, P["slope"]), (ch, P["armpit"]), (hm, P["length"])]
    if P["sleeve"] <= 0:  # пройма безрукавки: сначала почти прямо вниз, потом скругление к боку
        d, a = ch - sh, P["armpit"] - P["slope"]
        right[2:2] = [(sh + d * 0.04, P["slope"] + a * 0.5), (sh + d * 0.22, P["slope"] + a * 0.78), (sh + d * 0.55, P["slope"] + a * 0.94)]
    t = np.linspace(-1, 1, 9)[1:-1]
    neck = [(n * k, P["neck_back"] * (1 - k * k)) for k in t]
    up = P["collar"]  # высокий ворот: столбик над горловиной
    body = [(n, -up)] + right + [(-x, y) for x, y in right[::-1]] + [(-n, -up)] + [(x, y - up) for x, y in neck]
    if seam:  # часть плеча уходит в рукав
        x, y = seam
        body = [{(sh, P["slope"]): (x, y), (-sh, P["slope"]): (-x, y)}.get(q, q) for q in body]
    out = [np.array(body)]
    if P["sleeve"] <= 0:  # без рукавов
        return [q @ R + o for q in out]
    for g, a1, a2 in ((-1, P["a1l"], P["a2l"]), (1, P["a1r"], P["a2r"])):
        S, A = np.array([g * sh, P["slope"]]), np.array([g * ch, P["armpit"]])
        # угол от вертикали вниз, положительный — наружу
        d1, d2 = (np.array([g * np.sin(a), np.cos(a)]) for a in (a1, a2))
        n1, n2 = (np.array([d[1], -d[0]]) * g for d in (d1, d2))  # наружная сторона
        half = P["sleeve"] / 2
        E = S + d1 * half
        W = E + d2 * half
        m = n1 + n2
        m = m / (np.hypot(*m) + 1e-9)
        arm = [S, E, W, W - n2 * P["cuff"], E - m * P["elbow"], A]
        if P.get("puff", 0) > 0:  # фонарик: ткань расходится в обе стороны перед манжетой
            F, wide = E + d2 * half * 0.7, P["elbow"] * 0.3 + P["cuff"] * 0.7
            arm[4:4] = [F - n2 * (wide + P["puff"] / 2)]
            arm[2:2] = [F + n2 * P["puff"] / 2]
        out.append(np.array(([np.array([g * seam[0], seam[1]])] if seam else []) + arm))
    return [q @ R + o for q in out]


def flatten(img, mask, P, size):
    """Разворачивает вещь с фото на детали: корпус и два рукава, по пикселю фото на точку. Вне вещи прозрачно."""
    c, s = np.cos(P["rot"]), np.sin(P["rot"])
    R, o = np.array([[c, s], [-s, c]]), np.array([P["x"], P["y"]])
    rgba = np.dstack([img, mask.astype(np.uint8) * 255])

    def take(q):
        q = (q @ R + o).astype(np.float32)
        return cv2.remap(rgba, q[..., 0], q[..., 1], cv2.INTER_LINEAR, borderValue=(0, 0, 0, 0))
    half = int(np.ceil(max(P["chest"], P["hem"])))
    x, y = np.meshgrid(np.arange(-half, half) + 0.5, np.arange(int(P["length"])) + 0.5)
    out = [take(np.stack([x, y], -1))]
    for g, a1, a2 in ((-1, P["a1l"], P["a2l"]), (1, P["a1r"], P["a2r"])):
        S, N = np.array([g * P["shoulder"], P["slope"]]), np.array([g * P["neck"], 0.0])
        d1, d2 = (np.array([g * np.sin(a), np.cos(a)]) for a in (a1, a2))
        bone = S - N
        ext = float(np.hypot(*bone))
        d0 = bone / max(ext, 1e-6)
        mid = P["sleeve"] / 2
        t, w = np.meshgrid(np.arange(int(ext + P["sleeve"])) + 0.5 - ext, np.arange(int(size)) + 0.5, indexing="ij")
        inward = [np.array([-d[1], d[0]]) * g for d in (d0, d1, d2)]
        part = np.where(t < 0, 0, np.where(t < mid, 1, 2))[..., None]
        line = np.where(part == 0, N + (t[..., None] + ext) * d0, np.where(part == 1, S + t[..., None] * d1, S + mid * d1 + (t[..., None] - mid) * d2))
        side = np.where(part == 0, inward[0], np.where(part == 1, inward[1], inward[2]))
        out.append(take(line + side * w[..., None]))
    return out, float(np.hypot(P["shoulder"] - P["neck"], P["slope"]))


def front_neck(P, depth, vee=False):
    """Линия горловины переда: дуга или мыс заданной глубины."""
    c, s = np.cos(P["rot"]), np.sin(P["rot"])
    k = np.linspace(-1, 1, 17)
    a = 1 - abs(k) if vee else np.sqrt(1 - k * k)
    return np.stack([P["neck"] * k, depth * a], 1) @ np.array([[c, s], [-s, c]]) + [P["x"], P["y"]]


def from_points(p):
    """Начальные параметры из 33 точек GarmentIQ (номера как в его инструкции, с единицы)."""
    p = np.asarray(p, float)
    # на виде сзади сеть называет стороны «от человека»: возвращаем их «от зрителя»
    if np.sign(p[6] - p[32])[0] > 0 and np.sign(p[18] - p[20])[0] > 0:
        p = p[MIRROR]
    q = lambda i: p[i - 1]
    d = lambda a, b: float(np.hypot(*(q(a) - q(b))))
    top, low = (q(2) + q(6)) / 2, (q(19) + q(21)) / 2
    ax = low - top
    L = float(np.hypot(*ax)) or 1.0
    rot = float(np.arctan2(-ax[0], ax[1]))
    u = ax / L
    h = lambda i: float((q(i) - top) @ u)
    P = dict(x=top[0], y=top[1], rot=rot, neck=d(2, 6) / 2, neck_back=max(0.0, h(1)), shoulder=d(7, 33) / 2,
             slope=max(0.0, (h(7) + h(33)) / 2), chest=d(16, 24) / 2, armpit=(h(16) + h(24)) / 2, hem=d(19, 21) / 2, length=L)
    P["sleeve"] = (d(7, 9) + d(9, 11) + d(33, 31) + d(31, 29)) / 2
    P["elbow"] = (d(9, 14) + d(31, 26)) / 2
    P["cuff"] = (d(11, 12) + d(28, 29)) / 2
    r = np.array([[np.cos(rot), -np.sin(rot)], [np.sin(rot), np.cos(rot)]])

    def ang(a, b, g):
        v = r.T @ (q(b) - q(a))
        return float(np.clip(np.arctan2(g * v[0], v[1]), -0.6, 2.0))
    P.update(a1l=ang(7, 9, -1), a2l=ang(9, 11, -1), a1r=ang(33, 31, 1), a2r=ang(31, 29, 1), front_depth=h(4), collar=0.01 * L, puff=0.0)
    return P
