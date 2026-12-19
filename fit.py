"""Подгонка: двигаем размеры деталей, пока силуэт не совпадёт с вырезанной вещью."""
import cma
import cv2
import numpy as np

from shape import NAMES, from_points, outline

PIT = 0.004
BALLOON = 0.07  # уже этой доли длины вещи: обычная складка, не фонарик
SIZE = 220  # рабочая высота маски: хватает точности ~0,3 см и считается быстро


def raster(P, shape):
    out = np.zeros(shape, np.uint8)
    for q in outline(P):
        cv2.fillPoly(out, [np.round(q * 8).astype(np.int32)], 1, shift=3)
    return out > 0


def iou(a, b):
    return float((a & b).sum() / max(1, (a | b).sum()))


def sane(P, L, kind="long"):
    """Штраф за невозможную вещь: плечи уже горловины, пройма ниже подола и т. п."""
    bad = 0.0
    low, high = dict(long=(0.55, 1.2), short=(0.12, 0.62), none=(0, 1))[kind]
    for lo, hi in ((0.06, P["neck"] / L), (P["neck"] * 1.15, P["shoulder"]), (P["shoulder"] * 0.85, P["chest"]),
                   (P["slope"] + 0.12 * L, P["armpit"]), (P["armpit"], P["length"] * 0.6), (0.0, P["slope"]),
                   (0.0, P["neck_back"]), (P["cuff"], P["elbow"] * 1.25), (0.03 * L, P["cuff"]), (P["elbow"], np.hypot(P["armpit"] - P["slope"], 0) * 1.35),
                   (0.72 * P["chest"], P["hem"]), (P["hem"], 1.45 * P["chest"]), (P["slope"], 0.22 * L),
                   (low * L, P["sleeve"]), (P["sleeve"], high * L), (P["cuff"], 0.2 * L), (P["elbow"], 0.36 * L),
                   (0.0, P["collar"]), (P["collar"], 0.25 * L), (0.0, P["puff"]), (P["puff"], 0.28 * L)):
        scale = L if hi > 1 or lo > 1 else 1
        bad += max(0.0, (lo - hi) / scale)
    for g in "lr":  # рукав не уходит под корпус
        bad += 0.5 * max(0.0, -0.1 - P["a1" + g]) + 0.5 * max(0.0, -0.35 - P["a2" + g])
    return bad


def compare(P, small):
    """За один проход: совпадение с силуэтом и доля вещи, где рукав лежит поверх корпуса или вывернут сам через себя.

    Второе силуэт не портит, а измерить так нельзя, поэтому это штраф.
    """
    area = cv2.countNonZero(small)
    total, parts, twist = np.zeros(small.shape, np.uint8), outline(P), 0.0
    for i, q in enumerate(parts):
        m = np.zeros(small.shape, np.uint8)
        cv2.fillPoly(m, [np.round(q * 8).astype(np.int32)], 1, shift=3)
        cv2.add(total, m, total)
        if i:
            twist += max(0.0, cv2.countNonZero(m) - cv2.contourArea(q.astype(np.float32)) - 0.02 * area)
    both = cv2.countNonZero(cv2.bitwise_and(total, total, mask=small))
    over = cv2.countNonZero(cv2.compare(total, 1, cv2.CMP_GT))
    return both / max(1, area + cv2.countNonZero(total) - both), 0.6 * (over + 2 * twist) / max(1, area)


def generic(small):
    """Запасные старты, если точки не нашлись: типовые свитера, узкий и широкий, вписанные в силуэт."""
    flat = small.astype(np.uint8)
    ys, xs = np.where(small)
    H, W, top = ys.max() - ys.min(), xs.max() - xs.min(), ys.min()
    best = {}
    for lk, up in ((0.8, 0), (0.95, 0), (1.0, 0), (0.75, 0.12), (0.87, 0.12)):
        L = H * lk
        for ck in (0.27, 0.35, 0.43):
            for a in (0.1, 0.35, 0.7, 1.2):
                c = L * ck
                sl = min(0.95 * L, max(0.3 * L, (W / 2 - 0.9 * c) / max(0.15, np.sin(a)))) if a > 0.5 else 0.85 * L
                for x in (np.median(xs), (xs.max() + xs.min()) / 2):
                    P = dict(x=float(x), y=float(top + up * H), collar=up * H + 0.01 * L, puff=0.0, rot=0.0,
                             neck=0.16 * L, neck_back=0.02 * L, shoulder=0.95 * c, slope=0.06 * L, chest=c, armpit=0.4 * L,
                             hem=0.97 * c, length=L, sleeve=sl, elbow=0.2 * L, cuff=0.14 * L, a1l=a, a2l=a * .7, a1r=a, a2r=a * .7)
                    v = np.subtract(*compare(P, flat))
                    if ck not in best or v > best[ck][0]:
                        best[ck] = v, P
    return [P for _, P in sorted(best.values(), key=lambda b: -b[0])[:2]]


def fit(mask, points, short=None, bare=False, seed=1, hold=0.02, even=0.01):
    ys, xs = np.where(mask)
    k = SIZE / (ys.max() - ys.min() + 1)
    pad, side = 12, 70  # запас по бокам, чтобы лишний рукав не прятался за краем
    off = np.array([xs.min() - side / k, ys.min() - pad / k])
    h, w = SIZE + 2 * pad, int((xs.max() - xs.min() + 1) * k) + 2 * side
    small = cv2.warpAffine(mask.astype(np.uint8) * 255, np.float32([[k, 0, -off[0] * k], [0, k, -off[1] * k]]), (w, h), flags=cv2.INTER_AREA) > 127
    starts = []
    for p, sleeve in ((short, "none"),) if bare else ((points, "long"), (short, "short")):
        if p is None:
            continue
        P0 = from_points((np.asarray(p, float) - off) * k)
        depth = P0.pop("front_depth")
        if sleeve == "none":
            P0.update(sleeve=0.0, elbow=0.05 * P0["length"], cuff=0.05 * P0["length"])
        v = iou(raster(P0, small.shape), small)
        starts.append((v, P0, depth, sleeve, v >= 0.68 and sane(P0, P0["length"], sleeve) < 0.15))
    starts.sort(key=lambda a: -a[0])
    first, trusted = starts[0][0], any(a[4] for a in starts)
    best = None
    tries = [(P0, depth, hold, sleeve) for _, P0, depth, sleeve, good in starts if good or bare] + [(G, 0.12 * G["length"], 0.0, "long") for G in ([] if bare else generic(small))]
    for P, d, h, sleeve in tries:
        r = min((polish(small, P, seed + i, h, even, sleeve) for i in range(2)), key=lambda a: a[0])  # два захода: подгонка иногда застревает
        if best is None or r[0] < best[0] - (0.04 if h == 0 and trusted else 0):
            best = (*r, d, sleeve)
        if best[0] < 0.1:  # уже село хорошо, остальные старты не нужны
            break
    cost, score, P, depth, kind = best
    if kind != "none":  # фонарик признаём, только если с ним силуэт заметно точнее
        full = polish(small, dict(P, puff=0.1 * P["length"]), seed, 0.002, even, kind, True)
        if full[0] < cost and full[2]["puff"] > BALLOON * P["length"]:
            _, score, P = full
    full = {n: (v if n.startswith("a1") or n.startswith("a2") or n == "rot" else v / k) for n, v in P.items()}
    full["x"] += off[0]
    full["y"] += off[1]
    # манжету точнее видно на самом контуре; складка её только сужает, поэтому верим рукаву пошире
    seen = cuffs(mask, full) if kind == "long" else []
    cuff = float(np.clip(max(seen), 0.7 * full["cuff"], 1.8 * full["cuff"])) if seen else full["cuff"]
    return dict(P=full, cuff=cuff, depth=depth / k, iou=score, iou_points=first, trusted=bool(trusted), kind=kind)


def polish(small, P0, seed, hold, even, kind, balloon=False):
    """Подгонка от одного старта. Возвращает (оценку, совпадение, параметры)."""
    L = P0["length"]
    free = np.array([0.0 if kind == "none" and n in ("sleeve", "elbow", "cuff", "puff", "a1l", "a2l", "a1r", "a2r") else 1.0 for n in NAMES])
    free[NAMES.index("puff")] = balloon
    x0 = np.array([P0[n] for n in NAMES])
    step = np.array([.04 * L, .04 * L, .05, .03 * L, .02 * L, .05 * L, .03 * L, .05 * L, .05 * L, .05 * L, .05 * L, .07 * L, .03 * L, .03 * L, .25, .25, .25, .25, .04 * L, .05 * L]) * free
    # насколько верим точкам: у горловины и подола сильнее, у подмышек слабее
    trust = np.array([0, 0, 0, .9, .3, 2., .6, 1.5, .8, 1.2, 0, .15, .15, .3, 0, 0, 0, 0, .15, .05])

    flat = small.astype(np.uint8)

    def own(P):
        v, wrong = compare(P, flat)
        # где рукав прижат, подмышки по силуэту не видно: тогда держимся обычной доли вещи
        z = abs(np.log(max(P["armpit"], 1) / (0.41 * P["length"]))) / 0.13
        usual = PIT * (z * z if z < 1 else 2 * z - 1)
        return 1 - v + wrong + usual + even * ((P["chest"] / P["hem"] - 1.05) / 0.12) ** 2 + 3 * sane(P, L, kind)

    def cost(z):
        return own(dict(zip(NAMES, x0 + z * step))) + hold * float(trust @ np.minimum(z * z, 9))

    es = cma.CMAEvolutionStrategy(np.zeros(len(x0)), 0.6, dict(seed=seed, maxfevals=3000 if balloon else 6000, verbose=-9, tolfun=1e-4, popsize=16))
    es.optimize(cost)
    P = dict(zip(NAMES, (x0 + es.result.xbest * step).tolist()))
    return own(P), iou(raster(P, small.shape), small), P


def cuffs(mask, P):
    """Ширина каждого рукава у края прямо по контуру: самый короткий поперечник через середину рукава."""
    c, s = np.cos(P["rot"]), np.sin(P["rot"])
    R, o, (h, w) = np.array([[c, s], [-s, c]]), np.array([P["x"], P["y"]]), mask.shape
    reach = np.arange(0, 0.22 * P["length"], 0.5)[:, None]

    def inside(q):
        x, y = np.round(q @ R + o).astype(int).T
        ok = (x >= 0) & (y >= 0) & (x < w) & (y < h)
        return ok & mask[np.clip(y, 0, h - 1), np.clip(x, 0, w - 1)]

    def run(q, v):
        a = inside(q + v * reach)
        return np.inf if a.all() else reach[np.argmin(a), 0]
    out = []
    for g, a1, a2 in ((-1, P["a1l"], P["a2l"]), (1, P["a1r"], P["a2r"])):
        d1, d2 = (np.array([g * np.sin(a), np.cos(a)]) for a in (a1, a2))
        n2, half, width = np.array([d2[1], -d2[0]]) * g, P["sleeve"] / 2, []
        for t in (0.84, 0.87, 0.9, 0.93):
            q = np.array([g * P["shoulder"], P["slope"]]) + d1 * half + d2 * half * t - n2 * (P["elbow"] * (1 - t) + P["cuff"] * t) / 2
            if inside(q[None])[0]:
                v = [n2 * np.cos(a) + d2 * np.sin(a) for a in np.radians(np.arange(-40, 41, 8))]
                width.append(min(run(q, u) + run(q, -u) for u in v) * P["cuff"] / (P["elbow"] * (1 - t) + P["cuff"] * t))  # рукав сужается к краю
        width = [x for x in width if x < 0.2 * P["length"]]
        if len(width) > 1:
            out.append(float(np.median(width)))
    return out


def measures(r):
    """Размеры вещи в пикселях, как их снимают сантиметром."""
    P = dict(r["P"], cuff=r.get("cuff") or r["P"]["cuff"])
    # Плечо шире груди не вязать прямым полотном: лишнее отдаём рукаву, размах вещи тот же.
    # Где на самом деле идёт шов рукава, по силуэту не видно.
    sh = min(P["shoulder"], P["chest"])
    slope = P["slope"] * (sh - P["neck"]) / max(1e-6, P["shoulder"] - P["neck"])
    # ширина рукава под мышкой: от подмышки поперёк рукава
    arm = np.mean([abs((P["chest"] - P["shoulder"]) * np.cos(P["a1" + g]) - (P["armpit"] - P["slope"]) * np.sin(P["a1" + g])) for g in "lr"])
    hole = P["armpit"] - slope
    extra = np.hypot(P["shoulder"] - sh, P["slope"] - slope)
    return dict(length=P["length"], chest=2 * P["chest"], hem=2 * P["hem"], shoulders=2 * sh, neck=2 * P["neck"],
                neck_depth=max(r["depth"], P["neck_back"]), neck_back=P["neck_back"], slope=slope, armhole=hole,
                upper=float(np.clip(max(arm, P["elbow"]), 0.6 * hole, hole)),
                sleeve=P["sleeve"] + extra, cuff=P["cuff"], puff=P["elbow"] * 0.3 + P["cuff"] * 0.7 + P["puff"] if P.get("puff", 0) > 0 else P["cuff"], collar=P["collar"])
