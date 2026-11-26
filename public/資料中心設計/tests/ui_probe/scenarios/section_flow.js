// 剖面驗證（V1.2 Phase 5）：貨櫃＋機櫃＋CDU＋平行管＋穿越管＋旋轉 90° 設備＋疊放貨櫃
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = {}; const fail = [];
const check = (n, c) => { R[n] = !!c; if (!c) fail.push(n); };
document.getElementById('dc-length').value = 30; document.getElementById('dc-width').value = 20;
SceneSelector.start(); await sleep(300);
const add = (t, x, y, o) => { const ob = createObject(t, x, y, o || {}); state.objects.push(ob); return ob; };
const ctn = add('container40', 15000, 10000, { label: 'CTN-40' });
for (let i = 0; i < 8; i++) add('rack', 10200 + i * 650, 9600, { cooling: 'liquid', kw: 80, label: 'R-0' + (i + 1) });
add('cdu', 18500, 10300, { label: 'CDU-01', rot: 90 });           // 旋轉 90°
add('crac', 20200, 9800, { label: 'CRAH-01' });
add('container20', 15000, 10000 + 3000, { label: 'CTN-UP', elevation: 0 });
const top = add('container20', 6000, 4000, { label: 'CTN-疊', elevation: 2600 }); // 疊放（另一處）
const mk = (pts, type, dia, elev, label) => { const p = { ...createObject('pipe', 0, 0, {}), points: pts, pipeType: type, diamMm: dia, elevation: elev, label }; state.objects.push(p); return p; };
mk([{ x: 9500, y: 10500 }, { x: 20500, y: 10500 }], 'chws', 150, 2300, 'CHWS 幹管');   // 平行，在看深內
mk([{ x: 9500, y: 10700 }, { x: 20500, y: 10700 }], 'chwr', 150, 2050, 'CHWR 幹管');
mk([{ x: 14000, y: 6000 }, { x: 14000, y: 14000 }], 'cable', 300, 2700, '橋架');      // 穿越剖線
App.fitScene(); App.redraw();

__step('create');
Section.createForObject(ctn.id);
check('twoSections', state.sections.length === 2);
const A = Section.getActive();
check('activeIsLong', A.desc.includes('長向'));
const d = Section._collect(A);
check('racksCut', d.cut.filter(i => i.o.type === 'rack').length === 8);
const cutRack = d.cut.find(i => i.o.type === 'rack');
check('containerRackFlush', cutRack && Math.round(cutRack.z0) === 60); // 設備底座齊平貨櫃內地板（+60mm）
const hacInside = add('hot_contain', 12000, 10000, { label: 'HAC-01' });
check('hacInsideContainerHeight', hacInside && hacInside.h === 2470); // 貨櫃內 HAC 貼齊貨櫃天花板
const hacRoom = add('hot_contain', 2000, 2000, { label: 'HAC-ROOM' });
check('hacRoomHeight', hacRoom && hacRoom.h === 3000); // 機房 HAC 貼齊樓層天花板淨高
check('cduCut', d.cut.some(i => i.o.type === 'cdu'));
const cdu = d.cut.find(i => i.o.type === 'cdu');
check('cduWidthRotated', cdu && Math.abs((cdu.t1 - cdu.t0) - 1100) < 2); // 旋轉 90° 後沿剖線寬度＝深度 1100
check('containerShellCut', d.cut.some(i => i.o.id === ctn.id));
check('parallelPipeBeyond', d.pipesBeyond.some(p => p.o.pipeType === 'chws'));
check('crossPipeCut', d.pipesCut.some(p => p.o.pipeType === 'cable'));
R.counts = { cut: d.cut.length, beyond: d.beyond.length, pipesCut: d.pipesCut.length, pipesBeyond: d.pipesBeyond.length };

__step('flip/depth');
Section.flip();
const d2 = Section._collect(Section.getActive());
check('flipHidesFarPipe', !d2.pipesBeyond.some(p => p.o.pipeType === 'chws'));
Section.flip();
Section.setViewDepth(0);
check('depth0NoBeyond', Section._collect(Section.getActive()).pipesBeyond.length === 0);
Section.setViewDepth(1600);
History.undo(); // 回到 0
check('undoDepth', Section.getActive().viewDepthMm === 0);
History.redo();

__step('stacked');
const sx = Section.addFromLine({ x: 0, y: 4000 }, { x: 30000, y: 4000 }, { desc: '疊放' });
const d3 = Section._collect(sx);
const st = d3.cut.find(i => i.o.id === top.id);
check('stackedElevation', st && Math.round(st.z0) === 2600);

__step('save');
const pid = ProjectManager.getCurrentMeta().id;
const nSec = state.sections.length, depth0 = state.sections[0].viewDepthMm;
ProjectManager.markDirty(); await sleep(1800);
const pn = ProjectManager.newProject({ scene: 'datacenter', lengthM: 30, widthM: 20 }); await sleep(60);
document.querySelector('.dlg-overlay [data-id="discard"]')?.click(); await pn; await sleep(200);
check('newProjectNoSections', state.sections.length === 0);
await ProjectManager.loadRecentProject(pid); await sleep(300);
check('sectionsReloaded', state.sections.length === nSec && state.sections[0].viewDepthMm === depth0);
R.sectionsSaved = state.sections.length;
Section.setActive(state.sections[0].id);
App.switchTab('t2'); await sleep(500);

__step('measure');
check('measureInitiallyInactive', !Section.isMeasureActive());
Section.toggleMeasure(true);
check('measureActivated', Section.isMeasureActive());
const btnMeasure = document.getElementById('sec-btn-measure');
check('measureBtnActive', btnMeasure && btnMeasure.classList.contains('active'));

// 測試模擬量測（由 t=1000, z=0 至 t=3000, z=2400）
const cv = document.getElementById('c_sec');
const r = cv.getBoundingClientRect();
// 觸發建立第一條量測線
cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + 150, clientY: r.top + 200, button: 0, bubbles: true }));
cv.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 350, clientY: r.top + 200, bubbles: true }));
cv.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + 350, clientY: r.top + 200, button: 0, bubbles: true }));
check('firstMeasureAdded', Section.getMeasures().length === 1);

// 觸發建立第二條量測線（驗證多點同時保留）
cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + 180, clientY: r.top + 150, button: 0, bubbles: true }));
cv.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 180, clientY: r.top + 280, bubbles: true }));
cv.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + 180, clientY: r.top + 280, button: 0, bubbles: true }));
check('multiMeasuresKept', Section.getMeasures().length === 2);

// 測試工具列「清除標註」按鈕
const btnClear = document.getElementById('sec-btn-clear-measures');
check('clearBtnExists', !!btnClear);
btnClear?.click();
check('measuresClearedViaBtn', Section.getMeasures().length === 0);

// 測試快速鍵 M 與 ESC
window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
check('keyMTogglesOff', !Section.isMeasureActive());
window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true }));
check('keyMTogglesOn', Section.isMeasureActive());
window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
check('keyEscExits', !Section.isMeasureActive());

// 保留一條範例量測線供截圖檢視
Section.toggleMeasure(true);
cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + 220, clientY: r.top + 180, button: 0, bubbles: true }));
cv.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + 480, clientY: r.top + 260, bubbles: true }));
cv.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + 480, clientY: r.top + 260, button: 0, bubbles: true }));
await sleep(100);

__step('underlay');
App.switchTab('t1'); await sleep(100);
App.addFloor(); // 新增 2F
App.setCurrentFloor(1); // 切到 2F
check('underlayInitiallyOn', state.underlay !== false);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', bubbles: true }));
check('keyUTogglesUnderlayOff', state.underlay === false);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', bubbles: true }));
check('keyUTogglesUnderlayOn', state.underlay !== false);
await sleep(100);

R.errors = window.__errors || [];
R.FAILED = fail;
window.__probe = R;
