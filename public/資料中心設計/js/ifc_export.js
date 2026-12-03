// ── IFC2X3 (BIM) 匯出模組（嚴格對齊 Revit CoordinationView_V2.0 規範，支援 3D 實體與完整工程參數） ──
const IfcExport = (() => {

  function _ifcGuid() {
    const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    // IFC 22-char Base64 GUID 首字元僅能為 0..3（128-bit UUID 規範）
    let out = chars[Math.floor(Math.random() * 4)];
    for (let i = 1; i < 22; i++) {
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

  // 嚴格對應 IFC2X3 合法類別（確保 Revit 100% 認得且不缺參數）
  function _mapAppToIfcClass(type) {
    if (type === 'wall') return 'IFCWALL';
    if (type === 'pillar') return 'IFCCOLUMN';
    if (type === 'door') return 'IFCDOOR';
    if (type === 'cable_tray' || type === 'busway') return 'IFCFLOWSEGMENT'; // IFC2X3 沒有 IfcCableCarrierSegment（IFC4 才有），線架／匯流排用 IfcFlowSegment
    if (type === 'pipe') return 'IFCFLOWSEGMENT';
    if (type === 'rack' || type === 'netrack') return 'IFCFURNISHINGELEMENT';
    if (['chiller', 'cooling_tower', 'drycooler', 'crac', 'cdu', 'inrow', 'fanwall', 'sidecar', 'l2a_cdu', 'pump_station', 'plate_hex', 'buffer_tank', 'busway_tap'].includes(type)) {
      return 'IFCFLOWTERMINAL';
    }
    return 'IFCBUILDINGELEMENTPROXY'; // UPS / Battery / PDU / Genset / Transformer / Container / 通用設備
  }

  function _hexToRgbNorm(hex) {
    const clean = (hex || '#64748b').replace('#', '');
    if (clean.length !== 6) return [0.5, 0.5, 0.5];
    return [
      parseInt(clean.slice(0, 2), 16) / 255,
      parseInt(clean.slice(2, 4), 16) / 255,
      parseInt(clean.slice(4, 6), 16) / 255
    ];
  }

  function generate() {
    const st = (typeof App !== 'undefined' && App.getState) ? App.getState() : state;
    const sc = (typeof App !== 'undefined' && App.getScene) ? App.getScene() : scene;
    const meta = (typeof ProjectManager !== 'undefined' && ProjectManager.getCurrentMeta) ? ProjectManager.getCurrentMeta() : null;
    const projName = meta?.name || 'DataCenter_Layout';

    // 計算模型幾何中心，將匯出座標平移對齊 (0, 0, 0)，避免 Revit 開啟 {3D} 視圖時因離原點過遠而看不到模型
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const trackPt = (x, y) => {
      if (!isFinite(x) || !isFinite(y)) return;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    };
    (st.objects || []).forEach(o => {
      if (o.type === 'dim' || o.type === 'note' || o.type === 'zone') return;
      if ((o.type === 'pipe' || o.type === 'cable_tray' || o.type === 'busway') && Array.isArray(o.points)) {
        o.points.forEach(p => trackPt(p.x, p.y));
      } else if (o.type === 'room' && typeof roomWallSegments === 'function') {
        roomWallSegments(o).forEach(seg => {
          trackPt(seg.x1, seg.y1);
          trackPt(seg.x2, seg.y2);
        });
      } else {
        trackPt(o.x, o.y);
      }
    });
    const originCx = isFinite(minX) ? (minX + maxX) / 2 : 0;
    const originCy = isFinite(minY) ? (minY + maxY) / 2 : 0;

    const lines = [];
    let nextId = 1;
    const add = stmt => {
      const id = nextId++;
      lines.push(`#${id}=${stmt};`);
      return `#${id}`;
    };

    // ── 1. 必填 OwnerHistory（IFC2X3 規範所有物件不可填 $） ──
    const org = add(`IFCORGANIZATION($,'AIDC Layout Planner',$,$,$)`);
    const app = add(`IFCAPPLICATION(${org},'1.5.0','AIDC Layout Planner','AIDC')`);
    const person = add(`IFCPERSON($,'','Engineer',$,$,$,$,$)`);
    const pAndO = add(`IFCPERSONANDORGANIZATION(${person},${org},$)`);
    const timestamp = Math.floor(Date.now() / 1000);
    const ownerHist = add(`IFCOWNERHISTORY(${pAndO},${app},$,.NOCHANGE.,$,$,$,${timestamp})`);

    // ── 2. 基礎座標系與單位 ──
    const dirZ = add(`IFCDIRECTION((0.,0.,1.))`);
    const dirX = add(`IFCDIRECTION((1.,0.,0.))`);
    const dirY2d = add(`IFCDIRECTION((0.,1.))`);
    const dirX2d = add(`IFCDIRECTION((1.,0.))`);
    const origin = add(`IFCCARTESIANPOINT((0.,0.,0.))`);
    const origin2d = add(`IFCCARTESIANPOINT((0.,0.))`);
    const worldAx = add(`IFCAXIS2PLACEMENT3D(${origin},${dirZ},${dirX})`);
    const zeroAx2d = add(`IFCAXIS2PLACEMENT2D(${origin2d},${dirX2d})`);

    const ctx3d = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,0.01,${worldAx},${dirY2d})`);
    const subCtx = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx3d},$,.MODEL_VIEW.,$)`);

    const unitLen = add(`IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)`);
    const unitArea = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`);
    const unitVol = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`);
    const unitAngle = add(`IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)`);
    const unitAssign = add(`IFCUNITASSIGNMENT((${unitLen},${unitArea},${unitVol},${unitAngle}))`);

    const proj = add(`IFCPROJECT('${_ifcGuid()}',${ownerHist},${_ifcStr(projName)},$,$,${_ifcStr(projName)},$,(${ctx3d}),${unitAssign})`);

    const sitePlace = add(`IFCLOCALPLACEMENT($,${worldAx})`);
    const site = add(`IFCSITE('${_ifcGuid()}',${ownerHist},${_ifcStr('Default')},$,$,${sitePlace},$,$,.ELEMENT.,$,$,0.,$,$)`);
    add(`IFCRELAGGREGATES('${_ifcGuid()}',${ownerHist},$,$,${proj},(${site}))`);

    const bldgPlace = add(`IFCLOCALPLACEMENT(${sitePlace},${worldAx})`);
    const bldg = add(`IFCBUILDING('${_ifcGuid()}',${ownerHist},${_ifcStr(projName)},$,$,${bldgPlace},$,$,.ELEMENT.,$,$,$)`);
    add(`IFCRELAGGREGATES('${_ifcGuid()}',${ownerHist},$,$,${site},(${bldg}))`);

    // ── 3. 建立樓層 (IFCBUILDINGSTOREY) ──
    const floors = (st.floors && st.floors.length) ? [...st.floors].sort((a, b) => a.id - b.id) : [{ id: 0, name: '1F', roomHeightMm: 3000, plenumHeightMm: 2400 }];
    const storeyMap = new Map();
    const storeyIds = [];
    let accElev = 0;

    floors.forEach(fl => {
      const flPt = add(`IFCCARTESIANPOINT((0.,0.,${_fmt(accElev)}))`);
      const flAx = add(`IFCAXIS2PLACEMENT3D(${flPt},${dirZ},${dirX})`);
      const flPlace = add(`IFCLOCALPLACEMENT(${bldgPlace},${flAx})`);
      const flEnt = add(`IFCBUILDINGSTOREY('${_ifcGuid()}',${ownerHist},${_ifcStr(fl.name || '1F')},$,$,${flPlace},$,${_ifcStr(fl.name || '1F')},.ELEMENT.,${_fmt(accElev)})`);
      storeyMap.set(String(fl.id), { ent: flEnt, place: flPlace, elev: accElev, elems: [], roomH: fl.roomHeightMm || 3000 });
      storeyIds.push(flEnt);
      accElev += (fl.roomHeightMm ?? 3000) + (fl.plenumHeightMm ?? 2400);
    });
    add(`IFCRELAGGREGATES('${_ifcGuid()}',${ownerHist},$,$,${bldg},(${storeyIds.join(',')}))`);

    const defaultStorey = storeyMap.get(String(floors[0].id));

    // 材質快取（避免重複建立相同顏色 Style）
    const styleCache = new Map();
    const getStyleAssign = hexColor => {
      const key = hexColor || '#64748b';
      if (styleCache.has(key)) return styleCache.get(key);
      const [r, g, b] = _hexToRgbNorm(key);
      const rgb = add(`IFCCOLOURRGB($,${_fmt(r)},${_fmt(g)},${_fmt(b)})`);
      const surf = add(`IFCSURFACESTYLERENDERING(${rgb},0.,$,$,$,$,IFCNORMALISEDRATIOMEASURE(0.5),IFCSPECULAREXPONENT(64.),.NOTDEFINED.)`);
      const sStyle = add(`IFCSURFACESTYLE(${_ifcStr('AIDC_' + key)},.BOTH.,(${surf}))`);
      const assign = add(`IFCPRESENTATIONSTYLEASSIGNMENT((${sStyle}))`);
      styleCache.set(key, assign);
      return assign;
    };

    // 為每個物件掛載工程參數 (IFCPROPERTYSET)
    const attachProperties = (elemId, propsObj) => {
      const propIds = [];
      Object.entries(propsObj).forEach(([k, v]) => {
        if (v === undefined || v === null || v === '') return;
        let valExpr;
        if (typeof v === 'number' && isFinite(v)) {
          valExpr = `IFCREAL(${_fmt(v)})`;
        } else {
          valExpr = `IFCTEXT(${_ifcStr(String(v))})`;
        }
        propIds.push(add(`IFCPROPERTYSINGLEVALUE(${_ifcStr(k)},$,${valExpr},$)`));
      });
      if (propIds.length > 0) {
        const pset = add(`IFCPROPERTYSET('${_ifcGuid()}',${ownerHist},${_ifcStr('Pset_AIDC_Engineering')},$,(${propIds.join(',')}))`);
        add(`IFCRELDEFINESBYPROPERTIES('${_ifcGuid()}',${ownerHist},$,$,(${elemId}),${pset})`);
      }
    };

    // 建立矩形擠出實體構件 Helper（嚴格遵循 IFC2X3 參數個數）
    const addBoxElem = (ifcClass, label, storeyInfo, cx, cy, elevZ, wMm, dMm, hMm, rotDeg, colorHex, propsObj = {}) => {
      const ifcX = cx - originCx;
      const ifcY = originCy - cy;
      const rad = -(rotDeg || 0) * Math.PI / 180;
      const rx = Math.cos(rad), ry = Math.sin(rad);
      const pt = add(`IFCCARTESIANPOINT((${_fmt(ifcX)},${_fmt(ifcY)},${_fmt(elevZ)}))`);
      const rDir = add(`IFCDIRECTION((${_fmt(rx)},${_fmt(ry)},0.))`);
      const ax = add(`IFCAXIS2PLACEMENT3D(${pt},${dirZ},${rDir})`);
      const place = add(`IFCLOCALPLACEMENT(${storeyInfo.place},${ax})`);

      const wVal = Math.max(20, wMm);
      const dVal = Math.max(20, dMm);
      const hVal = Math.max(20, hMm);

      const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,${_ifcStr(label)},${zeroAx2d},${_fmt(wVal)},${_fmt(dVal)})`);
      const solid = add(`IFCEXTRUDEDAREASOLID(${prof},${worldAx},${dirZ},${_fmt(hVal)})`);
      add(`IFCSTYLEDITEM(${solid},(${getStyleAssign(colorHex)}),$)`);
      const shapeRep = add(`IFCSHAPEREPRESENTATION(${subCtx},'Body','SweptSolid',(${solid}))`);
      const prodShape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${shapeRep}))`);

      const safeName = _ifcStr(label || ifcClass);
      const safeTag = _ifcStr(label || '');
      let elem;
      if (ifcClass === 'IFCBUILDINGELEMENTPROXY') {
        // IFC2X3 IFCBUILDINGELEMENTPROXY 為 9 個參數（最後一個為 CompositionType）
        elem = add(`IFCBUILDINGELEMENTPROXY('${_ifcGuid()}',${ownerHist},${safeName},$,${safeName},${place},${prodShape},${safeTag},$)`);
      } else if (ifcClass === 'IFCDOOR') {
        // IFC2X3 IFCDOOR 為 10 個參數（最後兩個為 OverallHeight, OverallWidth）
        elem = add(`IFCDOOR('${_ifcGuid()}',${ownerHist},${safeName},$,$,${place},${prodShape},${safeTag},${_fmt(hVal)},${_fmt(wVal)})`);
      } else {
        // IFCWALLSTANDARDCASE, IFCCOLUMN, IFCFLOWSEGMENT, IFCCABLECARRIERSEGMENT, IFCFLOWTERMINAL, IFCFURNISHINGELEMENT 均為 8 個參數
        elem = add(`${ifcClass}('${_ifcGuid()}',${ownerHist},${safeName},$,${safeName},${place},${prodShape},${safeTag})`);
      }

      storeyInfo.elems.push(elem);
      attachProperties(elem, propsObj);
    };

    // ── 4. 遍歷所有物件輸出為 IFC2X3 實體 + 參數 ──
    (st.objects || []).forEach(o => {
      if (o.type === 'dim' || o.type === 'note' || o.type === 'zone') return;
      const flKey = o.floor != null ? String(o.floor) : String(floors[0].id);
      const storeyInfo = storeyMap.get(flKey) || defaultStorey;
      const def = typeof getObjDef === 'function' ? getObjDef(o.type) : null;
      const colorHex = def?.color || '#64748b';

      if (o.type === 'room') {
        if (typeof roomWallSegments === 'function') {
          roomWallSegments(o).forEach((seg, idx) => {
            const w = seg.x2 - seg.x1, d = seg.y2 - seg.y1;
            const cx = (seg.x1 + seg.x2) / 2, cy = (seg.y1 + seg.y2) / 2;
            addBoxElem('IFCWALL', `${o.name || 'Room'}_W${idx + 1}`, storeyInfo, cx, cy, 0, w, d, storeyInfo.roomH, 0, '#94a3b8', {
              RoomName: o.name || 'Room',
              RoomType: o.roomType || '',
              Width_mm: w, Depth_mm: d, Height_mm: storeyInfo.roomH
            });
          });
        }
        return;
      }

      if ((o.type === 'pipe' || o.type === 'cable_tray' || o.type === 'busway') && Array.isArray(o.points) && o.points.length >= 2) {
        const isBus = o.type === 'busway';
        const isTray = o.type === 'cable_tray';
        const isCarrier = isTray || isBus;
        const ifcClass = 'IFCFLOWSEGMENT'; // IFC2X3 沒有 IfcCableCarrierSegment
        const wSeg = isBus ? (o.widthMm || 200) : isTray ? (o.widthMm || 600) : (o.diamMm || 100);
        const hSeg = isBus ? (o.h || 150) : isTray ? (o.h || 100) : (o.diamMm || 100);
        const elev = o.elevation != null ? o.elevation : (isBus ? 2800 : isTray ? 2600 : 2400);
        const segColor = isBus ? '#eab308' : isTray ? '#f97316' : '#0284c7';

        for (let i = 0; i < o.points.length - 1; i++) {
          const p1 = o.points[i], p2 = o.points[i + 1];
          const dx = p2.x - p1.x, dy = p2.y - p1.y;
          const len = Math.hypot(dx, dy);
          if (len < 10) continue;
          const segElev = typeof lineElevAt === 'function' ? lineElevAt(o, i, 0.5) : elev;
          const rotDeg = Math.atan2(dy, dx) * 180 / Math.PI;
          addBoxElem(ifcClass, `${o.label || o.type}_${i + 1}`, storeyInfo, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2, segElev, len, wSeg, hSeg, rotDeg, segColor, {
            DeviceType: o.type,
            Label: o.label || '',
            System: isBus ? (o.busSystem || 'feed_a') : isTray ? (o.traySystem || 'power') : (o.pipeType || 'chws'),
            TrayType: isTray ? (o.trayType || 'ladder') : '',
            RatedAmps: isBus ? (o.ratedAmps || 3200) : '',
            Width_mm: wSeg, Height_mm: hSeg, Length_mm: Math.round(len), Elevation_mm: segElev
          });
        }
        return;
      }

      const hMm = o.h || def?.defaultH || 2000;
      const elev = o.elevation || 0;
      addBoxElem(_mapAppToIfcClass(o.type), o.label || o.name || o.type, storeyInfo, o.x, o.y, elev, o.w || 600, o.d || 600, hMm, o.rot || 0, colorHex, {
        DeviceType: o.type,
        Label: o.label || '',
        Width_mm: o.w || 600,
        Depth_mm: o.d || 600,
        Height_mm: hMm,
        Elevation_mm: elev,
        Power_kW: o.kw,
        Capacity_kVA: o.kva,
        Cooling_Mode: o.cooling || o.coolType,
        Liquid_Pct: o.liquidPct,
        Manufacturer: o.manufacturer,
        Model: o.model
      });
    });

    // ── 5. 關聯樓層內含構件 ──
    storeyMap.forEach(s => {
      if (s.elems.length > 0) {
        add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${_ifcGuid()}',${ownerHist},$,$,(${s.elems.join(',')}),${s.ent})`);
      }
    });

    const isoDate = new Date().toISOString().slice(0, 19);
    return [
      'ISO-10303-21;',
      'HEADER;',
      `FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]'),'2;1');`,
      `FILE_NAME(${_ifcStr(projName + '.ifc')},'${isoDate}',('Engineer'),('AIDC Layout Planner'),'AIDC Layout Planner','','');`,
      `FILE_SCHEMA(('IFC2X3'));`,
      'ENDSEC;',
      'DATA;',
      ...lines,
      'ENDSEC;',
      'END-ISO-10303-21;'
    ].join('\n');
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
    if (typeof Toast !== 'undefined') Toast.show('標準 BIM IFC2X3 檔案已匯出（支援 Revit 開啟 3D 與參數）', 'success');
  }

  return { generate, download };
})();
