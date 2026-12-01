> ⚠ 舊計畫，僅供參考（2026-11-30 整理歸檔）。原檔名 gemini-code-1792042133391.md，多數內容已於 V1.2 執行；現行計畫與規則以 CLAUDE.md、docs/plans/V1.3 為準。

# CAD + BIM 混合設計系統：架構驗證、模組精細化與工業級 UI/UX 升級執行計畫 (Execution Spec)

## 0. 執行角色與任務目標 (Role & Objective)
你現在是一位具備 10 年以上經驗的 **資深 CAD/BIM 圖學架構師 (Three.js / WebGL / Computational Geometry)** 與 **工業級工程軟體 UI/UX 專家**。
本專案是一個結合 **2D CAD 精確製圖** 與 **3D BIM 參數化模型/工程驗證** 的桌面端/Web 應用程式（包含 Electron 封裝）。

請根據本執行計畫書，依序讀取專案中的 `/js/` 核心模組與 `index.html`，進行**全面檢查驗證、演算法與模型精細度加強，以及專業工程級 UI/UX 介面重構**。

> **⚠️ 執行鐵律 (Execution Rules)**：
> 1. **禁止破壞既有狀態流**：修改任何模組前，必須先確認 `js/state.js` 與 `js/schema.js` 的資料結構相容性。
> 2. **禁止給出省略代碼**：在輸出修改時，請針對指定檔案輸出完整函式或完整模組，嚴禁使用 `// ... existing code ...` 敷衍帶過核心邏輯。
> 3. **保持單向資料流與歷史紀錄支援**：所有對圖元（Entities）或 BIM 元件（Objects）的新增、修改、刪除，都必須完整觸發 `js/history.js` (Undo/Redo) 與 `js/validation.js`。

---

## 1. 系統核心架構盤點與預檢 (Phase 1: Audit & Verification)

在動手修改程式碼之前，請先讀取以下檔案並驗證其邊界條件（Edge Cases）：

1. **狀態與資料結構 (`js/state.js`, `js/schema.js`, `js/history.js`, `js/project.js`)**
   - **檢查點**：確認 2D CAD 圖元（線段、多段線、標註）與 3D BIM 元件（機櫃 Rack、精密空調 CRAC/CRAH、液冷分配單元 CDU、管線/風管、冷熱通道封閉）的 UUID、屬性 Schema、圖層（Layer）與群組關係是否一致。
   - **修正目標**：確保深拷貝（Deep Clone）在 `history.js` 中不會遺失自訂工程參數（如散熱量 kW、風量 CFM、冷凍水流量 LPM、管徑 DN 等），並加入 JSON Schema 載入時的向後相容防呆機制（Migration Fallback）。

2. **幾何核心與 2D 畫布 (`js/geom.js`, `js/layout2d.js`, `js/commands.js`)**
   - **檢查點**：驗證向量運算、線段交點、點到線段距離、多邊形碰撞（AABB / OBB / SAT 分離軸定理）是否存在浮點數精度誤差（Floating-point precision issues，需設定 $\epsilon = 10^{-6}$）。
   - **檢查點**：檢查 `layout2d.js` 在高倍率縮放（Zoom）與平移（Pan）時的座標轉換（Screen Space $\leftrightarrow$ World Space）是否精確。

3. **3D 渲染與參數化模型 (`js/render3d.js`, `js/models3d.js`, `js/section.js`)**
   - **檢查點**：檢查 `render3d.js` 與 `models3d.js` 在每次狀態更新時，是否正確釋放（Dispose）舊的 `BufferGeometry` 與 `Material`，防止 WebGL 記憶體洩漏（Memory Leak）。

---

## 2. 各模組精細度強化規範 (Phase 2: Module Granularity & Engineering Enhancement)

請針對以下核心模組進行深度精細化升級：

### 2.1 2D CAD 製圖引擎精細化 (`js/layout2d.js`, `js/geom.js`, `js/commands.js`)
* **智慧物件鎖點系統 (Advanced OSNAP)**：
  - 升級鎖點邏輯，支援：**端點 (Endpoint)**、**中點 (Midpoint)**、**中心點 (Center)**、**交點 (Intersection)**、**垂直點 (Perpendicular)** 與 **設備接管點/連接器 (MEP Connector Snap)**。
  - 在畫布上繪製清晰的鎖點視覺標記（例如：端點為綠色方框、中點為綠色三角形、中心點為圓圈、接管點為菱形）。
* **動態輸入與極座標追蹤 (Dynamic Input & Polar Tracking)**：
  - 當使用者繪製線段、牆體或移動 BIM 設備時，在滑鼠游標旁即時渲染 HUD 浮動標籤（顯示當前長度 $L$、角度 $\theta$、以及 $\Delta X, \Delta Y$），並支援鍵盤直接輸入數值鎖定距離。
  - 加入 $0^\circ, 45^\circ, 90^\circ$ 極座標虛線導引線（Alignment Guides）。
* **CAD 標準圖層與線型完善**：
  - 區分結構牆柱、冷熱通道邊界、電力橋架、供回水管線（冰水/冷卻水 CW/CDU 二次側）之標準線寬、虛線樣式（Dash Array）與顏色編碼。

### 2.2 3D BIM 模型與視覺化精細度 (`js/models3d.js`, `js/render3d.js`, `js/section.js`)
* **設備幾何細節層次 (LOD & Parametric Details)**：
  - 將原本單調的方塊（BoxGeometry）升級為具工程辨識度的組合幾何（Group）：
    - **機櫃 (Server Rack / AI Rack)**：加入前後網孔門紋理或邊框細節、頂部出線孔、U 數刻度指示，以及機櫃正面方向指示箭頭（確保冷熱通道方向一目了然）。
    - **空調與液冷設備 (CRAH / FanWall / CDU)**：加入風扇百葉格柵、出風/回風方向 3D 箭頭標示、以及頂部或底部的法蘭接管口（MEP Connectors）。
    - **地板與天花板系統**：精確表現高架地板（Raised Floor）網格、開孔磚（Perforated Tiles）開孔率視覺差異，以及上方匯流排（Busway）/ 管線吊架層高（Elevation $Z$）。
* **3D 剖面箱與即時量測 (`js/section.js`)**：
  - 強化 `section.js` 的 Clipping Plane（剖面平面）視覺效果：在被切開的牆體或設備剖面上渲染醒目的剖面封口顏色（Stencil Buffer 或 Section Cap 框線），並提供滑桿可即時動態拖曳 $X, Y, Z$ 三軸剖面位置。
* **光影與環境質感 (`js/render3d.js`)**：
  - 引入柔和的環境光遮蔽感、地面陰影（Contact Shadows）與抗鋸齒（MSAA / FXAA），並支援「真實材質模式 (Realistic)」、「線框透視模式 (X-Ray / Wireframe)」與「工程熱圖模式 (Thermal Heatmap)」一鍵切換。

### 2.3 BIM 工程規則驗證與物理模擬 (`js/validation.js`, `js/metrics.js`, `js/sim.js`, `js/ailayout.js`)
* **即時碰撞與淨空檢查 (Clash Detection & Clearance Validation)**：
  - 在 `validation.js` 中，除了檢查實體重疊（Hard Clash）外，必須加入**工程維運淨空檢查（Soft Clash / Clearance）**：
    - 機櫃前方開門與維修淨空（例如 $\ge 1200\text{ mm}$）。
    - 空調/CDU 設備檢修空間是否被柱子或牆體阻擋。
    - 當發生衝突時，在 2D 與 3D 視圖中將衝突元件高亮閃爍（紅框/半透明紅），並在驗證面板列出座標與修正建議。
* **機房關鍵指標精算 (`js/metrics.js`)**：
  - 即時計算並更新：總 IT 負載 (kW)、總製冷能力 (kW)、冗餘度 ($N+1$ / $2N$ 狀態判定)、冷媒/冰水總需求流量、功率密度 ($\text{kW/Rack}$ 及 $\text{kW/m}^2$)、地板使用率與預估 PUE。
* **物理場與熱流模擬精細化 (`js/sim.js`)**：
  - 強化溫度場與氣流場（或液冷熱分佈）的視覺化：提供平滑的 Colorbar 色階圖例（例如 $18^\circ\text{C}$ 藍 $\rightarrow 27^\circ\text{C}$ 綠 $\rightarrow 40^\circ\text{C}+$ 紅），支援顯示局部熱點（Hotspots）警示與流線（Streamlines / 粒子流向動畫）。

### 2.4 DXF 與工程報表匯出 (`js/dxf.js`, `js/export.js`)
* **標準 CAD DXF 分層匯出 (`js/dxf.js`)**：
  - 確保匯出的 `.dxf` 檔案包含完整的 `TABLES` (LTYPE, LAYER) 與 `ENTITIES` 區段。
  - 不同類別的 BIM 物件必須自動分配至對應的標準 CAD 圖層（例如 `A-WALL`、`E-RACK`、`M-HVAC`、`M-PIPE`、`G-ANNO-DIMS`），並包含尺寸標註與設備編號文字（TEXT），讓工程師用 AutoCAD 打開時可直接用於施工圖深化。
* **BOM 物料清單與計算書匯出 (`js/export.js`)**：
  - 支援匯出結構化工程 BOM 表（包含設備型號、尺寸、數量、單機功耗/冷量、總計）與機房審查報告。

---

## 3. 工業級 UI/UX 全面重構規範 (Phase 3: UI/UX Perfection)

請徹底檢視 `index.html` 與相關事件綁定 (`js/main.js`, `js/toast.js`, `js/i18n.js`)，將介面升級為如同 **Autodesk Revit / AutoCAD / Blender** 般緊湊、高資訊密度且直覺的現代深色專業工程介面（Industrial Dark Theme）：

### 3.1 視覺設計系統 (Design Tokens)
* **色彩規範**：
  - 主背景色：`#0f141c` (畫布底色)、`#161d26` (面板背景)、`#1e2733` (卡片/輸入框背景)。
  - 邊框與分隔線：`#2a3646` (`1px solid`)，提升面板邊界銳利度。
  - 強調色 (Accent)：`#0ea5e9` (CAD 主題藍)、`#10b981` (驗證通過/安全綠)、`#f59e0b` (警告/裕度不足橘)、`#ef4444` (碰撞/過熱危險紅)。
* **字體規範**：
  - 所有數值、座標、尺寸、工程單位（mm, kW, CFM, LPM）一律強制使用等寬字體 (`JetBrains Mono`, `Fira Code`, `Consolas`, `monospace`) 並加上 `font-variant-numeric: tabular-nums`，確保數字跳動時版面絕對穩定。

### 3.2 佈局與互動體驗 (Workspace Layout & Ergonomics)
1. **頂部專業功能區 (Top Ribbon / Command Bar)**：
   - 分類群組：`檔案/專案`、`2D 繪圖 (牆/線/標註)`、`BIM 設備插入`、`AI 自動排佈`、`分析與熱模擬`、`視圖切換 (2D / 3D / 雙視窗同步 Split View)`。
   - **新增「雙視窗同步分割模式 (2D/3D Split View)」**：允許畫面左半部操作 2D CAD 平面圖、右半部即時同步預覽 3D BIM 空間，支援拖曳分隔線調整比例。
2. **左側設備庫與結構樹面板 (Library & BIM Scene Tree)**：
   - 分頁切換：Tab 1 為「元件庫 (`library.js` / `presets.js`)」，提供搜尋過濾與清晰的設備規格預覽卡；Tab 2 為「模型結構樹 (BIM Hierarchy)」，依圖層與系統分類列出場上所有元件，支援單獨隱藏/鎖定/定位（Focus）。
3. **右側動態屬性與工程儀表板 (BIM Inspector & Engineering Metrics)**：
   - **未選取物件時**：顯示全場機房工程指標總覽（總冷量平衡表、空間利用率、驗證警告列表 `validation.js`）。
   - **選取單一/多個物件時**：顯示精確的幾何屬性（$X, Y, Z$, 旋轉角 $\theta$, 尺寸 $W \times D \times H$）與 BIM 工程參數（散熱功率、風量、液冷接口參數、樓層歸屬），修改數值即刻雙向驅動 2D 與 3D 畫布更新。
4. **底部 CAD 狀態列與命令列 (CAD Status Bar & Command Prompt)**：
   - 實作經典 CAD 底部狀態列：
     - 左側：命令提示輸入框（支援快捷指令輸入與操作步驟提示，如 `指定第一點 -> 指定第二點或輸入長度`）。
     - 右側：即時顯示滑鼠世界座標 $(X, Y, Z)$、網格間距（Grid Spacing）、以及快速開關按鈕：`[GRID 網格]`、`[SNAP 鎖點]`、`[ORTHO 正交]`、`[POLAR 極座標]`、`[SECTION 剖面]`、`[SIM 模擬]`。
5. **快捷鍵與微互動優化**：
   - 支援完整工程快捷鍵：`Esc` (取消當前指令/取消選取)、`Space / Enter` (重複上一個指令)、`Del` (刪除)、`Ctrl+Z / Ctrl+Y` (復原/重做)、`R` (旋轉設備 $90^\circ$)、`M` (測量工具)、`F` (視角置中 Fit to View)。

---

## 4. AI 模型執行步驟指令 (Step-by-Step Execution Prompt)

請按照以下四個階段依序執行，**每完成一個階段請向我報告修改摘要與驗證結果**：

- **Step 1：全專案靜態審查與 Bug 清單列表**
  讀取 `index.html` 與 `/js/*.js` 所有檔案，列出目前已發現的潛在 Bug、未閉合的狀態更新、記憶體洩漏風險與計算誤差。
- **Step 2：核心幾何、狀態與 2D/3D 引擎升級**
  執行修改 `geom.js`, `state.js`, `layout2d.js`, `models3d.js`, `render3d.js`, `section.js`，落實 OSNAP 鎖點、動態尺寸 HUD、3D 設備精細化模型與資源釋放。
- **Step 3：工程驗證、模擬與匯出模組升級**
  執行修改 `validation.js`, `metrics.js`, `sim.js`, `dxf.js`, `export.js`，強化淨空碰撞檢查、熱流色階圖例與標準分層 DXF 匯出。
- **Step 4：工業級 UI/UX 與雙視窗佈局重構**
  執行修改 `index.html`, `main.js`, `commands.js`，完成深色工程設計系統、2D/3D 同步分割視窗（Split View）、底部 CAD 狀態列與全套鍵盤快捷鍵。