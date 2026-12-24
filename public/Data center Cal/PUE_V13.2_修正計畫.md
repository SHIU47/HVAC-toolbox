# PUE V13.2 修正計畫（V13.1 檢查結果）

> 日期：2026-12-24
> 基準版本：`08a5aed`（V13.1），回歸基準 `tools/pue_regression/baseline_after_V13_1.json`
> 狀態：Phase 1 ✅ 完成；Phase 2 ✅ 完成（#4、#5、#9、#12）；#7 ⏸ 等使用者決定（見 §3）
> 新回歸基準：`tools/pue_regression/baseline_after_V13_2.json`

## 1. 錯誤清單

| # | 嚴重度 | 問題 | 位置（`js/` 下） | Phase |
|:-:|:-:|:--|:--|:-:|
| 1 | 高 | 冰機超出運轉範圍的警告失效：串聯計算回傳時漏了欄位，永遠顯示 0 h | `cooling/stage_chain.js` | 1 ✅ |
| 2 | 高 | 停用的 CorePOD 仍算進共用機房負載與選型 | `simulation/annual_runner.js`、`store.js` `bridgePlantModel` | 1 ✅ |
| 3 | 高 | 熱平衡的「移除熱」＝負載 − 不足量，等於自己比自己，幾乎必過 | `store.js`、`simulation/annual_runner.js` | 1 ✅ |
| 4 | 中 | 自然冷卻盤管靠型號文字判斷：XCAC (Economizer) 誤判為有、STULZ「Free Cooling」漏判 | `cooling/archs/air_air_cooled_chiller.js`、`air_rdhx.js` | 2 ✅ |
| 5 | 中 | 排熱風扇降速太慢，V13.1 F4 方向與原廠資料相反 | `assumptions.js` `*_vfd_slope_per_k`、`heat_rej_fan_min_speed` | 2 ✅ |
| 6 | 中 | 切換架構後殘留 `hasPhe=false`，Trim／WSE 逐時計算少算板熱 2 K | `cooling/stage_chain.js` | 1 ✅ |
| 7 | 中 | 未核對的舊型錄 COP 偏高且會被自動選用（Turbocor 8.3，已核對同類 5.2～5.5） | `device_catalog/`、`sizing/` | ⏸ |
| 8 | 低 | 載入沒有 `assumptions_override` 的專案時，沿用前一個專案的覆寫值 | `store.js` `deserializeProject` | 1 ✅ |
| 9 | 低 | 氣冷側 WSE 沒計入板熱 6 m 壓損（影響 PUE < 0.001） | `sizing/sizing_engine.js` `designPumps` | 2 ✅ |
| 10 | 低 | 程式版本仍顯示 V12.1 | `assumptions.js`、`index.html` | 1 ✅ |
| 11 | 低 | `project_check.js` 沒等氣象載入，印出 PUE=1、IT=0 | `tools/pue_regression/project_check.js` | 1 ✅ |
| 12 | 低 | 選型降額沒傳入機型額定冷凝進水溫 `t_cewt_design_c`，與逐時模擬的降額不一致（例：三菱 i-FR2-FC 0.950 對 1.000） | `sizing/` | 2 ✅ |

## 2. Phase 1（已完成）

**做法**
- #1：串聯計算回傳超限旗標；儀表板、計算書、Excel 都列出時數，超限時合格判定為「待確認」(warn)。
- #2：停用的 POD 不計入機房負載與選型，但保留成員身分，重新啟用即恢復。
- #3：移除熱改由設備側加總（自然冷卻帶走＋冰機帶走），共用機房用「機房總量」而非分攤後的量。機房多算或漏算負載時不會閉合。共用機房分攤不符也判不合格。
- #6：Trim／WSE 一律視為有板熱；純自然冷卻與選型共用 `archHasPhe`。
- #10：測試改為比對畫面與程式版本一致，不再寫死版本字串。

**熱平衡檢核的限制**：能抓到負載分配、分攤、設備容量不足的錯誤；不能證明 COP 或風扇模型正確。

**驗證**
- 回歸 140 組：與 V13.1 基準零差異（預設案 PUE 不變，沿用 `baseline_after_V13_1.json`）。
- 單元測試：338 passed、0 failed（新增 V13.2-1、2、3、6、8）。
- 泰國三案（真實氣象，IT 43,596 kW）：

| 專案 | PUE 修正前 → 後 | 冰機超限時數 前 → 後 |
|:--|:--|:--|
| Sattahip（閉式塔） | 1.142 → 1.142 | 0 → 0 h |
| Sattahip 乾冷器＋Trim | 1.145 → **1.146** | 0 → **254 h** |
| 春武里 EEC（閉式塔） | 1.161 → 1.161 | 0 → 0 h |

乾冷器案的專案檔殘留 `hasPhe=false`（#6），排熱風扇少算 506 MWh/年（5,991 → 6,497）。

## 3. Phase 2（已完成，會改變 PUE）

**做法**
- **#4 自然冷卻盤管**：氣冷冰機型錄新增欄位 `has_fc_coil`，程式只讀欄位（74 筆：有 22、無 52）。依原廠型錄：STULZ WSF、WPA (Free Cooling)、三菱 i-FR2-FC、Uniflair XCAF 有盤管；XCAC 的 Economizer 是壓縮機經濟器，不是盤管。舊專案內嵌型錄沒有此欄位時只認 XCAF。
- **#5 排熱風扇**：刪除手調斜率，改由 `HeatRejectionFanEngine`（`js/engines_cooling_tower.js`）以 ε-NTU 反推維持出水溫所需轉速。
  - 水塔：用 BAC FXV3-1426-28D-40 原廠部分負載表 15 點校正，誤差 0.4 個百分點；最低轉速 33%（原廠表最低點）。
  - 乾冷器、絕熱塔：⚠ 推測 UA 指數 0.5、空氣溫升 10 K，沒有原廠部分負載表。指數改 0.35～0.65、溫升改 8～12 K，PUE 變動小於 0.001。最低轉速維持 55%。
  - 冰水主機的冷凝排熱：冷凝水溫已隨濕球下降，風扇不再同時降速（原本省電算了兩次，PUE 偏低最多 0.004）。
- **#9** 氣冷側 WSE 泵揚程計入板熱 6 m。
- **#12** 選型降額傳入機型額定冷凝溫度，與逐時模擬一致。

**影響**（回歸 140 組，選型判定與容量不足時數都沒變）

| 液冷架構 | PUE 變化 |
|:--|:--|
| 乾冷器＋Trim | −0.006～−0.002 |
| 純乾冷器 | −0.005～−0.001 |
| 絕熱塔 | −0.008～−0.002 |
| 閉式塔 | −0.009～−0.004 |
| 冰水主機 | 0～+0.004 |

| 專案（含電力損失） | V13.1 | Phase 1 | Phase 2 |
|:--|:--:|:--:|:--:|
| Sattahip 閉式塔（損耗 6%） | 1.142 | 1.142 | 1.141 |
| Sattahip 乾冷器＋Trim（損耗 6%） | 1.145 | 1.146 | 1.138 |
| 春武里 EEC 閉式塔（損耗 8.5%） | 1.161 | 1.161 | 1.160 |
| 高雄 17.95 MW 絕熱塔（損耗 4.5%） | 1.161 | — | 1.153 |

單元測試 343 passed、0 failed。

**待使用者決定：舊型錄（#7）**
原建議「舊型錄不參與自動選型」查證後不可行：預設案（1 MW 級）裡 Trim 冰機、液冷冰水主機沒有工況相符的已核對型號，開放式水塔連一筆已核對資料都沒有；CDU、乾冷器、閉式塔的已核對型號則大 2.6 倍以上。
替代建議：維持「已核對優先，沒有才用舊型錄」，但舊型錄冰機額定 COP（7/30 °C）高於 7.0 者不自動選用（⚠ 7.0 是工程判斷，非規範值）。會排除 Turbocor 8.3、19DV 8.0、YVFA 7.8。

**新發現（未修改）**
- **#13 自然冷卻盤管 approach 4 K 與原廠資料不符**：STULZ WSF 冰水 20/30 °C 全自然冷卻外氣溫度 10.2 °C（程式算 16 °C）；三菱 i-FR2-FC 37/47 °C 為 19.5 °C（程式算 33 °C）。會高估全自然冷卻時數，低估部分自然冷卻。泰國 EEC 案選用 XCAF，會受影響。建議比照水塔改用 ε-NTU。

## 4. 已知簡化（未列入修正）
- 配電損耗只乘 IT 負載。⚠ 推測：以損耗 4.5%、冷卻約占 IT 9% 估算，PUE 約低估 0.004。
- 同時使用係數只用在選型，逐時模擬仍為 100% 負載。

- 三個泰國案的照明、辦公空調、MAU 等輔助負載均為 0 或未填；液冷占比 88.5%，全年滿載。⚠ 推測改用較保守條件（液冷 80%、輔助 1%、50% 負載）PUE 約 1.19，正式數字需輸入實際條件重算。

## 5. 驗證指令（在 `repo_hvac` 根目錄執行，才讀得到 `public/天氣資料` 的真實氣象）
```
node tools/pue_regression/run.js --compare tools/pue_regression/baseline_after_V13_2.json
node --max-old-space-size=8192 tools/pue_regression/unit_checks.js
node tools/pue_regression/project_check.js "<專案.json>"
```
