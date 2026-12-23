// 3D 模型總覽：每種實體設備各放一台（rot 0），切到 3D 截圖。window.__only 可指定類型清單；window.__cam = 'front'|'top'
const sleep = ms => new Promise(r => setTimeout(r, ms));
const only = window.__only || ['rack','netrack','crac','inrow','fanwall','sidecar','cdu','chiller','drycooler','cooling_tower','pump_station','plate_hex','buffer_tank','tank','ups','battery','pdu','genset','transformer','firecab','container20','pillar','wall','door','hot_contain','busduct'];
document.getElementById('dc-length').value = 60; document.getElementById('dc-width').value = 40;
SceneSelector.start(); await sleep(300);
const cols = Math.ceil(Math.sqrt(only.length));
only.forEach((t, i) => {
  const x = 6000 + (i % cols) * (window.__gap || 9000), y = 6000 + Math.floor(i / cols) * (window.__gap || 8000);
  state.objects.push(createObject(t, x, y, { label: t, ...(t === 'pump_station' ? { pumps: 3 } : {}), ...(t === 'rack' ? { cooling: 'liquid' } : {}) }));
});
App.redraw();
App.switchTab('t3'); await sleep(2500);
Render3D.cycleLabelMode(); Render3D.cycleLabelMode(); // 標籤隱藏
if (window.__cam) { Render3D.setCamera(window.__cam); await sleep(1500); }
window.__probe = only.length;
