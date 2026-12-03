// V1.9d Phase 2：多廳回歸場景（假資料，禁止使用 DSX 實數）
const assert = require('assert');
const Nozzles = require('../js/nozzles.js');
const PipingLoops = require('../js/piping_loops.js');
const AutoRoute = require('../js/auto_route.js');

const objects = [];

// 1. 外圍大房間（整棟）
objects.push({
  id: 'room-building', type: 'room', label: '整棟外圍',
  x: 30000, y: 25000, z: 0, w: 60000, d: 50000, h: 6000, rot: 0, floor: 0,
});

// 2. 兩個資料廳 + 兩個獨立機械走廊
objects.push(
  { id: 'room-hall-n', type: 'room', label: 'Hall-North', x: 15000, y: 25000, z: 0, w: 24000, d: 24000, h: 6000, rot: 0, floor: 0 },
  { id: 'room-mech-n', type: 'room', label: 'Mech-North', x: 15000, y: 6000, z: 0, w: 24000, d: 8000, h: 6000, rot: 0, floor: 0 },
  { id: 'room-hall-s', type: 'room', label: 'Hall-South', x: 45000, y: 25000, z: 0, w: 24000, d: 24000, h: 6000, rot: 0, floor: 0 },
  { id: 'room-mech-s', type: 'room', label: 'Mech-South', x: 45000, y: 44000, z: 0, w: 24000, d: 8000, h: 6000, rot: 0, floor: 0 }
);

// 3. 假 CDU 管口（face: rear, exitOptions: ['top', 'bottom']）
const fakeCduNozzles = [
  { circuit: 'secondary', flowDir: 'out', dnMm: 150, connType: 'sanitary_flange', face: 'rear', exitOptions: ['top', 'bottom'] },
  { circuit: 'secondary', flowDir: 'in', dnMm: 150, connType: 'sanitary_flange', face: 'rear', exitOptions: ['top', 'bottom'] },
];

// 北廳 3 台 CDU（rot: 0，在北側機械走廊）
for (let i = 0; i < 3; i++) {
  objects.push({
    id: `cdu-n-${i + 1}`, type: 'cdu', label: `CDU-N-${i + 1}`,
    x: 10000 + i * 5000, y: 6000, z: 0, w: 1200, d: 1200, h: 2200, rot: 0, kw: 2000, floor: 0,
    nozzles: Nozzles.placeNozzlesOnFace(fakeCduNozzles, { w: 1200, d: 1200, h: 2200 }, 'cdu'),
  });
}

// 南廳 3 台 CDU（rot: 180，在南側機械走廊）
for (let i = 0; i < 3; i++) {
  objects.push({
    id: `cdu-s-${i + 1}`, type: 'cdu', label: `CDU-S-${i + 1}`,
    x: 40000 + i * 5000, y: 44000, z: 0, w: 1200, d: 1200, h: 2200, rot: 180, kw: 2000, floor: 0,
    nozzles: Nozzles.placeNozzlesOnFace(fakeCduNozzles, { w: 1200, d: 1200, h: 2200 }, 'cdu'),
  });
}

// 4. 每廳 2 個 HAC + 4 排機櫃（每排 3 台液冷 100 kW + 1 台 kW=0 非液冷）
function addHallRacks(prefix, baseX) {
  const hacXs = [baseX - 4500, baseX + 4500];
  hacXs.forEach((hx, hi) => {
    objects.push({
      id: `hac-${prefix}-${hi + 1}`, type: 'hot_contain', label: `HAC-${prefix}-${hi + 1}`,
      x: hx, y: 25000, z: 0, w: 4800, d: 12000, h: 5000, rot: 0, floor: 0,
    });
    // 每個 HAC 兩側各 1 排（共 4 排）
    [-1500, 1500].forEach((dx, ri) => {
      for (let k = 0; k < 4; k++) {
        const isAir = k === 3;
        objects.push({
          id: `rack-${prefix}-${hi}-${ri}-${k}`,
          type: 'rack',
          label: `R-${prefix}-${hi}-${ri}-${k}`,
          x: hx + dx,
          y: 21000 + k * 2500,
          z: 0, w: 600, d: 1200, h: 2200, rot: 0,
          kw: isAir ? 0 : 100,
          cooling: isAir ? 'air' : 'liquid',
          floor: 0,
        });
      }
    });
  });
}
addHallRacks('N', 15000);
addHallRacks('S', 45000);

const crit = PipingLoops.normalizeCriteria({
  elevations: { tcs_s: 3200, tcs_r: 3600 },
  clearances: { pipeToPipeMm: 100, pipeToEquipMm: 150, pipeToHacMm: 100 },
  tcsUnitFlowLpmPerKw: 1.4,
  maxFrictionPaM: 380,
  velocityTiers: [{ maxDnMm: 80, maxVelocityMs: 1.6 }, { maxDnMm: null, maxVelocityMs: 2.2 }],
  fluidProps: { pg25: { rhoKgM3: 1030, nuM2s: 2.1e-6, cpKjKgK: 3.9 } },
});

const res = AutoRoute.routeTcsV2(objects, { floor: 0, criteria: crit });
const grpDecision = (res.decisions || []).find(d => d.key === 'cduGroups');
console.log('多廳回歸結果:', {
  ok: res.ok,
  groups: grpDecision?.value,
  connectedCdus: res.report?.connectedCdus,
  connectedRacks: res.report?.connectedRacks,
  deadEnds: res.report?.deadEnds,
  collisions: res.report?.collisions,
});

assert.strictEqual(grpDecision?.value, 2, `應分為 2 群，實際 ${grpDecision?.value}`);
assert.strictEqual(res.report.connectedCdus, 6, `6 台 CDU 應全數接上，實際 ${res.report.connectedCdus}`);
assert.strictEqual(res.report.unconnectedCdus.length, 0, '不應有未接 CDU');
assert.strictEqual(res.report.connectedRacks, 24, `24 台液冷機櫃應全數接上，實際 ${res.report.connectedRacks}`);
assert.strictEqual(res.report.deadEnds, 0, `死路應為 0，實際 ${res.report.deadEnds}`);
assert.strictEqual(res.report.collisions.pipePipe, 0, `pipePipe 應為 0，實際 ${res.report.collisions.pipePipe}`);
assert.strictEqual(res.report.collisions.pipeEquip, 0, `pipeEquip 應為 0，實際 ${res.report.collisions.pipeEquip}`);
assert.strictEqual(res.report.collisions.pipeHac, 0, `pipeHac 應為 0，實際 ${res.report.collisions.pipeHac}`);
assert.strictEqual(res.report.roleMismatches, 0, 'roleMismatches 應為 0');
assert.strictEqual(res.report.sizeMismatches, 0, 'sizeMismatches 應為 0');
assert.strictEqual(res.ok, true, '多廳回歸場景必須 ok === true');

// W3：所有管線相鄰兩點必須正交
for (const p of res.pipes) {
  for (let i = 0; i < p.points.length - 1; i++) {
    const a = p.points[i], b = p.points[i + 1];
    assert.ok(a.x === b.x || a.y === b.y, `W3 正交檢查失敗: ${p.label} (${a.x},${a.y}) -> (${b.x},${b.y})`);
  }
}

console.log('ALL MULTI-HALL REGRESSION TESTS PASSED!');
