// V1.9 Phase 1 管口資料模型、座標轉換與規格庫匯入測試
const assert = require('assert');
const Nozzles = require('../js/nozzles.js');
const PipeSizing = require('../js/pipe_sizing.js');
const AutoRoute = require('../js/auto_route.js');
const PipingLoops = require('../js/piping_loops.js');

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); pass++; };

console.log('案例 1：管口正規化與依朝向自動排列');
const placed = Nozzles.placeNozzlesOnFace([
  { circuit: 'primary', flowDir: 'in', sizeRaw: '6 in.', dnMm: 150, connType: 'sanitary_flange', face: 'rear' },
  { circuit: 'primary', flowDir: 'out', sizeRaw: '6 in.', dnMm: 150, connType: 'sanitary_flange', face: 'rear' },
], { w: 1200, d: 1200, h: 2200 }, 'cdu');
ok(placed.length === 2, '回傳 2 個管口');
ok(placed[0].role === 'FWS-S' && placed[1].role === 'FWS-R', '自動推導 FWS-S / FWS-R 角色');
ok(placed[0].offsetY === 600 && placed[0].posEstimated === true, '背面 (+Y) 排列於 +d/2 並標記 posEstimated');
ok(placed[0].offsetX < placed[1].offsetX, '同面多口沿 X 均勻分散');

console.log('案例 2：世界座標轉換（含旋轉 90°）');
const wp0 = Nozzles.nozzleWorldPos({ x: 10000, y: 5000, z: 0, w: 1200, d: 1200, h: 2200, rot: 0 }, { offsetX: 0, offsetY: 600, elevMm: 1100, face: 'rear' });
ok(Math.round(wp0.x) === 10000 && Math.round(wp0.y) === 5600 && Math.round(wp0.z) === 1100, '0° 背面座標正確');
const wp90 = Nozzles.nozzleWorldPos({ x: 10000, y: 5000, z: 0, w: 1200, d: 1200, h: 2200, rot: 90 }, { offsetX: 0, offsetY: 600, elevMm: 1100, face: 'rear' });
ok(Math.round(wp90.x) === 9400 && Math.round(wp90.y) === 5000 && Math.round(wp90.dirX) === -1, '90° 旋轉後座標與法向量正確');

console.log('案例 3：規格庫 Mock 匯出匯入與差異比對');
const mock = Nozzles.buildMockCatalogExport();
const imported = Nozzles.importCatalogJson(mock);
ok(imported.length === 2, '匯入 2 筆假資料型號');
ok(imported[0].equipType === 'cdu' && imported[0].nozzles.length === 4, 'CDU 4 口匯入成功');
ok(imported[1].equipType === 'fanwall' && imported[1].confidential === true, 'FanWall 保留 confidential 標記');
const diffs = Nozzles.diffCatalogAgainstDefaults(imported, { cdu: { w: 1000, d: 1200, h: 2200, nozzles: [] } });
ok(diffs.length === 1 && diffs[0].changes.some(c => c.field === 'w') && diffs[0].changes.some(c => c.field === 'nozzles'), '比對出寬度與管口差異');

console.log('案例 4：V1.9 Phase 2 系統角色連線檢核與自動配管前置檢查');
const cduEq = {
  id: 'cdu-a', type: 'cdu', label: 'CDU-01', x: 5000, y: 5000, z: 0, w: 1200, d: 1200, h: 2200, rot: 0,
  nozzles: Nozzles.placeNozzlesOnFace([
    { circuit: 'primary', flowDir: 'in', dnMm: 150, connType: 'sanitary_flange', face: 'rear' },
  ], { w: 1200, d: 1200, h: 2200 }, 'cdu')
};
const wpCdu = Nozzles.nozzleWorldPos(cduEq, cduEq.nozzles[0]);
const badPipe = { id: 'p-bad', type: 'pipe', pipeType: 'cdws', diamMm: 100, elevation: wpCdu.z, points: [{ x: wpCdu.x, y: wpCdu.y }, { x: wpCdu.x, y: wpCdu.y + 2000 }] };
const warns = Nozzles.validateNozzleConnections([cduEq, badPipe]);
ok(warns.some(w => w.kind === 'role_mismatch') && warns.some(w => w.kind === 'dn_mismatch'), '偵測出系統不符與口徑不同（相容 pipeType/diamMm）');
ok(Nozzles.pipeSystemForRole('TCS-S') === 'tcs_s' && Nozzles.pipeSystemForRole('TCS-R') === 'tcs_r', 'C1：TCS 對應專用管型 tcs_s / tcs_r');
ok(Nozzles.pipeSystemForRole('FWS-S') === 'htfw_s' && Nozzles.pipeSystemForRole('MTFW-S') === 'mtfw_s', 'C3：HTFW / MTFW 對應專用管型');
ok(Nozzles.inferRole('coil', 'in', 'drycooler') === 'CWS', 'C2：乾冷器預設建議為冷凝迴路 CWS');
const pgFail = PipeSizing.sizeByLoad(1000, 10, { fluid: 'pg25' });
ok(pgFail.ok === false && /PG25/.test(pgFail.warning), 'C5：PG25 缺物性時不以水代替並回傳警告');
const noKwRes = AutoRoute.routeTcsV2([{ ...cduEq, kw: 0 }], { floor: 0 });
ok(noKwRes.ok === false && noKwRes.missing.some(m => m.id === 'cdu-a'), 'C4：設備缺少 kW 時停止並列出，不補 300 kW');
const readyOk = Nozzles.checkAutoRouteReadiness([cduEq]);
ok(readyOk.ready === true, '完整管口通過前置檢查');
const readyMiss = Nozzles.checkAutoRouteReadiness([{ id: 'ch-1', type: 'chiller', label: 'CH-01', nozzles: [{ circuit: 'evaporator', flowDir: 'in', dnMm: null, face: null }] }]);
ok(readyMiss.ready === false && readyMiss.missing.length === 1, '缺口徑或朝向時阻擋並列出設備');

console.log('案例 5：V1.9 Phase 3-4 管徑估算（含 V6 缺準則不計算）');
const noLimitSz = PipeSizing.sizeByLoad(2000, 10);
ok(noLimitSz.ok === false && /摩阻|流速/.test(noLimitSz.warning), 'V6：缺比摩阻或流速上限時不計算');
const sz2000 = PipeSizing.sizeByLoad(2000, 10, { maxFrictionPaM: 400, velocityTiers: [{ maxDnMm: null, maxVelocityMs: 2.5 }] });
ok(sz2000.ok === true && sz2000.dnMm >= 150 && sz2000.velocityMs <= 2.5 && sz2000.frictionPaM <= 400, `2000 kW (ΔT=10K) 選徑 DN${sz2000.dnMm}, ${sz2000.velocityMs} m/s`);

console.log('案例 6：V1.9 Phase 5-6 匯出帶出管口與規格庫引用');
const vm = require('vm'), fs = require('fs');
const exCtx = { console, Math, Nozzles };
vm.createContext(exCtx);
['js/geom.js', 'js/presets.js', 'js/assumptions.js', 'js/objects.js', 'js/schedule_export.js'].forEach(f => {
  vm.runInContext(fs.readFileSync(f, 'utf8'), exCtx);
});
const exState = {
  floors: [{ id: 0, name: '1F', heightMm: 5400 }],
  objects: [{ ...cduEq, catalogRef: { uid: 'cdu|demo|demo-2000', vendor: 'Demo', model: 'Demo-2000', confidential: false, src: { nozzles: 'p.12' } } }],
};
const ex = vm.runInContext(`ScheduleExport.buildExchange(${JSON.stringify(exState)}, { pipeLengthBySystem: [] }, '測試')`, exCtx);
ok(ex.equipment[0].nozzleSummary.includes('FWS-S'), '匯出含管口摘要');
ok(ex.equipment[0].catalogRefs[0].uid === 'cdu|demo|demo-2000', '匯出含規格庫 uid 引用');

console.log('案例 7：V1.9b Phase 2 迴路表與準則表檢查');
const emptyCrit = PipingLoops.defaultCriteria();
const critCheck0 = PipingLoops.checkCriteriaReadiness(emptyCrit, 'TCS');
ok(critCheck0.ok === false && critCheck0.missing.length >= 2, '空白準則表阻擋 TCS 配管並列出缺漏');
const filledCrit = PipingLoops.normalizeCriteria({
  elevations: { tcs_s: 3200, tcs_r: 3550 },
  clearances: { pipeToPipeMm: 100, pipeToEquipMm: 150, pipeToHacMm: 100 },
  tcsUnitFlowLpmPerKw: 1.4,
  maxFrictionPaM: 420,
  velocityTiers: [{ maxDnMm: 80, maxVelocityMs: 1.8 }, { maxDnMm: null, maxVelocityMs: 2.2 }],
  fluidProps: { pg25: { rhoKgM3: 1030, nuM2s: 2.1e-6, cpKjKgK: 3.9 } },
});
ok(PipingLoops.checkCriteriaReadiness(filledCrit, 'TCS').ok === true, '完整準則表通過 TCS 檢查');
const tcsLoop = PipingLoops.createLoop({ name: 'Hall-1 TCS', loopType: 'TCS', sourceIds: ['cdu-a'], targetIds: ['r-1'] });
const lvAir = PipingLoops.validateLoop(tcsLoop, [cduEq, { id: 'r-1', type: 'rack', label: 'R-01', cooling: 'air', kw: 40 }]);
ok(lvAir.ok === false && /氣冷/.test(lvAir.errors[0]), '氣冷機櫃誤入 TCS 迴路時被拒絕');

console.log('案例 8：V1.9b Phase 3～4 TCS v2 8 機櫃手算＋示範場景＋檢查配管');
// 手算：8 台機櫃 × 100 kW = 800 kW；1.5 LPM/kW -> 1200 LPM = 72 m³/h；
// 依 PG25 (rho=1033, nu=2.1e-6, cp=3.9), maxFriction=490 Pa/m -> DN125 (ID 128.2mm) 流速 1.55 m/s
const demoCdus = Array.from({ length: 7 }, (_, i) => ({
  id: `cdu-${i + 1}`, type: 'cdu', label: `CDU-${i + 1}`, x: 2000 + i * 2500, y: 2000, z: 0, w: 1200, d: 1200, h: 2200, rot: 0, kw: 2000, floor: 0,
  nozzles: Nozzles.placeNozzlesOnFace([
    { circuit: 'secondary', flowDir: 'out', dnMm: 150, connType: 'sanitary_flange', face: 'rear' },
    { circuit: 'secondary', flowDir: 'in', dnMm: 150, connType: 'sanitary_flange', face: 'rear' },
  ], { w: 1200, d: 1200, h: 2200 }, 'cdu'),
}));
const demoHacs = [
  { id: 'hac-1', type: 'hot_contain', label: 'HAC-1', x: 5000, y: 12000, z: 0, w: 4800, d: 8000, h: 5000, rot: 0, floor: 0 },
  { id: 'hac-2', type: 'hot_contain', label: 'HAC-2', x: 13000, y: 12000, z: 0, w: 4800, d: 8000, h: 5000, rot: 0, floor: 0 },
];
const demoRacks = [];
for (let h = 0; h < 2; h++) {
  const cx = h === 0 ? 5000 : 13000;
  for (let i = 0; i < 8; i++) {
    demoRacks.push({
      id: `rack-${h}-${i}`, type: 'rack', label: `R-${h}-${i}`,
      x: cx + (i % 2 === 0 ? -1500 : 1500), y: 9000 + Math.floor(i / 2) * 1500,
      z: 0, w: 600, d: 1200, h: 2200, rot: 0, kw: 100, cooling: 'liquid', floor: 0,
    });
  }
}
const tcsRes = AutoRoute.routeTcsV2([...demoCdus, ...demoHacs, ...demoRacks], { floor: 0, criteria: filledCrit });
ok(tcsRes.ok === true && tcsRes.report.connectedRacks === 16 && tcsRes.report.unconnectedCdus.length === 0, `V1/V4：示範場景接上 16 台機櫃、7 台 CDU（實際 ${tcsRes.report.connectedRacks}）`);
ok(tcsRes.report.deadEnds === 0 && tcsRes.report.collisions.pipeHac === 0 && tcsRes.report.collisions.pipePipe === 0 && tcsRes.report.roleMismatches === 0,
  `示範場景死路=${tcsRes.report.deadEnds}, 管管=${tcsRes.report.collisions.pipePipe}, HAC=${tcsRes.report.collisions.pipeHac}`);
const r0Branch = tcsRes.pipes.find(p => p.label === 'TCS-S-R-0-0');
ok(r0Branch && r0Branch.points[r0Branch.points.length - 1].y === 9000 + 600, 'V5：機櫃接點位於背面 (y + d/2)，非中心點');
const ovCheck = AutoRoute.checkPiping([
  { id: 'ov1', type: 'pipe', pipeType: 'tcs_s', diamMm: 150, elevation: 3200, points: [{ x: 0, y: 0, z: 3200 }, { x: 5000, y: 0, z: 3200 }] },
  { id: 'ov2', type: 'pipe', pipeType: 'tcs_s', diamMm: 150, elevation: 3200, points: [{ x: 1000, y: 0, z: 3200 }, { x: 4000, y: 0, z: 3200 }] },
]);
ok(ovCheck.ok === false && ovCheck.collisionCounts.pipePipe > 0 && ovCheck.deadEnds.length > 0, 'V3/V4：重疊管線與斷管均判定 ok = false');
const subPipe = tcsRes.pipes.find(p => p.label.startsWith('TCS-S-Sub-'));
ok(subPipe && subPipe.diamMm >= 125, `8 機櫃 (800 kW) 分區主管管徑 DN${subPipe?.diamMm} >= 125`);

console.log('案例 9：V1.9b Phase 5～6 HTFW 跨樓層立管與配管交換檔檢核');
const htCrit = PipingLoops.normalizeCriteria({
  elevations: { htfw_s: 5100, htfw_r: 4600 },
  clearances: { pipeToPipeMm: 100, pipeToEquipMm: 150, pipeToHacMm: 100 },
  maxFrictionPaM: 420,
  velocityTiers: [{ maxDnMm: null, maxVelocityMs: 2.2 }],
});
const htCdus = demoCdus.slice(0, 2).map(c => ({
  ...c,
  nozzles: Nozzles.placeNozzlesOnFace([
    { circuit: 'primary', flowDir: 'in', dnMm: 150, connType: 'sanitary_flange', face: 'rear' },
    { circuit: 'primary', flowDir: 'out', dnMm: 150, connType: 'sanitary_flange', face: 'rear' },
  ], { w: 1200, d: 1200, h: 2200 }, 'cdu'),
}));
const htNoRiser = AutoRoute.routeHtfwMtfw(htCdus, { loopType: 'HTFW', sourceFloor: 1, floor: 0, criteria: htCrit });
ok(htNoRiser.ok === false && /豎井/.test(htNoRiser.missing[0].reason), '跨樓層未指定豎井時停止');
const htOk = AutoRoute.routeHtfwMtfw(htCdus, { loopType: 'HTFW', sourceFloor: 1, floor: 0, riserPos: { x: 2500, y: 1000 }, criteria: htCrit });
ok(htOk.ok === true && htOk.pipes.some(p => p.label.includes('Riser')), '指定豎井後產生跨樓層立管');
const expIn = AutoRoute.exportRoutingInput(htCdus, { floor: 0, criteria: htCrit });
ok(expIn.schema === 'aidc-auto-route-input' && expIn.version === 2 && expIn.nozzles.length === 4, '交換檔 v2 格式與管口世界座標正確');
const impBad = AutoRoute.importRoutingResult({ pipes: [{ id: 'bad-1', type: 'pipe', pipeType: 'htfw_s', diamMm: 100, elevation: 5100, points: [{ x: 99999, y: 99999, z: 5100 }, { x: 99999, y: 102000, z: 5100 }] }] }, htCdus);
ok(impBad.ok === false, '不合格外部配管匯入被 Phase 4 檢查拒絕');

console.log('案例 10：V1.9c Phase 2 假範本、出處標籤與 schema 遷移');
const fakePreset = {
  schema: 'aidc-piping-criteria-preset',
  version: 1,
  name: 'Fake Test Preset',
  loops: {
    TCS: {
      fluid: 'pg25',
      supplyC: 20,
      returnC: 30,
      unitFlowLpmPerKw: 1.5,
      maxFrictionPaM: 350,
      velocityTiers: [{ maxDnMm: 100, maxVelocityMs: 1.5 }, { maxDnMm: null, maxVelocityMs: 2.2 }],
      _src: { unitFlowLpmPerKw: 'Fake Spec 1.0', maxFrictionPaM: 'Fake Spec 1.1', velocityTiers: 'Fake Spec 1.2' },
    },
  },
  notSpecified: ['保溫厚度'],
};
const applied = PipingLoops.applyPresetToCriteria(fakePreset, PipingLoops.defaultCriteria());
ok(applied.presetName === 'Fake Test Preset' && applied.maxFrictionPaM === 350, '假範本正確套用 maxFrictionPaM 與 presetName');
applied.maxFrictionPaM = 300; // 使用者覆蓋
applied.overrides = { ...(applied.overrides || {}), maxFrictionPaM: true };
const summary = PipingLoops.summarizeCriteria(applied);
const frRow = summary.rows.find(r => r.key === 'maxFrictionPaM');
const ufRow = summary.rows.find(r => r.key === 'tcsUnitFlowLpmPerKw');
const elRow = summary.rows.find(r => r.key === 'elevations.tcs_s');
ok(frRow && frRow.tag === '使用者' && frRow.val === 300, '覆蓋後出處標記為「使用者」');
ok(ufRow && ufRow.tag === 'Fake Spec 1.0', '未覆蓋欄位保留範本出處');
ok(elRow && elRow.tag === '自動', '高程出處標籤為「自動」');

const schemaCtx = {
  Nozzles, PipingLoops, console, Math, JSON, Object, Array, Number, String, Boolean, Date,
  RACK_PRESETS: {},
};
vm.runInNewContext(fs.readFileSync(require('path').join(__dirname, '../js/schema.js'), 'utf8'), schemaCtx);
const oldProj = {
  formatVersion: 8,
  meta: { id: 'p-old', name: 'OldProj' },
  scene: { type: 'datacenter', lengthMm: 20000, widthMm: 20000 },
  objects: [],
  extensions: { pipingCriteria: { maxFrictionPaM: 350 } },
};
const migRes = schemaCtx.validateProject(oldProj);
ok(migRes.ok === true && migRes.data.extensions.pipingCriteria.presetName === '通用（無數值）' && Array.isArray(migRes.data.extensions.pipingCriteria.velocityTiers), 'schema.js 自動正規化舊專案 pipingCriteria');

console.log('案例 11：V1.9c Phase 3 交換檔 v2 來回與刪一條管被拒絕');
const expTcs = AutoRoute.exportRoutingInput([...demoCdus, ...demoHacs, ...demoRacks], { floor: 0, criteria: filledCrit });
ok(expTcs.schema === 'aidc-auto-route-input' && expTcs.version === 2 && Array.isArray(expTcs.rules) && expTcs.rules.length >= 4 && expTcs.cduGroups.length >= 1, '交換檔 v2 含 rules 與 cduGroups');
const goodOut = {
  schema: 'aidc-auto-route-output',
  version: 2,
  pipes: tcsRes.pipes,
  decisions: [{ key: 'elevations.tcs_s', value: 3200, unit: 'mm', reason: '避開機櫃與回水管' }],
};
const impGood = AutoRoute.importRoutingResult(goodOut, [...demoCdus, ...demoHacs, ...demoRacks], { floor: 0, criteria: filledCrit });
ok(impGood.ok === true && impGood.decisions.length === 1 && impGood.pipes.length === tcsRes.pipes.length, '完整 AI 配管與 decisions[] 通過匯入檢查');
const brokenOut = {
  ...goodOut,
  pipes: tcsRes.pipes.filter(p => p.label !== 'TCS-S-Main-Hall-1'),
};
const impBroken = AutoRoute.importRoutingResult(brokenOut, [...demoCdus, ...demoHacs, ...demoRacks], { floor: 0, criteria: filledCrit });
ok(impBroken.ok === false, '刪除一條主管線造成斷管時匯入被拒絕');

console.log('案例 12：V1.9d Phase 1 單一檢查 W1（外徑＋保溫＋淨距、口徑不符、report 一致）');
const clash50 = AutoRoute.checkPiping([
  { id: 'c1', type: 'pipe', pipeType: 'tcs_s', diamMm: 150, elevation: 3000, points: [{ x: 1000, y: 0, z: 3000 }, { x: 1000, y: 5000, z: 3000 }] },
  { id: 'c2', type: 'pipe', pipeType: 'tcs_r', diamMm: 150, elevation: 3050, points: [{ x: 1000, y: 0, z: 3050 }, { x: 1000, y: 5000, z: 3050 }] },
]);
ok(clash50.ok === false && clash50.collisionCounts.pipePipe > 0 && /⚠/.test(clash50.insulationWarning || ''), 'W1①：同 X 高程差 50mm 的 DN150 判定碰撞並標示未含保溫');

const dn40Pipe = {
  id: 'dn40-1', type: 'pipe', pipeType: 'tcs_s', diamMm: 40, elevation: 3200,
  startRef: { objId: 'cdu-dn150' },
  points: [{ x: 2000, y: 2600, z: 1100 }, { x: 2000, y: 5000, z: 3200 }],
};
const cduDn150 = {
  id: 'cdu-dn150', type: 'cdu', label: 'CDU-DN150', x: 2000, y: 2000, z: 0, w: 1200, d: 1200, h: 2200, rot: 0, kw: 2000, floor: 0,
  nozzles: [{ id: 'nz-s', role: 'TCS-S', circuit: 'secondary', flowDir: 'out', dnMm: 150, face: 'rear', offsetX: 0, offsetY: 600, elevMm: 1100 }],
};
const szMismatchChk = AutoRoute.checkPiping([cduDn150, dn40Pipe]);
ok(szMismatchChk.ok === false && szMismatchChk.sizeMismatches.length >= 1, 'W1②：DN40 管接 DN150 管口判定口徑不符');

const directChk = AutoRoute.checkPiping([...demoCdus, ...demoHacs, ...demoRacks, ...tcsRes.pipes], { criteria: filledCrit });
ok(
  tcsRes.report.deadEnds === directChk.deadEnds.length &&
  tcsRes.report.collisions.pipePipe === directChk.collisionCounts.pipePipe &&
  tcsRes.report.collisions.pipeEquip === directChk.collisionCounts.pipeEquip &&
  tcsRes.report.collisions.pipeHac === directChk.collisionCounts.pipeHac &&
  tcsRes.report.roleMismatches === directChk.roleMismatches.length &&
  tcsRes.report.sizeMismatches === directChk.sizeMismatches.length,
  'W1③：引擎 report 與直接呼叫 checkPiping 結果完全相同'
);

console.log('案例 13：V1.9d Phase 4 PG25 物性表與 8×132 kW 機櫃手算管徑');
const FluidProps = require('../js/fluid_props.js');
const pg40 = FluidProps.getPg25(40);
ok(pg40.ok === true && pg40.rhoKgM3 === 1020.3 && pg40.cpKjKgK === 4.12 && /DOWFROST/.test(pg40.source), 'PG25 40°C 物性含 DOWFROST 出處');
ok(FluidProps.getPg25(60).ok === false, '未查證的 60°C 不編造回傳 ok: false');
const sz1 = PipeSizing.sizeByLoad(132, 10, {
  fluid: 'pg25',
  fluidProps: pg40,
  maxFrictionPaM: 400,
  velocityTiers: [{ maxDnMm: 80, maxVelocityMs: 1.5 }, { maxDnMm: null, maxVelocityMs: 2.2 }],
});
const sz8 = PipeSizing.sizeByLoad(8 * 132, 10, {
  fluid: 'pg25',
  fluidProps: pg40,
  maxFrictionPaM: 400,
  velocityTiers: [{ maxDnMm: 80, maxVelocityMs: 1.5 }, { maxDnMm: null, maxVelocityMs: 2.2 }],
});
// 手算：1×132 kW -> V = 132*3600/(1020.3*4.12*10) = 11.30 m³/h -> DN50 比摩阻 > 400 Pa/m，進一級選 DN65
// 8×132 kW -> V = 90.44 m³/h -> DN125 (ID 128.2mm, v=1.95 m/s <= 2.2, 壓降 <= 400 Pa/m)
ok(sz1.ok === true && Math.abs(sz1.flowM3h - 11.3) < 0.1 && sz1.dnMm === 65 && sz1.frictionPaM <= 400,
  `1×132 kW (PG25 40°C) 流量=${sz1.flowM3h} m³/h, 管徑=DN${sz1.dnMm}, 壓降=${sz1.frictionPaM} Pa/m`);
ok(sz8.ok === true && Math.abs(sz8.flowM3h - 90.44) < 0.2 && sz8.dnMm === 125 && sz8.velocityMs <= 2.2 && sz8.frictionPaM <= 400,
  `8×132 kW (PG25 40°C) 流量=${sz8.flowM3h} m³/h, 管徑=DN${sz8.dnMm}, 流速=${sz8.velocityMs} m/s`);

console.log('案例 14：V1.9d Phase 7 高架地板下配管淨空/邊界檢查與交換檔 v2');
{
  const rf = { id: 'rf-1', type: 'raised_floor', label: 'A區高架地板', x: 5000, y: 5000, w: 8000, d: 8000, floor: 0, heightMm: 600, gridMm: 600, thicknessMm: 40 };
  const cdu = { id: 'cdu-sf', type: 'cdu', x: 3000, y: 5000, w: 1200, d: 1200, h: 2200, floor: 0, nozzles: [{ id: 'n1', role: 'TCS-S', dnMm: 100, face: 'rear' }] };
  const rk = { id: 'rk-sf', type: 'rack', x: 7000, y: 5000, w: 600, d: 1200, h: 2200, floor: 0, cooling: 'liquid', kw: 100, nozzles: [{ id: 'n2', role: 'TCS-S', dnMm: 100, face: 'rear' }] };
  const critSf = { clearances: { pipeToPipeMm: 50 } };
  // 1) 超高（600 - 40 - 50 = 510 availTop；elevation=480, DN100 OD=114.3 -> top=537.15 > 510）
  const pOver = {
    id: 'p-over', type: 'pipe', pipeType: 'tcs_s', diamMm: 100, elevation: 480, routingLayer: 'subfloor', floor: 0,
    points: [{ x: 3000, y: 5000, z: 480 }, { x: 7000, y: 5000, z: 480 }],
  };
  const rOver = AutoRoute.checkPiping([rf, cdu, rk, pOver], { criteria: critSf });
  ok(!rOver.ok && rOver.subfloorClearanceErrors.length > 0, '地板下管線超過可用淨高時判定 ok=false');

  // 2) 水平穿出高架地板邊界（x=7000 -> x=12000，超出 5000+4000=9000）
  const pExit = {
    id: 'p-exit', type: 'pipe', pipeType: 'tcs_s', diamMm: 100, elevation: 300, routingLayer: 'subfloor', floor: 0,
    points: [{ x: 3000, y: 5000, z: 300 }, { x: 12000, y: 5000, z: 300 }],
  };
  const rExit = AutoRoute.checkPiping([rf, cdu, rk, pExit], { criteria: critSf });
  ok(!rExit.ok && rExit.subfloorBoundaryErrors.length > 0, '地板下管線水平穿出高架地板邊界時判定 ok=false');

  // 3) 合格且未填面板厚度 -> ok=true + 警告與基座示意附註 + 交換檔含 raisedFloors
  const rfNoT = { ...rf, thicknessMm: null };
  const pOk = {
    id: 'p-ok', type: 'pipe', pipeType: 'tcs_s', diamMm: 100, elevation: 300, routingLayer: 'subfloor', floor: 0,
    startRef: { objId: 'cdu-sf' }, endRef: { objId: 'rk-sf' },
    points: [{ x: 3000, y: 5000, z: 300 }, { x: 7000, y: 5000, z: 300 }],
  };
  const rOk = AutoRoute.checkPiping([rfNoT, cdu, rk, pOk], { criteria: critSf });
  ok(rOk.ok && !!rOk.subfloorThicknessWarning && !!rOk.pedestalNote, '合格地板下管線通過並附未填面板厚度警告與基座示意附註');
  const exp = AutoRoute.exportRoutingInput([rfNoT, cdu, rk], { floor: 0 });
  ok(Array.isArray(exp.raisedFloors) && exp.raisedFloors.length === 1 && exp.raisedFloors[0].heightMm === 600, '交換檔 v2 包含 raisedFloors');
}

console.log('案例 15：V1.9f 穿牆套管辨識（穿牆不算碰撞、真碰撞照報）');
{
  // 牆：沿 Y 方向長 6000、厚 200，中心 (5000, 0)，高 0～3000
  const wall = { id: 'W1', type: 'wall', label: 'WALL-01', x: 5000, y: 0, w: 200, d: 6000, h: 3000, rot: 0 };
  const P = (id, pts, dn) => ({ id, type: 'pipe', pipeType: 'tcs_s', diamMm: dn || 100, elevation: pts[0].z, points: pts });
  const run = (pipe, w) => AutoRoute.checkPiping([w || wall, pipe]);
  const r1 = run(P('p1', [{ x: 0, y: 0, z: 2400 }, { x: 10000, y: 0, z: 2400 }]));
  ok(r1.penetrations.length === 1 && r1.collisionCounts.pipeEquip === 0, '①垂直貫穿 → 穿牆 1 處、碰撞 0');
  ok(r1.penetrations[0].x === 5000 && r1.penetrations[0].z === 2400 && r1.penetrations[0].wallLabel === 'WALL-01' && r1.penetrations[0].dnMm === 100, '穿牆點位置、高程、牆名、DN 正確');
  ok(Math.abs(r1.penetrations[0].odMm - 114.3) < 0.01 && r1.penetrationNote, '外徑取 DN100 標準外徑 114.3 mm，並附套管尺寸未計算註記');
  const r1b = AutoRoute.checkPiping([wall, P('p1b', [{ x: 0, y: 0, z: 2400 }, { x: 10000, y: 0, z: 2400 }])], { criteria: { insulationMm: { tcs: 25 } } });
  ok(Math.abs(r1b.penetrations[0].needOdMm - 164.3) < 0.01, '需容納外徑＝外徑＋2×保溫（114.3＋50）');
  const r2 = run(P('p2', [{ x: 5000, y: -2000, z: 2400 }, { x: 5000, y: 2000, z: 2400 }]));
  ok(r2.penetrations.length === 0 && r2.collisionCounts.pipeEquip === 1, '②順著牆內走 → 碰撞');
  const r3 = run(P('p3', [{ x: 0, y: 0, z: 2400 }, { x: 5000, y: 0, z: 2400 }]));
  ok(r3.penetrations.length === 0 && r3.collisionCounts.pipeEquip === 1, '③端點停在牆內 → 碰撞');
  const r4 = run(P('p4', [{ x: 0, y: 0, z: 2980 }, { x: 10000, y: 0, z: 2980 }]));
  ok(r4.penetrations.length === 0 && r4.collisionCounts.pipeEquip === 1, '④擦過牆頂（管頂高於牆頂）→ 碰撞');
  const r5 = run(P('p5', [{ x: 0, y: 0, z: 2400 }, { x: 10000, y: 0, z: 2400 }]), { ...wall, penetrable: 'false' });
  ok(r5.penetrations.length === 0 && r5.collisionCounts.pipeEquip === 1, '⑤牆設為不可穿（障礙物）→ 碰撞');
  const r6 = run(P('p6', [{ x: 0, y: 0, z: 3500 }, { x: 10000, y: 0, z: 3500 }]));
  ok(r6.penetrations.length === 0 && r6.collisionCounts.pipeEquip === 0, '⑥管線高於牆頂 → 無關');
  const wallRot = { ...wall, x: 5000, y: 5000, w: 6000, d: 200, rot: 90 };
  const r7 = run(P('p7', [{ x: 0, y: 5000, z: 2400 }, { x: 10000, y: 5000, z: 2400 }]), wallRot);
  ok(r7.penetrations.length === 1 && r7.collisionCounts.pipeEquip === 0, '⑦旋轉 90° 的牆（w 為長邊）同樣判定穿牆');
  const r8 = run(P('p8', [{ x: 0, y: 3030, z: 2400 }, { x: 10000, y: 3030, z: 2400 }]));
  ok(r8.penetrations.length === 0 && r8.collisionCounts.pipeEquip === 1, '⑧擦過牆端（穿越點在牆長範圍外但管徑重疊）→ 碰撞');
}

console.log(`\nALL NOZZLES TESTS PASSED（${pass} 項）`);
