// 驗證：畫管線/Tray 時中鍵平移、CAD 動態長度輸入、以及 2D/3D 轉彎彎頭部件生成
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(300);

const cv = document.getElementById('canvas-2d');
const rect = cv.getBoundingClientRect();

// 1. 啟動 cable_tray 並測試中鍵平移畫布
App.setTool('cable_tray');
await sleep(50);

const sBefore = App.worldToScreen(5000, 5000);
cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + 300, clientY: rect.top + 300, button: 1, bubbles: true }));
await sleep(20);
cv.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + 450, clientY: rect.top + 400, bubbles: true }));
await sleep(20);
cv.dispatchEvent(new MouseEvent('mouseup', { clientX: rect.left + 450, clientY: rect.top + 400, button: 1, bubbles: true }));
await sleep(30);
const sAfter = App.worldToScreen(5000, 5000);

const middlePanWorked = Math.abs((sAfter.x - sBefore.x) - 150) < 2 && Math.abs((sAfter.y - sBefore.y) - 100) < 2;

// 2. 測試 CAD 動態長度輸入 (5000mm 往右 + 3200mm 往下)
const s1 = App.worldToScreen(5000, 5000);
cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + s1.x, clientY: rect.top + s1.y, button: 0, bubbles: true }));
await sleep(30);

// 指向右側
const sRight = App.worldToScreen(9000, 5000);
cv.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + sRight.x, clientY: rect.top + sRight.y, shiftKey: true, bubbles: true }));
await sleep(20);
for (const k of ['5', '0', '0', '0', 'Enter']) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
}
await sleep(30);

// 指向下方
const sDown = App.worldToScreen(10000, 12000);
cv.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + sDown.x, clientY: rect.top + sDown.y, shiftKey: true, bubbles: true }));
await sleep(20);
for (const k of ['3', '2', '0', '0', 'Enter']) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
}
await sleep(30);

// 按 Enter 完成整條橋架
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
await sleep(50);

const tray = state.objects.find(o => o.type === 'cable_tray');
const p0 = tray?.points?.[0], p1 = tray?.points?.[1], p2 = tray?.points?.[2];
const seg1Len = p0 && p1 ? Math.round(Math.hypot(p1.x - p0.x, p1.y - p0.y)) : 0;
const seg2Len = p1 && p2 ? Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y)) : 0;
const cadInputExact = (seg1Len === 5000 && seg2Len === 3200);

// 3. 建立轉彎管路並切到 3D 驗證彎頭部件渲染無錯
state.objects.push({
  id: 'pipe-elbow-test',
  type: 'pipe',
  pipeType: 'chws',
  diamMm: 200,
  elevation: 2400,
  points: [{ x: 3000, y: 3000 }, { x: 8000, y: 3000 }, { x: 8000, y: 8000 }],
  floor: 0
});
App.switchTab('t3');
await sleep(250);

window.__probe = {
  middlePanWorked,
  cadInputExact,
  seg1Len,
  seg2Len,
  ptsCount: tray?.points?.length || 0
};
