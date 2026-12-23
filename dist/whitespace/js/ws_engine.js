// ═══════════════════════════════════════════════════════════════════
// 白區熱平衡 / 水力 / 電力計算（純計算，不碰 3D 與 DOM）
// 所有面板、螢幕、銘牌上的數字都由這裡來，避免各處寫死而互相矛盾
// ═══════════════════════════════════════════════════════════════════
const WSEngine = (() => {
  const D = {
    vdc: 800,
    // 機櫃（數量 / 額定 kW / 液冷捕捉率）。VR200 NVL72 為全液冷托盤，保留 5% 表面與接頭散熱進空氣側
    compute: { n: 12, kW: 240, liq: 0.95 },
    network: { n: 8, kW: 18, liq: 0 },
    sidecar: { n: 4, lossKW: 5 },                 // 直流備援/超級電容櫃：不算 IT，只計自身損耗
    // 二次側 TCS：PG25
    tcs: { tS: 45, tR: 57, rho: 1010, cp: 3.95, mu: 0.9e-3 },
    // 一次側 FWS：水
    fws: { tS: 40, tR: 52, rho: 990, cp: 4.18, mu: 0.6e-3 },
    cdu: { n: 2, ratedKW: 1500, uPhe: 5000, etaP: 0.72, etaM: 0.93, rackDP: 100, pheDP: 45, filterDP: 20, suctionBar: 1.5, rpm0: 2950, dp0: 240 },
    headerID: 0.1345, hoseID: 0.0508,             // DN125 Sch10S / DN50 軟管
    fan: { n: 2, ratedKW: 180, tS: 18.5, tR: 32, rho: 1.18, cp: 1.006, dp: 320, eta: 0.6, cells: 16, face: 2.4 * 2.2, chwS: 7, chwR: 13 },
    gpu: { kW: 1.8, rjl: 0.014 },                 // 接面到液體熱阻 °C/W
    copAir: 5.0, fwsPumpHead: 25, rejectFan: 0.01, aux: 10,
    sst: { p0: 6.7, k: 34.1, kW: 2000 }, busLoss: 0.002,   // 與 mep-room 800 VDC 計算一致
  };
  // Swamee–Jain
  const fric = (re, rr) => (re < 2300 ? 64 / re : 0.25 / Math.log10(rr / 3.7 + 5.74 / re ** 0.9) ** 2);
  const vel = (q, id) => q / (Math.PI * id * id / 4);
  function dpPipe(q, id, L, K, f, eps = 4.5e-5) {        // q m³/s → kPa
    const v = vel(q, id), re = f.rho * v * id / f.mu;
    return (fric(re, eps / id) * L / id + K) * 0.5 * f.rho * v * v / 1000;
  }

  function solve({ chillerPower = null } = {}) {
    const C = D.compute, N = D.network, T = D.tcs, F = D.fws, U = D.cdu, A = D.fan;
    const it = C.n * C.kW + N.n * N.kW;
    const qLiq = C.n * C.kW * C.liq + N.n * N.kW * N.liq;
    const sideLoss = D.sidecar.n * D.sidecar.lossKW;
    const qAir = it - qLiq + sideLoss;
    // ── 液冷：每台 CDU 供一列 ──
    const perCDU = qLiq / U.n;
    const qT = perCDU / (T.rho * T.cp * (T.tR - T.tS));            // m³/s
    const qF = perCDU / (F.rho * F.cp * (F.tR - F.tS));
    const rackLiq = C.kW * C.liq, qRack = qT / (C.n / U.n);
    const d1 = T.tR - F.tR, d2 = T.tS - F.tS, lmtd = Math.abs(d1 - d2) < 1e-6 ? d1 : (d1 - d2) / Math.log(d1 / d2);
    const areaPhe = perCDU * 1000 / (U.uPhe * lmtd);
    const eff = (F.tR - F.tS) / (T.tR - F.tS);                      // 一次側溫度效率
    const dpHdr = dpPipe(qT, D.headerID, 18, 6, T), dpHose = dpPipe(qRack, D.hoseID, 2.6, 4, T);
    const dpExt = dpHdr + dpHose + U.rackDP, dpTot = dpExt + U.pheDP + U.filterDP;
    const cduPump = qT * dpTot / (U.etaP * U.etaM);                 // kW
    // ── 氣冷：風牆 ──
    const per = qAir / A.n, cmh = per / (A.rho * A.cp * (A.tR - A.tS)) * 3600;
    const fanKW = cmh / 3600 * A.dp / A.eta / 1000;
    const qCHW = (per + fanKW) / (4.19 * 1000 * (A.chwR - A.chwS)) * 3600;
    // ── 電力 ──
    const side = it / 2, sstLoss = 2 * (D.sst.p0 + D.sst.k * (side / D.sst.kW) ** 2);
    const parts = {
      '800 VDC 轉換與匯流排': sstLoss + it * D.busLoss,
      '直流備援櫃': sideLoss,
      'CDU 泵': cduPump * U.n,
      '風牆風機': fanKW * A.n,
      '冰水系統（氣側）': chillerPower != null ? chillerPower : (qAir + fanKW * A.n) / D.copAir,
      '廠務水泵': U.n * qF * F.rho * 9.81 * D.fwsPumpHead / 1000 / (0.75 * 0.93),
      '散熱水塔/乾冷器': qLiq * D.rejectFan,
      '照明與其他': D.aux,
    };
    const over = Object.values(parts).reduce((a, b) => a + b, 0);
    return {
      it, qLiq, qAir, sideLoss, pue: (it + over) / it, parts, over,
      tS: T.tS, tR: T.tR, flow: qT * 3600 * U.n,
      cdu: {
        kW: perCDU, pct: perCDU / U.ratedKW * 100, flow: qT * 3600, fFlow: qF * 3600, v: vel(qT, D.headerID), lmtd, areaPhe, eff,
        pSup: U.suctionBar + dpExt / 100, pRet: U.suctionBar, dpTot, pumpKW: cduPump, rpm: U.rpm0 * Math.sqrt(dpTot / U.dp0), fS: F.tS, fR: F.tR,
      },
      compute: { kW: C.kW, amp: C.kW * 1000 / D.vdc, liq: rackLiq, air: C.kW - rackLiq, lpm: qRack * 60000, vHose: vel(qRack, D.hoseID), dp: U.rackDP, tj: (T.tS + T.tR) / 2 + D.gpu.kW * 1000 * D.gpu.rjl },
      network: { kW: N.kW, amp: N.kW * 1000 / D.vdc, cmh: N.kW / (A.rho * A.cp * (A.tR - A.tS)) * 3600 },
      sidecar: { kW: C.n * C.kW / D.sidecar.n, amp: C.n * C.kW / D.sidecar.n * 1000 / D.vdc, loss: D.sidecar.lossKW },
      fan: { kW: per, pct: per / A.ratedKW * 100, cmh, perFan: cmh / A.cells, vFace: cmh / 3600 / A.face, fanKW, tS: A.tS, tR: A.tR, chwS: A.chwS, chwR: A.chwR, chw: qCHW },
    };
  }
  return { D, solve, dpPipe, vel };
})();
if (typeof module !== 'undefined') module.exports = WSEngine;
