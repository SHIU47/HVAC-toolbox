// ── 工程假設集中管理 (Engineering Assumptions) ─────────────────────────
// 所有檢核用的預設值與門檻集中在這裡，每項附 label 與出處。
// 標「⚠ 待確認」的數值是沿用舊程式裡沒有出處的值，請依案場文件、
// 廠商 BOD 或規範修正後，把 source 改成實際依據。
// 本程式不做 PUE / 能耗計算（交由「PUE計算」專案），這裡也不放耗電相關假設。

const ASSUMPTIONS = {
  // ── IT 負載 ─────────────────────────────
  rackDefaultKw:    { value: 10, unit: 'kW', label: '機架未填功率時的預設值', source: '⚠ 待確認（沿用舊程式預設）' },
  netrackDefaultKw: { value: 3,  unit: 'kW', label: '網路機櫃未填功率時的預設值', source: '⚠ 待確認（沿用舊版熱場模擬值）' },

  // 液冷機櫃仍有部分熱量（風扇、電源、網通）散到機房空氣。
  // 每台機櫃可在屬性面板改「液冷比例 %」；這裡是依冷卻方式帶入的預設值。
  liquidPctDefault: {
    value: { air: 0, liquid: 87, hybrid: 70 }, unit: '%',
    label: '液冷比例預設值（其餘散到空氣）',
    source: 'liquid 87%：HPE GB200 NVL72 QuickSpecs 熱負載拆分 115 kW 液冷 / 17 kW 空冷（132 kW），'
      + '經網路搜尋摘要取得、原文未逐字核對，案場請以 NVIDIA BOD 或機櫃廠商資料為準；'
      + 'hybrid 70%：⚠ 待確認（沿用舊版指標計算，無出處）',
  },

  // ── 二次側（TCS）水力 ─────────────────────
  // 比熱 cp [kJ/kg·K]、密度 rho [kg/m³]
  coolantProps: {
    value: {
      water: { cp: 4.182, rho: 998 },
      pg25:  { cp: 3.74,  rho: 1038 },
      pg30:  { cp: 3.66,  rho: 1044 },
    },
    label: '冷卻液物性',
    source: 'water：約 20 °C 標準值；PG25/PG30：⚠ 待確認（沿用舊程式）。2026-11 查詢未找到 25% 濃度、45–55 °C 的公開權威表；'
      + 'PG 水溶液比熱隨溫度上升而增加，若本值取自低溫，流量會略偏大（偏保守，⚠ 推測）。'
      + '請依 ASHRAE Handbook—Fundamentals 二元醇章節或冷卻液廠商（如 DOWFROST LC 25）技術資料，在實際供回水溫度下查表',
  },
  pipeVelocityMax:  { value: 1.5, unit: 'm/s', label: '主幹管建議流速上限（反推管徑用）', source: '⚠ 待確認（沿用舊程式；應依案場規範）' },
  cduDefaultKw:     { value: 800, unit: 'kW', label: 'CDU 未填容量時的預設值', source: '⚠ 待確認（沿用 objects.js 預設）' },

  // ── 容量檢核門檻 ─────────────────────────
  capacityWarnPct:      { value: 90,   unit: '%', label: '容量負載率警告門檻', source: '⚠ 待確認（沿用舊程式）' },
  heatRejectionMargin:  { value: 1.05, unit: '×', label: '一次側排熱容量 / IT 熱負載 最低倍數', source: '⚠ 待確認（沿用舊程式 5% 裕度）' },
  upsPowerFactor:       { value: 0.9,  unit: '',  label: 'UPS kVA → kW 功率因數', source: '⚠ 待確認（沿用舊程式；依 UPS 型錄輸出 PF）' },

  // ── 佈局淨距（validation.js）──────────────
  doorClearanceMm:       { value: 1500, unit: 'mm', label: '門前逃生/搬運淨空', source: '⚠ 待確認（應依消防/建築法規與案場規範）' },
  coldAisleMinMm:        { value: 1200, unit: 'mm', label: '冷通道最小寬度', source: '⚠ 待確認（建議對照 TIA-942 / 案場規範）' },
  hotAisleMinMm:         { value: 900,  unit: 'mm', label: '熱通道最小寬度', source: '⚠ 待確認（建議對照 TIA-942 / 案場規範）' },
  rackFacingMinMm:       { value: 1200, unit: 'mm', label: '機櫃面對面最小間距', source: '⚠ 待確認（建議對照 TIA-942 / 案場規範）' },
  rackFrontClearanceMm:  { value: 1200, unit: 'mm', label: '機櫃正面維運淨空', source: '⚠ 待確認（建議對照 TIA-942 / 機櫃廠商）' },
  sectionHeadroomMinMm:  { value: 450,  unit: 'mm', label: '剖面：設備頂到天花板最小淨空',
    source: '⚠ 待確認（沿用舊程式 450 mm；舊程式標 TIA-942 但未核對，數值接近 NFPA 13 撒水頭下方 18 in ≈ 457 mm，案場請依消防與機電規範）' },

  // ── 管線／橋架／母線預設高程（V1.7 D3）──────────────
  pipeElevChwsRatio:  { value: 0.85, unit: '×房高', label: 'CHWS／CDWS 預設中心高程比例', source: '⚠ 待確認（沿用舊程式房間淨高 × 0.85）' },
  pipeElevOtherRatio: { value: 0.78, unit: '×房高', label: 'CHWR／CDWR／其他管線預設中心高程比例', source: '⚠ 待確認（沿用舊程式房間淨高 × 0.78）' },
  trayElevMm:         { value: 2600, unit: 'mm',    label: 'Cable Tray 預設底面高程', source: '⚠ 待確認（沿用舊程式預設 2600 mm）' },
  buswayElevMm:       { value: 2800, unit: 'mm',    label: 'Busway 預設底面高程', source: '⚠ 待確認（沿用舊程式預設 2800 mm）' },
  ductElevMm:         { value: 2700, unit: 'mm',    label: '風管預設底面高程', source: '⚠ 待確認（暫取 2700 mm）' },
  mepPairSpacingMm:   { value: 400,  unit: 'mm',    label: '成對管線／母線預設中心間距', source: '⚠ 待確認（暫取 400 mm，請依管徑保溫與支架規範於選項列調整）' },
  rackRowMepOffsetMm: { value: 600,  unit: 'mm',    label: '沿機櫃排佈設預設垂直偏移距離', source: '⚠ 待確認（暫取 600 mm，對話框可依案場調整）' },
  rackRowMepOverhangMm: { value: 500, unit: 'mm',   label: '沿機櫃排佈設兩端預設延伸長度', source: '⚠ 待確認（暫取 500 mm，對話框可依案場調整）' },
  mepOffsetClearanceMm: { value: 200, unit: 'mm',   label: '管線交叉避讓預設淨距', source: '⚠ 待確認（暫取 200 mm，對話框可由使用者輸入）' },
  mepOffsetSlopeRunMm:  { value: 300, unit: 'mm',   label: '管線避讓兩側展開距離', source: '⚠ 待確認（暫取 300 mm，對話框可由使用者輸入）' },
};

// 取值捷徑：assume('rackDefaultKw') → 10
function assume(key) {
  const a = ASSUMPTIONS[key];
  if (!a) throw new Error(`未定義的工程假設：${key}`);
  return a.value;
}

// ── 機櫃熱量分配（metrics / render3d / ailayout 共用，確保三處一致）──
const IT_RACK_TYPES = ['rack', 'netrack'];

function rackKw(r) {
  if (typeof r.kw === 'number' && r.kw >= 0) return r.kw;
  return r.type === 'netrack' ? assume('netrackDefaultKw') : assume('rackDefaultKw');
}

// 液冷比例 0~1。氣冷（含網路機櫃）一律 0；液冷/混合讀機櫃的 liquidPct，
// 沒填則依冷卻方式帶預設值。
function rackLiquidFraction(r) {
  const cooling = r.type === 'netrack' ? 'air' : (r.cooling || 'air');
  if (cooling === 'air') return 0;
  const pct = (typeof r.liquidPct === 'number' && r.liquidPct >= 0 && r.liquidPct <= 100)
    ? r.liquidPct
    : (assume('liquidPctDefault')[cooling] ?? 0);
  return pct / 100;
}

// 依冷卻方式取液冷比例預設值（%）
function defaultLiquidPct(cooling) {
  return assume('liquidPctDefault')[cooling || 'air'] ?? 0;
}

function rackLiquidKw(r) { return rackKw(r) * rackLiquidFraction(r); }
function rackAirKw(r)    { return rackKw(r) * (1 - rackLiquidFraction(r)); }
