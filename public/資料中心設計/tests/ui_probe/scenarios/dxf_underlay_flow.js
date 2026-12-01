// DXF 底圖自動縮放與離群排除（V1.5 P2-5）：用 docs/ 的真實 DXF 樣本（不進 git，沒有就略過）
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 30;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(300);

const sample = 'file:///C:/Users/30468/Desktop/%E8%B3%87%E6%96%99%E4%B8%AD%E5%BF%83%E8%A8%AD%E8%A8%88/docs/' +
  encodeURIComponent('NCP II-1.dxf');
let text = '';
try { text = await (await fetch(sample)).text(); } catch (_) { /* 沒有樣本 */ }

if (!text) {
  window.__probe = { skipped: '找不到 docs/NCP II-1.dxf 樣本' };
} else {
  const ok = DxfImport.loadDxfText(text, 'NCP II-1.dxf');
  await sleep(300);
  const d = DxfImport.getData();
  const sc = App.getScene();
  const cv = document.getElementById('canvas-2d');
  // 驗證底圖左下與右上角是否落在可見畫布內
  const pMin = App.worldToScreen(d.offsetX, d.offsetY);
  const pMax = App.worldToScreen(
    (d.bounds.maxX - d.bounds.minX) * d.unitScale + d.offsetX,
    (d.bounds.maxY - d.bounds.minY) * d.unitScale + d.offsetY
  );
  const rect = cv.getBoundingClientRect();
  const inView = pMin.x >= 0 && pMin.y >= 0 && pMax.x <= rect.width && pMax.y <= rect.height;

  window.__probe = {
    ok,
    entityCount: d?.entities?.length || 0,
    unitScale: d?.unitScale,
    bounds: d?.bounds,
    scene: sc ? { lengthMm: sc.lengthMm, widthMm: sc.widthMm } : null,
    inView,
    screenBox: {
      minX: Math.round(pMin.x), minY: Math.round(pMin.y),
      maxX: Math.round(pMax.x), maxY: Math.round(pMax.y),
      canvasW: Math.round(rect.width), canvasH: Math.round(rect.height),
    },
  };
}
await sleep(200);
window.__done = true;
