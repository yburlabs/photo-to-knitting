"""Длина вещи на человеке по точкам тела: без модели, на нарисованных точках и маске."""

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))
import person  # noqa: E402


def body(**over):
    k = {n: (0.0, 0.0, 0.0) for n in person.NAMES}
    k.update(lsh=(300, 200, 0.9), rsh=(200, 200, 0.9), lel=(330, 300, 0.9), rel=(170, 300, 0.9), lwr=(350, 400, 0.9), rwr=(150, 400, 0.9),
             lhip=(280, 420, 0.9), rhip=(220, 420, 0.9))
    k.update(over)
    return k


def sweater(top=190, hem=400):
    m = np.zeros((600, 500), bool)
    m[top:hem, 150:350] = True
    return m


def test_ratio_of_arm():
    o = person.on_body(body(), sweater())
    arm = np.hypot(30, 100) + np.hypot(20, 100)  # две медианы отрезков плечо-локоть и локоть-запястье
    assert abs(o["ratio"] - 210 / arm) < 0.01 and o["hem"] == 399 and o["below_hip"] < 0


def test_no_person_no_answer():
    assert person.on_body(body(lhip=(280, 420, 0.1)), sweater()) is None
    assert person.on_body(body(lel=(0, 0, 0.1), rel=(0, 0, 0.1)), sweater()) is None  # локтей не видно: длину руки не знаем
    assert person.on_body(body(lwr=(0, 0, 0.1), rwr=(0, 0, 0.1)), sweater()) is not None  # хватит и плеча с локтем


def test_top_far_below_shoulders_is_not_a_collar():
    assert person.on_body(body(), sweater(top=300)) is None
