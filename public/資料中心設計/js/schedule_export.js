// ── 排程交換檔匯出（V1.5 P1-1）：資料中心設計 → 專案管理 ──────────────────
// 即時讀取畫布 state.objects 與 IfcImport 管路統計，依設備子屬性對應知識庫系統／區域代碼。
const ScheduleExport = (() => {
  const BACKBONE_DC = ['ARC', 'HV', 'FP', 'FA', 'BMS', 'CX'];
  const SKIP_TYPES = new Set(['pillar', 'wall', 'door', 'dim', 'note', 'zone', 'hot_contain', 'room']);

  function _guessPipeSysCode(sysName, cat) {
    const s = String(sysName || '').toLowerCase();
    if (cat === 'cable_tray' || /cable|tray|emt|busway|bus|power|elec|電|橋架/.test(s)) {
      return /elv|fiber|weak|net|弱電|網路|監控/.test(s) ? 'ELV' : 'LV';
    }
    if (/氣體|fm-?200|novec|inergen|gas.*fire|氣滅/.test(s)) return 'GX';
    if (/fire|sprink|消防|灑水|噴淋/.test(s)) return 'FP';
    if (/fws|一次側|primary/i.test(s)) return 'CHW';
    if (/cdu|tcs|rdhx|liquid|液冷/.test(s)) return 'LIQ';
    if (/chw|cdw|chiller|cooling|冰水|冷卻|冷却|低溫水/.test(s)) return 'CHW';
    if (cat === 'duct' || /duct|ahu|oau|doas|air|風/.test(s)) return 'AIR';
    return '';
  }

  function _classifyObj(o) {
    const t = o.type;
    if (SKIP_TYPES.has(t)) return null;
    if (t === 'rack') return { sysCode: 'CX', areaCode: 'DH' };
    if (t === 'netrack') return { sysCode: 'ELV', areaCode: 'DH' };
    if (t === 'cdu' || t === 'l2a_cdu' || t === 'row_manifold') return { sysCode: 'LIQ', areaCode: 'DH' };
    if (t === 'crac' || t === 'inrow' || t === 'fanwall') return { sysCode: 'AIR', areaCode: 'DH' };
    if (t === 'chiller') {
      return { sysCode: 'CHW', areaCode: o.coolType === 'watercooled' ? 'CUB' : 'YARD' };
    }
    if (t === 'cooling_tower') return { sysCode: 'CHW', areaCode: 'YARD' };
    if (t === 'drycooler') return { sysCode: 'CHW', areaCode: 'YARD', isDryCooler: true };
    if (t === 'pump_station') {
      return o.pumpType === 'tcs' ? { sysCode: 'LIQ', areaCode: 'DH' } : { sysCode: 'CHW', areaCode: 'CUB' };
    }
    if (t === 'buffer_tank') {
      return o.tankType === 'cdu_buffer' ? { sysCode: 'LIQ', areaCode: 'DH' } : { sysCode: 'CHW', areaCode: 'CUB' };
    }
    if (t === 'plate_hex') {
      if (o.hexType === 'free_cool') return { sysCode: 'CHW', areaCode: 'CUB' };
      return { unmapped: true, reason: '板換未區分 CHW / LIQ', suggest: ['CHW', 'LIQ'] };
    }
    if (t === 'ups' || t === 'battery') return { sysCode: 'UPS', areaCode: 'MEP' };
    if (t === 'pdu' || t === 'busway') return { sysCode: 'LV', areaCode: 'MEP' };
    if (t === 'busduct') {
      return o.c_type === 'pipe' ? { sysCode: 'CHW', areaCode: 'CUB' } : { sysCode: 'LV', areaCode: 'MEP' };
    }
    if (t === 'cable_tray') {
      return { sysCode: (o.traySystem === 'elv' || o.traySystem === 'fiber' || o.traySystem === 'weak') ? 'ELV' : 'LV', areaCode: 'MEP' };
    }
    if (t === 'genset') return { sysCode: 'GEN', areaCode: 'YARD' };
    if (t === 'firecab') return { sysCode: 'GX', areaCode: 'DH' };
    if (t === 'transformer' && /(^|[^a-z])rmu([^a-z]|$)/i.test(`${o.label || ''} ${o.ifcFamily || ''} ${o.name || ''}`)) {
      return { sysCode: 'HV', areaCode: 'SS' };
    }
    if (t === 'container20' || t === 'container40') return { sysCode: 'ARC', areaCode: 'YARD' };
    if (t === 'pipe') {
      const pt = String(o.pipeType || '').toLowerCase();
      if (/chw|cdw|htfw|mtfw/.test(pt)) return { sysCode: 'CHW', areaCode: 'CUB' };
      if (/tcs|fws|cdu|liq/.test(pt)) return { sysCode: 'LIQ', areaCode: 'DH' };
      if (/fire|fp/.test(pt)) return { sysCode: 'FP', areaCode: 'DH' };
      return { unmapped: true, reason: '管線未指定系統', suggest: ['CHW', 'LIQ', 'FP'] };
    }
    return { unmapped: true, reason: '無法自動判別所屬系統', suggest: ['HV', 'LV', 'CHW', 'LIQ'] };
  }

  function buildExchange(sceneState, ifcSummary, projectName) {
    const st = sceneState || (typeof state !== 'undefined' ? state : { objects: [], floors: [] });
    const objs = Array.isArray(st.objects) ? st.objects : [];
    const floorsRaw = Array.isArray(st.floors) && st.floors.length
      ? st.floors
      : [{ id: 0, name: '1F', heightMm: 5400 }];
    const floorNameOf = fid => {
      const f = floorsRaw.find(x => String(x.id) === String(fid));
      return f ? f.name : '1F';
    };

    const sum = ifcSummary !== undefined
      ? ifcSummary
      : (typeof IfcImport !== 'undefined' && IfcImport.getLastSummary ? IfcImport.getLastSummary() : null);

    const hasChiller = objs.some(o => o.type === 'chiller');
    const hasWaterCdu = objs.some(o => o.type === 'cdu');
    const hasL2aOrDry = objs.some(o => o.type === 'l2a_cdu' || o.type === 'drycooler');
    const noChillerLiquidOnly = !hasChiller && !hasWaterCdu && hasL2aOrDry;

    const areaSet = new Set(['SS']);
    const sysSet = new Set(BACKBONE_DC);
    const equipMap = new Map();
    const unmappedMap = new Map();
    const activeFloorNames = new Set();

    const typeLabel = t => (typeof getObjDef === 'function' && getObjDef(t)?.label) || t;

    objs.forEach(o => {
      const c = _classifyObj(o);
      if (!c) return;
      const fl = floorNameOf(o.floor ?? 0);
      if (c.unmapped) {
        const uk = `${o.type}|${c.reason}`;
        let u = unmappedMap.get(uk);
        if (!u) {
          u = { type: o.type, label: typeLabel(o.type), count: 0, reason: c.reason, suggest: c.suggest || [] };
          unmappedMap.set(uk, u);
        }
        u.count++;
        return;
      }

      let sysCode = c.sysCode;
      if (c.isDryCooler && !hasChiller) sysCode = 'LIQ';
      sysSet.add(sysCode);
      areaSet.add(c.areaCode);
      if (c.areaCode === 'DH') activeFloorNames.add(fl);

      const ek = `${o.type}|${sysCode}|${c.areaCode}|${fl}`;
      let rec = equipMap.get(ek);
      if (!rec) {
        rec = {
          type: o.type,
          label: typeLabel(o.type),
          sysCode,
          areaCode: c.areaCode,
          floor: fl,
          count: 0,
          totalCapacityKw: 0,
          totalKva: 0,
          typeCodes: [],
          nozzleSummary: '',
          catalogRefs: [],
        };
        equipMap.set(ek, rec);
      }
      rec.count++;
      if (!rec.nozzleSummary && typeof Nozzles !== 'undefined') {
        const nozs = Nozzles.getEffectiveNozzles(o);
        if (nozs.length) rec.nozzleSummary = Nozzles.formatNozzleSummary(nozs);
      }
      if (o.catalogRef && o.catalogRef.uid && !rec.catalogRefs.some(r => r.uid === o.catalogRef.uid)) {
        rec.catalogRefs.push({
          uid: o.catalogRef.uid,
          vendor: o.catalogRef.vendor || '',
          model: o.catalogRef.model || '',
          confidential: !!o.catalogRef.confidential,
          src: o.catalogRef.src || {},
        });
      }
      if (o.typeId && typeof EquipTypes !== 'undefined') {
        const et = EquipTypes.getTypeById(o.typeId);
        if (et && et.code && !rec.typeCodes.includes(et.code)) rec.typeCodes.push(et.code);
      }
      const kw = Number(o.powerKw || o.coolingKw || o.kw || 0) || 0;
      if (kw > 0) rec.totalCapacityKw = Math.round((rec.totalCapacityKw + kw) * 10) / 10;
      const kva = Number(o.kva || 0) || 0;
      if (kva > 0) rec.totalKva = Math.round((rec.totalKva + kva) * 10) / 10;
    });

    const pipeSystems = (sum?.pipeLengthBySystem || []).map(p => {
      const cat = p.category || 'pipe';
      const sysCode = _guessPipeSysCode(p.system, cat);
      if (sysCode) sysSet.add(sysCode);
      return {
        system: p.system,
        category: cat,
        sysCode,
        count: p.count,
        lengthM: p.lengthM,
      };
    });

    const countOnly = (sum?.countOnly || []).map(r => {
      const name = `${r.family || ''} ${r.typeName || ''}`;
      let sysCode = '';
      if (/火警.*總機|fire\s*alarm/i.test(name)) sysCode = 'FA';
      else if (/水冷背門|rdhx/i.test(name)) sysCode = 'LIQ';
      else if (/防火風門|fire.*damper|fire.*風門|風門.*fire/i.test(name)) sysCode = 'AIR';
      else sysCode = _guessPipeSysCode(r.system || name, 'pipe');
      if (sysCode) sysSet.add(sysCode);
      return {
        family: r.family || '',
        typeName: r.typeName || '',
        count: r.count || 0,
        system: r.system || '',
        sysCode,
      };
    });

    const zones = (activeFloorNames.size ? [...activeFloorNames] : [floorsRaw[0].name]).map(fl => ({
      id: fl,
      name: `${fl} 機房`,
      areaCode: 'DH',
    }));

    const pName = projectName
      || (typeof ProjectManager !== 'undefined' && ProjectManager.getCurrentName ? ProjectManager.getCurrentName() : '')
      || st.projectName
      || '未命名資料中心';

    return {
      kind: 'aidc-schedule-exchange',
      version: 1,
      exportedAt: new Date().toISOString(),
      projectName: pName,
      projectType: 'dc',
      floors: floorsRaw.map(f => ({ id: f.id, name: f.name, heightMm: f.heightMm || 5400 })),
      zones,
      areas: [...areaSet],
      systems: [...sysSet],
      noChillerLiquidOnly,
      equipmentTypes: typeof EquipTypes !== 'undefined' ? structuredClone(EquipTypes.getTypes()) : [],
      equipment: [...equipMap.values()].sort((a, b) => b.count - a.count),
      unmapped: [...unmappedMap.values()].sort((a, b) => b.count - a.count),
      pipeSystems,
      countOnly,
      backboneForced: BACKBONE_DC,
      capacityWarning: '容量為程式預設值，非設計值，請依設計資料修改',
    };
  }

  function download() {
    const data = buildExchange();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${data.projectName}_排程交換檔.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    if (typeof Toast !== 'undefined') {
      Toast.show(`已匯出排程交換檔（${data.equipment.reduce((s, e) => s + e.count, 0)} 件設備、${data.pipeSystems.length} 條管路系統）`, 'success');
    }
  }

  return { buildExchange, download };
})();
