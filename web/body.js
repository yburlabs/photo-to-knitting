// Вещь по чужому фото: фасон берём со снимка, размер — с человека, для которого вяжем.
// Обхваты тела в сантиметрах: средние значения таблиц Craft Yarn Council (woman-size, man-size, child/youth size).
// Столбцы: размер, обхват груди, от шеи сзади до запястья, ширина спины, обхват руки вверху, глубина проймы тела
(function (root) {
  const { grade } = typeof module !== 'undefined' ? require('./pattern.js') : root.Pattern;
  const TABLE = {
    w: ['Женщина', [['XS', 73.5, 67, 36, 25, 16], ['S', 83.5, 69, 37.5, 26, 17], ['M', 94, 72, 40, 28, 18], ['L', 104, 74, 42.5, 30.5, 20], ['XL', 114, 74, 44.5, 34.5, 21], ['2XL', 124.5, 77, 45.5, 39.5, 22], ['3XL', 134.5, 78, 45.5, 43, 23.5], ['4XL', 144.5, 81, 47, 47, 25], ['5XL', 155, 81, 47, 49.5, 26]]],
    m: ['Мужчина', [['S', 89, 82, 40, 30.5, 22], ['M', 99, 84, 42.5, 33, 23.5], ['L', 109, 87, 45, 38, 25], ['XL', 119, 89.5, 46, 39.5, 26], ['2XL', 129.5, 92, 49.5, 42, 28], ['3XL', 139.5, 94.5, 49.5, 44.5, 29], ['4XL', 150, 97, 53, 47, 30.5], ['5XL', 160, 100, 56.5, 48, 32]]],
    c: ['Ребёнок', [['2 года', 53, 45.5, 23.5, 17.5, 10.5], ['4 года', 58.5, 49.5, 25, 19, 12], ['6 лет', 63.5, 52, 26, 20.5, 12.5], ['8 лет', 67, 56, 27, 21.5, 14], ['10 лет', 71, 61, 28.5, 22, 15.5], ['12 лет', 76, 66, 30.5, 23, 16.5], ['14 лет', 80, 68.5, 31, 23.5, 17.5], ['16 лет', 82.5, 71, 33, 24, 19]]],
  };
  const named = ([name, chest, wrist, cross, upper, armhole]) => ({ name, chest, wrist, cross, upper, armhole });
  // who: «w-M», «c-6 лет» или свои обхват груди и длина до запястья; остальное тогда берём у соседних размеров
  function person(who, own = {}) {
    if (who !== 'own') { const [g, n] = who.split('-'), r = TABLE[g]?.[1].find(v => v[0] === n); return r ? { group: g, ...named(r) } : null; }
    const chest = +own.chest, wrist = +own.wrist; if (!(chest >= 45 && chest <= 170)) return null;
    const group = chest < 73 ? 'c' : 'w', t = TABLE[group][1].map(named); let i = t.findIndex(v => v.chest >= chest); if (i < 1) i = i < 0 ? t.length - 1 : 1;
    const a = t[i - 1], b = t[i], k = Math.max(-.5, Math.min(1.5, (chest - a.chest) / (b.chest - a.chest))), mid = n => a[n] + (b[n] - a[n]) * k;
    return { group, name: '', chest, wrist: wrist >= 35 && wrist <= 110 ? wrist : mid('wrist'), cross: mid('cross'), upper: mid('upper'), armhole: mid('armhole') };
  }
  const width = (b, ease) => (b.chest + ease) / 2;
  // Сколько сантиметров в мерке с фото. Чужую вещь снимали обычно в среднем размере. Длинный рукав кончается
  // у запястья, а длина руки известна: отсюда масштаб и прибавка на свободу. Без рукава прибавку берём обычную
  function scale(p, b, { kind = 'long', hidden = false } = {}) {
    const base = named(TABLE[b.group][1].find(v => v[0] === (b.group === 'c' ? '8 лет' : 'M'))), arm = p.sleeve + p.shoulders / 2, long = !hidden && kind === 'long' && arm > p.length * .8, usual = hidden ? 13 : 8;
    const k = long ? base.wrist / arm : width(base, usual) / p.chest, ease = 2 * p.chest * k - base.chest;
    return { base, long, k: width(base, Math.max(0, Math.min(34, ease))) / p.chest, ease: Math.round(Math.max(0, Math.min(34, ease))) };
  }
  // Вещь на человеке: длина спереди в долях руки (person.py) переносится на руку того, для кого вяжем.
  // Спереди видна не вся длина: около 0,3 руки уходит за плечо, а поднятые руки (lift: угол плеча от вертикали) поднимают и низ.
  // Рука по точкам тела (плечевой сустав — запястье) короче табличной «от шеи до запястья минус полспины»: у женщин в 0,83 раза, у мужчин в 0,72.
  // Посчитано на 27 фото манекенов GarmentCode (папка sim): 7 тел, руки на 40° и в стороны, свитеры 46–72 см, разная съёмка.
  // Ошибка длины в середине 1,7%, худшая 7,4%; на фото, не участвовавшем в подборе, в середине 2,1%, худшая 8,8%. Для детей манекена нет: взято женское
  const OVER = 0.318, LIFT = 0.124, ARM = { w: 0.834, m: 0.715, c: 0.834 };
  // Ширина на человеке: спереди видна ширина торса без рукавов (person.py, width). По ней свободу вещи угадать трудно: на тех же
  // 27 фото ошибка ширины в середине 3,7%, худшая 7,2%. Но это лучше, чем силуэт с руками: он давал на 12% уже
  const onBodyWidth = (o, b) => (0.2204 * o.width + 1.1383) * (b.wrist - b.cross / 2) * ARM[b.group] * (b.group === 'm' ? 1.0559 : 1);
  // Пройма прямого рукава на человеке: ширина рукава поперёк плеча (person.py, upper). На 33 фото манекенов с проймами 17–24 см
  // ошибка в середине 2%, худшая 11%. Горловину и манжету так взять не вышло: спереди они почти не зависят от настоящих
  const onBodyArmhole = (o, b) => (1.179 * o.upper + 0.169) * (b.wrist - b.cross / 2) * ARM[b.group];
  // Горловина и манжета прямого рукава на человеке: спереди их не прочесть, берём из пропорций опубликованных схем DROPS (8952, 9560):
  // манжета в разложенном виде 0,57 глубины проймы (разброс 0,56–0,61), горловина 1,25 (1,08–1,42, зависит от модели)
  // Рукав шире 0,4 руки у плеча (у прямых на манекенах 0,20–0,31) — фонарик или складки: по нему пройму не считаем
  const straight = o => o.upper <= 0.4;
  // Низ закрыт рамкой или краем кадра, или руки подняты выше плеч (на манекенах так не снимали): длину по телу не берём
  // Руки выше плеч растягивают вещь вширь: на 3 фото DROPS ширина вышла на 21–22% больше. Ширину по таким фото не берём
  const wide = o => !!o?.width && !o.pose?.includes('raised');
  const blind = o => !!o.pose && (o.pose.includes('cut') || o.pose.includes('raised') || o.pose.includes('sitting'));
  // Несколько фото одной вещи: длина и ширина по каждому, середина. Из трёх и больше откидываем тех, кто дальше 8% от середины
  function many(os, b) {
    const mid = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
    const pick = a => { if (!a.length) return null; const m = mid(a), keep = a.length > 2 ? a.filter(v => Math.abs(v / m - 1) <= 0.08) : a; return { v: mid(keep), n: a.length, off: a.length - keep.length, lo: Math.min(...a), hi: Math.max(...a) }; };
    return { length: pick(os.filter(o => o?.ratio && !blind(o)).map(o => onBody(o, b))), width: pick(os.filter(o => o?.width && !o.pose?.includes('raised')).map(o => onBodyWidth(o, b))) };
  }
  // Ширина горловины с фото не читается (на 21 фото манекенов и 9 настоящих не связана с настоящей): зависит от модели вещи.
  // Берём от ширины спины человека по виду горловины, который выбирают помощники. Доли по схемам DROPS: 9545 узкая 0,44–0,49,
  // 8952 и 10086 обычная 0,48–0,55, 9560 широкая 0,60–0,68; розовый свитер-лодочка 28 см на M (спина 40) = 0,7
  const NECK = { narrow: 0.46, regular: 0.53, wide: 0.68 };
  const neckOf = (b, collar) => (NECK[collar] ?? NECK.regular) * b.cross;
  // Короткий рукав на человеке: конец рукава в долях руки (person.py cuff_at). На манекенах и длинных рукавах DROPS 0,96–1,18,
  // на коротких 0,5–0,67, на 3/4 около 0,83. Ниже 0,8 рукав кончается там же на руке того, для кого вяжем; иначе у запястья
  const SHORT = 0.8;
  const sleeveOn = (reach, b, shoulders) => reach < SHORT ? Math.max(6, b.cross / 2 + reach * (b.wrist - b.cross / 2) - shoulders / 2) : Math.max(8, b.wrist - shoulders / 2);
  const dropParts = armhole => ({ cuff: 0.57 * armhole, neck: 1.25 * armhole });
  const onBody = (o, b) => (o.ratio + OVER + LIFT * ((o.lift ?? 45) - 45) / 45) * (b.wrist - b.cross / 2) * ARM[b.group];
  // ease: прибавка к обхвату груди, см; null — как у вещи на фото
  function dress(p, b, ease, { cut = 'drop', kind = 'long', hidden = false } = {}) {
    const z = scale(p, b, { kind, hidden }), free = ease ?? z.ease, grow = b.group === 'c' ? b.chest / z.base.chest : 1, m0 = {};
    for (const k in p) m0[k] = p[k] * z.k * grow; // детская одежда меняется с возрастом целиком
    const m = grade(m0, width(b, free)), bare = cut === 'none';
    if ((cut === 'setin' || bare) && m.shoulders > m.chest * .86) { const was = m.shoulders; m.shoulders = Math.min(m.chest * .86, b.cross + free * .15); m.sleeve += (was - m.shoulders) / 2; }
    m.armhole = Math.max(m.armhole, b.armhole + 1 + free * .1); m.upper = Math.max(Math.min(m.upper, m.armhole), (b.upper + 4) / 2);
    if (bare) return m;
    if (z.long || hidden) { // длинный рукав должен кончаться у запястья, где бы ни кончался на фото
      m.sleeve = Math.max(8, b.wrist - m.shoulders / 2); if (hidden) m.cuff = m.puff = b.upper * .38; m.cuff = Math.max(m.cuff, b.upper * .3);
    } else { m.sleeve = Math.max(m.sleeve, b.group === 'c' ? 6 : 9); m.cuff = Math.max(m.cuff, m.armhole * .8); }
    m.puff = Math.max(m.puff, m.cuff); return m;
  }
  const api = { TABLE, person, width, scale, dress, onBody, onBodyWidth, onBodyArmhole, dropParts, straight, blind, many, neckOf, sleeveOn, SHORT, wide };
  if (typeof module !== 'undefined') module.exports = api; else root.Body = api;
})(globalThis);
