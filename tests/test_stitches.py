"""Нарисованная гладь с известным числом петель, снятая сбоку: программа должна насчитать столько же."""
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
import stitches  # noqa: E402

W, H = 70, 96  # петель и рядов


def knitted(rng, cell=24, row=16):
    """Лицевая гладь: у каждой петли две наклонные ножки"""
    img = np.full((H * row, W * cell, 3), (120, 40, 80), np.uint8)
    for y in range(-1, H + 1):
        for x in range(W):
            tone = [int(v) for v in np.clip(np.array([215, 90, 150]) + rng.normal(0, 9), 0, 255)]
            for g in (-1, 1):
                a = (int((x + 0.5 + g * 0.36) * cell), int((y - 0.35) * row))
                b = (int((x + 0.5 + g * 0.1) * cell), int((y + 0.95) * row))
                cv2.line(img, a, b, tone, 7, cv2.LINE_AA)
    return img


def shot(flat, turn, tilt, size=(900, 1200)):
    """Снимок настоящей камерой: вещь повёрнута на turn и лежит под наклоном tilt, в градусах"""
    h, w = flat.shape[:2]
    f = 0.75 * max(size)
    R = cv2.Rodrigues(np.array([np.radians(tilt), 0, 0]))[0] @ cv2.Rodrigues(np.array([0, 0, np.radians(turn)]))[0]
    far = f * max(w / size[0], h / size[1]) * 1.3
    K = np.array([[f, 0, size[0] / 2], [0, f, size[1] / 2], [0, 0, 1]])
    M = K @ np.column_stack([R[:, 0], R[:, 1], [0, 0, far]]) @ np.array([[1, 0, -w / 2], [0, 1, -h / 2], [0, 0, 1]])
    out = cv2.warpPerspective(flat, M, size, flags=cv2.INTER_AREA, borderValue=(230, 225, 215))
    return cv2.GaussianBlur(out, (3, 3), 0), M


@pytest.mark.parametrize("turn,tilt", [(0, 0), (14, 20), (-18, 30)])
def test_counts_stitches(turn, tilt):
    cell, row = 24, 16
    img, M = shot(knitted(np.random.default_rng(1), cell, row), turn, tilt)
    mask = cv2.warpPerspective(np.full((H * row, W * cell), 255, np.uint8), M, img.shape[1::-1]) > 0
    r = stitches.unroll(img, mask)
    assert r is not None
    # узлы решётки обратно на ровное полотно: там петля всегда одной ширины
    true = cv2.perspectiveTransform(r["nodes"][None], np.linalg.inv(M))[0] / [cell, row]
    for k, size in ((0, W), (1, H)):
        slope, start = np.polyfit(true[:, k], r["cells"][:, k], 1)
        assert abs(slope - 1) * size < 1.0, "счёт ушёл больше чем на одну петлю"
        assert np.abs(r["cells"][:, k] - slope * true[:, k] - start).max() < 0.6
    assert abs(r["rows"] - cell / row) < 0.12
    assert abs(r["skew"] - 90) < 4


def test_plain_cloth_is_refused():
    rng = np.random.default_rng(2)
    img = np.clip(rng.normal(150, 12, (900, 700, 3)), 0, 255).astype(np.uint8)
    assert stitches.unroll(cv2.GaussianBlur(img, (5, 5), 0), np.ones((900, 700), bool)) is None
