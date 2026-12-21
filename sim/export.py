# Детали выкройки и схема с запущенной программы: python export.py фото.jpg > parts.json
# Нужен server.py на localhost:8765 и playwright
import json
import sys

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    g = p.chromium.launch().new_page(viewport=dict(width=1280, height=900))
    g.goto("http://localhost:8765")
    g.set_input_files("#file", sys.argv[1])
    g.wait_for_function("S.fit && !busy", timeout=300000)
    g.wait_for_timeout(800)
    g.select_option("#motif", "picture")
    g.wait_for_function("Z && Z.cells.front", timeout=120000)
    g.wait_for_timeout(1000)
    d = g.evaluate("""JSON.parse(JSON.stringify({s: K.s, q: K.q, m: K.m, cells: Z.cells, colors: Z.colors,
      parts: Object.fromEntries(Object.entries(K.parts).map(([k, P]) => [k, {W: P.W, rows: P.rows.map(r => r.seg),
        extra: Object.fromEntries(Object.entries(P).filter(([a, v]) => typeof v !== 'object'))}]))}))""")
    json.dump(d, sys.stdout)
