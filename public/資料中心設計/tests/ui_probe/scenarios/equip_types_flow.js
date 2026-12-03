// 驗收：從左側設備清單編輯全部設備預設規格（長寬高、容量、耗電），擺放後直接套用
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

// 1. 確認左側清單有「設備預設規格」按鈕與各列設定按鈕
const topBtn = document.getElementById('btn-open-equip-schedule');
assert(topBtn && topBtn.textContent.includes('設備預設規格'), '左側欄頂部應有「設備預設規格」按鈕');
assert(document.querySelectorAll('#lib-list .lib-item .ph-sliders').length > 5, '左側設備列應有預設規格設定按鈕');

// 2. 打開「設備預設規格表」，設定機架 (800×1200×2400, 132 kW) 與 CDU (1500 kW)
EquipTypes.open();
await sleep(80);
EquipTypes.updateDefaultField('rack', 'w', 800);
EquipTypes.updateDefaultField('rack', 'd', 1200);
EquipTypes.updateDefaultField('rack', 'h', 2400);
EquipTypes.updateDefaultField('rack', 'kw', 132);
EquipTypes.updateDefaultField('cdu', 'kw', 1500);

// 3. 回到畫布從左側清單擺放機架與 CDU -> 應直接帶入設定好的數值
EquipTypes.close();
const cnv = document.querySelector('#canvas-2d, canvas');
const rect = cnv.getBoundingClientRect();

App.setTool('rack');
const p1 = App.worldToScreen(5000, 6000);
cnv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + p1.x, clientY: rect.top + p1.y, button: 0, bubbles: true }));
await sleep(50);

App.setTool('cdu');
const p2 = App.worldToScreen(8000, 6000);
cnv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + p2.x, clientY: rect.top + p2.y, button: 0, bubbles: true }));
await sleep(50);

const rack = state.objects.find(o => o.type === 'rack');
const cdu = state.objects.find(o => o.type === 'cdu');
assert(rack && rack.w === 800 && rack.d === 1200 && rack.h === 2400 && rack.kw === 132,
  `擺出的機架應直接套用 800x1200x2400, 132kW，實際=${JSON.stringify({ w: rack?.w, d: rack?.d, h: rack?.h, kw: rack?.kw })}`);
assert(cdu && cdu.kw === 1500, `擺出的 CDU 應直接套用 1500kW，實際=${cdu?.kw}`);

// 4. 匯出 JSON -> 全部恢復系統預設 -> 匯入還原
const exported = JSON.stringify(EquipTypes.buildExportJSON());
EquipTypes.resetAll();
const defRack = createObject('rack', 0, 0);
assert(defRack.w === 600 && defRack.kw === 10, `恢復系統預設後機架應為 600mm / 10kW，實際=${defRack.w}/${defRack.kw}`);

EquipTypes.importJSON(exported);
const impRack = createObject('rack', 0, 0);
assert(impRack.w === 800 && impRack.kw === 132, '匯入設定後應還原為 800mm / 132kW');

// 5. 新增自訂設備並驗證左側清單、畫布擺放與 3D 建構
const customEntry = EquipTypes.addCustomEquip({
  label: '冷卻液過濾模組',
  category: 'cooling',
  color: '#22d3ee',
  w: 900,
  d: 700,
  h: 1900,
  capacity: 450,
  capUnit: 'kW',
  ratedPowerKw: 12,
  weightKg: 500,
});
assert(customEntry && customEntry.type.startsWith('custom_'), '應成功註冊自訂設備');
assert(document.querySelector(`#lib-list .lib-item[data-tool="${customEntry.type}"]`), '自訂設備應出現在左側設備清單');

App.setTool(customEntry.type);
const p3 = App.worldToScreen(11000, 6000);
cnv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + p3.x, clientY: rect.top + p3.y, button: 0, bubbles: true }));
await sleep(50);
const placedCustom = state.objects.find(o => o.type === customEntry.type);
assert(placedCustom && placedCustom.w === 900 && placedCustom.kw === 450 && placedCustom.ratedPowerKw === 12,
  `擺出的自訂設備應帶入 900x700x1900, 450kW, 12kW，實際=${JSON.stringify(placedCustom)}`);

// 切換 3D 確認可正常建構
App.switchTab('t3');
await sleep(200);
Render3D.build();
App.switchTab('t1');
await sleep(100);

// 6. 打開設備預設規格表截圖
EquipTypes.open();
await sleep(100);

window.__probe = {
  passed: true,
  rack: { w: rack.w, d: rack.d, h: rack.h, kw: rack.kw },
  cdu: { kw: cdu.kw },
  customPlaced: { label: placedCustom.label, w: placedCustom.w, kw: placedCustom.kw },
  rows: document.querySelectorAll('#equip-schedule-overlay tbody tr').length,
};
