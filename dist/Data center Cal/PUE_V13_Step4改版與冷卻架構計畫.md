# PUE V13：Step 4 冷卻設計類型重整與 UI/UX 改版計畫

> 撰寫日期：2026-12-23  
> 基準版本：`main`（V12.2 Phase 3 完成後；回歸基準 `tools/pue_regression/baseline_after_V12_2.json`）  
> 狀態：✅ **已完成（V13 Phase 1–3 全數完成）**

---

## 0. 給接手 AI 的說明

1. **開工先讀**：本檔 §1～§3 與 §5 進度追蹤表，確認最新 `git status` 與 `git log -n 5`。
2. **核心原則**：本版改動只**新增**冷卻架構與重構 Step 4 介面；**既有 9 款架構的計算結果、既有 JSON 專案檔與泰國三案必須維持 0 差異**。
3. **執行禁忌**：
   - 採雙擊 `index.html`（`file://` 協定）架構：**禁止 ES modules 與本機 `fetch()`**，一律以 `<script>`＋`window.X` 全域變數載入。
   - 新增 `js/cooling/archs/*.js` 時，**必須同步更新 `index.html` 與 `tools/pue_regression/harness.js` 的載入順序**（`check_harness_order.js` 會守門）。
   - 不動 `dist/`、不執行 `build.js`（Firebase 部署由使用者決定）。
   - `git push` 前必須先詢問使用者。
   - 不使用 `git add -A`（保留工作區既有的舊 `.md` 刪除紀錄與未追蹤 `projects/`）。
4. **雙語同步**：所有新增／修改文字同步補齊 `js/i18n_zh.js` 與 `js/i18n_en.js`，英文模式維持 0 中文字元。
5. **每個 Phase 必跑驗證**：
   - `node tools/pue_regression/unit_checks.js`
   - `node tools/pue_regression/run.js --compare tools/pue_regression/baseline_after_V12_2.json`（預期 **0 差異**）
   - 泰國三案（`projects/*.json`，必 `await st.weatherLoadingPromise`）確認 PUE／WUE／熱與能量平衡 0 差異。

---

## 1. 設計類型重整方案（Cooling Architecture Taxonomy）

### 1.1 液冷迴路（7 款，分 3 組）

| 分組 | 架構 ID | 名稱 | 冰機 | 耗水 | 說明 / 引擎做法 |
|:--|:--|:--:|:--:|:--:|:--|
| **零耗水乾式** | `dry_cooler_pure` | 純乾冷器（Pure Dry Cooler） | 無 | 無 | 既有，保留不變 |
| | `dry_cooler_trim` | 乾冷器 + 修整冰機（NVIDIA DSX） | Trim | 無 | 既有，保留不變 |
| **節水／蒸發自然冷卻** | `adiabatic_tower` | 絕熱乾冷器（零冰機） | 無 | 低（僅高溫噴霧） | 既有，保留不變 |
| | **`adiabatic_trim`**（新增） | **絕熱乾冷器 + 修整冰機** | **Trim** | **低（僅高溫噴霧）** | 複用 `stage_adiabatic` + `stage_chiller`；高溫濕熱區免除容量缺口 |
| | `cooling_tower_hx` | 密閉式冷卻水塔（零冰機） | 無 | 有 | 既有，保留不變 |
| | **`open_tower_phe`**（新增） | **開式冷卻水塔 + 板熱 PHE（零冰機）** | **無** | **有** | 複用 `stage_evap_tower` + 強制 `hasPhe: true`，與密閉塔明確區隔 |
| **機械冰水** | `water_chiller` | 水冷式冰水主機 + 濕式水塔 | 全額／WSE | 有 | 既有；**新增 `enableWse` 開關**支援板熱 WSE 自然冷卻旁通（舊專案預設 `false`，確保 0 差異） |

### 1.2 氣冷迴路（冷源 × 終端解耦）

將現行把「冷源」與「終端」混在一起選的設計拆開：

| 維度 | 選項 | 說明 |
|:--|:--|:--|
| **冷源（`architecture`）** | `water_cooled_chiller` | 水冷式冰水主機 + 濕式冷卻塔（含板熱 WSE） |
| | `air_cooled_chiller` | 氣冷式冰水主機（零耗水；支援內建 FC 盤管機型） |
| | `chilled_water_plant` | 廠區集中冰水管網（District Cooling） |
| **機房終端（新增獨立欄位 `airTerminalType`）** | `'crah'`（預設） | 傳統 CRAH / 風牆（FWU） |
| | `'rdhx'` | 背板式熱交換器（RDHX），**可自由搭配上述 3 種冷源** |

> **向下相容**：既有專案使用 `architecture: 'rdhx'` 時，100% 保留舊路徑與引擎行為，**不自動遷移、不改變任何計算結果**；只有使用者在 UI 主動切換新選項時才寫入 `airTerminalType`。

---

## 2. Step 4 UI/UX 改版設計（3 子分頁＋左樹右面板）

告別現行 5 個大區塊垂直堆疊長捲動，頂部固定 **3 個橫向子分頁**（每頁即時顯示 `✓ / ✗` 與異常數燈號）：

| 子分頁 | 負責內容 | 核心互動設計 |
|:--|:--|:--|
| **Tab 1：架構與分組** | 決定液冷／氣冷系統類型、是否共用主機房 | 1. **視覺化架構圖卡**（依 3 組排列）：每張卡片標示「耗水／零耗水」「冰機／零冰機」「簡易流路圖」與適用氣候提示。<br>2. **氣冷冷源 × 終端（CRAH/FWU vs RDHX）分開點選**。<br>3. 下方直接放 **共用主機房分組** 快捷鈕（整場共用／按 Hall 分組／各單元獨立），不再藏於收合區塊。 |
| **Tab 2：水溫與設計基準** | 全廠水溫鏈、流體、批次揚程與冗餘 | 1. **互動式水溫鏈流程圖**：`TCS → CDU → FWS → PHE → 排熱 → 外氣門檻` 與 `CHW → CRAH/RDHX`。<br>2. **即時自然冷卻預估條**：改水溫當下即時顯示本案場 8,760h 的自然／部分／機械冷卻時數佔比。<br>3. 整合室外迴路流體（清水／乙二醇）、批次泵揚程（未套用高亮提示）、批次冗餘設定。 |
| **Tab 3：設備選型與檢核** | 主機房、終端總表、例外單元選型與檢核 | **左導覽樹 ＋ 右工作區**：<br>- **左側固定清單**：主機房清單／終端設備總表（CDU, CRAH/RDHX）／獨立或覆寫單元，每項亮綠／紅燈與不合格項數，提供「僅看異常」篩選。<br>- **右側工作區**：點哪個就只顯示該區之「系統拓樸圖（支援橫向捲動）＋ 選型表 ＋ 一鍵自動選型」，不再上下來回找。 |

**筆電寬度相容**：以 `1366×768` 與 `1280×720` 為主要驗收尺寸，右側選型表與拓樸圖皆置於 `overflow-x-auto` 容器並維持合理 `min-w`。

---

## 3. 分 Phase 執行計畫

### Phase 1：冷卻架構擴充與引擎接線（既有組合 0 差異）
- 新增 `js/cooling/archs/liquid_adiabatic_trim.js`（`adiabatic_trim`）與 `js/cooling/archs/liquid_open_tower_phe.js`（`open_tower_phe`）。
- 擴充 `js/cooling/archs/liquid_water_chiller.js` 支援 `enableWse`（預設 `false`）。
- 擴充氣冷 `airTerminalType`（`'crah'` 預設 vs `'rdhx'`）與 `sizing_engine.js`、`equipment_schedule.js`、`store.js`、`i18n_zh.js`、`i18n_en.js`。
- 同步更新 `index.html` 與 `tools/pue_regression/harness.js` 載入順序。
- **驗收**：新增架構單元測試（含 WSE 開關、開式塔＋PHE approach、絕熱塔＋Trim 零缺口、RDHX 搭配 3 種冷源）；`run.js --compare baseline_after_V12_2.json` **0 差異**；泰國三案 **0 差異**。
- **Commit**：`V13 Phase 1: 新增絕熱塔+Trim、開式塔+PHE、水冷冰機 WSE 與氣冷終端解耦`

### Phase 2：Step 4 UI/UX 三分頁與圖卡重構（計算 0 差異）
- 重構 `js/views/view_cooling.js`：
  - 頂部固定 3 子分頁導航＋異常燈號。
  - Tab 1：視覺化架構圖卡＋氣冷冷源/終端分離＋共用機房分組快捷鈕。
  - Tab 2：互動水溫鏈＋即時 8,760h FC 預估條＋流體與批次設定。
  - Tab 3：左系統樹＋右工作區（拓樸圖＋選型表＋僅看異常＋一鍵自動選型）。
- 同步補齊 `js/i18n_zh.js` 與 `js/i18n_en.js`（EN 模式 0 中文字元）。
- **驗收**：`unit_checks.js` 全過、`run.js --compare baseline_after_V12_2.json` **0 差異**、1366px 筆電寬度瀏覽器截圖核對 Tab 1/2/3 與 ZH/EN 雙語。
- **Commit**：`V13 Phase 2: Step 4 UI/UX 改版（三分頁、架構圖卡與左樹右面板）`

### Phase 3：拓樸圖與報表同步
- 更新 `js/views/schematics/*.js` 支援 `adiabatic_trim`、`open_tower_phe`、`water_chiller` WSE 旁通標示與 `airTerminalType: 'rdhx'` 標示。
- 確認 `js/views/view_report.js` 與 `js/excel_export.js` 正確顯示新架構名稱、設備明細與雙語標籤。
- **驗收**：`unit_checks.js` 全過（含英文模式 0 中文字元檢查）、`run.js --compare baseline_after_V12_2.json` **0 差異**。
- **Commit**：`V13 Phase 3: 拓樸圖、計算書與 Excel 報表同步支援新架構`

---

## 4. 向下相容與風險控制

| 風險 | 控制做法 |
|:--|:--|
| 破壞舊專案或泰國三案結果 | `enableWse` 預設 `false`、`airTerminalType` 預設 `'crah'`、既有 `architecture: 'rdhx'` 路徑完整保留不自動遷移。 |
| 架構字串硬編碼違反 P2-5 守門 | 全面透過 `CoolingArchRegistry.get(id)?.flags` 判斷特性（`isTrim`、`hasPhe`、`supportsWse`、`usesEvap` 等）。 |
| 新增檔案漏加 `harness.js` | 必跑 `unit_checks.js`（含 `check_harness_order.js`）。 |
| 大改 `view_cooling.js` 造成輸入失焦或捲動跳動 | 保留 `activeId` / cursor 復原與 `tab`/`selectedNodeId` 狀態記憶，切換樹狀節點不重跳分頁。 |

---

## 5. 進度追蹤表（多 AI 接力用）

| Phase | 狀態 | Commit | unit_checks | 回歸比對 vs `baseline_after_V12_2.json` | 備註 |
|:--|:--:|:--|:--|:--|:--|
| 計畫撰寫 | ☑ 完成 | `7ec21ae` | — | — | 2026-12-23 建立並隨 Phase 1 一併提交 |
| Phase 1（冷卻架構擴充） | ☑ 完成 | `7ec21ae` | 334 / 0 | `baseline_after_V12_2.json`（0 差異） | 2026-12-23 完成：新增 `adiabatic_trim`、`open_tower_phe`、`water_chiller` WSE 與氣冷 `airTerminalType` 解耦；修 `store.js` 傳 `peakWb` 給 `trimOperatingPoint`；泰國三案 0 差異 |
| Phase 2（Step 4 UI/UX 重構） | ☑ 完成 | `abdad89` | 331 / 0¹ | `baseline_after_V12_2.json`（0 差異） | 2026-12-23 完成：三分頁＋Tab 1 雙 SVG 架構流路圖＋Tab 2 獨立模式水溫可編輯＋即時 8,760h FC 預估條＋Tab 3 左系統樹瘦身（232px）與拓樸 `min-w-[640px]` 去裁切；泰國乾冷器實案 DOM 驗證通過；EN 標籤 0 中文 |
| Phase 3（拓樸圖與報表同步） | ☑ 完成 | （本次 commit） | 332 / 0¹ | `baseline_after_V12_2.json`（0 差異） | 2026-12-24 完成：消除 `openTowerTitle`/`openTowerLine1` 鍵衝突；補齊 `adiabatic_trim` 絕熱塔藍圖與雙溫門檻、`open_tower_phe` 隔離說明、`water_chiller` WSE 旁通分歧 SVG、3 種氣冷架構 `airTerminalType: 'rdhx'` 拓樸；同步 `view_report.js`（§4/§5 雙語與後綴）與 `excel_export.js`（封面/Sheet 2/Sheet 5A）；修 `store.js` `designConditions()` 快取隨語系切換重算；泰國三案 0 差異且帳本全平衡 |

> ¹ `V13-P1-1~4` 合併為單一測試故 Phase 2 總數由 334 調為 331；Phase 3 新增 `V13-P3` 合併測試後為 332。全套執行時因多組 `freshCtx()` 累積 vm context 達 Node 預設 4 GB heap 上限，本次以 `node --max-old-space-size=8192` 執行通過（測試框架瘦身另記待辦，不在 V13 範圍內）。
