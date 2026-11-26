// ── 場景定義 ──────────────────────────────────────────────────────────
// 每個場景定義：畫布尺寸、網格、限制條件、預設視角
// 所有長度單位：毫米 (mm)

const TILE = 50; // 5cm (50mm) 網格細分

const SCENES = {

  // R1：場景收斂成單一「大型資料中心」，取代原本 whitespace/cdc/
  // container20/container40 四張卡。build 邏輯沿用原本的 whitespace（自訂
  // 尺寸的空白機房），container20/40 保留作為可放置的「物件」（貨櫃設備），
  // 不再是可選的場景類型——scene.type 從此只會是 'datacenter'。
  datacenter: {
    label: '大型資料中心 Data Center',
    icon: 'ph-buildings',
    color: '#3b82f6',
    // lengthM / widthM 由使用者輸入，init() 時換算
    build(lengthM, widthM) {
      return {
        type: 'datacenter',
        label: '大型資料中心 Data Center',
        lengthMm: Math.round(lengthM * 1000),
        widthMm:  Math.round(widthM  * 1000),
        tilesX: Math.round(lengthM * 1000 / TILE),
        tilesY: Math.round(widthM  * 1000 / TILE),
        grid: TILE,
        // 房間邊界外牆厚度 (mm)
        wallThick: 200,
        // 可用層
        layers: ['ceiling', 'room', 'subfloor'],
        defaultLayer: 'room',
        // 容器邊界（無限制）
        bounded: false,
        // 視角
        viewLabel: `${lengthM}m × ${widthM}m`,
      };
    }
  },
};

// ── 場景建構入口 ──────────────────────────────────────────────────────
function buildScene(config) {
  const def = SCENES[config.scene];
  if (!def) throw new Error(`未知場景: ${config.scene}`);
  const scene = def.build(config.lengthM, config.widthM);
  // 樓板荷重上限（kN/m²），樓板荷重快篩用（P6-3）。預設 12 kN/m² 是常見機房
  // 樓板設計值，使用者可在屬性面板的點荷重提示旁邊修改
  if (scene.floorLoadLimitKnM2 == null) scene.floorLoadLimitKnM2 = 12;
  // 白區功率密度上限（kW/m²，R2），超過時房間統計/規則檢查會提示。30 kW/m²
  // 是目前 AI 液冷機房常見的規劃上限參考值
  if (scene.whitespacePowerDensityLimitKwM2 == null) scene.whitespacePowerDensityLimitKwM2 = 30;
  return scene;
}

// ── 層名稱對照 ──────────────────────────────────────────────────────
const LAYER_LABELS = {
  ceiling:   '高架層',
  room:      '機房層',
  subfloor:  '架高地板層',
};

const LAYER_COLORS = {
  ceiling:   '#a78bfa',
  room:      '#34d399',
  subfloor:  '#f97316',
};
