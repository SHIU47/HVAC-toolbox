// V1.8 Phase 1 驗收：每種有「離地高程」的物件，用屬性面板改 +1000 mm 後，3D 底面要上移 1.00 m
// （pipe／cable_tray／busway／duct 的節點有 z，2026-12-02 實測不會動；不產生 3D 的類型略過）
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 40; document.getElementById('dc-width').value = 30;
SceneSelector.start(); await sleep(300);
const types = Object.keys(OBJ_TYPES).filter(t => (OBJ_TYPES[t].props || []).some(p => p.key === 'elevation'));
const LINE = new Set(['pipe', 'cable_tray', 'busway', 'duct']);
const made = [];
types.forEach((t, i) => {
  const x = 3000 + (i % 8) * 4500, y = 4000 + Math.floor(i / 8) * 5000;
  let o;
  if (LINE.has(t)) {
    o = createObject(t, x, y);
    o.points = [{ x, y, z: 2600 }, { x: x + 3000, y, z: 2600 }];
    o.elevation = 2600;
  } else o = createObject(t, x, y);
  state.objects.push(o); made.push(o);
});
const minY = () => {
  const sc = Render3D.getScene(); const r = {};
  const box = new THREE.Box3();
  sc.traverse(n => {
    if (!(n.isMesh || n.isInstancedMesh)) return;
    let p = n, id = null; while (p && !id) { id = p.userData && p.userData.objId; p = p.parent; }
    if (!id) return;
    box.setFromObject(n); if (!isFinite(box.min.y)) return;
    r[id] = Math.min(r[id] ?? 1e9, box.min.y);
  });
  return r;
};
App.switchTab('t3'); await sleep(1500);
const before = minY();
App.switchTab('t2'); await sleep(200);
made.forEach(o => { App.updateProp ? App.updateProp(o.id, 'elevation', (o.elevation || 0) + 1000) : (o.elevation = (o.elevation || 0) + 1000); });
App.switchTab('t3'); await sleep(1500);
const after = minY();
const bad = made.filter(o => before[o.id] != null && Math.abs((after[o.id] - before[o.id]) - 1) > 0.01).map(o => o.type);
if (bad.length) throw new Error("改離地高程後 3D 沒有上移 1.00 m：" + bad.join("、"));
window.__probe = { hasUpdateProp: !!App.updateProp, rows: made.map(o => `${o.type}: ${before[o.id] == null ? '無3D' : (after[o.id] - before[o.id]).toFixed(2) + ' m'}`) };
await sleep(200); window.__done = true;
