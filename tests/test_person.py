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


def test_neck_and_sleeves_across():
    m = sweater()
    m[190:215, 225:275] = False  # вырез горловины шириной 50
    import cv2

    for s, x in (("l", 1), ("r", -1)):  # рукава толщиной 40 вдоль линий рук
        cv2.line(m.view(np.uint8), (250 + x * 70, 240), (250 + x * 100, 400), 1, 40)
    o = person.on_body(body(), m)
    arm = np.hypot(30, 100) + np.hypot(20, 100)
    assert abs(o["neck"] * arm - 52) < 4  # между высшими точками у шеи: 224 и 275
    assert 200 <= person.across(m, (250, 300), (0, 1), 500) <= 210  # поперёк вертикали: торс и прилегающие рукава
