// 精細外觀：Dry Cooler CDU（位置、管徑、框間同 equipment/dry_cooler_cdu.js；閥件、錶計、線管、固定件為 ⚠ 示意）
// 相依：DSX.fine、DSX.dims、DSX.equipment.CDU_PIPE
(()=>{
const {C,defs}=DSX.fine,D=DSX.dims,{casting}=DSX.fine.parts;
const L=D.L,W=D.W,CH=D.CH_H,P=DSX.equipment.CDU_PIPE,R10=P.R10,R8=P.R8;
const X0=-L/2+.15,XE0=L/2-.15-1,XE1=L/2-.15,BW=(XE0-X0)/9,bx=k=>X0+BW*(k+.5);
const yb=1.15,yt=CH-.5,zb=.42,zt=W/2-.13;
const deckY=CH-.14,PITCH=(XE0-X0)/10,FR=Math.min(PITCH,W/2)*.46;
function frame(b){
  [-1,1].forEach(sx=>[-1,1].forEach(sz=>b.at(sx*(L/2-.075),0,sz*(W/2-.075),()=>{b.box(.14,CH-.236,.14,C.ral,0,CH/2,0,.01);casting(b,.059,sx,sz);casting(b,CH-.059,sx,sz);})));
  [-1,1].forEach(s=>{const z=s*(W/2-.07);
    [[.07,1],[CH-.07,-1]].forEach(([y,q])=>{b.box(L-.34,.014,.1,C.ral,0,y+.055,z,.003);b.box(L-.34,.014,.1,C.ral,0,y-.055,z,.003);b.box(L-.34,.1,.016,C.ral,0,y,z);});   // 工字縱樑
    for(let k=0;k<9;k++){b.box(BW-.02,.4,.022,C.ral,bx(k),CH-.36,s*(W/2-.05),.005);b.box(BW-.2,.26,.008,C.liner,bx(k),CH-.36,s*(W/2-.037),.003);
      [-1,1].forEach(q=>[-1,1].forEach(r=>b.cyl(.009,.01,C.bolt,bx(k)+q*(BW/2-.05),CH-.36+r*.16,s*(W/2-.036),'z',6,'u')));}
    b.box(1.0,.4,.022,C.ral,(XE0+XE1)/2,CH-.36,s*(W/2-.05),.005);
    for(let k=1;k<=9;k++){const x=X0+BW*k,w=k===9?.09:.065;b.box(w,CH-.24,w,C.ral,x,CH/2,z,.005);
      [.16,CH-.62].forEach(y=>{b.box(w+.09,.1,.01,C.galv,x,y,z+s*(w/2+.004),.002);[-1,1].forEach(q=>b.cyl(.01,.012,C.bolt,x+q*(w/2+.025),y,z+s*(w/2+.013),'z',6,'u'));});}
    // 框間門框（細框＋角撐）
    for(let k=0;k<9;k++){const x=bx(k),wd=BW-.15,zz=s*(W/2-.1);[CH-.62,.23].forEach(y=>b.box(wd,.03,.03,C.galv,x,y,zz,.004));[-1,1].forEach(q=>b.box(.03,CH-.85,.03,C.galv,x+q*wd/2,(CH-.39)/2,zz,.004));
      [-1,1].forEach(q=>b.at(x+q*(wd/2-.07),CH-.69,zz,()=>b.box(.17,.016,.012,C.galv),0,0,q*.785));}});
  [-1,1].forEach(s=>[.07,CH-.07].forEach(y=>b.box(.1,.13,W-.32,C.ral,s*(L/2-.07),y,0,.006)));
  [L/2-.07,XE0].forEach(x=>b.box(.08,.09,W-.2,C.ral,x,1.3,0,.006));
  for(let k=1;k<9;k++)b.box(.05,.06,W-.2,C.galv,X0+BW*k,.09,0,.004);
  // 底板：花紋鋼板＋集水邊、排水口
  b.box(L-.24,.02,W-.24,C.steelD,0,.05,0);for(let x=-5.6;x<5.7;x+=1.0)b.box(.006,.003,W-.3,C.dark,x,.0605,0);
  [-3,3].forEach(x=>{b.cyl(.06,.01,C.stain,x,.063,.3,'y',16);b.cyl(.04,.012,C.black,x,.064,.3,'y',12);});
  // 端部爬梯（遠端）
  b.at(-L/2-.05,0,.55,()=>{[-.2,.2].forEach(z=>{b.cyl(.018,CH-.1,C.yellow,0,CH/2,z,'y',10);[.2,1.4,2.6].forEach(y=>b.cyl(.01,.1,C.yellow,.05,y,z,'x',8));});for(let y=.25;y<CH-.1;y+=.29)b.cyl(.013,.4,C.yellow,0,y,0,'z',8);});
  // 端板百葉（遠端）
  b.box(.014,.95,.9,C.ral,-L/2+.06,1.9,-.45,.004);for(let i=0;i<12;i++)b.at(-L/2+.045,1.5+i*.07,-.45,()=>b.box(.05,.006,.82,C.galv),0,0,.6);
}
function fans(b){
  const cx=(X0+XE0)/2;b.box(XE0-X0,.02,W-.16,C.galv,cx,deckY+.005,0);
  for(let i=0;i<=10;i++)b.box(.05,.05,W-.18,C.white,X0+PITCH*i,deckY+.03,0,.004);
  [-W/2+.1,0,W/2-.1].forEach(z=>b.box(XE0-X0,.05,.05,C.white,cx,deckY+.03,z,.004));
  for(let i=0;i<10;i++)for(const z of[-W/4,W/4])b.at(X0+PITCH*(i+.5),deckY,z,()=>{
    b.lathe([[FR*1.07,.015],[FR*1.015,.06],[FR,.13],[FR,.24],[FR*1.05,.29],[FR*1.07,.295],[FR*1.07,.285],[FR*1.03,.22],[FR*1.03,.12],[FR*1.1,.02]],C.steelD,0,0,0,'y',32,'o',true);
    for(let k=0;k<8;k++){const a=(k+.5)*Math.PI/4;b.cyl(.009,.012,C.bolt,Math.cos(a)*FR*1.085,.024,Math.sin(a)*FR*1.085,'y',6,'u');}
    // 護網：同心圓鋼線＋輻條
    b.at(0,.302,0,()=>{for(let k=1;k<=7;k++)b.ring(FR*(.16+k*.127),.0032,C.stain,0,0,(1-k/7)*.02,28,4);},-Math.PI/2);
    for(let k=0;k<8;k++)b.at(0,.306,0,()=>b.box(FR*.9,.005,.006,C.stain,FR*.55,.003,0),0,k*Math.PI/4);
    // 馬達架（4 臂）、EC 馬達、接線盒
    for(let k=0;k<4;k++)b.at(0,.235,0,()=>b.box(FR*.95,.026,.03,C.steelD,FR*.54,0,0,.004),0,k*Math.PI/2+.4);
    b.lathe([[0,.13],[.085,.13],[.1,.15],[.1,.245],[.085,.262],[.04,.27],[0,.27]],C.motor,0,0,0,'y',18);for(let k=0;k<12;k++)b.at(0,.2,0,()=>b.box(.014,.07,.005,C.motor,.105,0,0),0,k*Math.PI/6);
    b.box(.07,.03,.05,C.dark,.0,.28,0,.005);b.cable([[.03,.28,0],[FR*.6,.262,FR*.26],[FR*.98,.262,FR*.42]],.006,C.black);});
  // 風扇電源線槽（中央）、管線端頂蓋（分片）
  b.box(XE0-X0,.04,.06,C.galv,cx,deckY+.075,0,.004);
  b.box(.96,.02,W-.2,C.white,(XE0+XE1)/2,CH-.05,0,.004);[-.55,0,.55].forEach(z=>b.box(.8,.016,.48,C.liner,(XE0+XE1)/2,CH-.034,z,.005));
}
function coils(b){
  const x0=X0+.05,x1=XE0-.05,h=Math.hypot(yt-yb,zt-zb),a=Math.atan2(zt-zb,yt-yb);
  [-1,1].forEach(s=>b.at(0,(yb+yt)/2,s*(zb+zt)/2,()=>{
    [-.045,.045].forEach(z=>b.raw('fin',[x0,-h/2,z,x1,-h/2,z,x1,h/2,z,x0,h/2,z],[0,0,Math.sign(z),0,0,Math.sign(z),0,0,Math.sign(z),0,0,Math.sign(z)],[0,1,2,0,2,3],null,[0,0,(x1-x0)/.22,0,(x1-x0)/.22,h/.22,0,h/.22]));
    [-h/2,h/2].forEach(y=>b.box(x1-x0,.05,.12,C.galv,(x0+x1)/2,y,0,.004));
    for(let k=0;k<=9;k++)b.box(.04,h,.12,C.galv,x0+(x1-x0)*k/9,0,0,.004);
    // 回彎銅管（管線端）、每框進出水短管
    for(let j=0;j<13;j++){const y=-h/2+.08+j*(h-.16)/12;[-.022,.022].forEach((z,i)=>{if((j+i)%2===0&&j<12){const y2=y+(h-.16)/12;b.tube([[x1,y,z],[x1+.045,y,z],[x1+.045,y2,z],[x1,y2,z]],.008,C.copper,.04,6,'o',false);}});}
    for(let k=0;k<9;k++){const x=x0+(x1-x0)*(k+.5)/9;[-1,1].forEach(q=>b.cable([[x+q*.18,h/2-.06,-s*.06],[x+q*.18,h/2-.06,-s*.13],[x+q*.18,h/2+.02,-s*.13]],.012,C.copper));}
  },s*a));
  [x0,x1].forEach(x=>{const P=[x,yb,-zb+.05,x,yb,zb-.05,x,yt,zt-.06,x,yt,-zt+.06];b.raw('o',P,[1,0,0,1,0,0,1,0,0,1,0,0],[0,2,1,0,3,2],C.galv);b.raw('o',P,[-1,0,0,-1,0,0,-1,0,0,-1,0,0],[0,1,2,0,2,3],C.galv);});
  // 上／下集管（銅）
  const xr=XE0+.3,xs=XE0+.68;[-1,1].forEach(s=>{b.tube([[X0+.1,yt-.05,s*(zt-.12)],[xr,yt-.05,s*(zt-.12)]],.048,C.copper,0,14);b.tube([[X0+.1,yb+.0,s*(zb+.06)],[xs,yb+.0,s*(zb+.06)]],.048,C.copper,0,14);
    for(let k=1;k<9;k++){b.lathe([[.048,-.015],[.058,-.015],[.058,.015],[.048,.015]],C.galv,X0+BW*k,yb,s*(zb+.06),'x',14);b.box(.02,.1,.02,C.galv,X0+BW*k,yb+.08,s*(zb+.06));}
    b.valve(.05,XE0+.12,yb,s*(zb+.06),'x',0,false);});
  // 自動排氣閥（上集管高點）
  [-1,1].forEach(s=>{b.cyl(.01,.08,C.brass,X0+.2,yt+.03,s*(zt-.12),'y',8);b.cyl(.026,.07,C.brass,X0+.2,yt+.1,s*(zt-.12),'y',12);});
}
const stand=(b,x,y,z,r)=>{b.box(.05,y-r-.05,.05,C.galv,x,(y-r+.05)/2,z,.004);b.box(.14,.01,.14,C.galv,x,.066,z,.002);b.box(.06,.02,r*2.1,C.galv,x,y-r-.004,z,.004);b.ubolt(r,x,y,z,r+.01);};
const sensor=(b,x,y,z,r)=>{b.cyl(.012,.05,C.brass,x,y,z+r+.02,'z',8);b.box(.045,.065,.04,C.dark,x,y,z+r+.06,.006);b.quad(.032,.018,C.screen,x,y+.012,z+r+.081);};
function returns(b){                                    // 過濾器側（-z）與管線端：回水
  const z=P.RET_Z,yl=.3,yu=1.02,k3=bx(6),k2=bx(7),xr=XE0+.3,c=C.ret,yy=P.RET_Y;
  b.tube([[0,yy-.02,z],[0,yy+.0,z],[k3-.4,yy,z],[k3+.2,yl,z],[XE0-.12,yl,z]].slice(1),R10,c,.2,20);b.lathe([[P.R8,-.14],[R10,-.02],[R10,.0]],c,0,yy-R10+.02,z,'y',18);
  b.lathe([[0,-.09],[R10*.6,-.07],[R10,0]],c,.0,yy,z,'x',18);
  b.blind(R10,XE0-.1,yl,z,'x',1);b.coupling(R10,1.1,yy,z);b.coupling(R10,k3-.75,yy,z);b.valve(R10,.62,yy,z,'x');[1.6,k3-.55].forEach(x=>stand(b,x,yy,z,R10));stand(b,k2-.55,yl,z,R10);
  // 過濾器 ×3：下／上蝶閥＋濾筒（快開蓋）＋差壓錶
  [-.32,0,.32].forEach(dx=>{const x=k2+dx;b.cyl(.05,.1,c,x,yl+R10+.03,z,'y',14);b.flange(.05,x,yl+R10+.08,z,'y');
    b.lathe([[.05,.52],[.105,.57],[.105,.77],[.118,.77],[.118,.8],[.05,.83]],C.stain,x,0,z,'y',18);b.flange(.05,x,yu-R10-.03,z,'y');for(let i=0;i<8;i++){const a=i*Math.PI/4;b.cyl(.008,.05,C.bolt,x+Math.cos(a)*.111,.785,z+Math.sin(a)*.111,'y',6,'u');}
    b.cyl(.009,.05,C.brass,x,.62,z-.125,'z',8);b.at(x,.62,z-.12,()=>b.gauge(0,-.08,.05,.06),0,Math.PI,0);});
  b.blind(R10,k2-.5,yu,z,'x',-1);
  b.tube([[k2-.48,yu,z],[bx(8)-.28,yu,z]],R10,c,0,20);b.flange(R10,bx(8)-.28,yu,z);b.bellows(R10*.96,.46,bx(8)-.02,yu,z);b.flange(R10,bx(8)+.24,yu,z);
  b.tube([[bx(8)+.25,yu,z],[xr,yu,z],[xr,1.5,z]],R10*.9,c,.2,20);b.flange(R8,xr,1.53,z,'y');b.bellows(R8*.96,.28,xr,1.69,z,'y');b.flange(R8,xr,1.85,z,'y');
  b.tube([[xr,1.86,z],[xr,yt-.05,z],[xr,yt-.05,zt-.1]],R8*.88,c,.16,18);b.lathe([[R8*.88,0],[R8*.6,.05],[0,.06]],c,xr,yt-.05,zt-.1,'z',16);b.coupling(R8*.88,xr,yt-.05,.1,'z');
  b.wrap('ret',.36,R10,.9,yy,z);b.wrap('ret',.36,R10,bx(8)-.52,yu,z);
  b.at(0,yy,z,()=>{b.wrap('ret',.36,R10,-.9,0,0);b.wrap('ret',.36,R10,-4.3,yl-yy,0);},0,Math.PI,0);
}
function pump(b,x,k){const y=.3,z=.6;                    // 臥式端吸泵：底座、蝸殼、軸承座、聯軸器護罩、馬達
  [-1,1].forEach(s=>b.box(1.02,.07,.05,C.steelD,x-.2,.1,z+s*.17,.005));[-.68,-.2,.28].forEach(q=>b.box(.05,.06,.34,C.steelD,x+q,.1,z,.004));b.box(1.0,.008,.4,C.steelD,x-.2,.139,z);
  [[-.66,-.19],[-.66,.19],[.26,-.19],[.26,.19]].forEach(([p,q])=>b.cyl(.03,.03,C.rubber,x+p,.075,z+q,'y',12));
  // 蝸殼（漸開）＋出口錐管
  b.at(x+.1,y,z,()=>{const n=22,PZ=[],NZ=[],IZ=[];for(let i=0;i<=n;i++){const a=i/n*Math.PI*2-Math.PI/2,r=.13+.05*i/n,ca=Math.cos(a),sa=Math.sin(a);[[-.055,.72,-1],[-.055,1,-.6],[.055,1,.6],[.055,.72,1]].forEach(([q,f,nz])=>{PZ.push(r*f*ca,r*f*sa,q);const l=Math.hypot(1,nz);NZ.push(ca/l,sa/l,nz/l);});
      if(i)for(let j=0;j<3;j++){const A=i*4+j,B=A-4;IZ.push(B,A,B+1,B+1,A,A+1);}}b.raw('o',PZ,NZ,IZ,C.pump);b.cyl(.125,.11,C.pump,0,0,0,'z',20);
    b.flange(.07,0,0,.13,'z',C.pump);b.cyl(.085,.08,C.pump,0,0,.08,'z',18);
    b.lathe([[.075,.06],[.07,.17],[.085,.2]],C.pump,0,0,0,'y',16);b.flange(.075,0,.215,0,'y',C.pump);
    b.cyl(.012,.03,C.brass,.09,-.12,.06,'z',8);[-1,1].forEach(s=>b.box(.05,.13,.05,C.pump,s*.09,-.11,-.02,.006));});
  // 軸向 x：軸封、軸承座、護罩、馬達
  b.lathe([[.1,-.07],[.075,-.03],[.06,.0],[.06,.09],[.075,.1],[.075,.13],[.03,.14]].map(([r,q])=>[r,-q]).reverse(),C.pump,x-.0,y,z,'x',16);b.box(.08,.12,.12,C.pump,x-.08,.2,z,.006);
  b.lathe([[.055,-.05],[.075,-.05],[.075,.05],[.055,.05]],C.yellow,x-.19,y,z,'x',16);b.cyl(.02,.2,C.stain,x-.19,y,z,'x',10);
  b.at(x-.46,y,z,()=>{b.lathe([[0,-.2],[.09,-.2],[.13,-.18],[.135,-.16],[.13,-.15],[.13,.15],[.142,.15],[.142,.18],[.06,.2],[0,.2]],C.motor,0,0,0,'x',22);
    for(let i=0;i<24;i++)b.at(0,0,0,()=>b.box(.29,.022,.005,C.motor,0,.14,0),i*Math.PI/12);b.box(.13,.07,.11,C.motor,.02,.17,0,.01);b.label('p'+k,.1,.02,.175,.0565);
    b.lathe([[.137,-.23],[.137,-.17]],C.dark,0,0,0,'x',22);b.at(-.231,0,0,()=>{for(let i=0;i<4;i++)b.ring(.03+i*.03,.004,C.black,0,0,0,18,4,'u');b.cyl(.13,.003,C.dark,0,0,.004,'z',20);},0,-Math.PI/2,0);
    [-1,1].forEach(s=>b.box(.24,.03,.05,C.motor,0,-.145,s*.1,.004));
    b.cable([[.06,.2,0],[.06,.3,0],[.06,.3,-.2],[.06,-.2,-.34]],.012,C.black);});
}
function supply(b){                                     // 泵浦側（+z）與管線端：供水
  const c=C.sup,xs=XE0+.68,zS=.9,yS=.3,zP=.6,yH=P.SUP_Y,px=[bx(8),bx(7),bx(6)];
  b.tube([[xs,yb,-(zb+.04)],[xs,yb,zS],[xs,.86,zS]],R8*.88,c,.16,18);b.lathe([[R8*.88,0],[R8*.6,-.05],[0,-.06]].reverse(),c,xs,yb,-(zb+.04),'z',16);
  b.flange(R8,xs,.85,zS,'y');b.bellows(R8*.96,.26,xs,.7,zS,'y');b.flange(R8,xs,.56,zS,'y');
  b.tube([[xs,.56,zS],[xs,yS,zS],[px[2]-.4,yS,zS]],R8,c,.18,18);b.blind(R8,px[2]-.4,yS,zS,'x',-1);b.valve(R8,XE0+.2,yS,zS,'x');
  [px[0]-.35,px[1]-.35].forEach(x=>{b.coupling(R8,x,yS,zS);stand(b,x-.12,yS,zS,R8);});
  px.forEach((x,i)=>{pump(b,x,i+1);b.cyl(.07,.1,c,x+.1,yS,zS-.13,'z',14);
    // 出口：軟接、逆止閥、蝶閥、壓力錶
    b.bellows(.075,.09,x+.1,yS+.275,zP,'y',C.rubber);b.at(0,0,0,()=>b.gauge(x+.19,yH-.2,zP+.08,.05));});
  const xh=px[0]+.35;
  b.blind(R10,xh,yH,zP,'x',1);b.tube([[xh,yH,zP],[px[0]-.24,yH,zP]],R10,c,0,20);b.flange(R10,px[0]-.25,yH,zP);b.bellows(R10*.97,.3,px[0]-.45,yH,zP);b.flange(R10,px[0]-.64,yH,zP);
  b.tube([[px[0]-.64,yH,zP],[px[1]-.1,yH,zP]],R10,c,0,20);b.flange(R10,px[1]-.1,yH,zP);b.bellows(R10*.97,.3,px[1]-.29,yH,zP);b.flange(R10,px[1]-.48,yH,zP);
  b.tube([[px[1]-.48,yH,zP],[px[2]-.3,yH,zP]],R10,c,0,20);b.lathe([[R10*1.2,-.15],[R10*1.2,-.1],[R10,.1],[R10,.15]],c,px[2]-.45,yH,zP,'x',20);
  b.tube([[px[2]-.6,yH,zP],[0,yH,zP],[0,yH,P.SUP_Z],[0,yH-.2,P.SUP_Z]],R10*1.2,c,.24,20);b.coupling(R10*1.2,px[2]-.72,yH,zP);b.coupling(R10*1.2,.5,yH,zP);b.valve(R10*1.2,1.05,yH,zP,'x');
  b.coupling(R10*1.2,0,yH,.05,'z');[1.75,.4].forEach(x=>stand(b,x,yH,zP,R10*1.2));
  sensor(b,px[2]-.85,yH,zP,R10*1.2);sensor(b,px[0]+.2,yH,zP,R10);
  b.wrap('sup',.4,R10*1.2,.74,yH,zP);b.wrap('sup',.34,R10,px[1]+.15,yH,zP);b.wrap('sup',.34,R8,px[1]-.8,yS,zS);
  // 膨脹槽 ×3：球形封頭、支座、接管、壓力錶
  [-.3,0,.3].forEach(dx=>{const x=bx(5)+dx,y0=yH+R10*1.2;b.cyl(.018,.08,C.brass,x,y0+.02,zP,'y',10);b.box(.03,.02,.06,C.redP,x,y0+.03,zP+.04,.003);
    const p=[];for(let i=0;i<=5;i++){const a=i/5*Math.PI/2;p.push([.12*Math.sin(a),.17-.09*Math.cos(a)]);}for(let i=5;i>=0;i--){const a=i/5*Math.PI/2;p.push([.12*Math.sin(a),.37+.09*Math.cos(a)]);}b.lathe(p,C.tank,x,y0-.02,zP,'y',20,'o',true);
    b.lathe([[.12,-.006],[.125,-.006],[.125,.006],[.12,.006]],C.galv,x,y0+.25,zP,'y',20);b.cyl(.012,.04,C.brass,x,y0+.46,zP,'y',10);b.label('plate',.09,x,y0+.25,zP+.127);});
  // 補水槽：板金水箱、液位計、人孔蓋、管
  const mx=bx(4);b.box(.95,.3,.3,C.ral,mx,1.1,.92,.014);[-.3,0,.3].forEach(q=>b.box(.02,.3,.312,C.galv,mx+q,1.1,.92,.003));b.cyl(.09,.03,C.steelD,mx-.2,1.265,.92,'y',18);b.cyl(.01,.24,C.aqua,mx+.4,1.1,1.085,'y',8);[-.12,.12].forEach(q=>b.box(.03,.02,.03,C.brass,mx+.4,1.1+q,1.08,.003));b.label('make',.26,mx-.15,1.1,1.0735);
  [-.42,.42].forEach(q=>b.box(.04,.86,.04,C.galv,mx+q,.51,.92,.004));b.box(.95,.03,.3,C.galv,mx,.935,.92,.004);
  b.tube([[mx+.3,.95,.92],[mx+.3,yH,.92],[mx+.3,yH,zP+R10]],.02,C.stain,.05,10);b.cyl(.03,.05,C.brass,mx+.3,.85,.92,'y',10);b.box(.09,.01,.02,C.redP,mx+.33,.85,.955,.002);
}
function misc(b){
  // 管線端下層 8" 法蘭接口
  [[.32,-.25,C.sup],[.72,-.3,C.ret]].forEach(([y,z,c])=>{b.tube([[XE0+.17,y,z],[XE1-.12,y,z]],R8,c,0,18);b.blind(R8,XE1-.1,y,z,'x',1);b.blind(R8,XE0+.15,y,z,'x',-1);b.coupling(R8,(XE0+XE1)/2,y,z);});
  // 補水泵：小型直結式
  b.box(.56,.03,.24,C.steelD,XE0+.4,.08,-.85,.005);b.lathe([[0,-.14],[.09,-.13],[.095,.1],[.11,.1],[.11,.13],[0,.14]],C.motor,XE0+.27,.22,-.85,'x',18);for(let i=0;i<14;i++)b.at(XE0+.26,.22,-.85,()=>b.box(.2,.018,.005,C.motor,0,.1,0),i*Math.PI/7);b.lathe([[0,-.06],[.09,-.05],[.1,0],[.09,.05],[.035,.06]],C.pump,XE0+.47,.22,-.85,'x',18);
  b.tube([[XE0+.53,.22,-.85],[XE0+.68,.22,-.85],[XE0+.68,.55,-.85]],.025,C.stain,.05,10);b.box(.07,.05,.06,C.dark,XE0+.27,.34,-.85,.006);
  // 控制箱（朝 +x）
  b.at(XE1-.06,2.0,-.45,()=>{b.box(.55,.62,.16,C.ral,0,0,-.08,.01);b.box(.5,.57,.012,C.white,0,0,.004,.005);b.label('hmi',.3,0,.08,.0115);b.box(.02,.09,.016,C.dark,.215,-.05,.016,.004);[C.ledG,C.ledA,C.ledR].forEach((c,i)=>b.cyl(.012,.014,c,-.07+i*.07,-.1,.014,'z',12));b.cyl(.024,.03,C.redP,.14,-.18,.02,'z',14);
    [-.2,-.1,0,.1].forEach(x=>{b.cyl(.013,.03,C.black,x,-.32,-.08,'y',10);b.cable([[x,-.33,-.08],[x,-.5,-.08],[x,-.62,-.2]],.008,C.black);});},0,Math.PI/2,0);
  // 過濾器側盤箱：泵浦控制盤、CB 盤 ×2（朝 -z）
  [2,1,0].forEach(k=>b.at(bx(k),1.6,-(W/2-.07),()=>{const w=BW-.25;b.box(w,.57,.18,C.ral,0,0,-.09,.01);[-1,1].forEach(s=>{b.box(w/2-.012,.53,.012,C.white,s*w/4,0,.004,.005);b.box(.016,.08,.016,C.dark,s*.04,0,.016,.003);[-.18,.18].forEach(y=>b.cyl(.007,.05,C.steelD,s*(w/2-.01),y,.012,'y',8));});
      if(k===2){b.label('hmi',.2,-w/4-.02,.1,.0115);b.label('pumpc',.24,w/4+.01,.17,.0115);for(let i=0;i<3;i++){b.cyl(.011,.014,C.ledG,w/4-.07+i*.09,.04,.014,'z',12);b.cyl(.016,.02,C.dark,w/4-.07+i*.09,-.05,.016,'z',12);}}
      else{b.label('cb',.24,w/4+.01,.17,.0115);[-1,1].forEach(s=>{for(let i=0;i<7;i++)b.box(w/2-.12,.007,.005,C.black,s*w/4,-.19+i*.02,.011);});b.label('haz800',.09,-w/4,.12,.0115);}
      [-.3,-.15,0,.15,.3].forEach(x=>b.tube([[x,-.28,-.09],[x,-1.35,-.09],[x,-1.42,-.2]],.012,C.galv,.06,8));},0,Math.PI,0));
  // 電纜架：過濾器側上緣，盤箱 → 管線端
  const x0=bx(0)-.4,x1=XE0+.8,z=-(W/2-.22),y=1.98;[-1,1].forEach(s=>b.box(x1-x0,.05,.01,C.galv,(x0+x1)/2,y,z+s*.09,.002));for(let x=x0;x<x1;x+=.25)b.box(.02,.01,.18,C.galv,x,y-.015,z);[-.05,-.015,.02,.055].forEach((q,i)=>b.cable([[x0+.1,y+.005,z+q],[x1-.1,y+.005,z+q]],.013,i===2?C.orange:C.black));
  for(let k=1;k<9;k+=2)b.box(.03,.04,.24,C.galv,X0+BW*k,y-.045,z-.03,.003);
}
defs['dry-cooler']=()=>({key:'cooler',fn:b=>{frame(b);fans(b);coils(b);returns(b);supply(b);misc(b);}});
// 風扇轉子：5 片掠形葉片（單一幾何，20 台用 InstancedMesh）
DSX.fine.rotor=b=>{b.lathe([[0,-.05],[.06,-.05],[.085,-.03],[.085,.035],[.07,.045],[0,.05]],C.dark,0,0,0,'y',16);
  const nR=6,nC=4,R=FR*.975;for(let k=0;k<5;k++)b.at(0,0,0,()=>{const P=[],N=[],I=[],at=(i,j)=>{const t=i/nR,r=.075+(R-.075)*t,u=j/nC-.5,ch=.17+.12*t-.08*t*t,sw=.32*t*t,an=sw+u*ch*2/(r+.12),pitch=.62-.36*t;return[r*Math.cos(an),-(u*ch)*pitch+.018*(1-4*u*u),r*Math.sin(an)];};
    [1,-1].forEach(s=>{const o=P.length/3;for(let i=0;i<=nR;i++)for(let j=0;j<=nC;j++){const p=at(i,j),a=at(Math.min(i+.5,nR),j),c=at(i,Math.min(j+.5,nC)),a0=at(Math.max(i-.5,0),j),c0=at(i,Math.max(j-.5,0));const e=a.map((q,n)=>q-a0[n]),f=c.map((q,n)=>q-c0[n]);
        let n=[f[1]*e[2]-f[2]*e[1],f[2]*e[0]-f[0]*e[2],f[0]*e[1]-f[1]*e[0]];const l=Math.hypot(...n)||1;n=n.map(q=>q/l*s);P.push(p[0],p[1]+s*.002,p[2]);N.push(...n);if(i&&j){const A=o+i*(nC+1)+j,B=A-nC-1;s>0?I.push(B-1,B,A-1,A-1,B,A):I.push(B-1,A-1,B,B,A-1,A);}}});
    b.raw('o',P,N,I,C.gray);},0,k*Math.PI*2/5);};
})();
