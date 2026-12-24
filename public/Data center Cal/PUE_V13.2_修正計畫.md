# PUE V13.2 修正計畫（V13.1 檢查結果）

> 日期：2026-12-24
> 基準版本：`08a5aed`（V13.1），回歸基準 `tools/pue_regression/baseline_after_V13_1.json`
> 狀態：Phase 1 ✅ 完成；Phase 2 ⏸ 等使用者決定（見 §3）

## 1. 錯誤清單

| # | 嚴重度 | 問題 | 位置（`js/` 下） | Phase |
|:-:|:-:|:--|:--|:-:|
| 1 | 高 | 冰機超出運轉範圍的警告失效：串聯計算回傳時漏了欄位，永遠顯示 0 h | `cooling/stage_chain.js` | 1 ✅ |
| 2 | 高 | 停用的 CorePOD 仍算進共用機房負載與選型 | `simulation/annual_runner.js`、`store.js` `bridgePlantModel` | 1 ✅ |
| 3 | 高 | 熱平衡的「移除熱」＝負載 − 不足量，等於自己比自己，幾乎必過 | `store.js`、`simulation/annual_runner.js` | 1 ✅ |
| 4 | 中 | 自然冷卻盤管靠型號文字判斷：XCAC (Economizer) 誤判為有、STULZ「Free Cooling」漏判 | `cooling/archs/air_air_cooled_chiller.js`、`air_rdhx.js` | 2 |
| 5 | 中 | 排熱風扇降速太慢，V13.1 F4 方向與原廠資料相反 | `assumptions.js` `*_vfd_slope_per_k`、`heat_rej_fan_min_speed` | 2 |
| 6 | 中 | 切換架構後殘留 `hasPhe=false`，Trim／WSE 逐時計算少算板熱 2 K | `cooling/stage_chain.js` | 1 ✅ |
| 7 | 中 | 未核對的舊型錄 COP 偏高且會被自動選用（Turbocor 8.3，已核對同類 5.2～5.5） | `device_catalog/`、`sizing/` | 2 |
| 8 | 低 | 載入沒有 `assumptions_override` 的專案時，沿用前一個專案的覆寫值 | `store.js` `deserializeProject` | 1 ✅ |
| 9 | 低 | 氣冷側 WSE 沒計入板熱 6 m 壓損（影響 PUE < 0.001） | `sizing/sizing_engine.js` `designPumps` | 2 |
| 10 | 低 | 程式版本仍顯示 V12.1 | `assumptions.js`、`index.html` | 1 ✅ |
| 11 | 低 | `project_check.js` 沒等氣象載入，印出 PUE=1、IT=0 | `tools/pue_regression/project_check.js` | 1 ✅ |
| 12 | 低 | 選型降額沒傳入機型額定冷凝進水溫 `t_cewt_design_c`，與逐時模擬的降額不一致（例：三菱 i-FR2-FC 0.950 對 1.000） | `sizing/` | 2 |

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

## 3. Phase 2（會改變 PUE，需重建回歸基準）

**待使用者決定**
1. **風扇模型（#5）**：建議用型錄已收錄的 BAC FXV3-1426-28D-40 部分負載表校正水塔；乾冷器用 ε-NTU 推導。依據：BAC 在 WB 27.3／25／20 °C 的轉速為 70.5／53.7／36.2%，程式為 99／95／86%。試算高雄 PUE 降 0.003～0.006。
2. **舊型錄（#7）**：建議保留手動選用，但不參與自動選型。缺點是部分容量可能沒有型號可選，要補型錄。

**步驟**
1. #4 型錄加明確欄位標示有無自然冷卻盤管，程式只讀欄位。STULZ WSF 系列與三菱 i-FR2-FC 要先查型錄，不可猜。改完執行 `node device_catalog/build_builtin.js`。
2. #9、#12 修正。
3. #5、#7 依決定實作。
4. 每項分別量測對 PUE 的影響，再存 `baseline_after_V13_2.json`。

## 4. 已知簡化（未列入修正）
- 配電損耗只乘 IT 負載。⚠ 推測：以損耗 4.5%、冷卻約占 IT 9% 估算，PUE 約低估 0.004。
- 同時使用係數只用在選型，逐時模擬仍為 100% 負載。

## 5. 驗證指令（在 `repo_hvac` 根目錄執行，才讀得到 `public/天氣資料` 的真實氣象）
```
node tools/pue_regression/run.js --compare tools/pue_regression/baseline_after_V13_1.json
node --max-old-space-size=8192 tools/pue_regression/unit_checks.js
node tools/pue_regression/project_check.js "<專案.json>"
```
