// 精細外觀：20' 800 VDC 電力貨櫃與母線（零件與位置同 equipment/power_center.js；內部構造全為 ⚠ 示意）
// 相依：DSX.fine、fine/pod_fine.js
(()=>{
const {C,defs}=DSX.fine,{corrPanel,corr,casting}=DSX.fine.parts;
const L=6.058,H=2.591,W=2.438,B=.15,WH=H-B-.06,HW=WH/2,CD=1.0,CH=2.1,ZF=CD/2;
defs['pc-base']=()=>({key:'pcbase',fn:b=>{[-1,1].forEach(s=>{[1,-1].forEach(q=>b.box(L-.3,.026,.1,C.base,0,q*(B/2-.013),s*(W/2-.05),.005));b.box(L-.3,B-.03,.03,C.base,0,0,s*(W/2-.055));[-1,1].forEach(q=>{b.box(.38,B-.02,.012,C.steelD,q*1.03,0,s*(W/2-.02),.004);b.box(.32,B-.06,.004,C.black,q*1.03,0,s*(W/2-.012));b.box(.07,.07,.008,C.brass,q*2.6,0,s*(W/2-.012),0,'u');});
    for(let x=-2.6;x<2.7;x+=.65)b.box(.012,B-.05,.05,C.base,x,0,s*(W/2-.03));});
  for(let x=-2.6;x<=2.7;x+=.52)b.box(.05,.09,W-.2,C.base,x,0,0);[-1,1].forEach(s=>b.box(.1,B,W-.32,C.base,s*(L/2-.05),0,0,.006));}});
defs['pc-deck']=()=>({key:'pcdeck',fn:b=>{b.box(L-.16,.02,W-.16,C.deck);b.box(L-.4,.008,.9,C.rubber,0,.014,.62,.003);for(let x=-2.7;x<2.8;x+=.08)b.box(.01,.004,.88,C.dark,x,.019,.62,0,'u');}});   // 絕緣墊
defs['pc-post']=(d,p)=>{const sx=d.index<2?-1:1,sz=Math.sign(p.position.z);return{key:'pcpost'+sx+sz,fn:b=>{const o=p.position.y;b.box(.14,H-.24,.14,C.white,0,H/2-o,0,.012);casting(b,.059-o,sx,sz);casting(b,H-.059-o,sx,sz);}};};
defs['pc-roof']=()=>({key:'pcroof',fn:b=>{b.box(L-.3,.03,W-.1,C.liner,0,-.012,0,0,'s');[-1,1].forEach(s=>b.box(L-.34,.07,.09,C.white,0,-.005,s*(W/2-.05),.008,'s'));[-1,1].forEach(s=>b.box(.09,.07,W-.34,C.white,s*(L/2-.05),-.005,0,.008,'s'));
  for(let i=0;i<17;i++){const x=-2.72+i*.34;b.box(.17,.014,W-.3,C.white,x,.01,0,.006,'s');}
  [-1.6,0,1.6].forEach(x=>{b.box(1.1,.03,.09,C.white,x,-.05,.72,.006);b.box(1.03,.006,.06,C.lamp,x,-.067,.72);});}});
defs['pc-back']=()=>({key:'pcback',fn:b=>b.at(0,0,0,()=>corrPanel(b,L-.28,false,WH),0,Math.PI,0)});
const louver=(b,w,h)=>{[-1,1].forEach(s=>{b.box(.06,h,.05,C.white,s*(w/2-.03),0,0,.006,'s');b.box(w,.06,.05,C.white,0,s*(h/2-.03),0,.006,'s');});const n=Math.floor((h-.14)/.062);for(let i=0;i<n;i++)b.at(0,-h/2+.1+i*(h-.17)/(n-1),.0,()=>b.box(w-.12,.056,.004,C.ral,0,0,0,0,'s'),-.75);
  b.quad(w-.1,h-.1,C.steelD,0,0,-.026,'s');};
defs['pc-end']=d=>{const s=d.index?1:-1;return{key:'pcend'+s,fn:b=>b.at(0,0,0,()=>{if(s<0){louver(b,W-.28,WH);b.box(.05,WH-.1,.05,C.white,0,0,.004,.005,'s');}else{corrPanel(b,W-.28,false,WH);b.label('haz800',.24,.62,.35,.042);b.box(.24,.16,.006,C.stain,-.6,.35,.038);b.label('plate',.22,-.6,.35,.0415);
    b.box(.72,.5,.03,C.steelD,0,-HW+.27,.045,.006);}},0,s*Math.PI/2,0)};};
defs['pc-door']=(d,p)=>{const dir=p.userData.dir,w=.95;return{key:'pcdoor'+dir,fn:b=>{b.at(dir*w/2,0,0,()=>{const iw=w-.012;b.fold(corr(iw-.12,.16,.02,.03),-HW+.07,HW-.07,C.white,'s');[-1,1].forEach(s=>{b.box(.065,WH-.01,.05,C.white,s*(iw/2-.032),0,0,.006,'s');b.box(iw,.065,.05,C.white,0,s*(HW-.036),0,.006,'s');b.box(.014,WH-.02,.02,C.rubber,s*(iw/2-.004),0,-.03,0,'s');});
      b.box(iw-.1,WH-.1,.014,C.liner,0,0,-.02,.004,'s');[-.6,0,.6].forEach(y=>b.box(iw-.16,.06,.02,C.white,0,y,-.03,.005,'s'));
      [-.15,.15].forEach(o=>{const lx=o+dir*.1;b.cyl(.0125,WH-.04,C.galv,lx,0,.05,'y',10);[-1,1].forEach(s=>b.box(.055,.05,.03,C.galv,lx,s*(HW-.035),.043,.005));[-.8,-.3,.3,.8].forEach(y=>b.box(.055,.03,.03,C.galv,lx,y,.038,.005));b.box(.22,.028,.012,C.galv,lx-dir*.1,-.15,.062,.004);b.box(.045,.055,.03,C.steelD,lx-dir*.19,-.15,.047,.006);});
      b.box(.25,.25,.006,C.stain,-dir*.2,.45,.026);b.label('haz35',.24,-dir*.2,.45,.0295);});
    [-.4,-.14,.14,.4].forEach(f=>{b.cyl(.014,.12,C.steelD,dir*.012,f*WH,.032,'y',10);b.box(.1,.09,.012,C.galv,dir*.065,f*WH,.027,.004);});}};};
defs['pc-front']=d=>d.index===2?{key:'pcfV',fn:b=>louver(b,.838,WH)}:{key:'pcfS',fn:b=>{corrPanel(b,1.116,false,WH);b.box(.98,.42,.016,C.dark,0,.32,.043,.005,'s');b.label('sst',.96,0,.32,.052,'ls');}};
// ---- 盤體：框、門縫、頂底座 ----
function cab(b,w,c,doorC,seams=[]){b.box(w-.004,CH-.1,CD-.03,c,0,.05,-.012,.006);b.box(w-.02,.09,CD-.06,C.dark,0,-CH/2+.045,-.012);b.box(w-.03,CH-.15,.018,doorC,0,.05,ZF-.022,.006);
  seams.forEach(y=>b.box(w-.03,.006,.004,C.black,0,y,ZF-.012));[-.75,.05,.8].forEach(y=>b.cyl(.007,.07,C.steelD,-w/2+.016,y,ZF-.01,'y',8));b.box(.2,.02,.2,C.dark,0,CH/2+.01,-.1,.004);
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(([p,q])=>b.ring(.022,.006,C.bolt,p*(w/2-.06),CH/2+.02,q*.4,12,5,'u'));}
const lh=(b,x,y,z)=>{b.box(.024,.14,.012,C.dark,x,y,z,.004);b.box(.012,.09,.018,C.stain,x,y,z+.01,.003);};
const Z=ZF-.0125;
defs['pc-mv']=()=>({key:'pcmv',fn:b=>{cab(b,1.0,C.gray,C.ral,[.36,-.42]);
  b.label('mv',.36,-.24,.93,Z+.001);b.box(.2,.24,.03,C.dark,-.25,.68,Z+.012,.006);b.label('hmi',.17,-.25,.72,Z+.0285);for(let i=0;i<4;i++)b.cyl(.01,.008,C.gray,-.31+i*.04,.6,Z+.03,'z',10);   // 保護電驛
  [0,1,2].forEach(i=>{b.box(.1,.1,.014,C.dark,.08+i*.125,.82,Z+.005,.004);b.quad(.084,.084,C.white,.08+i*.125,.82,Z+.0125);b.at(.08+i*.125,.8,Z+.014,()=>b.box(.004,.05,.001,C.redP,0,.02,0),0,0,.5-i*.3);
    b.cyl(.016,.014,[C.ledR,C.ledG,C.ledA][i],.08+i*.125,.66,Z+.008,'z',14);});b.cyl(.03,.03,C.dark,.2,.54,Z+.014,'z',16);b.box(.012,.05,.02,C.stain,.2,.54,Z+.035,.003);
  b.label('mvsld',.26,-.25,.06,Z+.001);b.box(.24,.34,.01,C.black,.18,.06,Z+.003,.004);b.box(.22,.32,.004,C.screen,.18,.06,Z+.008);b.cyl(.024,.02,C.steelD,.38,-.2,Z+.008,'z',12);lh(b,.42,.12,Z+.006);
  b.label('haz35',.17,-.25,-.7,Z+.001);for(let i=0;i<9;i++)b.box(.4,.008,.006,C.black,.17,-.86+i*.022,Z+.001);lh(b,.42,-.62,Z+.006);
  [-.25,0,.25].forEach(z=>b.lathe([[.05,0],[.08,.02],[.05,.04],[.08,.06],[.05,.08],[.075,.1],[.045,.12],[.02,.14]],C.tank,-.3,CH/2,z,'y',14));}});   // 套管
defs['pc-mv-entry']=()=>({key:'pcmvin',fn:b=>[-.25,0,.25].forEach(z=>{b.cyl(.04,.5,C.orange,0,0,z,'y',14);b.lathe([[.04,-.05],[.066,-.05],[.066,-.02],[.056,.02],[.04,.05]],C.steelD,0,.06,z,'y',14);})});
defs['pc-sst']=d=>({key:'pcsst'+d.index,fn:b=>{cab(b,.72,C.dark,C.base,[]);b.label('sst'+d.index,.3,-.14,.93,Z+.001);b.box(.13,.1,.012,C.black,.22,.93,Z+.004,.004);b.quad(.11,.05,C.screen,.22,.94,Z+.0105);
  for(let r=0;r<6;r++){const y=.71-r*.262;b.box(.65,.245,.03,C.steelD,0,y,Z+.008,.006);b.box(.63,.225,.01,C.dark,0,y,Z+.022,.004);   // 功率模組抽屜
    for(let k=0;k<3;k++){const x=-.2+k*.155;b.cyl(.066,.006,C.black,x,y+.012,Z+.028,'z',18);[.02,.042,.063].forEach(R=>b.ring(R,.0025,C.stain,x,y+.012,Z+.033,18,4,R>.05?'o':'u'));b.cyl(.012,.008,C.steelD,x,y+.012,Z+.033,'z',10);}
    [-1,1].forEach(s=>{b.box(.012,.12,.014,C.stain,s*.293,y,Z+.055,.004);[-1,1].forEach(q=>b.box(.012,.012,.03,C.stain,s*.293,y+q*.054,Z+.04));});
    b.quad(.012,.012,C.ledG,.225,y+.06,Z+.0275);b.quad(.012,.012,C.ledB,.25,y+.06,Z+.0275);b.box(.045,.05,.02,C.orange,.238,y-.03,Z+.034,.004);for(let i=0;i<14;i++)b.quad(.024,.006,C.black,-.27+i*.034,y-.092,Z+.0275);}
  for(let i=0;i<8;i++)b.box(.6,.008,.004,C.black,0,-.86+i*.018,Z+.001);}});
defs['pc-dc']=()=>({key:'pcdc',fn:b=>{cab(b,.8,C.gray,C.ral,[.78]);b.label('dc',.32,-.18,.92,Z+.001);b.label('haz800',.13,.24,.92,Z+.001);
  for(let r=0;r<6;r++)for(let c=0;c<2;c++){const x=-.18+c*.36,y=.62-r*.262;b.box(.33,.235,.012,C.gray,x,y,Z+.003,.004);b.box(.2,.19,.05,C.dark,x-.04,y,Z+.025,.008);b.box(.05,.09,.01,C.black,x-.04,y,Z+.052);b.box(.026,.05,.045,C.redP,x-.04,y+(r+c)%5*.0+.012,Z+.07,.005);   // 塑殼斷路器
    b.quad(.05,.03,C.white,x+.11,y+.05,Z+.0096);b.cyl(.009,.01,C.ledG,x+.1,y-.02,Z+.012,'z',10);b.cyl(.009,.01,C.ledR,x+.13,y-.02,Z+.012,'z',10);}}});
defs['pc-ctl']=()=>({key:'pcctl',fn:b=>{cab(b,.52,C.gray,C.ral,[]);b.box(.4,.3,.016,C.dark,0,.7,Z+.006,.006);b.label('hmi',.36,0,.7,Z+.0145);b.label('ctl',.3,0,.44,Z+.001);
  [C.ledG,C.ledB,C.ledA,C.ledR].forEach((c,i)=>b.cyl(.013,.014,c,-.12+i*.08,.27,Z+.008,'z',12));b.cyl(.03,.03,C.yellow,-.1,.14,Z+.012,'z',16);b.cyl(.024,.05,C.redP,-.1,.14,Z+.03,'z',16);b.cyl(.02,.03,C.dark,.08,.14,Z+.014,'z',14);
  for(let r=0;r<4;r++){b.box(.42,.13,.014,C.dark,0,-.1-r*.16,Z+.005,.004);for(let i=0;i<8;i++){b.quad(.03,.06,C.gray,-.17+i*.048,-.1-r*.16,Z+.0125);b.quad(.005,.005,i%3?C.ledG:C.ledA,-.17+i*.048,-.055-r*.16,Z+.0128);}}
  for(let i=0;i<8;i++)b.box(.36,.007,.004,C.black,0,-.86+i*.02,Z+.001);lh(b,.21,.2,Z+.006);}});
// 梯型電纜架＋電纜下引至各盤（座標以電纜架中心為原點）
defs['pc-tray']=()=>({key:'pctray',fn:b=>{const l=4.9;[-1,1].forEach(s=>b.box(l,.07,.012,C.galv,0,.02,s*.21,.002));for(let x=-l/2+.05;x<l/2;x+=.22)b.box(.025,.014,.42,C.galv,x,-.005,0);
  const mv=[-2.33,...[0,1,2].map(k=>-1.41+k*.76)],dn=y=>-.17;
  for(let i=0;i<3;i++)b.cable([[-2.3,-.17,-.16+i*.05],[-2.3,.03,-.16+i*.05],[.85,.03,-.16+i*.05]],.021,C.orange);
  for(let k=0;k<4;k++){const x=-1.41+k*.76;[0,1,2].forEach(i=>b.cable([[x-.2+i*.04,.035,-.1],[x-.2+i*.04,.04,-.24],[x-.2+i*.04,-.17,-.24]],.013,C.orange));
    [[.06,C.redP],[.1,C.black]].forEach(([o,c])=>b.cable([[x+o,-.17,.15],[x+o,.03,.15],[x+o+.25,.03,o<.1?.06:.13]],.02,c));}
  [[.04,C.redP],[.075,C.redP],[.115,C.black],[.15,C.black]].forEach(([z,c])=>b.cable([[-1.2,.03,z],[1.71,.03,z],[1.71,-.17,z]],.02,c));
  [-2,-.7,.7,2].forEach(x=>{[-1,1].forEach(s=>b.cyl(.006,.13,C.stain,x,.03,s*.23,'y',8));b.box(.04,.03,.5,C.galv,x,-.03,0,.003);});for(let x=-1.9;x<1.9;x+=.55)b.box(.012,.05,.36,C.dark,x,.03,0,.002);}});
defs['pc-dc-out']=()=>({key:'pcout',fn:b=>{b.box(.29,.44,.86,C.ral,0,0,0,.01);b.at(.0,0,.431,()=>{b.box(.23,.36,.006,C.white,0,0,.002,.003);b.label('haz800',.13,0,.03,.0055);});[-.24,.24].forEach(z=>{b.box(.04,.24,.4,C.steelD,.16,-.34+.0,z,.006);});
  b.box(.012,.38,.8,C.steelD,-.145,0,0,.003);[-.38,.38].forEach(z=>[-.18,0,.18].forEach(y=>b.cyl(.01,.012,C.bolt,.148,y,z,'x',6,'u')));}});
defs['pc-fan']=()=>({key:'pcfan',fn:b=>{b.box(.94,.05,.94,C.white,0,.025,0,.008);b.box(.86,.2,.86,C.ral,0,.14,0,.01);[-1,1].forEach(s=>{for(let i=0;i<5;i++){b.box(.7,.012,.006,C.black,0,.075+i*.032,s*.431);b.box(.006,.012,.7,C.black,s*.431,.075+i*.032,0);}});
  b.lathe([[.4,.24],[.38,.27],[.375,.33],[.4,.36],[.41,.36],[.41,.35],[.395,.32],[.42,.245]],C.steelD,0,0,0,'y',28,'o',true);b.cyl(.375,.01,C.black,0,.245,0,'y',28);b.at(0,.365,0,()=>{for(let k=1;k<=6;k++)b.ring(.062*k,.003,C.stain,0,0,(1-k/6)*.02,24,4);},-Math.PI/2);for(let k=0;k<4;k++)b.at(0,.368,0,()=>b.box(.76,.005,.007,C.stain),0,k*Math.PI/4);
  b.lathe([[0,.25],[.07,.25],[.07,.32],[0,.33]],C.motor,0,0,0,'y',16);for(let k=0;k<6;k++)b.at(0,.29,0,()=>b.box(.28,.006,.11,C.gray,.21,0,0,.002),0,k*Math.PI/3,0);}});
// 雙母線：封閉式匯流排槽、接頭夾板、支架；長度沿本地 x，中心在原點（y=.1）
defs.busbar=()=>({key:'busbar',fn:b=>{const l=3.5;[-.24,.24].forEach(z=>{b.box(l,.15,.3,C.ral,0,0,z,.008);[-1,1].forEach(s=>{b.box(l,.022,.34,C.white,0,s*.08,z,.004);});for(let x=-l/2+.12;x<l/2;x+=.09)b.box(.012,.11,.004,C.gray,x,0,z+.151);
    [-1.75,-.58,.58,1.75].forEach(x=>{b.box(.14,.2,.37,C.steelD,x,0,z,.008);[-.05,.05].forEach(y=>[-.03,.03].forEach(o=>b.cyl(.011,.016,C.bolt,x+o,y,z+Math.sign(z)*.19,'z',6,'u')));b.cyl(.02,.02,C.redP,x,.11,z,'y',6);});});
  [-1.2,0,1.2].forEach(x=>{b.box(.06,.02,1.0,C.galv,x,-.098,0,.003);});b.at(1.05,0,.392,()=>b.label('haz800',.12,0,0,.012));}});
})();
