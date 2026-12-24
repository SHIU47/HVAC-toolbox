// V1.8 Phase 3 驗收：3D 選取與垂直高程調整（同步 2D/剖面/衝突/Undo）與管線交叉上翻／下翻避讓
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

// 1. 建立兩條在同高程 2400mm 交叉的管線，確認最初有碰撞
const pipeA = createObject('pipe', 4000, 11000, {
  label: 'CHWS-1', pipeType: 'chws', diamMm: 200, elevation: 2400,
  points: [{ x: 4000, y: 11000, z: 2400 }, { x: 14000, y: 11000, z: 2400 }],
});
const pipeB = createObject('pipe', 9000, 7000, {
  label: 'CHWR-1', pipeType: 'chwr', diamMm: 200, elevation: 2400,
  points: [{ x: 9000, y: 7000, z: 2400 }, { x: 9000, y: 15000, z: 2400 }],
});
state.objects.push(pipeA, pipeB);
App.redraw();
await sleep(80);

const clashesBefore = Validation.check(state.objects, state.site).warnings.filter(w => w.code === 'pipe-clash');
assert(clashesBefore.length >= 1, `同高程交叉管線應偵測到碰撞，實際=${clashesBefore.length}`);
Section.createAxis('x');

// 2. 切換至 3D 檢視，選取 pipeA 並上移 +400mm
App.switchTab('t3');
await sleep(250);
const selOk = Render3D.selectForElev(pipeA.id, 0, 'line');
assert(selOk === true, '3D selectForElev 應回傳 true');
await sleep(60);
const hudEl = document.getElementById('three-elev-hud');
assert(hudEl && hudEl.style.display !== 'none', '3D 浮動高程調整面板應顯示');

Render3D.adjustSelectedElev(400);
await sleep(100);
assert(pipeA.points[0].z === 2800 && pipeA.points[1].z === 2800,
  `3D 上移 400mm 後應為 2800mm，實際=${JSON.stringify(pipeA.points)}`);

// 確認剖面收集也同步為 2800mm
const secData = Section._collect(Section.getActive());
const pipeInSec = [...secData.pipesCut, ...secData.pipesBeyond].find(p => p.o.id === pipeA.id);
assert(pipeInSec && Math.round(pipeInSec.zc) === 2800, `剖面收集結果應同步為 2800mm，實際=${pipeInSec?.zc}`);

const clashesAfter3D = Validation.check(state.objects, state.site).warnings.filter(w => w.code === 'pipe-clash');
assert(clashesAfter3D.length === 0, `拉開 400mm 後應無碰撞，實際=${clashesAfter3D.length}`);

// Undo 應回復 2400mm
History.undo();
await sleep(80);
const pipeAAfterUndo = findObject(pipeA.id);
assert(pipeAAfterUndo.points[0].z === 2400, `Undo 後應回復 2400mm，實際=${pipeAAfterUndo.points[0].z}`);

// 3. 執行管線交叉上翻避讓（⊓ 型）
const cross = ElevEdit.findCrossing(pipeAAfterUndo, findObject(pipeB.id));
assert(cross !== null, '應偵測到兩條管線平面交叉');
const okOffset = ElevEdit.applyCrossoverOffset(pipeAAfterUndo, findObject(pipeB.id), {
  dir: 'up', clearanceMm: 200, slopeRunMm: 300, pushSnap: true,
});
assert(okOffset === true, 'applyCrossoverOffset 應成功回傳 true');
assert(pipeAAfterUndo.points.length === 6,
  `上翻避讓應插入 4 個轉折點共 6 點，實際=${pipeAAfterUndo.points.length}`);

const clashesAfterOffset = Validation.check(state.objects, state.site).warnings.filter(w => w.code === 'pipe-clash');
assert(clashesAfterOffset.length === 0, `上翻避讓後應無碰撞，實際=${clashesAfterOffset.length}`);

// 4. 驗證 3D 調整相接管線（含不同管徑）高程與左右平移時自動延伸立管、彎頭與大小頭不中斷
const pLeft = createObject('pipe', 2000, 4000, {
  label: 'P-L', pipeType: 'chws', diamMm: 150, elevation: 2400,
  points: [{ x: 2000, y: 4000, z: 2400 }, { x: 6000, y: 4000, z: 2400 }],
});
const pMid = createObject('pipe', 6000, 4000, {
  label: 'P-M', pipeType: 'chws', diamMm: 250, elevation: 2400,
  points: [{ x: 6000, y: 4000, z: 2400 }, { x: 10000, y: 4000, z: 2400 }],
});
const pRight = createObject('pipe', 10000, 4000, {
  label: 'P-R', pipeType: 'chws', diamMm: 150, elevation: 2400,
  points: [{ x: 10000, y: 4000, z: 2400 }, { x: 14000, y: 4000, z: 2400 }],
});
state.objects.push(pLeft, pMid, pRight);
Render3D.build();
Render3D.selectForElev(pMid.id, 0, 'line');
Render3D.adjustSelectedElev(500);
assert(pMid.points.length === 4 && pMid.points[0].z === 2400 && pMid.points[1].z === 2900 && pMid.points[2].z === 2900 && pMid.points[3].z === 2400,
  `3D 上移相接中段管應自動延伸垂直立管接回鄰管，實際=${JSON.stringify(pMid.points)}`);
Render3D.adjustSelectedElev(200);
assert(pMid.points.length === 4 && pMid.points[1].z === 3100 && pMid.points[0].z === 2400,
  `再次上移應拉伸立管而非重複插點，實際=${JSON.stringify(pMid.points)}`);

// 水平 Y 平移 +600mm，應維持頭尾錨點連接鄰管
Render3D.adjustSelectedXY(0, 600);
assert(pMid.points[0].x === 6000 && pMid.points[0].y === 4000 && pMid.points[1].y === 4600,
  `水平平移後頭尾應維持連接鄰管、中段平移 600mm，實際=${JSON.stringify(pMid.points)}`);

// 5. 驗證橋架與風管在 3D 垂直拉高與水平平移後維持彎頭連接不跑掉
const tL = createObject('cable_tray', 2000, 15000, {
  label: 'T-L', traySystem: 'power', widthMm: 600, h: 100, elevation: 2600,
  points: [{ x: 2000, y: 15000, z: 2600 }, { x: 6000, y: 15000, z: 2600 }],
});
const tM = createObject('cable_tray', 6000, 15000, {
  label: 'T-M', traySystem: 'power', widthMm: 600, h: 100, elevation: 2600,
  points: [{ x: 6000, y: 15000, z: 2600 }, { x: 10000, y: 15000, z: 2600 }],
});
const tR = createObject('cable_tray', 10000, 15000, {
  label: 'T-R', traySystem: 'power', widthMm: 600, h: 100, elevation: 2600,
  points: [{ x: 10000, y: 15000, z: 2600 }, { x: 14000, y: 15000, z: 2600 }],
});
const dL = createObject('duct', 2000, 17500, {
  label: 'D-L', ductSystem: 'supply', widthMm: 800, h: 400, elevation: 2700,
  points: [{ x: 2000, y: 17500, z: 2700 }, { x: 6000, y: 17500, z: 2700 }],
});
const dM = createObject('duct', 6000, 17500, {
  label: 'D-M', ductSystem: 'supply', widthMm: 800, h: 400, elevation: 2700,
  points: [{ x: 6000, y: 17500, z: 2700 }, { x: 10000, y: 17500, z: 2700 }],
});
const dR = createObject('duct', 10000, 17500, {
  label: 'D-R', ductSystem: 'supply', widthMm: 800, h: 400, elevation: 2700,
  points: [{ x: 10000, y: 17500, z: 2700 }, { x: 14000, y: 17500, z: 2700 }],
});
state.objects.push(tL, tM, tR, dL, dM, dR);
Render3D.build();
Render3D.selectForElev(tM.id, 0, 'line');
Render3D.adjustSelectedElev(600);
assert(tM.points.length === 4 && tM.points[0].z === 2600 && tM.points[1].z === 3200,
  `橋架拉高應維持頭尾連接，實際=${JSON.stringify(tM.points)}`);
Render3D.selectForElev(dM.id, 0, 'line');
Render3D.adjustSelectedElev(600);
assert(dM.points.length === 4 && dM.points[0].z === 2700 && dM.points[1].z === 3300,
  `風管拉高應維持頭尾連接，實際=${JSON.stringify(dM.points)}`);

// 重建 3D 並聚焦風管／橋架垂直轉折以便截圖檢視
Render3D.build();
Render3D.focusObjects([dM.id, tM.id]);
Render3D.selectForElev(dM.id, 1, 'segment');
await sleep(300);

window.__probe = {
  passed: true,
  clashesBefore: clashesBefore.length,
  clashesAfter3D: clashesAfter3D.length,
  clashesAfterOffset: clashesAfterOffset.length,
  offsetPoints: findObject(pipeA.id).points.length,
  midPoints: pMid.points.length,
  maxZ: Math.max(...findObject(pipeA.id).points.map(p => p.z)),
};
