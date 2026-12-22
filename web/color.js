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
    const yarn = c > 0 ? near.filter(v => v > 0) : near, n = {}; for (const v of yarn.length ? yarn : near) n[v] = (n[v] || 0) + 1; return +(Object.entries(n).sort((a, b) => b[1] - a[1])[0] || [c])[0]; // край рисунка остаётся рисунком, берём цвет соседней нитки
  }));
  const chroma = p => Math.hypot(p[1], p[2]);
  // Та же ли это пряжа, что m (в Lab): в глубокой тени цвет тускнеет и краснеет, на ярком свету холодеет;
  // яркая нитка близкого тона (красная к розовой) так себя не ведёт
  function kin(m) {
    const strong = chroma(m), base = Math.atan2(m[2], m[1]), turn = p => { const d = Math.atan2(p[2], p[1]) - base; return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };
    const within = (p, lo, hi) => { const d = turn(p); return d > lo && d < hi; };
    return p => strong <= 18 ? dist(p, m) < 260 : p[0] < m[0] - 12 ? chroma(p) < strong * 1.02 && chroma(p) > strong * .4 && within(p, -.35, .8) || within(p, -.35, .4) && chroma(p) > strong * .4 : chroma(p) > strong * .62 && (p[0] > m[0] ? within(p, -.7, .5) : within(p, -.5, .5));
  }
  // Где на картинке чужая нитка, а где основная пряжа. Свет и тень меняют яркость, а направление цвета почти нет,
  // поэтому сравниваем направление с основной пряжей рядом: у складки и на блике она своя. im: картинка, step: ширина петли в пикселях
  function threads(im, main, step) {
    const { width: W, height: H, data: D } = im, n = W * H, f = [0, 1, 2].map(() => new Float32Array(n)), LUT = Array.from({ length: 256 }, (_, v) => lin(v)), m0 = main.map(v => LUT[Math.round(v)]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x; for (let c = 0; c < 3; c++) { let s = 0, k = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const w = (i ? 1 : 2) * (j ? 1 : 2); s += w * LUT[D[4 * (Y * W + X) + c]]; k += w; } f[c][p] = s / k; } }
    const angle = (p, m) => { const a = f[0][p], b = f[1][p], c = f[2][p], l = Math.hypot(a, b, c) * Math.hypot(...m); return l ? Math.acos(Math.min(1, (a * m[0] + b * m[1] + c * m[2]) / l)) * 57.3 : 0; };
    // основная пряжа вокруг: медиана направления в окне 9 × 9 петель, там, где её видно больше половины; остальное заполняем от соседей
    const q = Math.max(4, Math.round(step * 2)), gw = Math.ceil(W / q), gh = Math.ceil(H / q), near = Array(gw * gh).fill(null), med = a => a.sort((x, y) => x - y)[a.length >> 1];
    for (let b = 0; b < gh; b++) for (let a = 0; a < gw; a++) {
      const r = [], g = [], l = []; let all = 0, d = Math.max(2, Math.round(step / 4)), w = step * 4.5, cx = (a + .5) * q, cy = (b + .5) * q;
      for (let y = Math.max(0, Math.round(cy - w)); y < Math.min(H, cy + w); y += d) for (let x = Math.max(0, Math.round(cx - w)); x < Math.min(W, cx + w); x += d) { const p = y * W + x; if (D[4 * p + 3] < 200) continue; all++; if (angle(p, m0) > 24) continue; const t = f[0][p] + f[1][p] + f[2][p]; if (t < .03) continue; r.push(f[0][p] / t); g.push(f[1][p] / t); }
      if (all && r.length > all * .5) { const R = med(r), G = med(g); near[b * gw + a] = [R, G, 1 - R - G]; }
    }
    for (let left = near.some(Boolean) ? near.filter(v => !v).length : 0; left;) { const add = []; near.forEach((v, i) => { if (v) return; const x = i % gw, y = (i - x) / gw, s = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([u, v]) => u >= 0 && v >= 0 && u < gw && v < gh).map(([u, v]) => near[v * gw + u]).filter(Boolean); if (s.length) add.push([i, [0, 1, 2].map(c => s.reduce((t, v) => t + v[c], 0) / s.length)]); }); add.forEach(([i, v]) => { near[i] = v; }); left -= add.length; }
    const at = (x, y) => near[Math.max(0, Math.min(gh - 1, y)) * gw + Math.max(0, Math.min(gw - 1, x))] || m0, far = new Float32Array(n), back = v => v > .0031308 ? 255 * (1.055 * v ** (1 / 2.4) - .055) : 255 * 12.92 * v, l0 = lab(main), strong = chroma(l0), base = Math.atan2(l0[2], l0[1]);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x, u = x / q - .5, v = y / q - .5, a = Math.floor(u), b = Math.floor(v), i = u - a, j = v - b, A = at(a, b), B = at(a + 1, b), C = at(a, b + 1), E = at(a + 1, b + 1), m = [0, 1, 2].map(c => (A[c] * (1 - i) + B[c] * i) * (1 - j) + (C[c] * (1 - i) + E[c] * i) * j);
      far[p] = angle(p, m); if (far[p] < 8) continue;
      const c = lab([0, 1, 2].map(c => back(f[c][p]))), d = Math.atan2(c[2], c[1]) - base, t = d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d, k = chroma(c) / strong; // складка: в тени та же пряжа краснеет, на блике синеет и остаётся яркой
      if (c[0] < l0[0] - 8 ? t > -.35 && t < .5 && k > .4 : t > -.7 && t < .4 && k > 1) far[p] *= .3;
    }
    // край нитки там, где отличие падает вдвое от её середины: яркая нитка не расплывается, бледная не теряется. В темноте цвет ненадёжен, там порог выше
    const w = Math.max(1, Math.round(step * .7)), run = (src, len, jump, lines, hop) => { const o = new Float32Array(n); for (let l = 0; l < lines; l++) for (let i = 0; i < len; i++) { let t = 0; for (let k = Math.max(0, i - w); k <= Math.min(len - 1, i + w); k++) { const v = src[l * hop + k * jump]; if (v > t) t = v; } o[l * hop + i * jump] = t; } return o; };
    const dark = .5 * (m0[0] + m0[1] + m0[2]), peak = run(run(far, W, 1, H, W), H, W, W, 1), on = new Uint8Array(n);
    for (let p = 0; p < n; p++) on[p] = far[p] > Math.min(19, .42 * peak[p]) && peak[p] > (f[0][p] + f[1][p] + f[2][p] < dark ? 19 : 11);
    return { far, on };
  }
  // Цвет клетки по площади: если чужой нитки почти половина, клетка её, смесь с фоном не берём
  function cell(own, other, part) {
    const mid = a => a.length ? [0, 1, 2].map(i => { const v = a.map(p => p[i]).sort((x, y) => x - y); return v[v.length >> 1]; }) : null;
    return { part, other: mid(other), own: mid(own), px: other };
  }
  // Читает петли развёрнутой вещи. Вернёт функцию (x, y): x петель от середины, y рядов от верха схемы W × T.
  // stitch, row: размер петли вещи в пикселях; rs, rr: во сколько раз петель и рядов на схеме больше, чем на вещи
  function stitches(im, color, { W, T, stitch, row, rs = 1, rr = 1 }) {
    const { width: w, height: h, data } = im, tone = p => [data[4 * p], data[4 * p + 1], data[4 * p + 2]], same = kin(lab(color)), hue = chroma(lab(color)) > 18;
    const { far, on } = hue ? threads(im, color, stitch) : { far: null, on: Uint8Array.from({ length: w * h }, (_, p) => !same(lab(tone(p)))) };
    const put = (dx, dy) => (x, y) => [w / 2 + (x / rs + dx) * stitch, h * .45 + ((y - T * .45) / rr + dy) * row];
    // петля лицевой глади не прямоугольник, а галочка: её ножки заходят на ряд выше. Точки берём внутри галочки
    const leg = .85, fork = (is, js) => is.flatMap(i => js.map(j => [i, j + leg * (.5 - 2 * Math.abs(i))])), many = fork([-.42, -.28, -.14, 0, .14, .28, .42], [-.4, -.2, 0, .2, .4]), few = fork([-.38, -.13, .13, .38], [-.4, -.13, .13, .4]);
    const take = (f, x, y, at, each) => { for (const [i, j] of at) { const [u, v] = f(x + i, y + j), X = Math.round(u - .5), Y = Math.round(v - .5), p = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && data[4 * p + 3] > 200) each(p); } };
    // насколько клетка нечистая и какая её часть чужая
    const mess = (f, x, y) => { let k = 0, c = 0, a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity; take(f, x, y + .5, few, p => { c++; if (!on[p]) return; k++; const a = data[4 * p] - data[4 * p + 1], b = data[4 * p + 1] - data[4 * p + 2]; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); });
      return k ? [4 * k * (c - k) / c / c + (k / c > .6 ? Math.min(1, Math.max(0, Math.max(a1 - a0, b1 - b0) - 60) / 160) : 0), k / c] : [0, 0]; };
    // сетка на ткани чуть волнится, а вышивка и ввязанный рисунок сдвинуты по-разному. В каждой полосе рисунка ищем сдвиг, который плавно
    // меняется вдоль ряда и при котором клетки чище: цепочка окон, у соседних окон сдвиг почти одинаковый
    const X0 = Math.ceil(-W * .4) + (W % 2 ? 0 : .5), X1 = -X0, moves = [], wins = [], plan = Array(T).fill(null); for (let i = -6; i < 7; i++) for (let j = -8; j < 9; j++) moves.push([i / 10, j / 10]); for (let x = X0 + 4; x < X1 - 2; x += 4) wins.push(x);
    const tries = [[0, 0], [.5, 0], [0, .5], [.5, .5]].map(m => put(...m)), busy = Array.from({ length: T }, (_, y) => y > T * .06 && y < T * .9 && tries.some(f => { let n = 0; for (let x = X0; x < X1; x++) n += mess(f, x, y)[1] > .5; return n > 1; }));
    let last = null; // сдвиг на целую петлю клетки не портит, но разводит соседние полосы рисунка: начинаем с самой высокой, остальные при нужде сдвигаем на целую петлю к ней
    const bands = []; for (let y = 0; y < T; y++) if (busy[y]) { let e = y; while (e < T && (busy[e] || busy[e + 1] || busy[e + 2])) e++; bands.push([y, e]); y = e; }
    if (wins.length > 1) for (const [y, e] of bands.sort((a, b) => b[1] - b[0] - a[1] + a[0])) {
      const lo = Math.max(0, y - 2), hi = Math.min(T, e + 2);
      const cost = wins.map(() => new Float64Array(moves.length)); moves.forEach((m, k) => { const f = put(...m); for (let x = X0; x < X1; x++) { let t = 0; for (let r = lo; r < hi; r++) t += mess(f, x, r)[0]; if (t) wins.forEach((c, i) => { const d = Math.abs(x - c); if (d < 4) cost[i][k] += t * (1 - d / 4); }); } });
      let sum = moves.map(() => 0); const from = []; wins.forEach((_, i) => { const next = [], src = []; moves.forEach((m, k) => { let best = i ? Infinity : 0, b = 0; if (i) moves.forEach((o, l) => { const dx = Math.abs(m[0] - o[0]), dy = Math.abs(m[1] - o[1]); if (dx > .21 || dy > .21) return; const v = sum[l] + 4 * (dx + dy); if (v < best) { best = v; b = l; } }); next.push(best + cost[i][k] + .02 * (Math.abs(m[0]) + Math.abs(m[1]))); src.push(b); }); sum = next; from.push(src); });
      let k = sum.indexOf(Math.min(...sum)); const way = []; for (let i = wins.length - 1; i >= 0; i--) { way[i] = moves[k].slice(); k = from[i][k]; }
      if (last) for (const z of [0, 1]) { const d = Math.round(way.reduce((t, v, i) => t + v[z] - last[i][z], 0) / way.length); if (d) way.forEach(v => { v[z] -= d; }); }
      for (let r = lo; r < hi; r++) plan[r] = way; last ||= way;
    }
    const shift = (x, y) => { const way = plan[Math.max(0, Math.min(T - 1, Math.floor(y)))]; if (!way) return put(0, 0); const t = Math.max(0, Math.min(wins.length - 1.001, (x - wins[0]) / 4)), i = Math.floor(t), a = way[i], b = way[i + 1]; return put(a[0] + (b[0] - a[0]) * (t - i), a[1] + (b[1] - a[1]) * (t - i)); };
    return (x, y) => { const own = [], other = []; take(shift(x, y), x, y, many, p => (on[p] ? other : own).push(p)); const n = own.length + other.length; if (n <= 12) return null;
      if (far) other.sort((a, b) => far[b] - far[a]); return cell(own.map(tone), (far ? other.slice(0, Math.ceil(other.length * .6)) : other).map(tone), other.length / n); }; // цвет нитки берём там, где она дальше всего от фона
  }
  // Какие клетки чужие. Нитка толще петли и заходит на соседние клетки, особенно вбок: ищем такой набор клеток,
  // который с этим заходом лучше всего объясняет увиденные доли. Линия, попавшая между рядами, достаётся тому ряду, где её больше
  function settle(rows) {
    const part = (y, x) => rows[y]?.[x]?.part ?? 0; let on = rows.map(r => r.map(c => !!c && c.part > .5));
    for (let turn = 0; turn < 6; turn++) on = on.map((r, y) => r.map((_, x) => { if (!rows[y][x]) return false; const v = (j, i) => on[y + j]?.[x + i] ? 1 : 0, leak = (v(0, -1) + v(0, 1) === 1 ? .24 : v(0, -1) ? .12 : 0) + .2 * (v(-1, 0) + v(1, 0)), p = part(y, x); return (1 - p) ** 2 < (p - leak) ** 2; }));
    const thin = (y, x) => on[y]?.[x] && !on[y][x - 1] && !on[y][x + 1]; // кончик столбика сужается, поэтому ему хватает меньшей доли
    const tip = (y, x) => part(y, x) > .37 && !on[y][x - 1] && !on[y][x + 1] && [1, -1].some(d => thin(y + d, x) && thin(y + 2 * d, x) && thin(y + 3 * d, x)), ends = rows.map((r, y) => r.map((_, x) => !on[y][x] && tip(y, x))); ends.forEach((r, y) => r.forEach((v, x) => { if (v) on[y][x] = true; }));
    // буква вяжется сплошной линией: петля, без которой штрих рвётся на две части, своя, даже если нитки в ней меньше половины. Щель между двумя буквами слева и справа не заполняем
    const ring = [[1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1]];
    const bridge = (y, x) => { if (on[y][x] || part(y, x) <= .36) return false; const got = ring.filter(([j, i]) => on[y + j]?.[x + i]); if (on[y][x - 1] && on[y][x + 1]) return false;
      const seen = new Set(); let n = 0; for (const g of got) { if (seen.has(g)) continue; n++; const todo = [g]; seen.add(g); while (todo.length) { const [j, i] = todo.pop(); for (const h of got) if (!seen.has(h) && Math.abs(h[0] - j) < 2 && Math.abs(h[1] - i) < 2) { seen.add(h); todo.push(h); } } } return n > 1; };
    rows.map((r, y) => r.map((_, x) => !!r[x] && bridge(y, x))).forEach((r, y) => r.forEach((v, x) => { if (v) on[y][x] = true; }));
    return rows.map((r, y) => r.map((c, x) => { if (!c) return null; const up = part(y + 1, x), down = part(y - 1, x), side = on[y][x - 1] && part(y, x - 1) > .8 || on[y][x + 1] && part(y, x + 1) > .8;
      const mine = on[y][x] || c.part > (side ? .46 : .36) && c.part >= up && c.part > down && !on[y + 1]?.[x] && !on[y - 1]?.[x];
      return mine && c.other || !c.own ? [...c.other, 1, c.part, c.px || []] : [...c.own, 0, c.part]; })); // четвёртое число: чужая нитка или основная, пятое: какую часть клетки она занимает, дальше точки этой нитки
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
    const cells = {}, rest = [], pure = [], weak = p => p.length > 4 && p[4] < .72; // слабая клетка: нитки мало, её цвет смешан с фоном
    for (const k in parts) {
      const R = C[k], H = R.length, W = R[0].length, main = R.map((r, y) => r.map((p, x) => !!p && (parts[k][y][x].length > 3 ? !parts[k][y][x][3] : same(p))));
      // освещение: средняя яркость основной пряжи вокруг; две проходки «строка, столбец» вместо полного окна
      const blur = (a, w, r) => { const run = (v, u) => { const o = [], q = []; let s = 0, t = 0; const N = v.length; for (let i = -r; i < N; i++) { if (i + r < N) { s += v[i + r]; t += u[i + r]; } if (i - r - 1 >= 0) { s -= v[i - r - 1]; t -= u[i - r - 1]; } if (i >= 0) { o.push(s); q.push(t); } } return [o, q]; };
        for (let y = 0; y < H; y++) [a[y], w[y]] = run(a[y], w[y]); for (let x = 0; x < W; x++) { const [o, q] = run(a.map(v => v[x]), w.map(v => v[x])); for (let y = 0; y < H; y++) { a[y][x] = o[y]; w[y][x] = q[y]; } } return [a, w]; };
      const near = blur(R.map((r, y) => r.map((p, x) => main[y][x] ? p[0] : 0)), main.map(r => r.map(Number)), 3), far = blur(R.map((r, y) => r.map((p, x) => main[y][x] ? p[0] : 0)), main.map(r => r.map(Number)), Math.max(6, Math.round(W / 5)));
      const light = (y, x) => near[1][y][x] > 6 ? near[0][y][x] / near[1][y][x] : far[1][y][x] > 6 ? far[0][y][x] / far[1][y][x] : m[0];
      const fix = R.map((r, y) => r.map((p, x) => p && !main[y][x] ? [p[0] - (light(y, x) - m[0]), p[1], p[2]] : null));
      cells[k] = { fix, main, H, W };
      fix.forEach((r, y) => r.forEach((p, x) => { if (!p) return; if (weak(parts[k][y][x])) return; const c = { lab: p, rgb: parts[k][y][x], rim: [main[y][x - 1], main[y][x + 1], main[y - 1]?.[x], main[y + 1]?.[x]].some(Boolean), by: [-1, 0, 1].flatMap(j => [-1, 0, 1].map(i => i || j ? fix[y + j]?.[x + i] : null)).filter(Boolean) }; rest.push(c);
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
      const { fix, main } = cells[k], raw = parts[k].map((r, y) => r.map((p, x) => { if (!p) return -1; if (main[y][x]) return 0; const i = nearest(fix[y][x], set)[0]; return blend[i] || weak(p) ? -2 : 1 + order.indexOf(i); }));
      // слабая клетка: нитка смешана с фоном, поэтому сравниваем не с самим цветом, а со всей дорожкой от фона к нему. Соседняя нитка вероятнее далёкой
      const way = (p, c) => { const d = c.map((v, i) => v - m[i]), t = Math.max(.3, Math.min(1, d.reduce((a, v, i) => a + v * (p[i] - m[i]), 0) / d.reduce((a, v) => a + v * v, 0))); return Math.sqrt(dist(p, m.map((v, i) => v + d[i] * t))) + 6 * (1 - t); };
      for (let turn = 0; turn < 5; turn++) { const add = []; raw.forEach((r, y) => r.forEach((v, x) => { if (v !== -2) return; let best = [Infinity, -1];
        clean.forEach((c, i) => { let by = 0; for (const j of [-1, 0, 1]) for (const k of [-1, 0, 1]) if (raw[y + j]?.[x + k] === i + 1) by = Math.max(by, j && k ? 1 : 2); if (!by && turn < 4) return; const d = way(fix[y][x], c) - 5 * by; if (d < best[0]) best = [d, i + 1]; });
        if (best[0] < (turn < 4 ? 8 : Infinity)) add.push([y, x, best[1]]); })); add.forEach(([y, x, v]) => { raw[y][x] = v; }); }
      out[k] = twins(borders(letters(lonely(raw).map(r => r.map(v => v < 0 ? 0 : v)), clean, parts[k], fix, colors, n, way), clean, parts[k], fix), parts[k]);
    }
    const used = new Set(Object.values(out).flat(2)), left = colors.map((_, i) => i).filter(i => !i || used.has(i)); // цвета, которых на схеме не осталось, не показываем
    for (const k in out) out[k] = out[k].map(r => r.map(v => left.indexOf(v)));
    return { colors: left.map(i => colors[i]), cells: out };
  }
  // Буква вышита одной ниткой: отдельная тонкая фигура получает один цвет, посчитанный по её самым чистым клеткам
  // Куски рисунка: клетки чужих ниток, которые касаются друг друга (хотя бы углом)
  function figures(rows, same = () => true) {
    const seen = new Set(), all = [];
    rows.forEach((r, y0) => r.forEach((c, x0) => { if (c < 1 || seen.has(y0 + ' ' + x0)) return; const todo = [[y0, x0]], f = []; seen.add(y0 + ' ' + x0);
      while (todo.length) { const [y, x] = todo.pop(); f.push([y, x]); for (const j of [-1, 0, 1]) for (const i of [-1, 0, 1]) { const k = y + j + ' ' + (x + i), v = rows[y + j]?.[x + i]; if (v > 0 && !seen.has(k) && same(v, c)) { seen.add(k); todo.push([y + j, x + i]); } } } all.push(f); }));
    return all;
  }
  // Граница двух ниток внутри рисунка. В клетке видны обе, и среднее похоже на третью пряжу, которой в вещи нет.
  // Настоящий цвет держится пятном, а смесь лежит полоской между своими двумя цветами: её клетки раздаём им по точкам фото
  function borders(rows, set, rgb, fix) {
    const out = rows.map(r => r.slice()), at = (y, x) => out[y]?.[x] ?? 0;
    const solid = (y, x) => [[0, 0], [0, -1], [-1, 0], [-1, -1]].some(([j, i]) => [[0, 0], [0, 1], [1, 0], [1, 1]].every(([a, b]) => at(y + j + a, x + i + b) === at(y, x)));
    const vote = (y, x, pool, spots) => { const px = rgb[y][x][5] || [], bend = lab(rgb[y][x].slice(0, 3))[0] - fix[y][x][0], n = {}; if (px.length < 5) return 0; // свет в клетке уже оценён
      const far = {}; for (const v of pool) { let g = 0; while (g < 8 && !spots[v].some(([a, b]) => Math.max(Math.abs(a - y), Math.abs(b - x)) <= g + 1)) g++; far[v] = 1.5 * g; } // нитка рядом вероятнее дальней
      for (const p of px) { const c = lab(p); c[0] -= bend; const k = pool.map(v => [Math.sqrt(dist(c, set[v - 1])) + far[v], v]).reduce((a, b) => a[0] <= b[0] ? a : b)[1]; n[k] = (n[k] || 0) + 1; } return +Object.entries(n).sort((a, b) => b[1] - a[1])[0][0]; };
    for (const f of figures(rows)) {
      if (f.length < 60) continue; // буквы и мелочь: там линия в одну петлю настоящая
      const count = {}; for (const [y, x] of f) { const c = at(y, x), n = count[c] ||= { n: 0, core: 0, by: {} }; n.n++; const near = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([j, i]) => at(y + j, x + i)); n.core += near.every(v => v === c);
        for (const v of new Set([-1, 0, 1].flatMap(j => [-1, 0, 1].map(i => at(y + j, x + i))))) if (v && v !== c) n.by[v] = (n.by[v] || 0) + 1; }
      const between = (c, a, b) => { const p = set[c - 1], d = set[b - 1].map((v, i) => v - set[a - 1][i]), t = d.reduce((s, v, i) => s + v * (p[i] - set[a - 1][i]), 0) / d.reduce((s, v) => s + v * v, 0); return t > .1 && t < .9 && dist(p, d.map((v, i) => set[a - 1][i] + v * t)) < 200; };
      const all = Object.keys(count).map(Number), fake = all.filter(c => count[c].core < count[c].n * .08 && all.some(a => all.some(b => a < b && a !== c && b !== c && count[a].n > count[c].n && count[b].n > count[c].n && (count[c].by[a] || 0) + (count[c].by[b] || 0) > count[c].n * .8 && between(c, a, b))));
      const pool = all.filter(c => !fake.includes(c) && count[c].core > 0); if (pool.length < 2) continue;
      const spots = {}; for (const v of pool) spots[v] = f.filter(([y, x]) => at(y, x) === v && solid(y, x));
      const todo = f.filter(([y, x]) => !pool.includes(at(y, x)) || !solid(y, x)), next = todo.map(([y, x]) => [y, x, vote(y, x, pool, spots)]);
      for (const [y, x, v] of next) if (v) out[y][x] = v;
    }
    return lonely(out);
  }
  // Одна и та же буква вяжется одинаково. Если две почти совпали, а у одной не хватает петли или двух (край ушёл в складку), дополняем по другой
  function twins(rows, rgb) {
    const out = rows.map(r => r.slice()), box = figures(rows, (a, b) => a === b).filter(f => f.length > 7 && f.length < 60).map(f => { const y = Math.min(...f.map(p => p[0])), x = Math.min(...f.map(p => p[1])); return { y, x, c: rows[f[0][0]][f[0][1]], has: new Set(f.map(p => p[0] - y + ' ' + (p[1] - x))), h: Math.max(...f.map(p => p[0])) - y, w: Math.max(...f.map(p => p[1])) - x }; });
    for (const a of box) for (const b of box) if (a !== b && a.h === b.h && a.w === b.w && a.has.size < b.has.size) { const miss = [...b.has].filter(k => !a.has.has(k)); if (miss.length > 2 || a.has.size + miss.length !== b.has.size) continue;
      for (const k of miss) { const [j, i] = k.split(' ').map(Number); if (rgb[a.y + j]?.[a.x + i] && !out[a.y + j][a.x + i]) out[a.y + j][a.x + i] = a.c; } }
    return out;
  }
  function letters(rows, set, rgb, fix, colors, n, way) {
    const seen = rows.map(r => r.map(() => false)), out = rows.map(r => r.slice()), near = (a, b) => a === b || dist(set[a - 1], set[b - 1]) < 1600;
    rows.forEach((r, y0) => r.forEach((c0, x0) => {
      if (c0 < 1 || seen[y0][x0]) return; const todo = [[y0, x0]], all = []; seen[y0][x0] = true;
      while (todo.length) { const [y, x] = todo.pop(); all.push([y, x]); for (const j of [-1, 0, 1]) for (const i of [-1, 0, 1]) { const c = rows[y + j]?.[x + i]; if (c > 0 && !seen[y + j][x + i] && near(c, rows[y][x])) { seen[y + j][x + i] = true; todo.push([y + j, x + i]); } } }
      const open = all.filter(([y, x]) => [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([j, i]) => !rows[y + j]?.[x + i])).length; if (all.length > 60 || open < all.length * .8) return;
      const k = {}; for (const [y, x] of all) k[rows[y][x]] = (k[rows[y][x]] || 0) + 1; let top = +Object.entries(k).sort((a, b) => b[1] - a[1])[0][0];
      const best = all.filter(([y, x]) => fix[y][x]).sort((a, b) => (rgb[b[0]][b[1]][4] ?? 1) - (rgb[a[0]][a[1]][4] ?? 1)).slice(0, Math.max(3, Math.ceil(all.length * .4))), mid = f => [0, 1, 2].map(i => { const v = best.map(([y, x]) => f[y][x][i]).sort((a, b) => a - b); return v[v.length >> 1]; });
      if (all.length > 6) { const c = mid(fix), [i, d] = nearest(c, set); if (d < 70) top = i + 1; else if (colors.length < n) { set.push(c); colors.push(mid(rgb).map(Math.round)); top = set.length; } }
      for (const [y, x] of all) out[y][x] = top;
    }));
    return specks(out);
    // пара клеток с оттенком «между соседней ниткой и фоном» это край той же нитки
    function specks(rows) {
      const seen = new Set(); rows.forEach((r, y0) => r.forEach((c, x0) => {
        if (c < 1 || seen.has(y0 + ' ' + x0)) return; const todo = [[y0, x0]], all = [], by = {}; seen.add(y0 + ' ' + x0);
        while (todo.length) { const [y, x] = todo.pop(); all.push([y, x]); for (const j of [-1, 0, 1]) for (const i of [-1, 0, 1]) { const v = rows[y + j]?.[x + i], k = y + j + ' ' + (x + i); if (v === c && !seen.has(k)) { seen.add(k); todo.push([y + j, x + i]); } else if (v > 0 && v !== c) by[v] = (by[v] || 0) + (i && j ? 1 : 2); } }
        if (all.length > 3 || !Object.keys(by).length) return; const mine = all.filter(([y, x]) => fix[y][x]), p = mine.length ? [0, 1, 2].map(i => mine.reduce((t, [y, x]) => t + fix[y][x][i], 0) / mine.length) : set[c - 1];
        const [v, d] = Object.keys(by).map(v => [+v, way(p, set[v - 1])]).sort((a, b) => a[1] - b[1])[0]; if (d < 22) for (const [y, x] of all) rows[y][x] = v;
      })); return rows;
    }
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
  const api = { stitches, paint, palette, stripes, straighten, extend, tidy, lab, kin, cell, settle };
  if (typeof module !== 'undefined') module.exports = api; else root.Color = api;
})(globalThis);
