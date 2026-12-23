// 單台 DSX POD 組裝（函式庫層）— 給其他專案用的入口
//
// const pod = DSX.equipment.createPOD({type:'gpu', cooler:true, powerCenter:true});
// scene.add(pod.group);
// DSX.equipment.explodePOD(pod, 1);                          // 0 = 組好、1 = 完全爆炸拆開
// DSX.equipment.explodePOD(pod, 1, d => d.cat === 'rack');   // 只拆某一類
//
// opts：type = DSX.POD_TYPES 的鍵（gpu / ew / ns / storage / cpu / lpu），預設 gpu
//       racks / floor / cabling / cooler / powerCenter：要不要建立該部分（powerCenter 預設 false）
// 回傳：
//   group  ：THREE.Group，所有零件的父層；POD 中心在原點、地面 y=0、正面（門片側）朝 +z
//   parts  ：零件清單，每個零件 userData.dsx = {id, type, index, cat, explode, base}
//   byId   ：id → 零件（例 byId['rack-8']、byId['riser-supply']）
//   racks  ：18 個機櫃位的機櫃（rack-1 … rack-18），doors：IT 貨櫃 6 片＋電力貨櫃 4 片可開門，fans：冷卻器風扇轉子
//   cooler：頂部冷卻器；powerCenter（{parts, doors}，電力貨櫃零件 pc-*）／busbar：opts.powerCenter=true 時才有；config：該 POD 型式資料
// 零件分類 cat：structure、shell、floor、piping、cabling、rack、cooler、power
// 相依：three.js r128、DSX.util、DSX.dims、DSX.tex、DSX.mat、DSX.POD_TYPES 與其他 equipment/*.js
window.DSX = window.DSX || {};
DSX.equipment = DSX.equipment || {};
(() => {
const {v3,tagPart}=DSX.util;const E=DSX.equipment;
const D=DSX.dims;
function createPOD(opts){
  opts=Object.assign({type:'gpu',racks:true,floor:true,cabling:true,cooler:true,powerCenter:false},opts);
  const config=DSX.POD_TYPES[opts.type];
  if(!config)throw new Error('未知的 POD 型式：'+opts.type);
  const group=new THREE.Group();group.name=config.name;
  const shell=E.createContainerShell();
  const parts=[...shell.parts],racks=[];
  if(opts.floor)parts.push(...E.createUnderfloor(config.slots));
  if(opts.cabling)parts.push(...E.createCabling());
  if(opts.racks)config.slots.forEach((code,k)=>{
    const i=k+1,r=E.createRack(code);r.position.set(D.slotX(i),D.RY,D.RZ);
    tagPart(r,'rack','rack',v3(0,0,3),i);r.userData.dsx.code=code;
    racks.push(r);parts.push(r);});
  // 頂部 Dry Cooler CDU（40' HC 開放框架，文件 p46）
  let cooler=null,fans=[];
  if(opts.cooler){const c=E.createDryCoolerCDU();cooler=c.group;fans=c.fans;cooler.position.y=D.H;
    tagPart(cooler,'dry-cooler','cooler',v3(0,5,0));parts.push(cooler);}
  // 800 VDC 電力貨櫃（POD 左端外側，中心 x=-12.6）＋雙母線，預設不含
  // 電力貨櫃每個零件先整體往外移 8 m，再加上自己的拆解位移（power_center.js）
  let powerCenter=null,busbar=null;const pcDoors=[];
  if(opts.powerCenter){
    powerCenter=E.createPowerCenter();
    powerCenter.parts.forEach(p=>{p.position.x+=-12.6;p.userData.dsx.explode.add(v3(-8,0,0));parts.push(p);});
    pcDoors.push(...powerCenter.doors);
    busbar=E.createBusbar(v3(-9.6,0.35,0),v3(-6.1,0.35,0));tagPart(busbar,'busbar','power',v3(-4,0,0));
    parts.push(busbar);}
  const byId={};
  parts.forEach(p=>{p.userData.dsx.base=p.position.clone();byId[p.userData.dsx.id]=p;group.add(p);});
  group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  return {group,parts,byId,racks,doors:[...shell.doors,...pcDoors],fans,cooler,powerCenter,busbar,config,type:opts.type};
}
// k：爆炸程度（0 = 原位，1 = 完整位移，可大於 1）；filter(d)：只處理符合條件的零件
function explodePOD(pod,k,filter){
  pod.parts.forEach(p=>{const d=p.userData.dsx;if(filter&&!filter(d))return;p.position.copy(d.base).addScaledVector(d.explode,k);});
}
Object.assign(E,{createPOD,explodePOD});
})();
