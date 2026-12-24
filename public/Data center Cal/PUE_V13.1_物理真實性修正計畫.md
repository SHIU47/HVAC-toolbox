# PUE V13.1：物理真實性修正與新專案預設水溫調整紀錄（供 Claude 審查）

> 日期：2026-12-24  
> 基準版本：`main`（V13 Phase 3 完成 `08694d0` 之後）  
> 回歸基準：`tools/pue_regression/baseline_after_V12_2.json` → **`tools/pue_regression/baseline_after_V13_1.json`**  
> 狀態：✅ **已實作並驗證**

---

## 1. 修正動機

使用者以高雄測站（`TWN_SOR_Kaohsiung.Intl.AP.467400_TMYx.2011-2025`，0.4% DB 33.5 °C／WB 28.3 °C，0% 電力損耗）實測各冷卻架構時，發現 PUE 過度樂觀（1 MW 預設案 **1.073～1.078**；43.6 MW 共用機房案甚至僅 **1.040～1.049**）。

經逐項稽核引擎與型錄後，確認除了高溫液冷預設水溫本身自然冷卻時數偏高外，程式存在 **4 項明確的物理／型錄缺陷**，同時依使用者截圖（2026-12-24）將新專案預設水溫調整為 **晶片 `41/51 °C` → FWS `37/47 °C`（DB ≤ 30.0 °C）、氣冷冰水 `20/30 °C`**。

---

## 2. 修正明細與數學／工程依據

### F1. 高溫額定冰機 COP 雙重 Carnot 增益與上限過高
- **原問題（`js/engines_chiller.js`）**：
  1. `Schneider Electric BCWC1604A (HT)` 型錄 `cop_design = 9.17` 已是 **CHWS 20 °C / CW 30 °C** 額定值；`evalNormalizedCurve` 先將 `t_chws_ref = 20°C` 與 `T_chws = 22°C` 雙雙截斷至 `centrifugal_higheff` 曲線邊界 `14°C`，外推又乘上 `carnotLiftFactor(14°C) / carnotLiftFactor(22°C)`，**連在額定點 20/30 °C（PLR=1）都被錯算為 COP 10.82**，CEWT 33 °C 反升至 10.25。
  2. 低冷卻水溫時沿用 `7°C` 機型曲線斜率，疊加低 PLR 曲線與硬編碼 `COP_MAX = 20.0`，43.6 MW 高雄案全年平均 COP 高達 **11.94～12.05（最高 17.99）**。
- **修正做法**：
  1. 記錄未截斷之真實額定點 `trueRef = { t_chws: t_chws_ref, t_cond: t_cond_ref }`，並以 `T_modeled` / `C_modeled` 表示 `biQuad` 曲線實際已建模到的基準點，僅對真正超出曲線區間的部分做 Carnot 外推。
  2. 當 `t_chws_ref > T_hi`（高溫額定機型）時，以 `minEirFromCarnot = 1.0 / carnotLiftFactor(T_chws, T_cond, is_air_cooled, trueRef)` 作為 `EIR_FT` 下限保護，杜絕 `CEWT → CHWS` 時出現違反最小壓比的虛假增益。
  3. 新增 `assumptions.js` → **`chiller_cop_max: 10.5`**（取代硬編碼 `COP_MAX = 20.0`，反映變頻、油泵與控制輔助損耗後之實務上限）。
- **驗算**：
  - `BCWC1604A (HT)` @ `20/30 °C, PLR=1`：`10.82` → **`9.17`**（精確回歸額定 COP）
  - `BCWC1604A (HT)` @ `22/33 °C, PLR=0.84`：`10.25` → **`8.87`**（合理下降）
  - `BCWC1604A (HT)` @ `22/20 °C, PLR=0.40`：`17.84` → **`10.50`**（受最小揚程與上限約束）

### F2. 絕熱塔與開式水塔型錄過濾錯誤
- **原問題**：
  - `liquid_adiabatic_tower.js`、`liquid_adiabatic_trim.js`、`liquid_water_chiller.js`、`air_water_cooled_chiller.js` 均讀取 `catalog: 'cooling_tower'` 且**無 `catalogFilter`**。
  - 大案場自動選到閉式冷卻塔 `BAC FXV3-1426-24D-20 XE 6000kW`（`fan_kw_dx = 30 kW / 6,004 kW`＝**僅 0.50%**，且這幾款架構未計入閉式塔噴淋泵 22 kW）。
  - 導致 43.6 MW 高雄案 `adiabatic_trim` 排熱電耗僅 **0.38% IT**、`water_chiller+WSE` 僅 **0.41% IT**。
- **修正做法**：
  1. `adiabatic_tower`、`adiabatic_trim` 改讀 **`catalog: 'dry_cooler'`**（預設 `'BAC Trillium 2000kW Closed-Loop'`，對應型錄風扇佔比 ~2.5%～3.6%）。
  2. `water_chiller`、`water_cooled_chiller` 補上開式塔 `catalogFilter`（排除 `tower_type === 'closed_tower'` 及 `/closed|FXV|CXV|LCC-S/i`，與 `open_tower_phe` 一致）。

### F3. Trim 與 WSE 架構遺失 PHE 壓損與排熱水泵
- **原問題（`js/cooling/arch_helpers.js`）**：`archHasPhe()` 先檢查 `sys.hasPhe` 才檢查 `flags.isTrim`。從無 PHE 的 `dry_cooler_pure`（留下 `hasPhe: false`）切回 `dry_cooler_trim`／`adiabatic_trim` 時，整組 **`rej_pump`（16 m 揚程）與 `cdu_pump` 的 6 m PHE 壓損蒸發**（43.6 MW 少算 ~283 kW）；`water_chiller` 啟用 `enableWse: true` 時亦未計入板換 6 m 壓損。
- **修正做法**：將 `archDesc?.flags?.isTrim` 與 `archDesc?.flags?.supportsWse && sys?.enableWse === true` 移至 `sys.hasPhe` 判斷之前，強制回傳 `true`。

### F4. 排熱風扇過度降速參數收斂（保留 `V11-B1` 與 `V12.2-C4` 基礎公式）
- **原問題（`js/assumptions.js`）**：外氣低於門檻時以較陡斜率降速（`0.022～0.025 / K`，下限 `0.45`），再乘選型餘裕 `design_plr` 取三次方，風扇耗電過度坍縮。
- **修正做法（集中於 `assumptions.js`，不更動 `CoolingTowerEngine.calcFanPower` 公式）**：
  - `heat_rej_vfd_slope_per_k`：`0.022` → **`0.015`**
  - `evap_tower_vfd_slope_per_k`：`0.025` → **`0.018`**
  - `heat_rej_fan_min_speed`：`0.45` → **`0.55`**（55% 轉速 ≈ 25% 功率）

### 預設水溫更新（依使用者 2026-12-24 截圖）
- 集中於 `js/assumptions.js`（同步更新 `store.js` fallback、`i18n_zh.js`、`i18n_en.js`、`view_cooling.js` 快捷鈕順序）：
  - `design_tcs_supply_c`: `45.0` → **`41.0`**、`design_tcs_return_c`: `55.0` → **`51.0`**（搭配 CDU approach `4.0` → FWS **`37/47 °C`**、乾冷器＋PHE 外氣門檻 **`DB ≤ 30.0 °C`**）
  - `design_chw_supply_c`: `22.0` → **`20.0`**、`design_chw_return_c`: `32.0` → **`30.0`**

---

## 3. 修正前後 PUE 與分項佔比對照（高雄 TMYx，41/51→FWS 37/47，CHW 20/30 °C，0% 電力損耗）

### 3.1 1 MW 預設案（Air = `water_cooled_chiller`，0% 損耗）

| 液冷架構 | 修正前 PUE | 修正後 PUE | ΔPUE | 修正前 hRej / chil / cop | 修正後 hRej / chil / cop |
|:--|:--:|:--:|:--:|:--|:--|
| `dry_cooler_pure` | 1.078 | **1.082** | +0.004 | 1.29% / 2.28% / — | 1.75% / 2.28% / 7.26 |
| `dry_cooler_trim` | 1.082 | **1.086** | +0.004 | 1.38% / 2.54% / — | 1.85% / 2.54% / 7.24 |
| `adiabatic_tower` | 1.083 | **1.084** | +0.001 | 1.78% / 2.28% / — | 1.93% / 2.28% / 7.26 |
| `adiabatic_trim` | 1.083 | **1.084** | +0.001 | 1.78% / 2.28% / — | 1.93% / 2.28% / 7.26 |
| `cooling_tower_hx` | 1.076 | **1.083** | +0.007 | 1.73% / 2.28% / — | 2.41% / 2.28% / 7.26 |
| `open_tower_phe` | 1.081 | **1.086** | +0.005 | 1.63% / 2.28% / — | 2.15% / 2.28% / 7.26 |
| `water_chiller` | 1.182 | **1.187** | +0.005 | 1.43% / 12.06% / — | 1.91% / 12.06% / 8.02 |
| `water_chiller+WSE` | 1.080 | **1.086** | +0.006 | 1.43% / 2.28% / — | 1.91% / 2.28% / 7.26 |

> 預設專案（`dry_cooler_trim` + `air_cooled_chiller`，含 **4.5%** 電力損耗）：高雄 PUE 由 `1.141` → **`1.154`**（0% 損耗：`1.088` → **`1.100`**）。

### 3.2 43.6 MW 共用機房案（Air = `water_cooled_chiller`，0% 損耗）

| 液冷架構 | 修正前 PUE | 修正後 PUE | ΔPUE | pmp (前→後) | hRej (前→後) | chil (前→後) | Seasonal COP (前→後) |
|:--|:--:|:--:|:--:|:--:|:--:|:--:|:--:|
| `dry_cooler_pure` | 1.053 | **1.058** | +0.005 | 1.05% → 1.05% | 1.47% → 1.77% | 0.81% → 0.99% | 12.05 → 9.79 |
| `dry_cooler_trim` | 1.058 | **1.071** | **+0.013** | 1.07% → **1.78%** | 1.65% → 1.98% | 1.14% → 1.33% | 10.33 → 8.88 |
| `adiabatic_tower` | 1.042 | **1.061** | **+0.019** | 1.05% → 1.05% | 0.38% → **2.06%** | 0.81% → 0.99% | 12.05 → 9.79 |
| `adiabatic_trim` | 1.042 | **1.067** | **+0.025** | 1.05% → **1.70%** | 0.38% → **2.06%** | 0.81% → 0.99% | 12.06 → 9.79 |
| `cooling_tower_hx` | 1.046 | **1.049** | +0.003 | 1.05% → 1.05% | 0.73% → 0.90% | 0.81% → 0.99% | 12.05 → 9.79 |
| `open_tower_phe` | 1.065 | **1.070** | +0.005 | 1.70% → 1.70% | 2.00% → 2.34% | 0.81% → 0.99% | 12.05 → 9.79 |
| `water_chiller` | 1.157 | **1.183** | **+0.026** | 2.24% → 2.24% | 0.41% → **2.74%** | 11.06% → 11.31% | 8.88 → 8.69 |
| `water_chiller+WSE` | 1.050 | **1.077** | **+0.027** | 1.80% → **1.99%** | 0.41% → **2.74%** | 0.81% → 0.99% | 12.05 → 9.79 |

---

## 4. 140 組回歸與泰國三案影響

- **`run.js --compare baseline_after_V12_2.json`**：137 組 PUE 合理上升（`+0.001` ～ **`+0.018`**，平均 **`+0.0075`**；0 組下降）。主要增幅前兩名為美國阿拉巴馬 `dry_cooler_trim + water_cooled_chiller`（`1.111 → 1.129`）與高雄 `dry_cooler_trim + water_cooled_chiller`（`1.122 → 1.138`）。
- **新基準**：`tools/pue_regression/baseline_after_V13_1.json`（自比 0 差異）。
- **泰國三案**（`public/Data center Cal/projects/*.json`）：

| 專案 | 修正前 PUE / WUE | 修正後 PUE / WUE | 帳本平衡（熱/能量/分攤） | Seasonal COP |
|:--|:--:|:--:|:--:|:--:|
| `TMYx.2011-2025_20261116.json` | 1.142 / 1.372 | **1.142 / 1.372** | `true / true / true` | 4.14 |
| `484590乾冷器.json` | 1.136 / 0 | **1.145 / 0** | `true / true / true` | 6.03 |
| `春武里 _ 東部走廊_密閉式.json` | 1.160 / 1.372 | **1.161 / 1.372** | `true / true / true` | 5.38 |

---

## 5. 留給 Claude 審查的已知剩餘簡化與觀察點

1. **`adiabatic_trim` 尖峰選型未涵蓋極端濕球**：43.6 MW 高雄案用 `peakDb = 36.7°C` 搭配 `designWb = 28.3°C` 估算 Trim 需求僅 50 kW（選了 350 kW 冰機），但全年有 6 小時濕球升至 `30.1°C`，導致 `deficitHours = 6`（`thermalLedger.is_balanced = false`）。後續可考慮在 `liquid_adiabatic_trim.js` 的 `requiredKw` 納入 `maxWb` 或全年度逐時最大 `chiller_fraction` 檢核。
2. **`cooling_tower_hx` 閉式塔風扇偏低**：`BAC FXV3-1426-24D-20 XE 6000kW` 型錄標註風扇僅 `30 kW / 6,004 kW = 0.50%`（加噴淋泵 22 kW 合計 0.87%），建議覆核該原廠 PDF 選型報告確認 30 kW 為「雙聯總風扇功率」還是「單格／單風扇」功率。
3. **高溫液冷 + 預設泵揚程**：即使在完全修正物理模型後，高雄 41/51 °C（FWS 37/47 °C）仍有約 **87%** 時間 `DB ≤ 30 °C` 處於自然冷卻；且目前泵揚程為預設概估值（FWS 28 m、PHE 一次側 6 m、排熱側 16 m、CW 22 m），尚未依實際管路水力計算書覆寫。
4. **TMY 理想控制假設**：逐時模擬不含換熱器結垢係數（fouling factor）、旁通閥死區、季節轉換滯後與冷卻水化學／風扇最低啟停耗電。
5. **測試框架記憶體**：`unit_checks.js` 因累積多組 `freshCtx()` vm context，執行時需加 `node --max-old-space-size=8192`。
