// IFC 設備分類測試（V1.5 P2-2）：檢查 IfcClassify 的判斷順序、分組、記住的對應
// 執行：node tests/ifc-classify-test.js（npm test 會一併執行）
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
// 假的 localStorage（記住對應表用）
const store = {};
const localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
};
const ctx = { console, Math, localStorage, structuredClone: o => JSON.parse(JSON.stringify(o)) };
vm.createContext(ctx);
['js/geom.js', 'js/presets.js', 'js/assumptions.js', 'js/objects.js', 'js/ifc_classify.js'].forEach(f => {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
});
vm.runInContext('this.IfcClassify = IfcClassify;', ctx);
const C = ctx.IfcClassify;

let fail = 0;
function eq(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`  ${ok ? '✓' : '✗'} ${label}: ${JSON.stringify(actual)}${ok ? '' : `（預期 ${JSON.stringify(expected)}）`}`);
  if (!ok) fail++;
}
const it = (ifcType, family, typeName = '', extra = {}) => ({ ifcType, family, typeName, name: `${family}:${typeName}:1`, w: 600, d: 1200, h: 2000, ...extra });
const t = (x, mem) => C.classify(x, mem || {}).target;

console.log('案例 1：設備關鍵字（真實樣本的 Revit 族群名）');
eq('AMD Helios → 機櫃', t(it('IFCFLOWTERMINAL', 'AMD Helios（模拟）')), 'rack');
eq('Network → 網路櫃（不能被機櫃規則搶走）', t(it('IFCFLOWTERMINAL', 'Network_600x1068x2268')), 'netrack');
eq('MCDU-70 → CDU', t(it('IFCFLOWTERMINAL', 'MCDU-70（模拟）')), 'cdu');
eq('BCW_C_0602 → 冰機', t(it('IFCBUILDINGELEMENTPROXY', 'BCW_C_0602', 'BCWC0602-With R134a')), 'chiller');
eq('Grundfos 泵 → 水泵', t(it('IFCFLOWMOVINGDEVICE', 'Pump-Vertical_multistage-Grundfos_CRE95-International', 'Standard')), 'pump_station');
eq('Buffer tank → 緩衝槽', t(it('IFCBUILDINGELEMENTPROXY', 'Buffer tank 2.2x1.4x3m（簡易）')), 'buffer_tank');
eq('TWX-UPS → UPS', t(it('IFCBUILDINGELEMENTPROXY', 'Equipment Layout C-4_TWX-UPS-H-1')), 'ups');
eq('滅火櫃 → 消防櫃', t(it('IFCFLOWTERMINAL', '滅火櫃600x1850x2500')), 'firecab');

console.log('案例 2：排除、只統計、未分類');
eq('樹 → 排除', t(it('IFCBUILDINGELEMENTPROXY', 'RPC 樹 - 針葉樹', '挪威雲杉')), 'exclude');
eq('卡車 → 排除', t(it('IFCBUILDINGELEMENTPROXY', '卡车-皮卡', '小型卡车')), 'exclude');
eq('龍門架 → 構造支撐 pillar', t(it('IFCBUILDINGELEMENTPROXY', 'AC C_龍門架-8')), 'pillar');
eq('壓力表（控制器類別）→ 排除', t(it('IFCFLOWCONTROLLER', '压力表', '标准')), 'exclude');
eq('水冷背門 → 只統計（決定 2026-11-30）', t(it('IFCBUILDINGELEMENTPROXY', '750水冷背門（簡化）')), 'count');
eq('蝶閥 → 只統計', t(it('IFCFLOWCONTROLLER', 'DC BUSWAY-V2_蝶閥(對夾手動)', '125 mm')), 'count');
eq('噴頭 → 只統計', t(it('IFCFLOWTERMINAL', '喷淋头 - 开式', 'ZSTKP-20')), 'count');
eq('RMU → 變壓器（D2 決定）', t(it('IFCBUILDINGELEMENTPROXY', 'Equipment Layout C-4_RMU(2025)')), 'transformer');

console.log('案例 3：IFC 類別與優先順序');
eq('牆', t(it('IFCWALLSTANDARDCASE', '基本牆', '集装箱防火墙')), 'wall');
eq('門', t(it('IFCDOOR', '雙開-矩形子母門')), 'door');
eq('大面積樓板 → 排除', t(it('IFCSLAB', '樓板', '通用 300mm', { w: 40000, d: 40000 })), 'exclude');
eq('一般柱 → 柱', t(it('IFCCOLUMN', 'Concrete Column')), 'pillar');
eq('槽體外支撐／側板零件 → 只統計（E2 避免 54 個零件灌水成 54 座槽）', t(it('IFCCOLUMN', 'Specialty-Equipment_Tanks_FTC-Tanks_External-Bracing')), 'count');
eq('自匯出 DeviceType 優先於名稱', t(it('IFCBUILDINGELEMENTPROXY', 'R-01', '', { deviceType: 'rack' })), 'rack');
eq('自匯出線架 → busduct 方塊', t(it('IFCFLOWSEGMENT', 'TRAY-01_1', '', { deviceType: 'cable_tray' })), 'busduct');
eq('自匯出管線 → 只統計', t(it('IFCFLOWSEGMENT', 'CHWS_1', '', { deviceType: 'pipe' })), 'count');

console.log('案例 4：分組');
const parsed = { items: [
  it('IFCFLOWTERMINAL', 'AMD Helios（模拟）', 'A', { w: 1200, systems: ['CDU-供水-青色 2'] }),
  it('IFCFLOWTERMINAL', 'AMD Helios（模拟）', 'A', { w: 1100, systems: ['CDU-供水-青色 7'] }),
  it('IFCFLOWTERMINAL', 'AMD Helios（模拟）', 'A', { w: 1300 }),
  it('IFCBUILDINGELEMENTPROXY', '未知設備XYZ', 'X'),
] };
const gs = C.groupItems(parsed, { memory: {} });
eq('組數', gs.length, 2);
eq('第一組數量', gs[0].count, 3);
eq('外框寬取中位數', gs[0].size.w, 1200);
eq('系統名稱去掉編號', gs[0].system, 'CDU-供水-青色');
eq('摘要', C.summarize(gs), { import: 3, exclude: 0, count: 0, unknown: 1, byType: { rack: 3 } });

console.log('案例 5：記住對應、同族群沿用、匯出／匯入');
C.remember([{ key: 'RMU::X', family: 'RMU', target: 'transformer' }]);
eq('記住後同族群同類型', t(it('IFCBUILDINGELEMENTPROXY', 'RMU', 'X'), C.loadMemory()), 'transformer');
eq('同族群別的類型也沿用', t(it('IFCBUILDINGELEMENTPROXY', 'RMU', 'Y'), C.loadMemory()), 'transformer');
eq('記住的對應優先於規則', (C.remember([{ key: 'AMD Helios（模拟）::A', target: 'netrack' }]), t(it('IFCFLOWTERMINAL', 'AMD Helios（模拟）', 'A'), C.loadMemory())), 'netrack');
const exported = C.exportMemory();
delete store[C.STORAGE_KEY];
eq('清空後讀不到', Object.keys(C.loadMemory()).length, 0);
eq('匯入對應表筆數', C.importMemory(exported), 3);
eq('匯入後恢復', t(it('IFCBUILDINGELEMENTPROXY', 'RMU', 'Z'), C.loadMemory()), 'transformer');
eq('格式不對 → -1', C.importMemory('{"foo":1}'), -1);
eq('記憶裡不存在的類型不採用', (C.remember([{ key: 'Q::Q', target: 'no_such_type' }]), t(it('IFCBUILDINGELEMENTPROXY', 'Q', 'Q'), C.loadMemory())), 'unknown');

console.log('案例 6：簡寫與代理構件（DOAS / INRO / FIRE / SPINE / 貨櫃 / 樓板 / 機櫃代號）');
eq('INRO-03 → 列間空調', t(it('IFCBUILDINGELEMENTPROXY', 'INRO-03')), 'inrow');
eq('Daikin DOAS → 空調', t(it('IFCBUILDINGELEMENTPROXY', 'Daikin_DOAS_DS21B-0404', 'DS21B-0404')), 'crac');
eq('FIRE-01 → 消防櫃', t(it('IFCFLOWTERMINAL', 'FIRE-01')), 'firecab');
eq('IB-SPINE → 網路櫃', t(it('IFCBUILDINGELEMENTPROXY', 'IB-SPINE')), 'netrack');
eq('N_NET → 網路櫃', t(it('IFCBUILDINGELEMENTPROXY', 'N_NET')), 'netrack');
eq('1F Floor Slab → 排除', t(it('IFCBUILDINGELEMENTPROXY', '1F Floor Slab')), 'exclude');
eq('CONT-01 12m → 40 呎貨櫃', t(it('IFCBUILDINGELEMENTPROXY', 'CONT-01', '', { w: 12020, d: 2350, h: 2380 })), 'container40');
eq('CONT-01 6m → 20 呎貨櫃', t(it('IFCBUILDINGELEMENTPROXY', 'CONT-01', '', { w: 6100, d: 2350, h: 2380 })), 'container20');
eq('CRS036 / STORAGE / SEC → 機櫃', [
  t(it('IFCBUILDINGELEMENTPROXY', 'CRS036')),
  t(it('IFCBUILDINGELEMENTPROXY', 'STORAGE')),
  t(it('IFCBUILDINGELEMENTPROXY', 'Mgt/SEC')),
], ['rack', 'rack', 'rack']);
eq('D1：Control Panel / Power block / 配電盤 → pdu；RNA-A → crac；AQ10T → unknown', [
  t(it('IFCBUILDINGELEMENTPROXY', '18F Control Panel')),
  t(it('IFCBUILDINGELEMENTPROXY', 'Equipment Layout C-4_Power block-cP-2')),
  t(it('IFCBUILDINGELEMENTPROXY', '配電盤（簡易）')),
  t(it('IFCBUILDINGELEMENTPROXY', 'RNA-A - AC 100% OA - Gas Heat')),
  t(it('IFCBUILDINGELEMENTPROXY', 'AQ10T-BFM ALLOY 304')),
], ['pdu', 'pdu', 'pdu', 'crac', 'unknown']);

if (fail) { console.error(`\n${fail} 項 IFC 分類測試失敗`); process.exit(1); }
console.log('\nALL IFC CLASSIFY TESTS PASSED');
