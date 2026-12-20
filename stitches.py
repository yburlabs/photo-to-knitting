"""Петли на самом фото как линейка: находим решётку вязания и разворачиваем вещь в ровную сетку «петля × ряд».

Лицевая гладь даёт в спектре чёткие пики. a — частота петель поперёк, b — частота рядов, в оборотах на пиксель.
Решётка растёт от надёжного места к соседям, фазы пиков дают счёт петель без накопления ошибки.
"""
import heapq

import cv2
import numpy as np
from scipy.interpolate import RBFInterpolator
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve

PAD, STEP = 256, 10
SIGMA = 15.0
MOVES = np.vstack([np.zeros(4), *(s * np.eye(4) for s in (1, -1)), *(np.array(v, float) for v in np.ndindex(3, 3, 3, 3))])
MOVES[9:] -= 1  # все сочетания −1, 0, 1


class Spectra:
    def __init__(self, rgb):
        light = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB)[..., 0].astype(np.float32)
        d = light - cv2.GaussianBlur(light, (0, 0), 7)
        d /= np.sqrt(cv2.GaussianBlur(d * d, (0, 0), 10)) + 3
        self.r = r = int(SIGMA * 2.4)
        g = np.exp(-np.arange(-r, r) ** 2 / 2 / SIGMA**2)
        self.window = np.outer(g, g).astype(np.float32)
        self.pad = cv2.copyMakeBorder(d, r, r, r, r, cv2.BORDER_REFLECT)
        f = np.hypot(*np.meshgrid(np.arange(-128, 128), np.arange(-128, 128))) / PAD
        self.ring = (f > 0.05) & (f < 0.33)

    def patch(self, x, y):
        return self.pad[y:y + 2 * self.r, x:x + 2 * self.r] * self.window

    def at(self, x, y):
        """Амплитуды частот вокруг точки, в долях обычного уровня"""
        p = np.zeros((PAD, PAD), np.float32)
        p[:2 * self.r, :2 * self.r] = self.patch(x, y)
        c = cv2.dft(p, flags=cv2.DFT_COMPLEX_OUTPUT)
        m = np.fft.fftshift(cv2.magnitude(c[..., 0], c[..., 1]))
        return m / (np.sqrt((m[self.ring] ** 2).mean()) + 1e-9)


def read(F, v):
    x, y = np.clip(v[..., 0] * PAD + 128, 0, 254.99), np.clip(v[..., 1] * PAD + 128, 0, 254.99)
    i, j = x.astype(int), y.astype(int)
    u, t = x - i, y - j
    return np.minimum((F[j, i] * (1 - u) + F[j, i + 1] * u) * (1 - t) + (F[j + 1, i] * (1 - u) + F[j + 1, i + 1] * u) * t, 4)


def score(F, p):
    """Насколько спектр похож на гладь: у петли две ножки (2a), ряды сдвинуты (b ± a)"""
    a, b = p[..., :2], p[..., 2:]
    return read(F, 2 * a) + 0.5 * read(F, a) + read(F, b + a) + read(F, b - a) + 0.3 * read(F, 2 * b)


def refine(F, p0, tight=0.012):
    p, s = np.asarray(p0, float), 0
    for step in (0.006, 0.003, 0.0015, 0.0007):
        for _ in range(3):
            q = p + MOVES * step
            v = score(F, q) - (((q - p0) / tight) ** 2).sum(-1) * 0.5
            k = int(v.argmax())
            if k == 0:
                break
            p = q[k]
    s = float(score(F, p))
    return p, s


def seed(sp, mask):
    """Надёжное место, с которым согласно большинство других: на рукаве петли идут иначе, чем на переде"""
    ys, xs = np.where(cv2.erode(mask.astype(np.uint8), np.ones((41, 41))) > 0)
    if not len(ys):
        return None
    found = []
    pick = np.linspace(0, len(ys) - 1, 60).astype(int)
    for x, y in np.random.default_rng(1).permutation(np.c_[xs, ys])[pick]:
        F, best = sp.at(x, y), None
        top = np.argwhere((F == cv2.dilate(F, np.ones((7, 7)))) & sp.ring)
        top = top[np.argsort(-F[tuple(top.T)])][:8]
        for j, i in top:
            two = np.array([i - 128, j - 128]) / PAD
            for a in (two / 2, two):  # пик бывает и от петли, и от её ножки
                a = a if a[0] > 0 else -a
                size = np.hypot(*a)
                if not 0.03 < size < 0.2 or abs(a[1]) > 1.3 * a[0]:
                    continue
                t, k = np.meshgrid(np.radians(np.arange(68, 113, 4)), np.arange(1.0, 1.95, 0.07))
                c, s = np.cos(t.ravel()), np.sin(t.ravel())
                b = np.c_[c * a[0] - s * a[1], s * a[0] + c * a[1]] * k.ravel()[:, None]
                p = np.c_[np.repeat(a[None], len(b), 0), b]
                # вещь на фото стоит горлом вверх: сильный наклон столбиков менее вероятен
                v = score(F, p) - 2 * (np.arctan2(a[1], a[0]) / np.radians(30)) ** 2
                m = int(v.argmax())
                if best is None or v[m] > best[0]:
                    best = float(v[m]), int(x), int(y), p[m]
        if best and best[0] > 7:
            found.append(best)
    if not found:
        return None
    P = np.array([f[3] for f in found])
    same = [(np.hypot(*(P - p)[:, :2].T) < 0.3 * np.hypot(*p[:2])) & (np.hypot(*(P - p)[:, 2:].T) < 0.3 * np.hypot(*p[2:])) for p in P]
    return max(zip(found, same), key=lambda f: f[1].sum() + f[0][0] / 20)[0]


def grow(sp, mask, start, least=6.5):
    """Растим решётку по вещи, пока отклик сильный, а соседи согласны между собой"""
    h, w = mask.shape
    x, y = (v // STEP * STEP for v in start[1:3])
    p, s = refine(sp.at(x, y), start[3], 0.02)
    heap, done, n = [(-s, 0, x, y, p)], {}, 1
    base = np.hypot(*p[:2]), np.hypot(*p[2:])
    while heap:
        s, _, x, y, p = heapq.heappop(heap)
        if (x, y) in done:
            continue
        a, b = p[:2], p[2:]
        size = np.hypot(*a) / base[0], np.hypot(*b) / base[1]
        ok = -s > least and 0.55 < size[0] < 1.7 and 0.5 < size[1] < 1.7 and abs(a[0] * b[1] - a[1] * b[0]) > 0.6 * np.hypot(*a) * np.hypot(*b)
        done[x, y] = p if ok else None
        if not ok:
            continue
        for dx, dy in ((STEP, 0), (-STEP, 0), (0, STEP), (0, -STEP)):
            u, v = x + dx, y + dy
            if 0 <= u < w and 0 <= v < h and (u, v) not in done and mask[v, u]:
                around = [done[k] for k in ((u + i * STEP, v + j * STEP) for i in (-1, 0, 1) for j in (-1, 0, 1)) if done.get(k) is not None]
                q, t = refine(sp.at(u, v), np.median(around, 0))
                heapq.heappush(heap, (-t, n, u, v, q))
                n += 1
    return {k: p for k, p in done.items() if p is not None}


def joined(g, slack=0.13):
    """Самая большая связная часть: через глубокую складку на рукав не переходим"""
    def close(k, q):
        return all(np.hypot(*(g[k][i:i + 2] - g[q][i:i + 2])) < slack * np.hypot(*g[k][i:i + 2]) for i in (0, 2))
    left, best = set(g), set()
    while left:
        todo = [left.pop()]
        seen = set(todo)
        while todo:
            k = todo.pop()
            for d in ((STEP, 0), (-STEP, 0), (0, STEP), (0, -STEP)):
                q = k[0] + d[0], k[1] + d[1]
                if q in left and close(k, q):
                    left.discard(q)
                    seen.add(q)
                    todo.append(q)
        best = max(best, seen, key=len)
    return {k: g[k] for k in best}


def count(sp, g):
    """Номер петли и ряда в каждом узле: разности фаз между соседями, сведённые вместе"""
    r, keys = sp.r, sorted(g)
    ix, P = {k: i for i, k in enumerate(keys)}, np.array([g[k] for k in keys])
    yy, xx = np.mgrid[-r:r, -r:r].astype(np.float32)
    ph = np.zeros((len(keys), 3), complex)
    for i, (x, y) in enumerate(keys):
        p, a, b = sp.patch(x, y), P[i, :2], P[i, 2:]
        for j, f in enumerate((2 * a, b + a, b - a)):
            ph[i, j] = (p * np.exp(-2j * np.pi * (f[0] * xx + f[1] * yy))).sum()
    turn, w = np.angle(ph) / 2 / np.pi, np.abs(ph) / np.median(np.abs(ph), 0)
    E = np.array([(ix[k], ix[q]) for k in keys for q in ((k[0] + STEP, k[1]), (k[0], k[1] + STEP)) if q in ix])
    X = np.array(keys, float)
    d, M = X[E[:, 1]] - X[E[:, 0]], (P[E[:, 0]] + P[E[:, 1]]) / 2
    du, dv = (M[:, :2] * d).sum(1), (M[:, 2:] * d).sum(1)
    guess = np.c_[2 * du, dv + du, dv - du]
    off = turn[E[:, 1]] - turn[E[:, 0]] - guess
    off -= np.round(off)
    seen = guess + off
    W = np.minimum(w[E[:, 0]], w[E[:, 1]]).clip(0.02, 1.5) * np.exp(-(off / 0.22) ** 2) + 0.01
    C, m, n, trust = np.array([[2, 0], [1, 1], [-1, 1]], float), len(E), len(keys), 1.0
    for _ in range(5):  # где соседи спорят, вес падает
        R, c, v = [np.array([3 * m, 3 * m + 1])], [np.array([0, 1])], [np.ones(2)]
        s = np.sqrt(W * trust)
        for j in range(3):
            for k in (0, 1):
                if C[j, k]:
                    R += [np.arange(m) * 3 + j] * 2
                    c += [E[:, 1] * 2 + k, E[:, 0] * 2 + k]
                    v += [s[:, j] * C[j, k], -s[:, j] * C[j, k]]
        S = coo_matrix((np.concatenate(v), (np.concatenate(R), np.concatenate(c))), shape=(3 * m + 2, 2 * n)).tocsr()
        U = spsolve((S.T @ S).tocsc(), S.T @ np.r_[(seen * s).ravel(), 0, 0]).reshape(-1, 2)
        e = (U[E[:, 1]] - U[E[:, 0]]) @ C.T - seen
        trust = 1 / (1 + (e / 0.06) ** 2)
    return X, U, float(np.percentile(np.abs(e), 90))


def ratio(X, U, size, focal=None):
    """Сколько рядов по высоте приходится на ширину петли: из перспективы плоской вещи"""
    H, ok = cv2.findHomography(U, X, cv2.RANSAC, 0.008 * max(size))
    if H is None:
        return None
    w, h = size
    f = focal or 0.75 * max(w, h)
    M = np.linalg.inv(np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1]])) @ H
    a, b = M[:, 0], M[:, 1]
    skew = float(np.degrees(np.arccos(a @ b / np.linalg.norm(a) / np.linalg.norm(b))))
    return dict(rows=float(np.linalg.norm(a) / np.linalg.norm(b)), skew=skew, flat=float(ok.mean()), H=H)


def unroll(rgb, mask, focal=None, cell=14, limit=1500):
    """Вид сверху, где каждая петля одной ширины. None, если петель не видно."""
    sp = Spectra(rgb)
    start = seed(sp, mask)
    if start is None or start[0] < 8:
        return None
    g = joined(grow(sp, mask, start))
    if len(g) < 400:
        return None
    X, U, noise = count(sp, g)
    h, w = mask.shape
    k = ratio(X, U, (w, h), focal)
    if k is None or not 1.1 < k["rows"] < 1.9 or abs(k["skew"] - 90) > 12 or noise > 0.2:
        return None
    # узлы ложатся на плоскость плюс плавные складки; за краем глади (резинка, ворот) продолжаем плавно
    near = cv2.perspectiveTransform(U[None].astype(float), k["H"])[0]
    few = np.random.default_rng(2).permutation(len(U))[:1800]
    folds = RBFInterpolator(U[few] / [1, k["rows"]], (X - near)[few], neighbors=60, smoothing=3.0, kernel="linear")
    ys, xs = np.where(mask)
    edge = cv2.perspectiveTransform(np.c_[xs, ys][::97][None].astype(float), np.linalg.inv(k["H"]))[0]
    lo = np.maximum(edge.min(0), U.min(0) - [14, 22]) - 1
    hi = np.minimum(edge.max(0), U.max(0) + [14, 22]) + 1
    cx = min(cell, limit / (hi - lo)[0], limit / (hi - lo)[1] * k["rows"])
    cy = cx / k["rows"]
    W, H = (int((hi - lo)[0] * cx), int((hi - lo)[1] * cy))
    gx, gy = np.meshgrid(np.arange(0, W + 12, 12), np.arange(0, H + 12, 12))
    q = np.c_[gx.ravel() / cx + lo[0], gy.ravel() / cy + lo[1]]
    at = cv2.perspectiveTransform(q[None], k["H"])[0] + folds(q / [1, k["rows"]])
    at = cv2.resize(at.reshape(*gx.shape, 2).astype(np.float32), None, fx=12, fy=12, interpolation=cv2.INTER_LINEAR)
    # cv2.resize считает центры клеток: сдвигаем на полклетки
    at = cv2.warpAffine(at, np.float32([[1, 0, -5.5], [0, 1, -5.5]]), (W, H), borderMode=cv2.BORDER_REPLICATE)
    pic = cv2.remap(rgb, at[..., 0], at[..., 1], cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=(128, 128, 128))
    m = cv2.remap(mask.astype(np.uint8), at[..., 0], at[..., 1], cv2.INTER_NEAREST, borderValue=0) > 0
    return dict(rgb=pic, mask=m, stitch=float(cx), row=float(cy), rows=k["rows"], skew=k["skew"], nodes=X, cells=U, noise=noise, at=at, origin=lo)


def ribbing(rgb, cx, cell):
    """Где резинка: у глади видны обе ножки каждой петли, шаг полпетли. В резинке 1×1 изнаночные спрятаны, шаг вдвое крупнее."""
    g = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY).astype(np.float32)
    g -= cv2.GaussianBlur(g, (0, 0), cell * 1.6)
    x = np.arange(g.shape[1])
    power = []
    for period in (2 * cell, cell, cell / 2):
        wave = np.exp(-2j * np.pi * x / period)
        re, im = (cv2.GaussianBlur((g * w).astype(np.float32), (0, 0), sigmaX=3 * cell, sigmaY=1) for w in (wave.real, wave.imag))
        power.append(cv2.GaussianBlur(re * re + im * im, (0, 0), sigmaX=2, sigmaY=cell * 0.5))
    return (power[0] + power[1]) / (sum(power) + 1e-6)


def runs(flags):
    """Отрезки подряд идущих True: [(начало, конец)]"""
    d = np.diff(np.r_[0, np.asarray(flags, int), 0])
    return list(zip(np.where(d == 1)[0], np.where(d == -1)[0]))


def middle(r):
    """Ось переда: где левая и правая половины больше всего похожи зеркально"""
    k = 4 / r["stitch"]
    lab = cv2.cvtColor(cv2.resize(r["rgb"], None, fx=k, fy=k, interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2LAB).astype(np.float32)
    lab[..., 0] *= 0.3
    m = cv2.resize(r["mask"].astype(np.uint8), (lab.shape[1], lab.shape[0])) > 0
    w, best = lab.shape[1], None
    for c in range(int(w * 0.3), int(w * 0.7)):
        n = min(c, w - c)
        a, b = lab[:, c - n:c], lab[:, c:c + n][:, ::-1]
        ma, mb = m[:, c - n:c], m[:, c:c + n][:, ::-1]
        both = ma & mb
        if both.sum() < 0.3 * m.sum() / 2:
            continue
        d = np.minimum(np.abs(a - b).sum(-1), 60)[both].mean() + 25 * (ma ^ mb)[:, n // 3:].mean()
        if best is None or d < best[0]:
            best = d, c
    return (best[1] if best else w / 2) / k


def guess(r):
    """Первая прикидка точек на развёрнутой вещи. Вещь считаем симметричной: обрезанная половина берётся с другой стороны."""
    c, m = r["stitch"], r["mask"]
    h, w = m.shape
    cx = middle(r)
    rib = ribbing(r["rgb"], cx, c)
    mid = slice(int(cx - 9 * c), int(cx + 9 * c))
    line = np.median(rib[:, mid], 1) > 0.72
    line &= m[:, mid].mean(1) > 0.5
    rows = [(a, b) for a, b in runs(line) if b - a > 2.5 * c]
    inside = np.where(m[:, int(cx)])[0]
    top, hem = int(inside.min()), int(inside.max()) + 1
    low = next(((a, b) for a, b in rows[::-1] if hem - b < 4 * c), None)
    high = next(((a, b) for a, b in rows if a - top < 8 * c and b < (top + hem) / 2), None)
    if low:
        ok = np.median(rib[low[0] + (low[1] - low[0]) // 3:low[1] - (low[1] - low[0]) // 4], 0) > 0.6
        ok &= m[(low[0] + low[1]) // 2]
        span = max(((a, b) for a, b in runs(cv2.morphologyEx(ok.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((1, int(5 * c)), np.uint8)).ravel()) if a < cx < b), key=lambda s: s[1] - s[0], default=None)
    if low and span:  # рядом может лежать рукав, тоже в резинку: низ кончается там, где тёмная щель
        light = cv2.cvtColor(r["rgb"][low[0]:low[1]], cv2.COLOR_RGB2GRAY).astype(np.float32)
        light = cv2.GaussianBlur(np.median(light, 0)[None], (0, 0), c * 0.6)[0]
        dark = light < 0.78 * np.median(light[span[0]:span[1]])
        u, v = (r["cells"] - r["origin"]).T * [[c], [r["row"]]]
        near = u[(v > hem - 0.35 * (hem - top)) & (v < hem)]  # докуда гладь посчитана без разрыва, край не ближе
        ends = []
        for side, x0, stop in ((1, np.percentile(near, 99.5), span[1]), (-1, np.percentile(near, 0.5), span[0])):
            xs = np.arange(int(x0), x0 + side * min(abs(stop - x0), 11 * c), side).astype(int)  # тень складки светлее щели, берём самое тёмное
            x = min(xs, key=lambda x: light[x], default=None)
            if x is None or not dark[x]:
                ends.append(x0 + side * c)
                continue
            # сам край уходит в тень: он там, где за щелью снова светлеет
            out = np.clip(np.arange(x, x + side * int(3 * c), side), 0, w - 1)
            ends.append(int(out[np.argmax(light[out] > (light[x] + light[out].max()) / 2)]))
        span = min(ends), max(ends)
    half = max(cx - span[0], span[1] - cx) if low and span else np.abs(r["cells"][:, 0] - r["origin"][0] - cx / c).max() * c
    neck = 0.26 * half * 2
    front = high[1] if high else top + 0.12 * (hem - top)
    edge = lambda x: int(np.argmax(m[:, int(x)])) if 0 <= x < w and m[:, int(x)].any() else None
    tips = [y for y in (edge(cx - half * 0.97), edge(cx + half * 0.97)) if y]
    sides = [y for y in (edge(cx - neck), edge(cx + neck)) if y]
    y = float(np.clip(np.mean(sides) if sides else front - 5 * c, front - 9 * c, front - 2 * c))
    length = hem - y
    slope = float(np.clip((min(tips, key=lambda t: abs(t - y - 0.1 * length)) - y) if tips else 0, 0, 0.14 * length))
    P = dict(x=float(cx), y=y, rot=0.0, neck=float(neck), neck_back=1.5 * c, shoulder=float(half), slope=slope, chest=float(half),
             armpit=0.41 * length, hem=float(half), length=float(length), sleeve=0.85 * length, elbow=0.3 * length, cuff=0.2 * length,
             a1l=0.6, a2l=0.6, a1r=0.6, a2r=0.6, collar=float(min(6 * c, (high[1] - high[0]) if high else 5 * c)), puff=0.0)
    return P, float(front - y), float(hem - low[0]) if low else 0.0
