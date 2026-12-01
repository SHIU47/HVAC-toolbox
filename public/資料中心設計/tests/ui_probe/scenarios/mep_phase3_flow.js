// V1.7 Phase 3 驗收：成對繪製（無 pairId）、沿機櫃排佈設、升降節點 (2D+3D)、雙線管徑與圖例切換
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

// 1. 成對繪製：勾選成對 (間距 400mm)，畫兩點後產生兩條獨立管線，且不含 pairId
App.setTool('pipe');
MepDraw.setOption('pipe', 'pipeType', 'chws');
MepDraw.setOption('pipe', 'diamMm', 200);
MepDraw.setOption('pipe', 'pair', true);
MepDraw.setOption('pipe', 'pairSpacingMm', 400);
MepDraw.renderOptionsBar('pipe');

const drawOpts = { zoom: 0.1, ortho: true, gridSnap: false };
MepDraw.handleClick('pipe', 2000, 3000, {}, drawOpts);
MepDraw.handleClick('pipe', 8000, 3000, {}, drawOpts);
MepDraw.commit(drawOpts, { onCommitted: () => {} });
MepDraw.setOption('pipe', 'pair', false);
App.setTool(null);

const pipes = state.objects.filter(o => o.type === 'pipe');
assert(pipes.length === 2, `成對繪製應產生 2 條獨立管線，實際=${pipes.length}`);
assert(pipes[0].pairId === undefined && pipes[1].pairId === undefined, '成對物件不應含 pairId');
assert(Math.abs(Math.abs(pipes[0].points[0].y - pipes[1].points[0].y) - 400) <= 2,
  `成對兩線間距應為 400mm，實際 y=${pipes[0].points[0].y}, ${pipes[1].points[0].y}`);

// 2. 沿機櫃排佈設：建立兩台並排機櫃，沿背面自動佈設 Busway + Tap Box，並可 Undo
const r1 = createObject('rack', 4000, 8000, { label: 'R-01', rotation: 0 });
const r2 = createObject('rack', 4800, 8000, { label: 'R-02', rotation: 0 });
state.objects.push(r1, r2);
const beforeCnt = state.objects.length;
const res = MepDraw.layoutAlongRacks([r1, r2], {
  toolType: 'busway', side: 'back', offsetMm: 600, overhangMm: 500, elevation: 2800, addTaps: true,
});
assert(res && res.line && res.line.type === 'busway', '應建立 1 條 busway');
assert(res.taps && res.taps.length === 2, `應建立 2 個 busway_tap，實際=${res?.taps?.length}`);
assert(state.objects.length === beforeCnt + 3, '物件數應增加 3');
History.undo();
assert(state.objects.length === beforeCnt, `Undo 應一次退回沿排佈設，實際=${state.objects.length}`);
History.redo();
assert(state.objects.length === beforeCnt + 3, 'Redo 應恢復沿排佈設');

// 3. 升降節點 (points[i].z)：先 2400mm 起點，再改高程 3200mm 落點
App.setTool('pipe');
MepDraw.setOption('pipe', 'pipeType', 'cdws');
MepDraw.setOption('pipe', 'diamMm', 250);
MepDraw.setOption('pipe', 'elevation', 2400);
MepDraw.handleClick('pipe', 12000, 4000, {}, drawOpts);
MepDraw.setOption('pipe', 'elevation', 3200);
MepDraw.handleClick('pipe', 16000, 4000, {}, drawOpts);
MepDraw.handleClick('pipe', 16000, 9000, {}, drawOpts);
const riserPipe = MepDraw.commit(drawOpts, { onCommitted: () => {} });
App.setTool(null);
assert(riserPipe && riserPipe.points.length === 3, '升降管線應有 3 個節點');
assert(riserPipe.points[0].z === 2400 && riserPipe.points[1].z === 3200,
  `升降節點 z 應記錄 2400→3200，實際=${JSON.stringify(riserPipe.points)}`);

// 4. 圖例切換顯示/隱藏
assert(MepDraw.isSystemVisible(pipes[0]) === true, '預設系統應顯示');
MepDraw.toggleSystemVisible('pipe:chws');
assert(MepDraw.isSystemVisible(pipes[0]) === false, '切換後 pipe:chws 應隱藏');
MepDraw.toggleSystemVisible('pipe:chws');
assert(MepDraw.isSystemVisible(pipes[0]) === true, '再次切換後 pipe:chws 應恢復顯示');

App.redraw();
await sleep(150);

// 5. 切到 3D 檢視驗證升降節點不報錯且產生 Mesh，再切回 2D 截圖
App.switchTab('t3');
await sleep(400);
App.switchTab('t1');
await sleep(200);
App.fitScene();
await sleep(150);

window.__probe = {
  ok: true,
  pipes: state.objects.filter(o => o.type === 'pipe').length,
  busways: state.objects.filter(o => o.type === 'busway').length,
  taps: state.objects.filter(o => o.type === 'busway_tap').length,
  riserZ: riserPipe.points.map(p => p.z),
};
