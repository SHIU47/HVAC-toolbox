// ═══════════════════════════════════════════════════════════════════
// 電力計算引擎 (不依賴畫面)
// 架構：161 kV 變電站 → 主變 22.8 kV 兩路 → MV 開關設備 → SST (固態變壓器) → 800 VDC 母線 → 機櫃
//       A/B 兩側各自可承載 100% IT 負載 (2N)；電池與超級電容經雙向 DC/DC 掛在 800 VDC 母線
// ═══════════════════════════════════════════════════════════════════
const POWER = (() => {
  const D = {
    hvKV: 161, mtrMVA: 40,       // 特高壓線路電壓、主變壓器容量 (全廠共用)
    mvKV: 22.8, pf: 0.99, hz: 60,
    vdc: 800,
    itDesignKW: 1500,            // 設計 IT 負載
    sstKW: 2000,                 // 單側 SST 額定
    // SST 損耗 = p0 + k·(負載率)²：50% 負載效率 98.5%、100% 負載 98.0%
    sstP0: 6.7, sstK: 34.1,
    cellVdc: 2000, cellMod: 0.9, ovFactor: 1.10,   // 每級 H 橋直流鏈電壓、調變比、過壓裕度
    busA: 2500, busCu: 1600, busLen: 22,           // 幹線額定 A、每極銅截面 mm²、單程長 m
    rhoCuHot: 0.0217,                              // 銅電阻率 Ω·mm²/m (約 75°C)
    batCab: 6, batCabKW: 250, batCabKWh: 46,       // 每側電池櫃數、單櫃功率/能量 (LFP 高倍率)
    batDoD: 0.80, batEOL: 0.90, batDcdc: 0.97,     // 放電深度、末期容量、DC/DC 效率
    chargeKW: 75,                                  // 每側回充功率
    capKW: 1000, capSec: 2,                        // 每側超級電容：功率、秒數
    genKW: 2000, genKVA: 2500, genV: 480, genCount: 2, genStartS: 15,
    auxBaseKW: 50, auxTxEff: 0.985, auxKVA: 500,
  };
  const R_LOOP = 2 * D.rhoCuHot * D.busLen / D.busCu;       // 去回兩極

  const sstLoss = kW => (kW <= 0 ? 0 : D.sstP0 + D.sstK * (kW / D.sstKW) ** 2);
  const sstEff = kW => (kW <= 0 ? 0 : kW / (kW + sstLoss(kW)));
  const hvAmp = kW => kW / (Math.sqrt(3) * D.hvKV * D.pf);
  const mvAmp = kW => kW / (Math.sqrt(3) * D.mvKV * D.pf);

  // SST 每相串聯級數：相電壓峰值 (含過壓裕度) ÷ 單級可合成電壓，再加 1 級冗餘
  const vPeak = D.mvKV * 1000 * Math.SQRT2 / Math.sqrt(3);
  const cellN = Math.ceil(vPeak * D.ovFactor / (D.cellVdc * D.cellMod));
  const cells = { n: cellN, perPhase: cellN + 1, total: (cellN + 1) * 3, kW: D.sstKW / (cellN * 3) };

  const sideKWh = D.batCab * D.batCabKWh;
  const usableKWh = sideKWh * D.batDoD * D.batEOL * D.batDcdc;
  const bankKW = D.batCab * D.batCabKW;
  // sides 側電池分擔 loadKW 的可撐時間 (min)；功率不足回傳 0
  const backupMin = (loadKW, sides = 2) => (loadKW > bankKW * sides ? 0 : usableKWh * sides / loadKW * 60);

  // 各情境潮流
  function solve(itKW, scen, soc, chillerKW) {
    const s = { scen, itKW, soc };
    const maint = scen === 'bypass', blackout = scen === 'utilityFail';
    const share = { A: maint ? 0 : 0.5, B: maint ? 1 : 0.5 };
    const auxOut = blackout ? 0 : D.auxBaseKW + chillerKW;
    s.auxKW = auxOut;
    ['A', 'B'].forEach(k => {
      const p = itKW * share[k], amp = p * 1000 / D.vdc;
      const busLoss = amp * amp * R_LOOP / 1000;
      const chg = !blackout && soc < 99.5 && share[k] > 0 ? D.chargeKW : 0;
      const need = p + busLoss;
      const sstOut = blackout || share[k] === 0 ? 0 : need + chg;
      const loss = sstLoss(sstOut);
      s[k] = {
        itKW: p, amp, busLoss, drop: amp * R_LOOP, charge: chg,
        batKW: blackout ? need / D.batDcdc : 0,
        sstOut, sstLoss: loss, sstIn: sstOut + loss, sstPct: sstOut / D.sstKW * 100, sstEff: sstEff(sstOut),
        aux: auxOut / 2 / D.auxTxEff,
      };
      s[k].mv = s[k].sstIn + s[k].aux;
      s[k].vdc = share[k] === 0 ? 0 : D.vdc * (1.005 - 0.01 * (p / D.sstKW));    // 1% 下垂控制
    });
    const tot = s.A.mv + s.B.mv;
    s.gridA = scen === 'normal' || maint ? s.A.mv : 0;
    s.gridB = scen === 'normal' || maint ? s.B.mv : scen === 'feederLoss' ? tot : 0;
    s.gridKW = s.gridA + s.gridB;
    s.tieKW = scen === 'feederLoss' ? s.A.mv : 0;
    s.genKW = scen === 'generator' ? tot : 0;
    s.batKW = s.A.batKW + s.B.batKW;
    s.chargeKW = s.A.charge + s.B.charge;
    // MV → 機櫃 800 VDC 入口效率 (不含輔機與回充)
    const inIT = blackout ? s.batKW : s.A.sstIn + s.B.sstIn - s.chargeKW;
    s.eff = itKW / inIT;
    // 電氣室發熱：SST + 母線 + 輔助變壓器 + 放電時 DC/DC
    s.heatKW = s.A.sstLoss + s.B.sstLoss + s.A.busLoss + s.B.busLoss
      + auxOut * (1 / D.auxTxEff - 1) + s.batKW * (1 - D.batDcdc);
    // 各路徑狀態：1 正向、0 停電、-1 反向
    const on = b => (b ? 1 : 0), live = !blackout;
    s.flow = {
      mvA: on(s.gridA > 0), mvB: on(s.gridB > 0), tie: on(s.tieKW > 0),
      genA: on(s.genKW > 0), genB: on(s.genKW > 0),
      sstA: on(live && !maint), sstB: on(live), auxA: on(live), auxB: on(live),
      batA: blackout ? 1 : s.A.charge ? -1 : 0, batB: blackout ? 1 : s.B.charge ? -1 : 0,
      capA: 0, capB: 0,
      dcA: on(!maint), dcB: 1,
    };
    return s;
  }

  // 傳統 480/415 VAC + 雙轉換 UPS 與 800 VDC 的比較 (至機櫃內 54/12 V)
  function compare(itKW, hours = 8760, price = 3.5) {
    const ac = [['變壓器 22.8kV/480V', 0.990], ['雙轉換 UPS', 0.960], ['PDU / 匯流排', 0.995], ['機櫃 PSU AC→54V', 0.970]];
    const per = itKW / 2, sEff = sstEff(per), busE = 1 - (per * 1000 / D.vdc) ** 2 * R_LOOP / 1000 / per;
    const dc = [['SST 22.8kV→800V', sEff], ['800 VDC 匯流排', busE], ['機櫃 DC/DC 800→54V', 0.980]];
    const mul = a => a.reduce((m, x) => m * x[1], 1), ea = mul(ac), ed = mul(dc);
    const saveKW = itKW / ea - itKW / ed;
    const iac = itKW * 1000 / (Math.sqrt(3) * 415 * 0.98), idc = itKW * 1000 / D.vdc;
    return { ac, dc, ea, ed, saveKW, saveMWh: saveKW * hours / 1000, saveNT: saveKW * hours * price, iac, idc, cu: 1 - 2 * idc / (3 * iac) };
  }
  return { D, R_LOOP, sstLoss, sstEff, mvAmp, hvAmp, cells, sideKWh, usableKWh, bankKW, backupMin, solve, compare };
})();
if (typeof module !== 'undefined') module.exports = POWER;
