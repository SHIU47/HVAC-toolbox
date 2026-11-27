// ── DXF 匯出 (AutoCAD AIA CAD / BIM Standard DXF R12) ───────────────────
// 遵循 AIA (American Institute of Architects) CAD 分層命名標準：
// - A-WALL: 建築外牆、隔間牆、門窗與柱子
// - E-RACK: IT 運算機櫃、網路機櫃 (Server & Network Racks)
// - M-HVAC: 空調與液冷 (CRAC, In-Row, Fanwall, CDU, Chiller, Dry Cooler)
// - M-PIPE: 冷凍水/冷卻水管路與冷媒管線
// - E-POWR: 電力系統 (UPS, Battery, PDU, Genset, Transformer, Busway)
// - G-ANNO-DIMS: CAD 尺寸標註
// - G-ANNO-TEXT: 設備標籤與工程規格說明
// - A-AREA-ZONE: 冷熱通道封閉與功能分區

const Dxf = (() => {

  const LAYER_COLOR = { // AutoCAD Color Index (ACI)
    'A-WALL':       1, // 紅色
    'E-RACK':       5, // 藍色
    'M-HVAC':       4, // 青色
    'M-PIPE':       6, // 洋紅色
    'E-POWR':       2, // 黃色
    'G-ANNO-DIMS':  3, // 綠色
    'G-ANNO-TEXT':  7, // 白色/黑色
    'A-AREA-ZONE':  8, // 灰色
  };

  const ALL_LAYERS = Object.keys(LAYER_COLOR);

  function _rec(code, value) { return `${code}\n${value}\n`; }
  function _num(n) { return Number(n).toFixed(3); }

  function _layerForObj(o) {
    if (o.type === 'room' || o.type === 'wall' || o.type === 'door' || o.type === 'pillar') return 'A-WALL';
    if (o.type === 'zone' || o.type === 'hot_contain') return 'A-AREA-ZONE';
    if (o.type === 'dim') return 'G-ANNO-DIMS';
    if (o.type === 'note') return 'G-ANNO-TEXT';
    if (o.type === 'pipe') return 'M-PIPE';
    if (o.type === 'rack' || o.type === 'netrack') return 'E-RACK';
    if (o.type === 'crac' || o.type === 'cdu' || o.type === 'fanwall' || o.type === 'inrow' ||
        o.type === 'sidecar' || o.type === 'chiller' || o.type === 'drycooler' || o.type === 'tank') {
      return 'M-HVAC';
    }
    if (o.type === 'ups' || o.type === 'battery' || o.type === 'pdu' || o.type === 'genset' ||
        o.type === 'transformer' || o.type === 'busduct') {
      return 'E-POWR';
    }
    return 'A-WALL';
  }

  function _polyline(layer, points) {
    let s = _rec(0, 'POLYLINE') + _rec(8, layer) + _rec(66, 1) + _rec(70, 1);
    points.forEach(p => {
      s += _rec(0, 'VERTEX') + _rec(8, layer) + _rec(10, _num(p.x)) + _rec(20, _num(p.y));
    });
    s += _rec(0, 'SEQEND') + _rec(8, layer);
    return s;
  }

  function _line(layer, p1, p2) {
    return _rec(0, 'LINE') + _rec(8, layer)
      + _rec(10, _num(p1.x)) + _rec(20, _num(p1.y))
      + _rec(11, _num(p2.x)) + _rec(21, _num(p2.y));
  }

  function _circle(layer, cx, cy, r) {
    return _rec(0, 'CIRCLE') + _rec(8, layer)
      + _rec(10, _num(cx)) + _rec(20, _num(cy)) + _rec(40, _num(r));
  }

  function _text(layer, x, y, height, text, rotationDeg) {
    return _rec(0, 'TEXT') + _rec(8, layer)
      + _rec(10, _num(x)) + _rec(20, _num(y))
      + _rec(40, _num(height))
      + _rec(1, String(text ?? '').replace(/[\r\n]+/g, ' '))
      + _rec(50, _num(rotationDeg || 0));
  }

  function _dxfTextRot(rotDeg) {
    return (360 - ((rotDeg || 0) % 360)) % 360;
  }

  function _objLabelText(o) {
    const parts = [o.label || o.type.toUpperCase()];
    if (typeof o.kw === 'number') parts.push(`${o.kw}kW`);
    else if (typeof o.kva === 'number') parts.push(`${o.kva}kVA`);
    if (o.cooling) parts.push(o.cooling.toUpperCase());
    return parts.join(' - ');
  }

  const ROOM_TYPE_LABELS = {
    white: '白區', electrical: '電力室', battery: '電池室',
    mechanical: '空調水機房', meetme: '電信進線室', staging: '測試整備室',
    control: '網管中心', corridor: '通道走道', other: '其他空間',
  };

  function generate() {
    const scene = (typeof App !== 'undefined' && App.getScene) ? (App.getScene() || {}) : {};
    const st = (typeof App !== 'undefined' && App.getState) ? (App.getState() || {}) : (typeof state !== 'undefined' ? state : {});
    const objects = st.objects || [];

    const L = scene.lengthMm || 40000;
    const W = scene.widthMm  || 30000;

    const toDxf = pt => ({ x: pt.x, y: W - pt.y });

    let ent = '';

    // 1. 場地外框
    const boundPts = [
      { x: 0, y: 0 }, { x: L, y: 0 }, { x: L, y: W }, { x: 0, y: W }
    ].map(toDxf);
    ent += _polyline('A-WALL', boundPts);

    // 2. 物件實體
    objects.forEach(o => {
      const layer = _layerForObj(o);

      if (o.type === 'note') {
        const p = toDxf({ x: o.x, y: o.y });
        ent += _text('G-ANNO-TEXT', p.x, p.y, Math.max(80, (o.fontSize || 14) * 8), o.text || '', 0);
        return;
      }

      if (o.type === 'dim') {
        const { p1, p2 } = dimEndpoints(o);
        ent += _line('G-ANNO-DIMS', toDxf(p1), toDxf(p2));
        const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
        const dMid = toDxf(mid);
        ent += _text('G-ANNO-DIMS', dMid.x, dMid.y, 120, `${(o.w / 1000).toFixed(2)}m`, _dxfTextRot(o.rot));
        return;
      }

      if ((o.type === 'pipe' || o.type === 'cable_tray' || o.type === 'busway') && Array.isArray(o.points) && o.points.length >= 2) {
        const layerName = o.type === 'busway' ? 'E-BUSWAY' : o.type === 'cable_tray' ? 'E-TRAY' : 'M-PIPE';
        for (let i = 0; i < o.points.length - 1; i++) {
          ent += _line(layerName, toDxf(o.points[i]), toDxf(o.points[i + 1]));
        }
        const midIdx = Math.floor(o.points.length / 2);
        const pMid = toDxf(o.points[midIdx]);
        const tag = o.type === 'busway'
          ? `${o.label || 'BUS'} ${o.ratedAmps || 3200}A W${o.widthMm || 200}mm`
          : o.type === 'cable_tray'
            ? `${o.label || 'TRAY'} W${o.widthMm || 600}mm`
            : `PIPE Ø${o.diamMm || 50}mm`;
        ent += _text('G-ANNO-TEXT', pMid.x, pMid.y, 100, tag, 0);
        return;
      }

      if (o.type === 'room') {
        const outer = objCorners(o).map(toDxf);
        ent += _polyline('A-WALL', outer);
        const wallT = Math.max(1, o.wallThick ?? 150);
        const inner = { ...o, w: Math.max(1, o.w - wallT * 2), d: Math.max(1, o.d - wallT * 2) };
        if (inner.w > 1 && inner.d > 1) {
          ent += _polyline('A-WALL', objCorners(inner).map(toDxf));
        }
        const areaM2 = (o.w / 1000) * (o.d / 1000);
        const label = toDxf({ x: o.x, y: o.y });
        const height = Math.max(120, Math.min(o.w, o.d) * 0.05);
        ent += _text('G-ANNO-TEXT', label.x, label.y, height,
          `${o.name || '房間'} (${ROOM_TYPE_LABELS[o.roomType] || ''}, ${areaM2.toFixed(1)}m²)`, _dxfTextRot(o.rot));
        return;
      }

      if (o.type === 'tank') {
        const c = toDxf({ x: o.x, y: o.y });
        const r = Math.min(o.w, o.d) / 2;
        ent += _circle(layer, c.x, c.y, r);
        ent += _text('G-ANNO-TEXT', c.x, c.y + r + 100, 140, _objLabelText(o), 0);
        return;
      }

      // 標準設備矩形外框與文字說明
      const corners = objCorners(o).map(toDxf);
      ent += _polyline(layer, corners);
      const labelAnchor = toDxf({ x: o.x, y: o.y });
      const textH = Math.max(70, Math.min(o.w, o.d) * 0.16);
      ent += _text('G-ANNO-TEXT', labelAnchor.x, labelAnchor.y, textH, _objLabelText(o), _dxfTextRot(o.rot));
    });

    // ── 3. DXF HEADER 區段 ──
    const header = _rec(0, 'SECTION') + _rec(2, 'HEADER')
      + _rec(9, '$INSUNITS') + _rec(70, 4) // 4 = 毫米 (mm)
      + _rec(9, '$EXTMIN') + _rec(10, '0.0') + _rec(20, '0.0')
      + _rec(9, '$EXTMAX') + _rec(10, _num(L)) + _rec(20, _num(W))
      + _rec(0, 'ENDSEC');

    // ── 4. DXF TABLES 區段 (LTYPE + LAYER) ──
    let tables = _rec(0, 'SECTION') + _rec(2, 'TABLES');

    // LTYPE TABLE
    tables += _rec(0, 'TABLE') + _rec(2, 'LTYPE') + _rec(70, 2)
      + _rec(0, 'LTYPE') + _rec(2, 'CONTINUOUS') + _rec(70, 0) + _rec(3, 'Solid Line') + _rec(72, 65) + _rec(73, 0) + _rec(40, '0.0')
      + _rec(0, 'LTYPE') + _rec(2, 'DASHED') + _rec(70, 0) + _rec(3, 'Dashed __ __') + _rec(72, 65) + _rec(73, 2) + _rec(40, '12.0') + _rec(49, '8.0') + _rec(49, '-4.0')
      + _rec(0, 'ENDTAB');

    // LAYER TABLE
    tables += _rec(0, 'TABLE') + _rec(2, 'LAYER') + _rec(70, ALL_LAYERS.length);
    ALL_LAYERS.forEach(name => {
      const ltype = (name === 'A-AREA-ZONE') ? 'DASHED' : 'CONTINUOUS';
      tables += _rec(0, 'LAYER') + _rec(2, name) + _rec(70, 0) + _rec(62, LAYER_COLOR[name]) + _rec(6, ltype);
    });
    tables += _rec(0, 'ENDTAB') + _rec(0, 'ENDSEC');

    // ── 5. DXF ENTITIES 區段 ──
    const entities = _rec(0, 'SECTION') + _rec(2, 'ENTITIES') + ent + _rec(0, 'ENDSEC');

    return header + tables + entities + _rec(0, 'EOF');
  }

  function _safeName() {
    const meta = (typeof ProjectManager !== 'undefined') ? ProjectManager.getCurrentMeta() : null;
    const cleaned = (meta?.name || 'dc-layout').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_').trim();
    return cleaned || 'dc-layout';
  }

  function download() {
    const dxfText = generate();
    const blob = new Blob([dxfText], { type: 'application/dxf;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${_safeName()}-${Date.now()}.dxf`;
    a.click();
    if (typeof Toast !== 'undefined') {
      Toast.show('標準 CAD (AIA 分層) DXF 已匯出', 'success');
    }
  }

  return { generate, download };

})();
