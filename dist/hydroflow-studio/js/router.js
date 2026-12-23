(function (global) {
  'use strict';

  // ── 正交走線 v10 ─────────────────────────────────────────────
  // 1. 同一設備多條出管：依目標上下排序分配車道，彼此不交叉
  // 2. 多條管匯入同一接口：共用靠近目標的豎幹管 (畫成共管)
  // 3. 只繞過真正擋路的設備，不再繞到整張圖的最外圍
  const LANE = 9, PAD = 9;
  let STUB = 24; // 出入口直管段；欄距很窄時 (精簡卡) 縮成 16，留空間給轉彎
  const DIR = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] };

  function simplify(pts) {
    const out = [];
    pts.forEach(p => {
      const a = out[out.length - 1], b = out[out.length - 2];
      if (a && Math.abs(a.x - p.x) < 0.5 && Math.abs(a.y - p.y) < 0.5) return;
      if (a && b && ((Math.abs(a.x - b.x) < 0.5 && Math.abs(a.x - p.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(a.y - p.y) < 0.5))) out.pop();
      out.push(p);
    });
    return out;
  }

  function roundedPath(pts, radius) {
    if (pts.length < 2) return '';
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], p = pts[i], b = pts[i + 1];
      const l1 = Math.hypot(p.x - a.x, p.y - a.y), l2 = Math.hypot(b.x - p.x, b.y - p.y);
      const r = Math.min(radius, l1 / 2, l2 / 2);
      if (r < 1) { d += ` L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`; continue; }
      d += ` L ${(p.x - (p.x - a.x) / l1 * r).toFixed(1)} ${(p.y - (p.y - a.y) / l1 * r).toFixed(1)}`;
      d += ` Q ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${(p.x + (b.x - p.x) / l2 * r).toFixed(1)} ${(p.y + (b.y - p.y) / l2 * r).toFixed(1)}`;
    }
    const e = pts[pts.length - 1];
    return `${d} L ${e.x.toFixed(1)} ${e.y.toFixed(1)}`;
  }

  // 平行偏移 (回水示意線)
  function offsetPoly(pts, d) {
    const n = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y) || 1;
      n.push({ x: -(pts[i + 1].y - pts[i].y) / l, y: (pts[i + 1].x - pts[i].x) / l });
    }
    return pts.map((p, i) => {
      const a = n[i - 1], b = n[i];
      const same = a && b && Math.abs(a.x - b.x) < 0.1 && Math.abs(a.y - b.y) < 0.1;
      const vx = same ? a.x : (a ? a.x : 0) + (b ? b.x : 0), vy = same ? a.y : (a ? a.y : 0) + (b ? b.y : 0);
      return { x: p.x + vx * d, y: p.y + vy * d };
    });
  }

  function segHits(a, b, o, pad) {
    return Math.max(a.x, b.x) > o.x - pad && Math.min(a.x, b.x) < o.x + o.w + pad &&
      Math.max(a.y, b.y) > o.y - pad && Math.min(a.y, b.y) < o.y + o.h + pad;
  }

  function routeOne(a, b, boxes, aId, bId, trunk, trunkEnd, lane) {
    const v1 = DIR[a.dir] || DIR.E, v2 = DIR[b.dir] || DIR.W;
    const p1 = { x: a.x + v1[0] * STUB, y: a.y + v1[1] * STUB };
    const p2 = { x: b.x + v2[0] * STUB, y: b.y + v2[1] * STUB };
    const clear = mid => {
      // 首尾短管貼著自己的設備，不檢查自身
      for (const o of boxes) {
        const own = o.id === aId || o.id === bId;
        if (!own && (segHits(a, mid[0], o, 2) || segHits(mid[mid.length - 1], b, o, 2))) return false;
        for (let i = 0; i < mid.length - 1; i++) if (segHits(mid[i], mid[i + 1], o, own ? 4 : PAD - 1)) return false;
      }
      return true;
    };
    const done = mid => simplify([{ x: a.x, y: a.y }, ...mid, { x: b.x, y: b.y }]);

    // 幾乎水平：直接連
    if (a.dir === 'E' && b.dir === 'W' && b.x > a.x && Math.abs(a.y - b.y) <= 3) {
      if (boxes.every(o => o.id === aId || o.id === bId || !segHits(a, b, o, 2))) return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
    }
    const hvh = x => [p1, { x, y: p1.y }, { x, y: p2.y }, p2];
    const goesFwd = x => (a.dir !== 'E' || x >= p1.x - 1) && (a.dir !== 'W' || x <= p1.x + 1) && (b.dir !== 'W' || x <= p2.x + 1) && (b.dir !== 'E' || x >= p2.x - 1);
    if (trunk != null && goesFwd(trunk) && clear(hvh(trunk))) return done(hvh(trunk));

    const near = boxes.filter(o => o.x < Math.max(p1.x, p2.x) + 60 && o.x + o.w > Math.min(p1.x, p2.x) - 60);
    let best = null, bestC = Infinity;
    const consider = mid => {
      const pts = done(mid);
      let c = pts.length * 14;
      for (let i = 0; i < pts.length - 1; i++) c += Math.abs(pts[i + 1].x - pts[i].x) + Math.abs(pts[i + 1].y - pts[i].y);
      if (c < bestC && clear(mid)) { best = pts; bestC = c; }
    };
    const xs = [trunkEnd, (p1.x + p2.x) / 2 + lane, p1.x, p2.x];
    near.forEach(o => { xs.push(o.x - PAD - 4 - lane, o.x + o.w + PAD + 4 + lane); });
    xs.forEach(x => { if (goesFwd(x)) consider(hvh(x)); });
    consider([p1, { x: p1.x, y: p2.y }, p2]);
    consider([p1, { x: p2.x, y: p1.y }, p2]);
    // 垂直/長跨度繞行：包含跨越多欄時的上下走廊與障礙物縫隙中線
    if (!best) {
      const spanBoxes = boxes.filter(o => o.id !== aId && o.id !== bId && o.x < Math.max(p1.x, p2.x) + PAD && o.x + o.w > Math.min(p1.x, p2.x) - PAD);
      const x1s = trunk != null && a.dir === 'E' ? [Math.max(p1.x, Math.min(trunk, p1.x + 60)), p1.x] : [p1.x];
      const x2s = b.dir === 'W' ? [p2.x - lane, p2.x] : [p2.x];
      const ys = [];
      const ob = spanBoxes.length ? spanBoxes : near;
      if (ob.length) {
        const minY = Math.min(...ob.map(o => o.y)), maxY = Math.max(...ob.map(o => o.y + o.h));
        ys.push(minY - PAD - 22 - lane, maxY + PAD + 22 + lane);
        ob.forEach(o => { ys.push(o.y - PAD - 3 - lane, o.y + o.h + PAD + 3 + lane); });
        // 尋找依 y 排序後相鄰障礙物的空隙中點
        const byY = [...ob].sort((p, q) => p.y - q.y);
        for (let i = 0; i < byY.length - 1; i++) {
          const g0 = byY[i].y + byY[i].h, g1 = byY[i + 1].y;
          if (g1 - g0 > PAD * 2) ys.push((g0 + g1) / 2);
        }
      }
      x1s.forEach(x1 => x2s.forEach(x2 => ys.forEach(y => {
        consider([p1, { x: x1, y: p1.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: p2.y }, p2]);
      })));
    }
    // 最終保底：全圖最上方或最下方走廊，絕不穿透設備卡
    if (!best) {
      const minY = Math.min(...boxes.map(o => o.y), p1.y, p2.y) - PAD - 26 - lane;
      const maxY = Math.max(...boxes.map(o => o.y + o.h), p1.y, p2.y) + PAD + 26 + lane;
      [minY, maxY].forEach(y => {
        consider([p1, { x: p1.x, y }, { x: p2.x, y }, p2]);
      });
    }
    // 若仍無完美路徑，放寬對自身端點之 padding，但仍避開其他設備卡
    if (!best) {
      const others = boxes.filter(o => o.id !== aId && o.id !== bId);
      const minY = Math.min(...others.map(o => o.y), p1.y, p2.y) - 24 - lane;
      const maxY = Math.max(...others.map(o => o.y + o.h), p1.y, p2.y) + 24 + lane;
      const tryOther = mid => {
        const ok = mid.slice(0, -1).every((pt, i) => others.every(o => !segHits(pt, mid[i + 1], o, 2)));
        if (ok) best = done(mid);
      };
      [minY, maxY].forEach(y => { if (!best) tryOther([p1, { x: p1.x, y }, { x: p2.x, y }, p2]); });
      if (!best) {
        xs.forEach(x => { if (!best && goesFwd(x)) tryOther(hvh(x)); });
      }
    }
    return best || done(hvh(trunk != null ? trunk : (p1.x + p2.x) / 2));
  }

  // 標籤位置：優先放在「不與其他管共用」的水平段
  function labelAnchor(pts, shareStart, shareEnd) {
    let best = null, bestL = -1;
    for (let i = 0; i < pts.length - 1; i++) {
      const hor = Math.abs(pts[i].y - pts[i + 1].y) < 3.5;
      let l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y) * (hor ? 1 : 0.35);
      if (shareStart && i < pts.length - 2) l *= 0.15;
      if (shareEnd && i > 0) l *= 0.15;
      if (l > bestL) { bestL = l; best = { mx: (pts[i].x + pts[i + 1].x) / 2, my: (pts[i].y + pts[i + 1].y) / 2, len: Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y), hor, seg: { a: pts[i], b: pts[i + 1] } }; }
    }
    return best || { mx: pts[0].x, my: pts[0].y, len: 0, hor: true };
  }

  function bezierAt(p0, p1, p2, p3, t) {
    const u = 1 - t, f = k => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k];
    const g = k => u * u * (p1[k] - p0[k]) + 2 * u * t * (p2[k] - p1[k]) + t * t * (p3[k] - p2[k]);
    return { x: f('x'), y: f('y'), ang: Math.atan2(g('y'), g('x')) * 180 / Math.PI };
  }

  // items: [{ id, aId, bId, a:{x,y,dir,key}, b:{x,y,dir,key} }]，a 為出水端
  function routeAll(items, boxes, style) {
    const out = {};
    if (style === 'curve') {
      items.forEach(({ id, a, b }) => {
        const k = Math.max(44, Math.hypot(b.x - a.x, b.y - a.y) * 0.42);
        const d1 = DIR[a.dir] || DIR.E, d2 = DIR[b.dir] || DIR.W;
        const c1 = { x: a.x + d1[0] * k, y: a.y + d1[1] * k }, c2 = { x: b.x + d2[0] * k, y: b.y + d2[1] * k };
        out[id] = {
          d: `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`, pts: null, len: Math.abs(b.x - a.x), hor: true,
          arrow: bezierAt(a, c1, c2, b, 0.8),
          mx: 0.125 * a.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * b.x, my: 0.125 * a.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * b.y
        };
      });
      return out;
    }
    const gaps = items.filter(({ a, b }) => a.dir === 'E' && b.dir === 'W' && b.x > a.x + 30).map(({ a, b }) => b.x - a.x);
    STUB = Math.min(...gaps, 999) < 90 ? 16 : 24;
    const byA = {}, byB = {}, bySrc = {};
    items.forEach(it => {
      (byA[it.a.key] = byA[it.a.key] || []).push(it);
      (byB[it.b.key] = byB[it.b.key] || []).push(it);
      if (it.a.dir === 'E') (bySrc[it.aId] = bySrc[it.aId] || []).push(it);
    });
    // 車道分配：往上者由上而下由近到遠，往下者相反
    const laneOf = {}, laneN = {};
    Object.values(bySrc).forEach(list => {
      const keyLane = (arr, sign) => {
        const seen = [];
        arr.sort((p, q) => sign * (p.a.y - q.a.y)).forEach(it => {
          let i = seen.indexOf(it.a.key);
          if (i < 0) { seen.push(it.a.key); i = seen.length - 1; }
          laneOf[it.id] = i;
        });
        return seen.length;
      };
      const n = Math.max(keyLane(list.filter(it => it.b.y < it.a.y), 1), keyLane(list.filter(it => it.b.y >= it.a.y), -1));
      const minB = Math.min(...list.map(it => it.b.x).filter((x, i) => x > list[i].a.x + 30), Infinity);
      list.forEach(it => { laneN[it.id] = { step: Math.min(LANE, Math.max(3, (minB - it.a.x - 2 * STUB - 4) / Math.max(1, n))), n }; });
    });
    items.forEach((it, idx) => {
      const { a, b } = it;
      const fanIn = byB[b.key].length > 1, solo = (bySrc[it.aId] || []).length <= 1;
      const lane = (laneOf[it.id] || 0) * (laneN[it.id]?.step || LANE);
      const end = b.x - STUB - 4;
      const trunk = a.dir === 'E' && b.dir === 'W' ? (fanIn && solo ? end : Math.min(a.x + STUB + 2 + lane, Math.max(end, a.x + STUB))) : null;
      const pts = routeOne(a, b, boxes, it.aId, it.bId, trunk, end, solo ? (idx % 3) * 4 : lane);
      out[it.id] = { d: roundedPath(pts, 8), pts, ...labelAnchor(pts, byA[a.key].length > 1, fanIn) };
    });
    return out;
  }

  global.HF_ROUTER = { routeAll, roundedPath, offsetPoly, segHits };
})(typeof window !== 'undefined' ? window : globalThis);
