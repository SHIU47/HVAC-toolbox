// 貨櫃結構（函式庫層）：底座、地板、角柱、上緣樑、端牆、屋頂、兩側面板與門片
// createContainerShell() → {parts, doors}
//   parts：已定位（POD 座標）並以 tagPart 標記的零件；doors：可開的門（樞紐 Group，userData.dir=±1，繞 y 軸轉）
// 相依：DSX.util、DSX.dims、DSX.tex、DSX.mat
window.DSX = window.DSX || {};
DSX.equipment = DSX.equipment || {};
(() => {
const {box,v3,tagPart}=DSX.util;const {M,shell}=DSX.mat;const X=DSX.tex;
const {L,W,H,B,WH,FACADE}=DSX.dims;
function createContainerShell(){
  const parts=[],doors=[];
  const add=(o,type,cat,ex,i)=>{parts.push(tagPart(o,type,cat,ex,i));return o;};
  // structure
  const mBaseF=new THREE.MeshStandardMaterial({map:X.texBase,roughness:.5,metalness:.5});
  const baseF=new THREE.Mesh(new THREE.BoxGeometry(L,B,W),[M.base,M.base,M.base,M.base,mBaseF,mBaseF]);baseF.position.y=B/2;add(baseF,'base','structure',v3(0,0,0));
  const deck=box(L-0.2,0.02,W-0.2,M.deck);deck.position.y=B+0.01;add(deck,'deck','structure',v3(0,0,0));
  [[-1,-1],[-1,1],[1,-1],[1,1]].forEach(([sx,sz],i)=>{const p=new THREE.Group();const up=box(0.16,H*0.7,0.16,M.frame);up.position.y=H*0.65;const lo=box(0.162,H*0.3,0.162,M.postGreen);lo.position.y=H*0.15;p.add(up,lo);
    p.position.set(sx*(L/2-0.08),0,sz*(W/2-0.08));add(p,'post','structure',v3(0,4,0),i);
    const c=box(0.22,0.18,0.22,M.base);c.position.set(sx*(L/2-0.08),H-0.05,sz*(W/2-0.08));add(c,'corner','structure',v3(0,4,0),i);});
  [-1,1].forEach((sz,i)=>{const r=box(L,0.14,0.12,M.frame);r.position.set(0,H-0.07,sz*(W/2-0.06));add(r,'top-rail','structure',v3(0,4,0),i);});
  [-1,1].forEach((sx,i)=>{const e=new THREE.Mesh(new THREE.BoxGeometry(0.05,WH,W-0.3),(sx<0?[M.inner,M.end,M.white,M.white,M.white,M.white]:[M.end,M.inner,M.white,M.white,M.white,M.white]));e.position.set(sx*(L/2-0.04),B+WH/2,0);add(e,'endwall','shell',v3(sx*5,0,0),i);});
  // roof
  const roof=new THREE.Mesh(new THREE.BoxGeometry(L-0.1,0.06,W-0.1),[M.white,M.white,M.white,M.inner,M.white,M.white]);roof.position.y=H+0.0;add(roof,'roof','shell',v3(0,4,0));
  // side facades：zs=+1 正面（有 logo、門可開），zs=-1 背面
  function facade(zs){
    let x=-L/2+0.16;const z=zs*(W/2-0.04);
    FACADE.forEach(([t,w,logo],i)=>{
      const m=shell(new THREE.MeshStandardMaterial({map:X.segTex(t,w,logo&&zs>0),roughness:t==='D'?.4:.55,metalness:.12}));
      const mats=zs>0?[M.white,M.white,M.white,M.white,m,M.inner]:[M.white,M.white,M.white,M.white,M.inner,m];
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(w-0.014,WH,0.06),mats);
      const type=zs>0?'facade-front':'facade-back', off=zs>0?v3(0,0,6):v3(0,0,-3);   // 爆炸方向：正面板拉到機櫃外側
      if(t==='D'&&zs>0){
        // each pair opens as double doors: first hinged left, second hinged right
        const dir=doors.length%2===0?1:-1;
        const piv=new THREE.Group();piv.position.set(dir>0?x:x+w,B+WH/2,z);mesh.position.x=dir*w/2;piv.add(mesh);
        const hx=dir*0.035,lx=dir*(w-0.12);
        [0.36,0.02,-0.36].forEach(fy=>{const h=box(0.05,0.13,0.05,M.frame);h.position.set(hx,fy*WH,0.05);piv.add(h);});
        const hd=box(0.16,0.035,0.035,M.frame);hd.position.set(dir*(w-0.22),-0.06,0.05);piv.add(hd);
        const lk=box(0.03,0.22,0.03,M.frame);lk.position.set(lx,-0.06,0.05);piv.add(lk);
        piv.userData.dir=dir;doors.push(piv);add(piv,type,'shell',off,i);
      }else{mesh.position.set(x+w/2,B+WH/2,z);add(mesh,type,'shell',off,i);}
      x+=w;
    });
  }
  facade(1);facade(-1);
  return {parts,doors};
}
DSX.equipment.createContainerShell=createContainerShell;
})();
