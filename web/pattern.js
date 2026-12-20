// Расчёт выкройки: размеры в сантиметрах и плотность → детали по рядам.
// Каждый ряд хранит отрезки петель seg и действия d: [вид, петель, ...]. Текст и проверка строятся из действий.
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
  // то же, но если лицевых рядов не хватило, остаток идёт в изнаночные
  function dense(n, from, to) {
    const one = spread(n, from, to);
    if (one) return one;
    const a = from % 2 ? from : from + 1, slots = Math.max(0, Math.floor((to - a) / 2) + 1), rest = spread(n - slots, a, to - 1);
    return rest && [...Array.from({ length: slots }, (_, i) => a + 2 * i), ...rest.map(r => r + 1)].sort((x, y) => x - y);
  }

  function calc(m) {
    const s = m.gs / 10, q = m.gr / 10, err = [], warn = [], yoke = m.cut === 'yoke', raglan = m.cut === 'raglan', top0 = raglan || yoke, bare = m.cut === 'none', setin = m.cut === 'setin' || bare, open = m.front === 'open', vee = m.neckline === 'v';
    const W = odd(m.chest * s), H = odd(m.hem * s), T = even(m.length * q), rib = Math.max(2, even(m.rib * q));
    let NK = Math.min(odd(m.neck * s), W - 10);
    const sd = top0 ? 0 : Math.max(0, even(m.slope * q)), ah = even((top0 ? m.armhole + m.slope : m.armhole) * q);
    // подрез под мышкой: в реглане и кокетке 5% ширины, как в опубликованных схемах, в прямой пройме всё, что шире плеч
    const arm = top0 ? Math.max(2, Math.round(.05 * W)) : Math.max(0, Math.round((m.chest - m.shoulders) / 2 * s));
    // реглан: верх рукава занимает часть горловины
    // столько, чтобы у рукава и корпуса было поровну убавок: тогда скосы одной длины и шов не тянет
    const t = raglan ? odd(Math.max(1.5 * s, 3, Math.min(m.neck * .45 * s, (2 * m.upper * s - W + m.neck * s) / 2))) : 0, B = raglan ? odd((m.neck - t / s) * s) : 0;
    if (raglan) NK = B + t;
    const sh = top0 ? 0 : (W - 2 * arm - NK) / 2, A = T - sd - ah + 1, gap = open ? odd(m.band * s) : 0;
    if (!top0 && sh < 4) err.push('Плечо выходит уже 4 петель: проверьте ширину, плечи и горловину');
    if (A < rib + 5) err.push('Пройма начинается слишком низко: проверьте длину и глубину проймы');
    if (ah < 6) err.push('Пройма слишком мелкая');
    const diff = (W - H) / 2, side = spread(Math.abs(diff), rib + 1, A - 2);
    if (!side) err.push('Низ и грудь слишком разные: прибавки не помещаются');
    if (setin && arm < 4) err.push('Для такой проймы плечи должны быть уже груди хотя бы на 4 петли с каждой стороны');
    if (!top0 && !setin && arm / s > 7) warn.push('Плечи намного уже груди. Прямая пройма выйдет с глубоким подрезом, попробуйте реглан или втачной рукав');
    const nr = (W - 2 * arm - B) / 2, rag = raglan ? nr >= 0 && dense(nr, A + 2, T) : [];
    if (raglan && !rag) err.push('Реглан слишком короткий для такой ширины: увеличьте глубину проймы');

    // втачной рукав: половину подреза закрыть сразу, остальное убавить через ряд
    const u0 = setin ? Math.max(2, Math.round(arm * .5)) : arm, hole = setin ? spread(arm - u0, A + 2, Math.min(T - sd - 2, A + 1 + 2 * (arm - u0))) : [];
    if (!hole) err.push('Пройма слишком мелкая для такого подреза');
    const inc = new Set(side || []), incN = diff > 0 ? 1 : -1, ragSet = new Set(rag || []), holeSet = new Set(hole || []), off = Math.max(0, -diff), C = Math.max(W, H) / 2;
    const steps = sd / 2 + 1, part = Array.from({ length: steps }, (_, i) => Math.floor(sh * (i + 1) / steps) - Math.floor(sh * i / steps));
    const open0 = raglan ? B - 2 : NK; // ширина выреза переда; у реглана по краям остаётся по петле

    // Как меняются края корпуса в ряду r: [левый, правый], плюс — шире
    function edges(r) {
      const d = [], e = [0, 0];
      if (inc.has(r)) { e[0] += incN; e[1] += incN; d.push(incN > 0 ? 'inc' : 'dec'); }
      if (r === A) { if (arm) e[1] -= u0; d.push(arm ? 'right' : 'mark'); }
      if (r === A + 1 && arm) { e[0] -= u0; d.push('left'); }
      if (ragSet.has(r)) { e[0]--; e[1]--; d.push('rag'); }
      if (holeSet.has(r)) { e[0]--; e[1]--; d.push('hole'); }
      if (r > T - sd) { const p = part[Math.floor((r - (T - sd) - 1) / 2)]; if (r % 2) { e[1] -= p; d.push('right'); } else { e[0] -= p; d.push('left'); } }
      return [d, e];
    }
    // Вырез: первый ряд, сколько закрыть в середине и в каких рядах убавлять
    function neckline(depth, v, nw) {
      const nd = Math.max(sd + 2, Math.max(4, even(depth * q))), K = T - nd + 1, least = open && v !== null ? gap : 1;
      if (v) { const mid = least, dec = (nw - mid) / 2, at = dec >= 0 && dense(dec, K + 2, T); return { nd, K, mid, dec, at: at || [], bad: !at || K < rib + 3 }; }
      let mid = Math.max(3, least, odd(nw * 0.45)), dec = (nw - mid) / 2;
      const room = Math.floor((nd - 1) / 2); // убавки через ряд, выше горловина идёт прямо
      if (dec > room) { dec = room; mid = nw - 2 * dec; }
      return { nd, K, mid, dec, at: Array.from({ length: dec }, (_, i) => K + 2 + 2 * i), bad: dec < 0 || K < rib + 3 };
    }

    function whole(N) { // цельная деталь; N = null у спинки реглана
      const rows = [], at = new Set(N ? N.at : []);
      let lo = off + Math.max(0, diff), hi = lo + H, a, b;
      if (diff < 0) { lo = 0; hi = H; }
      for (let r = 1; r <= T; r++) {
        const [kinds, e] = edges(r), d = [], cut = N && r > N.K; lo -= e[0]; hi += e[1];
        for (const k of kinds) d.push(k === 'right' ? ['off', -e[1], 'right', cut] : k === 'left' ? ['off', -e[0], 'left', cut] : k === 'mark' ? ['mark', 0] : [k, 1]);
        if (N && r === N.K) { a = C - N.mid / 2; b = a + N.mid; d.push(['split', N.mid, hi - b, a - lo]); }
        if (at.has(r)) { a--; b++; d.push(['neck', 1]); }
        rows.push({ seg: N && r >= N.K ? [[lo, a], [b, hi]] : [[lo, hi]], d, rib: r <= rib });
      }
      return { rows, W: Math.max(W, H), mid0: C, cast: H, last: raglan ? (N ? 1 : B) : part[steps - 1], ...(N || { mid: B, dec: 0, nd: 0 }) };
    }

    function half(N, right) { // полочка: right — половина справа на схеме
      const rows = [], at = new Set(N.at), x0 = right ? C + gap / 2 : 0, bind = (N.mid - gap) / 2, when = right ? N.K + 1 : N.K, w = right ? 1 : 0;
      let out = (right ? C + H / 2 : C - H / 2), inner = right ? C + gap / 2 : C - gap / 2;
      for (let r = 1; r <= T; r++) {
        const [kinds, e] = edges(r), d = [], g = right ? 1 : -1;
        for (const k of kinds) {
          if (k === 'left' || k === 'right') { if ((k === 'right') === right) { out += g * e[w]; d.push(['off', -e[w], 'side']); } }
          else if (k === 'mark') d.push(['mark', 0]);
          else { out += g * (k === 'inc' ? 1 : -1); d.push([k + '1', 1]); }
        }
        if (r === when && bind) { inner += g * bind; d.push(['off', bind, 'neck']); } else if (r === N.K && vee) d.push(['mark', 0, 'v']);
        if (at.has(r)) { inner += g; d.push(['neck1', 1]); }
        rows.push({ seg: [right ? [inner - x0, out - x0] : [out, inner]], d, rib: r <= rib });
      }
      const cast = (H - gap) / 2;
      return { rows, W: (Math.max(W, H) - gap) / 2, mid0: C - x0, cast, last: raglan ? 1 : part[steps - 1], ...N };
    }

    // рукав снизу вверх; у реглана сверху клин в столько же рядов, сколько у корпуса
    const c0 = odd(2 * m.cuff * s), cf = m.puff > m.cuff * 1.15 ? odd(2 * m.puff * s) : c0, top = top0 ? Math.hypot((m.shoulders - m.neck) / 2, m.slope) : 0;
    let c1 = top0 && !raglan ? Math.max(odd(2 * m.upper * s), 2 * arm + 5) : raglan ? Math.max(odd(2 * m.upper * s), 2 * arm + t) : setin ? odd(2 * m.upper * s) : odd(2 * ah / q * s);
    const L = even((m.sleeve + top) * q), bow = setin && !bare && !err.length ? fitCap() : null, up = top0 ? ah : bow ? bow.h : 0;
    const under = L - up, st = top0 || setin ? 0 : even(arm / s * q);
    const e = (c1 - cf) / 2, sRib = Math.min(rib, Math.max(2, even(under * 0.2))), at = under > 6 && spread(Math.abs(e), sRib + (cf > c0 ? 3 : 1), under - st - 1);
    if (!at && !bare) err.push('Рукав слишком короткий: прибавки не помещаются');
    const cap = raglan ? dense((c1 - 2 * arm - t) / 2, under + 3, L) : [];
    if (!cap) err.push('Рукав сверху слишком широкий для такого реглана');
    if (raglan && cap && rag) { const slant = n => (ah - n) / q + n * Math.hypot(1 / q, 1 / s), d = Math.abs(slant(rag.length) - slant(cap.length)); if (d > 2) warn.push(`Скосы реглана у рукава и корпуса разной длины, на ${d.toFixed(1).replace('.', ',')} см. Рукав узкий для такой ширины: проверьте её или выберите прямой рукав`); }

    // Окат: подрез как у корпуса, выше колокол; высота подбирается так, чтобы край совпал с проймой по длине
    // Если с заданной шириной рукава не выходит, берём ближайшую подходящую
    function fitCap() {
      const ask = c1; let best = null;
      for (let d = 0; d <= ask * .25; d += 2) for (const c of d ? [ask - d, ask + d] : [ask]) { const b = capFor(c); if (b && Math.abs(b.diff) <= 1.5) { c1 = c; if (d / s / 2 > .6) warn.push(`Ширина рукава вверху ${(c / s / 2).toFixed(1).replace('.', ',')} см вместо ${String(m.upper).replace('.', ',')}: так окат совпадёт с проймой`); return b; } if (b && (!best || Math.abs(b.diff) < Math.abs(best[0].diff))) best = [b, c]; }
      if (!best) { err.push('Окат не получается: проверьте ширину рукава вверху и глубину проймы'); return null; }
      c1 = best[1]; warn.push(`Окат ${best[0].diff > 0 ? 'длиннее' : 'короче'} проймы на ${Math.round(Math.abs(best[0].diff))} см: проверьте глубину проймы и плечи`); return best[0];
    }
    // Шаги оката: сколько петель уходит с каждого края за два ряда. Плоский верх — доля ширины рукава
    function capFor(c1) {
      const pair = 2 / q, deep = (T - sd - A - 1) / 2, hole2 = deep * pair + (holeSet.size) * (Math.hypot(pair, 1 / s) - pair), half = c1 / 2, most = Math.max(3, Math.round(1.6 * s)); let best = null;
      for (const f of [.38, .32, .26, .44]) {
        for (let J = 4; J <= ah / 2 - 1; J++) {
          const D = Array.from({ length: J + 1 }, (_, j) => Math.round((half - u0) * (1 - Math.acos(2 * (1 + Math.cos(Math.PI * f)) / 2 * j / J - 1) / Math.PI))), k = D.slice(1).map((v, j) => v - D[j]), flat = c1 - 2 * u0 - 2 * D[J];
          if (flat < 3 || k.some(v => v > most)) continue;
          const diff = 2 * k.reduce((t, v) => t + Math.hypot(pair, v / s), 0) + flat / s - 2 * hole2;
          if (!best || Math.abs(diff) < Math.abs(best.diff)) best = { h: 2 * J + 2, k, flat, diff };
        }
        if (best && Math.abs(best.diff) <= 1) break;
      }
      return best;
    }
    const set = new Set(at || []), capSet = new Set(cap || []), sl = [], SW = Math.max(c0, cf, c1), edge2 = top0 || bow, rows2 = yoke ? under + 2 : L;
    let lo = (SW - c0) / 2, hi = lo + c0;
    for (let r = 1; r <= rows2; r++) {
      const d = [];
      if (cf > c0 && r === sRib + 1) { lo -= (cf - c0) / 2; hi += (cf - c0) / 2; d.push(['puff', cf - c0]); }
      if (set.has(r)) { if (e > 0) { lo--; hi++; d.push(['inc', 1]); } else { lo++; hi--; d.push(['dec', 1]); } }
      if (edge2 && r === under + 1) { hi -= u0; d.push(['off', u0, 'right']); }
      if (edge2 && r === under + 2) { lo += u0; d.push(['off', u0, 'left']); }
      if (capSet.has(r)) { lo++; hi--; d.push(['rag', 1]); }
      const k = bow && r > under + 2 ? bow.k[Math.floor((r - under - 3) / 2)] : 0; // по одной убавляем с двух сторон, больше — закрываем в начале рядов
      if (k === 1 && r % 2) { lo++; hi--; d.push(['hole', 1]); } else if (k > 1) { if (r % 2) { hi -= k; d.push(['off', k, 'right']); } else { lo += k; d.push(['off', k, 'left']); } }
      sl.push({ seg: [[lo, hi]], d, rib: r <= sRib });
    }

    // у кокетки вырез мысом занимает вверху ту часть круга, что пришлась на перед; круглый идёт по верхнему краю
    const ring = 2 * (W - 2 * arm) + 2 * (c1 - 2 * arm), top1 = even(2.2 * m.neck * s), face = odd(top1 * (W - 2 * arm) / ring);
    const N = yoke && !vee ? { nd: 0, K: T + 1, mid: gap || 1, dec: 0, at: [] } : neckline(m.neck_depth, vee, yoke ? face : open0);
    if (N.bad) err.push(vee ? 'Вырез мысом не помещается: проверьте его глубину и ширину горловины' : open ? 'Планка шире горловины: сделайте её уже' : 'Горловина слишком глубокая или узкая');
    if (open && (H - gap) / 2 < 6) err.push('Полочка выходит слишком узкой');
    const parts = bare ? {} : { sleeve: { rows: sl, W: SW, mid0: SW / 2, cast: c0, last: yoke ? c1 - 2 * arm : raglan ? t : bow ? bow.flat : c1, live: yoke } }, K = N;
    let rounds = null;
    if (!err.length && yoke) { // перед и спинка до подмышек одинаковые, дальше всё вяжется по кругу
      const cut = P => { const rows = P.rows.slice(0, A + 1), [a, b] = rows[A].seg[0]; return { ...P, rows, last: b - a, live: true }; };
      parts.back = cut(whole(null)); if (open) { parts.left = cut(half(N, true)); parts.right = cut(half(N, false)); } else parts.front = cut(whole(N));
      // спинка выше переда: сзади добавляем пары укороченных рядов, сам круг настолько же ниже
      const low = vee ? 0 : even(Math.min(m.neck_back, m.neck_depth) * q), want = vee ? 0 : Math.round(Math.min(4, m.neck_depth - low / q) * q / 2);
      for (let p = Math.max(0, want); p >= 0 && !rounds; p--) rounds = circle(ring, top1, ah - 2 - low - 2 * p, p);
      if (rounds && !vee) { rounds.low = low; N.K = T + 1 - low - 2 * rounds.pairs; }
      if (rounds) parts.yoke = rounds; else err.push('Кокетка слишком мелкая или горловина слишком узкая');
    } else if (!err.length) {
      parts.back = whole(raglan ? null : neckline(Math.min(m.neck_back, m.neck_depth), null, open0));
      if (open) { parts.left = half(N, true); parts.right = half(N, false); } else parts.front = whole(N);
    }
    // Кокетка: ровные убавки, чем ближе к горловине, тем чаще. Считаем полный круг и вычитаем планку или мыс.
    // Целый перед вяжется по кругу, с разрезом и от начала мыса — туда и обратно
    function circle(n0, n1, h, pairs) {
      if (n1 >= n0 || n1 < 20 || h < 12) return null;
      const k = Math.max(3, Math.ceil(Math.log(n1 / n0) / Math.log(.72))), turn = open || N.K <= A ? 0 : N.K - A, at = new Set(N.at), rows = [];
      const when = Array.from({ length: k }, (_, i) => { const r = Math.round(h * (.38 + .56 * i / (k - 1))); return !turn || r > turn ? r - (r % 2 ? 0 : 1) : r >= turn - 1 ? turn + 1 : r; }); // в поворотных рядах убавляем по лицевой, но не там, где начат мыс
      if (when.some((v, i) => i && v - when[i - 1] < 2)) return null;
      const start = N.K <= A + 1 ? N.mid + 2 * N.at.filter(r => r <= A + 1).length : gap, side = (W - 2 * arm - start) / 2; let full = n0, n = n0 - start;
      for (let r = 1; r <= h; r++) {
        const i = when.indexOf(r), y = r + A + 1, d = [];
        if (y === N.K) { d.push(open ? ['mark', 0, 'v'] : ['vee', N.mid, (odd(full * (W - 2 * arm) / n0) - 1) / 2]); if (!open) n -= N.mid; }
        if (at.has(y)) { d.push(['neck', 1]); n -= 2; }
        if (i >= 0) { const to = i === k - 1 ? n1 : Math.round(n0 * (n1 / n0) ** ((i + 1) / k)); const free = d.some(v => v[0] === 'neck') ? n - 2 : n; if (free < 2 * (full - to)) return null; d.push(['round', full - to, free, free < n]); n -= full - to; full = to; }
        const a = Math.floor((n0 - n) / 2);
        // укороченные ряды: каждый поворот ближе к спинке. С разрезом они заменяют третий ряд, иначе идут после первого круга
        if (pairs && r === (open ? 3 : 2)) {
          const B = W - 2 * arm, S = c1 - 2 * arm, F = open ? side : B / 2, x = Array.from({ length: pairs }, (_, k) => Math.round(F * .6 - (F * .6 + S * .5) * (pairs > 1 ? k / (pairs - 1) : 0)));
          if (x.some((v, k) => k && x[k - 1] - v < 2)) return null;
          const add = (...seg) => { seg = seg.filter(([u, v]) => v > u).map(([u, v]) => [a + u, a + v]); const c = seg.reduce((t, [u, v]) => t + v - u, 0); rows.push({ seg, d: [['short', c, rows.length - r + 1 === 2 * pairs ? (open ? 'end' : 'start') : (rows.length - r + 1) % 2 ? 'back' : 'on']], rib: false, short: true, live: n }); };
          for (let k = 0; k <= pairs; k++) { // вправо до поворота k и обратно
            const was = k ? x[k - 1] : 0, now = x[k];
            if (open) { const l = k ? F - was : 0; if (k === pairs) add([l, n]); else { add([l, n - F + now]); add([F - now, n - F + now]); } }
            else { const l = k ? n - S - was : n; if (k === pairs) add([l, n]); else { add([0, B + S + now], [l, n]); add([0, B + S + now], [n - S - now, n]); } }
          }
          if (open) continue;
        }
        rows.push({ seg: [[a, a + n]], d, rib: false });
      }
      const split = open || turn === 0;
      return { rows, W: n0, mid0: n0 / 2, cast: n0 - start, last: n, round: true, turn: split ? 0 : vee ? turn - 1 : rows.length + 1, pairs, low: 0, vee, live: true, join: split ? [side, c1 - 2 * arm, W - 2 * arm, c1 - 2 * arm, side] : [W - 2 * arm, c1 - 2 * arm, W - 2 * arm, c1 - 2 * arm] };
    }
    const around = even(2 * (arm + Math.round(ah * .75))); // петли по краю проймы
    const rim = yoke ? (rounds ? rounds.last : 0) : parts.back ? parts.back.mid + 2 * Math.round(parts.back.nd * .75) + 2 * t : 0;
    const pick = yoke ? rim + (vee ? (N.mid - gap) + 2 * Math.round(N.nd * .75) : 0) : even(rim + (N.mid - gap) + 2 * Math.round(N.nd * .75)), edge = Math.round((K.K - 1) * .75);
    if (!open && pick / s < (m.chest < 36 ? 34 : 40)) warn.push(`Горловина по кругу всего ${Math.round(pick / s)} см, голова может не пройти. Сделайте её шире или глубже`);
    return { s, q, W, H, T, rib, NK, B, t, sd, ah, A, arm, sh, c0, c1, L, under, st, err, warn, pick, rim, edge, gap, up, top, yoke, cf, raglan, setin, bare, around, open, vee, neck: N, m, parts };
  }

  const pl = (n, a = 'петлю', b = 'петли', c = 'петель') => { const m = n % 100, k = n % 10; return m > 10 && m < 15 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };
  // how: 'knit' спицы, 'hook' крючок столбиками без накида
  function say(d, how) {
    const [t, n, w, v] = d, hook = how === 'hook', one = hook ? 'столбику' : 'петле', it = hook ? 'столбик' : 'петлю';
    if (t === 'inc') return `прибавить по 1 ${one} с обеих сторон`;
    if (t === 'dec') return `убавить по 1 ${one} с обеих сторон`;
    if (t === 'rag') return `реглан: убавить по 1 ${one} с обеих сторон`;
    if (t === 'hole') return `убавить по 1 ${one} с обеих сторон`;
    if (t === 'hole1') return `убавить 1 ${it} у проймы`;
    if (t === 'puff') return `равномерно прибавить ${n} ${hook ? pl(n, 'столбик', 'столбика', 'столбиков') : pl(n)}: рукав-фонарик`;
    if (t === 'round') { // w петель в круге, убавить n: две длины групп, чтобы убавки легли ровно
      const g = Math.floor(w / n), more = w - g * n, grp = (c, k) => c ? `${c} ${pl(c, 'раз', 'раза', 'раз')} (${k > 2 ? `${k - 2} ${hook ? 'подряд' : 'лиц.'}, ` : ''}2 вместе)` : '';
      return `${v ? 'между ними ' : ''}убавить ${n}: ${[grp(n - more, g), grp(more, g + 1)].filter(Boolean).join(', ')}`;
    }
    if (t === 'inc1') return `прибавить 1 ${it} у бока`;
    if (t === 'dec1') return `убавить 1 ${it} у бока`;
    if (t === 'rag1') return `реглан: убавить 1 ${it} у бока`;
    if (t === 'neck1') return `убавить 1 ${it} у выреза`;
    if (t === 'mark') return w === 'v' ? 'отметить край маркером: начинается вырез' : 'отметить края маркерами: отсюда пришивается рукав';
    if (t === 'short') return `укороченный ряд: провязать ${n} ${hook ? pl(n, 'столбик', 'столбика', 'столбиков') : w === 'back' ? 'изн.' : 'лиц.'}${w === 'end' ? ' до конца ряда' : w === 'start' ? ' до начала круга' : ', повернуть'}`;
    if (t === 'vee') return `провязать ${w}, ${hook ? 'пропустить' : 'закрыть'} ${n} ${pl(n, 'среднюю', 'средних', 'средних')} петлю переда, довязать круг до неё; дальше вязать туда и обратно`;
    if (t === 'split') return `провязать ${w}, ${hook ? 'пропустить' : 'закрыть'} ${n} ${pl(n, 'среднюю', 'средних', 'средних')}, провязать ${v}; дальше стороны вязать отдельно`;
    if (t === 'neck') return `убавить по 1 ${one} у горловины на каждой стороне`;
    const what = hook ? `пройти ${n} ${pl(n, 'соединительный столбик', 'соединительных столбика', 'соединительных столбиков')}` : `закрыть ${n} ${pl(n)}`;
    return (v ? (w === 'right' ? 'правая сторона схемы: ' : 'левая сторона схемы: ') : '') + what + ' в начале ряда' + (w === 'neck' ? ', у выреза' : '');
  }
  function rowText(P, i, how) {
    const r = P.rows[i], hook = how === 'hook';
    if (P.round) { // до P.turn вяжем по кругу, дальше туда и обратно
      const ring = i < P.turn, base = hook ? 'столбики без накида' : ring ? 'круг лицевыми' : i % 2 ? 'изнаночные' : 'лицевые', j = P.join, t = r.d.map(d => say(d, how)).join('; ');
      const on = i ? '' : j.length === 4 ? `соединить в круг: ${P.vee ? 'перед' : 'спинка'} ${j[0]}, рукав ${j[1]}, ${P.vee ? 'спинка' : 'перед'} ${j[2]}, рукав ${j[3]}; ` : `собрать в один ряд: половина переда ${j[0]}, рукав ${j[1]}, спинка ${j[2]}, рукав ${j[3]}, половина переда ${j[4]}; `;
      return on + (r.short || t && (i || r.d.some(d => d[0] === 'vee')) ? t : t ? t + '; ' + base : base);
    }
    if (!i) return hook ? `цепочка ${P.cast + 1}, провязать ${P.cast} ${pl(P.cast, 'столбик', 'столбика', 'столбиков')} без накида` : `набрать ${P.cast} ${pl(P.cast)}, резинка 1×1`;
    const base = hook ? 'столбики без накида' : r.rib ? 'резинка 1×1' : i % 2 ? 'изнаночные' : 'лицевые';
    // выше начала выреза стороны вяжут отдельно: «с обеих сторон» там можно понять двояко
    const apart = t => r.seg.length > 1 && P.rows[i - 1].seg.length > 1 ? t.replace('с обеих сторон', r.d[0][0] === 'inc' || r.d[0][0] === 'dec' ? 'у бока на каждой стороне' : 'у проймы на каждой стороне') : t;
    return r.d.length ? r.d.map(d => apart(say(d, how))).join('; ') + (r.d.some(d => d[0] === 'split') ? '' : '; ' + base) : base;
  }

  // Независимая проверка: петли ряда = петли прошлого + записанные действия, края не прыгают, детали сшиваются
  const CHANGE = { inc: 2, dec: -2, rag: -2, hole: -2, neck: -2, inc1: 1, dec1: -1, rag1: -1, hole1: -1, neck1: -1, mark: 0 };
  function check(c) {
    const bad = [];
    for (const [id, P] of Object.entries(c.parts)) {
      let n = P.cast;
      P.rows.forEach((r, i) => {
        for (const [t, k] of r.d) if (t !== 'short') n += t in CHANGE ? CHANGE[t] : t === 'puff' ? k : -k;
        if (!r.short && sum(r) !== n) bad.push([id, i + 1, sum(r), n]);
        if (r.seg.some(([a, b]) => b - a < 1 || a < 0 || b > P.W || a % 1 || b % 1)) bad.push([id, i + 1, 'край']);
        const p = P.rows.slice(0, i).findLast(v => !v.short);
        if (p && !r.short && !r.d.length && JSON.stringify(p.seg) !== JSON.stringify(r.seg)) bad.push([id, i + 1, 'край без действия']);
        // закрывать можно только в начале ряда: лицевой идёт справа налево, изнаночный слева направо
        if (p && !P.round && p.seg.length === r.seg.length) r.seg.forEach(([a, b], j) => { const [x, y] = p.seg[j]; if (a - x > 2 && i % 2 === 0 || y - b > 2 && i % 2) bad.push([id, i + 1, 'закрыто в конце ряда']); });
      });
      const end = P.rows.at(-1);
      if (end.seg.some(([a, b]) => b - a !== P.last)) bad.push([id, 'конец', JSON.stringify(end.seg), P.last]);
    }
    const { back: b, front: f, left, right, sleeve } = c.parts, len = P => P.rows.length;
    if (len(b) !== len(f || left) || left && len(left) !== len(right)) bad.push(['длина переда и спинки']);
    if (left && (left.cast + right.cast + c.gap !== b.cast || left.cast !== right.cast)) bad.push(['полочки с планкой не равны спинке']);
    const open = c.neck.mid + 2 * c.neck.dec, y = c.parts.yoke;
    if (y) { // петли кокетки — это всё, что осталось на спицах, а ряды вместе дают заданную длину
      const on = P => sum(P.rows.at(-1)), front = f ? on(f) : on(left) + on(right), j = y.join, F = j.length === 4 ? j[0] : j[0] + j[4], shorts = { rows: y.rows.filter(r => r.short) }, open0 = j.length === 5, tall = len(y) - (open0 || !len(shorts) ? 0 : 1) + y.low;
      const cover = len(shorts) ? Array(y.W).fill(0) : null; for (const r of shorts.rows) for (const [a, b] of r.seg) for (let z = a; z < b; z++) cover[z]++;
      if (y.cast !== on(b) + front + 2 * on(sleeve) || len(b) + tall !== c.T || len(sleeve) + tall !== c.L) bad.push(['кокетка не сходится с деталями']);
      if (cover) { // укороченные ряды: спинка провязана больше всех, у середины переда добавки нет, к спинке ступени по 2 ряда
        const n = y.cast, o = y.rows[0].seg[0][0], end = open0 ? 1 : 0, B = open0 ? [j[0] + j[1], j[0] + j[1] + j[2]] : [0, j[0]], got = cover.slice(o, o + n);
        if (got.slice(...B).some(v => v !== 2 * y.pairs + end) || Math.min(...got) !== end || got.some((v, i) => i && Math.abs(v - got[i - 1]) > 2) || len(shorts) !== 2 * y.pairs + 1) bad.push(['укороченные ряды', y.pairs]);
        // каждый ряд начинается там, где кончился прошлый
        let pos = 0; shorts.rows.forEach((r, i) => { const s = r.seg.map(([a, b]) => [a - o, b - o]), right = i % 2 === 0, from = right ? (s.length > 1 || s[0][0] ? s.at(-1)[0] : 0) : s[0][1]; if (((from - pos) % n + n) % n) bad.push(['укороченный ряд начат не там', i + 1, from, pos]); pos = right ? (s[0][0] === 0 || open0 ? s[0][1] : n) : s.at(-1)[0]; });
      }
      if (F !== front || j.at(-3) !== on(b) && j.length === 5 || j.reduce((a, v) => a + v) !== y.cast) bad.push(['порядок деталей в кокетке', j]);
      y.rows.forEach((r, i) => { for (const [t, n, w] of r.d) { if (t === 'round' && w < 2 * n) bad.push(['слишком частые убавки в кокетке']); if (t === 'round' && i >= y.turn && i % 2) bad.push(['убавки кокетки в изнаночном ряду', i + 1]); if (t === 'vee' && i !== y.turn - 1) bad.push(['мыс начат не там', i + 1, y.turn]); } });
      if (c.vee) { // всё, что убрано у мыса в деталях и в кокетке, вместе даёт его ширину
        let v = c.gap; for (const P of f ? [f, y] : [left, y]) for (const r of P.rows) for (const [t, n] of r.d) v += t === 'neck' || t === 'neck1' ? 2 : t === 'split' || t === 'vee' ? n : 0;
        if (v !== open) bad.push(['ширина мыса', v, open]);
      }
    } else if (c.raglan ? open + 2 !== b.last : open !== b.mid + 2 * b.dec) bad.push(['горловина', open]);
    if (c.raglan) { // шов реглана: рядов поровну, подрезы равны
      const first = P => P.rows.findIndex(r => r.d.some(d => d[0] === 'off')), k = first(b), z = first(sleeve);
      if (len(b) - k !== len(sleeve) - z || b.rows[k].d.find(d => d[0] === 'off')[1] !== sleeve.rows[z].d.find(d => d[0] === 'off')[1]) bad.push(['шов реглана']);
    }
    if (c.setin && !c.bare) { // окат и пройма: подрезы равны, края одной длины; меряем прямо по рядам
      const start = P => P.rows.findIndex(r => r.d.some(d => d[0] === 'off')), run = (P, i, end) => { let l = 0; for (; i + 1 < end; i += 2) l += Math.hypot(2 / c.q, (P.rows[i + 1].seg[0][0] - P.rows[i - 1].seg[0][0]) / c.s); return l; };
      const k = start(b), z = start(sleeve), gap = 2 * run(sleeve, z + 2, len(sleeve)) + sleeve.last / c.s - 2 * run(b, k + 2, len(b) - c.sd);
      if (b.rows[k].d.find(d => d[0] === 'off')[1] !== sleeve.rows[z].d.find(d => d[0] === 'off')[1]) bad.push(['подрезы рукава и проймы разные']);
      if (Math.abs(gap) > 1.6 && !c.warn.some(w => w.startsWith('Окат'))) bad.push(['окат не совпал с проймой', gap]);
    }
    return bad;
  }

  // Другой размер. Прибавки на сантиметр ширины взяты из таблиц женских размеров Craft Yarn Council (S → 2X)
  function grade(m, target) {
    const d = target - m.chest, n = { ...m }, narrow = m.shoulders < m.chest * .93 ? .4 : 1, add = (k, v) => { n[k] = Math.max(0.5, m[k] + v * d); };
    n.chest = target; add('hem', 1); add('shoulders', narrow); add('armhole', .26); add('upper', .33); add('sleeve', .49 - narrow / 2);
    add('neck', .1); add('neck_depth', .05); add('cuff', .1); if (m.puff) add('puff', .2); add('length', .12);
    return n;
  }

  // Где остановиться и измерить деталь: около 10 см, перед первым подрезом или концом. Ошибку лучше поймать рано
  function stops(P, c) {
    if (P.round) return {};
    const n = P.rows.length, cut = P.rows.findIndex(r => r.d.some(d => d[0] === 'off' || d[0] === 'split')), out = {};
    for (const i of [even(10 * c.q) - 1, even((cut > 0 ? cut : n)) - 1]) if (i > 4 && i < n && !P.rows[i].rib && P.rows[i].seg.length === 1) out[i] = { width: sum(P.rows[i]) / c.s, height: (i + 1) / c.q };
    return out;
  }

  // Размеры, которые получатся, если связать по схеме (петли и ряды обратно в сантиметры)
  function back(c) {
    const { s, q, m } = c, N = c.neck, sh = c.raglan || c.yoke ? m.shoulders : (c.W - 2 * c.arm) / s, slope = c.raglan || c.yoke ? m.slope : c.sd / q;
    return { length: c.T / q, chest: c.W / s, hem: c.H / s, shoulders: sh, neck: c.yoke ? m.neck : c.NK / s, neck_depth: c.yoke && !c.vee ? (c.parts.yoke.low + 2 * c.parts.yoke.pairs) / q : N.nd / q, neck_back: c.yoke ? c.parts.yoke.low / q : c.raglan ? 0 : c.parts.back.nd / q,
      slope, armhole: c.ah / q - (c.raglan || c.yoke ? slope : 0), sleeve: c.bare ? 0 : c.L / q - (c.raglan ? Math.hypot((sh - c.NK / s) / 2, slope) : c.yoke ? c.top : 0), cuff: c.c0 / s / 2, puff: c.cf / s / 2, upper: c.c1 / s / 2 };
  }
  const api = { calc, check, back, grade, rowText, stops, sum, pl };
  if (typeof module !== 'undefined') module.exports = api; else root.Pattern = api;
})(globalThis);
