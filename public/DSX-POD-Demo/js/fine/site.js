// 園區永久工程：161/35 kV 變電站、道路、設備基座、圍籬、路燈（campus.js 的 build() 呼叫；部署動畫逐步顯示各部分）
// ⚠ 文件只寫 35 kV MV 進線；161 kV 電壓、主變台數與容量、接線、尺寸都是本頁假設，僅示意
// DSX.site.build(parent, {pods, layout, roads…}) → handle（各部分的 Group／分段清單）
// 相依：DSX.fine（kit.js、vehicles.js）、DSX.substation（substation.js，變電站模型）
window.DSX=window.DSX||{};
DSX.site=(()=>{
const F=DSX.fine,{C}=F;
const TX_MVA=100,PF=.95;
const txCount=n=>Math.max(2,Math.ceil(n*2.5/PF/TX_MVA)+1);                 // N+1：扣掉一台仍可供全部 SST 額定容量
// 參數相關的幾何不快取，重建時由 campus.js 釋放
function bake(fn,mat){const b=new F.Kit();fn(b);const G=new THREE.Group();Object.keys(b.g).forEach(k=>{const d=b.g[k],g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(d.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(d.n,3));
  if(d.t.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(d.t,2));else{g.setAttribute('color',new THREE.Float32BufferAttribute(d.c,3));g.setAttribute('mre',new THREE.Float32BufferAttribute(d.r,3));}
  g.setIndex(d.i);const m=new THREE.Mesh(g,mat||F.mats[k]);m.castShadow=k==='o';m.receiveShadow=true;m.raycast=()=>{};G.add(m);});return G;}
// 分段顯示：清單 [{x,z,yaw,l,w,ord}]，update(p) 顯示 ord<p 的段（沿長向長出）
class Strip{
  constructor(parent,items,color,y,h,opt={}){this.it=items;this.y=y;this.h=h;this.soft=opt.soft||.05;const g=opt.geo||new THREE.BoxGeometry(1,1,1);
    this.m=new THREE.InstancedMesh(g,opt.mat||new THREE.MeshStandardMaterial({color,roughness:.95,metalness:0}),Math.max(1,items.length));this.m.receiveShadow=true;this.m.castShadow=!!opt.cast;this.m.frustumCulled=false;this.m.raycast=()=>{};
    if(opt.colors)this.m.setColorAt(0,new THREE.Color(1,1,1));parent.add(this.m);this.last=null;this.update(1.5);}
  update(p,p2=-1){if(this.last===p+'|'+p2)return;this.last=p+'|'+p2;let n=0;const o=Strip.o;
    for(const i of this.it){const k=Math.min(1,Math.max(0,(p-i.ord)/this.soft)),q=p2<0?1:1-Math.min(1,Math.max(0,(p2-i.ord)/this.soft));if(k*q<=0)continue;   // p2：反向收掉（回填）
      const H=(i.h||this.h)*q;o.position.set(i.x,this.y+H/2,i.z);o.rotation.set(0,i.yaw,0);o.scale.set(i.l*k,H,i.w);o.updateMatrix();this.m.setMatrixAt(n++,o.matrix);}
    this.m.count=n;this.m.visible=n>0;this.m.instanceMatrix.needsUpdate=true;}
}
Strip.o=new THREE.Object3D();
// 折線切成短段；ord0→ord1 沿線遞增
function chunks(pts,w,ord0,ord1,step=4){const L=[];let tot=0;for(let i=0;i<pts.length-1;i++)tot+=Math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]);let s=0;
  for(let i=0;i<pts.length-1;i++){const[a,b]=pts[i],[c,d]=pts[i+1],len=Math.hypot(c-a,d-b);if(len<.01)continue;const n=Math.max(1,Math.round(len/step)),l=len/n;for(let k=0;k<n;k++){const t=(k+.5)/n;L.push({x:a+(c-a)*t,z:b+(d-b)*t,yaw:-Math.atan2(d-b,c-a),l:l+.02,w,ord:ord0+(ord1-ord0)*(s+len*t)/tot});}s+=len;}
  return L;}
function fence(b,a,c,h=2.4){const l=Math.hypot(c[0]-a[0],c[1]-a[1]),n=Math.max(1,Math.round(l/3)),yaw=-Math.atan2(c[1]-a[1],c[0]-a[0]);
  b.at((a[0]+c[0])/2,0,(a[1]+c[1])/2,()=>{for(let i=0;i<=n;i++)b.box(.06,h,.06,C.galv,-l/2+l*i/n,h/2,0);[.15,h*.35,h*.68,h-.05].forEach(y=>b.box(l,.03,.03,C.galv,0,y,0));for(let i=0;i<n*3;i++)b.box(.015,h-.2,.015,C.galv,-l/2+l*(i+.5)/(n*3),h/2,0);},0,yaw,0);}
// ---------- 整體 ----------
// g：{RX 環路 x、RZ 環路 z、lane 核心走廊 x、acc 外連道路終點 z、zSub}
function build(parent,pods,g,dim){
  const h={},rw=9;h.g=g;
  // 道路：外連 → 東西環路 → 南北環路 → 變電站支線（ord 為鋪設順序）
  const zs=g.zSub-5,R=[];[-1,1].forEach(s=>{R.push(...chunks([[s*g.RX,g.acc],[s*g.RX,g.RZ],[s*g.RX,-g.RZ]],rw,0,.75));R.push(...chunks([[s*g.RX,g.RZ],[0,g.RZ]],rw,.3,.6));R.push(...chunks([[s*g.RX,-g.RZ],[0,-g.RZ]],rw,.75,.98));});
  // 單向動線：重車由東西兩側進場，中央出場道離場；變電站東進西出
  [-1,1].forEach(s=>R.push(...chunks([[s*g.RX,-g.RZ],[s*g.RX,zs]],rw,.76,.86),...chunks([[s*(g.RX+rw/2),zs],[s*g.subHw,zs]],rw,.86,.96)));
  R.push(...chunks([[0,g.acc],[0,g.RZ+4]],16.4,0,.35));
  // 轉角內側加寬：曳引車＋40' 半拖車以 11 m 中心半徑轉彎
  const fil=(x,z,o)=>R.push({x,z,yaw:Math.PI/4,l:8.5,w:8.5,ord:o});[-1,1].forEach(s=>{const c=s*(g.RX-rw/2);fil(c,g.RZ-rw/2,.42);fil(c,rw/2-g.RZ,.74);fil(s*(g.RX+rw/2),zs+rw/2,.88);fil(s*8.2,g.RZ+rw/2,.36);});
  h.paves=[-1,1].map(s=>({pts:[[s*g.RX,g.acc],[s*g.RX,-g.RZ],[s*g.RX,zs]],o1:.86}));
  h.roadItems=R;h.road=new Strip(parent,R,'#26282b',-.02,.03);
  const MK=[];[-1,1].forEach(s=>{for(const[a,c,o0,o1]of[[[s*g.RX,g.acc],[s*g.RX,-g.RZ],.05,.8]])MK.push(...chunks([a,c],.16,o0,o1,8).map(q=>({...q,l:3.4})));MK.push(...chunks([[s*(g.RX-8),g.RZ],[0,g.RZ]],.16,.35,.65,8).map(q=>({...q,l:3.4})));MK.push(...chunks([[s*(g.RX-8),-g.RZ],[0,-g.RZ]],.16,.8,1,8).map(q=>({...q,l:3.4})));});
  h.mark=new Strip(parent,MK,'#c9b458',.011,.008);
  // 設備基座：每台 POD 三塊（IT、SST、母線）
  const PD=[],zmax=Math.max(...pods.map(p=>Math.abs(p.group.position.z)));pods.forEach(p=>{const x=p.group.position.x,z=p.group.position.z,s=p.s,o=.02+.85*(Math.abs(z)/zmax)*.9+(p.group.position.x>0?.03:0);
    PD.push({x:x+s*dim.IT_X,z,yaw:0,l:13.2,w:3.3,ord:o},{x:x+s*dim.SST_X,z,yaw:0,l:7,w:3.3,ord:o+.02},{x:x+s*(dim.IT_X+dim.SST_X)/2-s*1.4,z,yaw:0,l:3,w:1.4,ord:o+.04});});
  h.padItems=PD;h.pad=new Strip(parent,PD,'#6d6e6c',-.05,.065);
  // 圍籬、路燈
  const fx=g.RX+8,fz=g.RZ+8;h.fence=bake(b=>{[-1,1].forEach(s=>{fence(b,[s*fx,fz],[s*fx,-fz]);fence(b,[s*(g.RX-6),fz],[s*9,fz]);fence(b,[s*(g.RX-6),-fz],[0,-fz]);});});parent.add(h.fence);
  const PL=[];[-1,1].forEach(s=>{for(let z=-g.RZ+6;z<=g.RZ;z+=26)PL.push([s*(g.RX+5.6),z,s>0?Math.PI:0]);for(let x=14;x<g.RX-10;x+=26){PL.push([s*x,g.RZ+5.6,Math.PI/2],[s*x,-g.RZ-5.6,-Math.PI/2]);}});
  h.poles=bake(b=>PL.forEach(([x,z,r])=>b.at(x,0,z,()=>{b.lathe([[.13,0],[.07,8.4]],C.galv,0,0,0,'y',8);b.box(1.7,.07,.07,C.galv,.8,8.4,0);b.box(.8,.1,.3,C.dark,1.7,8.38,0,.02);b.box(.5,.4,.5,C.conc,0,.2,0);},0,r,0)));parent.add(h.poles);
  h.lampM=new THREE.MeshBasicMaterial({color:'#fff1cf',toneMapped:false});h.poolM=new THREE.MeshBasicMaterial({map:pool(),color:'#ffdfa0',transparent:true,opacity:.28,depthWrite:false,blending:THREE.AdditiveBlending});
  const o=new THREE.Object3D(),lm=new THREE.InstancedMesh(new THREE.BoxGeometry(.7,.03,.24),h.lampM,PL.length),pm=new THREE.InstancedMesh(new THREE.PlaneGeometry(22,22),h.poolM,PL.length);
  PL.forEach(([x,z,r],i)=>{const X=x+Math.cos(r)*1.7,Z=z-Math.sin(r)*1.7;o.rotation.set(0,r,0);o.position.set(X,8.31,Z);o.updateMatrix();lm.setMatrixAt(i,o.matrix);o.rotation.set(-Math.PI/2,0,0);o.position.set(X,.045,Z);o.updateMatrix();pm.setMatrixAt(i,o.matrix);});
  [lm,pm].forEach(m=>{m.frustumCulled=false;m.raycast=()=>{};parent.add(m);});h.lamps=lm;h.pools=pm;
  h.sub=DSX.substation(parent,0,g.zSub,g.nTx);
  return h;
}
let poolT=null;function pool(){return poolT||(poolT=DSX.util.tex(128,128,(g,w)=>{const r=g.createRadialGradient(w/2,w/2,2,w/2,w/2,w/2);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.4,'rgba(255,255,255,.4)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,w,w);}));}
return {build,chunks,Strip,bake,fence,txCount,TX_MVA,PF};
})();
