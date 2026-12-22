// Страница готовой схемы: файл → схема → полотно
const $ = i => document.getElementById(i), LETTERS = 'АБВГДЕЖЗИКЛМНПРСТУФЭ', name = i => LETTERS[i] || String(i + 1);
const rgb = c => `rgb(${c.join()})`, onto = c => c[0] * .3 + c[1] * .59 + c[2] * .11 > 130 ? '#000' : '#fff', chip = i => `<i class="y" style="background:${rgb(D.colors[i])};color:${onto(D.colors[i])}">${name(i)}</i>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), num = v => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
let D = null, at = 0, pages = [], im = null, area = null, file = '', turn = 0;
const say = (t, bad) => { $('say').textContent = t; $('say').classList.toggle('err', !!bad); };
const gauge = () => ({ s: num($('gs').value) || 20, q: num($('gr').value) || 27 });

async function open(f) {
  const mine = ++turn; file = f.name.replace(/\.\w+$/, ''); D = null; im = null; pages = []; area = null; at = 0; $('picture').hidden = $('right').hidden = $('result').hidden = true; $('notes').innerHTML = ''; $('app').classList.add('empty'); say('Открываю…');
  try {
    const bytes = await f.arrayBuffer(), head = new TextDecoder('latin1').decode(bytes.slice(0, 12));
    if (head.startsWith('%PDF')) { const d = new FormData(); d.append('file', f); const r = await fetch('api/pdf', { method: 'POST', body: d }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Formats.Unreadable(j.detail || 'PDF не открылся'); if (mine !== turn) return; pages = j.pages; return await page(0); }
    if (/^image\//.test(f.type) || /^(\x89PNG|\xff\xd8|GIF8|BM|RIFF)/.test(head)) { const u = URL.createObjectURL(f); pages = [u]; return await page(0); }
    const d = Formats.read(bytes, f.name); if (mine === turn) use(d);
  } catch (e) { if (mine === turn) say(e instanceof Formats.Unreadable ? e.message : 'Не получилось открыть файл: ' + e.message, true); }
}
async function page(i) {
  const g = new Image(); g.src = pages[i]; try { await g.decode(); } catch { throw new Formats.Unreadable('Картинка не открылась'); }
  const c = document.createElement('canvas'), k = Math.min(1, Math.sqrt(4e7 / (g.width * g.height))); c.width = Math.round(g.width * k); c.height = Math.round(g.height * k); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = k < 1; x.drawImage(g, 0, 0, c.width, c.height);
  im = x.getImageData(0, 0, c.width, c.height); area = null; $('picture').hidden = false; $('pages').innerHTML = pages.length > 1 ? pages.map((_, n) => `<button data-n="${n}" aria-pressed="${n === i}">Стр. ${n + 1}</button>`).join('') : ''; find();
}
// сетка на картинке; w и h: сколько клеток, если человек поправил
function find(w = 0, h = 0) {
  try { const d = Formats.image(im, { area, w, h }); use(d); if (!w) { $('nw').value = d.pieces[0].rows[0].length; $('nh').value = d.pieces[0].rows.length; } paint(d.grid); }
  catch (e) { D = null; $('right').hidden = $('result').hidden = true; $('notes').innerHTML = ''; paint(null); say(e instanceof Formats.Unreadable ? e.message : 'Не получилось прочитать картинку', true); }
}
function paint(grid, box = area) {
  const c = $('src'); if (!im) return; c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.putImageData(im, 0, 0); g.lineWidth = Math.max(2, im.width / 250);
  if (box) { g.strokeStyle = '#1f6feb'; g.setLineDash([g.lineWidth * 4, g.lineWidth * 3]); g.strokeRect(box[0], box[1], box[2] - box[0], box[3] - box[1]); g.setLineDash([]); } if (grid) { g.strokeStyle = '#e0302a'; g.strokeRect(grid.x, grid.y, grid.w, grid.h); }
}
function use(d) {
  D = d; at = Math.min(at, d.pieces.length - 1); if (d.gauge?.s > 0 && d.gauge?.q > 0) { $('gs').value = Math.round(d.gauge.s * 2) / 2; $('gr').value = Math.round(d.gauge.q * 2) / 2; } else { $('gs').value ||= 20; $('gr').value ||= 27; }
  $('app').classList.remove('empty'); $('right').hidden = $('result').hidden = false; const P = d.pieces[0]; say(`Прочитано: ${d.source}. ${P.rows[0].length} петель × ${P.rows.length} рядов, цветов: ${d.colors.length}`); $('title').textContent = d.title || file; $('notes').innerHTML = d.notes.map(n => `<p>${esc(n)}</p>`).join(''); show();
}
function show() {
  const P = D.pieces[at], g = gauge(), W = P.rows[0].length, H = P.rows.length; $('parts').innerHTML = D.pieces.length > 1 ? D.pieces.map((p, i) => `<button data-p="${i}" aria-pressed="${i === at}">${esc(p.name)}</button>`).join('') : '';
  $('size').textContent = `Полотно ${(W / g.s * 10).toFixed(1).replace('.', ',')} × ${(H / g.q * 10).toFixed(1).replace('.', ',')} см`; const n = D.colors.map(() => 0); P.rows.flat().forEach(c => { if (c >= 0) n[c]++; }); legend(n);
  asked();
  Cloth.draw($('cloth'), P, D.colors, { gauge: g, width: Math.max(900, W * 12) }); chart($('chart'), P, g); lines(P);
}
// цвет можно сменить, а значку на схеме ещё и назначить вид петли
const toHex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
function legend(n) {
  $('wool').innerHTML = n.map((k, i) => k ? `<li><input type="color" data-c="${i}" value="${toHex(D.colors[i])}" aria-label="Цвет ${name(i)}">${chip(i)}${D.signs?.[i] ? `<canvas data-s="${i}" width="44" height="44" aria-label="Значок на схеме"></canvas><select data-k="${i}" aria-label="Что значит значок">${Object.entries({ k: 'лицевая', p: 'изнаночная', o: 'накид', '/': 'убавка вправо', '\\': 'убавка влево', m: 'прибавка', s: 'снятая', c: 'коса' }).map(([v, t]) => `<option value="${esc(v)}"${(D.means?.[i] || 'k') === v ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}<span>${k} п.</span></li>` : '').join('');
  for (const c of $('wool').querySelectorAll('canvas')) { const [x, y, w, h] = D.signs[c.dataset.s], t = document.createElement('canvas'); t.width = Math.ceil(w); t.height = Math.ceil(h); t.getContext('2d').putImageData(im, -Math.round(x), -Math.round(y)); c.getContext('2d').drawImage(t, 0, 0, 44, 44); }
}
$('wool').onchange = e => { const c = e.target.dataset.c, k = e.target.dataset.k; if (c) D.colors[c] = e.target.value.slice(1).match(/../g).map(h => parseInt(h, 16)); if (k) { (D.means ||= {})[k] = e.target.value; for (const P of D.pieces) P.rows.forEach((r, y) => r.forEach((v, x) => { if (v === +k) P.kinds[y][x] = e.target.value; })); } if (c || k) show(); };
const SIGN = { p: '–', o: '○', '/': '╱', '\\': '╲', m: '+', s: 'V', c: '≈', b: '×' };
function chart(c, P, g) {
  const W = P.rows[0].length, H = P.rows.length, a = Math.max(3, Math.min(16, Math.floor(1100 / W))), b = Math.max(3, Math.round(a * Math.min(1.4, Math.max(.5, g.s / g.q)))), m = 34; c.width = W * a + 2 * m; c.height = H * b + 24; const x = c.getContext('2d'), ink = getComputedStyle(document.body).color; x.font = `${Math.min(12, Math.max(9, a))}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle';
  P.rows.forEach((r, y) => r.forEach((v, i) => { if (v < 0) return; const X = m + i * a, Y = (H - 1 - y) * b; x.fillStyle = rgb(D.colors[v]); x.fillRect(X, Y, a, b); const s = SIGN[P.kinds[y][i]]; if (s && a > 5) { x.fillStyle = onto(D.colors[v]); x.fillText(s, X + a / 2, Y + b / 2 + .5); } }));
  if (a > 3) { x.beginPath(); for (let i = 0; i <= W; i++) { x.moveTo(m + i * a + .5, 0); x.lineTo(m + i * a + .5, H * b); } for (let y = 0; y <= H; y++) { x.moveTo(m, y * b + .5); x.lineTo(m + W * a, y * b + .5); } x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 1; x.stroke(); }
  x.beginPath(); for (let i = 0; i <= W; i += 10) { const X = m + (W - i) * a + .5; x.moveTo(X, 0); x.lineTo(X, H * b); } for (let y = 0; y <= H; y += 10) { const Y = (H - y) * b + .5; x.moveTo(m, Y); x.lineTo(m + W * a, Y); } x.strokeStyle = 'rgba(0,0,0,.65)'; x.stroke(); x.fillStyle = ink; x.font = '11px system-ui';
  for (let y = 10; y <= H; y += 10) { x.fillText(y, m / 2, (H - y + .5) * b); x.fillText(y, m * 1.5 + W * a, (H - y + .5) * b); } for (let i = 10; i <= W; i += 10) x.fillText(i, m + (W - i + .5) * a, H * b + 13);
}
const WORDS = { k: 'лиц', p: 'изн', o: 'накид', '/': 'убавка вправо', '\\': 'убавка влево', m: 'прибавка', s: 'снять', c: 'коса', b: 'закрыть' }, OTHER = { k: 'p', p: 'k' };
// «1 лиц 1 изн 1 лиц 1 изн…» → (1 лиц 1 изн) × 12
function fold(run) {
  const key = run.map(r => r.join()), out = []; let i = 0;
  while (i < run.length) { let best = [1, 1]; for (let p = 1; p <= 12 && i + 2 * p <= run.length; p++) { let t = 1; while (i + (t + 1) * p <= run.length && key.slice(i, i + p).every((k, j) => k === key[i + t * p + j])) t++; if (t > 1 && t * p > best[0] * best[1]) best = [p, t]; }
    const [p, t] = best; if (t > 1) { out.push({ runs: run.slice(i, i + p), times: t }); i += p * t; } else { const l = out.at(-1); l && l.times === 1 ? l.runs.push(run[i]) : out.push({ runs: [run[i]], times: 1 }); i++; } }
  return out;
}
function lines(P) {
  const one = D.colors.length < 2; $('order').textContent = P.round ? 'По кругу, все ряды лицевые, справа налево.' : P.back ? 'Нечётные ряды изнаночные, слева направо. Чётные лицевые, справа налево.' : 'Нечётные ряды лицевые, справа налево. Чётные изнаночные, слева направо.'; $('lines').innerHTML = P.rows.map((r, y) => { const ws = !P.round && (y % 2 === 1) !== !!P.back, run = []; for (let j = 0; j < r.length; j++) { const x = ws ? j : r.length - 1 - j; if (r[x] < 0) continue; const k0 = P.kinds[y][x], k = ws ? OTHER[k0] || k0 : k0, l = run.at(-1); l && l[0] === k && l[1] === r[x] ? l[2]++ : run.push([k, r[x], 1]); }
    return `<li>${fold(run).map(f => { const t = f.runs.map(([k, c, n], i, a) => `<span class="nb">${one ? '' : chip(c)}${n}${i && a[i - 1][0] === k ? '' : ' ' + WORDS[k]}</span>`).join(' '); return f.times > 1 ? `(${t}) × ${f.times}` : t; }).join(' ')}</li>`; }).join('');
}
function give(blob, ext) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(D.title || file || 'схема').replace(/[\\/:*?"<>|]/g, ' ').trim()}${D.pieces.length > 1 && ext !== '.json' ? ' ' + D.pieces[at].name : ''}${ext}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.n) page(+b.dataset.n).catch(x => say(x.message, true)); if (b.dataset.p) { at = +b.dataset.p; show(); }
  if (b.id === 'whole') { area = null; find(); } if (!b.dataset.save || !D) return; const P = D.pieces[at], out = { ...D, title: D.title || file, gauge: gauge() };
  if (b.dataset.save === 'render') $('cloth').toBlob(x => give(x, ' полотно.png')); if (b.dataset.save === 'xml') give(new Blob([Formats.toKnotty(out, at)], { type: 'application/xml' }), '.xml'); if (b.dataset.save === 'json') give(new Blob([Formats.save(out)], { type: 'application/json' }), '.json');
  if (b.dataset.save === 'png') { const c = document.createElement('canvas'), H = P.rows.length; c.width = P.rows[0].length; c.height = H; const g = c.getContext('2d'); P.rows.forEach((r, y) => r.forEach((v, x) => { if (v >= 0) { g.fillStyle = rgb(D.colors[v]); g.fillRect(x, H - 1 - y, 1, 1); } })); c.toBlob(x => give(x, '.png')); } // клетка = пиксель, так схемы читают и другие программы
});
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) open(f); };
for (const t of ['dragover', 'dragleave', 'drop']) document.addEventListener(t, e => { e.preventDefault(); $('drop').classList.toggle('on', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0]) open(e.dataTransfer.files[0]); });
$('gs').oninput = $('gr').oninput = () => { if (D) show(); }; $('nw').onchange = $('nh').onchange = () => { const w = Math.round(num($('nw').value)), h = Math.round(num($('nh').value)); if (im && w && h && w <= 1000 && h <= 3000) find(w, h); };
let from = null; const spot = e => { const r = $('src').getBoundingClientRect(); return [Math.max(0, Math.min(im.width, (e.clientX - r.left) * im.width / r.width)), Math.max(0, Math.min(im.height, (e.clientY - r.top) * im.height / r.height))]; }, frame = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
$('src').onpointerdown = e => { if (im) { from = spot(e); $('src').setPointerCapture(e.pointerId); } }; $('src').onpointermove = e => { if (from) paint(null, frame(from, spot(e))); }; $('src').onpointercancel = () => { from = null; paint(D?.grid); };
$('src').onpointerup = e => { if (!from) return; const b = frame(from, spot(e)); from = null; if (b[2] - b[0] > 8 && b[3] - b[1] > 8) { area = b.map(Math.round); find(); } else paint(D?.grid); };

// ---------- на фигуре ----------
// Наш файл хранит размеры вещи: надеваем её саму. Чужую схему кладём рисунком на обычный свитер выбранного размера с плотностью схемы
$('who').innerHTML = Object.entries(Body.TABLE).map(([g, [t, r]]) => `<optgroup label="${t}">${r.map(v => `<option value="${g}-${v[0]}">${v[0]}</option>`).join('')}</optgroup>`).join(''); $('who').value = 'w-M';
const KEYS3 = { 'Перед': 'front', 'Левая полочка': 'left', 'Правая полочка': 'right', 'Спинка': 'back', 'Рукав 1': 's1', 'Рукав 2': 's2', 'Кокетка': 'yoke' };
function whole() { // те же петли, что в файле, иначе не считаем своим
  if (!D.sizes?.cut) return null; const K = Pattern.calc(D.sizes); if (K.err.length) return null; K.collar = +D.sizes.collar || 0; const cells = {};
  for (const p of D.pieces) { const k = KEYS3[p.name], P = K.parts[k?.[0] === 's' ? 'sleeve' : k]; if (!P || P.W !== p.rows[0].length || P.rows.length !== p.rows.length) return null; cells[k] = p.rows; } return cells.back ? { K, cells } : null;
}
function plain() {
  const b = Body.person($('who').value), g = gauge(), kid = b.group === 'c', cut = $('cut').value, chest = (b.chest + (kid ? 8 : 10)) / 2, shoulders = cut === 'drop' ? chest : Math.min(chest - 3, b.cross + 1), armhole = b.armhole + 2, P = D.pieces[at], H = P.rows.length, W = P.rows[0].length;
  const m = { cut, front: 'solid', neckline: 'round', gs: g.s, gr: g.q, chest, hem: chest, length: b.chest * .22 + (kid ? 26 : b.group === 'm' ? 44 : 38), shoulders, neck: b.cross * .5, neck_depth: kid ? 5 : 8, neck_back: 2, slope: kid ? 2.5 : 4, armhole, upper: Math.min(armhole, b.upper / 2 + 3), sleeve: b.wrist - shoulders / 2 - (cut === 'raglan' || cut === 'yoke' ? 1 : 0), cuff: b.upper * .36, puff: 0, rib: kid ? 3 : 5, collar: kid ? 2 : 3, band: 3 };
  const K = Pattern.calc(m); if (K.err.length) return { error: 'С такой плотностью свитер не складывается: ' + K.err[0] }; K.collar = m.collar; const n = D.colors.map(() => 0); P.rows.flat().forEach(c => { if (c >= 0) n[c]++; }); const main = n.indexOf(Math.max(...n)), all = $('spread').value === 'all', cells = {};
  for (const [k, Q] of Object.entries({ ...K.parts, s1: K.parts.sleeve, s2: K.parts.sleeve })) { if (k === 'sleeve' || !Q) continue; const x0 = Math.round(Q.W / 2 - W / 2), y0 = all ? K.rib : Math.max(K.rib, Math.round((K.A - K.rib) * .5 + K.rib - H * .35)), lift = k === 'yoke' ? K.A + 1 : 0; cells[k] = Q.rows.map((r, y) => Array.from({ length: Q.W }, (_, x) => { const u = x - x0, v = y + lift - y0; if (r.rib || (!all && (k !== 'front' || u < 0 || u >= W || v < 0 || v >= H))) return main; const c = P.rows[((v % H) + H) % H][((u % W) + W) % W]; return c < 0 ? main : c; })); }
  return { K, cells, who: { group: b.group, chest: b.chest, arm: b.wrist } };
}
const worn = View3D.mount($('worn'), () => { if (!D) return { error: 'Сначала откройте схему' }; const w = whole(), r = w || plain(); return r.error ? r : { ...r, colors: D.colors }; });
const asked = () => { const w = D && whole(); $('base').hidden = !!w; $('plain').textContent = w ? 'В файле есть размеры, показываем саму вещь.' : 'Рисунок со схемы ляжет на обычный свитер. Размеры свитера условные: вязать по нему нельзя, это примерка рисунка.'; worn.stale(); };
for (const i of ['who', 'cut', 'spread']) $(i).onchange = asked;
