// 20' 800 VDC 電力貨櫃（SST）與雙母線（函式庫層）
// 依據：NVIDIA DSX POD Technical Overview v01 p11「35KV MV SST Power Enclosure (1:1) with 2.5MW Capacity」、「Built-in Modular BMS」；
//       p13「20ft power container」「800VDC, 2.5MW」。外尺寸 ISO 668 20'：6.058 × 2.591 × 2.438 m。
// ⚠ 推測：文件沒有內部圖或設備清單。內部依一般中壓 SST 貨櫃的構成示意：
//   35 kV 進線開關櫃 → SST 模組 ×4（每組約 625 kW，AC → 800 VDC）→ 800 VDC 直流配電櫃 → 母線；控制／保護盤＋BMS 介面；
//   氣冷（-x 端牆進風百葉、屋頂排風扇 ×2）。設備數量、尺寸、位置、冷卻方式都待廠商資料確認。
// IFC 類別一律用 IFC2X3 有的實體（IfcFlowController、IfcEnergyConversionDevice、IfcFlowSegment 等）
// createPowerCenter() → {parts, doors}
//   parts：已用 tagPart 標記（cat 'power'）的零件，座標為電力貨櫃本地（中心在原點、地面 y=0、正面門片朝 +z、+x 端接母線往 IT 貨櫃）
//          每個零件 userData.ifc = {id, cls, dt, name, desc, props}：檢視頁 hover 說明與 IFC 匯出用（外殼各片共用同一個 id）
//   doors：前側 4 片可開門（樞紐 Group，userData.dir=±1）
// createBusbar(a, b) → Group：從 a 到 b 的雙母線槽
// 相依：DSX.util、DSX.mat、DSX.tex
window.DSX = window.DSX || {};
DSX.equipment = DSX.equipment || {};
(() => {
const {box,v3,tex,tagPart}=DSX.util;const {M,shell}=DSX.mat;const X=DSX.tex;
const L=6.058,H=2.591,W=2.438,B=0.15,WH=H-B-0.06;
const PC={L,H,W};
// ---------- 材質 ----------
const sh=o=>shell(new THREE.MeshStandardMaterial(Object.assign({roughness:.55,metalness:.15},o)));
const mWall=sh({color:'#e4e6e9'}),mInner=sh({color:'#3a3d42',roughness:.8,metalness:.1});
const mBack=sh({map:X.texPower,roughness:.6,metalness:.1});
const corr=tex(256,512,(g,w,h)=>{g.fillStyle='#e4e6e9';g.fillRect(0,0,w,h);for(let x=0;x<w;x+=12){g.fillStyle='#f1f2f4';g.fillRect(x,0,5,h);g.fillStyle='#c6cacf';g.fillRect(x+5,0,2,h);}});
const mCorr=sh({map:corr});
const louverT=tex(256,512,(g,w,h)=>{g.fillStyle='#d4d7db';g.fillRect(0,0,w,h);g.fillStyle='#5b6068';for(let y=14;y<h-10;y+=14)g.fillRect(14,y,w-28,7);g.strokeStyle='#9aa0a7';g.lineWidth=6;g.strokeRect(6,6,w-12,h-12);});
const mLouver=sh({map:louverT});
const doorT=tex(256,512,(g,w,h)=>{g.fillStyle='#e7e9ec';g.fillRect(0,0,w,h);for(let x=0;x<w;x+=12){g.fillStyle='#f3f4f6';g.fillRect(x,0,5,h);g.fillStyle='#cbcfd4';g.fillRect(x+5,0,2,h);}
  g.strokeStyle='#a9aeb5';g.lineWidth=6;g.strokeRect(4,4,w-8,h-8);
  g.fillStyle='#f2c23a';g.beginPath();g.moveTo(w/2,150);g.lineTo(w/2+46,230);g.lineTo(w/2-46,230);g.closePath();g.fill();
  g.fillStyle='#22262b';g.font='bold 56px sans-serif';g.textAlign='center';g.fillText('!',w/2,222);g.font='bold 26px sans-serif';g.fillText('35 kV',w/2,272);});
const mDoor=sh({map:doorT});
const signT=tex(512,512,(g,w,h)=>{g.fillStyle='#e4e6e9';g.fillRect(0,0,w,h);for(let x=0;x<w;x+=12){g.fillStyle='#f1f2f4';g.fillRect(x,0,5,h);g.fillStyle='#c6cacf';g.fillRect(x+5,0,2,h);}
  g.fillStyle='#22262b';g.fillRect(40,120,w-80,190);g.fillStyle='#f2c23a';g.font='bold 64px sans-serif';g.textAlign='center';g.fillText('SST 2.5 MW',w/2,200);
  g.fillStyle='#e9ebee';g.font='bold 40px sans-serif';g.fillText('35 kV → 800 VDC',w/2,270);});
const mSign=sh({map:signT});
// 設備正面貼圖
const front=(draw)=>new THREE.MeshStandardMaterial({map:tex(256,640,draw),roughness:.5,metalness:.2});
const cab=(c)=>new THREE.MeshStandardMaterial({color:c,roughness:.5,metalness:.35});
const fMV=front((g,w,h)=>{g.fillStyle='#c9ccd0';g.fillRect(0,0,w,h);g.strokeStyle='#8e949b';g.lineWidth=4;g.strokeRect(6,6,w-12,h-12);g.strokeRect(6,250,w-12,h-256);
  g.fillStyle='#1d2228';g.fillRect(36,40,184,90);g.fillStyle='#5fd16a';g.fillRect(48,52,70,10);g.fillStyle='#9fd6ff';g.fillRect(48,70,150,40);   // 保護電驛螢幕
  g.strokeStyle='#d22a22';g.lineWidth=5;g.beginPath();g.moveTo(128,150);g.lineTo(128,235);g.moveTo(98,190);g.lineTo(158,190);g.stroke();     // 單線圖
  [['#d22a22',70],['#5fd16a',128],['#f2c23a',186]].forEach(([c,x])=>{g.fillStyle=c;g.beginPath();g.arc(x,160,10,0,7);g.fill();});
  g.fillStyle='#22262b';g.font='bold 40px sans-serif';g.textAlign='center';g.fillText('35 kV',128,320);g.font='22px sans-serif';g.fillText('MV INCOMER',128,352);
  g.fillStyle='#8e949b';g.fillRect(110,420,36,90);});
const fSST=front((g,w,h)=>{g.fillStyle='#2c3036';g.fillRect(0,0,w,h);g.strokeStyle='#4a4f57';g.lineWidth=4;g.strokeRect(6,6,w-12,h-12);
  g.fillStyle='#d9dde2';g.font='bold 40px sans-serif';g.textAlign='center';g.fillText('SST',128,70);g.font='22px sans-serif';g.fillText('AC → 800 VDC',128,100);
  for(let r=0;r<6;r++){const y=130+r*80;g.fillStyle='#3a3f46';g.fillRect(26,y,204,62);g.fillStyle='#1a1d21';for(let k=0;k<10;k++)g.fillRect(34+k*20,y+8,12,46);
    g.fillStyle='#7ccf22';g.fillRect(212,y+6,8,8);}});
const fDC=front((g,w,h)=>{g.fillStyle='#d6d9dd';g.fillRect(0,0,w,h);g.strokeStyle='#8e949b';g.lineWidth=4;g.strokeRect(6,6,w-12,h-12);
  g.fillStyle='#22262b';g.font='bold 34px sans-serif';g.textAlign='center';g.fillText('800 VDC',128,58);
  for(let r=0;r<8;r++)for(let c=0;c<2;c++){const x=40+c*96,y=90+r*64;g.fillStyle='#2a2e35';g.fillRect(x,y,80,48);g.fillStyle='#e8382f';g.fillRect(x+34,y+10,12,28);}});
const fCtl=front((g,w,h)=>{g.fillStyle='#c4c8ce';g.fillRect(0,0,w,h);g.strokeStyle='#8e949b';g.lineWidth=4;g.strokeRect(6,6,w-12,h-12);
  g.fillStyle='#10141a';g.fillRect(30,50,196,140);g.fillStyle='#3ec5ff';g.fillRect(44,64,120,10);g.fillStyle='#7ccf22';g.fillRect(44,86,168,40);g.fillStyle='#f2c23a';g.fillRect(44,140,80,30);
  g.fillStyle='#22262b';g.font='bold 30px sans-serif';g.textAlign='center';g.fillText('CTRL / BMS',128,240);
  for(let r=0;r<5;r++){g.fillStyle='#5b6068';g.fillRect(40,280+r*60,176,40);}});
const mCable={mv:new THREE.MeshStandardMaterial({color:'#e07a2a',roughness:.5}),dc:new THREE.MeshStandardMaterial({color:'#c8262a',roughness:.5}),
  dcN:new THREE.MeshStandardMaterial({color:'#1b1d21',roughness:.5}),tray:new THREE.MeshStandardMaterial({color:'#8d939b',roughness:.5,metalness:.5})};

// ---------- 零件資訊（hover／IFC）----------
const SRC='NVIDIA DSX POD Technical Overview v01';
const SHELL={id:'pc-shell',cls:'IFCBUILDINGELEMENTPROXY',dt:'container20',name:'800VDC Power Container (SST) 20ft 電力貨櫃',
  desc:'ISO 20\'：35 kV MV 進線 → SST → 800 VDC，2.5 MW，與 POD 1:1（p11、p13）',props:{Note:'35 kV MV SST，2.5 MW（1:1）',Source:SRC+' p11、p13'}};
const INFO={
  mv:{id:'pc-mv',cls:'IFCFLOWCONTROLLER',dt:'transformer',name:'35kV MV Incomer Switchgear / RMU 中壓進線開關櫃',
    desc:'⚠ 推測：35 kV 進線、斷路器、保護電驛。文件只寫「35 kV MV」（p11）',props:{VoltageKv:35,Note:'⚠ 推測：型式、尺寸未提供'}},
  sst:k=>({id:'pc-sst-'+k,cls:'IFCENERGYCONVERSIONDEVICE',dt:'transformer',name:'Solid-State Transformer Module SST 模組 '+k,
    desc:'⚠ 推測：4 組合計 2.5 MW（每組約 625 kW），35 kV AC → 800 VDC。文件只寫總容量 2.5 MW（p11）',props:{PowerKw:625,Note:'⚠ 推測：模組數與單組容量'}}),
  dc:{id:'pc-dc',cls:'IFCFLOWCONTROLLER',dt:'pdu',name:'800VDC Distribution Board 直流配電櫃',
    desc:'⚠ 推測：800 VDC 直流斷路器，出線經母線到 IT 貨櫃 1–4 號配電櫃（p13、p21）',props:{Note:'⚠ 推測'}},
  ctl:{id:'pc-ctl',cls:'IFCFLOWCONTROLLER',dt:'pdu',name:'Control / Protection Panel + BMS 控制保護盤',
    desc:'⚠ 推測：SST 控制、保護、通訊；文件寫 POD 內建模組化 BMS（p11）',props:{Note:'⚠ 推測'}},
  tray:{id:'pc-tray',cls:'IFCFLOWSEGMENT',dt:'busway',name:'Cable Tray (MV / DC) 電纜架',
    desc:'⚠ 推測：橘＝35 kV 電纜（開關櫃 → SST）、紅黑＝800 VDC（SST → 直流配電櫃）',props:{Note:'⚠ 推測'}},
  mvin:{id:'pc-mv-entry',cls:'IFCFLOWSEGMENT',dt:'busway',name:'35kV Cable Entry 中壓電纜進線',
    desc:'⚠ 推測：35 kV 電纜由底部進入開關櫃',props:{Note:'⚠ 推測'}},
  dcout:{id:'pc-dc-out',cls:'IFCFLOWSEGMENT',dt:'busway',name:'800VDC Busway Outlet 直流出線口',
    desc:'⚠ 推測：直流配電櫃出線，穿 +x 端牆接母線',props:{Note:'⚠ 推測'}},
  fan:k=>({id:'pc-fan-'+k,cls:'IFCFLOWMOVINGDEVICE',name:'Exhaust Fan 排風扇 '+k,desc:'⚠ 推測：SST 散熱用屋頂排風；文件沒寫電力貨櫃是氣冷或液冷',props:{Note:'⚠ 推測'}}),
  louver:{id:'pc-louver',cls:'IFCFLOWTERMINAL',name:'Intake Louver 進風百葉',desc:'⚠ 推測：端牆與前側進風百葉，搭配屋頂排風扇',props:{Note:'⚠ 推測'}},
};

function createPowerCenter(){
  const parts=[],doors=[];
  const add=(o,type,ex,info,i)=>{tagPart(o,type,'power',ex,i);o.userData.ifc=info;parts.push(o);return o;};
  // ---- 外殼：底座、角柱、屋頂、背牆、兩端牆、前側（門＋百葉＋標示板）----
  const base=box(L,B,W,M.base);base.position.y=B/2;add(base,'pc-base',v3(0,0,0),SHELL);
  const deck=box(L-0.16,0.02,W-0.16,M.deck);deck.position.y=B+0.01;add(deck,'pc-deck',v3(0,0,0),SHELL);
  [[-1,-1],[-1,1],[1,-1],[1,1]].forEach(([sx,sz],i)=>{const p=box(0.14,H-B,0.14,M.frame);p.position.set(sx*(L/2-0.07),B+(H-B)/2,sz*(W/2-0.07));add(p,'pc-post',v3(0,3.2,0),SHELL,i);});
  const roof=new THREE.Mesh(new THREE.BoxGeometry(L,0.06,W),[mWall,mWall,mWall,mInner,mWall,mWall]);roof.position.y=H-0.03;add(roof,'pc-roof',v3(0,3.2,0),SHELL);
  const back=new THREE.Mesh(new THREE.BoxGeometry(L-0.28,WH,0.05),[mWall,mWall,mWall,mWall,mInner,mBack]);back.position.set(0,B+WH/2,-(W/2-0.03));add(back,'pc-back',v3(0,0,-2.4),SHELL);
  const endL=new THREE.Mesh(new THREE.BoxGeometry(0.05,WH,W-0.28),[mInner,mLouver,mWall,mWall,mWall,mWall]);endL.position.set(-(L/2-0.03),B+WH/2,0);add(endL,'pc-end',v3(-2.2,0,0),INFO.louver,0);
  const endR=new THREE.Mesh(new THREE.BoxGeometry(0.05,WH,W-0.28),[mCorr,mInner,mWall,mWall,mWall,mWall]);endR.position.set(L/2-0.03,B+WH/2,0);add(endR,'pc-end',v3(1.0,0,0),SHELL,1);
  // 前側分段：門 D、百葉 V、標示板 S（寬度 m，合計 = L-0.28）
  const segs=[['D',0.95],['D',0.95],['V',0.85],['D',0.95],['D',0.95],['S',1.128]];
  let x=-(L/2-0.14);const z=W/2-0.03;
  segs.forEach(([t,w],i)=>{
    const m=t==='D'?mDoor:t==='V'?mLouver:mSign;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w-0.012,WH,0.05),[mWall,mWall,mWall,mWall,m,mInner]);
    if(t==='D'){const dir=doors.length%2===0?1:-1;const piv=new THREE.Group();piv.position.set(dir>0?x:x+w,B+WH/2,z);mesh.position.x=dir*w/2;piv.add(mesh);
      const hd=box(0.14,0.03,0.03,M.frame);hd.position.set(dir*(w-0.18),-0.05,0.04);piv.add(hd);
      piv.userData.dir=dir;doors.push(piv);add(piv,'pc-door',v3(0,0,2.6),SHELL,doors.length);}
    else{mesh.position.set(x+w/2,B+WH/2,z);add(mesh,'pc-front',v3(0,0,2.6),t==='V'?INFO.louver:SHELL,i);}
    x+=w;});
  // ---- 內部設備：靠背牆一排，前方留約 1.1 m 維修走道（⚠ 推測）----
  const CD=1.0,CZ=-(W/2-0.08)+CD/2,CH=2.1,y0=B+0.02;
  const cabinet=(w,fm,bodyC)=>{const b=cab(bodyC);return new THREE.Mesh(new THREE.BoxGeometry(w,CH,CD),[b,b,b,b,fm,b]);};
  const mv=cabinet(1.0,fMV,'#b9bdc2');mv.position.set(-2.38,y0+CH/2,CZ);add(mv,'pc-mv',v3(-1.2,0,1.8),INFO.mv);
  const mvin=new THREE.Group();[-0.25,0,0.25].forEach(dz=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.045,0.5,12),mCable.mv);c.position.set(0,0,dz);mvin.add(c);});
  mvin.position.set(-2.38,0.1,CZ);add(mvin,'pc-mv-entry',v3(-1.2,-0.4,1.8),INFO.mvin);
  for(let k=0;k<4;k++){const s=cabinet(0.72,fSST,'#2c3036');s.position.set(-1.46+k*0.76,y0+CH/2,CZ);add(s,'pc-sst',v3((k-1.5)*0.45,0,1.8),INFO.sst(k+1),k+1);}
  const dc=cabinet(0.8,fDC,'#c7cbd0');dc.position.set(1.66,y0+CH/2,CZ);add(dc,'pc-dc',v3(0.9,0,1.8),INFO.dc);
  const ctl=cabinet(0.52,fCtl,'#b3b8be');ctl.position.set(2.38,y0+CH/2,CZ);add(ctl,'pc-ctl',v3(1.6,0,1.8),INFO.ctl);
  // 電纜架：櫃頂，MV（橘）與 DC（紅黑）兩束
  const tray=new THREE.Group();const tl=4.6;const tb=box(tl,0.05,0.42,mCable.tray);tray.add(tb);
  const mvb=box(1.9,0.08,0.12,mCable.mv);mvb.position.set(-1.35,0.065,-0.1);const dcb=box(2.9,0.08,0.06,mCable.dc);dcb.position.set(0.6,0.065,0.1);
  const dcn=box(2.9,0.08,0.06,mCable.dcN);dcn.position.set(0.6,0.065,0.17);tray.add(mvb,dcb,dcn);
  tray.position.set(-0.05,y0+CH+0.18,CZ);add(tray,'pc-tray',v3(0,1.6,0),INFO.tray);
  // 直流出線口（+x 端牆外側，接母線）
  const out=box(0.3,0.45,0.6,M.bus);out.position.set(L/2+0.15,0.45,0);add(out,'pc-dc-out',v3(1.0,0,0),INFO.dcout);
  // 屋頂排風扇 ×2
  [-1.2,1.0].forEach((fx,i)=>{const f=new THREE.Group();const hood=box(0.9,0.3,0.9,M.fanHousing);hood.position.y=0.15;
    const top=new THREE.Mesh(new THREE.CylinderGeometry(0.36,0.36,0.04,24),M.blade);top.position.y=0.32;f.add(hood,top);
    f.position.set(fx,H,-0.2);add(f,'pc-fan',v3(0,3.6,0),INFO.fan(i+1),i+1);});
  parts.forEach(p=>p.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}}));
  return {parts,doors};
}
function createBusbar(a,b){
  const bd=b.clone().sub(a),bl=bd.length();
  const bus=new THREE.Group();[-0.24,0.24].forEach(o=>{const b=box(bl,0.16,0.34,M.bus);b.position.z=o;const lip=box(bl,0.03,0.38,M.frame);lip.position.set(0,0.09,o);bus.add(b,lip);});
  bus.position.copy(a).add(b).multiplyScalar(0.5);bus.position.y=0.1;bus.rotation.y=Math.atan2(-bd.z,bd.x);
  return bus;
}
Object.assign(DSX.equipment,{createPowerCenter,createBusbar,POWER_CENTER_DIMS:PC});
})();
