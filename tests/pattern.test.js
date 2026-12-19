// Перебор размеров: счёт петель должен сходиться в каждой схеме без ошибок
const { calc, check, back } = require('../web/pattern.js');
let n = 0, ok = 0, warn = 0, bad = [], worst = {};
const pick = a => a[Math.floor(rnd() * a.length)]; let z = 7; const rnd = () => (z = z * 16807 % 2147483647) / 2147483647, u = (a, b) => a + (b - a) * rnd();
for (; n < 40000; n++) {
  const chest = u(28, 80), m = { gs: pick([9, 11, 13, 16, 18, 21, 24, 28, 32]), gr: pick([12, 16, 18, 22, 25, 28, 34, 42]), chest, hem: chest * u(.8, 1.2), length: u(35, 95), shoulders: chest * u(.75, 1.05), neck: u(14, 30), neck_depth: u(2, 16), neck_back: u(0, 4), slope: u(0, 8), armhole: u(12, 32), sleeve: u(12, 65), cuff: u(6, 16), rib: u(2, 8) };
  const c = calc(m); if (c.err.length) { warn++; continue; }
  const b = check(c); if (b.length) bad.push([m, b[0]]); else ok++;
  const r = back(c); for (const k of ['length', 'chest', 'hem', 'sleeve', 'armhole']) worst[k] = Math.max(worst[k] || 0, Math.abs(r[k] - m[k]) * (k === 'chest' || k === 'hem' ? m.gs : m.gr) / 10);
}
console.log({ n, ok, 'отказ с объяснением': warn, 'не сошлось': bad.length, 'ошибка округления, петель или рядов': worst }); if (bad.length) { console.log(JSON.stringify(bad.slice(0, 4))); process.exit(1); }
