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

  // STEP 字串跳脫：\X2\hhhh…\X0\（UTF-16，Revit 中文名稱）、\X4\、\X\hh（Latin-1，例：× 寫成 \X\D7）、\S\、'' 與 \\
  function _decodeStep(s) {
    return String(s)
      .replace(/\\X2\\((?:[0-9A-Fa-f]{4})+)\\X0\\/g, (_, h) => h.match(/.{4}/g).map(x => String.fromCharCode(parseInt(x, 16))).join(''))
      .replace(/\\X4\\((?:[0-9A-Fa-f]{8})+)\\X0\\/g, (_, h) => h.match(/.{8}/g).map(x => String.fromCodePoint(parseInt(x, 16))).join(''))
      .replace(/\\X\\([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\S\\(.)/g, (_, c) => String.fromCharCode(c.charCodeAt(0) + 128))
      .replace(/\\P[A-I]\\/g, '')
      .replace(/''/g, "'")
      .replace(/\\\\/g, '\\');
  }

  function _unquote(tok) {
    if (!tok || tok === '$' || tok === '*') return '';
    return _decodeStep(tok.replace(/^'|'$/g, '')).trim();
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

  // ── 解析 IFC STEP ASCII 文字（V1.5 P2-1：以「構件」為單位）────────
  // 回傳：
  //   items    有幾何的構件，一個構件一筆（不再是一個實體一筆），含外框與 Revit 族群／類型／系統／樓層
  //   counted  只統計數量的構件（管段、管件、線架…），不算幾何
  //   storeys  樓層（名稱、高程）
  //   stats    各類數量，給確認畫面與摘要用
  // 本程式自己匯出的檔，管線／線架有 Pset_AIDC_Engineering.DeviceType，仍會算幾何（來回匯入要一致）。
  const SKIP_TYPES = new Set([
    'IFCPROJECT', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCSPACE', 'IFCZONE', 'IFCSPATIALZONE',
    'IFCEXTERNALSPATIALELEMENT', 'IFCOPENINGELEMENT', 'IFCOPENINGSTANDARDCASE', 'IFCDISTRIBUTIONPORT', 'IFCPORT',
    'IFCANNOTATION', 'IFCGRID', 'IFCVIRTUALELEMENT', 'IFCFEATUREELEMENTSUBTRACTION', 'IFCVOIDINGFEATURE'
  ]);
  const COUNT_ONLY_TYPES = new Set([
    'IFCFLOWSEGMENT', 'IFCFLOWFITTING', 'IFCPIPESEGMENT', 'IFCPIPEFITTING', 'IFCDUCTSEGMENT', 'IFCDUCTFITTING',
    'IFCCABLECARRIERSEGMENT', 'IFCCABLECARRIERFITTING', 'IFCCABLESEGMENT', 'IFCCABLEFITTING'
  ]);
  const SEGMENT_TYPES = new Set([
    'IFCFLOWSEGMENT', 'IFCPIPESEGMENT', 'IFCDUCTSEGMENT', 'IFCCABLECARRIERSEGMENT', 'IFCCABLESEGMENT'
  ]);
  const SYSTEM_TYPES = new Set(['IFCSYSTEM', 'IFCDISTRIBUTIONSYSTEM', 'IFCDISTRIBUTIONCIRCUIT', 'IFCBUILDINGSYSTEM']);

  // Revit 名稱格式「族群:類型:元素ID」→ { family, typeName }
  function _splitRevitName(name, typeObjName) {
    const parts = String(name || '').split(':');
    if (parts.length >= 3 && /^\d+$/.test(parts[parts.length - 1].trim())) {
      return { family: parts[0].trim(), typeName: parts.slice(1, -1).join(':').trim() };
    }
    if (parts.length === 2) {
      const p0 = parts[0].trim(), p1 = parts[1].trim();
      if (/^\d+$/.test(p1)) return { family: p0, typeName: '' };
      return { family: p0, typeName: p1 };
    }
    const t = String(typeObjName || '');
    const tp = t.split(':');
    return { family: String(name || '').trim(), typeName: (tp.length >= 2 ? tp.slice(1).join(':') : t).trim() };
  }

  function parseIfc(text) {
    const map = new Map();
    const dataIdx = text.indexOf('DATA;');
    const body = dataIdx >= 0 ? text.slice(dataIdx + 5) : text;
    const endIdx = body.indexOf('ENDSEC;');
    const cleanBody = endIdx >= 0 ? body.slice(0, endIdx) : body;

    let projectEnt = null;
    let fallbackSiUnit = null;
    const rooted = [];      // 第一個參數是 GUID 字串的實體（構件、關聯、樓層…）

    let inStr = false, start = 0;
    for (let i = 0; i < cleanBody.length; i++) {
      const ch = cleanBody.charCodeAt(i);
      if (ch === 39) { inStr = !inStr; continue; }        // '
      if (inStr) continue;
      if (ch === 47 && cleanBody.charCodeAt(i + 1) === 42) {  // /* 註解 */（STEP 允許）
        const close = cleanBody.indexOf('*/', i + 2);
        const end = close < 0 ? cleanBody.length : close + 2;
        if (!cleanBody.slice(start, i).trim()) start = end;   // 註解在敘述開頭：直接略過
        i = end - 1;
        continue;
      }
      if (ch !== 59) continue;                            // ;
      const st = cleanBody.slice(start, i).trim().replace(/\/\*[\s\S]*?\*\//g, '');
      start = i + 1;
      if (!st || st[0] !== '#') continue;
      const eq = st.indexOf('=');
      if (eq < 0) continue;
      const id = parseInt(st.slice(1, eq), 10);
      const rest = st.slice(eq + 1).trim();
      const op = rest.indexOf('(');
      const cl = rest.lastIndexOf(')');
      if (isNaN(id) || op < 0 || cl < 0) continue;
      const type = rest.slice(0, op).trim().toUpperCase();
      const argsRaw = rest.slice(op + 1, cl);
      const ent = { id, type, argsRaw };
      map.set(id, ent);
      if (argsRaw[0] === "'") rooted.push(ent);
      if (type === 'IFCPROJECT') projectEnt = ent;
      if (!fallbackSiUnit && type === 'IFCSIUNIT' && argsRaw.includes('.LENGTHUNIT.') && argsRaw.includes('.METRE.')) {
        fallbackSiUnit = ent;
      }
    }

    const getEnt = id => (id == null ? null : map.get(id) || null);
    const getArgs = ent => {
      if (!ent) return [];
      if (!ent._args) ent._args = _splitArgs(ent.argsRaw);
      return ent._args;
    };

    // 1. 從 IFCPROJECT -> UnitsInContext 判斷主長度單位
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
      const unitAssign = getEnt(_refId(getArgs(projectEnt)[8]));
      if (unitAssign && unitAssign.type === 'IFCUNITASSIGNMENT') {
        for (const uid of _refList(getArgs(unitAssign)[0])) {
          if (resolveUnit(getEnt(uid))) { unitFound = true; break; }
        }
      }
    }
    if (!unitFound && fallbackSiUnit) resolveUnit(fallbackSiUnit);

    // 2. 幾何基本元素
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
    // IFCCARTESIANPOINTLIST2D／3D 的座標串 ((x,y,z),(x,y,z),...)
    const getPointList = id => {
      const e = getEnt(id);
      if (!e) return [];
      const out = [];
      const re = /\(([^()]*)\)/g;
      let m;
      while ((m = re.exec(e.argsRaw))) {
        const n = m[1].split(',').map(parseFloat);
        if (n.length >= 2 && !isNaN(n[0])) out.push([n[0], n[1] || 0, n[2] || 0]);
      }
      return out;
    };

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
      const M = _matMul(getPlacementMatrix(_refId(a[0])), getAxisMatrix(_refId(a[1])));
      placementCache.set(id, M);
      return M;
    };

    // 曲線上的代表點（只用來算外框；圓／橢圓取外切矩形四角）
    const getCurvePts = (id, depth = 0) => {
      const e = getEnt(id);
      if (!e || depth > 8) return [];
      const a = getArgs(e);
      switch (e.type) {
        case 'IFCPOLYLINE':
          return _refList(a[0]).map(getPoint);
        case 'IFCINDEXEDPOLYCURVE':
          return getPointList(_refId(a[0]));
        case 'IFCCOMPOSITECURVE': {
          const out = [];
          _refList(a[0]).forEach(sid => {
            const seg = getEnt(sid);
            if (seg) out.push(...getCurvePts(_refId(getArgs(seg)[2]), depth + 1));
          });
          return out;
        }
        case 'IFCTRIMMEDCURVE': {
          const basis = getEnt(_refId(a[0]));
          if (basis && basis.type === 'IFCLINE') {
            return [..._refList(a[1]), ..._refList(a[2])].map(getPoint);
          }
          return getCurvePts(_refId(a[0]), depth + 1);
        }
        case 'IFCCIRCLE':
        case 'IFCELLIPSE': {
          const M = getAxisMatrix(_refId(a[0]));
          const r1 = parseFloat(a[1]) || 0;
          const r2 = e.type === 'IFCELLIPSE' ? (parseFloat(a[2]) || 0) : r1;
          if (r1 <= 0) return [];
          return [[-r1, -r2, 0], [r1, -r2, 0], [r1, r2, 0], [-r1, r2, 0]].map(c => _matTransformPt(M, c));
        }
        default:
          return [];
      }
    };

    // 截面輪廓的 2D 點群（已套用輪廓自己的 Position）
    const getProfilePts = id => {
      const e = getEnt(id);
      if (!e) return null;
      const a = getArgs(e);
      if (e.type === 'IFCARBITRARYCLOSEDPROFILEDEF' || e.type === 'IFCARBITRARYPROFILEDEFWITHVOIDS' || e.type === 'IFCARBITRARYOPENPROFILEDEF') {
        const pts = getCurvePts(_refId(a[2]));
        return pts.length >= 2 ? pts : null;
      }
      if (e.type === 'IFCCIRCLEPROFILEDEF' || e.type === 'IFCCIRCLEHOLLOWPROFILEDEF') {
        const M_p = getAxisMatrix(_refId(a[2]));
        const r = parseFloat(a[3]) || 0;
        if (r <= 0) return null;
        return [[-r, -r, 0], [r, -r, 0], [r, r, 0], [-r, r, 0]].map(c => _matTransformPt(M_p, c));
      }
      if (e.type === 'IFCDERIVEDPROFILEDEF') {
        return getProfilePts(_refId(a[2]));
      }
      // 矩形與其他參數化斷面（I、L、U、T、C…）：參數 3、4 取外框寬深
      if (e.type.endsWith('PROFILEDEF')) {
        const w = parseFloat(a[3]) || 0;
        const d = parseFloat(a[4]) || 0;
        if (w <= 0 || d <= 0) return null;
        const M_p = getAxisMatrix(_refId(a[2]));
        return [[-w / 2, -d / 2, 0], [w / 2, -d / 2, 0], [w / 2, d / 2, 0], [-w / 2, d / 2, 0]].map(c => _matTransformPt(M_p, c));
      }
      return null;
    };

    // 外框累加器：在構件本地座標中累計 min/max
    const newBox = () => ({ x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity, n: 0 });
    const addPt = (b, p) => {
      if (!isFinite(p[0]) || !isFinite(p[1]) || !isFinite(p[2])) return;
      if (p[0] < b.x0) b.x0 = p[0]; if (p[0] > b.x1) b.x1 = p[0];
      if (p[1] < b.y0) b.y0 = p[1]; if (p[1] > b.y1) b.y1 = p[1];
      if (p[2] < b.z0) b.z0 = p[2]; if (p[2] > b.z1) b.z1 = p[2];
      b.n++;
    };
    const boxCorners = b => {
      const out = [];
      for (const x of [b.x0, b.x1]) for (const y of [b.y0, b.y1]) for (const z of [b.z0, b.z1]) out.push([x, y, z]);
      return out;
    };

    const addFacePts = (faceId, M, b) => {
      const face = getEnt(faceId);
      if (!face) return;
      _refList(getArgs(face)[0]).forEach(bid => {
        const bound = getEnt(bid);
        if (!bound) return;
        const loop = getEnt(_refId(getArgs(bound)[0]));
        if (!loop || loop.type !== 'IFCPOLYLOOP') return;
        _refList(getArgs(loop)[0]).forEach(pid => addPt(b, _matTransformPt(M, getPoint(pid))));
      });
    };
    const addShellPts = (shellId, M, b) => {
      const shell = getEnt(shellId);
      if (!shell) return;
      _refList(getArgs(shell)[0]).forEach(fid => addFacePts(fid, M, b));
    };

    // 同一個 RepresentationMap 被很多構件引用（Revit 族群實例），本地外框與三角網格只算一次
    const repMapBoxCache = new Map();
    const repMapMeshCache = new Map();
    const MAX_ITEM_TRIS = 3000;
    const MAX_TOTAL_TRIS = 250000;
    let totalTriCount = 0;

    const getCartesianTransform = opId => {
      const opEnt = getEnt(opId);
      if (!opEnt || !opEnt.type.startsWith('IFCCARTESIANTRANSFORMATIONOPERATOR')) return _matIdentity();
      const oa = getArgs(opEnt);
      const ux = _vNorm(getDir(_refId(oa[0])) || [1, 0, 0]);
      const uy = _vNorm(getDir(_refId(oa[1])) || [0, 1, 0]);
      const loc = getPoint(_refId(oa[2]));
      const sc = parseFloat(oa[3]) || 1;
      const uz = _vNorm(getDir(_refId(oa[4])) || [0, 0, 1]);
      return [
        ux[0] * sc, uy[0] * sc, uz[0] * sc, loc[0],
        ux[1] * sc, uy[1] * sc, uz[1] * sc, loc[1],
        ux[2] * sc, uy[2] * sc, uz[2] * sc, loc[2],
        0, 0, 0, 1
      ];
    };

    const _pushTri = (tris, p0, p1, p2) => {
      if (tris.length >= MAX_ITEM_TRIS * 9 || totalTriCount >= MAX_TOTAL_TRIS) return;
      tris.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
      totalTriCount++;
    };
    const _pushPoly = (tris, pts) => {
      if (pts.length < 3) return;
      for (let i = 1; i + 1 < pts.length; i++) _pushTri(tris, pts[0], pts[i], pts[i + 1]);
    };
    const _addFaceTris = (faceId, M, tris) => {
      const face = getEnt(faceId);
      if (!face) return;
      const bid = _refList(getArgs(face)[0])[0];
      const bound = getEnt(bid);
      if (!bound) return;
      const loop = getEnt(_refId(getArgs(bound)[0]));
      if (!loop || loop.type !== 'IFCPOLYLOOP') return;
      const pts = _refList(getArgs(loop)[0]).map(pid => _matTransformPt(M, getPoint(pid)));
      _pushPoly(tris, pts);
    };
    const _addShellTris = (shellId, M, tris) => {
      const shell = getEnt(shellId);
      if (!shell) return;
      _refList(getArgs(shell)[0]).forEach(fid => _addFaceTris(fid, M, tris));
    };

    const collectTris = (repItemId, M, tris, depth = 0) => {
      if (tris.length >= MAX_ITEM_TRIS * 9 || totalTriCount >= MAX_TOTAL_TRIS) return;
      const e = getEnt(repItemId);
      if (!e || depth > 10) return;
      const a = getArgs(e);
      switch (e.type) {
        case 'IFCEXTRUDEDAREASOLID': {
          const profPts = getProfilePts(_refId(a[0]));
          const depthVal = parseFloat(a[3]) || 0;
          if (!profPts || profPts.length < 3 || depthVal <= 0) return;
          const M_total = _matMul(M, getAxisMatrix(_refId(a[1])));
          const dirN = _vNorm(getDir(_refId(a[2])) || [0, 0, 1]);
          const ev = [dirN[0] * depthVal, dirN[1] * depthVal, dirN[2] * depthVal];
          const bot = profPts.map(p => _matTransformPt(M_total, p));
          const top = profPts.map(p => _matTransformPt(M_total, [p[0] + ev[0], p[1] + ev[1], p[2] + ev[2]]));
          _pushPoly(tris, [...bot].reverse());
          _pushPoly(tris, top);
          for (let i = 0; i < bot.length; i++) {
            const j = (i + 1) % bot.length;
            _pushTri(tris, bot[i], bot[j], top[j]);
            _pushTri(tris, bot[i], top[j], top[i]);
          }
          return;
        }
        case 'IFCFACETEDBREP':
        case 'IFCFACETEDBREPWITHVOIDS':
        case 'IFCMANIFOLDSOLIDBREP':
          _addShellTris(_refId(a[0]), M, tris);
          return;
        case 'IFCFACEBASEDSURFACEMODEL':
        case 'IFCSHELLBASEDSURFACEMODEL':
          _refList(a[0]).forEach(sid => _addShellTris(sid, M, tris));
          return;
        case 'IFCCONNECTEDFACESET':
        case 'IFCCLOSEDSHELL':
        case 'IFCOPENSHELL':
          _addShellTris(repItemId, M, tris);
          return;
        case 'IFCTRIANGULATEDFACESET': {
          const pts = getPointList(_refId(a[0])).map(p => _matTransformPt(M, p));
          const rawIdx = a[3] || '';
          const re = /\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/g;
          let m;
          while ((m = re.exec(rawIdx)) !== null) {
            const i0 = +m[1] - 1, i1 = +m[2] - 1, i2 = +m[3] - 1;
            if (pts[i0] && pts[i1] && pts[i2]) _pushTri(tris, pts[i0], pts[i1], pts[i2]);
          }
          return;
        }
        case 'IFCPOLYGONALFACESET': {
          const pts = getPointList(_refId(a[0])).map(p => _matTransformPt(M, p));
          _refList(a[2]).forEach(fid => {
            const fe = getEnt(fid);
            if (!fe) return;
            const fa = getArgs(fe)[0] || '';
            const idx = fa.replace(/[()]/g, '').split(',').map(s => parseInt(s, 10) - 1).filter(n => !isNaN(n));
            _pushPoly(tris, idx.map(k => pts[k]).filter(Boolean));
          });
          return;
        }
        case 'IFCBOOLEANCLIPPINGRESULT':
        case 'IFCBOOLEANRESULT':
          collectTris(_refId(a[1]), M, tris, depth + 1);
          return;
        case 'IFCMAPPEDITEM': {
          const repMapId = _refId(a[0]);
          const M_op = getCartesianTransform(_refId(a[1]));
          const M_total = _matMul(M, M_op);
          let localTris = repMapMeshCache.get(repMapId);
          if (!localTris) {
            const rm = getEnt(repMapId);
            const rma = rm ? getArgs(rm) : [];
            const M_origin = getAxisMatrix(_refId(rma[0]));
            const rep = getEnt(_refId(rma[1]));
            localTris = [];
            if (rep) _refList(getArgs(rep)[3]).forEach(iid => collectTris(iid, M_origin, localTris, depth + 1));
            repMapMeshCache.set(repMapId, localTris);
          }
          for (let i = 0; i + 8 < localTris.length; i += 9) {
            const p0 = _matTransformPt(M_total, [localTris[i], localTris[i + 1], localTris[i + 2]]);
            const p1 = _matTransformPt(M_total, [localTris[i + 3], localTris[i + 4], localTris[i + 5]]);
            const p2 = _matTransformPt(M_total, [localTris[i + 6], localTris[i + 7], localTris[i + 8]]);
            _pushTri(tris, p0, p1, p2);
          }
          return;
        }
      }
    };

    const collectPts = (repItemId, M, b, depth = 0) => {
      const e = getEnt(repItemId);
      if (!e || depth > 10) return;
      const a = getArgs(e);
      switch (e.type) {
        case 'IFCEXTRUDEDAREASOLID': {
          const profPts = getProfilePts(_refId(a[0]));
          const depthVal = parseFloat(a[3]) || 0;
          if (!profPts || depthVal <= 0) return;
          const M_total = _matMul(M, getAxisMatrix(_refId(a[1])));
          const dirN = _vNorm(getDir(_refId(a[2])) || [0, 0, 1]);
          const ev = [dirN[0] * depthVal, dirN[1] * depthVal, dirN[2] * depthVal];
          profPts.forEach(p => {
            addPt(b, _matTransformPt(M_total, p));
            addPt(b, _matTransformPt(M_total, [p[0] + ev[0], p[1] + ev[1], p[2] + ev[2]]));
          });
          return;
        }
        case 'IFCBOUNDINGBOX': {
          const c = getPoint(_refId(a[0]));
          const xd = parseFloat(a[1]) || 0, yd = parseFloat(a[2]) || 0, zd = parseFloat(a[3]) || 0;
          boxCorners({ x0: c[0], y0: c[1], z0: c[2], x1: c[0] + xd, y1: c[1] + yd, z1: c[2] + zd })
            .forEach(p => addPt(b, _matTransformPt(M, p)));
          return;
        }
        case 'IFCFACETEDBREP':
        case 'IFCFACETEDBREPWITHVOIDS':
        case 'IFCMANIFOLDSOLIDBREP':
          addShellPts(_refId(a[0]), M, b);
          return;
        case 'IFCFACEBASEDSURFACEMODEL':
        case 'IFCSHELLBASEDSURFACEMODEL':
          _refList(a[0]).forEach(sid => addShellPts(sid, M, b));
          return;
        case 'IFCCONNECTEDFACESET':
        case 'IFCCLOSEDSHELL':
        case 'IFCOPENSHELL':
          addShellPts(repItemId, M, b);
          return;
        case 'IFCTRIANGULATEDFACESET':
        case 'IFCPOLYGONALFACESET':
          getPointList(_refId(a[0])).forEach(p => addPt(b, _matTransformPt(M, p)));
          return;
        case 'IFCSWEPTDISKSOLID': {
          const r = parseFloat(a[1]) || 0;
          getCurvePts(_refId(a[0])).forEach(p => {
            [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]]
              .forEach(o => addPt(b, _matTransformPt(M, [p[0] + o[0], p[1] + o[1], p[2] + o[2]])));
          });
          return;
        }
        case 'IFCREVOLVEDAREASOLID': {
          // 只取斷面本身（低估，但這類多為管件，只統計不算幾何）
          const profPts = getProfilePts(_refId(a[0]));
          if (!profPts) return;
          const M_total = _matMul(M, getAxisMatrix(_refId(a[1])));
          profPts.forEach(p => addPt(b, _matTransformPt(M_total, p)));
          return;
        }
        case 'IFCBOOLEANCLIPPINGRESULT':
        case 'IFCBOOLEANRESULT':
          collectPts(_refId(a[1]), M, b, depth + 1);
          return;
        case 'IFCMAPPEDITEM': {
          const repMapId = _refId(a[0]);
          const repMap = getEnt(repMapId);
          if (!repMap || repMap.type !== 'IFCREPRESENTATIONMAP') return;
          let local = repMapBoxCache.get(repMapId);
          if (!local) {
            local = newBox();
            const rArgs = getArgs(repMap);
            const M_origin = getAxisMatrix(_refId(rArgs[0]));
            const shapeRep = getEnt(_refId(rArgs[1]));
            if (shapeRep) _refList(getArgs(shapeRep)[3]).forEach(iid => collectPts(iid, M_origin, local, depth + 1));
            repMapBoxCache.set(repMapId, local);
          }
          if (!local.n) return;
          const M_op = getCartesianTransform(_refId(a[1]));
          const M_next = _matMul(M, M_op);
          boxCorners(local).forEach(p => addPt(b, _matTransformPt(M_next, p)));
          return;
        }
        default:
          return;
      }
    };

    // 3. 關聯：類型、系統、樓層、本程式自己的 Pset
    const typeNameOf = new Map();   // 構件 id → 類型物件名稱
    const systemsOf = new Map();    // 構件 id → [系統名稱]
    const storeyOf = new Map();     // 構件 id → 樓層 id
    const deviceTypeOf = new Map(); // 構件 id → Pset_AIDC_Engineering.DeviceType
    const powerKwOf = new Map();    // 構件 id → Revit 功率屬性 (kW)
    const storeys = [];
    const aidcPsets = new Map();    // pset id → DeviceType
    const powerPsets = new Map();   // pset id → kW

    for (const ent of rooted) {
      if (ent.type === 'IFCPROPERTYSET') {
        const isAidc = ent.argsRaw.includes("'Pset_AIDC_Engineering'");
        for (const pid of _refList(getArgs(ent)[4])) {
          const pa = getArgs(getEnt(pid));
          const pname = _unquote(pa[0]);
          if (isAidc && pname === 'DeviceType') {
            const m = (pa[2] || '').match(/'((?:[^']|'')*)'/);
            if (m) aidcPsets.set(ent.id, _decodeStep(m[1]));
          } else if (/^(TotalWattage|PowerKw|CoolingCapacity|NominalPower)$/i.test(pname)) {
            const nm = (pa[2] || '').match(/\(([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\)/);
            if (nm) {
              let v = parseFloat(nm[1]);
              if (/watt/i.test(pname)) v /= 1000;
              if (v > 0 && !powerPsets.has(ent.id)) powerPsets.set(ent.id, Math.round(v * 100) / 100);
            }
          }
        }
      }
    }

    for (const ent of rooted) {
      switch (ent.type) {
        case 'IFCBUILDINGSTOREY': {
          const a = getArgs(ent);
          storeys.push({ id: ent.id, name: _unquote(a[2]), elevation: parseFloat(a[9]) || 0 });
          break;
        }
        case 'IFCRELDEFINESBYTYPE': {
          const a = getArgs(ent);
          const tName = _unquote(getArgs(getEnt(_refId(a[5])))[2]);
          if (tName) _refList(a[4]).forEach(oid => typeNameOf.set(oid, tName));
          break;
        }
        case 'IFCRELASSIGNSTOGROUP': {
          const a = getArgs(ent);
          const grp = getEnt(_refId(a[6]));
          if (!grp || !SYSTEM_TYPES.has(grp.type)) break;
          const sName = _unquote(getArgs(grp)[2]);
          if (!sName) break;
          _refList(a[4]).forEach(oid => {
            const arr = systemsOf.get(oid) || [];
            if (!arr.includes(sName)) arr.push(sName);
            systemsOf.set(oid, arr);
          });
          break;
        }
        case 'IFCRELCONTAINEDINSPATIALSTRUCTURE': {
          const a = getArgs(ent);
          const sid = _refId(a[5]);
          _refList(a[4]).forEach(oid => storeyOf.set(oid, sid));
          break;
        }
        case 'IFCRELDEFINESBYPROPERTIES': {
          if (!aidcPsets.size && !powerPsets.size) break;
          const a = getArgs(ent);
          const pid = _refId(a[5]);
          const dt = aidcPsets.get(pid);
          if (dt) _refList(a[4]).forEach(oid => deviceTypeOf.set(oid, dt));
          const pkw = powerPsets.get(pid);
          if (pkw > 0) _refList(a[4]).forEach(oid => powerKwOf.set(oid, pkw));
          break;
        }
      }
    }
    const storeyName = new Map(storeys.map(s => [s.id, s.name]));

    // 4. 構件
    const items = [];
    const counted = [];
    const pipeSegments = [];
    const pipeFittings = [];
    const stats = { entities: map.size, elements: 0, withGeom: 0, countOnly: 0, noGeom: 0, ports: 0 };
    const _calcShapeBox = rep => {
      if (!rep || rep.type !== 'IFCPRODUCTDEFINITIONSHAPE') return null;
      const reps = _refList(getArgs(rep)[2]).map(getEnt).filter(Boolean);
      const ids = reps.map(sr => _unquote(getArgs(sr)[1]));
      const useOnlyBody = ids.includes('Body');
      const b = newBox();
      reps.forEach((sr, i) => {
        if (ids[i] === 'Axis' || (useOnlyBody && ids[i] !== 'Body')) return;
        _refList(getArgs(sr)[3]).forEach(iid => collectPts(iid, _matIdentity(), b));
      });
      return b.n ? b : null;
    };
    const _worldBoxFromLocal = (M, b) => {
      const pts = boxCorners(b).map(p => _matTransformPt(M, p));
      let minZ = Infinity, maxZ = -Infinity, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      pts.forEach(p => {
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
        if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
      });
      const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(a => _matTransformVec(M, a));
      let best = axes[0], bestLen = Math.hypot(axes[0][0], axes[0][1]);
      if (bestLen < 0.999) {
        for (let i = 1; i < 3; i++) {
          const l = Math.hypot(axes[i][0], axes[i][1]);
          if (l > bestLen) { bestLen = l; best = axes[i]; }
        }
      }
      const rotRad = bestLen > 1e-6 ? Math.atan2(best[1], best[0]) : 0;
      const cu = Math.cos(rotRad), su = Math.sin(rotRad);
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      pts.forEach(p => {
        const u = p[0] * cu + p[1] * su;
        const v = -p[0] * su + p[1] * cu;
        if (u < u0) u0 = u; if (u > u1) u1 = u;
        if (v < v0) v0 = v; if (v > v1) v1 = v;
      });
      const _r6 = v => Math.round(v * 1e6) / 1e6;
      return {
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
        z: minZ,
        w: _r6(u1 - u0),
        d: _r6(v1 - v0),
        h: _r6(maxZ - minZ),
        rotRad,
      };
    };

    for (const ent of rooted) {
      if (ent.type === 'IFCDISTRIBUTIONPORT' || ent.type === 'IFCPORT') { stats.ports++; continue; }
      if (SKIP_TYPES.has(ent.type) || ent.type.startsWith('IFCREL') || ent.type.endsWith('TYPE')) continue;
      const a = getArgs(ent);
      if (a.length < 7) continue;
      const placeEnt = getEnt(_refId(a[5]));
      if (!placeEnt || placeEnt.type !== 'IFCLOCALPLACEMENT') continue;
      const repEnt = getEnt(_refId(a[6]));
      stats.elements++;

      const name = _unquote(a[2]);
      const { family, typeName } = _splitRevitName(name, typeNameOf.get(ent.id));
      const rec = {
        id: ent.id,
        globalId: _unquote(a[0]),
        ifcType: ent.type,
        name: name || ent.type.replace(/^IFC/, ''),
        family,
        typeName,
        objectType: _unquote(a[4]),
        systems: systemsOf.get(ent.id) || [],
        storey: storeyName.get(storeyOf.get(ent.id)) || '',
        deviceType: deviceTypeOf.get(ent.id) || '',
      };

      if (COUNT_ONLY_TYPES.has(ent.type) && !rec.deviceType) {
        stats.countOnly++;
        if (SEGMENT_TYPES.has(ent.type)) {
          const sb = _calcShapeBox(repEnt);
          if (sb) {
            const M_seg = getPlacementMatrix(_refId(a[5]));
            const dx = sb.x1 - sb.x0, dy = sb.y1 - sb.y0, dz = sb.z1 - sb.z0;
            const cx = (sb.x0 + sb.x1) / 2, cy = (sb.y0 + sb.y1) / 2, cz = (sb.z0 + sb.z1) / 2;
            let p0, p1, d;
            if (dx >= dy && dx >= dz) {
              p0 = [sb.x0, cy, cz]; p1 = [sb.x1, cy, cz]; d = Math.max(dy, dz);
            } else if (dy >= dx && dy >= dz) {
              p0 = [cx, sb.y0, cz]; p1 = [cx, sb.y1, cz]; d = Math.max(dx, dz);
            } else {
              p0 = [cx, cy, sb.z0]; p1 = [cx, cy, sb.z1]; d = Math.max(dx, dy);
            }
            const w0 = _matTransformPt(M_seg, p0);
            const w1 = _matTransformPt(M_seg, p1);
            const len = Math.hypot(w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]);
            if (len > 1e-3) {
              rec.length = len;
              pipeSegments.push({
                ifcType: ent.type,
                systems: rec.systems,
                x0: w0[0], y0: w0[1], z0: w0[2],
                x1: w1[0], y1: w1[1], z1: w1[2],
                d: Math.max(d, 20),
                len,
              });
            }
          }
        } else {
          // 管件／閥門：萃取外框中心與尺寸供 2D/3D 參考層顯示
          const fb = _calcShapeBox(repEnt);
          if (fb) {
            const M_fit = getPlacementMatrix(_refId(a[5]));
            const fwb = _worldBoxFromLocal(M_fit, fb);
            pipeFittings.push({
              ifcType: ent.type,
              systems: rec.systems,
              x: fwb.x, y: fwb.y, z: fwb.z + fwb.h / 2,
              w: Math.max(fwb.w, 40),
              d: Math.max(fwb.d, 40),
              h: Math.max(fwb.h, 40),
            });
          }
        }
        counted.push(rec);
        continue;
      }
      const b = _calcShapeBox(repEnt);
      if (!b) { stats.noGeom++; continue; }

      const M_place = getPlacementMatrix(_refId(a[5]));
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, cz0 = b.z0;
      const wb = _worldBoxFromLocal(M_place, b);
      // P2-6b：萃取構件本地三角網格（置於中心 (cx, cy, cz0) 相對座標，上限保護效能）
      let meshTris = null;
      if (totalTriCount < MAX_TOTAL_TRIS && repEnt && repEnt.type === 'IFCPRODUCTDEFINITIONSHAPE') {
        const reps = _refList(getArgs(repEnt)[2]).map(getEnt).filter(Boolean);
        const ids = reps.map(sr => _unquote(getArgs(sr)[1]));
        const useOnlyBody = ids.includes('Body');
        const rawTris = [];
        reps.forEach((sr, i) => {
          if (ids[i] === 'Axis' || (useOnlyBody && ids[i] !== 'Body')) return;
          _refList(getArgs(sr)[3]).forEach(iid => collectTris(iid, _matIdentity(), rawTris));
        });
        if (rawTris.length >= 9) {
          const bh = b.z1 - b.z0;
          const out = new Float32Array(rawTris.length);
          for (let i = 0; i + 2 < rawTris.length; i += 3) {
            out[i] = rawTris[i] - cx;
            out[i + 1] = rawTris[i + 2] - cz0 - bh / 2;
            out[i + 2] = -(rawTris[i + 1] - cy);
          }
          meshTris = out;
        }
      }
      items.push({
        ...rec,
        kw: powerKwOf.get(ent.id) || 0,
        x: wb.x, y: wb.y, z: wb.z,
        w: wb.w, d: wb.d, h: wb.h,
        rotRad: wb.rotRad,
        meshTris,
      });
      stats.withGeom++;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    items.forEach(it => {
      const r = Math.hypot(it.w / 2, it.d / 2);
      minX = Math.min(minX, it.x - r); maxX = Math.max(maxX, it.x + r);
      minY = Math.min(minY, it.y - r); maxY = Math.max(maxY, it.y + r);
    });
    if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 1000; maxY = 1000; }

    return { items, counted, pipeSegments, pipeFittings, storeys, stats, bounds: { minX, minY, maxX, maxY }, unitScale, unitLabel };
  }

  // ── 將解析出來的 IFC 構件直接寫入 state.objects（可完全編輯） ──
  // V1.9e：沒有變成物件的構件（管線、管件、只統計、未分類、排除以外）附掛到「包住它的物件」，3D 跟著宿主移動。
  // 宿主條件：物件平面外框（含旋轉）包住構件平面中心，且構件高度中點落在物件高度範圍內；取平面面積最小者。
  // 找不到再放寬為只看平面；仍找不到則維持原位。只處理有外框的 parsed.items（Revit 只統計的管段沒有外框，維持原位）。
  function _attachLooseItems(parsed, created, targetOf, minX, maxY, unitScale, offsetX, offsetY) {
    if (!created.length) return 0;
    const hosts = created.map(o => {
      const r = -(o.rot || 0) * Math.PI / 180;   // 物件本地座標 → 平面座標的反向旋轉
      return { o, cos: Math.cos(r), sin: Math.sin(r), area: (o.w || 0) * (o.d || 0),
        z0: o.elevation || 0, z1: (o.elevation || 0) + (o.h || 0) };
    }).sort((a, b) => a.area - b.area);
    const inside = (h, x, y) => {
      const dx = x - h.o.x, dy = y - h.o.y;
      const u = dx * h.cos - dy * h.sin, v = dx * h.sin + dy * h.cos;
      return Math.abs(u) <= (h.o.w || 0) / 2 + 1 && Math.abs(v) <= (h.o.d || 0) / 2 + 1;
    };
    let n = 0;
    parsed.items.forEach(it => {
      const t = targetOf.get(it);
      if (t === 'exclude' || IfcClassify.isImportTarget(t)) return;
      const x = (it.x - minX) * unitScale + offsetX, y = (maxY - it.y) * unitScale + offsetY;
      const zc = (it.z + it.h / 2) * unitScale;
      const host = hosts.find(h => inside(h, x, y) && zc >= h.z0 - 1 && zc <= h.z1 + 1) || hosts.find(h => inside(h, x, y));
      if (host) { host.o.ifcRef.attached.push(it.id); n++; }
    });
    return n;
  }

  function importAsObjects(parsed, opts = {}) {
    const unitScale = opts.unitScale ?? parsed.unitScale ?? 1;
    const skipSlabs = opts.skipSlabs !== false;
    const offsetX = opts.offsetX ?? 1000;
    const offsetY = opts.offsetY ?? 1000;

    // 依分類結果（IfcClassify）決定每個構件匯入成什麼；排除／只統計／未分類都不產生物件。
    // opts.groups：確認畫面改過的分組（P2-3）；沒有就用自動建議
    const groups = opts.groups || IfcClassify.groupItems(parsed);
    const targetOf = new Map();
    groups.forEach(g => g.items.forEach(it => targetOf.set(it, g.target)));
    const filtered = parsed.items.filter(it => {
      if (!IfcClassify.isImportTarget(targetOf.get(it))) return false;
      return !(skipSlabs && /FLOOR\s*SLAB/i.test(it.name));
    });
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

    // 標籤：本程式自己匯出的檔沿用原標籤；其他（Revit）依類型預設前綴編號（R-01、CDU-01…），
    // 由上而下、由左而右排序，接續場上同類型既有的最大編號；牆不加標籤（數量多，畫面會很亂）
    const placed = filtered.map(it => ({
      it,
      appType: targetOf.get(it),
      wx: (it.x - minX) * unitScale + offsetX,
      wy: (maxY - it.y) * unitScale + offsetY, // Y 軸翻轉：IFC Y 向上 -> 畫布 Y 向下
    }));
    placed.sort((a, b) => a.appType.localeCompare(b.appType) || Math.round(a.wy / 500) - Math.round(b.wy / 500) || a.wx - b.wx);
    const nextNo = {};
    const labelFor = (appType, it) => {
      if (it.deviceType) return it.name.slice(0, 24);
      if (appType === 'wall' || appType === 'pillar') return '';
      const def = typeof getObjDef === 'function' ? getObjDef(appType) : null;
      const dflt = def?.props?.find(p => p.key === 'label')?.default || appType.toUpperCase();
      const m = dflt.match(/^(.*?)(\d+)$/);
      if (!m) return dflt;
      const prefix = m[1], width = m[2].length;
      if (!(appType in nextNo)) {
        const re = new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\d+)$');
        let max = 0;
        (typeof state !== 'undefined' ? state.objects : []).forEach(o => {
          const mm = o.type === appType && typeof o.label === 'string' && o.label.match(re);
          if (mm) max = Math.max(max, +mm[1]);
        });
        nextNo[appType] = max + 1;
      }
      return prefix + String(nextNo[appType]++).padStart(width, '0');
    };

    const created = [];
    placed.forEach(({ it, appType, wx, wy }) => {
      const wMm = Math.max(50, Math.round(it.w * unitScale));
      const dMm = Math.max(50, Math.round(it.d * unitScale));
      const hMm = Math.max(50, Math.round(it.h * unitScale));
      const elevMm = Math.max(0, Math.round(it.z * unitScale));
      // Y 軸翻轉導致旋轉方向取負號
      const rotDeg = Math.round(((-it.rotRad * 180 / Math.PI) % 360 + 360) % 360);

      const overrides = {
        w: wMm,
        d: dMm,
        h: hMm,
        rot: rotDeg,
        elevation: elevMm,
        label: labelFor(appType, it),
        floor: (appType === 'pillar') ? null : ((typeof state !== 'undefined') ? (state.currentFloor ?? 0) : 0),
        ifcFamily: it.family || undefined,
      };
      if (it.kw > 0) overrides.kw = it.kw;
      const obj = createObject(appType, wx, wy, overrides);
      if (obj) {
        // V1.9e：記下對應的 IFC 構件與匯入當下的位置，3D 細部幾何依「目前 − 匯入」的位移跟著物件移動
        obj.ifcRef = { eid: it.id, x0: obj.x, y0: obj.y, e0: obj.elevation || 0, r0: obj.rot || 0, attached: [] };
        state.objects.push(obj);
        created.push(obj);
        if (it.meshTris && opts.keepRawMesh !== false) {
          _meshMap.set(obj.id, { tris: it.meshTris, unitScale });
        }
      }
    });

    _attachLooseItems(parsed, created, targetOf, minX, maxY, unitScale, offsetX, offsetY);
    // V1.9e：匯入時有對應物件（或附掛）的構件；物件之後被刪除時，3D 依此把幾何隱藏。存在 _overlay → 隨 IndexedDB 快取保存
    _overlay.importedEids = created.flatMap(o => [o.ifcRef.eid, ...o.ifcRef.attached]);

    _overlay.minX = minX;
    _overlay.maxY = maxY;
    _overlay.unitScale = unitScale;
    _overlay.offsetX = offsetX;
    _overlay.offsetY = offsetY;
    _overlay.pipes = (opts.pipeOverlay !== false && Array.isArray(parsed.pipeSegments)) ? parsed.pipeSegments : [];
    const baseFittings = (opts.pipeOverlay !== false && Array.isArray(parsed.pipeFittings)) ? parsed.pipeFittings : [];
    const countOverlay = (opts.pipeOverlay !== false)
      ? parsed.items.filter(it => targetOf.get(it) === 'count').map(it => ({
          ifcType: it.ifcType,
          systems: it.systems,
          x: it.x,
          y: it.y,
          z: it.z + it.h / 2,
          w: Math.max(it.w, 40),
          d: Math.max(it.d, 40),
          h: Math.max(it.h, 40),
        }))
      : [];
    _overlay.fittings = baseFittings.concat(countOverlay);
    _overlay.visible = true;

    // P2-7：若已載入 web-ifc 引擎，背景建立完整 3D BIM 幾何（排除使用者勾選「排除」的構件）
    const excludedIds = new Set();
    const ceilingIds = new Set();
    groups.forEach(g => {
      if (g.target === 'exclude') {
        g.items.forEach(it => excludedIds.add(it.id));
      } else if (/頂|roof|ceiling|屋頂|屋顶|樓板|楼板/i.test(`${g.family} ${g.typeName}`) || (g.size && g.size.h <= 400 && g.size.w * g.size.d >= 2000000)) {
        g.items.forEach(it => { if ((it.z * unitScale) >= 1500) ceilingIds.add(it.id); });
      }
    });
    if (_rawIfcText && typeof WebIFC !== 'undefined') {
      _extractWebIfcModel(_rawIfcText, excludedIds, ceilingIds);
    } else {
      _webIfcModel = null;
    }
    const pid = (typeof ProjectManager !== 'undefined' && ProjectManager.getCurrentMeta && ProjectManager.getCurrentMeta()?.id) || '';
    if (pid) _saveIdbCache(pid, excludedIds, ceilingIds);

    if (typeof selectObjects === 'function') selectObjects(created.map(o => o.id));
    if (typeof App !== 'undefined') {
      if (App.fitScene) App.fitScene();
      if (App.redraw) App.redraw();
      if (App.getActiveTab && App.getActiveTab() === 't3' && typeof Render3D !== 'undefined') {
        Render3D.build();
      }
    }
    _lastSummary = buildSummary(parsed, groups, created, opts.filename || '', unitScale);
    if (pid) _saveIdbCache(pid, excludedIds, ceilingIds, _lastSummary);
    if (opts.showSummary) _showSummary(_lastSummary);
    else if (typeof Toast !== 'undefined') {
      Toast.show(`已將 ${created.length} 個 IFC 構件匯入為可編輯圖面物件`, 'success');
    }
    return created.length;
  }

  // ── 載入 IFC 文字並開啟匯入預覽確認視窗 ──────────────────
  let _pendingParsed = null;
  let _pendingFilename = '';
  let _rawIfcText = '';

  function loadIfcText(text, filename = 'model.ifc', autoImport = false) {
    _rawIfcText = text;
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

  // ── 選檔：大檔解析要幾秒，先顯示「解析中」再開始（主執行緒，畫面會短暫停住） ──
  function openPicker() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.ifc';
    inp.onchange = () => {
      const file = inp.files?.[0];
      if (!file) return;
      const busy = _showBusy(`正在讀取 ${file.name}（${(file.size / 1048576).toFixed(1)} MB）…`);
      const reader = new FileReader();
      reader.onerror = () => { busy.remove(); if (typeof Toast !== 'undefined') Toast.show('讀取 IFC 檔失敗', 'error'); };
      reader.onload = () => {
        busy.setText(`正在解析 ${file.name}，大檔約需數秒…`);
        // 讓「解析中」先畫出來再開始同步解析
        setTimeout(() => {
          try { loadIfcText(String(reader.result || ''), file.name, false); }
          catch (err) {
            console.error(err);
            if (typeof Toast !== 'undefined') Toast.show('IFC 解析失敗：' + (err && err.message || err), 'error');
          } finally { busy.remove(); }
        }, 60);
      };
      reader.readAsText(file, 'utf-8');
    };
    inp.click();
  }

  function _showBusy(text) {
    const el = document.createElement('div');
    el.className = 'ifcm-busy';
    el.innerHTML = '<div class="ifcm-busy-box"><span class="ifcm-spinner"></span><span class="ifcm-busy-text"></span></div>';
    el.querySelector('.ifcm-busy-text').textContent = text;
    document.body.appendChild(el);
    return { remove: () => el.remove(), setText: t => { el.querySelector('.ifcm-busy-text').textContent = t; } };
  }

  // ── 確認畫面（V1.5 P2-3）：依「族群:類型」列出建議，使用者可改，確認後匯入 ──
  const _SOURCE_LABEL = { memory: '記住的', aidc: '本程式匯出', ifc: 'IFC 類別', rule: '關鍵字', none: '未分類', user: '已修改' };
  const _SPECIAL_OPTS = [['unknown', '未分類（不匯入）'], ['exclude', '排除'], ['count', '只統計數量']];
  // 不能從方塊外框建立的類型（標註、房間、折線）不列入選項
  const _NOT_TARGET = new Set(['dim', 'note', 'room', 'zone', 'pipe', 'cable_tray', 'busway', 'hot_contain']);
  const _CAT_LABEL = { it: 'IT', cooling: '冷卻', mechanical: '機械', electrical: '電力', structure: '結構', building: '建築', piping: '管路' };
  let _ui = null; // { groups, filter, query, unitScale, expand, remember }

  const _esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function _typeOptionsHtml() {
    if (_typeOptionsHtml._cache) return _typeOptionsHtml._cache;
    const byCat = {};
    if (typeof OBJ_TYPES !== 'undefined') {
      Object.entries(OBJ_TYPES).forEach(([k, d]) => {
        if (_NOT_TARGET.has(k)) return;
        (byCat[d.category] = byCat[d.category] || []).push(`<option value="${k}">${_esc(d.label)}</option>`);
      });
    }
    let html = `<optgroup label="不匯入">${_SPECIAL_OPTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</optgroup>`;
    Object.keys(_CAT_LABEL).forEach(c => { if (byCat[c]) html += `<optgroup label="${_CAT_LABEL[c]}">${byCat[c].join('')}</optgroup>`; });
    return (_typeOptionsHtml._cache = html);
  }

  function _filtered() {
    const q = (_ui.query || '').trim().toLowerCase();
    return _ui.groups.filter(g => {
      const f = _ui.filter;
      if (f === 'import' && !IfcClassify.isImportTarget(g.target)) return false;
      if (f !== 'all' && f !== 'import' && g.target !== f) return false;
      if (q && !(`${g.family} ${g.typeName} ${g.system} ${g.ifcType}`.toLowerCase().includes(q))) return false;
      return true;
    });
  }

  function _renderRows() {
    const tbody = document.querySelector('#ifc-import-modal .ifcm-tbody');
    if (!tbody) return;
    const rows = _filtered();
    const opts = _typeOptionsHtml();
    const sc = _ui.unitScale;
    tbody.innerHTML = rows.length ? rows.map(g => {
      const i = _ui.groups.indexOf(g);
      const cls = g.target === 'unknown' ? 'ifcm-row--unknown' : IfcClassify.isImportTarget(g.target) ? 'ifcm-row--import' : 'ifcm-row--skip';
      const size = `${Math.round(g.size.w * sc)}×${Math.round(g.size.d * sc)}×${Math.round(g.size.h * sc)}`;
      const nameHtml = _esc(g.family) + (g.typeName && g.typeName !== g.family ? `<span class="ifcm-type">：${_esc(g.typeName)}</span>` : '');
      return `<tr class="${cls}">
        <td class="ifcm-name" title="${_esc(g.key)}">${nameHtml}</td>
        <td class="ifcm-muted">${_esc(g.ifcType.replace(/^IFC/, ''))}</td>
        <td class="ifcm-num">${g.count}</td>
        <td class="ifcm-num ifcm-muted">${size}</td>
        <td class="ifcm-muted ifcm-sys" title="${_esc(g.system)}">${_esc(g.system)}</td>
        <td><select class="ifcm-select" data-i="${i}">${opts}</select></td>
        <td><span class="ifcm-src ifcm-src--${g.source}">${_SOURCE_LABEL[g.source] || g.source}</span></td>
      </tr>`;
    }).join('') : '<tr><td colspan="7" class="ifcm-empty">沒有符合的項目</td></tr>';
    tbody.querySelectorAll('.ifcm-select').forEach(sel => {
      const g = _ui.groups[+sel.dataset.i];
      sel.value = g.target;
      sel.addEventListener('change', () => {
        g.target = sel.value;
        g.source = 'user';
        _renderRows();
        _renderSummary();
      });
    });
  }

  function _renderSummary() {
    const m = document.getElementById('ifc-import-modal');
    if (!m) return;
    const s = IfcClassify.summarize(_ui.groups);
    const counted = (_pendingParsed.counted || []).length;
    m.querySelector('.ifcm-sum').innerHTML =
      `<span class="ifcm-sum-label">構件數</span>` +
      `<span class="ifcm-chip ifcm-chip--import">匯入 <b>${s.import}</b></span>` +
      `<span class="ifcm-chip ifcm-chip--unknown">未分類 <b>${s.unknown}</b></span>` +
      `<span class="ifcm-chip">只統計 <b>${s.count}</b></span>` +
      `<span class="ifcm-chip">排除 <b>${s.exclude}</b></span>` +
      `<span class="ifcm-chip ifcm-muted">管段／管件參考層 <b>${counted}</b>（2D/3D 顯示）</span>`;
    const filterCount = { all: _ui.groups.length, import: 0, unknown: 0, count: 0, exclude: 0 };
    _ui.groups.forEach(g => {
      if (IfcClassify.isImportTarget(g.target)) filterCount.import++;
      else if (g.target in filterCount) filterCount[g.target]++;
    });
    m.querySelectorAll('.ifcm-filter').forEach(b => {
      b.classList.toggle('ifcm-filter--on', b.dataset.f === _ui.filter);
      b.querySelector('.ifcm-filter-n').textContent = `${filterCount[b.dataset.f] ?? 0} 組`;
    });
    const btn = m.querySelector('.ifcm-go');
    btn.textContent = `匯入 ${s.import} 個物件`;
    btn.disabled = s.import === 0;
  }

  function openSettings() {
    document.getElementById('ifc-import-modal')?.remove();
    if (!_pendingParsed) { openPicker(); return; }
    const p = _pendingParsed;
    _ui = {
      groups: IfcClassify.groupItems(p),
      filter: 'all', query: '',
      unitScale: p.unitScale, expand: true, remember: true,
    };
    // 有未分類就先顯示未分類，讓使用者先處理
    if (_ui.groups.some(g => g.target === 'unknown')) _ui.filter = 'unknown';

    const units = [[1, '毫米 (mm)'], [10, '公分 (cm)'], [1000, '公尺 (m)'], [304.8, '英尺 (ft)'], [25.4, '英吋 (in)']];
    const unitOpts = units.map(([v, l]) => `<option value="${v}" ${Math.abs(v - p.unitScale) < 0.01 ? 'selected' : ''}>${l}</option>`).join('');
    const filters = [['all', '全部'], ['unknown', '未分類'], ['import', '要匯入'], ['count', '只統計'], ['exclude', '排除']];

    const modal = document.createElement('div');
    modal.id = 'ifc-import-modal';
    modal.className = 'ifcm-overlay';
    modal.innerHTML = `
      <div class="ifcm-box" role="dialog" aria-label="匯入 IFC 確認設備對應">
        <div class="ifcm-head">
          <div>
            <div class="ifcm-title">匯入 IFC：確認設備對應</div>
            <div class="ifcm-sub">${_esc(_pendingFilename)}｜單位 ${_esc(p.unitLabel)}｜構件 ${p.stats ? p.stats.elements : p.items.length} 個，依 Revit 族群分成 ${_ui.groups.length} 組</div>
          </div>
          <button class="dlg-btn ifcm-close" type="button">關閉</button>
        </div>
        <div class="ifcm-sum"></div>
        <div class="ifcm-tools">
          <div class="ifcm-filters">${filters.map(([f, l]) => `<button type="button" class="ifcm-filter" data-f="${f}">${l} <span class="ifcm-filter-n"></span></button>`).join('')}</div>
          <input class="dlg-input ifcm-search" type="search" placeholder="搜尋族群、類型、系統">
        </div>
        <div class="ifcm-table-wrap">
          <table class="ifcm-table">
            <thead><tr><th>族群：類型</th><th>IFC 類別</th><th class="ifcm-num">數量</th><th class="ifcm-num">外框 W×D×H mm</th><th>系統</th><th>匯入為</th><th>依據</th></tr></thead>
            <tbody class="ifcm-tbody"></tbody>
          </table>
        </div>
        <div class="ifcm-foot">
          <div class="ifcm-opts">
            <label>長度單位 <select class="dlg-input ifcm-unit">${unitOpts}</select></label>
            <label><input type="checkbox" class="ifcm-expand" checked> 自動擴大場地</label>
            <label title="只記住你改過的項目；下次同一個族群自動套用"><input type="checkbox" class="ifcm-remember" checked> 記住我改過的對應</label>
          </div>
          <div class="ifcm-actions">
            <button type="button" class="dlg-btn ifcm-map-export" title="把記住的對應存成 JSON，給另一台電腦匯入">匯出對應表</button>
            <button type="button" class="dlg-btn ifcm-map-import">匯入對應表</button>
            <span class="ifcm-spacer"></span>
            <button type="button" class="dlg-btn ifcm-cancel">取消</button>
            <button type="button" class="dlg-btn dlg-btn--primary ifcm-go"></button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);

    const close = () => { modal.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    modal.querySelector('.ifcm-close').onclick = close;
    modal.querySelector('.ifcm-cancel').onclick = close;
    modal.querySelectorAll('.ifcm-filter').forEach(b => b.onclick = () => { _ui.filter = b.dataset.f; _renderSummary(); _renderRows(); });
    modal.querySelector('.ifcm-search').oninput = e => { _ui.query = e.target.value; _renderRows(); };
    modal.querySelector('.ifcm-unit').onchange = e => { _ui.unitScale = Number(e.target.value) || 1; _renderRows(); };
    modal.querySelector('.ifcm-expand').onchange = e => { _ui.expand = e.target.checked; };
    modal.querySelector('.ifcm-remember').onchange = e => { _ui.remember = e.target.checked; };
    modal.querySelector('.ifcm-map-export').onclick = _exportMapping;
    modal.querySelector('.ifcm-map-import').onclick = _importMapping;
    modal.querySelector('.ifcm-go').onclick = () => { confirmImport(); document.removeEventListener('keydown', onKey); };

    _renderSummary();
    _renderRows();
  }

  function _exportMapping() {
    const n = Object.keys(IfcClassify.loadMemory()).length;
    if (!n) { if (typeof Toast !== 'undefined') Toast.show('目前沒有記住的對應', 'warn'); return; }
    const blob = new Blob([IfcClassify.exportMemory()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `IFC對應表-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function _importMapping() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json';
    inp.onchange = () => {
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const n = IfcClassify.importMemory(String(reader.result || ''));
        if (n < 0) { if (typeof Toast !== 'undefined') Toast.show('不是有效的 IFC 對應表檔案', 'error'); return; }
        // 使用者這次手動改過的保留，其餘依新的記憶重新建議
        if (_ui) {
          const mem = IfcClassify.loadMemory();
          _ui.groups.forEach(g => {
            if (g.source === 'user') return;
            const s = IfcClassify.classify(g.items[0], mem);
            g.target = s.target; g.source = s.source;
          });
          _renderSummary(); _renderRows();
        }
        if (typeof Toast !== 'undefined') Toast.show(`已匯入 ${n} 筆對應`, 'success');
      };
      reader.readAsText(file, 'utf-8');
    };
    inp.click();
  }

  function confirmImport() {
    if (!_pendingParsed || !_ui) return;
    const groups = _ui.groups;
    if (_ui.remember) {
      const changed = groups.filter(g => g.source === 'user').map(g => ({ key: g.key, family: g.family, target: g.target }));
      if (changed.length) IfcClassify.remember(changed);
    }
    document.getElementById('ifc-import-modal')?.remove();
    importAsObjects(_pendingParsed, { unitScale: _ui.unitScale, autoExpandScene: _ui.expand, groups, showSummary: true, filename: _pendingFilename });
    _pendingParsed = null;
    _ui = null;
  }

  // ── 匯入摘要（V1.5 P2-4）：匯入了什麼、只統計了什麼、哪些沒處理；之後也給排程交換檔（P1）使用 ──
  let _lastSummary = null;
  const _sysName = s => String(s || '').replace(/\s*\d+$/, '');

  function buildSummary(parsed, groups, created, filename, unitScale = 1) {
    const typeLabel = t => (typeof getObjDef === 'function' && getObjDef(t)?.label) || t;
    const imported = {};
    created.forEach(o => { imported[o.type] = (imported[o.type] || 0) + 1; });
    const pick = target => groups.filter(g => g.target === target)
      .map(g => ({ family: g.family, typeName: g.typeName, count: g.count, system: g.system }))
      .sort((a, b) => b.count - a.count);
    // 管段／管件：依「類別＋系統」統計（含管段總長度 m）
    const pipes = {};
    const pipeLenBySys = {};
    (parsed.counted || []).forEach(r => {
      const sys = _sysName((r.systems || [])[0]) || '（未指定系統）';
      const k = `${r.ifcType}|${sys}`;
      pipes[k] = (pipes[k] || 0) + 1;
      if (r.length > 0) {
        const cat = (/CABLE|BUSWAY/.test(r.ifcType) || /\b(busway|emt)\b/i.test(`${r.family || ''} ${r.name || ''}`))
          ? 'cable_tray'
          : (/DUCT/.test(r.ifcType) ? 'duct' : 'pipe');
        const lk = `${cat}|${sys}`;
        if (!pipeLenBySys[lk]) pipeLenBySys[lk] = { system: sys, category: cat, count: 0, lengthM: 0 };
        pipeLenBySys[lk].count++;
        pipeLenBySys[lk].lengthM += (r.length * unitScale) / 1000;
      }
    });
    const pipeLengthBySystem = Object.values(pipeLenBySys)
      .map(x => ({ ...x, lengthM: Math.round(x.lengthM * 10) / 10 }))
      .sort((a, b) => b.lengthM - a.lengthM);
    return {
      file: filename,
      at: new Date().toISOString(),
      importedTotal: created.length,
      imported: Object.entries(imported).map(([type, count]) => ({ type, label: typeLabel(type), count })).sort((a, b) => b.count - a.count),
      countOnly: pick('count'),
      unknown: pick('unknown'),
      excludedTotal: groups.filter(g => g.target === 'exclude').reduce((s, g) => s + g.count, 0),
      pipes: Object.entries(pipes).map(([k, count]) => {
        const [ifcType, system] = k.split('|');
        return { kind: /FITTING/.test(ifcType) ? '管件' : '管段', ifcType, system, count };
      }).sort((a, b) => b.count - a.count),
      pipeLengthBySystem,
    };
  }

  function summaryText(s) {
    const lines = [`IFC 匯入摘要：${s.file}（${s.at.slice(0, 10)}）`, '', `已匯入 ${s.importedTotal} 個物件`];
    s.imported.forEach(r => lines.push(`  ${r.label}\t${r.count}`));
    if (s.countOnly.length) {
      lines.push('', '只統計數量（未產生物件）');
      s.countOnly.forEach(r => lines.push(`  ${r.family}${r.typeName && r.typeName !== r.family ? '：' + r.typeName : ''}\t${r.count}`));
    }
    if (s.pipeLengthBySystem && s.pipeLengthBySystem.length) {
      lines.push('', '管線／橋架長度統計（依系統）');
      s.pipeLengthBySystem.forEach(r => lines.push(`  ${r.system}\t${r.count} 段\t${r.lengthM} m`));
    }
    if (s.pipes.length) {
      lines.push('', '管段／管件（依系統）');
      s.pipes.forEach(r => lines.push(`  ${r.kind}｜${r.system}\t${r.count}`));
    }
    if (s.unknown.length) {
      lines.push('', '未分類（未匯入）');
      s.unknown.forEach(r => lines.push(`  ${r.family}${r.typeName && r.typeName !== r.family ? '：' + r.typeName : ''}\t${r.count}`));
    }
    lines.push('', `排除 ${s.excludedTotal} 個（樹、地形、鋼構、支架、樓板等）`);
    lines.push('⚠ 提醒：匯入設備之容量為程式預設值，非設計值，請依設計資料修改。');
    return lines.join('\n');
  }

  function _showSummary(s) {
    document.getElementById('ifc-summary-modal')?.remove();
    const rows = (list, cols) => list.map(r => `<tr>${cols.map(c => `<td class="${c.cls || ''}">${_esc(c.get(r))}</td>`).join('')}</tr>`).join('');
    const famCol = { get: r => r.family + (r.typeName && r.typeName !== r.family ? '：' + r.typeName : ''), cls: 'ifcm-name' };
    const numCol = { get: r => r.count, cls: 'ifcm-num' };
    const sec = (title, body) => body ? `<div class="ifcs-sec"><div class="ifcs-title">${title}</div><table class="ifcm-table">${body}</table></div>` : '';
    const modal = document.createElement('div');
    modal.id = 'ifc-summary-modal';
    modal.className = 'ifcm-overlay';
    modal.innerHTML = `
      <div class="ifcm-box ifcs-box" role="dialog" aria-label="IFC 匯入摘要">
        <div class="ifcm-head">
          <div>
            <div class="ifcm-title">IFC 匯入完成</div>
            <div class="ifcm-sub">${_esc(s.file)}｜已匯入 ${s.importedTotal} 個物件，排除 ${s.excludedTotal} 個</div>
            <div class="ifcm-sub" style="color:#f59e0b">⚠ 容量為程式預設值，非設計值，請依設計資料修改</div>
          </div>
          <button class="dlg-btn ifcs-close" type="button">關閉</button>
        </div>
        <div class="ifcs-body">
          ${sec('已匯入（依類型）', rows(s.imported, [{ get: r => r.label, cls: 'ifcm-name' }, numCol]))}
          ${sec('只統計數量（未產生物件）', rows(s.countOnly, [famCol, { get: r => r.system, cls: 'ifcm-muted ifcm-sys' }, numCol]))}
          ${sec('管段／管件（依系統）', rows(s.pipes, [{ get: r => r.kind, cls: 'ifcm-muted' }, { get: r => r.system, cls: 'ifcm-name' }, numCol]))}
          ${sec('未分類（未匯入，可重新匯入時在確認畫面指定）', rows(s.unknown, [famCol, numCol]))}
        </div>
        <div class="ifcm-foot">
          <div class="ifcm-actions">
            <button type="button" class="dlg-btn ifcs-copy">複製文字摘要</button>
            <button type="button" class="dlg-btn" onclick="typeof ScheduleExport!=='undefined'&&ScheduleExport.download()">匯出排程交換檔…</button>
            <span class="ifcm-spacer"></span>
            <button type="button" class="dlg-btn dlg-btn--primary ifcs-ok">確定</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);
    const close = () => { modal.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    modal.querySelector('.ifcs-close').onclick = close;
    modal.querySelector('.ifcs-ok').onclick = close;
    modal.querySelector('.ifcs-copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(summaryText(s));
        if (typeof Toast !== 'undefined') Toast.show('已複製匯入摘要', 'success');
      } catch (_) {
        if (typeof Toast !== 'undefined') Toast.show('無法存取剪貼簿', 'error');
      }
    };
  }

  function getLastSummary() { return _lastSummary; }

  // ── IFC 管路參考層（P2-6a）＋ 非標準設備真實 3D 幾何（P2-6b）──────────────
  const _overlay = { visible: true, minX: 0, maxY: 0, unitScale: 1, offsetX: 1000, offsetY: 1000, pipes: [], fittings: [] };
  const _meshMap = new Map(); // objId → { tris: Float32Array, unitScale }

  function hasMesh3D(objId) { return _meshMap.has(objId); }

  function buildObjectMesh3D(THREE, objGroup, obj, color3d, edge3d, opts) {
    const rec = _meshMap.get(obj.id);
    if (!rec || !rec.tris || !rec.tris.length || !THREE) return false;
    const s = (rec.unitScale || 1) / 1000;
    const scaled = new Float32Array(rec.tris.length);
    for (let i = 0; i < rec.tris.length; i++) scaled[i] = rec.tris[i] * s;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(scaled, 3));
    geo.computeVertexNormals();
    const isRoof = !!(opts && opts.transparent);
    const mat = new THREE.MeshStandardMaterial({
      color: color3d,
      roughness: 0.55,
      metalness: 0.25,
      side: THREE.DoubleSide,
      transparent: isRoof,
      opacity: isRoof ? 0.16 : 1,
      depthWrite: !isRoof,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = !isRoof;
    mesh.receiveShadow = true;
    mesh.userData = { objId: obj.id };
    objGroup.add(mesh);
    if (scaled.length <= 18000) {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo, 25),
        new THREE.LineBasicMaterial({ color: edge3d, transparent: true, opacity: isRoof ? 0.35 : 0.45 })
      );
      objGroup.add(edges);
    }
    return true;
  }

  function _pipeColor(systems, ifcType) {
    const s = (systems || []).join(' ').toLowerCase();
    if (/IFCCABLE/.test(ifcType) || /cable|tray|bus|power|elec|電|橋架/.test(s)) return '#e0b97f';
    if (/fire|sprink|消|噴/.test(s)) return '#ef4444';
    if (/chw|冰水/.test(s)) return '#4fa3cb';
    if (/cdw|cw|冷卻|冷却/.test(s)) return '#34d399';
    if (/cdu|liquid|tcs|fws|rdhx|液/.test(s)) return '#a78bfa';
    if (/IFCDUCT/.test(ifcType) || /duct|ahu|oau|doas|air|風/.test(s)) return '#94a3b8';
    return '#64748b';
  }

  function draw2d(ctx, scale) {
    if (!_overlay.visible || (!_overlay.pipes.length && !_overlay.fittings.length) || !ctx) return;
    const { minX, maxY, unitScale, offsetX, offsetY, pipes, fittings } = _overlay;
    const byColor = {};
    for (let i = 0; i < pipes.length; i++) {
      const p = pipes[i];
      const c = _pipeColor(p.systems, p.ifcType);
      (byColor[c] || (byColor[c] = [])).push(p);
    }
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.lineCap = 'round';
    Object.entries(byColor).forEach(([color, list]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.2, Math.min(4, 150 * unitScale * scale));
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const x0 = ((p.x0 - minX) * unitScale + offsetX) * scale;
        const y0 = ((maxY - p.y0) * unitScale + offsetY) * scale;
        const x1 = ((p.x1 - minX) * unitScale + offsetX) * scale;
        const y1 = ((maxY - p.y1) * unitScale + offsetY) * scale;
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
      }
      ctx.stroke();
    });
    if (fittings.length && scale > 0.08) {
      const fitByColor = {};
      for (let i = 0; i < fittings.length; i++) {
        const f = fittings[i];
        const c = _pipeColor(f.systems, f.ifcType);
        (fitByColor[c] || (fitByColor[c] = [])).push(f);
      }
      Object.entries(fitByColor).forEach(([color, list]) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          const cx = ((f.x - minX) * unitScale + offsetX) * scale;
          const cy = ((maxY - f.y) * unitScale + offsetY) * scale;
          const r = Math.max(1.5, Math.min(4.5, Math.max(f.w, f.d) * unitScale * scale * 0.45));
          ctx.rect(cx - r, cy - r, r * 2, r * 2);
        }
        ctx.fill();
      });
    }
    ctx.restore();
  }

  // ── web-ifc 精準 BIM 3D 引擎（P2-7，離線 WASM）──────────────────────
  let _webIfcApiPromise = null;
  let _webIfcModel = null; // { geoms: Map<id, { verts: Float32Array, indices: Uint32Array }>, batches: Map<key, { geomId, color, matrices: number[] }> }

  async function _getWebIfcApi() {
    if (typeof WebIFC === 'undefined') return null;
    if (_webIfcApiPromise) return _webIfcApiPromise;
    _webIfcApiPromise = (async () => {
      const api = new WebIFC.IfcAPI();
      if (typeof window !== 'undefined' && window.__WEB_IFC_WASM_B64__) {
        const bin = atob(window.__WEB_IFC_WASM_B64__);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/wasm' }));
        await api.Init(() => blobUrl);
      } else {
        await api.Init();
      }
      return api;
    })();
    return _webIfcApiPromise;
  }

  async function _extractWebIfcModel(text, excludedIds, ceilingIds) {
    try {
      const api = await _getWebIfcApi();
      if (!api) return;
      const bytes = new TextEncoder().encode(text);
      const modelID = api.OpenModel(bytes);
      const geoms = new Map();
      const batches = new Map();
      api.StreamAllMeshes(modelID, mesh => {
        if (excludedIds && excludedIds.has(mesh.expressID)) return;
        const isCeil = !!(ceilingIds && ceilingIds.has(mesh.expressID));
        const n = mesh.geometries.size();
        for (let i = 0; i < n; i++) {
          const placed = mesh.geometries.get(i);
          const gid = placed.geometryExpressID;
          if (!geoms.has(gid)) {
            const g = api.GetGeometry(modelID, gid);
            const v = api.GetVertexArray(g.GetVertexData(), g.GetVertexDataSize());
            const idx = api.GetIndexArray(g.GetIndexData(), g.GetIndexDataSize());
            geoms.set(gid, { verts: new Float32Array(v), indices: new Uint32Array(idx) });
            g.delete();
          }
          const c = placed.color;
          const ck = `${gid}|${isCeil ? 1 : 0}|${Math.round(c.x * 255)},${Math.round(c.y * 255)},${Math.round(c.z * 255)},${Math.round(c.w * 255)}`;
          let b = batches.get(ck);
          if (!b) {
            b = { geomId: gid, isCeil, color: { r: c.x, g: c.y, b: c.z, a: c.w }, matrices: [], eids: [] };
            batches.set(ck, b);
          }
          const m = placed.flatTransformation;
          for (let k = 0; k < 16; k++) b.matrices.push(m[k]);
          b.eids.push(mesh.expressID);   // V1.9e：每個實例屬於哪個構件
        }
      });
      api.CloseModel(modelID);
      _webIfcModel = { geoms, batches };
      if (typeof App !== 'undefined' && App.getActiveTab && App.getActiveTab() === 't3' && typeof Render3D !== 'undefined') {
        Render3D.build();
      }
    } catch (e) {
      console.warn('web-ifc 解析失敗，改用預設 3D 幾何:', e);
      _webIfcModel = null;
    }
  }

  function hasWebIfc3D() { return !!(_webIfcModel && _webIfcModel.batches && _webIfcModel.batches.size > 0); }

  // V1.9e：依物件 ifcRef 建立「構件 expressID → 位移矩陣」對照
  function _buildIfcDeltas(THREE) {
    const map = new Map();
    const objs = (typeof state !== 'undefined' && state.objects) || [];
    const seen = new Set();
    objs.forEach(o => {
      const r = o.ifcRef;
      if (!r || r.eid == null || seen.has(r.eid)) return;   // 複製出來的物件帶同一個 eid，只認第一個
      seen.add(r.eid);
      const dRot = -(((o.rot || 0) - (r.r0 || 0)) * Math.PI / 180);
      const px = r.x0 / 1000, pz = r.y0 / 1000;
      const M = new THREE.Matrix4().makeTranslation(-px, 0, -pz)
        .premultiply(new THREE.Matrix4().makeRotationY(dRot))
        .premultiply(new THREE.Matrix4().makeTranslation(o.x / 1000, ((o.elevation || 0) - (r.e0 || 0)) / 1000, o.y / 1000));
      map.set(r.eid, M);
      (r.attached || []).forEach(id => { if (!map.has(id)) map.set(id, M); });
    });
    // 匯入時有對應、但物件已被刪除的構件 → null（不畫）
    (_overlay.importedEids || []).forEach(id => { if (!map.has(id)) map.set(id, null); });
    return map;
  }

  function _buildWebIfc3D(THREE, scene) {
    if (!hasWebIfc3D() || !THREE || !scene) return false;
    const { minX, maxY, unitScale, offsetX, offsetY } = _overlay;
    const shiftX = (-minX * unitScale + offsetX) / 1000;
    const shiftZ = (maxY * unitScale + offsetY) / 1000;

    // V1.9e：構件 → 物件位移矩陣（3D 世界座標，公尺）。位移＝以匯入位置為軸心轉 −(rot−r0)，再平移（目前−匯入）。
    //   null＝對應物件已刪除（不畫）；undefined＝沒有對應物件（原位）。
    const deltaOf = _buildIfcDeltas(THREE);
    const shiftM = new THREE.Matrix4().makeTranslation(shiftX, 0, shiftZ);
    const grp = new THREE.Group();
    grp.name = 'web-ifc-bim-model';

    const ceilGrp = new THREE.Group();
    ceilGrp.name = 'web-ifc-ceiling';
    ceilGrp.userData = { layer: 'ceiling', originY: 0 };

    const threeGeos = new Map();
    const edgeCache = new Map();
    const matCache = new Map();
    const m4 = new THREE.Matrix4();
    const vTmp = new THREE.Vector3();
    const edgePositions = [];

    _webIfcModel.batches.forEach(b => {
      let geo = threeGeos.get(b.geomId);
      if (!geo) {
        const g = _webIfcModel.geoms.get(b.geomId);
        if (!g || !g.verts.length || !g.indices.length) return;
        geo = new THREE.BufferGeometry();
        const ib = new THREE.InterleavedBuffer(g.verts, 6);
        geo.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
        geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
        geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
        threeGeos.set(b.geomId, geo);
        // 僅對面數適中（≤ 600 面）的幾何體計算一次輪廓邊線，兼顧立體感與效能
        if (g.indices.length <= 1800) {
          const eg = new THREE.EdgesGeometry(geo, 32);
          edgeCache.set(b.geomId, eg.attributes.position.array);
          eg.dispose();
        }
      }
      const { r, g, b: bl, a } = b.color;
      // 略微壓低純白亮度（上限 0.84）防止燈光過曝一片白
      const sr = Math.min(r, 0.84), sg = Math.min(g, 0.84), sb = Math.min(bl, 0.84);
      const isTrans = b.isCeil || a < 0.98;
      const op = b.isCeil ? 0.16 : Math.max(0.18, a);
      const mk = `${b.isCeil ? 1 : 0}_${Math.round(sr * 255)}_${Math.round(sg * 255)}_${Math.round(sb * 255)}_${Math.round(op * 100)}`;
      let mat = matCache.get(mk);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(sr, sg, sb),
          roughness: 0.72,
          metalness: 0.12,
          transparent: isTrans,
          opacity: isTrans ? op : 1,
          depthWrite: !b.isCeil,
          side: THREE.DoubleSide,
        });
        matCache.set(mk, mat);
      }
      // 先篩掉物件已刪除的實例
      const keep = [];
      for (let i = 0; i < b.matrices.length / 16; i++) if (deltaOf.get(b.eids ? b.eids[i] : -1) !== null) keep.push(i);
      const count = keep.length;
      if (!count) return;
      const im = new THREE.InstancedMesh(geo, mat, count);
      im.userData.eids = keep.map(i => b.eids ? b.eids[i] : -1);   // V1.9e：實例 → 構件 expressID（點選、測試用）
      im.castShadow = !isTrans;
      im.receiveShadow = true;
      const eArr = !b.isCeil ? edgeCache.get(b.geomId) : null;
      for (let k = 0; k < count; k++) {
        const i = keep[k];
        m4.fromArray(b.matrices, i * 16).premultiply(shiftM);
        const dM = b.eids ? deltaOf.get(b.eids[i]) : undefined;
        if (dM) m4.premultiply(dM);
        im.setMatrixAt(k, m4);
        if (eArr && edgePositions.length < 1200000) {
          for (let j = 0; j + 2 < eArr.length; j += 3) {
            vTmp.set(eArr[j], eArr[j + 1], eArr[j + 2]).applyMatrix4(m4);
            edgePositions.push(vTmp.x, vTmp.y, vTmp.z);
          }
        }
      }
      im.instanceMatrix.needsUpdate = true;
      (b.isCeil ? ceilGrp : grp).add(im);
    });

    if (edgePositions.length) {
      const eGeo = new THREE.BufferGeometry();
      eGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePositions, 3));
      const eLines = new THREE.LineSegments(eGeo, new THREE.LineBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.45 }));
      grp.add(eLines);
    }

    scene.add(grp);
    if (ceilGrp.children.length) scene.add(ceilGrp);
    return true;
  }

  function build3d(THREE, scene) {
    if (hasWebIfc3D() && _buildWebIfc3D(THREE, scene)) return;
    if (!_overlay.visible || (!_overlay.pipes.length && !_overlay.fittings.length) || !THREE || !scene) return;
    const { minX, maxY, unitScale, offsetX, offsetY, pipes, fittings } = _overlay;
    const grp = new THREE.Group();
    grp.name = 'ifc-pipe-overlay';

    const byColor = {};
    for (let i = 0; i < pipes.length; i++) {
      const p = pipes[i];
      const c = _pipeColor(p.systems, p.ifcType);
      (byColor[c] || (byColor[c] = [])).push(p);
    }

    const baseGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    const up = new THREE.Vector3(0, 1, 0);
    const dummy = new THREE.Object3D();
    const pA = new THREE.Vector3(), pB = new THREE.Vector3(), dir = new THREE.Vector3();

    Object.entries(byColor).forEach(([color, list]) => {
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.3, transparent: true, opacity: 0.85 });
      const im = new THREE.InstancedMesh(baseGeo, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        pA.set(
          ((p.x0 - minX) * unitScale + offsetX) / 1000,
          (p.z0 * unitScale) / 1000,
          ((maxY - p.y0) * unitScale + offsetY) / 1000
        );
        pB.set(
          ((p.x1 - minX) * unitScale + offsetX) / 1000,
          (p.z1 * unitScale) / 1000,
          ((maxY - p.y1) * unitScale + offsetY) / 1000
        );
        dir.subVectors(pB, pA);
        const lenM = Math.max(0.02, dir.length());
        const diamM = Math.max(0.03, Math.min(1.5, (p.d * unitScale) / 1000));
        dummy.position.addVectors(pA, pB).multiplyScalar(0.5);
        dummy.quaternion.setFromUnitVectors(up, dir.normalize());
        dummy.scale.set(diamM, lenM, diamM);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      grp.add(im);
    });

    if (fittings.length) {
      const fitByColor = {};
      for (let i = 0; i < fittings.length; i++) {
        const f = fittings[i];
        const c = _pipeColor(f.systems, f.ifcType);
        (fitByColor[c] || (fitByColor[c] = [])).push(f);
      }
      const boxGeo = new THREE.BoxGeometry(1, 1, 1);
      Object.entries(fitByColor).forEach(([color, list]) => {
        const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.3, transparent: true, opacity: 0.85 });
        const im = new THREE.InstancedMesh(boxGeo, mat, list.length);
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          dummy.position.set(
            ((f.x - minX) * unitScale + offsetX) / 1000,
            (f.z * unitScale) / 1000,
            ((maxY - f.y) * unitScale + offsetY) / 1000
          );
          dummy.quaternion.identity();
          dummy.scale.set(
            Math.max(0.05, Math.min(1.8, (f.w * unitScale) / 1000)),
            Math.max(0.05, Math.min(1.8, (f.h * unitScale) / 1000)),
            Math.max(0.05, Math.min(1.8, (f.d * unitScale) / 1000))
          );
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        grp.add(im);
      });
    }
    scene.add(grp);
  }

  function togglePipeOverlay(v) {
    _overlay.visible = typeof v === 'boolean' ? v : !_overlay.visible;
    if (typeof App !== 'undefined') {
      if (App.redraw) App.redraw();
      if (App.getActiveTab && App.getActiveTab() === 't3' && typeof Render3D !== 'undefined') Render3D.build();
    }
    return _overlay.visible;
  }

  // ── 本機 IndexedDB 快取（重開專案自動恢復管路參考層與 web-ifc 3D 模型，不改存檔 schema）──
  const IFC_CACHE_DB = 'dctwin-ifc-cache';
  function _openCacheDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
      const req = indexedDB.open(IFC_CACHE_DB, 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('models')) req.result.createObjectStore('models'); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function _saveIdbCache(pid, excludedIds, ceilingIds, summary) {
    try {
      const db = await _openCacheDb();
      const tx = db.transaction('models', 'readwrite');
      tx.objectStore('models').put({
        overlay: { ..._overlay },
        rawIfcText: _rawIfcText || '',
        excludedIds: [...(excludedIds || [])],
        ceilingIds: [...(ceilingIds || [])],
        lastSummary: summary || _lastSummary || null,
      }, pid);
    } catch (_) { /* 略過快取寫入錯誤 */ }
  }
  async function restoreCacheForProject(pid) {
    _webIfcModel = null;
    _overlay.pipes = [];
    _overlay.fittings = [];
    _overlay.importedEids = [];
    _lastSummary = null;
    _rawIfcText = '';
    if (!pid) return false;
    try {
      const db = await _openCacheDb();
      const rec = await new Promise((resolve, reject) => {
        const req = db.transaction('models', 'readonly').objectStore('models').get(pid);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (!rec) return false;
      if (rec.overlay) Object.assign(_overlay, rec.overlay);
      if (rec.lastSummary) _lastSummary = rec.lastSummary;
      if (rec.rawIfcText) {
        _rawIfcText = rec.rawIfcText;
        if (typeof WebIFC !== 'undefined') {
          _extractWebIfcModel(rec.rawIfcText, new Set(rec.excludedIds || []), new Set(rec.ceilingIds || []));
        }
      }
      if (typeof App !== 'undefined' && App.redraw) App.redraw();
      return true;
    } catch (_) { return false; }
  }

  function getData() { return _pendingParsed; }

  return { parseIfc, loadIfcText, importAsObjects, openPicker, openSettings, confirmImport, draw2d, build3d, togglePipeOverlay, hasMesh3D, buildObjectMesh3D, hasWebIfc3D, restoreCacheForProject, getData, getLastSummary, summaryText };
})();
