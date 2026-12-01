// 風管 (Duct) 驗收：選項列切換矩形/圓形、繪製、異徑大小頭、2D/3D/剖面與 BOM 統計
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 20;
document.getElementById('dc-width').value = 14;
SceneSelector.start();
await sleep(250);

// 1. 工具列選項切換與矩形/圓形 UI 切換
App.setTool('duct');
assert(MepDraw.getOptions('duct').shape === 'rect', '風管預設形狀應為 rect');
MepDraw.setOption('duct', 'shape', 'round');
MepDraw.renderOptionsBar('duct');
assert(document.querySelector('#mep-options-bar [data-mep-opt="diamMm"]'), '選圓形時應顯示直徑輸入');
MepDraw.setOption('duct', 'shape', 'rect');
MepDraw.renderOptionsBar('duct');
assert(document.querySelector('#mep-options-bar [data-mep-opt="widthMm"]'), '選矩形時應顯示寬度輸入');

// 2. 用 MepDraw 繪製一條 L 形送風矩形風管 (800x400) + 一條續接小矩形風管 (400x300) + 一條圓形回風管 (Ø400)
const drawOpts = { zoom: 0.1, ortho: true, gridSnap: false };
MepDraw.setOption('duct', 'ductSystem', 'supply');
MepDraw.setOption('duct', 'widthMm', 800);
MepDraw.setOption('duct', 'h', 400);
MepDraw.handleClick('duct', 2000, 3500, {}, drawOpts);
MepDraw.handleClick('duct', 8000, 3500, {}, drawOpts);
MepDraw.handleClick('duct', 8000, 9000, {}, drawOpts);
const dBig = MepDraw.commit(drawOpts, { onCommitted: () => {} });

// Branch 支管從 (8000, 6000) 往右延伸
MepDraw.setOption('duct', 'widthMm', 500);
MepDraw.setOption('duct', 'h', 400);
MepDraw.handleClick('duct', 8000, 6000, {}, drawOpts);
MepDraw.handleClick('duct', 13000, 6000, {}, drawOpts);
const dBranch = MepDraw.commit(drawOpts, { onCommitted: () => {} });

MepDraw.setOption('duct', 'widthMm', 400);
MepDraw.setOption('duct', 'h', 300);
MepDraw.handleClick('duct', 8000, 9000, {}, drawOpts);
MepDraw.handleClick('duct', 8000, 12500, {}, drawOpts);
const dSmall = MepDraw.commit(drawOpts, { onCommitted: () => {} });

MepDraw.setOption('duct', 'ductSystem', 'return');
MepDraw.setOption('duct', 'shape', 'round');
MepDraw.setOption('duct', 'diamMm', 400);
MepDraw.handleClick('duct', 2000, 7000, {}, drawOpts);
MepDraw.handleClick('duct', 10000, 7000, {}, drawOpts);
const dRound = MepDraw.commit(drawOpts, { onCommitted: () => {} });
App.setTool(null);

assert(dBig && dBranch && dSmall && dRound, '應成功建立 4 條風管');
assert(dBig.shape === 'rect' && dRound.shape === 'round', '矩形與圓形屬性應正確');

// 3. 驗證大小頭偵測與 BOM
const reds = findMepReducers(state.objects);
assert(reds.some(r => r.type === 'duct' && r.sizeLarge === 800 && r.sizeSmall === 400), '應偵測出風管 800→400mm 大小頭');
const bom = Export.buildMepBom();
assert(bom.some(g => g.type === 'duct' && g.spec.includes('800×400')), 'BOM 應列出矩形風管');
assert(bom.some(g => g.type === 'duct' && g.spec.includes('Ø400')), 'BOM 應列出圓形風管');
assert(bom.some(g => g.type === 'reducer' && g.kindLabel.includes('風管')), 'BOM 應統計風管異徑大小頭');

// 4. 驗證 3D 渲染正常（不報錯）
App.switchTab('t3');
await sleep(500);

window.__probe = {
  ok: true,
  ducts: state.objects.filter(o => o.type === 'duct').length,
  reducers: reds.filter(r => r.type === 'duct').length,
  bomCount: bom.length,
};
