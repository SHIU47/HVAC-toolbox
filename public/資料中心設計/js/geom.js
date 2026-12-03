// ── 共用幾何運算核心與 CAD 鎖點引擎 (Shared Geometry & CAD Snap Engine) ────
// 純函式、不碰 DOM。支援 ε = 10^-6 浮點數精度、2D 空間哈希網格、多段幾何碰撞、
// 以及工業級 OSNAP 鎖點系統（端點、中點、中心點、交點、垂直點、MEP 接管點）。

const EPS = 1e-6;

function isZero(val, eps = EPS) {
  return Math.abs(val) < eps;
}

function approxEqual(a, b, eps = EPS) {
  return Math.abs(a - b) < eps;
}

// 非實體實體物件（不參與實體硬碰撞）
const NON_SOLID_TYPES = ['hot_contain', 'busduct', 'cable_tray', 'container20', 'container40', 'door', 'dim', 'note', 'zone', 'room', 'pipe'];

// HTML 字元跳脫
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 物件之軸對齊外框 (AABB)
function effAABB(o) {
  const r = ((o.rot || 0) % 180 + 180) % 180;
  const isPerp = approxEqual(r, 90, 0.1);
  const w = isPerp ? o.d : o.w;
  const d = isPerp ? o.w : o.d;
  return { x1: o.x - w / 2, y1: o.y - d / 2, x2: o.x + w / 2, y2: o.y + d / 2 };
}

// AABB 重疊判定，具備數值微小容差
function aabbOverlap(a, b, eps = 1) {
  return a.x1 < b.x2 - eps && a.x2 > b.x1 + eps &&
         a.y1 < b.y2 - eps && a.y2 > b.y1 + eps;
}

// 房間四段牆體矩形
function roomWallSegments(room) {
  const box = effAABB(room);
  const wallT = Math.max(1, room.wallThick ?? 150);
  return [
    { side: 'top',    x1: box.x1, x2: box.x2, y1: box.y1, y2: box.y1 + wallT },
    { side: 'bottom', x1: box.x1, x2: box.x2, y1: box.y2 - wallT, y2: box.y2 },
    { side: 'left',   x1: box.x1, x2: box.x1 + wallT, y1: box.y1, y2: box.y2 },
    { side: 'right',  x1: box.x2 - wallT, x2: box.x2, y1: box.y1, y2: box.y2 },
  ];
}

// 正面法向量 (rot=0 時正面朝畫面上方 -Y)
function frontVec(o) {
  const rad = (o.rot || 0) * Math.PI / 180;
  return { x: Math.sin(rad), y: -Math.cos(rad) };
}

// 尺寸標註兩端點
function dimEndpoints(obj) {
  const rad = (obj.rot || 0) * Math.PI / 180;
  const half = obj.w / 2;
  const dirX = Math.cos(rad), dirY = Math.sin(rad);
  return {
    p1: { x: obj.x - dirX * half, y: obj.y - dirY * half },
    p2: { x: obj.x + dirX * half, y: obj.y + dirY * half },
  };
}

// 物件旋轉後的 4 個角點世界座標 (順時針: 左上, 右上, 右下, 左下)
function objCorners(o) {
  const rad = (o.rot || 0) * Math.PI / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const hw = (o.w || 600) / 2, hd = (o.d || 1000) / 2;
  const local = [
    { x: -hw, y: -hd },
    { x:  hw, y: -hd },
    { x:  hw, y:  hd },
    { x: -hw, y:  hd },
  ];
  return local.map(p => ({
    x: o.x + p.x * cos - p.y * sin,
    y: o.y + p.x * sin + p.y * cos,
  }));
}

// 物件 4 條邊緣之中點
function objMidpoints(o) {
  const corners = objCorners(o);
  return [
    { x: (corners[0].x + corners[1].x) / 2, y: (corners[0].y + corners[1].y) / 2 }, // 上邊中點
    { x: (corners[1].x + corners[2].x) / 2, y: (corners[1].y + corners[2].y) / 2 }, // 右邊中點
    { x: (corners[2].x + corners[3].x) / 2, y: (corners[2].y + corners[3].y) / 2 }, // 下邊中點
    { x: (corners[3].x + corners[0].x) / 2, y: (corners[3].y + corners[0].y) / 2 }, // 左邊中點
  ];
}

// 物件 4 條邊線段
function objSegments(o) {
  const c = objCorners(o);
  return [
    { p1: c[0], p2: c[1] },
    { p1: c[1], p2: c[2] },
    { p1: c[2], p2: c[3] },
    { p1: c[3], p2: c[0] },
  ];
}

// 設備 MEP 機電連接點（管線接口、匯流排搭接點、電氣饋線孔）
function objConnectors(o) {
  const rad = (o.rot || 0) * Math.PI / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const hw = (o.w || 600) / 2, hd = (o.d || 1000) / 2;

  const toWorld = (lx, ly) => ({
    x: o.x + lx * cos - ly * sin,
    y: o.y + lx * sin + ly * cos,
  });

  const connectors = [];
  const type = o.type;

  if (type === 'cdu') {
    // CDU 二次側供回水管口（後側左右）及一次側管口（頂/底）
    connectors.push({ ...toWorld(-hw * 0.5, hd), type: 'mep-chw-s', label: 'CHW 供水 (DN65)' });
    connectors.push({ ...toWorld(hw * 0.5, hd),  type: 'mep-chw-r', label: 'CHW 回水 (DN65)' });
    connectors.push({ ...toWorld(0, -hd),        type: 'mep-cw',    label: '冷卻水接口 (DN80)' });
  } else if (type === 'crac' || type === 'inrow' || type === 'fanwall') {
    // 空調供水回水管口（背側兩端）
    connectors.push({ ...toWorld(-hw * 0.6, hd), type: 'mep-chw-s', label: '冷凍水供水' });
    connectors.push({ ...toWorld(hw * 0.6, hd),  type: 'mep-chw-r', label: '冷凍水回水' });
  } else if (type === 'chiller' || type === 'drycooler') {
    // 冰水主機大口徑進出水法蘭
    connectors.push({ ...toWorld(-hw, 0), type: 'mep-chw-s', label: '出水法蘭 (DN150)' });
    connectors.push({ ...toWorld(hw, 0),  type: 'mep-chw-r', label: '進水法蘭 (DN150)' });
  } else if (type === 'rack' || type === 'netrack') {
    // 機櫃頂部進線孔與液冷快速接頭
    connectors.push({ ...toWorld(0, -hd * 0.8), type: 'mep-power', label: '頂部電力進線孔' });
    if (o.cooling === 'liquid' || o.cooling === 'hybrid') {
      connectors.push({ ...toWorld(-hw * 0.3, hd * 0.8), type: 'mep-qdc-s', label: '冷板供液 QDC' });
      connectors.push({ ...toWorld(hw * 0.3, hd * 0.8),  type: 'mep-qdc-r', label: '冷板回液 QDC' });
    }
  } else if (type === 'l2a_cdu') {
    connectors.push({ ...toWorld(-hw * 0.5, hd), type: 'mep-chw-s', label: 'TCS 供水' });
    connectors.push({ ...toWorld(hw * 0.5, hd),  type: 'mep-chw-r', label: 'TCS 回水' });
  } else if (type === 'row_manifold') {
    // 端部進出口（-x 端）＋沿長邊的分歧接頭（供：-y 側、回：+y 側）
    connectors.push({ ...toWorld(-hw, -hd * 0.5), type: 'mep-chw-s', label: '歧管供水進口' });
    connectors.push({ ...toWorld(-hw, hd * 0.5),  type: 'mep-chw-r', label: '歧管回水出口' });
    const n = Math.max(1, Math.min(40, Math.round(o.ports || 8)));
    for (let i = 0; i < n; i++) {
      const x = -hw + (2 * hw) * (i + 0.5) / n;
      connectors.push({ ...toWorld(x, -hd), type: 'mep-qdc-s', label: `分歧供水 ${i + 1}` });
      connectors.push({ ...toWorld(x, hd),  type: 'mep-qdc-r', label: `分歧回水 ${i + 1}` });
    }
  } else if (type === 'valve') {
    connectors.push({ ...toWorld(-hw, 0), type: 'mep-pipe', label: '進口' });
    connectors.push({ ...toWorld(hw, 0),  type: 'mep-pipe', label: '出口' });
  } else if (type === 'busduct') {
    // 匯流排兩端點與中間插接箱點
    connectors.push({ ...toWorld(-hw, 0), type: 'mep-bus-start', label: '始端饋電箱' });
    connectors.push({ ...toWorld(hw, 0),  type: 'mep-bus-end',   label: '終端封閉箱' });
    connectors.push({ ...toWorld(0, 0),    type: 'mep-bus-tap',   label: '插接箱分路點' });
  }

  return connectors;
}

// 兩線段相交判定與交點計算 (線段 p1-p2 與 p3-p4)
function lineIntersection(p1, p2, p3, p4) {
  const dX1 = p2.x - p1.x;
  const dY1 = p2.y - p1.y;
  const dX2 = p4.x - p3.x;
  const dY2 = p4.y - p3.y;

  const det = dX1 * dY2 - dY1 * dX2;
  if (isZero(det)) return null; // 平行或共線

  const s = ((p3.x - p1.x) * dY2 - (p3.y - p1.y) * dX2) / det;
  const t = ((p3.x - p1.x) * dY1 - (p3.y - p1.y) * dX1) / det;

  if (s >= -EPS && s <= 1 + EPS && t >= -EPS && t <= 1 + EPS) {
    return {
      x: p1.x + s * dX1,
      y: p1.y + s * dY1,
    };
  }
  return null;
}

// 點到線段的正交投影與垂足
function projectPointOnSegment(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (isZero(lenSq)) {
    return { x: a.x, y: a.y, dist: Math.hypot(p.x - a.x, p.y - a.y), onSegment: true };
  }
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  const clampedT = Math.max(0, Math.min(1, t));
  const proj = { x: a.x + clampedT * dx, y: a.y + clampedT * dy };
  return {
    x: proj.x,
    y: proj.y,
    dist: Math.hypot(p.x - proj.x, p.y - proj.y),
    onSegment: (t >= -EPS && t <= 1 + EPS),
  };
}

// 極座標角度鎖定 (0°, 45°, 90°, 135°, 180°, 225°, 270°, 315°)
function snapToPolarAngle(dx, dy, baseAngles = [0, 45, 90, 135, 180, 225, 270, 315], thresholdDeg = 3) {
  const len = Math.hypot(dx, dy);
  if (len < 5) return { dx, dy, snapped: false, angleDeg: 0 };

  let angleDeg = Math.atan2(dy, dx) * 180 / Math.PI;
  if (angleDeg < 0) angleDeg += 360;

  for (const targetDeg of baseAngles) {
    let diff = Math.abs(angleDeg - targetDeg);
    if (diff > 180) diff = 360 - diff;
    if (diff <= thresholdDeg) {
      const targetRad = targetDeg * Math.PI / 180;
      return {
        dx: len * Math.cos(targetRad),
        dy: len * Math.sin(targetRad),
        snapped: true,
        angleDeg: targetDeg,
      };
    }
  }

  return { dx, dy, snapped: false, angleDeg };
}

// ── 空間網格（Spatial Hash）────────────────────────────
function buildSpatialGrid(objects, cellSize = 2000) {
  const grid = new Map();
  const key = (cx, cy) => `${cx},${cy}`;
  objects.forEach(o => {
    const box = effAABB(o);
    const cx1 = Math.floor(box.x1 / cellSize), cx2 = Math.floor(box.x2 / cellSize);
    const cy1 = Math.floor(box.y1 / cellSize), cy2 = Math.floor(box.y2 / cellSize);
    for (let cx = cx1; cx <= cx2; cx++) {
      for (let cy = cy1; cy <= cy2; cy++) {
        const k = key(cx, cy);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(o);
      }
    }
  });
  return { grid, cellSize, key };
}

function queryNearby(spatial, obj) {
  return queryNearbyBox(spatial, effAABB(obj));
}

function queryNearbyBox(spatial, box) {
  const { grid, cellSize, key } = spatial;
  const cx1 = Math.floor(box.x1 / cellSize), cx2 = Math.floor(box.x2 / cellSize);
  const cy1 = Math.floor(box.y1 / cellSize), cy2 = Math.floor(box.y2 / cellSize);
  const seen = new Set();
  const result = [];
  for (let cx = cx1; cx <= cx2; cx++) {
    for (let cy = cy1; cy <= cy2; cy++) {
      const bucket = grid.get(key(cx, cy));
      if (!bucket) continue;
      for (const cand of bucket) {
        if (seen.has(cand.id)) continue;
        seen.add(cand.id);
        result.push(cand);
      }
    }
  }
  return result;
}

// 取得單一物件上所有的 CAD 鎖點候選點
function getObjectSnapPoints(o, options = { endpoint: true, midpoint: true, center: true, connector: true }) {
  const pts = [];

  // 1. 中心點
  if (options.center) {
    pts.push({ type: 'center', x: o.x, y: o.y, label: 'Center', objId: o.id });
  }

  // 2. 端點 (角點)
  if (options.endpoint) {
    if (o.type === 'dim') {
      const ends = dimEndpoints(o);
      pts.push({ type: 'endpoint', x: ends.p1.x, y: ends.p1.y, label: 'Dim End 1', objId: o.id });
      pts.push({ type: 'endpoint', x: ends.p2.x, y: ends.p2.y, label: 'Dim End 2', objId: o.id });
    } else {
      objCorners(o).forEach((c, idx) => {
        pts.push({ type: 'endpoint', x: c.x, y: c.y, label: `Corner ${idx + 1}`, objId: o.id });
      });
    }
  }

  // 3. 中點
  if (options.midpoint && o.type !== 'dim') {
    objMidpoints(o).forEach((m, idx) => {
      pts.push({ type: 'midpoint', x: m.x, y: m.y, label: `Midpoint ${idx + 1}`, objId: o.id });
    });
  }

  // 4. MEP 機電連接點
  if (options.connector) {
    objConnectors(o).forEach(conn => {
      pts.push({ type: 'connector', x: conn.x, y: conn.y, label: conn.label, connType: conn.type, objId: o.id });
    });
  }

  return pts;
}


// ══════════════════════════════════════════════════════════════════
// V1.3：管線接到設備接管點
// 管線端點落在接管點容許距離內 → 記錄 pipe.startRef / endRef = { objId, idx, type }；
// 之後設備移動、旋轉時，syncPipeRefs() 把管線端點拉回接管點（2D 重繪、3D 建模、剖面繪製前都會呼叫）。
// 接管點順序由 objConnectors() 決定；若該位置的類型變了（例如機櫃改成氣冷、QDC 消失）就自動解除連接。
// ══════════════════════════════════════════════════════════════════
function pipeAllowedConnectors(pipeType) {
  switch (pipeType) {
    case 'chws': return ['mep-chw-s', 'mep-qdc-s', 'mep-pipe'];
    case 'chwr': return ['mep-chw-r', 'mep-qdc-r', 'mep-pipe'];
    case 'cdws': return ['mep-cw', 'mep-chw-s', 'mep-pipe'];
    case 'cdwr': return ['mep-cw', 'mep-chw-r', 'mep-pipe'];
    default:     return ['mep-pipe'];
  }
}

function findConnectorNear(pt, floor, tolMm, excludeId, allowedTypes) {
  if (typeof state === 'undefined') return null;
  let best = null;
  state.objects.forEach(o => {
    if (o.type === 'pipe' || o.type === 'dim' || o.type === 'note' || o.type === 'zone' || o.type === 'room') return;
    if (excludeId != null && String(o.id) === String(excludeId)) return;
    if (o.floor != null && floor != null && String(o.floor) !== String(floor)) return;
    const b = effAABB(o);
    if (pt.x < b.x1 - tolMm || pt.x > b.x2 + tolMm || pt.y < b.y1 - tolMm || pt.y > b.y2 + tolMm) return;
    objConnectors(o).forEach((c, idx) => {
      if (c.type.startsWith('mep-bus')) return;
      if (allowedTypes && !allowedTypes.includes(c.type)) return;
      const d = Math.hypot(c.x - pt.x, c.y - pt.y);
      if (d <= tolMm && (!best || d < best.d)) best = { d, objId: String(o.id), idx, type: c.type, label: c.label, x: c.x, y: c.y };
    });
  });
  return best;
}

function attachPipeEnds(p, tolMm) {
  if (!p || !Array.isArray(p.points) || p.points.length < 2) return;
  const allowed = p.pipeType ? pipeAllowedConnectors(p.pipeType) : null;
  [['startRef', 0], ['endRef', p.points.length - 1]].forEach(([key, i]) => {
    const hit = findConnectorNear(p.points[i], p.floor, tolMm, null, allowed);
    if (hit) { p.points[i] = { x: hit.x, y: hit.y }; p[key] = { objId: hit.objId, idx: hit.idx, type: hit.type }; }
    else delete p[key];
  });
  p.x = p.points[0].x; p.y = p.points[0].y;
}

function syncPipeRefs() {
  if (typeof state === 'undefined' || !Array.isArray(state.objects)) return;
  const byId = new Map(state.objects.map(o => [String(o.id), o]));
  state.objects.forEach(p => {
    if (p.type !== 'pipe' || !Array.isArray(p.points) || p.points.length < 2) return;
    [['startRef', 0], ['endRef', p.points.length - 1]].forEach(([key, i]) => {
      const ref = p[key];
      if (!ref) return;
      const o = byId.get(String(ref.objId));
      if (ref.idx == null && o) return;
      const c = o ? objConnectors(o)[ref.idx] : null;
      if (!c || c.type !== ref.type) { delete p[key]; return; }
      const oldPt = p.points[i];
      if (Math.abs(oldPt.x - c.x) > 0.5 || Math.abs(oldPt.y - c.y) > 0.5) {
        const adjIdx = (i === 0) ? 1 : p.points.length - 2;
        const adj = p.points[adjIdx];
        const wasH = adj ? Math.abs(oldPt.y - adj.y) < 1 : false;
        const wasV = adj ? Math.abs(oldPt.x - adj.x) < 1 : false;
        p.points[i] = { x: c.x, y: c.y };
        if (p.points.length >= 3 && adj) {
          if (wasH) adj.y = c.y;
          else if (wasV) adj.x = c.x;
        } else if (p.points.length === 2 && adj && (wasH || wasV) && Math.abs(c.x - adj.x) > 1 && Math.abs(c.y - adj.y) > 1) {
          const elbow = wasH ? { x: adj.x, y: c.y } : { x: c.x, y: adj.y };
          p.points.splice(1, 0, elbow);
        }
      }
    });
    p.x = p.points[0].x; p.y = p.points[0].y;
  });
}

// 平面距離：點到線段、線段到線段、線段到旋轉矩形（OBB）
function distPointSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}
function distSegSeg(a, b, c, d) {
  const cross = (o, p, q) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(distPointSeg(a, c, d), distPointSeg(b, c, d), distPointSeg(c, a, b), distPointSeg(d, a, b));
}
function distSegObb(a, b, o) {
  const r = -(o.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
  const loc = p => ({ x: (p.x - o.x) * cs - (p.y - o.y) * sn, y: (p.x - o.x) * sn + (p.y - o.y) * cs });
  const A = loc(a), B = loc(b), hw = (o.w || 0) / 2, hd = (o.d || 0) / 2;
  // Liang–Barsky：線段與矩形相交 → 0
  let u0 = 0, u1 = 1; const dx = B.x - A.x, dy = B.y - A.y;
  const clip = (p, q) => { if (Math.abs(p) < 1e-12) return q >= 0; const t = q / p; if (p < 0) { if (t > u1) return false; if (t > u0) u0 = t; } else { if (t < u0) return false; if (t < u1) u1 = t; } return true; };
  if (clip(-dx, A.x + hw) && clip(dx, hw - A.x) && clip(-dy, A.y + hd) && clip(dy, hd - A.y) && u0 <= u1) return 0;
  const corners = [{ x: -hw, y: -hd }, { x: hw, y: -hd }, { x: hw, y: hd }, { x: -hw, y: hd }];
  const rectD = p => Math.hypot(Math.max(Math.abs(p.x) - hw, 0), Math.max(Math.abs(p.y) - hd, 0));
  return Math.min(rectD(A), rectD(B), ...corners.map(c => distPointSeg(c, A, B)));
}

// ── MEP 異徑大小頭 (Reducer) 偵測：管線與橋架同向端點相接且尺寸不同 ──
function findMepReducers(objects) {
  if (!Array.isArray(objects)) return [];
  const reducers = [];
  const usedEnds = new Set(); // "<id>:<start|end>"
  ['pipe', 'cable_tray', 'duct'].forEach(kind => {
    const items = objects.filter(o => o && o.type === kind && Array.isArray(o.points) && o.points.length >= 2);
    const endsOf = o => {
      const n = o.points.length;
      const isRound = kind === 'pipe' || (kind === 'duct' && o.shape === 'round');
      const size = isRound ? (o.diamMm || (kind === 'duct' ? 400 : 100)) : (o.widthMm || (kind === 'duct' ? 800 : 600));
      const h = isRound ? size : (o.h || (kind === 'duct' ? 400 : 100));
      const defElev = o.elevation != null ? o.elevation : (kind === 'cable_tray' ? 2600 : kind === 'duct' ? 2700 : 2400);
      const makeEnd = (which, pt, prev) => {
        const dx = pt.x - prev.x, dy = pt.y - prev.y;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 50) return null;
        return {
          obj: o, which, pt, segLen,
          dir: { x: dx / segLen, y: dy / segLen },
          size, h,
          elev: typeof pt.z === 'number' ? pt.z : defElev,
        };
      };
      return [makeEnd('start', o.points[0], o.points[1]), makeEnd('end', o.points[n - 1], o.points[n - 2])].filter(Boolean);
    };
    const allEnds = items.flatMap(endsOf);
    for (let i = 0; i < allEnds.length; i++) {
      const ea = allEnds[i];
      const ka = `${ea.obj.id}:${ea.which}`;
      if (usedEnds.has(ka)) continue;
      for (let j = i + 1; j < allEnds.length; j++) {
        const eb = allEnds[j];
        if (String(ea.obj.id) === String(eb.obj.id)) continue;
        if (String(ea.obj.floor ?? 0) !== String(eb.obj.floor ?? 0)) continue;
        const kb = `${eb.obj.id}:${eb.which}`;
        if (usedEnds.has(kb)) continue;
        if (Math.hypot(ea.pt.x - eb.pt.x, ea.pt.y - eb.pt.y) > 50) continue;
        if (Math.abs(ea.elev - eb.elev) > 50) continue;
        const dot = ea.dir.x * eb.dir.x + ea.dir.y * eb.dir.y;
        if (dot > -0.95) continue; // 需為順接對向
        const dSize = Math.abs(ea.size - eb.size);
        const dH = Math.abs(ea.h - eb.h);
        if (dSize < 10 && dH < 10) continue;

        const isALarger = (ea.size * ea.h) >= (eb.size * eb.h);
        const large = isALarger ? ea : eb;
        const small = isALarger ? eb : ea;
        const lenMm = Math.min(large.segLen * 0.35, Math.max(250, Math.max(dSize, dH) * 1.5));
        if (lenMm < 80) continue;

        usedEnds.add(ka);
        usedEnds.add(kb);
        reducers.push({
          type: kind,
          largeObj: large.obj,
          smallObj: small.obj,
          largeId: String(large.obj.id),
          smallId: String(small.obj.id),
          largeEnd: large.which,
          smallEnd: small.which,
          pt: { x: small.pt.x, y: small.pt.y },
          dirToSmall: { x: large.dir.x, y: large.dir.y },
          sizeLarge: large.size,
          sizeSmall: small.size,
          hLarge: large.h,
          hSmall: small.h,
          elevLarge: large.elev,
          elevSmall: small.elev,
          lenMm,
        });
        break;
      }
    }
  });
  return reducers;
}

// ── MEP 線狀物件高程查詢（V1.8：優先讀節點 z，沒有才用整條 elevation） ──
function lineElevAt(obj, segIdx = 0, u = 0) {
  if (!obj) return 0;
  const def = obj.type === 'busway' ? 2800 : obj.type === 'cable_tray' ? 2600 : obj.type === 'duct' ? 2700 : 2400;
  const base = obj.elevation != null ? obj.elevation : def;
  const pts = obj.points;
  if (!Array.isArray(pts) || !pts.length) return base;
  const i0 = Math.max(0, Math.min(pts.length - 1, segIdx));
  const i1 = Math.max(0, Math.min(pts.length - 1, segIdx + 1));
  const z0 = typeof pts[i0].z === 'number' ? pts[i0].z : base;
  const z1 = typeof pts[i1].z === 'number' ? pts[i1].z : base;
  const t = Math.max(0, Math.min(1, u));
  return Math.round(z0 + (z1 - z0) * t);
}

function lineElevRange(obj) {
  if (!obj) return { min: 0, max: 0, start: 0, hasRiser: false };
  const def = obj.type === 'busway' ? 2800 : obj.type === 'cable_tray' ? 2600 : obj.type === 'duct' ? 2700 : 2400;
  const base = obj.elevation != null ? obj.elevation : def;
  const pts = obj.points;
  if (!Array.isArray(pts) || !pts.length) return { min: base, max: base, start: base, hasRiser: false };
  const zs = pts.map(p => (typeof p.z === 'number' ? p.z : base));
  const min = Math.min(...zs);
  const max = Math.max(...zs);
  return { min, max, start: zs[0], hasRiser: (max - min) > 1 };
}
