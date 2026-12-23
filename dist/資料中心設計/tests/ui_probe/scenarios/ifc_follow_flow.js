// V1.9e：匯入 IFC 後在 2D 移動／旋轉／刪除物件，web-ifc 細部 3D 幾何要跟著動
// 用法：node tests/ui_probe/probe.js tests/ui_probe/scenarios/ifc_follow_flow.js [--png out.png]
// 檔案：第一行可設 window.__ifcFile='file:///…/x.ifc' 改用外部 IFC（例：DSX POD），預設用內建小模型。
// 內建小模型：一個 40ft 貨櫃（12×2.4×2.9 m）＋貨櫃內一段管＋貨櫃 +x 端一小段偏心管（驗旋轉方向）＋貨櫃外一台機櫃。
const sleep = ms => new Promise(r => setTimeout(r, ms));
document.getElementById('dc-length').value = 40;
document.getElementById('dc-width').value = 20;
SceneSelector.start();
await sleep(300);

const box = (id, cls, name, x, y, z, w, d, h, dt) => {
  const L = [];
  const n = id * 10;
  L.push(`#${n + 1}=IFCCARTESIANPOINT((${x}.,${y}.,${z}.));`);
  L.push(`#${n + 2}=IFCAXIS2PLACEMENT3D(#${n + 1},#11,#12);`);
  L.push(`#${n + 3}=IFCLOCALPLACEMENT($,#${n + 2});`);
  L.push(`#${n + 4}=IFCRECTANGLEPROFILEDEF(.AREA.,$,#17,${w}.,${d}.);`);
  L.push(`#${n + 5}=IFCEXTRUDEDAREASOLID(#${n + 4},#14,#11,${h}.);`);
  L.push(`#${n + 6}=IFCSHAPEREPRESENTATION(#20,'Body','SweptSolid',(#${n + 5}));`);
  L.push(`#${n + 7}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${n + 6}));`);
  const args = `'${String(id).padStart(22, '0')}',$,'${name}',$,'${name}',#${n + 3},#${n + 7},'${name}'`;
  L.push(cls === 'IFCBUILDINGELEMENTPROXY' ? `#${n}=${cls}(${args},$);` : `#${n}=${cls}(${args});`);
  L.push(`#${n + 8}=IFCPROPERTYSINGLEVALUE('DeviceType',$,IFCTEXT('${dt}'),$);`);
  L.push(`#${n + 9}=IFCPROPERTYSET('${String(id).padStart(21, '0')}P',$,'Pset_AIDC_Engineering',$,(#${n + 8}));`);
  L.push(`#${n * 10 + 5}=IFCRELDEFINESBYPROPERTIES('${String(id).padStart(21, '0')}R',$,$,$,(#${n}),#${n + 9});`);
  return L.join('\n');
};
const SMALL = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]'),'2;1');
FILE_NAME('t.ifc','2026-12-03T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC2X3'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#10=IFCCARTESIANPOINT((0.,0.,0.));
#11=IFCDIRECTION((0.,0.,1.));
#12=IFCDIRECTION((1.,0.,0.));
#13=IFCDIRECTION((0.,1.));
#14=IFCAXIS2PLACEMENT3D(#10,#11,#12);
#16=IFCCARTESIANPOINT((0.,0.));
#17=IFCAXIS2PLACEMENT2D(#16,$);
#19=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,0.01,#14,#13);
#20=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#19,$,.MODEL_VIEW.,$);
#3=IFCPROJECT('0aaaaaaaaaaaaaaaaaaaaa',$,'P',$,$,$,$,(#19),#2);
${box(100, 'IFCBUILDINGELEMENTPROXY', 'Container 40ft', 0, 0, 0, 12000, 2400, 2900, 'container40')}
${box(200, 'IFCFLOWSEGMENT', 'Pipe', 0, 0, 300, 10000, 200, 200, 'pipe')}
${box(400, 'IFCFLOWSEGMENT', 'Pipe End', 5000, 0, 300, 400, 200, 200, 'pipe')}
${box(300, 'IFCFURNISHINGELEMENT', 'Rack', 0, 6000, 0, 600, 1200, 2200, 'rack')}
ENDSEC;
END-ISO-10303-21;`;

__step('load');
const text = window.__ifcFile ? await (await fetch(window.__ifcFile)).text() : SMALL;
IfcImport.loadIfcText(text, 'follow.ifc', true);
for (let i = 0; i < 60 && !IfcImport.hasWebIfc3D(); i++) await sleep(250);   // 等 web-ifc 背景解析
const c40 = state.objects.find(o => o.type === 'container40');
const rack = state.objects.find(o => o.type === 'rack');

// 3D 中某構件所有實例的外框中心（公尺，平台 3D 座標）
const bboxOf = eids => {
  const grp = Render3D.getScene().getObjectByName('web-ifc-bim-model');
  if (!grp) return null;
  const b = new THREE.Box3(), m = new THREE.Matrix4(), tmp = new THREE.Box3();
  let n = 0;
  grp.children.forEach(im => {
    if (!im.isInstancedMesh || !im.userData.eids) return;
    if (!im.geometry.boundingBox) im.geometry.computeBoundingBox();
    im.userData.eids.forEach((e, k) => { if (!eids.includes(e)) return; im.getMatrixAt(k, m); tmp.copy(im.geometry.boundingBox).applyMatrix4(m); b.union(tmp); n++; });
  });
  if (!n) return { n: 0 };
  const c = b.getCenter(new THREE.Vector3());
  return { n, x: +c.x.toFixed(3), y: +c.y.toFixed(3), z: +c.z.toFixed(3) };
};
const show3d = async () => { App.switchTab('t3'); await sleep(1500); };
const near = (a, b, t = 0.05) => Math.abs(a - b) <= t;

__step('3d-before');
await show3d();
const cEids = [c40.ifcRef.eid], pEids = [2000], eEids = [4000];   // box(id) 的構件編號 = id×10
const before = { c: bboxOf(cEids), p: bboxOf(pEids), e: bboxOf(eEids), r: bboxOf([rack.ifcRef.eid]) };

__step('move');
App.switchTab('t1'); await sleep(200);
c40.x += 5000; c40.y += 2000; c40.rot = 90;
App.redraw && App.redraw();
await show3d();
const after = { c: bboxOf(cEids), p: bboxOf(pEids), e: bboxOf(eEids), r: bboxOf([rack.ifcRef.eid]) };

__step('delete');
App.switchTab('t1'); await sleep(200);
state.objects.splice(state.objects.indexOf(rack), 1);
await show3d();
const afterDel = { r: bboxOf([rack.ifcRef.eid]) };

window.__probe = {
  attached: c40.ifcRef.attached.length,
  before, after, afterDel,
  containerFollows: !!(after.c && near(after.c.x - before.c.x, 5) && near(after.c.z - before.c.z, 2)),
  pipeFollows: !!(after.p && near(after.p.x - before.p.x, 5) && near(after.p.z - before.p.z, 2)),
  // 偏心管：匯入時在貨櫃中心 +x 5 m；2D 轉 90°（ctx.rotate(+rot)，畫布 y 朝下）後應在中心 +y 5 m＝3D +z 5 m
  offsetBefore: before.e && [+(before.e.x - before.c.x).toFixed(2), +(before.e.z - before.c.z).toFixed(2)],
  offsetAfter: after.e && [+(after.e.x - after.c.x).toFixed(2), +(after.e.z - after.c.z).toFixed(2)],
  rotationMatches2D: !!(after.e && near(after.e.x - after.c.x, 0) && near(after.e.z - after.c.z, 5)),
  rackUnchanged: !!(after.r && near(after.r.x, before.r.x) && near(after.r.z, before.r.z)),
  rackHiddenAfterDelete: afterDel.r && afterDel.r.n === 0,
};
