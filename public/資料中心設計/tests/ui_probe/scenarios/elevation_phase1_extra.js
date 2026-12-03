// V1.8 Phase 1 驗收補充：升降保留相對高差、面板區間提示、閥件吸附在升降後段、批次改高程單次 Undo
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(250);

// 1. 有升降的管線 (z = 2600, 2600, 3200) 改 elevation +500 -> 3100, 3100, 3700
const pRiser = createObject('pipe', 2000, 4000, {
  label: 'P-RISER', pipeType: 'chws', diamMm: 150, elevation: 2600,
  points: [{ x: 2000, y: 4000, z: 2600 }, { x: 6000, y: 4000, z: 2600 }, { x: 10000, y: 4000, z: 3200 }],
});
state.objects.push(pRiser);
selectObject(pRiser.id);
App.updateProp(pRiser.id, 'elevation', 3100);
assert(pRiser.points[0].z === 3100 && pRiser.points[1].z === 3100 && pRiser.points[2].z === 3700,
  `升降管線應保留高差：${JSON.stringify(pRiser.points)}`);
const propHtml = document.getElementById('panel-content')?.innerHTML || '';
assert(propHtml.includes('3.10～3.70 m，有升降'), `面板應顯示升降區間提示，實際=${propHtml}`);

// 2. 閥件吸附在升降後那一段 (x=8000, y=4000 屬於 segIdx 1, u=0.5 -> 3100..3700 中點=3400；靠末端 x=10000 -> 3700)
const pFlatHigh = createObject('pipe', 2000, 8000, {
  label: 'P-STEP', pipeType: 'chws', diamMm: 150, elevation: 2600,
  points: [{ x: 2000, y: 8000, z: 2600 }, { x: 5000, y: 8000, z: 2600 }, { x: 5000, y: 12000, z: 3700 }, { x: 10000, y: 12000, z: 3700 }],
});
state.objects.push(pFlatHigh);
const cnv = document.querySelector('#canvas-wrap canvas, canvas');
const rect = cnv.getBoundingClientRect();
const sPt = App.worldToScreen(8000, 12000);
App.setTool('valve');
cnv.dispatchEvent(new MouseEvent('mousedown', { clientX: rect.left + sPt.x, clientY: rect.top + sPt.y, button: 0, bubbles: true }));
await sleep(80);
const valve = state.objects.find(o => o.type === 'valve');
assert(valve && valve.elevation === 3700, `閥件應吸附到升降後高程 3700，實際=${valve?.elevation}`);

// 3. 多選 3 條管線批次改高程 -> 3 條都移動，按一次 Ctrl+Z (History.undo) 全部還原
const pA = createObject('pipe', 2000, 15000, { elevation: 2400, points: [{ x: 2000, y: 15000, z: 2400 }, { x: 6000, y: 15000, z: 2400 }] });
const pB = createObject('pipe', 2000, 16000, { elevation: 2500, points: [{ x: 2000, y: 16000, z: 2500 }, { x: 6000, y: 16000, z: 2500 }] });
const pC = createObject('pipe', 2000, 17000, { elevation: 2600, points: [{ x: 2000, y: 17000, z: 2600 }, { x: 6000, y: 17000, z: 2600 }] });
state.objects.push(pA, pB, pC);
App.updatePropBatch([pA.id, pB.id, pC.id], 'elevation', 3500);
assert(pA.points[0].z === 3500 && pB.points[0].z === 3500 && pC.points[0].z === 3500, '批次改高程後 3 條應皆為 3500');
History.undo();
const pA2 = findObject(pA.id), pB2 = findObject(pB.id), pC2 = findObject(pC.id);
assert(pA2.points[0].z === 2400 && pB2.points[0].z === 2500 && pC2.points[0].z === 2600, '單次 Undo 應還原 3 條高程');

window.__probe = { ok: true, riserZs: pRiser.points.map(p => p.z), valveElev: valve.elevation };
