// 機櫃頂黃色線槽與光纖配線箱（函式庫層）— 文件 p10、p13、p21、p28
// createCabling() → parts[]
//   - 線槽沿機櫃頂前緣，每個機櫃位一個梳齒往後伸；中央立管處下凹讓位（文件外觀）
//   - 光纖配線箱：左端牆內側，外部 trunk fiber 由此進入（文件 p28、p34）
// 分類 cat：cabling
// 相依：DSX.util、DSX.dims、DSX.mat
window.DSX = window.DSX || {};
DSX.equipment = DSX.equipment || {};
(() => {
const {box,v3,tagPart}=DSX.util;const {M}=DSX.mat;
const D=DSX.dims;
const TH=0.05,TW=0.34,TZ=-0.07;             // 線槽厚、寬、中心 z（⚠ 推測尺寸）
function createCabling(){
  const parts=[];const add=(o,type,cat,ex,i)=>{parts.push(tagPart(o,type,cat,ex,i));return o;};
  const y=D.FY+D.RH+0.03+TH/2;               // 機櫃頂上方
  const g=new THREE.Group();
  const halfGap=D.RISER_GAP/2+0.12,dip=0.3;
  // 左右兩段主線槽
  const segL=D.ROW_LEN/2-halfGap+0.05;
  [-1,1].forEach(s=>{const b=box(segL,TH,TW,M.tray);b.position.set(s*(halfGap+segL/2),y,TZ);g.add(b);});
  // 立管處下凹（U 形）
  [-1,1].forEach(s=>{const v=box(TH,dip,TW,M.tray);v.position.set(s*halfGap,y-dip/2+TH/2,TZ);g.add(v);});
  const bt=box(halfGap*2+TH,TH,TW,M.tray);bt.position.set(0,y-dip+TH,TZ);g.add(bt);
  // 每個機櫃位一個梳齒（往機櫃後方延伸）
  for(let i=1;i<=D.SLOTS;i++){const t=box(D.RW*0.45,TH*0.8,0.3,M.tray);t.position.set(D.slotX(i),y,TZ-TW/2-0.15);g.add(t);}
  add(g,'cable-tray','cabling',v3(0,1.5,0));
  // 光纖配線箱（左端牆內側、靠前）
  const pp=box(0.14,0.6,0.5,M.patch);pp.position.set(-D.L/2+0.16,D.FY+1.0,0.55);add(pp,'fiber-patch-panel','cabling',v3(-1.5,0,0));
  return parts;
}
DSX.equipment.createCabling=createCabling;
})();
