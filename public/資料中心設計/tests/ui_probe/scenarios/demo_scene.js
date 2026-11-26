// 共用示範場景：30×20 m，40 呎貨櫃＋8 台液冷機櫃＋CDU＋CRAH＋冰機等。
// 用 window.__view 指定要停在哪個畫面：'home' | 'layout' | 'menu' | 'dialog' | 'section' | '3d'
const sleep = ms => new Promise(r => setTimeout(r, ms));
const view = window.__view || new URLSearchParams(location.search).get('view') || 'layout';
document.getElementById('dc-length').value = 30; document.getElementById('dc-width').value = 20;
SceneSelector.start(); await sleep(300);
const add = (t, x, y, o) => { const ob = createObject(t, x, y, o || {}); state.objects.push(ob); return ob; };
add('container40', 15000, 10000, { label: 'CTN-40' });
for (let i = 0; i < 8; i++) add('rack', 10500 + i * 700, 9400, { cooling: 'liquid', kw: 80, label: 'R-0' + (i + 1) });
add('cdu', 16500, 11000, { label: 'CDU-01' });
add('crac', 3000, 3000, { label: 'CRAH-01' }); add('crac', 3000, 6000, { label: 'CRAH-02' });
add('chiller', 25000, 16000, { label: 'CH-01' }); add('pump_station', 20000, 16000, { label: 'P-01' });
add('cooling_tower', 27000, 4000, { label: 'CT-01' }); add('ups', 5000, 16000, { label: 'UPS-01' });
add('fanwall', 22000, 3000, { label: 'FW-01' });
add('rack', 7000, 10000, { locked: true, label: 'R-LK' });
state.objects.push({ ...createObject('pipe', 0, 0, {}), points: [{ x: 2000, y: 12500 }, { x: 24000, y: 12500 }, { x: 24000, y: 15000 }], pipeType: 'chws', diamMm: 200 });
App.fitScene(); App.redraw();
if (view === 'home') { ProjectManager.goHome(); }
if (view === 'menu') { document.getElementById('file-menu').classList.remove('hidden'); }
if (view === 'dialog') { App.addFloor(); }
if (view === 'section') { state.cut = { p1: { x: 0, y: 10000 }, p2: { x: 30000, y: 10000 } }; App.switchTab('t2'); }
if (view === '3d') { App.switchTab('t3'); await sleep(2500); }
await sleep(400);
window.__probe = { view, objects: state.objects.length };
