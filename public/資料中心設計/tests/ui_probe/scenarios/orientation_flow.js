// 正背面一致性（V1.3 Phase 1）：範本產生的機櫃，液冷 QDC 要在熱通道側、正面（電力進線側）在外側
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = {}; const fail = [];
const check = (n, c) => { R[n] = !!c; if (!c) fail.push(n); };
document.getElementById('dc-length').value = 40; document.getElementById('dc-width').value = 30;
SceneSelector.start(); await sleep(300);
const near = (o, aisle) => {            // QDC 平均位置與正面（power）到熱通道中心線的距離
  const cs = objConnectors(o);
  const q = cs.filter(c => /qdc/.test(c.type)), p = cs.find(c => c.type === 'mep-power');
  const dq = Math.abs(q.reduce((s, c) => s + c.y, 0) / q.length - aisle.y);
  const dp = Math.abs(p.y - aisle.y);
  return dq < dp;
};
const gen = (key, params) => Templates.generate(key, { ...Templates.GENERATORS[key].defaults, ...params }, 20000, 15000);
const nv = gen('nvl72Pod', {});
const hacs = nv.filter(o => o.type === 'hot_contain' && o.c_type !== 'cold');
const liq = nv.filter(o => o.type === 'rack' && o.cooling === 'liquid');
check('nvl72HasHac', hacs.length >= 1 && liq.length > 0);
check('nvl72QdcOnHotAisle', liq.every(o => near(o, hacs.reduce((a, b) => Math.abs(b.y - o.y) < Math.abs(a.y - o.y) ? b : a))));
// 冷通道 POD：正面朝冷通道（QDC 在外側）
const ai = gen('aiPod', {});
const cac = ai.find(o => o.type === 'hot_contain');
check('aiPodFrontOnColdAisle', ai.filter(o => o.type === 'rack').every(o => !near({ ...o, cooling: 'liquid' }, cac)));
// 翻面 180°
const r0 = createObject('rack', 5000, 5000, {}); state.objects.push(r0);
selectObject(r0.id); App.flipSelected();
check('flip180', findObject(r0.id).rot === 180);
History.undo(); check('flipUndo', (findObject(r0.id).rot || 0) === 0);
R.errors = window.__errors || []; R.FAILED = fail;
window.__probe = R;
