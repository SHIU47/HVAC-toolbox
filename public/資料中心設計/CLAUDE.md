# 資料中心設計平台：AI 接手須知

## 定位（2026-11-09 使用者決定）
- 本程式是**設備佈局（layout）工具**：2D 平面配置、3D 檢視、間距／淨空／容量檢核、BOM 與圖面匯出。
- **不做 PUE／能耗計算**，那些交給 `C:\Users\30468\Desktop\PUE計算`。不要再把 PUE、冷卻耗電、COP 換算加回來。
- 容量類檢核要保留：IT kW、空冷／液冷容量、CDU 流量與建議管徑、N+1 備援、UPS 容量。
- **V1.2 起已移除 CFD 熱場模擬、3D「工程決策」面板、2D「BIM 工程指標概況」卡**（2026-11-23 使用者決定），不要再加回來。工程估算視窗（`sim.js`）與狀態列指標保留。
- 改版計畫在 `docs/plans/`，檔名以版本開頭（V1.2～V1.9e，目前全部完成）。**開工前先讀版本號最新的那份**（2026-12-14 時是 `V1.9g_檢核準則範本計畫.md`；V1.9f 穿牆套管的已知限制見該計畫 §8），以及 `路線圖_設計圖匯入到進度排程.md`。`history_` 開頭的是舊計畫，只供參考。
- 目前版本：**V1.9g**（`package.json` 的 `version` 對應為 1.9.7，字母 a～g 對應 1～7）。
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
  - IFC 細部 3D：`vendor/web-ifc-*.js`（由 `tools/build_web_ifc.js` 產生）。匯入時物件記 `ifcRef`（構件 expressID、匯入當下位置角度、附掛構件），3D 依物件目前位置套位移（V1.9e）
  - `js/dxf_import.js`：DXF 2D 參考底圖（只當底圖，不轉設備）；`js/dxf.js`：DXF 匯出
  - 配管（V1.9 系列）：
    - `js/nozzles.js`：設備管口資料、座標轉換、規格庫匯入（原廠資料不可進 repo，測試用「示範型號」）
    - `js/piping_loops.js`：迴路表與配管準則範本（範本＋使用者覆蓋＋自動判斷，每項附出處標籤）；範本例：`presets/criteria_dsx.local.json`（不進 git）
    - `js/auto_route.js`：自動配管引擎 v2；碰撞、死路、系統／口徑不符一律由 `checkPiping` 單一檢查。管線穿牆由 `classifyWallCrossing` 判定（V1.9f）：完整貫穿列入 `penetrations`（套管清單），不算碰撞；牆 `penetrable: 'false'` 時當障礙物
    - `js/pipe_sizing.js`：管徑估算（Darcy-Weisbach＋Swamee-Jain；缺流速／摩阻／物性時不計算）
    - `js/fluid_props.js`：PG25 物性表（DOWFROST LC 25 TDS，20～40 °C；未查證溫度不編造）
    - 給外部 AI 的交換檔 v2 說明：`docs/AI配管說明.md`
  - `js/mep_draw.js`：管線／Cable Tray／Busway 繪製（V1.7）；`js/elev_edit.js`：高程編輯、視圖範圍（V1.8）
  - `js/equip_types.js`：專案設備表（各類設備預設規格）；`js/presets.js`：機櫃快速選型
  - `js/templates.js`：快速配置產生器；`js/ailayout.js`：規則式自動排櫃
  - `js/schedule_export.js`：排程交換檔匯出，給 `C:\Users\30468\Desktop\專案管理`（V1.5 P1）
  - `js/state.js` 單一狀態來源；`js/history.js` Undo/Redo（整包 snapshot）；`js/geom.js` 幾何與鎖點
- 真實設計圖樣本（`docs/*.ifc`、`docs/*.dxf`）不進 git；IFC 分析器的計畫與進度見 `docs/plans/V1.5_P2_Revit-IFC分析器計畫.md`。
- 存檔格式 `formatVersion` 定義在 `schema.js`（目前 **v9**，各版差異見該檔第 48～52 行註解），改格式前要先問使用者。選填欄位（例 `ifcRef`）可以不升版、不寫遷移，但要補 roundtrip 測試。
- UI 色票在 `style.css` 的 `:root`（VS Code 2026 Dark），不要再加霓虹色、光暈、emoji、全大寫字距標題。
- `_archive/`、`release/` 不要改。

## 工程假設
- 全部集中在 `js/assumptions.js`，每項附 label 和出處；標「⚠ 待確認」的是沿用舊程式、還沒有出處的值。
- **檢核準則（V1.9g）**：`LAYOUT_CRITERIA_KEYS` 列的 9 個判斷門檻可依專案覆寫，取值順序「使用者覆蓋 → 範本 → 內建」，一律用 `assume()`／`resolveAssumption()` 取，不要在程式裡另外讀 `ASSUMPTIONS[key].value`。專案存在 `extensions.layoutCriteria`；畫面在 `js/layout_criteria_ui.js`。範本 JSON 格式見 `docs/plans/V1.9g_檢核準則範本計畫.md` §5，案場範本放 `presets/*.local.json`（不進 git）。檢核訊息用 `assumptionBasis(key)` 附依據。
- 機櫃熱量怎麼分給 CDU 和機房空氣，一律呼叫 `rackKw()`、`rackLiquidKw()`、`rackAirKw()`，不要另外寫比例。metrics、render3d、ailayout 都已經改用這組函式。
- 機櫃屬性 `liquidPct`（液冷比例 %）：換冷卻方式或 preset 時會自動帶入預設值；舊存檔沒有這個欄位時，依冷卻方式取預設值。

## 驗證
- `npm test`：冒煙測試、`metrics-test`（工程數值手算對照）、`project-roundtrip-test`（存檔格式遷移）、`ifc-import-test`、`ifc-classify-test`、`schedule-export-test`（排程交換檔）、`mep-phase4-test`、`nozzles-test`（管口、配管檢查、管徑、PG25）、`multi-hall-regression-test`（多廳自動配管須 0 碰撞、0 死路）、`wall-penetration-validation-test`（規則檢核穿牆）、`layout-criteria-test`（檢核準則取值順序）。改計算邏輯或存檔格式時要同步補案例。
- `npm run test:ifc-sample`：用 `docs/` 的真實 Revit IFC 樣本驗收設備數量（缺檔自動跳過）。改 IFC 解析或分類規則後要跑。
- 畫面與瀏覽器流程：`node tests/ui_probe/probe.js <情境.js> [--png out.png]`（Edge headless＋CDP，獨立暫存 profile）。情境範例在 `tests/ui_probe/scenarios/`：`save_flow.js`（存檔流程）、`lock_flow.js`（鎖定規則）、`section_flow.js`（剖面）、`orientation_flow.js`（正背面）、`template_flow.js`（範本）、`pipe_flow.js`（管線連接與碰撞）、`model3d_sheet.js`（3D 模型總覽截圖）、`test_ifc_roundtrip.js`（IFC 自匯出再匯入）、`ifc_confirm_flow.js`（IFC 確認畫面＋摘要，用真實樣本，缺檔略過）、`demo_scene.js`（示範場景，第一行加 `window.__view='section'` 等切換畫面）、`ifc_follow_flow.js`（IFC 幾何跟隨物件）、`mep_*_flow.js`（管線繪製）、`elevation_*.js`（高程）、`section_box_*.js`（3D 剖面框）、`equip_types_*.js`（設備表）、`dxf_underlay_flow.js`（DXF 底圖）、`wall_penetration_flow.js`（穿牆套管）、`layout_criteria_flow.js`（檢核準則視窗與存讀）。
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
5. V1.9e 已知限制：IFC 匯入後各自成為物件的子設備（CDU 內泵浦等）不跟宿主移動；Revit「只統計」管段與 2D IFC 管線疊圖維持原位；複製的物件共用同一個 `ifcRef.eid`，3D 只跟隨第一個。
6. ~~管線穿牆被算成碰撞~~：V1.9f 已做（穿牆套管清單）。Cable Tray／Busway／風管穿牆仍算碰撞。
7. `validation.js` 共 7 條規則。V1.9g 起門檻可由檢核準則範本提供出處；DSX 範本只規定冷／熱通道寬，其餘仍是內建 ⚠。
8. ~~配管準則開檔沒讀回、換專案不清空~~：2026-12-14 已修（layout2d init 清空、loadProjectData 還原）。

## 打包
- Electron 可攜版：`npm run dist`，輸出 `release/資料中心設計平台 <版本>.exe`（單一檔，約 70 MB）。公司電腦沒有建立 symlink 的權限，所以 `package.json` 設定 `signAndEditExecutable: false` 跳過簽章工具。代價是 exe 沒有數位簽章，同事第一次開啟可能跳出 SmartScreen 警告。發新版前記得改 `version`。
- Node SEA 單檔 exe：`npm run build:sea`。流程是 bundle.js 自動收集 `index.html`、`style.css`、`js/`、`vendor/`、`assets/`，用 base64 內嵌，產生 SEA blob，再注入 node.exe。`compile_exe.js` 會用 `npx postject`，第一次執行會從 npm 下載這個套件。
