// V1.9f：穿牆套管辨識——規則檢核面板、檢查配管、匯出選單與套管清單
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = {}; const fail = [];
const check = (n, c) => { R[n] = !!c; if (!c) fail.push(n); };
document.getElementById('dc-length').value = 30; document.getElementById('dc-width').value = 20;
SceneSelector.start(); await sleep(300);
state.objects = [];
const add = (t, x, y, o) => { const ob = createObject(t, x, y, o || {}); state.objects.push(ob); return ob; };
const mkPipe = (pts, ov) => ({ ...createObject('pipe', 0, 0, {}), points: pts, ...ov });

const wall = add('wall', 15000, 10000, { label: 'WALL-01', w: 200, d: 12000, h: 3000 });
check('wallDefaultPenetrable', wall.penetrable === 'true');
// 貫穿 2 條、順牆 1 條
state.objects.push(mkPipe([{ x: 10000, y: 8000 }, { x: 20000, y: 8000 }], { elevation: 2400, diamMm: 100, label: 'P-THRU-1', pipeType: 'tcs_s' }));
state.objects.push(mkPipe([{ x: 10000, y: 9000 }, { x: 20000, y: 9000 }], { elevation: 2650, diamMm: 100, label: 'P-THRU-2', pipeType: 'tcs_r' }));
state.objects.push(mkPipe([{ x: 15000, y: 11000 }, { x: 15000, y: 14000 }], { elevation: 2400, diamMm: 100, label: 'P-ALONG' }));
App.redraw(); await sleep(150);

const vr = Validation.check(state.objects, App.getScene());
check('validationTwoPenetrations', vr.pipePenetrations.length === 2);
check('validationAlongIsClash', vr.pipeClashes.some(c => c.message.includes('P-ALONG')) && !vr.pipeClashes.some(c => /P-THRU/.test(c.message)));

const cp = App.checkPipingCurrentFloor();
check('checkPipingPenetrations', cp && cp.penetrations.length === 2);
check('checkPipingAlongClash', cp && cp.collisions.some(c => c.aLabel === 'P-ALONG'));

App.showRuleWarnings(); await sleep(150);
const modalText = document.getElementById('warn-modal')?.innerText || '';
check('modalShowsPenetrations', modalText.includes('管線穿牆 2 處'));
R.modalHead = modalText.split('\n').slice(0, 4).join(' | ');
document.getElementById('warn-modal')?.remove();

Export.open(); await sleep(150);
check('exportMenuHasSleeve', (document.getElementById('export-modal')?.innerText || '').includes('穿牆套管清單'));
document.getElementById('export-modal')?.remove();
const list = Export.exportSleeveList();
check('sleeveListTwo', Array.isArray(list) && list.length === 2 && list.every(p => p.wallLabel === 'WALL-01'));

// 牆改成障礙物 → 全部變碰撞
App.updateProp(wall.id, 'penetrable', 'false'); await sleep(100);
const vr2 = Validation.check(state.objects, App.getScene());
check('obstacleNoPenetration', vr2.pipePenetrations.length === 0 && vr2.pipeClashes.filter(c => /P-THRU/.test(c.message)).length === 2);
App.updateProp(wall.id, 'penetrable', 'true'); await sleep(100);

App.showRuleWarnings(); await sleep(200);
R.errors = window.__errors || []; R.FAILED = fail;
window.__probe = R;
