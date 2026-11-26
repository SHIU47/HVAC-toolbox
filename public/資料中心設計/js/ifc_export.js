// ── IFC4 (BIM) 匯出模組（純離線生成 ISO-10303-21 STEP ASCII 檔，支援 Revit 開啟/連結） ──
const IfcExport = (() => {

  function _ifcGuid() {
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    let out = '';
    for (let i = 0; i < 22; i++) {
      out += chars[Math.floor(Math.random() * 64)];
    }
    return out;
  }

  // 將中文字元轉為 IFC STEP 標準 \X2\...\X0\ 編碼，確保 Revit 讀取不亂碼
  function _ifcStr(s) {
    const raw = String(s || '');
    let out = '';
    let hexBuf = '';
    for (let i = 0; i < raw.length; i++) {
      const code = raw.charCodeAt(i);
      if (code >= 32 && code <= 126) {
        if (hexBuf) { out += `\\X2\\${hexBuf}\\X0\\`; hexBuf = ''; }
        out += raw[i] === "'" ? "''" : raw[i] === '\\' ? '\\\\' : raw[i];
      } else {
        hexBuf += code.toString(16).toUpperCase().padStart(4, '0');
      }
    }
    if (hexBuf) out += `\\X2\\${hexBuf}\\X0\\`;
    return `'${out}'`;
  }

  function _fmt(n) {
    const v = Number(n) || 0;
    return Number.isInteger(v) ? `${v}.` : v.toFixed(3).replace(/0+$/, '');
  }

  function _mapAppToIfcClass(type) {
    if (type === 'wall') return 'IFCWALLSTANDARDCASE';
    if (type === 'pillar') return 'IFCCOLUMN';
    if (type === 'door') return 'IFCDOOR';
    if (type === 'cable_tray') return 'IFCCABLECARRIERSEGMENT';
    if (type === 'pipe') return 'IFCFLOWSEGMENT';
    if (type === 'rack' || type === 'netrack') return 'IFCFURNISHINGELEMENT';
    if (['ups', 'battery', 'pdu', 'genset', 'transformer', 'busduct'].includes(type)) return 'IFCELECTRICDISTRIBUTIONBOARD';
    if (['chiller', 'cooling_tower', 'drycooler', 'crac', 'cdu', 'inrow', 'fanwall', 'sidecar', 'l2a_cdu', 'pump_station', 'plate_hex', 'buffer_tank'].includes(type)) {
      return 'IFCENERGYCONVERSIONDEVICE';
    }
    return 'IFCBUILDINGELEMENTPROXY';
  }

  function generate() {
    const st = (typeof App !== 'undefined' && App.getState) ? App.getState() : state;
    const sc = (typeof App !== 'undefined' && App.getScene) ? App.getScene() : scene;
    const meta = (typeof ProjectManager !== 'undefined' && ProjectManager.getCurrentMeta) ? ProjectManager.getCurrentMeta() : null;
    const projName = meta?.name || 'DataCenter_Layout';
    const W = sc?.widthMm || 30000;

    const lines = [];
    let nextId = 1;
    const add = stmt => {
      const id = nextId++;
      lines.push(`#${id}=${stmt};`);
      return `#${id}`;
    };

    // ── 1. 基礎專案、單位與座標系 ──
    const dirZ = add(`IFCDIRECTION((0.,0.,1.))`);
    const dirX = add(`IFCDIRECTION((1.,0.,0.))`);
    const origin = add(`IFCCARTESIANPOINT((0.,0.,0.))`);
    const worldAx = add(`IFCAXIS2PLACEMENT3D(${origin},${dirZ},${dirX})`);
    const ctx3d = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${worldAx},$)`);
    const subCtx = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx3d},$,.MODEL_VIEW.,$)`);

    const unitLen = add(`IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)`);
    const unitArea = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`);
    const unitVol = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`);
    const unitAngle = add(`IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)`);
    const unitAssign = add(`IFCUNITASSIGNMENT((${unitLen},${unitArea},${unitVol},${unitAngle}))`);

    const proj = add(`IFCPROJECT('${_ifcGuid()}',$,${_ifcStr(projName)},$,$,$,$,(${ctx3d}),${unitAssign})`);

    const sitePlace = add(`IFCLOCALPLACEMENT($,${worldAx})`);
    const site = add(`IFCSITE('${_ifcGuid()}',$,${_ifcStr('Site')},$,$,${sitePlace},$,$,.ELEMENT.,$,$,$,$,$)`);
    add(`IFCRELAGGREGATES('${_ifcGuid()}',$,$,$,${proj},(${site}))`);

    const bldgPlace = add(`IFCLOCALPLACEMENT(${sitePlace},${worldAx})`);
    const bldg = add(`IFCBUILDING('${_ifcGuid()}',$,${_ifcStr(projName)},$,$,${bldgPlace},$,$,.ELEMENT.,$,$,$)`);
    add(`IFCRELAGGREGATES('${_ifcGuid()}',$,$,$,${site},(${bldg}))`);

    // ── 2. 建立樓層 (IFCBUILDINGSTOREY) ──
    const floors = (st.floors && st.floors.length) ? [...st.floors].sort((a, b) => a.id - b.id) : [{ id: 0, name: '1F', roomHeightMm: 3000, plenumHeightMm: 2400 }];
    const storeyMap = new Map();
    const storeyIds = [];
    let accElev = 0;

    floors.forEach(fl => {
      const flPt = add(`IFCCARTESIANPOINT((0.,0.,${_fmt(accElev)}))`);
      const flAx = add(`IFCAXIS2PLACEMENT3D(${flPt},${dirZ},${dirX})`);
      const flPlace = add(`IFCLOCALPLACEMENT(${bldgPlace},${flAx})`);
      const flEnt = add(`IFCBUILDINGSTOREY('${_ifcGuid()}',$,${_ifcStr(fl.name || '1F')},$,$,${flPlace},$,$,.ELEMENT.,${_fmt(accElev)})`);
      storeyMap.set(String(fl.id), { ent: flEnt, place: flPlace, elev: accElev, elems: [], roomH: fl.roomHeightMm || 3000 });
      storeyIds.push(flEnt);
      accElev += (fl.roomHeightMm ?? 3000) + (fl.plenumHeightMm ?? 2400);
    });
    add(`IFCRELAGGREGATES('${_ifcGuid()}',$,$,$,${bldg},(${storeyIds.join(',')}))`);

    const defaultStorey = storeyMap.get(String(floors[0].id));

    // 建立矩形擠出實體構件 Helper
    const addBoxElem = (ifcClass, label, storeyInfo, cx, cy, elevZ, wMm, dMm, hMm, rotDeg) => {
      const ifcY = W - cy;
      const rad = -(rotDeg || 0) * Math.PI / 180;
      const rx = Math.cos(rad), ry = Math.sin(rad);
      const pt = add(`IFCCARTESIANPOINT((${_fmt(cx)},${_fmt(ifcY)},${_fmt(elevZ)}))`);
      const rDir = add(`IFCDIRECTION((${_fmt(rx)},${_fmt(ry)},0.))`);
      const ax = add(`IFCAXIS2PLACEMENT3D(${pt},${dirZ},${rDir})`);
      const place = add(`IFCLOCALPLACEMENT(${storeyInfo.place},${ax})`);

      const profAx = add(`IFCAXIS2PLACEMENT2D(${add(`IFCCARTESIANPOINT((0.,0.))`)},${add(`IFCDIRECTION((1.,0.))`)})`);
      const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${profAx},${_fmt(Math.max(20, wMm))},${_fmt(Math.max(20, dMm))})`);
      const solid = add(`IFCEXTRUDEDAREASOLID(${prof},${worldAx},${dirZ},${_fmt(Math.max(20, hMm))})`);
      const shapeRep = add(`IFCSHAPEREPRESENTATION(${subCtx},'Body','SweptSolid',(${solid}))`);
      const prodShape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${shapeRep}))`);

      const elem = add(`${ifcClass}('${_ifcGuid()}',$,${_ifcStr(label || ifcClass)},$,$,${place},${prodShape},$)`);
      storeyInfo.elems.push(elem);
    };

    // ── 3. 遍歷所有物件輸出為 IFC 實體 ──
    (st.objects || []).forEach(o => {
      if (o.type === 'dim' || o.type === 'note' || o.type === 'zone') return;
      const flKey = o.floor != null ? String(o.floor) : String(floors[0].id);
      const storeyInfo = storeyMap.get(flKey) || defaultStorey;

      if (o.type === 'room') {
        // 房間拆成四道牆輸出
        if (typeof roomWallSegments === 'function') {
          roomWallSegments(o).forEach((seg, idx) => {
            const w = seg.x2 - seg.x1, d = seg.y2 - seg.y1;
            const cx = (seg.x1 + seg.x2) / 2, cy = (seg.y1 + seg.y2) / 2;
            addBoxElem('IFCWALLSTANDARDCASE', `${o.name || 'Room'}_W${idx + 1}`, storeyInfo, cx, cy, 0, w, d, storeyInfo.roomH, 0);
          });
        }
        return;
      }

      if ((o.type === 'pipe' || o.type === 'cable_tray') && Array.isArray(o.points) && o.points.length >= 2) {
        const isTray = o.type === 'cable_tray';
        const ifcClass = isTray ? 'IFCCABLECARRIERSEGMENT' : 'IFCFLOWSEGMENT';
        const wSeg = isTray ? (o.widthMm || 600) : (o.diamMm || 100);
        const hSeg = isTray ? (o.h || 100) : (o.diamMm || 100);
        const elev = o.elevation != null ? o.elevation : (isTray ? 2600 : 2400);

        for (let i = 0; i < o.points.length - 1; i++) {
          const p1 = o.points[i], p2 = o.points[i + 1];
          const dx = p2.x - p1.x, dy = p2.y - p1.y;
          const len = Math.hypot(dx, dy);
          if (len < 10) continue;
          const rotDeg = Math.atan2(dy, dx) * 180 / Math.PI;
          addBoxElem(ifcClass, `${o.label || o.type}_${i + 1}`, storeyInfo, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2, elev, len, wSeg, hSeg, rotDeg);
        }
        return;
      }

      const def = typeof getObjDef === 'function' ? getObjDef(o.type) : null;
      const hMm = o.h || def?.defaultH || 2000;
      const elev = o.elevation || 0;
      addBoxElem(_mapAppToIfcClass(o.type), o.label || o.name || o.type, storeyInfo, o.x, o.y, elev, o.w || 600, o.d || 600, hMm, o.rot || 0);
    });

    // ── 4. 關聯樓層內含構件 ──
    storeyMap.forEach(s => {
      if (s.elems.length > 0) {
        add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${_ifcGuid()}',$,$,$,(${s.elems.join(',')}),${s.ent})`);
      }
    });

    const isoDate = new Date().toISOString().slice(0, 19);
    const header = [
      'ISO-10303-21;',
      'HEADER;',
      `FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');`,
      `FILE_NAME(${_ifcStr(projName + '.ifc')},'${isoDate}',('Engineer'),('AIDC Layout Planner'),'AIDC Layout Planner','','');`,
      `FILE_SCHEMA(('IFC4'));`,
      'ENDSEC;',
      'DATA;',
      ...lines,
      'ENDSEC;',
      'END-ISO-10303-21;'
    ].join('\n');

    return header;
  }

  function download() {
    const ifcText = generate();
    const meta = (typeof ProjectManager !== 'undefined' && ProjectManager.getCurrentMeta) ? ProjectManager.getCurrentMeta() : null;
    const name = (meta?.name || 'dc-layout').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim() || 'dc-layout';
    const blob = new Blob([ifcText], { type: 'application/x-step;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${name}-${Date.now()}.ifc`;
    a.click();
    if (typeof Toast !== 'undefined') Toast.show('標準 BIM IFC4 檔案已匯出（可用 Revit 開啟）', 'success');
  }

  return { generate, download };
})();
