# 水泵／風機通用選型工作室 — 實作計畫

取代 `public/水管風管壓損計算.html`（功能與 風管計算、冰水管路計算、HydroFlow Studio 重疊）。

- 位置：`public/pump-fan-select/`（index.html + css/app.css + js/*，引擎獨立）
- 兩個模式：**水泵**（直接輸入 Q/H）、**風機**
- 風機型式：離心前傾 FC、後傾 BC、翼型 AF、Plug/EC fan、軸流（管道軸流 tubeaxial、導葉軸流 vaneaxial）
- 風機功能：風機曲線、系統曲線、AMCA 201 system effect、密度修正（溫度／海拔）、VFD 節能與年耗電（與 IGV／出口風門比較）、Three.js 3D 風機
- 風格：乾淨的計算工具風格，比照 `chiller-pump/`（不用彩色 Figma 風；見 memory ui-colorful-figma-style）
- `chiller-pump/` 保持原樣，水泵引擎、曲線圖、3D 兩邊共用

---

## Phase 0 — 盤點結果（已完成）

### 可用 API（已讀過原始碼確認）

| 來源 | API |
|---|---|
| `chiller-pump/js/engine.js` | `PumpEngine.design(g, L, loopKey)` → `{ok, invalid[], Qtot, N, Qd, Hd, Hsel, pump{Qbep,Hbep,s,etaBep,npshrBep,rpm,z,Pbep}, nq, nqRange, sys{Hst,k}, rReq, r, op{Q,Qt,H,eta,P,npshr,x}, op100, ro, Pmax, motor{kw,eff,req,sf,nonOverload,oversize}, elecPer, elecTot, hydKW, wireToWater, npsha, npshMarginReq, pAtm, pv, annualKWh, partLoad[], curves{s100,sR,sysPts,qSysMax}, por, warnings[{lvl,key,v}]}`；另匯出 `headAt, TYPES, waterRho, waterCp, waterPv, atmPressure, MOTOR_KW, CURVE_END_X, KW_PER_RT, M3H_TO_GPM` |
| 同上，`design()` 內部 | 流量來源：`heatKW = g.rt × factor × 3.51685`、`Qtot = heatKW/(ρ·cp·L.dt)`（engine.js:135、:149）；驗證 `rt`、`dt`（:138–139）；`loopKey==='cw'` 只影響冷卻水係數和氣冷停用（:127、:134、:145） |
| 同上，內部函式（未匯出） | `MOTOR_EFF`、`pickMotor`、`motorSF`、`VFD_EFF=0.97`、`POR=[0.70,1.20]` |
| `chiller-pump/js/chart.js` | `PumpChart.render(host, cfg)`；cfg：`series[{pts:[[x,y]],axis:'L'|'R',noTip,…}]`、`markers[{x,y,axis,…}]`、`bands[]`、`xMax`、`xLabel`、`yL{label}`、`yR{label,max,step}`、`fmtL/fmtR/fmtX`、`hover`、`aria`。用法參考 `chiller-pump/js/app.js` 的 renderHQ / renderPerfChart |
| `chiller-pump/js/pump3d.js` | `Pump3D.create(container)` → `{setModel(type,{stages,color,flow,motor}), setSpeed(rpm), setCutaway(b), setAutoRotate(b), resetView()}`；Three r128 全域 `THREE` + `THREE.OrbitControls`（CDN 與 `chiller-pump/index.html` 相同） |
| `chiller-pump/js/i18n.js` | 宣告全域 `const I18N`（zh/en），水泵警告、型式、KPI 文字都在這裡 |
| `chiller-pump/css/app.css` | 乾淨版 tokens 與元件：hero topbar、panel、seg、loop-btn、kpi、checks、ds-grid、v3d |
| `air-properties/js/psychro.js` | `Psy.patm(z)`、`Psy.state(t,W,P)`（含 ρ、v），供空氣密度使用 |

### 要避免的地方
- 新工具的 i18n **不可**再宣告 `I18N`，會跟 `chiller-pump/js/i18n.js` 撞名。改用 `I18N_PF`，水泵文字從 `I18N` 讀。
- `PumpEngine` 沒有匯出 `pickMotor`、`MOTOR_EFF`。風機引擎要用的話，先在 engine.js 的 return 加上匯出，不要自己另外複製一份表。
- 不要改變 chiller-pump 現有的計算結果（Phase 1 要做回歸測試）。
- Python 沒有安裝，測試一律用 Node：`new Function(src + ';return X;')()`。

### 會受影響的引用
- `index.html:2735` 入口卡 `PRL-01 專業壓損計算書` → 改名為水泵／風機選型、換 icon 和說明。
- `Data center Cal/js/assumptions.js:42,48` 與 `excel_export.js:35` 的文字「可用本站『水管風管壓損計算』工具」→ 改成指向 HydroFlow Studio／冰水管路計算（**先問使用者**）。

---

## Phase 1 — 水泵引擎加「直接流量」模式

**要做的事**
1. `chiller-pump/js/engine.js` `design()`：當 `L.qDirect > 0`（m³/h）時，令 `Qtot = L.qDirect/3600`、`heatKW = null`，並略過 `rt`／`dt`／`cwFactor` 的驗證與氣冷判斷；`loopKey` 傳 `'gen'`。
2. return 加匯出 `pickMotor, MOTOR_EFF, motorSF, VFD_EFF, POR`（給風機引擎用）。

**驗證**
- Node：chiller-pump 預設 `chw`／`cw` 兩組結果，修改前後 JSON 完全相同（先存一份 baseline）。
- `qDirect = 300 m³/h`、`head = 30 m`，5 種泵型 × VFD on/off，都沒有 NaN、`ok:true`。

---

## Phase 2 — 風機引擎 `pump-fan-select/js/fan_engine.js`

**型式資料（無因次曲線，x = Q/Q_bep）**：每型一張表，內容為 `x → ψ/ψ_bep（全壓）`、`η/η_bep`，用單調三次插值。

| 型式 | η_bep（全壓） | ψ_bep | φ_bep | 特性 |
|---|---|---|---|---|
| FC 前傾 | 0.65 | ≈2.2 | ≈0.55 | 低流量有 surge dip、功率隨流量上升（會過載） |
| BC 後傾 | 0.80 | ≈1.0 | ≈0.25 | 功率在 BEP 附近有峰值，不過載 |
| AF 翼型 | 0.86 | ≈0.9 | ≈0.25 | 同 BC，效率較高 |
| Plug／EC | 0.70（靜壓基準） | ≈0.9 | ≈0.22 | 無蝸殼，可多台陣列，EC 直接調速 |
| Tubeaxial | 0.65 | ≈0.3 | ≈0.35 | 有 stall 區，關斷功率最大 |
| Vaneaxial | 0.80 | ≈0.35 | ≈0.30 | 同上，效率較高 |

（ψ = Δp_t/(ρu²/2)、φ = Q/(πD²/4·u)。以上是典型值，程式內標註為「典型型錄值，正式選型以廠商型錄為準」。）

**計算流程**
1. **密度**：`ρ = P/(0.287042·(T+273.15))·(1+W)/(1+1.607858W)`（P 由海拔求，`Psy.patm`）；標準空氣 1.204 kg/m³。型錄換算：`Δp_std = Δp_act × 1.204/ρ`、`P_act = P_std × ρ/1.204`。
2. **需求壓力**：外部靜壓 + 機內元件（濾網、盤管等，使用者輸入）+ system effect；選擇靜壓或全壓基準，`Pv_out = ρv²/2`，出口風速由選定尺寸的出口面積求。
3. **System effect（AMCA 201）**：入口（彎頭距離／R/D、入口箱、Plug fan 離牆距離 < 0.75D）與出口（有效直管長度 100/50/25/12/0%、出口後彎頭）各給 loss coefficient C × Pv，**預設值為近似值，可由使用者覆寫**，並在說明中註明。
4. **尺寸與轉速**：由 ψ_bep、φ_bep 反求 `u`、`D`，D 取 R20 標準尺寸（250, 280, 315, 355, 400, 450, 500, 560, 630, 710, 800, 900, 1000, 1120, 1250, 1400, 1600, 1800, 2000 mm），再用二分法求出讓設計點落在曲線上的轉速：皮帶傳動任意轉速、直結取極數轉速（50/60 Hz 可選）、EC 連續可調但有上限。檢核葉尖速度與型式比轉速。
5. **運轉點**：系統曲線 `Δp = Δp_fix + k·Q²`（`Δp_fix` = VAV 靜壓設定值）；多台並聯（Plug 陣列）。
6. **馬達與傳動**：沿用 `PumpEngine.pickMotor`／`MOTOR_EFF`；皮帶傳動損失依 AMCA 203 Fig. L-1 近似（依功率約 3–8%）；EC 效率約 0.90（含控制器）；FC 型以全曲線最大功率檢核過載。
7. **部分負載**（流量 100% → 30%）：
   - VFD／EC：依相似定律加系統曲線求解，扣馬達與 VFD 效率。
   - 出口風門：全速沿風機曲線移動，依物理求解。
   - IGV：用 DOE-2 曲線 `FPLR = 0.58435 − 0.57851·PLR + 0.99416·PLR²`（標註來源）。
8. **年耗電**：小時分佈（預設 VAV 分佈，可改；定風量則全年 100%），算年 kWh、電費（NT$/kWh），以及 VFD 相對風門／IGV 的節省量。
9. **警告**：選點偏離 BEP、運轉點落在 stall/surge 區、FC 過載、軸流關斷功率、葉尖速度過高、出口風速過高、system effect > 10%、馬達過大等。

**驗證（Node）**：6 型 × 皮帶／直結／EC × 定風量／VAV 都沒有 NaN；同一設計點下 AF 的耗電 < BC < FC；VFD 在 50% 流量時的功率比約 0.15–0.25；IGV 落在 DOE-2 曲線上；密度修正後，海拔 1500 m 的功率約 ×0.85。

---

## Phase 3 — 3D 風機 `pump-fan-select/js/fan3d.js`

**照抄** `chiller-pump/js/pump3d.js` 的骨架（renderer、燈光、OrbitControls、地面陰影、`fit`、`applyCutaway`、`resize`、`loop`、`disposeModel`，約 :9–58、:330–413），API 相同：`Fan3D.create(el)` → `{setModel(type,{drive,arrangement,size}), setSpeed(rpm), setCutaway, setAutoRotate, resetView}`。

- 離心：蝸殼（`THREE.Shape` 對數螺線 + `ExtrudeGeometry`）、出風口；葉輪依型式不同：FC 約 40 片短前彎葉片、BC 約 12 片平直後傾、AF 約 12 片翼型；皮帶傳動有馬達、皮帶輪、皮帶；直結則馬達直接連接。
- Plug：開放葉輪（背板 + 進風錐）+ 機架，沒有蝸殼。
- 軸流：圓筒外殼、輪轂與 6–9 片扭曲葉片、內嵌馬達；vaneaxial 加導葉。
- 葉輪依轉速旋轉，剖視模式讓殼體半透明。

**驗證**：用 scratchpad 測試頁（比照之前的 `v3d.html`）渲染 6 型 + 剖視，headless Chrome 截圖。

---

## Phase 4 — 介面

- `index.html`：照抄 `chiller-pump/index.html` 結構（hero topbar、aside panel、main），topbar 放「水泵｜風機」模式切換。Script 順序：`../security.js`、Three CDN、`../chiller-pump/js/engine.js`、`chart.js`、`pump3d.js`、`i18n.js`、`../air-properties/js/psychro.js`、`./js/fan_engine.js`、`fan3d.js`、`i18n.js`（I18N_PF）、`app.js`。
- `css/app.css`：從 `chiller-pump/css/app.css` 複製，順便清掉沒用到的 `--hero`／`--g-chw`／`--g-cw`／`--loop-grad`。
- **水泵模式**：輸入流量（m³/h、L/s、GPM）、揚程、靜揚程、水溫、運轉＋備用台數、泵型、轉速、選點 % BEP、VFD、NPSH 條件、年運轉時數。輸出比照 chiller-pump：KPI、H-Q 曲線、效率／功率／NPSH 圖、3D、檢核、部分負載、規格表。
- **風機模式**：輸入風量（CMH、CFM、m³/s）、靜壓組成、溫度／海拔／RH、型式、傳動方式、台數、system effect 條件、控制方式、時數分佈、電價。輸出：KPI（軸功率、馬達、全壓／靜壓效率、轉速、葉輪徑、年耗電）、P-Q 曲線（含 stall 區、不同轉速曲線、系統曲線、運轉點）、功率曲線、VFD／IGV／風門三條部分負載功率比較圖、年耗電與節省、3D、檢核、規格表。
- 數字欄位都要有 ▲▼ 步進與鍵盤 ↑↓（照抄 `air-properties/js/app.js` 的 `spin`／`stepField`）。
- `?lang=en`，用 localStorage 保存輸入。

**驗證**：headless 截圖 zh／en × 水泵／風機，各型式都切換過，沒有版面溢出。

---

## Phase 5 — 轉址與入口

1. `水管風管壓損計算.html` → 轉址 stub 到 `pump-fan-select/index.html`（照抄 `冰機換算水泵.html` 的寫法）。
2. `index.html:2735` 入口卡改名為「水泵／風機選型」，換 icon、更新說明。
3. Data center Cal 的引用文字：**先問使用者**再改。

---

## Phase 6 — 最終驗證

- Node：Phase 1 回歸測試 + Phase 2 數值測試全部重跑。
- `grep -n "NaN\|undefined" ` 截圖 DOM dump。
- chiller-pump 頁面重新截圖，確認共用引擎改動沒有影響它。
- 確認 `pump-fan-select/` 裡沒有宣告 `const I18N`。
- dist/ 要重新 build 才能部署（未 commit）。
