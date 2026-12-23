// 材質表（函式庫層）
// 輸出：DSX.mat.M（共用材質）、shellMats（外殼材質清單，透視模式調透明度用）、shell()、mk()
// 相依：three.js r128、DSX.util、DSX.tex
window.DSX = window.DSX || {};
DSX.mat = (() => {
const X=DSX.tex;
// 外殼材質：登錄到 shellMats，透視/孿生模式時統一調透明度
const shellMats=[];
function shell(m){m.transparent=true;shellMats.push(m);return m;}
const M={
  white:shell(new THREE.MeshStandardMaterial({color:'#e9ebee',roughness:.55,metalness:.15})),
  postGreen:new THREE.MeshStandardMaterial({color:'#6fbf1c',roughness:.5,metalness:.2}),
  inner:shell(new THREE.MeshStandardMaterial({color:'#3a3d42',roughness:.8,metalness:.1})),
  frame:new THREE.MeshStandardMaterial({color:'#c8ccd1',roughness:.4,metalness:.5}),
  base:new THREE.MeshStandardMaterial({color:'#8d939b',roughness:.5,metalness:.6}),
  deck:new THREE.MeshStandardMaterial({color:'#2a2c30',roughness:.85}),
  dark:new THREE.MeshStandardMaterial({color:'#15171b',roughness:.45,metalness:.6}),
  red:new THREE.MeshStandardMaterial({color:'#d22a22',roughness:.35,metalness:.3,emissive:'#5a0905',emissiveIntensity:.6}),
  panel:shell(new THREE.MeshStandardMaterial({map:X.texPanel,roughness:.55,metalness:.1})),
  panelLogo:shell(new THREE.MeshStandardMaterial({map:X.texPanelLogo,roughness:.55,metalness:.1})),
  wall:shell(new THREE.MeshStandardMaterial({map:X.texWall,roughness:.55,metalness:.1})),
  end:shell(new THREE.MeshStandardMaterial({map:X.texEnd,roughness:.55,metalness:.1})),
  louver:new THREE.MeshStandardMaterial({map:X.texLouverHero,roughness:.6,metalness:.1}),
  fanHousing:new THREE.MeshStandardMaterial({color:'#2a2d33',roughness:.5,metalness:.6}),
  blade:new THREE.MeshStandardMaterial({color:'#4d535c',roughness:.4,metalness:.5}),
  power:new THREE.MeshStandardMaterial({map:X.texPower,roughness:.6,metalness:.1}),
  bus:new THREE.MeshStandardMaterial({color:'#24272c',roughness:.4,metalness:.7}),
  // 文件配色（p10、p13）：藍＝供水、紅＝回水、黃＝機櫃頂線槽、白＝高架地板骨架
  pipeSup:new THREE.MeshStandardMaterial({color:'#1f8fe0',roughness:.35,metalness:.25,emissive:'#06243d',emissiveIntensity:.5}),
  pipeRet:new THREE.MeshStandardMaterial({color:'#e0452c',roughness:.35,metalness:.25,emissive:'#3d0b04',emissiveIntensity:.5}),
  tray:new THREE.MeshStandardMaterial({color:'#e8e21c',roughness:.5,metalness:.1,emissive:'#2a2700',emissiveIntensity:.35}),
  floorBeam:new THREE.MeshStandardMaterial({color:'#d9dde2',roughness:.5,metalness:.35}),
  pedestal:new THREE.MeshStandardMaterial({color:'#8d939b',roughness:.5,metalness:.6}),
  patch:new THREE.MeshStandardMaterial({color:'#6b5440',roughness:.6,metalness:.2}),
};
const mk=(t,emi)=>new THREE.MeshStandardMaterial({map:t,roughness:.6,emissiveMap:emi?t:null,emissive:emi?'#ffffff':'#000000',emissiveIntensity:emi?.25:0});
return {M,shellMats,shell,mk};
})();
