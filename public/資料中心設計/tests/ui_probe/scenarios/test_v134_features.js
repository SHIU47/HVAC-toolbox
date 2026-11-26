// 驗證 V1.3.4 三大功能：
// 1. 剖面線 Shift 正交拉線約束
// 2. 房間邊框選取、內部設備優先選取、內部框選不誤選房間
// 3. 3D 近景視角優化與視角記憶
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 40;
document.getElementById('dc-width').value = 30;
SceneSelector.start();
await sleep(300);

const cv = document.getElementById('canvas-2d');
const rect = cv.getBoundingClientRect();

// ── 測試 1：剖面線 Shift 正交拉線 ──
App.setTool('cut');
await sleep(50);

const pStart = { x: 10000, y: 10000 };
const s1 = App.worldToScreen(pStart.x, pStart.y);
cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + s1.x, clientY: rect.top + s1.y, button: 0, bubbles: true }));
await sleep(30);

// 水平偏斜移動：X 移動 6000，Y 稍微偏了 400。按住 Shift 應鎖定為 Y = 10000
const pMove = { x: 16000, y: 10400 };
const s2 = App.worldToScreen(pMove.x, pMove.y);
cv.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + s2.x, clientY: rect.top + s2.y, shiftKey: true, bubbles: true }));
await sleep(30);

cv.dispatchEvent(new MouseEvent('mouseup', { clientX: rect.left + s2.x, clientY: rect.top + s2.y, shiftKey: true, button: 0, bubbles: true }));
await sleep(50);

const sections = state.sections || [];
const latestSec = sections[sections.length - 1];
const cutIsOrtho = latestSec && (latestSec.p1.y === latestSec.p2.y);

// ── 測試 2：房間邊框選取與內部框選 ──
const room1 = createObject('room', 20000, 15000, { w: 10000, d: 8000, label: 'RM-01' });
const rackInside = createObject('rack', 20000, 15000, { label: 'RACK-IN' });
state.objects.push(room1, rackInside);

// (A) 點擊房間內部中央空白處 (22000, 16000)
const sCenter = App.worldToScreen(22000, 16000);
cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + sCenter.x, clientY: rect.top + sCenter.y, button: 0, bubbles: true }));
cv.dispatchEvent(new MouseEvent('mouseup', { clientX: rect.left + sCenter.x, clientY: rect.top + sCenter.y, button: 0, bubbles: true }));
await sleep(30);
const centerDidNotSelectRoom = !state.selectedIds.includes(room1.id);

// (B) 點擊房間內部設備 (20000, 15000)
const sRack = App.worldToScreen(20000, 15000);
cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + sRack.x, clientY: rect.top + sRack.y, button: 0, bubbles: true }));
cv.dispatchEvent(new MouseEvent('mouseup', { clientX: rect.left + sRack.x, clientY: rect.top + sRack.y, button: 0, bubbles: true }));
await sleep(30);
const hitInsideRack = state.selectedIds.includes(rackInside.id) && !state.selectedIds.includes(room1.id);

// (C) 點擊房間頂部邊框牆線 (20000, 11000)
const sBorder = App.worldToScreen(20000, 11000);
cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + sBorder.x, clientY: rect.top + sBorder.y, button: 0, bubbles: true }));
cv.dispatchEvent(new MouseEvent('mouseup', { clientX: rect.left + sBorder.x, clientY: rect.top + sBorder.y, button: 0, bubbles: true }));
await sleep(30);
const hitBorderSelectedRoom = state.selectedIds.includes(room1.id);

// (D) 房間內部局部框選：在房間內部拉一個框，只包住 rackInside，不包整個房間
const sM1 = App.worldToScreen(18000, 13000);
const sM2 = App.worldToScreen(22000, 17000);
cv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + sM1.x, clientY: rect.top + sM1.y, button: 0, bubbles: true }));
await sleep(30);
cv.dispatchEvent(new MouseEvent('mousemove', { clientX: rect.left + sM2.x, clientY: rect.top + sM2.y, bubbles: true }));
await sleep(30);
cv.dispatchEvent(new MouseEvent('mouseup', { clientX: rect.left + sM2.x, clientY: rect.top + sM2.y, button: 0, bubbles: true }));
await sleep(50);
const marqueeSelectedOnlyRack = state.selectedIds.includes(rackInside.id) && !state.selectedIds.includes(room1.id);

// ── 測試 3：3D 相機近景優化與記憶 ──
App.switchTab('t3');
await sleep(200);

const cam = Render3D.getCamera();
const camYInitial = cam ? cam.position.y : null;
// 近景相機 Y 高度應落在 3.5 ~ 9 公尺內（原本會飆到 20 ~ 35 公尺）
const camIsCloseView = (camYInitial >= 3.5 && camYInitial <= 9.0);

// 模擬微調視角
if (cam) {
  cam.position.x += 1.5;
}
const movedX = cam ? cam.position.x : 0;

// 重新 build
Render3D.build();
await sleep(200);
const camAfter = Render3D.getCamera();
const camPersisted = camAfter && Math.abs(camAfter.position.x - movedX) < 0.01;

window.__probe = {
  cutIsOrtho,
  centerDidNotSelectRoom,
  hitInsideRack,
  hitBorderSelectedRoom,
  marqueeSelectedOnlyRack,
  camYInitial,
  camIsCloseView,
  camPersisted
};
