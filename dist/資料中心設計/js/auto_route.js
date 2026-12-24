// ── 自動配管引擎 v2（V1.9c：修 V1～V6）───────────────────────────────────────
// 1. V1：每台 CDU 二次側供回都接上所屬群組主管；追蹤 unconnectedCdus
// 2. V2：TCS 主管依 CDU 群組（迴路表／房間／空間分群）各自產生，不跨廳
// 3. V3：同欄多個 HAC 共用一條分區主管，不可重疊；checkPiping 檢查同軸同高重疊 (pipePipe)
// 4. V4：ok 必須同時滿足死路=0、碰撞=0、系統不符=0、failedRacks=0、unconnectedCdus=0
// 5. V5：機櫃接管從背面（熱通道側）接，不使用中心點
// 6. V6：移除寫死的 490 / 400 / 2.5，缺值依準則表處理
(function (root) {
  'use strict';

  function _uid(prefix) {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function _bbox2d(o, padMm = 0) {
    const rad = ((o.rot || 0) * Math.PI) / 180;
    const w = Number(o.w) || 600, d = Number(o.d) || 600;
    const bw = Math.abs(w * Math.cos(rad)) + Math.abs(d * Math.sin(rad));
    const bd = Math.abs(w * Math.sin(rad)) + Math.abs(d * Math.cos(rad));
    return {
      minX: (o.x || 0) - bw / 2 - padMm,
      maxX: (o.x || 0) + bw / 2 + padMm,
      minY: (o.y || 0) - bd / 2 - padMm,
      maxY: (o.y || 0) + bd / 2 + padMm,
      minZ: Number(o.z || 0),
      maxZ: Number(o.z || 0) + (Number(o.h) || 2000),
    };
  }

  // ── V1.9f：管段穿牆判定 ──────────────────────────────────────────────
  // 回傳 { kind: 'none' | 'penetration' | 'clash', x, y, z }。
  // 穿牆：管段兩端分別在牆厚兩側之外、穿越點落在牆長範圍內、穿越點管中心高程 ± effR
  // 完全在牆的高程範圍內。牆 penetrable === false 時一律照碰撞判定。
  // 轉角慣例同 geom.js distSegObb（r = -rot）。
  function wallZRange(wall) {
    const z0 = Number(wall.elevation != null ? wall.elevation : (wall.z || 0)) || 0;
    return [z0, z0 + (Number(wall.h) || 3000)];
  }
  function classifyWallCrossing(a, b, za, zb, effR, wall, clearMm) {
    const clear = Number(clearMm) || 0;
    const r = -(wall.rot || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
    const loc = p => ({ x: (p.x - wall.x) * cs - (p.y - wall.y) * sn, y: (p.x - wall.x) * sn + (p.y - wall.y) * cs });
    const A = loc(a), B = loc(b);
    const hw = (Number(wall.w) || 0) / 2, hd = (Number(wall.d) || 0) / 2;
    const [wz0, wz1] = wallZRange(wall);
    // 高程完全不重疊 → none
    if (Math.max(za, zb) + effR + clear <= wz0 || Math.min(za, zb) - effR - clear >= wz1) return { kind: 'none' };
    // 平面距離（Liang–Barsky 相交判定 + 端點/角點距離）
    let u0 = 0, u1 = 1; const dx = B.x - A.x, dy = B.y - A.y;
    const clip = (p, q) => { if (Math.abs(p) < 1e-12) return q >= 0; const t = q / p; if (p < 0) { if (t > u1) return false; if (t > u0) u0 = t; } else { if (t < u0) return false; if (t < u1) u1 = t; } return true; };
    let dist;
    if (clip(-dx, A.x + hw) && clip(dx, hw - A.x) && clip(-dy, A.y + hd) && clip(dy, hd - A.y) && u0 <= u1) dist = 0;
    else {
      const ptSeg = (p, s, e) => { const ex = e.x - s.x, ey = e.y - s.y, L2 = ex * ex + ey * ey; const t = L2 ? Math.max(0, Math.min(1, ((p.x - s.x) * ex + (p.y - s.y) * ey) / L2)) : 0; return Math.hypot(p.x - (s.x + ex * t), p.y - (s.y + ey * t)); };
      const rectD = p => Math.hypot(Math.max(Math.abs(p.x) - hw, 0), Math.max(Math.abs(p.y) - hd, 0));
      dist = Math.min(rectD(A), rectD(B), ...[{ x: -hw, y: -hd }, { x: hw, y: -hd }, { x: hw, y: hd }, { x: -hw, y: hd }].map(c => ptSeg(c, A, B)));
    }
    if (dist >= effR + clear) return { kind: 'none' };
    if (wall.penetrable === false || wall.penetrable === 'false') return { kind: 'clash' };
    // 厚度軸（t）＝較薄方向；長度軸（l）
    const thinX = hw <= hd;
    const At = thinX ? A.x : A.y, Bt = thinX ? B.x : B.y;
    const Al = thinX ? A.y : A.x, Bl = thinX ? B.y : B.x;
    const hT = thinX ? hw : hd, hL = thinX ? hd : hw;
    const crosses = (At <= -hT && Bt >= hT) || (At >= hT && Bt <= -hT);
    if (!crosses) return { kind: 'clash' };
    const u = (0 - At) / (Bt - At);
    const lc = Al + u * (Bl - Al);
    if (Math.abs(lc) > hL) return { kind: 'clash' };
    const zc = za + u * (zb - za);
    if (zc - effR < wz0 || zc + effR > wz1) return { kind: 'clash' };
    return { kind: 'penetration', x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y), z: zc };
  }

  function routeAStar2D(start, end, obstacles, gridMm = 500) {
    if (Math.abs(start.x - end.x) < 1 || Math.abs(start.y - end.y) < 1) {
      const minX = Math.min(start.x, end.x), maxX = Math.max(start.x, end.x);
      const minY = Math.min(start.y, end.y), maxY = Math.max(start.y, end.y);
      const hit = (obstacles || []).some(b => maxX >= b.minX && minX <= b.maxX && maxY >= b.minY && minY <= b.maxY);
      if (!hit) {
        return [
          { x: Math.round(start.x), y: Math.round(start.y) },
          { x: Math.round(end.x), y: Math.round(end.y) },
        ];
      }
    }
    const sx = Math.round(start.x / gridMm) * gridMm;
    const sy = Math.round(start.y / gridMm) * gridMm;
    const gx = Math.round(end.x / gridMm) * gridMm;
    const gy = Math.round(end.y / gridMm) * gridMm;

    const blocked = (x, y) => {
      if (Math.hypot(x - sx, y - sy) <= gridMm || Math.hypot(x - gx, y - gy) <= gridMm) return false;
      return (obstacles || []).some(b => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY);
    };

    const key = (x, y, dir) => `${x},${y},${dir}`;
    const open = [{ x: sx, y: sy, dir: -1, g: 0, f: Math.abs(gx - sx) + Math.abs(gy - sy), parent: null }];
    const bestG = new Map();
    const DIRS = [[gridMm, 0], [-gridMm, 0], [0, gridMm], [0, -gridMm]];
    let iter = 0;

    while (open.length && iter++ < 2500) {
      open.sort((a, b) => a.f - b.f);
      const cur = open.shift();
      if (cur.x === gx && cur.y === gy) {
        const raw = [];
        let p = cur;
        while (p) { raw.unshift({ x: p.x, y: p.y }); p = p.parent; }
        const pts = [{ x: Math.round(start.x), y: Math.round(start.y) }];
        for (let i = 1; i < raw.length - 1; i++) {
          const prev = raw[i - 1], now = raw[i], nxt = raw[i + 1];
          if ((now.x - prev.x) !== (nxt.x - now.x) || (now.y - prev.y) !== (nxt.y - now.y)) pts.push(now);
        }
        pts.push({ x: Math.round(end.x), y: Math.round(end.y) });
        // W3：確保所有相鄰兩點正交（0°/90°），不產生斜線
        const ortho = [pts[0]];
        for (let i = 1; i < pts.length; i++) {
          const prev = ortho[ortho.length - 1], curPt = pts[i];
          if (prev.x !== curPt.x && prev.y !== curPt.y) {
            ortho.push(i === 1 ? { x: prev.x, y: curPt.y } : { x: curPt.x, y: prev.y });
          }
          if (ortho[ortho.length - 1].x !== curPt.x || ortho[ortho.length - 1].y !== curPt.y) {
            ortho.push(curPt);
          }
        }
        return ortho;
      }
      for (let d = 0; d < 4; d++) {
        const nx = cur.x + DIRS[d][0], ny = cur.y + DIRS[d][1];
        if (blocked(nx, ny)) continue;
        const turnCost = (cur.dir !== -1 && cur.dir !== d) ? gridMm * 1.5 : 0;
        const ng = cur.g + gridMm + turnCost;
        const k = key(nx, ny, d);
        if (bestG.has(k) && bestG.get(k) <= ng) continue;
        bestG.set(k, ng);
        open.push({ x: nx, y: ny, dir: d, g: ng, f: ng + Math.abs(gx - nx) + Math.abs(gy - ny), parent: cur });
      }
    }
    return [
      { x: Math.round(start.x), y: Math.round(start.y) },
      { x: Math.round(end.x), y: Math.round(start.y) },
      { x: Math.round(end.x), y: Math.round(end.y) },
    ];
  }

  // W2：依「包含 CDU 的最小房間」分群；若該房間無 HAC（如機械走廊），改歸屬最近且有 HAC 的資料廳
  function _groupByHall(floorObjs, cdus, hacs, racks) {
    const rooms = floorObjs
      .filter(x => x.type === 'room')
      .map(rm => ({ rm, box: _bbox2d(rm, 0), area: (Number(rm.w) || 1) * (Number(rm.d) || 1) }))
      .sort((a, b) => a.area - b.area);
    const smallestRoomOf = pt => {
      for (const item of rooms) {
        const b = item.box;
        if (pt.x >= b.minX && pt.x <= b.maxX && pt.y >= b.minY && pt.y <= b.maxY) return item.rm;
      }
      return null;
    };

    const groups = new Map();
    if (rooms.length) {
      const hacRoomMap = new Map();
      hacs.forEach(h => {
        const rm = smallestRoomOf(h);
        if (rm) {
          if (!hacRoomMap.has(rm.id)) hacRoomMap.set(rm.id, []);
          hacRoomMap.get(rm.id).push(h);
        }
      });
      const hacRooms = [...hacRoomMap.keys()].map(id => rooms.find(r => r.rm.id === id)?.rm).filter(Boolean);

      cdus.forEach(c => {
        let rm = smallestRoomOf(c);
        if (rm && !hacRoomMap.has(rm.id) && hacRooms.length) {
          // 機械走廊無 HAC：改歸屬最近且有 HAC 的資料廳
          let bestRm = hacRooms[0], bestD = Infinity;
          for (const hr of hacRooms) {
            const d = Math.hypot(c.x - hr.x, c.y - hr.y);
            if (d < bestD) { bestRm = hr; bestD = d; }
          }
          rm = bestRm;
        }
        const key = rm ? `room:${rm.id}` : `cluster:${Math.round(c.x / 25000)}_${Math.round(c.y / 25000)}`;
        if (!groups.has(key)) groups.set(key, { id: key, label: rm ? (rm.label || rm.id) : key, cdus: [], hacs: [], racks: [] });
        groups.get(key).cdus.push(c);
      });
      if (groups.size) {
        const grpList = [...groups.values()];
        const assignNearest = (item, field) => {
          const rm = smallestRoomOf(item);
          if (rm && groups.has(`room:${rm.id}`)) { groups.get(`room:${rm.id}`)[field].push(item); return; }
          let best = grpList[0], bestD = Infinity;
          for (const g of grpList) {
            const cx = g.cdus.reduce((s, c) => s + c.x, 0) / g.cdus.length;
            const cy = g.cdus.reduce((s, c) => s + c.y, 0) / g.cdus.length;
            const d = Math.hypot(item.x - cx, item.y - cy);
            if (d < bestD) { best = g; bestD = d; }
          }
          best[field].push(item);
        };
        hacs.forEach(h => assignNearest(h, 'hacs'));
        racks.forEach(r => assignNearest(r, 'racks'));
        return grpList;
      }
    }

    // 無 room 時依 X 間隔（> 15 m 視為不同廳）或單一群組
    const sorted = [...cdus].sort((a, b) => a.x - b.x);
    const grpList = [];
    sorted.forEach(c => {
      const last = grpList[grpList.length - 1];
      if (last && Math.abs(c.x - last.cdus[last.cdus.length - 1].x) <= 15000) {
        last.cdus.push(c);
      } else {
        grpList.push({ id: `hall-${grpList.length + 1}`, label: `Hall-${grpList.length + 1}`, cdus: [c], hacs: [], racks: [] });
      }
    });
    const assignNearest = (item, field) => {
      if (!grpList.length) return;
      let best = grpList[0], bestD = Infinity;
      for (const g of grpList) {
        const cx = g.cdus.reduce((s, c) => s + c.x, 0) / g.cdus.length;
        const cy = g.cdus.reduce((s, c) => s + c.y, 0) / g.cdus.length;
        const d = Math.hypot(item.x - cx, item.y - cy);
        if (d < bestD) { best = g; bestD = d; }
      }
      best[field].push(item);
    };
    hacs.forEach(h => assignNearest(h, 'hacs'));
    racks.forEach(r => assignNearest(r, 'racks'));
    return grpList;
  }

  function routeTcsV2(objects, opts) {
    const o = opts || {};
    const floorId = o.floor != null ? o.floor : 0;
    const equipDefaults = o.equipDefaults || null;
    const NozzlesApi = root.Nozzles || (typeof require === 'function' ? require('./nozzles.js') : null);
    const SizingApi = root.PipeSizing || (typeof require === 'function' ? require('./pipe_sizing.js') : null);
    const LoopsApi = root.PipingLoops || (typeof require === 'function' ? require('./piping_loops.js') : null);

    const crit = LoopsApi ? LoopsApi.normalizeCriteria(o.criteria) : o.criteria;
    const floorObjs = (objects || []).filter(x => x && (x.floor == null || String(x.floor) === String(floorId)));
    const cdus = floorObjs.filter(x => x.type === 'cdu');
    const racks = floorObjs.filter(x => x.type === 'rack' && x.cooling !== 'air');
    const hacs = floorObjs.filter(x => x.type === 'hot_contain');

    const missing = [];
    const cduReady = NozzlesApi.checkAutoRouteReadiness(cdus, equipDefaults);
    if (!cduReady.ready) missing.push(...cduReady.missing);
    cdus.forEach(c => { if (!(Number(c.kw || c.coolingKw) > 0)) missing.push({ id: c.id, label: c.label || c.id, reason: '缺少 CDU 容量 kW' }); });
    racks.forEach(r => { if (!(Number(r.kw) > 0)) missing.push({ id: r.id, label: r.label || r.id, reason: '缺少機櫃 MaxP kW' }); });
    if (!cdus.length) missing.push({ id: 'cdu', label: 'CDU', reason: '目前樓層沒有 CDU' });
    if (!racks.length) missing.push({ id: 'rack', label: '液冷機櫃', reason: '目前樓層沒有液冷／混合機櫃' });

    const critCheck = LoopsApi ? LoopsApi.checkCriteriaReadiness(crit, 'TCS') : { ok: true, missing: [] };
    if (!critCheck.ok && o.allowTopologyOnly !== true) {
      critCheck.missing.forEach(m => missing.push({ id: 'criteria', label: '準則表', reason: m }));
    }

    if (missing.length) {
      return {
        ok: false,
        missing,
        pipes: [],
        decisions: [],
        report: {
          notExecuted: true,
          status: `未執行（缺漏 ${missing.length} 項）`,
          connectedRacks: 0, failedRacks: racks.length,
          connectedCdus: 0, unconnectedCdus: cdus.map(c => c.label || c.id),
          deadEnds: null, collisions: null, roleMismatches: null, sizeMismatches: null, missing,
        },
      };
    }

    const decisions = [];
    // §3.3 自動判斷高程（若準則未覆蓋）＋ W6 basedOn 附實際依據數值
    const maxRack = racks.reduce((best, r) => ((Number(r.z) || 0) + (Number(r.h) || 2200) > (Number(best?.z) || 0) + (Number(best?.h) || 0) ? r : best), racks[0]);
    const maxRackTop = racks.reduce((m, r) => Math.max(m, (Number(r.z) || 0) + (Number(r.h) || 2200)), 2200);
    const minHac = hacs.reduce((best, h) => ((Number(h.z) || 0) + (Number(h.h) || 5000) < (Number(best?.z) || 0) + (Number(best?.h) || Infinity) ? h : best), hacs[0]);
    const minHacTop = hacs.length ? hacs.reduce((m, h) => Math.min(m, (Number(h.z) || 0) + (Number(h.h) || 5000)), 5000) : 5000;
    const elevS = Number(crit?.elevations?.tcs_s) || Math.round(maxRackTop + 500);
    const elevR = Number(crit?.elevations?.tcs_r) || Math.round(elevS + 350);
    if (!crit?.elevations?.tcs_s) decisions.push({ key: 'elevations.tcs_s', value: elevS, unit: 'mm', reason: `機櫃頂 ${maxRackTop} mm + 彎頭空間 500 mm（在 HAC 頂 ${minHacTop} mm 下方）`, basedOn: [`機櫃 ${maxRack?.label || maxRack?.id} 高 ${Number(maxRack?.h) || 2200} mm`, ...(minHac ? [`HAC ${minHac.label || minHac.id} 高 ${Number(minHac.h) || 5000} mm`] : [])] });
    if (!crit?.elevations?.tcs_r) decisions.push({ key: 'elevations.tcs_r', value: elevR, unit: 'mm', reason: `TCS 供水 ${elevS} mm + 錯層 350 mm`, basedOn: [`elevations.tcs_s = ${elevS} mm`] });

    const lpmPerKw = Number(crit?.tcsUnitFlowLpmPerKw) || 0;
    const sizingOpts = {
      fluid: 'pg25',
      fluidProps: crit?.fluidProps?.pg25,
      maxFrictionPaM: crit?.maxFrictionPaM,
      velocityTiers: crit?.velocityTiers,
    };

    const obstacles = floorObjs
      .filter(x => !['pipe', 'cable_tray', 'busway', 'duct', 'hot_contain', 'room', 'zone', 'dim', 'note', 'cut'].includes(x.type))
      .map(x => _bbox2d(x, crit?.clearances?.pipeToEquipMm || 0));

    const hallGroups = _groupByHall(floorObjs, cdus, hacs, racks);
    decisions.push({ key: 'cduGroups', value: hallGroups.length, unit: '群', reason: `依包含 CDU 之最小房間／有 HAC 資料廳分為 ${hallGroups.length} 群`, basedOn: hallGroups.map(g => `${g.label} (${g.cdus.length} 台 CDU, ${g.racks.length} 台機櫃)`) });
    const clearPipe = Number(crit?.clearances?.pipeToPipeMm) || 0;
    const tcsIns = Number(crit?.insulationMm?.tcs) || 0;
    const firstExitOpt = NozzlesApi.getEffectiveNozzles(cdus[0], equipDefaults).find(n => Array.isArray(n.exitOptions) && n.exitOptions.length)?.exitOptions?.[0] || 'top';
    decisions.push({ key: 'cdu.exitDirection', value: firstExitOpt, unit: '', reason: `依 CDU 管口 exitOptions 預設取第一項「${firstExitOpt}」出管`, basedOn: cdus.slice(0, 2).map(c => `${c.label || c.id} (rot=${c.rot || 0}°)`) });

    const pipes = [];
    let connectedRacks = 0;
    const connectedCduIds = new Set();

    for (const hall of hallGroups) {
      if (!hall.cdus.length || !hall.racks.length) continue;
      const hallKw = hall.racks.reduce((s, r) => s + Number(r.kw), 0);
      const mainSz = (lpmPerKw > 0) ? SizingApi.sizeByFlow(hallKw * lpmPerKw * 0.06, sizingOpts) : { ok: false };
      const mainDn = mainSz.ok ? mainSz.dnMm : (Number(crit?.fallbackDnMm) || 150);

      const avgCduY = hall.cdus.reduce((s, c) => s + c.y, 0) / hall.cdus.length;
      const avgRackY = hall.racks.reduce((s, r) => s + r.y, 0) / hall.racks.length;
      const maxCduD = hall.cdus.reduce((m, c) => Math.max(m, Number(c.d) || 1200), 1200);
      const mainOd = STD_OD_MM[mainDn] || mainDn;
      const mainSpacing = Math.max(300, Math.ceil(mainOd + 2 * tcsIns + clearPipe + 20));
      const dirToHall = avgRackY >= avgCduY ? 1 : -1;
      // W2：TCS 主管沿 CDU 那一排走（距 CDU 背面 800 mm），不再走在兩排資料廳中間
      const mainY_S = Math.round(avgCduY + dirToHall * (maxCduD / 2 + 900));
      const mainY_R = mainY_S + dirToHall * mainSpacing;
      const cduSXs = [], cduRXs = [];
      hall.cdus.forEach(c => {
        NozzlesApi.getEffectiveNozzles(c, equipDefaults).forEach(nz => {
          if (nz.role !== 'TCS-S' && nz.role !== 'TCS-R') return;
          const wp = NozzlesApi.nozzleWorldPos(c, nz);
          if (nz.role === 'TCS-S') cduSXs.push(Math.round(wp.x));
          else cduRXs.push(Math.round(wp.x));
        });
      });
      const rackXs = hall.racks.map(r => Math.round(r.x));
      const hacXs = hall.hacs.map(h => Math.round(h.x));
      const subAnchors = hacXs.length ? hacXs : rackXs;
      const subXsS = subAnchors.map(x => x - 150);
      const subXsR = subAnchors.map(x => x + 150);
      const cduEndX = (x, isS, cduX) => {
        const list = isS ? subXsS : subXsR;
        const hit = list.find(sx => Math.abs(x - sx) > 10 && Math.abs(x - sx) < mainSpacing);
        if (hit == null) return x;
        if (cduX != null) return x >= cduX ? hit + mainSpacing : hit - mainSpacing;
        return x < hit ? hit - mainSpacing : hit + mainSpacing;
      };
      const minX_S = Math.min(...hall.cdus.flatMap(c => NozzlesApi.getEffectiveNozzles(c, equipDefaults).filter(n => n.role === 'TCS-S').map(n => cduEndX(Math.round(NozzlesApi.nozzleWorldPos(c, n).x), true, c.x))), ...subXsS);
      const maxX_S = Math.max(...hall.cdus.flatMap(c => NozzlesApi.getEffectiveNozzles(c, equipDefaults).filter(n => n.role === 'TCS-S').map(n => cduEndX(Math.round(NozzlesApi.nozzleWorldPos(c, n).x), true, c.x))), ...subXsS);
      const minX_R = Math.min(...hall.cdus.flatMap(c => NozzlesApi.getEffectiveNozzles(c, equipDefaults).filter(n => n.role === 'TCS-R').map(n => cduEndX(Math.round(NozzlesApi.nozzleWorldPos(c, n).x), false, c.x))), ...subXsR);
      const maxX_R = Math.max(...hall.cdus.flatMap(c => NozzlesApi.getEffectiveNozzles(c, equipDefaults).filter(n => n.role === 'TCS-R').map(n => cduEndX(Math.round(NozzlesApi.nozzleWorldPos(c, n).x), false, c.x))), ...subXsR);

      // V2：每個資料廳群組獨立一組 TCS 供回主管
      if (maxX_S - minX_S > 100) {
        pipes.push({
          id: _uid('pipe'), type: 'pipe', x: minX_S, y: mainY_S, w: 1, d: 1, h: 1, rot: 0, floor: floorId,
          label: `TCS-S-Main-${hall.label}`, pipeType: 'tcs_s', diamMm: mainDn, elevation: elevS, autoRoute: true,
          points: [{ x: minX_S, y: mainY_S, z: elevS }, { x: maxX_S, y: mainY_S, z: elevS }],
        });
      }
      if (maxX_R - minX_R > 100) {
        pipes.push({
          id: _uid('pipe'), type: 'pipe', x: minX_R, y: mainY_R, w: 1, d: 1, h: 1, rot: 0, floor: floorId,
          label: `TCS-R-Main-${hall.label}`, pipeType: 'tcs_r', diamMm: mainDn, elevation: elevR, autoRoute: true,
          points: [{ x: minX_R, y: mainY_R, z: elevR }, { x: maxX_R, y: mainY_R, z: elevR }],
        });
      }

      // V1 + W5：每台 CDU 依管口 face 出管 → 依 exitOptions 垂直升降 → 水平接到本廳主管
      for (const cdu of hall.cdus) {
        const nozs = NozzlesApi.getEffectiveNozzles(cdu, equipDefaults);
        let cduHasS = false, cduHasR = false;
        for (const nz of nozs) {
          if (nz.role !== 'TCS-S' && nz.role !== 'TCS-R') continue;
          const isS = nz.role === 'TCS-S';
          const wp = NozzlesApi.nozzleWorldPos(cdu, nz);
          const tgtY = isS ? mainY_S : mainY_R;
          const tgtZ = isS ? elevS : elevR;
          const outD = 300;
          const stPt = { x: Math.round(wp.x + (wp.dirX || 0) * outD), y: Math.round(wp.y + (wp.dirY || 0) * outD) };
          const exitFirst = Array.isArray(nz.exitOptions) && nz.exitOptions[0] === 'bottom' ? 'bottom' : 'top';
          const vertZ = exitFirst === 'bottom' ? Math.min(tgtZ, 200) : tgtZ;
          const tgtX = cduEndX(stPt.x, isS, cdu.x);
          const aStart = tgtX !== stPt.x ? { x: tgtX, y: stPt.y } : stPt;
          const path2d = routeAStar2D(aStart, { x: tgtX, y: tgtY }, obstacles, 250);
          while (path2d.length >= 3 && path2d[path2d.length - 1].y === tgtY && path2d[path2d.length - 2].y === tgtY) {
            path2d.pop();
          }
          const pts = [
            { x: Math.round(wp.x), y: Math.round(wp.y), z: Math.round(wp.z) },
            { x: stPt.x, y: stPt.y, z: Math.round(wp.z) },
            ...(vertZ !== Math.round(wp.z) ? [{ x: stPt.x, y: stPt.y, z: vertZ }] : []),
            ...(tgtX !== stPt.x ? [{ x: stPt.x, y: stPt.y, z: tgtZ }] : []),
            ...path2d.map(p => ({ x: p.x, y: p.y, z: tgtZ })),
          ];
          pipes.push({
            id: _uid('pipe'), type: 'pipe', x: pts[0].x, y: pts[0].y, w: 1, d: 1, h: 1, rot: 0, floor: floorId,
            label: `${nz.role}-${cdu.label || cdu.id}`, pipeType: isS ? 'tcs_s' : 'tcs_r',
            diamMm: nz.dnMm, elevation: tgtZ, autoRoute: true, startRef: { objId: cdu.id }, points: pts,
          });
          if (isS) cduHasS = true; else cduHasR = true;
        }
        if (cduHasS && cduHasR) connectedCduIds.add(cdu.id);
      }

      // V3：依 X 欄位合併同欄的 HAC，共用一條分區主管，避免同 x/z 重疊
      const colMap = new Map();
      const findOrAddCol = (targetX) => {
        const rx = Math.round(targetX);
        for (const [k, c] of colMap) {
          if (Math.abs(c.x - rx) < 600) return c;
        }
        const c = { x: rx, racks: [] };
        colMap.set(rx, c);
        return c;
      };
      const seenRackIds = new Set();
      if (hall.hacs.length) {
        hall.hacs.forEach(h => {
          const hb = _bbox2d(h, 600);
          const grpRacks = hall.racks.filter(r => !seenRackIds.has(r.id) && r.x >= hb.minX && r.x <= hb.maxX && r.y >= hb.minY && r.y <= hb.maxY);
          if (!grpRacks.length) return;
          grpRacks.forEach(r => seenRackIds.add(r.id));
          findOrAddCol(h.x).racks.push(...grpRacks);
        });
      }
      const unassigned = hall.racks.filter(r => !seenRackIds.has(r.id));
      unassigned.forEach(r => {
        findOrAddCol(r.x).racks.push(r);
      });

      for (const [colKey, col] of colMap) {
        const colKw = col.racks.reduce((s, r) => s + Number(r.kw), 0);
        const colSz = (lpmPerKw > 0) ? SizingApi.sizeByFlow(colKw * lpmPerKw * 0.06, sizingOpts) : { ok: false };
        const subDn = colSz.ok ? colSz.dnMm : mainDn;
        const axisX_S = col.x - 150;
        const axisX_R = col.x + 150; // V3：供回管平面錯開 300 mm 不重疊
        const rYs = col.racks.map(r => {
          const rearPt = NozzlesApi.nozzleWorldPos(r, { face: 'rear', offsetX: 0, offsetY: (r.d || 1200) / 2, elevMm: (r.h || 2000) * 0.7 });
          return Math.round(rearPt.y) + ((rearPt.dirY || 1) >= 0 ? -200 : 200);
        });
        const rYsR = col.racks.map(r => {
          const rearPt = NozzlesApi.nozzleWorldPos(r, { face: 'rear', offsetX: 0, offsetY: (r.d || 1200) / 2, elevMm: (r.h || 2000) * 0.7 });
          return Math.round(rearPt.y) + ((rearPt.dirY || 1) >= 0 ? 200 : -200);
        });
        const rMinY = Math.min(...rYs), rMaxY = Math.max(...rYs);
        const rMinYR = Math.min(...rYsR), rMaxYR = Math.max(...rYsR);
        const farY_S = Math.abs(rMaxY - mainY_S) >= Math.abs(rMinY - mainY_S) ? rMaxY : rMinY;
        const farY_R = Math.abs(rMaxYR - mainY_R) >= Math.abs(rMinYR - mainY_R) ? rMaxYR : rMinYR;

        pipes.push({
          id: _uid('pipe'), type: 'pipe', x: axisX_S, y: mainY_S, w: 1, d: 1, h: 1, rot: 0, floor: floorId,
          label: `TCS-S-Sub-${hall.label}-${colKey}`, pipeType: 'tcs_s', diamMm: subDn, elevation: elevS, autoRoute: true,
          points: [{ x: axisX_S, y: mainY_S, z: elevS }, { x: axisX_S, y: farY_S, z: elevS }],
        });
        pipes.push({
          id: _uid('pipe'), type: 'pipe', x: axisX_R, y: mainY_R, w: 1, d: 1, h: 1, rot: 0, floor: floorId,
          label: `TCS-R-Sub-${hall.label}-${colKey}`, pipeType: 'tcs_r', diamMm: subDn, elevation: elevR, autoRoute: true,
          points: [{ x: axisX_R, y: mainY_R, z: elevR }, { x: axisX_R, y: farY_R, z: elevR }],
        });

        // V5：每個液冷機櫃從背面（熱通道側）接管
        for (const r of col.racks) {
          const rNozs = NozzlesApi.getEffectiveNozzles(r, equipDefaults);
          const rearS = rNozs.find(n => n.role === 'TCS-S')
            ? NozzlesApi.nozzleWorldPos(r, rNozs.find(n => n.role === 'TCS-S'))
            : NozzlesApi.nozzleWorldPos(r, { face: 'rear', offsetX: -100, offsetY: (r.d || 1200) / 2, elevMm: Math.round((r.h || 2000) * 0.7) });
          const rearR = rNozs.find(n => n.role === 'TCS-R')
            ? NozzlesApi.nozzleWorldPos(r, rNozs.find(n => n.role === 'TCS-R'))
            : NozzlesApi.nozzleWorldPos(r, { face: 'rear', offsetX: 100, offsetY: (r.d || 1200) / 2, elevMm: Math.round((r.h || 2000) * 0.7) });
          const rSz = (lpmPerKw > 0) ? SizingApi.sizeByFlow(Number(r.kw) * lpmPerKw * 0.06, sizingOpts) : { ok: false };
          const rDn = rSz.ok ? Math.max(50, rSz.dnMm) : 50;

          const syOff = Math.round(rearS.y) + ((rearS.dirY || 1) >= 0 ? -200 : 200);
          pipes.push({
            id: _uid('pipe'), type: 'pipe', x: axisX_S, y: syOff, w: 1, d: 1, h: 1, rot: 0, floor: floorId,
            label: `TCS-S-${r.label || r.id}`, pipeType: 'tcs_s', diamMm: rDn, elevation: elevS, autoRoute: true, endRef: { objId: r.id },
            points: [
              { x: axisX_S, y: syOff, z: elevS },
              { x: Math.round(rearS.x), y: syOff, z: elevS },
              { x: Math.round(rearS.x), y: Math.round(rearS.y), z: elevS },
              { x: Math.round(rearS.x), y: Math.round(rearS.y), z: Math.round(rearS.z) },
            ],
          });
          const ryOff = Math.round(rearR.y) + ((rearR.dirY || 1) >= 0 ? 200 : -200);
          pipes.push({
            id: _uid('pipe'), type: 'pipe', x: axisX_R, y: ryOff, w: 1, d: 1, h: 1, rot: 0, floor: floorId,
            label: `TCS-R-${r.label || r.id}`, pipeType: 'tcs_r', diamMm: rDn, elevation: elevR, autoRoute: true, endRef: { objId: r.id },
            points: [
              { x: axisX_R, y: ryOff, z: elevR },
              { x: Math.round(rearR.x), y: ryOff, z: elevR },
              { x: Math.round(rearR.x), y: Math.round(rearR.y), z: elevR },
              { x: Math.round(rearR.x), y: Math.round(rearR.y), z: Math.round(rearR.z) },
            ],
          });
          connectedRacks++;
        }
      }
    }

    const unconnectedCdus = cdus.filter(c => !connectedCduIds.has(c.id)).map(c => c.label || c.id);
    const failedRacks = Math.max(0, racks.length - connectedRacks);
    const existingKept = floorObjs.filter(x => !(x.autoRoute && !x.userEdited));
    const checkRes = checkPiping([...existingKept, ...pipes], { criteria: crit, equipDefaults });

    // V4：ok 必須同時滿足死路=0、碰撞=0、系統不符=0、未接設備=0
    const strictOk = checkRes.ok && failedRacks === 0 && unconnectedCdus.length === 0;
    return {
      ok: strictOk,
      missing: [],
      pipes,
      decisions,
      report: {
        connectedRacks,
        failedRacks,
        connectedCdus: connectedCduIds.size,
        unconnectedCdus,
        deadEnds: checkRes.deadEnds.length,
        collisions: checkRes.collisionCounts,
        roleMismatches: checkRes.roleMismatches.length,
        sizeMismatches: checkRes.sizeMismatches.length,
        insulationWarning: checkRes.insulationWarning || null,
        missing: [],
      },
    };
  }

  const STD_OD_MM = {
    25: 33.4, 32: 42.2, 40: 48.3, 50: 60.3, 65: 73.0, 80: 88.9,
    100: 114.3, 125: 141.3, 150: 168.3, 200: 219.1, 250: 273.1,
    300: 323.9, 350: 355.6, 400: 406.4, 450: 457.2, 500: 508.0, 600: 609.6,
  };

  function _pipeEffRadius(p, criteria) {
    const dn = Number(p.diamMm || p.dnMm) || 100;
    const od = STD_OD_MM[dn] || dn;
    const pt = String(p.pipeType || '').toLowerCase();
    const insMap = criteria?.insulationMm || {};
    let ins = 0;
    if (pt.startsWith('tcs')) ins = Number(insMap.tcs) || 0;
    else if (pt.startsWith('htfw')) ins = Number(insMap.htfw) || 0;
    else if (pt.startsWith('mtfw')) ins = Number(insMap.mtfw) || 0;
    else if (pt.startsWith('cw') || pt.startsWith('cdw')) ins = Number(insMap.cw) || 0;
    return { rOd: od / 2, insMm: ins, effR: od / 2 + ins };
  }

  function checkPiping(objects, opts) {
    const o = opts || {};
    const crit = o.criteria || null;
    const clearPipe = Number(crit?.clearances?.pipeToPipeMm) || 0;
    const clearEquip = Number(crit?.clearances?.pipeToEquipMm) || 0;
    const clearHac = Number(crit?.clearances?.pipeToHacMm) || 0;
    const objs = objects || [];
    const pipes = objs.filter(x => x && x.type === 'pipe' && Array.isArray(x.points) && x.points.length >= 2);
    const equips = objs.filter(x => x && !['pipe', 'cable_tray', 'busway', 'duct', 'hot_contain', 'room', 'zone', 'dim', 'note', 'cut', 'reducer', 'raised_floor', 'perf_tile', 'ramp', 'step'].includes(x.type));
    const raisedFloors = objs.filter(x => x && x.type === 'raised_floor');
    const hacs = objs.filter(x => x && x.type === 'hot_contain');
    const reducers = objs.filter(x => x && x.type === 'reducer');
    const equipBoxes = equips.map(e => ({ obj: e, box: _bbox2d(e, 0) }));
    const hacBoxes = hacs.map(h => ({ obj: h, box: _bbox2d(h, 0) }));

    let missingIns = false;
    const pipeRadii = new Map();
    for (const p of pipes) {
      const rr = _pipeEffRadius(p, crit);
      if (rr.insMm <= 0) missingIns = true;
      pipeRadii.set(p.id, rr);
    }
    const insulationWarning = (pipes.length && missingIns) ? '⚠ 未含保溫（以裸管計算）' : null;

    const deadEnds = [];
    const ptToSegDist2D = (px, py, a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      if (len2 === 0) return Math.hypot(px - a.x, py - a.y);
      const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
      return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
    };
    const segSegDist2D = (a1, a2, b1, b2) => {
      const ccw = (p, q, r) => (r.y - p.y) * (q.x - p.x) > (q.y - p.y) * (r.x - p.x);
      if (ccw(a1, b1, b2) !== ccw(a2, b1, b2) && ccw(a1, a2, b1) !== ccw(a1, a2, b2)) return 0;
      return Math.min(
        ptToSegDist2D(a1.x, a1.y, b1, b2), ptToSegDist2D(a2.x, a2.y, b1, b2),
        ptToSegDist2D(b1.x, b1.y, a1, a2), ptToSegDist2D(b2.x, b2.y, a1, a2)
      );
    };

    for (const p of pipes) {
      const ends = [p.points[0], p.points[p.points.length - 1]];
      for (let ei = 0; ei < ends.length; ei++) {
        const ep = ends[ei];
        const pz = ep.z != null ? ep.z : (p.elevation || 0);
        if (p.isRiser && ei === 0) continue; // 跨樓層立管起點接其他樓層，非死路
        const onEquip = equipBoxes.some(({ box }) =>
          ep.x >= box.minX - 350 && ep.x <= box.maxX + 350 &&
          ep.y >= box.minY - 350 && ep.y <= box.maxY + 350 &&
          pz >= box.minZ - 350 && pz <= box.maxZ + 500
        );
        if (onEquip) continue;
        const onOtherPipe = pipes.some(op => {
          if (op.id === p.id) return false;
          if ((op.pipeType || '') !== (p.pipeType || '')) return false;
          for (let i = 0; i < op.points.length - 1; i++) {
            const a = op.points[i], b = op.points[i + 1];
            const az = a.z != null ? a.z : (op.elevation || 0);
            const bz = b.z != null ? b.z : (op.elevation || 0);
            if (pz < Math.min(az, bz) - 350 || pz > Math.max(az, bz) + 350) continue;
            if (ptToSegDist2D(ep.x, ep.y, a, b) <= 350) return true;
          }
          return false;
        });
        if (!onOtherPipe) deadEnds.push({ pipeId: p.id, label: p.label || p.id, x: ep.x, y: ep.y, z: pz });
      }
    }

    const collisions = [];
    // W1：檢查管與管碰撞（含同軸重疊與交叉，依管外徑 + 保溫 + 淨距計算）
    const pipeBoxes = pipes.map(p => {
      const rr = pipeRadii.get(p.id);
      const pad = rr.effR + clearPipe;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const pt of p.points) {
        const pz = pt.z != null ? pt.z : (p.elevation || 0);
        if (pt.x < minX) minX = pt.x; if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y; if (pt.y > maxY) maxY = pt.y;
        if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
      }
      return { p, effR: rr.effR, minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad, minZ: minZ - pad, maxZ: maxZ + pad };
    });
    const endTouchesPipe = (ep, pz, op, tol) => {
      for (let k = 0; k < op.points.length - 1; k++) {
        const a = op.points[k], b = op.points[k + 1];
        const az = a.z != null ? a.z : (op.elevation || 0);
        const bz = b.z != null ? b.z : (op.elevation || 0);
        if (pz < Math.min(az, bz) - tol || pz > Math.max(az, bz) + tol) continue;
        if (ptToSegDist2D(ep.x, ep.y, a, b) <= tol) return true;
      }
      return false;
    };
    for (let i = 0; i < pipeBoxes.length; i++) {
      const b1 = pipeBoxes[i], p1 = b1.p;
      for (let j = i + 1; j < pipeBoxes.length; j++) {
        const b2 = pipeBoxes[j], p2 = b2.p;
        if (b1.maxX < b2.minX || b1.minX > b2.maxX || b1.maxY < b2.minY || b1.minY > b2.maxY || b1.maxZ < b2.minZ || b1.minZ > b2.maxZ) continue;
        // 同系統端點三通／接續不算碰撞
        if ((p1.pipeType || '') === (p2.pipeType || '')) {
          const tol = Math.max(b1.effR, b2.effR) + 50;
          const e1s = p1.points[0], e1e = p1.points[p1.points.length - 1];
          const e2s = p2.points[0], e2e = p2.points[p2.points.length - 1];
          const z1s = e1s.z != null ? e1s.z : (p1.elevation || 0), z1e = e1e.z != null ? e1e.z : (p1.elevation || 0);
          const z2s = e2s.z != null ? e2s.z : (p2.elevation || 0), z2e = e2e.z != null ? e2e.z : (p2.elevation || 0);
          if (endTouchesPipe(e1s, z1s, p2, tol) || endTouchesPipe(e1e, z1e, p2, tol) || endTouchesPipe(e2s, z2s, p1, tol) || endTouchesPipe(e2e, z2e, p1, tol)) {
            // 若兩者共線重疊仍須攔截（V3）
            let coaxialOverlap = false;
            for (let s = 0; s < p1.points.length - 1 && !coaxialOverlap; s++) {
              const a1 = p1.points[s], a2 = p1.points[s + 1];
              const az = a1.z != null ? a1.z : (p1.elevation || 0);
              if (Math.abs(az - (a2.z != null ? a2.z : (p1.elevation || 0))) >= 20) continue;
              for (let t = 0; t < p2.points.length - 1; t++) {
                const c1 = p2.points[t], c2 = p2.points[t + 1];
                const cz = c1.z != null ? c1.z : (p2.elevation || 0);
                if (Math.abs(cz - (c2.z != null ? c2.z : (p2.elevation || 0))) >= 20) continue;
                if (Math.abs(az - cz) > b1.effR + b2.effR + clearPipe) continue;
                if (Math.abs(a1.x - a2.x) < 20 && Math.abs(c1.x - c2.x) < 20 && Math.abs(a1.x - c1.x) < b1.effR + b2.effR + clearPipe) {
                  if (Math.min(Math.max(a1.y, a2.y), Math.max(c1.y, c2.y)) - Math.max(Math.min(a1.y, a2.y), Math.min(c1.y, c2.y)) > 50) coaxialOverlap = true;
                }
                if (Math.abs(a1.y - a2.y) < 20 && Math.abs(c1.y - c2.y) < 20 && Math.abs(a1.y - c1.y) < b1.effR + b2.effR + clearPipe) {
                  if (Math.min(Math.max(a1.x, a2.x), Math.max(c1.x, c2.x)) - Math.max(Math.min(a1.x, a2.x), Math.min(c1.x, c2.x)) > 50) coaxialOverlap = true;
                }
              }
            }
            if (!coaxialOverlap) continue;
            collisions.push({ kind: 'pipePipe', aId: p1.id, bId: p2.id, aLabel: p1.label || p1.id, bLabel: p2.label || p2.id });
            continue;
          }
        }
        const needDist = b1.effR + b2.effR + clearPipe;
        let hit = false;
        for (let s = 0; s < p1.points.length - 1 && !hit; s++) {
          const a1 = p1.points[s], a2 = p1.points[s + 1];
          const az1 = a1.z != null ? a1.z : (p1.elevation || 0), az2 = a2.z != null ? a2.z : (p1.elevation || 0);
          for (let t = 0; t < p2.points.length - 1; t++) {
            const c1 = p2.points[t], c2 = p2.points[t + 1];
            const cz1 = c1.z != null ? c1.z : (p2.elevation || 0), cz2 = c2.z != null ? c2.z : (p2.elevation || 0);
            if (Math.max(az1, az2) + needDist <= Math.min(cz1, cz2) || Math.min(az1, az2) - needDist >= Math.max(cz1, cz2)) continue;
            if (segSegDist2D(a1, a2, c1, c2) < needDist) { hit = true; break; }
          }
        }
        if (hit) collisions.push({ kind: 'pipePipe', aId: p1.id, bId: p2.id, aLabel: p1.label || p1.id, bLabel: p2.label || p2.id });
      }
    }

    // 管與設備 (pipeEquip) ＋ 管與 HAC (pipeHac)；穿牆另列 penetrations（V1.9f）
    const penetrations = [];
    const NozzlesApi = root.Nozzles || (typeof require === 'function' ? require('./nozzles.js') : null);
    for (const p of pipes) {
      const rr = pipeRadii.get(p.id);
      const isTcs = /^tcs_/i.test(p.pipeType || '');
      const linked = new Set([p.startRef?.objId, p.endRef?.objId].filter(Boolean).map(String));
      const padE = rr.effR + clearEquip;
      const padH = rr.effR + clearHac;
      for (let i = 0; i < p.points.length - 1; i++) {
        const a = p.points[i], b = p.points[i + 1];
        const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
        const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
        const az = a.z != null ? a.z : (p.elevation || 0);
        const bz = b.z != null ? b.z : (p.elevation || 0);
        const minZ = Math.min(az, bz), maxZ = Math.max(az, bz);
        for (const { obj: eq, box } of equipBoxes) {
          if (linked.has(String(eq.id))) continue;
          if (eq.type === 'wall') {
            // V1.9f：牆用精確判定，穿牆列入套管清單、不算碰撞
            if (!(maxX + padE > box.minX && minX - padE < box.maxX && maxY + padE > box.minY && minY - padE < box.maxY)) continue;
            const wc = classifyWallCrossing(a, b, az, bz, rr.effR, eq, clearEquip);
            if (wc.kind === 'penetration') {
              penetrations.push({
                pipeId: p.id, pipeLabel: p.label || p.id, pipeType: p.pipeType || '',
                dnMm: Number(p.diamMm || p.dnMm) || null, odMm: Math.round(rr.rOd * 2 * 10) / 10, insMm: rr.insMm,
                needOdMm: Math.round(rr.effR * 2 * 10) / 10,
                wallId: eq.id, wallLabel: eq.label || eq.id,
                x: Math.round(wc.x), y: Math.round(wc.y), z: Math.round(wc.z),
              });
            } else if (wc.kind === 'clash') {
              collisions.push({ kind: 'pipeEquip', aId: p.id, aLabel: p.label || p.id, bId: eq.id, bLabel: eq.label || eq.id });
              linked.add(String(eq.id));
            }
            continue;
          }
          if (maxX + padE > box.minX && minX - padE < box.maxX && maxY + padE > box.minY && minY - padE < box.maxY && maxZ + padE > box.minZ && minZ - padE < box.maxZ) {
            collisions.push({ kind: 'pipeEquip', aId: p.id, aLabel: p.label || p.id, bId: eq.id, bLabel: eq.label || eq.id });
            linked.add(String(eq.id)); // 每對管-設備只報一次
          }
        }
        if (!isTcs) {
          for (const { obj: h, box } of hacBoxes) {
            if (maxX + padH > box.minX && minX - padH < box.maxX && maxY + padH > box.minY && minY - padH < box.maxY && maxZ + padH > box.minZ && minZ - padH < box.maxZ) {
              collisions.push({ kind: 'pipeHac', aId: p.id, aLabel: p.label || p.id, bId: h.id, bLabel: h.label || h.id });
              break;
            }
          }
        }
      }
    }

    const allNozzleWarnings = NozzlesApi ? NozzlesApi.validateNozzleConnections(objs, o.equipDefaults) : [];
    const roleMismatches = allNozzleWarnings.filter(w => w.kind === 'role_mismatch');
    const sizeMismatches = allNozzleWarnings.filter(w => {
      if (w.kind !== 'dn_mismatch') return false;
      const pipeObj = pipes.find(p => p.id === w.pipeId);
      if (pipeObj?.hasReducer) return false;
      if (pipeObj && reducers.some(rd => Math.hypot((rd.x || 0) - (pipeObj.x || 0), (rd.y || 0) - (pipeObj.y || 0)) < 350)) return false;
      return true;
    });
    const collisionCounts = {
      pipePipe: collisions.filter(c => c.kind === 'pipePipe').length,
      pipeEquip: collisions.filter(c => c.kind === 'pipeEquip').length,
      pipeHac: collisions.filter(c => c.kind === 'pipeHac').length,
    };

    // V1.9d Phase 7：高架地板下配管淨空與穿出邊界檢查
    const _ptInRf = (x, y, rf) => {
      if (Array.isArray(rf.points) && rf.points.length >= 3) {
        let inside = false;
        const pts = rf.points;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi)) inside = !inside;
        }
        return inside;
      }
      const rad = -(rf.rot || 0) * Math.PI / 180;
      const dx = x - rf.x, dy = y - rf.y;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      return Math.abs(lx) <= (rf.w || 0) / 2 && Math.abs(ly) <= (rf.d || 0) / 2;
    };
    const _findRf = (x, y, floor) => raisedFloors.find(rf =>
      (rf.floor == null || floor == null || String(rf.floor) === String(floor)) && _ptInRf(x, y, rf)
    ) || null;

    const subfloorClearanceErrors = [];
    const subfloorBoundaryErrors = [];
    let missingRfThickness = false;
    for (const p of pipes) {
      const rr = pipeRadii.get(p.id);
      for (let i = 0; i < p.points.length - 1; i++) {
        const a = p.points[i], b = p.points[i + 1];
        const az = a.z != null ? a.z : (p.elevation || 0);
        const bz = b.z != null ? b.z : (p.elevation || 0);
        const segMinZ = Math.min(az, bz), segMaxZ = Math.max(az, bz);
        const rfA = _findRf(a.x, a.y, p.floor);
        const rfB = _findRf(b.x, b.y, p.floor);
        const rf = rfA || rfB;
        if (!rf || !(rf.heightMm > 0)) continue;
        const isSub = (p.routingLayer === 'subfloor') || (segMinZ < rf.heightMm);
        if (!isSub) continue;

        // 邊界檢查：地板下水平管不可穿出高架地板邊界（須經立管上升）
        const horizLen = Math.hypot(b.x - a.x, b.y - a.y);
        if (horizLen > 50 && (!rfA || !rfB) && segMaxZ < rf.heightMm) {
          subfloorBoundaryErrors.push({
            pipeId: p.id, label: p.label || p.id, rfLabel: rf.label || rf.id,
            reason: '地板下管線不可水平穿出高架地板邊界（須於區內立管上升）',
          });
        }

        // 淨空檢查：水平段不可超過地板下可用淨高
        if (Math.abs(az - bz) < 50 && segMaxZ < rf.heightMm) {
          if (!(rf.thicknessMm > 0)) missingRfThickness = true;
          const availTop = rf.heightMm - (rf.thicknessMm || 0) - clearPipe;
          const pipeTop = segMaxZ + rr.effR;
          const pipeBot = segMinZ - rr.effR;
          if (pipeTop > availTop || pipeBot < 0) {
            subfloorClearanceErrors.push({
              pipeId: p.id, label: p.label || p.id, rfLabel: rf.label || rf.id,
              pipeTopMm: Math.round(pipeTop), availTopMm: Math.round(availTop),
            });
          }
        }
      }
    }

    return {
      ok: deadEnds.length === 0 && collisions.length === 0 && roleMismatches.length === 0 && sizeMismatches.length === 0 && subfloorClearanceErrors.length === 0 && subfloorBoundaryErrors.length === 0,
      deadEnds,
      collisions,
      collisionCounts,
      penetrations,
      penetrationNote: penetrations.length ? '套管尺寸未計算（無出處）；防火區劃牆的防火填塞請相關專業另行審查' : null,
      roleMismatches,
      sizeMismatches,
      insulationWarning,
      subfloorClearanceErrors,
      subfloorBoundaryErrors,
      subfloorThicknessWarning: missingRfThickness ? '⚠ 高架地板未填面板厚度（以淨高計算）' : null,
      pedestalNote: raisedFloors.length ? '基座僅供示意（未檢查基座碰撞）' : null,
    };
  }

  function routeHtfwMtfw(objects, opts) {
    const o = opts || {};
    const loopType = String(o.loopType || 'HTFW').toUpperCase();
    const isHt = loopType === 'HTFW';
    const targetFloor = o.floor != null ? o.floor : 0;
    const sourceFloor = o.sourceFloor != null ? o.sourceFloor : targetFloor;
    const equipDefaults = o.equipDefaults || null;
    const NozzlesApi = root.Nozzles || (typeof require === 'function' ? require('./nozzles.js') : null);
    const SizingApi = root.PipeSizing || (typeof require === 'function' ? require('./pipe_sizing.js') : null);
    const LoopsApi = root.PipingLoops || (typeof require === 'function' ? require('./piping_loops.js') : null);

    const critCheck = LoopsApi ? LoopsApi.checkCriteriaReadiness(o.criteria, loopType) : { ok: true, missing: [] };
    if (!critCheck.ok) return { ok: false, missing: critCheck.missing.map(m => ({ id: 'criteria', label: '準則表', reason: m })), pipes: [] };
    if (String(sourceFloor) !== String(targetFloor) && (!o.riserPos || typeof o.riserPos.x !== 'number' || typeof o.riserPos.y !== 'number')) {
      return { ok: false, missing: [{ id: 'riser', label: '跨樓層立管', reason: '缺少使用者指定之豎井位置 (riserPos)，引擎不自行尋找' }], pipes: [] };
    }

    const crit = LoopsApi.normalizeCriteria(o.criteria);
    const ptS = isHt ? 'htfw_s' : 'mtfw_s';
    const ptR = isHt ? 'htfw_r' : 'mtfw_r';
    const elevS = Number(crit.elevations[ptS]);
    const elevR = Number(crit.elevations[ptR]);
    const floorObjs = (objects || []).filter(x => x && (x.floor == null || String(x.floor) === String(targetFloor)));
    const targets = floorObjs.filter(x => isHt ? x.type === 'cdu' : (x.type === 'crac' || x.type === 'fanwall'));
    const missing = [];
    const ready = NozzlesApi.checkAutoRouteReadiness(targets, equipDefaults);
    if (!ready.ready) missing.push(...ready.missing);
    targets.forEach(t => { if (!(Number(t.kw || t.coolingKw || t.powerKw) > 0)) missing.push({ id: t.id, label: t.label || t.id, reason: '缺少設備容量 kW' }); });
    if (!targets.length) missing.push({ id: loopType, label: loopType, reason: `目前樓層沒有 ${loopType} 用戶設備` });
    if (missing.length) return { ok: false, missing, pipes: [] };

    const obstacles = floorObjs
      .filter(x => !['pipe', 'cable_tray', 'busway', 'duct', 'room', 'zone', 'dim', 'note', 'cut', 'raised_floor', 'perf_tile', 'ramp', 'step'].includes(x.type))
      .map(x => _bbox2d(x, crit.clearances.pipeToEquipMm || 0));

    const totalKw = targets.reduce((s, t) => s + Number(t.kw || t.coolingKw || t.powerKw), 0);
    const sz = SizingApi.sizeByLoad(totalKw, 10, { fluid: 'water', maxFrictionPaM: crit.maxFrictionPaM, velocityTiers: crit.velocityTiers, maxVelocityMs: crit.maxVelocityMs });
    if (!sz.ok) return { ok: false, missing: [{ id: loopType, label: loopType, reason: sz.warning }], pipes: [] };

    const pipes = [];
    const xs = targets.map(t => t.x);
    const minX = Math.round(Math.min(...xs)), maxX = Math.round(Math.max(...xs));
    const avgY = Math.round(targets.reduce((s, t) => s + t.y, 0) / targets.length);
    const mainY_S = Math.round((avgY - 1900) / 250) * 250, mainY_R = mainY_S + 500;
    const branchPipes = [];
    const sXs = [], rXs = [];
    const riserObs = [...obstacles];
    let rxS = null, rxR = null;
    if (String(sourceFloor) !== String(targetFloor) && o.riserPos) {
      const rx = Math.round(o.riserPos.x), ry = Math.round(o.riserPos.y);
      rxS = rx - 250; rxR = rx + 250;
      sXs.push(rxS); rXs.push(rxR);
      riserObs.push({ minX: rxS - 450, maxX: rxS + 450, minY: ry - 450, maxY: ry + 450 });
      riserObs.push({ minX: rxR - 450, maxX: rxR + 450, minY: ry - 450, maxY: ry + 450 });
    }

    for (const t of targets) {
      const nozs = NozzlesApi.getEffectiveNozzles(t, equipDefaults);
      for (const nz of nozs) {
        const expectedRoleS = isHt ? 'FWS-S' : 'MTFW-S';
        const expectedRoleR = isHt ? 'FWS-R' : 'MTFW-R';
        if (nz.role !== expectedRoleS && nz.role !== expectedRoleR && nz.role !== 'HTFW-S' && nz.role !== 'HTFW-R') continue;
        const isS = nz.role.endsWith('-S');
        const wp = NozzlesApi.nozzleWorldPos(t, nz);
        const tgtY = isS ? mainY_S : mainY_R;
        const tgtZ = isS ? elevS : elevR;
        const outD = isS ? 300 : 600;
        const stPt = { x: Math.round(wp.x + (wp.dirX || 0) * outD), y: Math.round(wp.y + (wp.dirY || 0) * outD) };
        const path2d = routeAStar2D(stPt, { x: stPt.x, y: tgtY }, riserObs, 250);
        while (path2d.length >= 3 && path2d[path2d.length - 1].y === tgtY && path2d[path2d.length - 2].y === tgtY) {
          path2d.pop();
        }
        const pts = [
          { x: Math.round(wp.x), y: Math.round(wp.y), z: Math.round(wp.z) },
          { x: stPt.x, y: stPt.y, z: Math.round(wp.z) },
          ...path2d.map(p => ({ x: p.x, y: p.y, z: tgtZ })),
        ];
        (isS ? sXs : rXs).push(pts[pts.length - 1].x);
        branchPipes.push({
          id: _uid('pipe'), type: 'pipe', x: pts[0].x, y: pts[0].y, w: 1, d: 1, h: 1, rot: 0, floor: targetFloor,
          label: `${nz.role}-${t.label || t.id}`, pipeType: isS ? ptS : ptR, diamMm: nz.dnMm, elevation: tgtZ, autoRoute: true, startRef: { objId: t.id }, points: pts,
        });
      }
    }

    if (sXs.length >= 2) {
      const sMin = Math.min(...sXs), sMax = Math.max(...sXs);
      if (sMax - sMin > 100) {
        pipes.push({
          id: _uid('pipe'), type: 'pipe', x: sMin, y: mainY_S, w: 1, d: 1, h: 1, rot: 0, floor: targetFloor,
          label: `${loopType}-S-Main`, pipeType: ptS, diamMm: sz.dnMm, elevation: elevS, autoRoute: true,
          points: [{ x: sMin, y: mainY_S, z: elevS }, { x: sMax, y: mainY_S, z: elevS }],
        });
      }
    }
    if (rXs.length >= 2) {
      const rMin = Math.min(...rXs), rMax = Math.max(...rXs);
      if (rMax - rMin > 100) {
        pipes.push({
          id: _uid('pipe'), type: 'pipe', x: rMin, y: mainY_R, w: 1, d: 1, h: 1, rot: 0, floor: targetFloor,
          label: `${loopType}-R-Main`, pipeType: ptR, diamMm: sz.dnMm, elevation: elevR, autoRoute: true,
          points: [{ x: rMin, y: mainY_R, z: elevR }, { x: rMax, y: mainY_R, z: elevR }],
        });
      }
    }

    if (rxS != null && o.riserPos) {
      const ry = Math.round(o.riserPos.y);
      pipes.push({
        id: _uid('pipe'), type: 'pipe', x: rxS, y: ry, w: 1, d: 1, h: 1, rot: 0, floor: targetFloor,
        label: `${loopType}-S-Riser`, pipeType: ptS, diamMm: sz.dnMm, elevation: elevS, autoRoute: true, isRiser: true,
        points: [{ x: rxS, y: ry, z: 0 }, { x: rxS, y: ry, z: elevS }, { x: rxS, y: mainY_S, z: elevS }],
      });
      pipes.push({
        id: _uid('pipe'), type: 'pipe', x: rxR, y: ry, w: 1, d: 1, h: 1, rot: 0, floor: targetFloor,
        label: `${loopType}-R-Riser`, pipeType: ptR, diamMm: sz.dnMm, elevation: elevR, autoRoute: true, isRiser: true,
        points: [{ x: rxR, y: ry, z: 0 }, { x: rxR, y: ry, z: elevR }, { x: rxR, y: mainY_R, z: elevR }],
      });
    }
    pipes.push(...branchPipes);

    const existingKept = floorObjs.filter(x => !(x.autoRoute && !x.userEdited));
    const checkRes = checkPiping([...existingKept, ...pipes], { criteria: crit, equipDefaults });
    return { ok: checkRes.ok, missing: [], pipes, report: { deadEnds: checkRes.deadEnds.length, collisions: checkRes.collisionCounts, roleMismatches: checkRes.roleMismatches.length, sizeMismatches: checkRes.sizeMismatches.length, insulationWarning: checkRes.insulationWarning || null } };
  }

  // V1.9c Phase 3：交換檔 v2（含規則文字、管口世界座標、障礙物、分區、機櫃與審核流程）
  function exportRoutingInput(objects, opts) {
    const o = opts || {};
    const floorId = o.floor ?? 0;
    const equipDefaults = o.equipDefaults || null;
    const NozzlesApi = root.Nozzles || (typeof require === 'function' ? require('./nozzles.js') : null);
    const floorObjs = (objects || []).filter(x => x && (x.floor == null || String(x.floor) === String(floorId)));

    const nozzles = [];
    floorObjs.forEach(eq => {
      if (['pipe', 'cable_tray', 'busway', 'duct', 'room', 'zone', 'dim', 'note', 'cut', 'hot_contain', 'raised_floor', 'perf_tile', 'ramp', 'step'].includes(eq.type)) return;
      const nozs = NozzlesApi ? NozzlesApi.getEffectiveNozzles(eq, equipDefaults) : [];
      nozs.forEach(nz => {
        const wp = NozzlesApi.nozzleWorldPos(eq, nz);
        nozzles.push({ equipId: eq.id, equipLabel: eq.label || eq.type, equipType: eq.type, nozzleId: nz.id, role: nz.role, dnMm: nz.dnMm, face: nz.face, worldPos: wp });
      });
    });

    const obstacles = floorObjs
      .filter(x => !['pipe', 'cable_tray', 'busway', 'duct', 'room', 'zone', 'dim', 'note', 'cut', 'raised_floor', 'perf_tile', 'ramp', 'step'].includes(x.type))
      .map(x => ({
        id: x.id, label: x.label || x.type, type: x.type,
        bbox: _bbox2d(x, 0),
        obstacleFor: x.type === 'hot_contain' ? ['HTFW', 'MTFW', 'CW'] : ['TCS', 'HTFW', 'MTFW', 'CW'],
      }));

    const racks = floorObjs
      .filter(x => x.type === 'rack' && x.cooling !== 'air')
      .map(r => ({
        id: r.id, label: r.label || r.id, kw: r.kw || null, cooling: r.cooling || 'liquid',
        rearPos: NozzlesApi ? NozzlesApi.nozzleWorldPos(r, { face: 'rear', offsetX: 0, offsetY: (r.d || 1200) / 2, elevMm: Math.round((r.h || 2000) * 0.7) }) : null,
      }));

    const cdus = floorObjs.filter(x => x.type === 'cdu');
    const hacs = floorObjs.filter(x => x.type === 'hot_contain');
    const cduGroups = _groupByHall(floorObjs, cdus, hacs, floorObjs.filter(x => x.type === 'rack' && x.cooling !== 'air'))
      .map(g => ({ id: g.id, label: g.label, cduIds: g.cdus.map(c => c.id), hacIds: g.hacs.map(h => h.id), rackIds: g.racks.map(r => r.id) }));

    return {
      schema: 'aidc-auto-route-input',
      version: 2,
      exportedAt: new Date().toISOString(),
      floor: floorId,
      criteria: o.criteria || null,
      rules: [
        '1. TCS 主管依 CDU 群組（資料廳）各自產生，不可跨廳。',
        '2. TCS 分區主管走在 HAC 熱通道內（HAC 對 TCS 不算障礙物），同欄多個 HAC 共用一條或錯開，不可重疊。',
        '3. 機櫃接管一律從背面（熱通道側 rearPos）接管，不可接在中心點。',
        '4. 高程與淨距等配置決定寫入 decisions[]（含 key, value, unit, reason, basedOn）。',
        '5. 不可編造 PG25 物性或保溫厚度；缺值時僅做拓樸並於報告標明。',
      ],
      nozzles,
      obstacles,
      zones: floorObjs.filter(x => x.type === 'room' || x.type === 'zone').map(z => ({ id: z.id, label: z.label || z.type, type: z.type, bbox: _bbox2d(z, 0) })),
      raisedFloors: floorObjs.filter(x => x.type === 'raised_floor').map(rf => ({
        id: rf.id, label: rf.label || '高架地板', x: rf.x, y: rf.y, w: rf.w, d: rf.d, rot: rf.rot || 0,
        points: rf.points || null, heightMm: rf.heightMm ?? null, gridMm: rf.gridMm ?? null, thicknessMm: rf.thicknessMm ?? null,
      })),
      racks,
      loops: o.loops || [],
      cduGroups,
    };
  }

  function importRoutingResult(rawJson, existingObjects, opts) {
    const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    if (!parsed || !Array.isArray(parsed.pipes)) {
      return { ok: false, error: '無效的配管交換檔：缺少 pipes 陣列', pipes: [], decisions: [] };
    }
    const checkRes = checkPiping([...(existingObjects || []), ...parsed.pipes], opts);
    if (!checkRes.ok) {
      return { ok: false, error: '匯入配管未通過 V4 檢查（存在死路、碰撞或系統不符），已拒絕寫入', check: checkRes, pipes: [], decisions: parsed.decisions || [] };
    }
    return { ok: true, pipes: parsed.pipes, decisions: Array.isArray(parsed.decisions) ? parsed.decisions : [], report: parsed.report || null, check: checkRes };
  }

  const AutoRoute = { routeAStar2D, routeTcsV2, routeHtfwMtfw, checkPiping, exportRoutingInput, importRoutingResult, classifyWallCrossing, wallZRange };
  root.AutoRoute = AutoRoute;
  if (typeof module !== 'undefined' && module.exports) module.exports = AutoRoute;
})(typeof window !== 'undefined' ? window : globalThis);
