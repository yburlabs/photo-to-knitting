// Цвета: нарисованные полосы и пятно с шумом и тенью должны вернуться теми же
const Color = require('../web/color.js'), { paint } = Color, assert = require('node:assert');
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

// Вышитая надпись: рисуем полотно из галочек с тенью, бликом, волной и размытием, потом читаем её обратно по петлям
{
  const FONT = { m: ['.11.11.', '1..1..1', '1..1..1', '1..1..1', '1..1..1'], o: ['.11.', '1..1', '1..1', '1..1', '.11.'], t: ['.1.', '111', '.1.', '.1.', '.1.'], h: ['1...', '11..', '1.1.', '1..1', '1..1'], e: ['.11.', '1..1', '1111', '1...', '.111'], l: ['1', '1', '1', '1', '1'], r: ['1.11', '11..', '1...', '1...', '1...'] };
  const YARN = { m: [75, 175, 95], o: [245, 238, 245], t: [240, 195, 50], h: [45, 70, 180], e: [190, 212, 240], l: [45, 65, 72], r: [235, 85, 45] }, W = 60, T = 60, A = 13.4, B = 8.4, back = [215, 75, 150];
  const want = Array.from({ length: T }, () => Array(W).fill('.')); let x0 = 8; for (const c of 'mothelr') { FONT[c].forEach((r, y) => [...r].forEach((v, x) => { if (v === '1') want[14 + y][x0 + x] = c; })); x0 += FONT[c][0].length + 1; }
  for (let y = 30; y < 48; y++) for (let x = 20; x < 40; x++) if (Math.abs(x - 30) + Math.abs(y - 39) < 9) want[y][x] = x < 30 ? 'h' : 't'; // ввязанный ромб из двух цветов
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; let worst = 0;
  for (const [wave, dx, dy] of [[0, 0, 0], [.25, .3, .2], [.3, -.3, -.4]]) {
    const w = Math.round(W * A), h = Math.round(T * B), raw = new Float32Array(w * h * 3), data = new Uint8ClampedArray(w * h * 4);
    for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) {
      const u = (X + .5) / A + dx + wave * Math.sin(Y / h * 5), x = Math.floor(u), i = u - x - .5, v = (Y + .5) / B + dy + wave * Math.sin(X / w * 6) - .85 * (.5 - 2 * Math.abs(i)), y = Math.floor(v), c = YARN[want[y]?.[x]] || back;
      const light = (.75 + .25 * Math.cos(i * 12.6)) * (.8 + .2 * Math.sin((v - y) * 3.14)) * (.62 + .5 * X / w); for (let k = 0; k < 3; k++) raw[3 * (Y * w + X) + k] = c[k] * light; }
    for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) { for (let k = 0; k < 3; k++) { let s = 0, n = 0; for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) { const a = X + i, b = Y + j, g = Math.exp(-(i * i + j * j) / 3); if (a >= 0 && b >= 0 && a < w && b < h) { s += g * raw[3 * (b * w + a) + k]; n += g; } } data[4 * (Y * w + X) + k] = s / n + 8 * (rnd() - .5); } data[4 * (Y * w + X) + 3] = 255; }
    const pick = Color.stitches({ width: w, height: h, data }, back, { W, T, stitch: A, row: B }), front = Array.from({ length: T }, (_, i) => Array.from({ length: W }, (_, x) => pick(x + .5 - W / 2, T - i - .5)));
    const z = Color.paint({ front: Color.settle(front) }, 'picture', 20), got = z.cells.front.slice().reverse();
    let best = Infinity; for (const sy of [-1, 0, 1]) for (const sx of [-1, 0, 1]) { let bad = 0; for (let y = 2; y < T - 2; y++) for (let x = 2; x < W - 2; x++) if ((got[y + sy][x + sx] > 0) !== (want[y][x] !== '.')) bad++; if (bad < best) best = bad; }
    if (process.env.SHOW) console.log(best, got.slice(12, 50).map(r => r.map(v => v ? v.toString(36) : '.').join('')).join('\n'));
    worst = Math.max(worst, best); const near = c => Math.min(...z.colors.map(p => Math.acos(Math.min(1, p.reduce((t, v, i) => t + v * c[i], 0) / Math.hypot(...p) / Math.hypot(...c))) * 57.3)); // тень меняет яркость, сравниваем оттенок
    for (const k of Object.keys(YARN)) assert(near(YARN[k]) < 12, `пропал цвет буквы ${k}: ${near(YARN[k]).toFixed(1)}`);
  }
  console.log('надпись: неверных петель из', W * T, '—', worst); assert(worst <= 6, 'надпись читается с ошибками');
}

// Граница двух ниток: в клетке видны обе, среднее похоже на третью пряжу. Лишнего цвета на схеме быть не должно, клетка достаётся той нитке, которой больше
{
  const back = [215, 75, 150], lime = [158, 184, 42], white = [239, 248, 212], mix = lime.map((v, i) => Math.round((v + white[i]) / 2)), W = 40, T = 40;
  const own = [...back, 0, 0, []], yarn = c => [...c, 1, 1, Array(20).fill(c)], both = n => [...mix, 1, 1, [...Array(n).fill(lime), ...Array(20 - n).fill(white)]];
  const front = Array.from({ length: T }, (_, y) => Array.from({ length: W }, (_, x) => y < 8 || y > 31 || x < 8 || x > 31 ? own : x < 20 ? yarn(lime) : x > 20 ? yarn(white) : both(y % 2 ? 14 : 6)));
  const z = Color.paint({ front }, 'picture', 20), f = z.cells.front;
  assert.equal(z.colors.length, 3, 'смесь двух ниток попала на схему отдельным цветом');
  for (let y = 9; y < 31; y++) assert.equal(f[y][20], f[y][y % 2 ? 12 : 28], `ряд ${y}: клетка на границе не у своей нитки`);
}
// Две одинаковые буквы: у второй одна петля ушла в складку, дополняем по первой
{
  const back = [215, 75, 150], E = ['.11.', '1..1', '1111', '1...', '1...', '.11.'], blue = [60, 80, 190], red = [200, 30, 30], own = [...back, 0, 0, []];
  const front = Array.from({ length: 40 }, () => Array.from({ length: 40 }, () => own)); const put = (c, x0, skip) => E.forEach((r, y) => [...r].forEach((v, x) => { if (v === '1' && !(skip && y === 2 && x === 3)) front[15 + y][x0 + x] = [...c, 1, 1, Array(20).fill(c)]; }));
  put(blue, 8); put(red, 20, true); const f = Color.paint({ front }, 'picture', 20).cells.front;
  assert.ok(f[17][23] > 0 && f[17][23] === f[17][20], 'петля буквы не дополнена'); assert.equal(f[17][24], 0);
}
