// ── MEP 管線／Cable Tray／Busway 統一繪製與選項列模組（V1.7） ────────────────
const MepDraw = (() => {
  const TOOLS = new Set(['pipe', 'cable_tray', 'busway', 'duct']);
  const PIPE_COLORS = {
    chws: '#4fa3cb', chwr: '#ef8773', cdws: '#34d399', cdwr: '#e0b97f',
    tcs_s: '#06b6d4', tcs_r: '#f43f5e',
    htfw_s: '#fb923c', htfw_r: '#f97316',
    mtfw_s: '#60a5fa', mtfw_r: '#3b82f6',
    cable: '#a78bfa', power: '#e0b97f', gas: '#86efac', other: '#cccccc',
  };
  const DUCT_COLORS = { supply: '#38bdf8', return: '#818cf8', exhaust: '#f472b6', fresh: '#4ade80' };

  function _propDef(type, key) {
    const def = typeof getObjDef === 'function' ? getObjDef(type) : null;
    return def?.props?.find(p => p.key === key) || null;
  }

  function defaultPipeElevation(pipeType) {
    const st = typeof App !== 'undefined' && App.getState ? App.getState() : (typeof state !== 'undefined' ? state : null);
    const fl = st?.floors?.find(f => String(f.id) === String(st.currentFloor));
    const hRoom = fl?.roomHeightMm || parseInt(document.getElementById('h_room')?.value, 10) || 3000;
    const isSupply = (pipeType === 'chws' || pipeType === 'cdws');
    const ratio = typeof assume === 'function'
      ? assume(isSupply ? 'pipeElevChwsRatio' : 'pipeElevOtherRatio')
      : (isSupply ? 0.85 : 0.78);
    return Math.round(hRoom * ratio);
  }

  function _makeDefaults() {
    const pipeType = _propDef('pipe', 'pipeType')?.default || 'chws';
    const pairSp = typeof assume === 'function' ? assume('mepPairSpacingMm') : 400;
    return {
      pipe: {
        pipeType,
        diamMm: _propDef('pipe', 'diamMm')?.default || 100,
        elevation: defaultPipeElevation(pipeType),
        align: 'center', // 'center' | 'left' | 'right'
        ortho: true,
        autoAttach: true,
        autoFinishOnAttach: true,
        pair: false,
        pairSpacingMm: pairSp,
      },
      cable_tray: {
        traySystem: _propDef('cable_tray', 'traySystem')?.default || 'power',
        trayType: _propDef('cable_tray', 'trayType')?.default || 'ladder',
        widthMm: _propDef('cable_tray', 'widthMm')?.default || 600,
        h: _propDef('cable_tray', 'h')?.default || 100,
        elevation: typeof assume === 'function' ? assume('trayElevMm') : (_propDef('cable_tray', 'elevation')?.default || 2600),
        ortho: true,
        autoAttach: true,
        autoFinishOnAttach: false,
        pair: false,
        pairSpacingMm: pairSp,
      },
      busway: {
        busSystem: _propDef('busway', 'busSystem')?.default || 'feed_a',
        ratedAmps: _propDef('busway', 'ratedAmps')?.default || 3200,
        widthMm: _propDef('busway', 'widthMm')?.default || 200,
        h: _propDef('busway', 'h')?.default || 150,
        elevation: typeof assume === 'function' ? assume('buswayElevMm') : (_propDef('busway', 'elevation')?.default || 2800),
        ortho: true,
        autoAttach: true,
        autoFinishOnAttach: false,
        pair: false,
        pairSpacingMm: pairSp,
      },
      duct: {
        ductSystem: _propDef('duct', 'ductSystem')?.default || 'supply',
        shape: _propDef('duct', 'shape')?.default || 'rect',
        widthMm: _propDef('duct', 'widthMm')?.default || 800,
        h: _propDef('duct', 'h')?.default || 400,
        diamMm: _propDef('duct', 'diamMm')?.default || 400,
        elevation: typeof assume === 'function' ? assume('ductElevMm') : (_propDef('duct', 'elevation')?.default || 2700),
        ortho: true,
        autoAttach: true,
        autoFinishOnAttach: false,
        pair: false,
        pairSpacingMm: pairSp,
      },
    };
  }

  let _opts = _makeDefaults();
  let _draft = null;      // { toolType, points:[{x,y}], startSnap, endSnap, _lastClick, _lastClickPt }
  let _hoverPt = null;
  let _hoverSnap = null;  // { x, y, kind:'connector'|'endpoint'|'segment'|'equip'|'grid', label, objId?, idx?, connType? }
  let _rejectedHint = null; // { x, y, label }
  let _lenInput = '';

  function isTool(t) { return TOOLS.has(t); }
  function getOptions(t) { return _opts[t] || _opts.pipe; }
  function setOption(t, key, val) {
    if (!_opts[t]) return;
    _opts[t][key] = val;
    if (_draft && _draft.toolType === t) {
      if (key in _draft) _draft[key] = val;
    }
  }
  function getDraft() { return _draft; }
  function getLenInput() { return _lenInput; }
  function setLenInput(v) { _lenInput = String(v || ''); }

  function resetForNewProject() {
    _opts = _makeDefaults();
    cancelDraft();
    renderOptionsBar(null);
  }

  function cancelDraft() {
    _draft = null;
    _hoverPt = null;
    _hoverSnap = null;
    _rejectedHint = null;
    _lenInput = '';
  }

  function _allowedConnectors(toolType) {
    if (toolType === 'cable_tray') return ['mep-power'];
    if (toolType === 'busway') return ['mep-power', 'mep-bus-start', 'mep-bus-end', 'mep-bus-tap'];
    const pt = _opts.pipe.pipeType;
    return typeof pipeAllowedConnectors === 'function' ? pipeAllowedConnectors(pt) : ['mep-pipe'];
  }

  function snapPoint(toolType, wx, wy, ctx) {
    const zoom = ctx?.zoom || 1;
    const tolMm = Math.max(40, 12 / zoom);
    const st = typeof App !== 'undefined' && App.getState ? App.getState() : (typeof state !== 'undefined' ? state : null);
    const curFl = String(st?.currentFloor ?? st?.floors?.[0]?.id ?? 0);
    let snap = null;
    let rejected = null;

    if (!ctx?.altKey && st && Array.isArray(st.objects)) {
      // 1. 設備接管點（優先，檢查系統相符）
      const allowed = _allowedConnectors(toolType);
      let bestDist = tolMm;
      let bestRejDist = tolMm;
      if (typeof objConnectors === 'function' && typeof effAABB === 'function') {
        st.objects.forEach(o => {
          if (o.type === 'pipe' || o.type === 'cable_tray' || o.type === 'busway' || o.type === 'dim' || o.type === 'note' || o.type === 'zone' || o.type === 'room') return;
          if (o.floor != null && String(o.floor) !== curFl) return;
          const b = effAABB(o);
          if (wx < b.x1 - tolMm || wx > b.x2 + tolMm || wy < b.y1 - tolMm || wy > b.y2 + tolMm) return;
          objConnectors(o).forEach((c, idx) => {
            const d = Math.hypot(c.x - wx, c.y - wy);
            if (d > tolMm) return;
            if (allowed.includes(c.type)) {
              if (d < bestDist) {
                bestDist = d;
                snap = { x: c.x, y: c.y, kind: 'connector', objId: String(o.id), idx, connType: c.type, label: `${o.label || o.type}・${c.label}` };
              }
            } else if (d < bestRejDist) {
              bestRejDist = d;
              rejected = { x: c.x, y: c.y, label: `${o.label || o.type}・系統不符` };
            }
          });
        });
      }

      // 2. 同類線的端點
      if (!snap) {
        let epDist = tolMm;
        st.objects.forEach(o => {
          if (o.type !== toolType || !Array.isArray(o.points) || o.points.length < 2) return;
          if (o.floor != null && String(o.floor) !== curFl) return;
          [o.points[0], o.points[o.points.length - 1]].forEach(p => {
            const d = Math.hypot(p.x - wx, p.y - wy);
            if (d <= epDist) {
              epDist = d;
              snap = { x: p.x, y: p.y, kind: 'endpoint', label: `${o.label || o.type} 端點` };
            }
          });
        });
      }

      // 3. 同類線的線段（分歧點，只定位不拆主管）
      if (!snap) {
        let segDist = tolMm;
        st.objects.forEach(o => {
          if (o.type !== toolType || !Array.isArray(o.points) || o.points.length < 2) return;
          if (o.floor != null && String(o.floor) !== curFl) return;
          for (let i = 0; i < o.points.length - 1; i++) {
            const a = o.points[i], b = o.points[i + 1];
            const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
            if (L2 < 1) continue;
            const u = Math.max(0, Math.min(1, ((wx - a.x) * dx + (wy - a.y) * dy) / L2));
            const nx = a.x + u * dx, ny = a.y + u * dy;
            const d = Math.hypot(wx - nx, wy - ny);
            if (d <= segDist) {
              segDist = d;
              snap = { x: nx, y: ny, kind: 'segment', label: `${o.label || o.type} 中段（分歧）` };
            }
          }
        });
      }

      // 4. 設備邊緣與中心 / 格線
      if (!snap && typeof ctx?.snapToEquipment === 'function') {
        const es = ctx.snapToEquipment(wx, wy);
        if (es && es.snapped) snap = { x: es.x, y: es.y, kind: 'equip', label: '設備對齊' };
      }
      if (!snap && ctx?.gridSnap && typeof ctx?.snapToGrid === 'function') {
        snap = { x: ctx.snapToGrid(wx), y: ctx.snapToGrid(wy), kind: 'grid', label: '格線' };
      }
    }

    let pt = snap ? { x: snap.x, y: snap.y } : { x: wx, y: wy };

    // 5. 正交或極座標（對已吸到接管點／端點時維持精確座標）
    const lockExact = snap && (snap.kind === 'connector' || snap.kind === 'endpoint');
    if (!lockExact && _draft && _draft.points.length >= 1) {
      const prev = _draft.points.at(-1);
      const useOrtho = !!ctx?.ortho || !!_opts[toolType]?.ortho;
      if (useOrtho) {
        if (Math.abs(pt.x - prev.x) >= Math.abs(pt.y - prev.y)) pt.y = prev.y;
        else pt.x = prev.x;
      } else if (ctx?.polar) {
        const dx = pt.x - prev.x, dy = pt.y - prev.y;
        const r = Math.hypot(dx, dy);
        if (r > 1) {
          const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          pt = { x: Math.round(prev.x + r * Math.cos(ang)), y: Math.round(prev.y + r * Math.sin(ang)) };
        }
      }
    }

    return { pt, snap, rejected };
  }

  function handleMouseMove(toolType, wx, wy, e, ctx) {
    const res = snapPoint(toolType, wx, wy, ctx);
    _hoverPt = res.pt;
    _hoverSnap = res.snap;
    _rejectedHint = res.rejected;
    return res;
  }

  function handleClick(toolType, wx, wy, e, ctx, helpers) {
    const res = snapPoint(toolType, wx, wy, ctx);
    const pt = res.pt;
    const now = Date.now();
    const zoom = ctx?.zoom || 1;
    const lastPt = _draft?._lastClickPt;
    const distPx = lastPt ? Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) * zoom : Infinity;
    const isDoubleClick = !!(_draft && (now - (_draft._lastClick || 0)) < 400 && distPx <= 8);

    const curZ = Number(_opts[toolType]?.elevation) || 0;
    const ptZ = { x: pt.x, y: pt.y, z: curZ };
    if (!_draft) {
      _draft = {
        toolType,
        points: [ptZ],
        startSnap: res.snap?.kind === 'connector' ? res.snap : null,
        endSnap: null,
        _lastClick: now,
        _lastClickPt: pt,
      };
      return { action: 'start' };
    }

    if (isDoubleClick && _draft.points.length >= 2) {
      commit(helpers);
      return { action: 'commit' };
    }

    const prev = _draft.points.at(-1);
    if (Math.hypot(pt.x - prev.x, pt.y - prev.y) > 50 || Math.abs(curZ - (prev.z ?? curZ)) > 1) {
      _draft.points.push(ptZ);
      // 若終點直接點到相容接管點且啟用自動接設備，立即完成
      if (res.snap?.kind === 'connector' && _opts[toolType]?.autoAttach && _opts[toolType]?.autoFinishOnAttach) {
        _draft.endSnap = res.snap;
        commit(helpers);
        return { action: 'commit' };
      }
    }
    _draft._lastClick = now;
    _draft._lastClickPt = pt;
    return { action: 'point' };
  }

  function handleDblClick(helpers) {
    if (_draft && _draft.points.length >= 2) {
      commit(helpers);
      return true;
    }
    return false;
  }

  function undoLastPoint() {
    if (!_draft) return false;
    if (_draft.points.length > 1) {
      _draft.points.pop();
      return true;
    }
    cancelDraft();
    return true;
  }

  function _offsetPolyline(points, offsetMm) {
    const clonePt = (p, x, y) => (typeof p.z === 'number' ? { x, y, z: p.z } : { x, y });
    if (!offsetMm || points.length < 2) return points.map(p => clonePt(p, p.x, p.y));
    const segNorms = [];
    for (let i = 0; i < points.length - 1; i++) {
      const dx = points[i + 1].x - points[i].x;
      const dy = points[i + 1].y - points[i].y;
      const len = Math.hypot(dx, dy) || 1;
      segNorms.push({ nx: -dy / len, ny: dx / len });
    }
    return points.map((p, i) => {
      let nx, ny;
      if (i === 0) { nx = segNorms[0].nx; ny = segNorms[0].ny; }
      else if (i === points.length - 1) { nx = segNorms[i - 1].nx; ny = segNorms[i - 1].ny; }
      else {
        const a = segNorms[i - 1], b = segNorms[i];
        const sx = a.nx + b.nx, sy = a.ny + b.ny;
        const dot = a.nx * b.nx + a.ny * b.ny;
        const denom = 1 + dot;
        if (denom > 0.2) {
          return clonePt(p, Math.round(p.x + offsetMm * sx / denom), Math.round(p.y + offsetMm * sy / denom));
        }
        nx = b.nx; ny = b.ny;
      }
      return clonePt(p, Math.round(p.x + offsetMm * nx), Math.round(p.y + offsetMm * ny));
    });
  }

  function commit(helpers) {
    if (!_draft || _draft.points.length < 2) { cancelDraft(); return null; }
    const t = _draft.toolType;
    const o = _opts[t] || _opts.pipe;
    const st = typeof App !== 'undefined' && App.getState ? App.getState() : (typeof state !== 'undefined' ? state : null);
    if (!st) return null;

    // 從端點繼續畫：更新既有物件而不新建（§4 2-1）
    if (_draft.continueObjId) {
      const existing = st.objects.find(x => String(x.id) === String(_draft.continueObjId));
      if (existing) {
        if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('continue-mep');
        const pts = _draft.points.map(p => ({ x: p.x, y: p.y }));
        existing.points = _draft.continueEnd === 'start' ? pts.reverse() : pts;
        existing.x = existing.points[0].x;
        existing.y = existing.points[0].y;
        if (existing.type === 'pipe' && o.autoAttach && typeof attachPipeEnds === 'function') {
          attachPipeEnds(existing, Math.max(60, 12 / (helpers?.zoom || 1)));
        }
        cancelDraft();
        if (typeof helpers?.onCommitted === 'function') helpers.onCommitted(existing);
        return existing;
      }
    }

    if (typeof History !== 'undefined' && History.pushSnapshot) {
      History.pushSnapshot(t === 'busway' ? 'create-busway' : t === 'cable_tray' ? 'create-cable-tray' : 'create-pipe');
    }

    const _uid = () => (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `o-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const floor = st.currentFloor ?? 0;

    const _buildOne = (pts, mateMode) => {
      const id = _uid();
      if (t === 'busway') {
        const n = st.objects.filter(x => x.type === 'busway').length + 1;
        const sys = mateMode ? (o.busSystem === 'feed_a' ? 'feed_b' : o.busSystem === 'feed_b' ? 'feed_a' : o.busSystem) : o.busSystem;
        return {
          id, type: 'busway', points: pts,
          busSystem: sys, ratedAmps: Number(o.ratedAmps) || 3200,
          widthMm: Number(o.widthMm) || 200, h: Number(o.h) || 150,
          elevation: Number(o.elevation) || 2800,
          label: `BUS-${String(n).padStart(2, '0')}`,
          x: pts[0].x, y: pts[0].y, w: 1, d: 1, rot: 0, floor,
        };
      }
      if (t === 'cable_tray') {
        const n = st.objects.filter(x => x.type === 'cable_tray').length + 1;
        return {
          id, type: 'cable_tray', points: pts,
          traySystem: o.traySystem, trayType: o.trayType,
          widthMm: Number(o.widthMm) || 600, h: Number(o.h) || 100,
          elevation: Number(o.elevation) || 2600,
          label: `TRAY-${String(n).padStart(2, '0')}`,
          x: pts[0].x, y: pts[0].y, w: 1, d: 1, rot: 0, floor,
        };
      }
      if (t === 'duct') {
        const n = st.objects.filter(x => x.type === 'duct').length + 1;
        const sys = mateMode
          ? ({ supply: 'return', return: 'supply' }[o.ductSystem] || o.ductSystem)
          : (o.ductSystem || 'supply');
        const prefix = ({ supply: 'SA', return: 'RA', exhaust: 'EA', fresh: 'OA' }[sys] || 'DUCT');
        return {
          id, type: 'duct', points: pts,
          ductSystem: sys, shape: o.shape || 'rect',
          widthMm: Number(o.widthMm) || 800, h: Number(o.h) || 400,
          diamMm: Number(o.diamMm) || 400,
          elevation: Number(o.elevation) || 2700,
          label: `${prefix}-${String(n).padStart(2, '0')}`,
          x: pts[0].x, y: pts[0].y, w: 1, d: 1, rot: 0, floor,
        };
      }
      const n = st.objects.filter(x => x.type === 'pipe').length + 1;
      const diamMm = Number(o.diamMm) || 100;
      const pType = mateMode
        ? ({ chws: 'chwr', chwr: 'chws', cdws: 'cdwr', cdwr: 'cdws' }[o.pipeType] || o.pipeType)
        : (o.pipeType || 'chws');
      const obj = {
        id, type: 'pipe', points: pts, pipeType: pType, diamMm,
        elevation: Number(o.elevation) || defaultPipeElevation(pType),
        lineWidth: 3, label: `P-${String(n).padStart(2, '0')}`,
        x: pts[0].x, y: pts[0].y, w: 1, d: 1, h: 1, rot: 0, floor,
      };
      if (o.autoAttach && typeof attachPipeEnds === 'function') {
        attachPipeEnds(obj, Math.max(60, 12 / (helpers?.zoom || 1)));
      }
      return obj;
    };

    const created = [];
    if (o.pair) {
      const half = Math.max(50, Number(o.pairSpacingMm) || 400) / 2;
      const pts1 = _offsetPolyline(_draft.points, -half);
      const pts2 = _offsetPolyline(_draft.points, half);
      const o1 = _buildOne(pts1, false);
      st.objects.push(o1);
      created.push(o1);
      const o2 = _buildOne(pts2, true);
      st.objects.push(o2);
      created.push(o2);
    } else {
      const diamMm = Number(o.diamMm) || 100;
      const offSign = (t === 'pipe') ? (o.align === 'left' ? -1 : o.align === 'right' ? 1 : 0) : 0;
      const pts = offSign ? _offsetPolyline(_draft.points, offSign * diamMm / 2) : _draft.points.map(p => (typeof p.z === 'number' ? { x: p.x, y: p.y, z: p.z } : { x: p.x, y: p.y }));
      const o1 = _buildOne(pts, false);
      st.objects.push(o1);
      created.push(o1);
      if ((o1.startRef || o1.endRef) && typeof Toast !== 'undefined') {
        const names = [o1.startRef, o1.endRef].filter(Boolean).map(r => (typeof findObject === 'function' && findObject(r.objId)?.label) || '').filter(Boolean);
        if (names.length) Toast.show(`已接上設備：${names.join('、')}`, 'success');
      }
    }
    const obj = created[0];
    cancelDraft();
    // 畫完保持工具啟用（§2.4），但同步選取並刷新屬性面板
    if (typeof helpers?.onCommitted === 'function') helpers.onCommitted(obj);
    return obj;
  }

  function drawDraft(ctx2d, worldToScreen, zoom) {
    if (_draft && _draft.points.length >= 1) {
      const o = _opts[_draft.toolType] || _opts.pipe;
      const draftColor = _draft.toolType === 'busway' ? '#eab308'
        : _draft.toolType === 'cable_tray' ? '#f97316'
        : _draft.toolType === 'duct' ? (DUCT_COLORS[o.ductSystem] || '#38bdf8')
        : (PIPE_COLORS[o.pipeType] || '#22d3ee');
      ctx2d.save();
      ctx2d.strokeStyle = draftColor;
      ctx2d.lineWidth = (_draft.toolType === 'cable_tray' || _draft.toolType === 'busway' || _draft.toolType === 'duct') ? 5 : 3;
      ctx2d.lineJoin = 'round'; ctx2d.lineCap = 'round';
      ctx2d.globalAlpha = 0.85;

      const _drawLine = (ptsArr, dashed) => {
        if (!ptsArr || ptsArr.length < 2) return;
        const s0 = worldToScreen(ptsArr[0].x, ptsArr[0].y);
        ctx2d.beginPath();
        ctx2d.moveTo(s0.x, s0.y);
        for (let i = 1; i < ptsArr.length; i++) {
          const si = worldToScreen(ptsArr[i].x, ptsArr[i].y);
          ctx2d.lineTo(si.x, si.y);
        }
        ctx2d.stroke();
      };

      if (o.pair) {
        const halfSep = Math.max(50, (o.pairSpacingMm || 400) / 2);
        const fullPts = _hoverPt ? [..._draft.points, _hoverPt] : [..._draft.points];
        if (fullPts.length >= 2) {
          const leftPts = _offsetPolyline(fullPts, -halfSep);
          const rightPts = _offsetPolyline(fullPts, halfSep);
          ctx2d.save();
          ctx2d.globalAlpha = 0.45;
          ctx2d.setLineDash([4, 3]);
          _drawLine(leftPts);
          _drawLine(rightPts);
          ctx2d.restore();
        }
      }

      if (_draft.points.length >= 2) {
        _drawLine(_draft.points);
      }

      if (_hoverPt) {
        const last = _draft.points.at(-1);
        const sLast = worldToScreen(last.x, last.y);
        const sHov = worldToScreen(_hoverPt.x, _hoverPt.y);
        ctx2d.setLineDash([6, 4]);
        ctx2d.globalAlpha = 0.55;
        ctx2d.beginPath();
        ctx2d.moveTo(sLast.x, sLast.y);
        ctx2d.lineTo(sHov.x, sHov.y);
        ctx2d.stroke();
        ctx2d.setLineDash([]);
      }

      ctx2d.globalAlpha = 1;
      ctx2d.fillStyle = draftColor;
      _draft.points.forEach((p, idx) => {
        const sp = worldToScreen(p.x, p.y);
        ctx2d.beginPath();
        ctx2d.arc(sp.x, sp.y, 4, 0, Math.PI * 2);
        ctx2d.fill();
      });

      // 即時游標資訊（段長、轉角、累計長、吸附目標）
      if (_hoverPt) {
        const last = _draft.points.at(-1);
        const segLen = Math.round(Math.hypot(_hoverPt.x - last.x, _hoverPt.y - last.y));
        let totalLen = segLen;
        for (let i = 0; i < _draft.points.length - 1; i++) {
          totalLen += Math.hypot(_draft.points[i + 1].x - _draft.points[i].x, _draft.points[i + 1].y - _draft.points[i].y);
        }
        totalLen = Math.round(totalLen);
        let angTxt = '';
        if (_draft.points.length >= 2 && segLen > 1) {
          const prev = _draft.points.at(-2);
          const a1 = Math.atan2(last.y - prev.y, last.x - prev.x);
          const a2 = Math.atan2(_hoverPt.y - last.y, _hoverPt.x - last.x);
          let deg = Math.round(Math.abs((a2 - a1) * 180 / Math.PI));
          if (deg > 180) deg = 360 - deg;
          angTxt = ` · ${deg}°`;
        }
        const snapTxt = _hoverSnap && _hoverSnap.kind !== 'grid' ? ` · ${_hoverSnap.label}` : (_rejectedHint ? ` · ${_rejectedHint.label}` : '');
        const sh = worldToScreen(_hoverPt.x, _hoverPt.y);
        const txt = _lenInput
          ? `輸入長度: ${_lenInput} mm  (Enter 確認)`
          : `${segLen} mm${angTxt} (總 ${totalLen} mm)${snapTxt}`;
        ctx2d.font = 'bold 11px sans-serif';
        const tw = ctx2d.measureText(txt).width;
        ctx2d.fillStyle = _lenInput ? 'rgba(15, 23, 42, 0.95)' : 'rgba(25,26,27,0.9)';
        ctx2d.fillRect(sh.x + 10, sh.y - 22, tw + 12, 18);
        ctx2d.fillStyle = _lenInput ? '#38bdf8' : draftColor;
        ctx2d.textAlign = 'left'; ctx2d.textBaseline = 'middle';
        ctx2d.fillText(txt, sh.x + 16, sh.y - 13);
      }
      ctx2d.restore();
    }

    // 吸附標記（方形＝接管點、圓形＝端點、三角形＝線段；不相符顯示灰色）
    if (_hoverSnap && _hoverSnap.kind !== 'grid') {
      const sp = worldToScreen(_hoverSnap.x, _hoverSnap.y);
      ctx2d.save();
      ctx2d.strokeStyle = '#38bdf8';
      ctx2d.fillStyle = 'rgba(56, 189, 248, 0.2)';
      ctx2d.lineWidth = 2;
      if (_hoverSnap.kind === 'connector') {
        ctx2d.fillRect(sp.x - 6, sp.y - 6, 12, 12);
        ctx2d.strokeRect(sp.x - 6, sp.y - 6, 12, 12);
      } else if (_hoverSnap.kind === 'endpoint') {
        ctx2d.beginPath(); ctx2d.arc(sp.x, sp.y, 6, 0, Math.PI * 2); ctx2d.fill(); ctx2d.stroke();
      } else if (_hoverSnap.kind === 'segment') {
        ctx2d.beginPath();
        ctx2d.moveTo(sp.x, sp.y - 7); ctx2d.lineTo(sp.x + 6, sp.y + 5); ctx2d.lineTo(sp.x - 6, sp.y + 5);
        ctx2d.closePath(); ctx2d.fill(); ctx2d.stroke();
      }
      if (!_draft) {
        ctx2d.font = 'bold 11px sans-serif';
        const tw = ctx2d.measureText(_hoverSnap.label).width;
        ctx2d.fillStyle = 'rgba(25,26,27,0.9)';
        ctx2d.fillRect(sp.x + 10, sp.y - 10, tw + 10, 18);
        ctx2d.fillStyle = '#e2e8f0';
        ctx2d.textAlign = 'left'; ctx2d.textBaseline = 'middle';
        ctx2d.fillText(_hoverSnap.label, sp.x + 15, sp.y - 1);
      }
      ctx2d.restore();
    } else if (_rejectedHint) {
      const sp = worldToScreen(_rejectedHint.x, _rejectedHint.y);
      ctx2d.save();
      ctx2d.strokeStyle = '#94a3b8';
      ctx2d.lineWidth = 1.5;
      ctx2d.strokeRect(sp.x - 6, sp.y - 6, 12, 12);
      ctx2d.font = '11px sans-serif';
      const tw = ctx2d.measureText(_rejectedHint.label).width;
      ctx2d.fillStyle = 'rgba(25,26,27,0.88)';
      ctx2d.fillRect(sp.x + 10, sp.y - 10, tw + 10, 18);
      ctx2d.fillStyle = '#94a3b8';
      ctx2d.textAlign = 'left'; ctx2d.textBaseline = 'middle';
      ctx2d.fillText(_rejectedHint.label, sp.x + 15, sp.y - 1);
      ctx2d.restore();
    }
  }

  function _ensureBarEl() {
    if (typeof document === 'undefined') return null;
    let el = document.getElementById('mep-options-bar');
    if (!el) {
      const c2 = document.getElementById('canvas-2d');
      const host = c2 ? c2.parentElement : document.getElementById('view-2d');
      if (!host) return null;
      el = document.createElement('div');
      el.id = 'mep-options-bar';
      el.className = 'mep-options-bar hidden';
      host.appendChild(el);
    }
    return el;
  }

  function renderOptionsBar(toolType) {
    const el = _ensureBarEl();
    if (!el) return;
    if (!isTool(toolType)) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    el.classList.remove('hidden');
    const o = _opts[toolType];
    const selHtml = (key, opts, cur) =>
      `<select data-mep-opt="${key}">${opts.map(x => `<option value="${x.v}" ${String(x.v) === String(cur) ? 'selected' : ''}>${x.l}</option>`).join('')}</select>`;

    const presets = (typeof ElevEdit !== 'undefined' && ElevEdit.getPresets) ? ElevEdit.getPresets() : [];
    const presetSelect = presets.length
      ? `<select data-mep-preset style="max-width:110px;" title="高程預設層（選擇後帶入高程）"><option value="">高程層…</option>${presets.map(p => `<option value="${p.elevMm}">${p.name} ${(p.elevMm / 1000).toFixed(2)}m</option>`).join('')}</select>`
      : '';
    const elevFieldHtml = `<label class="mep-opt-field">高程 ${presetSelect}<input type="number" data-mep-opt="elevationM" value="${(o.elevation / 1000).toFixed(2)}" min="0" max="12" step="0.1"> m</label>`;

    let fields = '';
    if (toolType === 'pipe') {
      const sysOpts = (_propDef('pipe', 'pipeType')?.options || []).filter(x => !x.deprecated);
      fields = `
        <span class="mep-opt-badge">管線 (P)</span>
        <label class="mep-opt-field">系統 ${selHtml('pipeType', sysOpts, o.pipeType)}</label>
        <label class="mep-opt-field">管徑 <input type="number" data-mep-opt="diamMm" value="${o.diamMm}" min="20" max="2000" step="10"> mm</label>
        ${elevFieldHtml}
        <label class="mep-opt-field">對齊 ${selHtml('align', [{ v: 'center', l: '中心' }, { v: 'left', l: '左緣' }, { v: 'right', l: '右緣' }], o.align)}</label>`;
    } else if (toolType === 'cable_tray') {
      const sysOpts = _propDef('cable_tray', 'traySystem')?.options || [];
      const typeOpts = _propDef('cable_tray', 'trayType')?.options || [];
      fields = `
        <span class="mep-opt-badge">橋架 (T)</span>
        <label class="mep-opt-field">系統 ${selHtml('traySystem', sysOpts, o.traySystem)}</label>
        <label class="mep-opt-field">型式 ${selHtml('trayType', typeOpts, o.trayType)}</label>
        <label class="mep-opt-field">寬 <input type="number" data-mep-opt="widthMm" value="${o.widthMm}" min="100" max="1200" step="50"> mm</label>
        <label class="mep-opt-field">高 <input type="number" data-mep-opt="h" value="${o.h}" min="50" max="300" step="25"> mm</label>
        ${elevFieldHtml}`;
    } else if (toolType === 'duct') {
      const sysOpts = _propDef('duct', 'ductSystem')?.options || [];
      const shapeOpts = _propDef('duct', 'shape')?.options || [{ v: 'rect', l: '矩形' }, { v: 'round', l: '圓形' }];
      const sizeFields = o.shape === 'round'
        ? `<label class="mep-opt-field">直徑 <input type="number" data-mep-opt="diamMm" value="${o.diamMm}" min="100" max="2000" step="50"> mm</label>`
        : `<label class="mep-opt-field">寬 <input type="number" data-mep-opt="widthMm" value="${o.widthMm}" min="150" max="3000" step="50"> mm</label>
           <label class="mep-opt-field">高 <input type="number" data-mep-opt="h" value="${o.h}" min="150" max="2000" step="50"> mm</label>`;
      fields = `
        <span class="mep-opt-badge">風管 (D)</span>
        <label class="mep-opt-field">系統 ${selHtml('ductSystem', sysOpts, o.ductSystem)}</label>
        <label class="mep-opt-field">形狀 ${selHtml('shape', shapeOpts, o.shape)}</label>
        ${sizeFields}
        ${elevFieldHtml}`;
    } else {
      const sysOpts = _propDef('busway', 'busSystem')?.options || [];
      const ampOpts = _propDef('busway', 'ratedAmps')?.options || [];
      fields = `
        <span class="mep-opt-badge">母線 (B)</span>
        <label class="mep-opt-field">迴路 ${selHtml('busSystem', sysOpts, o.busSystem)}</label>
        <label class="mep-opt-field">電流 ${selHtml('ratedAmps', ampOpts, o.ratedAmps)}</label>
        <label class="mep-opt-field">寬 <input type="number" data-mep-opt="widthMm" value="${o.widthMm}" min="100" max="600" step="50"> mm</label>
        <label class="mep-opt-field">高 <input type="number" data-mep-opt="h" value="${o.h}" min="80" max="400" step="25"> mm</label>
        ${elevFieldHtml}`;
    }

    el.innerHTML = `${fields}
      <label class="mep-opt-check"><input type="checkbox" data-mep-opt="ortho" ${o.ortho ? 'checked' : ''}> 正交 (F8)</label>
      <label class="mep-opt-check"><input type="checkbox" data-mep-opt="autoAttach" ${o.autoAttach ? 'checked' : ''}> 自動接設備</label>
      <label class="mep-opt-check"><input type="checkbox" data-mep-opt="pair" ${o.pair ? 'checked' : ''}> 成對</label>
      ${o.pair ? `<label class="mep-opt-field">間距 <input type="number" data-mep-opt="pairSpacingMm" value="${o.pairSpacingMm || 400}" min="100" max="2000" step="50"> mm</label>` : ''}`;

    const presetSel = el.querySelector('[data-mep-preset]');
    if (presetSel) {
      presetSel.addEventListener('change', () => {
        const mm = parseInt(presetSel.value, 10);
        if (isFinite(mm)) {
          setOption(toolType, 'elevation', mm);
          const evEl = el.querySelector('[data-mep-opt="elevationM"]');
          if (evEl) evEl.value = (mm / 1000).toFixed(2);
        }
        presetSel.value = '';
      });
    }
    el.querySelectorAll('[data-mep-opt]').forEach(inp => {
      inp.addEventListener('change', () => {
        const k = inp.dataset.mepOpt;
        if (inp.type === 'checkbox') {
          setOption(toolType, k, inp.checked);
          if (k === 'ortho' && typeof state !== 'undefined' && state.cad) state.cad.ortho = inp.checked;
          if (k === 'pair') renderOptionsBar(toolType);
        } else if (k === 'elevationM') {
          setOption(toolType, 'elevation', Math.round((parseFloat(inp.value) || 0) * 1000));
        } else if (inp.type === 'number') {
          setOption(toolType, k, parseFloat(inp.value) || 0);
        } else {
          setOption(toolType, k, inp.value);
          if (toolType === 'duct' && k === 'shape') {
            renderOptionsBar(toolType);
          }
          if (toolType === 'pipe' && k === 'pipeType') {
            o.elevation = defaultPipeElevation(inp.value);
            const evEl = el.querySelector('[data-mep-opt="elevationM"]');
            if (evEl) evEl.value = (o.elevation / 1000).toFixed(2);
          }
        }
      });
    });
  }

  function focusOptionsBar() {
    const el = document.getElementById('mep-options-bar');
    if (!el || el.classList.contains('hidden')) return false;
    const first = el.querySelector('select, input');
    if (first) { first.focus(); return true; }
    return false;
  }

  // ── Phase 2：夾點繪製、拖曳、插入／刪除節點、拆分、接續、合併、格式刷 ──
  let _gripDrag = null;

  function drawGrips(ctx2d, worldToScreen, obj, zoom) {
    if (!obj || !isTool(obj.type) || !Array.isArray(obj.points) || obj.points.length < 2) return;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return;
    ctx2d.save();
    // 1. 線段中點夾點（空心菱形）
    ctx2d.strokeStyle = '#38bdf8';
    ctx2d.fillStyle = '#0f172a';
    ctx2d.lineWidth = 1.6;
    for (let i = 0; i < obj.points.length - 1; i++) {
      const mx = (obj.points[i].x + obj.points[i + 1].x) / 2;
      const my = (obj.points[i].y + obj.points[i + 1].y) / 2;
      const sp = worldToScreen(mx, my);
      ctx2d.beginPath();
      ctx2d.moveTo(sp.x, sp.y - 5);
      ctx2d.lineTo(sp.x + 5, sp.y);
      ctx2d.lineTo(sp.x, sp.y + 5);
      ctx2d.lineTo(sp.x - 5, sp.y);
      ctx2d.closePath();
      ctx2d.fill();
      ctx2d.stroke();
    }
    // 2. 節點夾點（實心方塊）
    ctx2d.fillStyle = '#3994bc';
    ctx2d.strokeStyle = '#e0f2fe';
    ctx2d.lineWidth = 1.2;
    obj.points.forEach((p, idx) => {
      const sp = worldToScreen(p.x, p.y);
      const r = (idx === 0 || idx === obj.points.length - 1) ? 5 : 4.5;
      ctx2d.fillRect(sp.x - r, sp.y - r, r * 2, r * 2);
      ctx2d.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2);
      if (zoom >= 0.45 && (typeof ElevEdit === 'undefined' || ElevEdit.getViewState().showNodeElev)) {
        const zVal = typeof p.z === 'number' ? p.z : (obj.elevation ?? 2400);
        ctx2d.save();
        ctx2d.fillStyle = '#E6E6E6';
        ctx2d.font = '10px sans-serif';
        ctx2d.textAlign = 'left';
        ctx2d.fillText(`▽${(zVal / 1000).toFixed(2)}`, sp.x + 8, sp.y + 3);
        ctx2d.restore();
      }
    });
    ctx2d.restore();
  }

  function hitGrip(obj, wx, wy, zoom) {
    if (!obj || !isTool(obj.type) || !Array.isArray(obj.points) || obj.points.length < 2) return null;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return null;
    const tol = Math.max(40, 10 / (zoom || 1));
    for (let i = 0; i < obj.points.length; i++) {
      const p = obj.points[i];
      if (Math.hypot(p.x - wx, p.y - wy) <= tol) {
        return { kind: 'vertex', index: i, x: p.x, y: p.y };
      }
    }
    for (let i = 0; i < obj.points.length - 1; i++) {
      const mx = (obj.points[i].x + obj.points[i + 1].x) / 2;
      const my = (obj.points[i].y + obj.points[i + 1].y) / 2;
      if (Math.hypot(mx - wx, my - wy) <= tol) {
        return { kind: 'midpoint', index: i, x: mx, y: my };
      }
    }
    return null;
  }

  function startGripDrag(obj, grip, e) {
    if (!obj || !grip) return false;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return false;
    const origPoints = obj.points.map(p => (typeof p.z === 'number' ? { x: p.x, y: p.y, z: p.z } : { x: p.x, y: p.y }));
    let g = { ...grip };
    let mutated = false;
    // Ctrl + 拖曳中點夾點：在中點插入新節點後拖曳該節點
    if (g.kind === 'midpoint' && e && e.ctrlKey) {
      if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('insert-mep-vertex');
      mutated = true;
      const zInterp = typeof lineElevAt === 'function' ? lineElevAt(obj, g.index, 0.5) : obj.elevation;
      obj.points.splice(g.index + 1, 0, typeof zInterp === 'number' ? { x: g.x, y: g.y, z: zInterp } : { x: g.x, y: g.y });
      g = { kind: 'vertex', index: g.index + 1, x: g.x, y: g.y };
    }
    if (typeof ElevEdit !== 'undefined' && ElevEdit.setActiveGrip) {
      ElevEdit.setActiveGrip({ objId: obj.id, kind: g.kind, index: g.index });
    }
    _gripDrag = {
      obj,
      grip: g,
      mutated,
      origPoints: obj.points.map(p => (typeof p.z === 'number' ? { x: p.x, y: p.y, z: p.z } : { x: p.x, y: p.y })),
      beforePoints: origPoints,
      endpointMoved: false,
    };
    return true;
  }

  function moveGripDrag(wx, wy, e, ctx) {
    if (!_gripDrag) return false;
    const { obj, grip, origPoints } = _gripDrag;
    if (!_gripDrag.mutated) {
      if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('edit-mep-grip');
      _gripDrag.mutated = true;
    }
    const pts = obj.points;
    const idx = grip.index;

    if (grip.kind === 'vertex') {
      const isEnd = (idx === 0 || idx === pts.length - 1);
      let nx = wx, ny = wy;
      if (isEnd) {
        _gripDrag.endpointMoved = true;
        const prevPipeType = _opts.pipe.pipeType;
        if (obj.type === 'pipe' && obj.pipeType) _opts.pipe.pipeType = obj.pipeType;
        const snapRes = snapPoint(obj.type, wx, wy, { ...ctx, draft: null });
        _opts.pipe.pipeType = prevPipeType;
        nx = snapRes.pt.x; ny = snapRes.pt.y;
      } else if (ctx?.gridSnap && typeof ctx?.snapToGrid === 'function') {
        nx = ctx.snapToGrid(wx); ny = ctx.snapToGrid(wy);
      }

      pts[idx] = { x: Math.round(nx), y: Math.round(ny) };

      // 拖曳轉角節點且開啟正交時，相鄰兩段保持水平或垂直
      if (!isEnd && (ctx?.ortho || _opts[obj.type]?.ortho)) {
        const opPrev = origPoints[idx - 1], opCur = origPoints[idx], opNext = origPoints[idx + 1];
        if (opPrev && Math.abs(opPrev.y - opCur.y) < 1) pts[idx - 1].y = pts[idx].y;
        else if (opPrev && Math.abs(opPrev.x - opCur.x) < 1) pts[idx - 1].x = pts[idx].x;
        if (opNext && Math.abs(opNext.y - opCur.y) < 1) pts[idx + 1].y = pts[idx].y;
        else if (opNext && Math.abs(opNext.x - opCur.x) < 1) pts[idx + 1].x = pts[idx].x;
      }
    } else if (grip.kind === 'midpoint') {
      const op1 = origPoints[idx], op2 = origPoints[idx + 1];
      if (!op1 || !op2) return false;
      const dx = op2.x - op1.x, dy = op2.y - op1.y;
      const len = Math.hypot(dx, dy) || 1;
      const unx = -dy / len, uny = dx / len;
      let d = (wx - grip.x) * unx + (wy - grip.y) * uny;
      if (ctx?.gridSnap) d = Math.round(d / 50) * 50;
      pts[idx]     = { x: Math.round(op1.x + unx * d), y: Math.round(op1.y + uny * d) };
      pts[idx + 1] = { x: Math.round(op2.x + unx * d), y: Math.round(op2.y + uny * d) };
      if (idx === 0 || idx + 1 === pts.length - 1) _gripDrag.endpointMoved = true;
    }

    obj.x = pts[0].x;
    obj.y = pts[0].y;
    return true;
  }

  function endGripDrag(zoom) {
    if (!_gripDrag) return false;
    const { obj, endpointMoved } = _gripDrag;
    if (obj.type === 'pipe' && endpointMoved && typeof attachPipeEnds === 'function') {
      attachPipeEnds(obj, Math.max(60, 12 / (zoom || 1)));
    }
    if (typeof ElevEdit !== 'undefined') {
      ElevEdit.syncHostedAccessories([obj.id], false);
      ElevEdit.renderGripPopover();
    }
    _gripDrag = null;
    return true;
  }

  function deleteVertex(obj, idx) {
    if (!obj || !Array.isArray(obj.points) || obj.points.length <= 2) return false;
    if (idx <= 0 || idx >= obj.points.length - 1) return false;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return false;
    if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('delete-mep-vertex');
    obj.points.splice(idx, 1);
    return true;
  }

  function splitAtVertex(obj, idx) {
    if (!obj || !isTool(obj.type) || !Array.isArray(obj.points) || obj.points.length < 3) return null;
    if (idx <= 0 || idx >= obj.points.length - 1) return null;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return null;
    const st = typeof App !== 'undefined' && App.getState ? App.getState() : (typeof state !== 'undefined' ? state : null);
    if (!st) return null;

    if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('split-mep');
    const pts1 = obj.points.slice(0, idx + 1).map(p => ({ x: p.x, y: p.y }));
    const pts2 = obj.points.slice(idx).map(p => ({ x: p.x, y: p.y }));

    const newId = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `o-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const copy = { ...obj, id: newId, points: pts2, x: pts2[0].x, y: pts2[0].y, label: `${obj.label || obj.type}-2` };
    delete copy.startRef;
    if (obj.endRef) { copy.endRef = { ...obj.endRef }; delete obj.endRef; }
    obj.points = pts1;
    st.objects.push(copy);
    return copy;
  }

  function continueFromEndpoint(obj, endIdx) {
    if (!obj || !isTool(obj.type) || !Array.isArray(obj.points) || obj.points.length < 2) return false;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return false;
    const isStart = (endIdx === 0);
    const pts = isStart ? obj.points.slice().reverse().map(p => ({ x: p.x, y: p.y })) : obj.points.map(p => ({ x: p.x, y: p.y }));
    // 將選項列同步為目前線段屬性
    if (obj.type === 'pipe') {
      if (obj.pipeType) _opts.pipe.pipeType = obj.pipeType;
      if (obj.diamMm) _opts.pipe.diamMm = obj.diamMm;
      if (obj.elevation != null) _opts.pipe.elevation = obj.elevation;
    }
    _draft = {
      toolType: obj.type,
      points: pts,
      continueObjId: obj.id,
      continueEnd: isStart ? 'start' : 'end',
      _lastClick: 0,
      _lastClickPt: null,
    };
    return true;
  }

  function canMerge(objs) {
    if (!Array.isArray(objs) || objs.length !== 2) return false;
    const [a, b] = objs;
    if (!a || !b || a.type !== b.type || !isTool(a.type)) return false;
    if (!Array.isArray(a.points) || !Array.isArray(b.points) || a.points.length < 2 || b.points.length < 2) return false;
    if ((typeof isObjectLocked === 'function') && (isObjectLocked(a) || isObjectLocked(b))) return false;
    const tol = 100;
    const a0 = a.points[0], a1 = a.points[a.points.length - 1];
    const b0 = b.points[0], b1 = b.points[b.points.length - 1];
    return Math.hypot(a1.x - b0.x, a1.y - b0.y) <= tol
      || Math.hypot(a1.x - b1.x, a1.y - b1.y) <= tol
      || Math.hypot(a0.x - b0.x, a0.y - b0.y) <= tol
      || Math.hypot(a0.x - b1.x, a0.y - b1.y) <= tol;
  }

  function mergeLines(objs) {
    if (!canMerge(objs)) return null;
    const st = typeof App !== 'undefined' && App.getState ? App.getState() : (typeof state !== 'undefined' ? state : null);
    if (!st) return null;
    const [a, b] = objs;
    const tol = 100;
    const a0 = a.points[0], a1 = a.points[a.points.length - 1];
    const b0 = b.points[0], b1 = b.points[b.points.length - 1];

    if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('merge-mep');
    let mergedPts;
    if (Math.hypot(a1.x - b0.x, a1.y - b0.y) <= tol) {
      mergedPts = [...a.points, ...b.points.slice(1)];
      if (b.endRef) a.endRef = { ...b.endRef };
    } else if (Math.hypot(a1.x - b1.x, a1.y - b1.y) <= tol) {
      mergedPts = [...a.points, ...b.points.slice().reverse().slice(1)];
      if (b.startRef) a.endRef = { ...b.startRef };
    } else if (Math.hypot(a0.x - b1.x, a0.y - b1.y) <= tol) {
      mergedPts = [...b.points, ...a.points.slice(1)];
      if (b.startRef) a.startRef = { ...b.startRef }; else delete a.startRef;
    } else {
      mergedPts = [...b.points.slice().reverse(), ...a.points.slice(1)];
      if (b.endRef) a.startRef = { ...b.endRef }; else delete a.startRef;
    }
    a.points = mergedPts.map(p => ({ x: p.x, y: p.y }));
    a.x = a.points[0].x;
    a.y = a.points[0].y;
    const idxB = st.objects.indexOf(b);
    if (idxB >= 0) st.objects.splice(idxB, 1);
    return a;
  }

  function copyStyle(src, dst) {
    if (!src || !dst || src.type !== dst.type || !isTool(src.type)) return false;
    if (typeof isObjectLocked === 'function' && isObjectLocked(dst)) return false;
    if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('apply-mep-style');
    if (src.type === 'pipe') {
      dst.pipeType = src.pipeType;
      dst.diamMm = src.diamMm;
      dst.elevation = src.elevation;
      dst.lineWidth = src.lineWidth;
    } else if (src.type === 'cable_tray') {
      dst.traySystem = src.traySystem;
      dst.trayType = src.trayType;
      dst.widthMm = src.widthMm;
      dst.h = src.h;
      dst.elevation = src.elevation;
    } else if (src.type === 'busway') {
      dst.busSystem = src.busSystem;
      dst.ratedAmps = src.ratedAmps;
      dst.widthMm = src.widthMm;
      dst.h = src.h;
      dst.elevation = src.elevation;
    } else if (src.type === 'duct') {
      dst.ductSystem = src.ductSystem;
      dst.shape = src.shape;
      dst.widthMm = src.widthMm;
      dst.h = src.h;
      dst.diamMm = src.diamMm;
      dst.elevation = src.elevation;
    }
    return true;
  }

  // ── Phase 3: 沿機櫃排佈設管線／橋架／母線 ──
  function _collectRacksForRow(objs) {
    if (!Array.isArray(objs) || !objs.length) return [];
    if (objs.length === 1 && objs[0]?.type === 'hot_contain' && typeof state !== 'undefined') {
      const hc = objs[0];
      const hw = (hc.w || 0) / 2, hd = (hc.d || 0) / 2;
      const rad = -((hc.rotation || 0) * Math.PI) / 180;
      const c = Math.cos(rad), s = Math.sin(rad);
      return state.objects.filter(o => {
        if (o.type !== 'rack' && o.type !== 'netrack') return false;
        const dx = o.x - hc.x, dy = o.y - hc.y;
        const lx = dx * c - dy * s;
        const ly = dx * s + dy * c;
        return Math.abs(lx) <= hw + 200 && Math.abs(ly) <= hd + 200;
      });
    }
    return objs.filter(o => o && (o.type === 'rack' || o.type === 'netrack'));
  }

  function layoutAlongRacks(objs, opts = {}) {
    const racks = _collectRacksForRow(objs);
    if (!racks.length || typeof state === 'undefined') return null;

    const toolType = isTool(opts.toolType) ? opts.toolType : 'busway';
    const side = opts.side === 'front' ? 'front' : 'back';
    const offsetMm = isFinite(opts.offsetMm) ? Number(opts.offsetMm) : (typeof assume === 'function' ? assume('rackRowMepOffsetMm') : 600);
    const overhangMm = isFinite(opts.overhangMm) ? Number(opts.overhangMm) : (typeof assume === 'function' ? assume('rackRowMepOverhangMm') : 500);
    const addTaps = !!opts.addTaps && toolType === 'busway';

    // 主方向取第一台機櫃的旋轉角度（本地 +x 為沿排方向，本地 -y 為正面）
    const rotDeg = racks[0].rotation || 0;
    const rad = (rotDeg * Math.PI) / 180;
    const tx = Math.cos(rad), ty = Math.sin(rad);
    // 正面法向 (local 0, -1) 經順時針 rotDeg 旋轉: (sin, -cos)
    const frontNx = Math.sin(rad), frontNy = -Math.cos(rad);
    const nx = side === 'front' ? frontNx : -frontNx;
    const ny = side === 'front' ? frontNy : -frontNy;

    let minT = Infinity, maxT = -Infinity;
    let sumN = 0;
    for (const r of racks) {
      const t = r.x * tx + r.y * ty;
      const n = r.x * nx + r.y * ny;
      const rw = (r.w || 600) / 2;
      const rd = (r.d || 1200) / 2;
      minT = Math.min(minT, t - rw);
      maxT = Math.max(maxT, t + rw);
      sumN += n + rd;
    }
    const baseN = (sumN / racks.length) + offsetMm;
    const t0 = minT - overhangMm;
    const t1 = maxT + overhangMm;

    const p0 = { x: Math.round(t0 * tx + baseN * nx), y: Math.round(t0 * ty + baseN * ny) };
    const p1 = { x: Math.round(t1 * tx + baseN * nx), y: Math.round(t1 * ty + baseN * ny) };

    if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('rack-row-mep');

    const o = { ..._opts[toolType] };
    const id = typeof genId === 'function' ? genId(toolType) : `${toolType}_${Date.now()}`;
    const sameCount = state.objects.filter(x => x.type === toolType).length;
    const defElev = toolType === 'busway'
      ? (typeof assume === 'function' ? assume('buswayElevMm') : 2800)
      : toolType === 'cable_tray'
        ? (typeof assume === 'function' ? assume('trayElevMm') : 2600)
        : defaultPipeElevation(opts.pipeType || o.pipeType || 'chws');
    const elev = isFinite(opts.elevation) ? Number(opts.elevation) : (o.elevation || defElev);

    let lineObj;
    if (toolType === 'pipe') {
      const pt = opts.pipeType || o.pipeType || 'chws';
      lineObj = {
        id, type: 'pipe', layer: 'pipe', label: `${pt.toUpperCase()}-${sameCount + 1}`,
        x: p0.x, y: p0.y, w: 0, d: 0, h: 0, rotation: 0,
        pipeType: pt, diamMm: isFinite(opts.diamMm) ? Number(opts.diamMm) : (o.diamMm || 150),
        elevation: elev, lineWidth: o.lineWidth || 3, points: [p0, p1],
      };
    } else if (toolType === 'cable_tray') {
      lineObj = {
        id, type: 'cable_tray', layer: 'ceiling', label: `CT-${sameCount + 1}`,
        x: p0.x, y: p0.y, w: 0, d: 0, h: isFinite(opts.h) ? Number(opts.h) : (o.h || 100), rotation: 0,
        traySystem: opts.traySystem || o.traySystem || 'power',
        trayType: opts.trayType || o.trayType || 'ladder',
        widthMm: isFinite(opts.widthMm) ? Number(opts.widthMm) : (o.widthMm || 600),
        elevation: elev, points: [p0, p1],
      };
    } else {
      lineObj = {
        id, type: 'busway', layer: 'ceiling', label: `BUS-${sameCount + 1}`,
        x: p0.x, y: p0.y, w: 0, d: 0, h: isFinite(opts.h) ? Number(opts.h) : (o.h || 150), rotation: 0,
        busSystem: opts.busSystem || o.busSystem || 'feed_a',
        ratedAmps: isFinite(opts.ratedAmps) ? Number(opts.ratedAmps) : (o.ratedAmps || 800),
        widthMm: isFinite(opts.widthMm) ? Number(opts.widthMm) : (o.widthMm || 200),
        elevation: elev, points: [p0, p1],
      };
    }
    state.objects.push(lineObj);

    const taps = [];
    if (addTaps) {
      let tapIdx = state.objects.filter(x => x.type === 'busway_tap').length;
      for (const r of racks) {
        tapIdx++;
        const rt = r.x * tx + r.y * ty;
        const txPos = Math.round(rt * tx + baseN * nx);
        const tyPos = Math.round(rt * ty + baseN * ny);
        const tapObj = {
          id: typeof genId === 'function' ? genId('busway_tap') : `busway_tap_${Date.now()}_${tapIdx}`,
          type: 'busway_tap', layer: 'ceiling',
          label: `TAP-${tapIdx}`,
          x: txPos, y: tyPos, w: 350, d: 350, h: 250, rotation: rotDeg,
          busSystem: lineObj.busSystem,
          ratedAmps: isFinite(opts.tapAmps) ? Number(opts.tapAmps) : 63,
          elevation: elev - 250,
          targetRackId: r.id,
        };
        state.objects.push(tapObj);
        taps.push(tapObj);
      }
    }
    return { line: lineObj, taps };
  }

  // ── Phase 3: 系統分類、顯示切換與畫布圖例 ──
  const _hiddenSystems = new Set();
  let _legendHits = [];

  const SYS_META = {
    'pipe:chws':       { label: 'CHWS 冰水供', color: '#0284c7' },
    'pipe:chwr':       { label: 'CHWR 冰水回', color: '#0369a1' },
    'pipe:cdws':       { label: 'CDWS 冷卻供', color: '#059669' },
    'pipe:cdwr':       { label: 'CDWR 冷卻回', color: '#047857' },
    'pipe:tcs_s':      { label: 'TCS-S 液冷供', color: '#06b6d4' },
    'pipe:tcs_r':      { label: 'TCS-R 液冷回', color: '#f43f5e' },
    'pipe:htfw_s':     { label: 'HTFW-S 高溫供', color: '#fb923c' },
    'pipe:htfw_r':     { label: 'HTFW-R 高溫回', color: '#f97316' },
    'pipe:mtfw_s':     { label: 'MTFW-S 中溫供', color: '#60a5fa' },
    'pipe:mtfw_r':     { label: 'MTFW-R 中溫回', color: '#3b82f6' },
    'pipe:gas':        { label: 'GAS 氣體',   color: '#7c3aed' },
    'pipe:other':      { label: 'PIPE 其他',  color: '#06b6d4' },
    'pipe:cable':      { label: 'CABLE (舊)', color: '#d97706' },
    'pipe:power':      { label: 'POWER (舊)', color: '#dc2626' },
    'tray:power':      { label: 'TRAY 強電',  color: '#f97316' },
    'tray:elv':        { label: 'TRAY 弱電',  color: '#06b6d4' },
    'tray:fiber':      { label: 'TRAY 光纖',  color: '#eab308' },
    'bus:feed_a':      { label: 'BUS Feed A', color: '#eab308' },
    'bus:feed_b':      { label: 'BUS Feed B', color: '#3b82f6' },
    'bus:power':       { label: 'BUS 電力',   color: '#f97316' },
    'duct:supply':     { label: 'SA 送風管',  color: '#38bdf8' },
    'duct:return':     { label: 'RA 回風管',  color: '#818cf8' },
    'duct:exhaust':    { label: 'EA 排風管',  color: '#f472b6' },
    'duct:fresh':      { label: 'OA 外氣管',  color: '#4ade80' },
  };

  function systemKeyOf(o) {
    if (!o) return null;
    if (o.type === 'pipe') return `pipe:${o.pipeType || 'other'}`;
    if (o.type === 'cable_tray') return `tray:${o.traySystem || 'power'}`;
    if (o.type === 'busway') return `bus:${o.busSystem || 'feed_a'}`;
    if (o.type === 'duct') return `duct:${o.ductSystem || 'supply'}`;
    return null;
  }

  function isSystemVisible(o) {
    const k = systemKeyOf(o);
    if (!k) return true;
    return !_hiddenSystems.has(k);
  }

  function toggleSystemVisible(sysKey) {
    if (!sysKey) return false;
    if (_hiddenSystems.has(sysKey)) _hiddenSystems.delete(sysKey);
    else _hiddenSystems.add(sysKey);
    return !_hiddenSystems.has(sysKey);
  }

  function resetVisibleSystems() {
    _hiddenSystems.clear();
  }

  function drawLegend(ctx2d, W, H, objects) {
    _legendHits = [];
    if (!ctx2d || !Array.isArray(objects)) return;
    const present = [];
    const seen = new Set();
    for (const o of objects) {
      const k = systemKeyOf(o);
      if (k && !seen.has(k)) {
        seen.add(k);
        present.push(k);
      }
    }
    if (!present.length) return;

    const padX = 7, padY = 5, rowH = 14, boxW = 112;
    const boxH = padY * 2 + present.length * rowH + 12;
    const x0 = 10, y0 = Math.max(10, H - boxH - 28);

    ctx2d.save();
    ctx2d.fillStyle = 'rgba(18, 19, 21, 0.78)';
    ctx2d.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx2d.lineWidth = 1;
    ctx2d.beginPath();
    ctx2d.roundRect ? ctx2d.roundRect(x0, y0, boxW, boxH, 6) : ctx2d.rect(x0, y0, boxW, boxH);
    ctx2d.fill();
    ctx2d.stroke();

    ctx2d.fillStyle = '#9ca3af';
    ctx2d.font = 'bold 9.5px sans-serif';
    ctx2d.textAlign = 'left';
    ctx2d.textBaseline = 'middle';
    ctx2d.fillText('MEP 圖例', x0 + padX, y0 + padY + 4);

    present.forEach((k, idx) => {
      const meta = SYS_META[k] || { label: k, color: '#94a3b8' };
      const ry = y0 + padY + 15 + idx * rowH;
      const hidden = _hiddenSystems.has(k);
      ctx2d.globalAlpha = hidden ? 0.35 : 1;
      ctx2d.fillStyle = meta.color;
      ctx2d.fillRect(x0 + padX, ry - 3, 9, 6);
      ctx2d.fillStyle = hidden ? '#6b7280' : '#e5e7eb';
      ctx2d.font = '10px sans-serif';
      ctx2d.fillText(meta.label, x0 + padX + 14, ry);
      _legendHits.push({ key: k, x: x0, y: ry - rowH / 2, w: boxW, h: rowH });
    });
    ctx2d.restore();
  }

  function hitLegend(sx, sy) {
    for (const h of _legendHits) {
      if (sx >= h.x && sx <= h.x + h.w && sy >= h.y && sy <= h.y + h.h) return h.key;
    }
    return null;
  }

  return {
    isTool,
    getOptions,
    setOption,
    getDraft,
    getLenInput,
    setLenInput,
    defaultPipeElevation,
    resetForNewProject,
    cancelDraft,
    snapPoint,
    handleMouseMove,
    handleClick,
    handleDblClick,
    undoLastPoint,
    commit,
    drawDraft,
    renderOptionsBar,
    focusOptionsBar,
    drawGrips,
    hitGrip,
    startGripDrag,
    moveGripDrag,
    endGripDrag,
    isGripDragging: () => !!_gripDrag,
    deleteVertex,
    splitAtVertex,
    continueFromEndpoint,
    canMerge,
    mergeLines,
    copyStyle,
    layoutAlongRacks,
    systemKeyOf,
    isSystemVisible,
    toggleSystemVisible,
    resetVisibleSystems,
    drawLegend,
    hitLegend,
  };
})();
window.MepDraw = MepDraw;
