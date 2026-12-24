// ═══════════════════════════════════════════════════════════════════
// 冰水主機房 設計基準與計算引擎 (純計算，不含 THREE)
// 系統：水冷離心冰機 ×2 + V 型乾冷器 (密閉式冷卻水) + 串聯式水側經濟器
// ═══════════════════════════════════════════════════════════════════
const PLANT_SPEC = (() => {
  const CP = 4.186;          // kJ/(kg·K)
  const G = 9.81;
  const RT_KW = 3.517;

  // 水密度 (kg/m³)，0–60°C 多項式 (Kell 簡化)，誤差 < 0.1%
  const rhoW = t => 1000 * (1 - ((t + 288.9414) / (508929.2 * (t + 68.12963))) * (t - 3.9863) ** 2);

  // R-134a 飽和壓力 kPa(abs)，ASHRAE 表
  const R134A = [[0, 292.8], [5, 349.9], [10, 414.6], [15, 488.5], [20, 571.7], [25, 665.8],
    [30, 770.2], [35, 887.0], [40, 1016.6], [45, 1160.2], [50, 1318.1], [55, 1491.6]];
  const psat = t => {
    for (let i = 0; i < R134A.length - 1; i++) {
      const [t0, p0] = R134A[i], [t1, p1] = R134A[i + 1];
      if (t <= t1) return p0 + (p1 - p0) * (t - t0) / (t1 - t0);
    }
    return R134A[R134A.length - 1][1];
  };

  // 管徑 (DN → 外徑 m, 內徑 m, PN16 法蘭外徑 m, 螺栓數, 螺栓節圓 m)
  const PIPE = {
    50: { od: 0.0603, id: 0.0525, fl: 0.165, nb: 4, pcd: 0.125 },
    100: { od: 0.1143, id: 0.1023, fl: 0.220, nb: 8, pcd: 0.180 },
    150: { od: 0.1683, id: 0.1541, fl: 0.285, nb: 8, pcd: 0.240 },
    200: { od: 0.2191, id: 0.2027, fl: 0.340, nb: 12, pcd: 0.295 },
    250: { od: 0.2730, id: 0.2545, fl: 0.405, nb: 12, pcd: 0.355 },
    300: { od: 0.3239, id: 0.3048, fl: 0.460, nb: 12, pcd: 0.410 },
    350: { od: 0.3556, id: 0.3334, fl: 0.520, nb: 16, pcd: 0.470 },
    400: { od: 0.4064, id: 0.3810, fl: 0.580, nb: 16, pcd: 0.525 },
    450: { od: 0.4570, id: 0.4286, fl: 0.640, nb: 20, pcd: 0.585 },
  };
  const velocity = (m3h, dn) => (m3h / 3600) / (Math.PI * PIPE[dn].id ** 2 / 4);

  // ── 設計基準 ───────────────────────────────────────────────
  const D = {
    chillerCount: 2,
    chillerRT: 800,
    refrigerant: 'R-134a',
    chws: 12.0, chwr: 18.0,          // 冰水 °C
    dbDesign: 35.0,                  // 外氣乾球設計溫度 °C
    dcApproach: 6.0,                 // 乾冷器出水 − 外氣乾球
    cwDT: 6.0,                       // 冷卻水溫差
    evapApproach: 1.2, condApproach: 1.0,
    copDesign: 4.8,                  // 冷凝 48°C / 蒸發 10.8°C 工況 (約 63% Carnot)
    dcUnitKW: 850,                   // 單台 V 型乾冷器額定 (DB 35°C, 47→41°C)
    dcFans: 12, dcFanDia: 0.91,
    chwpHead: 32, cwpHead: 28,       // 泵揚程 m
    pumpEff: 0.84,
    tes: { count: 3, dia: 2.8, straight: 5.6, fom: 0.90 },   // 室外立式分層蓄冷槽 3 × 40 m³ 並聯
    fchx: { kw: 3000, approach: 1.5 },             // 自然冷卻板換
    dcApproachFC: 4.5,                             // 冬季風扇全速時乾冷器趨近
    opLoadKW: 2990,                                // 預設運轉負載 (≈850 RT)
  };
  D.cws = D.dbDesign + D.dcApproach;  // 41.0 進冷凝器
  D.cwr = D.cws + D.cwDT;             // 47.0 回乾冷器

  const IEC_MOTORS = [11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160];
  const motorFor = kw => IEC_MOTORS.find(m => m >= kw * 1.1) || IEC_MOTORS[IEC_MOTORS.length - 1];

  function design() {
    const capKW = D.chillerRT * RT_KW;
    const chwMeanT = (D.chws + D.chwr) / 2, cwMeanT = (D.cws + D.cwr) / 2;
    const chwFlow = capKW / (CP * (D.chwr - D.chws)) / rhoW(chwMeanT) * 3600;      // m³/h per chiller
    const hrKW = capKW * (1 + 1 / D.copDesign);
    const cwFlow = hrKW / (CP * D.cwDT) / rhoW(cwMeanT) * 3600;
    const totalHR = hrKW * D.chillerCount;
    const dcCount = Math.ceil(totalHR / D.dcUnitKW);

    const pump = (q, h, t) => {
      const shaft = rhoW(t) * G * (q / 3600) * h / 1000 / D.pumpEff;
      return { flow: q, head: h, shaftKW: shaft, motorKW: motorFor(shaft) };
    };
    const tSat = { evap: D.chws - D.evapApproach, cond: D.cwr + D.condApproach };

    const tes = D.tes;
    const tesUnitVol = Math.PI * tes.dia ** 2 / 4 * tes.straight + 2 * Math.PI * tes.dia ** 3 / 24; // 2:1 橢圓封頭
    const tesVol = tesUnitVol * tes.count;
    const tesKWh = tesVol * rhoW(chwMeanT) * CP * (D.chwr - D.chws) * tes.fom / 3600;

    return {
      capKW, chwFlow, cwFlow, hrKW, totalHR, dcCount,
      chwp: pump(chwFlow, D.chwpHead, chwMeanT),
      cwp: pump(cwFlow, D.cwpHead, cwMeanT),
      tSat,
      pEvap: psat(tSat.evap), pCond: psat(tSat.cond),
      carnotCOP: (tSat.evap + 273.15) / (tSat.cond - tSat.evap),
      tesUnitVol, tesVol, tesKWh, tesRTh: tesKWh / RT_KW,
      tesMinDesign: tesKWh / (capKW * D.chillerCount) * 60,
      fcFullDB: D.chws - D.fchx.approach - D.dcApproachFC,
      fcPartDB: D.chwr - D.fchx.approach - D.dcApproachFC,
      vel: {
        chwBranch: velocity(chwFlow, 300), chwHeader: velocity(chwFlow * 2, 400),
        cwBranch: velocity(cwFlow, 350), cwHeader: velocity(cwFlow * 2, 450),
        dcBranch: velocity(cwFlow * 2 / dcCount, 150),
      },
    };
  }

  // 運轉點：以負載 kW 推估 (變流量一次側，Δp 設定 40% 設計揚程)
  function operating(loadKW) {
    const d = design();
    const rt = loadKW / RT_KW;
    const chwFlow = loadKW / (CP * (D.chwr - D.chws)) / rhoW((D.chws + D.chwr) / 2) * 3600;
    const hr = loadKW * (1 + 1 / D.copDesign);
    const cwFlow = hr / (CP * D.cwDT) / rhoW((D.cws + D.cwr) / 2) * 3600;
    const nRun = Math.max(1, Math.ceil(loadKW / d.capKW - 1e-6));
    const plr = loadKW / (nRun * d.capKW);
    const pumpOp = (designPump, qTotal) => {
      const q = qTotal / nRun, qr = q / designPump.flow;
      const hr_ = 0.4 + 0.6 * qr * qr;                        // 系統曲線 (控制揚程 40%)
      const n = Math.min(1, Math.max(qr, Math.sqrt(hr_)));     // 轉速比 (近似)
      const kw = rhoW(20) * G * (q / 3600) * designPump.head * hr_ / 1000 / (D.pumpEff - 0.06);
      return { flow: q, head: designPump.head * hr_, hz: 50 * n, kw };
    };
    return {
      rt, chwFlow, cwFlow, nRun, plr,
      chwp: pumpOp(d.chwp, chwFlow), cwp: pumpOp(d.cwp, cwFlow),
      fla: Math.min(100, plr * 100 * 1.02), igv: Math.min(100, 20 + plr * 75),
      tesMin: d.tesKWh / loadKW * 60,
    };
  }

  return { D, PIPE, RT_KW, CP, rhoW, psat, velocity, design, operating };
})();
