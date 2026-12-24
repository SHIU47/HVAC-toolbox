// 機櫃型錄（函式庫層）— 外觀依 NVIDIA DSX POD Technical Overview v01 p10、p13、p28、p34 的渲染圖：黑色機框＋淺米色設備面
// createRack(code) → THREE.Group，原點在機櫃中心；正面朝本地 +z；userData.rack = {code, name}
// 代碼見 pod_configs.js（G N W S C Q U T P L X）。貼圖與材質依代碼快取，多台 POD 共用。
// 尺寸：DSX.dims.RW × RH × RD（⚠ 推測值，見 pod_dims.js）
// 相依：DSX.util、DSX.dims、DSX.mat
window.DSX = window.DSX || {};
DSX.equipment = DSX.equipment || {};
(() => {
const {tex}=DSX.util;const {M}=DSX.mat;const D=DSX.dims;
// desc：用途說明（檢視頁 hover／資訊卡用），出處為文件頁碼
const RACK_TYPES={
  G:{name:'VR NVL72 GPU 櫃',desc:'上下兩段 compute tray、中間 NVLink switch tray；GPU POD 每櫃 227 kW @MaxP／187 @MaxQ／156 @MaxLPS（p13、p15）'},
  N:{name:'網路櫃（leaf／shuffle box）',desc:'leaf 交換器 SN6600-LD、OOB 交換器 SN2201-LD；GPU POD 的網路櫃內含 shuffle box（>64 SU 才需要）（p13、p15）'},
  W:{name:'E/W spine 櫃（SN6600-LD）',desc:'每櫃 16 台 spine，一櫃一個 plane；GPU 之間的運算網路（p41）'},
  S:{name:'N/S spine 櫃（SN6600-LD）',desc:'每櫃 8 台 spine（一個 16SU Group）；對外、儲存、控制網路（p35）'},
  C:{name:'N/S core 櫃（SN6600-LD）',desc:'8 台 N/S core 交換器（p35）'},
  Q:{name:'Neutrino 控制平面櫃',desc:'叢集控制平面節點（N/S Core POD 共 32 個 Neutrino tray、128 個控制節點）（p34）'},
  U:{name:'Neutrino CPU 櫃',desc:'Neutrino L11，Agent Sandbox Serving（p21）'},
  T:{name:'STX 儲存櫃（Gluon）',desc:'每櫃 16 個 Gluon 儲存節點，KV Cache、HSS、檔案系統（p27）'},
  P:{name:'LPU 櫃',desc:'文件只有外觀圖，無規格（p10）'},
  L:{name:'LPU 網路櫃',desc:'文件只有外觀圖，無規格（p10）'},
  X:{name:'封閉櫃（⚠ 推測：800 VDC 配電／DC+BMS／預留）',desc:'⚠ 推測：1–4 號為 800 VDC PDU、DC＋BMS（p21 剖面標示）；其餘位置文件未標示，可能為預留或選配 CRAC'},
};
// ---- 貼圖：200 × 740 px 對應 0.58 × 2.2 m ----
const TW=200,TH=740,TAN='#dcc59b',TAN_D='#b39a6e',TAN_L='#eadbb9',INK='#3b3327';
function shellFrame(g){g.fillStyle='#08090a';g.fillRect(0,0,TW,TH);g.fillStyle='#1a1c20';g.fillRect(0,0,10,TH);g.fillRect(TW-10,0,10,TH);g.fillRect(0,0,TW,12);g.fillRect(0,TH-18,TW,18);
  g.fillStyle='#101114';for(let y=30;y<TH-30;y+=6)g.fillRect(14,y,4,2),g.fillRect(TW-18,y,4,2);}   // 機架孔
function unit(g,x,y,w,h,ports){const gr=g.createLinearGradient(0,y,0,y+h);gr.addColorStop(0,TAN_L);gr.addColorStop(1,TAN_D);g.fillStyle=gr;g.fillRect(x,y,w,h);
  g.fillStyle='rgba(0,0,0,.25)';g.fillRect(x,y+h-1,w,1);
  if(ports){g.fillStyle=INK;const n=Math.floor((w-16)/7);for(let k=0;k<n;k++)g.fillRect(x+8+k*7,y+h*0.35,4,Math.max(2,h*0.3));}}
function grilleModule(g,y,h){unit(g,34,y,132,h,false);g.fillStyle=INK;for(let s=y+6;s<y+h-4;s+=5)g.fillRect(44,s,112,2);}   // 電源層／風扇模組
function door(g,smoke){g.fillStyle=`rgba(6,7,8,${smoke})`;g.fillRect(12,14,TW-24,TH-34);g.strokeStyle='#26282d';g.lineWidth=2;g.strokeRect(13,15,TW-26,TH-36);
  g.fillStyle='#8a9098';g.fillRect(TW-40,TH*0.46,6,52);g.fillRect(TW-46,TH*0.46+22,18,6);}
const DRAW={
  // NVL72：頂部電源層、上下兩段 compute tray，中間 NVLink switch tray（文件 p15 機櫃立面：compute／switch／compute）
  G:g=>{shellFrame(g);grilleModule(g,40,46);grilleModule(g,96,30);
    for(let y=150;y<690;y+=13){const sw=y>=360&&y<470;unit(g,30,y,140,11,true);if(sw){g.fillStyle='rgba(60,40,10,.18)';g.fillRect(30,y,140,11);}}},
  // 網路櫃：頂部模組、中段通風黑面、下段 leaf／shuffle box
  N:g=>{shellFrame(g);grilleModule(g,40,40);grilleModule(g,150,40);g.fillStyle='#141518';g.fillRect(34,210,132,150);
    g.fillStyle='#22242a';for(let y=216;y<356;y+=8)for(let x=40;x<160;x+=8)g.fillRect(x,y,4,4);
    for(let y=400;y<690;y+=30)unit(g,30,y,140,26,true);},
  // SN6600-LD 交換器櫃：頂部電源層，下方一整列 2U 交換器（文件 p35、p41 立面）
  W:g=>{shellFrame(g);grilleModule(g,50,36);for(let y=110;y<690;y+=34)unit(g,30,y,140,28,true);},
  S:g=>DRAW.W(g),
  L:g=>DRAW.W(g),
  C:g=>{DRAW.W(g);g.fillStyle='rgba(255,255,255,.08)';g.fillRect(30,110,140,580);},
  // Neutrino CPU：整面直條 blade
  U:g=>{shellFrame(g);grilleModule(g,44,34);unit(g,30,96,140,600,false);g.fillStyle='rgba(59,51,39,.55)';
    for(let x=36;x<168;x+=9)g.fillRect(x,100,2,592);g.fillStyle='rgba(59,51,39,.8)';for(let y=96;y<696;y+=60)g.fillRect(30,y,140,3);},
  Q:g=>DRAW.U(g),
  // LPU：密集水平 tray
  P:g=>{shellFrame(g);grilleModule(g,44,34);for(let y=96;y<696;y+=9)unit(g,30,y,140,7,false);
    g.fillStyle=INK;for(let y=96;y<696;y+=9)g.fillRect(150,y+2,12,3);},
  // STX：關門（深色玻璃），門後隱約可見儲存節點
  T:g=>{shellFrame(g);for(let y=60;y<690;y+=38){unit(g,26,y,148,32,false);g.fillStyle=INK;for(let x=32;x<168;x+=11)g.fillRect(x,y+4,8,24);}
    door(g,.8);g.fillStyle='#6fe07a';for(let y=80;y<680;y+=38)g.fillRect(28,y,3,3);},
  // 封閉櫃：黑色門片、把手、狀態標籤
  X:g=>{shellFrame(g);door(g,1);g.fillStyle='#2a2d33';g.fillRect(TW/2-1,16,2,TH-36);g.fillStyle='#9fd6ff';g.fillRect(44,60,22,14);},
};
const cache={};
function frontMat(code){
  if(!cache[code]){const t=tex(TW,TH,DRAW[code]||DRAW.X);
    cache[code]=new THREE.MeshStandardMaterial({map:t,roughness:.55,metalness:.15,emissiveMap:t,emissive:'#ffffff',emissiveIntensity:code==='X'?0.04:0.14});}
  return cache[code];}
const topMat=new THREE.MeshStandardMaterial({color:'#121316',roughness:.6,metalness:.4});
function createRack(code){
  const r=new THREE.Group();
  r.add(new THREE.Mesh(new THREE.BoxGeometry(D.RW-0.02,D.RH,D.RD),[M.dark,M.dark,topMat,M.dark,frontMat(code),M.dark]));
  r.userData.rack={code,name:(RACK_TYPES[code]||RACK_TYPES.X).name};
  return r;
}
Object.assign(DSX.equipment,{createRack,RACK_TYPES});
})();
