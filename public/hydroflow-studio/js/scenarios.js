(function (global) {
  'use strict';

  const SCENARIOS = {
    office: {
      name: '商辦大樓冰水系統',
      short: '一般大樓',
      tempBasis: 'CHW 7 / 12°C · ASHRAE 90.1',
      diversity: 0.85,
      redundancy: '2+1',
      fluidKey: 'water',
      tankMode: 'expansion',
      recommended: ['CENTRIFUGAL_CHILLER', 'AIR_CHILLER', 'COOLING_TOWER', 'CW_PUMP', 'PRI_PUMP', 'SEC_PUMP', 'EXP_TANK', 'SUPPLY_HEADER', 'RISER', 'MANIFOLD', 'PHE', 'AHU', 'PAU', 'FCU'],
      template: () => ({
        nodes: [
          {"id":"ch-1","type":"CENTRIFUGAL_CHILLER","tag":"CH-01","x":60,"y":300,"qty":1,"kw":0,"dt":5,"equipDpKpa":45},
          {"id":"pmp-1","type":"PRI_PUMP","tag":"CHWP-01","x":400,"y":300,"qty":1,"kw":0,"dt":5,"equipDpKpa":0},
          {"id":"hdr-1","type":"SUPPLY_HEADER","tag":"HDR-B1F","x":740,"y":300,"qty":1,"kw":0,"dt":5,"equipDpKpa":10},
          {"id":"ris-1","type":"RISER","tag":"RIS-低區","x":1080,"y":120,"qty":1,"kw":0,"dt":5,"equipDpKpa":12},
          {"id":"ris-2","type":"RISER","tag":"RIS-高區","x":1080,"y":480,"qty":1,"kw":0,"dt":5,"equipDpKpa":18},
          {"id":"pau-1","type":"PAU","tag":"PAU-RF","x":1420,"y":0,"qty":2,"kw":90,"dt":5,"equipDpKpa":32},
          {"id":"ahu-1","type":"AHU","tag":"AHU-低區","x":1420,"y":200,"qty":4,"kw":110,"dt":5,"equipDpKpa":35},
          {"id":"fcu-1","type":"FCU","tag":"FCU-標準層","x":1420,"y":400,"qty":24,"kw":12,"dt":5,"equipDpKpa":20},
          {"id":"phe-1","type":"PHE","tag":"PHE-高區","x":1420,"y":600,"qty":1,"kw":0,"dt":5,"equipDpKpa":40},
          {"id":"pmp-2","type":"SEC_PUMP","tag":"CHWP-高區","x":1760,"y":600,"qty":1,"kw":0,"dt":5,"equipDpKpa":0},
          {"id":"ahu-2","type":"AHU","tag":"AHU-高區","x":2100,"y":600,"qty":2,"kw":140,"dt":5,"equipDpKpa":35}
        ],
        pipes: [
          {"id":"p1","fromId":"ch-1","fromPortId":"chws_out","toId":"pmp-1","toPortId":"suction","lengthM":8,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p2","fromId":"pmp-1","fromPortId":"discharge","toId":"hdr-1","toPortId":"main_in","lengthM":12,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p3","fromId":"hdr-1","fromPortId":"branch_1","toId":"ris-1","toPortId":"base_in","lengthM":28,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p4","fromId":"hdr-1","fromPortId":"branch_3","toId":"ris-2","toPortId":"base_in","lengthM":55,"fittingPct":30,"material":"steel","loopType":"CHWS"},
          {"id":"p5","fromId":"ris-1","fromPortId":"top_1","toId":"pau-1","toPortId":"chw_in","lengthM":24,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p6","fromId":"ris-1","fromPortId":"top_2","toId":"ahu-1","toPortId":"chw_in","lengthM":30,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p7","fromId":"ris-2","fromPortId":"top_1","toId":"fcu-1","toPortId":"chw_in","lengthM":42,"fittingPct":35,"material":"steel","loopType":"CHWS"},
          {"id":"p8","fromId":"ris-2","fromPortId":"top_2","toId":"phe-1","toPortId":"pri_in","lengthM":18,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p10","fromId":"phe-1","fromPortId":"sec_out","toId":"pmp-2","toPortId":"suction","lengthM":6,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p9","fromId":"pmp-2","fromPortId":"discharge","toId":"ahu-2","toPortId":"chw_in","lengthM":26,"fittingPct":25,"material":"steel","loopType":"CHWS"}
        ]
      })
    },
    mall: {
      name: '商場百貨儲冰空調系統',
      short: '商場百貨',
      tempBasis: 'CHW 7 / 13°C · 雙冷源儲冰',
      diversity: 0.90,
      redundancy: '2+1',
      fluidKey: 'water',
      tankMode: 'expansion',
      recommended: ['CENTRIFUGAL_CHILLER', 'HEAT_PUMP', 'COOLING_TOWER', 'CW_PUMP', 'ICE_TANK', 'PRI_PUMP', 'SEC_PUMP', 'EXP_TANK', 'SUPPLY_HEADER', 'MANIFOLD', 'PHE', 'AHU', 'PAU', 'FCU'],
      template: () => ({
        nodes: [
          {"id":"ch-1","type":"CENTRIFUGAL_CHILLER","tag":"CH-01","x":60,"y":120,"qty":1,"kw":0,"dt":6,"equipDpKpa":45},
          {"id":"ice-1","type":"ICE_TANK","tag":"ICE-融冰","x":60,"y":440,"qty":1,"kw":0,"dt":6,"equipDpKpa":25},
          {"id":"hdr-1","type":"SUPPLY_HEADER","tag":"HDR-MAIN","x":400,"y":280,"qty":1,"kw":0,"dt":6,"equipDpKpa":10},
          {"id":"sp-1","type":"SEC_PUMP","tag":"SCHP-中庭","x":740,"y":100,"qty":1,"kw":0,"dt":6,"equipDpKpa":0},
          {"id":"sp-2","type":"SEC_PUMP","tag":"SCHP-餐飲","x":740,"y":460,"qty":1,"kw":0,"dt":6,"equipDpKpa":0},
          {"id":"zmv-1","type":"MANIFOLD","tag":"ZMV-餐飲影城","x":1080,"y":460,"qty":1,"kw":0,"dt":6,"equipDpKpa":8},
          {"id":"ahu-1","type":"AHU","tag":"AHU-挑空中庭","x":1080,"y":0,"qty":4,"kw":160,"dt":6,"equipDpKpa":38},
          {"id":"pau-1","type":"PAU","tag":"PAU-外氣","x":1080,"y":200,"qty":3,"kw":110,"dt":6,"equipDpKpa":32},
          {"id":"ahu-2","type":"AHU","tag":"AHU-餐飲區","x":1420,"y":400,"qty":3,"kw":130,"dt":6,"equipDpKpa":35},
          {"id":"fcu-1","type":"FCU","tag":"FCU-專櫃店鋪","x":1420,"y":600,"qty":36,"kw":10,"dt":6,"equipDpKpa":20}
        ],
        pipes: [
          {"id":"p1","fromId":"ch-1","fromPortId":"chws_out","toId":"hdr-1","toPortId":"main_in","lengthM":14,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p2","fromId":"ice-1","fromPortId":"out","toId":"hdr-1","toPortId":"aux_in","lengthM":18,"fittingPct":30,"material":"steel","loopType":"CHWS"},
          {"id":"p3","fromId":"hdr-1","fromPortId":"branch_1","toId":"sp-1","toPortId":"suction","lengthM":16,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p9","fromId":"hdr-1","fromPortId":"branch_3","toId":"sp-2","toPortId":"suction","lengthM":8,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p4","fromId":"sp-2","fromPortId":"discharge","toId":"zmv-1","toPortId":"main_in","lengthM":40,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p5","fromId":"sp-1","fromPortId":"discharge","toId":"ahu-1","toPortId":"chw_in","lengthM":38,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p6","fromId":"sp-1","fromPortId":"discharge","toId":"pau-1","toPortId":"chw_in","lengthM":30,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p7","fromId":"zmv-1","fromPortId":"br_1","toId":"ahu-2","toPortId":"chw_in","lengthM":42,"fittingPct":30,"material":"steel","loopType":"CHWS"},
          {"id":"p8","fromId":"zmv-1","fromPortId":"br_3","toId":"fcu-1","toPortId":"chw_in","lengthM":52,"fittingPct":35,"material":"steel","loopType":"CHWS"}
        ]
      })
    },
    cleanroom: {
      name: '半導體無塵室冰水系統',
      short: '無塵室',
      tempBasis: 'LT 7/13°C · MT 13/18°C · PCW 隔離',
      diversity: 1.00,
      redundancy: '2+1',
      fluidKey: 'water',
      tankMode: 'buffer',
      recommended: ['CENTRIFUGAL_CHILLER', 'MT_CHILLER', 'COOLING_TOWER', 'CW_PUMP', 'PRI_PUMP', 'SEC_PUMP', 'BUFFER_TANK', 'AIR_DIRT_SEP', 'SUPPLY_HEADER', 'MANIFOLD', 'PHE', 'MAU', 'DCC', 'PCW_TOOL', 'AHU'],
      template: () => ({
        nodes: [
          {"id":"ch-1","type":"CENTRIFUGAL_CHILLER","tag":"CH-LT01","x":60,"y":120,"qty":1,"kw":0,"dt":6,"equipDpKpa":45},
          {"id":"pmp-lt","type":"PRI_PUMP","tag":"CHWP-LT","x":400,"y":120,"qty":1,"kw":0,"dt":6,"equipDpKpa":0},
          {"id":"hdr-lt","type":"SUPPLY_HEADER","tag":"HDR-LT","x":740,"y":120,"qty":1,"kw":0,"dt":6,"equipDpKpa":10},
          {"id":"mau-1","type":"MAU","tag":"MAU-01","x":1080,"y":0,"qty":2,"kw":250,"dt":7,"equipDpKpa":45},
          {"id":"phe-pcw","type":"PHE","tag":"PHE-PCW","x":1080,"y":220,"qty":1,"kw":0,"dt":5,"equipDpKpa":40},
          {"id":"pmp-pcw","type":"SEC_PUMP","tag":"PCWP-01","x":1420,"y":220,"qty":1,"kw":0,"dt":5,"equipDpKpa":0},
          {"id":"pcw-1","type":"PCW_TOOL","tag":"TOOL-ETCH","x":1760,"y":220,"qty":3,"kw":85,"dt":5,"equipDpKpa":35},
          {"id":"mch-1","type":"MT_CHILLER","tag":"MCH-01","x":60,"y":500,"qty":1,"kw":0,"dt":5,"equipDpKpa":45},
          {"id":"bft-1","type":"BUFFER_TANK","tag":"BFT-MT","x":400,"y":500,"qty":1,"kw":0,"dt":5,"equipDpKpa":12},
          {"id":"pmp-mt","type":"PRI_PUMP","tag":"CHWP-MT","x":740,"y":500,"qty":1,"kw":0,"dt":5,"equipDpKpa":0},
          {"id":"zmv-b","type":"MANIFOLD","tag":"FAB 乾盤管","x":1080,"y":500,"qty":1,"kw":0,"dt":5,"equipDpKpa":8},
          {"id":"dcc-1","type":"DCC","tag":"DCC-A","x":1420,"y":420,"qty":6,"kw":45,"dt":5,"equipDpKpa":28},
          {"id":"dcc-2","type":"DCC","tag":"DCC-B","x":1420,"y":620,"qty":4,"kw":50,"dt":5,"equipDpKpa":28}
        ],
        pipes: [
          {"id":"p1","fromId":"ch-1","fromPortId":"chws_out","toId":"pmp-lt","toPortId":"suction","lengthM":10,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p2","fromId":"pmp-lt","fromPortId":"discharge","toId":"hdr-lt","toPortId":"main_in","lengthM":14,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p3","fromId":"hdr-lt","fromPortId":"branch_1","toId":"mau-1","toPortId":"chw_in","lengthM":36,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p4","fromId":"hdr-lt","fromPortId":"branch_3","toId":"phe-pcw","toPortId":"pri_in","lengthM":28,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p11","fromId":"phe-pcw","fromPortId":"sec_out","toId":"pmp-pcw","toPortId":"suction","lengthM":6,"fittingPct":25,"material":"sus","loopType":"PCW"},
          {"id":"p5","fromId":"pmp-pcw","fromPortId":"discharge","toId":"pcw-1","toPortId":"pcw_in","lengthM":42,"fittingPct":35,"material":"sus","loopType":"PCW"},
          {"id":"p6","fromId":"mch-1","fromPortId":"chws_out","toId":"bft-1","toPortId":"in_main","lengthM":12,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p7","fromId":"bft-1","fromPortId":"out_main","toId":"pmp-mt","toPortId":"suction","lengthM":10,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p8","fromId":"pmp-mt","fromPortId":"discharge","toId":"zmv-b","toPortId":"main_in","lengthM":38,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p9","fromId":"zmv-b","fromPortId":"br_1","toId":"dcc-1","toPortId":"chw_in","lengthM":24,"fittingPct":30,"material":"steel","loopType":"CHWS"},
          {"id":"p10","fromId":"zmv-b","fromPortId":"br_3","toId":"dcc-2","toPortId":"chw_in","lengthM":36,"fittingPct":30,"material":"steel","loopType":"CHWS"}
        ]
      })
    },
    datacenter: {
      name: 'AI 資料中心高溫冰水 + 液冷系統',
      short: '資料中心',
      tempBasis: 'CHW 12 / 18°C · TCW 液冷隔離',
      diversity: 1.00,
      redundancy: '2+1',
      fluidKey: 'water',
      tankMode: 'buffer',
      recommended: ['HT_CHILLER', 'DRY_COOLER', 'COOLING_TOWER', 'CW_PUMP', 'PRI_PUMP', 'SEC_PUMP', 'BUFFER_TANK', 'SUPPLY_HEADER', 'MANIFOLD', 'CRAH', 'INROW', 'CDU', 'RACK_MANIFOLD', 'LIQUID_RACK', 'RDHX'],
      template: () => ({
        nodes: [
          {"id":"hch-1","type":"HT_CHILLER","tag":"HTCH-01","x":60,"y":120,"qty":1,"kw":0,"dt":6,"equipDpKpa":45},
          {"id":"fc-1","type":"DRY_COOLER","tag":"FC-DRY","isStandby":true,"x":60,"y":440,"qty":1,"kw":0,"dt":6,"equipDpKpa":35},
          {"id":"bft-1","type":"BUFFER_TANK","tag":"BFT-5min","x":400,"y":280,"qty":1,"kw":0,"dt":6,"equipDpKpa":12},
          {"id":"pmp-1","type":"PRI_PUMP","tag":"CHWP-01","x":740,"y":280,"qty":1,"kw":0,"dt":6,"equipDpKpa":0},
          {"id":"hdr-1","type":"SUPPLY_HEADER","tag":"HDR-RING","x":1080,"y":280,"qty":1,"kw":0,"dt":6,"equipDpKpa":10},
          {"id":"zmv-1","type":"MANIFOLD","tag":"POD-A 氣冷","x":1420,"y":100,"qty":1,"kw":0,"dt":6,"equipDpKpa":8},
          {"id":"cdu-1","type":"CDU","tag":"CDU-AI01","x":1420,"y":480,"qty":1,"kw":0,"dt":6,"equipDpKpa":55},
          {"id":"crah-1","type":"CRAH","tag":"CRAH-HALL1","x":1760,"y":0,"qty":4,"kw":150,"dt":6,"equipDpKpa":38},
          {"id":"inrow-1","type":"INROW","tag":"INROW-A","x":1760,"y":200,"qty":6,"kw":45,"dt":6,"equipDpKpa":30},
          {"id":"rmf-1","type":"RACK_MANIFOLD","tag":"RMF-GPU1","x":1760,"y":480,"qty":1,"kw":0,"dt":7,"equipDpKpa":15},
          {"id":"dlc-1","type":"LIQUID_RACK","tag":"DLC-ROW1","x":2100,"y":400,"qty":8,"kw":100,"dt":7,"equipDpKpa":45},
          {"id":"rdh-1","type":"RDHX","tag":"RDHx-ROW2","x":2100,"y":600,"qty":8,"kw":40,"dt":6,"equipDpKpa":28}
        ],
        pipes: [
          {"id":"p1","fromId":"hch-1","fromPortId":"chws_out","toId":"bft-1","toPortId":"in_main","lengthM":15,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p2","fromId":"fc-1","fromPortId":"chws_out","toId":"bft-1","toPortId":"in_aux","lengthM":22,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p3","fromId":"bft-1","fromPortId":"out_main","toId":"pmp-1","toPortId":"suction","lengthM":10,"fittingPct":20,"material":"steel","loopType":"CHWS"},
          {"id":"p3b","fromId":"pmp-1","fromPortId":"discharge","toId":"hdr-1","toPortId":"main_in","lengthM":14,"fittingPct":20,"material":"steel","loopType":"CHWS"},
          {"id":"p4","fromId":"hdr-1","fromPortId":"branch_1","toId":"zmv-1","toPortId":"main_in","lengthM":35,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p5","fromId":"hdr-1","fromPortId":"branch_3","toId":"cdu-1","toPortId":"fws_in","lengthM":42,"fittingPct":25,"material":"sus","loopType":"CHWS"},
          {"id":"p6","fromId":"zmv-1","fromPortId":"br_1","toId":"crah-1","toPortId":"chw_in","lengthM":26,"fittingPct":25,"material":"steel","loopType":"CHWS"},
          {"id":"p7","fromId":"zmv-1","fromPortId":"br_3","toId":"inrow-1","toPortId":"chw_in","lengthM":32,"fittingPct":30,"material":"steel","loopType":"CHWS"},
          {"id":"p8","fromId":"cdu-1","fromPortId":"tcs_out","toId":"rmf-1","toPortId":"tcw_in","lengthM":24,"fittingPct":30,"material":"sus","loopType":"TCW"},
          {"id":"p9","fromId":"rmf-1","fromPortId":"br_1","toId":"dlc-1","toPortId":"tcw_in","lengthM":14,"fittingPct":30,"material":"sus","loopType":"TCW"},
          {"id":"p10","fromId":"rmf-1","fromPortId":"br_3","toId":"rdh-1","toPortId":"in","lengthM":18,"fittingPct":30,"material":"sus","loopType":"TCW"}
        ]
      })
    }
  };

  // ── 實案規模範例：[id, 類型, 編號, 參數]、[上游, 下游, 單程長 m] ──
  const CASES = {
    dc10mw: {
      name: 'AI 資料中心 9.8 MW 冰水站房', scenario: 'datacenter', redundancy: '3+1',
      nodes: [
        ['ct', 'COOLING_TOWER', 'CT-01~04', { qty: 3, standby: 1 }], ['cwp', 'CW_PUMP', 'CWP-01~04', { qty: 3, standby: 1 }],
        ['ch', 'HT_CHILLER', 'CH-01~04', { qty: 3, standby: 1, capRt: 1000, dt: 6 }], ['chp', 'PRI_PUMP', 'CHWP-01~04', { qty: 3, standby: 1 }],
        ['bft', 'BUFFER_TANK', 'BFT-01', {}], ['scp', 'SEC_PUMP', 'SCHP-01~04', { qty: 3, standby: 1 }], ['hdr', 'SUPPLY_HEADER', 'HDR-S', {}],
        ['za', 'MANIFOLD', 'HALL-A 氣冷', {}], ['zb', 'MANIFOLD', 'HALL-B 液冷', {}],
        ...Array.from({ length: 8 }, (_, i) => ['cr' + i, 'CRAH', `CRAH-0${i + 1}`, { kw: 250, dt: 6 }]),
        ...Array.from({ length: 6 }, (_, i) => [['cd' + i, 'CDU', `CDU-0${i + 1}`, { dt: 7 }], ['rm' + i, 'RACK_MANIFOLD', `RMF-0${i + 1}`, {}], ['dl' + i, 'LIQUID_RACK', `DLC-R${i + 1}`, { qty: 10, kw: 130, dt: 8 }]]).flat()
      ],
      links: [['ct', 'cwp', 20], ['cwp', 'ch', 25], ['ch', 'chp', 8], ['chp', 'bft', 15], ['bft', 'scp', 10], ['scp', 'hdr', 12], ['hdr', 'za', 60], ['hdr', 'zb', 80],
        ...Array.from({ length: 8 }, (_, i) => ['za', 'cr' + i, 12 + i * 6]),
        ...Array.from({ length: 6 }, (_, i) => [['zb', 'cd' + i, 14 + i * 8], ['cd' + i, 'rm' + i, 15], ['rm' + i, 'dl' + i, 20]]).flat()]
    },
    fab: {
      name: '晶圓廠雙溫冰水系統 (LT 7°C / MT 13°C)', scenario: 'cleanroom', redundancy: '3+1',
      nodes: [
        ['ct', 'COOLING_TOWER', 'CT-LT', { qty: 2, standby: 1 }], ['cwp', 'CW_PUMP', 'CWP-LT', { qty: 2, standby: 1 }], ['ch', 'CENTRIFUGAL_CHILLER', 'CH-LT', { qty: 2, standby: 1, capRt: 800, dt: 6 }],
        ['chp', 'PRI_PUMP', 'CHWP-LT', { qty: 2, standby: 1 }], ['hl', 'SUPPLY_HEADER', 'HDR-LT', {}],
        ['ct2', 'COOLING_TOWER', 'CT-MT', { qty: 3, standby: 1 }], ['cwp2', 'CW_PUMP', 'CWP-MT', { qty: 3, standby: 1 }], ['mch', 'MT_CHILLER', 'CH-MT', { qty: 3, standby: 1, capRt: 650, dt: 5 }],
        ['mhp', 'PRI_PUMP', 'CHWP-MT', { qty: 3, standby: 1 }], ['bft', 'BUFFER_TANK', 'BFT-MT', {}], ['msp', 'SEC_PUMP', 'SCHP-MT', { qty: 3, standby: 1 }], ['hm', 'SUPPLY_HEADER', 'HDR-MT', {}],
        ...Array.from({ length: 6 }, (_, i) => ['mau' + i, 'MAU', `MAU-0${i + 1}`, { kw: 800, dt: 6 }]),
        ['phe', 'PHE', 'PHE-PCW', { qty: 2, standby: 1, dt: 5 }], ['pcp', 'SEC_PUMP', 'PCWP-01~03', { qty: 2, standby: 1 }], ['zp', 'MANIFOLD', 'PCW 環管', {}],
        ...['ETCH', 'LITHO', 'CVD', 'PUMP'].map((t, i) => ['pt' + i, 'PCW_TOOL', 'TOOL-' + t, { qty: [12, 6, 10, 20][i], kw: [60, 80, 50, 30][i], dt: 5 }]),
        ...['A', 'B', 'C'].flatMap(b => [['z' + b, 'MANIFOLD', `BAY-${b} 乾盤管`, {}], ...[1, 2, 3].map(i => ['d' + b + i, 'DCC', `DCC-${b}${i}`, { qty: 10, kw: 45, dt: 5 }])])
      ],
      links: [['ct', 'cwp', 25], ['cwp', 'ch', 20], ['ch', 'chp', 8], ['chp', 'hl', 18], ['ct2', 'cwp2', 25], ['cwp2', 'mch', 20], ['mch', 'mhp', 8], ['mhp', 'bft', 15], ['bft', 'msp', 8], ['msp', 'hm', 15],
        ...Array.from({ length: 6 }, (_, i) => ['hl', 'mau' + i, 60 + i * 12]), ['hm', 'phe', 35], ['phe', 'pcp', 6], ['pcp', 'zp', 40], ...[0, 1, 2, 3].map(i => ['zp', 'pt' + i, 30 + i * 15]),
        ...['A', 'B', 'C'].flatMap((b, k) => [['hm', 'z' + b, 60 + k * 25], ...[1, 2, 3].map(i => ['z' + b, 'd' + b + i, 15 + i * 8])])]
    }
  };
  function buildCase(key) {
    const c = CASES[key], D = global.HF_EQUIP, O = global.HF_OPS;
    const st = { nodes: [], pipes: [] };
    c.nodes.forEach(([id, type, tag, o], i) => {
      const d = D.EQUIP_DEFS[type];
      st.nodes.push({ id, type, tag, x: 0, y: i * 60, qty: 1, kw: d.defaultKw, dt: d.defaultDt, equipDpKpa: d.defaultEquipDp, trim: global.HF_TRIM.getTrim({}, d), ...o });
    });
    c.links.forEach(([a, b, len]) => { const p = O.link(st, a, b); if (p) p.lengthM = len; });
    return { name: c.name, scenario: c.scenario, redundancy: c.redundancy, ...st };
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
