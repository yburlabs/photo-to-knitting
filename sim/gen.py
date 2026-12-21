# Свитер из деталей выкройки pattern.js: сетка, начальная форма вокруг манекена, швы
import json

import numpy as np

d = json.load(open("parts.json"))
mk = json.load(open("marks.json"))
s, q = d["s"], d["q"]  # петель и рядов на см
SX, SY = 2, 3  # шаг сетки: 2 петли, 3 ряда
V, REST, F, UV, PIECE = [], [], [], [], []


def grid(name, P):
    rows = P["rows"]
    W = P["W"]
    T = len(rows)

    def inside(x, r):
        r = min(r, T - 1)
        return any(a <= x <= b for a, b in rows[r])

    xs = list(range(0, W + 1, SX))
    xs[-1] = W
    ys = list(range(0, T, SY)) + ([T] if (T - 1) % SY else [])
    ys = sorted(set(min(y, T) for y in ys))
    ids = {}
    for j, y in enumerate(ys):
        for i, x in enumerate(xs):
            if inside(x, y if y < T else T - 1):
                ids[(i, j)] = len(V)
                V.append(None)
                REST.append((x / s / 100, y / q / 100))
                UV.append((x / W, y / T))
                PIECE.append(name)
    for j in range(len(ys) - 1):
        for i in range(len(xs) - 1):
            c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if all(k in ids for k in c):
                F.append([ids[k] for k in c])
    return dict(ids=ids, xs=xs, ys=ys, W=W, T=T)


G = {k: grid(k, P) for k, P in d["parts"].items() if k in ("front", "back", "sleeve")}
G["sleeve2"] = grid("sleeve2", d["parts"]["sleeve"])
REST = np.array(REST)
V = np.zeros((len(REST), 3))
TRUE = np.zeros((len(REST), 3))
# корпус на эллипсе, раздутом, чтобы не задеть манекен
Wcm = G["front"]["W"] / s
perim = 2 * Wcm / 100
a = mk["halfx"] + 0.02
f = lambda b: np.pi * (3 * (a + b) - np.sqrt((3 * a + b) * (a + 3 * b)))
b = min(np.linspace(0.05, 0.4, 3501), key=lambda b: abs(f(b) - perim))
INF = 1.12  # начальная форма раздута, чтобы не задеть манекен; ткань потом сжимается до настоящих длин
ph = np.linspace(0, np.pi, 2001)
arc = np.r_[0, np.cumsum(np.hypot(np.diff(a * np.cos(ph)), np.diff(b * np.sin(ph))))]
arc /= arc[-1]
along = lambda u: np.interp(u, arc, ph)  # по эллипсу равными шагами длины, а не угла
fr = d["parts"]["front"]["rows"]
side_top = next(r for r, seg in enumerate(fr) if seg[0][0] > 0)  # где начинается скос плеча
arm_rows = round(d["m"]["armhole"] * q)
under = side_top - arm_rows
z0 = mk["sh"] + 0.02 - side_top / q / 100
for name, phi0 in (("front", np.pi), ("back", 0.0)):
    g = G[name]
    for (i, _j), v in g["ids"].items():
        u = g["xs"][i] / g["W"]
        phi = phi0 + along(u)
        V[v] = (INF * a * np.cos(phi), mk["cy"] + INF * b * np.sin(phi), z0 + REST[v][1])
        TRUE[v] = (a * np.cos(phi), mk["cy"] + b * np.sin(phi), z0 + REST[v][1])
# рукава: конус вокруг прямой от плеча к запястью, раздутый
C, Dv = np.array(mk["arm_c"]), np.array(mk["arm_d"])
A, Wr = C - 0.2 * Dv, C + 0.2 * Dv  # ось правой руки
for name, sgn in (("sleeve", -1), ("sleeve2", 1)):
    g = G[name]
    A2, W2 = A * [sgn * -1, 1, 1], Wr * [sgn * -1, 1, 1]
    dirv = (W2 - A2) / np.linalg.norm(W2 - A2)
    t0 = (sgn * INF * a - A2[0]) / dirv[0]
    top = A2 + t0 * dirv  # верх рукава у бокового края корпуса
    up = np.array([0, 0, 1.0]) - dirv * dirv[2]
    up /= np.linalg.norm(up)
    bk = np.cross(dirv, up)
    bk *= np.sign(bk[1])
    T = g["T"]
    rows = d["parts"]["sleeve"]["rows"]
    for (i, j), v in g["ids"].items():
        y = g["ys"][j]
        r = rows[min(y, T - 1)]
        a0, b0 = r[0][0], r[-1][1]
        w = (b0 - a0) / s / 100
        xc = (a0 + b0) / 2
        th = 2 * np.pi * (g["xs"][i] - xc) / max(b0 - a0, 1)
        rad = w / (2 * np.pi)
        c = top + dirv * (T - y) / q / 100
        V[v] = c + 1.7 * rad * (np.cos(th) * up + np.sin(th) * bk)
        TRUE[v] = c + rad * (np.cos(th) * up + np.sin(th) * bk)
# швы: пары вершин
E = []


def col(g, i, j0, j1):
    return [g["ids"][(i, j)] for j in range(j0, j1 + 1) if (i, j) in g["ids"]]


def jidx(g, row):
    return min(range(len(g["ys"])), key=lambda j: abs(g["ys"][j] - row))


gf, gb = G["front"], G["back"]
nI = len(gf["xs"]) - 1
ju, jt = jidx(gf, under), jidx(gf, side_top)
for jf in range(0, ju + 1):  # боковые швы
    for i_f, i_b in ((0, nI), (nI, 0)):
        if (i_f, jf) in gf["ids"] and (i_b, jf) in gb["ids"]:
            E.append((gf["ids"][(i_f, jf)], gb["ids"][(i_b, jf)]))


def top_of(g, i):
    js = [j for (ii, j) in g["ids"] if ii == i]
    return max(js) if js else None


neck = lambda g, i: top_of(g, i) < jidx(g, len(d["parts"]["front"]["rows"]) - round(d["m"]["neck_back"] * q) - 2)
for i in range(nI + 1):  # плечи
    jf, jb = top_of(gf, i), top_of(gb, nI - i)
    if jf is None or jb is None:
        continue
    if gf["ys"][jf] < side_top - 1 and False:
        continue
    xcm = gf["xs"][i] / s
    neck_l = (Wcm - d["m"]["neck"]) / 2
    if neck_l - 0.5 < xcm < Wcm - neck_l + 0.5:
        continue
    E.append((gf["ids"][(i, jf)], gb["ids"][(nI - i, jb)]))
for name, i_f, i_b in (("sleeve", 0, nI), ("sleeve2", nI, 0)):  # проймы и рукава
    g = G[name]
    jtop = len(g["ys"]) - 1
    tops = sorted(i for (i, j) in g["ids"] if j == jtop)
    half = len(tops) // 2
    fa = col(gf, i_f, ju, jt)
    ba = col(gb, i_b, ju, jt)
    for k, i in enumerate(tops):
        fr_ = k / max(len(tops) - 1, 1)
        if fr_ <= 0.5:
            tgt = fa[min(len(fa) - 1, round(fr_ * 2 * (len(fa) - 1)))]
        else:
            tgt = ba[min(len(ba) - 1, round((1 - fr_) * 2 * (len(ba) - 1)))]
        E.append((g["ids"][(i, jtop)], tgt))
    for j in range(jtop + 1):  # шов рукава
        row = sorted(i for (i, jj) in g["ids"] if jj == j)
        if len(row) > 2:
            E.append((g["ids"][(row[0], j)], g["ids"][(row[-1], j)]))
np.savez("garment.npz", V=V, TRUE=TRUE, F=np.array(F), UV=np.array(UV), E=np.array(E), PIECE=np.array(PIECE))
np.save("front_blender.npy", np.array(PIECE) == "front")
print(len(V), "вершин", len(F), "граней", len(E), "швов", "a b", a, b, "подмышка ряд", under, "скос с ряда", side_top)
