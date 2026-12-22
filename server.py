# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = [
#   "fastapi==0.168.3", "uvicorn==0.54.0", "python-multipart==0.0.32",
#   "rembg[cpu]==2.0.94", "garmentiq==0.0.4.11", "cma==4.6.0", "pooch", "scipy", "tqdm", "transformers", "pypdfium2",
# ]
# ///
"""Фото вещи → контур → мерки. Расчёт петель живёт в web/pattern.js и работает в браузере."""
import argparse
import base64
import io
import threading
import uuid
from collections import OrderedDict
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps
from pydantic import BaseModel

import boost
import person
import sheet
import stitches
from fit import fit, measures
from shape import flatten, from_short, front_neck, outline

ROOT = Path(__file__).parent
POINTS_URL = "https://huggingface.co/lygitdata/garmentiq/resolve/main/hrnet.pth"
POINTS_SHA = "5b29ada40632cb5ce1aaa38e4896054329c42d0f6c6649a5b9d0b53e41ee04f6"


class Models:
    """Две готовые модели: SAM вырезает вещь по тапу, HRNet из GarmentIQ ставит 33 точки."""

    def __init__(self):
        import garmentiq
        import onnxruntime as ort
        import pooch
        import torch
        from garmentiq.garment_classes import garment_classes
        from garmentiq.landmark.detection.model_definition import PoseHighResolutionNet
        from rembg.sessions.sam import SamSession

        o = ort.SessionOptions()
        o.enable_cpu_mem_arena = False  # иначе SAM держит лишние гигабайты
        o.enable_mem_pattern = False
        self.sam = SamSession("sam", o)
        # файл в старом формате pickle: открываем только тот, что проверен по сумме
        path = pooch.retrieve(POINTS_URL, f"sha256:{POINTS_SHA}", fname="hrnet.pth", path=Path.home() / ".vyaz", progressbar=True)
        state = torch.load(path, map_location="cpu", weights_only=False)
        self.net = PoseHighResolutionNet()
        self.net.load_state_dict(state.state_dict() if hasattr(state, "state_dict") else state)
        self.net.eval()
        self.detect = lambda kind, img: np.array(garmentiq.landmark.detect(kind, garment_classes, img, self.net)[0]).reshape(-1, 2)

    def points(self, rgb, mask):
        """Точки в двух прочтениях: длинный рукав и короткий. Какое верное, решает подгонка."""
        ys, xs = np.where(mask)
        p = 40
        y0, x0 = max(ys.min() - p, 0), max(xs.min() - p, 0)
        img = rgb.copy()
        img[~mask] = 255
        crop = img[y0:ys.max() + p, x0:xs.max() + p].copy()
        return self.detect("long sleeve top", crop) + [x0, y0], from_short(self.detect("short sleeve top", crop) + [x0, y0])


_models, _lock, _turn = None, threading.Lock(), threading.Lock()


def models():
    global _models
    with _lock:
        if _models is None:
            _models = Models()
    return _models


def clean(mask, taps=()):
    """Кусок, по которому нажали (без нажатий самый большой), без мелких дыр."""
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    hit = {int(i) for x, y in taps for i in lab[max(0, y - 6):y + 7, max(0, x - 6):x + 7].ravel()} - {0}
    if n < 2 or taps and not hit:
        return None
    ids = hit or range(1, n)
    m = (lab == max(ids, key=lambda i: st[i, 4])).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(1 - m)
    for i in range(1, n):
        x, y, w, h, area = st[i]
        if x > 0 and y > 0 and x + w < m.shape[1] and y + h < m.shape[0] and area < 0.01 * m.sum():
            m[lab == i] = 1
    return m > 0


def webp(rgba, limit=420):
    k = min(1, limit / max(rgba.shape[:2]))
    b = io.BytesIO()
    Image.fromarray(cv2.resize(rgba, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)).save(b, "WEBP", quality=88)
    return "data:image/webp;base64," + base64.b64encode(b.getvalue()).decode()


def touches(mask):
    """С каких сторон вещь упирается в край кадра."""
    b = max(3, round(min(mask.shape) * 0.006))
    edges = dict(top=mask[:b], bottom=mask[-b:], left=mask[:, :b], right=mask[:, -b:])
    return [k for k, v in edges.items() if v.any()]


def analyse(rgb, mask, bare=False):
    """Мерки в пикселях и всё, что нужно, чтобы наложить выкройку обратно."""
    r = fit(mask, *models().points(rgb, mask), bare)
    med = np.median(rgb[mask], axis=0).astype(int).tolist()
    px = measures(r)
    tex, ext = flatten(rgb, mask, r["P"], max(px["upper"], px["puff"]) * 1.15)
    return dict(P=r["P"], iou=r["iou"], kind=r["kind"], px=px, tex=[webp(t) for t in tex], ext=ext, color=med)


def redraw(P, px, raglan=False):
    """Та же поза, но размеры взяты из готовой схемы. Возвращает параметры и точку, где пришит рукав."""
    Q = dict(P)
    inner = (px["neck"] / 2, 0.0) if raglan else (px["shoulders"] / 2, px["slope"])
    # рукав лежит как на фото, даже если шов по схеме ближе к шее
    edge = max(inner[0], P["shoulder"] * px["chest"] / 2 / P["chest"])
    slope = P["slope"] if edge > inner[0] else inner[1]
    shift = float(np.hypot(edge - px["shoulders"] / 2, slope - px["slope"]))
    Q.update(neck=px["neck"] / 2, neck_back=px["neck_back"], shoulder=edge, slope=slope, chest=px["chest"] / 2,
             armpit=px["armhole"] + px["slope"], hem=px["hem"] / 2, length=px["length"], sleeve=max(0.0, px["sleeve"] - shift), cuff=px["cuff"],
             elbow=(px["upper"] + max(px["cuff"], px.get("puff", 0))) / 2)
    Q["puff"] = max(0.0, px.get("puff", 0) - Q["elbow"] * 0.3 - Q["cuff"] * 0.7) if px.get("puff", 0) > px["cuff"] * 1.15 else 0.0
    return Q, inner if edge > inner[0] + 1 else None


app = FastAPI()
photos = OrderedDict()  # последние фото с готовым кодом SAM


def near(rgb, x, y):
    """Тап и точки вокруг него похожего цвета: SAM меньше путает вещь с надписью или воротом."""
    h, w = rgb.shape[:2]
    lab = cv2.cvtColor(cv2.GaussianBlur(rgb, (9, 9), 0), cv2.COLOR_RGB2LAB).astype(int)
    x, y = int(np.clip(x, 0, w - 1)), int(np.clip(y, 0, h - 1))
    out, r = [(x, y)], max(h, w) * 0.05
    for a in range(0, 360, 45):
        for k in (2, 1):  # сначала подальше
            u, v = int(x + k * r * np.cos(np.radians(a))), int(y + k * r * np.sin(np.radians(a)))
            if 0 <= u < w and 0 <= v < h and np.abs(lab[v, u] - lab[y, x]).max() < 14:
                out.append((u, v))
                break
    return out


def tighten(rgb, box):
    """GrabCut: грубо отделяет вещь от фона внутри рамки и возвращает рамку поуже."""
    k = 256 / max(rgb.shape[:2])
    img = cv2.resize(rgb, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    h, w = img.shape[:2]
    x0, y0, x1, y1 = (int(v * k) for v in box)
    x0, y0, x1, y1 = max(1, x0), max(1, y0), min(w - 2, x1), min(h - 2, y1)
    if x1 - x0 < 12 or y1 - y0 < 12:
        return None
    g = np.zeros((h, w), np.uint8)
    cv2.setRNGSeed(1)
    cv2.grabCut(img, g, (x0, y0, x1 - x0, y1 - y0), np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_RECT)
    m = cv2.morphologyEx(((g == cv2.GC_FGD) | (g == cv2.GC_PR_FGD)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5)))
    n, _, st, _ = cv2.connectedComponentsWithStats(m)
    if n < 2:
        return None
    x, y, w, h = st[1 + st[1:, 4].argmax(), :4]
    return [max(0, (x - 1) / k), max(0, (y - 1) / k), (x + w + 1) / k, (y + h + 1) / k]


def fills(m, box):
    """Похоже ли на вещь в рамке: доходит до её краёв, не вылезает и не рваная."""
    if m is None:
        return 0.0
    ys, xs = np.where(m)
    x0, y0, x1, y1 = (int(v) for v in box)
    cover = min(1, np.ptp(xs) / max(1, x1 - x0)) * min(1, np.ptp(ys) / max(1, y1 - y0))
    c = max(cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0], key=cv2.contourArea)
    hull = cv2.convexHull(c)
    solid = cv2.contourArea(c) / max(1, cv2.contourArea(hull))
    mid = cv2.moments(hull)
    mid = int(mid["m10"] / max(1, mid["m00"])), int(mid["m01"] / max(1, mid["m00"]))
    filled = 1.0 if m[max(0, mid[1] - 5):mid[1] + 6, max(0, mid[0] - 5):mid[0] + 6].any() else 0.3  # фон вокруг вещи: в середине пусто
    # фон в клетку или вокруг вещи: край изрезан, внутри дыры
    smooth = min(1, cv2.arcLength(hull, True) / cv2.arcLength(c, True) / 0.6) * min(1, m.sum() / max(1, cv2.contourArea(c)))
    return float(filled * cover * solid * smooth**2 * m[y0:y1 + 1, x0:x1 + 1].sum() / m.sum())


def sam(p, taps=(), box=None):
    ask = [dict(type="point", label=int(bool(k)), data=[round(x), round(y)]) for x, y, k in taps]
    if box:
        ask.append(dict(type="rectangle", data=[round(v) for v in box]))
    return clean(np.array(p["sam"].predict(sam_prompt=ask)[0]) > 127, [(round(x), round(y)) for x, y, k in taps if k])


def framed(p, box, whole=False):
    """Одна рамка, несколько способов спросить SAM; берём самый похожий на вещь ответ."""
    near_box = tighten(p["rgb"], box)
    frame = near_box if whole and near_box else box
    middle = [((frame[0] + frame[2]) / 2, (frame[1] + frame[3]) / 2, 1)]
    tries = [(t, b) for b in (box, near_box) if b and not (whole and b is box) for t in ((), middle)]
    if whole:  # обычно вещь в середине кадра
        tries.append(([((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, 1)], None))
    best = max(((sam(p, t, b), b) for t, b in tries), key=lambda a: fills(a[0], frame), default=(None, None))
    return (*best, fills(best[0], frame))


class Cut(BaseModel):
    id: str
    taps: list[tuple[float, float, int]] = []
    box: tuple[float, float, float, float] | None = None


class Draw(BaseModel):
    P: dict[str, float]
    px: dict[str, float]
    raglan: bool = False
    vee: bool = False


@app.post("/api/photo")
def photo(file: UploadFile = File(...)):
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(file.file.read()))).convert("RGB")
    except Exception:
        raise HTTPException(400, "Не могу прочитать фото. Сохраните его как JPEG или PNG")
    img.thumbnail((1600, 1600))
    return dict(id=keep(img), w=img.width, h=img.height)


def keep(img, cropped=()):
    key = uuid.uuid4().hex
    with _turn:  # SAM на миг занимает почти 6 ГБ, два фото сразу могут не поместиться
        code = models().sam.prepare_image(img)
    photos[key] = dict(rgb=np.array(img), sam=code, mask=None, cropped=cropped)
    while len(photos) > 8:
        photos.popitem(last=False)
    return key


def find(key):
    if key not in photos:
        raise HTTPException(404, "Фото уже забыто, загружаю заново")
    return photos[key]


@app.post("/api/cut")
def cut(c: Cut):
    p = find(c.id)
    h, w = p["rgb"].shape[:2]
    box = c.box
    if c.box and not c.taps:
        m, box, _ = framed(p, c.box)
    elif not c.box and not c.taps:  # только что загрузили: ищем вещь сами во всём кадре
        m, box, _ = framed(p, (w * 0.02, h * 0.02, w * 0.98, h * 0.98), True)
    elif c.box:  # поправки тапами к уже найденной рамке
        m = sam(p, c.taps, c.box)
    else:
        m = sam(p, c.taps)
        if len(c.taps) == 1 and (m is None or m.mean() < 0.05):  # попали в надпись, ворот или складку
            wide = sam(p, [(u, v, 1) for u, v in near(p["rgb"], round(c.taps[0][0]), round(c.taps[0][1]))])
            if wide is not None and (m is None or wide.sum() > m.sum()):
                m = wide
    if m is None or m.mean() < 0.01:
        p["mask"] = None
        raise HTTPException(422, "Вещь не нашлась. Обведите её рамкой с небольшим запасом")
    p["mask"] = m
    return dict(contour=edge_of(m), box=box)


class Sheet(BaseModel):
    id: str
    x: float
    y: float
    focal: float | None = None  # фокус в долях диагонали кадра, если камера его записала


@app.post("/api/sheet")
def by_sheet(c: Sheet):
    """Лист А4 на фото: выравнивает снимок как вид сверху и отдаёт масштаб."""
    p = find(c.id)
    if p["mask"] is None:
        raise HTTPException(400, "Сначала обведите вещь")
    h, w = p["rgb"].shape[:2]
    m = sam(p, [(c.x, c.y, 1)])
    q = None if m is None or (m & p["mask"]).any() else sheet.corners(m)
    if q is None:
        raise HTTPException(422, "Лист не разглядеть. Он должен лежать целиком в кадре, ровно и не касаться вещи")
    found = sheet.plane(q, (w, h), c.focal and c.focal * float(np.hypot(w, h)))
    if found is None or found[1] > 8:
        raise HTTPException(422, "Это не похоже на лист А4. Нажмите на его середину")
    H, _, tilt = found
    ys, xs = np.where(p["mask"])
    pad = 0.06 * max(w, h)
    lo, hi = np.minimum(q.min(0), [xs.min(), ys.min()]) - pad, np.maximum(q.max(0), [xs.max(), ys.max()]) + pad
    box = (max(0, lo[0]), max(0, lo[1]), min(w - 1, hi[0]), min(h - 1, hi[1]))
    A, size, scale = sheet.rectify(H, (w, h), box)
    flat = cv2.warpPerspective(p["rgb"], A, size, borderValue=(128, 128, 128))
    ys, xs = np.where(cv2.warpPerspective(p["mask"].astype(np.uint8), A, size) > 0)
    img = Image.fromarray(flat)
    return dict(id=keep(img, touches(p["mask"])), url=jpeg(img), w=size[0], h=size[1],
                cm=scale, tilt=tilt, box=[int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())])


@app.post("/api/fit/{key}")
def measure(key: str, bare: bool = False):
    p = find(key)
    if p["mask"] is None:
        raise HTTPException(400, "Сначала нажмите на вещь")
    return dict(analyse(p["rgb"], p["mask"], bare), cropped=sorted(set(touches(p["mask"])) | set(p["cropped"])))


# ---------- помощники по сети ----------
@app.get("/api/boost")
def helpers():
    return boost.status()


class Toggle(BaseModel):
    name: str
    on: bool


@app.post("/api/boost")
def switch(t: Toggle):
    try:
        boost.toggle(t.name, t.on)
    except KeyError:
        raise HTTPException(404, "Такого помощника нет") from None
    return boost.status()


def edge_of(m):
    cs, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return cv2.approxPolyDP(max(cs, key=cv2.contourArea), 1.2, True)[:, 0].tolist()


def whole_fit(rgb):
    """Вещь разложена во весь кадр: контур и мерки без подсказок."""
    with _turn:
        p = dict(rgb=rgb, sam=models().sam.prepare_image(Image.fromarray(rgb)), mask=None, cropped=())
    h, w = rgb.shape[:2]
    m, box, _ = framed(p, (w * 0.02, h * 0.02, w * 0.98, h * 0.98), True)
    if m is None or m.mean() < 0.05 or touches(m):
        return None
    p["mask"], f = m, analyse(rgb, m)
    return dict(p=p, box=box, fit=f) if f["iou"] >= 0.9 else None


def agreed(tries):
    """Из нескольких разложенных вариантов берём средний. Если пропорции расходятся, не верим ни одному.

    Согласие не значит, что длина верна: модель тянет короткие вещи к обычной длине, все варианты одинаково.
    """
    tries = [t for t in tries if t]
    if len(tries) < 2:
        return None, None
    V = np.array([[t["fit"]["px"][k] / t["fit"]["px"]["chest"] for k in ("length", "sleeve", "hem", "armhole", "upper")] for t in tries])
    mid = np.median(V, axis=0)
    spread = float((np.abs(V - mid) / np.maximum(mid, 0.2))[:, :2].max())
    return tries[int(np.abs(V - mid).sum(1).argmin())], spread


class Help(BaseModel):
    id: str
    iou: float
    cropped: bool = False
    look: bool = False  # петли уже посчитаны: спрашиваем только фасон


@app.post("/api/help")
def ask_help(c: Help):
    """Трудное фото: спрашиваем платные модели. Что не ответило, пропускаем, своё при этом не портим."""
    p = find(c.id)
    if p["mask"] is None:
        raise HTTPException(400, "Сначала обведите вещь")
    said = boost.look(p["rgb"])
    out = dict(said=said)
    if c.look:
        return out
    said = said or {}
    worn = said.get("worn") == "yes"
    if not worn and (c.iou < 0.92 or c.cropped):
        m = boost.first("cut", p["rgb"], dict(cardigan="cardigan", vest="vest", tshirt="t-shirt").get(said.get("kind"), "sweater"))
        m = clean(m) if m is not None and m.any() else None
        if m is not None and m.mean() > 0.01:
            f = analyse(p["rgb"], m)
            if f["iou"] > c.iou + 0.01:
                p["mask"], c.iou = m, f["iou"]
                ys, xs = np.where(m)
                out.update(contour=edge_of(m), box=[int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())], fit=dict(f, cropped=touches(m)))
    if worn or c.iou < 0.85:
        got = boost.first("flat", p["rgb"])
        if got:
            best, spread = agreed([whole_fit(g) for g in got])
            out["tries"], out["spread"] = len(got), spread
            if best and spread <= 0.12:
                key = uuid.uuid4().hex
                photos[key] = best["p"]
                while len(photos) > 8:
                    photos.popitem(last=False)
                g = best["p"]["rgb"]
                out.update(id=key, url=jpeg(Image.fromarray(g)), w=g.shape[1], h=g.shape[0], contour=edge_of(best["p"]["mask"]), box=best["box"], fit=dict(best["fit"], cropped=[]))
    return out


@app.post("/api/outline")
def draw(d: Draw):
    Q, seam = redraw(d.P, d.px, d.raglan)
    return dict(parts=[q.round(1).tolist() for q in outline(Q, seam)], neck=front_neck(Q, d.px["neck_depth"], d.vee).round(1).tolist())


class Knit(BaseModel):
    id: str
    focal: float | None = None


def jpeg(img):
    b = io.BytesIO()
    img.save(b, "JPEG", quality=90)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()


@app.post("/api/stitches")
def by_stitches(c: Knit):
    """Вязаная вещь крупным планом: считает петли прямо на фото и разворачивает её, даже если снято сбоку или обрезано."""
    p = find(c.id)
    h, w = p["rgb"].shape[:2]
    m = p["mask"] if p["mask"] is not None else np.ones((h, w), bool)
    r = stitches.unroll(p["rgb"], m, c.focal and c.focal * float(np.hypot(w, h)))
    if r is None:
        raise HTTPException(422, "Петли на фото не разглядеть. Нужна лицевая гладь крупно и резко")
    P, depth, rib = stitches.guess(r)
    key = uuid.uuid4().hex
    photos[key] = dict(rgb=r["rgb"], sam=None, mask=r["mask"], cropped=touches(m))
    while len(photos) > 8:
        photos.popitem(last=False)
    return dict(id=key, url=jpeg(Image.fromarray(r["rgb"])), w=r["rgb"].shape[1], h=r["rgb"].shape[0], stitch=r["stitch"], row=r["row"],
                rows=r["rows"], P=P, depth=depth, rib=rib)


@app.post("/api/body/{key}")
def body(key: str, auto: bool = False):
    """Вещь на человеке: длина спереди в долях руки (person.py). Человека не видно: пустой ответ.
    auto: контур нашёлся сам, без тапов. Тогда вырезаем заново по телу, иначе SAM часто берёт человека целиком"""
    p = find(key)
    if p.get("mask") is None:
        return {}
    try:
        k = person.points(p["rgb"])
    except Exception:  # модель не скачалась или упала: длину возьмём как раньше
        return {}
    out, t = {}, person.taps(k) if auto else None
    if t:
        with _turn:
            m = sam(p, t)
        if m is not None and m.mean() > 0.01:
            p["mask"] = m
            out["contour"] = edge_of(m)
    return {**out, **(person.on_body(k, p["mask"], p["rgb"]) or {})}


class Pose(BaseModel):
    id: str
    P: dict[str, float]
    depth: float
    focal: float | None = None


@app.post("/api/pdf")
def pdf(file: UploadFile = File(...)):
    """Страницы PDF со схемой картинками: дальше сетку на них ищет страница."""
    import pypdfium2
    data = file.file.read(40_000_001)
    if len(data) > 40_000_000:
        raise HTTPException(413, "PDF больше 40 МБ")
    with _turn:
        try:
            doc = pypdfium2.PdfDocument(data)
        except pypdfium2.PdfiumError as e:
            raise HTTPException(422, "PDF не открылся: он повреждён или под паролем") from e
        pages = []
        try:
            for i in range(min(len(doc), 20)):
                w, h = doc[i].get_size()
                shot = doc[i].render(scale=min(200 / 72, 3000 / max(w, h, 1))).to_pil().convert("RGB")
                out = io.BytesIO()
                shot.save(out, "PNG")
                pages.append("data:image/png;base64," + base64.b64encode(out.getvalue()).decode())
        finally:
            doc.close()
    return {"pages": pages}


@app.post("/api/pose")
def pose(c: Pose):
    """Точки поставлены рукой: мерки и рисунок переда по ним."""
    p = find(c.id)
    px = measures(dict(P=c.P, depth=c.depth))
    front = flatten(p["rgb"], p["mask"], c.P, max(px["upper"], px["puff"]) * 1.15)[0][0]
    empty = np.zeros((8, 8, 4), np.uint8)  # рукава на такой картинке искажены, рисунок с них не берём
    med = np.median(p["rgb"][p["mask"]], axis=0).astype(int).tolist()
    return dict(P=c.P, depth=c.depth, iou=1, kind="long", px=px, tex=[webp(front, 1100), webp(empty), webp(empty)], ext=0, color=med, cropped=[])


app.mount("/", StaticFiles(directory=ROOT / "web", html=True))

if __name__ == "__main__":
    import uvicorn

    a = argparse.ArgumentParser()
    a.add_argument("--lan", action="store_true", help="открыть для телефона в той же сети Wi-Fi")
    a.add_argument("--port", type=int, default=8765)
    a = a.parse_args()
    print("Готовлю модели. В первый раз скачаются примерно 630 МБ.", flush=True)
    models()
    print(f"Откройте http://localhost:{a.port}", flush=True)
    if a.lan:
        import socket
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        print(f"С телефона: http://{s.getsockname()[0]}:{a.port}", flush=True)
    uvicorn.run(app, host="0.0.0.0" if a.lan else "127.0.0.1", port=a.port, log_level="warning")
