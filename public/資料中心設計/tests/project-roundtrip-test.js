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
for (const f of ['js/presets.js', 'js/schema.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx);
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
ok(r1.data.formatVersion === CUR && CUR === 6, `formatVersion = ${CUR}`);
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
ok(r3.ok && r3.migrated && r3.data.formatVersion === 6, 'v5 → v6 遷移');
ok(r3.data.scene.floorLoadLimitKnM2 === 15 && r3.data.scene.whitespacePowerDensityLimitKwM2 === 45, '自訂上限 15 / 45 保留');
const v6 = clone(r3.data);
v6.objects.push({ id: 'p2', type: 'pipe', x: 0, y: 0, elevation: 2400, points: [{ x: 0, y: 0, z: 2400 }, { x: 0, y: 0, z: 3200 }] });
const r3b = validateProject(clone(v6));
ok(r3b.ok && !r3b.migrated && r3b.data.objects.find(o => o.id === 'p2').points[1].z === 3200, 'v6 節點 z 保留且不重複遷移');

console.log('案例 4：重複載入結果一致（存 → 讀 → 存）');
const once = validateProject(clone(r3.data)).data;
const twice = validateProject(clone(once)).data;
ok(JSON.stringify(once) === JSON.stringify(twice), '兩次結果 JSON 完全相同');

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

console.log(`\nALL PROJECT ROUNDTRIP TESTS PASSED（${pass} 項）`);
