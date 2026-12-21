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

// вещь на человеке: длина по телу. Манекены GarmentCode (sim): видимая длина в долях руки (две медианы отрезков) и настоящая длина
{
  const { onBody } = require('../web/body.js');
  const f = { group: 'w', wrist: 70.9, cross: 39 }, m = { group: 'm', wrist: 84.3, cross: 42.75 }; // таблица при обхвате 90 и 100, как у манекенов
  for (const [b, ratio, truth] of [[f, 0.848, 46.2], [f, 1.078, 57.8], [f, 1.418, 72.2], [f, 1.054, 57.8], [m, 0.968, 57.8], [m, 1.264, 72.2]])
    assert.ok(Math.abs(onBody({ ratio }, b) / truth - 1) < 0.025, `${ratio}: ${onBody({ ratio }, b)} против ${truth}`);
  assert.ok(onBody({ ratio: 1 }, person('w-XS')) < onBody({ ratio: 1 }, person('w-L'))); // у кого рука длиннее, тому и вещь длиннее
}
console.log('по телу ok');
