// ── 設備管口資料模型、座標轉換與規格庫匯入（V1.9 Phase 1） ──────────────────
(function (root) {
  'use strict';

  const CIRCUITS = [
    { id: 'primary',        label: '一次側 (FWS)' },
    { id: 'secondary',      label: '二次側 (TCS)' },
    { id: 'evaporator',     label: '蒸發器 (CHW)' },
    { id: 'condenser',      label: '冷凝器 (CW)' },
    { id: 'coil',           label: '盤管 (Coil)' },
    { id: 'pump_suction',   label: '泵入口' },
    { id: 'pump_discharge', label: '泵出口' },
    { id: 'makeup',         label: '補水 (MU)' },
    { id: 'drain',          label: '排水 (DR)' },
    { id: 'overflow',       label: '溢流' },
    { id: 'condensate',     label: '冷凝水 (CD)' },
    { id: 'other',          label: '其他' },
  ];

  const FLOW_DIRS = [
    { id: 'in',      label: '進水 (IN)' },
    { id: 'out',     label: '出水 (OUT)' },
    { id: 'unknown', label: '未明' },
  ];

  const CONN_TYPES = [
    { id: 'flange',          label: '法蘭' },
    { id: 'sanitary_flange', label: '衛生級法蘭' },
    { id: 'groove',          label: '溝槽' },
    { id: 'thread',          label: '螺紋' },
    { id: 'weld',            label: '焊接' },
    { id: 'qdc',             label: '快接' },
    { id: 'other',           label: '其他' },
  ];

  const FACES = [
    { id: 'rear',   label: '背面 (+Y)' },
    { id: 'front',  label: '正面 (-Y)' },
    { id: 'left',   label: '左側 (-X)' },
    { id: 'right',  label: '右側 (+X)' },
    { id: 'top',    label: '頂面 (+Z)' },
    { id: 'bottom', label: '底面 (-Z)' },
  ];

  // 依迴路＋流向推導系統角色（供 Phase 2 系統/迴路接線使用）
  function inferRole(circuit, flowDir, equipType) {
    if (circuit === 'primary')   return flowDir === 'in' ? 'FWS-S' : (flowDir === 'out' ? 'FWS-R' : 'FWS');
    if (circuit === 'secondary') return flowDir === 'out' ? 'TCS-S' : (flowDir === 'in' ? 'TCS-R' : 'TCS');
    if (circuit === 'evaporator') return flowDir === 'in' ? 'CHWR' : (flowDir === 'out' ? 'CHWS' : 'CHW');
    if (circuit === 'condenser')  return flowDir === 'in' ? 'CWS' : (flowDir === 'out' ? 'CWR' : 'CW');
    if (circuit === 'coil') {
      // C2：預設建議乾冷器屬冷凝迴路 (CWS/CWR)，最終所屬以迴路表為準
      if (equipType === 'drycooler') return flowDir === 'in' ? 'CWS' : (flowDir === 'out' ? 'CWR' : 'CW');
      if (equipType === 'crac' || equipType === 'fanwall' || equipType === 'inrow') {
        return flowDir === 'in' ? 'MTFW-S' : (flowDir === 'out' ? 'MTFW-R' : 'MTFW');
      }
      return flowDir === 'in' ? 'CHWS' : (flowDir === 'out' ? 'CHWR' : 'CHW');
    }
    if (circuit === 'makeup')     return 'MU';
    if (circuit === 'drain' || circuit === 'overflow') return 'DR';
    if (circuit === 'condensate') return 'CD';
    return 'OTHER';
  }

  function defaultElevForFace(face, h) {
    const H = Number(h) > 0 ? Number(h) : 2000;
    if (face === 'top') return H;
    if (face === 'bottom') return 0;
    return Math.round(H * 0.5);
  }

  function normalizeNozzle(nz, idx, dimsMm, equipType) {
    const src = (nz && typeof nz === 'object') ? nz : {};
    const circuit = CIRCUITS.some(c => c.id === src.circuit) ? src.circuit : 'other';
    const flowDir = FLOW_DIRS.some(d => d.id === src.flowDir) ? src.flowDir : 'unknown';
    const connType = CONN_TYPES.some(c => c.id === src.connType) ? src.connType : 'other';
    const face = (src.face === null || src.face === undefined) ? null
      : (FACES.some(f => f.id === src.face) ? src.face : null);
    const exitOptions = Array.isArray(src.exitOptions)
      ? src.exitOptions.filter(f => FACES.some(x => x.id === f))
      : null;
    const dnMm = (typeof src.dnMm === 'number' && isFinite(src.dnMm) && src.dnMm > 0) ? src.dnMm : null;
    const qty = (Number.isInteger(src.qty) && src.qty > 0) ? src.qty : 1;
    const role = (typeof src.role === 'string' && src.role) ? src.role : inferRole(circuit, flowDir, equipType);
    const sizeText = src.sizeText ? String(src.sizeText) : (src.sizeRaw ? String(src.sizeRaw) : (dnMm ? `DN${dnMm}` : ''));
    const label = (typeof src.label === 'string' && src.label.trim())
      ? src.label.trim()
      : `${role}${dnMm ? ` DN${dnMm}` : (sizeText ? ` ${sizeText}` : '')}`;

    const hasExplicitPos = typeof src.offsetX === 'number' && typeof src.offsetY === 'number' && typeof src.elevMm === 'number';
    return {
      id: (typeof src.id === 'string' && src.id) ? src.id : `nz-${idx + 1}`,
      label,
      circuit,
      role,
      flowDir,
      connType,
      sizeText,
      sizeRaw: sizeText,
      dnMm,
      qty,
      face,
      exitOptions,
      offsetX: typeof src.offsetX === 'number' && isFinite(src.offsetX) ? src.offsetX : 0,
      offsetY: typeof src.offsetY === 'number' && isFinite(src.offsetY) ? src.offsetY : 0,
      elevMm: typeof src.elevMm === 'number' && isFinite(src.elevMm) ? src.elevMm : defaultElevForFace(face, dimsMm?.h),
      posEstimated: typeof src.posEstimated === 'boolean' ? src.posEstimated : !hasExplicitPos,
      note: src.note ? String(src.note) : '',
    };
  }

  // §2.7 L5：型錄僅寫朝向（face）而無精確座標時，均勻排列於該面並標記 posEstimated: true（「⚠ 位置示意」）
  function placeNozzlesOnFace(nozzles, dimsMm, equipType) {
    const w = Number(dimsMm?.w) > 0 ? Number(dimsMm.w) : 1000;
    const d = Number(dimsMm?.d) > 0 ? Number(dimsMm.d) : 1000;
    const h = Number(dimsMm?.h) > 0 ? Number(dimsMm.h) : 2000;
    const list = (nozzles || []).map((nz, i) => normalizeNozzle(nz, i, { w, d, h }, equipType));

    const groups = new Map();
    list.forEach(nz => {
      if (!nz.posEstimated) return;
      const effFace = nz.face || (Array.isArray(nz.exitOptions) && nz.exitOptions[0]) || 'rear';
      if (!groups.has(effFace)) groups.set(effFace, []);
      groups.get(effFace).push(nz);
    });

    for (const [effFace, grp] of groups) {
      const n = grp.length;
      grp.forEach((nz, i) => {
        const t = n === 1 ? 0 : ((i + 1) / (n + 1) - 0.5);
        if (effFace === 'rear' || effFace === 'front') {
          nz.offsetX = Math.round(t * w * 0.7);
          nz.offsetY = effFace === 'rear' ? Math.round(d / 2) : Math.round(-d / 2);
          nz.elevMm = Math.round(h * 0.5);
        } else if (effFace === 'left' || effFace === 'right') {
          nz.offsetX = effFace === 'left' ? Math.round(-w / 2) : Math.round(w / 2);
          nz.offsetY = Math.round(t * d * 0.7);
          nz.elevMm = Math.round(h * 0.5);
        } else if (effFace === 'top' || effFace === 'bottom') {
          nz.offsetX = Math.round(t * w * 0.7);
          nz.offsetY = Math.round(d * 0.25);
          nz.elevMm = effFace === 'top' ? h : 0;
        }
        nz.posEstimated = true;
      });
    }
    return list;
  }

  function getEffectiveNozzles(obj, equipDefaults) {
    if (!obj) return [];
    if (Array.isArray(obj.nozzles) && obj.nozzles.length) return obj.nozzles;
    const defs = equipDefaults || (typeof root.getAllUserTypeDefaults === 'function' ? root.getAllUserTypeDefaults() : null);
    const typeDef = defs && defs[obj.type];
    if (typeDef && Array.isArray(typeDef.nozzles) && typeDef.nozzles.length) {
      return placeNozzlesOnFace(typeDef.nozzles, { w: obj.w, d: obj.d, h: obj.h }, obj.type);
    }
    return [];
  }

  function nozzleWorldPos(obj, nz) {
    const rad = ((obj.rot || 0) * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const lx = Number(nz.offsetX) || 0;
    const ly = Number(nz.offsetY) || 0;
    const wx = (Number(obj.x) || 0) + lx * cos - ly * sin;
    const wy = (Number(obj.y) || 0) + lx * sin + ly * cos;
    const wz = (Number(obj.z) || 0) + (Number(nz.elevMm) || 0);

    let ldx = 0, ldy = 0, ldz = 0;
    if (nz.face === 'rear') ldy = 1;
    else if (nz.face === 'front') ldy = -1;
    else if (nz.face === 'left') ldx = -1;
    else if (nz.face === 'right') ldx = 1;
    else if (nz.face === 'top') ldz = 1;
    else if (nz.face === 'bottom') ldz = -1;

    return {
      x: wx,
      y: wy,
      z: wz,
      dirX: ldx * cos - ldy * sin,
      dirY: ldx * sin + ldy * cos,
      dirZ: ldz,
    };
  }

  const CATEGORY_TO_EQUIP_TYPE = {
    cdu: 'cdu',
    chiller: 'chiller',
    cooling_tower: 'cooling_tower',
    dry_cooler: 'drycooler',
    fan_wall: 'fanwall',
    crah: 'crac',
    inrow: 'inrow',
    rdhx: 'sidecar',
    pump: 'pump_station',
    buffer_tank: 'buffer_tank',
  };

  function importCatalogJson(rawJson) {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (!parsed || !Array.isArray(parsed.items)) {
      throw new Error('無效的設備規格庫匯出檔：缺少 items 陣列');
    }
    return parsed.items.map(it => {
      const equipType = CATEGORY_TO_EQUIP_TYPE[it.category_key] || it.category_key || 'cdu';
      const v = it.values || {};
      const dims = it.dims || v.dims_norm || v.dims_mm || {};
      const w = Number(dims.w) > 0 ? Number(dims.w) : null;
      const d = Number(dims.d) > 0 ? Number(dims.d) : null;
      const h = Number(dims.h) > 0 ? Number(dims.h) : null;
      const weightKg = Number(it.weight_kg || v.weight_operating_kg) > 0 ? Number(it.weight_kg || v.weight_operating_kg) : null;
      const capKw = Number(it.capacity_kw) > 0 ? Number(it.capacity_kw) : null;
      const pwrKw = Number(it.power_kw || v.power_kw || v.motor_rated_kw) > 0 ? Number(it.power_kw || v.power_kw || v.motor_rated_kw) : null;
      const rawNozzles = Array.isArray(it.nozzles) ? it.nozzles : (Array.isArray(v.nozzles) ? v.nozzles : []);
      const nozzles = placeNozzlesOnFace(rawNozzles, { w: w || 1200, d: d || 1200, h: h || 2200 }, equipType);
      return {
        uid: it.uid || `${it.category_key}|${it.vendor}|${it.model}`,
        equipType,
        categoryName: it.category_name || it.category_key || '',
        vendor: it.vendor || '',
        model: it.model || '',
        confidential: !!it.confidential,
        src: it.src || {},
        flows: it.flows || null,
        pressure_drops_kpa: it.pressure_drops_kpa || null,
        w, d, h, weightKg, capacityKw: capKw, powerKw: pwrKw,
        nozzles,
        summaryNozzles: it.summary_nozzles || formatNozzleSummary(nozzles),
        catalogRef: {
          uid: it.uid || '',
          vendor: it.vendor || '',
          model: it.model || '',
          confidential: !!it.confidential,
          src: it.src || {},
        },
      };
    });
  }

  // §2.7 L6：重新匯入時只列出新舊差異，不直接覆蓋
  function diffCatalogAgainstDefaults(importedItems, existingDefaults) {
    const diffs = [];
    const defs = existingDefaults || {};
    for (const item of (importedItems || [])) {
      const cur = defs[item.equipType];
      if (!cur) continue;
      const changes = [];
      if (item.w && cur.w !== item.w) changes.push({ field: 'w', oldVal: cur.w, newVal: item.w });
      if (item.d && cur.d !== item.d) changes.push({ field: 'd', oldVal: cur.d, newVal: item.d });
      if (item.h && cur.h !== item.h) changes.push({ field: 'h', oldVal: cur.h, newVal: item.h });
      if (item.weightKg && cur.weightKg !== item.weightKg) changes.push({ field: 'weightKg', oldVal: cur.weightKg, newVal: item.weightKg });
      const oldNoz = formatNozzleSummary(cur.nozzles);
      const newNoz = formatNozzleSummary(item.nozzles);
      if (newNoz && oldNoz !== newNoz) changes.push({ field: 'nozzles', oldVal: oldNoz || '無', newVal: newNoz });
      if (changes.length) diffs.push({ equipType: item.equipType, uid: item.uid, model: item.model, changes });
    }
    return diffs;
  }

  function formatNozzleSummary(nozzles) {
    if (!Array.isArray(nozzles) || !nozzles.length) return '';
    return nozzles.map(nz => `${nz.role || nz.circuit}(${nz.sizeRaw || (nz.dnMm ? 'DN' + nz.dnMm : '?')})`).join(', ');
  }

  // ── V1.9 Phase 2：系統角色對應與管口連線檢核 ───────────────────────────
  // C1 & C3：TCS / HTFW / MTFW 使用各自專用管型，不再與冷水或冷卻水混用
  const ROLE_PIPE_SYSTEM = {
    'FWS-S': 'htfw_s', 'HTFW-S': 'htfw_s',
    'FWS-R': 'htfw_r', 'HTFW-R': 'htfw_r',
    'MTFW-S': 'mtfw_s', 'MTFW-R': 'mtfw_r',
    'CHWS': 'chws', 'CHWR': 'chwr',
    'TCS-S': 'tcs_s', 'TCS-R': 'tcs_r',
    'CWS': 'cdws', 'CWR': 'cdwr',
    'MU': 'cdws', 'DR': 'other', 'CD': 'other', 'OTHER': 'other',
  };

  function pipeSystemForRole(role) {
    return ROLE_PIPE_SYSTEM[role] || 'other';
  }

  // 檢查已繪製管線與設備管口的系統／口徑一致性
  function validateNozzleConnections(objects, equipDefaults, snapMm = 250) {
    const warnings = [];
    const objs = objects || [];
    const pipes = objs.filter(o => o && o.type === 'pipe' && Array.isArray(o.points) && o.points.length >= 2);
    const equips = objs.filter(o => o && o.type !== 'pipe' && o.type !== 'cable_tray' && o.type !== 'busway' && o.type !== 'duct');

    const endpoints = [];
    for (const eq of equips) {
      const nozs = getEffectiveNozzles(eq, equipDefaults);
      nozs.forEach(nz => {
        const wp = nozzleWorldPos(eq, nz);
        endpoints.push({ eq, nz, wp });
      });
    }

    for (const pipe of pipes) {
      const pts = [pipe.points[0], pipe.points[pipe.points.length - 1]];
      const pipeSys = pipe.pipeType || pipe.system || 'chws';
      const pipeDn = Number(pipe.diamMm || pipe.dnMm || pipe.diameterMm || 0);
      for (const pt of pts) {
        const pz = pt.z != null ? pt.z : (pipe.elevation || 0);
        let best = null, bestD = Infinity;
        for (const ep of endpoints) {
          const d = Math.hypot((pt.x || 0) - ep.wp.x, (pt.y || 0) - ep.wp.y);
          if (d <= snapMm && Math.abs(pz - ep.wp.z) <= 600 && d < bestD) {
            best = ep; bestD = d;
          }
        }
        if (!best) continue;
        const expectedSys = pipeSystemForRole(best.nz.role);
        if (expectedSys !== 'other' && pipeSys !== expectedSys) {
          warnings.push({
            kind: 'role_mismatch',
            pipeId: pipe.id,
            equipId: best.eq.id,
            nozzleId: best.nz.id,
            msg: `管線(${pipe.label || pipeSys}) 接到 ${best.eq.label || best.eq.type} 的 ${best.nz.role} 管口，系統不符`,
          });
        }
        if (pipeDn > 0 && best.nz.dnMm > 0 && pipeDn !== best.nz.dnMm) {
          warnings.push({
            kind: 'dn_mismatch',
            pipeId: pipe.id,
            equipId: best.eq.id,
            nozzleId: best.nz.id,
            msg: `管線 DN${pipeDn} 與 ${best.eq.label || best.eq.type} 管口 DN${best.nz.dnMm} 口徑不同（需大小頭）`,
          });
        }
      }
    }
    return warnings;
  }

  // §2.7 L5：自動配管前檢查，缺口徑或朝向的設備停下來列出，不自行猜測補值
  function checkAutoRouteReadiness(objects, equipDefaults) {
    const missing = [];
    for (const eq of (objects || [])) {
      if (!eq || !['cdu', 'chiller', 'cooling_tower', 'drycooler', 'fanwall', 'crac', 'inrow', 'sidecar', 'pump_station', 'buffer_tank'].includes(eq.type)) continue;
      const nozs = getEffectiveNozzles(eq, equipDefaults);
      if (!nozs.length) {
        missing.push({ id: eq.id, label: eq.label || eq.type, reason: '無管口資料' });
        continue;
      }
      const bad = nozs.filter(n => !(n.dnMm > 0) || !n.face);
      if (bad.length) {
        missing.push({ id: eq.id, label: eq.label || eq.type, reason: `缺少口徑或朝向（${bad.length} 口）` });
      }
    }
    return { ready: missing.length === 0, missing };
  }

  // §2.7 L3：開發與測試用假資料（不含任何原廠或機密型號）
  function buildMockCatalogExport() {
    return {
      schema: 'aidc-equipment-library-export-v1',
      generated_at: '2026-12-02',
      items: [
        {
          uid: 'cdu|demo-vendor|demo-cdu-2000',
          category_key: 'cdu',
          category_name: 'CDU (冷卻分配單元)',
          vendor: 'Demo-Vendor',
          model: 'Demo-CDU-2000',
          confidential: false,
          capacity_kw: 2000,
          weight_kg: 1850,
          src: { capacity_kw: 'Demo_CDU_Catalog.pdf 第5頁', nozzles: 'Demo_CDU_Catalog.pdf 第12頁' },
          values: {
            dims_norm: { w: 1200, d: 1200, h: 2200 },
            weight_operating_kg: 1850,
            power_kw: 18,
            nozzles: [
              { circuit: 'primary', flowDir: 'in', sizeRaw: '6 in.', dnMm: 150, connType: 'sanitary_flange', face: 'rear', exitOptions: ['top', 'bottom'], pos: null, qty: 1, note: 'Demo FWS In' },
              { circuit: 'primary', flowDir: 'out', sizeRaw: '6 in.', dnMm: 150, connType: 'sanitary_flange', face: 'rear', exitOptions: ['top', 'bottom'], pos: null, qty: 1, note: 'Demo FWS Out' },
              { circuit: 'secondary', flowDir: 'out', sizeRaw: '6 in.', dnMm: 150, connType: 'sanitary_flange', face: 'rear', exitOptions: ['top', 'bottom'], pos: null, qty: 1, note: 'Demo TCS Supply' },
              { circuit: 'secondary', flowDir: 'in', sizeRaw: '6 in.', dnMm: 150, connType: 'sanitary_flange', face: 'rear', exitOptions: ['top', 'bottom'], pos: null, qty: 1, note: 'Demo TCS Return' },
            ],
          },
        },
        {
          uid: 'fan_wall|demo-vendor|demo-fw-400',
          category_key: 'fan_wall',
          category_name: '風牆機',
          vendor: 'Demo-Vendor',
          model: 'Demo-FW-400',
          confidential: true,
          capacity_kw: 400,
          weight_kg: 2100,
          src: { capacity_kw: 'Demo_FW_Spec.pdf 第3頁', nozzles: 'Demo_FW_Spec.pdf 第8頁' },
          values: {
            dims_norm: { w: 3200, d: 1400, h: 2800 },
            weight_operating_kg: 2100,
            power_kw: 16,
            nozzles: [
              { circuit: 'coil', flowDir: 'in', sizeRaw: 'DN 80', dnMm: 80, connType: 'flange', face: 'top', exitOptions: ['top'], pos: null, qty: 1, note: 'Demo CHW Supply' },
              { circuit: 'coil', flowDir: 'out', sizeRaw: 'DN 80', dnMm: 80, connType: 'flange', face: 'top', exitOptions: ['top'], pos: null, qty: 1, note: 'Demo CHW Return' },
            ],
          },
        },
      ],
    };
  }

  const Nozzles = {
    CIRCUITS,
    FLOW_DIRS,
    CONN_TYPES,
    FACES,
    inferRole,
    normalizeNozzle,
    placeNozzlesOnFace,
    getEffectiveNozzles,
    nozzleWorldPos,
    importCatalogJson,
    diffCatalogAgainstDefaults,
    formatNozzleSummary,
    pipeSystemForRole,
    validateNozzleConnections,
    checkAutoRouteReadiness,
    buildMockCatalogExport,
  };

  root.Nozzles = Nozzles;
  if (typeof module !== 'undefined' && module.exports) module.exports = Nozzles;
})(typeof window !== 'undefined' ? window : globalThis);
