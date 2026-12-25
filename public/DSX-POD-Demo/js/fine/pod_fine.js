// 精細外觀：IT 貨櫃外殼、高架地板、地板下配管、線槽、機櫃
// defs[零件 type](d, part) → {key, fn(kit), x?}：座標為 POD 方位、原點在零件位置（門片在樞紐）
// 機櫃內部、閥件、固定件等細節為 ⚠ 示意（文件只有外觀圖）；機櫃數、交換器數依 rack_types.js／文件頁碼
// 相依：DSX.fine（kit.js）、DSX.dims
(()=>{
const {C,defs}=DSX.fine,D=DSX.dims;
const {L,W,H,B,WH}=D,HW=WH/2;
const YG=-HW+WH*.3;                                   // 白／綠分界
// 浪板斷面：外凸 dep，節距 pit
const corr=(w,pit,dep,edge=.06)=>{const n=Math.max(1,Math.round((w-2*edge)/pit)),p=(w-2*edge)/n,a=[[-w/2,0],[-w/2+edge,0]];
  for(let i=0;i<n;i++){const x=-w/2+edge+i*p;a.push([x+p*.12,0],[x+p*.32,dep],[x+p*.68,dep],[x+p*.88,0],[x+p,0]);}a.push([w/2,0]);return a;};
const corrPanel=(b,w,two=true,h=WH)=>{const pr=corr(w,.2,.034),hh=h/2;
  if(two){b.fold(pr,YG,hh-.05,C.white);b.fold(pr,-hh+.04,YG,C.green);}else b.fold(pr,-hh+.04,hh-.05,C.white);
  b.box(w,.05,.05,C.white,0,hh-.025,.008,.006,'s');b.box(w,.045,.05,two?C.greenD:C.white,0,-hh+.022,.008,.006,'s');
  [-1,1].forEach(s=>b.box(.03,h,.05,C.white,s*(w/2-.015),0,.006,.005,'s'));
  b.quad(w-.04,h-.06,C.liner,0,0,-.02,'s');};
// ISO 角件（178×162×118 mm，三面有橢圓孔）
const casting=(b,y,sx,sz)=>{b.box(.178,.118,.162,C.steelD,0,y,0,.012);
  b.at(0,y,sz*.0815,()=>{b.cyl(.026,.004,C.black,-.018,0,0,'z',12);b.cyl(.026,.004,C.black,.018,0,0,'z',12);b.box(.036,.052,.004,C.black);});
  b.at(sx*.0895,y,0,()=>{b.cyl(.026,.004,C.black,0,0,-.014,'x',12);b.cyl(.026,.004,C.black,0,0,.014,'x',12);b.box(.004,.052,.028,C.black);});};
DSX.fine.parts={corr,corrPanel,casting};
// ---------- 外殼 ----------
defs.base=()=>({key:'base',fn:b=>{
  [-1,1].forEach(s=>{b.box(L-.3,.028,.1,C.base,0,B/2-.014,s*(W/2-.05),.005);b.box(L-.3,.028,.1,C.base,0,-B/2+.014,s*(W/2-.05),.005);b.box(L-.3,B-.03,.03,C.base,0,0,s*(W/2-.055));
    [-1,1].forEach(q=>[1.03,1.9].forEach(x=>{b.box(.38,B-.02,.012,C.greenD,q*x,0,s*(W/2-.02),.004);b.box(.32,B-.06,.004,C.black,q*x,0,s*(W/2-.012));}));    // 叉車口
    for(let x=-5.4;x<=5.41;x+=.9)if(Math.abs(Math.abs(x)-1.45)>.7)b.box(.012,B-.05,.05,C.base,x,0,s*(W/2-.03));
    [-5.6,5.6].forEach(x=>{b.box(.07,.07,.008,C.brass,x,0,s*(W/2-.012),0,'u');b.cyl(.012,.03,C.bolt,x,0,s*(W/2-.004),'z',6,'u');});});                              // 接地端子
  for(let x=-5.8;x<=5.81;x+=.58)b.box(.05,.1,W-.2,C.base,x,0,0);
  [-1,1].forEach(s=>b.box(.1,B,W-.32,C.base,s*(L/2-.05),0,0,.006));}});
defs.deck=()=>({key:'deck',fn:b=>{b.box(L-.2,.02,W-.2,C.deck);for(let x=-5;x<=5;x+=1.25)b.box(.006,.002,W-.3,C.black,x,.0105,0);
  for(let x=-5.6;x<5.7;x+=.4)for(let z=-1;z<=1;z+=.5)b.cyl(.012,.004,C.bolt,x,.011,z,'y',6,'u');}});
defs.post=(d,p)=>{const sx=Math.sign(p.position.x),sz=Math.sign(p.position.z);return{key:'post'+sx+sz,fn:b=>{
  b.box(.15,H*.7-.12,.15,C.white,0,H*.65-.06,0,.012);b.box(.152,H*.3-.12,.152,C.green,0,H*.15+.06,0,.012);casting(b,.059,sx,sz);
  b.box(.012,H-.5,.02,C.liner,-sx*.08,H/2,sz*.05);}};};
defs.corner=(d,p)=>{const sx=Math.sign(p.position.x),sz=Math.sign(p.position.z);return{key:'corner'+sx+sz,fn:b=>casting(b,-.01,sx,sz)};};
defs['top-rail']=(d,p)=>({key:'rail'+Math.sign(p.position.z),fn:b=>{const s=Math.sign(p.position.z);b.box(L-.34,.12,.08,C.white,0,0,0,.008);b.box(L-.34,.012,.03,C.liner,0,-.055,s*.05);
  for(let x=-5.4;x<5.5;x+=.6)b.cyl(.009,.01,C.bolt,x,0,s*.042,'z',6,'u');}});
defs.endwall=(d,p)=>{const s=Math.sign(p.position.x);return{key:'endwall'+s,fn:b=>b.at(0,0,0,()=>{corrPanel(b,W-.3);
  if(s>0){b.box(.42,.5,.03,C.white,.55,.75,.045,.006,'s');for(let i=0;i<11;i++)b.at(.55,.55+i*.04,.062,()=>b.box(.36,.034,.006,C.liner,0,0,0,0,'s'),.6);   // 換氣百葉
      b.box(.2,.14,.006,C.stain,-.6,-.35,.04);b.label('plate',.18,-.6,-.35,.0445);}
  else{b.box(.5,.34,.05,C.ral,.55,.82,.05,.008);for(let i=0;i<5;i++)for(let j=0;j<3;j++){b.cyl(.026,.05,C.dark,.37+i*.09,.72+j*.1,.09,'z',10);}   // 外部光纖幹線進線板
      b.label('haz800',.2,-.6,.3,.042);}
  },0,s*Math.PI/2,0)};};
defs.roof=()=>({key:'roof',fn:b=>{const n=34,p=(L-.3)/n;
  b.box(L-.1,.03,W-.1,C.liner,0,-.01,0,0,'s');
  for(let i=0;i<n;i++){const x=-(L-.3)/2+(i+.5)*p;if(Math.abs(x)<.35)continue;b.box(p*.5,.014,W-.36,C.white,x,.011,0,.006,'s');}
  [-1,1].forEach(s=>b.box(L-.1,.026,.09,C.white,0,.012,s*(W/2-.095),.005,'s'));
  // 天花照明（走道上方）與線管
  for(let i=0;i<5;i++){const x=-4.6+i*2.3;b.box(1.15,.03,.09,C.white,x,-.045,.72,.006);b.box(1.08,.006,.06,C.lamp,x,-.062,.72);}
  b.tube([[-5.7,-.045,.62],[5.7,-.045,.62]],.011,C.galv,0,8);
  [-.5,-.8].forEach(z=>b.lathe([[.115,-.03],[.19,-.03],[.19,.03],[.13,.05],[.115,.05]],C.steelD,0,0,z,'y',20));}});   // 立管穿屋頂套管
function doorPanel(b,w,dir){const x=dir*w/2,iw=w-.014;
  b.at(x,0,0,()=>{
    b.box(iw,WH*.7,.042,C.white,0,YG+WH*.35,0,.008,'s');b.box(iw,WH*.3-.004,.042,C.green,0,-HW+WH*.15,0,.008,'s');
    [-1,1].forEach(s=>{b.box(.016,WH-.02,.03,C.rubber,s*(iw/2-.004),0,-.016,0,'s');b.box(iw,.016,.03,C.rubber,0,s*(HW-.009),-.016,0,'s');});     // 膠條
    // 內面：襯板與加強肋
    b.box(iw-.14,WH-.16,.014,C.liner,0,0,-.027,.004,'s');[-.75,0,.75].forEach(y=>b.box(iw-.2,.07,.02,C.white,0,y,-.036,.006,'s'));
    // 鎖桿 ×2、凸輪、導座、把手
    [-.17,.17].forEach(o=>{const lx=o+dir*w*.12;b.cyl(.0135,WH-.04,C.galv,lx,0,.052,'y',10);
      [-1,1].forEach(s=>{b.box(.06,.05,.03,C.galv,lx,s*(HW-.035),.045,.005);b.box(.045,.03,.045,C.steelD,lx+.02,s*(HW-.06),.05,.005);});
      [-.95,-.35,.35,.95].forEach(y=>b.box(.06,.035,.03,C.galv,lx,y,.04,.005));
      b.box(.26,.03,.012,C.galv,lx-dir*.12,-.18,.066,.004);b.box(.05,.06,.03,C.steelD,lx-dir*.22,-.18,.05,.006);});});
  [-.42,-.16,.16,.42].forEach(f=>{b.cyl(.015,.13,C.steelD,dir*.012,f*WH,.034,'y',10);b.box(.11,.1,.012,C.galv,dir*.07,f*WH,.028,.004);       // 鉸鏈
    [-.03,.03].forEach(o=>b.cyl(.007,.008,C.bolt,dir*.09,f*WH+o,.036,'z',6,'u'));});}
defs['facade-front']=(d,p)=>{const i=d.index,[t,w,logo]=D.FACADE[i];
  if(t==='D')return{key:'fdoor'+p.userData.dir,fn:b=>{doorPanel(b,w,p.userData.dir);b.label('haz800',.13,p.userData.dir*w*.62,.62,.0225);}};
  return{key:'fpanel'+(logo?'L':'')+w.toFixed(2),fn:b=>{corrPanel(b,w-.014);
    if(logo){b.box(1.36,.46,.012,C.white,-.5,.86,.042,.004,'s');b.label('logo',1.24,-.5,.86,.049,'ls');b.box(.24,.16,.006,C.stain,1.0,-.2,.038);b.label('plate',.22,1.0,-.2,.0415);}}};};
defs['facade-back']=d=>{const w=D.FACADE[d.index][1];return{key:'bpanel'+w.toFixed(2),fn:b=>b.at(0,0,0,()=>corrPanel(b,w-.014),0,Math.PI,0)};};
// ---------- 高架地板 ----------
defs['raised-floor']=()=>({key:'floor',fn:b=>{const x0=-D.ROW_LEN/2,x1=-x0,by=D.FY-.04,zi=W/2-.12,y0=B+.02;
  const xs=[];for(let i=1;i<=D.SLOTS;i++)xs.push(D.slotX(i)-D.RW/2);xs.push(x1,-D.RISER_GAP/2+.0);
  xs.forEach(x=>{b.box(.045,.07,zi*2,C.ral,x,by,0,.006);
    [-.9,.1,.9].forEach(z=>{b.box(.12,.008,.12,C.galv,x,y0+.004,z);b.cyl(.018,D.FLOOR_H-.1,C.galv,x,y0+(D.FLOOR_H-.1)/2,z,'y',10);b.cyl(.012,.06,C.stain,x,by-.06,z,'y',8);b.cyl(.024,.014,C.brass,x,by-.075,z,'y',6);b.box(.09,.008,.09,C.galv,x,by-.038,z,.002);
      [[-1,-1],[1,1]].forEach(([p,q])=>b.cyl(.007,.012,C.bolt,x+p*.045,y0+.012,z+q*.045,'y',6,'u'));});});
  [-zi,zi,-.12].forEach(z=>b.box(x1-x0,.05,.045,C.ral,0,by,z,.005));
  // 走道格柵板（右半段，左半留空看配管）與角鋼收邊
  b.box(x1-x0,.02,.02,C.steelD,0,by+.035,zi+.03);
  xs.forEach(x=>[-zi,zi].forEach(z=>b.cyl(.009,.01,C.bolt,x,by+.028,z,'y',6,'u')));}});
// ---------- 地板下主管、分支、立管 ----------
const R=.11,main=(ret)=>({key:'main'+ret,fn:b=>{const c=ret?C.ret:C.sup,l=D.ROW_LEN/2+.1;b.tube([[-l+.05,0,0],[l-.05,0,0]],R,c,0,18);
  [-1,1].forEach(s=>{b.blind(R,s*(l-.03),0,0,'x',s);b.tube([[s*(l-.35),-.08,0],[s*(l-.35),-.13,0],[s*(l-.35),-.13,.2]],.014,C.brass,.03,8);b.cyl(.02,.05,C.brass,s*(l-.35),-.13,.15,'z',8);b.box(.012,.012,.07,C.redP,s*(l-.35),-.105,.15);});
  [-4.4,-2.2,2.2,4.4].forEach(x=>b.coupling(R,x+.1,0,0));
  // 管鞍座＋U 型螺栓
  for(let x=-5;x<=5.1;x+=1.25)if(Math.abs(x)>.3){b.box(.06,.04,.3,C.galv,x,-.135,0,.004);b.ubolt(R,x,0,0,.14);}
  [-4.9,-2.8,1.3,3.5].forEach(x=>b.wrap(ret?'retR':'supR',.56,R,x,0,0));}});
defs['main-supply']=()=>main(0);defs['main-return']=()=>main(1);
defs.branch=d=>({key:'branch',x:D.slotX(d.index),fn:b=>{const y=.35+R,t=D.FY;
  [[-.12,0,C.sup],[.12,-.35,C.ret]].forEach(([x,z,c])=>{b.lathe([[.052,-.012],[.036,.012],[.03,.012]],c,x,y,z,'y',14);b.cyl(.03,t-y,c,x,(t+y)/2,z,'y',14);
    b.box(.076,.03,.076,C.brass,x,y+.033,z,.012);b.cyl(.007,.05,C.stain,x,y+.033,z+.055,'z',8);b.box(.012,.012,.1,c===C.sup?C.motor:C.redP,x+.02,y+.033,z+.085,.003);
    b.lathe([[.03,-.008],[.046,-.008],[.046,.008],[.03,.008]],C.stain,x,t-.012,z,'y',14);});}});
const riser=ret=>(d,p)=>({key:'riser'+ret,fn:b=>{const c=ret?C.ret:C.sup,h=(D.H+.75-.35)/2,y=q=>q-p.position.y;      // y(q)：POD 高度 → 本地
  b.tube([[0,-h+.16,0],[0,h,0]],R,c,0,18);b.coupling(R,0,y(.75),0,'y');b.coupling(R,0,y(2.35),0,'y');b.flange(R,0,y(D.H+.12),0,'y');
  if(!ret){b.at(0,y(1.5),0,()=>{b.flange(R,0,-.05,0,'y');b.flange(R,0,.05,0,'y');b.cyl(R*1.36,.05,C.motor,0,0,0,'y',20);b.cyl(.02,.1,C.stain,0,0,.2,'z',10);b.box(.09,.08,.07,C.motor,0,0,.27,.012);b.ring(.075,.008,C.redP,0,0,.36);b.cyl(.01,.07,C.stain,0,0,.33,'z',8);[0,1,2].forEach(i=>b.at(0,0,.36,()=>b.box(.15,.01,.008,C.redP),0,0,i*Math.PI/3));});
    b.at(0,y(1.05),R,()=>{b.cyl(.012,.06,C.brass,0,0,.03,'z',8);b.box(.05,.07,.04,C.dark,0,0,.07,.006);b.quad(.036,.02,C.screen,0,.012,.091);});}                 // 溫度／壓力傳送器
  [y(.95),y(2.1)].forEach(q=>{b.lathe([[R,-.02],[R*1.12,-.02],[R*1.12,.02],[R,.02]],C.galv,0,q,0,'y',18);b.box(.38,.04,.03,C.galv,0,q,-R-.03,.004);});}});
defs['riser-supply']=riser(0);defs['riser-return']=riser(1);
const tie=(ret,z0,z1)=>(d,p)=>({key:'tie'+ret,fn:b=>{const c=ret?C.ret:C.sup,zc=p.position.z;b.tube([[0,0,z0-zc],[0,0,z1-zc],[0,.17,z1-zc]],R*.985,c,.15,18);b.coupling(R,0,.17,z1-zc,'y');}});
defs['riser-supply-tie']=tie(0,0,-.5);defs['riser-return-tie']=tie(1,-.35,-.8);
// ---------- 線槽 ----------
defs['cable-tray']=()=>({key:'tray',fn:b=>{const y=D.FY+D.RH+.025,z0=-.24,z1=.1,hg=D.RISER_GAP/2+.12,xe=D.ROW_LEN/2+.05,dip=.27,h=.07;
  const duct=(xa,xb,yy)=>{const x=(xa+xb)/2,w=Math.abs(xb-xa);b.box(w,.008,z1-z0,C.yellow,x,yy,(z0+z1)/2);[z0,z1].forEach(z=>b.box(w,h,.008,C.yellow,x,yy+h/2,z));[z0,z1].forEach(z=>b.box(w,.008,.022,C.yellow,x,yy+h,z));};
  [-1,1].forEach(s=>{duct(s*hg,s*xe,y);
    b.at(s*hg,y-dip/2,(z0+z1)/2,()=>{b.box(.008,dip,z1-z0,C.yellow);[-1,1].forEach(q=>b.box(.07,dip,.008,C.yellow,-s*.03,0,q*(z1-z0)/2));});
    for(let x=hg+.9;x<xe-.2;x+=1.2){b.box(.1,.082,z1-z0+.024,C.yellow,s*x,y+.032,(z0+z1)/2,.004);}                                             // 接頭
    b.box(.012,h,z1-z0,C.yellow,s*xe,y+h/2,(z0+z1)/2);});
  duct(-hg,hg,y-dip);
  // 槽內光纖束
  [-.2,-.165,-.12,-.07,-.03,.02,.06].forEach((z,i)=>{const c=i%3===1?C.aqua:C.fiber,r=.013+i%2*.004,q=y+.02;b.cable([[-xe+.05,q,z],[-hg-.02,q,z],[-hg+.05,q-dip,z],[hg-.05,q-dip,z],[hg+.02,q,z],[xe-.05,q,z]],r,c);});
  for(let i=1;i<=D.SLOTS;i++){const x=D.slotX(i);b.box(.27,.008,.3,C.yellow,x,y,z0-.15);[-1,1].forEach(s=>b.box(.008,.05,.3,C.yellow,x+s*.135,y+.025,z0-.15));
    b.cable([[x-.05,y+.02,-.12],[x-.05,y+.025,z0-.18],[x-.05,y-.04,z0-.26]],.012,C.fiber);b.cable([[x+.04,y+.02,-.15],[x+.04,y+.025,z0-.15],[x+.04,y-.04,z0-.23]],.01,C.aqua);
    b.box(.03,.02,z1-z0+.03,C.galv,x-.3,y-.014,(z0+z1)/2);}}});
defs['fiber-patch-panel']=()=>({key:'patch',fn:b=>b.at(0,0,0,()=>{b.box(.5,.6,.13,C.dark,0,0,-.005,.008);b.box(.46,.03,.01,C.steelD,0,.27,.066);
  for(let r=0;r<8;r++){const y=.2-r*.058;b.box(.44,.048,.012,C.gray,0,y,.064,.003);for(let i=0;i<12;i++){b.quad(.024,.026,i%2?C.aqua:C.sup,-.19+i*.0345,y,.0712);b.quad(.012,.013,C.black,-.19+i*.0345,y,.0716,'u');}
    [-1,1].forEach(s=>b.cable([[s*.16,y,.075],[s*.2,y-.01,.1],[s*.235,y+.03,.1],[s*.235,.36,.06]],.007,C.fiber,'u'));}
  [-.2,-.1,0,.1,.2].forEach(x=>{b.cyl(.024,.04,C.dark,x,-.32,0,'y',10);b.cable([[x,-.33,0],[x,-.42,0],[x*.6,-.5,-.04],[x*.6,-.8,-.05]],.014,C.black);});},0,Math.PI/2,0)});
// ---------- 機櫃 ----------
const RW=.58,RH=D.RH,RD=D.RD,ZF=RD/2;
function frame(b){                                       // 原點在機櫃中心
  [-1,1].forEach(s=>{b.box(.012,RH-.06,RD-.05,C.dark,s*(RW/2-.006),0,0);b.box(.045,RH-.02,.045,C.dark,s*(RW/2-.0225),0,ZF-.0225,.005);b.box(.045,RH-.02,.045,C.dark,s*(RW/2-.0225),0,-ZF+.0225,.005);
    b.box(.012,RH-.18,.012,C.steelD,s*.246,0,ZF-.05);for(let i=0;i<42;i++)b.quad(.007,.012,C.black,s*.246,-.98+i*.0467,ZF-.0435,'u');});
  b.box(RW,.05,RD,C.dark,0,RH/2-.025,0,.006);b.box(RW,.06,RD,C.dark,0,-RH/2+.03,0,.006);b.box(RW-.06,RH-.1,.02,C.black,0,0,ZF-.16);
  [[-.16,-.2],[.16,-.2],[-.16,-.45],[.16,-.45]].forEach(([x,z])=>{b.box(.16,.006,.1,C.black,x,RH/2+.003,z);b.box(.18,.012,.012,C.rubber,x,RH/2+.006,z+.055);});
  b.box(.3,.006,.22,C.steelD,0,RH/2+.003,.25);for(let i=0;i<9;i++)b.box(.26,.002,.01,C.black,0,RH/2+.0065,.165+i*.021,0,'u');}
function rear(b,ys,liquid){b.box(RW-.1,RH-.12,.01,C.black,0,0,-ZF+.12);
  if(!liquid)return;
  [[-.21,C.sup],[.21,C.ret]].forEach(([x,c])=>{b.box(.05,RH-.16,.05,C.stain,x,0,-ZF+.04,.008);b.cyl(.03,.12,c,x,-RH/2+.08,-ZF+.04,'y',12);b.box(.054,.05,.054,c,x,RH/2-.14,-ZF+.04,.006);
    ys.forEach(y=>{b.cyl(.011,.07,C.stain,x*.82,y,-ZF+.055,'x',8);b.cyl(.015,.022,c,x*.7,y,-ZF+.055,'x',8);});});
  b.box(.09,RH-.3,.025,C.copper,0,0,-ZF+.07,.004);b.box(.12,RH-.28,.008,C.dark,0,0,-ZF+.054);}
const handle=(b,x,y,z,h)=>{b.box(.008,h,.01,C.stain,x,y,z+.028,.002);[-1,1].forEach(s=>b.box(.008,.006,.026,C.stain,x,y+s*(h/2-.003),z+.014));};
const slots=(b,n,w,x,y,h,z,k)=>{for(let i=0;i<n;i++)b.quad(w/n*.62,h,C.ink,x-w/2+(i+.5)*w/n,y,z,k);};
const TW=.468,ZT=ZF-.012;
function tray(b,y,h,col=C.tan,k=0){b.box(TW,h,.09,col,0,y,ZT-.045,.004);[-1,1].forEach(s=>{b.box(.018,h,.012,C.steelD,s*(TW/2+.006),y,ZT-.004,.002);b.cyl(.004,.004,C.bolt,s*(TW/2+.006),y,ZT+.004,'z',6,'u');});}
function power(b,y,h){tray(b,y,h,C.tanD);for(let i=0;i<6;i++){const x=-TW/2+(i+.5)*TW/6;b.box(TW/6-.006,h-.012,.012,C.tan,x,y,ZT+.004,.003);for(let j=0;j<4;j++)b.quad(.05,.004,C.ink,x-.005,y-h*.3+j*h*.17,ZT+.0105);handle(b,x+.028,y,ZT+.008,h*.55);b.quad(.006,.006,C.ledG,x-.024,y+h*.34,ZT+.0108);}}
function compute(b,y,h){tray(b,y,h);slots(b,16,.2,-.105,y,h*.42,ZT+.0006);for(let i=0;i<4;i++){b.box(.03,h*.62,.006,C.tanD,.03+i*.034,y,ZT+.002,.002);b.quad(.004,.004,C.ledG,.03+i*.034,y+h*.18,ZT+.0055,'u');}
  b.quad(.022,h*.3,C.ink,.175,y,ZT+.0006);b.quad(.007,.007,C.ledG,.198,y+h*.12,ZT+.0008);[-1,1].forEach(s=>handle(b,s*.222,y,ZT,h*.72));}
function nvsw(b,y,h){tray(b,y,h,C.tanD);for(let i=0;i<9;i++)b.quad(.032,h*.36,C.ink,-.16+i*.04,y,ZT+.0006);b.quad(.007,.007,C.ledB,.198,y,ZT+.0008);[-1,1].forEach(s=>handle(b,s*.222,y,ZT,h*.72));}
// 2U 交換器：2 列 × 32 埠
function sw2u(b,y,h,fib=true){tray(b,y,h);[-1,1].forEach(r=>{b.quad(.41,h*.36,C.dark,0,y+r*h*.23,ZT+.0006);for(let i=0;i<32;i++){const x=-.198+i*.0128;b.quad(.0096,h*.24,C.steelD,x,y+r*h*.23,ZT+.0012,'u');b.quad(.0072,h*.17,C.black,x,y+r*h*.23,ZT+.0016,'u');}});
  for(let i=0;i<8;i++)b.quad(.004,.004,i%3?C.ledG:C.ledB,-.19+i*.0512,y,ZT+.0012,'u');b.quad(.012,.008,C.ledG,.215,y+h*.3,ZT+.0008);
  if(fib)[-1,1].forEach(s=>[.05,.1,.16].forEach((x,i)=>b.cable([[s*x,y-h*.2,ZT],[s*x,y-h*.2,ZT+.035],[s*.24,y-h*.1,ZT+.04],[s*.262,y+.06,ZT+.03]],.0055,i===1?C.aqua:C.fiber)));}
const bundles=(b,y0)=>[-1,1].forEach(s=>{b.cable([[s*.262,y0,ZT+.028],[s*.262,RH/2-.03,ZT+.028],[s*.24,RH/2+.05,ZT-.03]],.016,C.fiber);b.cable([[s*.272,y0+.05,ZT+.012],[s*.272,RH/2-.03,ZT+.012],[s*.25,RH/2+.05,ZT-.05]],.011,C.aqua);
  for(let y=y0+.12;y<1;y+=.3)b.box(.05,.012,.05,C.rubber,s*.266,y,ZT+.022,.003);});
const mesh=(b,y,h)=>{b.box(TW,h,.02,C.dark,0,y,ZT-.02,.003);const n=Math.floor(h/.016);for(let j=0;j<n;j++)b.quad(TW-.04,.007,C.black,0,y-h/2+(j+.5)*h/n,ZT-.0096);};
const blade=(b)=>{for(let r=0;r<10;r++){const y=.715-r*.178;b.box(TW,.17,.06,C.tanD,0,y,ZT-.045,.003);for(let i=0;i<15;i++){const x=-TW/2+(i+.5)*TW/15;b.box(TW/15-.004,.158,.02,C.tan,x,y,ZT-.012,.002);b.quad(.016,.05,C.ink,x,y+.03,ZT-.0015);b.quad(.004,.004,C.ledG,x,y-.02,ZT-.0015);b.box(.01,.03,.012,C.steelD,x,y-.055,ZT+.002,.002,'u');}}};
const RACK={
  G(b){power(b,.95,.085);power(b,.845,.085);const h=.0545,ys=[];for(let i=0;i<27;i++){const y=.755-i*.0615;ys.push(y);(i>=10&&i<19)?nvsw(b,y,h):compute(b,y,h);}rear(b,ys,1);},
  N(b){power(b,.95,.09);power(b,.63,.09);mesh(b,.8,.2);mesh(b,.33,.44);const ys=[];for(let i=0;i<10;i++){const y=.05-i*.1;ys.push(y);sw2u(b,y,.084);}bundles(b,-.9);rear(b,ys,1);},
  W(b){power(b,.93,.09);const ys=[];for(let i=0;i<16;i++){const y=.8-i*.113;ys.push(y);sw2u(b,y,.088);}bundles(b,-.93);rear(b,ys,1);},
  S(b){power(b,.93,.09);const ys=[];for(let i=0;i<8;i++){const y=.8-i*.113;ys.push(y);sw2u(b,y,.088);}mesh(b,-.53,.94);bundles(b,-.03);rear(b,ys,1);},
  L(b){RACK.W(b);},C(b){RACK.S(b);},
  U(b){power(b,.93,.09);const ys=[...Array(10)].map((_,r)=>.715-r*.178);blade(b);rear(b,ys,1);},Q(b){RACK.U(b);},
  P(b){power(b,.93,.09);const ys=[];for(let i=0;i<44;i++){const y=.82-i*.0405;tray(b,y,.035);slots(b,20,.32,-.04,y,.014,ZT+.0006);b.quad(.04,.014,C.ink,.17,y,ZT+.0006);b.quad(.005,.005,C.ledG,.2,y,ZT+.0008);if(i%4===0)ys.push(y);}rear(b,ys,1);},
  T(b){const ys=[];for(let i=0;i<16;i++){const y=.88-i*.118;ys.push(y);tray(b,y-.0,.1);for(let k=0;k<12;k++){const x=-.2+k*.0364;b.box(.031,.082,.012,C.tanD,x,y,ZT,.003);b.quad(.02,.044,C.ink,x,y+.008,ZT+.0065);b.quad(.005,.005,C.ledG,x-.008,y-.032,ZT+.0068);}}
    door(b,1);rear(b,ys,1);},
  X(b){door(b,0);rear(b,[],0);},
};
function door(b,glass){const z=ZF+.022;                 // 門：玻璃（儲存櫃）或鋼門（封閉櫃）
  if(glass){b.box(.45,RH-.24,.006,C.black,0,0,z,0,'glass');[-1,1].forEach(s=>{b.box(.05,RH-.06,.028,C.dark,s*.255,0,z,.005);b.box(.56,.07,.028,C.dark,0,s*(RH/2-.065),z,.005);});}
  else{[-1,1].forEach(s=>{b.box(.276,RH-.06,.028,C.dark,s*.141,0,z,.006);[.72,-.72].forEach(y=>{for(let i=0;i<14;i++)b.box(.19,.006,.004,C.black,s*.141,y-.13+i*.02,z+.015);});});b.box(.006,RH-.1,.004,C.black,0,0,z+.013);}
  b.box(.03,.24,.014,C.steelD,glass?.255:.05,-.02,z+.02,.004);b.box(.014,.17,.018,C.stain,glass?.255:.05,-.02,z+.032,.004);b.cyl(.008,.006,C.brass,glass?.255:.05,-.12,z+.029,'z',10,'u');
  [-.85,0,.85].forEach(y=>(glass?[-1]:[-1,1]).forEach(s=>b.cyl(.008,.07,C.steelD,s*.287,y,z+.008,'y',8)));}
defs.rack=d=>{const pw=d.code==='X'&&d.index<=4;return{key:'rack'+d.code+(pw?'p':''),fn:b=>{frame(b);(RACK[d.code]||RACK.X)(b);
  if(pw){b.box(.17,.075,.006,C.steelD,-.14,.42,ZF+.039,.003);b.label('bay800',.16,-.14,.42,ZF+.0425);b.label('haz800',.1,-.14,.25,ZF+.037);[C.ledG,C.ledA,C.ledR].forEach((c,i)=>b.cyl(.009,.01,c,.1+i*.035,.42,ZF+.04,'z',10));}}};};
})();
