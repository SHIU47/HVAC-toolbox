// ── 管線/線架路由模組 ────────────────────────────────────────────────────
// Step 3：分層正交路由。每條 route 掛在一個高程分層 (level) 上：
// 2D 平面畫正交折線路徑，高程由 level 決定；點到設備自動生成垂直落管 (drop)。
// 水力計算沿用 Darcy-Weisbach + Swamee-Jain（物理公式不變），
// 長度 = 水平折線總長 + 垂直落管段，彎頭數 = 折點數 + drop 數。

const Pipes = (() => {

  let _state  = null;
  let _scene  = null;
  let _canvas = null;

  let activeLevelId = null;
  let drawing  = null;   // 進行中路徑 { path: [[x,y],...], drops: [{objId, at}] }
  let mousePos = null;   // 滑鼠世界座標 (mm)
  let hoveredRoute = null;

  // 線架類系統（矩形斷面）；其餘為管路（圓形斷面）
  const TRAY_SYSTEMS = { fiber: true, copper: true, power: true };
  const TRAY_DEFAULT_W = { fiber: 300, copper: 450, power: 400 };

  const SNAP = 100; // 自由折點吸附 (mm)

  // ── 初始化 ────────────────────────────────────────
  function init(state, scene) {
    _state = state;
    _scene = scene;
  }

  // ── 啟動路由步驟 ──────────────────────────────────
  function activate() {
    _canvas = document.getElementById('canvas-2d');
    if (!_canvas) return;

    // 預設選第一個 level
    if (!_getLevel(activeLevelId) && _state.levels.length) {
      activeLevelId = _state.levels[0].id;
    }
    _buildToolbar();
    const st = document.getElementById('pipe-status');
    if (st) st.classList.remove('hidden');
    _updateStatusMessage();
    App.redraw();
  }

  function _getLevel(id) { return _state.levels.find(l => l.id === id) || null; }
  function _activeLevel() { return _getLevel(activeLevelId); }
  function _findObj(id) { return _state.objects.find(o => o.id === id) || null; }

  // ── 底部工具列 ────────────────────────────────────
  function _buildToolbar() {
    const bar = document.getElementById('bottombar');
    const opts = _state.levels.map(l =>
      `<option value="${l.id}" ${l.id === activeLevelId ? 'selected' : ''}>${l.label} @ ${l.elevMm}mm</option>`
    ).join('');

    bar.innerHTML = `
      <button class="bottom-btn" onclick="App.setStep('layout')">
        <i class="ph ph-arrow-left"></i> 返回佈局
      </button>
      <div class="bottom-divider"></div>
      <span class="text-[11px] text-slate-500 font-mono">高程分層：</span>
      ${_state.levels.length
        ? `<select id="route-level-sel" class="prop-select" style="max-width:230px"
             onchange="Pipes.setLevel(this.value)">${opts}</select>`
        : `<span class="text-[11px] text-amber-400 font-bold">尚無高程分層 — 請先到「高程規劃」建立或套用範本</span>`}
      <div class="bottom-divider"></div>
      <button class="bottom-btn" onclick="Pipes.cancelDraw()">
        <i class="ph ph-x"></i> 取消
      </button>
      <button class="bottom-btn" onclick="Pipes.clearRoutes()">
        <i class="ph ph-trash"></i> 清除路由
      </button>
      <div class="flex-1"></div>
      <span id="route-count" class="text-[11px] text-slate-500 font-mono pr-2">路由：${_state.routes.length}</span>
    `;
  }

  function setLevel(id) {
    activeLevelId = id;
    drawing = null;
    const sel = document.getElementById('route-level-sel');
    if (sel && sel.value !== id) sel.value = id;
    _updateStatusMessage();
    App.redraw();
  }

  // ── 正交化：相對上一點，只走 X 或 Y ────────────────
  function _orthoTo(last, x, y) {
    const dx = Math.abs(x - last[0]);
    const dy = Math.abs(y - last[1]);
    return dx >= dy ? [x, last[1]] : [last[0], y];
  }

  function _snap(v) { return Math.round(v / SNAP) * SNAP; }

  // ── 畫布點擊（由 app.js 委派） ─────────────────────
  function _onClick(e) {
    const lvl = _activeLevel();
    if (!lvl) { _updateStatusMessage(); return; }

    const rect = _canvas.getBoundingClientRect();
    const w = App.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const hit = _hitEquipment(w.x, w.y);

    if (!drawing) {
      // 起點：設備中心或吸附格點
      const start = hit ? [hit.x, hit.y] : [_snap(w.x), _snap(w.y)];
      drawing = { path: [start], drops: [] };
      if (hit) drawing.drops.push({ objId: hit.id, at: [hit.x, hit.y] });
    } else {
      const last = drawing.path[drawing.path.length - 1];
      if (hit) {
        // 接設備：必要時先加一個正交轉角，再落到設備中心
        const cx = hit.x, cy = hit.y;
        const dx = Math.abs(cx - last[0]), dy = Math.abs(cy - last[1]);
        if (dx > 1 && dy > 1) {
          drawing.path.push(dx >= dy ? [cx, last[1]] : [last[0], cy]);
        }
        if (dx > 1 || dy > 1) drawing.path.push([cx, cy]);
        // 同一設備重複點擊不重複掛 drop
        if (!drawing.drops.some(d => d.objId === hit.id)) {
          drawing.drops.push({ objId: hit.id, at: [cx, cy] });
        }
      } else {
        const p = _orthoTo(last, _snap(w.x), _snap(w.y));
        if (p[0] === last[0] && p[1] === last[1]) return;
        drawing.path.push(p);
      }
    }
    _updateStatusMessage();
    App.redraw();
  }

  // ── 雙擊結束路徑 ──────────────────────────────────
  function _onDblClick() {
    finishRoute();
  }

  function finishRoute() {
    if (!drawing || drawing.path.length < 2) {
      drawing = null;
      _updateStatusMessage();
      App.redraw();
      return;
    }
    const lvl = _activeLevel();
    if (!lvl) { drawing = null; return; }

    const route = {
      id: 'rt-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4),
      system:  lvl.system,
      levelId: lvl.id,
      path:    drawing.path,
      drops:   drawing.drops,
    };
    if (TRAY_SYSTEMS[lvl.system]) {
      route.widthMm = TRAY_DEFAULT_W[lvl.system] || 300;
    } else {
      route.diaMm = _estimateDia(route);
    }
    _state.routes.push(route);
    drawing = null;

    const cnt = document.getElementById('route-count');
    if (cnt) cnt.textContent = `路由：${_state.routes.length}`;
    _updateStatusMessage();
    App.redraw();
  }

  // ── 依流量估算管徑（沿用原經濟流速法） ─────────────
  function _estimateDia(route) {
    const objs = (route.drops || []).map(d => _findObj(d.objId)).filter(Boolean);
    const rackObjs = objs.filter(o => o.type === 'rack');
    const cdu = objs.find(o => o.type === 'cdu');

    // 優先用路由上實際掛的 rack 液冷負載；沒有 rack drop 才退回 CDU 額定（主幹管情境）
    let kw;
    if (rackObjs.length > 0) {
      kw = rackObjs.reduce((s, r) => {
        const rkw = r.kw || 10;
        const cooling = r.cooling || 'air';
        if (cooling === 'liquid') return s + rkw;
        if (cooling === 'hybrid') return s + rkw * 0.7;
        return s;
      }, 0);
    } else {
      kw = cdu ? (cdu.kw || 800) : 800;
    }

    const dT = cdu ? ((cdu.returnT || 55) - (cdu.supplyT || 45)) : 10;
    const cp = 3900;  // PG25% 比熱
    const rho = 1020; // 密度

    const flowM3h = dT > 0 ? (kw * 1000) / (cp * rho * dT) * 3600 : 0;

    // 經濟流速限制 1.5 m/s
    const v = 1.5;
    const Qs = flowM3h / 3600;
    const D = Qs > 0 ? Math.sqrt(4 * Qs / (Math.PI * v)) * 1000 : 0;

    const stdSizes = [25, 32, 40, 50, 65, 80, 100, 125, 150, 200];
    return stdSizes.find(s => s >= D) || 50;
  }

  // ── Darcy-Weisbach 精確水力壓損計算（物理公式不變） ──
  function calculateHydraulics(route) {
    if (route.system !== 'cw-supply' && route.system !== 'cw-return') return null;

    const lvl = _getLevel(route.levelId);
    const objs = (route.drops || []).map(d => _findObj(d.objId)).filter(Boolean);
    const rackObjs = objs.filter(o => o.type === 'rack');
    const cdu = objs.find(o => o.type === 'cdu');

    // 液冷熱負載：加總本路由所有 rack drop
    let liquidKw = 0;
    rackObjs.forEach(rack => {
      const kw = rack.kw || 10;
      const cooling = rack.cooling || 'air';
      if (cooling === 'liquid') liquidKw += kw;
      else if (cooling === 'hybrid') liquidKw += kw * 0.7; // 70% 液冷
    });
    if (rackObjs.length === 0) liquidKw = 10; // 無 rack drop 時的最小參考值

    const supplyT = cdu ? (cdu.supplyT || 45) : 45;
    const returnT = cdu ? (cdu.returnT || 55) : 55;
    const coolant = cdu ? (cdu.coolant || 'pg25') : 'pg25';
    const dT = returnT - supplyT;
    const T_avg = (supplyT + returnT) / 2;

    // 二次側冷卻液熱物性
    let rho = 1038.5 - 0.38 * T_avg - 0.0018 * T_avg * T_avg;
    let cp = 3.74 + 0.0048 * T_avg; // kJ/(kg·K)
    let mu = 0.001 * Math.exp(-0.028 * T_avg + 2.1); // 動黏度 Pa·s

    if (coolant === 'water') {
      rho = 1000.6 - 0.0128 * T_avg * T_avg;
      cp = 4.2174 - 0.00137 * T_avg + 0.0000178 * T_avg * T_avg;
      mu = 2.414e-5 * Math.pow(10, 247.8 / (T_avg + 273.15 - 140));
    } else if (coolant === 'pg30') {
      rho = 1044.2 - 0.42 * T_avg - 0.002 * T_avg * T_avg;
      cp = 3.66 + 0.0045 * T_avg;
      mu = 0.001 * Math.exp(-0.026 * T_avg + 2.35);
    }

    // 流量計算
    const flowKgS = dT > 0 ? liquidKw / (cp * dT) : 0;
    const flowM3s = flowKgS / rho;
    const flowM3h = flowM3s * 3600;

    // 管路幾何
    const diaMm = route.diaMm || 50;
    const D = diaMm / 1000;
    const A = Math.PI * D * D / 4;
    const v = A > 0 ? flowM3s / A : 0; // 流速 (m/s)

    // 雷諾數 & 摩擦因子 (Swamee-Jain 紊流公式)
    const Re = (rho * v * D) / (mu || 0.001);
    const epsilon = 0.000045; // 不鏽鋼粗糙度 (m)
    let f = 0.02;
    if (Re > 2300) {
      f = 0.25 / Math.pow(Math.log10(epsilon / (3.7 * D) + 5.74 / Math.pow(Re, 0.9)), 2);
    } else if (Re > 0) {
      f = 64 / Re;
    }

    // 長度 = 水平折線總長 + 每個 drop 的垂直段 (level 高程 − 設備接口高)
    let length = 0;
    const path = route.path || [];
    for (let i = 1; i < path.length; i++) {
      length += (Math.abs(path[i][0] - path[i-1][0]) + Math.abs(path[i][1] - path[i-1][1])) / 1000;
    }
    let dropCount = 0;
    if (lvl) {
      (route.drops || []).forEach(d => {
        const o = _findObj(d.objId);
        const portElevMm = o ? (o.h || 2000) : 2000;
        length += Math.max(0, lvl.elevMm - portElevMm) / 1000;
        dropCount++;
      });
    }

    // 壓力降：直管損失 + 局部阻力
    // 彎頭數 = 內部折點數 + drop 數；每個彎頭 K=0.9，CDU 閥 K=0.5，QDC 快接 K=2.5
    const bends = Math.max(0, path.length - 2) + dropCount;
    const dp_straight = f * (length / D) * 0.5 * rho * v * v;
    const K_minor = bends * 0.9 + 0.5 + 2.5;
    const dp_fittings = K_minor * 0.5 * rho * v * v;

    const dp_total_pa = (dp_straight + dp_fittings) * 1.15; // 15% 安全裕度
    const dp_total_kpa = dp_total_pa / 1000;

    return {
      velocity: v,
      flowM3h,
      length,
      reynolds: Re,
      frictionFactor: f,
      pressureDropKpa: dp_total_kpa,
      bends,
      drops: dropCount,
    };
  }

  // 不能掛落管的類型：結構物/隔間/線架，本身沒有管線接口
  const NO_DROP = ['hot_contain', 'busduct', 'container20', 'container40', 'pillar', 'wall'];

  // ── Hit Test (尋找設備) ──────────────────────────
  function _hitEquipment(xMm, yMm) {
    const objects = _state.objects;
    for (let i = objects.length - 1; i >= 0; i--) {
      const o = objects[i];
      if (NO_DROP.includes(o.type)) continue;
      const dx = xMm - o.x;
      const dy = yMm - o.y;
      const rad = -o.rot * Math.PI / 180;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(rx) <= o.w / 2 && Math.abs(ry) <= o.d / 2) return o;
    }
    return null;
  }

  // ── Hit Test (尋找路由：點到折線距離) ─────────────
  function _distToSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
  }

  function _hitTestRoute(xMm, yMm) {
    const tolerance = 150; // mm
    for (const rt of _state.routes) {
      const p = rt.path || [];
      for (let i = 1; i < p.length; i++) {
        if (_distToSeg(xMm, yMm, p[i-1][0], p[i-1][1], p[i][0], p[i][1]) < tolerance) {
          return rt;
        }
      }
    }
    return null;
  }

  // ── 滑鼠移動（由 app.js 委派） ─────────────────────
  function _onMouseMove(e) {
    const rect = _canvas.getBoundingClientRect();
    mousePos = App.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);

    const prev = hoveredRoute;
    hoveredRoute = _hitTestRoute(mousePos.x, mousePos.y);

    if (hoveredRoute !== prev || drawing) {
      _updateStatusMessage();
      App.redraw();
    }
  }

  // ── 狀態列文字 ────────────────────────────────────
  function _updateStatusMessage() {
    const el = document.getElementById('pipe-status');
    if (!el) return;
    el.classList.remove('hidden');

    const lvl = _activeLevel();
    if (!lvl) {
      el.textContent = '⚠ 尚無高程分層 — 請先到「高程規劃」建立分層後再畫路由';
      return;
    }

    if (hoveredRoute && !drawing) {
      const hLvl = _getLevel(hoveredRoute.levelId);
      const lvlTxt = hLvl ? `${hLvl.label} @${hLvl.elevMm}mm` : '(分層遺失)';
      if (hoveredRoute.diaMm) {
        const h = calculateHydraulics(hoveredRoute);
        if (h) {
          el.textContent = `懸浮：Ø${hoveredRoute.diaMm}mm | ${lvlTxt} | 長度(含落管): ${h.length.toFixed(1)}m | 流速: ${h.velocity.toFixed(2)}m/s | 壓損: ${h.pressureDropKpa.toFixed(1)} kPa | 彎頭×${h.bends}`;
          return;
        }
      }
      let len = 0;
      const p = hoveredRoute.path || [];
      for (let i = 1; i < p.length; i++) {
        len += (Math.abs(p[i][0]-p[i-1][0]) + Math.abs(p[i][1]-p[i-1][1])) / 1000;
      }
      el.textContent = `懸浮：${lvlTxt} | 線架寬 ${hoveredRoute.widthMm || 300}mm | 長度: ${len.toFixed(1)}m`;
      return;
    }

    if (drawing) {
      el.textContent = `繪製中（${lvl.label}）：點擊放折點、點設備掛落管、雙擊結束（折點 ${drawing.path.length}、落管 ${drawing.drops.length}）`;
    } else {
      el.textContent = `${lvl.label} @${lvl.elevMm}mm：點擊起點（設備或空白處）開始畫路由`;
    }
  }

  // ── 2D 繪製（在 app.js _redraw 中呼叫，螢幕座標） ──
  function draw2d(ctx, zoom, camX, camY) {
    const isPipesStep = (App.getState().step === 'pipes');
    _drawRoutes(ctx, zoom, camX, camY, isPipesStep ? 1.0 : 0.35);
    if (isPipesStep && drawing) _drawDrawing(ctx, zoom, camX, camY);
  }

  function _sx(xMm, zoom, camX) { return camX + xMm * zoom; }
  function _sy(yMm, zoom, camY) { return camY + yMm * zoom; }

  function _drawRoutes(ctx, zoom, camX, camY, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;

    _state.routes.forEach((rt, rtIndex) => {
      const lvl = _getLevel(rt.levelId);
      const color = (lvl && lvl.color) || (typeof SYSTEMS !== 'undefined' && SYSTEMS[rt.system] && SYSTEMS[rt.system].color) || '#00ccff';
      const isTray = !!TRAY_SYSTEMS[rt.system];
      const isHov = (rt === hoveredRoute && App.getState().step === 'pipes');
      const p = rt.path || [];
      if (p.length < 2) return;

      ctx.strokeStyle = isHov ? '#ffffff' : color;
      ctx.lineWidth = isHov ? (isTray ? 8 : 5) : (isTray ? 6 : 3);
      if (isTray) ctx.setLineDash([10, 5]);
      else ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(_sx(p[0][0], zoom, camX), _sy(p[0][1], zoom, camY));
      for (let i = 1; i < p.length; i++) {
        ctx.lineTo(_sx(p[i][0], zoom, camX), _sy(p[i][1], zoom, camY));
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // 折點小方塊
      ctx.fillStyle = isHov ? '#ffffff' : color;
      for (let i = 1; i < p.length - 1; i++) {
        ctx.fillRect(_sx(p[i][0], zoom, camX) - 2.5, _sy(p[i][1], zoom, camY) - 2.5, 5, 5);
      }

      // drop 符號：圓圈 + 十字（垂直落管記號）
      (rt.drops || []).forEach(d => {
        const dx = _sx(d.at[0], zoom, camX), dy = _sy(d.at[1], zoom, camY);
        ctx.beginPath();
        ctx.arc(dx, dy, 7, 0, Math.PI * 2);
        ctx.strokeStyle = isHov ? '#ffffff' : color;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(dx - 4, dy); ctx.lineTo(dx + 4, dy);
        ctx.moveTo(dx, dy - 4); ctx.lineTo(dx, dy + 4);
        ctx.stroke();
      });

      // 標註：管徑/線架寬 @ 高程（放在最長線段中點）
      if (zoom > 0.03 && lvl) {
        let bi = 1, bl = -1;
        for (let i = 1; i < p.length; i++) {
          const l = Math.abs(p[i][0]-p[i-1][0]) + Math.abs(p[i][1]-p[i-1][1]);
          if (l > bl) { bl = l; bi = i; }
        }
        const mx = _sx((p[bi][0] + p[bi-1][0]) / 2, zoom, camX);
        const my = _sy((p[bi][1] + p[bi-1][1]) / 2, zoom, camY);
        ctx.fillStyle = isHov ? '#ffffff' : color;
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        const tag = isTray ? `${rt.widthMm || 300}W` : `Ø${rt.diaMm || 50}`;
        const labelYOffset = -6 - (rtIndex % 3) * 12; // 多條路由錯開標籤，避免互疊
        ctx.fillText(`${tag} @${lvl.elevMm}`, mx, my + labelYOffset);
      }
    });

    ctx.restore();
  }

  // ── 進行中路徑 + 預覽段 ───────────────────────────
  function _drawDrawing(ctx, zoom, camX, camY) {
    const lvl = _activeLevel();
    const color = (lvl && lvl.color) || '#00ccff';
    const p = drawing.path;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;

    // 已確定段
    if (p.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(_sx(p[0][0], zoom, camX), _sy(p[0][1], zoom, camY));
      for (let i = 1; i < p.length; i++) {
        ctx.lineTo(_sx(p[i][0], zoom, camX), _sy(p[i][1], zoom, camY));
      }
      ctx.stroke();
    }

    // 起點記號
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(_sx(p[0][0], zoom, camX), _sy(p[0][1], zoom, camY), 4, 0, Math.PI * 2);
    ctx.fill();

    // 預覽段（正交化到滑鼠）
    if (mousePos) {
      const last = p[p.length - 1];
      const prev = _orthoTo(last, mousePos.x, mousePos.y);
      ctx.globalAlpha = 0.5;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(_sx(last[0], zoom, camX), _sy(last[1], zoom, camY));
      ctx.lineTo(_sx(prev[0], zoom, camX), _sy(prev[1], zoom, camY));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // ── 操作控制 ────────────────────────────────────
  function cancelDraw() {
    drawing = null;
    _updateStatusMessage();
    App.redraw();
  }

  function clearRoutes() {
    if (!confirm('確定清除所有路由？')) return;
    _state.routes = [];
    drawing = null;
    const cnt = document.getElementById('route-count');
    if (cnt) cnt.textContent = '路由：0';
    _updateStatusMessage();
    App.redraw();
  }

  return {
    init, activate, setLevel, finishRoute,
    cancelDraw, clearRoutes, draw2d,
    onClick: _onClick, onMouseMove: _onMouseMove, onDblClick: _onDblClick,
    calculateHydraulics,
  };

})();
