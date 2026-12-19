# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = [
#   "fastapi==0.168.3", "uvicorn==0.54.0", "python-multipart==0.0.32",
#   "rembg[cpu]==2.0.94", "garmentiq==0.0.4.11", "cma==4.6.0", "pooch", "tqdm",
# ]
# ///
"""Фото вещи → контур → мерки. Расчёт петель живёт в web/pattern.js и работает в браузере."""
import argparse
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

from fit import fit, measures
from shape import front_neck, outline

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
        self.detect = lambda img: garmentiq.landmark.detect("long sleeve top", garment_classes, img, self.net)[0]

    def points(self, rgb, mask):
        ys, xs = np.where(mask)
        p = 40
        y0, x0 = max(ys.min() - p, 0), max(xs.min() - p, 0)
        img = rgb.copy()
        img[~mask] = 255
        crop = img[y0:ys.max() + p, x0:xs.max() + p].copy()
        return np.array(self.detect(crop)).reshape(-1, 2) + [x0, y0]


_models, _lock = None, threading.Lock()


def models():
    global _models
    with _lock:
        if _models is None:
            _models = Models()
    return _models


def clean(mask):
    """Самый большой кусок без мелких дыр."""
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    if n < 2:
        return None
    m = (lab == 1 + st[1:, 4].argmax()).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(1 - m)
    for i in range(1, n):
        x, y, w, h, area = st[i]
        if x > 0 and y > 0 and x + w < m.shape[1] and y + h < m.shape[0] and area < 0.01 * m.sum():
            m[lab == i] = 1
    return m > 0


def analyse(rgb, mask):
    """Мерки в пикселях и всё, что нужно, чтобы наложить выкройку обратно."""
    r = fit(mask, models().points(rgb, mask))
    h, w = mask.shape
    b = max(3, round(min(h, w) * 0.006))
    edges = dict(top=mask[:b].any(), bottom=mask[-b:].any(), left=mask[:, :b].any(), right=mask[:, -b:].any())
    med = np.median(rgb[mask], axis=0).astype(int).tolist()
    return dict(P=r["P"], iou=r["iou"], px=measures(r), cropped=[k for k, v in edges.items() if v], color=med)


def redraw(P, px):
    """Та же поза, но размеры взяты из готовой схемы."""
    Q = dict(P)
    Q.update(neck=px["neck"] / 2, neck_back=px["neck_back"], shoulder=px["shoulders"] / 2, slope=px["slope"], chest=px["chest"] / 2,
             armpit=px["armhole"] + px["slope"], hem=px["hem"] / 2, length=px["length"], sleeve=px["sleeve"], cuff=px["cuff"],
             elbow=(px["upper"] + px["cuff"]) / 2)
    return Q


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


class Cut(BaseModel):
    id: str
    taps: list[tuple[float, float, int]]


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
    with_code = dict(rgb=np.array(img), sam=models().sam.prepare_image(img), mask=None)
    key = uuid.uuid4().hex
    photos[key] = with_code
    while len(photos) > 3:
        photos.popitem(last=False)
    return dict(id=key, w=img.width, h=img.height)


def find(key):
    if key not in photos:
        raise HTTPException(404, "Фото уже забыто, загружаю заново")
    return photos[key]


@app.post("/api/cut")
def cut(c: Cut):
    p = find(c.id)
    if not any(t[2] for t in c.taps):
        raise HTTPException(400, "Нажмите на саму вещь")

    def mask(taps):
        tap = [dict(type="point", label=int(bool(k)), data=[round(x), round(y)]) for x, y, k in taps]
        return clean(np.array(p["sam"].predict(sam_prompt=tap)[0]) > 127)

    m = mask(c.taps)
    if len(c.taps) == 1 and (m is None or m.mean() < 0.05):  # попали в надпись, ворот или складку
        wide = mask([(u, v, 1) for u, v in near(p["rgb"], round(c.taps[0][0]), round(c.taps[0][1]))])
        if wide is not None and (m is None or wide.sum() > m.sum()):
            m = wide
    if m is None or m.mean() < 0.01:
        p["mask"] = None
        raise HTTPException(422, "Здесь вещь не нашлась. Нажмите ближе к её середине")
    p["mask"] = m
    cs, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    edge = cv2.approxPolyDP(max(cs, key=cv2.contourArea), 1.2, True)[:, 0]
    return dict(contour=edge.tolist(), share=float(m.mean()))


@app.post("/api/fit/{key}")
def measure(key: str):
    p = find(key)
    if p["mask"] is None:
        raise HTTPException(400, "Сначала нажмите на вещь")
    return analyse(p["rgb"], p["mask"])


@app.post("/api/outline")
def draw(d: Draw):
    Q = redraw(d.P, d.px)
    return dict(parts=[q.round(1).tolist() for q in outline(Q, d.raglan)], neck=front_neck(Q, d.px["neck_depth"], d.vee).round(1).tolist())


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
