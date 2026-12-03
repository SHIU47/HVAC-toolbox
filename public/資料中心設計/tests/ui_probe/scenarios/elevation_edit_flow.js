// V1.8 Phase 2 驗收：單點/單段改高程、上移300mm+附件同步、橋架對齊管頂+間距、視圖高程範圍過濾、管線移動帶動閥件、Undo
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

// 1. 單點改 z -> 只有那一點改變；整段改高程 -> 前後形成升降
const pipe = createObject('pipe', 2000, 4000, {
  label: 'P-1', pipeType: 'chws', diamMm: 200, elevation: 2600,
  points: [{ x: 2000, y: 4000, z: 2600 }, { x: 6000, y: 4000, z: 2600 }, { x: 10000, y: 4000, z: 2600 }, { x: 14000, y: 4000, z: 2600 }],
});
state.objects.push(pipe);
ElevEdit.setNodeOrSegmentElev(pipe, 'vertex', 1, 3100, true);
assert(pipe.points[0].z === 2600 && pipe.points[1].z === 3100 && pipe.points[2].z === 2600,
  `單點改 z 應只改一點：${JSON.stringify(pipe.points)}`);
History.undo();
assert(findObject(pipe.id).points[1].z === 2600, '單點改 z 應可 Undo');

const pCur = findObject(pipe.id);
ElevEdit.setNodeOrSegmentElev(pCur, 'midpoint', 1, 3200, true);
assert(pCur.points[0].z === 2600 && pCur.points[1].z === 3200 && pCur.points[2].z === 3200 && pCur.points[3].z === 2600,
  `整段改高程應形成前後升降：${JSON.stringify(pCur.points)}`);

// 2. 放置閥件並綁定 hostId/hostT，上移 300mm -> 線與閥件同時上移 300mm
const cnv = document.querySelector('#canvas-wrap canvas, canvas');
const rect = cnv.getBoundingClientRect();
const sPt = App.worldToScreen(8000, 4000);
App.setTool('valve');
cnv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + sPt.x, clientY: rect.top + sPt.y, button: 0, bubbles: true }));
await sleep(80);
const valve = state.objects.find(o => o.type === 'valve');
assert(valve && valve.hostId === String(pCur.id) && valve.elevation === 3200, `閥件應綁定 hostId 並位於 3200mm，實際=${valve?.elevation}`);

ElevEdit.shiftLinesElevation([pCur], 300);
assert(pCur.points[1].z === 3500 && valve.elevation === 3500, `上移 300mm 後線與閥件應皆為 3500mm，實際=${valve.elevation}`);
History.undo();
const vAfterUndo = findObject(valve.id);
assert(findObject(pCur.id).points[1].z === 3200 && vAfterUndo.elevation === 3200, 'Undo 應同時還原線與附件高程');

// 3. 橋架對齊管線管頂 + 300mm 間距：管線中心 2800, 半徑 100 (管頂 2900) -> 橋架底面應為 3200
const refPipe = createObject('pipe', 2000, 9000, { label: 'P-REF', pipeType: 'chws', diamMm: 200, elevation: 2800, points: [{ x: 2000, y: 9000, z: 2800 }, { x: 10000, y: 9000, z: 2800 }] });
const tray = createObject('cable_tray', 2000, 10000, { label: 'CT-1', widthMm: 600, h: 100, elevation: 2600, points: [{ x: 2000, y: 10000, z: 2600 }, { x: 10000, y: 10000, z: 2600 }] });
state.objects.push(refPipe, tray);
ElevEdit.alignLinesElevationTo([tray], refPipe, { mode: 'above', gapMm: 300 });
assert(tray.points[0].z === 3200 && tray.elevation === 3200, `橋架對齊管頂+300應為 3200mm，實際=${tray.points[0].z}`);

// 4. 視圖高程範圍設為 2.5~3.0 m -> 3.2m 的橋架應在範圍外且點擊不到
ElevEdit.setViewState({ viewRangeEnabled: true, viewRangeMinMm: 2500, viewRangeMaxMm: 3000, colorByElev: true });
App.redraw();
await sleep(100);
assert(ElevEdit.isInViewRange(refPipe) === true, '2.8m 管線應在 2.5~3.0m 視圖範圍內');
assert(ElevEdit.isInViewRange(tray) === false, '3.2m 橋架應在 2.5~3.0m 視圖範圍外');
selectObject(null);
const sTray = App.worldToScreen(6000, 10000);
cnv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + sTray.x, clientY: rect.top + sTray.y, button: 0, bubbles: true }));
await sleep(60);
assert(App.getState().selectedIds.length === 0, '視圖範圍外的橋架不應被點選到');

ElevEdit.setViewState({ viewRangeEnabled: false });
selectObject(pCur.id);
App.fitScene();
App.redraw();
await sleep(150);

window.__probe = {
  ok: true,
  trayAlignedZ: tray.points[0].z,
  valveHostId: vAfterUndo.hostId,
};
