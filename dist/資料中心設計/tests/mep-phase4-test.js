const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const files = [
  'js/schema.js',
  'js/geom.js',
  'js/presets.js',
  'js/assumptions.js',
  'js/scenes.js',
  'js/objects.js',
  'js/library.js',
  'js/metrics.js',
  'js/validation.js',
  'js/state.js',
  'js/export.js',
];

const ctx = {
  console, Math, Date,
  structuredClone: obj => JSON.parse(JSON.stringify(obj)),
  localStorage: { getItem: () => null, setItem: () => {} },
  window: {},
  document: { getElementById: () => null },
  App: { getState: () => ({ objects: [] }), getScene: () => ({ label: 'Test', lengthMm: 20000, widthMm: 14000 }) },
};
ctx.window = ctx;
vm.createContext(ctx);
for (const f of files) {
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
}
const { Validation, Export } = vm.runInContext('({ Validation, Export })', ctx);

console.log('1. D1: Cable Tray vs Pipe 同高程碰撞與錯開後清除');
const pipe1 = {
  id: 'p1', type: 'pipe', label: 'CHWS-1', pipeType: 'chws', diamMm: 200, elevation: 2650,
  points: [{ x: 1000, y: 5000 }, { x: 9000, y: 5000 }],
};
const tray1 = {
  id: 't1', type: 'cable_tray', label: 'CT-1', traySystem: 'power', trayType: 'ladder',
  widthMm: 600, h: 100, elevation: 2600,
  points: [{ x: 5000, y: 1000 }, { x: 5000, y: 9000 }],
};
let res = Validation.check([pipe1, tray1]);
assert(res.warnings.some(w => w.code === 'pipe-clash'), '同高程交叉的 Tray 與 Pipe 應檢出碰撞');

tray1.elevation = 3100; // 錯開高程至 3100~3200mm（Pipe 為 2550~2750mm）
res = Validation.check([pipe1, tray1]);
assert(!res.warnings.some(w => w.code === 'pipe-clash'), '高程錯開後不應再報碰撞');
console.log('  ✓ D1 Tray/Pipe 碰撞與高程錯開驗證通過');

console.log('2. D1: Busway vs Rack 碰撞');
const rack1 = ctx.createObject('rack', 4000, 4000, { label: 'R-1', h: 2200, elevation: 0 });
const bus1 = {
  id: 'b1', type: 'busway', label: 'BUS-1', busSystem: 'feed_a', widthMm: 200, h: 150, elevation: 1800,
  points: [{ x: 2000, y: 4000 }, { x: 6000, y: 4000 }],
};
res = Validation.check([rack1, bus1]);
assert(res.warnings.some(w => w.code === 'pipe-clash'), '低高程 Busway 穿過 Rack 應報碰撞');
bus1.elevation = 2800;
res = Validation.check([rack1, bus1]);
assert(!res.warnings.some(w => w.code === 'pipe-clash'), 'Busway 升高至 Rack 上方後不應報碰撞');
console.log('  ✓ D1 Busway vs Rack 碰撞驗證通過');

console.log('3. D2: 管線接到系統不符接口發出警告');
const cdu = ctx.createObject('cdu', 3000, 3000, { label: 'CDU-1' });
const conns = vm.runInContext('objConnectors', ctx)(cdu);
const chwrIdx = conns.findIndex(c => c.type === 'mep-chw-r' || c.type === 'mep-qdc-r');
assert(chwrIdx >= 0, 'CDU 應有回水接管點');
const badPipe = {
  id: 'p_bad', type: 'pipe', label: 'CHWS-BAD', pipeType: 'chws', diamMm: 150, elevation: 2400,
  points: [{ x: 3000, y: 3000 }, { x: 7000, y: 3000 }],
  startRef: { objId: cdu.id, idx: chwrIdx, type: conns[chwrIdx].type },
};
res = Validation.check([cdu, badPipe]);
assert(res.warnings.some(w => w.code === 'pipe-system-mismatch'), 'CHWS 接到 CHWR 接口應報系統不符警告');
badPipe.pipeType = 'chwr';
res = Validation.check([cdu, badPipe]);
assert(!res.warnings.some(w => w.code === 'pipe-system-mismatch'), '改為 CHWR 後不應再報系統不符');
console.log('  ✓ D2 系統不符警告驗證通過');

console.log('4. D5: MEP BOM 長度、彎頭與連接設備數手算一致');
const riserPipe = {
  id: 'p_riser', type: 'pipe', label: 'CHWS-2', pipeType: 'chws', diamMm: 200, elevation: 2400,
  points: [
    { x: 0, y: 0, z: 2400 },
    { x: 4000, y: 0, z: 2400 }, // 4m
    { x: 4000, y: 3000, z: 3400 }, // +3m 水平 +1m 垂直（90° 水平轉彎 + 垂直升降 2 彎頭）
  ],
  startRef: { objId: cdu.id, connectorId: 'chws_in' },
};
const tap1 = { id: 'tap1', type: 'busway_tap', x: 3000, y: 4000, floor: 0 };
const tap2 = { id: 'tap2', type: 'busway_tap', x: 5000, y: 4000, floor: 0 };
const bom = Export.buildMepBom([riserPipe, bus1, tap1, tap2]);
const pipeBom = bom.find(g => g.type === 'pipe');
const busBom = bom.find(g => g.type === 'busway');
assert(pipeBom && Math.abs(pipeBom.lengthM - 8.0) < 0.01, `管線總長應為 8.00m，實際=${pipeBom?.lengthM}`);
assert(pipeBom.bends === 3, `管線彎頭數應為 3（1水平+2垂直），實際=${pipeBom.bends}`);
assert(pipeBom.connectedDevices === 1, `管線連接設備數應為 1，實際=${pipeBom.connectedDevices}`);
assert(busBom && Math.abs(busBom.lengthM - 4.0) < 0.01, `Busway 總長應為 4.00m，實際=${busBom?.lengthM}`);
assert(busBom.connectedDevices === 2, `Busway 連接 Tap 數應為 2，實際=${busBom?.connectedDevices}`);
console.log('  ✓ D5 MEP BOM 統計驗證通過');

console.log('5. MEP Reducer: 管線 DN250→DN150 與橋架 600→300mm 偵測與 BOM 統計');
const findReds = vm.runInContext('findMepReducers', ctx);
const pBig = { id: 'p_big', type: 'pipe', pipeType: 'chws', diamMm: 250, elevation: 2600, points: [{ x: 1000, y: 2000 }, { x: 5000, y: 2000 }] };
const pSmall = { id: 'p_small', type: 'pipe', pipeType: 'chws', diamMm: 150, elevation: 2600, points: [{ x: 5000, y: 2000 }, { x: 9000, y: 2000 }] };
const tBig = { id: 't_big', type: 'cable_tray', traySystem: 'power', widthMm: 600, h: 100, elevation: 2800, points: [{ x: 1000, y: 5000 }, { x: 5000, y: 5000 }] };
const tSmall = { id: 't_small', type: 'cable_tray', traySystem: 'power', widthMm: 300, h: 100, elevation: 2800, points: [{ x: 5000, y: 5000 }, { x: 9000, y: 5000 }] };
const reds = findReds([pBig, pSmall, tBig, tSmall]);
assert(reds.length === 2, `應偵測出 2 個異徑大小頭，實際=${reds.length}`);
assert(reds.some(r => r.type === 'pipe' && r.sizeLarge === 250 && r.sizeSmall === 150), '應有 DN250→150 管線大小頭');
assert(reds.some(r => r.type === 'cable_tray' && r.sizeLarge === 600 && r.sizeSmall === 300), '應有 600→300mm 橋架大小頭');
const bomWithRed = Export.buildMepBom([pBig, pSmall, tBig, tSmall]);
assert(bomWithRed.some(g => g.type === 'reducer' && g.lines === 1 && g.spec.includes('250')), 'BOM 應統計管線大小頭');
assert(bomWithRed.some(g => g.type === 'reducer' && g.lines === 1 && g.spec.includes('600')), 'BOM 應統計橋架大小頭');
const dH1 = { id: 'dh1', type: 'duct', ductSystem: 'supply', shape: 'rect', widthMm: 800, h: 500, elevation: 2700, points: [{ x: 1000, y: 8000 }, { x: 5000, y: 8000 }] };
const dH2 = { id: 'dh2', type: 'duct', ductSystem: 'supply', shape: 'rect', widthMm: 800, h: 300, elevation: 2700, points: [{ x: 5000, y: 8000 }, { x: 9000, y: 8000 }] };
assert(findReds([dH1, dH2]).length === 1, '同寬不同高的矩形風管也應偵測出大小頭');
console.log('  ✓ MEP Reducer 偵測與 BOM 驗證通過');

console.log('\nALL MEP PHASE 4 TESTS PASSED!');
