// 精細外觀（園區用，低面數）：疊在 campus.js 的貨櫃方塊上，74 台共用幾何
// DSX.fine.campus.it / cdu / sst / bus () → Group，原點同各方塊中心；不參與滑鼠點選
// 相依：DSX.fine（kit.js）、DSX.dims
(()=>{
const F=DSX.fine,{C}=F,D=DSX.dims,L=D.L,W=D.W,H=D.H,L2=6.058,H2=2.591,BUS=3.48;
const cube=(b,x,y,z)=>{b.box(.19,.13,.17,C.steelD,x,y,z);};
const shell=(b,l,h)=>{[-1,1].forEach(sz=>{[-1,1].forEach(q=>b.box(l-.3,.12,.07,C.white,0,q*(h/2-.05),sz*(W/2+.005)));[-1,1].forEach(sx=>{b.box(.15,h-.2,.15,C.white,sx*(l/2-.065),0,sz*(W/2-.06));[-1,1].forEach(q=>cube(b,sx*(l/2-.08),q*(h/2-.05),sz*(W/2-.07)));});});
  [-1,1].forEach(sx=>{[-1,1].forEach(q=>b.box(.07,.12,W-.3,C.white,sx*(l/2+.005),q*(h/2-.05),0));for(let z=-.95;z<1;z+=.19)b.box(.03,h-.3,.09,C.white,sx*(l/2+.008),0,z);});};
const door=(b,x,w,h,dir)=>{const z=W/2;b.box(.018,h-.26,.012,C.dark,x,0,z);b.box(.018,h-.26,.012,C.dark,x+w,0,z);[.36,.64].forEach(f=>{b.box(.03,h-.24,.03,C.galv,x+w*f,0,z+.04);b.box(.24,.035,.02,C.galv,x+w*f-dir*.1,-.18,z+.06);});};
const defs={
  it(b){shell(b,L,H);let x=-L/2+.16,k=0;D.FACADE.forEach(([t,w])=>{if(t==='D')door(b,x,w,H,k++%2?-1:1);x+=w;});
    [-1,1].forEach(s=>[1.03,1.9].forEach(q=>[-1,1].forEach(p=>b.box(.34,.09,.02,C.black,p*q,-H/2+.05,s*(W/2+.036)))));},
  // CDU：開放鋼框、V 型盤管、供回水管與泵、20 台風扇（頂蓋板另用原本的發光材質）
  cdu(b){const y0=-H/2,hz=W/2-.07,X0=-L/2+.15,XE=L/2-1.15,bw=(XE-X0)/9;
    [-1,1].forEach(sz=>{[-1,1].forEach(sx=>{b.box(.14,H-.1,.14,C.ral,sx*(L/2-.07),0,sz*hz);[-1,1].forEach(q=>cube(b,sx*(L/2-.08),q*(H/2-.06),sz*hz));});b.box(L-.3,.13,.1,C.ral,0,y0+.07,sz*hz);b.box(L-.3,.5,.06,C.ral,0,H/2-.36,sz*(W/2-.04));for(let k=1;k<=9;k++)b.box(.07,H-.2,.07,C.ral,X0+bw*k,0,sz*hz);});
    [-1,1].forEach(sx=>[-1,1].forEach(q=>b.box(.1,.13,W-.3,C.ral,sx*(L/2-.07),q*(H/2-.08),0)));b.box(L-.2,.03,W-.2,C.steelD,0,y0+.05,0);
    const h=1.4,a=.42;[-1,1].forEach(s=>{b.at((X0+XE)/2,.36,s*.74,()=>{b.box(XE-X0-.1,h,.1,C.steelD);for(let k=0;k<=9;k++)b.box(.05,h,.13,C.galv,-(XE-X0-.1)/2+(XE-X0-.1)*k/9,0,0);},s*a);b.tube([[X0+.1,-.3,s*.48],[XE+.6,-.3,s*.48]],.055,C.copper,0,6);});
    const xs=L/2-.47,xr=XE+.3;b.tube([[xs,-.3,-.4],[xs,-.3,.9],[xs,y0+.3,.9],[1.6,y0+.3,.9]],.11,C.sup,.18,8);b.tube([[4.9,y0+.75,.6],[0,y0+.75,.6],[0,y0+.75,-.5],[0,y0,-.5]],.14,C.sup,.22,8);
    b.tube([[0,y0,-.8],[0,y0+.75,-.8],[1.5,y0+.75,-.8],[2.1,y0+.3,-.8],[4.8,y0+.3,-.8]],.137,C.ret,.2,8);b.tube([[2.6,y0+1.02,-.8],[xr,y0+1.02,-.8],[xr,H/2-.55,-.8],[xr,H/2-.55,.9]],.12,C.ret,.2,8);
    [4.34,3.13,1.92].forEach(x=>{b.cyl(.14,.4,C.motor,x-.42,y0+.3,.6,'x',10);b.cyl(.17,.13,C.pump,x+.1,y0+.3,.6,'z',12);b.cyl(.085,.4,C.sup,x+.1,y0+.52,.6,'y',8);b.bellows(.137,.26,x-.5,y0+.75,.6,'x');});
    [-.3,0,.3].forEach(d=>b.cyl(.12,.44,C.tank,.72+d,y0+1.12,.6,'y',10));[2.8,3.13,3.45].forEach(x=>b.cyl(.105,.4,C.stain,x,y0+.66,-.8,'y',10));b.box(.95,.3,.3,C.ral,-.5,y0+1.1,.92);[2,1,0].forEach(k=>b.box(bw-.25,.55,.18,C.ral,X0+bw*(k+.5),y0+1.6,-(W/2-.16)));
    const p=(XE-X0)/10,R=.5;for(let i=0;i<10;i++)for(const z of[-W/4,W/4])b.at(X0+p*(i+.5),H/2-.06,z,()=>{b.lathe([[R*1.06,0],[R,.12],[R,.22],[R*1.06,.3],[R*1.03,.3],[R*.96,.2],[R*.96,.02]],C.steelD,0,0,0,'y',18,'o',true);
      b.at(0,.3,0,()=>[.35,.65,.98].forEach(q=>b.ring(R*q,.007,C.stain,0,0,0,18,3)),-Math.PI/2);[0,1,2,3].forEach(k=>b.at(0,.29,0,()=>b.box(R*2,.012,.018,C.stain),0,k*Math.PI/4));b.cyl(.085,.12,C.motor,0,.2,0,'y',10);
      for(let k=0;k<5;k++)b.at(0,.12,0,()=>b.box(R*.8,.01,.1,C.base,R*.52,0,0),0,k*Math.PI*.4);});
    b.box(.96,.04,W-.24,C.white,L/2-.65,H/2-.02,0);},
  sst(b){shell(b,L2,H2);[[-2.89,.95],[-1.94,.95],[-.14,.95],[.81,.95]].forEach(([x,w],i)=>door(b,x,w,H2,i%2?-1:1));for(let i=0;i<22;i++)b.box(.7,.03,.03,C.steelD,-.56,-1+i*.09,W/2+.01);
    [-1.2,1].forEach(x=>{b.box(.92,.22,.92,C.ral,x,H2/2+.11,-.2);b.lathe([[.4,.22],[.375,.3],[.4,.36],[.38,.36],[.35,.28]],C.steelD,x,H2/2,-.2,'y',18,'o',true);b.cyl(.35,.01,C.black,x,H2/2+.24,-.2,'y',18);b.at(x,H2/2+.36,-.2,()=>[.14,.26,.38].forEach(r=>b.ring(r,.007,C.stain,0,0,0,18,3)),-Math.PI/2);[0,1].forEach(k=>b.at(x,H2/2+.35,-.2,()=>b.box(.76,.012,.018,C.stain),0,k*Math.PI/2));});},
  bus(b){[-.24,.24].forEach(z=>{b.box(BUS,.15,.3,C.ral,0,.03,z);b.box(BUS,.03,.35,C.white,0,.12,z);[-1.6,-.55,.55,1.6].forEach(x=>b.box(.13,.21,.38,C.steelD,x,.035,z));});},
};
F.campus={};Object.keys(defs).forEach(k=>F.campus[k]=()=>{const g=F.make('campus-'+k,defs[k]);g.children.forEach(m=>{m.raycast=()=>{};m.castShadow=k==='cdu';});return g;});
})();
