// 精細外觀層：建模工具（檢視用，IFC 匯出不載入）
// 作法：原本 equipment/*.js 的零件保留（移到圖層 1，只供滑鼠點選與 IFC 匯出），畫面改顯示這裡建的精細模型。
//   同一種零件只建一次，六台 POD 共用幾何；一個零件的所有細節合併成 1–4 個 mesh（顏色、金屬度、粗糙度寫在頂點）。
// 圖層：0＝精細模型、1＝原零件（不顯示）、2＝小細節（螺栓、連接埠等，只有選中那台顯示）
// 輸出：window.DSX.fine = {Kit, C（材質色表）, make, mats, label, vec}
// 相依：three.js r128、DSX.util、DSX.mat
window.DSX=window.DSX||{};
DSX.fine=(()=>{
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
// ---------- 色表：[顏色, 金屬度, 粗糙度, 自發光] ----------
const C={
  white:['#d6dadd',.05,.5],liner:['#b9bec4',.05,.65],green:['#74b81e',.05,.5],greenD:['#5c9a14',.05,.55],
  steel:['#b9bfc6',.65,.42],steelD:['#747b84',.6,.5],galv:['#a5acb3',.7,.45],stain:['#cfd3d7',.9,.28],bolt:['#8b9198',.85,.35],
  base:['#5c636c',.45,.55],deck:['#3a3e44',.3,.75],dark:['#17191d',.4,.5],black:['#0a0b0d',.2,.6],rubber:['#141517',0,.9],
  gray:['#8e959d',.2,.55],panel:['#c5cad0',.15,.5],ral:['#bfc5ca',.12,.45],
  tan:['#d9c08f',.45,.4],tanD:['#9c8453',.45,.45],ink:['#1e1a13',.2,.7],
  sup:['#1478cf',.15,.38],ret:['#cf3418',.15,.38],flex:['#6a6fd8',.05,.55],copper:['#c4723c',.9,.3],brass:['#c9a24a',.85,.32],
  yellow:['#e6c414',0,.5],fiber:['#f0c51c',0,.45],aqua:['#28b9c4',0,.45],orange:['#e07a2a',0,.5],redP:['#c8262a',0,.5],
  motor:['#2f5f8f',.25,.45],pump:['#33597f',.25,.45],tank:['#b8472a',.2,.4],
  ledG:['#6dff5a',0,.5,1.6],ledB:['#4fc3ff',0,.5,1.6],ledA:['#ffb53a',0,.5,1.5],ledR:['#ff4433',0,.5,1.4],lamp:['#f4f8ff',0,.5,1.5],screen:['#1c5f8a',0,.3,.9],
};
Object.values(C).forEach(c=>{c.rgb=new THREE.Color(c[0]).convertSRGBToLinear();});
// ---------- 材質 ----------
function uber(opt){const m=new THREE.MeshStandardMaterial(Object.assign({vertexColors:true,envMapIntensity:.75,roughness:1,metalness:1},opt));
  m.onBeforeCompile=s=>{
    s.vertexShader='attribute vec3 mre;varying vec3 vMre;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvMre=mre;');
    s.fragmentShader='varying vec3 vMre;\n'+s.fragmentShader.replace('#include <roughnessmap_fragment>','float roughnessFactor=vMre.y;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=vMre.x;')
      .replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=vColor*vMre.z;');};
  return m;}
// ---------- 標籤圖集：所有文字、標誌共用一張貼圖 ----------
const cv=document.createElement('canvas');cv.width=2048;cv.height=1024;const g2=cv.getContext('2d');
const cells={};let px=2,py=2,rowH=0;
function cell(name,w,h,draw){if(px+w+4>cv.width){px=2;py+=rowH+4;rowH=0;}
  g2.save();g2.translate(px,py);g2.beginPath();g2.rect(0,0,w,h);g2.clip();draw(g2,w,h);g2.restore();
  cells[name]={u0:px/2048,u1:(px+w)/2048,v1:1-py/1024,v0:1-(py+h)/1024,a:w/h};px+=w+4;rowH=Math.max(rowH,h);}
const F='"Segoe UI","Microsoft JhengHei",Arial,sans-serif';
const txt=(bg,fg,s,size,o={})=>(g,w,h)=>{if(bg){g.fillStyle=bg;g.fillRect(0,0,w,h);}if(o.border){g.strokeStyle=o.border;g.lineWidth=6;g.strokeRect(4,4,w-8,h-8);}
  g.fillStyle=fg;g.textAlign='center';g.textBaseline='middle';const L=[].concat(s);L.forEach((t,i)=>{g.font=`700 ${i?size*.62:size}px ${F}`;g.fillText(t,w/2,h/2+(i-(L.length-1)/2)*size*1.02);});};
cell('logo',620,170,(g,w,h)=>{g.fillStyle='#24282e';g.font=`800 118px ${F}`;g.textBaseline='middle';g.fillText('DSX POD',10,66);g.fillStyle='#74b81e';g.fillRect(14,136,210,20);});
cell('sst',620,250,(g,w,h)=>{g.fillStyle='#1c2026';g.fillRect(0,0,w,h);g.fillStyle='#f2c23a';g.fillRect(0,0,14,h);g.textAlign='center';g.textBaseline='middle';g.font=`800 92px ${F}`;g.fillText('SST 2.5 MW',w/2,92);g.fillStyle='#eef0f2';g.font=`600 54px ${F}`;g.fillText('35 kV → 800 VDC',w/2,180);});
const haz=t=>(g,w,h)=>{g.fillStyle='#f2c21c';g.fillRect(0,0,w,h);g.strokeStyle='#15171a';g.lineWidth=6;g.strokeRect(5,5,w-10,h-10);
  g.fillStyle='#15171a';g.beginPath();g.moveTo(w/2,18);g.lineTo(w/2+70,136);g.lineTo(w/2-70,136);g.fill();
  g.fillStyle='#f2c21c';g.beginPath();g.moveTo(w/2+8,42);g.lineTo(w/2-22,92);g.lineTo(w/2-2,92);g.lineTo(w/2-12,126);g.lineTo(w/2+24,76);g.lineTo(w/2+3,76);g.fill();
  g.fillStyle='#15171a';g.textAlign='center';g.textBaseline='middle';g.font=`800 44px ${F}`;g.fillText(t,w/2,168);};
cell('haz35',200,200,haz('35 kV'));cell('haz800',200,200,haz('800 VDC'));
const arrow=(bg,s)=>(g,w,h)=>{g.fillStyle=bg;g.fillRect(0,0,w,h);g.fillStyle='#fff';g.textBaseline='middle';g.font=`700 58px ${F}`;g.fillText(s,24,h/2+2);
  g.beginPath();g.moveTo(w-110,18);g.lineTo(w-30,h/2);g.lineTo(w-110,h-18);g.fill();};
cell('supR',560,90,arrow('#0d5ea6','TCS 供水 50 °C'));cell('retR',560,90,arrow('#a52510','TCS 回水'));
cell('sup',360,90,txt('#0d5ea6','#fff','TCS 供水',56));cell('ret',360,90,txt('#a52510','#fff','TCS 回水',56));
cell('plate',240,150,(g,w,h)=>{g.fillStyle='#d5d8db';g.fillRect(0,0,w,h);g.fillStyle='#2b2f35';g.fillRect(12,12,w-24,28);for(let i=0;i<5;i++){g.fillRect(12,54+i*18,70,7);g.fillRect(96,54+i*18,130-(i*37%50),7);}});
cell('hmi',300,200,(g,w,h)=>{g.fillStyle='#0c1a26';g.fillRect(0,0,w,h);g.fillStyle='#1f7fb8';g.fillRect(0,0,w,28);g.strokeStyle='#5ad06a';g.lineWidth=5;g.beginPath();for(let x=0;x<=130;x+=10)g.lineTo(16+x,120-26*Math.sin(x/21)-x*.12);g.stroke();
  ['#4fc3ff','#ffb53a','#6dff5a','#ff6a4a'].forEach((c,i)=>{g.fillStyle='#163248';g.fillRect(166,42+i*37,118,30);g.fillStyle=c;g.fillRect(174,50+i*37,40+i*17,13);});g.fillStyle='#28465c';g.fillRect(16,144,134,40);});
[['mv',['35 kV','中壓進線']],['dc',['800 VDC','直流配電']],['ctl',['CTRL / BMS','控制保護']],['pumpc',['泵浦控制盤']],['cb',['CB 盤']],['make',['補水槽']],['bay800',['800 VDC']]].forEach(([n,s])=>cell(n,330,120,txt('#e9ebed','#1c2026',s,s.length>1?48:58,{border:'#8e949b'})));
[1,2,3,4].forEach(k=>cell('sst'+k,250,110,txt('#22262c','#e9ebed',['SST-'+k,'AC → 800 VDC'],50)));
[1,2,3].forEach(k=>cell('p'+k,130,80,txt('#f2f3f4','#1c2026','P-'+k,54,{border:'#1c2026'})));
for(let k=1;k<=18;k++)cell('n'+k,76,56,txt('#e9ebed','#1c2026',String(k),42));
cell('mvsld',200,300,(g,w,h)=>{g.fillStyle='#d9dcdf';g.fillRect(0,0,w,h);g.strokeStyle='#c22a22';g.lineWidth=7;g.beginPath();g.moveTo(100,14);g.lineTo(100,90);g.lineTo(132,142);g.moveTo(100,150);g.lineTo(100,286);g.moveTo(50,230);g.lineTo(150,230);g.stroke();g.fillStyle='#1c2026';g.beginPath();g.arc(100,90,9,0,7);g.arc(100,150,9,0,7);g.fill();});
const atlas=new THREE.CanvasTexture(cv);atlas.encoding=THREE.sRGBEncoding;atlas.anisotropy=8;
const finT=DSX.util.tex(256,256,(g,w,h)=>{g.fillStyle='#8f979f';g.fillRect(0,0,w,h);for(let x=0;x<w;x+=8){g.fillStyle='#4a5057';g.fillRect(x,0,3,h);g.fillStyle='#bcc3c9';g.fillRect(x+4,0,2,h);}g.fillStyle='rgba(196,114,60,.55)';for(let y=14;y<h;y+=32)g.fillRect(0,y,w,5);});
finT.wrapS=finT.wrapT=THREE.RepeatWrapping;
const reg=DSX.mat.shell;
const mats={o:uber({}),s:reg(uber({side:THREE.DoubleSide})),u:null,
  l:new THREE.MeshStandardMaterial({map:atlas,transparent:false,alphaTest:.4,roughness:.55,metalness:.05,emissive:'#ffffff',emissiveMap:atlas,emissiveIntensity:.08}),
  ls:reg(new THREE.MeshStandardMaterial({map:atlas,roughness:.55,metalness:.05,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})),
  fin:new THREE.MeshStandardMaterial({map:finT,roughness:.5,metalness:.45,side:THREE.DoubleSide}),
  glass:new THREE.MeshStandardMaterial({color:'#0b0e12',transparent:true,opacity:.42,roughness:.12,metalness:.3})};
mats.u=mats.o;
// ---------- 幾何累積器 ----------
class Kit{
  constructor(){this.m=new THREE.Matrix4();this.g={};}
  buf(k){return this.g[k]||(this.g[k]={p:[],n:[],c:[],r:[],t:[],i:[]});}
  // 在位移／旋轉後的座標系裡建模
  at(x,y,z,fn,rx=0,ry=0,rz=0){const s=this.m;this.m=s.clone().multiply(new THREE.Matrix4().compose(V(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz)),V(1,1,1)));fn(this);this.m=s;return this;}
  raw(k,P,N,I,col,T){const b=this.buf(k),o=b.p.length/3,e=this.m.elements;
    for(let i=0;i<P.length;i+=3){const x=P[i],y=P[i+1],z=P[i+2],a=N[i],c=N[i+1],d=N[i+2];
      b.p.push(e[0]*x+e[4]*y+e[8]*z+e[12],e[1]*x+e[5]*y+e[9]*z+e[13],e[2]*x+e[6]*y+e[10]*z+e[14]);
      b.n.push(e[0]*a+e[4]*c+e[8]*d,e[1]*a+e[5]*c+e[9]*d,e[2]*a+e[6]*c+e[10]*d);
      if(T)b.t.push(T[i/3*2],T[i/3*2+1]);else{b.c.push(col.rgb.r,col.rgb.g,col.rgb.b);b.r.push(col[1],col[2],col[3]||0);}}
    for(const i of I)b.i.push(i+o);return this;}
  // 方塊；c＝倒角（0 為直角）
  box(w,h,d,col,x=0,y=0,z=0,c=0,k='o'){const H=[w/2,h/2,d/2],P=[],N=[],I=[],id=(a,s,u,v)=>a*8+(s>0?4:0)+(u>0?2:0)+(v>0?1:0),O=[x,y,z];
    c=Math.min(c,...H.map(q=>q*.9));
    for(let a=0;a<3;a++)for(const s of[-1,1])for(const u of[-1,1])for(const v of[-1,1]){const q=[0,0,0],n=[0,0,0],b=(a+1)%3,e=(a+2)%3;q[a]=s*H[a];q[b]=u*(H[b]-c);q[e]=v*(H[e]-c);n[a]=s;P.push(q[0]+x,q[1]+y,q[2]+z);N.push(...n);}
    const tri=(i,j,l)=>{const f=n=>[P[n*3]-O[0],P[n*3+1]-O[1],P[n*3+2]-O[2]],A=f(i),B=f(j),D=f(l),e1=B.map((q,t)=>q-A[t]),e2=D.map((q,t)=>q-A[t]);
      const cr=[e1[1]*e2[2]-e1[2]*e2[1],e1[2]*e2[0]-e1[0]*e2[2],e1[0]*e2[1]-e1[1]*e2[0]];cr[0]*(A[0]+B[0]+D[0])+cr[1]*(A[1]+B[1]+D[1])+cr[2]*(A[2]+B[2]+D[2])>0?I.push(i,j,l):I.push(i,l,j);};
    const quad=(a,b,d,e)=>{tri(a,b,d);tri(b,e,d);};
    for(let a=0;a<3;a++)for(const s of[-1,1])quad(id(a,s,-1,-1),id(a,s,1,-1),id(a,s,-1,1),id(a,s,1,1));
    if(c>0){for(let a=0;a<3;a++){const b=(a+1)%3;for(const s of[-1,1])for(const t of[-1,1])   // 面 a(s) 與面 b(t) 的共邊沿第三軸
        quad(id(a,s,t,-1),id(a,s,t,1),id(b,t,-1,s),id(b,t,1,s));}
      for(const x1 of[-1,1])for(const y1 of[-1,1])for(const z1 of[-1,1])tri(id(0,x1,y1,z1),id(1,y1,z1,x1),id(2,z1,x1,y1));}
    return this.raw(k,P,N,I,col);}
  // 迴轉體：prof=[[r,y]…]（由下往上，外側朝外）；ax 軸向；smooth 平滑法線
  lathe(prof,col,x=0,y=0,z=0,ax='y',seg=16,k='o',smooth=false){const P=[],N=[],I=[];
    const sn=[];for(let j=0;j<prof.length-1;j++){const dr=prof[j+1][0]-prof[j][0],dy=prof[j+1][1]-prof[j][1],l=Math.hypot(dr,dy)||1;sn.push([dy/l,-dr/l]);}
    for(let j=0;j<prof.length-1;j++){const n0=smooth&&j?[(sn[j][0]+sn[j-1][0])/2,(sn[j][1]+sn[j-1][1])/2]:sn[j],n1=smooth&&j<sn.length-1?[(sn[j][0]+sn[j+1][0])/2,(sn[j][1]+sn[j+1][1])/2]:sn[j],o=P.length/3;
      for(let s=0;s<=seg;s++){const a=s/seg*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);[[prof[j],n0],[prof[j+1],n1]].forEach(([p,n])=>{P.push(p[0]*ca,p[1],p[0]*sa);N.push(n[0]*ca,n[1],n[0]*sa);});}
      for(let s=0;s<seg;s++){const a=o+s*2;if(prof[j][0]>1e-6)I.push(a,a+1,a+2);if(prof[j+1][0]>1e-6)I.push(a+1,a+3,a+2);}}
    return this.at(x,y,z,()=>this.raw(k,P,N,I,col),ax==='z'?Math.PI/2:0,0,ax==='x'?-Math.PI/2:0);}
  // 圓柱（中心在 x,y,z）
  cyl(r,len,col,x=0,y=0,z=0,ax='y',seg=16,k='o'){return this.lathe([[0,-len/2],[r,-len/2],[r,len/2],[0,len/2]],col,x,y,z,ax,seg,k);}
  // 圓管沿折線，轉角以 bend 半徑彎曲；pts=[[x,y,z]…]
  tube(pts,r,col,bend=0,seg=14,k='o',cap=true){const Q=pts.map(p=>V(...p)),S=[Q[0]];
    for(let i=1;i<Q.length-1;i++){const a=Q[i].clone().sub(Q[i-1]),b=Q[i+1].clone().sub(Q[i]),la=a.length(),lb=b.length();a.divideScalar(la);b.divideScalar(lb);const th=Math.acos(Math.max(-1,Math.min(1,a.dot(b))));
      if(th<.02||!bend){S.push(Q[i]);continue;}let d=Math.min(bend*Math.tan(th/2),la*.49,lb*.49);const p0=Q[i].clone().addScaledVector(a,-d),p1=Q[i].clone().addScaledVector(b,d),n=Math.max(3,Math.ceil(th/.26));
      const R=d/Math.tan(th/2),ce=p0.clone().addScaledVector(b.clone().addScaledVector(a,-a.dot(b)).normalize(),R),ra=p0.clone().sub(ce),axs=a.clone().cross(b).normalize();
      for(let j=0;j<=n;j++)S.push(ce.clone().add(ra.clone().applyAxisAngle(axs,th*j/n)));}
    S.push(Q[Q.length-1]);
    const P=[],N=[],I=[],T=S.map((p,i)=>S[Math.min(i+1,S.length-1)].clone().sub(S[Math.max(i-1,0)]).normalize());
    let u=Math.abs(T[0].y)<.9?V(0,1,0):V(1,0,0);u.addScaledVector(T[0],-u.dot(T[0])).normalize();
    S.forEach((p,i)=>{if(i)u.addScaledVector(T[i],-u.dot(T[i])).normalize();const w=T[i].clone().cross(u);
      for(let s=0;s<=seg;s++){const a=s/seg*Math.PI*2,c=Math.cos(a),q=Math.sin(a),n=[u.x*c+w.x*q,u.y*c+w.y*q,u.z*c+w.z*q];P.push(p.x+n[0]*r,p.y+n[1]*r,p.z+n[2]*r);N.push(...n);}
      if(i)for(let s=0;s<seg;s++){const b=i*(seg+1)+s,a=b-seg-1;I.push(a,a+1,b,b,a+1,b+1);}});
    if(cap)[[0,-1],[S.length-1,1]].forEach(([i,s])=>{const o=P.length/3,n=T[i].clone().multiplyScalar(s);P.push(S[i].x,S[i].y,S[i].z);N.push(n.x,n.y,n.z);
      for(let j=0;j<=seg;j++){const q=(i*(seg+1)+j)*3;P.push(P[q],P[q+1],P[q+2]);N.push(n.x,n.y,n.z);if(j)s>0?I.push(o,o+j,o+j+1):I.push(o,o+j+1,o+j);}});
    return this.raw(k,P,N,I,col);}
  // 朝 +z 的平面
  quad(w,h,col,x,y,z,k='o'){return this.raw(k,[x-w/2,y-h/2,z,x+w/2,y-h/2,z,x+w/2,y+h/2,z,x-w/2,y+h/2,z],[0,0,1,0,0,1,0,0,1,0,0,1],[0,1,2,0,2,3],col);}
  // 折板：斷面 [[x,z]…] 沿 y 由 y0 到 y1，正面朝 +z
  fold(pr,y0,y1,col,k='s'){const P=[],N=[],I=[];for(let i=0;i<pr.length-1;i++){const[a,b]=pr[i],[c,d]=pr[i+1],l=Math.hypot(c-a,d-b)||1,n=[-(d-b)/l,0,(c-a)/l],o=P.length/3;P.push(a,y0,b,c,y0,d,c,y1,d,a,y1,b);for(let j=0;j<4;j++)N.push(...n);I.push(o,o+1,o+2,o,o+2,o+3);}
    return this.raw(k,P,N,I,col);}
  // 貼紙：朝 +z；高度依圖集比例
  label(name,w,x,y,z,k='l'){const c=cells[name],h=w/c.a;return this.raw(k,[x-w/2,y-h/2,z,x+w/2,y-h/2,z,x+w/2,y+h/2,z,x-w/2,y+h/2,z],[0,0,1,0,0,1,0,0,1,0,0,1],[0,1,2,0,2,3],null,[c.u0,c.v0,c.u1,c.v0,c.u1,c.v1,c.u0,c.v1]);}
  // 貼在水平管（軸向 x）正面的弧形標籤；flip＝箭頭朝 -x
  wrap(name,len,r,x,y,z){const c=cells[name],h=len/c.a,an=h/r,P=[],N=[],T=[],I=[],n=6;
    for(let j=0;j<=n;j++){const a=(j/n-.5)*an+.25,cy=Math.sin(a),cz=Math.cos(a);[0,1].forEach(s=>{P.push(x+(s-.5)*len,y+cy*r*1.012,z+cz*r*1.012);N.push(0,cy,cz);T.push(s?c.u1:c.u0,c.v0+(c.v1-c.v0)*j/n);});if(j){const b=j*2;I.push(b-2,b-1,b,b-1,b+1,b);}}
    return this.raw('l',P,N,I,null,T);}
  // ---- 常用零件 ----
  // 法蘭對：軸向 ax，含螺栓（螺栓放小細節層）
  flange(r,x,y,z,ax='x',col=C.galv){const R=r*1.52,t=.024;this.at(x,y,z,()=>{
      this.lathe([[r,-t-.05],[r*1.12,-t-.01],[r*1.12,-t],[R,-t],[R,-.003],[r*1.2,-.003],[r*1.2,.003],[R,.003],[R,t],[r*1.12,t],[r*1.12,t+.01],[r,t+.05]],col,0,0,0,'y',20);
      const n=r>.09?12:8;for(let i=0;i<n;i++){const a=(i+.5)/n*Math.PI*2;this.cyl(.011,t*2+.034,C.bolt,Math.cos(a)*r*1.34,0,Math.sin(a)*r*1.34,'y',6,'u');}
    },ax==='z'?Math.PI/2:0,0,ax==='x'?-Math.PI/2:0);return this;}
  blind(r,x,y,z,ax,s=1){this.flange(r,x,y,z,ax);return this.cyl(r*1.5,.02,C.galv,x+(ax==='x'?s*.022:0),y+(ax==='y'?s*.022:0),z+(ax==='z'?s*.022:0),ax,20);}
  // 溝槽式接頭
  coupling(r,x,y,z,ax='x',col=C.steelD){this.lathe([[r,-.034],[r*1.17,-.034],[r*1.17,-.02],[r*1.24,-.014],[r*1.24,.014],[r*1.17,.02],[r*1.17,.034],[r,.034]],col,x,y,z,ax,16);
    const o=[[0,r*1.28,0],[0,-r*1.28,0]];o.forEach(q=>this.box(.05,.045,.05,col,x+q[0],y+(ax==='y'?0:q[1]),z+(ax==='y'?(q[1]):0),.008));return this;}
  // 伸縮接頭（波紋）
  bellows(r,len,x,y,z,ax='x',col=C.flex){const p=[[r,-len/2]],n=Math.max(4,Math.round(len/.045));for(let i=0;i<n;i++){const a=-len/2+(i+.15)/n*len;p.push([r*1.04,a],[r*1.2,a+len/n*.25],[r*1.2,a+len/n*.45],[r*1.04,a+len/n*.7]);}p.push([r,len/2]);return this.lathe(p,col,x,y,z,ax,18,'o',true);}
  // 蝶閥（對夾式）＋蝸輪手輪；手輪朝 dir（單位向量，垂直管軸）
  valve(r,x,y,z,ax='x',ry=0,wheel=true){this.at(x,y,z,()=>{this.flange(r,-.05,0,0,'x');this.flange(r,.05,0,0,'x');this.cyl(r*1.36,.05,C.motor,0,0,0,'x',20);
      this.cyl(.022,r+.1,C.stain,0,(r+.1)/2+r*.6,0,'y',10);this.box(.09,.07,.09,C.motor,0,r*1.6+.09,0,.012);
      if(wheel){this.cyl(.012,.1,C.stain,0,r*1.6+.09,.09,'z',8);this.at(0,r*1.6+.09,.14,()=>{this.ring(.075,.008,C.redP,0,0,0);[0,1,2].forEach(i=>this.at(0,0,0,()=>this.box(.15,.01,.008,C.redP),0,0,i*Math.PI/3));});}
    },0,ax==='z'?Math.PI/2:0,ax==='y'?Math.PI/2:0);return ry?this:this;}
  // 圓環（法線 +z）
  ring(R,r,col,x=0,y=0,z=0,seg=24,s2=5,k='o'){const P=[],N=[],I=[];for(let i=0;i<=seg;i++){const a=i/seg*Math.PI*2,c=Math.cos(a),s=Math.sin(a);for(let j=0;j<=s2;j++){const b=j/s2*Math.PI*2,q=Math.cos(b),w=Math.sin(b);P.push(x+(R+r*q)*c,y+(R+r*q)*s,z+r*w);N.push(q*c,q*s,w);if(i&&j){const A=i*(s2+1)+j,B=A-s2-1;I.push(B-1,A-1,B,A-1,A,B);}}}
    return this.raw(k,P,N,I,col);}
  // 壓力錶（朝 +z），由下方短管接出
  gauge(x,y,z,h=.1){this.cyl(.007,h,C.brass,x,y+h/2,z,'y',8,'u');this.cyl(.034,.024,C.dark,x,y+h+.034,z,'z',16,'u');this.cyl(.029,.002,C.white,x,y+h+.034,z+.0135,'z',16,'u');this.at(x,y+h+.034,z+.016,()=>this.box(.026,.004,.002,C.redP,.008,0,0,0,'u'),0,0,.7);return this;}
  // U 型管夾：管軸沿 x，兩腳往下伸到 y-leg
  ubolt(r,x,y,z,leg,col=C.stain,t=.006){const q=r+t,p=[[x,y-leg,z-q]];for(let i=0;i<=8;i++){const a=Math.PI*i/8;p.push([x,y+q*Math.sin(a),z-q*Math.cos(a)]);}p.push([x,y-leg,z+q]);return this.tube(p,t,col,0,6);}
  // 網線束／電纜
  cable(pts,r,col,k='o'){return this.tube(pts,r,col,r*5,6,k,false);}
}
// ---------- 建立一種零件（幾何快取，多台共用） ----------
const cache={};
function make(key,fn){
  if(!cache[key]){const b=new Kit();fn(b);cache[key]=Object.keys(b.g).map(k=>{const d=b.g[k],g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(d.p,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(d.n,3));
    if(d.t.length)g.setAttribute('uv',new THREE.Float32BufferAttribute(d.t,2));else{g.setAttribute('color',new THREE.Float32BufferAttribute(d.c,3));g.setAttribute('mre',new THREE.Float32BufferAttribute(d.r,3));}
    g.setIndex(d.i);g.computeBoundingSphere();return {k,g};});}
  const G=new THREE.Group();G.name='fine:'+key;
  cache[key].forEach(({k,g})=>{const m=new THREE.Mesh(g,mats[k]);m.userData.fine=k;m.receiveShadow=k!=='glass';m.castShadow=k==='o'||k==='s'||k==='fin';
    if(k==='u'||k==='l')m.layers.set(2);m.matrixAutoUpdate=false;G.add(m);});
  return G;}
const geoOf=key=>cache[key];
return {Kit,C,make,mats,V,geoOf,uber,defs:{}};
})();
