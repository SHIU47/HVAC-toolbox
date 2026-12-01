# 資料中心設計平台：AI 接手須知

## 定位（2026-11-09 使用者決定）
- 本程式是**設備佈局（layout）工具**：2D 平面配置、3D 檢視、間距／淨空／容量檢核、BOM 與圖面匯出。
- **不做 PUE／能耗計算**，那些交給 `C:\Users\30468\Desktop\PUE計算`。不要再把 PUE、冷卻耗電、COP 換算加回來。
- 容量類檢核要保留：IT kW、空冷／液冷容量、CDU 流量與建議管徑、N+1 備援、UPS 容量。
- **V1.2 起已移除 CFD 熱場模擬、3D「工程決策」面板、2D「BIM 工程指標概況」卡**（2026-11-23 使用者決定），不要再加回來。工程估算視窗（`sim.js`）與狀態列指標保留。
- 改版計畫在 `docs/plans/`：`V1.2_佈局優化計畫.md`、`V1.3_設備範本與模型計畫.md`（都已完成；開工前先讀最新那份的 §7）。
- **正面慣例**：全程式「正面＝本地 -y（2D）＝本地 -z（3D）」；液冷 QDC、空調接管在背面。熱通道封閉時機櫃背面朝通道，冷通道封閉時正面朝通道。

## 架構
- 全部是 classic `<script>`，**不是 ES modules**，這樣雙擊 `index.html`（file://）就能用。載入順序以 `index.html` 尾端為準。
- 主要模組：
  - `js/objects.js`：設備定義與屬性
  - `js/layout2d.js`：2D 編輯，檔案最大
  - `js/render3d.js` + `js/models3d.js`：3D 檢視（無 CFD）
  - `js/section_box3d.js`：3D 剖面框（6 平面材質局部切割、六面把手拖曳、標籤／射線過濾）
  - `js/section.js`：剖面（`state.sections` 清單、OBB 投影、管線斷面／投影、長度量測工具、匯出 PNG、平面圖剖線標示）
  - `js/symbols.js`：2D 設備圖塊（改圖塊先看 `tests/ui_probe/symbol_sheet.html`）
  - `js/icons.js`：SVG 圖示，由 `node tools/build_icons.js` 產生，新增圖示名稱後要重跑
  - `js/dialog.js`：共用對話框，**不要用 `window.prompt/confirm`**（Electron 不支援 prompt）
  - `js/project.js`：存檔、自動儲存（IndexedDB）、首頁、最近專案
  - `js/metrics.js`：工程指標，全程式共用同一份 `computeMetrics()`
  - `js/validation.js`：規則檢核
  - `js/schema.js`：存檔格式與舊版遷移
  - `js/ifc_import.js`：IFC 解析（一個構件一筆，Revit 族群／類型、IfcSystem、樓層）、匯入確認畫面、匯入摘要（`getLastSummary()`，之後給排程交換檔用）
  - `js/ifc_classify.js`：IFC 設備分類規則與「記住的對應」（`localStorage` 鍵 `aidc.ifcMapping.v1`，不寫進專案檔）。新增設備關鍵字改 `EQUIP_RULES`，排除／只統計改 `EXCLUDE_RULES`／`COUNT_RULES`，並在 `tests/ifc-classify-test.js` 補案例
  - `js/ifc_export.js`：IFC2X3 匯出（只能用 IFC2X3 有的類別，例：線架用 IfcFlowSegment）
- 真實設計圖樣本（`docs/*.ifc`、`docs/*.dxf`）不進 git；IFC 分析器的計畫與進度見 `docs/plans/V1.5_P2_Revit-IFC分析器計畫.md`。
- 存檔格式 `formatVersion` 定義在 `schema.js`（目前 v5），改格式前要先問使用者。
- UI 色票在 `style.css` 的 `:root`（VS Code 2026 Dark），不要再加霓虹色、光暈、emoji、全大寫字距標題。
- `_archive/`、`release/` 不要改。

## 工程假設
- 全部集中在 `js/assumptions.js`，每項附 label 和出處；標「⚠ 待確認」的是沿用舊程式、還沒有出處的值。
- 機櫃熱量怎麼分給 CDU 和機房空氣，一律呼叫 `rackKw()`、`rackLiquidKw()`、`rackAirKw()`，不要另外寫比例。metrics、render3d、ailayout 都已經改用這組函式。
- 機櫃屬性 `liquidPct`（液冷比例 %）：換冷卻方式或 preset 時會自動帶入預設值；舊存檔沒有這個欄位時，依冷卻方式取預設值。

## 驗證
- `npm test`：冒煙測試、`tests/metrics-test.js` 工程數值驗算（手算對照）、`tests/project-roundtrip-test.js` 存檔格式遷移、`tests/ifc-import-test.js` IFC 解析、`tests/ifc-classify-test.js` IFC 分類。改計算邏輯或存檔格式時要同步補案例。
- `npm run test:ifc-sample`：用 `docs/` 的真實 Revit IFC 樣本驗收設備數量（缺檔自動跳過）。改 IFC 解析或分類規則後要跑。
- 畫面與瀏覽器流程：`node tests/ui_probe/probe.js <情境.js> [--png out.png]`（Edge headless＋CDP，獨立暫存 profile）。情境範例在 `tests/ui_probe/scenarios/`：`save_flow.js`（存檔流程）、`lock_flow.js`（鎖定規則）、`section_flow.js`（剖面）、`orientation_flow.js`（正背面）、`template_flow.js`（範本）、`pipe_flow.js`（管線連接與碰撞）、`model3d_sheet.js`（3D 模型總覽截圖）、`test_ifc_roundtrip.js`（IFC 自匯出再匯入）、`ifc_confirm_flow.js`（IFC 確認畫面＋摘要，用真實樣本，缺檔略過）、`demo_scene.js`（示範場景，第一行加 `window.__view='section'` 等切換畫面）。
- `node --check js/<檔名>.js`：語法檢查。
- 看畫面用 Edge headless 截圖，一定要加 `--user-data-dir=<暫存資料夾>`。不要模擬滑鼠，也不要截全螢幕。

## 知識圖譜（graphify）
- 圖譜在 `graphify-out/`（不進 git）。開工前先看 `graphify-out/GRAPH_REPORT.md`，或用 `graphify query "<問題>"` 查詢。
- 改完程式後執行 `/graphify . --update`，只會重新抽取有改過的檔案。
- 限制：每個模組都是 `const X = (() => {...})()` 的 IIFE 寫法，AST 只抽得到檔案層級和頂層函式，抽不到模組內部的函式。細節還是要直接讀程式。

## 已知待改
2026-11-09 已修：
- 液冷比例三處不一致
- 一次側排熱改成分層檢核
- N+1 改用各台實際容量
- 機櫃正面淨空納入所有實體設備
- 工程假設集中到 assumptions.js
- Phosphor 圖示改為本機檔案
- SEA 單檔 exe 打包流程補齊

仍待處理：
1. N+1 只看全場合計，還沒有依 POD 或迴路分組逐一檢核，因為設備之間沒有歸屬資料，要做就得新增存檔欄位。2N 也只看容量，沒有檢查 A/B 迴路是否獨立。
2. ~~管路衝突與標高~~：V1.3 已做（`validation.js _checkPipeClash`，管線 vs 設備／管線／走線架，含標高）。
3. `assumptions.js` 裡標「⚠ 待確認」的值需要出處：hybrid 70%、PG25/PG30 物性、各項淨距。liquid 87% 已附 HPE 出處，但原文還沒逐字核對。
4. 房間統計（metrics 的 rooms）沒有區分樓層。

## 打包
- Electron 可攜版：`npm run dist`，輸出 `release/資料中心設計平台 <版本>.exe`（單一檔，約 70 MB）。公司電腦沒有建立 symlink 的權限，所以 `package.json` 設定 `signAndEditExecutable: false` 跳過簽章工具。代價是 exe 沒有數位簽章，同事第一次開啟可能跳出 SmartScreen 警告。發新版前記得改 `version`。
- Node SEA 單檔 exe：`npm run build:sea`。流程是 bundle.js 自動收集 `index.html`、`style.css`、`js/`、`vendor/`、`assets/`，用 base64 內嵌，產生 SEA blob，再注入 node.exe。`compile_exe.js` 會用 `npx postject`，第一次執行會從 npm 下載這個套件。
