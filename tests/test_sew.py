"""Связать, сшить, разложить: размеры собранной вещи должны совпасть с теми, что просили."""
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).parent))
from sew import garment, pattern  # noqa: E402

BASE = dict(front="solid", neckline="round", band=3, upper=17, gs=21, gr=28, chest=50, hem=48, length=62, shoulders=42, neck=20, neck_depth=8, neck_back=2,
            slope=3, armhole=20, sleeve=48, cuff=10, rib=5, collar=3, puff=0)
WIDE = dict(BASE, gs=16, gr=20, chest=60, hem=56, length=68, shoulders=50, neck=22, armhole=23, upper=20, sleeve=46, cuff=11)
ANGLES = dict(drop=[90], setin=[55, 72], raglan=[72, 86])  # под каким углом рукав ложится без складок


def sewn(sizes):
    """Собранная вещь: грудь, длина, рукав, насколько разошлись швы и энергия складок"""
    c, best = pattern(sizes), None
    for a in ANGLES[sizes["cut"]]:
        z = garment(c, a)
        o = z.solve(soft=0.3, iters=2500)
        if best is None or o.fun < best[1]:
            best = z, o.fun
    z, energy = best
    x, B, s2 = z.x, z.own["back"], z.own["s2"]["cuff"]
    start = B["hr"][0] if "hr" in B else B["ar"][-1]
    return dict(chest=abs(x[B["sr"][-2], 0] - x[B["sl"][1], 0]), length=x[B["hem"], 1].mean() - x[B["neck"], 1].min(),
                sleeve=np.hypot(*(x[s2[len(s2) // 2]] - x[start])), gap=z.gap.max(), slack=z.slack), c["L"] / c["q"]


@pytest.mark.parametrize("cut", ANGLES)
@pytest.mark.parametrize("base", [BASE, WIDE])
def test_sizes(cut, base):
    got, sleeve = sewn(dict(base, cut=cut))
    assert got["gap"] < 0.3
    for name, d in got["slack"]:
        assert abs(d) < (2 if name in ("пройма", "реглан") else 0.5), (name, d)
    assert abs(got["chest"] - base["chest"]) < 3
    assert abs(got["length"] - base["length"]) < 1.5
    assert abs(got["sleeve"] - sleeve) < 3


def test_wrong_sleeve_shows():
    """Рукав от другой проймы: длины краёв не сойдутся, и мы это увидим"""
    c, other = (pattern(dict(BASE, cut="drop", armhole=a)) for a in (20, 26))
    for k in ("under", "L", "st"):
        c[k] = other[k]
    c["parts"]["sleeve"] = other["parts"]["sleeve"]
    z = garment(c, 90)
    z.solve(iters=1)
    assert max(abs(d) for name, d in z.slack if name == "пройма") > 8
