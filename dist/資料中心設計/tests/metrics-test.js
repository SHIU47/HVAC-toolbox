// 工程數值驗算測試：用手算結果檢查 computeMetrics()，防止計算邏輯改壞。
// 執行：node tests/metrics-test.js（npm test 會一併執行）
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const root = path.join(__dirname, '..');
const ctx = { console, Math, structuredClone: o => JSON.parse(JSON.stringify(o)) };
vm.createContext(ctx);
['js/geom.js', 'js/presets.js', 'js/assumptions.js', 'js/objects.js', 'js/metrics.js'].forEach(f => {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
});
const run = code => vm.runInContext(code, ctx);

let fail = 0;
function near(label, actual, expected, tol = 0.01) {
  const ok = Math.abs(actual - expected) <= tol;
  console.log(`  ${ok ? '✓' : '✗'} ${label}: ${typeof actual === 'number' ? +actual.toFixed(3) : actual}（預期 ${expected}）`);
  if (!ok) fail++;
}
function eq(label, actual, expected) {
  const ok = actual === expected;
  console.log(`  ${ok ? '✓' : '✗'} ${label}: ${actual}（預期 ${expected}）`);
  if (!ok) fail++;
}
function has(label, list, text, expect = true) {
  const ok = list.some(w => w.includes(text)) === expect;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) fail++;
}

// ── 案例 1：3 台 132 kW 液冷機櫃 + 1 台網路機櫃 ─────────────
// 液冷比例預設 87% → 液冷 3×132×0.87 = 344.52 kW；空氣 3×132×0.13 + 3 = 54.48 kW
// 流量 PG25（cp 3.74, ρ 1038）ΔT 10 K：344.52 / (3.74×10) / 1038 × 3600 = 31.948 m³/h
// CDU 400 + 300 kW：最大一台停機剩 300 < 344.52 → N（舊邏輯會誤判 N+1：400×1）
// 水冷冰機 1000 kW、COP 5 → 冷凝熱 1200 kW > 水塔 1100 kW → 要警告（舊邏輯相加 2100 不警告）
// 冷源：冰機 1000 ≥ 396×1.05 = 415.8 → 不警告
console.log('案例 1：液冷比例、N+1、分層排熱');
const m1 = run(`computeMetrics([
  { type: 'rack', kw: 132, cooling: 'liquid' },
  { type: 'rack', kw: 132, cooling: 'liquid' },
  { type: 'rack', kw: 132, cooling: 'liquid' },
  { type: 'netrack' },
  { type: 'cdu', kw: 400, supplyT: 45, returnT: 55, coolant: 'pg25' },
  { type: 'cdu', kw: 300, supplyT: 45, returnT: 55, coolant: 'pg25' },
  { type: 'crac', kw: 30 },
  { type: 'chiller', kw: 1000, cop: 5, coolType: 'watercooled' },
  { type: 'cooling_tower', kw: 1100 },
])`);
near('IT 總負載 kW', m1.totalRackKw, 399);
near('液冷負載 kW', m1.liquidLoadKw, 344.52);
near('散到空氣 kW', m1.airLoadKw, 54.48);
near('二次側流量 m³/h', m1.flowM3h, 31.948, 0.005);
near('CDU 最大一台停機後容量 kW', m1.cduN1CapacityKw, 300);
eq('備援等級', m1.redundancyType, 'n');
near('冷凝排熱 kW', m1.condenserHeatKw, 1200);
has('水塔容量不足有警告', m1.warnings, '冷卻水塔容量不足');
has('冷源容量足夠不警告', m1.warnings, '一次側冷源容量不足', false);
has('空冷容量不足有警告', m1.warnings, '機房空冷容量不足');

// ── 案例 2：每台機櫃自訂液冷比例、混合機櫃預設 70% ─────────
console.log('案例 2：自訂液冷比例');
const m2 = run(`computeMetrics([
  { type: 'rack', kw: 100, cooling: 'liquid', liquidPct: 50 },
  { type: 'rack', kw: 100, cooling: 'hybrid' },
  { type: 'rack', kw: 20, cooling: 'air', liquidPct: 90 },
  { type: 'cdu', kw: 200 }, { type: 'cdu', kw: 200 },
])`);
near('液冷負載 kW（50 + 70 + 氣冷一律 0）', m2.liquidLoadKw, 120);
near('散到空氣 kW', m2.airLoadKw, 100);
eq('備援等級（200 ≥ 120，總 400 ≥ 240）', m2.redundancyType, '2n');
has('有液冷但無 CDU 不誤報', m2.warnings, '沒有 CDU', false);

// ── 案例 3：createObject 自動帶液冷比例 ─────────────────
console.log('案例 3：新建機櫃的液冷比例');
eq('液冷機櫃預設', run(`createObject('rack', 0, 0, { cooling: 'liquid' }).liquidPct`), 87);
eq('混合機櫃預設', run(`createObject('rack', 0, 0, { cooling: 'hybrid' }).liquidPct`), 70);
eq('氣冷機櫃預設', run(`createObject('rack', 0, 0, {}).liquidPct`), 0);
eq('網路機櫃預設功率', run(`createObject('netrack', 0, 0, {}).kw`), 3);

// ── 案例 4：無冰機時，乾冷器＋水塔為冷源 ─────────────────
console.log('案例 4：自然冷卻冷源');
const m4 = run(`computeMetrics([
  { type: 'rack', kw: 1000, cooling: 'liquid' },
  { type: 'cdu', kw: 800 }, { type: 'cdu', kw: 800 },
  { type: 'drycooler', kw: 500 }, { type: 'cooling_tower', kw: 500 },
])`);
near('冷源容量 kW', m4.coldSourceKw, 1000);
has('1000 < 1050 有警告', m4.warnings, '一次側冷源容量不足');
has('有液冷但無 CDU 會警告', run(`computeMetrics([{ type: 'rack', kw: 50, cooling: 'liquid' }])`).warnings, '沒有 CDU');

// ── 案例 5：液對氣 CDU（L2A，V1.3）──────────────────────
// 手算：液冷機櫃 2 × 100 kW、液冷比例 100% → 液冷負載 200 kW；
//   CDU 300 kW ＋ L2A 100 kW ＝ 400 kW；L2A 分攤 200 × 100/400 ＝ 50 kW 排到機房空氣；
//   機櫃直接散空氣 0 → 機房空冷負載 50 kW。
console.log('案例 5：液對氣 CDU（L2A）');
const m5 = run(`computeMetrics([
  { type: 'rack', kw: 100, cooling: 'liquid', liquidPct: 100 },
  { type: 'rack', kw: 100, cooling: 'liquid', liquidPct: 100 },
  { type: 'cdu', kw: 300 }, { type: 'l2a_cdu', kw: 100 },
])`);
near('液冷負載 kW', m5.liquidLoadKw, 200);
near('CDU 總容量含 L2A kW', m5.totalCduKw, 400);
near('L2A 排到空氣 kW', m5.l2aAirKw, 50);
near('機房空冷負載 kW', m5.airLoadKw, 50);
has('空冷容量 0 < 50 有警告', m5.warnings, '機房空冷容量不足');
const m6 = run(`computeMetrics([{ type: 'rack', kw: 50, cooling: 'liquid', liquidPct: 100 }, { type: 'l2a_cdu', kw: 0 }])`);
near('L2A 未填容量以 0 計', m6.totalCduKw, 0);
has('L2A 未填容量會警告', m6.warnings, '未填額定排熱容量');

if (fail) { console.error(`\n✗ ${fail} 項失敗`); process.exit(1); }
console.log('\nALL METRICS TESTS PASSED');
