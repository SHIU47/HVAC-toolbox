// DSX 共用工具（函式庫層）：貼圖產生、幾何捷徑、緩動函式、零件標記
// 相依：three.js r128。輸出：window.DSX.util
window.DSX = window.DSX || {};
DSX.util = (() => {
// 以 2D canvas 畫貼圖，回傳 sRGB CanvasTexture
function tex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;return t;}
// 2 倍解析度版本（線材細節用）
function texHi(w,h,draw){return tex(w*2,h*2,(g)=>{g.scale(2,2);draw(g,w,h);});}
const box=(w,h,d,m)=>new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
const v3=(x,y,z)=>new THREE.Vector3(x,y,z);
// cable look: each strand drawn as a shaded tube (dark core shadow, mustard body, faint sheen)
function cableStroke(g){const c=g.strokeStyle,w=g.lineWidth;g.lineCap='round';
  g.strokeStyle='rgba(18,12,2,.85)';g.lineWidth=w+1.3;g.stroke();
  g.strokeStyle=c;g.lineWidth=w;g.stroke();
  g.strokeStyle='rgba(255,236,160,.28)';g.lineWidth=Math.max(.4,w*.28);g.stroke();
  g.strokeStyle=c;g.lineWidth=w;}
const gold=()=>`hsl(${45+Math.random()*7},${72+Math.random()*16}%,${38+Math.random()*14}%)`;
function clamp(x){return Math.max(0,Math.min(1,x));}
function ease(t){return 1-Math.pow(1-t,3);}
// 零件標記：userData.dsx = {id, type, index, cat, explode}
//   type：零件種類（例 rack、post）；index：同種類序號；cat：分類（structure / shell / rack / interior / fire / overhead / cooler / power）
//   explode：爆炸拆解方向與距離（公尺，POD 座標），= 原動畫中零件飛入前的位移
function tagPart(o,type,cat,explode,index){
  o.userData.dsx={id:index==null?type:type+'-'+index,type,index:index==null?null:index,cat,explode:explode||new THREE.Vector3()};
  o.name=o.userData.dsx.id;return o;}
return {tex,texHi,box,v3,cableStroke,gold,clamp,ease,tagPart};
})();
