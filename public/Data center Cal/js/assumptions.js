/**
 * [v3-T1] 全站工程假設登錄表 —— 唯一真相源，禁止在他處硬編碼。
 * 被問「憑什麼」時，答案就在這裡：每個假設都附 label + 出處(ref)。
 *
 * 使用方式：
 *   - index.html 內的 UI 函式（有全域 st 可用）：A('key')
 *   - js/engines.js、js/plantModel.js 等計算函式（state 以參數傳入，
 *     Node 測試環境無全域 st）：A('key', state)  —— 明確傳入 state 較安全，
 *     見附錄 A「engines.js 內若無法存取 st，以參數傳入」。
 *   - st.assumptions_override[key] 存在時覆寫預設值，隨專案存檔一併保存，
 *     團隊成員載入同一個專案檔即套用相同假設。
 */
const ASSUMPTIONS = {
  tower_approach_c: {
    val: 5.0, unit: '°C',
    label: '冷卻水塔 approach（出水溫 − 外氣濕球）',
    label_en: 'Cooling tower approach (leaving water − ambient WB)',
    ref: '使用者指定設計值（2026-11-16）：對外氣 approach 5 °C',
    ref_en: "User-specified design value (2026-11-16): approach to ambient 5 °C"
  },
  ct_cycles: {
    val: 5, unit: '-',
    label: '冷卻水濃縮倍數',
    label_en: 'Cooling water cycles of concentration',
    ref: 'ASHRAE 手冊；影響排放水量'
  },
  pump_eta_default: {
    val: 0.75, unit: '-',
    label: '泵效率預設',
    label_en: 'Default pump efficiency',
    ref: 'HI 標準中型端吸泵'
  },
  motor_eta_default: {
    val: 0.92, unit: '-',
    label: '馬達效率預設',
    label_en: 'Default motor efficiency',
    ref: 'IE3'
  },
  cdu_pump_head_default_m: {
    val: 28, unit: 'm',
    label: 'CDU 一次側泵浦預設揚程',
    label_en: 'Default CDU primary loop pump head',
    ref: '概估值，正式設計需依管路壓損計算（可用本站「HydroFlow Studio」工具）'
  },
  fw_pump_head_default_m: {
    val: 22, unit: 'm',
    label: 'Fanwall 二次側泵浦預設揚程',
    label_en: 'Default Fanwall secondary loop pump head',
    ref: '概估值，正式設計需依管路壓損計算（可用本站「HydroFlow Studio」工具）'
  },
  tower_heat_rejection_factor: {
    val: 1.2, unit: '-',
    label: '冷卻塔排熱裕度係數（含壓縮機輸入功或換熱裕度）',
    label_en: 'Cooling tower heat rejection factor (compressor work & margin)',
    ref: 'ASHRAE 典型冰機排熱 = 冷凍噸 × 1.2'
  },
  district_chw_cop: {
    val: 5.0, unit: '-',
    label: '區域冷水／外來冰水等效 COP',
    label_en: 'District chilled water equivalent COP',
    ref: 'ASHRAE 90.1 / 園區集中冷站合約典型 4.5–5.5'
  },
  ct_evap_m3h_per_kw: {
    val: 0.00124, unit: 'm³/(h·kW)',
    label: '濕式冷卻塔蒸發耗水係數（每 kW 排熱）',
    label_en: 'Evaporative cooling tower water consumption rate (per kW heat rejected)',
    ref: '蒸發量 = Q × 潛熱比 / h_fg；h_fg≈2430 kJ/kg、潛熱比≈0.84 → 0.00124 m³/h/kW'
  },
  min_cewt_c: {
    val: 16.0, unit: '°C',
    label: '冰機冷凝器最低進水溫下限（condenser water relief 下限，避免冬季 COP 失真偏高）',
    label_en: 'Minimum chiller entering condenser water temperature (condenser water relief floor)',
    ref: 'AHRI 550/590；典型離心/螺旋式冰機油壓與潤滑限制常見下限 15–18°C'
  },
  cdu_derate_pct_per_c: {
    val: 0.0, unit: '%/°C',
    label: 'CDU 容量隨一次側供水溫每升高 1°C 的線性降額率（預設 0 = 以型錄標稱容量 100% 選型）',
    label_en: 'CDU linear derating rate per 1°C rise in primary supply temperature (default 0 = size at 100% nominal capacity)',
    ref: 'R8：CDU 容量取決於 approach（TCS 供水 − FWS 供水）與流量，非 FWS 絕對溫度；型錄標稱容量已對應設計 approach，故預設不降額。需要時可於專案假設覆寫（舊值 2.0）',
    ref_en: "R8: CDU capacity depends on approach (TCS supply − FWS supply) and flow, not on absolute FWS temperature; catalog ratings already match the design approach, so no derate by default. Can be overridden per project (previous value 2.0)"
  },
  cdu_nominal_fws_design_c: {
    val: 30.0, unit: '°C',
    label: 'CDU 型錄標稱容量對應的一次側（FWS）設計供水溫',
    label_en: 'CDU catalog nominal capacity rating primary (FWS) supply temperature',
    ref: '本系統 CDU 型錄建置慣例（_cduEntry），非廠商公告基準溫'
  },
  ct_rerate_pct_per_c_above_std: {
    val: 2.5, unit: '%/°C',
    label: '冷卻水塔容量隨設計濕球溫超過 CTI 標準額定濕球每升高 1°C 的降額率',
    label_en: 'Cooling tower derating rate per 1°C design WB above CTI standard',
    ref: 'CTI ATC-105 標準額定條件下型錄值，實際設計 WB 偏高時容量下降，概估值'
  },
  ct_standard_rating_wb_c: {
    val: 25.6, unit: '°C',
    label: '冷卻水塔型錄額定容量對應的濕球溫（78°F）；已核對型號改用本機額定濕球',
    label_en: 'Cooling tower catalogue rating wet bulb (78°F); verified models use their own rated WB',
    ref: '⚠ 待確認：冷卻水塔型錄常見額定點 95/85/78°F（原寫 CTI ATC-105，該標準是驗收測試規範；性能認證為 CTI STD-201）',
    ref_en: "⚠ To be confirmed: common cooling tower catalog rating point 95/85/78°F (previously cited CTI ATC-105, which is an acceptance test code; performance certification is CTI STD-201)"
  },
  // V11 Phase 3：已核對型號（型錄選型報告，各有額定工況）與專案設計工況的比對容許差。
  //   超出者不參與自動選型，選單標「工況不符」，仍可手動選。屬工程判斷值，非標準條文。
  verified_rating_temp_tol_k: {
    val: 3.0, unit: 'K',
    label: '已核對型號額定水溫與專案設計水溫的容許差（出水溫／冰水供水溫）',
    label_en: 'Allowed difference between a verified model\'s rated water temperature and the design value',
    ref: '⚠ 工程判斷值（AI 擬定、使用者授權，2026-11-12）：型錄容量隨水溫變化，差距超過約 3 K 時額定容量不宜直接套用',
    ref_en: "⚠ Engineering judgement (drafted by AI, authorised by user, 2026-11-12): catalog capacity varies with water temperature; beyond about 3 K the rated capacity should not be applied directly"
  },
  verified_rating_ambient_tol_k: {
    val: 2.0, unit: 'K',
    label: '已核對型號額定外氣（DB/WB）可低於案場設計外氣的容許差',
    label_en: 'Allowed amount a verified model\'s rated ambient (DB/WB) may be below the site design value',
    ref: '⚠ 工程判斷值（AI 擬定、使用者授權，2026-11-12）：額定外氣低於設計外氣時，設計日實際容量低於型錄值',
    ref_en: "⚠ Engineering judgement (drafted by AI, authorised by user, 2026-11-12): when the rated ambient is below the design ambient, actual design-day capacity is lower than catalog"
  },
  // V12 E1／E2：流體性質與管徑準則
  water_cp_kj_kgk: {
    val: 4.186, unit: 'kJ/(kg·K)',
    label: '水的比熱（泵流量計算）',
    label_en: 'Specific heat of water (pump flow)',
    ref: '使用者工程基準 domain-standards.md：水 cp ≈ 4.18 kJ/kg·K（約 20 °C），冰水溫度區間誤差 < 0.5%',
    ref_en: "Project engineering basis: water cp ≈ 4.18 kJ/kg·K (about 20 °C); error < 0.5% in the chilled water range"
  },
  water_density_kg_m3: {
    val: 998, unit: 'kg/m³',
    label: '水的密度（質量流量換算體積流量）',
    label_en: 'Density of water (mass to volume flow)',
    ref: '使用者工程基準 domain-standards.md：水 ρ ≈ 998 kg/m³（約 20 °C）',
    ref_en: "Project engineering basis: water ρ ≈ 998 kg/m³ (about 20 °C)"
  },
  water_kin_viscosity_m2s: {
    val: 1.0e-6, unit: 'm²/s',
    label: '水的運動黏度（管路摩擦損失，取 20 °C 值偏保守）',
    label_en: 'Kinematic viscosity of water (pipe friction; 20 °C value, conservative)',
    ref: '水在 20 °C 的物性值約 1.0×10⁻⁶ m²/s；溫水黏度較低，摩擦損失會略小',
    ref_en: "Water at 20 °C is about 1.0×10⁻⁶ m²/s; warmer water is less viscous, so friction loss is slightly lower"
  },
  pipe_friction_max_pa_m: {
    val: 400, unit: 'Pa/m',
    label: '主管選徑的摩擦損失上限（Darcy-Weisbach，摩擦係數用 Swamee-Jain）',
    label_en: 'Maximum pipe friction loss for main sizing (Darcy-Weisbach, Swamee-Jain friction factor)',
    ref: 'ASHRAE Handbook—Fundamentals 管路設計章節：一般取 100–400 Pa/m（使用者工程基準 domain-standards.md；使用者 2026-11-16 指定採 ASHRAE）',
    ref_en: "ASHRAE Handbook—Fundamentals, pipe design chapter: typically 100–400 Pa/m (ASHRAE basis specified by user, 2026-11-16)"
  },
  pipe_velocity_max_mps: {
    val: 3.0, unit: 'm/s',
    label: '主管選徑的流速上限（與摩擦損失上限同時檢核；大管徑在 400 Pa/m 時流速可達 4–5 m/s）',
    label_en: 'Maximum main pipe velocity (checked together with the friction limit; large pipes reach 4–5 m/s at 400 Pa/m)',
    ref: '⚠ 待確認：常見冰水主管設計上限（沖蝕／噪音考量）；ASHRAE Handbook—Fundamentals 依年運轉時數的沖蝕流速表未取得原文核對',
    ref_en: "⚠ To be confirmed: common design limit for chilled water mains (erosion / noise); the ASHRAE Handbook—Fundamentals erosion velocity table by annual operating hours has not been checked against the original"
  },
  pipe_roughness_mm: {
    val: 0.046, unit: 'mm',
    label: '管壁絕對粗糙度（商用鋼管）',
    label_en: 'Pipe absolute roughness (commercial steel)',
    ref: '⚠ 待確認：商用鋼管常用值（Moody 圖），應依案場管材規範',
    ref_en: "⚠ To be confirmed: common value for commercial steel pipe (Moody chart); follow the project pipe specification"
  },
  design_wb_fallback_c: {
    val: 28.0, unit: '°C',
    label: '無氣象逐時資料可查時的設計濕球溫度後備值（設備選型降額用）',
    label_en: 'Fallback design wet bulb temperature when hourly weather data unavailable',
    ref: '台灣主要城市夏季 p99 濕球溫度概估區間 27–29°C'
  },
  design_extreme_return_years: {
    val: 20, unit: 'years',
    label: 'ASHRAE 極端年最高乾球回歸期',
    label_en: 'ASHRAE extreme maximum dry bulb return period',
    ref: 'ASHRAE HOF Ch.14 極端年 n 年回歸期；關鍵設施常用 n=20'
  },
  design_extreme_fallback_margin_c: {
    val: 2.0, unit: '°C',
    label: '無 ASHRAE 極值時之 TMY 最高溫安全餘裕',
    label_en: 'TMY peak DB safety margin when ASHRAE extreme values unavailable',
    ref: '保守推估裕度'
  },
  design_extreme_tmy_gap_warn_c: {
    val: 5.0, unit: '°C',
    label: 'ASHRAE 極值與 TMY 最高溫差距警示門檻',
    label_en: 'Warning threshold for gap between ASHRAE extreme and TMY max DB',
    ref: '差距過大提示核對測站品質'
  },
  freeze_risk_db_c: {
    val: 4.0, unit: '°C',
    label: '外氣結霜/結冰風險門檻',
    label_en: 'Outdoor freeze/frost risk threshold',
    ref: '乾冷器盤管靜止水在夜間輻射冷卻下可能於外氣 0～3°C 結冰，取 4°C 安全餘裕'
  },

  // ── 絕熱冷卻塔常數 (P1-4 / P4-4) ─────────────────────────────────────────
  adiabatic_coil_air_dt_k: {
    val: 10.0, unit: 'K',
    label: '乾冷器／絕熱塔盤管空氣側溫升（風扇轉速計算用）',
    label_en: 'Dry / adiabatic cooler coil air-side temperature rise (fan speed model)',
    ref: '乾冷器／絕熱盤管空氣側溫升典型 8–12 K'
  },

  // ── NVIDIA DSX 設施設計指引基準常數 ────────────────────────────────────
  nvidia_dsx_t_chip_s45: {
    val: 45.0, unit: '°C',
    label: 'NVIDIA Vera Rubin (S45) 晶片進水溫度上限',
    label_en: 'NVIDIA Vera Rubin (S45) maximum chip supply temperature',
    ref: 'NVIDIA DSX Facilities Guide v2.0 p.62'
  },
  nvidia_dsx_t_chip_w32: {
    val: 32.0, unit: '°C',
    label: 'NVIDIA Blackwell (W32) 晶片進水溫度上限',
    label_en: 'NVIDIA Blackwell (W32) maximum chip supply temperature',
    ref: 'NVIDIA DSX Facilities Guide v2.0'
  },
  nvidia_dsx_cdu_atd: {
    val: 4.0, unit: '°C',
    label: 'NVIDIA DSX CDU 逼近溫差 (ATD)',
    label_en: 'NVIDIA DSX CDU approach temperature difference (ATD)',
    ref: 'NVIDIA DSX BOD Rev5 Section 6.4.4'
  },
  nvidia_dsx_dry_cooler_approach: {
    val: 5.0, unit: '°C',
    label: 'NVIDIA DSX Raised-bed 乾冷器逼近溫差',
    label_en: 'NVIDIA DSX raised-bed dry cooler approach',
    ref: 'NVIDIA DSX BOD Rev5 Section 6.3.2'
  },
  nvidia_dsx_flow_lpm_per_kw: {
    val: 1.5, unit: 'LPM/kW',
    label: 'NVIDIA DSX TCS PG25 標準冷卻液流量基準',
    label_en: 'NVIDIA DSX TCS PG25 standard coolant flow rate basis',
    ref: 'NVIDIA DSX Facilities Guide v2.0 p.62'
  },
  nvidia_dsx_crah_cfm_per_kw: {
    val: 150.0, unit: 'CFM/kW',
    label: 'NVIDIA DSX HAC 空側 CRAH 標準風量基準',
    label_en: 'NVIDIA DSX HAC air-side CRAH standard airflow basis',
    ref: 'NVIDIA DSX Facilities Guide v2.0 p.62'
  },
  nvidia_dsx_tes_ride_through_min: {
    val: 7.0, unit: 'min',
    label: 'NVIDIA DSX 儲冷槽 (TES) 故障過渡維持時間',
    label_en: 'NVIDIA DSX Thermal Energy Storage (TES) ride-through duration',
    ref: 'NVIDIA DSX BOD Rev5 Section 6.9.2'
  },
  nvidia_dsx_ht_supply_c: {
    val: 37.0, unit: '°C',
    label: 'NVIDIA DSX HTFW 高溫一次側供水基準',
    label_en: 'NVIDIA DSX HTFW high-temperature primary supply temperature basis',
    ref: 'NVIDIA DSX BOD Rev5 Section 6.9.2 (98.6°F)'
  },
  nvidia_dsx_ht_return_c: {
    val: 47.0, unit: '°C',
    label: 'NVIDIA DSX HTFW 高溫一次側回水基準',
    label_en: 'NVIDIA DSX HTFW high-temperature primary return temperature basis',
    ref: 'NVIDIA DSX BOD Rev5 Section 6.9.2 (116.6°F)'
  },
  nvidia_dsx_mt_supply_c: {
    val: 22.0, unit: '°C',
    label: 'NVIDIA DSX MTFW 中溫一次側供水基準',
    label_en: 'NVIDIA DSX MTFW medium-temperature primary supply temperature basis',
    ref: 'NVIDIA DSX BOD Rev5 Section 6.9.2 (71.6°F)'
  },
  nvidia_dsx_mode1_db_max_c: {
    val: 34.8, unit: '°C',
    label: 'NVIDIA DSX Full Free Cooling 乾球上限',
    label_en: 'NVIDIA DSX Full Free Cooling maximum dry bulb temperature',
    ref: 'NVIDIA DSX Facilities Guide v2.0 p.42'
  },
  nvidia_dsx_mode2_db_max_c: {
    val: 40.5, unit: '°C',
    label: 'NVIDIA DSX Trim Cooling 乾球上限',
    label_en: 'NVIDIA DSX Trim Cooling maximum dry bulb temperature',
    ref: 'NVIDIA DSX Facilities Guide v2.0 p.42'
  },
  trim_chw_dt_default_c: {
    val: 5.0, unit: '°C',
    label: 'Trim 冰機蒸發器設計溫差 (ΔT)',
    label_en: 'Trim chiller evaporator design temperature difference (ΔT)',
    ref: 'AHRI 550/590 標準工況 5°C (44-54°F)'
  },

  // ── 冰機揚程與外推保護常數 (P0-4) ──────────────────────────────────────
  chiller_evap_approach_k: {
    val: 2.0, unit: 'K',
    label: '冰機蒸發溫度 = 冰水出水溫 − 此值',
    label_en: 'Chiller evaporating temperature = leaving chilled water temp − this offset',
    ref: '殼管/板式蒸發器典型 1.5–3 K'
  },
  chiller_cond_offset_water_k: {
    val: 12.0, unit: 'K',
    label: '水冷冰機冷凝溫度 = 冷卻水進水溫 + 此值（冷卻水溫升 10 K + 冷凝器 approach 2 K）',
    label_en: 'Water-cooled chiller condensing temp = entering CW temp + this offset (10 K rise + 2 K approach)',
    ref: '冷卻水溫差依 cw_loop_delta_t_c（使用者指定 10 °C）；冷凝器 approach ≈ 2 K（原 AHRI 30→35°C 時為 5+2 = 7）',
    ref_en: "Condenser water ΔT follows cw_loop_delta_t_c (user-specified 10 °C); condenser approach ≈ 2 K (5+2 = 7 at the original AHRI 30→35°C)"
  },
  chiller_cond_offset_air_k: {
    val: 15.0, unit: 'K',
    label: '氣冷冰機冷凝溫度 = 外氣乾球 + 此值',
    label_en: 'Air-cooled chiller condensing temp = ambient DB + this offset',
    ref: '氣冷冷凝器典型 TD 12–17 K'
  },
  chiller_min_lift_k: {
    val: 10.0, unit: 'K',
    label: '壓縮機最小揚程（冷凝−蒸發），低於此值以此值計',
    label_en: 'Minimum compressor lift (condensing − evaporating), floor value',
    ref: '離心/螺旋機油壓差與防喘振限制，磁浮機可低至 5–8 K'
  },
  chiller_lift_factor_max: {
    val: 1.35, unit: '-',
    label: '揚程修正後 COP 最多為設計 COP 的倍數',
    label_en: 'Maximum lift-corrected COP multiplier relative to design COP',
    ref: '受壓縮機吸氣壓力上限 (MOP) 與最小壓比限制，溫水供水最大 COP 增益 1.35x（R6 P0-C2，原 2.0）'
  },
  chiller_carnot_damp_air: {
    val: 0.40, unit: 'ratio',
    label: '氣冷冰機 Carnot 揚程修正阻尼係數（扣除佔總功耗 ~25% 之冷凝風扇與固定損耗）',
    label_en: 'Air-cooled chiller Carnot lift correction damping factor',
    ref: 'AHRI 550/590 氣冷冰機 EER 對外氣溫度敏感度 ~1.8%/°C',
    ref_en: "AHRI 550/590 air-cooled chiller EER sensitivity to ambient temperature ~1.8%/°C"
  },
  chiller_carnot_damp_water: {
    val: 0.65, unit: 'ratio',
    label: '水冷冰機 Carnot 揚程修正阻尼係數（反映壓縮機壓比極限與馬達/變頻固定損耗）',
    label_en: 'Water-cooled chiller Carnot lift correction damping factor',
    ref: 'AHRI 550/590 水冷冰機 EIR-FT 敏感度',
    ref_en: "AHRI 550/590 water-cooled chiller EIR-FT sensitivity"
  },
  chiller_evap_temp_cap_c: {
    val: 20.0, unit: '°C',
    label: '冰機供水溫度增益上限（高於此值不再獲得額外 Carnot 減載增益）',
    label_en: 'Chiller supply water temp cap for Carnot efficiency gain',
    ref: '壓縮機吸氣壓力 / MOP 操作包絡限制'
  },
  chiller_max_cewt_standard_c: {
    val: 45.0, unit: '°C',
    label: '標準氣冷/水冷冰機冷凝進水上限',
    label_en: 'Standard chiller maximum entering condenser water temperature',
    ref: '標準氣冷/水冷冰機冷凝進水上限，型錄通常為 40～45°C'
  },
  chiller_max_cewt_hightemp_c: {
    val: 60.0, unit: '°C',
    label: '高溫型（heat-pump 級）冰機冷凝進水上限',
    label_en: 'High-temperature (heat pump grade) chiller max entering condenser water temp',
    ref: '高溫型（heat-pump 級）冰機冷凝進水上限'
  },
  chiller_cop_max: {
    val: 10.5, unit: '-',
    label: '冰水主機實務運轉 COP 上限（含變頻、油泵與控制輔助損耗）',
    label_en: 'Practical chiller operating COP ceiling (incl. VFD, oil pump & controls)',
    ref: 'AHRI 550/590 高溫磁浮冰機實務上限；防止低揚程部分負載外推產生不合理 COP（V13.1 取代硬編碼 COP_MAX=20）',
    ref_en: "AHRI 550/590 practical upper limit for high-temperature magnetic-bearing chillers; prevents unrealistic COP from low-lift part-load extrapolation (V13.1, replaces hard-coded COP_MAX=20)"
  },
  // Note [R7-0c]: engines_chiller.js fixed 分支在 CHWS 超出曲線範圍（水冷 preset 上限 14 °C，Trim 冰機實際 30 °C）時直接截斷、沒有 Carnot 外推修正，偏保守。

  // ── Fanwall 氣冷系統自然冷卻常數 (P0-7) ───────────────────────────────
  air_chiller_fc_coil_eps: {
    val: 0.51, unit: '-',
    label: '氣冷冰機自然冷卻盤管效能 ε（型錄沒有 100% 自然冷卻外氣溫時使用）',
    label_en: 'Air-cooled chiller free-cooling coil effectiveness (used when the catalog gives no 100% free-cooling ambient)',
    ref: 'STULZ CyberCool Explorer WSF／WSJ 型錄（2025）30/20 °C 工況 42 個機型，100% 自然冷卻外氣溫 7.9–12.9 °C，換算 ε 平均 0.51；⚠ 其他廠牌沿用',
    ref_en: "STULZ CyberCool Explorer WSF/WSJ catalog (2025), 42 models at 30/20 °C, 100% free-cooling ambient 7.9–12.9 °C, mean effectiveness 0.51; ⚠ also applied to other brands"
  },
  air_chiller_fc_coil_air_dt_k: {
    val: 15.5, unit: 'K',
    label: '自然冷卻盤管承擔全部負載時的空氣溫升（混合模式時提高冷凝器進風溫度）',
    label_en: 'Air temperature rise across the free-cooling coil at full load (raises condenser inlet air in mixed mode)',
    ref: '三菱 i-FR2-FC 選型計算書：1,927.5 kW、風量 102.6 m³/s，Q = 1.21 × V × ΔT；盤管在冷凝器上風側（MECH-iF3-FC 規格書）；⚠ 其他廠牌沿用',
    ref_en: "Mitsubishi i-FR2-FC selection: 1,927.5 kW, 102.6 m³/s, Q = 1.21 × V × ΔT; coil sits upstream of the condenser (MECH-iF3-FC specification); ⚠ also applied to other brands"
  },
  air_chiller_fc_fan_kw_per_kw: {
    val: 0.05, unit: 'kW/kW',
    label: '氣冷冰機自然冷卻模式風扇耗電（每 kW 自然冷卻量）',
    label_en: 'Air-cooled chiller free cooling mode fan power ratio (per kW cooling)',
    ref: '沿用原程式 5% 概估，待型錄風扇功率資料取代'
  },
  rdhx_fc_fan_kw_per_kw: {
    val: 0.03, unit: 'kW/kW',
    label: 'RDHX 系統自然冷卻模式排熱風扇耗電',
    label_en: 'RDHX system free cooling mode heat rejection fan power ratio',
    ref: '沿用原程式 3% 概估'
  },
  rdhx_default_room_dp_c: {
    val: 15.0, unit: '°C',
    label: 'RDHX 機房預設露點上限',
    label_en: 'RDHX server room default dew point limit',
    ref: 'ASHRAE TC9.9 A1 建議露點上限'
  },
  rdhx_dewpoint_margin_k: {
    val: 2.0, unit: 'K',
    label: 'RDHX 結露保護安全溫差餘裕',
    label_en: 'RDHX condensation prevention safety temperature margin',
    ref: '露點 + 2K 安全裕度'
  },

  // ── 冰機降級/兜底 COP 基準常數 (P2-6) ────────────────────────────────────
  chiller_fallback_cop_chw_ge20: {
    val: 5.8, unit: '-',
    label: '高溫冰水 (≥20°C) 兜底 COP',
    label_en: 'High-temperature chilled water (≥20°C) fallback COP',
    ref: '典型高溫水冷/氣冷冰機滿載能效'
  },
  chiller_fallback_cop_chw_ge12: {
    val: 4.2, unit: '-',
    label: '標準冰水 (12–20°C) 兜底 COP',
    label_en: 'Standard chilled water (12–20°C) fallback COP',
    ref: 'ASHRAE 90.1 / AHRI 550/590 標準工況典型值'
  },
  chiller_fallback_cop_chw_lt12: {
    val: 3.0, unit: '-',
    label: '低溫冰水 (<12°C) 兜底 COP',
    label_en: 'Low-temperature chilled water (<12°C) fallback COP',
    ref: '低溫供水/高揚程典型保守值'
  },

  // ── [V13.1] 新專案預設設計水溫（使用者指定，2026-12-24；TCS 41/51 → FWS 37/47、CHW 20/30 °C） ──
  design_tcs_supply_c: {
    val: 41.0, unit: '°C',
    label: '預設晶片側（TCS）供水溫度',
    label_en: 'Default chip-side (TCS) supply temperature',
    ref: '使用者指定一般設計值（2026-12-24）；搭配 CDU approach 4 °C → FWS 37/47 °C、外氣門檻 DB ≤ 30.0 °C',
    ref_en: "User-specified design value (2026-12-24); with CDU approach 4 °C → FWS 37/47 °C, free-cooling threshold DB ≤ 30.0 °C"
  },
  design_tcs_return_c: {
    val: 51.0, unit: '°C',
    label: '預設晶片側（TCS）回水溫度',
    label_en: 'Default chip-side (TCS) return temperature',
    ref: '使用者指定一般設計值（2026-12-24）',
    ref_en: "User-specified design value (2026-12-24)"
  },
  design_cdu_approach_c: {
    val: 4.0, unit: '°C',
    label: '預設 CDU 熱交換 approach（FWS 供水 = 晶片供水 − approach）',
    label_en: 'Default CDU heat-exchanger approach (FWS supply = chip supply − approach)',
    ref: '使用者指定一般設計值（2026-11-10）',
    ref_en: "User-specified design value (2026-11-10)"
  },
  design_rej_approach_c: {
    val: 5.0, unit: '°C',
    label: '預設排熱設備 approach（乾冷器／水塔）',
    label_en: 'Default heat-rejection approach (dry cooler / tower)',
    ref: '使用者指定一般設計值（2026-11-10）',
    ref_en: "User-specified design value (2026-11-10)"
  },
  design_phe_approach_c: {
    val: 2.0, unit: '°C',
    label: '預設板式熱交換器 approach（有 PHE 的架構）',
    label_en: 'Default plate heat exchanger approach (architectures with PHE)',
    ref: '使用者指定一般設計值（2026-11-10）',
    ref_en: "User-specified design value (2026-11-10)"
  },
  design_chw_supply_c: {
    val: 20.0, unit: '°C',
    label: '預設氣冷側冰水供水溫度',
    label_en: 'Default air-side chilled water supply temperature',
    ref: '使用者指定一般設計值（2026-12-24）',
    ref_en: "User-specified design value (2026-12-24)"
  },
  design_chw_return_c: {
    val: 30.0, unit: '°C',
    label: '預設氣冷側冰水回水溫度',
    label_en: 'Default air-side chilled water return temperature',
    ref: '使用者指定一般設計值（2026-12-24）',
    ref_en: "User-specified design value (2026-12-24)"
  },

  // ── [Round 6] 全廠電力損耗 (P0-E1) ───────────────────────────────────────
  electrical_loss_default_pct: {
    val: 4.5, unit: '%',
    label: '預設全廠電力轉換與分配損耗率（變壓器 + UPS + PDU；照明等輔助負載另在「固定輔助負載」輸入）',
    label_en: 'Default facility electrical transformation & distribution loss rate',
    ref: 'ISO/IEC 30134-2 / LBNL：MV/LV 變壓器 ~1.0% + 雙轉換 UPS ~2.5% + PDU/線路 ~0.5% + 照明/BMS ~0.5%'
  },

  // ── [Round 6 / V13.1] 室外排熱風扇變頻 (P0-F1 / F4 收斂避免過度折減) ──────
  // V13.2：不再用「每低 1 °C 降幾 %」的手調斜率，改由 HeatRejectionFanEngine 以 ε-NTU 反推維持出水溫所需轉速
  evap_tower_air_capacity_ratio: {
    val: 4.76, unit: 'ratio',
    label: '密閉式水塔 100% 轉速時，空氣側與水側的等效熱容量比（焓差法）',
    label_en: 'Closed-circuit tower air/water equivalent capacity ratio at 100% fan speed (enthalpy basis)',
    ref: '由 BAC FXV3-1426-28D-40 原廠部分負載表 15 點擬合（50→32 °C，WB 18.2–27.3 °C），轉速均方根誤差 0.4 個百分點',
    ref_en: "Fitted to 15 points of the BAC FXV3-1426-28D-40 factory part-load table (50→32 °C, WB 18.2–27.3 °C), RMS fan speed error 0.4 percentage points"
  },
  evap_tower_ua_speed_exp: {
    val: 0.35, unit: '-',
    label: '密閉式水塔熱傳能力 UA 隨風扇轉速變化的指數',
    label_en: 'Closed-circuit tower UA exponent versus fan speed',
    ref: '同上，BAC FXV3-1426-28D-40 原廠部分負載表擬合',
    ref_en: "Same fit: BAC FXV3-1426-28D-40 factory part-load table"
  },
  open_tower_air_capacity_ratio: {
    val: 1.25, unit: 'ratio',
    label: '開式水塔 100% 轉速時，空氣側與水側的等效熱容量比（焓差法）',
    label_en: 'Open tower air/water equivalent capacity ratio at 100% fan speed (enthalpy basis)',
    ref: '擬合 YorkCalc 變風量關聯式（EnergyPlus Engineering Reference）與 Merkel 積分（L/G 1.0、1.2、1.5），轉速均方根誤差 4 個百分點；⚠ 無原廠部分負載表，取得後應校正',
    ref_en: "Fitted to the YorkCalc variable-airflow correlation (EnergyPlus Engineering Reference) and the Merkel integral (L/G 1.0, 1.2, 1.5), RMS fan speed error 4 percentage points; ⚠ no factory part-load table, calibrate when available"
  },
  open_tower_ua_speed_exp: {
    val: 0.60, unit: '-',
    label: '開式水塔熱傳能力隨風扇轉速變化的指數',
    label_en: 'Open tower heat transfer exponent versus fan speed',
    ref: '填料特性 KaV/L ∝ (L/G)^−n，n 平均 0.55–0.65、範圍 0.35–1.1（SPX／Merkel 設計技術通報 TB-R61P13）',
    ref_en: "Fill characteristic KaV/L ∝ (L/G)^−n, average n 0.55–0.65, range 0.35–1.1 (Merkel design technical bulletin TB-R61P13)"
  },
  evap_tower_fan_min_speed: {
    val: 0.33, unit: 'ratio',
    label: '蒸發式水塔風扇最低變頻轉速',
    label_en: 'Evaporative tower fan minimum VFD speed',
    ref: 'BAC FXV3-1426-28D-40 原廠部分負載表最低運轉點 33%',
    ref_en: "Lowest operating point in the BAC FXV3-1426-28D-40 factory part-load table: 33%"
  },
  dry_cooler_ua_speed_exp: {
    val: 0.50, unit: '-',
    label: '乾冷器／絕熱塔盤管熱傳能力 UA 隨風扇轉速變化的指數',
    label_en: 'Dry / adiabatic cooler UA exponent versus fan speed',
    ref: '⚠ 推測：空氣側 h ∝ v^0.65，扣除管內側熱阻後整體約 0.5。以 BAC TRF 台北全年分析驗證（15,087 kW、50→40 °C）：全年風扇耗電誤差 +4%、+17%（偏保守）',
    ref_en: "⚠ Assumed: air-side h ∝ v^0.65, about 0.5 overall after tube-side resistance. Checked against two BAC TRF annual analyses for Taipei (15,087 kW, 50→40 °C): annual fan energy +4% and +17% (conservative)"
  },
  heat_rej_fan_min_speed: {
    val: 0.55, unit: 'ratio',
    label: '乾冷器／絕熱塔風扇最低變頻轉速',
    label_en: 'Dry / adiabatic cooler fan minimum VFD speed',
    ref: '⚠ 維持 V13.1 設定值；無原廠部分負載表佐證，取得後應校正',
    ref_en: "⚠ Kept from V13.1; no factory part-load table to support it, calibrate when available"
  },
  // ── [Round 6] 終端設備運轉中最低轉速 (P0-T1) ────────────────────────────
  cdu_pump_min_speed_active: {
    val: 0.75, unit: 'ratio',
    label: 'CDU 內建變頻泵運轉中最低轉速（維持冷板歧管最低壓差 ΔP 與最小雷諾數）',
    label_en: 'CDU internal pump minimum VFD operating speed floor',
    ref: 'ASHRAE TC9.9 Liquid Cooling Guidelines / NVIDIA 歧管 ΔP 控制'
  },
  crah_fan_min_speed_active: {
    val: 0.70, unit: 'ratio',
    label: 'CRAH/Fanwall EC 風機運轉中最低轉速（維持冷熱通道氣流組織與送風量）',
    label_en: 'CRAH/Fanwall EC fan minimum operating speed floor',
    ref: 'ASHRAE TC9.9 Thermal Guidelines — 通道氣流與 ΔT 封閉控制'
  },

  ct_fan_ref_wb_max_c: {
    val: 28.0, unit: '°C',
    label: '冷卻塔風扇 100% 轉速對應之濕球（優先用當地設計濕球，讀不到時才用此值）',
    label_en: 'Cooling tower fan 100% speed reference wet bulb (fallback; local design WB is used first)',
    ref: '台灣主要城市夏季設計濕球 27–29°C'
  },
  ct_vfd_static_fraction: {
    val: 0.10, unit: 'ratio',
    label: '排熱風扇無型錄資料時之固定功率比例（與 CoolingTowerEngine.calcFanPower 一致）',
    label_en: 'Heat rejection fan static power fraction when catalog data unavailable',
    ref: 'P = P_rated × (0.10 + 0.90 × s³)'
  },

  // ── [Round 6] 水力迴路揚程、冷卻水泵與噴淋水泵 (P1-H1) ───────────────────
  glycol_cp_kj_kgk: {
    val: 3.90, unit: 'kJ/(kg·K)',
    label: '乙二醇水溶液比熱容（室外迴路選「乙二醇」時使用；密度暫以水計 ⚠）',
    label_en: 'Antifreeze solution specific heat capacity (dry cooler & closed tower loop)',
    ref: 'ASHRAE Fundamentals Handbook Chapter 31 — Physical Properties of Secondary Coolants (EG/PG 25-30%)'
  },
  phe_secondary_loop_head_m: {
    val: 16.0, unit: 'm',
    label: '排熱側循環泵揚程：PHE 二次側壓降 + 室外排熱設備（乾冷器 / 絕熱塔 / 閉式塔）盤管 + 室外管路',
    label_en: 'Heat rejection loop pump head: PHE secondary side + outdoor heat rejection coil + outdoor piping',
    ref: 'Alfa Laval / SWEP Brazed & Gasketed PHE Hydraulic Drop (50-70 kPa) + Secondary Loop Piping (90-100 kPa)；R8 起為獨立泵組，不再疊加於 FWS 泵',
    ref_en: "Alfa Laval / SWEP Brazed & Gasketed PHE Hydraulic Drop (50-70 kPa) + Secondary Loop Piping (90-100 kPa); separate pump set since R8, no longer added to the FWS pump"
  },
  phe_primary_side_drop_m: {
    val: 6.0, unit: 'm',
    label: '板式熱交換器 (PHE) 一次側（FWS 側）壓降，計入 FWS 循環泵揚程',
    label_en: 'Plate heat exchanger (PHE) primary (FWS) side pressure drop, added to the FWS pump head',
    ref: 'PHE 設計壓降典型 50–70 kPa（約 5–7 m）',
    ref_en: "Typical PHE design pressure drop 50–70 kPa (about 5–7 m)"
  },
  chw_primary_pump_head_m: {
    val: 15.0, unit: 'm',
    label: '一次冰水泵揚程（冰機蒸發器 + 一次側集管 / 旁通管），一次＋二次泵配置使用；VPF 時疊加於主泵',
    label_en: 'Primary CHW pump head (chiller evaporator + primary header / decoupler); added to the main pump under VPF',
    ref: '冰機蒸發器壓降 50–80 kPa + 機房集管與閥件',
    ref_en: "Chiller evaporator pressure drop 50–80 kPa + plant headers and valves"
  },
  trim_chw_pump_head_m: {
    val: 15.0, unit: 'm',
    label: 'Trim 冰機冰水泵揚程（蒸發器 + 二次板換 + 機房管路）',
    label_en: 'Trim chiller CHW pump head (evaporator + secondary HX + plant piping)',
    ref: '冰機蒸發器 50–80 kPa + 板換 50–70 kPa',
    ref_en: "Chiller evaporator 50–80 kPa + plate heat exchanger 50–70 kPa"
  },
  cw_pump_head_default_m: {
    val: 22.0, unit: 'm',
    label: '水冷式冰水主機之冷卻水迴路 (CW Loop: 冷凝器 + 冷卻塔噴嘴 + 管路) 預設揚程',
    label_en: 'Water-cooled chiller condenser water loop (CW loop) default pump head',
    ref: 'ASHRAE HVAC Systems and Equipment Handbook — Condenser Water Pump Sizing'
  },
  cw_loop_delta_t_c: {
    val: 10.0, unit: '°C',
    label: '水冷式冰機冷卻水迴路設計溫差（泵流量與逐時計算共用；原本兩處分別用 5 與 5.5）',
    label_en: 'Water-cooled chiller condenser water loop design ΔT (shared by pump sizing and hourly model)',
    ref: '使用者指定設計值（2026-11-16）：一次側溫差 10 °C',
    ref_en: "User-specified design value (2026-11-16): primary-side ΔT 10 °C"
  },
  closed_tower_spray_pump_kw_per_kw: {
    val: 0.0055, unit: 'kW/kW_th',
    label: '閉式冷卻水塔 (Closed-Circuit Tower) 盤管外部噴淋水泵單位排熱量功耗比 (~5.5 W/kW)',
    label_en: 'Closed-circuit cooling tower spray pump power ratio (~5.5 W/kW)',
    ref: 'BAC FXV3 / Evapcoeco-ATWB Catalog Spray Pump Motor Spec (e.g. 7.5-11 kW per 1500 kW cell)'
  },
  adiabatic_tower_design_air_dt_k: {
    val: 14.0, unit: 'K',
    label: '絕熱塔設計風量對應的空氣溫升（耗水量計算用）',
    label_en: 'Adiabatic cooler air temperature rise at design airflow (water use model)',
    ref: 'BAC TrilliumSeries TRF 選型報告：15,087 kW、風量 900 與 1,006 m³/s → 14.7 與 13.2 K，取平均',
    ref_en: "BAC TrilliumSeries TRF selections: 15,087 kW at 900 and 1,006 m³/s → 14.7 and 13.2 K, average"
  },
  adiabatic_spray_pump_kw_per_kw: {
    val: 0.0020, unit: 'kW/kW_th',
    label: '絕熱預冷塔 (Adiabatic Cooler) 濕模式增濕循環水泵與水處理電磁閥單位排熱量功耗比 (~2.0 W/kW)',
    label_en: 'Adiabatic cooler humidification spray pump power ratio (~2.0 W/kW)',
    ref: 'BAC TrilliumSeries / Güntner HydroPad Recirculation Pump Spec'
  },
};

// V12 U9：程式版本（畫面標題與計算書封面共用）
if (typeof window !== 'undefined') window.APP_VERSION = 'V13.3';
if (typeof global !== 'undefined') global.APP_VERSION = 'V13.3';

function A(key, state) {
  if (!ASSUMPTIONS[key]) throw new Error('Unknown assumption: ' + key);
  // R8: 全域 st 已不存在，未傳 state 時改讀 AppStore.state，否則專案的 assumptions_override 對引擎無效
  const s = state ?? (typeof st !== 'undefined' ? st
    : ((typeof AppStore !== 'undefined' && AppStore?.state) ? AppStore.state : undefined));
  const override = s?.assumptions_override?.[key];
  // V12 E8：記錄本次計算用到的假設（計算書附錄 A 只列用到的）
  if (A._used) A._used.add(key);
  return override ?? ASSUMPTIONS[key].val;
}

function ALabel(key) {
  const item = ASSUMPTIONS[key];
  if (!item) return '';
  const isEn = (typeof I18N !== 'undefined' && I18N.lang === 'en');
  return (isEn && item.label_en) ? item.label_en : item.label;
}

// Node（projects/verify_engine.js 等）需要 module.exports 才能個別引用；
// 瀏覽器端以 <script> 全域載入，ASSUMPTIONS / A 直接可用，此段不影響瀏覽器行為。
if (typeof window !== 'undefined') {
  window.ASSUMPTIONS = ASSUMPTIONS;
  window.A = A;
  window.ALabel = ALabel;
}
if (typeof global !== 'undefined') {
  global.ASSUMPTIONS = ASSUMPTIONS;
  global.A = A;
  global.ALabel = ALabel;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { ASSUMPTIONS, A, ALabel };
}

// V12 E8：用到的假設集合（AppStore.calculate() 開始時清空）
A._used = new Set();
