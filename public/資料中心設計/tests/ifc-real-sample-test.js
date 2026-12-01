// 真實 Revit IFC 樣本驗收（V1.5 P2）：樣本放在 docs/（不進 git），檔案不存在時自動跳過。
// 執行：npm run test:ifc-sample
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const sample = path.join(root, 'docs', 'AMD Helios 5MW CDC-11-26（BESS+水冷背門）.ifc');
if (!fs.existsSync(sample)) {
  console.log('（略過）找不到樣本：' + path.relative(root, sample));
  process.exit(0);
}

const ctx = { console, Math };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/ifc_import.js'), 'utf8') + '\nthis.IfcImport = IfcImport;', ctx, { filename: 'ifc_import.js' });

let fail = 0;
function eq(label, actual, expected) {
  const ok = actual === expected;
  console.log(`  ${ok ? '✓' : '✗'} ${label}: ${actual}（預期 ${expected}）`);
  if (!ok) fail++;
}

const t0 = Date.now();
const p = ctx.IfcImport.parseIfc(fs.readFileSync(sample, 'utf8'));
const ms = Date.now() - t0;
console.log(`解析 ${ms} ms，有幾何 ${p.items.length}、只統計 ${p.counted.length}、接口 ${p.stats.ports}`);

const fam = f => p.items.filter(it => it.family.startsWith(f)).length;
const cls = c => p.items.filter(it => it.ifcType === c).length;

console.log('設備數量（對照 docs/plans/V1.5_P2_Revit-IFC分析器計畫.md §1）');
eq('AMD Helios 機櫃', fam('AMD Helios'), 14);
eq('Network 網路櫃', fam('Network_600x1068x2268'), 15);
eq('MCDU-70', fam('MCDU-70'), 3);
eq('BCW 冰機', fam('BCW_C_0602'), 3);
eq('Grundfos 水泵', fam('Pump-Vertical_multistage-Grundfos_CRE95'), 24);
eq('Buffer tank', fam('Buffer tank'), 3);
eq('TWX-UPS', fam('Equipment Layout C-4_TWX-UPS'), 6);
eq('滅火櫃', fam('滅火櫃'), 3);
eq('牆（IfcWallStandardCase）', cls('IFCWALLSTANDARDCASE'), 111);
eq('門', cls('IFCDOOR'), 16);
eq('只統計：管段', p.counted.filter(r => r.ifcType === 'IFCFLOWSEGMENT').length, 1453);
eq('只統計：管件', p.counted.filter(r => r.ifcType === 'IFCFLOWFITTING').length, 3073);
eq('中文名稱已解碼（不含 \\X2\\）', p.items.filter(it => it.name.includes('\\X2\\')).length, 0);
console.log('分類結果（P2-2，不含使用者記住的對應）');
vm.runInContext(fs.readFileSync(path.join(root, 'js/ifc_classify.js'), 'utf8') + '\nthis.IfcClassify = IfcClassify;', ctx, { filename: 'ifc_classify.js' });
const sum = ctx.IfcClassify.summarize(ctx.IfcClassify.groupItems(p, { memory: {} }));
const bt = sum.byType;
eq('機櫃 rack', bt.rack, 14);
eq('網路櫃 netrack', bt.netrack, 15);
eq('CDU', bt.cdu, 3);
eq('冰機 chiller', bt.chiller, 3);
eq('水泵 pump_station', bt.pump_station, 24);
eq('緩衝槽 buffer_tank', bt.buffer_tank, 3);
eq('UPS', bt.ups, 6);
eq('消防櫃 firecab（含火警總機改為只計數）', bt.firecab, 3);
eq('牆 wall', bt.wall, 111);
eq('門 door', bt.door, 16);
eq('柱／鋼梁／屋頂／底板 pillar', bt.pillar || 0, 819);
eq('匯入合計（扣除 FTC 54 件側板/支撐改為只統計）', sum.import, 1048);
eq('未分類（AQ10T 待確認）', sum.unknown, 3);

const ok = ms <= 10000;
console.log(`  ${ok ? '✓' : '✗'} 解析時間 ≤ 10 秒：${ms} ms`);
if (!ok) fail++;

if (fail) { console.error(`\n${fail} 項真實樣本驗收失敗`); process.exit(1); }
console.log('\nIFC REAL SAMPLE PASSED');
