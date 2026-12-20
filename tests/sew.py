"""Сшить связанные детали и разложить на полу: пружинная сетка на плоскости.

Ткань тянется неохотно, сжимается складками, швы держат. Пряжи модель не знает, проверяет только геометрию.
"""

import json
import subprocess
from pathlib import Path

import cv2
import numpy as np
from scipy.optimize import minimize
from scipy.spatial import Delaunay

STEP = 1.6  # шаг сетки, см
JS = """const P=require(process.argv[1]),c=P.calc(JSON.parse(require('fs').readFileSync(0)));if(c.err.length)throw Error(c.err.join());
const o={parts:{}};for(const k of ['s','q','A','T','sd','under','L','st','raglan','setin'])o[k]=c[k];
for(const [k,p] of Object.entries(c.parts))o.parts[k]={rows:p.rows.map(r=>r.seg)};console.log(JSON.stringify(o))"""


def pattern(sizes):
    """Детали по рядам из web/pattern.js"""
    js = Path(__file__).parent.parent / "web" / "pattern.js"
    return json.loads(subprocess.run(["node", "-e", JS, str(js)], input=json.dumps(sizes), capture_output=True, text=True, check=True).stdout)


def side(rows, s, q, which, a, b, x0):
    """Край детали между рядами a..b (номера после ряда), см"""
    g = [(r[0][0] if which == "l" else r[-1][1]) for r in rows]
    ys = list(range(a, b + 1, 2))
    ys = ys if ys[-1] == b else ys + [b]
    return np.array([[(g[max(y - 1, 0)]) / s - x0, y / q] for y in ys])


def along(poly, n):
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(poly, axis=0).T))]
    t = np.linspace(0, d[-1], n)
    return np.c_[np.interp(t, d, poly[:, 0]), np.interp(t, d, poly[:, 1])]


def length(p):
    return np.hypot(*np.diff(p, axis=0).T).sum()


class Sew:
    def __init__(z):
        z.rest = []
        z.pos = []
        z.E = []
        z.seams = []
        z.n = 0

    def piece(z, edges, place):
        """edges: имя → линия по кругу; place(u,v) → место на полу"""
        pts = []
        own = {}
        for name, e in edges:
            n = max(2, int(round(length(e) / STEP)) + 1)
            p = along(e, n)
            idx = []
            for i, v in enumerate(p):
                if pts and i == 0 and np.hypot(*(pts[-1] - v)) < 0.2:
                    idx.append(len(pts) - 1)
                    continue
                if i == n - 1 and np.hypot(*(pts[0] - v)) < 0.2:
                    idx.append(0)
                    continue
                pts.append(v)
                idx.append(len(pts) - 1)
            own[name] = np.array(idx) + z.n
        B = np.array(pts)
        lo, hi = B.min(0), B.max(0)
        gx, gy = np.meshgrid(np.arange(lo[0] + STEP / 2, hi[0], STEP), np.arange(lo[1] + STEP / 2, hi[1], STEP))
        g = np.c_[gx.ravel(), gy.ravel()]
        poly = (B * 1000).astype(np.int32)

        def inside(a):
            return np.array([cv2.pointPolygonTest(poly, (float(x * 1000), float(y * 1000)), False) > 0 for x, y in a])

        g = g[inside(g)]
        d = np.sqrt(((g[:, None] - B[None]) ** 2).sum(2)).min(1)
        g = g[d > STEP * 0.5]
        V = np.r_[B, g]
        T = Delaunay(V).simplices
        T = T[inside(V[T].mean(1))]
        e = np.unique(np.sort(np.r_[T[:, [0, 1]], T[:, [1, 2]], T[:, [0, 2]]], 1), axis=0)
        z.E.append(np.c_[e + z.n])
        z.rest.append(np.hypot(*(V[e[:, 0]] - V[e[:, 1]]).T))
        z.pos.append(np.array([place(*v) for v in V]))
        z.n += len(V)
        z.V = V
        return own

    def seam(z, a, b, name):
        """a и b — списки узлов; b пришивается по доле длины"""
        z.seams.append((np.array(a), np.array(b), name))

    def solve(z, iters=3000, soft=0.04):
        X = np.concatenate(z.pos)
        E = np.concatenate(z.E)
        R = np.concatenate(z.rest)
        F, z.slack = [], []
        for a, b, name in z.seams:
            # доли по длине в покое: узлы края стоят равномерно внутри каждой линии
            P = np.concatenate(z.flat)
            for p, o in ((a, b), (b, a)):
                l = np.r_[0, np.cumsum(np.hypot(*np.diff(P[p], axis=0).T) * (z.part[p[1:]] == z.part[p[:-1]]))]
                m = np.r_[0, np.cumsum(np.hypot(*np.diff(P[o], axis=0).T) * (z.part[o[1:]] == z.part[o[:-1]]))]
                if p is a:
                    z.slack.append((name, l[-1] - m[-1]))  # насколько один край шва длиннее другого, см
                t = l / l[-1] * m[-1]
                j = np.clip(np.searchsorted(m, t, side="right") - 1, 0, len(o) - 2)
                w = (t - m[j]) / np.maximum(m[j + 1] - m[j], 1e-9)
                F += [(p[i], o[j[i]], o[j[i] + 1], w[i]) for i in range(len(p))]
        F = np.array(F)
        fi = F[:, :3].astype(int)
        fw = F[:, 3:4]

        def f(x):
            x = x.reshape(-1, 2)
            d = x[E[:, 0]] - x[E[:, 1]]
            L = np.sqrt((d**2).sum(1) + 1e-9)
            e = (L - R) / np.sqrt(R)
            k = np.where(e > 0, 1.0, soft)
            en = (k * e * e).sum()
            g = np.zeros_like(x)
            c = (2 * k * e / np.sqrt(R) / L)[:, None] * d
            np.add.at(g, E[:, 0], c)
            np.add.at(g, E[:, 1], -c)
            r = x[fi[:, 0]] - x[fi[:, 1]] * (1 - fw) - x[fi[:, 2]] * fw
            en += 20 * (r**2).sum()
            c = 40 * r
            np.add.at(g, fi[:, 0], c)
            np.add.at(g, fi[:, 1], -c * (1 - fw))
            np.add.at(g, fi[:, 2], -c * fw)
            return en, g.ravel()

        o = minimize(f, X.ravel(), jac=True, method="L-BFGS-B", options=dict(maxiter=iters, maxfun=iters * 2, maxcor=20))
        x = o.x.reshape(-1, 2)
        L = np.hypot(*(x[E[:, 0]] - x[E[:, 1]]).T)
        r = x[fi[:, 0]] - x[fi[:, 1]] * (1 - fw) - x[fi[:, 2]] * fw
        z.x = x
        z.strain = L / R - 1
        z.gap = np.hypot(*r.T)
        return o


def garment(c, angle):
    """Разложить детали рядом и записать, что с чем сшивается. angle — угол рукава от вертикали"""
    s, q = c["s"], c["q"]
    z = Sew()
    z.flat = []
    A, T, sd, L = c["A"], c["T"], c["sd"], c["L"]
    parts = c["parts"]
    own = {}
    part = []

    def add(name, edges, place):
        own[name] = z.piece(edges, place)
        z.flat.append(z.V)
        part.append(np.full(len(z.V), len(part)))

    for name in ("back", "front"):
        rows = parts[name]["rows"]
        x0 = (rows[0][0][0] + rows[0][-1][1]) / 2 / s
        H = T / q
        l = lambda a, b: side(rows, s, q, "l", a, b, x0)
        r = lambda a, b: side(rows, s, q, "r", a, b, x0)
        und = lambda e, ee: np.array([e[-1], ee[0]])
        sl, al, hl = l(0, A - 1), l(A + 1, T - sd), l(T - sd, T)
        sr, ar, hr = r(0, A - 1), r(A + 1, T - sd), r(T - sd, T)
        if c["raglan"]:
            al, ar = l(A + 1, T), r(A + 1, T)
        split = next((i for i, g in enumerate(rows) if len(g) > 1), None)
        if split is not None:
            ys = list(range(split, T + 1, 2))
            ys = ys if ys[-1] == T else ys + [T]
            ys = [max(y, split + 1) for y in ys]
            inL = np.array([[rows[y - 1][0][1] / s - x0, y / q] for y in ys])
            inR = np.array([[rows[y - 1][1][0] / s - x0, y / q] for y in ys])
            neck = np.r_[inR[::-1], inL]
        else:
            neck = None
        ed = [("hem", np.array([sl[0], sr[0]])), ("sr", sr), ("ur", und(sr, ar)), ("ar", ar)]
        if not c["raglan"]:
            topin = rows[-1]
            xr = topin[-1][0] / s - x0
            xl = topin[0][1] / s - x0
            hr = np.r_[hr[:-1], [[xr, H]]] if sd else np.array([ar[-1], [xr, H]])
            hl = np.r_[hl[:-1], [[xl, H]]] if sd else np.array([al[-1], [xl, H]])
            ed += [("hr", hr)]
            ed += [("neck", neck if neck is not None else np.array([hr[-1], hl[-1]])), ("hl", hl[::-1])]
        else:
            ed += [("neck", np.r_[[ar[-1]], neck, [al[-1]]] if neck is not None else np.array([ar[-1], al[-1]]))]
        ed += [("al", al[::-1]), ("ul", und(sl, al)[::-1]), ("sl", sl[::-1])]
        ed = [(k, e) for k, e in ed if length(e) > 0.05]
        add(name, ed, lambda u, v: (u, -v))
    rows = parts["sleeve"]["rows"]
    x0 = (rows[0][0][0] + rows[0][-1][1]) / 2 / s
    und = c["under"]
    st = c["st"]
    full = len(rows)
    Wt = (T - sd) / q if not c["raglan"] else T / q
    bw = parts["back"]["rows"][(T - sd if not c["raglan"] else T) - 1]
    tip = (bw[-1][1] - bw[0][0]) / 2 / s
    for g, nm in ((-1, "s1"), (1, "s2")):
        a = np.radians(angle)
        d = np.array([g * np.sin(a), np.cos(a)])
        n = np.array([-g * np.cos(a), np.sin(a)])
        l = lambda a, b: side(rows, s, q, "l", a, b, x0)
        r = lambda a, b: side(rows, s, q, "r", a, b, x0)
        e = und if (c["setin"] or c["raglan"]) else full - st
        if c["setin"] or c["raglan"]:
            lo, hi = l(0, und), r(0, und)
            cl, cr = l(und + 2, full), r(und + 2, full)
            ed = [
                ("cuff", np.array([lo[0], hi[0]])),
                ("sr", hi),
                ("ur", np.array([hi[-1], cr[0]])),
                ("cr", cr),
                ("top", np.array([cr[-1], cl[-1]])),
                ("cl", cl[::-1]),
                ("ul", np.array([lo[-1], cl[0]])[::-1]),
                ("sl", lo[::-1]),
            ]
        else:
            lo, hi = l(0, e), r(0, e)
            lu, hu = l(e, full), r(e, full)
            ed = (
                [("cuff", np.array([lo[0], hi[0]])), ("sr", hi)]
                + ([("ur", hu)] if st else [])
                + [("top", np.array([hu[-1], lu[-1]]))]
                + ([("ul", lu[::-1])] if st else [])
                + [("sl", lo[::-1])]
            )
        S = np.array([g * tip, -Wt])
        add(nm, ed, lambda u, v: S + d * (L / q - v) + n * abs(u))
    z.part = np.concatenate(part)
    J = lambda p, k: own[p][k]
    # все линии приводим к направлению снизу вверх
    sd_ = lambda p, k: J(p, k) if k.endswith("r") else J(p, k)[::-1]
    for k in ("r", "l"):
        z.seam(sd_("back", "s" + k), sd_("front", "s" + k), "бок")
        if not c["raglan"] and "h" + k in own["back"]:
            z.seam(sd_("back", "h" + k), sd_("front", "h" + k), "плечо")
    for nm, k in (("s1", "l"), ("s2", "r")):
        z.seam(sd_(nm, "sr"), sd_(nm, "sl"), "рукав")
        for body, h in (("front", "r"), ("back", "l")):
            if "u" + k in own[body] and "u" + h in own[nm]:
                z.seam(sd_(body, "u" + k), sd_(nm, "u" + h), "подрез")
        if c["raglan"]:
            for body, h in (("front", "r"), ("back", "l")):
                z.seam(sd_(body, "a" + k), sd_(nm, "c" + h), "реглан")
        else:
            t = J(nm, "top")
            # окат целиком: снизу спереди, через верх, вниз сзади
            if c["setin"]:
                whole = np.r_[sd_(nm, "cr"), t[1:-1], sd_(nm, "cl")[::-1]]
            else:
                whole = t
            z.seam(np.r_[sd_("front", "a" + k), sd_("back", "a" + k)[::-1]], whole, "пройма")
    z.own = own
    return z
