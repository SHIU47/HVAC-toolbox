// V1.9g：檢核準則範本（取值順序、正規化、validation 依準則判定）
// 範本數值用「示範」假資料（原廠／BOD 內容不可進 repo）
const assert = require('assert');
const fs = require('fs'), vm = require('vm'), path = require('path');

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); pass++; };

const root = path.join(__dirname, '..');
const ctx = { console, Math, Date, structuredClone: o => JSON.parse(JSON.stringify(o)),
  localStorage: { getItem: () => null, setItem: () => {} },
  document: { getElementById: () => null, addEventListener: () => {} } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['js/schema.js', 'js/geom.js', 'js/presets.js', 'js/assumptions.js', 'js/scenes.js', 'js/objects.js', 'js/auto_route.js', 'js/validation.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const run = code => vm.runInContext(code, ctx);
ctx.__crit = null;
run('setLayoutCriteriaProvider(() => __crit)');
const setCrit = c => { ctx.__crit = c; };

const DEMO_PRESET = {
  schema: 'aidc-layout-criteria-preset', version: 1, name: '示範範本', confidential: false,
  values: {
    coldAisleMinMm: { value: 3000, src: '示範範本 §1' },
    hotAisleMinMm: { value: 2000, src: '示範範本 §2' },
    notAKey: { value: 5, src: 'x' },
    doorClearanceMm: { value: -1, src: '錯誤值' },
  },
  notSpecified: ['門前淨空'],
};

console.log('案例 1：沒有專案準則 → 全部用內建值（與修改前相同）');
setCrit(null);
const b = run("resolveAssumption('coldAisleMinMm')");
ok(b.value === 1200 && b.tag === 'builtin', '冷通道 = 內建 1200 mm，標 builtin');
ok(run("assume('hotAisleMinMm')") === 900 && run("assume('capacityWarnPct')") === 90, 'assume() 回傳內建值');
ok(run("assumptionBasis('coldAisleMinMm')") === '內建值 ⚠ 待確認', '依據文字：內建值 ⚠ 待確認');
ok(run("resolveAssumption('rackDefaultKw')").tag === 'builtin', '不在範圍內的假設（rackDefaultKw）不受準則影響');

console.log('案例 2：範本解析與正規化');
const parsed = run(`parseLayoutPreset(${JSON.stringify(JSON.stringify(DEMO_PRESET))})`);
ok(Object.keys(parsed.values).join(',') === 'coldAisleMinMm,hotAisleMinMm', '只留認得的鍵與正數值（丟掉 notAKey、負值）');
let threw = false; try { run("parseLayoutPreset({ schema: 'x', values: {} })"); } catch { threw = true; }
ok(threw, 'schema 不符 → 丟出錯誤');
const norm = run(`normalizeLayoutCriteria(${JSON.stringify({ preset: DEMO_PRESET, overrides: { hotAisleMinMm: 2500, bad: 1, coldAisleMinMm: 0 } })})`);
ok(norm.presetName === '示範範本' && norm.overrides.hotAisleMinMm === 2500 && Object.keys(norm.overrides).length === 1, '覆蓋值正規化：丟掉未知鍵與 0');
ok(run('normalizeLayoutCriteria(null)') === null, 'null → null（沒有設定）');

console.log('案例 3：取值順序 使用者 → 範本 → 內建');
setCrit(norm);
const c1 = run("resolveAssumption('coldAisleMinMm')");
ok(c1.value === 3000 && c1.tag === 'preset' && c1.source === '示範範本 §1', '冷通道取範本 3000 mm，出處「示範範本 §1」');
const h1 = run("resolveAssumption('hotAisleMinMm')");
ok(h1.value === 2500 && h1.tag === 'user', '熱通道使用者覆蓋 2500 mm 優先於範本 2000 mm');
const d1 = run("resolveAssumption('doorClearanceMm')");
ok(d1.value === 1500 && d1.tag === 'builtin', '範本沒給的門前淨空 → 內建 1500 mm');

console.log('案例 4：validation 依準則判定、訊息附依據');
const aisle = { id: 'HC1', type: 'hot_contain', c_type: 'cold', x: 5000, y: 5000, w: 2400, d: 8000, floor: 0 };
setCrit(null);
let r = run(`Validation.check(${JSON.stringify([aisle])})`);
ok(r.aisleViolations.length === 0, '無準則：2.4 m 冷通道 ≥ 內建 1.2 m → 通過');
setCrit(norm);
r = run(`Validation.check(${JSON.stringify([aisle])})`);
ok(r.aisleViolations.length === 1, '示範範本：2.4 m 冷通道 < 3.0 m → 不合格');
ok(r.warnings.some(w => w.code === 'aisle-width' && w.message.includes('依據：示範範本 §1')), '警告訊息附「依據：示範範本 §1」');
setCrit({ ...norm, overrides: { coldAisleMinMm: 2000 } });
r = run(`Validation.check(${JSON.stringify([aisle])})`);
ok(r.aisleViolations.length === 0, '使用者把冷通道覆蓋成 2.0 m → 通過');
setCrit(null);
r = run(`Validation.check(${JSON.stringify([{ ...aisle, w: 1000 }])})`);
ok(r.warnings.some(w => w.message.includes('依據：內建值 ⚠ 待確認')), '無準則時訊息標「依據：內建值 ⚠ 待確認」');

console.log(`\nALL LAYOUT CRITERIA TESTS PASSED（${pass} 項）`);
