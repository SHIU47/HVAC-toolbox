# HydroFlow Studio Pro v10.0 — 三軌審查總報告與 Claude 執行修正計畫

> **審查對象**：`C:\Users\user\OneDrive\桌面\HVAC-Pro\public\hydroflow-studio`  
> **審查方式**：三軌獨立唯讀程式碼審查（UI 視覺系統、UX 互動設計、HVAC 水力計算驗證），並交叉核對關鍵程式碼行號。  
> **文件用途**：可直接交給 Claude 依序執行的完整修正規格與驗收清單。

---

## 一、總體評價與分數總表

| 審查維度 | 評分 | 現況評語 | P0 嚴重 | P1 重要 | P2 優化 |
| :--- | :---: | :--- | :---: | :---: | :---: |
| **UI 視覺系統** | **74 / 100** | 具備高完成度的現代工程 CAD 淺色工作台視覺風格與極具巧思的參數化 P&ID 符號庫，但頂欄「檔案」選單被裁切、SVG 匯出失真、多處低於 WCAG AA 對比度與標籤/動態高度卡片重疊。 | 3 | 10 | 5 |
| **UX 互動設計** | **74 / 100** | 深具 HVAC 領域洞見（智慧接管、斷管插入、內建閥件、試算表批次編輯），但 `Ctrl+Shift+Z` 重做失效、JSON 匯入漏參數、表單重繪吞噬點擊、破壞性操作無確認防呆。 | 6 | 12 | 6 |
| **水力計算驗證** | **58 / 100** | 單管 Darcy-Weisbach / Colebrook-White 與 ASME Sch40 內徑表紮實，但系統級求解有熱力學/質量不守恆、緩衝槽誤解耦短少 30% 揚程、馬達多除效率、Excel 合計錯算等重大瑕疵。 | 7 | 5（含 6 項邊界） | 5 |
| **綜合判定** | **68 / 100** | **概念展示 / 初步估算草圖階段** — 架構底子非常優秀，但**尚不可直接用於正式工程設計、泵浦選型或標書計算書**；完成 Phase 1–3 修復後可躍升至專業初步設計可用水準。 | **14**（去重） | **24**（去重） | **15** |

> 註：跨領域重疊項目包含 Excel 報表錯誤（計算 P0-C7 / UX P1-1 / UI P2-3）、SVG 匯出失真（UI P0-2 / UX P0-5）、`#fileMenu` 定位與裁切（UI P0-1 / UX P1-11）、`#portTooltip` 邊界夾緊（UI P1-7 / UX P2-5）、無障礙屬性與浮動選單非群組項目（UI P2-5 / UX P2-2, P2-6）、`cwRange` 脫節（計算 P1-1 / UX P1-9）。

### 核心亮點（修正時務必保留，切勿破壞）

1. **Darcy-Weisbach 與 Colebrook-White 單管沿程壓損求解正確**（`js/hydraulics.js:29-56`）：單位換算精確（$Q[\text{m}^3/\text{s}]=\text{LPM}/60000$、$A=\pi D^2/4$、$\text{Re}=\rho v D/\mu$、$\varepsilon/D=\text{epsMm}/\text{idMm}$ 無 mm/m 錯置），Swamee-Jain 初值 + 15 次 Colebrook-White 疊代，層流區 $f=64/\text{Re}$。
2. **ASHRAE Ch.22 雙準則自動選管**（`js/hydraulics.js:6-10, 58-66`）：同時檢核流速上限（DN≤50: 1.5 m/s、DN≤150: 2.5 m/s、DN>150: 3.0 m/s）與比摩阻上限（$\le 400\text{ Pa/m}$）。
3. **熱負荷與流量平衡、冷凝排熱與 Sch40 內徑表正確**（`js/hydraulics.js:214, 260, 294-296`、`js/equipment-db.js:18-24`）：$1\text{ RT}=3.51685\text{ kW}$、$Q_{\text{cond}}=Q_{\text{evap}}(1+1/\text{COP})$、冷卻水獨立採純水物性，DN20–DN600 精確吻合 ASME B36.10M Sch40。
4. **群組並聯設備內建閥件按單台支管流速計損**（`js/hydraulics.js:419-428`）：先除以 `dutyUnits` 取單台口徑與流速，再以 Crane TP-410 K 值計算局部壓損。
5. **優秀的 HVAC 領域互動抽象**：智慧接口匹配與斷管插入（`js/graph-ops.js:70-98, 144-270, 322-351`、`js/app.js:1244-1271, 1318-1357`）、內建閥件（`js/valve-trim.js:10-33`）、模組化 P&ID 符號庫（`js/svg-symbols.js:12-150`）、三層密度/LOD（`js/node-card.js:168-210`、`js/app.js:110-120`）、試算表批次編輯（`js/tables.js:76-94, 133-143`）及 `prefers-reduced-motion` 支援（`css/studio.css:635`）。

---

## 二、三軌獨立審查發現彙整

### 2.1 HVAC 水力計算驗證審查（58 / 100）

#### P0 重大物理/公式錯誤（直接導致選型或報表嚴重失真）

- **[P0-C1] 同時使用率 `diversity` 未作用於流量、泵浦、管網與冷卻水，違反熱力學第一定律與質量守恆**
  - **位置**：`js/hydraulics.js:212-215, 290-296, 582-586, 667-680, 699-700`；`js/app.js:424-437, 505-510`
  - **根因**：`solveNodeDemand`（L212）與 `cwLpmByNode`（L290）均以 100% 毛負荷計算管路流量、`condKw`、`cwLpm` 與 `pumpDuty.totalLpm`；但 `sourceInfo`（L667-669）與總覽 KPI（L699-700）卻將 `loadKw`、`kwe`、`designLpm` 乘上 `diversity`。
  - **數字反例（預設 `office`：`diversity = 0.85`、`CH-01` COP = 6.2、$\Delta T = 5^\circ\text{C}$）**：
    - 總末端毛負荷 $= 180 + 440 + 288 + 280 = 1188.0\text{ kW}$。
    - 主機顯示 $Q_{\text{evap}} = 1009.8\text{ kW}$、$W_{\text{comp}} = 162.9\text{ kWe}$，正確冷凝排熱應為 $1009.8 + 162.9 = \mathbf{1172.7\text{ kW}}$（CW **3368 LPM**）。
    - 程式卻算出 `condKw` = **1379.6 kW**（CW **3963 LPM**），**高估 +17.6%（憑空多出 207 kW）**；若 `diversity = 0.75` 誤差高達 **+33.3%**。
    - 同畫面總覽顯示 **2901 LPM**，下方設備摘要表與 `CHWP-01` 卡片卻顯示 **3413 LPM**（+17.6%），主機銘牌同時顯示 1010 kW、5.0°C ΔT 與 3413 LPM（自相矛盾）。
  - **建議**：末端支管保留 100% 滿載設計流量；熱源、主幹、主泵、緩衝水槽與冷卻水側統一採用套用 `diversity` 後的設計負荷與設計流量，嚴守 $Q_{\text{cond}} = Q_{\text{evap,design}}(1+1/\text{COP})$。

- **[P0-C2] `BUFFER_TANK` 無條件列為水力解耦點，導致兩管串聯系統遺漏冰機蒸發器與上游管損（短少 30% 揚程）**
  - **位置**：`js/equipment-db.js:585`；`js/hydraulics.js:514-524, 538`；`js/scenarios.js:90-95, 122-134`
  - **根因**：`DECOUPLERS = new Set(['HYD_SEP', 'BUFFER_TANK'])`，`upVia()`（L538）無條件在 `BUFFER_TANK` 停止回溯。
  - **數字反例（預設 `cleanroom` MT 迴路：`MCH-01 → BFT-MT → CHWP-MT → FAB 乾盤管 → DCC-B`）**：
    - `MCH-01` 與 `BFT-MT` 間**無任何泵浦**，漏算蒸發器壓降（45 kPa）+ 冰機閥組（~6.2 kPa）+ `p6` 管段（6.4 kPa）= **57.6 kPa**（含 15% 餘裕為 **66.3 kPa = 6.77 mAq**）。
    - 程式算出 `CHWP-MT` 僅 **15.9 m**（155.2 kPa），實際需 **22.6 m**（221.5 kPa），**低估 -29.9%**。`datacenter` 範本之 `CHWP-01` 同理；而 `dc10mw` 雙階泵則造成 `BFT-01` 與 `BFT → SCHP` 管段被一次泵與二次泵**雙重計算**。
  - **建議**：新增 `isActiveDecoupler(nodeId)`（屬於 `DECOUPLERS` 且上下游皆存在非備用泵浦才算有效解耦點）；`down()` 遇非起始點之有效解耦點即停並只計本體內阻，`upVia()` 遇有效解耦點只計 `pipeKpa`。

- **[P0-C3] 總覽「一次側最不利揚程」忽略解耦點與二次泵，將一次側與二次側壓損相加（高估 2.5 倍）**
  - **位置**：`js/hydraulics.js:440-475, 704-712`；`js/app.js:361-362, 429-432`；`js/export.js:92, 94`
  - **根因**：`dfsPrimary()`（L440-467）僅在 `def.role === 'hx'` 停止，未在 `DECOUPLERS` 或 `SEC_PUMP` 停止。
  - **數字反例（內建 `dc10mw`：`CH → CHWP → BFT → SCHP → HDR → HALL-B → CDU-06`）**：
    - 一次泵實際路徑約 ~100 kPa（設計揚程 ~11.8 m），二次泵約 ~165 kPa（~19.4 m）。
    - `dfsPrimary` 串加兩段得 ~255 kPa（設計揚程 **~30 mAq**），較真實一次側**高估 +154%（2.54 倍）**。
  - **建議**：`dfsPrimary()` 於有效解耦點終止一次側主迴路計算，或改由各 `pumpDuty` 呈現各階泵組獨立設計揚程。

- **[P0-C4] 主機房選型 `pumpShaftKw` 誤除以馬達效率 `0.92`，並拿電功率選 IEC 馬達額定軸輸出功率**
  - **位置**：`js/hydraulics.js:706, 712`（對照正確公式 `js/hydraulics.js:585-586`）
  - **根因**：L706 寫 `((designLpm/60/1000)*(designHeadKpa*1000)) / (0.75 * 0.92 * 1000)`，多除了電機效率 `0.92`；IEC 60034 銘牌 kW 為**機械軸輸出功率**。
  - **數字反例（$Q=1425\text{ LPM/台}$、$\Delta P=300\text{ kPa}$、$\eta_p=0.75$）**：
    - 正確單台軸功率 $= 9.50\text{ kW}$；$9.50 \times 1.15 = 10.93\text{ kW} \Rightarrow$ 選 **11 kW** 馬達（L585 結果）。
    - L706 誤算為 $10.33\text{ kW}$（**+8.7%**）；$10.33 \times 1.15 = 11.88\text{ kW} \Rightarrow$ 跳級選 **15 kW**（**+36.4%**），與泵浦卡片矛盾。
  - **建議**：移除 L706 的 `* 0.92`，另設欄位 `pumpElecKw = pumpShaftKw / 0.92`。

- **[P0-C5] `單程 ×1` 模式漏算實繪回水管壓損（-50% 管損），且 `isReturnEdge` 漏判 `CHWR`**
  - **位置**：`js/hydraulics.js:189-198, 356, 447, 514, 540, 546-572`
  - **根因**：`isReturnEdge()` 未檢查 `pipeLoop(edge.pipe) === 'CHWR'`；且 `dfsPrimary`、`down`、`upVia` 全數略過回水邊。
  - **數字反例**：
    - 反例 A（`單程 ×1`）：`CT → CWP → CH`（供水 45m / 18 kPa）+ `CH → CT`（回水 45m / 18 kPa），切換 `loopFactor = 1` 後漏計整條回水管（**-50% 沿程壓損**）；反之在 `供回 ×2` 下已畫回水管雖 `qtyFactor=0`，`loopDpKpa`（L356）仍乘 2 顯示。
    - 反例 B（回水側一次泵 `CH → HDR → AHU → CHWP → CH`）：`PRI_PUMP` 允許 `CHWR`（`equipment-db.js:179`），但 `isReturnEdge(AHU, AHU→CHWP)` 回傳 `false`，造成有向環使 `visiting.has(nodeId)` 截斷為 0，破壞全系統流量。
  - **建議**：`isReturnEdge()` 開頭加入 `if (pipeLoop(edge.pipe) === 'CHWR') return true;`；`loopFactor === 1` 時沿實繪回水邊累加壓損，無回水管則回傳 `missingReturnWarn: true`。

- **[P0-C6] 上游並聯分流 `splitCount` 存在三大質量守恆與負載分配漏洞**
  - **位置**：`js/hydraulics.js:230-241`
  - **反例**：
    - 反例 A（專機專泵標記備用冰機）：`CH-1 → P-1 → HDR` 與 `CH-2 (isStandby) → P-2 (未勾備用) → HDR` 供 `AHU (1000 kW)`，`HDR` 得 `splitCount = 2`，`P-2` 憑空噴出 1436 LPM，系統總出力變 **500 kW（蒸發 -50%）**。
    - 反例 B（未接熱源孤立上游）：漏檢查 `reachable.has(ie.fromId)`，未接冰機的 `P-2` 偷走 50% 流量。
    - 反例 C（群組台數不同）：`CH-01~02 (qty=2)` 與 `CH-03 (qty=1)` 並聯供 900 kW，誤按邊數平分各 450 kW，導致 `CH-03` **單台超載 +50%**（應 600 / 300 kW）。
  - **建議**：建立 `activeReachable`（從非備用熱源做正向 BFS，跳過 `isStandby`），`parentEdges` 過濾 `activeReachable.has(ie.fromId)`，並依活躍容量/台數權重比例分流。

- **[P0-C7] Excel 計算書 4 項嚴重工程錯誤**
  - **位置**：`js/export.js:91-92, 101, 115, 158, 165`
  - **反例（`dc10mw` 3 組 `3+1` 泵組）**：
    - Sheet 2（L115）：`SUM(L2:L...)` 將所有並聯支路壓降相加得出 **> 1,500 kPa**（實際最不利迴路約 250 kPa，**高出 6 倍**）；L101 `ySplit: 2` 誤凍第一筆管段資料。
    - Sheet 4（L158, L165）：單列填入單台 `shaftKw`/`motorKw` 卻直接 `SUM(N2:N...)`，漏乘運轉台數 `duty`，**低報 66.7%**。
    - Sheet 1（L91-92）：未比照 `app.js:354-360` 分離雙溫冰機（7°C LT / 13°C MT）。
  - **建議**：見 Phase 2 Task 2.1。

#### P1 中等精度與邊界條件錯誤

- **[P1-C1] 開式冷卻水塔靜揚程+噴頭預設過低（30 kPa），冷凝器漏閥損，`cwRange` 與冰機 `cwDt` 脫鉤**（`js/equipment-db.js:151, 573`、`js/node-card.js:49-51`、`js/hydraulics.js:295, 554, 576`）：中大型水塔靜揚程 4.5–6.5 m + 噴頭 20–35 kPa = **65–100 kPa**，預設 30 kPa **低估 -55% 至 -70%**；且靜揚程不應乘 1.15 或隨流量平方縮放。水塔卡片寫死 `n.cwRange || 5`，應由 `cwKwByNode` 與 `cwLpmByNode` 反算。
- **[P1-C2] 膨脹水箱以 4.5% 誤套純水冰水（高估 3–4 倍）且混入開式 CW/二次側**（`js/hydraulics.js:363`、`js/app.js:390`、`js/export.js:74`、`js/node-card.js:68`）：純水 7→30°C 冰水迴路 ASHRAE Ch.13 約 **0.85–1.2%**（$10\text{ m}^3$ 約 85–120 L），4.5%（熱水採暖值）算出 **450 L（+275% 至 +430%）**。應僅計閉式一次側並加上緩衝槽容積。
- **[P1-C3] 乙二醇物性寫死 20°C，嚴重低估低溫壓損**（`js/equipment-db.js:4-9`）：40% EG 於 0°C 時 $\mu \approx 0.0063\text{ Pa}\cdot\text{s}$（-5°C 達 0.0078），寫死 `0.0031` **低估黏度 -51% 至 -60%**；DN50 $v=1.0\text{ m/s}$ 沿程壓損算出 288 vs 336 Pa/m（**低估 -14.3%**，-5°C 低估 **-19%**）。純水 10°C $\mu=0.001307$（20°C 值低估 -23.3%）。
- **[P1-C4] 板換（PHE/CDU）缺熱力學第二定律「溫度交叉」檢核，且二次側漏閥件壓損**（`js/hydraulics.js:477-502, 534, 613, 626-629, 649-657`）：當一次回水溫 ≥ 二次回水溫（如 15°C > 13.5°C）時無警示；零負荷仍顯示 `s + dt`；`hxSecDp` 未計二次側閥件。
- **[P1-C5] 6 項邊界條件與數值一致性缺陷**：
  1. 零流量支路/備用熱源仍回傳固定閥件/設備壓降並可能搶佔最不利迴路（`js/hydraulics.js:450-452, 470`、`js/valve-trim.js:71`）。
  2. 備用冰機冷卻水共用總管 `sizeLpm` 直接疊加，導致總管按 **2 倍流量**選徑（`js/hydraulics.js:308-314`）。
  3. 總覽與報表 `kW/RT` 將冰機耗電除以含儲冰槽/乾冷器的總 RT（預設 `mall` 得出誤導性的 **0.284 kW/RT**，低報 50%）（`js/app.js:436`、`js/export.js:96`）。
  4. 乙二醇工況揚程單位錯標為 `mAq`：程式計算的是流體液柱高，40% EG 300 kPa 時液柱 28.8 m ≠ 30.7 mAq（**-6.1% 單位定義錯誤**）（`js/hydraulics.js:580, 705`、`js/app.js:430`、`js/export.js:92, 94`）。
  5. 未放熱源時，`HDR → RIS-1/RIS-2 → AHU` 會讓 `roots` 重複包含階層節點，`connectedGrossKw` 變 **2 倍**（`js/hydraulics.js:166, 696-697`）。
  6. `scenarios.js` 拓樸瑕疵：`office`/`cleanroom` 二次側缺二次泵、`mall` 支路無泵、`datacenter` 夏季尖峰工況讓乾冷器與主機 50/50 均分負荷。

#### P2 工程完善度與一致性

- **[P2-C1] 大管徑與非碳鋼管材內徑誤差**（`js/equipment-db.js:18-27`）：DN700–DN1200 寫成 `DN - 19 mm`（ASME STD DN700 內徑 692.1 mm，壓損偏 +8.5%）；銅管 Type L / SUS Sch10S / PVC 共用 Sch40 內徑（DN50 銅管 50.42 mm vs 52.50 mm，壓損低估 -18.5%）。
- **[P2-C2] `IEC_MOTORS` 缺小功率級距與超界警示**（`js/equipment-db.js:29`）：漏列 0.55–3.0 kW 且誤用 3.7 kW（IEC 標準為 4.0 kW）；> 400 kW 靜默卡頂。
- **[P2-C3] 缺少閥權度 / $C_v, K_v$ / 平衡閥多餘壓頭 / NPSHa 檢核**（`js/valve-trim.js`、`js/hydraulics.js`）：預設 `office` `AHU-低區` 實測 $\beta \approx 0.35 < 0.5$；缺非最不利支路 $\Delta P_{\text{excess}}$；開式冷卻水泵未檢核 32°C NPSHa 與吸入流速上限。
- **[P2-C4] 過渡區（$2300 \le \text{Re} \le 4000$）摩阻係數不連續**（`js/hydraulics.js:31-33`）：建議改 Churchill (1977) 全流態公式或內插。
- **[P2-C5] UI 與引擎細節不一致**：`js/tables.js:63`、`js/app.js:949`、`js/valve-trim.js:115` 推薦 DN 未對 CW 用純水物性且前兩處未取 `Math.max(flowLpm, sizeLpm)`；群組冰機單台 RT 與整組 kWe/LPM 未註明（`js/node-card.js:40-41`、`js/tables.js:38`、`js/app.js:506-509`）；內建閥件頁尾只讀 `inEdges[0]`（`js/app.js:587, 604`）；設備本體壓降未隨流量平方縮放。

---

### 2.2 UX 互動設計審查（74 / 100）

#### P0 嚴重

- **[P0-X1] `Ctrl+Shift+Z` 重做完全失效，Mac `Cmd` 快捷鍵全數失效**（`js/app.js:1374, 1386-1388`）：L1387 未排除 `e.shiftKey`，同事件先 `undo()` 再 `redo()` 原地抵銷；L1374/1386–1388 忽略 `e.metaKey`。
- **[P0-X2] 匯入 JSON 靜默遺失 `loopFactor` 與 `routeStyle`**（`js/app.js:1877-1897`、`js/scenarios.js:197-234`）：單程 ×1 專案重新匯入沿用當下 ×2，壓降與 BOQ 錯算 2 倍。
- **[P0-X3] 連線模式 (`C`) 從 PHE / CDU 拖曳抓錯回水端口**（`js/app.js:1485-1490`、`js/equipment-db.js:344-349, 517-522`）：硬取第一個 `out` 口（`pri_ret`/`fwr_out`，為 `CHWR` 一次回水），永遠顯示 `流體迴路不相容 (CHWR ✕ TCW)`。
- **[P0-X4] 編輯輸入框後點按鈕，點擊事件被 `innerHTML` 重繪吞噬**（`js/app.js:843`、`js/tables.js:127-132`）：`blur` → `change` → `setTimeout(..., 0)` 在 `mouseup` 前銷毀目標按鈕。
- **[P0-X5] 匯出 `.svg` 缺少 `viewBox` 與尺寸且保留平移縮放/LOD**（`js/export.js:39-48`、`index.html:114`）：同 UI P0-2。
- **[P0-X6] 切換情境與清空畫布無確認防呆且立刻覆寫自動存檔；「清空畫布」文案矛盾**（`index.html:40-44, 61, 65`、`js/app.js:1739-1761, 1819-1828`）：誤點目前使用中的情境鈕會瞬間覆蓋；`clearCanvas()` 反而塞入 `CENTRIFUGAL_CHILLER`（L1822）。

#### P1 重要

- **[P1-X1] Excel 計算書 4 項錯誤與檔名寫死 `state.scenario`**（`js/export.js:34, 45, 63, 91-92, 101, 115, 158, 165, 178`）：詳見計算 P0-C7；CSV 離線退回缺 RFC 4180 跳脫。
- **[P1-X2] `isStandby` 狀態陷阱**（`js/app.js:704, 728, 779-782, 1676-1682`、`js/tables.js:120`、`js/node-card.js:38, 55`）：單台勾選備用後增加台數至 ≥ 2，核取方塊消失卻仍維持備用無法解除。
- **[P1-X3] `loopFactor` 未納入 Undo/Redo 快照**（`js/app.js:68-74, 1787`）。
- **[P1-X4] 管段屬性即時輸入管長/管件餘裕時，上方 KPI 卡片凍結**（`js/app.js:964-966`）。
- **[P1-X5] 左側搜尋框受限「本案推薦」，輸入 placeholder 範例「CDU」查無結果**（`index.html:80`、`js/app.js:35, 1059-1067, 1088-1090`、`js/scenarios.js:81`）。
- **[P1-X6] 切換側欄 / `F` / 設備表 `T` 強制執行 `fitToScreen()` 破壞視角**（`js/app.js:1613, 1619, 1808`）。
- **[P1-X7] 觸控板滾輪固定乘除 1.12 暴衝且不支援觸控裝置**（`js/app.js:1411-1421`）。
- **[P1-X8] 批次編輯與「套用到其他同型」資料不一致**（`js/app.js:628, 655, 678-697, 871-880`）：`curField()` 與 `n[f] ?? null` 不一致；`apply-same` 跳過 `undefined` 預設閥件/覆寫欄位導致無法覆蓋已客製目標。
- **[P1-X9] 工程模型透明度不足**（`js/app.js:407-467, 667-668`、`js/node-card.js:47-52`、`js/hydraulics.js:202, 696-712`）：未連線負荷靜默排除且定位鈕埋在底部；環網靜默歸零無警告；水塔 ΔT 寫死；冗餘下拉選單與畫布台數脫鉤。
- **[P1-X10] 參數驗證缺上限與回饋不一致**（`js/app.js:638, 672, 770-778, 811`、`js/hydraulics.js:584`）：如泵效率可輸 `750%` 卻以 `92%` 計、純水 `-5°C` 無凍結警示、集管縮小出口靜默彈回。
- **[P1-X11] 「檔案 ▾」選單寫死 `right: 145px` 錯位**（`css/studio.css:125-129`、`js/app.js:1816`）：同 UI P0-1。
- **[P1-X12] `Space` 平移未 `preventDefault()` 且失焦卡鍵；「連到…」點空白未取消**（`js/app.js:1366, 1391, 1437-1440, 1555-1561`）。

#### P2 優化

- **[P2-X1]** 無法拖曳端點改接既有管線，缺 `Ctrl+C / Ctrl+V`（`js/app.js:1386, 1536-1545`）。
- **[P2-X2]** `openNextPicker` 選「合成一張 ×N」配不可群組設備時 Toast 數字造假（`js/app.js:1345, 1354`、`js/popup.js:42-45`）。
- **[P2-X3]** `Ctrl+D` 複製不呼叫 `reveal(add)`；`inpNodeTag` 用 `{ once: true }` 導致第二次修改漏記歷史（`js/app.js:749, 1704-1714`）。
- **[P2-X4]** 精簡卡截斷泵浦揚程；右側 `<details>` 折疊狀態不記憶，點 `.trim-strip` 不自動展開（`js/node-card.js:188-189`、`js/app.js:33, 589, 732-743`）。
- **[P2-X5]** `#portTooltip` 缺視窗邊界夾緊；`Shift+拖曳` 框選易被 18px 管線感應區擋住；開設備表時縮圖擠壓畫布（`js/app.js:1284, 1402-1403, 1449`、`css/studio.css:258, 598-600`）。
- **[P2-X6]** `.stencil-card` 非鍵盤可聚焦、`.hf-pop` 無上下鍵導覽、管段 `▲/▼` 漏 `tabindex="-1"`、未排除 `e.altKey`、缺 ARIA 與 `?` 快捷鍵速查表（`index.html:39-44, 101-106`、`js/app.js:925-926, 1078, 1367-1373, 1392`、`js/popup.js:40-78`）。

---

### 2.3 UI 視覺系統審查（74 / 100）

#### P0 嚴重

- **[P0-U1] 頂部「檔案 ▾」下拉選單被 `.topbar` 裁切殆盡**（`index.html:18, 55-66`、`css/studio.css:51-66, 125-129, 530`、`js/app.js:1816`）：`.topbar` 具 `backdrop-filter: blur(12px)`（成為 `position: fixed` 之 Containing Block）+ `overflow-x: auto`（連帶裁切 y）+ `height: 56px`，將 `top: 52px` 的 `#fileMenu` 裁切到只剩約 4px，實質無法點擊。
- **[P0-U2] 匯出 SVG 向量圖嚴重失真**（`js/export.js:39-48`、`index.html:114`、`js/app.js:164`、`css/studio.css:224, 525, 567`）：缺 `viewBox`/`width`/`height`；脫離外部 CSS 後 `.pipe-flow-anim` 變成半透明白色實線覆蓋每條管線；遺失 `.standby` 與 `.has-warn` 樣式；未清除 `#ghostPipe`、`#snapRing`、`.pipe-hit-glow` 與透明 `.port-hit`。
- **[P0-U3] 多處關鍵警示與介面文字嚴重低於 WCAG AA 對比度**（`js/node-card.js:149, 99, 109, 111`、`css/studio.css:10, 18-19, 91-96, 117, 169-174, 248, 344, 366, 444, 446, 498, 613`）：
  - `critPill`（最不利）白字配 `#F59E0B` 僅 **2.15:1**（字級 8.5px）。
  - `--faint`（`#94A3B8`）於白底僅 **2.56:1**，卻用於 `.hint`、`.trim-tog`、空狀態、`IN`/`OUT`。
  - `--warn`（`#D97706`）於 `--warn-soft`（`#FFF7E6`）僅 **3.02:1**（`.alert.warn` 已正確用 `#92400E`）。
  - `--muted`（`#64748B`）於分頁軌道 `#EEF1F5`/`#EEF2F7` 為 **4.21:1**。

#### P1 重要

- **[P1-U1] 1280px 解析度頂欄靜默溢位，畫布剩 624px 造成浮動元件碰撞**（`css/studio.css:51-66, 138-146, 283-291, 535-556`、`index.html:18-69, 147-168`）：頂欄總寬 ~1290–1340px 且隱藏捲軸；`.workspace` 寫死 `284px 1fr 372px` 無 `@media` 斷點；`.link-banner` 與 `.legend-strip` 在 `top: 52–54px` 直接重疊。
- **[P1-U2] 集管類動態增高卡片在詳細模式出現大片空白，且端口壓蓋銘牌框**（`js/node-card.js:192-210`、`js/equipment-db.js:345-348, 518-521, 600-604, 618-622`）：設備圖/銘牌/閥件列寫死在頂部 150px 內，`branch_3` 與 `PHE`/`CDU` 端口壓在銘牌框緣。
- **[P1-U3] 詳細卡銘牌文字無 `clip()` / `<clipPath>` 保護**（`js/node-card.js:70-75, 203-205`）：如 `PHE`/`CDU` 長字串溢出 192px 灰框。
- **[P1-U4] LOD 模式背景覆蓋外框線、圓角破角、遺失告警徽章**（`js/node-card.js:161-178`）。
- **[P1-U5] 管線標籤內部文字互撞、缺防重疊、LOD 倍率凍結**（`js/app.js:117, 166, 172-187`、`js/router.js:8, 104-114`）：`w=98` 標籤內左段與右段於 `x=59..67` 重疊；`k` 單位易誤解（應 `kPa`）；多支管標籤互蓋。
- **[P1-U6] 管線缺乏靜態流向箭頭**（`js/app.js:159-165`、`css/studio.css:223-224, 635`）：關動畫/LOD/匯出時無法判讀流向。
- **[P1-U7] `#portTooltip` 無視窗右緣夾緊**（`js/app.js:1284, 1400-1404`、`css/studio.css:253-259`）。
- **[P1-U8] 底部試算表表頭與數值對齊錯亂，且 11 欄缺少凍結首欄**（`js/tables.js:48-50, 64, 68-71, 86`、`css/studio.css:604-611, 636`）。
- **[P1-U9] 右側檢視器表格遭 `.panel-box { overflow: hidden }` 裁切、雙 `<thead>` 非法 HTML、閥件雙欄過度截斷**（`js/app.js:377-380, 568-583, 991-1010`、`css/studio.css:347, 482-505`）。
- **[P1-U10] SVG 符號超出 `viewBox`、`LIQUID_RACK` 白描邊發糊、`STUB` 過短穿過隔離閥**（`js/svg-symbols.js:40, 42-46, 131-132, 155-157, 222, 236, 249, 251, 263, 301, 388, 439`、`js/node-card.js:116-131, 202`、`js/router.js:8, 160`）。

#### P2 優化

- **[P2-U1]** `.dp-bar` 下方三個 `.cp-step` 缺對應色點（`js/app.js:343-351, 454-457`）。
- **[P2-U2]** 狀態色語意混用（「最不利」與「高摩阻」共用橘色；`CHWS` 藍與選取框同色）（`js/tables.js:21, 64-65`、`js/equipment-db.js:32-37`、`js/app.js:160`）。
- **[P2-U3]** Excel 凍結列偏移與標題列樣式不均（`js/export.js:101-175`）。
- **[P2-U4]** CSS 重複選擇器（`.dropdown-menu`, `.node-quick-bar`, `.nq-btn`, `.sheet td.ed select`）、死碼（`.legend-bar`, `#critGlow`）、`.dock-btn` 3 個 `!important`、缺 `@media print`（`css/studio.css:125/530, 268/560, 274/561, 294-295, 609/636`、`index.html:126-132`）。
- **[P2-U5]** 無障礙與細節缺口（`role="tab"`, `aria-selected`, `aria-expanded`, `aria-modal`, `.hf-pop` `:focus` 框線、非群組設備停用「合成一張」、管段 stepper `tabindex="-1"`、`#inspectorHeader` `text-overflow: ellipsis`）。

---

## 三、Claude 分階段執行修正計畫

> **Claude 全域執行規範**：
> - 本專案為純靜態 HTML / CSS / Vanilla JS（IIFE 掛載全域 `HF_EQUIP`, `HF_TRIM`, `HF_HYD`, `HF_OPS`, `HF_ROUTER`, `HF_CARD`, `HF_POP`, `HF_SCENARIOS`, `HF_TABLES`, `HF_EXPORT`, `HF`），**無建置步驟，切勿引入框架或打包工具**。
> - 嚴格依 **Phase 1 → Phase 2 → Phase 3 → Phase 4** 順序執行；每完成一個 Phase 就停下來執行驗證並回報修改檔案與測試輸出，確認通過後再進入下一 Phase。
> - 每個 Phase 結束後，請保持 `js/` 與 `index.html` script 載入順序一致，且不破壞既有核心亮點。

---

### Phase 1：水力計算核心 P0 修正（最高優先 — 恢復物理守恆與選型正確性）

#### Task 1.1 — 修正 `isReturnEdge`、環網偵測與無熱源根節點（`js/hydraulics.js`）
- **目標行號**：L166, L186-204, L720-730
- **修改規格**：
  1. `isReturnEdge(upId, edge)` 開頭新增：`if (pipeLoop(edge.pipe) === 'CHWR') return true;`。
  2. 新增 `let hasCycle = false; const cycleNodeIds = new Set();`，於 `solveNodeDemand()` L202 `if (visiting.has(nodeId))` 時記錄 `hasCycle = true; cycleNodeIds.add(nodeId);`，並於 `solveNetwork()` 回傳物件暴露 `hasCycle`、`cycleNodeIds`。
  3. 畫布無 `source` 時（L166），`roots` 僅保留無上游供水父邊的頂層 `distribution` 節點，避免 `HDR → RIS` 重複加總 `connectedGrossKw`。

#### Task 1.2 — 修正並聯分流 `splitCount` 與備用機冷卻水總管選徑（`js/hydraulics.js`）
- **目標行號**：L160-185, L230-249, L308-314
- **修改規格**：
  1. 從非 `isStandby` 的 `roots` 做正向 BFS 建立 `activeReachable`（跳過 `isStandby`、`accessory`、`isReturnEdge`）。
  2. 計算上游活躍分支容量權重 `branchWeight(id)`：熱源為 `D.dutyUnits(n) * (Number(n.capRt) || 100)`，無明確容量的中繼節點遞迴彙總其活躍上游權重（保底 `D.dutyUnits(n)`）。
  3. `parentEdges` 補上 `activeReachable.has(ie.fromId)` 過濾，依權重比 `w_self / sum(w_activeParents)` 分配 `shareKw` / `shareLpm`；不在 `activeReachable` 之節點（含備用機及其專泵）輸出 `0`，僅專屬支管保留 `sizeLpm`。
  4. 冷卻水共用總管 `sizeLpm` 改取 `Math.max(runningLpm, singleStandbySwapLpm)`，禁止將備用機流量直接疊加至共用總管。

#### Task 1.3 — 統一同時使用率 `diversity` 熱力學一致性（`js/hydraulics.js`）
- **目標行號**：L212-215, L290-296, L582-586, L667-682, L696-712
- **設計決策（標準 ASHRAE 慣例）**：
  - 末端設備支管（`role === 'terminal'`）維持 **100% 滿載設計流量**。
  - 熱源、主幹主泵、緩衝水槽與冷卻水側統一採用套用 `diversity` 後的設計負荷與設計流量：
    - `sourceInfo[r.id].loadKw = (nodeTotalOutKw[r.id] || 0) * diversity`
    - `sourceInfo[r.id].designLpm = (nodeTotalOutLpm[r.id] || 0) * diversity`
    - `condKwByNode[r.id]` 與 `cwLpmByNode[r.id]` 改以 `sourceInfo[r.id].loadKw` 計算 $Q_{\text{cond}} = Q_{\text{evap,design}}(1 + 1/\text{COP})$，嚴守熱力學第一定律 $Q_{\text{cond}} = Q_{\text{evap}} + W_{\text{comp}}$。
    - 主機房泵浦 `pumpDuty.totalLpm` 與管網/總覽設計流量保持一致，UI 明確標註是否含同時使用率。

#### Task 1.4 — 修正 `BUFFER_TANK` 條件式解耦與 `dfsPrimary` 跨解耦疊加（`js/hydraulics.js`）
- **目標行號**：L440-475, L505-544
- **修改規格**：
  1. 新增 `isActiveDecoupler(nodeId)`：屬於 `D.DECOUPLERS` **且** 上下游皆存在至少一台非備用泵浦才視為有效解耦點。
  2. `upVia()`（L538）改以 `isActiveDecoupler(P.id)` 取代 `D.DECOUPLERS.has(P.type)`；遇有效解耦點時只計入 `pipeKpa`（不重複計已在一次側算過的 `BFT` 本體內阻）。
  3. `down()`（L514-524）遇非起始點之有效解耦點時停止往下追蹤，僅回傳 `nodeLoss(nodeId, inPr, null).total`。
  4. `dfsPrimary()`（L445-470）跳過 `isStandby(r.id)` 熱源、零流量節點 `nodeLoss` 回傳 `0`、遇 `isActiveDecoupler(nodeId)` 即終止一次側主迴路計算。

#### Task 1.5 — 修正馬達功率誤除 `0.92` 與 `單程 ×1` 回水管壓損（`js/hydraulics.js`）
- **目標行號**：L546-592, L704-713
- **修改規格**：
  1. L706 移除誤除之 `0.92`：
     ```js
     const pumpShaftKw = ((designLpm / 60 / 1000) * (designHeadKpa * 1000)) / (0.75 * 1000);
     const pumpElecKw = pumpShaftKw / 0.92;
     ```
     `recMotorKw` 維持以 `(pumpShaftKw / dutyN) * 1.15` 對照 `IEC_MOTORS`。
  2. `loopFactor === 1` 時沿實繪回水邊（`CHWR` / `CW` return）累加回水管壓損；若未繪製任何回水管，於回傳結果加入 `missingReturnWarn: true`。

#### Task 1.6 — 擴充 `HYD.runBuiltInTests()`（`js/hydraulics.js`）
新增 6 項自動化回歸測試斷言：
1. `office`（`diversity=0.85`）：`condKw ≈ loadKw + kwe`（誤差 < 0.1%），主機/泵/總覽流量一致。
2. `cleanroom` MT 迴路（`MCH-01 → BFT-MT → CHWP-MT`）：`CHWP-MT` 揚程涵蓋 `MCH-01` 45 kPa 蒸發器壓損（`headM > 21 m`）。
3. `dc10mw` 雙階泵：`CHWP` 與 `SCHP` 不互相疊加，且 `designHeadM` 不超過一次側實際揚程 + 15%。
4. 軸功率與 IEC 馬達一致性：`pumpShaftKw` 不含 `1/0.92`，與 `pumpDuty.shaftKw` 公式一致。
5. 專機專泵標記一台備用冰機：`connectedGrossKw` 100% 等於末端總負荷（無 50% 蒸發）。
6. 回水側放泵（`CHWR`）不觸發有向環歸零，且零流量支路不搶佔最不利迴路。

**Phase 1 驗收指令（Node.js）**：
```powershell
node -e "const fs=require('fs'),vm=require('vm');const ctx={console,Math,Set,Map,Object,Array,Number,String,Boolean,JSON,isFinite};ctx.window=ctx;ctx.globalThis=ctx;['equipment-db.js','valve-trim.js','graph-ops.js','hydraulics.js','scenarios.js'].forEach(f=>vm.runInNewContext(fs.readFileSync('C:/Users/user/OneDrive/桌面/HVAC-Pro/public/hydroflow-studio/js/'+f,'utf8'),ctx,{filename:f}));const res=ctx.HF_HYD.runBuiltInTests();console.log(JSON.stringify(res,null,2));const fail=res.filter(x=>!x.pass);if(fail.length)process.exit(1);"
```
**驗收標準**：既有與新增 6 項測試 100% 通過，並印出實際驗證數值。

---

### Phase 2：匯出交付物與資料完整性修正

#### Task 2.1 — 修復 Excel 工程計算書（`js/export.js`）
- **目標行號**：L34, L45, L57-66, L91-96, L101, L115, L141-178
- **修改規格**：
  1. 新增 `sanitizeName(state.projectName)`，JSON / SVG / CSV / XLSX 檔名統一為 `HydroFlow_${safeName}_${date}.ext`。
  2. Sheet 1 比照 `app.js` 的 `plantSizingRows()` 分列雙溫熱源建議主機與泵組；`kW/RT` 分母僅計具壓縮機耗電之熱源 RT。
  3. Sheet 2 修正 `ySplit: 1`；合計列**移除 `SUM(L2:L...)` 並聯壓降相加**（改列最不利迴路管損 `comp.bestPath.pipeDpKpa`），J 欄單程長排除 `isReturn`。
  4. Sheet 4 區分「單台軸功率 (kW)」、「運轉總軸功率 (`shaftKw * duty`)」與「單台馬達 (kW)」，合計列僅加總運轉總軸功率。
  5. 抽出共用 `styleHeaderRow()` 與 `numFmt` 統一套用至 `ws0`–`ws4`。
  6. CSV 離線退回實作 RFC 4180 雙引號跳脫，Toast 明確提示「離線模式：已改匯出簡易管段 CSV」。

#### Task 2.2 — 修復向量圖 `.svg` 匯出（`js/export.js`）
- **目標行號**：L39-48
- **修改規格**：
  1. 以 `OPS.bounds(state, state.nodes.map(n => n.id))` + `pad = 60`（空圖預設 `0 0 1200 800`）設定 `viewBox`、`width`、`height`，清除 `#viewportGroup` transform，並讓 `#gridBg` 對齊 `viewBox`。
  2. 若處於 LOD 模式，匯出前暫時渲染完整非 LOD 節點與管線層再還原。
  3. 從 `clone` 移除 `.pipe-flow-anim`、`#ghostPipe`、`#snapRing`、`.pipe-hit-glow` 與透明 `.port-hit`。
  4. 在 `<defs>` 注入獨立 `<style>`（保留 `.svg-node.standby { opacity: 0.62; }`、`.svg-node.has-warn > rect:first-child { stroke-dasharray: 5 3; }` 與字體 fallback）。

#### Task 2.3 — 修復 JSON 匯入遺失參數（`js/scenarios.js`, `js/app.js`）
- **目標行號**：`js/scenarios.js:197-234`、`js/app.js:1877-1897`
- **修改規格**：
  1. `migrateJsonProject(raw)` 補回 `routeStyle`（`'curve'`/`'ortho'`）、`loopFactor`（`1`/`2`）、`showReturn`、`labelMode`。
  2. 統計 `skippedNodes` / `skippedPipes`，若 > 0 於 Toast 明確警示略過筆數。

**Phase 2 驗收標準**：匯出 `.xlsx` 檢核 5 張工作表凍結列、雙溫分列、管路壓降無並聯 `SUM`、泵浦總軸功率等於 `SUM(shaftKw*duty)`；匯出 `.svg` 獨立開啟無白實線/無裁切/完整顯示備用機透明度；匯入單程 ×1 `.json` 後 `state.loopFactor === 1`。

---

### Phase 3：UI / UX P0 & P1 阻斷性互動與視覺修復

#### Task 3.1 — 修復 `#fileMenu` 裁切與動態定位（`index.html`, `css/studio.css`, `js/app.js`）
- **目標行號**：`index.html:57-66`、`css/studio.css:125-129, 530`、`js/app.js:1816`
- **修改規格**：將 `#fileMenu` 移出 `<header class="topbar">` 至 `<body>` 結尾；合併重複 `.dropdown-menu` 並移除 `right: 145px`；`toggleFileMenu(e)` 仿 `toggleViewMenu()` 以 `$('fileMenuBtn').getBoundingClientRect()` 動態計算 `left`/`top` 並夾緊視窗邊界。

#### Task 3.2 — 修復快捷鍵、`Space` 平移、連線模式端口與 `isStandby` 陷阱（`js/app.js`, `js/tables.js`）
- **目標行號**：`js/app.js:68-74, 704-785, 843, 964-966, 1366-1392, 1437-1490, 1787`、`js/tables.js:120, 127-132`
- **修改規格**：
  1. 統一 `const mod = e.ctrlKey || e.metaKey;`；Undo 改 `mod && !e.shiftKey && key === 'z'`，Redo 改 `mod && (key === 'y' || (e.shiftKey && key === 'z'))`；`Ctrl/Cmd+A/D` 統一用 `mod`；排除 `e.altKey`。
  2. `loopFactor` 加入 `snapshot()`，`toggleLoopFactor()` 呼叫 `pushHistory()`。
  3. `e.code === 'Space'` 補 `e.preventDefault()` 並於 `window.blur` 重置 `spaceHeld = false`；畫布空白點擊取消 `state.linkFrom`。
  4. 連線模式 (`C`) 優先選非 `CHWR` 之供水/二次側 `out` 口，或於放下目標時用 `OPS.best(state, fromNode, targetNode)` 自動匹配。
  5. `storeField()`、`stepNodeField()`、`tables.js` `commit()` 當 `D.dutyUnits(n) + D.standbyUnits(n) > 1` 時自動 `delete n.isStandby`。
  6. 消除 `blur → change → setTimeout(innerHTML)` 吞噬點擊：改局部更新 KPI / 單列顯示；補齊 `refreshPipeInspResults()` 解決管段 KPI 凍結。

#### Task 3.3 — 破壞性操作防呆、搜尋優化與視角保護（`js/app.js`, `index.html`）
- **目標行號**：`js/app.js:628-697, 749, 871-880, 1059-1090, 1411-1421, 1613-1619, 1704-1761, 1808, 1819-1828`
- **修改規格**：
  1. 追蹤 `state.isDirty`，切換情境 / 載入實案 / 清空畫布前做確認（或含復原按鈕 Toast）；點擊已啟用之當前情境不再靜默重載。
  2. `clearCanvas()` 真正清空為 `[]`，於空白畫布顯示引導空狀態卡。
  3. 搜尋框非空時自動跨全部分類搜尋並置頂「本案推薦」。
  4. 移除 `toggleFocus()`、`toggleTable()`、`togglePane()` 中的強制 `fitToScreen()`；`duplicateSelected()` 補 `reveal(add)`；`inpNodeTag` 移除 `{ once: true }`。
  5. 觸控板滾輪縮放改指數阻尼：`Math.exp(-Math.max(-120, Math.min(120, dy)) * 0.0022)`。
  6. 修正 `apply-same`（改用 `TRIM.getTrim()` 並明確同步可選覆寫 `null` 欄位）與批次編輯（改用 `curField()` 比對多值）。

#### Task 3.4 — UI 對比度、1280px 響應式、SVG 重疊與表格修正（`css/studio.css`, `js/node-card.js`, `js/svg-symbols.js`, `js/router.js`, `js/app.js`, `js/tables.js`）
- **修改規格**：
  1. **WCAG AA 對比度（≥ 4.5:1）**：`critPill` 改 `#B45309` 底白字（5.02:1）或 `#F59E0B` 底 `#0F172A` 字（8.2:1）；新增 `--warn-ink: #92400E`；可讀輔助文字由 `--faint` 改 `#475569`/`#64748B`。
  2. **響應式與避讓**：`@media (max-width: 1400px)` 調整頂欄寬與 `.workspace: 248px 1fr 336px`；`.legend-strip` 移至左下角避開 `.link-banner`；`#portTooltip` 加上視窗邊界翻轉與夾緊。
  3. **卡片 / SVG / 管線標籤**：集管卡片改依 `H` 相對定位並內縮銘牌避開端口；詳細卡銘牌補 `clip()`；修正 LOD 覆蓋外框/破角並保留告警指示；精簡卡保留泵浦揚程；完整標籤加寬至 `114px`、單位改 `kPa`、加防重疊偏移與靜態流向箭頭；`STUB` 由 `16` 增至 `24`；修正 `MT_CHILLER`/`HT_CHILLER` badge 出界、符號約束在 `[2..118, 2..58]`、`LIQUID_RACK` 深底停用白描邊。
  4. **表格 / 檢視器 / CSS 清理**：數值欄表頭加 `.r`、首欄 `sticky left: 0`；右側 `.panel-box` 內 `table.mini-tbl` 包 `overflow-x: auto`；修正 `equipSummaryHtml()` 雙 `<thead>`；`.trim-grid` 改單欄分組；`.dp-bar` 補色點；合併 CSS 重複規則、移除死碼與 `!important`、補 `@media print`。

**Phase 3 驗收標準**：1280px 視窗下頂欄「檔案 ▾」完整展開且不重疊；`Ctrl+Shift+Z` 可正常重做；`C` 模式可從 PHE/CDU 拉出二次側管線；改數值後直接點面板按鈕一次即觸發；切換情境/清空有防呆；無明顯文字/標籤/端口重疊且關鍵文字對比度 ≥ 4.5:1。

---

### Phase 4：HVAC 工程精度升級與進階體驗打磨（P1 / P2）

#### Task 4.1 — 提升流體力學與設備模型精度（`js/equipment-db.js`, `js/hydraulics.js`, `js/node-card.js`, `js/app.js`, `js/scenarios.js`）
1. `COOLING_TOWER` 拆分獨立 `staticLiftM`（預設 `5.0 m`）與 `equipDpKpa`（噴頭預設 `25 kPa`）；僅摩擦損失乘 `1.15` 再加靜揚程；冷凝器補計閥組壓損；水塔卡片溫差由實際排熱與冷卻水量反算並開放編輯。
2. `sysWaterVolM3` 僅計閉式一次側（排除開式 `CW` 與獨立二次側）並加計緩衝槽容積；膨脹水箱依 ASHRAE Ch.13 公式（純水冰水 7→30°C 約 0.85–1.2%）。
3. 純水與 25/33/40% 乙二醇改依系統平均水溫 $T_{\text{avg}}$ 內插 $\rho(T), c_p(T), \mu(T)$；非純水揚程標註 `m (液柱)`。
4. 板換補上熱力學第二定律溫度交叉檢核（$T_{\text{sec,ret}} > T_{\text{pri,ret}}$）與二次側閥件壓損。
5. `IEC_MOTORS` 補齊 `[0.55, 0.75, 1.1, 1.5, 2.2, 3.0, 4.0, ...]` 與 > 400 kW 警示；補齊多管材真實內徑表（銅管 Type L、SUS Sch10S、DN700–DN1200 ASME STD）。
6. 未連線負荷與閉環警告（`hasCycle`）提升至右側儀表板頂端；修正 `scenarios.js` 中缺二次泵（`office`/`cleanroom`/`mall`）與 `datacenter` 夏季乾冷器 50/50 均分問題。

#### Task 4.2 — 驗證、無障礙與選配進階工程功能（`js/app.js`, `js/popup.js`, `js/valve-trim.js`, `index.html`）
1. `numField()` 補齊 `data-max` 上限驗證（`eta` 30–92%、`outs` 1–24、`cop` 1–40），純水供水 `< 4°C` 顯示凍結警示，手動覆寫欄位提供「恢復自動」鈕。
2. `openNextPicker` 修正不可群組設備之「合成一張 ×N」按鈕與 Toast；補齊 `.stencil-card` 鍵盤聚焦、`.hf-pop` 上下鍵導覽、管段 stepper `tabindex="-1"` 與 ARIA 屬性（`role="tab"`, `aria-selected`, `aria-pressed`, `aria-expanded`, `aria-modal`）。
3. （選配）新增控制閥 $C_v / K_v$ 與閥權度 $\beta$ 檢核、非最不利支路平衡閥節流壓差 $\Delta P_{\text{excess}}$、冷卻水泵 NPSHa 檢核與 Churchill (1977) 全流態摩阻公式。

---

## 四、建議確認點與可直接貼給 Claude 的啟動指令

### 執行前確認點
在 Phase 1 Task 1.3 的**同時使用率（`diversity`）**設計上，本計畫採用標準 ASHRAE 慣例：**末端支管維持 100% 滿載流量，主機 / 主幹泵 / 緩衝水槽 / 冷卻水側乘上 `diversity`**。若希望連同末端支管一律乘上 `diversity`，請在交給 Claude 前先行註明。

### 可直接貼給 Claude 的執行指令

```text
請閱讀 C:\Users\user\OneDrive\桌面\HVAC-Pro\public\hydroflow-studio\AUDIT_AND_FIX_PLAN.md，
並依照裡面的計畫修正 C:\Users\user\OneDrive\桌面\HVAC-Pro\public\hydroflow-studio。

執行要求：
1. 嚴格按 Phase 1 -> Phase 2 -> Phase 3 -> Phase 4 順序執行；每完成一個 Phase 就停下來回報修改檔案與驗證結果，確認通過後再進入下一 Phase。
2. 保持現有的純靜態 HTML/CSS/Vanilla JS IIFE 模組架構，不要引入外部建置工具或框架。
3. Phase 1 與 Phase 4 完成後，請用 Node.js 執行報告中提供的 HF_HYD.runBuiltInTests() 驗證指令，並貼出所有測試項目的實際輸出數值。
```
