// IFC 完整管路參考層與真實 3D 幾何（V1.5 P2-6）：用 docs/ 的真實 Revit 樣本（不進 git，沒有就略過）
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(300);

const sample = 'file:///C:/Users/30468/Desktop/%E8%B3%87%E6%96%99%E4%B8%AD%E5%BF%83%E8%A8%AD%E8%A8%88/docs/' +
  encodeURIComponent('AMD Helios 5MW CDC-11-26（BESS+水冷背門）.ifc');
let text = '';
try { text = await (await fetch(sample)).text(); } catch (_) { /* 沒有樣本 */ }

if (!text) {
  window.__probe = { skipped: '找不到 docs/ 樣本' };
} else {
  const parsed = IfcImport.parseIfc(text);
  // 模擬實際匯入流程（含保存 rawIfcText 觸發 web-ifc）
  IfcImport.loadIfcText(text, 'AMD Helios 5MW CDC.ifc', false);
  await sleep(150);
  document.getElementById('ifc-import-modal')?.querySelector('.ifcm-go')?.click();
  await sleep(300);
  document.getElementById('ifc-summary-modal')?.querySelector('.ifcs-ok')?.click();
  const count = state.objects.length;

  // 等待 web-ifc 背景抽取 3D BIM 幾何（最多 8 秒）
  for (let i = 0; i < 40; i++) {
    if (IfcImport.hasWebIfc3D && IfcImport.hasWebIfc3D()) break;
    await sleep(200);
  }
  const hasWebIfc = !!(IfcImport.hasWebIfc3D && IfcImport.hasWebIfc3D());
  const sum = IfcImport.getLastSummary();
  const meshCount = state.objects.filter(o => IfcImport.hasMesh3D(o.id)).length;

  // 切換到 3D 視圖檢視 web-ifc 精準 BIM 模型
  App.switchTab('t3');
  await sleep(1200);

  window.__probe = {
    importedCount: count,
    hasWebIfc,
    pipeSegments: parsed.pipeSegments ? parsed.pipeSegments.length : 0,
    meshCount,
    pipeSysCount: sum?.pipeLengthBySystem?.length || 0,
    topPipeSys: sum?.pipeLengthBySystem?.slice(0, 5) || [],
  };
}
await sleep(200);
window.__done = true;
