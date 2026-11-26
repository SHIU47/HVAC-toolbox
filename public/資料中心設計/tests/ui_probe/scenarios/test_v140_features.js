// 驗證 V1.4.0 三大新功能：
// 1. 電力 Cable Tray 多節點折線繪製、3D 建置與 DXF 匯出
// 2. 平面圖點選設備或管線/橋架後切到 3D 直接聚焦到該位置
// 3. DXF 2D 參考底圖解析與載入
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 45;
document.getElementById('dc-width').value = 35;
SceneSelector.start();
await sleep(300);

const cv = document.getElementById('canvas-2d');
const rect = cv.getBoundingClientRect();

// ── 1. 測試電力 Cable Tray 繪製 ──
App.setTool('cable_tray');
await sleep(50);

const pts = [{ x: 5000, y: 5000 }, { x: 12000, y: 5000 }, { x: 12000, y: 10000 }];
for (const p of pts) {
  const s = App.worldToScreen(p.x, p.y);
  cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + s.x, clientY: rect.top + s.y, button: 0, bubbles: true }));
  await sleep(450); // 避開 400ms 雙擊判定，確保三點都作為轉角節點加入
}
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
await sleep(50);

const tray = state.objects.find(o => o.type === 'cable_tray');
const trayCreated = !!tray && tray.points.length === 3 && tray.widthMm === 600 && tray.elevation === 2600;

// ── 2. 測試 DXF 匯出含 E-TRAY 並反向測試 DXF 匯入底圖 ──
const dxfOut = Dxf.generate();
const dxfHasTray = dxfOut.includes('E-TRAY');

const dxfLoaded = DxfImport.loadDxfText(dxfOut, 'test_plan.dxf');
const dxfData = DxfImport.getData();
const dxfParsedOk = dxfLoaded && dxfData && dxfData.entities.length > 0 && dxfData.visible === true;

// ── 3. 測試切到 3D 自動聚焦平面圖選取物件 ──
const cornerChiller = createObject('chiller', 35000, 25000, { label: 'CH-CORNER' });
state.objects.push(cornerChiller);

// (A) 選取角落冰機 → 切到 3D
selectObject(cornerChiller.id);
App.switchTab('t3');
await sleep(250);

const ctrl1 = Render3D.getControls();
const ctrl1Target = ctrl1 ? { x: ctrl1.target.x, y: ctrl1.target.y, z: ctrl1.target.z } : null;
const focusChillerOk = ctrl1Target && Math.abs(ctrl1Target.x - 35) < 1.0 && Math.abs(ctrl1Target.z - 25) < 1.0;

// (B) 切回平面圖，選取 Cable Tray → 再切到 3D
App.switchTab('t1');
await sleep(100);
selectObject(tray.id);
App.switchTab('t3');
await sleep(250);

const ctrl2 = Render3D.getControls();
const ctrl2Target = ctrl2 ? { x: ctrl2.target.x, y: ctrl2.target.y, z: ctrl2.target.z } : null;
// tray x: 5~12 (mid 8.5), z: 5~10 (mid 7.5), y: 2.6 + 0.05 = 2.65
const focusTrayOk = ctrl2Target && Math.abs(ctrl2Target.x - 8.5) < 1.0 && Math.abs(ctrl2Target.z - 7.5) < 1.0;

window.__probe = {
  trayCreated,
  dxfHasTray,
  dxfParsedOk,
  dxfEntityCount: dxfData?.entities?.length || 0,
  focusChillerOk,
  focusTrayOk,
  ctrl1Target,
  ctrl2Target
};
