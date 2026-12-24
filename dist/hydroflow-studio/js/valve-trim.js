(function (global) {
  'use strict';

  // ── 設備內建閥件 (Equipment Valve Trim) ─────────────────────────
  // 不再把閥件當獨立節點擺放：每台設備自帶「進水側 / 出水側」閥件組，
  // 依接管流速逐件計算局部損失，並自動產生閥件數量清單。
  //
  // K 值：全開、紊流，取 Crane TP-410 / ASHRAE Fundamentals Ch.22 常用代表值
  // 固定壓降件 (控制閥/平衡閥)：以設計選型壓降計 (kPa)，可於屬性面板逐台修改
  const ITEMS = {
    iso:    { name: '隔離閥',       short: 'ISO',  kind: 'K', K: null,  note: 'DN≤50 球閥 K0.05 · DN≥65 蝶閥 K0.7' },
    str:    { name: 'Y 型過濾器',   short: 'STR',  kind: 'K', K: 2.5,   note: '清潔濾網 K≈2.5' },
    flex:   { name: '防震軟接頭',   short: 'FLX',  kind: 'K', K: 0.2,   note: '橡膠可撓接頭' },
    check:  { name: '止回閥',       short: 'CHK',  kind: 'K', K: 2.0,   note: '擺動式/靜音式 K≈2.0' },
    flowsw: { name: '流量開關',     short: 'FS',   kind: 'K', K: 0.2,   note: '葉片式' },
    cv2:    { name: '電動二通閥',   short: '2WV',  kind: 'dp', dp: 30,  note: '設計壓降 (閥權度 ≥ 0.5)' },
    picv:   { name: 'PICV 壓差無關閥', short: 'PICV', kind: 'dp', dp: 30, note: '最小啟動壓差' },
    bal:    { name: '平衡閥',       short: 'BV',   kind: 'dp', dp: 5,   note: '量測所需最小壓降' },
    gauge:  { name: '壓力錶+溫度計', short: 'PT',  kind: 'inst', K: 0,  note: '儀表，不計壓損' }
  };

  const ORDER = ['iso', 'str', 'flex', 'check', 'flowsw', 'cv2', 'picv', 'bal', 'gauge'];

  // 舊 v8 valvePkg → v9 閥件組
  const PRESETS = {
    chiller_kit:  { label: '主機標準', in: { iso: 1, str: 1, gauge: 1 }, out: { iso: 1, flowsw: 1, gauge: 1 } },
    pump_kit:     { label: '泵浦標準', in: { iso: 1, str: 1, flex: 1, gauge: 1 }, out: { flex: 1, check: 1, iso: 1, gauge: 1 } },
    std_terminal: { label: '末端標準', in: { iso: 1, str: 1 }, out: { cv2: 1, bal: 1, iso: 1 } },
    picv_terminal:{ label: '末端 PICV', in: { iso: 1, str: 1 }, out: { picv: 1, iso: 1 } },
    simple_iso:   { label: '進出隔離', in: { iso: 1 }, out: { iso: 1 } },
    inlet_iso:    { label: '僅進口隔離', in: { iso: 1 }, out: {} },
    none:         { label: '無閥件', in: {}, out: {} }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function defaultPresetKey(def) {
    if (!def) return 'none';
    if (def.role === 'distribution') return 'inlet_iso';
    return def.defaultValvePkg || 'none';
  }

  // 取得節點的閥件組 (舊專案無 trim 時依 valvePkg 或設備預設推導)
  function getTrim(node, def) {
    if (node.trim && node.trim.in && node.trim.out) return node.trim;
    const key = node.valvePkg && PRESETS[node.valvePkg] ? node.valvePkg : defaultPresetKey(def);
    const pr = PRESETS[key] || PRESETS.none;
    return { in: clone(pr.in), out: clone(pr.out) };
  }

  function isoK(dn) { return dn && dn <= 50 ? 0.05 : 0.7; }
  function isoName(dn) { return dn && dn <= 50 ? '球閥' : '蝶閥'; }

  function itemDp(node, key) {
    const it = ITEMS[key];
    const ov = node.trimDp && Number.isFinite(Number(node.trimDp[key])) ? Number(node.trimDp[key]) : null;
    return ov != null ? ov : it.dp;
  }

  // 單側損失 (kPa)：sideObj = {key: count}, side = {v, dn}
  function sideLoss(node, sideObj, side, rho) {
    const pv = 0.5 * rho * (side.v || 0) * (side.v || 0);
    let kSum = 0, fixedKpa = 0;
    const rows = [];
    ORDER.forEach(key => {
      const cnt = Number(sideObj[key]) || 0;
      if (!cnt) return;
      const it = ITEMS[key];
      let kpa = 0, K = 0;
      if (it.kind === 'K') { K = key === 'iso' ? isoK(side.dn) : it.K; kSum += K * cnt; kpa = K * cnt * pv / 1000; }
      else if (it.kind === 'dp') { kpa = itemDp(node, key) * cnt; fixedKpa += kpa; }
      rows.push({ key, cnt, K, kpa });
    });
    return { kSum, fixedKpa, kpa: kSum * pv / 1000 + fixedKpa, rows };
  }

  function trimLoss(node, def, inSide, outSide, rho) {
    const trim = getTrim(node, def);
    const a = sideLoss(node, trim.in, inSide, rho);
    const b = sideLoss(node, trim.out, outSide && outSide.v != null ? outSide : inSide, rho);
    return { in: a, out: b, kpa: a.kpa + b.kpa };
  }

  function countItems(trim) {
    let n = 0;
    ['in', 'out'].forEach(s => Object.values(trim[s] || {}).forEach(c => { n += Number(c) || 0; }));
    return n;
  }

  // 閥件數量清單：每側閥件 × 該側接管數 (以各接管 DN 計)；未接管側沿用另一側 DN
  function buildBoq(state, comp) {
    const D = global.HF_EQUIP;
    const agg = {};
    const add = (key, dn, cnt, tag) => {
      const it = ITEMS[key];
      const name = key === 'iso' ? isoName(dn) : it.name;
      const k = `${name}|${dn}`;
      if (!agg[k]) agg[k] = { name, dn, qty: 0, tags: new Set(), kind: it.kind };
      agg[k].qty += cnt;
      agg[k].tags.add(tag);
    };
    state.nodes.forEach(n => {
      const def = D.EQUIP_DEFS[n.type];
      if (!def || def.hidden) return;
      const trim = getTrim(n, def);
      // 主機冷凝器側、板換二次側是另一組接管，各配一套閥件
      const isAux = (e, out) => def.role === 'source' ? comp.pipeResults[e.pipe.id]?.loopType === 'CW'
        : def.role === 'hx' && (out ? e.isSecEdge : ['sec_in', 'tcr_in'].includes(e.toPortId));
      const list = (edges, out, aux) => (edges || []).filter(e => Boolean(isAux(e, out)) === aux).map(e => comp.pipeResults[e.pipe.id]).filter(Boolean);
      const duty = D.dutyUnits(n);
      const mult = duty + D.standbyUnits(n);
      // 多台末端：閥件裝在每台設備上，口徑依單台流量選管 (同流速/比摩阻準則)，非分支管 DN
      const unitDn = pr => {
        if (duty <= 1 || !global.HF_HYD) return pr.dn;
        const mat = D.MATERIALS[pr.material || 'steel'] || D.MATERIALS.steel;
        return global.HF_HYD.selectAutoPipeSize(pr.flowLpm / duty, mat, pr.loopType === 'CW' ? comp.cwFluid : comp.fluid).dn;
      };
      [false, true].flatMap(aux => {
        const ins = list(comp.inEdges[n.id], false, aux), outs = list(comp.outEdges[n.id], true, aux);
        return [['in', ins, outs], ['out', outs, ins]];
      }).forEach(([s, own, other]) => {
        const conn = own.length ? own : other.slice(0, 1);
        if (!conn.length) return;
        // 末端設備回水側通常未畫出：以進水管 DN 計 1 組
        const use = (s === 'out' && !own.length) ? conn.slice(0, 1) : conn;
        Object.entries(trim[s] || {}).forEach(([key, cnt]) => {
          if (!cnt || !ITEMS[key]) return;
          use.forEach(pr => add(key, unitDn(pr), cnt * mult, n.tag || def.abbr));
        });
      });
    });
    return Object.values(agg)
      .map(r => ({ ...r, tags: Array.from(r.tags) }))
      .sort((a, b) => ORDER.indexOf(keyOf(a.name)) - ORDER.indexOf(keyOf(b.name)) || a.dn - b.dn);
  }
  function keyOf(name) {
    if (name === '球閥' || name === '蝶閥') return 'iso';
    return ORDER.find(k => ITEMS[k].name === name) || 'gauge';
  }

  // ── 迷你閥件圖示 (12×10，用於設備卡閥件列) ──
  const GLYPH = {
    iso:    '<path d="M1 1 L11 9 L11 1 L1 9 Z" fill="#fff" stroke="#334155" stroke-width="1.1"/>',
    str:    '<path d="M0 3h12" stroke="#334155" stroke-width="1.3"/><path d="M4 3 L9 9" stroke="#334155" stroke-width="2.4" stroke-linecap="round"/>',
    flex:   '<path d="M0 5 Q1.5 1 3 5 T6 5 T9 5 T12 5" fill="none" stroke="#334155" stroke-width="1.2"/>',
    check:  '<path d="M1 1 L11 9 L11 1 L1 9 Z" fill="#fff" stroke="#334155" stroke-width="1.1"/><path d="M6 1v8" stroke="#334155" stroke-width="1.1"/>',
    flowsw: '<path d="M0 7h12" stroke="#334155" stroke-width="1.2"/><path d="M6 7V2" stroke="#334155" stroke-width="1.2"/><circle cx="6" cy="2" r="1.6" fill="#334155"/>',
    cv2:    '<path d="M1 3 L11 9 L11 3 L1 9 Z" fill="#fff" stroke="#0F172A" stroke-width="1.1"/><path d="M6 6V1.5" stroke="#0F172A" stroke-width="1"/><rect x="3" y="0" width="6" height="2.4" rx="0.6" fill="#0F172A"/>',
    picv:   '<path d="M1 3 L11 9 L11 3 L1 9 Z" fill="#CCFBF1" stroke="#0F766E" stroke-width="1.1"/><circle cx="6" cy="1.8" r="1.8" fill="#0F766E"/>',
    bal:    '<path d="M1 3 L11 9 L11 3 L1 9 Z" fill="#fff" stroke="#334155" stroke-width="1.1"/><path d="M6 6V1M3 1h6" stroke="#334155" stroke-width="1.1"/>',
    gauge:  '<circle cx="6" cy="5" r="4" fill="#fff" stroke="#334155" stroke-width="1.1"/><path d="M6 5 L8.4 3" stroke="#DC2626" stroke-width="1"/>'
  };

  global.HF_TRIM = { ITEMS, ORDER, PRESETS, GLYPH, getTrim, trimLoss, sideLoss, countItems, buildBoq, defaultPresetKey, isoName, itemDp };
})(typeof window !== 'undefined' ? window : globalThis);
