# PUE V12.2：全面驗證與 UI/UX 修正計畫

> 撰寫日期：2026-12-23  
> 基準版本：`main` @ `932398c`（PUE 計算 V12.1；前次 UI 用語修正 `0d7d989`）  
> 審查依據：V12.1 獨立物理反驗算（9 架構實算＋水力手工反算＋泰國三案驗證）＋ 瀏覽器實機操作測試 ＋ 全站前端 UI/UX 審查  
> 相關前置文件：`PUE_V12_檢查報告與修正建議.md`

---

## 0. 給接手 AI 的說明

1. **開工先讀**：本檔 §1 總表與 §7 進度追蹤表，確認要執行的 Phase 與已完成項目；確認 `git status` 與最新 commit。
2. **先問再動**：標「🔶 需使用者決定」的項目，**必須先取得使用者確認**，不可自行猜測或預設。
3. **分 Phase 與 Commit 規範**：
   - 每個 Phase 一個 commit，訊息格式：`V12.2 Phase <N>: <中文說明>`。
   - **會改變計算結果的項目**，commit 訊息必須寫清楚「原本錯在哪、影響多大」，並更新回歸基準（目前基準：`tools/pue_regression/baseline_after_V12_1.json`）。
4. **每個 Phase 結束必跑驗證**：
   - `node tools/pue_regression/unit_checks.js`（目前 317 項全過）
   - `node tools/pue_regression/run.js --compare tools/pue_regression/baseline_after_V12_1.json`（會改計算的 Phase 另存新基準 `tools/pue_regression/baseline_after_V12_2.json`）
   - 針對受影響之真實泰國專案（`projects/*.json`，**必須 `await st.weatherLoadingPromise`**）核對 PUE／WUE／熱平衡／能量平衡／共用機房分攤與合規狀態。
5. **雙語同步**：新增或修改畫面文字須同步補齊 `js/i18n_zh.js` 與 `js/i18n_en.js`，維持英文模式 0 中文字元檢查通過。
6. **環境與部署禁忌**：
   - 不動 `dist/`、不執行 `build.js`（Firebase 部署由使用者決定）。
   - `git push` 前必須先詢問使用者。
   - 專案採雙擊 `index.html`（`file://` 協定）架構，**禁止 ES modules 與本機 `fetch()`**；所有 JS 以 `<script>`＋`window.X` 全域變數載入。
   - 若修改 `device_catalog/**/*.json`，需執行 `node device_catalog/build_builtin.js`。
7. **不要順手改計畫外問題**：遇到計畫未列的項目，記錄於 §7 備註或回報給使用者決定。

---

## 1. 修正總表（依 Phase 分組）

優先度說明：**P0**＝功能崩潰、數據嚴重誤導或可能跳離 App；**P1**＝工程模型缺陷或高摩擦體驗／交付問題；**P2**＝細節打磨與體驗優化。

| 編號 | Phase | 優先 | 類別 | 問題摘要 | 主要檔案 | 改變主流案場 PUE |
|:--|:--|:--:|:--|:--|:--|:--:|
| C1 | 1 | P0 | 工程／狀態 | `file://` 開啟 catalog 測站專案失敗時未重算且拋未捕獲錯誤，殘留上一案場舊結果 | `js/store.js` | 否 |
| C2 | 1 | P0 | 工程／選型 | 0 kW 液冷負載（純氣冷 CorePOD）被憑空塞入 50 kW Trim 冰機需求 | `js/sizing/sizing_engine.js`、`js/cooling/archs/liquid_dry_cooler_trim.js` | 否 |
| U-P0-1 | 1 | P0 | UI／崩潰 | Step 5 方案比較 7 個按鈕指向不存在的 DOM ID／方法，按下即崩潰 | `js/views/view_dashboard.js` | 否 |
| U-P0-2 | 1 | P0 | UI／信任 | Step 5 熱平衡卡片漏列風扇熱；設備運轉展示看板多處寫死假數據 | `js/views/view_dashboard.js` | 否 |
| U-P0-3 | 1 | P0 | UI／導覽 | Step 3 點「共用全廠冷水」偷換成 Step 4 畫面但步驟條停在 Step 3 | `js/views/view_corepod.js` | 否 |
| U-P0-4 | 1 | P0 | UI／互動 | Step 1 EPW 拖曳上傳區未綁 `dragover`/`drop`，拖檔直接跳離 App | `js/views/view_weather.js` | 否 |
| U-P0-5 | 1 | P0 | UI／破版 | Step 4 展開單元系統 2（氣冷）多出一個 `</div>`，破壞兩欄 Grid | `js/views/view_cooling.js` | 否 |
| U-P0-6 | 1 | P0 | UI／信任 | Step 1 合成氣候時下方月度自然冷卻圖仍畫全年 100%（8,760 h） | `js/views/view_weather.js` | 否 |
| C3 | 2 | P1 | 工程／選型 | 純乾冷器（`dry_cooler_pure`）選型誤加不存在的 Trim 冰機壓縮功 | `js/sizing/sizing_engine.js` | 否（僅純乾冷器高溫設計日） |
| C4 | 2 | P1 | 工程／模擬 | 排熱設備 `share`（均載）模式覆蓋 `design_plr`，多開一台風扇反增耗電 | `js/engines_cooling_tower.js` | 否（僅 `share` 模式） |
| C5 | 2 | P1 | 工程／模擬 | RDHX 氣冷機械模式重複加收冷凝風扇耗電，且忽略冰機有無 FC 盤管 | `js/cooling/archs/air_rdhx.js` | 否（僅 RDHX） |
| C6 | 2 | P1 | 工程／模擬 | 冰機 Lead-Lag 台數排程用標稱容量未計降額，夏季高溫提早報缺口；冷凝排熱未扣缺口 | `js/engines_chiller.js`、`js/cooling/stages/stage_chiller.js` | 視高溫降額觸發而定 |
| C7 | 2 | P1 | 工程／模擬 | 全額水冷冰機 `water_chiller` 缺容量不扣缺口、型號 key 少 `_cooled`；部分 `calcQty` 寫死常數 | `js/cooling/archs/liquid_water_chiller.js` 等 | 否（僅 `water_chiller` / 單獨呼叫） |
| C8 | 2 | P1 | 工程／報表 | 分系統報表 `fwSystemMwh` 漏算氣冷側泵耗電（混入 `cduPumpMwh`） | `js/simulation/annual_runner.js` | 否（總 PUE 不變） |
| C9 | 2 | P1 | 工程／模擬 | 絕熱塔噴霧預冷仍標 `free`；飽和效率 0% 被 `\|\|` 覆寫為 85% | `js/cooling/archs/liquid_adiabatic_tower.js`、`js/cooling/stages/stage_adiabatic.js` | 否（僅絕熱塔） |
| C10 | 2 | P1 | 工程／模擬 | 閉式水塔預設 approach 殘留舊值 `6.0`；🔶 `chw_primary_pump` 變頻／定速待決定 | `js/cooling/stage_chain.js`、`js/cooling/stages/stage_closed_tower.js`、`js/store.js` | 視使用者決定 |
| U-P1-1 | 3 | P1 | UI／版面 | 筆電寬度（~1015–1366px）Step 4 表格／拓樸圖擠壓截切、熱力圖 Y 軸截字、Sticky Header 過高 | `js/views/view_cooling.js`、`js/views/view_dashboard.js`、`index.html` | 否 |
| U-P1-2 | 3 | P1 | UI／導覽 | 切步驟未捲回頂部；Step 5 缺往 Step 6 計算書導引 | `js/app.js`、`js/views/view_dashboard.js` | 否 |
| U-P1-3 | 3 | P1 | UI／防呆 | 刪除 DU/SU/CorePOD 無確認、範本連環 `prompt()`、連結未鎖定；🔶 GB300 預設規格待統一 | `js/views/view_hall_su.js`、`js/views/view_corepod.js`、`js/components/equipment_designer.js` | 否 |
| U-P1-4 | 3 | P1 | UI／回饋 | Step 4 紅框仍寫「已鎖定」、展開鈕位置錯位、`#siteRedSel` 重繪跳回 `N+1`、舊文案「4 款」 | `js/views/view_cooling.js`、`js/i18n_zh.js`、`js/i18n_en.js` | 否 |
| U-P1-5 | 3 | P1 | UI／交付 | Step 6 §6 編號跳號與缺迴路標註、§11 重複型號、列印未藏 footer；附錄 B CSV 缺 4 欄 | `js/views/view_report.js`、`js/views/view_dashboard.js` | 否 |
| U-P1-6 | 3 | P1 | UI／雙語 | `I18N.t` 不吃 fallback、缺 2 個 key、誤呼 `I18N.getLang()`、熱力圖切換斷行與 KPI 不同步 | `js/i18n.js`、`js/i18n_zh.js`、`js/i18n_en.js`、`js/views/view_dashboard.js` | 否 |
| U-P1-7 | 3 | P1 | UI／離線 | `file://` 離線 7 站未置頂、超過 50 站截斷無提示、站數文字「165 vs 166」矛盾 | `js/views/view_weather.js` | 否 |
| U-P2 | 4 | P2 | UI／打磨 | 🔶 是否納入：Step 5 輸入框補 `id`、拓樸 SVG 字級與冗餘、統一 `APP_VERSION`、清假 KPI 與死碼 | 多檔 | 否 |

---

## 2. Phase 1：P0 緊急修復（不改主流案場 PUE）

**目標**：消除所有崩潰、資料殘留、假數據與破壞性互動，確保現有主流案場數值零變動。

### C1 — `file://` 開啟 catalog 測站專案失敗時的狀態殘留
- **檔案**：`js/store.js`（L562–588）
- **現況**：`deserializeProject()` 的 `stationSource === 'catalog'` 分支中，當 `ws.loadStation(stationId)` reject（如 `file://` CORS 擋下）時，`.catch` 沒有呼叫 `this.calculate()`，反而 `throw err`（形成 unhandled rejection），畫面殘留前一個專案的 `state.results`（實測：新案 IT 為 43,596 kW，結果仍顯示前案 1,076 kW）。
- **做法**：
  1. 載入前先清空或重置待計算狀態（並保留 `isWeatherLoading = true` 顯示載入中）。
  2. `.catch` 比照 `_loadCatalogWeather()`（L632–638）處理：`this.state.site.isWeatherLoading = false; this.state.site.design = null; this.calculate(); this.notify(); return null;`，不再 `throw err`。
- **驗證**：新增單元測試模擬 `WeatherSource.loadStation` reject，確認不會丟出 unhandled rejection、`state.results.overall.totalItKw` 等於新專案負載且 `weatherSynthetic === true`（合規狀態為 `fail` 並標合成氣候）。

### C2 — 0 kW 液冷負載（純氣冷 CorePOD）憑空產生 50 kW Trim 冰機需求
- **檔案**：`js/sizing/sizing_engine.js`（L603）、`js/cooling/archs/liquid_dry_cooler_trim.js`（L92）
- **現況**：`trim_chiller` 的 `requiredKw` 寫成 `Math.max(50, Math.round(reqCduKw * peakRatio))`，未判斷 `reqCduKw > 0`，導致 100% 氣冷的 CorePOD 在計算書 §4 出現液冷選型表與 50 kW 假需求並混入設備總表。
- **做法**：改為 `reqCduKw > 0 ? Math.max(50, Math.round(reqCduKw * peakRatio)) : 0`。
- **驗證**：新增單元測試，確認 `reqCduKw === 0` 時 `trim_chiller.requiredKw === 0`，且純氣冷 CorePOD 不出現在 `EquipmentSchedule.collectSystems()` 與計算書 §4 液冷表。

### U-P0-1 — Step 5 方案比較 7 個按鈕崩潰／無反應
- **檔案**：`js/views/view_dashboard.js`（L2526–2597）
- **現況**：`saveCurrentAsScenario`、`saveActiveScenario`、`applyScenario`、`editScenario`、`deleteScenario`、`duplicateScenario`、`evaluateAllScenarios` 呼叫不存在的 `#step5View`、`#app-main` 與 `window.App.renderCurrentStep()`，實測點擊「存為方案」直接跳出 `alert("Cannot set properties of null (setting 'innerHTML')")`。
- **做法**：統一改為呼叫 `if (window.App && typeof window.App.renderStep === 'function') window.App.renderStep(5); else this.render(document.getElementById('stepContent'));` 並同步呼叫 `window.App?.updateStickyBar?.()`。
- **驗證**：以瀏覽器實測或 DOM harness 點擊「存為方案／套用／編輯／複製／刪除／全部重新計算」，確認無錯誤彈窗且比較表即時刷新。

### U-P0-2 — Step 5 熱平衡卡片漏風扇熱＋設備運轉展示看板假數據
- **檔案**：`js/views/view_dashboard.js`（L648–656、L1179–1207、L1388–1479）、`js/i18n_zh.js`、`js/i18n_en.js`
- **現況**：
  1. 熱平衡卡片寫 `Q_gen = Q_rej (100%)`，但分項只印 IT 與電力損耗廢熱，漏列 CRAH／風牆風扇發熱，造成數值加總與總排熱對不起來。
  2. 設備運轉展示看板存在寫死假值（「啟動 2 台 (1台待機)」、「無水塔消耗・乾式散熱」、「N+2 冗餘」）、剩餘冷卻功耗 `× 0.6` 猜測排熱耗電、乾冷器誤用濕球 WB 計算裕度、CRAH 顯示年均值而非該小時值。
- **做法**：
  1. 熱平衡卡片補列「CRAH／風牆風扇發熱」（讀取 `overall.energyLedger.crah_fan_kwh` 或 `thermalLedger.crah_fan_heat_kwh`），確認 `IT + 電損熱 + 風扇熱 = 總排熱`。
  2. 運轉展示看板一律改讀該小時真實數據（`curHour.heatRejKw`、`curHour.crahFanKw`、`curHour.cduPumpKw`、`curHour.chillerKw`），依實際架構顯示 DB/WB、水冷/氣冷描述與實際配置台數／冗餘；無逐時分項欄位者（如即時啟動台數）誠實顯示「—」或改標設計配置值，不編造假數值。
- **驗證**：檢查英文模式無中文殘留，並以泰國案核對熱平衡分項加總與看板數值一致。

### U-P0-3 — Step 3 點「共用全廠冷水」偷換成 Step 4 畫面但步驟條錯位
- **檔案**：`js/views/view_corepod.js`（L233–239）
- **現況**：`setMode('shared_plant')` 呼叫 `window.App.renderStep(4)` 但未更新 `App.currentStep`，導致步驟條停在 Step 3、按「上一步」跳到 Step 2。
- **做法**：移除 `window.App.renderStep(4)`；原地重畫 Step 3 並顯示提示文字「共用主機房請於 Step 4 指定」。
- **驗證**：切換模式後步驟條與畫面一致，並保留前往 Step 4 的操作按鈕。

### U-P0-4 — Step 1 EPW 拖曳上傳區未綁 `dragover`/`drop`
- **檔案**：`js/views/view_weather.js`（L304–311、L465–473）
- **現況**：文案寫「點擊或拖曳 .epw 檔案」，但未綁 `dragover`/`dragleave`/`drop`，使用者拖入檔案時瀏覽器直接離開 App。
- **做法**：在 `setupEvents()` 為拖曳區補齊 `dragover`（`e.preventDefault()`＋視覺高亮）、`dragleave`（還原樣式）、`drop`（`e.preventDefault()`＋取 `e.dataTransfer.files[0]` 呼叫 `this.loadEpwFile()`）。
- **驗證**：確認事件綁定完整且支援副檔名檢查提示。

### U-P0-5 — Step 4 展開單元系統 2（氣冷）多出一個 `</div>`
- **檔案**：`js/views/view_cooling.js`（L988–989）
- **現況**：左欄結尾連續閉合兩個 `</div>`，導致 `grid-cols-2` 提前結束、右側 Fanwall 選型表被擠出格線破版。
- **做法**：刪除第 989 行多餘的 `</div>`（修改前先確認上下縮排標籤成對）。
- **驗證**：截圖檢視 Step 4 展開例外單元後的雙欄排版是否恢復對齊。

### U-P0-6 — Step 1 合成氣候時下方月度圖表仍顯示全年 100% 全自然冷卻
- **檔案**：`js/views/view_weather.js`（L195–218、L536–540、L810–903）
- **現況**：`file://` 開啟非內建站專案時，合成資料只供上方 KPI 使用；下方 `renderMonthlyFc()`、`renderBinAnalysis()` 與月摘要表仍讀空的 `site.hourly`，畫出全年 100% 全直冷（8,760 h），與上方紅框警告矛盾。
- **做法**：抽出統一的 `getEffectiveClimateData()`，在 `isSynthetic` 時一併產出一致的 `hourly / monthlyStats / binAnalysis` 供所有 KPI、圖表與表格使用。
- **驗證**：模擬無真實氣象時，確認 KPI 與月度堆疊圖、Bin 分析表數值完全一致。

### Phase 1 驗收與 Commit
- 執行 `node tools/pue_regression/unit_checks.js`（預期 317＋新增測試全過）。
- 執行 `node tools/pue_regression/run.js --compare tools/pue_regression/baseline_after_V12_1.json`（預期 **0 差異**）。
- Commit：`V12.2 Phase 1: P0 緊急修復（catalog 離線殘留、0 負載 Trim 冰機、方案比較崩潰、運轉看板與 Step 1/3/4 破版）`

---

## 3. Phase 2：工程 P1 正確性修正（更新回歸基準）

**目標**：修正非主流冷卻架構與邊界工況之計算缺陷，提升物理引擎一致性。  
**注意**：本 Phase 會改變部分非主流架構／特定條件計算結果，結束後須另存回歸基準 `tools/pue_regression/baseline_after_V12_2.json`，並在 commit 訊息詳細記載「原本錯在哪、影響多大」。

### C3 — 純乾冷器（`dry_cooler_pure`）選型誤加 Trim 冰機壓縮功
- **檔案**：`js/sizing/sizing_engine.js`（L606–615）
- **現況**：`s.key === 'dry_cooler'` 未檢查架構是否含冰機即呼叫 `trimOperatingPoint`，高雄 FWS 35/45 °C、液冷 863 kW 實測被多灌水 +59 kW（+6.8%）成 922 kW。
- **做法**：僅當 `archDesc?.flags?.isTrim` 或 `cduSys.sizing` 含 `trim_chiller` 時才計算並加上 `trimDesignPowerKw`；純乾冷器維持 `s.requiredKw = reqCduKw`。
- **驗證**：新增單元測試確認高雄 FWS 35/45 °C 下 `dry_cooler_pure` 的 `dry_cooler.requiredKw === reqCduKw`。

### C4 — 排熱設備 `share`（均載）模式覆蓋 `design_plr`
- **檔案**：`js/engines_cooling_tower.js`（L64–72）
- **現況**：`share` 模式直接寫 `effPlr = plr_ct * (designRunning / d.qty_running)`，覆蓋掉先前的 `dPlr`；實測 `design_plr = 0.70` 時，`standby`（3 台）耗電 36.78 kW，`share`（4 台均載）卻反升至 57.56 kW（+20.78 kW）。
- **做法**：改為 `effPlr = plr_ct * dPlr * (designRunning / d.qty_running)`。
- **驗證**：新增單元測試驗證在 `design_plr = 0.70` 下 `share` 風扇總耗電低於 `standby`。

### C5 — RDHX 重複計算冷凝風扇耗電＋忽略 FC 盤管有無
- **檔案**：`js/cooling/archs/air_rdhx.js`（L296–310 及 `operatingPoint`）
- **現況**：
  1. 機械製冷時額外加上 `fanKw += (Q_mech / 500) * 8.0`（1,000 kW 多收 +16 kW），但 AHRI 氣冷冰機 COP 已含冷凝風扇耗電。
  2. 未檢查所選氣冷冰機是否內建 FC 盤管，導致無 FC 盤管的 Carrier 30XA 在 DB = 5 °C 仍被算成免費自然冷卻（壓縮機 0 kW）。
- **做法**：
  1. 移除重複的 `fanKw += (Q_mech / 500) * 8.0`。
  2. 比照 `air_air_cooled_chiller.js` 實作／共用 `hasIntegratedFcCoil(sys, equip)`，無 FC 盤管機型全年走機械製冷。
- **驗證**：新增單元測試驗證 30XA 在 DB = 5 °C 仍啟用冰機、且機械模式不重複加收冷凝風扇耗電。

### C6 — 冰機 Lead-Lag 台數排程未計 CapFT 降額＋冷凝排熱未扣缺口
- **檔案**：`js/engines_chiller.js`（`calcLeadLagStaging`）、`js/cooling/stages/stage_chiller.js`（L91–112）
- **現況**：
  1. 2 台 1,000 kW 氣冷機在 DB = 46 °C、負載 895 kW 時，因標稱 PLR = 89.5% ≤ 90% 只開 1 台，降額後可用 861.5 kW 反而報缺口 33.5 kW。
  2. `rejectToSinkKw` 直接寫 `Q_kw + compressorKw`，未扣除 `deficitKw`。
- **做法**：
  1. 排程時若傳入目前工況（或由 `stage_chiller.js` 先以 `ChillerEngine.deratedCapacityKW` 算出各台有效容量），改以「降額後可用容量 × `PLR_STAGE_ON`」決定開機台數。
  2. `rejectToSinkKw` 改為 `Math.max(0, Q_kw - deficitKw) + compressorKw`。
- **驗證**：新增單元測試驗證 DB = 46 °C、895 kW 情境自動開出第 2 台且 `deficitKw === 0`。

### C7 — 全額水冷冰機（`water_chiller`）缺容量與 key 拼寫錯誤＋`calcQty` 寫死
- **檔案**：`js/cooling/archs/liquid_water_chiller.js`（L62、L88、L222、L231、L386）；順檢 `air_water_cooled_chiller.js`、`air_air_cooled_chiller.js`、`air_rdhx.js` 之 `calcQty`
- **現況**：
  1. `operatingPoint` 搜尋 `s.key === 'water_chiller'`（正確應為 `'water_cooled_chiller'`），導致拓樸圖永遠顯示 `5.5 (後備值)`。
  2. `simulateHour` 回傳寫死 `heatRemovedKw: Q_kw`，缺容量 4,438 kW 時仍回報移除 5,000 kW。
  3. 部分 `calcQty` 寫死單機容量（如 `500`、`600`、`300`、`400`、`60`）而未使用參數 `cap`。
- **做法**：修正 key 名稱、`heatRemovedKw: Math.max(0, Q_kw - (chRes.deficitKw || 0))`，並將上述 `calcQty` 改為使用參數 `cap`。
- **驗證**：新增單元測試確認選用 COP 7.2 機型時拓樸顯示 7.2、且超載時 `heatRemovedKw` 正確扣除 `deficitKw`。

### C8 — 分系統報表 `fwSystemMwh` 漏算氣冷側水泵耗電
- **檔案**：`js/simulation/annual_runner.js`（L255–261、L340–460、L508）
- **現況**：泰國案 DU0 氣冷側泵 180 MWh/yr 被混進 `cduPumpMwh`，導致 `fwSystemMwh` 短少該筆泵耗電（全廠總 PUE 不受影響）。
- **做法**：`simulateUnit` 的 `fwKwh` 補上 `pump` 累計；`formatUnitResult()` 的 `fwSystemMwh` 改為 `Math.round((sim.fwKwh.pump + sim.fwKwh.crahFan + sim.fwKwh.heatRej + sim.fwKwh.chiller) / 1000)`；維持全廠 `overall.breakdownKwh.cduPump` schema 不變以避免破壞既有報表與回歸格式。
- **驗證**：泰國案 DU0 核對 `fwSystemMwh` 加上 `cduSystemMwh` 與全廠冷卻總電量一致。

### C9 — 絕熱塔噴霧預冷模式標記與 0% 飽和效率問題
- **檔案**：`js/cooling/archs/liquid_adiabatic_tower.js`（L137、L327）、`js/cooling/stages/stage_adiabatic.js`（L34、L42、L124）
- **現況**：
  1. 噴霧啟動（`isDry === false`，已耗水 1.56 m³/h）仍標示為 `mode = 'free'`，熱力圖無法區分乾態與噴霧預冷時段。
  2. `sys.adiabaticSaturationEfficiencyPct || 85` 與 `dryCoolerApproachC || 5.0` 使用 `||`，設 `0` 時會靜默變回預設值。
- **做法**：
  1. 相關數值改用 `??`（nullish coalescing）。
  2. 模式對齊：`isDry && isFc` → `'free'`；`!isDry && isFc`（噴霧預冷有效）→ `'partial'`；超溫能力不足 → `'partial'`（並保留 `deficitKw > 0`，不標為 `'mechanical'` 以免誤稱冰機）。
- **驗證**：新增單元測試確認飽和效率 0% 時 `waterM3 === 0`（或無降溫效益）、噴霧有效時 `mode === 'partial'`。

### C10 — 閉式水塔預設 approach 殘留舊值 `6.0`＋一次冰水泵待決定
- **檔案**：`js/cooling/stage_chain.js`（L244）、`js/cooling/stages/stage_closed_tower.js`（L16、25、34）、`js/store.js`（L3688–3694）
- **現況**：未設 `ctApproachC` 時 `operatingPoint` 用 5.0 °C，但 `stage_chain` 與 `stage_closed_tower` 寫死 `6.0`，導致 WB 29.5 / FWS 35 °C 兩邊結論矛盾。另 `chw_primary_pump`（標榜定流量）在 `loopPumpKw` 與變頻泵同做三次方降速。
- **做法**：
  1. 兩處預設 approach 統一改讀 `root.A('design_rej_approach_c')`（5.0 °C）。
  2. 🔶 **需使用者決定（見 §6 問題 1）**：`chw_primary_pump` 改為隨冰機運轉且定速（100% 額定功率），或維持現行三次方變頻並將名稱改為「變頻一次側冰水泵」。
- **驗證**：新增單元測試確認未設 `ctApproachC` 時 `operatingPoint` 與 `simulateHour` 一致。

### Phase 2 驗收與 Commit
- 執行 `node tools/pue_regression/unit_checks.js` 與 `run.js --compare baseline_after_V12_1.json`，逐一檢視差異並確認全數來自 C3–C10。
- 存新基準：`node tools/pue_regression/run.js --save tools/pue_regression/baseline_after_V12_2.json`。
- 實測三份泰國專案（await `weatherLoadingPromise`）確認無非預期變動。
- Commit：`V12.2 Phase 2: 工程 P1 修正（...寫明原本錯在哪與影響量化...）`

---

## 4. Phase 3：UI/UX P1 使用性與對外交付修繕（不改計算結果）

**目標**：解決筆電版面擠壓、高頻操作誤刪風險、Step 6 報告缺陷、附錄 B 與 CSV 對不上的問題及英文模式殘留。

### U-P1-1 — 筆電寬度（~1015–1366px）版面擠壓與截切
- **檔案**：`js/views/view_cooling.js`、`js/views/view_dashboard.js`（L1780）、`index.html`（L60–158）
- **做法**：
  1. Step 4 終端設備 10 欄表與系統拓樸圖容器加上 `overflow-x-auto`，並為 `<select>` 設定合理 `min-w-[200px]` 避免壓成 6～10 行。
  2. Step 5 熱力圖 Canvas `leftMargin` 由 `45` 加大至 `54`，避免 `12:00`～`23:00` 左側第一位數截切。
  3. 收斂 `index.html` Sticky Header 垂直內距與防折行，降低 1366×768 螢幕佔用高度；常駐 KPI 列旁補顯示目前案場簡名。

### U-P1-2 — 切步驟未捲回頂部＋Step 5 缺少往 Step 6 導引
- **檔案**：`js/app.js`、`js/views/view_dashboard.js`（L334–352 及頁尾）
- **做法**：
  1. `App.goToStep()` 切換步驟時執行 `window.scrollTo({ top: 0, behavior: 'instant' })`。
  2. Step 5 頁首與頁尾補上前往 Step 6「可驗證計算書」之主要按鈕。

### U-P1-3 — 刪除防呆、範本 Modal 與型錄規格統一
- **檔案**：`js/views/view_hall_su.js`、`js/views/view_corepod.js`、`js/components/equipment_designer.js`
- **做法**：
  1. 刪除 DU / SU / CorePOD 補上 `confirm()`（含名稱與 IT kW），並拉開「複製」與「刪除」按鈕間距。
  2. Step 3 範本按鈕正名為「CorePOD 範本庫」。
  3. 已連結範本狀態下鎖定輸入框，或在修改時提示是否解除連結，避免後續按「同步新版」覆蓋微調值。
  4. 批次新增 DU、套用範本與儲存方案由連環原生 `prompt()` 改為輕量 HTML Modal（下拉選單＋單頁表單）。
  5. 🔶 **需使用者決定（見 §6 問題 2）**：將 Step 2 與 Step 3 設備預設規格抽成單一來源 `window.IT_EQUIP_CATALOG`，統一 GB300 預設值（144 kW / 90% vs 187 kW / 87%）。

### U-P1-4 — Step 4 舊文案與操作回饋修正
- **檔案**：`js/views/view_cooling.js`（L187–207、L243–259、L1919–1934）、`js/i18n_zh.js`、`js/i18n_en.js`
- **做法**：
  1. 紅框警示改為「有 N 項選型不合格（仍可檢視 Step 5，結果將標示為不合格）」，移除過時的「系統已鎖定」字樣。
  2. 將頁首 4 顆展開／篩選鈕移至「⑤ 各單元細節」標題列；頁首改放 ①～⑤ 錨點快捷跳轉。
  3. `#siteRedSel` 記憶上次套用值或讀取多數設備之現行冗餘，不再重繪跳回 `N+1`。
  4. 批次揚程欄位修改後高亮「套用到全部」提示未套用。
  5. 修正 `cooling.stepTitle`／`cooling.stepDesc` 舊版文字與「4 款 CDU 架構」→ 實際 **5** 款。

### U-P1-5 — Step 6 計算書修正與附錄 B CSV 欄位對齊
- **檔案**：`js/views/view_report.js`（L148、L380–395、§11、L518）、`js/views/view_dashboard.js`（L2125 `download8760DetailedCsv`）
- **做法**：
  1. §6 水力章節先過濾有泵系統再編流水號 `6.1`、`6.2`…，並補上 `(液冷)/(氣冷)` 標註。
  2. §11 待確認事項／設備清單依型號去重。
  3. `@media print` 補上 `footer { display: none !important; }`，避免 A4 PDF 尾頁印出網頁版權列。
  4. `download8760DetailedCsv()` 補齊 `crahFanKw`、`heatRejKw`、`mechLoadKw`、`waterM3` 四欄，與附錄 B 說明 100% 對齊。

### U-P1-6 — 英文模式與 i18n 補強
- **檔案**：`js/i18n.js`（L34）、`js/i18n_zh.js`、`js/i18n_en.js`、`js/views/view_dashboard.js`（L1138、L1525、L1785）
- **做法**：
  1. `I18N.t(key, params, fallback)` 支援第 3 參數 `fallback`（缺 key 仍 `console.warn`，但回傳 `fallback` 而非裸露 key）。
  2. 補齊遺失 key：`topo.districtSupplyDetail`、`schematic.peakBasisMaxDb`。
  3. `view_dashboard.js` 兩處誤呼不存在的 `I18N.getLang()` 改為 `I18N.lang`。
  4. `setHeatmapMode()` 覆寫 `className` 補回 `inline-flex items-center gap-1.5`；`updateHeatmapKpi()` 補齊 `pue`／`db` 模式卡片；切換語言重繪 Step 5 時同步維持目前 `heatmapMode` 的頁籤與畫布狀態。

### U-P1-7 — `file://` 離線測站篩選與截斷提示
- **檔案**：`js/views/view_weather.js`（L146–188、L254）、`js/i18n_zh.js`、`js/i18n_en.js`
- **做法**：
  1. `WeatherSource.mode() === 'file'` 時自動將 7 個離線可用內建站置頂並標註「離線可用」，可加篩選切換鈕。
  2. 列表超過 50 筆時於尾端顯示「僅顯示前 50 / N 筆，請輸入關鍵字搜尋」。
  3. 移除寫死的「165 站」，動態顯示實際測站數。

### Phase 3 驗收與 Commit
- 執行 `node tools/pue_regression/unit_checks.js`（維持英文模式 0 中文字元通過）。
- 執行 `node tools/pue_regression/run.js --compare tools/pue_regression/baseline_after_V12_2.json`（預期 **0 差異**）。
- 瀏覽器或 `ui_preview.js` 截圖核對 Step 1、Step 4、Step 5（含熱力圖與英文模式）、Step 6。
- Commit：`V12.2 Phase 3: UI/UX P1 修繕（筆電版面、刪除防呆、Step 6/CSV 對齊、英文模式與離線測站體驗）`

---

## 5. Phase 4：P2 體驗打磨（🔶 待使用者決定是否納入）

若使用者決定納入，執行以下項目（皆不改計算結果）：
1. **Step 5 輸入框補唯一 `id`**（`js/views/view_dashboard.js:1546, 1554, 1601`）：解決連續填寫損耗／輔助負載／部分負載時焦點遺失問題。
2. **系統拓樸 SVG 可讀性**（`js/views/schematics/*.js`）：最小字級提升至 10.5、移除壓扁文字的 `lengthAdjust`、台數括號改讀實際冗餘而非寫死 `(N+1)`。
3. **統一版本號**：建立並全站共用 `window.APP_VERSION = 'V12.2'`，清除 `v33`／`v25` 殘留。
4. **移除啟動假 KPI 與清理死碼**：`index.html:107-120` 初始靜態數值改為 `—`；清除未呼叫的 `addVeraRubinSU` 等函式與未被插入 DOM 的舊版 `cduSizingHtml`／`sizingHtml` 迴圈。

---

## 6. 待使用者決定事項總表

| 編號 | 問題 | 選項與建議 | 影響 |
|:--|:--|:--|:--|
| **問題 1** | **C10：`chw_primary_pump`（一次定流量冰水泵）如何模擬？** | **A.（建議）** 維持現行三次方變頻，將名稱正名為「變頻一次側冰水泵」<br>**B.** 改為隨冰機運轉且定速（100% 額定功率） | A 不改既有專案 PUE；B 會略增有一次泵架構之部分負載 PUE（**✅ 2026-12-23 使用者決定：選 B**） |
| **問題 2** | **U-P1-3：統一 Step 2 與 Step 3 之 GB300 預設規格** | **A.（建議）** 統一採 Step 3 規格 **144 kW / 90% 液冷**<br>**B.** 統一採 Step 2 規格 **187 kW / 87% 液冷** | 只影響「新增」機櫃時的預設值，**不影響**既有已存檔專案（**✅ 2026-12-23 使用者決定：選 B**） |
| **問題 3** | **是否一併納入 Phase 4（P2 體驗打磨）？** | **A.（建議）** 先完成 Phase 1～3，Phase 4 視需要另開<br>**B.** 四個 Phase 一次全部納入 | B 改動面較大（含 SVG 拓樸與死碼清理），建議分批驗收較穩妥（**✅ 2026-12-23 使用者決定：選 A**） |

---

## 7. 進度追蹤表（多 AI 接力用）

| Phase | 狀態 | Commit | unit_checks | 回歸基準檔 | 備註 |
|:--|:--:|:--|:--|:--|:--|
| 計畫撰寫 | ☑ 完成 | （待確認） | 317 / 0（V12.1 基準） | `baseline_after_V12_1.json` | 2026-12-23 建立 |
| Phase 1（P0 緊急修復） | ☑ 完成 | `a3ebd16` | 321 / 0 | `baseline_after_V12_1.json`（僅 C2 預期 28 組 `corepod_01.cdu.trim_chiller: 50 → 0`，PUE／WUE 零變動） | 2026-12-23 完成 C1/C2/U-P0-1~6 |
| Phase 2（工程 P1 修正） | ☑ 完成 | `c282cb8` | 329 / 0 | `baseline_after_V12_2.json`（新建；相較 V12.1 基準共 64 組差異，皆來自 C2/C3/C5/C10） | 2026-12-23 完成 C3–C10；問題 1→B；泰國三案總 PUE/WUE 不變、熱/能/分攤平衡全 true |
| Phase 3（UI/UX P1 修繕） | ☑ 完成 | （本次 commit） | 330 / 0 | `baseline_after_V12_2.json`（0 差異） | 2026-12-23 完成 U-P1-1~7；問題 2→B（GB300 統一 187 kW / 87%） |
| Phase 4（P2 體驗打磨） | ⏸ 暫緩 | — | — | `baseline_after_V12_2.json` | 已拍板問題 3→A（另開） |
