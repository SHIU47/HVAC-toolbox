// V1.3 Phase 5：管線接設備接管點＋含標高碰撞檢查
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = {}; const fail = [];
const check = (n, c) => { R[n] = !!c; if (!c) fail.push(n); };
document.getElementById('dc-length').value = 30; document.getElementById('dc-width').value = 20;
SceneSelector.start(); await sleep(300);
const add = (t, x, y, o) => { const ob = createObject(t, x, y, o || {}); state.objects.push(ob); return ob; };
const mkPipe = (pts, ov) => ({ ...createObject('pipe', 0, 0, {}), points: pts, ...ov });

// ── 1. 接管點連接 ──
const cdu = add('cdu', 5000, 5000, { label: 'CDU-A' });
const sConn = objConnectors(cdu).find(c => c.type === 'mep-chw-s');
const p = mkPipe([{ x: sConn.x + 30, y: sConn.y + 20 }, { x: sConn.x, y: sConn.y + 3000 }], { elevation: 2400, label: 'P-A' });
attachPipeEnds(p, 100);
state.objects.push(p);
check('attachStart', p.startRef && p.startRef.objId === String(cdu.id) && Math.abs(p.points[0].x - sConn.x) < 1);
check('endFree', !p.endRef);
selectObject(cdu.id);
document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
await sleep(80);
const s2 = objConnectors(findObject(cdu.id)).find(c => c.type === 'mep-chw-s');
check('followsMove', Math.abs(findObject(p.id).points[0].x - s2.x) < 1 && Math.abs(s2.x - sConn.x - 100) < 1);
App.rotateSelected(); await sleep(80);
const s3 = objConnectors(findObject(cdu.id)).find(c => c.type === 'mep-chw-s');
check('followsRotate', Math.hypot(findObject(p.id).points[0].x - s3.x, findObject(p.id).points[0].y - s3.y) < 1);
App.detachPipe(p.id);
check('detach', !findObject(p.id).startRef);
History.undo(); await sleep(50);
check('undoDetach', !!findObject(p.id).startRef);

// ── 2. 碰撞檢查 ──
state.objects = [];
const rack = add('rack', 10000, 10000, { label: 'R-1' });               // 0–2000 mm
const c2 = add('cdu', 14000, 10000, { label: 'CDU-B' });
const scene = App.getScene();
const run = () => Validation.check(state.objects, scene).pipeClashes;
state.objects.push(mkPipe([{ x: 8000, y: 10000 }, { x: 12000, y: 10000 }], { elevation: 1000, diamMm: 100, label: 'LOW' }));
check('lowPipeHitsRack', run().some(c => c.message.includes('LOW') && c.message.includes('R-1')));
state.objects.pop();
state.objects.push(mkPipe([{ x: 8000, y: 10000 }, { x: 12000, y: 10000 }], { elevation: 2500, diamMm: 100, label: 'HIGH' }));
check('highPipeClear', !run().some(c => c.message.includes('HIGH')));
state.objects.pop();
const cs = objConnectors(c2).find(c => c.type === 'mep-chw-s');
const linked = mkPipe([{ x: cs.x, y: cs.y }, { x: cs.x, y: cs.y + 3000 }], { elevation: 1000, label: 'LINK' });
attachPipeEnds(linked, 50); state.objects.push(linked);
check('linkedNoClashWithOwnCdu', !run().some(c => c.message.includes('LINK') && c.message.includes('CDU-B')));
state.objects.pop();
state.objects.push(mkPipe([{ x: 2000, y: 3000 }, { x: 6000, y: 3000 }], { label: 'NOELEV' }));
check('noElevReported', run().some(c => c.message.includes('未設離地高度')));
state.objects.pop();
const a = mkPipe([{ x: 2000, y: 15000 }, { x: 6000, y: 15000 }], { elevation: 2500, diamMm: 150, label: 'PA' });
const b = mkPipe([{ x: 4000, y: 13000 }, { x: 4000, y: 17000 }], { elevation: 2550, diamMm: 150, label: 'PB' });
state.objects.push(a, b);
check('crossSameLevel', run().some(c => c.message.includes('PA') && c.message.includes('PB')));
b.elevation = 2900;
check('crossDifferentLevel', !run().some(c => c.message.includes('PA') && c.message.includes('PB')));
b.elevation = 2500; b.points = [{ x: 4000, y: 15000 }, { x: 4000, y: 17000 }]; // 分歧：端點接在 PA 上
check('branchNotClash', !run().some(c => c.message.includes('PA') && c.message.includes('PB')));
R.errors = window.__errors || []; R.FAILED = fail;
window.__probe = R;
