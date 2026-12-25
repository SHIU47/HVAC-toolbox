// 施工機具（部署動畫用，低面數）：全部以車頭朝 +x、原點在地面中心建模
// DSX.fine.Fleet：每種機具一個 InstancedMesh，每格重填位置 → begin()、put(名稱, 矩陣)、end()
// 機型、尺寸為 ⚠ 示意
// 相依：DSX.fine（kit.js）
(()=>{
const F=DSX.fine,{C}=F;
const add=(k,v)=>{v.rgb=new THREE.Color(v[0]).convertSRGBToLinear();C[k]=v;};
add('cat',['#f0ac12',.1,.5]);add('catD',['#b97f08',.1,.55]);add('crRed',['#c9261d',.1,.45]);add('cabB',['#1f5fa8',.15,.4]);add('tire',['#1a1b1d',0,.9]);add('glassV',['#22303c',.4,.15]);
add('conc',['#a9a7a0',0,.9]);add('soil',['#7a5a3a',0,1]);add('soilD',['#4a3422',0,1]);add('vest',['#c8f000',0,.7,.15]);add('vestO',['#ff6a13',0,.7,.1]);add('skin',['#c99470',0,.8]);add('jean',['#2b3b57',0,.9]);add('helm',['#fafafa',0,.4]);add('wood',['#a9824f',0,.9]);add('beacon',['#ffa416',0,.4,1.6]);add('asph',['#3a3d41',0,.95]);add('gravel',['#8a8880',0,1]);add('porc',['#7c3f2c',.05,.35]);add('poly',['#8b95a0',.05,.5]);add('alu',['#c3c9cf',.8,.35]);
const wheel=(b,x,z,r=.5,w=.34)=>{b.cyl(r,w,C.tire,x,r,z,'z',14);b.cyl(r*.55,w+.02,C.alu,x,r,z,'z',10);};
const axle=(b,x,r=.5,tw=1.02)=>[-1,1].forEach(s=>wheel(b,x,s*tw,r,.42));
const track=(b,l,h,w,z)=>{b.box(l-h,h,w,C.tire,0,h/2,z,.04);[-1,1].forEach(s=>b.cyl(h/2,w,C.tire,s*(l-h)/2,h/2,z,'z',12));for(let i=0;i<Math.round(l/.45);i++)b.box(.12,.05,w+.04,C.steelD,-l/2+.3+i*.45,h,z);const n=Math.round(l/1.0);for(let i=0;i<n;i++)b.cyl(h*.24,w+.06,C.steelD,-(l-h)/2+(l-h)*i/(n-1),h*.36,z,'z',10);};
// 格構：a→b 四主材＋斜材
const lattice=(b,a,c,w0,w1,n,col,r=.045)=>{const A=F.V(...a),B=F.V(...c),d=B.clone().sub(A).normalize(),u=Math.abs(d.y)>.7?F.V(1,0,0):F.V(0,0,1),q=d.clone().cross(u).normalize();const uu=q.clone().cross(d).normalize();
  const P=(t,i)=>{const w=(w0+(w1-w0)*t)/2,[s,k]=[[-1,-1],[1,-1],[1,1],[-1,1]][i%4];return A.clone().lerp(B,t).addScaledVector(uu,s*w).addScaledVector(q,k*w).toArray();};
  for(let i=0;i<4;i++)b.tube([P(0,i),P(1,i)],r,col,0,4,'o',false);for(let k=0;k<n;k++)for(let i=0;i<4;i++){b.tube(k%2?[P(k/n,i),P((k+1)/n,i+1)]:[P(k/n,i+1),P((k+1)/n,i)],r*.55,col,0,3,'o',false);b.tube([P((k+1)/n,i),P((k+1)/n,i+1)],r*.5,col,0,3,'o',false);}};
F.lattice=lattice;
const D={
  // 曳引車（車長 6 m）與 40' 骨架拖車（12.4 m）。板面高 1.10 m：＋HC 貨櫃 2.896 ＝ 4.0 m，符合道路交通安全規則第 79 條大型車高度上限
  tractor(b,c=C.cabB){b.box(6,.28,.9,C.dark,0,.85,0);b.box(2.1,2.3,2.4,c,1.85,2.0,0,.12);b.box(.08,.8,2.1,C.glassV,2.9,2.45,0);[-1,1].forEach(s=>{b.box(1.0,.7,.04,C.glassV,2.1,2.5,s*1.2);b.box(.3,.5,.16,C.dark,2.95,2.3,s*1.36);b.box(1.1,.5,.4,C.alu,.1,.75,s*1.0,.06);b.box(.06,.16,.3,C.lamp,2.93,1.05,s*.85);b.cyl(.07,1.5,C.alu,.7,2.5,s*.9,'y',8);});
    b.box(.2,.5,2.4,C.dark,2.85,.75,0,.04);b.box(1.6,.5,2.2,c,1.7,3.35,0,.16);axle(b,2.0);axle(b,-1.0);axle(b,-2.3);b.cyl(.5,.06,C.steelD,-1.6,1.02,0,'y',14);b.cyl(.09,.12,C.beacon,1.2,3.68,0,'y',8);},
  trailer(b){[-1,1].forEach(s=>{b.box(12.3,.24,.16,C.crRed,0,.97,s*.5);b.box(.05,.14,.3,C.ledR,-6.17,.8,s*.85);b.box(.1,.7,.1,C.steelD,3.0,.6,s*.8);b.box(4.6,.34,.05,C.galv,-.4,.6,s*1.15);[-6.02,6.02].forEach(x=>b.box(.16,.1,.16,C.steelD,x,1.13,s*1.12));});for(let x=-6;x<=6.1;x+=1.5)b.box(.14,.12,2.36,C.crRed,x,1.04,0);[-6.05,6.05].forEach(x=>b.box(.2,.16,2.44,C.crRed,x,1.02,0));[-2.4,-3.7,-5].forEach(x=>axle(b,x,.43));},
  // 150 t 級履帶吊車，依 SANY SCC1500A-1 原廠資料：履帶寬 0.95 m、履帶總成 7.86 × 1.32 m（14.4 t／條）、尾部迴轉半徑 5.86 m、
  // 後配重 61.3 t、主臂 37 m ＝ 底節 8＋9＋9＋3＋頂節 8。拆成運輸單元，部署動畫的組裝階段逐件安裝
  crTrack(b){track(b,7.86,1.32,.95,0);},
  crCar(b){b.box(3,.7,4.2,C.crRed,0,.85,0,.06);b.cyl(1.2,.35,C.steelD,0,1.35,0,'y',20);[-1,1].forEach(s=>b.box(1.2,.8,2.2,C.dark,s*2.0,.85,0,.05));},
  cwt(b){[0,1].forEach(i=>b.box(1.5,.36,4.6,i?C.steelD:C.dark,-5.1,1.95+i*.38,0,.04));},
  bs8(b){lattice(b,[0,0,0],[4,0,0],.6,1.6,3,C.crRed,.075);lattice(b,[4,0,0],[8,0,0],1.6,1.6,2,C.crRed,.075);},
  bs9(b){lattice(b,[0,0,0],[9,0,0],1.6,1.6,5,C.crRed,.075);},
  bs3(b){lattice(b,[0,0,0],[3,0,0],1.6,1.6,2,C.crRed,.075);},
  bst(b){lattice(b,[0,0,0],[3,0,0],1.6,1.6,2,C.crRed,.075);lattice(b,[3,0,0],[8,0,0],1.6,.5,4,C.crRed,.075);b.cyl(.36,.5,C.dark,8,0,0,'z',14);},
  mat(b){b.box(4.8,.2,1.14,C.wood,0,.1,0,.02);[-1.9,0,1.9].forEach(x=>b.box(.1,.22,1.16,C.steelD,x,.1,0));},
  crib(b){for(let i=0;i<6;i++)b.box(i%2?.2:1.5,.2,i%2?1.5:.2,C.wood,0,.1+i*.24,0);[-.6,.6].forEach(q=>b.box(.2,1.3,.2,C.wood,q,.65,q));},
  jackleg(b){b.cyl(.13,1.4,C.alu,0,.7,0,'y',10);b.box(.8,.1,.8,C.steelD,0,.05,0);},
  pend(b){b.cyl(.04,1,C.steelD,0,-.5,0,'y',5);},                                             // 單位長度拉索
  tagl(b){b.cyl(.018,1,C.wood,0,-.5,0,'y',4);},
  crTop(b){b.box(6.2,.5,2.9,C.crRed,-1.6,1.85,0,.05);b.box(3.4,1.7,2.7,C.white,-1.7,2.95,0,.08);b.box(1.9,1.9,1.1,C.crRed,1.1,2.9,1.55,.08);b.box(.05,1.1,.9,C.glassV,2.07,3.15,1.55);b.box(1.2,.9,.04,C.glassV,1.2,3.2,2.12);
    lattice(b,[-1.8,3.7,0],[-3.6,8.2,0],1.2,.7,4,C.steelD,.06);b.cyl(.42,2.2,C.steelD,-.8,2.6,0,'z',14);b.cyl(.09,.14,C.beacon,-1,3.95,.9,'y',8);},
  // 輔助汽車吊（組裝用）；tcBoom 長 10 m，沿 x 縮放
  tcBase(b){b.box(9.6,.5,2.4,C.cat,0,1.1,0,.05);b.box(1.6,1.2,2.4,C.cat,5.2,1.35,0,.1);b.box(.06,.6,2.1,C.glassV,6.02,1.5,0);[4.2,2.9,-2.2,-3.6].forEach(x=>axle(b,x,.52));[-1,1].forEach(s=>[3.6,-4.4].forEach(x=>{b.box(.3,.25,2.6,C.catD,x,.9,s*1.8);b.cyl(.09,.9,C.alu,x,.5,s*3.0,'y',8);b.box(.9,.1,.9,C.wood,x,.05,s*3.0);}));b.cyl(.9,.3,C.steelD,-1,1.5,0,'y',16);},
  tcTop(b){b.box(4,.9,2.3,C.cat,-.8,2.1,0,.08);b.box(1.7,1.4,.9,C.cat,.9,2.4,.95,.08);b.box(1.72,.8,.92,C.glassV,.9,2.6,.95);b.box(.9,1.2,2.4,C.catD,-3,2.1,0,.06);},
  tcBoom(b){b.box(5,.7,.6,C.cat,2.5,0,0,.05);b.box(3,.55,.46,C.cat,6.3,0,0,.04);b.box(2.4,.42,.34,C.cat,8.8,0,0,.03);},
  lowbed(b){[-1,1].forEach(s=>b.box(9,.22,.3,C.crRed,.2,.62,s*.9));b.box(9,.1,2.8,C.wood,.2,.72,0);b.box(3,.3,2.4,C.crRed,5.4,1.0,0,.04);b.box(3.2,.3,2.4,C.crRed,-5.2,.95,0,.04);[-4.2,-5.3,-6.4].forEach(x=>axle(b,x,.42));},
  // 高空作業車（角件上鎖用）：底盤與單位長度的臂、工作籃
  mewp(b){b.box(2.4,.5,1.7,C.cabB,0,.65,0,.05);[-.8,.8].forEach(x=>[-1,1].forEach(s=>wheel(b,x,s*.8,.38,.28)));b.box(1.8,.6,1.2,C.cabB,-.2,1.2,0,.06);},
  beam(b){b.box(1,.26,.22,C.cabB,.5,0,0);},
  basket(b){b.box(1.1,.06,.9,C.galv,0,0,0);[-.52,.52].forEach(x=>[-.42,.42].forEach(z=>b.cyl(.025,1.1,C.cat,x,.55,z,'y',5)));[.55,1.1].forEach(y=>{[-.42,.42].forEach(z=>b.box(1.08,.04,.04,C.cat,0,y,z));[-.52,.52].forEach(x=>b.box(.04,.04,.88,C.cat,x,y,0));});},
  // 混凝土泵車：臂段用單位長度梁
  pump(b){b.box(9,.4,1.2,C.dark,0,.95,0);b.box(1.9,1.9,2.4,C.white,3.8,1.95,0,.1);b.box(.06,.8,2.1,C.glassV,4.77,2.3,0);b.box(3.6,.9,2.0,C.crRed,-1.6,1.6,0,.06);b.cyl(.5,1.6,C.crRed,1.6,2.0,0,'y',14);b.box(1.2,.9,1.8,C.steelD,-4.6,1.0,0,.05);[-1,1].forEach(s=>[1.6,-3.4].forEach(x=>{b.box(.25,.25,2,C.crRed,x,.8,s*1.9);b.box(.7,.1,.7,C.wood,x,.05,s*2.8);b.cyl(.08,.8,C.alu,x,.45,s*2.8,'y',8);}));axle(b,3.4,.52);axle(b,-1.8,.52);axle(b,-3.0,.52);},
  pbeam(b){b.box(1,.34,.3,C.white,.5,0,0);b.cyl(.07,1,C.crRed,.5,.25,0,'x',7);},
  tanker(b){b.box(8.4,.3,1,C.dark,0,.95,0);b.box(1.8,2.0,2.4,C.white,3.4,2.0,0,.1);b.box(.06,.8,2.1,C.glassV,4.31,2.35,0);b.lathe([[0,-3],[.9,-2.95],[1.12,-2.7],[1.12,2.7],[.9,2.95],[0,3]],C.alu,-.9,2.25,0,'x',20);b.box(1.4,1.4,1.2,C.cabB,-4.6,1.1,0,.06);axle(b,3.0,.52);axle(b,-2.0,.52);axle(b,-3.2,.52);},
  skid(b){[-1.6,1.6].forEach(x=>{b.box(.35,.3,9.4,C.steelD,x,0,0);[-4.2,-1.4,1.4,4.2].forEach(z=>b.box(.5,.28,.5,C.wood,x,-.28,z));});b.cyl(.12,1.4,C.alu,0,.25,-4.4,'z',10);b.box(3.6,.2,.3,C.cat,0,.1,-4.9);},
  washer(b){b.box(9,.12,4.6,C.steelD,0,.06,0);for(let i=0;i<16;i++)b.box(.12,.16,4.4,C.galv,-4.1+i*.55,.12,0);[-1,1].forEach(s=>{b.box(8.4,1.1,.12,C.cabB,0,.65,s*2.3);for(let i=0;i<9;i++)b.cyl(.03,.3,C.alu,-3.8+i*.95,.7,s*2.15,'z',5);});b.box(2.2,1.6,1.4,C.cabB,6,.8,3.4,.05);},
  rope(b){[-.12,.12].forEach(z=>b.cyl(.035,1,C.black,0,-.5,z,'y',5));},                                    // 單位長度，往下
  hook(b){b.box(.7,.9,.5,C.cat,0,-.45,0,.08);b.cyl(.09,.5,C.steelD,0,-1.1,0,'y',8);b.ring(.16,.05,C.steelD,0,-1.45,0,12,5);},
  // 40'／20' 吊架：上方四索匯到鉤，下方短索到角件（原點＝吊點，貨櫃頂在 -5 m）
  spread40(b){sp(b,5.9);},spread20(b){sp(b,2.9);},
  dozer(b){[-1,1].forEach(s=>track(b,4.6,1.05,.6,s*1.0));b.box(3.3,1.0,1.4,C.cat,.3,1.45,0,.08);b.box(1.5,1.35,1.6,C.cat,-.8,2.45,0,.08);b.box(1.52,.75,1.62,C.glassV,-.8,2.6,0);b.box(1.7,.12,1.9,C.catD,-.8,3.18,0,.03);b.cyl(.07,.8,C.dark,1.1,2.3,.3,'y',8);[-1,1].forEach(s=>b.box(2.6,.2,.16,C.catD,1.6,.7,s*1.42));b.box(.14,1.25,3.9,C.cat,3.0,.68,0,.04);b.box(.2,.12,3.95,C.steelD,3.05,.08,0);b.cyl(.08,.1,C.beacon,-.8,3.28,0,'y',8);},
  berm(b){for(let i=0;i<7;i++)b.lathe([[1.1-.06*(i%3),0],[.7,.5+.12*(i%2)],[0,.85+.1*(i%3)]],C.soil,0,0,-1.8+i*.6,'y',7);},
  exBase(b){[-1,1].forEach(s=>track(b,4.4,.95,.6,s*1.2));b.box(1.8,.4,2,C.dark,0,.8,0);b.cyl(.7,.25,C.steelD,0,1.05,0,'y',16);},
  exTop(b){b.box(3.6,1.0,2.7,C.cat,-.7,1.7,0,.1);b.box(1.1,1.0,2.7,C.catD,-2.2,1.75,0,.12);b.box(1.6,1.7,1.0,C.cat,.55,2.35,.85,.08);b.box(1.62,.95,1.02,C.glassV,.55,2.6,.85);b.cyl(.08,.1,C.beacon,-.6,2.3,-.6,'y',8);},
  exBoom(b){b.box(3.2,.5,.42,C.cat,1.5,.25,0,.05);b.at(3.0,.25,0,()=>b.box(2.7,.42,.4,C.cat,1.2,0,0,.05),0,0,-.45);b.cyl(.09,2.2,C.alu,1.4,-.3,0,'x',8);},
  exStick(b){b.box(2.7,.36,.32,C.cat,1.2,0,0,.05);b.cyl(.07,1.6,C.alu,1.0,.3,0,'x',8);},
  exBucket(b){b.box(.9,.08,1.1,C.steelD,.45,-.35,0);b.box(.08,.75,1.1,C.steelD,.0,0,0);[-1,1].forEach(s=>b.box(.8,.55,.06,C.steelD,.35,-.1,s*.55));for(let i=0;i<5;i++)b.box(.2,.05,.08,C.alu,.98,-.35,-.44+i*.22);b.lathe([[.42,0],[.3,.25],[0,.35]],C.soilD,.4,-.3,0,'y',8);},
  dump(b){b.box(7.6,.3,1,C.dark,0,.95,0);b.box(1.9,1.9,2.4,C.cat,2.8,1.95,0,.1);b.box(.06,.8,2.1,C.glassV,3.76,2.3,0);[-1,1].forEach(s=>b.box(1,.65,.04,C.glassV,2.9,2.35,s*1.21));[-1,1].forEach(s=>b.box(4.8,1.3,.1,C.catD,-1.1,1.95,s*1.15));b.box(.1,1.5,2.4,C.catD,1.3,2.05,0);b.box(4.8,.14,2.4,C.catD,-1.1,1.3,0);axle(b,2.6,.55);axle(b,-1.4,.55);axle(b,-2.8,.55);},
  load(b){for(let i=0;i<4;i++)b.lathe([[1.0,0],[.6,.5],[0,.75]],C.soil,-2.7+i*1.05,2.05,0,'y',9);},
  roller(b){b.box(2.6,.8,1.6,C.cat,-.9,1.35,0,.1);b.box(1.3,1.2,1.5,C.glassV,-.5,2.3,0,.05);b.box(1.6,.1,1.8,C.cat,-.5,2.98,0,.03);b.cyl(.75,2.0,C.steelD,1.7,.75,0,'z',22);[-1,1].forEach(s=>{b.box(2.0,.22,.14,C.catD,1.1,.95,s*1.12);wheel(b,-1.5,s*.85,.7,.5);});b.cyl(.08,.1,C.beacon,-.5,3.1,0,'y',8);},
  paver(b){[-1,1].forEach(s=>track(b,3.6,.8,.5,s*1.1));b.box(4.4,1.2,2.5,C.cat,0,1.5,0,.08);b.box(1.6,.9,3.0,C.catD,2.9,1.0,0,.05);b.box(1.0,.5,7.6,C.steelD,-2.9,.35,0,.04);b.box(2.2,.1,2.6,C.white,-.3,3.3,0,.03);[-1,1].forEach(s=>[-1.2,.6].forEach(x=>b.cyl(.04,1.2,C.dark,x,2.7,s*1.15,'y',6)));},
  mixer(b){b.box(7.6,.3,1,C.dark,0,.95,0);b.box(1.8,2.0,2.4,C.white,2.9,2.0,0,.1);b.box(.06,.8,2.1,C.glassV,3.81,2.35,0);b.at(-.9,2.45,0,()=>{b.lathe([[.45,-2.6],[.75,-2.2],[1.18,-.4],[1.18,.7],[.7,2.0],[0,2.1]],C.ral,0,0,0,'x',18);b.lathe([[1.19,-.3],[1.2,-.1],[1.2,.1],[1.19,.3]],C.crRed,0,0,0,'x',18);},0,0,-.18);b.box(.9,.1,.5,C.steelD,-4.1,1.6,0);axle(b,2.6,.52);axle(b,-1.5,.52);axle(b,-2.8,.52);},
  // 變壓器重車：曳引＋12 軸線液壓板車（板面 1.15 m）
  hauler(b){for(let i=0;i<12;i++){const x=-8.3+i*1.5;[-1.45,-.65,.65,1.45].forEach(z=>wheel(b,x,z,.38,.3));}b.box(18,.35,3.4,C.cat,0,.97,0,.04);b.box(1.6,.5,1.2,C.steelD,9.6,.95,0);},
  pickup(b){b.box(4.9,.55,1.9,C.white,0,.85,0,.1);b.box(1.9,.75,1.75,C.white,.2,1.45,0,.12);b.box(1.92,.45,1.77,C.glassV,.2,1.5,0);[-1.5,1.55].forEach(x=>[-1,1].forEach(s=>wheel(b,x,s*.85,.38,.24)));b.cyl(.08,.1,C.beacon,.2,1.9,0,'y',8);},
  signal(b){D.worker(b);b.box(.27,.5,.47,C.vestO,0,1.16,0,.03);b.lathe([[.175,0],[.155,.1],[.08,.165],[0,.175]],C.crRed,0,1.665,0,'y',12);b.at(.1,1.35,.3,()=>b.box(.1,.1,.6,C.vestO,0,0,.25),-.5);},
  worker(b){[-1,1].forEach(s=>{b.box(.14,.82,.16,C.jean,0,.41,s*.1);b.box(.11,.58,.12,C.vest,0,1.12,s*.29);b.cyl(.05,.1,C.skin,0,.8,s*.29,'y',6);});b.box(.24,.62,.44,C.vest,0,1.13,0,.03);b.box(.25,.07,.45,C.alu,0,1.1,0);b.cyl(.11,.22,C.skin,0,1.58,0,'y',10);b.lathe([[.17,0],[.15,.1],[.08,.16],[0,.17]],C.helm,0,1.66,0,'y',12);},
  cone(b){b.box(.4,.04,.4,C.dark,0,.02,0);b.lathe([[.15,.04],[.03,.7],[0,.7]],C.vestO,0,0,0,'y',10);b.lathe([[.112,.26],[.08,.42]],C.white,.0,0,0,'y',10);},
  stake(b){b.box(.06,1.3,.06,C.wood,0,.65,0);b.box(.42,.26,.02,C.vestO,.22,1.16,0);},
  tripod(b){[0,1,2].forEach(i=>b.tube([[Math.cos(i*2.1)*.5,0,Math.sin(i*2.1)*.5],[0,1.35,0]],.025,C.wood,0,5));b.box(.22,.28,.2,C.cat,0,1.5,0,.03);b.cyl(.05,.24,C.dark,0,1.52,0,'x',10);},
  reel(b){[-1,1].forEach(s=>{b.cyl(1.25,.08,C.wood,0,1.35,s*.7,'z',20);b.box(1.9,.12,.12,C.steelD,0,.06,s*.95);b.tube([[-.8,.1,s*.95],[0,1.35,s*.95],[.8,.1,s*.95]],.05,C.steelD,0,5);});b.cyl(.95,1.36,C.black,0,1.35,0,'z',20);},
  bundle(b){for(let i=0;i<3;i++)for(let k=0;k<3-i;k++)b.box(5,.28,.3,C.galv,0,-4.6+i*.3,(k-(2-i)/2)*.36);[-1,1].forEach(s=>b.tube([[s*2,-4.0,0],[0,0,0]],.03,C.black,0,4,'o',false));},
  cabin(b){b.box(6,2.6,2.44,C.ral,0,1.3,0,.05);b.box(6.04,.3,2.48,C.cabB,0,2.45,0);[-1.8,0,1.8].forEach(x=>b.box(1.0,.9,.05,C.glassV,x,1.55,1.23));b.box(.85,2.0,.05,C.white,-2.6,1.05,1.23);},
};
function sp(b,h){[-1,1].forEach(s=>{b.box(h*2,.22,.18,C.cat,0,-3.2,s*1.05);b.box(.18,.18,2.1,C.cat,s*h,-3.2,0);[-1,1].forEach(q=>{b.tube([[s*h*.85,-3.1,q*1.05],[0,0,0]],.03,C.black,0,4,'o',false);b.tube([[s*h,-3.25,q*1.1],[s*h,-4.95,q*1.15]],.03,C.black,0,4,'o',false);});});}
D.tractorR=b=>D.tractor(b,C.crRed);D.tractorW=b=>D.tractor(b,C.white);
F.vehicle=D;
F.Fleet=class{
  constructor(parent){this.g=parent;this.p={};}
  put(name,m){let p=this.p[name];
    if(!p||p.n>=p.cap){const cap=p?p.cap*2:16;const geo=(F.make('veh-'+name,D[name]),F.geoOf('veh-'+name).find(q=>q.k==='o').g);const im=new THREE.InstancedMesh(geo,F.mats.o,cap);im.castShadow=im.receiveShadow=true;im.frustumCulled=false;im.raycast=()=>{};
      if(p){for(let i=0;i<p.n;i++){p.im.getMatrixAt(i,tmp);im.setMatrixAt(i,tmp);}this.g.remove(p.im);p.im.dispose();}
      this.g.add(im);p=this.p[name]={im,cap,n:p?p.n:0};}
    p.im.setMatrixAt(p.n++,m);}
  begin(){Object.values(this.p).forEach(p=>{p.n=0;});}
  end(){Object.values(this.p).forEach(p=>{p.im.count=p.n;p.im.visible=p.n>0;p.im.instanceMatrix.needsUpdate=true;});}
  count(){return Object.values(this.p).reduce((a,p)=>a+p.n,0);}
};
const tmp=new THREE.Matrix4();
})();
