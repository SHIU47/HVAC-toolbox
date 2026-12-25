// DSX POD 園區檢視頁：六種 POD（各帶 20' 800 VDC 電力貨櫃）3×2 排列
// 點選一台（標籤或模型）→ 鏡頭飛過去；開門、爆炸、分類勾選只作用在選中的那台；透視作用在全部
// 依據：NVIDIA DSX POD Technical Overview v01（p10 六種 POD、p11 規格表）
// 相依：three.js r128、OrbitControls、Reflector（選用）、DSX 函式庫
(() => {
const {tex,v3,clamp}=DSX.util;
const E=DSX.equipment;

// ---------- 渲染器、相機、燈光 ----------
const canvas=document.getElementById('scene');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();scene.background=new THREE.Color('#050607');scene.fog=new THREE.Fog('#050607',90,320);
const camera=new THREE.PerspectiveCamera(40,1,0.1,900);
const controls=new THREE.OrbitControls(camera,canvas);
controls.enableDamping=true;controls.maxPolarAngle=Math.PI*0.48;controls.minDistance=1.2;controls.maxDistance=200;

camera.layers.enable(2);                       // 圖層 2：小細節（見 fine/kit.js）
scene.environment=DSX.fine.environment(renderer);
scene.add(new THREE.HemisphereLight('#dfe8f5','#15110c',0.3));
const key=new THREE.DirectionalLight('#fff3e2',1.0);key.position.set(25,40,30);key.castShadow=true;
key.shadow.mapSize.set(4096,4096);Object.assign(key.shadow.camera,{left:-60,right:60,top:40,bottom:-40,near:1,far:150});key.shadow.bias=-0.0004;scene.add(key,key.target);
renderer.shadowMap.autoUpdate=false;          // 陰影只在畫面內容有變時重算（見 tick）
const fill=new THREE.DirectionalLight('#9cc7ff',0.4);fill.position.set(-20,12,-15);scene.add(fill);

// ---------- 地板：黑色拋光地磚＋即時鏡面反射 ----------
const ground=new THREE.Mesh(new THREE.PlaneGeometry(800,800),new THREE.MeshStandardMaterial({color:'#030304',roughness:1,metalness:0,envMapIntensity:0}));
ground.rotation.x=-Math.PI/2;ground.position.y=-0.03;ground.receiveShadow=true;scene.add(ground);
const texTile=tex(512,512,(g,w,h)=>{
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){const v=8+Math.floor(Math.random()*5);g.fillStyle=`rgb(${v},${v+1},${v+3})`;g.fillRect(i*128,j*128,128,128);
    for(let k=0;k<260;k++){const a=Math.random()*0.05;g.fillStyle=`rgba(255,255,255,${a})`;g.fillRect(i*128+Math.random()*128,j*128+Math.random()*128,1,1);}}
  g.fillStyle='#17191d';for(let i=0;i<=4;i++){g.fillRect(i*128-1,0,2,h);g.fillRect(0,i*128-1,w,2);}});
texTile.wrapS=texTile.wrapT=THREE.RepeatWrapping;texTile.repeat.set(800/4.8,800/4.8);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(800,800),new THREE.MeshStandardMaterial({map:texTile,color:'#ffffff',roughness:.66,metalness:.12,envMapIntensity:0,transparent:true,opacity:.86}));
floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
if(THREE.Reflector){const dpr=Math.min(devicePixelRatio,2);
  const mirror=new THREE.Reflector(new THREE.PlaneGeometry(110,60),{textureWidth:Math.round(innerWidth*dpr*0.5),textureHeight:Math.round(innerHeight*dpr*0.5),color:0x50545a});
  mirror.rotation.x=-Math.PI/2;mirror.position.set(0,-0.006,0);scene.add(mirror);}

// ---------- 六台 POD：3×2，順序同文件 p10 ----------
const ORDER=['gpu','ew','ns','storage','cpu','lpu'];
const PITCH_X=28,PITCH_Z=16,OFF_X=4.8;   // POD＋電力貨櫃總長約 21.7 m；排間走道約 13.5 m
const FLOW=26,busLen=3.5,dummy=new THREE.Object3D();
const pods=ORDER.map((type,i)=>{
  const pod=E.createPOD({type,powerCenter:true});
  const col=i%3,row=Math.floor(i/3);
  pod.group.position.set((col-1)*PITCH_X+OFF_X,0,(row-0.5)*PITCH_Z);
  pod.group.traverse(o=>{o.userData.podIndex=i;});
  scene.add(pod.group);
  // 母線上的電流光點（母線本地座標：沿 x 軸、中心在原點）
  const flow=new THREE.InstancedMesh(new THREE.BoxGeometry(0.22,0.06,0.08),new THREE.MeshBasicMaterial({color:'#b6ff5c'}),FLOW);
  pod.busbar.add(flow);
  // 每台自己的檢視狀態
  pod.state={doorsOpen:true,explodeGoal:0,explodeK:0,enabled:new Set(['structure','shell','rack','floor','piping','cabling','cooler','power'])};
  pod.fine=DSX.fine.apply(pod);flow.layers.set(0);
  pod.flow=flow;pod.index=i;pod.type=type;
  return pod;
});

// ---------- 功率解析與標籤 ----------
const POD_COLOR={gpu:'#7ccf22',ew:'#a98bff',ns:'#d08bff',storage:'#3fd6c4',cpu:'#ff9440',lpu:'#ff7ab8'};
const CDU_MW=2.0,SST_MW=2.5;
function parsePower(c){
  const s=c.power||'';
  const mws=[...s.matchAll(/([\d.]+)\s*MW(?:\s*@(\w+))?/gi)].map(m=>({mw:parseFloat(m[1]),mode:m[2]||''}));
  if(mws.length){
    const max=mws[0].mw;
    return {mw:max,label:max.toFixed(2)+' MW',badge:max.toFixed(1)+' MW',
      sub:mws.length>1?`${mws[mws.length-1].mw.toFixed(1)}–${max.toFixed(1)} MW`:s,
      modes:mws.length>1?mws:null};
  }
  const kwm=s.match(/([\d.]+)\s*kW/i);
  if(kwm){
    const kw=parseFloat(kwm[1]),mw=kw/1000;
    return {mw,label:mw.toFixed(2)+' MW',badge:mw.toFixed(2)+' MW',sub:s,modes:null};
  }
  return {mw:null,label:'未提供',badge:'– MW',sub:'文件無規格',modes:null};
}
pods.forEach(p=>{p.color=POD_COLOR[p.type]||'#7ccf22';p.pwr=parsePower(p.config);});

const labelsEl=document.getElementById('labels');
pods.forEach(p=>{const b=document.createElement('button');b.className='pod-label';
  b.innerHTML=`<span>${p.config.name}</span><span class="lbl-mw${p.pwr.mw==null?' na':''}">${p.pwr.badge}</span>`;
  b.addEventListener('click',()=>select(p.index));labelsEl.appendChild(b);p.label=b;});
const _v=new THREE.Vector3();
function placeLabels(){pods.forEach(p=>{_v.copy(p.group.position);_v.y+=DSX.dims.H+DSX.dims.CH_H+0.9;_v.x-=1;_v.project(camera);
  const vis=_v.z<1&&Math.abs(_v.x)<1.1&&Math.abs(_v.y)<1.1;p.label.style.display=vis?'':'none';
  p.label.style.transform=`translate(-50%,-100%) translate(${(_v.x+1)/2*innerWidth}px,${(1-_v.y)/2*innerHeight}px)`;});}

// ---------- 左側邊欄：6 種 POD 功率總覽 ----------
const rosterList=document.getElementById('roster-list');
const rosterCards=pods.map(p=>{
  const btn=document.createElement('button');btn.className='roster-card';
  const pct=p.pwr.mw!=null?Math.min(100,p.pwr.mw/SST_MW*100).toFixed(0):0;
  const mwHtml=p.pwr.mw!=null?`${p.pwr.mw.toFixed(2)}<small>MW</small>`:'未提供';
  btn.innerHTML=`<div class="rc-top"><span class="rc-name"><i class="pod-dot" style="--c:${p.color}"></i>${p.config.name}</span></div>`+
    `<div class="rc-mw${p.pwr.mw==null?' na':''}">${mwHtml}</div>`+
    `<div class="rc-sub">${p.pwr.sub}</div>`+
    `<div class="rc-bar"><i style="width:${pct}%;--c:${p.color}"></i></div>`;
  btn.addEventListener('click',()=>select(p.index));
  rosterList.appendChild(btn);
  return btn;
});
const rosterToggle=document.getElementById('roster-toggle');
rosterToggle.addEventListener('click',()=>{
  const open=rosterList.hidden;rosterList.hidden=!open;
  rosterToggle.setAttribute('aria-expanded',open);rosterToggle.textContent=open?'收合':'展開';
});
document.getElementById('info-back').addEventListener('click',()=>select(-1));

// ---------- 選取與鏡頭 ----------
const $=id=>document.getElementById(id);
let sel=-1,autoCam=true;
const camGoal={p:new THREE.Vector3(),t:new THREE.Vector3()};
const OVERVIEW={p:v3(22,30,62),t:v3(2,1,0)};
const NEAR0={p:v3(3.5,5.5,19),t:v3(-4.0,2.8,0)},NEAR1={p:v3(6,11,33),t:v3(-5.5,4,1.5)};
function viewGoal(){
  if(sel<0){camGoal.p.copy(OVERVIEW.p);camGoal.t.copy(OVERVIEW.t);return;}
  const p=pods[sel],k=p.state.explodeK,o=p.group.position;
  camGoal.p.lerpVectors(NEAR0.p,NEAR1.p,k).add(o);camGoal.t.lerpVectors(NEAR0.t,NEAR1.t,k).add(o);
}
const GROUPS={shell:['structure','shell'],rack:['rack'],floor:['floor','piping','cabling'],cooler:['cooler'],power:['power']};
const CTRL_IDS=['doors','assemble','explode'];
// 陰影範圍：全景涵蓋六台；選中一台時縮到該台，陰影較清楚
let shadowDirty=4;
function fitShadow(){const c=key.shadow.camera,o=sel<0?{x:0,z:0}:pods[sel].group.position,s=sel<0?[60,40,1,150]:[21,15,10,120];
  key.target.position.set(o.x-(sel<0?0:4),0,o.z);key.position.set(key.target.position.x+25,40,o.z+30);
  Object.assign(c,{left:-s[0],right:s[0],top:s[1],bottom:-s[1],near:s[2],far:s[3]});c.updateProjectionMatrix();shadowDirty=4;}
function select(i){
  sel=i;autoCam=true;
  pods.forEach((p,idx)=>{p.label.classList.toggle('on',p.index===i);rosterCards[idx].classList.toggle('on',p.index===i);});
  // 選後排時，隱藏正前方同一欄的 POD（否則會擋住鏡頭）
  pods.forEach(p=>{const blk=i>=0&&p.index!==i&&p.index%3===i%3&&p.group.position.z>pods[i].group.position.z;p.group.visible=!blk;p.label.hidden=blk;p.fine.setNear(p.index===i);});
  fitShadow();
  const has=i>=0;
  CTRL_IDS.forEach(id=>$(id).disabled=!has);document.querySelectorAll('[data-group]').forEach(cb=>cb.disabled=!has);
  $('overview').disabled=!has;$('hint').hidden=has;$('info').hidden=!has;
  if(!has)return;
  const p=pods[i],s=p.state,c=p.config,pw=p.pwr;
  $('doors').textContent=s.doorsOpen?'關門':'開門';$('doors').setAttribute('aria-pressed',s.doorsOpen);
  $('explode').value=Math.round(s.explodeGoal*100);$('explode-val').textContent=$('explode').value+'%';
  document.querySelectorAll('[data-group]').forEach(cb=>{cb.checked=GROUPS[cb.dataset.group].every(x=>s.enabled.has(x));});
  $('info-dot').style.setProperty('--c',p.color);
  $('info-name').textContent=c.name;
  $('info-kpi').classList.toggle('na',pw.mw==null);
  $('info-mw').innerHTML=pw.mw!=null?`${pw.mw.toFixed(2)}<small>MW</small>`:'未提供';
  $('info-power').textContent=pw.mw!=null&&pw.modes?'@MaxP 峰值':(c.power==='–'?'文件無規格':c.power);
  const modesEl=$('info-modes');modesEl.hidden=!pw.modes;
  modesEl.innerHTML=pw.modes?pw.modes.map(m=>`<span class="mode-pill">${m.mode} <b>${m.mw.toFixed(1)} MW</b></span>`).join(''):'';
  const barsEl=$('info-bars');
  if(pw.mw!=null){
    const cduPct=Math.min(100,pw.mw/CDU_MW*100),sstPct=Math.min(100,pw.mw/SST_MW*100);
    barsEl.hidden=false;
    barsEl.innerHTML=`<div class="kbar"><div class="kbar-lbl"><span>CDU ${CDU_MW} MW</span><b>${cduPct.toFixed(0)}%</b></div><div class="kbar-track"><i class="cool" style="width:${cduPct.toFixed(0)}%"></i></div></div>`+
      `<div class="kbar"><div class="kbar-lbl"><span>SST ${SST_MW} MW</span><b>${sstPct.toFixed(0)}%</b></div><div class="kbar-track"><i style="width:${sstPct.toFixed(0)}%"></i></div></div>`;
  }else{barsEl.hidden=true;barsEl.innerHTML='';}
  $('info-it').textContent=c.it;$('info-weight').textContent=c.weight;$('info-net').textContent=c.network;
  $('info-src').textContent='出處：NVIDIA DSX POD Technical Overview v01 '+c.source;
  renderSlots(c);$('info-role').textContent=c.role||'–';
  const bd=c.breakdown;$('info-bd-wrap').hidden=!bd;
  if(bd)$('info-bd').innerHTML=`<table class="tbl sm"><thead><tr><th></th><th>數量</th>${bd.cols.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>`+
    bd.rows.map(r=>`<tr><td>${r.name}</td><td class="num">${r.qty}</td>${r.kw.map(k=>`<td class="num">${r.qty}×${k}</td>`).join('')}</tr>`).join('')+
    `</tbody><tfoot><tr><td>合計 kW</td><td></td>${bd.total.map(t=>`<td class="num">${t.toLocaleString('en-US')}</td>`).join('')}</tr></tfoot></table><p class="src">${bd.src}；合計已驗算與各列相加一致</p>`;
}
// ---------- 資訊卡：18 個機櫃位色帶＋圖例 ----------
const SLOT_COLOR={G:'#7ccf22',N:'#5aa9ff',W:'#a98bff',S:'#a98bff',C:'#d08bff',L:'#a98bff',Q:'#ffb54d',U:'#ff9440',T:'#3fd6c4',P:'#ff7ab8',X:'#3a3f47'};
function renderSlots(c){
  const RT=E.RACK_TYPES,G=window.DSXGuide;
  $('info-slots').innerHTML=c.slots.map((code,k)=>{const t=RT[code]||RT.X;
    return (k===9?'<i class="riser" title="中央立管"></i>':'')+`<span style="--c:${SLOT_COLOR[code]||'#555'}" title="第 ${k+1} 號：${G.esc(t.name)}">${k+1}</span>`;}).join('');
  const cnt={};c.slots.forEach(x=>cnt[x]=(cnt[x]||0)+1);
  $('info-legend').innerHTML=Object.keys(cnt).map(code=>{const t=RT[code]||RT.X;
    return `<li><i style="--c:${SLOT_COLOR[code]||'#555'}"></i><b>${G.esc(t.name)} ×${cnt[code]}</b><span>${G.esc(t.desc||'')}</span></li>`;}).join('');
}
(()=>{const G=window.DSXGuide;
  $('info-cont').innerHTML=G.containers.map(c=>`<h4>${G.esc(c.name)}</h4><ul>${c.items.map(i=>`<li>${G.esc(i)}</li>`).join('')}</ul>`).join('');
  $('info-loop').innerHTML=G.coolingLoop.map(x=>`<li>${G.esc(x)}</li>`).join('');
  $('aidc-content').innerHTML=G.aidcHTML();})();
// ---------- 組成 AIDC 面板 ----------
const aidc=$('aidc');
const openAidc=on=>{aidc.hidden=!on;if(on)$('aidc-close').focus();else $('aidc-btn').focus();};
$('aidc-btn').addEventListener('click',()=>openAidc(true));
$('aidc-close').addEventListener('click',()=>openAidc(false));
aidc.addEventListener('click',e=>{if(e.target===aidc)openAidc(false);});

// ---------- 控制 ----------
const cur=()=>sel>=0?pods[sel]:null;
document.querySelectorAll('[data-group]').forEach(cb=>cb.addEventListener('change',()=>{const p=cur();if(!p)return;
  GROUPS[cb.dataset.group].forEach(c=>cb.checked?p.state.enabled.add(c):p.state.enabled.delete(c));shadowDirty=4;}));
$('doors').addEventListener('click',()=>{const p=cur();if(!p)return;const s=p.state;s.doorsOpen=!s.doorsOpen;
  $('doors').textContent=s.doorsOpen?'關門':'開門';$('doors').setAttribute('aria-pressed',s.doorsOpen);});
$('explode').addEventListener('input',e=>{const p=cur();if(!p)return;p.state.explodeGoal=e.target.value/100;$('explode-val').textContent=e.target.value+'%';autoCam=true;});
$('assemble').addEventListener('click',()=>{const p=cur();if(!p)return;p.state.explodeGoal=0;$('explode').value=0;$('explode-val').textContent='0%';});
$('overview').addEventListener('click',()=>select(-1));
$('home').addEventListener('click',()=>{autoCam=true;});
let xray=false;
$('xray').addEventListener('click',()=>{xray=!xray;$('xray').setAttribute('aria-pressed',xray);});
controls.addEventListener('start',()=>{autoCam=false;});
// 點模型選取：按下與放開的位置差不到 5 px 才算點擊（避免拖曳旋轉時誤選）
const ray=new THREE.Raycaster();ray.layers.set(1);   // 點選用原零件（圖層 1）
const ndc=new THREE.Vector2();let downAt=null;
canvas.addEventListener('pointerdown',e=>{downAt=[e.clientX,e.clientY];});
canvas.addEventListener('pointerup',e=>{if(!downAt||Math.hypot(e.clientX-downAt[0],e.clientY-downAt[1])>5)return;
  ndc.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);ray.setFromCamera(ndc,camera);
  const hit=ray.intersectObjects(pods.map(p=>p.group),true).find(h=>h.object.visible);
  if(hit&&hit.object.userData.podIndex!=null&&hit.object.userData.podIndex!==sel)select(hit.object.userData.podIndex);});
addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!aidc.hidden)openAidc(false);else select(-1);});
// ---------- 滑鼠移到零件上：顯示名稱與用途（只在選中一台時） ----------
const tip=$('tip');let hoverEv=null;
canvas.addEventListener('pointermove',e=>{hoverEv=e;});
canvas.addEventListener('pointerleave',()=>{hoverEv=null;tip.hidden=true;});
function updateHover(){
  if(!hoverEv)return;const e=hoverEv;hoverEv=null;
  if(sel<0||e.buttons){tip.hidden=true;return;}
  ndc.set(e.clientX/innerWidth*2-1,-(e.clientY/innerHeight)*2+1);ray.setFromCamera(ndc,camera);
  const isSeeThrough=o=>{const m=o.material;return xray&&[].concat(m).some(x=>x&&x.transparent&&x.opacity<0.5);};
  const hit=ray.intersectObject(pods[sel].group,true).find(h=>h.object.visible&&!isSeeThrough(h.object));
  const info=hit&&window.DSXGuide.describePart(hit.object);
  if(!info){tip.hidden=true;return;}
  $('tip-t').textContent=info.title;$('tip-b').textContent=info.body;$('tip-b').hidden=!info.body;tip.hidden=false;
  const x=Math.min(e.clientX+14,innerWidth-tip.offsetWidth-8),y=Math.min(e.clientY+14,innerHeight-tip.offsetHeight-8);
  tip.style.transform=`translate(${x}px,${y}px)`;
}

function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;
  camera.fov=innerWidth<innerHeight?62:40;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();
select(-1);viewGoal();camera.position.copy(camGoal.p);controls.target.copy(camGoal.t);

// ---------- 每格更新 ----------
let last=performance.now(),time=0;
function tick(now){
  const dt=Math.min(0.25,(now-last)/1000);last=now;time+=dt;
  pods.forEach(p=>{const s=p.state;
    if(Math.abs(s.explodeGoal-s.explodeK)>1e-4)shadowDirty=2;
    s.explodeK+=(s.explodeGoal-s.explodeK)*Math.min(1,dt*5);
    E.explodePOD(p,s.explodeK,d=>s.enabled.has(d.cat));E.explodePOD(p,0,d=>!s.enabled.has(d.cat));
    p.doors.forEach((d,i)=>{const g=s.doorsOpen?-1.72*d.userData.dir:0;if(Math.abs(g-d.rotation.y)>1e-3)shadowDirty=2;d.rotation.y+=(g-d.rotation.y)*Math.min(1,dt*(3+i*0.25));});
    p.fans.forEach((f,i)=>{f.rotation.y+=dt*(9+i%3);});p.fine.tick();
    for(let i=0;i<FLOW;i++){const u=((i/FLOW)+time*0.35)%1;dummy.position.set(-busLen/2+busLen*u,0.07,0);dummy.updateMatrix();p.flow.setMatrixAt(i,dummy.matrix);}
    p.flow.instanceMatrix.needsUpdate=true;});
  // 透視：外殼材質（所有 POD 共用 shellMats）
  const op=xray?0.12:1;DSX.mat.shellMats.forEach(m=>{m.opacity+=(op-m.opacity)*0.12;m.depthWrite=m.opacity>0.9;});
  // 鏡頭跟隨：依時間內插（約 0.5 秒到位），不受畫面更新率影響
  if(autoCam){viewGoal();const a=1-Math.exp(-dt*5);camera.position.lerp(camGoal.p,a);controls.target.lerp(camGoal.t,a);}
  if(shadowDirty>0){shadowDirty--;renderer.shadowMap.needsUpdate=true;}
  controls.update();renderer.render(scene,camera);placeLabels();updateHover();requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
// 給除錯／截圖工具用
window.DSXViewer={renderer,scene,camera,controls,pods,select,setExplode:k=>{const p=cur();if(p){p.state.explodeGoal=p.state.explodeK=clamp(k);shadowDirty=4;}},
  setXray:on=>{xray=on;$('xray').setAttribute('aria-pressed',on);}};
})();
