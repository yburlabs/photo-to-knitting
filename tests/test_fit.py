"""Подгонка на рисованных свитерах: настоящие размеры известны, ищем их по силуэту и неточным точкам."""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))
from fit import fit, measures, raster  # noqa: E402
from shape import MIRROR, from_points  # noqa: E402

LIMIT = dict(length=3, chest=5, hem=5, sleeve=5, shoulders=8, armhole=6, cuff=5)  # медиана ошибки, %


def sweater(rng):
    u = rng.uniform
    L = u(380, 560)
    c = L * u(0.31, 0.44)
    a, b = u(0.15, 0.9, 2), u(0.05, 0.5, 2)
    return dict(x=500.0, y=120.0, rot=u(-0.08, 0.08), neck=L * u(0.12, 0.18), neck_back=L * u(0.01, 0.04), shoulder=c * u(0.85, 1), slope=L * u(0.04, 0.09),
                chest=c, armpit=L * u(0.36, 0.45), hem=c * u(0.9, 1.1), length=L, sleeve=L * u(0.75, 1.05), elbow=L * u(0.17, 0.24), cuff=L * u(0.1, 0.16),
                a1l=a[0], a2l=b[0], a1r=a[1], a2r=b[1], collar=0.0, puff=0.0)


def landmarks(P, rng, noise):
    """Те из 33 точек GarmentIQ, по которым строится начало."""
    c, s = np.cos(P["rot"]), np.sin(P["rot"])
    R, o, p = np.array([[c, s], [-s, c]]), np.array([P["x"], P["y"]]), np.zeros((33, 2))

    def put(i, x, y):
        p[i - 1] = np.array([x, y]) @ R + o
    put(1, 0, P["neck_back"]), put(4, 0, P["length"] * 0.1), put(20, 0, P["length"])
    for g, a1, a2, ids in ((-1, P["a1l"], P["a2l"], (2, 7, 9, 11, 12, 14, 16, 19)), (1, P["a1r"], P["a2r"], (6, 33, 31, 29, 28, 26, 24, 21))):
        S = np.array([g * P["shoulder"], P["slope"]])
        d1, d2 = (np.array([g * np.sin(a), np.cos(a)]) for a in (a1, a2))
        E = S + d1 * P["sleeve"] / 2
        W = E + d2 * P["sleeve"] / 2
        n2 = np.array([d2[1], -d2[0]]) * g
        m = np.array([d1[1], -d1[0]]) * g + n2
        for i, q in zip(ids, ((g * P["neck"], 0), S, E, W, W - n2 * P["cuff"], E - m / np.hypot(*m) * P["elbow"], (g * P["chest"], P["armpit"]), (g * P["hem"], P["length"]))):
            put(i, *q)
    return p + rng.normal(0, noise * P["length"], p.shape)


def test_mirror():
    """Точки вида сзади с переставленными сторонами дают тот же свитер."""
    rng = np.random.default_rng(1)
    P = sweater(rng)
    p = landmarks(P, rng, 0)
    a, b = from_points(p), from_points(p[MIRROR])
    assert all(abs(a[k] - b[k]) < 1e-6 for k in a)
    assert abs(a["chest"] - P["chest"]) < 1e-6 and abs(a["length"] - P["length"]) < 1


def test_sizes():
    rng = np.random.default_rng(2)
    err = {k: [] for k in LIMIT}
    for _ in range(16):
        P = sweater(rng)
        got, true = measures(fit(raster(P, (800, 1000)), landmarks(P, rng, 0.015))), measures(dict(P=P, depth=0))
        for k in LIMIT:
            err[k].append(abs(got[k] / true[k] - 1) * 100)
    med = {k: round(float(np.median(v)), 1) for k, v in err.items()}
    print(med, "худшее", {k: round(max(v), 1) for k, v in err.items()})
    assert all(med[k] <= LIMIT[k] for k in LIMIT), med


def test_sleeveless():
    """Безрукавку по силуэту не отличить от прижатых рукавов, поэтому о ней говорит человек."""
    rng = np.random.default_rng(3)
    for _ in range(3):
        P = dict(sweater(rng), sleeve=0.0)
        P["shoulder"] = P["chest"] * 0.75
        f = fit(raster(P, (800, 1000)), None, landmarks(P, rng, 0.01), bare=True)
        got = measures(f)
        assert f["kind"] == "none" and f["iou"] > 0.96
        assert abs(got["chest"] / P["chest"] / 2 - 1) < 0.05 and abs(got["shoulders"] / P["shoulder"] / 2 - 1) < 0.08


def test_short():
    """Короткий рукав должен остаться коротким."""
    rng = np.random.default_rng(4)
    P = sweater(rng)
    P.update(sleeve=P["length"] * 0.3, elbow=P["length"] * 0.22, cuff=P["length"] * 0.2, a1l=1.0, a2l=1.0, a1r=1.1, a2r=1.1)
    f = fit(raster(P, (800, 1000)), np.random.default_rng(0).uniform(200, 700, (33, 2)), landmarks(P, rng, 0.01))
    assert f["kind"] == "short" and abs(measures(f)["sleeve"] / P["sleeve"] - 1) < 0.1


def test_balloon():
    """Рукав-фонарик: ширину над манжетой видно по силуэту."""
    rng = np.random.default_rng(5)
    for _ in range(3):
        P = sweater(rng)
        P.update(cuff=P["length"] * 0.11, puff=P["length"] * 0.16, a1l=0.6, a2l=0.4, a1r=0.7, a2r=0.4)
        got, true = measures(fit(raster(P, (800, 1000)), landmarks(P, rng, 0.01))), measures(dict(P=P, depth=0))
        assert abs(got["puff"] / true["puff"] - 1) < 0.15 and got["puff"] > got["cuff"] * 1.5
