// Цвета: нарисованные полосы и пятно с шумом и тенью должны вернуться теми же
const { paint } = require('../web/color.js'), assert = require('node:assert');
let z = 5; const rnd = () => (z = z * 16807 % 2147483647) / 2147483647;
const noisy = (c, y) => c.map(v => Math.max(0, Math.min(255, v * (1 - .15 * Math.sin(y / 9) ** 2) + (rnd() - .5) * 24)));
const A = [40, 60, 120], B = [235, 230, 220], C = [180, 40, 50], H = 80, W = 50;
const want = Array.from({ length: H }, (_, y) => (y >> 3) % 2), rows = want.map((k, y) => Array.from({ length: W }, (_, x) => x < 2 ? null : noisy(k ? B : A, y)));
const s = paint({ front: rows }, 'stripes', 2);
assert.equal(s.colors.length, 2);
const got = s.cells.front.map(r => r[10]), same = got.filter((v, i) => (v === got[0]) === (want[i] === want[0])).length;
assert.ok(same === H, `полосы: ${same} из ${H}`);
// те же полосы, снятые криво: наклон и волна
const bent = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => { const v = y + x * .25 + 2 * Math.sin(x / 9); return noisy((Math.floor(v / 8) % 2 + 2) % 2 ? B : A, y); }));
const b = paint({ front: bent }, 'stripes', 2).cells.front.map(r => r[0]), turns = b.filter((v, i) => i && v !== b[i - 1]).length;
assert.ok(turns >= 9 && turns <= 11, `кривые полосы: ${turns} смен цвета вместо 10`);
const spot = (x, y) => (x - 25) ** 2 + (y - 40) ** 2 < 150, pic = paint({ front: Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => noisy(spot(x, y) ? C : B, y))) }, 'picture', 3);
let ok = 0; pic.cells.front.forEach((r, y) => r.forEach((v, x) => { ok += (v === pic.cells.front[40][25]) === spot(x, y); }));
assert.ok(ok / H / W > .99, `пятно: ${ok / H / W}`);
assert.ok(paint({ front: Array.from({ length: H }, (_, y) => Array.from({ length: W }, () => noisy(A, y))) }, 'picture', 3) === null, 'гладкая вещь не должна получить рисунок');
console.log('цвета: полосы', same, 'из', H, 'пятно', (ok / H / W).toFixed(4));
