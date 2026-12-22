// Фигура человека по меркам. Данные готовит sim/figure.py: по три фигуры на группу и сдвиги на сантиметр роста, талии, бёдер и руки.
// Сантиметры, z вверх, пол на нуле, лицом к -y; левая рука человека в сторону +x
(function (root) {
  const KEYS = ['height', 'chest', 'waist', 'hips', 'arm'];
  function open(meta, buf) {
    const n = meta.n, at = { p: 0 }, take = (T, len) => { const size = len * T.BYTES_PER_ELEMENT, a = new T(buf.slice(at.p, at.p + size)); at.p += size; return a; };
    const F = take(Uint16Array, meta.faces * 3), arm = take(Uint8Array, n), sets = {};
    for (const [g, d] of Object.entries(meta.groups)) sets[g] = { ...d, V: d.bodies.map(() => take(Int16Array, n * 3)), D: Object.fromEntries(Object.entries(d.moves).map(([k, q]) => [k, [take(Int8Array, n * 3), q]])) };
    const ring = (V, r) => { let t = 0, a = null, z = null; const p = ([i, j, k]) => [0, 1, 2].map(c => V[3 * i + c] + k * (V[3 * j + c] - V[3 * i + c])); for (const e of [...r, r[0]]) { const b = p(e); if (a) t += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); a = b; z ??= b; } return t; };
    function measure(V) { // те же мерки, что снимает портной
      let lo = 1e9, hi = -1e9; for (let i = 2; i < V.length; i += 3) { lo = Math.min(lo, V[i]); hi = Math.max(hi, V[i]); }
      const q = ['nape', 'shoulder', 'elbow', 'wrist'].map(k => meta.point[k]); let armLen = 0; for (let i = 1; i < 4; i++) armLen += Math.hypot(...[0, 1, 2].map(c => V[3 * q[i] + c] - V[3 * q[i - 1] + c]));
      return { height: hi - lo, chest: ring(V, meta.ring.chest), waist: ring(V, meta.ring.waist), hips: ring(V, meta.ring.hips), arm: armLen };
    }
    // want: мерки в сантиметрах; чего нет, берётся обычное для такого обхвата груди
    function shape(group, want = {}) {
      const G = sets[group], B = G.bodies, chest = want.chest || B[1].chest, side = chest < B[1].chest ? 0 : 1, k = Math.max(-.6, Math.min(1.5, (chest - B[side].chest) / (B[side + 1].chest - B[side].chest))), V = new Float32Array(n * 3), P = G.V[side], Q = G.V[side + 1];
      for (let i = 0; i < V.length; i++) V[i] = (P[i] + k * (Q[i] - P[i])) / 100;
      for (let pass = 0; pass < 4; pass++) { const now = measure(V); for (const [key, [D, q]] of Object.entries(G.D)) if (want[key]) { const d = (want[key] - now[key]) * q; if (Math.abs(d) > 1e-6) for (let i = 0; i < V.length; i++) V[i] += d * D[i]; } }
      let lo = 1e9; for (let i = 2; i < V.length; i += 3) lo = Math.min(lo, V[i]); for (let i = 2; i < V.length; i += 3) V[i] -= lo;
      return { V, F, arm, n, point: meta.point, size: measure(V) };
    }
    return { shape, measure, usual: g => sets[g].bodies };
  }
  root.Figure = { open, KEYS, load: async () => { const [m, b] = await Promise.all([fetch('figure.json').then(r => r.json()), fetch('figure.bin').then(r => r.arrayBuffer())]); return open(m, b); } };
  if (typeof module !== 'undefined') module.exports = root.Figure;
})(typeof window !== 'undefined' ? window : globalThis);
