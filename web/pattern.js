// Расчёт выкройки: размеры в сантиметрах и плотность → детали по рядам.
// Каждый ряд хранит действия d: [вид, петель, сторона]; текст и проверка строятся из них.
(function (root) {
  const odd = x => { const n = Math.round(x); return n % 2 ? n : n + (x >= n ? 1 : -1); };
  const even = x => 2 * Math.round(x / 2);
  const sum = r => r.seg.reduce((a, [x, y]) => a + y - x, 0);

  // n событий равномерно по нечётным (лицевым) рядам от from до to включительно
  function spread(n, from, to) {
    const a = from % 2 ? from : from + 1, slots = Math.floor((to - a) / 2) + 1;
    if (n > slots) return null;
    return Array.from({ length: n }, (_, i) => a + 2 * Math.floor((i + 0.5) * slots / n));
  }

  function calc(m) {
    const s = m.gs / 10, q = m.gr / 10, err = [], warn = [];
    const W = odd(m.chest * s), H = odd(m.hem * s), T = even(m.length * q), rib = Math.max(2, even(m.rib * q));
    const NK = Math.min(odd(m.neck * s), W - 10), sd = Math.max(0, even(m.slope * q)), ah = even(m.armhole * q);
    const arm = Math.max(0, Math.round((m.chest - m.shoulders) / 2 * s));
    const sh = (W - 2 * arm - NK) / 2, A = T - sd - ah + 1;
    if (sh < 4) err.push('Плечо выходит уже 4 петель: проверьте ширину, плечи и горловину');
    if (A < rib + 5) err.push('Пройма начинается слишком низко: проверьте длину и глубину проймы');
    if (ah < 6) err.push('Пройма слишком мелкая');
    const diff = (W - H) / 2, side = spread(Math.abs(diff), rib + 1, A - 2);
    if (!side) err.push('Низ и грудь слишком разные: прибавки не помещаются');
    if (arm / s > 7) warn.push('Плечи намного уже груди. Здесь прямая пройма с подрезом, настоящий втачной рукав программа пока не считает');

    function body(depth) {
      const nd = Math.max(sd + 2, Math.max(4, even(depth * q))), K = T - nd + 1, steps = sd / 2 + 1;
      let mid = Math.max(3, odd(NK * 0.45)), dec = (NK - mid) / 2;
      const room = Math.floor((nd - 1) / 2); // убавки через ряд, выше горловина идёт прямо
      if (dec > room) { dec = room; mid = NK - 2 * dec; }
      const part = Array.from({ length: steps }, (_, i) => Math.floor(sh * (i + 1) / steps) - Math.floor(sh * i / steps));
      const rows = [], off = Math.max(0, -diff), inc = new Set(side || []);
      let lo = off + Math.max(0, diff), hi = lo + H, a, b;
      const C = Math.max(W, H) / 2; // середина детали: горловина строится от неё, даже если начинается ниже проймы
      if (diff < 0) { lo = 0; hi = H; }
      for (let r = 1; r <= T; r++) {
        const d = [];
        if (inc.has(r)) { if (diff > 0) { lo--; hi++; d.push(['inc', 1, 'both']); } else { lo++; hi--; d.push(['dec', 1, 'both']); } }
        if (r === A) { if (arm) { hi -= arm; d.push(['off', arm, 'right', r > K]); } else d.push(['mark', 0, '']); }
        if (r === A + 1 && arm) { lo += arm; d.push(['off', arm, 'left', r > K]); }
        if (r === K) { a = C - mid / 2; b = a + mid; d.push(['split', mid, hi - b, a - lo]); }
        if (r > K && (r - K) % 2 === 0 && (r - K) / 2 <= dec) { a--; b++; d.push(['neck', 1, 'both']); }
        if (r > T - sd) { // скос плеча: правый край в лицевых рядах, левый в изнаночных
          const i = Math.floor((r - (T - sd) - 1) / 2);
          if (r % 2) hi -= part[i]; else lo += part[i];
          d.push(['off', part[i], r % 2 ? 'right' : 'left', true]);
        }
        rows.push({ seg: r >= K ? [[lo, a], [b, hi]] : [[lo, hi]], d, rib: r <= rib });
      }
      return { rows, W: Math.max(W, H), mid, dec, nd, last: part[steps - 1], cast: H };
    }

    const c0 = odd(2 * m.cuff * s), c1 = odd(2 * ah / q * s), L = even(m.sleeve * q), st = even(arm / s * q);
    const e = (c1 - c0) / 2, sRib = Math.min(rib, Math.max(2, even(L * 0.2))), at = spread(Math.abs(e), sRib + 1, L - st - 1);
    if (!at) err.push('Рукав слишком короткий: прибавки не помещаются');
    const set = new Set(at || []), sl = [], SW = Math.max(c0, c1);
    let lo = (SW - c0) / 2, hi = lo + c0;
    for (let r = 1; r <= L; r++) {
      const d = [];
      if (set.has(r)) { if (e > 0) { lo--; hi++; d.push(['inc', 1, 'both']); } else { lo++; hi--; d.push(['dec', 1, 'both']); } }
      sl.push({ seg: [[lo, hi]], d, rib: r <= sRib });
    }
    const F = body(m.neck_depth), B = body(Math.min(m.neck_back, m.neck_depth));
    const pick = even(F.mid + B.mid + 2 * Math.round(F.nd * .75) + 2 * Math.round(B.nd * .75));
    return { s, q, W, H, T, rib, NK, sd, ah, A, arm, sh, c0, c1, L, st, err, warn, pick,
      parts: { front: F, back: B, sleeve: { rows: sl, W: SW, cast: c0, last: c1 } } };
  }

  const pl = (n, a = 'петлю', b = 'петли', c = 'петель') => { const m = n % 100, k = n % 10; return m > 10 && m < 15 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
  // how: 'knit' спицы, 'hook' крючок столбиками без накида
  function say(d, how) {
    const [t, n, w, v] = d, hook = how === 'hook';
    if (t === 'inc') return hook ? 'прибавить по 1 столбику с обеих сторон' : 'прибавить по 1 петле с обеих сторон';
    if (t === 'dec') return hook ? 'убавить по 1 столбику с обеих сторон' : 'убавить по 1 петле с обеих сторон';
    if (t === 'mark') return 'отметить края маркерами: отсюда пришивается рукав';
    if (t === 'split') return `провязать ${w}, ${hook ? 'пропустить' : 'закрыть'} ${n} средних, провязать ${v}; дальше стороны вязать отдельно`;
    if (t === 'neck') return `убавить по 1 ${hook ? 'столбику' : 'петле'} у горловины на каждой стороне`;
    const what = hook ? `пройти ${n} ${pl(n, 'соединительный столбик', 'соединительных столбика', 'соединительных столбиков')}` : `закрыть ${n} ${pl(n)}`;
    return (v ? (w === 'right' ? 'правая сторона схемы: ' : 'левая сторона схемы: ') : '') + what + ' в начале ряда';
  }
  function rowText(P, i, how) {
    const r = P.rows[i], hook = how === 'hook';
    if (!i) return hook ? `цепочка ${P.cast + 1}, провязать ${P.cast} ${pl(P.cast, 'столбик', 'столбика', 'столбиков')} без накида` : `набрать ${P.cast} ${pl(P.cast)}, резинка 1×1`;
    const base = hook ? 'столбики без накида' : r.rib ? 'резинка 1×1' : i % 2 ? 'изнаночные' : 'лицевые';
    return r.d.length ? r.d.map(d => say(d, how)).join('; ') + (r.d.some(d => d[0] === 'split') ? '' : '; ' + base) : base;
  }

  // Независимая проверка: петли ряда = петли прошлого + записанные действия, края не прыгают
  function check(c) {
    const bad = [];
    for (const id of ['front', 'back', 'sleeve']) {
      const P = c.parts[id];
      let n = P.cast;
      P.rows.forEach((r, i) => {
        for (const [t, k] of r.d) n += t === 'inc' ? 2 : t === 'dec' ? -2 : t === 'neck' ? -2 : t === 'mark' ? 0 : -k;
        if (sum(r) !== n) bad.push([id, i + 1, sum(r), n]);
        if (r.seg.some(([a, b]) => b - a < 1 || a < 0 || b > P.W)) bad.push([id, i + 1, 'край']);
        const p = P.rows[i - 1];
        if (p && !r.d.length && JSON.stringify(p.seg) !== JSON.stringify(r.seg)) bad.push([id, i + 1, 'край без действия']);
      });
      const end = P.rows.at(-1);
      if (id === 'sleeve' ? sum(end) !== P.last : end.seg.some(([a, b]) => b - a !== P.last)) bad.push([id, 'конец', JSON.stringify(end.seg), P.last]);
    }
    const f = c.parts.front, b = c.parts.back;
    if (f.mid + 2 * f.dec !== b.mid + 2 * b.dec) bad.push(['горловина', f.mid + 2 * f.dec, b.mid + 2 * b.dec]);
    return bad;
  }

  // Размеры, которые получатся, если связать по схеме (петли и ряды обратно в сантиметры)
  function back(c) {
    const { s, q } = c, f = c.parts.front, b = c.parts.back;
    return { length: c.T / q, chest: c.W / s, hem: c.H / s, shoulders: (c.W - 2 * c.arm) / s, neck: c.NK / s, neck_depth: f.nd / q, neck_back: b.nd / q,
      slope: c.sd / q, armhole: c.ah / q, sleeve: c.L / q, cuff: c.c0 / s / 2 };
  }
  const api = { calc, check, back, rowText, sum, pl };
  if (typeof module !== 'undefined') module.exports = api; else root.Pattern = api;
})(globalThis);
