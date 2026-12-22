// Вещь на фигуре: мерки тела точные, швы сходятся, полотно не тянется больше схемы, тело не торчит сквозь ткань
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), web = path.join(__dirname, '../web/'), Figure = require('../web/figure.js'), Wear = require('../web/wear.js'), { calc } = require('../web/pattern.js');
const b = fs.readFileSync(web + 'figure.bin'), F = Figure.open(JSON.parse(fs.readFileSync(web + 'figure.json')), b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
for (const [g, want] of [['w', { height: 172, chest: 98, waist: 80, hips: 104, arm: 75 }], ['w', { height: 158, chest: 84, waist: 66, hips: 92, arm: 68 }], ['m', { height: 184, chest: 100, waist: 85, hips: 102, arm: 88 }], ['c', { height: 120, chest: 63, waist: 58, hips: 66, arm: 53 }]]) { const s = F.shape(g, want).size; for (const k in want) assert.ok(Math.abs(s[k] - want[k]) < .6, `${g} ${k}: ${s[k]} вместо ${want[k]}`); }

const W = { gs: 20, gr: 28, chest: 52, hem: 50, length: 60, neck: 19, neck_depth: 8, neck_back: 2, slope: 4, armhole: 20, upper: 18, sleeve: 46, cuff: 10, rib: 5, collar: 3, puff: 0, band: 3 }, kid = { ...W, chest: 36, hem: 35, length: 40, neck: 14, neck_depth: 5, neck_back: 1, slope: 2, armhole: 15, upper: 12.5, sleeve: 33, cuff: 8, rib: 3 }, man = { ...W, chest: 58, hem: 56, length: 70, armhole: 24, upper: 21, sleeve: 50, cuff: 11 };
let n = 0; for (const [who, chest, m] of [['w', 94, W], ['m', 104, man], ['c', 63, kid]]) for (const cut of ['drop', 'setin', 'raglan', 'yoke', 'none']) for (const front of ['solid', 'open']) for (const neckline of ['round', 'v']) {
  if (who !== 'w' && (neckline === 'v' || front === 'open')) continue; // все сочетания на одной фигуре, на остальных только крой
  const K = calc({ ...m, cut, front, neckline, shoulders: cut === 'drop' ? m.chest : m.chest * .8, neck_depth: neckline === 'v' ? m.armhole : m.neck_depth }), name = [who, cut, front, neckline].join(' '); assert.equal(K.err.length, 0, name + ': ' + K.err[0]); K.collar = m.collar; const B = F.shape(who, { chest });
  if (cut === 'yoke' && neckline === 'v') { assert.throws(() => Wear.sew(K, B), /мысом/); continue; }
  const D = Wear.sew(K, B), X = Wear.drape(D, B); X.step(260); const c = X.check(), P = D.pos; n++;
  assert.ok(P.every(Number.isFinite), name); assert.ok(c.stretch[1] > .98 && c.stretch[1] < 1.03, `${name}: растяжение ${c.stretch}`); assert.ok(c.seam[1] < .6, `${name}: швы ${c.seam}`); assert.ok(c.inside < c.n * .004, `${name}: внутри тела ${c.inside}`);
  // не сползла: верх спинки у шеи, низ на своём месте
  const g = D.G.back, z = i => P[3 * (g.base + i) + 2], top = Math.max(...g.M.X.map((_, i) => z(i))), low = Math.min(...g.M.X.map((_, i) => z(i))), nape = B.V[3 * B.point.nape + 2]; if (cut !== 'yoke') { assert.ok(nape - top < 12, `${name}: сползла на ${(nape - top).toFixed(1)}`); assert.ok(Math.abs(top - low - m.length) < m.length * .14, `${name}: длина ${(top - low).toFixed(1)}`); }
}
console.log('на фигуре ok:', n);
