// ── IFC 設備分類（V1.5 P2-2）─────────────────────────────────────────
// 把 IfcImport.parseIfc() 的構件，依「族群:類型」分組，判斷每組要匯入成本程式的哪種設備。
// 判斷結果 target：
//   本程式設備類型（rack、cdu…）｜'exclude' 排除｜'count' 只統計數量｜'unknown' 未分類（預設不匯入）
// 判斷順序（先符合先用）：
//   1. 使用者記住的對應（localStorage，跨專案共用，不寫進專案檔）
//   2. 本程式自己匯出的 Pset_AIDC_Engineering.DeviceType
//   3. 建築構件的 IFC 類別（牆、門、樓板、梁…）
//   4. 設備關鍵字規則（族群＋類型名稱）
//   5. 排除規則（樹、地形、車、鋼構、支架、儀表…）
//   6. 只統計規則（水冷背門、閥、噴頭、風門…）
//   7. 其他 IFC 類別（柱、控制器…）
//   8. 未分類
// 族群規則放在柱之前：樣本中的 IfcColumn 其實是槽體外支撐，不是結構柱。
const IfcClassify = (() => {
  const STORAGE_KEY = 'aidc.ifcMapping.v1';
  const SPECIAL = ['exclude', 'count', 'unknown'];

  // 3. 建築構件：IFC 類別就足以判斷
  const IFC_STRONG = [
    [/^IFCWALL/, 'wall'], [/^IFCCURTAINWALL$/, 'wall'], [/^IFCDOOR/, 'door'],
    [/^IFC(WINDOW|BUILDINGELEMENTPART)/, 'exclude'],
  ];

  // 4. 設備關鍵字（比對「族群 類型」，不分大小寫）；順序有意義：網路櫃在機櫃前、發電機在機櫃前
  const EQUIP_RULES = [
    [/背門|rear\s*door/i, 'count'],                       // 決定 2026-11-30：水冷背門只統計
    [/network|網路櫃|網路機櫃|网络|net\s*rack|spine|leaf|(^|[^a-z])net([^a-z]|$)/i, 'netrack'],
    [/genset|generator|發電機|发电机/i, 'genset'],
    [/helios|機櫃|机柜|server\s*rack|\brack\b|nvl\d|gb\d00|^crs\d|\b(storage|sec)\b|mgt\/sec/i, 'rack'],
    [/(^|[^a-z])m?cdu([^a-z]|$)|液冷分配/i, 'cdu'],
    [/fan\s*wall|風牆/i, 'fanwall'],
    [/in-?row|(^|[^a-z])inro([^a-z]|$)/i, 'inrow'],
    [/crah|crac|機房空調|(^|[^a-z])(doas|ahu|mau)([^a-z]|$)/i, 'crac'],
    [/sidecar|rdhx/i, 'sidecar'],
    [/chiller|冰水主機|冰機|^bcw[_ -]/i, 'chiller'],
    [/dry\s*cooler|乾冷器|干冷器/i, 'drycooler'],
    [/cooling\s*tower|冷卻水塔|冷却塔|冷卻塔/i, 'cooling_tower'],
    [/buffer\s*tank|緩衝槽|缓冲罐|蓄冷槽/i, 'buffer_tank'],
    [/plate\s*(hex|heat\s*exchanger)|板式熱交換|板換|板换/i, 'plate_hex'],
    [/pump|水泵|泵浦|幫浦/i, 'pump_station'],
    [/(^|[^a-z])ups([^a-z]|$)|不斷電/i, 'ups'],
    [/battery|電池|电池/i, 'battery'],
    [/(^|[^a-z])pdu([^a-z]|$)/i, 'pdu'],
    [/transformer|變壓器|变压器|(^|[^a-z])rmu([^a-z]|$)/i, 'transformer'],
    [/滅火櫃|灭火柜|消防櫃|fire\s*cabinet|(^|[^a-z])fire[-_\s]*\d/i, 'firecab'],
    [/集裝箱頂|集装箱顶|屋頂|屋顶/i, 'pillar'],
    [/container|貨櫃|货柜|集裝箱|集装箱|^cont[-_\s]*\d/i, 'container40'],   // 20 呎或 40 呎依尺寸或確認畫面區分
    [/配電盤|配电盘|power\s*block|control\s*panel/i, 'pdu'],
    [/rna-?a|100%\s*oa/i, 'crac'],
    [/ftc[-_\s]*tanks?.*ladder/i, 'pillar'],
    [/ftc[-_\s]*tanks?.*(side[-_\s]*wall|external[-_\s]*bracing)/i, 'count'],
    [/ftc[-_\s]*tanks?/i, 'tank'],
    [/角件|方钢|方鋼|龍門架|龙门架|吊架|hanger|support|支撐|支撑|支架|bracing|欄杆|栏杆|railing/i, 'pillar'],
  ];

  // 5. 排除：僅排除純景觀／交通工具／文字／樓板／小儀表等
  const EXCLUDE_RULES = /rpc|樹|tree|地形|topograph|卡车|卡車|truck|vehicle|模型文字|model\s*text|壓力表|压力表|溫度計|温度计|gauge|thermometer|路燈|路灯|street\s*light|圍擋|floor\s*slab/i;

  // 6. 只統計：附屬品、管路配件
  const COUNT_RULES = /喷淋|噴淋|sprinkler|閥|阀|valve|過濾器|过滤器|strainer|軟管|软管|flex|風門|风门|damper/i;

  // 7. 其他 IFC 類別
  const IFC_WEAK = [
    [/^IFC(COLUMN|BEAM|MEMBER|PLATE|FOOTING|PILE|COVERING|ROOF|STAIR|STAIRFLIGHT|RAMP|RAMPFLIGHT|RAILING)/, 'pillar'],
    [/^IFC(FLOWCONTROLLER|VALVE|DAMPER|DISTRIBUTIONCONTROLELEMENT|SENSOR|ALARM|FLOWINSTRUMENT)/, 'count'],
  ];

  // 本程式的折線物件（線架、匯流排、管線）匯出時是一段一段的方塊，匯入無法還原成折線：
  // 線架／匯流排沿用舊版做法轉成 busduct 方塊；管線只統計
  const AIDC_ALIAS = { cable_tray: 'busduct', busway: 'busduct', pipe: 'count' };

  const groupKey = it => `${it.family || it.name}::${it.typeName || ''}`;
  const familyKey = it => `${it.family || it.name}::*`;

  // ── 記住的對應 ──
  function _storage() {
    try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (_) { return null; }
  }
  function loadMemory() {
    const ls = _storage();
    if (!ls) return {};
    try {
      const raw = JSON.parse(ls.getItem(STORAGE_KEY) || '{}');
      return raw && typeof raw.map === 'object' ? raw.map : {};
    } catch (_) { return {}; }
  }
  function saveMemory(map) {
    const ls = _storage();
    if (!ls) return false;
    try { ls.setItem(STORAGE_KEY, JSON.stringify({ version: 1, map })); return true; } catch (_) { return false; }
  }
  // choices：[{ key, family, target }]；同時記「族群:類型」與「族群:*」（同族群別的類型也沿用）
  function remember(choices) {
    const map = loadMemory();
    const at = new Date().toISOString().slice(0, 10);
    choices.forEach(c => {
      if (!c || !c.key || !c.target) return;
      map[c.key] = { target: c.target, at };
      if (c.family) map[`${c.family}::*`] = { target: c.target, at };
    });
    return saveMemory(map);
  }
  function exportMemory() {
    return JSON.stringify({ kind: 'aidc-ifc-mapping', version: 1, map: loadMemory() }, null, 2);
  }
  // 匯入對應表：合併，同一鍵以匯入的為準；回傳筆數，格式不對回傳 -1
  function importMemory(text) {
    let obj;
    try { obj = JSON.parse(text); } catch (_) { return -1; }
    if (!obj || obj.kind !== 'aidc-ifc-mapping' || typeof obj.map !== 'object') return -1;
    const map = loadMemory();
    let n = 0;
    Object.entries(obj.map).forEach(([k, v]) => {
      if (v && typeof v.target === 'string') { map[k] = { target: v.target, at: v.at || '' }; n++; }
    });
    return saveMemory(map) ? n : -1;
  }

  const _validType = t => SPECIAL.includes(t) ||
    (typeof getObjDef === 'function' ? !!getObjDef(t) : /^[a-z0-9_]+$/.test(t || ''));

  // ── 單一構件的建議 ──
  function classify(it, memory, unitScale = 1) {
    const mem = memory || {};
    const m = mem[groupKey(it)] || mem[familyKey(it)];
    if (m && _validType(m.target)) return { target: m.target, source: 'memory' };
    if (it.deviceType) {
      const t = AIDC_ALIAS[it.deviceType] || it.deviceType;
      if (_validType(t)) return { target: t, source: 'aidc' };
    }
    for (const [re, t] of IFC_STRONG) if (re.test(it.ifcType)) return { target: t, source: 'ifc' };
    const text = `${it.family || it.name || ''} ${it.typeName || ''}`;
    for (const [re, t] of EQUIP_RULES) {
      if (re.test(text)) {
        if (t === 'container40' && it.w > 0 && it.d > 0) {
          const longMm = Math.max(it.w, it.d) * unitScale;
          if (longMm >= 4500 && longMm < 8500) return { target: 'container20', source: 'rule' };
        }
        return { target: t, source: 'rule' };
      }
    }
    if (EXCLUDE_RULES.test(text)) return { target: 'exclude', source: 'rule' };
    if (COUNT_RULES.test(text)) return { target: 'count', source: 'rule' };
    for (const [re, t] of IFC_WEAK) if (re.test(it.ifcType)) return { target: t, source: 'ifc' };
    if (/^IFCSLAB/.test(it.ifcType || '')) {
      const maxMm = Math.max(it.w || 0, it.d || 0) * unitScale;
      return { target: maxMm >= 30000 ? 'exclude' : 'pillar', source: 'ifc' };
    }
    return { target: 'unknown', source: 'none' };
  }

  const _median = arr => {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const _mostCommon = arr => {
    const c = {};
    let best = '', n = 0;
    arr.forEach(v => { if (!v) return; c[v] = (c[v] || 0) + 1; if (c[v] > n) { n = c[v]; best = v; } });
    return best;
  };

  // ── 分組：parsed.items → 依「族群:類型」分組，附建議 ──
  // 回傳依數量由多到少排序；每組 { key, family, typeName, ifcType, count, size:{w,d,h}, system, target, source, items }
  function groupItems(parsed, opts = {}) {
    const memory = opts.memory || loadMemory();
    const groups = new Map();
    (parsed.items || []).forEach(it => {
      const k = groupKey(it);
      let g = groups.get(k);
      if (!g) {
        g = { key: k, family: it.family || it.name, typeName: it.typeName || '', items: [] };
        groups.set(k, g);
      }
      g.items.push(it);
    });
    const unitScale = opts.unitScale ?? parsed.unitScale ?? 1;
    const out = [];
    groups.forEach(g => {
      const first = g.items[0];
      const sug = classify(first, memory, unitScale);
      out.push({
        ...g,
        ifcType: _mostCommon(g.items.map(i => i.ifcType)),
        count: g.items.length,
        size: {
          w: Math.round(_median(g.items.map(i => i.w))),
          d: Math.round(_median(g.items.map(i => i.d))),
          h: Math.round(_median(g.items.map(i => i.h))),
        },
        // 系統名稱去掉 Revit 自動編號（「CDU-供水-青色 2」→「CDU-供水-青色」）
        system: _mostCommon(g.items.flatMap(i => (i.systems || []).map(s => s.replace(/\s*\d+$/, '')))),
        target: sug.target,
        source: sug.source,
      });
    });
    return out.sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  }

  // 各 target 的數量統計（給確認畫面和摘要）
  function summarize(groups) {
    const s = { import: 0, exclude: 0, count: 0, unknown: 0, byType: {} };
    groups.forEach(g => {
      if (g.target === 'exclude') s.exclude += g.count;
      else if (g.target === 'count') s.count += g.count;
      else if (g.target === 'unknown') s.unknown += g.count;
      else { s.import += g.count; s.byType[g.target] = (s.byType[g.target] || 0) + g.count; }
    });
    return s;
  }

  const isImportTarget = t => !!t && !SPECIAL.includes(t);

  return { STORAGE_KEY, classify, groupItems, summarize, isImportTarget, loadMemory, remember, exportMemory, importMemory, groupKey };
})();
