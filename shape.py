"""Плоский свитер из простых деталей: корпус и два рукава с изгибом в локте.

Все длины в пикселях. P — словарь параметров, outline(P) — многоугольники деталей.
"""
import numpy as np

# корпус: половины ширин, высоты от плеча у горловины; рукав: длина и ширины; поза: положение и углы
NAMES = ["x", "y", "rot", "neck", "neck_back", "shoulder", "slope", "chest", "armpit", "hem", "length",
         "sleeve", "elbow", "cuff", "a1l", "a2l", "a1r", "a2r", "collar"]

MIRROR = np.array([1, 6, 5, 4, 3, 2, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7]) - 1


def outline(P, raglan=False):
    c, s = np.cos(P["rot"]), np.sin(P["rot"])
    R = np.array([[c, s], [-s, c]])
    o = np.array([P["x"], P["y"]])
    n, sh, ch, hm = P["neck"], P["shoulder"], P["chest"], P["hem"]
    right = [(n, 0), (sh, P["slope"]), (ch, P["armpit"]), (hm, P["length"])]
    t = np.linspace(-1, 1, 9)[1:-1]
    neck = [(n * k, P["neck_back"] * (1 - k * k)) for k in t]
    up = P["collar"]  # высокий ворот: столбик над горловиной
    body = [(n, -up)] + right + [(-x, y) for x, y in right[::-1]] + [(-n, -up)] + [(x, y - up) for x, y in neck]
    if raglan:  # плечо целиком уходит в рукав
        body = [q for q in body if q not in ((sh, P["slope"]), (-sh, P["slope"]))]
    out = [np.array(body)]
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
        out.append(np.array(([np.array([g * n, 0])] if raglan else []) + arm))
    return [q @ R + o for q in out]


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
    P.update(a1l=ang(7, 9, -1), a2l=ang(9, 11, -1), a1r=ang(33, 31, 1), a2r=ang(31, 29, 1), front_depth=h(4), collar=0.01 * L)
    return P
