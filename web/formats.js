// Готовые схемы из файлов. Любой формат превращается в одно и то же:
// { title, source, gauge: { s, q } | null, colors: [[r, g, b]], pieces: [{ name, rows, kinds }], notes: [] }
// rows[0] — нижний ряд, клетки слева направо, как видно с лица: номер цвета или -1, если петли нет.
// kinds той же формы: k лицевая, p изнаночная, o накид, / и \ убавки, m прибавка, s снятая, c коса, b закрытая.
(function (root) {
  class Unreadable extends Error { }
  const no = t => { throw new Unreadable(t); };
  const SPARE = [[214, 90, 154], [250, 250, 245], [60, 90, 170], [240, 195, 60], [70, 160, 95], [200, 60, 50], [90, 90, 95], [130, 200, 215], [235, 130, 60], [150, 100, 170]];
  const plain = rows => rows.map(r => r.map(c => c < 0 ? 'x' : 'k'));
  const sheet = (source, o) => ({ title: '', source, gauge: null, colors: [], notes: [], ...o });

  // ---------- петли по названиям ----------
  // [вид, сколько петель берёт с прошлого ряда, сколько даёт]
  const NAMES = {
    k: ['k', 1, 1], p: ['p', 1, 1], yo: ['o', 0, 1], dyo: ['o', 0, 2], co: ['k', 0, 1], bo: ['b', 1, 0], kfb: ['m', 1, 2], pfb: ['m', 1, 2], kyk: ['m', 1, 3], pyp: ['m', 1, 3], m1: ['m', 0, 1],
    ssk: ['\\', 2, 1], skp: ['\\', 2, 1], ssp: ['\\', 2, 1], sssk: ['\\', 3, 1], sssp: ['\\', 3, 1], sk2p: ['\\', 3, 1], cdd: ['\\', 3, 1], s2kp: ['\\', 3, 1], cddp: ['\\', 3, 1], ns: ['x', 0, 0],
  };
  function known(name) {
    const n = name.toLowerCase().replace(/^br(k|p)$/, '$1').replace(/-(tbl|ws|twisted)$/, ''); let m;
    if (NAMES[n]) return NAMES[n];
    if (m = n.match(/^(?:br)?[kp](\d+)tog(?:tbl)?$/)) return ['/', +m[1], 1];
    if (/^m1/.test(n)) return NAMES.m1; if (/^[kp](tbl|b|w|1b)$/.test(n) || /^[kp]\d*w$/.test(n)) return [n[0], 1, 1];
    if (/^(sl|brsl|slwy)/.test(n)) return ['s', 1, 1];
    if (m = n.match(/^inc(\d)/)) return ['m', 1, +m[1]];
    if (/\d\/\d/.test(n)) { const w = n.match(/\d+/g).reduce((a, b) => a + +b, 0); return ['c', w, w]; } // коса
    return null;
  }
  const FLIP = { k: 'p', p: 'k' };
  // Ряды, как их вяжут, → сетка, как её видно с лица. Лицевой ряд идёт справа налево, изнаночный слева направо и с обратной стороны
  function face(work) {
    const rows = work.map(({ ws, sts }) => { const r = []; for (const { kind, make, color } of sts) for (let i = 0; i < Math.max(make, kind === 'b' ? 1 : 0); i++) r.push([color, ws ? FLIP[kind] || kind : kind]); return ws ? r : r.reverse(); });
    const W = Math.max(...rows.map(r => r.length)), pad = r => { const l = (W - r.length) >> 1; return [...Array(l).fill([-1, 'x']), ...r, ...Array(W - r.length - l).fill([-1, 'x'])]; };
    const g = rows.map(pad); return { back: work.length > 0 && work[0].ws, round: work.length > 1 && work.every(w => !w.ws), rows: g.map(r => r.map(c => c[0])), kinds: g.map(r => r.map(c => c[1])) };
  }

  // ---------- маленький разбор XML, без страницы ----------
  function xml(text) {
    const top = { tag: '', kids: [], text: '' }, stack = [top], plainText = s => s.replace(/&(lt|gt|amp|quot|apos|#(\d+));/g, (_, n, d) => d ? String.fromCodePoint(+d) : { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[n]);
    for (const m of text.replace(/<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>/g, '').matchAll(/<(\/?)([\w:.-]+)([^>]*?)(\/?)>|([^<]+)/g)) {
      if (m[5] !== undefined) { stack.at(-1).text += plainText(m[5]); continue; }
      if (m[1]) { if (stack.length < 2 || stack.pop().tag !== m[2]) no('Файл XML повреждён'); continue; }
      const n = { tag: m[2], kids: [], text: '', at: Object.fromEntries([...m[3].matchAll(/([\w:.-]+)\s*=\s*["']([^"']*)["']/g)].map(a => [a[1], plainText(a[2])])) }; stack.at(-1).kids.push(n); if (!m[4]) stack.push(n);
    }
    if (stack.length > 1) no('Файл XML обрывается'); return top.kids[0] || no('Пустой XML');
  }
  const kid = (n, t) => n?.kids.find(k => k.tag === t), kids = (n, t) => n ? n.kids.filter(k => k.tag === t) : [], val = (n, t, d = '') => kid(n, t)?.text.trim() || d;

  function knotty(text) {
    const x = xml(text); if (x.tag !== 'pattern' || !kid(x, 'row-data')) no('Это XML, но не схема Knotty');
    const opt = kid(x, 'options'), dim = kid(x, 'dimensions'), round = val(opt, 'form') === 'circular', wsFirst = val(opt, 'face') === 'ws', unit = +val(dim, 'cast-on-repeat', 0), base = +val(dim, 'cast-on-count', 0), odd = new Set();
    const yarn = kids(kid(x, 'yarns'), 'yarn'), at = {}; yarn.forEach((y, i) => { at[+val(y, 'number', 0)] = i; });
    const colors = yarn.length ? yarn.map(y => (val(y, 'color', 'FFFFFF').padStart(6, '0').match(/../g).map(h => parseInt(h, 16)))) : [SPARE[0]];
    const times = unit ? Math.max(1, Math.ceil((24 - base) / unit)) : 1, rows = [];
    for (const r of kids(kid(x, 'row-data'), 'rows')) {
      const main = val(r, 'default-yarn', '0'), read = (n, loose) => n.kids.flatMap(k => {
        if (k.tag !== 'run' && k.tag !== 'seq') return []; const c = kid(k, 'count') ? +val(k, 'count') : 0, reps = c || loose;
        if (k.tag === 'seq') return Array.from({ length: reps }, () => kids(k, 'stitches').flatMap(s => read(s, 1))).flat();
        const name = val(k, 'stitch', 'k'), s = known(name); if (!s) odd.add(name); const [kind, take, make] = s || ['k', 1, 1];
        return Array.from({ length: reps }, () => ({ kind, take, make, color: at[+(val(k, 'yarn') || main || 0)] ?? 0 })); });
      const body = kid(r, 'stitches'); for (const n of kids(r, 'row-number')) rows[+n.text - 1] = { body, read };
    }
    const count = +val(dim, 'rows', 0) || +val(dim, 'row-count', 0) || rows.length; let width = null;
    const work = []; for (let i = 0; i < count; i++) {
      if (!rows[i]) no(`В файле нет ряда ${i + 1}`); const { body, read } = rows[i];
      // повтор без числа растягивается на всю ширину: берём столько, чтобы хватило петель прошлого ряда
      let sts = read(body, times); const need = a => a.reduce((t, s) => t + s.take, 0);
      if (width !== null && need(sts) !== width) for (let k = 0; k < 400; k++) { const s = read(body, k), n = need(s); if (n === width) { sts = s; break; } if (n > width) break; }
      work.push({ ws: !round && (i % 2 === 1) !== wsFirst, sts }); width = sts.reduce((t, s) => t + s.make, 0);
    }
    const g = kid(dim, 'gauge'), inch = val(g, 'measurement-unit') === 'inch' ? 2.54 : 1, gauge = g ? { s: 10 * +val(g, 'stitch-count') / +val(g, 'stitch-measurement') / inch, q: 10 * +val(g, 'row-count') / +val(g, 'row-measurement') / inch } : null;
    return sheet('Knotty XML', { title: val(x, 'name'), gauge, colors, pieces: [{ name: 'Схема', ...face(work) }], notes: odd.size ? [`Незнакомые петли показаны лицевыми: ${[...odd].join(', ')}`] : [] });
  }

  // ---------- Knitspeak: ряды английским текстом ----------
  function knitspeak(text) {
    const t = text.replace(/\r/g, '').replace(/[“”„]/g, '"').replace(/[–—]/g, '-').replace(/×/g, 'x').replace(/ssk?p\s*2?tog/gi, 'ssp');
    const head = /^\s*(?:(?:next\s+)?(rows?|rnds?|rounds?))\s+([\d ,&-]+(?:and\s+\d+)?)\s*(?:\((rs|ws)\))?\s*(and all (?:following )?(?:(ws|rs|even|odd|alternate|other)[\w ]*)?(?:rows?|rnds?|rounds?)?)?\s*(?:\((rs|ws)\))?\s*:\s*(.*)$/i;
    const rows = [], every = []; let round = false, wsFirst = false, last = null;
    for (const line of t.split('\n')) {
      const m = line.match(head); if (!m) { if (last && line.trim() && !/^\s*(cast|multiple|repeat rows|title|note)/i.test(line) && !/:/.test(line)) last.text += ' ' + line.trim(); else last = null; continue; }
      if (/^r(n|ou)/i.test(m[1])) round = true; const nums = []; for (const p of m[2].replace(/and|&/gi, ',').split(',').map(s => s.trim()).filter(Boolean)) { const [a, b] = p.split('-').map(Number); for (let i = a; i <= (b || a); i++) nums.push(i); }
      last = { text: m[7] }; for (const n of nums) rows[n - 1] = last; const side = (m[3] || m[6] || '').toLowerCase(); if (side && nums[0] % 2 === 1) wsFirst = side === 'ws'; if (side && nums[0] % 2 === 0) wsFirst = side === 'rs';
      if (m[4]) every.push([nums[0], last]);
    }
    if (!rows.length) no('Не нашёл строк вида «Row 1: k2, p2»');
    const total = Math.max(rows.length + (every.length && rows.length % 2 === 1 ? 1 : 0), 2 * (rows.length > 1 ? 0 : 1)); for (const [n, r] of every) for (let i = n; i <= total; i += 2) rows[i - 1] ||= r;
    for (let i = 0; i < rows.length; i++) { const m = rows[i]?.text.match(/^\s*(?:repeat|rep|as)\s+(?:rows?|rnds?|rounds?)\s+(\d+)(?:\s*-\s*(\d+))?/i); if (m) { const a = +m[1], n = (+m[2] || a) - a + 1; let first = i; while (rows[first - 1] === rows[i]) first--; const same = rows[i]; for (let k = first; rows[k] === same; k++) rows[k] = rows[a - 1 + (k - first) % n]; } }
    rows.forEach((r, i) => { r.n ??= i + 1; }); for (let i = 0; i < rows.length; i++) if (!rows[i]) no(`Нет ряда ${i + 1}`);
    const odd = new Set(), parsed = new Map(); for (const r of rows) if (!parsed.has(r)) parsed.set(r, speak(r.text, odd, r.n));
    // сколько петель набрать: говорит сам текст, иначе берём наименьшую ширину, при которой сходятся все ряды
    const cast = t.match(/cast on (\d+)/i), mult = t.match(/multiple of (\d+)(?:\s*(?:sts?|stitches))?(?:\s*(?:\+|plus)\s*(\d+))?/i), fit = w => { const out = []; for (let i = 0; i < rows.length; i++) { const sts = stretch(parsed.get(rows[i]), w); if (!sts) return { bad: i + 1 }; out.push({ ws: !round && (i % 2 === 1) !== wsFirst, sts }); w = sts.reduce((a, s) => a + s.make, 0); } return { out }; };
    const tries = cast ? [+cast[1]] : mult ? Array.from({ length: 200 }, (_, i) => +mult[1] * (i + 1) + +(mult[2] || 0)).filter(w => w <= 400) : Array.from({ length: 300 }, (_, i) => i + 1); let best = null, bad = 0;
    for (const w of tries) { const r = fit(w); if (r.out) { best = r.out; if (w >= 24) break; } else bad = Math.max(bad, r.bad); }
    if (!best) no(`Петли не сходятся, ряд ${bad}: «${rows[bad - 1].text.trim().slice(0, 80)}»`);
    return sheet('Knitspeak', { colors: [SPARE[0]], pieces: [{ name: 'Схема', ...face(best) }], notes: ['Цветов в этом формате нет.', ...(odd.size ? [`Незнакомые петли показаны лицевыми: ${[...odd].join(', ')}`] : [])] });
  }
  // строка ряда → дерево: петли, группы с числом повторов и группы «до конца»
  function speak(text, odd, row) {
    let s = text.toLowerCase().replace(/\.\s*$/, '').replace(/sl ?1,? ?k2tog,? ?psso/g, 'sk2p').replace(/sl ?1,? ?k1,? ?psso/g, 'skp').replace(/sl ?2(?: tog)?(?: knitwise)?,? ?k1,? ?p2sso/g, 'cdd').replace(/\bwy(ib|if)\b/g, '').replace(/\b(tbl)\b/g, '').replace(/\bstitch(es)?\b|\bsts\b/g, 'st').replace(/\brep(eat)?\b/g, 'rep').replace(/\(\d+ st\)/g, '');
    const pos = { i: 0 }, eat = re => { const m = s.slice(pos.i).match(re); if (m && m.index === 0) { pos.i += m[0].length; return m; } return null; };
    const stitch = (kind, take, make, n = 1) => Array.from({ length: n }, () => ({ kind, take, make, color: 0 }));
    const WORD = { twice: 2, once: 1, thrice: 3 };
    function items(stop) {
      const out = []; let star = -1;
      for (;;) {
        eat(/^[\s,;.]+/); if (pos.i >= s.length || stop && s[pos.i] === stop) return out; let m;
        if (eat(/^\*(?=\s*(,|;|rep|$))/)) continue; if (eat(/^\*/)) { star = out.length; continue; }
        if (m = eat(/^rep(?: from)?(?: \*)?(?: to \*)?\s*/)) { if (star < 0) no(`Ряд ${row}: повтор без звёздочки`); const body = out.splice(star), n = eat(/^(\d+) (?:more )?times?/), l = !n && eat(/^(?:to|until)(?: the)? last (\d+ )?st/); if (!n && !l) eat(/^(?:to|until|across|around)?(?: the)?(?: end)?(?: of (?:the )?(?:row|round|rnd))?/); out.push(n ? { body, times: +n[1] + (/more/.test(n[0]) ? 1 : 0) } : { body, loose: true, leave: l ? +(l[1] || 1) : null }); star = -1; continue; }
        if (m = eat(/^[[(]/)) { const body = items(m[0] === '[' ? ']' : ')'); pos.i++; eat(/^\s+/); const n = eat(/^(?:x ?)?(\d+)(?: ?times| ?x)?/) || eat(/^(twice|once|thrice)/); if (n) out.push({ body, times: WORD[n[1]] || +n[1] }); else if (m = eat(/^(?:to|until)(?: the)?(?: last (\d+ )?st| end)/)) out.push({ body, loose: true, leave: /last/.test(m[0]) ? +(m[1] || 1) : null }); else out.push({ body, times: 1 }); continue; }
        if (m = eat(/^(knit|purl|k|p)(?: ?all)?(?: st)?(?=\s*(?:to|until|across|around|$))(?: ?(?:to|until|across|around))?(?: the)?(?: end)?(?: (?:of|the)[\w ]*?(?=,|;|$))?(?: ?last (\d+ )?st)?/)) { out.push({ body: stitch(m[1][0], 1, 1), loose: true, leave: /last/.test(m[0]) ? +(m[2] || 1) : null }); continue; }
        if (m = eat(/^(\d+\/\d+(?:\/\d+)?) ?([a-z]+)/)) { const w = m[1].split('/').reduce((a, b) => a + +b, 0); out.push(...stitch('c', w, w)); continue; }
        if (m = eat(/^(k|p)(\d+)tog(?: ?x ?(\d+))?/)) { out.push(...stitch('/', +m[2], 1, +(m[3] || 1))); continue; }
        if (m = eat(/^(knit|purl|k|p|sl|bo|co|yo|cdd)(?:st)? ?(\d+)(?: st)?/)) { const n = { knit: 'k', purl: 'p', sl: 'sl1' }[m[1]] || m[1]; out.push(...stitch(...known(n), +m[2])); continue; }
        if (m = eat(/^([a-z][a-z0-9-]*)/)) { const w = m[1], k = known(w); if (!k) odd.add(w); out.push(...stitch(...(k || ['k', 1, 1]))); continue; }
        no(`Ряд ${row}: не понял «${s.slice(pos.i, pos.i + 20)}»`);
      }
    }
    return items();
  }
  const eats = a => a.reduce((t, s) => t + (s.body ? s.loose ? 0 : s.times * eats(s.body) : s.take), 0);
  function stretch(items, w) {
    const loose = items.filter(i => i.loose); if (loose.length > 1 && !loose.slice(0, -1).every(l => l.leave !== null)) return null;
    let used = 0; const out = [], put = (a, n) => { for (let i = 0; i < n; i++) for (const s of a) if (s.body) put(s.body, s.times); else { out.push(s); used += s.take; } };
    for (let i = 0; i < items.length; i++) { const s = items[i]; if (!s.body) { put([s], 1); continue; } if (!s.loose) { put(s.body, s.times); continue; }
      const u = eats(s.body), left = w - used - (s.leave ?? eats(items.slice(i + 1))), n = u ? left / u : 0; if (n < 0 || !Number.isInteger(n)) return null; put(s.body, n); }
    return used === w ? out : null;
  }

  // ---------- knitout: команды машины. Вяжем их в уме: у каждой иглы своя высота ----------
  function knitout(text) {
    if (!/^;!knitout-\d/.test(text)) no('Это не knitout'); const names = {}, ops = [];
    for (const line of text.split('\n')) { const h = line.match(/^;;([\w-]+):\s*(.*)$/); if (h) names[h[1]] = h[2].trim(); const op = line.split(';')[0].trim().split(/\s+/); if (['knit', 'tuck', 'split', 'xfer', 'drop'].includes(op[0])) ops.push(op); }
    const ndl = n => { const m = n?.match(/^([fb])s?(-?\d+)$/); return m ? [m[1], +m[2]] : no(`Не понял иглу «${n}»`); }, seen = {}; for (const o of ops) if (o[0] === 'knit' && o.length > 3) { const [b, i] = ndl(o[2]); (seen[i] ||= { f: 0, b: 0 })[b]++; }
    // на столбце сразу держат петли обе стороны: это труба или двойное полотно, показываем ту, где петель больше, при равенстве переднюю
    const front = i => !seen[i] || seen[i].f >= seen[i].b, two = Object.values(seen).filter(c => Math.min(c.f, c.b) > .5 * Math.max(c.f, c.b)).length > .3 * Object.keys(seen).length, cells = new Map(), high = {}, loops = {}, moved = {}, yarns = [];
    const put = (i, y, c, kind) => cells.set(i + ' ' + y, [c, kind]), color = c => { let k = yarns.indexOf(c); if (k < 0) k = yarns.push(c) - 1; return k; };
    for (const [op, a, b, ...cs] of ops) {
      if (op === 'xfer' || op === 'split') { const from = op === 'xfer' ? a : b, to = op === 'xfer' ? b : cs.shift(); loops[to] = (loops[to] || 0) + (loops[from] || 0); moved[to] = loops[from] > 0 && loops[to] > 1; loops[from] = 0; if (op === 'xfer') continue; }
      if (op === 'drop' || !cs.length) { if (op === 'drop' || op === 'knit') loops[op === 'drop' ? a : b] = 0; continue; }
      const [bed, i] = ndl(b), had = loops[b] || 0; if ((bed === 'f') !== front(i) && loops[(bed === 'f' ? 'b' : 'f') + i]) { loops[b] = 1; moved[b] = false; continue; }
      if (op === 'tuck') { loops[b] = had + 1; if (!had && high[i]) { put(i, high[i]++, color(cs[0]), 'o'); } continue; }
      const y = high[i] || 0; put(i, y, color(cs[0]), moved[b] && y ? '/' : !had && y ? 'o' : bed === 'f' ? 'k' : 'p'); high[i] = y + 1; loops[b] = 1; moved[b] = false;
    }
    if (!cells.size) no('В файле нет провязанных петель'); const xs = [...new Set([...cells.keys()].map(k => +k.split(' ')[0]))].sort((a, b) => a - b), H = Math.max(...Object.values(high)); if (xs.length * H > 4e6) no('Схема слишком большая');
    const grid = f => Array.from({ length: H }, (_, y) => xs.map(x => f(cells.get(x + ' ' + y))));
    return sheet('Knitout', { colors: yarns.map((c, i) => hex(names['Yarn-' + c]) || SPARE[i % SPARE.length]), pieces: [{ name: two ? 'Передняя сторона' : 'Полотно', rows: grid(c => c ? c[0] : -1), kinds: grid(c => c ? c[1] : 'x') }], notes: ['Форма получена из команд машины: перенос петель и частичные ряды показаны упрощённо.', ...(yarns.some(c => hex(names['Yarn-' + c])) ? [] : ['Цвета ниток в файле не указаны, они условные.'])] });
  }
  const hex = s => { const m = s?.match(/#([0-9a-f]{6})\b/i); return m ? m[1].match(/../g).map(h => parseInt(h, 16)) : null; };

  // ---------- knittingpattern (FOSSASIA) и наш JSON ----------
  const CSS = { black: [30, 30, 30], white: [250, 250, 250], green: [60, 150, 70], red: [200, 45, 45], blue: [50, 80, 180], yellow: [240, 200, 60], orange: [240, 140, 50], pink: [235, 130, 180], purple: [130, 70, 160], brown: [120, 80, 50], gray: [140, 140, 140], grey: [140, 140, 140] };
  function json(text) {
    let o; try { o = JSON.parse(text); } catch { no('Файл JSON повреждён'); }
    if (o?.format === 'vyaz') return own(o); if (o?.type !== 'knitting pattern') no('Это JSON, но не схема вязания');
    const colors = [], names = [], color = n => { let i = names.indexOf(n); if (i < 0) { i = names.push(n) - 1; colors.push(hex(n) || CSS[n] || SPARE[i % SPARE.length]); } return i; }, odd = new Set();
    const pieces = (o.patterns || []).filter(p => p.rows?.length).map(p => { const next = {}, to = new Set(); for (const c of p.connections || []) { next[c.from.id] = c.to.id; to.add(c.to.id); }
      const by = Object.fromEntries(p.rows.map(r => [r.id, r])), first = p.rows.find(r => !to.has(r.id)) || p.rows[0], order = []; for (let r = first; r && !order.includes(r); r = by[next[r.id]]) order.push(r); for (const r of p.rows) if (!order.includes(r)) order.push(r);
      return { name: p.name || String(p.id || 'Схема'), ...unside(face(order.map(r => ({ ws: true, sts: (r.instructions || []).map(i => { const n = i.type || 'knit', s = known({ knit: 'k', purl: 'p' }[n] || n); if (!s) odd.add(n); const [kind, take, make] = s || ['k', 1, 1]; return { kind: FLIP[kind] || kind, take, make, color: color(i.color || r.color || 'pink') }; }) })))) }; }); // ряды в файле уже нарисованы слева направо с лица
    if (!pieces.length) no('В файле нет ни одной детали'); return sheet('knittingpattern JSON', { title: '', colors, pieces, notes: odd.size ? [`Незнакомые петли показаны лицевыми: ${[...odd].join(', ')}`] : [] });
  }
  const unside = f => ({ ...f, back: false, round: false });
  function own(o) {
    if (o.version !== 1) no('Файл сделан более новой версией программы');
    const ok = Array.isArray(o.colors) && o.colors.length && o.colors.every(c => Array.isArray(c) && c.length === 3 && c.every(v => v >= 0 && v < 256)) && Array.isArray(o.pieces) && o.pieces.length && o.pieces.every(p => Array.isArray(p.rows) && p.rows.length && p.rows.every(r => Array.isArray(r) && r.length === p.rows[0].length && r.every(c => Number.isInteger(c) && c >= -1 && c < o.colors.length)) && (!p.kinds || p.kinds.length === p.rows.length && p.kinds.every((r, y) => r.length === p.rows[y].length)));
    if (!ok) no('Файл схемы повреждён'); return sheet('Вязание по фото', { title: String(o.title || ''), gauge: o.gauge || null, colors: o.colors, sizes: o.sizes, steps: o.steps, pieces: o.pieces.map(p => ({ name: String(p.name || 'Схема'), back: !!p.back, round: !!p.round, rows: p.rows, kinds: p.kinds ? p.kinds.map(r => [...r]) : plain(p.rows) })) });
  }
  const save = d => JSON.stringify({ format: 'vyaz', version: 1, title: d.title || '', gauge: d.gauge, colors: d.colors, sizes: d.sizes, steps: d.steps, signs: undefined, pieces: d.pieces.map(p => ({ name: p.name, back: p.back || undefined, round: p.round || undefined, rows: p.rows, kinds: p.kinds.map(r => r.join('')) })) });

  function toKnotty(d, i = 0) {
    const P = d.pieces[i], esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]), id = { k: 'k', p: 'p', o: 'yo', '/': 'k2tog', '\\': 'ssk', m: 'm1', s: 'slwyib', c: 'k', b: 'bo', x: 'ns' }, used = new Set();
    const rows = P.rows.map((r, y) => { const ws = !P.round && (y % 2 === 1) !== !!P.back, run = []; for (let j = 0; j < r.length; j++) { const x = ws ? j : r.length - 1 - j, k0 = P.kinds[y][x], k = r[x] < 0 ? 'ns' : id[ws ? FLIP[k0] || k0 : k0], c = Math.max(0, r[x]); used.add(k); const l = run.at(-1); l && l[0] === k && l[1] === c ? l[2]++ : run.push([k, c, 1]); }
      return `<rows><row-number>${y + 1}</row-number><memo></memo><default-yarn>0</default-yarn><short-row>0</short-row><stitches>${run.map(([k, c, n]) => `<run><count>${n}</count><stitch>${k}</stitch><yarn>${c}</yarn></run>`).join('')}</stitches></rows>`; });
    const g = d.gauge && [d.gauge.s, d.gauge.q].every(Number.isFinite) ? `<gauge><stitch-count>${Math.round(d.gauge.s * 2)}</stitch-count><stitch-measurement>20</stitch-measurement><row-count>${Math.round(d.gauge.q * 2)}</row-count><row-measurement>20</row-measurement><measurement-unit>cm</measurement-unit></gauge>` : '';
    return `<?xml version="1.0" encoding="UTF-8"?>\n<pattern><name>${esc(d.title || P.name)}</name><url></url><attribution/><keywords/><options><technique>hand</technique><form>${P.round ? 'circular' : 'flat'}</form><face>${P.back ? 'ws' : 'rs'}</face><side>right</side></options><dimensions><rows>${P.rows.length}</rows><cast-on-count>${P.rows[0].length}</cast-on-count><cast-on-repeat>0</cast-on-repeat>${g}</dimensions><yarns>${d.colors.map((c, n) => `<yarn><number>${n}</number><color>${c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase()}</color><name></name><weight></weight><fiber></fiber><brand></brand></yarn>`).join('')}</yarns><stitch-instructions>${[...used].map(k => `<stitch-instruction><stitch>${k}</stitch><text></text></stitch-instruction>`).join('')}</stitch-instructions><row-data>\n${rows.join('\n')}\n</row-data></pattern>\n`;
  }

  // ---------- DesignaKnit .stp и .pat ----------
  // Устройство файлов разобрали Guntram Blohm и Thomas S. Price (DAKimport, лицензия MIT, текст в THIRD_PARTY.md)
  const u8 = (b, i) => i < b.length ? b[i] : no('Файл обрывается'), u16 = (b, i) => u8(b, i) + 256 * u8(b, i + 1), u32 = (b, i) => u16(b, i) + 65536 * u16(b, i + 2), latin = (b, i, n) => String.fromCharCode(...b.slice(i, i + n)), pascal = (b, i) => latin(b, i + 1, u8(b, i));
  // строка: байт меньше 128 это цвет одной клетки, иначе длина повтора и цвет
  function runs(b, pos, W) { const r = []; while (r.length < W) { let n = 1, c = u8(b, pos++); if (c & 128) { n = c & 127; c = u8(b, pos++); } while (n-- > 0) r.push(c); } if (r.length !== W) no('Ряд длиннее схемы'); return [r, pos]; }
  function palette(b, pos) { const out = {}; for (let i = 0; i < 71 && pos + 9 <= b.length; i++, pos += 25) if (b[pos] & 16) out[i] = [b[pos + 6], b[pos + 7], b[pos + 8]]; return out; }
  function indexed(source, rows, pal, notes = []) { // номера цветов файла → подряд, только те, что есть на схеме
    const used = [...new Set(rows.flat())].sort((a, b) => a - b), at = new Map(used.map((c, i) => [c, i])), lost = used.filter(c => !pal[c]); if (lost.length) notes = [...notes, `Цветов без палитры: ${lost.length}, они условные.`];
    const idx = rows.map(r => r.map(c => at.get(c))); return sheet(source, { colors: used.map((c, i) => pal[c] || SPARE[i % SPARE.length]), pieces: [{ name: 'Схема', rows: idx, kinds: plain(idx) }], notes });
  }
  const size = (W, H, w, h) => { if (!W || !H || W > w || H > h) no('Непонятный размер схемы'); };
  function pat(b) {
    const W = u16(b, 0x13A), H = u16(b, 0x13C), rows = []; size(W, H, 500, 800); let pos = 0x165; for (let y = 0; y < H; y++) { let r; [r, pos] = runs(b, pos, W); rows.push(r); }
    pos++; while (pos < b.length) { if (b[pos++] === 0xFE) break; pos += u8(b, pos) + 1; pos += u8(b, pos) + 3; }
    let pal = pos < b.length ? palette(b, pos) : {}; if (!Object.keys(pal).length) for (let i = 0; i < 128; i++) { const a = u8(b, i + 3), p = 3 * (a & 15); if (a !== 255) pal[i] = [u8(b, 0x107 + p), u8(b, 0x106 + p), u8(b, 0x105 + p)]; }
    return indexed('DesignaKnit .pat', rows, pal);
  }
  function stpKey(d) {
    const w3d = u16(d, 0x3D), w3f = u16(d, 0x3F), b20 = u8(d, 0x20), salt1 = u16(d, 0x39), salt2 = +(u16(d, 0x35) > 0); let s = pascal(d, 0x60), key = Math.floor(u32(d, 0x35) / 2) + w3f * 4 + u32(d, 0x39) + w3d + b20;
    for (const [t, n] of [[pascal(d, 0x41), 0x6E], [w3d, 0x7D], [b20, 0x8C], [pascal(d, 0x41), 0xAA], [b20, 0xB9], [w3d, 0xC8]]) s = (s + t).slice(0, n);
    for (let i = 1; i <= s.length; i++) { const b = s.charCodeAt(i - 1) >> 1; key += i % 3 === 0 ? i * b + Math.floor((salt2 + b) / 7) : i % 3 === 1 ? i * salt2 + b * 6 + Math.floor(b / 5) * w3f : i * salt1 + b * 4; }
    let t = String(key * 3); [1, 4, 2, 5, 6, 8, 7].forEach((k, i) => { t = (t + key * k).slice(0, 0x1E + 15 * i); });
    return i => t.charCodeAt((i + 1) % t.length) & 255 ^ key % (i + 1) & 255;
  }
  function stp(b) {
    const W = u16(b, 3), H = u16(b, 5), key = stpKey(b); size(W, H, 500, 3000);
    const grid = pos => { const rows = []; for (let top = 0; top < H;) { const upto = u16(b, pos), n = u16(b, pos + 2), d = new Uint8Array(n); if (upto <= top || upto > H) no('Файл .stp не расшифровался'); for (let i = 0; i < n; i++) d[i] = u8(b, pos + 4 + i) ^ key(i); let p = 0; while (top < upto) { let r; [r, p] = runs(d, p, W); rows.push(r); top++; } pos += n + 4; } return [rows, pos]; };
    const [rows, at] = grid(0xF8); let next = at, types = [[0]]; for (let top = 0; top < H; next += u16(b, next + 2) + 4) { top = u16(b, next) || no('В файле .stp нет второй половины'); } try { [types] = grid(at); } catch { } // виды петель: где они лежат, известно, а что значат, нет
    const several = new Set(types.flat()).size > 1; return indexed('DesignaKnit .stp', rows, palette(b, next), several ? ['В файле есть разные виды петель. Они не описаны открыто, поэтому показаны лицевыми.'] : []);
  }
  function cut(b) { // Dr. Halo: каждый ряд со своей длиной, цвета в отдельном .pal
    const W = u16(b, 0), H = u16(b, 2), rows = []; size(W, H, 500, 800); let pos = 6;
    for (let y = 0; y < H; y++) { const r = [], end = pos + 2 + u16(b, pos); pos += 2; while (pos < end) { const h = u8(b, pos++), n = h & 127; if (!n) break; if (h & 128) { const c = u8(b, pos++); for (let i = 0; i < n; i++) r.push(c); } else for (let i = 0; i < n; i++) r.push(u8(b, pos++)); } if (r.length !== W) no('Ряд .cut не той длины'); rows.push(r); pos = end; }
    return indexed('.cut', rows, {}, ['Цвета в формате .cut лежат отдельным файлом, поэтому они условные.']);
  }

  // ---------- картинка ----------
  const lum = (d, p) => .3 * d[4 * p] + .59 * d[4 * p + 1] + .11 * d[4 * p + 2];
  // Каждая клетка схемы: или один пиксель, или ровный квадрат, или квадрат в разлинованной сетке. area: [x0, y0, x1, y1], where сетка нарисована; w, h: сколько клеток, если найденное число неверно
  function image(im, { area = null, w = 0, h = 0 } = {}) {
    const [ax, ay, bx, by] = area || [0, 0, im.width, im.height], W = Math.round(bx - ax), H = Math.round(by - ay); if (W < 2 || H < 2) no('Слишком маленький кусок'); if (W * H > 6e7) no('Картинка слишком большая');
    const D = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) D.set(im.data.subarray(4 * ((y + Math.round(ay)) * im.width + Math.round(ax)), 4 * ((y + Math.round(ay)) * im.width + Math.round(ax) + W)), 4 * y * W);
    for (let p = 0; p < W * H; p++) if (D[4 * p + 3] < 255) { const a = D[4 * p + 3] / 255; for (let k = 0; k < 3; k++) D[4 * p + k] = D[4 * p + k] * a + 255 * (1 - a); }
    const few = new Set(); for (let p = 0; p < W * H && few.size < 65; p++) few.add(D[4 * p] << 16 | D[4 * p + 1] << 8 | D[4 * p + 2]);
    const clean = few.size < 65; let gx, gy, how;
    if (clean) { // чистая картинка без сглаживания: клетка это общий делитель всех полос
      const gcd = (a, b) => b ? gcd(b, a % b) : a, step = (n, m, at) => { let g = n; for (let i = 1; i < n && g > 1; i++) { let diff = false; for (let j = 0; j < m && !diff; j++) { const p = at(i, j), q = at(i - 1, j); diff = D[4 * p] !== D[4 * q] || D[4 * p + 1] !== D[4 * q + 1] || D[4 * p + 2] !== D[4 * q + 2]; } if (diff) g = gcd(g, i); } return g; };
      let sx = step(W, H, (i, j) => j * W + i), sy = step(H, W, (i, j) => i * W + j); if (sx === W) sx = W % sy ? 1 : sy; if (sy === H) sy = H % sx ? 1 : sx; // вдоль полос размер клетки не виден, берём квадрат
      if (sx > 1 || sy > 1 || W <= 500 && H <= 800) { gx = [0, sx, W / sx]; gy = [0, sy, H / sy]; how = sx > 1 || sy > 1 ? 'blocks' : 'pixels'; }
    }
    let lx = comb(D, W, H, true), ly = comb(D, W, H, false); if (lx && ly) { lx = edges(D, W, H, true, lx, ly); ly = edges(D, W, H, false, ly, lx); } // разлинованная сетка надёжнее, чем совпавшие полосы
    if (lx && ly && lx[2] > 2 && ly[2] > 2 && !(how === 'blocks' && gx[1] > 3 && gy[1] > 3) && !(how && patchy(D, W, lx, ly) > .3)) { gx = lx; gy = ly; how = 'grid'; }
    if (w && h) { const x0 = gx && how === 'grid' ? gx[0] : 0, y0 = gy && how === 'grid' ? gy[0] : 0, x1 = gx && how === 'grid' ? gx[0] + gx[1] * gx[2] : W, y1 = gy && how === 'grid' ? gy[0] + gy[1] * gy[2] : H; gx = [x0, (x1 - x0) / w, w]; gy = [y0, (y1 - y0) / h, h]; }
    if (!gx) no('Не нашёл на картинке сетку. Обведите саму схему рамкой, без подписей, или впишите число петель и рядов.'); const [x0, px, nx] = gx, [y0, py, ny] = gy; if (nx > 1000 || ny > 3000) no('Слишком много клеток: похоже, это фото, а не схема');
    const cells = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => { // цвет клетки: самый частый в середине, значок поверх не мешает
      const bins = new Map(), m = how === 'grid' || w ? .25 : 0, xa = Math.floor(x0 + (i + m) * px), xb = Math.max(xa + 1, Math.ceil(x0 + (i + 1 - m) * px)), ya = Math.floor(y0 + (j + m) * py), yb = Math.max(ya + 1, Math.ceil(y0 + (j + 1 - m) * py));
      for (let y = ya; y < yb && y < H; y++) for (let x = xa; x < xb && x < W; x++) { const p = 4 * (y * W + x), k = D[p] >> 5 << 6 | D[p + 1] >> 5 << 3 | D[p + 2] >> 5, b = bins.get(k) || [0, 0, 0, 0]; b[0]++; b[1] += D[p]; b[2] += D[p + 1]; b[3] += D[p + 2]; bins.set(k, b); }
      let top = [...bins.values()].reduce((a, b) => b[0] > a[0] ? b : a); if (how === 'grid' && (top[1] + top[2] + top[3]) / top[0] < 480) { let light = [0, 0, 0, 0], all = 0; for (let y = Math.floor(y0 + (j + .16) * py); y < y0 + (j + .84) * py && y < H; y++) for (let x = Math.floor(x0 + (i + .16) * px); x < x0 + (i + .84) * px && x < W; x++) { const p = 4 * (y * W + x); all++; if (Math.min(D[p], D[p + 1], D[p + 2]) > 205) light = [light[0] + 1, light[1] + D[p], light[2] + D[p + 1], light[3] + D[p + 2]]; } if (light[0] > all * .12) top = light; } // крестик на белом бывает гуще самого белого
      const c = [1, 2, 3].map(k => top[k] / top[0]); return c; }));
    const set = [], tol = clean ? 6 : 34, idx = cells.map(r => r.map(c => { let k = -1, m = tol; set.forEach((s, i) => { const d = Math.hypot(...s.c.map((v, z) => v - c[z])); if (d < m) { m = d; k = i; } }); if (k < 0) k = set.push({ c: c.slice(), n: 0 }) - 1; const s = set[k]; s.n++; for (let z = 0; z < 3; z++) s.c[z] += (c[z] - s.c[z]) / s.n; return k; }));
    if (!clean) { const to = set.map((s, i) => { if (s.n > nx * ny * .01) return i; let best = [48, i]; set.forEach((t, j) => { const d = Math.hypot(...t.c.map((v, z) => v - s.c[z])); if (t.n > s.n * 20 && d < best[0]) best = [d, j]; }); return best[1]; }); idx.forEach(r => r.forEach((c, x) => { if (to[c] !== c) { set[c].n--; set[to[c]].n++; r[x] = to[c]; } })); } // редкий оттенок частого цвета это сжатие картинки
    if (set.filter(s => s.n).length > 64) no('Слишком много цветов: похоже, это фото, а не схема. Фото вещи загружайте на главной странице.');
    const notes = [], tint = set.map(s => s.c), signs = {}, pic = how === 'grid' ? glyphs(D, W, H, gx, gy, idx, tint) : null;
    if (pic?.many) notes.push('На схеме слишком много разных значков, они не прочитаны. Обведите одну схему рамкой.');
    else if (pic) { // значок на цвете это отдельная строка легенды: у белой клетки он обычно значит цвет, у цветной вид петли
      const pair = new Map(); let spare = 0; idx.forEach((r, y) => r.forEach((c, x) => { const g = pic.at[y][x]; if (g < 0) return; const k = c + ' ' + g; if (!pair.has(k)) { const [i, j] = pic.kinds[g].where, white = Math.min(...tint[c]) > 215; pair.set(k, tint.push(white ? SPARE[[0, 2, 4, 3, 5, 6, 7, 8, 9][spare++ % 9]] : tint[c]) - 1); signs[tint.length - 1] = [ax + x0 + i * px, ay + y0 + j * py, px, py]; } r[x] = pair.get(k); }));
      if (pair.size) notes.push('На схеме есть значки. Что они значат, написано в легенде рядом со схемой: выберите для каждого цвет или вид петли.'); }
    const out = outside(D, W, H, gx, gy, how, idx, tint); let hidden = 0; idx.forEach((r, y) => r.forEach((c, x) => { if (out[y][x]) { r[x] = -1; hidden++; } }));
    const count = tint.map(() => 0); idx.flat().forEach(c => { if (c >= 0) count[c]++; }); const order = count.map((_, i) => i).filter(i => count[i]).sort((a, b) => count[b] - count[a]), rows = idx.map(r => r.map(c => c < 0 ? -1 : order.indexOf(c))).reverse(); if (!order.length) no('На картинке нет клеток');
    return { ...sheet('Картинка', { colors: order.map(i => tint[i].map(Math.round)), signs: Object.fromEntries(order.flatMap((i, n) => signs[i] ? [[n, signs[i]]] : [])), pieces: [{ name: 'Схема', rows, kinds: plain(rows) }], notes }), grid: { how, x: ax + x0, y: ay + y0, w: px * nx, h: py * ny } };
  }
  // Значки поверх клеток: снимаем с каждой клетки маленький отпечаток 8 × 8 и складываем похожие вместе
  function glyphs(D, W, H, [x0, px, nx], [y0, py, ny], idx, tint) {
    const N = 8, kinds = [], at = idx.map(r => r.map(() => -1)); if (px < 7 || py < 6) return null;
    const like = (a, b) => { let best = 0; for (const v of [-1, 0, 1]) for (const u of [-1, 0, 1]) { let s = 0, p = 0, q = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const m = a[y * N + x], X = x + u, Y = y + v, n = X >= 0 && Y >= 0 && X < N && Y < N ? b[Y * N + X] : 0; s += m * n; p += m * m; q += n * n; } best = Math.max(best, p && q ? s / Math.sqrt(p * q) : 0); } return best; };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const g = new Float32Array(N * N), c = tint[idx[j][i]]; let ink = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (const v of [.25, .75]) for (const u of [.25, .75]) { const X = Math.floor(x0 + (i + .17 + .66 * (x + u) / N) * px + .5), Y = Math.floor(y0 + (j + .17 + .66 * (y + v) / N) * py + .5), p = 4 * (Math.min(H - 1, Math.max(0, Y)) * W + Math.min(W - 1, Math.max(0, X))); s += Math.min(1, Math.max(0, Math.hypot(D[p] - c[0], D[p + 1] - c[1], D[p + 2] - c[2]) - 50) / 110); } g[y * N + x] = s / 4; }
      const edge = (y, x) => y === 0 || x === 0 || y === N - 1 || x === N - 1; let mid = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { ink += g[y * N + x]; if (!edge(y, x)) mid += g[y * N + x]; } if (mid < 1.6 || mid < ink * .4) continue; // только край: это толстая линия сетки
      let best = [.76, -1]; kinds.forEach((k, n) => { const v = like(g, k.g); if (v > best[0]) best = [v, n]; }); let n = best[1]; if (n < 0) n = kinds.push({ g, n: 0, where: [i, j] }) - 1; const k = kinds[n]; k.n++; for (let z = 0; z < N * N; z++) k.g[z] += (g[z] - k.g[z]) / k.n; at[j][i] = n; }
    for (let a = 0; a < kinds.length; a++) for (let b = 0; b < a; b++) if (kinds[a].n && kinds[b].n && like(kinds[a].g, kinds[b].g) > .8) { at.forEach(r => r.forEach((v, x) => { if (v === a) r[x] = b; })); kinds[b].n += kinds[a].n; kinds[a].n = 0; }
    const total = kinds.reduce((s, k) => s + k.n, 0); if (total < 3) return null; return kinds.filter(k => k.n).length > 24 ? { many: true } : { at, kinds };
  }
  // Схема бывает не прямоугольной: белая клетка, вокруг которой нет линий, схеме не принадлежит
  function outside(D, W, H, [x0, px, nx], [y0, py, ny], how, idx, tint) {
    const out = idx.map(r => r.map(() => false)); if (how !== 'grid') return out; const ink = (x, y) => { const p = 4 * (Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))); return .3 * D[p] + .59 * D[p + 1] + .11 * D[p + 2] < 200; };
    const line = (ax, ay, bx, by) => { let best = 0; for (const d of [-1, 0, 1]) { let k = 0; for (let t = .15; t < .9; t += .1) k += ink(ax + (bx - ax) * t + (ax === bx ? d : 0), ay + (by - ay) * t + (ay === by ? d : 0)); best = Math.max(best, k / 8); } return best > .7; };
    const white = (y, x) => idx[y]?.[x] >= 0 && Math.min(...tint[idx[y][x]]) > 215; let drawn = 0, pale = 0; for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) if (white(j, i) && white(j, i - 1)) { pale++; drawn += line(x0 + i * px, y0 + j * py, x0 + i * px, y0 + (j + 1) * py); }
    if (drawn < pale * .3 || !pale) return out; // линии белые или бледные: судить не по чему
    const side = idx.map((r, j) => r.map((c, i) => { if (!white(j, i)) return 4; const l = x0 + i * px, t = y0 + j * py, n = line(l, t, l + px, t) + line(l, t + py, l + px, t + py) + line(l, t, l, t + py) + line(l + px, t, l + px, t + py); return n; }));
    return idx.map((r, j) => r.map((c, i) => white(j, i) && side[j][i] < 3));
  }
  // Линии сетки: ищем шаг, с которым повторяются тонкие полосы другой яркости, идущие через всю картинку
  function comb(D, W, H, across) {
    const n = across ? W : H, m = across ? H : W, at = (i, j) => across ? j * W + i : i * W + j, v = new Float32Array(n), step = Math.max(1, Math.floor(m / 600));
    for (let i = 2; i < n - 2; i++) { let s = 0, k = 0; for (let j = 0; j < m; j += step) { const c = lum(D, at(i, j)), a = lum(D, at(i - 2, j)), b = lum(D, at(i + 2, j)), d = Math.max(0, Math.min(a - c, b - c), Math.min(c - a, c - b)); s += Math.min(60, d); k++; } v[i] = s / k; }
    const sorted = [...v].sort((a, b) => a - b), base = sorted[n >> 1], top = sorted[Math.floor(n * .98)]; if (top - base < 2) return null;
    const u = v.map(x => Math.min(top, Math.max(0, x - base))), ac = p => { let s = 0; for (let i = 0; i + p < n; i++) s += u[i] * Math.max(u[i + p], .7 * (u[i + p - 1] || 0), .7 * (u[i + p + 1] || 0)); return s / (n - p); }, P = Math.floor(n / 3), A = [0, 0, 0]; let best = 0; for (let p = 3; p <= P; p++) { A[p] = ac(p); best = Math.max(best, A[p]); }
    if (!best) return null; let p = 4; while (p < P && !(A[p] > best * .55 && A[p] >= A[p - 1] && A[p] >= (A[p + 1] || 0))) p++; if (p >= P) return null;
    let fit = [-1, 0, 0]; for (let q = p - .6; q <= p + .6; q += Math.max(.004, p / n / 4)) for (let o = 0; o < q; o += .5) { let s = 0, k = 0; for (let x = o; x < n; x += q) { s += u[Math.round(x)] || 0; k++; } if (s / k > fit[0]) fit = [s / k, q, o]; }
    const [, q, o] = fit, on = []; for (let x = o; x < n + 1; x += q) { const c = Math.round(x); on.push(Math.max(u[c - 1] || 0, u[c] || 0, u[c + 1] || 0)); } const mid = [...on].sort((a, b) => a - b)[Math.floor(on.length * .6)] || 0, ok = on.map(x => x > mid * .3);
    let run = [0, 0]; for (let i = 0; i < ok.length;) { if (!ok[i]) { i++; continue; } let e = i; while (e + 1 < ok.length && (ok[e + 1] || ok[e + 2])) e++; if (e - i > run[1] - run[0]) run = [i, e]; i = e + 1; }
    let [a, z] = run; if (o + a * q > q * .6 && o + a * q < q * 1.4 && a === 0) a--; if (n - (o + z * q) > q * .6 && n - (o + z * q) < q * 1.4) z++; // крайняя линия часто совпадает с краем картинки
    return z - a > 1 ? [o + a * q, q, z - a] : null;
  }

  // Края сетки. Настоящая линия идёт через всю схему, а подписи рядов только похожи на неё; белая линия на белом поле не видна, но клетка за ней закрашена
  function edges(D, W, H, across, [o, q, n], [o2, q2, n2]) {
    const L = across ? W : H, at = (i, j) => across ? j * W + i : i * W + j, from = Math.max(0, Math.ceil(o2)), to = Math.min(across ? H : W, Math.floor(o2 + q2 * n2)), J = Array.from({ length: Math.min(400, to - from) }, (_, k, m = Math.min(400, to - from)) => from + Math.floor(k * (to - from) / m));
    // самый длинный непрерывный кусок линии: у подписей и значков он короткий, у сетки хотя бы несколько клеток, даже если схема сужается
    const line = i => { let best = 0; for (const c of [-1, 0, 1].map(d => Math.round(o + i * q) + d)) { if (c < 2 || c > L - 3) continue; let run = 0, miss = 0; for (let j = from; j < to; j++) { const m = lum(D, at(c, j)), a = lum(D, at(c - 2, j)), b = lum(D, at(c + 2, j)); if (Math.max(Math.abs(m - a), Math.abs(m - b)) > 5) { run += 1 + miss; miss = 0; } else if (++miss > 2) { run = 0; miss = 0; } best = Math.max(best, run); } } return best >= Math.min(3.6 * q2, .5 * (to - from)); };
    const page = [0, 1, 2].map(k => D[k]), full = i => { let k = 0, c = 0; for (let x = Math.ceil(o + (i + .3) * q); x < o + (i + .7) * q; x++) if (x >= 0 && x < L) for (const j of J) { const p = 4 * at(x, j); c++; k += Math.hypot(D[p] - page[0], D[p + 1] - page[1], D[p + 2] - page[2]) > 40; } return c && o + i * q > -q * .4 && o + (i + 1) * q < L + q * .4 ? k / c : 0; };
    let a = 0, z = n; while (z - a > 2 && !line(a) && full(a) < .5) a++; while (z - a > 2 && !line(z) && full(z - 1) < .5) z--; while (o + (a - 1) * q > -q * .4 && (line(a - 1) || full(a - 1) > .6)) a--; while (o + (z + 1) * q < L + q * .4 && (line(z + 1) || full(z) > .6)) z++;
    return [o + a * q, q, z - a];
  }
  // Какая доля клеток пёстрая внутри: у настоящей схемы их мало, у случайно совпавших полос много
  function patchy(D, W, [x0, px, nx], [y0, py, ny]) {
    let bad = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let ref = null, off = 0, all = 0; for (let v = .3; v < .75; v += .2) for (let u = .3; u < .75; u += .2) { const p = 4 * (Math.floor(y0 + (j + v) * py) * W + Math.floor(x0 + (i + u) * px)); ref ??= p; all++; off += Math.hypot(D[p] - D[ref], D[p + 1] - D[ref + 1], D[p + 2] - D[ref + 2]) > 40; } bad += off > all * .2; } return bad / nx / ny;
  }

  // ---------- что за файл ----------
  // bytes: содержимое. Картинки и PDF страница открывает сама и зовёт image()
  function read(bytes, name = '') {
    const b = new Uint8Array(bytes), head = latin(b, 0, 5), ext = (name.match(/\.(\w+)$/)?.[1] || '').toLowerCase();
    if (head.startsWith('D7c')) return stp(b); if (/^D[46]C/.test(head)) return pat(b); if (ext === 'cut') return cut(b);
    if (ext === 'knt2' || ext === 'knit' || ext === 'knt') no('Формат Stitchmastery закрытый. Откройте схему в Stitchmastery, выберите Diagram → Export to Image, сохраните PNG и загрузите его.');
    if (ext === 'stp' || ext === 'pat') no('Это не схема DesignaKnit или её версия незнакома');
    const text = new TextDecoder().decode(b).replace(/^\uFEFF/, ''); if (text.startsWith(';!knitout')) return knitout(text); if (/^\s*</.test(text)) return knotty(text); if (/^\s*\{/.test(text)) return json(text);
    if (/^\s*(rows?|rnds?|rounds?|next row)\s+\d/im.test(text)) return knitspeak(text); return no('Незнакомый формат');
  }
  const api = { read, image, save, toKnotty, Unreadable, stpKey };
  if (typeof module !== 'undefined') module.exports = api; else root.Formats = api;
})(globalThis);
