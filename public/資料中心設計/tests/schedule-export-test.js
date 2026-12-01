// 排程交換檔匯出測試（V1.5 P1-1）
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = { console, Math };
vm.createContext(ctx);
['js/geom.js', 'js/presets.js', 'js/assumptions.js', 'js/objects.js', 'js/schedule_export.js'].forEach(f => {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
});
vm.runInContext('this.ScheduleExport = ScheduleExport;', ctx);
const SE = ctx.ScheduleExport;

let fail = 0;
function eq(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`  ${ok ? '✓' : '✗'} ${label}: ${JSON.stringify(actual)}${ok ? '' : `（預期 ${JSON.stringify(expected)}）`}`);
  if (!ok) fail++;
}

console.log('案例 1：跨系統設備子屬性拆分與排除灌水');
const st1 = {
  floors: [{ id: 0, name: '1F', heightMm: 5400 }, { id: 1, name: '2F', heightMm: 5400 }],
  objects: [
    { type: 'pillar', floor: 0 },
    { type: 'wall', floor: 0 },
    { type: 'rack', floor: 0, powerKw: 40 },
    { type: 'rack', floor: 1, powerKw: 40 },
    { type: 'cdu', floor: 0, coolingKw: 600 },
    { type: 'chiller', floor: 0, coolType: 'aircooled', coolingKw: 1000 },
    { type: 'pump_station', floor: 0, pumpType: 'tcs' },
    { type: 'pump_station', floor: 0, pumpType: 'chwp_p' },
    { type: 'buffer_tank', floor: 0, tankType: 'cdu_buffer' },
    { type: 'firecab', floor: 0 },
    { type: 'transformer', floor: 0 },
    { type: 'transformer', floor: 0, ifcFamily: 'Equipment Layout C-4_RMU(2025)' },
    { type: 'ups', floor: 0, kva: 500 },
    { type: 'fanwall', floor: 0, kw: 25 },
    { type: 'cable_tray', floor: 0, traySystem: 'fiber' },
  ],
};
const sum1 = {
  pipeLengthBySystem: [
    { system: '氣體消防系統', category: 'pipe', count: 10, lengthM: 120.5 },
    { system: 'EMT Pipe', category: 'cable_tray', count: 5, lengthM: 80.2 },
    { system: 'OA Duct', category: 'duct', count: 4, lengthM: 45.0 },
    { system: 'FWS 一次側供水', category: 'pipe', count: 8, lengthM: 60.0 },
    { system: '一次側-CDU-CHWR-橙色', category: 'pipe', count: 4, lengthM: 32.0 },
  ],
  countOnly: [
    { family: '火警受信總機', typeName: '標準', count: 3, system: '' },
    { family: '750水冷背門', typeName: '簡化', count: 14, system: '' },
    { family: 'Fire C-10_M_風門矩形', typeName: '標準', count: 6, system: '' },
  ],
};
const ex1 = SE.buildExchange(st1, sum1, '示範資料中心');
eq('kind', ex1.kind, 'aidc-schedule-exchange');
eq('version', ex1.version, 1);
eq('不計入 pillar/wall', ex1.equipment.some(e => e.type === 'pillar' || e.type === 'wall'), false);
eq('TCS 水泵歸 LIQ', ex1.equipment.find(e => e.type === 'pump_station' && e.sysCode === 'LIQ')?.count, 1);
eq('冰水泵歸 CHW', ex1.equipment.find(e => e.type === 'pump_station' && e.sysCode === 'CHW')?.count, 1);
eq('氣冷冰機放 YARD', ex1.equipment.find(e => e.type === 'chiller')?.areaCode, 'YARD');
eq('CDU 緩衝槽歸 LIQ', ex1.equipment.find(e => e.type === 'buffer_tank')?.sysCode, 'LIQ');
eq('消防櫃鎖定 GX', ex1.equipment.find(e => e.type === 'firecab')?.sysCode, 'GX');
eq('UPS kVA 獨立累計', ex1.equipment.find(e => e.type === 'ups')?.totalKva, 500);
eq('Fanwall kw 欄位讀取', ex1.equipment.find(e => e.type === 'fanwall')?.totalCapacityKw, 25);
eq('Fiber 線架歸 ELV', ex1.equipment.find(e => e.type === 'cable_tray')?.sysCode, 'ELV');
eq('變壓器進 unmapped', ex1.unmapped[0]?.type, 'transformer');
eq('RMU 歸受電 HV / SS（D2 決定）', ex1.equipment.find(e => e.type === 'transformer')?.sysCode + '/' + ex1.equipment.find(e => e.type === 'transformer')?.areaCode, 'HV/SS');
eq('骨幹系統強制保留（不含 PMT）', ['ARC', 'HV', 'FP', 'FA', 'BMS', 'CX'].every(s => ex1.systems.includes(s)) && !ex1.systems.includes('PMT'), true);
eq('countOnly 歸類（含防火風門歸 AIR）', ex1.countOnly.map(c => c.sysCode), ['FA', 'LIQ', 'AIR']);
eq('多樓層分區展開', ex1.zones.map(z => z.id), ['1F', '2F']);
eq('管線分類（含 FWS/一次側-CDU 歸 CHW）', ex1.pipeSystems.map(p => [p.category, p.sysCode]), [['pipe', 'GX'], ['cable_tray', 'LV'], ['duct', 'AIR'], ['pipe', 'CHW'], ['pipe', 'CHW']]);

console.log('案例 2：純液對氣 CDU + 乾冷器（無冰機）');
const ex2 = SE.buildExchange({
  floors: [{ id: 0, name: '1F' }],
  objects: [{ type: 'l2a_cdu', floor: 0 }, { type: 'drycooler', floor: 0 }],
}, null, '純液冷案');
eq('noChillerLiquidOnly', ex2.noChillerLiquidOnly, true);
eq('乾冷器無冰機歸 LIQ', ex2.equipment.find(e => e.type === 'drycooler')?.sysCode, 'LIQ');
eq('無 MEP 設備時僅含實際區域 + SS', ex2.areas.includes('MEP'), false);

if (fail) { console.error(`\n${fail} 項排程交換檔測試失敗`); process.exit(1); }
console.log('\nALL SCHEDULE EXPORT TESTS PASSED');
