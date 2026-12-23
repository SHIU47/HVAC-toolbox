// Dry Cooler CDU（函式庫層）— 依 NVIDIA DSX POD Technical Overview v01 p46（Dry Cooler CDU Overview 兩個視角）
// 40' HC 開放式鋼框，疊在 IT 貨櫃正上方。+x 端為「管線端」框間，其餘 9 個框間為 V 型盤管。
//   頂部：2 排 × 10 台軸流風扇（⚠ 推測：p46 圖數出約 10 台／排），風扇格柵
//   兩側：上緣實心帶板；V 型盤管（兩端三角封板）
//   泵浦側（+z）：低位吸入集管 → 臥式端吸泵 ×3（靠管線端 3 個框間）→ 中段 10" 供水主管（紫色伸縮接頭、變徑）
//                 → 膨脹槽 ×3（第 4 框間）、補水槽（第 5 框間）→ 中央轉入 IT 供水立管
//   過濾器側（-z）：IT 回水立管 → 中段 10" 回水主管 → 第 3 框間降為低管 → 過濾器 ×3 並聯（低管↔上管）
//                 → 上管進管線端；遠端 3 個框間：泵浦控制盤、CB 盤 ×2
//   管線端框間：中間橫樑分上下層；上層 8" 立管（紫色軟接頭）接盤管上／下集管分配管、控制箱（螢幕）；
//               下層 8" 法蘭接口 ×2、補水泵
// ⚠ 推測：配管流向依一般 dry cooler＋CDU 做法排列，p46 只標元件名稱與 10"／8" 管徑，沒有 P&ID。
// createDryCoolerCDU() → {group, fans}；group 原點在底面中心（放到 POD 上時設 y = DSX.dims.H）
// 相依：DSX.util、DSX.dims、DSX.mat
window.DSX = window.DSX || {};
DSX.equipment = DSX.equipment || {};
(() => {
const {box,tex}=DSX.util;const {M}=DSX.mat;const D=DSX.dims;
const L=D.L,W=D.W,CH=D.CH_H;
// 管徑：10" 外徑 0.273 m、8" 外徑 0.219 m（ASME B36.10）；接 IT 立管的位置與 underfloor.js 一致
const CDU_PIPE={R10:0.137,R8:0.11,SUP_Y:0.75,SUP_Z:-0.5,RET_Y:0.75,RET_Z:-0.8};
// 框間：9 個盤管框間＋管線端框間（⚠ 推測寬 1.0 m）
const END_W=1.0,X0=-L/2+0.15,XE0=L/2-0.15-END_W,XE1=L/2-0.15;
const BAYS=9,bayW=(XE0-X0)/BAYS,bayX=k=>X0+bayW*(k+0.5);   // k=0 遠端 … k=8 緊鄰管線端
// ---- 材質 ----
const steel=new THREE.MeshStandardMaterial({color:'#b4bac1',roughness:.5,metalness:.55});
const steelD=new THREE.MeshStandardMaterial({color:'#7d848c',roughness:.55,metalness:.5});
const panel=new THREE.MeshStandardMaterial({color:'#c3c8ce',roughness:.6,metalness:.3});
const sheet=new THREE.MeshStandardMaterial({color:'#5d636b',roughness:.7,metalness:.3,side:THREE.DoubleSide});
const copper=new THREE.MeshStandardMaterial({color:'#c27a45',roughness:.4,metalness:.6});
const flex=new THREE.MeshStandardMaterial({color:'#7f84e6',roughness:.5,metalness:.2});   // 紫色：伸縮接頭／軟管（p46 配色）
const motorM=new THREE.MeshStandardMaterial({color:'#3a3f46',roughness:.5,metalness:.5});
const pumpM=new THREE.MeshStandardMaterial({color:'#9aa1a9',roughness:.45,metalness:.55});
const tankM=new THREE.MeshStandardMaterial({color:'#d4512d',roughness:.4,metalness:.3});
const fanRing=new THREE.MeshStandardMaterial({color:'#9aa1a9',roughness:.45,metalness:.6,side:THREE.DoubleSide});
const blade=new THREE.MeshStandardMaterial({color:'#5a6068',roughness:.4,metalness:.5});
const screen=new THREE.MeshStandardMaterial({color:'#10141a',roughness:.2,metalness:.1,emissive:'#1c3a52',emissiveIntensity:.6});
const coilTex=tex(256,256,(g,w,h)=>{g.fillStyle='#4a5058';g.fillRect(0,0,w,h);
  g.fillStyle='#5b626b';for(let x=0;x<w;x+=4)g.fillRect(x,0,2,h);
  g.fillStyle='#8d949c';for(let y=8;y<h;y+=16)g.fillRect(0,y,w,3);});
coilTex.wrapS=coilTex.wrapT=THREE.RepeatWrapping;
const coilMat=new THREE.MeshStandardMaterial({map:coilTex,roughness:.7,metalness:.4,side:THREE.DoubleSide});
// ---- 小工具 ----
const cyl=(len,r,m,ax)=>{const c=new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,18),m);if(ax==='x')c.rotation.z=Math.PI/2;if(ax==='z')c.rotation.x=Math.PI/2;return c;};
const at=(o,x,y,z)=>{o.position.set(x,y,z);return o;};
// 兩點之間的直管（任意方向）
function pipe(g,a,b,r,m){const d=new THREE.Vector3().subVectors(b,a),len=d.length();
  const c=new THREE.Mesh(new THREE.CylinderGeometry(r,r,len,18),m);
  c.position.copy(a).addScaledVector(d,0.5);c.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());g.add(c);return c;}
const elbow=(g,x,y,z,r,m)=>g.add(at(new THREE.Mesh(new THREE.SphereGeometry(r*1.04,16,12),m),x,y,z));
const flange=(g,x,y,z,r,ax)=>g.add(at(cyl(0.05,r*1.45,steelD,ax),x,y,z));
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
// IFC 匯出標記：fn 執行期間加進 g 的零件，都標成同一個構件 userData.ifc = info（畫面不受影響）
//   info：{id 唯一代號, cls IFC 類別, dt 平台 DeviceType（可省略）, name 名稱, sys 系統（管線用）, props 其他屬性}
function section(g,info,fn){const n=g.children.length;fn();for(let i=n;i<g.children.length;i++)g.children[i].userData.ifc=info;}
// 沿折線鋪管，轉角加彎頭
function run(g,pts,r,m){for(let i=0;i<pts.length-1;i++)pipe(g,pts[i],pts[i+1],r,m);for(let i=1;i<pts.length-1;i++)elbow(g,pts[i].x,pts[i].y,pts[i].z,r,m);}

// ================= 外框 =================
function frame(g){
  const P=0.14,hw=W/2-P/2,hl=L/2-P/2;
  [-1,1].forEach(sx=>[-1,1].forEach(sz=>g.add(at(box(P,CH,P,steel),sx*hl,CH/2,sz*hw))));            // 角柱
  [-1,1].forEach(sz=>{
    g.add(at(box(L,P,0.1,steel),0,P/2,sz*hw));g.add(at(box(L,P,0.1,steel),0,CH-P/2,sz*hw));             // 下／上縱樑
    g.add(at(box(L-0.2,0.42,0.04,panel),0,CH-0.36,sz*(W/2-0.05)));                                      // 上緣實心帶板
    for(let k=1;k<BAYS;k++)g.add(at(box(0.07,CH-P*2,0.07,steel),X0+bayW*k,CH/2,sz*hw));                 // 框間立柱
    g.add(at(box(0.1,CH-P*2,0.1,steel),XE0,CH/2,sz*hw));                                                // 管線端分隔柱
    // 框間門框（每個盤管框間一個外框，p46）
    for(let k=0;k<BAYS;k++){const x=bayX(k),wd=bayW-0.16;
      [CH-0.62,0.24].forEach(y=>g.add(at(box(wd,0.035,0.03,steelD),x,y,sz*(hw-0.04))));
      [-1,1].forEach(s=>g.add(at(box(0.035,CH-0.86,0.03,steelD),x+s*wd/2,(CH-0.38)/2,sz*(hw-0.04))));}});
  [-1,1].forEach(sx=>[P/2,CH-P/2].forEach(y=>g.add(at(box(0.1,P,W,steel),sx*hl,y,0))));              // 端部橫樑
  g.add(at(box(0.1,0.1,W,steel),hl,1.3,0));                                                            // 管線端中間橫樑（分上下層）
  g.add(at(box(0.08,0.08,W,steel),XE0,1.3,0));
  g.add(at(box(L-0.2,0.04,W-0.2,steelD),0,0.04,0));                                                    // 底板
}
// ================= 風扇 =================
function fans(g){
  const rots=[],deckY=CH-0.14,n=10,pitch=(XE0-X0)/n,R=Math.min(pitch,W/2)*0.46;
  g.add(at(box(XE0-X0,0.03,W-0.2,steelD),(X0+XE0)/2,deckY,0));
  // 格柵：沿長向 3 支、每格之間一支橫樑
  [-W/2+0.1,0,W/2-0.1].forEach(z=>g.add(at(box(XE0-X0,0.06,0.06,steel),(X0+XE0)/2,deckY+0.28,z)));
  for(let i=0;i<=n;i++)g.add(at(box(0.06,0.06,W-0.2,steel),X0+pitch*i,deckY+0.28,0));
  for(let i=0;i<n;i++)for(const z of [-W/4,W/4]){const x=X0+pitch*(i+0.5);
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(R,R*1.05,0.3,36,1,true),fanRing),x,deckY+0.15,z));   // 導風筒
    const rim=at(new THREE.Mesh(new THREE.TorusGeometry(R,0.018,6,36),fanRing),x,deckY+0.3,z);rim.rotation.x=Math.PI/2;g.add(rim);
    // 馬達支架（十字）＋紫色馬達
    [0,Math.PI/2].forEach(a=>{const b=box(R*2,0.03,0.04,steelD);b.rotation.y=a;g.add(at(b,x,deckY+0.27,z));});
    g.add(at(cyl(0.16,0.08,flex),x,deckY+0.19,z));
    const rot=new THREE.Group();rot.position.set(x,deckY+0.1,z);
    for(let k=0;k<5;k++){const b=box(R*0.9,0.012,R*0.32,blade);b.position.x=R*0.5;b.rotation.x=0.35;const arm=new THREE.Group();arm.rotation.y=k*Math.PI*2/5;arm.add(b);rot.add(arm);}
    rot.add(cyl(0.06,0.07,steelD));g.add(rot);rots.push(rot);}
  // 管線端頂部蓋板
  g.add(at(box(END_W,0.3,W-0.2,panel),(XE0+XE1)/2,CH-0.27,0));
  return rots;
}
// ================= V 型盤管 =================
const yb=1.15,yt=CH-0.5,zb=0.42,zt=W/2-0.13;        // 盤管下緣（內）與上緣（外）
function coils(g){
  const x0=X0+0.05,x1=XE0-0.05,len=x1-x0,cx=(x0+x1)/2;
  const h=Math.hypot(yt-yb,zt-zb),ang=Math.atan2(zt-zb,yt-yb);
  [-1,1].forEach(s=>{
    const t=coilTex.clone();t.needsUpdate=true;t.repeat.set(len/1.2,h/1.2);
    const m=coilMat.clone();m.map=t;
    const p=new THREE.Mesh(new THREE.PlaneGeometry(len,h),m);p.position.set(cx,(yb+yt)/2,s*(zb+zt)/2);p.rotation.x=s*ang;g.add(p);});
  // 兩端三角封板（V 型上方為風扇負壓腔）
  const sh=new THREE.Shape([new THREE.Vector2(-zb,yb),new THREE.Vector2(zb,yb),new THREE.Vector2(zt,yt),new THREE.Vector2(-zt,yt)]);
  [x0,x1].forEach(x=>{const e=new THREE.Mesh(new THREE.ShapeGeometry(sh),sheet);e.rotation.y=Math.PI/2;e.position.x=x;g.add(e);});
}
// ================= 配管與設備 =================
function equipment(g){
  const P=CDU_PIPE,R10=P.R10,R8=P.R8;
  const sup=M.pipeSup,ret=M.pipeRet;
  // ---------- 管線端：盤管集管與分配管 ----------
  const xr=XE0+0.3,xs=XE0+0.68;                                  // 上（進水）分配管 x、下（出水）匯流管 x
  section(g,{id:'cdu-coil-headers',cls:'IFCFLOWSEGMENT',dt:'pipe',sys:'盤管集管',name:'Coil Headers 盤管集管'},()=>{
  [-1,1].forEach(s=>{
    pipe(g,v(X0+0.1,yt-0.05,s*(zt-0.06)),v(xr,yt-0.05,s*(zt-0.06)),0.06,copper);    // 上集管（進水）
    pipe(g,v(X0+0.1,yb+0.04,s*(zb+0.04)),v(xs,yb+0.04,s*(zb+0.04)),0.06,copper);}); // 下集管（出水）
  pipe(g,v(xr,yt-0.05,-(zt-0.06)),v(xr,yt-0.05,zt-0.06),R8*0.85,ret);                           // 上分配管
  pipe(g,v(xs,yb+0.04,-(zb+0.04)),v(xs,yb+0.04,zb+0.04),R8*0.85,sup);                           // 下匯流管
  });
  // ---------- 過濾器側（-z）：回水 ----------
  const zB=P.RET_Z,yLow=0.3,yUp=1.02;
  const k3=bayX(6),k2=bayX(7);
  // IT 回水立管頂 (0, .75, zB) → 中段 10" 主管 → 第 3 框間降到低管
  section(g,Object.assign({cls:'IFCFLOWSEGMENT',dt:'pipe',sys:'TCS 回水'},{id:'cdu-ret-main',name:'10in Return Main 回水主管'}),()=>{
  pipe(g,v(0,P.RET_Y,zB),v(k3-0.35,P.RET_Y,zB),R10,ret);elbow(g,0,P.RET_Y,zB,R10,ret);
  pipe(g,v(k3-0.35,P.RET_Y,zB),v(k3+0.35,yLow,zB),R10,ret);elbow(g,k3-0.35,P.RET_Y,zB,R10,ret);elbow(g,k3+0.35,yLow,zB,R10,ret);
  pipe(g,v(k3+0.35,yLow,zB),v(XE0-0.12,yLow,zB),R10,ret);flange(g,XE0-0.12,yLow,zB,R10,'x');     // 低管（端部封板）
  });
  // 過濾器 ×3 並聯：低管 → 濾筒 → 上管
  [-0.32,0,0.32].forEach((dx,i)=>section(g,{id:'cdu-filter-'+(i+1),cls:'IFCFLOWTREATMENTDEVICE',name:'Filter 過濾器 '+(i+1)},()=>{const x=k2+dx;
    g.add(at(cyl(0.06,0.13,steelD),x,yLow+R10+0.05,zB));
    g.add(at(cyl(yUp-yLow-2*R10-0.2,0.1,steel),x,(yLow+yUp)/2,zB));
    g.add(at(cyl(0.06,0.13,steelD),x,yUp-R10-0.05,zB));}));
  // 上管：第 2 框間起 → 紫色伸縮接頭 → 進管線端 → 8" 立管（紫色軟接頭）→ 上分配管
  section(g,Object.assign({cls:'IFCFLOWSEGMENT',dt:'pipe',sys:'TCS 回水'},{id:'cdu-ret-upper',name:'10in Return Upper Pipe 回水上管'}),()=>{
  flange(g,k2-0.5,yUp,zB,R10,'x');
  pipe(g,v(k2-0.5,yUp,zB),v(bayX(8)-0.3,yUp,zB),R10,ret);
  pipe(g,v(bayX(8)-0.3,yUp,zB),v(bayX(8)+0.25,yUp,zB),R10*1.08,flex);
  pipe(g,v(bayX(8)+0.25,yUp,zB),v(xr,yUp,zB),R10,ret);elbow(g,xr,yUp,zB,R10,ret);
  pipe(g,v(xr,yUp,zB),v(xr,1.55,zB),R8,ret);pipe(g,v(xr,1.55,zB),v(xr,1.85,zB),R8*1.12,flex);
  pipe(g,v(xr,1.85,zB),v(xr,yt-0.05,zB),R8,ret);
  });
  // ---------- 泵浦側（+z）：供水 ----------
  const zS=0.9,yS=0.3,zP=0.6,yH=P.SUP_Y;                          // 低位吸入集管、泵中心 z、中段主管高度
  // 下匯流管 → 8" 立管（紫色軟接頭）→ 低位吸入集管
  const pumpX=[bayX(8),bayX(7),bayX(6)];
  section(g,Object.assign({cls:'IFCFLOWSEGMENT',dt:'pipe',sys:'TCS 供水'},{id:'cdu-sup-suction',name:'8in Pump Suction Header 泵浦吸入集管'}),()=>{
  run(g,[v(xs,yb+0.04,zb+0.04),v(xs,yb+0.04,zS)],R8,sup);
  pipe(g,v(xs,yb+0.04,zS),v(xs,0.85,zS),R8,sup);pipe(g,v(xs,0.85,zS),v(xs,0.55,zS),R8*1.12,flex);
  pipe(g,v(xs,0.55,zS),v(xs,yS,zS),R8,sup);elbow(g,xs,yS,zS,R8,sup);elbow(g,xs,yb+0.04,zS,R8,sup);
  pipe(g,v(xs,yS,zS),v(pumpX[2]-0.4,yS,zS),R8,sup);flange(g,pumpX[2]-0.4,yS,zS,R8,'x');
  });
  // 臥式端吸泵 ×3：吸入口接集管（z 向短管）、泵殼、馬達（沿 -x）、底座；出口向上接中段主管
  pumpX.forEach((x,i)=>section(g,{id:'cdu-pump-'+(i+1),cls:'IFCFLOWMOVINGDEVICE',dt:'pump_station',name:'CDU Pump 泵浦 P-'+(i+1)},()=>{
    g.add(at(box(1.0,0.08,0.42,steelD),x-0.2,0.06,zP));
    pipe(g,v(x+0.1,yS,zS),v(x+0.1,yS,zP+0.12),0.07,sup);
    g.add(at(cyl(0.16,0.2,pumpM,'z'),x+0.1,yS,zP));                                  // 泵殼（蝸殼）
    g.add(at(cyl(0.18,0.11,steelD,'x'),x-0.08,yS,zP));                              // 軸承座
    g.add(at(cyl(0.48,0.15,motorM,'x'),x-0.42,yS,zP));                              // 馬達
    for(let i=0;i<6;i++)g.add(at(box(0.44,0.012,0.31,steelD),x-0.42,yS-0.12+i*0.048,zP));   // 散熱鰭片
    pipe(g,v(x+0.1,yS+0.2,zP),v(x+0.1,yH,zP),0.085,sup);                           // 出口立管
    g.add(at(cyl(0.12,0.11,steelD),x+0.1,yS+0.42,zP));}));                           // 逆止閥
  // 中段 10" 供水主管：管線端側（第 1–2 框間有紫色伸縮接頭與網狀段）→ 第 3 框間變徑 → 往中央
  const xh=pumpX[0]+0.35;
  section(g,Object.assign({cls:'IFCFLOWSEGMENT',dt:'pipe',sys:'TCS 供水'},{id:'cdu-sup-main',name:'10in Supply Main 供水主管'}),()=>{
  flange(g,xh,yH,zP,R10,'x');
  pipe(g,v(xh,yH,zP),v(bayX(8)-0.25,yH,zP),R10,sup);
  pipe(g,v(bayX(8)-0.25,yH,zP),v(bayX(7)+0.35,yH,zP),R10*1.12,flex);
  pipe(g,v(bayX(7)+0.35,yH,zP),v(bayX(7)-0.45,yH,zP),R10*1.05,flex);
  pipe(g,v(bayX(7)-0.45,yH,zP),v(bayX(6)-0.3,yH,zP),R10,sup);
  const red=new THREE.Mesh(new THREE.CylinderGeometry(R10,R10*1.2,0.3,18),sup);red.rotation.z=Math.PI/2;g.add(at(red,bayX(6)-0.45,yH,zP));   // 變徑
  pipe(g,v(bayX(6)-0.6,yH,zP),v(0,yH,zP),R10*1.2,sup);elbow(g,0,yH,zP,R10*1.2,sup);
  // 中央轉入 IT 供水立管
  pipe(g,v(0,yH,zP),v(0,yH,P.SUP_Z),R10,sup);elbow(g,0,yH,P.SUP_Z,R10,sup);
  });
  // 膨脹槽 ×3（第 4 框間，主管上方）
  [-0.3,0,0.3].forEach((dx,i)=>section(g,{id:'cdu-exptank-'+(i+1),cls:'IFCFLOWSTORAGEDEVICE',dt:'tank',name:'Expansion Tank 膨脹槽 '+(i+1)},()=>{const x=bayX(5)+dx,y0=yH+R10*1.2;
    g.add(at(cyl(0.12,0.03,steel),x,y0+0.05,zP));
    g.add(at(cyl(0.26,0.12,tankM),x,y0+0.24,zP));
    g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.12,16,8,0,Math.PI*2,0,Math.PI/2),tankM),x,y0+0.37,zP));
    g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.12,16,8,0,Math.PI*2,Math.PI/2,Math.PI/2),tankM),x,y0+0.11,zP));}));
  // 補水槽（第 5 框間，外側高處）＋補水管接主管
  section(g,{id:'cdu-makeup-tank',cls:'IFCFLOWSTORAGEDEVICE',dt:'tank',name:'Makeup Tank 補水槽'},()=>g.add(at(box(0.95,0.3,0.3,panel),bayX(4),1.1,0.92)));
  section(g,{id:'cdu-makeup-pipe',cls:'IFCFLOWSEGMENT',dt:'pipe',sys:'補水',name:'Makeup Pipe 補水管'},()=>run(g,[v(bayX(4)+0.3,0.95,0.92),v(bayX(4)+0.3,yH,0.92),v(bayX(4)+0.3,yH,zP+R10)],0.025,steel));
  // ---------- 管線端下層：8" 法蘭接口 ×2、補水泵；上層：控制箱 ----------
  [0.32,0.72].forEach((y,i)=>section(g,Object.assign(i?{cls:'IFCFLOWSEGMENT',dt:'pipe',sys:'TCS 回水'}:{cls:'IFCFLOWSEGMENT',dt:'pipe',sys:'TCS 供水'},{id:'cdu-8in-conn-'+(i+1),name:'8in Flanged Connection 8 吋法蘭接口 '+(i+1)}),()=>{const z=-0.25-i*0.05;
    pipe(g,v(XE0+0.15,y,z),v(XE1-0.12,y,z),R8,i?ret:sup);
    flange(g,XE1-0.1,y,z,R8,'x');flange(g,XE0+0.15,y,z,R8,'x');}));
  section(g,{id:'cdu-makeup-pump',cls:'IFCFLOWMOVINGDEVICE',dt:'pump_station',name:'Makeup Pump 補水泵'},()=>{
  g.add(at(cyl(0.28,0.12,motorM,'x'),XE0+0.3,0.22,-0.85));g.add(at(box(0.2,0.2,0.2,pumpM),XE0+0.55,0.22,-0.85));});
  section(g,{id:'cdu-control-box',cls:'IFCFLOWCONTROLLER',dt:'pdu',name:'CDU Control Box 控制箱'},()=>{
  g.add(at(box(0.12,0.6,0.55,panel),XE1-0.12,2.0,-0.45));
  g.add(at(box(0.02,0.22,0.32,screen),XE1-0.05,2.05,-0.45));});
  // ---------- 遠端 3 個框間：泵浦控制盤、CB 盤 ×2（過濾器側，中上高度） ----------
  [2,1,0].forEach(k=>section(g,{id:k===2?'cdu-pump-control':'cdu-cb-panel-'+(2-k),cls:'IFCFLOWCONTROLLER',dt:'pdu',name:k===2?'Pump Control Panel 泵浦控制盤':'CB Panel 斷路器盤 '+(2-k)},()=>{const z=-(W/2-0.16);
    g.add(at(box(bayW-0.25,0.55,0.18,panel),bayX(k),1.6,z));
    g.add(at(box(0.5,0.03,0.02,steelD),bayX(k),1.62,z-0.1));
    if(k>0)for(let i=0;i<4;i++)g.add(at(box(bayW-0.4,0.015,0.02,steelD),bayX(k),1.42+i*0.05,z-0.1));}));  // CB 盤百葉
}
function createDryCoolerCDU(){
  const g=new THREE.Group();g.name='Dry Cooler CDU';
  let rots;
  // 本體（外框、V 型盤管、20 台風扇）＝平台的 drycooler；排熱 2 MW（p11），風扇 20 台
  section(g,{id:'cdu-body',cls:'IFCFLOWTERMINAL',dt:'drycooler',name:'Dry Cooler CDU',props:{CoolingCapacity:2000,FanCount:20}},()=>{frame(g);coils(g);rots=fans(g);});
  equipment(g);
  return {group:g,fans:rots};
}
Object.assign(DSX.equipment,{createDryCoolerCDU,CDU_PIPE});
DSX.equipment.createDryCooler=createDryCoolerCDU;   // 相容舊名稱
})();
