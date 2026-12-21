# Текстура переда по схеме петля в петлю и однотонная гладь для остальных деталей
import json

import cv2
import numpy as np

d = json.load(open("parts.json"))
cells, cols = d["cells"]["front"], d["colors"]
CW, CH = 16, 10  # петля шире ряда


def stitch(img, x, y, col):
    img[y : y + CH, x : x + CW] = col * 0.45
    for sg in (-1, 1):
        c = (x + CW // 2 + sg * CW // 4, y + CH // 2)
        cv2.ellipse(img, c, (CW // 4 + 1, int(CH * 0.62)), sg * 25, 0, 360, tuple(int(v) for v in col * 0.8), -1, cv2.LINE_AA)
        cv2.ellipse(img, (c[0] - sg, c[1] - 1), (max(1, CW // 6), int(CH * 0.4)), sg * 25, 0, 360, tuple(int(min(255, v * 1.05 + 8)) for v in col), -1, cv2.LINE_AA)


T, W = len(cells), len(cells[0])
img = np.zeros((T * CH, W * CW, 3), np.uint8)
for i, r in enumerate(cells):
    for x, c in enumerate(r):
        stitch(img, x * CW, (T - 1 - i) * CH, np.array(cols[c if c is not None else 0][::-1], float))
cv2.imwrite("front_tex.png", img)
plain = np.zeros((CH * 20, CW * 20, 3), np.uint8)
for y in range(20):
    for x in range(20):
        stitch(plain, x * CW, y * CH, np.array(cols[0][::-1], float))
cv2.imwrite("plain_tex.png", plain)
