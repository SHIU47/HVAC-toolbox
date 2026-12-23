// ── 共用工程指標精算 (Engineering Metrics Calculation) ────────────────────
// 集中管理資料中心 IT 負載、空冷/液冷容量平衡、二次側流量與管徑、
// N+1/2N 備援狀態、功率密度 (kW/m² & kW/Rack)、空間地板利用率與水力參數。

function computeMetrics(objects) {
  const racks        = objects.filter(o => o.type === 'rack' || o.type === 'netrack');
  const cdus         = objects.filter(o => o.type === 'cdu' || o.type === 'l2a_cdu');
  const l2aCdus      = objects.filter(o => o.type === 'l2a_cdu');
  const cracs        = objects.filter(o => o.type === 'crac');
  const upsList      = objects.filter(o => o.type === 'ups');
  const fanwalls     = objects.filter(o => o.type === 'fanwall');
  const inrows       = objects.filter(o => o.type === 'inrow');
  const sidecars     = objects.filter(o => o.type === 'sidecar');
  const chillers     = objects.filter(o => o.type === 'chiller');
  const drycoolers   = objects.filter(o => o.type === 'drycooler');
  const coolingTowers = objects.filter(o => o.type === 'cooling_tower');
  const pumpStations  = objects.filter(o => o.type === 'pump_station');
  const plateHexes    = objects.filter(o => o.type === 'plate_hex');
  const bufferTanks   = objects.filter(o => o.type === 'buffer_tank');
  const gensets      = objects.filter(o => o.type === 'genset');
  const transformers = objects.filter(o => o.type === 'transformer');

  // ── 1. IT 負載與冷卻分配 ────────────────────────────
  // 每台機櫃的液冷/空冷分配統一由 assumptions.js 的 rackLiquidFraction()
  // 決定（render3d 熱場、ailayout 也用同一個函式），三處數字保證一致。
  const coolingOf = r => (r.type === 'netrack' ? 'air' : (r.cooling || 'air'));
  const totalRackKw = racks.reduce((s, r) => s + rackKw(r), 0);
  const liquidRacks = racks.filter(r => coolingOf(r) === 'liquid');
  const airRacks    = racks.filter(r => coolingOf(r) === 'air');
  const hybridRacks = racks.filter(r => coolingOf(r) === 'hybrid');

  const liquidKw = liquidRacks.reduce((s, r) => s + rackKw(r), 0);   // 液冷機櫃總功率
  const airKw    = airRacks.reduce((s, r) => s + rackKw(r), 0);      // 氣冷機櫃總功率
  const hybridKw = hybridRacks.reduce((s, r) => s + rackKw(r), 0);   // 混合機櫃總功率
  const liquidLoadKw = racks.reduce((s, r) => s + rackLiquidKw(r), 0); // 進 CDU 的熱
  const rackAirLoadKw = racks.reduce((s, r) => s + rackAirKw(r), 0);   // 機櫃直接散到機房空氣的熱

  // ── 2. CDU 水力參數與二次側流量 ────────────────────
  const refCdu  = cdus[0] || {};
  const supplyT = refCdu.supplyT || 45;
  const returnT = refCdu.returnT || 55;
  const coolant = refCdu.coolant || 'pg25';
  const dT      = returnT - supplyT;
  const props   = assume('coolantProps')[coolant] || assume('coolantProps').pg25;
  const cp      = props.cp;  // 比熱 kJ/(kg·K)
  const rho     = props.rho; // 密度 kg/m³
  // 多台 CDU 供回水溫度設定不一致時提醒（流量只用第一台的設定計算）
  const cduTempMismatch = cdus.some(c => (c.supplyT || 45) !== supplyT || (c.returnT || 55) !== returnT || (c.coolant || 'pg25') !== coolant);

  // 二次側總流量 Q = kW / (cp * rho * dT) * 3600 [m³/h]
  const flowM3h = dT > 0 ? (liquidLoadKw / (cp * dT) / rho * 3600) : 0;
  const flowLpm = flowM3h * 1000 / 60; // 升/分鐘 (LPM)

  // ── 3. 主幹管徑建議 (流速上限見 assumptions.pipeVelocityMax) ──────
  const v_limit = assume('pipeVelocityMax');
  const Qs = flowM3h / 3600;
  const D_suggested = Qs > 0 ? Math.sqrt(4 * Qs / (Math.PI * v_limit)) * 1000 : 0;
  const stdSizes = [25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350, 400];
  const pipeDia = stdSizes.find(s => s >= D_suggested) || 50;

  // （PUE / 能耗估算不在本程式範圍，交由「PUE計算」專案處理）

  // ── 4. 空冷與一次側排熱能力 ────────────────────────
  const totalCracKw    = cracs.reduce((s, c) => s + (c.kw || 30), 0);
  const totalFanwallKw = fanwalls.reduce((s, f) => s + (f.kw || 150), 0);
  const totalInrowKw   = inrows.reduce((s, i) => s + (i.kw || 35), 0);
  const totalSidecarKw = sidecars.reduce((s, c) => s + (c.kw || 30), 0);
  const totalAirCoolingKw = totalCracKw + totalFanwallKw + totalInrowKw + totalSidecarKw;
  const totalRefrigTons = totalAirCoolingKw / 3.517; // 冷凍噸 (RT)

  const totalChillerKw   = chillers.reduce((s, c) => s + (c.kw || 1000), 0);
  const totalDrycoolerKw = drycoolers.reduce((s, c) => s + (c.kw || 800), 0);
  const totalCoolingTowerKw = coolingTowers.reduce((s, c) => s + (c.kw || 1200), 0);
  const totalCoolingTowerRt = totalCoolingTowerKw / 3.517;
  const totalCoolingTowerFlow = coolingTowers.reduce((s, c) => s + (c.flowM3h || 210), 0);
  const totalCoolingTowerFanKw = coolingTowers.reduce((s, c) => s + (c.fanKw || 15), 0);

  const totalPumpFlowM3h = pumpStations.reduce((s, p) => s + (p.flowM3h || 160), 0);
  const totalPumpKw      = pumpStations.reduce((s, p) => s + ((p.motorKw || 18.5) * (p.pumps || 1)), 0);

  const totalHexKw       = plateHexes.reduce((s, h) => s + (h.kw || 1000), 0);
  const totalBufferVolumeM3 = bufferTanks.reduce((s, b) => s + (b.volumeM3 || 15), 0);
  const tesRideThroughMinutes = bufferTanks.reduce((s, b) => s + (b.rideThroughMin || 10), 0);

  const totalUpsKva      = upsList.reduce((s, u) => s + (u.kva || 200), 0);
  const totalGensetKva   = gensets.reduce((s, g) => s + (g.kva || 2000), 0);
  const totalTransformerKva = transformers.reduce((s, t) => s + (t.kva || 1500), 0);

  // ── 5. 備援度評估 (N+1 / 2N) ────────────────────────
  // 用每台 CDU 自己的容量；N+1 判斷取「最大一台停機」後的剩餘容量，
  // 不再假設所有 CDU 都跟第一台一樣大。
  // 限制：這裡是全場合計判斷，尚未依 POD／迴路分組逐一檢核。
  // L2A 未填容量時視為 0（不套用一般 CDU 的預設 800 kW），並在警告提醒
  const cduKwOf = c => (typeof c.kw === 'number' && c.kw > 0 ? c.kw : (c.type === 'l2a_cdu' ? 0 : assume('cduDefaultKw')));
  const totalCduKw  = cdus.reduce((s, c) => s + cduKwOf(c), 0);
  const largestCduKw = cdus.reduce((mx, c) => Math.max(mx, cduKwOf(c)), 0);
  const cduN1CapacityKw = cdus.length > 1 ? totalCduKw - largestCduKw : totalCduKw; // 最大一台停機後可用容量
  const cduCapacity = cdus.length ? cduKwOf(cdus[0]) : assume('cduDefaultKw');      // 舊欄位，保留相容
  const cduLoad     = totalCduKw > 0 ? Math.round(liquidLoadKw / totalCduKw * 100) : null;
  // L2A 把液冷熱排回機房空氣：液冷負載依「L2A 容量 / 全部 CDU 容量」比例分攤，計入機房空冷負載
  const l2aKw = l2aCdus.reduce((s, c) => s + cduKwOf(c), 0);
  const l2aAirKw = (totalCduKw > 0 && l2aKw > 0) ? liquidLoadKw * l2aKw / totalCduKw : 0;
  const airLoadKw = rackAirLoadKw + l2aAirKw; // 機房空冷總負載（含 L2A 排熱）

  let n1Redundancy = false;
  let redundancyType = 'none'; // 'none' | 'n' | 'n+1' | '2n'
  let n1Status  = '無 CDU';
  let n1Message = '無 CDU';

  if (cdus.length > 0) {
    if (cdus.length >= 2 && totalCduKw >= liquidLoadKw * 2 && cduN1CapacityKw >= liquidLoadKw) {
      redundancyType = '2n';
      n1Redundancy = true;
      n1Status = '容量達 2N';
      n1Message = `<span style="color:#86cf86">容量達 2N（總容量 ≥ 2× 負載；A/B 迴路是否獨立未檢核）</span>`;
    } else if (cdus.length > 1) {
      n1Redundancy = (liquidLoadKw <= cduN1CapacityKw);
      if (n1Redundancy) {
        redundancyType = 'n+1';
        n1Status = '滿足 N+1 備援';
        n1Message = `<span style="color:#86cf86">滿足 N+1（最大一台停機後剩 ${cduN1CapacityKw.toFixed(0)} kW ≥ 需求 ${liquidLoadKw.toFixed(0)} kW）</span>`;
      } else {
        redundancyType = 'n';
        n1Status = '容量不足';
        n1Message = `<span style="color:#ef8773">備援容量不足（最大一台停機後剩 ${cduN1CapacityKw.toFixed(0)} kW < 需求 ${liquidLoadKw.toFixed(0)} kW）</span>`;
      }
    } else {
      redundancyType = 'n';
      n1Status = '無備援（單機）';
      n1Message = `<span style="color:#e0b97f">無備援（單台 CDU，無備用機）</span>`;
    }
  }

  // ── 6. 空間與功率密度精算 ─────────────────────────
  const kwPerRack = racks.length > 0 ? (totalRackKw / racks.length) : 0;

  // 房間分組統計與地板利用率
  const rooms = objects.filter(o => o.type === 'room').map(room => {
    const box = effAABB(room);
    const devicesInRoom = objects.filter(o =>
      o.type !== 'room' && o.x >= box.x1 && o.x <= box.x2 && o.y >= box.y1 && o.y <= box.y2
    );
    const areaM2 = (room.w / 1000) * (room.d / 1000);
    const itKw = devicesInRoom.filter(o => o.type === 'rack' || o.type === 'netrack').reduce((s, r) => s + rackKw(r), 0);
    const equipFootprintM2 = devicesInRoom.reduce((sum, d) => sum + (d.w / 1000) * (d.d / 1000), 0);
    const utilRate = areaM2 > 0 ? (equipFootprintM2 / areaM2) * 100 : 0;

    return {
      id: room.id, name: room.name || '房間', roomType: room.roomType,
      deviceCount: devicesInRoom.length, itKw, areaM2,
      powerDensity: areaM2 > 0 ? itKw / areaM2 : 0,
      utilizationRate: utilRate,
    };
  });

  // 全場總面積與利用率
  const totalRoomAreaM2 = rooms.reduce((s, r) => s + r.areaM2, 0);
  const totalEquipFootprintM2 = objects
    .filter(o => !NON_SOLID_TYPES.includes(o.type))
    .reduce((sum, d) => sum + ((d.w || 600) / 1000) * ((d.d || 1000) / 1000), 0);
  const overallFloorUtilization = totalRoomAreaM2 > 0 ? (totalEquipFootprintM2 / totalRoomAreaM2) * 100 : 0;

  // ── 7. 工程警告與防呆驗算 ─────────────────────────
  const warnings = [];
  if (totalRackKw > 0) {
    if (dT <= 0) warnings.push('設計錯誤：二次側供回水溫差無效 (ΔT ≤ 0)，回水溫必須大於供水溫！');
    if (supplyT < 25) warnings.push('供水溫度偏低 (< 25°C)，機房內部可能產生凝結水 (露點風險)！');
    if (returnT > 65) warnings.push('回水溫度過高 (> 65°C)，請確認管路管件與密封墊片耐熱規格！');
    const warnPct = assume('capacityWarnPct');
    if (cduLoad !== null && cduLoad > warnPct) {
      warnings.push(`CDU 設計運轉負載率 ${cduLoad}% > ${warnPct}%，已達極限，建議增設 CDU 機組！`);
    }
    if (liquidLoadKw > 0 && cdus.length === 0) {
      warnings.push(`有液冷負載 ${liquidLoadKw.toFixed(0)} kW，但場上沒有 CDU！`);
    }
    if (cduTempMismatch) {
      warnings.push('各台 CDU 的供回水溫度或冷卻液設定不一致，二次側流量僅依第一台 CDU 的設定計算。');
    }
    if (l2aCdus.some(c => !(c.kw > 0))) {
      warnings.push('有液對氣 CDU（L2A）未填額定排熱容量，請依型錄填寫；未填的 L2A 以 0 kW 計。');
    }
    if (airLoadKw > totalAirCoolingKw) {
      warnings.push(`機房空冷容量不足！需求 ${airLoadKw.toFixed(1)} kW > 總空冷容量 ${totalAirCoolingKw} kW！`);
    }
  }

  // ── 一次側排熱分層檢核（只檢核容量，不估算耗電）────────────
  // 冰機與水塔是串聯關係（水塔排的是冰機冷凝熱），不能把兩者容量相加。
  //   第 1 層「冷源」：有冰機時 = 冰機 + 乾冷器；沒有冰機時 = 乾冷器 + 水塔（自然冷卻/直接排熱）
  //                    → 需 ≥ IT 熱負載 × heatRejectionMargin
  //   第 2 層「冷凝排熱」：水冷冰機的冷凝熱 = 冷凍能力 × (1 + 1/COP) → 水塔容量需 ≥ 此值
  // 限制：板式換熱器（自然冷卻）視為與冰機並聯的替代路徑，不加進設計工況容量。
  const chillerKwOf = c => (typeof c.kw === 'number' && c.kw > 0 ? c.kw : 1000);
  const waterChillers = chillers.filter(c => c.coolType === 'watercooled');
  const condenserHeatKw = waterChillers.reduce((s, c) => s + chillerKwOf(c) * (1 + 1 / (c.cop > 0 ? c.cop : CHILLER_COOLTYPE_DEFAULTS.watercooled.cop)), 0);
  const coldSourceKw = chillers.length > 0
    ? totalChillerKw + totalDrycoolerKw
    : totalDrycoolerKw + totalCoolingTowerKw;
  const heatRejectionRequiredKw = totalRackKw * assume('heatRejectionMargin');
  if (totalRackKw > 0 && (chillers.length > 0 || drycoolers.length > 0 || coolingTowers.length > 0)) {
    if (coldSourceKw < heatRejectionRequiredKw) {
      const srcLabel = chillers.length > 0 ? '冰水主機＋乾冷器' : '乾冷器＋冷卻水塔';
      warnings.push(`一次側冷源容量不足！${srcLabel} 合計 ${coldSourceKw.toFixed(0)} kW < 需求 ${heatRejectionRequiredKw.toFixed(0)} kW（IT × ${assume('heatRejectionMargin')}）`);
    }
    if (waterChillers.length > 0 && totalCoolingTowerKw < condenserHeatKw) {
      warnings.push(`冷卻水塔容量不足！水冷冰機冷凝排熱 ${condenserHeatKw.toFixed(0)} kW（冷凍能力×(1+1/COP)）> 水塔合計 ${totalCoolingTowerKw.toFixed(0)} kW`);
    }
  }

  return {
    racks, cdus, cracs, upsList, inrows,
    fanwalls, sidecars, chillers, drycoolers, gensets, transformers,
    coolingTowers, pumpStations, plateHexes, bufferTanks,
    totalCoolingTowerKw, totalCoolingTowerRt, totalCoolingTowerFlow, totalCoolingTowerFanKw,
    totalPumpFlowM3h, totalPumpKw,
    totalHexKw, totalBufferVolumeM3, tesRideThroughMinutes,
    totalRackKw, liquidRacks, airRacks, hybridRacks,
    liquidKw, airKw, hybridKw, liquidLoadKw, airLoadKw, rackAirLoadKw, l2aAirKw,
    supplyT, returnT, coolant, dT, cp, rho,
    flowM3h, flowLpm, pipeDia,
    totalCduKw, cduCapacity, cduN1CapacityKw, cduLoad,
    coldSourceKw, condenserHeatKw, heatRejectionRequiredKw,
    n1Redundancy, redundancyType, n1Status, n1Message,
    totalCracKw, totalFanwallKw, totalInrowKw, totalSidecarKw, totalAirCoolingKw, totalRefrigTons,
    totalChillerKw, totalDrycoolerKw, totalUpsKva, totalGensetKva, totalTransformerKva,
    kwPerRack, totalRoomAreaM2, overallFloorUtilization,
    rooms,
    warnings,
  };
}
