// ── PG25 (25% Propylene Glycol) 流體物性表（V1.9d Phase 4）─────────────────────
// 規則：每一列皆附公開出版出處；未查證之溫度（如 50～60 °C）不編造。
(function (root) {
  'use strict';

  const PG25_TABLE = [
    {
      tempC: 20,
      rhoKgM3: 1030.3,
      muPas: 2.72e-3,
      nuM2s: +(2.72e-3 / 1030.3).toFixed(9), // 2.640e-6 m²/s
      cpKjKgK: 4.07,
      kWmK: 0.456,
      source: 'The Dow Chemical Company — DOWFROST™ LC 25 Technical Data Sheet (Form No. 180-01627 / 971-0077)',
    },
    {
      tempC: 40,
      rhoKgM3: 1020.3,
      muPas: 1.47e-3,
      nuM2s: +(1.47e-3 / 1020.3).toFixed(9), // 1.441e-6 m²/s
      cpKjKgK: 4.12,
      kWmK: 0.476,
      source: 'The Dow Chemical Company — DOWFROST™ LC 25 Technical Data Sheet (Form No. 180-01627 / 971-0077)',
    },
  ];

  function getPg25(tempC) {
    const t = Number(tempC);
    if (!Number.isFinite(t) || !PG25_TABLE.length) return { ok: false, reason: '無可用 PG25 物性表或溫度無效' };
    const exact = PG25_TABLE.find(r => r.tempC === t);
    if (exact) return { ok: true, interpolated: false, ...exact };
    const minT = PG25_TABLE[0].tempC, maxT = PG25_TABLE[PG25_TABLE.length - 1].tempC;
    if (t < minT || t > maxT) {
      return { ok: false, reason: `溫度 ${t} °C 超出已查證範圍 (${minT}–${maxT} °C)` };
    }
    for (let i = 0; i < PG25_TABLE.length - 1; i++) {
      const a = PG25_TABLE[i], b = PG25_TABLE[i + 1];
      if (t >= a.tempC && t <= b.tempC) {
        const w = (t - a.tempC) / (b.tempC - a.tempC);
        const lerp = (va, vb) => va + (vb - va) * w;
        const rhoKgM3 = +lerp(a.rhoKgM3, b.rhoKgM3).toFixed(2);
        const muPas = +lerp(a.muPas, b.muPas).toFixed(6);
        const nuM2s = +(muPas / rhoKgM3).toFixed(9);
        const cpKjKgK = +lerp(a.cpKjKgK, b.cpKjKgK).toFixed(3);
        return { ok: true, interpolated: true, tempC: t, rhoKgM3, muPas, nuM2s, cpKjKgK, source: `${a.source}（${a.tempC}–${b.tempC} °C 線性內插）` };
      }
    }
    return { ok: false, reason: '查表失敗' };
  }

  const FluidProps = { PG25_TABLE, getPg25 };
  root.FluidProps = FluidProps;
  if (typeof module !== 'undefined' && module.exports) module.exports = FluidProps;
})(typeof window !== 'undefined' ? window : globalThis);
