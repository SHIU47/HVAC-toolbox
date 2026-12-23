// V1.3 範本驗證：每個範本都能產生、機櫃方向符合通道型式、台數依 N+1、管線在範本範圍內
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = {}; const fail = [];
const check = (n, c) => { R[n] = !!c; if (!c) fail.push(n); };
document.getElementById('dc-length').value = 80; document.getElementById('dc-width').value = 60;
SceneSelector.start(); await sleep(300);
const gen = (k, p = {}) => Templates.generate(k, { ...Templates.GENERATORS[k].defaults, ...p }, 40000, 30000);
const qdcNearAisle = (o, aisleY) => {
  const cs = objConnectors({ ...o, cooling: 'liquid' });
  const q = cs.filter(c => /qdc/.test(c.type)), p = cs.find(c => c.type === 'mep-power');
  return Math.abs(q.reduce((s, c) => s + c.y, 0) / q.length - aisleY) < Math.abs(p.y - aisleY);
};
const nearestAisle = (objs, o) => objs.filter(a => a.type === 'hot_contain').reduce((a, b) => Math.abs(b.y - o.y) < Math.abs(a.y - o.y) ? b : a);
for (const k of Object.keys(Templates.GENERATORS)) {
  const objs = gen(k);
  check('gen_' + k, objs.length > 0);
}
// HAC 液冷 POD
const hp = gen('hacLiquidPod');
check('hac_backToHot', hp.filter(o => o.type === 'rack').every(o => qdcNearAisle(o, nearestAisle(hp, o).y)));
const cdus = hp.filter(o => o.type === 'cdu').length;
const liq = 16 * 132 * defaultLiquidPct('liquid') / 100;
check('hac_cduNplus1', cdus === Math.ceil(liq / 800) + 1);
check('hac_pipes', hp.filter(o => o.type === 'pipe').length === 2 && hp.filter(o => o.type === 'pipe').every(p => p.elevation === 2500));
// CAC 空冷：正面朝冷通道
const ca = gen('cacAirHall');
check('cac_frontToCold', ca.filter(o => o.type === 'rack').every(o => !qdcNearAisle(o, nearestAisle(ca, o).y)));
const crah = ca.filter(o => o.type === 'crac');
check('cac_crahCount', crah.length === Math.ceil(40 * 10 / 100) + 1 && crah.every(c => c.rot === 90));
check('cac_room', ca.some(o => o.type === 'room'));
// Fanwall：背面朝熱通道
const fw = gen('fanwallHall');
check('fw_backToHot', fw.filter(o => o.type === 'rack').every(o => qdcNearAisle(o, nearestAisle(fw, o).y)));
// 貨櫃：機櫃都在貨櫃內
const ct = gen('containerLiquid');
const box = ct.find(o => o.type === 'container40');
check('ctn_inside', ct.filter(o => o.type === 'rack' || o.type === 'cdu').every(o => Math.abs(o.x - box.x) + o.w / 2 <= box.w / 2 && Math.abs(o.y - box.y) + o.d / 2 <= box.d / 2 + 1));
// 冰水機房
const cp = gen('chillerPlant');
check('plant_counts', cp.filter(o => o.type === 'chiller').length === 3 && cp.filter(o => o.type === 'cooling_tower').length === 3 && cp.filter(o => o.type === 'pump_station').every(p => p.pumps === 4));
// 旋轉 90° 時管線節點跟著轉
const r90 = gen('drycoolerYard', { rotation: 90 });
const p0 = r90.find(o => o.type === 'pipe' && o.label === '供水總管');
check('rot90_pipe', p0 && Math.abs(p0.points[0].y - p0.points[1].y) < 1);
// 實際放進場景＋存讀不出錯
App.insertGeneratedObjects(gen('hacLiquidPod'));
App.switchTab('t3'); await sleep(1500); App.switchTab('t1');
R.errors = window.__errors || []; R.FAILED = fail;
window.__probe = R;
