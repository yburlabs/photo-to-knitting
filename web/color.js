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

  // В рисунке тонкая линия в одну петлю — это буква, а не шум. Меняем только петлю, рядом с которой нет ни одной такой же
  const lonely = rows => rows.map((r, y) => r.map((c, x) => {
    if (c < 0) return c; const near = [-1, 0, 1].flatMap(j => [-1, 0, 1].map(i => i || j ? rows[y + j]?.[x + i] : -1)).filter(v => v >= 0); if (near.includes(c)) return c;
    const n = {}; for (const v of near) n[v] = (n[v] || 0) + 1; return +(Object.entries(n).sort((a, b) => b[1] - a[1])[0] || [c])[0];
  }));
  const chroma = p => Math.hypot(p[1], p[2]);
  // Та же ли это пряжа, что m (в Lab): в глубокой тени цвет тускнеет и краснеет, на ярком свету холодеет;
  // яркая нитка близкого тона (красная к розовой) так себя не ведёт
  function kin(m) {
    const strong = chroma(m), base = Math.atan2(m[2], m[1]), turn = p => { const d = Math.atan2(p[2], p[1]) - base; return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };
    const within = (p, lo, hi) => { const d = turn(p); return d > lo && d < hi; };
    return p => strong <= 18 ? dist(p, m) < 260 : p[0] < m[0] - 12 ? chroma(p) < strong * 1.02 && chroma(p) > strong * .4 && within(p, -.35, .8) || within(p, -.35, .4) && chroma(p) > strong * .4 : chroma(p) > strong * .62 && (p[0] > m[0] ? within(p, -.7, .5) : within(p, -.5, .5));
  }
  // Цвет клетки по площади: если чужой нитки почти половина, клетка её, смесь с фоном не берём
  function cell(samples, same) {
    const other = [], own = []; for (const p of samples) (same(lab(p)) ? own : other).push(p);
    const mid = a => a.length ? [0, 1, 2].map(i => { const v = a.map(p => p[i]).sort((x, y) => x - y); return v[v.length >> 1]; }) : null;
    return { part: other.length / samples.length, other: mid(other), own: mid(own) };
  }
  // Тонкая поперечная линия ложится между рядами и ни в одном не занимает половины. Отдаём её тому ряду, где её больше
  function settle(rows) {
    return rows.map((r, y) => r.map((c, x) => { if (!c) return null; const up = rows[y + 1]?.[x]?.part ?? 0, down = rows[y - 1]?.[x]?.part ?? 0;
      return c.part >= .46 || c.part > .22 && c.part >= up && c.part > down && up < .46 && down < .46 ? c.other : c.own || c.other; }));
  }
  // Рисунок по петлям. Основная пряжа в складках темнеет и уходит в другой оттенок: узнаём её по тону,
  // по ней же считаем, как лежит свет, и убираем тень с остальных цветов. Палитру берём с чистых петель, без смеси на границах
  function picture(parts, n) {
    const C = {}, hue = {}; let all = [];
    for (const k in parts) { C[k] = parts[k].map(r => r.map(p => p && lab(p))); all = all.concat(C[k].flat().filter(Boolean)); }
    if (!all.length) return null;
    for (const p of all) { const key = [Math.round(p[1] / 8), Math.round(p[2] / 8)].join(); (hue[key] ||= []).push(p); }
    const top = Object.values(hue).reduce((a, b) => b.length > a.length ? b : a), mean = (a, i) => a.reduce((t, p) => t + p[i], 0) / a.length;
    let m = [0, 1, 2].map(i => mean(top, i)), same = kin(m);
    for (let t = 0; t < 2; t++) { const s = all.filter(same).sort((a, b) => a[0] - b[0]), half = s.slice(s.length >> 1); if (half.length) { m = [0, 1, 2].map(i => mean(half, i)); same = kin(m); } } // цвет пряжи смотрим на свету
    const cells = {}, rest = [], pure = [];
    for (const k in parts) {
      const R = C[k], H = R.length, W = R[0].length, main = R.map(r => r.map(p => !!p && same(p)));
      // освещение: средняя яркость основной пряжи вокруг; две проходки «строка, столбец» вместо полного окна
      const blur = (a, w, r) => { const run = (v, u) => { const o = [], q = []; let s = 0, t = 0; const N = v.length; for (let i = -r; i < N; i++) { if (i + r < N) { s += v[i + r]; t += u[i + r]; } if (i - r - 1 >= 0) { s -= v[i - r - 1]; t -= u[i - r - 1]; } if (i >= 0) { o.push(s); q.push(t); } } return [o, q]; };
        for (let y = 0; y < H; y++) [a[y], w[y]] = run(a[y], w[y]); for (let x = 0; x < W; x++) { const [o, q] = run(a.map(v => v[x]), w.map(v => v[x])); for (let y = 0; y < H; y++) { a[y][x] = o[y]; w[y][x] = q[y]; } } return [a, w]; };
      const near = blur(R.map((r, y) => r.map((p, x) => main[y][x] ? p[0] : 0)), main.map(r => r.map(Number)), 3), far = blur(R.map((r, y) => r.map((p, x) => main[y][x] ? p[0] : 0)), main.map(r => r.map(Number)), Math.max(6, Math.round(W / 5)));
      const light = (y, x) => near[1][y][x] > 6 ? near[0][y][x] / near[1][y][x] : far[1][y][x] > 6 ? far[0][y][x] / far[1][y][x] : m[0];
      const fix = R.map((r, y) => r.map((p, x) => p && !main[y][x] ? [p[0] - (light(y, x) - m[0]), p[1], p[2]] : null));
      cells[k] = { fix, main, H, W };
      fix.forEach((r, y) => r.forEach((p, x) => { if (!p) return; const c = { lab: p, rgb: parts[k][y][x], rim: [main[y][x - 1], main[y][x + 1], main[y - 1]?.[x], main[y + 1]?.[x]].some(Boolean), by: [-1, 0, 1].flatMap(j => [-1, 0, 1].map(i => i || j ? fix[y + j]?.[x + i] : null)).filter(Boolean) }; rest.push(c);
        if ([fix[y][x - 1], fix[y][x + 1], fix[y - 1]?.[x], fix[y + 1]?.[x]].filter(v => v && dist(v, p) < 90).length > 1) pure.push(c); }));
    }
    const from = pure.length > 20 ? pure : rest, total = all.length; if (rest.length < total * .004) return null;
    let set = from.length ? [from.reduce((a, b) => dist(b.lab, m) > dist(a.lab, m) ? b : a).lab] : [];
    while (set.length < Math.max(n * 2, 8)) { let far = [0, null]; for (const p of from) { const v = nearest(p.lab, set)[1]; if (v > far[0]) far = [v, p]; } if (far[0] < 60) break; set.push(far[1].lab); }
    const settle = turns => { let g; for (let t = 0; t < turns; t++) { g = set.map(() => []); for (const p of from) g[nearest(p.lab, set)[0]].push(p); const keep = g.filter(v => v.length); set = keep.map(v => [0, 1, 2].map(i => v.reduce((s, p) => s + p.lab[i], 0) / v.length)); g = keep; } return g; };
    let g = settle(8);
    for (;;) { // лишние оттенки сливаем по одному: сначала самые похожие и редкие
      let best = [Infinity, 0, 0]; set.forEach((a, i) => set.forEach((b, j) => { if (j < i) { const d = dist(a, b), v = d * Math.min(g[i].length, g[j].length) ** .35; if ((d < 150 || set.length > n - 1) && v < best[0]) best = [v, i, j]; } }));
      if (best[0] === Infinity) break; const [, i, j] = best; set = set.filter((_, k) => k !== (g[i].length < g[j].length ? i : j)); g = settle(5);
    }
    // смесь: встречается только на границе фона с другой ниткой, рядом с этой ниткой, и лежит в точности между фоном и другой ниткой. Такой пряжи нет
    const blend = set.map((v, k) => g[k].filter(p => p.rim).length > g[k].length * .85 && set.some((w, j) => { if (w === v || g[k].filter(p => p.by.some(q => nearest(q, set)[0] === j)).length < g[k].length * .6) return false; const d = w.map((x, i) => x - m[i]), L2 = d.reduce((a, x) => a + x * x, 0), t = v.reduce((a, x, i) => a + (x - m[i]) * d[i], 0) / L2; return t > .15 && t < .85 && dist(v, m.map((x, i) => x + d[i] * t)) < 200; }));
    const real = set.map((v, i) => i).filter(i => !blend[i]), order = real.sort((a, b) => g[b].length - g[a].length), rgb = a => [0, 1, 2].map(i => { const v = a.map(p => p.rgb[i]).sort((x, y) => x - y); return Math.round(v[v.length >> 1]); });
    const plain = []; for (const k in parts) parts[k].forEach((r, y) => r.forEach((p, x) => { if (p && cells[k].main[y][x] && Math.abs(C[k][y][x][0] - m[0]) < 8) plain.push({ rgb: p }); }));
    const colors = [rgb(plain.length ? plain : [{ rgb: parts[Object.keys(parts)[0]].flat().find(Boolean) }]), ...order.map(i => rgb(g[i]))], out = {}, clean = order.map(i => set[i]);
    for (const k in parts) {
      const { fix, main } = cells[k], raw = parts[k].map((r, y) => r.map((p, x) => { if (!p) return -1; if (main[y][x]) return 0; const i = nearest(fix[y][x], set)[0]; return blend[i] ? -2 : 1 + order.indexOf(i); }));
      out[k] = lonely(raw.map((r, y) => r.map((v, x) => { // смесь получает цвет соседней нитки
        if (v !== -2) return v; const n = {}; for (const j of [-1, 0, 1]) for (const i of [-1, 0, 1]) { const w = raw[y + j]?.[x + i]; if (w > 0) n[w] = (n[w] || 0) + (i && j ? 1 : 2); }
        const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0]; return top ? +top[0] : 1 + nearest(fix[y][x], clean)[0]; }))).map(r => r.map(v => v < 0 ? 0 : v));
    }
    return { colors, cells: out };
  }

  // parts: { имя: [[ [r,g,b] | null, ... ], ...] }, нижний ряд первый
  function paint(parts, mode, n) {
    if (mode === 'picture') return picture(parts, n);
    if (mode === 'stripes') parts = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, straighten(v)]));
    const all = Object.values(parts).flat(2).filter(Boolean), pal = palette(all, n), set = pal.map(p => p.lab), cells = {};
    if (pal.length < 2) return null;
    for (const [k, rows] of Object.entries(parts)) {
      let idx = rows.map(r => r.map(p => p ? nearest(lab(p), set)[0] : -1));
      if (mode === 'stripes') { const c = stripes(rowColors(rows, set)); idx = idx.map((r, i) => r.map(() => c[i])); }
      cells[k] = idx;
    }
    return { colors: pal.map(p => p.rgb), cells };
  }
  const api = { paint, palette, stripes, straighten, extend, tidy, lab, kin, cell, settle };
  if (typeof module !== 'undefined') module.exports = api; else root.Color = api;
})(globalThis);
