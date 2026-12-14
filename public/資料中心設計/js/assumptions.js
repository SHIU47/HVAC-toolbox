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

// ── 檢核準則範本（V1.9g）────────────────────────────────────────────
// 下列判斷門檻可由專案的 extensions.layoutCriteria 覆寫：
//   取值順序：使用者覆蓋 → 範本值 → 內建值（上表）。
// 專案準則由 provider 即時提供（layout2d 註冊 () => state.extensions.layoutCriteria），
// 這裡不存副本，切換專案或 Undo 都不會過期。
const LAYOUT_CRITERIA_KEYS = [
  'doorClearanceMm', 'coldAisleMinMm', 'hotAisleMinMm', 'rackFacingMinMm', 'rackFrontClearanceMm',
  'sectionHeadroomMinMm', 'capacityWarnPct', 'heatRejectionMargin', 'upsPowerFactor',
];
const LAYOUT_CRITERIA_PRESET_SCHEMA = 'aidc-layout-criteria-preset';
const GENERIC_LAYOUT_PRESET = {
  schema: LAYOUT_CRITERIA_PRESET_SCHEMA, version: 1, name: '通用（無數值）', confidential: false,
  note: '內建空白範本：不提供數值，全部沿用內建值（標 ⚠ 待確認）。請載入案場範本 JSON 或手動覆蓋。',
  values: {}, notSpecified: [],
};
let _layoutCriteriaProvider = null;
function setLayoutCriteriaProvider(fn) { _layoutCriteriaProvider = typeof fn === 'function' ? fn : null; }

function _validNum(v) { return typeof v === 'number' && isFinite(v) && v > 0; }

// 範本 JSON 檢查（字串或物件）；不合格丟出錯誤
function parseLayoutPreset(json) {
  const p = typeof json === 'string' ? JSON.parse(json) : json;
  if (!p || p.schema !== LAYOUT_CRITERIA_PRESET_SCHEMA || typeof p.values !== 'object' || !p.values) {
    throw new Error(`無效的檢核準則範本 JSON（缺少 schema: ${LAYOUT_CRITERIA_PRESET_SCHEMA} 或 values）`);
  }
  const values = {};
  Object.entries(p.values).forEach(([k, v]) => {
    if (!LAYOUT_CRITERIA_KEYS.includes(k) || !v || !_validNum(Number(v.value))) return;
    values[k] = { value: Number(v.value), src: String(v.src || p.name || '範本') };
  });
  return {
    schema: LAYOUT_CRITERIA_PRESET_SCHEMA, version: Number(p.version) || 1,
    name: String(p.name || '自訂範本'), confidential: !!p.confidential, note: String(p.note || ''),
    values, notSpecified: Array.isArray(p.notSpecified) ? p.notSpecified.map(String) : [],
  };
}

// 專案存檔用的正規化：不認得的鍵、非正數一律丟掉；null／缺 → null（＝沒有設定）
function normalizeLayoutCriteria(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let preset = null;
  try { preset = raw.preset ? parseLayoutPreset(raw.preset) : null; } catch { preset = null; }
  const overrides = {};
  if (raw.overrides && typeof raw.overrides === 'object') {
    Object.entries(raw.overrides).forEach(([k, v]) => {
      if (LAYOUT_CRITERIA_KEYS.includes(k) && _validNum(Number(v))) overrides[k] = Number(v);
    });
  }
  return { presetName: preset ? preset.name : GENERIC_LAYOUT_PRESET.name, preset, overrides };
}

// 解析單一門檻：{ key, value, unit, label, tag: 'user'|'preset'|'builtin', source, builtinValue }
function resolveAssumption(key, critOpt) {
  const a = ASSUMPTIONS[key];
  if (!a) throw new Error(`未定義的工程假設：${key}`);
  const base = { key, unit: a.unit, label: a.label, builtinValue: a.value };
  if (!LAYOUT_CRITERIA_KEYS.includes(key)) return { ...base, value: a.value, tag: 'builtin', source: a.source };
  let crit = critOpt;
  if (crit === undefined && _layoutCriteriaProvider) { try { crit = _layoutCriteriaProvider(); } catch { crit = null; } }
  if (crit && crit.overrides && _validNum(crit.overrides[key])) {
    return { ...base, value: crit.overrides[key], tag: 'user', source: '使用者輸入' };
  }
  const pv = crit && crit.preset && crit.preset.values && crit.preset.values[key];
  if (pv && _validNum(pv.value)) return { ...base, value: pv.value, tag: 'preset', source: pv.src };
  return { ...base, value: a.value, tag: 'builtin', source: a.source };
}

// 檢核訊息用的簡短依據，例：「DSX BOD p.1-13」「使用者輸入」「內建值 ⚠ 待確認」
function assumptionBasis(key) {
  const r = resolveAssumption(key);
  if (r.tag === 'builtin') return '內建值 ⚠ 待確認';
  return r.tag === 'user' ? '使用者輸入' : r.source;
}

// 取值捷徑：assume('rackDefaultKw') → 10
function assume(key) {
  return resolveAssumption(key).value;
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
