(function (global) {
  'use strict';

  // 共用拓樸建構器：自動建立完整設備預設值、閥件、所屬區域 (zone) 與合法管線連線
  function buildSpec(spec) {
    const D = global.HF_EQUIP, O = global.HF_OPS, TRIM = global.HF_TRIM;
    const st = { nodes: [], pipes: [] };
    (spec.nodes || []).forEach(([id, type, tag, o = {}], i) => {
      const d = D.EQUIP_DEFS[type];
      if (!d) return;
      st.nodes.push({
        id, type, tag, x: 0, y: i * 60,
        qty: 1, kw: d.defaultKw, dt: d.defaultDt, equipDpKpa: d.defaultEquipDp,
        trim: TRIM.getTrim({}, d),
        ...o
      });
    });
    (spec.links || []).forEach(([a, b, len, extra]) => {
      const p = O.link(st, a, b);
      if (p) {
        if (len != null) p.lengthM = len;
        if (extra) Object.assign(p, extra);
      }
    });
    st.nodes.forEach(n => O.tidyPorts(st, n.id));
    return st;
  }

  const OFFICE_SPEC = {
    nodes: [
      // 屋頂冷卻塔區 (3 座獨立塔，2 運 1 備)
      ['ct1', 'COOLING_TOWER', 'CT-01', { zone: '屋頂冷卻塔區', cwSupT: 32, staticLiftM: 5 }],
      ['ct2', 'COOLING_TOWER', 'CT-02', { zone: '屋頂冷卻塔區', cwSupT: 32, staticLiftM: 5 }],
      ['ct3', 'COOLING_TOWER', 'CT-03', { zone: '屋頂冷卻塔區', cwSupT: 32, staticLiftM: 5, isStandby: true }],
      // B2F 冰水主機房
      ['cwp1', 'CW_PUMP', 'CWP-01', { zone: 'B2F 冰水主機房' }],
      ['cwp2', 'CW_PUMP', 'CWP-02', { zone: 'B2F 冰水主機房' }],
      ['cwp3', 'CW_PUMP', 'CWP-03', { zone: 'B2F 冰水主機房', isStandby: true }],
      ['ch1', 'CENTRIFUGAL_CHILLER', 'CH-01', { zone: 'B2F 冰水主機房', capRt: 450, dt: 5 }],
      ['ch2', 'CENTRIFUGAL_CHILLER', 'CH-02', { zone: 'B2F 冰水主機房', capRt: 450, dt: 5 }],
      ['ch3', 'CENTRIFUGAL_CHILLER', 'CH-03', { zone: 'B2F 冰水主機房', capRt: 450, dt: 5, isStandby: true }],
      ['chp1', 'PRI_PUMP', 'CHWP-01', { zone: 'B2F 冰水主機房' }],
      ['chp2', 'PRI_PUMP', 'CHWP-02', { zone: 'B2F 冰水主機房' }],
      ['chp3', 'PRI_PUMP', 'CHWP-03', { zone: 'B2F 冰水主機房', isStandby: true }],
      ['hyd1', 'HYD_SEP', 'HYD-01', { zone: 'B2F 冰水主機房' }],
      ['ads1', 'AIR_DIRT_SEP', 'ADS-01', { zone: 'B2F 冰水主機房' }],
      ['exp1', 'EXP_TANK', 'EXP-01', { zone: 'B2F 冰水主機房' }],
      ['muw1', 'MAKEUP_UNIT', 'MUW-01', { zone: 'B2F 冰水主機房' }],
      ['schp_lm', 'SEC_PUMP', 'SCHP-低中區', { zone: 'B2F 冰水主機房', qty: 2, standby: 1 }],
      ['schp_hi', 'SEC_PUMP', 'SCHP-高區一次', { zone: 'B2F 冰水主機房', qty: 1, standby: 1 }],
      ['hdr', 'SUPPLY_HEADER', 'HDR-MAIN', { zone: 'B2F 冰水主機房', outs: 3 }],
      // 低區 1F–10F
      ['ris_l', 'RISER', 'RIS-低區', { zone: '低區 1F–10F', outs: 4 }],
      ['pau_l', 'PAU', 'PAU-低區外氣', { zone: '低區 1F–10F', qty: 2, kw: 95, dt: 5 }],
      ['ahu_lob', 'AHU', 'AHU-1F大廳', { zone: '低區 1F–10F', qty: 2, kw: 120, dt: 5 }],
      ['ahu_l', 'AHU', 'AHU-2~10F', { zone: '低區 1F–10F', qty: 4, kw: 110, dt: 5 }],
      ['fcu_l', 'FCU', 'FCU-低區辦公', { zone: '低區 1F–10F', qty: 28, kw: 11, dt: 5 }],
      // 中區 11F–18F
      ['ris_m', 'RISER', 'RIS-中區', { zone: '中區 11F–18F', outs: 4 }],
      ['pau_m', 'PAU', 'PAU-中區外氣', { zone: '中區 11F–18F', qty: 2, kw: 90, dt: 5 }],
      ['ahu_m', 'AHU', 'AHU-11~18F', { zone: '中區 11F–18F', qty: 4, kw: 105, dt: 5 }],
      ['ahu_conf', 'AHU', 'AHU-國際會議', { zone: '中區 11F–18F', qty: 2, kw: 85, dt: 5 }],
      ['fcu_m', 'FCU', 'FCU-中區辦公', { zone: '中區 11F–18F', qty: 24, kw: 11, dt: 5 }],
      // 高區 19F–30F (板換減壓隔離)
      ['phe_h', 'PHE', 'PHE-高區', { zone: '高區 19F–30F (板換減壓)', qty: 2, standby: 1, dt: 5, approach: 1.5 }],
      ['chp_h', 'SEC_PUMP', 'CHWP-高區', { zone: '高區 19F–30F (板換減壓)', qty: 2, standby: 1 }],
      ['ris_h', 'RISER', 'RIS-高區', { zone: '高區 19F–30F (板換減壓)', outs: 4 }],
      ['pau_h', 'PAU', 'PAU-高區外氣', { zone: '高區 19F–30F (板換減壓)', qty: 2, kw: 95, dt: 5 }],
      ['ahu_h', 'AHU', 'AHU-19~28F', { zone: '高區 19F–30F (板換減壓)', qty: 4, kw: 115, dt: 5 }],
      ['fcu_h', 'FCU', 'FCU-高區辦公', { zone: '高區 19F–30F (板換減壓)', qty: 24, kw: 12, dt: 5 }],
      ['ahu_exec', 'AHU', 'AHU-30F行政層', { zone: '高區 19F–30F (板換減壓)', qty: 2, kw: 90, dt: 5 }]
    ],
    links: [
      ['ct1', 'cwp1', 28], ['ct2', 'cwp2', 28], ['ct3', 'cwp3', 28],
      ['cwp1', 'ch1', 22], ['cwp2', 'ch2', 22], ['cwp3', 'ch3', 22],
      ['ch1', 'chp1', 8], ['ch2', 'chp2', 8], ['ch3', 'chp3', 8],
      ['chp1', 'hyd1', 10], ['chp2', 'hyd1', 10], ['chp3', 'hyd1', 10],
      ['hyd1', 'ads1', 6], ['exp1', 'ads1', 4], ['muw1', 'ads1', 4],
      ['ads1', 'schp_lm', 10], ['ads1', 'schp_hi', 12],
      ['schp_lm', 'hdr', 8], ['schp_hi', 'phe_h', 65],
      ['hdr', 'ris_l', 28], ['hdr', 'ris_m', 58],
      ['ris_l', 'pau_l', 22], ['ris_l', 'ahu_lob', 18], ['ris_l', 'ahu_l', 32], ['ris_l', 'fcu_l', 40],
      ['ris_m', 'pau_m', 28], ['ris_m', 'ahu_m', 38], ['ris_m', 'ahu_conf', 30], ['ris_m', 'fcu_m', 46],
      ['phe_h', 'chp_h', 6], ['chp_h', 'ris_h', 48],
      ['ris_h', 'pau_h', 24], ['ris_h', 'ahu_h', 36], ['ris_h', 'fcu_h', 48], ['ris_h', 'ahu_exec', 56]
    ]
  };

  const MALL_SPEC = {
    nodes: [
      ['ct', 'COOLING_TOWER', 'CT-01~03', { zone: '屋頂冷卻塔區', qty: 2, standby: 1, cwSupT: 32, staticLiftM: 5 }],
      ['cwp', 'CW_PUMP', 'CWP-01~03', { zone: '屋頂冷卻塔區', qty: 2, standby: 1 }],
      ['ch1', 'CENTRIFUGAL_CHILLER', 'CH-01', { zone: 'B3F 儲冰主機房', capRt: 450, dt: 6 }],
      ['ch2', 'CENTRIFUGAL_CHILLER', 'CH-02', { zone: 'B3F 儲冰主機房', capRt: 450, dt: 6 }],
      ['ch3', 'CENTRIFUGAL_CHILLER', 'CH-03 (備)', { zone: 'B3F 儲冰主機房', capRt: 450, dt: 6, isStandby: true }],
      ['ice1', 'ICE_TANK', 'ICE-01', { zone: 'B3F 儲冰主機房', capRt: 400, dt: 6 }],
      ['ice2', 'ICE_TANK', 'ICE-02', { zone: 'B3F 儲冰主機房', capRt: 400, dt: 6 }],
      ['chp1', 'PRI_PUMP', 'CHWP-01', { zone: 'B3F 儲冰主機房' }],
      ['chp2', 'PRI_PUMP', 'CHWP-02', { zone: 'B3F 儲冰主機房' }],
      ['chp3', 'PRI_PUMP', 'CHWP-03 (備)', { zone: 'B3F 儲冰主機房', isStandby: true }],
      ['chp_i1', 'PRI_PUMP', 'CHWP-ICE1', { zone: 'B3F 儲冰主機房' }],
      ['chp_i2', 'PRI_PUMP', 'CHWP-ICE2', { zone: 'B3F 儲冰主機房' }],
      ['hdr_p', 'SUPPLY_HEADER', 'HDR-一次側', { zone: 'B3F 儲冰主機房', outs: 1 }],
      ['bft', 'BUFFER_TANK', 'BFT-MIX', { zone: 'B3F 儲冰主機房' }],
      ['ads', 'AIR_DIRT_SEP', 'ADS-01', { zone: 'B3F 儲冰主機房' }],
      ['exp', 'EXP_TANK', 'EXP-01', { zone: 'B3F 儲冰主機房' }],
      ['muw', 'MAKEUP_UNIT', 'MUW-01', { zone: 'B3F 儲冰主機房' }],
      ['sp_at', 'SEC_PUMP', 'SCHP-中庭影城', { zone: 'B3F 儲冰主機房', qty: 2, standby: 1 }],
      ['sp_fb', 'SEC_PUMP', 'SCHP-餐飲', { zone: 'B3F 儲冰主機房', qty: 2, standby: 1 }],
      ['sp_rt', 'SEC_PUMP', 'SCHP-專櫃', { zone: 'B3F 儲冰主機房', qty: 2, standby: 1 }],
      ['z_at', 'MANIFOLD', 'ZMV-中庭影城', { zone: '挑空中庭與影城', outs: 5 }],
      ['ahu_at1', 'AHU', 'AHU-挑空中庭', { zone: '挑空中庭與影城', qty: 4, kw: 160, dt: 6 }],
      ['ahu_at2', 'AHU', 'AHU-IMAX影廳', { zone: '挑空中庭與影城', qty: 2, kw: 140, dt: 6 }],
      ['ahu_at3', 'AHU', 'AHU-一般影廳', { zone: '挑空中庭與影城', qty: 4, kw: 95, dt: 6 }],
      ['pau_at', 'PAU', 'PAU-中庭外氣', { zone: '挑空中庭與影城', qty: 3, kw: 115, dt: 6 }],
      ['fcu_at', 'FCU', 'FCU-售票走廊', { zone: '挑空中庭與影城', qty: 18, kw: 10, dt: 6 }],
      ['z_fb', 'MANIFOLD', 'ZMV-美食餐飲', { zone: '美食餐飲區', outs: 4 }],
      ['ahu_fb1', 'AHU', 'AHU-美食廣場', { zone: '美食餐飲區', qty: 4, kw: 145, dt: 6 }],
      ['pau_fb', 'PAU', 'PAU-廚房補氣', { zone: '美食餐飲區', qty: 3, kw: 130, dt: 6 }],
      ['ahu_fb2', 'AHU', 'AHU-主題餐廳', { zone: '美食餐飲區', qty: 3, kw: 110, dt: 6 }],
      ['fcu_fb', 'FCU', 'FCU-餐飲包廂', { zone: '美食餐飲區', qty: 20, kw: 12, dt: 6 }],
      ['z_rt', 'MANIFOLD', 'ZMV-百貨專櫃', { zone: '百貨專櫃區', outs: 5 }],
      ['ahu_rt1', 'AHU', 'AHU-B1超市', { zone: '百貨專櫃區', qty: 3, kw: 120, dt: 6 }],
      ['ahu_rt2', 'AHU', 'AHU-1~3F精品', { zone: '百貨專櫃區', qty: 4, kw: 130, dt: 6 }],
      ['ahu_rt3', 'AHU', 'AHU-4~6F流行', { zone: '百貨專櫃區', qty: 4, kw: 120, dt: 6 }],
      ['pau_rt', 'PAU', 'PAU-商場外氣', { zone: '百貨專櫃區', qty: 2, kw: 110, dt: 6 }],
      ['fcu_rt', 'FCU', 'FCU-專櫃店鋪', { zone: '百貨專櫃區', qty: 42, kw: 10, dt: 6 }]
    ],
    links: [
      ['ct', 'cwp', 24], ['cwp', 'ch1', 20], ['cwp', 'ch2', 24], ['cwp', 'ch3', 28],
      ['ch1', 'chp1', 8], ['ch2', 'chp2', 8], ['ch3', 'chp3', 8],
      ['ice1', 'chp_i1', 8], ['ice2', 'chp_i2', 8],
      ['chp1', 'hdr_p', 10], ['chp2', 'hdr_p', 10], ['chp3', 'hdr_p', 10],
      ['chp_i1', 'hdr_p', 12], ['chp_i2', 'hdr_p', 12], ['hdr_p', 'bft', 6],
      ['bft', 'ads', 6], ['exp', 'ads', 4], ['muw', 'ads', 4],
      ['ads', 'sp_at', 10], ['ads', 'sp_fb', 10], ['ads', 'sp_rt', 10],
      ['sp_at', 'z_at', 38], ['sp_fb', 'z_fb', 45], ['sp_rt', 'z_rt', 32],
      ['z_at', 'ahu_at1', 28], ['z_at', 'ahu_at2', 42], ['z_at', 'ahu_at3', 50], ['z_at', 'pau_at', 34], ['z_at', 'fcu_at', 46],
      ['z_fb', 'ahu_fb1', 26], ['z_fb', 'pau_fb', 34], ['z_fb', 'ahu_fb2', 40], ['z_fb', 'fcu_fb', 48],
      ['z_rt', 'ahu_rt1', 22], ['z_rt', 'ahu_rt2', 36], ['z_rt', 'ahu_rt3', 52], ['z_rt', 'pau_rt', 30], ['z_rt', 'fcu_rt', 60]
    ]
  };

  const CLEANROOM_SPEC = {
    nodes: [
      // LT 7°C 系統
      ['ct_lt', 'COOLING_TOWER', 'CT-LT', { zone: 'LT 低溫冰水機房 (7°C)', qty: 2, standby: 1, cwSupT: 32, staticLiftM: 5 }],
      ['cwp_lt', 'CW_PUMP', 'CWP-LT', { zone: 'LT 低溫冰水機房 (7°C)', qty: 2, standby: 1 }],
      ['ch_lt1', 'CENTRIFUGAL_CHILLER', 'CH-LT01', { zone: 'LT 低溫冰水機房 (7°C)', capRt: 600, dt: 6 }],
      ['ch_lt2', 'CENTRIFUGAL_CHILLER', 'CH-LT02', { zone: 'LT 低溫冰水機房 (7°C)', capRt: 600, dt: 6 }],
      ['ch_lt3', 'CENTRIFUGAL_CHILLER', 'CH-LT03', { zone: 'LT 低溫冰水機房 (7°C)', capRt: 600, dt: 6, isStandby: true }],
      ['pl_1', 'PRI_PUMP', 'CHWP-LT1', { zone: 'LT 低溫冰水機房 (7°C)' }],
      ['pl_2', 'PRI_PUMP', 'CHWP-LT2', { zone: 'LT 低溫冰水機房 (7°C)' }],
      ['pl_3', 'PRI_PUMP', 'CHWP-LT3', { zone: 'LT 低溫冰水機房 (7°C)', isStandby: true }],
      ['ads_lt', 'AIR_DIRT_SEP', 'ADS-LT', { zone: 'LT 低溫冰水機房 (7°C)' }],
      ['exp_lt', 'EXP_TANK', 'EXP-LT', { zone: 'LT 低溫冰水機房 (7°C)' }],
      ['hdr_lt', 'SUPPLY_HEADER', 'HDR-LT', { zone: '外氣空調 MAU 區', outs: 5 }],
      ...Array.from({ length: 5 }, (_, i) => ['mau' + i, 'MAU', `MAU-0${i + 1}`, { zone: '外氣空調 MAU 區', qty: 1, kw: 550, dt: 6 }]),
      // MT 13°C 系統
      ['ct_mt', 'COOLING_TOWER', 'CT-MT', { zone: 'MT 中溫冰水機房 (13°C)', qty: 3, standby: 1, cwSupT: 32, staticLiftM: 5 }],
      ['cwp_mt', 'CW_PUMP', 'CWP-MT', { zone: 'MT 中溫冰水機房 (13°C)', qty: 3, standby: 1 }],
      ['mch', 'MT_CHILLER', 'MCH-01~04', { zone: 'MT 中溫冰水機房 (13°C)', qty: 3, standby: 1, capRt: 600, dt: 5 }],
      ['mhp', 'PRI_PUMP', 'CHWP-MT', { zone: 'MT 中溫冰水機房 (13°C)', qty: 3, standby: 1 }],
      ['bft_mt', 'BUFFER_TANK', 'BFT-MT', { zone: 'MT 中溫冰水機房 (13°C)' }],
      ['exp_mt', 'EXP_TANK', 'EXP-MT', { zone: 'MT 中溫冰水機房 (13°C)' }],
      ['muw_mt', 'MAKEUP_UNIT', 'MUW-MT', { zone: 'MT 中溫冰水機房 (13°C)' }],
      ['msp', 'SEC_PUMP', 'SCHP-MT', { zone: 'MT 中溫冰水機房 (13°C)', qty: 3, standby: 1 }],
      ['hdr_mt', 'SUPPLY_HEADER', 'HDR-MT', { zone: 'MT 中溫冰水機房 (13°C)', outs: 4 }],
      // PCW 隔離製程冷卻水
      ['phe_pcw', 'PHE', 'PHE-PCW', { zone: '製程冷卻水 PCW 隔離區', qty: 2, standby: 1, dt: 5, approach: 1.5 }],
      ['pcp', 'SEC_PUMP', 'PCWP-01~03', { zone: '製程冷卻水 PCW 隔離區', qty: 2, standby: 1 }],
      ['hdr_pcw', 'SUPPLY_HEADER', 'HDR-PCW', { zone: '製程冷卻水 PCW 隔離區', outs: 4 }],
      ['pt0', 'PCW_TOOL', 'TOOL-ETCH', { zone: '製程冷卻水 PCW 隔離區', qty: 10, kw: 55, dt: 5 }],
      ['pt1', 'PCW_TOOL', 'TOOL-LITHO', { zone: '製程冷卻水 PCW 隔離區', qty: 6, kw: 75, dt: 5 }],
      ['pt2', 'PCW_TOOL', 'TOOL-CVD', { zone: '製程冷卻水 PCW 隔離區', qty: 8, kw: 50, dt: 5 }],
      ['pt3', 'PCW_TOOL', 'TOOL-PUMP', { zone: '製程冷卻水 PCW 隔離區', qty: 16, kw: 28, dt: 5 }],
      // FAB Bay A–C 乾盤管群
      ...['A', 'B', 'C'].flatMap(b => [
        ['z' + b, 'MANIFOLD', `BAY-${b} 乾盤管`, { zone: `FAB Bay-${b} 乾盤管`, outs: 3 }],
        ...[1, 2, 3].map(i => [`d${b}${i}`, 'DCC', `DCC-${b}${i}`, { zone: `FAB Bay-${b} 乾盤管`, qty: 8, kw: 45, dt: 5 }])
      ])
    ],
    links: [
      ['ct_lt', 'cwp_lt', 26], ['cwp_lt', 'ch_lt1', 18], ['cwp_lt', 'ch_lt2', 22], ['cwp_lt', 'ch_lt3', 26],
      ['ch_lt1', 'pl_1', 8], ['ch_lt2', 'pl_2', 8], ['ch_lt3', 'pl_3', 8],
      ['pl_1', 'ads_lt', 12], ['pl_2', 'ads_lt', 12], ['pl_3', 'ads_lt', 12], ['exp_lt', 'ads_lt', 4],
      ['ads_lt', 'hdr_lt', 10],
      ...Array.from({ length: 5 }, (_, i) => ['hdr_lt', 'mau' + i, 45 + i * 12]),
      ['ct_mt', 'cwp_mt', 24], ['cwp_mt', 'mch', 22], ['mch', 'mhp', 8], ['mhp', 'bft_mt', 15],
      ['exp_mt', 'bft_mt', 4], ['muw_mt', 'bft_mt', 4], ['bft_mt', 'msp', 8], ['msp', 'hdr_mt', 14],
      ['hdr_mt', 'phe_pcw', 32], ['phe_pcw', 'pcp', 6], ['pcp', 'hdr_pcw', 36],
      ['hdr_pcw', 'pt0', 26], ['hdr_pcw', 'pt1', 38], ['hdr_pcw', 'pt2', 48], ['hdr_pcw', 'pt3', 58],
      ...['A', 'B', 'C'].flatMap((b, k) => [
        ['hdr_mt', 'z' + b, 45 + k * 20],
        ...[1, 2, 3].map(i => ['z' + b, `d${b}${i}`, 18 + i * 10])
      ])
    ]
  };

  const DATACENTER_SPEC = {
    nodes: [
      ['ct', 'COOLING_TOWER', 'CT-01~04', { zone: '冷卻塔與主機房', qty: 3, standby: 1, cwSupT: 32, staticLiftM: 6 }],
      ['cwp', 'CW_PUMP', 'CWP-01~04', { zone: '冷卻塔與主機房', qty: 3, standby: 1 }],
      ['hch', 'HT_CHILLER', 'HTCH-01~04', { zone: '冷卻塔與主機房', qty: 3, standby: 1, capRt: 900, dt: 6 }],
      ['fc', 'DRY_COOLER', 'FC-DRY', { zone: '冷卻塔與主機房', isStandby: true, qty: 1, dt: 6 }],
      ['chp', 'PRI_PUMP', 'CHWP-01~04', { zone: '冷卻塔與主機房', qty: 3, standby: 1 }],
      ['bft', 'BUFFER_TANK', 'BFT-5min', { zone: '應急蓄冷與二次泵站' }],
      ['ads', 'AIR_DIRT_SEP', 'ADS-01', { zone: '應急蓄冷與二次泵站' }],
      ['exp', 'EXP_TANK', 'EXP-01', { zone: '應急蓄冷與二次泵站' }],
      ['muw', 'MAKEUP_UNIT', 'MUW-01', { zone: '應急蓄冷與二次泵站' }],
      ['scp', 'SEC_PUMP', 'SCHP-01~04', { zone: '應急蓄冷與二次泵站', qty: 3, standby: 1 }],
      ['hdr', 'SUPPLY_HEADER', 'HDR-RING', { zone: '應急蓄冷與二次泵站', outs: 3 }],
      // Hall-A 氣冷機房
      ['za', 'MANIFOLD', 'HALL-A 氣冷', { zone: 'Hall-A 氣冷機房', outs: 6 }],
      ...Array.from({ length: 4 }, (_, i) => ['cr' + i, 'CRAH', `CRAH-A${i + 1}`, { zone: 'Hall-A 氣冷機房', qty: 2, kw: 160, dt: 6 }]),
      ['ir1', 'INROW', 'INROW-A1', { zone: 'Hall-A 氣冷機房', qty: 6, kw: 45, dt: 6 }],
      ['ir2', 'INROW', 'INROW-A2', { zone: 'Hall-A 氣冷機房', qty: 6, kw: 45, dt: 6 }],
      // Hall-B AI 液冷機房 (CDU + DLC + RDHx)
      ['zb', 'MANIFOLD', 'HALL-B 液冷', { zone: 'Hall-B AI 液冷機房', outs: 4 }],
      ...Array.from({ length: 4 }, (_, i) => [
        ['cdu' + i, 'CDU', `CDU-AI0${i + 1}`, { zone: 'Hall-B AI 液冷機房', dt: 7, approach: 2 }],
        ['rmf' + i, 'RACK_MANIFOLD', `RMF-GPU${i + 1}`, { zone: 'Hall-B AI 液冷機房', outs: 2 }],
        ['dlc' + i, 'LIQUID_RACK', `DLC-ROW${i + 1}`, { zone: 'Hall-B AI 液冷機房', qty: 8, kw: 110, dt: 7 }],
        ['rdh' + i, 'RDHX', `RDHx-ROW${i + 1}`, { zone: 'Hall-B AI 液冷機房', qty: 6, kw: 40, dt: 6 }]
      ]).flat()
    ],
    links: [
      ['ct', 'cwp', 22], ['cwp', 'hch', 24], ['hch', 'chp', 8], ['chp', 'bft', 14], ['fc', 'bft', 20],
      ['bft', 'ads', 6], ['exp', 'ads', 4], ['muw', 'ads', 4], ['ads', 'scp', 10], ['scp', 'hdr', 12],
      ['hdr', 'za', 48], ['hdr', 'zb', 64],
      ...Array.from({ length: 4 }, (_, i) => ['za', 'cr' + i, 18 + i * 10]),
      ['za', 'ir1', 36], ['za', 'ir2', 44],
      ...Array.from({ length: 4 }, (_, i) => [
        ['zb', 'cdu' + i, 20 + i * 12],
        ['cdu' + i, 'rmf' + i, 16],
        ['rmf' + i, 'dlc' + i, 14],
        ['rmf' + i, 'rdh' + i, 18]
      ]).flat()
    ]
  };

  const SCENARIOS = {
    office: {
      name: '超高層商辦大樓冰水系統',
      short: '一般大樓',
      tempBasis: 'CHW 7 / 12°C · 一二次泵 + 高區減壓板換',
      diversity: 0.85,
      redundancy: '2+1',
      fluidKey: 'water',
      tankMode: 'expansion',
      recommended: ['CENTRIFUGAL_CHILLER', 'AIR_CHILLER', 'COOLING_TOWER', 'CW_PUMP', 'PRI_PUMP', 'SEC_PUMP', 'HYD_SEP', 'AIR_DIRT_SEP', 'EXP_TANK', 'MAKEUP_UNIT', 'SUPPLY_HEADER', 'RISER', 'MANIFOLD', 'PHE', 'AHU', 'PAU', 'FCU'],
      template: () => buildSpec(OFFICE_SPEC)
    },
    mall: {
      name: '大型複合商場儲冰空調系統',
      short: '商場百貨',
      tempBasis: 'CHW 7 / 13°C · 雙冷源儲冰 + 3 區二次泵',
      diversity: 0.90,
      redundancy: '2+1',
      fluidKey: 'water',
      tankMode: 'expansion',
      recommended: ['CENTRIFUGAL_CHILLER', 'HEAT_PUMP', 'COOLING_TOWER', 'CW_PUMP', 'ICE_TANK', 'BUFFER_TANK', 'PRI_PUMP', 'SEC_PUMP', 'AIR_DIRT_SEP', 'EXP_TANK', 'MAKEUP_UNIT', 'SUPPLY_HEADER', 'MANIFOLD', 'PHE', 'AHU', 'PAU', 'FCU'],
      template: () => buildSpec(MALL_SPEC)
    },
    cleanroom: {
      name: '半導體晶圓廠雙溫冰水系統',
      short: '無塵室',
      tempBasis: 'LT 7/13°C · MT 13/18°C · PCW 隔離環管',
      diversity: 1.00,
      redundancy: '3+1',
      fluidKey: 'water',
      tankMode: 'buffer',
      recommended: ['CENTRIFUGAL_CHILLER', 'MT_CHILLER', 'COOLING_TOWER', 'CW_PUMP', 'PRI_PUMP', 'SEC_PUMP', 'BUFFER_TANK', 'AIR_DIRT_SEP', 'EXP_TANK', 'MAKEUP_UNIT', 'SUPPLY_HEADER', 'MANIFOLD', 'PHE', 'MAU', 'DCC', 'PCW_TOOL', 'AHU'],
      template: () => buildSpec(CLEANROOM_SPEC)
    },
    datacenter: {
      name: 'AI 超算資料中心氣液混冷系統',
      short: '資料中心',
      tempBasis: 'CHW 12 / 18°C · TCW 液冷隔離 (CDU + DLC)',
      diversity: 1.00,
      redundancy: '3+1',
      fluidKey: 'water',
      tankMode: 'buffer',
      recommended: ['HT_CHILLER', 'DRY_COOLER', 'COOLING_TOWER', 'CW_PUMP', 'PRI_PUMP', 'SEC_PUMP', 'BUFFER_TANK', 'AIR_DIRT_SEP', 'EXP_TANK', 'MAKEUP_UNIT', 'SUPPLY_HEADER', 'MANIFOLD', 'CRAH', 'INROW', 'CDU', 'RACK_MANIFOLD', 'LIQUID_RACK', 'RDHX'],
      template: () => buildSpec(DATACENTER_SPEC)
    }
  };

  // ── 實案規模範例：[id, 類型, 編號, 參數]、[上游, 下游, 單程長 m] ──
  const CASES = {
    dc10mw: {
      name: 'AI 資料中心 9.8 MW 冰水站房', scenario: 'datacenter', redundancy: '3+1',
      nodes: [
        ['ct', 'COOLING_TOWER', 'CT-01~04', { zone: '冷卻水與主機房', qty: 3, standby: 1, cwSupT: 32, staticLiftM: 6 }],
        ['cwp', 'CW_PUMP', 'CWP-01~04', { zone: '冷卻水與主機房', qty: 3, standby: 1 }],
        ['ch', 'HT_CHILLER', 'CH-01~04', { zone: '冷卻水與主機房', qty: 3, standby: 1, capRt: 1000, dt: 6 }],
        ['chp', 'PRI_PUMP', 'CHWP-01~04', { zone: '冷卻水與主機房', qty: 3, standby: 1 }],
        ['bft', 'BUFFER_TANK', 'BFT-01', { zone: '蓄冷與二次泵站' }],
        ['exp', 'EXP_TANK', 'EXP-01', { zone: '蓄冷與二次泵站' }],
        ['muw', 'MAKEUP_UNIT', 'MUW-01', { zone: '蓄冷與二次泵站' }],
        ['scp', 'SEC_PUMP', 'SCHP-01~04', { zone: '蓄冷與二次泵站', qty: 3, standby: 1 }],
        ['hdr', 'SUPPLY_HEADER', 'HDR-S', { zone: '蓄冷與二次泵站' }],
        ['za', 'MANIFOLD', 'HALL-A 氣冷', { zone: 'HALL-A 氣冷機房' }],
        ['zb', 'MANIFOLD', 'HALL-B 液冷', { zone: 'HALL-B 液冷機房' }],
        ...Array.from({ length: 8 }, (_, i) => ['cr' + i, 'CRAH', `CRAH-0${i + 1}`, { zone: 'HALL-A 氣冷機房', kw: 250, dt: 6 }]),
        ...Array.from({ length: 6 }, (_, i) => [
          ['cd' + i, 'CDU', `CDU-0${i + 1}`, { zone: 'HALL-B 液冷機房', dt: 7 }],
          ['rm' + i, 'RACK_MANIFOLD', `RMF-0${i + 1}`, { zone: 'HALL-B 液冷機房' }],
          ['dl' + i, 'LIQUID_RACK', `DLC-R${i + 1}`, { zone: 'HALL-B 液冷機房', qty: 10, kw: 130, dt: 8 }]
        ]).flat()
      ],
      links: [
        ['ct', 'cwp', 20], ['cwp', 'ch', 25], ['ch', 'chp', 8], ['chp', 'bft', 15],
        ['exp', 'bft', 4], ['muw', 'bft', 4], ['bft', 'scp', 10], ['scp', 'hdr', 12],
        ['hdr', 'za', 60], ['hdr', 'zb', 80],
        ...Array.from({ length: 8 }, (_, i) => ['za', 'cr' + i, 12 + i * 6]),
        ...Array.from({ length: 6 }, (_, i) => [['zb', 'cd' + i, 14 + i * 8], ['cd' + i, 'rm' + i, 15], ['rm' + i, 'dl' + i, 20]]).flat()
      ]
    },
    fab: {
      name: '晶圓廠雙溫冰水系統 (LT 7°C / MT 13°C)', scenario: 'cleanroom', redundancy: '3+1',
      nodes: [
        ['ct', 'COOLING_TOWER', 'CT-LT', { zone: 'LT 冰水機房 (7°C)', qty: 2, standby: 1 }],
        ['cwp', 'CW_PUMP', 'CWP-LT', { zone: 'LT 冰水機房 (7°C)', qty: 2, standby: 1 }],
        ['ch', 'CENTRIFUGAL_CHILLER', 'CH-LT', { zone: 'LT 冰水機房 (7°C)', qty: 2, standby: 1, capRt: 800, dt: 6 }],
        ['chp', 'PRI_PUMP', 'CHWP-LT', { zone: 'LT 冰水機房 (7°C)', qty: 2, standby: 1 }],
        ['exp_l', 'EXP_TANK', 'EXP-LT', { zone: 'LT 冰水機房 (7°C)' }],
        ['hl', 'SUPPLY_HEADER', 'HDR-LT', { zone: '外氣空調 MAU 區' }],
        ['ct2', 'COOLING_TOWER', 'CT-MT', { zone: 'MT 冰水機房 (13°C)', qty: 3, standby: 1 }],
        ['cwp2', 'CW_PUMP', 'CWP-MT', { zone: 'MT 冰水機房 (13°C)', qty: 3, standby: 1 }],
        ['mch', 'MT_CHILLER', 'CH-MT', { zone: 'MT 冰水機房 (13°C)', qty: 3, standby: 1, capRt: 650, dt: 5 }],
        ['mhp', 'PRI_PUMP', 'CHWP-MT', { zone: 'MT 冰水機房 (13°C)', qty: 3, standby: 1 }],
        ['bft', 'BUFFER_TANK', 'BFT-MT', { zone: 'MT 冰水機房 (13°C)' }],
        ['exp_m', 'EXP_TANK', 'EXP-MT', { zone: 'MT 冰水機房 (13°C)' }],
        ['muw_m', 'MAKEUP_UNIT', 'MUW-MT', { zone: 'MT 冰水機房 (13°C)' }],
        ['msp', 'SEC_PUMP', 'SCHP-MT', { zone: 'MT 冰水機房 (13°C)', qty: 3, standby: 1 }],
        ['hm', 'SUPPLY_HEADER', 'HDR-MT', { zone: 'MT 冰水機房 (13°C)' }],
        ...Array.from({ length: 6 }, (_, i) => ['mau' + i, 'MAU', `MAU-0${i + 1}`, { zone: '外氣空調 MAU 區', kw: 800, dt: 6 }]),
        ['phe', 'PHE', 'PHE-PCW', { zone: 'PCW 隔離環管', qty: 2, standby: 1, dt: 5 }],
        ['pcp', 'SEC_PUMP', 'PCWP-01~03', { zone: 'PCW 隔離環管', qty: 2, standby: 1 }],
        ['zp', 'MANIFOLD', 'PCW 環管', { zone: 'PCW 隔離環管' }],
        ...['ETCH', 'LITHO', 'CVD', 'PUMP'].map((t, i) => ['pt' + i, 'PCW_TOOL', 'TOOL-' + t, { zone: 'PCW 隔離環管', qty: [12, 6, 10, 20][i], kw: [60, 80, 50, 30][i], dt: 5 }]),
        ...['A', 'B', 'C'].flatMap(b => [
          ['z' + b, 'MANIFOLD', `BAY-${b} 乾盤管`, { zone: `BAY-${b} 潔淨室` }],
          ...[1, 2, 3].map(i => ['d' + b + i, 'DCC', `DCC-${b}${i}`, { zone: `BAY-${b} 潔淨室`, qty: 10, kw: 45, dt: 5 }])
        ])
      ],
      links: [
        ['ct', 'cwp', 25], ['cwp', 'ch', 20], ['ch', 'chp', 8], ['chp', 'hl', 18], ['exp_l', 'hl', 4],
        ['ct2', 'cwp2', 25], ['cwp2', 'mch', 20], ['mch', 'mhp', 8], ['mhp', 'bft', 15],
        ['exp_m', 'bft', 4], ['muw_m', 'bft', 4], ['bft', 'msp', 8], ['msp', 'hm', 15],
        ...Array.from({ length: 6 }, (_, i) => ['hl', 'mau' + i, 60 + i * 12]),
        ['hm', 'phe', 35], ['phe', 'pcp', 6], ['pcp', 'zp', 40],
        ...[0, 1, 2, 3].map(i => ['zp', 'pt' + i, 30 + i * 15]),
        ...['A', 'B', 'C'].flatMap((b, k) => [['hm', 'z' + b, 60 + k * 25], ...[1, 2, 3].map(i => ['z' + b, 'd' + b + i, 15 + i * 8])])
      ]
    },
    hospital: {
      name: '醫學中心綜合冰水系統 (24h OR/ICU)', scenario: 'office', redundancy: '3+1',
      nodes: [
        ['ct', 'COOLING_TOWER', 'CT-01~04', { zone: '屋頂冷卻塔區', qty: 3, standby: 1, cwSupT: 32, staticLiftM: 6 }],
        ['cwp', 'CW_PUMP', 'CWP-01~04', { zone: '屋頂冷卻塔區', qty: 3, standby: 1 }],
        ['ch1', 'CENTRIFUGAL_CHILLER', 'CH-01', { zone: 'B2F 冰水主機房', capRt: 600, dt: 5 }],
        ['ch2', 'CENTRIFUGAL_CHILLER', 'CH-02', { zone: 'B2F 冰水主機房', capRt: 600, dt: 5 }],
        ['ch3', 'CENTRIFUGAL_CHILLER', 'CH-03', { zone: 'B2F 冰水主機房', capRt: 600, dt: 5 }],
        ['ch4', 'CENTRIFUGAL_CHILLER', 'CH-04 (備)', { zone: 'B2F 冰水主機房', capRt: 600, dt: 5, isStandby: true }],
        ['chp1', 'PRI_PUMP', 'CHWP-01', { zone: 'B2F 冰水主機房' }],
        ['chp2', 'PRI_PUMP', 'CHWP-02', { zone: 'B2F 冰水主機房' }],
        ['chp3', 'PRI_PUMP', 'CHWP-03', { zone: 'B2F 冰水主機房' }],
        ['chp4', 'PRI_PUMP', 'CHWP-04 (備)', { zone: 'B2F 冰水主機房', isStandby: true }],
        ['bft', 'BUFFER_TANK', 'BFT-24h', { zone: 'B2F 冰水主機房' }],
        ['ads', 'AIR_DIRT_SEP', 'ADS-01', { zone: 'B2F 冰水主機房' }],
        ['exp', 'EXP_TANK', 'EXP-01', { zone: 'B2F 冰水主機房' }],
        ['muw', 'MAKEUP_UNIT', 'MUW-01', { zone: 'B2F 冰水主機房' }],
        ['sp_or', 'SEC_PUMP', 'SCHP-手術ICU', { zone: 'B2F 冰水主機房', qty: 2, standby: 1 }],
        ['sp_op', 'SEC_PUMP', 'SCHP-門診急診', { zone: 'B2F 冰水主機房', qty: 2, standby: 1 }],
        ['sp_wd', 'SEC_PUMP', 'SCHP-高區病房', { zone: 'B2F 冰水主機房', qty: 2, standby: 1 }],
        // 24h 手術室與加護病房
        ['z_or', 'MANIFOLD', 'ZMV-OR/ICU', { zone: '24h 手術室與 ICU', outs: 5 }],
        ['mau_or1', 'MAU', 'MAU-OR潔淨', { zone: '24h 手術室與 ICU', qty: 2, kw: 220, dt: 5 }],
        ['mau_or2', 'MAU', 'MAU-ICU負壓', { zone: '24h 手術室與 ICU', qty: 2, kw: 160, dt: 5 }],
        ['ahu_or1', 'AHU', 'AHU-無菌手術', { zone: '24h 手術室與 ICU', qty: 6, kw: 65, dt: 5 }],
        ['ahu_icu', 'AHU', 'AHU-加護中心', { zone: '24h 手術室與 ICU', qty: 4, kw: 85, dt: 5 }],
        ['fcu_or', 'FCU', 'FCU-恢復觀察', { zone: '24h 手術室與 ICU', qty: 20, kw: 10, dt: 5 }],
        // 門診 / 急診棟
        ['ris_op', 'RISER', 'RIS-門急診', { zone: '門診與急診醫療棟', outs: 4 }],
        ['pau_op', 'PAU', 'PAU-門診外氣', { zone: '門診與急診醫療棟', qty: 3, kw: 130, dt: 5 }],
        ['ahu_er', 'AHU', 'AHU-急診中心', { zone: '門診與急診醫療棟', qty: 3, kw: 140, dt: 5 }],
        ['ahu_op', 'AHU', 'AHU-門診檢驗', { zone: '門診與急診醫療棟', qty: 5, kw: 110, dt: 5 }],
        ['fcu_op', 'FCU', 'FCU-診間藥局', { zone: '門診與急診醫療棟', qty: 36, kw: 10, dt: 5 }],
        // 高區住院病房 (板換減壓隔離)
        ['phe_wd', 'PHE', 'PHE-病房高區', { zone: '高區住院病房 (板換隔離)', qty: 2, standby: 1, dt: 5, approach: 1.5 }],
        ['chp_wd', 'SEC_PUMP', 'CHWP-病房區', { zone: '高區住院病房 (板換隔離)', qty: 2, standby: 1 }],
        ['ris_wd', 'RISER', 'RIS-病房棟', { zone: '高區住院病房 (板換隔離)', outs: 4 }],
        ['pau_wd', 'PAU', 'PAU-病房外氣', { zone: '高區住院病房 (板換隔離)', qty: 3, kw: 115, dt: 5 }],
        ['ahu_wd1', 'AHU', 'AHU-8~14F病房', { zone: '高區住院病房 (板換隔離)', qty: 4, kw: 110, dt: 5 }],
        ['ahu_wd2', 'AHU', 'AHU-15~20F病房', { zone: '高區住院病房 (板換隔離)', qty: 4, kw: 105, dt: 5 }],
        ['fcu_wd', 'FCU', 'FCU-住院床位', { zone: '高區住院病房 (板換隔離)', qty: 60, kw: 9, dt: 5 }]
      ],
      links: [
        ['ct', 'cwp', 26],
        ['cwp', 'ch1', 18], ['cwp', 'ch2', 20], ['cwp', 'ch3', 22], ['cwp', 'ch4', 24],
        ['ch1', 'chp1', 8], ['ch2', 'chp2', 8], ['ch3', 'chp3', 8], ['ch4', 'chp4', 8],
        ['chp1', 'bft', 12], ['chp2', 'bft', 12], ['chp3', 'bft', 12], ['chp4', 'bft', 12],
        ['bft', 'ads', 6], ['exp', 'ads', 4], ['muw', 'ads', 4],
        ['ads', 'sp_or', 8], ['ads', 'sp_op', 10], ['ads', 'sp_wd', 12],
        ['sp_or', 'z_or', 34], ['sp_op', 'ris_op', 42], ['sp_wd', 'phe_wd', 58],
        ['z_or', 'mau_or1', 24], ['z_or', 'mau_or2', 28], ['z_or', 'ahu_or1', 36], ['z_or', 'ahu_icu', 32], ['z_or', 'fcu_or', 40],
        ['ris_op', 'pau_op', 22], ['ris_op', 'ahu_er', 28], ['ris_op', 'ahu_op', 42], ['ris_op', 'fcu_op', 50],
        ['phe_wd', 'chp_wd', 6], ['chp_wd', 'ris_wd', 44],
        ['ris_wd', 'pau_wd', 26], ['ris_wd', 'ahu_wd1', 38], ['ris_wd', 'ahu_wd2', 52], ['ris_wd', 'fcu_wd', 62]
      ]
    }
  };
  function buildCase(key) {
    const c = CASES[key];
    return { name: c.name, scenario: c.scenario, redundancy: c.redundancy, ...buildSpec(c) };
  }

  // Legacy v7 / v6 JSON Migration Helper
  function migrateJsonProject(raw) {
    const typeAlias = {
      CHILLER: 'CENTRIFUGAL_CHILLER', PUMP: 'PRI_PUMP', HEADER: 'SUPPLY_HEADER',
      EXP_TANK: 'EXP_TANK', PROCESS: 'PCW_TOOL'
    };
    const D = global.HF_EQUIP;
    const nodes = (raw.nodes || []).map(n => {
      const mappedType = typeAlias[n.type] || n.type;
      if (!D.EQUIP_DEFS[mappedType]) return null;
      // 舊版水塔把噴頭與靜揚程合成一個 ΔP：預設值改用新拆分，使用者自訂值原樣保留
      if (mappedType === 'COOLING_TOWER' && !(raw.modelVersion >= 10) && n.staticLiftM == null) {
        n = Number(n.equipDpKpa ?? 30) === 30 ? { ...n, equipDpKpa: 25 } : { ...n, staticLiftM: 0 };
      }
      // v8 以前卡片 176×118，v9 放大為 208×150：等比拉開座標避免重疊
      if (raw.layoutVersion !== 9) {
        return { ...n, type: mappedType, x: Math.round((Number(n.x) || 0) * 1.2 / 20) * 20, y: Math.round((Number(n.y) || 0) * 1.32 / 20) * 20 };
      }
      return { ...n, type: mappedType };
    }).filter(Boolean);

    const nodeMap = {};
    nodes.forEach(n => { nodeMap[n.id] = n; });

    const pipes = (raw.pipes || []).map(p => {
      const n1 = nodeMap[p.fromId], n2 = nodeMap[p.toId];
      if (!n1 || !n2) return null;
      const d1 = D.EQUIP_DEFS[n1.type], d2 = D.EQUIP_DEFS[n2.type];
      const fp = p.fromPortId ? p.fromPortId : (d1.ports.find(x => x.flowDir === 'out') || d1.ports[0]).id;
      const tp = p.toPortId ? p.toPortId : (d2.ports.find(x => x.flowDir === 'in') || d2.ports[0]).id;
      return { ...p, fromPortId: fp, toPortId: tp };
    }).filter(Boolean);

    const compact = raw.cardMode === 'compact';
    return {
      skippedNodes: (raw.nodes || []).length - nodes.length,
      skippedPipes: (raw.pipes || []).length - pipes.length,
      routeStyle: raw.routeStyle === 'curve' ? 'curve' : 'ortho',
      loopFactor: Number(raw.loopFactor) === 1 ? 1 : 2,
      showReturn: Boolean(raw.showReturn),
      showZones: raw.showZones !== false,
      labelMode: ['full', 'dn', 'off'].includes(raw.labelMode) ? raw.labelMode : (compact ? 'dn' : 'full'),
      scenario: SCENARIOS[raw.scenario] ? raw.scenario : 'cleanroom',
      projectName: raw.projectName || '匯入專案',
      fluidKey: D.FLUIDS[raw.fluidKey] ? raw.fluidKey : 'water',
      diversity: Number(raw.diversity) || 1,
      redundancy: raw.redundancy || '2+1',
      nodes,
      pipes
    };
  }

  global.HF_SCENARIOS = { SCENARIOS, CASES, buildCase, migrateJsonProject };
})(typeof window !== 'undefined' ? window : globalThis);
