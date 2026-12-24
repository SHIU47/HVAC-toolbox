/* ==========================================================================
   Cleanroom Master Pro v10 — Preview Engineering Enhancements (Light Mode)
   1. Auto-hover expand left room rail (52px <-> 264px overlay, optional pin)
   2. Complete ISO 14644-1:2015 (Classes 1-9) / ISO 14644-4 guidelines
   3. Auto ISO-driven FFU estimator (0.30-0.45 m/s)
   4. Compact Return Grille & Return Chase bar + pop-up engineering modals
   5. Fixed MT-CHW water temp lock + Pre/Post-DCC air temp & heat balance verify
   6. Compact MAU pressurisation summary bar + pop-up door-crack modal
   ========================================================================== */
(function () {
  'use strict';

  // Enforce Pearl Ceramic Light Mode
  document.documentElement.classList.remove('theme-dark');
  try {
    localStorage.removeItem('crm.previewTheme');
    localStorage.removeItem('crm.railCollapsed');
  } catch (_) {}

  // Default 3D view to full non-cut exterior/structure (user can toggle cut on demand)
  if (typeof V3D !== 'undefined') {
    V3D.cut = false;
    if (V3D.group && typeof applyCut3D === 'function') applyCut3D();
  }

  // ISO 14644-1:2015 Table 1 + ISO 14644-4 Airflow / Pressurization Reference (Classes 1-9)
  const ISO_14644_1 = {
    '1': { achMin: 600, achMax: 900, covMin: 95, regime: 'UDF',  dpDef: 45, dpTxt: '+45~60 Pa', pLimit: '≥0.1µm ≤ 10 顆/m³' },
    '2': { achMin: 500, achMax: 750, covMin: 90, regime: 'UDF',  dpDef: 45, dpTxt: '+45~60 Pa', pLimit: '≥0.1µm ≤ 100 · ≥0.3µm ≤ 10 顆/m³' },
    '3': { achMin: 450, achMax: 600, covMin: 90, regime: 'UDF',  dpDef: 40, dpTxt: '+40~50 Pa', pLimit: '≥0.5µm ≤ 35 · ≥0.3µm ≤ 102 顆/m³' },
    '4': { achMin: 360, achMax: 540, covMin: 85, regime: 'UDF',  dpDef: 35, dpTxt: '+35~45 Pa', pLimit: '≥0.5µm ≤ 352 · ≥0.3µm ≤ 1,020 顆/m³' },
    '5': { achMin: 240, achMax: 480, covMin: 80, regime: 'UDF',  dpDef: 30, dpTxt: '+30~45 Pa', pLimit: '≥0.5µm ≤ 3,520 · ≥0.3µm ≤ 10,200 顆/m³' },
    '6': { achMin: 70,  achMax: 160, covMin: 40, regime: 'NUDF', dpDef: 20, dpTxt: '+20~30 Pa', pLimit: '≥0.5µm ≤ 35,200 · ≥5µm ≤ 293 顆/m³' },
    '7': { achMin: 30,  achMax: 70,  covMin: 15, regime: 'NUDF', dpDef: 15, dpTxt: '+15~20 Pa', pLimit: '≥0.5µm ≤ 352,000 · ≥5µm ≤ 2,930 顆/m³' },
    '8': { achMin: 10,  achMax: 25,  covMin: 5,  regime: 'NUDF', dpDef: 10, dpTxt: '+10~15 Pa', pLimit: '≥0.5µm ≤ 3,520,000 · ≥5µm ≤ 29,300 顆/m³' },
    '9': { achMin: 6,   achMax: 15,  covMin: 3,  regime: 'NUDF', dpDef: 5,  dpTxt: '+5~10 Pa',  pLimit: '≥0.5µm ≤ 35,200,000 · ≥5µm ≤ 293,000 顆/m³' }
  };

  function ensureIso14644Basis() {
    if (typeof CRITERIA !== 'undefined' && CRITERIA.isoGuideline) {
      Object.keys(ISO_14644_1).forEach(k => {
        const ref = ISO_14644_1[k];
        const prev = CRITERIA.isoGuideline[k] || {};
        CRITERIA.isoGuideline[k] = {
          achMin: prev.achMin ?? ref.achMin,
          achMax: prev.achMax ?? ref.achMax,
          covMin: prev.covMin ?? ref.covMin,
          regime: prev.regime ?? ref.regime,
          source: 'ISO 14644-1:2015 / 14644-4'
        };
      });
    }
    if (typeof project !== 'undefined' && project?.basis) {
      project.basis.isoGuideline = project.basis.isoGuideline || {};
      Object.keys(ISO_14644_1).forEach(k => {
        const ref = ISO_14644_1[k];
        const prev = project.basis.isoGuideline[k] || {};
        project.basis.isoGuideline[k] = {
          achMin: prev.achMin ?? ref.achMin,
          achMax: prev.achMax ?? ref.achMax,
          covMin: prev.covMin ?? ref.covMin,
          regime: prev.regime ?? ref.regime,
          source: 'ISO 14644-1:2015 / 14644-4'
        };
      });
    }
  }
  ensureIso14644Basis();

  // Header File Menu handlers
  window.toggleFileMenu = function (e) {
    if (e) e.stopPropagation();
    const pop = document.getElementById('fileMenuPopover');
    if (pop) pop.classList.toggle('open');
  };
  window.closeFileMenu = function () {
    const pop = document.getElementById('fileMenuPopover');
    if (pop) pop.classList.remove('open');
  };
  document.addEventListener('click', (e) => {
    const wrap = document.getElementById('fileMenuWrap');
    if (wrap && !wrap.contains(e.target)) window.closeFileMenu();
  });

  // Formatting helpers respecting SI/IP unit toggle
  function fmtN(v, dim, d) {
    if (v == null || isNaN(v)) return '—';
    const val = dim && typeof toDisp === 'function' ? Number(toDisp(v, dim, d)) : Number(v);
    if (isNaN(val)) return '—';
    return val.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function uLbl(dim, fallback) {
    return typeof u === 'function' ? u(dim) : fallback;
  }

  // Preview estimator state
  const state = {
    grille: {},       // roomId -> { mode: 'gross'|'net', freePct, targetV, lastRetType, customW, customH }
    chase: { v: 3.5, depth: 1.2, eff: 0.85 },
    crack: {},        // roomId -> { singleDoors, doubleDoors, passBoxes, gapMm, envFactor, doorOpenAch, dp }
    chwsUnlocked: {}, // roomId -> boolean (default locked to basis.chw.mt.s)
    activeModal: null // null | 'grille' | 'chase' | 'mau'
  };

  /* ========================================================================
     1. AUTO-HOVER LEFT ROOM RAIL (DEFAULT UNPINNED 52px -> HOVER 264px OVERLAY)
     ======================================================================== */
  function initLeftRailState() {
    let pinned = false;
    try {
      pinned = localStorage.getItem('crm.railPinned') === '1';
    } catch (_) {}
    document.body.classList.toggle('rail-pinned', pinned);
    const btn = document.getElementById('btnToggleRail');
    if (btn) btn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
  }
  initLeftRailState();

  window.toggleLeftRail = function () {
    const next = !document.body.classList.contains('rail-pinned');
    document.body.classList.toggle('rail-pinned', next);
    try { localStorage.setItem('crm.railPinned', next ? '1' : '0'); } catch (_) {}
    const btn = document.getElementById('btnToggleRail');
    if (btn) btn.setAttribute('aria-pressed', next ? 'true' : 'false');
    setTimeout(() => { window.dispatchEvent(new Event('resize')); }, 220);
  };

  function renderRailMiniList() {
    const box = document.getElementById('railMiniList');
    if (!box || !project?.rooms) return;
    const rooms = project.rooms;
    box.innerHTML = rooms.map((rm, idx) => {
      const c = calcRoom(rm);
      const isAct = rm.id === project.activeId;
      const allOk = c.dtCoilOk && c.approachOk && c.chwsSafe && c.retOk;
      const dotCls = allOk ? 'dot-ok' : (c.dtCoilOk && c.approachOk ? 'dot-warn' : 'dot-fail');
      const numTxt = String(idx + 1).padStart(2, '0');
      const tip = rm.name + ' · ISO ' + (rm.isoGrade || '7') + ' · ' + fmtN(rm.area, 'area', 0) + ' ' + uLbl('area', 'm²');
      return '<button type="button" class="rail-mini-btn ' + (isAct ? 'active' : '') + '" title="' + esc(tip) + '" onclick="selectRoom(\'' + rm.id + '\')">' +
        numTxt +
        '<span class="rail-mini-dot ' + dotCls + '"></span>' +
      '</button>';
    }).join('') +
    '<button type="button" class="rail-mini-btn rail-mini-add" title="新增房間" onclick="addRoom()">+</button>';
  }

  /* ========================================================================
     2. KPI RIBBON SYNC
     ======================================================================== */
  function syncKpiRibbon() {
    if (typeof getRoom !== 'function' || typeof calcRoom !== 'function') return;
    const r = getRoom();
    if (!r) return;
    const c = calcRoom(r);
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('kpi_top_flow', fmtN(c.totalFlow, 'airflow', 0));
    setTxt('kpi_top_ach', c.ach.toFixed(1));
    setTxt('kpi_top_heat', fmtN(c.totalHeat, 'heat', 1));
    setTxt('kpi_top_rt', (c.dccTotal / 3.51685).toFixed(1));
    setTxt('kpi_top_mau', fmtN(c.mau, 'airflow', 0));
    const mauCoil = typeof calcMAUCoilLoad === 'function' ? calcMAUCoilLoad(c.mau, project?.basis, r) : null;
    setTxt('kpi_top_mau_rt', mauCoil && mauCoil.hasOA ? mauCoil.q_mau_coil_rt.toFixed(1) : '—');
    setTxt('kpi_top_dp', fmtN(c.dpMargin, 'dt', 1));
    setTxt('kpi_top_dp_room', fmtN(c.dp, 'temp', 1));
    const dpBadge = document.getElementById('kpi_top_dp_badge');
    if (dpBadge) {
      if (c.chwsCondense) {
        dpBadge.className = 'badge badge-fail';
        dpBadge.textContent = 'FAIL';
      } else if (c.chwsTight) {
        dpBadge.className = 'badge badge-warn';
        dpBadge.textContent = 'WARN';
      } else {
        dpBadge.className = 'badge badge-ok';
        dpBadge.textContent = 'SAFE';
      }
    }
  }

  /* ========================================================================
     3. RECOMMENDATION OVERRIDES (REALISTIC FFU VELOCITY + FIXED MT-CHW)
     ======================================================================== */
  if (typeof window.buildRoomRecs === 'function') {
    const origBuildRoomRecs = window.buildRoomRecs;
    window.buildRoomRecs = function (r, c) {
      ensureIso14644Basis();
      const recs = origBuildRoomRecs.apply(this, arguments) || [];
      const ffuV = num(r.ffu?.v ?? r.ffuV, 0.40);
      const grade = String(r.isoGrade || '7');
      const gNum = parseInt(grade, 10);
      const area = Math.max(0.1, num(r.area, 0));
      const maxQty = c.fa > 0 ? Math.floor(area / c.fa) : Infinity;
      const basis = project?.basis || DESIGN_DEFAULTS;
      const approachMin = num(basis?.criteria?.approachMin ?? CRITERIA.approachMin, 3.0);
      const dpMarginMin = num(basis?.criteria?.dpMargin ?? CRITERIA.dpMargin, 1.5);
      const tCoilLv = c.tReturn - c.dtCoil;

      const out = [];
      if (ffuV > 0.45) {
        out.push({
          key: 'ffuVHigh',
          input: 'aFfuV',
          label: 'FFU 出風面風速',
          cur: fmtN(ffuV, 'vel', 2),
          rec: fmtN(0.40, 'vel', 2),
          unit: uLbl('vel', 'm/s'),
          basis: '實務 FFU 設計面風速多為 0.30–0.45 m/s（常見 0.35–0.40 m/s），過高會使功耗 P∝v³ 與噪音劇增；建議降至 0.40 m/s 並依 ISO 14644-1 換氣/覆蓋率配置台數',
          status: 'adjust',
          apply: () => { setRoomPath(r, 'ffu.v', 0.40); r.ffuV = 0.40; }
        });
      }

      recs.forEach(item => {
        // Override regime basis for full ISO 14644-1:2015 Classes 1-9
        if (item.key === 'regime' && !isNaN(gNum)) {
          const want = gNum <= 5 ? 'UDF' : (gNum >= 7 ? 'NUDF' : null);
          const cur = r.flowRegime || 'NUDF';
          out.push({
            key: 'regime',
            input: 'aFlowRegime',
            label: '氣流型態',
            cur,
            rec: want || cur,
            unit: '',
            basis: want ? ('ISO 14644-1 Class ' + grade + ' 典型採用 ' + want + '（ISO 14644-4）') : 'ISO 14644-1 Class 6 可採 UDF 或 NUDF，依製程需求',
            status: want && cur !== want ? 'adjust' : 'ok',
            apply: want && cur !== want ? () => { r.flowRegime = want; } : null
          });
          return;
        }

        // Override UDF velocity recommendation: ISO 1-6 valid UDF; never push FFU face velocity > 0.45 m/s
        if (item.key === 'udfV' && r.flowRegime === 'UDF' && (!isNaN(gNum) ? gNum <= 6 : true)) {
          const [lo, hi] = CRITERIA.udfV;
          const vRoom = c.totalFlow / (3600 * area);
          const inRange = vRoom >= lo && vRoom <= hi;
          const safeV = Math.min(Math.max(ffuV, 0.35), 0.45);
          const needQ = c.fa > 0 ? Math.min(maxQty, Math.ceil((0.42 * area) / (safeV * c.fa))) : 0;
          if (!inRange && ffuV <= 0.45 && vRoom < lo && needQ > num(r.ffu?.qty ?? r.ffuQty, 0)) {
            out.push({
              key: 'udfV',
              input: 'aFfuQty',
              label: 'UDF 斷面平均風速',
              cur: fmtN(vRoom, 'vel', 2) + ' ' + uLbl('vel', 'm/s'),
              rec: needQ + ' 台',
              unit: '',
              basis: 'FFU 面風速維持實務值 ' + fmtN(ffuV, 'vel', 2) + ' ' + uLbl('vel', 'm/s') + '，建議增加至 ' + needQ + ' 台（覆蓋率 ' + ((needQ * c.fa / area) * 100).toFixed(1) + ' %）以符合 ISO 14644-4 斷面均速 0.36–0.54 m/s',
              status: 'adjust',
              apply: () => { setRoomPath(r, 'ffu.qty', needQ); }
            });
            return;
          }
          if (inRange) {
            out.push({
              key: 'udfV',
              input: null,
              label: 'UDF 斷面平均風速',
              cur: fmtN(vRoom, 'vel', 2),
              rec: fmtN(lo, 'vel', 2) + '–' + fmtN(hi, 'vel', 2),
              unit: uLbl('vel', 'm/s'),
              basis: '符合 ISO 14644-4 單向流斷面均速準則',
              status: 'ok',
              apply: null
            });
            return;
          }
          if (vRoom > hi) {
            out.push({
              key: 'udfV',
              input: 'aFfuQty',
              label: 'UDF 斷面平均風速',
              cur: fmtN(vRoom, 'vel', 2),
              rec: fmtN(lo, 'vel', 2) + '–' + fmtN(hi, 'vel', 2),
              unit: uLbl('vel', 'm/s'),
              basis: 'Q / A 高於 ISO 14644-4 上限 ' + fmtN(hi, 'vel', 2) + ' ' + uLbl('vel', 'm/s') + '，可適度降低台數或面風速以節能',
              status: 'adjust',
              apply: needQ > 0 ? () => { setRoomPath(r, 'ffu.qty', needQ); } : null
            });
            return;
          }
        }

        // Override CHWS recommendation: MT-CHW is fixed plant chilled water temperature!
        if (item.key === 'chws') {
          const chws = c.chws;
          if (c.chwsCondense || c.chwsTight) {
            out.push({
              key: 'chws',
              input: null,
              label: '固定中溫冰水露點校核',
              cur: fmtN(chws, 'temp', 1),
              rec: '上限露點 ' + fmtN(c.dpMax, 'temp', 1),
              unit: uLbl('temp', '°C'),
              status: c.chwsCondense ? 'conflict' : 'adjust',
              apply: null,
              basis: '中溫冰水為全廠固定供水溫度（' + fmtN(chws, 'temp', 1) + ' ' + uLbl('temp', '°C') + '），不建議單房調水溫；目前露點裕度 ' + fmtN(c.dpMargin, 'dt', 1) + ' ' + uLbl('dt', '°C') + '（建議 ≥ ' + fmtN(dpMarginMin, 'dt', 1) + '），請檢討室內 RH/公差或於「設計基準」確認廠務水溫'
            });
          } else if (c.approach < approachMin) {
            out.push({
              key: 'chws',
              input: null,
              label: '固定中溫冰水 Approach 校核',
              cur: fmtN(c.approach, 'dt', 1),
              rec: '≥ ' + fmtN(approachMin, 'dt', 1),
              unit: uLbl('dt', '°C'),
              status: 'adjust',
              apply: null,
              basis: '中溫冰水固定 ' + fmtN(chws, 'temp', 1) + ' ' + uLbl('temp', '°C') + '，DCC 出風 ' + fmtN(tCoilLv, 'temp', 1) + ' ' + uLbl('temp', '°C') + ' 使 Approach 偏低；請增加 DCC 盤管模組或風量以減小 ΔT_coil（勿直接調低單房水溫）'
            });
          } else {
            out.push({
              key: 'chws',
              input: null,
              label: '固定中溫冰水校核',
              cur: fmtN(chws, 'temp', 1),
              rec: '固定基準',
              unit: uLbl('temp', '°C'),
              status: 'ok',
              apply: null,
              basis: '中溫冰水為系統固定水溫（' + fmtN(chws, 'temp', 1) + ' ' + uLbl('temp', '°C') + '），露點裕度 +' + fmtN(c.dpMargin, 'dt', 1) + ' ' + uLbl('dt', '°C') + ' · Approach ' + fmtN(c.approach, 'dt', 1) + ' ' + uLbl('dt', '°C') + ' 皆符合'
            });
          }
          return;
        }

        out.push(item);
      });
      return out;
    };
  }

  /* ========================================================================
     4. SECTION 04: AUTO ISO-DRIVEN FFU ESTIMATOR (COMPACT, NO MANUAL INPUTS)
     ======================================================================== */
  window._crmSetFfuV = function (v) {
    const r = getRoom();
    if (!r) return;
    upd('ffu.v', v);
  };
  window._crmApplyFfuQty = function (qty) {
    const r = getRoom();
    if (!r) return;
    const q = Math.max(0, Math.round(Number(qty) || 0));
    pushHistory();
    setRoomPath(r, 'ffu.qty', q);
    calcAll();
    showToast('已套用 FFU 台數：' + q + ' 台');
  };

  function renderFfuSizingPanel(r, c) {
    const host = document.getElementById('ffuSizingPanel');
    if (!host) return;
    ensureIso14644Basis();
    const grade = String(r.isoGrade || '7');
    const isoRef = ISO_14644_1[grade];
    const guide = (project?.basis?.isoGuideline || CRITERIA.isoGuideline)[grade];
    const ffuV = num(r.ffu?.v ?? r.ffuV, 0.38);
    const area = Math.max(0.1, num(r.area, 0));
    const fa = Math.max(0.1, c.fa || 1.44);
    const maxQty = Math.floor(area / fa);

    const nAch = guide ? (c.recByAch || 0) : 0;
    const nCov = guide ? (c.recByCov || 0) : 0;
    const nThm = c.recByThermal || 0;
    const rawRec = Math.max(nAch, nCov, nThm);
    const nRec = maxQty > 0 ? Math.min(maxQty, rawRec) : rawRec;
    const gov = c.governingRule || (rawRec === nThm ? 'thermal' : (rawRec === nCov ? 'coverage' : 'ach'));

    const vPresets = [0.30, 0.35, 0.40, 0.45];
    const vWarn = ffuV > 0.45;
    const govTxt = gov === 'ach' ? '換氣次數' : (gov === 'cov' || gov === 'coverage' ? '天花覆蓋率' : '室內顯熱');

    host.innerHTML =
      '<div class="eng-head">' +
        '<span class="eng-title">依 ' + (guide ? ('ISO 14644-1 Class ' + grade + ' 自動估算') : '熱負荷自動估算') + ' FFU 配置</span>' +
        '<span class="eng-sub">' + (isoRef ? (isoRef.pLimit + ' · ') : '') + '單台 ' + fmtN(c.singleFlow, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH') + ' · 上限 ' + maxQty + ' 台</span>' +
      '</div>' +

      '<div class="eng-ctl-row">' +
        '<span class="eng-lbl">實務面風速</span>' +
        '<div class="eng-pills">' +
          vPresets.map(v => '<button type="button" class="eng-pill ' + (Math.abs(ffuV - v) < 0.005 ? 'active' : '') + '" onclick="_crmSetFfuV(' + v + ')">' + v.toFixed(2) + ' m/s</button>').join('') +
        '</div>' +
        (vWarn
          ? '<span class="badge badge-warn">目前 ' + ffuV.toFixed(2) + ' m/s 偏快（建議 0.35–0.40）</span>'
          : '<span class="badge badge-ok">實務低阻區間</span>') +
      '</div>' +

      '<div class="ffu-auto-strip">' +
        '<div class="ffu-auto-chips">' +
          (guide ? (
            '<button type="button" class="ffu-auto-chip ' + (gov === 'ach' ? 'is-gov' : '') + '" title="套用依換氣次數估算台數" onclick="_crmApplyFfuQty(' + nAch + ')">' +
              '換氣 ≥' + guide.achMin + ' → <b>' + nAch + ' 台</b>' +
            '</button>' +
            '<button type="button" class="ffu-auto-chip ' + (gov === 'coverage' ? 'is-gov' : '') + '" title="套用依覆蓋率估算台數" onclick="_crmApplyFfuQty(' + nCov + ')">' +
              '覆蓋 ≥' + guide.covMin + '% → <b>' + nCov + ' 台</b>' +
            '</button>'
          ) : '') +
          '<button type="button" class="ffu-auto-chip ' + (gov === 'thermal' ? 'is-gov' : '') + '" title="套用依顯熱負荷估算台數" onclick="_crmApplyFfuQty(' + nThm + ')">' +
            '顯熱負荷 → <b>' + nThm + ' 台</b>' +
          '</button>' +
        '</div>' +
        '<button type="button" class="eng-apply-btn btn-solid" onclick="_crmApplyFfuQty(' + nRec + ')">' +
          '一鍵套用建議 ' + nRec + ' 台（' + govTxt + '主導）' +
        '</button>' +
      '</div>';
  }

  /* ========================================================================
     5. SECTION 05: COMPACT RETURN TOOLS BAR + GRILLE / CHASE POPUP MODALS
     ======================================================================== */
  const GRILLE_SPECS = [
    { id: 'tile600',   w: 600,  h: 600, name: '600 × 600 mm 高架開孔地板 / 方型格柵', kind: 'floor' },
    { id: 'w600x300',  w: 600,  h: 300, name: '600 × 300 mm 小型側牆迴風格柵',         kind: 'wall' },
    { id: 'w800x400',  w: 800,  h: 400, name: '800 × 400 mm 中型側牆迴風格柵',         kind: 'wall' },
    { id: 'w1000x500', w: 1000, h: 500, name: '1000 × 500 mm 標準側牆迴風格柵',        kind: 'wall' },
    { id: 'w1200x600', w: 1200, h: 600, name: '1200 × 600 mm 大型雙模數迴風格柵',      kind: 'wall' },
    { id: 'w1200x800', w: 1200, h: 800, name: '1200 × 800 mm 高風量牆面迴風格柵',      kind: 'wall' },
    { id: 'w1500x600', w: 1500, h: 600, name: '1500 × 600 mm 長型低阻迴風格柵',        kind: 'wall' }
  ];

  function getGrilleState(r, c) {
    const retType = roomLayout(r).ret;
    const defFree = retType === 'floor' ? num(r.ret?.perf ?? r.returnPerf, 25) : 75;
    const defV = c.retVlim || (retType === 'floor' ? 1.5 : (retType === 'ceiling' ? 2.0 : 2.5));
    if (!state.grille[r.id]) {
      state.grille[r.id] = { mode: 'gross', freePct: defFree, targetV: defV, lastRetType: retType, customW: 1000, customH: 600 };
    } else if (state.grille[r.id].lastRetType !== retType) {
      state.grille[r.id].lastRetType = retType;
      state.grille[r.id].targetV = defV;
      state.grille[r.id].freePct = retType === 'floor' ? num(r.ret?.perf ?? r.returnPerf, 25) : 75;
    }
    return state.grille[r.id];
  }

  function computeGrilleSummary(r, c) {
    const st = getGrilleState(r, c);
    const L = roomLayout(r);
    const qTotal = Math.max(0, c.totalFlow || 0);
    const freeFrac = Math.min(1, Math.max(0.05, st.freePct / 100));
    const vLim = Math.max(0.3, st.targetV);
    const spec = L.ret === 'floor' ? GRILLE_SPECS[0] : GRILLE_SPECS[4]; // 600x600 tile or 1200x600 wall grille
    const aGross = (spec.w / 1000) * (spec.h / 1000);
    const aEff = st.mode === 'net' ? aGross * freeFrac : aGross;
    const maxFlowPerUnit = aEff * vLim * 3600;
    const minQty = maxFlowPerUnit > 0 ? Math.max(1, Math.ceil(qTotal / maxFlowPerUnit)) : 0;
    return { spec, minQty, sides: L.sides, vLim };
  }

  function computeChaseSummary(r, c) {
    const ch = state.chase;
    const vChase = Math.max(0.5, ch.v);
    const eff = Math.min(1, Math.max(0.4, ch.eff));
    const roomGross = (Math.max(0, c.totalFlow || 0) / (3600 * vChase)) / eff;
    const rooms = project?.rooms || [r];
    let plantFlow = 0, plantArea = 0;
    rooms.forEach(rm => {
      const cm = rm.id === r.id ? c : calcRoom(rm);
      plantFlow += Math.max(0, cm.totalFlow || 0);
      plantArea += Math.max(0.1, num(rm.area, 0));
    });
    const plantGross = (plantFlow / (3600 * vChase)) / eff;
    const plantPct = plantArea > 0 ? (plantGross / plantArea) * 100 : 0;
    return { roomGross, plantGross, plantPct, vChase, count: rooms.length };
  }

  function renderRetToolsBar(r, c) {
    const host = document.getElementById('retToolsBar');
    if (!host) return;
    const gs = computeGrilleSummary(r, c);
    const cs = computeChaseSummary(r, c);

    host.innerHTML =
      '<div class="ret-launch-grid">' +
        '<div class="ret-launch-card">' +
          '<div class="ret-launch-info">' +
            '<span class="ret-launch-title">迴風格柵網 / 孔磚選型</span>' +
            '<span class="ret-launch-desc">' + gs.spec.w + '×' + gs.spec.h + 'mm：至少 <b>' + gs.minQty + '</b> 個' + (gs.sides === 'both' ? '（雙側各 ' + Math.ceil(gs.minQty / 2) + '）' : '') + '</span>' +
          '</div>' +
          '<button type="button" class="eng-apply-btn" onclick="openCrmToolModal(\'grille\')">選擇格柵尺寸 ▾</button>' +
        '</div>' +
        '<div class="ret-launch-card">' +
          '<div class="ret-launch-info">' +
            '<span class="ret-launch-title">回風道內部面積（@' + cs.vChase.toFixed(1) + ' m/s）</span>' +
            '<span class="ret-launch-desc">本房 <b>' + fmtN(cs.roomGross, 'area', 1) + '</b> · 全場 <b>' + fmtN(cs.plantGross, 'area', 1) + ' ' + uLbl('area', 'm²') + '</b> (' + cs.plantPct.toFixed(1) + '%)</span>' +
          '</div>' +
          '<button type="button" class="eng-apply-btn" onclick="openCrmToolModal(\'chase\')">全場回風道估算 ▾</button>' +
        '</div>' +
      '</div>';
  }

  window._crmSetGrille = function (key, val) {
    const r = getRoom();
    if (!r) return;
    const c = calcRoom(r);
    const st = getGrilleState(r, c);
    st[key] = (key === 'mode') ? val : Math.max(0.1, parseFloat(val) || 0);
    if (key === 'freePct') {
      r.ret = r.ret || {};
      r.ret.perf = Math.min(100, Math.max(1, st.freePct));
      r.returnPerf = r.ret.perf;
    }
    syncAllPreviewPanels();
  };
  window._crmApplyRetArea = function (area_m2, label) {
    const r = getRoom();
    if (!r) return;
    const val = Math.round(Number(area_m2) * 100) / 100;
    pushHistory();
    setRoomPath(r, 'ret.area', val);
    r.returnArea = val;
    calcAll();
    showToast('已套用回風開口面積：' + val.toFixed(2) + ' m²（' + label + '）');
  };
  window._crmSetChase = function (key, val) {
    const v = parseFloat(val);
    if (isNaN(v) || v <= 0) return;
    state.chase[key] = v;
    syncAllPreviewPanels();
  };

  function buildGrilleModalHtml(r, c) {
    const st = getGrilleState(r, c);
    const L = roomLayout(r);
    const qTotal = Math.max(0, c.totalFlow || 0);
    const freeFrac = Math.min(1, Math.max(0.05, st.freePct / 100));
    const vLim = Math.max(0.3, st.targetV);
    const reqAreaGross = st.mode === 'net' ? (qTotal / (vLim * 3600)) / freeFrac : (qTotal / (vLim * 3600));
    const reqAreaNet = reqAreaGross * freeFrac;

    const customSpec = { id: 'custom', w: Math.max(100, st.customW || 1000), h: Math.max(100, st.customH || 600), name: '自訂尺寸', kind: 'all' };
    const allSpecs = [...GRILLE_SPECS, customSpec];

    const rowsHtml = allSpecs.map(sp => {
      const aGross = (sp.w / 1000) * (sp.h / 1000);
      const aNet = aGross * freeFrac;
      const aEffForLimit = st.mode === 'net' ? aNet : aGross;
      const maxFlowPerUnit = aEffForLimit * vLim * 3600;
      const minQty = maxFlowPerUnit > 0 ? Math.max(1, Math.ceil(qTotal / maxFlowPerUnit)) : 0;
      const totGross = minQty * aGross;
      const totNet = minQty * aNet;
      const actualFaceV = totGross > 0 ? qTotal / (totGross * 3600) : 0;
      const actualPerfV = totNet > 0 ? qTotal / (totNet * 3600) : 0;
      const isRec = (L.ret === 'floor' && sp.kind === 'floor') || (L.ret !== 'floor' && (sp.id === 'w1000x500' || sp.id === 'w1200x600'));
      const perSideTxt = L.sides === 'both' ? '<div class="eng-meta">雙側各 ≥ ' + Math.ceil(minQty / 2) + ' 個</div>' : '';
      const applyArea = st.mode === 'net' ? totNet : totGross;

      const specCell = sp.id === 'custom'
        ? '<div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">' +
            '<span class="eng-lbl">自訂</span>' +
            '<input type="number" class="eng-mini-input" style="width:62px;height:24px;" step="50" min="100" value="' + st.customW + '" oninput="_crmSetGrille(\'customW\', this.value)">' +
            '<span>×</span>' +
            '<input type="number" class="eng-mini-input" style="width:62px;height:24px;" step="50" min="100" value="' + st.customH + '" oninput="_crmSetGrille(\'customH\', this.value)">' +
            '<span class="eng-unit-txt">mm</span>' +
          '</div>'
        : '<span>' + sp.name + '</span>' + (isRec ? ' <span class="badge badge-ok" style="margin-left:4px;">適配</span>' : '');

      return '<tr class="' + (isRec ? 'is-recommended' : '') + '">' +
        '<td>' + specCell + '</td>' +
        '<td class="eng-num">' + aGross.toFixed(2) + ' / <span style="color:var(--text-3);">' + aNet.toFixed(2) + '</span></td>' +
        '<td class="eng-num">' + fmtN(maxFlowPerUnit, 'airflow', 0) + '</td>' +
        '<td class="eng-num"><span class="eng-qty-badge">' + minQty + ' 個</span>' + perSideTxt + '</td>' +
        '<td class="eng-num">' + fmtN(actualFaceV, 'vel', 2) + ' / <span style="color:var(--text-3);">' + fmtN(actualPerfV, 'vel', 2) + '</span></td>' +
        '<td style="text-align:right;"><button type="button" class="eng-apply-btn" onclick="_crmApplyRetArea(' + applyArea.toFixed(2) + ', \'' + (sp.w + '×' + sp.h) + ' × ' + minQty + '\')">套用 ' + applyArea.toFixed(1) + ' m²</button></td>' +
      '</tr>';
    }).join('');

    const freePresets = [[20, '孔磚 20%'], [25, '孔磚 25%'], [35, '高孔磚 35%'], [50, '50%'], [70, '格柵 70%'], [80, '格柵 80%']];
    const vPresets = [1.0, 1.5, 2.0, 2.5];

    return {
      title: '迴風格柵網 / 高架地板孔磚 尺寸選型表',
      sub: r.name + ' · 循環風量 ' + fmtN(qTotal, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH') + (L.sides === 'both' ? ' · 雙側回風' : ' · 單側回風'),
      rowsHtml,
      reqBanner: '本房循環風量 <b>' + fmtN(qTotal, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH') + '</b>：格柵外框總面積至少需 <b>' + reqAreaGross.toFixed(1) + ' m²</b>（淨開孔面積 <b>' + reqAreaNet.toFixed(1) + ' m²</b>）',
      html:
        '<div class="eng-ctl-row">' +
          '<span class="eng-lbl">設計基準</span>' +
          '<div class="eng-pills">' +
            '<button type="button" class="eng-pill ' + (st.mode === 'gross' ? 'active' : '') + '" onclick="_crmSetGrille(\'mode\', \'gross\')">依外框面風速（同主表）</button>' +
            '<button type="button" class="eng-pill ' + (st.mode === 'net' ? 'active' : '') + '" onclick="_crmSetGrille(\'mode\', \'net\')">依開孔淨面積折減（推薦選型）</button>' +
          '</div>' +
          '<span class="eng-lbl" style="margin-left:6px;">上限風速</span>' +
          '<input type="number" class="eng-mini-input" step="0.1" min="0.5" max="5" value="' + st.targetV.toFixed(1) + '" oninput="_crmSetGrille(\'targetV\', this.value)">' +
          '<span class="eng-unit-txt">m/s</span>' +
          '<div class="eng-pills">' +
            vPresets.map(v => '<button type="button" class="eng-pill ' + (Math.abs(st.targetV - v) < 0.05 ? 'active' : '') + '" onclick="_crmSetGrille(\'targetV\', ' + v + ')">' + v.toFixed(1) + '</button>').join('') +
          '</div>' +
        '</div>' +
        '<div class="eng-ctl-row">' +
          '<span class="eng-lbl">有效開孔率 (Free Area)</span>' +
          '<input type="number" class="eng-mini-input" step="5" min="5" max="100" value="' + Math.round(st.freePct) + '" oninput="_crmSetGrille(\'freePct\', this.value)">' +
          '<span class="eng-unit-txt">%</span>' +
          '<div class="eng-pills">' +
            freePresets.map(([p, lbl]) => '<button type="button" class="eng-pill ' + (Math.round(st.freePct) === p ? 'active' : '') + '" onclick="_crmSetGrille(\'freePct\', ' + p + ')">' + lbl + '</button>').join('') +
          '</div>' +
        '</div>' +
        '<div class="eng-banner is-info">' +
          '<span id="mdlGrilleBanner">本房循環風量 <b>' + fmtN(qTotal, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH') + '</b>：格柵外框總面積至少需 <b>' + reqAreaGross.toFixed(1) + ' m²</b>（淨開孔面積 <b>' + reqAreaNet.toFixed(1) + ' m²</b>）</span>' +
          '<button type="button" class="eng-apply-btn btn-solid" onclick="_crmApplyRetArea(' + (st.mode === 'net' ? reqAreaNet : reqAreaGross).toFixed(2) + ', \'依選型最小面積\')">套用所需開口面積</button>' +
        '</div>' +
        '<div class="eng-table-wrap">' +
          '<table class="eng-table">' +
            '<thead><tr>' +
              '<th>迴風格柵網 / 孔磚規格</th>' +
              '<th class="eng-num">單片外框 / 有效 (m²)</th>' +
              '<th class="eng-num">單片風量上限 (' + uLbl('airflow', 'CMH') + ')</th>' +
              '<th class="eng-num">至少需設計數量</th>' +
              '<th class="eng-num">實際外框 / 穿孔風速 (m/s)</th>' +
              '<th style="text-align:right;">套用</th>' +
            '</tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>'
    };
  }

  function buildChaseModalHtml(r, c) {
    const ch = state.chase;
    const vChase = Math.max(0.5, ch.v);
    const depth = Math.max(0.3, ch.depth);
    const eff = Math.min(1, Math.max(0.4, ch.eff));
    const L = roomLayout(r);

    const roomFlow = Math.max(0, c.totalFlow || 0);
    const roomNet = roomFlow / (3600 * vChase);
    const roomGross = roomNet / eff;
    const roomLen = roomGross / depth;
    const roomArea = Math.max(0.1, num(r.area, 0));
    const roomPct = (roomGross / roomArea) * 100;

    const rooms = project?.rooms || [r];
    let plantFlow = 0, plantCleanArea = 0;
    const rows = rooms.map(rm => {
      const cm = rm.id === r.id ? c : calcRoom(rm);
      const q = Math.max(0, cm.totalFlow || 0);
      const a = Math.max(0.1, num(rm.area, 0));
      const aNet = q / (3600 * vChase);
      const aGross = aNet / eff;
      plantFlow += q;
      plantCleanArea += a;
      return { id: rm.id, name: rm.name, grade: rm.isoGrade || '7', regime: rm.flowRegime || 'NUDF', q, aNet, aGross, pct: (aGross / a) * 100 };
    });

    const plantNet = plantFlow / (3600 * vChase);
    const plantGross = plantNet / eff;
    const plantLen = plantGross / depth;
    const plantPct = plantCleanArea > 0 ? (plantGross / plantCleanArea) * 100 : 0;

    const velBadge = vChase <= 3.5
      ? '<span class="badge badge-ok">優良低壓損 (≤3.5 m/s)</span>'
      : (vChase <= 4.5
        ? '<span class="badge badge-info">標準設計範圍 (3.5–4.5 m/s)</span>'
        : (vChase <= 5.0
          ? '<span class="badge badge-warn">偏快 · 注意壓損與噪音</span>'
          : '<span class="badge badge-fail">過快 (&gt;5.0 m/s) · 壓損過高</span>'));

    const vList = [2.5, 3.0, 3.5, 4.0, 5.0];
    const dList = [0.8, 1.0, 1.2, 1.5, 2.0];
    const eList = [0.80, 0.85, 0.90, 1.00];

    return {
      title: '回風道 (Return Chase / Shaft) 內部截面積估算',
      sub: '全場共 ' + rooms.length + ' 間 · 總循環風量 ' + fmtN(plantFlow, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH'),
      roomGrossTxt: fmtN(roomGross, 'area', 1) + ' ' + uLbl('area', 'm²'),
      roomMetaTxt: '淨斷面 ' + fmtN(roomNet, 'area', 1) + ' m² · 依淨深 ' + depth.toFixed(1) + 'm 需總長 ' + roomLen.toFixed(1) + ' m（佔本房 ' + roomPct.toFixed(1) + '%）',
      plantGrossTxt: fmtN(plantGross, 'area', 1) + ' ' + uLbl('area', 'm²'),
      plantMetaTxt: '淨斷面 ' + fmtN(plantNet, 'area', 1) + ' m² · 等效總長 ' + plantLen.toFixed(1) + ' m（佔全場潔淨室 ' + plantPct.toFixed(1) + '%）',
      html:
        '<div class="eng-ctl-row">' +
          '<span class="eng-lbl">回風道目標風速</span>' +
          '<input type="number" class="eng-mini-input" step="0.1" min="1" max="10" value="' + vChase.toFixed(1) + '" oninput="_crmSetChase(\'v\', this.value)">' +
          '<span class="eng-unit-txt">m/s</span>' +
          '<div class="eng-pills">' +
            vList.map(v => '<button type="button" class="eng-pill ' + (Math.abs(vChase - v) < 0.05 ? 'active' : '') + '" onclick="_crmSetChase(\'v\', ' + v + ')">' + v.toFixed(1) + '</button>').join('') +
          '</div>' +
          velBadge +
        '</div>' +
        '<div class="eng-ctl-row">' +
          '<span class="eng-lbl">夾道淨深/寬</span>' +
          '<input type="number" class="eng-mini-input" step="0.1" min="0.4" max="5" value="' + depth.toFixed(1) + '" oninput="_crmSetChase(\'depth\', this.value)">' +
          '<span class="eng-unit-txt">m</span>' +
          '<div class="eng-pills">' +
            dList.map(d => '<button type="button" class="eng-pill ' + (Math.abs(depth - d) < 0.05 ? 'active' : '') + '" onclick="_crmSetChase(\'depth\', ' + d + ')">' + d.toFixed(1) + 'm</button>').join('') +
          '</div>' +
          '<span class="eng-lbl" style="margin-left:6px;">有效通風率</span>' +
          '<div class="eng-pills">' +
            eList.map(ef => '<button type="button" class="eng-pill ' + (Math.abs(eff - ef) < 0.01 ? 'active' : '') + '" onclick="_crmSetChase(\'eff\', ' + ef + ')">' + Math.round(ef * 100) + '%</button>').join('') +
          '</div>' +
        '</div>' +
        '<div class="eng-cards-2">' +
          '<div class="eng-card is-gov">' +
            '<div class="eng-card-top"><span>本房間需留設回風道內部毛面積</span><span class="badge badge-info">' + (L.sides === 'both' ? '雙側分流' : '單側集中') + '</span></div>' +
            '<div class="eng-val" id="mdl_chase_rm_val">' + fmtN(roomGross, 'area', 1) + ' <small>' + uLbl('area', 'm²') + '</small></div>' +
            '<div class="eng-meta" id="mdl_chase_rm_meta">淨斷面 ' + fmtN(roomNet, 'area', 1) + ' m² · 依淨深 ' + depth.toFixed(1) + 'm 需總長 ' + roomLen.toFixed(1) + ' m（佔本房 ' + roomPct.toFixed(1) + '%）' +
              (L.sides === 'both' ? '<br>雙側回風：每側各留 <b>' + (roomGross / 2).toFixed(1) + ' m²</b>（長 ' + (roomLen / 2).toFixed(1) + ' m × 深 ' + depth.toFixed(1) + ' m）' : '') +
            '</div>' +
          '</div>' +
          '<div class="eng-card" style="border-color: rgba(2,132,199,0.35);">' +
            '<div class="eng-card-top"><span>全場回風道內部總留設（共 ' + rooms.length + ' 間）</span><span class="badge badge-ok">佔比 ' + plantPct.toFixed(1) + '%</span></div>' +
            '<div class="eng-val" id="mdl_chase_pl_val">' + fmtN(plantGross, 'area', 1) + ' <small>' + uLbl('area', 'm²') + '</small></div>' +
            '<div class="eng-meta" id="mdl_chase_pl_meta">淨斷面 ' + fmtN(plantNet, 'area', 1) + ' m² · 等效總長 ' + plantLen.toFixed(1) + ' m（實務 Fab 常留潔淨室面積 8%–15%）</div>' +
          '</div>' +
        '</div>' +
        '<div class="eng-table-wrap">' +
          '<table class="eng-table">' +
            '<thead><tr>' +
              '<th>全場房間明細（點擊切換）</th>' +
              '<th>等級</th>' +
              '<th class="eng-num">循環風量 (' + uLbl('airflow', 'CMH') + ')</th>' +
              '<th class="eng-num">淨斷面 (m²)</th>' +
              '<th class="eng-num">建議留設毛面積 (m²)</th>' +
              '<th class="eng-num">佔該房面積</th>' +
            '</tr></thead>' +
            '<tbody>' +
              rows.map(rw =>
                '<tr class="' + (rw.id === r.id ? 'is-active-room' : '') + '" style="cursor:pointer;" onclick="selectRoom(\'' + rw.id + '\')">' +
                  '<td>' + esc(rw.name) + '</td>' +
                  '<td>ISO ' + esc(rw.grade) + ' · ' + esc(rw.regime) + '</td>' +
                  '<td class="eng-num">' + fmtN(rw.q, 'airflow', 0) + '</td>' +
                  '<td class="eng-num">' + fmtN(rw.aNet, 'area', 1) + '</td>' +
                  '<td class="eng-num"><b>' + fmtN(rw.aGross, 'area', 1) + '</b></td>' +
                  '<td class="eng-num">' + rw.pct.toFixed(1) + ' %</td>' +
                '</tr>'
              ).join('') +
            '</tbody>' +
            '<tfoot><tr>' +
              '<td colspan="2">全場合計（總潔淨面積 ' + fmtN(plantCleanArea, 'area', 0) + ' ' + uLbl('area', 'm²') + '）</td>' +
              '<td class="eng-num">' + fmtN(plantFlow, 'airflow', 0) + '</td>' +
              '<td class="eng-num">' + fmtN(plantNet, 'area', 1) + '</td>' +
              '<td class="eng-num" style="color:var(--accent);">' + fmtN(plantGross, 'area', 1) + '</td>' +
              '<td class="eng-num">' + plantPct.toFixed(1) + ' %</td>' +
            '</tr></tfoot>' +
          '</table>' +
        '</div>'
    };
  }

  /* ========================================================================
     6. SECTION 06: FIXED MT-CHW LOCK + PRE/POST-DCC AIR TEMP VERIFICATION
     ======================================================================== */
  window._crmToggleChwsLock = function () {
    const r = getRoom();
    if (!r) return;
    const isUnlocked = !!state.chwsUnlocked[r.id];
    const basisMtS = num(project?.basis?.chw?.mt?.s, 13.0);
    if (isUnlocked) {
      state.chwsUnlocked[r.id] = false;
      pushHistory();
      setRoomPath(r, 'env.chws', basisMtS);
      r.chwsTemp = basisMtS;
      calcAll();
      showToast('已鎖定為廠務固定中溫冰水：' + fmtN(basisMtS, 'temp', 1) + ' ' + uLbl('temp', '°C'));
    } else {
      state.chwsUnlocked[r.id] = true;
      renderDccVerifyPanel(r, calcRoom(r));
    }
  };
  window._crmSyncChwsToBasis = function () {
    const r = getRoom();
    if (!r) return;
    const basisMtS = num(project?.basis?.chw?.mt?.s, 13.0);
    pushHistory();
    setRoomPath(r, 'env.chws', basisMtS);
    r.chwsTemp = basisMtS;
    calcAll();
    showToast('已同步系統固定中溫水溫：' + fmtN(basisMtS, 'temp', 1) + ' ' + uLbl('temp', '°C'));
  };

  function renderDccVerifyPanel(r, c) {
    const basis = project?.basis || DESIGN_DEFAULTS;
    const basisMtS = num(basis?.chw?.mt?.s, 13.0);
    const unlocked = !!state.chwsUnlocked[r.id];

    const chwsInput = document.getElementById('aChwsTemp');
    if (chwsInput) {
      chwsInput.readOnly = !unlocked;
      chwsInput.classList.toggle('is-locked-chws', !unlocked);
      chwsInput.title = unlocked ? '單房覆寫中（可調整水溫）' : '中溫冰水採全廠固定供水溫度（欲修改請至設計基準或解鎖單房覆寫）';
      const box = chwsInput.closest('.fld-box');
      if (box) box.classList.toggle('is-locked-box', !unlocked);
    }

    const lockCtl = document.getElementById('dccChwsLockCtl');
    if (lockCtl) {
      const differs = Math.abs((c.chws || 13) - basisMtS) > 0.05;
      lockCtl.innerHTML = unlocked
        ? '<span class="badge badge-warn">單房覆寫中</span>' +
          '<button type="button" class="eng-apply-btn" onclick="_crmToggleChwsLock()">鎖回系統基準 (' + fmtN(basisMtS, 'temp', 1) + ' ' + uLbl('temp', '°C') + ')</button>'
        : '<span class="badge badge-ok">固定系統基準 (' + fmtN(basisMtS, 'temp', 1) + ' ' + uLbl('temp', '°C') + ')</span>' +
          (differs ? '<button type="button" class="eng-apply-btn" onclick="_crmSyncChwsToBasis()">同步基準</button>' : '') +
          '<button type="button" class="eng-apply-btn" onclick="_crmToggleChwsLock()">單房覆寫</button>';
    }

    const host = document.getElementById('dccAirVerifyPanel');
    if (!host) return;
    const rho = num(basis?.air?.rho, 1.20);
    const cp = num(basis?.air?.cp, 1.005);
    const dtChw = num(basis?.chw?.mt?.dt, 5.0);
    const vDcc = Math.max(0, c.dccTotalAirflow || 0);
    const vDccM3s = vDcc / 3600;
    const tIn = c.tReturn;
    const dtCoil = c.dtCoil || 0;
    const tOut = tIn - dtCoil;
    const tSup = c.t_supply_calc;
    const dccRatio = Math.min(999, Math.max(0, c.dccAirflowRatio || 0));
    const bypassPct = Math.max(0, 100 - dccRatio);
    const qVerifyKW = rho * cp * vDccM3s * dtCoil;
    const chwFlowCheck = dtChw > 0 ? (qVerifyKW / (4.186 * dtChw)) * 60 : 0;
    const coilWarn = !c.dtCoilOk || !c.approachOk || c.chwsCondense;

    host.innerHTML =
      '<div class="eng-head">' +
        '<span class="eng-title">DCC 風側溫度變化與熱平衡驗算</span>' +
        '<span class="eng-sub">過盤管風量 ' + fmtN(vDcc, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH') + ' (' + dccRatio.toFixed(1) + '% 循環)</span>' +
      '</div>' +

      '<div class="dcc-flow-strip">' +
        '<div class="dcc-flow-node">' +
          '<span class="dcc-flow-lbl">進 DCC 前風溫 T_in</span>' +
          '<span class="dcc-flow-val">' + fmtN(tIn, 'temp', 2) + ' <small>' + uLbl('temp', '°C') + '</small></span>' +
          '<span class="dcc-flow-sub">回風引入狀態</span>' +
        '</div>' +
        '<span class="dcc-flow-arrow">→</span>' +
        '<div class="dcc-flow-node ' + (coilWarn ? 'is-warn' : 'is-cooled') + '">' +
          '<span class="dcc-flow-lbl">穿出 DCC 後風溫 T_out</span>' +
          '<span class="dcc-flow-val">' + (vDcc > 0 ? fmtN(tOut, 'temp', 2) : '—') + ' <small>' + uLbl('temp', '°C') + '</small></span>' +
          '<span class="dcc-flow-sub">降溫 ΔT ' + (vDcc > 0 ? ('−' + fmtN(dtCoil, 'dt', 2)) : '—') + ' · App ' + fmtN(c.approach, 'dt', 1) + ' ' + uLbl('dt', '°C') + '</span>' +
        '</div>' +
        '<span class="dcc-flow-arrow">→</span>' +
        '<div class="dcc-flow-node">' +
          '<span class="dcc-flow-lbl">混風後送風溫度 T_SA</span>' +
          '<span class="dcc-flow-val">' + fmtN(tSup, 'temp', 2) + ' <small>' + uLbl('temp', '°C') + '</small></span>' +
          '<span class="dcc-flow-sub">' + (dccRatio >= 100 ? '100% 全過盤管（無旁通）' : ('盤管 ' + dccRatio.toFixed(1) + '% + 旁通 ' + bypassPct.toFixed(1) + '%')) + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="dcc-verify-line">' +
        '<span>驗算：Q = ' + rho.toFixed(2) + ' × ' + cp.toFixed(3) + ' × (' + Math.round(vDcc).toLocaleString() + '/3600) × (' + tIn.toFixed(2) + ' − ' + tOut.toFixed(2) + ') = <b>' + fmtN(qVerifyKW, 'heat', 1) + ' ' + uLbl('heat', 'kW') + '</b>（盤管負荷 ' + fmtN(c.dccTotal, 'heat', 1) + ' ✓）</span>' +
        '<span>冰水 ΔT ' + fmtN(dtChw, 'dt', 1) + ' ' + uLbl('dt', '°C') + ' → <b>' + fmtN(chwFlowCheck, 'flow', 0) + ' ' + uLbl('flow', 'LPM') + '</b></span>' +
      '</div>';
  }

  /* ========================================================================
     7. SECTION 07: COMPACT MAU SUMMARY BAR + POPUP CRACK/PRESSURE MODAL
     ======================================================================== */
  function getCrackState(r) {
    const grade = String(r.isoGrade || '7');
    const dpDef = ISO_14644_1[grade]?.dpDef ?? 15;
    if (!state.crack[r.id]) {
      const area = num(r.area, 100);
      state.crack[r.id] = {
        singleDoors: 2,
        doubleDoors: area >= 150 ? 1 : 0,
        passBoxes: 2,
        gapMm: 2.5,
        envFactor: 0.0002,
        doorOpenAch: 0.2,
        dp: num(r.leak?.dp_Pa, dpDef)
      };
    }
    return state.crack[r.id];
  }

  window._crmSetCrack = function (key, val) {
    const r = getRoom();
    if (!r) return;
    const st = getCrackState(r);
    const numV = Math.max(0, parseFloat(val) || 0);
    st[key] = numV;
    if (key === 'dp' && r.leak?.method === 'crack') {
      r.leak.dp_Pa = numV;
      calcAll();
      return;
    }
    syncAllPreviewPanels();
  };

  window._crmApplyCrack = function (mode, dp, areaEq, achEq) {
    const r = getRoom();
    if (!r) return;
    pushHistory();
    r.leak = r.leak || {};
    if (mode === 'crack') {
      r.leak.method = 'crack';
      r.leak.dp_Pa = Number(dp.toFixed(1));
      r.leak.area_m2 = Number(areaEq.toFixed(4));
      calcAll();
      showToast('已套用縫隙法：ΔP +' + dp + ' Pa · 等效縫隙 ' + areaEq.toFixed(4) + ' m²');
    } else {
      r.leak.method = 'ach';
      r.leak.ach = Number(achEq.toFixed(2));
      r.mauTarget = r.leak.ach;
      calcAll();
      showToast('已套用正壓換氣次數：' + achEq.toFixed(2) + ' 1/h');
    }
  };

  function calcPlantMauTotals(r, c) {
    const basis = project?.basis || DESIGN_DEFAULTS;
    const sf = num(basis?.mauSafety, 1.20);
    const rooms = project?.rooms || [r];
    let plantMauNet = 0, plantMauDes = 0, plantMauRT = 0, hasOA = false;
    rooms.forEach(rm => {
      const cm = rm.id === r.id ? c : calcRoom(rm);
      plantMauNet += cm.mau || 0;
      plantMauDes += cm.mauDesign || (cm.mau * sf) || 0;
      if (typeof calcMAUCoilLoad === 'function') {
        const mc = calcMAUCoilLoad(cm.mau, basis, rm);
        if (mc && mc.hasOA) {
          hasOA = true;
          plantMauRT += mc.q_mau_coil_rt || 0;
        }
      }
    });
    return { sf, count: rooms.length, plantMauNet, plantMauDes, plantMauRT, hasOA };
  }

  function renderMauDetailPanel(r, c) {
    const host = document.getElementById('mauDetailPanel');
    if (!host) return;
    const basis = project?.basis || DESIGN_DEFAULTS;
    const exhMau = calcExhaustAndMau(r, basis, c.vol);
    const byT = exhMau.exhByType || {};
    const nonZeroExh = Object.keys(byT).filter(k => byT[k] > 0).map(k => k + ' ' + fmtN(byT[k], 'airflow', 0));
    const exhPlusLeak = (c.toolExhaust || 0) + (c.baseExhaust || 0);
    const peopleOA = c.peopleOA || 0;
    const governs = exhPlusLeak >= peopleOA ? 'process' : 'people';
    const barDenom = Math.max(1, exhPlusLeak, peopleOA);
    const pctExh = ((c.toolExhaust || 0) / barDenom) * 100;
    const pctLeak = ((c.baseExhaust || 0) / barDenom) * 100;
    const pctPeople = (peopleOA / barDenom) * 100;
    const pt = calcPlantMauTotals(r, c);

    host.innerHTML =
      '<div class="eng-head">' +
        '<span class="eng-title">新風組成比重 · <span style="color:var(--accent);">' + (governs === 'process' ? '排氣 + 正壓洩漏主導' : '人員新風主導') + '</span></span>' +
        '<span class="eng-sub">' + (nonZeroExh.length ? nonZeroExh.join(' · ') : '無製程排氣') + '</span>' +
      '</div>' +

      '<div style="display:flex;flex-direction:column;gap:4px;">' +
        '<div class="eng-bar-track" title="製程排氣 + 正壓洩漏">' +
          '<span class="seg-exh" style="width:' + pctExh.toFixed(1) + '%;"></span>' +
          '<span class="seg-leak" style="width:' + pctLeak.toFixed(1) + '%;"></span>' +
        '</div>' +
        '<div class="eng-bar-track" style="height:5px;" title="人員衛生新風">' +
          '<span class="seg-oa" style="width:' + pctPeople.toFixed(1) + '%;"></span>' +
        '</div>' +
        '<div class="eng-bar-legend">' +
          '<span><i style="background:#0284C7;"></i>排氣 ' + fmtN(c.toolExhaust, 'airflow', 0) + '</span>' +
          '<span><i style="background:#10B981;"></i>正壓洩漏 ' + fmtN(c.baseExhaust, 'airflow', 0) + '</span>' +
          '<span><i style="background:#F59E0B;"></i>人員新風 ' + fmtN(peopleOA, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH') + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="mau-compact-foot">' +
        '<div class="mau-compact-stats">' +
          '<span>本房 MAU 設計 <b>' + fmtN(c.mauDesign, 'airflow', 0) + '</b> <small>' + uLbl('airflow', 'CMH') + '</small></span>' +
          '<span>全場 MAU (' + pt.count + '間) <b>' + fmtN(pt.plantMauDes, 'airflow', 0) + '</b> <small>' + uLbl('airflow', 'CMH') + '</small></span>' +
          (pt.hasOA ? ('<span>全場盤管 <b>' + pt.plantMauRT.toFixed(1) + '</b> <small>RT</small></span>') : '') +
        '</div>' +
        '<button type="button" class="eng-apply-btn" onclick="openCrmToolModal(\'mau\')">正壓與門縫洩漏精算 ▾</button>' +
      '</div>';
  }

  function buildMauModalHtml(r, c) {
    const st = getCrackState(r);
    const basis = project?.basis || DESIGN_DEFAULTS;
    const rho = num(basis?.air?.rho, 1.20);
    const area = Math.max(0, num(r.area, 0));
    const vol = Math.max(0.1, c.vol || 1);

    const aDoors = (st.singleDoors * 6.0 + st.doubleDoors * 8.4 + st.passBoxes * 2.4) * (st.gapMm / 1000);
    const aEnv = area * st.envFactor;
    const aCrackTotal = aDoors + aEnv;
    const factorOrifice = 3600 * 0.65 * Math.sqrt((2 * Math.max(0, st.dp)) / rho);
    const qCrack = aCrackTotal * factorOrifice;
    const qDoorBuf = vol * st.doorOpenAch;
    const qLeakTotal = qCrack + qDoorBuf;
    const aEquivWithBuf = factorOrifice > 0 ? qLeakTotal / factorOrifice : aCrackTotal;
    const achEquiv = qLeakTotal / vol;

    const grade = String(r.isoGrade || '7');
    const gNum = parseInt(grade, 10);
    const dpPresets = [10, 15, 20, 30, 45];
    const gapPresets = [1.5, 2.5, 3.5, 5.0];
    const envPresets = [[0.0001, '極佳 0.0001'], [0.0002, '標準 0.0002'], [0.0004, '一般 0.0004']];
    const pt = calcPlantMauTotals(r, c);

    return {
      title: '正壓級聯與門縫洩漏精算器 (ISO 14644-4)',
      sub: r.name + ' · 房間體積 ' + fmtN(vol, 'vol', 1) + ' ' + uLbl('vol', 'm³') + ' · Q = 3600·Cd(0.65)·A·√(2ΔP/ρ)',
      aCrackTxt: aCrackTotal.toFixed(4) + ' m²',
      qLeakTxt: fmtN(qLeakTotal, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH'),
      achEqTxt: '等效 ' + achEquiv.toFixed(2) + ' 1/h（純縫隙 ' + fmtN(qCrack, 'airflow', 0) + ' + 開門緩衝 ' + fmtN(qDoorBuf, 'airflow', 0) + '）',
      html:
        '<div class="eng-cascade">' +
          '<div class="eng-cas-step ' + (gNum >= 1 && gNum <= 4 ? 'is-cur' : '') + '"><span>ISO 1–4</span><small>+35 ~ +60 Pa</small></div>' +
          '<span class="eng-cas-arrow">→</span>' +
          '<div class="eng-cas-step ' + (grade === '5' ? 'is-cur' : '') + '"><span>ISO 5</span><small>+30 ~ +45 Pa</small></div>' +
          '<span class="eng-cas-arrow">→</span>' +
          '<div class="eng-cas-step ' + (grade === '6' ? 'is-cur' : '') + '"><span>ISO 6</span><small>+20 ~ +30 Pa</small></div>' +
          '<span class="eng-cas-arrow">→</span>' +
          '<div class="eng-cas-step ' + (grade === '7' ? 'is-cur' : '') + '"><span>ISO 7</span><small>+15 ~ +20 Pa</small></div>' +
          '<span class="eng-cas-arrow">→</span>' +
          '<div class="eng-cas-step ' + (grade === '8' || grade === '9' ? 'is-cur' : '') + '"><span>ISO 8–9</span><small>+5 ~ +15 Pa</small></div>' +
          '<span class="eng-cas-arrow">→</span>' +
          '<div class="eng-cas-step"><span>一般區 / 走廊</span><small>0 ~ +5 Pa</small></div>' +
        '</div>' +

        '<div class="eng-ctl-row">' +
          '<span class="eng-lbl">設定室壓差 ΔP</span>' +
          '<input type="number" class="eng-mini-input" step="1" min="0" value="' + st.dp + '" oninput="_crmSetCrack(\'dp\', this.value)">' +
          '<span class="eng-unit-txt">Pa</span>' +
          '<div class="eng-pills">' +
            dpPresets.map(d => '<button type="button" class="eng-pill ' + (Math.abs(st.dp - d) < 0.5 ? 'active' : '') + '" onclick="_crmSetCrack(\'dp\', ' + d + ')">+' + d + ' Pa</button>').join('') +
          '</div>' +
        '</div>' +

        '<div class="eng-crack-grid">' +
          '<label class="eng-crack-item"><span>單開門 (0.9×2.1m · 周長6.0m)</span><div class="eng-crack-row"><input type="number" class="eng-mini-input" min="0" step="1" value="' + st.singleDoors + '" oninput="_crmSetCrack(\'singleDoors\', this.value)"><small class="eng-unit-txt">樘</small></div></label>' +
          '<label class="eng-crack-item"><span>雙開/機台門 (1.8×2.4m · 8.4m)</span><div class="eng-crack-row"><input type="number" class="eng-mini-input" min="0" step="1" value="' + st.doubleDoors + '" oninput="_crmSetCrack(\'doubleDoors\', this.value)"><small class="eng-unit-txt">樘</small></div></label>' +
          '<label class="eng-crack-item"><span>傳遞箱 Pass Box (2.4m)</span><div class="eng-crack-row"><input type="number" class="eng-mini-input" min="0" step="1" value="' + st.passBoxes + '" oninput="_crmSetCrack(\'passBoxes\', this.value)"><small class="eng-unit-txt">組</small></div></label>' +
          '<label class="eng-crack-item"><span>門縫平均間隙 (mm)</span><div class="eng-crack-row"><input type="number" class="eng-mini-input" min="0.5" step="0.5" value="' + st.gapMm + '" oninput="_crmSetCrack(\'gapMm\', this.value)"><div class="eng-pills">' + gapPresets.map(g => '<button type="button" class="eng-pill ' + (Math.abs(st.gapMm - g) < 0.1 ? 'active' : '') + '" onclick="_crmSetCrack(\'gapMm\', ' + g + ')">' + g + '</button>').join('') + '</div></div></label>' +
          '<label class="eng-crack-item"><span>庫板微滲漏係數 (m²/m²)</span><div class="eng-crack-row"><div class="eng-pills">' + envPresets.map(([ef, l]) => '<button type="button" class="eng-pill ' + (Math.abs(st.envFactor - ef) < 0.00005 ? 'active' : '') + '" onclick="_crmSetCrack(\'envFactor\', ' + ef + ')">' + l + '</button>').join('') + '</div></div></label>' +
          '<label class="eng-crack-item"><span>人員進出開門緩衝 (ACH)</span><div class="eng-crack-row"><input type="number" class="eng-mini-input" min="0" step="0.1" value="' + st.doorOpenAch + '" oninput="_crmSetCrack(\'doorOpenAch\', this.value)"><div class="eng-pills">' + [0, 0.2, 0.5].map(b => '<button type="button" class="eng-pill ' + (Math.abs(st.doorOpenAch - b) < 0.05 ? 'active' : '') + '" onclick="_crmSetCrack(\'doorOpenAch\', ' + b + ')">+' + b + '</button>').join('') + '</div></div></label>' +
        '</div>' +

        '<div class="eng-banner is-ok">' +
          '<div>' +
            '<div>有效縫隙合計 <b id="mdl_crack_area">' + aCrackTotal.toFixed(4) + ' m²</b>（門縫 ' + aDoors.toFixed(4) + ' + 庫板 ' + aEnv.toFixed(4) + ' m²）→ 估算總洩漏 <b id="mdl_crack_q">' + fmtN(qLeakTotal, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH') + '</b></div>' +
            '<div class="eng-meta" id="mdl_crack_eq">等效 ' + achEquiv.toFixed(2) + ' 1/h（純縫隙 ' + fmtN(qCrack, 'airflow', 0) + ' + 開門緩衝 ' + fmtN(qDoorBuf, 'airflow', 0) + ' ' + uLbl('airflow', 'CMH') + '）</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" class="eng-apply-btn btn-solid" onclick="_crmApplyCrack(\'crack\', ' + st.dp + ', ' + aEquivWithBuf.toFixed(4) + ', ' + achEquiv.toFixed(2) + ')">套用縫隙法 (含開門等效)</button>' +
            '<button type="button" class="eng-apply-btn" onclick="_crmApplyCrack(\'ach\', ' + st.dp + ', ' + aEquivWithBuf.toFixed(4) + ', ' + achEquiv.toFixed(2) + ')">套用換氣次數 (' + achEquiv.toFixed(2) + ' 1/h)</button>' +
          '</div>' +
        '</div>' +

        '<div class="eng-cards-3">' +
          '<div class="eng-card"><div class="eng-card-top"><span>本房 MAU 淨新風</span></div><div class="eng-val">' + fmtN(c.mau, 'airflow', 0) + ' <small>' + uLbl('airflow', 'CMH') + '</small></div><div class="eng-meta">新風換氣率 ' + (c.mau / vol).toFixed(2) + ' 1/h</div></div>' +
          '<div class="eng-card is-gov"><div class="eng-card-top"><span>本房 MAU 設計選型 (×' + pt.sf.toFixed(2) + ')</span></div><div class="eng-val">' + fmtN(c.mauDesign, 'airflow', 0) + ' <small>' + uLbl('airflow', 'CMH') + '</small></div><div class="eng-meta">含 ' + Math.round((pt.sf - 1) * 100) + '% 安全裕度</div></div>' +
          '<div class="eng-card"><div class="eng-card-top"><span>全場 MAU 總設計風量</span></div><div class="eng-val">' + fmtN(pt.plantMauDes, 'airflow', 0) + ' <small>' + uLbl('airflow', 'CMH') + '</small></div><div class="eng-meta">' + (pt.hasOA ? ('全場盤管負荷 ' + pt.plantMauRT.toFixed(1) + ' RT') : '請至設計基準設外氣') + '</div></div>' +
        '</div>'
    };
  }

  /* ========================================================================
     8. REUSABLE TOOL MODAL ENGINE (GRILLE / CHASE / MAU)
     ======================================================================== */
  window.openCrmToolModal = function (kind) {
    state.activeModal = kind;
    renderActiveToolModal();
    const mdl = document.getElementById('crmToolModal');
    if (mdl) mdl.style.display = 'flex';
  };
  window.closeCrmToolModal = function () {
    state.activeModal = null;
    const mdl = document.getElementById('crmToolModal');
    if (mdl) mdl.style.display = 'none';
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      window.closeFileMenu();
      window.closeCrmToolModal();
    }
  });

  function renderActiveToolModal() {
    if (!state.activeModal) return;
    const r = typeof getRoom === 'function' ? getRoom() : null;
    if (!r) return;
    const c = calcRoom(r);
    const titleEl = document.getElementById('crmToolModalTitle');
    const subEl = document.getElementById('crmToolModalSub');
    const bodyEl = document.getElementById('crmToolModalBody');
    if (!bodyEl) return;

    const data = state.activeModal === 'grille' ? buildGrilleModalHtml(r, c)
      : (state.activeModal === 'chase' ? buildChaseModalHtml(r, c) : buildMauModalHtml(r, c));

    if (titleEl) titleEl.textContent = data.title;
    if (subEl) subEl.textContent = data.sub;

    // Focus-safe update when user is typing inside modal inputs
    if (bodyEl.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') {
      if (state.activeModal === 'grille') {
        const tb = bodyEl.querySelector('tbody');
        const bn = document.getElementById('mdlGrilleBanner');
        if (tb) tb.innerHTML = data.rowsHtml;
        if (bn) bn.innerHTML = data.reqBanner;
      } else if (state.activeModal === 'chase') {
        const s = (id, t) => { const e = document.getElementById(id); if (e) e.textContent = t; };
        s('mdl_chase_rm_val', data.roomGrossTxt);
        s('mdl_chase_rm_meta', data.roomMetaTxt);
        s('mdl_chase_pl_val', data.plantGrossTxt);
        s('mdl_chase_pl_meta', data.plantMetaTxt);
      } else if (state.activeModal === 'mau') {
        const s = (id, t) => { const e = document.getElementById(id); if (e) e.textContent = t; };
        s('mdl_crack_area', data.aCrackTxt);
        s('mdl_crack_q', data.qLeakTxt);
        s('mdl_crack_eq', data.achEqTxt);
      }
      return;
    }

    bodyEl.innerHTML = data.html;
  }

  /* ========================================================================
     9. LIFECYCLE HOOKS INTO renderRoomList & refreshRoomUI
     ======================================================================== */
  if (typeof window.renderRoomList === 'function') {
    const origRenderList = window.renderRoomList;
    window.renderRoomList = function () {
      const res = origRenderList.apply(this, arguments);
      renderRailMiniList();
      return res;
    };
  }

  function syncAllPreviewPanels() {
    ensureIso14644Basis();
    syncKpiRibbon();
    renderRailMiniList();
    if (typeof getRoom !== 'function' || typeof calcRoom !== 'function') return;
    const r = getRoom();
    if (!r) return;
    const c = calcRoom(r);
    renderFfuSizingPanel(r, c);
    renderRetToolsBar(r, c);
    renderDccVerifyPanel(r, c);
    renderMauDetailPanel(r, c);
    renderActiveToolModal();
  }

  if (typeof window.refreshRoomUI === 'function') {
    const origRefresh = window.refreshRoomUI;
    window.refreshRoomUI = function () {
      const res = origRefresh.apply(this, arguments);
      syncAllPreviewPanels();
      return res;
    };
  }

  /* ========================================================================
     10. CUSTOM UP/DOWN NUMERIC STEPPERS ACROSS ROOM DESIGN FIELDS
     ======================================================================== */
  function stepNumericField(input, dir) {
    if (!input || input.readOnly || input.disabled) return;
    const step = parseFloat(input.step) || 1;
    const decMatch = String(input.step || '1').split('.')[1];
    const dec = decMatch ? decMatch.length : 0;

    let cur;
    if (input.value !== '' && !isNaN(parseFloat(input.value))) {
      cur = parseFloat(input.value);
    } else {
      const m = String(input.placeholder || '').match(/-?\d+(?:\.\d+)?/);
      cur = m ? parseFloat(m[0]) : 0;
    }

    let next = Number((cur + dir * step).toFixed(dec));
    if (input.min !== '' && !isNaN(parseFloat(input.min))) {
      next = Math.max(parseFloat(input.min), next);
    }
    if (input.max !== '' && !isNaN(parseFloat(input.max))) {
      next = Math.min(parseFloat(input.max), next);
    }

    input.value = String(next);
    input._committed = undefined;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function initNumericSteppers() {
    document.querySelectorAll('#panel_room .fld-box input.ei-num[type="number"]').forEach(input => {
      const box = input.closest('.fld-box');
      if (!box || box.querySelector('.fld-stepper')) return;
      box.classList.add('has-stepper');
      if (input.readOnly) box.classList.add('is-locked-box');

      const wrap = document.createElement('span');
      wrap.className = 'fld-stepper';

      const btnUp = document.createElement('button');
      btnUp.type = 'button';
      btnUp.className = 'fld-step-btn';
      btnUp.tabIndex = -1;
      btnUp.title = '增加';
      btnUp.setAttribute('aria-label', '增加數值');
      btnUp.innerHTML = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';
      btnUp.addEventListener('click', (e) => { e.preventDefault(); stepNumericField(input, 1); });

      const btnDn = document.createElement('button');
      btnDn.type = 'button';
      btnDn.className = 'fld-step-btn';
      btnDn.tabIndex = -1;
      btnDn.title = '減少';
      btnDn.setAttribute('aria-label', '減少數值');
      btnDn.innerHTML = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
      btnDn.addEventListener('click', (e) => { e.preventDefault(); stepNumericField(input, -1); });

      wrap.appendChild(btnUp);
      wrap.appendChild(btnDn);
      box.appendChild(wrap);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initNumericSteppers();
      setTimeout(syncAllPreviewPanels, 40);
    });
  } else {
    initNumericSteppers();
    setTimeout(syncAllPreviewPanels, 40);
  }
})();
