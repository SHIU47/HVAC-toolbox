// ── 即時佈局規則驗證與 BIM 衝突檢測 (Layout Rule & BIM Clash Detection) ────────
// 支援實體碰撞 (Hard Clash)、維運淨空衝突 (Soft Clash / Clearance Validation)、
// 門前逃生淨空、高架管線碰撞、冷熱通道寬度及機架面對面最小間距。
// 提供精確衝突座標與工程修改建議。

const Validation = (() => {

  // 淨距數值與出處集中在 assumptions.js
  const DOOR_CLEARANCE_MM = assume('doorClearanceMm');
  const AISLE_MIN_MM = { cold: assume('coldAisleMinMm'), hot: assume('hotAisleMinMm') };
  const RACK_FACING_MIN_MM = assume('rackFacingMinMm');
  const RACK_FRONT_CLEARANCE_MM = assume('rackFrontClearanceMm');

  const _effAABB = effAABB;
  const _overlap = aabbOverlap;
  const _frontVec = frontVec;

  // 1. 門前逃生淨空檢查
  function _checkDoorClearance(objects) {
    const doors = objects.filter(o => o.type === 'door');
    const violations = [];
    doors.forEach(door => {
      const f = _frontVec(door);
      const box = _effAABB(door);
      let zone;
      if (Math.abs(f.y) > 0.5) {
        const y0 = f.y < 0 ? box.y1 - DOOR_CLEARANCE_MM : box.y2;
        zone = { x1: box.x1, x2: box.x2, y1: y0, y2: y0 + DOOR_CLEARANCE_MM };
      } else {
        const x0 = f.x < 0 ? box.x1 - DOOR_CLEARANCE_MM : box.x2;
        zone = { x1: x0, x2: x0 + DOOR_CLEARANCE_MM, y1: box.y1, y2: box.y2 };
      }
      objects
        .filter(o => !sameId(o.id, door.id) && !NON_SOLID_TYPES.includes(o.type))
        .filter(o => _overlap(zone, _effAABB(o)))
        .forEach(o => violations.push({
          doorId: door.id,
          blockerId: o.id,
          coords: { x: o.x, y: o.y },
          message: `設備阻擋門前淨空範圍（需保留 ≥ ${(DOOR_CLEARANCE_MM/1000).toFixed(1)}m 逃生動線）`,
          suggestion: '請將阻擋設備移出門前扇形開口與通道區域',
        }));
    });
    return violations;
  }

  // 2. 管線／走線架／設備碰撞（V1.3：平面＋標高一起比對）
  //   - 標高以「所在樓層樓板」起算；管線 elevation＝管中心，未設（0）的管線不納入、另列提示
  //   - 管線接到設備接管點（startRef/endRef）時，不跟該設備判碰撞
  //   - 管線彼此端點相接（分歧、接續）不算碰撞
  const CLASH_SKIP = new Set(['dim', 'note', 'zone', 'room', 'door', 'hot_contain', 'container20', 'container40', 'pipe']);
  const _lbl = o => o.label || getObjDef(o.type)?.label || o.type;
  function _objZ(o) {
    const h = o.h || getObjDef(o.type)?.defaultH || 2000;
    if (o.type === 'row_manifold' || o.type === 'valve') { const e = o.elevation || 0; return [e - h / 2, e + h / 2]; } // elevation＝管中心
    if (o.type === 'busduct' && !o.elevation) return null; // 未設高度的走線架不比對標高
    const e = o.elevation || 0;
    return [e, e + h];
  }
  function _pipeZ(p) {
    if (!(p.elevation > 0)) return null;
    const r = (p.diamMm || 100) / 2, zc = Math.max(p.elevation, r);
    return { z0: zc - r, z1: zc + r, zc, r };
  }
  const _zOverlap = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

  function _checkPipeClash(objects) {
    const clashes = [];
    const pipes = objects.filter(o => o.type === 'pipe' && Array.isArray(o.points) && o.points.length >= 2);
    const solids = objects.filter(o => !CLASH_SKIP.has(o.type));
    const noElev = pipes.filter(p => !_pipeZ(p));

    // 管線 vs 設備／走線架／歧管
    pipes.forEach(p => {
      const pz = _pipeZ(p);
      if (!pz) return;
      const linked = new Set([p.startRef?.objId, p.endRef?.objId].filter(Boolean).map(String));
      solids.forEach(o => {
        if (linked.has(String(o.id))) return;
        const oz = _objZ(o);
        if (!oz || !_zOverlap(pz.z0, pz.z1, oz[0], oz[1])) return;
        for (let i = 0; i < p.points.length - 1; i++) {
          if (distSegObb(p.points[i], p.points[i + 1], o) < pz.r) {
            clashes.push({
              a: p.id, b: o.id, coords: { x: o.x, y: o.y },
              message: `管線 ${_lbl(p)}（管中心離地 ${Math.round(pz.zc)} mm）穿過 ${_lbl(o)}（離地 ${Math.round(oz[0])}–${Math.round(oz[1])} mm）`,
              suggestion: '調整管線標高或路徑，或移動設備',
            });
            break;
          }
        }
      });
    });

    // 管線 vs 管線
    for (let i = 0; i < pipes.length; i++) {
      const a = pipes[i], az = _pipeZ(a);
      if (!az) continue;
      for (let j = i + 1; j < pipes.length; j++) {
        const b = pipes[j], bz = _pipeZ(b);
        if (!bz || Math.abs(az.zc - bz.zc) >= az.r + bz.r) continue;
        const ends = q => [q.points[0], q.points[q.points.length - 1]];
        // 端點落在另一條管線上（接續、三通分歧）→ 視為相接，不算碰撞
        const onPipe = (e, q) => q.points.some((pt, k) => k < q.points.length - 1 && distPointSeg(e, pt, q.points[k + 1]) <= Math.max(az.r, bz.r));
        const joined = ends(a).some(e => onPipe(e, b)) || ends(b).some(e => onPipe(e, a));
        if (joined) continue;
        let hit = null;
        for (let s = 0; s < a.points.length - 1 && !hit; s++) {
          for (let t = 0; t < b.points.length - 1 && !hit; t++) {
            if (distSegSeg(a.points[s], a.points[s + 1], b.points[t], b.points[t + 1]) < az.r + bz.r) {
              hit = { x: (a.points[s].x + a.points[s + 1].x) / 2, y: (a.points[s].y + a.points[s + 1].y) / 2 };
            }
          }
        }
        if (hit) clashes.push({
          a: a.id, b: b.id, coords: hit,
          message: `管線 ${_lbl(a)} 與 ${_lbl(b)} 交錯且標高重疊（管中心 ${Math.round(az.zc)} / ${Math.round(bz.zc)} mm）`,
          suggestion: '錯開兩管標高（至少兩管半徑和＋保溫與吊架空間），或改變路徑',
        });
      }
    }

    // 走線架彼此
    const ducts = objects.filter(o => o.type === 'busduct');
    for (let i = 0; i < ducts.length; i++) {
      for (let j = i + 1; j < ducts.length; j++) {
        if (!_overlap(_effAABB(ducts[i]), _effAABB(ducts[j]))) continue;
        const za = _objZ(ducts[i]), zb = _objZ(ducts[j]);
        if (za && zb && !_zOverlap(za[0], za[1], zb[0], zb[1])) continue;
        clashes.push({
          a: ducts[i].id, b: ducts[j].id,
          coords: { x: (ducts[i].x + ducts[j].x) / 2, y: (ducts[i].y + ducts[j].y) / 2 },
          message: (za && zb) ? '走線架／匯流排平面重疊且標高重疊' : '走線架／匯流排平面重疊（至少一組未設離地高度，無法比對標高）',
          suggestion: '錯開吊架標高，或調整路徑走向',
        });
      }
    }

    if (noElev.length) {
      clashes.push({
        a: noElev[0].id, b: noElev[0].id, coords: { x: noElev[0].points[0].x, y: noElev[0].points[0].y },
        message: `${noElev.length} 條管線未設離地高度（${noElev.slice(0, 3).map(_lbl).join('、')}${noElev.length > 3 ? '…' : ''}），未納入碰撞檢查`,
        suggestion: '在屬性面板填入「離地高度（管中心）」',
      });
    }
    return clashes;
  }

  // 3. 冷熱通道封閉寬度檢查
  function _checkAisleWidth(objects) {
    return objects
      .filter(o => o.type === 'hot_contain')
      .map(o => {
        const min = o.c_type === 'hot' ? AISLE_MIN_MM.hot : AISLE_MIN_MM.cold;
        const width = Math.min(o.w, o.d);
        if (width < min) {
          return {
            id: o.id,
            actual: width,
            min,
            coords: { x: o.x, y: o.y },
            message: `通道隔間寬度 ${(width / 1000).toFixed(2)}m 小於規範值 ${(min / 1000).toFixed(2)}m`,
            suggestion: `加大通道寬度至 ≥ ${(min / 1000).toFixed(1)}m 以符合氣流通道與推車空間規範`,
          };
        }
        return null;
      })
      .filter(Boolean);
  }

  // 4. 機架相對而立正面間距
  function _checkRackFacingGap(objects) {
    const racks = objects.filter(o => o.type === 'rack' || o.type === 'netrack');
    const spatial = buildSpatialGrid(racks, 2500);
    const violations = [];
    const seenPairs = new Set();

    racks.forEach(a => {
      const box = _effAABB(a);
      const searchBox = {
        x1: box.x1 - RACK_FACING_MIN_MM, x2: box.x2 + RACK_FACING_MIN_MM,
        y1: box.y1 - RACK_FACING_MIN_MM, y2: box.y2 + RACK_FACING_MIN_MM,
      };
      queryNearbyBox(spatial, searchBox).forEach(b => {
        if (b === a) return;
        const pairKey = [a.id, b.id].sort().join('_');
        if (seenPairs.has(pairKey)) return;
        seenPairs.add(pairKey);

        const fa = _frontVec(a), fb = _frontVec(b);
        if (fa.x * fb.x + fa.y * fb.y > -0.7) return; // 不是相對而立

        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 1) return;
        const nx = dx / dist, ny = dy / dist;
        if (fa.x * nx + fa.y * ny < 0.7) return;

        const gap = dist - (a.d / 2 + b.d / 2);
        if (gap >= 0 && gap < RACK_FACING_MIN_MM) {
          violations.push({
            a: a.id, b: b.id, gap,
            coords: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
            message: `機櫃面對面冷通道間距 ${(gap / 1000).toFixed(2)}m < 建議值 ${(RACK_FACING_MIN_MM / 1000).toFixed(2)}m`,
            suggestion: '拉大機櫃排間距以確保伺服器抽換維修空間',
          });
        }
      });
    });
    return violations;
  }

  // 5. 機櫃正面開門維運淨空檢查 (Soft Clearance)
  function _checkRackFrontClearance(objects) {
    const racks = objects.filter(o => o.type === 'rack' || o.type === 'netrack');
    // 所有實體設備都算障礙物；機櫃彼此面對面的間距由 _checkRackFacingGap 另外檢查，這裡排除以免重複警告
    const obstacles = objects.filter(o => !NON_SOLID_TYPES.includes(o.type) && o.type !== 'rack' && o.type !== 'netrack');
    const violations = [];

    racks.forEach(r => {
      const f = _frontVec(r);
      const box = _effAABB(r);
      let zone;
      if (Math.abs(f.y) > 0.5) {
        const y0 = f.y < 0 ? box.y1 - RACK_FRONT_CLEARANCE_MM : box.y2;
        zone = { x1: box.x1, x2: box.x2, y1: Math.min(y0, y0 + RACK_FRONT_CLEARANCE_MM), y2: Math.max(y0, y0 + RACK_FRONT_CLEARANCE_MM) };
      } else {
        const x0 = f.x < 0 ? box.x1 - RACK_FRONT_CLEARANCE_MM : box.x2;
        zone = { x1: Math.min(x0, x0 + RACK_FRONT_CLEARANCE_MM), x2: Math.max(x0, x0 + RACK_FRONT_CLEARANCE_MM), y1: box.y1, y2: box.y2 };
      }

      obstacles.forEach(obs => {
        if (_overlap(zone, _effAABB(obs), 5)) {
          violations.push({
            rackId: r.id,
            obsId: obs.id,
            coords: { x: r.x, y: r.y },
            message: `機櫃正面開門與維運空間 (<${RACK_FRONT_CLEARANCE_MM}mm) 受結構柱、牆或設備阻擋`,
            suggestion: '平移機櫃或阻擋設備，保留機櫃正面維運空間',
          });
        }
      });
    });
    return violations;
  }

  // 6. 設備壓在房間牆體上
  function _checkRoomWallOverlap(objects) {
    const rooms = objects.filter(o => o.type === 'room');
    if (!rooms.length) return [];
    const solids = objects.filter(o => !NON_SOLID_TYPES.includes(o.type));
    const violations = [];
    rooms.forEach(room => {
      const segs = roomWallSegments(room);
      solids.forEach(o => {
        const box = _effAABB(o);
        if (segs.some(seg => _overlap(seg, box))) {
          violations.push({
            id: o.id,
            coords: { x: o.x, y: o.y },
            message: '設備邊界壓在結構牆體上',
            suggestion: '將設備內縮至房間淨空區域內',
          });
        }
      });
    });
    return violations;
  }

  // ── 統一驗證入口 ──────────────────────────────────
  function check(objects, scene) {
    const doorViolations = _checkDoorClearance(objects);
    const pipeClashes = _checkPipeClash(objects);
    const aisleViolations = _checkAisleWidth(objects);
    const rackGapViolations = _checkRackFacingGap(objects);
    const rackClearanceViolations = _checkRackFrontClearance(objects);
    const roomWallViolations = _checkRoomWallOverlap(objects);

    const warnings = [];

    doorViolations.forEach(v => warnings.push({
      severity: 'error', code: 'door-clearance', objIds: [v.doorId, v.blockerId],
      message: v.message, coords: v.coords, suggestion: v.suggestion,
    }));

    pipeClashes.forEach(c => warnings.push({
      severity: 'warn', code: 'pipe-clash', objIds: [c.a, c.b],
      message: c.message, coords: c.coords, suggestion: c.suggestion,
    }));

    aisleViolations.forEach(v => warnings.push({
      severity: 'warn', code: 'aisle-width', objIds: [v.id],
      message: v.message, coords: v.coords, suggestion: v.suggestion,
    }));

    rackGapViolations.forEach(v => warnings.push({
      severity: 'warn', code: 'rack-gap', objIds: [v.a, v.b],
      message: v.message, coords: v.coords, suggestion: v.suggestion,
    }));

    rackClearanceViolations.forEach(v => warnings.push({
      severity: 'warn', code: 'rack-clearance', objIds: [v.rackId, v.obsId],
      message: v.message, coords: v.coords, suggestion: v.suggestion,
    }));

    roomWallViolations.forEach(v => warnings.push({
      severity: 'warn', code: 'room-wall-overlap', objIds: [v.id],
      message: v.message, coords: v.coords, suggestion: v.suggestion,
    }));

    return {
      doorViolations: doorViolations.map(v => v.blockerId),
      pipeClashes,
      aisleViolations,
      rackGapViolations,
      rackClearanceViolations,
      roomWallViolations: roomWallViolations.map(v => v.id),
      warnings,
    };
  }

  return { check };

})();
