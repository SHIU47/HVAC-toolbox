// 部署動畫的變電站段：基礎 → 防火牆 → 開關場設備與鐵塔 → 主變搬運、附件、真空注油 → 35 kV 預製艙 → 架線 → 碎石、圍籬 → 試驗
// 也提供汽車吊（伸縮臂逐節伸出）給履帶吊組裝段使用
// 每台吊車有一份工作表（移位、每一吊的起訖時間、取件點與安裝點），畫面完全由時間決定，可倒退、拖曳
// ⚠ 工序、機具站位、噸級、時間都是示意假設，不是施工計畫。座標：變電站區域座標（z 相對 zSub）
DSX.subWorks=K=>{
const {F,Strip,ctx,cl,sm,mix,mkPath,yawOf,put,put2,put3,man,ph,tubG,bx4,CV}=K,PI=Math.PI,{ZT,ZR,PH}=DSX.substation.POS;
let S,h,zS,C=[],SG;
// ---------- 汽車吊 ----------
const SEC=F.TB.map(q=>q[0]),reg=(k,x,z,yaw,l,w)=>S.mac.push({k,x,z,yaw,l,w});
// hy：吊索匯集點（鉤眼）高度；pts：吊索下端點（世界座標）
function mobile(x,z,yaw,px,pz,hy,pts,o={}){
  const bx=x-Math.cos(yaw),bz=z+Math.sin(yaw);put('tcCar',x,0,z,yaw);
  if(o.trav){put('tcTop',bx,0,bz,yaw);SEC.forEach((_,i)=>put2('tb'+i,bx+Math.cos(yaw)*(i?1.9+i*.3:0),2.72,bz-Math.sin(yaw)*(i?1.9+i*.3:0),yaw,0));reg('crane',x+.3,z,yaw,5.5,1.28);return;}
  const H=Math.max(o.H||14,hy+2.8),th=Math.atan2(-(pz-bz),px-bx),r=Math.hypot(px-bx,pz-bz),L=Math.max(11.2,Math.hypot(r,H-2.7)),a=Math.atan2(H-2.7,r),c=Math.cos(th),s=-Math.sin(th),at=q=>[bx+c*q*Math.cos(a),2.7+q*Math.sin(a),bz+s*q*Math.cos(a)];
  put('tcLeg',x,0,z,yaw);put('tcTop',bx,0,bz,th);SEC.forEach((l,i)=>put2('tb'+i,...at(i?SEC[0]+(L-.2-SEC[0])*i/4-l:0),th,a));put3('hyd',[bx+c*.9,1.95,bz+s*.9],at(3.9),1,2);
  put3('wire',[bx-c*1.9,2.65,bz-s*1.9],at(L));put('rope',px,H,pz,th,0,1,Math.max(.1,H-hy-1.15),1);put('hook',px,hy+1.15,pz,th,0,.72,.72,.72);(pts||[]).forEach(p=>put3('slg',[px,hy,pz],p));reg('crane',x-.2,z,yaw,5,3.15);}
// ---------- 吊件的掛點（區域座標）、吊索高 ----------
const LUG={wallp:[[[-.9,6.18,0],[.9,6.18,0]],1.6],gcol:[[[0,12.6,0]],1.2],gbeam:[[[-3.4,.45,0],[3.4,.45,0]],2.6],mast:[[[0,13.5,0]],1],arrester:[[[0,4.5,0]],1.2],breaker:[[[0,2.36,-.85],[0,2.36,.85]],3.4],disc:[[[0,2.66,-1.25],[0,2.66,1.25]],3.2],busSup:[[[0,5,-2.2],[0,5,2.2]],2.6],busTube:[[[-3,.07,0],[3,.07,0]],2.4],
  emod:[[[-4.2,3.25,-1.7],[4.2,3.25,-1.7],[-4.2,3.25,1.7],[4.2,3.25,1.7]],4.2],acu:[[[-.9,1.15,-.6],[.9,1.15,-.6],[-.9,1.15,.6],[.9,1.15,.6]],1.8],duct:[[[-.6,4.55,2.4],[-.6,4.55,8.6],[.6,4.55,2.4],[.6,4.55,8.6]],2.6],
  txRad:[[[.42,1.05,-1],[.42,1.05,1]],1.8],txCons:[[[0,1.42,-.02],[0,1.42,.02]],1.5],txBush:[[[0,2.5,0]],1]};
for(let k=0;k<6;k++)LUG['tw'+k]=[[[-.8,k<4?5.2:6.4,-.8],[.8,k<4?5.2:6.4,-.8],[-.8,k<4?5.2:6.4,.8],[.8,k<4?5.2:6.4,.8]],1.6];for(let k=0;k<3;k++)LUG['ta'+k]=[[[-2,.7,0],[2,.7,0]],1.5];
Object.values(LUG).forEach(q=>{const n=q[0].length;q[2]=[0,1,2].map(j=>q[0].reduce((a,p)=>a+p[j],0)/n);});
const rot=(p,yaw,pi)=>{const x=p[0]*Math.cos(pi)-p[1]*Math.sin(pi),y=p[0]*Math.sin(pi)+p[1]*Math.cos(pi),c=Math.cos(yaw),s=Math.sin(yaw);return[x*c+p[2]*s,y,-x*s+p[2]*c];};
const eye=(k,q)=>{const a=rot(LUG[k][2],q[3],q[4]||0);return[q[0]+a[0],q[1]+a[1],q[2]+a[2]];};
// 工作：{k 種類, i 編號, from, to:[x,y,z,yaw,pitch], a, b, clr 越障高, show 何時出現在取件點}
const job=(k,i,from,to,o={})=>({k,i,from,to,clr:1.2,show:0,...o});
const ax=(a,b,w)=>{let d=(b-a)%(2*PI);if(d>PI)d-=2*PI;if(d<-PI)d+=2*PI;return a+d*w;};
// 一吊在時刻 u 的狀態：零件姿態與鉤眼位置
function lift(j,u,prev){const w=(u-j.a)/(j.b-j.a),A=eye(j.k,j.from),B=eye(j.k,j.to),sl=LUG[j.k][1],hi=Math.max(A[1],B[1])+j.clr;let q,e;
  if(w<.3){const p=prev||[A[0],hi,A[2]],m=sm(w,.02,.22);e=[mix(p[0],A[0],m),w<.22?mix(p[1],Math.max(hi,A[1]+1),sm(w,0,.1)):0,mix(p[2],A[2],m)];if(w>=.1)e[1]=mix(Math.max(hi,A[1]+1),A[1],sm(w,.12,.27));q=j.from;}
  else{const m=sm(w,.42,.74),y=w<.58?mix(A[1],hi,sm(w,.32,.46)):mix(hi,B[1],sm(w,.72,.88)),pi=mix(j.from[4]||0,j.to[4]||0,sm(w,.32,.52)),yw=ax(j.from[3],j.to[3],m);e=[mix(A[0],B[0],m),y,mix(A[2],B[2],m)];const r=rot(LUG[j.k][2],yw,pi);q=[e[0]-r[0],e[1]-r[1],e[2]-r[2],yw,pi];if(w>.88)q=j.to;}
  return{q,e:[e[0],e[1]+sl,e[2]],on:w>.27&&w<.93,w,out:[B[0],Math.max(hi,B[1]+1),B[2]]};}
const setPc=(j,q)=>{if(j.tx!==undefined){const c=h.tx[j.tx].children[j.i];c.visible=!!q;if(q){c.position.set(q[0]-h.bx[j.tx],q[1]-h.PAD,q[2]-ZT);c.rotation.set(0,q[3],0);}}else q?h.pc[j.k].set(j.i,q[0],q[1],q[2],q[3],q[4]||0,1):h.pc[j.k].hide(j.i);};
// 吊車工作表：移位步驟 {a,b,path,rev}；站位步驟 {a,b,x,z,yaw,jobs}
function crane(c,u){let done=null;const on=u>=c.steps[0].a&&u<c.steps[c.steps.length-1].b;
  c.steps.forEach(s=>{const act=u>=s.a&&u<s.b;
    if(s.path){if(act){const L=s.path.L,d=L*sm(u,s.a,s.b),p=s.path.at(cl(d,.1,L-.1)),a=s.path.at(cl(d-2,0,L-.2)),b=s.path.at(cl(d+2,.2,L));mobile(p[0],p[1]+zS,yawOf(a,b)+(s.rev?PI:0),0,0,0,null,{trav:1});}return;}
    let hk=null,last=null;s.jobs.forEach(j=>{if(u<j.a){setPc(j,u>=j.show?j.from:null);if(!hk&&act&&last){hk={e:[last[0],last[1]+1.5,last[2]]};}return;}if(u>=j.b){setPc(j,j.to);const B=eye(j.k,j.to);last=[B[0],Math.max(eye(j.k,j.from)[1],B[1])+j.clr,B[2]];return;}
      const r=lift(j,u,last);setPc(j,r.q);hk={e:r.e,j,r};});
    if(!act)return;if(!hk){const j=s.jobs[last?s.jobs.length-1:0],f=j?eye(j.k,last?j.to:j.from):[s.x+8,6,s.z];hk={e:[f[0],f[1]+(j?j.clr+LUG[j.k][1]:0)+1,f[2]]};}
    let pts=null;const r=hk.r;if(r&&r.on){pts=LUG[hk.j.k][0].map(p=>{const d=rot(p,r.q[3],r.q[4]||0);return[r.q[0]+d[0],r.q[1]+d[1],r.q[2]+d[2]+zS];});}
    mobile(s.x,s.z+zS,s.yaw,hk.e[0],hk.e[2]+zS,hk.e[1],pts,{H:s.H});c.cur={s,j:hk.j,r};
    if(c.crew&&hk.j){const j=hk.j,dx=s.x-j.to[0],dz=s.z-j.to[2],l=Math.hypot(dx,dz)||1,near=r.w>.68,m=near?2.1:3.4,ox=j.to[0]-dz/l*m,oz=j.to[2]+dx/l*m,o2=[j.to[0]+dz/l*m,j.to[2]-dx/l*m];c.crew(ox,oz,o2,j,r,near);}
  });return on;}
// ---------- 工作表 ----------
const fill=(L,a,b)=>{const d=(b-a)/Math.max(1,L.length);L.forEach((j,i)=>{j.a=a+i*d;j.b=j.a+d*.985;});return L;};
function plan(){const{RX,RZ,acc}=S,{hw,bx,wx,LX,pc}=h,A=acc-zS,E=RX+3.6,cor=hw-3,at=(k,i)=>{const p=pc[k].it[i];return[p.x,p.y||0,p.z,p.yaw||0,0];},P=(p,R=7)=>mkPath(p,R);
  C=[];
  // A 防火牆：站在搬運道路上，每站負責左右兩道
  {const st=wx.reduce((a,x,i)=>{const s=wx[Math.min(i-i%2+1,wx.length-1)],q=i%2?a[a.length-1]:(a.push({x:(x+s)/2,w:[]}),a[a.length-1]);q.w.push(i);return a;},[]).reverse(),n=st.length,t0=14,t1=27,mv=1.3,d=(t1-t0-(n-1)*mv)/n,steps=[{a:9.5,b:t0,path:P([[E,A],[E,ZR],[st[0].x,ZR]],9)}];
    st.forEach((s,k)=>{const a=t0+k*(d+mv),J=s.w.flatMap(w=>[0,1,2].map(i=>job('wallp',w*3+i,[s.x+(w%2?2.4:-2.4),.2,2.6+i*.75,0,0],at('wallp',w*3+i),{clr:.9,show:13.2})));steps.push({a,b:a+d,x:s.x,z:ZR,yaw:PI,H:15,jobs:fill(J,a,a+d)});steps.push(k<n-1?{a:a+d,b:a+d+mv,path:P([[s.x,ZR],[st[k+1].x,ZR]])}:{a:a+d,b:a+d+4.5,path:P([[s.x,ZR],[-E,ZR],[-E,A]],9)});});
    C.push({id:'wall',steps,crew:(x,z,o,j,r,near)=>{M('worker',x,z,0);M('worker',o[0],o[1],PI);M('signal',j.to[0]+(j.to[0]>0?-1:1)*4.4,-8.6,PI/2);}});}
  // B 開關場：第一站在兩個主變間隔中間；第二站在線路間隔外側
  const mid=bx.slice(0,-1).map((x,i)=>(x+bx[i+1])/2),ST=mid.length>1?[mid[0],mid[mid.length-1]]:[mid[0]],CR=mid.length>1?[-1,1]:[-1];
  [-1,1].forEach((s,ci)=>{const x1=CR.includes(s)?ST[Math.max(0,CR.indexOf(s))]:null,x2=s*20,z1=-22.8,z2=-41,lay=(n)=>[s*(hw-8.2)+((n%3)-1)*1.7,.05,-27+Math.floor(n/3)*1.6,0,0],J1=[];
    if(x1!==null)bx.forEach((x,b)=>{const own=ST.reduce((a,q)=>Math.abs(q-x)<Math.abs(a-x)-.01?q:a,ST[0]);if(own!==x1)return;['disc','breaker','arrester'].forEach(k=>[0,1,2].forEach(p=>J1.push(job(k,b*3+p,null,at(k,b*3+p),{clr:5.4,show:12.5}))));});
    J1.forEach((j,n)=>{j.from=lay(n);});
    const li=s<0?0:1,J2=[],n3=h.bx.length*3,lz=n=>[s*(11.6+(n%4)*3.3),.05,-31.6-Math.floor(n/4)*2.9,0,0];[0,1].forEach(q=>J2.push(job('gcol',li*2+q,[s*12,.8,-29-q*1.9,s>0?0:PI,-PI/2],at('gcol',li*2+q),{clr:1.5,show:47})));J2.push(job('gbeam',li,[s*18,.6,-32.7,0,0],at('gbeam',li),{clr:3.4,show:47}));
    ['breaker','arrester'].forEach(k=>[0,1,2].forEach((p,i)=>J2.push(job(k,n3+li*3+p,[s*(k==='breaker'?13+i*3:21.6+i*1.5),.05,-36,0,0],at(k,n3+li*3+p),{clr:5.4,show:47}))));
    h.bs.forEach((x,i)=>{if(Math.sign(x)===s)J2.push(job('busSup',i,[s*(25.5-(i%2)*2.4),.05,-23,0,0],at('busSup',i),{clr:5.2,show:47}));});
    [0,1,2].forEach(j=>[0,1].forEach(q=>{const i=j*4+(s<0?q:3-q);J2.push(job('busTube',i,[s*17,.4+j*.18+q*.18,-34.2,0,0],at('busTube',i),{clr:2,show:47}));}));
    const steps=[];if(x1!==null){const w=s>0?4:0;steps.push({a:3.5+w,b:10+w,path:P([[s*E,A],[s*E,ZR],[s*cor,ZR],[s*cor,-33],[x1-s*9,-33]],6)},{a:10+w,b:12.8+w,rev:1,path:P([[x1-s*9,-33],[x1,-33],[x1,z1]],7)},{a:12.8+w,b:43.5,x:x1,z:z1,yaw:PI/2,jobs:fill(J1,13+w,43.5)},{a:43.5,b:47,path:P([[x1,z1],[x1,-33],[s*14.5,-33],[s*15,z2],[x2,z2]],6)});}
    else steps.push({a:39,b:44.5,path:P([[s*E,A],[s*E,ZR],[s*cor,ZR],[s*cor,z2],[x2-s*3,z2]],6)},{a:44.5,b:47,rev:1,path:P([[x2-s*3,z2],[x2,z2]])});
    steps.push({a:47,b:73,x:x2,z:z2,yaw:s>0?0:PI,H:21,jobs:fill(J2,47.2,73)},{a:73,b:80,path:P([[x2,z2],[s*cor,z2],[s*cor,ZR],[s*E,ZR],[s*E,A]],6)});
    C.push({id:'yard'+ci,steps,crew:(x,z,o,j,r,near)=>{M('worker',x,z,yawOf([x,z],[j.to[0],j.to[2]]));M(near?'worker':'walker',o[0],o[1],yawOf(o,[j.to[0],j.to[2]]));if(r.w<.36)M('bend',j.from[0]+s*1.5,j.from[2],s>0?PI:0);}});});
  // C 主變附件：散熱器 ×2、油枕、套管 ×3，由搬運道路吊裝；之後回來裝母線槽
  {const n=bx.length,t0=56,t1=79,mv=1.2,d=(t1-t0-(n-1)*mv)/n,steps=[{a:52,b:t0,path:P([[-E,A],[-E,ZR],[bx[0],ZR]],9)}];
    bx.forEach((x,i)=>{const a=t0+i*(d+mv),q=(k,c,dx,y,dz,yw)=>{const H=h.tx[i].children[c].userData.home;return job(k,c,[x+dx,y,ZT+dz,yw,0],[x+H[0],H[1]+h.PAD,ZT+H[2],H[3],0],{tx:i,clr:1.4,show:29});};
      const J=[q('txRad',1,5.4,1.35,-3,0),q('txRad',2,-5.4,1.35,-3,PI),q('txCons',3,-6,.3,1.9,PI/2),q('txBush',4,5.4,.2,1.2,0),q('txBush',5,6.1,.2,1.2,0),q('txBush',6,6.8,.2,1.2,0)];
      steps.push({a,b:a+d,x:x+.2,z:ZR,yaw:0,jobs:fill(J,a,a+d)},i<n-1?{a:a+d,b:a+d+mv,path:P([[x+.2,ZR],[bx[i+1]+.2,ZR]])}:{a:a+d,b:a+d+4.5,path:P([[x+.2,ZR],[E,ZR],[E,A]],9)});});
    C.push({id:'acc',steps,crew:(x,z,o,j,r,near)=>{const X=h.bx[j.tx];M('worker',X-3.9,ZT+3.6,PI/2);M('signal',X+5.6,-7.6,PI*.75);const y=h.PAD+3.28;M('worker',X-1.9,ZT-.1,0,y);M('bend',X+2.0,ZT-.1,PI,y);}});
    const D=2.1,m2=1.1,b0=91,st=[{a:87,b:b0,path:P([[-E,A],[-E,ZR],[bx[0]+8,ZR]],9)}];bx.forEach((x,i)=>{const a=b0+i*(D+m2);st.push({a,b:a+D,x:x+8,z:ZR,yaw:0,jobs:fill([job('duct',i,[x+3.5,0,-13.2,0,0].map((v,k)=>k===0?x+5.6:k===2?-11.6:v),at('duct',i),{clr:1.6,show:89})],a,a+D)},i<n-1?{a:a+D,b:a+D+m2,path:P([[x+8,ZR],[bx[i+1]+8,ZR]])}:{a:a+D,b:a+D+4.5,path:P([[x+8,ZR],[E,ZR],[E,A]],9)});});
    C.push({id:'duct',steps:st});}
  // D 預製艙：吊車在環場道路上兩個站位，低板車一節一節送到吊車旁
  {const zc=14.2,zt=18.9,xs=pc.emod.it,steps=[{a:46.5,b:52,path:P([[-E,A],[-E,zc],[-9,zc]],9)}],J=[[],[]];xs.forEach((p,i)=>J[p.x<4?0:1].push(i));const G=[[-9,52,68.2],[11,69.6,80.4]];
    S.modP=mkPath([[RX-2.2,acc],[RX-2.2,zS+zt],[-RX+2.2,zS+zt],[-RX+2.2,RZ-2.4],[-6.2,RZ-2.4],[-6.2,acc]],11);S.mods=[];
    G.forEach(([x,a,b],g)=>{const L=J[g].map(i=>job('emod',i,[x-1.5,.79,zt,0,0],at('emod',i),{clr:3.3,show:1e9,mod:1}));fill(L,a+.4,b-(g?2.2:0));L.forEach(j=>S.mods.push(j));if(g)L.push(...fill([0,1,2,3].filter(i=>pc.acu.it[i].x>0).map(i=>job('acu',i,[x+1+i,.05,10.2,0,0],at('acu',i),{clr:1.5,show:66})),b-2.2,b));
      steps.push({a,b,x,z:zc,yaw:0,H:17,jobs:L});steps.push(g?{a:b,b:b+5,path:P([[x,zc],[E,zc],[E,A]],9)}:{a:b,b:b+1.4,path:P([[x,zc],[G[1][0],zc]])});});
    const s0=steps[1],k=s0.jobs.length,t=s0.b-1.8;fill(s0.jobs,s0.a+.4,t);s0.jobs.push(...fill([0,1].map(i=>job('acu',i,[-7-i*3,.05,10.2,0,0],at('acu',i),{clr:1.5,show:48})),t,s0.b));
    C.push({id:'mod',steps,crew:(x,z,o,j,r,near)=>{if(j.k!=='emod')return;const X=j.to[0];if(r.w>.5){M('worker',X+(X>0?5.6:-5.6),j.to[2],X>0?PI:0);}M('worker',X-3,j.to[2]>3?8.2:7.6,PI/2);M('signal',X+3.4,8.1,-PI/2);}});}
  // E 鐵塔：每對鐵塔中間一台吊車，由下而上逐節
  [0,1,2].forEach(k=>{const t=[k,k+3].map(i=>h.TW[i]),zm=(t[0][1]+t[1][1])/2,J=[];for(let q=0;q<9;q++)[0,1].forEach(s=>{const key=q<6?'tw'+q:'ta'+(q-6),i=k+s*3;J.push(job(key,i,[(s?1:-1)*(7.5+(q%2)*3),q<6?.1:2.6,zm+9+(q%3)*3,0,0],[t[s][0],pc[key].it[i].y,t[s][1],0,0],{clr:1.2,show:13}));});
    C.push({id:'tower'+k,steps:[{a:13,b:75,x:0,z:zm,yaw:0,jobs:fill(J,14+k*.7,74)}]});});
}
let MQ=[];const M=(...a)=>{MQ.push(a);};
const putMen=()=>{const q=MQ;MQ=[];q.forEach(a=>place(...a));};                 // 機具都放好後再放人，機具占到的位置不站人
const place=(k,x,z,yaw,y=0)=>{if(y>.5)man(k,x,z+zS,yaw,y);else if(!S.mac.some(m=>{const dx=x-m.x,dz=z+zS-m.z,c=Math.cos(m.yaw),s=Math.sin(m.yaw);return Math.abs(dx*c-dz*s)<m.l+.35&&Math.abs(dx*s+dz*c)<m.w+.35;}))man(k,x,z+zS,yaw,y);};
const L=(x,y,z,s)=>S.labs.push([x,y,z+zS,s]);
// ---------- 初始化 ----------
function setup(s){S=s;h=S.site.sub;zS=S.zSub;SG=new THREE.Group();SG.position.z=zS;S.root.add(SG);const it=h.items;
  it.forEach(q=>S.mask.rect({x:q.x,z:q.z+zS,yaw:0,ord:.9+.1*q.o},1,q.l,q.w));
  S.sPit=new Strip(SG,it.map(q=>({...q,h:.42})),'',-.42,.42,{geo:tubG(),mat:new THREE.MeshStandardMaterial({color:'#6a4c30',roughness:1,side:THREE.DoubleSide})});
  S.sBar=new Strip(SG,it.map(q=>({...q,l:q.l-.1,w:q.w-.1,h:.001})),'',-.06,.001,{geo:S.bars[0].m.geometry.clone(),mat:S.bars[0].m.material});
  S.sForm=new Strip(SG,it.flatMap(q=>bx4(q,.05,q.o).map(e=>({...e,h:q.h+.05}))),'#c79a5b',-.02,.34,{cast:true});plan();S.subSig='';S.subC=C;}
// ---------- 畫面 ----------
const STA=[[14.5,-38.4],[8,-22],[8,ZR]];
function draw(t){const p=ph('sub'),u=t-p.a,on=u>=0&&u<p.s,dg=S.mask.U.dg.value;if(dg.z>.5)dg.z=u<0?.88:.88+.13*cl(u/7.5);
  h.P.fence.visible=u>94;h.P.pad.visible=u>10.5;h.P.pad.scale.y=Math.max(.001,sm(u,10.5,13));h.wires.parent.visible=u>84;
  if(u<0||u>=p.s){const sig=u<0?'0':'1';if(S.subSig!==sig){S.subSig=sig;if(u<0){Object.values(h.pc).forEach(q=>q.it.forEach((_,i)=>q.hide(i)));h.tx.forEach(m=>{m.visible=false;});[h.fnd,h.oil,h.road,h.gravel,h.trB,h.trC,S.sPit,S.sBar,S.sForm].forEach(q=>q.update(-1));}else{const g=h.grid.visible;h.reset();h.grid.visible=g;[S.sPit,S.sBar,S.sForm].forEach(q=>q.update(-1));}}if(u<0){return;}return;}
  S.subSig='on';
  // 基礎
  const dig=u/7.5,con=(u-4)/8.5;S.sPit.update(dig+.05);S.sBar.update((u-2)/8);S.sForm.update((u-2.5)/8,(u-7)/7);h.fnd.update(con);h.road.update((u-12.4)/2);
  if(u<8.4)[-1,1].forEach(s=>{const k=u<2.8?0:u<5.6?1:2,a=STA[k],b=STA[Math.min(2,k+1)],m=sm(u,[2.4,5.2,99][k],[2.8,5.6,99][k]),x=s*mix(a[0],b[0],m),z=mix(a[1],b[1],m);CV.exc(x,z+zS,PI/2,(u*.62+(s>0?.35:0))%1,{d:-.42,r0:6.8,r1:4.6,rd:6,hd:3.6,sw:s*(k===2?-1.5:1.5),y:0});if(k!==1&&m<.01){const X=x+s*(k===2?8.2:-6.2),yw=k===2?0:PI/2;CV.dump(X,z+zS,yw,0,'load',.3+.7*((u*.4)%1));}});
  if(u>1.6&&u<11)[[-14,-44.6],[2.6,-44],[14,-44.2],[-5,-30.6],[11,-24.2],[-19.4,-22],[5.4,-13.4],[-21,-13]].forEach(([x,z],i)=>{const o=(z+46)/52.4,q=(u-2.4)/8-o;if(q>-.12&&q<.42)M(i%2?'bend':'worker',x,z+2.0,i*1.7);});
  if(u>3.6&&u<8.3){const a=u*.9,tx=(Math.sin(a)<0?-1:1)*(5.2+3.4*Math.abs(Math.sin(a))),tz=mix(-45,-30,cl((u-4)/3.6));pumpAt(0,-39.6,PI/2,tx,tz);CV.mixer(-6,-33.6+zS,PI,t);M('vib',tx+1.6,tz+1.8,PI);M('worker',tx-1.6,tz+1.8,0);L(0,5,-39.6,'基礎澆置：開關場');}
  if(u>8.3&&u<13.6){const a=u*.9,tx=(h.hw-12)*.62*Math.sin(a*.8),tz=mix(-22,5,cl((u-8.3)/4.6));pumpAt(-6,ZR,0,tx,tz);CV.mixer(-16.8,ZR+zS,PI,t);M('vib',tx+1.6,tz+1.4,PI);M('trowel',tx-3.2,tz-2.6,0);L(-6,5,ZR,'基礎澆置：主變與開關艙');}
  // 吊裝：各班
  C.forEach(c=>{c.cur=null;crane(c,u);});h.oil.update((u-88)/3);
  const cur=id=>{const c=C.find(q=>q.id===id);return c&&c.cur&&c.cur.j?c.cur:null;};let c;
  if(c=cur('wall')){const q=c.r.q;L(q[0],q[1]+7.4,q[2],'預鑄防火牆（每片約 10 t ⚠）');}if(u>13.2&&u<27){const n=C[0].steps.filter(s=>s.jobs);n.forEach(s=>{if(u<s.b)[-2.4,2.4].forEach(d=>{put('rack',s.x+d,0,3.35+zS,0);});});}
  const NM={disc:'161 kV 隔離開關',breaker:'161 kV SF₆ 斷路器',arrester:'避雷器',gcol:'門型架柱',gbeam:'門型架橫梁',busSup:'匯流排支架與礙子',busTube:'鋁管匯流排'};['yard0','yard1'].forEach(id=>{if(c=cur(id)){const q=c.r.q;L(q[0],Math.max(3,q[1]+5.6),q[2],NM[c.j.k]);}});
  if(c=cur('tower0'))L(c.r.q[0],c.r.q[1]+4,c.r.q[2],'161 kV 鐵塔逐節吊裝');
  // 鋼骨支柱立好後的鎖固、匯流排銲接
  if(u>60&&u<74){put('welder',-3,0,-28.4+zS,0);}
  tx(t,u);modules(t,u);fit(t,u);putMen();}
function pumpAt(x,z,yaw,tx,tz){const by=2.9,c=Math.cos(yaw),s=-Math.sin(yaw),bx=x+1.4*c,bz=z+1.4*s,Y=t=>[mix(bx,tx,t),mix(bz,tz,t)+zS],m=Y(.42),n=Y(.82);put('pump',x,0,z+zS,yaw);reg('pump',x,z+zS,yaw,5.2,3.1);put3('pbeam',[bx,by,bz+zS],[m[0],12.5,m[1]],1);put3('pbeam',[m[0],12.5,m[1]],[n[0],8.6,n[1]],1,.8);put3('pbeam',[n[0],8.6,n[1]],[tx,4,tz+zS],1,.6);put3('pend',[tx,4,tz+zS],[tx,.5,tz+zS],0,3);}
// 主變：多軸板車由東側進、西側出；本體沿滑軌橫移到基礎，四點頂升抽軌、落座
function tx(t,u){const T0=28,n=h.nTx,gap=21/n,V=26;h.tx.forEach((m,i)=>{const ta=T0+i*gap+1.4,tl=ta+gap*.62,te=tl+Math.min(2,gap*.3),hold=S.haul.near(h.bx[i],zS+ZR),d=u<ta?-V*(ta-u)*(ta-u)/(ta-u+.6):u>tl?V*(u-tl)*(u-tl)/(u-tl+.6):0,pos=hold+d,vis=pos>14&&pos<S.haul.L-16&&u>16;let hx=null;
    if(vis){const A=S.haul.at(pos-6),B=S.haul.at(pos+6),y=yawOf(A,B),x=(A[0]+B[0])/2,z=(A[1]+B[1])/2;hx=[x,z,y];put('hauler',x,0,z,y);reg('hauler',x,z,y,9.2,1.78);const c=S.haul.at(pos+10.5),D=S.haul.at(pos+15),y2=yawOf(c,D),X=(c[0]+D[0])/2+Math.cos(y2)*.6,Z=(c[1]+D[1])/2-Math.sin(y2)*.6;put('tractorR',X,0,Z,y2);reg('tractor',X+Math.cos(y2)*.4,Z-Math.sin(y2)*.4,y2,2.6,1.25);}
    const w=(u-ta)/(tl-ta),x=h.bx[i];if(u<ta){m.visible=!!hx;if(hx){m.position.set(hx[0],1.16,hx[1]-zS);m.rotation.y=hx[2]+PI;if(i===0||u>ta-gap)L(hx[0],5.6,hx[1]-zS,'主變本體（洩油充氮運輸，約 75 t 級 ⚠）');}return;}
    const zq=mix(ZR,ZT,sm(w,.16,.92)),y=u<te?1.16+.05*sm(w,.02,.12):mix(1.21,h.PAD,sm(u,te,te+1));m.visible=true;m.rotation.y=0;m.position.set(x,u<tl?y:Math.max(h.PAD,y),zq);
    if(u<te+1.1){if(u<te)put('skid',x,.98,-8.4+zS);if(w>.12&&w<1)[-1.6,1.6].forEach(q=>put3('hyd',[x+q,1.3,zq+3.4+zS],[x+q,1.4,zq+1.2+zS],1,1.6));
      if(w>.95||u>=tl)[-2.45,2.45].forEach(a=>[-1.45,1.45].forEach(b=>put('jack',x+a,.36,ZT+b+zS,a>0?PI:0,0,1,cl((m.position.y+.12)/1.03,.5,1.3),1)));
      put('hpu',x+6.2,0,-8.4+zS,PI/2);L(x,5.4,zq,u<tl?'沿滑軌橫移 7.4 m':'四點頂升、抽軌、落座');
      M('signal',x-5.2,-9.8,0);M('worker',x+5.6,-10.2,PI);M('worker',x-3.9,zq+1.8>-7?-9.6:zq+1.8,0);M('bend',x+3.9,-9.8,PI);}
  });
  // 附件備料架（安裝前放在各間隔兩側）、真空注油
  h.bx.forEach((x,i)=>{const j=C.find(q=>q.id==='acc').steps.filter(s=>s.jobs)[i];if(u>29&&u<j.b){[5.6,6.45].forEach(d=>put('toolbox',x+d,0,-14.0+0*d+zS,PI/2));}
    if(u>=j.a&&u<j.b&&j.jobs.some(q=>u>=q.a&&u<q.b)){const q=j.jobs.find(q=>u>=q.a&&u<q.b);L(x,8.4,ZT,q.k==='txRad'?'安裝散熱器與風扇':q.k==='txCons'?'安裝油枕':'安裝 161 kV 套管');}});
  const n0=h.nTx,a0=65,len=24/n0,ox=i=>h.bx[i]-1,E=S.RX+3.2;if(u>a0-4&&u<a0+24+4){const k=cl(Math.floor((u-a0)/len),0,n0-1),v=(u-a0)-k*len,mv=1.2;let x=ox(k);if(u<a0)x=mix(-S.RX+14,ox(0),sm(u,a0-4,a0));else if(u>a0+24)x=mix(ox(n0-1),S.RX-14,sm(u,a0+24,a0+28));else if(k<n0-1&&v>len-mv)x=mix(ox(k),ox(k+1),sm(v,len-mv,len));
    const busy=u>a0&&u<a0+24&&(k===n0-1||v<len-mv);put('lowbed',x,0,-5.3+zS,0);put('oilplant',x-.2,.76,-5.3+zS,PI);put('tractorW',x+7.6,0,-5.3+zS,0);reg('oil',x+2,-5.3+zS,0,9,1.27);const xt=x-3;put('tanker',xt,0,-2.35+zS,0);reg('tanker',xt,-2.35+zS,0,4.4,1.25);
    if(busy){const X=h.bx[k];[[X-1.6,.86,ZT+1.45],[X+1.8,.86,ZT+1.45],[X+1.3,3.9,ZT+.1]].forEach((q,j)=>{const m=[mix(x,q[0],.75),.12,-8.2+zS],e=[x-1+j,1.3,-6.45+zS];put3(j?'hs':'hsR',e,[e[0],.12,-7.0+zS],0,1.4);put3(j?'hs':'hsR',[e[0],.12,-7.0+zS],m,0,1.4);put3(j?'hs':'hsR',m,[q[0],q[1],q[2]+zS],0,1.4);});put3('hs',[x-2,1.4,-3.95+zS],[xt-.2,.8,-3.6+zS],0,1.5);
      M('worker',X+3.6,-8.1,PI);M('worker',X-4.4,-8.2,0);L(X,6.6,ZT+3,v<len*.4?'抽真空 ⚠':v<len*.78?'真空注油、熱油循環':'靜置、取油樣');}}
}
function modules(t,u){if(u<40||u>90)return;S.mods.forEach((j,i)=>{const stop=S.modP.near(j.from[0],zS+j.from[2]),go=j.a+(j.b-j.a)*.46,v=30,g=x=>x<=0?0:v*x*x/(x+.6),d=u<j.a?-g(j.a-u):u>go?g(u-go):0;if(u<j.a-9||u>go+14)return;const r=K.truck(S.modP,stop+d,['tractorW','tractor','tractorR'][i%3],'lowbed');if(!r)return;reg('lowbed',r.x,r.z,r.yaw,6.3,1.4);reg('tractor',r.tx,r.tz,r.ty,3,1.25);
    if(u<j.a){const c=Math.cos(r.yaw),s=-Math.sin(r.yaw);h.pc.emod.set(j.i,r.x+c*0,.79,r.z-zS,r.yaw+PI,0,1);}});
  const c=C.find(q=>q.id==='mod').cur;if(c&&c.j&&c.j.k==='emod')L(c.r.q[0],c.r.q[1]+5,c.r.q[2],'35 kV 預製開關艙（8.8 m／節 ⚠）');}
// 門梯、電纜溝、架線、碎石、圍籬、試驗
function fit(t,u){const P=h.pc,stp=sm(u,80,82);P.estep.it.forEach((p,i)=>stp>0?P.estep.set(i,p.x,0,p.z+(1-stp)*1.5,0,0,1):P.estep.hide(i));P.busEnd.it.forEach((p,i)=>u>73?P.busEnd.home(i):P.busEnd.hide(i));P.mast.it.forEach((p,i)=>{const k=sm(u,40+i*1.2,42.5+i*1.2);k>0?P.mast.set(i,p.x,p.y,p.z,0,(1-k)*PI/2*(p.x>0?1:-1),1):P.mast.hide(i);});
  h.trB.update((u-80)/7);h.trC.update((u-84)/8);const w=(u-84)/13;h.range(h.P.wires,w);h.gravel.update((u-89)/11);h.range(h.P.fence,(u-94)/6);
  if(u>80&&u<92){const x=mix(-h.hw+8,h.hw-10,(u-80)/12);M('worker',x,-20.6,-PI/2);M('bend',x+2,-20.7,-PI/2);put('reel',x-4,0,-17.0*0-20.9+zS,0);L(x,2.2,-19.4,'控制電纜溝');}
  if(w>0&&w<1){h.LX.forEach(x=>{put('tension',x*2.6,0,-52.6+zS,PI/2);M('worker',x*2.6+2,-52.6,PI);});if(w<.6)L(20.8,3.4,-52.6,'張力放線');
    const nb=h.bx.length;h.bx.forEach((x,i)=>{const k=(w-.55)/.45*nb-i;if(k<-.6||k>1.3)return;const z=mix(-28.6,-19.6,cl(k)),X=x+5.4,b=[x+3.6,5.2,z+zS];put('mewp',X+1,0,z+zS,PI);reg('mewp',X+1,z+zS,PI,1.2,.95);put3('beam',[X+.4,1.4,z+zS],[...b],1);put('basket',...b);man('worker',b[0],b[2],PI,b[1]+.03);L(b[0],7.6,z,'引接線壓接、鎖固');});}
  if(u>76&&u<90)h.bx.forEach((x,i)=>{put('sf6',x+1.4,0,-23.6+zS,PI/2);M('worker',x+1.4,-24.9,-PI/2);if(!i)L(x+1.4,2.6,-23.6,'斷路器充 SF₆');});
  if(u>89&&u<101){const z=-50+64*(u-89)/11;if(z<-29){CV.dump(-h.hw+5,z-6+zS,-PI/2,.62,'gravelLoad',.6);[-10,0,10].forEach(x=>put('gpile',x+3.5,0,z+1.2+zS,0,0,1.6,.8,1.6));M('worker',-3,z+1,0);M('worker',6.5,z+1.3,PI);L(0,1.8,z,'鋪碎石（降低跨步電壓）');}}
  if(u>99){const k=(u-99)/11;put('testvan',h.bx[0]+4,0,ZR+zS,0);reg('van',h.bx[0]+4,ZR+zS,0,3,1.05);h.bx.forEach((x,i)=>{const X=x+4.6,Z=-19.0;put('hvkit',X,.03,Z+zS);put3('hsR',[X,2.3,Z+zS],[x+PHS0,4.72,-20.2+zS],0,.6);M('worker',X+2,Z+.4,PI);M('worker',x-4.6,-9.0,PI/2);});L(h.bx[0]+4,3.2,ZR,'試驗車：耐壓、變比、絕緣電阻');L(h.bx[h.bx.length-1]+4.6,3.4,-19,'斷路器動作、保護電驛試驗');}
}
const PHS0=PH[2];
const stage=u=>{const q=[[4,'開挖設備基礎，立模、綁鋼筋'],[13.8,'泵車澆置基礎'],[27.5,'吊裝預鑄防火牆；開關場與鐵塔同時開吊'],[52,'主變運入、滑移就位'],[79,'主變附件、開關場、預製艙同步安裝'],[91,'真空注油、充 SF₆、架線'],[100,'母線槽、碎石與圍籬'],[1e9,'試驗']];return q.find(x=>u<x[0])[1];};
return{setup,draw,mobile,stage,get C(){return C;}};};
