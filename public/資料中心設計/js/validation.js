// ── 即時佈局規則驗證與 BIM 衝突檢測 (Layout Rule & BIM Clash Detection) ────────
// 支援實體碰撞 (Hard Clash)、維運淨空衝突 (Soft Clash / Clearance Validation)、
// 門前逃生淨空、高架管線碰撞、冷熱通道寬度及機架面對面最小間距。
// 提供精確衝突座標與工程修改建議。

const Validation = (() => {

  // 淨距數值與出處集中在 assumptions.js
  // V1.9g：門檻依專案檢核準則（範本／使用者覆蓋／內建），每次 check() 重新讀取
  let DOOR_CLEARANCE_MM, AISLE_MIN_MM, RACK_FACING_MIN_MM, RACK_FRONT_CLEARANCE_MM;
  const _basis = k => (typeof assumptionBasis === 'function' ? assumptionBasis(k) : '');
  const _by = k => { const b = _basis(k); return b ? `（依據：${b}）` : ''; };
  function _loadThresholds() {
    DOOR_CLEARANCE_MM = assume('doorClearanceMm');
    AISLE_MIN_MM = { cold: assume('coldAisleMinMm'), hot: assume('hotAisleMinMm') };
    RACK_FACING_MIN_MM = assume('rackFacingMinMm');
    RACK_FRONT_CLEARANCE_MM = assume('rackFrontClearanceMm');
  }
  _loadThresholds();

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
          message: `設備阻擋門前淨空範圍（需保留 ≥ ${(DOOR_CLEARANCE_MM/1000).toFixed(1)}m 逃生動線）${_by('doorClearanceMm')}`,
          suggestion: '請將阻擋設備移出門前扇形開口與通道區域',
        }));
    });
    return violations;
  }

  // 2. 管線／走線架／設備碰撞（V1.3：平面＋標高一起比對）
  //   - 標高以「所在樓層樓板」起算；管線 elevation＝管中心，未設（0）的管線不納入、另列提示
  //   - 管線接到設備接管點（startRef/endRef）時，不跟該設備判碰撞
  //   - 管線彼此端點相接（分歧、接續）不算碰撞
  const CLASH_SKIP = new Set(['dim', 'note', 'zone', 'room', 'door', 'hot_contain', 'container20', 'container40', 'pipe', 'cable_tray', 'busway', 'duct']);
  const _lbl = o => o.label || getObjDef(o.type)?.label || o.type;
  function _objZ(o) {
    const h = o.h || getObjDef(o.type)?.defaultH || 2000;
    if (o.type === 'row_manifold' || o.type === 'valve') { const e = o.elevation || 0; return [e - h / 2, e + h / 2]; } // elevation＝管中心
    if (o.type === 'busduct' && !o.elevation) return null; // 未設高度的走線架不比對標高
    const e = o.elevation || 0;
    return [e, e + h];
  }
  function _mepGeom(m) {
    const isPipe = m.type === 'pipe';
    const hasPtZ = Array.isArray(m.points) && m.points.some(pt => typeof pt.z === 'number' && pt.z > 0);
    if (isPipe && !(m.elevation > 0) && !hasPtZ) return null;
    if (!isPipe && m.elevation != null && !(m.elevation > 0) && !hasPtZ) return null;
    if (isPipe) {
      const r = (m.diamMm || 100) / 2;
      const baseZc = Math.max(m.elevation || 0, r);
      const segZ = i => {
        const za = typeof m.points[i].z === 'number' ? Math.max(m.points[i].z, r) : baseZc;
        const zb = typeof m.points[i + 1].z === 'number' ? Math.max(m.points[i + 1].z, r) : baseZc;
        return [Math.min(za, zb) - r, Math.max(za, zb) + r, (za + zb) / 2];
      };
      return { kindLabel: '管線', halfW: r, halfH: r, zc: baseZc, segZ };
    }
    const isDuct = m.type === 'duct';
    const isTray = m.type === 'cable_tray';
    const defE = typeof assume === 'function'
      ? assume(isDuct ? 'ductElevMm' : isTray ? 'trayElevMm' : 'buswayElevMm')
      : (isDuct ? 2700 : isTray ? 2600 : 2800);
    const baseElev = m.elevation != null ? m.elevation : defE;
    const isRoundDuct = isDuct && m.shape === 'round';
    const halfW = isRoundDuct ? ((m.diamMm || 400) / 2) : ((m.widthMm || (isDuct ? 800 : isTray ? 600 : 200)) / 2);
    const h = isRoundDuct ? (m.diamMm || 400) : (m.h || (isDuct ? 400 : isTray ? 100 : 150));
    const segZ = i => {
      const za = typeof m.points[i].z === 'number' ? m.points[i].z : baseElev;
      const zb = typeof m.points[i + 1].z === 'number' ? m.points[i + 1].z : baseElev;
      if (isRoundDuct) {
        const r = halfW;
        return [Math.min(za, zb) - r, Math.max(za, zb) + r, (za + zb) / 2];
      }
      return [Math.min(za, zb), Math.max(za, zb) + h, (za + zb) / 2 + h / 2];
    };
    const zcCenter = isRoundDuct ? Math.max(baseElev, halfW) : (baseElev + h / 2);
    return { kindLabel: isDuct ? '風管' : isTray ? '橋架' : '母線', halfW, halfH: h / 2, zc: zcCenter, segZ };
  }
  const _zOverlap = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;

  function _checkPipeClash(objects, penetrationsOut) {
    const clashes = [];
    const _AR = (typeof AutoRoute !== 'undefined') ? AutoRoute : ((typeof window !== 'undefined' && window.AutoRoute) || null);
    const mepTypes = new Set(['pipe', 'cable_tray', 'busway', 'duct']);
    const meps = objects.filter(o => mepTypes.has(o.type) && Array.isArray(o.points) && o.points.length >= 2);
    const solids = objects.filter(o => !CLASH_SKIP.has(o.type));
    const noElevPipes = meps.filter(p => p.type === 'pipe' && !_mepGeom(p));

    // 預先計算 2D 包圍盒，跳過 99.9% 不相交的配對（避免 O(N^2) 幾何計算卡頓）
    const mepBoxes = meps.map(p => {
      const pz = _mepGeom(p);
      if (!pz) return null;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const pt of p.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
      return { pz, minX: minX - pz.halfW, maxX: maxX + pz.halfW, minY: minY - pz.halfW, maxY: maxY + pz.halfW };
    });
    const solidBoxes = solids.map(o => ({ o, box: _effAABB(o), oz: _objZ(o) }));

    // 管線／橋架／母線 vs 設備
    meps.forEach((p, pi) => {
      const mb = mepBoxes[pi];
      if (!mb) return;
      const pz = mb.pz;
      const linked = new Set([p.startRef?.objId, p.endRef?.objId].filter(Boolean).map(String));
      solidBoxes.forEach(({ o, box, oz }) => {
        if (!oz) return;
        if (mb.maxX < box.x1 || mb.minX > box.x2 || mb.maxY < box.y1 || mb.minY > box.y2) return;
        if (linked.has(String(o.id))) return;
        if (p.type === 'busway' && o.type === 'busway_tap') return; // 插接箱本就掛於母線上
        // V1.9f：管線穿牆 → 套管清單，不算碰撞（penetrable:false 的牆照舊）
        if (p.type === 'pipe' && o.type === 'wall' && _AR && _AR.classifyWallCrossing) {
          const r = pz.halfW;
          const zOf = pt => (typeof pt.z === 'number' ? Math.max(pt.z, r) : pz.zc);
          for (let i = 0; i < p.points.length - 1; i++) {
            const a = p.points[i], b = p.points[i + 1];
            const wc = _AR.classifyWallCrossing(a, b, zOf(a), zOf(b), r, o, 0);
            if (wc.kind === 'penetration') {
              if (penetrationsOut) penetrationsOut.push({
                pipeId: p.id, pipeLabel: _lbl(p), pipeType: p.pipeType || '', dnMm: Number(p.diamMm) || null,
                wallId: o.id, wallLabel: _lbl(o), x: Math.round(wc.x), y: Math.round(wc.y), z: Math.round(wc.z),
              });
            } else if (wc.kind === 'clash') {
              clashes.push({
                a: p.id, b: o.id, coords: { x: o.x, y: o.y },
                message: `管線 ${_lbl(p)} 與牆 ${_lbl(o)} 碰撞（未完整貫穿牆體：順牆走、端點停在牆內或擦過牆頂／牆端）`,
                suggestion: (o.penetrable === false || o.penetrable === 'false') ? '此牆設為不可穿越，請改路徑' : '調整路徑使管線垂直貫穿牆體，或調整高程',
              });
              break;
            }
          }
          return;
        }
        for (let i = 0; i < p.points.length - 1; i++) {
          const [sz0, sz1, szc] = pz.segZ(i);
          if (!_zOverlap(sz0, sz1, oz[0], oz[1])) continue;
          if (distSegObb(p.points[i], p.points[i + 1], o) < pz.halfW) {
            clashes.push({
              a: p.id, b: o.id, coords: { x: o.x, y: o.y },
              message: `${pz.kindLabel} ${_lbl(p)}（中心高 ${Math.round(szc)} mm）穿過 ${_lbl(o)}（離地 ${Math.round(oz[0])}–${Math.round(oz[1])} mm）`,
              suggestion: '調整高程或路徑，或移動設備',
            });
            break;
          }
        }
      });
    });

    // 管線／橋架／母線 彼此之間
    for (let i = 0; i < meps.length; i++) {
      const mbA = mepBoxes[i];
      if (!mbA) continue;
      const a = meps[i], az = mbA.pz;
      for (let j = i + 1; j < meps.length; j++) {
        const mbB = mepBoxes[j];
        if (!mbB) continue;
        if (mbA.maxX < mbB.minX || mbA.minX > mbB.maxX || mbA.maxY < mbB.minY || mbA.minY > mbB.maxY) continue;
        const b = meps[j], bz = mbB.pz;
        // 同類物件端點落在另一條線上（接續、三通分歧）→ 視為相接，不算碰撞
        if (a.type === b.type) {
          const ends = q => [q.points[0], q.points[q.points.length - 1]];
          const onLine = (e, q, tol) => q.points.some((pt, k) => k < q.points.length - 1 && distPointSeg(e, pt, q.points[k + 1]) <= tol);
          const tol = Math.max(az.halfW, bz.halfW);
          if (ends(a).some(e => onLine(e, b, tol)) || ends(b).some(e => onLine(e, a, tol))) continue;
        }
        let hit = null, zHitA = az.zc, zHitB = bz.zc;
        for (let s = 0; s < a.points.length - 1 && !hit; s++) {
          const [az0, az1, azc] = az.segZ(s);
          for (let t = 0; t < b.points.length - 1 && !hit; t++) {
            const [bz0, bz1, bzc] = bz.segZ(t);
            if (!_zOverlap(az0, az1, bz0, bz1)) continue;
            if (distSegSeg(a.points[s], a.points[s + 1], b.points[t], b.points[t + 1]) < az.halfW + bz.halfW) {
              hit = { x: (a.points[s].x + a.points[s + 1].x) / 2, y: (a.points[s].y + a.points[s + 1].y) / 2 };
              zHitA = azc; zHitB = bzc;
            }
          }
        }
        if (hit) clashes.push({
          a: a.id, b: b.id, coords: hit,
          message: `${az.kindLabel} ${_lbl(a)} 與 ${bz.kindLabel} ${_lbl(b)} 交錯且標高重疊（中心 ${Math.round(zHitA)} / ${Math.round(zHitB)} mm）`,
          suggestion: '錯開兩者標高（至少半高和＋支架空間），或改變路徑',
        });
      }
    }

    // 舊版走線架彼此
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

    if (noElevPipes.length) {
      clashes.push({
        a: noElevPipes[0].id, b: noElevPipes[0].id, coords: { x: noElevPipes[0].points[0].x, y: noElevPipes[0].points[0].y },
        message: `${noElevPipes.length} 條管線未設離地高度（${noElevPipes.slice(0, 3).map(_lbl).join('、')}${noElevPipes.length > 3 ? '…' : ''}），未納入碰撞檢查`,
        suggestion: '在屬性面板填入「離地高度（管中心）」',
      });
    }
    return clashes;
  }

  // 2b. 管線系統與設備接管點系統不符檢查（D2）
  function _checkPipeSystemMismatch(objects) {
    if (typeof objConnectors !== 'function' || typeof pipeAllowedConnectors !== 'function') return [];
    const byId = new Map(objects.map(o => [String(o.id), o]));
    const issues = [];
    objects.filter(o => o.type === 'pipe').forEach(p => {
      const allowed = pipeAllowedConnectors(p.pipeType);
      [['起點', p.startRef], ['終點', p.endRef]].forEach(([endLabel, ref]) => {
        if (!ref || !ref.objId) return;
        const dev = byId.get(String(ref.objId));
        if (!dev) return;
        const conns = objConnectors(dev) || [];
        const conn = (ref.idx != null && conns[ref.idx]) ? conns[ref.idx] : conns.find(c => ref.type && c.type === ref.type);
        const cType = conn?.type || ref.type;
        if (!cType) return;
        if (!allowed.includes(cType)) {
          issues.push({
            pipeId: p.id,
            targetId: dev.id,
            coords: { x: dev.x, y: dev.y },
            message: `管線 ${_lbl(p)}（${String(p.pipeType || '').toUpperCase()}）${endLabel}接到 ${_lbl(dev)} 的「${conn?.label || cType}」（系統不相符）`,
            suggestion: '請修改管線系統別，或改接到相符系統的接管點',
          });
        }
      });
    });
    return issues;
  }

  // 3. 冷熱通道封閉寬度檢查
  function _checkAisleWidth(objects) {
    return objects
      .filter(o => o.type === 'hot_contain')
      .map(o => {
        const min = o.c_type === 'hot' ? AISLE_MIN_MM.hot : AISLE_MIN_MM.cold;
        const minKey = o.c_type === 'hot' ? 'hotAisleMinMm' : 'coldAisleMinMm';
        const width = Math.min(o.w, o.d);
        if (width < min) {
          return {
            id: o.id,
            actual: width,
            min,
            coords: { x: o.x, y: o.y },
            message: `${o.c_type === 'hot' ? '熱' : '冷'}通道隔間寬度 ${(width / 1000).toFixed(2)}m 小於 ${(min / 1000).toFixed(2)}m${_by(minKey)}`,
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
            message: `機櫃面對面冷通道間距 ${(gap / 1000).toFixed(2)}m < ${(RACK_FACING_MIN_MM / 1000).toFixed(2)}m${_by('rackFacingMinMm')}`,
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
            message: `機櫃正面開門與維運空間 (<${RACK_FRONT_CLEARANCE_MM}mm) 受結構柱、牆或設備阻擋${_by('rackFrontClearanceMm')}`,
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
    _loadThresholds();
    const doorViolations = _checkDoorClearance(objects);
    const pipePenetrations = [];
    const pipeClashes = _checkPipeClash(objects, pipePenetrations);
    const pipeSystemMismatches = _checkPipeSystemMismatch(objects);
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

    pipeSystemMismatches.forEach(m => warnings.push({
      severity: 'warn', code: 'pipe-system-mismatch', objIds: [m.pipeId, m.targetId],
      message: m.message, coords: m.coords, suggestion: m.suggestion,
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
      pipePenetrations, // V1.9f：穿牆清單（不計入 warnings）
      aisleViolations,
      rackGapViolations,
      rackClearanceViolations,
      roomWallViolations: roomWallViolations.map(v => v.id),
      warnings,
    };
  }

  return { check };

})();
