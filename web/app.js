const $ = i => document.getElementById(i), { calc, check, back, rowText, sum, pl } = Pattern;
const DIMS = { length: ['Длина', 25, 110], chest: ['Ширина под мышками', 20, 95], hem: ['Ширина низа', 20, 110], shoulders: ['Плечи, от края до края', 18, 95], neck: ['Ширина горловины', 8, 40], neck_depth: ['Горловина спереди, глубина', 1, 60], neck_back: ['Горловина сзади, глубина', 0, 8], slope: ['Скос плеча', 0, 12], armhole: ['Глубина проймы', 8, 45], sleeve: ['Рукав', 5, 80], upper: ['Ширина рукава вверху', 6, 45], cuff: ['Ширина манжеты', 5, 30], rib: ['Высота резинки', 0.5, 15], collar: ['Высота ворота', 1, 30], band: ['Ширина планки', 1, 10] };
const SHAPES = { cut: 'drop', front: 'solid', neckline: 'round' }, KEY = 'vyaz-2';
const FRONTS = { front: 'Перед', left: 'Левая полочка', right: 'Правая полочка' };
const list = () => [...Object.keys(FRONTS).filter(k => K.parts[k]).map(k => [k, FRONTS[k]]), ['back', 'Спинка'], ['s1', 'Рукав 1'], ['s2', 'Рукав 2']];
// мерка нужна только некоторым кроям
const used = k => k === 'upper' ? S.cut === 'raglan' : k === 'band' ? S.front === 'open' : k === 'collar' ? !(S.front === 'open' && S.neckline === 'v') : true;
const fresh = () => ({ img: null, taps: [], contour: null, fit: null, what: 'length', real: '', gs: 20, gr: 28, how: 'knit', ...SHAPES, own: {}, p: 'front', done: {} });
let S = fresh(), K = null, pid = null, sign = 1, busy = false, zoom = 0, turnNo = 0;
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.img) S = { ...S, ...o }; } catch { }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } }
const say = (t, bad) => { $('say').textContent = t; $('say').classList.toggle('err', !!bad); };

// ---------- фото и контур ----------
async function api(path, opt) {
  let r; try { r = await fetch('/api/' + path, opt); } catch { throw Error('Программа не отвечает. Проверьте, что она запущена'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = Error(typeof j.detail === 'string' ? j.detail : 'Программа споткнулась, посмотрите её окно'); e.code = r.status; throw e; }
  return j;
}
const post = o => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
async function toJpeg(src, quarter = 0) { // ужать и повернуть ещё в браузере
  const b = await createImageBitmap(src, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(b.width, b.height));
  const w = Math.round(b.width * k), h = Math.round(b.height * k), c = document.createElement('canvas');
  [c.width, c.height] = quarter ? [h, w] : [w, h];
  const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate(quarter * Math.PI / 2); x.drawImage(b, -w / 2, -h / 2, w, h);
  return { url: c.toDataURL('image/jpeg', .9), w: c.width, h: c.height };
}
async function upload() {
  const f = new FormData(); f.append('file', await (await fetch(S.img.url)).blob(), 'photo.jpg');
  pid = (await api('photo', { method: 'POST', body: f })).id;
}
async function work(text, fn) {
  if (busy) return; busy = true; $('stage').classList.add('busy'); say(text); lock();
  try { await fn(); } catch (e) { say(e.message, true); } finally { busy = false; $('stage').classList.remove('busy'); lock(); overlay(); save(); }
}
const lock = () => { for (const i of ['undo', 'turn', 'other']) $(i).disabled = busy || (i === 'undo' && !S.taps.length); };
async function take(src, quarter) {
  let im; try { im = await toJpeg(src, quarter); } catch { $('work').hidden ? alertDrop() : say('Не могу прочитать фото. Сохраните его как JPEG или PNG', true); return; }
  const keep = { what: S.what, gs: S.gs, gr: S.gr, how: S.how };
  S = { ...fresh(), ...keep, real: quarter ? S.real : '', img: im }; pid = null; K = null; show(); refresh();
  await work('Готовлю фото, это 5–20 секунд…', async () => { await upload(); say('Нажмите на вещь'); });
}
const alertDrop = () => { $('drop').querySelector('span').textContent = 'Не могу прочитать этот файл. Сохраните фото как JPEG или PNG'; };
async function cut() {
  await work('Вырезаю…', async () => {
    S.contour = S.fit = null; S.own = {};
    if (!S.taps.some(t => t[2])) { refresh(); return say('Нажмите на вещь'); }
    const go = () => api('cut', post({ id: pid, taps: S.taps }));
    let r; try { if (!pid) await upload(); r = await go(); } catch (e) { if (e.code === 422) S.taps.pop(); if (e.code !== 404) throw e; await upload(); r = await go(); }
    S.contour = r.contour; overlay(); say('Снимаю мерки…');
    S.fit = await api('fit/' + pid, { method: 'POST' });
    const side = { top: 'сверху', bottom: 'снизу', left: 'слева', right: 'справа' }, c = S.fit.cropped;
    if (c.length) say(`Вещь обрезана краем кадра ${c.map(x => side[x]).join(' и ')}: мерки там неверные`, true);
    else if (S.fit.iou < .92) say('Форма сложная, выкройка села неточно. Впишите размер и сравните пунктир с вещью, потом поправьте мерки', true);
    else say('Контур готов. Впишите размер, а лишнее или пропущенное поправьте тапом');
  });
  refresh();
}
$('stage').onclick = e => {
  if (busy) return; const b = $('img').getBoundingClientRect(), q = S.img.w / b.width;
  if (sign === 2) return lowest((e.clientX - b.left) * q, (e.clientY - b.top) * q);
  S.taps.push([Math.round((e.clientX - b.left) * q), Math.round((e.clientY - b.top) * q), sign]); cut();
};
// низ выреза на фото: глубина от шеи вдоль оси вещи
function lowest(x, y) {
  const P = S.fit.P, cmDeep = ((x - P.x) * -Math.sin(P.rot) + (y - P.y) * Math.cos(P.rot)) / cmPx(); mode(1);
  if (cmDeep < 1) return say('Низ выреза должен быть ниже плеч', true);
  S.own.neck_depth = Math.round(cmDeep * 2) / 2; refresh(); say(`Глубина выреза: ${cm(S.own.neck_depth)} см`);
}
const mode = v => { sign = v; $('low').setAttribute('aria-pressed', v === 2); $('more').setAttribute('aria-pressed', v === 1); $('less').setAttribute('aria-pressed', v === 0); };
$('more').onclick = () => mode(1); $('less').onclick = () => mode(0);
$('low').onclick = () => { mode(2); say('Нажмите на самую нижнюю точку выреза'); };
$('undo').onclick = () => { S.taps.pop(); cut(); };
$('turn').onclick = async () => { if (!busy) take(await (await fetch(S.img.url)).blob(), 1); };
$('other').onclick = () => $('file').click();
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && !busy) take(f); };
for (const t of ['dragover', 'dragleave', 'drop']) addEventListener(t, e => { e.preventDefault(); $('drop').classList.toggle('on', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0] && !busy) take(e.dataTransfer.files[0]); });

const line = (a, close = true) => 'M' + a.map(p => p.join(' ')).join('L') + (close ? 'Z' : '');
async function overlay() {
  if (!S.img) return; const { w, h } = S.img, r = Math.max(w, h) / 110, o = $('over'), no = ++turnNo; o.setAttribute('viewBox', `0 0 ${w} ${h}`);
  let s = S.contour ? `<path d="${line(S.contour)}" fill="#ff5a36" fill-opacity=".14" stroke="#ff5a36" stroke-width="${r * .35}"/>` : '';
  const dots = S.taps.map(([x, y, k]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${k ? '#fff' : '#17211f'}" stroke="${k ? '#17211f' : '#fff'}" stroke-width="${r * .35}"/>`).join('');
  o.innerHTML = s + dots; $('legend').hidden = !(S.contour && K && S.fit);
  if (!S.fit || !K) return;
  const q = cmPx(), b = back(K), px = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v * q]));
  try { const d = await api('outline', post({ P: S.fit.P, px, raglan: K.raglan, vee: K.vee })); if (no !== turnNo) return;
    o.innerHTML = s + [...d.parts.map(p => line(p)), line(d.neck, false)].map(p => `<path d="${p}" fill="none" stroke="#1769ff" stroke-width="${r * .4}" stroke-dasharray="${r * 1.4} ${r * .7}"/>`).join('') + dots;
  } catch { }
}

// ---------- мерки и расчёт ----------
const cmPx = () => S.fit.px[S.what] / +S.real; // пикселей в сантиметре
function fromPhoto() {
  const q = cmPx(), m = {}; for (const k in DIMS) if (k !== 'rib' && k !== 'band') m[k] = S.fit.px[k] / q;
  m.rib = Math.min(6, m.length * .08); m.band = 3; m.collar = Math.max(m.collar, 2.5); m.neck_back = Math.min(m.neck_back, 4); m.neck_depth = Math.max(m.neck_depth, m.neck_back);
  // мыс мельче ширины горловины не вяжут; точнее его показывают тапом
  if (S.neckline === 'v') m.neck_depth = Math.max(m.neck_depth, m.neck * .95);
  for (const k in m) m[k] = Math.round(m[k] * 2) / 2; m[S.what] = +S.real; return m;
}
const num = v => String(v).trim() !== '' && Number.isFinite(+v);
function refresh() {
  $('right').hidden = !S.fit; const ok = S.fit && num(S.real) && +S.real >= 10 && +S.real <= 150;
  const errs = [], warns = []; K = null;
  if (S.fit && num(S.real) && !ok) errs.push('Проверьте длину: от 10 до 150 см');
  const base = ok ? fromPhoto() : null, m = { ...base, ...S.own };
  document.querySelector('details').hidden = !ok;
  if (ok) {
    for (const k in DIMS) { const e = $('d_' + k); if (document.activeElement !== e) e.value = m[k]; e.parentElement.hidden = !used(k); }
    for (const [k, n, a, b] of [['gs', 'Петель в 10 см', 5, 50], ['gr', 'Рядов в 10 см', 5, 70]]) if (!num(S[k]) || +S[k] < a || +S[k] > b) errs.push(`${n}: от ${a} до ${b}`);
    for (const k in DIMS) if (used(k) && (!num(m[k]) || +m[k] < DIMS[k][1] || +m[k] > DIMS[k][2])) errs.push(`${DIMS[k][0]}: вышло ${String(m[k]).replace('.', ',')} см, а бывает от ${DIMS[k][1]} до ${DIMS[k][2]}`);
    if (!errs.length) {
      const c = calc({ ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, +v])), cut: S.cut, front: S.front, neckline: S.neckline, gs: +S.gs, gr: +S.gr });
      if (c.err.length) errs.push(...c.err); else if (check(c).length) errs.push('Счёт петель не сошёлся, не вяжите по этой схеме'); else { K = c; K.collar = +m.collar; warns.push(...c.warn); }
    }
  }
  $('msg').innerHTML = [...errs.map(t => `<p class="err">${t}</p>`), ...warns.map(t => `<p>${t}</p>`)].join('');
  $('low').hidden = !ok;
  $('result').hidden = $('nowbar').hidden = !K;
  if (K) { if (!list().some(l => l[0] === S.p)) S.p = list()[0][0]; pieces(); steps(); draw(); }
  overlay(); save();
}
$('dims').innerHTML = Object.entries(DIMS).map(([k, [t]]) => `<label><span>${t}</span><input id="d_${k}" type="number" inputmode="decimal" step="0.5"></label>`).join('');
for (const k in DIMS) $('d_' + k).oninput = e => { S.own[k] = e.target.value; refresh(); };
for (const k of ['what', 'real', 'gs', 'gr', 'how', ...Object.keys(SHAPES)]) $(k).oninput = e => { S[k] = e.target.value; if (k === 'what' || k === 'real') S.own = {}; if (k === 'front') S.done = { ...S.done, front: 0, left: 0, right: 0 }; refresh(); };
$('reset').onclick = () => { S.own = {}; refresh(); };

// ---------- выкройка ----------
const cm = v => String(Math.round(v * 2) / 2).replace('.', ',');
function pieces() {
  const { s, q } = K, mx = Math.max(K.T / q, K.L / q), wide = Math.max(K.W, K.H) / s, k = Math.min(210 / mx, 200 / wide);
  const mk = (title, P, extra) => {
    const w = P.W / s * k, h = P.rows.length / q * k, x0 = 160 - w / 2, y = r => 34 + h - r / q * k, X = a => x0 + a / s * k, L = [], R = [], A = [], B = [];
    P.rows.forEach((r, i) => { const a = r.seg[0], z = r.seg.at(-1); L.push([X(a[0]), y(i)], [X(a[0]), y(i + 1)]); R.push([X(z[1]), y(i)], [X(z[1]), y(i + 1)]); if (r.seg.length > 1) { A.push([X(a[1]), y(i)], [X(a[1]), y(i + 1)]); B.push([X(z[0]), y(i)], [X(z[0]), y(i + 1)]); } });
    const pts = [...L, ...A.reverse(), ...B, ...R.reverse()].map(p => p.map(v => +v.toFixed(1))), c = P.rows[0].seg[0];
    return `<div><h3>${title}</h3><svg viewBox="0 0 320 290" role="img" aria-label="${title}: размеры"><path d="${line(pts)}" fill="var(--yarn)" fill-opacity=".3" stroke="var(--hot)" stroke-width="2"/>${extra({ x0, w, h, X, y, c })}</svg></div>`;
  };
  const h = (a, b, y, t, dy) => `<path d="M${a} ${y}H${b}" stroke="var(--soft)"/><text x="${(a + b) / 2}" y="${y + dy}" text-anchor="middle">${t}</text>`;
  const v = (x, a, b, t, side) => `<path d="M${x} ${a}V${b}" stroke="var(--soft)"/><text x="${x + side * 6}" y="${(a + b) / 2 + 5}" text-anchor="${side < 0 ? 'end' : 'start'}">${t}</text>`;
  const cast = g => h(g.X(g.c[0]), g.X(g.c[1]), 34 + g.h + 8, cm((g.c[1] - g.c[0]) / s), 19), tall = g => v(g.x0 - 10, 34, 34 + g.h, cm(K.T / q), -1), arm = g => v(g.x0 + g.w + 10, g.y(K.T - K.sd), g.y(K.A - 1), cm(K.ah / q), 1);
  const chest = (g, n) => `<text x="160" y="${g.y(K.A - 1) + 24}" text-anchor="middle">${cm(n / s)}</text>`, span = (n, t) => h(160 - n / s * k / 2, 160 + n / s * k / 2, 26, cm(n / s), -6);
  const body = n => g => cast(g) + tall(g) + arm(g) + span(n) + chest(g, K.W), P = K.parts, F = K.neck.mid + 2 * K.neck.dec;
  $('pcs').innerHTML = (P.front ? mk('Перед', P.front, body(F)) : mk('Левая полочка', P.left, g => cast(g) + tall(g) + arm(g) + chest(g, (K.W - K.gap) / 2)) + mk('Правая полочка', P.right, g => cast(g) + tall(g) + arm(g) + chest(g, (K.W - K.gap) / 2)))
    + mk('Спинка', P.back, body(K.raglan ? K.B : K.NK))
    + mk('Рукав, 2 детали', P.sleeve, g => span(K.raglan ? K.t : K.c1) + v(g.x0 - 10, 34, 34 + g.h, cm(K.L / q), -1) + cast(g) + (K.raglan ? v(g.x0 + g.w + 10, 34, g.y(K.under), cm(K.ah / q), 1) + `<text x="160" y="${g.y(K.under) + 22}" text-anchor="middle">${cm(K.c1 / s)}</text>` : ''));
  $('pcs').dataset.n = $('pcs').children.length;
  const [r, gg, b] = yarn(); document.documentElement.style.setProperty('--yarn', `rgb(${r},${gg},${b})`);
}
// совсем чёрную пряжу высветляем, иначе сетки не видно
const yarn = () => { const c = S.fit.color, l = c[0] * .3 + c[1] * .59 + c[2] * .11; return l < 70 ? c.map(v => Math.round(v * .6 + 55)) : c; };
const hook = () => S.how === 'hook';
function steps() {
  const n = k => `${k} ${hook() ? pl(k, 'столбик', 'столбика', 'столбиков') : pl(k)}`, rib = hook() ? 'столбиками без накида' : 'резинкой 1×1', end = hook() ? '' : ', закройте свободно';
  const out = ['Отпарьте детали и дайте высохнуть по размерам выкройки.'];
  if (K.raglan) out.push('Сшейте четыре шва реглана: скос рукава к скосу переда и спинки, ряд к ряду. Подрезы сшейте друг с другом.'); else out.push('Сшейте оба плеча.');
  const high = (K.neck.K - 1) / K.q, holes = Math.max(3, Math.round(high / 8) + 1), buttons = `на второй планке посередине сделайте ${holes} ${pl(holes, 'петлю', 'петли', 'петель')} для пуговиц на равном расстоянии`;
  if (K.open && K.vee) out.push(`Планка одной полосой: поднимите по краю ${n(2 * K.edge + 2 * Math.round(K.neck.nd * .75) + K.rim)} вверх по правой полочке, вокруг шеи и вниз по левой. Свяжите ${cm(+K.m.band)} см ${rib}${end}. По дороге посередине полосы сделайте ${holes} ${pl(holes, 'петлю', 'петли', 'петель')} для пуговиц ниже выреза.`);
  else {
    const band = Math.round(K.collar * K.q * .75);
    out.push(`Горловина: поднимите по краю ${n(K.pick)} и свяжите ${cm(K.collar)} см ${rib} ${K.open ? 'туда и обратно' : 'по кругу'}${end}.${K.vee ? ' В каждом втором ряду убавляйте 2 петли в середине мыса.' : ''}`);
    if (K.open) out.push(`Планки: вдоль каждой полочки вместе с краем ворота поднимите ${n(K.edge + band)}, свяжите ${cm(+K.m.band)} см ${rib}${end}; ${buttons}.`);
  }
  if (!K.raglan) out.push('Приложите середину верхнего края рукава к плечевому шву и пришейте рукав к боковому краю проймы' + (K.arm ? ', верх бокового края рукава к подрезу.' : ' между маркерами.'));
  out.push('Сшейте бока и рукава одним швом, спрячьте концы нитей.');
  if (K.open) out.push('Пришейте пуговицы напротив петель.');
  $('steps').innerHTML = out.map(t => `<li>${t}</li>`).join('');
}

// ---------- ряды ----------
const part = (p = S.p) => K.parts[p[0] === 's' ? 'sleeve' : p], count = r => r.seg.map(([a, b]) => b - a).reverse().join(' + ');
function chart() {
  const P = part(), d = S.done[S.p] || 0, n = P.rows.length, cw = Math.max(3, ($('cbox').clientWidth - 60) / P.W) * (1 + zoom * .6), ch = cw * K.s / K.q, H = n * ch, W = P.W * cw + 58, c = $('chart');
  const r = Math.min(devicePixelRatio || 1, 2, 8000 / Math.max(W, H)); c.width = W * r; c.height = (H + 10) * r; c.style.width = W + 'px'; c.style.height = H + 10 + 'px';
  const x = c.getContext('2d'); x.scale(r, r); const css = getComputedStyle(document.body), ink = css.color, [a1, a2, a3] = yarn(), light = a1 * .3 + a2 * .59 + a3 * .11 > 110, mark = light ? '#000' : '#fff';
  P.rows.forEach((q, i) => { const y = 4 + H - (i + 1) * ch; for (const [a, b] of q.seg) { x.fillStyle = `rgb(${a1},${a2},${a3})`; x.fillRect(29 + a * cw, y, (b - a) * cw, ch + .5); if (q.rib && !hook()) { x.fillStyle = mark + '3'; for (let z = a; z < b; z += 2) x.fillRect(29 + z * cw, y, cw, ch + .5); } } });
  const net = (step, al, lw) => { x.strokeStyle = mark; x.globalAlpha = al; x.lineWidth = lw; x.beginPath(); P.rows.forEach((q, i) => { const y = 4 + H - i * ch; for (const [a, b] of q.seg) { if (i % step === 0) { x.moveTo(29 + a * cw, y); x.lineTo(29 + b * cw, y); } for (let z = a; z <= b; z++) if ((z - (P.W - 1) / 2) % step === 0) { x.moveTo(29 + z * cw, y); x.lineTo(29 + z * cw, y - ch); } } }); x.stroke(); x.globalAlpha = 1; };
  if (cw > 4.5) net(1, .22, .5); net(10, .6, .9);
  x.fillStyle = ink; x.font = '500 12px system-ui,sans-serif'; for (let a = 10; a <= n; a += 10) { const y = 8 + H - (a - .5) * ch; x.textAlign = 'right'; x.fillText(a, 25, y); x.textAlign = 'left'; x.fillText(a, 33 + P.W * cw, y); }
  x.fillStyle = css.backgroundColor; x.globalAlpha = .6; if (d) x.fillRect(29, 4 + H - d * ch, P.W * cw, d * ch); x.globalAlpha = 1;
  if (d < n) { x.strokeStyle = ink; x.lineWidth = 2; x.strokeRect(28, 4 + H - (d + 1) * ch - 1, P.W * cw + 2, ch + 2); }
  c._g = { H, ch }; return 4 + H - (d + 1) * ch;
}
function draw() {
  const P = part(), n = P.rows.length, d = S.done[S.p] = Math.min(S.done[S.p] || 0, n), name = list().find(l => l[0] === S.p)[1];
  $('pname').textContent = name;
  $('parts').innerHTML = list().map(([k, t]) => { const l = part(k).rows.length, q = Math.min(S.done[k] || 0, l); return `<button data-k="${k}" aria-pressed="${k === S.p}">${t}${q === l ? ' ✓' : q ? ` ${q}/${l}` : ''}</button>`; }).join('');
  $('rows').innerHTML = P.rows.map((r, i) => `<li><button data-i="${i}" aria-pressed="${i < d}" class="${r.d.length ? 'act' : ''}${i === d ? ' cur' : ''}"><span class="n">${i + 1}</span><span class="t">${rowText(P, i, S.how)}</span><span class="c">${count(r)}</span></button></li>`).join('');
  const y = chart(); $('cbox').scrollTop = y - $('cbox').clientHeight / 2; $('rbox').scrollTop = $('rows').children[Math.min(d, n - 1)].offsetTop - $('rbox').clientHeight / 2;
  const nx = list()[list().findIndex(l => l[0] === S.p) + 1], rest = `${hook() ? 'обрежьте нить' : `${P.last === 1 ? 'закройте последнюю' : 'закройте оставшиеся'} ${P.last} ${pl(P.last)}${P.rows.at(-1).seg.length > 1 ? ' с каждой стороны' : ''}`}`;
  $('now').innerHTML = d < n ? `<small>${name}, ряд ${d + 1} из ${n}, после него ${hook() ? 'столбиков' : 'петель'}: ${count(P.rows[d])}</small>${rowText(P, d, S.how)}` : `<small>${name}: ${rest}</small>${nx ? 'Дальше: ' + nx[1] : 'Все детали связаны, переходите к сборке'}`;
  $('ok').textContent = d < n || !nx ? 'Готово' : 'Дальше'; $('back').disabled = !d; $('back').style.opacity = d ? 1 : .45;
}
const to = n => { S.done[S.p] = Math.max(0, Math.min(part().rows.length, n)); draw(); save(); }, tap = i => to((S.done[S.p] || 0) === i + 1 ? i : i + 1);
$('parts').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { S.p = b.dataset.k; draw(); save(); document.querySelector(`[data-k="${S.p}"]`).focus(); } };
$('rows').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { tap(+b.dataset.i); $('rows').children[+b.dataset.i].firstChild.focus({ preventScroll: true }); } };
$('chart').onclick = e => { const g = $('chart')._g, i = Math.floor((4 + g.H - e.offsetY) / g.ch); if (i >= 0 && i < part().rows.length) tap(i); };
$('back').onclick = () => to((S.done[S.p] || 0) - 1);
$('ok').onclick = () => { const d = S.done[S.p] || 0; if (d < part().rows.length) return to(d + 1); const x = list()[list().findIndex(l => l[0] === S.p) + 1]; if (x) { S.p = x[0]; draw(); save(); } else $('steps').scrollIntoView({ block: 'center' }); };
$('zi').onclick = () => { zoom = Math.min(6, zoom + 1); draw(); }; $('zo').onclick = () => { zoom = Math.max(0, zoom - 1); draw(); };
$('print').onclick = () => print(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => K && draw()); let lw = innerWidth; addEventListener('resize', () => { if (innerWidth !== lw && K) { lw = innerWidth; draw(); } });

function show() {
  const on = !!S.img; $('app').classList.toggle('empty', !on); $('drop').hidden = on; $('work').hidden = !on; mode(1);
  if (on) $('img').src = S.img.url; for (const k of ['what', 'real', 'gs', 'gr', 'how', ...Object.keys(SHAPES)]) $(k).value = S[k]; lock();
}
show(); refresh(); if (S.img) say(S.fit ? 'Продолжаем с прошлого раза' : 'Нажмите на вещь');
