// Перебор размеров: счёт петель должен сходиться в каждой схеме без ошибок
const { calc, check, back } = require('../web/pattern.js');
let z = 7; const rnd = () => (z = z * 16807 % 2147483647) / 2147483647, u = (a, b) => a + (b - a) * rnd(), pick = a => a[Math.floor(rnd() * a.length)];
let failed = 0;
for (const cut of ['drop', 'raglan', 'setin', 'none', 'yoke']) for (const front of ['solid', 'open']) for (const neckline of ['round', 'v']) {
  let ok = 0, refused = 0; const bad = [], worst = {};
  for (let n = 0; n < 10000; n++) {
    const chest = u(28, 80), armhole = u(12, 32), m = { cut, front, neckline, band: u(1.5, 5), upper: armhole * u(.65, 1), gs: pick([9, 11, 13, 16, 18, 21, 24, 28, 32]), gr: pick([12, 16, 18, 22, 25, 28, 34, 42]), chest, hem: chest * u(.8, 1.2), length: u(35, 95), shoulders: chest * (cut === 'setin' || cut === 'none' ? u(.7, .88) : u(.75, 1.05)), neck: u(14, 30), neck_depth: u(2, neckline === "v" ? 45 : 20), neck_back: u(0, 4), slope: u(0, 8), armhole, sleeve: u(12, 65), cuff: u(6, 16), puff: rnd() < .4 ? u(10, 30) : 0, rib: u(2, 8) };
    const c = calc(m); if (c.err.length) { refused++; continue; }
    const b = check(c); if (b.length) bad.push([m, b[0]]); else ok++;
    const r = back(c); for (const k of ['length', 'chest', 'hem', 'sleeve', 'armhole']) worst[k] = +Math.max(worst[k] || 0, Math.abs(r[k] - m[k]) * (k === 'chest' || k === 'hem' ? m.gs : m.gr) / 10).toFixed(2);
  }
  console.log(cut, front, neckline, { ok, refused, bad: bad.length }, 'worst rounding in stitches or rows:', JSON.stringify(worst));
  if (bad.length) { failed = 1; console.log(JSON.stringify(bad.slice(0, 2))); }
  if (ok < 2500) { failed = 1; console.log('слишком много отказов'); }
}
// Проверка сама должна замечать порчу: ломаем укороченные ряды кокетки
for (const front of ['solid', 'open']) for (const [name, spoil] of Object.entries({ 'убран ряд': (y, i) => y.rows.splice(i + 1, 1), 'сдвинут поворот': (y, i) => { y.rows[i + 1].seg[0][1] += 3; }, 'лишняя пара': (y, i) => y.rows.splice(i, 0, y.rows[i], y.rows[i + 1]), 'не та высота': y => { y.low += 2; } })) {
  const c = calc({ cut: 'yoke', front, neckline: 'round', band: 3, upper: 18, gs: 20, gr: 28, chest: 50, hem: 48, length: 60, shoulders: 46, neck: 20, neck_depth: 8, neck_back: 2, slope: 4, armhole: 20, sleeve: 50, cuff: 10, rib: 5, collar: 3, puff: 0 }), y = c.parts.yoke;
  if (check(c).length || !y.pairs) { failed = 1; console.log('кокетка', front, 'не сошлась', check(c)); }
  spoil(y, y.rows.findIndex(r => r.short)); if (!check(c).length) { failed = 1; console.log('не замечено:', front, name); }
}
process.exit(failed);
