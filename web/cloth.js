// Связанное полотно по схеме: каждая петля рисуется галочкой, изнаночная бугорком, накид дыркой. Вход: деталь из formats.js, выход: canvas
(function (root) {
  const shade = (c, k) => `rgb(${c.map(v => Math.round(Math.max(0, Math.min(255, k > 1 ? v + (255 - v) * (k - 1) : v * k)))).join()})`;
  // a: ширина петли, b: высота ряда в пикселях. Одинаковые петли рисуем один раз и копируем
  function stamp(doc, a, b, c, kind) {
    const s = doc.createElement('canvas'), px = Math.ceil(a * .35), py = Math.ceil(b * .9); s.width = Math.ceil(a) + 2 * px; s.height = Math.ceil(b) + 2 * py; const g = s.getContext('2d'), x = px + a / 2, y = py + b / 2; g.lineCap = 'round';
    const leg = (dx, tilt, w, len) => { for (const [k, l, off] of [[.55, 1, .06], [.86, .94, 0], [1, .8, -.02], [1.16, .5, -.05]]) { g.strokeStyle = shade(c, k); g.lineWidth = w * (k < .6 ? 1.12 : k < .9 ? .92 : k < 1.1 ? .66 : .2); g.beginPath(); g.moveTo(x + dx * a + off * a - tilt * a * .5 * l, y - len * b * l / 2); g.quadraticCurveTo(x + dx * a + off * a + tilt * a * .1, y + b * .05, x + dx * a + off * a + tilt * a * .5 * l, y + len * b * l / 2); g.stroke(); } };
    if (kind === 'p') for (const [dy, r] of [[-.12, 1], [.3, .8]]) for (const [k, w] of [[.5, .46], [.82, .36], [1.02, .24], [1.2, .08]]) { g.strokeStyle = shade(c, k * (dy > 0 ? .86 : 1)); g.lineWidth = b * w; g.beginPath(); g.moveTo(x - a * .44 * r, y + (dy + .14) * b); g.quadraticCurveTo(x, y + (dy - .24) * b, x + a * .44 * r, y + (dy + .14) * b); g.stroke(); }
    else if (kind === 'o') { for (const d of [-1, 1]) for (const [k, w] of [[.6, .2], [1, .13]]) { g.strokeStyle = shade(c, k); g.lineWidth = a * w; g.beginPath(); g.moveTo(x + d * a * .2, y - b * .75); g.quadraticCurveTo(x + d * a * .62, y, x + d * a * .2, y + b * .75); g.stroke(); } }
    else { const lean = kind === '/' ? -.22 : kind === '\\' ? .22 : 0, long = kind === 's' ? 1.9 : 1.45; leg(-.23, .34 + lean, a * .47, long); leg(.23, -.34 + lean, a * .47, long); }
    return [s, px, py];
  }
  // width: желаемая ширина картинки. Пропорции петли берём из плотности
  function draw(canvas, P, colors, { gauge = null, width = 900 } = {}) {
    const H = P.rows.length, W = P.rows[0].length, ratio = gauge?.s && gauge?.q ? gauge.s / gauge.q : .74; let a = Math.min(40, width / W), b = a * ratio; const k = Math.min(1, 8000 / Math.max(W * a, H * b), Math.sqrt(3e7 / (W * a * H * b))); a *= k; b *= k;
    canvas.width = Math.ceil(W * a); canvas.height = Math.ceil((H + .6) * b); const g = canvas.getContext('2d'), made = {}; g.clearRect(0, 0, canvas.width, canvas.height);
    const back = (x, y) => { g.fillStyle = shade(colors[P.rows[y][x]], .5); g.fillRect(Math.floor(x * a), Math.floor((H - 1 - y + .3) * b), Math.ceil(a) + 1, Math.ceil(b) + 1); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (P.rows[y][x] >= 0 && P.kinds[y][x] !== 'o') back(x, y);
    // бугорки изнаночных лежат поверх соседних петель, дырки пробиваем последними
    for (const layer of ['k', 'p', 'o']) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = P.rows[y][x], kind = P.kinds[y][x]; if (c < 0 || (kind === 'p' || kind === 'o' ? kind : 'k') !== layer) continue;
      if (kind === 'o') { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.ellipse((x + .5) * a, (H - 1 - y + .8) * b, a * .34, b * .6, 0, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over'; }
      const [s, px, py] = made[kind + c] ||= stamp(canvas.ownerDocument, a, b, colors[c], kind); g.drawImage(s, Math.round(x * a - px), Math.round((H - 1 - y + .3) * b - py)); }
    return { a, b };
  }
  root.Cloth = { draw };
})(globalThis);
