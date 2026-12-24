// V1.9g：檢核準則視窗——載入範本、覆蓋、套用後檢核改變、存檔→換專案（清空）→載回（還原）
// 範本用「示範」假資料
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clickDlg = async (sel) => { await sleep(50); document.querySelector('.dlg-overlay ' + sel).click(); };
const R = {}; const fail = [];
const check = (n, c) => { R[n] = !!c; if (!c) fail.push(n); };
document.getElementById('dc-length').value = 30; document.getElementById('dc-width').value = 20;
SceneSelector.start(); await sleep(300);
state.objects = [];
History.pushSnapshot('probe');
state.objects.push(createObject('hot_contain', 10000, 10000, { c_type: 'cold', w: 2400, d: 8000, label: 'CA-1' }));
App.redraw(); await sleep(100);
const aisleWarn = () => Validation.check(state.objects, App.getScene()).warnings.filter(w => w.code === 'aisle-width');
check('builtinPass', aisleWarn().length === 0);

// 1. 開視窗：9 列、全部標內建
LayoutCriteriaUI.open(); await sleep(100);
const m = () => document.getElementById('layout-criteria-modal');
check('dialogRows', m() && m().querySelectorAll('input[data-key]').length === 9);
check('allBuiltinTag', m() && (m().innerText.match(/內建 ⚠/g) || []).length >= 9);
m().remove();

// 2. 載入示範範本並套用 → 冷通道 2.4 m < 3.0 m 不合格，訊息附依據
const DEMO = JSON.stringify({ schema: 'aidc-layout-criteria-preset', version: 1, name: '示範範本', confidential: true,
  note: '示範用假資料', values: { coldAisleMinMm: { value: 3000, src: '示範範本 §1' }, hotAisleMinMm: { value: 2000, src: '示範範本 §2' } },
  notSpecified: ['門前淨空'] });
LayoutCriteriaUI.apply(LayoutCriteriaUI.loadPresetText(DEMO, { overrides: {} })); await sleep(100);
check('presetStored', state.extensions.layoutCriteria?.presetName === '示範範本');
const w1 = aisleWarn();
check('presetFails', w1.length === 1 && w1[0].message.includes('依據：示範範本 §1'));
R.msg = w1[0]?.message;

// 3. 視窗內覆蓋冷通道 = 2000（輸入框 change 事件）→ 套用 → 通過
LayoutCriteriaUI.open(); await sleep(100);
check('confidentialBadge', m().innerText.includes('機密'));
check('notSpecifiedShown', m().innerText.includes('範本未規定：門前淨空'));
const inp = m().querySelector('input[data-key="coldAisleMinMm"]');
inp.value = '2000'; inp.dispatchEvent(new Event('change')); await sleep(50);
check('userTagShown', m().innerText.includes('使用者'));
m().querySelector('#lc-apply').click(); await sleep(100);
check('overrideStored', state.extensions.layoutCriteria?.overrides?.coldAisleMinMm === 2000);
check('overridePasses', aisleWarn().length === 0);

// 4. 規則檢核面板顯示準則摘要
App.showRuleWarnings(); await sleep(100);
check('warnPanelSummary', (document.getElementById('warn-modal')?.innerText || '').includes('檢核準則：示範範本'));
document.getElementById('warn-modal')?.remove();

// 5. 存檔 → 新專案（應清空）→ 載回（應還原）
state.extensions.pipingCriteria = PipingLoops.normalizeCriteria({ clearances: { pipeToPipeMm: 123 } });
state.extensions.pipingLoops = [{ id: 'L1', type: 'TCS', name: '示範迴路' }];
state.extensions.pipingDecisions = [{ key: 'k', value: 1, reason: '示範' }];
ProjectManager.markDirty();
__step('autosave'); await sleep(2200);
const id = ProjectManager.getCurrentMeta().id;
ProjectManager.goHome();
const pNew = ProjectManager.newProject({ scene: 'datacenter', lengthM: 50, widthM: 50 }); await sleep(50);
if (document.querySelector('.dlg-overlay [data-id="discard"]')) await clickDlg('[data-id="discard"]');
await pNew; await sleep(200);
check('newProjectCleared', state.extensions.layoutCriteria == null && assume('coldAisleMinMm') === 1200);
check('newProjectPipingCleared', state.extensions.pipingCriteria == null && state.extensions.pipingLoops.length === 0 && state.extensions.pipingDecisions.length === 0);
__step('reload');
await ProjectManager.loadRecentProject(id); await sleep(300);
check('reloadedPreset', state.extensions.layoutCriteria?.presetName === '示範範本');
check('reloadedPipingCriteria', state.extensions.pipingCriteria?.clearances?.pipeToPipeMm === 123);
check('reloadedPipingLoops', state.extensions.pipingLoops.length === 1 && state.extensions.pipingDecisions.length === 1);
check('reloadedOverride', assume('coldAisleMinMm') === 2000 && resolveAssumption('hotAisleMinMm').source === '示範範本 §2');

LayoutCriteriaUI.open(); await sleep(150);
R.errors = window.__errors || []; R.FAILED = fail;
window.__probe = R;
