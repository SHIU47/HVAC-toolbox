// 161/35 kV 變電站模型：每件設備是獨立的「吊件」（Pieces），平時顯示完成位置，部署動畫逐件吊裝（js/campus_sub.js）
// ⚠ 文件只寫 35 kV MV 進線；161 kV 電壓、主變台數與容量、接線、設備型式與尺寸都是本頁假設，僅示意
// 座標：相對變電站中心（世界 z＝cz）；北為 -z。由北往南：鐵塔 → 門型架 → 線路間隔 → 匯流排 → 主變間隔 → 主變 → 搬運道路 → 35 kV 預製艙
// 相依：DSX.fine（kit.js、vehicles.js、machines.js、rigging.js）、DSX.site（bake、Strip、chunks、fence）
(()=>{
const F=DSX.fine,{C}=F,PI=Math.PI,{both,prism,rail,ladder,grille}=F.mk;
const PHS=2.75,PH=[-PHS,0,PHS];                                             // 相間距：ANSI C37.32 表 5，169 kV／BIL 750 kV 匯流排與垂直開斷式建議 2.74 m（金屬間最小 1.83 m）
const ZT=-12,ZBUS=-30,ZG=-46,ZN=-50,ZTW=-84,ZR=-4.6,TH=34;                 // 主變、母線、門型架、北圍籬、鐵塔、搬運道路中心；塔高
const TWA=[[.68,4.6],[.8,5.4],[.92,4.4]];                                    // 塔臂：高度比例、臂長
const PAD=.5;                                                                // 主變基礎軌面高
// ---------- 小零件 ----------
const insul=(b,x,y,z,h,col=C.porc,r=.15)=>{const n=Math.max(4,Math.round(h/.13)),p=[];for(let i=0;i<n;i++){const q=h*i/n,s=h/n,R=i%2?r*.86:r;p.push([r*.5,q],[r*.5,q+s*.4],[R,q+s*.5],[R*.94,q+s*.62],[r*.52,q+s*.95]);}p.push([r*.5,h]);b.lathe(p,col,x,y,z,'y',12);b.cyl(r*.8,.09,C.galv,x,y+h,z,'y',12);b.cyl(r*.9,.1,C.galv,x,y,z,'y',12);};
const term=(b,x,y,z)=>{b.box(.16,.05,.12,C.alu,x,y,z);both(s=>b.cyl(.015,.09,C.chrome,x+s*.05,y+.01,z,'y',6));};
// 鋼管柱支架：底板、錨栓、加勁板、接地線
const post=(b,x,z,y0,y1,r=.13)=>{b.box(.5,.03,.5,C.galv,x,y0+.02,z);both(s=>both(q=>b.cyl(.018,.12,C.chrome,x+s*.19,y0+.08,z+q*.19,'y',6)));b.cyl(r,y1-y0,C.galv,x,(y0+y1)/2,z,'y',14);both(s=>{prism(b,[[x+s*r-(s<0?.12:0),y0+.03],[x+s*r+(s>0?.12:0),y0+.03],[x+s*r,y0+.22]],z-.01,z+.01,C.galv);b.box(.012,.2,.1,C.galv,x,y0+.13,z+s*(r+.05));});b.box(.44,.03,.44,C.galv,x,y1,z);b.box(.03,y1-y0,.006,C.copper,x+r*.7,(y0+y1)/2,z+r*.75);};
const FT=.3;                                                                 // 設備基礎頂面高
const V={
 arrester(b){post(b,0,0,FT,2.6);insul(b,0,2.66,0,.98,C.poly);insul(b,0,3.72,0,.93,C.poly);b.at(0,4.42,0,()=>b.ring(.36,.028,C.alu,0,0,0,22,6),PI/2);[0,1,2].forEach(i=>b.at(0,0,0,()=>b.box(.36,.02,.02,C.alu,.19,4.52,0),0,i*2.094,0));term(b,0,4.74,0);b.box(.14,.22,.12,C.ral,.2,1.5,0,.01);b.cyl(.05,.02,C.screen,.2,1.53,.065,'z',12);b.tube([[.1,2.62,.12],[.18,2.3,.1],[.2,1.62,.02]],.014,C.copper,.05,5);},
 // 落地罐式 SF₆ 斷路器（單相）：水平罐、兩支斜套管、套管式比流器、操作機構箱
 breaker(b){[-.75,.75].forEach(z=>post(b,0,z,FT,1.45,.1));b.box(.24,.18,1.9,C.galv,0,1.5,0);b.cyl(.36,1.9,C.ral,0,2.0,0,'z',26);both(s=>{b.cyl(.42,.07,C.gray,0,2.0,s*.95,'z',26);for(let i=0;i<10;i++)b.cyl(.02,.1,C.chrome,Math.cos(i*PI/5)*.385,2+Math.sin(i*PI/5)*.385,s*.95,'z',6);
   b.at(0,2.25,s*.55,()=>{b.cyl(.21,.34,C.ral,0,.1,0,'y',20);b.cyl(.29,.2,C.gray,0,.32,0,'y',20);insul(b,0,.44,0,1.98,C.porc,.17);b.cyl(.07,.2,C.alu,0,2.52,0,'y',10);},s*.33);term(b,0,4.7,s*1.4);b.cyl(.05,.5,C.galv,0,1.72,s*.75,'y',8);});
   b.box(.55,1.15,.5,C.ral,.62,1.35,0,.03);b.box(.02,.95,.4,C.white,.9,1.35,0);b.cyl(.05,.02,C.screen,.91,1.65,0,'x',10);b.box(.03,.12,.03,C.dark,.92,1.3,.15);b.tube([[.62,.78,0],[.62,.4,0]],.04,C.dark,0,7);b.box(.14,.14,.06,C.redP,.38,2.0,.3);},
 // 垂直開斷式隔離開關（單相）：兩支支持礙子、導電臂、接地開關、操作機構
 disc(b){[-1.1,1.1].forEach(z=>{post(b,0,z,FT,2.45);insul(b,0,2.72,z,1.95);});b.box(.26,.2,2.7,C.galv,0,2.56,0);b.box(.2,.12,.34,C.alu,0,4.76,1.1);b.cyl(.09,.24,C.alu,0,4.85,1.1,'x',12);b.cyl(.045,2.15,C.alu,0,4.87,.02,'z',10);both(s=>b.box(.02,.2,.26,C.copper,s*.06,4.86,-1.1));b.box(.24,.1,.24,C.alu,0,4.74,-1.1);b.tube([[0,4.9,-1.2],[0,5.2,-1.35],[0,5.4,-1.3]],.014,C.alu,.1,5);term(b,0,4.87,-1.32);term(b,0,4.87,1.32);
   b.cyl(.03,2.1,C.steelD,.24,1.55,1.1,'y',8);b.box(.4,.55,.32,C.ral,.3,1.15,1.1,.02);b.box(.3,.03,.03,C.steelD,.12,2.5,1.1);b.cyl(.022,2.1,C.alu,-.22,2.62,.05,'z',7);},
 busSup(b){both(s=>{post(b,0,s*3.4,FT,4.75,.17);b.tube([[0,4.0,s*3.4],[0,4.72,s*2.6]],.05,C.galv,0,8);});b.box(.26,.26,7.6,C.galv,0,4.86,0);b.box(.3,.02,7.6,C.galv,0,5.0,0);b.box(.3,.02,7.6,C.galv,0,4.72,0);PH.forEach(z=>{insul(b,0,5.02,z,1.72);b.box(.12,.1,.2,C.alu,0,6.84,z);b.ring(.11,.022,C.alu,0,6.9,z,14,5);});},
 busTube(b){b.cyl(.07,1,C.alu,0,0,0,'x',14);},                                // 單位長度，依分段縮放
 busEnd(b){b.lathe([[0,-.13],[.1,-.09],[.13,0],[.1,.09],[0,.13]],C.alu,0,0,0,'y',14,'o',true);},
 gcol(b){F.lattice(b,[0,0,0],[0,12.6,0],1.3,.75,10,C.galv,.055);both(s=>both(q=>{b.box(.34,.03,.34,C.galv,s*.65,.02,q*.65);both(e=>b.cyl(.022,.14,C.chrome,s*.65+e*.12,.09,q*.65+e*.12,'y',6));}));b.box(.9,.05,.9,C.galv,0,12.62,0);b.cyl(.03,2.2,C.galv,0,13.7,0,'y',7);for(let i=0;i<34;i++)b.cyl(.01,.22,C.galv,.62-.27*i/34,.7+i*.35,.66-.27*i/34,'x',5);},
 gbeam(b){F.lattice(b,[-6,0,0],[6,0,0],.85,.85,12,C.galv,.05);PH.forEach(p=>{b.box(.1,.12,.5,C.galv,p*1.25,-.35,.4);b.at(p*1.25,-.38,.62,()=>{insul(b,0,0,0,1.55,C.poly,.11);b.cyl(.02,.2,C.steelD,0,-.08,0,'y',6);b.at(0,1.5,0,()=>b.ring(.2,.018,C.alu,0,0,0,16,5),PI/2);},PI/2*1.05);});},
 mast(b){b.box(.6,.03,.6,C.galv,0,.02,0);b.lathe([[.2,0],[.15,7],[.16,7],[.11,14],[.12,14],[.05,20],[.012,22]],C.galv,0,0,0,'y',14);both(s=>both(q=>b.cyl(.022,.14,C.chrome,s*.23,.09,q*.23,'y',6)));b.box(.03,2.6,.008,C.copper,.17,1.3,.1);},
 // 預鑄混凝土防火牆片（寬 3.45 × 高 6 m，約 10 t）：肋、吊點、企口
 wallp(b){b.box(3.43,6,.2,C.conc,0,3,0,.02);both(s=>{b.box(.28,6,.34,C.conc,s*1.55,3,0,.02);[.6,3,5.4].forEach(y=>b.box(2.8,.12,.26,C.conc,0,y,0,.01));});b.box(3.43,.16,.42,C.conc,0,6.06,0,.02);[-.9,.9].forEach(x=>b.box(.16,.05,.1,C.steelD,x,6.16,0));for(let i=1;i<5;i++)b.box(2.8,.012,.206,C.dark,0,i*1.2,0);},
 // 鋼構預製開關艙（一節 8.8 × 3.7 × 3.3 m）：外側朝 +z
 emod(b){const L=8.8,D=3.7;b.box(L,.26,D,C.steelD,0,.13,0);for(let i=0;i<5;i++)b.box(.12,.2,D+.02,C.dark,-L/2+.5+i*1.95,.13,0);both(s=>both(q=>b.box(.18,.24,.18,C.yellow,s*(L/2-.2),.13,q*(D/2+.02))));b.box(L-.02,2.9,D-.1,C.ral,0,1.71,0);
   const z=D/2-.05;for(let i=0;i<40;i++)b.box(.1,2.8,.05,C.white,-L/2+.16+i*.217,1.72,z+.01);b.box(L,.3,.09,C.blue2,0,.42,z+.02);both(s=>both(q=>b.box(.14,2.95,.14,C.steelD,s*(L/2-.07),1.7,q*(D/2-.07))));b.box(L,.1,D,C.steelD,0,3.2,0,.02);b.box(L,.06,.1,C.dark,0,3.12,z+.08);
   b.box(1.7,2.3,.07,C.steelD,-2.6,1.5,z+.05);b.box(.015,2.2,.02,C.black,-2.6,1.5,z+.09);both(s=>{b.box(.03,.26,.05,C.chrome,-2.6+s*.12,1.45,z+.1);b.box(.4,.3,.012,C.glassV,-2.6+s*.42,2.2,z+.09);[.7,2.2].forEach(y=>b.cyl(.025,.16,C.chrome,-2.6+s*.86,y,z+.08,'y',6));});b.box(.34,.34,.012,C.yellow,-1.4,1.9,z+.045);b.box(1.8,.05,.5,C.dark,-2.6,2.78,z+.25);b.box(.4,.09,.14,C.lampW,-2.6,2.68,z+.1);
   [.7,2.7].forEach(x=>{b.box(1.3,.62,.05,C.dark,x,2.35,z+.04);for(let i=0;i<6;i++)b.box(1.2,.02,.06,C.steelD,x,2.1+i*.1,z+.06);});b.box(1.0,.9,.18,C.gray,1.7,1.0,z+.1,.02);b.box(.9,.02,.2,C.dark,1.7,1.0,z+.1);b.tube([[3.9,3.1,z+.09],[3.9,.35,z+.09]],.035,C.ral,0,8);},
 estep(b){b.box(2.0,.05,1.1,C.galv,0,.42,.55);for(let i=0;i<2;i++)b.box(1.4,.04,.28,C.galv,0,.28-i*.14,1.25+i*.28);rail(b,[[-.98,.44,.05],[-.98,.44,1.05]],1.0,C.yellow);rail(b,[[.98,.44,.05],[.98,.44,1.05]],1.0,C.yellow);both(s=>b.box(.06,.42,.06,C.galv,s*.9,.21,1.0));},
 acu(b){b.box(2.3,.12,1.5,C.steelD,0,.06,0);b.box(2.2,1.0,1.4,C.ral,0,.64,0,.03);[-.55,.55].forEach(x=>{b.cyl(.42,.06,C.dark,x,1.16,0,'y',22);[.14,.26,.38].forEach(r=>b.at(x,1.2,0,()=>b.ring(r,.008,C.chrome,0,0,0,20,4),PI/2));[0,1,2,3].forEach(k=>b.at(x,1.17,0,()=>b.box(.36,.012,.1,C.steelD,.2,0,0),0,k*PI/2,0));});both(s=>grille(b,0,.62,s*.705,2.0,.7,12,'z'));b.box(.5,.3,1.0,C.ral,1.3,.35,0);},
 duct(b){b.box(2.6,.5,.6,C.ral,0,4.3,1.05,.03);PH.forEach(x=>b.cyl(.14,.3,C.dark,x*.74*.6,4.0,1.0,'y',14));b.box(1.5,.5,8.9,C.ral,0,4.3,5.55,.03);for(let i=0;i<8;i++)b.box(1.58,.56,.05,C.galv,0,4.3,1.8+i*1.15);b.box(1.5,1.6,.5,C.ral,0,3.7,10.2,.03);[4,7.5].forEach(z=>both(s=>{b.box(.12,4,.12,C.galv,s*.66,2.05,z);b.box(.3,.03,.3,C.galv,s*.66,.06,z);}));[4,7.5].forEach(z=>b.box(1.5,.1,.12,C.galv,0,4.02,z));},
};
// 鐵塔：每座分 6 節塔身＋3 組塔臂，逐節吊裝；原點＝該節底部中心
const TS=[0,.155,.31,.465,.62,.81,1],tw=t=>t<.62?6.4+(1.9-6.4)*t/.62:1.9+(1.1-1.9)*(t-.62)/.38;
for(let k=0;k<6;k++)V['tw'+k]=b=>{const a=TS[k],c=TS[k+1],h=(c-a)*TH;F.lattice(b,[0,0,0],[0,h,0],tw(a),tw(c),k<2?1:k<4?2:3,C.galv,k<4?.1:.075);both(s=>both(q=>{b.box(.26,.5,.26,C.galv,s*tw(a)/2,.1,q*tw(a)/2);if(!k)b.box(1.3,.5,1.3,C.conc,s*tw(0)/2,.05,q*tw(0)/2);}));};
TWA.forEach(([t,l],i)=>{V['ta'+i]=b=>both(s=>{F.lattice(b,[0,0,0],[s*l,0,0],1.1,.15,5,C.galv,.045);b.tube([[0,1.6,0],[s*l,.05,0]],.03,C.galv,0,6);b.at(s*l,-2.1,0,()=>insul(b,0,0,0,2.0,C.poly,.13));b.cyl(.05,.3,C.steelD,s*l,-2.15,0,'x',7);});});
// ---------- 主變壓器 ----------
// 本體洩油充氮運輸，套管、散熱器、油枕拆下另運；原點地面中心，高壓側 -z
// 重量級距：115 kV 100 MVA 實例，不含油運輸重 74.5 t、總重 126.7 t
const D=F.vehicle;
D.transformer=b=>{b.box(6.2,.28,2.3,C.steelD,0,.14,0,.03);both(s=>b.box(6.3,.16,.3,C.dark,0,.02,s*.95));b.box(5.4,2.85,2.5,C.gray,0,1.72,0,.06);b.box(5.66,.06,2.76,C.steelD,0,3.13,0);b.box(5.6,.1,2.7,C.gray,0,3.22,0,.02);for(let i=0;i<28;i++)both(s=>b.cyl(.022,.2,C.chrome,-2.7+i*.2,3.18,s*1.33,'y',6));
  for(let i=0;i<9;i++)both(s=>{b.box(.1,2.6,.15,C.gray,-2.5+i*.625,1.72,s*1.31);b.box(.18,.02,.17,C.steelD,-2.5+i*.625,3.02,s*1.31);});both(s=>{[1.0,2.3].forEach(y=>b.box(5.5,.1,.1,C.gray,0,y,s*1.29));[.62,2.86].forEach(y=>[-.7,.7].forEach(z=>{b.cyl(.13,.16,C.gray,s*2.76,y,z,'x',16);b.cyl(.17,.03,C.steelD,s*2.85,y,z,'x',16);}));
    both(q=>{b.box(.5,.26,.5,C.steelD,s*2.45,.62,q*1.45,.03);b.box(.34,.34,.1,C.steelD,s*2.2,2.75,q*1.34);b.cyl(.1,.12,C.black,s*2.2,2.75,q*1.36,'z',14);});});
  PH.forEach(x=>{b.cyl(.34,.26,C.gray,x*.74,3.38,-.75,'y',20);b.cyl(.4,.04,C.steelD,x*.74,3.51,-.75,'y',20);for(let i=0;i<10;i++)b.cyl(.018,.07,C.chrome,x*.74+Math.cos(i*PI/5)*.365,3.54,-.75+Math.sin(i*PI/5)*.365,'y',5);b.cyl(.2,.12,C.gray,x*.44,3.3,1.0,'y',16);});b.cyl(.3,.08,C.steelD,-1.3,3.3,.45,'y',20);b.box(.02,.5,.7,C.white,2.712,1.9,-.4);b.box(.4,.3,.02,C.chrome,.9,1.9,1.4);[-1.6,1.8].forEach(x=>{b.cyl(.07,.24,C.steelD,x,.5,1.36,'z',12);b.ring(.12,.014,C.redP,x,.5,1.5,14,5);});};
D.txRad=b=>{for(let i=0;i<12;i++){b.box(.86,2.1,.028,C.gray,.42,0,-1.24+i*.226,.01);b.box(.7,2.0,.045,C.ral,.42,0,-1.24+i*.226,.01);}[-1.08,1.08].forEach(y=>{b.cyl(.09,2.76,C.gray,.1,y,0,'z',14);[-.7,.7].forEach(z=>{b.cyl(.075,.26,C.gray,-.1,y,z,'x',12);b.cyl(.14,.03,C.steelD,-.2,y,z,'x',14);b.box(.05,.2,.05,C.redP,-.06,y+.14,z);});});b.box(.1,.08,2.7,C.steelD,.86,-1.0,0);b.box(.1,.08,2.7,C.steelD,.86,1.0,0);
  [-.72,.72].forEach(z=>{b.at(1.0,0,z,()=>{b.lathe([[.52,-.1],[.6,-.12],[.6,.1],[.55,.1]],C.steelD,0,0,0,'x',26,'o',true);[.16,.3,.44,.58].forEach(r=>b.at(.12,0,0,()=>b.ring(r,.008,C.chrome,0,0,0,24,4),0,PI/2,0));for(let k=0;k<4;k++)b.at(.12,0,0,()=>b.box(.01,1.16,.012,C.chrome),k*PI/4,0,0);b.cyl(.1,.2,C.dark,-.02,0,0,'x',12);for(let k=0;k<6;k++)b.at(.02,0,0,()=>b.box(.03,.4,.16,C.dark,0,.28,0),k*PI/3,.0,0);});});};
D.txCons=b=>{b.lathe([[0,-1.95],[.36,-1.9],[.47,-1.72],[.47,1.72],[.36,1.9],[0,1.95]],C.gray,0,.95,0,'x',28);both(s=>{b.cyl(.49,.05,C.steelD,s*1.7,.95,0,'x',28);b.box(.12,.72,.5,C.steelD,s*1.25,.34,0);b.box(.26,.04,.7,C.steelD,s*1.25,.02,0);});b.cyl(.17,.05,C.white,1.98,1.0,0,'x',20);b.box(.02,.02,.14,C.redP,2.01,1.0,.03);b.tube([[-.9,.55,0],[-.9,.3,-.1],[-.9,.05,-.35]],.05,C.gray,.15,9);b.box(.26,.22,.22,C.crRed,-.9,.24,-.16,.02);b.tube([[1.6,.6,.3],[1.6,-.6,.95],[1.6,-1.7,.95]],.025,C.gray,.1,7);b.cyl(.09,.36,C.glassV,1.6,-1.85,.95,'y',14);b.cyl(.06,.25,C.redP,.7,1.5,0,'y',10);};
D.txBush=b=>{b.lathe([[.3,0],[.3,.05],[.2,.06],[.2,.34],[.24,.36]],C.gray,0,0,0,'y',20);insul(b,0,.36,0,1.86,C.porc,.18);b.lathe([[.15,2.24],[.16,2.42],[.1,2.52],[.03,2.54],[.03,2.72],[0,2.72]],C.alu,0,0,0,'y',16);b.box(.012,.12,.07,C.glassV,.16,2.34,0);b.cyl(.03,.05,C.brass,.21,.2,0,'x',8);};
D.txMisc=b=>{b.box(.95,1.7,.45,C.ral,-1.75,1.45,1.58,.03);b.box(.7,.5,.03,C.screen,-1.75,1.8,1.81);b.box(.02,1.5,.02,C.black,-1.75,1.4,1.81);b.box(.7,1.1,.4,C.ral,.2,1.2,1.56,.03);PH.forEach(x=>insul(b,x*.44,3.36,1.0,.62,C.porc,.12));ladder(b,2.3,.4,3.3,1.42);rail(b,[[-2.7,3.27,1.25],[-2.7,3.27,-1.25],[2.7,3.27,-1.25],[2.7,3.27,1.25]],.9,C.yellow);[1.0,2.3].forEach(y=>b.box(4.6,.05,.09,C.galv,.4,y+.1,1.42));b.tube([[2.2,3.27,.2],[2.2,3.75,.2],[2.55,3.75,.2]],.11,C.gray,.15,12);b.cyl(.13,.35,C.redP,1.3,3.45,.1,'y',12);b.box(.5,1.4,.5,C.gray,2.96,1.2,0,.04);};
// ---------- 吊件集合：每種一個 InstancedMesh ----------
const q0=new THREE.Quaternion(),e0=new THREE.Euler(),v0=new THREE.Vector3(),s0=new THREE.Vector3(),m0=new THREE.Matrix4();
class Pieces{
  constructor(parent,key,items){this.key=key;this.it=items;F.make('sub-'+key,V[key]);const g=F.geoOf('sub-'+key).find(q=>q.k==='o').g;this.im=new THREE.InstancedMesh(g,F.mats.o,Math.max(1,items.length));this.im.count=items.length;this.im.castShadow=this.im.receiveShadow=true;this.im.frustumCulled=false;this.im.raycast=()=>{};this.im.userData.fine='o';parent.add(this.im);this.reset();}
  set(i,x,y,z,yaw=0,pitch=0,vis=1){const p=this.it[i];q0.setFromEuler(e0.set(0,yaw,pitch,'YZX'));v0.set(x,y,z);const k=vis?1:0;s0.set((p.sx||1)*k,k,k);this.im.setMatrixAt(i,m0.compose(v0,q0,s0));this.im.instanceMatrix.needsUpdate=true;}
  home(i){const p=this.it[i];this.set(i,p.x,p.y||0,p.z,p.yaw||0,0,1);}
  hide(i){const p=this.it[i];this.set(i,p.x,-50,p.z,0,0,0);}
  reset(){this.im.visible=this.it.length>0;this.it.forEach((_,i)=>this.home(i));}
}
// 碎石面：世界座標雜訊，做出粒徑
function gravelMat(color='#56534b'){const m=new THREE.MeshStandardMaterial({color,roughness:1,metalness:0,envMapIntensity:.2});m.onBeforeCompile=s=>{s.vertexShader='varying vec2 vG;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvec4 gw=vec4(position,1.);\n#ifdef USE_INSTANCING\ngw=instanceMatrix*gw;\n#endif\nvG=(modelMatrix*gw).xz;');
  s.fragmentShader='varying vec2 vG;float gh(vec2 p){p=fract(p*vec2(.1031,.1097));p+=dot(p,p.yx+33.3);return fract((p.x+p.y)*p.x);}float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}\n'+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat gf=length(fwidth(vG));diffuseColor.rgb*=1.+(gn(vG*.7)-.5)*.16+(gn(vG*7.)-.5)*.7*(1.-smoothstep(.04,.2,gf))+(gn(vG*17.)-.5)*.8*(1.-smoothstep(.015,.08,gf));');};return m;}
// ---------- 組成 ----------
DSX.substation=(parent,cx,cz,nTx)=>{
  const {bake,Strip,chunks,fence}=DSX.site,root=new THREE.Group();root.position.set(cx,0,cz);parent.add(root);
  const bx=[...Array(nTx)].map((_,i)=>(i-(nTx-1)/2)*16),hw=nTx*8+8,LX=[-8,8],P={},pc={},wx=[...Array(nTx+1)].map((_,i)=>(i-nTx/2)*16);
  const part=(k,fn)=>{const g=bake(fn);root.add(g);P[k]=g;return g;},add=(k,items)=>{pc[k]=new Pieces(root,k,items);};
  const nb=nTx%2?nTx+1:nTx+2,bs=[...Array(nb)].map((_,i)=>-hw+6+i*(hw*2-12)/(nb-1)),MS=[[-hw+3,ZN+4],[hw-3,ZN+4],[-hw+2.5,6],[hw-2.5,6]];
  // 基礎：依南北位置排序（ord 0–1 由北往南），動畫依序開挖、綁筋、澆置
  const fd=[],f=(x,z,l,w,h)=>fd.push({x,z,l,w,h,yaw:0});LX.forEach(x=>[-6,6].forEach(q=>f(x+q,ZG,2,2,.4)));MS.forEach(([x,z])=>f(x,z,1.3,1.3,.4));LX.forEach(x=>PH.forEach(p=>{f(x+p,-40,.9,2.3,FT);f(x+p,-43.6,.9,.9,FT);}));bs.forEach(x=>[-1,1].forEach(s=>f(x,ZBUS-PHS+s*3.4,1,1,FT)));
  bx.forEach(x=>{PH.forEach(p=>{f(x+p,-26.2,.9,3.1,FT);f(x+p,-21.6,.9,2.3,FT);f(x+p,-17.4,.9,.9,FT);});f(x,ZT,9,5.4,.34);});wx.forEach(x=>f(x,ZT,.9,11,.15));
  const items=fd;[[-.4,.9],[3,1.2],[6.4,.9]].forEach(([z,w])=>items.push({x:0,z,l:44.6,w,h:.35,yaw:0}));const zmin=ZG,zmax=6.4;items.forEach(q=>{q.o=(q.z-zmin)/(zmax-zmin);q.ord=q.o;});
  const fnd=new Strip(root,items,'#a9a7a0',-.02,.3);
  part('pad',b=>bx.forEach(x=>{[-1.6,1.6].forEach(q=>{b.box(.35,.5,5,C.conc,x+q,.25,ZT);b.box(.08,.05,5,C.steelD,x+q,.5,ZT);});both(s=>{b.box(.2,.62,5.8,C.conc,x+s*4.6,.31,ZT);b.box(9.4,.62,.2,C.conc,x,.31,ZT+s*2.8);});b.box(.6,.3,.6,C.conc,x+3.6,.4,ZT+2.0);}));
  const oil=new Strip(root,bx.flatMap(x=>[-3.4,0,3.4].map(q=>({x:x+q,z:ZT,yaw:0,l:q?2.6:2.8,w:5.3,ord:0}))),'',.34,.1,{mat:gravelMat('#45433d')});
  // 接地網、搬運道路、碎石面、電纜溝
  const grid=new THREE.Group();root.add(grid);const gi=[];for(let x=-hw+2;x<=hw-1;x+=4)gi.push(...chunks([[x,ZN+2],[x,8]],.12,0,1,6));for(let z=ZN+2;z<=8;z+=4)gi.push(...chunks([[-hw+2,z],[hw-2,z]],.12,.1,1,6));
  const gridS=new Strip(grid,gi,'#c4723c',.05,.05);grid.visible=false;
  const road=new Strip(root,chunks([[hw,ZR-.4],[-hw,ZR-.4]],8.6,0,.95,4),'#7b7b78',-.02,.055);
  const gr=[];for(let z=ZN+2;z<10;z+=4){if(z>-10&&z<0)continue;gr.push(...chunks([[-hw,z],[hw,z]],4,(z-ZN)/64,(z-ZN)/64+.03,8));}
  const gravel=new Strip(root,gr,'',-.02,.045,{mat:gravelMat()});
  const CT=[[[-hw+4,-19.4],[hw-4,-19.4]],[[hw-4.6,-19.4],[hw-4.6,-10]],...LX.map(x=>[[x,-38],[x,-19.8]])],tr=(w,m=1)=>CT.flatMap((q,i)=>chunks(q,w,i*.2,i*.2+.35,m));
  const trB=new Strip(root,tr(.7,3),'#1c1d1f',-.02,.06),trC=new Strip(root,tr(.74),'#b2b0a8',.05,.07);
  // 吊件
  add('wallp',wx.flatMap(x=>[-1,0,1].map(i=>({x,y:.13,z:ZT+i*3.45,yaw:PI/2}))));
  add('gcol',LX.flatMap(x=>[-6,6].map(q=>({x:x+q,y:.38,z:ZG}))));add('gbeam',LX.map(x=>({x,y:12.4,z:ZG})));add('mast',MS.map(([x,z])=>({x,y:.38,z})));
  add('arrester',[...bx.flatMap(x=>PH.map(p=>({x:x+p,z:-17.4}))),...LX.flatMap(x=>PH.map(p=>({x:x+p,z:-43.6})))]);
  add('breaker',[...bx.flatMap(x=>PH.map(p=>({x:x+p,z:-21.6}))),...LX.flatMap(x=>PH.map(p=>({x:x+p,z:-40})))]);
  add('disc',bx.flatMap(x=>PH.map(p=>({x:x+p,z:-26.2}))));add('busSup',bs.map(x=>({x,z:ZBUS-PHS})));
  const bl=(hw*2-10)/4;add('busTube',PH.flatMap((_,j)=>[0,1,2,3].map(i=>({x:-hw+5+bl*(i+.5),y:6.9,z:ZBUS-j*PHS,sx:bl-.02}))));add('busEnd',PH.flatMap((_,j)=>[-1,1].map(s=>({x:s*(hw-4.95),y:6.9,z:ZBUS-j*PHS}))));
  add('emod',[1,0].flatMap(r=>[-17.6,-8.8,0,8.8,17.6].map(x=>({x,y:.33,z:r?1.15:4.85,yaw:r?PI:0}))));add('acu',[-13,-4.4,4.4,13].map(x=>({x,y:3.6,z:2.6})));add('estep',[-17.6,-8.8,0,8.8,17.6].map(x=>({x:x-2.6,z:6.72})));add('duct',bx.map(x=>({x,z:ZT})));
  const TW=[];LX.forEach((x,i)=>{[[x*2.2,ZTW-(i?0:10)],[x*2.6,ZTW-100],[x*3,ZTW-210]].forEach(q=>TW.push(q));});for(let k=0;k<6;k++)add('tw'+k,TW.map(([x,z])=>({x,y:TS[k]*TH,z})));TWA.forEach(([t],k)=>add('ta'+k,TW.map(([x,z])=>({x,y:t*TH,z}))));
  // 主變：本體＋散熱器 ×2、油枕、高壓套管 ×3、附屬箱盤（每件可單獨吊）
  const AC=[['txRad',2.95,1.74,0,0],['txRad',-2.95,1.74,0,PI],['txCons',.3,3.5,.55,0],...PH.map(x=>['txBush',x*.74,3.53,-.75,0]),['txMisc',0,0,0,0]];
  const tx=bx.map(x=>{const m=new THREE.Group();m.add(F.make('veh-transformer',D.transformer));AC.forEach(([k,X,Y,Z,r])=>{const g=F.make('veh-'+k,D[k]);g.position.set(X,Y,Z);g.rotation.y=r;g.userData.home=[X,Y,Z,r];m.add(g);});m.traverse(q=>{if(q.isMesh){q.raycast=()=>{};q.castShadow=true;}});m.position.set(x,PAD,ZT);root.add(m);return m;});
  part('fence',b=>{const g=[[-hw,ZN],[hw,ZN],[hw,-9.2],null,[hw,.4],[hw,8.6],[23,8.6],null,[-23,8.6],[-hw,8.6],[-hw,.4],null,[-hw,-9.2],[-hw,ZN]];for(let i=0;i<g.length-1;i++)if(g[i]&&g[i+1])fence(b,g[i],g[i+1]);b.box(1.6,1.0,.05,C.white,hw-6,1.5,8.7);});
  // 導線（送電時發光；campus.js 的呼吸燈控制 emissive）；頂點順序＝架線順序，動畫用 drawRange 逐段顯示
  const wm=new THREE.MeshStandardMaterial({color:'#aab1b8',roughness:.4,metalness:.5,emissive:'#ffb020',emissiveIntensity:0});
  const wires=bake(b=>{const w=(p,r=.035)=>b.tube(p,r,C.alu,0,6,'o',false),sag=(a,c,s)=>{const L=[];for(let i=0;i<=12;i++){const t=i/12;L.push([a[0]+(c[0]-a[0])*t,a[1]+(c[1]-a[1])*t-s*4*t*(1-t),a[2]+(c[2]-a[2])*t]);}return L;};
    const T=(x,k)=>[[x*2.2,ZTW-(k?0:10)],[x*2.6,ZTW-100],[x*3,ZTW-210],[x*3.4,ZTW-330]],hh=(t,j,n,s)=>[t[n][0]+s*TWA[j][1],TH*TWA[j][0]-2.1,t[n][1]];
    [2,1,0].forEach(n=>LX.forEach((x,k)=>PH.forEach((_,j)=>{const t=T(x,k);[-1,1].forEach(s=>w(sag(hh(t,j,n+1,s),hh(t,j,n,s),3.2),.04));})));
    LX.forEach((x,k)=>PH.forEach((p,j)=>{const t=T(x,k),zb=ZBUS-j*PHS,g=[x+p*1.25,12.03,ZG+2.15];[-1,1].forEach(s=>w(sag(hh(t,j,0,s),[x+p*1.25,12.1,ZG+.2],1.4),.04));w(sag(g,[x+p,4.76,-43.6],.3));w(sag([x+p,4.76,-43.6],[x+p,4.72,-41.4],.06));w([[x+p,4.72,-38.6],[x+p,5.0,zb-.5],[x+p,6.86,zb]]);}));
    bx.forEach(x=>PH.forEach((p,j)=>{const zb=ZBUS-j*PHS;w([[x+p,6.86,zb],[x+p,5.1,zb+.3],[x+p,4.88,-27.5]]);w(sag([x+p,4.88,-24.9],[x+p,4.72,-23],.05));w(sag([x+p,4.72,-20.2],[x+p,4.76,-17.4],.1));w(sag([x+p,4.76,-17.4],[x+p*.74,6.72,ZT-.75],.15));}));},wm);
  wires.children.forEach(m=>{m.castShadow=false;});root.add(wires);P.wires=wires;
  const range=(g,p)=>g.children.forEach(m=>{const n=m.geometry.index.count;m.geometry.setDrawRange(0,p>=1?Infinity:Math.floor(n*Math.max(0,p)/3)*3);});
  const h={root,P,pc,tx,bx,wx,bs,hw,LX,PHS,AC,TW,gridS,grid,fnd,items,oil,road,gravel,trB,trC,wires:wires.children[0],nTx,ZT,ZR,ZG,PAD,cz,range};
  h.reset=()=>{Object.values(pc).forEach(q=>q.reset());[fnd,oil,road,gravel,trB,trC].forEach(s=>s.update(1.5));P.pad.visible=P.fence.visible=wires.visible=true;P.pad.scale.y=1;[P.fence,wires].forEach(g=>range(g,1));grid.visible=false;tx.forEach((m,i)=>{m.visible=true;m.position.set(bx[i],PAD,ZT);m.rotation.y=0;m.children.forEach(c=>{const q=c.userData.home;c.visible=true;if(q){c.position.set(q[0],q[1],q[2]);c.rotation.set(0,q[3],0);}});});};
  return h;
};
DSX.substation.gravelMat=gravelMat;DSX.substation.POS={ZT,ZBUS,ZG,ZN,ZTW,ZR,PHS,PH,TH};
})();
