// 鎖定規則驗證（V1.2 Phase 2）：每條會改變幾何的路徑對鎖定物件都不生效
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clickDlg = async sel => { await sleep(50); document.querySelector('.dlg-overlay ' + sel).click(); };
const R = {}; const fail = [];
const check = (name, cond) => { R[name] = !!cond; if (!cond) fail.push(name); };
document.getElementById('dc-length').value = 30; document.getElementById('dc-width').value = 20;
SceneSelector.start(); await sleep(300);
const add = (t, x, y, o) => { const ob = createObject(t, x, y, o || {}); state.objects.push(ob); return ob; };
const ctn = add('container40', 15000, 10000, { label: 'CTN' });
const r1 = add('rack', 11000, 9500, { label: 'R1' });
const r2 = add('rack', 12000, 9500, { label: 'R2' });
const r3 = add('rack', 3000, 3000, { label: 'R3' });
App.fitScene(); App.redraw();
const snap = o => JSON.stringify([o.x, o.y, o.w, o.d, o.rot || 0]);

__step('lock');
selectObject(r1.id); App.toggleLockSelected();
check('locked', r1.locked === true);
const s1 = snap(r1);
App.updateProp(r1.id, 'w', 900); check('propGeomBlocked', snap(r1) === s1);
App.updateProp(r1.id, 'label', 'R1-new'); check('propLabelAllowed', r1.label === 'R1-new');
check('panelNote', !!document.querySelector('#panel-content .lock-note'));
check('panelInputsDisabled', document.querySelectorAll('#panel-content .prop-locked').length > 0);
App.rotateSelected(); check('rotateBlocked', snap(r1) === s1);
App.deleteSelected(); check('deleteBlocked', !!findObject(r1.id));
App.mirrorSelected('h'); check('mirrorBlocked', snap(r1) === s1);

__step('batch');
selectObjects([r1.id, r2.id]);
App.updatePropBatch([r1.id, r2.id], 'w', 800);
check('batchSkipsLocked', r1.w === 600 && r2.w === 800);
const s2 = snap(r2);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
check('nudgeBlockedWhole', snap(r1) === s1 && snap(r2) === s2);
check('hintShown', !document.getElementById('status-lock').classList.contains('hidden'));

__step('container drag');
const cv = document.getElementById('canvas-2d'); const rect = cv.getBoundingClientRect();
const dragFrom = (o, dx) => {
  const p = App.worldToScreen(o.x, o.y + 300); // 貨櫃靠下方，避開機櫃
  const ev = (type, x) => cv.dispatchEvent(new MouseEvent(type, { clientX: rect.left + x, clientY: rect.top + p.y, button: 0, bubbles: true }));
  ev('mousedown', p.x); ev('mousemove', p.x + dx / 2); ev('mousemove', p.x + dx); ev('mouseup', p.x + dx);
};
clearSelection();
const c0 = snap(ctn);
dragFrom(ctn, 120);
check('containerWithLockedBlocked', snap(ctn) === c0 && snap(r1) === s1);
selectObject(r1.id); App.toggleLockSelected(); // 解鎖後應可整組移動
clearSelection();
dragFrom(ctn, 120);
check('containerMovesWhenUnlocked', snap(ctn) !== c0 && r1.x !== 11000 && r2.x !== 12000);
selectObject(r1.id); App.toggleLockSelected(); // 再鎖回去

__step('clearAll');
const pc = App.clearAll(); await clickDlg('.dlg-btn--danger'); await pc;
check('clearAllKeepsLocked', state.objects.length === 1 && state.objects[0].id === r1.id);

__step('layer lock');
const r4 = add('rack', 5000, 5000, { label: 'R4' });
App.toggleLayerLocked('it');
check('layerLockCounts', isObjectLocked(r4));
const s4 = snap(r4); App.updateProp(r4.id, 'x', 9999); check('layerLockBlocksProp', snap(r4) === s4);

__step('commands');
clearSelection(); App.selectLocked(); check('selectLocked', getSelectedIds().length === 2);
App.unlockAll(); check('unlockAll', !r1.locked && !isObjectLocked(r4));
selectObject(r4.id); App.lockSameType(); check('lockSameType', r1.locked && r4.locked);
History.undo(); check('undoLockSameType', !findObject(r1.id).locked && !findObject(r4.id).locked); // undo 會換成新物件，要重新 find

R.errors = window.__errors || [];
R.FAILED = fail;
window.__probe = R;
