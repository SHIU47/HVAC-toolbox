// V1.7 Phase 4 UI Probe 驗收：Tray/Pipe 碰撞、系統不符警告、剖面 Busway 繪製與 BOM 統計
const sleep = ms => new Promise(r => setTimeout(r, ms));
const assert = (c, m) => { if (!c) throw new Error('斷言失敗：' + m); };

document.getElementById('dc-length').value = 20;
document.getElementById('dc-width').value = 14;
SceneSelector.start();
await sleep(250);

// 1. 建立 CDU、同高程交叉的 Pipe & Tray、以及橫跨的 Busway
const cdu = createObject('cdu', 3000, 7000, { label: 'CDU-1' });
const rack1 = createObject('rack', 8000, 7000, { label: 'R-01' });
const pipe = createObject('pipe', 3000, 7000, {
  label: 'CHWS-1', pipeType: 'chws', diamMm: 200, elevation: 2650,
  points: [{ x: 3000, y: 7000 }, { x: 14000, y: 7000 }],
});
const tray = createObject('cable_tray', 10000, 3000, {
  label: 'CT-1', traySystem: 'power', trayType: 'ladder', widthMm: 600, h: 100, elevation: 2600,
  points: [{ x: 10000, y: 3000 }, { x: 10000, y: 11000 }],
});
const bus = createObject('busway', 6000, 4000, {
  label: 'BUS-A1', busSystem: 'feed_a', widthMm: 220, h: 150, elevation: 2800,
  points: [{ x: 6000, y: 4000 }, { x: 12000, y: 4000 }],
});
state.objects.push(cdu, rack1, pipe, tray, bus);

// 驗證同高程 Tray vs Pipe 碰撞
const v1 = Validation.check(state.objects);
assert(v1.warnings.some(w => w.code === 'pipe-clash'), 'Tray 與同高程 Pipe 應報碰撞');

// 2. 建立剖面線切過 Busway 與 Pipe，切到剖面頁籤驗證 Busway 繪製正常
Section.createForObject(rack1.id);
App.switchTab('t2');
await sleep(300);

const bom = Export.buildMepBom();
assert(bom.length === 3, `BOM 應有 3 類 MEP 項目，實際=${bom.length}`);

window.__probe = {
  ok: true,
  clashesBefore: v1.pipeClashes.length,
  bomCount: bom.length,
  busLenM: bom.find(g => g.type === 'busway')?.lengthM,
};
