const $ = i => document.getElementById(i), { calc, check, back, rowText, stops, sum, pl } = Pattern;
const DIMS = { length: ['Длина', 25, 110], chest: ['Ширина под мышками', 20, 95], hem: ['Ширина низа', 20, 110], shoulders: ['Плечи, от края до края', 18, 95], neck: ['Ширина горловины', 8, 40], neck_depth: ['Горловина спереди, глубина', 1, 60], neck_back: ['Горловина сзади, глубина', 0, 8], slope: ['Скос плеча', 0, 12], armhole: ['Глубина проймы', 8, 45], sleeve: ['Рукав', 4, 80], upper: ['Ширина рукава вверху', 6, 45], cuff: ['Ширина манжеты', 4, 30], puff: ['Ширина рукава над манжетой', 4, 50], rib: ['Высота резинки', 0.5, 15], collar: ['Высота ворота', 1, 30], band: ['Ширина планки', 1, 10] };
const SHAPES = { cut: 'drop', front: 'solid', neckline: 'round', motif: 'none', colors: 'auto', gram: '', who: 'w-M', ease: 'photo', bust: '', wrist: '' }, KEY = 'vyaz-5';
const FRONTS = { front: 'Перед', left: 'Левая полочка', right: 'Правая полочка' };
const list = () => [...Object.keys(FRONTS).filter(k => K.parts[k]).map(k => [k, FRONTS[k]]), ['back', 'Спинка'], ...(K.parts.sleeve ? [['s1', 'Рукав 1'], ['s2', 'Рукав 2']] : []), ...(K.yoke ? [['yoke', 'Кокетка']] : [])];
const cm = v => String(Math.round(v * 2) / 2).replace('.', ',');
// мерка нужна только некоторым кроям
const used = k => S.cut === 'none' && ['sleeve', 'cuff', 'puff', 'upper'].includes(k) ? false : k === 'upper' ? S.cut !== 'drop' : k === 'band' ? S.front === 'open' : k === 'collar' ? !(S.front === 'open' && S.neckline === 'v') : true;
const fresh = () => ({ img: null, taps: [], box: null, cm: 0, focal: 0, contour: null, fit: null, what: 'length', real: '', gs: 20, gr: 28, how: 'knit', ...SHAPES, own: {}, mine: false, fits: '', swatch: '', flat: null, fixes: {}, p: 'front', done: {}, body: null, more: [], picked: false });
let wornSig = '', S = fresh(), K = null, Z = null, tex = null, pid = null, sign = 1, busy = false, zoom = 0, turnNo = 0;
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o && o.img) S = { ...S, ...o }; } catch { }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } }
const ASK = 'Обведите вещь рамкой';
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
// фокусное расстояние из снимка (EXIF, в пересчёте на плёнку 35 мм), в долях диагонали кадра; 0, если его нет
async function focalOf(file) {
  try {
    const v = new DataView(await file.slice(0, 262144).arrayBuffer()); if (v.getUint16(0) !== 0xFFD8) return 0;
    for (let p = 2; p < v.byteLength - 10;) {
      const mark = v.getUint16(p), len = v.getUint16(p + 2); if (mark >> 8 !== 0xFF) return 0;
      if (mark === 0xFFE1 && v.getUint32(p + 4) === 0x45786966) {
        const t = p + 10, le = v.getUint16(t) === 0x4949, u2 = o => v.getUint16(t + o, le), u4 = o => v.getUint32(t + o, le);
        const find = (dir, tag) => { for (let i = 0, n = u2(dir); i < n; i++) { const o = dir + 2 + 12 * i; if (u2(o) === tag) return o; } return 0; };
        const sub = find(u4(4), 0x8769), f = sub && find(u4(sub + 8), 0xA405), mm = f ? u2(f + 8) : 0; return mm >= 10 && mm <= 200 ? mm / 43.27 : 0;
      }
      p += 2 + len;
    }
  } catch { } return 0;
}
async function upload() {
  const f = new FormData(); f.append('file', await (await fetch(S.img.url)).blob(), 'photo.jpg');
  pid = (await api('photo', { method: 'POST', body: f })).id;
}
async function work(text, fn) {
  if (busy) return; busy = true; $('stage').classList.add('busy'); say(text); lock();
  try { await fn(); } catch (e) { say(e.message, true); } finally { busy = false; $('stage').classList.remove('busy'); lock(); overlay(); save(); }
}
const lock = () => { for (const i of ['undo', 'turn', 'other', 'also']) $(i).disabled = busy || (i === 'undo' && !S.taps.length && !S.box); $('also').hidden = !S.body || !!S.flat;
  for (const i of ['more', 'less', 'redo']) $(i).hidden = !S.contour; $('stage').classList.toggle('free', !S.contour); };
async function take(src, quarter) {
  let im; try { im = await toJpeg(src, quarter); } catch { $('work').hidden ? alertDrop() : say('Не могу прочитать фото. Сохраните его как JPEG или PNG', true); return; }
  const focal = quarter ? S.focal : await focalOf(src), keep = { focal, what: S.what, gs: S.gs, gr: S.gr, mine: S.mine, how: S.how, gram: S.gram, who: S.who, ease: S.ease, bust: S.bust, wrist: S.wrist };
  S = { ...fresh(), ...keep, real: quarter ? S.real : '', img: im }; pid = null; K = tex = null; show(); refresh();
  await work('Готовлю фото, это 5–20 секунд…', async () => { await upload(); });
  if (!pid) return; await cut(); await ask();
}
const alertDrop = () => { $('drop').querySelector('span').textContent = 'Не могу прочитать этот файл. Сохраните фото как JPEG или PNG'; };
async function cut() {
  await work('Вырезаю…', async () => {
    S.contour = S.fit = tex = null; S.own = {};
    const hand = S.taps.length || S.box; // вещь обвели или натапали: контур не трогаем
    const go = () => api('cut', post({ id: pid, taps: S.taps, box: S.box }));
    let r; try { if (!pid) await upload(); r = await go(); } catch (e) { if (e.code === 422 && !S.taps.pop()) S.box = null;  if (e.code !== 404) throw e; await upload(); r = await go(); }
    S.contour = r.contour; S.box = r.box; overlay(); say('Снимаю мерки…');
    if (!S.drawn && !S.flat) { // вещь на человеке: вырезаем по телу и берём длину по нему
      const b = await api('body/' + pid + (hand ? '' : '?auto=1'), { method: 'POST' }).catch(() => ({}));
      if (b.contour) { S.contour = b.contour; overlay(); } S.body = b.ratio ? b : null;
    }
    S.fit = await api('fit/' + pid + (S.cut === 'none' ? '?bare=1' : ''), { method: 'POST' });
    const side = { top: 'сверху', bottom: 'снизу', left: 'слева', right: 'справа' }, c = S.fit.cropped;
    if (c.length) say(`Вещь обрезана краем кадра ${c.map(x => side[x]).join(', ')}: мерки там неверные`, true);
    else if (S.fit.iou < .92) say('Форма сложная, выкройка села неточно. Сравните пунктир с вещью, потом поправьте мерки', true);
    else if (S.cm) say('Контур и размеры готовы');
    else say('Контур готов. Если обведено не то, нажмите «Обвести рамкой». Если всё верно, выберите размер');
  });
  refresh();
  // снято сбоку или обрезано: пробуем развернуть вещь по самим петлям
  if (S.fit && !S.cm && S.cut !== 'none' && (S.fit.cropped.length > 1 || S.fit.iou < .92)) await knit(true);
}

// ---------- помощники по сети: платные модели под тоглами ----------
let aid = null;
const usd = v => '$' + v.toFixed(2).replace('.', ',');
function shelf(b) {
  aid = b; const live = b.services.filter(s => !s.why).length;
  $('helpers').querySelector('summary').textContent = `Помощники по сети: ${live ? `работают ${live} из ${b.services.length}` : 'не подключены'}`;
  $('spent').textContent = `Потрачено сегодня ${usd(b.day)}, за месяц ${usd(b.month)}.`;
  $('list').replaceChildren(...b.services.map(s => { const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span'); l.className = 'tick'; i.type = 'checkbox'; i.checked = s.on; t.textContent = `${s.title}, до ${usd(s.price)} за раз${s.on && s.why ? `. Сейчас не работает: ${s.why}` : ''}`;
    i.onchange = async () => { try { shelf(await api('boost', post({ name: s.name, on: i.checked }))); } catch (e) { say(e.message, true); } }; l.append(i, t); return l; }));
}
const helpers = async () => { try { shelf(await api('boost')); } catch { } };
// Новое фото: спрашиваем фасон, а трудное фото отдаём моделям посильнее. Не ответили: остаётся своё
async function ask() {
  await helpers(); if (!S.fit || !aid?.services.some(s => !s.why)) return;
  const before = $('say').textContent, bad = $('say').classList.contains('err');
  await work('Советуюсь с помощниками, это до двух минут…', async () => {
    // петли посчитаны: развёрнутая вещь уже лучше любой раскладки, спрашиваем только фасон, и по исходному фото, где видны рукава
    const ask = id => api('help', post(S.flat ? { id, iou: 1, look: true } : { id, iou: S.fit.iou, cropped: !!S.fit.cropped.length }));
    let r; try { r = await ask(S.flat?.pid || pid).catch(e => { if (e.code === 404 && S.flat) return ask(pid); throw e; }); } catch { return say(before, bad); }
    const a = r.said || {}; S.seen = a; for (const [k, v] of [['cut', a.sleeve], ['neckline', a.neckline], ['front', a.front]]) if (v) S[k] = v;
    if (r.id) { S.drawn = { img: S.img, taps: S.taps, box: S.box, spread: r.spread, tries: r.tries }; pid = r.id; S.img = { url: r.url, w: r.w, h: r.h }; S.taps = []; }
    if (r.fit) Object.assign(S, { contour: r.contour, box: r.box, fit: r.fit, own: {} });
    if (S.cut === 'none') S.fit = await api(`fit/${pid}?bare=1`, { method: 'POST' });
    tex = null;
    if (r.id) say('Вещь разложена по фото. Сравните её с исходным снимком, потом выберите размер');
    else if (a.worn === 'yes' && !S.flat) say(r.tries ? 'Вещь на человеке. Варианты раскладки не сошлись, размеры по этому фото неверные' : 'Вещь на человеке, разложить её не удалось. Размеры по этому фото неверные', true);
    else if (r.fit) say('Контур уточнён. Если всё верно, выберите размер'); else say(before, bad);
  });
  helpers(); show(false); refresh();
}
// что помощники увидели на фото
function heard() {
  const a = S.seen || {}, t = [], cut = { drop: 'прямой рукав', raglan: 'реглан', yoke: 'круглая кокетка', setin: 'втачной рукав', none: 'без рукавов' }[a.sleeve], list = [cut, { round: 'круглый вырез', v: 'вырез мысом' }[a.neckline], { open: 'застёжка спереди' }[a.front]].filter(Boolean);
  if (list.length) t.push(`По фото похоже на: ${list.join(', ')}. Проверьте выбор ниже.`);
  if (a.texture === 'cables' || a.texture === 'lace') t.push(`На вещи ${a.texture === 'lace' ? 'ажурный узор' : 'косы'}, программа их не передаёт: схема будет гладью.`);
  if (S.body) t.push(`Вещь на человеке: длину берём по тому, где низ кончается на теле, и переносим на ваш размер.`);
  const pose = S.body?.pose || [], all = S.body && man() ? both() : null;
  if (all) t.push(all.length ? `Фото этой вещи: ${S.more.length + 1}. Длина по ним ${cm(all.length.v)} см${all.length.n > 1 ? `, по отдельности от ${cm(all.length.lo)} до ${cm(all.length.hi)}` : ''}${all.length.off ? `; ${all.length.off} ${pl(all.length.off, 'фото выпадает', 'фото выпадают', 'фото выпадают')}, их не берём` : ''}. На фото, где низ закрыт или руки подняты, длину не мерим.` : `Фото этой вещи: ${S.more.length + 1}, но ни на одном низ не виден целиком: длина по контуру, проверьте её.`);
  else if (pose.includes('cut')) t.push('Низ вещи закрыт рамкой или обрезан краем фото: длину по телу не взять, она по контуру. Проверьте её в «Размерах готовой вещи».');
  else if (pose.includes('raised')) t.push('Руки подняты выше плеч: вещь задирается, длину по телу не взять, она по контуру. Проверьте её в «Размерах готовой вещи».');
  else if (pose.length) t.push(`Поза непростая (${pose.map(p => ({ bent: 'руки согнуты', turned: 'человек вполоборота' })[p]).join(', ')}): длина может ошибиться на 15%. Сверьте с фото.`);
  if (S.body && !S.flat) t.push(`Ширину горловины по фото на человеке не прочесть: ${a.collar ? `горловина ${{ narrow: 'узкая', regular: 'обычная', wide: 'широкая' }[a.collar]}, ` : 'считаем обычной, '}берём от ширины спины. Проверьте её.`);
  if (S.body?.reach && !S.flat && S.body.reach < Body.SHORT) t.push(`Рукав короткий: кончается на ${Math.round(S.body.reach * 100)}% руки от плеча, так же и на вашей руке.`);
  const guess = !a.sleeve && !S.picked && S.cut !== 'none'; // фасон сама программа не различает: на 288 фото DROPS бесплатные способы угадывали 33–59%
  if (guess) t.push('Помощники не определили рукав, сейчас стоит «Прямой». Посмотрите на плечо на фото и выберите «Рукав» сами: реглан — косой шов от горловины к подмышке, кокетка — круглая, часто с узором вокруг горловины, втачной — шов по краю плеча, прямой — шов ниже плеча, на руке.');
  $('cut').classList.toggle('ask', guess);
  if (S.body?.upper && S.cut === 'drop' && !guess && !Body.straight(S.body)) t.push('Рукав у плеча шире обычного прямого, похоже на фонарик: пройму берём по размеру человека.');
  if (S.drawn) t.push(S.body ? `Вещь разложила нейросеть: с неё берём фасон, длину по телу на фото. Рисунок она могла изменить.` : `Вещь разложила нейросеть, проверьте длину. На манекене с точными мерками она удлиняла вещь на 9–30%. Рисунок она тоже могла изменить.`);
  $('seen').textContent = t.join(' '); $('seen').hidden = !t.length;
}

// ---------- счёт петель прямо на фото ----------
async function knit(quiet) {
  const before = $('say').textContent, bad = $('say').classList.contains('err');
  await work('Считаю петли на фото, это до минуты…', async () => {
    const go = () => api('stitches', post({ id: pid, focal: S.focal || null })); let r;
    try { try { if (!pid) await again(); r = await go(); } catch (e) { if (e.code !== 404) throw e; await again(); r = await go(); } }
    catch (e) { if (!quiet || e.code !== 422) throw e; return say(before, bad); }
    const fit = await api('pose', post({ id: r.id, P: r.P, depth: r.depth }));
    Object.assign(S, { flat: { stitch: r.stitch, row: r.row, rib: r.rib, img: S.img, taps: S.taps, box: S.box, pid }, img: { url: r.url, w: r.w, h: r.h }, contour: null, taps: [], box: null, own: {}, fit, cut: 'drop', motif: S.motif === 'none' ? 'picture' : S.motif }); // петли посчитаны: рисунок виден точно, показываем сразу
    pid = r.id; tex = null; say('Вещь развёрнута, петли посчитаны. Сравните синюю линию с вещью, точки можно двигать');
  });
  show(false); refresh();
}
const unknit = () => { const f = S.flat || S.drawn; Object.assign(S, { drawn: null, img: f.img, taps: f.taps, box: f.box, flat: null, fit: null, contour: null, own: {}, motif: 'none' }); pid = tex = null; show(); refresh(); say('Это исходное фото. Обведите вещь рамкой'); };
$('knit').onclick = () => { if (!busy) S.flat || S.drawn ? unknit() : knit(); };
// Точки на развёрнутой вещи: двигаем правую половину, левая повторяет
const spots = () => { const P = S.fit.P, d = S.fit.depth; return { neck: [P.x + P.neck, P.y], shoulder: [P.x + P.shoulder, P.y + P.slope], chest: [P.x + P.chest, P.y + P.armpit], hem: [P.x + P.hem, P.y + P.length], depth: [P.x, P.y + d], rib: [P.x + P.hem / 2, P.y + P.length - S.flat.rib], axis: [P.x, P.y + P.length * .6] }; };
let held = null, web = {};
function pull(k, x, y) {
  const P = S.fit.P, f = S.fit, c = S.flat.stitch, wide = Math.max(4 * c, x - P.x), st = v => { const n = Math.round(v / c); return `${n} ${pl(n, 'петля', 'петли', 'петель')}`; };
  if (k === 'neck') { const d = Math.min(y - P.y, f.depth - 2 * c); P.neck = Math.min(wide, P.shoulder - 2 * c); P.y += d; P.slope = Math.max(0, P.slope - d); P.armpit -= d; P.length -= d; f.depth -= d; }
  if (k === 'shoulder') { P.shoulder = Math.max(P.neck + 2 * c, wide); P.slope = Math.max(0, Math.min(y - P.y, P.armpit - 8 * c)); }
  if (k === 'chest') { P.chest = wide; P.armpit = Math.max(P.slope + 8 * c, Math.min(y - P.y, P.length - 8 * c)); }
  if (k === 'hem') { P.hem = wide; P.length = Math.max(P.armpit + 8 * c, y - P.y); }
  if (k === 'depth') f.depth = Math.max(c, Math.min(y - P.y, P.armpit));
  if (k === 'rib') S.flat.rib = Math.max(0, Math.min(P.y + P.length - y, P.length * .3));
  if (k === 'axis') P.x = x;
  say({ neck: `Горловина: ${st(2 * P.neck)}`, shoulder: `Плечи: ${st(2 * P.shoulder)}`, chest: `Под мышками: ${st(2 * P.chest)}`, hem: `Низ: ${st(2 * P.hem)}`, depth: 'Низ выреза', rib: 'Верх резинки', axis: 'Середина переда' }[k]);
}
async function drop(k) {
  for (const n of { neck: ['neck', 'slope', 'armhole', 'length', 'neck_depth'], shoulder: ['shoulders', 'slope', 'armhole'], chest: ['chest', 'armhole'], hem: ['hem', 'length'], depth: ['neck_depth'], rib: ['rib'], axis: [] }[k]) delete S.own[n];
  const keep = { P: S.fit.P, depth: S.fit.depth }, go = () => api('pose', post({ id: pid, ...keep }));
  await work('Пересчитываю…', async () => {
    let r; try { if (!pid) throw Object.assign(Error(), { code: 404 }); r = await go(); } catch (e) { // программу перезапускали: развернём фото ещё раз, точки оставим
      if (e.code !== 404) throw e; const now = S.img; Object.assign(S, { img: S.flat.img, taps: S.flat.taps, box: S.flat.box });
      try { await again(); pid = (await api('stitches', post({ id: pid, focal: S.focal || null }))).id; } finally { Object.assign(S, { img: now, taps: [], box: null }); } r = await go(); }
    S.fit = r; tex = null; say('Готово. Сравните синюю линию с вещью');
  });
  refresh();
}
// Рамка: провести по фото. Короткое касание: тап
let drag = null;
const at = e => { const b = $('img').getBoundingClientRect(), q = S.img.w / b.width, lim = (v, m) => Math.round(Math.max(0, Math.min(m - 1, v))); return [lim((e.clientX - b.left) * q, S.img.w), lim((e.clientY - b.top) * q, S.img.h)]; };
const frame = ([a, b], [c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)], small = ([a, b, c, d]) => Math.max(c - a, d - b) < S.img.w * .04;
$('stage').onpointerdown = e => { if (S.flat) { if (!busy && e.isPrimary) { const [x, y] = at(e), P = S.fit.P; held = null; let m = S.img.w * .06; for (const [k, [u, v]] of Object.entries(spots())) for (const g of [1, -1]) { const d = Math.hypot(P.x + g * (u - P.x) - x, v - y); if (d < m) { m = d; held = [k, g]; } } if (held) { e.preventDefault(); try { $('stage').setPointerCapture(e.pointerId); } catch { } } } return; } if (!busy && S.img && e.isPrimary) { drag = [at(e), at(e)]; try { $('stage').setPointerCapture(e.pointerId); } catch { } } };
$('stage').onpointermove = e => { if (held) { const [x, y] = at(e), [k, g] = held; pull(k, k === 'axis' ? x : S.fit.P.x + g * (x - S.fit.P.x), y); return sketch(); } if (drag) { drag[1] = at(e); const f = frame(...drag); rubber(sign < 2 && !S.contour && !small(f) ? f : null); } };
$('stage').onpointercancel = () => { if (held) { held = null; refresh(); } drag = null; rubber(null); };
$('stage').onpointerup = () => {
  if (held) { const k = held[0]; held = null; return drop(k); }
  if (!drag) return; const f = frame(...drag), p = drag[0]; drag = null; rubber(null); if (busy) return;
  if (sign === 2) return lowest(...p); if (sign === 3) return bySheet(...p);
  if (!S.contour && !small(f)) { S.box = f; S.taps = []; return cut(); }
  S.taps.push([...p, sign]); cut();
};
function rubber(f) { const o = $('over'); o.querySelector('#rub')?.remove(); if (f) o.insertAdjacentHTML('beforeend', `<rect id="rub" x="${f[0]}" y="${f[1]}" width="${f[2] - f[0]}" height="${f[3] - f[1]}" fill="#1769ff" fill-opacity=".12" stroke="#1769ff" stroke-width="${S.img.w / 250}"/>`); }
// низ выреза на фото: глубина от шеи вдоль оси вещи
function lowest(x, y) {
  const P = S.fit.P, cmDeep = ((x - P.x) * -Math.sin(P.rot) + (y - P.y) * Math.cos(P.rot)) / cmPx(); mode(1);
  if (cmDeep < 1) return say('Низ выреза должен быть ниже плеч', true);
  S.own.neck_depth = Math.round(cmDeep * 2) / 2; refresh(); say(`Глубина выреза: ${cm(S.own.neck_depth)} см`);
}
// лист А4: сервер выравнивает фото и возвращает масштаб
async function bySheet(x, y) {
  mode(1);
  await work('Ищу лист и выравниваю фото, это 5–20 секунд…', async () => {
    const go = () => api('sheet', post({ id: pid, x, y, focal: S.focal || null }));
    let r; try { if (!pid) await again(); r = await go(); } catch (e) { if (e.code !== 404) throw e; await again(); r = await go(); }
    pid = r.id; S.img = { url: r.url, w: r.w, h: r.h }; S.cm = r.cm; S.box = r.box; S.taps = []; S.own = {}; S.contour = S.fit = tex = null; $('img').src = r.url;
  });
  if (S.cm && !S.fit) await cut();
}
const again = async () => { await upload(); await api('cut', post({ id: pid, taps: S.taps, box: S.box })); };
$('sheet').onclick = () => { mode(3); say('Нажмите на середину листа А4'); $('stage').scrollIntoView({ block: 'nearest' }); };
$('byhand').onclick = () => { S.cm = 0; refresh(); $('real').focus(); };
const mode = v => { sign = v; $('sheet').setAttribute('aria-pressed', v === 3); $('low').setAttribute('aria-pressed', v === 2); $('more').setAttribute('aria-pressed', v === 1); $('less').setAttribute('aria-pressed', v === 0); };
$('more').onclick = () => mode(1); $('less').onclick = () => mode(0);
$('low').onclick = () => { mode(2); say('Нажмите на самую нижнюю точку выреза'); };
const dotted = () => { const r = Math.max(S.img.w, S.img.h) / 80, P = S.fit.P, p = spots(); return Object.entries(p).map(([k, [x, y]]) => (k === 'depth' || k === 'axis' ? [x] : [x, 2 * P.x - x]).map((u, i) => `<circle cx="${u}" cy="${y}" r="${i ? r * .6 : r}" fill="${k === 'axis' || k === 'rib' ? '#ffd23f' : '#fff'}" stroke="#1769ff" stroke-width="${r * .4}"/>`).join('')).join(''); };
function sketch() { // быстрый набросок, пока точку тянут
  const P = S.fit.P, p = spots(), half = ['neck', 'shoulder', 'chest', 'hem'].map(k => p[k]), all = [...half, ...half.slice().reverse().map(([x, y]) => [2 * P.x - x, y]), [P.x - P.neck * .6, p.depth[1]], [P.x + P.neck * .6, p.depth[1]]];
  $('over').innerHTML = `<path d="${line(all)}" fill="none" stroke="#1769ff" stroke-width="${S.img.w / 300}"/>` + dotted();
}
$('undo').onclick = () => { if (!S.taps.pop()) S.box = null; cut(); };
$('redo').onclick = () => { S.contour = S.fit = tex = S.box = null; S.taps = []; refresh(); lock(); say(ASK); };
$('turn').onclick = async () => { if (!busy) take(await (await fetch(S.img.url)).blob(), 1); };
$('other').onclick = () => $('file').click();
$('also').onclick = () => $('alsofile').click();
$('alsofile').onchange = async e => { // ещё снимки той же вещи: меряем каждый по телу, основное фото не трогаем
  const fs = [...e.target.files]; e.target.value = ''; if (!fs.length || busy) return;
  await work('Меряю ещё фото…', async () => {
    for (const f of fs) {
      const im = await toJpeg(f), d = new FormData(); d.append('file', await (await fetch(im.url)).blob(), 'photo.jpg');
      const id = (await api('photo', { method: 'POST', body: d })).id; await api('cut', post({ id, taps: [], box: null }));
      const b = await api('body/' + id + '?auto=1', { method: 'POST' }).catch(() => ({}));
      if (b.ratio) S.more.push({ ratio: b.ratio, lift: b.lift, width: b.width, pose: b.pose });
    }
  }); refresh();
};
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && !busy) take(f); };
for (const t of ['dragover', 'dragleave', 'drop']) addEventListener(t, e => { e.preventDefault(); $('drop').classList.toggle('on', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files[0] && !busy) take(e.dataTransfer.files[0]); });

const line = (a, close = true) => 'M' + a.map(p => p.join(' ')).join('L') + (close ? 'Z' : '');
async function overlay() {
  if (!S.img) return; const { w, h } = S.img, r = Math.max(w, h) / 110, o = $('over'), no = ++turnNo; o.setAttribute('viewBox', `0 0 ${w} ${h}`);
  let s = S.contour ? `<path d="${line(S.contour)}" fill="#ff5a36" fill-opacity=".14" stroke="#ff5a36" stroke-width="${r * .35}"/>` : '';
  const dots = S.taps.map(([x, y, k]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${k ? '#fff' : '#17211f'}" stroke="${k ? '#17211f' : '#fff'}" stroke-width="${r * .35}"/>`).join('');
  o.innerHTML = s + dots; $('legend').hidden = !((S.contour || S.flat) && K && S.fit); $('legend').lastElementChild.lastChild.textContent = inHand() ? 'выкройка по схеме' : 'выкройка на выбранный размер';
  if (S.flat && S.fit) o.innerHTML += dotted();
  if (!S.fit || !K) return;
  const q = cmPx(), b = back(K), px = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v * q]));
  try { const d = await api('outline', post({ P: S.fit.P, px, raglan: K.raglan || K.yoke, vee: K.vee })); if (no !== turnNo) return;
    o.innerHTML = s + [...d.parts.map(p => line(p)), line(d.neck, false)].map(p => `<path d="${p}" fill="none" stroke="#1769ff" stroke-width="${r * .4}" stroke-dasharray="${r * 1.4} ${r * .7}"/>`).join('') + dots + (S.flat ? dotted() : '');
  } catch { }
}

// ---------- мерки и расчёт ----------
// Размер даёт человек, для которого вяжем. Если вещь в руках и её измерили, размер берётся с неё
const sized = () => num(S.real) && +S.real >= 10 && +S.real <= 150, inHand = () => !!S.cm || sized(), man = () => Body.person(S.who, { chest: S.bust, wrist: S.wrist }), style = () => ({ cut: S.cut, kind: S.fit.kind, hidden: !!S.flat }), both = () => S.more?.length ? Body.many([S.body, ...S.more], man()) : null, free = () => S.ease !== 'photo' ? +S.ease : (both()?.width || Body.wide(S.body)) && !S.flat ? Math.round(Math.max(0, Math.min(34, 2 * (both()?.width?.v ?? Body.onBodyWidth(S.body, man())) - man().chest))) : Body.scale(S.fit.px, man(), style()).ease; // на человеке свобода по ширине торса
const cmPx = () => S.cm || (sized() ? S.fit.px[S.what] / +S.real : S.fit.px.chest / Body.width(man(), free())); // пикселей в сантиметре
function fromPhoto() {
  if (!inHand()) {
    const m = Body.dress(S.fit.px, man(), free(), style());
    const all = both()?.length; // по нескольким фото — середина
    if (S.body && !S.flat && (all || !Body.blind(S.body))) m.length = all ? all.v : Body.onBody(S.body, man()); // раскладка длину врёт, низ на теле нет; закрытый низ не мерим
    if (S.body?.upper && !S.flat && S.cut === 'drop') { // пройма по рукаву у плеча, горловина и манжета из пропорций: спереди их не видно
      m.armhole = Body.straight(S.body) ? Body.onBodyArmhole(S.body, man()) : man().armhole + 1 + free() * .1; m.upper = Math.min(m.upper, m.armhole);
      m.cuff = Body.dropParts(m.armhole).cuff; m.puff = Math.max(m.puff, m.cuff);
    }
    if (S.body?.reach && !S.flat && S.cut !== 'none') { m.sleeve = Body.sleeveOn(S.body.reach, man(), m.shoulders); if (S.body.reach < Body.SHORT) { m.cuff = Math.max(m.cuff, m.upper * (1 - .3 * S.body.reach)); m.puff = Math.max(m.puff, m.cuff); } } // где кончается рукав на руке; короткий кончается на толстой части руки
    if (S.body && !S.flat) m.neck = Body.neckOf(man(), S.seen?.collar); // спереди горловину не прочесть: по спине человека и виду горловины
    m.rib = S.flat ? Math.max(.5, S.flat.rib / cmPx()) : Math.min(6, m.length * .08); m.band = 3;
    m.collar = Math.max(m.collar, 2.5); m.neck_back = Math.min(m.neck_back, 4); m.neck_depth = Math.max(m.neck_depth, m.neck_back, S.neckline === 'v' ? m.neck * .95 : 0);
    for (const k in m) m[k] = Math.round(m[k] * 2) / 2; return m;
  }
  const q = cmPx(), m = {}; for (const k in DIMS) if (k !== 'rib' && k !== 'band') m[k] = S.fit.px[k] / q;
  m.rib = Math.min(6, m.length * .08); m.band = 3; m.collar = Math.max(m.collar, 2.5); m.neck_back = Math.min(m.neck_back, 4); m.neck_depth = Math.max(m.neck_depth, m.neck_back);
  // мыс мельче ширины горловины не вяжут; точнее его показывают тапом
  if (S.neckline === 'v') m.neck_depth = Math.max(m.neck_depth, m.neck * .95);
  // втачной рукав сидит на плече: по силуэту шов не виден, берём обычную долю ширины, размах вещи сохраняем
  if ((S.cut === 'setin' || S.cut === 'none') && m.shoulders > m.chest * .86) { m.sleeve += (m.shoulders - m.chest * .8) / 2; m.shoulders = m.chest * .8; }
  if (S.flat) { // рукава на таком фото не измерить: обычная длина от середины спины до запястья
    m.rib = Math.max(.5, S.flat.rib / q); m.sleeve = Math.max(10, 75 * Math.min(1, m.chest / 42) ** .8 - m.shoulders / 2); m.cuff = m.puff = Math.min(13, Math.max(6, m.chest * .2));
  }
  const fine = S.flat ? 10 : 2; for (const k in m) m[k] = Math.round(m[k] * fine) / fine; if (!S.cm && sized()) m[S.what] = +S.real;
  return m;
}
// Пока размеры не сверены, а образец не связан, схема остаётся черновиком
const gauge = () => [S.gs, S.gr, S.how].join('/'), MAIN = ['chest', 'length', 'sleeve', 'cuff', 'neck'], seen = m => MAIN.filter(used).map(k => m[k]).join('/');
function gate(m) {
  $('fits').checked = S.fits === seen(m); $('swatch').checked = S.swatch === gauge();
  $('fitted').textContent = `Размеры сверены с вещью, которая хорошо сидит: ${MAIN.filter(used).map(k => `${DIMS[k][0].toLowerCase()} ${cm(m[k])}`).join(', ')} см`;
  $('swatched').textContent = `Образец связан и отпарен, в 10 см получилось ${S.gs} ${hook() ? pl(+S.gs, 'столбик', 'столбика', 'столбиков') : pl(+S.gs, 'петля', 'петли', 'петель')} и ${S.gr} ${pl(+S.gr, 'ряд', 'ряда', 'рядов')}`;
  const left = 2 - $('fits').checked - $('swatch').checked; $('ready').textContent = left ? `Пока это черновик, вязать рано. Осталось проверить: ${left}` : K.warn.length ? 'Размеры и образец проверены. Осталось замечание выше, под размерами' : 'Размеры и образец проверены'; $('gate').classList.toggle('done', !left);
}
// Плотность самой вещи на фото: с ней рисунок ложится петля в петлю. Для ребёнка вещь меньше целиком, и пряжа нужна тоньше.
// Подставляем, пока человек не вписал свою
function suit() {
  if (!S.flat || !S.fit || !inHand() && !man()) return null;
  const z = inHand() ? 0 : Body.scale(S.fit.px, man(), style()), k = 10 * (z && man().group !== 'c' ? 1 / z.k : cmPx()), gs = Math.round(2 * k / S.flat.stitch) / 2, gr = Math.round(2 * k / S.flat.row) / 2;
  if (!S.mine && gs >= 5 && gr <= 70) { S.gs = gs; S.gr = gr; $('gs').value = gs; $('gr').value = gr; } return [gs, gr];
}
const thick = n => n < 12 ? 'очень толстая' : n < 16 ? 'толстая' : n < 21 ? 'средняя' : n < 27 ? 'тонкая' : 'очень тонкая';
const num = v => String(v).trim() !== '' && Number.isFinite(+v);
function refresh() {
  $('right').hidden = !S.fit; const ok = S.fit && (inHand() || man()), like = suit();
  const errs = [], warns = []; K = null;
  heard();
  $('counted').hidden = !S.flat; $('a4').hidden = !!S.flat; $('knit').hidden = !S.fit || !!S.cm; $('knit').textContent = S.flat || S.drawn ? 'Вернуть исходное фото' : 'Развернуть по петлям'; $('undo').hidden = $('turn').hidden = !!S.flat;
  if (S.flat) { const f = S.flat, n = Math.round(S.fit.px.chest / f.stitch), r = Math.round(S.fit.px.length / f.row); $('counted').textContent = `На вещи ${n} ${pl(n, 'петля', 'петли', 'петель')} в ширину и ${r} ${pl(r, 'ряд', 'ряда', 'рядов')} в высоту.${like ? ` Чтобы рисунок лёг петля в петлю, нужна плотность ${String(like[0]).replace('.', ',')} × ${String(like[1]).replace('.', ',')}.` : ''}${inHand() ? '' : ' Рукав на фото обрезан, его длина взята по размеру человека.'}`; }
  $('self').hidden = S.who !== 'own' || inHand(); $('who').disabled = $('ease').disabled = inHand(); $('yarn').textContent = num(S.gs) ? `Пряжа: ${thick(+S.gs)}.` : '';
  $('wide').textContent = inHand() ? 'Размер взят с самой вещи.' : man() ? S.fit ? `С фото берём фасон, с человека размер. Ширина под мышками ${cm(Body.width(man(), free()))} см, ${free() ? `это на ${free()} см свободнее обхвата груди` : 'ровно по обхвату груди'}.` : '' : 'Впишите обхват груди, от 45 до 170 см.';
  $('sheeted').hidden = !S.cm; $('hand').hidden = !!S.cm;
  if (S.fit && num(S.real) && !sized()) errs.push('Проверьте длину: от 10 до 150 см');
  const base = ok ? fromPhoto() : null, m = { ...base, ...S.own };
  $('sizes').hidden = !ok;
  if (ok) {
    for (const k in DIMS) { const e = $('d_' + k); if (document.activeElement !== e) e.value = m[k]; e.parentElement.hidden = !used(k); }
    for (const [k, n, a, b] of [['gs', 'Петель в 10 см', 5, 50], ['gr', 'Рядов в 10 см', 5, 70]]) if (!num(S[k]) || +S[k] < a || +S[k] > b) errs.push(`${n}: от ${a} до ${b}`);
    if (S.gram !== '' && !(+S.gram >= .5 && +S.gram <= 40)) errs.push('Вес квадрата: от 0,5 до 40 г');
    for (const k in DIMS) if (used(k) && (!num(m[k]) || +m[k] < DIMS[k][1] || +m[k] > DIMS[k][2])) errs.push(`${DIMS[k][0]}: вышло ${String(m[k]).replace('.', ',')} см, а бывает от ${DIMS[k][1]} до ${DIMS[k][2]}`);
    if (!errs.length) {
      const c = calc({ ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, +v])), cut: S.cut, front: S.front, neckline: S.neckline, gs: +S.gs, gr: +S.gr });
      if (c.err.length) errs.push(...c.err); else if (check(c).length) errs.push('Счёт петель не сошёлся, не вяжите по этой схеме'); else { K = c; K.collar = +m.collar; warns.push(...c.warn); }
    }
  }
  $('msg').innerHTML = [...errs.map(t => `<p class="err">${t}</p>`), ...warns.map(t => `<p>${t}</p>`)].join('');
  $('low').hidden = !ok || !!S.flat; $('tones').hidden = S.motif === 'none';
  $('result').hidden = $('nowbar').hidden = !K; if (K) gate(m);
  if (K) { if (!list().some(l => l[0] === S.p)) S.p = list()[0][0]; Z = repaint(colorize()); pieces(); wool(); steps(); draw(); const sig = JSON.stringify([K.m, Z?.colors, S.who]); if (sig !== wornSig) { wornSig = sig; worn.stale(); } }
  overlay(); save();
}
$('dims').innerHTML = Object.entries(DIMS).map(([k, [t]]) => `<label><span>${t}</span><input id="d_${k}" type="number" inputmode="decimal" step="0.5"></label>`).join('');
for (const k in DIMS) $('d_' + k).oninput = e => { S.own[k] = e.target.value; refresh(); };
for (const k of ['what', 'real', 'gs', 'gr', 'how', ...Object.keys(SHAPES)]) $(k).oninput = e => { S[k] = e.target.value; if (['what', 'real', 'who', 'ease', 'bust', 'wrist'].includes(k)) S.own = {}; if (k === 'gs' || k === 'gr') S.mine = true; if (k === 'cut') S.picked = true; if (k === 'front') S.done = { ...S.done, front: 0, left: 0, right: 0 }; if (k === 'cut' && S.fit && (S.cut === 'none') !== (S.fit.kind === 'none')) return cut(); // без рукавов: вещь нужно измерить заново
  refresh(); };
$('reset').onclick = () => { S.own = {}; refresh(); };
$('fits').onchange = e => { S.fits = e.target.checked ? seen(K.m) : ''; refresh(); };
$('who').innerHTML = Object.entries(Body.TABLE).map(([g, [t, r]]) => `<optgroup label="${t}">${r.map(v => `<option value="${g}-${v[0]}">${g === 'c' ? '' : t + ' '}${v[0]}, грудь ${cm(v[1])} см</option>`).join('')}</optgroup>`).join('') + '<option value="own">Свои мерки</option>';
$('swatch').onchange = e => { S.swatch = e.target.checked ? gauge() : ''; refresh(); };

// ---------- рисунок с фото ----------
async function loadTex() { // картинки деталей, уже развёрнутые по выкройке
  const from = S.fit, out = [];
  for (const u of S.fit.tex) { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); out.push(x.getImageData(0, 0, i.width, i.height)); }
  if (S.fit === from) { tex = out; refresh(); }
}
function colorize() {
  if (S.motif === 'none') return null; if (!tex) { loadTex(); return null; }
  const { s, q } = K, F = S.fit.P, parts = {}, seam = K.raglan || K.yoke ? 0 : Math.hypot((K.W / 2 - K.arm - K.NK / 2) / s, K.sd / q), k = cmPx();
  const look = (im, u, v) => { // среднее по клетке 3 × 3 вокруг точки, доли ширины и высоты картинки
    let n = 0, a = [0, 0, 0]; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const x = Math.round(u * im.width - .5) + i, y = Math.round(v * im.height - .5) + j, p = 4 * (y * im.width + x); if (x >= 0 && y >= 0 && x < im.width && y < im.height && im.data[p + 3] > 200) { n++; for (let z = 0; z < 3; z++) a[z] += im.data[p + z]; } }
    return n > 3 ? a.map(v => v / n) : null;
  };
  const grid = (P, f, all) => P.rows.map((r, i) => Array.from({ length: P.W }, (_, x) => r.seg.some(([a, b]) => x >= a && x < b) ? f((x + .5 - P.mid0) / s, (all - i - .5) / q) : null));
  const half = Math.max(F.chest, F.hem), chest = K.W / s; let body = (u, v) => look(tex[0], .5 + u / chest * F.chest / half, v / (K.T / q));
  if (S.flat) { // петля схемы ложится точно на петлю фото; сдвиг сетки подбираем так, чтобы внутри клеток было меньше смеси цветов
    // плотность почти как у вещи: считаем петлями и рядами, а не сантиметрами, иначе к низу набегает лишний ряд
    // рисунок переносим петля в петлю от середины вещи, в другом размере меняется только фон вокруг. С совсем другой пряжей держим его размер в сантиметрах
    const { stitch, row } = S.flat, T0 = S.fit.px.length / row, like = suit(), near = [10 * s / like[0], 10 * q / like[1]], [rs, rr] = near.every(v => Math.abs(v - 1) < .2) ? [1, 1] : near;
    const im = tex[0], key = [K.W, K.T, rs, rr].join(); if (web.of !== im || Object.keys(web).length > 5) web = { of: im }; // поиск сетки долгий, для той же вещи и размера берём готовый
    const pick = web[key] ||= Color.stitches(im, S.fit.color, { W: K.W, T: K.T, stitch: stitch / 2 / half * im.width, row: im.height / T0, rs, rr });
    body = (u, v) => pick(u * s, v * q);
  }
  for (const n of ['front', 'left', 'right']) if (K.parts[n]) { parts[n] = grid(K.parts[n], body, K.T); if (S.flat) parts[n] = Color.settle(parts[n]); }
  if (S.motif === 'stripes') { // полосы берём с переда: спинка такая же, рукав совпадает с корпусом у подмышки
    const main = parts.front || parts.left, z = Color.paint({ main }, 'stripes', +S.colors || 2); if (!z) return null;
    const at = Color.extend(z.cells.main.map(r => r[0])), to = K.up ? K.under : K.L, fill = (P, f) => P.rows.map((_, i) => Array(P.W).fill(f(i)));
    const cells = { back: fill(K.parts.back, at) }; if (K.parts.yoke) cells.yoke = fill(K.parts.yoke, i => at(K.A + K.parts.yoke.rows.slice(0, i + 1).filter(r => !r.short).length)); if (K.parts.sleeve) cells.s1 = cells.s2 = fill(K.parts.sleeve, i => at(K.A - 1 + i - to));
    for (const n of ['front', 'left', 'right']) if (K.parts[n]) cells[n] = fill(K.parts[n], at);
    return { colors: z.colors, cells };
  }
  const wide = Math.max(S.fit.px.upper, S.fit.px.puff) * 1.15, grow = chest / (S.fit.px.chest / k);
  if (K.parts.sleeve) for (const n of [1, 2]) parts['s' + n] = grid(K.parts.sleeve, (u, v) => look(tex[n], Math.abs(u) / grow * k / wide, (seam + v) / (seam + K.L / q)), K.L);
  const z = Color.paint(parts, S.motif, +S.colors || 20); // резинка снизу одного цвета: там на фото только тени подворота
  if (z && S.flat) { const r = z.cells.front || z.cells.left, at = K.rib + 1; z.cramped = [at, at + 1].some(i => r[i]?.filter(Boolean).length > 2) || r.filter((c, i) => i > at && (c[K.parts[z.cells.front ? 'front' : 'left'].rows[i].seg[0][0]] > 0)).length > 3; }
  if (z) for (const [n, rows] of Object.entries(z.cells)) { const P = part(n), k = P.rows.filter(r => r.rib).length, c = {}; rows.slice(0, k).flat().forEach(v => { c[v] = (c[v] || 0) + 1; }); const main = +Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]; for (let i = 0; i < k; i++) rows[i].fill(main); }
  return z;
}
// Карандаш: петли, перекрашенные рукой. Относятся к одному размеру и набору цветов
let pen = null;
const sort = () => [S.motif, S.colors, K.W, K.T, JSON.stringify(S.fit.P)].join();
function repaint(z) {
  if (!z || S.motif !== 'picture') { pen = null; return z; }
  if (S.fixes.key === sort()) for (const [k, c] of Object.entries(S.fixes.cells)) { const [p, i, x] = k.split(' '); const r = z.cells[p]?.[i]; if (r && c < z.colors.length) r[x] = c; }
  return z;
}
function pens() {
  $('pens').hidden = !Z || S.motif !== 'picture' || S.p === 'back'; if ($('pens').hidden) { pen = null; return; }
  $('pens').innerHTML = '<span>Карандаш:</span>' + Z.colors.map((c, i) => `<button data-c="${i}" aria-pressed="${pen === i}" aria-label="Цвет ${LETTERS[i]}">${chip(i)}</button>`).join('') + `<button data-c="" aria-pressed="${pen === null}">Отмечать ряды</button>`;
}
$('pens').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { pen = b.dataset.c === '' ? null : +b.dataset.c; pens(); } };
const LETTERS = 'АБВГДЕЖЗИКЛМНПРСТУФЭ', rgb = c => `rgb(${c.join()})`, onto = c => c[0] * .3 + c[1] * .59 + c[2] * .11 > 130 ? '#000' : '#fff';
const chip = i => `<i class="y" style="background:${rgb(Z.colors[i])};color:${onto(Z.colors[i])}">${LETTERS[i]}</i>`;
// ряд словами: цвета в том порядке, в каком вяжут (лицевой ряд справа налево)
function rowHTML(P, i, key) {
  const t = rowText(P, i, S.how); if (!Z || !Z.cells[key]) return t + (Z ? ' ' + chip(0) : '');
  const run = []; for (const [a, b] of P.rows[i].seg) for (let x = a; x < b; x++) { const c = Z.cells[key][i][x]; run.length && run.at(-1)[0] === c ? run.at(-1)[1]++ : run.push([c, 1]); }
  if (run.length === 1) return `${t} ${chip(run[0][0])}`; if (i % 2 === 0) run.reverse();
  return `${t}: ${run.map(([c, n]) => `<span class="nb">${chip(c)}${n}</span>`).join(' ')}`;
}
function wool() {
  const n = Z ? Z.colors.map(() => 0) : [0], g = +S.gram / (K.s * K.q * 100) * 1.1;
  for (const [key] of list()) part(key).rows.forEach((r, i) => r.seg.forEach(([a, b]) => { if (!Z || !Z.cells[key]) n[0] += b - a; else for (let x = a; x < b; x++) n[Z.cells[key][i][x]]++; }));
  n[0] += K.pick * K.collar * K.q + (K.open ? 2 * K.edge * K.m.band * K.q : 0);
  const all = n.reduce((a, b) => a + b, 0), kg = v => `${Math.max(5, Math.ceil(v * g / 5) * 5)} г`;
  const tight = Z?.cramped ? '<p class="err">Рисунок не помещается на этот размер. Возьмите пряжу тоньше или размер больше.</p>' : '';
  const note = tight + (S.motif !== 'none' && tex && !Z ? '<p>На фото один цвет: рисунка не видно.</p>' : S.motif === 'picture' ? '<p>Спинку по этому фото не видно, она одного цвета.</p>' : '') +
    (S.motif !== 'none' && S.body && !S.flat ? '<p><b>Рисунок снят с вещи на человеке</b>: складки, тени и изгиб тела его портят. На манекене в розовом свитере буквы рассыпались, белый блик пропал. Для точного рисунка нужно фото крупным планом или разложенной вещи.</p>' : '');
  $('wool').innerHTML = (S.gram ? `<p><b>Пряжа: ${kg(all)}</b> с запасом 10%.</p>` : '') + (Z ? `<ul class="wool">${n.map((v, i) => `<li>${chip(i)} ${S.gram ? kg(v) : v < all / 100 ? `${v} ${hook() ? pl(v, 'столбик', 'столбика', 'столбиков') : pl(v, 'петля', 'петли', 'петель')}` : Math.round(v / all * 100) + '%'}</li>`).join('')}</ul>` : '') + note;
}

// ---------- выкройка ----------
function pieces() {
  const { s, q } = K, mx = Math.max(...['front', 'left', 'back', 'sleeve'].map(n => K.parts[n] ? K.parts[n].rows.length / q : 0)), wide = Math.max(K.W, K.H) / s, k = Math.min(210 / mx, 200 / wide);
  const mk = (title, P, extra) => {
    const w = P.W / s * k, h = P.rows.length / q * k, x0 = 160 - w / 2, y = r => 34 + h - r / q * k, X = a => x0 + a / s * k, L = [], R = [], A = [], B = [];
    P.rows.forEach((r, i) => { const a = r.seg[0], z = r.seg.at(-1); L.push([X(a[0]), y(i)], [X(a[0]), y(i + 1)]); R.push([X(z[1]), y(i)], [X(z[1]), y(i + 1)]); if (r.seg.length > 1) { A.push([X(a[1]), y(i)], [X(a[1]), y(i + 1)]); B.push([X(z[0]), y(i)], [X(z[0]), y(i + 1)]); } });
    const pts = [...L, ...A.reverse(), ...B, ...R.reverse()].map(p => p.map(v => +v.toFixed(1))), c = P.rows[0].seg[0];
    return `<div><h3>${title}</h3><svg viewBox="0 0 320 290" role="img" aria-label="${title}: размеры"><path d="${line(pts)}" fill="var(--yarn)" fill-opacity=".3" stroke="var(--hot)" stroke-width="2"/>${extra({ x0, w, h, X, y, c })}</svg></div>`;
  };
  const h = (a, b, y, t, dy) => `<path d="M${a} ${y}H${b}" stroke="var(--soft)"/><text x="${(a + b) / 2}" y="${y + dy}" text-anchor="middle">${t}</text>`;
  const v = (x, a, b, t, side) => `<path d="M${x} ${a}V${b}" stroke="var(--soft)"/><text x="${x + side * 6}" y="${(a + b) / 2 + 5}" text-anchor="${side < 0 ? 'end' : 'start'}">${t}</text>`;
  const cast = g => h(g.X(g.c[0]), g.X(g.c[1]), 34 + g.h + 8, cm((g.c[1] - g.c[0]) / s), 19), tall = g => v(g.x0 - 10, 34, 34 + g.h, cm(g.h / k), -1), arm = g => K.yoke ? '' : v(g.x0 + g.w + 10, g.y(K.T - K.sd), g.y(K.A - 1), cm(K.ah / q), 1);
  const chest = (g, n) => `<text x="160" y="${g.y(K.A - 1) + 24}" text-anchor="middle">${cm(n / s)}</text>`, span = (n, t) => h(160 - n / s * k / 2, 160 + n / s * k / 2, 26, cm(n / s), -6);
  const yawn = P => { const [a, b] = P.rows.at(-1).seg; return b[0] - a[1]; };
  const body = n => g => cast(g) + tall(g) + arm(g) + span(n) + chest(g, K.W), P = K.parts, F = K.neck.mid + 2 * K.neck.dec;
  $('pcs').innerHTML = (P.front ? mk('Перед', P.front, body(K.yoke && P.front.rows.at(-1).seg.length < 2 ? P.front.last : K.yoke ? yawn(P.front) : F)) : mk('Левая полочка', P.left, g => cast(g) + tall(g) + arm(g) + chest(g, (K.W - K.gap) / 2)) + mk('Правая полочка', P.right, g => cast(g) + tall(g) + arm(g) + chest(g, (K.W - K.gap) / 2)))
    + mk('Спинка', P.back, body(K.yoke ? P.back.last : K.raglan ? K.B : K.NK))
    + (!P.sleeve ? '' : mk('Рукав, 2 детали', P.sleeve, g => span(K.up ? P.sleeve.last : K.c1) + tall(g) + cast(g) + (K.yoke ? '' : K.up ? v(g.x0 + g.w + 10, 34, g.y(K.under), cm(K.up / q), 1) + `<text x="160" y="${g.y(K.under) + 22}" text-anchor="middle">${cm(K.c1 / s)}</text>` : '')));
  $('pcs').insertAdjacentHTML('beforeend', K.yoke ? `<div><h3>Кокетка, вид сверху</h3>${ring()}<p>Петли со всех деталей вяжутся вместе ${P.yoke.turn >= P.yoke.rows.length ? 'по кругу' : P.yoke.turn ? 'по кругу, от начала мыса туда и обратно' : 'туда и обратно'}: ${P.yoke.cast} → ${P.yoke.last}, высота ${cm(P.yoke.rows.filter(r => !r.short).length / q)} см${P.yoke.pairs ? `, спинка выше на ${cm(2 * P.yoke.pairs / q)} см` : ''}, рядов с убавками по всей кокетке: ${P.yoke.rows.filter(r => r.d.some(d => d[0] === 'round')).length}.</p></div>` : '');
  $('pcs').dataset.n = $('pcs').querySelectorAll('svg').length;
  const [r, gg, b] = yarn(); document.documentElement.style.setProperty('--yarn', `rgb(${r},${gg},${b})`);
}
// Кокетка сверху: наружный край держит подрезы, внутренний — горловину; пунктир — ряды с убавками
function ring() {
  const Y = { ...K.parts.yoke, rows: K.parts.yoke.rows.filter(r => !r.short) }, h = Y.rows.length, r1 = 118, r0 = Math.max(34, r1 * (Y.last + (K.vee ? K.neck.mid + 2 * K.neck.dec : K.gap)) / Y.W), R = i => r1 - (r1 - r0) * i / h, at = (r, a) => [160 + r * Math.sin(a), 145 + r * Math.cos(a)];
  // a — угол от середины переда; разрез переда в ряду i, в долях оборота
  let full = Y.W; const cut = Y.rows.map(r => { for (const d of r.d) if (d[0] === 'round') full -= d[1]; return (full - (r.seg[0][1] - r.seg[0][0])) / full * Math.PI; }), L = cut.map((c, i) => at(R(i), c)), Q = cut.map((c, i) => at(R(i), -c)), j = Y.join, F = j.length === 4 ? j[0] : 2 * j[0] + (Y.W - Y.cast), e = F / Y.W * Math.PI, z = e + 2 * Math.PI * j[1] / Y.W;
  const arc = (r, a) => Array.from({ length: 73 }, (_, i) => at(r, a + (2 * Math.PI - 2 * a) * i / 72)), seam = a => `<path d="${line([at(r1, a), at(r0, a)], false)}" stroke="var(--soft)"/>`, word = (t, a, n) => { const [x, y] = at((r0 + r1) / 2 + 6, a); return `<text x="${x}" y="${y}" text-anchor="middle">${t}<tspan x="${x}" dy="18">${n}</tspan></text>`; };
  const k = cut.findIndex(c => c > 0), low = [...arc(r0, cut.at(-1)).reverse(), ...L.slice(Math.max(0, k)).reverse()], side = Q.slice(Math.max(0, k)), body = k ? line(arc(r1, 0)) + line(k < 0 ? arc(r0, 0) : [...side, ...low]) : line([...arc(r1, cut[0]), ...Q, ...low]);
  return `<svg viewBox="0 0 320 290" role="img" aria-label="Кокетка, вид сверху"><path d="${body}" fill-rule="evenodd" fill="var(--yarn)" fill-opacity=".3" stroke="var(--hot)" stroke-width="2"/>${Y.rows.map((r, i) => r.d.some(d => d[0] === 'round') ? `<path d="${line(arc(R(i), cut[i]), false)}" fill="none" stroke="var(--hot)" stroke-dasharray="4 4" opacity=".45"/>` : '').join('')}${[e, -e, z, -z].map(seam).join('')}${word('спинка', Math.PI, j[2])}${word('рукав', Math.PI / 2, j[1])}${word('рукав', -Math.PI / 2, j[1])}${j.length === 5 ? word('перед', e * .62, j[0]) + word('перед', -e * .62, j[0]) : K.vee ? `<text x="160" y="283" text-anchor="middle">перед ${j[0]}</text>` : word('перед', 0, j[0])}</svg>`;
}
// совсем чёрную пряжу высветляем, иначе сетки не видно
const yarn = () => { if (Z) return Z.colors[0]; const c = S.fit.color, l = c[0] * .3 + c[1] * .59 + c[2] * .11; return l < 70 ? c.map(v => Math.round(v * .6 + 55)) : c; };
const hook = () => S.how === 'hook';
function steps() {
  const n = k => `${k} ${hook() ? pl(k, 'столбик', 'столбика', 'столбиков') : pl(k)}`, rib = hook() ? 'столбиками без накида' : 'резинкой 1×1', end = hook() ? '' : ', закройте свободно';
  const out = ['Отпарьте детали и дайте высохнуть по размерам выкройки.'];
  if (K.yoke) { out[0] = 'Свяжите перед, спинку и два рукава до подреза, верхние петли не закрывайте.'; const r = K.parts.yoke; out.push(r.join.length === 5 ? 'Наденьте всё на круговые спицы по порядку: половина переда, рукав, спинка, рукав, другая половина переда. Свяжите кокетку туда и обратно.' : `Наденьте всё на круговые спицы по порядку: ${K.vee ? 'перед, рукав, спинка, рукав' : 'спинка, рукав, перед, рукав'}. Свяжите кокетку по кругу${K.vee ? ', а от начала мыса туда и обратно' : ''}.`); if (r.pairs) out.push(`Укороченные ряды поднимают спинку на ${cm(2 * r.pairs / K.q)} см.${hook() ? '' : ' На каждом повороте сделайте накид, а в следующем полном ряду провяжите его вместе с соседней петлёй, чтобы не было дырок.'}`); }
  else if (K.raglan) out.push('Сшейте четыре шва реглана: скос рукава к скосу переда и спинки, ряд к ряду. Подрезы сшейте друг с другом.'); else out.push('Сшейте оба плеча.');
  const high = (K.neck.K - 1) / K.q, holes = Math.max(3, Math.round(high / 8) + 1), buttons = `на второй планке посередине сделайте ${holes} ${pl(holes, 'петлю', 'петли', 'петель')} для пуговиц на равном расстоянии`;
  if (K.open && K.vee) out.push(`Планка одной полосой: ${K.yoke ? `вместе с ${K.rim} петлями на спице наберите` : 'поднимите по краю'} ${n(2 * K.edge + 2 * Math.round(K.neck.nd * .75) + K.rim)} вверх по правой полочке, вокруг шеи и вниз по левой. Свяжите ${cm(+K.m.band)} см ${rib}${end}. По дороге посередине полосы сделайте ${holes} ${pl(holes, 'петлю', 'петли', 'петель')} для пуговиц ниже выреза.`);
  else {
    const band = Math.round(K.collar * K.q * .75);
    out.push(K.yoke && !K.vee ? `Ворот: не снимая со спиц, свяжите ${n(K.pick)} ${rib} ${cm(K.collar)} см${end}.` : `Горловина: ${K.yoke ? `к ${K.rim} на спице поднимите петли по краям мыса, всего ${n(K.pick)},` : `поднимите по краю ${n(K.pick)}`} и свяжите ${cm(K.collar)} см ${rib} ${K.open ? 'туда и обратно' : 'по кругу'}${end}.${K.vee ? ' В каждом втором ряду убавляйте 2 петли в середине мыса.' : ''}`);
    if (K.open) out.push(`Планки: вдоль каждой полочки вместе с краем ворота поднимите ${n(K.edge + band)}, свяжите ${cm(+K.m.band)} см ${rib}${end}; ${buttons}.`);
  }
  if (K.bare) out.push(`Проймы: поднимите по краю каждой ${n(K.around)}, свяжите 2 см ${rib}${end}.`);
  else if (K.setin) out.push('Вшейте рукава: середина оката к плечевому шву, подрез к подрезу, остальное распределите ровно.');
  else if (K.yoke) out.push('Сшейте подрезы под мышками.');
  else if (!K.raglan) out.push('Приложите середину верхнего края рукава к плечевому шву и пришейте рукав к боковому краю проймы' + (K.arm ? ', верх бокового края рукава к подрезу.' : ' между маркерами.'));
  out.push(K.bare ? 'Сшейте бока, спрячьте концы нитей.' : 'Сшейте бока и рукава одним швом, спрячьте концы нитей.');
  if (K.yoke) out.push('Отпарьте готовую вещь и дайте высохнуть разложенной.');
  if (K.open) out.push('Пришейте пуговицы напротив петель.');
  $('steps').innerHTML = out.map(t => `<li>${t}</li>`).join('');
}

// ---------- ряды ----------
const part = (p = S.p) => K.parts[p[0] === 's' ? 'sleeve' : p], count = r => r.short ? r.live : r.seg.map(([a, b]) => b - a).reverse().join(' + ');
function chart() {
  const P = part(), d = S.done[S.p] || 0, n = P.rows.length, cw = Math.max(3, ($('cbox').clientWidth - 60) / P.W) * (1 + zoom * .6), ch = cw * K.s / K.q, H = n * ch, W = P.W * cw + 58, c = $('chart');
  const r = Math.min(devicePixelRatio || 1, 2, 8000 / Math.max(W, H)); c.width = W * r; c.height = (H + 10) * r; c.style.width = W + 'px'; c.style.height = H + 10 + 'px';
  const x = c.getContext('2d'); x.scale(r, r); const css = getComputedStyle(document.body), ink = css.color, [a1, a2, a3] = yarn(), light = a1 * .3 + a2 * .59 + a3 * .11 > 110, mark = light ? '#000' : '#fff';
  P.rows.forEach((q, i) => { const y = 4 + H - (i + 1) * ch; for (const [a, b] of q.seg) { x.fillStyle = `rgb(${a1},${a2},${a3})`; x.fillRect(29 + a * cw, y, (b - a) * cw, ch + .5); const z0 = Z && Z.cells[S.p]; if (z0) for (let z = a; z < b; z++) if (z0[i][z]) { x.fillStyle = rgb(Z.colors[z0[i][z]]); x.fillRect(29 + z * cw, y, cw + .4, ch + .5); } if (q.rib && !hook()) { x.fillStyle = mark + '3'; for (let z = a; z < b; z += 2) x.fillRect(29 + z * cw, y, cw, ch + .5); } } });
  const net = (step, al, lw) => { x.strokeStyle = mark; x.globalAlpha = al; x.lineWidth = lw; x.beginPath(); P.rows.forEach((q, i) => { const y = 4 + H - i * ch; for (const [a, b] of q.seg) { if (i % step === 0) { x.moveTo(29 + a * cw, y); x.lineTo(29 + b * cw, y); } for (let z = a; z <= b; z++) if ((z - (P.W - 1) / 2) % step === 0) { x.moveTo(29 + z * cw, y); x.lineTo(29 + z * cw, y - ch); } } }); x.stroke(); x.globalAlpha = 1; };
  if (cw > 4.5) net(1, .22, .5); net(10, .6, .9);
  x.fillStyle = ink; x.font = '500 12px system-ui,sans-serif'; for (let a = 10; a <= n; a += 10) { const y = 8 + H - (a - .5) * ch; x.textAlign = 'right'; x.fillText(a, 25, y); x.textAlign = 'left'; x.fillText(a, 33 + P.W * cw, y); }
  x.fillStyle = css.backgroundColor; x.globalAlpha = .6; if (d) x.fillRect(29, 4 + H - d * ch, P.W * cw, d * ch); x.globalAlpha = 1;
  if (d < n) { x.strokeStyle = ink; x.lineWidth = 2; x.strokeRect(28, 4 + H - (d + 1) * ch - 1, P.W * cw + 2, ch + 2); }
  c._g = { H, ch, cw }; return 4 + H - (d + 1) * ch;
}
function draw() {
  const halt = stops(part(), K), size = v => `ширина ${cm(v.width)} см, высота ${cm(v.height)} см`;
  const P = part(), n = P.rows.length, d = S.done[S.p] = Math.min(S.done[S.p] || 0, n), name = list().find(l => l[0] === S.p)[1];
  $('pname').textContent = name; pens();
  $('parts').innerHTML = list().map(([k, t]) => { const l = part(k).rows.length, q = Math.min(S.done[k] || 0, l); return `<button data-k="${k}" aria-pressed="${k === S.p}">${t}${q === l ? ' ✓' : q ? ` ${q}/${l}` : ''}</button>`; }).join('');
  $('rows').innerHTML = P.rows.map((r, i) => `<li><button data-i="${i}" aria-pressed="${i < d}" class="${r.d.length ? 'act' : ''}${i === d ? ' cur' : ''}"><span class="n">${i + 1}</span><span class="t">${rowHTML(P, i, S.p)}${halt[i] ? `<em>Измерьте: ${size(halt[i])}</em>` : ''}</span><span class="c">${count(r)}</span></button></li>`).join('');
  const y = chart(); $('cbox').scrollTop = y - $('cbox').clientHeight / 2; $('rbox').scrollTop = $('rows').children[Math.min(d, n - 1)].offsetTop - $('rbox').clientHeight / 2;
  const nx = list()[list().findIndex(l => l[0] === S.p) + 1], rest = `${P.live ? `не закрывайте, оставьте ${P.last} ${pl(P.last)} на спице` : hook() ? 'обрежьте нить' : `${P.last === 1 ? 'закройте последнюю' : 'закройте оставшиеся'} ${P.last} ${pl(P.last)}${P.rows.at(-1).seg.length > 1 ? ' с каждой стороны' : ''}`}`;
  $('now').innerHTML = d < n ? `<small>${name}, ряд ${d + 1} из ${n}, после него ${hook() ? 'столбиков' : 'петель'}: ${count(P.rows[d])}</small>${rowHTML(P, d, S.p)}${halt[d - 1] ? `<em>Измерьте деталь: ${size(halt[d - 1])}. Если не сходится на 1 см и больше, поправьте плотность</em>` : ''}` : `<small>${name}: ${rest}</small>${nx ? 'Дальше: ' + nx[1] : 'Все детали связаны, переходите к сборке'}`;
  $('ok').textContent = d < n || !nx ? 'Готово' : 'Дальше'; $('back').disabled = !d; $('back').style.opacity = d ? 1 : .45;
}
const to = n => { S.done[S.p] = Math.max(0, Math.min(part().rows.length, n)); draw(); save(); }, tap = i => to((S.done[S.p] || 0) === i + 1 ? i : i + 1);
$('parts').onclick = e => { const b = e.target.closest('[data-k]'); if (b) { S.p = b.dataset.k; draw(); save(); document.querySelector(`[data-k="${S.p}"]`).focus(); } };
$('rows').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { tap(+b.dataset.i); $('rows').children[+b.dataset.i].firstChild.focus({ preventScroll: true }); } };
$('chart').onclick = e => { const g = $('chart')._g, i = Math.floor((4 + g.H - e.offsetY) / g.ch); if (i < 0 || i >= part().rows.length) return; if (pen === null) return tap(i);
  const x = Math.floor((e.offsetX - 29) / g.cw); if (!part().rows[i].seg.some(([a, b]) => x >= a && x < b)) return;
  if (S.fixes.key !== sort()) S.fixes = { key: sort(), cells: {} }; S.fixes.cells[[S.p, i, x].join(' ')] = pen; Z.cells[S.p][i][x] = pen; wool(); draw(); save(); };
$('back').onclick = () => to((S.done[S.p] || 0) - 1);
$('ok').onclick = () => { const d = S.done[S.p] || 0; if (d < part().rows.length) return to(d + 1); const x = list()[list().findIndex(l => l[0] === S.p) + 1]; if (x) { S.p = x[0]; draw(); save(); } else $('steps').scrollIntoView({ block: 'center' }); };
$('zi').onclick = () => { zoom = Math.min(6, zoom + 1); draw(); }; $('zo').onclick = () => { zoom = Math.max(0, zoom - 1); draw(); };
// Вся схема одним файлом: детали по петлям, цвета, плотность, размеры и сборка. Открывается на странице готовой схемы
$('keep').onclick = () => {
  const pieces = list().map(([key, name]) => { const P = part(key), z = Z?.cells[key], has = (r, x) => r.seg.some(([a, b]) => x >= a && x < b); return { name, rows: P.rows.map((r, i) => Array.from({ length: P.W }, (_, x) => has(r, x) ? z ? z[i][x] : 0 : -1)), kinds: P.rows.map(r => Array.from({ length: P.W }, (_, x) => !has(r, x) ? 'x' : r.rib && x % 2 ? 'p' : 'k')) }; });
  const a = document.createElement('a'), text = Formats.save({ title: 'Вязание по фото', gauge: { s: K.s * 10, q: K.q * 10 }, colors: Z ? Z.colors : [S.fit.color.map(Math.round)], sizes: K.m, steps: [...$('steps').children].map(l => l.textContent), pieces });
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = 'схема.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
// Готовая вещь на фигуре: тело по тому, на кого вяжем
const worn = View3D.mount($('worn'), () => { const b = man(); return K ? { K, cells: Z?.cells, colors: Z ? Z.colors : [S.fit.color.map(Math.round)], who: b && { group: b.group, chest: b.chest, arm: b.wrist } } : { error: 'Сначала нужна схема' }; });
$('print').onclick = () => print(); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => K && draw()); let lw = innerWidth; addEventListener('resize', () => { if (innerWidth !== lw && K) { lw = innerWidth; draw(); } });

function show(aim = true) {
  const on = !!S.img; $('app').classList.toggle('empty', !on); $('drop').hidden = on; $('work').hidden = !on; if (aim) mode(1);
  if (on) $('img').src = S.img.url; for (const k of ['what', 'real', 'gs', 'gr', 'how', ...Object.keys(SHAPES)]) $(k).value = S[k]; lock();
}
helpers(); show(); refresh(); if (S.img) say(S.fit ? 'Продолжаем с прошлого раза' : ASK);
