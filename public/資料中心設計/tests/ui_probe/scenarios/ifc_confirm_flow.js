// IFC 匯入確認畫面（V1.5 P2-3）：用 docs/ 的真實 Revit 樣本（不進 git，沒有就略過）
// 第一行加 window.__stop='modal' 可停在確認畫面截圖
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 30; document.getElementById('dc-width').value = 20;
SceneSelector.start(); await sleep(300);
localStorage.removeItem(IfcClassify.STORAGE_KEY);

const sample = 'file:///C:/Users/30468/Desktop/%E8%B3%87%E6%96%99%E4%B8%AD%E5%BF%83%E8%A8%AD%E8%A8%88/docs/' +
  encodeURIComponent('AMD Helios 5MW CDC-11-26（BESS+水冷背門）.ifc');
let text = '';
try { text = await (await fetch(sample)).text(); } catch (_) { /* 沒有樣本 */ }
if (!text) {
  window.__probe = { skipped: '找不到 docs/ 樣本' };
} else {
  IfcImport.loadIfcText(text, 'AMD Helios 5MW CDC.ifc', false);
  await sleep(200);
  const m = document.getElementById('ifc-import-modal');
  const onFilter = m.querySelector('.ifcm-filter--on')?.dataset.f;
  const unknownRows = m.querySelectorAll('.ifcm-tbody tr').length;
  // 切換至全部後搜尋 RMU（D2 歸為 transformer），改為 pdu 測試「記住我改過的對應」
  m.querySelector('.ifcm-filter[data-f="all"]').click();
  const search = m.querySelector('.ifcm-search');
  search.value = 'RMU'; search.dispatchEvent(new Event('input'));
  await sleep(50);
  const sel = m.querySelector('.ifcm-select');
  sel.value = 'pdu'; sel.dispatchEvent(new Event('change'));
  await sleep(50);
  search.value = ''; search.dispatchEvent(new Event('input'));
  const goText = m.querySelector('.ifcm-go').textContent;
  const res = { onFilter, unknownRows, goText };
  if (window.__stop !== 'modal') {
    m.querySelector('.ifcm-go').click();
    await sleep(300);
    const byType = {};
    state.objects.forEach(o => { byType[o.type] = (byType[o.type] || 0) + 1; });
    res.objects = state.objects.length;
    res.pdu = byType.pdu || 0;
    res.modalClosed = !document.getElementById('ifc-import-modal');
    res.memory = Object.keys(IfcClassify.loadMemory());
    const racks = state.objects.filter(o => o.type === 'rack').map(o => o.label).sort();
    res.rackLabels = [racks[0], racks[racks.length - 1]];
    res.wallLabelsEmpty = state.objects.filter(o => o.type === 'wall').every(o => o.label === '');
    res.summaryShown = !!document.getElementById('ifc-summary-modal');
    const sum = IfcImport.getLastSummary();
    res.summary = { importedTotal: sum.importedTotal, unknownGroups: sum.unknown.length, countOnlyGroups: sum.countOnly.length, pipeRows: sum.pipes.length };
    if (window.__stop === 'summary') { window.__probe = res; await sleep(300); window.__done = true; throw 'stop'; }
    document.querySelector('#ifc-summary-modal .ifcs-ok').click();
    // 再開一次：RMU 應自動帶入「記住的」pdu
    IfcImport.loadIfcText(text, 'again.ifc', false);
    await sleep(200);
    const m2 = document.getElementById('ifc-import-modal');
    m2.querySelector('.ifcm-filter[data-f="all"]').click();
    const s2 = m2.querySelector('.ifcm-search'); s2.value = 'RMU'; s2.dispatchEvent(new Event('input'));
    await sleep(50);
    res.secondTimeTarget = m2.querySelector('.ifcm-select')?.value;
    res.secondTimeSource = m2.querySelector('.ifcm-src')?.textContent;
    m2.querySelector('.ifcm-cancel').click();
  }
  window.__probe = res;
}
await sleep(300);
window.__done = true;
