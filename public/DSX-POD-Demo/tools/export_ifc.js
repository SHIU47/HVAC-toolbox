// DSX POD → IFC2X3 匯出（給「資料中心設計」與 Revit／Navisworks）
// 用法：node tools/export_ifc.js [--type gpu] [--out export/DSX_GPU_POD.ifc] [--three <three.min.js r128 路徑>]
// 依據：PLAN_V4_IFC匯出.md；構件對應與屬性見 §4。
//   - 每個 DSX 零件（或 CDU 內 userData.ifc 標記的設備）輸出一個 IFC 構件，帶 Pset_AIDC_Engineering.DeviceType，
//     「資料中心設計」匯入時直接對應成平台設備；PowerKw／CoolingCapacity 會帶入 kW。
//   - 整組轉 180°：DSX 正面朝 +z，轉完後正面朝 IFC +Y，匯入平台（Y 翻轉）後正面朝畫布 -y（平台慣例）。
//   - 座標：three (x, y, z)[m] → IFC (x, -z, y)[mm]；單位 mm。
//   - 幾何：Box／Cylinder／Plane／Shape → IfcExtrudedAreaSolid；Sphere／Torus 等 → 低面數 IfcFacetedBrep。
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const TYPE = arg('type', 'gpu');
const OUT = path.resolve(arg('out', path.join(ROOT, 'export', `DSX_${TYPE.toUpperCase()}_POD.ifc`)));
const THREE_PATH = arg('three', 'C:/Users/30468/Desktop/資料中心設計/vendor/three.min.js');

// ---------- 1. 在 Node 裡載入 three.js 與 DSX 函式庫 ----------
// 貼圖用的 canvas 換成假的（IFC 不需要貼圖）
const noop = () => {};
const fakeCtx = new Proxy({}, { get: (t, k) => {
  if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop: noop });
  if (k === 'measureText') return () => ({ width: 0 });
  if (k === 'getImageData') return () => ({ data: [] });
  if (k in t) return t[k];
  return noop;
}, set: (t, k, v) => { t[k] = v; return true; } });
const fakeCanvas = () => ({ width: 1, height: 1, style: {}, getContext: () => fakeCtx, addEventListener: noop });
const ctx = { console, Math, Date, JSON, setTimeout, clearTimeout, Float32Array, Uint16Array, Uint32Array, Int32Array, Uint8Array, Array, Object };
ctx.window = ctx; ctx.self = ctx;
ctx.document = { createElement: t => (t === 'canvas' ? fakeCanvas() : { style: {} }), createElementNS: () => fakeCanvas() };
ctx.navigator = { userAgent: 'node' };
vm.createContext(ctx);
if (!fs.existsSync(THREE_PATH)) { console.error('找不到 three.js：' + THREE_PATH + '（用 --three 指定 r128 的 three.min.js）'); process.exit(1); }
vm.runInContext(fs.readFileSync(THREE_PATH, 'utf8'), ctx, { filename: 'three.min.js' });
const THREE = ctx.THREE;
if (!THREE || THREE.REVISION !== '128') console.warn('⚠ three.js 版本不是 r128：' + (THREE && THREE.REVISION));
// 載入順序同 index.html 的函式庫段
['js/core/util.js', 'js/equipment/pod_dims.js', 'js/textures/shell.js', 'js/materials.js', 'js/equipment/rack_types.js',
 'js/equipment/container_pod.js', 'js/equipment/pod_configs.js', 'js/equipment/underfloor.js', 'js/equipment/cable_tray.js',
 'js/equipment/dry_cooler_cdu.js', 'js/equipment/power_center.js', 'js/equipment/pod.js']
  .forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
const DSX = ctx.DSX, M = DSX.mat.M;

const pod = DSX.equipment.createPOD({ type: TYPE, powerCenter: true });
pod.doors.forEach(d => { d.rotation.y = 0; });          // 門關著
pod.group.rotation.y = Math.PI;                         // 正面轉向平台慣例
pod.group.updateMatrixWorld(true);

// ---------- 2. 構件清單（依 PLAN_V4 §4 對應） ----------
// element：{ id, cls, dt, name, sys, color, props, meshes:[Mesh] }
const elements = new Map();
const el = (id, info) => { if (!elements.has(id)) elements.set(id, Object.assign({ id, meshes: [], props: {} }, info)); return elements.get(id); };
const meshesOf = o => { const out = []; o.traverse(m => { if (m.isMesh && !m.isInstancedMesh) out.push(m); }); return out; };
const SRC = 'NVIDIA DSX POD Technical Overview v01';
// GPU POD 網路櫃功率（p15）：N/S 14 kW ×1、E/W 28 kW ×2；⚠ 哪一台是 N/S 文件未標，暫定第一台網路櫃
let netSeen = 0;
pod.parts.forEach(p => {
  const d = p.userData.dsx;
  if (d.cat === 'structure' || d.cat === 'shell') {
    el('it-container', { cls: 'IFCBUILDINGELEMENTPROXY', dt: 'container40', name: 'DSX POD 40ft HC IT Container', color: '#e9ebee',
      props: { Source: SRC + ' p8、p11', Note: 'ISO 40ft HC 12192×2438×2896 mm' } }).meshes.push(...meshesOf(p));
  } else if (d.type === 'raised-floor') {
    el('raised-floor', { cls: 'IFCBUILDINGELEMENTPROXY', dt: 'raised_floor', name: 'Raised Floor 高架地板', color: '#d9dde2',
      props: { heightMm: Math.round(DSX.dims.FLOOR_H * 1000), gridMm: Math.round(DSX.dims.RW * 1000), Note: '⚠ 推測：高度依 p10、p21 剖面比例估計' } }).meshes.push(...meshesOf(p));
  } else if (d.cat === 'piping') {
    // 依材質分供／回（分支群組內同時有供水與回水管）
    meshesOf(p).forEach(m => {
      const ret = m.material === M.pipeRet, sys = ret ? 'TCS 回水' : 'TCS 供水';
      const isRiser = /^riser/.test(d.type);
      el(`${d.id}-${ret ? 'r' : 's'}`, { cls: 'IFCFLOWSEGMENT', dt: 'pipe', sys, color: ret ? '#e0452c' : '#1f8fe0',
        name: `${isRiser ? 'Riser 立管' : d.type === 'branch' ? 'Rack Branch 機櫃分支' : 'Underfloor Main 地板下主管'} ${sys}${d.index != null ? ' #' + d.index : ''}`,
        props: { Location: isRiser ? '中央立管（9／10 號之間）' : '高架地板下' } }).meshes.push(m);
    });
  } else if (d.type === 'cable-tray') {
    el('cable-tray', { cls: 'IFCFLOWSEGMENT', dt: 'cable_tray', name: 'Overhead Cable Tray 機櫃頂線槽', sys: 'Fiber 光纖', color: '#e8e21c' }).meshes.push(...meshesOf(p));
  } else if (d.type === 'fiber-patch-panel') {
    el('fiber-patch', { cls: 'IFCBUILDINGELEMENTPROXY', name: 'Fiber Patch Panel 光纖配線箱', color: '#6b5440', props: { Source: SRC + ' p28' } }).meshes.push(...meshesOf(p));
  } else if (d.cat === 'rack') {
    const i = d.index, code = d.code, base = { color: '#15171b', props: { Slot: i, RackCode: code } };
    let info;
    if (code === 'G') info = { cls: 'IFCFURNISHINGELEMENT', dt: 'rack', name: `VR NVL72 GPU Rack #${i}`, props: { PowerKw: 227, Cooling_Mode: 'liquid', Liquid_Pct: 100, Note: '227 kW @MaxP（MaxQ 187、MaxLPS 156）', Source: SRC + ' p15' } };
    else if (code === 'N') { netSeen++; const ns = netSeen === 1;
      info = { cls: 'IFCFURNISHINGELEMENT', dt: 'netrack', name: `${ns ? 'N/S' : 'E/W'} Network Rack #${i}`, props: { PowerKw: ns ? 14 : 28, Cooling_Mode: 'liquid', Note: '⚠ 推測：哪一台是 N/S 文件未標', Source: SRC + ' p15' } }; }
    else if (code === 'X' && i <= 4) info = { cls: 'IFCBUILDINGELEMENTPROXY', dt: 'pdu', name: `800VDC Power Distribution Rack #${i}`, props: { Note: '⚠ 推測：p21 標示 PDU、DC + BMS' } };
    else info = { cls: 'IFCBUILDINGELEMENTPROXY', name: `Enclosed Cabinet #${i} (TBD) 封閉櫃`, props: { Note: '⚠ 文件未標示用途，匯入時請在確認畫面指定' } };
    const e = el(`rack-${i}`, Object.assign(base, info, { props: Object.assign({}, base.props, info.props) }));
    e.meshes.push(...meshesOf(p));
  } else if (d.type === 'dry-cooler') {
    // CDU 內每個零件依 userData.ifc（dry_cooler_cdu.js 的 section 標記）分構件
    p.children.forEach(ch => {
      const t = ch.userData.ifc;
      if (!t) { console.warn('⚠ CDU 有未標記的零件，歸入本體'); }
      const info = t || { id: 'cdu-body', cls: 'IFCFLOWTERMINAL', dt: 'drycooler', name: 'Dry Cooler CDU' };
      const e = el(info.id, { cls: info.cls, dt: info.dt, name: info.name, sys: info.sys,
        props: Object.assign({ Location: 'Dry Cooler CDU（IT 貨櫃上方）', Source: SRC + (info.id === 'cdu-body' ? ' p11、p46' : ' p46') }, info.props || {}) });
      e.meshes.push(...meshesOf(ch));
    });
  } else if (d.cat === 'power' && p.userData.ifc) {
    // 電力貨櫃：依 userData.ifc（power_center.js）分構件；外殼各片共用 pc-shell。內部設備皆 ⚠ 推測
    const t = p.userData.ifc;
    el(t.id, { cls: t.cls, dt: t.dt, name: t.name, color: t.id === 'pc-shell' ? '#e4e6e9' : undefined,
      props: Object.assign({ Location: '20ft 電力貨櫃', Source: SRC + ' p11、p13' }, t.props || {}) }).meshes.push(...meshesOf(p));
  } else if (d.type === 'busbar') {
    el('busbar', { cls: 'IFCFLOWSEGMENT', dt: 'busway', name: '800VDC Busway 母線', sys: '800VDC', color: '#24272c' }).meshes.push(...meshesOf(p));
  } else {
    console.warn('⚠ 未對應的零件：' + d.id);
  }
});

// ---------- 3. IFC 寫出工具 ----------
const lines = []; let nid = 1;
const add = s => { const id = nid++; lines.push(`#${id}=${s};`); return `#${id}`; };
const f = (n, dp = 2) => { const v = Math.abs(n) < 1e-9 ? 0 : n; const s = v.toFixed(dp).replace(/0+$/, ''); return s.endsWith('.') ? s : s; };
const fd = n => f(n, 6);
// 屬性數值一律帶小數位（平台解析 kW 的規則要求小數點後有數字，「227.」讀不到）
const num = v => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toFixed(3)));
const str = s => { // 非 ASCII 轉 \X2\…\X0\（同平台 ifc_export.js）
  const raw = String(s ?? ''); let out = '', hex = '';
  for (const ch of raw) { const c = ch.codePointAt(0);
    if (c >= 32 && c <= 126) { if (hex) { out += `\\X2\\${hex}\\X0\\`; hex = ''; } out += ch === "'" ? "''" : ch === '\\' ? '\\\\' : ch; }
    else { const u = c > 0xffff ? String.fromCodePoint(c) : ch; for (let i = 0; i < u.length; i++) hex += u.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0'); } }
  if (hex) out += `\\X2\\${hex}\\X0\\`; return `'${out}'`; };
const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
const guid = key => { // 依構件代號產生固定 GUID（重新匯出時 GUID 不變）
  let n = BigInt('0x' + crypto.createHash('md5').update('DSX-POD/' + TYPE + '/' + key).digest('hex')); let s = '';
  for (let i = 0; i < 22; i++) { s = B64[Number(n & 63n)] + s; n >>= 6n; } return s; };
const pt3 = v => add(`IFCCARTESIANPOINT((${f(v.x, 1)},${f(v.y, 1)},${f(v.z, 1)}))`);
const dir3 = v => add(`IFCDIRECTION((${fd(v.x)},${fd(v.y)},${fd(v.z)}))`);
// three 世界座標（m）→ IFC（mm）；方向向量同轉換但不乘 1000
const toIfc = v => new THREE.Vector3(v.x * 1000, -v.z * 1000, v.y * 1000);
const toIfcDir = v => new THREE.Vector3(v.x, -v.z, v.y).normalize();

// ---------- 4. 專案骨架（比照平台 ifc_export.js） ----------
const org = add(`IFCORGANIZATION($,'DSX POD Demo',$,$,$)`);
const appl = add(`IFCAPPLICATION(${org},'4.0','DSX POD IFC Exporter','DSXPOD')`);
const person = add(`IFCPERSON($,'','Engineer',$,$,$,$,$)`);
const pao = add(`IFCPERSONANDORGANIZATION(${person},${org},$)`);
const owner = add(`IFCOWNERHISTORY(${pao},${appl},$,.NOCHANGE.,$,$,$,${Math.floor(Date.now() / 1000)})`);
const dZ = add(`IFCDIRECTION((0.,0.,1.))`), dX = add(`IFCDIRECTION((1.,0.,0.))`), dY2 = add(`IFCDIRECTION((0.,1.))`), dX2 = add(`IFCDIRECTION((1.,0.))`);
const o3 = add(`IFCCARTESIANPOINT((0.,0.,0.))`), o2 = add(`IFCCARTESIANPOINT((0.,0.))`);
const worldAx = add(`IFCAXIS2PLACEMENT3D(${o3},${dZ},${dX})`);
const ax2 = add(`IFCAXIS2PLACEMENT2D(${o2},${dX2})`);
const ctx3d = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,0.01,${worldAx},${dY2})`);
const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx3d},$,.MODEL_VIEW.,$)`);
const uL = add(`IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)`), uA = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`),
  uV = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`), uR = add(`IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)`);
const units = add(`IFCUNITASSIGNMENT((${uL},${uA},${uV},${uR}))`);
const projName = `DSX ${pod.config.name}`;
const proj = add(`IFCPROJECT('${guid('project')}',${owner},${str(projName)},$,$,${str(projName)},$,(${ctx3d}),${units})`);
const sitePl = add(`IFCLOCALPLACEMENT($,${worldAx})`);
const site = add(`IFCSITE('${guid('site')}',${owner},'Default',$,$,${sitePl},$,$,.ELEMENT.,$,$,0.,$,$)`);
add(`IFCRELAGGREGATES('${guid('agg-site')}',${owner},$,$,${proj},(${site}))`);
const bldPl = add(`IFCLOCALPLACEMENT(${sitePl},${worldAx})`);
const bld = add(`IFCBUILDING('${guid('building')}',${owner},${str(projName)},$,$,${bldPl},$,$,.ELEMENT.,$,$,$)`);
add(`IFCRELAGGREGATES('${guid('agg-bld')}',${owner},$,$,${site},(${bld}))`);
const stPl = add(`IFCLOCALPLACEMENT(${bldPl},${worldAx})`);
const storey = add(`IFCBUILDINGSTOREY('${guid('storey')}',${owner},'1F',$,$,${stPl},$,'1F',.ELEMENT.,0.)`);
add(`IFCRELAGGREGATES('${guid('agg-storey')}',${owner},$,$,${bld},(${storey}))`);

const styleCache = new Map();
const style = hex => { if (styleCache.has(hex)) return styleCache.get(hex);
  const c = new THREE.Color(hex);
  const rgb = add(`IFCCOLOURRGB($,${fd(c.r)},${fd(c.g)},${fd(c.b)})`);
  const rend = add(`IFCSURFACESTYLERENDERING(${rgb},0.,$,$,$,$,IFCNORMALISEDRATIOMEASURE(0.5),IFCSPECULAREXPONENT(64.),.NOTDEFINED.)`);
  const ss = add(`IFCSURFACESTYLE(${str('DSX_' + hex)},.BOTH.,(${rend}))`);
  const psa = add(`IFCPRESENTATIONSTYLEASSIGNMENT((${ss}))`);
  styleCache.set(hex, psa); return psa; };
const matColor = (m, fallback) => { const mat = Array.isArray(m.material) ? m.material[0] : m.material;
  if (!mat || !mat.color) return fallback || '#8d939b';
  const hex = '#' + mat.color.getHexString();
  return (hex === '#ffffff' && mat.map) ? (fallback || '#c8ccd1') : hex; };

// ---------- 5. 幾何：Mesh → IFC 表示項目（相對構件放置點） ----------
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const stats = { swept: 0, brep: 0, tris: 0 };
function itemPlacement(m, origin, localOffset, axisLocal, refLocal) {
  // 回傳 IfcAxis2Placement3D：位置＝網格本地 localOffset 的世界點；Axis／RefDirection＝網格本地方向的世界方向
  const w = localOffset.clone().applyMatrix4(m.matrixWorld);
  const loc = toIfc(w).sub(origin);
  const rot = new THREE.Matrix3().setFromMatrix4(m.matrixWorld);
  const ax = toIfcDir(axisLocal.clone().applyMatrix3(rot)), rf = toIfcDir(refLocal.clone().applyMatrix3(rot));
  return add(`IFCAXIS2PLACEMENT3D(${pt3(loc)},${dir3(ax)},${dir3(rf)})`);
}
function extrude(profile, placement, depthMm) {
  stats.swept++;
  return add(`IFCEXTRUDEDAREASOLID(${profile},${placement},${dZ},${f(Math.max(depthMm, 1), 1)})`);
}
function brep(m, origin, geo) {
  const g = (geo || m.geometry).index ? (geo || m.geometry).toNonIndexed() : (geo || m.geometry);
  const pos = g.attributes.position, faces = [];
  const ptCache = new Map();
  const P = i => { const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
    const iv = toIfc(v).sub(origin); const k = `${iv.x.toFixed(1)},${iv.y.toFixed(1)},${iv.z.toFixed(1)}`;
    if (!ptCache.has(k)) ptCache.set(k, pt3(iv)); return ptCache.get(k); };
  for (let i = 0; i < pos.count; i += 3) {
    const a = P(i), b = P(i + 1), c = P(i + 2);
    if (a === b || b === c || a === c) continue;          // 退化三角形
    const loop = add(`IFCPOLYLOOP((${a},${b},${c}))`);
    const bound = add(`IFCFACEOUTERBOUND(${loop},.T.)`);
    faces.push(add(`IFCFACE((${bound}))`)); stats.tris++;
  }
  if (!faces.length) return null;
  stats.brep++;
  return add(`IFCFACETEDBREP(${add(`IFCCLOSEDSHELL((${faces.join(',')}))`)})`);
}
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
function meshItems(m, origin) {
  const g = m.geometry, pr = g.parameters || {};
  m.matrixWorld.decompose(_p, _q, _s);
  const sx = Math.abs(_s.x), sy = Math.abs(_s.y), sz = Math.abs(_s.z);
  switch (g.type) {
    case 'BoxGeometry': {                                  // 沿本地 y 擠出，剖面 x×z
      const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ax2},${f(pr.width * sx * 1000, 1)},${f(pr.depth * sz * 1000, 1)})`);
      return [extrude(prof, itemPlacement(m, origin, new THREE.Vector3(0, -pr.height / 2, 0), Y, X), pr.height * sy * 1000)];
    }
    case 'CylinderGeometry': {
      if (pr.thetaLength !== undefined && pr.thetaLength < Math.PI * 2 - 1e-6) return [brep(m, origin)];
      const r = (pr.radiusTop + pr.radiusBottom) / 2 * Math.max(sx, sz) * 1000;
      const prof = pr.openEnded
        ? add(`IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,${ax2},${f(r, 1)},${f(Math.min(10, r * 0.5), 1)})`)
        : add(`IFCCIRCLEPROFILEDEF(.AREA.,$,${ax2},${f(Math.max(r, 1), 1)})`);
      return [extrude(prof, itemPlacement(m, origin, new THREE.Vector3(0, -pr.height / 2, 0), Y, X), pr.height * sy * 1000)];
    }
    case 'PlaneGeometry': {                                // 薄板：沿本地 z 擠出 20 mm
      const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ax2},${f(pr.width * sx * 1000, 1)},${f(pr.height * sy * 1000, 1)})`);
      return [extrude(prof, itemPlacement(m, origin, new THREE.Vector3(0, 0, -0.01), Z, X), 20)];
    }
    case 'ShapeGeometry': {                                // 封板：本地 xy 外形，沿本地 z 擠出 10 mm
      const shapes = Array.isArray(pr.shapes) ? pr.shapes : [pr.shapes];
      return shapes.map(sh => {
        const pts = sh.extractPoints(1).shape.map(v => add(`IFCCARTESIANPOINT((${f(v.x * sx * 1000, 1)},${f(v.y * sy * 1000, 1)}))`));
        pts.push(pts[0]);
        const prof = add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${add(`IFCPOLYLINE((${pts.join(',')}))`)})`);
        return extrude(prof, itemPlacement(m, origin, new THREE.Vector3(0, 0, -0.005), Z, X), 10);
      });
    }
    case 'SphereGeometry': {                               // 降面數再轉多面體
      const lo = new THREE.SphereGeometry(pr.radius, 10, 6, pr.phiStart, pr.phiLength, pr.thetaStart, pr.thetaLength);
      return [brep(m, origin, lo)];
    }
    case 'TorusGeometry': {
      const lo = new THREE.TorusGeometry(pr.radius, pr.tube, 4, 16, pr.arc);
      return [brep(m, origin, lo)];
    }
    default: return [brep(m, origin)];
  }
}

// ---------- 6. 寫出構件 ----------
const contained = [], bySystem = new Map(), summary = {};
const box3 = new THREE.Box3(), mb = new THREE.Box3();
elements.forEach(e => {
  if (!e.meshes.length) return;
  // 世界外框（IFC 座標，mm）→ 放置點：外框底面中心，方向不旋轉（平台以放置方向判斷 rot＝0）
  box3.makeEmpty();
  e.meshes.forEach(m => { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); mb.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); box3.union(mb); });
  const a = toIfc(box3.min), b = toIfc(box3.max);
  const min = new THREE.Vector3(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z)), max = new THREE.Vector3(Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z));
  const origin = new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, min.z);
  const place = add(`IFCLOCALPLACEMENT(${stPl},${add(`IFCAXIS2PLACEMENT3D(${pt3(origin)},${dZ},${dX})`)})`);
  const items = [];
  e.meshes.forEach(m => meshItems(m, origin).filter(Boolean).forEach(it => {
    const col = (e.color && !e.cls.startsWith('IFCFLOW')) ? e.color : matColor(m, e.color);
    add(`IFCSTYLEDITEM(${it},(${style(col)}),$)`);
    items.push(it); }));
  if (!items.length) return;
  const hasBrep = items.some(id => lines[+id.slice(1) - 1].includes('IFCFACETEDBREP('));
  const rep = add(`IFCSHAPEREPRESENTATION(${body},'Body','${hasBrep ? 'SolidModel' : 'SweptSolid'}',(${items.join(',')}))`);
  const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`);
  const g = guid(e.id), nm = str(e.name), tag = str(e.id);
  const ent = e.cls === 'IFCBUILDINGELEMENTPROXY'
    ? add(`IFCBUILDINGELEMENTPROXY('${g}',${owner},${nm},$,${nm},${place},${shape},${tag},$)`)
    : add(`${e.cls}('${g}',${owner},${nm},$,${nm},${place},${shape},${tag})`);
  contained.push(ent);
  // 屬性：Pset_AIDC_Engineering（平台讀 DeviceType、PowerKw／CoolingCapacity）
  const props = Object.assign({ DeviceType: e.dt, Label: e.name, System: e.sys,
    Width_mm: Math.round(max.x - min.x), Depth_mm: Math.round(max.y - min.y), Height_mm: Math.round(max.z - min.z), Elevation_mm: Math.round(min.z) }, e.props);
  const pids = Object.entries(props).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) =>
    add(`IFCPROPERTYSINGLEVALUE(${str(k)},$,${typeof v === 'number' ? `IFCREAL(${num(v)})` : `IFCTEXT(${str(v)})`},$)`));
  const pset = add(`IFCPROPERTYSET('${guid(e.id + '/pset')}',${owner},'Pset_AIDC_Engineering',$,(${pids.join(',')}))`);
  add(`IFCRELDEFINESBYPROPERTIES('${guid(e.id + '/rel')}',${owner},$,$,(${ent}),${pset})`);
  if (e.sys) { if (!bySystem.has(e.sys)) bySystem.set(e.sys, []); bySystem.get(e.sys).push(ent); }
  const k = `${e.cls} → ${e.dt || '（未分類）'}`; summary[k] = (summary[k] || 0) + 1;
});
add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid('contain')}',${owner},$,$,(${contained.join(',')}),${storey})`);
bySystem.forEach((ents, name) => {
  const sys = add(`IFCSYSTEM('${guid('sys/' + name)}',${owner},${str(name)},$,$)`);
  add(`IFCRELASSIGNSTOGROUP('${guid('sysrel/' + name)}',${owner},$,$,(${ents.join(',')}),$,${sys})`);
});

const iso = new Date().toISOString().slice(0, 19);
const text = ['ISO-10303-21;', 'HEADER;',
  `FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]'),'2;1');`,
  `FILE_NAME(${str(path.basename(OUT))},'${iso}',('Engineer'),('DSX POD Demo'),'DSX POD IFC Exporter','','');`,
  `FILE_SCHEMA(('IFC2X3'));`, 'ENDSEC;', 'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, text);
console.log(`已輸出 ${OUT}`);
console.log(`構件 ${contained.length}、實體行數 ${lines.length}、擠出 ${stats.swept}、多面體 ${stats.brep}（三角形 ${stats.tris}）、檔案 ${(text.length / 1024 / 1024).toFixed(2)} MB`);
Object.entries(summary).sort().forEach(([k, n]) => console.log(`  ${k}: ${n}`));
