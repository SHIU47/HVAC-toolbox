const fs = require('fs');
const vm = require('vm');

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
  'js/history.js',
  'js/dxf.js',
  'js/commands.js'
];

const ctx = {
  console,
  Math,
  Date,
  structuredClone: (obj) => JSON.parse(JSON.stringify(obj)),
  localStorage: { getItem: () => null, setItem: () => {} },
  window: {},
  document: { getElementById: () => null, addEventListener: () => {} },
  App: {
    setTool: (t) => console.log('    App.setTool:', t),
    toggleGrid: () => console.log('    App.toggleGrid called'),
    toggleSnap: () => console.log('    App.toggleSnap called'),
    toggleOsnap: () => console.log('    App.toggleOsnap called'),
    togglePolar: () => console.log('    App.togglePolar called'),
    toggleOrtho: () => console.log('    App.toggleOrtho called'),
    fitScene: () => console.log('    App.fitScene called'),
    switchTab: (t) => console.log('    App.switchTab:', t),
    clearAll: () => console.log('    App.clearAll called'),
    toggleLockSelected: () => console.log('    App.toggleLockSelected called'),
    getScene: () => ({ lengthMm: 100000, widthMm: 100000 })
  },
  Toast: { show: (msg, type) => console.log(`    Toast [${type}]:`, msg) }
};
vm.createContext(ctx);

for (const f of files) {
  const code = fs.readFileSync(f, 'utf8');
  vm.runInContext(code, ctx);
}

console.log('1. Snap points test:');
const snapPts = ctx.getObjectSnapPoints([{ id: 1, type: 'rack', x: 1000, y: 1000, w: 600, d: 1000, rot: 0 }]);
console.log('  Snap points count:', snapPts.length);
if (snapPts.length < 5) throw new Error('Failed snap points');

console.log('2. Polar snap test:');
const polar = ctx.snapToPolarAngle(100, 101);
console.log('  Polar snap 45deg test:', polar.snapped, polar.angleDeg);

console.log('3. Metrics test:');
const met = ctx.computeMetrics([
  { type: 'rack', kw: 15, cooling: 'liquid' },
  { type: 'rack', kw: 15, cooling: 'liquid' },
  { type: 'cdu', kw: 800, supplyT: 45, returnT: 55, coolant: 'pg25' },
  { type: 'cooling_tower', kw: 1200, flowM3h: 210, fanKw: 15 },
  { type: 'pump_station', flowM3h: 160, motorKw: 18.5, pumps: 2 },
  { type: 'plate_hex', kw: 1000 },
  { type: 'buffer_tank', volumeM3: 15, rideThroughMin: 10 }
]);
console.log('  Metrics IT Load:', met.totalRackKw, 'kW, LPM:', Math.round(met.flowLpm), 'LPM, Redundancy:', met.redundancyType);
console.log('  Primary Cooling Towers:', met.totalCoolingTowerKw, 'kW, Pumps Flow:', met.totalPumpFlowM3h, 'm3/h, HEX:', met.totalHexKw, 'kW, Buffer TES:', met.tesRideThroughMinutes, 'min');
if (met.totalCoolingTowerKw !== 1200 || met.totalPumpFlowM3h !== 160 || met.totalHexKw !== 1000 || met.tesRideThroughMinutes !== 10) {
  throw new Error('Failed primary loop metrics calculation');
}

console.log('4. DXF generation test:');
vm.runInContext("state.objects = [{ id: 'r1', type: 'rack', x: 2000, y: 2000, w: 600, d: 1000, rot: 0, label: 'R-01' }];", ctx);
const dxf = vm.runInContext("Dxf.generate()", ctx);
console.log('  DXF length:', dxf.length, 'Contains E-RACK:', dxf.includes('E-RACK'), 'Contains TABLES:', dxf.includes('TABLES'));

console.log('5. Commands CLI test:');
vm.runInContext("Commands.executeCommandLine('RACK')", ctx);
vm.runInContext("Commands.executeCommandLine('LINE')", ctx);
vm.runInContext("Commands.executeCommandLine('OSNAP')", ctx);
vm.runInContext("Commands.executeCommandLine('FIT')", ctx);
vm.runInContext("Commands.executeCommandLine('LOCK')", ctx);
console.log('  Commands CLI executed successfully.');

console.log('6. Object Lock test:');
const lockedObj = { id: 'r2', type: 'rack', locked: true };
const unlockedObj = { id: 'r3', type: 'rack', locked: false };
if (!ctx.isObjectLocked(lockedObj) || ctx.isObjectLocked(unlockedObj)) {
  throw new Error('Failed isObjectLocked assertion');
}
console.log('  isObjectLocked verified successfully.');

console.log('\nALL 6 SMOKE TESTS PASSED CLEANLY!');
