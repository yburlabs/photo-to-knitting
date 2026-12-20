// Сверка с опубликованными схемами DROPS Design (garnstudio.com/pattern.php?id=…): по ним уже вязали.
// Берём их плотность и размеры в сантиметрах, считаем сами и сравниваем петли. Из схем взяты только числа.
const { calc, check } = require('../web/pattern.js');
let failed = 0;
const base = { front: 'solid', neckline: 'round', band: 3, rib: 5, collar: 3, slope: 0, neck_back: 2, puff: 0 };
// want: [что, наше число, число схемы, допуск]
function compare(id, title, sizes, measures, want) {
  const worst = {};
  for (let i = 0; i < sizes; i++) {
    const c = calc({ ...base, ...measures(i) }), bad = c.err.length ? c.err : check(c);
    if (bad.length) { failed = 1; console.log(id, 'размер', i, bad); continue; }
    for (const [name, our, their, slack] of want(c, i)) { worst[name] = Math.max(worst[name] || 0, Math.abs(our - their)); if (Math.abs(our - their) > slack) { failed = 1; console.log(id, 'размер', i, name, 'у нас', our, 'в схеме', their); } }
  }
  console.log(id, title, 'размеров:', sizes, 'наибольшая разница:', JSON.stringify(worst));
}
const body = (s, W, S, p, A, L, i) => ({ chest: W[i] / s, hem: W[i] / s, shoulders: S[i] / s, neck: (S[i] - 2 * p[i]) / s, armhole: L[i] - A[i], length: L[i] });
{ // прямой рукав, 16 × 20
  const s = 1.6, W = [81, 87, 93, 102, 113, 121], S = [79, 83, 85, 94, 101, 109], p = [23, 25, 26, 29, 31, 35], A = [32, 34, 35, 36, 37, 38], L = [50, 52, 54, 56, 58, 60], top = [56, 58, 60, 64, 68, 70], cuff = [32, 32, 36, 36, 40, 40], sl = [54, 54, 54, 52, 51, 49];
  compare(8952, 'прямой рукав', 6, i => ({ ...body(s, W, S, p, A, L, i), cut: 'drop', gs: 16, gr: 20, neck_depth: 10, upper: top[i] / 2 / s, cuff: cuff[i] / 2 / s, sleeve: sl[i] }),
    (c, i) => [['перед', c.W, W[i], 1], ['плечи', c.W - 2 * c.arm, S[i], 1], ['плечо', c.sh, p[i], 1], ['верх рукава', c.c1, top[i], 2]]);
}
{
  const s = 1.6, W = [77, 83, 89, 95, 103, 113], S = [69, 75, 81, 85, 91, 101], p = [14, 17, 19, 21, 23, 28], A = [30, 31, 32, 33, 34, 35], L = [48, 50, 52, 54, 56, 58], top = [60, 62, 66, 70, 72, 76], cuff = [35, 35, 38, 38, 41, 41], sl = [50, 50, 50, 49, 48, 46];
  compare(9560, 'прямой рукав', 6, i => ({ ...body(s, W, S, p, A, L, i), cut: 'drop', gs: 16, gr: 20, neck_depth: 11, upper: top[i] / 2 / s, cuff: cuff[i] / 2 / s, sleeve: sl[i] }),
    (c, i) => [['перед', c.W, W[i], 1], ['плечи', c.W - 2 * c.arm, S[i], 1], ['плечо', c.sh, p[i], 1], ['верх рукава', c.c1, top[i], 3]]);
}
{ // втачной рукав, 23 × 30: высоту оката мы не вводим, она получается из длины проймы
  const s = 2.3, W = [94, 104, 114, 126, 140, 154], S = [76, 80, 86, 90, 94, 100], p = [22, 24, 25, 27, 27, 30], A = [34, 35, 36, 37, 38, 39], L = [52, 54, 56, 58, 60, 62], top = [76, 80, 84, 90, 96, 100], cuff = [56, 58, 62, 64, 68, 70], under = [50, 49, 48, 47, 45, 43], u = [4, 5, 6, 8, 10, 12];
  compare(2558, 'втачной рукав', 6, i => ({ ...body(s, W, S, p, A, L, i), cut: 'setin', gs: 23, gr: 30, neck_depth: 8, upper: top[i] / 2 / s, cuff: cuff[i] / 2 / s, sleeve: 58 }),
    (c, i) => [['перед', c.W, W[i], 1], ['плечо', c.sh, p[i], 1], ['ширина рукава', c.c1, top[i], 3], ['первый подрез', c.parts.back.rows.find(r => r.d.some(d => d[0] === 'off')).d.find(d => d[0] === 'off')[1], u[i], 2], ['высота оката, см', +(c.up / 3).toFixed(1), 58 - under[i], 2.5]]);
}
{ // круглая кокетка, 21 × 28; глубины кокетки в тексте схемы нет, взята обычная
  const s = 2.1, W = [84, 92, 100, 112, 124, 136], F = [76, 84, 90, 102, 112, 122], top = [68, 76, 84, 88, 92, 96], J = [272, 304, 328, 360, 384, 408], neck = [92, 94, 96, 96, 98, 100], A = [32, 34, 36, 36, 37, 36];
  compare(7898, 'кокетка', 6, i => ({ cut: 'yoke', gs: 21, gr: 28, chest: W[i] / s, hem: W[i] / s, shoulders: W[i] / s, neck: neck[i] / s / 2.2, neck_depth: 6, armhole: 21 + i, slope: 1, length: A[i] + 22 + i, upper: top[i] / 2 / s, cuff: 12, sleeve: 48 }),
    (c, i) => [['перед до кокетки', c.W - 2 * c.arm, F[i], 2], ['петель в круге', c.parts.yoke.cast, J[i], 8], ['подрез', c.arm, [4, 4, 5, 5, 6, 7][i], 1]]);
}
{ // реглан, 21 × 28: сверяем подрез и петли на спицах перед соединением
  const s = 2.1, W = [84, 92, 100, 112, 124, 136], top = [67, 77, 87, 89, 93, 97], J = [270, 306, 334, 362, 386, 418], neck = [96, 100, 104, 110, 116, 120], h = [60, 66, 68, 72, 78, 82];
  compare(8421, 'реглан', 6, i => ({ cut: 'raglan', gs: 21, gr: 28, chest: W[i] / s, hem: W[i] / s, shoulders: W[i] / s, neck: neck[i] / s / 2.2, neck_depth: 6, armhole: h[i] / 2.8, length: 31 + h[i] / 2.8, upper: top[i] / 2 / s, cuff: 12, sleeve: 48 }),
    (c, i) => [['подрез', c.arm, [4, 4, 5, 5, 6, 6][i], 1], ['петель после подрезов', 2 * (c.W - 2 * c.arm) + 2 * (c.c1 - 2 * c.arm), J[i], 8]]);
}
process.exit(failed);
