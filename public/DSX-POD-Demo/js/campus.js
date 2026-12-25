// AIDC 貨櫃群配置頁（campus.html）：用 DSX POD 組成 32K GPU 參考叢集
// 依據：NVIDIA DSX POD Technical Overview v01 — p15 SU＝7 GPU 櫃、>64 SU 才需 shuffle box；p40 每 16 台 GPU POD 配 1 台 E/W Spine POD（數量比例）；
//       p17、p44 E/W 為全叢集共用的兩層 leaf–spine：每台 GPU POD 8 條 1152F，4 台 E/W POD 各 2 條，E/W POD 之間不互連；
//       p34 N/S Core 兩台做 HA（32K GPU 配置）；p11 各 POD 功率、2.5 MW SST 電力貨櫃（1:1）、2 MW Dry Cooler；p13 GPU POD MaxP／MaxQ／MaxLPS
// 排法（⚠ 本頁假設）：4 個運算群（16SU Group，N/S 網路的分群單位）2×2 排列，中間一欄為核心區
//   （N/S Core A 在北端、B 在南端；中段 Storage、4 台 E/W Spine POD、CPU；E/W 集中放核心區，各群距離相近）。
//   每群兩排各 9 個位置、POD 長邊相鄰；兩排第 5 位留空作光纖匯流點；右排鏡像，IT 端都朝中間車道。
// POD 用簡化方塊：40' HC IT 貨櫃＋上層 40' HC Dry Cooler CDU＋20' SST 電力貨櫃（ISO 668 尺寸，與 index.html 的模型相同間距）
// 互動（V5 Phase 4–5）：容量總覽（MaxP／MaxQ／MaxLPS）、呼吸燈表現運作狀態（光纖／電力色帶明暗起伏、CDU 頂面排熱光∝負載）、
//   導覽 7 步、hover／點選飛近、N/S Core A 故障模擬。呼吸燈只表達「在運作、相對大小」，不是實際流量。
// 相依：three.js r128、OrbitControls、DSX.POD_TYPES
(() => {
const T=DSX.POD_TYPES;
// ---------- 尺寸（m） ----------
const L40=12.192,H40=2.896,W=2.438,L20=6.058,H20=2.591,BUS=3.48;   // BUS：IT 與電力貨櫃間距（同 pod.js：中心 -12.6）
const U=L40+BUS+L20;                       // 一台 POD 含電力貨櫃總長 ≈ 21.73 m
const IT_X=U/2-L40/2,SST_X=-U/2+L20/2;     // POD 本地座標：IT 端朝 +x
const GPU_PER_POD=7*72;                    // ⚠ 每櫃 72 GPU 依 NVL72 命名
const SST_MW=2.5,CDU_MW=2;                 // p11
// 負載模式：GPU POD 依 p13 三種功率；其他 POD 文件只有單一值（p11），三種模式相同
const MODES=[{id:'maxp',name:'MaxP'},{id:'maxq',name:'MaxQ'},{id:'maxlps',name:'MaxLPS'}];
let modeIdx=0;
const TYPES={
  gpu:{name:'GPU POD',short:'GPU',color:'#7ccf22',kw:T.gpu.breakdown.total},
  ew:{name:'E/W Spine POD',short:'E/W SPINE',color:'#a98bff',kw:[413,413,413]},
  ns:{name:'N/S Core POD',short:'N/S CORE',color:'#7fb6ff',kw:[336,336,336]},
  storage:{name:'Storage POD',short:'STORAGE',color:'#3fd6c4',kw:[390,390,390]},
  cpu:{name:'CPU POD',short:'CPU',color:'#ff9440',kw:[1800,1800,1800]},
};
const kwOf=(t,m=modeIdx)=>TYPES[t].kw[m];
const P={storage:2,cpu:2,side:3,aisle:8,gap:15};

// ---------- 渲染器 ----------
const canvas=document.getElementById('scene');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;let shadowSig='';
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();scene.background=new THREE.Color('#06080a');scene.fog=new THREE.Fog('#06080a',300,900);
const camera=new THREE.PerspectiveCamera(40,1,0.5,2000);
const controls=new THREE.OrbitControls(camera,canvas);controls.enableDamping=true;controls.maxPolarAngle=Math.PI*0.49;controls.maxDistance=700;
const hemi=new THREE.HemisphereLight('#dfe8f5','#15110c',0.55);scene.add(hemi);
const sun=new THREE.DirectionalLight('#fff3e2',0.95);sun.position.set(80,140,100);sun.castShadow=true;sun.shadow.mapSize.set(4096,4096);
Object.assign(sun.shadow.camera,{left:-160,right:160,top:160,bottom:-160,near:10,far:480});sun.shadow.bias=-0.0005;scene.add(sun);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(2000,2000),new THREE.MeshStandardMaterial({color:'#050608',roughness:.95}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);

// ---------- 貼圖與材質 ----------
function ctex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;return t;}
const FONT='"Microsoft JhengHei","PingFang TC",system-ui,sans-serif';
const sideTex=ty=>ctex(1024,244,(g,w,h)=>{g.fillStyle='#e6e8e5';g.fillRect(0,0,w,h);
  g.fillStyle='rgba(0,0,0,.07)';for(let x=0;x<w;x+=12)g.fillRect(x,0,5,h);
  g.fillStyle=TYPES[ty].color;g.fillRect(0,h-46,w,46);
  g.fillStyle='#14171b';g.font=`700 92px ${FONT}`;g.textBaseline='middle';g.fillText(TYPES[ty].short,40,(h-46)/2+4);});
const MAT={};
const plain=c=>new THREE.MeshStandardMaterial({color:c,roughness:.6,metalness:.2});
const endM=plain('#d9dcd8'),roofM=plain('#c9ccc8');
Object.keys(TYPES).forEach(ty=>{const s=new THREE.MeshStandardMaterial({map:sideTex(ty),roughness:.6,metalness:.15});MAT[ty]=[endM,endM,roofM,roofM,s,s];});
const failM=new THREE.MeshStandardMaterial({color:'#ff3b30',emissive:'#ff2a1f',emissiveIntensity:.6,roughness:.5});
const FAIL_MAT=[failM,failM,failM,failM,failM,failM];
const cduSide=new THREE.MeshStandardMaterial({map:ctex(1024,244,(g,w,h)=>{g.fillStyle='#5b6169';g.fillRect(0,0,w,h);
  g.fillStyle='#454a51';for(let x=0;x<w;x+=6)g.fillRect(x,14,3,h-28);g.fillStyle='#9aa1a9';
  for(let x=0;x<w;x+=w/10)g.fillRect(x,0,8,h);g.fillRect(0,0,w,12);g.fillRect(0,h-12,w,12);}),roughness:.7,metalness:.35});
// CDU 頂面：風扇圖；排熱呼吸光用 emissive（每種 POD 一份材質，亮度∝該型 IT 負載）
const fanTex=ctex(1024,256,(g,w,h)=>{g.fillStyle='#8a9098';g.fillRect(0,0,w,h);
  for(let r=0;r<2;r++)for(let k=0;k<10;k++){const cx=w/20+k*w/10,cy=h/4+r*h/2;g.fillStyle='#2c3036';g.beginPath();g.arc(cx,cy,44,0,7);g.fill();
    g.strokeStyle='#666c74';g.lineWidth=3;for(let a=0;a<4;a++){g.beginPath();g.moveTo(cx,cy);g.lineTo(cx+40*Math.cos(a*1.57+.4),cy+40*Math.sin(a*1.57+.4));g.stroke();}}});
const fanGlow=ctex(1024,256,(g,w,h)=>{g.fillStyle='#000';g.fillRect(0,0,w,h);
  for(let r=0;r<2;r++)for(let k=0;k<10;k++){const cx=w/20+k*w/10,cy=h/4+r*h/2,gr=g.createRadialGradient(cx,cy,4,cx,cy,46);
    gr.addColorStop(0,'#fff');gr.addColorStop(0.75,'#ddd');gr.addColorStop(1,'#000');g.fillStyle=gr;g.beginPath();g.arc(cx,cy,46,0,7);g.fill();}});
const CDU_TOP={},CDU_MAT={};
const cduSideGray=plain('#7d848c'),cduBottom=plain('#5b6169');
Object.keys(TYPES).forEach(ty=>{CDU_TOP[ty]=new THREE.MeshStandardMaterial({map:fanTex,emissiveMap:fanGlow,emissive:'#ff6a1a',emissiveIntensity:0,roughness:.6,metalness:.3});
  CDU_MAT[ty]=[cduSideGray,cduSideGray,CDU_TOP[ty],cduBottom,cduSide,cduSide];});
const sstSide=new THREE.MeshStandardMaterial({map:ctex(512,220,(g,w,h)=>{g.fillStyle='#c9cdd2';g.fillRect(0,0,w,h);
  g.fillStyle='rgba(0,0,0,.1)';for(let x=0;x<w;x+=10)g.fillRect(x,0,4,h);g.fillStyle='#e0b23a';g.fillRect(0,h-30,w,30);
  g.fillStyle='#22262b';g.font=`700 54px ${FONT}`;g.textBaseline='middle';g.fillText('SST 2.5 MW',28,(h-30)/2+2);}),roughness:.6,metalness:.2});
const SST_MAT=[plain('#bfc3c8'),plain('#bfc3c8'),plain('#d4d7db'),plain('#bfc3c8'),sstSide,sstSide];
const busM=new THREE.MeshStandardMaterial({color:'#3a3f46',roughness:.6,metalness:.2,emissive:'#ffb020',emissiveIntensity:0});
const G40=new THREE.BoxGeometry(L40,H40,W),G20=new THREE.BoxGeometry(L20,H20,W),GBUS=new THREE.BoxGeometry(BUS,0.3,0.8);
// 精細外觀（js/fine/campus_fine.js）：CDU、母線方塊改到圖層 1（只供點選），畫面顯示疊上去的細部；CDU 頂蓋板沿用排熱發光材質
DSX.fine.mats.o.envMap=DSX.fine.environment(renderer);
const GLID=new THREE.BoxGeometry(L40-1.3,0.06,W-0.12);
function refine(it,cdu,sst,bus){const K=DSX.fine.campus;[cdu,bus].forEach(m=>{m.layers.set(1);m.castShadow=false;});
  it.add(K.it());sst.add(K.sst());bus.add(K.bus());cdu.add(K.cdu());
  const lid=new THREE.Mesh(GLID,cdu.material);lid.position.set(-0.5,H40/2-0.09,0);lid.castShadow=true;lid.raycast=()=>{};cdu.add(lid);}

// 線材：地面帶狀（E/W 綠、N/S 藍、電力黃）；呼吸燈在 tick 改顏色亮度。選中 POD 的線換亮色；故障時通往 Core A 的線變暗紅
const bm=c=>new THREE.MeshBasicMaterial({color:c,toneMapped:false});
const BASE={ew:new THREE.Color('#7ccf22'),ns:new THREE.Color('#4f8dff'),nsB:new THREE.Color('#9cc8ff'),power:new THREE.Color('#f2b51d')};
const LM={ew:bm('#7ccf22'),ns:bm('#4f8dff'),power:bm('#f2b51d')};
const LM_B=bm('#9cc8ff');           // 故障時通往 Core B 的線
const LM_HI={ew:bm('#e4ffb8'),ns:bm('#ffffff')};
const LM_DEAD=bm('#4a1512');
const LW={ew:0.45,ns:0.45,power:0.6},LY={ew:0.06,ns:0.12,power:0.03};

// ---------- 建立園區 ----------
let deploy=null,campus=null,site=null,pods=[],lines={ew:[],ns:[],power:[]},zones=[],coolers=[],labels=[],extent={w:0,d:0},layout={};
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
function mkLine(pts,kind,host,opt){const l=new THREE.Group();l.userData.kind=kind;l.userData.to=opt&&opt.to||null;
  for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);if(len<0.01)continue;
    const m=new THREE.Mesh(new THREE.BoxGeometry(len+LW[kind],0.04,LW[kind]),LM[kind]);
    m.position.set((a.x+b.x)/2,LY[kind]+(a.y>0.45?0.02:0),(a.z+b.z)/2);m.rotation.y=-Math.atan2(dz,dx);l.add(m);}
  campus.add(l);lines[kind].push(l);if(host)host.lines.push(l);return l;}
const setLineMat=(l,mat)=>l.children.forEach(m=>m.material=mat);
function mkPOD(type,x,z,mirror,info){
  const g=new THREE.Group();g.position.set(x,0,z);if(mirror)g.rotation.y=Math.PI;
  const it=new THREE.Mesh(G40,MAT[type]);it.position.set(IT_X,H40/2,0);
  const cdu=new THREE.Mesh(G40,CDU_MAT[type]);cdu.position.set(IT_X,H40*1.5,0);coolers.push(cdu);
  const sst=new THREE.Mesh(G20,SST_MAT);sst.position.set(SST_X,H20/2,0);
  const bus=new THREE.Mesh(GBUS,busM);bus.position.set(SST_X+L20/2+BUS/2,0.15,0);
  [it,cdu,sst,bus].forEach(m=>{m.castShadow=m.receiveShadow=true;g.add(m);});
  refine(it,cdu,sst,bus);
  campus.add(g);g.updateMatrixWorld(true);
  const s=mirror?-1:1;
  const pod=Object.assign({type,group:g,it,lines:[],s,inner:v(x+s*U/2,0,z),outer:v(x-s*U/2,0,z)},info);
  g.traverse(o=>{o.userData.pod=pod;});pods.push(pod);return pod;
}
function mkZone(x0,x1,z0,z1,color,text){
  const m=new THREE.Mesh(new THREE.PlaneGeometry(x1-x0,z1-z0),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.05,depthWrite:false}));
  m.rotation.x=-Math.PI/2;m.position.set((x0+x1)/2,0.02,(z0+z1)/2);
  const e=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([v(x0,.05,z0),v(x1,.05,z0),v(x1,.05,z1),v(x0,.05,z1)]),new THREE.LineBasicMaterial({color,transparent:true,opacity:.35}));
  campus.add(m,e);zones.push(m,e);if(text)labels.push({text,pos:v(x0+8,0,z0),cls:'zone',color});}

function build(){
  if(deploy&&deploy.active)deploy.stop();
  if(campus){scene.remove(campus);campus.traverse(o=>{if(o.geometry&&![G40,G20,GBUS,GLID].includes(o.geometry)&&!o.userData.fine)o.geometry.dispose();});}
  campus=new THREE.Group();scene.add(campus);pods=[];lines={ew:[],ns:[],power:[]};zones=[];coolers=[];labels=[];
  const pitch=W+P.side,GD=8*pitch+W,GW=2*U+P.aisle;          // 一群：兩排 × 9 位
  const gx=GW/2+P.gap+U/2,gz=GD/2+P.gap/2;                   // 群中心
  const laneX=U/2+P.gap/2;                                   // 核心區兩側光纖走廊
  const zA=-(gz+GD/2)+W/2,zB=-zA;                            // N/S Core A 在北端、B 在南端
  // 核心區
  const ns=[mkPOD('ns',0,zA,false,{zone:'核心區',tag:'N/S Core A',core:'A'}),mkPOD('ns',0,zB,false,{zone:'核心區',tag:'N/S Core B',core:'B'})];
  const mid=[...Array(P.storage).fill('storage'),'ew','ew','ew','ew',...Array(P.cpu).fill('cpu')],no={};
  mid.forEach((ty,i)=>{const z=(i-(mid.length-1)/2)*pitch;mkPOD(ty,0,z,false,{zone:'核心區',tag:TYPES[ty].name+' '+(no[ty]=(no[ty]||0)+1)});});
  const ewPods=pods.filter(p=>p.type==='ew');
  mkZone(-U/2-3,U/2+3,zA-W/2-3,zB+W/2+3,'#7fb6ff',null);labels.push({text:'核心區',pos:v(0,0,zA/2),cls:'zone',color:'#7fb6ff'});
  ns.forEach(n=>labels.push({text:n.core==='A'?'Core A':'Core B',pos:v(0,H40*2+1,n.group.position.z),cls:'pod',core:n.core}));
  // 4 個運算群
  let gpuNo=0;const groups=[],vaults=[];
  [[-gx,-gz],[gx,-gz],[-gx,gz],[gx,gz]].forEach(([cx,cz],gi)=>{
    const ax=cx-(U/2+P.aisle/2),bx=cx+(U/2+P.aisle/2),hub=v(cx,0,cz),yE=0.25,yN=0.4;
    const laneE=cx-1.2,laneN=cx+1.2,members=[];
    for(let k=0;k<9;k++){const z=cz+(k-4)*pitch;
      [[ax,false],[bx,true]].forEach(([x,mir])=>{
        if(k===4)return;
        const p=mkPOD('gpu',x,z,mir,{zone:'運算群 '+(gi+1),tag:'GPU POD '+(++gpuNo)});members.push(p);
        const i=p.inner;
        mkLine([v(i.x,yE,z),v(laneE,yE,z),v(laneE,yE,cz)],'ew',p);
        mkLine([v(i.x,yN,z),v(laneN,yN,z),v(laneN,yN,cz),v(hub.x,yN,cz)],'ns',p);});}
    // E/W 幹線：本群匯流點 → 核心區 4 台 E/W POD（每台 GPU POD 對每台 E/W 各 2 條 1152F，⚠ 路由示意）
    const sxE=Math.sign(cx),lxE=sxE*(laneX-2);
    ewPods.forEach((e,j)=>{const ze=e.group.position.z,zc=(j-1.5)*1.2+Math.sign(cz)*2;
      const l=mkLine([v(laneE,yE,cz),v(laneE,yE,zc),v(lxE,yE,zc),v(lxE,yE,ze),v(sxE*U/2,yE,ze)],'ew',e);members.forEach(m=>m.lines.push(l));});
    // 光纖匯流點（右排第 5 位，⚠ 示意）
    const vault=new THREE.Mesh(new THREE.CylinderGeometry(1.2,1.2,0.5,20),new THREE.MeshStandardMaterial({color:'#7fb6ff',emissive:'#1d3a66',roughness:.4}));
    vault.position.set(cx,0.25,cz);campus.add(vault);vaults.push(vault);
    // 匯流點 → 核心區 A／B（N/S＋OOB trunk）
    const sx=Math.sign(cx),lx=sx*laneX;
    [['A',zA],['B',zB]].forEach(([c,zt])=>mkLine([v(cx,0.5,cz),v(cx,0.5,0),v(lx,0.5,0),v(lx,0.5,zt),v(sx*U/2,0.5,zt)],'ns',null,{to:c}));
    mkZone(cx-GW/2-3,cx+GW/2+3,cz-GD/2-3,cz+GD/2+3,'#7ccf22','運算群 '+(gi+1));
    groups.push({cx,cz,GW,GD});
  });
  // Storage／CPU → A／B
  pods.filter(p=>p.type==='storage'||p.type==='cpu'||p.type==='ew').forEach(p=>{const z=p.group.position.z;
    [['A',zA],['B',zB]].forEach(([c,zt])=>mkLine([v(U/2,0.5,z),v(laneX,0.5,z),v(laneX,0.5,zt),v(U/2,0.5,zt)],'ns',p,{to:c}));});
  // 永久工程與 35 kV 電力（⚠ 示意，見 fine/site.js）：北側變電站 → 各排電力貨櫃外側饋線 → 每台 SST
  // 環路離 POD 區 38 m：退後吊裝時，最後一排的吊車與板車站在環路內側，且板車留有兩個 11 m 半徑轉彎的長度
  const RZ=gz+GD/2+38,RX=gx+GW/2+11,zSub=-(RZ+16),nTx=DSX.site.txCount(pods.length);
  site=DSX.site.build(campus,pods,{RX,RZ,lane:laneX,acc:RZ+170,zSub,nTx,subHw:nTx*8+8},{IT_X,SST_X});
  const sub=site.sub.wires;
  labels.push({text:'161/35 kV 變電站 ⚠',pos:v(0,15,zSub-20),cls:'zone',color:'#f2c23a'});
  const feeders=new Map();
  pods.forEach(p=>{const s=Math.sign(p.outer.x-p.inner.x),fx=p.outer.x+s*1.5;const key=fx.toFixed(2);
    if(!feeders.has(key))feeders.set(key,{x:fx,zs:[]});feeders.get(key).zs.push(p.group.position.z);
    mkLine([v(fx,0.1,p.group.position.z),v(p.outer.x,0.1,p.group.position.z)],'power');});
  feeders.forEach(f=>{const zMax=Math.max(...f.zs);mkLine([v(f.x>0?20:-20,0.1,zSub+7),v(f.x,0.1,zSub+7),v(f.x,0.1,zMax)],'power');});
  // 範圍
  const xs=pods.flatMap(p=>[p.inner.x,p.outer.x]),zs=pods.map(p=>p.group.position.z);
  extent={w:Math.max(...xs)-Math.min(...xs),d:Math.max(...zs)-Math.min(...zs)+W};
  layout={vaults,RX,RZ,laneX,groups,zA,zB,zSub,sub,gx,gz,feeders:[...feeders.values()],pitch};
  applyLayers();renderStats();renderLabels();pick(null);setFail(failA);
}

// ---------- 呼吸燈 ----------
// b(t)：0–1 的平滑起伏；每一層週期不同（E/W 1.6 s、N/S 2.4 s、電力 3.2 s、排熱約 3.6 s）
const breath=(t,period,ph=0)=>0.5-0.5*Math.cos((t/period+ph)*Math.PI*2);
function updateBreath(time){
  const lf=loadFactor();
  [['ew',1.6],['ns',2.4],['power',3.2]].forEach(([k,per])=>{
    const f=focusKind&&focusKind!==k?0.22:1;      // 導覽聚焦時其他層變暗
    const b=breath(time,k==='power'?per/(0.6+0.4*lf):per);
    LM[k].color.copy(BASE[k]).multiplyScalar(f*(0.3+0.7*b));});
  LM_B.color.copy(BASE.nsB).multiplyScalar(0.45+0.55*breath(time,1.1));   // 故障時通往 B：較亮、較快
  // 排熱：CDU 頂面橘光，亮度∝該型負載／2 MW
  const heatOn=on('heat')&&(!focusKind||focusKind==='heat');
  Object.keys(CDU_TOP).forEach(ty=>{const load=kwOf(ty)/(CDU_MW*1000);
    CDU_TOP[ty].emissiveIntensity=heatOn?load*(0.2+0.8*breath(time,3.6/(0.6+load*0.6))):0;});
  // 電力：變電站、母線
  const pw=(on('power')&&!focusKind)||focusKind==='power';
  layout.sub.material.emissiveIntensity=pw?0.4+0.9*breath(time,3.2):0;busM.emissiveIntensity=pw?0.7*breath(time,3.2,0.3):0;
  failM.emissiveIntensity=0.25+0.75*breath(time,0.9);
}

// ---------- 統計與容量 ----------
const $=id=>document.getElementById(id);
const fmt=n=>n.toLocaleString('en-US');
const counts=()=>{const c={};pods.forEach(p=>c[p.type]=(c[p.type]||0)+1);return c;};
const itKw=m=>pods.reduce((a,p)=>a+kwOf(p.type,m),0);
const loadFactor=()=>itKw(modeIdx)/itKw(0);
function renderStats(){
  const cnt=counts(),n=pods.length;
  const rows=Object.keys(TYPES).filter(t=>cnt[t]).map(t=>
    `<tr><td><i class="sw" style="--c:${TYPES[t].color}"></i>${TYPES[t].name}${t==='storage'||t==='cpu'?' ⚠':''}</td><td class="num">${cnt[t]}</td><td class="num">${fmt(kwOf(t))}</td><td class="num">${fmt(cnt[t]*kwOf(t))}</td></tr>`).join('');
  const kw=itKw(modeIdx);
  $('stat-table').innerHTML=`<thead><tr><th>POD</th><th>台</th><th>kW/台</th><th>小計 kW</th></tr></thead><tbody>${rows}</tbody>
    <tfoot><tr><td>合計（${MODES[modeIdx].name}）</td><td class="num">${n}</td><td></td><td class="num">${fmt(kw)}</td></tr></tfoot>`;
  const area=extent.w*extent.d;
  $('stat-site').innerHTML=`<dt>GPU</dt><dd>${fmt(cnt.gpu*GPU_PER_POD)}（64 × 7 櫃 × 72 ⚠）</dd>
    <dt>貨櫃數</dt><dd>40' HC × ${n*2}（IT＋CDU 疊放）、20' × ${n}</dd>
    <dt>POD 區範圍</dt><dd>約 ${extent.w.toFixed(0)} × ${extent.d.toFixed(0)} m ≈ ${(area/10000).toFixed(2)} ha（不含變電站、道路外圍 ⚠）</dd>`;
  $('brand-sub').textContent=`${n} 台 POD · ${fmt(cnt.gpu*GPU_PER_POD)} GPU`;
  // 頂部容量卡
  const mw=m=>(itKw(m)/1000).toFixed(1),sst=n*SST_MW,cool=n*CDU_MW,gpuOnly=((cnt.gpu||0)*kwOf('gpu')+(cnt.ew||0)*413+(cnt.ns||0)*336)/1000;
  $('cap-mw').textContent=mw(modeIdx);
  $('cap-modes').innerHTML=MODES.map((m,i)=>`<button class="seg${i===modeIdx?' on':''}" data-mode="${i}" aria-pressed="${i===modeIdx}" title="${m.name}：${mw(i)} MW">${m.name}</button>`).join('');
  $('cap-sub').innerHTML=`<span title="${n} 台 × 2.5 MW，額定容量非負載">SST <b>${fmt(sst)}</b> MW</span><span title="${n} 台 × 2 MW">散熱 <b>${fmt(cool)}</b> MW</span>
    <span title="IT 負載 ÷ SST 容量">負載率 <b>${(kw/1000/sst*100).toFixed(0)}%</b></span><span title="GPU＋E/W＋N/S POD">32K 叢集 <b>${gpuOnly.toFixed(1)}</b> MW</span>`;
  document.querySelectorAll('#cap-modes .seg').forEach(b=>b.addEventListener('click',()=>setLoad(+b.dataset.mode)));
}
function setLoad(i){modeIdx=i;renderStats();if(selPod)pick(selPod);if(tourIdx>=0)showStep(tourIdx,true);}

// ---------- hover 與點選 ----------
let selPod=null,hovPod=null;
const selBox=new THREE.BoxHelper(undefined,'#ffffff');selBox.visible=false;scene.add(selBox);
const hovBox=new THREE.BoxHelper(undefined,'#6ff3ff');hovBox.visible=false;scene.add(hovBox);
function linkText(p){return {
    gpu:'E/W：8× 1152F → E/W Spine POD 1～4（各 2 條）<br>N/S＋OOB：2× 576F → Core A／B<br>LPU fabric：1× 1152F（預留）',
    ew:'E/W：128× 1152F ← 64 台 GPU POD 各 2 條<br>8 plane × 16 spine；E/W POD 之間不互連<br>OOB：2× 576F → N/S Core',
    ns:'所有 POD 的 N/S＋OOB trunk 匯入；A／B 做 HA<br>場站 uplink（NY3）：2× TAN、2× SMN',
    storage:'N/S＋OOB：4× 1152F → Core A／B',cpu:'N/S＋OOB：2× 1152F → Core A／B'}[p.type];}
function pick(p,fly){
  if(selPod)selPod.lines.forEach(l=>setLineMat(l,lineMat(l)));
  selPod=p;$('pick').hidden=!p;selBox.visible=!!p;if(!p)return;
  p.lines.forEach(l=>{if(LM_HI[l.userData.kind]&&!(failA&&l.userData.to==='A'))setLineMat(l,LM_HI[l.userData.kind]);});
  selBox.setFromObject(p.group);
  const c=T[p.type],t=TYPES[p.type],kw=kwOf(p.type);
  $('pick-name').innerHTML=`<i class="sw" style="--c:${t.color}"></i>${p.tag}<button class="x" id="pick-x" aria-label="關閉">×</button>`;
  $('pick-dl').innerHTML=`<dt>位置</dt><dd>${p.zone}</dd>
    <dt>功率</dt><dd>${fmt(kw)} kW（${MODES[modeIdx].name}）<div class="bar"><i style="width:${kw/(SST_MW*10)}%"></i></div><small>SST 2.5 MW 的 ${(kw/SST_MW/10).toFixed(0)}%；CDU 2 MW 的 ${(kw/CDU_MW/10).toFixed(0)}%</small></dd>
    <dt>IT 設備</dt><dd>${c.it}</dd><dt>光纖</dt><dd>${linkText(p)}</dd>`;
  $('pick-x').addEventListener('click',()=>pick(null));
  if(fly){const o=p.group.position;flyTo(v(o.x+22,15,o.z+32),v(o.x,2,o.z));}
}
const ray=new THREE.Raycaster();ray.layers.enable(1);
const ndc=new THREE.Vector2();let downAt=null,hoverEv=null;
const hitPod=e=>{if(deploy.active)return null;ndc.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);ray.setFromCamera(ndc,camera);
  const h=ray.intersectObjects(pods.map(p=>p.group),true).find(h=>h.object.visible);return h?h.object.userData.pod:null;};
canvas.addEventListener('pointerdown',e=>{downAt=[e.clientX,e.clientY];});
canvas.addEventListener('pointerup',e=>{if(!downAt||Math.hypot(e.clientX-downAt[0],e.clientY-downAt[1])>5)return;if(deploy.active)return;const p=hitPod(e);pick(p,!!p);});
canvas.addEventListener('pointermove',e=>{hoverEv=e;});
canvas.addEventListener('pointerleave',()=>{hoverEv=null;setHover(null);});
const tip=$('tip');
function setHover(p,e){hovPod=p;hovBox.visible=!!p&&p!==selPod;tip.hidden=!p;canvas.style.cursor=p?'pointer':'';if(!p)return;
  hovBox.setFromObject(p.group);
  $('tip-t').textContent=p.tag;$('tip-b').textContent=`${p.zone}｜${fmt(kwOf(p.type))} kW（${MODES[modeIdx].name}）`;
  const x=Math.min(e.clientX+14,innerWidth-tip.offsetWidth-8),y=Math.min(e.clientY+14,innerHeight-tip.offsetHeight-8);tip.style.transform=`translate(${x}px,${y}px)`;}
function updateHover(){if(!hoverEv)return;const e=hoverEv;hoverEv=null;if(e.buttons){setHover(null);return;}setHover(hitPod(e),e);}

// ---------- 故障模擬：N/S Core A 離線 ----------
let failA=false;
const lineMat=l=>!failA||!l.userData.to?LM[l.userData.kind]:l.userData.to==='A'?LM_DEAD:LM_B;
function setFail(onF){
  failA=onF;const a=pods.find(p=>p.core==='A');
  if(a)a.it.material=onF?FAIL_MAT:MAT.ns;
  lines.ns.forEach(l=>setLineMat(l,lineMat(l)));if(selPod)pick(selPod);
  $('fail-btn').setAttribute('aria-pressed',onF);$('fail-btn').textContent=onF?'恢復 Core A':'模擬故障';$('fail-banner').hidden=!onF;
  document.querySelectorAll('.lbl.pod').forEach(el=>el.classList.toggle('down',onF&&el.dataset.core==='A'));
}
$('fail-btn').addEventListener('click',()=>setFail(!failA));

// ---------- 圖層、參數 ----------
const on=k=>document.querySelector(`[data-layer="${k}"]`).checked;
function applyLayers(){
  ['ew','ns','power'].forEach(k=>lines[k].forEach(l=>l.visible=on(k)||focusKind===k));
  zones.forEach(z=>z.visible=on('zone'));coolers.forEach(c=>c.visible=on('cooler'));
  document.querySelectorAll('.lbl.zone').forEach(el=>el.classList.toggle('off',!on('zone')));
}
document.querySelectorAll('[data-layer]').forEach(cb=>cb.addEventListener('change',applyLayers));
[['p-storage','storage'],['p-cpu','cpu'],['p-side','side'],['p-aisle','aisle'],['p-gap','gap']].forEach(([id,k])=>$(id).addEventListener('change',e=>{
  const el=e.target,x=Math.min(+el.max,Math.max(+el.min,+el.value||0));el.value=x;P[k]=k==='storage'||k==='cpu'?Math.round(x):x;build();if(tourIdx>=0)showStep(tourIdx);}));
$('detail-btn').addEventListener('click',()=>{const s=$('stats');s.hidden=!s.hidden;$('detail-btn').setAttribute('aria-pressed',!s.hidden);});

// ---------- 標籤 ----------
const labelsEl=$('labels');
function renderLabels(){labelsEl.innerHTML='';labels.forEach(l=>{const d=document.createElement('div');d.className='lbl '+l.cls;d.textContent=l.text;
  if(l.color)d.style.setProperty('--c',l.color);if(l.core)d.dataset.core=l.core;labelsEl.appendChild(d);l.el=d;});}
const _v=new THREE.Vector3();
function placeLabels(){labels.forEach(l=>{_v.copy(l.pos);_v.project(camera);const vis=_v.z<1&&Math.abs(_v.x)<1.05&&Math.abs(_v.y)<1.05;
  l.el.style.display=vis?'':'none';l.el.style.transform=`translate(-50%,-100%) translate(${(_v.x+1)/2*innerWidth}px,${(1-_v.y)/2*innerHeight}px)`;});}

// ---------- 鏡頭 ----------
let mode='bird',autoCam=true;const goal={p:new THREE.Vector3(),t:new THREE.Vector3()};
function camGoal(){if(mode==='custom')return;const r=Math.max(extent.w,extent.d),tf=Math.tan(camera.fov*Math.PI/360);
  if(mode==='top'){const h=Math.max((extent.d+70)/2/tf,(extent.w+20)/2/(tf*camera.aspect));goal.p.set(0,h*1.15,-19.99);goal.t.set(0,0,-20);}else{goal.p.set(r*0.5,r*0.62,r*0.85);goal.t.set(0,0,-6);}}
function setMode(m){mode=m;autoCam=true;$('bird').setAttribute('aria-pressed',m==='bird');$('top').setAttribute('aria-pressed',m==='top');}
function flyTo(p,t){goal.p.copy(p);goal.t.copy(t);setMode('custom');}
$('bird').addEventListener('click',()=>setMode('bird'));$('top').addEventListener('click',()=>setMode('top'));
controls.addEventListener('start',()=>{autoCam=false;});
function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();

// ---------- 導覽：7 步 ----------
let tourIdx=-1,tourPlay=false,tourT=0,focusKind=null;const TOUR_SEC=9;
function steps(){
  const g1=layout.groups[0],g4=layout.groups[3],cnt=counts(),n=pods.length,gpu1=pods.find(p=>p.tag==='GPU POD 1');
  const o=gpu1.group.position,kwG=kwOf('gpu');
  return [
    {t:'一台 POD ＝ 三個貨櫃',x:`下層 40' IT 貨櫃（7 個 VR NVL72 GPU 櫃＋3 個網路櫃）、上層 40' Dry Cooler CDU（2 MW）、旁邊 20' SST 電力貨櫃（35 kV → 800 VDC，2.5 MW）。GPU POD ${MODES[modeIdx].name} 為 ${fmt(kwG)} kW。（p11、p13）`,
      cam:[v(o.x+24,17,o.z+34),v(o.x,2,o.z)],focus:null,pick:gpu1},
    {t:'運算群（16SU Group）',x:`16 台 GPU POD 為一群：16 × 504 ＝ 8,064 GPU（⚠ 每櫃 72 依命名），共 4 群。16SU Group 是 N/S 網路的分群單位（N/S Core POD 內每群一櫃 8 台 N/S spine）。兩排 POD 的 IT 端朝中間車道，光纖走車道下方。（N/S Core POD Elevation 頁）`,
      cam:[v(g1.cx+45,60,g1.cz+80),v(g1.cx,0,g1.cz)],focus:null},
    {t:'E/W 運算網路（綠）',x:`GPU 之間的訓練流量。每台 GPU POD 拉 8 條 1152F，4 台 E/W Spine POD 各 2 條；每台 E/W POD 收 64 × 2 ＝ 128 條。4 台共 512 台 spine（8 plane × 64），是全叢集共用的兩層 leaf–spine，E/W POD 之間不互連，所以集中放在核心區（⚠ 放置為本頁假設）。（p17、p44）`,
      cam:[v(55,75,95),v(0,0,0)],focus:'ew'},
    {t:'核心區與 N/S 網路（藍）',x:`對外、儲存、控制、管理流量：各 POD 經群內匯流點送到 N/S Core A 與 B（HA，北、南兩端分開放）。Storage、CPU POD 也接到這裡。可按「模擬故障」看 HA 切換。（p34、p35）`,
      cam:[v(75,120,115),v(0,0,0)],focus:'ns'},
    {t:'供電（黃）',x:`35 kV 中壓 → 每台 POD 一台 SST 電力貨櫃（1:1）→ 800 VDC 母線 → IT 貨櫃。${n} 台 × 2.5 MW ＝ ${fmt(n*SST_MW)} MW 額定容量。變電站為 ⚠ 假設：161 kV 兩回線進站，主變 ${site.sub.nTx} 台 × ${DSX.site.TX_MVA} MVA（N+1，停一台仍可供全部 SST 額定容量，功因 ${DSX.site.PF}）。（p11、p13）`,
      cam:[v(62,46,layout.zSub+78),v(0,2,layout.zSub-8)],focus:'power'},
    {t:'排熱（每台 POD 各自散熱）',x:`PG35、50 °C 進水，晶片熱由上層 Dry Cooler 直接排到外氣，不需冰水主機和冷卻水塔，幾乎不耗水。CDU 頂面橘光越亮代表負載越大。⚠ 排熱回流與間距須做案場外部 CFD。（p11、p46）`,
      cam:[v(g4.cx+35,32,g4.cz+60),v(g4.cx,6,g4.cz)],focus:'heat'},
    {t:'總容量',x:`${n} 台 POD：IT 負載 ${(itKw(0)/1000).toFixed(1)} MW（MaxP）／${(itKw(1)/1000).toFixed(1)}（MaxQ）／${(itKw(2)/1000).toFixed(1)}（MaxLPS）；SST 容量 ${fmt(n*SST_MW)} MW；散熱容量 ${fmt(n*CDU_MW)} MW；GPU ${fmt((cnt.gpu||0)*GPU_PER_POD)}。場站總用電 ＝ IT × PUE，文件未提供 PUE。`,
      cam:null,focus:null},
  ];
}
function showStep(i,textOnly){const S=steps();tourIdx=Math.max(0,Math.min(S.length-1,i));const s=S[tourIdx];
  $('tour').hidden=false;$('tour-title').textContent=s.t;$('tour-text').textContent=s.x;$('tour-n').textContent=`${tourIdx+1} / ${S.length}`;
  $('tour-prev').disabled=tourIdx===0;$('tour-next').textContent=tourIdx===S.length-1?'完成':'下一步';
  $('tour-dots').innerHTML=S.map((_,k)=>`<i class="${k===tourIdx?'on':k<tourIdx?'done':''}"></i>`).join('');
  if(textOnly)return;tourT=0;
  focusKind=s.focus;applyLayers();pick(s.pick||null);if(s.cam)flyTo(s.cam[0],s.cam[1]);else setMode('bird');}
function endTour(){tourIdx=-1;tourPlay=false;focusKind=null;applyLayers();$('tour').hidden=true;$('tour-btn').setAttribute('aria-pressed','false');setMode('bird');}
function setPlay(p){tourPlay=p;$('tour-play').textContent=p?'暫停':'自動播放';$('tour-play').setAttribute('aria-pressed',p);}
$('tour-btn').addEventListener('click',()=>{if(tourIdx>=0){endTour();return;}$('tour-btn').setAttribute('aria-pressed','true');showStep(0);setPlay(true);});
$('tour-prev').addEventListener('click',()=>{setPlay(false);showStep(tourIdx-1);});
$('tour-next').addEventListener('click',()=>{setPlay(false);if(tourIdx>=steps().length-1)endTour();else showStep(tourIdx+1);});
$('tour-play').addEventListener('click',()=>setPlay(!tourPlay));
$('tour-close').addEventListener('click',endTour);
addEventListener('keydown',e=>{if(e.key==='Escape'){if(tourIdx>=0)endTour();else{pick(null);if(mode==='custom')setMode('bird');}}
  if(tourIdx>=0&&e.key==='ArrowRight')$('tour-next').click();if(tourIdx>=0&&e.key==='ArrowLeft'&&tourIdx>0)$('tour-prev').click();});

// ---------- 主迴圈 ----------
// 施工部署動畫（js/campus_deploy.js）
deploy=DSX.deploy({scene,campus:()=>campus,ground,sun,hemi,controls,camera,goal,dims:{L40,H40,W,L20,H20,BUS,U,IT_X,SST_X},SST_MW,
  get site(){return site;},get pods(){return pods;},get lines(){return lines;},get zones(){return zones;},get layout(){return layout;},
  busM,CDU_TOP,typeName:t=>TYPES[t].name,podKw:p=>kwOf(p.type),setCam(f){mode='custom';autoCam=f;},get follow(){return autoCam;},
  prepare(){if(tourIdx>=0)endTour();if(failA)setFail(false);pick(null);setHover(null);},
  restore(){applyLayers();renderer.shadowMap.needsUpdate=true;setMode('bird');}});
build();camGoal();camera.position.copy(goal.p);controls.target.copy(goal.t);
let last=performance.now(),time=0;
function tick(now){const dt=Math.min(.1,(now-last)/1000);last=now;time+=dt;
  if(autoCam){camGoal();const a=1-Math.exp(-dt*3);camera.position.lerp(goal.p,a);controls.target.lerp(goal.t,a);}
  updateBreath(time);if(deploy.active&&deploy.tick(dt))renderer.shadowMap.needsUpdate=true;
  if(tourIdx>=0&&tourPlay){tourT+=dt;$('tour-prog').style.width=Math.min(100,tourT/TOUR_SEC*100)+'%';
    if(tourT>TOUR_SEC){if(tourIdx>=steps().length-1)setPlay(false);else showStep(tourIdx+1);}}
  const sig=campus.uuid+(coolers[0]&&coolers[0].visible);if(sig!==shadowSig){shadowSig=sig;renderer.shadowMap.needsUpdate=true;}   // 園區靜止，陰影只在重排／開關圖層時重算
  controls.update();renderer.render(scene,camera);placeLabels();updateHover();requestAnimationFrame(tick);}
requestAnimationFrame(tick);
window.DSXCampus={scene,camera,deploy,get pods(){return pods;},build,pick,setMode,setLoad,setFail,showStep,endTour,P,itKw,
  look:(p,t)=>{autoCam=false;camera.position.copy(p);controls.target.copy(t);}};
})();
