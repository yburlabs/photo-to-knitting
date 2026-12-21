// Одно фото, разные люди: любой размер и посадка должны дать схему, которая сходится и подходит телу
const { TABLE, person, width, scale, dress } = require('../web/body.js'), { calc, check } = require('../web/pattern.js'), assert = require('node:assert');
// мерки трёх вещей с фото в пикселях: свободный свитер, приталенный с длинным рукавом, футболка
const PHOTOS = {
  свитер: ['long', true, { length: 1154, chest: 1080, hem: 1080, shoulders: 1080, neck: 540, neck_depth: 80, neck_back: 21, slope: 120, armhole: 352, upper: 340, sleeve: 900, cuff: 230, puff: 230, collar: 84 }],
  узкий: ['long', false, { length: 600, chest: 430, hem: 400, shoulders: 400, neck: 190, neck_depth: 75, neck_back: 20, slope: 40, armhole: 190, upper: 150, sleeve: 560, cuff: 80, puff: 80, collar: 30 }],
  футболка: ['short', false, { length: 650, chest: 480, hem: 470, shoulders: 440, neck: 180, neck_depth: 80, neck_back: 20, slope: 35, armhole: 210, upper: 190, sleeve: 200, cuff: 170, puff: 170, collar: 25 }],
};
let all = 0, refused = {}; const fine = [];
for (const [g, [, sizes]] of Object.entries(TABLE)) for (const [photo, [kind, hidden, p]] of Object.entries(PHOTOS)) for (const cut of ['drop', 'raglan', 'setin', 'yoke', 'none']) for (const ease of [null, 2, 8, 13, 22]) {
  let last = 0;
  for (const [name] of sizes) {
    const b = person(`${g}-${name}`), m = { ...dress(p, b, ease, { cut, kind, hidden }), rib: 4, band: 3 };
    assert.ok(Math.abs(2 * m.chest - b.chest - (ease ?? scale(p, b, { kind, hidden }).ease)) < 1e-6, 'ширина не по размеру');
    if (g !== 'c') assert.ok(m.length > 48 && m.length < 88, `длина ${m.length.toFixed(0)} при размере ${name}`);
    assert.ok(2 * m.armhole >= b.upper, 'рука не пройдёт'); assert.ok(m.chest > last, 'размеры идут не по порядку'); last = m.chest;
    if (cut !== 'none' && (hidden || photo === 'узкий')) assert.ok(Math.abs(m.sleeve + m.shoulders / 2 - b.wrist) < 1e-6, 'длинный рукав не до запястья');
    if (cut !== 'none' && photo === 'футболка') assert.ok(m.sleeve + m.shoulders / 2 < b.wrist * .82, 'короткий рукав стал длинным');
    for (const [gs, gr] of [[14, 22], [20, 28], [28, 38]]) { all++; const c = calc({ ...m, cut, front: 'solid', neckline: 'round', gs, gr }); if (c.err.length) { const k = cut + ': ' + c.err[0]; refused[k] = (refused[k] || 0) + 1; } else { assert.deepEqual(check(c), []); fine.push(cut); } }
  }
}
assert.equal(person('own', { chest: 94, wrist: 72 }).cross, 40); assert.equal(person('own', { chest: 20 }), null); assert.equal(width(person('w-M'), 12), 53);
// посадку узнаём по фото: вещь шире тела на известную прибавку, снятая в любом масштабе
for (const want of [2, 10, 25]) { const chest = (94 + want) / 2 * 7, shoulders = chest * .9, p = { ...PHOTOS.узкий[2], chest, hem: chest, shoulders, sleeve: 72 * 7 - shoulders / 2, length: 58 * 7 }, z = scale(p, person('w-M')); assert.ok(Math.abs(z.ease - want) <= 1); assert.ok(Math.abs(dress(p, person('w-M'), null).length - 58) < 1); }
const part = fine.length / all; console.log('размеры людей: схем', fine.length, 'из', all, refused); assert.ok(part > .9, 'слишком много отказов');

// вещь на человеке: длина по телу. 27 фото манекенов GarmentCode (sim/calibrate.sh): тело как строка таблицы, видимая длина в долях руки,
// угол плеча, настоящая длина детали
{
  const { onBody } = require('../web/body.js');
  const DOLLS = [
    ['f80', 'w', 70.9, 39.0, 0.843, 47.5, 46.2], ['f100', 'w', 70.9, 39.0, 1.075, 48.1, 57.8], ['f125', 'w', 70.9, 39.0, 1.413, 48.4, 72.2],
    ['fw115', 'w', 70.9, 39.0, 1.059, 47.8, 57.8], ['m100', 'm', 84.3, 42.75, 0.968, 51.7, 57.8], ['m125', 'm', 84.3, 42.75, 1.260, 52.9, 72.2],
    ['fs100', 'w', 68.86, 37.33, 1.104, 44.4, 57.8], ['fs125', 'w', 68.86, 37.33, 1.451, 44.7, 72.2], ['fd100', 'w', 72.5, 40.0, 0.944, 51.8, 57.8],
    ['fd125', 'w', 72.5, 40.0, 1.208, 53.4, 72.2], ['md100', 'm', 87.7, 45.2, 0.915, 55.7, 57.8], ['md80', 'm', 87.7, 45.2, 0.660, 55.7, 46.2],
    ['t100', 'w', 72.4, 40.0, 0.930, 85.7, 57.8], ['t125', 'w', 72.4, 40.0, 1.203, 85.5, 72.2], ['mf100', 'w', 72.25, 40.0, 1.088, 45.1, 57.8],
    ['fd100 сверху', 'w', 72.5, 40.0, 0.996, 52.8, 57.8], ['fd100 35 мм', 'w', 72.5, 40.0, 0.956, 50.5, 57.8], ['fd100 85 мм', 'w', 72.5, 40.0, 0.933, 51.7, 57.8],
    ['fd100 вполоборота', 'w', 72.5, 40.0, 0.957, 49.8, 57.8], ['md100 сверху', 'm', 87.7, 45.2, 0.967, 55.5, 57.8], ['md100 35 мм', 'm', 87.7, 45.2, 0.903, 53.8, 57.8],
    ['md100 85 мм', 'm', 87.7, 45.2, 0.914, 56.0, 57.8], ['md100 вполоборота', 'm', 87.7, 45.2, 0.929, 53.3, 57.8], ['t100 сверху', 'w', 72.4, 40.0, 0.948, 87.2, 57.8],
    ['t100 35 мм', 'w', 72.4, 40.0, 0.932, 81.6, 57.8], ['t100 85 мм', 'w', 72.4, 40.0, 0.945, 87.3, 57.8], ['t100 вполоборота', 'w', 72.4, 40.0, 0.999, 88.5, 57.8]];
  const err = DOLLS.map(([name, group, wrist, cross, ratio, lift, truth]) => { const e = Math.abs(onBody({ ratio, lift }, { group, wrist, cross }) / truth - 1); assert.ok(e < 0.08, `${name}: ${(e * 100).toFixed(1)}%`); return e; }).sort((a, b) => a - b);
  assert.ok(err[err.length >> 1] < 0.02, 'в середине ошибка длины больше 2%');
  assert.ok(onBody({ ratio: 1 }, person('w-XS')) < onBody({ ratio: 1 }, person('w-L'))); // у кого рука длиннее, тому и вещь длиннее
}
// ширина на человеке: видимая ширина торса без рукавов в долях руки и настоящая ширина детали
{
  const { onBodyWidth } = require('../web/body.js');
  const DOLLS = [['f80', 'w', 70.9, 39.0, 0.738, 53.2], ['f100', 'w', 70.9, 39.0, 0.732, 53.2], ['f125', 'w', 70.9, 39.0, 0.779, 53.2], ['fw115', 'w', 70.9, 39.0, 0.836, 61.0],
    ['m100', 'm', 84.3, 42.75, 0.757, 58.4], ['m125', 'm', 84.3, 42.75, 0.731, 58.4], ['fs100', 'w', 68.86, 37.33, 0.730, 53.2], ['fs125', 'w', 68.86, 37.33, 0.763, 53.2],
    ['fd100', 'w', 72.5, 40.0, 0.749, 61.0], ['fd125', 'w', 72.5, 40.0, 0.780, 61.0], ['md100', 'm', 87.7, 45.2, 0.837, 66.4], ['md80', 'm', 87.7, 45.2, 0.843, 66.4],
    ['t100', 'w', 72.4, 40.0, 0.832, 55.8], ['t125', 'w', 72.4, 40.0, 0.766, 55.8], ['mf100', 'w', 72.25, 40.0, 0.737, 55.8], ['fd100 сверху', 'w', 72.5, 40.0, 0.755, 61.0],
    ['fd100 35 мм', 'w', 72.5, 40.0, 0.743, 61.0], ['fd100 85 мм', 'w', 72.5, 40.0, 0.742, 61.0], ['fd100 вполоборота', 'w', 72.5, 40.0, 0.704, 61.0],
    ['md100 сверху', 'm', 87.7, 45.2, 0.839, 66.4], ['md100 35 мм', 'm', 87.7, 45.2, 0.833, 66.4], ['md100 85 мм', 'm', 87.7, 45.2, 0.836, 66.4],
    ['md100 вполоборота', 'm', 87.7, 45.2, 0.813, 66.4], ['t100 сверху', 'w', 72.4, 40.0, 0.808, 55.8], ['t100 35 мм', 'w', 72.4, 40.0, 0.819, 55.8],
    ['t100 85 мм', 'w', 72.4, 40.0, 0.845, 55.8], ['t100 вполоборота', 'w', 72.4, 40.0, 0.842, 55.8]];
  const err = DOLLS.map(([name, group, wrist, cross, width, truth]) => { const e = Math.abs(onBodyWidth({ width }, { group, wrist, cross }) / truth - 1); assert.ok(e < 0.075, `${name}: ${(e * 100).toFixed(1)}%`); return e; }).sort((a, b) => a - b);
  assert.ok(err[err.length >> 1] < 0.045, 'в середине ошибка ширины больше 4,5%');
}
// пройма прямого рукава на человеке: ширина рукава поперёк плеча в долях руки и настоящая глубина проймы
{
  const { onBodyArmhole } = require('../web/body.js');
  const DOLLS = [['w', 70.9, 39.0, 0.259, 20.35], ['w', 70.9, 39.0, 0.262, 20.35], ['w', 70.9, 39.0, 0.269, 20.35], ['w', 70.9, 39.0, 0.265, 20.35], ['m', 84.3, 42.75, 0.247, 20.35],
    ['m', 84.3, 42.75, 0.244, 20.35], ['w', 68.86, 37.33, 0.272, 20.35], ['w', 68.86, 37.33, 0.263, 20.35], ['w', 72.5, 40.0, 0.234, 20.35], ['w', 72.5, 40.0, 0.231, 20.35],
    ['m', 87.7, 45.2, 0.227, 20.35], ['m', 87.7, 45.2, 0.225, 20.35], ['w', 72.4, 40.0, 0.252, 20.35], ['w', 72.4, 40.0, 0.255, 20.35], ['w', 72.25, 40.0, 0.291, 20.35],
    ['w', 70.9, 39.0, 0.208, 17], ['w', 70.9, 39.0, 0.314, 24], ['m', 84.3, 42.75, 0.267, 24], ['m', 84.3, 42.75, 0.197, 17], ['w', 72.5, 40.0, 0.252, 22], ['w', 72.4, 40.0, 0.233, 19],
    ['w', 72.5, 40.0, 0.239, 20.35], ['w', 72.5, 40.0, 0.233, 20.35], ['w', 72.5, 40.0, 0.234, 20.35], ['w', 72.5, 40.0, 0.237, 20.35], ['m', 87.7, 45.2, 0.230, 20.35],
    ['m', 87.7, 45.2, 0.227, 20.35], ['m', 87.7, 45.2, 0.226, 20.35], ['m', 87.7, 45.2, 0.229, 20.35], ['w', 72.4, 40.0, 0.253, 20.35], ['w', 72.4, 40.0, 0.259, 20.35],
    ['w', 72.4, 40.0, 0.260, 20.35], ['w', 72.4, 40.0, 0.275, 20.35]];
  const err = DOLLS.map(([group, wrist, cross, upper, truth]) => { const e = Math.abs(onBodyArmhole({ upper }, { group, wrist, cross }) / truth - 1); assert.ok(e < 0.11, `${upper}: ${(e * 100).toFixed(1)}%`); return e; }).sort((a, b) => a - b);
  assert.ok(err[err.length >> 1] < 0.03, 'в середине ошибка проймы больше 3%');
}
// горловина и манжета прямого рукава из пропорций: сверка с теми же схемами DROPS, что в published.test.js (петли / плотность)
{
  const { dropParts } = require('../web/body.js');
  const drops = [[1.6, [79, 83, 85, 94, 101, 109], [23, 25, 26, 29, 31, 35], [32, 34, 35, 36, 37, 38], [50, 52, 54, 56, 58, 60], [32, 32, 36, 36, 40, 40]],
    [1.6, [69, 75, 81, 85, 91, 101], [14, 17, 19, 21, 23, 28], [30, 31, 32, 33, 34, 35], [48, 50, 52, 54, 56, 58], [35, 35, 38, 38, 41, 41]]];
  for (const [s, S, p, A, L, C] of drops) S.forEach((_, i) => {
    const got = dropParts(L[i] - A[i]), neck = (S[i] - 2 * p[i]) / s, cuff = C[i] / 2 / s;
    assert.ok(Math.abs(got.cuff / cuff - 1) < 0.07, `манжета ${got.cuff} против ${cuff}`);
    assert.ok(Math.abs(got.neck / neck - 1) < 0.16, `горловина ${got.neck} против ${neck}`);
  });
}
// настоящие фото DROPS (garnstudio.com, pattern.php?id=…): признаки с фото и длина размера S по схеме. Модели обычно в S, но это не точно.
// Фото, где низ закрыт логотипом (271-5, 210-36, 223-22 второе) или руки за головой (223-22), страница не мерит, их здесь нет
{
  const { onBody, straight, blind, person } = require('../web/body.js');
  const S = person('w-S'), REAL = [['8952 рука на стене', 0.927, 27.9, 50], ['8952 рука согнута, вполоборота', 1.066, 34.8, 50], ['11105', 0.93, 9, 52],
    ['12560', 0.889, 12, 44], ['12756', 1.137, 16, 55], ['12756 руки перед собой', 1.16, 14, 55]];
  const err = REAL.map(([name, ratio, lift, truth]) => { const e = Math.abs(onBody({ ratio, lift }, S) / truth - 1); assert.ok(e < 0.15, `${name}: ${(e * 100).toFixed(1)}%`); return e; }).sort((a, b) => a - b);
  assert.ok(err[err.length >> 1] < 0.08, 'на настоящих фото в середине ошибка длины больше 8%');
  assert.ok(blind({ pose: ['cut'] }) && blind({ pose: ['raised', 'bent'] }) && !blind({ pose: ['bent', 'turned'] }) && !blind({}), 'закрытый низ и поднятые руки не мерим');
  assert.ok(!straight({ upper: 0.58 }) && !straight({ upper: 0.79 }), 'рукав-фонарик не прямой');
  assert.ok(straight({ upper: 0.314 }), 'самый широкий прямой рукав манекенов');
}
// несколько фото одной вещи: середина длин, выпадающие из трёх и больше откидываем, закрытый низ не мерим. Признаки с тех же фото DROPS
{
  const { many, onBody, person } = require('../web/body.js');
  const S = person('w-S'), SETS = [['8952', [[0.927, 27.9], [1.066, 34.8]], 50, 0.07], ['12756', [[1.137, 16.3], [1.16, 13.5], [1.081, 60.2], [1.086, 9.9]], 55, 0.07],
    ['12560', [[0.889, 12.2], [0.849, 7.7], [0.927, 10.7]], 44, 0.08], ['11105', [[0.93, 8.6], [0.925, 14.3]], 52, 0.08]];
  for (const [name, os, truth, tol] of SETS) { const r = many(os.map(([ratio, lift]) => ({ ratio, lift, pose: [] })), S).length; assert.ok(Math.abs(r.v / truth - 1) < tol, `${name}: ${r.v}`); }
  const r = many([{ ratio: 1, lift: 45 }, { ratio: 1.02, lift: 45 }, { ratio: 1.4, lift: 45 }, { ratio: 2, lift: 45, pose: ['cut'] }], S).length;
  assert.ok(r.n === 3 && r.off === 1 && Math.abs(r.v - onBody({ ratio: 1.01, lift: 45 }, S)) < 0.01, 'выпадающее откинуто, закрытый низ не мерили');
  assert.equal(many([{ ratio: 1, pose: ['raised'] }], S).length, null);
}
// горловина на человеке по виду горловины и спине человека: сверка с горловинами схем DROPS S–XXXL (петли / плотность) и розовым свитером
{
  const { neckOf, person } = require('../web/body.js');
  const SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL'], DROPS = [['8952', 'regular', [33, 33, 33, 36, 39, 39], 1.6], ['9545', 'narrow', [28, 28, 30, 32, 34, 36], 1.6],
    ['9560', 'wide', [41, 41, 43, 43, 45, 45], 1.6], ['10086', 'regular', [28, 30, 32], 1.4]];
  for (const [id, collar, st, s] of DROPS) st.forEach((n, i) => { const got = neckOf(person('w-' + SIZES[i]), collar); assert.ok(Math.abs(got / (n / s) - 1) < 0.13, `${id} ${SIZES[i]}: ${got} против ${n / s}`); });
  assert.ok(Math.abs(neckOf(person('w-M'), 'wide') / 28 - 1) < 0.05, 'розовый свитер');
  assert.equal(neckOf(person('w-M')), neckOf(person('w-M'), 'regular'));
}
// где кончается рукав: доля руки с фото переносится на руку того, для кого вяжем; от 0,8 — длинный, до запястья
{
  const { sleeveOn, person } = require('../web/body.js');
  const M = person('w-M'), sh = 40;
  assert.equal(sleeveOn(1.05, M, sh), M.wrist - sh / 2);
  assert.equal(sleeveOn(0.85, M, sh), M.wrist - sh / 2);
  const short = sleeveOn(0.5, M, sh) + sh / 2, arm = M.wrist - M.cross / 2;
  assert.ok(Math.abs(short - (M.cross / 2 + arm / 2)) < 0.01 && short < M.wrist - 15, `короткий рукав до локтя: ${short}`);
}
{
  const { wide, many, person } = require('../web/body.js');
  assert.ok(wide({ width: 0.6, pose: [] }) && !wide({ width: 0.6, pose: ['raised'] }) && !wide(null), 'ширина при поднятых руках не берётся');
  assert.equal(many([{ ratio: 1, width: 0.6, pose: ['raised'] }], person('w-S')).width, null);
}
console.log('по телу ok');
