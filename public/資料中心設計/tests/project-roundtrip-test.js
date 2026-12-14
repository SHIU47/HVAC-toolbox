// 存檔格式驗證（V1.2 Phase 1）：舊檔遷移、v5 欄位、重複載入結果不變
// 執行：node tests/project-roundtrip-test.js
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const ctx = {
  console, Math, Date, JSON,
  crypto: { randomUUID: () => 'test-uuid' },
  structuredClone: o => JSON.parse(JSON.stringify(o)),
};
vm.createContext(ctx);
for (const f of ['js/presets.js', 'js/nozzles.js', 'js/schema.js', 'js/assumptions.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
// schema.js 的 const 宣告不會掛到 context，用 runInContext 取值
const run = code => vm.runInContext(code, ctx);
const validateProject = run('validateProject');
const CUR = run('CURRENT_FORMAT_VERSION');
const clone = o => JSON.parse(JSON.stringify(o));
let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); pass++; };

console.log('案例 1：舊版 version:4 檔案（tools/fixtures/legacy-v4-sample.json）');
const legacy = JSON.parse(fs.readFileSync('tools/fixtures/legacy-v4-sample.json', 'utf8'));
const r1 = validateProject(clone(legacy));
ok(r1.ok && r1.migrated, '可載入且標示為已遷移');
ok(r1.data.formatVersion === CUR && CUR === 9, `formatVersion = ${CUR}`);
ok(r1.data.objects.length === legacy.objects.length, `物件數不變（${legacy.objects.length}）`);
ok(r1.data.scene.floorLoadLimitKnM2 === 12 && r1.data.scene.whitespacePowerDensityLimitKwM2 === 30, '場地上限補預設 12 kN/m²、30 kW/m²（與 buildScene 相同）');
ok(r1.data.scene.type === 'datacenter', '舊場景類型轉成 datacenter');
ok(r1.data.objects.every(o => typeof o.id === 'string'), 'id 全部轉成字串');
ok(r1.data.objects.every((o, i) => o.x === legacy.objects[i].x && o.y === legacy.objects[i].y), '座標不變');

console.log('案例 2：v4 新格式檔（有 meta、縮圖、沒有場地上限）');
const v4 = {
  formatVersion: 4, app: { name: 'dc-twin-layout', version: '0.1.0' },
  meta: { id: 'p1', name: '測試案', createdAt: '2026-01-01T00:00:00Z', modifiedAt: '2026-01-02T00:00:00Z', thumbnail: 'data:image/png;base64,xx' },
  scene: { type: 'datacenter', lengthMm: 30000, widthMm: 20000 },
  objects: [{ id: 'a', type: 'rack', x: 1000, y: 2000, w: 600, d: 1200, kw: 30, cooling: 'liquid', floor: 0, preset: 'custom' }],
  cut: null,
  extensions: { layers: { it: { visible: false, locked: false } }, floors: [{ id: 0, name: '1F', roomHeightMm: 3200, plenumHeightMm: 1800 }], currentFloor: 0 },
};
const r2 = validateProject(clone(v4));
ok(r2.ok && r2.migrated, 'v4 → v5 遷移');
ok(r2.data.meta.thumbnail === undefined, '檔案內縮圖移除');
ok(r2.data.meta.name === '測試案', '專案名稱保留');
ok(r2.data.extensions.layers.it.visible === false, '圖層狀態保留');
ok(r2.data.extensions.floors[0].roomHeightMm === 3200 && r2.data.extensions.floors[0].plenumHeightMm === 1800, '樓層高度保留');

console.log('案例 3：v5 檔案自動遷移至 v6 並保留場地上限與節點高程');
const v5 = clone(r2.data);
v5.formatVersion = 5;
v5.scene.floorLoadLimitKnM2 = 15;
v5.scene.whitespacePowerDensityLimitKwM2 = 45;
v5.objects.push({ id: 'p1', type: 'pipe', x: 0, y: 0, elevation: 2400, points: [{ x: 0, y: 0 }, { x: 3000, y: 0 }] });
const r3 = validateProject(clone(v5));
ok(r3.ok && r3.migrated && r3.data.formatVersion === CUR, 'v5 → v8 遷移');
ok(r3.data.scene.floorLoadLimitKnM2 === 15 && r3.data.scene.whitespacePowerDensityLimitKwM2 === 45, '自訂上限 15 / 45 保留');
const v6 = clone(r3.data);
v6.formatVersion = 6;
v6.objects.push({ id: 'p2', type: 'pipe', x: 0, y: 0, elevation: 2400, points: [{ x: 0, y: 0, z: 2400 }, { x: 0, y: 0, z: 3200 }] });
const r3b = validateProject(clone(v6));
ok(r3b.ok && r3b.migrated && r3b.data.formatVersion === CUR && r3b.data.objects.find(o => o.id === 'p2').points[1].z === 3200, 'v6 → v8 遷移保留節點 z');
const v7 = clone(r3b.data);
v7.formatVersion = 7;
v7.objects.push({ id: 'v1', type: 'valve', x: 100, y: 100, hostId: 'p2', hostT: 0.5 });
const r3c = validateProject(clone(v7));
ok(r3c.ok && r3c.migrated && r3c.data.formatVersion === CUR && r3c.data.objects.find(o => o.id === 'v1').hostId === 'p2' && r3c.data.objects.find(o => o.id === 'v1').hostT === 0.5, 'v7 → v8 遷移保留 hostId/hostT');

console.log('案例 4：重複載入結果一致（存 → 讀 → 存）');
const once = validateProject(clone(r3.data)).data;
const twice = validateProject(clone(once)).data;
ok(JSON.stringify(once) === JSON.stringify(twice), '兩次結果 JSON 完全相同');

console.log('案例 4b：V1.9e 物件 ifcRef（IFC 構件對應）存讀不變，不升版號');
const withRef = clone(once);
const ref = { eid: 1234, x0: 5000, y0: 3000, e0: 0, r0: 90, attached: [1301, 1302] };
withRef.objects.push({ id: 'c40', type: 'container40', x: 6000, y: 3000, w: 12192, d: 2438, h: 2896, rot: 0, floor: 0, ifcRef: clone(ref) });
const r4b = validateProject(clone(withRef));
ok(r4b.ok && !r4b.migrated && r4b.data.formatVersion === 9, 'formatVersion 仍為 9、不需遷移');
ok(JSON.stringify(r4b.data.objects.find(o => o.id === 'c40').ifcRef) === JSON.stringify(ref), 'ifcRef 內容完整保留');
ok(r4b.data.objects.filter(o => o.id !== 'c40').every(o => o.ifcRef === undefined), '沒有 ifcRef 的物件不會被補欄位');

console.log('案例 4c：V1.9f 牆 penetrable（可穿牆）存讀不變，不升版號');
const withWall = clone(withRef);
withWall.objects.push({ id: 'w-obs', type: 'wall', x: 0, y: 0, w: 1800, d: 200, h: 3000, rot: 0, floor: 0, penetrable: 'false' });
const r4c = validateProject(clone(withWall));
ok(r4c.ok && !r4c.migrated && r4c.data.formatVersion === 9, 'formatVersion 仍為 9、不需遷移');
ok(r4c.data.objects.find(o => o.id === 'w-obs').penetrable === 'false', 'penetrable 值完整保留');

console.log('案例 4d：V1.9g extensions.layoutCriteria（檢核準則）存讀，不升版號');
const withLc = clone(withRef);
withLc.extensions = withLc.extensions || {};
withLc.extensions.layoutCriteria = {
  presetName: '示範範本',
  preset: { schema: 'aidc-layout-criteria-preset', version: 1, name: '示範範本', values: { coldAisleMinMm: { value: 3000, src: '示範範本 §1' } } },
  overrides: { hotAisleMinMm: 2500, junk: 9, rackFacingMinMm: -5 },
};
const r4d = validateProject(clone(withLc));
const lc = r4d.data.extensions.layoutCriteria;
ok(r4d.ok && !r4d.migrated && r4d.data.formatVersion === 9, 'formatVersion 仍為 9、不需遷移');
ok(lc && lc.preset.values.coldAisleMinMm.value === 3000 && lc.preset.values.coldAisleMinMm.src === '示範範本 §1', '範本值與出處完整保留');
ok(lc.overrides.hotAisleMinMm === 2500 && Object.keys(lc.overrides).length === 1, '覆蓋值保留，未知鍵與負值被丟掉');
const r4dOld = validateProject(clone(withRef));
ok(r4dOld.data.extensions.layoutCriteria === undefined, '沒有 layoutCriteria 的舊檔不會被補欄位');

console.log('案例 5：錯誤檔案');
ok(!validateProject({ formatVersion: 99, meta: { id: 'x' }, scene: v4.scene, objects: [] }).ok, '較新版本檔案拒絕載入');
ok(!validateProject({ formatVersion: 5, scene: v4.scene, objects: [] }).ok, '缺 meta 拒絕');
ok(!validateProject({ foo: 1 }).ok, '無法辨識的格式拒絕');
const noName = clone(v5); delete noName.meta.name;
ok(validateProject(noName).data.meta.name === '未命名專案', '缺名稱補「未命名專案」');

console.log('案例 6：剖面清單（V1.2 Phase 5）');
const withCut = clone(v4); withCut.cut = { p1: { x: 0, y: 5000 }, p2: { x: 30000, y: 5000 } };
const r6 = validateProject(withCut).data;
ok(r6.extensions.sections.length === 1 && r6.extensions.sections[0].name === 'A-A', '舊檔的手畫剖線轉成剖面 A-A');
ok(r6.extensions.activeSectionId === r6.extensions.sections[0].id, '目前剖面指向 A-A');
const autoCut = clone(v4); autoCut.cut = { p1: { x: 0, y: 5000 }, p2: { x: 30000, y: 5000 }, auto: true };
ok(validateProject(autoCut).data.extensions.sections.length === 0, '舊程式自動產生的剖線不轉換');
const many = clone(r6);
many.extensions.sections.push({ id: 'b', name: 'B-B', p1: { x: 1, y: 1 }, p2: { x: 2, y: 2 }, viewDepthMm: 1200, flip: true }, { name: 'bad' });
const r7 = validateProject(clone(many)).data;
ok(r7.extensions.sections.length === 2 && r7.extensions.sections[1].flip === true && r7.extensions.sections[1].viewDepthMm === 1200, '多條剖面與設定保留，壞資料剔除');
ok(JSON.stringify(validateProject(clone(r7)).data) === JSON.stringify(r7), '剖面資料重複載入結果一致');

console.log('案例 7：V1.9 設備管口與規格庫引用（v8）');
const v8 = clone(r7);
v8.formatVersion = 8;
v8.objects.push({
  id: 'cdu-1', type: 'cdu', x: 5000, y: 5000, w: 1200, d: 1200, h: 2200, floor: 0,
  catalogRef: { uid: 'cdu|demo|demo-2000', vendor: 'Demo', model: 'Demo-2000', confidential: false, src: { nozzles: 'Demo.pdf 第12頁' } },
  nozzles: [{ circuit: 'primary', flowDir: 'in', sizeRaw: '6 in.', dnMm: 150, connType: 'sanitary_flange', face: 'rear' }]
});
const r8 = validateProject(clone(v8));
ok(r8.ok && r8.migrated && r8.data.formatVersion === 9, 'v8 → v9 遷移');
const cduObj = r8.data.objects.find(o => o.id === 'cdu-1');
ok(Array.isArray(cduObj.nozzles) && cduObj.nozzles[0].dnMm === 150 && cduObj.nozzles[0].role === 'FWS-S', '管口正規化並保留 dnMm 與推導 role');
ok(cduObj.catalogRef && cduObj.catalogRef.uid === 'cdu|demo|demo-2000', 'catalogRef 保留');

console.log('案例 8：V1.9d 高架地板 raised_floor 與 onRaisedFloor（v9）');
const v9 = clone(r8.data);
v9.objects.push(
  { id: 'rf-1', type: 'raised_floor', x: 5000, y: 5000, w: 6000, d: 6000, floor: 0, heightMm: 600, gridMm: 600, thicknessMm: null },
  { id: 'rf-blank', type: 'raised_floor', x: 15000, y: 5000, w: 4000, d: 4000, floor: 0 },
  { id: 'rk-on', type: 'rack', x: 5000, y: 5000, w: 600, d: 1200, floor: 0, onRaisedFloor: true },
  { id: 'rk-sl', type: 'rack', x: 5800, y: 5000, w: 600, d: 1200, floor: 0, onRaisedFloor: false }
);
const r9 = validateProject(clone(v9));
ok(r9.ok && !r9.migrated, 'v9 不重複遷移');
const rf1 = r9.data.objects.find(o => o.id === 'rf-1');
const rfBlank = r9.data.objects.find(o => o.id === 'rf-blank');
ok(rf1.heightMm === 600 && rf1.gridMm === 600 && rf1.thicknessMm === null, 'raised_floor 保留 heightMm/gridMm/null thicknessMm');
ok(rfBlank.heightMm === null && rfBlank.gridMm === null, '未填高度/模數維持 null（不預填假值）');
ok(r9.data.objects.find(o => o.id === 'rk-sl').onRaisedFloor === false, 'onRaisedFloor=false 保留');

console.log('案例 9：V1.9d 出風地板 perf_tile、坡道 ramp、台階 step');
const v9b = clone(r9.data);
v9b.objects.push(
  { id: 'pt-1', type: 'perf_tile', x: 5200, y: 5200, w: 600, d: 600, floor: 0, openAreaPct: null },
  { id: 'pt-2', type: 'perf_tile', x: 5800, y: 5200, w: 600, d: 600, floor: 0, openAreaPct: 25 },
  { id: 'rmp-1', type: 'ramp', x: 8000, y: 5000, w: 1200, d: 1800, floor: 0, heightMm: 600, slopeRatio: '1:12' },
  { id: 'stp-1', type: 'step', x: 9500, y: 5000, w: 1200, d: 900, floor: 0, heightMm: 600, stepsCount: 3 }
);
const r9b = validateProject(clone(v9b));
ok(r9b.ok && r9b.data.objects.find(o => o.id === 'pt-1').openAreaPct === null, 'perf_tile 未填開孔率保持 null');
ok(r9b.data.objects.find(o => o.id === 'pt-2').openAreaPct === 25, 'perf_tile 開孔率 25% 保留');
ok(r9b.data.objects.find(o => o.id === 'rmp-1').heightMm === 600 && r9b.data.objects.find(o => o.id === 'stp-1').stepsCount === 3, 'ramp / step 欄位保留');

console.log(`\nALL PROJECT ROUNDTRIP TESTS PASSED（${pass} 項）`);
