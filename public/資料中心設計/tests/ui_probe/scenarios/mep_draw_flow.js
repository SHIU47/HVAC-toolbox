// V1.7 Phase 1 驗收：選項列、接管點系統相符吸附、Backspace 刪點、雙擊防誤判、完成後維持工具與狀態列長度
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

const cdu = createObject('cdu', 6000, 6000, { label: 'CDU-1' });
state.objects.push(cdu);
App.fitScene();
await sleep(150);

// 1. 啟用管線工具並透過選項列設定 CHWR、DN150、3.2 m
App.setTool('pipe');
await sleep(100);
const bar = document.getElementById('mep-options-bar');
assert(bar && !bar.classList.contains('hidden'), '選項列應顯示');
const setOpt = (k, v) => {
  const el = bar.querySelector(`[data-mep-opt="${k}"]`);
  assert(!!el, `缺少選項列欄位 ${k}`);
  el.value = v;
  el.dispatchEvent(new Event('change', { bubbles: true }));
};
setOpt('pipeType', 'chwr');
setOpt('diamMm', '150');
setOpt('elevationM', '3.2');
// 關閉自動完成於接管點，方便測試多點與 Backspace
MepDraw.setOption('pipe', 'autoFinishOnAttach', false);

const conns = objConnectors(cdu);
const sConn = conns.find(c => c.type === 'mep-chw-s');
const rConn = conns.find(c => c.type === 'mep-chw-r');
assert(sConn && rConn, 'CDU 應有 CHW 供／回水接管點');

// 2. 系統相符吸附測試：CHWR 不應吸供水接口、應吸回水接口
const snapWrong = MepDraw.snapPoint('pipe', sConn.x + 10, sConn.y, { zoom: 0.05 });
assert(!snapWrong.snap || snapWrong.snap.kind !== 'connector', 'CHWR 不應吸到供水接口');
assert(!!snapWrong.rejected, 'CHWR 靠近供水接口應提示系統不符');

const snapRight = MepDraw.snapPoint('pipe', rConn.x + 10, rConn.y, { zoom: 0.05 });
assert(snapRight.snap && snapRight.snap.kind === 'connector', 'CHWR 應吸到回水接口');

// 3. 模擬畫 3 個點（第 1 點在回水接口旁），按 Backspace 剩 2 點，再雙擊完成
const canvas = document.getElementById('canvas-2d');
const rect = canvas.getBoundingClientRect();
const toScreen = (wx, wy) => {
  // 借用點擊或直接呼叫 MepDraw.handleClick 模擬世界座標對應螢幕換算
  return { x: wx, y: wy };
};
const ctx = { zoom: 0.05, ortho: true, gridSnap: true };
const helpers = { zoom: 0.05, onCommitted: () => {} };

MepDraw.handleClick('pipe', rConn.x + 10, rConn.y, { altKey: false }, ctx, helpers);
MepDraw.handleClick('pipe', rConn.x + 3000, rConn.y, { altKey: false }, ctx, helpers);
MepDraw.handleClick('pipe', rConn.x + 3000, rConn.y + 4000, { altKey: false }, ctx, helpers);
assert(MepDraw.getDraft().points.length === 3, `應有 3 個點，實際 ${MepDraw.getDraft().points.length}`);

// 按 Backspace 刪掉第 3 點 → 剩 2 點
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
await sleep(50);
assert(MepDraw.getDraft().points.length === 2, `Backspace 後應剩 2 點，實際 ${MepDraw.getDraft().points.length}`);

// 快速連點相距 200 px 的新點 → 不可誤判成雙擊完成
const farX = rConn.x + 7000; // 4000mm * 0.05 = 200px
MepDraw.handleClick('pipe', farX, rConn.y, { altKey: false }, ctx, helpers);
assert(!!MepDraw.getDraft(), '快速點擊相距 200px 不應誤判成完成');
assert(MepDraw.getDraft().points.length === 3, '快速點擊後應有 3 個點');

// 雙擊完成（不應多出重複點）
MepDraw.handleDblClick(helpers);
await sleep(100);

const pipes = state.objects.filter(o => o.type === 'pipe');
assert(pipes.length === 1, `應建立 1 條管線，實際 ${pipes.length}`);
const p1 = pipes[0];
assert(p1.pipeType === 'chwr' && p1.diamMm === 150 && p1.elevation === 3200, `屬性不符：${JSON.stringify(p1)}`);
assert(p1.points.length === 3, `完成後應維持 3 個點，實際 ${p1.points.length}`);
assert(p1.startRef && p1.startRef.objId === String(cdu.id), '應建立 startRef');
assert(Math.abs(p1.points[0].x - rConn.x) < 1 && Math.abs(p1.points[0].y - rConn.y) < 1, '起點座標應等於回水接口');

// 完成後工具仍然啟用且選項維持不變
assert(state.tool === 'pipe', '完成後應維持 pipe 工具啟用');
assert(MepDraw.getOptions('pipe').pipeType === 'chwr' && MepDraw.getOptions('pipe').diamMm === 150, '選項應維持不變');

// 檢查狀態列管線長度
App.redraw();
await sleep(50);
const statusTxt = document.getElementById('status-metrics')?.textContent || '';
let handLenM = 0;
for (let i = 0; i < p1.points.length - 1; i++) {
  handLenM += Math.hypot(p1.points[i + 1].x - p1.points[i].x, p1.points[i + 1].y - p1.points[i].y);
}
handLenM = (handLenM / 1000).toFixed(1);
assert(statusTxt.includes(`管線 ${handLenM}m`), `狀態列長度不符：${statusTxt}（預期 管線 ${handLenM}m）`);

window.__probe = {
  ok: true,
  pipeType: p1.pipeType,
  diamMm: p1.diamMm,
  elevation: p1.elevation,
  pointsLen: p1.points.length,
  hasStartRef: !!p1.startRef,
  handLenM,
  statusTxt,
};
