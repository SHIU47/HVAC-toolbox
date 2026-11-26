// ── IFC (BIM) 解析器與可編輯圖元匯入模組（純離線 JS STEP 解析器） ──
const IfcImport = (() => {
  let _overlayData = null; // 選擇性背景參考模式（若使用者取消轉為物件時使用）

  // ── STEP 詞法拆解工具 ──────────────────────────────────
  function _splitArgs(str) {
    const res = [];
    let depth = 0, inStr = false, start = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === "'") inStr = !inStr;
      else if (!inStr) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        else if (ch === ',' && depth === 0) {
          res.push(str.slice(start, i).trim());
          start = i + 1;
        }
      }
    }
    res.push(str.slice(start).trim());
    return res;
  }

  function _refId(tok) {
    if (!tok || tok[0] !== '#') return null;
    const n = parseInt(tok.slice(1), 10);
    return isNaN(n) ? null : n;
  }

  function _numList(tok) {
    if (!tok) return [];
    const m = tok.match(/\(([^()]*)\)/);
    if (!m) return [];
    return m[1].split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
  }

  function _refList(tok) {
    if (!tok) return [];
    const m = tok.match(/\(([^()]*)\)/);
    if (!m) return [];
    return m[1].split(',').map(s => _refId(s.trim())).filter(Boolean);
  }

  function _unquote(tok) {
    if (!tok || tok === '$') return '';
    return tok.replace(/^'|'$/g, '').trim();
  }

  // ── 3D 向量與 4x4 矩陣運算（Column-major 或 Row-major 均一致封裝） ──
  const _vNorm = v => {
    const L = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / L, v[1] / L, v[2] / L];
  };
  const _vCross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const _vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  function _matIdentity() {
    return [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1
    ];
  }

  function _matMul(A, B) {
    const out = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        out[r * 4 + c] =
          A[r * 4 + 0] * B[0 * 4 + c] +
          A[r * 4 + 1] * B[1 * 4 + c] +
          A[r * 4 + 2] * B[2 * 4 + c] +
          A[r * 4 + 3] * B[3 * 4 + c];
      }
    }
    return out;
  }

  function _matTransformPt(M, p) {
    return [
      M[0] * p[0] + M[1] * p[1] + M[2]  * p[2] + M[3],
      M[4] * p[0] + M[5] * p[1] + M[6]  * p[2] + M[7],
      M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]
    ];
  }

  function _matTransformVec(M, v) {
    return [
      M[0] * v[0] + M[1] * v[1] + M[2]  * v[2],
      M[4] * v[0] + M[5] * v[1] + M[6]  * v[2],
      M[8] * v[0] + M[9] * v[1] + M[10] * v[2]
    ];
  }

  // ── 解析 IFC STEP ASCII 文字 ─────────────────────────────
  function parseIfc(text) {
    const map = new Map();
    const dataIdx = text.indexOf('DATA;');
    const body = dataIdx >= 0 ? text.slice(dataIdx + 5) : text;
    const endIdx = body.indexOf('ENDSEC;');
    const cleanBody = endIdx >= 0 ? body.slice(0, endIdx) : body;

    let inStr = false, start = 0;
    const stmts = [];
    for (let i = 0; i < cleanBody.length; i++) {
      const ch = cleanBody[i];
      if (ch === "'") inStr = !inStr;
      else if (ch === ';' && !inStr) {
        stmts.push(cleanBody.slice(start, i).trim());
        start = i + 1;
      }
    }

    let projectEnt = null;
    let fallbackSiUnit = null;

    for (const st of stmts) {
      if (!st || st[0] !== '#') continue;
      const eq = st.indexOf('=');
      if (eq < 0) continue;
      const id = parseInt(st.slice(1, eq).trim(), 10);
      const rest = st.slice(eq + 1).trim();
      const op = rest.indexOf('(');
      const cl = rest.lastIndexOf(')');
      if (isNaN(id) || op < 0 || cl < 0) continue;
      const type = rest.slice(0, op).trim().toUpperCase();
      const argsRaw = rest.slice(op + 1, cl);
      const ent = { id, type, argsRaw };
      map.set(id, ent);

      if (type === 'IFCPROJECT') projectEnt = ent;
      if (!fallbackSiUnit && type === 'IFCSIUNIT' && argsRaw.includes('.LENGTHUNIT.') && argsRaw.includes('.METRE.')) {
        fallbackSiUnit = ent;
      }
    }

    const getEnt = id => map.get(id) || null;
    const getArgs = ent => {
      if (!ent) return [];
      if (!ent._args) ent._args = _splitArgs(ent.argsRaw);
      return ent._args;
    };

    // 1. 精準從 IFCPROJECT -> UnitsInContext (IFCUNITASSIGNMENT) 判斷主長度單位
    let unitScale = 1; // 預設 mm
    let unitLabel = 'mm';
    const resolveUnit = uEnt => {
      if (!uEnt) return false;
      const ua = getArgs(uEnt);
      if (uEnt.type === 'IFCSIUNIT' && uEnt.argsRaw.includes('.LENGTHUNIT.') && uEnt.argsRaw.includes('.METRE.')) {
        if (uEnt.argsRaw.includes('.MILLI.')) { unitScale = 1; unitLabel = 'mm'; }
        else if (uEnt.argsRaw.includes('.CENTI.')) { unitScale = 10; unitLabel = 'cm'; }
        else { unitScale = 1000; unitLabel = 'm'; }
        return true;
      }
      if (uEnt.type === 'IFCCONVERSIONBASEDUNIT' && uEnt.argsRaw.includes('.LENGTHUNIT.')) {
        const uName = _unquote(ua[2]).toUpperCase();
        if (uName.includes('FOOT') || uName.includes('FEET')) { unitScale = 304.8; unitLabel = 'ft'; return true; }
        if (uName.includes('INCH')) { unitScale = 25.4; unitLabel = 'in'; return true; }
      }
      return false;
    };

    let unitFound = false;
    if (projectEnt) {
      const pa = getArgs(projectEnt);
      const unitAssign = getEnt(_refId(pa[8]));
      if (unitAssign && unitAssign.type === 'IFCUNITASSIGNMENT') {
        const uIds = _refList(getArgs(unitAssign)[0]);
        for (const uid of uIds) {
          if (resolveUnit(getEnt(uid))) { unitFound = true; break; }
        }
      }
    }
    if (!unitFound && fallbackSiUnit) {
      resolveUnit(fallbackSiUnit);
    }

    const getPoint = id => {
      const e = getEnt(id);
      if (!e || e.type !== 'IFCCARTESIANPOINT') return [0, 0, 0];
      const nums = _numList(getArgs(e)[0]);
      return [nums[0] || 0, nums[1] || 0, nums[2] || 0];
    };

    const getDir = id => {
      const e = getEnt(id);
      if (!e || e.type !== 'IFCDIRECTION') return null;
      const nums = _numList(getArgs(e)[0]);
      return [nums[0] || 0, nums[1] || 0, nums[2] || 0];
    };

    // 建構 IFCAXIS2PLACEMENT3D / 2D 的完整 4x4 變換矩陣
    const getAxisMatrix = id => {
      const e = getEnt(id);
      if (!e) return _matIdentity();
      const a = getArgs(e);
      const loc = getPoint(_refId(a[0]));
      let Z = [0, 0, 1];
      let X = [1, 0, 0];
      if (e.type === 'IFCAXIS2PLACEMENT3D') {
        const az = getDir(_refId(a[1]));
        const rx = getDir(_refId(a[2]));
        if (az) Z = _vNorm(az);
        if (rx) {
          const dot = _vDot(rx, Z);
          const proj = [rx[0] - dot * Z[0], rx[1] - dot * Z[1], rx[2] - dot * Z[2]];
          if (Math.hypot(proj[0], proj[1], proj[2]) > 1e-6) X = _vNorm(proj);
        } else if (Math.abs(Z[2]) > 0.99) {
          X = [1, 0, 0];
        } else {
          X = _vNorm(_vCross([0, 0, 1], Z));
        }
      } else if (e.type === 'IFCAXIS2PLACEMENT2D') {
        const rx = getDir(_refId(a[1]));
        if (rx) X = _vNorm([rx[0], rx[1], 0]);
      }
      const Y = _vNorm(_vCross(Z, X));
      return [
        X[0], Y[0], Z[0], loc[0],
        X[1], Y[1], Z[1], loc[1],
        X[2], Y[2], Z[2], loc[2],
        0,    0,    0,    1
      ];
    };

    const placementCache = new Map();
    const getPlacementMatrix = id => {
      if (!id) return _matIdentity();
      if (placementCache.has(id)) return placementCache.get(id);
      const e = getEnt(id);
      if (!e || e.type !== 'IFCLOCALPLACEMENT') return _matIdentity();
      const a = getArgs(e);
      const M_parent = getPlacementMatrix(_refId(a[0]));
      const M_local = getAxisMatrix(_refId(a[1]));
      const M = _matMul(M_parent, M_local);
      placementCache.set(id, M);
      return M;
    };

    // 解析截面輪廓 2D 點群
    const getProfilePts = id => {
      const e = getEnt(id);
      if (!e) return null;
      const a = getArgs(e);
      if (e.type === 'IFCRECTANGLEPROFILEDEF' || e.type === 'IFCRECTANGLEHOLLOWPROFILEDEF') {
        const M_p = getAxisMatrix(_refId(a[2]));
        const w = parseFloat(a[3]) || 0;
        const d = parseFloat(a[4]) || 0;
        if (w <= 0 || d <= 0) return null;
        const corners = [[-w / 2, -d / 2, 0], [w / 2, -d / 2, 0], [w / 2, d / 2, 0], [-w / 2, d / 2, 0]];
        return corners.map(c => _matTransformPt(M_p, c));
      }
      if (e.type === 'IFCCIRCLEPROFILEDEF' || e.type === 'IFCCIRCLEHOLLOWPROFILEDEF') {
        const M_p = getAxisMatrix(_refId(a[2]));
        const r = parseFloat(a[3]) || 0;
        if (r <= 0) return null;
        const corners = [[-r, -r, 0], [r, -r, 0], [r, r, 0], [-r, r, 0]];
        return corners.map(c => _matTransformPt(M_p, c));
      }
      if (e.type === 'IFCARBITRARYCLOSEDPROFILEDEF') {
        const poly = getEnt(_refId(a[2]));
        if (poly && poly.type === 'IFCPOLYLINE') {
          const ptIds = _refList(getArgs(poly)[0]);
          const pts = ptIds.map(pid => getPoint(pid));
          if (pts.length >= 3) return pts;
        }
      }
      return null;
    };

    // 從世界空間的 3D 頂點群計算出方向性長寬高（以主軸沿著最長水平邊對齊）
    const verticesToBox = (pts3d, hintDirVec = null) => {
      if (!pts3d.length) return null;
      let minZ = Infinity, maxZ = -Infinity;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      pts3d.forEach(p => {
        minZ = Math.min(minZ, p[2]); maxZ = Math.max(maxZ, p[2]);
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      });

      // 投影到水平面，根據 hintDirVec（構件局部 X 軸在世界的投影）求出有向包圍盒 (OBB)
      let ux = 1, uy = 0;
      if (hintDirVec) {
        const hLen = Math.hypot(hintDirVec[0], hintDirVec[1]);
        if (hLen > 1e-4) { ux = hintDirVec[0] / hLen; uy = hintDirVec[1] / hLen; }
      }
      const vx = -uy, vy = ux;
      let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
      pts3d.forEach(p => {
        const u = p[0] * ux + p[1] * uy;
        const v = p[0] * vx + p[1] * vy;
        uMin = Math.min(uMin, u); uMax = Math.max(uMax, u);
        vMin = Math.min(vMin, v); vMax = Math.max(vMax, v);
      });
      const cu = (uMin + uMax) / 2;
      const cv = (vMin + vMax) / 2;
      const cx = cu * ux + cv * vx;
      const cy = cu * uy + cv * vy;
      const w = uMax - uMin;
      const d = vMax - vMin;
      const h = maxZ - minZ;
      const rotRad = Math.atan2(uy, ux);
      return { x: cx, y: cy, z: minZ, w, d, h, rotRad };
    };

    const collectBrepPts = (repItemId, M_base, outPts) => {
      const e = getEnt(repItemId);
      if (!e) return;
      const a = getArgs(e);
      if (e.type === 'IFCFACETEDBREP') {
        const shell = getEnt(_refId(a[0]));
        if (!shell) return;
        const faceIds = _refList(getArgs(shell)[0]);
        faceIds.forEach(fid => {
          const face = getEnt(fid);
          if (!face) return;
          const boundIds = _refList(getArgs(face)[0]);
          boundIds.forEach(bid => {
            const bound = getEnt(bid);
            if (!bound) return;
            const loop = getEnt(_refId(getArgs(bound)[0]));
            if (!loop || loop.type !== 'IFCPOLYLOOP') return;
            _refList(getArgs(loop)[0]).forEach(pid => {
              outPts.push(_matTransformPt(M_base, getPoint(pid)));
            });
          });
        });
      }
    };

    const extractSolids = (repItemId, M_base, out) => {
      const e = getEnt(repItemId);
      if (!e) return;
      const a = getArgs(e);
      if (e.type === 'IFCEXTRUDEDAREASOLID') {
        const profPts = getProfilePts(_refId(a[0]));
        const M_pos = getAxisMatrix(_refId(a[1]));
        const extDir = getDir(_refId(a[2])) || [0, 0, 1];
        const depth = parseFloat(a[3]) || 0;
        if (!profPts || depth <= 0) return;

        const M_total = _matMul(M_base, M_pos);
        const dirN = _vNorm(extDir);
        const extVec = [dirN[0] * depth, dirN[1] * depth, dirN[2] * depth];

        const worldPts = [];
        profPts.forEach(p => {
          worldPts.push(_matTransformPt(M_total, p));
          worldPts.push(_matTransformPt(M_total, [p[0] + extVec[0], p[1] + extVec[1], p[2] + extVec[2]]));
        });
        const hintX = _matTransformVec(M_total, [1, 0, 0]);
        const box = verticesToBox(worldPts, hintX);
        if (box) out.push(box);
      } else if (e.type === 'IFCBOUNDINGBOX') {
        const corner = getPoint(_refId(a[0]));
        const xd = parseFloat(a[1]) || 0, yd = parseFloat(a[2]) || 0, zd = parseFloat(a[3]) || 0;
        const pts = [
          [corner[0], corner[1], corner[2]],
          [corner[0] + xd, corner[1] + yd, corner[2] + zd]
        ].map(p => _matTransformPt(M_base, p));
        const hintX = _matTransformVec(M_base, [1, 0, 0]);
        const box = verticesToBox(pts, hintX);
        if (box) out.push(box);
      } else if (e.type === 'IFCFACETEDBREP') {
        const brepPts = [];
        collectBrepPts(repItemId, M_base, brepPts);
        if (brepPts.length >= 3) {
          const hintX = _matTransformVec(M_base, [1, 0, 0]);
          const box = verticesToBox(brepPts, hintX);
          if (box) out.push(box);
        }
      } else if (e.type === 'IFCMAPPEDITEM') {
        const repMap = getEnt(_refId(a[0]));
        const opEnt = getEnt(_refId(a[1]));
        let M_op = _matIdentity();
        if (opEnt && opEnt.type.startsWith('IFCCARTESIANTRANSFORMATIONOPERATOR')) {
          const oa = getArgs(opEnt);
          const ax1 = getDir(_refId(oa[0])) || [1, 0, 0];
          const ax2 = getDir(_refId(oa[1])) || [0, 1, 0];
          const loc = getPoint(_refId(oa[2]));
          const sc = parseFloat(oa[3]) || 1;
          const ax3 = getDir(_refId(oa[4])) || [0, 0, 1];
          const ux = _vNorm(ax1), uy = _vNorm(ax2), uz = _vNorm(ax3);
          M_op = [
            ux[0]*sc, uy[0]*sc, uz[0]*sc, loc[0],
            ux[1]*sc, uy[1]*sc, uz[1]*sc, loc[1],
            ux[2]*sc, uy[2]*sc, uz[2]*sc, loc[2],
            0,        0,        0,        1
          ];
        }
        if (repMap && repMap.type === 'IFCREPRESENTATIONMAP') {
          const rArgs = getArgs(repMap);
          const M_origin = getAxisMatrix(_refId(rArgs[0]));
          const shapeRep = getEnt(_refId(rArgs[1]));
          if (shapeRep) {
            const srItems = _refList(getArgs(shapeRep)[3]);
            const M_next = _matMul(_matMul(M_base, M_op), M_origin);
            srItems.forEach(iid => extractSolids(iid, M_next, out));
          }
        }
      } else if (e.type === 'IFCBOOLEANCLIPPINGRESULT' || e.type === 'IFCBOOLEANRESULT') {
        extractSolids(_refId(a[1]), M_base, out);
      }
    };

    const TARGET_TYPES = new Set([
      'IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCCOLUMN', 'IFCSLAB', 'IFCBEAM', 'IFCDOOR', 'IFCWINDOW',
      'IFCDISTRIBUTIONELEMENT', 'IFCFLOWSEGMENT', 'IFCFLOWTERMINAL', 'IFCFLOWFITTING',
      'IFCCABLECARRIERSEGMENT', 'IFCELECTRICDISTRIBUTIONBOARD', 'IFCENERGYCONVERSIONDEVICE',
      'IFCFURNISHINGELEMENT', 'IFCBUILDINGELEMENTPROXY'
    ]);

    const items = [];
    for (const ent of map.values()) {
      if (!TARGET_TYPES.has(ent.type)) continue;
      const a = getArgs(ent);
      const name = _unquote(a[2]) || ent.type.replace(/^IFC/, '');
      const placeId = _refId(a[5]);
      const repId = _refId(a[6]);
      if (!repId) continue;

      const M_place = getPlacementMatrix(placeId);
      const repEnt = getEnt(repId);
      if (!repEnt || repEnt.type !== 'IFCPRODUCTDEFINITIONSHAPE') continue;

      const repList = _refList(getArgs(repEnt)[2]);
      const solids = [];
      repList.forEach(srId => {
        const sr = getEnt(srId);
        if (!sr) return;
        const srArgs = getArgs(sr);
        const repIdentifier = _unquote(srArgs[1]);
        if (repIdentifier === 'Axis') return;
        const srItems = _refList(srArgs[3]);
        srItems.forEach(iid => extractSolids(iid, M_place, solids));
      });

      solids.forEach(s => {
        items.push({ ifcType: ent.type, name, ...s });
      });
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    items.forEach(it => {
      const r = Math.hypot(it.w / 2, it.d / 2);
      minX = Math.min(minX, it.x - r); maxX = Math.max(maxX, it.x + r);
      minY = Math.min(minY, it.y - r); maxY = Math.max(maxY, it.y + r);
    });
    if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 1000; maxY = 1000; }

    return { items, bounds: { minX, minY, maxX, maxY }, unitScale, unitLabel };
  }

  // ── 依 IFC 名稱/類型對應為本平台可編輯物件型別 ──────────
  function _mapIfcToAppType(it) {
    const t = it.ifcType;
    const n = (it.name || '').toUpperCase();
    if (t === 'IFCWALL' || t === 'IFCWALLSTANDARDCASE' || t === 'IFCBEAM') return 'wall';
    if (t === 'IFCCOLUMN') return 'pillar';
    if (t === 'IFCDOOR') return 'door';
    if (t === 'IFCCABLECARRIERSEGMENT' || n.includes('TRAY') || n.includes('CABLE')) return 'busduct';
    if (n.includes('CONT') || n.includes('貨櫃')) return (it.w > 9000 || it.d > 9000) ? 'container40' : 'container20';
    if (n.includes('FIRE') || n.includes('消防')) return 'firecab';
    if (n.includes('RACK') || n.includes('CABINET') || n.includes('SERVER') || n.includes('GB300') || n.includes('NVL') || n.includes('SPINE') || n.includes('LEAF')) return 'rack';
    if (n.includes('CHILLER') || n.includes('冰機') || /^CH[-_]?\d/.test(n)) return 'chiller';
    if (n.includes('TOWER') || n.includes('水塔')) return 'cooling_tower';
    if (n.includes('DRYCOOLER') || n.includes('DRY COOLER')) return 'drycooler';
    if (n.includes('CDU')) return 'cdu';
    if (n.includes('CRAC') || n.includes('CRAH') || n.includes('空調')) return 'crac';
    if (n.includes('UPS')) return 'ups';
    if (n.includes('PDU') || n.includes('PANEL') || n.includes('配電')) return 'pdu';
    if (n.includes('GEN') || n.includes('發電')) return 'genset';
    if (n.includes('TRANS') || n.includes('變壓')) return 'transformer';
    if (n.includes('PUMP') || n.includes('水泵')) return 'pump_station';
    return 'wall'; // 未知構件轉為可自由選取移動刪除的實體方塊
  }

  // ── 將解析出來的 IFC 構件直接寫入 state.objects（可完全編輯） ──
  function importAsObjects(parsed, opts = {}) {
    const unitScale = opts.unitScale ?? parsed.unitScale ?? 1;
    const skipSlabs = opts.skipSlabs !== false;
    const offsetX = opts.offsetX ?? 1000;
    const offsetY = opts.offsetY ?? 1000;

    const filtered = parsed.items.filter(it => !(skipSlabs && (it.ifcType === 'IFCSLAB' || /FLOOR\s*SLAB/i.test(it.name))));
    if (!filtered.length) {
      if (typeof Toast !== 'undefined') Toast.show('沒有可匯入的構件', 'warn');
      return 0;
    }

    // 重新計算非樓板構件的真實世界座標極值，確保圖面貼齊左上方合理邊距
    let minX = Infinity, maxY = -Infinity, maxX = -Infinity, minY = Infinity;
    filtered.forEach(it => {
      const r = Math.hypot(it.w / 2, it.d / 2);
      minX = Math.min(minX, it.x - r); maxX = Math.max(maxX, it.x + r);
      minY = Math.min(minY, it.y - r); maxY = Math.max(maxY, it.y + r);
    });

    const totalW = (maxX - minX) * unitScale + offsetX * 2;
    const totalD = (maxY - minY) * unitScale + offsetY * 2;

    if (opts.autoExpandScene !== false && typeof App !== 'undefined' && App.getScene) {
      const sc = App.getScene();
      if (sc) {
        if (totalW > sc.lengthMm) sc.lengthMm = Math.ceil(totalW / 1000) * 1000;
        if (totalD > sc.widthMm)  sc.widthMm  = Math.ceil(totalD / 1000) * 1000;
      }
    }

    if (typeof History !== 'undefined') History.pushSnapshot('import-ifc');

    const created = [];
    filtered.forEach(it => {
      const appType = _mapIfcToAppType(it);
      const wx = (it.x - minX) * unitScale + offsetX;
      const wy = (maxY - it.y) * unitScale + offsetY; // Y 軸翻轉：IFC Y 向上 -> 畫布 Y 向下
      const wMm = Math.max(50, Math.round(it.w * unitScale));
      const dMm = Math.max(50, Math.round(it.d * unitScale));
      const hMm = Math.max(50, Math.round(it.h * unitScale));
      const elevMm = Math.max(0, Math.round(it.z * unitScale));
      // Y 軸翻轉導致旋轉方向取負號
      const rotDeg = Math.round(((-it.rotRad * 180 / Math.PI) % 360 + 360) % 360);

      const obj = createObject(appType, wx, wy, {
        w: wMm,
        d: dMm,
        h: hMm,
        rot: rotDeg,
        elevation: elevMm,
        label: it.name.slice(0, 24),
        floor: (appType === 'pillar') ? null : ((typeof state !== 'undefined') ? (state.currentFloor ?? 0) : 0),
      });
      if (obj) {
        state.objects.push(obj);
        created.push(obj);
      }
    });

    if (typeof selectObjects === 'function') selectObjects(created.map(o => o.id));
    if (typeof App !== 'undefined') {
      if (App.fitScene) App.fitScene();
      if (App.redraw) App.redraw();
      if (App.getActiveTab && App.getActiveTab() === 't3' && typeof Render3D !== 'undefined') {
        Render3D.build();
      }
    }
    if (typeof Toast !== 'undefined') {
      Toast.show(`已將 ${created.length} 個 IFC 構件匯入為可編輯圖面物件`, 'success');
    }
    return created.length;
  }

  // ── 載入 IFC 文字並開啟匯入預覽確認視窗 ──────────────────
  let _pendingParsed = null;
  let _pendingFilename = '';

  function loadIfcText(text, filename = 'model.ifc', autoImport = false) {
    const parsed = parseIfc(text);
    if (!parsed.items.length) {
      if (typeof Toast !== 'undefined') Toast.show('IFC 檔內未找到可解析的牆柱或設備實體幾何', 'warn');
      return false;
    }
    _pendingParsed = parsed;
    _pendingFilename = filename;

    if (autoImport) {
      importAsObjects(parsed, { unitScale: parsed.unitScale, skipSlabs: true, autoExpandScene: true });
      return true;
    }
    openSettings();
    return true;
  }

  function openPicker() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.ifc';
    inp.onchange = () => {
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => loadIfcText(String(reader.result || ''), file.name, false);
      reader.readAsText(file, 'utf-8');
    };
    inp.click();
  }

  // ── 匯入設定視窗（單位確認 + 轉換可編輯物件選項） ──────────
  function openSettings() {
    document.getElementById('ifc-import-modal')?.remove();
    if (!_pendingParsed) {
      openPicker();
      return;
    }

    const p = _pendingParsed;
    const spanX = (p.bounds.maxX - p.bounds.minX) * p.unitScale / 1000;
    const spanY = (p.bounds.maxY - p.bounds.minY) * p.unitScale / 1000;

    const modal = document.createElement('div');
    modal.id = 'ifc-import-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);z-index:600;display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="background:#1f2021;border:1px solid #3c3d3e;border-radius:12px;width:410px;max-width:95vw;padding:20px;color:#e6e6e6;box-shadow:0 24px 48px rgba(0,0,0,0.6);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div style="font-weight:800;font-size:15px;">匯入 IFC (Revit BIM) 模型</div>
          <button onclick="document.getElementById('ifc-import-modal').remove()" style="background:none;border:none;color:#a6a6a6;cursor:pointer;font-size:18px;">✕</button>
        </div>
        <div style="font-size:12px;color:#a6a6a6;margin-bottom:12px;line-height:1.5;">
          檔案：${_pendingFilename}（共 ${p.items.length} 個構件）<br>
          自動偵測單位：<b>${p.unitLabel}</b>｜預估圖面範圍：<b>${spanX.toFixed(1)} m × ${spanY.toFixed(1)} m</b>
        </div>
        <div style="display:grid;gap:10px;font-size:12px;">
          <label style="display:flex;justify-content:space-between;align-items:center;">
            <span>長度單位</span>
            <select id="ifc-unit" style="background:#2a2b2c;border:1px solid #3c3d3e;color:#e6e6e6;padding:4px 8px;border-radius:6px;">
              <option value="1" ${p.unitScale === 1 ? 'selected' : ''}>毫米 (mm)</option>
              <option value="10" ${p.unitScale === 10 ? 'selected' : ''}>公分 (cm)</option>
              <option value="1000" ${p.unitScale === 1000 ? 'selected' : ''}>公尺 (m)</option>
              <option value="304.8" ${Math.abs(p.unitScale - 304.8) < 1 ? 'selected' : ''}>英尺 (ft)</option>
              <option value="25.4" ${Math.abs(p.unitScale - 25.4) < 1 ? 'selected' : ''}>英吋 (in)</option>
            </select>
          </label>
          <label style="display:flex;justify-content:space-between;align-items:center;">
            <span>略過樓板 (IFCSLAB，避免遮擋點擊)</span>
            <input type="checkbox" id="ifc-skip-slab" checked>
          </label>
          <label style="display:flex;justify-content:space-between;align-items:center;">
            <span>自動擴展場地尺寸以容納模型</span>
            <input type="checkbox" id="ifc-expand-scene" checked>
          </label>
        </div>
        <div style="margin-top:12px;padding:8px 10px;background:rgba(57,148,188,0.12);border:1px solid rgba(57,148,188,0.3);border-radius:7px;font-size:11px;color:#8cc4de;">
          匯入後將轉為畫布可編輯物件，您可自由選取、移動、修改尺寸或刪除不需要的構件。
        </div>
        <div style="display:flex;gap:8px;margin-top:16px;">
          <button onclick="document.getElementById('ifc-import-modal').remove()" style="padding:8px 14px;background:#2a2b2c;color:#a6a6a6;border:1px solid #3c3d3e;border-radius:7px;cursor:pointer;font-size:12px;">取消</button>
          <button onclick="IfcImport.confirmImport()" style="flex:1;padding:8px 14px;background:#3994bc;color:white;border:none;border-radius:7px;cursor:pointer;font-weight:700;font-size:12px;">匯入為可編輯圖面物件</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  }

  function confirmImport() {
    if (!_pendingParsed) return;
    const unitScale = Number(document.getElementById('ifc-unit')?.value || _pendingParsed.unitScale || 1);
    const skipSlabs = document.getElementById('ifc-skip-slab')?.checked ?? true;
    const autoExpandScene = document.getElementById('ifc-expand-scene')?.checked ?? true;
    document.getElementById('ifc-import-modal')?.remove();
    importAsObjects(_pendingParsed, { unitScale, skipSlabs, autoExpandScene });
    _pendingParsed = null;
  }

  function draw2d() {}
  function build3d() {}
  function getData() { return _pendingParsed; }

  return { parseIfc, loadIfcText, importAsObjects, openPicker, openSettings, confirmImport, draw2d, build3d, getData };
})();
