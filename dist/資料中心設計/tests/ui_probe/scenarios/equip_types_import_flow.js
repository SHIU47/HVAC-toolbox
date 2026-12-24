// V1.8 Phase 5 驗收：從目前設備產生設備表、JSON/CSV 匯出與匯入、排程交換檔型號欄位
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

// 1. 模擬舊檔：在沒有設備表的情況下放置 5 台設備（2 組相同 CDU + 1 組不同 CDU + 2 台機櫃）
const c1 = createObject('cdu', 3000, 4000, { kw: 1500, w: 1200, d: 1400, h: 2200 });
const c2 = createObject('cdu', 5000, 4000, { kw: 1500, w: 1200, d: 1400, h: 2200 });
const c3 = createObject('cdu', 7000, 4000, { kw: 800, w: 800, d: 1100, h: 2000 });
const r1 = createObject('rack', 3000, 8000, { kw: 20 });
const r2 = createObject('rack', 4000, 8000, { kw: 20 });
state.objects.push(c1, c2, c3, r1, r2);
App.redraw();

const genRes = EquipTypes.generateFromExisting();
assert(genRes.createdTypes === 3 && genRes.assignedObjects === 5,
  `應產生 3 種型號並連結 5 台設備，實際=${JSON.stringify(genRes)}`);
assert(c1.typeId === c2.typeId && c1.typeId !== c3.typeId, '相同規格 CDU 應歸為同一型號，不同規格應分組');
assert(c1.kw === 1500 && c3.kw === 800 && r1.kw === 20, '產生設備表不可改變既有設備數值');

// 2. 排程交換檔應包含 equipmentTypes 與 typeCodes
const ex = ScheduleExport.buildExchange();
assert(Array.isArray(ex.equipmentTypes) && ex.equipmentTypes.length === 3, '排程交換檔應包含 3 筆 equipmentTypes');
assert(ex.equipment.some(e => Array.isArray(e.typeCodes) && e.typeCodes.length > 0), '排程交換檔設備項目應含 typeCodes');

// 3. 匯出 JSON 與 CSV，清空後匯入還原
const exportedJson = JSON.stringify(EquipTypes.buildExportJSON());
const exportedCsv = EquipTypes.buildExportCSV();

state.extensions.equipmentTypes = [];
const jRes = EquipTypes.importJSON(exportedJson, true);
assert(jRes.imported === 3 && EquipTypes.getTypes().length === 3, `JSON 匯入應還原 3 筆，實際=${EquipTypes.getTypes().length}`);

state.extensions.equipmentTypes = [];
const cRes = EquipTypes.importCSV(exportedCsv, true);
assert(cRes.imported === 3 && EquipTypes.getTypes().length === 3, `CSV 匯入應還原 3 筆，實際=${EquipTypes.getTypes().length}`);
assert(EquipTypes.getTypes().some(t => t.category === 'cdu' && t.props.kw === 1500), 'CSV 匯入應正確還原 CDU 1500kW');

EquipTypes.open();
await sleep(100);

window.__probe = {
  passed: true,
  genRes,
  jsonImported: jRes.imported,
  csvImported: cRes.imported,
  typesCount: EquipTypes.getTypes().length,
};
