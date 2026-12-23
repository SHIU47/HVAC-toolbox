// 六種 DSX POD 的機櫃配置與規格（函式庫層，資料檔）
// 來源：NVIDIA DSX POD Technical Overview v01（2026-11-23）；頁碼寫在 source
// slots：18 個機櫃位（1–18，左到右；9 與 10 之間是中央立管），代碼：
//   G = VR NVL72 GPU 櫃      N = 網路櫃（含 shuffle box / leaf）   W = E/W spine 櫃（SN6600-LD）
//   S = N/S spine 櫃          C = N/S core 櫃                      Q = Neutrino 控制平面櫃
//   U = Neutrino CPU 櫃       T = STX 儲存櫃（Gluon）               P = LPU 櫃
//   L = LPU POD 網路櫃（交換器堆疊外觀，p10）
//   X = 封閉櫃（⚠ 推測：1–4 為 800 VDC 配電／DC+BMS（p21 標示 PDU、DC + BMS），其餘為預留／CRAC 選配位）
// 各位置由文件 p10、p13 外觀圖判讀（2026-12-03 以 p10 高解析放大逐櫃核對 N/S Core、LPU）；LPU 文件無任何規格。
window.DSX = window.DSX || {};
DSX.POD_TYPES = (() => {
const s=str=>{const a=str.replace(/\s/g,'').split('');if(a.length!==18)throw new Error('POD slots must be 18: '+str);return a;};
return {
  gpu:{name:'GPU POD',slots:s('XXXX NNNGG GXGGGG XXX'),
    it:'7× VR NVL72 GPU 櫃＋3× 網路櫃',power:'1.7 MW @MaxP／1.4 MW @MaxQ／1.2 MW @MaxLPS',weight:'–',
    network:'N/S 2× SN6600-LD、E/W 16× SN6600-LD、OOB SN2201-LD',source:'p11、p13、p15'},
  ew:{name:'E/W Spine POD',slots:s('XXXX XWWWW WWWWXX XXX'),
    it:'8× E/W spine 櫃（128 台 SN6600-LD＋1 tan-leaf）',power:'413 kW TDP',weight:'約 23.2 t',
    network:'外部 IO：128× 1152F trunk（GPU 櫃）',source:'p11、p40、p41'},
  ns:{name:'N/S Core POD',slots:s('XXXX NSSSS CQQQQ XXXX'),
    it:'1× 網路櫃＋4× spine 櫃＋1× core 櫃＋4× CPU 控制平面櫃（依 p10 外觀；p11 表寫 4 switch＋4 shuffle＋最多 4 CPU 控制平面櫃，p35 立面為 4 spine＋1 core＋1 CPU）',power:'336 kW TDP',weight:'37.4 t',
    network:'45× SN6600-LD（32 spine、8 core、4 CPU leaf、1 OOB）',source:'p10、p11、p34、p35'},
  storage:{name:'Storage POD',slots:s('XXXX NTTTT TTTTTT XXX'),
    it:'10× STX 儲存櫃（每櫃 16 Gluon 節點）＋1× 網路櫃；2× Neutrino L10 控制節點',power:'390 kW',weight:'22.4 t',
    network:'N/S 8× SN6600-LD、OOB 13× SN2201-LD',source:'p11、p27'},
  cpu:{name:'CPU POD',slots:s('XXXX UUUUU UUUUNX XXX'),
    it:'9× Neutrino L11 櫃（Agent Sandbox Serving）＋1× 網路櫃',power:'1.8 MW',weight:'28.7 t',
    network:'N/S 12× SN6600-LD、OOB 9× SN2201-LD',source:'p11、p21'},
  lpu:{name:'LPU POD',slots:s('XXXX XPPPP PLLXXX XXX'),
    it:'5× LPU 櫃＋2× 網路櫃（⚠ 文件僅有外觀圖 p10，無規格，數量依圖判讀）',power:'–',weight:'–',network:'–',source:'p10'},
};
})();
// ---- 說明用欄位（檢視頁資訊卡）：role 在 AIDC 中的角色；breakdown 功率拆解（僅 GPU POD 文件有表，p13） ----
(() => {const T=DSX.POD_TYPES;
T.gpu.role='運算單元（SU = 7 個 GPU 櫃）。32K GPU 參考規模約 64 台。對外 11 條 trunk：E/W 8× 1152F → E/W Spine POD；N/S＋OOB 2× 576F → N/S Core POD；LPU fabric 1× 1152F（預留）（p11、p13、p15、GPU POD Network 頁）';
T.gpu.breakdown={cols:['MaxP','MaxQ','MaxLPS'],rows:[
  {name:'GPU 櫃',qty:7,kw:[227,187,156]},{name:'E/W 網路櫃',qty:2,kw:[28,28,28]},{name:'N/S 網路櫃',qty:1,kw:[14,14,14]}],
  total:[1659,1379,1162],src:'p13'};
T.ew.role='GPU 之間的運算網路（scale-out）。每 16 台 GPU POD 配 1 台；外部 128× 1152F 正好接 16 台 GPU POD × 8 條。一櫃一個 plane（p40、p41）。⚠ p11 表寫 12 個網路櫃，p40 寫 8 櫃';
T.ns.role='叢集對外、儲存、控制網路的核心，兼叢集控制平面（128 個控制節點）。32K GPU 配置；A／B 兩台做 HA；場站 uplink 2× TAN、2× SMN（p34、p35）';
T.storage.role='KV Cache、HSS、檔案系統。走 N/S 網路接到 N/S Core POD（4× 1152F）。所需台數文件未寫，依 workload 決定（p27）';
T.cpu.role='Agent Sandbox Serving（CPU 運算）。走 N/S 網路接到 N/S Core POD（2× 1152F）。所需台數文件未寫（p21）';
T.lpu.role='文件只有外觀圖。GPU POD 預留 1× 1152F 的 LPU fabric trunk，推測用來接 LPU POD（⚠ 推測，GPU POD Network 頁）';
})();
