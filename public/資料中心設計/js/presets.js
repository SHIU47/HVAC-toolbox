// ── Rack 快速選型 Preset (Rack Presets) ──────────────────────────────
// 純資料檔（不含邏輯），日後新增/調整規格不需要碰 objects.js。
// 選擇後由 layout2d.js 的 updateProp() 即時覆寫 kW / 尺寸 / 冷卻方式；
// 使用者後續手動微調任一欄位時，該 rack 的 preset 會自動變成 'custom'。

// weightKg：整座機架滿載重量估算，樓板荷重快篩用（P6-3）。數量級參考業界
// 公開資料：一般 42U 氣冷伺服器機架約 600~800kg，NVL72 液冷機架（含冷卻液、
// 銅排、機構件）約 1,300~1,500kg 級。
const RACK_PRESETS = [
  { key: 'general_air',      label: '通用氣冷 Rack',       kw: 10,  w: 600, d: 1200, cooling: 'air',    weightKg: 600 },
  { key: 'highdensity_air',  label: '高密度氣冷',          kw: 20,  w: 600, d: 1200, cooling: 'air',    weightKg: 800 },
  { key: 'gb200_nvl72',      label: 'GB200 NVL72',         kw: 132, w: 600, d: 1200, cooling: 'liquid', weightKg: 1360 },
  { key: 'gb300_nvl72',      label: 'GB300 NVL72',         kw: 145, w: 600, d: 1200, cooling: 'liquid', weightKg: 1400 },
  { key: 'vera_rubin_nvl144', label: 'Vera Rubin NVL144',  kw: 250, w: 600, d: 1200, cooling: 'liquid', weightKg: 1500 },
  { key: 'custom',           label: '自訂 Custom',         kw: null, w: null, d: null, cooling: null, weightKg: null },
];

function getRackPreset(key) {
  return RACK_PRESETS.find(p => p.key === key) || null;
}

// 依 kW/尺寸/冷卻方式反查最接近的 preset key；找不到符合的固定規格時回傳 'custom'
function matchRackPreset(kw, w, d, cooling) {
  const hit = RACK_PRESETS.find(p =>
    p.key !== 'custom' && p.kw === kw && p.w === w && p.d === d && p.cooling === cooling);
  return hit ? hit.key : 'custom';
}
