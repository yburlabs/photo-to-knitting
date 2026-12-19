// Рисунок с фото: каждой петле цвет. Вход: картинки деталей, вход и выход без участия страницы.
(function (root) {
  const lin = v => (v /= 255) > .04045 ? ((v + .055) / 1.055) ** 2.4 : v / 12.92, cube = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const L = .7; // яркость весит меньше оттенка: складки и тени не должны становиться рисунком
  function lab([r, g, b]) {
    r = lin(r); g = lin(g); b = lin(b);
    const x = cube((.4124 * r + .3576 * g + .1805 * b) / .9505), y = cube(.2126 * r + .7152 * g + .0722 * b), z = cube((.0193 * r + .1192 * g + .9505 * b) / 1.089);
    return [(116 * y - 16) * L, 500 * (x - y), 200 * (y - z)];
  }
  const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const nearest = (c, set) => { let k = 0, m = Infinity; set.forEach((p, i) => { const d = dist(c, p); if (d < m) { m = d; k = i; } }); return [k, m]; };

  // Палитра: самые частые и самые непохожие цвета, потом k-средних. Без случайности: одно фото даёт одну палитру
  function palette(pixels, n) {
    const bins = new Map();
    for (const p of pixels) { const k = p.map(v => v >> 4).join(), b = bins.get(k) || [0, 0, 0, 0]; b[0]++; for (let i = 0; i < 3; i++) b[i + 1] += p[i]; bins.set(k, b); }
    const pts = [...bins.values()].map(b => { const rgb = [b[1] / b[0], b[2] / b[0], b[3] / b[0]]; return { n: b[0], rgb, lab: lab(rgb) }; });
    if (!pts.length) return [];
    let set = [pts.reduce((a, b) => b.n > a.n ? b : a).lab];
    while (set.length < n) { const best = pts.reduce((a, p) => { const v = p.n * nearest(p.lab, set)[1]; return v > a[0] ? [v, p] : a; }, [0, null]); if (!best[1] || nearest(best[1].lab, set)[1] < 60) break; set.push(best[1].lab); }
    let out = [];
    for (let turn = 0; turn < 12; turn++) {
      const sum = set.map(() => [0, 0, 0, 0, 0, 0, 0]);
      for (const p of pts) { const s = sum[nearest(p.lab, set)[0]]; s[0] += p.n; for (let i = 0; i < 3; i++) { s[i + 1] += p.n * p.lab[i]; s[i + 4] += p.n * p.rgb[i]; } }
      out = sum.filter(s => s[0]).map(s => ({ n: s[0], lab: s.slice(1, 4).map(v => v / s[0]), rgb: s.slice(4).map(v => Math.round(v / s[0])) }));
      set = out.map(o => o.lab);
    }
    out.sort((a, b) => b.n - a.n);
    // почти одинаковые цвета — это тени одной пряжи, а не разные нитки
    const twins = out.some((a, i) => out.some((b, j) => j < i && dist(a.lab, b.lab) < 180));
    return twins ? palette(pixels, out.length - 1) : out;
  }

  // Одиночные петли чужого цвета вязать неудобно, и это почти всегда шум
  function tidy(rows) {
    for (let turn = 0; turn < 2; turn++) rows = rows.map((r, y) => r.map((c, x) => {
      if (c < 0) return c;
      const near = [r[x - 1], r[x + 1], rows[y - 1]?.[x], rows[y + 1]?.[x]].filter(v => v >= 0);
      if (near.filter(v => v === c).length > 1) return c;
      const n = {}; for (const v of near) n[v] = (n[v] || 0) + 1;
      const [best, k] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] || [c, 0]; return k > 2 || near.filter(v => v === c).length === 0 && k > 1 ? +best : c;
    }));
    return rows;
  }
  // Полосы: у ряда один цвет, полоса не уже двух рядов
  function stripes(c) {
    c = c.slice(); const first = c.find(v => v >= 0) ?? 0; c.forEach((v, i) => { if (v < 0) c[i] = i ? c[i - 1] : first; });
    for (let i = 0; i < c.length;) { let j = i; while (j < c.length && c[j] === c[i]) j++; if (j - i < 2 && c.length > j) for (let k = i; k < j; k++) c[k] = i ? c[i - 1] : c[j]; i = j; }
    return c;
  }

  // Полосы на фото косят и волнятся. Режем деталь на столбики и сдвигаем каждый так, чтобы он совпал с соседним
  function straighten(rows) {
    const H = rows.length, W = rows[0].length, n = Math.max(4, Math.round(W / 5)), reach = Math.max(2, Math.round(H * .025)), shift = Array(n).fill(0);
    const cols = Array.from({ length: n }, (_, b) => rows.map(r => { let k = 0, s = [0, 0, 0]; for (let x = Math.floor(b * W / n); x < Math.floor((b + 1) * W / n); x++) if (r[x]) { const l = lab(r[x]); k++; for (let i = 0; i < 3; i++) s[i] += l[i]; } return k ? s.map(v => v / k) : null; }));
    const c = n >> 1, walk = (b, from) => {
      let best = [Infinity, 0];
      for (let d = -reach; d <= reach; d++) {
        let s = 0, k = 0;
        for (let y = 0; y < H; y++) { const p = cols[b][y + shift[from] + d]; if (!p) continue; // сравниваем с двумя уже выровненными соседями
          for (const f of [from, 2 * from - b]) { const q = f >= 0 && f < n && cols[f][y + shift[f]]; if (q) { s += Math.min(900, dist(p, q)); k++; } } }
        const v = k > H * .5 ? s / k + Math.abs(d) * 1.5 : Infinity; if (v < best[0]) best = [v, d];
      }
      shift[b] = shift[from] + best[1];
    };
    for (let b = c + 1; b < n; b++) walk(b, b - 1);
    for (let b = c - 1; b >= 0; b--) walk(b, b + 1);
    // вторая проходка: у складок наклон меняется по высоте, поэтому доводим сдвиг отдельно в каждой полосе высоты
    const bands = Math.max(3, Math.round(H / 24)), mid = k => (k + .5) * H / bands, local = Array.from({ length: n }, (_, b) => Array(bands).fill(shift[b]));
    const off = (b, y) => { const t = Math.max(0, Math.min(bands - 1, y * bands / H - .5)), i = Math.floor(t), j = Math.min(bands - 1, i + 1); return Math.round(local[b][i] + (local[b][j] - local[b][i]) * (t - i)); };
    const inner = b => b >= n * .12 && b < n * .88; // у боков на детали видны рукава
    for (let turn = 0; turn < 3; turn++) {
      const mean = rows.map((_, y) => { let k = 0, m = [0, 0, 0]; for (let b = 0; b < n; b++) { const p = inner(b) && cols[b][y + off(b, y)]; if (p) { k++; for (let i = 0; i < 3; i++) m[i] += p[i]; } } return k ? m.map(v => v / k) : null; });
      const next = local.map((l, b) => l.map((s0, k) => {
        let best = [Infinity, s0]; const from = Math.max(0, Math.round(mid(k) - H / bands)), to = Math.min(H, Math.round(mid(k) + H / bands));
        for (let d = -reach; d <= reach; d++) { let s = 0, c = 0; for (let y = from; y < to; y++) { const p = cols[b][y + s0 + d], q = mean[y]; if (p && q) { c++; s += Math.min(900, dist(p, q)); } } const v = c > (to - from) * .5 ? s / c + Math.abs(d) * 1.5 : Infinity; if (v < best[0]) best = [v, s0 + d]; }
        return best[1];
      }));
      next.forEach((l, b) => { local[b] = l; });
    }
    return rows.map((r, y) => r.map((_, x) => { const b = Math.min(n - 1, Math.floor((x + .5) * n / W)); return inner(b) ? rows[y + off(b, y)]?.[x] || null : null; }));
  }

  // Цвет ряда. У двух цветов порог местный: тонкая полоса на мелком фото размывается, но остаётся темнее соседей
  function rowColors(rows, set) {
    const mean = rows.map(r => { const c = r.filter(Boolean).map(lab); return c.length ? [0, 1, 2].map(i => c.reduce((a, p) => a + p[i], 0) / c.length) : null; });
    if (set.length !== 2) return mean.map(m => m ? nearest(m, set)[0] : -1);
    const axis = set[1].map((v, i) => v - set[0][i]), len = axis.reduce((a, v) => a + v * v, 0), t = mean.map(m => m ? m.reduce((a, v, i) => a + (v - set[0][i]) * axis[i], 0) / len : null);
    const win = Math.max(4, Math.round(rows.length * .05));
    return t.map((v, y) => { if (v === null) return -1; const w = t.slice(Math.max(0, y - win), y + win + 1).filter(x => x !== null), lo = Math.min(...w), hi = Math.max(...w); return hi - lo > .25 ? +(v > (lo + hi) / 2) : +(v > .5); });
  }

  // Продолжить полосы за край детали: по периоду, а если его нет, то по кругу
  function extend(c) {
    const H = c.length; let p = H, top = .8;
    for (let k = 4; k <= H / 2; k++) { let n = 0; for (let i = 0; i + k < H; i++) n += c[i] === c[i + k]; n /= H - k; if (n > top + .03) { top = n; p = k; } }
    return i => { while (i < 0) i += p; while (i >= H) i -= p; return c[i]; };
  }

  // parts: { имя: [[ [r,g,b] | null, ... ], ...] }, нижний ряд первый
  function paint(parts, mode, n) {
    if (mode === 'stripes') parts = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, straighten(v)]));
    const all = Object.values(parts).flat(2).filter(Boolean), pal = palette(all, n), set = pal.map(p => p.lab), cells = {};
    if (pal.length < 2) return null;
    for (const [k, rows] of Object.entries(parts)) {
      let idx = rows.map(r => r.map(p => p ? nearest(lab(p), set)[0] : -1));
      if (mode === 'stripes') { const c = stripes(rowColors(rows, set)); idx = idx.map((r, i) => r.map(() => c[i])); } else idx = tidy(idx).map(r => r.map(v => v < 0 ? 0 : v));
      cells[k] = idx;
    }
    return { colors: pal.map(p => p.rgb), cells };
  }
  const api = { paint, palette, stripes, straighten, extend, tidy, lab };
  if (typeof module !== 'undefined') module.exports = api; else root.Color = api;
})(globalThis);
