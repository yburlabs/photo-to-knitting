// Вещь на фигуре: детали из pattern.js становятся сеткой, швы стягиваются, ткань садится на тело.
// Длины пружин берутся из петель и рядов схемы, поэтому размер вещи на фигуре тот же, что будет у связанной
(function (root) {
  const CELL = 1.35; // шаг сетки, см
  const PULL = .86; // ворот из резинки уже своего основания: на фото розового свитера верх ворота 0,86 ширины у шва
  // ---------- сетка одной детали ----------
  function mesh(P, s, q, lines) {
    const T = P.rows.length, sx = Math.max(1, Math.round(CELL * s)), ys = [...new Set([0, ...lines.filter(y => y > 0 && y < T), T])].sort((a, b) => a - b).flatMap((y, i, a) => { if (!i) return [y]; const n = Math.max(1, Math.round((y - a[i - 1]) / q / CELL)); return Array.from({ length: n }, (_, k) => Math.round(a[i - 1] + (y - a[i - 1]) * (k + 1) / n)); }).filter((y, i, a) => y !== a[i - 1]);
    const X = [], Y = [], id = new Map(), tri = [], quad = [], col = x => Math.round(x / sx), rowAt = y => P.rows[Math.max(0, Math.min(T - 1, y))].seg;
    const vert = (j, c, x) => { const k = j * 4096 + c; let v = id.get(k); if (v === undefined) { v = X.length; id.set(k, v); X.push(x ?? c * sx); Y.push(ys[j]); } else if (x !== undefined) X[v] = x; return v; };
    const run = (j, [a, b]) => { let l = col(a), r = col(b); if (r <= l) r = l + 1; return Array.from({ length: r - l + 1 }, (_, i) => vert(j, l + i, i === 0 ? a : i === r - l ? b : undefined)); };
    for (let j = 0; j + 1 < ys.length; j++) {
      const start = i => rowAt(Math.min(ys[i] + 1, ys[i + 1] - 1)), top = ys[j + 1], cut = top === T || lines.includes(top), lo = start(j); let hi = cut ? rowAt(top - 1) : start(j + 1); if (hi.length !== lo.length) hi = rowAt(top - 1); // косой край идёт ровно, ступенька остаётся только там, где закрывают петли
      const n = Math.min(lo.length, hi.length);
      for (let k = 0; k < n; k++) {
        const A = run(j, lo[k]), B = run(j + 1, hi[k]), a0 = col(lo[k][0]), b0 = col(hi[k][0]), l = Math.max(a0, b0), r = Math.min(a0 + A.length, b0 + B.length) - 1; if (r < l) continue;
        for (let i = a0; i < l; i++) tri.push([A[i - a0], A[i - a0 + 1], B[0]]); for (let i = b0; i < l; i++) tri.push([B[i - b0 + 1], B[i - b0], A[0]]);
        for (let i = l; i < r; i++) quad.push([A[i - a0], A[i - a0 + 1], B[i - b0 + 1], B[i - b0]]);
        for (let i = r; i < a0 + A.length - 1; i++) tri.push([A[i - a0], A[i - a0 + 1], B[B.length - 1]]); for (let i = r; i < b0 + B.length - 1; i++) tri.push([B[i - b0 + 1], B[i - b0], A[A.length - 1]]);
      }
    }
    return { X, Y, tri, quad, W: P.W, T, s, q };
  }
  // Край детали одним кругом против часовой стрелки: низ слева направо, правый край вверх, верх справа налево
  function rim(M) {
    const next = new Map(), seen = new Set(), put = (a, b) => { seen.has(b * 1e5 + a) ? next.delete(b * 1e5 + a) : next.set(a * 1e5 + b, [a, b]); seen.add(a * 1e5 + b); };
    for (const f of [...M.tri, ...M.quad]) f.forEach((v, i) => put(v, f[(i + 1) % f.length])); const go = new Map(); for (const [a, b] of next.values()) go.set(a, b);
    let v = 0; for (let i = 0; i < M.X.length; i++) if (M.Y[i] < M.Y[v] || (M.Y[i] === M.Y[v] && M.X[i] < M.X[v])) v = i; const out = [v]; for (let u = go.get(v); u !== v && u !== undefined && out.length < 1e5; u = go.get(u)) out.push(u); return out;
  }
  const end = (M, y, right) => { let best = -1; for (let i = 0; i < M.X.length; i++) if (M.Y[i] === y && (best < 0 || (right ? M.X[i] > M.X[best] : M.X[i] < M.X[best]))) best = i; return best; };
  const part = (loop, a, b) => { const i = loop.indexOf(a), j = loop.indexOf(b), n = loop.length; return i < 0 || j < 0 ? [] : Array.from({ length: (j - i + n) % n + 1 }, (_, k) => loop[(i + k) % n]); };

  // ---------- вся вещь ----------
  // Возвращает вершины с начальными местами на фигуре, пружины, швы, грани и развёртку для рисунка
  function sew(K, body) {
    if (K.yoke && K.vee) throw Error('Кокетку с вырезом мысом в 3D пока не показываем');
    const { s, q } = K, G = {}, pos = [], uv = [], faces = [], springs = [], seams = [], groups = [], S = stand(body, K), smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    const A = K.A - 1, low = K.yoke ? A : K.T - K.sd, N = K.neck.K - 1;
    function add(key, tex, M, place, flat = i => [M.X[i] / s, M.Y[i] / q]) {
      const base = pos.length / 3, n = M.X.length; for (let i = 0; i < n; i++) { pos.push(...place(M.X[i], M.Y[i], i)); uv.push(M.X[i] / M.W, M.Y[i] / M.T); }
      const link = (a, b, kind) => { const u = flat(a, b), v = flat(b, a); springs.push([base + a, base + b, Math.hypot(u[0] - v[0], u[1] - v[1]), kind]); }, first = faces.length, done = new Set(), side = (a, b) => { const k = Math.min(a, b) * 1e5 + Math.max(a, b); if (!done.has(k)) { done.add(k); link(a, b, 0); } }, ends = new Map();
      const across = (a, b, c) => { const k = Math.min(a, b) * 1e5 + Math.max(a, b); if (ends.has(k)) link(ends.get(k), c, 2); else ends.set(k, c); };
      for (const [a, b, c, d] of M.quad) { side(a, b); side(b, c); side(c, d); side(d, a); link(a, c, 1); link(b, d, 1); faces.push([base + a, base + b, base + c], [base + a, base + c, base + d]); across(a, b, d); across(c, d, b); across(b, c, a); across(d, a, c); }
      for (const [a, b, c] of M.tri) { side(a, b); side(b, c); side(c, a); faces.push([base + a, base + b, base + c]); }
      groups.push({ key, tex, from: first, to: faces.length, base, n }); return G[key] = { M, base, loop: rim(M), v: i => i + base };
    }
    // шов: каждая вершина одного края держится за своё место на другом
    function zip(a, b, sizes) {
      if (a.length < 2 || b.length < 2) return;
      const len = c => { const t = [0]; for (let i = 1; i < c.length; i++) t.push(t[i - 1] + (gap(c[i - 1], c[i]) || 1e-3)); return t.map(v => v / t.at(-1)); }, ta = len(a), tb = sizes ? sizes.map(v => v / sizes.at(-1)) : len(b);
      const pin = (p, tp, r, tr) => p.forEach((v, i) => { let j = 1; while (j < r.length - 1 && tr[j] < tp[i]) j++; const k = Math.max(0, Math.min(1, (tp[i] - tr[j - 1]) / (tr[j] - tr[j - 1] || 1))); if (v !== r[j - 1] && v !== r[j]) seams.push([v, r[j - 1], r[j], k]); }); pin(a, ta, b, tb); pin(b, tb, a, ta);
    }
    const plane = new Map(), gap = (a, b) => { const u = plane.get(a), v = plane.get(b); return u && v && u[2] === v[2] ? Math.hypot(u[0] - v[0], u[1] - v[1]) : 0; };
    const note = (g, i) => { for (let k = 0; k < g.M.X.length; k++) plane.set(g.base + k, [g.M.X[k] / s, g.M.Y[k] / q, i]); };
    const flank = K.W / s / 2, top = K.yoke || K.raglan ? K.T - .5 : K.T - K.sd * .45;
    const torso = (sign, mid) => (x, y) => { // спереди -1, сзади +1; x схемы переда идёт к +x, спинки — к -x
      const c = (x - mid) / s * -sign, z = S.top - (top - y) / q, open = smooth((y - A) / q / 5 + 1), r = S.tube(c / flank, flank * 2), k = Math.min(1, (S.half + 4) / flank);
      return [r[0] * (1 - open) + c * k * open, S.cy + sign * (r[1] * (1 - open) + (S.deep + 1.5) * open), z];
    };
    const cuts = [K.rib, A, low, N, (K.parts.back.K || 1) - 1, K.T], bodyPart = (key, sign, mid) => { const g = add(key, key, mesh(K.parts[key], s, q, cuts), torso(sign, mid)); note(g, key); return g; };
    const c0 = Math.max(K.W, K.H) / 2, back = bodyPart('back', 1, K.parts.back.mid0), fronts = K.open ? [bodyPart('right', -1, K.parts.right.mid0), bodyPart('left', -1, K.parts.left.mid0)] : [bodyPart('front', -1, K.parts.front.mid0)];
    const T = K.yoke ? K.A + 1 : K.T, V = (g, l) => l.map(i => i + g.base);
    // края корпуса: бок, пройма, плечо, горловина. r — правый край на схеме
    function edges(g, sides) {
      const M = g.M, L = g.loop, o = {}, last = K.parts, seg = {}, topR = end(M, T, true), topL = end(M, T, false), SR = K.raglan || K.yoke ? topR : end(M, low, true), SL = K.raglan || K.yoke ? topL : end(M, low, false);
      if (sides.includes('r')) { const U = end(M, A, true); o.sideR = part(L, end(M, 0, true), U); o.holeR = part(L, U, SR); } if (sides.includes('l')) { const U = end(M, A, false); o.sideL = part(L, U, end(M, 0, false)).reverse(); o.holeL = part(L, SL, U).reverse(); }
      return { ...o, topR, topL, SR, SL };
    }
    const top2 = (g, rows) => rows.at(-1).seg.map(([a, b]) => [a, b].map(x => { let v = -1; for (let i = 0; i < g.M.X.length; i++) if (g.M.Y[i] === g.M.T && (v < 0 || Math.abs(g.M.X[i] - x) < Math.abs(g.M.X[v] - x))) v = i; return v; }));
    const bk = edges(back, 'rl'), bt = top2(back, K.parts.back.rows), fr = fronts.map((g, i) => edges(g, K.open ? (i ? 'r' : 'l') : 'rl')), fl = fronts[0], fR = fronts.at(-1), eL = fr[0], eR = fr.at(-1), slope = !(K.raglan || K.yoke); // fl — у правой руки человека (-x)
    zip(V(fR, eR.sideR), V(back, bk.sideL)); zip(V(fl, eL.sideL), V(back, bk.sideR));
    let neck = [], yokeSide = null;
    if (slope) {
      const tl = top2(fl, K.parts[K.open ? 'right' : 'front'].rows), tr = top2(fR, K.parts[K.open ? 'left' : 'front'].rows), nl = tl[0][1], nr = tr.at(-1)[0], bL = bt[0][1], bR = bt.at(-1)[0];
      zip(V(fR, part(fR.loop, eR.SR, nr)), V(back, part(back.loop, bL, bk.SL).reverse())); zip(V(fl, part(fl.loop, nl, eL.SL).reverse()), V(back, part(back.loop, bk.SR, bR)));
      neck = K.open ? [V(fR, part(fR.loop, nr, end(fR.M, N, false))), 'band', V(fl, part(fl.loop, end(fl.M, N, true), nl)), V(back, part(back.loop, bR, bL))] : [V(fl, part(fl.loop, nr, nl)), V(back, part(back.loop, bR, bL))];
    }
    if (K.parts.sleeve) {
      const P = K.parts.sleeve, under = K.up ? K.under : K.L - K.st, out = K.m.shoulders / 2, tip = K.yoke ? K.under + 2 : K.L, far = K.raglan || K.yoke ? K.under + (K.ah) * .8 : K.L, tops = {};
      for (const [key, d] of [['s1', -1], ['s2', 1]]) {
        const M = mesh(P, s, q, [K.under, under, tip]), g = add(key, key, M, (x, y) => { const seg = P.rows[Math.min(P.rows.length - 1, y)].seg[0], w = Math.max(2, seg[1] - seg[0]), a = 2 * Math.PI * (x - (seg[0] + seg[1]) / 2) / w * .98; return S.arm(d, (far - y) / q + (K.raglan || K.yoke ? 0 : out - S.joint), a, w / s / 2 / Math.PI); }); note(g, key);
        const UR = end(M, under, true), UL = end(M, under, false), TR = end(M, M.T, true), TL = end(M, M.T, false); // на левой руке (+x) правая половина схемы лежит сзади, на правой — спереди
        zip(V(g, part(g.loop, end(M, 0, true), UR)), V(g, part(g.loop, UL, end(M, 0, false)).reverse())); const [fg, fe, be] = d > 0 ? [fR, eR.holeR, bk.holeL] : [fl, eL.holeL, bk.holeR];
        if (slope) { const hole = [...V(fg, fe), ...V(back, be).reverse()], cap = V(g, part(g.loop, UR, UL)); zip(hole, d > 0 ? cap.reverse() : cap); }
        else { const right = V(g, part(g.loop, UR, TR)), left = V(g, part(g.loop, TL, UL)).reverse(); zip(V(fg, fe), d > 0 ? left : right); zip(V(back, be), d > 0 ? right : left); }
        tops[key] = V(g, part(g.loop, TR, TL));
      }
      if (K.raglan) { const F = g => V(g, part(g.loop, eR.topR, eL.topL)), b = V(back, part(back.loop, bk.topR, bk.topL)); neck = K.open ? [V(fR, part(fR.loop, eR.topR, end(fR.M, N, false))), 'band', V(fl, part(fl.loop, end(fl.M, N, true), eL.topL)), tops.s1, b, tops.s2] : [F(fl), tops.s1, b, tops.s2]; }
      if (K.yoke) neck = ring(tops);
    }
    // Кокетка: круг от подмышек до горловины. Укороченные ряды сзади не показываем
    function ring(tops) {
      const Y = K.parts.yoke, rows = Y.rows.filter(r => !r.short), H = rows.length, M = { X: [], Y: [], tri: [], quad: [], W: Y.W, T: H, s, q }, m = Math.max(24, Math.round(Y.W / s / CELL)), n = Math.max(3, Math.round(H / q / CELL)), wide = [];
      for (let j = 0; j <= n; j++) { const y = Math.round(H * j / n), [a, b] = rows[Math.min(H - 1, y)].seg[0]; wide.push([b - a, y]); for (let i = 0; i <= m; i++) { M.X.push(Y.W * i / m); M.Y.push(y); } }
      const at = (j, i) => j * (m + 1) + i; for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) M.quad.push([at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i)]);
      const B = K.W - 2 * K.arm, Z = K.c1 - 2 * K.arm, n0 = 2 * B + 2 * Z, from = K.open ? -Math.PI / 2 : Math.PI / 2 - Math.PI * B / n0; // круг начинается у спинки, с разрезом — от середины переда
      const g = add('yoke', 'yoke', M, (x, y, v) => { const i = v % (m + 1), j = Math.floor(v / (m + 1)), t = j / n, R = wide[j][0] / s / 2 / Math.PI, a = from + 2 * Math.PI * i / m; return [R * 1.25 * Math.cos(a), S.cy + R * .8 * Math.sin(a), S.top + 1 - (1 - t) * H / q * .75]; }, (a, b) => { const i = a % (m + 1), j = Math.floor(a / (m + 1)), o = Math.floor(b / (m + 1)); return [i / m * (wide[j][0] + wide[o][0]) / 2 / s, wide[j][1] / q]; });
      if (!K.open) for (let j = 0; j <= n; j++) seams.push([g.base + at(j, 0), g.base + at(j, m), g.base + at(j, m), 0]);
      else yokeSide = [0, m].map(i => Array.from({ length: n + 1 }, (_, j) => g.base + at(j, i)));
      const line = j => Array.from({ length: m + 1 }, (_, i) => g.base + at(j, i)), f = g2 => V(g2, part(g2.loop, end(g2.M, g2.M.T, true), end(g2.M, g2.M.T, false))).reverse(), low2 = line(0), chain = K.open ? [f(fR), tops.s2.slice().reverse(), f(back), tops.s1.slice().reverse(), f(fl)] : [f(back), tops.s1.slice().reverse(), f(fl), tops.s2.slice().reverse()];
      const size = K.open ? [(n0 - (n0 - rows[0].seg[0][1] + rows[0].seg[0][0]) - B - 2 * Z) / 2, Z, B, Z, 0] : [B, Z, B, Z]; if (K.open) size[4] = size[0]; const all = size.reduce((x, y) => x + y); let p = 0; // у каждой детали своя доля круга
      chain.forEach((c, i) => { const a = Math.round(p / all * m), b = Math.round((p + size[i]) / all * m); p += size[i]; for (let v = a; v <= b; v++) plane.set(low2[v], [v * 1.35, 0, 'yoke']); zip(c, low2.slice(a, b + 1)); });
      const up = line(n); up.forEach((v, i) => plane.set(v, [i * wide[n][0] / m / s, 0, 'yoke'])); return K.open ? [up.reverse(), 'band'] : [up.slice(0, m).reverse()];
    }
    // Планки, горловина и край проймы: полоски резинки, поднятые по краю
    const plain = (w, h, place, key, flat) => { const m = Math.max(1, Math.round(w / CELL)), n = Math.max(2, Math.round(h / CELL)), M = { X: [], Y: [], tri: [], quad: [], W: w * s, T: h * q, s, q }; for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) { M.X.push(M.W * i / m); M.Y.push(M.T * j / n); } for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) M.quad.push([j * (m + 1) + i, j * (m + 1) + i + 1, (j + 1) * (m + 1) + i + 1, (j + 1) * (m + 1) + i]); const g = add(key, 'rib', M, place, flat && ((a, b) => flat(M, a, b))); note(g, key); return [g, m, n]; };
    if (K.open) {
      const w = K.gap / s, tor = torso(-1, 0), low = K.yoke ? T : N, total = low + (K.yoke ? K.parts.yoke.rows.filter(r => !r.short).length : 0);
      const [g, m, n] = plain(w, total / q, (x, y) => tor(x - w * s / 2, y), 'band'), col = i => Array.from({ length: n + 1 }, (_, j) => g.base + j * (m + 1) + i), inner = (f, right) => { const a = end(f.M, 0, right), b = end(f.M, low, right); return V(f, right ? part(f.loop, a, b) : part(f.loop, b, a).reverse()); };
      const more = i => yokeSide ? yokeSide[i].slice(1) : []; more(0).concat(more(1)).forEach((v, i) => plane.delete(v)); for (const [i, c] of [[0, [...inner(fl, true), ...more(1)]], [m, [...inner(fR, false), ...more(0)]]]) { const y = v => { for (const g of Object.values(G)) if (v >= g.base && v < g.base + g.M.X.length) return g.M.Y[v - g.base] + (g === G.yoke ? low : 0); }; zip(col(i), c, c.map(v => y(v) + .001)); } neck = neck.map(c => c === 'band' ? Array.from({ length: m + 1 }, (_, i) => g.base + n * (m + 1) + m - i) : c);
    }
    const around = (chain, pick, h, key, away) => { // кольцо резинки; петли равномерно по краю
      const w = pick / s, m = Math.max(12, Math.round(w / CELL)), c = chain.filter((v, i) => i === 0 || v !== chain[i - 1]), P = v => pos.slice(3 * v, 3 * v + 3), mid = [0, 1, 2].map(k => c.reduce((t, v) => t + pos[3 * v + k], 0) / c.length), len = [0]; c.forEach((v, i) => { if (i) len.push(len[i - 1] + (gap(c[i - 1], v) || .3)); }); len.push(len.at(-1) + .3); const C = [...c, c[0]], spot = t => { const L = t * len.at(-1); let j = 1; while (j < C.length - 1 && len[j] < L) j++; const k = (L - len[j - 1]) / (len[j] - len[j - 1] || 1), a = P(C[j - 1]), b = P(C[j]); return a.map((v, i) => v + k * (b[i] - v)); };
      const mm = Math.max(1, Math.round(w / CELL)), [g, m2, n] = plain(w, h, (x, y, v) => { const p = spot((v % (mm + 1)) / mm), t = y / q; return away(p, mid, t); }, key, (M, a, b) => [M.X[a] / s * (M.Y[a] || M.Y[b] ? PULL : 1), M.Y[a] / q]), line = Array.from({ length: m2 + 1 }, (_, i) => g.base + i);
      line.forEach((v, i) => plane.set(v, [w * i / m2, 0, key])); zip(line, C, len); for (let j = 0; j <= n; j++) seams.push([g.base + j * (m2 + 1), g.base + j * (m2 + 1) + m2, g.base + j * (m2 + 1) + m2, 0]);
    };
    const tall = K.open && K.vee ? K.m.band : K.collar; // у полочек с мысом планка идёт вокруг шеи
    if (tall > 0) around(neck.flat().reverse(), K.open && K.vee ? K.rim + 2 * Math.round(K.neck.nd * .75) + K.gap : K.pick, tall, 'collar', (p, m, t) => { const d = Math.hypot(p[0] - m[0], p[1] - m[1]) || 1, k = Math.max(.55, 1 - t * .35 / d * 2); return [m[0] + (p[0] - m[0]) * k, m[1] + (p[1] - m[1]) * k, p[2] + t * .7]; });
    return { pos: Float32Array.from(pos), uv: Float32Array.from(uv), faces: Uint32Array.from(faces.flat()), springs, seams, groups, G, K };
  }

  // ---------- где на фигуре что находится ----------
  function stand(b, K) {
    const V = b.V, p = k => [0, 1, 2].map(c => V[3 * b.point[k] + c]), nape = p('nape'), sh = p('shoulder'), el = p('elbow'), wr = p('wrist'), top = nape[2] - 1; let half = 0, front = 1e9, rear = -1e9;
    for (let i = 0; i < b.n; i++) { const z = V[3 * i + 2]; if (b.arm[i] < 90 && z < sh[2] - 14 && z > sh[2] - 30) { half = Math.max(half, Math.abs(V[3 * i])); front = Math.min(front, V[3 * i + 1]); rear = Math.max(rear, V[3 * i + 1]); } }
    const cy = (front + rear) / 2, deep = (rear - front) / 2; let ax = half + 1.5, bx = deep + 1.5;
    // ось руки: середины кусков руки от плеча к запястью
    const bins = [], dir = [0, 1, 2].map(c => wr[c] - sh[c]), L = Math.hypot(...dir), u = dir.map(v => v / L); for (let i = 0; i < b.n; i++) if (b.arm[i] > 200 && V[3 * i] > 0) { const t = u.reduce((s, v, c) => s + v * (V[3 * i + c] - sh[c]), 0), k = Math.floor(t / 4); if (t >= 4 && t < L + 1) { const o = bins[k] ||= [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]; for (let c = 0; c < 3; c++) { o[0][c] = Math.min(o[0][c], V[3 * i + c]); o[1][c] = Math.max(o[1][c], V[3 * i + c]); } } }
    const axis = bins.filter(Boolean).map(([lo, hi]) => lo.map((v, c) => (v + hi[c]) / 2)), sect = []; axis.forEach((a, i) => sect.push(i ? sect[i - 1] + Math.hypot(...a.map((v, c) => v - axis[i - 1][c])) : 0));
    function arm(side, t, ang, r) { // t — см от плечевого сустава вниз по руке
      t -= 6; let j = 1; while (j < axis.length - 1 && sect[j] < t) j++; const a = axis[j - 1], c = axis[j], k = (t - sect[j - 1]) / (sect[j] - sect[j - 1]), o = a.map((v, i) => v + k * (c[i] - v)), d0 = c.map((v, i) => v - a[i]), l = Math.hypot(...d0), d = d0.map(v => v / l); if (t < 0) { o[0] = axis[0][0] + t * .75; o[1] = axis[0][1]; o[2] = axis[0][2] - t * .55; }
      let up = [-d[0] * d[2], -d[1] * d[2], 1 - d[2] * d[2]]; const m = Math.hypot(...up); up = up.map(v => v / m); const R = Math.max(r * 1.12, 4.6 - 1.4 * Math.max(0, Math.min(1, t / sect.at(-1)))), rear = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], g = rear[1] > 0 ? 1 : -1;
      const q = o.map((v, i) => v + R * (Math.cos(ang) * up[i] + Math.sin(ang) * g * side * rear[i])); return [side * q[0], q[1], q[2]];
    }
    const memo = {}; function tube(u, wide) { // место на овале вокруг корпуса: u от -1 до 1 поперёк детали
      const o = memo[wide] ||= (() => { const per = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); let b = bx, a = ax; const want = 2 * wide; if (per(a, b) < want) { while (per(a, b) < want) { b += .1; if (b > a) a += .1; } } const n = 200, len = [0], pt = i => [-a * Math.cos(Math.PI * i / n), b * Math.sin(Math.PI * i / n)]; for (let i = 1; i <= n; i++) { const P = pt(i - 1), Q = pt(i); len.push(len[i - 1] + Math.hypot(P[0] - Q[0], P[1] - Q[1])); } return { len, pt, n }; })();
      const L = Math.max(0, Math.min(1, (u + 1) / 2)) * o.len[o.n]; let i = 1; while (i < o.n && o.len[i] < L) i++; const k = (L - o.len[i - 1]) / (o.len[i] - o.len[i - 1]), A = o.pt(i - 1), B = o.pt(i); return [A[0] + k * (B[0] - A[0]), A[1] + k * (B[1] - A[1])];
    }
    return { top, half, deep, cy, tube, arm, joint: Math.hypot(sh[0], 0) - 1, sh };
  }

  // ---------- ткань ----------
  function drape(D, body, { thick = .45 } = {}) {
    const P = D.pos, n = P.length / 3, old = new Float32Array(P), V = body.V, Fb = body.F, nb = body.n, N = new Float32Array(nb * 3), near = new Int32Array(n).fill(-1), sub = 8, dt = 1 / 60 / sub; let frame = 0;
    for (let i = 0; i < Fb.length; i += 3) { const [a, b, c] = [3 * Fb[i], 3 * Fb[i + 1], 3 * Fb[i + 2]], u = [V[b] - V[a], V[b + 1] - V[a + 1], V[b + 2] - V[a + 2]], w = [V[c] - V[a], V[c + 1] - V[a + 1], V[c + 2] - V[a + 2]], m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v + k] += m[k]; }
    for (let i = 0; i < nb; i++) { const l = Math.hypot(N[3 * i], N[3 * i + 1], N[3 * i + 2]) || 1; for (let k = 0; k < 3; k++) N[3 * i + k] /= l; }
    // ближайшая точка тела: ячейки по 4 см
    const C = 4, cells = new Map(), key = (x, y, z) => (x + 60) * 40000 + (y + 60) * 200 + z; for (let i = 0; i < nb; i++) { const k = key(Math.floor(V[3 * i] / C), Math.floor(V[3 * i + 1] / C), Math.floor(V[3 * i + 2] / C)); (cells.get(k) || cells.set(k, []).get(k)).push(i); }
    const seek = () => { for (let i = 0; i < n; i++) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], cx = Math.floor(x / C), cy = Math.floor(y / C), cz = Math.floor(z / C); let best = -1, d = 64; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const l = cells.get(key(cx + a, cy + b, cz + c)); if (l) for (const j of l) { const e = (V[3 * j] - x) ** 2 + (V[3 * j + 1] - y) ** 2 + (V[3 * j + 2] - z) ** 2; if (e < d) { d = e; best = j; } } } near[i] = best; } };
    const spr = D.springs, m = spr.length, I = new Int32Array(m), J = new Int32Array(m), R = new Float32Array(m), S1 = new Float32Array(m), S2 = new Float32Array(m); spr.forEach(([a, b, r, k], i) => { I[i] = a; J[i] = b; R[i] = r; S1[i] = [.95, .35, .08][k]; S2[i] = [.6, .15, .3][k]; }); // тянется слабо, сжимается легче, мелкие складки распрямляются: вязаное полотно толстое
    const sm = D.seams, sA = Int32Array.from(sm, v => v[0]), sB = Int32Array.from(sm, v => v[1]), sC = Int32Array.from(sm, v => v[2]), sK = Float32Array.from(sm, v => v[3]);
    // Тяжесть вдвое слабее настоящей: столько же повторов держат длины схемы в пределах 1-3%, иначе полотно тянется под своим весом
    function step(count = 1) {
      for (; count--; frame++) {
        if (frame % 4 === 0) seek(); const g = 450 * Math.min(1, frame / 50) * dt * dt, keep = frame < 60 ? .9 : .985, pull = frame < 40 ? .15 : .5, most = .12 + frame * .01;
        for (let t = 0; t < sub; t++) {
          for (let i = 0; i < 3 * n; i++) { const v = Math.max(-.6, Math.min(.6, (P[i] - old[i]) * keep)); old[i] = P[i]; P[i] += v - (i % 3 === 2 ? g : 0); }
          for (let i = 0; i < m; i++) { const a = 3 * I[i], b = 3 * J[i], x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, d = l - R[i], k = (d > 0 ? S1[i] : S2[i]) * .5 * d / l; P[a] += k * x; P[a + 1] += k * y; P[a + 2] += k * z; P[b] -= k * x; P[b + 1] -= k * y; P[b + 2] -= k * z; }
          for (let i = 0; i < sA.length; i++) { const a = 3 * sA[i], b = 3 * sB[i], c = 3 * sC[i], k = sK[i], w = 1 + k * k + (1 - k) * (1 - k); let x = P[b] * (1 - k) + P[c] * k - P[a], y = P[b + 1] * (1 - k) + P[c + 1] * k - P[a + 1], z = P[b + 2] * (1 - k) + P[c + 2] * k - P[a + 2]; const l = Math.sqrt(x * x + y * y + z * z), q = Math.min(pull * 1.6, most / (l || 1)) / w; x *= q; y *= q; z *= q; P[a] += x; P[a + 1] += y; P[a + 2] += z; P[b] -= x * (1 - k); P[b + 1] -= y * (1 - k); P[b + 2] -= z * (1 - k); P[c] -= x * k; P[c + 1] -= y * k; P[c + 2] -= z * k; }
          for (let i = 0; i < n; i++) { const j = 3 * near[i]; if (j < 0) continue; const p = 3 * i, x = P[p] - V[j], y = P[p + 1] - V[j + 1], z = P[p + 2] - V[j + 2], d = x * N[j] + y * N[j + 1] + z * N[j + 2] - thick; if (d >= 0) continue; const push = Math.min(-d, .5); for (let k = 0; k < 3; k++) { P[p + k] += push * N[j + k]; } const f = .35; let vx = P[p] - old[p], vy = P[p + 1] - old[p + 1], vz = P[p + 2] - old[p + 2]; const vn = vx * N[j] + vy * N[j + 1] + vz * N[j + 2]; vx -= vn * N[j]; vy -= vn * N[j + 1]; vz -= vn * N[j + 2]; P[p] -= f * vx; P[p + 1] -= f * vy; P[p + 2] -= f * vz; if (push === -d) for (let k = 0; k < 3; k++) old[p + k] += vn * N[j + k]; }
        }
      }
      return frame;
    }
    // что вышло: длины против схемы, разошедшиеся швы, тело сквозь ткань
    function check() {
      seek(); const r = []; for (let i = 0; i < m; i++) if (spr[i][3] === 0) { const a = 3 * I[i], b = 3 * J[i]; r.push(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]) / R[i]); } r.sort((a, b) => a - b); const at = q => +r[Math.floor((r.length - 1) * q)].toFixed(3), gaps = sm.map((v, i) => { const a = 3 * sA[i], b = 3 * sB[i], c = 3 * sC[i], k = sK[i]; return Math.hypot(...[0, 1, 2].map(o => P[b + o] * (1 - k) + P[c + o] * k - P[a + o])); }).sort((a, b) => a - b); let inside = 0; for (let i = 0; i < n; i++) if (near[i] >= 0) { const j = 3 * near[i]; if ((P[3 * i] - V[j]) * N[j] + (P[3 * i + 1] - V[j + 1]) * N[j + 1] + (P[3 * i + 2] - V[j + 2]) * N[j + 2] < -.3) inside++; }
      return { stretch: [at(.05), at(.5), at(.95), at(1)], seam: [+gaps[gaps.length >> 1].toFixed(2), +gaps[Math.floor(gaps.length * .99)].toFixed(2)], inside, n };
    }
    // для показа: сетка чуть сглажена, края и швы на месте
    const deg = new Float32Array(n), sum = new Float32Array(3 * n), out = new Float32Array(3 * n);
    function smooth(times = 8) {
      out.set(P); for (; times--;) { const by = times % 2 ? .5 : -.52; // шаг туда и чуть больше обратно: складки гладкие, размер прежний
        deg.fill(0); sum.fill(0); const add = (a, b, w) => { deg[a] += w; for (let k = 0; k < 3; k++) sum[3 * a + k] += w * out[3 * b + k]; }; for (let i = 0; i < m; i++) if (spr[i][3] === 0) { add(I[i], J[i], 1); add(J[i], I[i], 1); } for (let i = 0; i < sA.length; i++) { const w = 2, k = sK[i]; add(sA[i], sB[i], w * (1 - k)); add(sA[i], sC[i], w * k); add(sB[i], sA[i], w * (1 - k)); add(sC[i], sA[i], w * k); }
        for (let i = 0; i < n; i++) if (deg[i]) for (let k = 0; k < 3; k++) out[3 * i + k] += by * (sum[3 * i + k] / deg[i] - out[3 * i + k]);
        for (let i = 0; i < n; i++) { const j = 3 * near[i]; if (j < 0) continue; const d = (out[3 * i] - V[j]) * N[j] + (out[3 * i + 1] - V[j + 1]) * N[j + 1] + (out[3 * i + 2] - V[j + 2]) * N[j + 2] - thick * .7; if (d < 0 && d > -1) for (let k = 0; k < 3; k++) out[3 * i + k] -= d * N[j + k]; } }
      for (let t = 0; t < 10; t++) for (let i = 0; i < sA.length; i++) { const a = 3 * sA[i], b = 3 * sB[i], c = 3 * sC[i], k = sK[i], w = 1 + k * k + (1 - k) * (1 - k); for (let o = 0; o < 3; o++) { const d = (out[b + o] * (1 - k) + out[c + o] * k - out[a + o]) / w; out[a + o] += d; out[b + o] -= d * (1 - k); out[c + o] -= d * k; } }
      return out;
    }
    return { step, check, smooth, get frame() { return frame; } };
  }
  root.Wear = { sew, drape, stand, mesh, rim };
  if (typeof module !== 'undefined') module.exports = root.Wear;
})(typeof window !== 'undefined' ? window : globalThis);
