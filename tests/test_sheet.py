"""Лист А4: рисуем лист и вещь известной длины под наклонённой камерой, ищем сантиметры обратно."""
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).parent.parent))
import sheet  # noqa: E402

SIZE = (1200, 1600)


def view(rng, focal):
    f = focal * np.hypot(*SIZE)
    K = np.array([[f, 0, SIZE[0] / 2], [0, f, SIZE[1] / 2], [0, 0, 1]])
    tilt, turn = np.radians(rng.uniform(0, 14)), rng.uniform(0, 2 * np.pi)
    M = cv2.Rodrigues(np.array([np.cos(turn), np.sin(turn), 0]) * tilt)[0] @ cv2.Rodrigues(np.array([0, 0, rng.uniform(-0.4, 0.4)]))[0]
    t = np.array([0, 0, f * 110 / SIZE[1]])
    return K @ np.column_stack([M[:, 0], M[:, 1], t])


def move(H, p):
    return cv2.perspectiveTransform(np.array([p], np.float32), H)[0]


def test_scale():
    rng = np.random.default_rng(1)
    for known in (True, False):
        err = []
        for _ in range(120):
            H = view(rng, 0.6 if known else 0.8)  # на глаз программа берёт 0,6
            a = rng.uniform(0, 2 * np.pi)
            R = np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
            page = np.array([[0, 0], [21, 0], [21, 29.7], [0, 29.7]]) @ R + [rng.uniform(-30, 20), -42]
            m = np.zeros(SIZE[::-1], np.uint8)
            cv2.fillConvexPoly(m, np.round(move(H, page) * 16).astype(np.int32), 1, cv2.LINE_8, 4)
            q = sheet.corners(m > 0)
            if move(H, page).min() < 0 or (move(H, page) > np.array(SIZE)).any():
                continue
            assert q is not None
            G, _, _ = sheet.plane(q, SIZE, 0.6 * np.hypot(*SIZE) if known else None)
            ends = move(np.linalg.inv(G), move(H, [[0, -15], [0, 45]]))
            err.append(abs(np.hypot(*(ends[0] - ends[1])) / 60 - 1) * 100)
        print("фокус известен" if known else "фокус на глаз", "ошибка, %:", round(float(np.median(err)), 1), "худшая", round(max(err), 1), "из", len(err))
        assert np.median(err) < (1.5 if known else 3)


def test_not_a_sheet():
    m = np.zeros((600, 600), np.uint8)
    cv2.circle(m, (300, 300), 120, 1, -1)
    assert sheet.corners(m > 0) is None


def test_level():
    """После выравнивания лист снова прямоугольный, а масштаб сходится."""
    rng = np.random.default_rng(2)
    for _ in range(10):
        H = view(rng, 0.6)
        A, size, scale = sheet.rectify(H, SIZE, (100, 100, 1100, 1500))
        q = move(A @ H, [[0, 0], [21, 0], [21, 29.7], [0, 29.7]])
        side = np.hypot(*(q - np.roll(q, -1, 0)).T) / scale
        assert np.allclose(side, [21, 29.7, 21, 29.7], atol=0.3)
        assert min(size) > 200 and np.linalg.det((A @ H)[:2, :2]) * np.linalg.det(H[:2, :2]) > 0
