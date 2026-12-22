// Чтение готовых схем. Файлы собираем здесь же: чужих схем в репозитории нет
const assert = require('node:assert/strict'), F = require('../web/formats.js'), text = (t, n) => F.read(Buffer.from(t), n), look = d => d.pieces[0].kinds.map(r => r.join('')).reverse();

// Knitspeak: стороны, повторы, убавки
assert.deepEqual(look(text('Row 1 (RS): *K2, p2; rep from * to last 2 sts, k2.\nRow 2 (WS): P2, *k2, p2; repeat from * to end.')), Array(2).fill('kkpp'.repeat(6) + 'kk'));
assert.deepEqual(look(text('Rows 1 and 3 (RS): *k1, p1; rep from * to end.\nRows 2 and 4: *p1, k1; rep from * to end.')).slice(2), ['kp'.repeat(12), 'pk'.repeat(12)].slice(0, 2).reverse().map((_, i) => i ? 'pk'.repeat(12) : 'kp'.repeat(12)));
assert.deepEqual(look(text('Cast on 10\nRow 1: ssk, k to last 2 sts, k2tog.\nRow 2: purl.')), ['kkkkkkkk', '/kkkkkk\\']);
assert.equal(look(text('Cast on 14 sts.\nRow 1 and all WS rows: purl.\nRow 2 (RS): k1, [yo, k2tog, k1, ssk, yo, k1] twice, k1.'))[0].length, 14);
assert.deepEqual(look(text('Round 1: *k3, p1; rep from * around.\nRound 2: knit.')), ['k'.repeat(24), 'pkkk'.repeat(6)]);
assert.throws(() => text('Row 1: k2, p2.\nRow 2: k3, p2.'), /не сходятся, ряд 2/);

// Свой файл и Knotty: туда и обратно без потерь
const A = { title: 'Проба & <1>', gauge: { s: 14.5, q: 22.5 }, colors: [[223, 90, 163], [158, 184, 42], [250, 250, 245]], pieces: [{ name: 'Перед', rows: [[0, 1, 1, 0, 2], [0, 0, 1, 2, 2], [0, 2, 1, 0, 0]], kinds: [[...'kpkpk'], [...'kkkkk'], [...'kpkkp']] }] };
for (const back of [F.save(A), F.toKnotty(A)]) { const d = text(back); assert.equal(d.title, A.title); assert.deepEqual(d.gauge, A.gauge); assert.deepEqual(d.colors, A.colors); assert.deepEqual(d.pieces[0].rows, A.pieces[0].rows); assert.deepEqual(d.pieces[0].kinds, A.pieces[0].kinds); }
assert.throws(() => text('{"format":"vyaz","version":1,"colors":[[1,2,3]],"pieces":[{"rows":[[5]]}]}'), /повреждён/); assert.throws(() => text('<pattern><row-data>'), /обрывается/);

// DesignaKnit: .stp зашифрован ключом из своего заголовка. Тот же файл из этого кода прочитал и DAKimport
{
  const W = 7, H = 5, rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (x * y) % 3)), pal = [[200, 30, 40], [30, 60, 200], [250, 240, 230]];
  const packed = rows.flatMap(r => { const o = []; for (let i = 0; i < r.length;) { let n = 1; while (r[i + n] === r[i]) n++; o.push(...n > 1 ? [128 | n, r[i]] : [r[i]]); i += n; } return o; }), word = v => [v & 255, v >> 8], set = (b, i, v) => { [b[i], b[i + 1]] = word(v); };
  const table = Buffer.alloc(71 * 25); pal.forEach((c, i) => { table[i * 25] = 16; c.forEach((v, k) => { table[i * 25 + 6 + k] = v; }); });
  const s = Buffer.alloc(0xF8); s.write('D7c', 'latin1'); set(s, 3, W); set(s, 5, H); s[0x20] = 9; set(s, 0x35, 777); set(s, 0x39, 1234); set(s, 0x3D, 55); set(s, 0x3F, 21); s.write('\x04Anna', 0x41, 'latin1'); s.write('\x05Vyazh', 0x60, 'latin1'); const key = F.stpKey(s), block = d => Buffer.from([...word(H), ...word(d.length), ...d.map((v, i) => v ^ key(i))]);
  const stp = F.read(Buffer.concat([s, block(packed), block(rows.flatMap(() => [128 | W, 1])), table]), 'a.stp'); if (process.env.STP) require('node:fs').writeFileSync(process.env.STP, Buffer.concat([s, block(packed), block(rows.flatMap(() => [128 | W, 1])), table]));
  assert.deepEqual(stp.pieces[0].rows, rows); assert.deepEqual(stp.colors, pal);
  const p = Buffer.alloc(0x165); p.write('D4C', 'latin1'); p.fill(255, 3, 131); [0, 1, 2].forEach(i => { p[3 + i] = i; pal[i].forEach((v, k) => { p[0x105 + 3 * i + 2 - k] = v; }); }); set(p, 0x13A, W); set(p, 0x13C, H);
  const pat = F.read(Buffer.concat([p, Buffer.from([...packed, 0, 0xFE])]), 'a.pat'); assert.deepEqual(pat.pieces[0].rows, rows); assert.deepEqual(pat.colors, pal); assert.throws(() => F.read(Buffer.concat([p, Buffer.from([1])]), 'a.pat'), /обрывается/);
}
assert.throws(() => F.read(Buffer.from('PK'), 'a.knt2'), /Export to Image/);

// knitout: резинка 2×1 и платочная вязка с переносом петель
{
  const k = (dir, f) => { const ix = [...Array(9).keys()]; return (dir < 0 ? ix.reverse() : ix).map(f).join('\n'); }, head = ';!knitout-2\n;;Carriers: 1 2\n;;Yarn-1: wool #aa3366\n', bed = i => i % 3 === 2 ? 'b' : 'f';
  let t = head + k(-1, i => `tuck - ${bed(i)}${i} 1`); for (let y = 0; y < 4; y++) t += '\n' + k(y % 2 ? -1 : 1, i => `knit ${y % 2 ? '-' : '+'} ${bed(i)}${i} 1`); const d = text(t); assert.deepEqual(look(d), Array(4).fill('kkpkkpkkp')); assert.deepEqual(d.colors, [[170, 51, 102]]);
  t = head + k(-1, i => `tuck - f${i} 1`); for (let y = 0; y < 4; y++) { const b = y % 2 ? 'b' : 'f', o = y % 2 ? 'f' : 'b'; t += '\n' + k(1, i => `knit + ${b}${i} 1`) + '\n' + k(1, i => `xfer ${b}${i} ${o}${i}`); } assert.deepEqual(look(text(t)), ['ppppppppp', 'kkkkkkkkk', 'ppppppppp', 'kkkkkkkkk']);
}

// Картинки: клетка-пиксель, сетка с подписью, чёрно-белая схема со значками и сужением
{
  const W = 24, H = 30, pal = [[223, 90, 163], [158, 184, 42], [50, 64, 74]], rows = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => Math.abs(x - 12) + Math.abs(y - 15) < 9 ? 1 : x === 3 && y % 4 ? 2 : 0));
  const blank = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(4 * w * h).fill(255) }), dot = (im, x, y, c) => { const p = 4 * (y * im.width + x); for (let k = 0; k < 3; k++) im.data[p + k] = c[k]; }, same = (d, want) => { const r = d.pieces[0].rows.slice().reverse(); assert.equal(r.length, want.length); assert.equal(r[0].length, want[0].length); r.forEach((q, y) => q.forEach((c, x) => assert.deepEqual(d.colors[c], want[y][x]))); }, want = rows.map(r => r.map(c => pal[c]));
  const px = blank(W, H); rows.forEach((r, y) => r.forEach((c, x) => dot(px, x, y, pal[c]))); same(F.image(px), want);
  const a = 13, b = 10, m = 37, g = blank(W * a + 2 * m, H * b + 2 * m); for (let y = 0; y <= H * b; y++) for (let x = 0; x <= W * a; x++) dot(g, m + x, m + y, x % a && y % b ? pal[rows[Math.floor(y / b)][Math.floor(x / a)]] : [90, 90, 90]); for (let y = 0; y < H; y += 2) for (let x = 0; x < 9; x++) dot(g, m + W * a + 8 + x, m + y * b + 5, [0, 0, 0]);
  const d = F.image(g); assert.equal(d.grid.how, 'grid'); same(d, want);
  const s = 14, n = blank(16 * s + 40, 20 * s + 40), own = (x, y) => y >= 0 && y < 20 && x >= (y > 11 ? 2 : 0) && x < (y > 11 ? 14 : 16), cross = (x, y) => own(x, y) && (x + y) % 5 === 0, bar = (x, y) => own(x, y) && !cross(x, y) && y === 7;
  for (let y = 0; y < 20; y++) for (let x = 0; x < 16; x++) if (own(x, y)) for (let i = 0; i <= s; i++) { for (const [u, v] of [[i, 0], [0, i], [i, s], [s, i]]) dot(n, 20 + x * s + u, 20 + y * s + v, [30, 30, 30]); if (cross(x, y) && i > 2 && i < 12) for (const w of [0, 1]) { dot(n, 20 + x * s + i + w, 20 + y * s + i, [0, 0, 0]); dot(n, 20 + x * s + i + w, 20 + y * s + s - i, [0, 0, 0]); } if (bar(x, y) && i > 3 && i < 11) for (const w of [6, 7, 8]) dot(n, 20 + x * s + i, 20 + y * s + w, [0, 0, 0]); }
  const z = F.image(n), r = z.pieces[0].rows.slice().reverse(); assert.equal(Object.keys(z.signs).length, 2, 'крестик и тире'); assert.deepEqual([r[0].length, r.length], [16, 20]); const X = r[0][0], B = r[7][0]; assert.notEqual(X, B); r.forEach((q, y) => q.forEach((c, x) => assert.equal(c, !own(x, y) ? -1 : cross(x, y) ? X : bar(x, y) ? B : c !== X && c !== B && c >= 0 ? c : 'чистая', `${x} ${y}`)));
}
console.log('форматы ok');
