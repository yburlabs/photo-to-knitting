"""Лист А4 рядом с вещью: даёт сантиметры и наклон камеры, измерять вещь не нужно."""
import cv2
import numpy as np

A4 = (21.0, 29.7)


def corners(mask):
    """Углы листа по его вырезу: четыре прямые по сторонам, углы на их пересечении. None, если это не лист."""
    c = max(cv2.findContours(mask.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
    hull = cv2.convexHull(c)
    if cv2.contourArea(c) < 400 or cv2.contourArea(c) < 0.93 * cv2.contourArea(hull):
        return None
    for eps in np.linspace(0.01, 0.08, 15):
        q = cv2.approxPolyDP(hull, eps * cv2.arcLength(hull, True), True)[:, 0].astype(float)
        if len(q) <= 4:
            break
    if len(q) != 4:
        return None
    pts, lines = c[:, 0].astype(float), []
    for a, b in zip(q, np.roll(q, -1, 0)):
        d = (b - a) / np.hypot(*(b - a))
        t, off = (pts - a) @ d / np.hypot(*(b - a)), np.abs((pts - a) @ [-d[1], d[0]])
        side = pts[(t > 0.08) & (t < 0.92) & (off < 6)]  # у самих углов край часто смазан
        if len(side) < 12:
            return None
        lines.append(cv2.fitLine(side.astype(np.float32), cv2.DIST_HUBER, 0, 0.01, 0.01).ravel())
    out = []
    for m, n in zip(np.roll(lines, 1, 0), lines):
        A = np.array([[m[0], -n[0]], [m[1], -n[1]]])
        if abs(np.linalg.det(A)) < 0.3:
            return None
        out.append(m[2:] + np.linalg.solve(A, n[2:] - m[2:])[0] * m[:2])
    out = np.array(out)
    poly = cv2.contourArea(out.astype(np.float32))
    return out if abs(cv2.contourArea(c) / poly - 1) < 0.06 else None


def plane(quad, size, focal=None):
    """Гомография пол (см) → фото (px) по углам листа. Камера задана фокусом: так наклон устойчив и на маленьком листе."""
    w, h = size
    f = focal or 0.75 * max(w, h)
    K = np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]], float)
    best = None
    for a, b in (A4, A4[::-1]):
        obj = np.array([[0, 0, 0], [a, 0, 0], [a, b, 0], [0, b, 0]], float)
        for q in (quad, quad[::-1]):
            ok, R, T, err = cv2.solvePnPGeneric(obj, np.ascontiguousarray(q), K, None, flags=cv2.SOLVEPNP_IPPE)
            for r, t, e in zip(R, T, err.ravel()) if ok else ():
                if t[2] > 0 and (best is None or e < best[0]):
                    best = float(e), r, t, q, obj
    if best is None:
        return None
    r, t, q, obj = steady(best[1], best[2], best[3], best[4], K)
    M = cv2.Rodrigues(r)[0]
    err = float(np.abs(cv2.projectPoints(obj, r, t, K, None)[0][:, 0] - q).max())
    return K @ np.column_stack([M[:, 0], M[:, 1], t]), err, float(np.degrees(np.arccos(min(1, abs(M[2, 2])))))


def steady(r, t, q, obj, K, noise=1.5, usual=6.0):
    """Уточняет положение листа. Снимают почти сверху, поэтому большой наклон принимаем, только если углы его ясно показывают."""
    def rest(p):
        M = cv2.Rodrigues(p[:3])[0]
        e = cv2.projectPoints(obj, p[:3], p[3:], K, None)[0][:, 0] - q
        return np.concatenate([e.ravel() / noise, M[2, :2] / np.sin(np.radians(usual))])
    p = np.concatenate([r.ravel(), t.ravel()]).astype(float)
    v, damp = rest(p), 1e-3
    for _ in range(60):
        J = np.stack([(rest(p + d) - v) / d.sum() for d in np.diag(np.maximum(1e-6, np.abs(p) * 1e-6))], 1)
        A = J.T @ J
        step = np.linalg.solve(A + damp * np.diag(np.diag(A)), -J.T @ v)
        w = rest(p + step)
        if w @ w < v @ v:
            done = v @ v - w @ w < 1e-9
            p, v, damp = p + step, w, damp / 5
            if done:
                break
        else:
            damp *= 5
    return p[:3], p[3:], q, obj


def rectify(H, size, box, limit=1600):
    """Вид сверху: какую гомографию применить к фото, какой выйдет размер и сколько пикселей в сантиметре.

    box — часть фото, которая обязана остаться в кадре.
    """
    Hi = np.linalg.inv(H)
    x0, y0, x1, y1 = box
    near = lambda p: cv2.perspectiveTransform(np.array([p], np.float32), Hi)[0]
    c = near([((x0 + x1) / 2, (y0 + y1) / 2), ((x0 + x1) / 2 + 10, (y0 + y1) / 2), ((x0 + x1) / 2, (y0 + y1) / 2 + 10)])
    k = 20 / (np.hypot(*(c[1] - c[0])) + np.hypot(*(c[2] - c[0])))  # пикселей в сантиметре у самой вещи
    up = c[2] - c[0]
    a = np.arctan2(up[0], up[1])  # повернуть так, чтобы низ фото остался внизу
    R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
    if np.linalg.det(Hi[:2, :2]) < 0:  # лист обошли в другую сторону
        R = np.diag([-1, 1]) @ np.array([[np.cos(-a), -np.sin(-a)], [np.sin(-a), np.cos(-a)]]).T
    q = near([(x0, y0), (x1, y0), (x1, y1), (x0, y1)]) @ R.T * k
    lo, hi = q.min(0), q.max(0)
    s = min(1, limit / max(hi - lo))
    A = np.eye(3)
    A[:2, :2], A[:2, 2] = R * k * s, -lo * s
    w, h = np.ceil((hi - lo) * s).astype(int)
    return A @ Hi, (int(w), int(h)), float(k * s)
