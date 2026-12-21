# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow"]
# ///
"""Платные модели по сети. Каждая под своим тоглом, предохранителем и ключом; нет ключа или сервис лежит, программа работает без неё.

Ключи лежат в keys.env рядом с программой (в git не попадает) или в переменных окружения: FAL_KEY, DEEPINFRA_KEY.
Проверка: uv run boost.py
"""
import base64
import hashlib
import io
import json
import os
import threading
import time
import urllib.error
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).parent
HOME = Path(os.environ.get("VYAZ_HOME", Path.home() / ".vyaz"))
FAL = os.environ.get("FAL_URL", "https://fal.run")
DEEPINFRA = os.environ.get("DEEPINFRA_URL", "https://api.deepinfra.com/v1/openai")
FAILS, PAUSE = 3, 600  # после трёх сбоев подряд сервис отдыхает 10 минут, потом одна пробная попытка


REASONS = {401: "ключ не подошёл", 402: "кончились деньги на счёте", 403: "доступ закрыт или кончились деньги", 429: "слишком много запросов"}


def reason(e, key):
    """Что ответил сервис: коротко, без ключа и без самой картинки."""
    try:
        said = json.loads(e.read(20000)).get("detail", "")
        if isinstance(said, list):
            said = "; ".join(f"{'.'.join(map(str, d.get('loc', [])))}: {d.get('msg', '')}" for d in said if isinstance(d, dict))
        return str(said).replace(key, "…").split("data:image")[0][:200]
    except Exception:  # объяснения нет или оно не в том виде
        return ""


class Off(Exception):
    """Сервис сейчас не используется: выключен, без ключа или на паузе."""


def settings():
    """Ключи. Файл читаем каждый раз: ключ можно дописать, не перезапуская программу."""
    out = {}
    path = Path(os.environ.get("VYAZ_KEYS", ROOT / "keys.env"))
    if path.exists():
        for line in path.read_text().splitlines():
            k, eq, v = line.partition("=")
            if eq and not k.strip().startswith("#"):
                out[k.strip()] = v.strip().strip("'\"")
    out.update({k: os.environ[k] for k in ("FAL_KEY", "DEEPINFRA_KEY") if os.environ.get(k)})
    return out


def stored(name, default):
    try:
        return json.loads((HOME / name).read_text())
    except (OSError, ValueError):
        return default


def store(name, value):
    HOME.mkdir(parents=True, exist_ok=True)
    tmp = HOME / f"{name}.{uuid.uuid4().hex}"
    tmp.write_text(json.dumps(value))
    tmp.replace(HOME / name)


class Purse:
    """Считает траты, чтобы видеть их на странице. Ничего не запрещает: тратится, пока есть деньги на счёте сервиса."""

    def __init__(self):
        self.lock = threading.Lock()

    def spent(self):
        days = stored("spend.json", {})
        today = date.today().isoformat()
        return days.get(today, 0.0), sum(v for k, v in days.items() if k[:7] == today[:7])

    def add(self, usd):
        with self.lock:
            days, today = stored("spend.json", {}), date.today().isoformat()
            days[today] = round(max(0.0, days.get(today, 0.0) + usd), 6)
            store("spend.json", days)


purse = Purse()


class Service:
    """Одна модель у одного провайдера."""

    def __init__(self, name, title, key, price, call):
        self.name, self.title, self.key, self.price, self.call = name, title, key, price, call
        self.lock, self.fails, self.until, self.error, self.trying = threading.Lock(), 0, 0.0, "", False

    def why_off(self):
        if not stored("toggles.json", {}).get(self.name, True):
            return "выключено"
        if not settings().get(self.key):
            return f"нет ключа {self.key}"
        if self.until > time.monotonic():
            return f"пауза, {self.error}"
        return ""

    def __call__(self, *args):
        with self.lock:
            why = self.why_off()
            if why or self.trying:
                raise Off(why or "идёт пробная попытка")
            self.trying = self.fails >= FAILS  # пауза кончилась: пускаем один запрос, остальные ждут его итога
        paid = False
        try:
            purse.add(self.price)
            paid = True
            out, cost = self.call(settings()[self.key], *args)
        except Off:
            with self.lock:
                self.trying = False
            raise
        except Exception as e:
            code = getattr(e, "code", 0)
            why = reason(e, settings().get(self.key, "") or "…") if code else ""
            if paid and code >= 400:  # сервис ответил ошибкой, денег не взял; при обрыве связи считаем, что взял
                purse.add(-self.price)
            with self.lock:
                self.trying = False
                self.fails += 1
                self.error = REASONS.get(code) or (f"ошибка {code}" + (f", {why}" if why else "") if code else "нет связи или непонятный ответ")
                if self.fails >= FAILS or code in (401, 402, 403):
                    self.fails, self.until = max(self.fails, FAILS), time.monotonic() + PAUSE
            raise Off(self.error) from e
        with self.lock:
            self.fails, self.until, self.error, self.trying = 0, 0.0, "", False
        if cost is not None:
            purse.add(cost - self.price)
        return out


# ---------- запросы ----------
def http(url, headers, body, timeout):
    req = urllib.request.Request(url, body, headers)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def data_uri(rgb, kind="JPEG"):
    b = io.BytesIO()
    Image.fromarray(rgb).save(b, kind, quality=92)
    return f"data:image/{kind.lower()};base64," + base64.b64encode(b.getvalue()).decode()


def picture(url, mode="RGB"):
    """Картинка из ответа: строка data: или ссылка."""
    raw = base64.b64decode(url.split(",", 1)[1]) if url.startswith("data:") else http(url, {"User-Agent": "vyaz"}, None, 60)
    return np.array(Image.open(io.BytesIO(raw)).convert(mode))


def fal(key, model, body, timeout=180):
    return json.loads(http(f"{FAL}/{model}", {"Authorization": f"Key {key}", "Content-Type": "application/json"}, json.dumps(body).encode(), timeout))


# Вопросы с готовыми ответами. Модель только выбирает фасон, петли и размеры она не считает.
CHOICES = dict(
    worn=("yes", "no"), kind=("sweater", "cardigan", "vest", "tshirt", "other"), sleeve=("drop", "raglan", "yoke", "setin", "none"),
    neckline=("round", "v"), collar=("narrow", "regular", "wide"), front=("solid", "open"), texture=("plain", "rib", "cables", "lace"))
ASK = """Look at the main knitted garment in the photo. Answer with one JSON object and nothing else. Use only the listed values, or "unknown" when the photo does not show it.
worn: is a person wearing it, yes | no
kind: sweater | cardigan | vest | tshirt | other
sleeve: how the sleeve joins the body.
  drop = straight horizontal shoulder, seam down the arm
  raglan = diagonal seams from neck to underarm
  yoke = round seamless yoke around the neck
  setin = curved seam at the shoulder point
  none = sleeveless
neckline: round | v
collar: width of the neck opening, narrow (close around the neck) | regular | wide (boat neck, reaches towards the shoulders)
front: solid | open (buttons or zip all the way down)
texture: main body fabric, plain (smooth stockinette) | rib | cables | lace"""


def answers(text):
    """Из ответа берём только разрешённые значения, остальное выбрасываем."""
    a, b = text.find("{"), text.rfind("}")
    got = json.loads(text[a:b + 1])
    return {k: got[k] for k, ok in CHOICES.items() if got.get(k) in ok}


def look_fal(model):
    """Модели разных компаний через один ключ fal. Рассуждение съедает токены, поэтому запас большой."""
    def call(key, rgb):
        r = fal(key, "openrouter/router/vision", dict(model=model, prompt=ASK, image_urls=[data_uri(rgb)], reasoning=True, temperature=0, max_tokens=8000), 120)
        return answers(r["output"]), (r.get("usage") or {}).get("cost")
    return call


def look_deepinfra(key, rgb):
    body = dict(model="Qwen/Qwen3-VL-235B-A22B-Instruct", temperature=0, max_tokens=400, response_format=dict(type="json_object"),
                messages=[dict(role="user", content=[dict(type="image_url", image_url=dict(url=data_uri(rgb))), dict(type="text", text=ASK)])])
    r = json.loads(http(f"{DEEPINFRA}/chat/completions", {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}, json.dumps(body).encode(), 90))
    return answers(r["choices"][0]["message"]["content"]), (r.get("usage") or {}).get("estimated_cost")


def cut_fal(key, rgb, word):
    r = fal(key, "fal-ai/sam-3/image", dict(image_url=data_uri(rgb), prompt=word, apply_mask=False, sync_mode=True, output_format="png"), 90)
    m = picture(r["masks"][0]["url"], "L")
    return np.array(Image.fromarray(m).resize(rgb.shape[1::-1], Image.NEAREST)) > 127, None


FLAT = """Show this exact garment taken off and laid flat on a plain light grey floor, photographed straight from above, front side up.
Whole garment in the frame. Body straight and symmetrical. Sleeves unfolded, straight, angled about 35 degrees away from the body, not touching it.
Keep the real proportions of the garment: body length to width, sleeve length, neck opening, hem and cuff ribbing. Keep the colour and the pattern.
No person, no hanger, no other objects, no text."""
VARIANTS = 3


def flat_fal(key, rgb):
    r = fal(key, "google/nano-banana-3/edit", dict(prompt=FLAT, image_urls=[data_uri(rgb)], num_images=VARIANTS, resolution="1K", aspect_ratio="1:1", output_format="jpeg", sync_mode=True), 240)
    return [picture(i["url"]) for i in r["images"]], (r.get("usage") or {}).get("cost")


def flat_deepinfra(key, rgb):
    def one(_):
        edge, b = uuid.uuid4().hex, io.BytesIO()
        Image.fromarray(rgb).save(b, "PNG")
        form = dict(model="ByteDance/Seedream-5.5", prompt=FLAT, n=1, size="1024x1024", response_format="b64_json")
        parts = [f'--{edge}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode() for k, v in form.items()]
        parts += [f'--{edge}\r\nContent-Disposition: form-data; name="image"; filename="photo.png"\r\nContent-Type: image/png\r\n\r\n'.encode(), b.getvalue(), f"\r\n--{edge}--\r\n".encode()]
        r = json.loads(http(f"{DEEPINFRA}/images/edits", {"Authorization": f"Bearer {key}", "Content-Type": f"multipart/form-data; boundary={edge}"}, b"".join(parts), 240))["data"][0]
        return picture("data:image/png;base64," + r["b64_json"] if r.get("b64_json") else r["url"])
    with ThreadPoolExecutor(VARIANTS) as pool:
        return list(pool.map(one, range(VARIANTS))), None


# Шаг → сервисы по порядку. Цена за вызов с запасом: столько откладываем до ответа.
STEPS = dict(
    look=[Service("look.fal", "Фасон по фото: Gemini Flash через fal", "FAL_KEY", 0.02, look_fal("google/gemini-3.8-flash")),
          Service("look.claude", "Фасон по фото: Claude Fable через fal", "FAL_KEY", 0.05, look_fal("anthropic/claude-fable-5.2")),
          Service("look.gpt", "Фасон по фото: GPT-6.3 через fal", "FAL_KEY", 0.05, look_fal("openai/gpt-6.3-astra")),
          Service("look.gemini", "Фасон по фото: Gemini 4 через fal", "FAL_KEY", 0.05, look_fal("google/gemini-4-carbon")),
          Service("look.deepinfra", "Фасон по фото: Qwen через DeepInfra", "DEEPINFRA_KEY", 0.01, look_deepinfra)],
    cut=[Service("cut.fal", "Контур: SAM 3 через fal", "FAL_KEY", 0.005, cut_fal)],
    flat=[Service("flat.fal", "Разложить вещь с человека: Nano Banana через fal", "FAL_KEY", 0.2, flat_fal),
          Service("flat.deepinfra", "Разложить вещь с человека: Seedream через DeepInfra", "DEEPINFRA_KEY", 0.12, flat_deepinfra)])
SERVICES = {s.name: s for group in STEPS.values() for s in group}
_seen = {}  # ответы по тем же фото: обновили страницу, второй раз не платим


def remember(name, rgb, extra, make):
    key = name, hashlib.sha256(rgb.tobytes()).hexdigest(), extra
    if key not in _seen:
        _seen[key] = make()
        while len(_seen) > 40:
            _seen.pop(next(iter(_seen)))
    return _seen[key]


def first(step, rgb, *args):
    """Первый сервис, который ответил. None, если не ответил никто."""
    for s in STEPS[step]:
        try:
            return remember(s.name, rgb, args, lambda s=s: s(rgb, *args))
        except Off:
            continue
    return None


def look(rgb):
    """Спрашиваем всех сразу. Ответ берём, если за него больше половины ответивших: двое несогласных не дают ничего."""
    def ask(s):
        try:
            return remember(s.name, rgb, (), lambda: s(rgb))
        except Off:
            return None
    with ThreadPoolExecutor(len(STEPS["look"])) as pool:
        got = [g for g in pool.map(ask, STEPS["look"]) if g is not None]
    if not got:
        return None
    out = {}
    for k in CHOICES:
        votes = [g[k] for g in got if k in g]
        best = max(set(votes), key=votes.count, default=None)
        if best is not None and votes.count(best) * 2 > len(got):
            out[k] = best
    return out


def toggle(name, on):
    if name not in SERVICES:
        raise KeyError(name)
    with purse.lock:
        store("toggles.json", dict(stored("toggles.json", {}), **{name: bool(on)}))


def status():
    (day, month), on = purse.spent(), stored("toggles.json", {})
    return dict(day=day, month=month,
                services=[dict(name=v.name, title=v.title, price=v.price, on=on.get(v.name, True), why=v.why_off()) for v in SERVICES.values()])


if __name__ == "__main__":
    # проверка ключей: по одному дешёвому вопросу каждому провайдеру, меньше цента
    blank = np.full((256, 256, 3), 200, np.uint8)
    for service in STEPS["look"]:
        try:
            service(blank)
            print("работает ", service.title)
        except Off as e:
            print("не работает", service.title, "—", e)
    day, month = purse.spent()
    print(f"сегодня потрачено ${day:.3f}, за месяц ${month:.3f}")
