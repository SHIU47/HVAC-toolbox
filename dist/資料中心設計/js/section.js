// ── 剖面（V1.2 Phase 5 重寫）──────────────────────────────────────────
// 資料：state.sections = [{ id, name, desc, p1, p2, viewDepthMm, flip, hostId }]
//       state.activeSectionId
// 看的方向 n：剖線方向 u 逆時針轉 90°（flip 時反向）。物件依「含旋轉的實際外框」
// 投影到剖線座標 (t 沿剖線, s 沿看的方向)：
//   s 範圍跨過 0             → 剖到（粗線、淡填色）
//   0 < s ≤ 看深             → 投影（細線，越遠越淡）
//   其餘                      → 不畫
// 管線逐段處理：穿過 s=0 畫圓形斷面；落在看深範圍內的部分投影成長條（任何角度都適用）。
// 垂直：樓層由下往上疊（roomH＋plenumH），物件底＝所屬樓層樓板＋elevation。
// 比例：預設 1:1（水平與垂直同比例），可切換垂直放大 ×2 / ×3（畫面上會標示）。

const Section = (() => {
  let canvas, ctx;
  let _items = [];         // 本次繪製的可互動項目（hover / 點選用）
  let _view = null;        // { k, ox, oy }：t,z(mm) → 螢幕 px
  let _ve = 1;             // 垂直放大倍率
  let _dims = true;        // 尺寸標註開關
  let _drag = null;
  let _needFit = true;
  let _measureActive = false; // 量測工具開關
  let _measures = [];         // 已完成的量測清單 [{ p1: { t, z }, p2: { t, z } }]
  let _measureDraft = null;   // 當前正在設定/拉線的量測草稿 { p1: { t, z }, p2: { t, z } }
  let _measureDragging = false; // 是否正在設定/拖曳第二點
  let _measureSnap = null;    // 目前吸附點 { t, z, label, snapped }

  const CTN_WALL_THICKNESS = 60; // 貨櫃壁厚與底板厚度 (mm)

  const SKIP = new Set(['dim', 'note', 'zone', 'pipe', 'cable_tray', 'busway', 'duct', 'door']);
  const HEADROOM_TYPES = new Set(['rack', 'netrack', 'crac', 'inrow', 'cdu', 'fanwall', 'sidecar', 'ups', 'pdu', 'battery']);
  const PIPE_COL = {
    chws: '#4FC1FF', chwr: '#F48771', cdws: '#4EC9B0', cdwr: '#D7BA7D',
    cable: '#C586C0', power: '#DCDCAA', gas: '#B5CEA8', other: '#BFBFBF',
  };
  const TRAY_COL = { power: '#f97316', elv: '#06b6d4', fiber: '#eab308' };
  const TRAY_NAME = { power: '強電Tray', elv: '弱電Tray', fiber: '光纖Tray' };
  const BUS_COL = { feed_a: '#eab308', feed_b: '#3b82f6', power: '#f97316' };
  const BUS_NAME = { feed_a: 'Busway A', feed_b: 'Busway B', power: 'Busway' };
  const DUCT_COL = { supply: '#38bdf8', return: '#818cf8', exhaust: '#f472b6', fresh: '#4ade80' };
  const DUCT_NAME = { supply: 'SA送風', return: 'RA回風', exhaust: 'EA排風', fresh: 'OA外氣' };
  const _mepColor = p => p.isDuct ? (DUCT_COL[p.o.ductSystem] || '#38bdf8') : p.isBus ? (BUS_COL[p.o.busSystem] || '#eab308') : p.isTray ? (TRAY_COL[p.o.traySystem] || '#f97316') : (PIPE_COL[p.o.pipeType] || PIPE_COL.other);
  const PIPE_NAME = { chws: 'CHWS', chwr: 'CHWR', cdws: 'CDWS', cdwr: 'CDWR', cable: '橋架', power: '電力', gas: '氣體', other: '管' };
  const C = { bg: '#121314', fg: '#D4D4D4', muted: '#8C8C8C', line: '#5A5B5C', slab: '#3C3D3E', cut: '#F48771', warn: '#E0B97F', err: '#EF8773', ok: '#86CF86' };

  // ── 小工具 ─────────────────────────────────────────
  const _esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const _scene = () => (typeof App !== 'undefined' && App.getScene) ? App.getScene() : null;
  const _colorOf = t => (typeof Symbols !== 'undefined' && Symbols.has(t)) ? Symbols.colorOf(t) : '#8C8C8C';
  function _alpha(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function _uid() { return 's-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  function _sections() { if (!Array.isArray(state.sections)) state.sections = []; return state.sections; }
  function getActive() {
    const list = _sections();
    return list.find(s => s.id === state.activeSectionId) || list[0] || null;
  }

  function _sortedFloors() {
    const floors = (state.floors && state.floors.length) ? state.floors : [{ id: 0, name: '1F', roomHeightMm: 3000, plenumHeightMm: 2400 }];
    return [...floors].sort((a, b) => a.id - b.id);
  }
  function _floorLayout() {
    let acc = 0;
    return _sortedFloors().map(f => {
      const roomH = f.roomHeightMm ?? 3000, plenumH = f.plenumHeightMm ?? 2400;
      const bottom = acc; acc += roomH + plenumH;
      return { floor: f, bottom, roomH, plenumH, top: acc };
    });
  }

  // 剖線座標系
  function _frame(sec) {
    const dx = sec.p2.x - sec.p1.x, dy = sec.p2.y - sec.p1.y;
    const L = Math.hypot(dx, dy) || 1;
    const u = { x: dx / L, y: dy / L };
    const f = sec.flip ? -1 : 1;
    const n = { x: -u.y * f, y: u.x * f };
    const proj = p => ({ t: (p.x - sec.p1.x) * u.x + (p.y - sec.p1.y) * u.y, s: (p.x - sec.p1.x) * n.x + (p.y - sec.p1.y) * n.y });
    return { L, u, n, proj };
  }
  function _corners(o) {
    const r = (o.rot || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const hw = (o.w || 0) / 2, hd = (o.d || 0) / 2;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => ({ x: o.x + x * c - y * s, y: o.y + x * s + y * c }));
  }
  function _findContainerOf(o) {
    if (!o || o.type.startsWith('container') || o.type === 'pillar' || o.type === 'wall' || o.type === 'room') return null;
    const list = state.objects || [];
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.type !== 'container20' && c.type !== 'container40') continue;
      if (c.floor !== o.floor && o.floor != null && c.floor != null) continue;
      const dx = o.x - c.x, dy = o.y - c.y;
      const rad = -(c.rot || 0) * Math.PI / 180;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      const halfW = (c.w || 6100) / 2;
      const halfD = (c.d || 2440) / 2;
      if (Math.abs(lx) <= halfW && Math.abs(ly) <= halfD) {
        return c;
      }
    }
    return null;
  }

  function _heightOf(o, fl) {
    if (o.type === 'pillar') return fl.roomH + fl.plenumH;
    if (o.type === 'wall') return o.h || fl.roomH;
    if (o.type === 'hot_contain') {
      if (o.h) return o.h;
      const ctn = _findContainerOf(o);
      if (ctn) return Math.max(1000, (ctn.h || 2590) - 120);
      return fl.roomH;
    }
    const def = (typeof getObjDef === 'function') ? getObjDef(o.type) : null;
    return o.h || def?.defaultH || 2000;
  }

  function _baseZ(o, fl) {
    const ctn = _findContainerOf(o);
    const ctnBase = ctn ? ((ctn.elevation || 0) + CTN_WALL_THICKNESS) : 0;
    if (o.type === 'busduct' && !o.elevation) {
      if (ctn) return fl.bottom + ctnBase + Math.max(1000, (ctn.h || 2590) - 120) - 200;
      return fl.bottom + fl.roomH - 300; // 未設高度的走線架：天花板下
    }
    return fl.bottom + ctnBase + (o.elevation || 0);
  }

  // ── 剖面清單操作（都會進 Undo）────────────────────────
  function _nextLetter() {
    const used = new Set(_sections().map(s => (s.name || '').split('-')[0]));
    for (let i = 0; i < 26; i++) { const L = String.fromCharCode(65 + i); if (!used.has(L)) return L; }
    return 'S' + (_sections().length + 1);
  }
  function _changed(label) {
    if (typeof History !== 'undefined') History.pushSnapshot(label);
  }
  function _after(fit = true) {
    if (fit) _needFit = true;
    buildPanel();
    render();
    if (typeof App !== 'undefined' && App.redraw) App.redraw();
  }

  function addFromLine(p1, p2, extra = {}) {
    _changed('section-add');
    const L = _nextLetter();
    const sec = { id: _uid(), name: `${L}-${L}`, desc: '', p1: { ...p1 }, p2: { ...p2 }, viewDepthMm: 3000, flip: false, ...extra };
    _sections().push(sec);
    state.activeSectionId = sec.id;
    _after();
    return sec;
  }

  // 依物件（貨櫃、房間或任一設備）建立長向＋短向兩條剖面，都通過中心
  function createForObject(id) {
    const o = findObject(id);
    if (!o) { Toast.show('請先在平面圖選取一個貨櫃或設備', 'info'); return; }
    const r = (o.rot || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const ext = 800; // 剖線兩端各多延伸 0.8 m，才看得到外殼與周邊
    const ax = (len, ux, uy) => ({ p1: { x: o.x - ux * (len / 2 + ext), y: o.y - uy * (len / 2 + ext) }, p2: { x: o.x + ux * (len / 2 + ext), y: o.y + uy * (len / 2 + ext) } });
    const name = o.label || getObjDef(o.type)?.label || o.type;
    _changed('section-add-host');
    const mk = (line, desc, depth) => {
      const L = _nextLetter();
      const sec = { id: _uid(), name: `${L}-${L}`, desc, ...line, viewDepthMm: depth, flip: false, hostId: o.id };
      _sections().push(sec);
      return sec;
    };
    const a = mk(ax(o.w, c, s), `${name} 長向`, Math.round((o.d || 0) / 2 + 300));
    mk(ax(o.d, -s, c), `${name} 短向`, Math.round((o.w || 0) / 2 + 300));
    state.activeSectionId = a.id;
    _after();
    Toast.show(`已建立「${name}」的長向、短向剖面`, 'success');
  }

  // 快速剖面：通過選取物件中心（沒選就用場地中心），貫穿整個場地
  function createAxis(axis) {
    const sc = _scene();
    const sel = (typeof getPrimarySelected === 'function') ? findObject(getPrimarySelected()) : null;
    const cx = sel ? sel.x : (sc?.lengthMm || 30000) / 2, cy = sel ? sel.y : (sc?.widthMm || 20000) / 2;
    const Lx = sc?.lengthMm || 30000, Ly = sc?.widthMm || 20000;
    if (axis === 'x') addFromLine({ x: 0, y: cy }, { x: Lx, y: cy }, { desc: '橫向' });
    else addFromLine({ x: cx, y: 0 }, { x: cx, y: Ly }, { desc: '縱向', flip: true });
  }

  function setActive(id) { state.activeSectionId = id; _after(); }

  async function rename(id) {
    const sec = _sections().find(s => s.id === id);
    if (!sec) return;
    const r = await Dialog.form({ title: '剖面名稱', fields: [
      { key: 'name', label: '代號（例如 A-A）', value: sec.name, required: true },
      { key: 'desc', label: '說明', value: sec.desc || '' },
    ] });
    if (!r) return;
    _changed('section-rename');
    sec.name = r.name; sec.desc = r.desc;
    _after(false);
  }

  async function remove(id) {
    const sec = _sections().find(s => s.id === id);
    if (!sec) return;
    const ok = await Dialog.confirm({ title: `刪除剖面 ${sec.name}`, message: '可用 Ctrl+Z 復原。', okText: '刪除', danger: true });
    if (!ok) return;
    _changed('section-remove');
    state.sections = _sections().filter(s => s.id !== id);
    if (state.activeSectionId === id) state.activeSectionId = state.sections[0]?.id || null;
    _after();
  }

  function nudge(deltaMm) {
    const sec = getActive(); if (!sec) return;
    const { n } = _frame(sec);
    _changed('section-move');
    // 平移方向固定用「未翻轉」的法線，按鈕方向才不會因翻轉而相反
    const f = sec.flip ? -1 : 1;
    ['p1', 'p2'].forEach(k => { sec[k] = { x: sec[k].x + n.x * f * deltaMm, y: sec[k].y + n.y * f * deltaMm }; });
    _after(false);
  }
  function setViewDepth(v) {
    const sec = getActive(); if (!sec) return;
    const mm = Math.max(0, Math.round(+v || 0));
    _changed('section-depth');
    sec.viewDepthMm = mm;
    _after(false);
  }
  function flip() {
    const sec = getActive(); if (!sec) return;
    _changed('section-flip');
    sec.flip = !sec.flip;
    _after(false);
  }
  function setVE(v) { _ve = v; _needFit = true; buildPanel(); render(); }
  function toggleDims() { _dims = !_dims; buildPanel(); render(); }
  function fit() { _needFit = true; render(); }
  function _zoomAt(f, mx, my) {
    if (!_view) return;
    _view.ox = mx - (mx - _view.ox) * f;
    _view.oy = my - (my - _view.oy) * f;
    _view.k *= f;
    render();
  }
  function zoomIn() { if (canvas) _zoomAt(1.25, canvas.clientWidth / 2, canvas.clientHeight / 2); }
  function zoomOut() { if (canvas) _zoomAt(0.8, canvas.clientWidth / 2, canvas.clientHeight / 2); }

  function _screenToWorld(sx, sy) {
    if (!_view) return { t: 0, z: 0 };
    return {
      t: (sx - _view.ox) / _view.k,
      z: (_view.oy - sy) / (_view.k * _ve)
    };
  }

  function _worldToScreen(t, z) {
    if (!_view) return { x: 0, y: 0 };
    return {
      x: _view.ox + t * _view.k,
      y: _view.oy - z * _view.k * _ve
    };
  }

  function _getSnapPoint(sx, sy, shiftKey, anchor = null) {
    const raw = _screenToWorld(sx, sy);
    let best = { t: raw.t, z: raw.z, snapped: false, label: '' };
    let minD = 14; // 螢幕 14px 內吸附

    const checkPt = (t, z, label) => {
      const sp = _worldToScreen(t, z);
      const d = Math.hypot(sx - sp.x, sy - sp.y);
      if (d < minD) {
        minD = d;
        best = { t, z, snapped: true, label };
      }
    };

    const checkHLine = (t0, t1, z, label) => {
      const minT = Math.min(t0, t1), maxT = Math.max(t0, t1);
      const syLine = _worldToScreen(raw.t, z).y;
      const dY = Math.abs(sy - syLine);
      if (dY < minD) {
        const clampedT = Math.max(minT, Math.min(maxT, raw.t));
        const sp = _worldToScreen(clampedT, z);
        const dist = Math.hypot(sx - sp.x, sy - sp.y);
        if (dist < minD) {
          minD = dist;
          best = { t: clampedT, z, snapped: true, label };
        }
      }
    };

    const checkVLine = (t, z0, z1, label) => {
      const minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
      const sxLine = _worldToScreen(t, raw.z).x;
      const dX = Math.abs(sx - sxLine);
      if (dX < minD) {
        const clampedZ = Math.max(minZ, Math.min(maxZ, raw.z));
        const sp = _worldToScreen(t, clampedZ);
        const dist = Math.hypot(sx - sp.x, sy - sp.y);
        if (dist < minD) {
          minD = dist;
          best = { t, z: clampedZ, snapped: true, label };
        }
      }
    };

    // 1. 樓層水平標高（FL、天花板、夾層）
    _floorLayout().forEach(fl => {
      [
        { z: fl.bottom, label: `${fl.floor.name} FL` },
        { z: fl.bottom + fl.roomH, label: `${fl.floor.name} 天花板` },
        { z: fl.top, label: `${fl.floor.name} 夾層頂` }
      ].forEach(lvl => {
        const syLevel = _worldToScreen(raw.t, lvl.z).y;
        const d = Math.abs(sy - syLevel);
        if (d < minD) {
          minD = d;
          best = { t: raw.t, z: lvl.z, snapped: true, label: lvl.label };
        }
      });
    });

    // 2. 設備與管線特徵點與表面
    const sec = getActive();
    if (sec) {
      const data = _collect(sec);
      const items = (data.cut || []).concat(data.beyond || []);
      items.forEach(it => {
        const name = it.o.label || (typeof getObjDef === 'function' ? getObjDef(it.o.type)?.label : '') || it.o.type;
        // 外框特徵點
        checkPt(it.t0, it.z0, `${name} 底左`);
        checkPt(it.t1, it.z0, `${name} 底右`);
        checkPt(it.t0, it.z1, `${name} 頂左`);
        checkPt(it.t1, it.z1, `${name} 頂右`);
        checkPt((it.t0 + it.t1) / 2, it.z1, `${name} 頂中`);
        checkPt((it.t0 + it.t1) / 2, it.z0, `${name} 底中`);

        // 外框表面線
        checkHLine(it.t0, it.t1, it.z1, `${name} 頂面`);
        checkHLine(it.t0, it.t1, it.z0, `${name} 底面`);
        checkVLine(it.t0, it.z0, it.z1, `${name} 左側`);
        checkVLine(it.t1, it.z0, it.z1, `${name} 右側`);

        // 貨櫃內部特徵點與內部 4 面線段（內底、內頂、內壁）
        if (it.o.type.startsWith('container')) {
          const wInner = CTN_WALL_THICKNESS;
          const it0 = it.t0 + wInner, it1 = it.t1 - wInner;
          const iz0 = it.z0 + wInner, iz1 = it.z1 - wInner;
          if (it1 > it0 && iz1 > iz0) {
            checkPt(it0, iz0, `${name} 內底左`);
            checkPt(it1, iz0, `${name} 內底右`);
            checkPt(it0, iz1, `${name} 內頂左`);
            checkPt(it1, iz1, `${name} 內頂右`);
            checkPt((it0 + it1) / 2, iz1, `${name} 內頂中`);
            checkPt((it0 + it1) / 2, iz0, `${name} 內底中`);
            checkPt(it0, (iz0 + iz1) / 2, `${name} 內左壁中`);
            checkPt(it1, (iz0 + iz1) / 2, `${name} 內右壁中`);

            checkHLine(it0, it1, iz1, `${name} 內頂面`);
            checkHLine(it0, it1, iz0, `${name} 內底面`);
            checkVLine(it0, iz0, iz1, `${name} 內左壁`);
            checkVLine(it1, iz0, iz1, `${name} 內右壁`);
          }
        }
      });

      (data.pipesCut || []).forEach(p => {
        const name = p.o.label || PIPE_NAME[p.o.pipeType] || '管';
        checkPt(p.t, p.zc, `${name} 中心`);
        checkPt(p.t, p.zc - p.r, `${name} BOP`);
        checkPt(p.t, p.zc + p.r, `${name} 頂`);
      });
      (data.pipesBeyond || []).forEach(p => {
        const name = p.o.label || PIPE_NAME[p.o.pipeType] || '管';
        checkPt(p.t0, p.zc, `${name} 端點`);
        checkPt(p.t1, p.zc, `${name} 端點`);
        checkPt((p.t0 + p.t1) / 2, p.zc - p.r, `${name} BOP`);
        checkPt((p.t0 + p.t1) / 2, p.zc + p.r, `${name} 頂`);
        checkHLine(p.t0, p.t1, p.zc, `${name} 中心線`);
        checkHLine(p.t0, p.t1, p.zc - p.r, `${name} BOP底面`);
        checkHLine(p.t0, p.t1, p.zc + p.r, `${name} 頂面`);
      });
    }

    // 3. 正交吸附與垂足對齊
    if (anchor) {
      if (shiftKey) {
        const dt = Math.abs(best.t - anchor.t);
        const dz = Math.abs(best.z - anchor.z);
        if (dt >= dz) {
          best.z = anchor.z;
          best.label = (best.label ? best.label + ' ' : '') + '(正交水平)';
        } else {
          best.t = anchor.t;
          best.label = (best.label ? best.label + ' ' : '') + '(正交垂直)';
        }
      } else {
        // 智慧垂直/水平垂足捕捉（靠近垂直線時自動正交垂直）
        const sAnchor = _worldToScreen(anchor.t, anchor.z);
        const dXScreen = Math.abs(sx - sAnchor.x);
        const dYScreen = Math.abs(sy - sAnchor.y);
        if (dXScreen < 12 && Math.abs(best.z - anchor.z) > 50) {
          best.t = anchor.t;
          best.snapped = true;
          best.label = (best.label ? best.label + ' ' : '') + '(正交垂直)';
        } else if (dYScreen < 12 && Math.abs(best.t - anchor.t) > 50) {
          best.z = anchor.z;
          best.snapped = true;
          best.label = (best.label ? best.label + ' ' : '') + '(正交水平)';
        }
      }
    }

    return best;
  }

  function toggleMeasure(force) {
    _measureActive = (force !== undefined) ? !!force : !_measureActive;
    if (!_measureActive) {
      _measureDraft = null;
      _measureDragging = false;
      _measureSnap = null;
    }
    const btn = document.getElementById('sec-btn-measure');
    if (btn) btn.classList.toggle('active', _measureActive);
    if (canvas) canvas.style.cursor = _measureActive ? 'crosshair' : 'default';
    _updateStatusbar();
    render();
  }

  function clearAllMeasures() {
    _measures = [];
    _measureDraft = null;
    _measureDragging = false;
    _measureSnap = null;
    render();
  }

  function undoLastMeasure() {
    if (_measureDraft) {
      _measureDraft = null;
      _measureDragging = false;
    } else if (_measures.length > 0) {
      _measures.pop();
    }
    render();
  }

  function clearMeasure() {
    clearAllMeasures();
  }

  function _updateStatusbar() {
    const sb = document.getElementById('sec-statusbar');
    if (!sb) return;
    const count = _measures.length;
    sb.textContent = _measureActive
      ? `量測模式：已標註 ${count} 處 · 點選起點與終點標註 · Shift 正交 · ESC 復原/離開 · M 退出`
      : '左鍵拖曳平移 · 滾輪縮放 · 雙擊最適大小 · 量測（M）· 點設備可在平面圖選取';
  }

  // ── 初始化 ─────────────────────────────────────────
  function init() {
    canvas = document.getElementById('c_sec');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    _bind();
    _syncHiddenCurrentFloorInputs();
    _needFit = true;
    buildPanel();
    render();
  }

  function _bind() {
    if (canvas._secBound) return;
    canvas._secBound = true;
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0) {
        if (e.button === 1 || e.button === 2) {
          _drag = { x: e.clientX, y: e.clientY, moved: false };
          try { canvas.setPointerCapture(e.pointerId); } catch {}
        }
        return;
      }
      if (_measureActive) {
        const r = canvas.getBoundingClientRect();
        const sx = e.clientX - r.left, sy = e.clientY - r.top;
        const pt = _getSnapPoint(sx, sy, e.shiftKey, _measureDragging ? _measureDraft?.p1 : null);
        if (!_measureDraft || !_measureDragging) {
          _measureDraft = { p1: { t: pt.t, z: pt.z }, p2: { t: pt.t, z: pt.z } };
          _measureDragging = true;
        } else {
          _measureDraft.p2 = { t: pt.t, z: pt.z };
          const dt = Math.abs(_measureDraft.p2.t - _measureDraft.p1.t);
          const dz = Math.abs(_measureDraft.p2.z - _measureDraft.p1.z);
          if (Math.hypot(dt, dz) > 2) {
            _measures.push({
              id: 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
              p1: { ..._measureDraft.p1 },
              p2: { ..._measureDraft.p2 }
            });
          }
          _measureDraft = null;
          _measureDragging = false;
        }
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        _updateStatusbar();
        render();
        return;
      }
      _drag = { x: e.clientX, y: e.clientY, moved: false };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    });
    canvas.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (_measureActive) {
        const anchor = (_measureDragging && _measureDraft) ? _measureDraft.p1 : null;
        const pt = _getSnapPoint(sx, sy, e.shiftKey, anchor);
        _measureSnap = pt.snapped ? pt : null;
        if (_measureDragging && _measureDraft) {
          _measureDraft.p2 = { t: pt.t, z: pt.z };
        }
        render();
        return;
      }
      if (_drag && _view) {
        const dx = e.clientX - _drag.x, dy = e.clientY - _drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) _drag.moved = true;
        _view.ox += dx; _view.oy += dy;
        _drag.x = e.clientX; _drag.y = e.clientY;
        canvas.style.cursor = 'grabbing';
        render();
        return;
      }
      _hover(sx, sy, e.clientX, e.clientY);
    });
    canvas.addEventListener('pointerup', e => {
      if (_measureActive) {
        if (_measureDragging && _measureDraft) {
          const s1 = _worldToScreen(_measureDraft.p1.t, _measureDraft.p1.z);
          const r = canvas.getBoundingClientRect();
          const sx = e.clientX - r.left, sy = e.clientY - r.top;
          if (Math.hypot(sx - s1.x, sy - s1.y) > 8) {
            const dt = Math.abs(_measureDraft.p2.t - _measureDraft.p1.t);
            const dz = Math.abs(_measureDraft.p2.z - _measureDraft.p1.z);
            if (Math.hypot(dt, dz) > 2) {
              _measures.push({
                id: 'm-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
                p1: { ..._measureDraft.p1 },
                p2: { ..._measureDraft.p2 }
              });
            }
            _measureDraft = null;
            _measureDragging = false;
            _updateStatusbar();
            render();
          }
        }
        return;
      }
      const r = canvas.getBoundingClientRect();
      if (_drag && !_drag.moved) _click(e.clientX - r.left, e.clientY - r.top);
      _drag = null;
      canvas.style.cursor = _measureActive ? 'crosshair' : 'default';
    });
    canvas.addEventListener('contextmenu', e => {
      if (_measureActive) {
        e.preventDefault();
        if (_measureDraft) {
          _measureDraft = null;
          _measureDragging = false;
        } else if (_measures.length > 0) {
          _measures.pop();
        } else {
          toggleMeasure(false);
        }
        _updateStatusbar();
        render();
      }
    });
    canvas.addEventListener('pointerleave', () => {
      document.getElementById('sec-hover-card')?.classList.add('hidden');
      if (_measureActive && !_measureDragging) {
        _measureSnap = null;
        render();
      }
    });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      _zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    canvas.addEventListener('dblclick', fit);
    window.addEventListener('resize', () => { if (!document.getElementById('view-t2')?.classList.contains('hidden')) render(); });

    window.addEventListener('keydown', e => {
      if (document.getElementById('view-t2')?.classList.contains('hidden')) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleMeasure();
      } else if (e.key === 'Escape') {
        if (_measureActive) {
          e.preventDefault();
          if (_measureDraft) {
            _measureDraft = null;
            _measureDragging = false;
          } else if (_measures.length > 0) {
            _measures.pop();
          } else {
            toggleMeasure(false);
          }
          _updateStatusbar();
          render();
        }
      }
    });
  }

  // ── 計算剖面內容 ────────────────────────────────────
  function _collect(sec) {
    const fr = _frame(sec);
    const depth = Math.max(0, sec.viewDepthMm ?? 3000);
    const floors = _floorLayout();
    const floorOf = o => floors.find(f => String(f.floor.id) === String(o.floor)) || floors[0];
    const out = { cut: [], beyond: [], pipesCut: [], pipesBeyond: [], rooms: [], fr, depth, floors };

    state.objects.forEach(o => {
      if (SKIP.has(o.type)) return;
      const ps = _corners(o).map(fr.proj);
      const tmin = Math.min(...ps.map(p => p.t)), tmax = Math.max(...ps.map(p => p.t));
      const smin = Math.min(...ps.map(p => p.s)), smax = Math.max(...ps.map(p => p.s));
      if (tmax < 0 || tmin > fr.L) return;
      let kind;
      if (smin <= 0 && smax >= 0) kind = 'cut';
      else if (smin > 0 && smin <= depth) kind = 'beyond';
      else return;
      const t0 = Math.max(0, tmin), t1 = Math.min(fr.L, tmax);
      // floor 為 null（柱、房間）：每一層都畫
      const fls = o.floor == null ? floors : [floorOf(o)];
      fls.forEach(fl => {
        if (o.type === 'room') { if (kind === 'cut') out.rooms.push({ o, t0, t1, fl, cutL: tmin >= 0, cutR: tmax <= fr.L }); return; }
        const z0 = _baseZ(o, fl), z1 = z0 + _heightOf(o, fl);
        const it = { o, t0, t1, z0, z1, fl, depth: Math.max(0, smin) };
        (kind === 'cut' ? out.cut : out.beyond).push(it);
      });
    });

    state.objects.forEach(o => {
      if ((o.type !== 'pipe' && o.type !== 'cable_tray' && o.type !== 'busway' && o.type !== 'duct') || !Array.isArray(o.points) || o.points.length < 2) return;
      const fl = floorOf(o);
      const isTray = o.type === 'cable_tray';
      const isBus = o.type === 'busway';
      const isDuct = o.type === 'duct';
      const isRoundDuct = isDuct && o.shape === 'round';
      const r = isDuct ? (isRoundDuct ? (o.diamMm || 400) / 2 : (o.h || 400) / 2) : isBus ? (o.h || 150) / 2 : isTray ? (o.h || 100) / 2 : (o.diamMm || 100) / 2;
      const halfW = isDuct ? (isRoundDuct ? r : (o.widthMm || 800) / 2) : isBus ? (o.widthMm || 200) / 2 : isTray ? (o.widthMm || 600) / 2 : r;
      const defElev = isDuct
        ? (typeof assume === 'function' ? assume('ductElevMm') : 2700)
        : isBus
          ? (typeof assume === 'function' ? assume('buswayElevMm') : 2800)
          : isTray ? (typeof assume === 'function' ? assume('trayElevMm') : 2600) : 0;
      const elev = o.elevation != null ? o.elevation : defElev;
      const isCenterElev = !isTray && !isBus && (!isDuct || isRoundDuct);
      const baseZc = fl.bottom + (isCenterElev ? Math.max(elev, r) : (elev + r));
      const defaultElev = o.elevation == null;
      for (let i = 0; i < o.points.length - 1; i++) {
        const ptA = o.points[i], ptB = o.points[i + 1];
        const zA = typeof ptA.z === 'number' ? (fl.bottom + ptA.z + (isCenterElev ? 0 : r)) : baseZc;
        const zB = typeof ptB.z === 'number' ? (fl.bottom + ptB.z + (isCenterElev ? 0 : r)) : baseZc;
        const a = fr.proj(ptA), b = fr.proj(ptB);
        // 穿越剖線 → 斷面
        if ((a.s <= 0 && b.s >= 0) || (a.s >= 0 && b.s <= 0)) {
          if (a.s !== b.s) {
            const k = a.s / (a.s - b.s);
            const t = a.t + (b.t - a.t) * k;
            const zc = zA + (zB - zA) * k;
            if (t >= 0 && t <= fr.L) out.pipesCut.push({ o, t, zc, r, halfW, isTray, isBus, isDuct, isRoundDuct, fl, defaultElev, segIdx: i });
          }
        }
        // 看深範圍內的部分 → 投影長條（參數裁切到 0 ≤ s ≤ depth）
        let u0 = 0, u1 = 1;
        const ds = b.s - a.s;
        const clip = (p, q) => { // p*u ≤ q
          if (Math.abs(p) < 1e-9) return q >= 0;
          const v = q / p;
          if (p < 0) { if (v > u1) return false; if (v > u0) u0 = v; }
          else { if (v < u0) return false; if (v < u1) u1 = v; }
          return true;
        };
        if (!clip(-ds, a.s) || !clip(ds, depth - a.s)) continue; // s ≥ 0、s ≤ depth
        if (u1 - u0 < 1e-6) continue;
        let ta = a.t + (b.t - a.t) * u0, tb = a.t + (b.t - a.t) * u1;
        const sMid = a.s + ds * (u0 + u1) / 2;
        const lo = Math.max(0, Math.min(ta, tb)), hi = Math.min(fr.L, Math.max(ta, tb));
        if (hi - lo < 1) continue; // 垂直於剖面的管段：投影只剩一點，由斷面表示
        const zc = (zA + zB) / 2;
        out.pipesBeyond.push({ o, t0: lo, t1: hi, zc, r, halfW, isTray, isBus, isDuct, isRoundDuct, fl, depth: Math.max(0, sMid), defaultElev, segIdx: i });
      }
    });
    out.beyond.sort((p, q) => q.depth - p.depth);
    out.pipesBeyond.sort((p, q) => q.depth - p.depth);
    return out;
  }

  // ── 繪製 ───────────────────────────────────────────
  function render() {
    if (!canvas || !ctx) return;
    if (typeof syncPipeRefs === 'function') syncPipeRefs();
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sec = getActive();
    const empty = document.getElementById('sec-empty');
    if (empty) empty.classList.toggle('hidden', !!sec);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    _items = [];
    if (!sec) { _status(null); return; }
    if (_needFit || !_view) { _view = _fitView(sec, W, H); _needFit = false; }
    const data = _collect(sec);
    _draw(ctx, W, H, sec, data, _view, false);
    _status(sec, data);
  }

  function _fitView(sec, W, H, pad = { l: 96, r: 40, t: 56, b: 70 }) {
    const L = _frame(sec).L;
    const floors = _floorLayout();
    const totalH = floors.length ? floors[floors.length - 1].top : 5400;
    const k = Math.min((W - pad.l - pad.r) / L, (H - pad.t - pad.b) / (totalH * _ve));
    const ox = pad.l + ((W - pad.l - pad.r) - L * k) / 2;
    const oy = H - pad.b - ((H - pad.t - pad.b) - totalH * k * _ve) / 2;
    return { k, ox, oy };
  }

  function _draw(c, W, H, sec, data, v, forExport) {
    const X = t => v.ox + t * v.k;
    const Y = z => v.oy - z * v.k * _ve;
    const { fr, floors } = data;
    const font = (sz, w = 400) => `${w} ${sz}px "Segoe UI", "Microsoft JhengHei UI", sans-serif`;
    const halo = (txt, x, y, sz, col, w = 400) => {
      c.font = font(sz, w); c.lineWidth = 3; c.strokeStyle = C.bg; c.strokeText(txt, x, y); c.fillStyle = col; c.fillText(txt, x, y);
    };

    // 1. 樓層：樓板（剖到＝斜線填充）、天花板虛線、夾層淡色
    floors.forEach(fl => {
      const x0 = X(0), x1 = X(fr.L);
      const yFloor = Y(fl.bottom), yCeil = Y(fl.bottom + fl.roomH), yTop = Y(fl.top);
      c.fillStyle = 'rgba(255,255,255,0.025)';
      c.fillRect(x0, yTop, x1 - x0, yCeil - yTop); // 夾層
      c.strokeStyle = _alpha('#8C8C8C', 0.6); c.lineWidth = 1; c.setLineDash([6, 4]);
      c.beginPath(); c.moveTo(x0, yCeil); c.lineTo(x1, yCeil); c.stroke(); c.setLineDash([]);
      const slabPx = Math.max(4, 200 * v.k * _ve);
      [[yFloor, yFloor + slabPx], [yTop - slabPx, yTop]].forEach(([ya, yb], i) => {
        if (i === 1 && fl !== floors[floors.length - 1]) return; // 中間樓板只畫一次（下一層的地板）
        c.save();
        c.beginPath(); c.rect(x0, ya, x1 - x0, yb - ya); c.fillStyle = '#2A2B2C'; c.fill(); c.clip();
        c.strokeStyle = '#4A4B4C'; c.lineWidth = 1;
        for (let x = x0 - (yb - ya); x < x1; x += 7) { c.beginPath(); c.moveTo(x, yb); c.lineTo(x + (yb - ya), ya); c.stroke(); }
        c.restore();
        c.strokeStyle = '#6A6B6C'; c.strokeRect(x0, ya, x1 - x0, yb - ya);
      });
      // 樓層名稱與標高（左側）
      c.textAlign = 'right'; c.textBaseline = 'middle';
      halo(fl.floor.name, x0 - 12, (yFloor + yCeil) / 2, 13, C.fg, 600);
      [[fl.bottom, 'FL'], [fl.bottom + fl.roomH, '天花板']].forEach(([z, n]) => {
        const y = Y(z);
        c.fillStyle = C.muted;
        c.beginPath(); c.moveTo(x0 - 4, y); c.lineTo(x0 - 10, y - 4); c.lineTo(x0 - 10, y + 4); c.closePath(); c.fill();
        halo(`${n} ${z >= 0 ? '+' : ''}${(z / 1000).toFixed(2)}`, x0 - 13, y, 11, C.muted);
      });
    });

    // 2. 房間牆線（剖到房間邊界的位置畫垂直線）
    data.rooms.forEach(rm => {
      c.strokeStyle = _alpha('#9D9D9D', 0.7); c.lineWidth = 1.5;
      [[rm.cutL, rm.t0], [rm.cutR, rm.t1]].forEach(([ok, t]) => {
        if (!ok) return;
        c.beginPath(); c.moveTo(X(t), Y(rm.fl.bottom)); c.lineTo(X(t), Y(rm.fl.bottom + rm.fl.roomH)); c.stroke();
      });
      if (rm.o.name || rm.o.label) {
        c.textAlign = 'left'; c.textBaseline = 'top';
        halo(rm.o.name || rm.o.label, X(rm.t0) + 6, Y(rm.fl.bottom + rm.fl.roomH) + 4, 11, C.muted);
      }
    });

    const depthMax = Math.max(1, data.depth);
    const boxes = []; // 剖到物件的螢幕框（投影物件標籤避開用）

    // 3. 投影（看深範圍內，遠→近）
    data.beyond.forEach(it => {
      const a = 0.65 - 0.4 * Math.min(1, it.depth / depthMax);
      const col = _colorOf(it.o.type);
      const x = X(it.t0), w = X(it.t1) - x, y = Y(it.z1), h = Y(it.z0) - y;
      if (it.o.type.startsWith('container')) { _container(c, x, y, w, h, col, a, v); }
      else {
        c.fillStyle = _alpha(col, 0.04); c.fillRect(x, y, w, h);
        c.strokeStyle = _alpha(col, a); c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      }
      _items.push({ kind: 'beyond', it, x, y, w, h });
    });
    data.pipesBeyond.forEach(p => {
      const a = 0.75 - 0.4 * Math.min(1, p.depth / depthMax);
      const col = _mepColor(p);
      const x = X(p.t0), w = X(p.t1) - x;
      const th = Math.max(2, p.r * 2 * v.k * _ve), y = Y(p.zc) - th / 2;
      c.fillStyle = _alpha(p.isBus ? '#94a3b8' : col, a * 0.55); c.fillRect(x, y, w, th);
      c.strokeStyle = _alpha(col, a); c.lineWidth = 1; c.strokeRect(x, y, w, th);
      if (p.isBus) {
        c.fillStyle = _alpha(col, a);
        c.fillRect(x, y, w, Math.max(1.5, th * 0.25));
      }
      _items.push({ kind: 'pipe', p, x, y, w, h: th });
    });

    // 4. 剖到的物件（粗線）
    let minHead = null;
    const thr = (typeof assume === 'function') ? assume('sectionHeadroomMinMm') : 450;
    data.cut.forEach(it => {
      const col = _colorOf(it.o.type);
      const x = X(it.t0), w = X(it.t1) - x, y = Y(it.z1), h = Y(it.z0) - y;
      if (it.o.type.startsWith('container')) {
        _container(c, x, y, w, h, col, 1, v, true);
      } else if (it.o.type === 'wall' || it.o.type === 'pillar') {
        c.save(); c.beginPath(); c.rect(x, y, w, h); c.fillStyle = _alpha(col, 0.25); c.fill(); c.clip();
        c.strokeStyle = _alpha(col, 0.5); c.lineWidth = 1;
        for (let xx = x - h; xx < x + w; xx += 7) { c.beginPath(); c.moveTo(xx, y + h); c.lineTo(xx + h, y); c.stroke(); }
        c.restore();
        c.strokeStyle = col; c.lineWidth = 1.75; c.strokeRect(x, y, w, h);
      } else if (it.o.type === 'hot_contain') {
        const hc = it.o.c_type === 'cold' ? '#4FC1FF' : '#F48771';
        c.fillStyle = _alpha(hc, 0.06); c.fillRect(x, y, w, h);
        c.strokeStyle = _alpha(hc, 0.8); c.lineWidth = 1.25; c.setLineDash([6, 4]); c.strokeRect(x, y, w, h); c.setLineDash([]);
      } else {
        c.fillStyle = _alpha(col, 0.2); c.fillRect(x, y, w, h);
        c.strokeStyle = col; c.lineWidth = 1.75; c.strokeRect(x, y, w, h);
        boxes.push({ x, y, w, h });
      }
      if (HEADROOM_TYPES.has(it.o.type)) {
        const head = it.fl.bottom + it.fl.roomH - it.z1;
        if (minHead == null || head < minHead.v) minHead = { v: head, it };
        if (_dims || head < thr) _vdim(c, X((it.t0 + it.t1) / 2), Y(it.z1), Y(it.fl.bottom + it.fl.roomH), `${Math.round(head)}`, head < thr ? C.err : C.muted, halo);
      }
      _items.push({ kind: 'cut', it, x, y, w, h });
    });

    // 5. 管線／電纜橋架／母線／風管斷面
    data.pipesCut.forEach(p => {
      const col = _mepColor(p);
      const x = X(p.t), y = Y(p.zc);
      if (p.isDuct && !p.isRoundDuct) {
        const wpx = Math.max(8, (p.halfW * 2) * v.k);
        const hpx = Math.max(6, (p.r * 2) * v.k * _ve);
        c.fillStyle = _alpha(col, 0.25);
        c.fillRect(x - wpx / 2, y - hpx / 2, wpx, hpx);
        c.strokeStyle = col; c.lineWidth = 1.6;
        c.strokeRect(x - wpx / 2, y - hpx / 2, wpx, hpx);
        c.beginPath();
        c.moveTo(x - wpx / 2, y - hpx / 2); c.lineTo(x + wpx / 2, y + hpx / 2);
        c.moveTo(x + wpx / 2, y - hpx / 2); c.lineTo(x - wpx / 2, y + hpx / 2);
        c.stroke();
        _items.push({ kind: 'pipe', p, x: x - wpx / 2, y: y - hpx / 2, w: wpx, h: hpx });
      } else if (p.isBus) {
        const wpx = Math.max(6, (p.halfW * 2) * v.k);
        const hpx = Math.max(5, (p.r * 2) * v.k * _ve);
        c.fillStyle = _alpha('#94a3b8', 0.45);
        c.fillRect(x - wpx / 2, y - hpx / 2, wpx, hpx);
        c.strokeStyle = col; c.lineWidth = 1.6;
        c.strokeRect(x - wpx / 2, y - hpx / 2, wpx, hpx);
        c.fillStyle = col;
        c.fillRect(x - wpx / 2 + 1, y - hpx / 2, Math.max(2, wpx - 2), Math.max(2, hpx * 0.25));
        _items.push({ kind: 'pipe', p, x: x - wpx / 2, y: y - hpx / 2, w: wpx, h: hpx });
      } else if (p.isTray) {
        const wpx = Math.max(6, (p.halfW * 2) * v.k);
        const hpx = Math.max(4, (p.r * 2) * v.k * _ve);
        c.fillStyle = _alpha(col, 0.3);
        c.fillRect(x - wpx / 2, y - hpx / 2, wpx, hpx);
        c.strokeStyle = col; c.lineWidth = 1.6;
        // 繪製 U 型槽架斷面（底板＋左右側板）
        c.beginPath();
        c.moveTo(x - wpx / 2, y - hpx / 2);
        c.lineTo(x - wpx / 2, y + hpx / 2);
        c.lineTo(x + wpx / 2, y + hpx / 2);
        c.lineTo(x + wpx / 2, y - hpx / 2);
        c.stroke();
        _items.push({ kind: 'pipe', p, x: x - wpx / 2, y: y - hpx / 2, w: wpx, h: hpx });
      } else {
        const rpx = Math.max(3, p.r * v.k * Math.min(_ve, 1.5));
        c.beginPath(); c.arc(x, y, rpx, 0, Math.PI * 2);
        c.fillStyle = _alpha(col, 0.35); c.fill(); c.strokeStyle = col; c.lineWidth = 1.5; c.stroke();
        c.beginPath(); c.moveTo(x - rpx * 0.7, y - rpx * 0.7); c.lineTo(x + rpx * 0.7, y + rpx * 0.7); c.stroke(); // 斷面記號
        _items.push({ kind: 'pipe', p, x: x - rpx, y: y - rpx, w: rpx * 2, h: rpx * 2 });
      }
    });

    // 6. 標籤：剖到的物件（放得下就橫排，否則直排）
    data.cut.forEach(it => {
      const o = it.o; const txt = o.label || '';
      if (!txt) return;
      const x = X(it.t0), w = X(it.t1) - x, y = Y(it.z1), h = Y(it.z0) - y;
      c.font = font(11);
      const tw = c.measureText(txt).width;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      if (o.type.startsWith('container')) {
        c.textAlign = 'left'; c.textBaseline = 'bottom';
        halo(txt, x + 2, y - 4, 11, _colorOf(o.type), 600);
      } else if (tw + 6 <= w && h >= 14) {
        halo(txt, x + w / 2, y + h / 2, 11, C.fg);
      } else if (tw + 6 <= h && w >= 12) {
        c.save(); c.translate(x + w / 2, y + h / 2); c.rotate(-Math.PI / 2); halo(txt, 0, 0, 11, C.fg); c.restore();
      }
    });
    // 投影物件標籤：不壓到剖到的物件才畫
    data.beyond.forEach(it => {
      const txt = it.o.label || ''; if (!txt || it.o.type.startsWith('container')) return;
      const x = X(it.t0), w = X(it.t1) - x, y = Y(it.z1), h = Y(it.z0) - y;
      const cx = x + w / 2, cy = y + h / 2;
      if (boxes.some(b => cx > b.x && cx < b.x + b.w && cy > b.y && cy < b.y + b.h)) return;
      c.font = font(10); const tw = c.measureText(txt).width;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      if (tw + 6 <= w && h >= 12) halo(txt, cx, cy, 10, C.muted);
      else if (tw + 6 <= h && w >= 11) { c.save(); c.translate(cx, cy); c.rotate(-Math.PI / 2); halo(txt, 0, 0, 10, C.muted); c.restore(); }
    });

    // 7. 管線標註：系統、管徑、管底標高（BOP，相對該層 FL）
    const pipeLabels = [];
    data.pipesCut.forEach(p => pipeLabels.push({ p, x: X(p.t), y: Y(p.zc), cut: true }));
    data.pipesBeyond.forEach(p => { if (X(p.t1) - X(p.t0) > 120) pipeLabels.push({ p, x: (X(p.t0) + X(p.t1)) / 2, y: Y(p.zc), cut: false }); });
    const placed = [];
    pipeLabels.forEach(L => {
      const p = L.p;
      const bop = p.zc - p.r - p.fl.bottom;
      const txt = p.isDuct
        ? `${DUCT_NAME[p.o.ductSystem] || '風管'} ${p.isRoundDuct ? `Ø${p.o.diamMm || 400}` : `${p.o.widthMm || 800}×${p.o.h || 400}`}  +${(bop / 1000).toFixed(2)}m`
        : p.isBus
          ? `${BUS_NAME[p.o.busSystem] || 'Busway'} ${p.o.ratedAmps || 800}A  +${(bop / 1000).toFixed(2)}m`
          : p.isTray
            ? `${TRAY_NAME[p.o.traySystem] || 'Tray'} ${p.o.widthMm || 600}×${p.o.h || 100}  +${(bop / 1000).toFixed(2)}m`
            : `${PIPE_NAME[p.o.pipeType] || '管'} Ø${p.o.diamMm || 100}  BOP ${(bop / 1000).toFixed(2)}${p.defaultElev ? '（未設高度）' : ''}`;
      c.font = font(11); const tw = c.measureText(txt).width;
      let lx = L.x + 10, ly = L.y - 14 - Math.max(3, p.r * v.k);
      // 避免標註互相重疊：往上疊
      while (placed.some(q => Math.abs(q.y - ly) < 14 && lx < q.x + q.w && lx + tw > q.x)) ly -= 14;
      placed.push({ x: lx, y: ly, w: tw });
      const col = _mepColor(p);
      c.strokeStyle = _alpha(col, 0.7); c.lineWidth = 1;
      c.beginPath(); c.moveTo(L.x, L.y); c.lineTo(lx - 2, ly + 5); c.lineTo(lx + tw, ly + 5); c.stroke();
      c.textAlign = 'left'; c.textBaseline = 'bottom';
      halo(txt, lx, ly + 3, 11, col);
    });

    // 8. 水平尺寸鏈（每層剖到的物件外緣）
    if (_dims) {
      floors.forEach(fl => {
        const edges = [];
        data.cut.forEach(it => {
          if (it.fl !== fl || it.o.type.startsWith('container') || it.o.type === 'hot_contain') return;
          edges.push(it.t0, it.t1);
        });
        const xs = [...new Set(edges.map(t => Math.round(t)))].sort((a, b) => a - b);
        if (xs.length < 2) return;
        const y = Y(fl.bottom) + Math.max(4, 200 * v.k * _ve) + 16;
        c.strokeStyle = C.muted; c.lineWidth = 1;
        c.beginPath(); c.moveTo(X(xs[0]), y); c.lineTo(X(xs[xs.length - 1]), y); c.stroke();
        xs.forEach(t => { c.beginPath(); c.moveTo(X(t) - 3, y + 3); c.lineTo(X(t) + 3, y - 3); c.stroke(); c.beginPath(); c.moveTo(X(t), y - 6); c.lineTo(X(t), y + 4); c.stroke(); });
        c.textAlign = 'center'; c.textBaseline = 'bottom';
        for (let i = 0; i < xs.length - 1; i++) {
          const a = X(xs[i]), b = X(xs[i + 1]);
          const txt = String(xs[i + 1] - xs[i]);
          c.font = font(10);
          if (b - a >= c.measureText(txt).width + 4) halo(txt, (a + b) / 2, y - 2, 10, C.muted);
        }
      });
    }

    // 9. 比例尺
    const nice = [100, 200, 500, 1000, 2000, 5000, 10000, 20000];
    const target = 120 / v.k;
    const len = nice.find(n => n >= target) || 20000;
    const sx = 20, sy = H - 22, px = len * v.k;
    c.strokeStyle = C.fg; c.lineWidth = 1;
    c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + px, sy); c.moveTo(sx, sy - 4); c.lineTo(sx, sy + 4); c.moveTo(sx + px, sy - 4); c.lineTo(sx + px, sy + 4); c.stroke();
    c.textAlign = 'left'; c.textBaseline = 'bottom';
    halo(`${len >= 1000 ? len / 1000 + ' m' : len + ' mm'}${_ve > 1 ? `　垂直放大 ×${_ve}` : ''}`, sx, sy - 6, 11, _ve > 1 ? C.warn : C.fg);

    // 10. 標題
    c.textAlign = 'left'; c.textBaseline = 'top';
    halo(`${sec.name}${sec.desc ? '　' + sec.desc : ''}`, 16, 14, 14, C.fg, 600);
    c.font = font(11);
    halo(`剖線長 ${(fr.L / 1000).toFixed(2)} m · 看深 ${((sec.viewDepthMm ?? 0) / 1000).toFixed(2)} m`, 16, 34, 11, C.muted);

    // 11. 量測線段繪製（支援多重標註與當前拉線草稿）
    const drawMeasureItem = (m, isDraft = false) => {
      const p1 = { x: X(m.p1.t), y: Y(m.p1.z) };
      const p2 = { x: X(m.p2.t), y: Y(m.p2.z) };
      const dt = Math.abs(m.p2.t - m.p1.t);
      const dz = Math.abs(m.p2.z - m.p1.z);
      const distMm = Math.hypot(dt, dz);

      c.save();
      const col = isDraft ? '#e0b97f' : '#f59e0b';
      c.strokeStyle = col;
      c.lineWidth = isDraft ? 1.75 : 2;
      c.setLineDash(isDraft ? [5, 4] : [6, 3]);
      c.beginPath();
      c.moveTo(p1.x, p1.y);
      c.lineTo(p2.x, p2.y);
      c.stroke();
      c.setLineDash([]);

      [p1, p2].forEach(p => {
        c.strokeStyle = col;
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(p.x - 4, p.y - 4); c.lineTo(p.x + 4, p.y + 4);
        c.moveTo(p.x - 4, p.y + 4); c.lineTo(p.x + 4, p.y - 4);
        c.stroke();
        c.fillStyle = col;
        c.beginPath(); c.arc(p.x, p.y, 2.5, 0, Math.PI * 2); c.fill();
      });

      if (distMm > 1) {
        let labelMain = `${(distMm / 1000).toFixed(2)} m (${Math.round(distMm)} mm)`;
        let subLabel = '';
        if (dt > 10 && dz > 10) {
          subLabel = `ΔL: ${(dt / 1000).toFixed(2)} m · ΔH: ${(dz / 1000).toFixed(2)} m`;
        } else if (dz <= 10) {
          labelMain = `水平 L: ${(dt / 1000).toFixed(2)} m (${Math.round(dt)} mm)`;
        } else if (dt <= 10) {
          labelMain = `垂直 H: ${(dz / 1000).toFixed(2)} m (${Math.round(dz)} mm)`;
        }

        const midX = (p1.x + p2.x) / 2, midY = (p1.y + p2.y) / 2;
        c.font = font(11, 600);
        const tw1 = c.measureText(labelMain).width;
        c.font = font(10, 400);
        const tw2 = subLabel ? c.measureText(subLabel).width : 0;
        const boxW = Math.max(tw1, tw2) + 16;
        const boxH = subLabel ? 34 : 22;
        const bx = midX - boxW / 2;
        const by = midY - boxH - 8;

        c.fillStyle = isDraft ? 'rgba(25, 26, 27, 0.9)' : 'rgba(20, 22, 24, 0.94)';
        c.strokeStyle = col;
        c.lineWidth = 1;
        c.beginPath();
        if (typeof c.roundRect === 'function') {
          c.roundRect(bx, by, boxW, boxH, 4);
        } else {
          c.rect(bx, by, boxW, boxH);
        }
        c.fill();
        c.stroke();

        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = col;
        if (subLabel) {
          c.font = font(11, 600);
          c.fillText(labelMain, midX, by + 11);
          c.font = font(10, 400);
          c.fillStyle = C.fg;
          c.fillText(subLabel, midX, by + 24);
        } else {
          c.font = font(11, 600);
          c.fillText(labelMain, midX, by + 11);
        }
      }
      c.restore();
    };

    _measures.forEach(m => drawMeasureItem(m, false));
    if (_measureDraft) {
      drawMeasureItem(_measureDraft, true);
    }

    // 12. 智慧吸附標記
    if (_measureActive && _measureSnap && !forExport) {
      const sp = { x: X(_measureSnap.t), y: Y(_measureSnap.z) };
      c.save();
      c.strokeStyle = '#4FC1FF';
      c.fillStyle = 'rgba(79, 193, 255, 0.3)';
      c.lineWidth = 1.5;
      const sz = 5;
      c.beginPath();
      c.moveTo(sp.x, sp.y - sz);
      c.lineTo(sp.x + sz, sp.y);
      c.lineTo(sp.x, sp.y + sz);
      c.lineTo(sp.x - sz, sp.y);
      c.closePath();
      c.fill();
      c.stroke();
      if (_measureSnap.label) {
        c.font = font(10, 500);
        c.fillStyle = '#4FC1FF';
        c.textAlign = 'left';
        c.textBaseline = 'bottom';
        c.fillText(_measureSnap.label, sp.x + 8, sp.y - 4);
      }
      c.restore();
    }

    data.minHead = minHead;
    data.thr = thr;
  }

  // 貨櫃：雙線外殼（壁厚 60 mm 示意）
  function _container(c, x, y, w, h, col, a, v, cut = false) {
    const t = Math.max(cut ? 2 : 1.5, 60 * v.k);
    c.fillStyle = _alpha(col, cut ? 0.05 : 0.02); c.fillRect(x, y, w, h);
    c.strokeStyle = _alpha(col, a); c.lineWidth = cut ? 1.75 : 1;
    c.strokeRect(x, y, w, h);
    if (w > t * 3 && h > t * 3) { c.lineWidth = 1; c.strokeStyle = _alpha(col, a * 0.6); c.strokeRect(x + t, y + t, w - t * 2, h - t * 2); }
  }

  // 垂直尺寸（設備頂到天花板）
  function _vdim(c, x, yTop, yCeil, txt, col, halo) {
    if (yTop - yCeil < 8) return;
    c.strokeStyle = col; c.lineWidth = 1; c.setLineDash([2, 2]);
    c.beginPath(); c.moveTo(x, yTop); c.lineTo(x, yCeil); c.stroke(); c.setLineDash([]);
    c.beginPath(); c.moveTo(x - 3, yCeil); c.lineTo(x + 3, yCeil); c.moveTo(x - 3, yTop); c.lineTo(x + 3, yTop); c.stroke();
    if (yTop - yCeil >= 16) {
      c.save(); c.translate(x + 7, (yTop + yCeil) / 2); c.rotate(-Math.PI / 2);
      c.textAlign = 'center'; c.textBaseline = 'middle'; halo(txt, 0, 0, 10, col); c.restore();
    }
  }

  function _status(sec, data) {
    const el = document.getElementById('sec-clearance-status');
    if (!el) return;
    if (!sec || !data?.minHead) { el.textContent = ''; el.className = 'sec-chip hidden'; return; }
    const { v, it } = data.minHead;
    const bad = v < data.thr;
    el.className = 'sec-chip' + (bad ? ' sec-chip--err' : '');
    el.textContent = bad
      ? `淨空不足：${it.o.label || it.o.type} 頂到天花板 ${Math.round(v)} mm（< ${data.thr} mm，門檻待確認）`
      : `剖到設備頂到天花板最小 ${Math.round(v)} mm`;
  }

  // ── Hover / 點選 ───────────────────────────────────
  function _hit(mx, my) {
    for (let i = _items.length - 1; i >= 0; i--) {
      const r = _items[i];
      if (mx >= r.x - 2 && mx <= r.x + r.w + 2 && my >= r.y - 2 && my <= r.y + r.h + 2) return r;
    }
    return null;
  }
  function _hover(mx, my, cx, cy) {
    const card = document.getElementById('sec-hover-card');
    if (!card) return;
    const h = _hit(mx, my);
    canvas.style.cursor = h ? 'pointer' : 'default';
    if (!h) { card.classList.add('hidden'); return; }
    let html;
    if (h.kind === 'pipe') {
      const p = h.p; const bop = p.zc - p.r - p.fl.bottom;
      const sysTxt = p.isDuct
        ? `${_esc(DUCT_NAME[p.o.ductSystem] || '風管')}　${p.isRoundDuct ? `圓形 Ø${p.o.diamMm || 400} mm` : `矩形 ${p.o.widthMm || 800}×${p.o.h || 400} mm`}`
        : p.isBus
          ? `${_esc(BUS_NAME[p.o.busSystem] || 'Busway')}　${p.o.ratedAmps || 800}A（${p.o.widthMm || 200}×${p.o.h || 150} mm）`
          : p.isTray
            ? `${_esc(TRAY_NAME[p.o.traySystem] || 'Tray')}　${p.o.widthMm || 600}×${p.o.h || 100} mm`
            : `${_esc(PIPE_NAME[p.o.pipeType] || p.o.pipeType)}　管徑 Ø${p.o.diamMm || 100} mm`;
      html = `<div class="sec-card-title">${_esc(p.o.label || (p.isDuct ? '風管' : p.isBus ? '母線' : p.isTray ? '橋架' : '管路'))}</div>
        <div>系統：${sysTxt}</div>
        <div>中心 ${(p.zc - p.fl.bottom) / 1000} m　底部 BOP ${(bop / 1000).toFixed(2)} m（${_esc(p.fl.floor.name)} FL 起算）</div>
        ${p.defaultElev ? '<div class="sec-card-warn">未設定離地高度（使用預設值）</div>' : ''}
        ${p.depth != null && h.p.t == null ? `<div>距剖線 ${(p.depth / 1000).toFixed(2)} m</div>` : ''}`;
    } else {
      const it = h.it, o = it.o;
      const head = it.fl.bottom + it.fl.roomH - it.z1;
      html = `<div class="sec-card-title">${_esc(o.label || '')} <span>${_esc(getObjDef(o.type)?.label || o.type)}</span></div>
        <div>${h.kind === 'cut' ? '剖到' : `投影（距剖線 ${(it.depth / 1000).toFixed(2)} m）`}</div>
        <div>尺寸 ${o.w} × ${o.d} × ${Math.round(it.z1 - it.z0)} mm</div>
        <div>底 ${((it.z0 - it.fl.bottom) / 1000).toFixed(2)} m　頂 ${((it.z1 - it.fl.bottom) / 1000).toFixed(2)} m（${_esc(it.fl.floor.name)} FL 起算）</div>
        ${HEADROOM_TYPES.has(o.type) ? `<div>頂到天花板 ${Math.round(head)} mm</div>` : ''}`;
    }
    card.innerHTML = html;
    card.classList.remove('hidden');
    const host = card.parentElement.getBoundingClientRect();
    card.style.left = `${Math.min(cx - host.left + 14, host.width - 260)}px`;
    card.style.top = `${Math.max(8, cy - host.top - 10)}px`;
  }
  function _click(mx, my) {
    const h = _hit(mx, my);
    const id = h ? (h.kind === 'pipe' ? h.p.o.id : h.it.o.id) : null;
    if (!id) return;
    selectObject(id);
    if (typeof App !== 'undefined' && App.redraw) App.redraw();
    Toast.show(`已在平面圖選取「${findObject(id)?.label || ''}」`, 'info');
  }

  // ── 左側面板 ───────────────────────────────────────
  function buildPanel() {
    const box = document.getElementById('sec-panel');
    if (!box) return;
    const list = _sections();
    const act = getActive();
    const sel = (typeof getPrimarySelected === 'function') ? findObject(getPrimarySelected()) : null;
    const rows = list.map(s => `
      <div class="sec-row${act && s.id === act.id ? ' sec-row--active' : ''}" onclick="Section.setActive('${s.id}')">
        <span class="sec-row-name">${_esc(s.name)}</span>
        <span class="sec-row-desc">${_esc(s.desc || '')}</span>
        <span class="sec-row-act">
          <button title="改名" onclick="event.stopPropagation(); Section.rename('${s.id}')"><i class="ph ph-pencil-simple"></i></button>
          <button title="刪除" onclick="event.stopPropagation(); Section.remove('${s.id}')"><i class="ph ph-trash"></i></button>
        </span>
      </div>`).join('');
    box.innerHTML = `
      <div class="prop-group">
        <div class="prop-group-title"><i class="ph ph-scissors"></i> 剖面</div>
        <div class="sec-list">${rows || '<p class="sec-hint">還沒有剖面。</p>'}</div>
        <button class="panel-link-btn" onclick="Section.createForObject(getPrimarySelected())" ${sel ? '' : 'disabled'}>
          <i class="ph ph-plus"></i> ${sel ? `從「${_esc(sel.label || getObjDef(sel.type)?.label || '')}」建立長向＋短向` : '從選取的貨櫃建立（先在平面圖選取）'}
        </button>
        <button class="panel-link-btn" onclick="Section.createAxis('x')"><i class="ph ph-arrows-horizontal"></i> 橫向剖面（貫穿場地）</button>
        <button class="panel-link-btn" onclick="Section.createAxis('y')"><i class="ph ph-arrows-vertical"></i> 縱向剖面（貫穿場地）</button>
        <button class="panel-link-btn" onclick="App.switchTab('t1'); App.setTool('cut')"><i class="ph ph-pencil-line"></i> 在平面圖畫剖線（C）</button>
      </div>
      ${act ? `
      <div class="prop-group">
        <div class="prop-group-title"><i class="ph ph-sliders"></i> ${_esc(act.name)} 設定</div>
        <div class="prop-row"><span class="prop-label">看深</span>
          <span><input class="prop-input" type="number" min="0" step="100" value="${act.viewDepthMm ?? 3000}" onchange="Section.setViewDepth(this.value)"> mm</span></div>
        <div class="prop-row"><span class="prop-label">剖線位置</span>
          <span class="sec-nudge">
            <button onclick="Section.nudge(-500)">−500</button><button onclick="Section.nudge(-100)">−100</button>
            <button onclick="Section.nudge(100)">+100</button><button onclick="Section.nudge(500)">+500</button>
          </span></div>
        <div class="prop-row"><span class="prop-label">看的方向</span>
          <button class="sec-btn" onclick="Section.flip()"><i class="ph ph-arrows-clockwise"></i> 翻轉</button></div>
      </div>` : ''}
      <div class="prop-group">
        <div class="prop-group-title"><i class="ph ph-stack"></i> 樓層高度</div>
        <div id="sec-floor-heights"></div>
      </div>`;
    buildHeightPanel();
    // 工具列狀態
    document.querySelectorAll('[data-sec-ve]').forEach(b => b.classList.toggle('active', +b.dataset.secVe === _ve));
    document.getElementById('sec-btn-dims')?.classList.toggle('active', _dims);
    document.getElementById('sec-btn-measure')?.classList.toggle('active', _measureActive);
  }

  function buildHeightPanel() {
    const box = document.getElementById('sec-floor-heights');
    if (!box) return;
    box.innerHTML = _sortedFloors().map(f => `
      <div class="sec-floor">
        <div class="sec-floor-name">${_esc(f.name)}</div>
        <div class="prop-row"><span class="prop-label">主機房淨高</span>
          <span><input class="prop-input" type="number" min="1500" step="100" value="${f.roomHeightMm ?? 3000}"
            onchange="Section.updateFloorHeight('${f.id}', 'roomHeightMm', this.value)"> mm</span></div>
        <div class="prop-row"><span class="prop-label">天花板夾層</span>
          <span><input class="prop-input" type="number" min="0" step="100" value="${f.plenumHeightMm ?? 2400}"
            onchange="Section.updateFloorHeight('${f.id}', 'plenumHeightMm', this.value)"> mm</span></div>
      </div>`).join('');
  }

  function updateFloorHeight(floorId, key, value) {
    const v = parseInt(value, 10);
    if (isNaN(v) || v < 0) return;
    const floor = (state.floors || []).find(f => String(f.id) === String(floorId));
    if (!floor) return;
    _changed('floor-height');
    floor[key] = v;
    _syncHiddenCurrentFloorInputs();
    _needFit = true;
    buildHeightPanel();
    render();
  }

  // 3D 讀 #h_room / #h_upper（目前樓層高度），切樓層或改高度時同步
  function _syncHiddenCurrentFloorInputs() {
    const cur = (state.floors || []).find(f => String(f.id) === String(state.currentFloor)) || _sortedFloors()[0];
    if (!cur) return;
    const hu = document.getElementById('h_upper'), hr = document.getElementById('h_room');
    if (hu) hu.value = cur.plenumHeightMm ?? 2400;
    if (hr) hr.value = cur.roomHeightMm ?? 3000;
  }

  // ── 匯出 PNG（含圖框）──────────────────────────────
  function exportPNG() {
    const sec = getActive();
    if (!sec) { Toast.show('還沒有剖面可匯出', 'info'); return; }
    const W = 2400, H = 1500;
    const off = document.createElement('canvas');
    off.width = W; off.height = H;
    const c = off.getContext('2d');
    c.fillStyle = C.bg; c.fillRect(0, 0, W, H);
    const v = _fitView(sec, W, H - 90, { l: 140, r: 60, t: 80, b: 90 });
    const keep = _items;
    _draw(c, W, H - 90, sec, _collect(sec), v, true);
    _items = keep;
    // 圖框
    const meta = (typeof ProjectManager !== 'undefined') ? ProjectManager.getCurrentMeta() : null;
    c.fillStyle = '#191A1B'; c.fillRect(0, H - 90, W, 90);
    c.strokeStyle = '#3C3D3E'; c.strokeRect(0.5, H - 89.5, W - 1, 89);
    c.fillStyle = C.fg; c.font = '600 22px "Segoe UI", "Microsoft JhengHei UI", sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'left';
    c.fillText(`${meta?.name || ''}　剖面 ${sec.name}${sec.desc ? '　' + sec.desc : ''}`, 30, H - 45);
    c.textAlign = 'right'; c.font = '400 16px "Segoe UI", "Microsoft JhengHei UI", sans-serif'; c.fillStyle = C.muted;
    c.fillText(`${new Date().toISOString().slice(0, 10)}${_ve > 1 ? `　垂直放大 ×${_ve}` : '　水平垂直同比例'}　資料中心設計平台 V1.2`, W - 30, H - 45);
    const a = document.createElement('a');
    a.href = off.toDataURL('image/png');
    a.download = `${(meta?.name || '剖面').replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_')}_${sec.name}.png`;
    a.click();
    Toast.show('剖面圖已匯出', 'success');
  }

  // ── 平面圖上的剖線標示（layout2d.js 每次重繪呼叫）──────────
  function drawPlanMarks(c, w2s, zoom) {
    const list = _sections();
    if (!list.length) return;
    const act = getActive();
    list.forEach(sec => {
      const isAct = act && sec.id === act.id;
      const fr = _frame(sec);
      const a = w2s(sec.p1.x, sec.p1.y), b = w2s(sec.p2.x, sec.p2.y);
      c.save();
      if (isAct && sec.viewDepthMm > 0) {
        // 看深範圍
        const d = sec.viewDepthMm;
        const a2 = w2s(sec.p1.x + fr.n.x * d, sec.p1.y + fr.n.y * d), b2 = w2s(sec.p2.x + fr.n.x * d, sec.p2.y + fr.n.y * d);
        c.fillStyle = 'rgba(244,135,113,0.06)';
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(b2.x, b2.y); c.lineTo(a2.x, a2.y); c.closePath(); c.fill();
      }
      const col = isAct ? C.cut : '#8C8C8C';
      c.strokeStyle = col; c.lineWidth = isAct ? 1.75 : 1; c.setLineDash([10, 4, 2, 4]); // 中心線線型
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]);
      // 端點：看的方向箭頭
      const nx = fr.n.x, ny = fr.n.y;
      [a, b].forEach(p => {
        c.fillStyle = col;
        c.beginPath();
        c.moveTo(p.x + nx * 12, p.y + ny * 12);
        c.lineTo(p.x - ny * 5, p.y + nx * 5);
        c.lineTo(p.x + ny * 5, p.y - nx * 5);
        c.closePath(); c.fill();
      });
      const L0 = (sec.name || '').split('-')[0] || sec.name;
      c.font = `${isAct ? 600 : 400} 12px "Segoe UI", sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      [[a, L0], [b, L0 + "'"]].forEach(([p, t]) => {
        const x = p.x - fr.u.x * 14, y = p.y - fr.u.y * 14;
        c.lineWidth = 3; c.strokeStyle = C.bg; c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y);
      });
      c.restore();
    });
  }

  // 舊 API（相容）
  const setCutMode = m => createAxis(m === 'y' ? 'y' : 'x');
  const resetView = fit;
  const toggleAspectExaggeration = () => setVE(_ve === 1 ? 2 : 1);

  return {
    init, render, fit, zoomIn, zoomOut, setVE, toggleDims, exportPNG,
    addFromLine, createForObject, createAxis, setActive, rename, remove, nudge, setViewDepth, flip,
    getActive, drawPlanMarks, buildPanel, buildHeightPanel, updateFloorHeight,
    syncCurrentFloorHeights: _syncHiddenCurrentFloorInputs,
    toggleMeasure, clearMeasure, clearAllMeasures, undoLastMeasure,
    getMeasure: () => _measureDraft || (_measures.length ? _measures[_measures.length - 1] : null),
    getMeasures: () => [..._measures],
    isMeasureActive: () => _measureActive,
    setCutMode, resetView, toggleAspectExaggeration,
    _collect, // 測試用
  };
})();
