"""Платные сервисы на поддельном сервере: тоглы, предохранитель, запасной сервис, учёт трат, кэш."""
import base64
import importlib
import io
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent.parent))
RGB = np.zeros((40, 60, 3), np.uint8)
GOOD = dict(worn="yes", kind="sweater", sleeve="raglan", neckline="v", collar="wide", front="solid", texture="plain")


def uri(a):
    b = io.BytesIO()
    Image.fromarray(a).save(b, "PNG")
    return "data:image/png;base64," + base64.b64encode(b.getvalue()).decode()


@pytest.fixture
def net(tmp_path, monkeypatch):
    class Fake:
        calls, code, say = [], {}, {"fal": dict(GOOD), "deepinfra": dict(GOOD)}

    Fake.calls, Fake.code, Fake.say = [], {}, {"fal": dict(GOOD), "deepinfra": dict(GOOD)}

    class H(BaseHTTPRequestHandler):
        def do_POST(self):
            raw = self.rfile.read(int(self.headers["Content-Length"]))
            sent = json.loads(raw) if "json" in self.headers.get("Content-Type", "") else {}
            who = "deepinfra" if self.path.startswith("/di") else "fal"
            Fake.calls.append(self.path)
            code = Fake.code.get(who, 200)
            mask = np.zeros((20, 30), np.uint8)
            mask[5:15, 10:20] = 255
            if "vision" in self.path:
                r = dict(output="Sure! " + json.dumps(Fake.say.get(sent.get("model"), Fake.say["fal"])), usage=dict(cost=0.003))
            elif "chat" in self.path:
                r = dict(choices=[dict(message=dict(content=json.dumps(Fake.say["deepinfra"])))], usage=dict(estimated_cost=0.001))
            elif "sam-3" in self.path:
                r = dict(masks=[dict(url=uri(mask))])
            elif "nano" in self.path:
                r = dict(images=[dict(url=uri(RGB))] * 3, usage=dict(cost=0.12))
            else:
                r = dict(data=[dict(b64_json=uri(RGB).split(",")[1])])
            if code == 422:
                r = dict(detail=[dict(loc=["body", "model"], msg="bad model for key a" + "x" * 500, input="data:image/png;base64,AAAA")])
            body = json.dumps(r).encode()
            self.send_response(code)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}"
    keys = tmp_path / "keys.env"
    keys.write_text("FAL_KEY=a\nDEEPINFRA_KEY='b'\n")
    for k, v in dict(VYAZ_HOME=tmp_path / "home", VYAZ_KEYS=keys, FAL_URL=base, DEEPINFRA_URL=base + "/di").items():
        monkeypatch.setenv(k, str(v))
    for k in ("FAL_KEY", "DEEPINFRA_KEY"):
        monkeypatch.delenv(k, raising=False)
    import boost
    Fake.b, Fake.keys = importlib.reload(boost), keys
    yield Fake
    srv.shutdown()


def test_all_on_by_default(net):
    b = net.b
    assert all(s["on"] and not s["why"] for s in b.status()["services"])
    assert b.look(RGB) == GOOD
    m = b.first("cut", RGB, "sweater")
    assert m.shape == RGB.shape[:2] and m[20, 30] and not m[2, 2]
    assert len(b.first("flat", RGB)) == 3
    assert b.status()["day"] == pytest.approx(4 * 0.003 + 0.001 + 0.005 + 0.12)  # считаем по цене из ответа, а не по отложенной


def test_no_keys_no_calls(net):
    net.keys.unlink()
    assert net.b.look(RGB) is None and net.b.first("cut", RGB, "x") is None and net.b.first("flat", RGB) is None
    assert net.calls == [] and "нет ключа" in net.b.status()["services"][0]["why"]


def test_toggle(net):
    net.b.toggle("flat.fal", False)
    assert net.b.first("flat", RGB) and all("nano" not in c for c in net.calls)
    with pytest.raises(KeyError):
        net.b.toggle("чужое", True)


def test_same_photo_paid_once(net):
    net.b.look(RGB)
    n = len(net.calls)
    net.b.look(RGB)
    assert len(net.calls) == n


def test_majority_answers(net):
    net.say["deepinfra"].update(sleeve="setin", neckline="square")
    got = net.b.look(RGB)
    assert got["sleeve"] == "raglan" and got["neckline"] == "v"  # четверо против одного


def test_no_majority_no_answer(net):
    for m in ("anthropic/claude-fable-5.2", "openai/gpt-6.3-astra"):
        net.say[m] = dict(GOOD, sleeve="drop")
    net.say["deepinfra"].update(sleeve="setin")
    got = net.b.look(RGB)
    assert "sleeve" not in got and got["neckline"] == "v"  # два, два и один


def test_two_disagree_give_nothing(net):
    for s in ("look.claude", "look.gpt", "look.gemini"):
        net.b.toggle(s, False)
    net.say["deepinfra"].update(sleeve="setin")
    assert "sleeve" not in net.b.look(RGB)


def test_junk_answer_is_not_trusted(net):
    net.say["fal"].update(sleeve="rm -rf", texture=5)
    net.b.toggle("look.deepinfra", False)
    got = net.b.look(RGB)
    assert "sleeve" not in got and "texture" not in got and got["worn"] == "yes"


def test_breaker_opens_falls_back_and_recovers(net, monkeypatch):
    b, s = net.b, net.b.SERVICES["flat.fal"]
    net.code["fal"] = 500
    for i in range(3):
        assert b.first("flat", RGB + i) is not None  # отвечает запасной сервис
    n = sum("nano" in c for c in net.calls)
    b.first("flat", RGB + 9)
    assert n == 3 == sum("nano" in c for c in net.calls) and "пауза" in s.why_off()
    now = b.time.monotonic()
    monkeypatch.setattr(b.time, "monotonic", lambda: now + b.PAUSE + 1)
    b.first("flat", RGB + 10)  # пробная попытка не удалась: снова пауза после одного сбоя
    assert sum("nano" in c for c in net.calls) == 4 and "пауза" in s.why_off()
    net.code["fal"] = 200
    monkeypatch.setattr(b.time, "monotonic", lambda: now + 3 * b.PAUSE)
    b.first("flat", RGB + 11)
    assert s.why_off() == "" and s.fails == 0


def test_bad_key_stops_at_once_and_is_free(net):
    net.code["fal"] = 401
    assert net.b.first("cut", RGB, "x") is None and net.b.first("cut", RGB + 1, "x") is None
    assert len(net.calls) == 1 and "ключ не подошёл" in net.b.SERVICES["cut.fal"].why_off() and net.b.status()["day"] == 0


def test_spending_is_counted_not_capped(net):
    net.keys.write_text("FAL_KEY=a\n")
    assert all(net.b.first("flat", RGB + i) for i in range(30))  # потолка нет: тратится, пока сервис отвечает
    assert sum("nano" in c for c in net.calls) == 30 and net.b.status()["day"] > 1


def test_key_never_leaves(net):
    net.keys.write_text("FAL_KEY=secret-key-1\nDEEPINFRA_KEY=secret-key-2\n")
    net.code["fal"] = 401
    net.b.first("cut", RGB, "x")
    assert "secret-key" not in json.dumps(net.b.status())


def test_service_explains_refusal(net):
    net.code["fal"] = 422
    net.b.first("cut", RGB, "x")
    said = net.b.SERVICES["cut.fal"].error
    assert "422" in said and "body.model" in said and "base64" not in said and len(said) < 230
