// 園區施工部署動畫：整個畫面是時間 T 的函數（draw(T)），所以可以拖曳、倒退、跳段、變速
// 流程：放樣 → 整地 → 管溝接地 → 基座道路 → 變電站 → 首台 POD → 核心區 → 四個運算群 → 光纖電纜 → 測試 → 送電上線
// 車流單向：重車由東西兩側道路進場、中央出場道離場。每班吊車「由園區中心往外退」：
//   吊車站在還沒放貨櫃的基座區，板車停在吊車外側；放完一台 POD 就往外退一個位置，不必跨越已就位的貨櫃
// 核算依據：吊車荷重表 SANY SCC1500A-1（H 表，EN 13000）；板車高度 道路交通安全規則 §79；161 kV 相間 ANSI C37.32 表 5；貨櫃限重 ISO 668
// ⚠ 工序、機具數量、動線、時間比例、生產力都是本頁假設，不是施工計畫
// 相依：DSX.fine（kit.js、vehicles.js、machines.js、rigging.js）、DSX.site、DSX.civil（campus_civil.js：整地、管溝、基座道路）、DSX.subWorks（campus_sub.js：變電站、汽車吊）；由 campus.js 傳入場景與資料
DSX.deploy=ctx=>{
const F=DSX.fine,{Strip,chunks}=DSX.site,PI=Math.PI,$=id=>document.getElementById(id);
const {H40,H20,W,IT_X,SST_X,BUS,L20}=ctx.dims;
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),sm=(x,a=0,b=1)=>{const t=cl((x-a)/(b-a));return t*t*(3-2*t);},mix=(a,b,t)=>a+(b-a)*t;
const rnd=i=>{const x=Math.sin(i*127.1+3.7)*43758.5453;return x-Math.floor(x);};
const BED=1.10,RC=10,RT=9,BOOM=37,BX=1.3,MAT=.2,BY=2.2+MAT;      // 板面高；吊車中心到 POD／板車的距離；臂長；路基墊厚；臂根位置
// 額定荷重 [半徑 m, t]：SANY SCC1500A-1 荷重表 H（EN 13000），37 m 主臂、無副臂；吊鉤與吊具重量要從額定值扣除
const CHART=[[7,93.7],[8,87.6],[9,76.9],[10,68.3],[12,54.3],[14,44.2],[16,37.1],[18,31.9],[20,27.8]],RIG=3;     // RIG：吊鉤＋吊架 3 t ⚠
const rated=r=>{const i=Math.max(1,CHART.findIndex(q=>q[0]>=r)),[a,p]=CHART[i-1],[b,q]=CHART[i];return p+(q-p)*cl((r-a)/(b-a));};
const WT={ew:23.2,ns:37.4,storage:22.4,cpu:28.7};                // IT 貨櫃重 t（文件 p11）；GPU、CDU、SST 文件未提供
const FLY=8.2;                                                   // 迴轉時貨櫃底離地高（高於 CDU 頂 5.8 m）
// ---------- 階段 ----------
const PH=[
 {id:'survey',s:12,t:'測量放樣、圍籬與工務所',x:()=>'測量控制點、架設施工圍籬與工務所，標定變電站、道路和 74 台 POD 的位置。重車動線先決定：東西兩側進、中央出，單向行駛不會車。'},
 {id:'grade',s:54,t:'整地與夯實',x:f=>f<.26?'清除表土 25 cm：推土機兩台一組梯次並推。表土含有機質，不能當回填料，另外堆置，完工後覆土植生。':f<.52?'挖填平衡：高處挖、低處填，盡量不外運。挖土機站在挖好的面上往土丘推進，每台傾卸車裝滿後開到填方區。':f<.76?'填方每層 30 cm：卸土、推土機攤平、羊腳滾滾壓，密度合格才鋪下一層。貨櫃和履帶吊之後都壓在這上面。':'平路機精整到設計高程，灑水調整含水量，鋼輪壓路機收面，做工地密度試驗；周邊開挖截水溝。'},
 {id:'trench',s:32,t:'管溝、管路與接地',x:f=>f<.42?'開挖 1.2 m 深管溝，土方暫置在單側。35 kV 饋線走各排電力貨櫃外側，光纖走中間車道，兩者分開。':f<.58?'溝底鋪砂墊層，放電纜管（紅）與光纖管（藍），轉折處吊放預鑄手孔；變電站同時敷設銅接地網。':'分層回填，夯實機逐層夯，中間放黃色警示帶，最後壓路機收面。地下的先做完，後面重車才能走在上面。'},
 {id:'pads',s:48,t:'設備基座與道路',x:f=>f<.28?'開挖基坑、鋪碎石墊層、立側模，綁紮雙層鋼筋。每台 POD 有 IT、SST、母線三塊基座。':f<.56?'泵車澆置，振動棒搗實，抹面後覆蓋養護；每批取坍度和試體。從園區中央往外澆，養護達設計強度後才能承重。':'碎石級配攤平滾壓 → 灑透層瀝青 → 鋪築機攤鋪 → 鋼輪、膠輪滾壓 → 標線：環場道路、中央出場道、變電站聯絡道。轉角內側加寬，給 40\' 板車轉彎。'},
 {id:'sub',s:110,t:'161/35 kV 變電站 ⚠',x:f=>f<.125?'開挖設備基礎，立模、綁鋼筋、泵車澆置。變電站工期長，實務上會和整地、基座並行；這裡依序呈現。':f<.25?'主變之間吊裝預鑄防火牆，一台起火不會波及隔壁。開關場兩台汽車吊、鐵塔一台汽車吊同時開工。':f<.475?`主變本體洩油充氮、拆下套管與散熱器後，用 12 軸線液壓板車運入，沿滑軌橫移到基礎上，四點頂升抽軌後落座。共 ${ctx.site.sub.nTx} 台 × ${DSX.site.TX_MVA} MVA（N+1）。`:f<.72?'主變現場安裝散熱器、油枕、套管；開關場安裝斷路器、隔離開關、避雷器與鋁管母線（相間 2.75 m）；南側吊裝工廠預製的 35 kV 開關艙。':f<.83?'主變抽真空後注油，熱油循環、靜置、取油樣；斷路器充 SF₆；架設 161 kV 引接線。':f<.91?'裝母線槽、鋪碎石（提高地表電阻，降低跨步與接觸電壓）、圍籬。':'耐壓、變比、絕緣電阻、斷路器動作與保護電驛試驗。試驗合格前不送電。'},
 {id:'mob',s:52,t:'履帶吊進場組裝',x:f=>f<.25?'150 t 級履帶吊拆成運輸單元進場。本體自撐頂升，板車從下方開走，再由輔助吊車裝上兩條履帶。':f<.42?'堆疊後配重（共 61.3 t，實際分多車運送）。':f<.62?'主臂 37 m 分五節在地面組接，插銷固定後穿鋼索。':f<.83?'起臂，校正過負荷預防裝置與過捲預防裝置。履帶下方鋪路基墊分散地面壓力。':'荷重試驗：吊起試驗荷重離地，停住檢查煞車、鋼索與地面沉陷，合格後才能作業。'},
 {id:'first',s:78,t:'首台 POD 吊裝',x:()=>firstText()},
 {id:'core',s:34,t:'核心區部署',x:()=>'核心區先完成，之後每一群一就位就能接網路。南北兩班吊車從中央開始，邊放邊往外退；N/S Core A、B 分別在北端和南端，最後放。'},
 {id:'groups',s:64,t:'四個運算群同步吊裝',x:()=>'8 班吊車同時作業，每班 8 台 POD、24 吊。板車成對進場：前車開到內側、後車停外側，同時起吊、依序離場。貨櫃在工廠組裝測試完成，現場只做吊裝和接續。'},
 {id:'cable',s:20,t:'光纖與電力接續',x:f=>f<.35?'35 kV 饋線從變電站拉到每台 SST（黃）。':f<.7?'E/W 光纖（綠）：每台 GPU POD 8 條 1152F，接到核心區 4 台 E/W Spine POD。':'N/S 光纖（藍）：接到 Core A 與 Core B，兩條路徑互為備援。'},
 {id:'test',s:15,t:'充填、沖洗與測試',x:f=>f<.5?'冷卻迴路充填、沖洗、排氣、試壓（藍）。每台 POD 的 CDU 自成一套，可以逐台進行。':'電力絕緣試驗、保護電驛、光纖衰減、控制點位測試（黃），通過的標為綠色。'},
 {id:'live',s:22,t:'受電上線',x:f=>f<.25?'161 kV 受電，主變逐台加壓，35 kV 母線帶電。':f<.4?'35 kV 饋線送電，各 SST 建立 800 VDC。':'依序上線：N/S Core → E/W Spine → Storage → CPU → GPU 各群。CDU 頂面橘光代表排熱隨負載上升。'},
];
const FIRST=[
 [[0,'第 1 吊：40\' IT 貨櫃。鬆開板車扭鎖，吊架掛上頂部四角角件，確認四點都鎖到位。'],[.14,'試吊：先離開板面 0.4 m 停住，確認重心、索具與煞車，人員退出吊掛範圍。'],[.22,'起升到 8 m 以上再迴轉，兩條控制繩穩住方向。10 分鐘平均風速達 10 m/s 就要停止作業。'],[.6,'下降到離基座 0.6 m 停住，對準預埋鋼板後慢慢放下。'],[.84,'脫鉤，量測四角水平，安裝固定座並鎖固。頂面裝上堆疊用扭鎖。']],
 [[0,'第 2 吊：40\' Dry Cooler CDU。先鬆開板車扭鎖，再掛吊架。'],[.14,'試吊後起升，要疊到 2.9 m 高的 IT 貨櫃上方。'],[.6,'角件對角件，對準四個扭鎖下降。'],[.8,'高空作業車把人送到接合面，扭鎖全部鎖上後才能脫鉤。']],
 [[0,'第 3 吊：20\' SST 電力貨櫃，改用 20\' 吊架。'],[.6,'放在 IT 貨櫃旁邊的基座上，對準後放下。'],[.84,'就位後接上 800 VDC 母線，一台 POD 完成。吊車退到下一個位置，路基墊跟著往前搬。']]];
const firstText=()=>{const k=cl(curLift(),0,2),l=S.crews[0].lifts[k],u=(T-l.t)/l.D;return FIRST[k].filter((q,i)=>!i||u>=q[0]).pop()[1];};
let acc0=0;PH.forEach(p=>{p.a=acc0;acc0+=p.s;p.b=acc0;});const END=acc0,ph=id=>PH.find(p=>p.id===id),fr=(id,t)=>cl((t-ph(id).a)/ph(id).s);
const phaseAt=t=>{const i=PH.findIndex(p=>t<p.b);return i<0?PH.length-1:i;};
// ---------- 路徑：轉角倒圓、以弧長取點 ----------
function mkPath(pts,R=8){const q=[pts[0]];for(let i=1;i<pts.length-1;i++){const[a,b,c]=[pts[i-1],pts[i],pts[i+1]],l1=Math.hypot(a[0]-b[0],a[1]-b[1]),l2=Math.hypot(c[0]-b[0],c[1]-b[1]),r=Math.min(R,l1*.48,l2*.48);
    const p=[b[0]+(a[0]-b[0])/l1*r,b[1]+(a[1]-b[1])/l1*r],s=[b[0]+(c[0]-b[0])/l2*r,b[1]+(c[1]-b[1])/l2*r];for(let k=0;k<=8;k++){const t=k/8,u=1-t;q.push([u*u*p[0]+2*u*t*b[0]+t*t*s[0],u*u*p[1]+2*u*t*b[1]+t*t*s[1]]);}}
  q.push(pts[pts.length-1]);const S=[0];for(let i=1;i<q.length;i++)S.push(S[i-1]+Math.hypot(q[i][0]-q[i-1][0],q[i][1]-q[i-1][1]));
  const L=S[S.length-1],at=s=>{let lo=0,hi=q.length-2;while(lo<hi){const m=(lo+hi+1)>>1;if(S[m]<=s)lo=m;else hi=m-1;}const t=(s-S[lo])/((S[lo+1]-S[lo])||1);return[mix(q[lo][0],q[lo+1][0],t),mix(q[lo][1],q[lo+1][1],t)];};
  const near=(x,z)=>{let b=0,d=1e9;for(let i=0;i<q.length-1;i++){const dx=q[i+1][0]-q[i][0],dz=q[i+1][1]-q[i][1],l=dx*dx+dz*dz||1,t=cl(((x-q[i][0])*dx+(z-q[i][1])*dz)/l),e=Math.hypot(q[i][0]+dx*t-x,q[i][1]+dz*t-z);if(e<d){d=e;b=S[i]+Math.sqrt(l)*t;}}return b;};
  return{L,at,near};}
const yawOf=(a,b)=>-Math.atan2(b[1]-a[1],b[0]-a[0]);
// 進站減速、離站加速：距停車點的距離
const glide=(tau,v)=>tau<=0?0:v*tau*tau/(tau+.6);

let S=null,T=0,playing=false,speed=1,active=false,lastT=-1,fleet=null;
const o3=new THREE.Object3D();o3.rotation.order='YXZ';
const put=(n,x,y,z,yaw=0,pitch=0,sx=1,sy=1,sz=1)=>{o3.position.set(x,y,z);o3.rotation.set(0,yaw,pitch);o3.scale.set(sx,sy,sz);o3.updateMatrix();fleet.put(n,o3.matrix);};
const put2=(n,x,y,z,yaw,pitch)=>{o3.position.set(x,y,z);o3.quaternion.setFromEuler(E1.set(0,yaw,pitch,'YZX'));o3.scale.set(1,1,1);o3.updateMatrix();fleet.put(n,o3.matrix);};
const E1=new THREE.Euler();
const moundG=()=>{const s=new THREE.Shape([[-.5,-.5],[.5,-.5],[.16,.42],[0,.5],[-.2,.38]].map(p=>new THREE.Vector2(...p))),g=new THREE.ExtrudeGeometry(s,{depth:1,bevelEnabled:false});g.translate(0,0,-.5);g.rotateY(PI/2);return g;};
// ---------- 初始化（每次開始時依目前配置重建） ----------
function setup(){
  const {layout:Y,site,pods}=ctx,root=new THREE.Group();ctx.scene.add(root);fleet=new F.Fleet(root);
  const {RX,RZ,laneX,zSub}=Y,acc=RZ+170;S={root,RX,RZ,laneX,zSub,acc,Y,site,pods};
  pods.forEach(p=>{const [it,cdu,sst,bus]=p.group.children;p.parts=[it,cdu,sst,bus];p.parts.forEach(m=>{m.userData.home={p:m.position.clone(),ry:m.rotation.y};});p.st=[-1,-1,-1];});
  // 地形
  const x1=RX+16,z0=zSub-62,z1=RZ+12,nx=136,nz=180,g=new THREE.PlaneGeometry(2*x1,z1-z0,nx,nz);g.rotateX(-PI/2);g.translate(0,0,(z0+z1)/2);
  const P=g.attributes.position,n=P.count;g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(n*3),3));
  S.band={x1,z0,z1,nb:6};CV.bind(S,fleet);CV.setupPairs();
  const mk=S.mask=digMask(site,Y,x1,z0,z1),tm=new THREE.Mesh(g,mk.mat);tm.receiveShadow=true;tm.raycast=()=>{};root.add(tm);S.ter={g,P,...CV.terrainData(P,n),m:tm,sig:'',cell:2*x1*(z1-z0)/(nx*nz)};
  // 放樣線、模板、管溝
  const LM=site.padItems.flatMap(q=>bx4(q,.14,q.ord));
  S.lime=new Strip(root,LM,'#f4f4ee',.002,.012);tubs(root,site.padItems);
  const R=[];Y.feeders.forEach(f=>{const zm=Math.max(...f.zs);R.push({k:0,pts:[[f.x,zSub+7],[f.x,zm]]});});
  Y.groups.forEach(q=>R.push({k:1,pts:[[q.cx,q.cz+Math.sign(q.cz)*q.GD/2],[q.cx,Math.sign(q.cz)*2],[Math.sign(q.cx)*(laneX-2),Math.sign(q.cz)*2]]}));
  [-1,1].forEach(s=>R.push({k:1,pts:[[s*laneX,Y.zA],[s*laneX,Y.zB]]}));
  R.forEach(r=>{r.path=mkPath(r.pts,.1);});S.routes=R;const all=(k,w)=>R.filter(r=>k<0||r.k===k).flatMap(r=>chunks(r.pts,w,0,.95,3));
  all(-1,TW).forEach(q=>mk.rect(q,0,q.l,TW));CV.setup(root,site,Y,all,mk);S.poles=q=>rise(site.poles,q);
  const DS={side:THREE.DoubleSide,color:'#5a4027',roughness:1};S.trench=new Strip(root,all(-1,TW),'',-TD,TD,{geo:channelG(),mat:new THREE.MeshStandardMaterial(DS)});
  S.bed=new Strip(root,all(-1,TW-.02),'#b8a06c',-TD+.01,.14);S.fill1=new Strip(root,all(-1,TW-.02),'#7d5d3a',-TD+.1,TD-.52);S.tape=new Strip(root,all(-1,.3),'#f2d21a',-.41,.012);S.fill2=new Strip(root,all(-1,TW-.02),'#86643f',-TD+.1,TD-.12);S.spoil=new Strip(root,R.flatMap(r=>chunks(r.pts,.9,0,.95,3).map(q=>({...q,x:q.x+Math.sin(q.yaw)*1.35,z:q.z+Math.cos(q.yaw)*1.35}))),'#6b4e31',0,.6,{geo:moundG(),cast:true});
  S.cond=[0,1].map(k=>new Strip(root,[-.32,0,.32].flatMap(d=>all(k,k?.11:.17).map(q=>({...q,x:q.x+Math.sin(q.yaw)*d,z:q.z+Math.cos(q.yaw)*d}))),k?'#3b7fd6':'#c8402f',-TD+.16,k?.11:.17,{geo:pipeG()}));
  // 路基級配、地面外圈（地形範圍挖空，讓開挖看得到深度）
  S.base=new Strip(root,site.roadItems.map(q=>({...q,w:q.w+1.2})),'#8d8674',-.03,.034);
  const sh=new THREE.Shape([[-1000,-1000],[1000,-1000],[1000,1000],[-1000,1000]].map(p=>new THREE.Vector2(...p)));sh.holes.push(new THREE.Path([[-x1,-z1],[-x1,-z0],[x1,-z0],[x1,-z1]].map(p=>new THREE.Vector2(...p))));
  S.gnd=new THREE.Mesh(new THREE.ShapeGeometry(sh),new THREE.MeshStandardMaterial({color:'#050608',roughness:.95,envMapIntensity:0}));S.gnd.rotation.x=-PI/2;S.gnd.position.y=-.04;S.gnd.receiveShadow=true;S.gnd.raycast=()=>{};root.add(S.gnd);
  S.temp=tempWorks();root.add(S.temp);
  // 線帶：記住每段的原位置，依進度伸長
  S.cab={};['power','ew','ns'].forEach(k=>{const a=ctx.lines[k];S.cab[k]=a.map((l,i)=>{const seg=l.children.map(m=>({m,len:m.geometry.parameters.width,p:m.position.clone(),yaw:m.rotation.y}));return{l,seg,tot:seg.reduce((q,s)=>q+s.len,0),o:k==='power'?(l.children.length>1?0:.55):i/a.length*.6,d:k==='power'&&l.children.length<=1?.3:.4};});});
  // 測試狀態燈
  const im=S.dia=new THREE.InstancedMesh(new THREE.OctahedronGeometry(.75),new THREE.MeshBasicMaterial({toneMapped:false}),pods.length);im.frustumCulled=false;im.raycast=()=>{};root.add(im);
  // 揚塵
  const dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(900),3));S.dust=new THREE.Points(dg,new THREE.PointsMaterial({map:site.poolM.map,color:'#b79a74',size:9,transparent:true,opacity:.2,depthWrite:false}));S.dust.frustumCulled=false;S.dust.raycast=()=>{};root.add(S.dust);
  S.fleet=fleet;crews();S.seq=[...pods].sort((a,b)=>ON.indexOf(a.type)-ON.indexOf(b.type));
  const zr=zSub+site.sub.ZR;S.haul=mkPath([[RX,acc],[RX,zr],[-RX,zr],[-RX,RZ],[-3.5,RZ],[-3.5,acc]],13);
  SW.setup(S);S.cams=cams();S.qty=quantities();
}
// ---------- 開挖（地形在該處挖空，底下是真的溝壁與坑底） ----------
const TW=1.2,TD=1.2,PD=.42;                                      // 管溝寬、深；基座厚＋墊層 ⚠
const channelG=()=>{const g=new THREE.BufferGeometry(),q=(a,b,c,d)=>[a,b,c,a,c,d],x=.5,P=[q([-x,-x,-x],[x,-x,-x],[x,-x,x],[-x,-x,x]),q([-x,-x,-x],[x,-x,-x],[x,x,-x],[-x,x,-x]),q([-x,-x,x],[x,-x,x],[x,x,x],[-x,x,x])].flat(2);g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));g.computeVertexNormals();return g;};
const tubG=()=>{const g=channelG(),P=[...g.attributes.position.array],x=.5;[-x,x].forEach(s=>[[s,-x,-x],[s,-x,x],[s,x,x],[s,-x,-x],[s,x,x],[s,x,-x]].forEach(p=>P.push(...p)));const h=new THREE.BufferGeometry();h.setAttribute('position',new THREE.Float32BufferAttribute(P,3));h.computeVertexNormals();return h;};
const pipeG=()=>{const g=new THREE.CylinderGeometry(.5,.5,1,8,1);g.rotateZ(PI/2);return g;};
function digMask(site,Y,x1,z0,z1){const w=2048,h=Math.round(w*(z1-z0)/(2*x1)),c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d'),kx=w/(2*x1);g.fillStyle='#000';g.fillRect(0,0,w,h);
  const rect=(q,ch,l,d)=>{const v=Math.round(255*(.05+cl(q.ord)*.9)),a=Math.abs(Math.cos(q.yaw))>.5?[l,d]:[d,l];g.fillStyle=`rgb(${[0,1,2].map(i=>i===ch?v:0)})`;const X=Math.round((q.x-a[0]/2+x1)*kx),Z=Math.round((q.z-a[1]/2-z0)*kx);g.fillRect(X,Z,Math.round((q.x+a[0]/2+x1)*kx)-X,Math.round((q.z+a[1]/2-z0)*kx)-Z);};
  site.padItems.forEach(q=>rect(q,1,q.l,q.w));
  const tex=new THREE.CanvasTexture(c);tex.flipY=false;tex.magFilter=tex.minFilter=THREE.NearestFilter;tex.generateMipmaps=false;
  const U={mk:{value:tex},dg:{value:new THREE.Vector4(-1,-1,-1,-1)},bx:{value:new THREE.Vector4(x1,z0,z1-z0,0)}},mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0,envMapIntensity:0});
  mat.onBeforeCompile=s=>{Object.assign(s.uniforms,U);s.vertexShader='varying vec2 vM;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvM=position.xz;');
    s.fragmentShader='varying vec2 vM;float hs(vec2 p){p=fract(p*vec2(.1031,.1097));p+=dot(p,p.yx+33.3);return fract((p.x+p.y)*p.x);}float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}uniform sampler2D mk;uniform vec4 dg;uniform vec4 bx;\n'+s.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nvec3 mv=texture2D(mk,vec2((vM.x+bx.x)/(2.*bx.x),(vM.y-bx.y)/bx.z)).rgb;float o1=(mv.r-.05)/.9,o2=(mv.g-.05)/.9,o3=(mv.b-.05)/.9;if((mv.r>.02&&o1<dg.x&&o1>dg.y)||(mv.g>.02&&o2<dg.z)||(mv.b>.02&&o3<dg.w))discard;').replace('#include <color_fragment>','#include <color_fragment>\nfloat fw=length(fwidth(vM));diffuseColor.rgb*=1.+(vn(vM*.9)-.5)*.22+(vn(vM*3.1)-.5)*.3*(1.-smoothstep(.1,.5,fw))+(vn(vM*8.3)-.5)*.34*(1.-smoothstep(.03,.14,fw));');};
  return{mat,U,rect,tex};}
const bx4=(q,w,ord)=>[[0,-1],[0,1],[1,0],[-1,0]].map(([a,b])=>({x:q.x+a*q.l/2,z:q.z+b*q.w/2,yaw:a?PI/2:0,l:a?q.w:q.l,w,ord}));   // 矩形四邊
// 基坑：坑壁、碎石墊層、雙層鋼筋、混凝土（濕）、角件預埋鋼板
function tubs(root,items){const t=DSX.util.tex(64,64,(g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle='#9a5a36';for(let i=0;i<4;i++){g.fillRect(i*16+6,0,3,h);g.fillRect(0,i*16+6,w,3);}});t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(16,4);
  S.pit=new Strip(root,items,'',-PD,PD,{geo:tubG(),mat:new THREE.MeshStandardMaterial({color:'#6a4c30',roughness:1,side:THREE.DoubleSide})});
  S.blind=new Strip(root,items.map(q=>({...q,l:q.l-.04,w:q.w-.04})),'#a39c8c',-PD+.01,.05);
  const rb=new THREE.MeshStandardMaterial({map:t,alphaTest:.5,side:THREE.DoubleSide,roughness:.8,metalness:.3}),pg=()=>{const g=new THREE.PlaneGeometry(1,1);g.rotateX(-PI/2);return g;},it=items.map(q=>({...q,l:q.l-.14,w:q.w-.14}));
  S.bars=[-PD+.1,-.1].map(y=>new Strip(root,it,'',y,.001,{geo:pg(),mat:rb}));
  S.wet=new Strip(root,items,'#77766f',-PD+.02,PD-.012);
  const pl=[];S.pods.forEach((p,i)=>{const o=items[i*3].ord;[[IT_X,5.9],[SST_X,2.84]].forEach(([c,h],k)=>[-1,1].forEach(a=>[-1,1].forEach(b=>pl.push({x:p.group.position.x+p.s*c+a*h,z:p.group.position.z+b*1.13,yaw:0,l:.42,w:.42,ord:o+k*.02}))));});
  S.plate=new Strip(root,pl,'#7f8890',.0,.03);}
// 臨時設施：洗車台、沉砂池、警示
function tempWorks(){const {RX,RZ}=S;return DSX.site.bake(b=>{const C=F.C;b.at(0,0,RZ+34,()=>{F.vehicle.washer(b);},0,PI/2);
  b.at(46,0,RZ+30,()=>{b.box(24,.05,12,C.glassV,0,.12,0);[[0,-6.6,26.6,1.2],[0,6.6,26.6,1.2]].forEach(([x,z,l,w])=>b.box(l,.8,w,C.soil,x,.3,z,.3));[-12.6,12.6].forEach(x=>b.box(1.2,.8,12,C.soil,x,.3,0,.3));DSX.site.fence(b,[-14,-8],[14,-8],1.2);DSX.site.fence(b,[-14,8],[14,8],1.2);});
  [-1,1].forEach(s=>{for(let i=0;i<8;i++)b.at(s*(RX+(i%2?5.4:-5.4)),0,RZ+22+i*3,()=>F.vehicle.cone(b));b.box(1.2,1.6,1.4,C.white,s*(RX+7.5),.8,RZ+16,.05);b.box(1.24,.7,1.0,C.glassV,s*(RX+7.5),1.15,RZ+16);});});}
// ---------- 工程量與核算（由目前配置計算；吊車整機 157 t ＝ 原廠平均接地壓力 0.118 MPa × 兩條履帶面積；生產力與厚度為 ⚠ 假設，集中在 RATE） ----------
const RATE={grade:1600,shrink:.9,compact:6000,trench:35,trenchGang:6,pour:160,cure:14,pave:1500,lift:8,sub:120,mob:4,test:20,live:7,survey:5,cable:15};
function quantities(){const{band,routes,site,pods,Y,crews:C}=S,A=2*band.x1*(band.z1-band.z0),vol=CV.volumes(),tl=routes.reduce((a,r)=>a+r.path.L,0),pv=site.padItems.reduce((a,q)=>a+q.l*q.w*PD,0),ra=site.roadItems.reduce((a,q)=>a+q.l*q.w,0),n=pods.length;
  const row=Math.max(...Y.feeders.map(f=>f.zs.length)),I=row*ctx.SST_MW/.95/(Math.sqrt(3)*35)*1000,core=Math.max(C[0].list.length-1,C[1].list.length),grp=C[2]?C[2].list.length:0;
  const d={survey:RATE.survey,grade:Math.ceil((vol.top+vol.cut)/RATE.grade+A/RATE.compact),trench:Math.ceil(tl/(RATE.trench*RATE.trenchGang)),pads:Math.ceil(pv/RATE.pour)+RATE.cure+Math.ceil(ra/RATE.pave),sub:RATE.sub,mob:RATE.mob,first:1,core:Math.ceil(core*3/RATE.lift),groups:Math.ceil(grp*3/RATE.lift),cable:RATE.cable,test:RATE.test,live:RATE.live};
  return{A,...vol,net:vol.cut-vol.fill/RATE.shrink,trips:Math.ceil((vol.cut+vol.top)*1.25/10),tl,pv,mix:Math.ceil(pv*1.05/7),ra,n,row,I,d,need:n*ctx.SST_MW/.95,cap:(site.sub.nTx-1)*DSX.site.TX_MVA,nTx:site.sub.nTx};}
function qtyHtml(){const q=S.qty,f=x=>Math.round(x).toLocaleString('en-US'),mw=rated(RC),m=Math.max(...S.pods.map(p=>WT[p.type]||0)),mt=((157+m+RIG)*.7*9.81/(4.8*9.1)),rows=(a)=>a.map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('');
  return `<h2>工程量與核算</h2><h4>土木 ⚠</h4><dl>${rows([['整地面積',f(q.A)+' m²'],['表土',f(q.top)+' m³（厚 0.25 m，場內暫置）'],['挖方／填方',f(q.cut)+' / '+f(q.fill)+` m³（依畫面地形積分；壓實率 ${RATE.shrink}）`],['挖填平衡',Math.abs(q.net)<q.cut*.01?'大致平衡（示意地形就是照平衡設定的 ⚠）':q.net>=0?`餘土 ${f(q.net)} m³`:`不足 ${f(-q.net)} m³，需借土`],['場內運土',`鬆方係數 1.25、每車 10 m³ → ${f(q.trips)} 車次`],['管溝',f(q.tl)+` m（寬 ${TW} × 深 ${TD} m）`],['基座混凝土',f(q.pv)+` m³（厚 ${PD} m）→ ${f(q.mix)} 車預拌（7 m³，耗損 5%）`],['道路',f(q.ra)+' m²']])}</dl>
  <h4>吊裝</h4><dl>${rows([['總吊次',`${q.n} 台 × 3 ＝ ${q.n*3} 吊`],['吊車','150 t 級履帶吊、37 m 主臂（荷重表取自 SANY SCC1500A-1）'],['最重一吊',`N/S Core IT 貨櫃 ${m} t＋吊具 ${RIG} t ⚠，半徑 ${RC} m 額定 ${mw.toFixed(1)} t → 負載率 ${((m+RIG)/mw*100).toFixed(0)}%`],['SST 就位',`半徑 ${Math.hypot(RC,IT_X-SST_X).toFixed(1)} m 額定 ${rated(Math.hypot(RC,IT_X-SST_X)).toFixed(1)} t；扣吊具後貨櫃不得超過 ${(rated(Math.hypot(RC,IT_X-SST_X))-RIG).toFixed(1)} t（文件未提供 SST 重量）`],['地面壓力',`路基墊 4.8 × 9.1 m／條履帶，單側承受 70% ⚠ → 約 ${mt.toFixed(0)} kPa（不含衝擊、風力與墊料剛度）`],['貨櫃限重','ISO 668 上限 36 t；N/S Core 37.4 t 超過，角件承載與道路載重要個案確認'],['運輸高度','板面 1.10＋HC 貨櫃 2.90 ＝ 4.0 m，剛好在法規上限，沒有餘裕']])}</dl>
  <h4>電力</h4><dl>${rows([['主變',`${q.n} × 2.5 MW ÷ 0.95 ＝ ${q.need.toFixed(0)} MVA；${q.nTx} 台 × 100，停一台剩 ${q.cap} MVA（餘裕 ${((q.cap/q.need-1)*100).toFixed(1)}%，未含站內用電與損失）`],['每排饋線',`最多 ${q.row} 台 → ${f(q.I)} A（35 kV），回路數須依 IEC 60287 核算`],['161 kV 相間','2.75 m（C37.32：BIL 750 kV 建議 2.74 m）']])}</dl>
  <h4>各階段工作天 ⚠</h4><dl>${rows(PH.map(p=>[p.t.replace(' ⚠',''),q.d[p.id]+' 天'+(p.id==='sub'?'（可與土建並行；不含主變製造交期）':p.id==='pads'?`（含養護 ${RATE.cure} 天）`:'')]))}</dl>
  <p class="src">生產力假設：土方 ${f(RATE.grade)} m³／天、夯實 ${f(RATE.compact)} m²／天、管溝 ${RATE.trench} m／天 × ${RATE.trenchGang} 班、澆置 ${RATE.pour} m³／天、鋪路 ${f(RATE.pave)} m²／天、每台吊車 ${RATE.lift} 吊／天。天候、法規審查、材料交期都未計入。</p>`;}
const ON=['ns','ew','storage','cpu','gpu'];
const CV=DSX.civil({F,Strip,chunks,ctx,cl,sm,mix,rnd,mkPath,yawOf,put,put2,put3:(...a)=>put3(...a),man:(...a)=>man(...a),dust:(...a)=>dust(...a),fr,ph,TW,TD,PD,channelG,tubG,bx4});
const terH=CV.terH,SW=DSX.subWorks({F,Strip,ctx,cl,sm,mix,mkPath,yawOf,put,put2,put3:(...a)=>put3(...a),man:(...a)=>man(...a),truck:(...a)=>truck(...a),ph,tubG,bx4,CV});
// ---------- 吊裝班 ----------
function crews(){
  const{RX,RZ,laneX,acc,pods,Y}=S,C=[];
  const mk=(list,dir,sw,pathF,lead)=>{const c={list,dir,sw,x:list[0].group.position.x+list[0].s*IT_X,lifts:[],v:34,lead};C.push(c);list.forEach((p,i)=>{const zc=p.group.position.z+dir*RC;p.crew=c;for(let k=0;k<3;k++)c.lifts.push({p,k,i,zc,zb:zc+dir*RT});});c.pathF=pathF;return c;};
  const sched=(c,from,t0,len)=>{const L=c.lifts.slice(from*3),n=L.length/3,D=len/(n*3.35);L.forEach((l,j)=>{l.D=D;l.t=t0+j*D+Math.floor(j/3)*.35*D;});};
  const core=pods.filter(p=>p.type!=='gpu').sort((a,b)=>a.group.position.z-b.group.position.z),N=core.filter(p=>p.group.position.z<0).reverse(),So=core.filter(p=>p.group.position.z>=0);
  const cn=mk(N,-1,-1,z=>[[RX+2.2,acc],[RX+2.2,-RZ],[laneX+2.6,-RZ],[laneX+2.6,z],[-laneX-2.2,z],[-laneX-2.2,RZ+2.4],[-6.2,RZ+2.4],[-6.2,acc]]);
  const cs=mk(So,1,-1,z=>[[RX-2.2,acc],[RX-2.2,RZ],[laneX+2.6,RZ],[laneX+2.6,z],[-laneX+2.2,z],[-laneX+2.2,RZ-2.4],[-2.2,RZ-2.4],[-2.2,acc]]);
  const f=ph('first');cn.lifts.slice(0,3).forEach((l,k)=>{l.D=22;l.t=f.a+5+k*23.6;l.v=11;l.vo=22;});
  const c=ph('core'),n=Math.max(N.length-1,So.length);sched(cn,1,c.a+2,(c.s-4)*(N.length-1)/n);sched(cs,0,c.a+2.6,(c.s-4)*So.length/n);
  const g=ph('groups');
  Y.groups.forEach(q=>{const sx=Math.sign(q.cx),dir=Math.sign(q.cz);[1,0].forEach(inner=>{   // inner：靠核心區那一排（板車先走）
    const L=pods.filter(p=>p.type==='gpu'&&Math.abs(p.group.position.z-q.cz)<q.GD/2&&Math.abs(p.group.position.x-q.cx)<q.GW/2&&(Math.abs(p.group.position.x)<Math.abs(q.cx))===!!inner).sort((a,b)=>Math.abs(a.group.position.z)-Math.abs(b.group.position.z));
    const e=dir<0?2.2:-2.2,m=mk(L,dir,inner?-sx:sx,z=>dir<0?[[sx*(RX+e),acc],[sx*(RX+e),z],[sx*(laneX-2.2),z],[sx*(laneX-2.2),RZ-2.4],[sx*2.2,RZ-2.4],[sx*2.2,acc]]:[[sx*(RX+e),acc],[sx*(RX+e),z],[sx*(laneX+2.2),z],[sx*(laneX+2.2),RZ+2.4],[sx*6.2,RZ+2.4],[sx*6.2,acc]]);
    sched(m,0,g.a+2,g.s-4);});});
  C.forEach(c=>c.lifts.forEach(l=>{l.path=mkPath(c.pathF(l.zb),11);l.s=l.path.near(c.x,l.zb);l.v=l.v||38;}));
  S.crews=C;S.lifts=C.flatMap(c=>c.lifts);S.vanish=ph('cable').a+1.5;
}
const curLift=()=>S.crews[0].lifts.slice(0,3).filter(l=>T>=l.t-2).length-1;
const setPart=(p,k,x,y,z,yaw)=>{const m=p.parts[k],g=p.group.position,s=p.s;m.visible=true;m.position.set(s*(x-g.x),y,s*(z-g.z));m.rotation.y=yaw-(s<0?PI:0);};
const home=(p,k)=>{const m=p.parts[k];m.visible=true;m.position.copy(m.userData.home.p);m.rotation.y=m.userData.home.ry;};
const HH=[H40,H40,H20],YF=[H40/2,H40*1.5,H20/2];
function truck(path,s,col,bed='trailer'){if(s<8||s>path.L-10)return null;const a=path.at(s-4.4),b=path.at(s+5),c=path.at(s+4.9),d=path.at(s+8.4);
  const r={x:(a[0]*5+b[0]*4.4)/9.4,z:(a[1]*5+b[1]*4.4)/9.4,yaw:yawOf(a,b)},ty=yawOf(c,d);put(bed,r.x,0,r.z,r.yaw);r.tx=b[0]+Math.cos(ty)*1.6;r.tz=b[1]-Math.sin(ty)*1.6;r.ty=ty;put(col,r.tx,0,r.tz,ty);return r;}
const COL=['tractor','tractorR','tractorW'];
// 起升高度比例：.12 掛妥 → 離地 0.4 m 試吊停住 → 起升
const RISE=u=>u<.21?.4*sm(u,.12,.16):mix(.4,FLY-BED,sm(u,.21,.33));
function drawCrew(c,t,trucks){
  const Ls=c.lifts,thT=-c.dir*PI/2,sg=c.sw>0?c.dir:-c.dir;               // 迴轉方向：經過 c.sw 側
  const geom=l=>{const tx=l.k===2?l.p.group.position.x+l.p.s*SST_X:c.x,dx=tx-c.x;let e=Math.atan2(c.dir*RC,dx);while((e-thT)*sg<0)e+=sg*2*PI;while((e-thT)*sg>2*PI)e-=sg*2*PI;return{e,R:Math.hypot(dx,RC)};};
  let hk=null;
  Ls.forEach((l,j)=>{const u=(t-l.t)/l.D,{p,k}=l;
    const tl=l.t+.21*l.D,d=t<l.t?-glide(l.t-t,l.v):glide(t-tl,l.vo||l.v);      // 板車
    const tr=t>l.t-45&&t<tl+45?truck(l.path,l.s+d,COL[(j+Math.round(Math.abs(c.x)))%3]):null;if(tr)trucks.push(tr);
    const show=(v,f)=>{if(p.st[k]===v&&v!==1)return;p.st[k]=v;f();};
    if(u>=.84){show(2,()=>home(p,k));if(k===2){const q=sm(u,.86,1.03),b=p.parts[3],h=b.userData.home.p;b.visible=q>0;b.scale.x=Math.max(.01,q);b.position.x=h.x-BUS/2*(1-q);}}
    else if(u<.12){if(k===2)p.parts[3].visible=false;if(tr)show(1,()=>setPart(p,k,tr.x,BED+HH[k]/2,tr.z,tr.yaw+(Math.cos(tr.yaw)*p.s*-1>0===(Math.cos(tr.yaw)>0)?PI:0)));else show(0,()=>{p.parts[k].visible=false;});}
    else{if(k===2)p.parts[3].visible=false;const G=geom(l),q=sm(u,.33,.6),th=mix(thT,G.e,q),R=mix(RT,G.R,q),fin=p.s<0?PI:0,y1=YF[k]-HH[k]/2,y=u<.33?BED+RISE(u):u<.72?mix(FLY,y1+.6,sm(u,.6,.72)):mix(y1+.6,y1,sm(u,.74,.82));   // 就位前 0.6 m 停住對位
      const x=c.x+R*Math.cos(th),z=l.zc-R*Math.sin(th),yw=fin-sg*PI*(1-q)+.03*Math.sin(q*PI)*Math.sin(u*46);show(1,()=>setPart(p,k,x,y+HH[k]/2,z,yw));hk={th,R,top:y+HH[k],zc:l.zc,k,x,z,l,u,lyaw:yw,y};}
  });
  // 吊車
  const a=Ls[0].t,last=Ls[Ls.length-1],zEnd=last.t+last.D,c0=c===S.crews[0];if(t<(c0?ph('mob').b:a-7)||t>S.vanish)return;
  const i=Ls.findIndex(l=>l.t+.12*l.D>t),nx=i<0?null:Ls[i],pv=i<0?last:Ls[i-1];
  if(!hk){const tT=HH[nx?nx.k:0]+BED;
    if(!pv){const w=c0?1:sm(t,a-7,a-1.5);hk={th:thT,R:RT,top:mix(FLY+3,tT,sm(t,a-1,a+.12*nx.D)),zc:nx.zc+c.dir*22*(1-w),k:nx.k};}
    else{const t0=pv.t+.84*pv.D,G=geom(pv),yP=YF[pv.k]+HH[pv.k]/2,t1=nx?nx.t:t0+3,w=sm(t,t0,t1),up=sm(t,t0,mix(t0,t1,.35));
      hk={th:mix(G.e,thT,sm(w,.15,1)),R:mix(G.R,RT,w),top:nx&&t>nx.t?mix(FLY+3,tT,sm(t,nx.t,nx.t+.12*nx.D)):mix(yP,FLY+3,up),zc:nx?mix(pv.zc,nx.zc,sm(t,mix(t0,t1,.3),t1)):pv.zc+c.dir*8*sm(t,zEnd,zEnd+4),k:nx&&w>.6?nx.k:pv.k};}}
  crane(c.x,hk.zc,hk,hk.k===2?'spread20':'spread40',true);if(Ls.some(l=>Math.abs(l.zc-hk.zc)<.01))zone(c.x,hk.zc);
  if((c0||t>a-1.6)&&(nx||t<zEnd+3))crewMen(c,t,hk,nx,pv);
  if(c0&&t>=ph('first').a&&t<ph('core').a&&hk.l)S.tag={x:hk.x,y:hk.top+1,z:hk.z,l:hk.l,R:hk.R,u:hk.u,h:Math.max(0,hk.y)};
}
// 人員：掛鉤 2、就位 2、指揮 1，外加高空作業車。吊掛物移動時人都在吊掛範圍外（非迴轉側或板車外側）
function crewMen(c,t,hk,nx,pv){
  const l=hk.l||(nx&&(!pv||t>pv.t+pv.D*.98)?nx:pv||nx),u=(t-l.t)/l.D,pz=l.p.group.position.z,n=-c.sw,x=c.x,near=sm(u,-.1,-.01)*(1-sm(u,.11,.16)),jn=c.lifts.find(q=>q.i===l.i+1),zt=l.zb+c.dir*(5.8-3.6*near)+(l.k===2?(jn?jn.zb-l.zb:c.dir*9)*sm(u,.16,.4):0);   // 吊車退位前，人員先退到下一個車位之外
  const mv=near>.02&&near<.98;[-1,1].forEach(q=>man(mv?'walker':near>=.98?(u<.05?'bend':'worker'):'worker',x+q*(l.k===2?3.6:mix(3.6,5.4,near)),zt,near<.5&&u>.1&&mv?-c.dir*PI/2:c.dir*PI/2));
  const land=l.k===2?0:sm(u,.72,.76)*(1-sm(u,.9,1)),ex=x+n*mix(9.6,7.2,land);
  const lk=land>.98&&u>.82&&u<.96;[-1,1].forEach(q=>man(lk&&l.k===0?'bend':'worker',ex,pz+q*(lk?1.05:.75)-c.dir*.2*(lk?0:1),n>0?PI:0));
  man('signal',x+n*7.4,hk.zc+c.dir*.5,n>0?PI:0);if(c===S.crews[0]){put('anemo',x+n*9.4,0,hk.zc+c.dir*2.4);put('toolbox',x+n*10.6,0,pz-c.dir*1.6,PI/2);if(l.k===0&&u>.86||l.k===1&&u<0){man('surveyor',x+n*12.2,pz+c.dir*0+2.6,n>0?PI:0);}if(l.k===2&&u>.9&&u<1.5){const X=l.p.group.position.x+l.p.s*(IT_X+SST_X)/2;man('bend',X,pz-c.dir*2.1,c.dir>0?-PI/2:PI/2);}}S.men.sig={x:x+n*7.4,z:hk.zc};
  // 控制繩：貨櫃非迴轉側端角到就位人員
  if(hk.l&&l.k<2&&u>.5&&u<.82){const h=6.1,X=hk.x+Math.cos(hk.lyaw)*h*(Math.cos(hk.lyaw)*n>0?1:-1),Z=hk.z-Math.sin(hk.lyaw)*h*(Math.cos(hk.lyaw)*n>0?1:-1);const px=-Math.sin(hk.lyaw)*1.1,pw=-Math.cos(hk.lyaw)*1.1;if(Math.hypot(X-ex,Z-pz)<16)[-1,1].forEach(q=>{const s=Math.sign(pw||1)===q?1:-1;put3('tagl',[X+px*s,hk.y+.2,Z+pw*s],[ex-n*.3,1.1,pz+q*.75-c.dir*.2]);});}
  // 高空作業車：CDU 就位後上鎖
  const up=l.k===1?sm(u,.8,.88):l.k===2?1-sm(u,0,.2):0,mx=x+n*8.6,mz=pz-c.dir*3.2,by=mix(1.5,3.1,up),bx=mix(mx,x+n*6.9,up),bz=mix(mz+c.dir*.2,pz-c.dir*1.5,up);
  put('mewp',mx,0,mz,PI/2);put3('beam',[mx,1.4,mz],[bx,by,bz],1);put('basket',bx,by,bz);man('worker',bx,bz,n>0?PI:0,by+.03);
}
// 吊車迴轉範圍警示圈（尾部迴轉半徑 5.86 m，圍在 6.5 m）
const zone=(x,z)=>{const R=6.5,n=10;for(let i=0;i<n;i++){const a=(i+.5)/n*2*PI,b=(i+1.5)/n*2*PI,p=[x+R*Math.cos(a),z+R*Math.sin(a)],q=[x+R*Math.cos(b),z+R*Math.sin(b)];put('stanch',p[0],0,p[1]);put3('tape',[p[0],.92,p[1]],[q[0],.92,q[1]],1);}};
// 就位後：基座固定座（IT、SST 四角）、IT 貨櫃頂的堆疊扭鎖（CDU 就位前看得到）
function fixings(){S.pods.forEach(p=>{const g=p.group.position,c=(X,h,y,n)=>[-1,1].forEach(a=>[-1,1].forEach(b=>put(n,g.x+p.s*X+a*h,y,g.z+b*(n==='anchor'?.95:1.13),a>0?0:PI)));if(p.st[0]===2){c(IT_X,6.17,0,'anchor');if(p.st[1]!==2)c(IT_X,5.98,H40,'tlock');}if(p.st[2]===2)c(SST_X,3.1,0,'anchor');});}
const man=(k,x,z,yaw,y=0)=>{put(k,x,y,z,yaw+.12*Math.sin(T*1.7+x));if(y<.5)S.men.push([x,z]);};
// 兩點之間拉伸的零件：k=1 梁（沿 +x）、否則單位長度往 -y
const _a=new THREE.Vector3(),_b=new THREE.Vector3(),AX=[new THREE.Vector3(0,-1,0),new THREE.Vector3(1,0,0)];
const put3=(n,a,b,k=0,w=1)=>{_a.set(...a);_b.set(...b).sub(_a);const L=_b.length();if(L<.02)return;o3.position.copy(_a);o3.quaternion.setFromUnitVectors(AX[k],_b.divideScalar(L));o3.scale.set(k?L:w,k?w:L,w);o3.updateMatrix();fleet.put(n,o3.matrix);};
const mats=(x,z,n=4)=>{const s=1.2,k0=Math.round(z/s);for(let i=-n;i<=n;i++)[-1,1].forEach(q=>{if(i>-n||q>0||1)put('mat',x+q*2.55,0,(k0+i)*s);});};
const BSEC=[['bs8',0],['bs9',8],['bs9',17],['bs3',26],['bst',29]];
function crane(x,z,h,tool,mat){const al=Math.acos(cl((h.R-BX)/BOOM)),ty=BY+BOOM*Math.sin(al),c=Math.cos(h.th),s=-Math.sin(h.th);
  if(mat){mats(x,z);S.cranes.push([x,z]);}
  put('crCar',x,MAT,z,PI/2);[-1,1].forEach(q=>put('crTrack',x+q*2.55,MAT,z,PI/2));put('crTop',x,MAT,z,h.th);[0,1,2].forEach(i=>put('cwt',x,MAT+i*.76,z,h.th));boom(x,z,h.th,al,5);
  const px=x+h.R*c,pz=z+h.R*s,hy=h.top+5+1.45;put('rope',px,ty,pz,h.th,0,1.5,Math.max(.1,ty-hy),1.5);put('hook',px,hy,pz,h.th);
  if(tool)put(tool,px,h.top+5,pz,h.lyaw!==undefined?h.lyaw:h.th+PI/2);}
function boom(x,z,th,al,n){const c=Math.cos(th),s=-Math.sin(th),X=r=>[x+(BX+r*Math.cos(al))*c,BY+r*Math.sin(al),z+(BX+r*Math.cos(al))*s];
  BSEC.slice(0,n).forEach(([k,o])=>put2(k,...X(o),th,al));if(n===5&&al>.05)[-.12,.12].forEach(q=>put3('wire',[x-.1*c-q*s,2.95+MAT,z-.1*s+q*c],X(36.6)));if(n===5)[-.5,.5].forEach(q=>put3('pend',[x-3.4*c-q*s,8.2+MAT,z-3.4*s+q*c],X(36.4)));}
// ---------- 履帶吊組裝 ----------
function mob(t){const m=ph('mob'),u=(t-m.a)*36/m.s;if(u<-6||u>=46)return;const c=S.crews[0],x=c.x,z=c.lifts[0].zc,dir=c.dir,zb=z+dir*RT,v=13;
  const P0=S.mobP||(S.mobP=[z,zb].map(q=>mkPath([[S.RX+2.2,S.acc],[S.RX+2.2,q],[-S.laneX-2.2,q],[-S.laneX-2.2,S.RZ+2.4],[-6.2,S.RZ+2.4],[-6.2,S.acc]],11)));
  const run=(P,X,Z,ta,tl,kind)=>{const s=P.near(X,Z)+(u<ta?-glide(ta-u,v):glide(u-tl,v));if(s<8||s>P.L-12)return null;const a=P.at(s-4.4),b=P.at(s+5),e=P.at(s+4.9),f=P.at(s+8.4),r={x:(a[0]*5+b[0]*4.4)/9.4,z:(a[1]*5+b[1]*4.4)/9.4,yaw:yawOf(a,b)},ty=yawOf(e,f);put(kind,r.x,0,r.z,r.yaw);r.tx=b[0]+Math.cos(ty)*1.6;r.tz=b[1]-Math.sin(ty)*1.6;r.ty=ty;put('tractorW',r.tx,0,r.tz,ty);S.mobT.push(r);return r;};
  const T3=run(P0[1],x,zb,30.4,34.4,'trailer');if(T3&&(u<=31.6||u>=33.9))put('testw',T3.x,BED,T3.z,T3.yaw);if(u>=36)return;if(u>30.4&&u<34.4)S.labs.push([x,7.4,zb,'試吊塊 37 t，離地 0.5 m 停住']);
  if(u>3)mats(x,z,Math.min(4,Math.floor((u-3)*3)));
  // 本體：低板車載入 → 自撐頂升 → 板車開走 → 裝履帶後落到路基墊上
  const lb=run(P0[0],x,z,3.5,5.4,'lowbed'),up=sm(u,4,5),dn=sm(u,10,11);
  if(u>=3.5||lb){const X=u<3.5?lb.x:x,Z=u<3.5?lb.z:z,yw=u<3.5?lb.yaw+PI:0,y=u<3.5?.28:mix(mix(.28,.75,up),MAT,dn);put('crCar',X,y,Z,yw+PI/2);put('crTop',X,y,Z,yw);
    if(u>4&&u<11)[-1,1].forEach(a=>[-1,1].forEach(b=>put('jackleg',x+a*1.6,MAT*0,z+b*1.75,0,0,1,cl((y+.5)/1.4,.2,1),1)));
    }
  if(u>5.5&&u<25)put('hpu',x-5.6,0,z+dir*6.6,0);if(u>13.6&&u<24){put('toolbox',x+7,0,z-dir*2.6,0);[8,17,26,29].forEach((o,i)=>{const a=14.2+(i+1)*1.35;if(u>a+.6&&u<a+2.1)man('bend',x+BX+o,z+dir*2.0,dir*PI/2);});}
  const T1=run(P0[1],x,zb,5.6,8.5,'trailer'),T2=run(P0[1],x,zb,11.4,15.6,'trailer');
  // 逐件：[零件, 車, 車上位置, 目標, 起, 迄, 輔助吊]
  const ps=[];[-1,1].forEach((q,i)=>ps.push(['crTrack',T1,0,x+q*2.55,z,PI/2,i,5.9+i*1.8,7.5+i*1.8,0,MAT]));
  for(let i=0;i<3;i++)ps.push(['cwt',T2,(i-1)*3,x,z,0,i,11.7+i*1.3,12.9+i*1.3,0,MAT+i*.76,5.1]);
  BSEC.forEach(([k,o],i)=>ps.push([k,null,0,x+BX+o,z,0,i,14.2+i*1.35,15.5+i*1.35,1,BY]));
  const hold=[[x-11.3,z-dir*7.5,PI],[x+19,z-dir*6.5,0]],act=[null,null];
  // 車上位置：[沿車長, 橫向, 高]；履帶兩條並排、配重三疊。臂節疊放運輸會超高，所以分車先運到，單層排在吊車旁的堆置區
  ps.forEach(([k,Tr,off,px,pz,yw,i,a,b,g,y,ex])=>{const len=k==='bst'||k==='bs8'?8:k==='bs9'?9:k==='bs3'?3:0,cx=len/2-(ex||0);   // cx：重心相對零件原點
    const on=k==='crTrack'?[0,i?.62:-.62,BED]:k==='cwt'?[off,0,BED-1.77]:null,LAY=[px,1.0,zb+dir*4.2,0];
    const bed=T=>{const c=Math.cos(T.yaw),s=-Math.sin(T.yaw),w=T.yaw+(len||k==='cwt'?PI:0),X=T.x+on[0]*c-on[1]*s,Z=T.z+on[0]*s+on[1]*c;return[X-cx*Math.cos(w),on[2],Z+cx*Math.sin(w),w];};
    if(u<a){if(len){if(u>-2)put(k,...LAY);}else if(Tr)put(k,...bed(Tr));return;}
    if(u>=b){if(!len||u<21.8)put(k,px,y,pz,yw);return;}
    const A0=len?LAY:bed({x,z:zb,yaw:PI}),W1=k==='crTrack'?PI+PI/2:len?0:2*PI,w=(u-a)/(b-a),mv=sm(w,.25,.75),hh=Math.max(A0[1],y)+(k==='cwt'?3.2:2.6),Y=w<.5?mix(A0[1],hh,sm(w,0,.3)):mix(hh,y,sm(w,.7,1)),W=mix(A0[3],W1,mv),gx=mix(A0[0]+cx*Math.cos(A0[3]),px+cx*Math.cos(yw),mv),gz=mix(A0[2]-cx*Math.sin(A0[3]),pz-cx*Math.sin(yw),mv);
    put(k,gx-cx*Math.cos(W),Y,gz+cx*Math.sin(W),W);const tp=k==='cwt'?2.5:k==='crTrack'?1.3:.8,ax=k==='cwt'?[[-.6,-1.7],[-.6,1.7],[.6,-1.7],[.6,1.7]]:[[-2.4,-.4],[2.4,-.4],[-2.4,.4],[2.4,.4]];act[g]=w>.93?[gx,gz,Y+tp+3]:[gx,gz,Y+tp+3,ax.map(([a,d])=>[gx+a*Math.cos(W)+d*Math.sin(W),Y+tp,gz-a*Math.sin(W)+d*Math.cos(W)])];});
  hold.forEach(([X,Z,y],g)=>{if(u<4||u>31)return;if(u>25){const E=g?1:-1,Q=S.mobX||(S.mobX=[]),P=Q[g]||(Q[g]=mkPath([[X,Z],[E*(S.RX-3.2),Z],[E*(S.RX-3.2),S.acc]],11)),d=P.L*sm(u,25,31),a=P.at(cl(d-2,0,P.L-.2)),b=P.at(cl(d+2,.2,P.L)),q=P.at(cl(d,.1,P.L-.1));SW.mobile(q[0],q[1],yawOf(a,b),0,0,0,null,{trav:1});return;}const p=act[g]||[X+(g?-1:1)*7,Z+dir*7,7];SW.mobile(X,Z,y,p[0],p[1],p[2],p[3],{H:15.5});});
  if(u>13.5&&u<22)[8,17,26,35].forEach(o=>{if(u>14.2+o/9*1.35)put('crib',x+BX+o,0,z,0,0,1,1.15,1);});
  if(u>=21.8){const e=sm(u,22,27),th=mix(0,-dir*PI/2,sm(u,27.4,29.8)),R=BX+BOOM*Math.cos(mix(0,Math.acos((RT-BX)/BOOM),e));boom(x,z,th,mix(0,Math.acos((RT-BX)/BOOM),e),5);const al=mix(0,Math.acos((RT-BX)/BOOM),e),ty=BY+BOOM*Math.sin(al),px=x+R*Math.cos(th),pz=z-R*Math.sin(th),hy=u<30.6?mix(1.9,FLY+3+6.45,sm(u,25,29.8)):u<33.5?mix(FLY+9.45,BED+6.6,sm(u,30.6,31.6))+.5*sm(u,32,32.4)*(1-sm(u,33.1,33.5)):mix(BED+6.6,FLY+9.45,sm(u,34,36));put('rope',px,ty,pz,th,0,1,Math.max(.1,ty-hy),1);put('hook',px,Math.min(hy,ty-.1),pz,th);if(u>31.6&&u<33.9){const y=BED+.5*sm(u,32,32.4)*(1-sm(u,33.1,33.5));put('testw',x,y,zb,0);[-1.1,1.1].forEach(a=>[-1.14,1.14].forEach(b=>put3('slg',[px,hy-1.6,pz],[x+a,y+2.05,zb+b])));}}
  [[-5,5],[4.6,5.4],[13,3.2],[25,-3.4],[36,3]].forEach(([dx,dz],i)=>(u<25||i<2)&&man(i===1?'signal':'worker',x+dx,z+dz*-dir,i));
  const L=u<11?[[x,4.6,z,'吊車本體 36.7 t'],[x+2.5,2.4,z,u>9?'履帶 14.4 t／條':'']]:u<15.6?[[x-5,5,z,'後配重 61.3 t']]:u<22?[[x+18,4,z,'37 m 主臂（8＋9＋9＋3＋8）'],[x+30,2.4,zb+dir*4.2,'臂節堆置區']]:[[x+10,14,z,'起臂']];L.forEach(q=>q[3]&&S.labs.push(q));
}
// ---------- 各階段畫面 ----------
const GC={day:new THREE.Color('#4d5236').convertSRGBToLinear(),gnd:new THREE.Color('#050608')};
const SKY={n:new THREE.Color('#06080a'),d:new THREE.Color('#8fa6b8').convertSRGBToLinear()};
const day=t=>sm(t,0,1.5)*(1-sm(t,ph('test').a+4,ph('live').a+3));
function light(t){const d=day(t);ctx.scene.background.copy(SKY.n).lerp(SKY.d,d);ctx.scene.fog.color.copy(ctx.scene.background);ctx.sun.intensity=mix(.95,1.25,d);ctx.hemi.intensity=mix(.55,.62,d);ctx.ground.visible=false;S.gnd.material.color.copy(GC.gnd).lerp(GC.day,d);S.temp.visible=t>ph('survey').a+7&&t<ph('test').a;
  const n=sm(t,ph('live').a-4,ph('live').a+1);S.site.lamps.visible=S.site.pools.visible=S.site.poles.visible&&n>0;S.site.lampM.color.set('#fff1cf').multiplyScalar(n);S.site.poolM.opacity=.28*n;}
const rise=(g,q)=>{g.visible=q>0;g.scale.y=Math.max(.001,q);};
let dustN=0;const dust=(x,y,z,k=1)=>{const a=S.dust.geometry.attributes.position;for(let i=0;i<k&&dustN<300;i++)a.setXYZ(dustN++,x+(rnd(dustN*3+Math.floor(T*6))-.5)*6,y+1+rnd(dustN*7)*2,z+(rnd(dustN*5+Math.floor(T*6))-.5)*6);};
function survey(t){const f=fr('survey',t),{RX,RZ,zSub,site}=S;
  rise(site.fence,sm(f,.25,.6));
  if(t>ph('live').a)return;const gone=t>ph('cable').b;if(f>.35&&f<1)S.labs.push([RX+24,3.4,RZ+19,'工務所']);if(f>.6&&f<1)S.labs.push([0,2.6,RZ+34,'洗車台'],[46,1.6,RZ+30,'沉砂池']);
  if(f>.1&&!gone)[0,1,2].forEach(i=>{const s=sm(f,.1+i*.08,.3+i*.08);if(s>0)put('cabin',RX+24,mix(.6,0,s),RZ+16+i*3.2+(1-s)*40,0);});
  if(t<ph('trench').a){const xs=[-RX,-S.laneX,S.laneX,RX],zs=[-RZ,-RZ/3,RZ/3,RZ];xs.forEach((x,i)=>zs.forEach((z,k)=>{const o=(i*4+k)/16;if(f>.25+o*.6&&CV.prog(t).s<CV.passT(x,z,4)-.05)put('stake',x,terH(x,z,t),z,o*9);}));
    if(t<ph('grade').a+.2)[[-40,20],[30,-30],[10,45],[-20,-70]].forEach(([x,z],i)=>{const q=f*14*(i%2?1:-1),X=x+q,Y=terH(X,z,t);put('tripod',X,Y,z);put('worker',X-.8,terH(X-.8,z,t),z,0);put('worker',X+16,terH(X+16,z+3,t),z+3,PI);put('stake',X+16.6,terH(X+16.6,z+3,t),z+3);});
    if(t<ph('grade').a+3)[0,1,2].forEach(i=>{const z=mix(S.acc-20,RZ+20+i*8,sm(f,.02+i*.05,.35+i*.05));put('pickup',RX+(z<RZ+40?16*sm(RZ+40-z,0,12):0),0,z,PI/2);});}
}
function cables(t){const f=fr('cable',t);[['power',0,.38],['ew',.3,.75],['ns',.62,1]].forEach(([k,a,b])=>{const q=cl((f-a)/(b-a));S.cab[k].forEach(c=>{const p=cl((q-c.o)/c.d);c.l.visible=p>0;if(c.last===p)return;c.last=p;let run=p*c.tot;c.seg.forEach(s=>{const e=cl(run/s.len);run-=s.len;s.m.visible=e>0;s.m.scale.x=Math.max(.001,e);s.m.position.set(s.p.x-Math.cos(s.yaw)*s.len*(1-e)/2,s.p.y,s.p.z+Math.sin(s.yaw)*s.len*(1-e)/2);});});});
  if(f<=0||f>=1)return;S.Y.groups.forEach((g,i)=>{const z=g.cz+Math.sin(t*.35+i)*18,y=Math.cos(t*.35+i)>0?-PI/2:PI/2;put('pickup',g.cx+2.6,0,z,y);put('reel',g.cx-1,0,g.cz+Math.sign(g.cz)*12,PI/2);[-3,3].forEach(d=>put('worker',g.cx+d,0,z+d*2,d));});
  S.pods.forEach((p,i)=>{if(i%3===0)put('worker',p.outer.x+p.s*-1,0,p.group.position.z+.4,p.s<0?PI:0);});}
const DC={b:new THREE.Color('#3aa0ff'),y:new THREE.Color('#ffb627'),g:new THREE.Color('#7ccf22')};
function testing(t){const f=fr('test',t),n=S.seq.length,im=S.dia,L=fr('live',t),show=f>0&&L<.95;im.visible=show;if(show){S.seq.forEach((p,i)=>{const o=i/n*.38,a=f-.02-o,st=a<0?0:f-.5-o*.95<0?1:f-.62-o*.9<0?2:3,on=i<n*cl((L-.4)/.45);const k=st&&!on?1+.1*Math.sin(t*4+i):0;o3.position.set(p.group.position.x+p.s*IT_X,H40*2+2.2,p.group.position.z);o3.rotation.set(0,t,0);o3.scale.set(k,k,k);o3.updateMatrix();im.setMatrixAt(i,o3.matrix);im.setColorAt(i,st===1?DC.b:st===2?DC.y:DC.g);});im.instanceMatrix.needsUpdate=true;im.instanceColor.needsUpdate=true;}
  if(f>0&&f<1)S.Y.groups.forEach((g,i)=>{const z=g.cz+(f-.5)*30;put('pickup',g.cx,0,z,-PI/2);[0,1].forEach(j=>put('worker',g.cx+(j?3.5:-3.5),0,z+6,j*PI));});}
function live(t){const f=fr('live',t),n=S.seq.length,b=(per,ph=0)=>.5-.5*Math.cos((t/per+ph)*PI*2);
  S.Y.sub.material.emissiveIntensity=f>.02?sm(f,.02,.12)*(.4+.9*b(3.2)):0;ctx.busM.emissiveIntensity=f>.28?sm(f,.28,.38)*.7*b(3.2,.3):0;
  const k=cl((f-.4)/.45)*n,idx={},cnt={};S.seq.forEach((p,i)=>{cnt[p.type]=(cnt[p.type]||0)+1;if(i<k)idx[p.type]=(idx[p.type]||0)+Math.min(1,k-i);});
  Object.keys(ctx.CDU_TOP).forEach(ty=>{ctx.CDU_TOP[ty].emissiveIntensity*=cl((idx[ty]||0)/(cnt[ty]||1));});
  ctx.zones.forEach(z=>{z.visible=f>.85;});
  S.onKw=S.seq.reduce((a,p,i)=>a+ctx.podKw(p)*cl(k-i),0);}
// ---------- 鏡頭 ----------
function cams(){const{RX,RZ,zSub}=S,c=S.crews[0],z=c.lifts[0].zc,x=c.x,g=S.Y.groups[3],K=[],a=(id,f,p,q)=>K.push([mix(ph(id).a,ph(id).b,f),p,q]);
  a('survey',0,[170,80,210],[50,0,40]);a('survey',.45,[RX+50,15,RZ+46],[RX+12,1,RZ+8]);a('survey',.62,[RX+46,17,RZ+40],[RX+4,1,RZ]);a('survey',1,[42,8,-10],[22,1,-30]);
  a('grade',.1,[62,17,52],[30,0,14]);a('grade',.24,[20,40,96],[4,0,0]);a('grade',.31,[80,9,14],[58,1.5,-6]);a('grade',.45,[79,8,-4],[57,1.5,-22]);a('grade',.6,[86,11,58],[62,0,38]);a('grade',.74,[-60,60,112],[-14,0,4]);a('grade',.84,[50,13,46],[30,0,18]);a('grade',.93,[RX+22,17,40],[RX-2,0,14]);a('grade',1,[-60,75,110],[0,0,-15]);
  a('trench',.12,[-62,20,34],[-34,0,0]);a('trench',.29,[-67,9,18],[-79,0,2]);a('trench',.45,[-71,8,12],[-79,-.8,-4]);a('trench',.64,[-68,8,-34],[-78.8,-.4,-50]);a('trench',.82,[-66,11,22],[-78,0,4]);a('trench',1,[0,60,70],[0,0,-10]);
  a('pads',.12,[62,11,30],[40,0,12]);a('pads',.42,[80,17,48],[44,2,20]);a('pads',.62,[104,30,92],[52,0,34]);a('pads',.85,[RX+20,24,40],[RX-6,0,0]);a('pads',1,[125,60,120],[30,0,0]);
  const Z=zSub;a('sub',.03,[36,17,Z-20],[0,0,Z-34]);a('sub',.1,[30,15,Z+14],[-2,1,Z-9]);a('sub',.17,[36,15,Z+7],[12,3,Z-13]);a('sub',.245,[27,11,Z-37],[6,3,Z-20]);a('sub',.31,[45,11,Z+9],[8,2,Z-6]);a('sub',.42,[33,12,Z+5],[4,2,Z-9]);a('sub',.52,[-35,12,Z-30],[-12,4,Z-14]);a('sub',.6,[-38,17,Z+38],[-6,2,Z+8]);a('sub',.68,[27,13,Z+34],[8,2,Z+4]);a('sub',.75,[35,12,Z-1],[14,3,Z-11]);a('sub',.84,[38,19,Z-58],[8,5,Z-36]);a('sub',.92,[-40,17,Z-46],[0,3,Z-22]);a('sub',1,[48,30,Z+36],[0,8,Z-34]);
  a('mob',.05,[x+34,17,z+26],[x+8,1,z-3]);a('mob',.36,[x-4,14,z+25],[x+2,1,z-3]);a('mob',.55,[x+40,18,z+25],[x+16,2,z-4]);a('mob',.8,[x+44,20,z+30],[x+4,12,z]);a('mob',.92,[x+24,8,z-24],[x+1,4,z-7]);a('mob',1,[x+24,7,z-24],[x+2,3,z-8]);
  a('first',.035,[x+20,6,z-20],[x+2,2.4,z-9]);a('first',.1,[x+16,4.5,z-20],[x+3,3,z-9]);a('first',.17,[x+27,12,z+8],[x,7,z]);a('first',.245,[x+19,6,z+22],[x+1,3,z+10]);a('first',.32,[x+15,4,z+20],[x+5,1.4,z+10]);a('first',.44,[x+30,13,z+14],[x,6,z]);a('first',.55,[x+20,8,z+23],[x+3,4,z+10]);a('first',.64,[x+16,6.5,z+20],[x+5,3.4,z+10]);a('first',.76,[x+27,15,z-14],[x,5,z]);a('first',.9,[x-27,10,z+25],[x-5,3,z+10]);a('first',1,[x-32,14,z+22],[x-5,4,z+5]);
  a('core',.15,[62,38,44],[4,4,0]);a('core',1,[-52,46,72],[0,2,0]);
  a('groups',.06,[RX+40,46,112],[34,2,24]);a('groups',.3,[g.cx+2,22,g.cz+66],[g.cx,4,g.cz-4]);a('groups',.55,[0,75,150],[0,0,10]);a('groups',.78,[-RX-30,34,70],[-44,3,10]);a('groups',1,[-60,110,150],[0,0,0]);
  a('cable',.12,[30,60,zSub+20],[0,0,zSub+46]);a('cable',.5,[62,62,70],[14,0,0]);a('cable',1,[-50,70,90],[0,0,0]);
  a('test',.3,[g.cx+34,26,g.cz+46],[g.cx,4,g.cz]);a('test',1,[80,70,120],[0,0,-6]);
  a('live',.12,[56,30,zSub+50],[0,5,zSub-20]);a('live',.3,[70,60,40],[0,0,-40]);a('live',.6,[95,75,120],[0,0,0]);a('live',1,'bird');return K;}
function camAt(t){const K=S.cams;let i=0;while(i<K.length-2&&K[i+1][0]<=t)i++;const A=K[i],B=K[i+1],w=sm(t,A[0],B[0]),r=Math.max(2*S.RX,2*S.RZ)*.93,bird=[r*.5,r*.62,r*.85],bt=[0,0,-6];
  const v=(p,d)=>p==='bird'?d:p;const p=v(A[1],bird),q=v(B[1],bird),m=A[2]||bt,n=B[2]||bt;for(let k=0;k<3;k++){ctx.goal.p.setComponent(k,mix(p[k],q[k],w));ctx.goal.t.setComponent(k,mix(m[k],n[k],w));}}
// ---------- 繪製 ----------
function draw(t){fleet.begin();dustN=0;S.tag=null;S.mobT=[];S.men=[];S.mac=[];S.cranes=[];S.labs=[];S.now=t;CV.terrain(t,1-sm(t,ph('live').a-3,ph('live').a+4));survey(t);CV.grade(t);CV.ditch(t);CV.trench(t);CV.pads(t);light(t);SW.draw(t);mob(t);const tr=[];S.crews.forEach(c=>drawCrew(c,t,tr));S.trucks=tr;fixings();cables(t);testing(t);live(t);
  fleet.end();S.dust.visible=dustN>0;S.dust.geometry.setDrawRange(0,dustN);S.dust.geometry.attributes.position.needsUpdate=true;}
let txt='';
function ui(t){const i=phaseAt(t),p=PH[i],f=(t-p.a)/p.s,s=p.x(f);if(s!==txt){txt=s;$('dep-text').textContent=s;}$('dep-n').textContent=`${i+1} / ${PH.length}　約 ${S.qty.d[p.id]} 工作天 ⚠`;if($('dep-title').textContent!==p.t)$('dep-title').textContent=p.t;
  $('dep-range').value=t;[...$('dep-seg').children].forEach((e,k)=>e.style.setProperty('--p',cl((t-PH[k].a)/PH[k].s)*100+'%'));
  const L=S.lifts,done=L.filter(l=>t>=l.t+.84*l.D).length,sst=L.filter(l=>l.k===2&&t>=l.t+.84*l.D).length;
  $('ds-pod').textContent=`${sst} / ${S.pods.length}`;$('ds-lift').textContent=`${done} / ${L.length}`;$('ds-sst').textContent=(sst*ctx.SST_MW).toFixed(1);$('ds-mw').textContent=(S.onKw/1000).toFixed(1);
  $('dep-cam').setAttribute('aria-pressed',ctx.follow);$('dep-play').textContent=t>=END?'重播':playing?'暫停':'播放';$('dep-prev').disabled=t<=.01;$('dep-next').disabled=t>=END;
  const g=S.tag,e=$('dep-tag');e.hidden=!g;if(g){const v=V1.set(g.x,g.y,g.z).project(ctx.camera);e.hidden=v.z>1;const D=[`40' IT 貨櫃｜${ctx.typeName(g.l.p.type)}`,"40' Dry Cooler CDU｜2 MW","20' SST 電力貨櫃｜2.5 MW"];const w=g.l.k?0:WT[g.l.p.type],R=rated(g.R);e.innerHTML=`<b>${D[g.l.k]}</b><br>${w?`貨櫃 ${w} t＋吊具 ${RIG} t ⚠`:'重量：文件未提供'}<br>${g.u<.16?'掛妥、拉緊索具':g.u<.21?'試吊停住':g.u<.33?'起升':g.u<.6?'迴轉':g.u<.74?'下降對位':'就位'}｜櫃底離地 ${g.h.toFixed(1)} m<br>半徑 ${g.R.toFixed(1)} m｜額定 ${R.toFixed(1)} t${w?`｜負載率 ${((w+RIG)/R*100).toFixed(0)}%`:''}`;e.style.transform=`translate(-50%,-100%) translate(${(v.x+1)/2*innerWidth}px,${(1-v.y)/2*innerHeight}px)`;}}
const V1=new THREE.Vector3(),LB=[];
function labels(){const box=$('dep-labs');S.labs.forEach((q,i)=>{const e=LB[i]||(LB[i]=box.appendChild(document.createElement('span')));const v=V1.set(q[0],q[1],q[2]).project(ctx.camera);e.hidden=v.z>1||Math.abs(v.x)>.97||Math.abs(v.y)>.95;if(e.textContent!==q[3])e.textContent=q[3];e.style.transform=`translate(-50%,-100%) translate(${(v.x+1)/2*innerWidth}px,${(1-v.y)/2*innerHeight}px)`;});for(let i=S.labs.length;i<LB.length;i++)LB[i].hidden=true;}
function tick(dt){if(playing){T=Math.min(END,T+dt*speed);if(T>=END)playing=false;}
  if(ctx.follow)camAt(T);const moved=T!==lastT;lastT=T;draw(T);ui(T);labels();return moved;}
function start(t=0){if(active)return;ctx.prepare();S={};setup();active=true;api.active=true;T=t;lastT=-1;document.body.classList.add('deploying');$('deploy').hidden=$('dep-stat').hidden=false;$('dep-range').max=END;
  $('dep-qty').innerHTML=qtyHtml();$('dep-seg').innerHTML=PH.map(p=>`<i style="flex:${p.s}"></i>`).join('');const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;ctx.setCam(!calm);playing=!calm;$('dep-play').focus();}
function stop(){if(!active)return;active=false;api.active=false;playing=false;const h=S.site,q=h.sub;
  S.pods.forEach(p=>{p.parts.forEach((m,k)=>{home(p,k);m.scale.set(1,1,1);});});
  [h.road,h.mark,h.pad].forEach(s=>s.update(1.5));q.reset();[h.fence,h.poles].forEach(g=>rise(g,1));[h.lamps,h.pools,...S.Y.vaults].forEach(m=>{m.visible=true;});h.lampM.color.set('#fff1cf');h.poolM.opacity=.28;
  Object.values(S.cab).forEach(a=>a.forEach(c=>c.seg.forEach(s=>{s.m.visible=true;s.m.scale.x=1;s.m.position.copy(s.p);})));
  ctx.scene.background.copy(SKY.n);ctx.scene.fog.color.copy(SKY.n);ctx.sun.intensity=.95;ctx.hemi.intensity=.55;ctx.ground.visible=true;
  ctx.scene.remove(S.root);S.root.traverse(m=>{if(m.isInstancedMesh)m.dispose();if(m.geometry&&!Object.values(fleet.p).some(p=>p.im===m))m.geometry.dispose();});
  document.body.classList.remove('deploying');$('deploy').hidden=$('dep-stat').hidden=$('dep-tag').hidden=$('dep-qty').hidden=true;LB.forEach(e=>{e.hidden=true;});$('dep-qbtn').setAttribute('aria-pressed',false);S.mask.tex.dispose();ctx.restore();$('dep-btn').focus();}
// ---------- 操作 ----------
const seek=t=>{T=cl(t,0,END);},toggle=()=>{if(T>=END)T=0;playing=!playing;};
const step=d=>{const i=phaseAt(T);seek(d>0?(i===PH.length-1?END:PH[i].b):T-PH[i].a>2?PH[i].a:PH[Math.max(0,i-1)].a);};
$('dep-btn').addEventListener('click',()=>start());$('dep-close').addEventListener('click',stop);$('dep-play').addEventListener('click',toggle);$('dep-prev').addEventListener('click',()=>step(-1));$('dep-next').addEventListener('click',()=>step(1));
$('dep-qbtn').addEventListener('click',()=>{const q=$('dep-qty');q.hidden=!q.hidden;$('dep-qbtn').setAttribute('aria-pressed',!q.hidden);});
$('dep-range').addEventListener('input',e=>seek(+e.target.value));$('dep-cam').addEventListener('click',()=>ctx.setCam(!ctx.follow));
$('dep-speed').addEventListener('click',()=>{speed=speed===4?.5:speed*2;$('dep-speed').textContent=speed+'×';});
addEventListener('keydown',e=>{if(!active)return;const k=e.key,btn=e.target.tagName==='BUTTON',rg=e.target.type==='range';if(k==='Escape')stop();else if(k===' '&&!btn)toggle();else if(k==='ArrowRight'&&!rg)step(1);else if(k==='ArrowLeft'&&!rg)step(-1);else return;e.preventDefault();e.stopImmediatePropagation();});
const api={active:false,start,stop,tick,seek,PH,END,play:v=>{playing=v;},get T(){return T;},get S(){return S;}};
return api;};
