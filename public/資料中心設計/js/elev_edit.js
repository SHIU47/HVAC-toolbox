// ── V1.8 Phase 2：平面高程編輯、視圖範圍、高程著色與附件連動 ──────────────
const ElevEdit = (() => {
  const LINE_TYPES = new Set(['pipe', 'cable_tray', 'busway', 'duct']);
  const isLine = o => !!o && LINE_TYPES.has(o.type);

  // 2-4 視圖控制狀態
  const _view = {
    showNodeElev: true,
    colorByElev: false,
    viewRangeEnabled: false,
    viewRangeMinMm: 2000,
    viewRangeMaxMm: 3500,
  };

  // 2-1 目前選取的夾點（用於旁邊小輸入框與 PageUp/PageDown）
  let _activeGrip = null; // { objId, kind: 'vertex'|'midpoint', index }

  // 2-2 對齊等待選參考線的狀態
  let _alignPending = null; // { targetIds: string[], mode: 'match'|'above'|'below', gapMm: number }

  // ── 2-3 高程預設層（僅當預設值，不連動既有線） ──
  let _presets = null;
  function _defaultPresets() {
    const chwsR = typeof assume === 'function' ? assume('pipeElevChwsRatio') : 0.85;
    const otherR = typeof assume === 'function' ? assume('pipeElevOtherRatio') : 0.78;
    const trayE = typeof assume === 'function' ? assume('trayElevMm') : 2600;
    const busE = typeof assume === 'function' ? assume('buswayElevMm') : 2800;
    const ductE = typeof assume === 'function' ? assume('ductElevMm') : 2700;
    const hRoom = 3000;
    return [
      { id: 'chws', name: '冰水供水層', elevMm: Math.round(hRoom * chwsR), note: 'assumptions.js 預設（⚠ 待確認）' },
      { id: 'chwr', name: '冰水回水層', elevMm: Math.round(hRoom * otherR), note: 'assumptions.js 預設（⚠ 待確認）' },
      { id: 'duct', name: '風管層',     elevMm: ductE, note: 'assumptions.js 預設（⚠ 待確認）' },
      { id: 'tray', name: '橋架層',     elevMm: trayE, note: 'assumptions.js 預設（⚠ 待確認）' },
      { id: 'bus',  name: 'Busway 層',  elevMm: busE,  note: 'assumptions.js 預設（⚠ 待確認）' },
    ];
  }
  function getPresets() {
    if (typeof state !== 'undefined' && Array.isArray(state.elevPresets) && state.elevPresets.length) {
      return state.elevPresets;
    }
    if (!_presets) _presets = _defaultPresets();
    return _presets;
  }
  function setPresets(list) {
    if (!Array.isArray(list)) return;
    _presets = list.map((p, i) => ({
      id: p.id || `ep_${i + 1}`,
      name: String(p.name || `高程層 ${i + 1}`),
      elevMm: Math.round(Number(p.elevMm) || 2400),
      note: p.note || '',
    }));
    if (typeof state !== 'undefined') state.elevPresets = structuredClone(_presets);
  }

  // ── 2-5 附件連動（hostId, hostT） ──
  function _segLengths(pts) {
    const segs = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      segs.push(len);
      total += len;
    }
    return { segs, total };
  }

  function computeHostT(lineObj, wx, wy) {
    if (!lineObj || !Array.isArray(lineObj.points) || lineObj.points.length < 2) return 0;
    const pts = lineObj.points;
    const { segs, total } = _segLengths(pts);
    if (total < 1) return 0;
    let bestD = Infinity, bestAcc = 0, acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      const u = l2 > 0 ? Math.max(0, Math.min(1, ((wx - a.x) * dx + (wy - a.y) * dy) / l2)) : 0;
      const d = Math.hypot(wx - (a.x + dx * u), wy - (a.y + dy * u));
      if (d < bestD) {
        bestD = d;
        bestAcc = acc + segs[i] * u;
      }
      acc += segs[i];
    }
    return Math.max(0, Math.min(1, bestAcc / total));
  }

  function evalLineAtT(lineObj, t) {
    if (!lineObj || !Array.isArray(lineObj.points) || lineObj.points.length < 2) return null;
    const pts = lineObj.points;
    const { segs, total } = _segLengths(pts);
    if (total < 1) return null;
    const targetDist = Math.max(0, Math.min(1, Number(t) || 0)) * total;
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const sLen = segs[i];
      if (acc + sLen >= targetDist || i === pts.length - 2) {
        const u = sLen > 0 ? Math.max(0, Math.min(1, (targetDist - acc) / sLen)) : 0;
        const a = pts[i], b = pts[i + 1];
        const x = Math.round(a.x + (b.x - a.x) * u);
        const y = Math.round(a.y + (b.y - a.y) * u);
        const rot = ((Math.round(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI) % 360) + 360) % 360;
        const elevAt = typeof lineElevAt === 'function' ? lineElevAt(lineObj, i, u) : (lineObj.elevation ?? 2400);
        return { x, y, rot, elevAt, segIdx: i, u };
      }
      acc += sLen;
    }
    return null;
  }

  function syncHostedAccessories(hostIds, showToast = true) {
    if (typeof state === 'undefined' || !Array.isArray(state.objects)) return 0;
    const idSet = Array.isArray(hostIds) ? new Set(hostIds.map(String)) : null;
    const byId = new Map(state.objects.map(o => [String(o.id), o]));
    let updated = 0, detached = 0;
    state.objects.forEach(acc => {
      if (!acc || acc.hostId == null) return;
      if (acc.type !== 'valve' && acc.type !== 'busway_tap') return;
      const host = byId.get(String(acc.hostId));
      if (!host || !isLine(host)) {
        delete acc.hostId;
        delete acc.hostT;
        detached++;
        return;
      }
      if (idSet && !idSet.has(String(host.id))) return;
      const pos = evalLineAtT(host, acc.hostT ?? 0.5);
      if (!pos) return;
      acc.x = pos.x;
      acc.y = pos.y;
      acc.rot = pos.rot;
      if (acc.type === 'valve') {
        acc.elevation = pos.elevAt;
        if (host.pipeType) acc.pipeType = host.pipeType;
        if (host.diamMm) acc.diamMm = host.diamMm;
      } else {
        acc.elevation = Math.max(0, pos.elevAt - (acc.h || 350));
        if (host.busSystem) acc.busSystem = host.busSystem;
      }
      updated++;
    });
    if (detached > 0 && showToast && typeof Toast !== 'undefined') {
      Toast.show(`${detached} 個附件因主線已刪除而解除連結`, 'info');
    }
    return updated;
  }

  // ── 2-1 單點與單段高程設定 ──
  function _ensureNodeZs(obj) {
    if (!obj || !Array.isArray(obj.points)) return;
    const base = typeof lineElevRange === 'function' ? lineElevRange(obj).start : (obj.elevation ?? 2400);
    obj.points.forEach(p => {
      if (typeof p.z !== 'number') p.z = base;
    });
  }

  function setNodeOrSegmentElev(obj, kind, index, newElevMm, pushSnap = true) {
    if (!obj || !isLine(obj) || !Array.isArray(obj.points)) return false;
    if (typeof isObjectLocked === 'function' && isObjectLocked(obj)) return false;
    const zVal = Math.round(Number(newElevMm));
    if (!isFinite(zVal) || zVal < 0) return false;
    if (pushSnap && typeof History !== 'undefined' && History.pushSnapshot) {
      History.pushSnapshot('edit-node-elev');
    }
    _ensureNodeZs(obj);
    if (kind === 'vertex') {
      if (obj.points[index]) obj.points[index].z = zVal;
      if (index === 0) obj.elevation = zVal;
    } else if (kind === 'midpoint') {
      if (obj.points[index]) obj.points[index].z = zVal;
      if (obj.points[index + 1]) obj.points[index + 1].z = zVal;
      if (index === 0) obj.elevation = zVal;
    }
    syncHostedAccessories([obj.id], false);
    return true;
  }

  function stepActiveGripElev(deltaMm) {
    if (!_activeGrip || typeof findObject !== 'function') return false;
    const obj = findObject(_activeGrip.objId);
    if (!obj || !isLine(obj)) return false;
    const curZ = getGripElev(obj, _activeGrip.kind, _activeGrip.index);
    const nextZ = Math.max(0, curZ + deltaMm);
    const ok = setNodeOrSegmentElev(obj, _activeGrip.kind, _activeGrip.index, nextZ, true);
    if (ok) renderGripPopover();
    return ok;
  }

  function getGripElev(obj, kind, index) {
    if (!obj || !Array.isArray(obj.points)) return 0;
    const idx = Math.max(0, Math.min(obj.points.length - 1, index));
    if (kind === 'midpoint' && idx < obj.points.length - 1) {
      return typeof lineElevAt === 'function' ? lineElevAt(obj, idx, 0.5) : (obj.elevation ?? 2400);
    }
    const p = obj.points[idx];
    return (p && typeof p.z === 'number') ? p.z : (typeof lineElevRange === 'function' ? lineElevRange(obj).start : (obj.elevation ?? 2400));
  }

  function setActiveGrip(gripObj) {
    _activeGrip = gripObj ? { ...gripObj } : null;
    renderGripPopover();
  }

  function getActiveGrip() {
    return _activeGrip ? { ..._activeGrip } : null;
  }

  function renderGripPopover() {
    let pop = document.getElementById('elev-grip-popover');
    if (!_activeGrip || typeof findObject !== 'function' || typeof App === 'undefined' || !App.worldToScreen) {
      if (pop) pop.remove();
      return;
    }
    const obj = findObject(_activeGrip.objId);
    if (!obj || !isLine(obj) || !Array.isArray(obj.points) || !obj.points[_activeGrip.index]) {
      _activeGrip = null;
      if (pop) pop.remove();
      return;
    }
    let wx, wy;
    if (_activeGrip.kind === 'midpoint' && _activeGrip.index < obj.points.length - 1) {
      const a = obj.points[_activeGrip.index], b = obj.points[_activeGrip.index + 1];
      wx = (a.x + b.x) / 2; wy = (a.y + b.y) / 2;
    } else {
      wx = obj.points[_activeGrip.index].x; wy = obj.points[_activeGrip.index].y;
    }
    const sc = App.worldToScreen(wx, wy);
    const wrap = document.getElementById('canvas-wrap') || document.body;
    if (!pop) {
      pop = document.createElement('div');
      pop.id = 'elev-grip-popover';
      pop.style.cssText = 'position:absolute;z-index:30;background:var(--bg-widget,#202122);border:1px solid var(--accent,#3994BC);border-radius:4px;padding:4px 7px;display:flex;align-items:center;gap:5px;font-size:11px;color:var(--fg-strong,#E6E6E6);box-shadow:0 4px 12px rgba(0,0,0,0.45);';
      wrap.appendChild(pop);
    }
    const curZ = getGripElev(obj, _activeGrip.kind, _activeGrip.index);
    const label = _activeGrip.kind === 'midpoint' ? '段高程' : '點高程';
    pop.style.left = `${Math.round(sc.x + 12)}px`;
    pop.style.top = `${Math.round(sc.y - 34)}px`;
    pop.innerHTML = `<span>${label}</span>
      <input id="elev-grip-input" type="number" step="0.05" min="0" max="15" value="${(curZ / 1000).toFixed(2)}"
        style="width:58px;background:var(--bg-input,#191A1B);border:1px solid var(--border-input,#333536);color:var(--fg-strong,#E6E6E6);padding:1px 4px;font-size:11px;border-radius:2px;">
      <span>m</span>`;
    const inp = document.getElementById('elev-grip-input');
    if (inp) {
      inp.addEventListener('change', () => {
        const mm = Math.round((parseFloat(inp.value) || 0) * 1000);
        if (setNodeOrSegmentElev(obj, _activeGrip.kind, _activeGrip.index, mm, true)) {
          App.redraw && App.redraw();
          if (App.getActiveTab && App.getActiveTab() === 't3' && typeof Render3D !== 'undefined') Render3D.build();
        }
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { inp.dispatchEvent(new Event('change')); inp.blur(); }
        else if (e.key === 'Escape') { setActiveGrip(null); }
      });
    }
  }

  // ── 2-2 整批高程調整與基準換算 ──
  // 基準與半高：pipe 和圓形 duct 用 CL（centerOffset=0, halfH=r）；矩形 duct/tray/busway 用 BOD（centerOffset=h/2, halfH=h/2）
  function _elevBasis(o) {
    const startZ = typeof lineElevRange === 'function' ? lineElevRange(o).start : (o.elevation ?? 2400);
    if (o.type === 'pipe' || (o.type === 'duct' && o.shape === 'round')) {
      const r = (o.diamMm || (o.type === 'duct' ? 400 : 100)) / 2;
      return { basis: 'CL', refZ: startZ, bottom: startZ - r, top: startZ + r, halfH: r, height: r * 2, fromBottomOffset: r };
    }
    const h = o.h || (o.type === 'duct' ? 400 : o.type === 'busway' ? 150 : 100);
    return { basis: 'BOD', refZ: startZ, bottom: startZ, top: startZ + h, halfH: h / 2, height: h, fromBottomOffset: 0 };
  }

  function shiftLinesElevation(objs, deltaMm) {
    const targets = (objs || []).filter(o => isLine(o) && !(typeof isObjectLocked === 'function' && isObjectLocked(o)));
    if (!targets.length || !isFinite(deltaMm) || Math.abs(deltaMm) < 0.5) return 0;
    if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('shift-elev');
    const d = Math.round(deltaMm);
    targets.forEach(o => {
      const curBase = typeof lineElevRange === 'function' ? lineElevRange(o).start : (o.elevation ?? 2400);
      o.elevation = Math.max(0, curBase + d);
      if (Array.isArray(o.points)) {
        o.points.forEach(pt => {
          if (typeof pt.z === 'number') pt.z = Math.max(0, Math.round(pt.z + d));
        });
      }
    });
    syncHostedAccessories(targets.map(o => o.id), false);
    return targets.length;
  }

  function alignLinesElevationTo(targets, refObj, opts = {}) {
    if (!refObj || !isLine(refObj)) return 0;
    const list = (targets || []).filter(o => isLine(o) && String(o.id) !== String(refObj.id) && !(typeof isObjectLocked === 'function' && isObjectLocked(o)));
    if (!list.length) return 0;
    const mode = opts.mode || 'match'; // 'match' | 'above' | 'below'
    const gapMm = Number(opts.gapMm) || 0;
    const refB = _elevBasis(refObj);

    if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('align-elev');
    list.forEach(o => {
      const ob = _elevBasis(o);
      let newRefZ;
      if (mode === 'above') {
        // 目標底面 = ref 頂面 + gapMm；若是 CL 基準則再 + ob.fromBottomOffset (即半徑)
        newRefZ = refB.top + gapMm + ob.fromBottomOffset;
      } else if (mode === 'below') {
        // 目標頂面 = ref 底面 - gapMm；底面 = 頂面 - ob.height
        newRefZ = (refB.bottom - gapMm - ob.height) + ob.fromBottomOffset;
      } else {
        // match：同基準高程
        newRefZ = refB.refZ;
      }
      newRefZ = Math.max(0, Math.round(newRefZ));
      const curStart = typeof lineElevRange === 'function' ? lineElevRange(o).start : (o.elevation ?? 2400);
      const d = newRefZ - curStart;
      o.elevation = newRefZ;
      if (Array.isArray(o.points)) {
        o.points.forEach(pt => {
          if (typeof pt.z === 'number') pt.z = Math.max(0, Math.round(pt.z + d));
        });
      }
    });
    syncHostedAccessories(list.map(o => o.id), false);
    return list.length;
  }

  function selectSameElevation(refObj, allObjects, tolMm = 10) {
    if (!refObj || !isLine(refObj) || !Array.isArray(allObjects)) return [];
    const fl = String(refObj.floor ?? 0);
    const refZ = typeof lineElevRange === 'function' ? lineElevRange(refObj).start : (refObj.elevation ?? 2400);
    return allObjects
      .filter(o => o && o.type === refObj.type && String(o.floor ?? 0) === fl)
      .filter(o => {
        const z = typeof lineElevRange === 'function' ? lineElevRange(o).start : (o.elevation ?? 2400);
        return Math.abs(z - refZ) <= tolMm;
      })
      .map(o => o.id);
  }

  function startAlignPick(targetIds, mode, gapMm) {
    _alignPending = { targetIds: targetIds.slice(), mode: mode || 'match', gapMm: Number(gapMm) || 0 };
  }
  function getAlignPending() { return _alignPending; }
  function cancelAlignPick() { _alignPending = null; }

  // ── 2-4 視圖範圍與依高程著色（採用 :root 色票） ──
  function getViewState() { return _view; }
  function setViewState(patch) { Object.assign(_view, patch || {}); }

  function isInViewRange(o) {
    if (!_view.viewRangeEnabled || !isLine(o)) return true;
    const er = typeof lineElevRange === 'function' ? lineElevRange(o) : { min: o.elevation ?? 2400, max: o.elevation ?? 2400 };
    return er.max >= _view.viewRangeMinMm && er.min <= _view.viewRangeMaxMm;
  }

  // 使用 VS Code 2026 Dark 色票插值：#4fa3cb (低) → #86CF86 (中) → #e0b97f (高)
  function _lerpHex(c1, c2, t) {
    const p = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const a = p(c1), b = p(c2);
    const r = Math.round(a[0] + (b[0] - a[0]) * t);
    const g = Math.round(a[1] + (b[1] - a[1]) * t);
    const bl = Math.round(a[2] + (b[2] - a[2]) * t);
    return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
  }

  function elevColor(elevMm, minMm = 1500, maxMm = 4000) {
    const span = Math.max(100, maxMm - minMm);
    const t = Math.max(0, Math.min(1, (elevMm - minMm) / span));
    return t < 0.5 ? _lerpHex('#4fa3cb', '#86CF86', t * 2) : _lerpHex('#86CF86', '#e0b97f', (t - 0.5) * 2);
  }

  function getFloorElevBounds(objects) {
    let min = Infinity, max = -Infinity;
    (objects || []).forEach(o => {
      if (!isLine(o)) return;
      const er = typeof lineElevRange === 'function' ? lineElevRange(o) : { min: o.elevation ?? 2400, max: o.elevation ?? 2400 };
      min = Math.min(min, er.min);
      max = Math.max(max, er.max);
    });
    if (!isFinite(min)) return { min: 2000, max: 3500 };
    if (max - min < 200) return { min: Math.max(0, min - 200), max: max + 200 };
    return { min, max };
  }

  function drawElevColorLegend(ctx2d, W, H, minMm, maxMm) {
    if (!ctx2d || !_view.colorByElev) return;
    const x0 = W - 180, y0 = 14, bw = 166, bh = 42;
    ctx2d.save();
    ctx2d.fillStyle = 'rgba(25, 26, 27, 0.88)';
    ctx2d.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx2d.lineWidth = 1;
    ctx2d.fillRect(x0, y0, bw, bh);
    ctx2d.strokeRect(x0, y0, bw, bh);
    ctx2d.fillStyle = '#E6E6E6';
    ctx2d.font = 'bold 10.5px sans-serif';
    ctx2d.textAlign = 'left';
    ctx2d.fillText('依高程著色', x0 + 8, y0 + 13);
    const gx = x0 + 8, gy = y0 + 19, gw = bw - 16, gh = 7;
    const grad = ctx2d.createLinearGradient(gx, gy, gx + gw, gy);
    grad.addColorStop(0, '#4fa3cb');
    grad.addColorStop(0.5, '#86CF86');
    grad.addColorStop(1, '#e0b97f');
    ctx2d.fillStyle = grad;
    ctx2d.fillRect(gx, gy, gw, gh);
    ctx2d.fillStyle = '#BFBFBF';
    ctx2d.font = '10px sans-serif';
    ctx2d.fillText(`${(minMm / 1000).toFixed(2)} m`, gx, y0 + 37);
    ctx2d.textAlign = 'right';
    ctx2d.fillText(`${(maxMm / 1000).toFixed(2)} m`, gx + gw, y0 + 37);
    ctx2d.restore();
  }

  // ── Phase 3 (3-2)：管線／橋架／母線／風管交叉避讓（上翻／下翻） ──
  function _segIntersect2D(a, b, c, d) {
    const r = { x: b.x - a.x, y: b.y - a.y };
    const s = { x: d.x - c.x, y: d.y - c.y };
    const denom = r.x * s.y - r.y * s.x;
    if (Math.abs(denom) < 1e-6) return null;
    const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denom;
    const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denom;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { x: a.x + t * r.x, y: a.y + t * r.y, t, u };
  }

  function findCrossing(lineA, lineB) {
    if (!isLine(lineA) || !isLine(lineB) || String(lineA.id) === String(lineB.id)) return null;
    if (!Array.isArray(lineA.points) || !Array.isArray(lineB.points)) return null;
    for (let i = 0; i < lineA.points.length - 1; i++) {
      for (let j = 0; j < lineB.points.length - 1; j++) {
        const hit = _segIntersect2D(lineA.points[i], lineA.points[i + 1], lineB.points[j], lineB.points[j + 1]);
        if (hit) return { segA: i, segB: j, x: hit.x, y: hit.y, tA: hit.t, tB: hit.u };
      }
    }
    return null;
  }

  function applyCrossoverOffset(lineObj, refObj, opts = {}) {
    if (!isLine(lineObj) || !isLine(refObj)) return false;
    if (typeof isObjectLocked === 'function' && isObjectLocked(lineObj)) return false;
    const cross = findCrossing(lineObj, refObj);
    if (!cross) return false;

    const dir = opts.direction === 'down' ? 'down' : 'up';
    const defClr = typeof assume === 'function' ? assume('mepOffsetClearanceMm') : 200;
    const defSide = typeof assume === 'function' ? assume('mepOffsetSlopeRunMm') : 300;
    const clearanceMm = isFinite(opts.clearanceMm) ? Number(opts.clearanceMm) : defClr;
    const sideDistMm = isFinite(opts.sideDistMm) ? Number(opts.sideDistMm) : defSide;

    const segIdx = cross.segA;
    const p1 = lineObj.points[segIdx], p2 = lineObj.points[segIdx + 1];
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 120) return false;
    const ux = dx / segLen, uy = dy / segLen;
    const distFromStart = cross.tA * segLen;

    const selfB = _elevBasis(lineObj);
    const refB = _elevBasis(refObj);
    const refSegZ = typeof lineElevAt === 'function' ? lineElevAt(refObj, cross.segB, cross.tB) : refB.refZ;
    const refTop = refSegZ - refB.fromBottomOffset + refB.height;
    const refBot = refSegZ - refB.fromBottomOffset;
    const targetZ = dir === 'up'
      ? Math.round(refTop + clearanceMm + selfB.fromBottomOffset)
      : Math.max(50, Math.round(refBot - clearanceMm - selfB.height + selfB.fromBottomOffset));

    const spanHalf = Math.max(sideDistMm, 150);
    const d1 = Math.max(40, distFromStart - spanHalf);
    const d2 = Math.min(segLen - 40, distFromStart + spanHalf);
    if (d2 - d1 < 80) return false;

    if (typeof History !== 'undefined' && History.pushSnapshot) History.pushSnapshot('mep-crossover-offset');
    _ensureNodeZs(lineObj);
    const origZ = typeof p1.z === 'number' ? p1.z : (lineObj.elevation ?? 2400);

    // 在交叉點兩側各插入兩點（原高 → 避讓高 → 避讓高 → 原高），形成 ⊓ / ⊔ 避讓
    const ptA1 = { x: Math.round(p1.x + ux * d1), y: Math.round(p1.y + uy * d1), z: origZ };
    const ptA2 = { x: Math.round(p1.x + ux * d1), y: Math.round(p1.y + uy * d1), z: targetZ };
    const ptB1 = { x: Math.round(p1.x + ux * d2), y: Math.round(p1.y + uy * d2), z: targetZ };
    const ptB2 = { x: Math.round(p1.x + ux * d2), y: Math.round(p1.y + uy * d2), z: origZ };
    lineObj.points.splice(segIdx + 1, 0, ptA1, ptA2, ptB1, ptB2);

    syncHostedAccessories([lineObj.id], false);
    return true;
  }

  return {
    isLine,
    getPresets,
    setPresets,
    computeHostT,
    evalLineAtT,
    syncHostedAccessories,
    setNodeOrSegmentElev,
    stepActiveGripElev,
    getGripElev,
    setActiveGrip,
    getActiveGrip,
    renderGripPopover,
    shiftLinesElevation,
    alignLinesElevationTo,
    selectSameElevation,
    startAlignPick,
    getAlignPending,
    cancelAlignPick,
    getViewState,
    setViewState,
    isInViewRange,
    elevColor,
    getFloorElevBounds,
    drawElevColorLegend,
    findCrossing,
    applyCrossoverOffset,
  };
})();
window.ElevEdit = ElevEdit;
