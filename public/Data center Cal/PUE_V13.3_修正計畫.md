# PUE V13.3 修正計畫（另一個 AI 審查 V13.2 的結果）

> 日期：2026-12-24
> 基準版本：`21ac8b3`（V13.2），回歸基準 `tools/pue_regression/baseline_after_V13_2.json`
> 狀態：Phase 1 ✅ 完成；Phase 2 ⏸ 等使用者同意後開始
> Phase 1 後的回歸基準：`tools/pue_regression/baseline_after_V13_3_P1.json`
> 尚未 push（push 前要先問使用者）

審查意見已逐項用程式與實測核對，不是照單全收。不採納的項目與理由在 §4。

## 1. 清單

| # | 嚴重度 | 問題 | 位置（`js/` 下） | Phase |
|:-:|:-:|:--|:--|:-:|
| C1 | 高 | 重新整理頁面後，絕熱塔的型錄由 17 筆乾冷器變成 49 筆水塔，開式塔清單混入閉式塔 | `store.js` `refreshDeviceCatalogs` | 1 ✅ |
| C2 | 中 | 型錄匯入腳本沒寫 `has_fc_coil`，重新匯入會遺失自然冷卻盤管判斷 | `device_catalog/tools/import_extracted.js`、`cooling/arch_helpers.js` | 1 ✅ |
| C3 | 低～中 | 冰機容量不足時，沒帶走的熱仍算進排熱風扇與耗水（高估） | `cooling/stage_chain.js` | 1 ✅ |
| C4-1 | 低 | RDHx 選無盤管機型時，拓樸圖仍畫出盤管與三段模式 | `cooling/archs/air_rdhx.js` | 1 ✅ |
| C4-2 | 中 | 切換架構後殘留 `hasPhe`，純乾冷器／絕熱塔少算板熱溫差 | `views/view_cooling.js` | 1 ✅ |
| P3-1 | 高 | 絕熱 Trim 的冰機用 0.4% 設計濕球選型，全年最高濕球的小時容量不足 | `sizing/sizing_engine.js`、`store.js`、`archs/liquid_adiabatic_trim.js` | 1 ✅ |
| P3-2 | 中 | 絕熱塔選用的乾冷器（乾球額定）被套上水塔的濕球降額 0.905～0.978 | `sizing/sizing_engine.js` | 1 ✅ |
| M1 | 中 | 有 WSE 時，冷凝水溫沒讀使用者設定的水塔 approach，只有自然冷卻側有讀 | `archs/liquid_water_chiller.js`、`air_water_cooled_chiller.js`、`stage_chain.js` | 1 ✅ |
| M2 | 低 | 絕熱塔負載為 0 時仍計風扇耗電 | `stages/stage_adiabatic.js` | 1 ✅ |
| M3 | 低 | 英文 Excel 的假設出處殘留破碎文字；Excel 驗證檢核沒有共用機房分攤 | `assumptions.js`、`excel_export.js` | 1 ✅ |
| P1 | 高 | 開式塔的風扇模型套用閉式塔（BAC FXV3）參數；參考濕球固定 28 °C | `engines_cooling_tower.js`、`stages/stage_evap_tower.js` | 2 |
| P2 | 高 | 絕熱塔一開始噴水，風扇轉速就由 100% 掉到 70%，且全額噴水 | `stages/stage_adiabatic.js` | 2 |
| P4 | 高 | 自然冷卻盤管 approach 固定 4 K，型錄推得約 9～17 K，高估自然冷卻時數 | `assumptions.js`、`archs/air_*` | 2 |

## 2. Phase 1（已完成）

**做法**
- **C1**：類別與篩選改讀架構定義。舊專案已選的水塔型號保留在清單內，載入結果不變。
- **C2**：匯入腳本同時輸出 `has_fc_coil`；判斷函式相容舊欄位 `has_free_cooling_coil`。
- **C3**：排熱量改為「自然冷卻帶走＋冰機實際帶走＋壓縮機功」。
- **C4-2**：四個切換入口共用 `CoolingArchHelpers.switchArch`。重點同一個架構不會改掉使用者設定。
- **P3-1**：尖峰條件改為「極端乾球＋全年最高濕球」。兩者不一定同時發生，偏保守。
- **P3-2**：只有乾冷器型錄的機型取消濕球降額；舊專案選的水塔型號照舊降額。
- **M1**：液冷未啟用 WSE 時畫面沒有 approach 欄位，仍用假設值，避免讀到切換架構前的殘留值。

**驗證**
- 單元測試：351 passed、0 failed（新增 8 項）。
- 回歸 140 組：117 組零差異；其餘 23 組都是絕熱塔，PUE 或 pPUE 最多降 0.001（P3-2 取消誤套的降額，設備負載率較低）。
- 專案檔 5 份（泰國 3 案、高雄 20260902、高雄 20261207）：全部與修正前一致。
  - `projects.md` 指定的「高雄 20261106」已不在桌面，改用下載資料夾的 20261207。
- 絕熱 Trim 大案（高雄氣象、FWS 37/47 °C）：

| 專案規模 | 缺口 前 → 後 | 熱平衡 前 → 後 | Trim 冰機需求 前 → 後 | PUE 前 → 後 |
|:--|:--|:--|:--|:--|
| IT 43.6 MW | 6 h（最大 400 kW）→ **0 h** | 不平衡 → 平衡 | 50 → 4,305 kW | 1.149 → 1.148 |
| IT 57.2 MW | 2 h（最大 54 kW）→ **0 h** | 平衡 → 平衡 | 50 → 5,680 kW | 1.167 → 1.167 |

**給接手的人**
- `unit_checks.js` 需要約 5.3 GB 記憶體（V13.2 就如此），直接執行可能記憶體不足。請用：
  `node --max-old-space-size=7000 tools/pue_regression/unit_checks.js`

## 3. Phase 2（待同意；會改變 PUE，預期多半上升）

| # | 做法 | 需要的依據 |
|:-:|:--|:--|
| P1 | 開式塔獨立一組風扇參數；參考濕球改用當地設計濕球 | 開式塔原廠部分負載表或文獻。審查建議的 1.5／0.60 **沒有出處，不直接採用**（以它試算，高雄 PUE +0.003） |
| P2 | 先把風扇開到滿速，再依需要的降溫量噴水 | BAC TrilliumSeries 或 Güntner 的控制說明 |
| P4 | 盤管改用 ε-NTU，由型錄 100% 自然冷卻點反推 | 已核對型錄：STULZ WSF 10.2 °C、三菱 i-FR2-FC 19.5 °C |

- 查不到依據就停下來問使用者，不自行填值。
- 冷凝排熱在低濕球時風扇維持高轉速（實測濕球 4 °C 以上 100%、0 °C 94%、−5 °C 68%），是「固定 approach」控制的結果。最佳化控制屬設計選擇，本版不改。

## 4. 不採納的審查意見

| 意見 | 理由 |
|:--|:--|
| 冷卻水溫差 10 K 應改 | 使用者 2026-11-16 指定值 |
| Trim Mode 2/3 乾冷器風扇應滿速，不應乘設備負載率 | 設備選大時，較低轉速即可維持設計 approach；模型的出水溫也用同一個 approach，前後一致 |
| WSE 全機械模式要扣掉板熱 6 m 壓損 | 取決於有沒有設旁通，沒有設計依據；現況偏保守，影響小於 0.001 |
| Vertiv CoolLoop 應有自然冷卻盤管 | 2025 原廠彩頁未見自然冷卻或盤管說明，維持「無」 |

## 5. 另外待使用者決定

- V13.2 #7：未核對舊型錄的自動選型規則。
- 何時 push（目前本機領先遠端）。
