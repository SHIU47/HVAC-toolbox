(function (global) {
  'use strict';

  // ── 流體物性隨水溫變化 ──
  // 純水：IAPWS 常壓值內插。乙二醇：Melinder (2010, IIR) 多項式，濃度為體積 %，x 為換算後的質量分率
  // freeze 凍結點 °C：Engineering ToolBox 體積 % 表 (40% = −23.5；25/33% 由 20/30/40% 內插取整)，比 Melinder 值高 2–3°C，偏保守
  // minSup 允許最低供水溫 = 凍結點 + 約 3°C，低於此值警示
  const FLUIDS = {
    water: { label: '純水 Water', freeze: 0, minSup: 4 },
    eg25:  { label: '25% 乙二醇', x: 0.2710, freeze: -10.7, minSup: -7.5 },
    eg33:  { label: '33% 乙二醇', x: 0.3545, freeze: -16.4, minSup: -13 },
    eg40:  { label: '40% 乙二醇', x: 0.4264, freeze: -23.5, minSup: -20 }
  };
  const WATER = { // 0–60°C，每 5°C：密度 kg/m³、比熱 kJ/kg·K、黏度 mPa·s
    rho: [999.8, 1000.0, 999.7, 999.1, 998.2, 997.0, 995.7, 994.0, 992.2, 990.2, 988.0, 985.7, 983.2],
    cp:  [4.220, 4.205, 4.196, 4.189, 4.184, 4.182, 4.180, 4.179, 4.179, 4.180, 4.181, 4.183, 4.185],
    mu:  [1.792, 1.519, 1.306, 1.138, 1.002, 0.890, 0.797, 0.719, 0.653, 0.596, 0.547, 0.504, 0.466]
  };
  const MEG = {
    rho: [[1034.0, 131.1, 0.749, -106.2, -96.23, 489.1], [-0.4781, -0.6876, 0.7855, 1.229, -7.211], [-0.002692, 0.004805, -0.003995, -0.01153], [4.725e-6, 1.69e-6, 4.982e-5]],
    cp:  [[3737.0, -1799.0, -993.3, 2610.0, 1537.0, -16180.0], [2.93, 10.46, 3.516, -1.189, -42.72], [-0.004675, -0.04147, 0.05109, -0.1643], [-1.389e-5, 1.847e-5, -7.138e-4]],
    mu:  [[-6.437255, 2.471, 0.03328, 1.659, 3.089, -18.65], [-0.0255, -0.01171, 0.01086, 0.003157, 0.01831], [1.782e-4, 1.052e-4, 1.051e-4, 4.063e-4], [-7.669e-7, -1.634e-6, -6.475e-6]]
  };
  function fluidAt(key, tC) {
    const f = FLUIDS[key] || FLUIDS.water;
    const T = Math.min(60, Math.max(f.freeze, Number.isFinite(tC) ? tC : 10));
    if (!f.x) {
      const i = Math.min(11, Math.floor(T / 5)), w = T / 5 - i;
      const at = a => a[i] + (a[i + 1] - a[i]) * w;
      return { ...f, key: 'water', tC: T, rho: at(WATER.rho), cp: at(WATER.cp), mu: at(WATER.mu) / 1000 };
    }
    const dt = T - 31.728, dx = f.x - 0.308462;
    const poly = c => c.reduce((s, row, i) => s + dt ** i * row.reduce((a, v, j) => a + v * dx ** j, 0), 0);
    return { ...f, key, tC: T, rho: poly(MEG.rho), cp: poly(MEG.cp) / 1000, mu: Math.exp(poly(MEG.mu)) };
  }

  // ── 管內徑：DN20–600 碳鋼 Sch40 (ASME B36.10M)，DN700 以上 STD 壁厚 9.53 mm ──
  const PIPE_SIZES = [
    { dn: 20,   idMm: 20.93 }, { dn: 25,   idMm: 26.64 }, { dn: 32,   idMm: 35.04 },
    { dn: 40,   idMm: 40.90 }, { dn: 50,   idMm: 52.50 }, { dn: 65,   idMm: 62.71 },
    { dn: 80,   idMm: 77.93 }, { dn: 100,  idMm: 102.26 }, { dn: 125,  idMm: 128.19 },
    { dn: 150,  idMm: 154.05 }, { dn: 200,  idMm: 202.72 }, { dn: 250,  idMm: 254.51 },
    { dn: 300,  idMm: 303.23 }, { dn: 350,  idMm: 333.35 }, { dn: 400,  idMm: 381.00 },
    { dn: 450,  idMm: 428.65 }, { dn: 500,  idMm: 477.82 }, { dn: 600,  idMm: 574.65 },
    { dn: 700,  idMm: 692.14 }, { dn: 800,  idMm: 793.74 }, { dn: 900,  idMm: 895.34 },
    { dn: 1000, idMm: 996.94 }, { dn: 1200, idMm: 1200.14 }
  ];
  const sizeTable = ids => PIPE_SIZES.slice(0, ids.length).map((s, i) => ({ dn: s.dn, idMm: ids[i] }));
  const MATERIALS = {
    steel:  { label: 'Sch40 碳鋼 (0.046 mm)', epsMm: 0.046, sizes: PIPE_SIZES },
    // SUS Sch10S (ASME B36.19M)；DN700 以上無 10S，以 Sch10 壁厚 7.92 / 9.53 mm 計
    sus:    { label: 'SUS304 Sch10S (0.015 mm)', epsMm: 0.015, sizes: sizeTable([22.45, 27.86, 36.62, 42.72, 54.79, 66.93, 82.80, 108.20, 134.50, 161.48, 211.56, 264.67, 314.71, 346.04, 396.84, 447.64, 496.92, 596.90, 695.36, 796.96, 898.56, 996.94, 1200.14]) },
    copper: { label: '銅管 Type L (0.0015 mm)', epsMm: 0.0015, sizes: sizeTable([19.94, 26.04, 32.13, 38.23, 50.42, 62.61, 74.80, 99.19, 123.83, 148.46, 196.22, 244.48, 293.75]) }, // ASTM B88，最大 DN300
    pvc:    { label: 'PVC / HDPE (0.005 mm)', epsMm: 0.005, sizes: PIPE_SIZES.slice(0, 18) } // Sch40 外徑壁厚同碳鋼，最大 DN600
  };

  const IEC_MOTORS = [0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55, 75, 90, 110, 132, 160, 200, 250, 315, 355, 400];
  // 軸功率 ×1.15 後取上一級；超過 400 kW 標記 over，不默默卡在頂端
  function pickMotor(shaftKw) {
    const m = IEC_MOTORS.find(v => v >= shaftKw * 1.15);
    return { kw: m || IEC_MOTORS[IEC_MOTORS.length - 1], over: !m };
  }
  const motorText = (kw, over) => `${over ? '＞' : ''}${kw} kW`;

  const LOOP_SYSTEMS = {
    CHWS:   { name: '冰水供水 CHWS', color: '#2563EB', ink: '#1D4ED8', dash: '' },
    CHWR:   { name: '冰水回水 CHWR', color: '#EA580C', ink: '#B93C08', dash: '' },
    CW:     { name: '冷卻水 CW',     color: '#16A34A', ink: '#15703A', dash: '' },
    PCW:    { name: '製程冷卻水 PCW', color: '#0891B2', ink: '#0E6D88', dash: '' },
    TCW:    { name: '液冷二次側 TCW', color: '#7C3AED', ink: '#6D28D9', dash: '' },
    BYPASS: { name: '旁通/定壓管',    color: '#64748B', ink: '#475569', dash: '6 4' }
  };

  const VALVE_PACKAGES = {
    std_terminal: { label: '末端閥組 (關斷+平衡+二通閥+Y濾)', K: 7.5 },
    pump_kit:     { label: '泵浦閥組 (Y濾+軟接+止回+蝶閥)', K: 5.8 },
    chiller_kit:  { label: '主機閥組 (蝶閥×2+流開關+過濾)', K: 3.2 },
    simple_iso:   { label: '簡易隔離閥組 (蝶閥×2)', K: 1.2 },
    none:         { label: '無附加閥組 (僅計算直管/彎頭)', K: 0 }
  };

  const CATEGORIES = [
    { id: 'cat_source',   label: '01 熱源與冷卻設備' },
    { id: 'cat_pump',     label: '02 泵浦與加壓設備' },
    { id: 'cat_tank',     label: '03 水槽與水處理設備' },
    { id: 'cat_dist',     label: '04 管路分配與集管' },
    { id: 'cat_hx',       label: '05 熱交換與隔離' },
    { id: 'cat_terminal', label: '06 空調與製程末端' },
    { id: 'cat_dc_liq',   label: '07 資料中心液冷設備' },
    // v9：閥件改為「設備內建閥件」，此分類不再出現在圖庫，僅供舊專案相容
    { id: 'cat_valve',    label: '舊版獨立閥件 (相容)', hidden: true }
  ];

  // 端口座標以 176×118 設計座標撰寫，實際卡片尺寸 CW×CH，由 p() 等比換算
  const W = 176;
  const H = 118;
  const CW = 208;
  const CH = 150;

  function p(id, name, dir, x, y, loop, flowDir, acceptLoops) {
    return {
      id, name, dir,
      x: Math.round(x * CW / W), y: Math.round(y * CH / H),
      loop, flowDir, acceptLoops: acceptLoops || [loop]
    };
  }

  // 40 Authentic MEP Equipment Definitions across 8 Categories
  const EQUIP_DEFS = {
    // 01 Heat Sources & Cooling
    CENTRIFUGAL_CHILLER: {
      cat: 'cat_source', name: '離心式冰水主機', enName: 'Centrifugal Chiller', abbr: 'CH',
      role: 'source', layer: 0, w: CW, h: CH, color: '#1D4ED8', bg: '#EFF6FF', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 45, defaultValvePkg: 'chiller_kit',
      purpose: '中大型系統核心製冷熱源，透過蒸發器產出 7°C 冰水並經冷凝器由冷卻水排熱。',
      upstreamHint: '冷卻水塔 (CW) / 冰水回水 (CHWR)', downstreamHint: '一次側冰水泵 (CHWP) / 分集水器',
      ports: [
        p('chwr_in',  'CHWR 冰水回水進', 'W', 0,   46, 'CHWR', 'in',  ['CHWR', 'CHWS']),
        p('chws_out', 'CHWS 冰水供水出', 'E', W,   60, 'CHWS', 'out', ['CHWS']),
        p('cw_in',    'CWR 冷卻水進',    'S', 56,  H,  'CW',   'in',  ['CW']),
        p('cw_out',   'CWS 冷卻水出',    'S', 120, H,  'CW',   'out', ['CW'])
      ]
    },
    SCREW_CHILLER: {
      cat: 'cat_source', name: '螺旋式水冷冰機', enName: 'Screw Chiller', abbr: 'SCH',
      role: 'source', layer: 0, w: CW, h: CH, color: '#2563EB', bg: '#EFF6FF', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 42, defaultValvePkg: 'chiller_kit',
      purpose: '中小噸數高可靠度壓縮機組，部分負載效率穩定。',
      upstreamHint: '冷卻水塔 / 冰水回水', downstreamHint: '一次冰水泵 / 緩衝水槽',
      ports: [
        p('chwr_in',  'CHWR 冰水回水', 'W', 0,   58, 'CHWR', 'in',  ['CHWR', 'CHWS']),
        p('chws_out', 'CHWS 冰水供水', 'E', W,   58, 'CHWS', 'out', ['CHWS']),
        p('cw_conn',  'CW 冷卻水接口', 'S', 88,  H,  'CW',   'bi',  ['CW'])
      ]
    },
    AIR_CHILLER: {
      cat: 'cat_source', name: '氣冷式冰水主機', enName: 'Air-Cooled Chiller', abbr: 'ACH',
      role: 'source', layer: 0, w: CW, h: CH, color: '#0369A1', bg: '#F0F9FF', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 40, defaultValvePkg: 'chiller_kit',
      purpose: '無須冷卻水塔與冷卻水泵，適合屋頂空間獨立或水資源受限專案。',
      upstreamHint: '冰水回水總管', downstreamHint: '一次冰水泵 / 緩衝水槽',
      ports: [
        p('chwr_in',  'CHWR 回水進', 'W', 0, 58, 'CHWR', 'in',  ['CHWR', 'CHWS']),
        p('chws_out', 'CHWS 供水出', 'E', W, 58, 'CHWS', 'out', ['CHWS'])
      ]
    },
    MT_CHILLER: {
      cat: 'cat_source', name: '中溫冰水主機 MT', enName: 'Medium-Temp Chiller', abbr: 'MCH',
      role: 'source', layer: 0, w: CW, h: CH, color: '#0369A1', bg: '#F0F9FF', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 45, defaultValvePkg: 'chiller_kit',
      purpose: '無塵室專供 13/18°C 乾盤管 DCC 使用，大幅提升壓縮機 COP。',
      upstreamHint: 'DCC 顯熱回水總管', downstreamHint: '緩衝水槽 / Fab 分集水器',
      ports: [
        p('chwr_in',  'MT-CHWR 回水', 'W', 0,  58, 'CHWR', 'in',  ['CHWR', 'CHWS']),
        p('chws_out', 'MT-CHWS 供水', 'E', W,  58, 'CHWS', 'out', ['CHWS']),
        p('cw_conn',  'CW 冷卻水',    'S', 88, H,  'CW',   'bi',  ['CW'])
      ]
    },
    HT_CHILLER: {
      cat: 'cat_source', name: '高溫冰水主機 HT', enName: 'High-Temp Chiller', abbr: 'HCH',
      role: 'source', layer: 0, w: CW, h: CH, color: '#0F766E', bg: '#F0FDFA', common: true,
      defaultKw: 0, defaultDt: 6, defaultEquipDp: 45, defaultValvePkg: 'chiller_kit',
      purpose: '資料中心 12/18°C 冰水熱源，配合氣冷 CRAH 與液冷 CDU 顯著降低 PUE。',
      upstreamHint: '乾冷器串聯回水 / 冰水回水', downstreamHint: '5 分鐘應急緩衝水槽 / 環狀總管',
      ports: [
        p('chwr_in',  'HT-CHWR 回水', 'W', 0,  58, 'CHWR', 'in',  ['CHWR', 'CHWS']),
        p('chws_out', 'HT-CHWS 供水', 'E', W,  58, 'CHWS', 'out', ['CHWS']),
        p('cw_conn',  'CW 冷卻水',    'S', 88, H,  'CW',   'bi',  ['CW'])
      ]
    },
    DRY_COOLER: {
      cat: 'cat_source', name: '自然冷卻乾冷器', enName: 'Free-Cooling Dry Cooler', abbr: 'FC',
      role: 'source', layer: 0, w: CW, h: CH, color: '#0E7490', bg: '#ECFEFF', common: false,
      defaultKw: 0, defaultDt: 6, defaultEquipDp: 35, defaultValvePkg: 'chiller_kit',
      purpose: '低外氣時取代壓縮機直接散熱，用於資料中心或製程節能並聯冷源。',
      upstreamHint: '高溫回水 / 過濾器', downstreamHint: '緩衝水槽 / 冰水總管 (與高溫冰機並聯)',
      ports: [
        p('chwr_in',  '暖水進入 In',  'W', 0, 58, 'CHWR', 'in',  ['CHWR', 'CHWS', 'CW']),
        p('chws_out', '冷水供出 Out', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'CW'])
      ]
    },
    COOLING_TOWER: {
      cat: 'cat_source', name: '冷卻水塔', enName: 'Cooling Tower', abbr: 'CT',
      role: 'passthrough', layer: 0, w: CW, h: CH, color: '#15803D', bg: '#ECFDF3', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 25, defaultValvePkg: 'chiller_kit',
      purpose: '將水冷式冰機冷凝器吸熱排出至大氣，維持冷卻水 32→37°C 循環。',
      upstreamHint: '冷凝器高溫冷卻水 (CW)', downstreamHint: '冷卻水泵 / 冰機冷凝器側',
      ports: [
        p('cw_in',  'CWR 熱水進', 'W', 0, 58, 'CW', 'in',  ['CW']),
        p('cw_out', 'CWS 冷水出', 'E', W, 58, 'CW', 'out', ['CW'])
      ]
    },
    HEAT_PUMP: {
      cat: 'cat_source', name: '熱回收熱泵機組', enName: 'Heat Recovery Heat Pump', abbr: 'HRP',
      role: 'source', layer: 0, w: CW, h: CH, color: '#7C3AED', bg: '#F5F3FF', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 40, defaultValvePkg: 'chiller_kit',
      purpose: '同時供應冰水冷能與熱水回收，適合商場、醫院或恆溫恆濕再熱需求。',
      upstreamHint: '冰水回水', downstreamHint: '分集水器 / 空調系統',
      ports: [
        p('chwr_in',  'CHWR 回水進', 'W', 0, 58, 'CHWR', 'in',  ['CHWR', 'CHWS']),
        p('chws_out', 'CHWS 供水出', 'E', W, 58, 'CHWS', 'out', ['CHWS'])
      ]
    },

    // 02 Pumps & Boosters
    PRI_PUMP: {
      cat: 'cat_pump', name: '一次側冰水泵', enName: 'Primary CHW Pump', abbr: 'CHWP',
      role: 'passthrough', layer: 1, w: CW, h: CH, color: '#0369A1', bg: '#F0F9FF', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 0, defaultValvePkg: 'pump_kit',
      purpose: '克服主機蒸發器與一次側管網阻力，確保冰水主機定流量/變流量安全運轉。',
      upstreamHint: '冰水主機出水 / 總管除污器', downstreamHint: '主分水器 / 一次側旁通點',
      ports: [
        p('suction',   '吸入口 Suction',   'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'CHWR', 'CW']),
        p('discharge', '吐出口 Discharge', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'CHWR', 'CW'])
      ]
    },
    SEC_PUMP: {
      cat: 'cat_pump', name: '二次側區域泵', enName: 'Secondary Zone Pump', abbr: 'SCHP',
      role: 'passthrough', layer: 1, w: CW, h: CH, color: '#2563EB', bg: '#EFF6FF', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 0, defaultValvePkg: 'pump_kit',
      purpose: '對應分區負載進行變頻調速 (VFD)，大幅節省高阻末端支路的輸送泵功耗。',
      upstreamHint: '分水器 / 壓差旁通或水力分離器', downstreamHint: '分區集管 / 二次側末端或 PHE',
      ports: [
        p('suction',   '吸入口 Suction',   'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW']),
        p('discharge', '吐出口 Discharge', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'PCW'])
      ]
    },
    VFD_PUMP: {
      cat: 'cat_pump', name: '變頻一次泵 VPF', enName: 'Variable Primary Flow Pump', abbr: 'VPF',
      role: 'passthrough', layer: 1, w: CW, h: CH, color: '#1D4ED8', bg: '#EFF6FF', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 0, defaultValvePkg: 'pump_kit',
      purpose: '取消二次泵組架構，以單階變頻泵兼顧主機流量下限與末端壓差控制。',
      upstreamHint: '冰水主機出水口', downstreamHint: '主分水器總管',
      ports: [
        p('suction',   '吸入口 Suction',   'W', 0, 58, 'CHWS', 'in',  ['CHWS']),
        p('discharge', '吐出口 Discharge', 'E', W, 58, 'CHWS', 'out', ['CHWS'])
      ]
    },
    CDU_PUMP: {
      cat: 'cat_pump', name: '液冷二次循環泵', enName: 'TCW Loop Pump', abbr: 'TCP',
      role: 'passthrough', layer: 3, w: CW, h: CH, color: '#7C3AED', bg: '#F5F3FF', common: false,
      defaultKw: 0, defaultDt: 7, defaultEquipDp: 0, defaultValvePkg: 'pump_kit',
      purpose: '驅動液冷二次側 (TCW) 高純水循環至 Rack Manifold 與機櫃冷板。',
      upstreamHint: 'CDU / 板式熱交換二次側出水', downstreamHint: 'Rack Manifold / 液冷機櫃',
      ports: [
        p('suction',   'TCW 吸入', 'W', 0, 58, 'TCW', 'in',  ['TCW', 'PCW']),
        p('discharge', 'TCW 吐出', 'E', W, 58, 'TCW', 'out', ['TCW', 'PCW'])
      ]
    },

    CW_PUMP: {
      cat: 'cat_pump', name: '冷卻水泵', enName: 'Condenser Water Pump', abbr: 'CWP',
      role: 'passthrough', layer: 0, w: CW, h: CH, color: '#15803D', bg: '#ECFDF3', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 0, defaultValvePkg: 'pump_kit',
      purpose: '克服冷卻水塔靜揚程、管路與主機冷凝器壓降，循環 32/37°C 冷卻水。',
      upstreamHint: '冷卻水塔出水', downstreamHint: '水冷主機冷凝器',
      ports: [
        p('suction',   '吸入口 Suction',   'W', 0, 58, 'CW', 'in',  ['CW']),
        p('discharge', '吐出口 Discharge', 'E', W, 58, 'CW', 'out', ['CW'])
      ]
    },

    // 03 Tanks & Water Treatment
    BUFFER_TANK: {
      cat: 'cat_tank', name: '蓄冷緩衝水槽', enName: 'Chilled Water Buffer Tank', abbr: 'BFT',
      role: 'passthrough', layer: 1, w: CW, h: CH, color: '#0E7490', bg: '#ECFEFF', common: true,
      defaultKw: 0, defaultDt: 6, defaultEquipDp: 12, defaultValvePkg: 'simple_iso',
      purpose: '增加系統熱容防止主機頻繁啟停；資料中心與晶圓廠作為 3–5 分鐘不斷電備援冷源。',
      upstreamHint: '冰水主機 / 乾冷器', downstreamHint: '主分水器 / 區域泵組',
      ports: [
        p('in_main',  '主進水 In',  'W', 0,  46, 'CHWS', 'in',  ['CHWS']),
        p('in_aux',   '並聯進水',   'W', 0,  76, 'CHWS', 'in',  ['CHWS']),
        p('out_main', '供水出 Out', 'E', W,  58, 'CHWS', 'out', ['CHWS'])
      ]
    },
    ICE_TANK: {
      cat: 'cat_tank', name: '儲冰槽系統', enName: 'Ice Storage Tank', abbr: 'ICE',
      role: 'source', layer: 0, w: CW, h: CH, color: '#1D4ED8', bg: '#EFF6FF', common: false,
      defaultKw: 0, defaultDt: 6, defaultEquipDp: 25, defaultValvePkg: 'chiller_kit',
      purpose: '夜間離峰製冰儲冷，日間尖峰融冰供冷削減商場契約電費與主機容量。',
      upstreamHint: '雙工況儲冰主機', downstreamHint: '主分集水器 / 融冰板換',
      ports: [
        p('in',  '回水/製冰進', 'W', 0, 58, 'CHWR', 'in',  ['CHWR', 'CHWS']),
        p('out', '融冰供水出',  'E', W, 58, 'CHWS', 'out', ['CHWS'])
      ]
    },
    EXP_TANK: {
      cat: 'cat_tank', name: '囊式定壓膨脹水箱', enName: 'Expansion Tank', abbr: 'EXP',
      role: 'accessory', layer: 1, w: CW, h: CH, color: '#475569', bg: '#F8FAFC', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 2, defaultValvePkg: 'none',
      purpose: '吸收冰水溫度變化引起的體積膨脹並維持系統最高點正壓定壓點。',
      upstreamHint: '並聯接於水泵吸入側總管', downstreamHint: '系統定壓旁通接點 (非串聯主幹)',
      ports: [
        p('sys_tap', '定壓接管 Tap', 'N', 88, 0, 'BYPASS', 'bi', ['BYPASS', 'CHWS', 'CHWR'])
      ]
    },
    AIR_DIRT_SEP: {
      cat: 'cat_tank', name: '氣水/除污分離器', enName: 'Air & Dirt Separator', abbr: 'ADS',
      role: 'passthrough', layer: 1, w: CW, h: CH, color: '#334155', bg: '#F8FAFC', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 8, defaultValvePkg: 'simple_iso',
      purpose: '排除系統微氣泡與鐵鏽雜質，保護板式熱交換器與精細比例閥不堵塞。',
      upstreamHint: '冰機出口最熱點', downstreamHint: '水泵吸入口',
      ports: [
        p('in',  '流體進 In',  'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'CHWR']),
        p('out', '流體出 Out', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'CHWR'])
      ]
    },
    MAKEUP_UNIT: {
      cat: 'cat_tank', name: '自動補水定壓裝置', enName: 'Makeup Water Unit', abbr: 'MUW',
      role: 'accessory', layer: 1, w: CW, h: CH, color: '#0369A1', bg: '#F0F9FF', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 0, defaultValvePkg: 'none',
      purpose: '監測系統回水壓並自動補充軟水或乙二醇溶液，避免水泵氣蝕。',
      upstreamHint: '軟水箱', downstreamHint: '系統回水定壓點',
      ports: [
        p('sys_tap', '補水接入點', 'N', 88, 0, 'BYPASS', 'out', ['BYPASS', 'CHWS', 'CHWR'])
      ]
    },

    // 04 Distribution & Headers
    SUPPLY_HEADER: {
      cat: 'cat_dist', name: '主分集水器 Header', enName: 'Main Supply Header', abbr: 'HDR',
      role: 'distribution', layer: 2, w: CW, h: CH, color: '#0F766E', bg: '#F0FDFA', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 10, defaultValvePkg: 'simple_iso',
      purpose: '匯流多台熱源機組總流量並穩定分配至各區立管與幹線支路，降低壓差干擾。',
      upstreamHint: '冰水泵 / 緩衝水槽', downstreamHint: '各區分歧閥組 / 樓層立管 / 大型空調箱',
      ports: [
        p('main_in',  '主總管進 In',   'W', 0,  58, 'CHWS', 'in',  ['CHWS', 'CW', 'PCW', 'TCW']),
        p('aux_in',   '輔熱源進 In2',  'S', 88, H,  'CHWS', 'in',  ['CHWS', 'CW', 'PCW', 'TCW']),
        p('branch_1', '幹線分配 Out1', 'E', W,  34, 'CHWS', 'out', ['CHWS', 'CW', 'PCW', 'TCW']),
        p('branch_2', '幹線分配 Out2', 'E', W,  58, 'CHWS', 'out', ['CHWS', 'CW', 'PCW', 'TCW']),
        p('branch_3', '幹線分配 Out3', 'E', W,  84, 'CHWS', 'out', ['CHWS', 'CW', 'PCW', 'TCW'])
      ]
    },
    MANIFOLD: {
      cat: 'cat_dist', name: '區域分歧閥組', enName: 'Zone Branch Manifold', abbr: 'ZMV',
      role: 'distribution', layer: 3, w: CW, h: CH, color: '#334155', bg: '#F8FAFC', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 8, defaultValvePkg: 'simple_iso',
      purpose: '設於潔淨室、機房或分區支管前端，提供獨立關斷與各末端支路水力平衡分配。',
      upstreamHint: '主分水器 / 二次側區域泵', downstreamHint: 'AHU / MAU / DCC / CRAH / CDU',
      ports: [
        p('main_in', '支幹線進 In', 'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW', 'TCW']),
        p('br_1',    '分歧出 Out1', 'E', W, 34, 'CHWS', 'out', ['CHWS', 'PCW', 'TCW']),
        p('br_2',    '分歧出 Out2', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'PCW', 'TCW']),
        p('br_3',    '分歧出 Out3', 'E', W, 84, 'CHWS', 'out', ['CHWS', 'PCW', 'TCW'])
      ]
    },
    RISER: {
      cat: 'cat_dist', name: '大樓垂直立管', enName: 'Building CHW Riser', abbr: 'RIS',
      role: 'distribution', layer: 2, w: CW, h: CH, color: '#0369A1', bg: '#F0F9FF', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 12, defaultValvePkg: 'simple_iso',
      purpose: '大樓高低區垂直供回水管道間幹線，分配各樓層空調箱與小型送風機水量。',
      upstreamHint: '主分集水器', downstreamHint: '各樓層 AHU / FCU / 減壓板換',
      ports: [
        p('base_in', '立管底部進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW', 'TCW']),
        p('top_1',   '樓層支線 1', 'E', W, 38, 'CHWS', 'out', ['CHWS', 'PCW', 'TCW']),
        p('top_2',   '樓層支線 2', 'E', W, 78, 'CHWS', 'out', ['CHWS', 'PCW', 'TCW'])
      ]
    },
    HYD_SEP: {
      cat: 'cat_dist', name: '水力耦合器/壓差平衡', enName: 'Hydraulic Separator', abbr: 'HYD',
      role: 'distribution', layer: 2, w: CW, h: CH, color: '#0F766E', bg: '#F0FDFA', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 5, defaultValvePkg: 'simple_iso',
      purpose: '解耦一次側定流量與二次側變流量迴路壓差干擾，同時兼作排氣除污。',
      upstreamHint: '一次側冰水泵', downstreamHint: '二次側區域泵',
      ports: [
        p('pri_in',  '一次側進 In',  'W', 0, 58, 'CHWS', 'in',  ['CHWS']),
        p('sec_out', '二次側出 Out', 'E', W, 58, 'CHWS', 'out', ['CHWS'])
      ]
    },

    // 05 Heat Exchangers (Primary/Secondary Isolation)
    PHE: {
      cat: 'cat_hx', name: '板式熱交換器 PHE', enName: 'Plate Heat Exchanger', abbr: 'PHE',
      role: 'hx', layer: 2, w: CW, h: CH, color: '#7C3AED', bg: '#F5F3FF', common: true,
      defaultKw: 0, defaultDt: 5, defaultSecDt: 5, defaultEquipDp: 40, defaultValvePkg: 'chiller_kit',
      purpose: '隔離超高層水壓或製程水質（如 PCW 迴路），將一次冰水冷量轉移給二次側迴路。',
      upstreamHint: '一次側冰水 (CHWS)', downstreamHint: '製程機台 PCW / 高區空調末端 (二次側自動彙算熱量)',
      ports: [
        p('pri_in',  '一次側 CHWS 進', 'W', 0,  46, 'CHWS', 'in',  ['CHWS']),
        p('pri_ret', '一次側 CHWR 回', 'W', 0,  80, 'CHWR', 'out', ['CHWR']),
        p('sec_out', '二次側 PCW 出',  'E', W,  46, 'PCW',  'out', ['PCW', 'CHWS']),
        p('sec_in',  '二次側 PCW 回',  'E', W,  80, 'PCW',  'in',  ['PCW', 'CHWR'])
      ]
    },
    SHELL_TUBE_HX: {
      cat: 'cat_hx', name: '殼管式熱交換器', enName: 'Shell & Tube HX', abbr: 'STHX',
      role: 'hx', layer: 2, w: CW, h: CH, color: '#6D28D9', bg: '#F5F3FF', common: false,
      defaultKw: 0, defaultDt: 5, defaultSecDt: 5, defaultEquipDp: 38, defaultValvePkg: 'chiller_kit',
      purpose: '高耐壓、抗污濁設計，適用高層建築水壓隔斷或工業含雜質二次水。',
      upstreamHint: '一次側冰水', downstreamHint: '高壓二次側 / 製程迴路',
      ports: [
        p('pri_in',  '一次側進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS']),
        p('sec_out', '二次側出', 'E', W, 58, 'PCW',  'out', ['PCW', 'CHWS'])
      ]
    },

    // 06 Valves & Control Accessories
    CONTROL_2WAY: {
      cat: 'cat_valve', name: '電動比例二通閥', enName: '2-Way Modulating Valve', abbr: '2WV',
      role: 'passthrough', layer: 3, w: CW, h: CH, color: '#475569', bg: '#F8FAFC', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 25, defaultValvePkg: 'none',
      purpose: '依室內負荷自動調節盤管流量，實現變流量節能控制。',
      upstreamHint: '分區支管', downstreamHint: '空調箱 / 風機盤管',
      ports: [
        p('in',  '閥前 In',  'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW', 'TCW']),
        p('out', '閥後 Out', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'PCW', 'TCW'])
      ]
    },
    PICV: {
      cat: 'cat_valve', name: '壓差獨立控制閥 PICV', enName: 'Pressure Indep. Control Valve', abbr: 'PICV',
      role: 'passthrough', layer: 3, w: CW, h: CH, color: '#0F766E', bg: '#F0FDFA', common: true,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 35, defaultValvePkg: 'none',
      purpose: '結合流量限制、動態壓差平衡與電動比例控制，防止支路過流搶水。',
      upstreamHint: '區域支管', downstreamHint: 'AHU / CRAH / FCU 末端',
      ports: [
        p('in',  '閥前 In',  'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW', 'TCW']),
        p('out', '閥後 Out', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'PCW', 'TCW'])
      ]
    },
    BALANCING_VALVE: {
      cat: 'cat_valve', name: '手動/動態平衡閥', enName: 'Balancing Valve', abbr: 'BV',
      role: 'passthrough', layer: 3, w: CW, h: CH, color: '#64748B', bg: '#F8FAFC', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 15, defaultValvePkg: 'none',
      purpose: '調整並驗證各支路設計流量比例，輔助水力試車 TAB。',
      upstreamHint: '分支管路', downstreamHint: '末端設備',
      ports: [
        p('in',  '進口 In',  'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW', 'TCW']),
        p('out', '出口 Out', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'PCW', 'TCW'])
      ]
    },
    DP_BYPASS_VALVE: {
      cat: 'cat_valve', name: '壓差旁通調節閥', enName: 'DP Bypass Valve', abbr: 'DPV',
      role: 'accessory', layer: 2, w: CW, h: CH, color: '#64748B', bg: '#F8FAFC', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 20, defaultValvePkg: 'none',
      purpose: '末端二通閥關小時維持供回水總管壓差恆定並保護定頻一次泵。',
      upstreamHint: '供水總管旁通口', downstreamHint: '回水總管',
      ports: [
        p('in',  '供水高壓側', 'W', 0, 58, 'BYPASS', 'in',  ['BYPASS', 'CHWS']),
        p('out', '回水低壓側', 'E', W, 58, 'BYPASS', 'out', ['BYPASS', 'CHWR'])
      ]
    },
    Y_STRAINER: {
      cat: 'cat_valve', name: 'Y型/籃式過濾器', enName: 'Y-Strainer / Filter', abbr: 'STR',
      role: 'passthrough', layer: 1, w: CW, h: CH, color: '#475569', bg: '#F8FAFC', common: false,
      defaultKw: 0, defaultDt: 5, defaultEquipDp: 10, defaultValvePkg: 'none',
      purpose: '攔截焊渣與水垢，保護水泵葉輪、板換流道與 CDU 微通道。',
      upstreamHint: '主回水總管', downstreamHint: '水泵 / PHE / CDU',
      ports: [
        p('in',  '進口 In',  'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'CHWR', 'PCW', 'TCW', 'CW']),
        p('out', '出口 Out', 'E', W, 58, 'CHWS', 'out', ['CHWS', 'CHWR', 'PCW', 'TCW', 'CW'])
      ]
    },

    // 07 HVAC & Process Terminals
    AHU: {
      cat: 'cat_terminal', name: '大型空調箱 AHU', enName: 'Air Handling Unit', abbr: 'AHU',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#2563EB', bg: '#EFF6FF', common: true,
      defaultKw: 120, defaultDt: 5, defaultEquipDp: 35, defaultValvePkg: 'std_terminal',
      purpose: '商辦、商場與廠房核心循環空調設備，處理室內冷卻與除濕顯潛熱負荷。',
      upstreamHint: '區域分歧閥組 / 樓層立管', downstreamHint: '系統末端（含回水預留接點）',
      ports: [
        p('chw_in',  'CHWS 供水進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW']),
        p('chw_out', 'CHWR 回水出', 'E', W, 58, 'CHWR', 'out', ['CHWR', 'PCW'])
      ]
    },
    MAU: {
      cat: 'cat_terminal', name: '外氣空調箱 MAU', enName: 'Make-Up Air Unit', abbr: 'MAU',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#047857', bg: '#ECFDF5', common: true,
      defaultKw: 250, defaultDt: 7, defaultEquipDp: 45, defaultValvePkg: 'std_terminal',
      purpose: '無塵室與大型場館外氣深度冷卻除濕，維持正壓並承擔主要潛熱負荷。',
      upstreamHint: '低溫冰水幹線 (LT-CHWS 7°C)', downstreamHint: '冰水回水總管',
      ports: [
        p('chw_in',  'CHWS 供水進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS']),
        p('chw_out', 'CHWR 回水出', 'E', W, 58, 'CHWR', 'out', ['CHWR'])
      ]
    },
    PAU: {
      cat: 'cat_terminal', name: '預冷新風機 PAU', enName: 'Pre-Cooled Air Unit', abbr: 'PAU',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#0F766E', bg: '#F0FDFA', common: false,
      defaultKw: 90, defaultDt: 6, defaultEquipDp: 32, defaultValvePkg: 'std_terminal',
      purpose: '預先處理商辦與商場外氣焓值與濕度，減輕樓層 AHU/FCU 盤管負擔。',
      upstreamHint: '樓層立管 / 分集水器', downstreamHint: '系統末端',
      ports: [
        p('chw_in',  'CHWS 供水進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW']),
        p('chw_out', 'CHWR 回水出', 'E', W, 58, 'CHWR', 'out', ['CHWR', 'PCW'])
      ]
    },
    FCU: {
      cat: 'cat_terminal', name: '小型送風機 FCU', enName: 'Fan Coil Unit', abbr: 'FCU',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#4F46E5', bg: '#EEF2FF', common: true,
      defaultKw: 12, defaultDt: 5, defaultEquipDp: 20, defaultValvePkg: 'std_terminal',
      purpose: '辦公隔間、專櫃店鋪與走廊之分散式末端冷卻單元，設定台數可代表整層群組。',
      upstreamHint: '區分歧閥組 / 樓層支管', downstreamHint: '系統末端',
      ports: [
        p('chw_in',  'CHWS 供水進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'PCW']),
        p('chw_out', 'CHWR 回水出', 'E', W, 58, 'CHWR', 'out', ['CHWR', 'PCW'])
      ]
    },
    DCC: {
      cat: 'cat_terminal', name: '潔淨室乾盤管 DCC', enName: 'Dry Cooling Coil', abbr: 'DCC',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#0369A1', bg: '#F0F9FF', common: true,
      defaultKw: 50, defaultDt: 5, defaultEquipDp: 28, defaultValvePkg: 'std_terminal',
      purpose: '無塵室天花回風通道專用顯熱盤管，須以高於露點之 13°C 冰水運轉防止結露。',
      upstreamHint: '中溫冰水幹線 (MT-CHWS)', downstreamHint: '系統末端',
      ports: [
        p('chw_in',  'MT-CHWS 進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS']),
        p('chw_out', 'MT-CHWR 回', 'E', W, 58, 'CHWR', 'out', ['CHWR'])
      ]
    },
    CRAH: {
      cat: 'cat_terminal', name: '機房空調 CRAH', enName: 'Computer Room Air Handler', abbr: 'CRAH',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#0369A1', bg: '#F0F9FF', common: true,
      defaultKw: 150, defaultDt: 6, defaultEquipDp: 38, defaultValvePkg: 'std_terminal',
      purpose: '資料中心機房大風量高顯熱比冰水空調箱，冷卻高架地板或冷通道氣流。',
      upstreamHint: '高溫冰水環網 / 分區閥組', downstreamHint: '系統末端',
      ports: [
        p('chw_in',  'HT-CHWS 進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS']),
        p('chw_out', 'HT-CHWR 回', 'E', W, 58, 'CHWR', 'out', ['CHWR'])
      ]
    },
    INROW: {
      cat: 'cat_terminal', name: '列間精密空調 InRow', enName: 'In-Row Cooling Unit', abbr: 'IRW',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#2563EB', bg: '#EFF6FF', common: false,
      defaultKw: 45, defaultDt: 6, defaultEquipDp: 30, defaultValvePkg: 'std_terminal',
      purpose: '緊鄰高熱密度伺服器機櫃抽取熱通道氣流冷卻，縮短送風路徑。',
      upstreamHint: '機房區域閥組', downstreamHint: '系統末端',
      ports: [
        p('chw_in',  'CHWS 供水進', 'W', 0, 58, 'CHWS', 'in',  ['CHWS']),
        p('chw_out', 'CHWR 回水出', 'E', W, 58, 'CHWR', 'out', ['CHWR'])
      ]
    },
    PCW_TOOL: {
      cat: 'cat_terminal', name: '製程冷卻機台 PCW', enName: 'Process Cooling Water Load', abbr: 'PCW',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#B45309', bg: '#FFFBEB', common: true,
      defaultKw: 85, defaultDt: 5, defaultEquipDp: 35, defaultValvePkg: 'std_terminal',
      purpose: '晶圓曝光機、蝕刻機與真空泵浦之製程冷卻水負載（由板換 PCW 二次側供應）。',
      upstreamHint: 'PHE 板式熱交換二次側 (PCW)', downstreamHint: 'PCW 回水總管',
      ports: [
        p('pcw_in',  'PCW 供水進', 'W', 0, 58, 'PCW', 'in',  ['PCW', 'CHWS']),
        p('pcw_out', 'PCW 回水出', 'E', W, 58, 'PCW', 'out', ['PCW', 'CHWR'])
      ]
    },

    // 08 Data Center Liquid Cooling
    CDU: {
      cat: 'cat_dc_liq', name: '液冷分配單元 CDU', enName: 'Coolant Distribution Unit', abbr: 'CDU',
      role: 'hx', layer: 2, w: CW, h: CH, color: '#0E7490', bg: '#ECFEFF', common: true,
      defaultKw: 0, defaultDt: 7, defaultSecDt: 7, defaultEquipDp: 55, defaultValvePkg: 'chiller_kit',
      purpose: '隔離 Facility Water (一次冰水) 與高純度 Technology Water (二次液冷)，內建雙冗餘泵與板換。',
      upstreamHint: '一次側高溫冰水 (CHWS 12–18°C)', downstreamHint: 'Rack Manifold / 液冷機櫃 (TCW 紫色迴路)',
      ports: [
        p('fws_in',  '一次側 FWS 冰水進', 'W', 0,  46, 'CHWS', 'in',  ['CHWS']),
        p('fwr_out', '一次側 FWR 冰水回', 'W', 0,  80, 'CHWR', 'out', ['CHWR']),
        p('tcs_out', '二次側 TCS 液冷供', 'E', W,  46, 'TCW',  'out', ['TCW']),
        p('tcr_in',  '二次側 TCR 液冷回', 'E', W,  80, 'TCW',  'in',  ['TCW'])
      ]
    },
    RACK_MANIFOLD: {
      cat: 'cat_dc_liq', name: '機櫃分水歧管 RackManifold', enName: 'Liquid Rack Manifold', abbr: 'RMF',
      role: 'distribution', layer: 3, w: CW, h: CH, color: '#7C3AED', bg: '#F5F3FF', common: true,
      defaultKw: 0, defaultDt: 7, defaultEquipDp: 15, defaultValvePkg: 'simple_iso',
      purpose: '將 CDU 送出之二次液冷液體分配至整列 AI 液冷機櫃快拆接頭。',
      upstreamHint: 'CDU 二次側供水 (TCW)', downstreamHint: 'AI 液冷機櫃 / 冷板迴路',
      ports: [
        p('tcw_in', 'TCW 液冷進 In', 'W', 0, 58, 'TCW', 'in',  ['TCW']),
        p('br_1',   '機櫃支路 1',    'E', W, 36, 'TCW', 'out', ['TCW']),
        p('br_2',   '機櫃支路 2',    'E', W, 58, 'TCW', 'out', ['TCW']),
        p('br_3',   '機櫃支路 3',    'E', W, 80, 'TCW', 'out', ['TCW'])
      ]
    },
    LIQUID_RACK: {
      cat: 'cat_dc_liq', name: 'AI 液冷機櫃 ColdPlate', enName: 'Direct-to-Chip Liquid Rack', abbr: 'DLC',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#6D28D9', bg: '#F5F3FF', common: true,
      defaultKw: 100, defaultDt: 7, defaultEquipDp: 45, defaultValvePkg: 'std_terminal',
      purpose: '單櫃 80–130 kW AI GPU 直接液冷冷板迴路，依 CDU 二次側 ΔT 計算精準流量。',
      upstreamHint: 'Rack Manifold / CDU 二次側 (TCW)', downstreamHint: '液冷回水歧管',
      ports: [
        p('tcw_in',  'TCS 液冷進', 'W', 0, 58, 'TCW', 'in',  ['TCW']),
        p('tcw_out', 'TCR 液冷回', 'E', W, 58, 'TCW', 'out', ['TCW'])
      ]
    },
    RDHX: {
      cat: 'cat_dc_liq', name: '機櫃背門熱交換 RDHx', enName: 'Rear Door Heat Exchanger', abbr: 'RDHx',
      role: 'terminal', layer: 4, w: CW, h: CH, color: '#4F46E5', bg: '#EEF2FF', common: false,
      defaultKw: 40, defaultDt: 6, defaultEquipDp: 28, defaultValvePkg: 'std_terminal',
      purpose: '直接於伺服器機櫃背門進行熱中和，不佔用機房地板面積並降低通道熱斑。',
      upstreamHint: '機房高溫冰水 (CHWS) 或二次液冷 (TCW)', downstreamHint: '系統末端',
      ports: [
        p('in',  '冷媒水進 In', 'W', 0, 58, 'CHWS', 'in',  ['CHWS', 'TCW']),
        p('out', '冷媒水回 Out','E', W, 58, 'CHWR', 'out', ['CHWR', 'TCW'])
      ]
    }
  };

  // ── v9 設備細部設計參數 ─────────────────────────────────────
  // supT 供水溫 °C · cop 設計 COP (kW冷/kW電) · waterCooled 有冷凝器冷卻水
  // eta 泵效率 · approach 板換趨近溫差 · secDp 二次側內阻 kPa · holdMin 水槽滯留時間
  const DETAIL = {
    CENTRIFUGAL_CHILLER: { supT: 7,  cop: 6.2, waterCooled: true },
    SCREW_CHILLER:       { supT: 7,  cop: 5.6, waterCooled: true },
    AIR_CHILLER:         { supT: 7,  cop: 3.2 },
    MT_CHILLER:          { supT: 13, cop: 7.2, waterCooled: true },
    HT_CHILLER:          { supT: 12, cop: 7.8, waterCooled: true },
    DRY_COOLER:          { supT: 12, cop: 28 },   // 並聯自然冷卻：外氣夠低時可達系統供水溫
    HEAT_PUMP:           { supT: 7,  cop: 4.6 },
    ICE_TANK:            { supT: 7 },             // 融冰側經混水閥調至系統供水溫
    COOLING_TOWER:       { cwSupT: 32, staticLiftM: 5 }, // staticLiftM 集水盤到噴頭的靜揚程
    CW_PUMP: { eta: 0.78, suctionHeadM: 1.5, npshrM: 3.5 },
    PRI_PUMP: { eta: 0.75 }, SEC_PUMP: { eta: 0.75 }, VFD_PUMP: { eta: 0.78 }, CDU_PUMP: { eta: 0.70 },
    PHE:           { approach: 1.5, secDp: 40 },
    SHELL_TUBE_HX: { approach: 3.0, secDp: 35 },
    CDU:           { approach: 2.0, secDp: 60 },
    BUFFER_TANK:   { holdMin: 5 },
    EXP_TANK:      { fillKpa: 150, maxKpa: 300, maxT: 30 } // 初充壓力、最高運轉壓力 (錶壓)、停機最高水溫
  };
  Object.entries(DETAIL).forEach(([k, v]) => { if (EQUIP_DEFS[k]) Object.assign(EQUIP_DEFS[k], v); });
  Object.values(EQUIP_DEFS).forEach(d => { if (d.cat === 'cat_valve') d.hidden = true; });

  // 解耦點：上游揚程追溯到此即停止 (一次/二次側分界)
  const DECOUPLERS = new Set(['HYD_SEP', 'BUFFER_TANK']);

  // ── v10 節點幾何：接口數可變 (集管類) + 詳細/精簡兩種卡片 ──────────
  const VIEW = { compact: false };
  const OUTS = {
    SUPPLY_HEADER: { prefix: 'branch_', base: 3 }, MANIFOLD: { prefix: 'br_', base: 3 },
    RACK_MANIFOLD: { prefix: 'br_', base: 3 }, RISER: { prefix: 'top_', base: 2 }
  };
  const MAX_OUTS = 24;
  const CPW = 192, CPH = 64;
  // 設備規格複製／繼承／合併單一來源（避免漏抄欄位）
  const SPEC_KEYS = ['kw', 'dt', 'equipDpKpa', 'supT', 'cop', 'capRt', 'eta', 'headM', 'suctionHeadM', 'npshrM', 'approach', 'secDpKpa', 'cwDt', 'cwSupT', 'condDpKpa', 'staticLiftM', 'fillKpa', 'maxKpa', 'maxT', 'volM3', 'trimDp'];

  function outCount(node) {
    const o = OUTS[node.type];
    return o ? Math.min(MAX_OUTS, Math.max(1, Math.round(Number(node.outs)) || o.base)) : 0;
  }
  function getSize(node) {
    const k = outCount(node);
    if (VIEW.compact) return { w: CPW, h: Math.max(CPH, k ? 20 + k * 18 : 0) };
    return { w: CW, h: Math.max(CH, k ? 48 + k * 26 : 0) };
  }
  function getPorts(node) {
    const def = EQUIP_DEFS[node.type] || EQUIP_DEFS.AHU;
    const o = OUTS[node.type];
    const { w, h } = getSize(node);
    const fit = pt => ({
      ...pt,
      x: pt.dir === 'E' ? w : (pt.dir === 'W' ? 0 : Math.round(pt.x * w / CW)),
      y: pt.dir === 'S' ? h : (pt.dir === 'N' ? 0 : Math.round(pt.y * h / CH))
    });
    if (!o) return def.ports.map(fit);
    const list = def.ports.filter(pt => pt.flowDir !== 'out').map(fit);
    const tpl = def.ports.find(pt => pt.flowDir === 'out');
    const k = outCount(node);
    const top = VIEW.compact ? 10 : 36, bot = h - (VIEW.compact ? 10 : 12);
    for (let i = 1; i <= k; i++) {
      list.push({ ...tpl, id: o.prefix + i, name: tpl.name.replace(/\s*\d+$/, '') + ' ' + i, x: w, y: Math.round(top + (bot - top) * (i - 0.5) / k) });
    }
    return list;
  }
  // 並聯運轉台數 (一張卡代表 N 台同型設備)
  const canGroup = def => !!def && (def.role === 'source' || def.role === 'hx' || def.role === 'terminal' || def.cat === 'cat_pump' || def.abbr === 'CT');
  const hasStandby = def => canGroup(def) && def.role !== 'terminal';
  const dutyUnits = n => canGroup(EQUIP_DEFS[n.type]) ? Math.max(1, Math.round(Number(n.qty) || 1)) : 1;
  const standbyUnits = n => hasStandby(EQUIP_DEFS[n.type]) ? Math.max(0, Math.round(Number(n.standby) || 0)) : 0;

  global.HF_EQUIP = {
    VIEW, OUTS, MAX_OUTS, SPEC_KEYS, outCount, getSize, getPorts, canGroup, hasStandby, dutyUnits, standbyUnits,
    FLUIDS, fluidAt, pickMotor, motorText,
    MATERIALS,
    PIPE_SIZES,
    IEC_MOTORS,
    LOOP_SYSTEMS,
    VALVE_PACKAGES,
    CATEGORIES,
    EQUIP_DEFS,
    DECOUPLERS,
    NODE_W: CW,
    NODE_H: CH
  };
})(typeof window !== 'undefined' ? window : globalThis);
