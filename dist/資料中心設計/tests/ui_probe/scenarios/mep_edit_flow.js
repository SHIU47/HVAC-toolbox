// V1.7 Phase 2 驗收：夾點拖曳、正交保持、Ctrl插入節點、刪除節點、端點續畫、拆分成對合併、CDU移動保持直角、鎖定保護、Ctrl+Z 還原
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

// 1. 建立 L 形管線 (2000,2000) → (6000,2000) → (6000,6000) → (9000,6000)
const pipe = createObject('pipe', 2000, 2000, {
  label: 'P-EDIT',
  points: [
    { x: 2000, y: 2000 },
    { x: 6000, y: 2000 },
    { x: 6000, y: 6000 },
    { x: 9000, y: 6000 },
  ],
});
state.objects.push(pipe);
selectObject(pipe.id);
await sleep(100);

// 1a. 拖曳轉角節點 (index 1) → 相鄰兩段保持正交
const gCorner = MepDraw.hitGrip(pipe, 6000, 2000, 0.1);
assert(gCorner && gCorner.kind === 'vertex' && gCorner.index === 1, '應命中轉角夾點');
MepDraw.startGripDrag(pipe, gCorner, { ctrlKey: false });
MepDraw.moveGripDrag(7000, 3000, { ctrlKey: false }, { zoom: 0.1, ortho: true });
MepDraw.endGripDrag(0.1);
assert(pipe.points[0].y === 3000 && pipe.points[1].x === 7000 && pipe.points[1].y === 3000 && pipe.points[2].x === 7000,
  `拖曳轉角後應維持正交：${JSON.stringify(pipe.points)}`);

// 1b. 拖曳中間垂直段中點 (index 1: (7000,3000)-(7000,6000)) 向右移 1000mm → x=8000
const gMid = MepDraw.hitGrip(pipe, 7000, 4500, 0.1);
assert(gMid && gMid.kind === 'midpoint' && gMid.index === 1, '應命中中段夾點');
MepDraw.startGripDrag(pipe, gMid, { ctrlKey: false });
MepDraw.moveGripDrag(8000, 4500, { ctrlKey: false }, { zoom: 0.1, ortho: true });
MepDraw.endGripDrag(0.1);
assert(pipe.points[1].x === 8000 && pipe.points[2].x === 8000,
  `拖曳中段應平移兩端點至 x=8000：${JSON.stringify(pipe.points)}`);

// 2. Ctrl + 拖曳中點 → 節點數 4 → 5；刪除該節點 → 回到 4
const gMidIns = MepDraw.hitGrip(pipe, 5000, 3000, 0.1);
assert(gMidIns && gMidIns.kind === 'midpoint', '應命中第一段中點');
MepDraw.startGripDrag(pipe, gMidIns, { ctrlKey: true });
MepDraw.moveGripDrag(5000, 3500, { ctrlKey: true }, { zoom: 0.1, ortho: false });
MepDraw.endGripDrag(0.1);
assert(pipe.points.length === 5, `Ctrl 拖曳後應為 5 點，實際 ${pipe.points.length}`);
App.deleteMepVertex(pipe.id, 1);
assert(pipe.points.length === 4, `刪除節點後應為 4 點，實際 ${pipe.points.length}`);

// 3. 從端點繼續畫 → 仍然是同一個物件 id
const origId = pipe.id;
App.continueMepEndpoint(pipe.id, pipe.points.length - 1);
MepDraw.handleClick('pipe', 9000, 9000, { altKey: false }, { zoom: 0.1, ortho: true }, { zoom: 0.1, onCommitted: () => {} });
MepDraw.handleDblClick({ zoom: 0.1, onCommitted: () => {} });
assert(state.objects.filter(o => o.type === 'pipe').length === 1 && pipe.id === origId && pipe.points.length === 5,
  '端點續畫應維持同一物件 id 並增加節點');
App.setTool(null);

// 4. 拆成兩條後再合併 → 回到原本節點數
const beforeSplitPts = pipe.points.map(p => ({ ...p }));
const splitObj = App.splitMepVertex(pipe.id, 2);
assert(!!splitObj && state.objects.filter(o => o.type === 'pipe').length === 2, '應拆成兩條管線');
selectObjects([pipe.id, splitObj.id]);
const merged = App.mergeSelectedMep();
assert(!!merged && state.objects.filter(o => o.type === 'pipe').length === 1 && merged.points.length === beforeSplitPts.length,
  `合併後應回到原本 ${beforeSplitPts.length} 個節點，實際 ${merged?.points?.length}`);

// 5. 移動 CDU → 接到 CDU 的管線最後一段仍保持水平或垂直
const cdu = createObject('cdu', 15000, 5000, { label: 'CDU-ORTHO' });
state.objects.push(cdu);
const sConn = objConnectors(cdu).find(c => c.type === 'mep-chw-s');
const pCdu = createObject('pipe', sConn.x, sConn.y + 3000, {
  label: 'P-CDU',
  points: [
    { x: sConn.x - 2000, y: sConn.y + 2000 },
    { x: sConn.x, y: sConn.y + 2000 },
    { x: sConn.x, y: sConn.y },
  ],
});
attachPipeEnds(pCdu, 60);
state.objects.push(pCdu);
selectObject(cdu.id);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
await sleep(80);
App.redraw();
const lastSegDx = Math.abs(pCdu.points[2].x - pCdu.points[1].x);
assert(lastSegDx < 1, `CDU 移動後最後一段應維持垂直，實際 dx=${lastSegDx}`);

// 6. 鎖定的線不可顯示／拖曳夾點
pipe.locked = true;
assert(MepDraw.hitGrip(pipe, pipe.points[0].x, pipe.points[0].y, 0.1) === null, '鎖定物件不應命中夾點');
pipe.locked = false;

// 7. Ctrl+Z 還原測試（先還原 CDU 微調，再還原合併）
const lenBeforeUndo = merged.points.length;
History.undo(); // 還原 nudge（回到合併後、pCdu 之後）
History.undo(); // 還原合併（回到 split 後的 2 條管線快照）
assert(state.objects.filter(o => o.type === 'pipe').length === 2, 'Undo 應還原合併為 2 條管線');

selectObject(state.objects.find(o => o.type === 'pipe')?.id);
App.redraw();

window.__probe = {
  ok: true,
  lastSegDx,
  lenBeforeUndo,
  pipesCountAfterUndo: state.objects.filter(o => o.type === 'pipe').length,
};
