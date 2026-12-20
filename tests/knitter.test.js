// «Вязальщица»: читает только слова рядов, как человек, и вяжет по ним. Внутренних чисел расчёта не видит.
// Потом сравниваем связанное со схемой на экране и с размерами в сантиметрах, которые просили.
const { calc, rowText, stops } = require('../web/pattern.js');
const N = '(\\d+) (?:пет(?:л|ел)\\S*|столбик\\S*)', re = s => new RegExp('^' + s + '$');
const WORDS = [
  [re(`набрать ${N}, резинка 1×1`), (k, [n]) => k.cast(n)], [re(`цепочка (\\d+), провязать ${N} без накида`), (k, [c, n]) => { if (c !== n + 1) throw Error('цепочка не на петлю длиннее'); k.cast(n); }],
  [/^(резинка 1×1|столбики без накида)$/, () => {}], [/^лицевые$/, k => k.side(true)], [/^изнаночные$/, k => k.side(false)], [/^круг лицевыми$/, k => k.loop()],
  [/^прибавить по 1 (?:петле|столбику) (?:с обеих сторон|у бока на каждой стороне)$/, k => k.outer(1)], [/^(?:реглан: )?убавить по 1 (?:петле|столбику) (?:с обеих сторон|у проймы на каждой стороне|у бока на каждой стороне)$/, k => k.outer(-1)],
  [re(`равномерно прибавить ${N}: рукав-фонарик`), (k, [n]) => k.outer(n / 2)],
  [/^прибавить 1 (?:петлю|столбик) у бока$/, k => k.flank(1)], [/^(?:реглан: )?убавить 1 (?:петлю|столбик) у (?:бока|проймы)$/, k => k.flank(-1)], [/^убавить 1 (?:петлю|столбик) у выреза$/, k => k.front(-1)],
  [/^отметить /, () => {}], [/^убавить по 1 (?:петле|столбику) у горловины на каждой стороне$/, k => k.neck()],
  [/^провязать (\d+), (?:закрыть|пропустить) (\d+) (?:среднюю|средних), провязать (\d+)$/, (k, [a, n, b]) => k.split(a, n, b)], [/^дальше стороны вязать отдельно$/, () => {}],
  [re(`(?:(правая|левая) сторона схемы: )?(?:закрыть|пройти) (\\d+) (?:пет(?:л|ел)\\S*|соединительн\\S* столбик\\S*) в начале ряда(?:, у выреза)?`), (k, [, n], raw) => k.off(n, raw[1])],
  [/^(между ними )?убавить (\d+): (.*)$/, (k, _, raw) => k.even(+raw[2], raw[3], !!raw[1])],
  [/^соединить в круг: (.*)$/, (k, _, raw) => k.join(raw[1], true)], [/^собрать в один ряд: (.*)$/, (k, _, raw) => k.join(raw[1], false)],
  [/^укороченный ряд: провязать (\d+) \S+?,? ?(повернуть|до начала круга|до конца ряда)$/, (k, [n], raw) => k.short(n, raw[2])],
  [/^провязать (\d+), (?:закрыть|пропустить) (\d+) среднюю петлю переда, довязать круг до неё$/, (k, [a, n]) => k.cut(a, n)], [/^дальше вязать туда и обратно$/, () => {}],
];
// Одна деталь: края в петлях от левого края первого ряда, если смотреть на лицо. half — полочка: с какой стороны у неё бок
function knit(texts, half, ring) {
  let seg = null, row = 0, total = 0, round = false, at = 0, edge = 0; const rows = [];
  const right = () => row % 2 === 1; // лицевой ряд идёт справа налево
  const k = {
    cast(n) { seg = [[0, n]]; total = n; }, side(face) { if (!ring && face !== right()) throw Error('лицевая и изнаночная перепутаны'); }, loop() { if (!round) throw Error('круг до соединения'); },
    outer(n) { seg[0][0] -= n; seg.at(-1)[1] += n; }, flank(n) { if (half === 'left') seg[0][1] += n; else seg[0][0] -= n; }, front(n) { if (half === 'left') seg[0][0] -= n; else seg[0][1] += n; },
    neck() { if (ring) { total -= 2; edge = 1; } else { seg[0][1]--; seg[1][0]++; } },
    split(a, n, b) { const [l, r] = seg[0]; if (a + n + b !== r - l) throw Error('середина: петли не сходятся'); seg = [[l, l + b], [l + b + n, r]]; },
    off(n, where) { const one = seg.length > 1 ? (where ? seg[where === 'левая' ? 0 : 1] : null) : seg[0]; if (!one) throw Error('не сказано, какую сторону закрывать'); if (right()) one[1] -= n; else one[0] += n; },
    even(n, groups, between) { // «15 раз (1 лиц., 2 вместе)»: каждая группа съедает свои петли, всё должно сойтись точно
      let eat = 0, did = 0; for (const g of groups.split(/, (?=\d+ раз)/)) { const m = g.match(/^(\d+) раза? \((?:(\d+) (?:лиц\.|подряд), )?2 вместе\)$/); if (!m) throw Error('не понимаю группу: ' + g); eat += m[1] * (+(m[2] || 0) + 2); did += +m[1]; }
      const have = total + (edge ? 2 : 0) - (edge ? 4 : 0); if (!!edge !== between) throw Error('не ясно, где убавлять'); if (eat !== have || did !== n) throw Error(`убавки: групп на ${eat}, на спице ${have}, убавлено ${did} вместо ${n}`); total -= n;
    },
    join(list, loop) { round = loop; total = list.split(', ').reduce((t, p) => t + +p.match(/(\d+)$/)[1], 0); k.parts = list.split(', ').map(p => [p.replace(/ \d+$/, ''), +p.match(/(\d+)$/)[1]]); },
    short(n, how) { // место на спице: в круге считаем от его начала, в поворотных рядах от правого края
      const go = k.turns = (k.turns || 0) + 1, to = go % 2 ? at + n : at - n; if (how === 'до конца ряда' ? to !== total : how === 'до начала круга' ? to !== 0 : false) throw Error(`укороченный ряд кончился не там: ${to}`);
      (k.path = k.path || []).push([Math.min(at, to), Math.max(at, to)]); at = to; },
    cut(a, n) { const F = k.parts[0][1]; if (Math.abs(a + n / 2 - total * F / k.parts.reduce((t, p) => t + p[1], 0) / 2) > 1.5) throw Error('мыс не посередине переда'); total -= n; round = false; },
  };
  for (const text of texts) {
    row++; edge = 0;
    for (const part of text.split('; ')) { const hit = WORDS.map(([r, f]) => [part.match(r), f]).find(v => v[0]); if (!hit) throw Error(`ряд ${row}: непонятно «${part}»`); try { hit[1](k, hit[0].slice(1).map(Number), hit[0]); } catch (e) { throw Error(`ряд ${row} «${text}»: ${e.message}`); } }
    rows.push(ring ? total : seg.map(v => [...v]));
  }
  return { rows, k };
}
const width = r => r.at(-1)[1] - r[0][0];
module.exports = { knit };
if (require.main === module) {
  let z = 11, failed = 0; const rnd = () => (z = z * 16807 % 2147483647) / 2147483647, u = (a, b) => a + (b - a) * rnd(), pick = a => a[Math.floor(rnd() * a.length)], far = {}; let seen = 0;
  for (const cut of ['drop', 'raglan', 'setin', 'none', 'yoke']) for (const front of ['solid', 'open']) for (const neckline of ['round', 'v']) for (const how of ['knit', 'hook']) {
    let ok = 0; const bad = [];
    for (let n = 0; n < 400; n++) {
      const chest = u(34, 70), armhole = u(15, 28), m = { cut, front, neckline, band: u(2, 4), upper: armhole * u(.7, .95), gs: pick([11, 16, 21, 24, 28]), gr: pick([16, 22, 28, 34]), chest, hem: chest * u(.85, 1.12), length: u(42, 80), shoulders: chest * u(.76, .88), neck: u(16, 26), neck_depth: neckline === 'v' ? u(12, 34) : u(4, 11), neck_back: u(0, 3), slope: u(0, 5), armhole, sleeve: u(20, 56), cuff: u(7, 13), rib: u(2, 6), collar: 3 }; m.puff = rnd() < .3 ? m.cuff * u(1.2, 1.8) : m.cuff;
      const c = calc(m); if (c.err.length) continue;
      try {
        const got = {}; let lift = 0; // сколько укороченных рядов легло на середину спинки
        for (const [id, P] of Object.entries(c.parts)) {
          const { rows, k } = knit(P.rows.map((_, i) => rowText(P, i, how)), id === 'left' || id === 'right' ? id : '', id === 'yoke'); got[id] = rows;
          if (id === 'yoke') {
            rows.forEach((t, i) => { const r = P.rows[i]; if (!r.short && t !== r.seg[0][1] - r.seg[0][0]) throw Error(`кокетка, ряд ${i + 1}: связано ${t}`); });
            const on = p => { const r = got[p].at(-1); return r.reduce((t, [a, b]) => t + b - a, 0); }, names = { спинка: 'back', рукав: 'sleeve', перед: 'front' };
            for (const [name, t] of k.parts) { const p = names[name] || (got.left ? 'left' : 'front'), want = names[name] ? on(p) : got.left ? on('left') : on('front') / 2; if (want !== t) throw Error(`кокетка: ${name} ${t}, а на спице ${want}`); }
            if (k.path) { const full = rows[0], mid = k.parts.slice(0, k.parts.findIndex(p => p[0] === 'спинка')).reduce((t, p) => t + p[1], 0) + 5, count = Array(full).fill(0); for (const [a, b] of k.path) for (let x = a; x < b; x++) count[(x % full + full) % full]++; lift = count[mid]; let s = 0; for (const [name, t] of k.parts) { if (name === 'спинка' && count.slice(s, s + t).some(v => v !== 2 * P.pairs + (front === 'open' ? 1 : 0))) throw Error('укороченные ряды не накрыли спинку'); s += t; } }
          } else { for (const [i, v] of Object.entries(stops(P, c))) { seen++; if (Math.abs(width(rows[i]) / c.s - v.width) > 1e-9 || Math.abs((+i + 1) / c.q - v.height) > 1e-9) throw Error(`${id}: на остановке ${+i + 1} размер не тот`); }
            const o = P.rows[0].seg[0][0]; rows.forEach((r, i) => { if (JSON.stringify(r.map(v => v.map(x => x + o))) !== JSON.stringify(P.rows[i].seg)) throw Error(`${id}, ряд ${i + 1}: связано ${JSON.stringify(r)}, на схеме ${JSON.stringify(P.rows[i].seg)} со сдвигом ${o}`); }); }
        }
        // связанное — обратно в сантиметры
        const { s, q } = c, cm = { length: (got.back.length + (got.yoke ? c.parts.yoke.rows.filter(r => !r.short).length + lift + c.parts.yoke.low : 0)) / q, chest: width(got.back[c.A - 2]) / s, hem: width(got.back[0]) / s };
        if (got.sleeve) cm.cuff = width(got.sleeve[0]) / s / 2; if (cut === 'drop' || cut === 'setin') cm.sleeve = got.sleeve.length / q; if (got.left) { const gap = width(got.back[0]) - width(got.left[0]) - width(got.right[0]); if (gap !== c.gap) throw Error('полочки и планка не равны спинке'); }
        for (const key in cm) { const d = Math.abs(cm[key] - m[key]) * (key === 'length' || key === 'sleeve' ? q : s); far[key] = Math.max(far[key] || 0, d); if (d > 1.01) throw Error(`${key}: просили ${m[key].toFixed(1)}, связано ${cm[key].toFixed(1)}`); }
        ok++;
      } catch (e) { bad.push(e.message); }
    }
    if (bad.length || ok < 100) { failed = 1; console.log(cut, front, neckline, how, { ok, bad: bad.length }, bad.slice(0, 2)); }
  }
  console.log('вязальщица по словам: наибольшее расхождение, петель или рядов', JSON.stringify(Object.fromEntries(Object.entries(far).map(([k, v]) => [k, +v.toFixed(2)]))));
  if (seen < 10000) { failed = 1; console.log('мало остановок для измерения', seen); }
  process.exit(failed);
}
