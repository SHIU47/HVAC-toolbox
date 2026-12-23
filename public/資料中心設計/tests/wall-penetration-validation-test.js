// V1.9f：規則檢核（validation.js _checkPipeClash）的穿牆判定
// 載入方式同 smoke-test（vm 模擬瀏覽器全域）；window 指回全域，讓 auto_route.js 掛上 AutoRoute
const assert = require('assert');
const fs = require('fs'), vm = require('vm'), path = require('path');

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); console.log('  ✓', msg); pass++; };

const root = path.join(__dirname, '..');
const ctx = { console, Math, Date, structuredClone: o => JSON.parse(JSON.stringify(o)),
  localStorage: { getItem: () => null, setItem: () => {} },
  document: { getElementById: () => null, addEventListener: () => {} } };
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['js/schema.js', 'js/geom.js', 'js/presets.js', 'js/assumptions.js', 'js/scenes.js', 'js/objects.js', 'js/auto_route.js', 'js/validation.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
}
const run = objs => { ctx.__o = objs; return vm.runInContext('Validation.check(__o)', ctx); };

const wall = { id: 'W1', type: 'wall', label: 'WALL-01', x: 5000, y: 0, w: 200, d: 6000, h: 3000, rot: 0, floor: 0 };
const pipe = (id, pts) => ({ id, type: 'pipe', label: id, diamMm: 100, elevation: 2400, floor: 0, points: pts });

console.log('V1.9f 規則檢核穿牆判定');
const a = run([wall, pipe('P1', [{ x: 0, y: 0 }, { x: 10000, y: 0 }])]);
ok(a.pipeClashes.length === 0 && a.pipePenetrations.length === 1, '垂直貫穿 → 不算碰撞，列入 pipePenetrations');
ok(a.pipePenetrations[0].x === 5000 && a.pipePenetrations[0].z === 2400 && a.pipePenetrations[0].wallLabel === 'WALL-01', '穿牆點位置、高程、牆名正確');
ok(!a.warnings.some(w => /穿牆/.test(w.message)), '穿牆不計入 warnings（不灌大警告數）');
const b = run([wall, pipe('P2', [{ x: 5000, y: -2000 }, { x: 5000, y: 2000 }])]);
ok(b.pipeClashes.length === 1 && b.pipePenetrations.length === 0, '順著牆內走 → 碰撞');
const c = run([{ ...wall, penetrable: 'false' }, pipe('P3', [{ x: 0, y: 0 }, { x: 10000, y: 0 }])]);
ok(c.pipeClashes.length === 1 && c.pipePenetrations.length === 0, '牆設為不可穿（障礙物）→ 碰撞');
const d = run([{ id: 'PL', type: 'pillar', x: 5000, y: 0, w: 600, d: 600, h: 3000, floor: 0 }, pipe('P4', [{ x: 0, y: 0 }, { x: 10000, y: 0 }])]);
ok(d.pipeClashes.length === 1 && d.pipePenetrations.length === 0, '柱不適用穿牆規則 → 碰撞');

console.log(`\nALL WALL PENETRATION VALIDATION TESTS PASSED（${pass} 項）`);
