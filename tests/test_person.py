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
    assert abs(o["arm"] - arm) < 0.01 and o["hem"] == 399 and o["below_hip"] < 0
    trunk = 220  # плечи на 200, бёдра на 420: туловище длиннее руки/1,009 — мерка длины по нему, верх не выше плеч на 0,146 мерки
    assert abs(o["ratio"] - (399 - max(190, 200 - 0.146 * trunk / 1.009)) / (trunk / 1.009)) < 0.01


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

    for x in (1, -1):  # рукава толщиной 40 вдоль линий рук
        cv2.line(m.view(np.uint8), (250 + x * 70, 240), (250 + x * 100, 400), 1, 40)
    o = person.on_body(body(), m)
    arm = np.hypot(30, 100) + np.hypot(20, 100)
    assert abs(o["neck"] * arm - 52) < 4  # между высшими точками у шеи: 224 и 275
    assert 200 <= person.across(m, (250, 300), (0, 1), 500) <= 210  # поперёк вертикали: торс и прилегающие рукава


def test_bent_arm_and_sleeve_in_front():
    # левая рука согнута к камере (на фото вдвое короче), правая опущена перед телом и рукав висит ниже края, за полоской фона
    k = body(lel=(320, 250, 0.9), lwr=(310, 300, 0.9), rel=(235, 300, 0.9), rwr=(250, 400, 0.9))
    m = sweater()
    m[400:420, 150:350] = False
    m[420:460, 230:280] = True  # манжета под низом
    m[300:330, 260:270] = False  # дыра от рисунка внутри вещи — не низ
    o = person.on_body(k, m)
    arm = np.hypot(35, 100) + np.hypot(15, 100)  # прямая рука, а не медиана с согнутой
    assert abs(o["arm"] - arm) < 0.5 and o["hem"] == 399 and "bent" in o["pose"]


def test_straight_pose_is_plain():
    assert person.on_body(body(lsh=(320, 200, 0.9), rsh=(180, 200, 0.9)), sweater())["pose"] == []
    assert person.on_body(body(), sweater())["pose"] == ["turned"]  # плечи 0,49 руки: повернут


def test_hem_under_a_frame_is_not_the_hem():
    m = sweater(hem=400)
    rgb = np.full((600, 500, 3), 200, np.uint8)
    assert not person.shut(rgb, m, 399)  # под низом ровный фон: низ виден
    rgb[400:600, 20:480] = 255
    rgb[400:403, 20:480] = 0  # рамка логотипа сразу под низом и дальше по ширине кадра
    assert person.shut(rgb, m, 399)
    assert person.shut(None, sweater(hem=600), 599)  # низ на краю кадра


def test_both_arms_folded_take_the_trunk():
    k = body(lsh=(320, 200, 0.9), rsh=(180, 200, 0.9), lel=(330, 260, 0.9), rel=(170, 260, 0.9), lwr=(300, 300, 0.9), rwr=(200, 300, 0.9),
             lhip=(290, 420, 0.9), rhip=(210, 420, 0.9))
    o = person.on_body(k, sweater())
    assert abs(o["arm"] - 220 / 1.03) < 0.5 and "bent" in o["pose"]


def test_where_the_sleeve_ends():
    k = body(lsh=(320, 200, 0.9), rsh=(180, 200, 0.9))
    m = sweater()
    assert person.cuff_at(k, m) > 0.95  # рукав до запястья и дальше
    m2 = m.copy()
    m2[290:, :] = m2[290:, :] & (np.abs(np.arange(m.shape[1]) - 250) < 60)  # ниже локтя рукавов нет, только тело
    assert 0.3 < person.cuff_at(k, m2) < 0.6
