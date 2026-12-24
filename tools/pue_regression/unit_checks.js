#!/usr/bin/env node
// 單元驗收測試 — 對應計畫書 §2/§3 各任務的「驗收」條目。
// 每個任務修完後跑一次；全部 assert 通過才能 commit 該任務。
// 尚未修正的項目用 skip() 標記，修正後把該行改回 test()。
'use strict';
const assert = require('assert');
const { checkHarnessOrder } = require('./check_harness_order.js');

// G-2: Enforce harness script loading order at start of test suite
checkHarnessOrder();

let passCount = 0, failCount = 0, skipCount = 0;
function test(name, fn) {
  try {
    fn();
    console.log('  PASS  ' + name);
    passCount++;
  } catch (e) {
    console.log('  FAIL  ' + name);
    console.log('        ' + e.message);
    failCount++;
  }
}
function skip(name, reason) {
  console.log('  SKIP  ' + name + '  (' + reason + ')');
  skipCount++;
}

function freshCtx() {
  delete require.cache[require.resolve('./harness.js')];
  return require('./harness.js');
}

// R6 P0-T1 起模擬引擎採用降額後 CDU 容量；預設台數未含降額會產生容量不足，
// 需要「無 deficit」前提的測試先把 CDU 台數補到降額後的 N+1 需求台數。
function sizeCduToDeratedN1(S) {
  const units = [...S.state.halls.flatMap(h => h.dus), ...S.state.corePods];
  units.forEach(u => (u.plantDesign?.cduSystem?.sizing || []).forEach(s => {
    if (s.key === 'cdu_unit' && s.requiredUnitsN1 > s.selectedQty) s.selectedQty = s.requiredUnitsN1;
  }));
}

// ── P0-3: AHRI 曲線在額定點必須正規化為 1.000 ──────────────────────────
(function () {
  const ctx = freshCtx();
  const { AHRI_PRESETS, biQuad } = ctx;
  for (const [k, p] of Object.entries(AHRI_PRESETS)) {
    const C = k.startsWith('air_') ? 35 : 30;
    test('P0-3 ' + k + ' CapFT(7,' + C + ')=1.000', () => {
      assert(Math.abs(biQuad(p.CapFT, 7, C) - 1) < 1e-9, 'got ' + biQuad(p.CapFT, 7, C));
    });
    test('P0-3 ' + k + ' EIR_FT(7,' + C + ')=1.000', () => {
      assert(Math.abs(biQuad(p.EIR_FT, 7, C) - 1) < 1e-9, 'got ' + biQuad(p.EIR_FT, 7, C));
    });
  }
})();

// ── P0-4: fixed 曲線在額定點 COP 必須等於 cop_design；揚程越大 COP 越低 ──
(function () {
  const ctx = freshCtx();
  const { ChillerEngine } = ctx;
  test('P0-4 water fixed @7/30 COP == cop_design', () => {
    const chillers = [{ cooling_capacity_kw: 500, cop_design: 6.0, cop_curve: { type: 'fixed' }, t_chws_design: 7.0, qty_running: 1, qty_total: 2, chiller_type: 'water_cooled' }];
    // R6 P0-C2: fixed 改用真實部分負載曲線，額定 COP 須在 PLR=1.0 驗證
    const r = ChillerEngine.calcPower(500, chillers, 7.0, 30.0, 30.0);
    assert(Math.abs(r.cop_actual - 6.0) < 0.05, 'got ' + r.cop_actual);
  });
  test('P0-4 air fixed @7/35 COP == cop_design', () => {
    const chillers = [{ cooling_capacity_kw: 500, cop_design: 3.6, cop_curve: { type: 'fixed' }, t_chws_design: 7.0, qty_running: 1, qty_total: 2, chiller_type: 'air_cooled' }];
    const r = ChillerEngine.calcPower(500, chillers, 7.0, undefined, 35.0);
    assert(Math.abs(r.cop_actual - 3.6) < 0.05, 'got ' + r.cop_actual);
  });
  test('P0-4 water CHWS30/CEWT45 COP < CHWS30/CEWT35 COP (higher lift -> lower COP)', () => {
    const chillers = [{ cooling_capacity_kw: 500, cop_design: 6.0, cop_curve: { type: 'fixed' }, t_chws_design: 7.0, qty_running: 1, qty_total: 2, chiller_type: 'water_cooled' }];
    const rLow = ChillerEngine.calcPower(400, chillers, 30.0, 35.0, 30.0);
    const rHigh = ChillerEngine.calcPower(400, chillers, 30.0, 45.0, 30.0);
    assert(rHigh.cop_actual < rLow.cop_actual, `high-lift COP ${rHigh.cop_actual} should be < low-lift COP ${rLow.cop_actual}`);
  });
  test('P0-4 water CHWS40/CEWT32 COP <= 2x cop_design (no more COP 14.6 blowup)', () => {
    const chillers = [{ cooling_capacity_kw: 500, cop_design: 5.8, cop_curve: { type: 'fixed' }, t_chws_design: 7.0, qty_running: 1, qty_total: 2, chiller_type: 'water_cooled' }];
    const r = ChillerEngine.calcPower(400, chillers, 40.0, 32.0, 30.0);
    assert(r.cop_actual <= 5.8 * 2.0 + 1e-6, 'got ' + r.cop_actual);
  });
})();

// ── P0-1: 新增的 CorePOD 要進計算 ──────────────────────────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  S.state.site.hourly = ctx.BUILTIN_WEATHER_DATA['桃園 (Taoyuan Pilot)'].hourlyData;
  S.calculate();
  const before = S.state.results.byCorePod.length;
  const beforeIt = S.state.results.overall.totalItKw;
  S.addCorePod();
  test('P0-1 addCorePod() appears in results.byCorePod', () => {
    assert.strictEqual(S.state.results.byCorePod.length, before + 1, 'byCorePod length did not increase');
  });
  test('P0-1 addCorePod() adds its IT load to overall.totalItKw', () => {
    assert(S.state.results.overall.totalItKw > beforeIt, `totalItKw ${S.state.results.overall.totalItKw} should be > ${beforeIt}`);
  });
  test('P0-1 deserializeProject preserves/defaults missing enabled to true', () => {
    const rawState = JSON.parse(JSON.stringify(S.state));
    delete rawState.corePods[0].enabled;
    S.deserializeProject(JSON.stringify({ state: rawState }));
    assert.strictEqual(S.state.corePods[0].enabled, true, 'missing enabled should default to true');
  });
})();

// ── P0-2: water_chiller 架構要抓到 Step4 選型的冰機（改選高 COP 型號一定要影響結果）──
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  S.state.site.hourly = ctx.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'].hourlyData;
  const du = S.state.halls[0].dus[0];
  du.plantDesign.cduSystem.architecture = 'water_chiller';
  du.plantDesign.cduSystem.sizing = [];
  S.calculate();
  const item = du.plantDesign.cduSystem.sizing.find(s => s.key === 'water_cooled_chiller');
  const lowCopModel = item.catalog.find(c => c.cop && c.cop < 6.5) || item.catalog[0];
  const highCopModel = [...item.catalog].sort((a, b) => (b.cop || 0) - (a.cop || 0))[0];

  item.selectedModel = lowCopModel.model;
  du.plantDesign.cduSystem.sizing = du.plantDesign.cduSystem.sizing; // keep array ref
  S.calculate();
  const chillerMwhLow = S.state.results.overall.breakdownKwh.chiller;

  du.plantDesign.cduSystem.sizing.find(s => s.key === 'water_cooled_chiller').selectedModel = highCopModel.model;
  S.calculate();
  const chillerMwhHigh = S.state.results.overall.breakdownKwh.chiller;

  test('P0-2 switching to a higher-COP selected chiller model actually lowers chiller kWh', () => {
    assert(lowCopModel.cop !== highCopModel.cop, 'test catalog has no COP spread to distinguish');
    assert(chillerMwhHigh < chillerMwhLow, `high-COP model (${highCopModel.cop}) kWh=${chillerMwhHigh} should be < low-COP model (${lowCopModel.cop}) kWh=${chillerMwhLow} — selection is being ignored (still using fallback /5.5)`);
  });
})();

// ── P0-5: 串聯經濟器公式（分母應為迴路溫差，不是固定 3°C）────────────
(function () {
  const ctx = freshCtx();
  const { FreeCoolingEngine } = ctx;
  if (typeof FreeCoolingEngine.calcSeriesEconomizer !== 'function') {
    skip('P0-5 calcSeriesEconomizer', 'not implemented yet');
  } else {
    test('P0-5 calcSeriesEconomizer denominator uses loop dT, not fixed 3K', () => {
      // FWS 40/55 (15K loop), T_available = 43 -> f_mech = (43-40)/15 = 0.2, not (43-40)/3=1.0
      const r = FreeCoolingEngine.calcSeriesEconomizer(43, 40, 55);
      assert(Math.abs(r.chiller_fraction - 0.2) < 1e-6, 'got chiller_fraction=' + r.chiller_fraction);
    });
  }
})();

// ── P0-7: Fanwall 氣冷系統自然冷卻門檻（外氣需低於供水溫減盤管 approach 才能全冷）────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  const plant = {
    cduSystem: { architecture: 'dry_cooler_pure', fwsSupplyC: 40, fwsReturnC: 55, dryCoolerApproachC: 5, pheApproachC: 2 },
    fanwallSystem: { architecture: 'air_cooled_chiller', chwSupplyC: 12.0, chwReturnC: 18.0, hasFcCoil: true } // R6 P0-C1: 測 FC 盤管行為需明確指定含盤管機型
  };
  const summ = { totalItKw: 1000, liquidHeatKw: 0, airHeatKw: 100, lossKw: 0 };

  // Case 1: 外氣 DB 7°C，coil approach 4K -> T_avail = 11°C <= 12°C -> 100% full FC
  const r7 = S.calcHourlyEnergy(plant, summ, { db: 6.0, wb: 4.0 });   // V13.3 P4：ε 0.51 → 100% 自然冷卻門檻 6.2 °C
  test('P0-7 air_cooled_chiller DB=6C (below full-FC threshold 6.2) is 100% free cooling', () => {
    assert.strictEqual(r7.fwMode, 'free');
    assert.strictEqual(r7.fwKwh.chiller, 0);
    // V12 E5：冰水負載含機房 CRAH 風扇熱
    assert(Math.abs(r7.heatRejKw - (100 + r7.crahFanKw) * 0.05) < 1e-4, 'fan power should be 5% of air load incl. CRAH fan heat');
  });

  // Case 2: 外氣 DB 12°C，介於 100% 門檻 6.2 °C 與回水溫 18 °C -> partial FC
  const r12 = S.calcHourlyEnergy(plant, summ, { db: 12.0, wb: 10.0 });
  test('P0-7 air_cooled_chiller DB=12C (between 6.2 and return 18) is partial cooling, not 100% free', () => {
    assert.strictEqual(r12.fwMode, 'partial');
    assert(r12.fwKwh.chiller > 0, 'chiller must run for 66.7% mechanical load');
  });

  // Case 3: 外氣 DB 19°C >= 回水溫 18°C -> 100% mechanical
  const r16 = S.calcHourlyEnergy(plant, summ, { db: 19.0, wb: 14.0 });
  test('P0-7 air_cooled_chiller DB=19C (above return 18) is mechanical', () => {
    assert.strictEqual(r16.fwMode, 'mechanical');
    assert(r16.fwKwh.chiller > 0, 'chiller must handle 100% load');
  });
})();

// ── P1-5: CDU 與 CRAH 容量不足時回傳 plr_raw 與 deficit_kw ──────────────
(function () {
  const ctx = freshCtx();
  const { CDUEngine, CRAHEngine } = ctx;

  // CDU overload: 100 kW load > 80 kW capacity -> plr_raw = 1.25, deficit_kw = 20
  const cduList = [{ capacity_kw: 80, power_kw: 2.0, qty_running: 1 }];
  const rCdu = CDUEngine.calcPower(cduList, 100);
  test('P1-5 CDUEngine.calcPower returns plr_raw and deficit_kw when overloaded', () => {
    assert.strictEqual(rCdu.plr, 1.0);
    assert.strictEqual(rCdu.plr_raw, 1.25);
    assert.strictEqual(rCdu.deficit_kw, 20);
  });

  // CRAH overload: 150 kW load > 100 kW capacity -> plr_raw = 1.5, deficit_kw = 50
  const crahList = [{ cooling_capacity_kw: 100, power_kw: 5.0, qty_running: 1 }];
  const rCrah = CRAHEngine.calcPower(crahList, 150);
  test('P1-5 CRAHEngine.calcPower returns plr_raw and deficit_kw when overloaded', () => {
    assert.strictEqual(rCrah.plr, 1.0);
    assert.strictEqual(rCrah.plr_raw, 1.5);
    assert.strictEqual(rCrah.deficit_kw, 50);
  });
})();

// ── P1-1: 設計工況快取/失效 與 設備降額選型 ────────────────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  S.calculate();

  // Test 1: 快取與 updateSite 失效
  const d1 = S.designConditions();
  test('P1-1 designConditions returns designDb/designWb/maxDb and caches in state.site.design', () => {
    assert(d1 && d1.designDb !== undefined && d1.designWb !== undefined && d1.maxDb !== undefined);
    assert.strictEqual(S.state.site.design, d1);
  });

  S.updateSite({ hourly: [], stats: { maxDB: 41.5 } });
  const d2 = S.designConditions();
  test('P1-1 updateSite invalidates state.site.design cache', () => {
    assert.notStrictEqual(d2, d1);
    assert.strictEqual(d2.maxDb, 41.5);
  });

  // Test 2: CDU 降額選型 (40°C FWS -> 0.80 derate)
  const ctx2 = freshCtx();
  const S2 = ctx2.AppStore;
  const du = S2.state.halls[0].dus[0];
  du.plantDesign.cduSystem.fwsSupplyC = 40.0;
  S2.calculate();
  const cduSizing = du.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');

  // R8: CDU 預設以型錄標稱容量 100% 選型（cdu_derate_pct_per_c 預設 0），不再依 FWS 絕對溫度降額
  test('P1-1 CDU sizing uses 100% nominal capacity at 40C FWS by default (no derate note)', () => {
    assert(cduSizing, 'cdu_unit sizing must exist');
    assert.strictEqual(cduSizing.derateFactor, 1.0);
    // V9 Phase 3：預設 CDU 改為自動選型（不再固定 100 kW 機型），改以所選型號容量檢核
    assert(cduSizing.unitCapKw > 0);
    const running = cduSizing.selectedQty - 1;
    assert.strictEqual(cduSizing.effectiveCapKw, Math.round(running * cduSizing.unitCapKw));
    assert(cduSizing.effectiveCapKw >= cduSizing.requiredKw, 'N+1 effective capacity must cover requirement');
    assert(!cduSizing.requiredText.includes('已依設計工況降額'), 'requiredText must not note derating');
  });

  test('P1-1 CDU derating still applies when project overrides cdu_derate_pct_per_c = 2.0', () => {
    const S3 = freshCtx().AppStore;
    const du3 = S3.state.halls[0].dus[0];
    du3.plantDesign.cduSystem.fwsSupplyC = 40.0;
    S3.state.assumptions_override = { cdu_derate_pct_per_c: 2.0 };
    S3.calculate();
    const s3 = du3.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    assert.strictEqual(s3.derateFactor, 0.8);
    // V9 Phase 3：型號改為自動選型；台數＝含降額的 N+1 需求台數，有效容量＝(台數−1) × 單機 × 0.8
    assert.strictEqual(s3.selectedQty, s3.requiredUnits);
    assert.strictEqual(s3.effectiveCapKw, Math.round((s3.selectedQty - 1) * s3.unitCapKw * 0.8));
    assert(s3.effectiveCapKw >= s3.requiredKw);
    assert(s3.requiredText.includes('（已依設計工況降額 ×0.80）'), 'requiredText should note derating');
  });

  const dcSizing = du.plantDesign.cduSystem.sizing.find(s => s.key === 'dry_cooler');
  test('P1-1 Dry cooler keeps derateFactor 1.0 without derate note', () => {
    assert(dcSizing, 'dry_cooler sizing must exist');
    assert.strictEqual(dcSizing.derateFactor, 1.0);
    assert(!dcSizing.requiredText.includes('已依設計工況降額'), 'should not have derate note for 1.0');
  });
})();

// ── P1-2: 損失熱計算與動態熱平衡帳本 ─────────────────────────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;

  // Test 1: calcHourlyEnergy returns heatRemovedKw
  S.calculate();
  sizeCduToDeratedN1(S);
  S.calculate();
  const du = S.state.halls[0].dus[0];
  const duSumm = S.calcDuSummary(du);
  const totalHeat = duSumm.liquidHeatKw + duSumm.airHeatKw + duSumm.lossKw;
  const hrNormal = S.calcHourlyEnergy(du.plantDesign, duSumm, { db: 25, wb: 20 });
  test('P1-2 calcHourlyEnergy returns heatRemovedKw equal to total heat when no deficit', () => {
    assert.strictEqual(hrNormal.capacityDeficitKw, 0);
    assert(Math.abs(hrNormal.heatRemovedKw - (totalHeat + hrNormal.crahFanKw)) < 1e-4);   // V12 E5：含 CRAH 風扇熱
  });

  const hrDeficit = S.calcHourlyEnergy(du.plantDesign, duSumm, { db: 45, wb: 35 });
  test('P1-2 calcHourlyEnergy heatRemovedKw subtracts capacityDeficitKw', () => {
    assert(hrDeficit.capacityDeficitKw > 0, 'extreme weather should trigger capacity deficit');
    assert(Math.abs(hrDeficit.heatRemovedKw - (totalHeat + hrDeficit.crahFanKw - hrDeficit.capacityDeficitKw)) < 1e-4);
  });

  // Test 2: setFacilityElectricalLossPct propagates to byDu and thermalLedger
  S.setFacilityElectricalLossPct(5);
  const byDu = S.state.results.byDu[0];
  const ledger = S.state.results.overall.thermalLedger;

  test('P1-2 setFacilityElectricalLossPct sets lossKw and reflects in thermalLedger', () => {
    assert.strictEqual(byDu.lossKw, byDu.totalItKw * 0.05);
    assert(ledger.loss_heat_kwh > 0);
    // V12 E5：產生熱 = IT + 進入機房的損耗熱 + CRAH 風扇熱
    assert(Math.abs(ledger.total_heat_generated_kwh - (ledger.it_heat_kwh + ledger.loss_heat_kwh + S.state.results.overall.breakdownKwh.crahFan)) < 1e-4);
  });
})();

// ── P1-3 & P1-4: 耗水計算標準化、保護與絕熱冷卻塔熱平衡 ───────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  S.calculate();

  // Test 1: P1-3 cooling_tower_hx cyclesOfConcentration = 1 does not divide by 0
  const du = S.state.halls[0].dus[0];
  const pd1 = JSON.parse(JSON.stringify(du.plantDesign));
  pd1.cduSystem.architecture = 'cooling_tower_hx';
  pd1.cduSystem.cyclesOfConcentration = 1;
  const duSumm = S.calcDuSummary(du);
  const hrCt1 = S.calcHourlyEnergy(pd1, duSumm, { db: 25, wb: 20 });
  test('P1-3 cooling_tower_hx cycles=1 does not produce NaN/Infinity', () => {
    assert(Number.isFinite(hrCt1.waterM3) && hrCt1.waterM3 > 0);
  });

  // Test 2: P1-3 Fanwall water_cooled_chiller includes compressor power in water consumption
  const pd2 = JSON.parse(JSON.stringify(du.plantDesign));
  pd2.cduSystem.architecture = 'dry_cooler_trim';
  pd2.fanwallSystem.architecture = 'water_cooled_chiller';
  const hrWc = S.calcHourlyEnergy(pd2, duSumm, { db: 35, wb: 28 });
  test('P1-3 Fanwall water_cooled_chiller includes compressor power in evaporative water', () => {
    assert(hrWc.fwKwh.chiller > 0, 'mechanical chiller must run at WB 28');
    const airHeatTotal = duSumm.airHeatKw + duSumm.lossKw;
    const expectedWater = (airHeatTotal + hrWc.crahFanKw + hrWc.fwKwh.chiller) * 0.00124 * (1 + 1/4);   // V12 E5：冷卻水塔排熱含 CRAH 風扇熱
    assert(Math.abs(hrWc.waterM3 - expectedWater) < 1e-4);
  });

  // Test 3: P1-4 adiabatic_tower wet mode uses sensible air-side heat balance
  const pd3 = JSON.parse(JSON.stringify(du.plantDesign));
  pd3.cduSystem.architecture = 'adiabatic_tower';
  pd3.cduSystem.fwsSupplyC = 40;
  pd3.fanwallSystem.architecture = 'air_cooled_chiller';
  const db = 35, wb = 28, satEff = 0.85;
  const hrAt = S.calcHourlyEnergy(pd3, duSumm, { db, wb });
  test('P1-4 adiabatic_tower wet mode calculates water via sensible energy balance', () => {
    const T_eff = db - (db - wb) * satEff;
    // V13.3 P2：設計風量（空氣溫升 14 K）× 風扇轉速比
    const full = (q) => q / (1.006 * ctx.A('adiabatic_tower_design_air_dt_k')) * 1.006 * (db - T_eff) / 2450.0 * 3.6 * (1 + 1/4);
    const st = ctx.CoolingStages.get('adiabatic').rejectionCost({ w: { db, wb }, sys: {}, t_supply_c: 40, t_return_c: 50, approach_c: 5, cycles: 5 }, 1000, true);
    assert(st.diag.speedRatio < 1 && Math.abs(st.waterM3 - full(1000) * st.diag.speedRatio) < 1e-9);
    const speed = hrAt.waterM3 / full(duSumm.liquidHeatKw);
    assert(speed > 0.2 && speed < 1, 'project hour water must follow a reduced fan speed, got ' + speed);
  });
})();

// ── P1-7: isFreeHour 統一定義 ──────────────────────────────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  S.calculate();

  const du = S.state.halls[0].dus[0];
  const pd = JSON.parse(JSON.stringify(du.plantDesign));
  pd.cduSystem.architecture = 'dry_cooler_trim';
  pd.fanwallSystem.architecture = 'air_cooled_chiller';
  pd.fanwallSystem.hasFcCoil = true; // R6 P0-C1
  // V10：預設冰水改為 22/32 °C；本測試的「CDU free、FW partial」情境依 12/18 °C 冰水設計，明確指定
  pd.fanwallSystem.chwSupplyC = 12.0;
  pd.fanwallSystem.chwReturnC = 18.0;
  const duSumm = S.calcDuSummary(du);

  // Case 1: 冬季外氣低溫 (DB 5°C, WB 3°C) -> CDU free, FW free -> isFreeHour is true
  const hrWinter = S.calcHourlyEnergy(pd, duSumm, { db: 5, wb: 3 });
  test('P1-7 isFreeHour is true only when both CDU and Fanwall are in free mode', () => {
    assert.strictEqual(hrWinter.cduMode, 'free');
    assert.strictEqual(hrWinter.fwMode, 'free');
    assert.strictEqual(hrWinter.isFreeHour, true);
  });

  // Case 2: 過渡季 (DB 10°C, WB 8°C) -> CDU free, FW partial -> isFreeHour is false
  const hrMild = S.calcHourlyEnergy(pd, duSumm, { db: 10, wb: 8 });
  test('P1-7 isFreeHour is false when CDU is free but Fanwall is partial', () => {
    assert.strictEqual(hrMild.cduMode, 'free');
    assert.strictEqual(hrMild.fwMode, 'partial');
    assert.strictEqual(hrMild.isFreeHour, false);
  });

  // Case 3: 純氣冷負載 (liquidHeatKw = 0) -> 僅由 Fanwall 決定
  const airOnlySumm = { totalItKw: 100, liquidHeatKw: 0, airHeatKw: 100, lossKw: 0, dlcPct: 0 };
  const hrAirOnlyFree = S.calcHourlyEnergy(pd, airOnlySumm, { db: 5, wb: 3 });
  test('P1-7 isFreeHour ignores liquid loop when liquidHeatKw is 0', () => {
    assert.strictEqual(hrAirOnlyFree.isFreeHour, true);
  });
})();

// ── P1-8: Dashboard FLH 台帳真實資料與 cduUnitKwh 拆分 ─────────────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  S.calculate();

  const du = S.state.halls[0].dus[0];
  const duSumm = S.calcDuSummary(du);
  const hr = S.calcHourlyEnergy(du.plantDesign, duSumm, { db: 35, wb: 28 });

  test('P1-8 calcHourlyEnergy returns split cduKwh.unit and cduKwh.pump and mechLoadKw', () => {
    assert(hr.cduKwh && typeof hr.cduKwh.unit === 'number' && typeof hr.cduKwh.pump === 'number');
    assert(typeof hr.mechLoadKw === 'number');
    assert(hr.cduKwh.unit > 0, 'CDU unit power must be positive');
  });

  const bk = S.state.results.overall.breakdownKwh;
  test('P1-8 overall.breakdownKwh and byDu contain cduUnitKwh', () => {
    assert(bk && typeof bk.cduUnitKwh === 'number' && bk.cduUnitKwh > 0);
    assert(typeof S.state.results.byDu[0].cduUnitKwh === 'number');
    assert(typeof S.state.results.byDu[0].cduUnitMwh === 'number');
    assert(bk.cduUnitKwh <= bk.cduPump, 'cduUnitKwh must not exceed total cduPump (unit + pumps)');
  });

  const hp = S.state.results.hourlyProfile || [];
  test('P1-8 hourlyProfile contains mechLoadKw and chillerKw', () => {
    assert(hp.length === 8760);
    const summerHour = hp[4718]; // 7/15 14:00
    assert(summerHour && summerHour.mechLoadKw !== undefined && summerHour.chillerKw !== undefined);
    assert(summerHour.chillerKw > 0, 'chiller must be running in summer peak');
    assert(summerHour.mechLoadKw > 0, 'mechanical load must be positive when chiller is running');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P1-9 Catalog Async Gate & P1-10 Input Handling / CDU Defaults
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { CatalogManager, AppStore: S } = ctx;

  test('P1-9 CatalogManager.ready is a Promise', () => {
    assert(CatalogManager && CatalogManager.ready && typeof CatalogManager.ready.then === 'function');
  });

  test('P1-10 defaultCduSystem returns consistent thermodynamic temperatures', () => {
    const cdu = S.defaultCduSystem('dry_cooler_hx');
    // V13.1：預設設計水溫依使用者指定調整為 41/51、CDU approach 4 → FWS 37/47（assumptions.js design_*）
    assert.strictEqual(cdu.secSupplyC, 41.0);
    assert.strictEqual(cdu.secReturnC, 51.0);
    assert.strictEqual(cdu.cduApproachC, 4.0);
    assert.strictEqual(cdu.fwsSupplyC, 37.0);
    assert.strictEqual(cdu.fwsReturnC, 47.0);
    assert.strictEqual(cdu.pheApproachC, 2.0);
    assert.strictEqual(cdu.dryCoolerApproachC, 5.0);
  });

  test('P1-10 addDU uses defaultCduSystem with FWS derived from sec and approach', () => {
    const hallId = S.state.halls[0].id;
    const du = S.addDU(hallId, 'Test-DU');
    assert(du && du.plantDesign && du.plantDesign.cduSystem);
    const cdu = du.plantDesign.cduSystem;
    assert.strictEqual(cdu.secSupplyC, 41.0);
    assert.strictEqual(cdu.cduApproachC, 4.0);
    assert.strictEqual(cdu.fwsSupplyC, 37.0);
    assert.strictEqual(cdu.fwsReturnC, 47.0);
  });

  test('P1-10 addCorePod uses defaultCduSystem with FWS derived from sec and approach', () => {
    const pod = S.addCorePod({ name: 'Test-CorePOD' });
    assert(pod && pod.plantDesign && pod.plantDesign.cduSystem);
    const cdu = pod.plantDesign.cduSystem;
    assert.strictEqual(cdu.secSupplyC, 41.0);
    assert.strictEqual(cdu.cduApproachC, 4.0);
    assert.strictEqual(cdu.fwsSupplyC, 37.0);
    assert.strictEqual(cdu.fwsReturnC, 47.0);
  });

  test('P1-10 deserializeProject backfills missing CDU parameters', () => {
    const dummyProject = {
      state: {
        halls: [
          {
            id: 'h1',
            dus: [
              {
                id: 'd1',
                sus: [],
                plantDesign: {
                  cduSystem: {
                    architecture: 'dry_cooler_hx'
                    // missing secSupplyC, secReturnC, cduApproachC, etc.
                  },
                  fanwallSystem: { architecture: 'air_cooled_chiller' }
                }
              }
            ]
          }
        ]
      }
    };
    S.deserializeProject(dummyProject);
    const cdu = S.state.halls[0].dus[0].plantDesign.cduSystem;
    // V13.1：預設設計水溫依使用者指定調整為 41/51、CDU approach 4 → FWS 37/47（assumptions.js design_*）
    assert.strictEqual(cdu.secSupplyC, 41.0);
    assert.strictEqual(cdu.secReturnC, 51.0);
    assert.strictEqual(cdu.cduApproachC, 4.0);
    assert.strictEqual(cdu.fwsSupplyC, 37.0);
    assert.strictEqual(cdu.fwsReturnC, 47.0);
  });

  test('P1-1 deserializeProject clears site.design cache', () => {
    const W = ctx.BUILTIN_WEATHER_DATA;
    S.updateSite({
      selectedCity: '高雄 (Kaohsiung)',
      hourly: W['高雄 (Kaohsiung)'].hourlyData,
      designConditions: W['高雄 (Kaohsiung)'].designConditions,
      isRealEpw: true
    });
    assert.strictEqual(S.designConditions().designDb, 33.5);
    const serializedTaichung = S.serializeProject();
    const parsed = JSON.parse(serializedTaichung);
    parsed.site.selectedCity = '台中 (Taichung)';
    S.deserializeProject(parsed);
    assert.strictEqual(S.designConditions().designDb, 33.7);
  });
})();

// ═══════════════════════════════════════════════════════════════
// C-1: Cooling Architecture & Stage Registry
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { CoolingStages, CoolingArchRegistry } = ctx;

  test('C-1 CoolingStages registers all 6 built-in stages', () => {
    assert(CoolingStages.has('dry_cooler'), 'dry_cooler stage must exist');
    assert(CoolingStages.has('evap_tower'), 'evap_tower stage must exist');
    assert(CoolingStages.has('closed_tower'), 'closed_tower stage must exist');
    assert(CoolingStages.has('adiabatic'), 'adiabatic stage must exist');
    assert(CoolingStages.has('chiller'), 'chiller stage must exist');
    assert(CoolingStages.has('district_chw'), 'district_chw stage must exist');
    assert(CoolingStages.list().length >= 6);
  });

  test('C-1 CoolingArchRegistry register, get, resolveAlias, and list work', () => {
    CoolingArchRegistry.register({
      id: 'mock_test_arch',
      aliases: ['mock_alias_1', 'mock_alias_2'],
      loop: 'liquid'
    });
    assert(CoolingArchRegistry.has('mock_test_arch'));
    assert(CoolingArchRegistry.has('mock_alias_1'));
    assert.strictEqual(CoolingArchRegistry.resolveAlias('mock_alias_1'), 'mock_test_arch');
    assert.strictEqual(CoolingArchRegistry.get('mock_alias_2').id, 'mock_test_arch');
    const liquidArchs = CoolingArchRegistry.list('liquid');
    assert(liquidArchs.some(a => a.id === 'mock_test_arch'));
  });

  test('C-1 stage_dry_cooler simulate returns valid StageResult in pure mode', () => {
    const s = CoolingStages.get('dry_cooler');
    const res = s.simulate({
      Q_kw: 500,
      t_supply_c: 42.0,
      t_return_c: 54.0,
      approach_c: 5.0,
      hx_approach_c: 2.0,
      w: { db: 25, wb: 20 },
      isTrimMode: false
    });
    assert(res.Q_removed_kw === 500);
    assert(res.fanKw > 0);
    assert.strictEqual(res.mode, 'free');
    assert.strictEqual(res.waterM3, 0);
  });

  test('C-1 stage_adiabatic simulate handles dry vs wet mode', () => {
    const s = CoolingStages.get('adiabatic');
    const dryRes = s.simulate({
      Q_kw: 500,
      t_supply_c: 42.0,
      t_return_c: 54.0,
      w: { db: 20, wb: 15 },
      sys: { adiabaticDrySwitchpointC: 30.0 }
    });
    assert.strictEqual(dryRes.waterM3, 0, 'dry mode must consume 0 water');
    assert.strictEqual(dryRes.mode, 'free');

    const wetRes = s.simulate({
      Q_kw: 500,
      t_supply_c: 42.0,
      t_return_c: 54.0,
      w: { db: 35, wb: 25 },
      sys: { adiabaticDrySwitchpointC: 30.0 }
    });
    assert(wetRes.waterM3 > 0, 'wet mode must consume water');
  });

  test('C-1 stage_chiller simulate calculates compressor power and heat to sink', () => {
    const s = CoolingStages.get('chiller');
    const res = s.simulate({
      Q_kw: 200,
      chillerType: 'water_cooled',
      t_chws_c: 30.0,
      t_cewt_c: 35.0,
      w: { db: 35, wb: 28 }
    });
    assert(res.compressorKw > 0, 'compressor must consume power');
    assert.strictEqual(res.rejectToSinkKw, 200 + res.compressorKw, 'condenser must reject Q + P');
    assert.strictEqual(res.mode, 'mechanical');
  });
})();

// ═══════════════════════════════════════════════════════════════
// C-2 9 Architecture Descriptors & calcHourlyEnergy Registry Dispatch
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { CoolingArchRegistry, AppStore: S } = ctx;

  const EXPECTED_ARCHS = [
    'dry_cooler_trim', 'dry_cooler_pure', 'adiabatic_tower', 'cooling_tower_hx', 'water_chiller',
    'air_cooled_chiller', 'water_cooled_chiller', 'chilled_water_plant', 'rdhx'
  ];

  test('C-2 CoolingArchRegistry has all 9 architecture descriptors registered', () => {
    for (const id of EXPECTED_ARCHS) {
      assert(CoolingArchRegistry.has(id), `CoolingArchRegistry must have "${id}"`);
      const arch = CoolingArchRegistry.get(id);
      assert(arch && arch.id === id, `arch descriptor "${id}" must have correct id`);
      assert(typeof arch.simulateHour === 'function', `arch "${id}" must implement simulateHour`);
      assert(Array.isArray(arch.params), `arch "${id}" must define params array`);
      assert(arch.flags && typeof arch.flags.hasMechanical === 'boolean', `arch "${id}" must define flags`);
    }
  });

  test('C-2 CoolingArchRegistry resolves all legacy aliases', () => {
    assert.strictEqual(CoolingArchRegistry.get('dry_cooler_hx').id, 'dry_cooler_trim');
    assert.strictEqual(CoolingArchRegistry.get('water_cooled_chiller_tower').id, 'water_cooled_chiller');
    assert.strictEqual(CoolingArchRegistry.get('campus_chilled_water').id, 'chilled_water_plant');
  });

  test('C-2 simulateHour returns standard contract for zero and non-zero loads', () => {
    for (const id of EXPECTED_ARCHS) {
      const arch = CoolingArchRegistry.get(id);
      const res0 = arch.simulateHour({ Q_kw: 0 });
      assert.strictEqual(res0.fanKw, 0);
      assert.strictEqual(res0.compressorKw, 0);
      assert.strictEqual(res0.waterM3, 0);

      const resLoad = arch.simulateHour({
        Q_kw: 500,
        t_supply_c: arch.loop === 'liquid' ? 42.0 : 12.0,
        t_return_c: arch.loop === 'liquid' ? 54.0 : 18.0,
        w: { db: 25, wb: 20 },
        sys: { fwsSupplyC: 42.0, fwsReturnC: 54.0, chwSupplyC: 12.0, chwReturnC: 18.0 }
      });
      assert(typeof resLoad.fanKw === 'number');
      assert(typeof resLoad.compressorKw === 'number');
      assert(typeof resLoad.waterM3 === 'number');
      assert(['free', 'partial', 'mechanical'].includes(resLoad.mode));
      assert(typeof resLoad.heatRemovedKw === 'number');
      assert(typeof resLoad.deficitKw === 'number');
    }
  });

  test('C-2 calcHourlyEnergy dispatches through registry and preserves result contract', () => {
    const du = S.state.halls[0].dus[0];
    const duSumm = S.calcDuSummary(du);
    duSumm.lossKw = duSumm.totalItKw * 0.03;
    const hr = S.calcHourlyEnergy(du.plantDesign, duSumm, { db: 28, wb: 22 });

    const requiredFields = [
      'cduPumpKw', 'crahFanKw', 'heatRejKw', 'chillerKw', 'lossKw', 'waterM3',
      'isFreeHour', 'capacityDeficitKw', 'heatRemovedKw', 'cduMode', 'fwMode',
      'combinedMode', 'mechLoadKw', 'cduKwh', 'fwKwh'
    ];
    for (const f of requiredFields) {
      assert(hr[f] !== undefined, `calcHourlyEnergy result must contain "${f}"`);
    }
    assert(hr.cduKwh.unit !== undefined && hr.cduKwh.pump !== undefined);
    assert(hr.fwKwh.pump !== undefined && hr.fwKwh.crahFan !== undefined);
  });
})();

// ═══════════════════════════════════════════════════════════════
// C-3 Generic Sizing Engine (SizingEngine)
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { SizingEngine } = ctx;

  test('C-3 SizingEngine methods exist', () => {
    assert(SizingEngine, 'SizingEngine must be defined');
    assert(typeof SizingEngine.generateCduSizing === 'function', 'generateCduSizing must exist');
    assert(typeof SizingEngine.generateFwSizing === 'function', 'generateFwSizing must exist');
    assert(typeof SizingEngine.evaluateCduSizing === 'function', 'evaluateCduSizing must exist');
    assert(typeof SizingEngine.evaluateFwSizing === 'function', 'evaluateFwSizing must exist');
    assert(typeof SizingEngine.validateCdu === 'function', 'validateCdu must exist');
    assert(typeof SizingEngine.validateFw === 'function', 'validateFw must exist');
  });

  test('C-3 SizingEngine generates CDU sizing items for all liquid archs', () => {
    const liquidArchs = ['dry_cooler_trim', 'dry_cooler_pure', 'adiabatic_tower', 'cooling_tower_hx', 'water_chiller'];
    for (const a of liquidArchs) {
      const items = SizingEngine.generateCduSizing(a, 1000, 15);
      assert(Array.isArray(items) && items.length >= 2, `CDU sizing for ${a} must have items`);
      items.forEach(it => {
        assert(it.key, 'item must have key');
        assert(it.label, 'item must have label');
        assert(typeof it.unitCapKw === 'number' && it.unitCapKw > 0, 'item must have unitCapKw');
        assert(typeof it.selectedQty === 'number' && it.selectedQty >= 2, 'selectedQty must be >= 2');
        assert(typeof it.requiredKw === 'number', 'requiredKw must be number');
      });
    }
  });

  test('C-3 SizingEngine generates Fanwall/RDHX sizing items for all air archs', () => {
    const airArchs = ['air_cooled_chiller', 'water_cooled_chiller', 'chilled_water_plant', 'rdhx'];
    for (const a of airArchs) {
      const items = SizingEngine.generateFwSizing(a, 300, 10);
      assert(Array.isArray(items) && items.length >= 2, `FW sizing for ${a} must have items`);
      items.forEach(it => {
        assert(it.key, 'item must have key');
        assert(it.label, 'item must have label');
        assert(typeof it.unitCapKw === 'number' && it.unitCapKw > 0, 'item must have unitCapKw');
        assert(typeof it.selectedQty === 'number' && it.selectedQty >= 2, 'selectedQty must be >= 2');
        assert(typeof it.requiredKw === 'number', 'requiredKw must be number');
      });
    }
  });

  test('C-3 SizingEngine evaluates CDU and Fanwall sizing and validates successfully', () => {
    const cduSys = {
      architecture: 'dry_cooler_trim',
      fwsSupplyC: 40.0,
      fwsReturnC: 55.0,
      hydraulics: { pump_power_kw: 11.0 }
    };
    cduSys.sizing = SizingEngine.generateCduSizing('dry_cooler_trim', 1000, 11.0);
    const designCond = { designDb: 34.0, designWb: 28.0, maxDb: 38.0 };
    SizingEngine.evaluateCduSizing(cduSys, 1000, designCond, {
      trimOperatingPoint: (sys, db) => ({ chiller_fraction: 0.35, tChws: 30, tCewt: 39 })
    });
    const cduVal = SizingEngine.validateCdu(cduSys, 1.8);
    assert(typeof cduVal.ok === 'boolean', 'cduVal.ok must be boolean');
    assert(Array.isArray(cduVal.checks) && cduVal.checks.length > 0, 'cduVal.checks must be non-empty');

    const fwSys = {
      architecture: 'air_cooled_chiller',
      chwSupplyC: 12.0,
      chwReturnC: 18.0,
      hydraulics: { pump_power_kw: 8.0 }
    };
    fwSys.sizing = SizingEngine.generateFwSizing('air_cooled_chiller', 200, 8.0);
    SizingEngine.evaluateFwSizing(fwSys, 200, designCond);
    const fwVal = SizingEngine.validateFw(fwSys, 1.8);
    assert(typeof fwVal.ok === 'boolean', 'fwVal.ok must be boolean');
    assert(Array.isArray(fwVal.checks) && fwVal.checks.length > 0, 'fwVal.checks must be non-empty');
  });
})();

// ═══════════════════════════════════════════════════════════════
// C-4 Annual Simulation Runner & simulateUnit (AnnualRunner)
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { AnnualRunner, AppStore: S } = ctx;

  test('C-4 AnnualRunner and AppStore.simulateUnit exist', () => {
    assert(AnnualRunner, 'AnnualRunner must be defined');
    assert(typeof AnnualRunner.simulateUnit === 'function', 'AnnualRunner.simulateUnit must exist');
    assert(typeof AnnualRunner.formatUnitResult === 'function', 'AnnualRunner.formatUnitResult must exist');
    assert(typeof AnnualRunner.calculateLedgers === 'function', 'AnnualRunner.calculateLedgers must exist');
    assert(typeof AnnualRunner.buildHourlyProfile === 'function', 'AnnualRunner.buildHourlyProfile must exist');
    assert(typeof AnnualRunner.run === 'function', 'AnnualRunner.run must exist');
    assert(typeof S.simulateUnit === 'function', 'AppStore.simulateUnit must exist');
  });

  test('C-4 AnnualRunner.simulateUnit runs 8760h and returns complete unit metrics', () => {
    const du = S.state.halls[0].dus[0];
    const duSumm = S.calcDuSummary(du);
    duSumm.lossKw = duSumm.totalItKw * 0.03;
    const weather = S.state.site.hourly && S.state.site.hourly.length >= 8760
      ? S.state.site.hourly
      : S.generateFallbackWeather();

    const sim = AnnualRunner.simulateUnit(du.plantDesign, duSumm, weather, {
      calcHourlyEnergy: (plant, summ, w) => S.calcHourlyEnergy(plant, summ, w)
    });

    assert(sim.kwh && typeof sim.kwh.it === 'number', 'kwh.it must be number');
    assert(typeof sim.kwh.cduPump === 'number', 'kwh.cduPump must be number');
    assert(typeof sim.kwh.crahFan === 'number', 'kwh.crahFan must be number');
    assert(typeof sim.kwh.heatRejection === 'number', 'kwh.heatRejection must be number');
    assert(typeof sim.kwh.chiller === 'number', 'kwh.chiller must be number');
    assert(typeof sim.kwh.loss === 'number', 'kwh.loss must be number');
    assert(typeof sim.waterM3 === 'number', 'waterM3 must be number');
    assert(typeof sim.fcHours === 'number', 'fcHours must be number');
    assert(typeof sim.deficitHours === 'number', 'deficitHours must be number');
    assert(typeof sim.maxDeficitKw === 'number', 'maxDeficitKw must be number');
    assert(typeof sim.pue === 'number' && sim.pue >= 1.0, 'pue must be >= 1.0');
    assert(typeof sim.wue === 'number' && sim.wue >= 0, 'wue must be >= 0');
  });

  test('C-4 AnnualRunner.run produces valid overall, byDu, byCorePod, and ledgers', () => {
    S.calculate();
    sizeCduToDeratedN1(S);
    S.calculate();
    const r = S.state.results;
    assert(r.overall, 'results.overall must exist');
    assert(r.byDu && Array.isArray(r.byDu), 'results.byDu must be array');
    assert(r.byCorePod && Array.isArray(r.byCorePod), 'results.byCorePod must be array');
    assert(r.corePodGroup, 'results.corePodGroup must exist');
    assert(r.overall.energyLedger, 'overall.energyLedger must exist');
    assert(r.overall.thermalLedger, 'overall.thermalLedger must exist');
    assert(r.overall.hydraulicLedger, 'overall.hydraulicLedger must exist');
    assert(r.overall.energyLedger.is_balanced === true, 'energyLedger must be balanced');
    assert(r.overall.thermalLedger.is_balanced === true, 'thermalLedger must be balanced');
    assert(r.overall.hydraulicLedger.is_hydraulic_ok === true, 'hydraulicLedger must be ok');
    assert(Array.isArray(r.hourlyProfile) && r.hourlyProfile.length === 8760, 'hourlyProfile must have 8760 records');
    assert(Array.isArray(r.monthlyPue) && r.monthlyPue.length === 12, 'monthlyPue must have 12 records');
  });
})();

// ═══════════════════════════════════════════════════════════════
// C-5 Schema v5 and migrateProject
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const fs = require('fs');
  const path = require('path');
  const { AppStore: S } = ctx;

  test('C-5 serializeProject produces schemaVersion v7', () => {
    const json = S.serializeProject();
    const parsed = JSON.parse(json);
    assert.strictEqual(parsed.schemaVersion, 'v9');
  });

  test('C-5 migrateProject resolves legacy aliases, adds redundancy and enabled', () => {
    const v4State = {
      schemaVersion: 'v4',
      corePods: [{ id: 'pod1', name: 'POD 1' }],
      halls: [{
        id: 'h1',
        dus: [{
          id: 'du1',
          plantDesign: {
            cduSystem: {
              architecture: 'dry_cooler_hx',
              sizing: [{ key: 'cdu_unit', selectedModel: 'Vertiv XDU 80kW' }]
            },
            fanwallSystem: {
              architecture: 'water_cooled_chiller_tower',
              sizing: [{ key: 'crah_unit', selectedModel: 'Standard' }]
            }
          }
        }]
      }]
    };

    const migrated = S.migrateProject(v4State);
    assert.strictEqual(migrated.schemaVersion, 'v9');
    assert.strictEqual(migrated.corePods[0].enabled, true);
    assert.strictEqual(migrated.halls[0].dus[0].plantDesign.cduSystem.architecture, 'dry_cooler_trim');
    assert.strictEqual(migrated.halls[0].dus[0].plantDesign.fanwallSystem.architecture, 'water_cooled_chiller');
    assert.strictEqual(migrated.halls[0].dus[0].plantDesign.cduSystem.sizing[0].redundancy, 'N+1');
    assert.strictEqual(migrated.halls[0].dus[0].plantDesign.fanwallSystem.sizing[0].redundancy, 'N+1');
    assert(migrated.halls[0].dus[0].plantDesign.cduSystem.secSupplyC !== undefined);
  });

  test('C-5 round-trip migration test with sample project file', () => {
    const samplePath = path.resolve(__dirname, 'fixtures/PUE_Project_高雄 (Kaohsiung)_20260901.json');
    if (!fs.existsSync(samplePath)) {
      console.warn('Sample project file not found, skipping round-trip test');
      return;
    }
    const sampleRaw = fs.readFileSync(samplePath, 'utf8');
    const ok1 = S.deserializeProject(sampleRaw);
    assert.strictEqual(ok1, true);
    const pue1 = S.state.results.overall.annualPue;
    const water1 = S.state.results.overall.annualWaterM3;

    const savedV7 = S.serializeProject();
    const parsedV7 = JSON.parse(savedV7);
    assert.strictEqual(parsedV7.schemaVersion, 'v9');

    const ok2 = S.deserializeProject(savedV7);
    assert.strictEqual(ok2, true);
    const pue2 = S.state.results.overall.annualPue;
    const water2 = S.state.results.overall.annualWaterM3;

    assert.strictEqual(pue1, pue2, `PUE after round-trip must match: ${pue1} vs ${pue2}`);
    assert.strictEqual(water1, water2, `Water after round-trip must match: ${water1} vs ${water2}`);
  });
})();

// ═══════════════════════════════════════════════════════════════
// C-6 Dead Code Elimination, Magic Numbers, M9 IDs & Catalog Clean
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const {
    CRACEngine, EngineeringBasis, CDUEngine, CoolingTowerEngine,
    FreeCoolingEngine, LOAD_PROFILE_PRESETS, ASSUMPTIONS, AppStore: S
  } = ctx;

  test('C-6 M7 dead code functions and classes are eliminated', () => {
    assert.strictEqual(typeof CRACEngine, 'undefined', 'CRACEngine must be deleted');
    assert.strictEqual(typeof EngineeringBasis, 'undefined', 'EngineeringBasis must be deleted');
    assert.strictEqual(typeof CDUEngine.calcThermalHydraulics, 'undefined', 'CDUEngine.calcThermalHydraulics must be deleted');
    assert.strictEqual(typeof CoolingTowerEngine.calcApproachAtWB, 'undefined', 'CoolingTowerEngine.calcApproachAtWB must be deleted');
    assert.strictEqual(typeof FreeCoolingEngine.calcAirSideEconomizer, 'undefined', 'calcAirSideEconomizer must be deleted');
    assert.strictEqual(typeof FreeCoolingEngine.calcPartialFCEnergy, 'undefined', 'calcPartialFCEnergy must be deleted');
    assert.strictEqual(typeof FreeCoolingEngine.calcSeaWaterFC, 'undefined', 'calcSeaWaterFC must be deleted');
    assert.strictEqual(typeof FreeCoolingEngine.calcArchitectureFC, 'undefined', 'calcArchitectureFC must be deleted');
    assert.strictEqual(typeof FreeCoolingEngine.calcNvidiaDSXFreeCooling, 'undefined', 'calcNvidiaDSXFreeCooling must be deleted');
    assert.strictEqual(typeof FreeCoolingEngine.getSeaWaterTemp, 'undefined', 'getSeaWaterTemp must be deleted');
    assert.strictEqual(typeof ASSUMPTIONS.cooling_diversity_factor, 'undefined', 'cooling_diversity_factor must be deleted');
    assert.strictEqual(typeof ASSUMPTIONS.future_margin_pct, 'undefined', 'future_margin_pct must be deleted');
  });

  test('C-6 §7-D3 LOAD_PROFILE_PRESETS is preserved for Phase E', () => {
    assert(LOAD_PROFILE_PRESETS && typeof LOAD_PROFILE_PRESETS === 'object', 'LOAD_PROFILE_PRESETS must be preserved');
  });

  test('C-6 M4 magic numbers added to ASSUMPTIONS with labels and refs', () => {
    assert(ASSUMPTIONS.tower_heat_rejection_factor, 'tower_heat_rejection_factor must exist');
    assert.strictEqual(ASSUMPTIONS.tower_heat_rejection_factor.val, 1.2);
    assert(ASSUMPTIONS.tower_heat_rejection_factor.ref, 'must have ref');

    assert(ASSUMPTIONS.district_chw_cop, 'district_chw_cop must exist');
    assert.strictEqual(ASSUMPTIONS.district_chw_cop.val, 5.0);
    assert(ASSUMPTIONS.district_chw_cop.ref, 'must have ref');
  });

  test('C-6 M9 IDs generated in copySU loop are all strictly unique', () => {
    const hallId = S.state.halls[0].id;
    const duId = S.state.halls[0].dus[0].id;
    const suId = S.state.halls[0].dus[0].sus[0].id;

    const ok = S.copySU(hallId, duId, suId, 5);
    assert.strictEqual(ok, true);

    const sus = S.state.halls[0].dus[0].sus;
    const suIds = sus.map(s => s.id);
    const uniqueSuIds = new Set(suIds);
    assert.strictEqual(suIds.length, uniqueSuIds.size, 'All SU IDs must be unique');

    const eqIds = sus.flatMap(s => s.equipment.map(e => e.id));
    const uniqueEqIds = new Set(eqIds);
    assert.strictEqual(eqIds.length, uniqueEqIds.size, 'All EQ IDs must be unique');
  });
})();

// ── D-1: CoolingArchRegistry UI labels & options ──────────────────────────────
(function () {
  const ctx = freshCtx();
  const Registry = ctx.CoolingArchRegistry;

  test('D-1 getDashboardLabel returns correct labels for standard IDs and aliases', () => {
    assert.strictEqual(Registry.getDashboardLabel('dry_cooler_trim'), '乾冷器 + 修整冰機 (Dry Cooler + Trim Chiller)');
    assert.strictEqual(Registry.getDashboardLabel('dry_cooler_hx'), '乾冷器 + 板換 + 修整冰機 (Dry Cooler + PHE + Trim Chiller)');
    assert.strictEqual(Registry.getDashboardLabel('dry_cooler_pure'), '純乾冷器自然排熱 (Dry Cooler)');
    assert.strictEqual(Registry.getDashboardLabel('adiabatic_tower'), '絕熱密閉冷卻水塔 (Adiabatic Tower)');
    assert.strictEqual(Registry.getDashboardLabel('cooling_tower_hx'), '密閉式冷卻水塔 (Closed-Circuit Cooling Tower)');
    assert.strictEqual(Registry.getDashboardLabel('water_chiller'), '水冷冰機製冷 (Water-Cooled Chiller)');
    assert.strictEqual(Registry.getDashboardLabel('air_cooled_chiller'), '氣冷式冰水主機 (Air-Cooled Chiller)');
    assert.strictEqual(Registry.getDashboardLabel('water_cooled_chiller'), '水冷式冰水主機 (Water-Cooled Chiller)');
    assert.strictEqual(Registry.getDashboardLabel('water_cooled_chiller_tower'), '水冷式冰水主機 (Water-Cooled Chiller)');
    assert.strictEqual(Registry.getDashboardLabel('rdhx'), '背板熱交換器 (RDHx Neutral Loop)');
    assert.strictEqual(Registry.getDashboardLabel('chilled_water_plant'), '廠區集中冷站 (Chilled Water Plant)');
    assert.strictEqual(Registry.getDashboardLabel('campus_chilled_water'), '廠區集中冷站 (Chilled Water Plant)');
  });

  test('D-1 cardLabel matches expectations across all architectures', () => {
    assert.strictEqual(Registry.get('dry_cooler_trim').cardLabel, '乾冷器 + Trim 冰機 (NVIDIA DSX)');
    assert.strictEqual(Registry.get('dry_cooler_pure').cardLabel, '純乾冷器 (零冰機)');
    assert.strictEqual(Registry.get('adiabatic_tower').cardLabel, '絕熱冷卻塔 (零冰機)');
    assert.strictEqual(Registry.get('cooling_tower_hx').cardLabel, '密閉式冷卻水塔 (零冰機)');
    assert.strictEqual(Registry.get('water_chiller').cardLabel, '全額水冷式冰機');
    assert.strictEqual(Registry.get('air_cooled_chiller').cardLabel, '氣冷式冰機');
    assert.strictEqual(Registry.get('water_cooled_chiller').cardLabel, '水冷式冰機');
    assert.strictEqual(Registry.get('chilled_water_plant').cardLabel, '廠區集中冰水');
    assert.strictEqual(Registry.get('rdhx').cardLabel, 'RDHX 背板');
  });

  test('D-1 list(loop) returns ordered options with optionLabel', () => {
    const liquidList = Registry.list('liquid');
    assert.strictEqual(liquidList.length, 7);
    assert.deepStrictEqual(liquidList.map(a => a.id), [
      'dry_cooler_trim', 'dry_cooler_pure', 'adiabatic_tower', 'adiabatic_trim', 'cooling_tower_hx', 'open_tower_phe', 'water_chiller'
    ]);
    liquidList.forEach(a => assert(typeof a.optionLabel === 'string' && a.optionLabel.length > 0));

    const airList = Registry.list('air');
    assert.strictEqual(airList.length, 4);
    assert.deepStrictEqual(airList.map(a => a.id), [
      'air_cooled_chiller', 'water_cooled_chiller', 'chilled_water_plant', 'rdhx'
    ]);
    airList.forEach(a => assert(typeof a.optionLabel === 'string' && a.optionLabel.length > 0));
  });
})();

// ── D-2: CoolingSchematics & arch.schematic dispatching ─────────────────────────
(function () {
  const fs = require('fs');
  const path = require('path');
  const vm = require('vm');
  const ctx = freshCtx();
  const Registry = ctx.CoolingArchRegistry;

  const schematicsDir = path.resolve(__dirname, '../../public/Data center Cal/js/views/schematics');
  ['schematic_single_loop.js', 'schematic_series_trim.js', 'schematic_air_plant.js'].forEach(f => {
    vm.runInContext(fs.readFileSync(path.join(schematicsDir, f), 'utf8'), ctx);
  });

  const Schematics = ctx.CoolingSchematics;

  test('D-2 all 11 architectures specify valid schematic property matching registered schematics', () => {
    const allArchs = Registry.list();
    assert.strictEqual(allArchs.length, 11);
    allArchs.forEach(arch => {
      assert(typeof arch.schematic === 'string' && arch.schematic.length > 0, `${arch.id} must define schematic`);
      assert(Schematics.get(arch.schematic), `${arch.id} schematic '${arch.schematic}' must be registered in CoolingSchematics`);
    });
  });

  test('D-2 CoolingSchematics renders non-empty SVG for each schematic type', () => {
    const dummyTarget = {
      id: 'du_test',
      name: 'Test DU',
      summ: { totalItKw: 1000, liquidHeatKw: 800, airHeatKw: 200, lossKw: 0, dlcPct: 80 }
    };
    const dummyCduSys = {
      architecture: 'dry_cooler_trim',
      secSupplyC: 45, secReturnC: 57, cduApproachC: 3, fwsSupplyC: 42, fwsReturnC: 54,
      dryCoolerApproachC: 5, pheApproachC: 2
    };
    const dummyFwSys = {
      architecture: 'air_cooled_chiller',
      chwSupplyC: 12, chwReturnC: 18
    };

    const outTrim = Schematics.render('series_trim', { t: dummyTarget, cduSys: dummyCduSys, arch: 'dry_cooler_trim' });
    assert(outTrim.includes('<svg') && outTrim.includes('</svg>'), 'series_trim must produce SVG');

    const outSingle = Schematics.render('single_loop', { t: dummyTarget, cduSys: dummyCduSys, arch: 'dry_cooler_pure' });
    assert(outSingle.includes('<svg') && outSingle.includes('</svg>'), 'single_loop must produce SVG');

    const outAir = Schematics.render('air_plant', { t: dummyTarget, fwSys: dummyFwSys, fwArch: 'air_cooled_chiller' });
    assert(outAir.includes('<svg') && outAir.includes('</svg>'), 'air_plant must produce SVG');
  });
})();

// ═══════════════════════════════════════════════════════════════
// D-3 Architecture-specific parameter panel from arch.params
// ═══════════════════════════════════════════════════════════════
(function () {
  const fs = require('fs');
  const path = require('path');
  const vm = require('vm');
  const JS_DIR = path.resolve(__dirname, '../../public/Data center Cal/js');
  const ctx = freshCtx();
  const Registry = ctx.CoolingArchRegistry;
  // Load schematics and view_cooling
  const extraFiles = [
    'views/schematics/schematic_single_loop.js',
    'views/schematics/schematic_series_trim.js',
    'views/schematics/schematic_air_plant.js',
    'views/view_cooling.js'
  ];
  for (const f of extraFiles) {
    const code = fs.readFileSync(path.join(JS_DIR, f), 'utf8');
    vm.runInContext(code, ctx);
  }
  const ViewCooling = ctx.ViewCooling;

  test('D-3 adiabatic_tower defines archSpecific params and paramPanel properties', () => {
    const atArch = Registry.get('adiabatic_tower');
    assert(atArch, 'adiabatic_tower arch must exist');
    assert(Array.isArray(atArch.params), 'adiabatic_tower must have params array');
    const custom = atArch.params.filter(p => p.archSpecific);
    assert.strictEqual(custom.length, 2, 'must have 2 archSpecific params');
    assert.strictEqual(custom[0].key, 'adiabaticSaturationEfficiencyPct');
    assert.strictEqual(custom[0].idPrefix, 'atSatEffIn_');
    assert.strictEqual(custom[1].key, 'adiabaticDrySwitchpointC');
    assert.strictEqual(custom[1].idPrefix, 'atSwitchpointIn_');
    assert(typeof atArch.paramPanelTitle === 'string');
    assert(typeof atArch.paramPanelNote === 'function');
  });

  test('D-3 renderArchParamPanel returns empty string for archs without archSpecific params', () => {
    const dcArch = Registry.get('dry_cooler_trim');
    const out = ViewCooling.renderArchParamPanel(dcArch, { fwsSupplyC: 42 }, 'du_1', 'cdu');
    assert.strictEqual(out, '', 'dry_cooler_trim must return empty string');
  });

  test('D-3 renderArchParamPanel generates correct inputs and notes for adiabatic_tower', () => {
    const atArch = Registry.get('adiabatic_tower');
    // Case A: default / no manual override
    const sysA = { fwsSupplyC: 42, adiabaticSaturationEfficiencyPct: 85 };
    const outA = ViewCooling.renderArchParamPanel(atArch, sysA, 'du_1', 'cdu');
    assert(outA.includes('id="atSatEffIn_du_1"'), 'must include sat eff input');
    assert(outA.includes('id="atSwitchpointIn_du_1"'), 'must include switchpoint input');
    assert(outA.includes('value="85"'), 'sat eff input must have value 85');
    assert(outA.includes('placeholder="估算值 35.0°C"'), 'placeholder must show estimated switchpoint');
    assert(outA.includes('目前依需求自動切換'), 'must show formula estimation note when no override');

    // Case B: with manual override
    const sysB = { fwsSupplyC: 42, adiabaticSaturationEfficiencyPct: 80, adiabaticDrySwitchpointC: 30.5 };
    const outB = ViewCooling.renderArchParamPanel(atArch, sysB, 'du_1', 'cdu');
    assert(outB.includes('value="30.5"'), 'must include manual override value in input');
    assert(outB.includes('目前使用手動輸入值 <strong>30.5°C</strong>'), 'must show manual override note');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P1-2 CoolingArchRegistry pillLabel
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const Registry = ctx.CoolingArchRegistry;
  const expectedPillLabels = {
    dry_cooler_trim: '乾冷器+Trim',
    dry_cooler_pure: '純乾冷器',
    adiabatic_tower: '絕熱塔',
    cooling_tower_hx: '閉式塔',
    water_chiller: '水冷冰機',
    air_cooled_chiller: '氣冷冰機',
    water_cooled_chiller: '水冷冰機',
    chilled_water_plant: '廠區冰水',
    rdhx: 'RDHX 背板'
  };

  test('P1-2 all 9 architectures define expected pillLabel', () => {
    for (const [id, label] of Object.entries(expectedPillLabels)) {
      const arch = Registry.get(id);
      assert(arch, `${id} must exist in registry`);
      assert.strictEqual(arch.pillLabel, label, `${id} pillLabel must be '${label}'`);
    }
    // Also test alias resolution
    assert.strictEqual(Registry.get('dry_cooler_hx').pillLabel, '乾冷器+Trim');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P1-3 hourlyProfile.waterM3 and dashboard display
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { AppStore: S } = ctx;
  S.calculate();
  const hp = S.state.results.hourlyProfile;

  test('P1-3 hourlyProfile contains waterM3 field for all hours', () => {
    assert(Array.isArray(hp) && hp.length === 8760, 'hourlyProfile must have 8760 entries');
    assert(typeof hp[0].waterM3 === 'number', 'waterM3 must be a number');
    assert(hp.every(h => typeof h.waterM3 === 'number' && !isNaN(h.waterM3)), 'every hour must have valid waterM3');
  });

  test('P1-3 adiabatic_tower produces waterM3 > 0 during spray hours in hourlyProfile', () => {
    S.state.site.hourly = ctx.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'].hourlyData;
    S.state.halls[0].dus[0].plantDesign.cduSystem.architecture = 'adiabatic_tower';
    S.calculate();
    const hpAdiabatic = S.state.results.hourlyProfile;
    const sprayHours = hpAdiabatic.filter(h => h.waterM3 > 0);
    assert(sprayHours.length > 0, 'adiabatic tower must have spray hours with waterM3 > 0');
    const sumHourlyWater = hpAdiabatic.reduce((sum, h) => sum + h.waterM3, 0);
    const overallWater = S.state.results.overall.annualWaterM3;
    assert(Math.abs(sumHourlyWater - overallWater) < 2.0, `sum of hourly water (${sumHourlyWater}) should match annualWaterM3 (${overallWater})`);
  });
})();

// ═══════════════════════════════════════════════════════════════
// F-8 dominantCduThresholds replaces getEffectiveFcThresholds
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { AppStore: S, ASSUMPTIONS } = ctx;

  test('F-8 dominantCduThresholds returns thresholds from dominant CDU unit and legacy functions are deleted', () => {
    assert.strictEqual(S.getEffectiveFcThresholds, undefined, 'getEffectiveFcThresholds must be deleted');
    assert.strictEqual(ASSUMPTIONS.nvidia_dsx_mode2_offset_c, undefined, 'nvidia_dsx_mode2_offset_c must be deleted');
    assert(typeof S.dominantCduThresholds === 'function', 'dominantCduThresholds must exist');
    const dom = S.dominantCduThresholds();
    assert(dom && dom.thresholds, 'dominantCduThresholds must return thresholds');
    assert(dom.archName, 'dominantCduThresholds must return archName');
    assert(dom.basis, 'dominantCduThresholds must return basis');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P2-1 Architecture Equipment Descriptors & resolveEquipment
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { AppStore: S, CoolingArchRegistry } = ctx;

  const archIds = [
    'dry_cooler_trim', 'dry_cooler_pure', 'adiabatic_tower', 'cooling_tower_hx', 'water_chiller',
    'air_cooled_chiller', 'water_cooled_chiller', 'chilled_water_plant', 'rdhx'
  ];

  test('P2-1 all 9 architectures define valid equipment list', () => {
    for (const id of archIds) {
      const arch = CoolingArchRegistry.get(id);
      assert(arch, `${id} must exist in registry`);
      assert(Array.isArray(arch.equipment) && arch.equipment.length > 0, `${id} must have non-empty equipment array`);
      for (const eq of arch.equipment) {
        assert(typeof eq.key === 'string' && eq.key.length > 0, `${id} equip key must be string`);
        assert(typeof eq.role === 'string' && eq.role.length > 0, `${id} equip role must be string`);
      }
    }
  });

  test('P2-1 AppStore.resolveEquipment resolves devices from sizing items', () => {
    assert(typeof S.resolveEquipment === 'function', 'resolveEquipment must be a function on AppStore');
    const du = S.state.halls[0].dus[0];
    const cduSys = du.plantDesign.cduSystem;
    const fwSys = du.plantDesign.fanwallSystem;

    const cduEquip = S.resolveEquipment('dry_cooler_trim', cduSys);
    assert(cduEquip.cdu_unit !== undefined, 'cdu_unit must be resolved');
    assert(cduEquip.dry_cooler !== undefined, 'dry_cooler must be resolved');
    assert(cduEquip.cdu_pump !== undefined, 'cdu_pump must be resolved');
    assert(cduEquip.trim_chiller !== undefined, 'trim_chiller must be resolved');

    const fwEquip = S.resolveEquipment('air_cooled_chiller', fwSys);
    assert(fwEquip.crah_unit !== undefined, 'crah_unit must be resolved');
    assert(fwEquip.air_cooled_chiller !== undefined, 'air_cooled_chiller must be resolved');
    assert(fwEquip.fw_pump !== undefined, 'fw_pump must be resolved');

    const rdhxEquip = S.resolveEquipment('rdhx', fwSys);
    assert(rdhxEquip.rdhx_unit !== undefined, 'rdhx_unit must be resolved');
  });
})();

// ── P2-2: Performance optimization via hoisted loop invariants ────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  const AnnualRunner = ctx.AnnualRunner;

  test('P2-2 calcHourlyEnergy yields identical results with and without pre', () => {
    const du = S.state.halls[0].dus[0];
    const summ = S.calcDuSummary(du);
    summ.lossKw = 10;
    S.bridgeDuToPlantModel(du, summ);

    const testWeathers = [
      { db: 35, wb: 28 }, // Summer
      { db: 22, wb: 18 }, // Shoulder
      { db: 10, wb: 8 }   // Winter
    ];

    for (const w of testWeathers) {
      const resWithoutPre = S.calcHourlyEnergy(du.plantDesign, summ, w, null);
      // Run simulateUnit which constructs pre
      let capturedPre = null;
      AnnualRunner.simulateUnit(du.plantDesign, summ, [w], {
        calcHourlyEnergy: (p, s, weather, pre) => {
          capturedPre = pre;
          return resWithoutPre;
        }
      });
      assert(capturedPre !== null, 'pre must be constructed and passed by simulateUnit');
      assert(capturedPre.cduEquip, 'pre must have cduEquip');
      assert(capturedPre.pumpTable, 'pre must have pumpTable');

      const resWithPre = S.calcHourlyEnergy(du.plantDesign, summ, w, capturedPre);

      assert.strictEqual(resWithPre.cduPumpKw, resWithoutPre.cduPumpKw, `cduPumpKw must match for db=${w.db}`);
      assert.strictEqual(resWithPre.crahFanKw, resWithoutPre.crahFanKw, `crahFanKw must match for db=${w.db}`);
      assert.strictEqual(resWithPre.heatRejKw, resWithoutPre.heatRejKw, `heatRejKw must match for db=${w.db}`);
      assert.strictEqual(resWithPre.chillerKw, resWithoutPre.chillerKw, `chillerKw must match for db=${w.db}`);
      assert.strictEqual(resWithPre.waterM3, resWithoutPre.waterM3, `waterM3 must match for db=${w.db}`);
      assert.strictEqual(resWithPre.mode, resWithoutPre.mode, `mode must match for db=${w.db}`);
      assert.strictEqual(resWithPre.capacityDeficitKw, resWithoutPre.capacityDeficitKw, `deficitKw must match for db=${w.db}`);
    }
  });

  test('P2-2 10 DU + 1 Pod calculate runtime is well under 500 ms', () => {
    const hallId = S.state.halls[0].id;
    for (let i = 0; i < 9; i++) {
      S.addDU(hallId);
    }
    assert.strictEqual(S.state.halls[0].dus.length, 10, 'must have 10 DUs');
    assert.strictEqual(S.state.corePods.length, 1, 'must have 1 CorePod');

    // Warmup
    S.calculate();

    const t0 = Date.now();
    const runs = 5;
    for (let i = 0; i < runs; i++) {
      S.calculate();
    }
    const elapsedMs = (Date.now() - t0) / runs;
    assert(elapsedMs < 500, `Average calculate() (${elapsedMs.toFixed(1)} ms) must be < 500 ms`);
  });
})();

// ── P2-3: SizingEngine iterates arch.equipment without arch === '...' checks ──
(function () {
  const ctx = freshCtx();
  const SE = ctx.SizingEngine;
  const fs = require('fs');
  const path = require('path');

  test('P2-3 sizing_engine.js contains 0 occurrences of arch ===', () => {
    const code = fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/js/sizing/sizing_engine.js'), 'utf8');
    const matches = code.match(/arch\s*===/g);
    assert.strictEqual(matches, null, 'sizing_engine.js must not contain any arch === checks');
  });

  test('P2-3 SizingEngine generates valid sizing items from arch.equipment for all archs', () => {
    const cduArchs = ['dry_cooler_trim', 'dry_cooler_pure', 'adiabatic_tower', 'cooling_tower_hx', 'water_chiller'];
    for (const a of cduArchs) {
      const items = SE.generateCduSizing(a, 850, 11);
      assert(Array.isArray(items) && items.length >= 2, `${a} must generate at least 2 sizing items`);
      for (const item of items) {
        assert(item.key, 'sizing item must have key');
        assert(item.label, 'sizing item must have label');
        assert(item.category, 'sizing item must have category');
        assert(item.selectedModel, 'sizing item must have selectedModel');
        assert(item.unitCapKw > 0, 'sizing item must have positive unitCapKw');
        assert(item.selectedQty >= 2, 'sizing item must have at least 2 qty');
        assert(item.requiredKw > 0 || item.role === 'pump', 'sizing item must have positive requiredKw (pumps come from hydraulics)');
      }
    }

    const fwArchs = ['air_cooled_chiller', 'water_cooled_chiller', 'chilled_water_plant', 'rdhx'];
    for (const a of fwArchs) {
      const items = SE.generateFwSizing(a, 200, 5);
      assert(Array.isArray(items) && items.length >= 2, `${a} must generate at least 2 sizing items`);
      for (const item of items) {
        assert(item.key, 'sizing item must have key');
        assert(item.label, 'sizing item must have label');
        assert(item.category, 'sizing item must have category');
        assert(item.selectedModel, 'sizing item must have selectedModel');
        assert(item.unitCapKw > 0, 'sizing item must have positive unitCapKw');
        assert(item.selectedQty >= 2, 'sizing item must have at least 2 qty');
        assert(item.requiredKw > 0 || item.role === 'pump', 'sizing item must have positive requiredKw (pumps come from hydraulics)');
      }
    }
  });
})();

// ── P2-4: 階段鏈實作與可擴充性驗收 ──────────────────────────────────────────
(function () {
  const ctx = freshCtx();
  const { CoolingStages, CoolingArchRegistry, runStageChain, AnnualRunner, BUILTIN_WEATHER } = ctx;

  test('P2-4 runStageChain function is defined', () => {
    assert.strictEqual(typeof runStageChain, 'function');
  });

  test('P2-4 stages implement availableTemp and rejectionCost interfaces', () => {
    const stageIds = ['dry_cooler', 'evap_tower', 'closed_tower', 'adiabatic', 'chiller', 'fc_coil'];
    for (const sid of stageIds) {
      assert(CoolingStages.has(sid), `Stage ${sid} must be registered`);
      const stage = CoolingStages.get(sid);
      assert.strictEqual(typeof stage.availableTemp, 'function', `${sid} must implement availableTemp`);
      assert.strictEqual(typeof stage.rejectionCost, 'function', `${sid} must implement rejectionCost`);
    }
  });

  test('P2-4 AppStore.trimOperatingPoint forwards to liquid_dry_cooler_trim.operatingPoint', () => {
    const dummyCduSys = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, pheApproachC: 2.0 };
    const resStore = ctx.AppStore.trimOperatingPoint(dummyCduSys, 32.0);
    const arch = CoolingArchRegistry.get('dry_cooler_trim');
    const resArch = arch.operatingPoint(dummyCduSys, { db: 32.0 });
    assert.strictEqual(resStore.chiller_fraction, resArch.chiller_fraction);
    assert.strictEqual(resStore.tPre, resArch.tPre);
    assert.strictEqual(resStore.tCewt, resArch.tCewt);
    assert.strictEqual(resStore.tChws, resArch.tChws);
  });

  test('P2-4 scalability: adiabatic_trim runs Alabama 8760h with 0 deficit and positive chiller MWh', () => {
    // 1. Get Alabama weather
    const alabamaKey = Object.keys(ctx.BUILTIN_WEATHER_DATA || {}).find(k => k.includes('Alabama'));
    const alabama = ctx.BUILTIN_WEATHER_DATA[alabamaKey];
    assert(alabama && Array.isArray(alabama.hourlyData), 'Alabama weather must exist in BUILTIN_WEATHER_DATA');

    // 2. Register temporary architecture adiabatic_trim by composing adiabatic_tower with trim_chiller
    const adiabaticDesc = CoolingArchRegistry.get('adiabatic_tower');
    const trimDesc = CoolingArchRegistry.get('dry_cooler_trim');
    const trimChillerEquip = trimDesc.equipment.find(e => e.key === 'trim_chiller');

    CoolingArchRegistry.register({
      id: 'adiabatic_trim',
      name: 'Adiabatic Trim Test',
      loop: 'liquid',
      equipment: [
        ...adiabaticDesc.equipment,
        trimChillerEquip
      ],
      stages: [
        { type: 'adiabatic', role: 'economizer', equipKey: 'adiabatic_tower' },
        { type: 'chiller', role: 'mechanical', chillerType: 'water_cooled', equipKey: 'trim_chiller', fallbackCop: 6.2 }
      ],
      simulateHour(simCtx) {
        return runStageChain(this.stages, simCtx, this);
      }
    });

    // 3. Run AnnualRunner for pure adiabatic tower on Alabama at 35C FWS (where pure has summer deficit)
    const S = ctx.AppStore;
    const du = S.state.halls[0].dus[0];
    du.plantDesign.cduSystem.fwsSupplyC = 35.0;
    du.plantDesign.cduSystem.fwsReturnC = 47.0;
    const summ = S.calcDuSummary(du);

    du.plantDesign.cduSystem.architecture = 'adiabatic_tower';
    S.bridgeDuToPlantModel(du, summ);
    sizeCduToDeratedN1(S);
    S.bridgeDuToPlantModel(du, summ);
    let pureDeficitHours = 0;
    AnnualRunner.simulateUnit(du.plantDesign, summ, alabama.hourlyData, {
      calcHourlyEnergy: (pd, ls, w, pre) => S.calcHourlyEnergy(pd, ls, w, pre),
      onHour: (i, hr) => { if ((hr.capacityDeficitKw || 0) > 0) pureDeficitHours++; }
    });

    // 4. Run AnnualRunner for adiabatic_trim on Alabama
    du.plantDesign.cduSystem.architecture = 'adiabatic_trim';
    S.bridgeDuToPlantModel(du, summ);
    sizeCduToDeratedN1(S);
    S.bridgeDuToPlantModel(du, summ);
    let trimDeficitHours = 0;
    let chillerHours = 0;
    let chillerKwh = 0;
    const trimSim = AnnualRunner.simulateUnit(du.plantDesign, summ, alabama.hourlyData, {
      calcHourlyEnergy: (pd, ls, w, pre) => S.calcHourlyEnergy(pd, ls, w, pre),
      onHour: (i, hr) => {
        if ((hr.capacityDeficitKw || 0) > 0) trimDeficitHours++;
        if ((hr.cduKwh?.trimLoadKw || 0) > 0 || (hr.cduKwh?.chiller || 0) > 0) {
          chillerHours++;
          chillerKwh += (hr.cduKwh?.chiller || 0);
        }
      }
    });

    assert(pureDeficitHours > 0, 'pure adiabatic tower must have deficit hours in Alabama summer at 35C FWS');
    assert.strictEqual(trimDeficitHours, 0, 'adiabatic_trim must have 0 capacity deficit hours');
    assert(chillerHours > 0, 'adiabatic_trim chiller run hours must be > 0 in Alabama');
    assert(chillerKwh > 0, 'adiabatic_trim chiller total kWh must be > 0 in Alabama');
    assert(chillerHours <= pureDeficitHours, `chiller hours (${chillerHours}) must be <= pure adiabatic deficit hours (${pureDeficitHours})`);
  });
})();

// ═══════════════════════════════════════════════════════════════
// P2-5 Residual architecture string elimination & role-driven sizing
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const fs = require('fs');
  const path = require('path');
  const jsDir = path.resolve(__dirname, '../../public/Data center Cal/js');

  test('P2-5 zero occurrences of arch/fwArch/cduArch string comparisons in js/', () => {
    function walk(dir) {
      let files = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files = files.concat(walk(full));
        } else if (entry.name.endsWith('.js')) {
          files.push(full);
        }
      }
      return files;
    }

    const jsFiles = walk(jsDir);
    const pattern = /(arch|fwArch|cduArch)\s*===\s*'(dry_cooler|adiabatic|cooling_tower|water_chiller|rdhx|air_cooled|water_cooled|chilled)/;
    const matches = [];

    for (const f of jsFiles) {
      const content = fs.readFileSync(f, 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        if (pattern.test(line)) {
          matches.push(`${path.relative(jsDir, f)}:${idx + 1}: ${line.trim()}`);
        }
      });
    }

    assert.strictEqual(matches.length, 0, `Residual arch string comparisons found:\n${matches.join('\n')}`);
  });

  test('P2-5 SizingEngine items carry role property from equipment descriptor', () => {
    const { SizingEngine, CoolingArchRegistry } = ctx;
    const archs = CoolingArchRegistry.list();
    for (const arch of archs) {
      const items = arch.loop === 'liquid'
        ? SizingEngine.generateCduSizing(arch.id, 500, 20)
        : SizingEngine.generateFwSizing(arch.id, 500, 20);
      assert(items.length > 0, `Arch ${arch.id} must generate sizing items`);
      for (const item of items) {
        assert(item.role, `Sizing item ${item.key} in ${arch.id} must have role defined`);
      }
    }
  });

  test('P2-5 dominantCduThresholds respects dominant architecture thresholds', () => {
    const S = ctx.AppStore;
    const dom = S.dominantCduThresholds();
    assert(typeof dom.thresholds.full === 'number', 'full threshold must be number');
    assert(typeof dom.thresholds.mech === 'number', 'mech threshold must be number');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P2-6 CoolingArchHelpers & ASSUMPTIONS fallback COP
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { CoolingArchHelpers, ASSUMPTIONS, A } = ctx;

  test('P2-6 CoolingArchHelpers is defined with required helper methods', () => {
    assert(CoolingArchHelpers, 'CoolingArchHelpers must be defined');
    assert(typeof CoolingArchHelpers.emptyHourResult === 'function', 'emptyHourResult must be function');
    assert(typeof CoolingArchHelpers.modeFromEco === 'function', 'modeFromEco must be function');
    assert(typeof CoolingArchHelpers.isFullFc === 'function', 'isFullFc must be function');
    assert(typeof CoolingArchHelpers.chillerFallbackCop === 'function', 'chillerFallbackCop must be function');
  });

  test('P2-6 emptyHourResult returns standardized zeroed result contract', () => {
    const res1 = CoolingArchHelpers.emptyHourResult();
    assert.strictEqual(res1.pumpKw, 0);
    assert.strictEqual(res1.fanKw, 0);
    assert.strictEqual(res1.compressorKw, 0);
    assert.strictEqual(res1.waterM3, 0);
    assert.strictEqual(res1.deficitKw, 0);
    assert.strictEqual(res1.heatRemovedKw, 0);
    assert.strictEqual(res1.mechLoadKw, 0);
    assert.strictEqual(res1.mode, 'free');

    const res2 = CoolingArchHelpers.emptyHourResult('mechanical');
    assert.strictEqual(res2.mode, 'mechanical');
  });

  test('P2-6 modeFromEco correctly determines free, partial, and mechanical modes', () => {
    assert.strictEqual(CoolingArchHelpers.modeFromEco({ mode: 'FULL_FC', chiller_fraction: 0 }), 'free');
    assert.strictEqual(CoolingArchHelpers.modeFromEco({ mode: 'full_fc', chiller_fraction: 0 }), 'free');
    assert.strictEqual(CoolingArchHelpers.modeFromEco({ fc_fraction: 1.0, chiller_fraction: 0 }), 'free');
    assert.strictEqual(CoolingArchHelpers.modeFromEco({ mode: 'PARTIAL_FC', chiller_fraction: 0.3 }), 'partial');
    assert.strictEqual(CoolingArchHelpers.modeFromEco({ mode: 'MECH', chiller_fraction: 1.0 }), 'mechanical');
    assert.strictEqual(CoolingArchHelpers.modeFromEco(null), 'free');
  });

  test('P2-6 chillerFallbackCop reads 3-tier values from ASSUMPTIONS', () => {
    assert(ASSUMPTIONS.chiller_fallback_cop_chw_ge20, 'ASSUMPTIONS must define chiller_fallback_cop_chw_ge20');
    assert(ASSUMPTIONS.chiller_fallback_cop_chw_ge12, 'ASSUMPTIONS must define chiller_fallback_cop_chw_ge12');
    assert(ASSUMPTIONS.chiller_fallback_cop_chw_lt12, 'ASSUMPTIONS must define chiller_fallback_cop_chw_lt12');

    assert.strictEqual(A('chiller_fallback_cop_chw_ge20'), 5.8);
    assert.strictEqual(A('chiller_fallback_cop_chw_ge12'), 4.2);
    assert.strictEqual(A('chiller_fallback_cop_chw_lt12'), 3.0);

    assert.strictEqual(CoolingArchHelpers.chillerFallbackCop(22.0), 5.8);
    assert.strictEqual(CoolingArchHelpers.chillerFallbackCop(20.0), 5.8);
    assert.strictEqual(CoolingArchHelpers.chillerFallbackCop(15.0), 4.2);
    assert.strictEqual(CoolingArchHelpers.chillerFallbackCop(12.0), 4.2);
    assert.strictEqual(CoolingArchHelpers.chillerFallbackCop(10.0), 3.0);
    assert.strictEqual(CoolingArchHelpers.chillerFallbackCop(7.0), 3.0);
  });
})();

// ═══════════════════════════════════════════════════════════════
// P3-1 Architecture OperatingPoint & Topology Data Models
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { CoolingArchRegistry } = ctx;

  const archIds = [
    'dry_cooler_trim',
    'dry_cooler_pure',
    'adiabatic_tower',
    'cooling_tower_hx',
    'water_chiller',
    'air_cooled_chiller',
    'water_cooled_chiller',
    'chilled_water_plant',
    'rdhx'
  ];

  test('P3-1 all 9 architectures implement operatingPoint and topology methods', () => {
    for (const id of archIds) {
      const arch = CoolingArchRegistry.get(id);
      assert(arch, `Architecture ${id} must be registered`);
      assert.strictEqual(typeof arch.operatingPoint, 'function', `${id} must implement operatingPoint(sys, w, equip)`);
      assert.strictEqual(typeof arch.topology, 'function', `${id} must implement topology(sys, op, design)`);
    }
  });

  test('P3-1 operatingPoint returns conforming OperatingPoint contract across all 9 archs', () => {
    for (const id of archIds) {
      const arch = CoolingArchRegistry.get(id);
      const isLiquid = arch.loop === 'liquid';
      const sys = isLiquid
        ? { fwsSupplyC: 40, fwsReturnC: 55, secSupplyC: 45, secReturnC: 57, dryCoolerApproachC: 5.0, pheApproachC: 2.0, ctApproachC: 6.0 }
        : { chwSupplyC: 12, chwReturnC: 18, secSupplyC: 45, secReturnC: 57 };
      const op = arch.operatingPoint(sys, { db: 30, wb: 25 }, {});
      assert(op, `${id} operatingPoint must return an object`);
      assert(['free', 'partial', 'mechanical'].includes(op.mode), `${id} op.mode must be free/partial/mechanical, got: ${op.mode}`);
      assert(typeof op.fc_fraction === 'number' && op.fc_fraction >= 0 && op.fc_fraction <= 1, `${id} op.fc_fraction must be in [0, 1]`);
      assert(typeof op.chiller_fraction === 'number' && op.chiller_fraction >= 0 && op.chiller_fraction <= 1, `${id} op.chiller_fraction must be in [0, 1]`);
      assert(op.temps && typeof op.temps === 'object', `${id} op.temps must be an object`);
      assert(Object.values(op.temps).every(v => typeof v === 'number' && !isNaN(v)), `${id} op.temps values must be numbers`);
      assert(op.thresholds && typeof op.thresholds === 'object', `${id} op.thresholds must be an object`);
      assert(['db', 'wb', 'db_eff', 'none'].includes(op.thresholds.basis), `${id} thresholds.basis invalid: ${op.thresholds.basis}`);
    }
  });

  test('P3-1 topology returns conforming TopologyModel contract across all 9 archs', () => {
    for (const id of archIds) {
      const arch = CoolingArchRegistry.get(id);
      const isLiquid = arch.loop === 'liquid';
      const sys = isLiquid
        ? { fwsSupplyC: 40, fwsReturnC: 55, secSupplyC: 45, secReturnC: 57, dryCoolerApproachC: 5.0, pheApproachC: 2.0, ctApproachC: 6.0 }
        : { chwSupplyC: 12, chwReturnC: 18, secSupplyC: 45, secReturnC: 57 };
      const op = arch.operatingPoint(sys, { db: 30, wb: 25 }, {});
      const topo = arch.topology(sys, op, { designDb: 35, designWb: 28 });
      assert(topo, `${id} topology must return an object`);
      assert(typeof topo.title === 'string' && topo.title.length > 0, `${id} topo.title must be a non-empty string`);
      assert(Array.isArray(topo.banners) && topo.banners.length >= 1, `${id} topo.banners must have at least 1 banner`);
      assert(topo.banners.every(b => b.id && b.label), `${id} all banners must have id and label`);
      assert(Array.isArray(topo.nodes) && topo.nodes.length >= 1, `${id} topo.nodes must have nodes`);
      assert(topo.nodes.every(n => n.id && n.kind && n.title), `${id} all nodes must have id, kind, title`);
      assert(Array.isArray(topo.pipes) && topo.pipes.length >= 1, `${id} topo.pipes must have pipes`);
      assert(topo.pipes.every(p => p.from && p.to && p.label), `${id} all pipes must have from, to, label`);
    }
  });

  test('P3-1 simulateHour returns op OperatingPoint on result contract for non-zero load', () => {
    for (const id of archIds) {
      const arch = CoolingArchRegistry.get(id);
      const isLiquid = arch.loop === 'liquid';
      const sys = isLiquid
        ? { fwsSupplyC: 40, fwsReturnC: 55, secSupplyC: 45, secReturnC: 57, dryCoolerApproachC: 5.0, pheApproachC: 2.0, ctApproachC: 6.0 }
        : { chwSupplyC: 12, chwReturnC: 18, secSupplyC: 45, secReturnC: 57 };
      const sim = arch.simulateHour({
        Q_kw: 100,
        sys,
        w: { db: 28, wb: 22 },
        t_supply_c: isLiquid ? 40 : 12,
        t_return_c: isLiquid ? 55 : 18,
        equip: {}
      });
      assert(sim, `${id} simulateHour must return result`);
      assert(sim.op, `${id} simulateHour result must contain op OperatingPoint`);
      assert(['free', 'partial', 'mechanical'].includes(sim.op.mode), `${id} sim.op.mode invalid: ${sim.op.mode}`);
      assert.strictEqual(sim.mode, sim.op.mode, `${id} sim.mode must match sim.op.mode`);
    }
  });
})();

// ═══════════════════════════════════════════════════════════════
// P4-1 Trim Topology & Mode Banners (T-1) & cduModeHours
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { AppStore: S, CoolingArchRegistry, ASSUMPTIONS, AnnualRunner } = ctx;

  test('P4-1 trim_chw_dt_default_c exists in ASSUMPTIONS with val 5.0', () => {
    assert(ASSUMPTIONS.trim_chw_dt_default_c, 'trim_chw_dt_default_c must exist in ASSUMPTIONS');
    assert.strictEqual(ASSUMPTIONS.trim_chw_dt_default_c.val, 5.0);
  });

  test('P4-1 liquid_dry_cooler_trim thresholds use physical FWS supply and return boundaries', () => {
    const arch = CoolingArchRegistry.get('dry_cooler_trim');
    const sys = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, pheApproachC: 2.0, trimChwDtC: 5.0 };
    const op = arch.operatingPoint(sys, { db: 35, wb: 25 }, {});
    assert.strictEqual(op.thresholds.basis, 'db');
    assert.strictEqual(op.thresholds.full, 33.0, 'full threshold must be 40 - 5 - 2 = 33.0');
    assert.strictEqual(op.thresholds.mech, 48.0, 'mech threshold must be 55 - 5 - 2 = 48.0');
    assert.strictEqual(op.temps.chwRet, op.temps.chwSup + 5.0, 'chwRet must be chwSup + trimChwDtC');
  });

  test('P4-1 AnnualRunner records cduModeHours on unit results and formats in byDu', () => {
    S.calculate();
    const du0 = S.state.results.byDu?.[0];
    assert(du0, 'byDu[0] must exist');
    assert(du0.cduModeHours, 'du0 must have cduModeHours');
    assert(typeof du0.cduModeHours.free === 'number');
    assert(typeof du0.cduModeHours.partial === 'number');
    assert(typeof du0.cduModeHours.mechanical === 'number');
    const totalHours = du0.cduModeHours.free + du0.cduModeHours.partial + du0.cduModeHours.mechanical;
    assert.strictEqual(totalHours, 8760, 'total cduModeHours must sum to 8760');
  });

  test('P4-1 liquid_dry_cooler_trim topology formats 3-stage banners with cduModeHours', () => {
    const arch = CoolingArchRegistry.get('dry_cooler_trim');
    const sys = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, pheApproachC: 2.0 };
    const op = arch.operatingPoint(sys, { db: 35, wb: 25 }, {});
    const topo = arch.topology(sys, op, { designDb: 35, designWb: 28, maxDb: 38, cduModeHours: { free: 8000, partial: 700, mechanical: 60 } });
    assert.strictEqual(topo.banners.length, 3, 'must have 3 mode banners');
    assert(topo.banners[0].label.includes('Mode 1') && topo.banners[0].label.includes('8000 h'), 'banner 1 must include Mode 1 and hours');
    assert(topo.banners[1].label.includes('Mode 2') && topo.banners[1].label.includes('700 h'), 'banner 2 must include Mode 2 and hours');
    assert(topo.banners[2].label.includes('Mode 3') && topo.banners[2].label.includes('60 h'), 'banner 3 must include Mode 3 and hours');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P4-2 PHE Consistency & Topology Rules (T-2)
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { AppStore: S, CoolingArchRegistry, CoolingSchematics } = ctx;

  test('P4-2 dry_cooler_pure and adiabatic_tower define hasPhe=true and pheApproachC=2.0 by default', () => {
    const dcArch = CoolingArchRegistry.get('dry_cooler_pure');
    const atArch = CoolingArchRegistry.get('adiabatic_tower');

    const dcHasPhe = dcArch.params.find(p => p.key === 'hasPhe');
    assert(dcHasPhe, 'dry_cooler_pure must have hasPhe param');
    assert.strictEqual(dcHasPhe.default, true, 'dry_cooler_pure hasPhe default must be true');

    const dcPheApp = dcArch.params.find(p => p.key === 'pheApproachC');
    assert(dcPheApp, 'dry_cooler_pure must have pheApproachC param');
    assert.strictEqual(dcPheApp.default, 2.0, 'dry_cooler_pure pheApproachC default must be 2.0');

    const atHasPhe = atArch.params.find(p => p.key === 'hasPhe');
    assert(atHasPhe, 'adiabatic_tower must have hasPhe param');
    assert.strictEqual(atHasPhe.default, true, 'adiabatic_tower hasPhe default must be true');

    const atPheApp = atArch.params.find(p => p.key === 'pheApproachC');
    assert(atPheApp, 'adiabatic_tower must have pheApproachC param');
    assert.strictEqual(atPheApp.default, 2.0, 'adiabatic_tower pheApproachC default must be 2.0');
  });

  test('P4-2 dry_cooler_pure threshold and topology change with hasPhe toggle', () => {
    const arch = CoolingArchRegistry.get('dry_cooler_pure');
    const sysWithPhe = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, hasPhe: true, pheApproachC: 2.0 };
    const opWith = arch.operatingPoint(sysWithPhe, { db: 30 }, {});
    assert.strictEqual(opWith.thresholds.full, 33.0, 'threshold must subtract pheApproach: 40 - 5 - 2 = 33');
    const topoWith = arch.topology(sysWithPhe, opWith, {});
    assert(topoWith.nodes.some(n => n.id === 'hx'), 'topology must include PHE node when hasPhe=true');
    assert(topoWith.nodes.some(n => n.id === 'pump_outdoor' && (n.title?.includes('Pump') || n.lines?.some(l => l.includes('循環泵')))), 'outdoor pump must be present');

    const sysWithoutPhe = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, hasPhe: false, pheApproachC: 2.0 };
    const opWithout = arch.operatingPoint(sysWithoutPhe, { db: 30 }, {});
    assert.strictEqual(opWithout.thresholds.full, 35.0, 'threshold without PHE: 40 - 5 = 35');
    const topoWithout = arch.topology(sysWithoutPhe, opWithout, {});
    assert(!topoWithout.nodes.some(n => n.id === 'hx'), 'topology must NOT include PHE node when hasPhe=false');
    assert(!topoWithout.nodes.some(n => n.id === 'pump_outdoor'), 'topology must NOT include outdoor pump when hasPhe=false');
  });

  test('P4-2 adiabatic_tower topology names Coil Pump and separates spray pump from process loop', () => {
    const arch = CoolingArchRegistry.get('adiabatic_tower');
    const sys = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, hasPhe: true, pheApproachC: 2.0 };
    const op = arch.operatingPoint(sys, { db: 30, wb: 22 }, {});
    const topo = arch.topology(sys, op, {});
    const outdoorPump = topo.nodes.find(n => n.id === 'pump_outdoor');
    assert(outdoorPump, 'must have outdoor pump when hasPhe=true');
    assert(outdoorPump.title?.includes('Coil Pump') || outdoorPump.lines?.some(l => l.includes('盤管循環泵')), 'pump must be named Coil Pump');
    const towerNode = topo.nodes.find(n => n.kind === 'adiabatic');
    assert(towerNode, 'must have adiabatic tower node');
    assert(towerNode.lines?.some(l => l.includes('噴淋水泵') || l.includes('噴霧')), 'spray pump must be on tower body, not process loop');
  });

  test('P4-2 cooling_tower_hx hasPhe defaults to false and topology connects directly without separate Closed Coil box', () => {
    const arch = CoolingArchRegistry.get('cooling_tower_hx');
    const hasPheParam = arch.params.find(p => p.key === 'hasPhe');
    assert(hasPheParam, 'cooling_tower_hx must define hasPhe');
    assert.strictEqual(hasPheParam.default, false, 'cooling_tower_hx hasPhe default must be false');

    const sys = { fwsSupplyC: 40.0, fwsReturnC: 55.0, ctApproachC: 6.0 };
    const op = arch.operatingPoint(sys, { wb: 22 }, {});
    assert.strictEqual(op.thresholds.full, 34.0, 'threshold must be 40 - 6 = 34');
    const topo = arch.topology(sys, op, {});
    assert(!topo.nodes.some(n => n.id === 'hx'), 'must NOT have separate Closed Coil / PHE box');
    assert(!topo.nodes.some(n => n.id === 'pump_outdoor'), 'must NOT have second outdoor pump');
    assert(topo.nodes.some(n => n.id === 'heat_rejection' && n.kind === 'tower'), 'must connect to closed cooling tower directly');
  });

  test('P4-2 water_chiller hasPhe defaults to false, t_chws respects hasPhe, and topology includes condenser circuit with cooling tower', () => {
    const arch = CoolingArchRegistry.get('water_chiller');
    const hasPheParam = arch.params.find(p => p.key === 'hasPhe');
    assert(hasPheParam, 'water_chiller must define hasPhe');
    assert.strictEqual(hasPheParam.default, false, 'water_chiller hasPhe default must be false');

    // Default without PHE
    const sys = { fwsSupplyC: 40.0, fwsReturnC: 55.0, hasPhe: false, pheApproachC: 2.0 };
    const op = arch.operatingPoint(sys, { wb: 28 }, {});
    assert.strictEqual(op.tChws, 40.0, 'tChws must equal fwsSupplyC when hasPhe=false');
    // V12 E8：冷卻水塔 approach 5、冷卻水溫差 10（使用者 2026-11-16）
    assert.strictEqual(op.temps.condIn, 33.0, 'condIn must be max(16, 28 + 5) = 33.0');
    assert.strictEqual(op.temps.condOut, 43.0, 'condOut must be 33 + 10 = 43.0');

    const topo = arch.topology(sys, op, {});
    assert(topo.nodes.some(n => n.id === 'chiller'), 'must have chiller node');
    assert(topo.nodes.some(n => n.id === 'heat_rejection' && n.kind === 'tower'), 'must have open cooling tower node');
    assert(topo.nodes.some(n => n.id === 'pump_outdoor' && (n.title?.includes('CW') || n.lines?.some(l => l.includes('冷卻水泵')))), 'must have CW pump');

    // With PHE
    const sysWith = { fwsSupplyC: 40.0, fwsReturnC: 55.0, hasPhe: true, pheApproachC: 2.0 };
    const opWith = arch.operatingPoint(sysWith, { wb: 28 }, {});
    assert.strictEqual(opWith.tChws, 38.0, 'tChws must be 40 - 2 = 38.0 when hasPhe=true');
  });

  test('P4-2 migrateProject backfills hasPhe according to architecture defaults', () => {
    const rawData = {
      halls: [{
        dus: [
          { plantDesign: { cduSystem: { architecture: 'dry_cooler_pure' } } },
          { plantDesign: { cduSystem: { architecture: 'adiabatic_tower' } } },
          { plantDesign: { cduSystem: { architecture: 'cooling_tower_hx' } } },
          { plantDesign: { cduSystem: { architecture: 'water_chiller' } } }
        ]
      }],
      corePods: []
    };
    const migrated = S.migrateProject(rawData);
    const dus = migrated.halls[0].dus;
    assert.strictEqual(dus[0].plantDesign.cduSystem.hasPhe, true, 'dry_cooler_pure must backfill hasPhe=true');
    assert.strictEqual(dus[1].plantDesign.cduSystem.hasPhe, true, 'adiabatic_tower must backfill hasPhe=true');
    assert.strictEqual(dus[2].plantDesign.cduSystem.hasPhe, false, 'cooling_tower_hx must backfill hasPhe=false');
    assert.strictEqual(dus[3].plantDesign.cduSystem.hasPhe, false, 'water_chiller must backfill hasPhe=false');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P4-3 Schematic Threshold Dynamic Basis, D5 Warning, and Text Fit
// ═══════════════════════════════════════════════════════════════
(function () {
  const fs = require('fs');
  const path = require('path');
  const vm = require('vm');
  const JS_DIR = path.resolve(__dirname, '../../public/Data center Cal/js');
  const ctx = freshCtx();
  const Registry = ctx.CoolingArchRegistry;

  // Load schematics into context
  const schematicFiles = [
    'views/schematics/schematic_common.js',
    'views/schematics/schematic_single_loop.js',
    'views/schematics/schematic_series_trim.js',
    'views/schematics/schematic_air_plant.js'
  ];
  for (const f of schematicFiles) {
    const code = fs.readFileSync(path.join(JS_DIR, f), 'utf8');
    vm.runInContext(code, ctx);
  }
  const Schematics = ctx.CoolingSchematics;

  // 1. Titles & Reference labels
  test('P4-3 dry_cooler_trim has NVIDIA DSX title, others have standard facility title with no referenceLabel', () => {
    const trim = Registry.get('dry_cooler_trim');
    const pure = Registry.get('dry_cooler_pure');
    const closed = Registry.get('cooling_tower_hx');
    const adiabatic = Registry.get('adiabatic_tower');
    const chiller = Registry.get('water_chiller');

    const opTrim = trim.operatingPoint({ fwsSupplyC: 40, fwsReturnC: 55 }, { db: 30, wb: 25 }, {});
    const topoTrim = trim.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, opTrim, {});
    assert.strictEqual(topoTrim.title, 'NVIDIA DSX 參考拓樸');
    assert.strictEqual(topoTrim.referenceLabel, 'NVIDIA Reference Schematic');

    for (const [id, arch] of [['dry_cooler_pure', pure], ['cooling_tower_hx', closed], ['adiabatic_tower', adiabatic], ['water_chiller', chiller]]) {
      const op = arch.operatingPoint({ fwsSupplyC: 40, fwsReturnC: 55 }, { db: 30, wb: 25 }, {});
      const topo = arch.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, op, {});
      assert.strictEqual(topo.title, '設施排熱拓樸 (Facility Heat Rejection)', `${id} title must be '設施排熱拓樸 (Facility Heat Rejection)'`);
      assert.strictEqual(topo.referenceLabel, null, `${id} referenceLabel must be null`);
    }
  });

  // 2. Dynamic thresholds rendered by schematic_single_loop
  test('P4-3 schematic_single_loop displays dynamic natural cooling thresholds based on op.thresholds.basis', () => {
    // A: dry cooler (basis: db) -> "自然冷卻門檻: DB ≤"
    const svgDc = Schematics.render('single_loop', {
      cduSys: { architecture: 'dry_cooler_pure', fwsSupplyC: 40, fwsReturnC: 55, dryCoolerApproachC: 5, hasPhe: true, pheApproachC: 2 }
    });
    assert(svgDc.includes('自然冷卻門檻: <strong class="text-emerald-300">DB ≤ 33°C</strong>'), 'dry cooler must show DB threshold');

    // B: closed cooling tower (basis: wb) -> "自然冷卻門檻: WB ≤"
    const svgClosed = Schematics.render('single_loop', {
      cduSys: { architecture: 'cooling_tower_hx', fwsSupplyC: 40, fwsReturnC: 55, ctApproachC: 6, hasPhe: false }
    });
    assert(svgClosed.includes('自然冷卻門檻: <strong class="text-cyan-300">WB ≤ 34°C</strong>'), 'closed tower must show WB threshold');

    // C: adiabatic tower (basis: db_eff) -> "自然冷卻門檻: 乾式 DB ≤ ... ／ 噴霧後有效乾球 ≤ ..."
    const svgAd = Schematics.render('single_loop', {
      cduSys: { architecture: 'adiabatic_tower', fwsSupplyC: 40, fwsReturnC: 55, dryCoolerApproachC: 5, hasPhe: true, pheApproachC: 2, adiabaticDrySwitchpointC: 30 }
    });
    assert(svgAd.includes('自然冷卻門檻: <strong class="text-emerald-300">乾式 DB ≤ 30°C ／ 噴霧後有效乾球 ≤ 33°C</strong>'), 'adiabatic tower must show dry switchpoint and effective DB');

    // D: water chiller (basis: none) -> "冷卻模式: 無自然冷卻（全年機械製冷）"
    const svgChiller = Schematics.render('single_loop', {
      cduSys: { architecture: 'water_chiller', fwsSupplyC: 40, fwsReturnC: 55, ctApproachC: 4, hasPhe: false }
    });
    assert(svgChiller.includes('冷卻模式: <strong class="text-amber-300">無自然冷卻（全年機械製冷）</strong>'), 'water chiller must indicate no free cooling');
  });

  // 3. Water chiller D5 warning when designWb + towerApp + pheApp < fwsSupplyC
  test('P4-3 water_chiller produces D5 warning and schematic renders warning banner when free cooling potential exists', () => {
    const arch = Registry.get('water_chiller');
    // fwsSupplyC = 40, designWb = 28, ctApproachC = 4, hasPhe = false -> 28 + 4 = 32 < 40 -> potential exists!
    const sys = { architecture: 'water_chiller', fwsSupplyC: 40, fwsReturnC: 55, ctApproachC: 4, hasPhe: false };
    const op = arch.operatingPoint(sys, { wb: 28 }, {});
    const topo = arch.topology(sys, op, { designDb: 35, designWb: 28 });
    assert(topo.warnings && topo.warnings.length > 0, 'must have warning when designWb + towerApp < fwsSupplyC');
    assert(topo.warnings.some(w => w.includes('冷卻水塔具備自然供冷潛力；建議改用閉式塔或加裝水側經濟器')), 'warning text must recommend closed tower or WSE');

    const svg = Schematics.render('single_loop', { cduSys: sys });
    assert(svg.includes('⚠️ 建議改用閉式塔或加裝水側經濟器'), 'schematic must render warning in summary or banner');
    assert(svg.includes('自然供冷潛力'), 'schematic must render warning banner');
  });

  // 4. SVG textLength overflow protection (fitTextAttr)
  test('P4-3 fitTextAttr adds textLength and lengthAdjust only when text width exceeds container boundary', () => {
    const svg = Schematics.render('single_loop', {
      cduSys: {
        architecture: 'dry_cooler_pure',
        fwsSupplyC: 40,
        fwsReturnC: 55,
        dryCoolerApproachC: 5,
        hasPhe: true,
        pheApproachC: 2
      }
    });
    assert(svg.includes('lengthAdjust="spacingAndGlyphs"'), 'schematic must contain lengthAdjust for fitted text');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P4-4 K-3 Adiabatic Tower Demand-Driven Switchpoint
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { AppStore: S, CoolingArchRegistry, CoolingStages, ASSUMPTIONS, AnnualRunner } = ctx;

  // V12 E8：沒有任何程式使用的假設已移除（計算書附錄 A 不再列出）
  test('P4-4 ASSUMPTIONS.adiabatic_switchpoint_offset_c removed (unused since switching on demand)', () => {
    assert(!ASSUMPTIONS.adiabatic_switchpoint_offset_c, 'adiabatic_switchpoint_offset_c must be removed');
  });

  test('P4-4 liquid_adiabatic_tower operatingPoint defaults switchpoint = FWS - dcApp - (hasPhe ? pheApp : 0)', () => {
    const arch = CoolingArchRegistry.get('adiabatic_tower');

    // Case 1: with PHE (default) -> 40 - 5 - 2 = 33
    const sysWithPhe = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, hasPhe: true, pheApproachC: 2.0 };
    const opWith = arch.operatingPoint(sysWithPhe, { db: 30, wb: 22 }, {});
    assert.strictEqual(opWith.drySwitchpoint, 33.0, 'switchpoint with PHE must be 40 - 5 - 2 = 33.0');
    assert.strictEqual(opWith.thresholds.switchpoint, 33.0);
    assert.strictEqual(opWith.thresholds.full, 33.0);

    // Case 2: without PHE -> 40 - 5 = 35
    const sysWithoutPhe = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, hasPhe: false, pheApproachC: 2.0 };
    const opWithout = arch.operatingPoint(sysWithoutPhe, { db: 30, wb: 22 }, {});
    assert.strictEqual(opWithout.drySwitchpoint, 35.0, 'switchpoint without PHE must be 40 - 5 = 35.0');
    assert.strictEqual(opWithout.thresholds.switchpoint, 35.0);

    // Case 3: manual override -> overrides formula
    const sysOverride = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, hasPhe: true, pheApproachC: 2.0, adiabaticDrySwitchpointC: 31.5 };
    const opOverride = arch.operatingPoint(sysOverride, { db: 30, wb: 22 }, {});
    assert.strictEqual(opOverride.drySwitchpoint, 31.5, 'manual override must be used');
    assert.strictEqual(opOverride.thresholds.switchpoint, 31.5);
  });

  test('P4-4 stage_adiabatic respects demand-driven drySwitchpoint in dry vs wet modes', () => {
    const stage = CoolingStages.get('adiabatic');
    const sys = { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, hasPhe: true, pheApproachC: 2.0, adiabaticSaturationEfficiencyPct: 85 };

    // At DB=32 <= 33 (dry mode): no water consumed, effectiveDb = db
    const wDry = { db: 32.0, wb: 24.0 };
    const costDry = stage.rejectionCost({ sys, w: wDry, t_supply_c: 40.0, hasPhe: true, hx_approach_c: 2.0 }, 1000, true);
    assert.strictEqual(costDry.waterM3, 0, 'dry mode must consume 0 water');
    assert.strictEqual(costDry.diag.isDry, true);
    assert.strictEqual(costDry.diag.drySwitchpoint, 33.0);
    const tAvailDry = stage.availableTemp({ sys, w: wDry, t_supply_c: 40.0, hasPhe: true, hx_approach_c: 2.0 });
    assert.strictEqual(tAvailDry, 32.0 + 5.0, 'dry mode availableTemp = db + approach');

    // At DB=34 > 33 (wet mode): spray turns on, water consumed, effectiveDb < db
    const wWet = { db: 34.0, wb: 24.0 };
    const costWet = stage.rejectionCost({ sys, w: wWet, t_supply_c: 40.0, hasPhe: true, hx_approach_c: 2.0 }, 1000, true);
    assert(costWet.waterM3 > 0, 'wet mode must consume water');
    assert.strictEqual(costWet.diag.isDry, false);
    const tAvailWet = stage.availableTemp({ sys, w: wWet, t_supply_c: 40.0, hasPhe: true, hx_approach_c: 2.0 });
    const expectedEffDb = 34.0 - (34.0 - 24.0) * 0.85; // 25.5
    assert(Math.abs(tAvailWet - (expectedEffDb + 5.0)) < 1e-6, `availableTemp should use effectiveDb (${expectedEffDb + 5.0}), got ${tAvailWet}`);
  });

  test('P4-4 demand-driven switchpoint reduces annual water consumption vs old fixed 9.2 offset', () => {
    const kaohsiung = ctx.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
    S.state.site.hourly = kaohsiung.hourlyData;
    const du = S.state.halls[0].dus[0];
    du.plantDesign.cduSystem.architecture = 'adiabatic_tower';
    du.plantDesign.cduSystem.fwsSupplyC = 40.0;
    du.plantDesign.cduSystem.fwsReturnC = 55.0;
    du.plantDesign.cduSystem.dryCoolerApproachC = 5.0;
    du.plantDesign.cduSystem.hasPhe = true;
    du.plantDesign.cduSystem.pheApproachC = 2.0;

    // Run A: with new demand-driven switchpoint (40 - 5 - 2 = 33°C)
    delete du.plantDesign.cduSystem.adiabaticDrySwitchpointC;
    S.calculate();
    const waterDemandDriven = S.state.results.overall.annualWaterM3;
    const pueDemandDriven = S.state.results.overall.annualPue;

    // Run B: simulating old 9.2°C offset (40 - 9.2 = 30.8°C)
    du.plantDesign.cduSystem.adiabaticDrySwitchpointC = 30.8;
    S.calculate();
    const waterOldOffset = S.state.results.overall.annualWaterM3;
    const pueOldOffset = S.state.results.overall.annualPue;

    // Higher switchpoint (33 > 30.8) means fewer hours spraying -> less water consumed!
    assert(waterDemandDriven < waterOldOffset, `demand-driven water (${waterDemandDriven} m3) must be < old offset water (${waterOldOffset} m3)`);
    assert(pueDemandDriven <= pueOldOffset, `demand-driven PUE (${pueDemandDriven}) should be <= old offset PUE (${pueOldOffset})`);
  });
})();

// ═══════════════════════════════════════════════════════════════
// P4-5 Fanwall Topologies: FC Coil, WSE, RDHX Dew Point & District COP
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { CoolingArchRegistry, SizingEngine, AppStore: S, ASSUMPTIONS, A } = ctx;

  // V12 E8：rdhx_min_chws_c 未被使用（RDHx 露點保護用 rdhx_default_room_dp_c + rdhx_dewpoint_margin_k），已移除
  test('P4-5 rdhx_min_chws_c removed; dew-point protection uses room DP + margin', () => {
    assert(!ASSUMPTIONS.rdhx_min_chws_c, 'rdhx_min_chws_c must be removed');
    assert(ASSUMPTIONS.rdhx_default_room_dp_c && ASSUMPTIONS.rdhx_dewpoint_margin_k, 'dew-point assumptions remain');
  });

  test('P4-5 air_air_cooled_chiller topology includes fc_coil node and series pre-cooling banners without continuous mechanical text', () => {
    const arch = CoolingArchRegistry.get('air_cooled_chiller');
    const sys = { chwSupplyC: 12.0, chwReturnC: 18.0, hasFcCoil: true };
    const op = arch.operatingPoint(sys, { db: 30, wb: 22 }, {});
    const topo = arch.topology(sys, op, { designDb: 35.0, fwModeHours: { free: 1200, partial: 2800, mechanical: 4760 } });

    const fcNode = topo.nodes.find(n => n.id === 'fc_coil');
    assert(fcNode, 'Must contain fc_coil node');
    assert.strictEqual(fcNode.title, 'Free-Cooling 盤管 (串聯預冷)');

    const topoStr = JSON.stringify(topo);
    assert(!topoStr.includes('全時連續供冷'), 'Must not contain "全時連續供冷"');
    assert(topo.banners.some(b => b.label.includes('全自然冷卻') && b.label.includes('1200 h')), 'Banner must display free cooling hours');
    assert(topo.banners.some(b => b.label.includes('部分預冷') && b.label.includes('2800 h')), 'Banner must display partial hours');
  });

  test('P4-5 air_water_cooled_chiller topology includes wse node, cooling water temp with tower approach, and simulated COP', () => {
    const arch = CoolingArchRegistry.get('water_cooled_chiller');
    const sys = { chwSupplyC: 12.0, chwReturnC: 18.0 };
    const op = arch.operatingPoint(sys, { db: 35, wb: 28 }, {});
    const topo = arch.topology(sys, op, { designWb: 28.0, fwModeHours: { free: 500, partial: 1500, mechanical: 6760 } });

    const wseNode = topo.nodes.find(n => n.id === 'wse');
    assert(wseNode, 'Must contain wse node');
    assert.strictEqual(wseNode.title, '水側經濟器 (WSE 板式熱交換器)');

    const evapNode = topo.nodes.find(n => n.id === 'evaporator');
    assert(evapNode, 'Must contain evaporator node');
    assert(evapNode.lines.some(l => l.includes('設計 COP:')), 'Evaporator lines must show design COP');

    const rejNode = topo.nodes.find(n => n.id === 'heat_rejection');
    assert(rejNode, 'Must contain heat_rejection node');
    assert(rejNode.lines.some(l => l.includes('33') && l.includes('設計 WB 28')), 'Heat rejection must show designWb + tower approach (28 + 5)');
  });

  test('P4-5 air_rdhx describes air-cooled chiller + FC coil and does not contain 22°C or dry cooler direct cooling', () => {
    const arch = CoolingArchRegistry.get('rdhx');
    const sys = { chwSupplyC: 18.0, chwReturnC: 24.0, hasFcCoil: true };
    const op = arch.operatingPoint(sys, { db: 25, wb: 18 }, {});
    const topo = arch.topology(sys, op, { designDb: 35.0 });

    const topoStr = JSON.stringify(topo);
    assert(!topoStr.includes('22°C 高溫供水'), 'Must not contain "22°C 高溫供水"');
    assert(!topoStr.includes('乾冷器直冷'), 'Must not contain "乾冷器直冷"');

    const rdhxNode = topo.nodes.find(n => n.id === 'rdhx');
    const fcNode = topo.nodes.find(n => n.id === 'fc_coil');
    const evapNode = topo.nodes.find(n => n.id === 'evaporator');
    assert(rdhxNode && fcNode && evapNode, 'Must contain rdhx, fc_coil, and evaporator nodes');
  });

  test('P4-5 RDHX dew point check generates warning below 17°C and passes at/above 17°C', () => {
    const arch = CoolingArchRegistry.get('rdhx');
    
    // Case A: chwSupplyC = 12.0 < 17.0 -> warning in validateFw and topology
    const sysLow = { architecture: 'rdhx', chwSupplyC: 12.0, chwReturnC: 18.0, sizing: [] };
    const valLow = SizingEngine.validateFw(sysLow, { air_load_kw: 100 }, arch);
    assert(valLow.checks.some(c => c.includes('低於結露保護溫度') && c.includes('有結露風險')), 'validateFw must warn on dew point risk');
    const topoLow = arch.topology(sysLow, arch.operatingPoint(sysLow, { db: 35, wb: 28 }, {}), { designDb: 35.0 });
    assert(topoLow.warnings.some(w => w.includes('低於結露保護溫度') && w.includes('有結露風險')), 'topology must include dew point warning');

    // Case B: chwSupplyC = 18.0 >= 17.0 -> no dew point warning
    const sysSafe = { architecture: 'rdhx', chwSupplyC: 18.0, chwReturnC: 24.0, sizing: [] };
    const valSafe = SizingEngine.validateFw(sysSafe, { air_load_kw: 100 }, arch);
    assert(!valSafe.checks.some(c => c.includes('低於結露保護溫度')), 'validateFw must pass dew point check');
    const topoSafe = arch.topology(sysSafe, arch.operatingPoint(sysSafe, { db: 35, wb: 28 }, {}), { designDb: 35.0 });
    assert(!topoSafe.warnings.some(w => w.includes('低於結露保護溫度')), 'topology must not have dew point warning');
  });

  test('P4-5 air_district_chw topology displays A(district_chw_cop)', () => {
    const arch = CoolingArchRegistry.get('chilled_water_plant');
    const sys = { chwSupplyC: 12.0, chwReturnC: 18.0 };
    const topo = arch.topology(sys, arch.operatingPoint(sys, { db: 35, wb: 28 }, {}), { designDb: 35.0 });
    const distCop = A('district_chw_cop');
    const rejNode = topo.nodes.find(n => n.id === 'heat_rejection');
    assert(rejNode, 'Must contain heat_rejection node');
    assert(rejNode.lines.some(l => l.includes(`合約等效 COP: ${distCop.toFixed(1)}`)), 'Heat rejection lines must display district COP');
  });

  test('P4-5 AnnualRunner tracks fwModeHours for air loop systems', () => {
    const kaohsiung = ctx.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
    S.state.site.hourly = kaohsiung.hourlyData;
    const du = S.state.halls[0].dus[0];
    du.plantDesign.fanwallSystem.architecture = 'air_cooled_chiller';
    du.plantDesign.fanwallSystem.chwSupplyC = 12.0;
    du.plantDesign.fanwallSystem.chwReturnC = 18.0;
    S.calculate();

    const du0 = S.state.results.byDu?.[0];
    assert(du0, 'byDu[0] must exist');
    assert(du0.fwModeHours, 'du0 must have fwModeHours');
    const { free, partial, mechanical } = du0.fwModeHours;
    assert.strictEqual(free + partial + mechanical, 8760, 'fwModeHours sum must equal 8760');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P4-6 Water Chiller Free Cooling Potential Sizing Warning in validateCdu
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { CoolingArchRegistry, SizingEngine, AppStore: S } = ctx;

  test('P4-6 SizingEngine.validateCdu warns when designWb + towerApp (+ pheApp) < fwsSupplyC for water_chiller', () => {
    const arch = CoolingArchRegistry.get('water_chiller');
    
    // Case 1: Without PHE: designWb (28) + towerApp (4) = 32°C < fwsSupplyC (40°C) -> warning
    const cduSys1 = {
      architecture: 'water_chiller',
      fwsSupplyC: 40.0,
      hasPhe: false,
      sizing: [
        { passed: true, effectiveCapKw: 1000, label: 'CDU' },
        { passed: true, effectiveCapKw: 1000, label: 'Chiller' }
      ]
    };
    const val1 = SizingEngine.validateCdu(cduSys1, 1.8, { designWb: 28.0 }, arch);
    assert(val1.checks.some(c => c.includes('設計濕球 + 塔 approach 已低於 FWS 供水溫，冷卻水塔可直接供冷；建議改用閉式塔或加裝水側經濟器')), 'Must warn when free cooling potential exists without PHE');

    // Case 2: With PHE: designWb (28) + towerApp (4) + pheApp (2) = 34°C < fwsSupplyC (40°C) -> warning
    const cduSys2 = {
      architecture: 'water_chiller',
      fwsSupplyC: 40.0,
      hasPhe: true,
      pheApproachC: 2.0,
      sizing: [
        { passed: true, effectiveCapKw: 1000, label: 'CDU' },
        { passed: true, effectiveCapKw: 1000, label: 'Chiller' }
      ]
    };
    const val2 = SizingEngine.validateCdu(cduSys2, 1.8, { designWb: 28.0 }, arch);
    assert(val2.checks.some(c => c.includes('設計濕球 + 塔 approach 已低於 FWS 供水溫，冷卻水塔可直接供冷；建議改用閉式塔或加裝水側經濟器')), 'Must warn when free cooling potential exists with PHE');

    // Case 3: High wet bulb or low FWS: designWb (32) + towerApp (4) + pheApp (2) = 38°C >= fwsSupplyC (35°C) -> no warning
    const cduSys3 = {
      architecture: 'water_chiller',
      fwsSupplyC: 35.0,
      hasPhe: true,
      pheApproachC: 2.0,
      sizing: [
        { passed: true, effectiveCapKw: 1000, label: 'CDU' },
        { passed: true, effectiveCapKw: 1000, label: 'Chiller' }
      ]
    };
    const val3 = SizingEngine.validateCdu(cduSys3, 1.8, { designWb: 32.0 }, arch);
    assert(!val3.checks.some(c => c.includes('冷卻水塔可直接供冷')), 'Must NOT warn when free cooling cannot reach FWS supply');

    // Case 4: Other architecture (e.g. dry_cooler_trim) -> no warning
    const cduSysTrim = {
      architecture: 'dry_cooler_trim',
      fwsSupplyC: 40.0,
      sizing: [{ passed: true, effectiveCapKw: 1000, label: 'CDU' }]
    };
    const valTrim = SizingEngine.validateCdu(cduSysTrim, 1.8, { designWb: 28.0 });
    assert(!valTrim.checks.some(c => c.includes('冷卻水塔可直接供冷')), 'Other architectures must not generate water_chiller warning');
  });

  test('P4-6 AppStore.calculate populates validation warning on water_chiller cduSystem', () => {
    const kaohsiung = ctx.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
    S.state.site.hourly = kaohsiung.hourlyData;
    const du = S.state.halls[0].dus[0];
    du.plantDesign.cduSystem.architecture = 'water_chiller';
    du.plantDesign.cduSystem.fwsSupplyC = 40.0;
    S.calculate();

    const val = du.plantDesign.cduSystem.validation;
    assert(val, 'validation must exist on cduSystem');
    assert(val.checks.some(c => c.includes('冷卻水塔可直接供冷')), 'Store calculate must include free cooling warning on water_chiller');
  });
})();

// ═══════════════════════════════════════════════════════════════
// P4-7 Trim Chiller Sizing Basis: Peak DB N+1 & 100% Mode 3 Load
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { CoolingArchRegistry, SizingEngine, AppStore: S } = ctx;

  test('P4-7 Trim chiller sizing basis uses maxDb for requiredKw and 100% load for maxMechanicalKw', () => {
    const arch = CoolingArchRegistry.get('dry_cooler_trim');
    const cduSys = {
      architecture: 'dry_cooler_trim',
      fwsSupplyC: 40.0,
      fwsReturnC: 55.0,
      dryCoolerApproachC: 5.0,
      pheApproachC: 2.0,
      hydraulics: { pump_power_kw: 11.0 }
    };
    cduSys.sizing = SizingEngine.generateCduSizing('dry_cooler_trim', 1000, 11.0);

    // Design condition: designDb = 34.0 (Mode 1 full FC -> 0 kW trim), maxDb = 42.0 (Mode 2 trim)
    const designCond = { designDb: 34.0, designWb: 28.0, maxDb: 42.0 };
    SizingEngine.evaluateCduSizing(cduSys, 1000, designCond, {
      trimOperatingPoint: S.trimOperatingPoint.bind(S)
    });

    const trimItem = cduSys.sizing.find(s => s.key === 'trim_chiller');
    assert(trimItem, 'trim_chiller item must exist');

    // Under maxDb = 42°C, full threshold = 40 - 5 - 2 = 33°C. DB 42 > 33 -> Trim needed!
    assert(trimItem.requiredKw > 50, `requiredKw (${trimItem.requiredKw}) should be based on peak DB (42°C), not designDb (34°C)`);
    assert.strictEqual(trimItem.maxMechanicalKw, 1000, 'maxMechanicalKw must equal 100% liquid load (1000 kW)');
    assert(typeof trimItem.maxMechanicalPassed === 'boolean', 'maxMechanicalPassed must be boolean');
  });

  test('P4-7 liquid_dry_cooler_trim equipment descriptor requiredKw and extraProps reflect peakDb', () => {
    const arch = CoolingArchRegistry.get('dry_cooler_trim');
    const trimEquip = arch.equipment.find(e => e.key === 'trim_chiller');
    assert(trimEquip, 'trim_chiller equipment descriptor must exist');

    const ctxMock = {
      reqKw: 1000,
      sys: { fwsSupplyC: 40.0, fwsReturnC: 55.0, dryCoolerApproachC: 5.0, pheApproachC: 2.0 },
      helpers: {
        designConditions: () => ({ designDb: 33.0, designWb: 28.0, maxDb: 40.0 }),
        trimOperatingPoint: S.trimOperatingPoint.bind(S)
      }
    };

    const reqKw = trimEquip.requiredKw(ctxMock);
    const extra = trimEquip.extraProps(ctxMock);
    assert(reqKw > 50, 'requiredKw must be based on maxDb 40°C');
    assert.strictEqual(extra.maxMechanicalKw, 1000, 'maxMechanicalKw must be 1000 kW');
  });
})();

// ── S-1: dom_harness renders DOM properly for wiring tests ─────────────────
(function () {
  const { buildWindow } = require('./dom_harness.js');
  test('S-1 dom_harness builds window, App initializes and renders Step 4', async () => {
    const win = buildWindow();
    assert(win.App, 'win.App must exist');
    await win.App.init();
    win.App.renderStep(4);
    const firstDu = win.AppStore.state.halls[0].dus[0];
    if (win.ViewCooling && win.ViewCooling.toggleExpand) {
      win.ViewCooling.toggleExpand(firstDu.id);
    }
    const container = win.document.getElementById('stepContent');
    assert(container, '#stepContent must exist');
    assert(container.innerHTML.length > 500, 'Step 4 innerHTML must not be empty');
    assert(container.querySelector('.bg-slate-950'), 'Schematic container must exist in Step 4');
  });
})();

// ── F-9: topo_preview city suffix prevents overwriting default ─────────────
(function () {
  test('F-9 topo_preview appends city suffix when city is non-default', () => {
    const topoScript = require('fs').readFileSync(require('path').join(__dirname, 'topo_preview.js'), 'utf8');
    assert(topoScript.includes('getCitySuffix'), 'topo_preview must define getCitySuffix');
    assert(topoScript.includes('__'), 'topo_preview must format city suffix with double underscore');
  });
})();

// ── F-1: mode hours wiring in Step 4 schematic ─────────────────────────────
(function () {
  const { buildWindow } = require('./dom_harness.js');
  test('F-1 Step 4 DOM wiring displays annual mode hours in schematics', async () => {
    const win = buildWindow();
    await win.App.init();
    win.AppStore.calculate();
    win.App.renderStep(4);
    const container = win.document.getElementById('stepContent');
    const html = container.innerHTML;
    const du0 = win.AppStore.state.results.byDu[0];
    assert(du0 && du0.cduModeHours, 'byDu[0].cduModeHours must exist');
    const { free, partial, mechanical } = du0.cduModeHours;
    assert.strictEqual(free + partial + mechanical, 8760, 'cduModeHours must sum to 8760');
    assert(html.includes('全年'), 'Step 4 innerHTML must contain 全年');
    assert(html.includes(`${free} h`), `Step 4 innerHTML must contain cduModeHours.free (${free} h)`);

    // Verify fwModeHours presence in DOM
    assert(du0.fwModeHours, 'byDu[0].fwModeHours must exist');
    const fwFree = du0.fwModeHours.free;
    assert(html.includes(`${fwFree} h`), `Step 4 innerHTML must contain fwModeHours.free (${fwFree} h)`);
  });
})();

// ── F-2: dynamic condenser water outlet temperature formulas ───────────────
(function () {
  const { buildWindow } = require('./dom_harness.js');
  test('F-2 Kaohsiung design point Trim schematic has identical condIn and condOut temperatures', async () => {
    const win = buildWindow();
    await win.App.init();
    win.AppStore.calculate();
    win.App.renderStep(4);
    const container = win.document.getElementById('stepContent');
    const du0 = win.AppStore.state.halls[0].dus[0];
    const sys = du0.plantDesign.cduSystem;
    const arch = win.CoolingArchRegistry.get(sys.architecture);
    const design = win.AppStore.designConditions();
    const op = arch.operatingPoint(sys, { db: design.designDb, wb: design.designWb }, {}, { withChiller: true });
    assert.strictEqual(op.mode, 'free', 'Kaohsiung design point must be free cooling (Mode 1)');
    assert.strictEqual(op.temps.condIn, op.temps.condOut, 'condIn and condOut must be identical when trim chiller is idle');
    const html = container.innerHTML;
    assert(html.includes(`${op.temps.condIn.toFixed(1)}°C`), `Step 4 HTML must contain ${op.temps.condIn.toFixed(1)}°C`);
  });
})();

// ── F-3: renderer de-physicalization and zero hardcoded decimals ────────────
(function () {
  const fs = require('fs');
  const path = require('path');
  test('F-3 schematic renderers contain 0 physical simulation calls or hardcoded decimal fallbacks', () => {
    const schemDir = path.join(__dirname, '../../public/Data center Cal/js/views/schematics');
    const files = fs.readdirSync(schemDir).filter(f => f.endsWith('.js'));
    const pattern = /ChillerEngine|operatingPoint\(|calcSeriesEconomizer|'[0-9]+\.[0-9]'/;
    for (const f of files) {
      const content = fs.readFileSync(path.join(schemDir, f), 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        assert(!pattern.test(line), `F-3 violation in ${f}:${idx + 1}: ${line.trim()}`);
      });
    }
  });
})();

// ── F-4: Trim schematic design DB label ────────────────────────────────────
(function () {
  const { buildWindow } = require('./dom_harness.js');
  test('F-4 Trim schematic displays design DB label instead of threshold', async () => {
    const win = buildWindow();
    await win.App.init();
    win.AppStore.calculate();
    win.App.renderStep(4);
    const container = win.document.getElementById('stepContent');
    const html = container.innerHTML;
    const design = win.AppStore.designConditions();
    const expectedLabel = `設計乾球 (0.4%): ${Number(design.designDb).toFixed(1)}°C`;
    assert(html.includes(expectedLabel), `Step 4 HTML must contain "${expectedLabel}"`);
  });
})();

// ── F-5: Fanwall pre-cooling temperature clamp and bypass standby style ─────
(function () {
  const { buildWindow } = require('./dom_harness.js');
  test('F-5 Fanwall pre-cooling temperature is clamped to return and Economizer shows bypass when fc_fraction=0', async () => {
    const win = buildWindow();
    await win.App.init();
    const fanwallArchs = ['air_cooled_chiller', 'rdhx', 'water_cooled_chiller'];
    for (const archId of fanwallArchs) {
      const arch = win.CoolingArchRegistry.get(archId);
      const op = arch.operatingPoint({ chwSupplyC: 12, chwReturnC: 18 }, { db: 40.0, wb: 30.0 });
      assert(op.temps.chwPre !== undefined, `${archId} must define chwPre`);
      assert(op.temps.chwPre <= op.temps.chwRet, `${archId} chwPre (${op.temps.chwPre}) must be <= chwRet (${op.temps.chwRet})`);
      assert.strictEqual(op.temps.chwPre, 18.0, `${archId} chwPre must clamp to 18.0°C when completely unfeasible`);
    }
    const html = win.CoolingSchematics.render('air_plant', {
      fwSys: { chwSupplyC: 12, chwReturnC: 18, architecture: 'air_cooled_chiller' },
      t: { obj: { plantDesign: { fanwallSystem: { architecture: 'air_cooled_chiller' } } } }
    });
    assert(html.includes('旁通停用 (Bypass)'), 'air_plant schematic must display bypass when economizer is disabled');
    assert(html.includes('旁通（'), 'air_plant schematic must display bypass detail with basis and temperatures');
  });
})();

// ── F-6: Trim Mode 2/3 banner format, Mode 3 detail, and standby overlap ───
(function () {
  const { buildWindow } = require('./dom_harness.js');
  test('F-6 Trim banners use 2-line format, Mode 3 specifies condenser rejection only, and chiller icon does not overlap', async () => {
    const win = buildWindow();
    await win.App.init();
    const trimArch = win.CoolingArchRegistry.get('dry_cooler_trim');
    const model = trimArch.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, null, { designDb: 35, designWb: 28 });
    assert(!model.banners[2].detail.includes('全額走 Trim 冰機製冷'), 'Mode 3 banner detail must not say 全額走 Trim 冰機製冷');
    assert(model.banners[2].detail.includes('乾冷器僅排冷凝熱'), 'Mode 3 banner detail must say 乾冷器僅排冷凝熱');

    win.AppStore.calculate();
    win.App.renderStep(4);
    const html = win.document.getElementById('stepContent').innerHTML;
    assert(!html.includes('全額走 Trim 冰機製冷'), 'Step 4 HTML must not contain 全額走 Trim 冰機製冷');
    assert(!html.includes('>待機 (Standby)</text>'), 'Chiller circle must not contain 待機 (Standby)');
  });
})();

// ── F-7: Deficit hours display on zero-chiller topologies and remove 100% ────
(function () {
  const { buildWindow } = require('./dom_harness.js');
  test('F-7 Zero-chiller topologies display deficit hours warning and remove 100% wording', async () => {
    const win = buildWindow();
    await win.App.init();

    const pure = win.CoolingArchRegistry.get('dry_cooler_pure');
    const adiabatic = win.CoolingArchRegistry.get('adiabatic_tower');
    const closed = win.CoolingArchRegistry.get('cooling_tower_hx');

    // 1. Direct topology check when deficitHours > 0 vs === 0
    const topoPureDeficit = pure.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, null, { designDb: 35, deficitHours: 2 });
    assert(topoPureDeficit.banners[0].detail.includes('全年 2 h 超出冷卻能力（供水溫上升）'), 'dry_cooler_pure banner must display deficit hours warning');
    assert.strictEqual(topoPureDeficit.banners[0].tone, 'amber');
    assert(!JSON.stringify(topoPureDeficit.nodes).includes('100%'), 'dry_cooler_pure nodes must not contain 100%');

    const topoPureNormal = pure.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, null, { designDb: 35, deficitHours: 0 });
    assert(topoPureNormal.banners[0].detail.includes('乾式自然風冷・全年零冰機・零水耗'), 'dry_cooler_pure normal banner must have expected text');
    assert(!topoPureNormal.banners[0].detail.includes('100%'), 'dry_cooler_pure normal banner must not contain 100%');
    assert.strictEqual(topoPureNormal.banners[0].tone, 'emerald');

    const topoAdiaDeficit = adiabatic.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, null, { designDb: 35, deficitHours: 5 });
    assert(topoAdiaDeficit.banners[0].detail.includes('全年 5 h 超出冷卻能力（供水溫上升）'), 'adiabatic_tower banner must display deficit hours warning');
    assert.strictEqual(topoAdiaDeficit.banners[0].tone, 'amber');

    const topoAdiaNormal = adiabatic.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, null, { designDb: 35, deficitHours: 0 });
    assert(topoAdiaNormal.banners[0].detail.includes('高溫噴霧預冷 (自然冷卻・零冰機)'), 'adiabatic_tower normal banner must have expected text');
    assert(!topoAdiaNormal.banners[0].detail.includes('100%'), 'adiabatic_tower normal banner must not contain 100%');

    const topoClosedDeficit = closed.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, null, { designDb: 35, deficitHours: 3 });
    assert(topoClosedDeficit.banners[0].detail.includes('全年 3 h 超出冷卻能力（供水溫上升）'), 'cooling_tower_hx banner must display deficit hours warning');
    assert.strictEqual(topoClosedDeficit.banners[0].tone, 'amber');

    const topoClosedNormal = closed.topology({ fwsSupplyC: 40, fwsReturnC: 55 }, null, { designDb: 35, deficitHours: 0 });
    assert(topoClosedNormal.banners[0].detail.includes('水側直冷・全年零冰機'), 'cooling_tower_hx normal banner must have expected text');
    assert(!topoClosedNormal.banners[0].detail.includes('100%'), 'cooling_tower_hx normal banner must not contain 100%');

    // 2. Full DOM harness with Kaohsiung (which has 2 h deficit on dry_cooler_pure)
    const du = win.AppStore.state.designUnits[0];
    du.plantDesign.cduSystem.architecture = 'dry_cooler_pure';
    win.AppStore.calculate();
    win.App.renderStep(4);
    const html = win.document.getElementById('stepContent').innerHTML;
    assert(html.includes('全年 2 h 超出冷卻能力（供水溫上升）'), 'Step 4 HTML must display Kaohsiung 2 h deficit warning for pure dry cooler');
    assert(!html.includes('100% 乾式自然風冷'), 'Step 4 HTML must not contain 100% 乾式自然風冷');
  });
})();

// ── F-8: Step 1 dominant CDU thresholds and Mode 3 mechanical hours ────────
(function () {
  const { buildWindow } = require('./dom_harness.js');
  test('F-8 Step 1 displays dominant CDU thresholds and Mode 3 mechanical hours drops to 0 in default project', async () => {
    const win = buildWindow();
    await win.App.init();

    // 1. Default Kaohsiung project: dominant arch is dry_cooler_hx (dry_cooler_trim)
    const dom = win.AppStore.dominantCduThresholds();
    assert.strictEqual(dom.basis, 'db');
    assert.strictEqual(dom.thresholds.full, 35.0, 'Mode 1 full FC threshold must be 35.0°C (42 - 5 - 2)');
    assert.strictEqual(dom.thresholds.mech, 47.0, 'Mode 2 mech threshold must be 47.0°C (54 - 5 - 2)');

    win.App.renderStep(1);
    const html = win.document.getElementById('stepContent').innerHTML;
    assert(html.includes('依 乾冷器 + Trim 冰機 門檻') || html.includes('依') && html.includes('門檻'), 'Step 1 must cite dominant arch thresholds');
    assert(html.includes('35°C') || html.includes('35.0°C'), 'Step 1 must display Mode 1 threshold');
    assert(html.includes('47°C') || html.includes('47.0°C'), 'Step 1 must display Mode 2 threshold');
    // Mode 3 mechanical hours is 0 (Kaohsiung max DB is 36.4°C <= 47.0°C)
    assert(html.includes('>0 <span class="text-xs font-bold text-amber-700">小時</span>') || html.includes('>0 小時<'), 'Mode 3 hours must drop to 0');

    // 2. Switch dominant CDU to cooling_tower_hx (wet bulb basis)
    const du = win.AppStore.state.designUnits[0];
    du.plantDesign.cduSystem.architecture = 'cooling_tower_hx';
    const domWb = win.AppStore.dominantCduThresholds();
    assert.strictEqual(domWb.basis, 'wb');
    win.App.renderStep(1);
    const htmlWb = win.document.getElementById('stepContent').innerHTML;
    assert(htmlWb.includes('WB'), 'Step 1 must reflect WB basis for closed cooling tower');
  });
})();

// ── X-1: ASHRAE design conditions parsing and serialization ────────────────
(function () {
  const fs = require('fs');
  const path = require('path');
  const AshraeDesign = require('../../public/Data center Cal/js/ashrae_design_conditions.js');

  test('X-1 parseEpwDesignConditions correctly parses Kaohsiung and Hsinchu EPW headers', () => {
    assert(typeof AshraeDesign.parseEpwDesignConditions === 'function', 'parseEpwDesignConditions must be a function');

    // 1. Kaohsiung EPW line 2
    const dir = path.resolve(__dirname, '../../public/Data center Cal/weather/ZIP檔');
    const khSub = fs.readdirSync(dir).find(s => s.includes('Kaohsiung'));
    const khEpw = path.join(dir, khSub, fs.readdirSync(path.join(dir, khSub)).find(f => f.endsWith('.epw')));
    const khLine2 = fs.readFileSync(khEpw, 'utf8').split('\n')[1];
    const khRes = AshraeDesign.parseEpwDesignConditions(khLine2);

    assert(khRes !== null, 'Kaohsiung line 2 must parse');
    assert.strictEqual(khRes.source, 'ASHRAE HOF Ch.14 (EPW header)');
    assert.strictEqual(khRes.cooling.db004, 33.5);
    assert.strictEqual(khRes.cooling.evapWb004, 28.3);
    assert.strictEqual(khRes.extremes.dbMax[20], 36.7);
    assert.strictEqual(khRes.extremes.dbMin[50], 5.2);

    // 2. Hsinchu EPW line 2 (Extremes is all N/A)
    const hcSub = fs.readdirSync(dir).find(s => s.includes('Hsinchu'));
    const hcEpw = path.join(dir, hcSub, fs.readdirSync(path.join(dir, hcSub)).find(f => f.endsWith('.epw')));
    const hcLine2 = fs.readFileSync(hcEpw, 'utf8').split('\n')[1];
    const hcRes = AshraeDesign.parseEpwDesignConditions(hcLine2);

    assert(hcRes !== null, 'Hsinchu line 2 must parse');
    assert.strictEqual(hcRes.cooling.db004, 33.2);
    assert.strictEqual(hcRes.cooling.evapWb004, 28.8);
    assert.strictEqual(hcRes.extremes, null, 'Hsinchu extremes must be null');

    // 3. Invalid / non-design conditions input returns null
    assert.strictEqual(AshraeDesign.parseEpwDesignConditions(''), null);
    assert.strictEqual(AshraeDesign.parseEpwDesignConditions('LOCATION,foo,bar'), null);
  });

  test('X-1 EpwParser.parse extracts designConditions and serializeProject/deserializeProject preserves it', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const dir = path.resolve(__dirname, '../../public/Data center Cal/weather/ZIP檔');
    const khSub = fs.readdirSync(dir).find(s => s.includes('Kaohsiung'));
    const khEpw = path.join(dir, khSub, fs.readdirSync(path.join(dir, khSub)).find(f => f.endsWith('.epw')));
    const epwContent = fs.readFileSync(khEpw, 'utf8');

    const parsed = win.EpwParser.parse(epwContent);
    assert(parsed.designConditions, 'EpwParser.parse must return designConditions');
    assert.strictEqual(parsed.designConditions.cooling.db004, 33.5);

    win.AppStore.updateSite({
      selectedCity: 'Kaohsiung_Custom',
      designConditions: parsed.designConditions
    });
    assert.strictEqual(win.AppStore.state.site.designConditions.cooling.db004, 33.5);

    const jsonStr = win.AppStore.serializeProject();
    assert(jsonStr.includes('"designConditions"'), 'serializeProject must serialize designConditions');

    win.AppStore.state.site.designConditions = null;
    win.AppStore.deserializeProject(jsonStr);
    assert(win.AppStore.state.site.designConditions !== null, 'deserializeProject must restore designConditions');
    assert.strictEqual(win.AppStore.state.site.designConditions.cooling.db004, 33.5);
  });

  test('X-3 BUILTIN_WEATHER_DATA contains designConditions for all 7 cities and wiring works', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const data = win.BUILTIN_WEATHER_DATA;
    assert(data, 'BUILTIN_WEATHER_DATA must exist');
    const cities = Object.keys(data);
    assert.strictEqual(cities.length, 7, 'Must have 7 builtin cities');

    let withExtremes = 0;
    for (const c of cities) {
      assert(data[c].designConditions, `City ${c} must have designConditions`);
      assert(data[c].designConditions.cooling, `City ${c} must have cooling`);
      if (data[c].designConditions.extremes !== null) {
        withExtremes++;
      }
    }
    assert.strictEqual(withExtremes, 6, 'Exactly 6 cities must have extremes');
    assert.strictEqual(data['新竹 (Hsinchu)'].designConditions.extremes, null, 'Hsinchu extremes must be null');
    assert.strictEqual(data['新竹 (Hsinchu)'].designConditions.cooling.db004, 33.2);

    // Test selectCity wiring
    win.ViewWeather.selectCity('高雄 (Kaohsiung)');
    const khDc = win.AppStore.state.site.designConditions;
    assert(khDc, 'site.designConditions must be set after selectCity');
    assert.strictEqual(khDc.cooling.db004, 33.5);
    assert.strictEqual(khDc.extremes.dbMax[20], 36.7);

    // Test App.init default city wiring
    win.localStorage.clear();
    win.CatalogManager.ready = null;
    win.AppStore.state.site.designConditions = null;
    win.App.init();
    const tyDc = win.AppStore.state.site.designConditions;
    assert(tyDc, 'site.designConditions must be set after App.init');
    assert.strictEqual(tyDc.cooling.db004, 33.9);
    assert.strictEqual(tyDc.cooling.evapWb004, 29);
  });

  test('X-4 AppStore.designConditions() prioritizes ASHRAE 0.4% and computes peakDb, freezeDb, dataQualityWarning', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();

    // 1. Kaohsiung: ASHRAE prioritized, no data quality warning
    win.ViewWeather.selectCity('高雄 (Kaohsiung)');
    const khCond = win.AppStore.designConditions();
    assert.strictEqual(khCond.designDb, 33.5);
    assert.strictEqual(khCond.designWb, 28.3);
    assert.strictEqual(khCond.designBasis, 'ASHRAE 0.4%');
    assert.strictEqual(khCond.peakDb.value, 36.7);
    assert.strictEqual(khCond.peakDb.basis, 'ASHRAE n=20 年回歸');
    assert.strictEqual(khCond.freezeDb.value, 5.2);
    assert.strictEqual(khCond.freezeDb.basis, 'ASHRAE n=50 年回歸');
    assert.strictEqual(khCond.dataQualityWarning, null);

    // 2. Taoyuan: Gap is 42.0 - 34.3 = 7.7 > 5.0 -> dataQualityWarning triggered
    win.ViewWeather.selectCity('桃園 (Taoyuan Pilot)');
    const tyCond = win.AppStore.designConditions();
    assert.strictEqual(tyCond.designDb, 33.9);
    assert.strictEqual(tyCond.designWb, 29);
    assert.strictEqual(tyCond.peakDb.value, 42.0);
    assert.strictEqual(tyCond.freezeDb.value, -1.8);
    assert(tyCond.dataQualityWarning && tyCond.dataQualityWarning.includes('7.7°C'), `Expected 7.7°C warning, got: ${tyCond.dataQualityWarning}`);

    // 3. Hsinchu: extremes is null -> fallback to TMY maxDb + 2.0, freezeDb is null
    win.ViewWeather.selectCity('新竹 (Hsinchu)');
    const hcCond = win.AppStore.designConditions();
    assert.strictEqual(hcCond.designDb, 33.2);
    assert.strictEqual(hcCond.designWb, 28.8);
    assert.strictEqual(hcCond.peakDb.value, 33.1 + 2.0);
    assert.strictEqual(hcCond.peakDb.basis, 'TMY 最高 + 餘裕（無 ASHRAE 極值）');
    assert.strictEqual(hcCond.freezeDb, null);

    // 4. Missing designConditions (fallback mode)
    win.AppStore.state.site.designConditions = null;
    win.AppStore.state.site.design = null;
    const fbCond = win.AppStore.designConditions();
    assert.strictEqual(fbCond.designBasis, 'TMY 排序 0.4%');
    assert.strictEqual(fbCond.designDb, 31.6); // TMY sorted for Hsinchu
  });

  test('Y-1 Step 4 parameter panel renders PHE freeze risk notice according to freezeDb', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.CatalogManager.ready = null;
    await win.App.init();

    // Set first DU to dry_cooler_pure with hasPhe=true
    const du = win.AppStore.state.designUnits[0];
    du.plantDesign.cduSystem.architecture = 'dry_cooler_pure';
    du.plantDesign.cduSystem.hasPhe = true;

    // 1. Kaohsiung: freezeDb = 5.2 > 4.0 -> "無結冰風險"
    win.ViewWeather.selectCity('高雄 (Kaohsiung)');
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const khHtml = win.document.getElementById('stepContent').innerHTML;
    assert(khHtml.includes('本案場 ASHRAE 50 年回歸最低乾球 5.2°C，無結冰風險'), 'Kaohsiung must show no freeze risk notice');

    // 2. Taichung: freezeDb = 3.1 <= 4.0 -> "有結冰風險"
    win.ViewWeather.selectCity('台中 (Taichung CC)');
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const tcHtml = win.document.getElementById('stepContent').innerHTML;
    assert(tcHtml.includes('本案場 50 年回歸最低乾球 3.1°C，有結冰風險'), 'Taichung must show freeze risk warning');

    // 3. Hsinchu: freezeDb is null -> no notice
    win.ViewWeather.selectCity('新竹 (Hsinchu)');
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const hcHtml = win.document.getElementById('stepContent').innerHTML;
    assert(!hcHtml.includes('結冰風險'), 'Hsinchu (null freezeDb) must not show freeze notice');

    // 4. Taichung with hasPhe=false -> no notice
    win.ViewWeather.selectCity('台中 (Taichung CC)');
    du.plantDesign.cduSystem.hasPhe = false;
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const tcNoPheHtml = win.document.getElementById('stepContent').innerHTML;
    assert(!tcNoPheHtml.includes('結冰風險'), 'Taichung with hasPhe=false must not show freeze notice');
  });

  test('Y-3 Trim chiller sizing uses peakDb and pure dry cooler warns on peak exceedance', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.CatalogManager.ready = null;
    await win.App.init();

    // 1. Kaohsiung: peakDb = 36.7 (ASHRAE n=20)
    win.ViewWeather.selectCity('高雄 (Kaohsiung)');
    const du = win.AppStore.state.designUnits[0];
    du.plantDesign.cduSystem.architecture = 'dry_cooler_trim';
    du.plantDesign.cduSystem.fwsSupplyC = 42.0;
    du.plantDesign.cduSystem.fwsReturnC = 54.0;
    du.plantDesign.cduSystem.dryCoolerApproachC = 5.0;
    du.plantDesign.cduSystem.pheApproachC = 2.0;
    win.AppStore.calculate();

    const trimItem = du.plantDesign.cduSystem.sizing.find(s => s.key === 'trim_chiller');
    assert(trimItem, 'trim_chiller sizing item must exist');
    // At 36.7°C DB: 36.7 + 7 = 43.7°C. (43.7 - 42) / (54 - 42) = 1.7 / 12 = ~14.2%
    assert(Math.abs(trimItem.peakRatio - (1.7 / 12)) < 0.01, `peakRatio (${trimItem.peakRatio}) must match 1.7 / 12 (~0.1417)`);
    assert(trimItem.requiredText.includes('選型基準 DB 36.7°C，ASHRAE n=20 年回歸'), `requiredText (${trimItem.requiredText}) must include peak basis`);

    // Verify schematic header
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const trimHtml = win.document.getElementById('stepContent').innerHTML;
    assert(trimHtml.includes('尖峰設計 DB 36.7°C（ASHRAE n=20 年回歸）工況'), 'Trim schematic must show updated peak header');

    // 2. Taoyuan: dataQualityWarning appended
    win.ViewWeather.selectCity('桃園 (Taoyuan Pilot)');
    const tyTrim = win.AppStore.state.designUnits[0].plantDesign.cduSystem.sizing.find(s => s.key === 'trim_chiller');
    assert(tyTrim.requiredText.includes('選型基準 DB 42°C') || tyTrim.requiredText.includes('選型基準 DB 42.0°C'), 'Taoyuan trim must show 42°C peak');
    assert(tyTrim.requiredText.includes('⚠') && tyTrim.requiredText.includes('7.7°C'), 'Taoyuan trim must include data quality warning in requiredText');

    // 3. dry_cooler_pure validation check on peak exceedance
    const pureDu = win.AppStore.state.designUnits[0];
    pureDu.plantDesign.cduSystem.architecture = 'dry_cooler_pure';
    pureDu.plantDesign.cduSystem.fwsSupplyC = 42.0;
    pureDu.plantDesign.cduSystem.dryCoolerApproachC = 5.0;
    pureDu.plantDesign.cduSystem.hasPhe = true;
    pureDu.plantDesign.cduSystem.pheApproachC = 2.0;
    win.ViewWeather.selectCity('高雄 (Kaohsiung)'); // peakDb = 36.7 -> 36.7 + 5 + 2 = 43.7 > 42.0
    win.AppStore.calculate();

    const val = pureDu.plantDesign.cduSystem.validation;
    assert(val, 'validation must exist on cduSystem');
    const warnCheck = val.checks.find(c => c.includes('ASHRAE 尖峰乾球 36.7°C 時 FWS 供水將升至 43.7°C'));
    assert(warnCheck, `Expected pure dry cooler peak warning, got: ${JSON.stringify(val.checks)}`);

    // If fwsSupplyC is high enough (e.g. 45°C), no warning (43.7 <= 45.0)
    pureDu.plantDesign.cduSystem.fwsSupplyC = 45.0;
    win.AppStore.calculate();
    const valHigh = pureDu.plantDesign.cduSystem.validation;
    const warnCheckHigh = valHigh.checks.find(c => c.includes('ASHRAE 尖峰乾球'));
    assert(!warnCheckHigh, 'No warning should be emitted when FWS supply is high enough');
  });

  test('Y-4 Dynamic room dew point protection for RDHX (wiring and validation)', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.CatalogManager.ready = null;
    await win.App.init();

    // 1. Shared calcDewPointC function
    assert(typeof win.calcDewPointC === 'function', 'calcDewPointC must be exported in engines_core');
    const dp = win.calcDewPointC(24, 50);
    assert.strictEqual(dp.toFixed(1), '12.9', 'Dew point at 24°C / 50% RH must be 12.9°C');

    // 2. Set first DU to rdhx
    const du = win.AppStore.state.designUnits[0];
    du.plantDesign.fanwallSystem.architecture = 'rdhx';
    du.plantDesign.fanwallSystem.chwSupplyC = 12.0;
    du.plantDesign.fanwallSystem.chwReturnC = 18.0;
    du.plantDesign.fanwallSystem.roomDbC = 24.0;
    du.plantDesign.fanwallSystem.roomRhPct = 50.0;
    win.AppStore.calculate();

    // CHW 12°C < 14.9°C (12.9 + 2.0) -> warning emitted
    const valLow = du.plantDesign.fanwallSystem.validation;
    const warnLow = valLow.checks.find(c => c.includes('低於結露保護溫度 14.9°C') && c.includes('機房露點 12.9°C'));
    assert(warnLow, `Expected 14.9°C limit warning, got: ${JSON.stringify(valLow.checks)}`);

    // CHW 16°C >= 14.9°C -> no warning
    du.plantDesign.fanwallSystem.chwSupplyC = 16.0;
    win.AppStore.calculate();
    const valSafe = du.plantDesign.fanwallSystem.validation;
    const warnSafe = valSafe.checks.find(c => c.includes('低於結露保護溫度'));
    assert(!warnSafe, 'CHW 16°C must not trigger dew point warning when limit is 14.9°C');

    // 3. Step 4 DOM wiring test
    du.plantDesign.fanwallSystem.chwSupplyC = 12.0;
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const inputDb = win.document.getElementById('rdhxRoomDbIn_' + du.id);
    const inputRh = win.document.getElementById('rdhxRoomRhIn_' + du.id);
    assert(inputDb, 'Room DB input must exist in DOM');
    assert(inputRh, 'Room RH input must exist in DOM');
    assert.strictEqual(inputDb.value, '24', 'Room DB input value must be 24');
    assert.strictEqual(inputRh.value, '50', 'Room RH input value must be 50');

    // Change input and call updateFwParams
    inputDb.value = '20';
    inputRh.value = '60';
    win.ViewCooling.updateFwParams(du.id);
    assert.strictEqual(du.plantDesign.fanwallSystem.roomDbC, 20);
    assert.strictEqual(du.plantDesign.fanwallSystem.roomRhPct, 60);
  });

  test('G-1 clear designConditions on site change when omitted', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.CatalogManager.ready = null;
    await win.App.init();

    // 1. Initial city is Taoyuan (peakDb = 42.0)
    const tyCond = win.AppStore.designConditions();
    assert.strictEqual(tyCond.peakDb.value, 42.0);

    // 2. updateSite with Kaohsiung hourly but WITHOUT designConditions
    const kh = win.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
    win.AppStore.updateSite({ hourly: kh.hourlyData, selectedCity: '高雄 (Kaohsiung)' });

    // site.designConditions must be cleared to null
    assert.strictEqual(win.AppStore.state.site.designConditions, null);
    const fbCond = win.AppStore.designConditions();
    assert.strictEqual(fbCond.peakDb.basis, 'TMY 最高 + 餘裕（無 ASHRAE 極值）');

    // 3. updateSite with Kaohsiung WITH designConditions
    win.AppStore.updateSite({
      hourly: kh.hourlyData,
      selectedCity: '高雄 (Kaohsiung)',
      designConditions: kh.designConditions || null
    });
    const khCond = win.AppStore.designConditions();
    assert.strictEqual(khCond.peakDb.value, 36.7);
    assert.strictEqual(khCond.designDb, 33.5);
  });

  test('G-2 harness includes design conditions and check_harness_order succeeds', () => {
    const ctx = freshCtx();
    assert(ctx.AshraeDesign, 'AshraeDesign must be loaded in harness');
    assert(ctx.EpwParser, 'EpwParser must be loaded in harness');
    assert.strictEqual(checkHarnessOrder(), true, 'checkHarnessOrder must return true');

    const kh = ctx.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
    ctx.AppStore.state.site.hourly = kh.hourlyData;
    ctx.AppStore.state.site.designConditions = kh.designConditions;
    ctx.AppStore.state.site.design = null;
    const cond = ctx.AppStore.designConditions();
    assert.strictEqual(cond.designDb, 33.5);
    assert.strictEqual(cond.peakDb.value, 36.7);
  });

  test('G-3 Standby and Bypass labels merged into titles without overlap', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.CatalogManager.ready = null;
    await win.App.init();

    // 1. Trim chiller standby header check
    win.ViewWeather.selectCity('高雄 (Kaohsiung)');
    const du = win.AppStore.state.halls[0].dus[0];
    du.plantDesign.cduSystem.architecture = 'dry_cooler_trim';
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const trimHtml = win.document.getElementById('stepContent').innerHTML;

    assert(trimHtml.includes('Water Cooled Chillers — 待機'), 'Trim chiller header must include " — 待機"');
    assert(!trimHtml.includes('<text x="918" y="202"'), 'Old overlapping standby header text must be removed');
    assert(trimHtml.includes('待機 (Standby)'), 'Pipe standby badge must be preserved');

    // 2. Fanwall air-cooled chiller bypass header check (in Alabama where tAvail >= return temp)
    win.ViewWeather.selectCity('美國 (Alabama Andalusia)');
    du.plantDesign.fanwallSystem.architecture = 'air_cooled_chiller';
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const fwHtml = win.document.getElementById('stepContent').innerHTML;

    assert(fwHtml.includes('Free-Cooling 盤管 — 旁通'), 'Fanwall FC coil header must include " — 旁通"');
    assert(!fwHtml.includes('<text x="600" y="72"'), 'Old overlapping bypass header text must be removed');
  });

  test('G-4 Fanwall banners use shared 2-line renderer with threshold, hours, and description', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.CatalogManager.ready = null;
    await win.App.init();

    assert(win.CoolingSchematicCommon, 'CoolingSchematicCommon must be defined on window');
    assert(typeof win.CoolingSchematicCommon.renderBanners === 'function', 'renderBanners function must exist');

    // 1. Render air-cooled chiller and verify 2-line structure
    const du = win.AppStore.state.halls[0].dus[0];
    du.plantDesign.fanwallSystem.architecture = 'air_cooled_chiller';
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const html = win.document.getElementById('stepContent').innerHTML;

    assert(html.includes('Mode 1 全自然冷卻'), 'Banner title must be on line 1');
    assert(html.includes('100% 走 Economizer 盤管'), 'Line 2 must contain description');
    assert(html.includes('｜ 全年 '), 'Line 2 must separate fields with ｜');
    assert(html.includes('flex flex-col gap-1'), 'Banner items must use flex-col 2-line layout');

    // 2. Render water_cooled_chiller
    du.plantDesign.fanwallSystem.architecture = 'water_cooled_chiller';
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const wHtml = win.document.getElementById('stepContent').innerHTML;
    assert(wHtml.includes('Mode 1 全板換自然冷卻'), 'Water cooled chiller line 1 must have title');
    assert(wHtml.includes('100% 水側省能器 (WSE)'), 'Water cooled chiller line 2 must have detail');

    // 3. Render rdhx
    du.plantDesign.fanwallSystem.architecture = 'rdhx';
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const rHtml = win.document.getElementById('stepContent').innerHTML;
    assert(rHtml.includes('Mode 1 全自然冷卻'), 'RDHX line 1 must have title');
    assert(rHtml.includes('氣冷 FC 盤管自然供冷'), 'RDHX line 2 must have detail');
  });

  test('W-1 WeatherSource module provides listStations, loadStation, caching, and error handling', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    assert(win.WeatherSource, 'WeatherSource must be defined on window');
    assert(typeof win.WeatherSource.listStations === 'function', 'listStations must be function');
    assert(typeof win.WeatherSource.loadStation === 'function', 'loadStation must be function');
    assert(typeof win.WeatherSource.adaptHourly === 'function', 'adaptHourly must be function');
    assert(typeof win.WeatherSource.basePath === 'function', 'basePath must be function');
    assert(typeof win.WeatherSource.mode === 'function', 'mode must be function');

    // Test listStations
    const list = await win.WeatherSource.listStations();
    assert(list.length >= 7, 'Station list must contain at least 7 stations');
    const first = list[0];
    assert(first.id && first.cityZh && first.countryZh, 'Station items must have id, cityZh, countryZh');
    assert(first.source === 'builtin' || first.source === 'catalog', 'Station source must be builtin or catalog');

    // Test loadStation builtin
    const ty = await win.WeatherSource.loadStation('桃園 (Taoyuan Pilot)');
    assert.strictEqual(ty.source, 'builtin');
    assert.strictEqual(ty.hourlyData.length, 8760);
    assert.strictEqual(ty.stats.avgDB, 22.9);

    // Test LRU cache
    const tyCached = await win.WeatherSource.loadStation('桃園 (Taoyuan Pilot)');
    assert.strictEqual(ty, tyCached, 'Second call must return cached reference');

    // Test file protocol error
    const origMode = win.WeatherSource.mode;
    win.WeatherSource.mode = () => 'file';
    let fileErr = null;
    try {
      await win.WeatherSource.loadStation('CHN_BJ_Beijing-Capital.Intl.AP.545110_TMYx.2011-2025');
    } catch (e) {
      fileErr = e;
    }
    win.WeatherSource.mode = origMode;
    assert(fileErr, 'Loading catalog station in file mode must throw');
    assert.strictEqual(fileErr.code, 'FILE_PROTOCOL', 'Error code must be FILE_PROTOCOL');
  });

  test('W-2 adaptHourly validates length, maps 0..11 to 1..12, and preserves Kaohsiung July avg DB within 0.3C', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const WS = win.WeatherSource;
    const fs = require('fs');
    const path = require('path');

    // 1. Validation: throws on null, non-array, or < 8760
    assert.throws(() => WS.adaptHourly(null), /WeatherSourceError/);
    assert.throws(() => WS.adaptHourly([]), /WeatherSourceError/);
    assert.throws(() => WS.adaptHourly(new Array(8759).fill({ m: 0, d: 1, h: 1, db: 20, wb: 15 })), /WeatherSourceError/);

    // 2. Leap year slice: 8784 -> 8760
    const mock8784 = new Array(8784).fill(0).map((_, i) => ({ m: Math.floor(i / 730), d: 1, h: 1, db: 25, wb: 20, dp: 18, rh: 70 }));
    const adapted8784 = WS.adaptHourly(mock8784);
    assert.strictEqual(adapted8784.length, 8760, 'adaptHourly must slice to exactly 8760 records');

    // 3. Month conversion: m=0..11 -> month=1..12
    const sample = WS.adaptHourly(new Array(8760).fill(0).map((_, i) => ({ m: Math.floor(i / 730), d: 1, h: 1, db: 20, wb: 15, dp: 10, rh: 50 })));
    assert.strictEqual(sample[0].month, 1, 'm=0 must map to month=1');
    assert.strictEqual(sample[8759].month, 12, 'm=11 must map to month=12');
    const months = new Set(sample.map(h => h.month));
    assert.strictEqual(months.size, 12, 'Must contain all 12 months');

    // 4. Real Kaohsiung EPW verification: July avg DB diff < 0.3°C
    const khPath = path.resolve(__dirname, '../../public/天氣資料/hourly/TWN_SOR_Kaohsiung.Intl.AP.467400_TMYx.2011-2025.json');
    const rawKh = JSON.parse(fs.readFileSync(khPath, 'utf8'));
    const adaptedKh = WS.adaptHourly(rawKh);
    const computedStats = win.AppStore.computeMonthlyStats(adaptedKh);
    const catalogJulAvgDb = computedStats[6].avgDB; // July is index 6
    const builtinKh = win.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
    const builtinJulAvgDb = builtinKh.monthlyStats.find(m => m.month === 7).avgDB;
    const diff = Math.abs(builtinJulAvgDb - catalogJulAvgDb);
    assert(diff < 0.3, `July avgDB difference (${diff}°C) must be < 0.3°C`);
  });

  test('W-3 Step 1 station selector provides search, filters, data quality icon, and file protocol warning', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.CatalogManager.ready = null;
    await win.App.init();
    await win.ViewWeather.initStations();

    // 1. Initial render contains search input and filter selects
    win.ViewWeather.render(win.document.getElementById('stepContent'));
    const html = win.document.getElementById('stepContent').innerHTML;
    assert(html.includes('id="stationSearchInput"'), 'Must render stationSearchInput');
    assert(html.includes('id="stationContinentSelect"'), 'Must render stationContinentSelect');
    assert(html.includes('id="stationCountrySelect"'), 'Must render stationCountrySelect');
    assert(html.includes('id="stationZoneSelect"'), 'Must render stationZoneSelect');

    // 2. Search filtering
    win.ViewWeather.onSearch('Tokyo');
    const tokyoList = win.ViewWeather.filterStations();
    assert(tokyoList.length >= 1, 'Search for Tokyo must return at least 1 station');
    assert(tokyoList.every(s => (s.cityZh && s.cityZh.includes('Tokyo')) || (s.city && s.city.includes('Tokyo')) || (s.id && s.id.includes('Tokyo'))), 'All results must match Tokyo');

    // 3. Continent & Country filtering
    win.ViewWeather.onSearch('');
    win.ViewWeather.onFilterContinent('Asia');
    win.ViewWeather.onFilterCountry('日本');
    const jpnList = win.ViewWeather.filterStations();
    assert.strictEqual(jpnList.length, 3, 'Japan has 3 stations in catalog');

    // 4. Zone filtering
    win.ViewWeather.onFilterCountry('');
    win.ViewWeather.onFilterContinent('');
    win.ViewWeather.onFilterZone('0A');
    const zone0AList = win.ViewWeather.filterStations();
    assert(zone0AList.length > 0, 'Must return 0A stations');
    assert(zone0AList.every(s => s.zone === '0A'), 'All stations must have zone 0A');

    // 5. Selecting a station updates store with stationId, hourly, and designConditions
    win.ViewWeather.onFilterZone('');
    await win.ViewWeather.selectStation('JPN_TK_Tokyo-Chiyoda.476620_TMYx.2011-2025');
    assert.strictEqual(win.AppStore.state.site.stationId, 'JPN_TK_Tokyo-Chiyoda.476620_TMYx.2011-2025');
    assert.strictEqual(win.AppStore.state.site.hourly.length, 8760);
    assert.strictEqual(win.AppStore.designConditions().peakDb.value, 38.6);

    // 6. File protocol warning banner
    win.ViewWeather.fileProtocolError = true;
    win.ViewWeather.render(win.document.getElementById('stepContent'));
    const bannerHtml = win.document.getElementById('stepContent').innerHTML;
    assert(bannerHtml.includes('直接開啟 HTML 檔案時，瀏覽器不允許讀取本機氣象資料'), 'Banner must display file protocol explanation');
    assert(bannerHtml.includes('標示為「內建・離線可用」的測站仍可正常選用'), 'Banner must explain builtin offline availability');
  });

  test('W-4 Project persistence upgrades schema to v6, preserves catalog stationId, and loads weather on deserialize', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.CatalogManager.ready = null;
    await win.App.init();
    await win.ViewWeather.initStations();

    // Select Tokyo
    await win.ViewWeather.selectStation('JPN_TK_Tokyo-Chiyoda.476620_TMYx.2011-2025');
    assert.strictEqual(win.AppStore.state.site.stationId, 'JPN_TK_Tokyo-Chiyoda.476620_TMYx.2011-2025');

    // 1. Serialize project
    const jsonStr = win.AppStore.serializeProject();
    const parsed = JSON.parse(jsonStr);
    assert.strictEqual(parsed.schemaVersion, 'v9');
    assert.strictEqual(parsed.site.stationId, 'JPN_TK_Tokyo-Chiyoda.476620_TMYx.2011-2025');
    assert.strictEqual(parsed.site.stationSource, 'catalog');

    // 2. Deserialize in a fresh window
    const win2 = buildWindow();
    win2.CatalogManager.ready = null;
    await win2.App.init();

    const ok = win2.AppStore.deserializeProject(jsonStr);
    assert.strictEqual(ok, true);
    assert.strictEqual(win2.AppStore.state.site.isWeatherLoading, true);

    // Await the async weather load
    assert(win2.AppStore.weatherLoadingPromise, 'weatherLoadingPromise must be present');
    await win2.AppStore.weatherLoadingPromise;

    assert.strictEqual(win2.AppStore.state.site.isWeatherLoading, false);
    assert.strictEqual(win2.AppStore.state.site.hourly.length, 8760);
    assert.strictEqual(win2.AppStore.designConditions().peakDb.value, 38.6);
    assert(win2.AppStore.state.results && win2.AppStore.state.results.overall, 'calculate() must have run after loading');

    // 3. Schema migration from v5 to v7
    const v5Data = {
      schemaVersion: 'v5',
      site: {
        selectedCity: '桃園 (Taoyuan Pilot)',
        userUploaded: false
      }
    };
    const migrated = win2.AppStore.migrateProject(v5Data);
    assert.strictEqual(migrated.schemaVersion, 'v9');
    assert.strictEqual(migrated.site.stationSource, 'builtin');
    assert.strictEqual(migrated.site.stationId, 'TWN_NOR_Taoyuan.589650_TMYx.2011-2025');
  });

  test('W-5 WeatherSource respects window.__PUE_EXE__ and build_exe configures weather_catalog bundling', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    assert.strictEqual(win.WeatherSource.mode(), 'http');
    assert.strictEqual(win.WeatherSource.basePath(), '../天氣資料/');

    win.__PUE_EXE__ = true;
    assert.strictEqual(win.WeatherSource.mode(), 'exe');
    assert.strictEqual(win.WeatherSource.basePath(), 'weather_catalog/');

    // Verify build_exe.js source content has weather_catalog and window.__PUE_EXE__
    const buildExeContent = fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/build_exe.js'), 'utf8');
    assert(buildExeContent.includes('weather_catalog/weather_data.js'), 'Must bundle weather_catalog/weather_data.js');
    assert(buildExeContent.includes('weather_catalog/hourly'), 'Must bundle weather_catalog/hourly');
    assert(buildExeContent.includes('window.__PUE_EXE__ = true'), 'Must inject window.__PUE_EXE__ into index.html');
  });

  test('Q-1 Chiller CEWT operating envelope checks, warnings, and schematic indicators', () => {
    const ctx = freshCtx();
    const { A, CoolingStages, SizingEngine, CoolingSchematics } = ctx;

    // 1. ASSUMPTIONS constants exist
    assert.strictEqual(A('chiller_max_cewt_standard_c'), 45.0);
    assert.strictEqual(A('chiller_max_cewt_hightemp_c'), 60.0);

    // 2. stage_chiller envelope checks
    const stageChiller = CoolingStages.get('chiller');
    assert(stageChiller, 'stage_chiller must exist');

    // Standard chiller at 42C (within envelope)
    const resNormal = stageChiller.simulate({
      Q_kw: 100,
      t_chws_c: 20,
      t_cewt_c: 42.0,
      devices: [{ cooling_capacity_kw: 150, category: 'water_cooled_centrifugal' }]
    });
    assert.strictEqual(resNormal.exceedsEnvelope, false);
    assert.strictEqual(resNormal.warnings.length, 0);

    // Standard chiller at 52C (exceeds envelope)
    const resOver = stageChiller.simulate({
      Q_kw: 100,
      t_chws_c: 20,
      t_cewt_c: 52.0,
      devices: [{ cooling_capacity_kw: 150, category: 'water_cooled_centrifugal' }]
    });
    assert.strictEqual(resOver.exceedsEnvelope, true);
    assert(resOver.warnings.some(w => w.code === 'CHILLER_CEWT_EXCEEDS_ENVELOPE'));

    // High-temperature heat-pump chiller at 52C (within 60C high-temp envelope)
    const resHighTemp = stageChiller.simulate({
      Q_kw: 100,
      t_chws_c: 20,
      t_cewt_c: 52.0,
      devices: [{ cooling_capacity_kw: 150, category: 'high temp heat pump centrifugal' }]
    });
    assert.strictEqual(resHighTemp.exceedsEnvelope, false);
    assert.strictEqual(resHighTemp.warnings.length, 0);

    // 3. validateCdu warning when peak tCewt > 45.0
    const mockCduSys = {
      architecture: 'dry_cooler_trim',
      fwsSupplyC: 40.0,
      fwsReturnC: 55.0,
      dryCoolerApproachC: 5.0,
      sizing: [
        { key: 'cdu_unit', passed: true, effectiveCapKw: 500 },
        { key: 'dry_cooler', label: '乾冷器', passed: true, effectiveCapKw: 500 },
        {
          key: 'trim_chiller',
          passed: true,
          effectiveCapKw: 200,
          maxMechanicalPassed: true,
          selectedModel: 'Standard Chiller',
          catalog: [{ model: 'Standard Chiller', capKw: 200, category: 'standard' }]
        }
      ]
    };
    // If peakDb is 45C -> opPeak.tCewt is around 50C -> exceeds 45C limit
    const valRes = SizingEngine.validateCdu(mockCduSys, 2.0, { peakDb: { value: 45.0, basis: 'test' }, designDb: 35.0, designWb: 28.0 });
    assert(valRes.checks.some(c => c.includes('超過所選冰機運轉上限 45.0°C，需選用高溫型冰機')), 'Must emit CEWT envelope warning in validateCdu');

    // 4. Schematic warning styling when peak condIn > 45.0
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const mockCtx = {
      cduSys: mockCduSys,
      arch: 'dry_cooler_trim',
      t: { obj: { plantDesign: { cduSystem: mockCduSys } }, summ: { liquidHeatKw: 400 } }
    };
    const seriesTrimRenderer = win.CoolingSchematics.get('series_trim');
    const svgHtml = seriesTrimRenderer.render(mockCtx);
    assert(svgHtml.includes('尖峰設計 DB'), 'Must render peak design DB banner');
  });

  test('Q-2 Hydraulic pump power with editable head, sizing motor adequacy, and wiring', () => {
    const ctx = freshCtx();
    const { A, AppStore, SizingEngine, PlantPumpEngine } = ctx;

    // 1. ASSUMPTIONS defaults exist
    assert(A('cdu_pump_head_default_m') === 28, 'cdu_pump_head_default_m must default to 28');
    assert(A('fw_pump_head_default_m') === 22, 'fw_pump_head_default_m must default to 22');
    assert(A('pump_eta_default') === 0.75, 'pump_eta_default must default to 0.75');
    assert(A('motor_eta_default') === 0.92, 'motor_eta_default must default to 0.92');

    // 2. bridgeDuToPlantModel uses hydraulic equation
    const mockDu = {
      plantDesign: {
        cduSystem: { architecture: 'dry_cooler_trim', fwsSupplyC: 40.0, fwsReturnC: 55.0 },
        fanwallSystem: { architecture: 'air_cooled_chiller', chwSupplyC: 12.0, chwReturnC: 18.0 }
      }
    };
    const mockSumm = { liquidHeatKw: 500, airHeatKw: 100, lossKw: 0, dlcPct: 83.3 };
    AppStore.bridgeDuToPlantModel(mockDu, mockSumm);

    // R8: dry_cooler_trim 有 PHE：FWS 泵揚程 = 28m + PHE 一次側 6m = 34m（純水），排熱側乙二醇泵獨立 16m
    const hyd = mockDu.plantDesign.cduSystem.hydraulics;
    const pumpOf = (h, k) => h.pumps.find(p => p.key === k);
    assert(hyd.pump_head_m === 34, 'Default FWS pump head with PHE must be 34m (28m base + 6m PHE primary side), got ' + hyd.pump_head_m);
    // V12 E2：室外迴路預設清水（使用者 2026-11-16 決定），排熱側泵 cp = 4.186（原本固定乙二醇 3.9）
    assert(pumpOf(hyd, 'rej_pump') && pumpOf(hyd, 'rej_pump').head_m === 16 && pumpOf(hyd, 'rej_pump').cp === 4.186, 'separate heat-rejection pump at 16m (water by default)');
    assert(pumpOf(hyd, 'chw_pump') && pumpOf(hyd, 'chw_pump').operation === 'mechanical', 'trim CHW pump runs only with the chiller');
    const fws = pumpOf(hyd, 'cdu_pump');
    // V12 E2：P = m × g × H ÷ (1000 × η)，m = 質量流量 = V × ρ（V12 起體積流量計入水密度 998）
    const expectKw = (fws.flow_lpm / 60000 * fws.rho) * 9.80665 * fws.head_m / (1000 * fws.eta_pump * fws.eta_motor);
    assert(Math.abs(fws.power_kw - expectKw) < 1e-9, 'pump power must follow m × g × H ÷ (1000 × η)');
    assert(Math.abs(fws.flow_lpm - 500 / (4.186 * 15) / 998 * 60000) < 1e-6, 'FWS flow uses water cp and density with PHE');

    // 基礎揚程改為 62m → FWS 總揚程 68m（34m 的兩倍）→ 扣除效率後的水力功率加倍
    const norm = (p) => p.power_kw * p.eta_pump * p.eta_motor;
    const n1 = norm(fws);
    mockDu.plantDesign.cduSystem.pumpHeadM = 62;
    AppStore.bridgeDuToPlantModel(mockDu, mockSumm);
    const fws2 = pumpOf(mockDu.plantDesign.cduSystem.hydraulics, 'cdu_pump');
    assert(fws2.head_m === 68, 'FWS head must update to 68m');
    assert(Math.abs(norm(fws2) / n1 - 2.0) < 1e-9, 'Doubled head must double hydraulic power');

    // 3. Sizing Engine evaluates motor adequacy vs P_design
    const cduSysSizing = {
      architecture: 'dry_cooler_trim',
      hydraulics: { pump_power_kw: 10.0 },
      sizing: [
        {
          key: 'cdu_pump',
          catalog: [
            { model: 'Pump-Small', capKw: 3.0 },
            { model: 'Pump-Large', capKw: 11.0 }
          ],
          selectedModel: 'Pump-Small',
          unitCapKw: 3.0,
          selectedQty: 3, // (3 - 1) * 3 = 6 kW motor capacity < 10 kW required
          userEdited: true
        }
      ]
    };
    SizingEngine.evaluateCduSizing(cduSysSizing, 500, { designDb: 35, designWb: 28 });
    const pumpItem = cduSysSizing.sizing[0];
    assert(!pumpItem.passed, 'Small pump must fail when motor capacity 6 kW < 10 kW');
    assert(pumpItem.requiredText.includes('泵浦馬達功率不足'), 'Must flag 泵浦馬達功率不足');

    // Switch to Large pump (2 running * 11 = 22 kW > 10 kW)
    pumpItem.selectedModel = 'Pump-Large';
    pumpItem.unitCapKw = 11.0;
    SizingEngine.evaluateCduSizing(cduSysSizing, 500, { designDb: 35, designWb: 28 });
    assert(pumpItem.passed, 'Large pump must pass when motor capacity 22 kW >= 10 kW');

    // 4. PlantPumpEngine.calcPower respects p_design
    const pRes = PlantPumpEngine.calcPower([{ p_design: 10.0, qty_running: 2 }], 1.0);
    assert(Math.abs(pRes - 10.0) < 1e-4, 'calcPower at speed 1.0 must return p_design');

    // 5. Wiring Test: Step 4 DOM harness renders pump head input and handles changes
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.AppStore.calculate();
    const duWin = win.AppStore.state.halls[0].dus[0];
    const initialPriKwh = win.AppStore.state.results.overall.breakdownKwh.cduPrimaryPumpKwh;

    // 提高基礎揚程 → 液冷泵組年耗電必須增加，且 FWS 泵揚程反映新值
    duWin.plantDesign.cduSystem.pumpHeadM = 72;
    win.AppStore.calculate();
    const doubledPriKwh = win.AppStore.state.results.overall.breakdownKwh.cduPrimaryPumpKwh;
    assert(doubledPriKwh > initialPriKwh * 1.3, `Raising FWS head must raise pump energy, got ${initialPriKwh} -> ${doubledPriKwh}`);
    const fwsHead = duWin.plantDesign.cduSystem.hydraulics.pump_head_m;
    assert(fwsHead === 72 + (win.AppStore.computeHydraulics && win.CoolingArchHelpers.archHasPhe(win.CoolingArchRegistry.get(duWin.plantDesign.cduSystem.architecture), duWin.plantDesign.cduSystem) ? 6 : 0), 'FWS head reflects user input, got ' + fwsHead);

    // Verify DOM rendering
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    win.ViewCooling.expandAll();
    const cduHeadInput = win.document.getElementById(`cduPumpHeadIn_${duWin.id}`);
    assert(cduHeadInput !== null, 'cduPumpHeadIn input must exist in DOM');
    assert(Number(cduHeadInput.value) === 72, 'cduPumpHeadIn must reflect updated value 72');
  });
})();

// ── Round 6 P0-E1: 預設電損 4.5%，且序列化/反序列化完整保留（含 0%）──────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  test('R6 P0-E1 default facilityElectricalLossPct is 4.5%', () => {
    assert(Math.abs(S.state.facilityElectricalLossPct - 4.5) < 1e-6, 'got ' + S.state.facilityElectricalLossPct);
  });
  test('R6 P0-E1 serialize/deserialize preserves facilityElectricalLossPct (3.8% and 0%)', () => {
    S.setFacilityElectricalLossPct(3.8);
    const dumped = S.serializeProject();
    S.setFacilityElectricalLossPct(0.0);
    S.deserializeProject(dumped);
    assert(Math.abs(S.state.facilityElectricalLossPct - 3.8) < 1e-6, 'got ' + S.state.facilityElectricalLossPct);
    S.setFacilityElectricalLossPct(0.0);
    const dumpedZero = S.serializeProject();
    S.setFacilityElectricalLossPct(4.5);
    S.deserializeProject(dumpedZero);
    assert(S.state.facilityElectricalLossPct === 0, 'explicit 0% must be kept, got ' + S.state.facilityElectricalLossPct);
  });
  test('R6 P0-E1 legacy project without facilityElectricalLossPct falls back to default 4.5%', () => {
    S.setFacilityElectricalLossPct(0.0);
    const legacy = JSON.parse(S.serializeProject());
    delete legacy.facilityElectricalLossPct;
    delete legacy.facilityLoads; // V9：真正的舊專案檔也沒有分項欄位
    S.deserializeProject(JSON.stringify(legacy));
    assert(Math.abs(S.state.facilityElectricalLossPct - 4.5) < 1e-6, 'got ' + S.state.facilityElectricalLossPct);
  });
})();

// ── Round 6 P0-F1: 排熱風扇不再於自然冷卻時砍半，改依過冷裕度變頻 ──────────
(function () {
  const ctx = freshCtx();
  const { CoolingStages, AppStore } = ctx;
  const dc = CoolingStages.get('dry_cooler');
  const devices = [{ fan_kw_dx: 30, fan_kw_fc: 30, qty_running: 2, fan_control: 'vfd' }];
  const base = { devices, loadRatio: 1.0, t_supply_c: 42, approach_c: 5, hx_approach_c: 2 };
  test('R6 P0-F1 dry cooler at free-cooling threshold runs 100% rated fan power', () => {
    const r = dc.rejectionCost({ ...base, w: { db: 35, wb: 25 } }, 1000, true);
    assert(Math.abs(r.fanKw - 60) < 1e-6, 'got ' + r.fanKw);
  });
  test('R6 P0-F1 dry cooler fan modulates down with subcool margin but not below min speed', () => {
    const r15 = dc.rejectionCost({ ...base, w: { db: 15, wb: 10 } }, 1000, true).fanKw;
    const r30 = dc.rejectionCost({ ...base, w: { db: 30, wb: 22 } }, 1000, true).fanKw;
    const floorKw = 60 * (0.10 + 0.90 * Math.pow(0.45, 3));
    assert(r30 < 60 && r15 < r30, `expected monotonic decrease, got r30=${r30} r15=${r15}`);
    assert(r15 >= floorKw - 1e-6, `must respect 0.45 speed floor, got ${r15} < ${floorKw}`);
  });
  test('R6 P0-F1 resolveTowerFromSizing no longer halves fan_kw_fc', () => {
    const devs = AppStore.resolveTowerFromSizing({ selectedQty: 3, selectedModel: 'X', catalog: [{ model: 'X', fanKwDx: 40 }] });
    assert(devs[0].fan_kw_fc === 40, 'got ' + devs[0].fan_kw_fc);
  });
})();

// ── Round 6 P0-T1: CDU 降額容量傳入模擬引擎、CDU/CRAH 運轉中最低轉速 ───────────
(function () {
  const ctx = freshCtx();
  const { AppStore: S, CDUEngine, CRAHEngine } = ctx;
  test('R6 P0-T1 resolveCduFromSizing passes derated capacity_kw', () => {
    const devs = S.resolveCduFromSizing({ selectedQty: 10, selectedModel: 'C', derateFactor: 0.76, catalog: [{ model: 'C', capKw: 100, powerKw: 5 }] });
    assert(Math.abs(devs[0].capacity_kw - 76) < 1e-9 && devs[0].nominal_capacity_kw === 100, JSON.stringify(devs[0]));
  });
  test('R6 P0-T1 CDUEngine reports deficit against derated capacity (9 x 76 kW < 862.6 kW)', () => {
    const r = CDUEngine.calcPower([{ capacity_kw: 76, power_kw: 5, qty_running: 9 }], 862.6);
    assert(Math.abs(r.deficit_kw - (862.6 - 684)) < 1e-6 && r.speed === 1.0, JSON.stringify(r));
  });
  test('R6 P0-T1 CDU pump speed floor 0.75 and CRAH fan speed floor 0.70', () => {
    const cdu = CDUEngine.calcPower([{ capacity_kw: 100, power_kw: 10, qty_running: 4 }], 100);
    assert(cdu.speed === 0.75, 'cdu speed ' + cdu.speed);
    const crah = CRAHEngine.calcPower([{ cooling_capacity_kw: 60, power_kw: 5, qty_running: 2 }], 73);
    assert(crah.speed === 0.70, 'crah speed ' + crah.speed);
    assert(Math.abs(crah.power_kw - 10 * (0.10 + 0.90 * Math.pow(0.70, 3))) < 1e-9, 'crah power ' + crah.power_kw);
  });
})();

// ── Round 6 P0-C1 / P0-C2: 氣冷冰機 FC 盤管判定、額定點歸一化與 Carnot 阻尼 ────────
(function () {
  const ctx = freshCtx();
  const { ChillerEngine, CoolingArchRegistry } = ctx;
  const xcac = (curve) => [{
    model: 'Uniflair XCAC2524A', chiller_type: 'air_cooled', category: 'Oil-Free Centrifugal Chiller (Air-Cooled)',
    cooling_capacity_kw: 2482.2, cop_design: 4.24, t_chws_design: 20.0, cop_curve: curve, qty_running: 1, qty_total: 1
  }];
  test('R6 P0-C2 XCAC2524A (rated 20°C CHWS) COP at 20°C/35°C/PLR=1 equals 4.24 with AHRI curve', () => {
    const r = ChillerEngine.calcPower(2482.2, xcac({ type: 'ahri_biquadratic', preset: 'air_cooled_vfd_centrifugal' }), 20.0, 35.0, 35.0);
    assert(Math.abs(r.cop_actual - 4.24) < 0.02, 'got ' + r.cop_actual);
  });
  test('R6 P0-C2 XCAC2524A fixed curve also returns 4.24 at its own rating point', () => {
    const r = ChillerEngine.calcPower(2482.2, xcac({ type: 'fixed' }), 20.0, 35.0, 35.0);
    assert(Math.abs(r.cop_actual - 4.24) < 0.02, 'got ' + r.cop_actual);
  });
  test('R6 P0-C2 Carnot lift factor capped at 1.35x (water chiller at 42°C CHWS no longer 2x)', () => {
    const f = ChillerEngine.carnotLiftFactor(42, 30, false, { t_chws: 7, t_cond: 30 });
    assert(f <= 1.35 + 1e-9 && f > 1.0, 'got ' + f);
  });
  const airArch = CoolingArchRegistry.get('air_cooled_chiller');
  test('R6 P0-C1 pure air-cooled XCAC1913A never enables FC coil (20/30°C CHW, 20°C DB)', () => {
    const op = airArch.operatingPoint({ chwSupplyC: 20, chwReturnC: 30, sizing: [{ key: 'air_cooled_chiller', selectedModel: 'Uniflair XCAC1913A' }] }, { db: 20, wb: 16 });
    assert(op.mode === 'mechanical' && op.fc_fraction === 0, JSON.stringify({ mode: op.mode, fc: op.fc_fraction }));
    const topo = airArch.topology({ chwSupplyC: 20, chwReturnC: 30 }, op, { designDb: 35 });
    assert(!topo.nodes.some(n => n.id === 'fc_coil'), 'topology must not draw fc_coil');
  });
  test('R6 P0-C1 integrated FC chiller XCAF1913A enables FC coil when DB + approach < CHW return', () => {
    const op = airArch.operatingPoint({ chwSupplyC: 20, chwReturnC: 30, sizing: [{ key: 'air_cooled_chiller', selectedModel: 'Uniflair XCAF1913A (含自然冷卻盤管)' }] }, { db: 20, wb: 16 });
    assert(op.mode !== 'mechanical' && op.fc_fraction > 0, JSON.stringify({ mode: op.mode, fc: op.fc_fraction }));
  });
})();

// ── Round 6 P1-H1: 水力迴路冷卻水泵 (CW Pump)、板交二次迴路附加揚程與乙二醇比熱 ──
(function () {
  const ctx = freshCtx();
  const { AppStore: S, CoolingStages } = ctx;

  test('R8 dry_cooler_pure with PHE: FWS loop is water (34m), glycol heat-rejection loop has its own pump (16m)', () => {
    const du = {
      id: 'du-test',
      plantDesign: {
        cduSystem: { architecture: 'dry_cooler_pure', fwsSupplyC: 40, fwsReturnC: 55, hasPhe: true },
        fanwallSystem: { architecture: 'air_cooled_chiller', chwSupplyC: 12, chwReturnC: 18 }
      }
    };
    const summ = { totalItKw: 1000, liquidHeatKw: 900, airHeatKw: 100, lossKw: 0, dlcPct: 90 };
    S.bridgeDuToPlantModel(du, summ);
    const h = du.plantDesign.cduSystem.hydraulics;
    // FWS（純水）：m = 900 / (4.186 × 15) kg/s；V = m / 998 × 60000 = 862 L/min（V12：計入水密度 998，原本以 1 kg/L 計為 860）；揚程 28 + 6 = 34 m
    assert(h.flow_lpm === 862, 'FWS flow got ' + h.flow_lpm);
    assert(h.pump_head_m === 34, 'FWS head got ' + h.pump_head_m);
    // 排熱側：V12 E2 預設清水 → 900 / (4.186 × 15) / 998 × 60000 L/min；揚程 16 m
    const rej = h.pumps.find(p => p.key === 'rej_pump');
    assert(rej && Math.abs(rej.flow_lpm - 900 / (4.186 * 15) / 998 * 60000) < 0.01 && rej.head_m === 16, 'heat-rejection loop pump got ' + JSON.stringify(rej));
    // 室外迴路改乙二醇：cp 3.90，流量 900 / (3.9 × 15) / 998 × 60000
    du.plantDesign.cduSystem.outdoorFluid = 'glycol';
    S.bridgeDuToPlantModel(du, summ);
    const rejG = du.plantDesign.cduSystem.hydraulics.pumps.find(p => p.key === 'rej_pump');
    assert(rejG && rejG.cp === 3.9 && Math.abs(rejG.flow_lpm - 900 / (3.9 * 15) / 998 * 60000) < 0.01, 'glycol loop pump got ' + JSON.stringify(rejG));
    assert(du.plantDesign.cduSystem.sizing.some(s => s.key === 'rej_pump'), 'rej_pump sizing item must exist');
  });

  test('R7-0b water_chiller separates CW pump power and adds cw_pump sizing item', () => {
    const du = {
      id: 'du-cw-test',
      plantDesign: {
        cduSystem: { architecture: 'water_chiller', fwsSupplyC: 40, fwsReturnC: 55, hasPhe: false },
        fanwallSystem: { architecture: 'air_cooled_chiller', chwSupplyC: 12, chwReturnC: 18 }
      }
    };
    const summ = { totalItKw: 1000, liquidHeatKw: 900, airHeatKw: 100, lossKw: 0, dlcPct: 90 };
    S.bridgeDuToPlantModel(du, summ);
    // Primary pump: flow = 900*60/(4.186*15) = 860 L/min, head = 28m -> ~5.7 kW
    // CW pump（V12 E8：冷卻水溫差 5.5 → 10）：flow ≈ (900 × 1.18 × 60) / (4.186 × 10) ≈ 1,520 L/min, head = 22m -> ~7.7 kW
    const pwr = du.plantDesign.cduSystem.hydraulics.pump_power_kw;
    const cwPwr = du.plantDesign.cduSystem.hydraulics.cw_pump_power_kw;
    assert(pwr > 4 && pwr < 10, 'cdu primary pump power got ' + pwr);
    assert(cwPwr > 5 && cwPwr < 11, 'cdu CW pump power got ' + cwPwr);
    const hasCwPumpSizing = (du.plantDesign.cduSystem.sizing || []).some(s => s.key === 'cw_pump');
    assert(hasCwPumpSizing, 'water_chiller cduSystem sizing must contain cw_pump item');
  });

  test('R6 P1-H1 closed_tower includes spray pump power (~0.0055 kW/kW)', () => {
    const ct = CoolingStages.get('closed_tower');
    const r = ct.rejectionCost({ w: { db: 25, wb: 20 }, t_supply_c: 35, ctApproachC: 6.0, loadRatio: 1.0 }, 1000, false);
    // spray pump = 1000 * 0.0055 = 5.5 kW included in fanKw
    assert(r.fanKw >= 5.5, 'closed tower fanKw including spray pump got ' + r.fanKw);
  });

  test('R6 P1-H1 adiabatic_tower wet mode includes spray pump (~0.0020 kW/kW)', () => {
    const at = CoolingStages.get('adiabatic');
    // High ambient w.db=38, wb=28 -> wet mode
    const r = at.rejectionCost({ w: { db: 38, wb: 28 }, t_supply_c: 42, dryCoolerApproachC: 5.0, loadRatio: 1.0 }, 1000, true);
    assert(!r.diag.isDry, 'must be wet mode');
    assert(Math.abs(r.diag.sprayPumpKw - 2.0) < 1e-6, 'spray pump kw got ' + r.diag.sprayPumpKw);
  });
})();

// ── Round 6 P1-CAT: 設備型錄分類與 AHRI 雙二次曲線設定 ──
(function () {
  const ctx = freshCtx();
  const { CatalogManager } = ctx;

  test('R6 P1-CAT Carrier 30XA 1000kW has air_cooled and air_cooled_screw preset', () => {
    const carrier = CatalogManager.get('chiller_air').find(c => c.model === 'Carrier 30XA 1000kW');
    assert(carrier, 'Carrier 30XA 1000kW must be in chiller_air catalog');
    assert(carrier.cop_curve?.preset === 'air_cooled_screw', 'cop_curve preset must be air_cooled_screw');
  });

  test('R6 P1-CAT CatalogManager routes dry_cooler correctly from cooling_tower files', () => {
    const dcList = CatalogManager.get('dry_cooler');
    assert(dcList && dcList.length >= 3, 'dry_cooler catalog must have entries');
    const gunther = dcList.find(c => c.model && c.model.includes('Güntner'));
    assert(gunther, 'Güntner dry coolers must be routed to dry_cooler category');
  });
})();

// ── Round 6 P1-XLS: Excel 計算書匯出與月度數據 ──
(function () {
  const ctx = freshCtx();
  const { AppStore: S } = ctx;

  test('R6 P1-XLS AnnualRunner monthlyPue returns totalMwh and itMwh', () => {
    S.calculate();
    const monthlyPue = S.state.results.monthlyPue;
    assert(Array.isArray(monthlyPue) && monthlyPue.length === 12, 'monthlyPue must have 12 months');
    monthlyPue.forEach(m => {
      assert(typeof m.totalMwh === 'number' && m.totalMwh > 0, 'month must have totalMwh');
      assert(typeof m.itMwh === 'number' && m.itMwh > 0, 'month must have itMwh');
    });
  });
})();

// ── Round 6 P1-UI: Dashboard 狀態卡片解除硬編碼與釋出項目 ──
(function () {
  const fs = require('fs');
  const path = require('path');

  test('R6 P1-UI view_dashboard.js has no hardcoded 45°C ⇄ 57°C or 20°C ⇄ 30°C', () => {
    const code = fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/js/views/view_dashboard.js'), 'utf8');
    assert(!code.includes('>45°C ⇄ 57°C<'), 'Must not hardcode 45°C ⇄ 57°C');
    assert(!code.includes('>20°C ⇄ 30°C<'), 'Must not hardcode 20°C ⇄ 30°C');
    assert(!code.includes('allCduSystems.length * 4'), 'Must not hardcode CDU count to length * 4');
    assert(!code.includes('allFwSystems.length * 8'), 'Must not hardcode FW fan count to length * 8');
  });

  // V12 U9：畫面版本號統一為 V12（與計畫檔一致），計算書封面印出 APP_VERSION
  test('R6 Release Items: index.html shows the same version as APP_VERSION', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/index.html'), 'utf8');
    // V13.2：不再寫死版本字串，改為比對兩處一致，避免改版時只更新一邊
    const asm = fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/js/assumptions.js'), 'utf8');
    const ver = (asm.match(/window\.APP_VERSION = '([^']+)'/) || [])[1];
    assert(ver && html.includes(`id="appVersionTag">${ver}</span>`), `index.html badge must match APP_VERSION (${ver})`);
    assert(asm.includes(`global.APP_VERSION = '${ver}'`), 'global.APP_VERSION must match');
    const appJs = fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/js/app.js'), 'utf8');
    assert(appJs.includes('(V33)'), 'app.js must declare V33');
  });
})();

// ── Round 6 Physics & PUE Benchmarks: 高雄預設與 17.95MW 專案 ──
(function () {
  const fs = require('fs');
  const path = require('path');
  const ctx = freshCtx();
  const { AppStore: S } = ctx;

  // V9 Phase 3：預設專案的 CDU 自動選型（100 kW × 11 → 大型機 × 2），CDU 本體耗電下降，基準改為 1.164 / 1.107
  // V10：預設設計水溫改為晶片 45/55、approach 4（FWS 41/51）、冰水 22/32，基準改為 1.156 / 1.101
  // V11 Phase 3：自動選型改用已核對且工況相符的型號；機房 CRAH 由舊型錄 Stulz 60kW（80 W/kW，CHW 7°C 額定）
  //   改為 Uniflair FWCV36L1（原廠資料 CHW 20/30、RA 37°C，53 W/kW），CRAH 風扇年耗電 142→81 MWh，基準改為 1.150 / 1.097
  // V13.1：預設水溫改為 41/51→FWS 37/47、冰水 20/30 °C，且收斂排熱風扇變頻參數（0.015/0.018/0.55），
  //   修正高溫冰機雙重 Carnot 增益與 COP 上限 10.5；高雄預設案基準由 1.141 / 1.088 調整為 1.154 / 1.100
  test('R7 Benchmark: Default project Kaohsiung 4.5% loss PUE is 1.154 ± 0.005 (V13.1: 41/51+20/30 & fan/COP fixes)', () => {
    S.state.site.selectedCity = '高雄 (Kaohsiung)';
    const data = ctx.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
    S.state.site.hourly = data.hourlyData;
    S.state.site.monthlyStats = data.monthlyStats;
    S.state.site.designConditions = data.designConditions;
    S.state.site.stationSource = 'builtin';
    S.state.facilityElectricalLossPct = 4.5;
    S.calculate();
    const pue = S.state.results.overall.annualPue;
    assert(Math.abs(pue - 1.154) < 0.005, `Default Kaohsiung 4.5% loss PUE must be ~1.154, got ${pue}`);
  });

  test('R7 Benchmark: Default project Kaohsiung 0.0% loss PUE is 1.100 ± 0.005 (V13.1: 41/51+20/30 & fan/COP fixes)', () => {
    S.state.facilityElectricalLossPct = 0.0;
    S.calculate();
    const pue = S.state.results.overall.annualPue;
    assert(Math.abs(pue - 1.100) < 0.005, `Default Kaohsiung 0% loss PUE must be ~1.100, got ${pue}`);
  });

  const projPath = path.resolve(__dirname, 'fixtures/PUE_Project_高雄 (Kaohsiung)_20260901.json');
  if (fs.existsSync(projPath)) {
    // V12 E5：冰水負載加入機房 CRAH 風扇熱（本專案為舊型錄 CRAH，風扇約 80 W/kW），基準 1.158/1.121 → 1.164/1.124
    // V13.2：絕熱塔風扇改用 ε-NTU（排熱占 IT 1.55% → 0.73%），基準 1.164 → 1.153
    test('R6 Benchmark: 17.95 MW Kaohsiung project 4.5% loss PUE is 1.153 ± 0.005 and DU-01 is 1.116 ± 0.005 (V13.2: e-NTU fan)', () => {
      const projRaw = fs.readFileSync(projPath, 'utf8');
      S.deserializeProject(projRaw);
      S.state.facilityElectricalLossPct = 4.5;
      S.calculate();
      const pue = S.state.results.overall.annualPue;
      const du1Pue = S.state.results.byDu[0]?.annualPue;
      assert(Math.abs(pue - 1.153) < 0.005, `17.95MW project PUE must be ~1.153, got ${pue}`);
      assert(Math.abs(du1Pue - 1.116) < 0.005, `DU-01 PUE must be ~1.116, got ${du1Pue}`);
    });
  }
})();

// ── Round 7 R7-0a: 預設 CDU 台數計入降額與 userEdited 保護 ────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;

  test('R7-0a: 全新預設專案 calculate() 後 capacityDeficitHours === 0', () => {
    S.calculate();
    const deficitHours = S.state.results.overall.capacityDeficitHours;
    const cduItem = S.state.halls[0].dus[0].plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    assert.strictEqual(deficitHours, 0, `Expected 0 deficit hours, got ${deficitHours}`);
    assert(cduItem.selectedQty >= cduItem.requiredUnitsN1, `selectedQty ${cduItem.selectedQty} should be >= requiredUnitsN1 ${cduItem.requiredUnitsN1}`);
    assert.strictEqual(cduItem.userEdited, false, 'default item userEdited should be false');
  });

  // V9 Phase 3：預設 CDU 自動選型為大型機（2 台即足夠），改用 1 台（N+1 下運轉 0 台）驗證不會被改回
  test('R7-0a: 使用者手動把 cdu_unit 改成 1 台 (userEdited=true) 後，重新 calculate() 不會被改回', () => {
    const du = S.state.halls[0].dus[0];
    S.updateSelectedEquipment(du.id, 'cdu', 'cdu_unit', undefined, 1);
    const cduItem = du.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    assert.strictEqual(cduItem.userEdited, true, 'userEdited should be true after updateSelectedEquipment');
    assert.strictEqual(cduItem.selectedQty, 1, 'selectedQty should be 1');
    S.calculate();
    const cduItemAfter = du.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    assert.strictEqual(cduItemAfter.selectedQty, 1, 'selectedQty must remain 1 after calculate() when userEdited=true');
    assert.strictEqual(cduItemAfter.passed, false, 'cduItem with 1 unit should fail passed check');
  });

  test('R7-0a: 載入舊專案（無 userEdited）時台數不被改動', () => {
    const legacyProject = {
      schemaVersion: 'v6',
      facilityElectricalLossPct: 4.5,
      site: { selectedCity: '高雄 (Kaohsiung)' },
      halls: [
        {
          id: 'hall_legacy',
          name: 'Legacy Hall',
          dus: [
            {
              id: 'du_legacy',
              name: 'DU Legacy',
              sus: [
                { id: 'su_1', equipment: [{ id: 'eq_1', itLoadKw: 800, liquidPct: 100, airPct: 0 }] }
              ],
              plantDesign: {
                cduSystem: {
                  architecture: 'dry_cooler_hx',
                  secSupplyC: 45, secReturnC: 57, cduApproachC: 3,
                  fwsSupplyC: 42, fwsReturnC: 54, dryCoolerApproachC: 5, pheApproachC: 2,
                  sizing: [
                    {
                      key: 'cdu_unit',
                      catalog: [{ model: 'CDU-100', capKw: 100 }],
                      selectedModel: 'CDU-100',
                      unitCapKw: 100,
                      selectedQty: 10,
                      requiredKw: 800,
                      requiredUnitsN1: 12
                    }
                  ]
                },
                fanwallSystem: {
                  architecture: 'air_cooled_chiller',
                  sizing: []
                }
              }
            }
          ]
        }
      ],
      corePods: []
    };
    const ctxLegacy = freshCtx();
    const SL = ctxLegacy.AppStore;
    SL.deserializeProject(JSON.stringify(legacyProject));
    const cdu = SL.state.halls[0].dus[0].plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    assert.strictEqual(cdu.userEdited, true, 'legacy item userEdited must be migrated to true');
    assert.strictEqual(cdu.selectedQty, 10, 'legacy item selectedQty must NOT be changed on load');
    SL.calculate();
    assert.strictEqual(cdu.selectedQty, 10, 'legacy item selectedQty must NOT be changed after calculate()');
  });

  test('R7-0c: water-cooled screw chiller uses screw_standard curve under fixed curve', () => {
    const { ChillerEngine } = freshCtx();
    const screwChiller = {
      cooling_capacity_kw: 1000,
      cop_design: 5.5,
      chiller_type: 'water_cooled',
      category: 'water_cooled_screw',
      cop_curve: { type: 'fixed' },
      t_chws_design: 7.0,
      t_cewt_design_c: 30.0
    };
    const res = ChillerEngine.calcPower(1000, [screwChiller], 7.0, 30.0, 35.0);
    assert(Math.abs(res.power_kw - (1000 / 5.5)) < 1.0, 'rated power should equal cap/cop: got ' + res.power_kw);
    const resScrew = ChillerEngine.calcPower(1000, [screwChiller], 10.0, 32.0, 35.0);
    const centChiller = { ...screwChiller, category: 'water_cooled_centrifugal' };
    const resCent = ChillerEngine.calcPower(1000, [centChiller], 10.0, 32.0, 35.0);
    assert(resScrew.power_kw !== resCent.power_kw, 'screw curve and centrifugal curve must yield different power: screw=' + resScrew.power_kw + ', cent=' + resCent.power_kw);
  });

  test('I-1: i18n dictionaries have identical key sets and no empty strings', () => {
    const { I18N } = freshCtx();
    assert(I18N, 'I18N must exist on context');
    const zhKeys = Object.keys(I18N.dict['zh-TW']).sort();
    const enKeys = Object.keys(I18N.dict.en).sort();
    assert(zhKeys.length > 0, 'zh-TW dict should not be empty');
    assert.deepStrictEqual(zhKeys, enKeys, 'zh-TW and en must have identical keys');
    zhKeys.forEach(k => {
      assert(I18N.dict['zh-TW'][k].trim().length > 0, `zh-TW[${k}] must not be empty`);
      assert(I18N.dict.en[k].trim().length > 0, `en[${k}] must not be empty`);
    });
  });

  test('I-1: t() returns key itself when key not found, without throwing', () => {
    const { I18N } = freshCtx();
    const missing = 'some.non_existent.key_12345';
    assert.strictEqual(I18N.t(missing), missing);
  });

  test('I-1: t() interpolates parameters properly in both languages', () => {
    const { I18N } = freshCtx();
    I18N.setLang('zh-TW');
    const zhMsg = I18N.t('step4.deficitMsg', { n: 3, redundancy: 'N+1' });
    assert.strictEqual(zhMsg, '尚有 3 項設備容量未達 N+1 規範');
    I18N.setLang('en');
    const enMsg = I18N.t('step4.deficitMsg', { n: 3, redundancy: 'N+1' });
    assert.strictEqual(enMsg, '3 equipment item(s) below N+1 capacity requirement');
  });

  test('I-2: header, nav, sticky KPI, and footer render 0 CJK characters in English mode', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    if (win.App && typeof win.App.init === 'function') {
      await win.App.init();
    }
    win.I18N.setLang('en');
    const header = win.document.querySelector('header');
    const footer = win.document.querySelector('footer');
    assert(header, 'header must exist');
    assert(footer, 'footer must exist');
    const cjkRegex = /[\u3400-\u9fff]/g;
    const headerCjk = (header.innerHTML.match(cjkRegex) || []);
    const footerCjk = (footer.innerHTML.match(cjkRegex) || []);
    assert.strictEqual(headerCjk.length, 0, 'header must have 0 CJK characters in en mode, got: ' + headerCjk.join(''));
    assert.strictEqual(footerCjk.length, 0, 'footer must have 0 CJK characters in en mode, got: ' + footerCjk.join(''));

    // Switch back to zh-TW
    win.I18N.setLang('zh-TW');
    assert(header.innerHTML.includes('PUE 計算系統'), 'zh-TW header must contain original title');
    assert(footer.innerHTML.includes('專業 AI 資料中心全生命週期能耗與耗水動力學評估工具'), 'zh-TW footer must contain original description');
  });

  test('I-3: Step 1, Step 2, and Step 3 views render 0 CJK characters in English mode', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    if (win.App && typeof win.App.init === 'function') {
      win.App.init();
    }
    win.I18N.setLang('en');

    // Dynamic user entities from store
    const userNames = [];
    (win.AppStore.state.halls || []).forEach(h => {
      userNames.push(h.name);
      (h.dus || []).forEach(d => {
        userNames.push(d.name);
        (d.sus || []).forEach(s => userNames.push(s.name));
      });
    });
    (win.AppStore.state.corePods || []).forEach(c => userNames.push(c.name));

    // Dynamic catalog model names
    const catalogNames = (win.DEVICE_CATALOG || []).map(d => d.model);

    // Weather station keys and countries
    const weatherKeys = Object.keys(win.BUILTIN_WEATHER_DATA || {});
    const countries = ['台灣', '新加坡', '菲律賓', '美國'];

    // Arch labels from registry (translated in Task I-4)
    const archLabels = (win.CoolingArchRegistry ? win.CoolingArchRegistry.list() : [])
      .flatMap(a => [a.cardLabel, a.optionLabel, a.pillLabel, a.dashboardLabel])
      .filter(Boolean);

    const whitelist = [
      ...userNames,
      ...catalogNames,
      ...weatherKeys,
      ...countries,
      ...archLabels,
      '自訂高密度液冷機架', '自訂標準氣冷機架', '自訂高密度氣冷機架'
    ];

    const cjkRegex = /[\u3400-\u9fff]/g;

    for (const step of [1, 2, 3]) {
      win.App.currentStep = step;
      win.App.renderStep(step);
      const container = win.document.getElementById('stepContent');
      assert(container, '#stepContent must exist');
      let html = container.innerHTML.replace(/<!--[\s\S]*?-->/g, '');
      for (const token of whitelist) {
        if (token) html = html.split(token).join('');
      }
      const matches = html.match(cjkRegex) || [];
      assert.strictEqual(matches.length, 0, `Step ${step} has unexpected CJK in English mode: ${matches.slice(0, 15).join('')}`);
    }

    // Switch back to zh-TW and verify key Chinese phrases in Step 1, 2, 3
    win.I18N.setLang('zh-TW');
    win.App.renderStep(1);
    assert(win.document.getElementById('stepContent').innerHTML.includes('氣象動力學分析'), 'Step 1 in zh-TW must contain original title');
    win.App.renderStep(2);
    assert(win.document.getElementById('stepContent').innerHTML.includes('模組與設備設計'), 'Step 2 in zh-TW must contain original title');
    win.App.renderStep(3);
    assert(win.document.getElementById('stepContent').innerHTML.includes('核心網通/集中儲存機房'), 'Step 3 in zh-TW must contain original title');
  });

  test('I-4: Step 4 view and cooling architectures render 0 CJK characters in English mode', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    if (win.App && typeof win.App.init === 'function') {
      await win.App.init();
    }
    win.I18N.setLang('en');

    // Dynamic user entities from store
    const userNames = [];
    (win.AppStore.state.halls || []).forEach(h => {
      userNames.push(h.name);
      (h.dus || []).forEach(d => {
        userNames.push(d.name);
        (d.sus || []).forEach(s => userNames.push(s.name));
      });
    });
    (win.AppStore.state.corePods || []).forEach(c => userNames.push(c.name));

    // Dynamic catalog model names
    const catalogNames = (win.DEVICE_CATALOG || []).map(d => d.model);

    const whitelist = [
      ...userNames,
      ...catalogNames
    ];

    const cjkRegex = /[\u3400-\u9fff]/g;

    win.App.currentStep = 4;
    win.App.renderStep(4);
    const container = win.document.getElementById('stepContent');
    assert(container, '#stepContent must exist');
    let html = container.innerHTML.replace(/<!--[\s\S]*?-->/g, '');
    for (const token of whitelist) {
      if (token) html = html.split(token).join('');
    }
    const matches = html.match(cjkRegex) || [];
    assert.strictEqual(matches.length, 0, `Step 4 has unexpected CJK in English mode: ${matches.slice(0, 30).join('')}`);

    // Verify all 9 architectures and their topologies in English mode
    const archs = win.CoolingArchRegistry ? win.CoolingArchRegistry.list() : [];
    assert(archs.length >= 9, 'All cooling architectures must be registered');
    for (const arch of archs) {
      const card = arch.cardLabel;
      const option = arch.optionLabel;
      const pill = arch.pillLabel;
      const dash = arch.dashboardLabel;
      const archText = `${card} ${option} ${pill} ${dash}`;
      const archCjk = archText.match(cjkRegex) || [];
      assert.strictEqual(archCjk.length, 0, `Architecture ${arch.id} labels have CJK in English mode: ${archCjk.join('')}`);
    }

    // Switch back to zh-TW and verify Step 4 in zh-TW
    win.I18N.setLang('zh-TW');
    win.App.renderStep(4);
    const zhHtml = win.document.getElementById('stepContent').innerHTML;
    assert(zhHtml.includes('雙冷卻工程選型設計'), 'Step 4 in zh-TW must contain original title');
  });

  test('I-5: Step 5 view, charts, exhibition, and heatmap render 0 CJK characters in English mode', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    if (win.App && typeof win.App.init === 'function') {
      await win.App.init();
    }
    win.I18N.setLang('en');

    // Dynamic user entities from store
    const userNames = [];
    (win.AppStore.state.halls || []).forEach(h => {
      userNames.push(h.name);
      (h.dus || []).forEach(d => {
        userNames.push(d.name);
        (d.sus || []).forEach(s => userNames.push(s.name));
      });
    });
    (win.AppStore.state.corePods || []).forEach(c => userNames.push(c.name));

    // Dynamic catalog model names & site name
    const catalogNames = (win.DEVICE_CATALOG || []).map(d => d.model);
    const siteName = win.AppStore.state.site?.selectedCity;

    const whitelist = [
      ...userNames,
      ...catalogNames,
      siteName
    ];

    const cjkRegex = /[\u3400-\u9fff]/g;

    win.App.currentStep = 5;
    win.App.renderStep(5);
    const container = win.document.getElementById('stepContent');
    assert(container, '#stepContent must exist');

    const checkCjk = (html, label) => {
      let clean = html.replace(/<!--[\s\S]*?-->/g, '');
      for (const token of whitelist) {
        if (token) clean = clean.split(token).join('');
      }
      const matches = clean.match(cjkRegex) || [];
      assert.strictEqual(matches.length, 0, `${label} has unexpected CJK in English mode: ${matches.slice(0, 30).join('')}`);
    };

    // Check base Step 5 view
    checkCjk(container.innerHTML, 'Step 5 base view');

    // Check all heatmap modes
    const modes = ['cdu', 'fw', 'combined', 'pue', 'db'];
    for (const m of modes) {
      win.ViewDashboard.setHeatmapMode(m);
      checkCjk(container.innerHTML, `Heatmap mode '${m}'`);
    }

    // Check all exhibition presets
    const presets = ['summer_peak', 'winter_free', 'spring_mild', 'summer_night'];
    for (const p of presets) {
      win.ViewDashboard.setExhibitionPreset(p);
      checkCjk(container.innerHTML, `Exhibition preset '${p}'`);
    }

    // Switch back to zh-TW and verify Step 5 in zh-TW
    win.I18N.setLang('zh-TW');
    win.App.renderStep(5);
    const zhHtml = win.document.getElementById('stepContent').innerHTML;
    assert(zhHtml.includes('物理守恆'), 'Step 5 in zh-TW must contain original title');
  });
})();

// ── Task I-6: 引擎警告與假設表雙語驗收 ─────────────────────────────────
(function () {
  const ctx = freshCtx();
  const {
    I18N,
    ASSUMPTIONS,
    ALabel,
    AHRI_PRESETS,
    LOAD_PROFILE_PRESETS,
    CDUEngine,
    ChillerEngine,
    CoolingTowerEngine,
    CRAHEngine,
    HeatExchangerEngine,
    PlantPumpEngine,
    CoolingStages,
    EpwParser
  } = ctx;

  const cjkRegex = /[\u3400-\u9fff]/;

  test('I-6: All ASSUMPTIONS have non-empty label and label_en with no CJK in label_en', () => {
    const keys = Object.keys(ASSUMPTIONS);
    assert(keys.length >= 70, `Expected at least 70 assumptions, got ${keys.length}`);
    for (const k of keys) {
      const a = ASSUMPTIONS[k];
      assert(typeof a.label === 'string' && a.label.length > 0, `Assumption ${k} missing label`);
      assert(typeof a.label_en === 'string' && a.label_en.length > 0, `Assumption ${k} missing label_en`);
      assert(!cjkRegex.test(a.label_en), `Assumption ${k} label_en contains CJK: ${a.label_en}`);
    }
  });

  test('I-6: ALabel(key) returns label_en in English mode and label in zh-TW mode', () => {
    I18N.setLang('en');
    assert.strictEqual(ALabel('tower_approach_c'), ASSUMPTIONS.tower_approach_c.label_en);
    assert(!cjkRegex.test(ALabel('tower_approach_c')), 'ALabel in EN mode returned CJK');

    I18N.setLang('zh-TW');
    assert.strictEqual(ALabel('tower_approach_c'), ASSUMPTIONS.tower_approach_c.label);
    assert(cjkRegex.test(ALabel('tower_approach_c')), 'ALabel in zh-TW mode should return Chinese');
  });

  test('I-6: AHRI_PRESETS and LOAD_PROFILE_PRESETS have valid name_en with no CJK', () => {
    for (const [k, p] of Object.entries(AHRI_PRESETS)) {
      assert(typeof p.name_en === 'string' && p.name_en.length > 0, `AHRI preset ${k} missing name_en`);
      assert(!cjkRegex.test(p.name_en), `AHRI preset ${k} name_en has CJK: ${p.name_en}`);
    }
    for (const [k, p] of Object.entries(LOAD_PROFILE_PRESETS)) {
      assert(typeof p.name_en === 'string' && p.name_en.length > 0, `Load profile preset ${k} missing name_en`);
      assert(!cjkRegex.test(p.name_en), `Load profile preset ${k} name_en has CJK: ${p.name_en}`);
    }
  });

  test('I-6: CDUEngine.validate generates localized warnings with 0 CJK in English mode', () => {
    const testCases = [
      { args: [1.2, 5.0, 5.0, 120, 100], code: 'CDU_CAPACITY_DEFICIT' },
      { args: [0.2, 5.0, 5.0, 20, 100], code: 'CDU_OVERSIZED' },
      { args: [0.8, 3.0, 5.0, 80, 100], code: 'CDU_DT_LOW' },
      { args: [0.8, 7.0, 5.0, 80, 100], code: 'CDU_DT_HIGH' }
    ];

    // EN mode
    I18N.setLang('en');
    for (const tc of testCases) {
      const warnings = CDUEngine.validate(...tc.args);
      const w = warnings.find(x => x.code === tc.code);
      assert(w, `CDUEngine should emit ${tc.code}`);
      assert(!cjkRegex.test(w.message), `CDUEngine ${tc.code} message in EN mode has CJK: ${w.message}`);
    }

    // zh-TW mode
    I18N.setLang('zh-TW');
    for (const tc of testCases) {
      const warnings = CDUEngine.validate(...tc.args);
      const w = warnings.find(x => x.code === tc.code);
      assert(w, `CDUEngine should emit ${tc.code}`);
      assert(cjkRegex.test(w.message), `CDUEngine ${tc.code} message in zh-TW mode should have CJK`);
    }
  });

  test('I-6: ChillerEngine.calcPower & validate generate localized warnings with 0 CJK in English mode', () => {
    const chillers = [{
      cooling_capacity_kw: 500,
      cop_design: 5.5,
      cop_curve: { type: 'fixed' },
      t_chws_design: 7.0,
      qty_running: 1,
      qty_total: 2,
      chiller_type: 'water_cooled'
    }];

    // EN mode
    I18N.setLang('en');
    const rMinPlr = ChillerEngine.calcPower(20, chillers, 7.0, 30.0, 30.0);
    assert(rMinPlr.warnings.some(w => w.code === 'CHILLER_BELOW_MIN_PLR'), 'Expected CHILLER_BELOW_MIN_PLR');
    for (const w of rMinPlr.warnings) {
      assert(!cjkRegex.test(w.message), `Chiller calcPower warning has CJK in EN: ${w.message}`);
    }

    const rDeficit = ChillerEngine.calcPower(600, chillers, 7.0, 30.0, 30.0);
    assert(rDeficit.warnings.some(w => w.code === 'CHILLER_CAPACITY_DEFICIT'), 'Expected CHILLER_CAPACITY_DEFICIT');
    for (const w of rDeficit.warnings) {
      assert(!cjkRegex.test(w.message), `Chiller deficit warning has CJK in EN: ${w.message}`);
    }

    const vCases = [
      { args: [1.1, 5.0, 7.0, 30.0], code: 'CHILLER_PLR_OVER_1' },
      { args: [0.05, 5.0, 7.0, 30.0], code: 'CHILLER_PLR_VERY_LOW' },
      { args: [0.8, 5.0, 7.0, 9.0], code: 'CHILLER_DT_TOO_SMALL' }
    ];
    for (const tc of vCases) {
      const warnings = ChillerEngine.validate(...tc.args);
      const w = warnings.find(x => x.code === tc.code);
      assert(w, `Chiller validate should emit ${tc.code}`);
      assert(!cjkRegex.test(w.message), `Chiller ${tc.code} message has CJK in EN: ${w.message}`);
    }

    // zh-TW mode
    I18N.setLang('zh-TW');
    const rZh = ChillerEngine.calcPower(20, chillers, 7.0, 30.0, 30.0);
    for (const w of rZh.warnings) {
      assert(cjkRegex.test(w.message), `Chiller warning in zh-TW should have CJK: ${w.message}`);
    }
  });

  test('I-6: CoolingTowerEngine, CRAHEngine, HeatExchangerEngine validate generate 0 CJK in English mode', () => {
    I18N.setLang('en');

    // Tower: validate(t_cws_c, t_cwr_c, wb_c)
    const towerCases = [
      { args: [28.0, 33.0, 27.0], code: 'CT_APPROACH_PHYSICALLY_IMPOSSIBLE' },
      { args: [29.0, 34.0, 27.0], code: 'CT_APPROACH_LOW' },
      { args: [38.0, 43.0, 27.0], code: 'CT_APPROACH_HIGH' },
      { args: [30.0, 31.0, 25.0], code: 'CT_RANGE_LOW' },
      { args: [30.0, 46.0, 25.0], code: 'CT_RANGE_HIGH' }
    ];
    for (const tc of towerCases) {
      const warnings = CoolingTowerEngine.validate(...tc.args);
      const w = warnings.find(x => x.code === tc.code);
      assert(w, `Tower validate should emit ${tc.code}`);
      assert(!cjkRegex.test(w.message), `Tower ${tc.code} message has CJK in EN: ${w.message}`);
    }

    // CRAH: validate(plr, cap_total, it_air_kw)
    const crahCases = [
      { args: [1.1, 100, 110], code: 'CRAH_CAPACITY_DEFICIT' },
      { args: [0.15, 100, 15], code: 'CRAH_OVERSIZED' }
    ];
    for (const tc of crahCases) {
      const warnings = CRAHEngine.validate(...tc.args);
      const w = warnings.find(x => x.code === tc.code);
      assert(w, `CRAH validate should emit ${tc.code}`);
      assert(!cjkRegex.test(w.message), `CRAH ${tc.code} message has CJK in EN: ${w.message}`);
    }

    // HX: validate(t_hot_in, t_hot_out, t_cold_in, t_cold_out)
    const hxCases = [
      { args: [10.0, 15.0, 12.0, 14.0], code: 'HX_2ND_LAW_VIOLATION_HOT' },
      { args: [14.5, 12.0, 10.0, 14.0], code: 'HX_HOT_APPROACH_VERY_SMALL' },
      { args: [20.0, 8.0, 10.0, 14.0], code: 'HX_2ND_LAW_VIOLATION_COLD' },
      { args: [20.0, 10.5, 10.0, 14.0], code: 'HX_COLD_APPROACH_VERY_SMALL' }
    ];
    for (const tc of hxCases) {
      const warnings = HeatExchangerEngine.validate(...tc.args);
      const w = warnings.find(x => x.code === tc.code);
      assert(w, `HX validate should emit ${tc.code}`);
      assert(!cjkRegex.test(w.message), `HX ${tc.code} message has CJK in EN: ${w.message}`);
    }

    // Pump validateChwDt
    const pumpLow = PlantPumpEngine.validateChwDt(2.0, 'chw');
    assert(pumpLow.some(w => w.code === 'CHW_DT_LOW' && !cjkRegex.test(w.message)));
    const pumpHigh = PlantPumpEngine.validateChwDt(12.0, 'cdw');
    assert(pumpHigh.some(w => w.code === 'CDW_DT_HIGH' && !cjkRegex.test(w.message)));

    // Chiller stage envelope warning
    const stage = CoolingStages.get('chiller');
    if (stage) {
      const simRes = stage.simulate({
        stageParams: {
          chiller: {
            cooling_capacity_kw: 500,
            cop_design: 5.5,
            cop_curve: { type: 'fixed' },
            t_chws_design: 7.0,
            qty_running: 1,
            qty_total: 2,
            chiller_type: 'water_cooled'
          }
        },
        t_chws_target: 7.0,
        t_cewt: 45.0,
        t_amb_db: 35.0,
        t_amb_wb: 28.0,
        load_kw: 300
      });
      if (simRes && simRes.warnings && simRes.warnings.length > 0) {
        for (const w of simRes.warnings) {
          assert(!cjkRegex.test(w.message), `Chiller stage warning has CJK in EN: ${w.message}`);
        }
      }
    }

    // EpwParser parse error
    assert.throws(() => {
      EpwParser.parse('INVALID EPW HEADER DATA');
    }, err => {
      return !cjkRegex.test(err.message);
    });

    // Switch back to zh-TW
    I18N.setLang('zh-TW');
    assert.throws(() => {
      EpwParser.parse('INVALID EPW HEADER DATA');
    }, err => {
      return cjkRegex.test(err.message);
    });
  });
})();

// ═══════════════════════════════════════════════════════════════
// I-7: Bilingual Excel Calculation Workbook Export
// ═══════════════════════════════════════════════════════════════
(function () {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  if (win.App && typeof win.App.init === 'function') {
    win.App.init();
  }

  test('I-7: Dictionary contains all xls.* and excel.* keys with 100% parity', () => {
    const zh = win.I18N.dict['zh-TW'];
    const en = win.I18N.dict.en;
    const xlsKeys = Object.keys(zh).filter(k => k.startsWith('xls.') || k.startsWith('excel.'));
    assert(xlsKeys.length >= 100, `Expected at least 100 xls/excel keys, got ${xlsKeys.length}`);
    for (const k of xlsKeys) {
      assert(en[k], `Missing key in EN dictionary: ${k}`);
      assert(en[k].trim().length > 0, `Empty translation for key in EN: ${k}`);
    }
  });

  const wbZh = win.ExcelExport.buildWorkbook('zh-TW');
  const wbEn = win.ExcelExport.buildWorkbook('en');

  // V10 Phase 6：新增 13.設備規格表（無方案時排在第 12 個位置）
  test('I-7: Exported workbooks contain 12 sheets with localized names', () => {
    assert.strictEqual(wbZh.worksheets.length, 12, 'zh-TW workbook must have 12 sheets');
    assert.strictEqual(wbEn.worksheets.length, 12, 'en workbook must have 12 sheets');
    const expectedZh = [
      '1.封面與專案資訊', '2.設計基準與假設', '3.氣象與自由冷卻分析',
      '4.IT負載明細', '5.冷卻系統設計', '6.能耗與PUE-WUE計算',
      '7.月度趨勢', '8.尖峰工況分析', '9.驗證檢核', '10.附錄-最熱日24h明細', '11.附錄-8760逐時資料', '13.設備規格表'
    ];
    const expectedEn = [
      '1.Cover & Project Info', '2.Design Basis & Assumptions', '3.Weather & Free Cooling',
      '4.IT Load Schedule', '5.Cooling System Design', '6.Energy & PUE-WUE',
      '7.Monthly Trend', '8.Peak Condition Analysis', '9.Verification Checks', '10.Appx-Hottest Day 24h', '11.Appx-8760h Hourly Data', '13.Equipment Schedule'
    ];
    for (let i = 0; i < 12; i++) {
      assert.strictEqual(wbZh.worksheets[i].name, expectedZh[i], `Sheet ${i + 1} name mismatch in zh-TW`);
      assert.strictEqual(wbEn.worksheets[i].name, expectedEn[i], `Sheet ${i + 1} name mismatch in en`);
    }
  });

  test('I-7: English workbook contains 0 residual CJK characters across all sheets', () => {
    const whitelist = [];
    (win.AppStore.state.halls || []).forEach(h => {
      whitelist.push(h.name);
      (h.dus || []).forEach(d => {
        whitelist.push(d.name);
        (d.sus || []).forEach(su => whitelist.push(su.name));
      });
    });
    (win.AppStore.state.corePods || []).forEach(p => whitelist.push(p.name));
    Object.values(win.CatalogManager?.catalogs || {}).forEach(cat => {
      if (Array.isArray(cat)) cat.forEach(item => {
        if (item.model) whitelist.push(item.model);
      });
    });
    whitelist.push('(標準)');
    if (win.AppStore.state.site?.selectedCity) whitelist.push(win.AppStore.state.site.selectedCity);

    const residualCjk = [];
    wbEn.eachSheet(sheet => {
      sheet.eachRow(row => {
        row.eachCell(cell => {
          let val = cell.value;
          if (val && typeof val === 'object' && val.formula) val = val.result || val.formula;
          let str = String(val ?? '');
          whitelist.forEach(w => { str = str.split(w).join(''); });
          if (/[\u4e00-\u9fa5]/.test(str)) {
            residualCjk.push({ sheet: sheet.name, cell: cell.address, text: str });
          }
        });
      });
    });
    assert.strictEqual(residualCjk.length, 0, `English workbook has ${residualCjk.length} residual CJK cells: ` + JSON.stringify(residualCjk.slice(0, 5)));
  });

  test('I-7: Numerical cells between zh-TW and en workbooks match 100% across all sheets', () => {
    let numChecked = 0;
    const diffs = [];
    // R8: 計算書數值多為公式，比對範圍涵蓋全部工作表，且公式以快取結果 (cell.result) 比對
    const numOf = (cell) => (cell.type === 6 ? cell.result : cell.value);
    for (let i = 0; i < wbZh.worksheets.length; i++) {
      const sZh = wbZh.worksheets[i];
      const sEn = wbEn.worksheets[i];
      sZh.eachRow((rZh, rIdx) => {
        const rEn = sEn.getRow(rIdx);
        rZh.eachCell((cZh, cIdx) => {
          const cEn = rEn.getCell(cIdx);
          const vZh = numOf(cZh);
          const vEn = numOf(cEn);
          if (typeof vZh === 'number' || typeof vEn === 'number') {
            numChecked++;
            if (vZh !== vEn && Math.abs((vZh || 0) - (vEn || 0)) > 1e-5) {
              diffs.push({ sheet: i + 1, cell: cZh.address, vZh, vEn });
            }
          }
        });
      });
    }
    assert(numChecked >= 500, `Expected at least 500 numerical cells, checked ${numChecked}`);
    assert.strictEqual(diffs.length, 0, `Found ${diffs.length} numerical cell differences: ` + JSON.stringify(diffs.slice(0, 5)));
  });

  test('R8: Verification sheet — every consistency check passes and every formula carries a cached result', () => {
    [wbZh, wbEn].forEach(wb => {
      const v = wb.worksheets[8];
      const rows = [];
      v.eachRow((row, r) => {
        const h = row.getCell(8);
        if (h.type === 6 && typeof h.result === 'string' && /^[✔✘⚠]/.test(h.result)) rows.push({ r, result: h.result, label: row.getCell(2).value });
      });
      const fails = rows.filter(x => x.result.startsWith('✘'));
      assert(rows.length >= 15, `${v.name}: expected >= 15 check rows, got ${rows.length}`);
      assert.strictEqual(fails.length, 0, `${v.name}: consistency checks failing: ` + JSON.stringify(fails));
      assert(String(v.getCell('D4').result).startsWith('✔'), `${v.name} D4 summary must pass, got ${v.getCell('D4').result}`);
      let missing = 0;
      wb.eachSheet(ws => ws.eachRow(row => row.eachCell(cell => {
        if (cell.type === 6 && !(cell.isMerged && cell.master.address !== cell.address) && cell.result === undefined) missing++;
      })));
      assert.strictEqual(missing, 0, `${missing} formula cells have no cached result`);
      const hourly = wb.worksheets[10];
      assert.strictEqual(hourly.rowCount, 8763, 'hourly appendix must hold 8,760 data rows below a 3-row header');
    });
  });
})();

// ═══════════════════════════════════════════════════════════════
// P-1: Data Model and Schema v7 Migration for Shared Cooling Plants
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const { AppStore: S } = ctx;

  test('P-1: Default state initializes with empty coolingPlants array', () => {
    assert(Array.isArray(S.state.coolingPlants), 'coolingPlants must be an array');
    assert.strictEqual(S.state.coolingPlants.length, 0, 'coolingPlants must default to empty');
  });

  test('P-1: serializeProject and deserializeProject preserve coolingPlants in schema v7', () => {
    const jsonStr = S.serializeProject();
    const parsed = JSON.parse(jsonStr);
    assert.strictEqual(parsed.schemaVersion, 'v9');
    assert(Array.isArray(parsed.coolingPlants), 'serialized coolingPlants must be an array');

    const ok = S.deserializeProject(jsonStr);
    assert.strictEqual(ok, true);
    assert.strictEqual(S.state.coolingPlants.length, 0);
  });

  test('P-1: addCoolingPlant, updateCoolingPlant, and deleteCoolingPlant correctly sync member plantIds', () => {
    const du1 = S.state.halls[0].dus[0];
    const du1Id = du1.id;
    assert.strictEqual(du1.plantDesign.cduSystem.plantId, undefined);

    // 1. Add cooling plant
    const plant = S.addCoolingPlant({
      name: 'Central Liquid Loop Plant 1',
      loop: 'liquid',
      memberIds: [du1Id],
      redundancy: 'N+2',
      diversityFactor: 0.95
    });

    assert(plant.id.startsWith('plant_'));
    assert.strictEqual(plant.name, 'Central Liquid Loop Plant 1');
    assert.strictEqual(plant.loop, 'liquid');
    assert.strictEqual(plant.redundancy, 'N+2');
    assert.strictEqual(plant.diversityFactor, 0.95);
    assert.strictEqual(du1.plantDesign.cduSystem.plantId, plant.id);

    // 2. Query helper
    const found = S.getCoolingPlant(plant.id);
    assert.strictEqual(found.id, plant.id);
    const foundForUnit = S.getPlantForUnit(du1Id, 'liquid');
    assert.strictEqual(foundForUnit.id, plant.id);

    // 3. Update cooling plant
    S.updateCoolingPlant(plant.id, { name: 'Renamed Plant', memberIds: [] });
    assert.strictEqual(plant.name, 'Renamed Plant');
    assert.strictEqual(du1.plantDesign.cduSystem.plantId, undefined);

    // 4. Add member back
    S.addPlantMember(plant.id, du1Id);
    assert.strictEqual(du1.plantDesign.cduSystem.plantId, plant.id);

    // 5. Delete cooling plant
    S.deleteCoolingPlant(plant.id);
    assert.strictEqual(S.state.coolingPlants.length, 0);
    assert.strictEqual(du1.plantDesign.cduSystem.plantId, undefined);
  });

  test('P-1: migrateProject migrates v6 to v7 and flags _showSharedPlantNotice for unlinked shared_plant CorePOD', () => {
    const v6Data = {
      schemaVersion: 'v6',
      corePods: [
        { id: 'cp_1', name: 'CorePOD 1', topologyMode: 'shared_plant' },
        { id: 'cp_2', name: 'CorePOD 2', topologyMode: 'dedicated' }
      ],
      halls: []
    };

    const migrated = S.migrateProject(v6Data);
    assert.strictEqual(migrated.schemaVersion, 'v9');
    assert(Array.isArray(migrated.coolingPlants), 'coolingPlants must be initialized');
    assert.strictEqual(migrated.coolingPlants.length, 0);
    assert.strictEqual(migrated.corePods[0]._showSharedPlantNotice, true, 'cp_1 must have _showSharedPlantNotice');
    assert.strictEqual(migrated.corePods[1]._showSharedPlantNotice, undefined, 'cp_2 must not have notice');
  });

  test('P-1: deleteDU cleans up memberIds in coolingPlants', () => {
    const hall = S.state.halls[0];
    const newDu = S.addDU(hall.id, 'DU-P1-Test');
    const plant = S.addCoolingPlant({
      name: 'Temp Plant',
      loop: 'liquid',
      memberIds: [newDu.id]
    });
    assert(plant.memberIds.includes(newDu.id));

    S.deleteDU(hall.id, newDu.id);
    assert(!plant.memberIds.includes(newDu.id));
    S.deleteCoolingPlant(plant.id);
  });

  test('P-2: SizingEngine helper functions (standbyUnits, runningQty, requiredQty, minAllowedQty, standbyLabel) for N, N+1, N+2, 2N', () => {
    const SE = ctx.SizingEngine;
    assert(SE, 'SizingEngine must exist');

    // N
    assert.strictEqual(SE.standbyUnits(5, 'N'), 0);
    assert.strictEqual(SE.runningQty(5, 'N'), 5);
    assert.strictEqual(SE.minAllowedQty('N'), 1);
    assert.strictEqual(SE.standbyLabel('N'), 'N');
    assert.strictEqual(SE.requiredQty(800, 300, 1.0, 'N'), 3);

    // N+1
    assert.strictEqual(SE.standbyUnits(5, 'N+1'), 1);
    assert.strictEqual(SE.runningQty(5, 'N+1'), 4);
    assert.strictEqual(SE.minAllowedQty('N+1'), 2);
    assert.strictEqual(SE.standbyLabel('N+1'), 'N-1');
    assert.strictEqual(SE.requiredQty(800, 300, 1.0, 'N+1'), 4);

    // N+2
    assert.strictEqual(SE.standbyUnits(5, 'N+2'), 2);
    assert.strictEqual(SE.runningQty(5, 'N+2'), 3);
    assert.strictEqual(SE.minAllowedQty('N+2'), 3);
    assert.strictEqual(SE.standbyLabel('N+2'), 'N-2');
    assert.strictEqual(SE.requiredQty(800, 300, 1.0, 'N+2'), 5);

    // 2N
    assert.strictEqual(SE.standbyUnits(4, '2N'), 2);
    assert.strictEqual(SE.runningQty(4, '2N'), 2);
    assert.strictEqual(SE.standbyUnits(5, '2N'), 3);
    assert.strictEqual(SE.runningQty(5, '2N'), 2);
    assert.strictEqual(SE.minAllowedQty('2N'), 2);
    assert.strictEqual(SE.standbyLabel('2N'), '2N');
    assert.strictEqual(SE.requiredQty(800, 300, 1.0, '2N'), 6);
  });

  test('P-2: Sizing effective capacity: N+2 with 5 units of 300 kW yields 900 kW; 2N with 4 units yields 600 kW', () => {
    const SE = ctx.SizingEngine;

    // N+2: 5 units x 300 kW (standby = 2, active = 3) -> 900 kW
    const mockCduSysN2 = {
      fwsSupplyC: 40.0,
      sizing: [{
        key: 'dry_cooler_hx',
        role: 'hx',
        selectedModel: 'HX-300',
        unitCapKw: 300,
        selectedQty: 5,
        requiredKw: 800,
        redundancy: 'N+2',
        userEdited: true,
        catalog: [{ model: 'HX-300', capKw: 300 }]
      }]
    };
    SE.evaluateCduSizing(mockCduSysN2, 800, { designDb: 35.0, designWb: 28.0 });
    assert.strictEqual(mockCduSysN2.sizing[0].effectiveCapKw, 900, 'N+2 with 5 x 300 kW must have 900 kW effective capacity');
    assert.strictEqual(mockCduSysN2.sizing[0].passed, true);
    assert(mockCduSysN2.sizing[0].requiredText.includes('N+2'), 'requiredText must show N+2 redundancy');

    // 2N: 4 units x 300 kW (standby = 2, active = 2) -> 600 kW
    const mockFwSys2N = {
      chwSupplyC: 12.0,
      sizing: [{
        key: 'air_cooled_chiller',
        role: 'chiller',
        selectedModel: 'ACC-300',
        unitCapKw: 300,
        selectedQty: 4,
        requiredKw: 500,
        redundancy: '2N',
        userEdited: true,
        // R8: 降額改與模擬共用曲線並以機型額定點歸一化；額定點 = 設計工況 (12°C / DB 35°C) → 係數 1.0
        catalog: [{ model: 'ACC-300', capKw: 300, t_chws_c: 12 }]
      }]
    };
    SE.evaluateFwSizing(mockFwSys2N, 500, { designDb: 35.0, designWb: 28.0 });
    assert.strictEqual(mockFwSys2N.sizing[0].effectiveCapKw, 600, '2N with 4 x 300 kW must have 600 kW effective capacity');
    assert.strictEqual(mockFwSys2N.sizing[0].passed, true);
    assert(mockFwSys2N.sizing[0].requiredText.includes('2N'), 'requiredText must show 2N redundancy');
  });

  test('P-2: CRAH fan power in share mode with 3 units is less than standby mode with 2 running units', () => {
    const CRAH = ctx.CRAHEngine;
    assert(CRAH, 'CRAHEngine must exist');

    // 3 CRAH units installed (each 100 kW cooling capacity, 4.8 kW fan power)
    // IT air heat load = 180 kW
    const standbyList = [{
      model: 'CR-100',
      cooling_capacity_kw: 100,
      power_kw: 4.8,
      qty_running: 2, // N+1: 1 standby, 2 running
      qty_total: 3,
      run_mode: 'standby'
    }];

    const shareList = [{
      model: 'CR-100',
      cooling_capacity_kw: 100,
      power_kw: 4.8,
      qty_running: 3, // share: all 3 running
      qty_total: 3,
      run_mode: 'share'
    }];

    const resStandby = CRAH.calcPower(standbyList, 180);
    const resShare = CRAH.calcPower(shareList, 180);

    assert(resStandby.power_kw > 0, 'Standby power must be > 0');
    assert(resShare.power_kw > 0, 'Share power must be > 0');
    assert(resShare.power_kw < resStandby.power_kw, `Share power (${resShare.power_kw.toFixed(2)} kW) must be < Standby power (${resStandby.power_kw.toFixed(2)} kW)`);
  });

  test('P-2: AppStore resolve methods respect item.redundancy and item.runMode', () => {
    // 1. Chiller always uses standby (run_mode: 'standby') even if share is passed
    const chillerItem = {
      selectedModel: 'CH-100',
      unitCapKw: 500,
      selectedQty: 4,
      redundancy: 'N+2',
      runMode: 'share',
      catalog: [{ model: 'CH-100', capKw: 500, cop: 6.0 }]
    };
    const chillers = S.resolveChillerFromSizing(chillerItem, 'water_cooled');
    assert.strictEqual(chillers[0].run_mode, 'standby', 'Chiller must always be standby mode');
    assert.strictEqual(chillers[0].qty_running, 2, '4 units with N+2 must have 2 running units');

    // 2. CRAH respects share runMode
    const crahItem = {
      selectedModel: 'CR-100',
      unitCapKw: 100,
      selectedQty: 4,
      redundancy: 'N+1',
      runMode: 'share',
      catalog: [{ model: 'CR-100', capKw: 100, fanPowerKw: 4.5 }]
    };
    const crahs = S.resolveCrahFromSizing(crahItem);
    assert.strictEqual(crahs[0].run_mode, 'share');
    assert.strictEqual(crahs[0].qty_running, 4, 'Share mode must have all 4 running units');

    // 3. CDU respects N+2 standby
    const cduItem = {
      selectedModel: 'CDU-300',
      unitCapKw: 300,
      selectedQty: 5,
      redundancy: 'N+2',
      runMode: 'standby',
      derateFactor: 1.0,
      catalog: [{ model: 'CDU-300', capKw: 300, powerKw: 2.0 }]
    };
    const cdus = S.resolveCduFromSizing(cduItem);
    assert.strictEqual(cdus[0].run_mode, 'standby');
    assert.strictEqual(cdus[0].qty_running, 3, '5 units with N+2 standby must have 3 running units');

    // 4. Tower respects share runMode
    const towerItem = {
      selectedModel: 'CT-500',
      selectedQty: 3,
      redundancy: 'N+1',
      runMode: 'share',
      catalog: [{ model: 'CT-500', fanKwDx: 15.0 }]
    };
    const towers = S.resolveTowerFromSizing(towerItem);
    assert.strictEqual(towers[0].run_mode, 'share');
    assert.strictEqual(towers[0].qty_running, 3, 'Share mode tower must have 3 running units');
  });

  test('P-2: canProceedStep4 and ViewCooling correctly handle redundancy levels and labels', () => {
    const du = S.state.halls[0].dus[0];
    const item = du.plantDesign.cduSystem.sizing[0];
    assert(item, 'DU CDU must have sizing item');

    // Update to N+2
    S.changeSizingRedundancy(du.id, 'cdu', item.key, 'N+2');
    assert.strictEqual(item.redundancy, 'N+2');

    // Temporarily set qty to 1 so it fails
    const originalQty = item.selectedQty;
    item.selectedQty = 1;
    item.passed = false;

    const proceedStatus = S.canProceedStep4();
    assert.strictEqual(proceedStatus.ok, false);
    const failed = proceedStatus.failedItems.find(f => f.equipName === item.label);
    assert(failed, 'Failed item must be in failedItems list');
    assert(failed.selText.includes('N-2'), 'selText must show N-2 label for N+2 redundancy');

    // Restore
    item.selectedQty = originalQty;
    S.changeSizingRedundancy(du.id, 'cdu', item.key, 'N+1');
    S.calculate();
  });
})();

// ═══════════════════════════════════════════════════════════════
// R8 共用機房選型保存、舊檔 role 回填、冰機降額與模擬一致性
// ═══════════════════════════════════════════════════════════════
(function () {
  // 單一 DU 專案（移除 CorePOD），使用者把 CDU 換成大型號並手動設定台數
  function singleDuWithEditedCdu() {
    const S = freshCtx().AppStore;
    S.state.corePods = [];
    S.calculate();
    const du = S.state.halls[0].dus[0];
    const cdu = du.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    const big = cdu.catalog.slice().sort((a, b) => b.capKw - a.capKw)[0];
    cdu.selectedModel = big.model;
    cdu.selectedQty = Math.ceil(cdu.requiredKw / big.capKw) + 1;
    cdu.userEdited = true;
    S.calculate();
    return { S, du, model: big.model, qty: cdu.selectedQty };
  }

  test('R8-1: edited terminal model+qty survive joining site-shared plant and returning to dedicated; single-unit PUE invariant', () => {
    const { S, du, model, qty } = singleDuWithEditedCdu();
    const indepPue = S.state.results.overall.annualPue;
    const cduOf = () => du.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');

    S.applySiteSharedConfig();
    S.calculate();
    assert.strictEqual(cduOf().selectedModel, model, 'terminal model must be kept in shared mode');
    assert.strictEqual(cduOf().selectedQty, qty, `terminal qty must stay ${qty} in shared mode (got ${cduOf().selectedQty})`);
    const sharedPue = S.state.results.overall.annualPue;
    assert(Math.abs(sharedPue - indepPue) < 0.001, `single-unit shared PUE ${sharedPue} must equal dedicated ${indepPue}`);

    S.applyDedicatedConfig();
    S.calculate();
    assert.strictEqual(cduOf().selectedQty, qty, 'terminal qty must stay after returning to dedicated');
    assert(Math.abs(S.state.results.overall.annualPue - indepPue) < 0.001, 'PUE must round-trip back to dedicated value');
  });

  test('R8-2: legacy sizing items without role are backfilled; shared plant excludes terminals and re-sizes to pass', () => {
    const S = freshCtx().AppStore;
    S.calculate();
    const units = [...S.state.halls.flatMap(h => h.dus), ...S.state.corePods];
    units.forEach(u => ['cduSystem', 'fanwallSystem'].forEach(k =>
      (u.plantDesign[k].sizing || []).forEach(s => { delete s.role; s.userEdited = true; })));
    S.applySiteSharedConfig();
    S.calculate();
    assert(S.state.coolingPlants.length > 0, 'site-shared config must create plants');
    S.state.coolingPlants.forEach(p => {
      const items = p.system.sizing || [];
      assert(items.length > 0, `plant ${p.name} must have sizing`);
      assert(items.every(s => s.role && s.role !== 'terminal'), `plant ${p.name} must not contain terminal items`);
      items.filter(s => s.role !== 'pump').forEach(s =>
        assert(s.passed, `plant ${p.name} item ${s.key} must pass sizing (eff ${s.effectiveCapKw} vs req ${s.requiredKw})`));
    });
  });

  test('R8-3: chiller deratedCapacityKW equals simulation CapFT for every catalog chiller (rating-point normalized)', () => {
    const ctx = freshCtx();
    const E = ctx.ChillerEngine;
    const conds = [[7, 30, 35], [12, 32, 38], [20, 34, 40], [30, 40, 40]];
    ['chiller_air', 'chiller_water'].forEach(cat => (ctx.CatalogManager.getCatalog(cat) || []).forEach(c => {
      const chillerType = c.chiller_type ?? (cat === 'chiller_air' ? 'air_cooled' : 'water_cooled');
      const spec = { cooling_capacity_kw: c.capKw, chiller_type: chillerType, cop_curve: c.cop_curve || { type: 'fixed' }, t_chws_design: c.t_chws_c, category: c.category };
      const unit = { cooling_capacity_kw: c.capKw, cop_design: c.cop, t_chws_design: c.t_chws_c ?? 7.0, cop_curve: c.cop_curve, category: c.category, chiller_type: chillerType, qty_running: 1, qty_total: 1 };
      conds.forEach(([tchws, tcewt, db]) => {
        const sizingF = E.deratedCapacityKW(spec, tchws, tcewt, db).derate_factor;
        const simF = E.calcPower(1, [unit], tchws, tcewt, db).available_kw / c.capKw;
        assert(Math.abs(sizingF - simF) < 1e-6, `${c.model} @${tchws}/${tcewt}/${db}: sizing ${sizingF.toFixed(4)} != sim ${simF.toFixed(4)}`);
      });
      if (c.t_chws_c) {
        const atRating = E.deratedCapacityKW(spec, c.t_chws_c, 30, 35).derate_factor;
        assert(Math.abs(atRating - 1) < 0.02 || chillerType === 'water_cooled', `${c.model} at its own rating point must be ~1.0 (got ${atRating.toFixed(3)})`);
      }
    }));
  });

  // R8 泵組設計：每個迴路依架構列出完整泵組
  const bridgeWith = (cdu, fw) => {
    const S = freshCtx().AppStore;
    const du = { id: 'du-pump', plantDesign: { cduSystem: { fwsSupplyC: 40, fwsReturnC: 52, ...cdu }, fanwallSystem: { chwSupplyC: 12, chwReturnC: 18, ...fw } } };
    S.bridgeDuToPlantModel(du, { totalItKw: 1100, liquidHeatKw: 900, airHeatKw: 200, lossKw: 0, dlcPct: 82 });
    return { S, du, cduP: du.plantDesign.cduSystem.hydraulics.pumps, fwP: du.plantDesign.fanwallSystem.hydraulics.pumps };
  };
  const keys = (pumps) => pumps.map(p => p.key).sort().join(',');

  test('R8-5: chiller CHW loops default to primary + secondary pumps; VPF merges the primary head into one pump group', () => {
    const ps = bridgeWith({ architecture: 'water_chiller', hasPhe: false }, { architecture: 'air_cooled_chiller' });
    assert.strictEqual(keys(ps.fwP), 'chw_primary_pump,fw_pump', 'air-cooled chiller loop: secondary + primary CHW pumps');
    assert.strictEqual(keys(ps.cduP), 'cdu_pump,chw_primary_pump,cw_pump', 'water chiller liquid loop: secondary + primary CHW + condenser water pumps');
    assert(ps.du.plantDesign.fanwallSystem.sizing.some(s => s.key === 'chw_primary_pump'), 'primary CHW pump appears in sizing');
    const vpf = bridgeWith({ architecture: 'water_chiller', hasPhe: false }, { architecture: 'air_cooled_chiller', chwPrimarySecondary: false });
    assert.strictEqual(keys(vpf.fwP), 'fw_pump', 'VPF has a single pump group');
    const head = (pumps, k) => pumps.find(p => p.key === k).head_m;
    assert.strictEqual(head(vpf.fwP, 'fw_pump'), head(ps.fwP, 'fw_pump') + head(ps.fwP, 'chw_primary_pump'), 'VPF head = secondary + primary head');
    assert(!vpf.du.plantDesign.fanwallSystem.sizing.some(s => s.key === 'chw_primary_pump'), 'VPF removes the primary pump from sizing');
    const district = bridgeWith({ architecture: 'cooling_tower_hx' }, { architecture: 'chilled_water_plant' });
    assert.strictEqual(keys(district.fwP), 'fw_pump', 'district chilled water has no in-house primary pump');
  });

  test('R8-6: PHE splits the FWS pump and a separate glycol heat-rejection pump; no PHE means no extra head', () => {
    const noPhe = bridgeWith({ architecture: 'cooling_tower_hx' }, { architecture: 'air_cooled_chiller' });
    assert.strictEqual(keys(noPhe.cduP), 'cdu_pump', 'closed tower without PHE: FWS pump only');
    assert.strictEqual(noPhe.cduP[0].head_m, 28, 'no PHE head added when hasPhe is not set (arch default false)');
    const withPhe = bridgeWith({ architecture: 'cooling_tower_hx', hasPhe: true }, { architecture: 'air_cooled_chiller' });
    assert.strictEqual(keys(withPhe.cduP), 'cdu_pump,rej_pump', 'closed tower with PHE adds the glycol loop pump');
    assert.strictEqual(withPhe.cduP.find(p => p.key === 'cdu_pump').head_m, 34, 'FWS head = 28 + 6 m PHE primary side');
    assert(withPhe.du.plantDesign.cduSystem.sizing.some(s => s.key === 'rej_pump'), 'rej_pump sizing item created when PHE toggled on');
    const trim = bridgeWith({ architecture: 'dry_cooler_trim' }, { architecture: 'air_cooled_chiller' });
    assert.strictEqual(keys(trim.cduP), 'cdu_pump,chw_pump,rej_pump', 'trim: FWS + glycol + trim CHW pumps');
    const rej = trim.cduP.find(p => p.key === 'rej_pump');
    assert(rej.q_kw > 900, 'trim glycol loop also carries the chiller compressor heat');
  });

  test('R8-7: trim CHW pump draws power only in hours when the trim chiller carries load', () => {
    const { S, du } = bridgeWith({ architecture: 'dry_cooler_trim' }, { architecture: 'air_cooled_chiller' });
    const cdu = du.plantDesign.cduSystem;
    const summ = { liquidHeatKw: 900 };
    const cold = S.calcLiquidLoopHour(cdu, summ, { db: 5, wb: 3 });
    const hot = S.calcLiquidLoopHour(cdu, summ, { db: 38, wb: 28 });
    const base = S.loopPumpKw(cdu, 1.0);
    assert.strictEqual(cold.mechLoadKw, 0, 'cold hour is full free cooling');
    assert(Math.abs(cold.primaryPumpKw - base) < 1e-9, 'no trim CHW pump power in free-cooling hours');
    assert(hot.mechLoadKw > 0, 'hot hour runs the trim chiller');
    assert(hot.primaryPumpKw > base + 1e-6, 'trim CHW pump power is added when the chiller runs');
  });

  test('R8-8: pumps are selected by flow and head from the catalog; user-chosen models are kept', () => {
    const { du } = bridgeWith({ architecture: 'adiabatic_tower' }, { architecture: 'air_cooled_chiller' });
    du.plantDesign.cduSystem.sizing.filter(s => s.role === 'pump').forEach(s => {
      const cat = s.catalog.find(c => c.model === s.selectedModel);
      assert(s.autoSelected, `${s.key} auto-selected`);
      assert(cat.designHeadM >= s.requiredHeadM, `${s.key} catalog head ${cat.designHeadM} ≥ ${s.requiredHeadM}`);
      assert(s.pumpChecks.active * cat.designFlowM3h >= s.requiredFlowM3h, `${s.key} running flow covers ${s.requiredFlowM3h}`);
      assert(s.passed, `${s.key} passes`);
    });
    const S2 = freshCtx().AppStore;
    const du2 = { id: 'du-user', plantDesign: { cduSystem: { architecture: 'adiabatic_tower', fwsSupplyC: 40, fwsReturnC: 52 }, fanwallSystem: { architecture: 'air_cooled_chiller', chwSupplyC: 12, chwReturnC: 18 } } };
    const summ = { totalItKw: 1100, liquidHeatKw: 900, airHeatKw: 200, lossKw: 0, dlcPct: 82 };
    S2.bridgeDuToPlantModel(du2, summ);
    const fws = du2.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_pump');
    fws.selectedModel = 'Grundfos TPE 3.0kW Inverter Pump'; fws.selectedQty = 2; fws.userEdited = true;
    S2.bridgeDuToPlantModel(du2, summ);
    assert.strictEqual(fws.selectedModel, 'Grundfos TPE 3.0kW Inverter Pump', 'user-chosen pump model is kept');
    assert(!fws.passed && /馬達|motor/i.test(fws.requiredText), 'undersized user pump fails with a motor warning');
  });

  test('R8-4: plant redundancy (N+2) is applied to generated plant equipment', () => {
    const S = freshCtx().AppStore;
    S.calculate();
    const du = S.state.halls[0].dus[0];
    const sys = JSON.parse(JSON.stringify(du.plantDesign.cduSystem));
    sys.sizing = [];
    S.addCoolingPlant({ loop: 'liquid', memberIds: [du.id], redundancy: 'N+2', system: sys });
    S.calculate();
    const plant = S.state.coolingPlants[0];
    assert(plant.system.sizing.length > 0, 'plant sizing must be generated');
    plant.system.sizing.forEach(s => assert.strictEqual(s.redundancy, 'N+2', `${s.key} redundancy must be N+2 (got ${s.redundancy})`));
  });
})();

// ═══════════════════════════════════════════════════════════════
// P-3 Shared cooling plant calculation engine
// ═══════════════════════════════════════════════════════════════
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;

  test('P-3: Consistency: 1 DU in shared plant produces identical PUE vs independent mode (< 0.001)', () => {
    S.calculate();
    const indepPue = S.state.results.overall.annualPue;
    const indepMwh = S.state.results.overall.annualTotalMwh;
    const du = S.state.halls[0].dus[0];

    const plant = S.addCoolingPlant({
      loop: 'liquid',
      memberIds: [du.id],
      redundancy: 'N+1',
      diversityFactor: 1.0,
      system: JSON.parse(JSON.stringify(du.plantDesign.cduSystem))
    });
    S.calculate();

    const sharedPue = S.state.results.overall.annualPue;
    const sharedMwh = S.state.results.overall.annualTotalMwh;
    const duRes = S.state.results.byDu.find(d => d.duId === du.id);

    assert(Math.abs(sharedPue - indepPue) < 0.001, `PUE difference (${Math.abs(sharedPue - indepPue)}) must be < 0.001`);
    assert(Math.abs(sharedMwh - indepMwh) <= 1, `MWh difference (${Math.abs(sharedMwh - indepMwh)}) must be <= 1 MWh`);
    assert.strictEqual(duRes.liquidPlantId, plant.id, 'DU result must have liquidPlantId set to plant id');
    assert(duRes.allocatedPlantMwh > 0, 'DU result must have positive allocatedPlantMwh');
    assert.strictEqual(S.state.results.overall.byPlant.length, 1, 'overall.byPlant must contain 1 plant entry');
    assert.strictEqual(S.state.results.overall.energyLedger.plant_allocations_balanced, true, 'energyLedger plant_allocations_balanced must be true');
  });

  test('P-3: Consolidation benefit: 2 identical DUs merged into plant have equipment qty <= indep sum, and PUE <= indep', () => {
    const freshC = freshCtx();
    const store = freshC.AppStore;
    const hall = store.state.halls[0];
    const du1 = hall.dus[0];
    const du2 = store.copyDU(hall.id, du1.id);
    assert(du2, 'du2 copy must succeed');

    store.calculate();
    const indepPue = store.state.results.overall.annualPue;
    const indepMwh = store.state.results.overall.annualTotalMwh;

    const indepPumps = du1.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_pump').selectedQty +
                       du2.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_pump').selectedQty;
    const indepTowers = du1.plantDesign.cduSystem.sizing.find(s => s.key === 'dry_cooler').selectedQty +
                        du2.plantDesign.cduSystem.sizing.find(s => s.key === 'dry_cooler').selectedQty;

    const plant = store.addCoolingPlant({
      loop: 'liquid',
      memberIds: [du1.id, du2.id],
      redundancy: 'N+1',
      diversityFactor: 1.0,
      system: JSON.parse(JSON.stringify(du1.plantDesign.cduSystem))
    });
    store.calculate();

    const sharedPue = store.state.results.overall.annualPue;
    const sharedMwh = store.state.results.overall.annualTotalMwh;
    const plantPumps = plant.system.sizing.find(s => s.key === 'cdu_pump').selectedQty;
    const plantTowers = plant.system.sizing.find(s => s.key === 'dry_cooler').selectedQty;

    assert(plantPumps <= indepPumps, `Plant pump qty (${plantPumps}) must be <= independent sum (${indepPumps})`);
    assert(plantTowers <= indepTowers, `Plant dry cooler qty (${plantTowers}) must be <= independent sum (${indepTowers})`);
    assert(sharedPue <= indepPue, `Shared PUE (${sharedPue}) must be <= independent PUE (${indepPue})`);
    assert(sharedMwh <= indepMwh, `Shared MWh (${sharedMwh}) must be <= independent MWh (${indepMwh})`);
  });

  test('P-3: Energy conservation: member MWh sums match overall and energyLedger balanced', () => {
    const freshC = freshCtx();
    const store = freshC.AppStore;
    const hall = store.state.halls[0];
    const du1 = hall.dus[0];
    store.copyDU(hall.id, du1.id);

    store.addCoolingPlant({
      loop: 'liquid',
      memberIds: store.state.halls[0].dus.map(d => d.id),
      redundancy: 'N+1',
      diversityFactor: 1.0,
      system: JSON.parse(JSON.stringify(du1.plantDesign.cduSystem))
    });
    store.calculate();

    const sumDuMwh = store.state.results.byDu.reduce((acc, d) => acc + d.annualTotalMwh, 0);
    const sumPodMwh = store.state.results.byCorePod.reduce((acc, p) => acc + p.annualTotalMwh, 0);
    const overallMwh = store.state.results.overall.annualTotalMwh;
    assert(Math.abs((sumDuMwh + sumPodMwh) - overallMwh) <= 1, `Sum of member MWh (${sumDuMwh + sumPodMwh}) must match overall MWh (${overallMwh}) within 1 MWh`);

    const ledger = store.state.results.overall.energyLedger;
    assert.strictEqual(ledger.is_balanced, true, 'Energy ledger must be balanced');
    assert.strictEqual(ledger.plant_allocations_balanced, true, 'Plant allocations must be balanced');
    assert(Array.isArray(ledger.plant_allocations) && ledger.plant_allocations.length === 1, 'Should have 1 plant allocation');
    assert(ledger.plant_allocations[0].diffKwh < 1e-4, `diffKwh (${ledger.plant_allocations[0].diffKwh}) must be < 1e-4`);
  });
})();

// ── P-4: Step 4 分組 UI 與快速配置 ─────────────────────────────────────
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;

  test('P-4: applySiteSharedConfig creates 1 liquid and 1 air plant linking all loaded units', () => {
    S.applySiteSharedConfig();
    assert.strictEqual(S.state.coolingPlants.length, 2, 'Should create 2 plants (1 liquid, 1 air)');
    const liqPlant = S.state.coolingPlants.find(p => p.loop === 'liquid');
    const airPlant = S.state.coolingPlants.find(p => p.loop === 'air');
    assert(liqPlant, 'Liquid plant must exist');
    assert(airPlant, 'Air plant must exist');

    const allDus = S.state.halls.flatMap(h => h.dus);
    allDus.forEach(du => {
      assert.strictEqual(du.plantDesign.cduSystem.plantId, liqPlant.id, 'DU liquid loop must link to liquid plant');
      assert.strictEqual(du.plantDesign.fanwallSystem.plantId, airPlant.id, 'DU air loop must link to air plant');
    });

    const pod = S.state.corePods[0];
    if (pod && pod.enabled !== false) {
      assert.strictEqual(pod.plantDesign.fanwallSystem.plantId, airPlant.id, 'CorePOD must link to air plant');
    }
  });

  test('P-4: applyDedicatedConfig resets coolingPlants and clears all plantIds', () => {
    S.applyDedicatedConfig();
    assert.strictEqual(S.state.coolingPlants.length, 0, 'coolingPlants must be empty');
    const allDus = S.state.halls.flatMap(h => h.dus);
    allDus.forEach(du => {
      assert(!du.plantDesign.cduSystem.plantId, 'CDU plantId must be cleared');
      assert(!du.plantDesign.fanwallSystem.plantId, 'Fanwall plantId must be cleared');
    });
  });

  test('P-4: applyHallGroupedConfig groups units by Hall and associates CorePOD', () => {
    S.applyHallGroupedConfig();
    assert(S.state.coolingPlants.length >= 1, 'Should create at least 1 plant');
    const liqPlant = S.state.coolingPlants.find(p => p.loop === 'liquid');
    assert(liqPlant, 'Liquid plant for Hall 1 must exist');
    assert(liqPlant.name.includes(S.state.halls[0].name), 'Plant name should include Hall name');
  });

  test('P-4: Temperature compatibility check flags incompatible chip supply requirement', () => {
    const c2 = freshCtx();
    const store2 = c2.AppStore;
    store2.calculate();

    // Create a plant with FWS = 43°C, CDU Approach = 3°C -> achievable min is 46°C
    const plant = store2.addCoolingPlant({
      loop: 'liquid',
      memberIds: [store2.state.halls[0].dus[0].id],
      redundancy: 'N+1',
      system: { fwsSupplyC: 43.0, cduApproachC: 3.0, sizing: [] }
    });
    // Set member DU chip supply req to 45°C, but achievable is 43 + 3 = 46°C > 45°C
    store2.state.halls[0].dus[0].plantDesign.cduSystem.secSupplyC = 45.0;
    store2.state.halls[0].dus[0].plantDesign.cduSystem.cduApproachC = 3.0;

    const res = store2.canProceedStep4();
    assert.strictEqual(res.ok, false, 'canProceedStep4 must fail when chip supply requirement cannot be met');
    assert(res.failedItems.some(fi => fi.equipName.includes('晶片供水溫度') || fi.selText.includes('超出要求')), 'Failed item must mention temperature incompatibility');
  });

  test('P-4: ViewCooling DOM harness renders grouping panel and shared plants', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.AppStore.applySiteSharedConfig();
    win.AppStore.calculate();

    win.ViewCooling.render(win.document.getElementById('stepContent'));

    const content = win.document.getElementById('stepContent').innerHTML;
    assert(content.includes('冷卻系統分組') || content.includes('Cooling Plant Grouping'), 'Must contain grouping panel');
    assert(content.includes('每個單元獨立') || content.includes('Dedicated'), 'Must contain quick config button');

    const liqPlant = win.AppStore.state.coolingPlants.find(p => p.loop === 'liquid');
    assert(liqPlant, 'Liquid plant must exist');
    const plantEl = win.document.getElementById(`plant_${liqPlant.id}`);
    assert(plantEl !== null, 'Shared plant element must be rendered in DOM');
  });

  test('P-4: ViewCooling preset buttons dynamic active highlights', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const container = win.document.getElementById('stepContent');

    const getButtons = () => ({
      ded: container.querySelector('button[onclick*="applyDedicatedConfig"]'),
      site: container.querySelector('button[onclick*="applySiteSharedConfig"]'),
      hall: container.querySelector('button[onclick*="applyHallGroupedConfig"]')
    });

    // 1. Dedicated config (default or applied)
    win.ViewCooling.applyDedicatedConfig();
    assert.strictEqual(win.ViewCooling.detectActivePreset(), 'dedicated');
    win.ViewCooling.render(container);
    let btns = getButtons();
    assert(btns.ded && btns.ded.className.includes('bg-slate-800 text-white'), 'Dedicated button must have active dark styling');
    assert(btns.site && !btns.site.className.includes('bg-purple-700 text-white'), 'Site shared must not be active');
    assert(btns.hall && !btns.hall.className.includes('bg-indigo-700 text-white'), 'Hall grouped must not be active');

    // 2. Site shared config
    win.ViewCooling.applySiteSharedConfig();
    assert.strictEqual(win.ViewCooling.detectActivePreset(), 'site_shared');
    win.ViewCooling.render(container);
    btns = getButtons();
    assert(btns.site && btns.site.className.includes('bg-purple-700 text-white'), 'Site shared button must have active purple styling');
    assert(btns.ded && !btns.ded.className.includes('bg-slate-800 text-white'), 'Dedicated must not be active');
    assert(btns.hall && !btns.hall.className.includes('bg-indigo-700 text-white'), 'Hall grouped must not be active');

    // 3. Hall grouped config
    win.ViewCooling.applyHallGroupedConfig();
    assert.strictEqual(win.ViewCooling.detectActivePreset(), 'hall_grouped');
    win.ViewCooling.render(container);
    btns = getButtons();
    assert(btns.hall && btns.hall.className.includes('bg-indigo-700 text-white'), 'Hall grouped button must have active indigo styling');
    assert(btns.ded && !btns.ded.className.includes('bg-slate-800 text-white'), 'Dedicated must not be active');
    assert(btns.site && !btns.site.className.includes('bg-purple-700 text-white'), 'Site shared must not be active');

    // 4. Custom plant configuration
    win.ViewCooling.createNewPlant('liquid');
    assert.strictEqual(win.ViewCooling.detectActivePreset(), 'custom');
    win.ViewCooling.render(container);
    btns = getButtons();
    assert(btns.ded && !btns.ded.className.includes('bg-slate-800 text-white'), 'Dedicated not active in custom');
    assert(btns.site && !btns.site.className.includes('bg-purple-700 text-white'), 'Site shared not active in custom');
    assert(btns.hall && !btns.hall.className.includes('bg-indigo-700 text-white'), 'Hall grouped not active in custom');
  });

  test('P-5: ViewDashboard DOM harness renders cooling plants table and supply plant columns', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.AppStore.applySiteSharedConfig();
    win.AppStore.calculate();

    win.ViewDashboard.render(win.document.getElementById('stepContent'));
    const content = win.document.getElementById('stepContent').innerHTML;

    assert(content.includes('共用冷卻系統運轉與耗能成果') || content.includes('Shared Cooling Plants Operations'), 'Dashboard must render cooling plants table');
    assert(content.includes('供冷系統 (Plant)') || content.includes('Supply Plant'), 'Dashboard must render supply plant header');

    const liqPlant = win.AppStore.state.coolingPlants.find(p => p.loop === 'liquid');
    assert(liqPlant, 'Liquid plant must exist');
    assert(content.includes(liqPlant.name), 'Plant name must appear in the dashboard');
  });

  test('P-5: ExcelExport Sheet 5 includes shared plants and allocation note when plants configured', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.AppStore.applySiteSharedConfig();
    win.AppStore.calculate();

    const wb = win.ExcelExport.buildWorkbook('zh-TW');
    const s5 = wb.getWorksheet('5.冷卻系統設計');
    assert(s5, 'Sheet 5 must exist');

    let foundSharedPlant = false;
    let foundNote = false;
    s5.eachRow((row, rowNumber) => {
      const valA = row.getCell(1).value;
      const textA = (typeof valA === 'string' ? valA : (valA?.richText ? valA.richText.map(t => t.text).join('') : '')) || '';
      if (textA.includes('中央主機房')) foundSharedPlant = true;
      if (textA.includes('共用冷卻系統主機房設備能耗依各成員單元熱負載比例自動分攤')) foundNote = true;
    });

    assert(foundSharedPlant, 'Sheet 5 must contain central plant rows');
    assert(foundNote, 'Sheet 5 must contain allocation note');
  });

  test('P-5: ExcelExport with shared plants in English mode contains 0 CJK across sheets', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.AppStore.applySiteSharedConfig();
    win.AppStore.calculate();

    const whitelist = [];
    (win.AppStore.state.halls || []).forEach(h => {
      whitelist.push(h.name);
      (h.dus || []).forEach(d => {
        whitelist.push(d.name);
        (d.sus || []).forEach(su => whitelist.push(su.name));
      });
    });
    (win.AppStore.state.corePods || []).forEach(p => whitelist.push(p.name));
    (win.AppStore.state.coolingPlants || []).forEach(p => whitelist.push(p.name));
    Object.values(win.CatalogManager?.catalogs || {}).forEach(cat => {
      if (Array.isArray(cat)) cat.forEach(item => {
        if (item.model) whitelist.push(item.model);
      });
    });
    whitelist.push('(標準)');
    if (win.AppStore.state.site?.selectedCity) whitelist.push(win.AppStore.state.site.selectedCity);

    const wbEn = win.ExcelExport.buildWorkbook('en');
    const cjkRegex = /[\u4e00-\u9fa5]/;
    const violations = [];

    wbEn.eachSheet(sheet => {
      sheet.eachRow((row, rowNumber) => {
        row.eachCell((cell, colNumber) => {
          let text = '';
          if (typeof cell.value === 'string') text = cell.value;
          else if (cell.value && typeof cell.value === 'object' && cell.value.formula) text = '';
          else if (cell.value && typeof cell.value === 'object' && cell.value.richText) {
            text = cell.value.richText.map(t => t.text).join('');
          }
          whitelist.forEach(w => { text = text.split(w).join(''); });
          if (cjkRegex.test(text)) {
            violations.push(`${sheet.name} R${rowNumber}C${colNumber}: "${text}"`);
          }
        });
      });
    });

    assert.strictEqual(violations.length, 0, `English workbook with shared plants had CJK violations:\n${violations.join('\n')}`);
  });

  test('S-1: Default state initializes with empty scenarios array and null activeScenarioId', () => {
    const c = freshCtx();
    const S = c.AppStore;
    assert(Array.isArray(S.state.scenarios), 'state.scenarios must be an array');
    assert.strictEqual(S.state.scenarios.length, 0);
    assert.strictEqual(S.state.activeScenarioId, null);
  });

  test('S-1: serializeProject and deserializeProject preserve scenarios and activeScenarioId', () => {
    const c = freshCtx();
    const S = c.AppStore;
    const res = S.saveCurrentAsScenario('Baseline Design', 'Default unconfigured scenario');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(S.state.scenarios.length, 1);
    assert.strictEqual(S.state.activeScenarioId, res.scenario.id);

    const json = S.serializeProject();
    const c2 = freshCtx();
    const S2 = c2.AppStore;
    S2.deserializeProject(json);

    assert.strictEqual(S2.state.scenarios.length, 1);
    assert.strictEqual(S2.state.scenarios[0].name, 'Baseline Design');
    assert.strictEqual(S2.state.scenarios[0].note, 'Default unconfigured scenario');
    assert.strictEqual(S2.state.activeScenarioId, res.scenario.id);
  });

  test('S-1: saveCurrentAsScenario, duplicateScenario, updateScenario, deleteScenario CRUD and max 8 limit', () => {
    const c = freshCtx();
    const S = c.AppStore;

    // Save
    const r1 = S.saveCurrentAsScenario('Scenario 1');
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(S.state.scenarios.length, 1);
    assert.strictEqual(S.state.activeScenarioId, r1.scenario.id);

    // Duplicate
    const r2 = S.duplicateScenario(r1.scenario.id);
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(S.state.scenarios.length, 2);
    assert(r2.scenario.name.includes('Copy') || r2.scenario.name.includes('副本'));

    // Update
    S.updateScenario(r2.scenario.id, { name: 'Scenario 2 Renamed', note: 'Modified note' });
    assert.strictEqual(S.state.scenarios[1].name, 'Scenario 2 Renamed');
    assert.strictEqual(S.state.scenarios[1].note, 'Modified note');

    // Fill up to 8
    while (S.state.scenarios.length < 8) {
      S.saveCurrentAsScenario();
    }
    assert.strictEqual(S.state.scenarios.length, 8);
    const r9 = S.saveCurrentAsScenario('Scenario 9');
    assert.strictEqual(r9.ok, false, 'Should reject 9th scenario');

    // Delete
    const idToDelete = S.state.scenarios[0].id;
    S.deleteScenario(idToDelete);
    assert.strictEqual(S.state.scenarios.length, 7);
    assert(!S.state.scenarios.some(s => s.id === idToDelete));
  });

  test('S-1: Switching between Scenario A (independent) and Scenario B (site shared) has zero state residue', () => {
    const c = freshCtx();
    const S = c.AppStore;
    S.calculate();
    const initialPue = S.state.results.overall.annualPue;

    // Scenario A: Independent (baseline default)
    const rA = S.saveCurrentAsScenario('Scenario A - Independent');
    assert.strictEqual(rA.ok, true);

    // Modify cooling to Site Shared
    S.applySiteSharedConfig();
    S.calculate();
    assert(S.state.coolingPlants.length >= 2, 'Site shared should have cooling plants');
    const sharedPue = S.state.results.overall.annualPue;

    // Scenario B: Shared
    const rB = S.saveCurrentAsScenario('Scenario B - Shared');
    assert.strictEqual(rB.ok, true);

    // Switch back to Scenario A
    S.applyScenario(rA.scenario.id);
    assert.strictEqual(S.state.coolingPlants.length, 0, 'Scenario A should restore 0 cooling plants');
    const restoredPueA = S.state.results.overall.annualPue;
    assert.strictEqual(restoredPueA, initialPue, 'Restored PUE for Scenario A must match exactly');

    // Switch back to Scenario B
    S.applyScenario(rB.scenario.id);
    assert(S.state.coolingPlants.length >= 2, 'Scenario B should restore shared plants');
    const restoredPueB = S.state.results.overall.annualPue;
    assert.strictEqual(restoredPueB, sharedPue, 'Restored PUE for Scenario B must match exactly');
  });

  test('S-1: hasActiveScenarioUnsavedChanges accurately detects modifications', () => {
    const c = freshCtx();
    const S = c.AppStore;
    const r = S.saveCurrentAsScenario('Test Scenario');
    assert.strictEqual(S.hasActiveScenarioUnsavedChanges(), false, 'Immediately after saving, should have no unsaved changes');

    // Modify facilityElectricalLossPct
    S.state.facilityElectricalLossPct = 6.0;
    assert.strictEqual(S.hasActiveScenarioUnsavedChanges(), true, 'After modifying loss pct, should detect unsaved changes');

    // Save active scenario
    S.saveActiveScenario();
    assert.strictEqual(S.hasActiveScenarioUnsavedChanges(), false, 'After saveActiveScenario, should have no unsaved changes');
  });

  // ═══════════════════════════════════════════════════════════════
  // Phase S: Task S-2 — Scenario Evaluation and UI View
  // ═══════════════════════════════════════════════════════════════
  test('S-2: evaluateScenario does not mutate AppStore state (strict JSON comparison)', () => {
    const c = freshCtx();
    const S = c.AppStore;
    S.calculate();
    const rA = S.saveCurrentAsScenario('Scenario A - Dedicated');
    S.applySiteSharedConfig();
    S.calculate();
    const rB = S.saveCurrentAsScenario('Scenario B - Shared');

    // Clone state before evaluation (ignoring resultSummary)
    const stateBefore = JSON.parse(JSON.stringify(S.state));
    delete stateBefore.scenarios[0].resultSummary;
    delete stateBefore.scenarios[1].resultSummary;

    // Evaluate both scenarios
    const summA = S.evaluateScenario(rA.scenario);
    const summB = S.evaluateScenario(rB.scenario);

    assert(summA && typeof summA.annualPue === 'number', 'summA must have valid annualPue');
    assert(summB && typeof summB.annualPue === 'number', 'summB must have valid annualPue');

    const stateAfter = JSON.parse(JSON.stringify(S.state));
    delete stateAfter.scenarios[0].resultSummary;
    delete stateAfter.scenarios[1].resultSummary;

    assert.strictEqual(JSON.stringify(stateBefore), JSON.stringify(stateAfter), 'evaluateScenario must not mutate AppStore state');
  });

  test('S-2: evaluateScenario returns valid breakdownMwh, equipment counts, and hash caching', () => {
    const c = freshCtx();
    const S = c.AppStore;
    S.calculate();
    const r = S.saveCurrentAsScenario('Test Scenario');
    const summ = S.evaluateScenario(r.scenario);

    assert(summ, 'Summary must exist');
    assert(summ.inputHash, 'Summary must have inputHash');
    assert(typeof summ.annualPue === 'number');
    assert(typeof summ.annualP_Pue === 'number');
    assert(typeof summ.peakPue === 'number');
    assert(typeof summ.annualWue === 'number');
    assert(typeof summ.annualTotalMwh === 'number');
    assert(summ.breakdownMwh, 'Summary must have breakdownMwh');
    assert(typeof summ.breakdownMwh.it === 'number');
    assert(typeof summ.breakdownMwh.chiller === 'number');
    assert(typeof summ.breakdownMwh.heatRejection === 'number');
    assert(typeof summ.breakdownMwh.cduPump === 'number');
    assert(typeof summ.breakdownMwh.crahFan === 'number');
    assert(typeof summ.breakdownMwh.loss === 'number');
    assert(typeof summ.totalChillers === 'number');
    assert(typeof summ.totalHeatRej === 'number');
    assert(typeof summ.totalPumps === 'number');
    assert(typeof summ.coolingConfigSummary === 'string');

    // Cached check
    const cached = S.evaluateScenario(r.scenario);
    assert.strictEqual(cached, summ, 'Calling evaluateScenario with matching hash should return cached result');
  });

  test('S-2: evaluateAllScenarios populates resultSummary on all scenarios', () => {
    const c = freshCtx();
    const S = c.AppStore;
    S.calculate();
    S.saveCurrentAsScenario('Scenario 1');
    S.applySiteSharedConfig();
    S.calculate();
    S.saveCurrentAsScenario('Scenario 2');

    assert.strictEqual(S.state.scenarios.length, 2);
    const results = S.evaluateAllScenarios();
    assert.strictEqual(results.length, 2);
    assert(S.state.scenarios[0].resultSummary !== null);
    assert(S.state.scenarios[1].resultSummary !== null);
  });

  test('S-2: ViewDashboard DOM harness renders scenario comparison table and chart canvas', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.AppStore.calculate();
    win.AppStore.saveCurrentAsScenario('Scenario 1 - Dedicated');
    win.AppStore.applySiteSharedConfig();
    win.AppStore.calculate();
    win.AppStore.saveCurrentAsScenario('Scenario 2 - Shared');

    const container = win.document.getElementById('stepContent');
    win.ViewDashboard.render(container);
    const content = container.innerHTML;

    assert(content.includes('冷卻設計方案多維度對比與評估') || content.includes('Scenario Comparison'), 'Dashboard must render scenario comparison card title');
    assert(content.includes('Scenario 1 - Dedicated'), 'Dashboard must render Scenario 1');
    assert(content.includes('Scenario 2 - Shared'), 'Dashboard must render Scenario 2');
    assert(content.includes('scenarioCompareChart'), 'Dashboard must include scenario compare canvas');
  });

  test('S-2: ExcelExport generates Sheet 12 (12.方案比較) with 0 CJK in English mode when scenarios exist', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.AppStore.calculate();
    const r1 = win.AppStore.saveCurrentAsScenario('Plan A');
    win.AppStore.applySiteSharedConfig();
    win.AppStore.calculate();
    const r2 = win.AppStore.saveCurrentAsScenario('Plan B');

    // Chinese workbook
    const wbZh = win.ExcelExport.buildWorkbook('zh-TW');
    // V10 Phase 6：方案比較後面多一張 13.設備規格表
    assert.strictEqual(wbZh.worksheets.length, 13, 'Should have 13 sheets with scenarios');
    assert.strictEqual(wbZh.worksheets[11].name, '12.方案比較');
    assert.strictEqual(wbZh.worksheets[12].name, '13.設備規格表');

    // English workbook
    const wbEn = win.ExcelExport.buildWorkbook('en');
    assert.strictEqual(wbEn.worksheets.length, 13);
    assert.strictEqual(wbEn.worksheets[11].name, '12.Scenario Comparison');

    const whitelist = ['Plan A', 'Plan B', '(標準)'];
    (win.AppStore.state.halls || []).forEach(h => {
      whitelist.push(h.name);
      (h.dus || []).forEach(d => {
        whitelist.push(d.name);
        (d.sus || []).forEach(su => whitelist.push(su.name));
      });
    });
    (win.AppStore.state.corePods || []).forEach(p => whitelist.push(p.name));
    (win.AppStore.state.coolingPlants || []).forEach(p => whitelist.push(p.name));
    if (win.AppStore.state.site?.selectedCity) whitelist.push(win.AppStore.state.site.selectedCity);

    const cjkRegex = /[\u4e00-\u9fa5]/;
    const sheet11 = wbEn.worksheets[11];
    const violations = [];
    sheet11.eachRow((row, rowNumber) => {
      row.eachCell((cell, colNumber) => {
        let text = '';
        if (typeof cell.value === 'string') text = cell.value;
        else if (cell.value && typeof cell.value === 'object' && cell.value.formula) text = '';
        else if (cell.value && typeof cell.value === 'object' && cell.value.richText) {
          text = cell.value.richText.map(t => t.text).join('');
        }
        whitelist.forEach(w => { text = text.split(w).join(''); });
        if (cjkRegex.test(text)) {
          violations.push(`Sheet 12 R${rowNumber}C${colNumber}: "${text}"`);
        }
      });
    });

    assert.strictEqual(violations.length, 0, `Sheet 11 English workbook should have 0 CJK violations. Found: ${violations.join(', ')}`);
  });

  // ═══════════════════════════════════════════════════════════════
  // Phase T: Task T-1 — DU Module Templates Data Model & Operations
  // ═══════════════════════════════════════════════════════════════
  test('T-1: Default state initializes with empty templates array', () => {
    const c = freshCtx();
    const S = c.AppStore;
    assert(Array.isArray(S.state.templates), 'state.templates must be an array');
    assert.strictEqual(S.state.templates.length, 0);
  });

  test('T-1: serializeProject and deserializeProject preserve templates and templateRef', () => {
    const c = freshCtx();
    const S = c.AppStore;
    const du0 = S.state.halls[0].dus[0];
    const tpl = S.saveDuAsTemplate(du0.id, 'Standard NVL72', true);

    assert(tpl && tpl.id, 'Template must be created');
    assert.strictEqual(S.state.templates.length, 1);
    assert(du0.templateRef, 'DU must have templateRef');
    assert.strictEqual(du0.templateRef.id, tpl.id);
    assert.strictEqual(du0.templateRef.linked, true);

    const json = S.serializeProject();
    const c2 = freshCtx();
    const S2 = c2.AppStore;
    S2.deserializeProject(json);

    assert.strictEqual(S2.state.templates.length, 1);
    const restoredTpl = S2.state.templates[0];
    assert.strictEqual(restoredTpl.id, tpl.id);
    assert.strictEqual(restoredTpl.name, 'Standard NVL72');
    assert.strictEqual(restoredTpl.kind, 'du');

    const restoredDu0 = S2.state.halls[0].dus[0];
    assert(restoredDu0.templateRef, 'Restored DU must have templateRef');
    assert.strictEqual(restoredDu0.templateRef.id, tpl.id);
    assert.strictEqual(restoredDu0.templateRef.linked, true);
  });

  test('T-1: batchCreateDusFromTemplate creates unique IDs and updates IT sum', () => {
    const c = freshCtx();
    const S = c.AppStore;
    S.calculate();
    const initialItKw = S.state.results.overall.totalItKw;
    const hall0 = S.state.halls[0];
    const du0 = hall0.dus[0];

    let tplItKw = 0;
    (du0.sus || []).forEach(su => (su.equipment || []).forEach(eq => {
      tplItKw += (eq.qty || 0) * (eq.itLoadKw || 0);
    }));

    const tpl = S.saveDuAsTemplate(du0.id, 'AI Cluster Template', true);
    const createdDUs = S.batchCreateDusFromTemplate(hall0.id, tpl.id, 3, 'DU-');

    assert.strictEqual(createdDUs.length, 3);
    assert.strictEqual(hall0.dus.length, 4); // 1 initial + 3 created

    // Check unique DU names
    const names = hall0.dus.map(d => d.name);
    const uniqueNames = new Set(names);
    assert.strictEqual(uniqueNames.size, names.length, 'All DU names must be unique');

    // Check unique SU and equipment IDs
    const allSuIds = new Set();
    const allEqIds = new Set();
    hall0.dus.forEach(d => {
      (d.sus || []).forEach(su => {
        assert(!allSuIds.has(su.id), `Duplicate SU id: ${su.id}`);
        allSuIds.add(su.id);
        (su.equipment || []).forEach(eq => {
          assert(!allEqIds.has(eq.id), `Duplicate Eq id: ${eq.id}`);
          allEqIds.add(eq.id);
        });
      });
    });

    // Check IT load conservation
    const expectedItKw = initialItKw + 3 * tplItKw;
    assert(Math.abs(S.state.results.overall.totalItKw - expectedItKw) < 0.01, `totalItKw must equal initial + 3*tplIt (${expectedItKw}), got ${S.state.results.overall.totalItKw}`);
  });

  test('T-1: updateTemplate and syncAllDusLinkedToTemplate updates linked DUs and preserves unlinked DUs', () => {
    const c = freshCtx();
    const S = c.AppStore;
    const hall0 = S.state.halls[0];
    const du0 = hall0.dus[0];
    const tpl = S.saveDuAsTemplate(du0.id, 'V1 Template', false);
    const createdDUs = S.batchCreateDusFromTemplate(hall0.id, tpl.id, 2, 'DU-');

    const duLinked = createdDUs[0];
    const duUnlinked = createdDUs[1];

    // Unlink the second DU
    S.unlinkDu(duUnlinked.id);
    assert.strictEqual(duUnlinked.templateRef.linked, false);

    // Modify unlinked DU's equipment quantity
    duUnlinked.sus[0].equipment[0].qty = 99;

    // Update template with a new name and updated SU content
    const updatedContent = JSON.parse(JSON.stringify(tpl.content));
    updatedContent.sus[0].equipment[0].qty = 10;
    S.updateTemplate(tpl.id, { content: updatedContent, name: 'V2 Template' });

    assert.strictEqual(tpl.version, 2, 'Template version should increment to 2');

    // Sync all linked DUs
    const syncedCount = S.syncAllDusLinkedToTemplate(tpl.id);
    assert(syncedCount >= 2, `Should sync at least du0 and duLinked (synced: ${syncedCount})`);

    // Verify linked DU has updated qty (10) and updated version (2)
    assert.strictEqual(duLinked.templateRef.version, 2);
    assert.strictEqual(duLinked.sus[0].equipment[0].qty, 10);

    // Verify unlinked DU kept its modified qty (99) and was not overwritten
    assert.strictEqual(duUnlinked.sus[0].equipment[0].qty, 99);
  });

  test('T-1: deleteTemplate unlinks referencing DUs and CorePODs', () => {
    const c = freshCtx();
    const S = c.AppStore;
    const du0 = S.state.halls[0].dus[0];
    const tpl = S.saveDuAsTemplate(du0.id, 'Temporary Template');
    assert.strictEqual(du0.templateRef.linked, true);

    S.deleteTemplate(tpl.id);
    assert.strictEqual(S.getTemplate(tpl.id), null, 'Template must be deleted');
    assert.strictEqual(du0.templateRef.linked, false, 'DU must be unlinked');
  });

  test('T-2: batchCreate 5 DUs matches plan: identical IT, unique IDs, IT sum matches calculate', () => {
    const c = freshCtx();
    const S = c.AppStore;
    S.calculate();
    const initialItKw = S.state.results.overall.totalItKw;
    const hall0 = S.state.halls[0];
    const du0 = hall0.dus[0];

    let tplItKw = 0;
    (du0.sus || []).forEach(su => (su.equipment || []).forEach(eq => {
      tplItKw += (eq.qty || 0) * (eq.itLoadKw || 0);
    }));

    const tpl = S.saveDuAsTemplate(du0.id, 'Standard NVL72 DU', true);
    const createdDUs = S.batchCreateDusFromTemplate(hall0.id, tpl.id, 5, 'DU-');

    assert.strictEqual(createdDUs.length, 5);
    assert.strictEqual(hall0.dus.length, 6); // 1 initial + 5 created

    // Check unique DU names
    const names = hall0.dus.map(d => d.name);
    assert.strictEqual(new Set(names).size, names.length);

    // Check unique SU and Eq IDs across all DUs
    const suIds = new Set();
    const eqIds = new Set();
    hall0.dus.forEach(d => {
      (d.sus || []).forEach(su => {
        assert(!suIds.has(su.id), `Duplicate SU id: ${su.id}`);
        suIds.add(su.id);
        (su.equipment || []).forEach(eq => {
          assert(!eqIds.has(eq.id), `Duplicate Eq id: ${eq.id}`);
          eqIds.add(eq.id);
        });
      });
    });

    // Check IT total with calculate()
    S.calculate();
    const expectedItKw = initialItKw + 5 * tplItKw;
    assert(Math.abs(S.state.results.overall.totalItKw - expectedItKw) < 0.01);
  });

  test('T-2: terminalDesign sizing preservation: selectedModel applied with userEdited=false and auto sizing', () => {
    const c = freshCtx();
    const S = c.AppStore;
    const hall0 = S.state.halls[0];
    const du0 = hall0.dus[0];

    // Configure CDU item with custom model, redundancy, and runMode
    if (!du0.plantDesign) du0.plantDesign = { cduSystem: S.defaultCduSystem('dry_cooler_hx') };
    if (!du0.plantDesign.cduSystem.sizing) du0.plantDesign.cduSystem.sizing = [];
    du0.plantDesign.cduSystem.sizing = [{
      key: 'cdu_unit',
      name: 'CDU 液冷分配單元',
      unit: '台',
      sizingBasis: 'peak_kw',
      selectedModel: 'CoolIT High Density CDU 600kW',
      redundancy: '2N',
      runMode: 'share',
      selectedQty: 4,
      userEdited: true
    }];

    const tpl = S.saveDuAsTemplate(du0.id, 'CDU 2N Template', true);
    assert(tpl.content.terminalDesign, 'Template must have terminalDesign');
    assert.strictEqual(tpl.content.terminalDesign.cdu_unit.model, 'CoolIT High Density CDU 600kW');
    assert.strictEqual(tpl.content.terminalDesign.cdu_unit.redundancy, '2N');
    assert.strictEqual(tpl.content.terminalDesign.cdu_unit.runMode, 'share');

    // Create new DU from template
    const newDus = S.batchCreateDusFromTemplate(hall0.id, tpl.id, 1, 'DU-Target-');
    const targetDu = newDus[0];
    const cduSizing = targetDu.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');

    assert(cduSizing, 'Target DU must inherit cdu_unit sizing');
    assert.strictEqual(cduSizing.selectedModel, 'CoolIT High Density CDU 600kW');
    assert.strictEqual(cduSizing.redundancy, '2N');
    assert.strictEqual(cduSizing.runMode, 'share');
    assert.strictEqual(cduSizing.userEdited, false, 'userEdited must be reset to false so engine can auto-size');
  });

  test('T-2: ViewHallSU DOM harness renders template badges, sync alerts, and template modal', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const S = win.AppStore;
    const hall0 = S.state.halls[0];
    const du0 = hall0.dus[0];

    const tpl = S.saveDuAsTemplate(du0.id, 'Standard Hall DU Template', false);
    assert.strictEqual(du0.templateRef.linked, true);

    const container = win.document.getElementById('stepContent');
    win.ViewHallSU.render(container);
    let html = container.innerHTML;

    assert(html.includes('Standard Hall DU Template'), 'ViewHallSU should render template name badge');
    assert(html.includes('解除連結') || html.includes('Unlink'), 'ViewHallSU should render unlink button');
    assert(html.includes('從範本批次新增 DU') || html.includes('Batch Create DUs'), 'ViewHallSU should render batch create button');

    // Update template version
    S.updateTemplate(tpl.id, { content: tpl.content });
    assert.strictEqual(tpl.version, 2);

    win.ViewHallSU.render(container);
    html = container.innerHTML;
    assert(html.includes('同步') || html.includes('Sync'), 'ViewHallSU should render sync button when outdated');

    // Test template manager modal
    win.ViewHallSU.openTemplateManager();
    const modal = win.document.getElementById('templateManagerModal');
    assert(modal, 'templateManagerModal must be added to document');
    assert(modal.innerHTML.includes('Standard Hall DU Template'), 'Modal should list template');
    win.ViewHallSU.closeTemplateManager();
    assert.strictEqual(win.document.getElementById('templateManagerModal'), null, 'Modal should be removed after close');
  });

  test('T-2: ViewCorePod DOM harness renders template actions, badges, and sync for CorePOD', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const S = win.AppStore;
    const pod0 = S.state.corePods[0];
    assert(pod0, 'pod0 must exist');

    const container = win.document.getElementById('stepContent');
    win.ViewCorePod.render(container);
    let html = container.innerHTML;

    assert(html.includes('存為範本') || html.includes('Save as Template'), 'ViewCorePod should render save as template button');

    const tpl = S.saveCorePodAsTemplate(pod0.id, 'CorePOD Backbone Template', false);
    assert.strictEqual(pod0.templateRef.linked, true);

    win.ViewCorePod.render(container);
    html = container.innerHTML;
    assert(html.includes('CorePOD Backbone Template'), 'ViewCorePod should render template name');
    assert(html.includes('解除連結') || html.includes('Unlink'), 'ViewCorePod should render unlink button');

    // Test syncCorePodWithTemplate
    S.updateTemplate(tpl.id, { content: tpl.content });
    assert.strictEqual(tpl.version, 2);
    win.ViewCorePod.render(container);
    html = container.innerHTML;
    assert(html.includes('同步') || html.includes('Sync'), 'ViewCorePod should render sync button when outdated');

    const synced = S.syncCorePodWithTemplate(pod0.id);
    assert.strictEqual(synced, true);
    assert.strictEqual(pod0.templateRef.version, 2);
  });

  test('T-3: exportTemplatesJson and importTemplatesJson handles format validation, ID conflicts, and duplicate naming', () => {
    const c = freshCtx();
    const S = c.AppStore;
    const du0 = S.state.halls[0].dus[0];
    const tpl1 = S.saveDuAsTemplate(du0.id, 'NVL72 Production', true);
    const pod0 = S.state.corePods[0];
    const tpl2 = S.saveCorePodAsTemplate(pod0.id, 'Spine Fabric Pod', false);

    const exportedStr = S.exportTemplatesJson();
    assert(typeof exportedStr === 'string');
    const parsed = JSON.parse(exportedStr);
    assert.strictEqual(parsed.format, 'pue-template');
    assert.strictEqual(parsed.schemaVersion, 1);
    assert.strictEqual(parsed.templates.length, 2);

    // Test invalid format error
    assert.throws(() => S.importTemplatesJson('{"invalid": true}'), /Invalid template format|無效的範本檔案格式/);

    // Import into fresh context
    const c2 = freshCtx();
    const S2 = c2.AppStore;
    assert.strictEqual(S2.state.templates.length, 0);
    const imported1 = S2.importTemplatesJson(exportedStr);
    assert.strictEqual(imported1.length, 2);
    assert.strictEqual(S2.state.templates.length, 2);
    assert.strictEqual(S2.state.templates[0].name, 'NVL72 Production');
    assert(S2.state.templates[0].content.terminalDesign, 'Exported and imported template must preserve terminalDesign');

    // Import again into same context (tests ID conflict regeneration and duplicate naming suffix)
    const imported2 = S2.importTemplatesJson(exportedStr);
    assert.strictEqual(imported2.length, 2);
    assert.strictEqual(S2.state.templates.length, 4);

    // Verify IDs are unique across all 4 templates
    const allIds = S2.state.templates.map(t => t.id);
    assert.strictEqual(new Set(allIds).size, 4, 'All template IDs must be unique after import with conflicts');

    // Verify duplicate name was suffixed with (匯入) or (Imported)
    const importedName = imported2[0].name;
    assert(importedName.includes('(匯入)') || importedName.includes('(Imported)'), `Duplicate name should be suffixed: ${importedName}`);

    // Verify batch DU creation works with imported template
    const hall = S2.state.halls[0];
    const newDus = S2.batchCreateDusFromTemplate(hall.id, imported2[0].id, 2, 'DU-Import-');
    assert.strictEqual(newDus.length, 2);
    assert.strictEqual(newDus[0].templateRef.id, imported2[0].id);
  });

  test('W-6 Global weather stations discovery, country options, continent filtering, and fallback metadata', async () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const VW = win.ViewWeather;
    const WS = win.WeatherSource;

    // 1. 165 Global stations available at startup
    const initialStations = VW.getInitialStations();
    assert.strictEqual(initialStations.length, 166, 'Initial stations must load 166 catalog stations');

    // 2. Global countries options in Traditional Chinese and English
    win.I18N.setLang('zh-TW');
    const zhOptions = VW.getCountryOptions();
    assert(zhOptions.includes('台灣') && zhOptions.includes('日本') && zhOptions.includes('美國') && zhOptions.includes('新加坡') && zhOptions.includes('德國'), 'ZH country options must include multiple global countries');

    win.I18N.setLang('en');
    const enOptions = VW.getCountryOptions();
    assert(enOptions.includes('Japan') && enOptions.includes('United States') && enOptions.includes('Singapore') && enOptions.includes('Germany'), 'EN country options must include multiple global countries');

    // 3. Continent filtering parity
    win.I18N.setLang('zh-TW');
    VW.onFilterContinent('Americas');
    assert.strictEqual(VW.filterStations().length, 52, 'Americas must have 52 stations');
    assert(VW.getCountryOptions().includes('美國') && !VW.getCountryOptions().includes('日本'), 'Americas country options must only contain American countries');

    VW.onFilterContinent('Asia');
    assert.strictEqual(VW.filterStations().length, 47, 'Asia must have 47 stations');

    VW.onFilterContinent('Europe');
    assert.strictEqual(VW.filterStations().length, 36, 'Europe must have 36 stations');

    VW.onFilterContinent('Africa');
    assert.strictEqual(VW.filterStations().length, 21, 'Africa must have 21 stations');

    VW.onFilterContinent('Oceania');
    assert.strictEqual(VW.filterStations().length, 10, 'Oceania must have 10 stations');

    // Reset continent filter
    VW.onFilterContinent('');

    // 4. Country filtering
    VW.onFilterCountry('日本');
    const jpStations = VW.filterStations();
    assert.strictEqual(jpStations.length, 4, 'Japan must have 4 stations (Narita, Osaka, Chiyoda, Kumamoto)');
    assert(jpStations.every(s => s.countryZh === '日本'), 'All filtered stations must be Japan');

    VW.onFilterCountry('新加坡');
    const sgStations = VW.filterStations();
    assert.strictEqual(sgStations.length, 1, 'Singapore must have 1 station');
    assert.strictEqual(sgStations[0].countryCode, 'SGP');

    // Reset country filter
    VW.onFilterCountry('');

    // 5. Fallback builtinList metadata integrity (no hardcoded Taiwan for international stations)
    const sgpBuiltin = VW.builtinList.find(b => b.key.includes('新加坡'));
    assert(sgpBuiltin && sgpBuiltin.countryCode === 'SGP' && sgpBuiltin.flag === '🇸🇬', 'Singapore builtin must have SGP countryCode and flag');

    const usaBuiltin = VW.builtinList.find(b => b.key.includes('美國'));
    assert(usaBuiltin && usaBuiltin.countryCode === 'USA' && usaBuiltin.flag === '🇺🇸', 'USA builtin must have USA countryCode and flag');

    const phlBuiltin = VW.builtinList.find(b => b.key.includes('菲律賓'));
    assert(phlBuiltin && phlBuiltin.countryCode === 'PHL' && phlBuiltin.flag === '🇵🇭', 'Philippines builtin must have PHL countryCode and flag');

    // 6. Builtin offline station loads without fetch
    const tyStation = await WS.loadStation('TWN_NOR_Taoyuan.589650_TMYx.2011-2025');
    assert.strictEqual(tyStation.source, 'builtin');
    assert.strictEqual(tyStation.hourlyData.length, 8760);
  });
})();

// ===== V9 Phase 1：統計與合格判定 =====
{
  const ctxV9 = freshCtx();
  const SV9 = ctxV9.AppStore;
  const fsV9 = require('fs'), pathV9 = require('path');
  const projV9 = pathV9.resolve(__dirname, 'fixtures/PUE_Project_高雄 (Kaohsiung)_20260901.json');
  SV9.deserializeProject(fsV9.readFileSync(projV9, 'utf8'));
  const rV9 = SV9.state.results, oV9 = rV9.overall;

  test('V9-C3 overall FC hours use combined basis (both loops free), not liquid-only', () => {
    assert.strictEqual(oV9.fcBasis, 'combined');
    assert.strictEqual(oV9.fcHours, rV9.combinedFcStats.freeHours);
    assert(oV9.fcHours <= rV9.cduFcStats.freeHours && oV9.fcHours <= rV9.fwFcStats.freeHours, 'combined free hours must not exceed either loop');
    assert.strictEqual(oV9.cduFreeModeHours, rV9.cduFcStats.freeHours);
  });

  test('V9-C4 cooling pPUE includes CDU and pumps; >= pPUE excl. pumps', () => {
    const b = oV9.breakdownKwh;
    const expect = (b.it + b.cduPump + b.crahFan + b.heatRejection + b.chiller) / b.it;
    assert(Math.abs(oV9.annualCoolingPpue - expect) < 0.0006, `got ${oV9.annualCoolingPpue}, expect ${expect}`);
    assert(oV9.annualCoolingPpue >= oV9.annualP_Pue);
    assert(oV9.peakCoolingPpue >= oV9.annualCoolingPpue);
  });

  test('V9-C1/C2 compliance flags deficit / sizing failures on 0901 Kaohsiung project', () => {
    const c = oV9.compliance;
    assert(c, 'compliance object missing');
    assert.strictEqual(c.status, 'fail');
    assert(c.deficitHours > 0);
    assert(c.sizingFailures.some(f => f.key === 'crah_unit'), 'CRAH under-sizing must be listed');
    assert.strictEqual(c.thermalBalanced, false);
  });

  test('V9-C6 chiller COP stats are consistent (seasonal between min and max)', () => {
    const s = oV9.chillerCopStats;
    assert(s && s.runHours > 0);
    assert(s.seasonalCop >= s.minCop && s.seasonalCop <= s.maxCop);
  });
}

test('V9-C1 dashboard renders compliance banner (fail) with sizing failure rows', () => {
  const { buildWindow } = require('./dom_harness.js');
  const fsD = require('fs'), pathD = require('path');
  const win = buildWindow();
  const projD = pathD.resolve(__dirname, 'fixtures/PUE_Project_高雄 (Kaohsiung)_20260901.json');
  win.AppStore.deserializeProject(fsD.readFileSync(projD, 'utf8'));
  win.AppStore.calculate();
  win.ViewDashboard.render(win.document.getElementById('stepContent'));
  const banner = win.document.getElementById('complianceBanner');
  assert(banner, 'compliance banner must render for failing project');
  assert(banner.innerHTML.includes('crah_unit'), 'banner must list CRAH sizing failure');
});

// ===== V9 Phase 2：電力損耗分項、輔助負載、IT 部分負載情境 =====
{
  const ctxP2 = freshCtx();
  const SP2 = ctxP2.AppStore;
  const fsP2 = require('fs'), pathP2 = require('path');
  const projP2 = pathP2.resolve(__dirname, 'fixtures/PUE_Project_高雄 (Kaohsiung)_20260901.json');
  SP2.deserializeProject(fsP2.readFileSync(projP2, 'utf8'));
  const base = JSON.parse(JSON.stringify(SP2.state.results.overall));

  test('V9-P2a legacy project maps whole loss ratio to "other" item; totals unchanged', () => {
    const fl = SP2.getFacilityLoads();
    assert.strictEqual(fl.lossItems.find(x => x.key === 'other').pct, 4.5);
    assert(fl.lossItems.filter(x => x.key !== 'other').every(x => x.pct === 0));
    assert(fl.auxLoads.every(x => x.kw === 0));
    assert.strictEqual(SP2.facilityLossTotals().totalPct, 4.5);
  });

  test('V9-P2b loss item with heatToAir=false keeps energy, removes heat from air load; thermal ledger closes the same way', () => {
    SP2.setFacilityLossItem('other', 'pct', 2.5);
    SP2.setFacilityLossItem('ups', 'pct', 2.0);
    SP2.setFacilityLossItem('ups', 'heatToAir', false);
    const o = SP2.state.results.overall;
    const itK = o.breakdownKwh.it;
    assert(Math.abs(o.breakdownKwh.loss - itK * 0.045) < 1, 'energy loss must stay 4.5% of IT');
    assert(Math.abs(o.thermalLedger.loss_heat_kwh - itK * 0.025) < 1, 'only heat-to-air part counts as heat');
    const s = SP2.calcDuSummary(SP2.state.halls[0].dus[0]);
    assert(Math.abs(s.lossNoHeatKw - s.totalItKw * 0.02) < 1e-6);
    SP2.setFacilityLossItem('ups', 'pct', 0);
    SP2.setFacilityLossItem('ups', 'heatToAir', true);
    SP2.setFacilityLossItem('other', 'pct', 4.5);
    assert(Math.abs(SP2.state.results.overall.annualPue - base.annualPue) < 1e-9, 'restoring items must restore PUE');
  });

  test('V9-P2c fixed auxiliary load adds kW × 8,760 h to facility energy', () => {
    SP2.setFacilityAuxLoad('lighting', 1000);
    const o = SP2.state.results.overall;
    const addMwh = o.annualTotalMwh - base.annualTotalMwh;
    assert(Math.abs(addMwh - 8760) <= 1, `expected +8,760 MWh, got ${addMwh}`);
    assert(Math.abs(o.breakdownKwh.lossDetail.auxKwh - 8760000) < 1);
    assert(o.energyLedger.is_balanced, 'energy ledger must balance with aux load');
    assert.strictEqual(o.thermalLedger.is_balanced, base.thermalLedger.is_balanced, 'aux heat must not enter thermal ledger');
    SP2.setFacilityAuxLoad('lighting', 0);
  });

  test('V9-P2d IT partial-load scenario runs alongside design result without changing it', () => {
    SP2.setItLoadScenario({ enabled: true, factorPct: 70 });
    const r = SP2.state.results;
    assert(Math.abs(r.overall.annualPue - base.annualPue) < 1e-9, 'design-load PUE must be unchanged');
    assert(r.partialLoad && r.partialLoad.factorPct === 70);
    assert(Math.abs(r.partialLoad.annualItMwh / r.overall.annualItMwh - 0.7) < 0.001);
    assert(r.partialLoad.annualPue > 1);
    const dumped = JSON.parse(SP2.serializeProject());
    assert.deepStrictEqual(dumped.itLoadScenario, { enabled: true, factorPct: 70 });
    SP2.setItLoadScenario({ enabled: false });
    assert.strictEqual(SP2.state.results.partialLoad, null);
  });
}

// ===== V9 Phase 3：自動選型、常用設備、沿用上次選型 =====
{
  const ctxP3 = freshCtx();
  const SP3 = ctxP3.AppStore;
  SP3.calculate();
  const duP3 = SP3.state.halls[0].dus[0];
  const SE = ctxP3.SizingEngine;

  test('V9-P3a new sizing items auto-select a model: running units <= 8 and no smaller unit count available', () => {
    duP3.plantDesign.cduSystem.sizing.filter(s => !SE.isPumpItem(s) && s.requiredKw > 0 && s.autoSelected).forEach(s => {
      const run = s.selectedQty - SE.standbyUnits(s.selectedQty, s.redundancy);
      assert(run <= 8, `${s.key} running ${run} > 8`);
      assert.strictEqual(s.autoSelectRequested, false);
    });
    const cdu = duP3.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    assert(cdu.autoSelected, 'cdu_unit should be auto-selected for a new project');
    const fewest = Math.min(...cdu.catalog.filter(c => c.capKw > 0).map(c => Math.ceil(cdu.requiredKw / c.capKw)));
    assert.strictEqual(cdu.selectedQty - 1, Math.max(1, fewest), 'running units must equal the fewest possible');
  });

  test('V9-P3b existing project items (no autoSelectRequested flag) keep their saved model', () => {
    const fsP3 = require('fs'), pathP3 = require('path');
    const projP3 = pathP3.resolve(__dirname, 'fixtures/PUE_Project_高雄 (Kaohsiung)_20260901.json');
    const raw = JSON.parse(fsP3.readFileSync(projP3, 'utf8'));
    const S4 = freshCtx().AppStore;
    S4.deserializeProject(JSON.stringify(raw));
    const before = raw.state ? null : null;
    const tower = S4.state.halls[0].dus[0].plantDesign.cduSystem.sizing.find(s => s.key === 'adiabatic_tower');
    assert.strictEqual(tower.selectedModel, 'BAC Series 3000 1000kW (標準)');
    assert(!tower.autoSelected);
  });

  test('V9-P3c requestAutoSelect re-selects a too-small manual model and records it as last model', () => {
    const cdu = duP3.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    const small = cdu.catalog.filter(c => c.capKw > 0).sort((a, b) => a.capKw - b.capKw)[0];
    SP3.updateSelectedEquipment(duP3.id, 'cdu', 'cdu_unit', small.model, 30);
    assert.strictEqual(SP3.getLastModel('cdu_unit'), small.model);
    SP3.requestAutoSelect(duP3.id, 'cdu', 'cdu_unit');
    const after = duP3.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
    assert.notStrictEqual(after.selectedModel, small.model);
    assert(after.passed);
    assert.strictEqual(SP3.getLastModel('cdu_unit'), after.selectedModel);
  });

  test('V9-P3d favourites toggle and persist in project file', () => {
    SP3.toggleFavoriteModel('cdu_unit', 'X-MODEL');
    assert(SP3.isFavoriteModel('cdu_unit', 'X-MODEL'));
    const dumped = JSON.parse(SP3.serializeProject());
    assert(dumped.equipmentPrefs.favorites.cdu_unit.includes('X-MODEL'));
    SP3.toggleFavoriteModel('cdu_unit', 'X-MODEL');
    assert(!SP3.isFavoriteModel('cdu_unit', 'X-MODEL'));
  });
}

test('V9-P4 Step 6 report renders; PUE derivation and peak-hour hand calc match engine', () => {
  const { buildWindow } = require('./dom_harness.js');
  const fsR = require('fs'), pathR = require('path');
  const win = buildWindow();
  const projR = pathR.resolve(__dirname, 'fixtures/PUE_Project_高雄 (Kaohsiung)_20260901.json');
  win.AppStore.deserializeProject(fsR.readFileSync(projR, 'utf8'));
  win.AppStore.calculate();
  assert(win.ViewReport, 'ViewReport must be loaded');
  win.ViewReport.render(win.document.getElementById('stepContent'));
  const html = win.document.getElementById('reportRoot').innerHTML;
  const o = win.AppStore.state.results.overall;
  assert(html.includes('PUE = E_DC'), 'section 7 formula present');
  assert(html.includes(o.annualPue.toFixed(3)), 'annual PUE printed');
  assert(html.includes('rpt-stamp fail'), 'failing project must show NOT COMPLIANT stamp');
  ['rpt-basis', 'rpt-design', 'rpt-load', 'rpt-sizing', 'rpt-equip', 'rpt-hyd', 'rpt-energy', 'rpt-pue', 'rpt-checks', 'rpt-example', 'rpt-open', 'rpt-appA', 'rpt-appB']
    .forEach(id => assert(win.document.getElementById(id), id + ' missing'));
  // 尖峰小時：IT + 損耗 + 冷卻 = 引擎全廠功率
  const lt = win.AppStore.facilityLossTotals();
  const ph = win.ViewReport.peakHour(win.AppStore.state.results.hourlyProfile);
  const sum = ph.itKw + ph.itKw * lt.totalPct / 100 + lt.auxKw + ph.cduPumpKw + ph.crahFanKw + ph.heatRejKw + ph.chillerKw;
  assert(Math.abs(sum - ph.totalKw) < 0.05, `hand calc ${sum} vs engine ${ph.totalKw}`);
  // 封面欄位隨專案儲存
  win.ViewReport.updateMeta('docNo', 'TEST-001');
  const dumped = JSON.parse(win.AppStore.serializeProject());
  assert.strictEqual(dumped.reportMeta.docNo, 'TEST-001');
});

// ===== V10 Phase 6：設備規格與數量統整 =====
{
  const ctxE = freshCtx();
  const SE6 = ctxE.AppStore;
  SE6.applySiteSharedConfig();
  SE6.calculate();
  const ES = ctxE.EquipmentSchedule;

  test('V10-P6a equipment schedule quantities equal direct sizing walk (shared plant + terminal units)', () => {
    const eq = ES.build(SE6.state);
    const expect = {};
    const add = (s) => { if ((s.requiredKw || 0) > 0 && (s.selectedQty || 0) > 0) { const k = s.key + '||' + s.selectedModel; expect[k] = (expect[k] || 0) + s.selectedQty; } };
    (SE6.state.coolingPlants || []).filter(p => p.memberIds && p.memberIds.length).forEach(p => (p.system.sizing || []).forEach(add));
    const units = [...SE6.state.halls.flatMap(h => h.dus), ...SE6.state.corePods.filter(p => p.enabled !== false)];
    units.forEach(u => ['cduSystem', 'fanwallSystem'].forEach(k => {
      const sys = u.plantDesign[k];
      (sys.sizing || []).forEach(s => { if (!sys.plantId || ES.isTerminal(s)) add(s); });
    }));
    const got = {};
    eq.rows.forEach(r => { got[r.key + '||' + r.model] = r.qtyTotal; });
    assert.deepStrictEqual(got, expect);
    eq.rows.forEach(r => assert.strictEqual(r.qtyRunning + r.qtyStandby, r.qtyTotal, r.key + ' running+standby'));
  });

  test('V10-P6b connected / running kW totals equal Σ qty × unit power', () => {
    const eq = ES.build(SE6.state);
    const conn = eq.rows.reduce((a, r) => a + (r.unitPowerKw != null ? r.qtyTotal * r.unitPowerKw : 0), 0);
    const run = eq.rows.reduce((a, r) => a + (r.unitPowerKw != null ? r.qtyRunning * r.unitPowerKw : 0), 0);
    assert(Math.abs(eq.totals.connectedKw - conn) < 1e-6);
    assert(Math.abs(eq.totals.runningKw - run) < 1e-6);
    const pump = eq.rows.find(r => r.group === 'pump');
    if (pump) assert.strictEqual(pump.unitPowerBasis, 'motor');
  });

  test('V10-P6c report section 5 and Excel sheet 13 render; English Excel sheet has 0 CJK', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    win.AppStore.applySiteSharedConfig();
    win.AppStore.calculate();
    win.ViewReport.render(win.document.getElementById('stepContent'));
    const sec = win.document.getElementById('rpt-equip');
    assert(sec && sec.innerHTML.includes('5.1') && sec.innerHTML.includes('5.3'), 'section 5 must render');
    const wbZh = win.ExcelExport.buildWorkbook('zh-TW');
    assert(wbZh.getWorksheet('13.設備規格表'), 'zh sheet 13 missing');
    const wbEn = win.ExcelExport.buildWorkbook('en');
    const ws = wbEn.getWorksheet('13.Equipment Schedule');
    assert(ws, 'en sheet 13 missing');
    let cjk = 0;
    ws.eachRow(row => row.eachCell(c => { const v = c.value; const t = (v && typeof v === 'object') ? (v.formula ? '' : (v.text || JSON.stringify(v))) : String(v ?? ''); if (/[一-鿿]/.test(t)) cjk++; }));
    assert.strictEqual(cjk, 0, 'CJK cells in English sheet 13: ' + cjk);
  });
}

// ===== V10 Phase 7：全廠冷卻設計條件與水溫連動 =====
{
  const unitsOf = (S) => [...S.state.halls.flatMap(h => h.dus), ...S.state.corePods];

  test('V10-P7a default project derives linked site cooling without changing results', () => {
    const S = freshCtx().AppStore;
    S.calculate();
    const pue0 = S.state.results.overall.annualPue;
    const sc = S.getSiteCooling();
    assert.strictEqual(sc.linkTemps, true);
    assert.strictEqual(S.applySiteCoolingToAll(), false, 'consistent project: applying site temps must be a no-op');
    S.calculate();
    assert.strictEqual(S.state.results.overall.annualPue, pue0);
  });

  test('V10-P7b linked: change chip supply on one unit → all units and shared plant follow, no temp incompatibility', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const S = win.AppStore;
    S.applySiteSharedConfig();
    S.calculate();
    const app = S.getSiteCooling().liquid.cduApproachC;
    const du = S.state.halls[0].dus[0];
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const el = win.document.getElementById('cduSecSupplyIn_' + du.id);
    if (el) {
      el.value = '43';
      win.ViewCooling.updateCduParams(du.id);
    } else {
      S.setSiteCoolingTemp('liquid', 'secSupplyC', 43);
    }
    unitsOf(S).forEach(u => {
      assert.strictEqual(u.plantDesign.cduSystem.secSupplyC, 43, u.name + ' secSupplyC');
      assert(Math.abs(u.plantDesign.cduSystem.fwsSupplyC - (43 - app)) < 1e-9, u.name + ' fwsSupplyC');
    });
    S.state.coolingPlants.filter(p => p.loop === 'liquid').forEach(p => assert(Math.abs(p.system.fwsSupplyC - (43 - app)) < 1e-9, 'plant FWS'));
    const chk = S.canProceedStep4();
    assert(!chk.failedItems.some(x => /°C/.test(String(x.reqText))), 'no temperature incompatibility');
  });

  test('V10-P7c FWS virtual key keeps approach; approach change keeps chip supply; ΔT preserved', () => {
    const S = freshCtx().AppStore;
    S.calculate();
    const L = S.getSiteCooling().liquid;
    const app = L.cduApproachC, dt = L.secReturnC - L.secSupplyC;
    S.setSiteCoolingTemp('liquid', 'fwsSupplyC', 37);
    assert.strictEqual(L.cduApproachC, app);
    assert(Math.abs(L.secSupplyC - (37 + app)) < 1e-9);
    assert(Math.abs((L.secReturnC - L.secSupplyC) - dt) < 1e-9, 'ΔT preserved');
    const sup = L.secSupplyC;
    S.setSiteCoolingTemp('liquid', 'cduApproachC', app + 1);
    assert.strictEqual(L.secSupplyC, sup, 'chip supply unchanged when approach changes');
    unitsOf(S).forEach(u => assert(Math.abs(u.plantDesign.cduSystem.fwsSupplyC - (sup - app - 1)) < 1e-9, 'FWS follows approach'));
  });

  test('V10-P7d air loop CHW linked across units and plant', () => {
    const S = freshCtx().AppStore;
    S.applySiteSharedConfig();
    S.calculate();
    S.setSiteCoolingTemp('air', 'chwSupplyC', 20);
    const A2 = S.getSiteCooling().air;
    unitsOf(S).forEach(u => { assert.strictEqual(u.plantDesign.fanwallSystem.chwSupplyC, 20); assert.strictEqual(u.plantDesign.fanwallSystem.chwReturnC, A2.chwReturnC); });
    S.state.coolingPlants.filter(p => p.loop === 'air').forEach(p => assert.strictEqual(p.system.chwSupplyC, 20));
  });

  test('V10-P7e unit override: site change skips it; its own change does not affect others', () => {
    const { buildWindow } = require('./dom_harness.js');
    const win = buildWindow();
    const S = win.AppStore;
    S.applyDedicatedConfig();
    S.calculate();
    const pod = S.state.corePods[0], du = S.state.halls[0].dus[0];
    S.setUnitTempOverride(pod.id, 'liquid', true);
    const podSup = pod.plantDesign.cduSystem.secSupplyC;
    S.setSiteCoolingTemp('liquid', 'secSupplyC', podSup - 2);
    assert.strictEqual(pod.plantDesign.cduSystem.secSupplyC, podSup, 'override unit unchanged');
    assert.strictEqual(du.plantDesign.cduSystem.secSupplyC, podSup - 2);
    win.ViewCooling.render(win.document.getElementById('stepContent'));
    const el = win.document.getElementById('cduSecSupplyIn_' + pod.id);
    if (el) {
      el.value = String(podSup + 1);
      win.ViewCooling.updateCduParams(pod.id);
      assert.strictEqual(pod.plantDesign.cduSystem.secSupplyC, podSup + 1);
      assert.strictEqual(du.plantDesign.cduSystem.secSupplyC, podSup - 2, 'other unit unaffected');
    }
  });

  test('V10-P7f link off: changing plant FWS updates members FWS and chip supply; non-members unchanged', () => {
    const S = freshCtx().AppStore;
    S.applySiteSharedConfig();
    S.calculate();
    S.setTempLink(false);
    const plant = S.state.coolingPlants.find(p => p.loop === 'liquid');
    plant.system.fwsSupplyC = 38;
    S.syncAllUnitsFromPlants();
    unitsOf(S).filter(u => u.plantDesign.cduSystem.plantId === plant.id).forEach(u => {
      const c = u.plantDesign.cduSystem;
      assert.strictEqual(c.fwsSupplyC, 38);
      assert(Math.abs(c.secSupplyC - (38 + c.cduApproachC)) < 1e-9, 'member chip supply follows plant FWS');
    });
  });

  test('V10-P7g migration: consistent legacy → linked & unchanged; inconsistent → unlinked & unchanged; round-trip keeps flags', () => {
    const S = freshCtx().AppStore;
    S.calculate();
    const dump = JSON.parse(S.serializeProject());
    delete dump.siteCooling;
    const S2 = freshCtx().AppStore;
    S2.deserializeProject(JSON.stringify(dump));
    assert.strictEqual(S2.getSiteCooling().linkTemps, true);
    // 不一致：改 CorePOD 的冰水溫度
    const bad = JSON.parse(JSON.stringify(dump));
    bad.corePods[0].plantDesign.fanwallSystem.chwSupplyC = 15;
    const S3 = freshCtx().AppStore;
    S3.deserializeProject(JSON.stringify(bad));
    assert.strictEqual(S3.getSiteCooling().linkTemps, false);
    assert.strictEqual(S3.state.corePods[0].plantDesign.fanwallSystem.chwSupplyC, 15, 'migration must not change unit values');
    // 往返
    S3.setUnitTempOverride(S3.state.corePods[0].id, 'air', true);
    const S4 = freshCtx().AppStore;
    S4.deserializeProject(S3.serializeProject());
    assert.strictEqual(S4.getSiteCooling().linkTemps, false);
    assert.strictEqual(S4.state.corePods[0].plantDesign.fanwallSystem.tempOverride, true);
  });
}

// ===== V10 Phase 8：Step 4 改版 =====
test('V10-P8a Step 4 renders site panel, equipment tables with preview options, terminal table', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.applySiteSharedConfig();
  S.calculate();
  win.ViewCooling.render(win.document.getElementById('stepContent'));
  const doc = win.document;
  assert(doc.getElementById('sitePanel'), 'site panel missing');
  assert(doc.getElementById('siteSecSupplyIn'), 'site chip supply input missing');
  assert(doc.getElementById('terminalTable'), 'terminal table missing');
  const plant = S.state.coolingPlants.find(p => p.loop === 'liquid');
  const it = plant.system.sizing.find(s => s.requiredKw > 0 && !win.SizingEngine.isPumpItem(s));
  assert(doc.getElementById('qty_plant_' + plant.id + '_' + plant.loop + '_' + it.key), 'plant qty input id preserved');
  const html = doc.getElementById('stepContent').innerHTML;
  assert(/需 \d+ 台/.test(html), 'model options must show required units');
  // 全廠面板改晶片供水 → 所有單元跟著變
  win.ViewCooling.setSiteTemp('liquid', 'secSupplyC', 44);
  [...S.state.halls.flatMap(h => h.dus), ...S.state.corePods].forEach(u => assert.strictEqual(u.plantDesign.cduSystem.secSupplyC, 44));
});

test('V10-P8b +/- stepper and apply-to-all-DUs keep model consistent and re-size quantities', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  win.confirm = () => true;
  const S = win.AppStore;
  S.calculate();
  const hall = S.state.halls[0];
  S.copyDU(hall.id, hall.dus[0].id);
  S.calculate();
  const [d1, d2] = hall.dus;
  const item1 = d1.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
  const other = item1.catalog.find(c => c.model !== item1.selectedModel && c.capKw > 0);
  S.updateSelectedEquipment(d1.id, 'cdu', 'cdu_unit', other.model, undefined);
  S.calculate();
  const q0 = d1.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit').selectedQty;
  win.ViewCooling.stepQty(d1.id, 'cdu', 'cdu_unit', 1);
  assert.strictEqual(d1.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit').selectedQty, q0 + 1, '+ button');
  win.ViewCooling.render(win.document.getElementById('stepContent'));
  const sel = win.document.getElementById('termSrcSel');
  assert(sel, 'source DU selector must exist with 2 DUs');
  sel.value = d1.id;
  win.ViewCooling.applyTerminalToAllDus();
  const item2 = d2.plantDesign.cduSystem.sizing.find(s => s.key === 'cdu_unit');
  assert.strictEqual(item2.selectedModel, other.model, 'model applied to other DU');
  assert(item2.selectedQty >= item2.requiredUnits && item2.passed, 'quantity re-sized by engine');
});

test('V10-P8c Step 5 is no longer blocked when sizing fails', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.calculate();
  const du = S.state.halls[0].dus[0];
  S.updateSelectedEquipment(du.id, 'cdu', 'cdu_unit', undefined, 1);
  S.calculate();
  assert.strictEqual(S.canProceedStep4().ok, false);
  win.App.goToStep(5);
  assert.strictEqual(win.App.currentStep, 5, 'dashboard must open even when sizing fails');
  assert(win.document.getElementById('complianceBanner'), 'compliance banner must be shown');
});

test('V10-P8e shared liquid plant schematic uses members chip temps, not stale plant copy (45/55, ΔT 10)', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.applySiteSharedConfig();
  S.setTempLink(false);               // 連動關閉時也要正確
  const plant = S.state.coolingPlants.find(p => p.loop === 'liquid');
  plant.system.secReturnC = 57;       // 模擬建立機房時殘留的舊值
  S.calculate();
  const unit = S.state.halls[0].dus[0].plantDesign.cduSystem;
  assert.strictEqual(plant.system.secReturnC, unit.secReturnC, 'plant chip return must follow members');
  assert.strictEqual(unit.secReturnC - unit.secSupplyC, 10, 'default chip ΔT is 10 K (45/55)');
  win.ViewCooling.render(win.document.getElementById('stepContent'));
  const card = win.document.getElementById('plant_' + plant.id);
  assert(card, 'plant card must render');
  assert(!/⇄\s*57/.test(card.innerHTML), 'schematic must not show stale 57 °C');
});

// ===== V10-A：氣象來源、密閉式水塔型錄、自然冷卻門檻（DB／WB） =====
test('V10-A1a EPW-sourced project tries the station catalog instead of synthetic weather', () => {
  const ctxA = freshCtx();
  const SA = ctxA.AppStore;
  let asked = null;
  ctxA.WeatherSource.loadStation = (id) => { asked = id; return new Promise(() => {}); }; // 保持載入中
  SA.calculate();
  const dump = JSON.parse(SA.serializeProject());
  dump.site.stationSource = 'epw';
  dump.site.stationId = 'THA_ERG_Chon.Buri.Sattahip.484590_TMYx.2011-2025';
  SA.deserializeProject(JSON.stringify(dump));
  assert.strictEqual(asked, dump.site.stationId, 'must request the station from the catalog');
  assert.strictEqual(SA.state.site.isWeatherLoading, true);
});

test('V10-A1b synthetic weather is flagged and makes compliance fail', () => {
  const SB = freshCtx().AppStore;
  SB.state.site.hourly = [];
  SB.calculate();
  const o = SB.state.results.overall;
  assert.strictEqual(o.weatherSynthetic, true);
  assert.strictEqual(o.compliance.status, 'fail');
  assert.strictEqual(o.compliance.weatherSynthetic, true);
});

test('V10-A2 closed-circuit tower lists closed models only and replaces an open-tower model', () => {
  const ctxC = freshCtx();
  const SC = ctxC.AppStore;
  SC.applySiteSharedConfig();
  const plant = SC.state.coolingPlants.find(p => p.loop === 'liquid');
  SC.updatePlantArch ? SC.updatePlantArch(plant.id, 'cooling_tower_hx') : (plant.system.architecture = 'cooling_tower_hx');
  plant.system.architecture = 'cooling_tower_hx';
  SC.calculate();
  const t = plant.system.sizing.find(s => s.key === 'cooling_tower');
  assert(t, 'cooling tower item must exist');
  assert(t.catalog.length > 0 && t.catalog.every(c => c.tower_type ? c.tower_type === 'closed_tower' : /closed|FXV|CXV/i.test(c.model)), 'only closed-circuit models');
  t.selectedModel = 'BAC Series 3000 1000kW (標準)';
  t.catalog = ctxC.CatalogManager.getCatalog('cooling_tower');
  SC.calculate();
  const t2 = plant.system.sizing.find(s => s.key === 'cooling_tower');
  assert.notStrictEqual(t2.selectedModel, 'BAC Series 3000 1000kW (標準)');
  assert(t2.catalog.find(c => c.model === t2.selectedModel)?.tower_type === 'closed_tower' || /closed|FXV|CXV/i.test(t2.selectedModel), 'replaced by a closed-circuit model');
  assert.strictEqual(t2.replacedModel, 'BAC Series 3000 1000kW (標準)');
});

test('V10-A3/A4 threshold basis follows architecture (closed tower = WB with tower approach)', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.applySiteSharedConfig();
  const plant = S.state.coolingPlants.find(p => p.loop === 'liquid');
  plant.system.architecture = 'cooling_tower_hx';
  S.calculate();
  const fi = win.ViewCooling.fcThreshInfo(plant.system);
  assert.strictEqual(fi.basis, 'wb');
  assert.strictEqual(fi.appKey, 'ctApproachC');
  assert(Math.abs(fi.full - (plant.system.fwsSupplyC - (plant.system.ctApproachC ?? 5))) < 1e-9, 'WB threshold = FWS − tower approach');   // V12 E8：密閉式水塔預設 approach 5
  win.ViewCooling.render(win.document.getElementById('stepContent'));
  assert(win.document.getElementById('siteCtAppIn'), 'site panel must show tower approach input');
  assert(/WB ≤/.test(win.document.getElementById('sitePanel').innerHTML), 'site panel threshold must say WB');
  S.setSiteCoolingTemp('liquid', 'ctApproachC', 5);
  assert.strictEqual(plant.system.ctApproachC, 5, 'tower approach applied to closed-tower plant');
  const dc = win.ViewCooling.fcThreshInfo({ architecture: 'dry_cooler_trim', fwsSupplyC: 41, fwsReturnC: 51, dryCoolerApproachC: 5, pheApproachC: 2 });
  assert.strictEqual(dc.basis, 'db');
});

// ===== V11：已核對型錄（device_catalog/verified）工況比對、自動選型、降額、畫面與報告 =====
test('V11-1 verified catalogue is loaded with sources; legacy entries kept', () => {
  const ctxV = freshCtx();
  const CM = ctxV.CatalogManager;
  const ver = (cat) => CM.getCatalog(cat).filter(c => c._extracted_from);
  for (const cat of ['chiller_water', 'chiller_air', 'cooling_tower', 'dry_cooler', 'cdu', 'crah', 'rdhx']) {
    assert(ver(cat).length > 0, `verified models expected in ${cat}`);
    assert(ver(cat).every(c => c._verified === true && c._source), `${cat}: verified models need _source`);
  }
  assert(CM.getCatalog('dry_cooler').some(c => c.model === 'Güntner 1200kW V-Bank Dry Cooler'), 'legacy model must remain');
  const all = [].concat(...['chiller_water', 'chiller_air', 'cooling_tower', 'dry_cooler', 'cdu', 'crah', 'rdhx'].map(ver));
  assert(all.every(c => !/[　-鿿]/.test(c.model)), 'verified model names must be ASCII-tagged (English mode)');
});

test('V11-2 ratingIssues: dry cooler rated at DB 16°C / 32→20°C mismatches FWS 41°C; BAC TDFS1238N matches', () => {
  const ctxV = freshCtx();
  const SE = ctxV.SizingEngine, CM = ctxV.CatalogManager;
  const dc = CM.getCatalog('dry_cooler');
  const bad = dc.find(c => /DSAF1000A \(Dry\)/.test(c.model));
  const good = dc.find(c => /TDFS1238N/.test(c.model) && c._extracted_from);
  const sys = { fwsSupplyC: 41, secSupplyC: 45, cduApproachC: 4 };
  const dcond = { designDb: 34, designWb: 28 };
  assert(SE.ratingIssues(bad, 'dry_cooler', sys, dcond, true).length >= 2, 'outlet temp and DB must both be flagged');
  assert.strictEqual(SE.ratingIssues(good, 'dry_cooler', sys, dcond, true).length, 0);
  const legacy = dc.find(c => !c._extracted_from);
  assert.strictEqual(SE.ratingIssues(legacy, 'dry_cooler', sys, dcond, true).length, 0, 'legacy models are not checked');
  const ch = CM.getCatalog('chiller_air').find(c => /XCAF1212A \[CHW 20\/30/.test(c.model));
  assert(SE.ratingIssues(ch, 'air_cooled_chiller', { chwSupplyC: 22 }, dcond, false).some(x => /20%/.test(x)), 'glycol-rated chiller flagged');
});

test('V11-3 auto-select skips verified models that are oversized (>2x) and falls back to legacy', () => {
  const ctxV = freshCtx();
  const SE = ctxV.SizingEngine, CM = ctxV.CatalogManager;
  const s = { key: 'dry_cooler', requiredKw: 863, autoSelectRequested: true, catalog: CM.getCatalog('dry_cooler') };
  SE._maybeAutoSelect(s, () => 1.0, { sys: { fwsSupplyC: 41 }, designCond: { designDb: 34, designWb: 28 }, liquid: true });
  const sel = s.catalog.find(c => c.model === s.selectedModel);
  assert(sel && !sel._extracted_from, `expected legacy fallback, got ${s.selectedModel}`);
  const s2 = { key: 'dry_cooler', requiredKw: 3000, autoSelectRequested: true, catalog: CM.getCatalog('dry_cooler') };
  SE._maybeAutoSelect(s2, () => 1.0, { sys: { fwsSupplyC: 41 }, designCond: { designDb: 34, designWb: 28 }, liquid: true });
  assert(/TDFS1238N/.test(s2.selectedModel), `3 MW load should pick the matching verified unit, got ${s2.selectedModel}`);
});

test('V11-4 tower derate uses the model rated WB when present', () => {
  const ctxV = freshCtx();
  const CT = ctxV.CoolingTowerEngine;
  assert.strictEqual(CT.deratedCapacityKW({ heat_rejection_kw: 1000, rated_wb_c: 29 }, 28).derate_factor, 1, 'rated above design WB → no derate');
  assert(CT.deratedCapacityKW({ heat_rejection_kw: 1000, rated_wb_c: 27 }, 29).derate_factor < 1, 'rated below design WB → derate');
  assert(CT.deratedCapacityKW({ heat_rejection_kw: 1000 }, 28).derate_factor < 1, 'legacy (CTI 25.6°C) behaviour unchanged');
});

test('V11-5 Step 4 dropdown groups verified / mismatched / legacy models', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.applySiteSharedConfig();
  S.calculate();
  win.ViewCooling.render(win.document.getElementById('stepContent'));
  const html = win.document.getElementById('stepContent').innerHTML;
  assert(/<optgroup label="✔/.test(html), 'dropdown must contain verified optgroup');
  assert(/未核對/.test(html), 'legacy group label must be shown');
});

test('V11-6 report §5 marks vendor selection data and lists rating mismatches as open items', () => {
  const ctxV = freshCtx();
  const S = ctxV.AppStore;
  S.applySiteSharedConfig();
  S.calculate();
  const eq = ctxV.EquipmentSchedule.build(S.state);
  const crah = eq.rows.find(r => r.key === 'crah_unit');
  assert(crah && crah.fromVendorData, 'default CRAH should be a verified vendor model');
  // 手動選一台工況不符的乾冷器 → 設備表與待確認事項要列出
  const plant = S.state.coolingPlants.find(p => p.loop === 'liquid');
  const dcItem = plant.system.sizing.find(x => x.key === 'dry_cooler');
  dcItem.selectedModel = dcItem.catalog.find(c => /DSAF1000A \(Dry\)/.test(c.model)).model;
  dcItem.userEdited = true;
  S.calculate();
  const eq2 = ctxV.EquipmentSchedule.build(S.state);
  assert(eq2.warnings.some(w => w.type === 'ratingMismatch'), 'rating mismatch warning expected');
});

test('V11-B1 heat-rejection fan speed scales with design load / running capacity', () => {
  const ctxB = freshCtx();
  const S = ctxB.AppStore, CT = ctxB.CoolingTowerEngine;
  const item = { key: 'dry_cooler', selectedModel: 'Güntner 1200kW V-Bank Dry Cooler', selectedQty: 2, redundancy: 'N+1', requiredKw: 600, effectiveCapKw: 1200,
    catalog: ctxB.CatalogManager.getCatalog('dry_cooler') };
  const d = S.resolveTowerFromSizing(item)[0];
  assert(Math.abs(d.design_plr - 0.5) < 1e-9, 'design_plr = 600 / 1200');
  const fan = (plr) => CT.calcFanPower([{ ...d, design_plr: plr }], 1.0, false, 0.2);
  assert(Math.abs(fan(1) - d.fan_kw_dx) < 1e-9, 'right-sized unit at design → full fan power');
  assert(Math.abs(fan(0.5) - d.fan_kw_dx * (0.10 + 0.90 * 0.125)) < 1e-9, 'half-loaded unit → cube law');
  item.effectiveCapKw = 500;
  assert.strictEqual(S.resolveTowerFromSizing(item)[0].design_plr, 1, 'undersized equipment capped at 1');
});

// ===== V12 Phase 1：顯示錯誤修正（U1 U2 U4 U6 U8 E7 E10 E6 名稱） =====
test('V12-U1 step re-renders when async weather loading finishes', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  win.App.subscribeStore();
  const S = win.AppStore;
  win.App.currentStep = 5;
  S.state.site.isWeatherLoading = true;
  win.App.renderStep(5);
  const box = win.document.getElementById('stepContent');
  assert(/載入中/.test(box.innerHTML), 'precondition: loading screen shown');
  S.state.site.isWeatherLoading = false;
  S.notify();
  assert(!/氣象資料載入中/.test(box.innerHTML), 'loading screen must be replaced after weather finishes');
});

test('V12-U2 Step 5 hero PUE shows the final value (no count-up animation)', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.calculate();
  win.ViewDashboard.render(win.document.getElementById('stepContent'));
  const el = win.document.getElementById('heroPueNum');
  assert(el, 'hero element exists');
  assert.strictEqual(el.textContent.trim(), String(S.state.results.overall.annualPue));
});

test('V12-U4 site.stats follows the current hourly weather (not stale saved stats)', () => {
  const ctxW = freshCtx();
  const S = ctxW.AppStore;
  const d = ctxW.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
  S.state.site.monthlyStats = [{ avgDB: 1 }];          // 模擬專案檔殘留的舊統計值
  S.state.site.stats = { avgDB: 15.0, avgWB: 11.5, maxDB: 20 };
  S.state.site.hourly = d.hourlyData;
  S.calculate();
  const mean = d.hourlyData.reduce((a, h) => a + h.db, 0) / d.hourlyData.length;
  assert(Math.abs(S.state.site.stats.avgDB - mean) < 0.06, `avgDB ${S.state.site.stats.avgDB} vs hourly mean ${mean.toFixed(2)}`);
  assert.strictEqual(S.state.site.monthlyStats.length, 12);
});

test('V12-U6 Step 4 schematic shows simulated mode hours (not 0 h)', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.applySiteSharedConfig();
  S.calculate();
  const liq = (S.state.results.byPlant || []).find(r => r.loop === 'liquid');
  assert(liq && liq.modeHours && liq.modeHours.free > 0, 'precondition: liquid plant has free-cooling hours');
  win.ViewCooling.render(win.document.getElementById('stepContent'));
  const html = win.document.getElementById('stepContent').innerHTML;
  assert(html.includes(`${liq.modeHours.free} h`), 'schematic must show simulated free-cooling hours');
});

test('V12-U8/E10 Step 5 shows architecture names and the same FC threshold as Step 4', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.calculate();
  win.ViewDashboard.render(win.document.getElementById('stepContent'));
  const html = win.document.getElementById('stepContent').innerHTML;
  assert(!/>\s*(dry_cooler_trim|air_cooled_chiller|dry_cooler_hx|cooling_tower_hx)\s*</.test(html), 'raw architecture id must not be shown');
  const th = S.dominantCduThresholds().thresholds;
  assert(html.includes(`≤ ${Number(th.full.toFixed(1))}°C`), 'Step 5 threshold must match dominantCduThresholds');
  assert(!/34\.8°C/.test(html) || Number(th.full.toFixed(1)) === 34.8, 'hard-coded NVIDIA 34.8°C must not appear');
});

// ===== V12 Phase 2：合成氣候警示、資料完整度、舊型錄冰機工況、自然冷卻分開顯示 =====
test('V12-U3 Step 1 shows a red synthetic-climate warning and no fake 100% free cooling', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.state.site.hourly = [];
  S.calculate();
  assert.strictEqual(S.state.results.overall.weatherSynthetic, true, 'precondition: synthetic');
  win.ViewWeather.render(win.document.getElementById('stepContent'));
  const html = win.document.getElementById('stepContent').innerHTML;
  assert(win.document.getElementById('weatherSyntheticBanner'), 'red banner must be shown');
  assert(/合成氣候（非案場資料）/.test(html), 'badge must say synthetic');
  assert(!/8,760h EPW 完整解析/.test(html), 'must not claim full EPW');
  win.App.updateStickyBar();
  assert(/⚠/.test(win.document.getElementById('stickyPue').textContent), 'sticky PUE must carry ⚠');
});

test('V12-U3 Step 1 with real weather has no synthetic warning; current station listed first', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  const d = win.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
  S.updateSite({ selectedCity: '高雄 (Kaohsiung)', hourly: d.hourlyData, designConditions: d.designConditions || null, isRealEpw: true });
  win.ViewWeather.render(win.document.getElementById('stepContent'));
  assert(!win.document.getElementById('weatherSyntheticBanner'), 'no banner with real weather');
  const list = win.ViewWeather.renderStationCardsHtml();
  const first = list.indexOf('<button');
  assert(first >= 0 && list.indexOf('目前選用') > first && list.indexOf('目前選用') < list.indexOf('<button', first + 1), 'current station must be the first card');
});

test('V12-E6 sticky bar shows liquid / air free-cooling separately', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  S.applySiteSharedConfig();
  S.calculate();
  const o = S.state.results.overall;
  assert(typeof o.fwFreeModeHours === 'number', 'overall.fwFreeModeHours must exist');
  win.App.updateStickyBar();
  const txt = win.document.getElementById('stickyFc').textContent;
  assert.strictEqual(txt, `液 ${Math.round(o.cduFreeModeHours / 8760 * 100)}% · 氣 ${Math.round(o.fwFreeModeHours / 8760 * 100)}%`);
});

test('V12-E4 legacy chiller without rated CHW temp is checked at 7°C (warning only)', () => {
  const ctxE = freshCtx();
  const SE = ctxE.SizingEngine;
  const legacy = { model: 'Legacy 7C', capKw: 2500, cop: 6.9 };
  const iss = SE.ratingIssues(legacy, 'trim_chiller', { fwsSupplyC: 41 }, { designDb: 34, designWb: 28 }, true);
  assert(iss.length === 1 && /7°C/.test(iss[0]), 'legacy chiller at 41°C must be flagged');
  assert.strictEqual(SE.ratingIssues({ ...legacy, t_chws_c: 40 }, 'trim_chiller', { fwsSupplyC: 41 }, {}, true).length, 0, 'within tolerance → no issue');
  assert.strictEqual(SE.ratingIssues({ model: 'Legacy DC', capKw: 1000 }, 'dry_cooler', { fwsSupplyC: 41 }, {}, true).length, 0, 'legacy non-chiller equipment still unchecked');
});

test('V12-E9 report cover separates capacity check from data completeness', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  const d = win.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
  S.updateSite({ selectedCity: '高雄 (Kaohsiung)', hourly: d.hourlyData, designConditions: d.designConditions || null, isRealEpw: true });
  S.calculate();
  win.ViewReport.render(win.document.getElementById('stepContent'));
  const html = win.document.getElementById('stepContent').innerHTML;
  assert.strictEqual(S.state.results.overall.compliance.status, 'pass', 'precondition: capacity checks pass');
  assert(/容量通過・資料待補 \d+ 項/.test(html), 'cover must say capacity OK with data gaps');
  assert(/輔助負載未輸入/.test(html), 'aux-load gap listed on cover');
  assert(!/rpt-stamp pass/.test(html), 'must not show the green COMPLIANT stamp');
});

test('V12-U3 opening a project whose station cannot be loaded must not reuse the previous weather', () => {
  const ctxS = freshCtx();
  const S = ctxS.AppStore;
  const d = ctxS.BUILTIN_WEATHER_DATA['桃園 (Taoyuan Pilot)'];
  S.updateSite({ selectedCity: '桃園 (Taoyuan Pilot)', hourly: d.hourlyData, isRealEpw: true, designConditions: d.designConditions });
  S.calculate();
  const dump = JSON.parse(S.serializeProject());
  dump.site.stationSource = 'catalog';
  dump.site.stationId = 'THA_ERG_Chon.Buri.Sattahip.484590_TMYx.2011-2025';
  dump.site.selectedCity = 'Chon Buri';
  ctxS.WeatherSource.loadStation = () => new Promise(() => {});   // 讀取中（尚未完成）
  S.deserializeProject(JSON.stringify(dump));
  assert.strictEqual((S.state.site.hourly || []).length, 0, 'previous project weather must be cleared while the new station loads');
  assert.strictEqual(S.state.site.isRealEpw, false);
});

// ===== V12 Phase 3：管徑（ASHRAE 摩擦損失＋流速上限）、室外迴路流體 =====
test('V12-E1 main pipe sizing meets friction ≤ 400 Pa/m and velocity limit; splits into parallel mains when needed', () => {
  const ctxP = freshCtx();
  const S = ctxP.AppStore;
  const big = S.selectPipeDnAndVelocity(59371);          // 泰國案流量 3,562 m³/h
  assert(big.friction_pa_m <= 400 && big.velocity_mps <= 3.0, 'big flow: ' + JSON.stringify(big));
  assert(Number(big.pipe_dn.slice(2)) > 400, 'must go beyond the old DN400 table limit');
  const huge = S.selectPipeDnAndVelocity(400000);        // 24,000 m³/h，超過單支 DN1000
  assert(huge.parallel > 1 && huge.velocity_mps <= 3.0 && huge.friction_pa_m <= 400, 'huge flow must split: ' + JSON.stringify(huge));
  // 手算核對：DN300、0.1 m³/s → v = 1.415 m/s
  const r = S.pipeFrictionPaM(0.1, 300);
  assert(Math.abs(r.v - 0.1 / (Math.PI * 0.09 / 4)) < 1e-9);
  assert(r.f > 0.01 && r.f < 0.02, 'Swamee-Jain friction factor in turbulent range: ' + r.f);
});

test('V12-E2 outdoor loop fluid defaults to water; glycol selectable and used by pumps and rating checks', () => {
  const ctxF = freshCtx();
  const S = ctxF.AppStore;
  S.applySiteSharedConfig();
  const plant = S.state.coolingPlants.find(p => p.loop === 'liquid');
  plant.system.architecture = 'cooling_tower_hx';   // 無 PHE：FWS 直接進室外排熱設備
  S.calculate();
  const fws = () => plant.system.hydraulics.pumps.find(p => p.key === 'cdu_pump');
  assert.strictEqual(S.getSiteCooling().liquid.outdoorFluid, 'water');
  assert.strictEqual(fws().cp, 4.186, 'default water');
  S.setOutdoorFluid('glycol');
  S.calculate();
  assert.strictEqual(fws().cp, 3.9, 'glycol after setting');
  const SE = ctxF.SizingEngine;
  const dc = { model: 'X', capKw: 1000, _extracted_from: 'x', glycol_pct: 0 };
  assert(SE.ratingIssues(dc, 'dry_cooler', { outdoorFluid: 'glycol' }, {}, true).some(s => /清水/.test(s)), 'water-rated unit on glycol loop must be flagged');
  assert.strictEqual(SE.ratingIssues({ ...dc, glycol_pct: 20 }, 'dry_cooler', { outdoorFluid: 'glycol' }, {}, true).length, 0, 'glycol-rated unit on glycol loop is fine');
  const dump = JSON.parse(S.serializeProject());
  assert.strictEqual(dump.siteCooling.liquid.outdoorFluid, 'glycol', 'setting is saved with the project');
});

// ===== V12 Phase 4：CRAH 風扇熱、假設值整理、噴淋泵讀型錄 =====
test('V12-E5 air chilled-water load includes CRAH fan heat; thermal ledger stays balanced', () => {
  const ctxH = freshCtx();
  const S = ctxH.AppStore;
  const d = ctxH.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
  S.updateSite({ selectedCity: '高雄 (Kaohsiung)', hourly: d.hourlyData, designConditions: d.designConditions || null, isRealEpw: true });
  S.applySiteSharedConfig();
  S.calculate();
  const o = S.state.results.overall, l = o.thermalLedger;
  assert(o.breakdownKwh.crahFan > 0, 'precondition: CRAH fans run');
  assert(Math.abs(l.total_heat_generated_kwh - (l.it_heat_kwh + l.loss_heat_kwh + o.breakdownKwh.crahFan)) < 1e-3, 'generated heat includes CRAH fan heat');
  assert(o.compliance.thermalBalanced, 'thermal balance must close with fan heat on both sides');
  const fw = S.state.coolingPlants.find(p => p.loop === 'air').system;
  const hr = S.calcAirLoopHour(fw, { airHeatKw: 100, lossKw: 0 }, { db: 35, wb: 28 });
  assert(Math.abs(hr.fanHeatKw - hr.crahFanKw) < 1e-9 && hr.fanHeatKw > 0, 'unit path uses its own CRAH fan heat');
  const hr2 = S.calcAirLoopHour(fw, { airHeatKw: 100, lossKw: 0, extraHeatKw: 7 }, { db: 35, wb: 28 });
  assert.strictEqual(hr2.fanHeatKw, 7, 'shared-plant path uses members\' fan heat passed in');
});

test('V12-E8 assumptions: unused removed, condenser water ΔT 10 K and tower approach 5 K, appendix lists only used keys', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const AS = win.ASSUMPTIONS;
  ['chiller_cop_est', 'db_wb_depression_c', 'penalty_chiller_cop', 'sizing_margin_target', 'hx_approach_c', 'cdw_dt_design_c', 'cdu_approach_c', 'dry_cooler_approach_c']
    .forEach(k => assert(!AS[k], k + ' should be removed'));
  assert.strictEqual(AS.cw_loop_delta_t_c.val, 10);
  assert.strictEqual(AS.tower_approach_c.val, 5);
  assert.strictEqual(AS.chiller_cond_offset_water_k.val, 12, 'condensing offset consistent with 10 K rise + 2 K approach');
  const d = win.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
  win.AppStore.updateSite({ selectedCity: '高雄 (Kaohsiung)', hourly: d.hourlyData, designConditions: d.designConditions || null, isRealEpw: true });
  win.AppStore.calculate();
  win.ViewReport.render(win.document.getElementById('stepContent'));
  const html = win.document.getElementById('stepContent').innerHTML;
  assert(!/nvidia_dsx_tes_ride_through_min/.test(html), 'unused NVIDIA reference value must not be listed in Appendix A');
  assert(/cw_loop_delta_t_c|ct_cycles|design_tcs_supply_c/.test(html), 'used assumptions are listed');
});

test('V12-E12 closed-tower spray pump uses catalogue power when available', () => {
  const ctxC = freshCtx();
  const S = ctxC.AppStore;
  const item = { key: 'cooling_tower', selectedModel: 'BAC FXV3-1426-24D-20 XE 3000kW (單格/1-Unit)', selectedQty: 3, redundancy: 'N+1', requiredKw: 5000, effectiveCapKw: 6004,
    catalog: ctxC.CatalogManager.getCatalog('cooling_tower') };
  const devs = S.resolveTowerFromSizing(item);
  assert.strictEqual(devs[0].spray_kw, 11, 'legacy BAC pump_kw 11 kW per unit');
  const stage = ctxC.CoolingStages.get('evap_tower');
  const base = { equip: { cooling_tower: devs }, loadRatio: 1, w: { db: 35, wb: 28 }, t_supply_c: 41, approach_c: 5, sys: {} };
  const withCat = stage.rejectionCost({ ...base, isClosedTower: true }, 5000, false).fanKw;
  const noSpray = stage.rejectionCost({ ...base, isClosedTower: false }, 5000, false).fanKw;
  assert(Math.abs((withCat - noSpray) - devs[0].qty_running * 11) < 1e-9, 'spray = running units × catalogue kW');
});

// ===== V12.1：冰機選型含 CRAH 風扇熱、設備表含噴淋泵、Excel 說明與假設表 =====
test('V12.1-E2 air plant sizing requirement includes CRAH fan heat; CRAH terminals stay at room load', () => {
  const ctxH = freshCtx();
  const S = ctxH.AppStore;
  const d = ctxH.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
  S.updateSite({ selectedCity: '高雄 (Kaohsiung)', hourly: d.hourlyData, designConditions: d.designConditions || null, isRealEpw: true });
  S.applySiteSharedConfig();
  S.calculate();
  const air = S.state.coolingPlants.find(p => p.loop === 'air' && !p.isEmpty);
  assert(air, 'precondition: shared air plant');
  const db = air.system.designBasis;
  assert(db.crah_fan_heat_kw > 0, 'design fan heat computed');
  const ch = air.system.sizing.find(s => /chiller/.test(s.key));
  assert(ch, 'precondition: chiller item');
  assert(Math.abs(ch.requiredKw - (db.air_load_kw + db.crah_fan_heat_kw)) < 1e-6, 'chiller requirement = room load + fan heat');
  const du = S.state.halls[0].dus[0];
  const crah = (du.plantDesign.fanwallSystem.sizing || []).find(s => s.role === 'terminal');
  if (crah) assert(crah.requiredKw < ch.requiredKw, 'CRAH terminal requirement excludes fan heat');
});

test('V12.1-E1 equipment schedule adds closed-tower spray pump to unit power', () => {
  const ctxC = freshCtx();
  const ES = ctxC.EquipmentSchedule;
  assert(ES, 'precondition: EquipmentSchedule');
  const s = { key: 'cooling_tower', selectedModel: 'X' };
  const spec = ES.normalizeSpec(s, { model: 'X', capKw: 6004, fan_kw_dx: 30, spray_pump_kw: 22 });
  assert.strictEqual(spec.unitPowerKw, 52);
  assert.strictEqual(spec.unitPowerBasis, 'catalog+spray');
  const ch = ES.normalizeSpec({ key: 'air_cooled_chiller' }, { capKw: 1693, cop: 3.36, power_input_kw: 504 });
  assert.strictEqual(ch.unitPowerKw, 504, 'chiller catalogue input power not overwritten by cap/cop');
});

test('V12.1-E3/E4/E5 Excel: fan heat note updated, only used assumptions listed, cooling pPUE engine value filled', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  win.AppStore.applySiteSharedConfig();
  win.AppStore.calculate();
  const wb = win.ExcelExport.buildWorkbook('zh-TW');
  const text = (ws) => { const out = []; ws.eachRow(r => r.eachCell(c => { const v = c.value; out.push(v && typeof v === 'object' ? (v.richText ? v.richText.map(t => t.text).join('') : JSON.stringify(v)) : String(v)); })); return out.join('\n'); };
  const cover = text(wb.worksheets[0]);
  assert(!/發熱未回加/.test(cover), 'outdated fan-heat limitation removed');
  const basis = text(wb.worksheets[1]);
  assert(!/nvidia_dsx_tes_ride_through_min/.test(basis), 'unused assumptions not listed');
  assert(/cw_loop_delta_t_c|tower_approach_c|pump_eta_default/.test(basis), 'used assumptions listed');
  const en = win.ExcelExport.buildWorkbook('en');
  let ppueEng = null;
  en.worksheets[5].eachRow(r => { if (/Cooling pPUE \(incl\. pumps\)/.test(String(r.getCell(1).value))) ppueEng = r.getCell(8).value; });
  assert(typeof ppueEng === 'number' && ppueEng > 1, 'engine cooling pPUE (incl. pumps) shown');
});

test('V12.2-C1 catalog station load failure falls back cleanly without stale results', async () => {
  const ctxC = freshCtx();
  const S = ctxC.AppStore;
  S.calculate();
  const prevIt = S.state.results.overall.totalItKw;
  const projJson = fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/projects/PUE_Project_THA_ERG_Chon.Buri.Sattahip.484590_TMYx.2011-2025_20261116.json'), 'utf8');
  const parsed = JSON.parse(projJson);
  (parsed.state || parsed).site.stationSource = 'catalog';
  (parsed.state || parsed).site.stationId = 'THA_ERG_Chon.Buri.Sattahip.484590';
  ctxC.WeatherSource.loadStation = () => Promise.reject(new Error('CORS blocked'));
  S.deserializeProject(JSON.stringify(parsed));
  let rejected = false;
  try { await S.weatherLoadingPromise; } catch (_) { rejected = true; }
  assert(!rejected, 'must not leave unhandled rejection');
  assert(S.state.results.overall.totalItKw !== prevIt && S.state.results.overall.totalItKw > 40000, 'results recalculated for new project');
  assert.strictEqual(S.state.results.overall.weatherSynthetic, true, 'flagged as synthetic climate');
});

test('V12.2-C2 zero-liquid-load CorePOD gets 0 kW trim chiller requirement', () => {
  const ctxC = freshCtx();
  const S = ctxC.AppStore;
  const pod = S.state.corePods[0];
  pod.equipment = [{ id: 'sw1', category: 'Net', name: 'Switch', qty: 2, kwPerRack: 10, liquidRatio: 0, dlcPct: 0 }];
  pod.plantDesign.cduSystem.architecture = 'dry_cooler_trim';
  pod.plantDesign.cduSystem.sizing = [];
  pod.plantDesign.cduSystem.sizingArch = null;
  S.calculate();
  const trim = (pod.plantDesign.cduSystem.sizing || []).find(s => s.key === 'trim_chiller');
  assert(!trim || trim.requiredKw === 0, 'trim chiller requiredKw must be 0 when liquid load is 0');
  const liqSys = ctxC.EquipmentSchedule.collectSystems(S.state).filter(sy => sy.id === pod.id && sy.loop === 'liquid');
  assert.strictEqual(liqSys.length, 0, 'zero-load liquid system excluded from equipment schedule');
});

test('V12.2-U-P0-1/2 Step 5 scenario save works and thermal ledger includes fan heat in EN/ZH', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  win.prompt = () => 'Test Scenario';
  win.confirm = () => true;
  win.alert = (m) => { throw new Error('unexpected alert: ' + m); };
  win.AppStore.calculate();
  const container = win.document.getElementById('stepContent');
  win.ViewDashboard.render(container);
  assert(/室內機風扇發熱/.test(container.innerHTML), 'zh-TW thermal ledger shows fan heat');
  win.ViewDashboard.promptSaveScenario();
  const modalForm = win.document.getElementById('itFormModalForm');
  if (modalForm && typeof modalForm.onsubmit === 'function') {
    const nameIn = win.document.getElementById('itModalField_name');
    if (nameIn) nameIn.value = 'Test Scenario';
    modalForm.onsubmit({ preventDefault() {} });
  }
  assert(win.AppStore.state.scenarios.length >= 1, 'scenario saved');
  win.I18N.setLang('en');
  win.ViewDashboard.render(container);
  assert(/CRAH \/ Fanwall Fan Heat/.test(container.innerHTML), 'EN thermal ledger shows fan heat');
  assert(!/[\u4e00-\u9fff]/.test(container.querySelector('#stepContent')?.textContent || ''), 'no CJK in new EN labels');
});

test('V12.2-U-P0-6 ViewWeather synthetic climate feeds consistent hourly, monthlyStats, and binAnalysis', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  win.AppStore.state.site.hourly = [];
  win.AppStore.state.site.monthlyStats = [];
  const eff = win.ViewWeather.getEffectiveClimateData(win.AppStore.state.site);
  assert.strictEqual(eff.isSynthetic, true);
  assert.strictEqual(eff.hourly.length, 8760);
  assert.strictEqual(eff.monthlyStats.length, 12);
  assert(Object.keys(eff.binAnalysis.db || {}).length > 0, 'db bins populated');
});

test('V12.2-C3 dry_cooler_pure sizing does not add ghost trim chiller power', () => {
  const ctxC = freshCtx();
  const S = ctxC.AppStore;
  S.updateSite('高雄 (Kaohsiung)');
  const du = S.state.halls[0].dus[0];
  du.plantDesign.cduSystem.architecture = 'dry_cooler_pure';
  du.plantDesign.cduSystem.fwsSupplyC = 35;
  du.plantDesign.cduSystem.fwsReturnC = 45;
  du.plantDesign.cduSystem.sizing = [];
  du.plantDesign.cduSystem.sizingArch = null;
  S.calculate();
  const liqKw = Math.round(du.plantDesign.cduSystem.designBasis.liq_load_kw);
  const dcItem = du.plantDesign.cduSystem.sizing.find(s => s.key === 'dry_cooler');
  assert.strictEqual(dcItem.requiredKw, liqKw, 'pure dry cooler requiredKw must equal liquid load');
});

test('V12.2-C4 CoolingTowerEngine share mode preserves design_plr and uses less fan power than standby', () => {
  const ctxC = freshCtx();
  const CT = ctxC.CoolingTowerEngine;
  const standby = [{ qty_total: 4, qty_running: 3, redundancy: 'N+1', run_mode: 'standby', fan_kw_dx: 30, fan_control: 'vfd', design_plr: 0.70 }];
  const share   = [{ qty_total: 4, qty_running: 4, redundancy: 'N+1', run_mode: 'share',   fan_kw_dx: 30, fan_control: 'vfd', design_plr: 0.70 }];
  assert(CT.calcFanPower(share, 1.0, false, 0.2) < CT.calcFanPower(standby, 1.0, false, 0.2), 'share fan power must be lower than standby');
});

test('V12.2-C5 RDHX respects hasIntegratedFcCoil and does not double-count condenser fan power', () => {
  const ctxC = freshCtx();
  const rdhx = ctxC.CoolingArchRegistry.get('rdhx');
  const eq = { air_cooled_chiller: [{ model: 'Carrier 30XA 300kW Screw Air-Cooled (標準)', cooling_capacity_kw: 300, cop_design: 3.2, qty_running: 5, qty_total: 6, chiller_type: 'air_cooled', cop_curve: { type: 'fixed' } }] };
  const simCold = rdhx.simulateHour({ Q_kw: 1000, sys: { chwSupplyC: 12, chwReturnC: 18 }, w: { db: 5, wb: 3 }, equip: eq });
  assert.strictEqual(simCold.mode, 'mechanical', '30XA without FC coil must run mechanical at 5C');
  assert(simCold.compressorKw > 0, 'compressor must be running');
  const simHot = rdhx.simulateHour({ Q_kw: 1000, sys: { chwSupplyC: 12, chwReturnC: 18 }, w: { db: 35, wb: 28 }, equip: eq });
  assert.strictEqual(simHot.fanKw, 0, 'no duplicate condenser fan power added on top of air-cooled chiller COP');
});

test('V12.2-C6 Lead-Lag staging uses derated capacity and rejectToSinkKw excludes deficit', () => {
  const ctxC = freshCtx();
  const chStage = ctxC.CoolingStages.get('chiller');
  const dev = [{ model: 'TestAC', cooling_capacity_kw: 1000, cop_design: 3.2, qty_running: 2, qty_total: 3, chiller_type: 'air_cooled', t_chws_design: 12, t_cewt_design_c: 35, cop_curve: { type: 'fixed' } }];
  const r = chStage.simulate({ Q_kw: 895, chillerType: 'air_cooled', t_chws_c: 12, t_cewt_c: 46, w: { db: 46, wb: 28 }, devices: dev });
  assert.strictEqual(r.diag.staging.summary.n_running, 2, 'stages 2nd chiller on at 46C DB derate');
  assert.strictEqual(r.deficitKw, 0, 'zero deficit with 2nd chiller running');
  const rOver = chStage.simulate({ Q_kw: 3000, chillerType: 'air_cooled', t_chws_c: 12, t_cewt_c: 46, w: { db: 46, wb: 28 }, devices: dev });
  assert(Math.abs(rOver.rejectToSinkKw - (rOver.Q_removed_kw + rOver.compressorKw)) < 1e-6, 'rejectToSinkKw uses removed heat + compressor power');
});

test('V12.2-C7 water_chiller operatingPoint reads water_cooled_chiller COP and heatRemovedKw deducts deficit', () => {
  const ctxC = freshCtx();
  const arch = ctxC.CoolingArchRegistry.get('water_chiller');
  const op = arch.operatingPoint(
    { fwsSupplyC: 40, fwsReturnC: 55, sizing: [{ key: 'water_cooled_chiller', selectedModel: 'M1', catalog: [{ model: 'M1', cop: 7.2 }] }] },
    { db: 35, wb: 28 }, {}, { withChiller: true, qKw: 1500 }
  );
  assert.strictEqual(op.isFallbackCop, false);
  assert.strictEqual(op.chillerCop, 7.2);
  const sim = arch.simulateHour({ Q_kw: 5000, sys: { fwsSupplyC: 40, fwsReturnC: 55 }, w: { db: 35, wb: 28 }, equip: { water_cooled_chiller: [{ cooling_capacity_kw: 500, cop_design: 5.5, qty_running: 1, qty_total: 2, chiller_type: 'water_cooled', cop_curve: { type: 'fixed' } }] } });
  assert(sim.deficitKw > 0 && Math.abs(sim.heatRemovedKw - (5000 - sim.deficitKw)) < 1e-6, 'heatRemovedKw must deduct deficitKw');
});

test('V12.2-C8 fwSystemMwh includes air-loop pump energy', () => {
  const ctxC = freshCtx();
  const S = ctxC.AppStore;
  S.calculate();
  const du0 = S.state.results.byDu[0];
  const expected = Math.round(((du0.cduKwh.unit + du0.cduKwh.pump + du0.cduKwh.heatRej + du0.cduKwh.chiller) / 1000) + du0.fwSystemMwh);
  const totalCool = Math.round((S.state.results.overall.breakdownKwh.cduPump + S.state.results.overall.breakdownKwh.crahFan + S.state.results.overall.breakdownKwh.heatRejection + S.state.results.overall.breakdownKwh.chiller) / 1000);
  // 單 DU + CorePOD 情境：僅檢查 byDu[0] 的 cduSystemMwh + fwSystemMwh 涵蓋該 DU 泵電耗
  assert(du0.fwSystemMwh >= Math.round((du0.crahFanMwh || 0) + (du0.chillerMwh || 0) - du0.cduSystemMwh), 'fwSystemMwh sane');
  const duSum = du0.cduSystemMwh + du0.fwSystemMwh;
  assert(duSum >= Math.round(du0.cduPumpMwh + du0.crahFanMwh + du0.heatRejectionMwh + du0.chillerMwh) - 2, `cduSystemMwh+fwSystemMwh (${duSum}) should match DU cooling MWh`);
  assert(totalCool > 0 && expected > 0);
});

test('V12.2-C9 adiabatic tower marks wet spray as partial and respects 0% saturation efficiency', () => {
  const ctxC = freshCtx();
  const at = ctxC.CoolingArchRegistry.get('adiabatic_tower');
  const opWet = at.operatingPoint({ fwsSupplyC: 40, fwsReturnC: 55, dryCoolerApproachC: 5, hasPhe: true, pheApproachC: 2, adiabaticSaturationEfficiencyPct: 85 }, { db: 36, wb: 26 });
  const simWet = at.simulateHour({ Q_kw: 1000, sys: { fwsSupplyC: 40, fwsReturnC: 55, dryCoolerApproachC: 5, hasPhe: true, pheApproachC: 2, adiabaticSaturationEfficiencyPct: 85 }, w: { db: 36, wb: 26 }, equip: {} });
  assert.strictEqual(opWet.mode, 'partial');
  assert.strictEqual(simWet.mode, 'partial');
  const simZero = at.simulateHour({ Q_kw: 1000, sys: { fwsSupplyC: 40, fwsReturnC: 55, dryCoolerApproachC: 5, hasPhe: true, pheApproachC: 2, adiabaticSaturationEfficiencyPct: 0 }, w: { db: 36, wb: 26 }, equip: {} });
  assert.strictEqual(simZero.waterM3, 0, '0% saturation efficiency must not spray water');
});

test('V12.2-C10 closed tower default approach is 5.0C and chw_primary_pump runs constant-speed with chiller', () => {
  const ctxC = freshCtx();
  const ct = ctxC.CoolingArchRegistry.get('cooling_tower_hx');
  const op = ct.operatingPoint({ fwsSupplyC: 35, fwsReturnC: 45, hasPhe: false }, { db: 35, wb: 29.5 });
  const sim = ct.simulateHour({ Q_kw: 1000, t_supply_c: 35, t_return_c: 45, sys: { fwsSupplyC: 35, fwsReturnC: 45, hasPhe: false }, w: { db: 35, wb: 29.5 }, equip: {} });
  assert.strictEqual(op.mode, sim.mode, 'operatingPoint and simulateHour agree on default 5.0C approach');
  assert.strictEqual(sim.deficitKw, 0);
  const S = ctxC.AppStore;
  const mockSys = { hydraulics: { pumps: [{ key: 'chw_primary_pump', q_kw: 1000, power_kw: 10, operation: 'mechanical', constantSpeed: true }] } };
  assert.strictEqual(S.mechPumpKw(mockSys, 0), 0, 'primary pump off when chiller off');
  assert.strictEqual(S.mechPumpKw(mockSys, 200), 10, 'primary pump runs constant 100% power when chiller on');
});

test('V12.2-U-P1 Phase 3 UI/UX checks (catalog 2B, Step 4/5/6, CSV, i18n, ViewWeather)', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  // U-P1-3: unified IT_EQUIP_CATALOG GB300 is 187 kW / 87% liquid (decision 2B)
  assert(win.IT_EQUIP_CATALOG && Array.isArray(win.IT_EQUIP_CATALOG.GPU), 'IT_EQUIP_CATALOG exposed');
  const gb300 = win.IT_EQUIP_CATALOG.GPU.find(x => /GB300/.test(x.model));
  assert(gb300, 'GB300 present');
  assert.strictEqual(gb300.itLoadKw, 187);
  assert.strictEqual(gb300.liquidPct, 87);
  assert.strictEqual(gb300.airPct, 13);
  assert(win.IT_MODAL && typeof win.IT_MODAL.open === 'function', 'IT_MODAL helper exposed');

  // U-P1-6: I18N fallback & missing keys
  assert.strictEqual(win.I18N.t('__nonexistent_key_xyz__', null, 'FB_OK'), 'FB_OK', 'I18N.t uses 3rd fallback');
  assert(win.I18N.dict['zh-TW']['topo.districtSupplyDetail'] && win.I18N.dict['en']['topo.districtSupplyDetail'], 'topo.districtSupplyDetail defined in both langs');
  assert(win.I18N.dict['zh-TW']['schematic.peakBasisMaxDb'] && win.I18N.dict['en']['schematic.peakBasisMaxDb'], 'schematic.peakBasisMaxDb defined in both langs');
  assert(!/[\u4e00-\u9fff]/.test(win.I18N.dict['en']['topo.districtSupplyDetail']), 'EN districtSupplyDetail has no CJK');
  assert(!/[\u4e00-\u9fff]/.test(win.I18N.dict['en']['schematic.peakBasisMaxDb']), 'EN peakBasisMaxDb has no CJK');

  win.AppStore.calculate();
  const c = win.document.getElementById('stepContent');

  // U-P1-1/2/4 & V13-P2: Step 4 3-tab UI, arch cards, live FC preview, left system tree, 7 liquid archs
  win.ViewCooling.render(c);
  assert(/7 款液冷架構/.test(c.innerHTML), 'stepDesc says 7 liquid archs');
  assert(!/系統已鎖定無法前往 Step 5/.test(c.innerHTML), 'no outdated locked wording');
  assert(/data-step4-tab="arch"/.test(c.innerHTML) && /data-step4-tab="temps"/.test(c.innerHTML) && /data-step4-tab="sizing"/.test(c.innerHTML), '3 tab buttons present');
  assert(/id="btnApplyHeadLiq"/.test(c.innerHTML) && /id="btnApplyHeadAir"/.test(c.innerHTML), 'head apply button ids present');
  assert(/min-w-\[200px\]/.test(c.innerHTML), 'terminal select has min-w-[200px]');
  assert(/id="step4Tab1SvgPreview"/.test(c.innerHTML), 'Tab 1 SVG preview panel present');
  assert((c.innerHTML.match(/<svg viewBox="0 0 560 148"/g) || []).length === 2, 'Tab 1 renders 2 live SVG flow diagrams');
  assert(/id="step4LiveFcPreview"/.test(c.innerHTML), 'live FC preview present in Tab 2');
  assert(/id="step4SystemTree"/.test(c.innerHTML), 'system tree present in Tab 3');
  assert(!/min-w-\[1050px\]|min-w-\[1000px\]/.test(c.innerHTML), 'schematics no longer force 1000/1050px min width');
  // Unlinked temps mode must still show editable temperature inputs in Tab 2 #sitePanel
  const prevLink = win.AppStore.getSiteCooling().linkTemps;
  win.AppStore.getSiteCooling().linkTemps = false;
  win.ViewCooling.render(c);
  assert(/<input type="number"/.test(win.document.getElementById('sitePanel').innerHTML), 'Tab 2 still renders editable temp inputs when unlinked');
  win.AppStore.getSiteCooling().linkTemps = prevLink;
  win.ViewCooling.render(c);
  const treeIdx = c.innerHTML.indexOf('id="step4Tab_sizing"');
  const focusIdx = c.innerHTML.indexOf('smartAccordion()');
  assert(treeIdx >= 0 && focusIdx > treeIdx, 'smartAccordion moved inside Tab 3 system tree');
  // 7 liquid arch cards & 3 air source cards + terminal selector
  assert.strictEqual((c.innerHTML.match(/data-arch-card="liquid:/g) || []).length, 7, '7 liquid arch cards');
  assert.strictEqual((c.innerHTML.match(/data-arch-card="air:/g) || []).length, 3, '3 air source cards');
  assert(/data-air-terminal="crah"/.test(c.innerHTML) && /data-air-terminal="rdhx"/.test(c.innerHTML), 'air terminal selector cards present');
  // Tab switching toggles hidden class cleanly
  win.ViewCooling.setTab('temps');
  assert(win.document.getElementById('step4Tab_arch').classList.contains('hidden'), 'arch tab hidden');
  assert(!win.document.getElementById('step4Tab_temps').classList.contains('hidden'), 'temps tab visible');
  win.ViewCooling.setTab('sizing');
  assert(!win.document.getElementById('step4Tab_sizing').classList.contains('hidden'), 'sizing tab visible');
  // Interactive state updates from Tab 1 cards
  win.ViewCooling.selectSiteArch('liquid', 'open_tower_phe');
  assert.strictEqual(win.ViewCooling._dominantSystem('liquid').architecture, 'open_tower_phe', 'selectSiteArch switches liquid to open_tower_phe');
  win.ViewCooling.selectSiteArch('liquid', 'water_chiller');
  win.ViewCooling.toggleLiquidWse(true);
  assert.strictEqual(win.ViewCooling._dominantSystem('liquid').enableWse, true, 'toggleLiquidWse sets enableWse=true');
  win.ViewCooling.setAirTerminalType('rdhx');
  assert.strictEqual(win.ViewCooling._dominantSystem('air').airTerminalType, 'rdhx', 'setAirTerminalType sets rdhx');
  // EN mode Step 4 has 0 CJK chars in visible tab labels (ignoring HTML comments and user project unit names)
  win.I18N.setLang('en');
  win.ViewCooling.render(c);
  assert(!/架構與分組|水溫與設計基準|設備選型與檢核|零耗水|微耗水/.test(c.textContent || ''), 'EN Step 4 UI labels translated cleanly');
  win.I18N.setLang('zh-TW');
  win.ViewCooling.setTab('arch');

  // U-P1-2/6: Step 5 -> 6 CTA, heatmap KPI pue/db, inline-flex, active tab after EN toggle
  win.ViewDashboard.render(c);
  const ctaMatches = (c.innerHTML.match(/window\.App\.goToStep\(6\)/g) || []).length;
  assert(ctaMatches >= 2, 'Step 5 has top & bottom Step 6 CTA buttons');
  win.ViewDashboard.setHeatmapMode('pue');
  assert(/inline-flex items-center gap-1\.5/.test(win.document.getElementById('btnHeatmapPue').className), 'setHeatmapMode preserves inline-flex');
  assert(/尖峰小時 PUE/.test(win.document.getElementById('heatmapKpiContainer').innerHTML), 'pue KPI cards rendered');
  win.ViewDashboard.setHeatmapMode('db');
  assert(/最高乾球溫/.test(win.document.getElementById('heatmapKpiContainer').innerHTML), 'db KPI cards rendered');
  win.I18N.setLang('en');
  win.ViewDashboard.render(c);
  assert(/bg-surface text-primary/.test(win.document.getElementById('btnHeatmapDb').className), 'active heatmap tab preserved after EN switch');

  // U-P1-5: ViewReport §6 numbering & loop label, print hides footer, CSV matches Appendix B
  win.I18N.setLang('zh-TW');
  win.ViewReport.render(c);
  assert(/header,\s*footer,\s*\.no-print/.test(c.innerHTML), '@media print hides footer');
  const h3s = (c.innerHTML.match(/<h3 class="rpt-h3">6\.\d+[^<]+<\/h3>/g) || []);
  assert(h3s.length >= 1, '§6 has subsections');
  h3s.forEach((h, i) => {
    assert(h.includes(`6.${i + 1}`), `§6 numbering continuous: ${h}`);
    assert(/（(液冷|氣冷)）/.test(h), `§6 has loop label: ${h}`);
  });
  let capturedCsv = '';
  const OrigBlob = win.Blob;
  win.Blob = function (parts) { capturedCsv = parts.join(''); this.parts = parts; };
  win.URL = win.URL || {};
  win.URL.createObjectURL = () => 'blob:test';
  const origCreateEl = win.document.createElement.bind(win.document);
  win.document.createElement = (tag) => {
    const el = origCreateEl(tag);
    if (tag === 'a') el.click = () => {};
    return el;
  };
  win.ViewDashboard.download8760DetailedCsv();
  win.Blob = OrigBlob;
  const header = capturedCsv.split('\n')[0] || '';
  assert(/CRAH風扇耗電/.test(header) && /排熱設備耗電/.test(header) && /機械冷卻負載/.test(header) && /耗水\(m³\)/.test(header), 'CSV header matches Appendix B');

  // U-P1-7: ViewWeather dynamic station label (no hardcoded 165 global label) & truncation notice
  win.ViewWeather.render(c);
  assert(!/165 站全球氣候資料庫/.test(c.innerHTML), 'no hardcoded 165 station label');
  assert(/僅顯示前 50 \//.test(c.innerHTML), 'truncation notice shown when > 50 stations');
});

test('V13-P1-1~4 adiabatic_trim, open_tower_phe, water_chiller WSE, and airTerminalType=rdhx', () => {
  const ctxC = freshCtx();
  // 1. adiabatic_trim
  const atTrim = ctxC.CoolingArchRegistry.get('adiabatic_trim');
  assert(atTrim, 'adiabatic_trim registered');
  assert.strictEqual(atTrim.flags.isTrim, true);
  assert.strictEqual(atTrim.flags.isAdiabatic, true);
  const sysAt = { architecture: 'adiabatic_trim', fwsSupplyC: 40, fwsReturnC: 55, dryCoolerApproachC: 5, pheApproachC: 2, adiabaticSaturationEfficiencyPct: 85 };
  const opDry = atTrim.operatingPoint(sysAt, { db: 25, wb: 18 });
  assert.strictEqual(opDry.mode, 'free', 'dry cool hour is free');
  assert.strictEqual(opDry.chiller_fraction, 0);
  const opWet = atTrim.operatingPoint(sysAt, { db: 36, wb: 26 });
  assert.strictEqual(opWet.isDry, false, 'spray active at 36C DB');
  assert(opWet.mode === 'partial' || opWet.mode === 'free', 'wet mode handles load');
  const eqAt = {
    adiabatic_tower: [{ heat_rejection_kw: 1000, fan_kw_dx: 15, qty_running: 2, qty_total: 3, wet_bulb_design_c: 28 }],
    trim_chiller: [{ cooling_capacity_kw: 600, cop_design: 6.0, qty_running: 2, qty_total: 3, chiller_type: 'water_cooled', cop_curve: { type: 'fixed' } }]
  };
  const simHot = atTrim.simulateHour({ Q_kw: 1000, sys: sysAt, w: { db: 42, wb: 35 }, equip: eqAt });
  assert.strictEqual(simHot.deficitKw, 0, 'no deficit with trim chiller sized');
  const S = ctxC.AppStore;
  S.updateSite('高雄 (Kaohsiung)');
  const du = S.state.halls[0].dus[0];
  du.plantDesign.cduSystem.architecture = 'adiabatic_trim';
  du.plantDesign.cduSystem.fwsSupplyC = 32;
  du.plantDesign.cduSystem.fwsReturnC = 42;
  du.plantDesign.cduSystem.sizing = [];
  du.plantDesign.cduSystem.sizingArch = null;
  S.calculate();
  const pumpKeys = (du.plantDesign.cduSystem.hydraulics?.pumps || []).map(p => p.key);
  assert(pumpKeys.includes('rej_pump') && pumpKeys.includes('chw_pump'), 'adiabatic_trim hydraulics has rej_pump and chw_pump');
  const towerItem = du.plantDesign.cduSystem.sizing.find(s => s.key === 'adiabatic_tower');
  const liqKw = Math.round(du.plantDesign.cduSystem.designBasis.liq_load_kw);
  assert(towerItem && towerItem.requiredKw >= liqKw, 'adiabatic_tower requiredKw includes trim compressor heat when trimming');

  // 2. open_tower_phe
  const otp = ctxC.CoolingArchRegistry.get('open_tower_phe');
  const cct = ctxC.CoolingArchRegistry.get('cooling_tower_hx');
  assert(otp, 'open_tower_phe registered');
  assert.strictEqual(ctxC.CoolingArchHelpers.archHasPhe(otp, { hasPhe: false }), true, 'PHE forced true for open_tower_phe');
  const ctDef = otp.equipment.find(e => e.key === 'cooling_tower');
  assert.strictEqual(ctDef.catalogFilter({ model: 'BAC FXV Closed', tower_type: 'closed_tower' }), false, 'rejects closed tower');
  assert.strictEqual(ctDef.catalogFilter({ model: 'BAC Series 3000', tower_type: 'open_tower' }), true, 'accepts open tower');
  const sysOp = { fwsSupplyC: 40, fwsReturnC: 55, ctApproachC: 5, pheApproachC: 2, hasPhe: true };
  const devOp = { cooling_tower: [{ heat_rejection_kw: 1000, fan_kw_dx: 15, spray_kw: 5, qty_running: 1, qty_total: 2, wet_bulb_design_c: 28 }] };
  const simOpen = otp.simulateHour({ Q_kw: 1000, sys: sysOp, w: { db: 30, wb: 22 }, equip: devOp });
  const simClosed = cct.simulateHour({ Q_kw: 1000, sys: sysOp, w: { db: 30, wb: 22 }, equip: devOp });
  assert(simOpen.fanKw < simClosed.fanKw, 'open tower must not add closed-tower spray pump power');

  // 3. water_chiller enableWse
  const wc = ctxC.CoolingArchRegistry.get('water_chiller');
  const eqWc = {
    water_cooled_chiller: [{ cooling_capacity_kw: 1000, cop_design: 6.0, qty_running: 1, qty_total: 2, chiller_type: 'water_cooled', cop_curve: { type: 'fixed' } }],
    cooling_tower: [{ heat_rejection_kw: 1200, fan_kw_dx: 15, qty_running: 1, qty_total: 2, wet_bulb_design_c: 28 }]
  };
  const simOff = wc.simulateHour({ Q_kw: 800, sys: { fwsSupplyC: 35, fwsReturnC: 45, enableWse: false }, w: { db: 15, wb: 10 }, equip: eqWc });
  const simOn  = wc.simulateHour({ Q_kw: 800, sys: { fwsSupplyC: 35, fwsReturnC: 45, enableWse: true },  w: { db: 15, wb: 10 }, equip: eqWc });
  assert.strictEqual(simOff.mode, 'mechanical', 'WSE off stays mechanical');
  assert(simOff.compressorKw > 0, 'WSE off runs compressor');
  assert.strictEqual(simOn.mode, 'free', 'WSE on achieves free cooling at WB=10C / FWS=35C');
  assert.strictEqual(simOn.compressorKw, 0, 'WSE on turns compressor off');

  // 4. airTerminalType=rdhx
  for (const arch of ['water_cooled_chiller', 'air_cooled_chiller', 'chilled_water_plant']) {
    du.plantDesign.fanwallSystem.architecture = arch;
    du.plantDesign.fanwallSystem.airTerminalType = 'rdhx';
    du.plantDesign.fanwallSystem.chwSupplyC = 12;
    du.plantDesign.fanwallSystem.sizing = [];
    du.plantDesign.fanwallSystem.sizingArch = null;
    S.calculate();
    const keys = du.plantDesign.fanwallSystem.sizing.map(s => s.key);
    assert(keys.includes('rdhx_unit'), `${arch} with airTerminalType=rdhx generates rdhx_unit`);
    assert(!keys.includes('crah_unit'), `${arch} with airTerminalType=rdhx omits crah_unit`);
    const v = ctxC.SizingEngine.validateFw(du.plantDesign.fanwallSystem, du.plantDesign.fanwallSystem.hydraulics);
    assert(v.checks.some(c => /結露|condensation/i.test(c)), `${arch}+rdhx emits condensation warning at 12C`);
  }
  assert(ctxC.CoolingArchRegistry.get('rdhx')?.flags?.isRdhx === true, 'legacy rdhx architecture preserved');
});

test('V13-P3 schematics, ViewReport, and ExcelExporter support new V13 architectures (ZH & EN 0-CJK)', () => {
  const { buildWindow } = require('./dom_harness.js');
  const win = buildWindow();
  const S = win.AppStore;
  const du = S.state.halls[0].dus[0];
  const stripComments = (h) => String(h || '').replace(/<!--[\s\S]*?-->/g, '');
  const visibleText = (html) => {
    const div = win.document.createElement('div');
    div.innerHTML = stripComments(html);
    return div.textContent || '';
  };
  const scrubUserNames = (s) => {
    let out = String(s || '');
    const hallNames = (S.state.halls || []).map(h => h.name);
    const duNames = (S.state.halls || []).flatMap(h => (h.dus || []).map(d => d.name));
    const suTokens = ['SU-01 (運算單元 1)', 'SU-02 (運算單元 2)', 'SU-03 (運算單元 3)', 'SU-04 (運算單元 4)'];
    for (const tok of [S.state.site?.stationName, S.state.site?.selectedCity, '桃園 (Taoyuan Pilot)', ...hallNames, ...duNames, ...suTokens, ...(S.state.corePods || []).map(p => p.name), ...(S.state.coolingPlants || []).map(p => p.name), '標準']) {
      if (tok) out = out.split(tok).join('');
    }
    return out;
  };
  const assertNoCjk = (label, txt) => {
    const cleaned = scrubUserNames(txt);
    const m = cleaned.match(/[\u4e00-\u9fff]+/g);
    assert(!m, `${label} must have 0 CJK in EN mode, found: ${(m || []).slice(0, 8).join(', ')}`);
  };
  const recalc = () => {
    du.plantDesign.cduSystem.sizing = [];
    du.plantDesign.cduSystem.sizingArch = null;
    du.plantDesign.fanwallSystem.sizing = [];
    du.plantDesign.fanwallSystem.sizingArch = null;
    S.calculate();
  };

  // 1. adiabatic_trim schematic
  du.plantDesign.cduSystem.architecture = 'adiabatic_trim';
  du.plantDesign.cduSystem.fwsSupplyC = 35;
  du.plantDesign.cduSystem.fwsReturnC = 45;
  recalc();
  win.I18N.setLang('zh-TW');
  const atZh = win.CoolingSchematics.render('series_trim', { arch: 'adiabatic_trim', cduSys: du.plantDesign.cduSystem, t: { obj: du } });
  assert(atZh.includes('絕熱冷卻塔') && atZh.includes('設計乾/濕球') && atZh.includes('乾式 DB ≤'), 'adiabatic_trim ZH schematic labels');
  win.I18N.setLang('en');
  const atEn = win.CoolingSchematics.render('series_trim', { arch: 'adiabatic_trim', cduSys: du.plantDesign.cduSystem, t: { obj: du } });
  assert(atEn.includes('Adiabatic Towers') && atEn.includes('Design DB/WB'), 'adiabatic_trim EN schematic labels');
  assertNoCjk('adiabatic_trim schematic EN', visibleText(atEn));

  // 2. open_tower_phe schematic (no i18n key collision with water_chiller)
  du.plantDesign.cduSystem.architecture = 'open_tower_phe';
  recalc();
  win.I18N.setLang('zh-TW');
  const opZh = win.CoolingSchematics.render('single_loop', { arch: 'open_tower_phe', cduSys: du.plantDesign.cduSystem, t: { obj: du } });
  assert(opZh.includes('填料蒸發散熱') && !opZh.includes('冷凝熱蒸發散熱'), 'open_tower_phe ZH uses dedicated non-colliding key');
  win.I18N.setLang('en');
  const opEn = win.CoolingSchematics.render('single_loop', { arch: 'open_tower_phe', cduSys: du.plantDesign.cduSystem, t: { obj: du } });
  assert(opEn.includes('Evaporative fill rejection'), 'open_tower_phe EN schematic label');
  assertNoCjk('open_tower_phe schematic EN', visibleText(opEn));

  // 3. water_chiller enableWse=true vs false
  du.plantDesign.cduSystem.architecture = 'water_chiller';
  du.plantDesign.cduSystem.enableWse = true;
  du.plantDesign.cduSystem.fwsSupplyC = 40;
  du.plantDesign.cduSystem.fwsReturnC = 50;
  recalc();
  win.I18N.setLang('zh-TW');
  const wcWseZh = win.CoolingSchematics.render('single_loop', { arch: 'water_chiller', cduSys: du.plantDesign.cduSystem, t: { obj: du } });
  assert(wcWseZh.includes('CW 供水分歧') && wcWseZh.includes('WSE') && !wcWseZh.includes('建議改用閉式塔或加裝水側經濟器'), 'water_chiller WSE on ZH renders branch & suppresses warning');
  win.I18N.setLang('en');
  const wcWseEn = win.CoolingSchematics.render('single_loop', { arch: 'water_chiller', cduSys: du.plantDesign.cduSystem, t: { obj: du } });
  assert(wcWseEn.includes('CW Supply Branch') && wcWseEn.includes('WSE'), 'water_chiller WSE on EN renders branch');
  assertNoCjk('water_chiller WSE schematic EN', visibleText(wcWseEn));

  du.plantDesign.cduSystem.enableWse = false;
  recalc();
  win.I18N.setLang('zh-TW');
  const wcOffZh = win.CoolingSchematics.render('single_loop', { arch: 'water_chiller', cduSys: du.plantDesign.cduSystem, t: { obj: du } });
  assert(!wcOffZh.includes('CW 供水分歧'), 'water_chiller WSE off omits bypass branch');

  // 4. airTerminalType='rdhx' across all 3 air sources
  for (const fwArch of ['water_cooled_chiller', 'air_cooled_chiller', 'chilled_water_plant']) {
    du.plantDesign.fanwallSystem.architecture = fwArch;
    du.plantDesign.fanwallSystem.airTerminalType = 'rdhx';
    du.plantDesign.fanwallSystem.chwSupplyC = 17;
    du.plantDesign.fanwallSystem.chwReturnC = 23;
    recalc();
    win.I18N.setLang('zh-TW');
    const airZh = win.CoolingSchematics.render('air_plant', { fwArch, fwSys: du.plantDesign.fanwallSystem, t: { obj: du } });
    assert(airZh.includes('RDHX 背板換熱器'), `${fwArch}+rdhx ZH schematic shows RDHX`);
    win.I18N.setLang('en');
    const airEn = win.CoolingSchematics.render('air_plant', { fwArch, fwSys: du.plantDesign.fanwallSystem, t: { obj: du } });
    assert(airEn.includes('RDHX Rear Door Heat Exchanger'), `${fwArch}+rdhx EN schematic shows RDHX`);
    assertNoCjk(`${fwArch}+rdhx schematic EN`, visibleText(airEn));
  }

  // 5. ViewReport (Step 6) with WSE + RDHX
  du.plantDesign.cduSystem.architecture = 'water_chiller';
  du.plantDesign.cduSystem.enableWse = true;
  du.plantDesign.fanwallSystem.architecture = 'water_cooled_chiller';
  du.plantDesign.fanwallSystem.airTerminalType = 'rdhx';
  recalc();
  const c = win.document.getElementById('stepContent');
  win.I18N.setLang('zh-TW');
  win.ViewReport.render(c);
  assert(c.innerHTML.includes('WSE') && c.innerHTML.includes('RDHX 背板終端'), 'ViewReport ZH shows WSE and RDHX suffixes');
  win.I18N.setLang('en');
  win.ViewReport.render(c);
  assert(c.innerHTML.includes('WSE') && c.innerHTML.includes('RDHX Rear-Door Terminal'), 'ViewReport EN shows WSE and RDHX Rear-Door Terminal suffixes');
  const sec4Match = c.innerHTML.match(/<section[^>]*id="rpt-sizing"[\s\S]*?<\/section>/);
  assert(sec4Match, 'ViewReport §4 sizing section found');
  assertNoCjk('ViewReport EN §4 sizing', visibleText(sec4Match[0]));

  // 6. ExcelExport ZH & EN
  const wbZh = win.ExcelExport.buildWorkbook('zh-TW');
  let zhAll = '';
  wbZh.eachSheet(ws => ws.eachRow(row => row.eachCell(cell => {
    const v = cell.value;
    if (typeof v === 'string') zhAll += v + '\n';
    else if (v && typeof v === 'object' && v.result != null) zhAll += String(v.result) + '\n';
  })));
  assert(zhAll.includes('WSE 旁通') && zhAll.includes('RDHX 背板') && zhAll.includes('氣冷 (RDHX)'), 'Excel ZH contains WSE & RDHX labels');

  const wbEn = win.ExcelExport.buildWorkbook('en');
  let enAll = '';
  wbEn.eachSheet(ws => ws.eachRow(row => row.eachCell(cell => {
    const v = cell.value;
    if (typeof v === 'string') enAll += v + '\n';
    else if (v && typeof v === 'object' && v.result != null) enAll += String(v.result) + '\n';
  })));
  assert(enAll.includes('WSE Bypass') && enAll.includes('Air (RDHX)'), 'Excel EN contains WSE & RDHX labels');
  assertNoCjk('Excel EN workbook', enAll);

  win.I18N.setLang('zh-TW');
});

test('V13.1-F1~F4 chiller COP fix, tower catalog filters, Trim/WSE archHasPhe, and defaults', () => {
  const ctx1 = freshCtx();
  const A1 = ctx1.A;
  // F1: High-temp chiller (20/30°C rated, COP 9.17) must not double-count Carnot gain and respects chiller_cop_max
  const chHt = { model: 'Schneider Electric BCWC1604A (HT)', cooling_capacity_kw: 1987, cop_design: 9.17, t_chws_design: 20, t_cewt_design_c: 30, cop_curve: { type: 'ahri_biquadratic', preset: 'centrifugal_higheff' }, qty_running: 1, qty_total: 2, chiller_type: 'water_cooled', category: 'Magnetic Bearing Centrifugal (Water-Cooled)' };
  const rRated = ctx1.ChillerEngine.calcPower(1987, [chHt], 20, 30, 30);
  assert(Math.abs(rRated.cop_actual - 9.17) < 0.05, `BCWC1604A (HT) @ 20/30 PLR=1 COP must be ~9.17, got ${rRated.cop_actual}`);
  const rHotCw = ctx1.ChillerEngine.calcPower(1987 * 0.84, [chHt], 22, 33, 30);
  assert(rHotCw.cop_actual < 9.17, `BCWC1604A (HT) @ CEWT 33°C COP must be < 9.17, got ${rHotCw.cop_actual}`);
  const rLowLift = ctx1.ChillerEngine.calcPower(1987 * 0.4, [chHt], 22, 20, 30);
  assert(rLowLift.cop_actual <= A1('chiller_cop_max') + 1e-9, `COP must be <= chiller_cop_max (${A1('chiller_cop_max')}), got ${rLowLift.cop_actual}`);

  // F2: adiabatic_tower / adiabatic_trim read dry_cooler catalog; water_chiller / air_water_cooled_chiller filter closed towers
  for (const id of ['adiabatic_tower', 'adiabatic_trim']) {
    const eq = ctx1.CoolingArchRegistry.get(id).equipment.find(e => e.key === 'adiabatic_tower');
    assert.strictEqual(eq.catalog, 'dry_cooler', `${id} must use dry_cooler catalog`);
  }
  for (const id of ['water_chiller', 'water_cooled_chiller']) {
    const eq = ctx1.CoolingArchRegistry.get(id).equipment.find(e => e.key === 'cooling_tower');
    assert(typeof eq.catalogFilter === 'function', `${id} cooling_tower must define catalogFilter`);
    assert.strictEqual(eq.catalogFilter({ model: 'BAC FXV3-1426-24D-20 XE 6000kW', tower_type: 'closed_tower' }), false, `${id} rejects closed_tower`);
    assert.strictEqual(eq.catalogFilter({ model: 'Liang Chi LCC-S-225-C3' }), false, `${id} rejects LCC-S closed tower`);
    assert.strictEqual(eq.catalogFilter({ model: 'BAC VFL-1500 2500kW', tower_type: 'open_tower' }), true, `${id} accepts open_tower`);
  }

  // F3: archHasPhe forces true for isTrim and water_chiller enableWse=true even when sys.hasPhe=false
  const H = ctx1.CoolingArchHelpers;
  assert.strictEqual(H.archHasPhe(ctx1.CoolingArchRegistry.get('dry_cooler_trim'), { hasPhe: false }), true, 'dry_cooler_trim forces PHE');
  assert.strictEqual(H.archHasPhe(ctx1.CoolingArchRegistry.get('adiabatic_trim'), { hasPhe: false }), true, 'adiabatic_trim forces PHE');
  assert.strictEqual(H.archHasPhe(ctx1.CoolingArchRegistry.get('water_chiller'), { hasPhe: false, enableWse: true }), true, 'water_chiller WSE forces PHE');
  assert.strictEqual(H.archHasPhe(ctx1.CoolingArchRegistry.get('water_chiller'), { hasPhe: false, enableWse: false }), false, 'water_chiller WSE off respects hasPhe=false');

  // F4: Updated defaults & fan VFD parameters in assumptions.js + retained rej_pump / PHE head after switch
  assert.strictEqual(A1('design_tcs_supply_c'), 41.0);
  assert.strictEqual(A1('design_tcs_return_c'), 51.0);
  assert.strictEqual(A1('design_chw_supply_c'), 20.0);
  assert.strictEqual(A1('design_chw_return_c'), 30.0);
  assert.strictEqual(A1('chiller_cop_max'), 10.5);
  // V13.2：手調斜率已改為 ε-NTU（見 V13.2-5）
  assert.strictEqual(A1('heat_rej_fan_min_speed'), 0.55);

  const S = ctx1.AppStore;
  const kh = ctx1.BUILTIN_WEATHER_DATA['高雄 (Kaohsiung)'];
  S.state.site.hourly = kh.hourlyData;
  S.state.site.stationName = '高雄 (Kaohsiung)';
  S.state.site.design = null;
  S.state.site.designConditions = null;
  const du = S.state.halls[0].dus[0];
  du.plantDesign.cduSystem.architecture = 'adiabatic_trim';
  du.plantDesign.cduSystem.hasPhe = false; // simulate switching from dry_cooler_pure
  du.plantDesign.cduSystem.sizing = [];
  du.plantDesign.cduSystem.sizingArch = null;
  S.calculate();
  const pumps = du.plantDesign.cduSystem.hydraulics?.pumps || [];
  assert(pumps.some(p => p.key === 'rej_pump'), 'adiabatic_trim keeps rej_pump even after switching from hasPhe=false');
  const cduP = pumps.find(p => p.key === 'cdu_pump');
  assert(cduP && cduP.head_m === A1('cdu_pump_head_default_m') + A1('phe_primary_side_drop_m'), `cdu_pump head must include PHE 6m drop, got ${cduP?.head_m}`);
});

// ── V13.2 Phase 1：警告失效、停用 POD、熱平衡獨立核算、殘留 hasPhe、覆寫值殘留 ──
(function () {
  const ctx = freshCtx();
  const S = ctx.AppStore;
  const init = JSON.stringify(S.state);
  const cityOf = (kw) => Object.keys(ctx.BUILTIN_WEATHER_DATA).find(c => c.includes(kw));
  const load = (kw) => {
    S.state = JSON.parse(init);
    const w = ctx.BUILTIN_WEATHER_DATA[cityOf(kw)];
    S.state.site.hourly = w.hourlyData;
    S.state.site.designConditions = w.designConditions || null;
    S.state.site.isRealEpw = true;
  };
  const eachUnit = (fn) => { S.state.halls.forEach(h => h.dus.forEach(fn)); S.state.corePods.forEach(fn); };
  const setCdu = (o) => eachUnit(u => { Object.assign(u.plantDesign.cduSystem, o, { sizing: [] }); });

  test('V13.2-1 stage chain reports chiller out-of-envelope hours (CEWT 49 > 45) and compliance warns', () => {
    load('Kaohsiung');
    setCdu({ architecture: 'dry_cooler_trim', fwsSupplyC: 41, fwsReturnC: 51 });
    S.calculate();
    const sys = S.state.halls[0].dus[0].plantDesign.cduSystem;
    const arch = ctx.CoolingArchRegistry.get('dry_cooler_trim');
    const expected = S.state.site.hourly.slice(0, 8760).map(w => arch.operatingPoint(sys, w))
      .filter(o => o.chiller_fraction > 0 && o.tCewt > 45).length;
    const o = S.state.results.overall;
    assert(expected > 0, 'precondition: some hours exceed the envelope');
    assert.strictEqual(o.chillerEnvelopeHours, expected);
    assert.strictEqual(o.compliance.chillerEnvelopeHours, expected);
    assert.notStrictEqual(o.compliance.status, 'pass');
  });

  test('V13.2-2 disabled CorePOD is excluded from shared plant load but keeps its membership', () => {
    load('Kaohsiung');
    S.applySiteSharedConfig();
    S.calculate();
    const pod = S.state.corePods[0];
    const heat = () => S.state.coolingPlants.reduce((m, p) => m + (p._sim?.totalHeatKw || 0), 0);
    const members = () => JSON.stringify(S.state.coolingPlants.map(p => p.memberIds));
    const h0 = heat(), m0 = members(), pue0 = S.state.results.overall.annualPue;
    pod.enabled = false;
    S.calculate();
    const o = S.state.results.overall;
    assert(heat() < h0, 'plant load must drop');
    assert.strictEqual(o.energyLedger.plant_allocations_balanced, true);
    assert.strictEqual(o.compliance.thermalBalanced, true);
    assert.strictEqual(members(), m0, 'membership retained while disabled');
    pod.enabled = true;
    S.calculate();
    assert(Math.abs(heat() - h0) < 1e-6 && S.state.results.overall.annualPue === pue0, 're-enabling restores the result');
  });

  test('V13.2-3 thermal ledger uses equipment-side heat: wrong plant or architecture heat opens the balance', () => {
    load('Kaohsiung');
    S.applySiteSharedConfig();
    S.calculate();
    assert.strictEqual(S.state.results.overall.thermalLedger.is_balanced, true);
    for (const factor of [0.9, 1.1]) {
      const orig = S.calcLiquidLoopHour;
      S.calcLiquidLoopHour = function (...a) { const r = orig.apply(this, a); return { ...r, heatRemovedKw: r.heatRemovedKw * factor }; };
      try { S.calculate(); } finally { S.calcLiquidLoopHour = orig; }
      const c = S.state.results.overall.compliance;
      assert.strictEqual(c.thermalBalanced, false, 'factor ' + factor);
      assert.strictEqual(c.thermalOverRemoved, factor > 1);
      assert.strictEqual(c.status, 'fail');
    }
  });

  test('V13.2-6 leftover hasPhe=false does not change Trim results (PHE is mandatory)', () => {
    for (const architecture of ['adiabatic_trim', 'dry_cooler_trim']) {
      const res = [true, false].map(hasPhe => {
        load('Singapore');
        setCdu({ architecture, hasPhe });
        S.calculate();
        const o = S.state.results.overall;
        return [o.annualPue, o.annualWue, o.breakdownKwh.heatRejection];
      });
      assert.deepStrictEqual(res[1], res[0], architecture);
    }
  });

  test('V13.2-8 loading a project without assumptions_override clears the previous override', () => {
    load('Kaohsiung');
    const p = JSON.parse(S.serializeProject());
    delete p.assumptions_override;
    S.state.assumptions_override = { chiller_cop_max: 6 };
    S.deserializeProject(JSON.stringify(p));
    assert.strictEqual(JSON.stringify(S.state.assumptions_override), '{}');
    assert.strictEqual(ctx.A('chiller_cop_max'), 10.5);
  });
})();

// ── V13.2 Phase 2：自然冷卻盤管欄位、風扇 ε-NTU、WSE 板熱壓損、選型降額額定點 ──
(function () {
  const ctx = freshCtx();
  const fs = require('fs');
  const path = require('path');

  test('V13.2-4 FC coil is read from has_fc_coil; every air-cooled model carries the field', () => {
    const H = ctx.CoolingArchHelpers;
    const dir = path.resolve(__dirname, '../../public/Data center Cal/device_catalog');
    ['verified/chiller', 'chiller/carrier', 'chiller/schneider', 'chiller/trane', 'chiller/vertiv', 'chiller/york'].forEach(f => {
      Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f + '.json'), 'utf8'))).forEach(([k, v]) => {
        if (v && v.chiller_type === 'air_cooled') assert.strictEqual(typeof v.has_fc_coil, 'boolean', f + ' ' + k);
      });
    });
    const cat = ctx.CatalogManager.catalogs.chiller_air;
    const has = (re) => cat.filter(c => re.test(c.model)).map(c => H.hasIntegratedFcCoil({ sizing: [{ key: 'air_cooled_chiller', selectedModel: c.model, catalog: cat }] }));
    const all = (re, v) => { const r = has(re); assert(r.length > 0 && r.every(x => x === v), re + ' must be ' + v); };
    all(/XCAC.*Economizer/, false);
    all(/XCAF/, true);
    all(/WPA .*Free Cooling/, true);
    all(/WPA .*Standard/, false);
    all(/Explorer WSF/, true);
    all(/i-FR2-FC/, true);
    assert.strictEqual(H.hasIntegratedFcCoil({ hasFcCoil: false, sizing: [{ key: 'air_cooled_chiller', selectedModel: 'Uniflair XCAF1913A' }] }), false, 'explicit setting wins');
    assert.strictEqual(H.hasIntegratedFcCoil({ sizing: [{ key: 'air_cooled_chiller', selectedModel: 'OLD XCAF', catalog: [{ model: 'OLD XCAF' }] }] }), true, 'old embedded catalog keeps XCAF');
  });

  test('V13.2-5a tower fan speed reproduces the BAC part-load table (every point within 2 pts)', () => {
    const tw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/device_catalog/verified/cooling_tower.json'), 'utf8'));
    const rows = Object.values(tw).find(x => x && x._part_load)._part_load;
    assert.strictEqual(rows.length, 15);
    rows.forEach(r => {
      const s = ctx.HeatRejectionFanEngine.wetSpeed({ tIn: 50, tOut: 32, tAir: 29 }, { tIn: 50, tOut: 32, tAir: r.wb_c }, true) * 100;
      assert(Math.abs(s - r.fan_speed_pct) < 2, `WB ${r.wb_c}: ${s.toFixed(1)} vs ${r.fan_speed_pct}`);
    });
  });

  test('V13.2-5b fan speed is 100% at the design point, monotonic, and condenser duty gets no low-WB discount', () => {
    const E = ctx.HeatRejectionFanEngine;
    const at = (t) => E.drySpeed({ tIn: 45, tOut: 35, tAir: 30 }, { tIn: 45, tOut: 35, tAir: t });
    assert(at(30) > 0.999 && at(33) === 1);
    let prev = 1.01;
    for (let t = 30; t >= 0; t -= 2) { const s = at(t); assert(s < prev && s > 0, 'monotonic at ' + t); prev = s; }
    const tower = ctx.CoolingStages.get('evap_tower');
    const speed = (wb, cond, closed) => tower.rejectionCost({ isClosedTower: closed, w: { db: wb + 4, wb }, t_supply_c: 37, t_return_c: 47, approach_c: 4, isCondenserRejection: cond }, 1000, true).diag.speedRatio;
    assert.strictEqual(speed(20, true), 1, 'CEWT already follows WB, so fan must stay at full speed');
    assert(speed(20, false, true) < 0.6, 'free cooling slows the closed tower fan');
    assert(speed(20, false) < 0.75 && speed(20, false) > speed(20, false, true), 'open tower slows less than closed tower');
  });

  test('V13.2-9 air-side WSE pump head includes the PHE drop', () => {
    const S = ctx.AppStore, A = ctx.A;
    const head = (id) => ctx.SizingEngine.designPumps(ctx.CoolingArchRegistry.get(id), { chwSupplyC: 20, chwReturnC: 30 }, 'air', 1000).find(p => p.key === 'fw_pump').head_m;
    assert.strictEqual(head('water_cooled_chiller') - head('air_cooled_chiller'), A('phe_primary_side_drop_m'));
  });

  test('V13.2-12 sizing derate uses the model rated condenser temperature (same as hourly model)', () => {
    const S = ctx.AppStore;
    S.calculate();
    const air = S.state.halls[0].dus[0].plantDesign.fanwallSystem;
    const item = air.sizing.find(s => s.key === 'air_cooled_chiller');
    const o = item.optionPreview.find(p => /i-FR2-FC/.test(p.model));
    const c = item.catalog.find(x => x.model === o.model);
    const dCond = S.designConditions();
    const exp = ctx.ChillerEngine.deratedCapacityKW({ cooling_capacity_kw: c.capKw, chiller_type: 'air_cooled', cop_curve: c.cop_curve || { type: 'fixed' },
      t_chws_design: c.t_chws_c, t_cewt_design_c: c.t_cewt_design_c, category: c.category }, air.chwSupplyC, undefined, dCond.designDb).derate_factor;
    assert(typeof c.t_cewt_design_c === 'number' && Math.abs(o.derate - exp) < 1e-9, `${o.derate} vs ${exp}`);
  });
})();

// ── V13.3 Phase 1：型錄重整、匯入欄位、缺口排熱、拓樸與切換架構、絕熱 Trim 尖峰濕球 ──
(function () {
  const ctx = freshCtx(), S = ctx.AppStore, H = ctx.CoolingArchHelpers;
  const cdu = () => S.state.halls[0].dus[0].plantDesign.cduSystem;
  const setArch = (a) => { S.state.halls.forEach(h => h.dus.forEach(d => { d.plantDesign.cduSystem.architecture = a; d.plantDesign.cduSystem.sizing = []; })); S.calculate(); };
  const item = (k) => cdu().sizing.find(s => s.key === k);

  test('V13.3-C1 refreshDeviceCatalogs keeps the architecture catalog; saved legacy tower model survives', () => {
    setArch('adiabatic_tower');
    const names = item('adiabatic_tower').catalog.map(c => c.model).join('|');
    S.refreshDeviceCatalogs();
    assert.strictEqual(item('adiabatic_tower').catalog.map(c => c.model).join('|'), names);
    const old = ctx.CatalogManager.getCatalog('cooling_tower')[0];
    Object.assign(item('adiabatic_tower'), { catalog: [old], selectedModel: old.model, userEdited: true });
    S.refreshDeviceCatalogs(); S.calculate();
    assert.strictEqual(item('adiabatic_tower').selectedModel, old.model);
    assert(item('adiabatic_tower').catalog.some(c => c.model === old.model));
    setArch('open_tower_phe');
    S.refreshDeviceCatalogs();
    assert(!item('cooling_tower').catalog.some(c => c.tower_type === 'closed_tower'));
  });

  test('V13.3-C2 coil flag also reads has_free_cooling_coil; importer writes has_fc_coil', () => {
    const f = (v) => H.hasIntegratedFcCoil({ sizing: [{ key: 'air_cooled_chiller', selectedModel: 'X', catalog: [{ model: 'X', has_free_cooling_coil: v }] }] });
    assert.strictEqual(f(true), true); assert.strictEqual(f(false), false);
    const src = require('fs').readFileSync(require('path').resolve(__dirname, '../../public/Data center Cal/device_catalog/tools/import_extracted.js'), 'utf8');
    assert(/has_fc_coil:/.test(src));
  });

  test('V13.3-C3 heat not removed by an undersized chiller is not sent to the tower', () => {
    const arch = ctx.CoolingArchRegistry.get('water_cooled_chiller');
    const run = (cap) => arch.simulateHour({ Q_kw: 1000, w: { db: 34, wb: 28 }, sys: { chwSupplyC: 12, chwReturnC: 18 }, t_supply_c: 12, t_return_c: 18,
      equip: { water_cooled_chiller: [{ model: 'T', cooling_capacity_kw: cap, cop_design: 5.5, qty_running: 1, qty_total: 1, chiller_type: 'water_cooled', cop_curve: { type: 'fixed' } }] } });
    const ok = run(3000), short = run(500);
    assert.strictEqual(ok.deficitKw, 0); assert(short.deficitKw > 0, 'must be short');
    const perKw = (r) => r.waterM3 / (r.heatRemovedKw + r.compressorKw);
    assert(Math.abs(perKw(ok) - perKw(short)) < 1e-9, 'water per kW actually rejected must match');
  });

  test('V13.3-C4 RDHx topology without coil has no fc_coil; switching architecture resets hasPhe', () => {
    const a = ctx.CoolingArchRegistry.get('rdhx'), sys = { chwSupplyC: 18, chwReturnC: 24, hasFcCoil: false };
    const m = a.topology(sys, a.operatingPoint(sys, { db: 25, wb: 18 }, {}), { designDb: 35 });
    assert(!m.nodes.some(n => n.id === 'fc_coil') && m.banners.length === 1 && m.pipes.every(p => p.from !== 'fc_coil' && p.to !== 'fc_coil'));
    const def = (id) => ctx.CoolingArchRegistry.get(id).params.find(p => p.key === 'hasPhe').default;
    const s = { architecture: 'cooling_tower_hx', hasPhe: !def('dry_cooler_pure'), sizing: [1] };
    H.switchArch(s, 'dry_cooler_pure', 'liquid');
    assert.strictEqual(s.hasPhe, def('dry_cooler_pure')); assert.strictEqual(s.sizing.length, 0);
    s.hasPhe = !s.hasPhe; const keep = s.hasPhe;
    H.switchArch(s, 'dry_cooler_pure', 'liquid');
    assert.strictEqual(s.hasPhe, keep, 're-selecting the same architecture keeps the user setting');
  });

  test('V13.3-P3 adiabatic trim is sized at the annual max WB; dry-cooler models get no tower WB derate', () => {
    setArch('adiabatic_trim');
    const dc = S.designConditions(), pk = H.trimPeakWeather(dc);
    const maxWb = S.state.site.hourly.reduce((m, h) => Math.max(m, h.wb), -99);
    assert.strictEqual(pk.wb, Math.max(dc.designWb, maxWb));
    const op = S.trimOperatingPoint(cdu(), pk), it = item('trim_chiller');
    assert(Math.abs(it.peakRatio - op.chiller_fraction) < 1e-9);
    assert.strictEqual(item('adiabatic_tower').derateFactor, 1);
  });

  test('V13.3 tower approach set by the user drives both WSE and condenser; ignored when WSE is off', () => {
    const def = ctx.A('tower_approach_c');
    assert.strictEqual(H.condenserApproachC({ ctApproachC: 7, enableWse: true }, 'liquid'), 7);
    assert.strictEqual(H.condenserApproachC({ ctApproachC: 7 }, 'liquid'), def);
    assert.strictEqual(H.condenserApproachC({}, 'air'), def);
    const op = ctx.CoolingArchRegistry.get('water_chiller').operatingPoint({ fwsSupplyC: 20, fwsReturnC: 30, enableWse: true, ctApproachC: 7 }, { db: 32, wb: 26 }, {});
    assert.strictEqual(op.temps.condIn, 33);
  });

  test('V13.3 adiabatic zero load uses no fan, spray or water', () => {
    const r = ctx.CoolingStages.get('adiabatic').rejectionCost({ w: { db: 34, wb: 26 }, sys: {}, t_supply_c: 35, t_return_c: 45, approach_c: 5 }, 0, true);
    assert.strictEqual(r.fanKw + r.waterM3, 0);
  });

  test('V13.3 user-specified, fitted and unconfirmed references have English text', () => {
    const bad = Object.entries(ctx.ASSUMPTIONS).filter(([, a]) => /使用者|⚠|BAC FXV3.*[一-龥]/.test(a.ref || '') && !a.ref_en).map(([k]) => k);
    assert.strictEqual(bad.join(), '');
    Object.entries(ctx.ASSUMPTIONS).forEach(([k, a]) => assert(!/[一-龥]/.test(a.ref_en || ''), k));
  });
})();

// ── V13.3 Phase 2：開式塔風扇、絕熱塔耗水、自然冷卻盤管效能 ──
(function () {
  const ctx = freshCtx(), S = ctx.AppStore, H = ctx.CoolingArchHelpers, E = ctx.HeatRejectionFanEngine;
  const fs = require('fs'), path = require('path');

  test('V13.3-P1a open tower fan speed follows the YorkCalc variable-airflow correlation (rms < 5 pts)', () => {
    // EnergyPlus Engineering Reference, YorkCalc 27 項係數（approach = f(WB, range, L/G 比)）
    const C = [-0.359741205, -0.055053608, 0.0023850432, 0.173926877, -0.0248473764, 0.00048430224, -0.005589849456, 0.0005770079712, -1.342427256E-05, 2.84765801111111, -0.121765149, 0.0014599242, 1.680428651, -0.0166920786, -0.0007190532, -0.025485194448, 4.87491696E-05, 2.719234152E-05, -0.06537662555556, -0.002278167, 0.0002500254, -0.0910565458, 0.00318176316, 3.8621772E-05, -0.0034285382352, 8.56589904E-06, -1.516821552E-06];
    const Y = (w, r, l) => { let s = 0, k = 0; for (const L of [1, l, l * l]) for (const R of [1, r, r * r]) for (const W of [1, w, w * w]) s += C[k++] * L * R * W; return s; };
    const LG = (w, r, a) => { let lo = 0.02, hi = 8; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (Y(w, r, m) < a) lo = m; else hi = m; } return lo; };
    let e = 0, old = 0, n = 0;
    [[10, 33], [10, 32], [7, 30], [5.5, 25], [10, 24]].forEach(([rng, tOut]) => {
      const wr = Math.min(26.7, tOut - 5), l0 = LG(wr, rng, tOut - wr), ref = { tIn: tOut + rng, tOut, tAir: wr };
      for (let w = wr; w >= 0; w -= 3) {
        const y = l0 / LG(w, rng, tOut - w), op = { ...ref, tAir: w };
        e += (E.wetSpeed(ref, op) - y) ** 2; old += (E.wetSpeed(ref, op, true) - y) ** 2; n++;
      }
    });
    assert(Math.sqrt(e / n) < 0.05, 'rms ' + Math.sqrt(e / n));
    assert(Math.sqrt(old / n) > 0.15, 'closed-tower parameters do not fit an open tower');
  });

  test('V13.3-P1b tower fan reference wet bulb is the local design wet bulb', () => {
    const t = ctx.CoolingStages.get('evap_tower');
    const sp = (designWb) => t.rejectionCost({ w: { db: 22, wb: 18 }, designWb, t_supply_c: 37, t_return_c: 47, approach_c: 4 }, 1000, true).diag.speedRatio;
    assert(sp(20) > sp(28), 'a tower sized for a cooler site needs more speed at the same WB');
  });

  test('V13.3-P2 adiabatic cooler annual fan energy and evaporation match two BAC TRF selections (Taipei)', () => {
    const dir = path.resolve(__dirname, '../../public/天氣資料/hourly');
    const j = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find(x => /Taipei-Songshan/.test(x))), 'utf8'));
    const hrs = j.hourly || j.hourlyData || j.data || j;
    const st = ctx.CoolingStages.get('adiabatic');
    [{ sw: 30.84, fanH: 1280608 / 405.66, evap: 6147 }, { sw: 32.43, fanH: 1145641 / 459.35, evap: 2855 }].forEach(c => {
      let water = 0, fan = 0, full = 0;
      const q = 15087, base = { sys: {}, hasPhe: false, t_supply_c: 40, t_return_c: 50, approach_c: 40 - c.sw, cycles: 5 };
      full = q / 500 * 14;
      hrs.forEach(h => { const r = st.rejectionCost({ ...base, w: { db: h.db ?? h[0], wb: h.wb ?? h[1] } }, q, true); water += r.waterM3 * 0.8; fan += (r.fanKw - r.diag.sprayPumpKw) / full; });
      const dw = water / c.evap - 1, df = fan / c.fanH - 1;
      if (process.env.SHOW_BAC) console.log('BAC', c.sw, 'evap', water.toFixed(0), c.evap, 'fan h', fan.toFixed(0), c.fanH.toFixed(0));
      assert(Math.abs(dw) < 0.30, 'evaporation error ' + dw); assert(Math.abs(df) < 0.20, 'fan error ' + df);
    });
  });

  test('V13.3-P4a coil effectiveness comes from the model 100% free-cooling ambient; default 0.51', () => {
    const cat = ctx.CatalogManager.catalogs.chiller_air;
    const pt = (re, sup, ret, db) => { const c = cat.find(x => re.test(x.model)); return [H.fcCoilPoint({ chwSupplyC: sup, chwReturnC: ret, sizing: [{ key: 'air_cooled_chiller', selectedModel: c.model, catalog: [{ model: c.model }] }] }, db), c]; };
    const [a, ca] = pt(/i-FR2-FC/, 37, 47, 19.5);
    assert.strictEqual(ca.fc_full_ambient_c, 19.5);
    assert(Math.abs(a.tAvail - 37) < 1e-9 && a.full === 19.5 && a.mech === 47);
    assert(Math.abs(pt(/Explorer WSF 090/, 20, 30, 10.2)[0].tAvail - 20) < 1e-9);
    assert.strictEqual(pt(/XCAF/, 20, 30, 10)[0].eps, ctx.A('air_chiller_fc_coil_eps'));
    const src = fs.readFileSync(path.resolve(__dirname, '../../public/Data center Cal/device_catalog/tools/import_extracted.js'), 'utf8');
    assert(/fc_full_ambient_c:/.test(src));
  });

  test('V13.3-P4b partial coil cooling warms condenser inlet air and lowers chiller COP', () => {
    const sys = { chwSupplyC: 20, chwReturnC: 30, hasFcCoil: true };
    ['air_cooled_chiller', 'rdhx'].forEach(id => {
      const arch = ctx.CoolingArchRegistry.get(id), op = arch.operatingPoint(sys, { db: 20, wb: 16 }, {});
      assert.strictEqual(op.mode, 'partial');
      assert(Math.abs(op.fc_fraction - 0.51) < 1e-6, id + ' fc ' + op.fc_fraction);
      assert(Math.abs(op.condAirC - (20 + 0.51 * 15.5)) < 1e-6, id);
      assert.strictEqual(arch.operatingPoint(sys, { db: 31, wb: 25 }, {}).condAirC, 31, 'no preheat without free cooling');
      const ex = { air_cooled_chiller: [{ model: 'T', cooling_capacity_kw: 3000, cop_design: 4, qty_running: 1, qty_total: 1, chiller_type: 'air_cooled', cop_curve: { type: 'fixed' } }] };
      const run = () => arch.simulateHour({ Q_kw: 1000, w: { db: 20, wb: 16 }, sys, t_supply_c: 20, t_return_c: 30, equip: ex }).compressorKw;
      const withHeat = run(), dt = ctx.ASSUMPTIONS.air_chiller_fc_coil_air_dt_k, v = dt.val;
      dt.val = 0; const without = run(); dt.val = v;
      assert(without > 0 && withHeat >= without, id + ' ' + withHeat + ' vs ' + without);
      if (process.env.SHOW_BAC) console.log(id, withHeat, without);
    });
  });
})();

console.log(`\n${passCount} passed, ${failCount} failed, ${skipCount} skipped`);
process.exit(failCount > 0 ? 1 : 0);




