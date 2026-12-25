# DSX POD 園區檢視

六種 NVIDIA DSX POD（GPU、E/W Spine、N/S Core、Storage、CPU、LPU）的 3D 檢視頁。每台是 40' HC IT 貨櫃（18 個機櫃位、高架地板下配管、中央立管、機櫃頂黃色線槽）＋上方 Dry Cooler CDU＋左側 20' 800 VDC 電力貨櫃。可點選單台近看、開關門、爆炸拆解、依分類拆開、透視外殼。雙擊 `index.html` 即可執行（three.js r128 走 CDN，需要網路）。

- 依據：`NVIDIA_DSX_POD_Technical_Overview_v01_1167549.pdf`（NVIDIA Confidential，已用 `.gitignore` 排除，**不可 commit、不可上傳**）。
- 模型起點源自 [chimin11/DSX-POD-Demo](https://github.com/chimin11/DSX-POD-Demo)（© CHIMIN. Design，未附授權條款）；V3 起機櫃、冷卻器、內部構造已依上述文件重做，原版保留在 `_original/index.html` 與 git 紀錄。
- 計畫與進度、所有 ⚠ 推測值：`PLAN_V3_六種POD與DryCoolerCDU.md`。

## 架構

全部是 classic `<script>`（非 ES modules）。

### 函式庫層：DSX POD 設備模型（可單獨給其他專案載入，只輸出 `window.DSX`）
載入順序（需要先載入 three.js r128）：

| 檔案 | 輸出 | 內容 |
|:--|:--|:--|
| `js/core/util.js` | `DSX.util` | 貼圖產生 `tex/texHi`、`box`、`v3`、`clamp/ease`、零件標記 `tagPart` |
| `js/equipment/pod_dims.js` | `DSX.dims` | 40' HC 尺寸、高架地板高度、機櫃尺寸、18 個機櫃位 `slotX(i)`、中央立管位置 |
| `js/textures/shell.js` | `DSX.tex` | 貨櫃外殼、電力貨櫃貼圖 |
| `js/materials.js` | `DSX.mat` | 共用材質 `M`（含供／回水、線槽配色）、外殼材質清單 `shellMats` |
| `js/equipment/rack_types.js` | `createRack(code)`、`RACK_TYPES` | 10 種機櫃（文件樣式：黑框＋淺米色設備面） |
| `js/equipment/container_pod.js` | `createContainerShell()` | 底座、角柱、端牆、屋頂、側面板、門 |
| `js/equipment/pod_configs.js` | `DSX.POD_TYPES` | 六種 POD 的 18 機櫃位配置與規格（附文件頁碼） |
| `js/equipment/underfloor.js` | `createUnderfloor(slots)` | 高架地板骨架、地板下供（藍）回（紅）主管、各櫃分支、中央立管 |
| `js/equipment/cable_tray.js` | `createCabling()` | 機櫃頂黃色線槽（立管處下凹）、光纖配線箱 |
| `js/equipment/dry_cooler_cdu.js` | `createDryCoolerCDU()` | Dry Cooler CDU：鋼框、2×10 風扇、V 型盤管、10" 主管、泵浦、膨脹槽、補水槽、過濾器、控制盤 |
| `js/equipment/power_center.js` | `createPowerCenter()` → `{parts, doors}`、`createBusbar(a,b)` | 20' 800 VDC 電力貨櫃（V5 Phase 3：外殼＋4 片門、35 kV 進線開關櫃、SST 模組 ×4、直流配電櫃、控制盤＋BMS、電纜架、排風扇、百葉；**內部全為 ⚠ 示意**，文件無內部資料）、母線 |
| `js/equipment/pod.js` | `createPOD(opts)`、`explodePOD(pod,k,filter)` | **單台 POD 組裝入口** |

```js
const pod = DSX.equipment.createPOD({type:'gpu', cooler:true, powerCenter:true});   // type：gpu / ew / ns / storage / cpu / lpu
scene.add(pod.group);
DSX.equipment.explodePOD(pod, 1);                         // 0 組好 → 1 完全拆開
DSX.equipment.explodePOD(pod, 1, d => d.cat === 'rack');  // 只拆某類
```

- 座標：POD 中心在原點、地面 y=0、長邊沿 x、**正面（門片側）朝 +z**、機櫃正面也朝 +z。整合到「資料中心設計」（正面 -z）時轉 180°。
- 每個零件 `userData.dsx = {id, type, index, cat, explode, base}`；`cat`：structure / shell / floor / piping / cabling / rack / cooler / power。
- 機櫃代碼：G GPU、N 網路、W E/W spine、S N/S spine、C core、Q 控制平面、U Neutrino、T STX、P LPU、X 封閉櫃。

### 精細外觀層（`js/fine/`，只給兩個頁面顯示用，`tools/export_ifc.js` 不載入）
| 檔案 | 內容 |
|:--|:--|
| `kit.js` | 建模工具 `Kit`（倒角方塊、迴轉體、彎管、法蘭、閥、錶）、色表 `C`、標籤圖集、`make(key,fn)` 幾何快取 |
| `pod_fine.js`／`cooler_fine.js`／`power_fine.js` | IT 貨櫃與機櫃／Dry Cooler CDU／電力貨櫃的精細模型，以零件 `type` 對應（`DSX.fine.defs`） |
| `campus_fine.js` | 園區頁低面數版 |
| `vehicles.js` | 施工機具（曳引車、骨架拖車、履帶吊車、推土機、挖土機、多軸板車…）與 `Fleet`（每種機具一個 InstancedMesh）；只給園區頁 |
| `machines.js` | 施工機具精細版：履帶逐片、油壓缸、輪胎花紋、駕駛室；會動的部件（鏟刀、車斗、鋼輪、拌合筒、挖斗連桿）拆成獨立零件。放在 `vehicles.js` 之後、`site.js` 之前 |
| `rigging.js` | 吊裝與變電站施工機具：汽車吊（逐節伸縮臂）、貨櫃吊架、吊鉤、警示圈、扭鎖與固定座、試吊塊、真空注油設備、試驗車。放在 `machines.js` 之後、`site.js` 之前 |
| `site.js` | 園區永久工程：道路、基座、圍籬、路燈（`DSX.site.build()`）；並呼叫 `substation.js` |
| `substation.js` | 161/35 kV 變電站模型（`DSX.substation()`）：每件設備是獨立吊件 `Pieces`，平時在完成位置，部署動畫逐件吊裝；⚠ 型式、尺寸、接線全為假設 |
| `apply.js` | `DSX.fine.apply(pod)` 掛到 `createPOD()` 的零件上；`environment()` 環境反射 |

- `js/equipment/*.js` 的原零件移到圖層 1：不顯示，供滑鼠點選、hover 說明；尺寸與位置以它們為準，改尺寸時兩邊都要改。
- 圖層 2 為小細節（螺栓、連接埠、小標籤），只有選中的那台顯示。陰影只在畫面內容改變時重算。
- ⚠ 閥件、錶計、線管、固定件、盤面與機櫃內部構造為示意，文件只有外觀圖。

### 檢視頁
`js/viewer.js`：六台 3×2 排列（順序同文件 p10）、名稱標籤、點選近看（選後排時隱藏正前方那台）、資訊卡（文件 p11 規格）、開關門／爆炸／分類只作用在選中那台、透視作用在全部。除錯用 `window.DSXViewer`（`select(i)`、`setExplode(k)`、`setXray(on)`）。

### 說明內容（V5）
- `js/guide.js`（檢視層，輸出 `window.DSXGuide`）：資訊卡的「三個貨櫃」「冷卻迴路」、零件 hover 說明 `describePart()`、「組成 AIDC 說明」面板 `aidcHTML()`（32K GPU 參考配置、網路三層圖、場站條件、⚠ 待確認）。
- 資料欄位（只新增、未改既有欄位）：`RACK_TYPES[code].desc`、`POD_TYPES[type].role`、`POD_TYPES.gpu.breakdown`（p13 功率拆解）。
- 選中一台 POD 後，滑鼠移到機櫃、CDU 零件、立管、電力貨櫃上會顯示名稱與用途；資訊卡有 18 個機櫃位色帶。
- 32K GPU 台數（GPU 64、E/W 4、N/S 2）是依文件 p15、p34、p40 推出；Storage／CPU／LPU 台數文件未寫。

### AIDC 貨櫃群配置（V5 Phase 2）：`campus.html`＋`js/campus.js`＋`css/campus.css`
- 32K GPU 參考叢集：4 個運算群（每群 16 GPU POD＋1 E/W Spine POD，p40）2×2 排列，中間核心區（N/S Core A 北端、B 南端，p34；Storage／CPU 中段）。
- POD 用簡化方塊（40' IT＋上層 40' CDU＋20' SST），只載入 `pod_dims.js`、`pod_configs.js`，不載入完整設備模型。
- 右下可調：Storage／CPU 台數、長邊間距、車道寬、群間距（全部 ⚠ 假設，預設 2／2／3 m／8 m／15 m）；圖層：E/W、N/S＋OOB、35 kV 電力、分區、上層 CDU。
- V5 Phase 4 互動：頂部容量卡（MaxP／MaxQ／MaxLPS 切換，IT MW、SST 容量、散熱容量、IT÷SST、僅 32K GPU 叢集；不放 PUE）；運作原理動畫（電力流黃、E/W 綠雙向、N/S 藍、Dry Cooler 熱氣∝負載）；導覽 7 步（自動播放、← → 鍵）；hover 顯示 kW；點選飛近；N/S Core A 故障模擬（流量改走 B）。動畫只示意方向與相對大小。
- V5 Phase 5 精簡：光點／熱氣改為呼吸燈（光纖、電力色帶明暗起伏，週期 E/W 1.6 s、N/S 2.4 s、電力 3.2 s；CDU 頂面橘光∝負載）；版面收斂為左上標題膠囊（明細預設收合）、頂部兩行容量卡、右上點選卡、底部導覽卡（進度點）、右下膠囊式控制列；電力圖層預設關閉，導覽講到供電時自動顯示。
- V5 Phase 6 更正 E/W 拓撲：依 p17、p44，E/W 是全叢集共用的兩層 leaf–spine（4 台 E/W POD 共 512 spine，每台 GPU POD 對每台 E/W POD 各 2 條 1152F，E/W POD 之間不互連）。原本「每群 16 台 GPU POD 只接本群 E/W」為錯誤理解；4 台 E/W POD 改放核心區，導覽、點選卡、AIDC 說明同步更正。16SU Group 是 N/S 網路的分群單位。
- 點一台 POD：顯示規格，並把它的光纖路徑亮起來。除錯用 `window.DSXCampus`（`pick`、`setMode('top')`、`look(pos,target)`）。
- 變電站（⚠ 假設）：161 kV 兩回線進站，主變 100 MVA × N+1。台數 ＝ ⌈POD 數 × 2.5 MW ÷ 0.95 ÷ 100⌉ ＋ 1，隨配置參數重算（74 台 → 3 台）。
- 部署動畫 `js/campus_deploy.js`（⚠ 工序為假設）：12 階段，畫面完全由時間 T 決定，可拖曳、倒退、變速；離開時還原。每班吊車由中央往外退；車流單向（東西側進、中央出）。
- 整地、管溝、基座道路在 `js/campus_civil.js`（⚠ 地形、挖填位置、工序時間為示意）：清表 25 cm → 挖填平衡（每層 30 cm）→ 精整與密度試驗；挖土機用兩連桿反算大小臂角度，機具高度跟著當時地形。土方量由畫面地形積分。改位置或時間後，用 `DSXCampus.deploy.S.mac`（機具外框）和 `S.men` 檢查碰撞。
- 變電站段在 `js/campus_sub.js`（⚠ 站位、噸級、工序時間為示意）：每台吊車一份工作表（`plan()`：移位路徑、每一吊的取件點、安裝點、起訖時間），時間單位是該階段開始後的秒數。改工作表後，用 `S.subC` 比對「吊件對已裝設備」和「吊臂對設備」，再用 `S.mac`、`S.men` 檢查機具與人員。
  核算資料：吊車荷重表 `CHART`（SANY SCC1500A-1，37 m 主臂）、IT 貨櫃重 `WT`（文件 p11；GPU、CDU、SST 未提供）、生產力 `RATE`（⚠ 假設，要改工作天就改這裡）。「工程量與核算」面板由目前配置即時計算。
  管溝與基坑是把地形挖空（`digMask` 貼圖記錄每處的施工順序，片段著色器 discard），底下另有溝壁、墊層、管、鋼筋。
  規則：吊掛物下方、尾部迴轉半徑 5.86 m 內不得有人；相間距 2.75 m；板車載 HC 貨櫃總高 4.0 m。
  改階段長度、車速或路徑後，要重新檢查板車之間、吊車、空中貨櫃有沒有相碰。除錯用 `DSXCampus.deploy`（`start()`、`seek(秒)`、`play(false)`、`stop()`）。
- 截圖：`node tools/probe.js campus.html <輸出.png> "DSXCampus.setMode('top')"`

### 驗證
- 語法：`for f in $(find js -name '*.js'); do node --check "$f"; done`
- 畫面：`node tools/probe.js index.html <輸出.png> [額外JS]`（Edge headless，獨立暫存 profile，列出 console 錯誤並截圖），例：`DSXViewer.select(0)`。
- 六種配置對照：`node tools/probe.js "tools/pod_sheet.html?focus=0" <輸出.png>`（`focus=0..5` 近看第幾台、`cooler=1` 顯示冷卻器），跟文件 p10 比對。

### 匯出 IFC2X3（給「資料中心設計」、Revit、Navisworks）
```
node tools/export_ifc.js            # 產生 export/DSX_GPU_POD.ifc（--type gpu|ew|ns|storage|cpu|lpu、--out、--three）
node tools/verify_ifc.js            # 用「資料中心設計」的 IFC 解析器檢查（只讀平台檔案）
```
- 需要 r128 的 `three.min.js`，預設讀「資料中心設計」的 `vendor/three.min.js`。
- 每個構件帶 `Pset_AIDC_Engineering.DeviceType`，在平台「匯入 IFC」時直接對應成平台設備；`PowerKw`／`CoolingCapacity` 帶入 kW。
- 整組轉 180°，匯入平台後正面朝畫布 -y（平台慣例）；20' 電力貨櫃在 +x 側。
- 封閉櫃 11、16–18 號與光纖配線箱沒有指定型別，匯入時會出現在確認畫面的「未分類」。
- `export/` 不進 git（內容源自 NVIDIA 機密文件）。對應表與 ⚠ 推測見 `PLAN_V4_IFC匯出.md`。
