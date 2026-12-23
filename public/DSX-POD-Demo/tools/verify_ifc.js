// 用「資料中心設計」自己的 IFC 解析器與分類器檢查匯出檔（只讀平台檔案，不修改）
// 用法：node tools/verify_ifc.js [export/DSX_GPU_POD.ifc] [--platform C:/Users/30468/Desktop/資料中心設計]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const FILE = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(__dirname, '..', 'export', 'DSX_GPU_POD.ifc'));
const PLAT = arg('platform', 'C:/Users/30468/Desktop/資料中心設計');
const text = fs.readFileSync(FILE, 'utf8');
let fail = 0;
const check = (ok, msg) => { console.log(`  ${ok ? '✓' : '✗'} ${msg}`); if (!ok) fail++; };

// ---- 1. IFC2X3 參數個數（各類別） ----
console.log('1. IFC2X3 實體參數個數');
const ARGC = { IFCBUILDINGELEMENTPROXY: 9, IFCFURNISHINGELEMENT: 8, IFCFLOWSEGMENT: 8, IFCFLOWTERMINAL: 8, IFCFLOWMOVINGDEVICE: 8,
  IFCFLOWSTORAGEDEVICE: 8, IFCFLOWTREATMENTDEVICE: 8, IFCFLOWCONTROLLER: 8, IFCEXTRUDEDAREASOLID: 4, IFCRECTANGLEPROFILEDEF: 5,
  IFCCIRCLEPROFILEDEF: 4, IFCCIRCLEHOLLOWPROFILEDEF: 5, IFCARBITRARYCLOSEDPROFILEDEF: 3, IFCAXIS2PLACEMENT3D: 3, IFCSYSTEM: 5,
  IFCRELASSIGNSTOGROUP: 7, IFCPROPERTYSET: 5, IFCRELDEFINESBYPROPERTIES: 6, IFCSHAPEREPRESENTATION: 4, IFCSTYLEDITEM: 3 };
const topArgs = s => { let d = 0, n = 1, q = false; for (const c of s) { if (c === "'") q = !q; if (q) continue;
  if (c === '(') d++; else if (c === ')') d--; else if (c === ',' && d === 0) n++; } return n; };
const bad = {};
text.split('\n').forEach(l => { const m = l.match(/^#\d+=([A-Z0-9]+)\((.*)\);$/); if (!m || !ARGC[m[1]]) return;
  if (topArgs(m[2]) !== ARGC[m[1]]) bad[m[1]] = (bad[m[1]] || 0) + 1; });
check(!Object.keys(bad).length, Object.keys(bad).length ? '參數個數錯誤：' + JSON.stringify(bad) : '所有檢查的類別參數個數正確');
check(/FILE_SCHEMA\(\('IFC2X3'\)\)/.test(text), 'FILE_SCHEMA = IFC2X3');

// ---- 2. 平台解析 ----
console.log('2. 「資料中心設計」IfcImport.parseIfc');
const ctx = { console, Math };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(PLAT, 'js/ifc_import.js'), 'utf8') + '\nthis.IfcImport = IfcImport;', ctx);
vm.runInContext(fs.readFileSync(path.join(PLAT, 'js/ifc_classify.js'), 'utf8') + '\nthis.IfcClassify = IfcClassify;', ctx);
const parsed = ctx.IfcImport.parseIfc(text);
check(parsed.unitScale === 1, `單位 mm（unitScale ${parsed.unitScale}）`);
console.log(`  構件 ${parsed.items.length}、只統計 ${parsed.counted.length}、管段疊圖 ${(parsed.pipeSegments || []).length}`);
const groups = ctx.IfcClassify.groupItems(parsed, { memory: {} });
const sum = ctx.IfcClassify.summarize(groups);
console.log('  分類結果：', JSON.stringify(sum.byType), `只統計 ${sum.count}、未分類 ${sum.unknown}`);
// pdu：IT 1–4 號配電櫃 4＋CDU 控制箱／泵浦控制盤／CB 盤 4＋電力貨櫃直流配電櫃、控制盤 2；busduct：母線、光纖線槽＋電力貨櫃電纜架、MV 進線、直流出線 3
// transformer：電力貨櫃 MV 進線開關櫃 1＋SST 模組 4（V5 Phase 3，⚠ 內部為示意）
const want = { rack: 7, netrack: 3, container40: 1, container20: 1, drycooler: 1, raised_floor: 1, pump_station: 4, tank: 4, pdu: 10, busduct: 5, transformer: 5 };
Object.entries(want).forEach(([t, n]) => check(sum.byType[t] === n, `${t} ${sum.byType[t] || 0} 台（預期 ${n}）`));
const notAidc = groups.filter(g => g.items.some(i => i.deviceType) && g.source !== 'aidc');
check(!notAidc.length, notAidc.length ? '以下有 DeviceType 卻不是用 Pset 判斷：' + notAidc.map(g => g.key + '→' + g.target + '(' + g.source + ')').join('; ') : '有 DeviceType 的構件都以 Pset_AIDC_Engineering 判斷');
console.log('  未分類：', groups.filter(g => g.target === 'unknown').map(g => g.key + ' ×' + g.count).join('、'));

// ---- 3. 尺寸、kW、方向 ----
console.log('3. 尺寸、kW、方向');
const items = parsed.items;
const byName = re => items.filter(i => re.test(i.name));
const r = byName(/NVL72/);
check(r.length === 7 && r.every(i => i.kw === 227), `NVL72 kW = 227 ×${r.length}`);
const nr = byName(/Network Rack/).map(i => i.kw).sort();
check(JSON.stringify(nr) === '[14,28,28]', `網路櫃 kW ${JSON.stringify(nr)}`);
const near = (a, b, t) => Math.abs(a - b) <= t;
const rk = r[0];
check(near(rk.w, 580, 30) && near(rk.d, 1200, 30) && near(rk.h, 2200, 30), `機櫃尺寸 ${Math.round(rk.w)}×${Math.round(rk.d)}×${Math.round(rk.h)} mm`);
const c40 = byName(/40ft HC/)[0];
check(c40 && near(c40.w, 12192, 80) && near(c40.d, 2438, 80), `40' 貨櫃 ${c40 && Math.round(c40.w)}×${c40 && Math.round(c40.d)}×${c40 && Math.round(c40.h)} mm`);
const dc = byName(/^Dry Cooler CDU$/)[0];
check(dc && dc.kw === 2000 && near(dc.z, 2896, 5), `Dry Cooler：kW ${dc && dc.kw}、底部高程 ${dc && Math.round(dc.z)} mm（IT 貨櫃頂 2896）`);
check(items.every(i => Math.abs(i.rotRad) < 1e-6), '所有構件 rot = 0');
// 正面朝 IFC +Y：機櫃（靠後牆）中心 y 應小於貨櫃中心 y
check(rk.y < c40.y, `機櫃在貨櫃後側（機櫃 y ${Math.round(rk.y)} < 貨櫃 y ${Math.round(c40.y)}），匯入後正面朝畫布 -y`);
const pc = byName(/Power Container/)[0];
check(pc && pc.x > c40.x + 6000, '20\' 電力貨櫃在 IT 貨櫃 +x 側（整組轉 180° 後）');
console.log(fail ? `\n✗ ${fail} 項不通過` : '\n✓ 全部通過');
process.exit(fail ? 1 : 0);
