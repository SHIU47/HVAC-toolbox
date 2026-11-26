// 驗證 IFC 雙向 Round-trip：匯出 IFC4 -> 匯入轉為可編輯物件 -> 尺寸精度與拖動編輯驗證
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(300);

// 1. 建立測試物件群
const w1 = createObject('wall', 10000, 5000, { w: 8000, d: 200, h: 3200, rot: 0, label: 'WALL-A' });
const p1 = createObject('pillar', 6000, 8000, { w: 700, d: 700, h: 3200, label: 'COL-1' });
const r1 = createObject('rack', 10000, 10000, { w: 600, d: 1200, h: 2200, rot: 90, label: 'RACK-01' });
const c1 = createObject('chiller', 18000, 10000, { w: 6000, d: 2200, h: 2500, label: 'CH-01' });
const tray1 = {
  id: 'tray-test-1',
  type: 'cable_tray',
  points: [{ x: 5000, y: 14000 }, { x: 11000, y: 14000 }],
  widthMm: 600,
  h: 100,
  elevation: 2600,
  label: 'TRAY-01',
  floor: 0
};
state.objects.push(w1, p1, r1, c1, tray1);

// 2. 匯出 IFC4 字串
let ifcText = IfcExport.generate();
// 模擬 Revit 常見的檔尾干擾單位（未掛在 IFCPROJECT 下）
ifcText = ifcText.replace('ENDSEC;\nEND-ISO-10303-21;', '#99999=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\nENDSEC;\nEND-ISO-10303-21;');

// 3. 清空畫布後匯入剛才產出的 IFC
state.objects.length = 0;
const ok = IfcImport.loadIfcText(ifcText, 'roundtrip.ifc', true);
await sleep(100);

const impWall = state.objects.find(o => o.label === 'WALL-A');
const impCol  = state.objects.find(o => o.label === 'COL-1');
const impRack = state.objects.find(o => o.label === 'RACK-01');
const impCh   = state.objects.find(o => o.label === 'CH-01');
const impTray = state.objects.find(o => o.label && o.label.startsWith('TRAY-01'));

const wallDimsOk = !!impWall && impWall.type === 'wall' && Math.abs(impWall.w - 8000) < 2 && Math.abs(impWall.d - 200) < 2 && Math.abs(impWall.h - 3200) < 2;
const colDimsOk  = !!impCol  && impCol.type === 'pillar' && Math.abs(impCol.w - 700) < 2 && Math.abs(impCol.h - 3200) < 2;
const rackDimsOk = !!impRack && impRack.type === 'rack' && Math.abs(impRack.w - 600) < 2 && Math.abs(impRack.d - 1200) < 2 && Math.abs(impRack.h - 2200) < 2;
const chDimsOk   = !!impCh   && impCh.type === 'chiller' && Math.abs(impCh.w - 6000) < 2 && Math.abs(impCh.d - 2200) < 2 && Math.abs(impCh.h - 2500) < 2;
const trayDimsOk = !!impTray && Math.abs(impTray.w - 6000) < 2 && Math.abs(impTray.d - 600) < 2 && Math.abs(impTray.h - 100) < 2 && impTray.elevation === 2600;

// 4. 實測可編輯性：滑鼠點擊並拖動匯入的 Chiller
const cv = document.getElementById('canvas-2d');
const rect = cv.getBoundingClientRect();
const initChX = impCh.x;
const sDown = App.worldToScreen(impCh.x, impCh.y);
cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + sDown.x, clientY: rect.top + sDown.y, button: 0, bubbles: true }));
await sleep(30);
const sMove = App.worldToScreen(impCh.x + 1500, impCh.y);
cv.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + sMove.x, clientY: rect.top + sMove.y, bubbles: true }));
await sleep(30);
cv.dispatchEvent(new MouseEvent('mouseup', { clientX: rect.left + sMove.x, clientY: rect.top + sMove.y, button: 0, bubbles: true }));
await sleep(30);

const importedChillerMoved = Math.abs(impCh.x - initChX) > 500;

window.__probe = {
  ok,
  count: state.objects.length,
  wallDimsOk,
  colDimsOk,
  rackDimsOk,
  chDimsOk,
  trayDimsOk,
  importedChillerMoved
};
