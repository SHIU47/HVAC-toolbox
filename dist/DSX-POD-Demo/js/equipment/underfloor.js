// 高架地板與地板下配管（函式庫層）— 文件 p10 上方剖面、p13、p21
// createUnderfloor(slots) → parts[]
//   slots：18 個機櫃位的代碼（見 pod_configs.js），'X' 為封閉櫃（配電／BMS／預留），不接液冷分支
//   - 高架地板：每個機櫃位邊界一支橫樑、兩側縱樑、支撐腳
//   - 地板下：藍色供水主管、紅色回水主管沿長邊；每個液冷機櫃位一組供／回分支上到機櫃底
//   - 中央立管：9 與 10 之間，供／回各一支，往上穿過屋頂接 Dry Cooler CDU
// 分類 cat：floor（地板骨架）、piping（配管）
// 相依：DSX.util、DSX.dims、DSX.mat
window.DSX = window.DSX || {};
DSX.equipment = DSX.equipment || {};
(() => {
const {box,v3,tagPart}=DSX.util;const {M}=DSX.mat;
const D=DSX.dims;
// 管徑：⚠ 推測（文件只標 Dry Cooler CDU 端 10"／8"）。主管取 8"（外徑 0.219 m），分支 2"（0.06 m）
const R_MAIN=0.11,R_BR=0.03,R_RISER=0.11;
const PIPE_Y=D.B+0.02+0.17;                 // 主管中心高（地板下空間中央）
const Z_SUP=0.0,Z_RET=-0.35;                 // 供（前）／回（後）主管 z，機櫃前緣下方（文件 p10、p13：藍在前、紅在後，從正面可見）
function pipeX(len,r,m){const p=new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,16),m);p.rotation.z=Math.PI/2;return p;}
function pipeY(len,r,m){return new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,16),m);}
function createUnderfloor(slots){
  const parts=[];const add=(o,type,cat,ex,i)=>{parts.push(tagPart(o,type,cat,ex,i));return o;};
  const x0=-D.ROW_LEN/2,x1=D.ROW_LEN/2,beamY=D.FY-0.04;
  // ---- 高架地板骨架 ----
  const fl=new THREE.Group();
  const zIn=D.W/2-0.12;
  for(let i=1;i<=D.SLOTS+1;i++){                       // 橫樑：機櫃位邊界
    const x=i<=D.SLOTS?D.slotX(i)-D.RW/2:x1;
    const b=box(0.05,0.08,zIn*2,M.floorBeam);b.position.set(x,beamY,0);fl.add(b);
    [-0.9,0.1,0.9].forEach(z=>{const p=box(0.04,D.FLOOR_H-0.08,0.04,M.pedestal);p.position.set(x,D.B+0.02+(D.FLOOR_H-0.08)/2,z);fl.add(p);});}
  [-zIn,zIn,-0.12].forEach(z=>{const b=box(x1-x0,0.06,0.05,M.floorBeam);b.position.set(0,beamY,z);fl.add(b);});   // 縱樑
  // 立管兩側的補強
  [-D.RISER_GAP/2,D.RISER_GAP/2].forEach(dx=>{const b=box(0.04,0.08,zIn*2,M.floorBeam);b.position.set(D.RISER_X+dx,beamY,0);fl.add(b);});
  add(fl,'raised-floor','floor',v3(0,0,0));
  // ---- 地板下主管 ----
  const len=x1-x0+0.2;
  const sup=pipeX(len,R_MAIN,M.pipeSup);sup.position.set(0,PIPE_Y,Z_SUP);add(sup,'main-supply','piping',v3(0,0,0));
  const ret=pipeX(len,R_MAIN,M.pipeRet);ret.position.set(0,PIPE_Y,Z_RET);add(ret,'main-return','piping',v3(0,0,0));
  // ---- 每個液冷機櫃位的供／回分支（主管頂 → 機櫃底） ----
  slots.forEach((code,k)=>{if(code==='X')return;const i=k+1,x=D.slotX(i);
    const g=new THREE.Group();
    const hS=D.FY-(PIPE_Y+R_MAIN),hR=hS;
    const s=pipeY(hS,R_BR,M.pipeSup);s.position.set(x-0.12,PIPE_Y+R_MAIN+hS/2,Z_SUP);g.add(s);
    const r=pipeY(hR,R_BR,M.pipeRet);r.position.set(x+0.12,PIPE_Y+R_MAIN+hR/2,Z_RET);g.add(r);
    add(g,'branch','piping',v3(0,0,0),i);});
  // ---- 中央立管：供（前）／回（後），從主管往上穿出屋頂 ----
  // 立管頂端接上方 Dry Cooler CDU 的 10" 主管（高度與 z 見 dry_cooler_cdu.js 的 CDU_PIPE）
  const topS=D.H+0.75,topR=D.H+0.75;
  // 立管放在線槽後方（線槽在 z≈-0.07 下凹讓位），地板下用短管從主管接過去
  const RZ_S=-0.5,RZ_R=-0.8;
  const rs=pipeY(topS-PIPE_Y,R_RISER,M.pipeSup);rs.position.set(D.RISER_X,(topS+PIPE_Y)/2,RZ_S);add(rs,'riser-supply','piping',v3(0,0,0));
  const rr=pipeY(topR-PIPE_Y,R_RISER,M.pipeRet);rr.position.set(D.RISER_X,(topR+PIPE_Y)/2,RZ_R);add(rr,'riser-return','piping',v3(0,0,0));
  const pipeZ=(z0,z1,m)=>{const p=new THREE.Mesh(new THREE.CylinderGeometry(R_MAIN*0.9,R_MAIN*0.9,Math.abs(z1-z0),16),m);p.rotation.x=Math.PI/2;p.position.set(D.RISER_X,PIPE_Y,(z0+z1)/2);return p;};
  add(pipeZ(Z_SUP,RZ_S,M.pipeSup),'riser-supply-tie','piping',v3(0,0,0));
  add(pipeZ(Z_RET,RZ_R,M.pipeRet),'riser-return-tie','piping',v3(0,0,0));
  return parts;
}
DSX.equipment.createUnderfloor=createUnderfloor;
DSX.equipment.UNDERFLOOR={R_MAIN,PIPE_Y,Z_SUP,Z_RET};
})();
