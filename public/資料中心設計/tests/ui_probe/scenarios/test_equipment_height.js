// 驗證：冰機、Dry Cooler 以及其他設備的高度設定與批次編輯
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 40;
document.getElementById('dc-width').value = 30;
SceneSelector.start();
await sleep(300);

// 1. 建立冰機與 Dry Cooler
const ch1 = createObject('chiller', 8000, 8000, { label: 'CH-01' });
const ch2 = createObject('chiller', 16000, 8000, { label: 'CH-02' });
const dc1 = createObject('drycooler', 8000, 16000, { label: 'DC-01' });
const rk1 = createObject('rack', 8000, 22000, { label: 'RK-01' });
state.objects.push(ch1, ch2, dc1, rk1);

const panel = document.getElementById('panel-content');

// 2. 單選冰機 CH-01
selectObject(ch1.id);
App.switchPanelTab('prop');
await sleep(50);

const ch1Html = panel.innerHTML;
const hasCh1HeightField = ch1Html.includes('設備高度 (mm)');

// 模擬從面板修改 CH-01 高度為 3200
App.updateProp(ch1.id, 'h', 3200);
await sleep(50);
const ch1HeightUpdated = (ch1.h === 3200);

// 3. 單選 Dry Cooler DC-01
selectObject(dc1.id);
App.switchPanelTab('prop');
await sleep(50);
const dc1Html = panel.innerHTML;
const hasDc1HeightField = dc1Html.includes('設備高度 (mm)');

// 模擬從面板修改 DC-01 高度為 3500
App.updateProp(dc1.id, 'h', 3500);
await sleep(50);
const dc1HeightUpdated = (dc1.h === 3500);

// 4. 多選批次編輯：同時選中 CH-01 與 CH-02
selectObjects([ch1.id, ch2.id]);
App.switchPanelTab('prop');
await sleep(50);
const multiHtml = panel.innerHTML;
const hasBatchHeightField = multiHtml.includes('設備高度 (mm)');

// 模擬批次修改高度為 2800
App.updatePropBatch([ch1.id, ch2.id], 'h', 2800);
await sleep(50);
const batchCh1Updated = (ch1.h === 2800);
const batchCh2Updated = (ch2.h === 2800);

// 5. 驗證 Rack 的通用「高 (H)」面板 (Fallback)
selectObject(rk1.id);
App.switchPanelTab('prop');
await sleep(50);
const rk1Html = panel.innerHTML;
const hasRk1GeneralH = rk1Html.includes('高 (H)');
App.updateProp(rk1.id, 'h', 2200);
await sleep(50);
const rk1HeightUpdated = (rk1.h === 2200);

window.__probe = {
  hasCh1HeightField,
  ch1HeightUpdated,
  hasDc1HeightField,
  dc1HeightUpdated,
  hasBatchHeightField,
  batchCh1Updated,
  batchCh2Updated,
  hasRk1GeneralH,
  rk1HeightUpdated
};
