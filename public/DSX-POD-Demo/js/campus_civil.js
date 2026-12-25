// 部署動畫的土木段：整地（清表 → 挖填平衡 → 精整）、管溝與接地、基座與道路，以及這幾段用到的複合機具
// 由 campus_deploy.js 建立並傳入工具函式；和主程式一樣，畫面完全由時間 t 決定，可倒退、拖曳
// ⚠ 地形、挖填位置、機具數量、車次、工序時間都是示意假設；高程以完成面＝0 計
DSX.civil=K=>{
const {F,Strip,chunks,ctx,cl,sm,mix,rnd,mkPath,yawOf,put,put2,put3,man,dust,fr,ph,TW,TD,PD,channelG,tubG,bx4}=K,PI=Math.PI;
let S,fleet;
const bind=(s,f)=>{S=s;fleet=f;};
const tri=x=>{const a=((x%1)+1)%1;return a<.5?a*2:2-a*2;},mod=(a,n)=>((a%n)+n)%n;
// ---------- 複合機具：先定整機姿態，再放各零件（區域座標，車頭 +x） ----------
const BM=new THREE.Matrix4(),LM=new THREE.Matrix4(),o=new THREE.Object3D(),E=new THREE.Euler();
const base=(x,y,z,yaw,pitch=0)=>{o.position.set(x,y,z);o.quaternion.setFromEuler(E.set(0,yaw,pitch,'YZX'));o.scale.set(1,1,1);o.updateMatrix();BM.copy(o.matrix);};
const part=(n,x=0,y=0,z=0,yaw=0,pitch=0,roll=0,sx=1,sy=1,sz=1)=>{o.position.set(x,y,z);o.quaternion.setFromEuler(E.set(roll,yaw,pitch,'YZX'));o.scale.set(sx,sy,sz);o.updateMatrix();fleet.put(n,LM.multiplyMatrices(BM,o.matrix));};
const reg=(k,x,z,yaw,l,w)=>S.mac.push({k,x,z,yaw,l,w});           // 給碰撞檢查用：半長、半寬
const G=(x,z)=>S.now<ph('trench').a?terH(x,z,S.now):0;
// 依地面高低決定車身高度與俯仰
const seat=(x,z,yaw,h=2.4)=>{const c=Math.cos(yaw),s=-Math.sin(yaw),a=G(x+c*h,z+s*h),b=G(x-c*h,z-s*h);base(x,(a+b)/2,z,yaw,Math.atan2(a-b,2*h));return(a+b)/2;};
const dozer=(x,z,yaw,up=0,berm=1)=>{const y=seat(x,z,yaw,1.7);part('dozer');part('dzBlade',1.2,.75,0,0,.02+up*.3);if(berm>.05)part('berm',3.9,0,0,0,0,0,1,berm,1);reg('dozer',x+.3,z,yaw,3.2,1.65);return y;};
const roller=(x,z,yaw,s,pad)=>{seat(x,z,yaw,1.4);part('roller');part(pad?'padDrum':'rDrum',1.4,.77,0,0,-s/.77);reg('roller',x,z,yaw,2.65,1.2);};
const grader=(x,z,yaw,ang=.45)=>{seat(x,z,yaw,3.4);part('grader');part('grBlade',1.8,.12,0,ang);reg('grader',x+.4,z,yaw,4.6,1.7);};
const tandem=(x,z,yaw,s)=>{base(x,.01,z,yaw);part('tandem');[-1.75,1.75].forEach(q=>part('tDrum',q,.6,0,0,-s/.6));reg('tandem',x,z,yaw,2.4,1);};
const dump=(x,z,yaw,tip=0,load='',k=1)=>{seat(x,z,yaw,2.4);part('dump');part('dumpBody',-3.45,1.1,0,0,tip);if(load&&k>.04)part(load,-3.45,1.1,0,0,tip,0,1,k,1);reg('dump',x+.05,z,yaw,3.95,1.28);};
const mixer=(x,z,yaw,t,y=0)=>{base(x,y,z,yaw);part('mixer');part('mxDrum',-1,2.55,0,0,-.19,t*2.2);reg('mixer',x-.4,z,yaw,4.7,1.28);};
// 挖土機：給鏟斗銷的目標點，反算大臂、小臂角度（兩連桿）；油壓缸接在實際銷點上
const L1=Math.hypot(5.3,.72),PHI=Math.atan2(-.72,5.3),L2=2.5;
function excPose(x,z,y,yaw,th,r,h,bk,soil=0){
  let dx=r-1,dy=h-1.6,D=Math.hypot(dx,dy),q=cl(D,2.95,7.8)/D;dx*=q;dy*=q;D*=q;const a=Math.atan2(dy,dx)+Math.acos(cl((L1*L1+D*D-L2*L2)/(2*L1*D),-1,1)),al=a-PHI,jr=1+L1*Math.cos(a),jh=1.6+L1*Math.sin(a),pr=1+dx,phh=1.6+dy,be=Math.atan2(phh-jh,pr-jr);
  put('exBase',x,y,z,yaw);put('exTop',x,y,z,th);const c=Math.cos(th),s=-Math.sin(th),W=(R,H,w=0)=>[x+c*R-s*w,y+H,z+s*R+c*w],loc=(R,H,an,lx,ly)=>[R+lx*Math.cos(an)-ly*Math.sin(an),H+lx*Math.sin(an)+ly*Math.cos(an)];
  put2('exBoom',...W(1,1.6),th,al);put2('exStick',...W(jr,jh),th,be);put2('exBucket',...W(pr,phh),th,bk);if(soil>.05)put2('exSoil',...W(pr,phh),th,bk);
  const b=loc(1,1.6,al,2.3,.12);[-.32,.32].forEach(w=>put3('hyd',W(.95,1.12,w),W(...b,w),1));put3('hyd',W(...loc(1,1.6,al,2.7,.95)),W(...loc(jr,jh,be,-.62,.22)),1);put3('hyd',W(...loc(jr,jh,be,.35,.42)),W(...loc(pr,phh,bk,.42,.2)),1,.85);
  reg('exc',x,z,yaw,2.3,1.55);return W(pr,phh);}
// 一個挖掘循環 c（0–1）：下鏟 → 拉回 → 提升 → 迴轉 → 卸土 → 回轉
const seq=(c,k)=>{for(let i=1;i<k.length;i++)if(c<=k[i][0]){const w=sm(c,k[i-1][0],k[i][0]);return k[i].slice(1).map((v,j)=>mix(k[i-1][j+1],v,w));}return k[k.length-1].slice(1);};
function exc(x,z,yaw,c,{d=0,sw=2.4,r0=7.2,r1=4.7,rd=6.3,hd=4.1,y}={}){const h=d+.95,[r,H,bk,th]=seq(c,[[0,r0,h,.55,0],[.32,r1,h-.08,-.9,0],[.42,r1+.3,h+1.5,-1.5,0],[.58,rd,hd,-1.5,sw],[.64,rd,hd,-1.4,sw],[.72,rd,hd,.6,sw],[.92,r0-.2,h+1.4,.6,0],[1,r0,h,.55,0]]);
  return excPose(x,z,y===undefined?G(x,z):y,yaw,yaw+th,r,H,bk,c>.2&&c<.69?1:0);}
// ---------- 地形：原地形（含 25 cm 表土）→ 清表 → 挖填平衡 → 精整到完成面 ----------
const TOP=.25,HA=3,HS=420,RZN=24,NL=10;                       // 表土厚、土丘高／窪地深、範圍參數、挖填區半寬、填方層數（每層 30 cm）⚠
const edge=(x,z)=>cl(Math.min(S.RX+13-Math.abs(x),z-(S.zSub-58),S.RZ+10-z)/14);
function pairs(){const f=S.zSub-31;return[[58,-28,0,1,68],[-58,36,0,-1,68],[0,32,0,-1,70],[-48,f,1,0,88]].map(([x,z,ux,uz,U])=>({x,z,ux,uz,U}));}
const uv=(q,x,z)=>[(x-q.x)*q.ux+(z-q.z)*q.uz,-(x-q.x)*q.uz+(z-q.z)*q.ux],xz=(q,u,v)=>[q.x+q.ux*u-q.uz*v,q.z+q.uz*u+q.ux*v];
function rawH(x,z){let h=.13*Math.sin(x*.071+1)*Math.cos(z*.058)+.1*Math.sin(x*.19+z*.13);for(const q of S.pairs){const[u,v]=uv(q,x,z);h+=HA*Math.exp(-(u*u+v*v)/HS)-HA*.9*Math.exp(-((u-q.U)**2+v*v)/HS);}return h*edge(x,z);}
// 往返作業的通過時刻（0–1）：左右各 nb 區、每區 k 趟，由外側開始
const passT=(x,z,k)=>{const{x1,z0,z1,nb}=S.band,u=cl((z-z0)/(z1-z0),0,.9999)*nb*k,i=Math.floor(u)%k,a=cl((Math.abs(x)-8)/(S.RX-6));return(i+(i%2?a:1-a))/k;};
const zOK=z=>{z=Math.min(z,S.RZ+3);const f=-S.RZ-8;return Math.abs(z-f)<4.6?f+(z<f?-4.6:4.6):z;};      // 避開圍籬線
function passPos(side,b,p,k,xo){const{x1,z0,z1,nb}=S.band,w=(z1-z0)/(nb*k),q=cl(p,0,.99999)*k,i=Math.floor(q),a=q-i,zl=n=>zOK(z0+(b*k+n+.5)*w),yl=n=>(n%2?side:-side)>0?0:PI;
  const x=side*Math.min(8+(i%2?a:1-a)*(S.RX-6),xo);let z=zl(i),yaw=yl(i),e=.09;if(a>1-e&&i<k-1){const f=sm(a,1-e,1+e);z=mix(z,zl(i+1),f);yaw+=PI*f;}else if(a<e&&i>0){const f=sm(a,-e,e);z=mix(zl(i-1),z,f);yaw=yl(i-1)+PI*f;}return{x,z,yaw};}
const TC={s:.25,e0:.27,e1:.755,f0:.77,f1:.965},Q={s:-1,e:-1,f:-1,k:''};
const prog=t=>{const f=fr('grade',t);Q.s=t<ph('grade').a?-.1:f/TC.s*1.04;Q.e=(f-TC.e0)/(TC.e1-TC.e0);Q.f=(f-TC.f0)/(TC.f1-TC.f0)*1.12;Q.k=[cl(Q.s,-.1,1.2),cl(Q.e,-.01,1.01),cl(Q.f,-.1,1.4)].map(v=>v.toFixed(4)).join();return Q;};
const front=e=>mix(27,-27,sm(e,0,1)*.35+cl(e)*.65);
// 某點在目前進度下的高度；raw、e、tS、tF 為預先算好的值
function hAt(raw,eg,tS,tF,x,z){let h=raw+TOP*eg*(1-sm(Q.s-tS,0,.035));if(Q.e>0)for(const q of S.pairs){const[u,v]=uv(q,x,z),av=Math.abs(v);if(av>32)continue;
    if(Math.abs(u)<34){if(h>0)h-=h*sm(u-front(Q.e),-1.1,1.1)*(1-sm(av,RZN,32))*(1-sm(Math.abs(u),RZN+2,34));}
    else if(h<0&&Math.abs(u-q.U)<32){const g=cl((Q.e-.05)/.93)*NL,j=Math.floor(g),lev=-HA+(HA/NL+.014)*(j+sm((g-j)*1.12-(u-q.U+26)/52,0,.08))-3*sm(Math.max(av,Math.abs(u-q.U)),RZN,32);h=Math.max(h,Math.min(0,lev));}}
  return Q.f>0?h*(1-sm(Q.f-tF,0,.04)):h;}
let qT=NaN;const terH=(x,z,t)=>{if(t!==qT){prog(t);qT=t;}return Q.f>1.2?0:hAt(rawH(x,z),edge(x,z),passT(x,z,4),passT(x,z,3),x,z);};
function terrainData(P,n){const a=()=>new Float32Array(n),d={raw:a(),eg:a(),tS:a(),tF:a(),ns:a()};for(let i=0;i<n;i++){const x=P.getX(i),z=P.getZ(i);d.raw[i]=rawH(x,z);d.eg[i]=edge(x,z);d.tS[i]=passT(x,z,4);d.tF[i]=passT(x,z,3);d.ns[i]=rnd(i);}return d;}
const C3=a=>new THREE.Color(a).convertSRGBToLinear(),GC={grass:C3('#59603a'),grass2:C3('#6d6a42'),strip:C3('#7d5a39'),cut:C3('#a07a4c'),fill:C3('#6e4d31'),comp:C3('#8f8270'),dark:new THREE.Color('#050608')},cA=new THREE.Color();
function terrain(t,d){const X=S.ter;prog(t);qT=t;const sig=Q.k+'|'+d.toFixed(3);if(sig===X.sig)return;const geo=Q.k!==X.k;X.sig=sig;X.k=Q.k;const col=X.g.attributes.color.array,pos=X.P.array;
  for(let i=0,n=X.raw.length;i<n;i++){const x=pos[i*3],z=pos[i*3+2],h=geo?pos[i*3+1]=Q.f>1.2?0:hAt(X.raw[i],X.eg[i],X.tS[i],X.tF[i],x,z):pos[i*3+1],a=sm(Q.s-X.tS[i],0,.035),b=sm(Q.f-X.tF[i],.12,.17);
    cA.copy(GC.grass).lerp(GC.grass2,X.ns[i]).lerp(GC.strip,a);if(Q.e>0&&b<1){const r=X.raw[i];cA.lerp(r>0?GC.cut:GC.fill,cl(Math.abs(h-r)*1.4));}
    cA.lerp(GC.comp,b).multiplyScalar((b<1?.8+.36*X.ns[i]:.9+.16*X.ns[i])).lerp(GC.dark,1-d);col[i*3]=cA.r;col[i*3+1]=cA.g;col[i*3+2]=cA.b;}
  X.g.attributes.color.needsUpdate=true;if(geo){X.P.needsUpdate=true;X.g.computeVertexNormals();}}
// 土方量：表土、挖方、填方（壓實方）
function volumes(){const X=S.ter,cell=X.cell;let top=0,cut=0,fill=0;for(let i=0;i<X.raw.length;i++){top+=X.eg[i]*TOP;if(X.raw[i]>0)cut+=X.raw[i];else fill-=X.raw[i];}return{top:top*cell,cut:cut*cell,fill:fill*cell};}
// ---------- 運土迴圈：n 台車等間隔，裝土點 sL、卸土點 sD 停車 ----------
const SLOT=7,DL=3.8,DD=2.5;
function haul(P,sL,sD,n,tt,load){const Tc=n*SLOT,tv=(Tc-DL-DD)/2,out={};for(let i=0;i<n;i++){const w=mod(tt-i*SLOT,Tc);let s,tip=0,k=0;
    if(w<DL){s=sL;k=.5*sm(w,.65,.95)+.5*sm(w,2.98,3.28);}else if(w<DL+tv){s=mix(sL,sD,sm(w,DL,DL+tv));k=1;}else if(w<DL+tv+DD){const v=w-DL-tv;s=sD;tip=.86*sm(v,0,.9)*(1-sm(v,1.7,DD));k=1-sm(v,.45,1.2);out.pile=v;}else s=mix(sD,sL+P.L,sm(w,DL+tv+DD,Tc));
    s=mod(s,P.L);const a=P.at(mod(s-2,P.L)),b=P.at(mod(s+2,P.L)),x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;dump(x,z,yawOf(a,b),tip,k?load:'',k);if(!tip&&w>DL&&i%2)dust(x,G(x,z),z,3);}
  const v=mod(tt-DL-tv,SLOT),a=P.at(sD-5.6);if(tt>DL+tv||tt>SLOT){const k=sm(v,.5,1.3)*(1-sm(v,2.8,6.3));if(k>.05)put('pile',a[0],G(a[0],a[1])-.05,a[1],0,0,2.1*k,1.5*k,2.1*k);}
  return mod(tt,SLOT);}
// 挖土機對應裝車節奏：每台車兩斗，其餘時間修整坡面
const slotC=w=>mod(w+.75,SLOT/3)*3/SLOT;
function grade(t){const a=ph('grade').a,b=ph('grade').b;if(t<a-1||t>b)return;prog(t);qT=t;const e=Q.e,L=(x,y,z,s)=>S.labs.push([x,y,z,s]);
  // 1 清表：兩台推土機梯次並推，表土推向兩側
  if(Q.s<1.02&&e<0)for(const s of[-1,1])for(let i=0;i<6;i++)[[0,2.6],[-.024,-1.9]].forEach(([dp,dz],j)=>{const q=passPos(s,i,Math.max(0,Q.s+dp),4,S.RX+2);dozer(q.x,q.z+dz,q.yaw,0,Q.s>0?1:0);if(Q.s>0)dust(q.x-Math.cos(q.yaw)*4,G(q.x,q.z),q.z+dz,5);if(s>0&&i===3&&!j)L(q.x,4.6,q.z,'清除表土 25 cm');});
  const tt=t-a-TC.e0*(b-a);
  if(e>0&&e<1)S.pairs.forEach((q,i)=>{const fu=front(e),ue=fu+7,uc=ue+6.4,W=(u,v)=>xz(q,u,v),yw=(du,dv)=>{const p=W(0,0),r=W(du,dv);return yawOf(p,r);},n=q.U>75?4:3;
    const P=mkPath([W(q.U-20,-11),W(uc,-11),W(uc,11),W(q.U+17,11),W(q.U+17,-11),W(q.U-20,-11)],9),sL=P.near(...W(uc,.8)),sD=P.near(...W(q.U-1,11)),w=haul(P,sL,sD,n,tt+i*1.4,'load');
    const E0=W(ue,0);exc(...E0,yw(-1,0),slotC(w),{sw:i%2?2.95:-2.95,r0:7.4,r1:5});
    // 挖方區：兩台推土機從兩側把土集中給挖土機；前推、倒退不掉頭
    [-1,1].forEach((s,j)=>{const m=tri(tt/5+j*.5),fw=mod(tt/5+j*.5,1)<.5,D=W(fu+3.2,s*mix(21,9.5,sm(m,0,1)));dozer(...D,yw(0,-s),fw?0:1,fw?1:0);});
    // 填方區：推土機攤鋪 30 cm 一層、羊腳滾逐層滾壓
    const m=tri(tt/6),fw=mod(tt/6,1)<.5,D=W(q.U-13+22*sm(m,0,1),3.6);dozer(...D,yw(1,0),fw?0:1,fw?.8:0);[[-3.8,.3],[17.6,.75]].forEach(([v,k])=>{const r=tri(tt/7+k),u=q.U-14+24*r;roller(...W(u,v),yw(1,0),u,true);});
    man('signal',...W(q.U-3,14.6),yw(0,-1),G(...W(q.U-3,14.6)));const sv=W(ue+4,16.5);man('surveyor',...sv,yw(-1,-.6),G(...sv));const st=W(fu+9,18);if(e<.9)man('staff',...st,yw(1,0),G(...st));
    if(i<2||i===3){L(E0[0],5.6,E0[1],'挖方：挖土機裝車');const c=W(q.U,3.6);L(c[0],4.4,c[1],`填方：第 ${Math.min(NL,1+Math.floor(cl((e-.05)/.93)*NL))} 層，每層 30 cm`);}});
  // 表土外運：堆到圍籬外的暫置區，完工後覆土植生用
  if(e>0)S.top.forEach((q,i)=>{const s=q.s;if(e<1){const w=haul(q.P,q.sL,q.sD,4,tt+2+i*2,'load');exc(s*78,73.6,PI/2,slotC(w),{sw:s*2.85,r0:7.2});put('pile',s*78,G(s*78,63)-.1,63,0,0,2.6,2*(1-e*.75),6);man('signal',s*70,86,PI/2,G(s*70,86));}});
  if(e>0)S.top.forEach(q=>{const k=.35+.65*Math.cbrt(cl(e)),n=sm(Q.f,0,.3);put('pile',q.s*74,0,117.5,0,0,8.6*k,5.4*k,8.6*k);if(n>0)put('netpile',q.s*74,0,117.5,.4,0,8.7,5.6*n+.01,8.7);});
  if(e>.5&&e<1)L(-74,5,117.5,'表土暫置（覆網防塵）');
  // 3 精整：平路機刮平、灑水車、鋼輪壓路機；完成面做工地密度試驗
  if(Q.f>0&&Q.f<1.16){for(const s of[-1,1])for(let i=0;i<6;i++){if(Q.f<1.01){const g=passPos(s,i,Q.f,3,S.RX-2);grader(g.x,g.z,g.yaw,s*.42);if(i===3&&s>0)L(g.x,4.8,g.z,'平路機精整');}
      if(Q.f>.09&&Q.f<1.08){const r=passPos(s,i,Math.min(1,Q.f-.09),3,S.RX-2);if(i%2){seat(r.x,r.z,r.yaw,2);part('waterTruck');part('spray',-4,0,0);reg('water',r.x,r.z,r.yaw,4.2,1.25);}else if(Q.f<1.07)roller(r.x,r.z,r.yaw,r.x);}
      if(i%2&&Q.f>.18&&Q.f<1.15){const r=passPos(s,i,Math.min(1,Q.f-.18),3,S.RX-2);roller(r.x,r.z,r.yaw,r.x);if(i===3&&s>0)L(r.x,4.6,r.z,'鋼輪壓路機');}}}
  if(Q.f>.5)[[30,-10],[-34,22],[8,58],[-12,-60]].forEach(([x,z],i)=>{if(Q.f>passT(x,z,3)+.22&&!(S.mac.some(m=>Math.hypot(m.x-x,m.z-z)<9))){man('density',x,z,i);man('staff',x-1.6,z+1.2,i);if(i<2)L(x,2.4,z,'工地密度試驗');}});
}
// 周邊截水溝：精整時開挖，之後保留到完工
function ditch(t){const p=t<ph('grade').a?-1:(prog(t),qT=t,Q.f>0?Q.f:-1),show=t<ph('live').a+4;S.mask.U.dg.value.w=show?p:-1;S.dit.update(show?p+.02:-1);if(p>0&&p<1&&t<ph('grade').b)[-1,1].forEach(s=>{const z=mix(-S.RZ+4,S.RZ+1,cl((p-.02)/.95));exc(s*(S.RX+6),z+4.4,PI/2,mod(t*.55+s*.2,1),{d:-.5,r1:4.4,rd:4.4,hd:2,sw:s*.42});if(s>0)S.labs.push([s*(S.RX+6),4.6,z+4.4,'周邊截水溝']);});}
// ---------- 管溝 ----------
function trench(t){const f=fr('trench',t),on=f>0&&f<1,p=f/.45,q=(f-.16)/.45,r=(f-.52)/.44,g=S.mask.U.dg.value;
  S.lime.update(on||(fr('pads',t)<.3&&f>=1)?f/.3:-1);g.x=on?p:-1;g.y=on?r:-1;
  S.trench.update(on?p+.05:-1);S.mhp.update(on?p+.03:-1,r);S.spoil.update(on?p:-1,r+.03);S.bed.update(on?q+.08:-1);S.cond.forEach(c=>c.update(on?q:-1));S.fill1.update(on?r+.16:-1);S.tape.update(on?r+.1:-1);S.fill2.update(on?r+.04:-1);
  S.site.sub.grid.visible=f>0&&fr('sub',t)<.05;S.site.sub.gridS.update(f>.2?(f-.2)/.6:-1);S.Y.vaults.forEach(v=>{v.visible=t>=ph('cable').a;});
  // 預鑄手孔：吊入 → 接管 → 回填後蓋板留在地面
  if(f>0&&t<ph('live').b-6)S.holes.forEach((h,i)=>{const u=(q-h.ord)/.09;if(u<-.6)return;const y=mix(3.4,-.06,sm(u,.1,1));if(f<1)put('manhole',h.x,u<0?3.4:y,h.z);if(r>h.ord+.02||f>=1)put('mhLid',h.x,.02,h.z);
    if(on&&u<1.6){const zs=h.zs,o=Math.sign(h.x)*(Math.abs(h.x)>S.laneX+1?1:-1),X=h.x+o*4.2,Z=h.z+zs*4.2,yw=yawOf([X,Z],[h.x,h.z]),pv=excPose(X,Z,0,yw,yw,5.94,Math.max(2.6,(u<0?3.4:y)+1.9),-1.2);if(u<1.1)[-.6,.6].forEach(a=>put3('pend',[h.x,pv[1]-.7,h.z],[h.x+a,(u<0?3.4:y),h.z+a]));man('signal',h.x+o*3.4,h.z-zs*1.1,o>0?PI:0);S.labs.push([h.x,4.8,h.z,'預鑄手孔吊放']);}});
  if(!on)return;
  S.routes.forEach((R,i)=>{const P=R.path,pt=s=>P.at(cl(s,0,P.L-.01)),pose=(k,d,off=0,lim=0)=>{const s=k/.95*P.L+d,cr=R.pts.length>2;if(s<0||s>P.L+(d>0?d:0)||(cr&&s>P.L-lim))return null;const a=pt(s-.6),b=pt(s+.6),y=yawOf(a,b),c=pt(s),bz=cr?Math.sign(c[1])*(1-sm(Math.hypot(c[0]-R.pts[1][0],c[1]-R.pts[1][1]),.6,3))*1.1:0;return[c[0]+Math.sin(y)*off,c[1]+Math.cos(y)*off+(lim?0:bz),y];};let e;
    if(p<1.02&&(e=pose(p,4.8)))exc(e[0],e[1],e[2]+PI,mod(t*.55+i*.37,1),{d:-1.2,r0:6.8,r1:4.7,rd:4.3,hd:2.2,sw:-.42,y:0});
    if(p>.02&&p<1.02&&(e=pose(p,-1.5,-1.9,6)))man(i%2?'staff':'surveyor',e[0],e[1],e[2]);                                  // 溝底高程檢測
    if(q>0&&q<1.02&&(e=pose(q,3,-2.6,8))&&(R.pts.length>2?Math.hypot(e[0]-R.pts[1][0],e[1]-R.pts[1][1])>8:p>1.02||Math.abs(e[0])>30||Math.abs(e[1])>7)){put('reel',e[0],0,e[1],e[2]);man('worker',e[0]-Math.cos(e[2])*2.8,e[1]+Math.sin(e[2])*2.8,e[2]);}
    if(q>.05&&q<1.05)[[-3,-1.1,PI*1.5],[-6.5,-1.1,PI*1.5]].forEach(([d,w,y],j)=>{if((e=pose(q,d,w,8))&&(p>1.02||R.k===0||Math.abs(e[1])>5.5||Math.abs(e[0])>S.laneX+2))man(j?'walker':'bend',e[0],e[1],e[2]-PI/2*(j?0:1));});
    // 警示護欄：開口期間沿溝邊擺放
    for(let s=3;s<P.L;s+=7){const k=s/P.L*.95;if(k<p-.03&&k>r+.05&&Math.abs(s-3-q/.95*P.L)>3.2){const a=pt(s-.4),b=pt(s+.4),y=yawOf(a,b),c=pt(s);put('barrier',c[0]-Math.sin(y)*1.75,0,c[1]-Math.cos(y)*1.75,y);}}
    // 回填：推土機推入、夯實機分層夯、壓路機收面
    if(r>0&&(e=pose(r,1,3.4))&&(R.pts.length>2?Math.abs(e[1])>7:Math.abs(e[0])>S.laneX+20))dozer(e[0],e[1],e[2]+PI/2,0,1);
    if(r>.03&&r<1.03){[-3.5,-6].forEach((d,j)=>{if(e=pose(r,d,j?.15:-.15,.1))man('rammer',e[0],e[1],e[2],.04+.05*Math.abs(Math.sin(t*9+j)));});if(e=pose(r,-12))roller(e[0],e[1],e[2],r*P.L);}
    if(i===3&&p<1&&(e=pose(p,4.8)))S.labs.push([e[0],4.8,e[1],'開挖 1.2 m']);if(i===3&&r>.03&&r<1&&(e=pose(r,-4.5)))S.labs.push([e[0],2.6,e[1],'分層回填夯實']);});
  const f0=S.Y.feeders[0];S.labs.push([f0.x,1,0,'35 kV 電纜管溝'],[S.Y.groups[3].cx,1,S.Y.groups[3].cz,'光纖管溝']);
}
// ---------- 基座與道路 ----------
const step=(k,n)=>{const a=k*n,i=Math.floor(a);return(i+sm(a-i,.72,1))/n;};                                             // 機具一格一格移位，作業時不動
function pads(t){const f=fr('pads',t),e=f/.32,b=(f-.07)/.34,p=(f-.22)/.36,dry=(f-.44)/.34,A=f>0;S.mask.U.dg.value.z=A?Math.min(e*1.02,.88):-1;const on=A&&f<1;
  S.pit.update(on?e+.05:-1);S.blind.update(on?b+.08:-1);S.form.update(on?b+.02:-1,dry-.05);S.bars.forEach((r,i)=>r.update(on?b-i*.05:-1));S.wet.update(A?p:-1);S.cure.update(on?p-.1:-1,dry-.08);S.site.pad.update(A?dry:-1);S.plate.update(A?p-.03:-1);
  const kb=(f-.36)/.44,kp=(f-.43)/.45,q=(f-.5)/.45,mk=(f-.62)/.36;S.base.update(A&&t<ph('live').a?kb:-1);S.prime.update(on?kp:-1);S.site.road.update(A?q:-1);S.site.mark.update(A?mk:-1);S.poles(sm(f,.8,.98));
  if(!on)return;const zm=Math.max(...S.pods.map(k=>Math.abs(k.group.position.z))),nR=Math.max(2,Math.round(zm/10.9)),zf=k=>zm*cl((k-.02)/.765,0,1.1),zs=k=>zf(.02+.765*step(cl((k-.02)/.765,0,1.1),nR)),{groups:Gp,laneX}=S.Y,L=(x,y,z,s)=>S.labs.push([x,y,z,s]);
  const cols=[...new Set(S.pods.map(k=>Math.round((k.group.position.x+k.s*ctx.dims.IT_X)*10)/10))];
  // 開挖：每列 IT 基坑一台，土直接裝車
  if(e<1.02)cols.forEach((x,i)=>[-1,1].forEach(d=>{const z=d*(zs(e)+6.6),g=Gp.reduce((a,k)=>Math.abs(k.cx-x)<Math.abs(a-x)?k.cx:a,x>0?laneX:-laneX),s=Math.sign(g-x)||1;exc(x,z,d*PI/2,mod(t*.5+i*.31+d*.2,1),{d:-.42,r0:7,r1:4.8,sw:s*d*-1.5,rd:6.3});dump(x+s*6.6,z+d*.4,-d*PI/2,0,'load',.35+.65*mod(t*.13+i*.2,1));}));
  if(e<.95)L(cols[cols.length-1],4.8,zs(e)+6.6,'基坑開挖 0.42 m');
  // 鋼筋：成捆備料、彎腰綁紮
  if(b>0&&b<1.02)[-1,1].forEach(d=>cols.forEach((x,i)=>{const z=d*(zs(b)+.2);[-4.2,-1.4,1.4,4.2].forEach((w,j)=>man(j%2?'bend':'worker',x+w,z+(j%2?1:-1)*d*2.2,(j%2?d:-d)*PI/2));}));
  if(b>0&&b<1.02)[-1,1].forEach(d=>Gp.filter(g=>g.cz>0).forEach(g=>{for(let k=1;k<=6;k++){const z=k*9;if(zs(b)<z+4&&zs(b)>z-11&&zs(p)<z-17&&z<zm+3)[-1,1].forEach(w=>put('rebarB',g.cx+w*2.7,0,d*z,PI/2));}}));
  // 澆置：泵車停在車道、預拌車接料、一台待命；振動棒、整平、試體
  if(p>0&&p<1.05)[...new Set(Gp.map(g=>g.cx)),laneX].forEach((x,i)=>[-1,1].forEach(d=>{const zq=zs(p),z=d*(zq+6),core=x===laneX,sd=Math.sin(t*.55+i*2+d)>0?1:-1,sw=3.6*Math.sin(t*.9+i),tx=core?ctx.dims.IT_X+sw:x+sd*(10.1+sw),tz=d*zq,by=2.9,bz=z-d*1.4,m=[x+(tx-x)*.4,12,bz+(tz-bz)*.4],n=[x+(tx-x)*.8,8.4,bz+(tz-bz)*.8];
    put('pump',x,0,z,d*PI/2);S.mac.push({k:'pump',x,z,yaw:d*PI/2,l:5.2,w:3.1});put3('pbeam',[x,by,bz],m,1);put3('pbeam',m,n,1,.8);put3('pbeam',n,[tx,4,tz],1,.6);put3('pend',[tx,4,tz],[tx,.4,tz],0,3);
    mixer(x,z+d*10.6,-d*PI/2,t);if(zq+27<zf(e)+1||e>1.1)mixer(x,z+d*21,-d*PI/2,t);
    man('vib',tx+1.5,tz-d*2.1,-d*PI/2+PI);man('worker',tx-1.5,tz-d*2.1,-d*PI/2+PI);man('worker',tx,tz+d*2.1,d*PI/2);
    if(p>.1)man('trowel',core?ctx.dims.IT_X-2:x+10,d*Math.max(3.6,zq-8.2),d*PI/2+PI+Math.sin(t*.8+i)*.2);
    if(!core){put('specimen',x+4.4,0,z-d*1.5);man('bend',x+4.4,z-d*2.6,-d*PI/2+PI);}
    if(i===0&&d>0)L(x,5,z,'混凝土泵車'),L(tx,1.4,tz,'澆置、振動搗實');if(i===1&&d>0)L(x+4.4,1.8,z,'坍度與試體取樣');}));
  if(b>.1&&b<1)L(cols[cols.length-1],1,zf(b)-2,'雙層鋼筋');if(p>.35&&dry<.7)L(cols[cols.length-1],1,Math.max(4,zf(p)-16),'覆蓋養護');
  // 道路：級配 → 透層 → 瀝青 → 滾壓 → 標線
  S.site.paves.forEach((r,ri)=>{const P=r.path||(r.path=mkPath(r.pts,4)),at=(k,d,fn)=>{if(k<=0||k/r.o1>1.12)return;const s=k/r.o1*P.L+d;if(s<4||s>P.L-4)return;const a=P.at(s-1),c=P.at(s+1);fn(...P.at(s),yawOf(a,c),s);};
    const lb=(s)=>(x,z,y)=>{if(!ri)return;L(x,4.8,z,s);};
    at(kb,14,(x,z,y)=>dump(x,z,y,.7+.12*Math.sin(t*2),'gravelLoad',.35+.3*tri(t*.25)));at(kb,7,(x,z)=>put('gpile',x,0,z,0,0,2.4,.9,2));at(kb,-3,(x,z,y)=>{grader(x,z,y,.4);lb('級配攤平')(x,z,y);});at(kb,-15,(x,z,y,s)=>roller(x,z,y,s));
    at(kp,4.2,(x,z,y)=>{base(x,.01,z,y);part('bitTruck');reg('bit',x,z,y,4.2,1.25);lb('透層瀝青灑布')(x,z,y);});
    at(q,2.9,(x,z,y)=>{base(x,.01,z,y);part('paver');reg('paver',x,z,y,3.4,4.3);lb('瀝青鋪築機')(x,z,y);});at(q,10.6,(x,z,y)=>{dump(x,z,y,.62,'acLoad',.3+.5*tri(t*.2));});at(q,18,(x,z,y)=>0);
    [-2.1,2.1].forEach((w,j)=>at(q,-9-j*6,(x,z,y,s)=>tandem(x+Math.sin(y)*w,z+Math.cos(y)*w,y,s)));at(q,-24,(x,z,y)=>{base(x,.01,z,y);part('ptr');reg('ptr',x,z,y,2.4,1);lb('膠輪壓路機')(x,z,y);});
    [-5.2,5.2].forEach(w=>at(q,-4,(x,z,y)=>man('walker',x+Math.sin(y)*w,z+Math.cos(y)*w,y)));
    if(mk>.05){const s=P.L*cl((mk-.05)/.75);if(s>4&&s<P.L-25&&mk<.8){const a=P.at(s-1),c=P.at(s+1),x=(a[0]+c[0])/2,z=(a[1]+c[1])/2;man('lineM',x-Math.cos(yawOf(a,c))*2,z+Math.sin(yawOf(a,c))*2,yawOf(a,c));lb('標線')(x,z,0);}}});}
// ---------- 初始化：截水溝、手孔、模板、養護、透層 ----------
function setupPairs(){S.pairs=pairs();S.top=[-1,1].map(s=>{const P=mkPath([[s*40,80],[s*90,80],[s*90,105],[s*6,105],[s*6,80],[s*40,80]],9);return{s,P,sL:P.near(s*76.5,80),sD:P.near(s*70,105)};});}
function setup(root,site,Y,all,mk){
  const dl=[-1,1].flatMap(s=>chunks([[s*(S.RX+6),-S.RZ],[s*(S.RX+6),S.RZ+5]],.8,0,1,2.5));dl.forEach(q=>mk.rect(q,2,q.l,.8));S.dit=new Strip(root,dl,'',-.5,.5,{geo:channelG(),mat:new THREE.MeshStandardMaterial({color:'#8d8a80',roughness:1,side:THREE.DoubleSide})});
  const T=all(-1,TW),near=(x,z)=>T.reduce((a,q)=>Math.hypot(q.x-x,q.z-z)<Math.hypot(a.x-x,a.z-z)?q:a);S.holes=[...new Set(Y.groups.map(g=>g.cx))].concat(-Y.laneX,Y.laneX).flatMap(x=>[-2,2].map(z=>({x,z,zs:Math.sign(z),ord:near(x,z).ord})));
  S.holes.forEach(h=>mk.rect({...h,yaw:0},0,1.95,1.95));S.mhp=new Strip(root,S.holes.map(h=>({x:h.x,z:h.z,yaw:0,l:1.95,w:1.95,ord:h.ord})),'',-1.5,1.5,{geo:tubG(),mat:new THREE.MeshStandardMaterial({color:'#5a4027',roughness:1,side:THREE.DoubleSide})});mk.tex.needsUpdate=true;
  S.form=new Strip(root,site.padItems.flatMap(q=>bx4(q,.07,q.ord)),'#c79a5b',-.06,.16);S.cure=new Strip(root,site.padItems.map(q=>({...q,l:q.l+.2,w:q.w+.2})),'#cdd8da',.03,.02);
  S.prime=new Strip(root,site.roadItems.map(q=>({...q,w:q.w+.4})),'#1b1a19',-.02,.026);}
return{exc,dump,bind,setup,setupPairs,terrainData,terrain,terH,volumes,grade,ditch,trench,pads,mixer,passT,prog,Q};};
